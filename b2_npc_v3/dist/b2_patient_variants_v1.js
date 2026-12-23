// D06.2C.3B.1 — patient morphology review v1. Derived from the original B1 mesh; no gameplay or rig changes.
const B2PatientVariants=(()=>{
 const defs={
  b1like:{label:'01 / B1-LIKE',mirror:false,eye:[1.08,1.08],crown:-.035,width:-.035,asym:0,muscle:0,tint:[2,-1,1]},
  largeeyes:{label:'02 / LARGE-EYED',mirror:true,eye:[1.55,1.55],crown:-.10,width:-.025,asym:0,muscle:0,tint:[-3,1,4]},
  muscular:{label:'03 / MUSCULAR',mirror:false,eye:[1.04,1.04],crown:-.075,width:.025,asym:0,muscle:1,tint:[3,0,-2]},
  asymmetric:{label:'04 / ASYMMETRIC',mirror:true,eye:[1.58,1.04],crown:.015,width:.02,asym:.19,muscle:0,tint:[0,-2,3]}
 };
 const smooth=(a,b,x)=>{let t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],sub=(a,b)=>a.map((v,i)=>v-b[i]);
 const armCenters={human:[[-.207,1.395],[-.245,1.269],[-.264,1.148],[-.273,1.076],[-.279,.982],[-.279,.937]],mutant:[[.207,1.395],[.252,1.255],[.274,1.104],[.299,1.04],[.327,.888],[.345,.796]]};
 function armCenter(side,y){const rows=armCenters[side];for(let i=0;i<rows.length-1;i++){const a=rows[i],b=rows[i+1];if(y<=a[1]&&y>=b[1])return a[0]+(b[0]-a[0])*(a[1]-y)/(a[1]-b[1]);}return y>rows[0][1]?rows[0][0]:rows.at(-1)[0]}
 function deform(p,name,d){
  let [x,y,z]=p;
  if(name==='head'||name==='eyes'||name.startsWith('hair_')){
   // A smooth spatial warp is shared by eye and surrounding face vertices.
   // Radial map has positive slope, and left/right eye regions do not cross the midline.
   const sign=x<0?-1:1,ax=Math.abs(x),ex=.0418,ey=1.759,ez=.169;
   const dx=(ax-ex)/.023,dy=(y-ey)/.025,dz=(z-ez)/.035;
   const r=Math.hypot(dx,dy,dz),k=d.eye[sign<0?0:1];
   if(r<2.4&&ax>.001&&z>.10){
    const target=r<=1?k*r:k+(2.4-k)*(r-1)/1.4;
    const f=r>1e-9?target/r:k;
    const seam=smooth(.001,.018,ax)*smooth(.10,.13,z);
    x=sign*(ax+(ex+(ax-ex)*f-ax)*seam);
    y+=(ey+(y-ey)*f-y)*seam;
    z+=(ez+(z-ez)*(1+(f-1)*.36)-z)*seam;
   }
   const crown=smooth(1.64,1.91,y),sideWeight=smooth(-.055,.085,-x);
   const asym=d.asym*sideWeight*crown;
   x*=1+d.width*crown+asym*.58;
   y+=(y-1.64)*(d.crown*crown+asym);
   z=.06+(z-.06)*(1+(d.width*.55+asym*.22)*crown);
   // Common blend leaves the neck junction untouched.
  }
  if(d.muscle){
   const upper=smooth(.82,1.32,y)*(1-smooth(1.48,1.62,y));
   const leg=(1-smooth(.42,.72,y))*smooth(.08,.22,y);
   if(name==='human_arm'||name==='mutant_arm'){
    const side=name.startsWith('human')?'human':'mutant',cx=armCenter(side,y);
    const bulge=smooth(side==='human'?.97:.84,1.15,y)*(1-smooth(1.32,1.40,y));
    x=cx+(x-cx)*(1+.22*bulge);
    z=.025+(z-.025)*(1+.16*bulge);
   }
   x*=1+.18*upper+.065*leg;
   z=.015+(z-.015)*(1+.13*upper+.06*leg);
  }
  if(d.mirror)x=-x;
  return [x,y,z];
 }
 function make(id){
  const d=defs[id];if(!d)throw Error('Unknown B2 patient variant');
  const groups=AccelerationPatient.groups.map(g=>{
   const positions=[];for(let i=0;i<g.positions.length;i+=3)positions.push(...deform(g.positions.slice(i,i+3),g.name,d));
   const indices=g.indices.slice();if(d.mirror)for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
   return {name:g.name,material:g.material,positions,indices};
  });
  const triangles=[];for(let q=0;q<groups.length;q++){
   const g=groups[q],src=AccelerationPatient.groups[q];
   for(let i=0;i<g.indices.length;i+=3){
    const ids=g.indices.slice(i,i+3),p=ids.map(j=>g.positions.slice(j*3,j*3+3)),base=ids.map(j=>src.positions.slice(j*3,j*3+3));
    const n=cross(sub(p[1],p[0]),sub(p[2],p[0])),len=Math.hypot(...n);
    if(len<1e-12)continue;
    const baseMid=base[0].map((v,k)=>(v+base[1][k]+base[2][k])/3);
    const color=AccelerationPatient.color(g.material,baseMid).map((v,k)=>clamp(v+(['skin','mutant','head'].includes(g.material)?d.tint[k]/255:0),0,1));
    triangles.push({p,n:n.map(v=>v/len),material:g.material,group:g.name,color});
   }
  }
  const hand=groups.find(g=>g.name==='mutant_palm'),hp=hand.positions;
  const focus=[0,1,2].map(k=>{let min=Infinity,max=-Infinity;for(let i=k;i<hp.length;i+=3){min=Math.min(min,hp[i]);max=Math.max(max,hp[i])}return (min+max)/2;});
  focus[1]-=.05;
  return {id,label:d.label,groups,triangles,handFocus:focus};
 }
 return {make,defs};
})();
