import * as T from './three.js'
const V=(...v)=>new T.Vector3(...v),Q=()=>new T.Quaternion(),{sin,cos,PI}=Math,tau=2*PI,Y=V(0,1,0)
const smooth=t=>t*t*(3-2*t)
export function controller(model){
 const b=model.children.find(o=>o.isSkinnedMesh).skeleton.bones
 const bind=b.map(o=>o.position.clone()),hips=b[0]
 const legs=[4,7].map((j,i)=>{
  const upper=bind[j+1],lower=bind[j+2],A=upper.length(),B=lower.length(),sg=i?1:-1
  const foot=bind[0].clone().add(bind[j]).add(upper).add(lower)
  function solve(target,orient){
   const H=bind[j].clone().applyQuaternion(hips.quaternion).add(hips.position)
   const dir=target.clone().sub(H),L=dir.length();dir.normalize()
   const pole=V(.79*sg,0,1).applyQuaternion(hips.quaternion)
   pole.addScaledVector(dir,-dir.dot(pole)).normalize()
   const along=(A*A-B*B+L*L)/(2*L)
   const U=dir.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,A*A-along*along)))
   const D=target.clone().sub(H).sub(U)
   function align(a,c){
    const base=hips.quaternion.clone()
    return Q().setFromUnitVectors(a.clone().normalize().applyQuaternion(base),c.normalize()).multiply(base)
   }
   const q=align(upper,U),r=align(lower,D)
   b[j].quaternion.copy(hips.quaternion).invert().multiply(q)
   b[j+1].quaternion.copy(q).invert().multiply(r)
   b[j+2].quaternion.copy(r).invert().multiply(orient)
  }
  return {foot,solve,sg}
 })
 return (time,style,track=true)=>{
  const run=style===2,move=style===1||run,turn=style===4,cycle=time/(run?1.04:1.69),a=tau*cycle
  const breath=sin(time*1.97),swing=move?sin(a):0,load=move?cos(2*a):0
  const scan=turn?time*tau/7.6:time*1.13
  const yaw=turn?1.14*sin(scan):0
  hips.position.copy(bind[0]);hips.position.x+=move?-.076*swing:turn?.06*sin(scan*6):.012*sin(time*.91)
  hips.position.y+=move?(run?-.112-.063*load:-.063-.042*load):turn?-.048-.025*cos(12*scan):-.008+.007*breath
  hips.rotation.set(0,yaw+(move?.092*cos(a):.018*sin(time)),move?.028*swing:.009*breath)
  b[1].rotation.set((run?.185:move?.06:.012)-.019*breath,-.19*(move?cos(a):0)+(turn?.15*cos(scan):0),move?-.055*swing:.013*sin(time))
  b[1].scale.set(1+.009*breath,1+.012*breath,1+.026*breath)
  const look=track?(turn?.51*cos(scan):move?.22*sin(time*1.4):.68*Math.tanh(1.7*sin(scan))):0
  b[2].rotation.set((run?-.095:0)+.025*load,.31*look,-.012*breath)
  b[3].rotation.set(.044*sin(time*1.64)-.028*load,.69*look,-.064*look)
  b[10].rotation.set((move?(run?.32:.25)*cos(a-.19):.023*breath)-(run?.18:.04),-.035,-.083-.016*breath)
  b[11].rotation.set(-.1-(run?.16:.015)-(move?.09*cos(a-.53):0),.018,-.014)
  b[12].rotation.set(.052*sin(time*2.4)+.09*swing,0,-.026)
  b[13].rotation.set((move?-(run?.47:.28)*cos(a-.56):.043*sin(time*1.86))-(run?.125:0),.04,.065+(turn?.115*cos(scan):.04*load))
  b[14].rotation.set(-.12+(move?.115*sin(a-.7):.041*sin(time*1.86-.42)),0,-.034)
  b[15].rotation.set(.13*sin((move?a:time*1.8)-1.1),0,.044*breath)
  for(let i=0;i<2;i++){
   const {foot,solve,sg}=legs[i],target=foot.clone(),rot=Q()
   if(move){
    const phase=(cycle+i*.5)%1,stance=run?.5:.59,amp=run?.56:.392
    const k=Math.max(0,(phase-stance)/(1-stance)),lift=sin(PI*k)**2
    target.z=amp*(phase<stance?1-2*phase/stance:2*smooth(k)-1)
    target.x+=sg*.018*lift;target.y+=(run?.29:.17)*lift
    rot.setFromAxisAngle(V(1,0,0),lift*(.16+.23*cos(k*PI)))
   }else if(turn){
    const step=time*12/7.6+i*.5,n=Math.floor(step),u=step-n,k=Math.min(1,u/.48)
    const y=t=>1.14*sin((t-i*.5+.51)*tau/12)
    const theta=y(n-1)*(1-smooth(k))+y(n)*smooth(k)
    rot.setFromAxisAngle(Y,theta);target.applyQuaternion(rot);target.y+=.12*sin(k*PI)**2
   }
   solve(target,rot)
  }
  for(let i=0;i<4;i++){
   let flap=move?Math.sin(a-.6+i*.34):.16*sin(time*2+i)
   b[16+i].rotation.set(i===0?-(move?(run?.56:.39)+.1*load:.033):i===1?(move?.26+.08*load:.02):(i===2?-1:1)*.39*(move?cos(a-.3):.03*breath),.08*flap,.09*flap+(i<2?0:i===2?.1:-.1))
  }
  model.updateMatrixWorld(true)
 }
}
