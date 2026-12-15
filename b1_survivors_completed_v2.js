// D04.1B.2A v2: separate garment shell, sculpted hair, footwear and accessories.
// Standalone asset study; preserves the original MakeHuman morph data.
const MaintenanceRig=(()=>{
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),o=MAINT_MH_DATA[0],src=Float32Array.from(new Int16Array(bytes(o.p).buffer),n=>n/10000),faces=new Uint16Array(bytes(o.i).buffer),mats=bytes(o.m);
function smooth(a,b,x){let t=cl((x-a)/(b-a));return t*t*(3-2*t)}
const pts=Array.from({length:src.length/3},(_,i)=>Array.from(src.slice(i*3,i*3+3))),adj=pts.map(()=>new Set()),baseN=pts.map(()=>[0,0,0]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],sub=(a,b)=>a.map((v,i)=>v-b[i]),unit=a=>{let n=Math.hypot(...a)||1;return a.map(v=>v/n)};
for(let t=0;t<faces.length;t+=3){let ids=Array.from(faces.slice(t,t+3)),[a,b,c]=ids,n=cross(sub(pts[b],pts[a]),sub(pts[c],pts[a]));for(let i of ids){for(let j of ids)if(i!==j)adj[i].add(j);for(let k=0;k<3;k++)baseN[i][k]+=n[k]}}
for(let i=0;i<baseN.length;i++)baseN[i]=unit(baseN[i]);
function hand(x,y,z){return Math.abs(x)>.415&&z>.09&&y<1.245&&y>0.96}
function garment(x,y,z){return y>.12&&y<1.558&&!hand(x,y,z)}
function hair(x,y,z){let a=Math.abs(x);return y>1.65&&(z<.012&&y>1.665||z<.055&&y>1.705||y>1.752+.016*Math.cos(x*42)&&z<.14||a>.064&&z<.045&&y>1.697)}
// Relaxed arm stance, identical transform for fabric and exposed body.
function pose(p){let [x,y,z]=p,a=Math.abs(x),sg=Math.sign(x);if(y>.92&&y<1.58&&a>.18){let ang=.48*smooth(.18,.30,a),dx=a-.205,dy=y-1.445;x=sg*(.205+dx*Math.cos(ang)+dy*Math.sin(ang));y=1.445-dx*Math.sin(ang)+dy*Math.cos(ang)}return [x,y,z]}
let sm=pts.map(p=>p.slice());for(let pass=0;pass<5;pass++){let next=sm.map((p,i)=>{if(!garment(...pts[i])||!adj[i].size)return p;let n=[0,0,0];for(let j of adj[i])for(let k=0;k<3;k++)n[k]+=sm[j][k]/adj[i].size;return p.map((v,k)=>v*.53+n[k]*.47)});sm=next}
let pp=[],rr=[],ii=[],mm=[],lookup=new Map();
function vert(p,rest=p){let i=pp.length/3;pp.push(...p);rr.push(...rest);return i}
function tri(a,b,c,k){if(new Set([a,b,c]).size===3){ii.push(a,b,c);mm.push(k)}}
function quad(a,b,c,d,k){tri(a,b,c,k);tri(a,c,d,k)}
function bodyVert(i,kind){const key=i+':'+kind;if(lookup.has(key))return lookup.get(key);let p=pts[i],q=p.slice();
 if(kind===1){q=sm[i].map((v,k)=>v+baseN[i][k]*(p[1]>.95?.016:.022));if(p[1]>.9&&p[1]<1.47&&Math.abs(p[0])<.25){q[0]*=1.04;q[2]*=1.06}}
 if(kind===2){q=p.map((v,k)=>v+baseN[i][k]*(.008+.009*smooth(1.70,1.80,p[1])));q[1]+=.003}
 const j=vert(pose(q),p);lookup.set(key,j);return j}
for(let t=0;t<faces.length;t+=3){let ids=Array.from(faces.slice(t,t+3)),c=[0,0,0];for(let j of ids)for(let k=0;k<3;k++)c[k]+=pts[j][k]/3;let [x,y,z]=c,k=mats[t/3]===4?4:0;
 if(k!==4){if(y<.125)continue;if(garment(x,y,z))k=1;else if(hair(x,y,z))k=2}
 tri(...ids.map(i=>bodyVert(i,k)),k)}
// Fully modeled low-poly boots: tapered rings, toe box, thick tread; independently generated.
function ringBoot(side){let cx=side*.166;const rings=[
 [.004,.095,-.091,.183],[.031,.098,-.094,.190],[.056,.096,-.091,.185],[.086,.083,-.085,.163],[.119,.069,-.078,.085],[.190,.068,-.074,.051]
 ],n=12,rs=[];
 for(let [y,w,back,front] of rings){let center=(back+front)/2,r=(front-back)/2;rs.push(Array.from({length:n},(_,i)=>{let a=2*Math.PI*i/n;return vert([cx+w*Math.sin(a),y,center+r*Math.cos(a)])}))}
 for(let k=0;k<rs.length-1;k++)for(let i=0;i<n;i++){let j=(i+1)%n;quad(rs[k][i],rs[k+1][i],rs[k+1][j],rs[k][j],k===0?5:3)}
 let bot=vert([cx,.004,.04]),top=vert([cx,.190,-.012]);for(let i=0;i<n;i++){let j=(i+1)%n;tri(bot,rs[0][j],rs[0][i],5);tri(top,rs.at(-1)[i],rs.at(-1)[j],3)}
}
ringBoot(-1);ringBoot(1);
// Small modeled hair locks break the silhouette; not merely painted hair.
for(let i=0;i<11;i++){let a=-1.22+i*.244,x=.060*Math.sin(a),z=.068*Math.cos(a)-.013,y=1.778+.012*Math.cos(a);let p=[x,y,z],q=[x+.013*Math.sin(i*1.8),y+.026+.008*Math.sin(i*2.3),z-.006],a0=vert([x-.011,y-.011,z]),a1=vert([x+.011,y-.010,z+.004]),a2=vert([x,y-.010,z-.018]),a3=vert(q);tri(a0,a1,a3,2);tri(a1,a2,a3,2);tri(a2,a0,a3,2)}
function box(x0,y0,z0,x1,y1,z1,k){let a=vert([x0,y0,z0]),b=vert([x1,y0,z0]),c=vert([x1,y1,z0]),d=vert([x0,y1,z0]),e=vert([x0,y0,z1]),f=vert([x1,y0,z1]),g=vert([x1,y1,z1]),h=vert([x0,y1,z1]);quad(a,d,c,b,k);quad(e,f,g,h,k);quad(a,b,f,e,k);quad(d,h,g,c,k);quad(a,e,h,d,k);quad(b,c,g,f,k)}
// Chest surfaces follow the body's actual front envelope.
function front(x,y){let best=-Infinity;for(let p of pts)if(Math.abs(p[0]-x)<.025&&Math.abs(p[1]-y)<.035&&Math.abs(p[0])<.24)best=Math.max(best,p[2]);return (Number.isFinite(best)?best:.06)+.024}
function pocket(cx,cy,w,h){let z=front(cx,cy);box(cx-w/2,cy-h/2,z-.014,cx+w/2,cy+h/2,z+.002,6);box(cx-w/2-.002,cy+h/2-.018,z-.009,cx+w/2+.002,cy+h/2+.003,z+.009,7)}
pocket(-.095,1.34,.102,.084);pocket(.095,1.34,.102,.084);
let z=front(-.095,1.411);box(-.143,1.392,z-.010,-.047,1.429,z+.004,8);
z=front(.095,1.298);box(.078,1.235,z-.007,.136,1.315,z+.005,9);box(.094,1.313,z,.115,1.331,z+.007,10);
z=front(.095,1.39);box(.069,1.385,z-.004,.077,1.447,z+.003,11);box(.084,1.388,z-.004,.092,1.452,z+.003,12);
// Belt hardware and dangling key shapes near hip.
z=front(-.125,1.006);box(-.145,.989,z-.010,-.112,1.020,z+.006,10);box(-.138,.946,z-.004,-.130,.989,z+.003,13);box(-.125,.936,z-.001,-.117,.980,z+.007,13);box(-.141,.947,z-.003,-.125,.957,z+.004,13);box(-.125,.941,z,-.111,.951,z+.007,13);
const P=Float32Array.from(pp),raw=Float32Array.from(rr),idx=Uint16Array.from(ii),mat=Uint8Array.from(mm),N=new Float32Array(P.length);
for(let t=0;t<idx.length;t+=3){let a=idx[t]*3,b=idx[t+1]*3,c=idx[t+2]*3,n=cross(sub(Array.from(P.slice(b,b+3)),Array.from(P.slice(a,a+3))),sub(Array.from(P.slice(c,c+3)),Array.from(P.slice(a,a+3))));for(let j of [a,b,c])for(let k=0;k<3;k++)N[j+k]+=n[k]}
for(let i=0;i<N.length;i+=3)N.set(unit(Array.from(N.slice(i,i+3))),i);

// Rig calibrated against the technician's own mesh, in meters.
const bones=[],B={};
function bone(name,parent,p){B[name]=bones.length;bones.push({name,parent:parent===null?-1:B[parent],p})}
bone('root',null,[0,0,0]);bone('pelvis','root',[0,.96,-.014]);bone('spine','pelvis',[0,1.12,-.024]);bone('chest','spine',[0,1.35,-.030]);bone('neck','chest',[0,1.535,-.025]);bone('head','neck',[0,1.625,-.020]);
for(let side of [-1,1]){let n=side<0?'L':'R';bone(n+'clavicle','chest',[side*.078,1.43,-.027]);bone(n+'shoulder',n+'clavicle',pose([side*.190991,1.445230,-.029348]));bone(n+'elbow',n+'shoulder',pose([side*.361728,1.255399,-.023273]));bone(n+'wrist',n+'elbow',pose([side*.491010,1.132884,.158869]));bone(n+'fingers',n+'wrist',pose([side*.521094,1.093599,.261883]));bone(n+'hip','pelvis',[side*.105,.93,-.022]);bone(n+'knee',n+'hip',[side*.157,.51,-.019]);bone(n+'ankle',n+'knee',[side*.166,.11,-.020]);}
const ident=[1,0,0,0,1,0,0,0,1],add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
function mv(a,v){return [a[0]*v[0]+a[1]*v[1]+a[2]*v[2],a[3]*v[0]+a[4]*v[1]+a[5]*v[2],a[6]*v[0]+a[7]*v[1]+a[8]*v[2]]}
function matmul(a,b){return [0,1,2].flatMap(i=>[0,1,2].map(j=>a[i*3]*b[j]+a[i*3+1]*b[j+3]+a[i*3+2]*b[j+6]))}
function rot(x=0,y=0,z=0){let a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);return matmul([e,-f,0,f,e,0,0,0,1],matmul([c,0,d,0,1,0,-d,0,c],[1,0,0,0,a,-b,0,b,a]))}
function align(a,b){let u=unit(a),v=unit(b),c=cl(dot(u,v),-1,1),[x,y,z]=cross(u,v);if(c>.999999)return ident.slice();if(c<-.999999){let n=unit(cross(u,Math.abs(u[0])<.8?[1,0,0]:[0,0,1]));return [0,1,2].flatMap(i=>[0,1,2].map(j=>2*n[i]*n[j]-(i===j?1:0)))}let f=1/(1+c);return[1-(y*y+z*z)*f,-z+x*y*f,y+x*z*f,z+x*y*f,1-(x*x+z*z)*f,-x+y*z*f,-y+x*z*f,x+y*z*f,1-(x*x+y*y)*f]}
function blend(v,levels){if(v<=levels[0][0])return [[B[levels[0][1]],1]];for(let i=1;i<levels.length;i++)if(v<=levels[i][0]){let t=smooth(levels[i-1][0],levels[i][0],v);return [[B[levels[i-1][1]],1-t],[B[levels[i][1]],t]]}return [[B[levels.at(-1)[1]],1]]}
// Use the original MakeHuman joint-helper centers, and axial skinning rather than x-only blends.
function armWeights(x,y,z,n){
 const side=x<0?-1:1,p=[Math.abs(x),y,z],sh=[.190991,1.445230,-.029348],el=[.361728,1.255399,-.023273],wr=[.491010,1.132884,.158869];
 const upper=unit(sub(el,sh)),fore=unit(sub(wr,el)),u=dot(sub(p,el),upper),v=dot(sub(p,el),fore),w=dot(sub(p,wr),fore);
 // The entire shaft is bound to ONE bone. Transition zones are localized to real joints.
 if(u<-.035&&v<-.035)return [[B[n+'shoulder'],1]];
 if(v<.035&&w<-.04){let t=smooth(-.035,.035,(u+v)*.5);return [[B[n+'shoulder'],1-t],[B[n+'elbow'],t]]}
 if(w<-.027)return [[B[n+'elbow'],1]];
 let t=smooth(-.027,.025,w);return [[B[n+'elbow'],1-t],[B[n+'wrist'],t]];
}
const weights=[];
for(let i=0;i<raw.length;i+=3){let x=raw[i],y=raw[i+1],z=raw[i+2],a=Math.abs(x),n=x<0?'L':'R',w;
 if(y<.93)w=blend(y,[[.19,n+'ankle'],[.25,n+'knee'],[.48,n+'knee'],[.59,n+'hip'],[.85,n+'hip'],[.95,'pelvis']]);
 else if(y>=1.62)w=[[B.head,1]];
 else{let torso=blend(y,[[.96,'pelvis'],[1.15,'spine'],[1.32,'chest'],[1.50,'chest'],[1.59,'neck'],[1.63,'head']]),arm=smooth(.172,.275,a)*(1-smooth(1.49,1.57,y)),limb=armWeights(x,y,z,n);w=torso.map(([j,v])=>[j,v*(1-arm)]).concat(limb.map(([j,v])=>[j,v*arm]));}
 let map=new Map();for(let [j,v] of w)if(v>1e-7)map.set(j,(map.get(j)||0)+v);let total=[...map.values()].reduce((a,b)=>a+b,0);weights.push([...map].map(([j,v])=>[j,v/total]));
}
const handTarget=[.235,1.285,.155],handDir=unit([.40,.82,.40]);
function solveArm(T,n,target,bend,dir){let sh=B[n+'shoulder'],el=B[n+'elbow'],wr=B[n+'wrist'],fi=B[n+'fingers'],p=T[sh].p,u=sub(bones[el].p,bones[sh].p),v=sub(bones[wr].p,bones[el].p),h=sub(bones[fi].p,bones[wr].p),a=Math.hypot(...u),b=Math.hypot(...v),delta=sub(target,p),axis=unit(delta),dist=cl(Math.hypot(...delta),Math.abs(a-b)+.001,a+b-.001),along=(a*a-b*b+dist*dist)/(2*dist),height=Math.sqrt(Math.max(0,a*a-along*along)),normal=unit(sub(bend,mul(axis,dot(bend,axis)))),ep=add(p,add(mul(axis,along),mul(normal,height))),wp=add(p,mul(axis,dist)),R=align(h,dir);T[sh]={p,R:align(u,sub(ep,p))};T[el]={p:ep,R:align(v,sub(wp,ep))};T[wr]={p:wp,R};T[fi]={p:add(wp,mv(R,h)),R}}
function transforms(ms=0,active=true){let t=ms/1000,breath=active?Math.sin(t*2.1):0,glance=active?smooth(2.1,2.65,t%8.6)*(1-smooth(3.15,3.9,t%8.6)):0,flinch=active?smooth(5.1,5.23,t%8.6)*(1-smooth(5.24,5.75,t%8.6)):0;
 let A=bones.map(()=>[0,0,0]);A[B.spine]=[.085+.010*breath,0,.05];A[B.chest]=[.025+.007*breath,-.035,.035+.012*flinch];A[B.neck]=[-.045,0,-.035];A[B.head]=[-.045+.014*breath,-.37-.36*glance,.025+.036*flinch];A[B.Lclavicle]=[.025,0,.035];A[B.Rclavicle]=[.02,0,-.025];
 let T=[];for(let i=0;i<bones.length;i++){let b=bones[i],R=rot(...A[i]),parent=b.parent;if(parent<0)T.push({p:b.p.slice(),R});else{let q=T[parent];T.push({p:add(q.p,mv(q.R,sub(b.p,bones[parent].p))),R:matmul(q.R,R)})}}
 solveArm(T,'R',handTarget,[.65,-1,-.12],handDir);return T}
