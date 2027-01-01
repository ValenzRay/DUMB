// D04.4.2: deterministic first-person strike pose; timing is shared with future hit/audio events.
const FrankPunch=(()=>{
 const duration=550, impact=155, windup=75, hold=185, recover=465;
 const mix=(a,b,t)=>a+(b-a)*t;
 const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
 function pose(ms){
  if(ms<0||ms>=duration)return {active:false,x:0,y:0,scale:1,offX:0,offY:0,extension:0,phase:'idle'};
  let p,phase;
  if(ms<windup){p=-.16*smooth(ms/windup);phase='windup'}
  else if(ms<impact){p=mix(-.16,1,smooth((ms-windup)/(impact-windup)));phase='strike'}
  else if(ms<hold){p=1;phase='impact'}
  else if(ms<recover){p=1-smooth((ms-hold)/(recover-hold));phase='recovery'}
  else{p=0;phase='settle'}
  return {active:true,x:p*.18,y:p*.29,scale:1-p*.12,offX:p*.025,offY:p*.045,extension:Math.max(0,p),phase};
 }
 return {duration,impact,pose};
})();