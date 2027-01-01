// D.U.M.B. | B2 patient movement. All position and speed units are metres and seconds.
// Local +Z faces forward. The caller advances the actor by the returned travel on a world path.
import * as T from './three.js'
const v=(...a)=>new T.Vector3(...a),TAU=Math.PI*2,{sin,cos,PI}=Math
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),smooth=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)}
const blend=(a,b,x)=>a+(b-a)*x, pulse=(t,c,w)=>Math.exp(-(((t-c)/w)**2))
export const states=['Rest','Wander','Awareness','Pursuit']
export async function patients(){
 const list=await fetch(new URL('rig17.json',import.meta.url)).then(r=>r.json())
 return Promise.all(list.map(async (str,i)=>{
  const b=await new Response(new Blob([Uint8Array.from(atob(str),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  return new Patient(b,i)
 }))
}
function unpack(b){
 const [n,m]=new Uint32Array(b,0,2),g=new T.BufferGeometry(),rgb=new Uint8Array(b,8+6*n,3*n)
 const at=(key,buf,k=3)=>g.setAttribute(key,new T.BufferAttribute(buf,k))
 at('position',Float32Array.from(new Int16Array(b,8,3*n),x=>x*.0001))
 at('normal',Float32Array.from(new Int8Array(b,8+9*n,3*n),x=>x/126))
 const lut=Float32Array.from({length:256},(_,i)=>new T.Color().setRGB(i/255,i/255,i/255,T.SRGBColorSpace).r)
 at('color',Float32Array.from(rgb,x=>lut[x]))
 g.setIndex(new T.BufferAttribute(new Uint16Array(b,8+12*n,m),1))
 const j=new Uint8Array(b,8+12*n+m*2),a=new Uint16Array(n*4),w=new Float32Array(n*4)
 for(let i=0;i<n;i++){a[4*i]=j[2*i];a[4*i+1]=j[2*i+1];w[4*i+1]=j[2*n+i]/255;w[4*i]=1-w[4*i+1]}
 at('skinIndex',a,4);at('skinWeight',w,4)
 return g
}
export class Patient{
 constructor(bytes,S){
  this.heavy=S;this.b=[];this.rest=[];this.soles=[[],[]]
  const geometry=unpack(bytes),mesh=this.mesh=new T.SkinnedMesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.91,side:T.DoubleSide}))
  mesh.frustumCulled=false
  const add=(name,parent,...xyz)=>{
   const joint=new T.Bone(),p=v(...xyz)
   joint.name=name;joint.position.copy(p)
   if(parent>=0)joint.position.sub(this.rest[parent])
   ;(this.b[parent]||mesh).add(joint);this.rest.push(p);this.b.push(joint)
  }
  const H=this.H=S?.745:.89
  add('hips',-1,0,H,0)
  add('spine',0,0,H+.125,.008)
  add('chest',1,0,S?1.063:1.18,.022)
  add('neck',2,0,S?1.284:1.403,S?.081:.041)
  add('head',3,S?-.011:0,S?1.397:1.532,S?.117:.061)
  for(let i=0;i<2;i++){
   const s=i?1:-1,o=5+3*i,f=i?'L':'R'
   add(f+'UpperArm',2,s*(S?.244:.174),S?1.261:1.362,S?.084:.066)
   add(f+'Elbow',o,...(S?(i?[.385,.92,.016]:[-.319,.995,.035]):(i?[.278,1.093,.038]:[-.223,1.154,.044])))
   add(f+'Wrist',o+1,...(S?(i?[.418,.552,.077]:[-.331,.865,.054]):(i?[.407,.818,.055]:[-.247,.997,.056])))
  }
  for(let i=0;i<2;i++){
   const s=i?1:-1,f=i?'L':'R',o=11+3*i
   add(f+'Hip',0,s*(S?.13:.107),H,.003)
   add(f+'Knee',o,s*(S?.198:.157),S?.368:.471,S?-.058:-.026)
   add(f+'Ankle',o+1,s*(S?.172:.147),.104,-.034)
   const {position:p,skinIndex:j}=geometry.attributes
   for(let k=0;k<p.count;k++)if(j.getX(k)===o+2&&p.getY(k)<.075)this.soles[i].push(v().fromBufferAttribute(p,k).sub(this.rest[o+2]))
  }
  for(let i=0;i<2;i++)add(i?'LCloth':'RCloth',0,(i?1:-1)*.105,H+.067,0)
  mesh.updateMatrixWorld(true);mesh.bind(new T.Skeleton(this.b));this.pose(0,0)
 }
 // Two-link solve in actor space. Re-evaluate the lowest point of each pitched foot.
 leg(i,x,z,elevation,roll,twist){
  const o=11+i*3,b=this.b,a=b[o],k=b[o+1],f=b[o+2]
  const root=a.position.clone().applyQuaternion(b[0].quaternion).add(b[0].position)
  const rot=new T.Quaternion().setFromEuler(new T.Euler(roll,twist,0,'YXZ'))
  const normal=v(0,1,0).applyQuaternion(rot.clone().invert())
  let low=Infinity;for(let q of this.soles[i])low=Math.min(low,q.dot(normal))
  const end=v(x,elevation-low,z),axis=end.clone().sub(root),A=k.position.length(),B=f.position.length(),D=clamp(axis.length(),.01,A+B-.0001)
  axis.normalize()
  const bend=v(i?.025:-.025,0,1);bend.addScaledVector(axis,-axis.dot(bend)).normalize()
  const along=(A*A+D*D-B*B)/(2*D)
  const mid=root.clone().addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,A*A-along*along)))
  const qa=new T.Quaternion().setFromUnitVectors(k.position.clone().normalize(),mid.clone().sub(root).normalize())
  const qb=new T.Quaternion().setFromUnitVectors(f.position.clone().normalize(),end.clone().sub(mid).normalize())
  a.quaternion.copy(b[0].quaternion).invert().multiply(qa)
  k.quaternion.copy(qa).invert().multiply(qb)
  f.quaternion.copy(qb).invert().multiply(rot)
  return mid.z
 }
 settings(state){
  const S=this.heavy,run=state===3
  const period=run?(S?.93:.794):(S?1.96:1.68),stride=run?(S?1.15:1.38):(S?.693:.872)
  return {period,stride,speed:state===1||run?stride/period:0}
 }
 pose(state,t,target=null){
  const b=this.b,S=this.heavy,run=state===3,walk=state===1||run,alert=state===2
  const {period,stride,speed}=this.settings(state),d=t/period,T=d*TAU,phase=S?.64:0
  const breath=sin(t*(S?1.69:1.97)+phase)+.14*sin(t*3.71),wander=sin(t*.83+phase)
  const flinch=pulse(t%8.6,S?5.1:3.85,.11)-.43*pulse(t%8.6,S?5.29:4.02,.18)
  const alertMix=alert?1-smooth(3.42,4.61,t):0
  const notice=alertMix*smooth(.46,.78,t),turn=alertMix*smooth(.75,1.41,t),settle=alertMix*smooth(1.95,2.92,t)
  const shock=alert?pulse(t,.7,.13):0
  const aim=alert?(notice*.78-turn*.31-settle*.47):0
  const sway=walk?-sin(T-.25)*(S?.048:.035):.011*wander
  const bob=walk?(run?.035:.017)*(.5+.5*cos(2*T-.8)):0
  const drop=(walk?(run?.095:.053):(S?.038:.026))+bob+.0028*breath+shock*.038+turn*.021-settle*.025
  b[0].position.set(sway+(S?.014:0)+turn*.021-settle*.02,this.H-drop,walk?-.027:0)
  b[0].rotation.set(.007,walk?-.072*cos(T):.012*wander+.17*(turn-settle),walk?.033*sin(T):.009*breath)
  const lean=(S?.047:.069)+(walk?(run?.22:.081):0)-notice*.074+settle*.049
  b[1].rotation.set(lean*.56+.014*breath,walk?.092*cos(T+.08):.12*(turn-settle),-sway*.49)
  b[2].rotation.set(lean*.44-.023*breath+.09*shock,(walk?.146*cos(T-.24):.02*breath)+.17*(turn-settle),-sway*.58+(S?-.055:.016))
  b[2].scale.set(1+breath*.009,1+breath*.005,1+breath*.026)
  let pan=target?target.x:aim+(walk?(run?.04*sin(T):.32*sin(1.62*t+phase)-.15*cos(T)):.145*sin(1.23*t+phase))
  let pitch=target?target.y:(.082+.052*breath+.073*flinch-.176*notice+.057*settle-(run?.238:walk?.04:0))
  // Accept an actor-local point as well as a yaw / pitch pair. Counteract
  // chest sway so a patient can keep looking at a stationary target mid-stride.
  if(target){
   const q=b[0].quaternion.clone().multiply(b[1].quaternion).multiply(b[2].quaternion).invert()
   const direction=target.isVector3?target.clone().sub(this.rest[4]).sub(b[0].position).add(this.rest[0])
     :v(sin(pan)*cos(pitch),-sin(pitch),cos(pan)*cos(pitch))
   direction.applyQuaternion(q)
   pan=Math.atan2(direction.x,direction.z)
   pitch=Math.atan2(-direction.y,Math.hypot(direction.x,direction.z))
  }
  pan=clamp(pan,-1.12,1.12);pitch=clamp(pitch,-.54,.55)
  b[3].rotation.set(pitch*.37,pan*.37,-.024*wander)
  b[4].rotation.set(pitch*.63,pan*.63,.043*wander+(S?.057:-.04)-.074*shock+.055*flinch,'YXZ')

  for(let i=0;i<2;i++){
   const s=i?1:-1,heavy=S&&i,el=5+3*i
   // One contact and one recovery per stride. A longer plant on Seven's heavy side.
   const u=(d+.5*i)%1,stance=(run?.52:.639)+(S?s*.023:0),r=clamp((u-stance)/(1-stance))
   const swing=sin(PI*r),arc=swing*swing
   let x=this.rest[13+3*i].x,z=-.034,raise=0,tilt=0,yaw=.04*s
   if(walk){
    z+=stride*(.5*stance-u+smooth(0,1,r))
    raise=(run?.106:S?(i?.048:.072):.076)*arc
    x+=s*(.019+arc*(S?.018:.012))
    tilt=(run?.49:.21)*smooth(stance-.095,stance,u)*(1-smooth(.25,.72,r))-.125*arc
    yaw+=s*.041*arc
   }else if(alert){
    const step=smooth(i?1.56:.92,i?1.98:1.36,t)*(1-smooth(i?3.31:3.91,i?3.80:4.43,t))
    z+=s*.082*step;x+=s*.043*step;raise=.065*sin(PI*step);yaw+=.20*step-.13*settle
   }
   const knee=this.leg(i,x,z,raise,tilt,yaw)
   const swingArm=walk?cos(T+i*PI-.46)*(heavy?.155:run?.52:.30):0
   const lag=walk?sin(T+i*PI-.56):0
   b[el].rotation.set(swingArm-lean*.48-.055+.033*breath-(run?(heavy?.33:.27):0)-notice*(heavy?.08:.235)+settle*.12,
     s*(.045+.06*lag),s*((heavy?.025:.043)+.026*breath+.065*shock+(run?.093:0)))
   b[el+1].rotation.set(-((heavy?.067:.154)+(walk?(run?(heavy?.42:.55):.13)*(.62-.38*lag):.025*breath)+.19*(notice-settle)),s*.04,0)
   b[el+2].rotation.set(.095+.054*sin(t*2+phase)+.088*lag,.09*s*breath,-s*(.065+.037*flinch))
   b[17+i].rotation.set(clamp(b[11+3*i].rotation.x*.39,-.40,.23),0,s*.05)
   b[17+i].position.z=clamp((knee-.08)*.34,-.036,.104)
  }
  this.mesh.updateMatrixWorld(true)
  return speed*t
 }
}
