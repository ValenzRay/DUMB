// D04.7D: split the original rear meridian into two cloth edges, from hem to upper back.
// Duplicate seam vertices coincide when closed; triangles never bridge the opened seam.
{
 const g=AccelerationPatient.groups.find(g=>g.name==='gown_body'),old=g.positions.slice(),p=[],idx=[],rows=8,N=24;
 for(let j=0;j<rows;j++)for(let k=0;k<=N;k++){let i=(j*N+(k+12)%N)*3;p.push(...old.slice(i,i+3));}
 for(let j=0;j<rows-1;j++)for(let k=0;k<N;k++){const a=j*25+k,b=a+1,c=a+25,d=c+1;idx.push(a,b,c,b,d,c);}
 for(const j of [0,rows-1]){const center=p.length/3;p.push(...old.slice((192+(j?1:0))*3,(193+(j?1:0))*3));for(let k=0;k<N;k++)idx.push(center,j*25+k,j*25+k+1);}
 g.positions=p;g.indices=idx;
}
// D04.7C: additional covered anatomy, exposed only by the settled rear gown opening.
for(const side of [-1,1]){
 const p=[],indices=[],n=16,m=10;for(let j=0;j<=m;j++){const a=-Math.PI/2+Math.PI*j/m;for(let k=0;k<n;k++){const b=k*Math.PI*2/n;p.push(side*.066+.077*Math.cos(a)*Math.sin(b),.893+.112*Math.sin(a),-.057+.085*Math.cos(a)*Math.cos(b));}}
 for(let j=0;j<m;j++)for(let k=0;k<n;k++){let a=j*n+k,b=j*n+(k+1)%n;indices.push(a,b,a+n,b,b+n,a+n);}
 AccelerationPatient.groups.push({name:side<0?'rear_hip_left':'rear_hip_right',material:'skin',positions:p,indices});
}
// D04.5.3 — independent asymmetric patient skeleton and linear blend skinning.
// Bind mesh remains unchanged. All pivots are measured in the production mesh coordinate system.
const PatientRig=(()=>{
 const bones=[],ids={},I=[1,0,0,0,1,0,0,0,1],add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,n)=>a.map(v=>v*n),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>mul(a,1/(Math.hypot(...a)||1));
 const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
 function bone(name,parent,p){ids[name]=bones.length;bones.push({name,parent:parent===null?-1:ids[parent],p});}
 bone('root',null,[0,0,0]);bone('pelvis','root',[0,.96,.005]);bone('spine','pelvis',[0,1.16,.012]);bone('chest','spine',[0,1.37,.024]);bone('neck','chest',[0,1.52,.047]);bone('head','neck',[0,1.60,.066]);
 for(const s of [-1,1]){
  const n=s===1?'mutant':'human',m=s===1;
  bone(n+'_clavicle','chest',[s*.075,1.46,.026]);bone(n+'_shoulder',n+'_clavicle',[s*.195,1.415,.022]);bone(n+'_elbow',n+'_shoulder',m?[.288,1.073,.046]:[-.264,1.148,.046]);bone(n+'_wrist',n+'_elbow',m?[.345,.796,.067]:[-.279,.937,.075]);
  bone(n+'_hip','pelvis',[s*.086,.96,.01]);bone(n+'_knee',n+'_hip',[s*.086,.49,.030]);bone(n+'_ankle',n+'_knee',[s*.086,.075,.008]);bone(n+'_toes',n+'_ankle',[s*.086,.035,.13]);
 }
 const digits=[[[.315,.750,.096],[.290,.700,.114]],[[.343,.700,.092],[.338,.632,.105]],[[.383,.702,.087],[.401,.632,.110]]];
 digits.forEach((d,i)=>{bone('mutant_digit_'+i,'mutant_wrist',d[0]);bone('mutant_tip_'+i,'mutant_digit_'+i,d[1]);});
 bone('human_thumb','human_wrist',[-.245,.900,.10]);bone('human_thumb_tip','human_thumb',[-.228,.865,.118]);
 for(let i=0;i<4;i++){const x=-.257-i*.014,y=.852-Math.sin(i/3*Math.PI)*.008,len=.063-i*.005;bone('human_finger_'+i,'human_wrist',[x,y,.09]);bone('human_tip_'+i,'human_finger_'+i,[x-.004,y-len*.64,.105]);}
 const rigid=n=>[[ids[n],1]];
 function blendAt(y,rows){if(y<=rows[0][0])return rigid(rows[0][1]);for(let i=1;i<rows.length;i++)if(y<=rows[i][0]){let a=rows[i-1],b=rows[i],t=smooth((y-a[0])/(b[0]-a[0]));return [[ids[a[1]],1-t],[ids[b[1]],t]].filter(x=>x[1]>1e-8);}return rigid(rows[rows.length-1][1]);}
 function weights(g,p){
  const [x,y,z]=p,n=g.startsWith('mutant_')?'mutant':'human',m=n==='mutant';
  if(g==='head'||g==='eyes'||g.startsWith('hair_'))return rigid('head');if(g.startsWith('rear_hip_'))return rigid('pelvis');
  if(g==='neck')return blendAt(y,[[1.48,'chest'],[1.53,'neck'],[1.585,'neck'],[1.625,'head']]);
  if(g==='gown_body')return blendAt(y,[[.65,'pelvis'],[.99,'pelvis'],[1.16,'spine'],[1.32,'chest'],[1.535,'chest']]);
  if(g.endsWith('_sleeve')){const t=smooth((Math.abs(x)-.13)/.09);return [[ids.chest,1-t],[ids[n+'_shoulder'],t]].filter(x=>x[1]>1e-8);}
  if(g.endsWith('_arm')){const e=m?1.073:1.148,w=m?.796:.937;return blendAt(y,[[w-.025,n+'_wrist'],[w+.05,n+'_elbow'],[e-.065,n+'_elbow'],[e+.065,n+'_shoulder'],[1.42,n+'_shoulder']]);}
  if(g.endsWith('_leg'))return blendAt(y,[[.07,n+'_ankle'],[.15,n+'_knee'],[.425,n+'_knee'],[.555,n+'_hip'],[.71,n+'_hip']]);
  if(g.endsWith('_foot'))return blendAt(z,[[.105,n+'_ankle'],[.16,n+'_toes']]);
  if(g.includes('_toe'))return rigid(n+'_toes');
  if(g.endsWith('_palm')||g==='id_wristband'||g==='id_label')return rigid(n+'_wrist');
  if(g.startsWith('mutant_nail_'))return rigid('mutant_tip_'+g.split('_').pop());
  if(g.startsWith('mutant_digit_')||g.startsWith('human_finger_')||g==='human_thumb'){
   const child=g==='human_thumb'?'human_thumb_tip':n+'_tip_'+g.split('_').pop(),pivot=bones[ids[child]].p,base=bones[ids[g]].p,d=norm(sub(pivot,base)),t=smooth((dot(sub(p,pivot),d)+.014)/.028);return [[ids[g],1-t],[ids[child],t]].filter(x=>x[1]>1e-8);
  }
  throw Error('Unbound group '+g);
 }
 const bound=AccelerationPatient.groups.map(g=>({g,weights:Array.from({length:g.positions.length/3},(_,i)=>weights(g.name,g.positions.slice(i*3,i*3+3)))}));
 const mv=(a,v)=>[a[0]*v[0]+a[1]*v[1]+a[2]*v[2],a[3]*v[0]+a[4]*v[1]+a[5]*v[2],a[6]*v[0]+a[7]*v[1]+a[8]*v[2]];
 function mm(a,b){let m=[];for(let r=0;r<3;r++)for(let c=0;c<3;c++)m.push(a[r*3]*b[c]+a[r*3+1]*b[c+3]+a[r*3+2]*b[c+6]);return m;}
 function rot([x,y,z]){let a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);return mm([e,-f,0,f,e,0,0,0,1],mm([c,0,d,0,1,0,-d,0,c],[1,0,0,0,a,-b,0,b,a]));}
 function transforms(pose={}){return bones.reduce((out,b)=>{let r=rot(pose[b.name]||[0,0,0]);if(b.parent<0)out.push({p:add(b.p,pose.translation||[0,0,0]),R:r});else{const a=out[b.parent];out.push({p:add(a.p,mv(a.R,sub(b.p,bones[b.parent].p))),R:mm(a.R,r)});}return out;},[]);}
 function deform(pose={},growth=0,eyeGrowth=0){const T=transforms(pose);return bound.map(({g,weights})=>{const positions=new Float32Array(g.positions.length);for(let i=0;i<weights.length;i++){let p=g.positions.slice(i*3,i*3+3);if(g.name==='gown_body'&&pose.gownOpening&&i<200){const o=pose.gownOpening[0]||0,k=i%25,j=Math.floor(i/25),edge=Math.min(k,24-k),side=k<12?-1:1;
 const taper=[1,1,.98,.83,.34,.04,0,0][j],w=(1-smooth(edge/8))*taper*o;
 // Draw both rear panels outward continuously, preserving the hem on each side.
 p[0]+=side*.144*w;p[2]+=.075*w;
}if(g.name==='head'||g.name==='eyes'||g.name.startsWith('hair_')){
 // One continuous bind-space deformation for eyelids, eye surfaces, sockets and skull.
 // Actual eye centroids measured from the approved mesh: +/- .04135,1.75966,.16829.
 const cx=Math.sign(p[0])*.04135,cy=1.75966,cz=.16829;
 const w=(1-smooth((Math.abs(p[0]-cx)-.024)/.028))*(1-smooth((Math.abs(p[1]-cy)-.025)/.032))*smooth((p[2]-.115)/.035);
 const e=eyeGrowth*w;
 p=[cx+(p[0]-cx)*(1+.36*e),cy+(p[1]-cy)*(1+.29*e),cz+(p[2]-cz)*(1+.06*e)];
 const f=smooth((p[1]-1.67)/.16);
 p=[p[0]*(1+.48*growth*f),p[1]+.125*growth*f,p[2]+(p[2]-.065)*.40*growth*f];
}for(const [j,w] of weights[i]){const t=T[j],q=add(t.p,mv(t.R,sub(p,bones[j].p)));for(let k=0;k<3;k++)positions[i*3+k]+=w*q[k];}}return {name:g.name,material:g.material,positions,indices:g.indices,bindPositions:g.positions};});}
 function triangles(pose={}){const out=[];for(const g of deform(pose)){for(let i=0;i<g.indices.length;i+=3){const ids=g.indices.slice(i,i+3),p=ids.map(j=>Array.from(g.positions.slice(j*3,j*3+3))),n=norm(cross(sub(p[1],p[0]),sub(p[2],p[0])));if(Math.hypot(...n)<.1)continue;const rest=ids.map(j=>g.bindPositions.slice(j*3,j*3+3)),mid=rest[0].map((v,k)=>(v+rest[1][k]+rest[2][k])/3);out.push({p,n,material:g.material,group:g.name,color:AccelerationPatient.color(g.material,mid)});}}return out;}
 // Test poses are deliberately isolated articulation exercises, not approved gameplay animation.
 function testPose(name,t=1){const f=clamp(t),r=(x=0,y=0,z=0)=>[x*f,y*f,z*f];if(name==='head')return {neck:r(.10,0,-.09),head:r(.20,.46,.27)};if(name==='arms')return {human_shoulder:r(-.42,0,-.13),human_elbow:r(-.70,0,0),mutant_shoulder:r(-.66,0,.15),mutant_elbow:r(-.85,0,0),mutant_wrist:r(.18,.13,0)};if(name==='grasp'){const p={};for(let i=0;i<3;i++){p['mutant_digit_'+i]=r(-.38,0,i===0?-.21:i===2?.12:0);p['mutant_tip_'+i]=r(-.56,0,0);}return p;}if(name==='legs')return {human_hip:r(-.32),human_knee:r(.64),human_ankle:r(-.32),mutant_hip:r(.19),mutant_knee:r(.22),mutant_ankle:r(-.30)};if(name==='torso')return {spine:r(.12,0,.11),chest:r(.15,.13,-.09),neck:r(-.10,0,.04),head:r(.06,-.15,-.07)};return {};}
 return {bones,ids,bound,transforms,deform,triangles,testPose};
})();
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
 let growth=0;function setGrowth(v){growth=v;}function clutch(base,strength=1){
  const p={...base},T=R.transforms(p),head=T[ID.head],chest=T[ID.chest];
  for(const n of ['human','mutant']){
   const m=n==='mutant',s=m?1:-1,restPalm=m?[.350,.742,.083]:[-.278,.895,.083],offset=sub(restPalm,B[ID[n+'_wrist']].p);
   // Palm centers on the side of the upper skull; fingers point toward crown.
   const palm=add(head.p,mv(head.R,[s*(m?.125:.113)*(1+.36*growth),.168+.065*growth,.033]));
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
 return {duration,beats,sample,walk,pain,clutch,solveArm,setGrowth};
})();
// D04.5.5 v2 — B1 environmental integration, actual rigged mesh in scene depth buffer.
// QA actor only: no psychic damage, AI, encounter gate, or player hit response yet.
// D04.8 v3: conservative scene-depth tiles. A tile can be rejected only when every
// world-depth sample is nearer than the nearest possible depth of the triangle.
// Conservative per-row span. Existing barycentric tests still decide exact pixels.
function patientRowSpan(a,b,c,Y,lo,hi,span){
 let min=Infinity,max=-Infinity;
 function edge(p,q){if(Y<Math.min(p[1],q[1])-1e-6||Y>Math.max(p[1],q[1])+1e-6)return;const dy=q[1]-p[1];if(Math.abs(dy)<1e-10){min=Math.min(min,p[0],q[0]);max=Math.max(max,p[0],q[0]);return;}const x=p[0]+(q[0]-p[0])*(Y-p[1])/dy;min=Math.min(min,x);max=Math.max(max,x);}
 edge(a,b);edge(b,c);edge(c,a);
 span[0]=Math.max(lo,Math.floor(min)-1);span[1]=Math.min(hi,Math.ceil(max)+1);
}
function patientDepthTiles(depth,W,H){const step=8,cols=Math.ceil(W/step),rows=Math.ceil(H/step),max=new Float32Array(cols*rows);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=Math.floor(y/step)*cols+Math.floor(x/step),d=depth[y*W+x];if(d>max[i])max[i]=d;}return {step,cols,max};}
const PatientScene=(()=>{
 const actor={x:17.5,y:20.48,angle:-Math.PI/2},near=.045,cl=(v,a,b)=>Math.max(a,Math.min(b,v));
 let mode='pain',epoch=null,revision=0,cacheKey='',cache=[],enc={active:false,visible:false,t:0,motionT:0,growth:0,eyes:0,glow:0,burst:0,walking:false};function setEncounter(v){const k=Math.floor((v.animT||0)*12);if(k!==Math.floor((enc.animT||0)*12)||enc.visible!==v.visible||enc.walking!==v.walking||enc.motionT!==v.motionT&&v.glow>0)revision++;enc=v;}
 // Recolor only exposed human skin, retaining mesh, shaded facial features and mutant materials.
 function palette(mat,mid){
  const rgb=AccelerationPatient.color(mat,mid).map(v=>v*255);
  if(mat!=='skin'&&mat!=='head')return rgb;
  const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  const t=cl((luminance-57)/67,0,1);
  return rgb.map((v,k)=>cl(v+[91,88,79][k]*t,0,255));
 }
 const base=AccelerationPatient.groups.map(g=>({name:g.name,faces:Array.from({length:g.indices.length/3},(_,i)=>{const ids=g.indices.slice(i*3,i*3+3),p=ids.map(j=>g.positions.slice(j*3,j*3+3)),mid=p[0].map((v,k)=>(v+p[1][k]+p[2][k])/3);return {ids,col:palette(g.material,mid),crown:g.name==='head'?cl((mid[1]-1.77)/.13,0,1):0,hemCap:g.name==='gown_body'&&ids.includes(200)}})}));
 function setMode(m,now){mode=m;epoch=now;cacheKey='';revision++}
 function time(now){if(epoch===null)epoch=now;return Math.max(0,(now-epoch)/1000)}
 function frameToken(now,player,level){return level===1&&Math.hypot(actor.x-player.x,actor.y-player.y)<7&&mode!=='neutral'?Math.floor(time(now)*12):0}
 function geometry(now){if(enc.fatalPose){const k='fatal:'+enc.fatalFrame+':'+enc.growth.toFixed(4)+':'+(enc.collapse||0).toFixed(3);if(k!==cacheKey){cache=PatientRig.deform(enc.fatalPose,enc.growth,enc.eyes);let floor=Infinity;for(const g of cache)if(enc.collapse>0?!(g.name==='head'||g.name==='eyes'||g.name.startsWith('hair_')||g.name.startsWith('rear_hip_')):(g.name.endsWith('_foot')||g.name.includes('_toe')))for(let i=1;i<g.positions.length;i+=3)floor=Math.min(floor,g.positions[i]);if(Number.isFinite(floor))for(const g of cache)for(let i=1;i<g.positions.length;i+=3)g.positions[i]-=floor;cacheKey=k;}return cache;}if(enc.active){const k='enc:'+Math.floor((enc.animT||0)*12)+':'+enc.walking+':'+Math.floor(enc.motionT*12);if(k!==cacheKey){const t=Math.floor((enc.animT||0)*12)/12,m=enc.motionT;PatientMotion.setGrowth(enc.growth);let p=m<2.6?PatientMotion.walk(t):PatientMotion.sample(m).pose;if(enc.walking&&m>=2.6){p=PatientMotion.clutch(PatientMotion.walk((enc.gait||0)*1.05),Math.min(1,Math.max(0,(t-2.6)/1.2)));const stumble=Math.pow(Math.max(0,Math.sin(t*2.1)),12);p.pelvis[2]+=.12*stumble*Math.sin(t*11);p.spine[0]+=.18*stumble;p.head[2]+=.10*stumble*Math.sin(t*17);}if(!enc.walking&&!enc.charging)p=m<2.6?PatientMotion.pain(t):PatientMotion.clutch(PatientMotion.pain(t),1);cache=PatientRig.deform(p,enc.growth,enc.eyes);cacheKey=k;}return cache;}const k=mode+':'+(mode==='neutral'?0:Math.floor(time(now)*12));if(k!==cacheKey){const t=mode==='neutral'?0:Math.floor(time(now)*12)/12;let pose={};if(mode==='pain')pose=PatientMotion.pain(t);if(mode==='agony'){const s=3.05+((t%3.4)/3.4)*1.8;pose=PatientMotion.sample(s).pose;}cache=PatientRig.deform(pose);cacheKey=k;}return cache}
 function clear(x,y,level){return level!==1||!enc.visible||enc.collapse>=.999||Math.hypot(x-actor.x,y-actor.y)>.30}
 function draw({W,H,pixels,depth,player,eye,unit,level,sampleLight,time:now=0}){
  if(level!==1||!enc.visible)return 0;const dx=actor.x-player.x,dy=actor.y-player.y,range=Math.hypot(dx,dy),fx=Math.cos(player.angle),fy=Math.sin(player.angle),cp=Math.cos(player.pitch),sp=Math.sin(player.pitch),f=dx*fx+dy*fy,rr=-dx*fy+dy*fx;if(range>7||f<-.45||Math.abs(rr)>Math.max(0,f)*1.15+.65)return 0;
  const co=Math.cos(actor.angle),si=Math.sin(actor.angle),focal=W/(2*.66),dist=Math.max(.70,1/(1+range*.035));
  const lights=[.08,.32,.60].map(z=>Array.from(sampleLight(actor.x,actor.y,z)));
  function lightAt(y){const z=y/unit,i=z<.32?0:1,t=cl((z-[.08,.32][i])/[.24,.28][i],0,1);return lights[i].map((v,k)=>v+(lights[i+1][k]-v)*t)}
  function vertex(x,y,z){const wx=dx+(-si*x+co*z)/unit,wy=dy+(co*x+si*z)/unit,dz=y/unit-eye,d=wx*fx+wy*fy;return [-wx*fy+wy*fx,-d*sp+dz*cp,d*cp+dz*sp]}
  function project(v){return [W*.5+focal*v[0]/v[2],H*.5-H*v[1]/v[2]]}
  function clip(poly){let out=[];for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length],ina=a[2]>=near,inb=b[2]>=near;if(ina)out.push(a);if(ina!==inb){let t=(near-a[2])/(b[2]-a[2]);out.push(a.map((v,j)=>v+(b[j]-v)*t));}}return out}
  let count=0;const tiles=enc.collapse>=.999?patientDepthTiles(depth,W,H):null,span=[0,0];
  function raster(a,b,c,rgb){const p=project(a),q=project(b),r=project(c),area=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);if(Math.abs(area)<.0001)return;const x0=Math.max(0,Math.floor(Math.min(p[0],q[0],r[0]))),x1=Math.min(W-1,Math.ceil(Math.max(p[0],q[0],r[0]))),y0=Math.max(0,Math.floor(Math.min(p[1],q[1],r[1]))),y1=Math.min(H-1,Math.ceil(Math.max(p[1],q[1],r[1])));if(x0>x1||y0>y1)return;
   const ia=1/a[2],ib=1/b[2],ic=1/c[2],nearest=Math.min(a[2],b[2],c[2]);for(let y=y0;y<=y1;y++){if(tiles)patientRowSpan(p,q,r,y+.5,x0,x1,span);else{span[0]=x0;span[1]=x1;}for(let x=span[0];x<=span[1];x++){if(tiles&&tiles.max[Math.floor(y/8)*tiles.cols+Math.floor(x/8)]<nearest-1e-5){x=Math.min(x1,(Math.floor(x/8)+1)*8-1);continue;}const X=x+.5,Y=y+.5,u=((q[0]-X)*(r[1]-Y)-(q[1]-Y)*(r[0]-X))/area,v=((r[0]-X)*(p[1]-Y)-(r[1]-Y)*(p[0]-X))/area,w=1-u-v;if(Math.min(u,v,w)<-1e-5)continue;const z=1/(u*ia+v*ib+w*ic),i=y*W+x;if(z>=depth[i])continue;depth[i]=z;for(let k=0;k<3;k++)pixels[i*4+k]=rgb[k];pixels[i*4+3]=255;count++;}}
  }
  const meshes=geometry(now);
  // Test the source against environment depth before the patient writes its own depth.
  let fxOrigin=null,fxOccluded=false;
  if(enc.glow>.035||enc.burst>0){const head=meshes.find(g=>g.name==='head');if(head){let n=0,c=[0,0,0];for(let i=0;i<head.positions.length;i+=3)if(head.bindPositions[i+1]>1.79){for(let k=0;k<3;k++)c[k]+=head.positions[i+k];n++;}if(n){fxOrigin=c.map(v=>v/n);const v=vertex(...fxOrigin);if(v[2]>near){const p=project(v),x=Math.floor(p[0]),y=Math.floor(p[1]);if(x>=0&&x<W&&y>=0&&y<H)fxOccluded=depth[y*W+x]<v[2]-.045;}}}}
  for(let gi=0;gi<meshes.length;gi++){const g=meshes[gi];if(enc.ruptured&&(g.name==='head'||g.name==='eyes'||g.name.startsWith('hair_')))continue;if(g.name.startsWith('rear_hip_')&&!(enc.gownOpen>.10))continue;const P=g.positions,points=Array.from({length:P.length/3},(_,i)=>vertex(P[i*3],P[i*3+1],P[i*3+2]));
   for(const face of base[gi].faces){if(face.hemCap&&enc.gownOpen>.02)continue;const [a,b,c]=face.ids,poly=[points[a],points[b],points[c]];if(Math.max(...poly.map(p=>p[2]))<near)continue;
    const u=[P[b*3]-P[a*3],P[b*3+1]-P[a*3+1],P[b*3+2]-P[a*3+2]],v=[P[c*3]-P[a*3],P[c*3+1]-P[a*3+1],P[c*3+2]-P[a*3+2]],n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);if(len<1e-10)continue;
    // Mesh contains two-sided sections; orient normals toward the camera for consistent shading.
    const nx=n[0]/len,ny=n[1]/len,nz=n[2]/len,viewX=(-si*(-dx)+co*(-dy))/Math.max(.001,range),viewZ=(co*(-dx)+si*(-dy))/Math.max(.001,range);
    const sign=nx*viewX+nz*viewZ>=0?1:-1,normal=Math.round(cl(.58+.42*Math.max(0,sign*(-.28*nx+.83*ny+.48*nz)),.55,1)*8)/8;
    const L=lightAt((P[a*3+1]+P[b*3+1]+P[c*3+1])/3),flicker=.78+.22*Math.sin(now*.031),glow=face.crown*enc.glow*flicker,rgb=face.col.map((v,k)=>cl(Math.round((v*L[k]*dist*normal*(1-.45*glow)+[183,54,245][k]*glow*.76)/3)*3,0,255));
    const clipped=poly.some(p=>p[2]<near)?clip(poly):poly;for(let j=1;j<clipped.length-1;j++)raster(clipped[0],clipped[j],clipped[j+1],rgb);
   }
  }
  // D04.6 v5: world-space branching electrical arcs. No planar halo or circular shockwave.
  if((enc.glow>.035||enc.burst>0)&&!fxOccluded){
   const c=fxOrigin;
   if(c){
    // Origin follows the actually deformed and posed crown, not the neutral rig.
    {
     const pulse=enc.burst>0?cl(1-enc.burst,0,1):0,charge=enc.burst>0?0:enc.glow,phase=Math.floor(now/62);
     let seed=(Math.imul(phase+17,747796405)+Math.floor(enc.growth*300)*7919)>>>0;
     const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
     const add=(a,b)=>a.map((v,k)=>v+b[k]),sub=(a,b)=>a.map((v,k)=>v-b[k]),scale=(a,q)=>a.map(v=>v*q),lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t),norm=a=>scale(a,1/(Math.hypot(...a)||1)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
     function pixel(x,y,z,power,core){
      if(x<0||y<0||x>=W||y>=H)return;const i=y*W+x;if(z>depth[i]+.018)return;
      const col=core?[244,193,255]:[165,32,244],alpha=cl(power*(core?.91:.45),0,1);
      for(let k=0;k<3;k++)pixels[i*4+k]=cl(Math.round(pixels[i*4+k]*(1-alpha)+col[k]*alpha),0,255);
     }
     function segment(A,B,power,width){
      let a=vertex(...A),b=vertex(...B);if(a[2]<near&&b[2]<near)return;
      if(a[2]<near)a=lerp(a,b,(near-a[2])/(b[2]-a[2]));
      if(b[2]<near)b=lerp(b,a,(near-b[2])/(a[2]-b[2]));
      const p=project(a),q=project(b),dx=q[0]-p[0],dy=q[1]-p[1],steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))));
      // Bound work even when arcs pass very close to the camera.
      const lo=Math.max(0,Math.ceil(steps*Math.max(0,dx>0?(-3-p[0])/dx:dx<0?(W+3-p[0])/dx:0,dy>0?(-3-p[1])/dy:dy<0?(H+3-p[1])/dy:0)));
      const hi=Math.min(steps,Math.floor(steps*Math.min(1,dx>0?(W+3-p[0])/dx:dx<0?(-3-p[0])/dx:1,dy>0?(H+3-p[1])/dy:dy<0?(-3-p[1])/dy:1)));
      for(let j=lo;j<=hi;j++){const t=j/steps,x=Math.round(p[0]+dx*t),y=Math.round(p[1]+dy*t),z=1/((1-t)/a[2]+t/b[2]);
       if(width>0){pixel(x-1,y,z,power,false);pixel(x+1,y,z,power,false);pixel(x,y-1,z,power,false);pixel(x,y+1,z,power,false);}
       pixel(x,y,z,power,true);
      }
     }
     function bolt(from,to,parts,jitter,power,forks){
      const dir=norm(sub(to,from)),u=norm(cross(dir,Math.abs(dir[1])>.9?[1,0,0]:[0,1,0])),v=norm(cross(dir,u));let pts=[from];
      for(let i=1;i<parts;i++){const t=i/parts,env=Math.sin(Math.PI*t),a=(rand()*2-1)*jitter*env,b=(rand()*2-1)*jitter*env;pts.push(add(lerp(from,to,t),add(scale(u,a),scale(v,b))));}pts.push(to);
      for(let i=1;i<pts.length;i++){segment(pts[i-1],pts[i],power,1);
       if(forks&&i>1&&i<pts.length-1&&rand()<.50){const end=add(pts[i],add(scale(dir,.08+jitter*.9),add(scale(u,(rand()>.5?1:-1)*jitter*1.7),scale(v,(rand()-.5)*jitter*2))));const mid=add(lerp(pts[i],end,.45),scale(v,(rand()-.5)*jitter));segment(pts[i],mid,power*.73,1);segment(mid,end,power*.48,0);}
      }
     }
     const strength=cl(.65+.45*enc.growth,0,1),r=.12+.10*enc.growth;
     if(charge>0){
      // Broken, intermittent filaments jump outward from the skull, not a solid aura.
      const amount=2+Math.floor(charge*5);
      for(let i=0;i<amount;i++){const angle=rand()*Math.PI*2,y=(rand()-.28)*.65,dir=norm([Math.cos(angle),y,Math.sin(angle)]),from=add(c,scale(dir,r*.86)),to=add(c,scale(dir,r+.055+charge*.22+rand()*.08));bolt(from,to,4,.035+charge*.025,(.38+charge*.55)*strength,true);}
     }
     if(pulse>0){
      const power=cl(pulse*1.65,0,1),reach=.26+1.28*Math.sqrt(enc.burst),num=4+Math.round(enc.growth*4);
      for(let i=0;i<num;i++){const angle=(i+rand()*.65)*Math.PI*2/num,dir=norm([Math.cos(angle),(rand()-.45)*1.0,Math.sin(angle)]),from=add(c,scale(dir,r*.65)),to=add(c,scale(dir,reach*(.68+rand()*.44)));bolt(from,to,6,.105+enc.growth*.065,power*strength,true);}

     }
    }
   }
  }
  return count;
 }
 function launchOrigin(){const head=geometry(0).find(g=>g.name==='head');let c=[0,0,0],n=0;for(let i=0;i<head.positions.length;i+=3)if(head.bindPositions[i+1]>1.79){for(let k=0;k<3;k++)c[k]+=head.positions[i+k];n++;}c=c.map(v=>v/Math.max(1,n));const co=Math.cos(actor.angle),si=Math.sin(actor.angle);return [actor.x+(-si*c[0]+co*c[2])/2.8,actor.y+(co*c[0]+si*c[2])/2.8,c[1]/2.8];}
 function ruptureOrigin(){const meshes=geometry(0),head=meshes.find(g=>g.name==='head'),neck=meshes.find(g=>g.name==='neck'),co=Math.cos(actor.angle),si=Math.sin(actor.angle);function centroid(g,minY){let c=[0,0,0],n=0;for(let i=0;i<g.positions.length;i+=3)if(g.bindPositions[i+1]>=minY){for(let k=0;k<3;k++)c[k]+=g.positions[i+k];n++;}return c.map(v=>v/Math.max(1,n));}function world(c){return [actor.x+(-si*c[0]+co*c[2])/2.8,actor.y+(co*c[0]+si*c[2])/2.8,c[1]/2.8];}return {origin:world(centroid(head,1.69)),neck:world(centroid(neck,1.615))};}
 return {actor,draw,clear,frameToken,setMode,setEncounter,launchOrigin,ruptureOrigin,get revision(){return revision},get mode(){return mode}};
})();

