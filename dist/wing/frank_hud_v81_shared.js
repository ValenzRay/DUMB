/* V8 common visual renderer. Native level logic owns input, inventory and audio. */
window.FrankHUDV8=function(read){
 const layer=document.getElementById('handLayer'),c=document.createElement('canvas');c.width=480;c.height=144;c.style.cssText='position:absolute;left:8%;bottom:0;width:84%;height:84%;image-rendering:pixelated;pointer-events:none;z-index:4';c.dataset.frankHudV8='true';const g=c.getContext('2d');g.imageSmoothingEnabled=false;
 const style=document.createElement('style');style.textContent='#handLayer.v8-active > :not([data-frank-hud-v8]){visibility:hidden!important}';document.head.append(style);
 const cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=x=>{x=cl(x);return x*x*(3-2*x)};
 function load(path,expect,count){return fetch(path).then(r=>{if(!r.ok)throw Error(path+' HTTP '+r.status);return r.json()}).then(p=>new Promise((ok,no)=>{if(p.schema!==expect||p.width!==480||p.height!==144||p.count!==count)return no(Error('Invalid atlas'));let i=new Image();i.onload=()=>i.width===480&&i.height===144*count?ok(i):no(Error('Atlas dimensions'));i.onerror=()=>no(Error('Atlas image decode'));i.src=p.data}));}

 function sample(a,t){if(!a)return {active:false,frame:0,extension:0};let ms=t-a.at;if(a.kind==='punch'){if(ms>=550)return {active:false,frame:0,extension:0};const close=Math.min(ease(ms/95),1-ease((ms-340)/120)),ext=ms<110?0:ms<200?ease((ms-110)/90):ms<225?1:1-ease((ms-225)/115);return {active:true,frame:Math.round(close*4),extension:ext};}
if(a.kind==='interact'){if(ms>=360)return {active:false,frame:0,extension:0};let u=Math.min(ease(ms/100),1-ease((ms-170)/190));return {active:true,frame:u<.10?0:4+Math.max(1,Math.round(u*4)),extension:u*.65};}
if(a.kind==='reload'){if(ms>=900)return {active:false,frame:0,extension:0};return {active:true,frame:1+Math.min(19,Math.floor(ms/900*20)),extension:0};}
if(ms>=290)return {active:false,frame:0,extension:0};const pulse=ms<45?ease(ms/45):ms<140?1-.76*ease((ms-45)/95):.24*(1-ease((ms-140)/150));return {active:true,frame:0,extension:pulse};}

 let holster=0,unarmed,armedArt,weight=0,gait=0,turn=0,last=performance.now(),lastPos=null,action=null,lastToken=null,prevArmed=null,switchAt=-Infinity,ready=false,dialogueLower=0;
 function frame(now){requestAnimationFrame(frame);if(!ready)return;const s=read(now);if(!s)return;const dt=cl((now-last)/1000,0,.05);last=now;
 const p=s.position;if(!lastPos)lastPos=p;const distance=Math.hypot(p[0]-lastPos[0],p[1]-lastPos[1]),speed=dt?distance/dt:0,da=Math.atan2(Math.sin(p[2]-lastPos[2]),Math.cos(p[2]-lastPos[2]));lastPos=p;const b=1-Math.exp(-dt*8);weight+=(cl(speed/3)-weight)*b;turn+=(cl(-da/Math.max(.01,dt),-1,1)-turn)*b;const stride=Math.max(.66,speed/2.65);gait=(gait+Math.PI*distance/stride)%(Math.PI*2);
 if(prevArmed!==null&&prevArmed!==s.armed)switchAt=now;prevArmed=s.armed;
 if(s.action&&s.action.token!==lastToken){lastToken=s.action.token;action={kind:s.action.kind,at:s.action.at??now,side:s.action.side??1};}
 holster=cl(holster+(s.down?dt/.63:-dt/.48))
 const sink=ease(holster);c.style.transformOrigin='70% 100%';c.style.transform=holster?'translate('+sink*9+'%,'+sink*115+'%) rotate('+sink*14+'deg)':''
 if(s.cancel||!s.visible||holster>=1){action=null;c.style.display='none';return}c.style.display='block';dialogueLower+=((s.dialogue&&s.armed?12:0)-dialogueLower)*(1-Math.exp(-dt*10));let lower=144*(1-ease((now-switchAt)/260))+dialogueLower;let a=sample(action,now);if(action&&!a.active)action=null;if(s.cuff)lower+=115*(1-a.extension);
 const armed=s.armed,run=s.run;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,480,144);
 if(armed){let j=action?.kind==='reload'?a.frame:0;let recoil=action?.kind==='fire'?a.extension:0;const firing=action?.kind==='fire',rise=Math.max(0,8*recoil+(firing?0:Math.sin(gait*2)*weight*.65)),zoom=1+.025*recoil;const dx=turn*3+(firing?0:Math.sin(gait)*weight*1.5)-240*(zoom-1),dy=lower+16-rise,dw=480*zoom,dh=128+rise;
 // Art-space anchor at top of approved idle sprite. Draw behind opaque sprite.
 if(s.flash&&firing){g.save();g.translate(dx+242*dw/480,dy+52*dh/144);g.fillStyle='#eaa14c';g.beginPath();g.moveTo(-5,1);g.lineTo(-12,-8);g.lineTo(-4,-7);g.lineTo(0,-18);g.lineTo(4,-7);g.lineTo(12,-10);g.lineTo(6,2);g.closePath();g.fill();g.fillStyle='#fff0bd';g.fillRect(-3,-7,6,8);g.restore();}g.drawImage(armedArt,0,j*144,480,144,dx,dy,dw,dh);}
else{for(let i=0;i<2;i++){if(s.cuff&&i===0)continue;let sign=i===0?1:-1,active=a.active&&action?.side===i,ext=active?a.extension:0,j=active?a.frame:0,step=Math.sin(gait)*sign,amp=weight*(run?1:.58)*(1-ext),strike=active&&action?.kind==='punch',shear=sign*(step*amp*.033-ext*(strike?.46:.32)),sy=1+step*amp*.042+ext*(strike?.90:.38),dx=turn*3+step*amp*1.8+sign*ext*(strike?32:14);g.save();g.setTransform(1,0,shear,sy,-shear*144+dx,144*(1-sy)+lower);g.drawImage(unarmed,i*240,j*144,240,144,i*240,0,240,144);g.restore();}}
 // A brief, deliberately stylized game flash; no gameplay effect.
 // Flash is composited in the same transformed sprite space above.
 }
 return Promise.all([load('frank_hud_v7_pose_atlas.json','DUMB-HUD-V3',9),load('frank_hud_v5_armed_atlas.json','DUMB-HUD-ARMED-REVIEW-1',21)]).then(([u,a])=>{unarmed=u;armedArt=a;layer.append(c);layer.classList.add('v8-active');ready=true;requestAnimationFrame(frame);return true});
};