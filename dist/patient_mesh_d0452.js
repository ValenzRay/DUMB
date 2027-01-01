// D04.5.2 — Genetic Acceleration Patient. Original gown/limb geometry, adapted CC0 human head.
// Coordinates in meters: X lateral, Y vertical, Z forward. Named mesh groups for subsequent rigging.
const AccelerationPatient=(()=>{
 const groups=[],cl=(n,a=0,b=1)=>Math.min(b,Math.max(a,n)),mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
 const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,n)=>a.map(v=>v*n),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>mul(a,1/(Math.hypot(...a)||1));
 const bell=(x,c,r)=>Math.exp(-((x-c)**2)/(r*r));
 const noise=(x,y,z)=>Math.sin(Math.floor(x*110)*12.9898+Math.floor(y*110)*78.233+Math.floor(z*110)*29.61)*43758.5453%1;
 function group(name,material){const g={name,material,positions:[],indices:[]};groups.push(g);return g;}
 function tri(g,a,b,c){g.indices.push(a,b,c)}
 function rings(name,mat,rows,n=16,fold=0){
  const g=group(name,mat);
  for(let j=0;j<rows.length;j++){const [x,y,z,rx,rz]=rows[j];for(let k=0;k<n;k++){const t=k/n*Math.PI*2,f=1+fold*(.62*Math.cos(5*t+j*.47)+.38*Math.sin(9*t-j*.55));g.positions.push(x+Math.sin(t)*rx*f,y,z+Math.cos(t)*rz*f);}}
  for(let j=0;j<rows.length-1;j++)for(let k=0;k<n;k++){const a=j*n+k,b=j*n+(k+1)%n,c=a+n,d=b+n;tri(g,a,b,c);tri(g,b,d,c);}
  for(const j of [0,rows.length-1]){const r=rows[j],idx=g.positions.length/3;g.positions.push(r[0],r[1],r[2]);for(let k=0;k<n;k++)tri(g,idx,j*n+k,j*n+(k+1)%n);}
  return g;
 }
 function tube(name,mat,rows,n=10){
  const g=group(name,mat);
  for(let j=0;j<rows.length;j++){const [x,y,z,rx,rz]=rows[j],p=[x,y,z],prev=rows[Math.max(0,j-1)].slice(0,3),next=rows[Math.min(rows.length-1,j+1)].slice(0,3),axis=norm(sub(next,prev)),ref=Math.abs(axis[2])>.88?[0,1,0]:[0,0,1],u=norm(cross(axis,ref)),v=norm(cross(axis,u));for(let k=0;k<n;k++){let a=k/n*Math.PI*2;g.positions.push(...add(p,add(mul(u,rx*Math.cos(a)),mul(v,rz*Math.sin(a)))));}}
  for(let j=0;j<rows.length-1;j++)for(let k=0;k<n;k++){const a=j*n+k,b=j*n+(k+1)%n;tri(g,a,b,a+n);tri(g,b,b+n,a+n);}
  for(const j of [0,rows.length-1]){let idx=g.positions.length/3;g.positions.push(...rows[j].slice(0,3));for(let k=0;k<n;k++)tri(g,idx,j*n+k,j*n+(k+1)%n);}
  return g;
 }
 function ell(name,mat,c,r,n=12,m=8){const rows=[];for(let i=0;i<=m;i++){let a=-Math.PI/2+Math.PI*i/m;rows.push([c[0],c[1]+r[1]*Math.sin(a),c[2],Math.max(.0005,r[0]*Math.cos(a)),Math.max(.0005,r[2]*Math.cos(a))]);}return rings(name,mat,rows,n);}
 // Gown: asymmetric shoulder line, hollow-looking hems, irregular cloth folds.
 rings('gown_body','gown',[[0,.655,.012,.169,.121],[.004,.72,.015,.166,.123],[.007,.91,.005,.157,.123],[.002,1.10,.005,.148,.115],[-.006,1.30,.012,.164,.115],[-.012,1.43,.026,.185,.108],[-.008,1.50,.032,.172,.086],[0,1.535,.044,.077,.064]],24,.067);
 for(const s of [-1,1]){
  const m=s===1?'mutant':'skin',side=s===1?'mutant':'human';
  // Shoulder and short sleeve: separate cloth part, continuous overlap with torso.
  tube(side+'_sleeve','gown',[[s*.148,1.456,.021,.077,.086],[s*.201,1.408,.021,.078,.076],[s*.232,1.314,.026,.067,.068]],14);
  // Calf/knee/ankle anatomy and elongated but human feet.
  const x=s*.086;
  tube(side+'_leg','skin',[[x,.71,.01,.063,.065],[x,.60,.013,.053,.057],[x,.49,.030,.049,.051],[x,.41,.002,.052,.057],[x,.31,-.018,.050,.052],[x,.17,-.01,.030,.032],[x,.075,.008,.029,.036]],14);
  ell(side+'_foot','skin',[x,.050,.063],[.049,.045,.115],14,8);
  for(let k=0;k<5;k++){const xx=x-s*(.033-k*.016),len=.035-k*.003;ell(side+'_toe'+k,'skin',[xx,.025,.156-k*.008],[.012-k*.0009,.021,len],8,5);}
  // Clavicle and limbs: mutant arm longer and more angular.
  const rows=s===1?[[.207,1.395,.02,.061,.065],[.252,1.255,.026,.047,.048],[.274,1.104,.043,.045,.045],[.299,1.040,.049,.050,.042],[.327,.888,.048,.039,.038],[.345,.796,.067,.027,.027]]:[[-.207,1.395,.02,.054,.059],[-.245,1.269,.032,.045,.046],[-.264,1.148,.046,.035,.037],[-.273,1.076,.057,.044,.042],[-.279,.982,.062,.032,.031],[-.279,.937,.075,.023,.024]];
  tube(side+'_arm',m,rows,14);
  const px=s===1?.350:-.278,py=s===1?.742:.895,pz=.083;
  ell(side+'_palm',m,[px,py,pz],[s===1?.048:.034,s===1?.075:.057,s===1?.029:.021],14,9);
  if(s===1){
   // Three distinct digits: opposed inner thumb, two long fingers. No extra stubs.
   const digits=[[[.315,.750,.096,.017,.016],[.290,.700,.114,.015,.013],[.295,.663,.147,.010,.010]],[[.343,.700,.092,.019,.018],[.338,.632,.105,.016,.015],[.315,.584,.132,.012,.011]],[[.383,.702,.087,.018,.017],[.401,.632,.110,.015,.014],[.374,.576,.139,.010,.010]]];
   digits.forEach((d,i)=>{tube('mutant_digit_'+i,'mutant',d,10);const a=d[d.length-2],b=d[d.length-1],end=add(b.slice(0,3),mul(norm(sub(b.slice(0,3),a.slice(0,3))),.024));tube('mutant_nail_'+i,'nail',[b,[...end,.003,.003]],8);});
  }else{
   // Five digits: thumb plus four independently modeled curled fingers.
   const d=[[-.245,.900,.10,.013,.013],[-.228,.865,.118,.011,.011],[-.233,.844,.140,.008,.008]];
   tube('human_thumb','skin',d,9);
   for(let i=0;i<4;i++){const x=-.257-i*.014,y=.852-Math.sin(i/3*Math.PI)*.008,len=.063-i*.005;tube('human_finger_'+i,'skin',[[x,y,.09,.009,.010],[x-.004,y-len*.64,.105,.008,.008],[x+.004,y-len,.126,.0055,.006]],9);}
   tube('id_wristband','band',[[-.278,.972,.065,.033,.033],[-.279,.951,.071,.030,.030]],16);
   ell('id_label','label',[-.279,.962,.102],[.024,.010,.0025],10,5);
  }
 }
 // Neck blends into gown and adapted head.
 tube('neck','skin',[[0,1.47,.038,.064,.061],[0,1.55,.050,.055,.058],[0,1.63,.067,.054,.054]],18);
 const head=group('head','head'),eyes=group('eyes','eye');
 const raw=MH2_DATA[0],decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const v=new Int16Array(decode(raw.p).buffer),indices=new Uint16Array(decode(raw.i).buffer),mats=decode(raw.m);
 function deformHead(x,y,z){
  const top=cl((y-1.69)/.16),f=cl((y-1.61)/.13),front=cl((z-.075)/.08);
  return [x*(1+.24*f+.32*top),y-.016+.080*top+.015*f,z*(1+.12*top)+.016+.014*f-.012*front*bell(y,1.71,.03)*bell(Math.abs(x),.045,.024)];
 }
 const maps=[new Map(),new Map()];
 for(let j=0;j<indices.length;j+=3){const ids=[indices[j],indices[j+1],indices[j+2]],mat=mats[j/3]===4?1:0;
  if(ids.some(i=>v[i*3+1]/1e4<1.575||Math.abs(v[i*3]/1e4)>.115))continue;
  const g=mat?eyes:head,mp=maps[mat],out=[];
  for(const i of ids){let id=mp.get(i);if(id===undefined){id=g.positions.length/3;mp.set(i,id);g.positions.push(...deformHead(v[i*3]/1e4,v[i*3+1]/1e4,v[i*3+2]/1e4));}out.push(id);}tri(g,...out);
 }
 // A few remaining lank strands on the rear and temples, not a complete hair cap.
 for(let i=0;i<24;i++){const t=(.23+i/23*.54)*Math.PI*2,xx=.098*Math.sin(t),zz=.030+.104*Math.cos(t),yy=1.818+.015*Math.sin(i*2.9);tube('hair_'+i,'hair',[[xx,yy,zz,.0016,.0016],[xx*1.10,yy-.027,zz-.007,.0014,.0014],[xx*1.05,yy-.055-(i%4)*.006,zz-.010,.0007,.0007]],5);}
 function color(mat,p){
  const [x,y,z]=p,n=noise(x,y,z),base={skin:[135,128,127],mutant:[112,113,124],head:[142,132,133],eye:[14,12,15],gown:[99,122,119],nail:[53,53,59],hair:[40,34,36],band:[201,201,185],label:[94,103,96]}[mat]||[130,130,130];let c=base.map(a=>a+n*(mat==='gown'?12:7));
  if(mat==='head'){const ax=Math.abs(x),front=cl((z-.09)/.07),orbit=bell(y,1.754,.025)*bell(ax,.039,.028)*front,cheek=bell(y,1.695,.035)*bell(ax,.059,.022)*front; c=mix(c,[56,48,57],orbit*.76+cheek*.25);const top=cl((y-1.79)/.10);c=mix(c,[153,140,146],top*.45);const vein= Math.abs(Math.sin(76*x+2*Math.sin(30*y)+4*Math.sin(19*z)))<.09&&top>.2; if(vein)c=mix(c,[78,78,105],.38*top); const lip=bell(y,1.647,.006)*bell(ax,0,.027)*front;c=mix(c,[75,61,65],lip*.6);}
  if(mat==='skin'||mat==='mutant'){const vein=Math.abs(Math.sin(x*88+4*Math.sin(y*14)+z*24))<.10;if(vein)c=mix(c,[76,81,106],mat==='mutant'?.38:.20);}
  if(mat==='gown'){let fold=Math.sin(46*x+3*Math.sin(y*8)+z*27);c=c.map(a=>a+fold*7);if(y<.69)c=c.map(a=>a*.84);if(z<-.075&&Math.abs(x)<.008)c=c.map(a=>a*.68);}
  return c.map(v=>cl(v,0,255)/255);
 }
 function triangles(){let out=[];for(const g of groups){for(let i=0;i<g.indices.length;i+=3){const p=g.indices.slice(i,i+3).map(j=>g.positions.slice(j*3,j*3+3));let n=norm(cross(sub(p[1],p[0]),sub(p[2],p[0])));if(Math.hypot(...n)<.1)continue;out.push({p,n,material:g.material,group:g.name});}}return out;}
 return {groups,triangles,color,version:'D04.5.2-v1'};
})();