function deform(ms=0,active=true){let T=transforms(ms,active),p=new Float32Array(P.length),n=new Float32Array(N.length);for(let i=0;i<weights.length;i++){let j=i*3,v=Array.from(P.slice(j,j+3)),normal=Array.from(N.slice(j,j+3));for(let [bi,w] of weights[i]){let b=bones[bi],a=T[bi],q=add(a.p,mv(a.R,sub(v,b.p))),r=mv(a.R,normal);for(let k=0;k<3;k++){p[j+k]+=q[k]*w;n[j+k]+=r[k]*w}}n.set(unit(Array.from(n.slice(j,j+3))),j)}return {p,n,T}}
const still=deform(0,false),handPts=[];for(let i=0;i<weights.length;i++)if(raw[i*3]>.50&&raw[i*3+1]<1.18)handPts.push(Array.from(still.p.slice(i*3,i*3+3)));
const handBounds=[0,1,2].map(k=>[Math.min(...handPts.map(p=>p[k])),Math.max(...handPts.map(p=>p[k]))]),shelfEdge=handBounds[0][1]-.008,shelfZ=handBounds[2][1]-.03;
const shelfP=[],shelfN=[],shelfI=[],shelfMat=[];
function shelfBox(x0,y0,z0,x1,y1,z1,k){let corners=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];for(let [f,n] of [[[0,3,2,1],[0,0,-1]],[[4,5,6,7],[0,0,1]],[[0,1,5,4],[0,-1,0]],[[3,7,6,2],[0,1,0]],[[0,4,7,3],[-1,0,0]],[[1,2,6,5],[1,0,0]]]){let j=shelfP.length/3;for(let a of f){shelfP.push(...corners[a]);shelfN.push(...n)}shelfI.push(j,j+1,j+2,j,j+2,j+3);shelfMat.push(k,k)}}
for(let x of [shelfEdge,shelfEdge+1.26])for(let z of [shelfZ,shelfZ+.46])shelfBox(x,0,z,x+.04,1.90,z+.04,14);
for(let j=0;j<4;j++){let y=.12+j*.48;shelfBox(shelfEdge,y,shelfZ,shelfEdge+1.30,y+.035,shelfZ+.50,14);for(let k=0;k<3;k++){let x=shelfEdge+.06+k*.40;shelfBox(x,y+.035,shelfZ+.05,x+.32,y+.37,shelfZ+.43,15)}}
function diagnostics(){let a=deform(0,false),maxHand=0,maxFoot=0,finite=true,contact=Infinity,penetration=0;for(let t of [0,650,2200,2900,5150,7500,8600]){let b=deform(t,true);for(let i=0;i<weights.length;i++){let k=i*3;finite=finite&&Number.isFinite(b.p[k])&&Number.isFinite(b.p[k+1])&&Number.isFinite(b.p[k+2]);let dist=Math.hypot(b.p[k]-a.p[k],b.p[k+1]-a.p[k+1],b.p[k+2]-a.p[k+2]);if(raw[k]>.50&&raw[k+1]<1.18){maxHand=Math.max(maxHand,dist);if(b.p[k+2]>=shelfZ&&b.p[k+2]<=shelfZ+.04){contact=Math.min(contact,Math.abs(b.p[k]-shelfEdge));penetration=Math.max(penetration,b.p[k]-shelfEdge)}}if(raw[k+1]<.09)maxFoot=Math.max(maxFoot,dist)}}return {bones:bones.length,weights:weights.length,finite,maxHand,maxFoot,shelfEdge,shelfZ,handBounds,contact,penetration}}
const bell=(v,c,r)=>Math.exp(-(((v-c)/r)**2)),mix=(v,w,t)=>v.map((n,i)=>n*(1-t)+w[i]*t),hash=(x,y,z)=>{let n=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return n-Math.floor(n)};
function material(k,x,y,z){let a=Math.abs(x),noise=hash(Math.floor(x/.009),Math.floor(y/.009),Math.floor(z/.009))-.5;
 if(k===14)return [86+noise*20,90+noise*20,89+noise*20];if(k===15)return [119+noise*18,100+noise*16,73+noise*12];
 if(k===4){let r=Math.hypot(a-.0305,y-1.687);return z>.084&&r<.010?(r<.0050?[27,25,22]:[76,59,43]):[157,151,140]}
 if(k===2){let h=hash(Math.floor(x/.005),Math.floor(y/.011),Math.floor(z/.008));return [54+27*h,36+20*h,24+15*h]}
 if(k===3){let laces=z>.065&&y>.065&&y<.125&&Math.abs(Math.abs(x)-.166)<.035&&Math.floor(y/.011)%2===0;return laces?[43,36,28]:[82+noise*22,65+noise*18,45+noise*14]}
 if(k>=5){if(k===5)return [29,28,27];if(k===6)return [57+noise*10,65+noise*10,77+noise*10];if(k===7)return [83,89,97];if(k===8){let row=Math.floor((y-1.392)/.009),col=Math.floor((x+.143)/.007);return (row===1||row===2)&&col>1&&col<12&&col%4!==0?[53,52,46]:[155,152,136]}if(k===9){if(y>1.29)return [150,151,144];if(x<.102&&y>1.26)return [101,91,78];return Math.floor((y-1.235)/.005)%2?[71,74,77]:[160,158,145]}if(k===10)return [111,112,104];if(k===11)return [167,137,55];if(k===12)return [104,53,42];return [148,118,53]}
 if(k===1){let rgb=[65,74,87],front=smooth(.025,.065,z),f=1;let grime=bell(y,.49,.18)*bell(a,.16,.10)*front*.18+bell(y,1.15,.12)*bell(a,.16,.10)*.10;rgb=mix(rgb,[89,72,48],grime);if(front>.65&&Math.abs(x+.09)<.048&&Math.abs(y-1.40)<.023)rgb=[149,147,130];if(front>.65&&Math.abs(x-.09)<.038&&Math.abs(y-1.35)<.029)rgb=[58,65,74];if(y>1.04&&y<1.49&&a<.006&&front>.7)rgb=[37,43,48];if(y>1.45&&y<1.57&&a<.055&&front>.55)rgb=[137,136,127];if(y>.99&&y<1.04&&a<.20)f=.79;if(y>.20&&y<.93)f*=.93+.07*Math.cos(y*71+x*25);if(y>1.05&&y<1.47)f*=.96+.04*Math.cos(y*55+x*30);return rgb.map(v=>v*f+noise*17)}
 let rgb=[185,137,105],front=smooth(.065,.12,z);if(y>1.56){let eye=bell(y,1.689,.012)*bell(a,.034,.024)*front,brow=bell(y,1.704,.004)*bell(a,.035,.022)*front,cheek=bell(y,1.665,.017)*bell(a,.048,.020)*front,lip=bell(y,1.616,.004)*bell(a,0,.024)*front,stubble=bell(y,1.590,.025)*front;rgb=mix(rgb,[103,72,55],eye*.38);rgb=mix(rgb,[62,43,31],brow*.75);rgb=mix(rgb,[209,156,115],cheek*.30);rgb=mix(rgb,[115,65,57],lip*.60);rgb=mix(rgb,[107,85,69],stubble*.24)}return rgb.map(v=>v+noise*9)}
