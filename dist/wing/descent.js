import {ease} from './stage.js'
const {min,max,sin,cos,hypot,atan2,PI,abs}=Math
const range=(a,b)=>hypot(a.x-b.x,a.z-b.z)
const angle=(a,b)=>atan2(b.z-a.z,b.x-a.x)
const clamp=(v,l,h)=>max(l,min(h,v))
const mix=(x,y,k)=>x+(y-x)*k
const wrap=a=>atan2(sin(a),cos(a))
const card={x:73.48,z:66.06},exit={x:62.36,z:66.5}
const parts=B2PrepKit.models.find(m=>m.id==='prep_gurney').parts.map(p=>{
 const c=parseInt((B2PrepKit.palette[p.mat]||'#999e99').slice(1),16)
 return {...p,col:[c>>16,(c>>8)&255,c&255]}
})
const beds=()=>[[67.2,62.2],[80.2,63.2],[81.2,73.2]].map(([x,z])=>({x,z,y:0,a:0,roll:0,status:'parked'}))
const faces=[[0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]]
export function descent(api,state,player,sound,hint){
 const {project:P,triangle:tri}=api
 const hud=document.createElement('div')
 hud.style.cssText='position:fixed;top:max(9px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);width:min(36vw,340px);font:bold 11px monospace;letter-spacing:.12em;color:#f5ead9;text-shadow:1px 1px #000;text-align:center;pointer-events:none;z-index:18'
 hud.innerHTML='MUSCULAR HYBRID<div style="background:#170e16;border:1px solid #ab9784;padding:1px;margin-top:3px"><div id="hp4" style="height:6px;background:linear-gradient(#e26861,#922533);transform-origin:left"></div></div>'
 hud.hidden=true;document.body.append(hud)
 const officers=[[3,7.6,.05],[3.03,41.1,-.11],[32,57.25,1.62]].map(([x,z,yaw],i)=>{
  const o={x,z,yaw};const body=api.officer(o,i)
  return {body,x:o.x+(i===2?0:.77),z:o.z+(i===2?.79:0),ammo:true}
 })
 const b={exposed:()=>b.id===2&&b.t>=1.04&&b.t<2.34}
 let carts=beds(),items=[],held,plan,flight,backup,clock=0,emergency=false,turn=0,shake=0,prev=0,voice
 function start(retry=false){
  card.x=73.48;card.z=66.06
  if(retry)api.loadStock(backup)
  else backup=api.stock()
  const vet=state.veteran
  items=[[65,60],[83,60],[83,74.8],[66,74.6]].map(([x,z])=>({x,z,ammo:vet?15:21}))
  items.push({x:74,z:58,hp:35},{x:74,z:76,hp:35})
  if(!vet)items.push({x:84.5,z:67,hp:35})
  held=plan=flight=null;emergency=false;turn=clock=shake=prev=0;if(retry)carts=beds()
  Object.assign(b,{exhaled:false,x:74.2,z:66.5,yaw:PI,id:9,t:0,hp:800,marks:new Set(),stage:1,walk:0,moving:false,flinch:0,wait:.15,card:false,done:false,throwAt:12,psychicDue:false,landed:false})
  window.wingBossStart();hud.hidden=false;bar();hint('')
 }
 function bar(){
  const el=document.getElementById('hp4')
  el.style.transform='scaleX('+b.hp/800+')'
  el.style.filter=b.exposed()?'hue-rotate(-73deg) brightness(1.7)':''
 }
 function box(o,x,y,z,w,h,d,col,luminous=false){
  const ca=cos(o.a||0),sa=sin(o.a||0),cr=cos(o.roll||0),sr=sin(o.roll||0),q=[]
  for(let i=0;i<8;i++){
   const u=x+(i&1?w:-w)/2,v=y+(i&2?h:-h)/2,r=z+(i&4?d:-d)/2,k=u*cr-v*sr
   q.push(P(o.x+k*ca-r*sa,(o.y||0)+v*cr+u*sr,o.z+k*sa+r*ca))
  }
  for(let i=0;i<6;i++){
   const [a,b,c,d]=faces[i],color=col.map(v=>v*(luminous?1:[.78,.82,.5,1,.65,.72][i]))
   tri(q[a],q[b],q[c],color,0);tri(q[c],q[d],q[a],color,0)
  }
 }
 function pack(o){
  if(o.ammo)return api.magazine(o,!state.veteran)
  const med=!!o.hp
  box(o,0,.134,0,.48,.24,.34,med?[218,221,194]:[86,103,69])
  box(o,0,.20,0,.5,.04,.36,med?[145,27,20]:[192,147,72])
  if(med){
   box(o,0,.263,0,.23,.012,.068,[184,31,20])
   box(o,0,.264,0,.068,.012,.23,[184,31,20])
  }else for(let j=-1;j<=1;j++)box(o,.09*j,.267,0,.05,.023,.21,[206,172,101])
  if(!state.veteran)box(o,0,.028,0,.57,.015,.42,med?[236,109,80]:[174,218,119],true)
 }
 function officersDraw(){
  for(const o of officers){
   if(range(player(),o)>15)continue
   api.drawMilitary(o.body)
   for(let j=0;j<9;j++)box(o.body.placement,.16*sin(j*7),.016,.43*cos(j*8),.27+.15*cos(j),.005,.29,[77,16,14])
   if(o.ammo)pack(o)
  }
 }
 function collect(){
  if(!api.stock().picked||state.observer)return
  for(const o of officers)if(o.ammo&&range(player(),o)<1.18&&get(px,pz)===main){
   const n=state.veteran?15:24;o.ammo=false;api.grant(n,0);api.notice('SECURITY  /  +'+n+' AMMO')
  }
 }
 function draw(art,live){
  if(live){
   const c=P(b.x,.029,b.z)
   for(let i=0;i<18;i++){
    const edge=j=>P(b.x+cos(j*PI/9)*1.02,.029,b.z+sin(j*PI/9)*.69)
    tri(c,edge(i),edge(i+1),[41,46,40],0)
   }
  }
  for(const o of carts){
   for(const p of parts)box(o,p.x,p.y,p.z,p.w,p.h,p.d,p.col)
  }
  if(!live)return
  for(const o of items)pack(o)
  if(!b.card&&b.landed){
   const c={...card,a:-.36}
   box(c,0,.088,0,.47,.05,.31,[236,219,162],true)
   box(c,0,.117,-.072,.47,.008,.053,[29,34,33])
   box(c,-.15,.119,.053,.102,.01,.097,[146,35,31])
   box(c,.087,.12,.045,.2,.014,.029,[38,37,30])
  }
  if(b.landed){
   const o=exit
   for(let sign of [-1,1]){
    const offset=sign*(.99+(b.done?1.91:0))
    box(o,.087,1.57,offset,.065,2.86,1.78,[65,76,73])
    for(let j=0;j<7;j++)box(o,.129,.29+j*.41,offset,.026,.032,1.78,[39,52,52])
    box(o,.16,1.6,offset-sign*.83,.075,3.12,.064,[154,163,144])
    for(let j=0;j<5;j++)box(o,.154,.39+j*.53,offset+sign*.69,.068,.25,.12,[196,146,63])
   }
   if(b.done){
    box(o,-.16,1.54,0,.09,3.1,4.02,[10,15,14])
    for(let j=0;j<4;j++)box(o,-.09,2.97-j*.74,0,.05,.04,3.64-j*.69,[61-j*12,72-j*14,65-j*13])
   }
   if(!b.done){
    box(o,.19,1.72,0,.062,.64,1.15,[23,32,28])
    const digits=['1100111','1010001','1100111','1010001','1100111']
    for(let j=0;j<5;j++)for(let i=0;i<7;i++)if(digits[j][i]==='1')
     box(o,.23,1.92-j*.10,(3-i)*.123,.022,.102,.125,[216,209,152],true)
   }
   for(let j of [-1,1])box(o,0,1.57,j*(.99+(b.done?1.91:0)),.14,3.14,1.96,[84,96,90])
   box(o,0,3.28,0,.31,.28,4.35,[32,39,36])
   box(o,.19,3.27,0,.08,.086,1.35,b.card?[132,237,142]:[233,139,54],true)
   box(o,.18,1.38,2.12,.22,.5,.35,[46,50,47])
   box(o,.31,1.46,2.12,.04,.085,.22,b.card?[120,218,132]:[201,49,34],true)
  }
  art.giant(0,b)
 }
 function aim(x,y,r){
  if(!b.hp)return null
  let best=null,d=Infinity
  for(let j=max(0,Math.floor(y)-r);j<=min(VH-1,Math.floor(y)+r);j++)
   for(let i=max(0,Math.floor(x)-r);i<=min(VW-1,Math.floor(x)+r);i++){
    const k=j*VW+i,id=api.mask[k],ds=(i-x)**2+(j-y)**2
    if(id>=30&&id<=32&&ds<d){best={boss:true,id,face:api.faceMask[k]};d=ds}
   }
  return best
 }
 function change(id,t=0){
  b.id=id;b.t=t;b.struck=false;b.moving=false
 }
 function drop(){
  if(held?.status==='held'){held.status='wreck';held.y=.42;held.roll=PI/2}
  held=plan=null
 }
 function hit(h,n){
  if(!b.hp||n===10&&range(player(),b)>1.65)return
  const crit=h.id===32&&b.exposed()
  for(let i=-4;i<=5;i++)b.marks.add(h.face+i)
  b.hp=max(0,b.hp-n*(crit?4:h.id===31?1.75:1))
  if(h.id===31)b.flinch=.23
  if(!b.hp){
   drop();change(10);window.wingBossDefeat();
   // Keep the card on the visible rim of the scientist's blood pool.
   let safe=-1
   for(let i=0;i<16;i++){
    const q={x:74+.94*cos(i*PI/8),z:66.5+.99*sin(i*PI/8)}
    const clearance=min(range(q,b),...carts.map(o=>range(q,o)))
    if(clearance>safe){safe=clearance;Object.assign(card,q)}
   }
   hud.hidden=true;voice?.stop();sound.play('breath',.63,.72)
  }else if(b.stage===1&&b.hp<=480||b.stage===2&&b.hp<=200){
   b.stage++;b.psychicDue=true;drop();change(8);voice=sound.play('growl',.73,.77)
  }else if(crit){
   change(7,1.72);sound.play('growl',.52,.87)
  }
  bar()
 }
 function collectLift(p){
  items=items.filter(o=>{
   if(range(p,o)>1.08||o.hp&&api.health()===100)return true
   if(o.hp)window.wingKit(Math.min(100-api.health(),o.hp));api.grant(o.ammo||0,o.hp||0);api.notice(o.ammo?'AMMO  +'+o.ammo:'MEDICAL KIT');return false
  })
  if(state.veteran||!b.hp)return
  const s=api.stock()
  if(!s.rounds&&!s.reserve&&!items.some(o=>o.ammo))items.push({x:p.x>74?67:81,z:67,ammo:15})
  if(!emergency&&s.health<=24&&!items.some(o=>o.hp)){emergency=true;items.push({x:74,z:p.z>67?62:72,hp:35})}
 }
 function blocked(x,z){
  if(b.landed&&x<63.02&&abs(z-66.5)<2.3)return true
  const q={x,z}
  if(b.hp&&range(q,b)<1.07&&range(q,b)<range(player(),b)-.01)return true
  return carts.some(o=>o.status==='parked'&&abs(x-o.x)<.59&&abs(z-o.z)<1.21)
 }
 function advance(q,dt,stop){
  const d=range(q,b),dir=angle(b,q)
  b.yaw+=clamp(wrap(dir-b.yaw),-3.9*dt,3.9*dt)
  const step=min(max(0,d-stop),dt*(3.52+b.stage*.48))
  if(step<=0||abs(wrap(dir-b.yaw))>1.05)return
  b.moving=true;b.walk+=step/3.2
  let x=b.x+cos(dir)*step,z=b.z+sin(dir)*step
  for(const o of carts){
   if(o.status!=='parked'||o===plan?.o)continue
   if(abs(x-o.x)<.87&&abs(z-o.z)<1.4){
    if(abs(cos(dir))>.7){z=b.z+(b.z>=o.z?step:-step);x=b.x}
    else{x=b.x+(b.x>=o.x?step:-step);z=b.z}
   }
  }
  b.x=clamp(x,63.6,84.9);b.z=clamp(z,57.9,76.45)
  if(Math.floor(b.walk*2)!==Math.floor((b.walk-step/3.2)*2))sound.play('soles',.43,.58)
 }
 function lift(p,dt){
  const t=b.t,l=ease(t,2.14,3.27),u=ease(t,3.86,4.35)
  if(t<2.08)return
  if(held.status==='parked'){
   Object.assign(held,{status:'held',ox:held.x,oz:held.z})
  }
  if(t<3.71)b.yaw+=clamp(wrap(angle(b,p)-b.yaw),-dt*1.96,dt*1.96)
  const side=-1.12-.71*l+1.63*u,forward=.31-.58*l+2.09*u,k=ease(t,2.08,2.68)
  held.x=mix(held.ox,b.x+cos(b.yaw)*forward+sin(b.yaw)*side,k)
  held.z=mix(held.oz,b.z+sin(b.yaw)*forward-cos(b.yaw)*side,k)
  held.y=l*1.61+.48*sin(PI*u)-.25*u
  held.a=k*(b.yaw+PI/2);held.roll=-l*.53+u*.88
  if(t>=4.35){
   const d=clamp(range(p,b),2,19)
   flight={o:held,from:{...held},x:clamp(b.x+cos(b.yaw)*d,63.6,85),z:clamp(b.z+sin(b.yaw)*d,57.9,76.5),time:0,duration:.55+d*.046}
   held.status='air';held=null;sound.play('growl',.61,.8)
  }
 }
 function fly(dt,p){
  const f=flight,o=f.o,k=min(1,(f.time+=dt)/f.duration)
  o.x=mix(f.from.x,f.x,k);o.z=mix(f.from.z,f.z,k)
  o.y=mix(f.from.y,.415,k)+1.45*sin(k*PI)
  o.roll=mix(f.from.roll,PI*2.5,k)
  if(b.hp&&!f.hit&&range(o,p)<1.25&&o.y<1.9){api.hurt(26);f.hit=true}
  if(k===1){o.status='wreck';flight=null;sound.play('impact',.63,1.27);shake=.022}
 }
 function update(dt){
  const p=player(),d=range(p,b)
  clock+=dt;b.t+=dt;b.flinch=max(0,b.flinch-dt);b.moving=false
  if(flight)fly(dt,p)
  if(!b.hp){
   if(!b.struck&&b.t>=4.49){b.struck=true;shake=.035;sound.play('impact',.71,.75)}
   if(!b.exhaled&&b.t>=2.27){b.exhaled=true;sound.play('breath',.65,.43);sound.play('growl',.28,.48)}
  }else{
   collectLift(p)
   const id=b.id
   if(id===8)b.t+=dt*.92
   if(b.struck&&[1,2,3,7].includes(id))b.t+=dt*(.29+.09*b.stage)
   const t=b.t
   if(id===9&&t>b.wait){
    if(plan&&d<3.5){plan=null;b.throwAt=clock+4}
    if(!plan&&!b.psychicDue&&clock>=b.throwAt&&d>4.8&&carts.some(o=>o.status==='parked')){
     const o=carts.filter(c=>c.status==='parked').sort((a,c)=>range(a,b)-range(c,b))[0]
     const a=angle(o,p)
     plan={o,x:o.x-1.12*sin(-a)-.31*cos(a),z:o.z-1.12*cos(a)-.31*sin(a),yaw:a}
    }
    if(plan){
     advance(plan,dt,.04)
     if(range(b,plan)<.14){held=plan.o;b.yaw=plan.yaw;plan=null;change(4,1.55);b.throwAt=clock+18}
    }else if(d>2.58)advance(p,dt,2.21)
    else{
     b.yaw=angle(b,p)
     const order=[[1,2,1,3],[2,1,2,3],[2,1,2,3,2]][b.stage-1]
     change(b.psychicDue?2:order[turn++%order.length]);if(b.psychicDue)turn=1;b.psychicDue=false
     if(b.id===2)voice=sound.play('strain',.52,.78)
    }
   }else if(id!==9){
    const contact=({1:1.23,2:2.53,7:3.21,3:2.17})[id]
    if(id===4&&held)lift(p,dt)
    if(contact&&!b.struck){
     if(id!==3&&t<contact-.39&&d>2.45){
      const step=Math.min(d-2.45,dt*(id===1?2.2:2.85))
      b.x=clamp(b.x+step*cos(b.yaw),63.6,84.9);b.z=clamp(b.z+step*sin(b.yaw),57.9,76.45)
     }
     if(t<contact-.48)b.yaw+=clamp(wrap(angle(b,p)-b.yaw),-dt*1.81,dt*1.81)
     if(t>=contact){
      b.struck=true
      const slam=id===3
      if(slam){sound.play('impact',.92,.87);shake=.05}
      else sound.play('growl',.61,id===1?.91:.76)
      if(slam?d<4.7:d<(id===1?3.13:3.67)&&abs(wrap(angle(b,p)-b.yaw))<1.25){
       api.hurt(slam?d<2.8?30:17:id===1?18:id===7?20:33);shake=.035
      }
     }
    }
    if(t>=({1:2.6,2:4.3,3:4.5,4:6.4,7:4.95,8:3.75})[id]){change(9);b.wait=.32-.065*b.stage}
   }
   bar()
  }
  shake*=Math.exp(-dt*8);const sh=shake*sin(clock*57)
  pitch+=sh-prev;prev=sh
 }
 function near(){
  if(!b.landed||b.done)return false
  const p=player()
  return b.card?p.x<64.6&&abs(p.z-66.5)<2.95:range(p,card)<2.1
 }
 function use(){
  if(!near())return false
  sound.play('latch',.46)
  if(!b.card)b.card=true
  else b.done=true
  return true
 }
 function landing(){
  hint(b.done?'B2 COMPLETE  ·  B3 ACCESS GRANTED':!b.card?near()?'Interact  ·  Take scientist’s keycard':'Recover the scientist’s keycard':near()?'Interact  ·  Unlock B3':'Use keycard at the lift doors')
 }
 return {start,b,draw,update,collect,officersDraw,officers,blocked,aim,hit,near,use,landing,card,get carts(){return carts},get items(){return items}}
}
