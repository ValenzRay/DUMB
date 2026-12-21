export async function rig(api){
const DATA={...window.NURSE_V4_MESH,clips:window.NURSE_V4_MOTION};
let clipName, meshes=[],clipData={},frame=-1;
function decode(s,T){let b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return new T(a.buffer)}
function img(src){return new Promise((resolve,reject)=>{let i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=src})}
function pixels(im){let c=document.createElement('canvas');c.width=im.width;c.height=im.height;let x=c.getContext('2d');x.drawImage(im,0,0);return {data:x.getImageData(0,0,c.width,c.height).data,w:c.width,h:c.height}}
function skinAt(time){const c=clipData[clipName],loop=['idle','talk','walk'].includes(clipName),t=loop?time%c.duration:Math.min(c.duration,time),f=t/c.duration*(c.count-1),a=Math.floor(f),b=Math.min(c.count-1,a+1),r=f-a,sz=DATA.jointCount*12,m=new Float32Array(sz);for(let i=0;i<sz;i++)m[i]=c.m[a*sz+i]*(1-r)+c.m[b*sz+i]*r;let rot=(c.meta[a][0]*(1-r)+c.meta[b][0]*r)*Math.PI/180,co=Math.cos(rot),si=Math.sin(rot);for(const mesh of meshes){const {bind,bn,j,w,p,n}=mesh;for(let v=0;v<p.length/3;v++){let k=v*3,h=v*4,x=bind[k],y=bind[k+1],z=bind[k+2],nx=bn[k],ny=bn[k+1],nz=bn[k+2],X=0,Y=0,Z=0,NX=0,NY=0,NZ=0;for(let q=0;q<4;q++){let wt=w[h+q];if(wt<=0)continue;let i=j[h+q]*12;X+=wt*(m[i]*x+m[i+1]*y+m[i+2]*z+m[i+3]);Y+=wt*(m[i+4]*x+m[i+5]*y+m[i+6]*z+m[i+7]);Z+=wt*(m[i+8]*x+m[i+9]*y+m[i+10]*z+m[i+11]);NX+=wt*(m[i]*nx+m[i+1]*ny+m[i+2]*nz);NY+=wt*(m[i+4]*nx+m[i+5]*ny+m[i+6]*nz);NZ+=wt*(m[i+8]*nx+m[i+9]*ny+m[i+10]*nz);}p[k]=X*co+Z*si;p[k+1]=Y;p[k+2]=-X*si+Z*co;let l=Math.hypot(NX,NY,NZ)||1;n[k]=(NX*co+NZ*si)/l;n[k+1]=NY/l;n[k+2]=(-NX*si+NZ*co)/l;}}}
let ts=await Promise.all(DATA.textures.map(async s=>pixels(await img(s))));for(let m of DATA.models){let bind=decode(m.bind,Float32Array);meshes.push({bind,bn:decode(m.bn,Float32Array),j:decode(m.j,Uint8Array),w:decode(m.w,Float32Array),p:new Float32Array(bind.length),n:new Float32Array(bind.length),u:decode(m.u,Float32Array),i:decode(m.i,Uint16Array),tex:ts[m.tex]});}for(const [key,c] of Object.entries(DATA.clips))clipData[key]={...c,m:decode(c.m,Float32Array)};
function drawMesh(m,w,h,actor,out,depth){let p=m.p,n=m.n,u=m.u,idx=m.i,t=m.tex,tex=t.data,tw=t.w,th=t.h,sy=Math.sin(actor.yaw),cy=Math.cos(actor.yaw),v=m.v??=new Float32Array(p.length),light=m.l??=new Float32Array(p.length/3);
for(let i=0;i<p.length;i+=3){
 const q=api.project(actor.x+p[i+2]*cy+p[i]*sy,p[i+1]+.012,actor.z+p[i+2]*sy-p[i]*cy);
 v[i]=q?q[0]:NaN;v[i+1]=q?q[1]:NaN;v[i+2]=q?1/q[2]:Infinity;
 light[i/3]=.68+.29*Math.max(0,(-.5*n[i]+n[i+1]+.6*n[i+2])/1.27)
}
for(let k=0;k<idx.length;k+=3){let a=idx[k],b=idx[k+1],c=idx[k+2],i=a*3,j=b*3,l=c*3,x0=v[i],y0=v[i+1],z0=v[i+2],x1=v[j],y1=v[j+1],z1=v[j+2],x2=v[l],y2=v[l+1],z2=v[l+2],den=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2);if(!Number.isFinite(den)||Math.abs(den)<.001)continue;let minx=Math.max(0,Math.ceil(Math.min(x0,x1,x2))),maxx=Math.min(w-1,Math.floor(Math.max(x0,x1,x2))),miny=Math.max(0,Math.ceil(Math.min(y0,y1,y2))),maxy=Math.min(h-1,Math.floor(Math.max(y0,y1,y2)));let U0=u[a*2],V0=u[a*2+1],U1=u[b*2],V1=u[b*2+1],U2=u[c*2],V2=u[c*2+1];for(let y=miny;y<=maxy;y++)for(let x=minx;x<=maxx;x++){let A=((y1-y2)*(x-x2)+(x2-x1)*(y-y2))/den,B=((y2-y0)*(x-x2)+(x0-x2)*(y-y2))/den,C=1-A-B;if(A<-.0001||B<-.0001||C<-.0001)continue;let z=A*z0+B*z1+C*z2,q=y*w+x;if(z>=depth[q])continue;let U=A*U0+B*U1+C*U2,V=A*V0+B*V1+C*V2;U-=Math.floor(U);V-=Math.floor(V);let ti=(Math.min(th-1,Math.floor(V*th))*tw+Math.min(tw-1,Math.floor(U*tw)))*4,r=q*4,L=A*light[a]+B*light[b]+C*light[c];if(tex[ti+3]<100)continue;depth[q]=z;api.mask[q]=5;out[r]=tex[ti]*L;out[r+1]=tex[ti+1]*L;out[r+2]=tex[ti+2]*L;out[r+3]=255}}}
return actor=>{
 const f=Math.floor(actor.elapsed*18)
 if(clipName!==actor.clip||f!==frame){clipName=actor.clip;frame=f;skinAt(actor.elapsed)}
 for(const m of meshes)drawMesh(m,VW,VH,actor,pix,api.actorDepth)
}
}
