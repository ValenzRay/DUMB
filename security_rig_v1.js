// D04.1B.2C.1: independent security officer uniform and accessories.
// Standalone asset study; preserves the original MakeHuman morph data.
const SecurityRig=(()=>{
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
let pp=[],rr=[],ii=[],mm=[],lookup=new Map(),tags=[],tag='body';
function vert(p,rest=p){let i=pp.length/3;pp.push(...p);rr.push(...rest);tags.push(tag);return i}
function tri(a,b,c,k){if(new Set([a,b,c]).size===3){ii.push(a,b,c);mm.push(k)}}
function quad(a,b,c,d,k){tri(a,b,c,k);tri(a,c,d,k)}
function bodyVert(i,kind){const key=i+':'+kind;if(lookup.has(key))return lookup.get(key);let p=pts[i],q=p.slice();
 if(kind===1){q=sm[i].map((v,k)=>v+baseN[i][k]*(p[1]>.95?.016:.022));if(p[1]>.9&&p[1]<1.47&&Math.abs(p[0])<.25){q[0]*=1.04;q[2]*=1.06}}
 if(kind===2){q=p.map((v,k)=>v+baseN[i][k]*(.003+.003*smooth(1.74,1.85,p[1])));q[1]+=.001}
 const j=vert(pose(q),p);lookup.set(key,j);return j}
for(let t=0;t<faces.length;t+=3){let ids=Array.from(faces.slice(t,t+3)),c=[0,0,0];for(let j of ids)for(let k=0;k<3;k++)c[k]+=pts[j][k]/3;let [x,y,z]=c,k=mats[t/3]===4?4:0;
 if(k!==4){if(y<.125)continue;if(garment(x,y,z))k=1;}
 tri(...ids.map(i=>bodyVert(i,k)),k)}
// Fully modeled low-poly boots: tapered rings, toe box, thick tread; independently generated.
function ringBoot(side){let cx=side*.207;const rings=[
 [.004,.095,-.091,.183],[.031,.098,-.094,.190],[.056,.096,-.091,.185],[.086,.083,-.085,.163],[.119,.076,-.111,.093],[.155,.079,-.115,.058],[.195,.079,-.116,.054],[.238,.082,-.122,.052],[.260,.083,-.124,.052]
 ],n=12,rs=[];
 for(let [y,w,back,front] of rings){let center=(back+front)/2,r=(front-back)/2;rs.push(Array.from({length:n},(_,i)=>{let a=2*Math.PI*i/n;return vert([cx+w*Math.sin(a),y,center+r*Math.cos(a)])}))}
 for(let k=0;k<rs.length-1;k++)for(let i=0;i<n;i++){let j=(i+1)%n;quad(rs[k][i],rs[k+1][i],rs[k+1][j],rs[k][j],k===0?5:3)}
 let bot=vert([cx,.004,.04]);for(let i=0;i<n;i++){let j=(i+1)%n;tri(bot,rs[0][j],rs[0][i],5)}
}
tag='boot';ringBoot(-1);ringBoot(1);tag='chest';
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
tag='belt';let rows=[];for(let y of [1.015,1.070]){let row=[];for(let i=0;i<40;i++){let a=i*Math.PI/20,si=Math.sin(a),co=Math.cos(a),x=.189*Math.sign(si)*Math.pow(Math.abs(si),.75),z=-.035+Math.sign(co)*Math.pow(Math.abs(co),.75)*(co>0?.138:.121);row.push(vert([x,y,z]));}rows.push(row)}
for(let i=0;i<40;i++)quad(rows[0][i],rows[1][i],rows[1][(i+1)%40],rows[0][(i+1)%40],9);
z=front(0,1.042);box(-.034,1.016,z-.008,.034,1.069,z+.015,8);
// Utility belt with closed pouches, radio and empty holster (no usable firearm).
box(-.225,.919,-.023,-.161,1.086,.072,9);box(-.229,1.058,-.029,-.156,1.094,.078,10);
box(.158,.924,-.048,.228,1.075,.048,9);box(.158,1.051,-.048,.229,1.086,.05,10);
box(.169,1.078,-.056,.193,1.207,-.032,10);box(-.193,.893,-.075,-.125,1.019,-.012,9);
const P=Float32Array.from(pp),raw=Float32Array.from(rr),idx=Uint16Array.from(ii),mat=Uint8Array.from(mm),N=new Float32Array(P.length);
for(let t=0;t<idx.length;t+=3){let a=idx[t]*3,b=idx[t+1]*3,c=idx[t+2]*3,n=cross(sub(Array.from(P.slice(b,b+3)),Array.from(P.slice(a,a+3))),sub(Array.from(P.slice(c,c+3)),Array.from(P.slice(a,a+3))));for(let j of [a,b,c])for(let k=0;k<3;k++)N[j+k]+=n[k]}
for(let i=0;i<N.length;i+=3)N.set(unit(Array.from(N.slice(i,i+3))),i);

const bones=[],B={},joints=SECURITY_MH_PROVENANCE.joints;
function bone(name,parent,p){B[name]=bones.length;bones.push({name,parent:parent===null?-1:B[parent],p})}
function jp(n){return joints['joint-'+n].slice()}
bone('root',null,[0,0,0]);bone('pelvis','root',jp('pelvis'));bone('spine','pelvis',jp('spine-3'));bone('chest','spine',jp('spine-1'));bone('neck','chest',jp('neck'));bone('head','neck',jp('head'));
for(let side of [-1,1]){let n=side<0?'L':'R',p=k=>{let q=jp('l-'+k);q[0]*=side;return q};bone(n+'clavicle','chest',[side*.077,1.48,-.027]);bone(n+'shoulder',n+'clavicle',pose(p('shoulder')));bone(n+'elbow',n+'shoulder',pose(p('elbow')));bone(n+'wrist',n+'elbow',pose(p('hand')));bone(n+'fingers',n+'wrist',pose(p('finger-2-1')));bone(n+'hip','pelvis',p('upper-leg'));bone(n+'knee',n+'hip',p('knee'));bone(n+'ankle',n+'knee',p('ankle'));}
const ident=[1,0,0,0,1,0,0,0,1],add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
function mv(a,v){return [a[0]*v[0]+a[1]*v[1]+a[2]*v[2],a[3]*v[0]+a[4]*v[1]+a[5]*v[2],a[6]*v[0]+a[7]*v[1]+a[8]*v[2]]}
function matmul(a,b){return [0,1,2].flatMap(i=>[0,1,2].map(j=>a[i*3]*b[j]+a[i*3+1]*b[j+3]+a[i*3+2]*b[j+6]))}
function rot(x=0,y=0,z=0){let a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);return matmul([e,-f,0,f,e,0,0,0,1],matmul([c,0,d,0,1,0,-d,0,c],[1,0,0,0,a,-b,0,b,a]))}
function align(a,b){let u=unit(a),v=unit(b),c=cl(dot(u,v),-1,1),[x,y,z]=cross(u,v);if(c>.999999)return ident.slice();if(c<-.999999){let n=unit(cross(u,Math.abs(u[0])<.8?[1,0,0]:[0,0,1]));return [0,1,2].flatMap(i=>[0,1,2].map(j=>2*n[i]*n[j]-(i===j?1:0)))}let f=1/(1+c);return[1-(y*y+z*z)*f,-z+x*y*f,y+x*z*f,z+x*y*f,1-(x*x+z*z)*f,-x+y*z*f,-y+x*z*f,x+y*z*f,1-(x*x+y*y)*f]}
function blend(v,levels){if(v<=levels[0][0])return [[B[levels[0][1]],1]];for(let i=1;i<levels.length;i++)if(v<=levels[i][0]){let t=smooth(levels[i-1][0],levels[i][0],v);return [[B[levels[i-1][1]],1-t],[B[levels[i][1]],t]]}return [[B[levels.at(-1)[1]],1]]}


function armWeights(x,y,z,n){let p=[Math.abs(x),y,z],sh=jp('l-shoulder'),el=jp('l-elbow'),wr=jp('l-hand'),upper=unit(sub(el,sh)),fore=unit(sub(wr,el)),u=dot(sub(p,el),upper),v=dot(sub(p,el),fore),w=dot(sub(p,wr),fore);
 if(u<-.035&&v<-.035)return [[B[n+'shoulder'],1]];if(v<.035&&w<-.045){let t=smooth(-.035,.035,(u+v)*.5);return [[B[n+'shoulder'],1-t],[B[n+'elbow'],t]]}if(w<-.025)return [[B[n+'elbow'],1]];let t=smooth(-.025,.025,w);return [[B[n+'elbow'],1-t],[B[n+'wrist'],t]]}
const weights=[];
for(let i=0;i<raw.length;i+=3){let x=raw[i],y=raw[i+1],z=raw[i+2],a=Math.abs(x),n=x<0?'L':'R',tag=tags[i/3],w;
 if(tag==='boot')w=blend(y,[[.095,n+'ankle'],[.195,n+'knee']]);
 else if(tag==='chest')w=[[B.chest,1]];
 else if(tag==='belt')w=[[B.pelvis,1]];
 else if(y<1.00&&!(a>.37&&y>.92))w=blend(y,[[.095,n+'ankle'],[.195,n+'knee'],[.53,n+'knee'],[.61,n+'hip'],[.93,n+'hip'],[1.00,'pelvis']]);
 else if(y>=1.67)w=[[B.head,1]];
 else{let torso=blend(y,[[1.00,'pelvis'],[1.16,'spine'],[1.36,'chest'],[1.51,'chest'],[1.60,'neck'],[1.67,'head']]),arm=smooth(.182,.285,a)*(1-smooth(1.51,1.60,y)),limb=armWeights(x,y,z,n);w=torso.map(([j,v])=>[j,v*(1-arm)]).concat(limb.map(([j,v])=>[j,v*arm]));}
 let sums=new Map();for(let [j,v] of w)if(v>1e-7)sums.set(j,(sums.get(j)||0)+v);let total=[...sums.values()].reduce((a,b)=>a+b,0);weights.push([...sums].map(([j,v])=>[j,v/total]));
}
function solve(T,root,mid,end,target,bend,endR){let h=B[root],k=B[mid],a=B[end],p=T[h].p,u=sub(bones[k].p,bones[h].p),v=sub(bones[a].p,bones[k].p),l1=Math.hypot(...u),l2=Math.hypot(...v),delta=sub(target,p),axis=unit(delta),dist=cl(Math.hypot(...delta),Math.abs(l1-l2)+.001,l1+l2-.00001),along=(l1*l1-l2*l2+dist*dist)/(2*dist),height=Math.sqrt(Math.max(0,l1*l1-along*along)),normal=unit(sub(bend,mul(axis,dot(bend,axis)))),kp=add(p,add(mul(axis,along),mul(normal,height))),ap=add(p,mul(axis,dist));T[h]={p,R:align(u,sub(kp,p))};T[k]={p:kp,R:align(v,sub(ap,kp))};T[a]={p:ap,R:endR||ident.slice()};}

function transforms(ms=0,speaking=false){let t=ms/1000,b=Math.sin(t*2.55)+.23*Math.sin(t*5.1),pain=smooth(4.1,4.32,t%10.4)*(1-smooth(4.48,5.12,t%10.4)),look=speaking?1:smooth(2.2,2.9,t%10.4)*(1-smooth(3.6,4.3,t%10.4));
 let A=bones.map(()=>[0,0,0]);A[B.pelvis]=[-.12,0,0];A[B.spine]=[.16+.019*b+.07*pain,0,.045];A[B.chest]=[.06+.020*b+.055*pain,0,.035];A[B.neck]=[-.05-.035*look,0,-.02];A[B.head]=[.17-.29*look+.045*pain,.16*look,.035];A[B.Lclavicle]=[.02,0,.025];A[B.Rclavicle]=[.025,0,-.025];
 let T=[];for(let i=0;i<bones.length;i++){let b=bones[i],R=rot(...A[i]),parent=b.parent;if(parent<0)T.push({p:b.p.slice(),R});else{let h=T[parent],p=add(h.p,mv(h.R,sub(b.p,bones[parent].p)));if(i===B.pelvis){p[1]=.125;p[2]=-.12;}T.push({p,R:matmul(h.R,R)})}}
 // One leg bent with sole planted, other extended along floor with heel planted.
 solve(T,'Lhip','Lknee','Lankle',[-.245,.07687,.31],[-.12,1,.18],ident.slice());
 solve(T,'Rhip','Rknee','Rankle',[.245,.099,.75],[.10,1,.02],rot(-.78,0,0));
 // Left hand continuously follows his injured lower ribs. Right rests on bent-leg side? use floor brace beside extended leg.
 const chest=T[B.spine],wound=add(chest.p,mv(chest.R,[-.188,.065,.188])),hL=sub(bones[B.Lfingers].p,bones[B.Lwrist].p),hR=sub(bones[B.Rfingers].p,bones[B.Rwrist].p);
 let rL=align(hL,unit([.94,-.08,.14]));solve(T,'Lshoulder','Lelbow','Lwrist',wound,[-1,-.55,-.12],rL);
 let target=[.29,.195,.32],rR=align(hR,unit([.10,-.33,.94]));solve(T,'Rshoulder','Relbow','Rwrist',target,[.80,-.55,-.18],rR);
 for(let n of ['L','R']){let w=T[B[n+'wrist']],h=n==='L'?hL:hR;T[B[n+'fingers']]={p:add(w.p,mv(w.R,h)),R:w.R}}
 return T;
}
function deform(ms=0,speaking=false){let T=transforms(ms,speaking),p=new Float32Array(P.length),n=new Float32Array(N.length);for(let i=0;i<weights.length;i++){let j=i*3,v=Array.from(P.slice(j,j+3)),normal=Array.from(N.slice(j,j+3));for(let [bi,w] of weights[i]){let b=bones[bi],a=T[bi],q=add(a.p,mv(a.R,sub(v,b.p))),r=mv(a.R,normal);for(let k=0;k<3;k++){p[j+k]+=q[k]*w;n[j+k]+=r[k]*w}}n.set(unit(Array.from(n.slice(j,j+3))),j)}return {p,n,T}}

const wallP=[],wallN=[],wallI=[],wallMat=[];
function boxScene(x0,y0,z0,x1,y1,z1,k){let corners=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];for(let [f,n] of [[[0,3,2,1],[0,0,-1]],[[4,5,6,7],[0,0,1]],[[0,1,5,4],[0,-1,0]],[[3,7,6,2],[0,1,0]],[[0,4,7,3],[-1,0,0]],[[1,2,6,5],[1,0,0]]]){let j=wallP.length/3;for(let a of f){wallP.push(...corners[a]);wallN.push(...n)}wallI.push(j,j+1,j+2,j,j+2,j+3);wallMat.push(k,k)}}
boxScene(-1.05,-.045,-.29,1.05,1.7,-.265,14);boxScene(-1.05,-.045,-.265,1.05,0,1.2,15);
// Flat, irregular blood pool on the floor beneath the wounded side.
const bloodP=[],bloodN=[],bloodI=[],bloodMat=[];
function puddle(cx,cz,rx,rz,seed){let j=bloodP.length/3,n=28;bloodP.push(cx,.002,cz);bloodN.push(0,1,0);for(let i=0;i<n;i++){let a=i*Math.PI*2/n,r=1+.12*Math.sin(a*5+seed)+.07*Math.sin(a*9+seed);bloodP.push(cx+rx*r*Math.cos(a),.002,cz+rz*r*Math.sin(a));bloodN.push(0,1,0)}for(let i=0;i<n;i++){bloodI.push(j,j+1+(i+1)%n,j+1+i);bloodMat.push(16)}}
puddle(-.16,.04,.35,.27,1.3);puddle(-.36,.27,.06,.04,2);puddle(-.42,.35,.028,.022,1);
function diagnostics(){let a=deform(0),finite=true,footMove=0,minY=Infinity,minZ=Infinity,seatY=Infinity;for(let t of [0,650,2600,4400,5800,9000,10400])for(let speaking of [false,true]){let b=deform(t,speaking);for(let i=0;i<weights.length;i++){let k=i*3;finite=finite&&Number.isFinite(b.p[k])&&Number.isFinite(b.p[k+1])&&Number.isFinite(b.p[k+2]);minY=Math.min(minY,b.p[k+1]);minZ=Math.min(minZ,b.p[k+2]);if(tags[i]==='boot')footMove=Math.max(footMove,Math.hypot(b.p[k]-a.p[k],b.p[k+1]-a.p[k+1],b.p[k+2]-a.p[k+2]));if(raw[k+1]>.91&&raw[k+1]<1.03&&Math.abs(raw[k])<.16)seatY=Math.min(seatY,b.p[k+1]);}}return {bones:bones.length,finite,footMove,minY,minZ,seatY,head:transforms(0)[B.head].p,ankles:[transforms(0)[B.Lankle].p,transforms(0)[B.Rankle].p]}}
const bell=(v,c,r)=>Math.exp(-(((v-c)/r)**2)),mix=(v,w,t)=>v.map((n,i)=>n*(1-t)+w[i]*t),hash=(x,y,z)=>{let n=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return n-Math.floor(n)};
function material(k,x,y,z){let a=Math.abs(x),noise=hash(Math.floor(x/.008),Math.floor(y/.008),Math.floor(z/.008))-.5;
 if(k===16){let n=hash(Math.floor(x/.022),Math.floor(z/.022),3);return [92+n*20,16+n*6,21+n*6]}if(k===14)return [89+noise*11,91+noise*11,86+noise*11];if(k===15)return [55+noise*12,59+noise*12,59+noise*12];if(k===4){let r=Math.hypot(a-.0305,y-1.738);return z>.084&&r<.009?(r<.0045?[24,22,20]:[67,49,34]):[169,161,149]}
 if(k===2){let h=hash(Math.floor(x/.004),Math.floor(y/.005),Math.floor(z/.004));return [24+18*h,21+16*h,18+14*h]}
 if(k===3||k===5){let laces=z>.065&&y>.065&&y<.145&&Math.abs(a-.207)<.037&&Math.floor(y/.012)%2===0;return laces?[18,19,21]:[31+noise*14,32+noise*14,34+noise*14]}
 if(k>=6){if(k===6)return [34+noise*9,43+noise*9,58+noise*9];if(k===7)return [47,56,69];if(k===8)return [158+noise*32,157+noise*32,146+noise*30];if(k===9)return [22+noise*8,24+noise*8,27+noise*8];return [47,49,50]}
 if(k===1){let rgb=y<1.04?[35,39,47]:[40,50,67],front=smooth(.025,.065,z),f=1;
 if(front>.6&&y>1.09&&y<1.535&&a<.006)rgb=[25,29,35];
 if(y>1.49&&y<1.59&&a<.065&&front>.55)rgb=[28,34,45];
 if(y>1.38&&y<1.48&&a>.19&&a<.28)rgb=[72,78,85];
 if(y>1.02&&y<1.076&&a<.20)rgb=[22,24,27];
 // restrained old stain on his left lower ribs; no graphic exposed injury
 let stain=(bell(y,1.19,.125)*bell(x,-.135,.111)+.45*bell(y,1.075,.12)*bell(x,-.115,.065))*smooth(-.085,.035,z)*(.68+.32*hash(Math.floor(x/.018),Math.floor(y/.02),0));
 rgb=mix(rgb,[112,25,30],Math.min(1,stain*1.35));
 f*=.96+.04*Math.cos(y*68+x*32);return rgb.map(v=>v*f+noise*12)}
 let rgb=[121,80,55],front=smooth(.055,.105,z);if(y>1.70){let edge=1.725+.055*smooth(-.06,.085,z)+.030*smooth(.055,.085,a)*(1-smooth(1.76,1.80,y));let f=smooth(edge-.008,edge+.009,y);let h=hash(Math.floor(x/.004),Math.floor(y/.005),Math.floor(z/.004));rgb=mix(rgb,[24+18*h,21+16*h,18+14*h],f);}if(y>1.61){let eye=bell(y,1.737,.012)*bell(a,.031,.023)*front,brow=bell(y,1.753,.005)*bell(a,.033,.024)*front,cheek=bell(y,1.710,.018)*bell(a,.047,.02)*front,lip=bell(y,1.667,.006)*bell(a,0,.025)*front,stubble=bell(y,1.638,.031)*front;rgb=mix(rgb,[72,45,32],eye*.40);rgb=mix(rgb,[36,26,20],brow*.65);rgb=mix(rgb,[148,103,77],cheek*.25);rgb=mix(rgb,[89,49,43],lip*.55);rgb=mix(rgb,[61,47,39],stubble*.22)}return rgb.map(v=>v+noise*6)
}
function render(W,H,yaw=0,zoom=1,ms=0,showWall=true,speaking=false){const de=deform(ms,speaking);let p0=de.p,n0=de.n,raw0=raw,idx0=idx,mat0=mat;if(showWall){let offset=p0.length/3;p0=Float32Array.from([...p0,...wallP]);n0=Float32Array.from([...n0,...wallN]);raw0=Float32Array.from([...raw,...wallP]);idx0=Uint16Array.from([...idx,...wallI.map(i=>i+offset)]);mat0=Uint8Array.from([...mat,...wallMat]);}if(showWall){let offset=p0.length/3;p0=Float32Array.from([...p0,...bloodP]);n0=Float32Array.from([...n0,...bloodN]);raw0=Float32Array.from([...raw0,...bloodP]);idx0=Uint16Array.from([...idx0,...bloodI.map(i=>i+offset)]);mat0=Uint8Array.from([...mat0,...bloodMat]);}let pixels=new Uint8ClampedArray(W*H*4),depth=new Float32Array(W*H);depth.fill(Infinity);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let i=(y*W+x)*4,v=27+16*(1-y/H);pixels.set([v,v+2,v+3,255],i)}
 const sn=Math.sin(yaw),cs=Math.cos(yaw),d=3.3/zoom,f=H*1.43,center=zoom>1.4?.92:.58,pr=[];
 for(let i=0;i<p0.length;i+=3){let x=p0[i],y=p0[i+1]-center,z=p0[i+2],xx=x*cs-z*sn,dep=d-(x*sn+z*cs);pr.push([W*.5+f*xx/dep,H*.5-f*y/dep,dep])}
 for(let t=0;t<idx0.length;t+=3){let a=idx0[t],b=idx0[t+1],c=idx0[t+2],pa=pr[a],pb=pr[b],pc=pr[c],area=(pb[0]-pa[0])*(pc[1]-pa[1])-(pb[1]-pa[1])*(pc[0]-pa[0]);if(Math.abs(area)<.001)continue;
 let x0=Math.max(0,Math.floor(Math.min(pa[0],pb[0],pc[0]))),x1=Math.min(W-1,Math.ceil(Math.max(pa[0],pb[0],pc[0]))),y0=Math.max(0,Math.floor(Math.min(pa[1],pb[1],pc[1]))),y1=Math.min(H-1,Math.ceil(Math.max(pa[1],pb[1],pc[1])));if(x0>x1||y0>y1)continue;let k=mat0[t/3];
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let X=x+.5,Y=y+.5,u=((pb[0]-X)*(pc[1]-Y)-(pb[1]-Y)*(pc[0]-X))/area,v=((pc[0]-X)*(pa[1]-Y)-(pc[1]-Y)*(pa[0]-X))/area,w=1-u-v;if(Math.min(u,v,w)<-1e-5)continue;let A=u/pa[2],B=v/pb[2],C=w/pc[2],dep=1/(A+B+C),i=y*W+x;if(dep>=depth[i])continue;const get=(arr,j)=>(arr[a*3+j]*A+arr[b*3+j]*B+arr[c*3+j]*C)*dep;let nx=get(n0,0),ny=get(n0,1),nz=get(n0,2),normal=cl(.65+.37*(nx*(-.35)+ny*.58+nz*.68),.42,1.08);normal=Math.round(normal*9)/9;let rgb=material(k,get(raw0,0),get(raw0,1),get(raw0,2));for(let j=0;j<3;j++)pixels[i*4+j]=cl(rgb[j]*normal,0,255);depth[i]=dep}
 }return{pixels,depth}}
return{render,deform,transforms,diagnostics,vertices:P.length/3,triangles:idx.length/3};
})();