// D04.6 — test encounter timeline, physical navigation, and three nonlethal pulses.


// D04.6 v6: one persistent homing psychic projectile, independent of patient rendering.
const PatientProjectile=(()=>{
 let shot=null,revision=0;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
 function reset(){shot=null;revision++;}
 function launch(origin,index,amount){if(shot)return false;shot={pos:origin.slice(),trail:[origin.slice()],age:0,index,amount};revision++;return true;}
 function tick(dt,player,hit){if(!shot)return;const s=shot,target=[player.x,player.y,.60],delta=target.map((v,k)=>v-s.pos[k]),d=Math.hypot(...delta);s.age+=dt;const speed=Math.min(6.2,2.1+s.age*9.0),travel=speed*dt;
  if(d<=travel+.105){shot=null;revision++;hit(s.amount,s.index,{x:target[0],y:target[1]});return;}
  s.pos=mix(s.pos,target,travel/d);s.trail.push(s.pos.slice());if(s.trail.length>12)s.trail.shift();revision++;
 }
 function draw({W,H,pixels,depth,player,eye,level,time=0}){
  if(!shot||level!==1)return 0;const s=shot,fx=Math.cos(player.angle),fy=Math.sin(player.angle),cp=Math.cos(player.pitch),sp=Math.sin(player.pitch),focal=W/(2*.66),near=.045;
  const view=p=>{const dx=p[0]-player.x,dy=p[1]-player.y,dz=p[2]-eye,d=dx*fx+dy*fy;return [-dx*fy+dy*fx,-d*sp+dz*cp,d*cp+dz*sp];};
  const project=p=>[W*.5+focal*p[0]/p[2],H*.5-H*p[1]/p[2]];
  let writes=0;
  function pixel(x,y,z,col,a){if(x<0||y<0||x>=W||y>=H)return;const i=y*W+x;if(z>depth[i]+.015)return;for(let k=0;k<3;k++)pixels[i*4+k]=clamp(Math.round(pixels[i*4+k]*(1-a)+col[k]*a),0,255);writes++;}
  function line(A,B,power){let a=view(A),b=view(B);if(a[2]<near&&b[2]<near)return;if(a[2]<near)a=mix(a,b,(near-a[2])/(b[2]-a[2]));if(b[2]<near)b=mix(b,a,(near-b[2])/(a[2]-b[2]));const p=project(a),q=project(b),dx=q[0]-p[0],dy=q[1]-p[1],n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))));const lo=Math.max(0,Math.ceil(n*Math.max(0,dx>0?(-3-p[0])/dx:dx<0?(W+3-p[0])/dx:0,dy>0?(-3-p[1])/dy:dy<0?(H+3-p[1])/dy:0))),hi=Math.min(n,Math.floor(n*Math.min(1,dx>0?(W+3-p[0])/dx:dx<0?(-3-p[0])/dx:1,dy>0?(H+3-p[1])/dy:dy<0?(-3-p[1])/dy:1)));for(let i=lo;i<=hi;i++){const t=i/n,x=Math.round(p[0]+dx*t),y=Math.round(p[1]+dy*t),z=1/((1-t)/a[2]+t/b[2]);pixel(x,y,z,[228,157,255],power);pixel(x-1,y,z,[162,25,248],power*.62);pixel(x+1,y,z,[162,25,248],power*.62);}}
  // Trail uses actual historical positions, with short irregular electrical branches.
  for(let i=1;i<s.trail.length;i++){const a=s.trail[i-1],b=s.trail[i],f=i/s.trail.length;line(a,b,.20+f*.70);if(i%2===0){const phase=time*.024+i*5.3;line(b,[b[0]+.045*Math.sin(phase),b[1]+.045*Math.cos(phase),b[2]+.055*Math.sin(phase*1.6)],f*.6);}}
  const v=view(s.pos);if(v[2]>=near){const p=project(v),r=clamp(focal*(.037+.009*s.index)/v[2],2,42),glow=r*1.9;for(let y=Math.max(0,Math.floor(p[1]-glow));y<Math.min(H,Math.ceil(p[1]+glow));y++)for(let x=Math.max(0,Math.floor(p[0]-glow));x<Math.min(W,Math.ceil(p[0]+glow));x++){const dx=x-p[0],dy=y-p[1],angle=Math.atan2(dy,dx),d=Math.hypot(dx,dy)/(r*(.92+.13*Math.sin(angle*5+time*.025)));if(d<1)pixel(x,y,v[2],[245,213,255],.88*(1-d*.4));else if(d<1.9)pixel(x,y,v[2],[166,25,244],.49*(1-(d-1)/.9));}
   for(let i=0;i<5;i++){const ang=i*1.256+time*.019,rad=.06+.025*s.index,off=[Math.cos(ang)*rad,Math.sin(ang)*rad,Math.sin(ang*2)*rad],mid=s.pos.map((v,k)=>v+off[k]*.47+(k===2?.018:0)),end=s.pos.map((v,k)=>v+off[k]);line(s.pos,mid,.85);line(mid,end,.66);}
  }return writes;
 }
 return {reset,launch,tick,draw,get active(){return !!shot},get revision(){return revision},get position(){return shot?.pos.slice()||null}};
})();