function render(W,H,yaw=0,zoom=1,ms=0,showShelf=true,active=true){const d0=deform(ms,active);let p0=d0.p,n0=d0.n,raw0=raw,idx0=idx,mat0=mat;
 if(showShelf){let offset=p0.length/3;p0=Float32Array.from([...p0,...shelfP]);n0=Float32Array.from([...n0,...shelfN]);raw0=Float32Array.from([...raw,...shelfP]);idx0=Uint16Array.from([...idx,...shelfI.map(i=>i+offset)]);mat0=Uint8Array.from([...mat,...shelfMat]);}
 let pixels=new Uint8ClampedArray(W*H*4),depth=new Float32Array(W*H);depth.fill(Infinity);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let i=(y*W+x)*4,v=27+16*(1-y/H);pixels.set([v,v+2,v+3,255],i)}
 const sn=Math.sin(yaw),cs=Math.cos(yaw),d=3.3/zoom,f=H*1.43,center=zoom>1.4?1.58:.95,pr=[],cx=showShelf?.37:0;
 for(let i=0;i<p0.length;i+=3){let x=p0[i],y=p0[i+1]-center,z=p0[i+2],xx=(x-cx)*cs-z*sn,dep=d-((x-cx)*sn+z*cs);pr.push([W*.5+f*xx/dep,H*.5-f*y/dep,dep])}
 for(let t=0;t<idx0.length;t+=3){let a=idx0[t],b=idx0[t+1],c=idx0[t+2],pa=pr[a],pb=pr[b],pc=pr[c],area=(pb[0]-pa[0])*(pc[1]-pa[1])-(pb[1]-pa[1])*(pc[0]-pa[0]);if(Math.abs(area)<.001)continue;
 let x0=Math.max(0,Math.floor(Math.min(pa[0],pb[0],pc[0]))),x1=Math.min(W-1,Math.ceil(Math.max(pa[0],pb[0],pc[0]))),y0=Math.max(0,Math.floor(Math.min(pa[1],pb[1],pc[1]))),y1=Math.min(H-1,Math.ceil(Math.max(pa[1],pb[1],pc[1])));if(x0>x1||y0>y1)continue;let k=mat0[t/3];
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let X=x+.5,Y=y+.5,u=((pb[0]-X)*(pc[1]-Y)-(pb[1]-Y)*(pc[0]-X))/area,v=((pc[0]-X)*(pa[1]-Y)-(pc[1]-Y)*(pa[0]-X))/area,w=1-u-v;if(Math.min(u,v,w)<-1e-5)continue;let A=u/pa[2],B=v/pb[2],C=w/pc[2],dep=1/(A+B+C),i=y*W+x;if(dep>=depth[i])continue;const get=(arr,j)=>(arr[a*3+j]*A+arr[b*3+j]*B+arr[c*3+j]*C)*dep;let nx=get(n0,0),ny=get(n0,1),nz=get(n0,2),normal=cl(.65+.37*(nx*(-.35)+ny*.58+nz*.68),.42,1.08);normal=Math.round(normal*9)/9;let rgb=material(k,get(raw0,0),get(raw0,1),get(raw0,2));for(let j=0;j<3;j++)pixels[i*4+j]=cl(rgb[j]*normal,0,255);depth[i]=dep}
 }return{pixels,depth}}
