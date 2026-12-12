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
return{render,deform,transforms,diagnostics,vertices:P.length/3,triangles:idx.length/3};
})();