const PatientEncounter=(()=>{
 const a=PatientScene.actor,charges=[11.4,23.4,36.4],hits=[12.6,24.6,37.6],damage=[15,20,25],lines=['I can’t control it!','What did they do to me?!','Make it stop! Please!'],voiceOrder=[2,0,1],lineTimes=[9.9,22.35,34.9];
 const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
 let started=false,done=false,t=0,step=0,spoken=0,wait=0,lastGlow=0,exited=false,goal=null,route=[],age=0,seed=1,travel=0,animT=0,gait=0,held=false,lastSeek=false,thirdContact=false,fatalRecovery=0,fatalTime=0,post=0,fatalState='none',fatalFX=null;
 function reset(){thirdContact=false;fatalRecovery=fatalTime=post=0;fatalState='none';fatalFX=null;PatientProjectile.reset();started=done=false;t=step=spoken=wait=lastGlow=travel=animT=gait=age=0;exited=held=lastSeek=false;goal=null;route=[];seed=1;Object.assign(a,{x:17.5,y:20.48,angle:-Math.PI/2});PatientScene.setEncounter({active:false,visible:false,t:0,motionT:0,animT:0,growth:0,eyes:0,glow:0,burst:0,walking:false});}
 function start(open){if(started)return false;started=true;seed=(Date.now()>>>0)||1;PatientScene.setEncounter({active:true,visible:true,t:0,motionT:0,animT:0,growth:0,eyes:0,glow:0,burst:0,walking:false,charging:false});open();return true;}
 function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
 function plan(api,seek){
  const p=api.player,valid=(x,y)=>api.clear(x,y)&&Math.hypot(x-p.x,y-p.y)>=.31,grid=.25,ix=x=>Math.round(x/grid),pos=i=>i*grid,key=(x,y)=>x+','+y;
  const sx=ix(a.x),sy=ix(a.y),q=[[sx,sy]],seen=new Map([[key(sx,sy),null]]);let best=null,score=-Infinity;
  const segment=(x,y,X,Y)=>{const n=Math.max(1,Math.ceil(Math.hypot(X-x,Y-y)/.075));for(let i=1;i<=n;i++){const u=i/n;if(!valid(x+(X-x)*u,y+(Y-y)*u))return false;}return true;};
  for(let head=0;head<q.length&&head<4400;head++){
   const [x,y]=q[head],X=pos(x),Y=pos(y),d=Math.hypot(X-a.x,Y-a.y),pd=Math.hypot(X-p.x,Y-p.y);
   if(head>0){const scoreHere=seek? -Math.abs(pd-.65)*3-d*.06+(api.lineOfSight(X,Y,p.x,p.y)?4:0): (X>=17.18&&X<=19.8&&Y>=18.18&&Y<=19.8&&d>.65? d+.32*rand()-.06*pd:-Infinity);
    if(scoreHere>score){score=scoreHere;best=[x,y];}}
   if(!seek&&(d>3||head>240))continue;
   for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const nx=x+dx,ny=y+dy,k=key(nx,ny),XX=pos(nx),YY=pos(ny);if(seen.has(k)||XX<1.1||XX>19.9||YY<1.1||YY>19.9)continue;
    if(!segment(head===0?a.x:X,head===0?a.y:Y,XX,YY))continue;seen.set(k,[x,y]);q.push([nx,ny]);}
  }
  if(!best)return [];const path=[];let k=best;while(k&&seen.get(key(...k))!==null){path.push(k.map(pos));k=seen.get(key(...k));}path.reverse();
  // Skip intermediate grid points when the direct sweep is clear.
  for(let i=path.length-1;i>0;i--)if(segment(a.x,a.y,...path[i]))return path.slice(i);
  return path;
 }
 function move(dt,api,seek){
  const p=api.player,valid=(x,y)=>api.clear(x,y)&&Math.hypot(x-p.x,y-p.y)>=.31;
  if(!exited){route=[[17.5,19.32]];}
  else{age+=dt;if(seek!==lastSeek||!route.length||age>(seek?1.1:4.0)){route=plan(api,seek);age=0;lastSeek=seek;}}
  if(!route.length)return false;const [tx,ty]=route[0],dx=tx-a.x,dy=ty-a.y,d=Math.hypot(dx,dy);
  if(d<.012){route.shift();return false;}
  const speed=exited?([.52,.50,.46,.42][step])*(.82+.18*Math.sin(animT*4.2)**2+.20*Math.pow(Math.max(0,Math.sin(animT*2.1)),8)):.48;
  const angle=Math.atan2(dy,dx),wobble=exited?.12*Math.sin(animT*5.7):0;
  for(const off of [wobble,0,.45,-.45,.85,-.85,1.4,-1.4]){let q=angle+off,ds=Math.min(d,speed*dt),x=a.x+Math.cos(q)*ds,y=a.y+Math.sin(q)*ds;if(!valid(x,y))continue;a.x=x;a.y=y;travel+=ds;gait+=ds*2.8/.55;const delta=Math.atan2(Math.sin(q-a.angle),Math.cos(q-a.angle));a.angle+=clamp(delta,-dt*3.5,dt*3.5);return true;}
  if(exited){route=[];age=5;}return false;
 }
 function tick(dt,api){PatientProjectile.tick(dt,api.player,(amount,i,pos)=>{api.hit(amount,i,pos);if(i===2)thirdContact=true;});if(done)return;if(thirdContact&&t>=38.1){tickFatal(dt,api);return;}if(!started){wait+=dt;if(wait>=1.1)start(api.open);else return;}if(!api.isOpen())return;
  animT+=dt;if(!exited&&a.y<=19.37){exited=true;route=[];age=5;t=2.6;}
  const p=api.player,near=()=>Math.hypot(p.x-a.x,p.y-a.y)<=1.30&&api.lineOfSight(a.x,a.y,p.x,p.y);
  const before=t;held=false;
  if(exited){let next=t+dt;if(step<3&&next>=lineTimes[step]&&!near()){next=Math.min(next,spoken<=step?lineTimes[step]:hits[step]-.035);held=true;}t=next;}else t=Math.min(2.59,t+dt);
  let charging=charges.findIndex((c,i)=>t>=c&&t<hits[i]+.5);
  const seek=exited&&step<3&&(held||t>=lineTimes[step]-3&&!near());
  const walking=(!exited||held||charging<0&&t<38.1)&&move(dt,api,seek);
  if(charging>=0&&!walking){const q=Math.atan2(p.y-a.y,p.x-a.x),d=Math.atan2(Math.sin(q-a.angle),Math.cos(q-a.angle));a.angle+=clamp(d,-dt*2,dt*2);}
  if(exited&&!held&&spoken<3&&t>=lineTimes[spoken]){api.line(lines[spoken],voiceOrder[spoken]);spoken++;}
  let glow=0,burst=0,growth=step/3,eyes=Math.max(0,(step-1)/2);
  if(charging>=0&&t<hits[charging]){let u=smooth((t-charges[charging])/(hits[charging]-charges[charging]));growth=(charging+u)/3;eyes=Math.max(0,(charging+u-1)/2);glow=u*(.42+charging*.27);if(lastGlow===0)api.charge(charging);}
  if(step<3&&t>=hits[step]&&near()&&spoken>step&&!PatientProjectile.active){PatientProjectile.launch(PatientScene.launchOrigin(),step,damage[step]);api.release?.(step);step++;route=[];age=5;}
  else if(step<3&&t>=hits[step]){t=hits[step]-.035;held=true;}
  if(step&&t-hits[step-1]<.55){burst=Math.max(.001,(t-hits[step-1])/.55);glow=Math.max(glow,(1-burst)*(.65+step*.12));}
  lastGlow=charging>=0&&t<hits[charging]?Math.max(.001,glow):0;
  if(step===3&&t>=40.5)t=40.5;
  const anchors=[[0,0],[2.6,2.6],[5.1,5.1],[11.4,8],[12.6,9],[13.1,9.5],[23.4,13.2],[24.6,14.2],[25.1,14.7],[36.4,20.1],[37.6,21.1],[38.1,21.6],[40.5,24]];let motionT=24;for(let i=1;i<anchors.length;i++){if(t<=anchors[i][0]){const [A,B]=anchors[i-1],[C,D]=anchors[i];motionT=B+(D-B)*(t-A)/(C-A);break;}}
  PatientScene.setEncounter({active:true,visible:true,t,motionT,animT,gait,growth:Math.max(growth,step/3),eyes:Math.max(eyes,Math.max(0,(step-1)/2)),glow,burst,walking,charging:charging>=0&&!walking});
 }
 // Fatal phase follows the third confirmed impact; real player position and viewport determine eligibility.
 function tickFatal(dt,api){
  animT+=dt;fatalRecovery+=dt;t=40.5;held=false;
  const p=api.player,view=()=>PatientFatalBlocking.eligible(p,a,api.lineOfSight,api.eye??.6)&&(api.witness?.(a)??true);
  const floorOK=api.floorOK||api.clear;
  function safeFacing(){
   const toward=Math.atan2(p.y-a.y,p.x-a.x);for(const off of [0,.40,-.40,.8,-.8,1.3,-1.3,Math.PI]){const q=toward+off;let ok=true;for(let d=-.12;d<=.65;d+=.075)for(const side of [-.17,0,.17])if(!floorOK(a.x+Math.cos(q)*d-Math.sin(q)*side,a.y+Math.sin(q)*d+Math.cos(q)*side))ok=false;if(ok)return q;}return null;
  }
  function scene(f,ruptured=false,glow=0){PatientScene.setEncounter({active:true,visible:true,t,motionT:24,animT,walking:false,charging:false,growth:f.growth,eyes:f.eyes,glow,burst:0,fatalPose:f.pose,fatalFrame:Math.round(animT*60),ruptured,collapse:f.collapse||0,gownOpen:f.gownOpen||0});}
  if(fatalState==='none')fatalState='recovery';
  if(fatalState==='recovery'){
   const seeking=fatalRecovery>=9&&!view(),walking=move(dt,api,seeking);scene(PatientFatalBlocking.recovery(animT,gait));
   if(fatalRecovery>=12&&view()){const q=safeFacing();if(q!==null){a.angle=q;fatalState='attempt';fatalTime=0;api.fatalCharge?.();}else{route=[];age=5;held=true;}}
   else if(fatalRecovery>=12)held=true;
   return;
  }
  if(fatalState==='attempt'){
   const old=fatalTime;let next=Math.min(2.7,fatalTime+dt);
   // Once triggered, the final event is autonomous, with no further witness gate.
   const synced=api.finalVoiceProgress?.(old,next);if(Number.isFinite(synced))next=Math.max(old,Math.min(2.7,synced));
   fatalTime=next;let f=PatientFatalBlocking.sample(fatalTime);
   const glow=fatalTime<2.2?Math.min(1.25,fatalTime*.65):.70+.45*Math.sin(fatalTime*48);
   scene(f,false,glow);
   if(old<1.4&&fatalTime>=1.4)api.fatalStrain?.();
   if(fatalTime>=2.7){
    const n=PatientScene.ruptureOrigin();fatalFX=PatientRupture.create(n.origin,n.neck,4702,q=>PatientCollapse.neckAt(q,a),floorOK);fatalState='collapse';post=0;scene(PatientCollapse.sample(0),true);api.rupture?.();
   }return;
  }
  if(fatalState==='collapse'){const old=post;post=Math.min(4,post+dt);scene(PatientCollapse.sample(post),true);if(old<.94&&post>=.94)api.land?.();if(post>=4){fatalState='resolved';done=true;api.finish?.();}}
 }
 // Test-only shortcut, never called by normal gameplay.
 function qaFinish(x,y,angle,api){
  if(started)return false;
  started=exited=thirdContact=true;step=3;spoken=3;t=40.5;fatalTime=2.7;
  Object.assign(a,{x,y,angle});
  const f=PatientFatalBlocking.sample(2.7);
  PatientScene.setEncounter({active:true,visible:true,t,motionT:24,animT:0,walking:false,charging:false,growth:f.growth,eyes:f.eyes,glow:0,burst:0,fatalPose:f.pose,fatalFrame:0,ruptured:false,collapse:0,gownOpen:0});
  const n=PatientScene.ruptureOrigin();fatalFX=PatientRupture.create(n.origin,n.neck,4702,q=>PatientCollapse.neckAt(q,a),api.floorOK);
  const last=PatientCollapse.sample(4);
  PatientScene.setEncounter({active:true,visible:true,t,motionT:24,animT:4,walking:false,charging:false,growth:last.growth,eyes:last.eyes,glow:0,burst:0,fatalPose:last.pose,fatalFrame:240,ruptured:true,collapse:last.collapse,gownOpen:last.gownOpen});
  post=4;fatalState='resolved';done=true;api.finish?.();return true;
 }
 reset();return {reset,start,tick,qaFinish,get started(){return started},get done(){return done},get step(){return step},get t(){return t},get exited(){return exited},get travel(){return travel},get held(){return held},get fatalState(){return fatalState},get fatalTime(){return fatalTime},get fatalFX(){return fatalFX},get post(){return post}};
})();

