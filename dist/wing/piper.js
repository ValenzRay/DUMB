import reel from './reel.js'
import {audioBus} from './stage.js'
import voice from './piper_voice.js'
import {patient} from './piper_rig.js'
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),angle=(a,b)=>Math.atan2(b.z-a.z,b.x-a.x)
function turn(a,b,d){return a+Math.max(-d,Math.min(d,Math.atan2(Math.sin(b-a),Math.cos(b-a))))}
export async function rescue(api,state,nav,player){
 const sfx=audioBus(api)
 const paint=await patient(api),bed={x:37.5,z:7.25},door=levelDoors[2]
 let phase='bound',heard=false,met=false,side=1,time=0,t=0,wait=0,queue=[],line='',src,quiet=0,clock=0,step=0,goal=false,index=0,walk,cam,closing=false
 const busy=()=>!['bound','safe'].includes(phase)
 const clear=()=>!state.all.some(e=>e.g===2&&e.hp>0)
 const inside=()=>get(px,pz)===ward
 function panel(style){
  const el=document.createElement('div');el.style.cssText='position:fixed;left:50%;transform:translateX(-50%);z-index:35;color:#eef1df;background:#0b1815ed;border:1px solid #57685c;padding:8px 12px;border-radius:6px;text-align:center;font:500 clamp(14px,3.6dvh,19px)/1.3 system-ui;width:max-content;max-width:72vw;'+style
  document.body.append(el);el.hidden=true;return el
 }
 const sub=panel('bottom:calc(var(--hud-h,64px) + 8px);pointer-events:none'),obj=panel('top:6px;font:12px monospace;color:#d4ecbd;pointer-events:none'),choice=panel('bottom:18%;padding:14px')
 choice.innerHTML='<div style="margin-bottom:10px">Free her?</div>'
 for(const [name,id,yes] of [['Yes','freeYes',true],['Not yet','freeLater',false]]){
  const b=document.createElement('button');b.textContent=name;b.id=id
  b.style.cssText='font:bold 16px system-ui;padding:12px 22px;margin:0 4px;border:1px solid #728672;border-radius:5px;color:'+(yes?'#12221f;background:#badaaa':'#eee;background:#23332e')
  b.onclick=()=>choose(yes);choice.append(b)
 }
 function stop(){CampaignDialogue.clear('piper');if(src){src.onended=null;try{src.stop()}catch{}src=null}line='';sub.hidden=true;wait=0}
 function skipDialogue(){
  if(phase==='talk'){met=true;change('choice')}
  else if(phase==='later')change('bound')
 }
 function say(k){
  stop();line=k
  if(k==='secure'){CampaignDialogue.show('piper','Frank Irons',reel.secure[0]);wait=2.25;src=sfx.play('secure');return}
  const [text,duration,data]=voice[k];wait=duration
  CampaignDialogue.show('piper',k[0]==='F'?'Frank Irons':'Patient',text)
  const [ctx,out]=api.audio()
  if(!ctx||ctx.state!=='running')return
  ctx.decodeAudioData(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer).then(buf=>{
   if(line!==k)return
   const source=ctx.createBufferSource();src=source;source.buffer=buf;source.connect(out)
   source.onended=()=>{if(src===source)wait=0};wait=buf.duration+1;source.start()
  }).catch(()=>{})
 }
 function buckle(){const [ctx,out]=api.audio();if(!ctx)return
  const len=Math.floor(ctx.sampleRate*(.33+.016*step)),buf=ctx.createBuffer(1,len,ctx.sampleRate),w=buf.getChannelData(0)
  let a=0,b=0
  for(let i=0;i<len;i++){
   const t=i/len
   a+=(Math.random()*2-1-a)*.19;b+=(a-b)*.043
   w[i]=(a-b)*.24*Math.pow(Math.sin(Math.PI*t),1.3)*(.79+.17*Math.sin(t*43+step)+.04*Math.cos(t*140))
  }
  const src=ctx.createBufferSource();src.buffer=buf;src.connect(out||ctx.destination);src.start()}
  function change(p,lines=''){
  stop();phase=p;time=0;queue=lines?lines.split(' '):[];wait=.32;resetSticks()
  CampaignDialogue.allow('piper',p==='talk'||p==='later'?skipDialogue:null)
  choice.hidden=p!=='choice';document.getElementById('v5menu').hidden=busy()
  if(busy())obj.hidden=true
 }
 function near(){
  const p=player()
  return phase==='bound'&&!state.observer&&inside()&&dist(p,bed)<2.05&&Math.cos(angle(p,bed)-ang)>.53&&nav.clear(p,bed,false)
 }
 function interact(){
  if(!near())return false
  api.unlock();heard=true;goal=true
  if(!clear()||quiet>0){if(line!=="secure")say('secure');return true}
  side=px*CELL<bed.x?1:-1
  cam={x:px*CELL,z:pz*CELL}
  if(met)change('choice')
  else change('talk','a2 Fb1 a3 a4 Fb2 o3 Fb3 o4 Fb4 o5')
  return true
 }
 function choose(yes){
  if(phase!=='choice')return
  if(yes){change('release','Fb5 b1 Fr1 b2 Fr2 b3 Fr3 b4 Fr4 b5 Fr5');t=0}
  else change('later','Fn1')
 }
 function dialogue(dt){
  wait-=dt;if(wait>0)return
  if(line){const prev=line;stop();wait=prev==='b5'?1.05:.54;return}
  if(queue.length){
   if(queue[0]==='b2'&&t<6||queue[0]==='b3'&&t<14)return
   say(queue.shift());return
  }
  if(phase==='talk'){met=true;change('choice')}
  else if(phase==='later')change('bound')
  else if(phase==='release'&&t>=18){change('exit');walk={x:37.5-.8*side,z:7.25,yaw:-side*1.57}}
 }
 function look(x,z,y,dt){
  const p=player(),q={x,z};ang=turn(ang,angle(p,q),dt*2.7);pitch=turn(pitch,Math.atan2(y-1.68,dist(p,q)),dt*1.95)
 }
 function update(dt){
  if(state.observer){obj.hidden=sub.hidden=true;return}
  clock+=dt;time+=dt;quiet-=dt
  if(phase==='safe')return
  if(phase==='bound'){
   if(inside()&&!heard){heard=true;say('a1')}
   if(line&&(wait-=dt)<=0)stop()
   obj.hidden=!inside()||(!goal&&(!near()||state.veteran))
   obj.textContent=goal?(clear()?'Optional · Release the restrained patient':'Secure the Patient Holding Ward'):'Interact · Restrained patient'
   return
  }
  if(phase==='exit'){
   // Hold the last bedside framing. Let the actor leave it at a walking pace.
   if(!closing){
    walk.yaw=turn(walk.yaw,0,dt*4.8);walk.z+=dt*1.42
    t=27.43+(time*1.08)%1.48
    if(time>index*.43){sfx.play('soles',.36,.96+.06*(index%2));index++}
    const p=player(),r=dist(p,walk)
    if(r>1.1&&Math.cos(angle(p,walk)-ang)<.56){
     closing=true;time=0;index=0;walk.hide=true;door.target=0
    }
   }else{
    if(index<2&&time>.13+index*.36){sfx.play('soles',.24-index*.1);index++}
    if(index===2&&time>.83){sfx.play('latch',.42);index++}
    if(time>1.58){walk={x:21.4,z:46.5,yaw:1.1,only:true};change('safe');api.notice('SURVIVOR ASSISTED · STAFF REFUGE')}
   }
   return
  }
  const releasing=phase==='release'
  if(releasing){
   t=Math.min(20.5,Math.max(0,time-1.55)*.76)
   if(step<4&&t>=[.85,2.17,3.41,4.58][step]){step++;buckle()}
  }
  const up=Math.max(0,Math.min(1,(t-5.2)/6)),k=Math.min(1,dt*3)
  px+=((37.5-side*(1.48+.42*up))/CELL-px)*k;pz+=((7.57+1.15*up)/CELL-pz)*k
  const strap=t>0&&t<4.9
  look(37.5-side*.8*up,7.25+(strap?(t<2.6?-.06:.68):-.56+.56*up),strap?.78:.93+up*.5,dt)
  if(phase!=='choice')dialogue(dt)
 }
 function draw(){
  const d=dist(player(),bed)
  if(phase==='safe'){
   if(d<21)paint(19,side,{hide:true,yaw:0,x:0,z:0},false,0)
   if(get(px,pz)===refuge)paint(19,side,walk,false,clock)
  }else if(d<21&&(inside()||busy()||nav.clear(player(),bed,false)))paint(t,side,walk,line&&line[0]!=='F'&&line!=='secure',clock)
 }
 return {history:()=>({met,heard,goal}),restoreHistory(q){({met,heard,goal}=q)},restore4(){walk={x:21.4,z:46.5,yaw:1.1,only:true};change("safe")},draw,near,interact,update,choose,damage(){quiet=1.1},get busy(){return busy()},get phase(){return phase},get time(){return t},get reach(){
   if(phase!=='release')return null
   const i=[.85,2.17,3.41,4.58].findIndex(c=>Math.abs(t-c)<.135)
   if(i<0)return null
   return {kind:'interact',side:1,token:'cuff'+i,at:performance.now()-180-(t-[.85,2.17,3.41,4.58][i])*1300}
 }}
}
