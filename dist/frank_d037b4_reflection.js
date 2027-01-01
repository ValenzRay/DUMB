// D03.7B.2: grounded locomotion and environmental scale study.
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
let revision=0, enabled=true, actors=[],idleEnabled=true,rigVisible=false,epoch=null,frozen=0,jog=false;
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

const bones=[],B={};
function bone(name,parent,p){let id=bones.length;B[name]=id;bones.push({name,parent:parent===null?-1:B[parent],p});return id}
bone('root',null,[0,0,0]);bone('pelvis','root',[0,.97,0]);bone('spine','pelvis',[0,1.14,.015]);bone('chest','spine',[0,1.36,.02]);bone('neck','chest',[0,1.57,.015]);bone('head','neck',[0,1.65,.035]);
for(let s of [-1,1]){let n=s<0?'L':'R';
 bone(n+'clavicle','chest',[s*.075,1.48,.01]);bone(n+'shoulder',n+'clavicle',[s*.207,1.49,.015]);bone(n+'elbow',n+'shoulder',[s*.239,1.235,.047]);bone(n+'wrist',n+'elbow',[s*.273,1.065,.205]);bone(n+'fingers',n+'wrist',[s*.269,.972,.295]);
 bone(n+'hip','pelvis',[s*.103,.96,0]);bone(n+'knee',n+'hip',[s*.112,.53,.012]);bone(n+'ankle',n+'knee',[s*.12,.105,-.015]);}
