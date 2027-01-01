import {rig} from './b2_sarah_rig.js'
import bank from './b2_sarah_voices.js'
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z), bearing=(a,b)=>Math.atan2(b.z-a.z,b.x-a.x)
const turn=(a,b,limit)=>a+Math.max(-limit,Math.min(limit,Math.atan2(Math.sin(b-a),Math.cos(b-a))))
const intro='a1 c1 a2 c2 a3 c3 a4 a5 c4 a6 c5 a7 c6 a8 c7'
const goodbye='a9 s1 a10 a11 s2 a12 s3 a13 f1 a14 f2 b1 f3 f4'
export async function encounter(api,state,nav,player,shade){
 const renderActor=await rig(api)
 const a={...nav.nearest(7.7,21,1),g:1,hp:1,yaw:-1.45,clip:'rise',elapsed:0}
 const closetDoor=levelDoors[3],door=levelDoors[8],refugeDoor=levelDoors[15]
 const landing=nav.nearest(42,29.5,1),exit=nav.nearest(25,47.7,1)
 const reach={x:42.75,z:30.14},panel={x:42.75,z:30.8}
 const index=nav.openable.indexOf(closetDoor)
 if(index>=0)nav.openable.splice(index,1)
 const baseUse=useDoor
 let phase='hidden',unlocked=false,age=0,path=[],goal=null,hold=0,poll=0,threat=null,cool=0,waiting=false
 let queue=[],speaker='',gap=0,source=null,left=0,serial=0,retreat=null,alarmed=false
 const busy=()=>['intro','access','farewell','aside'].includes(phase)
 useDoor=function(d=nearbyDoor()){
  if(d===door&&!unlocked){window.FreebuffB2Map?.events.medicalStorageLockedAttempt?.();api.notice('MEDICAL STORAGE — STAFF ACCESS REQUIRED');return false}
  return baseUse(d)
 }
 const label=document.createElement('div')
 label.style.cssText='position:fixed;z-index:17;left:50%;transform:translateX(-50%);bottom:calc(var(--hud-h,60px) + var(--safe-bottom,0px) + 12px);width:max-content;max-width:68vw;padding:6px 12px;background:#07120ee8;color:#fff;text-align:center;font:500 clamp(13px,3.6dvh,19px)/1.3 system-ui;border-radius:4px;pointer-events:none'
 label.hidden=true;document.body.append(label)
 function caption(s){label.hidden=!s;label.textContent=s}
 function silence(){
  serial++;if(source){source.onended=null;try{source.stop()}catch{}source=null}
  speaker='';left=0;caption('');CampaignDialogue.clear('sarah')
 }
 function speak(k){
  silence();speaker=k;const token=serial,[text,seconds,raw]=bank[k]
  const nurse=/^[ab]/.test(k)
  CampaignDialogue.show('sarah',nurse?'Sarah':'Frank Irons',text)
  left=seconds
  const [ctx,out]=api.audio()
  if(!ctx||ctx.state!=='running')return
  ctx.decodeAudioData(Uint8Array.from(atob(raw),c=>c.charCodeAt(0)).buffer).then(buffer=>{
   if(token!==serial)return
   source=ctx.createBufferSource();source.buffer=buffer;source.connect(out)
   source.onended=()=>{if(token===serial)left=0}
   left=buffer.duration+1;source.start()
  }).catch(()=>{})
 }
 function dialogue(dt){
  if(speaker){
   left-=dt;if(left>0)return
   const k=speaker;silence()
   gap=({a1:.45,a2:.65,a5:.95,a8:.72,a11:1.05,a13:.38,a14:.7,s3:1.05,b1:2.8,f3:1.75,f4:.6})[k]??(.5+Number(k.slice(1))%3*.1)
   if(k==='b1')set('aside')
   return
  }
  gap-=dt
  if(gap>0)return
  if(queue[0]==='f3'&&distance(a,landing)<4&&age<5.5)return
  if(queue.length)speak(queue.shift())
  else if(phase==='intro')set('lead')
  else if(phase==='aside')set('leave')
 }
 function set(next){
  phase=next;age=0;path=[];goal=null;CampaignDialogue.allow('sarah',next==='farewell'?skipDialogue:null)
  document.getElementById('v5menu').hidden=busy()
  if(busy())resetSticks()
  if(next==='intro'||next==='farewell'){
   silence();queue=(next==='intro'?intro:goodbye).split(' ');gap=.3
  }
  if(next==='lead'&&!nav.openable.includes(closetDoor))nav.openable.push(closetDoor)
  if(next==='leave'||next==='lead')resetSticks()
 }
 function skipDialogue(){
  if(!(phase==='intro'&&age>=5.4||phase==='farewell'))return
  silence();queue=[];gap=0
  set(phase==='intro'?'lead':'aside')
 }
 function clip(name,dt){
  if(a.clip!==name){a.clip=name;a.elapsed=0}
  a.elapsed+=dt
 }
 function face(b,dt){a.yaw=turn(a.yaw,bearing(a,b),dt*4.6)}
 function walk(b,dt,speed){
  if(goal!==b){goal=b;path=nav.route(a,b)}
  while(path.length&&distance(a,path[0])<.045)path.shift()
  if(!path.length){clip('idle',dt);return true}
  const q=path[0],d=distance(a,q)
  face(path[Math.min(1,path.length-1)],dt)
  if(nav.threshold(a,q)||Math.cos(a.yaw-bearing(a,q))<-.05){clip('idle',dt);return false}
  const f=Math.min(1,speed*dt/d)
  a.x+=(q.x-a.x)*f;a.z+=(q.z-a.z)*f;clip('walk',dt*speed/1.58)
  return false
 }
 const near=()=>phase==='hidden'&&!state.observer&&distance(player(),a)<3.15&&Math.cos(ang-bearing(player(),a))>.67&&nav.clear(player(),a,false)
 function interact(){
  if(!near())return false
  api.unlock();set('intro');return true
 }
 function camera(target,height,dt){
  const p=player()
  ang=turn(ang,bearing(p,target),dt*2.45)
  pitch=turn(pitch,Math.atan2(height-1.68,Math.max(.4,distance(p,target))),dt*1.55)
 }
 function scan(p,dt){
  hold-=dt;poll-=dt;cool-=dt
  const close=state.all.find(e=>e.hp&&e.g===1&&distance(e,a)<(e.traits?.[3]||1.5)+.5&&nav.clear(e,a,false))
  if(close){
   poll=0
   let score=-Infinity,escape=null
   for(let i=0;i<12;i++){
    const r=i*Math.PI/6,q=nav.nearest(a.x+2.65*Math.cos(r),a.z+2.65*Math.sin(r),1)
    if(!nav.clear(a,q)||distance(q,a)>3.3)continue
    const value=Math.min(...state.all.filter(e=>e.hp&&e.g===1).map(e=>distance(q,e)))-.12*distance(q,p)
    if(value>score){score=value;escape=q}
   }
   if(escape&&(!retreat||distance(escape,retreat)>.85))retreat=escape
  }
  if(poll>0)return
  poll=.22
  const threats=state.all.filter(e=>e.hp>0&&e.g===1&&
   ((distance(e,a)<6&&nav.clear(a,e))||(distance(e,p)<7&&nav.clear(p,e))))
  threat=threats.sort((u,v)=>distance(a,u)-distance(a,v))[0]
  if(!threat)return
  if(hold<=0&&cool<=0&&!speaker){
   const lines=distance(a,threat)<2.4?['b5 e3','b2']:['b3 e1','b4 e2','b6','b2']
   queue=lines[Math.floor(Math.random()*lines.length)].split(' ');gap=.08;cool=12;alarmed=true
  }
  hold=2.25
  const dir=bearing(threat,p)+(threats.length>1?.45:.25),r=threats.length>1?2.8:1.85
  const q=nav.nearest(p.x+r*Math.cos(dir),p.z+r*Math.sin(dir),1)
  if(!close&&distance(q,p)<3.5&&nav.clear(p,q,false)&&distance(q,threat)>distance(p,threat)&&(!retreat||distance(q,retreat)>.85))retreat=q
 }
 function update(dt){
  const p=player(),d=distance(p,a)
  if(state.observer){caption('');return}
  age+=dt
  if(phase==='hidden'){
   if(!state.veteran){label.style.color='#d3f0be';caption(near()?'Interact  ·  Talk to Sarah':'')}
   return
  }
  if(phase==='intro'||phase==='farewell'){
   if(phase==='intro'&&d<1.55){
    const k=Math.min(dt*2,1),x=px+(8.35/CELL-px)*k,z=pz+(19.35/CELL-pz)*k
    if(pass(x,z)){px=x;pz=z}
   }
   face(p,dt)
   if(phase==='intro'&&age<5.4){a.clip='rise';a.elapsed=Math.max(0,age-1.4)}
   else clip(/^[ab]/.test(speaker)?'talk':'idle',dt)
   camera(a,phase==='intro'?.8+.56*Math.min(1,a.elapsed/4+(a.clip!=='rise'?1:0)):1.36,dt)
   if(phase==='intro'&&age>=5.4)CampaignDialogue.allow('sarah',skipDialogue)
   dialogue(dt);return
  }
  if(phase==='lead'){
   scan(p,dt);dialogue(dt)
   if(hold>0){
    if(retreat&&threat&&distance(a,retreat)>.36&&distance(a,threat)<distance(retreat,threat)+.6)walk(retreat,dt,2.55)
    else {clip('idle',dt);face(threat||p,dt)}
    return
   }
   if(alarmed){alarmed=false;retreat=null;if(!speaker&&Math.random()<.6){queue=['b7','e4'];gap=.35}}
   waiting=waiting?d>3.2:d>5.4
   if(waiting){clip('idle',dt);face(p,dt);return}
   if(walk(landing,dt,1.68)){
    face(p,dt)
    if(distance(p,reach)<=1.25){if(!speaker)caption('Step back to give Sarah room');return}
    if(!speaker)caption('')
    if(d<3.6&&nav.clear(p,a,false)&&!speaker&&!queue.length&&!pendingUse)set('access')
   }
   return
  }
  if(phase==='access'){
   camera(a,1.27,dt)
   const range=distance(a,reach)
   if(range>.025){
    const k=Math.min(1,dt*1.48/range)
    face(reach,dt);a.x+=(reach.x-a.x)*k;a.z+=(reach.z-a.z)*k
    clip('walk',dt);age=0;return
   }
   face(panel,dt);clip('door',dt)
   if(age>=2.25&&!unlocked){unlocked=true;api.notice('MEDICAL STORAGE UNLOCKED')}
   if(age>=4.3)set('farewell')
   return
  }
  if(phase==='aside'||phase==='leave'){
   if(!goal&&distance(a,landing)>.05&&distance(a,reach)<1.65){
    const k=Math.min(1,dt*1.85/distance(a,landing))
    face(landing,dt)
    if(Math.cos(a.yaw-bearing(a,landing))>.2){a.x+=(landing.x-a.x)*k;a.z+=(landing.z-a.z)*k}
    clip('walk',dt)
   }else
   if(walk(exit,dt,1.85)){
    if(!refugeDoor.target)refugeDoor.target=1
    if(refugeDoor.amount>.96){
     a.x=Math.max(22,a.x-dt*1.7);a.yaw=Math.PI;clip('walk',dt)
     if(a.x<=22){refugeDoor.target=0;set('safe')}
    }
   }
   if(phase==='aside'){
    if(age<2.65)camera(a,1.32,dt)
    else if(!queue.includes('f3')&&speaker!=='f3')camera(door,1.32,dt)
    dialogue(dt)
   }
   return
  }
  clip('idle',dt);if(d<5)face(p,dt)
 }
 function draw(){
  const p=player()
  if(distance(p,a)>19||Math.cos(ang-bearing(p,a))<-.2||!nav.clear(p,a,false))return
  shade(a);renderActor(a)
 }
 return {resumeLead(q){Object.assign(a,q);set("lead")},restore4(){unlocked=true;set("safe");a.x=20;a.z=47},actor:a,draw,update,near,interact,get busy(){return busy()},get phase(){return phase},get unlocked(){return unlocked},get reaction(){return hold>0},get line(){return speaker}}
}