// D04.7A: reversible, silent pre-rupture performance. No death or damage events.
const PatientFatalBlocking=(()=>{
 const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)},lerp=(a,b,t)=>a+(b-a)*t;
 const mix=(a,b,u)=>{let p={};for(const k of new Set([...Object.keys(a),...Object.keys(b)]))p[k]=(a[k]||[0,0,0]).map((v,i)=>lerp(v,(b[k]||[0,0,0])[i],u));return p;};
 const keys=[
  [0,{pelvis:[0,.03,.035],spine:[.22,0,-.045],chest:[.15,.035,.02],neck:[.08,0,.02],head:[.13,-.04,.035],human_hip:[-.09,0,-.03],mutant_hip:[-.04,0,.04],human_knee:[.24,0,0],mutant_knee:[.13,0,0],human_ankle:[-.12,0,0],mutant_ankle:[-.07,0,0]}],
  [.48,{pelvis:[.025,-.035,.06],spine:[.32,.04,-.09],chest:[.25,-.04,.055],neck:[.12,.04,-.035],head:[.16,-.07,.06],human_hip:[-.14,0,-.04],mutant_hip:[-.12,0,.05],human_knee:[.33,0,0],mutant_knee:[.24,0,0],human_ankle:[-.18,0,0],mutant_ankle:[-.10,0,0]}],
  [1.4,{pelvis:[.01,.04,-.07],spine:[.40,-.08,.12],chest:[.26,.07,-.09],neck:[.08,-.05,.08],head:[.10,.09,-.12],human_hip:[-.20,0,-.04],mutant_hip:[-.16,0,.05],human_knee:[.48,0,0],mutant_knee:[.32,0,0],human_ankle:[-.21,0,0],mutant_ankle:[-.15,0,0]}],
  [1.73,{pelvis:[.03,-.06,.10],spine:[.51,.12,-.15],chest:[.32,-.10,.11],neck:[.14,.07,-.08],head:[.21,-.09,.12],human_hip:[-.29,0,-.04],mutant_hip:[-.20,0,.06],human_knee:[.66,0,0],mutant_knee:[.46,0,0],human_ankle:[-.32,0,0],mutant_ankle:[-.23,0,0]}],
  [2.2,{pelvis:[-.02,.025,-.045],spine:[.25,-.035,.04],chest:[.05,.025,-.045],neck:[-.06,0,.025],head:[-.12,.025,.02],human_hip:[-.24,0,-.04],mutant_hip:[-.19,0,.055],human_knee:[.57,0,0],mutant_knee:[.40,0,0],human_ankle:[-.28,0,0],mutant_ankle:[-.20,0,0]}],
  [2.7,{pelvis:[-.03,0,0],spine:[.08,0,-.025],chest:[-.07,0,.025],neck:[-.08,0,0],head:[-.17,0,.015],human_hip:[-.21,0,-.04],mutant_hip:[-.17,0,.055],human_knee:[.51,0,0],mutant_knee:[.37,0,0],human_ankle:[-.24,0,0],mutant_ankle:[-.17,0,0]}]
 ];
 function sample(t){t=clamp(t,0,2.7);let p=keys[0][1];for(let i=1;i<keys.length;i++){if(t<=keys[i][0]){const [a,A]=keys[i-1],[b,B]=keys[i];p=mix(A,B,smooth((t-a)/(b-a)));break;}}
  const g=1+.36*smooth(t/1.4)+.55*smooth((t-1.4)/.8)+.18*smooth((t-2.2)/.5);
  const shake=(.12+.88*smooth(t/1.5))*(1-.87*smooth((t-2.2)/.40)),jerk=shake*(.65*Math.sin(t*27)+.35*Math.sin(t*43+1)),twist=shake*(.7*Math.sin(t*19+1.5)+.3*Math.sin(t*37));
  const plus=(k,v)=>p[k]=(p[k]||[0,0,0]).map((a,i)=>a+v[i]);
  plus('spine',[.035*jerk,.028*twist,.035*jerk]);plus('chest',[.055*jerk,.04*twist,-.065*jerk]);plus('neck',[.035*jerk,.035*twist,.065*jerk]);plus('head',[.08*jerk,.065*twist,-.07*jerk]);plus('human_knee',[.045*jerk,0,0]);plus('mutant_knee',[-.025*jerk,0,0]);
  PatientMotion.setGrowth(g);p=PatientMotion.clutch(p,1);
  const label=t<1.4?'FOURTH ATTEMPT / PRESSURE':t<2.2?'CRITICAL INSTABILITY / CONVULSIONS':'FINAL SEIZURE / PRE-RUPTURE';
  return {pose:p,growth:g,eyes:1,label,glow:0};
 }
 function recovery(t,gait){PatientMotion.setGrowth(1);const p=PatientMotion.walk(gait*.76);p.spine=[.31+.07*Math.sin(t*2.8),.04*Math.sin(t*3.6),.06*Math.sin(t*4.1)];p.chest=[.19,.045*Math.sin(t*3),-.06*Math.sin(t*4.1)];p.head=[.18+.06*Math.sin(t*5.5),.075*Math.sin(t*3.2),.085*Math.sin(t*8.7)];return {pose:PatientMotion.clutch(p,1),growth:1,eyes:1,label:'DETERIORATING RECOVERY',glow:0};}
 function eligible(player,actor,lineOfSight,eye=.6){const dx=actor.x-player.x,dy=actor.y-player.y,d=Math.hypot(dx,dy);if(d>1.30||d<.22||!lineOfSight(player.x,player.y,actor.x,actor.y))return false;const fx=Math.cos(player.angle),fy=Math.sin(player.angle),f=dx*fx+dy*fy,r=-dx*fy+dy*fx,z=.57-eye,cp=Math.cos(player.pitch||0),sp=Math.sin(player.pitch||0),depth=f*cp+z*sp,up=-f*sp+z*cp;return depth>.045&&Math.abs(r)<=depth*.58&&Math.abs(up)<=depth*.42;}
 function create(){let recoveryT=0,t=0,state='recovery',held=false;function reset(skip=false){recoveryT=skip?12:0;t=0;state=skip?'waiting':'recovery';held=false;}function tick(dt,visible){dt=clamp(dt,0,.1);held=false;if(state==='recovery'){recoveryT+=dt;if(recoveryT>=12)state='waiting';}if(state==='waiting'){if(!visible){held=true;return;}state='attempt';}if(state==='attempt'){if(!visible&&t+dt>=2.2){t=Math.min(t,2.2);held=true;return;}t=Math.min(2.7,t+dt);if(t>=2.7){if(visible)state='complete';else held=true;}}}return {reset,tick,get state(){return state},get t(){return t},get recoveryT(){return recoveryT},get held(){return held}};}
 return {sample,recovery,eligible,create};
})();

