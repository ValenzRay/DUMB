import {research} from './clive.js'
import {rescue} from './piper.js'
import {encounter} from './b2_sarah.js'
import {navigation} from './b2_v5_nav.js'
import {loadCombat,pose,events,durations} from './grey1/combat4.js'
import {psychicMass} from './grey1/plasma.js'
import {Vector3} from './grey1/three.js'
const {sin,cos,atan2,hypot,random,PI}=Math
const rand=(a,b)=>a+random()*(b-a), clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const delta=(a,b)=>atan2(sin(b-a),cos(b-a)),dist=(a,b)=>hypot(a.x-b.x,a.z-b.z)
const angle=(a,b)=>atan2(b.z-a.z,b.x-a.x), facing=(a,b)=>delta(a.yaw,angle(a,b))
const spawns=[[1,8,9],[6,18,13],[2,8,27],[3,24,20],
 [2,23,8,2],[4,29,13,2],[7,31,6,2],[8,30,26,3]]
// Visual range, reaction time, search seconds, physical reach and gait variation.
const traits=[null,[8,.83,4,1.42,1],[10,.68,5,1.28,1.04],[9,.51,6,1.68,1],[7.6,1.06,3.5,1.38,1.09],[10,.43,5,1.42,1.16],[11,.73,6,1.87,.97],[8,.54,5,1.65,1.07],[13,.3,7,1.36,1.12]]
const player=()=>({x:px*CELL,z:pz*CELL})
const turn=(a,b,dt,speed=3.1)=>{a.yaw+=clamp(facing(a,b),-dt*speed,dt*speed)}
function localToWorld(a,v){
 return {x:a.x+v.z*cos(a.yaw)+v.x*sin(a.yaw),z:a.z+v.z*sin(a.yaw)-v.x*cos(a.yaw),y:v.y}
}
function soundMixer(api,nav){
 const clips={},pending=new Set()
 function play(a,kind){
  const [ctx,out]=api.audio(),p=player(),d=dist(a,p)
  if(!ctx||ctx.state!=='running'||!out||d>15)return
  const tone=kind==='cast'||kind==='burst'||kind==='hook'||kind==='impact'
  const name=(kind==='death'?'death_':'hit_')+(random()<.5?1:2)
  if(!tone&&!clips[name]){
   if(!pending.has(name)){
    pending.add(name);const start=performance.now()
    PatientCombatVoiceBank.decode(ctx,name).then(buf=>{clips[name]=buf;if(performance.now()-start<240)emit(buf)}).catch(()=>{}).finally(()=>pending.delete(name))
   }
   return
  }
  emit(clips[name])
  function emit(buf){
   let t=ctx.currentTime,g=ctx.createGain(),src=tone?ctx.createOscillator():ctx.createBufferSource()
   const vol=(nav.clear(a,p)?.9:.22)/(1+(d/5.8)**2)
   if(tone){
    const [from,to,dur,level]={cast:[86,410,1.1,.06],burst:[530,48,.42,.15],hook:[52,117,.64,.095],impact:[118,30,.21,.25]}[kind]
    src.type='triangle';src.frequency.setValueAtTime(from,t);src.frequency.exponentialRampToValueAtTime(to,t+dur)
    g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(level*vol,t+dur*.2);g.gain.exponentialRampToValueAtTime(.0001,t+dur);src.stopAt=t+dur
   }else{
    src.buffer=buf;src.playbackRate.value=(kind==='distress'?.66:kind==='death'?.89:.95)*a.voice
    g.gain.value=vol*(kind==='distress'?.46:1.28)
   }
   src.connect(g)
   if(ctx.createStereoPanner){const pan=ctx.createStereoPanner();pan.pan.value=clamp(sin(angle(p,a)-ang),-.93,.93);g.connect(pan);pan.connect(out)}
   else g.connect(out)
   src.start();if(tone)src.stop(src.stopAt)
  }
 }
 return play
}
export async function boot(api){
 const {actors,source}=await loadCombat(),nav=navigation(),audio=soundMixer(api,nav)
 const state={observer:false,paused:false,shortcut:false,veteran:false,time:0,all:[],balls:[],wardClear:false}
 const all=state.all,balls=state.balls
 const clive=await research(api,state,player)
 const piper=await rescue(api,state,nav,player)
 const sarah=await encounter(api,state,nav,player,shadeFloor)
 let last=player(),nextStep=0,fall=0,dirty=true,redraw=0,menu
 function change(a,mode,wait=0){
  a.mode=mode;a.age=0;a.wait=wait;a.moving=false;a.path=[];a.focus=null;a.repath=0;a.stuck=0
 }
 function resetPatients(){
  all.length=balls.length=0;state.wardClear=false;dirty=true
  for(const [id,x,z,g=1] of spawns){
   const rig=actors[id-1],a={...nav.nearest(x*CELL,z*CELL,g),id,g,rig,mask:10+all.length,yaw:rand(-PI,PI),hp:100,voice:rand(.81,1.06),
    marks:new Set(),stride:rand(0,4),sense:rand(0,.21),social:rand(1,5),distress:rand(3,12),cool:0,seen:false,alert:0,memory:null,attack:-1,
    spell:0,shot:false,hand:false,traits:traits[id],rate:rand(.93,1.06),gaze:0}
   change(a,'rest',rand(.2,3.2));all.push(a)
  }
 }
 resetPatients()
 function wander(a){
  const pool=nav.pools[a.g];let next,score=-Infinity
  for(let i=0;i<18;i++){
   const b=nav.point(pool[Math.floor(random()*pool.length)]),d=dist(a,b)
   const s=rand(0,5)-Math.abs(d-(a.g===1?10:a.g===2?6:3))*.83+(get(a.x/CELL,a.z/CELL)!==get(b.x/CELL,b.z/CELL)?1.65:0)
   if(s>score){next=b;score=s}
  }
  change(a,'wander');a.path=nav.route(a,next)
 }
 function aware(a,p,direct){
  a.memory={x:p.x,z:p.z};a.alert=a.traits[2];a.seen=direct
  if(['pursuit','attack','hit','notice'].includes(a.mode))return
  change(a,'notice',a.traits[1]*a.rate*(direct?1:1.3))
  if(random()<.45)audio(a,'distress')
 }
 function noise(radius){
  if(state.observer||state.paused)return
  const p=player(),group=nav.region(p.x,p.z)
  for(const a of all)if(a.hp&&a.g===group&&dist(a,p)<radius*(nav.clear(a,p)?1:.36)&&!a.seen)aware(a,p,false)
 }
 function sense(a,p,d,allowed){
  a.sense=rand(.105,.21)
  const visible=allowed&&d<a.traits[0]&&(d<1.85||Math.abs(facing(a,p))<(a.alert>0?2.02:1.13))&&nav.clear(a,p)
  a.seen=visible
  if(visible)aware(a,p,true)
  if(a.alert>0||a.mode!=='wander'||a.social>0||a.id===8)return
  a.social=rand(2,6)
  const other=all.find(b=>a!==b&&a.g===b.g&&b.hp&&dist(a,b)<3.1&&Math.abs(facing(a,b))<1.45&&nav.clear(a,b))
  if(other&&random()<.54){change(a,'glance',rand(.65,1.55));a.focus=other;a.social=rand(10,24)}
 }
 function walk(a,dt,run){
  while(a.path.length&&dist(a,a.path[0])<.085)a.path.shift()
  if(!a.path.length)return false
  const target=a.path[0],aim=a.path[Math.min(2,a.path.length-1)]
  turn(a,Math.abs(delta(angle(a,aim),angle(a,target)))>1?target:aim,dt,run?5.1:3.6)
  if(Math.abs(facing(a,target))>1.35&&dist(a,target)>.19||nav.threshold(a,target))return true
  const rate=(run?1.16:1.08)*a.rate*a.traits[4],v=a.rig.settings(run?3:1).speed*rate
  const d=dist(a,target),travel=Math.min(d,v*dt),dx=(target.x-a.x)/d,dz=(target.z-a.z)/d
  let x=a.x+dx*travel,z=a.z+dz*travel
  for(const b of all){
   if(a===b||!b.hp||a.g!==b.g)continue
   const gap=dist(a,b)
   if(gap<.78&&dist({x,z},b)<gap){
    const side=(a.mask+b.mask)%2?1:-1
    x+=(-dz*side-dx*.52)*travel;z+=(dx*side-dz*.52)*travel
    if(gap<.47&&dist({x,z},b)<gap){x=a.x;z=a.z;break}
   }
  }
  if(!state.observer&&dist({x,z},player())<.65&&dist({x,z},player())<dist(a,player()))return true
  if(nav.valid(x,z,a.g)&&hypot(a.x-x,a.z-z)>.0001){
   if(window.FreebuffB2Map?.engine)for(const door of nav.openable){
    if(Math.abs(x-door.x)<1.6&&Math.abs(z-door.z)<1.6)window.FreebuffB2Map.onPatientDoorPassage({door,from:a,to:{x,z}})
   }
   a.stride+=hypot(x-a.x,z-a.z)/v*rate;a.x=x;a.z=z;a.moving=true
  }
  if(!a.progress||dist(a,a.progress)>.29){a.progress={x:a.x,z:a.z};a.stuck=0}
  else if((a.stuck+=dt)>1.35){a.path=[];a.repath=0;a.stuck=0;return false}
  return true
 }
 function launch(a){
  const rig=a.rig,cast=a.attack===2
  pose(rig,source,a.attack,events[a.attack])
  const start=localToWorld(a,cast?rig.b[10].localToWorld(new Vector3(0,-.061,.026)):rig.b[4].getWorldPosition(new Vector3()).add(new Vector3(0,.155,.13)))
  if(!nav.clear(a,start)||nav.region(start.x,start.z)!==a.g)return
  balls.push({...start,g:a.g,yaw:a.yaw,age:0,tail:[],cast});audio(a,'burst')
 }
 function attack(a,id){
  change(a,'attack');a.attack=id;a.shot=false;a.cool=durations[id]+rand(.38,1.15)
  if(id===2||id===9){a.spell=rand(5.4,8.7);audio(a,'cast')}
  else audio(a,id===1?'hook':'distress')
 }
 function advance(a,p,dt,group){
  a.age+=dt;a.moving=false
  if(!a.hp){if(a.age>=durations[a.attack])a.mode='dead';return}
  const d=dist(a,p),allowed=group===a.g
  a.social-=dt;a.distress-=dt;a.cool-=dt;a.spell-=dt;a.repath-=dt;a.alert=Math.max(0,a.alert-dt)
  if(!allowed)a.seen=false
  if((a.sense-=dt)<=0)sense(a,p,d,allowed)
  if(a.mode==='attack'){
   const id=a.attack
   if(a.seen&&a.age<events[id]-.26)turn(a,p,dt,2.9)
   if(!a.shot&&a.age>=events[id]){
    a.shot=true
    if(id===2||id===9){if(allowed)launch(a)}
    else if(allowed&&d<a.traits[3]+.26&&Math.abs(facing(a,p))<1.08&&nav.clear(a,p)){api.hurt(id===1?22:11);audio(a,'impact')}
   }
   if(a.age>=durations[id])change(a,'pursuit')
   return
  }
  if(a.mode==='hit'){if(a.age>=durations[a.attack]*.76)change(a,'pursuit');return}
  if(a.mode==='notice'){turn(a,a.memory,dt);if(a.age>a.wait)change(a,'pursuit');return}
  if(a.mode==='pursuit'){
   if(a.alert<=0||!a.memory){change(a,'search',rand(1.3,3));return}
   if(a.seen&&d<a.traits[3]){
    turn(a,p,dt,4.6)
    if(a.cool<=0&&Math.abs(facing(a,p))<.53){
     let id=0
     if([3,7,8].includes(a.id)&&(a.hand||random()<.5))id=1
     else if(a.id===6&&a.hand)id=8
     a.hand=id===0;attack(a,id)
    }
    return
   }
   if(a.seen&&a.spell<=0&&a.cool<=0&&[2,5,8].includes(a.id)&&d>2.2&&d<10.5&&Math.abs(facing(a,p))<.57&&nav.clear(a,p)){
    attack(a,a.id===8?2:9);return
   }
   if(a.repath<=0){a.path=nav.route(a,a.memory);a.repath=rand(.32,.6)}
   if(!walk(a,dt,true)){
    turn(a,a.memory,dt)
    if(!a.seen)change(a,'search',rand(1.8,3.4))
   }
   return
  }
  if(a.mode==='search'){a.yaw+=dt*1.36*cos(1.64*a.age);if(a.age>a.wait){a.alert=0;a.memory=null;wander(a)}return}
  if(a.mode==='wander'){
   if(!walk(a,dt,false))change(a,'rest',rand(.8,3.4))
   else if(a.distress<0&&a.id!==8){
    a.distress=rand(13,31)
    if(random()<(a.id===1||a.id===4?.76:.33)){change(a,'distress',rand(1.6,2.65));audio(a,'distress')}
   }
  }else if(a.age>a.wait)wander(a)
 }
 function projectile(b,p,dt,group){
  const d=dist(b,p),before={x:b.x,z:b.z,y:b.y}
  b.age+=dt
  if(b.age>5||state.observer)return false
  if(b.age<1.68&&group===b.g)b.yaw+=clamp(delta(b.yaw,angle(b,p)),-1.22*dt,1.22*dt)
  const v=dt*(b.cast?4.7:3.85)
  b.x+=cos(b.yaw)*v;b.z+=sin(b.yaw)*v;b.y+=(1.35-b.y)*Math.min(1,v/Math.max(.6,d))
  if(nav.region(b.x,b.z)!==b.g||!nav.clear(before,b))return false
  if(group===b.g&&dist(b,p)<.45&&nav.clear(b,p)){api.hurt(b.cast?18:14);audio(b,'impact');return false}
  b.tail.unshift(before);if(b.tail.length>5)b.tail.pop()
  return true
 }
 function step(dt){
  if(state.paused||!state.started||api.blocked())return false
  if(state.testLocks)return false
  piper.update(dt);if(piper.busy)return true
  sarah.update(dt);if(sarah.busy)return true
  const p=player(),group=state.observer?0:nav.region(p.x,p.z)
  state.time+=dt;nextStep-=dt;redraw-=dt
  if(!state.observer&&dist(last,p)>.006&&nextStep<=0){noise(3.65);nextStep=.38}
  last=p
  let visible=get(px,pz)===ward||get(px,pz)===refuge||balls.length>0||dist(player(),sarah.actor)<19
  for(const a of all){
   advance(a,p,dt,group)
   if(a.mode!=='dead'&&inView(a))visible=true
  }
  for(let i=balls.length-1;i>=0;i--)if(!projectile(balls[i],p,dt,group))balls.splice(i,1)
  if(dirty||visible&&redraw<=0){dirty=false;redraw=.055;return true}
  return false
 }
 function aim(x,y,r){
  if(clive.riding)return clive.battle.aim(x,y,r)
  const {mask}=api;let best=null,value=Infinity
  for(let j=Math.max(0,Math.floor(y)-r);j<=Math.min(VH-1,Math.floor(y)+r);j++)for(let i=Math.max(0,Math.floor(x)-r);i<=Math.min(VW-1,Math.floor(x)+r);i++){
   const k=j*VW+i,a=all[mask[k]-10],ds=(i-x)**2+(j-y)**2
   if(a?.hp&&ds<value&&nav.clear(player(),a,false)){best={a,k};value=ds}
  }
  return best
 }
 function hit(h,amount){
  if(h?.boss)return clive.battle.hit(h,amount)
  if(!h||state.observer||!h.a.hp)return
  const {a,k}=h
  if(amount===10&&dist(a,player())>1.5)return
  a.hp=Math.max(0,a.hp-amount);window.wingHit(a.mask-8,amount,a.hp);a.marks.add(surface[k])
  audio(a,a.hp?'hit':'death')
  if(a.hp){
   a.alert=a.traits[2];a.memory=player()
   if(a.mode!=='hit'&&!(a.mode==='attack'&&a.age>events[a.attack]-.32)){change(a,'hit');a.attack=head[k]?4:3}
  }else{
   a.attack=5+fall++%3;change(a,'fall');a.seen=false
   if(a.g===2&&all.every(b=>b.g!==2||!b.hp)){state.wardClear=true;api.notice('HOLDING WARD CLEAR')}
  }
  dirty=true
 }
 // Render into B2's existing depth and target buffers. Share one rig per variant,
 // but retain an independent sampled skin and wound map for every patient.
 const surface=new Uint16Array(VW*VH),head=new Uint8Array(VW*VH)
 const {mask,actorDepth,project}=api
 const ease=(lo,hi,x)=>{const v=clamp((x-lo)/(hi-lo),0,1);return v*v*(3-2*v)}
 function inView(a){
  const x=a.x-px*CELL,z=a.z-pz*CELL,f=x*cos(ang)+z*sin(ang)
  return f> -1.6&&f<23&&Math.abs(z*cos(ang)-x*sin(ang))<f*.68+2.1
 }
 const bases=new Map()
 function sample(a){
  const r=a.rig,geo=r.mesh.geometry,attr=geo.attributes,n=attr.position.count
  if(!bases.has(r))bases.set(r,Uint8Array.from(attr.color.array,c=>255*(c<=.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-.055)))
  if(!a.skin)a.skin=new Float32Array(n*5)
  const action=['attack','hit','fall','dead'].includes(a.mode),t=action?Math.min(durations[a.attack],a.age):a.age
  const frame=a.mode+':'+(action?a.attack:0)+':'+Math.floor(t*(dist(a,player())<7?24:12))
  if(frame===a.frame)return
  a.frame=frame
  if(action)pose(r,source,a.attack,t)
  else{
   const focus=a.focus||(a.seen?a.memory:null)
   const track=focus?{x:-clamp(facing(a,focus),-1.06,1.06),y:focus===a.focus?.04:clamp((r.rest[4].y-1.56)/Math.max(.8,dist(a,focus)),-.36,.24)}:null
   const motion=a.moving?(a.mode==='pursuit'?3:1):a.mode==='notice'?2:0
   r.pose(motion,a.moving?a.stride:t,track)
   if(a.mode==='distress'){
    const k=ease(0,.47,t)*ease(a.wait,a.wait-.44,t)
    const b=r.b;b[1].rotation.x+=.24*k;b[4].rotation.z+=.19*k
    b[5].rotation.set(-1.12*k,0,-.26*k);b[6].rotation.x=-2.02*k;b[7].rotation.z=.32*k
    r.mesh.updateMatrixWorld(true)
   }
  }
  const id=action?a.attack:-1,cast=id===2,burst=id===9
  const settle=id===7?ease(.85,1.24,t):id===5||id===6?ease(.64,.92,t/durations[id]):0
  let spark=null,core=null,power=0,mind=0
  a.orb=null
  if(cast||burst||id===1){
   const point=i=>r.b[i].getWorldPosition(new Vector3())
   const palm=r.b[10].localToWorld(new Vector3(0,-.061,.026))
   core=point(4).add(new Vector3(0,.165,.01))
   const path=cast?[core,point(3),point(8),point(9),point(10),palm]:[point(2),point(8),point(9),point(10)]
   const f=(cast?ease(.45,1.75,t):ease(.23,1.01,t))*(path.length-1),idx=Math.min(path.length-2,Math.floor(f))
   spark=path[idx].clone().lerp(path[idx+1],f-idx)
   power=cast?.98*ease(.46,.82,t)*ease(2.16,1.91,t):burst?0:.31*ease(.16,.65,t)*ease(1.25,1,t)
   mind=cast?.55*ease(.08,.48,t)*ease(1.94,.64,t):burst?(.78+.13*sin(31*t))*ease(.17,1.3,t)*ease(1.84,1.45,t):0
   if((cast||burst)&&t<events[id])a.orb={...localToWorld(a,cast?palm:core.clone().add(new Vector3(0,0,.13))),cast,size:(cast?.31:.365)*ease(events[id]-(cast?.55:.17),events[id],t)}
  }
  r.mesh.skeleton.update()
  const m=r.mesh.skeleton.boneMatrices,w=attr.skinWeight.array,j=attr.skinIndex.array,p=attr.position.array,normal=attr.normal.array,s=a.skin
  for(let i=0,h=0;i<n;i++,h+=5){
   const l=j[4*i]*16,k=j[4*i+1]*16,u=w[4*i],v=1-u,x=p[i*3],y=p[i*3+1],z=p[i*3+2]
   for(let o=0;o<3;o++)s[h+o]=u*(m[l+o]*x+m[l+4+o]*y+m[l+8+o]*z+m[l+12+o])+v*(m[k+o]*x+m[k+4+o]*y+m[k+8+o]*z+m[k+12+o])
   s[h+3]=normal[i*3]*m[l+1]+normal[i*3+1]*m[l+5]+normal[i*3+2]*m[l+9]
   s[h+4]=spark?(power*ease(cast?.148:.248,0,hypot(s[h]-spark.x,s[h+1]-spark.y,s[h+2]-spark.z))+mind*ease(.224,.034,hypot(s[h]-core.x,s[h+1]-core.y,s[h+2]-core.z))):0
   s[h+1]-=settle*Math.min(.078,.92*Math.max(s[h+1],0))
  }
 }
 function tri(a,A,B,C,color,face,cranial){
  if(!A||!B||!C)return
  const x0=Math.max(0,Math.floor(Math.min(A[0],B[0],C[0]))),x1=Math.min(VW-1,Math.floor(Math.max(A[0],B[0],C[0]))),y0=Math.max(0,Math.floor(Math.min(A[1],B[1],C[1]))),y1=Math.min(VH-1,Math.floor(Math.max(A[1],B[1],C[1])))
  if(x0>x1||y0>y1)return
  const dx=B[0]-A[0],dy=B[1]-A[1],ex=C[0]-A[0],ey=C[1]-A[1],det=dx*ey-dy*ex
  if(Math.abs(det)<.0001)return
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const u=((x+.5-A[0])*ey-(y+.5-A[1])*ex)/det,v=((y+.5-A[1])*dx-(x+.5-A[0])*dy)/det
   if(u<0||v<0||u+v>1)continue
   const i=x+y*VW,z=1/((1-u-v)*A[2]+u*B[2]+v*C[2])
   if(z>=actorDepth[i])continue
   actorDepth[i]=z;mask[i]=a.hp?a.mask:0;surface[i]=face;head[i]=cranial
   pix[i*4]=color[0];pix[i*4+1]=color[1];pix[i*4+2]=color[2]
  }
 }
 function shadeFloor(a){
  const cp=cos(pitch),sp=sin(pitch),ca=cos(ang),sa=sin(ang)
  const fallen=a.hp?0:ease(.43,1.42,a.age),long=.44+fallen*.79,wide=a.id===3?.62:.48
  const q=project(a.x,.01,a.z);if(!q)return
  const reach=Math.min(VW,Math.ceil(proj*(long+.25)*q[2]*1.7))
  const f=cos(a.yaw),r=sin(a.yaw),dx=px*CELL-a.x,dz=pz*CELL-a.z
  for(let y=Math.max(0,Math.floor(q[1]-reach));y<Math.min(VH,q[1]+reach);y++){
   const v=(VH/2-y-.5)/VH,dy=sp+v*cp;if(dy>=-.01)continue
   const z=-1.68/dy,front=z*(cp-v*sp)
   for(let x=Math.max(0,Math.floor(q[0]-reach));x<Math.min(VW,q[0]+reach);x++){
    const i=y*VW+x
    if(Math.abs(actorDepth[i]-z)>.055)continue
    const side=z*(x+.5-VW*.5)/proj,u=dx+front*ca-side*sa,vv=dz+front*sa+side*ca
    const h=((u*f+vv*r)/long)**2+((vv*f-u*r)/wide)**2
    if(h<1){const v=1-.43*(1-h)**2;pix[4*i]*=v;pix[4*i+1]*=v;pix[4*i+2]*=v}
   }
  }
 }
 function body(a){
  if(!inView(a))return
  const p=player(),d=dist(a,p)
  if(d>2.5&&!nav.clear(p,a,false)){
   const side={x:.66*sin(ang),z:-.66*cos(ang)}
   if(!nav.clear(p,{x:a.x+side.x,z:a.z+side.z},false)&&!nav.clear(p,{x:a.x-side.x,z:a.z-side.z},false))return
  }
  shadeFloor(a);sample(a)
  const r=a.rig,g=r.mesh.geometry,s=a.skin,ind=g.index.array,col=bases.get(r),bones=g.attributes.skinIndex.array
  const sa=sin(a.yaw),ca=cos(a.yaw),q=a.screen??=[],rgb=[0,0,0]
  for(let h=0,i=0;h<s.length;h+=5,i++)q[i]=project(a.x+s[h+2]*ca+s[h]*sa,s[h+1]+.009,a.z+s[h+2]*sa-s[h]*ca)
  const lighting=lightAt(get(a.x/CELL,a.z/CELL),a.x,1.12,a.z)
  const tint=lighting.rgb.slice()
  for(const [i,u,v,w] of lighting.local){const loss=unstableFixtures[i].loss;tint[0]-=u*loss;tint[1]-=v*loss;tint[2]-=w*loss}
  const light=Math.max(.39,.96-d*.021)
  for(let k=0;k<ind.length;k+=3){
   const x=ind[k],y=ind[k+1],z=ind[k+2],f=k/3
   const bright=(.87+.22*(s[x*5+3]+s[y*5+3]+s[z*5+3])/3)*light
   const glow=(s[x*5+4]+s[y*5+4]+s[z*5+4])/3
   for(let h=0;h<3;h++){
    let c=(col[x*3+h]+col[y*3+h]+col[z*3+h])*bright*clamp(.43+.67*tint[h],.55,1.12)/3
    if(a.marks.has(f))c=c*.28+(h===0?73:h===1?12:94)
    rgb[h]=c+glow*(h===0?114:h===1?42:203)
   }
   tri(a,q[x],q[y],q[z],rgb,f,bones[4*x]===4)
  }
 }
 let plasma=[],stamp=-1
 function energy(o,size,opacity,cast){
  if(size<.01)return
  const q=project(o.x,o.y,o.z);if(!q)return
  const [x,y,inv]=q,w=Math.min(VW,size*inv*proj),h=w*VH/proj
  if(stamp!==Math.floor(state.time*18)){plasma=[];stamp=Math.floor(state.time*18)}
  const tex=plasma[+cast]??=psychicMass(state.time,cast?.22:.72)
  for(let j=Math.max(0,Math.floor(y-h/2));j<Math.min(VH,y+h/2);j++)for(let i=Math.max(0,Math.floor(x-w/2));i<Math.min(VW,x+w/2);i++){
   const k=i+j*VW;if(1/inv>actorDepth[k]+.04)continue
   const l=4*(clamp(Math.floor((i-x)/w*48+24),0,47)+48*clamp(Math.floor((j-y)/h*48+24),0,47)),alpha=tex[l+3]/255*opacity
   for(let c=0;c<3;c++)pix[k*4+c]=pix[k*4+c]*(1-alpha)+tex[l+c]*alpha
  }
 }
 function draw(){
  if(!state.started)return
  clive.draw();if(clive.busy||clive.riding)return
  for(const a of all)if(!a.hide)body(a)
  sarah.draw();piper.draw()
  for(const a of all)if(a.orb&&a.mode==='attack'&&!a.shot)energy(a.orb,a.orb.size,.88,a.orb.cast)
  for(const b of balls){
   const size=b.cast?.31:.365
   for(let j=b.tail.length-1;j>=0;j--)energy(b.tail[j],size*(.85-j*.12),.45-j*.075,b.cast)
   energy(b,size,1,b.cast)
  }
 }
 const runtime=window.B2BriefingRuntime,oldMove=move,oldFeet=B2Acoustics.advanceFeet,oldDoors=stepDoors
 const byId=id=>document.getElementById(id)
 function idle(){return !state.started||state.paused||state.observer}
 function bypass(){
  state.shortcut=true
  window.B2BriefingRuntime={
   ready:true,locked:()=>false,draw:runtime.draw,tick:()=>false,
   denyAt:(x,z)=>clive.denyAt(x,z),
   denyDoor:d=>clive.denyDoor(d)
  }
  byId('briefingMission').hidden=true
 }
 B2Acoustics.advanceFeet=(...args)=>{if(!idle())oldFeet(...args)}
 stepDoors=dt=>{
  if(state.paused)return false
  if(!state.observer)return oldDoors(dt)
  let changed=false
  for(const d of levelDoors){
   const before=d.amount
   d.amount+=Math.sign(d.target-before)*Math.min(Math.abs(d.target-before),dt*(d.kind==='cargo'?1:2.2))
   if(d.amount!==before){changed=true;B2Acoustics.doorMotion(d,before,d.amount)}
  }
  return changed
 }
 move=(dx,dz)=>{
  if(state.paused)return
  if(!state.observer){
   const x=px,z=pz
   oldMove(dx,dz)
   for(const a of all)if(a.hp&&dist(player(),a)<.6&&dist(player(),a)<hypot(x*CELL-a.x,z*CELL-a.z)){px=x;pz=z;break}
   return
  }
  // A silent camera passes through doors without changing their state.
  const allow=(x,z)=>{
   const id=get(x,z)
   if(!id||z>=42)return false
   for(const u of [-.085,.085])for(const v of [-.085,.085]){
    if(!openEdge(id,get(x+u,z+v))||furnishingBlocked(x+u,z+v))return false
   }
   return true
  }
  if(allow(px+dx*.56,pz))px+=dx*.56
  if(allow(px,pz+dz*.56))pz+=dz*.56
 }
 const style=document.createElement('style')
 style.textContent=`
 #dialogue3,#prompt3{position:fixed;z-index:38;left:50%;transform:translateX(-50%);padding:6px 12px;text-align:center;pointer-events:none;background:#04100fde;color:#f7f5e7;box-sizing:border-box;font:600 clamp(12px,3.55dvh,17px)/1.33 system-ui;border-radius:3px}
 #dialogue3{width:max-content;max-width:72vw;bottom:calc(var(--hud-h) + 6px + var(--safe-bottom))}
 #prompt3{top:7px;font:600 12px monospace;color:#d5ecc5;max-width:58vw}
 body.film3 :is(#statusBar,.stick,#rookieCue,#rookiePrompt,#useButton,#crosshair,#briefingMission,#v5menu,#briefingSpeaker){display:none!important}
 body.film3 #screen,body.film3 #handLayer{height:100%}
 body.film3 #dialogue3{bottom:max(4dvh,env(safe-area-inset-bottom));max-width:85vw}
 @media(orientation:landscape) and (max-height:490px){
 body #briefingLaunch section{padding:7px 14px;margin:0}
 body #briefingLaunch section button{min-height:30px;padding:5px;font-size:13px}
 body #briefingLaunch section p{display:none}
 body #briefingLaunch section h2{font-size:18px;margin:2px 0 6px}
 body #briefingLaunch section .v5pair{gap:4px}
 }
 body #briefingLaunch{overflow:auto;align-items:safe center}
 body #briefingLaunch section{box-sizing:border-box;max-height:98dvh;overflow:auto}
 body #briefingLaunch #briefingLoad{display:none}
 body #briefingLaunch #briefingLoad.error{display:block}
 
 #briefingLaunch{background:radial-gradient(ellipse at 50% 16%,#20332f,#0c1413 78%);font:14px system-ui}
 #briefingLaunch section,#lab section{background:#13221ff5;border:1px solid #43584e;border-radius:12px;padding:clamp(14px,4dvh,28px);margin:8px;width:min(540px,94vw);max-width:540px;box-shadow:0 14px 42px #03090866;text-align:left}
 .v5eyebrow{font:bold 12px monospace;letter-spacing:.14em;color:#b6d4a3}
 #briefingLaunch h2,#lab h2{font:600 clamp(21px,6dvh,29px) system-ui;letter-spacing:-.025em;color:#eef4e9;margin:6px 0}
 #briefingLaunch p,#lab p{font:14px/1.4 system-ui;margin:6px 0 13px;color:#bdcec7}
 #briefingLaunch button,#lab button,#v5menu{background:#21332e;color:#e1eae4;border:1px solid #50635c;border-radius:7px;min-height:42px;padding:8px;font:600 14px system-ui;touch-action:manipulation}
 #briefingLaunch button.selected,#lab button.selected{background:#badaaa;color:#112217;border-color:#c5e6b5}
 #briefingLaunch button:active,#lab button:active,#v5menu:active{filter:brightness(1.35)}
 #briefingLaunch #briefingEnter{width:100%;margin-top:8px;min-height:34px;font-size:13px}
 .v5pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}
 #briefingLaunch #briefingLoad{font:11px monospace;color:#b1c7bc;margin:7px 0 0}
 #v5menu{position:fixed;right:max(10px,env(safe-area-inset-right));top:max(6px,env(safe-area-inset-top));z-index:9;font:600 12px monospace;min-height:34px;background:#101b19db;color:#daead3;letter-spacing:.06em;padding:6px 11px}
 #briefingMission{right:114px}#lab{position:fixed;inset:0;background:#060d0cc9;display:grid;place-items:center;overflow:auto;z-index:101}
 #lab[hidden],#v5menu[hidden],#briefingLaunch[hidden],.v5ghost :is(#handLayer,#statusBar,#rookieCue,#rookiePrompt,#useButton,#crosshair,#briefingMission),.v5vet :is(#rookieCue,#rookiePrompt){display:none!important}
 .v5ghost #screen{height:100%}.v5ghost .stick{bottom:max(18px,env(safe-area-inset-bottom))}
 #v5hit{position:fixed;inset:0;z-index:8;pointer-events:none;opacity:0;box-shadow:inset 0 0 16dvh 4dvh #af1022b0}
 @media(max-height:370px){#lab section,#briefingLaunch section{padding:10px 14px}#lab button,#briefingLaunch button{min-height:35px;padding:6px}#lab p,#briefingLaunch p{margin:4px 0 8px;font-size:13px}}
 `
 document.head.append(style)
 const shell=document.createElement('div')
 shell.innerHTML=`<div id="v5hit"></div><button id="v5menu" hidden>B2 MENU</button><div id="lab" hidden><section>
 <div class="v5eyebrow">B2 &nbsp; / &nbsp; RESEARCH OPERATIONS · V3</div><h2 id="labTitle">Field controls</h2><p id="labRead"></p>
 <div class="v5pair"><button class="selected" id="v5resume">Resume</button><button id="v5switch">Observer</button>
 <button id="v5restore">Restore health + ammo</button><button id="v5reset">Reset wing patients</button>
 <button id="v5ward">Holding ward</button><button id="v5store">Medical storage</button>
 <button id="v5hall">Main hall</button><button id="v5restart">Back to start menu</button><small style="grid-column:1/-1;font-size:10px;color:#aabeb3">Adapted from Slender by Mesh-Base and Male Character in Suit by sthaarpit · CC BY 4.0 · Quaternius motion</small></div></section></div>`
 document.body.append(shell)
 const gate=byId('briefingLaunch'),enter=byId('briefingEnter'),status=byId('briefingLoad'),section=gate.querySelector('section')
 section.innerHTML=`<div class="v5eyebrow">D.U.M.B. &nbsp; / &nbsp; B2 &nbsp; · &nbsp; FINAL INTEGRATION V1.1</div>
 <h2>Cargo Descent</h2><p>Choose difficulty, then enter at any point.</p>
 <div class="v5pair" style="margin-bottom:7px"><button class="selected" id="boss4">Fight Big Boy</button><button id="locks4">Test interlocks</button>
 <button id="resume4" style="grid-column:1/-1" hidden>Resume interlock checkpoint</button></div>
 <div class="v5pair"><button id="chamber3">Chamber door</button><button id="lift3">Board the lift</button>
 <button id="reunion3">Start conversation</button><button id="hall">Sarah · Closet</button>
 <button id="v5play">Ward · Live</button><button id="quiet">Ward · Cleared</button></div>
 <div class="v5pair" style="margin-top:7px"><button class="selected" id="v5rookie">Rookie Agent</button><button id="v5vet">Veteran Agent</button></div>`
 enter.textContent='Play B2 from arrival'
  section.append(enter,status)
 const lab=byId('lab'),button=byId('v5menu')
 function choose(v){
  state.veteran=v;document.body.classList.toggle('v5vet',v)
  byId('v5rookie').classList.toggle('selected',!v);byId('v5vet').classList.toggle('selected',v)
 }
 function mode(observer){
  state.observer=observer
  document.body.classList.toggle('v5ghost',observer)
  button.textContent=observer?'OBSERVER  /  B2':'B2 MENU'
  if(observer){
   balls.length=0
   for(const a of all)if(a.hp&&(a.alert>0||a.mode==='attack'||a.mode==='pursuit')){a.alert=0;a.memory=null;a.seen=false;change(a,'rest',rand(.5,2.1))}
  }
  resetSticks()
 }
 function jump(x,z,g,yaw){
  const p=nav.nearest(x*CELL,z*CELL,g)
  px=p.x/CELL;pz=p.z/CELL;ang=yaw;pitch=-.10;last=player()
 }
 function shortcut(observer){
  bypass();api.equip();state.started=true;gate.hidden=true;button.hidden=false
  mode(observer);jump(18.1,22.5,1,-PI/2);render()
 }
 function startCloset(quiet){
  shortcut(false)
  if(quiet)for(const a of all)if(a.g===2){a.hp=0;a.mode='dead';a.attack=5;a.age=9;a.hide=true}
  all.forEach((a,i)=>a.mask=i+10)
  if(quiet)jump(36.2/CELL,8/CELL,2,-.48);else jump(26.7/CELL,14/CELL,1,0);render()
 }
 byId('v5play').onclick=()=>startCloset(false)
 byId('quiet').onclick=()=>startCloset(true)
 byId('hall').onclick=()=>{shortcut(false);jump(8.4/CELL,16.9/CELL,1,PI/2);render()}
 byId('resume4').hidden=!clive.checkpoint()
 for(const [id,path] of [['boss4','boss'],['locks4','test'],['resume4','resume'],['chamber3','door'],['lift3','lift'],['reunion3','scene']])byId(id).onclick=()=>{shortcut(false);clive.begin(path);render()}
 byId('v5rookie').onclick=()=>choose(false);byId('v5vet').onclick=()=>choose(true)
 enter.addEventListener('click',()=>{state.started=true;button.hidden=false})
 function pause(show){
  if(show&&(clive.busy||piper.busy||sarah.busy||window.B2BriefingRuntime.locked()||api.cut()||pendingUse||signReading||activeTerminal!==null))return
  state.paused=show;lab.hidden=!show;resetSticks()
  if(!show){render();return}
  const dead=!api.health()
  byId('labTitle').textContent=dead?'Agent down':state.observer?'Silent observer':'Field controls'
  const alive=g=>all.filter(a=>a.hp&&a.g===g).length
  byId('labRead').textContent=clive.riding?'PATIENT TRANSFER  /  CARGO LIFT':'Roaming '+alive(1)+'/4   ·   Ward '+alive(2)+'/3   ·   Storage '+alive(3)+'/1'
  byId('v5resume').textContent=dead?(clive.riding?'Retry lift':'Revive Frank'):'Resume'
  byId('v5switch').textContent=state.observer?'Ward · Live':'Observer'
  for(const id of ['v5reset','v5restore'])byId(id).disabled=clive.riding
  byId('v5switch').disabled=pz>=42||clive.riding||clive.phase==='escort'
  for(const id of ['v5hall','v5ward','v5store'])byId(id).disabled=clive.riding||clive.phase==='escort'||(!state.shortcut&&pz>=42)
 }
 button.onclick=()=>pause(true)
 byId('v5resume').onclick=()=>{if(!api.health()){if(clive.riding)clive.retry();else api.restore()}pause(false)}
 byId('v5switch').onclick=()=>{
  if(!state.shortcut)bypass()
  if(!api.health())api.restore()
  if(state.observer&&(!pass(px,pz)||!nav.region(px*CELL,pz*CELL)||all.some(a=>a.hp&&dist(player(),a)<.68))){
   const g=nav.region(px*CELL,pz*CELL)||1
   let best=Infinity,q
   for(const i of nav.pools[g]){
    const p=nav.point(i),d=dist(p,player())
    if(d<best&&all.every(a=>!a.hp||dist(p,a)>.94)&&pass(p.x/CELL,p.z/CELL)){best=d;q=p}
   }
   if(q){px=q.x/CELL;pz=q.z/CELL}
  }
  mode(!state.observer);pause(false)
 }
 byId('v5reset').onclick=()=>{resetPatients();if(!api.health()){if(clive.riding)clive.retry();else api.restore()}pause(false)}
 byId('v5restore').onclick=()=>{api.restore();pause(false)}
 byId('v5restart').onclick=()=>parent.location.reload()
 for(const [id,x,z,g,y] of [['v5ward',21,10,2,0],['v5store',30,22.8,3,PI/2],['v5hall',18.1,22.5,1,-PI/2]]){
  byId(id).onclick=()=>{if(!api.health())api.restore();jump(x,z,g,y);pause(false)}
 }
 function damage(){piper.damage();
  byId('v5hit').animate([{opacity:1},{opacity:0}],{duration:430})
  if(!api.health())pause(true)
 }
 const controller={api,bypass,choose,clive,piper,sarah,state,step,draw,aim,hit,noise,damage,resetPatients,nav,mode,shortcut,pause}
 window.B2V5=controller
 return controller
}
