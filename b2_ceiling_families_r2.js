/* B2 ceiling families R2. Independent structure, utility routing and lighting.
 * Grid coordinates are converted to meters by the caller. All utility edges meet at shared node centers. */
function buildB2Ceilings({grid,zones,rooms,CELL,main,door,bigDoor,approach,brief,security,closet,prep,storage,loading,cargo,lift,ward,box}){
 const audit={families:{},routes:[],lights:[],ceilingParts:[]};
 let active=main;
 function part(x,y,z,w,h,d,mat,role){box(x,y,z,w,h,d,mat);audit.ceilingParts.push({id:active,x,y,z,w,h,d,mat,role});}
 const family=id=>id===main||id===approach||id===brief?'corridor':id===security?'checkpoint':id===closet||id===prep||id===storage?'utility':id===loading?'industrial':id===cargo?'shaft':id===lift?'lift':'standard';
 function light(x,z,H,rot=false,drop=.04,len=1.20,width=.27){let top=H-drop;let w=rot?len:width,d=rot?width:len;
 if(drop>.10){for(let sign of [-1,1])part(x+(rot?sign*len*.37:0),H-drop/2,z+(rot?0:sign*len*.37),.045,drop,.045,'steel','suspension');}
 part(x,top-.055,z,w,.11,d,'steel_brushed','light housing');part(x,top-.123,z,w-.045,.028,d-.045,'fluorescent','diffuser');audit.lights.push({id:active,x,z,drop,top});
 }
 function beam(x,z,H,w,d,thick=.24){part(x,H-thick/2,z,w,thick,d,'steel','beam')}
 function run(a,b,H,mat,offset,drop,size,role){
 // Same offset on both axes at every graph node. Horizontal and vertical runs therefore share their end coordinates.
 let x1=a[0]+offset,z1=a[1]+offset,x2=b[0]+offset,z2=b[1]+offset;
 let dx=Math.abs(x2-x1),dz=Math.abs(z2-z1);
 part((x1+x2)/2,H-drop,(z1+z2)/2,dx+size,mat==='steel_brushed'?.28:size,dz+size,mat,role);
 audit.routes.push({id:active,mat,a:[x1,z1],b:[x2,z2],size,y:H-drop});
 }
 function routeSet(edges,H){for(const [a,b] of edges){run(a,b,H,'steel_brushed',-.52,.30,.34,'duct');run(a,b,H,'redpipe',.38,.27,.10,'red pipe');run(a,b,H,'pipe',.62,.27,.085,'gray conduit');}}
 // Three-by-three graph follows the existing perimeter and cross corridor centerlines.
 const xs=[2,18,36].map(v=>v*CELL),zs=[2,20,41].map(v=>v*CELL),edges=[];
 for(let z of zs)for(let i=0;i<2;i++)edges.push([[xs[i],z],[xs[i+1],z]]);
 for(let x of xs)for(let i=0;i<2;i++)edges.push([[x,zs[i]],[x,zs[i+1]]]);
 active=main;audit.families[main]='corridor';routeSet(edges,zones[main].h);
 // Independent luminaires follow the direction of each corridor; skip duplicated junction fixtures.
 const seen=new Set();
 for(const [a,b] of edges){let dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz),n=Math.ceil(L/3.5);
 for(let i=0;i<n;i++){let t=(i+.5)/n,x=a[0]+dx*t,z=a[1]+dz*t,k=Math.round(x*10)+','+Math.round(z*10);if(seen.has(k))continue;seen.add(k);light(x,z,zones[main].h,Math.abs(dx)>0,.43,1.25,.23);
 // Utility supports connect to ceiling, not to the diffuser.
 for(const off of [-.52,.38,.62])part(x+(dz?off:0),zones[main].h-.10,z+(dx?off:0),.08,.20,.08,'steel','service bracket');
 }}
 for(const r of rooms){active=r.id;let f=family(r.id),H=zones[r.id].h,x=r.x*CELL,z=r.z*CELL,w=r.w,d=r.d,x0=x-w/2,z0=z-d/2; audit.families[r.id]=f;
 if(f==='shaft'){ // Open shaft, perimeter fixtures below the upper extent, no overhead slab.
 for(let i=2;i<w-1;i+=5.6)for(const zz of [z0+.14,z0+d-.14]){part(x0+i,5.2,zz,.9,.24,.20,'steel','shaft lamp housing');part(x0+i,5.2,zz+(zz<z?.13:-.13),.78,.15,.06,'fluorescent','shaft lamp');}
 continue;}
 if(f==='corridor'){
 let horizontal=w>d; // Connect each utility run to the opposing end walls; compensate for shared offset so ends enter wall.
 for(const [mat,off,drop,size] of [['steel_brushed',-.52,.30,.34],['redpipe',.38,.27,.10],['pipe',.62,.27,.085]]){
 let a=horizontal?[x0-off,z]:[x,z0-off],b=horizontal?[x0+w-off,z]:[x,z0+d-off];
 run(a,b,H,mat,off,drop,size,'wall-to-wall service');}
 let n=Math.ceil((horizontal?w:d)/3.3);for(let i=0;i<n;i++)light(horizontal?x0+(i+.5)*w/n:x,horizontal?z:z0+(i+.5)*d/n,H,horizontal,.43,1.25,.23);
 continue;}
 if(f==='utility'){
 // One perimeter-side connected duct and conduit; no miniature repeated pipe fragments.
 let xx=x0+.58;part(xx,H-.23,z,.34,.30,d,'steel_brushed','wall-to-wall duct');part(xx+.37,H-.19,z,.085,.085,d,'pipe','wall-to-wall conduit');
 if(r.id!==closet)part(xx+.60,H-.20,z,.10,.10,d,'redpipe','wall-to-wall red service');
 for(let i=0;i<d;i+=2.8)part(xx,H-.06,z0+Math.min(i+.4,d-.15),.43,.12,.11,'steel','duct hanger');
 }
 if(f==='industrial'){
 for(let zz=z0+1.4;zz<z0+d;zz+=2.8){beam(x,zz,H,w,.30,.40);for(let xx of [x-w*.24,x+w*.24])light(xx,zz,H,true,.40,1.65,.32);}
 part(x0+.52,H-.32,z,.40,.35,d,'steel_brushed','wall-to-wall heavy duct');part(x0+1.02,H-.30,z,.14,.14,d,'pipe','wall-to-wall heavy conduit');continue;}
 if(f==='checkpoint'){
 let nx=Math.max(1,Math.floor(w/3.5)),nz=Math.max(1,Math.floor(d/3.5));
 for(let j=0;j<nz;j++){let zz=z0+(j+.5)*d/nz;beam(x,zz,H,w,.18,.22);for(let i=0;i<nx;i++)light(x0+(i+.5)*w/nx,zz,H,true,.40,1.65,.30);}
 continue;}
 let spacing=f==='lift'?5:f==='utility'?3.4:4.2,nx=Math.max(1,Math.ceil(w/spacing)),nz=Math.max(1,Math.ceil(d/spacing));
 for(let i=0;i<nx;i++)for(let j=0;j<nz;j++)light(x0+(i+.5)*w/nx,z0+(j+.5)*d/nz,H,w>d,.035,f==='lift'?.85:1.25,.30);
 if(f==='standard'&&w>8&&d>6)part(x0+.85,H-.025,z0+.85,.60,.05,.38,'vent','occasional vent');
 }
 return audit;
}