/* Approved V2.3 geometry, no angle sprites. Shared by B1 and orbit viewer. */
window.B1_GUARD_TRUE3D_READY=(async()=>{
 const res=await fetch('b1_guard_true3d_v1.json',{cache:'no-cache'});if(!res.ok)throw Error('Guard asset HTTP '+res.status);
 const data=await res.json();const cr=await fetch('b1_guard_contact_v1.json',{cache:'no-cache'});if(!cr.ok)throw Error('Guard contact HTTP '+cr.status);const contact=await cr.json();if(contact.schema!=='DUMB-GUARD-CONTACT-1'||contact.groups.length!==7||contact.meshes.length!==3)throw Error('Invalid contact data');if(data.schema!=='DUMB-GUARD-3D-1'||data.meshes.length!==3||data.scale!==12000||data.clips.idle!==2||data.clips.talk!==4)throw Error('Invalid guard mesh format');
 const dec=(s,T)=>new T(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer),cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),smooth=(a,b,v)=>{let t=cl((v-a)/(b-a));return t*t*(3-2*t)};
 const noise=new Float32Array(261*261);for(let y=0;y<261;y++)for(let x=0;x<261;x++){let g=Math.sin(x*127.1+y*311.7)*43758.5453;noise[y*261+x]=g-Math.floor(g);}
 const meshes=await Promise.all(data.meshes.map(async(m,k)=>{
  const uv=Float32Array.from(dec(m.uv,Uint16Array),x=>x/65535),rest=Float32Array.from(dec(m.rest,Int16Array),x=>x/12000),mask=Float32Array.from(dec(m.mask,Uint8Array),x=>x/255),idx=dec(m.idx,Uint16Array),base=dec(m.p,Int16Array),normal=dec(m.nrm,Int8Array),raw=new Float32Array(m.n*3),mat=new Uint8Array(idx.length/3);
  if(base.length!==m.n*3||normal.length!==base.length||uv.length!==m.n*2||rest.length!==base.length||mask.length!==m.n||idx.length%3||idx.some(i=>i>=m.n))throw Error('Invalid guard mesh '+k);
  for(let i=0;i<m.n;i++){raw[i*3]=uv[i*2];raw[i*3+1]=uv[i*2+1];}
  const clips={};for(const [mode,n] of Object.entries(data.clips)){const c=m.frames[mode],d=dec(c.d,c.wide?Int16Array:Int8Array),nr=dec(c.n,Int8Array);if(d.length!==base.length*n||nr.length!==d.length)throw Error('Invalid guard frame '+mode);clips[mode]={d,nr,n};}
  const im=new Image();await new Promise((ok,fail)=>{im.onload=ok;im.onerror=()=>fail(Error('Guard texture '+k));im.src=m.tex;});
  const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;const g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);const tex=g.getImageData(0,0,cv.width,cv.height).data,tw=cv.width,th=cv.height;
  function material(_k,u,v,rx,ry,rz,region){const ix=cl(Math.floor(u*tw),0,tw-1),iy=cl(Math.floor(v*th),0,th-1),i=(iy*tw+ix)*4;
   if(k!==2||region<=.75||rz<=.015||Math.abs(rx)>=.235)return [tex[i],tex[i+1],tex[i+2]];
   const grain=noise[cl(Math.floor(v*260),0,260)*261+cl(Math.floor(u*260),0,260)],e=Math.hypot((rx+.045)/.205,(ry-1.205)/.215,(rz-.125)/.175),stain=1-smooth(.68,1.10,e+(grain-.5)*.24);
   const drip=1-smooth(.70,1.10,Math.hypot((rx+.025)/.075,(ry-1.075)/.13,(rz-.13)/.10)+(grain-.5)*.25),b=Math.max(stain,drip*.75)*smooth(.75,.98,region)*smooth(.015,.075,rz)*(1-smooth(.19,.235,Math.abs(rx)))*.94,gain=(.82+.32*grain)*255;
   return [tex[i]*(1-b)+.32*gain*b,tex[i+1]*(1-b)+.039*gain*b,tex[i+2]*(1-b)+.035*gain*b];
  }
  const cw=dec(contact.meshes[k],Uint8Array);if(cw.length!==m.n*contact.groups.length)throw Error('Guard contact weights');return {k,textureUV:true,uv,rest,mask,idx,raw,mat,base,normal,clips,im,tex,tw,th,material,cw,p:new Float32Array(base.length),n:new Float32Array(base.length)};
 }));
 let lastMode='',lastPhase=-1;
 function pose(mode,phase){
  phase=((phase%1)+1)%1;if(lastMode===mode&&lastPhase===phase)return meshes;lastMode=mode;lastPhase=phase;
  let floor=Infinity;
  for(const m of meshes){const f=m.clips[mode],q=phase*f.n,i=Math.floor(q),j=(i+1)%f.n,t=q-i,N=m.base.length,a=i*N,b=j*N;for(let k=0;k<N;k++){m.p[k]=(m.base[k]+4*(f.d[a+k]*(1-t)+f.d[b+k]*t))/12000;m.n[k]=(f.nr[a+k]*(1-t)+f.nr[b+k]*t)/127;}for(let k=0;k<N;k+=3){const x=m.p[k],y=m.p[k+1],z=m.p[k+2],nx=m.n[k],ny=m.n[k+1],nz=m.n[k+2];let px=x,py=y-contact.drop,pz=z,ax=nx,ay=ny,az=nz;for(let l=0;l<contact.groups.length;l++){const w=m.cw[k/3*contact.groups.length+l]/255;if(!w)continue;const R=contact.groups[l].r,T=contact.groups[l].t;px+=w*(R[0]*x+R[1]*y+R[2]*z+T[0]-x);py+=w*(R[3]*x+R[4]*y+R[5]*z+T[1]-y);pz+=w*(R[6]*x+R[7]*y+R[8]*z+T[2]-z);ax+=w*(R[0]*nx+R[1]*ny+R[2]*nz-nx);ay+=w*(R[3]*nx+R[4]*ny+R[5]*nz-ny);az+=w*(R[6]*nx+R[7]*ny+R[8]*nz-nz);}m.p[k]=px;m.p[k+1]=py;m.p[k+2]=pz;const len=Math.hypot(ax,ay,az)||1;m.n[k]=ax/len;m.n[k+1]=ay/len;m.n[k+2]=az/len;floor=Math.min(floor,py);}}
  // Preserve the approved pose and guarantee its lowest point touches the floor.
  for(const m of meshes)for(let k=1;k<m.p.length;k+=3)m.p[k]-=floor;
  return meshes;
 }
 const bank={meshes,pose,triangles:meshes.reduce((n,m)=>n+m.idx.length/3,0)};window.B1_GUARD_TRUE3D=bank;return bank;
})();