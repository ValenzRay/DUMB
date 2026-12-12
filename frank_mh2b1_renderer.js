// D03.7A-MH2B.1: HUD/hand identity and palette match; separate test.
const FrankB1=(()=>{
"use strict";
const cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function cleanHair(t){
 // Close isolated one-texel holes in the opacity map without expanding the silhouette.
 const a=new Uint8Array(512*512),b=new Uint8Array(a.length);
 for(let i=0;i<a.length;i++)a[i]=t[i*4+3];
 for(let y=1;y<511;y++)for(let x=1;x<511;x++){let i=y*512+x;b[i]=Math.max(a[i],a[i-1],a[i+1],a[i-512],a[i+512]);}
 for(let y=2;y<510;y++)for(let x=2;x<510;x++){let i=y*512+x;t[i*4+3]=Math.min(b[i],b[i-1],b[i+1],b[i-512],b[i+512]);}
}
function sampleHair(t,u,v){
 let x=cl(u*511,0,511),y=cl(v*511,0,511),x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(511,x0+1),y1=Math.min(511,y0+1),a=x-x0,b=y-y0;
 let ids=[(y0*512+x0)*4,(y0*512+x1)*4,(y1*512+x0)*4,(y1*512+x1)*4],ws=[(1-a)*(1-b),a*(1-b),(1-a)*b,a*b],alpha=0,col=[0,0,0];
 for(let j=0;j<4;j++){let w=ws[j]*t[ids[j]+3]/255;alpha+=w;for(let k=0;k<3;k++)col[k]+=w*t[ids[j]+k]}
 return [alpha,col.map(c=>c/Math.max(alpha,1e-6))];
}

function fallback(k,x,y,z){if(k===0)return [216,157,120];if(k===2)return [55,37,27];if(k===3)return [27,28,29];if(k===4)return [164,155,142];if(k===1&&z>.065&&y>1.38&&y<1.58){let width=cl((y-1.38)*.43,0,.075),ax=Math.abs(x);if(ax<width){if(ax<.018&&y<1.52)return [25,25,28];return [224,223,216]}if(ax<width+.032)return[69,69,72]}return[48,49,54]}

function detail(k,x,y,z,rgb,u=-1,v=-1){
 const ax=Math.abs(x), mix=(a,b,f)=>a.map((n,i)=>n*(1-f)+b[i]*f), bell=(x,c,r)=>Math.exp(-(((x-c)/r)**2)),smooth=(a,b,x)=>{let t=cl((x-a)/(b-a));return t*t*(3-2*t)};
 if(k===4){
   let dx=x-Math.sign(x)*.0317,dy=y-1.7384,rad=Math.hypot(dx,dy);
   if(z>.143&&rad<.0065){
     let r=rad/.0065, angle=Math.atan2(dy,dx),fleck=4*Math.sin(angle*18+r*10);
     if(rad<.0030)return [23,19,17];
     return mix([101+fleck,68+fleck,40+fleck],[49,34,23],smooth(.74,1,r));
   }
   return [191,185,169];
 }
 if(k===0&&y>1.58&&z>.10){
   // Deliberate painted value groups informed by the existing HUD portrait.
   let front=smooth(.105,.151,z);
   let orbital=bell(y,1.740,.011)*bell(ax,.034,.022)*front;
   let cheek=bell(y,1.698,.015)*bell(ax,.048,.023)*front;
   let lowerCheek=bell(y,1.674,.021)*bell(ax,.052,.021)*front;
   let bridge=bell(ax,0,.012)*bell(y,1.714,.032)*front;
   let jaw=bell(y,1.616,.014)*smooth(.022,.047,ax)*front;
   rgb=mix(rgb,[130,82,61],orbital*.37+lowerCheek*.15);
   rgb=mix(rgb,[241,183,141],cheek*.24+bridge*.31);
   rgb=mix(rgb,[151,97,75],jaw*.22);

   let lipWidth=.0208,lipEdge=1-smooth(.78,1,ax/lipWidth),center=1.6596+.0015*(ax/lipWidth)**2;
   let upper=bell(y,center+.0035,.0030)*lipEdge,lower=bell(y,center-.0052,.0040)*lipEdge;
   let lipFront=smooth(.145,.158,z);
   rgb=mix(rgb,[165,100,87],upper*.73*lipFront);
   rgb=mix(rgb,[194,128,111],lower*.76*lipFront);
   rgb=mix(rgb,[76,43,40],bell(y,center,.0013)*lipEdge*lipFront*.66);
   let browY=1.753+.001*bell(ax,.032,.016)-.0015*smooth(.035,.062,ax);
   let brow=bell(y,browY,.0041)*smooth(.012,.019,ax)*(1-smooth(.052,.064,ax))*smooth(.11,.139,z);
   rgb=mix(rgb,[54,35,26],brow*.94);
   let stubble=bell(y,1.625,.017)*smooth(.13,.15,z)*smooth(.018,.035,ax);
   rgb=mix(rgb,[115,91,77],stubble*.22);
   let under=bell(y,1.721,.006)*bell(ax,.034,.018)*smooth(.12,.145,z);
   rgb=mix(rgb,[126,86,69],under*.22);
 }
 if(k===1&&y<.90){
   let l=(rgb[0]+rgb[1]+rgb[2])/3,v=cl(l,25,69);
   return [v*.96,v*.97,v*1.03];
 }
 if(k===3){let l=cl((rgb[0]+rgb[1]+rgb[2])/3,12,66);return [l*.92,l*.94,l]}

 // Fitted shirt UV island, identified from front-surface intersections.
 if(k===1){
   let shirtIsland=u>=.335&&u<=.481&&v>=.028&&v<=.195;
   let frontShirt=shirtIsland&&y>1.365&&y<1.625&&z>.023&&ax<.104;
   let rearCollar=y>1.56&&y<1.613&&ax<.079&&z<.025&&u>=.10&&u<=.22&&v<.18;
   if(frontShirt){
     let knotWidth=y>1.497&&y<1.548?(.021-.19*Math.abs(y-1.522)):0;
     let bladeWidth=y>=1.365&&y<=1.500?.014+.021*(1.500-y):0;
     if(ax<Math.max(knotWidth,bladeWidth))return [21,22,25];
     return [235,234,229];
   }
   if(rearCollar)return [235,234,229];
   if(shirtIsland&&y<=1.365&&z>.07&&ax<.045)return [49,49,54];
   if(y>1.44&&y<1.63&&ax<.12&&z>.025&&(rgb[0]+rgb[1]+rgb[2])/3>120)return [235,234,229];
 }

 return rgb;
}


const tex=[null,null,null,null],states=['custom','loading','loading','loading'];
let revision=0, enabled=true, actors=[];
function pose(x,y,z){
 const a=Math.abs(x),side=Math.sign(x),clamp=cl;
 // Static preview pose, not a skeletal rig. Shared deformation for garment and hand.
 if(y<.98||y>1.61||a<.175)return [x,y,z];
 const t=clamp((a-.175)/.11),w=t*t*(3-2*t),ang=.60*w,dx=a-.207,dy=y-1.49;
 return [side*(.207+dx*Math.cos(ang)+dy*Math.sin(ang)),1.49-dx*Math.sin(ang)+dy*Math.cos(ang),z];
}
function identity(x,y,z){
 const ax=Math.abs(x),bell=(x,c,r)=>Math.exp(-(((x-c)/r)**2));
 // Local head-only deformation. Eyes, ears, hairline and neck are preserved.
 if(y<1.59||y>1.78||z<.075)return [x,y,z];
 let front=cl((z-.075)/.055),jaw=bell(y,1.625,.025)*front;
 let brow=bell(y,1.756,.009)*bell(ax,.035,.022)*front;
 let nose=bell(ax,0,.013)*bell(y,1.704,.026)*front;
 let chin=bell(ax,0,.030)*bell(y,1.616,.012)*front;
 let cheek=bell(ax,.047,.018)*bell(y,1.690,.019)*front;
 return [x*(1+.055*jaw-.025*cheek),y-.0025*brow,z+.007*nose+.005*chin+.0035*brow+.002*cheek];
}
const meshes=MH2_DATA.map((o,meshIndex)=>{
 const V=Float32Array.from(new Int16Array(bytes(o.p).buffer),n=>n/10000),I=new Uint16Array(bytes(o.i).buffer),U=bytes(o.u),A=bytes(o.m);
 // Spatial vertex clustering only for this performance test; keep original source asset.
 let groups=new Map(),map=new Uint32Array(V.length/3),sums=[],P=[],orig=[];
 for(let i=0;i<V.length;i+=3){
  let x=V[i],y=V[i+1],z=V[i+2],cell=y>1.57?.004:y>1.45?.009:.016;
  let key=[cell,Math.round(x/cell),Math.round(y/cell),Math.round(z/cell)].join(','),j=groups.get(key);
  if(j===undefined){j=sums.length;groups.set(key,j);sums.push([0,0,0,0]);}
  let q=sums[j];q[0]+=x;q[1]+=y;q[2]+=z;q[3]++;map[i/3]=j;
 }
 for(let q of sums){let p=q.slice(0,3).map(v=>v/q[3]);orig.push(...p);P.push(...pose(...(meshIndex===0?identity(...p):p)))}
 const faces=[],N=new Float32Array(P.length);
 for(let t=0;t<I.length;t+=3){let ids=[map[I[t]],map[I[t+1]],map[I[t+2]]];if(new Set(ids).size<3)continue;
  let [a,b,c]=ids.map(i=>i*3),ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2],n=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];if(Math.hypot(...n)<1e-10)continue;
  for(let j of [a,b,c])for(let k=0;k<3;k++)N[j+k]+=n[k];
  faces.push({ids,k:A[t/3],uv:[0,1,2].map(j=>[U[t*2+j*2]/255,U[t*2+j*2+1]/255])});
 }
 for(let i=0;i<N.length;i+=3){let n=Math.hypot(N[i],N[i+1],N[i+2])||1;for(let j=0;j<3;j++)N[i+j]/=n;}
 return {P,orig,N,faces};
});
function load(){MH2_PROVENANCE.textures.forEach((url,k)=>{if(k===0)return;let im=new Image();im.crossOrigin='anonymous';im.onload=()=>{try{let c=document.createElement('canvas');c.width=c.height=512;let x=c.getContext('2d');x.drawImage(im,0,0,512,512);tex[k]=x.getImageData(0,0,512,512).data;if(k===2)cleanHair(tex[k]);states[k]='OK'}catch(e){states[k]='fallback'}revision++};im.onerror=()=>{states[k]='fallback';revision++};im.src=url})}
function setActors(list){actors=list;revision++}
function toggle(){enabled=!enabled;revision++;return enabled}
function material(k,x,y,z,u,v){
 let t=tex[k],rgb;if(t){let res=k===2?512:64,tx=cl(Math.floor(u*res)*512/res,0,511),ty=cl(Math.floor(v*res)*512/res,0,511),j=(ty*512+tx)*4;rgb=[t[j],t[j+1],t[j+2]];
 if(k===2){let [a,col]=sampleHair(t,u,v);if(a<.55)return null;rgb=[col[0]*.83+9,col[1]*.65+5,col[2]*.52+3]}
 if(k===1){let l=(rgb[0]+rgb[1]+rgb[2])/3;if(l<120)rgb=[l*.86+12,l*.87+13,l*.93+14]}}
 else rgb=fallback(k,x,y,z);
 return detail(k,x,y,z,rgb,u,v);
}
function draw({W,H,pixels,depth,player,eye,unit,level,sampleLight}){
 if(!enabled||level!==1)return 0;let count=0,fx=Math.cos(player.angle),fy=Math.sin(player.angle),cp=Math.cos(player.pitch),sp=Math.sin(player.pitch);
 const focal=W/(2*.66),near=.045;
 // Project and rasterize actual mesh triangles into the existing B1 depth buffer.
 function vertex(x,y,z){let dx=x-player.x,dy=y-player.y,dz=z-eye,f=dx*fx+dy*fy;return [-dx*fy+dy*fx,-f*sp+dz*cp,f*cp+dz*sp]}
 function project(v){return [W*.5+focal*v[0]/v[2],H*.5-H*v[1]/v[2]]}
 function clip(poly){let result=[];for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length],ina=a[2]>=near,inb=b[2]>=near;if(ina)result.push(a);if(ina!==inb){let t=(near-a[2])/(b[2]-a[2]);result.push(a.map((v,j)=>v+(b[j]-v)*t))}}return result}
 function raster(a,b,c,k,L,dist){let pa=project(a),pb=project(b),pc=project(c),ax=pa[0],ay=pa[1],bx=pb[0],by=pb[1],cx=pc[0],cy=pc[1],area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<.0001)return;
  let x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(H-1,Math.ceil(Math.max(ay,by,cy)));if(x0>x1||y0>y1)return;
  let ia=1/a[2],ib=1/b[2],ic=1/c[2];
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let X=x+.5,Y=y+.5,p=((bx-X)*(cy-Y)-(by-Y)*(cx-X))/area,q=((cx-X)*(ay-Y)-(cy-Y)*(ax-X))/area,r=1-p-q;if(Math.min(p,q,r)<-1e-5)continue;
   let wa=p*ia,wb=q*ib,wc=r*ic,iz=wa+wb+wc,z=1/iz,i=y*W+x;if(z>=depth[i])continue;
   let get=j=>(wa*a[j]+wb*b[j]+wc*c[j])*z;
   let rgb=material(k,get(3),get(4),get(5),get(6),get(7));if(!rgb)continue;
   let normal=Math.round(cl(get(8),.4,1)*6)/6;
   if(k===1&&rgb[0]>200&&rgb[1]>200)normal=.93;
   // Skin palette is matched to first-person artwork while retaining scene shadows.
   for(let j=0;j<3;j++){
     let illumination=L[j]*dist*normal;
     if(k===0)illumination=cl(illumination*1.13,0,1.04);
     pixels[i*4+j]=cl(rgb[j]*illumination,0,255);
   }
   pixels[i*4+3]=255;depth[i]=z;count++;
  }
 }
 for(let actor of actors){
  let dx=actor.x-player.x,dy=actor.y-player.y,range=Math.hypot(dx,dy),f=dx*fx+dy*fy,rr=-dx*fy+dy*fx;
  if(range>8||f<-.4||Math.abs(rr)>Math.max(0,f)*1.2+.65)continue;
  let co=Math.cos(actor.angle),si=Math.sin(actor.angle),L=Array.from(sampleLight(actor.x,actor.y,.52)),dist=Math.max(.70,1/(1+range*.035));
  for(let m of meshes){
   let projected=new Array(m.P.length/3),normals=new Float32Array(projected.length);
   for(let i=0;i<projected.length;i++){let j=i*3,x=m.P[j]/unit,y=m.P[j+1]/unit,z=m.P[j+2]/unit;
    projected[i]=vertex(actor.x-si*x+co*z,actor.y+co*x+si*z,y);
    let nx=m.N[j],ny=m.N[j+1],nz=m.N[j+2];normals[i]=.55+.45*Math.max(0,-.28*nx+.83*ny+.48*nz);
   }
   for(let face of m.faces){
    let a=projected[face.ids[0]],b=projected[face.ids[1]],c=projected[face.ids[2]];if(Math.max(a[2],b[2],c[2])<near)continue;
    let poly=face.ids.map((id,j)=>{let k=id*3;return [...projected[id],m.orig[k],m.orig[k+1],m.orig[k+2],...face.uv[j],normals[id]]});
    if(Math.min(a[2],b[2],c[2])<near)poly=clip(poly);
    for(let j=1;j<poly.length-1;j++)raster(poly[0],poly[j],poly[j+1],face.k,L,dist);
   }
  }
 }
 return count;
}
return {draw,load,setActors,toggle,pose,identity,material,get revision(){return revision},get enabled(){return enabled},get actors(){return actors},get triangles(){return meshes.reduce((a,m)=>a+m.faces.length,0)},get states(){return states.slice()}};
})();
