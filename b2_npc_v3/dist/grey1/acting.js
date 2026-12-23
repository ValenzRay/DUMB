import * as T from './three.js'
import {controller} from './locomotion.js'
const {sin,cos,PI,max,min,sqrt}=Math,V=(...a)=>new T.Vector3(...a),Q=()=>new T.Quaternion(),Y=V(0,1,0),Z=V(0,0,1)
export const clips=[
 ['Arrival',8.6,[[0,'Drop'],[.46,'Impact'],[1.7,'Rise'],[4.57,'Reveal'],[5.12,'Inhale'],[5.94,'Roar'],[7.8,'Settle']]],
 ['Claw swipe',2.6,[[0,'Plant'],[.22,'Windup'],[1.04,'Swipe'],[1.38,'Follow-through'],[1.68,'Recover']]],
 ['Psychic strike',4.3,[[0,'Charge'],[.61,'Channel'],[1.04,'Weak point exposed'],[2.34,'Release'],[2.73,'Recover']]],
 ['Ground slam',4.5,[[0,'Lift'],[1.23,'Hold'],[1.77,'Slam'],[2.17,'Impact'],[2.62,'Recover']]],
 ['Gurney throw',6.7,[[0,'Approach'],[1.5,'Grip'],[2.16,'Lift'],[3.23,'Aim'],[3.85,'Throw'],[4.35,'Release'],[5.11,'Crash'],[5.8,'Wreckage']]],
 ['Body hit',2.6,[[0,'Windup'],[.55,'Hit during swipe'],[1.04,'Swipe'],[1.52,'Recover']]],
 ['Head hit',2.6,[[0,'Windup'],[.55,'Hit during swipe'],[1.04,'Swipe'],[1.52,'Recover']]],
 ['Weak point hit',4.95,[[0,'Charge'],[1.04,'Weak point exposed'],[1.72,'Disruption'],[2.41,'Resume'],[3.02,'Release'],[3.42,'Recover']]],
 ['Heavy stagger',3.75,[[0,'Threshold'],[.41,'Step back'],[1.3,'Brace'],[2.16,'Recover']]],
 ['Wounded idle',6,[[0,'Breathing study']]],
 ['Death',8.5,[[0,'Final hit'],[.52,'Buckle'],[1.57,'Brace'],[2.19,'Last breath'],[3.44,'Collapse'],[4.52,'Impact'],[5.13,'Aftermath']]]
]
export const sat=x=>min(1,max(0,x)),S=x=>sat(x)**2*(3-2*sat(x)),ease=(t,a,b)=>S((t-a)/(b-a))
export function anim(g){
 const idle=controller(g),b=g.children.find(n=>n.isSkinnedMesh).skeleton.bones
 const pos=b.map(n=>n.position.clone())
 const at=i=>b[i].getWorldPosition(V()),abs=(i,q)=>b[i].quaternion.copy(b[i].parent.getWorldQuaternion(Q()).invert().multiply(q))
 const ang=(x=0,y=0,z=0)=>Q().setFromEuler(new T.Euler(x,y,z,'YXZ'))
 const align=(i,v)=>abs(i,Q().setFromUnitVectors(pos[i+1].clone().normalize(),v.normalize()))
 function pair(i,target,pole){
  const start=at(i),u=target.clone().sub(start),a=pos[i+1].length(),c=pos[i+2].length(),d=min(a+c-.0001,max(.07,u.length()))
  u.normalize();pole.addScaledVector(u,-pole.dot(u)).normalize()
  const x=(d*d+a*a-c*c)/(2*d),v=u.clone().multiplyScalar(x).addScaledVector(pole,sqrt(max(0,a*a-x*x)))
  align(i,v.clone());align(i+1,u.multiplyScalar(d).sub(v))
 }
 function wrist(p,angle,pole,weight){
  const init=[10,11,12].map(i=>b[i].quaternion.clone())
  pair(10,p,pole);abs(12,angle)
  init.forEach((q,j)=>b[10+j].quaternion.slerp(q,1-weight))
 }
 function legs(wide=0,back=0,kneel=0,approach=null){
  for(let i=0;i<2;i++){
   const s=i?1:-1,j=4+i*3,foot=V(s*(.45+.14*wide),.181,i?.092+.32*kneel:-.12-.55*kneel-back)
   if(approach)foot.lerp(approach[i],approach[2])
   if(!i)foot.y+=.16*sin(PI*back/.48)
   pair(j,foot,V(s*(.79+.5*wide),-1.1*kneel,1))
   abs(j+2,ang(0,0,0))
  }
 }
 return function pose(id,t,dmg){
  g.position.set(0,0,0);g.rotation.set(0,0,0)
  const real=t;if(id===10)t=Math.min(3.38,t)
  const e=(a,c)=>ease(t,a,c),pulse=(a,c,d,f)=>e(a,c)-e(d,f)
  const dead=id===10,intro=id===0,psy=id===2||id===7
  const damage=dead?1:intro?0:dmg,breath=sin(t*(1.96+damage*1.9))
  let approach=null,charge=0,hot=0,flash=0,roar=0,grip=0,shake=0,fallen=0,glow=damage*damage*(.21+.1*sin(15*t)+.07*sin(23*t)),step=0,wide=0,kneel=0,override=null
  for(const bone of b)bone.rotation.order="XYZ"
  idle(t,0,false)
  const h=b[0],ch=b[1],head=b[3],A=b[10],E=b[11],C=b[12],hum=b[13]
  h.position.copy(pos[0]);h.rotation.set(0,0,0)
  ch.rotation.set(.015+damage*.176-breath*(.015+damage*.036),0,.02*damage)
  ch.scale.set(1+.012*breath,1+(.011+.014*damage)*breath,1+(.026+.04*damage)*breath)
  head.rotation.set(-.1*damage+.025*breath,0,0)
  b[2].rotation.set(0,0,0)
  A.rotation.x-=damage*.085;hum.rotation.x-=damage*.17
  if(intro){
   const fall=sat((t-.08)/.38),height=4.7*(1-fall*fall),hit=pulse(.46,.56,.56,.94),lift=e(1.7,4.54),hide=1-e(4.23,4.74)
   const inhale=pulse(5.12,5.94,5.94,6.23),shout=pulse(5.94,6.22,7.74,8.47),quiver=shout*sin(39*t)
   const bend=(1-lift)*(.72-.21*(1-fall)+.072*hit)
   kneel=1-lift;wide=.65*kneel;h.position.y-=bend;h.position.z-=kneel*.18
   ch.rotation.set(.76*kneel+hit*.08-.19*inhale+.27*shout+.008*quiver,1.12*hide,0,'YXZ')
   head.rotation.set(-.26*kneel+.14*pulse(2,4,4.5,5)-.23*inhale-.32*shout+.021*quiver,-.79*hide,0)
   hum.rotation.set(1.05*hide-.27*shout+.13*inhale,.1*hide,.064-.49*hide+.035*sin(10*t)*shout)
   b[14].rotation.x=-.48*hide-.12+.13*inhale
   A.rotation.set(-.06-.52*inhale+.41*shout,-.2*inhale,-.095-.47*inhale-.21*shout)
   E.rotation.x=-.12-.52*inhale-.14*shout;C.rotation.x+=.18*inhale
   ch.scale.x+=.061*inhale+.02*shout;ch.scale.z+=.104*inhale+.024*shout
   roar=shout+.028*quiver+.12*inhale;shake=hit*.07+.01*shout
   override=()=>wrist(V(-.52-.45*lift,.349+.15*(1-fall)+.59*e(1.83,2.86),1.12),ang(-.72-.66*e(2.65,3.06)),V(-1,.5,-1),1-e(2.61,3.73))
   g.position.y=height
  }
  if([1,2,5,6,7].includes(id)){
   const interrupt=id===7?pulse(1.72,1.85,2,2.43):0
   const clock=t-(id===7?min(.68,max(0,t-1.72)):0)
   const start=psy?2.34:1.04,cut=ease(clock,start,start+.36),end=ease(clock,start+.56,start+(psy?1.89:1.53))
   const wind=ease(clock,.13,start-.08)-cut,follow=cut-end,sw=sin(PI*cut)
   const power=psy?1.17:1
   // Carry the entire sweep in chest space. All three directions share
   // one continuous frame, with the claw trailing the shoulder.
   const sweep=ease(clock,start-.035,start+.41),ext=ease(clock,.12,start-.06)-end
   const unwind=ease(clock,start+.43,start+1.26)
   const reach=sweep*(1-unwind)
   h.position.y-=.082*wind+.097*follow;h.rotation.y=-.245*wind+.27*follow
   ch.rotation.set(.042+.041*wind+.11*follow-.17*interrupt,-.39*wind+.56*follow+.105*interrupt,-.07*wind+.12*follow,'YXZ')
   head.rotation.y=.53*wind-.67*follow;head.rotation.x=-.09*follow-.2*interrupt
   const u=-1.46+1.92*reach+.29*unwind
   const f=-.84+1.93*ease(clock,start+.01,start+.44)*(1-unwind)+.23*unwind
   function dir(yaw,drop){return V(sin(yaw)*cos(drop),-sin(drop),cos(yaw)*cos(drop))}
   const point=(rest,to)=>Q().setFromUnitVectors(rest.clone().normalize(),to)
   const upper=point(pos[11],dir(u,.29-.19*wind+.06*interrupt))
   const lower=point(pos[12],dir(f,.21-.33*wind+.12*follow))
   const palm=point(V(0,-1,0),dir(f-.12,.22+.19*follow))
   A.quaternion.slerp(upper,ext)
   E.quaternion.slerp(upper.clone().invert().multiply(lower),ext)
   C.quaternion.slerp(lower.clone().invert().multiply(palm),ext)
   hum.rotation.set(-.5*wind+.56*follow-.21*sw,0,.18+sw*.19)
   b[14].rotation.x=-.15-.24*sw
   ch.scale.z+=.064*wind
   if(psy){
    charge=(ease(clock,.05,2.13)-ease(clock,start+.17,start+.89))*(1-interrupt*.78)
    hot=(ease(clock,.83,1.24)-ease(clock,2.33,2.45))*(1-interrupt)
    flash=sin(PI*cut)*power+interrupt*.14;shake=sw*.022
   }
   const recoil=pulse(.55,.626,.63,.93)
   if(id===5){ch.rotation.y+=.082*recoil;A.rotation.z-=.056*recoil}
   if(id===6){head.rotation.x-=.37*recoil;head.rotation.z+=.18*recoil}
  }
  if(id===3){
   const up=pulse(.09,1.28,1.77,2.13),down=pulse(1.78,2.19,2.7,4.46),shock=pulse(2.15,2.23,2.24,2.66)
   wide=pulse(0,.65,3.25,4.48);kneel=.65*down
   h.position.y-=.715*down+.07*shock+.045*wide
   ch.rotation.set(-.14*up+.91*down,-.24*up+.25*down,-.18*up-.12*down,'YXZ')
   head.rotation.x=.21*up-.56*down
   A.rotation.set(-2.86*up-.56*down,0,-.18-.31*up)
   E.rotation.x=-.15-.86*up;C.rotation.x=-.4*up
   hum.rotation.x=.52*up-1.1*down+.21*shock
   override=()=>wrist(V(-.56,.34+.086*pulse(1.92,2.07,2.11,2.18)+.65*e(2.71,3.44),1.34),ang(-.68-.3*e(2.75,3.35)),V(-1,.41,-.45),pulse(1.84,2.16,3.18,4.1))
   shake=.105*shock
  }
  if(id===4){
   const reach=pulse(.81,1.96,2.23,3.32),cock=pulse(2.18,3.36,3.86,4.35),send=pulse(3.86,4.38,4.66,5.91)
   h.position.y-=.22*reach+.095*send;ch.rotation.set(.42*reach-.1*cock+.32*send,.35*reach+.56*cock-.64*send,0,'YXZ')
   head.rotation.set(.21*reach,-.58*cock+.55*send,0)
   hum.rotation.x=.35*reach-.56*cock+.35*send
   const heave=e(3.86,4.35),lift=e(2.14,3.27)
   grip=pulse(1.87,2.12,4.28,4.39)
   override=()=>{
    const p=V(-1.12-.71*lift+1.63*heave,1.23+1.42*lift-.32*heave+.4*sin(heave*PI),.31-.58*lift+2.09*heave)
    wrist(p,ang(-.32-.43*lift-.64*heave,.08,.018),V(-1,.12,-.75),pulse(.98,1.84,4.47,5.83))
   }
   g.position.z=-1.75*(1-e(0,1.55))
   if(t<1.55){
    const weight=1-e(.93,1.55),save=b.map(o=>o.quaternion.clone()),base=h.position.clone()
    idle(t,1,false);approach=[at(6),at(9),weight]
    b.forEach((o,j)=>o.quaternion.slerp(save[j],1-weight))
    h.position.lerp(base,1-weight)
   }
  }
  if(id===8){
   step=.48*e(.21,.79);const rock=pulse(.16,.56,.65,1.17),brace=pulse(.59,1.36,2.11,3.64)
   h.position.z=-step;h.position.y-=.19*brace+.06*rock
   ch.rotation.set(-.34*rock+.48*brace,.22*rock,-.17*rock+.12*brace)
   head.rotation.x=-.29*rock-.24*brace;A.rotation.z-=.8*rock+.39*brace;hum.rotation.x-=.71*rock+.43*brace
   shake=.035*rock
  }
  if(dead){
   const hit=pulse(.07,.34,.35,.76),knees=e(.46,1.58),sink=e(2.08,3.39),fall=e(3.41,4.52),settle=e(4.52,5.18)
   fallen=fall;const gasp=pulse(1.81,2.56,2.56,3.36)
   kneel=knees;h.position.y-=.72*knees;h.position.z=-.18*knees
   ch.rotation.set(-.32*hit+.71*knees+.16*sink-.11*gasp-.49*fall,.18*knees,-.12*knees)
   head.rotation.set(-.39*hit-.33*knees+.46*sink+.11*fall,.24*fall,.24*fall)
   A.rotation.set(-.36*hit-1.2*e(3.34,3.99),0,-.1-.063*fall);E.rotation.x=-.1-.41*fall
   hum.rotation.set(-.82*knees-.81*fall+.11*settle,-.1-.12*fall,.12-.19*fall)
   b[14].rotation.set(-.1-.18*fall,-1.39*fall,.15*fall)
   ch.scale.setScalar(1);ch.scale.z+=.084*gasp
   override=()=>wrist(V(-.68,.39+.14*pulse(.49,1.05,1.26,1.58)+.046*sink,1.10),ang(-.70),V(-1,.53,-.71),pulse(.36,1.23,3.35,3.97))
   glow=(.26+.26*sin(28*t)**2+.37*sin(t*7)**8)*(1-e(.31,3.39))
   shake=.067*pulse(4.5,4.55,4.56,4.94)
  }
  const offset=g.position.clone();g.position.set(0,0,0)
  legs(wide,step,kneel,approach)
  if(id===8){const a=e(1,1.58);pair(7,V(.45,.181+.14*sin(PI*a),.092-.48*a),V(.79,0,1));abs(9,Q())}
  if(override)override()
  for(let j=16;j<20;j++)b[j].rotation.x+=(j===16?-.6:j===17?.25:.15)*kneel+.025*sin(5*t+j)*(1-fallen)
  g.position.copy(offset)
  if(dead){
   if(real>3.38){
    const stage=(a,c)=>ease(real,a,c)
    const buckle=stage(3.38,4.28),roll=stage(3.51,4.59),relax=stage(3.73,5.14)
    const turn=(i,q,k)=>{const old=b[i].quaternion.clone();abs(i,q);b[i].quaternion.slerp(old,1-k)}
    const aim=(i,dir,k)=>turn(i,Q().setFromUnitVectors(pos[i+1].clone().normalize(),dir.normalize()),k)
    const ankle=[at(6),at(9)],knee=[at(5),at(8)],sp0=ch.getWorldQuaternion(Q())
    h.position.set(-.43*buckle,.772-.266*buckle,-.18+.14*roll)
    h.rotation.z=1.415*roll
    const spine=Q().setFromAxisAngle(Z,1.46).multiply(ang(.12,.87,0))
    // Reduce elevation continuously as support gives way. Quaternion
    // interpolation alone arcs the head upward between these orientations.
    const from=pos[2].clone().applyQuaternion(sp0),to=pos[2].clone().applyQuaternion(spine)
    const frame=sp0.slerp(spine,buckle),axis=pos[2].clone().applyQuaternion(frame)
    const drop=from.y+(to.y-from.y)*buckle
    const goal=V(axis.x,0,axis.z).setLength(sqrt(max(0,axis.lengthSq()-drop*drop)))
    goal.y=drop
    abs(1,Q().setFromUnitVectors(axis.normalize(),goal.normalize()).multiply(frame))
    turn(2,Q().setFromAxisAngle(Z,2.15).multiply(ang(.1,.36,0)),stage(3.75,4.7))
    turn(3,Q().setFromAxisAngle(Z,2.06).multiply(ang(.16,.07,0)),stage(3.88,4.8))
    for(let j of [4,7]){
     const top=j===7,k=stage(top?3.65:3.46,top?4.89:4.42)
     const l=top?1:0
     const along=(j,y,vector)=>{
      const v=(y-at(j).y)/pos[j+1].length()
      vector.y=0;vector.normalize().multiplyScalar(sqrt(max(0,1-v*v)));vector.y=v
      aim(j,vector,1)
     }
     const ref=knee[l].clone().sub(pos[j].clone().add(V(0,.76,-.18)))
     const v=ankle[l].clone().sub(knee[l])
     along(j,knee[l].y+(top?.072:.039)*k,ref.lerp(V(.72,0,top?.45:.52),k))
     const relaxLeg=stage(top?3.82:3.57,top?5.14:4.59)
     const yaw=(Math.atan2(v.x,v.z)+2*PI)%(2*PI),finish=top?1.55:2.19
     const theta=yaw+(finish-yaw)*relaxLeg
     along(j+1,.19+(top?.16:.02)*relaxLeg,V(sin(theta),0,cos(theta)))
     turn(j+2,Q().setFromAxisAngle(Z,top?1.28:1.63).multiply(ang(.16,top?.31:-.13,0)),stage(3.75,top?5.14:4.84))
    }
    const arm=[10,11,12].map(j=>b[j].quaternion.clone())
    pair(10,V(-.68-.95*roll,.438-.275*roll,1.1+.75*roll),V(-1,.44-.61*roll,-.71+.35*roll))
    abs(12,ang(-.7-.74*roll,-.33*roll))
    arm.forEach((q,j)=>b[10+j].quaternion.slerp(q,1-stage(3.38,3.72)))
    const keep=[13,14,15].map(i=>b[i].quaternion.clone())
    const point=at(13).add(V(.137,.261,.491))
    pair(13,point,V(.64,.84,.18))
    abs(15,Q().setFromUnitVectors(pos[15].clone().normalize(),V(.35,-.33,.91).normalize()))
    keep.forEach((q,j)=>b[13+j].quaternion.slerp(q,1-stage(3.67,5.14)))
    for(let j=16;j<20;j++)b[j].rotation.x*=1-relax
    shake=.044*(stage(4.35,4.43)-stage(4.43,4.72))
   }
   if(real<=3.38){const a=t*50,j=Math.floor(a);g.position.y-=floor[j]+(floor[j+1]-floor[j])*(a-j)}
  }
  g.updateMatrixWorld(true)
  return {charge,hot,flash,roar,grip,shake,glow,damage}
 }
}

