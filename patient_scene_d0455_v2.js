// D04.5.5 v2 — B1 environmental integration, actual rigged mesh in scene depth buffer.
// QA actor only: no psychic damage, AI, encounter gate, or player hit response yet.
const PatientScene=(()=>{
 const actor={x:17.5,y:19.38,angle:-Math.PI/2},near=.045,cl=(v,a,b)=>Math.max(a,Math.min(b,v));
 let mode='pain',epoch=null,revision=0,cacheKey='',cache=[];
 // Recolor only exposed human skin, retaining mesh, shaded facial features and mutant materials.
 function palette(mat,mid){
  const rgb=AccelerationPatient.color(mat,mid).map(v=>v*255);
  if(mat!=='skin'&&mat!=='head')return rgb;
  const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  const t=cl((luminance-57)/67,0,1);
  return rgb.map((v,k)=>cl(v+[91,88,79][k]*t,0,255));
 }
 const base=AccelerationPatient.groups.map(g=>({name:g.name,faces:Array.from({length:g.indices.length/3},(_,i)=>{const ids=g.indices.slice(i*3,i*3+3),p=ids.map(j=>g.positions.slice(j*3,j*3+3)),mid=p[0].map((v,k)=>(v+p[1][k]+p[2][k])/3);return {ids,col:palette(g.material,mid)}})}));
 function setMode(m,now){mode=m;epoch=now;cacheKey='';revision++}
 function time(now){if(epoch===null)epoch=now;return Math.max(0,(now-epoch)/1000)}
 function frameToken(now,player,level){return level===1&&Math.hypot(actor.x-player.x,actor.y-player.y)<7&&mode!=='neutral'?Math.floor(time(now)*12):0}
 function geometry(now){const k=mode+':'+(mode==='neutral'?0:Math.floor(time(now)*12));if(k!==cacheKey){const t=mode==='neutral'?0:Math.floor(time(now)*12)/12;let pose={};if(mode==='pain')pose=PatientMotion.pain(t);if(mode==='agony'){const s=3.05+((t%3.4)/3.4)*1.8;pose=PatientMotion.sample(s).pose;}cache=PatientRig.deform(pose);cacheKey=k;}return cache}
 function clear(x,y,level){return level!==1||Math.hypot(x-actor.x,y-actor.y)>.30}
 function draw({W,H,pixels,depth,player,eye,unit,level,sampleLight,time:now=0}){
  if(level!==1)return 0;const dx=actor.x-player.x,dy=actor.y-player.y,range=Math.hypot(dx,dy),fx=Math.cos(player.angle),fy=Math.sin(player.angle),cp=Math.cos(player.pitch),sp=Math.sin(player.pitch),f=dx*fx+dy*fy,rr=-dx*fy+dy*fx;if(range>7||f<-.45||Math.abs(rr)>Math.max(0,f)*1.15+.65)return 0;
  const co=Math.cos(actor.angle),si=Math.sin(actor.angle),focal=W/(2*.66),dist=Math.max(.70,1/(1+range*.035));
  const lights=[.08,.32,.60].map(z=>Array.from(sampleLight(actor.x,actor.y,z)));
  function lightAt(y){const z=y/unit,i=z<.32?0:1,t=cl((z-[.08,.32][i])/[.24,.28][i],0,1);return lights[i].map((v,k)=>v+(lights[i+1][k]-v)*t)}
  function vertex(x,y,z){const wx=dx+(-si*x+co*z)/unit,wy=dy+(co*x+si*z)/unit,dz=y/unit-eye,d=wx*fx+wy*fy;return [-wx*fy+wy*fx,-d*sp+dz*cp,d*cp+dz*sp]}
  function project(v){return [W*.5+focal*v[0]/v[2],H*.5-H*v[1]/v[2]]}
  function clip(poly){let out=[];for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length],ina=a[2]>=near,inb=b[2]>=near;if(ina)out.push(a);if(ina!==inb){let t=(near-a[2])/(b[2]-a[2]);out.push(a.map((v,j)=>v+(b[j]-v)*t));}}return out}
  let count=0;
  function raster(a,b,c,rgb){const p=project(a),q=project(b),r=project(c),area=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);if(Math.abs(area)<.0001)return;const x0=Math.max(0,Math.floor(Math.min(p[0],q[0],r[0]))),x1=Math.min(W-1,Math.ceil(Math.max(p[0],q[0],r[0]))),y0=Math.max(0,Math.floor(Math.min(p[1],q[1],r[1]))),y1=Math.min(H-1,Math.ceil(Math.max(p[1],q[1],r[1])));if(x0>x1||y0>y1)return;
   const ia=1/a[2],ib=1/b[2],ic=1/c[2];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const X=x+.5,Y=y+.5,u=((q[0]-X)*(r[1]-Y)-(q[1]-Y)*(r[0]-X))/area,v=((r[0]-X)*(p[1]-Y)-(r[1]-Y)*(p[0]-X))/area,w=1-u-v;if(Math.min(u,v,w)<-1e-5)continue;const z=1/(u*ia+v*ib+w*ic),i=y*W+x;if(z>=depth[i])continue;depth[i]=z;for(let k=0;k<3;k++)pixels[i*4+k]=rgb[k];pixels[i*4+3]=255;count++;}
  }
  const meshes=geometry(now);for(let gi=0;gi<meshes.length;gi++){const g=meshes[gi],P=g.positions,points=Array.from({length:P.length/3},(_,i)=>vertex(P[i*3],P[i*3+1],P[i*3+2]));
   for(const face of base[gi].faces){const [a,b,c]=face.ids,poly=[points[a],points[b],points[c]];if(Math.max(...poly.map(p=>p[2]))<near)continue;
    const u=[P[b*3]-P[a*3],P[b*3+1]-P[a*3+1],P[b*3+2]-P[a*3+2]],v=[P[c*3]-P[a*3],P[c*3+1]-P[a*3+1],P[c*3+2]-P[a*3+2]],n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);if(len<1e-10)continue;
    // Mesh contains two-sided sections; orient normals toward the camera for consistent shading.
    const nx=n[0]/len,ny=n[1]/len,nz=n[2]/len,viewX=(-si*(-dx)+co*(-dy))/Math.max(.001,range),viewZ=(co*(-dx)+si*(-dy))/Math.max(.001,range);
    const sign=nx*viewX+nz*viewZ>=0?1:-1,normal=Math.round(cl(.58+.42*Math.max(0,sign*(-.28*nx+.83*ny+.48*nz)),.55,1)*8)/8;
    const L=lightAt((P[a*3+1]+P[b*3+1]+P[c*3+1])/3),rgb=face.col.map((v,k)=>cl(Math.round(v*L[k]*dist*normal/3)*3,0,255));
    const clipped=poly.some(p=>p[2]<near)?clip(poly):poly;for(let j=1;j<clipped.length-1;j++)raster(clipped[0],clipped[j],clipped[j+1],rgb);
   }
  }return count;
 }
 return {actor,draw,clear,frameToken,setMode,get revision(){return revision},get mode(){return mode}};
})();