// D04.7B: deterministic world-space rupture effects, evaluated by timeline rather than frame count.
// Colors are sourced directly from makeContaminatedVanity in d046_v6.html.
const PatientRupture=(()=>{
 const palette=[[75,61,89],[96,80,103],[55,50,62],[109,121,99],[138,146,119],[154,139,161]];
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),g=3.5;
 function create(origin,neck,seed=4702,neckAt=null,validFloor=null){
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  let particles=[],decals=[];
  function add(kind,i){
   const a=rand()*Math.PI*2,velocity=(kind==='fragment'?.45:.65)+rand()*(kind==='fragment'?1.15:1.6),vz=.15+rand()*1.5;
   const p={kind,delay:i<18?0:rand()*.075,origin:[origin[0]+(rand()-.5)*.045,origin[1]+(rand()-.5)*.045,origin[2]+(rand()-.5)*.055],vx:Math.cos(a)*velocity,vy:Math.sin(a)*velocity,vz,spin:rand()*Math.PI*2,omega:(rand()-.5)*22,size:kind==='fragment'?.012+rand()*.035:.006+rand()*.020,color:kind==='fragment'?(i%4===0?[168,151,157]:palette[2]):palette[rand()<.70?0:rand()<.65?1:3]};
   p.land=(vz+Math.sqrt(vz*vz+2*g*p.origin[2]))/g;p.landing=[p.origin[0]+p.vx*p.land,p.origin[1]+p.vy*p.land,.002];
   particles.push(p);
   if(kind==='drop')decals.push({at:p.delay+p.land,x:p.landing[0],y:p.landing[1],rx:p.size*(1.6+rand()*2),ry:p.size*(.8+rand()*1.7),angle:a,col:palette[i%7===0?3:i%3===0?1:0]});
  }
  for(let i=0;i<118;i++)add('drop',i);for(let i=0;i<23;i++)add('fragment',i);
  // Heavy falling fluid at the source makes a persistent irregular central stain.
  for(let i=0;i<22;i++){const a=rand()*Math.PI*2,r=rand()*.22;decals.push({at:.28+rand()*.45,x:neck[0]+Math.cos(a)*r,y:neck[1]+Math.sin(a)*r,rx:.045+rand()*.12,ry:.025+rand()*.075,angle:a,col:palette[i%5===0?1:i%4===0?2:0]});}
  // Continuing gravity-fed seepage from the remaining neck, after the initial burst.
  // Separate deterministic pass keeps every approved explosion particle and stain unchanged.
  const dripStart=.34,dripEnd=3.1;
  for(let i=0;i<19;i++){
   const a=(i%3)*Math.PI*2/3+.22,delay=dripStart+i*(dripEnd-dripStart)/18+(rand()-.5)*.035;
   const vx=Math.cos(a)*(.045+rand()*.04),vy=Math.sin(a)*(.045+rand()*.04),vz=-.08-rand()*.06;
   const emitter=neckAt?neckAt(delay):neck;const p={kind:'drip',delay,origin:[emitter[0]+Math.cos(a)*.027,emitter[1]+Math.sin(a)*.027,Math.max(.018,emitter[2]-.012)],vx,vy,vz,spin:Math.PI/2,omega:0,size:.012+rand()*.009,color:palette[i%4===0?1:0]};
   p.land=(vz+Math.sqrt(vz*vz+2*g*p.origin[2]))/g;p.landing=[p.origin[0]+vx*p.land,p.origin[1]+vy*p.land,.002];particles.push(p);
   decals.push({at:delay+p.land,x:p.landing[0],y:p.landing[1],rx:p.size*2.8,ry:p.size*1.9,angle:a,col:palette[i%4===0?1:0]});
  }
  if(validFloor){for(const p of particles){let limit=1;for(let j=1;j<=30;j++){const u=j/30;if(!validFloor(p.origin[0]+p.vx*p.land*u,p.origin[1]+p.vy*p.land*u)){limit=(j-1)/30;break;}}if(limit<1){const previous=p.landing.slice();p.vx*=limit;p.vy*=limit;p.landing=[p.origin[0]+p.vx*p.land,p.origin[1]+p.vy*p.land,.002];for(const d of decals)if(Math.abs(d.x-previous[0])<1e-8&&Math.abs(d.y-previous[1])<1e-8){d.x=p.landing[0];d.y=p.landing[1];}}}decals=decals.filter(d=>validFloor(d.x,d.y));}
  return {origin:origin.slice(),neck:neck.slice(),particles,decals,validFloor};
 }
 function position(p,t){let q=clamp(t-p.delay,0,p.land);return [p.origin[0]+p.vx*q,p.origin[1]+p.vy*q,Math.max(.002,p.origin[2]+p.vz*q-.5*g*q*q)];}
 function draw(fx,t,{W,H,pixels,depth,player,eye=.6,sampleLight=()=>[1,1,1],floorDepth=null,neckNow=null}){
  if(!fx||t<0)return {airborne:0,landed:0,stains:0,writes:0};const co=Math.cos(player.angle),si=Math.sin(player.angle),cp=Math.cos(player.pitch),sp=Math.sin(player.pitch),focal=W/(2*.66);let writes=0,airborne=0,landed=0,stains=0;const tiles=t>=4?patientDepthTiles(depth,W,H):null,span=[0,0];
  function project(p){const dx=p[0]-player.x,dy=p[1]-player.y,dz=p[2]-eye,f=dx*co+dy*si,z=f*cp+dz*sp;return z>.045?[W*.5+focal*(-dx*si+dy*co)/z,H*.5-H*(-f*sp+dz*cp)/z,z]:null;}
  function lit(col,p){const L=sampleLight(p[0],p[1],p[2]);return col.map((v,k)=>clamp(Math.round(v*L[k]),0,255));}
  function put(x,y,z,c,a=1,write=false){if(x<0||y<0||x>=W||y>=H)return;const i=y*W+x;if(z>depth[i]+.006)return;for(let k=0;k<3;k++)pixels[4*i+k]=Math.round(pixels[4*i+k]*(1-a)+c[k]*a);if(write)depth[i]=Math.min(depth[i],z);writes++;}
  function tri(A,B,C,col){const a=project(A),b=project(B),c=project(C);if(!a||!b||!c)return;const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(Math.abs(area)<.001)return;let loX=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),hiX=Math.min(W-1,Math.ceil(Math.max(a[0],b[0],c[0]))),loY=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),hiY=Math.min(H-1,Math.ceil(Math.max(a[1],b[1],c[1])));const nearest=Math.min(a[2],b[2],c[2]);for(let y=loY;y<=hiY;y++){if(tiles)patientRowSpan(a,b,c,y+.5,loX,hiX,span);else{span[0]=loX;span[1]=hiX;}for(let x=span[0];x<=span[1];x++){if(tiles&&tiles.max[Math.floor(y/8)*tiles.cols+Math.floor(x/8)]+.006<nearest-1e-5){x=Math.min(hiX,(Math.floor(x/8)+1)*8-1);continue;}const X=x+.5,Y=y+.5,u=((b[0]-X)*(c[1]-Y)-(b[1]-Y)*(c[0]-X))/area,v=((c[0]-X)*(a[1]-Y)-(c[1]-Y)*(a[0]-X))/area,w=1-u-v;if(Math.min(u,v,w)<0)continue;put(x,y,1/(u/a[2]+v/b[2]+w/c[2]),col,.95,false);}}}
  for(const d of fx.decals){if(t<d.at)continue;stains++;const center=[d.x,d.y,.003],col=lit(d.col,center),pts=[];for(let i=0;i<9;i++){const a=i*Math.PI*2/9,k=.77+.23*Math.sin(i*5.7+d.angle),x=Math.cos(a)*d.rx*k,y=Math.sin(a)*d.ry*k;pts.push([d.x+x*Math.cos(d.angle)-y*Math.sin(d.angle),d.y+x*Math.sin(d.angle)+y*Math.cos(d.angle),.003]);}for(let i=0;i<9;i++){const a=pts[i],b=pts[(i+1)%9];if(!fx.validFloor||fx.validFloor(a[0],a[1])&&fx.validFloor(b[0],b[1]))tri(center,a,b,col);}}
  // A small dark, nonemissive neck surface remains when the head mesh is removed.
  const n=neckNow||fx.neck,cap=lit(palette[2],n),rad=.023;for(let i=0;i<12;i++){let a=i*Math.PI/6,b=(i+1)*Math.PI/6;tri(n,[n[0]+Math.cos(a)*rad,n[1]+Math.sin(a)*rad,n[2]],[n[0]+Math.cos(b)*rad,n[1]+Math.sin(b)*rad,n[2]],cap);}
  for(const p of fx.particles){if(t<p.delay)continue;const age=t-p.delay,isLanded=age>=p.land;if(isLanded){landed++;if(p.kind==='drop'||p.kind==='drip')continue;}else airborne++;
   const world=position(p,t),v=project(world);if(!v)continue;const col=lit(p.color,world),r=clamp(focal*p.size/v[2],1,13),theta=p.spin+p.omega*Math.min(age,p.land),c=Math.cos(theta),s=Math.sin(theta),stretch=p.kind==='drip'?2.2:p.kind==='drop'?1.5:1.05;
   for(let y=Math.max(0,Math.floor(v[1]-r*2));y<=Math.min(H-1,Math.ceil(v[1]+r*2));y++)for(let x=Math.max(0,Math.floor(v[0]-r*2));x<=Math.min(W-1,Math.ceil(v[0]+r*2));x++){const dx=x-v[0],dy=y-v[1],u=(dx*c+dy*s)/(r*stretch),q=(-dx*s+dy*c)/r;if(p.kind!=='fragment'?u*u+q*q<=1:Math.abs(u)+Math.abs(q)*.8<=1.1)put(x,y,v[2],col,1,true);}
  }return {airborne,landed,stains,writes};
 }
 return {palette,create,position,draw};
})();

