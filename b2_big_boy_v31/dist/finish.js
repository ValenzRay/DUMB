import * as T from './three.js'
import {ease,sat} from './acting.js'
export function finish(g){
 const u={}
 for(const key of ['charge','flash','hot','roar','grip','glow','damage','clock','injury'])u[key]={value:0}
 const mats={}
 for(const m of g.children.filter(o=>o.isMesh)){
 const kind=m.name==='Dermis'?1:m.name==='Hale'?2:m.name==='Horn'?3:0
 if(!mats[kind])mats[kind]=new T.ShaderMaterial({defines:{PART:kind},side:T.DoubleSide,vertexColors:true,uniforms:u,vertexShader:`
 varying vec3 N,C,V,P;
 uniform float roar,grip;
 #include <skinning_pars_vertex>
 void main(){
 #include <skinbase_vertex>
 #include <beginnormal_vertex>
 #include <skinnormal_vertex>
 #include <begin_vertex>
 P=position;
 #if PART==2
 float chin=(1.-smoothstep(2.837,2.865,P.y))*smoothstep(.27,.42,P.z);
 transformed.y-=chin*.092*roar;
 transformed.z-=chin*.044*roar;
 #endif
 #if PART==1 || PART==3
 float curl=(1.-smoothstep(.26,.65,P.y))*(1.-smoothstep(-.745,-.69,P.x))*grip;
 transformed.z+=curl*.135;transformed.y+=curl*.135;
 #endif
 #include <skinning_vertex>
 if(transformed.y<0.)transformed.y=0.;
 vec4 v=modelViewMatrix*vec4(transformed,1.);V=v.xyz;N=normalMatrix*objectNormal;C=color.rgb;gl_Position=projectionMatrix*v;
 }`,fragmentShader:`
 varying vec3 N,C,V,P;
 uniform float roar,charge,hot,flash,glow,damage,clock,injury;
 float mark(vec2 v){
 float r=length(v)+.06*sin(v.x*15.)*cos(v.y*11.);
 float cut=1.-smoothstep(.22,.43,r);
 float stain=1.-smoothstep(.38,1.18,r);
 float drip=(1.-smoothstep(.07,.2,abs(v.x+.10*sin(3.*v.y))))*smoothstep(-4.4,-1.,v.y)*step(v.y,0.);
 return max(.72*drip,.6*stain+.4*cut);
 }
 void main(){
 vec3 n=normalize(N);if(n.z<0.)n=-n;
 n=normalize(mix(n,normalize(cross(dFdx(V),dFdy(V))),.20));
 float key=max(0.,dot(n,normalize(vec3(-.55,.87,.83))));
 float rim=max(0.,dot(n,normalize(vec3(.88,.5,-.28))));
 vec3 col=C*(vec3(.22,.23,.28)+key*vec3(1.03,1.,.92)+rim*vec3(.33,.45,.48))+.046*pow(1.-abs(n.z),3.);
 #if PART==1 || PART==2
 float blood=0.;
 if(damage>.0||injury>0.){
   float sites=damage*23.;
   for(int j=0;j<23;j++){
    float i=float(j);
    if(i>sites)break;
    vec2 spot=vec2(.46*sin(i*17.+1.),1.58+1.04*cos(i*4.12));
    if(j==0)spot=vec2(.29,2.37);
    if(j==1||j==4||j==7||j==11||j==14||j==20)spot=vec2(-.89+.144*cos(i*7.),1.68+.70*cos(i*3.5));
    if(j==5||j==17)spot=vec2(.104*cos(i*6.),3.02+.065*cos(i));
    float s=.066+.022*sin(i*23.);
    blood=max(blood,clamp(sites-i,0.,1.)*mark((P.xy-spot)/s));
   }
   if(injury>0.)blood=max(blood,mark((P.xy-(injury<1.5?vec2(.29,2.37):injury<2.5?vec2(.104,3.038):vec2(-.235,2.38)))/.074));
   col=mix(col,mix(vec3(.196,.012,.29),vec3(.021,.002,.034),smoothstep(.55,.97,blood)),smoothstep(.02,.8,blood));
 }
 float path=clamp((3.17-P.y)*.53,0.,.41);
 if(P.y<2.7)path+=clamp(-P.x*.47,0.,.47);
 if(P.x<-.67)path+=.13*(1.-smoothstep(.61,2.32,P.y));
 float vein=pow(.5+.5*sin(P.x*47.+P.y*18.+P.z*22.+3.*sin(23.*P.y+P.x*11.)),6.);
 float swell=.75+.25*cos(13.*clock-9.*path);
 float channel=smoothstep(path,path+.095,charge*1.14)*smoothstep(.02,.32,charge);
 float skin=1.-smoothstep(-.4,.28,P.x);
 float lit=(glow*.49+channel*swell+flash)*(.26+.74*vein)*(.52+.48*skin);
 #if PART==1
 lit*=smoothstep(1.55,2.35,P.y)+(1.-smoothstep(-.83,-.62,P.x))*.88;
 float center=length((P-vec3(-.235,2.38,.58))*vec3(4.2,5.3,2.6));
 float core=hot*exp(-center*center*1.48)*(.86+.14*sin(clock*21.));
 col+=core*vec3(1.45,.56,2.3)+smoothstep(.57,.97,core)*vec3(.6,1.,.6);
 #else
 lit*=smoothstep(.015,.08,C.r);
 float mouth=length(vec2(P.x/.087,(P.y-2.848)/(.002+.013*roar)));
 if(P.z>.386)col=mix(col,vec3(.017,.002,.012),smoothstep(.02,.3,roar)*(1.-smoothstep(.73,1.,mouth)));
 #endif
 col+=lit*vec3(.39,.055,.93);
 #endif
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`})
 m.frustumCulled=false;m.material=mats[kind]
 }
 return (state,t,id)=>{for(const k in u)u[k].value=state[k]||0;u.clock.value=t;u.injury.value=t>(id===7?1.72:.55)&&id>=5&&id<=7?id-4:0}
}
const V=(...xyz)=>new T.Vector3(...xyz)
export function trolley(scene,g,pose){
 const cart=new T.Group();scene.add(cart)
 const axle=[],metal=0xaab6b4,dark=0x52645b,box=new T.BoxGeometry()
 function part(x,y,z,a,b,c,color){
  const m=new T.Mesh(box,new T.MeshStandardMaterial({color,roughness:.68,metalness:color===metal?.41:.04}))
  m.scale.set(a,b,c);m.position.set(x,y-.48,z);cart.add(m);return m
 }
 const deck=part(0,.78,0,.70,.09,1.98,metal),pad=part(0,.875,0,.65,.1,1.88,0x94ada5),pillow=part(0,.945,-.67,.49,.04,.28,0xdedccc)
 part(0,.24,0,.60,.075,1.55,dark);part(0,.49,0,.16,.45,.68,metal)
 const rails=[],posts=[]
 for(let x of [-.28,.28])for(let z of [-.76,.76]){
  posts.push(part(x,.4,z,.065,.69,.065,metal))
  let w=new T.Mesh(new T.CylinderGeometry(.055,.055,.065,12),new T.MeshStandardMaterial({color:0x222322}))
  w.position.set(x,-.425,z);cart.add(w);axle.push(w)
  const hub=part(x,.055,z,.073,.016,.067,dark);axle.push(hub)
 }
 for(let z of [-1.01,1.01])rails.push(part(0,.83,z,.74,.065,.06,metal))
 for(let x of [-.355,.355])for(let z of [-.4,.6]){part(x,.79,z,.075,.065,.095,dark);part(x,.83,z,.035,.04,.065,metal)}
 const bone=g.children.find(m=>m.isSkinnedMesh).skeleton.bones[12]
 function anchor(t){
  const q=new T.Quaternion().setFromEuler(new T.Euler(-.19*ease(t,2.2,3.3),-.48*ease(t,2.28,3.48)+1.38*ease(t,3.89,4.35),-.68*ease(t,2.24,3.36)+.42*ease(t,3.94,4.35)))
  const p=bone.localToWorld(V(.035,-.46,.025)).add(V(-.35,-.30,0).applyQuaternion(q))
  return {q,p}
 }
 pose(4,1.94,0);const home=anchor(1.94);home.p.y=.48
 pose(4,4.35,0);const launch=anchor(4.35)
 return (id,t)=>{
  cart.visible=id===4;if(!cart.visible)return
  const u=sat((t-4.35)/.76),cr=ease(t,5.11,5.26),rest=ease(t,5.11,5.82),bounce=Math.abs(Math.sin(rest*6.283))*(1-rest)*.23
  const {p,q}=t<1.93?home:t<4.35?anchor(t):launch
  cart.position.copy(p);cart.quaternion.copy(q)
  if(t>4.35){
   cart.rotateX(5.14*u);cart.rotateY(1.3*u);cart.rotateZ(3.24*u)
   cart.quaternion.slerp(new T.Quaternion().setFromEuler(new T.Euler(.07,-.81,Math.PI-.17)),rest)
   cart.position.x+=u*2.27+rest*.58
   cart.position.z+=u*3.11+rest*.79
   cart.position.y+=(.55-p.y)*u+4.32*u*(1-u)
  }
  pad.position.z=.35*cr;pad.rotation.x=-.22*cr;pad.position.x=.135*cr
  pillow.position.z=-.67-.34*cr;deck.rotation.x=.09*cr;rails[0].rotation.y=.39*cr;rails[1].rotation.x=-.65*cr
  posts.forEach((m,i)=>m.rotation.z=(i%2?.26:-.25)*cr)
  axle.forEach((w,i)=>{if(i%2)w.rotation.x=t*13;else w.rotation.z=Math.PI/2+cr*(i===2?.92:-.25)})
  if(t>4.35||t>=1.93&&t<2.56){
    let box=new T.Box3().setFromObject(cart,true)
    cart.position.y+=Math.max(0,-box.min.y)
    if(t>5.11)cart.position.y+=bounce
  }
 }
}
