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
return{render,transforms,deform,diagnostics,cycle,vertices:P.length/3,triangles:idx.length/3};
})();