return{deform,transforms,diagnostics,material,raw,idx,mat,P,shelfEdge,shelfZ};
})();
// D04.1B.2B.1 — Research assistant, original MakeHuman female mesh and independent garments.
const ResearchRig=(()=>{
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
let pp=[],rr=[],ii=[],mm=[],lookup=new Map(),tags=[],tag='body';
function vert(p,rest=p){let i=pp.length/3;pp.push(...p);rr.push(...rest);tags.push(tag);return i}
function tri(a,b,c,k){if(new Set([a,b,c]).size===3){ii.push(a,b,c);mm.push(k)}}
function quad(a,b,c,d,k){tri(a,b,c,k);tri(a,c,d,k)}
function bodyVert(i,k){let key=i+':'+k;if(lookup.has(key))return lookup.get(key);let p=pts[i],q=p.slice();if(k===1||k===6||k===7){q=sm[i].map((v,j)=>v+baseN[i][j]*(k===1?.018:k===6?.009:.012));}if(k===2){q=q.map((v,j)=>v+baseN[i][j]*.009)}let n=vert(pose(q),p);lookup.set(key,n);return n}
function hair(x,y,z){return y>1.52&&(z<.02||y>1.632-.012*Math.cos(x*26)||Math.abs(x)>.057&&z<.056)}
for(let t=0;t<faces.length;t+=3){let ids=Array.from(faces.slice(t,t+3)),c=[0,0,0];for(let j of ids)for(let k=0;k<3;k++)c[k]+=pts[j][k]/3;let [x,y,z]=c,k=mats[t/3]===4?4:0;
 if(k!==4){if(y<.075)continue;if(garment(x,y,z)){if(y<1.035&&Math.abs(x)<.29)k=6;else k=1;}else if(hair(x,y,z))k=2}
 tri(...ids.map(i=>bodyVert(i,k)),k)}
// Tailored lab coat skirt: open front, layered over slacks; flared below the waist.
const bell=(v,c,r)=>Math.exp(-(((v-c)/r)**2));
tag='coat';let coat=[];
for(let [y,w,front,back] of [[1.10,.145,.132,-.098],[1.025,.160,.128,-.114],[.95,.187,.145,-.151],[.85,.234,.149,-.180],[.75,.242,.151,-.170],[.655,.239,.145,-.145]]){
 let row=[];for(let j=0;j<=28;j++){let a=.24+(Math.PI*2-.48)*j/28;let si=Math.sin(a),co=Math.cos(a),x=w*Math.sign(si)*Math.pow(Math.abs(si),.58),z=Math.sign(co)*Math.pow(Math.abs(co),.66)*(co>0?front:-back);row.push(vert([x,y,z]));}coat.push(row)}
for(let r=0;r<coat.length-1;r++)for(let j=0;j<28;j++)quad(coat[r][j],coat[r+1][j],coat[r+1][j+1],coat[r][j+1],1);
// Coat lapels follow the actual torso surface, and visible blouse remains opaque.
function front(x,y){let b=-Infinity;for(let p of pts)if(Math.abs(p[0]-x)<.023&&Math.abs(p[1]-y)<.026)b=Math.max(b,p[2]);return Number.isFinite(b)?b+.024:.10}
function panel(points,k,offset=.007){let a=points.map(([x,y])=>vert([x,y,front(x,y)+offset],[x,y,front(x,y)]));for(let i=1;i<a.length-1;i++)tri(a[0],a[i],a[i+1],k)}
// Lapels are painted onto the continuous upper coat shell, avoiding protruding flat panels.
function box(x0,y0,z0,x1,y1,z1,k){let a=vert([x0,y0,z0]),b=vert([x1,y0,z0]),c=vert([x1,y1,z0]),d=vert([x0,y1,z0]),e=vert([x0,y0,z1]),f=vert([x1,y0,z1]),g=vert([x1,y1,z1]),h=vert([x0,y1,z1]);quad(a,d,c,b,k);quad(e,f,g,h,k);quad(a,b,f,e,k);quad(d,h,g,c,k);quad(a,e,h,d,k);quad(b,c,g,f,k)}
tag='badge';let z=front(.083,1.24);box(.047,1.213,z-.006,.114,1.273,z+.004,9);box(.069,1.27,z,.090,1.288,z+.006,10);
// Pocket details are painted on the continuous skirt.
// Low-profile closed-toe flats, fully modeled.
tag='shoe';function shoe(side){let cx=side*.142,n=14,rows=[];for(let [y,w,b,f] of [[.002,.081,-.078,.166],[.018,.083,-.081,.168],[.043,.080,-.078,.159],[.069,.061,-.065,.106],[.102,.047,-.053,.037]]){let q=(b+f)/2,r=(f-b)/2;rows.push(Array.from({length:n},(_,i)=>{let a=i*Math.PI*2/n;return vert([cx+w*Math.sin(a),y,q+r*Math.cos(a)])}))}for(let j=0;j<rows.length-1;j++)for(let i=0;i<n;i++)quad(rows[j][i],rows[j+1][i],rows[j+1][(i+1)%n],rows[j][(i+1)%n],j===0?5:3);let top=vert([cx,.102,0]),bottom=vert([cx,.002,0]);for(let i=0;i<n;i++){tri(top,rows.at(-1)[i],rows.at(-1)[(i+1)%n],3);tri(bottom,rows[0][(i+1)%n],rows[0][i],5)}}shoe(-1);shoe(1);
// Long red hair: sculpted rear cap, tapered layered sections reaching shoulder blades.
tag='hair';function strand(cx,cy,cz,dx,dy,dz,w,k){let rows=[];for(let j=0;j<=7;j++){let t=j/7,rx=cx+dx*t+.014*Math.sin(t*5+cx*20),ry=cy+dy*t,rz=cz+dz*t-.012*Math.sin(t*3),r=w*(.85+.25*Math.sin(t*3))*(1-.76*t*t);rows.push(Array.from({length:8},(_,i)=>{let a=i*Math.PI/4;return vert([rx+r*Math.cos(a),ry,rz+r*.64*Math.sin(a)])}))}for(let j=0;j<rows.length-1;j++)for(let i=0;i<8;i++)quad(rows[j][i],rows[j+1][i],rows[j+1][(i+1)%8],rows[j][(i+1)%8],k);let tip=vert([cx+dx,cy+dy-.011,cz+dz]);for(let i=0;i<8;i++)tri(rows.at(-1)[i],rows.at(-1)[(i+1)%8],tip,k)}
for(let i=0;i<9;i++){let x=(i-4)*.018;strand(x,1.625,-.067-Math.abs(x)*.13,x*.4,-.40+.026*Math.cos(i*1.2),-.055,.030,2)}
for(let s of [-1,1]){strand(s*.068,1.60,-.015,s*.035,-.33,.01,.026,2);strand(s*.061,1.643,.018,s*.028,-.245,.021,.023,11)}
// Rectangular glasses: actual thin frame bars and temple arms; no opaque lenses.
tag='glasses';for(let s of [-1,1]){let a=s*.0305-.025,b=s*.0305+.025,y=1.568,zz=.099;box(a,y-.017,zz,b,y-.013,zz+.004,10);box(a,y+.013,zz,b,y+.017,zz+.004,10);box(a,y-.013,zz,a+.0035,y+.013,zz+.004,10);box(b-.0035,y-.013,zz,b,y+.013,zz+.004,10);let x=s*.057;box(x-.002,1.566,-.058,x+.002,1.570,.101,10)}
box(-.008,1.568,.103,.008,1.573,.107,10);
const P=Float32Array.from(pp),raw=Float32Array.from(rr),idx=Uint16Array.from(ii),mat=Uint8Array.from(mm),N=new Float32Array(P.length);
for(let t=0;t<idx.length;t+=3){let a=idx[t]*3,b=idx[t+1]*3,c=idx[t+2]*3,n=cross(sub(Array.from(P.slice(b,b+3)),Array.from(P.slice(a,a+3))),sub(Array.from(P.slice(c,c+3)),Array.from(P.slice(a,a+3))));for(let j of [a,b,c])for(let k=0;k<3;k++)N[j+k]+=n[k]}
for(let i=0;i<N.length;i+=3)N.set(unit(Array.from(N.slice(i,i+3))),i);

const bones=[],B={};
function bone(name,parent,p){B[name]=bones.length;bones.push({name,parent:parent===null?-1:B[parent],p})}
bone('root',null,[0,0,0]);bone('pelvis','root',[0,.870993,-.020491]);bone('spine','pelvis',[0,1.013511,-.045047]);bone('chest','spine',[0,1.270606,-.031972]);bone('neck','chest',[0,1.421494,-.046224]);bone('head','neck',[0,1.538430,-.002383]);
for(let side of [-1,1]){let n=side<0?'L':'R';bone(n+'clavicle','chest',[side*.060,1.33,-.027]);bone(n+'shoulder',n+'clavicle',pose([side*.162119,1.334221,-.023150]));bone(n+'elbow',n+'shoulder',pose([side*.327814,1.152834,-.019099]));bone(n+'wrist',n+'elbow',pose([side*.443498,1.026752,.123223]));bone(n+'fingers',n+'wrist',pose([side*.470503,.984315,.211608]));bone(n+'hip','pelvis',[side*.110582,.858989,-.026888]);bone(n+'knee',n+'hip',[side*.141693,.470494,.005040]);bone(n+'ankle',n+'knee',[side*.173837,.072014,-.013905]);}
const ident=[1,0,0,0,1,0,0,0,1],add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
function mv(a,v){return [a[0]*v[0]+a[1]*v[1]+a[2]*v[2],a[3]*v[0]+a[4]*v[1]+a[5]*v[2],a[6]*v[0]+a[7]*v[1]+a[8]*v[2]]}
function matmul(a,b){return [0,1,2].flatMap(i=>[0,1,2].map(j=>a[i*3]*b[j]+a[i*3+1]*b[j+3]+a[i*3+2]*b[j+6]))}
function rot(x=0,y=0,z=0){let a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);return matmul([e,-f,0,f,e,0,0,0,1],matmul([c,0,d,0,1,0,-d,0,c],[1,0,0,0,a,-b,0,b,a]))}
function align(a,b){let u=unit(a),v=unit(b),c=cl(dot(u,v),-1,1),[x,y,z]=cross(u,v);if(c>.999999)return ident.slice();if(c<-.999999){let n=unit(cross(u,Math.abs(u[0])<.8?[1,0,0]:[0,0,1]));return [0,1,2].flatMap(i=>[0,1,2].map(j=>2*n[i]*n[j]-(i===j?1:0)))}let f=1/(1+c);return[1-(y*y+z*z)*f,-z+x*y*f,y+x*z*f,z+x*y*f,1-(x*x+z*z)*f,-x+y*z*f,-y+x*z*f,x+y*z*f,1-(x*x+y*y)*f]}
function blend(v,levels){if(v<=levels[0][0])return [[B[levels[0][1]],1]];for(let i=1;i<levels.length;i++)if(v<=levels[i][0]){let t=smooth(levels[i-1][0],levels[i][0],v);return [[B[levels[i-1][1]],1-t],[B[levels[i][1]],t]]}return [[B[levels.at(-1)[1]],1]]}

function armWeights(x,y,z,n){let p=[Math.abs(x),y,z],sh=[.162119,1.334221,-.023150],el=[.327814,1.152834,-.019099],wr=[.443498,1.026752,.123223],upper=unit(sub(el,sh)),fore=unit(sub(wr,el)),u=dot(sub(p,el),upper),v=dot(sub(p,el),fore),w=dot(sub(p,wr),fore);
 if(u<-.033&&v<-.033)return [[B[n+'shoulder'],1]];if(v<.033&&w<-.04){let t=smooth(-.033,.033,(u+v)*.5);return [[B[n+'shoulder'],1-t],[B[n+'elbow'],t]]}if(w<-.024)return [[B[n+'elbow'],1]];let t=smooth(-.024,.023,w);return [[B[n+'elbow'],1-t],[B[n+'wrist'],t]]}
const weights=[];
for(let i=0;i<raw.length;i+=3){let x=raw[i],y=raw[i+1],z=raw[i+2],a=Math.abs(x),n=x<0?'L':'R',tag=tags[i/3],w;
 if(tag==='glasses')w=[[B.head,1]];
 else if(tag==='hair'){let t=smooth(1.39,1.53,y);w=[[B.chest,1-t],[B.head,t]];}
 else if(tag==='shoe')w=[[B[n+'ankle'],1]];
 else if(tag==='badge')w=[[B.chest,1]];
 else if(tag==='coat'){let t=smooth(.69,.95,y),v=smooth(.94,1.09,y);w=[[B[n+'hip'],(1-t)*.73],[B.pelvis,t*(1-v)+(1-t)*.27],[B.spine,v*t]];}
 else if(y<.89&&!(a>.35&&y>.84))w=blend(y,[[.105,n+'ankle'],[.15,n+'knee'],[.435,n+'knee'],[.505,n+'hip'],[.79,n+'hip'],[.89,'pelvis']]);
 else if(y>=1.50)w=[[B.head,1]];
 else{let torso=blend(y,[[.87,'pelvis'],[1.02,'spine'],[1.21,'chest'],[1.35,'chest'],[1.43,'neck'],[1.50,'head']]),arm=smooth(.155,.239,a)*(1-smooth(1.36,1.43,y)),limb=armWeights(x,y,z,n);w=torso.map(([j,v])=>[j,v*(1-arm)]).concat(limb.map(([j,v])=>[j,v*arm]));}
 let sums=new Map();for(let [j,v] of w)if(v>1e-7)sums.set(j,(sums.get(j)||0)+v);let total=[...sums.values()].reduce((a,b)=>a+b,0);weights.push([...sums].map(([j,v])=>[j,v/total]));
}
function solve(T,root,mid,end,target,bend,endR){let h=B[root],k=B[mid],a=B[end],p=T[h].p,u=sub(bones[k].p,bones[h].p),v=sub(bones[a].p,bones[k].p),l1=Math.hypot(...u),l2=Math.hypot(...v),delta=sub(target,p),axis=unit(delta),dist=cl(Math.hypot(...delta),Math.abs(l1-l2)+.001,l1+l2-.00001),along=(l1*l1-l2*l2+dist*dist)/(2*dist),height=Math.sqrt(Math.max(0,l1*l1-along*along)),normal=unit(sub(bend,mul(axis,dot(bend,axis)))),kp=add(p,add(mul(axis,along),mul(normal,height))),ap=add(p,mul(axis,dist));T[h]={p,R:align(u,sub(kp,p))};T[k]={p:kp,R:align(v,sub(ap,kp))};T[a]={p:ap,R:endR||ident.slice()};}
function transforms(ms=0,crouch=1){let t=ms/1000,q=cl(crouch),breath=Math.sin(t*2.0),glance=smooth(2,2.7,t%9.7)*(1-smooth(3.5,4.3,t%9.7)),startle=smooth(6.2,6.35,t%9.7)*(1-smooth(6.4,7.1,t%9.7));
 let A=bones.map(()=>[0,0,0]);A[B.spine]=[.34*q+.010*breath,0,.012*q];A[B.chest]=[.10*q+.012*breath,0,.014*startle*q];A[B.neck]=[-.15*q,0,0];A[B.head]=[-.13*q-.018*breath,.22*glance*q+.06*Math.sin(t*.8)*(1-q),.014*startle];for(let s of [-1,1]){let n=s<0?'L':'R';A[B[n+'clavicle']]=[.015,0,-s*.04*q];A[B[n+'shoulder']]=[-.04*(1-q),0,s*.04*(1-q)];}
 let T=[];for(let i=0;i<bones.length;i++){let b=bones[i],R=rot(...A[i]),parent=b.parent;if(parent<0)T.push({p:b.p.slice(),R});else{let h=T[parent],p=add(h.p,mv(h.R,sub(b.p,bones[parent].p)));if(i===B.pelvis){p[1]-=.43*q;p[2]-=.16*q;}T.push({p,R:matmul(h.R,R)})}}
 for(let s of [-1,1]){let n=s<0?'L':'R';solve(T,n+'hip',n+'knee',n+'ankle',bones[B[n+'ankle']].p,[s*.08,0,1],ident.slice());if(q>.0001){let sh=T[B[n+'shoulder']].p,wr=T[B[n+'wrist']].p,goal=[s*.175,T[B[n+'knee']].p[1]+.095,T[B[n+'knee']].p[2]+.025],target=wr.map((v,i)=>v+(goal[i]-v)*q),h=sub(bones[B[n+'fingers']].p,bones[B[n+'wrist']].p),handDir=unit([s*.12,-.68,.65]),baseR=T[B[n+'wrist']].R,baseDir=unit(mv(baseR,h)),mixedDir=unit(baseDir.map((v,i)=>v+(handDir[i]-v)*q)),handR=matmul(align(baseDir,mixedDir),baseR);solve(T,n+'shoulder',n+'elbow',n+'wrist',target,[s*.6,-.75,-.2],handR);let w=T[B[n+'wrist']];T[B[n+'fingers']]={p:add(w.p,mv(w.R,h)),R:w.R};}}
 return T;
}
function deform(ms,crouch){let T=transforms(ms,crouch),p=new Float32Array(P.length),n=new Float32Array(N.length);for(let i=0;i<weights.length;i++){let j=i*3,v=Array.from(P.slice(j,j+3)),normal=Array.from(N.slice(j,j+3));for(let [bi,w] of weights[i]){let b=bones[bi],a=T[bi],q=add(a.p,mv(a.R,sub(v,b.p))),r=mv(a.R,normal);for(let k=0;k<3;k++){p[j+k]+=q[k]*w;n[j+k]+=r[k]*w}}n.set(unit(Array.from(n.slice(j,j+3))),j)}return {p,n,T}}
const tableP=[],tableN=[],tableI=[],tableMat=[];
function tableBox(x0,y0,z0,x1,y1,z1,k){let corners=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];for(let [f,n] of [[[0,3,2,1],[0,0,-1]],[[4,5,6,7],[0,0,1]],[[0,1,5,4],[0,-1,0]],[[3,7,6,2],[0,1,0]],[[0,4,7,3],[-1,0,0]],[[1,2,6,5],[1,0,0]]]){let j=tableP.length/3;for(let a of f){tableP.push(...corners[a]);tableN.push(...n)}tableI.push(j,j+1,j+2,j,j+2,j+3);tableMat.push(k,k)}}
tableBox(.44,.71,-1.65,1.76,.76,1.65,12);for(let x of [.52,1.60])for(let z of [-1.52,1.44])tableBox(x,0,z,x+.08,.71,z+.08,13);
function cycle(ms){if(ms<0)return {crouch:1,state:'hiding',speaking:false};if(ms<1250)return {crouch:1-smooth(0,1250,ms),state:'rising',speaking:false};if(ms<5750)return {crouch:0,state:'speaking',speaking:true};if(ms<7150)return {crouch:smooth(5750,7150,ms),state:'returning',speaking:false};return {crouch:1,state:'hiding',speaking:false};}
function diagnostics(){let base=deform(0,0),finite=true,maxFoot=0,maxX=-Infinity,minY=Infinity;for(let q of [0,.25,.5,.75,1])for(let t of [0,2600,6400]){let a=deform(t,q);for(let i=0;i<weights.length;i++){let k=i*3;finite=finite&&Number.isFinite(a.p[k])&&Number.isFinite(a.p[k+1])&&Number.isFinite(a.p[k+2]);maxX=Math.max(maxX,a.p[k]);minY=Math.min(minY,a.p[k+1]);if(tags[i]==='shoe')maxFoot=Math.max(maxFoot,Math.hypot(a.p[k]-base.p[k],a.p[k+1]-base.p[k+1],a.p[k+2]-base.p[k+2]))}}return {bones:bones.length,vertices:weights.length,finite,maxFoot,maxX,minY,tableEdge:.44,crouchHead:transforms(0,1)[B.head].p[1],standingHead:transforms(0,0)[B.head].p[1]}}
const hash=(x,y,z)=>{let n=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return n-Math.floor(n)},mix=(v,w,t)=>v.map((n,i)=>n*(1-t)+w[i]*t);
function material(k,x,y,z){let a=Math.abs(x),noise=hash(Math.floor(x/.007),Math.floor(y/.007),Math.floor(z/.007))-.5;
 if(k===12)return [116+noise*15,92+noise*12,69+noise*10];if(k===13)return [75,77,78];if(k===4){let r=Math.hypot(a-.030, y-1.568);return z>.075&&r<.009?(r<.0045?[30,30,26]:[74,110,87]):[187,184,177]}
 if(k===2||k===11){let t=hash(Math.floor(x/.006),Math.floor(y/.018),Math.floor(z/.006));return k===2?[111+35*t,43+21*t,21+13*t]:[133+30*t,56+19*t,25+10*t]}
 if(k===3||k===5)return [26+noise*12,27+noise*12,30+noise*12];
 if(k===10)return [37,38,39];if(k===9)return y>1.253?[181,184,178]:Math.floor(y/.007)%2?[80,94,99]:[175,180,171];
 if(k===1||k===8){let f=.97+.035*Math.cos(y*62+x*22),front=z>.025;if(front&&y>1.025&&y<1.415){let w=.030+.038*smooth(1.10,1.39,y);if(a<w){let neckline=1.205+.14*Math.pow(a/w,1.4);if(y>neckline){let shade=.94+.06*smooth(0,.025,a);return [215*shade+noise*5,170*shade+noise*5,142*shade+noise*5]}return [103+noise*10,119+noise*10,112+noise*10];}if(y>1.18&&a<w+.025&&a>w+.016)f*=.89;}if(front&&y>.81&&y<.94&&a>.08&&a<.155&&y>.925)f*=.83;return [221*f+noise*9,221*f+noise*9,213*f+noise*9].map(v=>v*(k===8?.88:1))}
 if(k===6)return [53+noise*10,56+noise*10,63+noise*10];
 if(k===7)return [103+noise*10,119+noise*10,112+noise*10];
 let rgb=[215,170,142],f=smooth(.055,.10,z);if(y>1.44){rgb=mix(rgb,[132,94,82],bell(y,1.567,.011)*bell(a,.030,.023)*f*.30);rgb=mix(rgb,[104,48,29],bell(y,1.586,.004)*bell(a,.033,.021)*f*.80);rgb=mix(rgb,[204,127,118],bell(y,1.535,.016)*bell(a,.043,.019)*f*.26);rgb=mix(rgb,[151,81,80],bell(y,1.503,.004)*bell(a,0,.022)*f*.72)}return rgb.map(v=>v+noise*7)
}
function render(W,H,yaw=0,zoom=1,ms=0,crouch=1,showTable=true){const de=deform(ms,crouch);let p0=de.p,n0=de.n,raw0=raw,idx0=idx,mat0=mat;
 if(showTable){let offset=p0.length/3;p0=Float32Array.from([...p0,...tableP]);n0=Float32Array.from([...n0,...tableN]);raw0=Float32Array.from([...raw,...tableP]);idx0=Uint16Array.from([...idx,...tableI.map(i=>i+offset)]);mat0=Uint8Array.from([...mat,...tableMat]);}
 let pixels=new Uint8ClampedArray(W*H*4),depth=new Float32Array(W*H);depth.fill(Infinity);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let i=(y*W+x)*4,v=27+16*(1-y/H);pixels.set([v,v+2,v+3,255],i)}
 const sn=Math.sin(yaw),cs=Math.cos(yaw),d=3.3/zoom,f=H*1.43,center=zoom>1.4?1.53:.84,pr=[],cx=showTable?.26:0;
 for(let i=0;i<p0.length;i+=3){let x=p0[i],y=p0[i+1]-center,z=p0[i+2],xx=(x-cx)*cs-z*sn,dep=d-((x-cx)*sn+z*cs);pr.push([W*.5+f*xx/dep,H*.5-f*y/dep,dep])}
 for(let t=0;t<idx0.length;t+=3){let a=idx0[t],b=idx0[t+1],c=idx0[t+2],pa=pr[a],pb=pr[b],pc=pr[c],area=(pb[0]-pa[0])*(pc[1]-pa[1])-(pb[1]-pa[1])*(pc[0]-pa[0]);if(Math.abs(area)<.001)continue;
 let x0=Math.max(0,Math.floor(Math.min(pa[0],pb[0],pc[0]))),x1=Math.min(W-1,Math.ceil(Math.max(pa[0],pb[0],pc[0]))),y0=Math.max(0,Math.floor(Math.min(pa[1],pb[1],pc[1]))),y1=Math.min(H-1,Math.ceil(Math.max(pa[1],pb[1],pc[1])));if(x0>x1||y0>y1)continue;let k=mat0[t/3];
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let X=x+.5,Y=y+.5,u=((pb[0]-X)*(pc[1]-Y)-(pb[1]-Y)*(pc[0]-X))/area,v=((pc[0]-X)*(pa[1]-Y)-(pc[1]-Y)*(pa[0]-X))/area,w=1-u-v;if(Math.min(u,v,w)<-1e-5)continue;let A=u/pa[2],B=v/pb[2],C=w/pc[2],dep=1/(A+B+C),i=y*W+x;if(dep>=depth[i])continue;const get=(arr,j)=>(arr[a*3+j]*A+arr[b*3+j]*B+arr[c*3+j]*C)*dep;let nx=get(n0,0),ny=get(n0,1),nz=get(n0,2),normal=cl(.65+.37*(nx*(-.35)+ny*.58+nz*.68),.42,1.08);normal=Math.round(normal*9)/9;let rgb=material(k,get(raw0,0),get(raw0,1),get(raw0,2));for(let j=0;j<3;j++)pixels[i*4+j]=cl(rgb[j]*normal,0,255);depth[i]=dep}
 }return{pixels,depth}}
