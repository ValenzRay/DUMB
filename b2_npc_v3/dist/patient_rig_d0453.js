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
  if(g==='head'||g==='eyes'||g.startsWith('hair_'))return rigid('head');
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
 function deform(pose={}){const T=transforms(pose);return bound.map(({g,weights})=>{const positions=new Float32Array(g.positions.length);for(let i=0;i<weights.length;i++){const p=g.positions.slice(i*3,i*3+3);for(const [j,w] of weights[i]){const t=T[j],q=add(t.p,mv(t.R,sub(p,bones[j].p)));for(let k=0;k<3;k++)positions[i*3+k]+=w*q[k];}}return {name:g.name,material:g.material,positions,indices:g.indices,bindPositions:g.positions};});}
 function triangles(pose={}){const out=[];for(const g of deform(pose)){for(let i=0;i<g.indices.length;i+=3){const ids=g.indices.slice(i,i+3),p=ids.map(j=>Array.from(g.positions.slice(j*3,j*3+3))),n=norm(cross(sub(p[1],p[0]),sub(p[2],p[0])));if(Math.hypot(...n)<.1)continue;const rest=ids.map(j=>g.bindPositions.slice(j*3,j*3+3)),mid=rest[0].map((v,k)=>(v+rest[1][k]+rest[2][k])/3);out.push({p,n,material:g.material,group:g.name,color:AccelerationPatient.color(g.material,mid)});}}return out;}
 // Test poses are deliberately isolated articulation exercises, not approved gameplay animation.
 function testPose(name,t=1){const f=clamp(t),r=(x=0,y=0,z=0)=>[x*f,y*f,z*f];if(name==='head')return {neck:r(.10,0,-.09),head:r(.20,.46,.27)};if(name==='arms')return {human_shoulder:r(-.42,0,-.13),human_elbow:r(-.70,0,0),mutant_shoulder:r(-.66,0,.15),mutant_elbow:r(-.85,0,0),mutant_wrist:r(.18,.13,0)};if(name==='grasp'){const p={};for(let i=0;i<3;i++){p['mutant_digit_'+i]=r(-.38,0,i===0?-.21:i===2?.12:0);p['mutant_tip_'+i]=r(-.56,0,0);}return p;}if(name==='legs')return {human_hip:r(-.32),human_knee:r(.64),human_ankle:r(-.32),mutant_hip:r(.19),mutant_knee:r(.22),mutant_ankle:r(-.30)};if(name==='torso')return {spine:r(.12,0,.11),chest:r(.15,.13,-.09),neck:r(-.10,0,.04),head:r(.06,-.15,-.07)};return {};}
 return {bones,ids,bound,transforms,deform,triangles,testPose};
})();