const smoothstep=(a,b,x)=>{let t=cl((x-a)/(b-a));return t*t*(3-2*t)};
function blend(y,levels){if(y<=levels[0][0])return [[B[levels[0][1]],1]];for(let i=1;i<levels.length;i++)if(y<=levels[i][0]){if(levels[i-1][1]===levels[i][1])return [[B[levels[i][1]],1]];let t=smoothstep(levels[i-1][0],levels[i][0],y);return [[B[levels[i-1][1]],1-t],[B[levels[i][1]],t]]}return [[B[levels[levels.length-1][1]],1]]}
function skinWeights(x,y,z,posed,meshIndex){
 let a=Math.abs(x),n=x<0?'L':'R',out=[];
 if(meshIndex===2||y>1.655)return [[B.head,1]];
 if(meshIndex===3)return [[B[n+'ankle'],1]];
 if(y<.95){return blend(y,[[.115,n+'ankle'],[.18,n+'knee'],[.49,n+'knee'],[.575,n+'hip'],[.88,n+'hip'],[.95,'pelvis']]).filter(q=>q[1]>1e-7)}
 let torso=blend(y,[[.97,'pelvis'],[1.15,'spine'],[1.35,'chest'],[1.51,'chest'],[1.59,'neck'],[1.655,'head']]);
 let arm=y<1.61&&y>.99?smoothstep(.185,.28,a)*(1-smoothstep(1.53,1.61,y)):0;
 if(arm>.00001){
  let limb=blend(a,[[.19,n+'clavicle'],[.29,n+'shoulder'],[.35,n+'shoulder'],[.43,n+'elbow'],[.48,n+'elbow'],[.525,n+'wrist'],[.55,n+'wrist'],[.585,n+'fingers']]);
  // Only exposed fingers use the distal joint; jacket sleeve uses wrist instead.
  for(let q of limb)if(meshIndex===1&&q[0]===B[n+'fingers'])q[0]=B[n+'wrist'];
  for(let [j,w] of limb)out.push([j,w*arm]);
 }
 for(let [j,w] of torso)out.push([j,w*(1-arm)]);
 let merged=new Map();for(let [j,w] of out)if(w>1e-7)merged.set(j,(merged.get(j)||0)+w);
 let total=[...merged.values()].reduce((a,b)=>a+b,0);
 return [...merged].map(([j,w])=>[j,w/total]);
}
const ident=[1,0,0,0,1,0,0,0,1],mv=(a,v)=>[a[0]*v[0]+a[1]*v[1]+a[2]*v[2],a[3]*v[0]+a[4]*v[1]+a[5]*v[2],a[6]*v[0]+a[7]*v[1]+a[8]*v[2]];
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]);
function mm(a,b){let m=[];for(let r=0;r<3;r++)for(let c=0;c<3;c++)m.push(a[r*3]*b[c]+a[r*3+1]*b[c+3]+a[r*3+2]*b[c+6]);return m}
function rot(x,y,z){let a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);return mm([e,-f,0,f,e,0,0,0,1],mm([c,0,d,0,1,0,-d,0,c],[1,0,0,0,a,-b,0,b,a]))}
function transforms(time,phase=0,active=true,motion=null,playerPose=null){
 let t=time*.001,osc=active?1:0,breath=Math.sin(t*1.65+phase)*osc,sway=Math.sin(t*.89+phase)*osc,slow=Math.sin(t*.57+phase+.7)*osc;
 let angles=Array.from({length:bones.length},()=>[0,0,0]);
 // Grounded stance: pelvis and feet remain fixed during idle. Motion starts above hips.
 angles[B.spine]=[.012+.008*breath,.013*slow,.018+.007*sway];
 angles[B.chest]=[-.014-.013*breath,.009*sway,-.007-.005*sway];
 angles[B.neck]=[.006*breath,-.008*sway,-.008];
 angles[B.head]=[-.012+.011*slow,.029*slow,.010-.007*sway];
 for(let s of [-1,1]){let n=s<0?'L':'R',p=s<0?1:-1;
  angles[B[n+'clavicle']]=[0,0,s*(-.020+.006*breath)];
  angles[B[n+'shoulder']]=[.105+.014*breath+p*.009*sway,s*.025,s*(-.045+.012*sway)];
  angles[B[n+'elbow']]=[.17+p*.035+.012*sway,0,s*.018];
  angles[B[n+'wrist']]=[-.045+.012*slow,s*.055,s*.028];
  angles[B[n+'fingers']]=[-.13+.018*breath,0,0];
 }
 let rootDrop=0;
 if(motion&&motion.amount>0){let w=motion.amount,cycle=motion.cycle;
  rootDrop=w*((motion.kind==='run'?.095:.052)+(motion.kind==='run'?.012:.009)*Math.cos(cycle*4*Math.PI));
  angles[B.spine][0]+=(motion.kind==='run'?.105:.025)*w;angles[B.chest][1]+=.055*Math.sin(cycle*2*Math.PI)*w;
  angles[B.head][1]-=.035*Math.sin(cycle*2*Math.PI)*w;
  for(let s of [-1,1]){let n=s<0?'L':'R',q=(cycle+(s<0?0:.5))%1;
   let swing=Math.cos(q*2*Math.PI);
   angles[B[n+'shoulder']][0]+=(motion.kind==='run'?.53:motion.kind==='walk'?.32:.10)*swing*w;
   angles[B[n+'elbow']][0]+=(motion.kind==='run'?-.48:.09)*w;
   angles[B[n+'shoulder']][2]-=s*.035*w;
  }
 }
 // Only the player reflection uses the first-person arm pose; approved NPC animation stays intact.
 if(playerPose){
  const pitch=cl(playerPose.pitch||0,-.8,.8);
  angles[B.head][0]-=pitch*.75;angles[B.neck][0]-=pitch*.25;
  const mode=playerPose.index;
  for(let s of [-1,1]){let n=s<0?'L':'R',a=angles[B[n+'shoulder']],e=angles[B[n+'elbow']],wr=angles[B[n+'wrist']],fi=angles[B[n+'fingers']];
   // Preserve a relaxed bend and reduce arm swing while hands remain in the viewmodel.
   a[0]=-.14+(a[0]-.105)*.35;e[0]=-.16+(e[0]-.17)*.35;
   a[2]+=s*.07;wr[0]=-.04;fi[0]=-.17;
   if(mode===1){a[0]=-.48;a[2]+=s*.13;e[0]=-.68;wr[0]=.08;fi[0]=-.75;}
   if(mode===2&&s===1){a[0]=-.92-pitch*.35;e[0]=-.12;wr[0]=.05;fi[0]=-.05;}
  }
 }
 let world=[];for(let i=0;i<bones.length;i++){let b=bones[i],R=rot(...angles[i]),parent=b.parent;
  if(parent<0)world.push({R,p:b.p.slice()});else{let a=world[parent],p=add(a.p,mv(a.R,sub(b.p,bones[parent].p)));if(i===B.pelvis)p[1]-=rootDrop;world.push({R:mm(a.R,R),p})}
 }
 if(motion&&motion.amount>0){
  for(let s of [-1,1]){let n=s<0?'L':'R',q=((motion.cycle+(s<0?0:.5))%1+1)%1,w=motion.amount;
   let running=motion.kind==='run',forward=motion.kind==='walk'||motion.kind==='back'||running,stance=running?.47:.60,step=motion.speed*motion.period*stance*.5*(motion.kind==='back'?-1:1),offset,lift=0;
   let target=bones[B[n+'ankle']].p.slice();
   if(q<stance)offset=step*(1-2*q/stance);
   else {let t=(q-stance)/(1-stance);offset=step*(2*t*t*(3-2*t)-1);lift=(running?.12:.065)*Math.sin(Math.PI*t);}
   if(forward)target[2]+=offset*w;
   else if(motion.kind==='strafe')target[0]+=offset*motion.dir*w;
   else {target[0]+=s*.022*Math.sin(q*2*Math.PI)*w;target[2]+=.025*Math.cos(q*2*Math.PI)*w;}
   target[1]+=lift*w;
   if(forward&&q>=stance){
    // Thigh-led FK swing; IK for contact endpoints and ground safety.
    let t=(q-stance)/(1-stance),rest=bones[B[n+'ankle']].p.slice(),back=rest.slice(),front=rest.slice();back[2]-=step*w;front[2]+=step*w;
    let h=B[n+'hip'],k=B[n+'knee'],a=B[n+'ankle'],u=sub(bones[k].p,bones[h].p),v=sub(bones[a].p,bones[k].p);
    let A=world.slice(),C=world.slice();solveLeg(A,n,back);solveLeg(C,n,front);
    const sagittal=vec=>Math.atan2(-vec[2],-vec[1]),lerp=(x,y,t)=>x+(y-x)*t;
    let au=sub(A[k].p,A[h].p),av=sub(A[a].p,A[k].p),cu=sub(C[k].p,C[h].p),cv=sub(C[a].p,C[k].p);
    let h0=sagittal(au),h1=sagittal(cu),k0=sagittal(av)-h0,k1=sagittal(cv)-h1;
    let progress=smoothstep(0,1,t),lead=smoothstep(0,.80,t),pulse=Math.sin(Math.PI*t)**2;
    let hipAngle=lerp(h0,h1,lead)-(running?.18:.095)*pulse*w;
    let kneeAngle=lerp(k0,k1,progress)+(running?.67:.34)*pulse*w;
    let dir=(angle,x,l)=>{let r=Math.sqrt(Math.max(0,l*l-x*x));return [x,-Math.cos(angle)*r,-Math.sin(angle)*r]};
    let thigh=dir(hipAngle,lerp(au[0],cu[0],progress),Math.hypot(...u)),shin=dir(hipAngle+kneeAngle,lerp(av[0],cv[0],progress),Math.hypot(...v));
    let knee=add(world[h].p,thigh),ankle=add(knee,shin);
    world[h]={p:world[h].p,R:align(u,thigh)};world[k]={p:knee,R:align(v,shin)};world[a]={p:ankle,R:ident.slice()};
    if(ankle[1]<rest[1]+lift*w*.35){ankle[1]=rest[1]+lift*w*.35;solveLeg(world,n,ankle);}
   }else solveLeg(world,n,target);
  }
 }
 return world;
}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>{let l=Math.hypot(...a)||1;return a.map(x=>x/l)},mul=(a,k)=>a.map(x=>x*k);
function align(a,b){let u=norm(a),v=norm(b),c=cl(dot(u,v),-1,1),k=cross(u,v),[x,y,z]=k;
 if(c> .999999)return ident.slice();
 if(c<-.999999){let axis=norm(cross(u,Math.abs(u[0])<.8?[1,0,0]:[0,0,1]));return [0,1,2].flatMap(i=>[0,1,2].map(j=>2*axis[i]*axis[j]-(i===j?1:0)))}
 let f=1/(1+c);return [1-(y*y+z*z)*f,-z+x*y*f,y+x*z*f,z+y*x*f,1-(x*x+z*z)*f,-x+y*z*f,-y+z*x*f,x+z*y*f,1-(x*x+y*y)*f];
}
function solveLeg(world,n,target){let h=B[n+'hip'],k=B[n+'knee'],a=B[n+'ankle'],hip=world[h].p;
 let u=sub(bones[k].p,bones[h].p),v=sub(bones[a].p,bones[k].p),l1=Math.hypot(...u),l2=Math.hypot(...v),delta=sub(target,hip),axis=norm(delta),dist=cl(Math.hypot(...delta),.02,l1+l2-.0001);
 let along=(l1*l1-l2*l2+dist*dist)/(2*dist),height=Math.sqrt(Math.max(0,l1*l1-along*along)),bend=norm(sub([0,0,1],mul(axis,dot(axis,[0,0,1])))),knee=add(hip,add(mul(axis,along),mul(bend,height))),ankle=add(hip,mul(axis,dist));
 world[h]={p:hip,R:align(u,sub(knee,hip))};world[k]={p:knee,R:align(v,sub(ankle,knee))};world[a]={p:ankle,R:ident.slice()};
}
// Scripted preview routes. Distance and cycle are tied to actual movement.
// 1-second rests, travel legs, deliberate turns, then repeat.
function actorState(actor,time,index=0){
 let base={...actor,motion:null};if(!actor.kind||actor.kind==='idle')return base;
 let t=Math.max(0,time/1000),a=actor.angle,dx=Math.cos(a),dy=Math.sin(a),len=actor.length||0,period=actor.kind==='run'?.72:1.05;
 if(actor.kind==='turn'){
  let u=(t%8);let turn=u>=1&&u<2.4?1:u>=4.5&&u<5.9?-1:0;
  let f=u<1?0:u<2.4?smoothstep(1,2.4,u):u<4.5?1:u<5.9?1-smoothstep(4.5,5.9,u):0;
  let tt=turn===1?u-1:u-4.5,amount=turn?Math.sin(Math.PI*cl(tt/1.4)) :0;
  return {...base,angle:a+Math.PI*.75*f,motion:amount>0?{kind:'turn',amount,cycle:tt/.70,speed:.12,period:.70,dir:1}:null};
 }
 let travel=actor.travel||3,turnTime=actor.kind==='walk'||actor.kind==='run'?1.1:0,segment=1+travel+turnTime,whole=segment*2,u=t%whole,reverse=u>=segment,local=u%segment;
 let progress=cl((local-1)/travel),position=reverse?1-progress:progress;
 let dir=reverse?-1:1,px=actor.kind==='strafe'?-dy:dx,py=actor.kind==='strafe'?dx:dy;
 let amount=local>1&&local<1+travel?Math.min(1,(local-1)/.25,(1+travel-local)/.25):0;
 let angle=a+((actor.kind==='walk'||actor.kind==='run')?(reverse?Math.PI:0):0);
 let motion=amount>0?{kind:actor.kind,amount,cycle:(local-1)/period,speed:len*2.8/travel,period,dir}:null;
 if((actor.kind==='walk'||actor.kind==='run')&&local>=1+travel){let f=cl((local-1-travel)/turnTime);angle+=Math.PI*smoothstep(0,1,f);motion={kind:'turn',amount:Math.sin(Math.PI*f),cycle:f*1.5,speed:.12,period:.7,dir:1};}
 return {...base,x:actor.x+px*len*position,y:actor.y+py*len*position,angle,motion};
}
function clock(now){if(epoch===null)epoch=now;return idleEnabled?Math.max(0,now-epoch):frozen}
let paceEpoch=0,pacePending=false,paceAt=Infinity;
function actorList(now){let t=clock(now);return actors.map((a,i)=>{if(a.kind!=='walk')return actorState(a,t,i);let base=jog?{...a,kind:'run',travel:1.4}:a,elapsed=t-paceEpoch,cycle=2*(1+base.travel+1.1);if(pacePending&&t>=paceAt){paceEpoch=paceAt;jog=!jog;pacePending=false;base=jog?{...a,kind:'run',travel:1.4}:a;revision++;}return actorState(base,t-paceEpoch,i)})}
function paceToggle(now){let t=clock(now);actorList(now);pacePending=!pacePending;let a=actors.find(a=>a.kind==='walk');let cycle=2000*(1+(jog?1.4:(a?.travel||2.9))+1.1);paceAt=pacePending?paceEpoch+(Math.floor((t-paceEpoch)/cycle)+1)*cycle:Infinity;revision++;return pacePending?!jog:jog}
function paceLabel(){return (pacePending?'NEXT: ':'PACE: ')+( (pacePending?!jog:jog)?'RUN':'WALK')}
function deform(m,T){let P=new Float32Array(m.P.length),N=new Float32Array(m.N.length);
 for(let i=0;i<m.weights.length;i++){let k=i*3,p=m.P.slice(k,k+3),n=Array.from(m.N.slice(k,k+3));
  for(let [j,w] of m.weights[i]){let a=T[j],q=add(a.p,mv(a.R,sub(p,bones[j].p))),v=mv(a.R,n);for(let c=0;c<3;c++){P[k+c]+=q[c]*w;N[k+c]+=v[c]*w}}
  let l=Math.hypot(N[k],N[k+1],N[k+2])||1;for(let c=0;c<3;c++)N[k+c]/=l;
 }return {P,N};
}
function idleToggle(now=0){if(idleEnabled){frozen=clock(now);idleEnabled=false;}else{epoch=now-frozen;idleEnabled=true;}revision++;return idleEnabled}
function rigToggle(){rigVisible=!rigVisible;revision++;return rigVisible}
function frameToken(now,player,level){return enabled&&idleEnabled&&level===1&&actorList(now).some(a=>Math.hypot(a.x-player.x,a.y-player.y)<6)?Math.floor(clock(now)/83):0}

