// D04.4.1 — shared action routing and bounded close-range aim assistance.
const CombatInput=(()=>{
 const REACH=.9,COOLDOWN=550,ASSIST=Math.PI/18; // meters, milliseconds, 10 degrees
 function selectTarget(origin,aim,targets,visible=()=>true){
  const len=Math.hypot(...aim);if(!len)return null;
  const dir=aim.map(v=>v/len);let direct=null,assist=null;
  for(const t of targets){
   if(!t||!t.hostile||t.alive===false||!Array.isArray(t.center)||!Number.isFinite(t.radius)||t.radius<=0)continue;
   const delta=t.center.map((v,i)=>v-origin[i]),d=Math.hypot(...delta);
   if(!Number.isFinite(d)||d<1e-6||d-t.radius>REACH||!visible(t))continue;
   const along=delta.reduce((a,v,i)=>a+v*dir[i],0);if(along<=0)continue;
   const off=Math.sqrt(Math.max(0,d*d-along*along)),angle=Math.acos(Math.max(-1,Math.min(1,along/d)));
   if(off<=t.radius){const entry=along-Math.sqrt(Math.max(0,t.radius*t.radius-off*off));if(entry<=REACH&&(!direct||entry<direct.score))direct={target:t,kind:'direct',score:entry};}
   else if(angle<=ASSIST+Math.asin(Math.min(1,t.radius/d))&&(!assist||angle<assist.score))assist={target:t,kind:'assist',score:angle};
  }
  return direct||assist;
 }
 function route(hostile,interaction,assistedInteraction){
  if(hostile?.kind==='direct')return {kind:'attack',target:hostile.target,aim:'direct'};
  if(interaction)return {kind:'interact',target:interaction};
  if(hostile?.kind==='assist')return {kind:'attack',target:hostile.target,aim:'assist'};
  if(assistedInteraction)return {kind:'interact',target:assistedInteraction};
  return {kind:'attack',target:null,aim:'miss'};
 }
 function create(){
  let until=-Infinity,guardUntil=-Infinity,count=0,side='left';
  return {start(now,weapon,selection){if(now<until)return null;side=side==='left'?'right':'left';count++;until=now+COOLDOWN;guardUntil=until+650;return {now,until,weapon,side,count,target:selection.target,aim:selection.aim}},busy(now){return now<until},guard(now){return now<guardUntil},cancel(){until=guardUntil=-Infinity},get count(){return count}};
 }
 return {REACH,COOLDOWN,ASSIST,selectTarget,route,create};
})();