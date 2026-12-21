import * as T from './three.js'
import {GLTFLoader} from './loader.js'
const $=x=>document.querySelector(x),cv=$('canvas'),area=$('main'),title=$('#legend'),labels=$('#labels'),filter=$('#filter'),spin=$('#spin'),load=$('#load')
$('#info').onclick=()=>$('dialog').showModal()
const on=(el,val)=>el.setAttribute('aria-pressed',String(val))
async function start(){
 const rr=new T.WebGLRenderer({canvas:cv,alpha:true,antialias:true}),scene=new T.Scene(),cam=new T.OrthographicCamera(-2,2,2,-2,.01,50)
 const loader=new GLTFLoader(),[landing,rise,boss,hale,tex]=await Promise.all(['landing','rise','hybrid','hale'].map(n=>loader.loadAsync(n+'.glb').then(s=>s.scene)).concat(new T.TextureLoader().loadAsync('frank.png')))
 const skin=new T.ShaderMaterial({side:T.DoubleSide,vertexColors:true,vertexShader:`
 varying vec3 N,C,V;
 void main(){vec4 v=modelViewMatrix*vec4(position,1.); V=v.xyz; N=normalMatrix*normal; C=color.rgb;gl_Position=projectionMatrix*v;}`,
 fragmentShader:`varying vec3 N,C,V;
 void main(){
 vec3 n=normalize(N), f=normalize(cross(dFdx(V),dFdy(V)));
 if(n.z<0.)n=-n;
 n=normalize(mix(n,f,.23));
 float key=max(dot(n,normalize(vec3(-.46,.81,.76))),0.);
 float bounce=max(dot(n,normalize(vec3(1.,.4,-.23))),0.);
 float edge=pow(1.-abs(n.z),3.);
 vec3 light=vec3(.22,.215,.25)+key*vec3(1.02,1.,.95)+bounce*vec3(.28,.36,.36);
 gl_FragColor=vec4(C*light+.043*edge*vec3(.64,.9,1.),1.);
 #include <colorspace_fragment>
 }`})
 const poses=[landing,rise,boss,hale]
 poses.forEach(g=>{scene.add(g);g.traverse(m=>{if(m.isMesh)m.material=skin})})
 tex.colorSpace=T.SRGBColorSpace;tex.repeat.x=1/8;tex.magFilter=T.NearestFilter
 const frank=new T.Sprite(new T.SpriteMaterial({map:tex,alphaTest:.1}));frank.center.set(.5,10/256);frank.scale.setScalar(2);frank.position.x=-1.71;scene.add(frank)
 const floor=document.createElement('canvas');floor.width=1280;floor.height=168
 const ctx=floor.getContext('2d');ctx.translate(640,84);ctx.scale(1,.13)
 const ft=new T.CanvasTexture(floor),pad=new T.Sprite(new T.SpriteMaterial({map:ft,transparent:true,depthWrite:false}));pad.renderOrder=-2;scene.add(pad)
 function base(){
  ctx.clearRect(-640,-650,1280,1300)
  function shadow(x,r){const g=ctx.createRadialGradient(x,0,0,x,0,r);g.addColorStop(0,'rgba(3,10,11,0.9)');g.addColorStop(1,'rgba(2,8,9,0)');ctx.fillStyle=g;ctx.fillRect(x-r,-r,r*2,r*2)}
  ctx.lineWidth=5;ctx.strokeStyle='rgba(181,206,206,.22)'
  for(const r of [555,590]){ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke()}
  for(let i=0;i<72;i++){ctx.rotate(Math.PI/36);ctx.fillStyle=i%9?'rgba(183,198,191,.27)':'#edb46c';ctx.fillRect(-2,555,4,i%9?13:34)}
  if(mode===3){shadow(-410,154);shadow(-205,164);shadow(268,335)}else {shadow(0,533);shadow(-208,232);shadow(210,222)}
  ft.needsUpdate=true
 }
 let mode=0,view=0,az=0,el=0,z=1,dx=0,dy=0,classic=true,spinning=false,w,h,prev=0
 const aim=new T.Vector3(),v=new T.Vector3(),mid=new T.Vector3(),dims=new T.Vector3()
 const group=()=>poses[Math.min(mode,2)]
 function select(id,k){[...$(id).children].forEach((b,j)=>on(b,k===j))}
 function resize(){
  w=area.clientWidth;h=area.clientHeight
  const sc=classic?Math.min(1,375/Math.min(w,h),700/Math.max(w,h)):Math.min(2,devicePixelRatio,1800/Math.max(w,h))
  rr.setSize(Math.round(w*sc),Math.round(h*sc),false);cv.style.imageRendering=classic?'pixelated':'auto'
  filter.textContent=classic?'Classic 64':'Smooth';on(filter,classic);draw()
 }
 function draw(){
  const line=mode===3,g=group(),detail=view>=3
  poses.forEach((o,i)=>{o.visible=o===g||(line&&i===3);o.rotation.y=-az;o.position.x=line?(i===3?-.83:1.14):0})
  frank.visible=line;tex.offset.x=((Math.round(az*4/Math.PI)%8+8)%8)/8
  const bbox=new T.Box3().setFromObject(g,true)
  bbox.getCenter(mid);bbox.getSize(dims)
  const reserve=h<430?(line?91:56):(line?144:112),avail=Math.max(h*.63,h-reserve)
  let scale=Math.min(w/(line?4.48:Math.max(2.48,dims.x*1.14)),avail/((line?3.20:dims.y)*1.045))
  aim.set(line?-.05:mid.x,mid.y,mid.z)
  if(detail){
   const part=g.children.find(o=>o.name===(view===3?'Hale':'Human_arm'))
   new T.Box3().setFromObject(part,true).getCenter(aim)
   scale=Math.min(w/(view===3?.97:1.07),avail/(view===3?.91:1.16))
  }
  scale*=z
  aim.x+=dx;aim.y+=dy-(line?12/scale:0)
  const aspect=w/h;cam.top=h/2/scale;cam.bottom=-cam.top;cam.right=cam.top*aspect;cam.left=-cam.right
  cam.position.copy(aim).add(v.set(0,Math.sin(el)*10,Math.cos(el)*10));cam.lookAt(aim);cam.updateProjectionMatrix();cam.updateMatrixWorld()
  pad.visible=!detail&&Math.abs(el)<.29;pad.position.set(line?0:mid.x,.006,mid.z);pad.scale.set(line?5.34:3.03,line?.70:.40,1)
  labels.hidden=!line||z>1.15||Math.abs(el)>.16
  if(!labels.hidden){
    labels.style.top=(h/2+aim.y*scale+12)+'px'
    ;[-1.71,-.83,1.14].forEach((x,i)=>labels.children[i].style.left=(w/2+(x-aim.x)*scale)+'px')
  }
  rr.render(scene,cam)
 }
 function stop(){spinning=false;on(spin,false)}
 function setup(m,k=0){
  stop();if(m===3&&k>=3)m=2
  mode=m;view=k;el=dx=dy=0;z=1
  az=[0,Math.PI/2,Math.PI,k===3?[.28,.25,0][m]:0,m===2?.87:2.43][k]
  title.innerHTML=['01 / Landing','02 / Rising','03 / Reveal','04 / Lineup'][m]+'<b>'+ (k>=3?['Cranial profile','Patient ID'][k-3]:m===3?'Shared ground line':m===2?'3.20 m · 10′6″':k===0?'Frank’s view':'Pose study')+'</b>'
  select('#poses',m);select('#views',k);base();draw()
 }
 ;[...$('#poses').children].forEach((b,i)=>b.onclick=()=>setup(i))
 ;[...$('#views').children].forEach((b,i)=>b.onclick=()=>setup(mode,i))
 function zoom(q){z=Math.max(.59,Math.min(5,z*q));draw()}
 ;[...$('#zoom').children].forEach((b,i)=>b.onclick=()=>i===2?setup(mode):zoom(i?1.23:1/1.23))
 filter.onclick=()=>{classic=!classic;resize()}
 function free(){select('#views',-1);if(mode<2&&view<3)title.lastChild.textContent='Pose study'}
 spin.onclick=()=>{if(spinning)return stop();free();on(spin,true);spinning=true;prev=performance.now();requestAnimationFrame(frame)}
 function frame(t){if(!spinning)return;az+=(Math.min(t-prev,60))*.00055;prev=t;draw();requestAnimationFrame(frame)}
 const touch=new Map(),dist=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)
 cv.onpointerdown=e=>{stop();touch.set(e.pointerId,e);cv.setPointerCapture(e.pointerId)}
 cv.onpointermove=e=>{
  const old=touch.get(e.pointerId);if(!old)return
  const a=[...touch.values()];touch.set(e.pointerId,e)
  let x=e.x-old.x,y=e.y-old.y
  if(touch.size===2||e.shiftKey){
   dx-=x*cam.right/w;dy+=y*cam.top/h
   if(touch.size===2)zoom(dist([...touch.values()])/Math.max(1,dist(a)));else draw()
  }else{free();az-=x*.011;el=Math.min(1.25,Math.max(-1.25,el+y*.007));draw()}
 }
 cv.onlostpointercapture=cv.onpointerup=cv.onpointercancel=e=>touch.delete(e.pointerId)
 cv.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0014))}
 new ResizeObserver(resize).observe(area)
 resize();setup(0);load.hidden=true
}
start().catch(e=>{console.error(e);load.textContent='Unable to load 3D view. Reload to retry.'})
