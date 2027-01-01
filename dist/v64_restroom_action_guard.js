/* D.U.M.B. V6.4 contingency. Keep V6.3C character art and controls intact. */
(()=>{
"use strict";
// B1-190 room footprint (tiles 1..3, 13..15), plus its entrance at (4,14).
// The mirror-pixel guard covers any visible sliver from outside the doorway.
function punchRestricted(){
 if(currentLevel!==1||playerStatus.weapon!=='UNARMED')return false;
 const {x,y}=player;
 return (x>=1&&x<4&&y>=13&&y<16)||(x>=4&&x<5&&y>=14&&y<15)||mirrorPixels>0;
}
const priorRequest=requestAction;
requestAction=function(now=performance.now()){
 if(!punchRestricted())return priorRequest(now);
 if(!canAct()||combatControl.busy(now))return false;
 const selection=resolveAction();
 // Do not block door, pickup, dialogue or other native interaction routes.
 if(selection.kind==='interact'){
  combatControl.cancel();
  return requestInteraction(W/2,H/2,now,selection.target);
 }
 return false;
};
const priorUpdate=updateCombat;
let dimmed=false;
updateCombat=function(now){
 if(punchRestricted()&&punchEvent){
  combatControl.cancel();clearPunch();
  if(handPoseIndex===1)setHandPose(0);
 }
 priorUpdate(now);
 const blocked=punchRestricted()&&canAct()&&actionPreview?.kind!=='interact';
 if(blocked){
  useButton.setAttribute('data-v64-punch-blocked','true');
  useButton.setAttribute('aria-disabled','true');
  useButton.title='Punch unavailable in restroom';
  useButton.setAttribute('aria-label','Punch unavailable in restroom');
 }else if(dimmed){
  useButton.removeAttribute('data-v64-punch-blocked');
  useButton.removeAttribute('aria-disabled');
  const mode=displayedAction;
  useButton.title=mode==='interact'?'Interact':mode==='armed'?'Fire':'Punch';
  useButton.setAttribute('aria-label',mode==='interact'?'Interact with targeted object':mode==='armed'?'Fire equipped weapon':'Attack with fists');
 }
 dimmed=blocked;
};
const style=document.createElement('style');
style.textContent='#useButton[data-v64-punch-blocked="true"]{opacity:.35!important;filter:grayscale(1)!important}';
document.head.append(style);
for(const n of document.querySelectorAll('div'))if(n.textContent==='V6.3C • HUD MOVEMENT INSPECTION')n.textContent='V6.4 • RESTROOM ACTION GUARD';
})();