const meshes=MH2_DATA.map((o,meshIndex)=>{
 const V=Float32Array.from(new Int16Array(bytes(o.p).buffer),n=>n/10000),I=new Uint16Array(bytes(o.i).buffer),U=bytes(o.u),A=bytes(o.m);
 // Spatial vertex clustering only for this performance test; keep original source asset.
 let groups=new Map(),map=new Uint32Array(V.length/3),sums=[],P=[],orig=[],weights=[];
 for(let i=0;i<V.length;i+=3){
  let x=V[i],y=V[i+1],z=V[i+2],cell=y>1.57?.004:y>1.45?.009:.016;
  let key=[cell,Math.round(x/cell),Math.round(y/cell),Math.round(z/cell)].join(','),j=groups.get(key);
  if(j===undefined){j=sums.length;groups.set(key,j);sums.push([0,0,0,0]);}
  let q=sums[j];q[0]+=x;q[1]+=y;q[2]+=z;q[3]++;map[i/3]=j;
 }
 for(let q of sums){let p=q.slice(0,3).map(v=>v/q[3]),pp=pose(...(meshIndex===0?identity(...p):p));orig.push(...p);P.push(...pp);weights.push(skinWeights(...p,pp,meshIndex))}
 const faces=[],N=new Float32Array(P.length);
 for(let t=0;t<I.length;t+=3){let ids=[map[I[t]],map[I[t+1]],map[I[t+2]]];if(new Set(ids).size<3)continue;
  let [a,b,c]=ids.map(i=>i*3),ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2],n=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];if(Math.hypot(...n)<1e-10)continue;
  for(let j of [a,b,c])for(let k=0;k<3;k++)N[j+k]+=n[k];
  faces.push({ids,k:A[t/3],uv:[0,1,2].map(j=>[U[t*2+j*2]/255,U[t*2+j*2+1]/255])});
 }
 for(let i=0;i<N.length;i+=3){let n=Math.hypot(N[i],N[i+1],N[i+2])||1;for(let j=0;j<3;j++)N[i+j]/=n;}
 return {P,orig,N,faces,weights};
});
function load(){MH2_PROVENANCE.textures.forEach((url,k)=>{if(k===0)return;let im=new Image();im.crossOrigin='anonymous';im.onload=()=>{try{let c=document.createElement('canvas');c.width=c.height=512;let x=c.getContext('2d');x.drawImage(im,0,0,512,512);tex[k]=x.getImageData(0,0,512,512).data;if(k===2)cleanHair(tex[k]);states[k]='OK'}catch(e){states[k]='fallback'}revision++};im.onerror=()=>{states[k]='fallback';revision++};im.src='textures/'+url.split('/').pop()})}
function setActors(list){actors=list;epoch=null;frozen=0;paceEpoch=0;pacePending=false;paceAt=Infinity;jog=false;revision++}
function toggle(){enabled=!enabled;revision++;return enabled}
function material(k,x,y,z,u,v){
 let t=tex[k],rgb;if(t){let res=k===2?512:64,tx=cl(Math.floor(u*res)*512/res,0,511),ty=cl(Math.floor(v*res)*512/res,0,511),j=(ty*512+tx)*4;rgb=[t[j],t[j+1],t[j+2]];
 if(k===2){let [a,col]=sampleHair(t,u,v);if(a<.55)return null;rgb=[col[0]*.83+9,col[1]*.65+5,col[2]*.52+3]}
 if(k===1){let l=(rgb[0]+rgb[1]+rgb[2])/3;if(l<120)rgb=[l*.86+12,l*.87+13,l*.93+14]}}
 else rgb=fallback(k,x,y,z);
 return detail(k,x,y,z,rgb,u,v);
}
function draw({W,H,pixels,depth,player,eye,unit,level,sampleLight,time=0,reflection=null}){
 if(!enabled||level!==1)return 0;let count=0,fx=Math.cos(player.angle),fy=Math.sin(player.angle),cp=Math.cos(player.pitch),sp=Math.sin(player.pitch);
 const focal=W/(2*.66),near=.045;
 // Project and rasterize actual mesh triangles into the existing B1 depth buffer.
 function vertex(x,y,z){if(reflection)y=2*reflection.planeY-y;let dx=x-player.x,dy=y-player.y,dz=z-eye,f=dx*fx+dy*fy;return [-dx*fy+dy*fx,-f*sp+dz*cp,f*cp+dz*sp]}
 function project(v){return [W*.5+focal*v[0]/v[2],H*.5-H*v[1]/v[2]]}
 function clip(poly){let result=[];for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length],ina=a[2]>=near,inb=b[2]>=near;if(ina)result.push(a);if(ina!==inb){let t=(near-a[2])/(b[2]-a[2]);result.push(a.map((v,j)=>v+(b[j]-v)*t))}}return result}
 function raster(a,b,c,k,L,dist){let pa=project(a),pb=project(b),pc=project(c),ax=pa[0],ay=pa[1],bx=pb[0],by=pb[1],cx=pc[0],cy=pc[1],area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<.0001)return;
  let x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(H-1,Math.ceil(Math.max(ay,by,cy)));if(x0>x1||y0>y1)return;
  let ia=1/a[2],ib=1/b[2],ic=1/c[2];
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let X=x+.5,Y=y+.5,p=((bx-X)*(cy-Y)-(by-Y)*(cx-X))/area,q=((cx-X)*(ay-Y)-(cy-Y)*(ax-X))/area,r=1-p-q;if(Math.min(p,q,r)<-1e-5)continue;
   let wa=p*ia,wb=q*ib,wc=r*ic,iz=wa+wb+wc,z=1/iz,i=y*W+x;if(z>=depth[i]||reflection&&(!reflection.mask[i]||z<=reflection.paneDepth[i]+.00001))continue;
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
 let sceneActors=reflection?[reflection.actor]:actorList(time);
 for(let ai=0;ai<sceneActors.length;ai++){let actor=sceneActors[ai];
  let dx=actor.x-player.x,dy=(reflection?2*reflection.planeY-actor.y:actor.y)-player.y,range=Math.hypot(dx,dy),f=dx*fx+dy*fy,rr=-dx*fy+dy*fx;
  if(range>8||f<-.4||Math.abs(rr)>Math.max(0,f)*1.2+.65)continue;
  let co=Math.cos(actor.angle),si=Math.sin(actor.angle),L=Array.from(sampleLight(actor.x,actor.y,.52)),dist=Math.max(.70,1/(1+range*.035));
  let T=transforms(Math.floor(clock(time)/83)*83,ai*2.1,true,actor.motion,reflection?actor.playerPose:null);let worldPoint=(x,y,z)=>vertex(actor.x-si*x/unit+co*z/unit,actor.y+co*x/unit+si*z/unit,y/unit);
  for(let m of meshes){
   let posed=deform(m,T);
   let projected=new Array(m.P.length/3),normals=new Float32Array(projected.length);
   for(let i=0;i<projected.length;i++){let j=i*3,x=posed.P[j]/unit,y=posed.P[j+1]/unit,z=posed.P[j+2]/unit;
    projected[i]=vertex(actor.x-si*x+co*z,actor.y+co*x+si*z,y);
    let nx=posed.N[j],ny=posed.N[j+1],nz=posed.N[j+2];normals[i]=.55+.45*Math.max(0,-.28*nx+.83*ny+.48*nz);
   }
   for(let face of m.faces){
    let a=projected[face.ids[0]],b=projected[face.ids[1]],c=projected[face.ids[2]];if(Math.max(a[2],b[2],c[2])<near)continue;
    let poly=face.ids.map((id,j)=>{let k=id*3;return [...projected[id],m.orig[k],m.orig[k+1],m.orig[k+2],...face.uv[j],normals[id]]});
    if(Math.min(a[2],b[2],c[2])<near)poly=clip(poly);
    for(let j=1;j<poly.length-1;j++)raster(poly[0],poly[j],poly[j+1],face.k,L,dist);
   }
  }
  if(rigVisible&&!reflection){for(let j=1;j<bones.length;j++){let parent=bones[j].parent,a=worldPoint(...T[parent].p),b=worldPoint(...T[j].p);if(Math.min(a[2],b[2])<near)continue;let p=project(a),q=project(b),steps=Math.max(1,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])));for(let k=0;k<=steps;k++){let t=k/steps,x=Math.round(p[0]+(q[0]-p[0])*t),y=Math.round(p[1]+(q[1]-p[1])*t);if(x<0||x>=W||y<0||y>=H)continue;let z=1/((1-t)/a[2]+t/b[2]),i=y*W+x;if(z<=depth[i]+.12){pixels[i*4]=235;pixels[i*4+1]=190;pixels[i*4+2]=76;pixels[i*4+3]=255}}}}
 }
 return count;
}
return {draw,load,setActors,toggle,pose,identity,material,idleToggle,rigToggle,frameToken,transforms,deform,bones,meshes,actorState,actorList,paceToggle,paceLabel,get idleEnabled(){return idleEnabled},get rigVisible(){return rigVisible},get revision(){return revision},get enabled(){return enabled},get actors(){return actors},get triangles(){return meshes.reduce((a,m)=>a+m.faces.length,0)},get states(){return states.slice()}};
})();
