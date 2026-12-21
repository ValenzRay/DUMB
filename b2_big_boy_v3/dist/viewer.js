import * as T from './three.js'
import {GLTFLoader} from './loader.js'
import {anim,clips,ease,sat} from './acting.js'
import {finish,trolley} from './finish.js'
import {sound} from './sound.js'
const $=s=>document.querySelector(s),cv=$('canvas'),area=$('main'),on=(b,v)=>b.setAttribute('aria-pressed',String(v)),V=(...a)=>new T.Vector3(...a),{PI,cos,sin,min,max}=Math
const pick=$('#clip'),view=$('#view'),scrub=$('#time'),play=$('#play'),filter=$('#filter'),health=$('#health'),spin=$('#spin')
$('#info').onclick=()=>$('dialog').showModal()
async function start(){
 const rr=new T.WebGLRenderer({canvas:cv,antialias:true,alpha:true}),scene=new T.Scene(),cam=new T.OrthographicCamera(-2,2,2,-2,.01,60)
 const {scene:g}=await new GLTFLoader().loadAsync('rig.glb')
 scene.add(g)
 const pose=anim(g),shade=finish(g),prop=trolley(scene,g,pose),b=g.children.find(o=>o.isSkinnedMesh).skeleton.bones
 const light=new T.DirectionalLight(0xfff2df,2.1);light.position.set(-3,5,4)
 scene.add(light,new T.HemisphereLight(0xf2fffe,0x536163,1.64))
 const deck=document.createElement('canvas');deck.width=deck.height=1024
 const ctx=deck.getContext('2d');ctx.translate(512,512)
 let grad=ctx.createRadialGradient(0,0,0,0,0,505)
 grad.addColorStop(0,'#273436');grad.addColorStop(.59,'#1c2b2ddd');grad.addColorStop(1,'#17212500');ctx.fillStyle=grad;ctx.fillRect(-512,-512,1024,1024)
 ctx.strokeStyle='#93a6a325';ctx.lineWidth=1
 for(let i=-8;i<=8;i++){
  const x=i*53,k=Math.sqrt(460**2-x*x);ctx.beginPath();ctx.moveTo(-k,x);ctx.lineTo(k,x);ctx.moveTo(x,-k);ctx.lineTo(x,k);ctx.stroke()
 }
 for(let r of [195,212,450]){ctx.beginPath();ctx.arc(0,0,r,0,PI*2);ctx.strokeStyle='#96b7b250';ctx.lineWidth=2;ctx.stroke()}
 for(let i=0;i<72;i++){ctx.rotate(PI/36);ctx.fillStyle=i%6?'#8ba09e66':'#f9ba65ae';ctx.fillRect(-1.5,196,3,i%6?5:15)}
 const map=new T.CanvasTexture(deck);map.colorSpace=T.SRGBColorSpace
 const floor=new T.Mesh(new T.PlaneGeometry(10,10),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide}))
 floor.rotation.x=-PI/2;floor.renderOrder=-4;scene.add(floor)
 const disc=new T.PlaneGeometry(2,2)
 function shadePad(){
  const o=new T.Mesh(disc,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 st;void main(){gl_FragColor=vec4(.015,.023,.027,.8*(1.-smoothstep(.0,.5,length(st-.5))));}'}))
  o.rotation.x=-PI/2;o.renderOrder=-3;scene.add(o);return o
 }
 const shadow=shadePad(),contacts=[6,9,12,1].map(shadePad),cartShadow=shadePad(),cart=scene.children.find(n=>n!==g&&n.isGroup)
 const dust=[],drops=[]
 const fleck=new T.DodecahedronGeometry(.025,0),grit=new T.MeshBasicMaterial({color:0xb6bcac,transparent:true,depthWrite:false}),stain=new T.MeshBasicMaterial({color:0x541971}),circle=new T.CircleGeometry(1,9)
 for(let j=0;j<38;j++){
  const o=new T.Mesh(fleck,grit);dust.push(o);scene.add(o)
  const d=new T.Mesh(circle,stain);d.rotation.x=-PI/2;d.scale.set(.013+j%5*.012,.021+j%6*.008,1)
  d.position.set(.77*sin(j*4.91)+.22*sin(j*1.4),.012,.21+.78*cos(j*2.81));scene.add(d);drops.push(d)
 }
 let id=0,t=0,duration=8.6,playing=false,loop=false,spinning=false,speed=1,damage=0,classic=true,w,h,az=0,el=.1,z=1,dx=0,dy=0,prev=0,rate=0
 const fx=sound($('#audio'))
 const camera=(v=0)=>{
   spinning=false;on(spin,false);z=1;dx=dy=0;view.selectedIndex=v
   az=[id===4?-.68:id===10?-.22:id===3?-.37:0,0,PI/2,PI,0,-.56][v]||0
   el=v===1?0:v===0?(id===4?.29:id===10?.24:id===0?0:.1):.072
 }
 function draw(){
  const state=pose(id,t,damage)
  shade(state,t,id);prop(id,t)
  const cut=id===0,final=id===10,throwing=id===4,slam=id===3,auto=view.selectedIndex===0
  const fall=final?ease(t,3.15,4.65):0,air=throwing?ease(t,4.26,5.56):0
  const land=cut?ease(t,.46,.95):1
  shadow.position.set(-.47*fall,.003,.18+fall*.52+g.position.z);shadow.scale.set((1.6+.57*fall)*(cut?.6+.4*land:1),.91+.56*fall,1)
  shadow.visible=!cut||t>.21
  contacts.forEach((o,i)=>{
   const j=[6,9,12,1][i],p=b[j].getWorldPosition(V()),d=sat(1.23-p.y*.88)
   o.position.set(p.x,.007,p.z+.16);o.scale.set(d*(i===3?1.27:.42),d*(i===3?.76:.56),1)
  })
  cartShadow.visible=throwing
  if(throwing){cartShadow.position.set(cart.position.x,.002,cart.position.z);cartShadow.scale.set(1.07,.01+1.4*sat(1.4-cart.position.y*.5),1)}
  const imp=cut?.46:slam?2.17:final?4.52:throwing?5.11:-100,q=(t-imp)/.68
  grit.opacity=.65*(1-sat(q))
  dust.forEach((o,j)=>{
   o.visible=q>=0&&q<1
   if(o.visible){
    const r=(.09+q*(.49+j%8*.17)),a=j*2.38
    o.position.set((throwing?cart.position.x:-.58)+cos(a)*r,.036+4*q*(1-q)*(.08+.042*(j%9)),(throwing?cart.position.z:1)+sin(a)*r)
    o.scale.setScalar(.34+(j%6)*.2)
   }
   drops[j].visible=j<Math.floor(22*state.damage+15*fall)
  })
  const v=view.selectedIndex,aim=V(-.16,1.61,.11)
  let width=3.42,height=3.76
  if(cut){const rise=ease(t,1.67,4.55);aim.y=1.25+.37*rise;aim.x=.13-.44*rise;height=3.12+.67*rise;width=2.86+.65*rise+.83*ease(t,4.88,5.69);aim.x-=.21*ease(t,4.88,5.69)}
  else if(slam){height=4.87;aim.y=2.01;width=3.87}
  else if(throwing){
   const wide=ease(t,1.99,3.17)
   width=5.08+1.21*wide+2.66*air;height=4.44+.65*wide
   aim.x=-.6-.45*wide+1.46*air+.91*ease(t,3.79,4.4);aim.z=.14+2.22*air;aim.y=1.64+.26*wide-.29*air
   if(!auto){width=air>0?10:5.92;aim.x=-.6+1.83*air}
  }else if(final){
   aim.y-=.69*ease(t,.64,1.69);aim.z+=.65*fall;aim.x-=.39*fall;width=3.4+.46*fall;height-=.92*fall
  }else if(id===8){width=4.25;aim.x=-.67}else if(id!==9){width=3.88;aim.x=-.53;aim.z=.53}
  if(v===4||v===5){
   b[v===4?3:12].getWorldPosition(aim);aim.y+=v===4?.19:-.21
   width=v===4?1.04:1.92;height=width*1.11
  }
  const scale=min(w/width,(h-min(94,h*.25))/height)*z
  const shake=state.shake*(v>=4?0:1)
  const look=V(sin(az)*cos(el),sin(el),cos(az)*cos(el))
  aim.addScaledVector(V(cos(az),0,-sin(az)),dx+shake*sin(t*83))
  aim.y+=dy+shake*cos(t*102)+.07
  cam.top=h/(2*scale);cam.bottom=-cam.top;cam.right=w/(2*scale);cam.left=-cam.right
  cam.position.copy(aim).addScaledVector(look,15);cam.lookAt(aim);cam.updateProjectionMatrix()
  rr.render(scene,cam)
  let label=clips[id][2].filter(([time])=>t>=time).at(-1)[1]
  if($('#phase').textContent!==label)$('#phase').textContent=label
  scrub.value=Math.round(1000*t/duration);$('#track').style.setProperty('--p',100*t/duration+'%')
  $('#readout').textContent=t.toFixed(1)+' / '+duration.toFixed(1)
 }
 function resize(){
  w=area.clientWidth;h=area.clientHeight
  const s=classic?min(1,375/min(w,h),660/max(w,h)):min(devicePixelRatio,2,1550/max(w,h))
  rr.setSize(max(1,Math.round(w*s)),max(1,Math.round(h*s)),false)
  cv.style.imageRendering=classic?'pixelated':'auto';on(filter,classic);filter.textContent=classic?'Classic 64':'Smooth'
  draw()
 }
 function run(v){playing=v;play.textContent=v?'Pause':t>=duration?'Replay':'Play';play.classList.toggle('run',v);if(!v)fx.stop()}
 function grade(i){
  damage=[0,.55,1][id===0?0:id===10?2:i]
  health.querySelectorAll('button').forEach((o,j)=>{on(o,damage===[0,.55,1][j]);o.disabled=id===0||id===10})
  draw()
 }
 function choose(i){
  fx.stop();id=(i+clips.length)%clips.length;duration=clips[id][1];t=0;pick.value=id;camera()
  $('#step').textContent=String(id+1).padStart(2,'0')+' / '+clips.length
  $('#track').innerHTML=clips[id][2].slice(1).map(([s])=>'<i style="left:'+100*s/duration+'%"></i>').join('')
  grade(id===8?1:id===9?2:0);run(true)
 }
 clips.forEach(([name],i)=>pick.add(new Option(name,i)))
 pick.onchange=()=>choose(+pick.value)
 $('#prev').onclick=()=>choose(id-1);$('#next').onclick=()=>choose(id+1)
 view.onchange=()=>{camera(view.selectedIndex);draw()}
 health.querySelectorAll('button').forEach((o,i)=>o.onclick=()=>grade(i))
 scrub.oninput=()=>{t=+scrub.value*duration/1000;run(false);draw()}
 play.onclick=()=>{if(t>=duration)t=0;run(!playing)}
 $('#again').onclick=()=>{fx.stop();t=0;run(true)}
 $('#speed').onclick=()=>{rate=(rate+1)%3;speed=[1,.5,.25][rate];$('#speed').textContent=['1×','½×','¼×'][rate]}
 $('#loop').onclick=()=>{loop=!loop;on($('#loop'),loop)}
 filter.onclick=()=>{classic=!classic;resize()}
 function zoom(a){z=min(5,max(.48,z*a));draw()}
 ;[...$('#zoom').children].forEach((button,j)=>button.onclick=()=>{if(j===2){camera();draw()}else zoom(j?1.23:1/1.23)})
 spin.onclick=()=>{spinning=!spinning;on(spin,spinning);if(spinning)view.selectedIndex=6}
 const touch=new Map(),dist=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)
 cv.onpointerdown=e=>{spinning=false;on(spin,false);touch.set(e.pointerId,e);cv.setPointerCapture(e.pointerId)}
 cv.onpointermove=e=>{
  const old=touch.get(e.pointerId);if(!old)return
  const a=[...touch.values()];touch.set(e.pointerId,e)
  let x=e.x-old.x,y=e.y-old.y
  if(touch.size===2||e.shiftKey){
   dx-=x*cam.right/w;dy+=y*cam.top/h
   if(touch.size===2)zoom(dist([...touch.values()])/max(1,dist(a)));else draw()
  }else{if(view.selectedIndex<4)view.selectedIndex=6;az-=x*.011;el=min(1.32,max(-.78,el+y*.007));draw()}
 }
 cv.onlostpointercapture=cv.onpointerup=cv.onpointercancel=e=>touch.delete(e.pointerId)
 cv.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0014))}
 $('#info').onclick=()=>{run(false);$('dialog').showModal()}
 document.addEventListener('visibilitychange',()=>{if(document.hidden)run(false)})
 function frame(now){
  const dt=min(.06,(now-prev)/1000);prev=now
  if(spinning)az+=dt*.54
  if(playing||spinning){
   if(playing){
    const from=t;t=min(duration,t+dt*speed);fx.step(id,from,t)
    if(t>=duration){if(loop)t=0;else run(false)}
   }
   draw()
  }
  requestAnimationFrame(frame)
 }
 resize();choose(0);$('#loading').hidden=true
 new ResizeObserver(resize).observe(area)
 requestAnimationFrame(frame)
}
start().catch(err=>{console.error(err);$('#loading').textContent='Unable to load the 3D view. Reload to retry.'})
