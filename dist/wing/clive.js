import {descent} from './descent.js'
import bank from './reel.js'
import {cast,audioBus,ease} from './stage.js'
const {cos,sin,PI,atan2,hypot,min,max}=Math
const dist=(a,b)=>hypot(a.x-b.x,a.z-b.z),bearing=(a,b)=>atan2(b.z-a.z,b.x-a.x)
const turn=(a,b,d)=>a+max(-d,min(d,atan2(sin(b-a),cos(b-a))))
const meetings='C1 F1 C2 F2 C3 F3 C4 F4 C5 F5 C6 F6 C7 F7 C8 C9 F8 C10'
const bay='C11 F9 C12 F10 C13'
const panels=[{x:42.05,z:41.83,id:storage},{x:5.7,z:39.1,id:offices}]
const route=[[46.71,65.8],[52.45,65.8],[56.8,66.35],[57.96,68.54],[58.1,66.5],[63.3,66.5],[70.4,66.5],[74.2,66.5]]
const by=id=>document.getElementById(id)
export async function research(api,state,player){
 const art=await cast(api),sound=audioBus(api)
 const [chamber,exit,gate]=levelDoors.slice(20,23),locks=[false,false]
 const a={x:43.48,z:66.1,yaw:PI,age:0,walked:0,state:'waiting',talk:false}
 const sub=document.createElement('div'),prompt=document.createElement('div')
 sub.id='dialogue3';prompt.id='prompt3'
 sub.hidden=prompt.hidden=true;document.body.append(sub,prompt)
 let phase='sealed',t=0,clock=0,seq=[],line='',age=0,voice,gap=0,shot=0,idx=0,foot=0,travel=0
 let cutFrom,entering=0,opened=false,run=false,impacted=false,fall=-1,rumble,roared=false,said=false
 const battle=descent(api,state,player,sound,hint)
 let cut,testing=false
 const key='dumb.v4.locks'
 function checkpoint(){
  try{const q=JSON.parse(localStorage.getItem(key));return q?.locks?.length===2&&q.stock?.health>0?q:null}catch{return null}
 }
 function saveLocks(){
  if(testing)return
  try{localStorage.setItem(key,JSON.stringify({locks,stock:api.stock(),vet:state.veteran,sarah:window.B2V5.sarah.unlocked,piper:window.B2V5.piper.phase==='safe',ammo:battle.officers.map(o=>o.ammo),patients:state.all.map(o=>o.hp)}))}catch{}
 }
 const busy=()=>['panel','card','reunion','conference','boarding','ride','arrival'].includes(phase)
 const riding=()=>['ride','arrival','ready','fight','card','landed'].includes(phase)
 const active=()=>phase!=='sealed'&&phase!=='panel'
 const pose=()=>!active()?null:impacted?false:a
 const clear=()=>locks.every(Boolean)
 const inside=()=>get(px,pz)
 function set(s){
  phase=s;t=0;resetSticks()
  CampaignDialogue.allow('clive',s==='conference'?skipDialogue:null)
  document.body.classList.toggle('film3',busy());by('v5menu').hidden=busy()
  if(active())by('briefingMission').hidden=true
  if(busy())prompt.hidden=true
 }
 function spot(x,z,u,v,h=1.51){
  px=x/CELL;pz=z/CELL;ang=atan2(v-z,u-x);pitch=atan2(h-1.68,hypot(u-x,v-z))
 }
 function orient(q,y,dt){
  const p=player();ang=turn(ang,bearing(p,q),dt*3.6);pitch=turn(pitch,atan2(y-1.68,dist(p,q)),dt*1.52)
 }
 function hint(s){prompt.textContent=s;prompt.hidden=!s}
 function talk(k){
  line=k;age=0;a.talk=k[0]==='C'
  CampaignDialogue.show('clive',a.talk?'Scientist':'Frank Irons',bank[k][0])
  voice=sound.play(k)
 }
 function skipDialogue(){
  if(phase!=='conference')return
  stop();seq=[];gap=0
 }
 function stop(){voice?.stop();CampaignDialogue.clear('clive');a.talk=false;line=''}
 function queue(s){seq=s.split(' ');gap=.29;seq.forEach(k=>sound.warm(k))}
 function speech(dt){
  if(line){
   age+=dt
   if(!voice.ended&&age<bank[line][1]+(voice.started?.75:.06))return false
   gap=({F6:.83,C7:.075,F7:1.07,C8:.92,C5:.73,C3:.7,F9:.54,F10:.63,C13:.5})[line]??(a.talk?.51:.41)
   stop();return false
  }
  gap-=dt;if(gap>0)return false
  if(!seq.length)return true
  const k=seq.shift()
  if(phase==='conference')shot=({C1:0,F1:1,C2:2,F2:1,C3:2,F3:0,C4:2,F4:1,C5:0,F5:1,C6:2,F6:1,C7:3,F7:4,C8:3,C9:2,F8:1,C10:0})[k]
  talk(k);return false
 }
 function start(){
  if(!clear()||phase!=='waiting')return
  cutFrom=player();set('reunion');api.unlock();a.yaw=PI
  meetings.split(' ').forEach(k=>sound.warm(k))
 }
 function available(){
  if(state.observer||busy()||state.paused||!api.health())return -1
  const p=player()
  for(let j=0;j<2;j++){
   const q=panels[j]
   if(inside()===q.id&&dist(p,q)<2.1&&cos(bearing(p,q)-ang)>.75)return j
  }
  if(phase==='waiting'&&inside()===scientist&&dist(p,a)<3.65&&cos(bearing(p,a)-ang)>.55)return 2
  return -1
 }
 function interact(){
  if(phase==='landed')return battle.use()
  const j=available()
  if(j<0)return false
  if(j===2){start();return true}
  if(!locks[j]){
   cut={j,px,pz,ang,pitch};sound.play('latch',.31,1.29)
   set('panel');spot(32.82,66.32,38.1,66.1,1.61);render();return true
  }
  api.notice(clear()?'BOTH INTERLOCKS RELEASED · RETURN TO RESEARCH':'INTERLOCK 0'+(j+1)+' RELEASED · 1 / 2')
  render();return true
 }
 const denyDoor=d=>{
  if(d===chamber&&!clear()){
   api.notice('RESEARCH SEALED · '+locks.filter(Boolean).length+' / 2 INTERLOCKS RELEASED');return true
  }
  if(d===exit||d===gate){
   if(!d.target)api.notice('STAFF AUTHORIZATION REQUIRED')
   return true
  }
  return false
 }
 const denyAt=(x,z)=>{
  const id=get(x,z)
  if(riding())return id!==cargo||battle.blocked(x*CELL,z*CELL)||x*CELL<62.6||x*CELL>85.77||z*CELL<56.98||z*CELL>77.42
  if(id===loading||Math.floor(x)===34&&z>=46&&z<48)return !exit.target
  if(id===cargo||id===bigDoor)return !gate.target||battle.blocked(x*CELL,z*CELL)
  if(id===scientist||Math.floor(x)===27&&z>=46&&z<48)return !clear()
  return false
 }
 function direct(dt){
  const f=player(),d=dist(f,a)
  a.age+=dt
  if(idx===1&&!exit.target){
   a.state='intercom';a.yaw=turn(a.yaw,0,dt*4)
   if(a.age>.63){exit.target=1;sound.play('latch',.45);a.age=0}
   return
  }
  if(idx===1&&exit.amount<.9||idx===5&&gate.amount<.93)return
  if(idx===4&&!opened){
   a.state='intercom';a.yaw=turn(a.yaw,0,dt*3)
   if(a.age>.84){opened=true;gate.target=1;sound.play('latch',.5)}
   return
  }
  if(d>6.7||idx===2&&f.x<49.6||idx===5&&f.x<55.8||idx===6&&f.x<60.25){
   a.state='waiting';a.yaw=turn(a.yaw,bearing(a,f),dt*3);hint('Follow the scientist');return
  }
  if(idx>=route.length){
   a.state='waiting';a.yaw=turn(a.yaw,bearing(a,f),dt*3)
   hint('Board the lift  ·  Approach the scientist')
   if(f.x>=66&&d<5.2&&inside()===cargo){
    cutFrom=f;set('boarding');gate.target=0;readyLift()
   }
   return
  }
  const [x,z]=route[idx],q={x,z},r=dist(a,q)
  if(r<.035){idx++;a.age=0;return}
  hint(idx<4?'Follow the scientist to the loading bay':'Board the patient transfer lift')
  a.yaw=turn(a.yaw,bearing(a,q),dt*4.4)
  if(cos(a.yaw-bearing(a,q))<.65){a.state='waiting';return}
  a.state='approaching'
  const step=min(dt*1.78,r);a.x+=step*(x-a.x)/r;a.z+=step*(z-a.z)/r;a.walked+=step
  if(a.walked>foot){foot=a.walked+.68;sound.play('soles',.28/(1+d*.26),1+sin(foot)*.08)}
 }
 function readyLift(){
  for(let k of ['growl','strain','impact','roar','haul','C14','F11'])sound.warm(k)
 }
 function board(){
  Object.assign(a,{x:74.2,z:66.5,yaw:PI,state:'waiting',talk:false})
  spot(70.24,66.5,74.2,66.5,1.38)
  set('ride');rumble=sound.play('haul',.1,1,true)
 }
 function begin(which){
  api.unlock();by('briefingMission').hidden=true
  if(which==='boss'){
   impacted=roared=true;fall=10;travel=44;readyLift()
   rumble=sound.play('haul',.21,1,true);gate.target=gate.amount=0
   spot(70.24,66.5,74.2,66.5,1.73);set('fight');battle.start();return
  }
  if(which==='test'){testing=true;state.testLocks=true;spot(42.05,40.37,42.05,41.83,1.46);return}
  if(which==='resume'){
   const q=checkpoint();if(!q)return
   if(q.sarah)window.B2V5.sarah.restore4();if(q.piper)window.B2V5.piper.restore4();state.veteran=q.vet;document.body.classList.toggle('v5vet',q.vet)
   api.loadStock(q.stock);locks.splice(0,2,...q.locks)
   battle.officers.forEach((o,i)=>o.ammo=q.ammo[i])
   state.all.forEach((o,i)=>{o.hp=q.patients[i]??o.hp;if(!o.hp){o.mode='dead';o.age=8;o.attack=5}})
   if(clear())set('waiting')
   spot(36.35,65.8,39.2,65.8,1.43);return
  }
  if(which==='locks'){spot(7.2,39.1,5.7,39.1,1.46);return}
  locks.fill(true);set('waiting')
  if(which==='door'){spot(36.35,65.8,39.2,65.8,1.43);return}
  if(which==='scene'){chamber.target=chamber.amount=1;spot(40.58,65.8,43.48,66.1);start();return}
  if(which==='lift'){
   opened=true;idx=route.length;exit.target=gate.target=exit.amount=gate.amount=1
   Object.assign(a,{x:74.2,z:66.5});spot(68.1,66.5,74.2,66.5,1.35);readyLift();set('escort')
  }
 }
 function update(dt){
  if(!state.started||state.paused||state.observer||!api.health()||signReading||activeTerminal!==null){hint('');return false}
  clock+=dt;t+=dt
  const f=player()
  if(phase==='panel'){
   spot(32.82,66.32,38.1,66.1,1.61)
   if(t>=.62&&!locks[cut.j]){
    locks[cut.j]=true;sound.play('latch',.65,.91);saveLocks()
   }
   if(clear()&&t>=1.21&&!cut.final){cut.final=true;sound.play('latch',.71,.62)}
   if(t>(clear()?2.55:2.14)){
    ;({px,pz,ang,pitch}=cut);set(clear()?'waiting':'sealed')
    api.notice(clear()?'BOTH INTERLOCKS RELEASED · RETURN TO RESEARCH':'INTERLOCK 0'+(cut.j+1)+' RELEASED · 1 / 2')
    if(testing){
     const btn=document.getElementById('jump4')
     btn.hidden=false;btn.textContent=clear()?'Chamber door':'Next panel'
     btn.onclick=()=>{btn.hidden=true;if(clear())spot(36.35,65.8,39.2,65.8,1.43);else spot(7.2,39.1,5.7,39.1,1.46);render()}
    }
   }
   return true
  }
  if(phase==='fight'){
   const b=battle.b
   battle.update(dt)
   const speed=4.8*(b.hp?1:1-ease(b.t,5.14,8.62))
   travel+=dt*speed
   if(rumble?.gain)rumble.gain.gain.value=.045*speed
   if(!b.hp&&b.t>=8.62){
    rumble?.stop();sound.play('latch',.52,.77);b.landed=true
    cut={px,pz,ang,pitch};set('card');spot(74+2.09*(battle.card.x-74),66.5+2.09*(battle.card.z-66.5),battle.card.x,battle.card.z,.084)
   }
   return true
  }
  if(phase==='card'){
   spot(74+2.09*(battle.card.x-74),66.5+2.09*(battle.card.z-66.5),battle.card.x,battle.card.z,.084)
   if(t>1.62){({px,pz,ang,pitch}=cut);set('landed')}
   return true
  }
  if(phase==='landed'){battle.landing();return true}
  if(phase==='sealed'||phase==='waiting'){
   battle.collect()
   const id=available()
   hint(id===2?'Interact  ·  Speak to the scientist':id>=0?'Interact  ·  Interlock 0'+(id+1):inside()===brief&&clear()?'Research chamber unlocked':inside()===scientist?'Approach the scientist':'')
   return !!(clear()&&dist(f,a)<10)
  }
  if(phase==='reunion'){
   const e=ease(t,0,1.04)
   px=(cutFrom.x+(41.14-cutFrom.x)*e)/CELL;pz=(cutFrom.z+(66.1-cutFrom.z)*e)/CELL;orient(a,1.51,dt)
   if(t>1.1){chamber.target=0;set('conference');queue(meetings)}
  }else if(phase==='conference'){
   a.state='waiting';a.age+=dt
   if(speech(dt)){
    spot(41.14,66.1,43.48,66.1,1.42)
    set('escort');queue(bay);gap=1.8
   }else{
    const drift=.075*sin(t*.49)
    if(shot===0)spot(42.21+drift,69.14,42.31,66.1,1.43)
    if(shot===1)spot(42.49,66.84,41.14,66.1,1.62)
    if(shot===2)spot(41.51,66.86,43.48,66.1,1.48)
    if(shot===3)spot(42.09,66.16,43.48,66.1,1.57)
    if(shot===4)spot(42.18,66.46,41.14,66.1,1.65)
   }
  }else if(phase==='escort'){
   if(dist(f,a)<7||line)run=speech(dt)
   if(idx===4&&opened&&!run){a.state='waiting';a.yaw=turn(a.yaw,bearing(a,f),dt*3);hint('Patient transfer  ·  Wait for the scientist')}
   else direct(dt)
  }else if(phase==='boarding'){
   const u=ease(t,0,1.33)
   px=(cutFrom.x+(70.24-cutFrom.x)*u)/CELL;pz=(cutFrom.z+(66.5-cutFrom.z)*u)/CELL
   a.yaw=turn(a.yaw,PI,dt*4);orient(a,1.38,dt)
   if(t>1.34)board()
  }else{
   const speed=4.8*ease(phase==='ride'?t:2,0,1.58)
   travel+=dt*speed
   if(rumble?.gain)rumble.gain.gain.value=.09+.029*speed
   if(phase==='ride'){
    pitch=-.077+.0014*sin(t*32)
    if(!line&&t>1.45)talk('C14')
    if(line){
     age+=dt
     const elapsed=voice.started?voice.elapsed:age
     if(elapsed>=bank.C14[1]-.46){fall=elapsed-bank.C14[1]+.46;set('arrival')}
    }
   }else{
    fall+=dt
    if(fall>=.46&&!impacted){impacted=true;stop();sound.play('impact',1.17)}
    if(fall>=5.94&&!roared){roared=true;sound.play('roar',1.09,.91)}
    if(phase==='arrival'){
     const slam=(fall<.46?0:Math.exp(-6.2*(fall-.46))),lift=ease(fall,1.76,4.65)
     pitch=-.077-.083*ease(fall,.46,.85)+.22*lift+.061*slam*sin(41*fall)+.006*sin(45*fall)*(ease(fall,5.95,6.17)-ease(fall,7.6,8))
     ang=.021*slam*sin(55*fall)
     if(fall>=8.36){set('ready');talk('F11');said=true}
    }else if(said){
     age+=dt
     if(age>1.55){stop();said=false;set('fight');battle.start()}
    }else if(t>6)hint('')
   }
  }
  return true
 }
 function draw(){
  art.panel(locks)
  if(!riding()&&!busy())battle.officersDraw()
  if(phase==='conference'&&(shot===0||shot===1||shot===4))art.agentShot(clock,line.startsWith('F'))
  // Draw the same lining from the loading bay through the final stop.
  if(riding()||phase==='boarding'||(phase==='escort'&&gate.amount>0)){
   art.shaft(travel,gate.amount>0?gate:null)
   if(!riding())battle.draw(art,false)
  }
  if(riding()){
   if(impacted)art.pool(fall-.46)
   const live=['fight','card','landed'].includes(phase)
   battle.draw(art,live)
   if(fall>=0&&!live)art.giant(fall)
  }
 }
 const jump=document.createElement('button');jump.id='jump4';jump.style.cssText='position:fixed;top:12%;left:3%;z-index:30;background:#203531;color:#dce8d5;border:1px solid #82947e;padding:8px';jump.hidden=true;document.body.append(jump)
 function retry(){spot(70.24,66.5,74.2,66.5,1.73);set('fight');battle.start(true)}
 return {restoreWing(){if(clear())set("waiting")},battle,retry,checkpoint,a,locks,pose,draw,begin,update,interact,denyDoor,denyAt,active,near:()=>phase==='landed'?battle.near():available()>=0,
 get time(){return clock},get phase(){return phase},get busy(){return busy()},get riding(){return riding()},
 get drawWeapon(){return phase==='arrival'&&fall>=6.5},get progress(){return {idx,line,t,fall,travel,shot}}}
}