// D04.7C — face-down loss of tone. Root pitch maps standing +Y into forward +Z.
const PatientCollapse=(()=>{
 const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),sm=v=>{v=cl(v);return v*v*(3-2*v)},mix=(a,b,u)=>{const out={};for(const k of new Set([...Object.keys(a),...Object.keys(b)]))out[k]=(a[k]||[0,0,0]).map((x,i)=>x+((b[k]||[0,0,0])[i]-x)*u);return out;};
 const start=PatientFatalBlocking.sample(2.7);
 const slack={pelvis:[.02,0,.02],spine:[.09,0,-.035],chest:[-.06,.025,.025],neck:[-.05,0,0],head:[-.15,0,0],human_hip:[-.08,0,-.09],mutant_hip:[-.02,0,.11],human_knee:[.14,0,0],mutant_knee:[.06,0,0],human_ankle:[-.10,0,0],mutant_ankle:[-.04,0,0],human_shoulder:[-.16,0,-.55],mutant_shoulder:[-.08,0,.62],human_elbow:[-.42,0,.08],mutant_elbow:[-.23,0,-.07],human_wrist:[.12,0,.14],mutant_wrist:[-.09,0,-.12]};
 function sample(t){t=cl(t,0,4);const drop=sm((t-.10)/.83),release=sm((t-.025)/.42),land=sm((t-.78)/.16),settle=sm((t-.94)/.33),open=sm((t-.72)/.42);let p=mix(start.pose,slack,release);
  // Accelerating fall, brief impact rebound and then an entirely motionless body.
  const pitch=Math.PI*.5*drop-.055*Math.sin(Math.PI*settle)*(1-settle);
  p.root=[pitch,0,-.045*Math.sin(Math.PI*drop)];p.gownOpening=[open,0,0];
  return {pose:p,growth:start.growth,eyes:1,collapse:drop,gownOpen:open,landed:t>=.94,settled:t>=1.27,label:t<.10?'LOSS OF TENSION':t<.94?'FORWARD COLLAPSE':t<1.27?'FLOOR IMPACT / SETTLE':'PERSISTENT REMAINS'};
 }
 function neckAt(t,actor){const f=sample(t),gs=PatientRig.deform(f.pose,f.growth,f.eyes);let floor=Infinity;for(const g of gs)if(!(g.name==='head'||g.name==='eyes'||g.name.startsWith('hair_')||g.name.startsWith('rear_hip_')))for(let i=1;i<g.positions.length;i+=3)floor=Math.min(floor,g.positions[i]);const n=gs.find(g=>g.name==='neck'),c=[0,0,0];let count=0;for(let i=0;i<n.positions.length;i+=3)if(n.bindPositions[i+1]>=1.615){for(let k=0;k<3;k++)c[k]+=n.positions[i+k];count++;}for(let k=0;k<3;k++)c[k]/=Math.max(1,count);const co=Math.cos(actor.angle),si=Math.sin(actor.angle);return [actor.x+(-si*c[0]+co*c[2])/2.8,actor.y+(co*c[0]+si*c[2])/2.8,(c[1]-floor)/2.8];}
 return {sample,neckAt};
})();
