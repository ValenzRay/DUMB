import {GLTFLoader} from './grey1/loader.js'
import {Vector3} from './grey1/three.js'
import {controller} from './grey1/locomotion.js'
import {anim} from './grey1/acting.js'
import bank from './reel.js'
const {cos,sin,PI,hypot,min,max}=Math
export const ease=(x,a=0,b=1)=>{x=min(1,max(0,(x-a)/(b-a)));return x*x*(3-2*x)}
const raw=async name=>{let r=await fetch(name);if(!r.ok)throw Error('Missing '+name);return r.arrayBuffer()}
const linear=Array.from({length:256},(_,i)=>Math.round(255*(i<1?.024*i:1.055*(i/255)**(1/2.4)-.055)))
export function audioBus(api){
 const decoded=new Map()
 function warm(k){
  const [ctx]=api.audio()
  if(!ctx)return
  if(!decoded.has(k))decoded.set(k,ctx.decodeAudioData(Uint8Array.from(atob(bank[k][2]),c=>c.charCodeAt(0)).buffer).catch(()=>null))
  return decoded.get(k)
 }
 function play(k,vol=1,rate=1,loop=false){
  const [ctx,out]=api.audio()
  const token={active:true,ended:false,started:false,stop(){this.active=false;try{this.node?.stop()}catch{}},get elapsed(){return this.started?(ctx.currentTime-this.at)*rate:0}}
  if(ctx)warm(k).then(b=>{
   if(!token.active||!b||ctx.state!=='running')return
   const n=ctx.createBufferSource(),g=ctx.createGain();n.buffer=b;n.loop=loop;n.playbackRate.value=rate;g.gain.value=vol
   n.connect(g);g.connect(out||ctx.destination)
   token.node=n;token.gain=g;token.at=ctx.currentTime;n.onended=()=>{token.ended=true;n.disconnect();g.disconnect()}
   n.start();token.started=true
  })
  return token
 }
 return {warm,play}
}
export async function cast(api){
 const [buf,agent]=await Promise.all([raw('grey1/rig.glb'),raw('agent.bin')])
 const model=(await new GLTFLoader().parseAsync(buf,'')).scene,pose=anim(model),walk=controller(model),v=new Vector3(),boss=model.children.filter(m=>m.isMesh)
 const [n,count]=new Uint32Array(agent,0,2)
 const pos=new Int16Array(agent,8,n*3),rgb=new Uint8Array(agent,8+6*n,n*3)
 const frank={pts:new Float32Array(n*3),ix:new Uint16Array(agent.slice(8+9*n)),col:rgb,screen:[]}
 let faces=0
 for(const m of boss){
  const g=m.geometry,sz=g.attributes.position.count
  m.art={pts:new Float32Array(3*sz),ix:g.index.array,col:new Uint8Array(3*sz),screen:[]}
  const a=m.art,n=a.ix.length/3;a.reg=new Uint8Array(n);a.veins=new Float32Array(n);a.base=faces;faces+=n
  for(let j=0;j<n;j++){
   const k=a.ix[j*3],v=g.attributes.position
   const x=v.getX(k),y=v.getY(k),z=v.getZ(k)
   a.reg[j]=y>2.77?1:Math.hypot(x+.11,y-2.34)<.218&&z>.18?2:0
   a.veins[j]=y>1.68?.21+.84*Math.pow(sin(12*x+4*sin(13*y+z)),8):.09
  }
  for(let j=0;j<sz*3;j++)m.art.col[j]=linear[g.attributes.color.array[4*Math.floor(j/3)+j%3]]
 }
 const {project:P,triangle:tri}=api
 const draw=(art,x,z,sign,who,bossState,fx)=>{
  const {pts:p,ix,col,screen:q}=art
  const co=bossState?cos(bossState.yaw):sign,si=bossState?sin(bossState.yaw):0
  for(let j=0;j<p.length;j+=3)q[j/3]=P(x+co*p[j+2]+si*p[j],p[j+1]+.012,z+si*p[j+2]-co*p[j])
  const color=[0,0,0]
  for(let j=0;j<ix.length;j+=3){
   let i=ix[j],b=ix[j+1],c=ix[j+2],A=q[i],B=q[b],C=q[c]
   if(!A||!B||!C)continue
   const det=(B[0]-A[0])*(C[1]-A[1])-(C[0]-A[0])*(B[1]-A[1])
   if(Math.abs(det)<.002)continue
   i*=3;b*=3;c*=3
   let ax=p[b]-p[i],ay=p[b+1]-p[i+1],az=p[b+2]-p[i+2],bx=p[c]-p[i],by=p[c+1]-p[i+1],bz=p[c+2]-p[i+2]
   let X=ay*bz-az*by,Y=az*bx-ax*bz,Z=ax*by-ay*bx
   const d=Math.sqrt(X*X+Y*Y+Z*Z)||1
   const h=(who===5?.66:.56)+.5*max(0,(-X*.45+Y*.82+Z*.6)*(det>0?-1:1)/d)
   for(let k=0;k<3;k++)color[k]=(who===5?linear[Math.round((col[i+k]+col[b+k]+col[c+k])/3)]:(col[i+k]+col[b+k]+col[c+k])/3)*h+(who===5?6:3)
   let id=who
   if(bossState&&who===6){
    const b4=bossState,face=art.base+j/3
    api.face(face)
    const region=art.reg[j/3],weak=region===2&&b4.exposed()
    id=!b4.hp?0:weak?32:region===1?31:30
    const power=b4.hp?(fx.charge||0)+(fx.glow||0):0
    const k=weak?1.5+.3*sin(21*b4.t):power*art.veins[j/3]
    color[0]+=92*k;color[1]+=32*k;color[2]+=155*k
    if(b4.marks.has(face)&&!weak){color[0]=82;color[1]=18;color[2]=95}
   }
   tri(A,B,C,color,id)
  }
 }
 function agentShot(t){
  const y=sin(1.9*t)*.008,look=.05*sin(t*1.4)
  for(let i=0;i<pos.length;i+=3){
   const a=pos[i]/9000,b=pos[i+1]/9000,c=pos[i+2]/9000,h=ease(b,1.46,1.61)
   frank.pts[i]=a+h*c*look;frank.pts[i+1]=b+y*ease(b,.95,1.5)
   frank.pts[i+2]=c-h*a*look+h*.014*sin(t*2.5)
  }
  draw(frank,41.14,66.1,1,5)
 }
 function giant(t,b){
  const fx=pose(b?b.id:0,b?b.t:t,b?1-b.hp/800:0),{roar}=fx
  if(b){
   if(b.moving)walk(b.walk,2,false)
   const joints=boss[0].skeleton.bones
   if(b.flinch>0)joints[3].rotation.x-=.23*sin(PI*b.flinch/.23)
   model.updateMatrixWorld(true)
  }
  let faces=0
 for(const m of boss){
   const g=m.geometry,p=m.art.pts,base=g.attributes.position
   for(let j=0;j<base.count;j++){
    v.fromBufferAttribute(base,j)
    if(m.name==='Hale'&&roar>0){
     let chin=(1-ease(v.y,2.837,2.865))*ease(v.z,.27,.42)*roar
     v.y-=chin*.092;v.z-=chin*.044
    }
    m.applyBoneTransform(j,v).applyMatrix4(m.matrixWorld);v.toArray(p,j*3)
   }
   draw(m.art,b?b.x:74.2,b?b.z:66.5,-1,6,b,fx)
  }
 }
 function quad(a,b,c,d,color,mask=0){tri(a,b,c,color,mask);tri(a,c,d,color,mask)}
 function light(x,y,z,w,h,lit,axis=0){
  const p=(u,v)=>P(x+u*axis,y+v,z+u*(1-axis))
  quad(p(-w,-h),p(w,-h),p(w,h),p(-w,h),lit?[103,241,135]:[230,44,24])
 }
 function panel(locks){
  if(hypot(px*CELL-37.62,pz*CELL-68.45)<9)for(let i=0;i<2;i++)light(37.449,1.47,68.26+i*.38,.083,.056,locks[i])
  if(!window.B2V5?.state.veteran){
   const k=.5+.5*sin(performance.now()*.005)
   for(let j=0;j<2;j++){
    const x=j?5.942:42.05,z=j?39.1:41.59
    if(locks[j]||hypot(px*CELL-x,pz*CELL-z)>4)continue
    const point=(u,v)=>P(x+(j?0:u),1.44+v,z+(j?u:0))
    for(let s of [-1,1])for(let n of [-1,1]){
     const a=s*.25,b=n*.316,c=[141+58*k,196+57*k,152+45*k]
     quad(point(a,b),point(a-s*.12,b),point(a-s*.12,b-n*.012),point(a,b-n*.012),c)
     quad(point(a,b),point(a-s*.012,b),point(a-s*.012,b-n*.11),point(a,b-n*.11),c)
    }
   }
  }
  if(locks[0])light(42.05,1.48,41.595,.16,.055,true,1)
  if(locks[1])light(5.938,1.44,39.1,.16,.055,true)
 }
 // The car stays in world space. Parallax comes from the moving shaft lining.
 function shaft(travel,entry){
  const sides=[[86.32,67.2,0,1,-1,0,11.14],[61.99,67.2,0,-1,1,0,11.14],[74.2,56.42,1,0,0,1,12.1],[74.2,77.98,-1,0,0,-1,12.1]]
  for(const [x,z,u,w,r,s,len] of sides){
   function strip(a,b,y,h,depth,c){
    const pt=(i,j)=>P(x+i*u+r*depth,j,z+i*w+s*depth)
    const slice=(l,r,lo,hi)=>{if(l<r&&lo<hi)quad(pt(l,lo),pt(r,lo),pt(r,hi),pt(l,hi),c)}
    // Cut out the entry threshold while the actual sliding doors are moving.
    if(entry&&x<63&&y<entry.height){
     const center=z-entry.z,half=entry.width/2+.07
     slice(a,Math.min(b,center-half),y,y+h)
     slice(Math.max(a,center+half),b,y,y+h)
     slice(Math.max(a,center-half),Math.min(b,center+half),entry.height,y+h)
    }else slice(a,b,y,y+h)
   }
   for(let k=-1;k<5;k++){
    let y=k*4.2+travel%4.2,Y=y+4.2
    const dim=1-.44*ease(y,1,15),color=(a,b,c)=>[a*dim,b*dim,c*dim]
    for(let j=-4;j<4;j++){
     const a=len*j/4,b=len*(j+1)/4,l=(j+4)%3*3
     strip(a,b,y,4.2,0,color(42+l,49+l,46+l))
     strip(a,a+.045,y,4.2,.01,color(25,30,29))
     strip(a,b,y,.23,.02,color(23,31,31));strip(a,b,y+.2,.035,.024,color(100,109,101))
    }
    for(const i of [-9,0,9]){
     strip(i-.23,i+.23,y,4.2,.04,color(22,29,29));strip(i-.067,i+.067,y,4.2,.05,color(86,95,90))
     strip(i-.36,i+.36,y+.06,.24,.064,color(76,82,77))
    }
    for(const i of [-5,4]){
     strip(i-.48,i+.48,y+.38,.29,.03,color(20,26,24));strip(i-.35,i+.35,y+.46,.13,.06,color(234,185,93))
    }
    if(x>86){
     for(let j=0;j<15;j++)strip(6.18,6.82,y+j*.28,.046,.088,color(152,141,107))
     for(const a of [6.15,6.79])strip(a,a+.077,y,4.2,.106,color(188,162,112))
    }
   }
  }
 }
 function pool(t){
  const f=ease(t,0,.25),g=ease(t,0,1.3)
  function disc(x,z,a,b,c){
   const o=P(x,.041,z)
   for(let i=0;i<12;i++){
    let q=j=>P(x+a*cos(j*PI/6),.041,z+b*sin(j*PI/6))
    tri(o,q(i),q(i+1),c,0)
   }
  }
  disc(74,66.5,1.01*g,1.14*g,[73,11,17])
  for(let i=0;i<64;i++){
   let a=2.4*i,r=(.54+1.72*(sin(i*71)**2))*f,l=.038+.12*(cos(i*9)**4)
   let x=74+r*cos(a),z=66.5+r*sin(a),c=[87+i%6*7,11,16]
   disc(x,z,l*1.2,l,c)
   let h=1.22+(1+i%6)*.67*t-8*t*t
   if(h>0){let q=P(x,h,z);tri(q,P(x,h+l,z),P(x,h,z+l),c,0)}
  }
 }
 return {agentShot,giant,shaft,pool,panel}
}
