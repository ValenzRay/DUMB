/* B2 initial scientist encounter integration; called inside the original B2 level. */
(function(){
 const win={x:39.79,z:63.0,yaw:Math.PI};
 const work={x:41.05,z:63.0,yaw:-Math.PI/2};
 const route=[{x:40.45,z:63.0},{x:win.x,z:win.z}];
 let machine=window.B2ScientistBlocking.create({workstation:work,window:win,route,noticeRange:5.5,intercomRange:1.65,walkSpeed:1.15});
 let model=null,poseCache=null,lastFrame=-1,clock=0,ac=null,buffer=null,source=null,audioStart=0,audioStarted=false,audioEnded=false,ready=false,intercomAt=0,previousState='working',noticeUntil=0,gateBusy=false;
 const overlay=document.getElementById('briefingLaunch'),launchButton=document.getElementById('briefingEnter'),loadStatus=document.getElementById('briefingLoad'),mission=document.getElementById('briefingMission'),speaker=document.getElementById('briefingSpeaker');
 const mainExit=levelDoors.find(d=>Math.abs(d.x-35)<1.5&&(Math.abs(d.z-58.8)<.15||Math.abs(d.z-61.6)<.15));
 const chamberDoor=levelDoors.find(d=>Math.abs(d.z-65.8)<.15&&(Math.abs(d.x-37.8)<.15||Math.abs(d.x-39.2)<.15));
 if(!mainExit||!chamberDoor)throw Error('Missing briefing progression doors');
 function setMission(s){mission.textContent=s;}
 function locked(){return machine.status().lockMovement;}
 function denyAt(x,z){
   const a=Math.floor(x),b=Math.floor(z),id=get(x,z),done=machine.status().completed;
   if(id===scientist||id===loading||id===cargo||id===bigDoor||a===27&&b>=46&&b<=47||a===34&&b>=46&&b<=47)return true;
   if(done)return false;
   if((a===24||a===25)&&(b===42||b===43))return true;
   return id!==0&&id!==lift&&id!==approach&&id!==security&&id!==brief&&id!==door;
 }
 function denyDoor(d){
   if(d===chamberDoor){setMission('RESEARCH CHAMBER SEALED — TWO INTERLOCKS REQUIRED');noticeUntil=performance.now()+2300;return true;}
   if(d===mainExit&&!machine.status().completed){setMission('ACCESS LOCKED — REPORT TO OBSERVATION WINDOW');noticeUntil=performance.now()+2600;return true;}
   return false;
 }
 function visible(s,x,z){
   if(get(x/CELL,z/CELL)!==brief||x>=sciWindow.outerX)return false;
   let t=(sciWindow.outerX-x)/(s.x-x),u=(sciWindow.innerX-x)/(s.x-x);
   return t>=0&&u<=1&&Math.abs(z+(s.z-z)*t-sciWindow.z)<sciWindow.width/2-.08&&Math.abs(z+(s.z-z)*u-sciWindow.z)<sciWindow.width/2-.08;
 }
 function startVoice(){
   if(audioStarted||!buffer||!ac||ac.state!=='running')return false;
   const src=ac.createBufferSource(),dry=ac.createGain(),wet=ac.createGain(),hi=ac.createBiquadFilter(),lo=ac.createBiquadFilter(),vol=ac.createGain();
   src.buffer=buffer;hi.type='highpass';hi.frequency.value=240;lo.type='lowpass';lo.frequency.value=3400;dry.gain.value=1;wet.gain.value=0;vol.gain.value=.9;
   src.connect(dry);src.connect(hi);hi.connect(lo);lo.connect(wet);dry.connect(vol);wet.connect(vol);vol.connect(ac.destination);
   const at=ac.currentTime+.06;
   for(const [a,b,who] of window.B2InitialScientist.lines){if(who!=='Scientist')continue;const cross=.025;
     dry.gain.setValueAtTime(1,at+a-cross);dry.gain.linearRampToValueAtTime(.15,at+a+cross);dry.gain.setValueAtTime(.15,at+b-cross);dry.gain.linearRampToValueAtTime(1,at+b+cross);
     wet.gain.setValueAtTime(0,at+a-cross);wet.gain.linearRampToValueAtTime(.86,at+a+cross);wet.gain.setValueAtTime(.86,at+b-cross);wet.gain.linearRampToValueAtTime(0,at+b+cross);
   }
   src.onended=()=>{if(source===src){audioEnded=true;source=null;}for(const n of [src,dry,wet,hi,lo,vol])try{n.disconnect()}catch(e){}};
   source=src;audioStart=at;audioStarted=true;audioEnded=false;src.start(at);resetSticks();return true;
 }
 function audioTime(){return audioStarted&&ac?Math.max(0,ac.currentTime-audioStart):0;}
 function tick(dt,t){
   if(!ready)return false;
   clock+=dt;const s0=machine.status(),x=px*CELL,z=pz*CELL,p={inBriefing:get(px,pz)===brief,windowDistance:Math.hypot(x-sciWindow.outerX,z-sciWindow.z),visible:visible(s0,x,z)};
   const a=machine.tick(dt,p,{audioReady:!!(buffer&&ac&&ac.state==='running'),audioStarted,audioEnded});
   if(a.state==='intercom'&&a.age>=.30&&!audioStarted){try{startVoice();}catch(e){setMission('TAP TO ENABLE AUDIO');console.warn(e);}}
   if(a.state!==previousState){
     if(a.state==='speaking'){resetSticks();if(signReading)closeSign();if(activeTerminal!==null)closeTerminal();}
     if(a.state==='complete'){mainExit.target=0;resetSticks();speaker.textContent='';}
     previousState=a.state;lastFrame=-1;
   }
   if(t>=noticeUntil)setMission(a.completed?'BRIEFING COMPLETE — MAIN CIRCULATION ACCESS RELEASED':a.state==='speaking'?'INTERCOM ACTIVE':a.state==='waiting'||a.state==='intercom'?'APPROACH THE OBSERVATION WINDOW':'REPORT TO THE SCIENTIST');
   let now=audioTime(),line=a.state==='speaking'?window.B2InitialScientist.lines.find(l=>now>=l[0]&&now<l[1]):null;
   speaker.textContent=line?(line[2]==='Scientist'?'SCIENTIST — INTERCOM':'FRANK IRONS'):'';
   let animate=['noticing','approaching','intercom','speaking'].includes(a.state);
   let key=animate?Math.floor(clock*12):0;let updated=key!==lastFrame||s0.state!==a.state;lastFrame=key;
   if(updated)poseCache=null;
   return updated;
 }
 function draw(camera,clip,screen,tri){
   if(!model||Math.hypot(px*CELL-win.x,pz*CELL-win.z)>18)return;
   const a=machine.status(),co=Math.cos(a.yaw),si=Math.sin(a.yaw);if(!poseCache)poseCache=window.B2InitialScientist.pose(model,a,clock,audioTime());
   const L=lightAt(scientist,a.x,1.15,a.z);
   for(const m of poseCache){
     const v=new Array(m.p.length/3),ns=new Float32Array(v.length);
     for(let i=0;i<v.length;i++){const j=i*3,x=m.p[j],y=m.p[j+1],z=m.p[j+2];v[i]=camera({x:a.x+co*z+si*x,y,z:a.z+si*z-co*x,u:Math.max(0,Math.min(.999999,m.uv[2*i])),v:Math.max(0,Math.min(.999999,m.uv[2*i+1]))},L);const nx=m.n[j],ny=m.n[j+1],nz=m.n[j+2];ns[i]=.68+.32*Math.max(0,(-.35*nx+.65*ny+.67*nz)/(Math.hypot(nx,ny,nz)||1));}
     for(let j=0;j<m.f.length;j+=3){let ia=m.f[j],ib=m.f[j+1],ic=m.f[j+2],a0=v[ia],b=v[ib],c=v[ic];if(Math.max(a0.z,b.z,c.z)<.055)continue;let q=clip([a0,b,c]).map(screen);if(q.length<3||q.every(p=>p.x<0)||q.every(p=>p.x>VW)||q.every(p=>p.y<0)||q.every(p=>p.y>VH))continue;let shade=Math.round((ns[ia]+ns[ib]+ns[ic])/3*12)/12;for(let k=1;k<q.length-1;k++)tri(q[0],q[k],q[k+1],m.tex,shade,1,.94);}
   }
 }
 function audit(){
   let routeClear=[];for(let i=0;i<=20;i++){let f=i/20,x=work.x+(win.x-work.x)*f,z=work.z+(win.z-work.z)*f;routeClear.push({x,z,pass:[[-.15,0],[.15,0],[0,-.15],[0,.15],[0,0]].every(([dx,dz])=>get((x+dx)/CELL,(z+dz)/CELL)===scientist&&!furnishingBlocked((x+dx)/CELL,(z+dz)/CELL))});}
   return {state:machine.status(),doors:{main:{x:mainExit.x,z:mainExit.z,amount:mainExit.amount,target:mainExit.target},chamber:{x:chamberDoor.x,z:chamberDoor.z,amount:chamberDoor.amount,target:chamberDoor.target}},gate:{exitBlocked:denyAt(24.5,43.5),mainBlocked:denyAt(24.5,41.5),chamberBlocked:denyAt(28.5,45.5)},routeClear,meshTriangles:model?.triangles??0,audioDuration:buffer?.duration??null,ready,player:{x:px*CELL,z:pz*CELL}};
 }
 window.B2BriefingRuntime={tick,draw,denyAt,denyDoor,locked,audit,get ready(){return ready;}};
 window.scientistBriefingAudit=audit;
 window.B2InitialScientist.load().then(m=>{
   model=m;if(m.triangles!==5036)throw Error('Wrong approved scientist mesh');
   let check=audit();if(check.routeClear.some(p=>!p.pass))throw Error('Scientist walk path blocked by furniture at '+JSON.stringify(check.routeClear.filter(p=>!p.pass).slice(0,2)));
   loadStatus.textContent='Ready — approved model and original dialogue recovered.';launchButton.disabled=false;render();
 }).catch(e=>{loadStatus.textContent='Unable to prepare: '+e.message;console.error(e);});
 launchButton.addEventListener('click',async()=>{
   if(gateBusy||!model)return;gateBusy=true;launchButton.disabled=true;
   try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio unavailable');if(!ac)ac=new AC();await ac.resume();if(ac.state!=='running')throw Error('Audio still suspended — tap again');
     if(!buffer){const raw=Uint8Array.from(atob(window.B2_SCIENTIST_BRIEFING_MP3),c=>c.charCodeAt(0));if(raw.length!==634505)throw Error('Briefing recording mismatch');buffer=await ac.decodeAudioData(raw.buffer);if(Math.abs(buffer.duration-39.627755)>.2)throw Error('Briefing duration mismatch');}
     ready=true;overlay.hidden=true;resetSticks();render();
   }catch(e){loadStatus.textContent=e.message;launchButton.disabled=false;}finally{gateBusy=false;}
 });
 document.addEventListener('pointerdown',()=>{if(ac&&ac.state!=='running'&&ready)ac.resume().catch(()=>{});},{capture:true,passive:true});
})();