return{deform,transforms,diagnostics,material,raw,idx,mat,P,cycle};
})();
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
function garment(x,y,z){return y<1.60&&!hand(x,y,z)}
function hair(x,y,z){let a=Math.abs(x);return y>1.71&&(z<.014||y>1.795-.008*Math.cos(x*29)||a>.066&&z<.05&&y>1.745)}
// Relaxed arm stance, identical transform for fabric and exposed body.
function pose(p){let [x,y,z]=p,a=Math.abs(x),sg=Math.sign(x);if(y>.96&&y<1.61&&a>.184){let ang=.48*smooth(.184,.30,a),dx=a-.198,dy=y-1.485;x=sg*(.198+dx*Math.cos(ang)+dy*Math.sin(ang));y=1.485-dx*Math.sin(ang)+dy*Math.cos(ang)}return [x,y,z]}
let sm=pts.map(p=>p.slice());for(let pass=0;pass<5;pass++){let next=sm.map((p,i)=>{if(!garment(...pts[i])||!adj[i].size)return p;let n=[0,0,0];for(let j of adj[i])for(let k=0;k<3;k++)n[k]+=sm[j][k]/adj[i].size;return p.map((v,k)=>v*.53+n[k]*.47)});sm=next}
let pp=[],rr=[],ii=[],mm=[],lookup=new Map(),tags=[],tag='body';
function vert(p,rest=p){let i=pp.length/3;pp.push(...p);rr.push(...rest);tags.push(tag);return i}
function tri(a,b,c,k){if(new Set([a,b,c]).size===3){ii.push(a,b,c);mm.push(k)}}
function quad(a,b,c,d,k){tri(a,b,c,k);tri(a,c,d,k)}
function bodyVert(i,kind){const key=i+':'+kind;if(lookup.has(key))return lookup.get(key);let p=pts[i],q=p.slice();
 if(kind===1||kind===3){q=sm[i].map((v,k)=>v+baseN[i][k]*(p[1]>.95?.016:.022));if(p[1]<.23){let f=1-smooth(.14,.23,p[1]);q[0]=p[0]*.22+q[0]*.78+Math.sign(p[0])*.005*f;q[1]=Math.max(.003,q[1]);q[2]+= .009*f*smooth(.04,.13,p[2]);}if(p[1]>.9&&p[1]<1.47&&Math.abs(p[0])<.25){q[0]*=1.04;q[2]*=1.06}}
 if(kind===2){q=p.map((v,k)=>v+baseN[i][k]*(.003+.003*smooth(1.74,1.85,p[1])));q[1]+=.001}
 const j=vert(pose(q),p);lookup.set(key,j);return j}