const floor=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.0026,-0.0063,-0.009,-0.0107,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0119,-0.0139,-0.0157,-0.0173,-0.0187,-0.0199,-0.0208,-0.0215,-0.0219,-0.022,-0.0218,-0.0213,-0.0205,-0.0194,-0.018,-0.0163,-0.0144,-0.0122,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0112,-0.0585,-0.1113,-0.1693,-0.2278,-0.2848,-0.3386,-0.3878,-0.4312,-0.4679,-0.4968,-0.517,-0.5275,-0.5273,-0.5156,-0.4917,-0.4562,-0.4137,-0.3612,-0.301,-0.235,-0.1662,-0.0967,-0.0329,-0.0321,-0.0305,-0.0283,-0.0253,-0.022,-0.0181,-0.0135,-0.0081,-0.0019,0.005,0.0126,0.0208,0.027,0.0325,0.0385,0.045,0.0517,0.0566,0.0574,0.0587,0.0438,0.0248,0.0074,-0.0088,-0.0232,-0.0356,-0.046,-0.0543,-0.0603,-0.0639,-0.0652,-0.0656,-0.0667,-0.0684,-0.0708,-0.0738,-0.0773,-0.0812,-0.0856,-0.0903,-0.0953,-0.1006,-0.1062,-0.1118,-0.1176,-0.1234,-0.1293,-0.135,-0.1407,-0.1462,-0.1515,-0.1566,-0.1613,-0.1658,-0.1698,-0.1734,-0.1765,-0.1791,-0.1811,-0.1825,-0.1832,-0.1833,-0.1833,-0.1833]
