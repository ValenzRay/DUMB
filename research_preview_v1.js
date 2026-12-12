// D04.1B.2B.1 — Research assistant, original MakeHuman female mesh and independent garments.
const ResearchPreview=(()=>{
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),o=RESEARCH_MH_DATA[0],src=Float32Array.from(new Int16Array(bytes(o.p).buffer),n=>n/10000),faces=new Uint16Array(bytes(o.i).buffer),mats=bytes(o.m);
function smooth(a,b,x){let t=cl((x-a)/(b-a));return t*t*(3-2*t)}
const pts=Array.from({length:src.length/3},(_,i)=>Array.from(src.slice(i*3,i*3+3))),adj=pts.map(()=>new Set()),baseN=pts.map(()=>[0,0,0]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],sub=(a,b)=>a.map((v,i)=>v-b[i]),unit=a=>{let n=Math.hypot(...a)||1;return a.map(v=>v/n)};
for(let t=0;t<faces.length;t+=3){let ids=Array.from(faces.slice(t,t+3)),[a,b,c]=ids,n=cross(sub(pts[b],pts[a]),sub(pts[c],pts[a]));for(let i of ids){for(let j of ids)if(i!==j)adj[i].add(j);for(let k=0;k<3;k++)baseN[i][k]+=n[k]}}
for(let i=0;i<baseN.length;i++)baseN[i]=unit(baseN[i]);
function hand(x,y,z){return Math.abs(x)>.402&&z>.075&&y<1.14&&y>.86}
function garment(x,y,z){return y>.075&&y<1.416&&!hand(x,y,z)}
function pose(p){let [x,y,z]=p,a=Math.abs(x),sg=Math.sign(x);if(y>.84&&y<1.44&&a>.169){let ang=.51*smooth(.169,.28,a),dx=a-.182,dy=y-1.345;x=sg*(.182+dx*Math.cos(ang)+dy*Math.sin(ang));y=1.345-dx*Math.sin(ang)+dy*Math.cos(ang)}return [x,y,z]}
let sm=pts.map(p=>p.slice());for(let pass=0;pass<4;pass++){let next=sm.map((p,i)=>{if(!garment(...pts[i])||!adj[i].size)return p;let n=[0,0,0];for(let j of adj[i])for(let k=0;k<3;k++)n[k]+=sm[j][k]/adj[i].size;return p.map((v,k)=>v*.58+n[k]*.42)});sm=next}
let pp=[],rr=[],ii=[],mm=[],lookup=new Map();
function vert(p,rest=p){let i=pp.length/3;pp.push(...p);rr.push(...rest);return i}
function tri(a,b,c,k){if(new Set([a,b,c]).size===3){ii.push(a,b,c);mm.push(k)}}
function quad(a,b,c,d,k){tri(a,b,c,k);tri(a,c,d,k)}
function bodyVert(i,k){let key=i+':'+k;if(lookup.has(key))return lookup.get(key);let p=pts[i],q=p.slice();if(k===1||k===6||k===7){q=sm[i].map((v,j)=>v+baseN[i][j]*(k===1?.018:k===6?.009:.012));}if(k===2){q=q.map((v,j)=>v+baseN[i][j]*.009)}let n=vert(pose(q),p);lookup.set(key,n);return n}
function hair(x,y,z){return y>1.52&&(z<.02||y>1.632-.012*Math.cos(x*26)||Math.abs(x)>.057&&z<.056)}
for(let t=0;t<faces.length;t+=3){let ids=Array.from(faces.slice(t,t+3)),c=[0,0,0];for(let j of ids)for(let k=0;k<3;k++)c[k]+=pts[j][k]/3;let [x,y,z]=c,k=mats[t/3]===4?4:0;
 if(k!==4){if(y<.075)continue;if(garment(x,y,z)){if(y<.88)k=6;else k=1;}else if(hair(x,y,z))k=2}
 tri(...ids.map(i=>bodyVert(i,k)),k)}
// Tailored lab coat skirt: open front, layered over slacks; flared below the waist.
const bell=(v,c,r)=>Math.exp(-(((v-c)/r)**2));
let coat=[];
for(let [y,w,front,back] of [[1.025,.159,.128,-.114],[.95,.189,.145,-.151],[.85,.239,.149,-.180],[.75,.242,.151,-.170],[.655,.239,.145,-.145]]){
 let row=[];for(let j=0;j<=28;j++){let a=.24+(Math.PI*2-.48)*j/28;let si=Math.sin(a),co=Math.cos(a),x=w*Math.sign(si)*Math.pow(Math.abs(si),.58),z=Math.sign(co)*Math.pow(Math.abs(co),.66)*(co>0?front:-back);row.push(vert([x,y,z]));}coat.push(row)}
for(let r=0;r<coat.length-1;r++)for(let j=0;j<28;j++)quad(coat[r][j],coat[r+1][j],coat[r+1][j+1],coat[r][j+1],1);
// Coat lapels follow the actual torso surface, and visible blouse remains opaque.
function front(x,y){let b=-Infinity;for(let p of pts)if(Math.abs(p[0]-x)<.023&&Math.abs(p[1]-y)<.026)b=Math.max(b,p[2]);return Number.isFinite(b)?b+.024:.10}
function panel(points,k,offset=.007){let a=points.map(([x,y])=>vert([x,y,front(x,y)+offset],[x,y,front(x,y)]));for(let i=1;i<a.length-1;i++)tri(a[0],a[i],a[i+1],k)}
// Lapels are painted onto the continuous upper coat shell, avoiding protruding flat panels.
function box(x0,y0,z0,x1,y1,z1,k){let a=vert([x0,y0,z0]),b=vert([x1,y0,z0]),c=vert([x1,y1,z0]),d=vert([x0,y1,z0]),e=vert([x0,y0,z1]),f=vert([x1,y0,z1]),g=vert([x1,y1,z1]),h=vert([x0,y1,z1]);quad(a,d,c,b,k);quad(e,f,g,h,k);quad(a,b,f,e,k);quad(d,h,g,c,k);quad(a,e,h,d,k);quad(b,c,g,f,k)}
let z=front(.083,1.24);box(.047,1.213,z-.006,.114,1.273,z+.004,9);box(.069,1.27,z,.090,1.288,z+.006,10);
// Pocket details are painted on the continuous skirt.
// Low-profile closed-toe flats, fully modeled.
function shoe(side){let cx=side*.142,n=14,rows=[];for(let [y,w,b,f] of [[.002,.081,-.078,.166],[.018,.083,-.081,.168],[.043,.080,-.078,.159],[.069,.061,-.065,.106],[.102,.047,-.053,.037]]){let q=(b+f)/2,r=(f-b)/2;rows.push(Array.from({length:n},(_,i)=>{let a=i*Math.PI*2/n;return vert([cx+w*Math.sin(a),y,q+r*Math.cos(a)])}))}for(let j=0;j<rows.length-1;j++)for(let i=0;i<n;i++)quad(rows[j][i],rows[j+1][i],rows[j+1][(i+1)%n],rows[j][(i+1)%n],j===0?5:3);let top=vert([cx,.102,0]),bottom=vert([cx,.002,0]);for(let i=0;i<n;i++){tri(top,rows.at(-1)[i],rows.at(-1)[(i+1)%n],3);tri(bottom,rows[0][(i+1)%n],rows[0][i],5)}}shoe(-1);shoe(1);
// Long red hair: sculpted rear cap, tapered layered sections reaching shoulder blades.
function strand(cx,cy,cz,dx,dy,dz,w,k){let rows=[];for(let j=0;j<=7;j++){let t=j/7,rx=cx+dx*t+.014*Math.sin(t*5+cx*20),ry=cy+dy*t,rz=cz+dz*t-.012*Math.sin(t*3),r=w*(.85+.25*Math.sin(t*3))*(1-.76*t*t);rows.push(Array.from({length:8},(_,i)=>{let a=i*Math.PI/4;return vert([rx+r*Math.cos(a),ry,rz+r*.64*Math.sin(a)])}))}for(let j=0;j<rows.length-1;j++)for(let i=0;i<8;i++)quad(rows[j][i],rows[j+1][i],rows[j+1][(i+1)%8],rows[j][(i+1)%8],k);let tip=vert([cx+dx,cy+dy-.011,cz+dz]);for(let i=0;i<8;i++)tri(rows.at(-1)[i],rows.at(-1)[(i+1)%8],tip,k)}
for(let i=0;i<9;i++){let x=(i-4)*.018;strand(x,1.625,-.067-Math.abs(x)*.13,x*.4,-.40+.026*Math.cos(i*1.2),-.055,.030,2)}
for(let s of [-1,1]){strand(s*.068,1.60,-.015,s*.035,-.33,.01,.026,2);strand(s*.061,1.643,.018,s*.028,-.245,.021,.023,11)}
// Rectangular glasses: actual thin frame bars and temple arms; no opaque lenses.
for(let s of [-1,1]){let a=s*.0305-.025,b=s*.0305+.025,y=1.568,zz=.099;box(a,y-.017,zz,b,y-.013,zz+.004,10);box(a,y+.013,zz,b,y+.017,zz+.004,10);box(a,y-.013,zz,a+.0035,y+.013,zz+.004,10);box(b-.0035,y-.013,zz,b,y+.013,zz+.004,10);let x=s*.057;box(x-.002,1.566,-.058,x+.002,1.570,.101,10)}
box(-.008,1.568,.103,.008,1.573,.107,10);
const P=Float32Array.from(pp),raw=Float32Array.from(rr),idx=Uint16Array.from(ii),mat=Uint8Array.from(mm),N=new Float32Array(P.length);
for(let t=0;t<idx.length;t+=3){let a=idx[t]*3,b=idx[t+1]*3,c=idx[t+2]*3,n=cross(sub(Array.from(P.slice(b,b+3)),Array.from(P.slice(a,a+3))),sub(Array.from(P.slice(c,c+3)),Array.from(P.slice(a,a+3))));for(let j of [a,b,c])for(let k=0;k<3;k++)N[j+k]+=n[k]}
for(let i=0;i<N.length;i+=3)N.set(unit(Array.from(N.slice(i,i+3))),i);
const hash=(x,y,z)=>{let n=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return n-Math.floor(n)},mix=(v,w,t)=>v.map((n,i)=>n*(1-t)+w[i]*t);
function material(k,x,y,z){let a=Math.abs(x),noise=hash(Math.floor(x/.007),Math.floor(y/.007),Math.floor(z/.007))-.5;
 if(k===4){let r=Math.hypot(a-.030, y-1.568);return z>.075&&r<.009?(r<.0045?[30,30,26]:[74,110,87]):[187,184,177]}
 if(k===2||k===11){let t=hash(Math.floor(x/.006),Math.floor(y/.018),Math.floor(z/.006));return k===2?[111+35*t,43+21*t,21+13*t]:[133+30*t,56+19*t,25+10*t]}
 if(k===3||k===5)return [26+noise*12,27+noise*12,30+noise*12];
 if(k===10)return [37,38,39];if(k===9)return y>1.253?[181,184,178]:Math.floor(y/.007)%2?[80,94,99]:[175,180,171];
 if(k===1||k===8){let f=.97+.035*Math.cos(y*62+x*22),front=z>.025;if(front&&y>1.025&&y<1.415){let w=.027+.018*smooth(1.10,1.39,y);if(a<w)return [103+noise*10,119+noise*10,112+noise*10];if(y>1.18&&a<w+.025&&a>w+.016)f*=.89;}if(front&&y>.81&&y<.94&&a>.08&&a<.155&&y>.925)f*=.83;return [221*f+noise*9,221*f+noise*9,213*f+noise*9].map(v=>v*(k===8?.88:1))}
 if(k===6)return [53+noise*10,56+noise*10,63+noise*10];
 if(k===7)return [103+noise*10,119+noise*10,112+noise*10];
 let rgb=[215,170,142],f=smooth(.055,.10,z);if(y>1.44){rgb=mix(rgb,[132,94,82],bell(y,1.567,.011)*bell(a,.030,.023)*f*.30);rgb=mix(rgb,[104,48,29],bell(y,1.586,.004)*bell(a,.033,.021)*f*.80);rgb=mix(rgb,[204,127,118],bell(y,1.535,.016)*bell(a,.043,.019)*f*.26);rgb=mix(rgb,[151,81,80],bell(y,1.503,.004)*bell(a,0,.022)*f*.72)}return rgb.map(v=>v+noise*7)
}
function render(W,H,yaw=0,zoom=1){let pixels=new Uint8ClampedArray(W*H*4),depth=new Float32Array(W*H);depth.fill(Infinity);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let i=(y*W+x)*4,v=27+16*(1-y/H);pixels.set([v,v+2,v+3,255],i)}
 const sn=Math.sin(yaw),cs=Math.cos(yaw),d=3.3/zoom,f=H*1.43,center=zoom>1.4?1.53:.84,pr=[];
 for(let i=0;i<P.length;i+=3){let x=P[i],y=P[i+1]-center,z=P[i+2],xx=x*cs-z*sn,dep=d-(x*sn+z*cs);pr.push([W*.5+f*xx/dep,H*.5-f*y/dep,dep])}
 for(let t=0;t<idx.length;t+=3){let a=idx[t],b=idx[t+1],c=idx[t+2],pa=pr[a],pb=pr[b],pc=pr[c],area=(pb[0]-pa[0])*(pc[1]-pa[1])-(pb[1]-pa[1])*(pc[0]-pa[0]);if(Math.abs(area)<.001)continue;
 let x0=Math.max(0,Math.floor(Math.min(pa[0],pb[0],pc[0]))),x1=Math.min(W-1,Math.ceil(Math.max(pa[0],pb[0],pc[0]))),y0=Math.max(0,Math.floor(Math.min(pa[1],pb[1],pc[1]))),y1=Math.min(H-1,Math.ceil(Math.max(pa[1],pb[1],pc[1])));if(x0>x1||y0>y1)continue;let k=mat[t/3];
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let X=x+.5,Y=y+.5,u=((pb[0]-X)*(pc[1]-Y)-(pb[1]-Y)*(pc[0]-X))/area,v=((pc[0]-X)*(pa[1]-Y)-(pc[1]-Y)*(pa[0]-X))/area,w=1-u-v;if(Math.min(u,v,w)<-1e-5)continue;let A=u/pa[2],B=v/pb[2],C=w/pc[2],dep=1/(A+B+C),i=y*W+x;if(dep>=depth[i])continue;const get=(arr,j)=>(arr[a*3+j]*A+arr[b*3+j]*B+arr[c*3+j]*C)*dep;let nx=get(N,0),ny=get(N,1),nz=get(N,2),normal=cl(.65+.37*(nx*(-.35)+ny*.58+nz*.68),.42,1.08);normal=Math.round(normal*9)/9;let rgb=material(k,get(raw,0),get(raw,1),get(raw,2));for(let j=0;j<3;j++)pixels[i*4+j]=cl(rgb[j]*normal,0,255);depth[i]=dep}
 }return{pixels,depth}}
return{render,vertices:P.length/3,triangles:idx.length/3,materialCounts:Array.from({length:12},(_,k)=>mat.filter(m=>m===k).length),maxIndex:Math.max(...idx)};
})();