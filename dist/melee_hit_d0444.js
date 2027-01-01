// D04.4.4: one damage resolution per punch, evaluated at the strike frame.
const MeleeHit=(()=>{
 const DAMAGE=10;
 function resolve(event,selection){
  if(!event||event.resolved)return null;
  event.resolved=true;
  const t=selection?.target;
  if(!t||!t.hostile||t.alive===false||!Number.isFinite(t.health)||t.health<=0)return {hit:false,aim:'miss',damage:0};
  const before=t.health;t.health=Math.max(0,before-DAMAGE);t.alive=t.health>0;
  return {hit:true,target:t,aim:selection.kind,damage:before-t.health,health:t.health,defeated:!t.alive};
 }
 return {resolve,DAMAGE};
})();