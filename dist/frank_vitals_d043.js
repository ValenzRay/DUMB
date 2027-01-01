// D04.3 — reusable player vitals; independent of enemies, movement and rendering.
const FrankVitals=(()=>{
 const clamp=n=>Math.max(0,Math.min(100,n));
 function amount(n){if(!Number.isFinite(n)||n<0)throw new TypeError('Expected a finite nonnegative amount');return Math.round(n)}
 function hit(p,n,{kind='physical',nonlethal=false}={}){
  n=amount(n);if(!['physical','psychic'].includes(kind))throw new TypeError('Unknown damage kind');
  const before={health:p.health,armor:p.armor};if(!n||!p.health)return {...before,healthLost:0,armorLost:0,kind};
  const absorbed=kind==='psychic'?0:Math.min(p.armor,Math.floor(n*.60));
  p.armor=clamp(p.armor-absorbed);p.health=Math.max(nonlethal?1:0,clamp(p.health-(n-absorbed)));
  return {health:p.health,armor:p.armor,healthLost:before.health-p.health,armorLost:before.armor-p.armor,kind};
 }
 function heal(p,n){n=amount(n);if(p.health>0)p.health=clamp(p.health+n);return p.health}
 function armor(p,n){n=amount(n);if(p.health>0)p.armor=clamp(p.armor+n);return p.armor}
 function reset(p){p.health=100;p.armor=0}
 function stage(h){return h<=0?4:h<=40?3:h<=65?2:h<=85?1:0}
 return {hit,heal,armor,reset,stage};
})();