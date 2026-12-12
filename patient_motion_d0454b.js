// D04.5.4B — silent blocking preview. Uses approved asymmetric bind mesh and rig.
// Animation-only cues; no game damage, swelling, audio, or elevator trigger logic.
const PatientMotion=(()=>{
 const R=PatientRig,B=R.bones,ID=R.ids,pi=Math.PI,cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),smooth=t=>{t=cl(t);return t*t*(3-2*t)},add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>mul(a,1/(Math.hypot(...a)||1)),I=[1,0,0,0,1,0,0,0,1];
 const mv=(m,v)=>[dot(m.slice(0,3),v),dot(m.slice(3,6),v),dot(m.slice(6,9),v)],tr=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]];
 function mm(a,b){return a.reduce((o,_,i)=>{o.push(dot(a.slice(Math.floor(i/3)*3,Math.floor(i/3)*3+3),[b[i%3],b[i%3+3],b[i%3+6]]));return o},[]);}
 function axisRot(a,t){const [x,y,z]=norm(a),c=Math.cos(t),s=Math.sin(t),v=1-c;return [c+x*x*v,x*y*v-z*s,x*z*v+y*s,y*x*v+z*s,c+y*y*v,y*z*v-x*s,z*x*v-y*s,z*y*v+x*s,c+z*z*v];}
 function align(a,b){a=norm(a);b=norm(b);const c=cl(dot(a,b),-1,1),k=cross(a,b);if(Math.hypot(...k)<1e-7)return c>0?I:axisRot(cross(a,Math.abs(a[0])<.8?[1,0,0]:[0,0,1]),pi);return axisRot(k,Math.acos(c));}
 function euler(m){const y=Math.asin(cl(-m[6],-1,1));return Math.abs(Math.cos(y))>1e-5?[Math.atan2(m[7],m[8]),y,Math.atan2(m[3],m[0])]:[0,y,Math.atan2(-m[1],m[4])];}
 function blend(a,b,f){const out={};for(const k of new Set([...Object.keys(a),...Object.keys(b)])){const p=a[k]||[0,0,0],q=b[k]||[0,0,0];out[k]=p.map((v,i)=>v+(q[i]-v)*f);}return out;}
 // World-space two-link IK, with independent wrist orientation. No bone scaling.
 function solveArm(pose,n,desiredWrist,desiredPalmR,pole){
  const sh=ID[n+'_shoulder'],el=ID[n+'_elbow'],wr=ID[n+'_wrist'],T=R.transforms(pose),A=T[sh].p,par=T[B[sh].parent].R;
  const upper=sub(B[el].p,B[sh].p),lower=sub(B[wr].p,B[el].p),l1=Math.hypot(...upper),l2=Math.hypot(...lower);
  const dir=norm(sub(desiredWrist,A)),d=cl(Math.hypot(...sub(desiredWrist,A)),Math.abs(l1-l2)+.002,l1+l2-.002),W=add(A,mul(dir,d));
  let side=sub(pole,A);side=norm(sub(side,mul(dir,dot(side,dir))));if(Math.hypot(...side)<.01)side=norm(cross(dir,[0,0,1]));
  const along=(l1*l1-l2*l2+d*d)/(2*d),height=Math.sqrt(Math.max(0,l1*l1-along*along)),E=add(add(A,mul(dir,along)),mul(side,height));
  const shoulderWorld=mm(align(mv(par,upper),sub(E,A)),par);
  const elbowWorld=mm(align(mv(shoulderWorld,lower),sub(W,E)),shoulderWorld);
  pose[n+'_shoulder']=euler(mm(tr(par),shoulderWorld));pose[n+'_elbow']=euler(mm(tr(shoulderWorld),elbowWorld));pose[n+'_wrist']=euler(mm(tr(elbowWorld),desiredPalmR));
 }
 function clutch(base,strength=1){
  const p={...base},T=R.transforms(p),head=T[ID.head],chest=T[ID.chest];
  for(const n of ['human','mutant']){
   const m=n==='mutant',s=m?1:-1,restPalm=m?[.350,.742,.083]:[-.278,.895,.083],offset=sub(restPalm,B[ID[n+'_wrist']].p);
   // Palm centers on the side of the upper skull; fingers point toward crown.
   const palm=add(head.p,mv(head.R,[s*(m?.125:.113),.168,.033]));
   const up=mv(head.R,[-s*.24,.96,-.08]),restDir=norm(offset),worldR=align(restDir,up);
   const wrist=sub(palm,mv(worldR,offset));
   const pole=add(chest.p,mv(chest.R,[s*(m?.59:.40),-.04,.26]));
   solveArm(p,n,wrist,worldR,pole);
  }
  return blend(base,p,cl(strength));
 }
 function pain(t){const a=Math.sin(t*2.7),b=Math.sin(t*5.3+.9),twitch=Math.pow(Math.max(0,Math.sin(t*3.71+1.1)),18)*Math.sin(t*38);return {spine:[.14+.025*a,0,-.035],chest:[.11+.04*b,.045*a,.035*b],neck:[.10+.035*a,-.025*b,.045*twitch],head:[.12+.055*b,.05*a,.075*twitch+.035*b],human_shoulder:[-.10,0,-.035],mutant_shoulder:[-.15+.025*b,0,.055],mutant_elbow:[-.13-.03*b,0,0],mutant_wrist:[.04*twitch,0,.055*b]};}
 function walk(t){const p=pain(t),phase=t*2*pi/1.48,s=Math.sin(phase),q=Math.sin(phase+pi),h=Math.max(0,s),m=Math.max(0,q);
  p.human_hip=[.30*s,0,-.025];p.human_knee=[.10+.43*h,0,0];p.human_ankle=[-.09-.22*h,0,0];
  p.mutant_hip=[.20*q,0,.035];p.mutant_knee=[.08+.23*m,0,0];p.mutant_ankle=[-.055-.12*m,0,0];
  p.pelvis=[0,.045*Math.cos(phase),.035*Math.sin(phase)];p.human_shoulder=[-.15*s-.08,0,-.045];p.mutant_shoulder=[-.12*q-.09,0,.055];
  p.translation=[.021*Math.sin(phase),-.018+.014*Math.abs(Math.sin(phase)),0];return p;
 }
 // Irregular bouts of pain, not a rhythmic dance. Bend before solving hand placement.
 const bouts=[[3.55,.85,.9],[4.67,.42,.60],[6.10,.48,.55],[7.46,.48,.70],[10.62,.7,.88],[12.45,.50,.65],[16.0,1.05,.95],[18.20,.55,.80],[19.47,.50,.75],[22.56,.95,1]];
 function agony(t,base,charge=0){
  let a=0;for(const [center,width,amp] of bouts){const x=Math.abs(t-center)/width;if(x<1)a=Math.max(a,amp*(.5+.5*Math.cos(pi*x)));}
  a=Math.max(a,cl(charge));const p={...base},jerk=a*(.58*Math.sin(t*17.3)+.27*Math.sin(t*31.7+1.4)),twist=a*(.65*Math.sin(t*10.2)+.35*Math.sin(t*23.9));
  const plus=(k,v)=>p[k]=add(p[k]||[0,0,0],v);
  plus('spine',[.39*a,.085*twist,.075*jerk]);plus('chest',[.24*a,.12*twist,-.085*jerk]);plus('neck',[.05*a,-.10*twist,.12*jerk]);plus('head',[.085*jerk,.13*twist,-.17*jerk]);
  plus('human_knee',[.12*a,0,0]);plus('mutant_knee',[.11*a,0,0]);plus('human_hip',[-.055*a,0,0]);plus('mutant_hip',[-.055*a,0,0]);plus('human_ankle',[-.06*a,0,0]);plus('mutant_ankle',[-.055*a,0,0]);plus('translation',[0,-.035*a,0]);
  return p;
 }
 function windup(t,u=1){const p=pain(t);p.spine=[.23,0,-.04];p.chest=[.15,0,.035];p.neck=[.10,0,-.03];p.head=[.12,0,.045];return clutch(agony(t,p,.25+.65*smooth(u)),1);}
 function release(t){const p=pain(t);p.spine=[-.09,0,0];p.chest=[-.22,0,0];p.neck=[-.12,0,0];p.head=[-.28,0,.03];p.human_shoulder=[-.40,0,-.20];p.human_elbow=[-.28,0,0];p.mutant_shoulder=[-.56,0,.18];p.mutant_elbow=[-.33,0,0];p.mutant_wrist=[-.18,0,.05];return p;}
 const beats=[{at:0,label:'ELEVATOR EXIT'},{at:2.6,label:'PAIN / MAKE IT STOP'},{at:5.1,label:'HEAD CLUTCH / ADVANCING'},{at:8.0,label:'CHARGE 1'},{at:9.0,label:'DISCHARGE 1'},{at:9.5,label:'RECOVERY / SHAMBLE'},{at:13.2,label:'CHARGE 2'},{at:14.2,label:'DISCHARGE 2'},{at:14.7,label:'RECOVERY / SHAMBLE'},{at:20.1,label:'CHARGE 3'},{at:21.1,label:'DISCHARGE 3'},{at:21.6,label:'AFTERMATH'}],duration=24;
 function sample(t){
  t=cl(t,0,duration);let p,label,travel;
  if(t<2.6){p=walk(t);label=beats[0].label;travel=t*.37;}
  else if(t<5.1){p=clutch(agony(t,blend(walk(t),pain(t),smooth((t-2.6)/.55))),smooth((t-2.75)/.85));label=beats[1].label;travel=.962;}
  else if(t<8){p=clutch(agony(t,walk(t)),1);label=beats[2].label;travel=.962+(t-5.1)*.24;}
  else {let charge=[8,13.2,20.1].find(a=>t>=a&&t<a+1.5);
    if(charge!==undefined){const u=t-charge,n=[8,13.2,20.1].indexOf(charge)+1;const w=windup(t,u),r=release(t);p=u<1?clutch(blend(agony(t,walk(t)),agony(t,pain(t),.25+.65*smooth(u)),smooth(u/.55)),1):blend(w,r,smooth((u-1)/.17));label=(u<1?'CHARGE ':'DISCHARGE ')+n;}
    else{const a=t<13.2?9.5:t<20.1?14.7:21.6;p=blend(release(t),clutch(agony(t,walk(t)),1),smooth((t-a)/.65));label=t>=21.6?'AFTERMATH':'RECOVERY / SHAMBLE';}
    travel=1.658+Math.max(0,Math.min(t,13.2)-9.5)*.17+Math.max(0,Math.min(t,20.1)-14.7)*.13;
  }
  return {pose:p,label,travel,t};
 }
 return {duration,beats,sample,walk,pain,clutch,solveArm};
})();