for(let t=0;t<faces.length;t+=3){let ids=Array.from(faces.slice(t,t+3)),c=[0,0,0];for(let j of ids)for(let k=0;k<3;k++)c[k]+=pts[j][k]/3;let [x,y,z]=c,k=mats[t/3]===4?4:0;
 if(k!==4){if(garment(x,y,z))k=y<.23?3:1;}
 tri(...ids.map(i=>bodyVert(i,k)),k)}
// Fully modeled low-poly boots: tapered rings, toe box, thick tread; independently generated.
// Boots use the original continuous MakeHuman foot and lower-leg surface; no separate socket or cuff mesh.
tag='chest';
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
 solve(T,'Lhip','Lknee','Lankle',[-.255,.104,.76],[-.08,1,.04],rot(-.62,0,0));
 solve(T,'Rhip','Rknee','Rankle',[.405,.07687,.48],[.72,.80,.08],rot(0,.22,0));
 // Left hand continuously follows his injured lower ribs. Right rests on bent-leg side? use floor brace beside extended leg.
 const chest=T[B.spine],wound=add(chest.p,mv(chest.R,[-.204,.095,.172])),hL=sub(bones[B.Lfingers].p,bones[B.Lwrist].p),hR=sub(bones[B.Rfingers].p,bones[B.Rwrist].p);
 let rL=align(hL,unit([.84,-.18,.38]));solve(T,'Lshoulder','Lelbow','Lwrist',wound,[-1,-.55,-.12],rL);
 let target=[.38,.265,.33],rR=align(hR,unit([.10,-.33,.94]));solve(T,'Rshoulder','Relbow','Rwrist',target,[.80,-.55,-.18],rR);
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
puddle(-.25,.11,.38,.32,1.3);puddle(-.46,.35,.075,.045,2);puddle(-.50,.43,.028,.022,1);
function diagnostics(){let a=deform(0),finite=true,footMove=0,minY=Infinity,minZ=Infinity,seatY=Infinity;for(let t of [0,650,2600,4400,5800,9000,10400])for(let speaking of [false,true]){let b=deform(t,speaking);for(let i=0;i<weights.length;i++){let k=i*3;finite=finite&&Number.isFinite(b.p[k])&&Number.isFinite(b.p[k+1])&&Number.isFinite(b.p[k+2]);minY=Math.min(minY,b.p[k+1]);minZ=Math.min(minZ,b.p[k+2]);if(raw[k+1]<.095)footMove=Math.max(footMove,Math.hypot(b.p[k]-a.p[k],b.p[k+1]-a.p[k+1],b.p[k+2]-a.p[k+2]));if(raw[k+1]>.91&&raw[k+1]<1.03&&Math.abs(raw[k])<.16)seatY=Math.min(seatY,b.p[k+1]);}}return {bones:bones.length,finite,footMove,minY,minZ,seatY,head:transforms(0)[B.head].p,ankles:[transforms(0)[B.Lankle].p,transforms(0)[B.Rankle].p]}}
const bell=(v,c,r)=>Math.exp(-(((v-c)/r)**2)),mix=(v,w,t)=>v.map((n,i)=>n*(1-t)+w[i]*t),hash=(x,y,z)=>{let n=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return n-Math.floor(n)};
function material(k,x,y,z){let a=Math.abs(x),noise=hash(Math.floor(x/.008),Math.floor(y/.008),Math.floor(z/.008))-.5;
 if(k===16){let n=hash(Math.floor(x/.022),Math.floor(z/.022),3);return [92+n*20,16+n*6,21+n*6]}if(k===14)return [89+noise*11,91+noise*11,86+noise*11];if(k===15)return [55+noise*12,59+noise*12,59+noise*12];if(k===4){let r=Math.hypot(a-.0305,y-1.738);return z>.084&&r<.009?(r<.0045?[24,22,20]:[67,49,34]):[169,161,149]}
 if(k===2){let h=hash(Math.floor(x/.004),Math.floor(y/.005),Math.floor(z/.004));return [24+18*h,21+16*h,18+14*h]}
 if(k===3||k===5){let laces=z>.035&&y>.045&&y<.145&&Math.abs(a-.207)<.036&&Math.floor(y/.012)%2===0;return laces?[23,24,26]:[37+noise*12,38+noise*12,40+noise*12]}
 if(k>=6){if(k===6)return [34+noise*9,43+noise*9,58+noise*9];if(k===7)return [47,56,69];if(k===8)return [158+noise*32,157+noise*32,146+noise*30];if(k===9)return [22+noise*8,24+noise*8,27+noise*8];return [47,49,50]}
 if(k===1){let rgb=y<1.04?[35,39,47]:[40,50,67],front=smooth(.025,.065,z),f=1;
 if(front>.6&&y>1.09&&y<1.535&&a<.006)rgb=[25,29,35];
 if(y>1.49&&y<1.59&&a<.065&&front>.55)rgb=[28,34,45];
 if(y>1.38&&y<1.48&&a>.19&&a<.28)rgb=[72,78,85];
 if(y>1.02&&y<1.076&&a<.20)rgb=[22,24,27];
 // restrained old stain on his left lower ribs; no graphic exposed injury
 let stain=(bell(y,1.22,.14)*bell(x,-.148,.122)+.45*bell(y,1.075,.12)*bell(x,-.115,.065))*smooth(-.085,.035,z)*(.68+.32*hash(Math.floor(x/.018),Math.floor(y/.02),0));
 rgb=mix(rgb,[130,24,29],Math.min(1,stain*1.55));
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
return{deform,transforms,diagnostics,material,raw,idx,mat,P,bloodP,bloodN,bloodI,bloodMat};
})();
/* D04.1C — actual mesh actors, rendered into B1's existing per-pixel depth buffer. */
const B1Survivors=(()=>{
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),S=2.8,now=()=>performance.now();
const actors=[
 {id:'maintenance',room:'B1-170',name:'FILE CLERK',model:MaintenanceRig,x:5.8+(.65+MaintenanceRig.shelfEdge)/S,y:2.1+(.46+.020-MaintenanceRig.shelfZ)/S,angle:Math.PI/2,radius:.115,line:"Something came up from downstairs. That wasn't a person anymore.",duration:4700,phase:0},
 {id:'research',room:'B1-130',name:'RESEARCH ASSISTANT',model:ResearchRig,x:8.02,y:8.36,angle:-Math.PI*.63,radius:.12,line:"They were never supposed to accelerate the process that quickly.",duration:4500,phase:1800},
 {id:'security',room:'B1-200',name:'SECURITY OFFICER',model:SecurityRig,x:2.68,y:10.918,angle:-Math.PI/2,radius:.14,line:"Check administration. They write their damn access codes on sticky notes.",duration:4800,phase:3600}
];
const angleDelta=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
const ease01=x=>{x=clamp(x);return x*x*(3-2*x)};
let active=null,revision=0,stamp='',owner=null,hitDepth=null,counts=[0,0,0],lastW=320,lastH=200;const poseCache=new Map();
function key(p,level,doorRev){return [p.x,p.y,p.angle,p.pitch,level,doorRev].join('|')}
const spoken=new Map();
function state(a,t){let q=active&&active.a===a?t-active.start:-1;
 if(a.id==='research'){if(q<0)return {pose:1,speaking:false,state:'hiding'};if(q<1250)return {pose:1-ease01(q/1250),speaking:false,state:'rising'};if(t<active.speechEnd)return {pose:0,speaking:true,state:'speaking'};return {pose:ease01((t-active.speechEnd)/1400),speaking:false,state:'returning'};}
 return {pose:a.id==='maintenance'?true:q>=0&&t<active.speechEnd,speaking:q>=0&&t<active.speechEnd,state:q>=0&&t<active.speechEnd?'speaking':'idle'};}
function nextIndex(a){return Math.min(1,spoken.get(a.id)||0)}
function begin(a,t=now(),clip){if(active||!actors.includes(a)||!clip)return false;const rise=a.id==='research'?1250:0,fall=a.id==='research'?1400:0;active={a,clip,start:t,speechStart:t+rise,speechEnd:t+rise+clip.duration,end:t+rise+clip.duration+fall,facing:a.angle,lastTurn:t,returnFrom:null,announced:false};revision++;return true}
function cancel(){if(active){active=null;revision++;}}
function tick(t,p,level,show){if(active&&(level!==1||t>=active.end))cancel();
 let a=active?.a,v=a?state(a,t):null;
 if(a?.id==='research'){
   const q=t-active.start,dt=Math.max(0,Math.min(100,t-active.lastTurn))/1000;
   if(t>=active.speechEnd){if(active.returnFrom===null)active.returnFrom=active.facing;active.facing=active.returnFrom+angleDelta(active.returnFrom,a.angle)*ease01((t-active.speechEnd)/1400);}
   else if(q>=350){const desired=Math.atan2(p.y-a.y,p.x-a.x),delta=angleDelta(active.facing,desired);active.facing+=clamp(delta,-dt*(q<1250?5.5:4),dt*(q<1250?5.5:4));}
   active.lastTurn=t;
 }
 if(v?.speaking&&!active.announced){active.announced=true;spoken.set(a.id,nextIndex(a)+1);}
 show(v?.speaking?a:null);return v}
function world(a,x,y,z){let co=Math.cos(a.angle),si=Math.sin(a.angle);return [a.x-si*x/S+co*z/S,a.y+co*x/S+si*z/S,y/S]}
function clear(x,y){return actors.every(a=>{let dx=x-a.x,dy=y-a.y;if(Math.hypot(dx,dy)<.19+a.radius)return false;if(a.id==='security'){let p=world(a,-.255,0,.55);if(Math.hypot(x-p[0],y-p[1])<.25)return false;}return true})}
function visible(a,p,c,zone,line){let dx=a.x-p.x,dy=a.y-p.y,f=dx*c.fx+dy*c.fy,r=-dx*c.fy+dy*c.fx;if(Math.hypot(dx,dy)>5||f<-.30||Math.abs(r)>Math.max(0,f)*.85+.45)return false;return zone(p.x,p.y)===a.room||line(p.x,p.y,a.x,a.y)||line(p.x,p.y,a.x+.1,a.y+.1)||line(p.x,p.y,a.x-.1,a.y-.1)}
function frameToken(t,p,c,zone,line,level){return level===1&&actors.some(a=>visible(a,p,c,zone,line))?Math.floor(t/100):0}
function draw({W,H,pixels,depth,player,c,eye,level,light,zone,line,time,doorRev}){
 stamp=key(player,level,doorRev);lastW=W;lastH=H;if(!owner||owner.length!==W*H){owner=new Uint8Array(W*H);hitDepth=new Float32Array(W*H)}owner.fill(0);hitDepth.fill(Infinity);counts=[0,0,0];if(level!==1)return counts;
 const near=.035,focal=W/(2*.66);
 function vertex(x,y,z){let dx=x-player.x,dy=y-player.y,dz=z-eye,f=dx*c.fx+dy*c.fy;return [-dx*c.fy+dy*c.fx,-f*c.sp+dz*c.cp,f*c.cp+dz*c.sp]}
 function project(v){return [W*.5+focal*v[0]/v[2],H*.5-H*v[1]/v[2]]}
 function clip(poly){let out=[];for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length],A=a[2]>=near,B=b[2]>=near;if(A)out.push(a);if(A!==B){let t=(near-a[2])/(b[2]-a[2]);out.push(a.map((v,j)=>v+(b[j]-v)*t))}}return out}
 // Frank's Classic 64: native pixels, six-step light response, coarse nearest-sampled material coordinates.
 // These procedural meshes have no authored UV atlas; quantize each local material coordinate instead.
 function raster(a,b,c0,k,model,L,dist,ai,scale=1){let pa=project(a),pb=project(b),pc=project(c0),ax=pa[0],ay=pa[1],bx=pb[0],by=pb[1],cx=pc[0],cy=pc[1],area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<.0001)return;let x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(H-1,Math.ceil(Math.max(ay,by,cy)));if(x0>x1||y0>y1)return;
 let ia=1/a[2],ib=1/b[2],ic=1/c0[2];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let X=x+.5,Y=y+.5,p=((bx-X)*(cy-Y)-(by-Y)*(cx-X))/area,q=((cx-X)*(ay-Y)-(cy-Y)*(ax-X))/area,r=1-p-q;if(Math.min(p,q,r)<-1e-5)continue;let wa=p*ia,wb=q*ib,wc=r*ic,z=1/(wa+wb+wc),i=y*W+x;if(z>=depth[i])continue;let get=j=>(wa*a[j]+wb*b[j]+wc*c0[j])*z,rx=get(3),ry=get(4),rz=get(5),step=(k===0||k===2||k===4||k>=8)?.004:.0125;
 if(!model.textureUV&&k!==4&&k!==9&&k!==10){rx=Math.floor(rx/step)*step+step*.5;ry=Math.floor(ry/step)*step+step*.5;rz=Math.floor(rz/step)*step+step*.5}
 let rgb=model.textureUV?model.material(k,rx,ry,get(7),get(8),get(9),get(10)):model.material(k,rx,ry,rz),normal=model.textureUV?clamp(get(6),.7,1):Math.round(clamp(get(6),.4,1)*6)/6;if(!model.textureUV&&k===1&&rgb[0]>200&&rgb[1]>200)normal=.93;
 for(let ch=0;ch<3;ch++){let illum=L[ch]*dist*normal;if(model.textureUV){pixels[i*4+ch]=clamp(Math.round(rgb[ch]*normal/255*31)/31*255*L[ch]*dist*1.15*scale,0,255)}else{if(k===0)illum=clamp(illum*1.13,0,1.04);pixels[i*4+ch]=clamp(rgb[ch]*illum*scale,0,255)}}pixels[i*4+3]=255;depth[i]=z;if(ai>=0){owner[i]=ai+1;hitDepth[i]=z;counts[ai]++}
 }}
 function mesh(a,model,p,n,raw,idx,mat,L,dist,ai){const vtx=new Array(p.length/3);for(let i=0;i<vtx.length;i++){let j=i*3,pw=world(a,p[j],p[j+1],p[j+2]),v=vertex(...pw),nx=n[j],ny=n[j+1],nz=n[j+2];vtx[i]=[...v,raw[j],raw[j+1],raw[j+2],model.textureUV?.70+.30*Math.abs((.35*nx+.80*ny+.48*nz)/(Math.hypot(nx,ny,nz)*Math.hypot(.35,.80,.48)||1)):.55+.45*Math.max(0,-.28*nx+.83*ny+.48*nz)];if(model.textureUV)vtx[i].push(model.rest[j],model.rest[j+1],model.rest[j+2],model.mask[i])}for(let t=0;t<idx.length;t+=3){let poly=[vtx[idx[t]],vtx[idx[t+1]],vtx[idx[t+2]]];if(Math.max(poly[0][2],poly[1][2],poly[2][2])<near)continue;if(Math.min(poly[0][2],poly[1][2],poly[2][2])<near)poly=clip(poly);for(let j=1;j<poly.length-1;j++)raster(poly[0],poly[j],poly[j+1],mat[t/3],model,L,dist,ai)}}
