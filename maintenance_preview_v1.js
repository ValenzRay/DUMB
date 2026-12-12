const MaintenancePreview=(()=>{
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),o=MAINT_MH_DATA[0],raw=Float32Array.from(new Int16Array(bytes(o.p).buffer),n=>n/10000),idx=new Uint16Array(bytes(o.i).buffer),mat=bytes(o.m),P=new Float32Array(raw.length),N=new Float32Array(raw.length);
function smooth(a,b,x){let t=cl((x-a)/(b-a));return t*t*(3-2*t)}
for(let i=0;i<raw.length;i+=3){let x=raw[i],y=raw[i+1],z=raw[i+2],a=Math.abs(x),sg=Math.sign(x);if(y>.80&&y<1.48&&a<.27){x*=1.045;z*=1.07}if(y<.13){x=sg*(.145+(a-.145)*1.05);z*=1.08}if(y>.92&&y<1.58&&a>.18){let ang=.48*smooth(.18,.30,a),dx=a-.205,dy=y-1.445;x=sg*(.205+dx*Math.cos(ang)+dy*Math.sin(ang));y=1.445-dx*Math.sin(ang)+dy*Math.cos(ang)}P.set([x,y,z],i)}
for(let i=0;i<idx.length;i+=3){const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3,ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2],n=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];for(let j of [a,b,c])for(let k=0;k<3;k++)N[j+k]+=n[k]}
for(let i=0;i<N.length;i+=3){let d=Math.hypot(N[i],N[i+1],N[i+2])||1;for(let k=0;k<3;k++)N[i+k]/=d}
const bell=(v,c,r)=>Math.exp(-(((v-c)/r)**2)),mix=(v,w,t)=>v.map((n,i)=>n*(1-t)+w[i]*t),hash=(x,y,z)=>{let n=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return n-Math.floor(n)};
function material(k,x,y,z){let a=Math.abs(x),noise=hash(Math.floor(x/.009),Math.floor(y/.009),Math.floor(z/.009))-.5;
 if(k===4){let r=Math.hypot(a-.033,y-1.69);return z>.105&&r<.007?(r<.0033?[25,22,19]:[88,67,45]):[190,182,168]}
 if(k===2){let h=hash(Math.floor(x/.005),Math.floor(y/.011),Math.floor(z/.008));return [54+27*h,36+20*h,24+15*h]}
 if(k===3)return y<.027?[29,28,27]:[75+noise*15,58+noise*12,40+noise*10];
 if(k===1){let rgb=[69,77,88],front=smooth(.035,.08,z),f=1;if(front>.65&&Math.abs(x+.09)<.048&&Math.abs(y-1.40)<.023)rgb=[149,147,130];if(front>.65&&Math.abs(x-.09)<.038&&Math.abs(y-1.35)<.029)rgb=[58,65,74];if(y>1.04&&y<1.49&&a<.006&&front>.7)rgb=[37,43,48];if(y>1.45&&y<1.57&&a<.055&&front>.55)rgb=[137,136,127];if(y>.99&&y<1.04&&a<.20)f=.79;return rgb.map(v=>v*f+noise*17)}
 let rgb=[185,137,105],front=smooth(.065,.12,z);if(y>1.56){let eye=bell(y,1.689,.012)*bell(a,.034,.024)*front,brow=bell(y,1.704,.004)*bell(a,.035,.022)*front,cheek=bell(y,1.665,.017)*bell(a,.048,.020)*front,lip=bell(y,1.616,.004)*bell(a,0,.024)*front,stubble=bell(y,1.590,.025)*front;rgb=mix(rgb,[103,72,55],eye*.38);rgb=mix(rgb,[62,43,31],brow*.75);rgb=mix(rgb,[209,156,115],cheek*.30);rgb=mix(rgb,[115,65,57],lip*.60);rgb=mix(rgb,[107,85,69],stubble*.24)}return rgb.map(v=>v+noise*9)}
function render(W,H,yaw=0,zoom=1){let pixels=new Uint8ClampedArray(W*H*4),depth=new Float32Array(W*H);depth.fill(Infinity);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let i=(y*W+x)*4,v=27+16*(1-y/H);pixels.set([v,v+2,v+3,255],i)}
 const sn=Math.sin(yaw),cs=Math.cos(yaw),d=3.3/zoom,f=H*1.43,center=zoom>1.4?1.65:.90,pr=[];
 for(let i=0;i<P.length;i+=3){let x=P[i],y=P[i+1]-center,z=P[i+2],xx=x*cs-z*sn,dep=d-(x*sn+z*cs);pr.push([W*.5+f*xx/dep,H*.5-f*y/dep,dep])}
 for(let t=0;t<idx.length;t+=3){let a=idx[t],b=idx[t+1],c=idx[t+2],pa=pr[a],pb=pr[b],pc=pr[c],area=(pb[0]-pa[0])*(pc[1]-pa[1])-(pb[1]-pa[1])*(pc[0]-pa[0]);if(Math.abs(area)<.001)continue;
 let x0=Math.max(0,Math.floor(Math.min(pa[0],pb[0],pc[0]))),x1=Math.min(W-1,Math.ceil(Math.max(pa[0],pb[0],pc[0]))),y0=Math.max(0,Math.floor(Math.min(pa[1],pb[1],pc[1]))),y1=Math.min(H-1,Math.ceil(Math.max(pa[1],pb[1],pc[1])));if(x0>x1||y0>y1)continue;let k=mat[t/3];
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let X=x+.5,Y=y+.5,u=((pb[0]-X)*(pc[1]-Y)-(pb[1]-Y)*(pc[0]-X))/area,v=((pc[0]-X)*(pa[1]-Y)-(pc[1]-Y)*(pa[0]-X))/area,w=1-u-v;if(Math.min(u,v,w)<-1e-5)continue;let A=u/pa[2],B=v/pb[2],C=w/pc[2],dep=1/(A+B+C),i=y*W+x;if(dep>=depth[i])continue;const get=(arr,j)=>(arr[a*3+j]*A+arr[b*3+j]*B+arr[c*3+j]*C)*dep;let nx=get(N,0),ny=get(N,1),nz=get(N,2),normal=cl(.65+.37*(nx*(-.35)+ny*.58+nz*.68),.42,1.08);normal=Math.round(normal*9)/9;let rgb=material(k,get(raw,0),get(raw,1),get(raw,2));for(let j=0;j<3;j++)pixels[i*4+j]=cl(rgb[j]*normal,0,255);depth[i]=dep}
 }return{pixels,depth}}
return{render,vertices:P.length/3,triangles:idx.length/3};
})();