// D04.1B.2C.1: independent security officer uniform and accessories.
// Standalone asset study; preserves the original MakeHuman morph data.
const SecurityPreview=(()=>{
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),o=SECURITY_MH_DATA[0],src=Float32Array.from(new Int16Array(bytes(o.p).buffer),n=>n/10000),faces=new Uint16Array(bytes(o.i).buffer),mats=bytes(o.m);
function smooth(a,b,x){let t=cl((x-a)/(b-a));return t*t*(3-2*t)}
const pts=Array.from({length:src.length/3},(_,i)=>Array.from(src.slice(i*3,i*3+3))),adj=pts.map(()=>new Set()),baseN=pts.map(()=>[0,0,0]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],sub=(a,b)=>a.map((v,i)=>v-b[i]),unit=a=>{let n=Math.hypot(...a)||1;return a.map(v=>v/n)};
for(let t=0;t<faces.length;t+=3){let ids=Array.from(faces.slice(t,t+3)),[a,b,c]=ids,n=cross(sub(pts[b],pts[a]),sub(pts[c],pts[a]));for(let i of ids){for(let j of ids)if(i!==j)adj[i].add(j);for(let k=0;k<3;k++)baseN[i][k]+=n[k]}}
for(let i=0;i<baseN.length;i++)baseN[i]=unit(baseN[i]);
function hand(x,y,z){return Math.abs(x)>.455&&z>.105&&y<1.25&&y>.98}
function garment(x,y,z){return y>.125&&y<1.60&&!hand(x,y,z)}
function hair(x,y,z){let a=Math.abs(x);return y>1.71&&(z<.014||y>1.795-.008*Math.cos(x*29)||a>.066&&z<.05&&y>1.745)}
// Relaxed arm stance, identical transform for fabric and exposed body.
function pose(p){let [x,y,z]=p,a=Math.abs(x),sg=Math.sign(x);if(y>.96&&y<1.61&&a>.184){let ang=.48*smooth(.184,.30,a),dx=a-.198,dy=y-1.485;x=sg*(.198+dx*Math.cos(ang)+dy*Math.sin(ang));y=1.485-dx*Math.sin(ang)+dy*Math.cos(ang)}return [x,y,z]}
let sm=pts.map(p=>p.slice());for(let pass=0;pass<5;pass++){let next=sm.map((p,i)=>{if(!garment(...pts[i])||!adj[i].size)return p;let n=[0,0,0];for(let j of adj[i])for(let k=0;k<3;k++)n[k]+=sm[j][k]/adj[i].size;return p.map((v,k)=>v*.53+n[k]*.47)});sm=next}
let pp=[],rr=[],ii=[],mm=[],lookup=new Map();
function vert(p,rest=p){let i=pp.length/3;pp.push(...p);rr.push(...rest);return i}
function tri(a,b,c,k){if(new Set([a,b,c]).size===3){ii.push(a,b,c);mm.push(k)}}
function quad(a,b,c,d,k){tri(a,b,c,k);tri(a,c,d,k)}
function bodyVert(i,kind){const key=i+':'+kind;if(lookup.has(key))return lookup.get(key);let p=pts[i],q=p.slice();
 if(kind===1){q=sm[i].map((v,k)=>v+baseN[i][k]*(p[1]>.95?.016:.022));if(p[1]>.9&&p[1]<1.47&&Math.abs(p[0])<.25){q[0]*=1.04;q[2]*=1.06}}
 if(kind===2){q=p.map((v,k)=>v+baseN[i][k]*(.003+.003*smooth(1.74,1.85,p[1])));q[1]+=.001}
 const j=vert(pose(q),p);lookup.set(key,j);return j}
for(let t=0;t<faces.length;t+=3){let ids=Array.from(faces.slice(t,t+3)),c=[0,0,0];for(let j of ids)for(let k=0;k<3;k++)c[k]+=pts[j][k]/3;let [x,y,z]=c,k=mats[t/3]===4?4:0;
 if(k!==4){if(y<.125)continue;if(garment(x,y,z))k=1;else if(hair(x,y,z))k=2}
 tri(...ids.map(i=>bodyVert(i,k)),k)}
// Fully modeled low-poly boots: tapered rings, toe box, thick tread; independently generated.
function ringBoot(side){let cx=side*.207;const rings=[
 [.004,.095,-.091,.183],[.031,.098,-.094,.190],[.056,.096,-.091,.185],[.086,.083,-.085,.163],[.119,.069,-.078,.085],[.210,.070,-.080,.050]
 ],n=12,rs=[];
 for(let [y,w,back,front] of rings){let center=(back+front)/2,r=(front-back)/2;rs.push(Array.from({length:n},(_,i)=>{let a=2*Math.PI*i/n;return vert([cx+w*Math.sin(a),y,center+r*Math.cos(a)])}))}
 for(let k=0;k<rs.length-1;k++)for(let i=0;i<n;i++){let j=(i+1)%n;quad(rs[k][i],rs[k+1][i],rs[k+1][j],rs[k][j],k===0?5:3)}
 let bot=vert([cx,.004,.04]),top=vert([cx,.210,-.012]);for(let i=0;i<n;i++){let j=(i+1)%n;tri(bot,rs[0][j],rs[0][i],5);tri(top,rs.at(-1)[i],rs.at(-1)[j],3)}
}
ringBoot(-1);ringBoot(1);
// Cropped hair follows the scalp closely; no long hair tufts.
function box(x0,y0,z0,x1,y1,z1,k){let a=vert([x0,y0,z0]),b=vert([x1,y0,z0]),c=vert([x1,y1,z0]),d=vert([x0,y1,z0]),e=vert([x0,y0,z1]),f=vert([x1,y0,z1]),g=vert([x1,y1,z1]),h=vert([x0,y1,z1]);quad(a,d,c,b,k);quad(e,f,g,h,k);quad(a,b,f,e,k);quad(d,h,g,c,k);quad(a,e,h,d,k);quad(b,c,g,f,k)}
// Chest surfaces follow the body's actual front envelope.
function front(x,y){let best=-Infinity;for(let p of pts)if(Math.abs(p[0]-x)<.025&&Math.abs(p[1]-y)<.035&&Math.abs(p[0])<.24)best=Math.max(best,p[2]);return (Number.isFinite(best)?best:.06)+.024}
function pocket(cx,cy,w,h){let z=front(cx,cy);box(cx-w/2,cy-h/2,z-.014,cx+w/2,cy+h/2,z+.002,6);box(cx-w/2-.002,cy+h/2-.018,z-.009,cx+w/2+.002,cy+h/2+.003,z+.009,7)}
pocket(-.105,1.39,.115,.083);pocket(.105,1.39,.115,.083);
// Silver shield badge and sewn name plate, no readable personal information.
let z=front(-.106,1.49);let a=vert([-.133,1.515,z]),b=vert([-.079,1.515,z]),c=vert([-.082,1.479,z+.003]),d=vert([-.106,1.458,z+.003]),e=vert([-.130,1.479,z+.003]),f=vert([-.106,1.488,z+.010]);tri(a,b,f,8);tri(b,c,f,8);tri(c,d,f,8);tri(d,e,f,8);tri(e,a,f,8);
z=front(.105,1.473);box(.055,1.461,z-.007,.155,1.485,z+.004,8);
// Continuous duty belt: contour follows hip, matte black leather, metal buckle.
let rows=[];for(let y of [1.015,1.070]){let row=[];for(let i=0;i<40;i++){let a=i*Math.PI/20,si=Math.sin(a),co=Math.cos(a),x=.189*Math.sign(si)*Math.pow(Math.abs(si),.75),z=-.035+Math.sign(co)*Math.pow(Math.abs(co),.75)*(co>0?.138:.121);row.push(vert([x,y,z]));}rows.push(row)}
for(let i=0;i<40;i++)quad(rows[0][i],rows[1][i],rows[1][(i+1)%40],rows[0][(i+1)%40],9);
z=front(0,1.042);box(-.034,1.016,z-.008,.034,1.069,z+.015,8);
// Utility belt with closed pouches, radio and empty holster (no usable firearm).
box(-.225,.919,-.023,-.161,1.086,.072,9);box(-.229,1.058,-.029,-.156,1.094,.078,10);
box(.158,.924,-.048,.228,1.075,.048,9);box(.158,1.051,-.048,.229,1.086,.05,10);
box(.169,1.078,-.056,.193,1.207,-.032,10);box(-.193,.853,-.075,-.125,1.019,-.012,9);
const P=Float32Array.from(pp),raw=Float32Array.from(rr),idx=Uint16Array.from(ii),mat=Uint8Array.from(mm),N=new Float32Array(P.length);
for(let t=0;t<idx.length;t+=3){let a=idx[t]*3,b=idx[t+1]*3,c=idx[t+2]*3,n=cross(sub(Array.from(P.slice(b,b+3)),Array.from(P.slice(a,a+3))),sub(Array.from(P.slice(c,c+3)),Array.from(P.slice(a,a+3))));for(let j of [a,b,c])for(let k=0;k<3;k++)N[j+k]+=n[k]}
for(let i=0;i<N.length;i+=3)N.set(unit(Array.from(N.slice(i,i+3))),i);
const bell=(v,c,r)=>Math.exp(-(((v-c)/r)**2)),mix=(v,w,t)=>v.map((n,i)=>n*(1-t)+w[i]*t),hash=(x,y,z)=>{let n=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return n-Math.floor(n)};
function material(k,x,y,z){let a=Math.abs(x),noise=hash(Math.floor(x/.008),Math.floor(y/.008),Math.floor(z/.008))-.5;
 if(k===4){let r=Math.hypot(a-.0305,y-1.738);return z>.084&&r<.009?(r<.0045?[24,22,20]:[67,49,34]):[169,161,149]}
 if(k===2){let h=hash(Math.floor(x/.004),Math.floor(y/.005),Math.floor(z/.004));return [24+18*h,21+16*h,18+14*h]}
 if(k===3||k===5){let laces=z>.065&&y>.065&&y<.145&&Math.abs(a-.207)<.037&&Math.floor(y/.012)%2===0;return laces?[18,19,21]:[31+noise*14,32+noise*14,34+noise*14]}
 if(k>=6){if(k===6)return [34+noise*9,43+noise*9,58+noise*9];if(k===7)return [47,56,69];if(k===8)return [158+noise*32,157+noise*32,146+noise*30];if(k===9)return [22+noise*8,24+noise*8,27+noise*8];return [47,49,50]}
 if(k===1){let rgb=y<1.04?[35,39,47]:[40,50,67],front=smooth(.025,.065,z),f=1;
 if(front>.6&&y>1.09&&y<1.535&&a<.006)rgb=[25,29,35];
 if(y>1.49&&y<1.59&&a<.065&&front>.55)rgb=[28,34,45];
 if(y>1.38&&y<1.48&&a>.19&&a<.28)rgb=[72,78,85];
 if(y>1.02&&y<1.076&&a<.20)rgb=[22,24,27];
 // restrained old stain on his left lower ribs; no graphic exposed injury
 let stain=bell(y,1.17,.086)*bell(x,-.135,.075)*smooth(-.05,.065,z)*(.68+.32*hash(Math.floor(x/.018),Math.floor(y/.02),0));
 rgb=mix(rgb,[65,30,32],Math.min(1,stain*1.2));
 f*=.96+.04*Math.cos(y*68+x*32);return rgb.map(v=>v*f+noise*12)}
 let rgb=[121,80,55],front=smooth(.055,.105,z);if(y>1.61){let eye=bell(y,1.737,.012)*bell(a,.031,.023)*front,brow=bell(y,1.753,.005)*bell(a,.033,.024)*front,cheek=bell(y,1.710,.018)*bell(a,.047,.02)*front,lip=bell(y,1.667,.006)*bell(a,0,.025)*front,stubble=bell(y,1.638,.031)*front;rgb=mix(rgb,[72,45,32],eye*.40);rgb=mix(rgb,[36,26,20],brow*.65);rgb=mix(rgb,[148,103,77],cheek*.25);rgb=mix(rgb,[89,49,43],lip*.55);rgb=mix(rgb,[61,47,39],stubble*.22)}return rgb.map(v=>v+noise*6)
}
function render(W,H,yaw=0,zoom=1){let pixels=new Uint8ClampedArray(W*H*4),depth=new Float32Array(W*H);depth.fill(Infinity);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let i=(y*W+x)*4,v=27+16*(1-y/H);pixels.set([v,v+2,v+3,255],i)}
 const sn=Math.sin(yaw),cs=Math.cos(yaw),d=3.3/zoom,f=H*1.43,center=zoom>1.4?1.73:.93,pr=[];
 for(let i=0;i<P.length;i+=3){let x=P[i],y=P[i+1]-center,z=P[i+2],xx=x*cs-z*sn,dep=d-(x*sn+z*cs);pr.push([W*.5+f*xx/dep,H*.5-f*y/dep,dep])}
 for(let t=0;t<idx.length;t+=3){let a=idx[t],b=idx[t+1],c=idx[t+2],pa=pr[a],pb=pr[b],pc=pr[c],area=(pb[0]-pa[0])*(pc[1]-pa[1])-(pb[1]-pa[1])*(pc[0]-pa[0]);if(Math.abs(area)<.001)continue;
 let x0=Math.max(0,Math.floor(Math.min(pa[0],pb[0],pc[0]))),x1=Math.min(W-1,Math.ceil(Math.max(pa[0],pb[0],pc[0]))),y0=Math.max(0,Math.floor(Math.min(pa[1],pb[1],pc[1]))),y1=Math.min(H-1,Math.ceil(Math.max(pa[1],pb[1],pc[1])));if(x0>x1||y0>y1)continue;let k=mat[t/3];
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let X=x+.5,Y=y+.5,u=((pb[0]-X)*(pc[1]-Y)-(pb[1]-Y)*(pc[0]-X))/area,v=((pc[0]-X)*(pa[1]-Y)-(pc[1]-Y)*(pa[0]-X))/area,w=1-u-v;if(Math.min(u,v,w)<-1e-5)continue;let A=u/pa[2],B=v/pb[2],C=w/pc[2],dep=1/(A+B+C),i=y*W+x;if(dep>=depth[i])continue;const get=(arr,j)=>(arr[a*3+j]*A+arr[b*3+j]*B+arr[c*3+j]*C)*dep;let nx=get(N,0),ny=get(N,1),nz=get(N,2),normal=cl(.65+.37*(nx*(-.35)+ny*.58+nz*.68),.42,1.08);normal=Math.round(normal*9)/9;let rgb=material(k,get(raw,0),get(raw,1),get(raw,2));for(let j=0;j<3;j++)pixels[i*4+j]=cl(rgb[j]*normal,0,255);depth[i]=dep}
 }return{pixels,depth}}
return{render,vertices:P.length/3,triangles:idx.length/3,materialCounts:Array.from({length:14},(_,k)=>mat.filter(m=>m===k).length),maxIndex:Math.max(...idx)};
})();