// B1 completed appearance pass: use real rig-derived fixed-scale alpha atlases.
 // Preserve existing state, dialogue timing, visibility, hit ownership and puddle.
 function atlasActor(a,v,time,L,dist,ai){
  const bank=window.B1_COMPLETED_ATLAS, clips=bank?.actors[a.id];if(!clips)return false;
  const mode=a.id==='research'?'rise':'idle';
  const clip=clips[mode];if(!clip)throw Error('Missing actor animation '+a.id+'/'+mode);
  const angle=a.id==='research'&&active?.a===a?active.facing:a.angle;
  const vx=player.x-a.x,vy=player.y-a.y,localX=-Math.sin(angle)*vx+Math.cos(angle)*vy,localZ=Math.cos(angle)*vx+Math.sin(angle)*vy;
  const yaw=(Math.atan2(localX,localZ)*180/Math.PI+360)%360;
  const view=Math.round(yaw/30)%bank.angles.length;
  const index=mode==='rise'?Math.round(clamp(v.pose)*(clip.count-1)):0;
  const t=clip.views[view][index],dx=a.x-player.x,dy=a.y-player.y,f=dx*c.fx+dy*c.fy,r0=-dx*c.fy+dy*c.fx;
  if(f<=near)return true;
  const ppm=bank.ppm*S,half=bank.tile/2;
  // Invert the existing perspective projection on the camera-facing plane
  // at the actor's world position. Fixed scale and foot origin across all frames.
  for(let yy=0;yy<H;yy++){
   const u=(H*.5-(yy+.5))/H,den=c.cp-u*c.sp;if(den<=.00001)continue;
   const dz=f*(u*c.cp+c.sp)/den,z=f*c.cp+dz*c.sp;if(z<near)continue;
   const sy=Math.floor(bank.foot-(eye+dz)*ppm)-t.oy;if(sy<0||sy>=t.h)continue;
   const left=W*.5+focal*(r0+(half-t.ox-t.w)/ppm)/z;
   const right=W*.5+focal*(r0+(half-t.ox)/ppm)/z;
   const x0=Math.max(0,Math.floor(left)),x1=Math.min(W-1,Math.ceil(right));
   for(let xx=x0;xx<=x1;xx++){
    const r=(xx+.5-W*.5)*z/focal,sx=Math.floor(half-(r-r0)*ppm)-t.ox;
    if(sx<0||sx>=t.w)continue;
    const p=(sy*t.w+sx)*4,i=yy*W+xx;
    if(t.p[p+3]<128||z>=depth[i])continue;
    for(let ch=0;ch<3;ch++)pixels[i*4+ch]=clamp(t.p[p+ch]*L[ch]*dist*1.15,0,255);
    pixels[i*4+3]=255;depth[i]=z;owner[i]=ai+1;hitDepth[i]=z;counts[ai]++;
   }
  }return true;
 }
  for(let ai=0;ai<actors.length;ai++){let a=actors[ai];if(!visible(a,player,c,zone,line))continue;let model=a.model,v=state(a,time),t=Math.floor((time+a.phase)/100)*100,dist=Math.max(.70,1/(1+Math.hypot(a.x-player.x,a.y-player.y)*.035)),L=Array.from(light(a.x,a.y,a.id==='security'?.25:.52));if(a.id==='security'&&window.B1_GUARD_TRUE3D){mesh(a,model,model.bloodP,model.bloodN,model.bloodP,model.bloodI,model.bloodMat,Array.from(light(a.x,a.y,.015)),dist,-1);const mode=v.speaking?'talk':'idle',phase=(t%(mode==='talk'?2700:3000))/(mode==='talk'?2700:3000);for(const part of window.B1_GUARD_TRUE3D.pose(mode,phase))mesh(a,part,part.p,part.n,part.raw,part.idx,part.mat,L,dist,ai);continue;}if(window.B1_COMPLETED_ATLAS&&a.id!=='security'&&atlasActor(a,v,time,L,dist,ai))continue;let token=t+'|'+(typeof v.pose==='number'?Math.round(v.pose*32)/32:v.pose),cached=poseCache.get(a.id);if(!cached||cached.token!==token){cached={token,mesh:model.deform(t,v.pose)};poseCache.set(a.id,cached)}let pose=cached.mesh;
 if(a.id==='security')mesh(a,model,model.bloodP,model.bloodN,model.bloodP,model.bloodI,model.bloodMat,Array.from(light(a.x,a.y,.015)),dist,-1);
 const oriented=a.id==='research'&&active?.a===a?{...a,angle:active.facing}:a;
 mesh(oriented,model,pose.p,pose.n,model.raw,model.idx,model.mat,L,dist,ai);
 }
 return counts.slice()
}
function target(x,y,p,level,doorRev,ray){if(level!==1||!owner||stamp!==key(p,level,doorRev)||active)return null;let ix=Math.floor(x),iy=Math.floor(y);if(ix<0||iy<0||ix>=lastW||iy>=lastH)return null;let i=iy*lastW+ix,a=actors[owner[i]-1],d=hitDepth[i]*Math.hypot(...ray);return a&&d<=1.45?{actor:a,distance:d,t:hitDepth[i]}:null}
return{actors,begin,tick,state,nextIndex,cancel,clear,draw,target,frameToken,key,get revision(){return revision},get active(){return active},get counts(){return counts.slice()},get owner(){return owner}};
})();
