// D.U.M.B. B2 – independent sampler for the approved 19-joint patient rigs.
// Quaternius UAL 1/2 Standard (CC0). Geometry and original motion files stay unchanged.
import * as T from './three.js'
import {GLTFLoader} from './loader.js'
import {patients} from './patient-motion.js'
import {patients as roster} from './roster.js'
import {psychicMass} from './plasma.js'
const V=(...v)=>new T.Vector3(...v),Q=()=>new T.Quaternion(),rot=(...r)=>Q().setFromEuler(new T.Euler(...r))
const clamp=x=>Math.max(0,Math.min(1,x)),s=(a,b,t)=>{const x=clamp((t-a)/(b-a));return x*x*(3-2*x)}
const mix=(a,b,t)=>a+(b-a)*t
const jointNames=['pelvis','spine_01','spine_03','neck_01','Head',...['r','l'].flatMap(side=>['upperarm','lowerarm','hand'].map(n=>n+'_'+side)),...['r','l'].flatMap(side=>['thigh','calf','foot'].map(n=>n+'_'+side))]
const mirror=[0,1,2,3,4,8,9,10,5,6,7,14,15,16,11,12,13]
async function unpack(str){
 return new Response(new Blob([Uint8Array.from(atob(str),x=>x.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
export async function loadCombat(){
 const [pair,six,str]=await Promise.all([patients(),roster(),fetch(new URL('ual25.txt',import.meta.url)).then(r=>r.text())])
 pair[0].id=1;pair[1].id=7
 const g=await new GLTFLoader().parseAsync(await unpack(str),'')
 return {actors:[...pair,...six].sort((a,b)=>a.id-b.id),source:new Source(g)}
}
class Source{
 constructor(g){
  this.scene=g.scene;this.mixer=new T.AnimationMixer(g.scene)
  this.joints=jointNames.map(n=>g.scene.getObjectByName(n))
  this.bind=this.joints.map(j=>j.getWorldQuaternion(Q()).invert())
  this.actions={}
  for(const c of g.animations){const a=this.mixer.clipAction(c);a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;this.actions[c.name]=a}
 }
 sample(name,time,flip){
  const a=this.actions[name]
  if(this.active!==a){this.active?.stop();this.active=a;a.reset().play()}
  a.time=Math.min(a.getClip().duration,Math.max(0,time));a.paused=true
  this.mixer.update(0);this.scene.updateMatrixWorld(true)
  let p=this.joints[0].getWorldPosition(V())
  if(flip)p.x*=-1
  const q=this.joints.map((_,i)=>{
   let k=flip?mirror[i]:i,r=this.joints[k].getWorldQuaternion(Q()).multiply(this.bind[k])
   if(flip){r.y*=-1;r.z*=-1}
   return r
  })
  return {p,q}
 }
}
export const durations=[1.9,2.15,3.36,1.06,1.12,3.1,1.96,2.37,1.9,2.82]
export const names=['Scratch','Heavy hook','Channel','Chest hit','Head hit','Fall A','Fall B','Forward','R swipe','Burst']
export const events=[.77,1.01,1.94,.22,.22,1.21,.72,1.21,.77,1.42]
function sample(src,id,t){
 const spell='Spell_Simple_',f=(name,u,flip=false)=>src.sample(name,u,flip)
 switch(id){
 case 8:return f('Zombie_Scratch',(t-.13)*1.12)
 case 0:return f('Zombie_Scratch',(t-.13)*1.12,true)
 case 1:return t<1.22?f('Melee_Hook',t<.78?(t-.12)*.261:.172+(t-.78)*.67,true):f('Melee_Hook_Rec',(t-1.22)*.86,true)
 case 2:return t<1.1?f(spell+'Enter',(t-.32)*.69):t<1.7?f(spell+'Idle_Loop',t-1.1):t<2.24?f(spell+'Shoot',(t-1.7)*.94):f(spell+'Exit',(t-2.24)*.73)
 case 3:return f('Hit_Chest',(t-.22)*.75)
 case 4:return f('Hit_Head',(t-.22)*.73)
 case 5:return f('Death01',t-.2)
 case 6:return f('Hit_Knockback',(t-.16)*.86)
 }
}
function local(a,i,world){
 const parent=i===0?-1:i===5||i===8?2:i===11||i===14?0:i-1
 return parent<0?world[i]:world[parent].clone().invert().multiply(world[i])
}
function align(a,q){
 for(const i of [5,6,7,8,9,10,11,12,14,15]){
  let arm=i<11,sign=i<8?-1:1
  let axis=arm?V(sign,0,0):V(0,-1,0)
  const dir=i===7||i===10?V(0,-1,.12):a.rest[i+1].clone().sub(a.rest[i])
  q[i].multiply(Q().setFromUnitVectors(dir.normalize(),axis))
 }
}
function settle(a,id,t){
 const b=a.b,front=id===7,quick=id===6
 const end=front?s(.7,1.28,t):quick?s(.58,1.12,t):s(1.13,1.78,t)
 if(front){
  const down=s(.13,.86,t),tip=s(.45,1.28,t)
  b[0].rotation.set(.24*down+1.32*tip,0,.09*down)
  b[0].position.z=.19*down+.25*tip
  b[1].rotation.x=.42*down;b[2].rotation.x=.14*down
  for(let j=0;j<2;j++){
   const k=11+j*3,o=5+j*3,sign=j?1:-1
   b[k].rotation.x=-.86*down;b[k+1].rotation.x=1.99*down;b[k+2].rotation.x=.41*down
   b[o].rotation.set(-1.52*tip-.36*down,0,sign*.36*down)
   b[o+1].rotation.x=-.45*down
  }
 }
 const target=(i,x=0,y=0,z=0)=>b[i].quaternion.slerp(rot(x,y,z),end)
 b[0].quaternion.slerp(Q().setFromEuler(new T.Euler(front?1.57:-1.57,front?.14:quick?-.12:.07,0,"YXZ")),end)
 target(1,front?.056:a.heavy?-.23:a.id===8?-.025:-.14);target(2,front?.03:-.06);target(3,front?-.07:-.12,front?.54:-.14);target(4,front?-.04:-.09,front?.77:quick?.42:-.2)
 for(let j=0;j<2;j++){
  const o=5+3*j,k=11+j*3,h=j?1:-1
  target(k,front?(a.heavy?-.42:-.31):.085,0,h*(j?.11:.016));target(k+1,front?.09:.015);target(k+2,front?1.12:.15,h*.4)
  target(o,front?-.19:quick?.32:a.heavy&&j?.19:a.id===8?-.29:-.09,0,h*(front?(j?1.18:.52):quick?.16:2.41))
  target(o+1,front?-.17:quick?.15:a.heavy&&j?-.13:a.id===8?.13:-.08,0,h*(front?.66:quick?.08:.32));target(o+2,0,h*.05,0)
 }
 b[0].position.z=mix(b[0].position.z,front?.44:quick?-.21:-.54,end)
}
const vert=V()
function ground(a){
 const m=a.mesh
 m.updateMatrixWorld(true)
 let min=Infinity
 for(let i=0;i<m.geometry.attributes.position.count;i++)min=Math.min(min,m.getVertexPosition(i,vert).y)
 a.b[0].position.y-=min
}
export function pose(a,src,id,t){
 const b=a.b,fall=id>=5&&id<=7,heavy=a.heavy
 a.pose(0,Math.min(t,fall?1:t))
 const weight=s(0,id===6?.18:id>=3?.21:.34,t)*(fall?1:s(durations[id]-.12,durations[id]-.52,t))
 if(id===9){
  // Cranial spasm and recovery without the fatal growth from B1.
  const pain=s(.06,.98,t)*s(1.78,1.37,t),snap=s(1.34,1.46,t)*s(1.88,1.49,t)
  const shiver=.035*Math.sin(46*t)*pain,fatigue=s(1.53,1.92,t)*s(2.77,2.05,t)
  b[1].rotation.x+=.24*pain-.20*snap+.34*fatigue
  b[2].rotation.x+=.15*pain-.16*snap
  b[3].rotation.x+=shiver-.26*pain
  b[4].rotation.x+=.09*pain-.30*snap+.26*fatigue
  b[4].rotation.z+=shiver*1.42
  for(let j=0;j<2;j++){
   const o=5+3*j,d=j?1:-1
   b[o].rotation.x-=.61*pain+.35*snap
   b[o].rotation.z+=d*(.46*pain+.59*snap+shiver)
   b[o+1].rotation.x-=1.78*pain-.5*snap
  }
 }else if(id!==7){
  let {p,q}=sample(src,id,t);align(a,q)
  const swipe=id===0||id===8
  if(fall)b[0].position.lerp(V(p.x,p.y*a.H/.92,p.z+.05),weight)
  else{
   b[0].position.x+=p.x*.44*weight
   b[0].position.z+=(p.z+.05)*(id===1?.46:.24)*weight
   b[0].position.y-=Math.max(0,.87-p.y)*weight*(id===1?.32:.42)
  }
  for(let i=0;i<(fall?17:11);i++){
   let blend=weight
   if(!fall&&i<5)blend*=i===0?.53:.83
   if(!fall&&((i>=5&&i<=7&&id<3)||(i>=8&&id===8)))blend*=.57
   if(swipe&&a.id===4&&i<=2)blend*=.68
   if(swipe&&a.id===6&&i<=2)blend*=.65
   b[i].quaternion.slerp(local(a,i,q),blend)
  }
  if(!fall){
   for(let j=0;j<2;j++){
    const foot=a.rest[13+3*j]
    const z=id===1&&j?.23*s(.49,.98,t)*s(1.91,1.42,t):0
    const lift=id===1&&j?.062*(Math.sin(Math.PI*s(.49,.98,t))+Math.sin(Math.PI*s(1.42,1.91,t))):0
    const knee=a.leg(j,foot.x,foot.z+z,lift,0,(j?1:-1)*.07)
    b[17+j].rotation.x=-Math.min(.42,knee*.94)
    b[17+j].position.z=Math.min(.093,knee*.33)
   }
   if(id===2){b[4].rotation.x+=.22*s(.05,.46,t)*s(1.25,.64,t);b[10].rotation.x-=.15*weight}
  }
 }
 if(fall){
  settle(a,id,t)
  for(let i=17;i<=18;i++){b[i].rotation.x*=1-weight;b[i].position.z*=1-weight}
  ground(a)
 }
 a.mesh.updateMatrixWorld(true)
 return t/durations[id]
}
// Soft tissue pulse in mesh space. Cranial discharge and hand channel use the same plasma as B1.
export function effects(a,scene,retro,src){
 const u={spark:{value:V()},core:{value:V()},power:{value:0},mind:{value:0},radius:{value:.17},settling:{value:0},retro:{get value(){return +retro()}}}
 a.mesh.material.onBeforeCompile=sh=>{
  Object.assign(sh.uniforms,u)
  sh.vertexShader='varying vec3 vBody;uniform float settling;\n'+sh.vertexShader.replace('#include <skinning_vertex>','#include <skinning_vertex>\nvBody=transformed;transformed.y-=settling * min(0.078,0.92*max(transformed.y,0.));')
  sh.fragmentShader='varying vec3 vBody;uniform vec3 spark,core;uniform float power,mind,radius,retro;\n'+sh.fragmentShader.replace('#include <opaque_fragment>',`
    float shock=power*(1.-smoothstep(0.,radius,length(vBody-spark)));
    float thought=mind*(1.-smoothstep(.034,.224,length(vBody-core)));
    outgoingLight+=vec3(.43,.067,1.)*(shock+thought)*(.85+.15*sin(57.*vBody.y+13.*vBody.x));
    #include <opaque_fragment>`).replace('#include <colorspace_fragment>','#include <colorspace_fragment>\nif(retro>.5)gl_FragColor.rgb=floor(gl_FragColor.rgb*31.+.5)/31.;')
 }
 const tex=new T.DataTexture(new Uint8Array(48*48*4),48,48)
 tex.colorSpace=T.SRGBColorSpace;tex.magFilter=T.LinearFilter;tex.needsUpdate=true
 const trail=Array.from({length:6},(_,i)=>{
  const sp=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false}))
  sp.renderOrder=8-i;sp.visible=false;scene.add(sp);return sp
 })
 const point=i=>a.b[i].getWorldPosition(V())
 pose(a,src,2,1.94)
 const origin=a.b[10].localToWorld(V(0,-.061,.026))
 pose(a,src,9,1.42)
 const burstOrigin=point(4).add(V(0,.155,.13))
 return (id,t)=>{
  for(const sp of trail)sp.visible=false;u.power.value=u.mind.value=0
  u.settling.value=id===7?s(.85,1.24,t):id===5||id===6?s(.64,.92,t/durations[id]):0
  if(id!==1&&id!==2&&id!==9)return
  const cast=id===2
  const palm=a.b[10].localToWorld(V(0,-.061,.026))
  const head=point(4).add(V(0,.165,.01))
  const path=cast?[head,point(3),point(8),point(9),point(10),palm]:[point(2),point(8),point(9),point(10)]
  const f=(cast?s(.45,1.75,t):s(.23,1.01,t))*(path.length-1),idx=Math.min(path.length-2,Math.floor(f))
  u.spark.value.copy(path[idx]).lerp(path[idx+1],f-idx)
  u.core.value.copy(head)
  u.mind.value=cast?.55*s(.08,.48,t)*s(1.94,.64,t):0
  u.radius.value=cast?.148:.248
  u.power.value=cast?.98*s(.46,.82,t)*s(2.16,1.91,t):.31*s(.16,.65,t)*s(1.25,1,t)
  if(id===9){
   u.power.value=0
   u.mind.value=(.78+.13*Math.sin(31*t))*s(.17,1.3,t)*s(1.84,1.45,t)
  }
  if(id===1)return
  const release=cast?1.94:1.42,age=t-release
  if(age< (cast?-.55:-.17)||age>.93)return
  tex.image.data.set(psychicMass(t,cast?.22:.72));tex.needsUpdate=true
  const spawn=cast?origin:burstOrigin
  for(let j=0;j<trail.length;j++){
   const sp=trail[j],f=age-j*.031
   if(j&&f<0)continue
   sp.visible=true
   sp.position.copy(f<0?(cast?palm:burstOrigin):spawn)
   sp.position.add(V(-.17,cast?.39:.02,2.36).multiplyScalar(Math.min(.73,Math.max(0,f))))
   const pulse=s(.71,.79,age)*s(.93,.8,age)
   const diameter=(cast?.31:.365)*(1-.12*j)*s(cast?-.55:-.17,0,age)*(1+pulse)
   sp.scale.setScalar(diameter)
   sp.material.opacity=(j?.38-.057*j:1)*s(.93,.74,age)
  }
 }
}

