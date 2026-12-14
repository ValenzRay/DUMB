// D06.2G.2B — scientist prototype. Reuses the CC0 MakeHuman male anatomical source
// already licensed and tracked in maintenance_mh_v1_data.js, but with distinct
// facial proportions, hair, tailoring and body geometry. Static review only.
const B2Scientist=(()=>{
 const src=MAINT_MH_DATA[0],bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),p=Float32Array.from(new Int16Array(bytes(src.p).buffer),v=>v/10000),idx=new Uint16Array(bytes(src.i).buffer),mats=bytes(src.m),out=[];
 const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>mul(a,1/(Math.hypot(...a)||1)),cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),sm=x=>{x=cl(x);return x*x*(3-2*x)},bell=(x,c,r)=>Math.exp(-(((x-c)/r)**2));
 const palette={coat:[205,208,196],lapel:[223,224,210],seam:[173,177,166],shirt:[130,155,163],tie:[73,52,47],pants:[69,73,70],shoe:[48,42,36],sole:[29,28,27],hair:[93,87,77],skin:[184,147,120],frame:[55,55,49],pen:[68,88,115],badge:[161,170,158]};
 function tri(a,b,c,mat,col){let n=unit(cross(sub(b,a),sub(c,a))),mid=mul(add(add(a,b),c),1/3),v=(((Math.floor(mid[0]*90)*17+Math.floor(mid[1]*80)*31+Math.floor(mid[2]*70)*13)%7+7)%7-3)*1.4;out.push({p:[a,b,c],n,color:(col||palette[mat]).map(x=>cl((x+v)/255)),group:mat});}
 function quad(a,b,c,d,mat,col){tri(a,b,c,mat,col);tri(a,c,d,mat,col)}
 function box(x,y,z,w,h,d,mat,col){let a=w/2,b=h/2,c=d/2,V=[[-a,-b,-c],[a,-b,-c],[a,b,-c],[-a,b,-c],[-a,-b,c],[a,-b,c],[a,b,c],[-a,b,c]].map(p=>add(p,[x,y,z]));for(let f of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[3,7,6,2],[0,4,7,3],[1,2,6,5]])quad(...f.map(i=>V[i]),mat,col)}
 // Horizontal rings; open-front coat spans from right front edge around back to left.
 function rings(rows,mat,N=20,open=false){let v=rows.map(([x,y,z,rx,rz,gap=0])=>Array.from({length:N+1},(_,i)=>{let a=gap+(2*Math.PI-2*gap)*i/N;return [x+rx*Math.sin(a),y,z+rz*Math.cos(a)]}));for(let j=0;j<v.length-1;j++)for(let k=0;k<N;k++)quad(v[j][k],v[j][k+1],v[j+1][k+1],v[j+1][k],mat);if(!open)for(let j of [0,v.length-1])for(let k=0;k<N;k++)tri(rows[j].slice(0,3),v[j][k],v[j][k+1],mat);else for(let k of [0,N])for(let j=0;j<v.length-1;j++){let a=v[j][k],b=v[j+1][k],ai=[a[0]*.95,a[1],a[2]-.007],bi=[b[0]*.95,b[1],b[2]-.007];quad(a,b,bi,ai,'seam')};return v}
 function tube(rows,mat,N=12){let v=rows.map((r,j)=>{let a=r.slice(0,3),b=rows[Math.min(j+1,rows.length-1)].slice(0,3),c=rows[Math.max(j-1,0)].slice(0,3),axis=unit(sub(b,c)),u=unit(cross(axis,[0,0,1])),v=unit(cross(axis,u));return Array.from({length:N},(_,k)=>add(a,add(mul(u,r[3]*Math.cos(k*2*Math.PI/N)),mul(v,r[4]*Math.sin(k*2*Math.PI/N))))) });for(let j=0;j<v.length-1;j++)for(let k=0;k<N;k++)quad(v[j][k],v[j][(k+1)%N],v[j+1][(k+1)%N],v[j+1][k],mat);for(let j of [0,v.length-1])for(let k=0;k<N;k++)tri(rows[j].slice(0,3),v[j][k],v[j][(k+1)%N],mat)}
 // Slightly narrow shoulders, slim straight trousers and ordinary leather shoes.
 for(let s of [-1,1]){rings([[s*.093,.91,-.016,.096,.097],[s*.098,.77,-.016,.081,.082],[s*.112,.48,-.015,.065,.067],[s*.118,.23,-.012,.052,.054],[s*.118,.095,-.015,.056,.057]],'pants',14);rings([[s*.118,.013,.045,.068,.139],[s*.118,.042,.045,.07,.142],[s*.118,.080,.048,.066,.128],[s*.118,.13,.001,.053,.075],[s*.118,.16,-.018,.048,.053]],'shoe',14);rings([[s*.118,.009,.045,.071,.144],[s*.118,.032,.045,.071,.144]],'sole',14);}
 rings([[0,.93,-.02,.153,.096],[0,1.05,-.02,.146,.097],[0,1.25,-.02,.155,.098],[0,1.40,-.02,.166,.099],[0,1.49,-.018,.119,.071],[0,1.535,-.016,.057,.050]],'shirt',24);
 // Connected coat surface: two armhole loops cut out of the torso, then stitched
 // directly to the sleeve rings using the exact same boundary vertex positions.
 const rows=[[.765,.180,.120,.43],[.87,.176,.120,.38],[1.04,.163,.110,.29],[1.18,.166,.113,.27],[1.25,.173,.114,.32],[1.36,.191,.119,.37],[1.45,.195,.111,.44],[1.49,.155,.090,.56],[1.535,.075,.065,.68]],N=28;
 const R=rows.map(([y,rx,rz,gap],j)=>Array.from({length:N+1},(_,k)=>{let a=gap+(2*Math.PI-2*gap)*k/N,fold=(j<4?1+.024*Math.cos(a*7+j*.65):1);return [rx*Math.sin(a)*fold,y,-.020+rz*Math.cos(a)*fold]}));
 const holes=[{s:1,k0:5,k1:10},{s:-1,k0:18,k1:23}],j0=4,j1=7;
 for(let j=0;j<rows.length-1;j++)for(let k=0;k<N;k++){if(j>=j0&&j<j1&&holes.some(h=>k>=h.k0&&k<h.k1))continue;quad(R[j][k],R[j][k+1],R[j+1][k+1],R[j+1][k],'coat');}
 // Thin turned coat edges and hem; no oversized projecting armor pieces.
 for(let k of [0,N])for(let j=0;j<rows.length-1;j++){let a=R[j][k],b=R[j+1][k];quad(a,b,[b[0]*.97,b[1],b[2]-.006],[a[0]*.97,a[1],a[2]-.006],'seam');}
 for(let k=0;k<N;k++)quad(R[0][k],R[0][k+1],R[0][k+1].map((v,i)=>i===1?v+.007:v*.96),R[0][k].map((v,i)=>i===1?v+.007:v*.96),'seam');
 // Close-fitting shirt collar: covers actual base-of-neck, not exposed shoulder anatomy.
 rings([[0,1.493,-.016,.085,.070],[0,1.535,-.016,.066,.060],[0,1.565,-.016,.057,.052]],'shirt',24);
 const sleeveSeams=[];
 for(let h of holes){
  const {s,k0,k1}=h,loop=[];
  for(let k=k0;k<k1;k++)loop.push(R[j0][k]);
  for(let j=j0;j<j1;j++)loop.push(R[j][k1]);
  for(let k=k1;k>k0;k--)loop.push(R[j1][k]);
  for(let j=j1;j>j0;j--)loop.push(R[j][k0]);
  const center=mul(loop.reduce((a,b)=>add(a,b),[0,0,0]),1/loop.length);
  // Use the perimeter direction projected into a sleeve cross section, preserving the loop order.
  const outward=unit([s*.58,-.82,0]),U=unit(cross(outward,[0,0,1])),V=unit(cross(outward,U));
  let angles=loop.map(q=>Math.atan2(dot(sub(q,center),V),dot(sub(q,center),U)));
  const sleeveRows=[[s*.203,1.353,-.018,.074,.075],[s*.225,1.260,-.008,.063,.063],[s*.234,1.177,.007,.054,.056],[s*.238,1.072,.027,.048,.049],[s*.244,.963,.049,.044,.044]];
  let prev=loop;
  for(let [x,y,z,a,b] of sleeveRows){const axis=unit([s*.08,-1,.16]),u=unit(cross(axis,[0,0,1])),v=unit(cross(axis,u)),next=angles.map(t=>add([x,y,z],add(mul(u,a*Math.cos(t)),mul(v,b*Math.sin(t)))));for(let k=0;k<loop.length;k++)quad(prev[k],prev[(k+1)%loop.length],next[(k+1)%loop.length],next[k],'coat');prev=next;}
  sleeveSeams.push({side:s,vertices:loop.length,loop});
  let a=[s*.064,1.527,.035],b=[s*.119,1.445,.079],c=[s*.086,1.382,.103],d=[s*.032,1.20,.103],e=[s*.050,1.437,.094];
  tri(a,b,e,'lapel');tri(e,b,c,'lapel');tri(e,c,d,'lapel');tri(a,e,[s*.018,1.48,.074],'shirt',[172,186,187]);
  tube([[s*.244,.980,.046,.045,.044],[s*.244,.945,.052,.044,.043]],'lapel');
  // Original articulated human hand mesh, oriented downward from matching wrist.
  const orig=[s*.491010,1.132884,.158869],axis=unit([s*.129282,-.122515,.182142]),right=unit(cross(axis,[0,1,0])),up=unit(cross(right,axis)),target=[s*.244,.952,.052],dest=unit([s*.005,-1,.09]),dr=unit(cross(dest,[0,0,1])),du=unit(cross(dr,dest));
  function hand(v){let d=sub(v,orig);return add(target,add(mul(dest,dot(d,axis)*.92),add(mul(dr,dot(d,right)*.89),mul(du,dot(d,up)*.89))))}
  for(let i=0;i<idx.length;i+=3){let V=[0,1,2].map(k=>Array.from(p.slice(idx[i+k]*3,idx[i+k]*3+3))),mid=mul(add(add(V[0],V[1]),V[2]),1/3);if(mid[0]*s>.425&&mid[2]>.09&&dot(sub(mid,orig),axis)>-.029)tri(...V.map(hand),'skin')}
 }
 // Tie, shirt collar, chest badge/pen and large coat patch pockets.
 quad([-.027,1.48,.064],[.027,1.48,.064],[.022,1.43,.103],[-.022,1.43,.103],'tie');
 tri([-.020,1.43,.105],[.020,1.43,.105],[.032,1.225,.093],'tie');tri([-.020,1.43,.105],[.032,1.225,.093],[0,1.18,.10],'tie');tri([-.020,1.43,.105],[0,1.18,.10],[-.031,1.225,.093],'tie');
 for(let s of [-1,1]){let x=s*.116;box(x,.946,.073,.090,.115,.014,'coat',[192,196,183]);box(x,1.004,.086,.094,.012,.014,'seam');}
 box(.114,1.339,.087,.094,.078,.017,'coat',[191,197,183]);box(.114,1.382,.099,.098,.014,.022,'seam');box(.106,1.405,.101,.011,.075,.018,'pen');box(.126,1.402,.102,.009,.068,.018,'frame');box(-.119,1.355,.091,.075,.047,.015,'badge');box(-.119,1.371,.101,.061,.009,.005,'frame');box(-.133,1.349,.101,.018,.019,.005,'seam');
 // Revised natural face, shorter neck, receding salt-and-pepper hair.
 function head(v){let [x,y,z]=v,neck=bell(y,1.555,.042),jaw=bell(y,1.606,.039),front=sm((z+.012)/.12),nose=bell(y,1.65,.018)*bell(x,0,.026)*sm((z-.09)/.045);
 // Shorten neck and face, preserve the eye/cranium proportions. Pull loose
 // anterior throat skin inward, but leave the nose/lips and chin distinct.
 let yy=1.55+(y-1.55)*.83-.007*sm((y-1.55)/.055)+.012*jaw*front;
 let zz=(z+.015)*(1-.30*neck-.19*jaw)-.015-.014*jaw*front-.009*nose;
 return [x*(1-.20*neck-.12*jaw+.015*sm((y-1.67)/.05)),yy,zz];}
 function faceColor(v,k){let [x,y,z]=v,a=Math.abs(x),front=sm((z-.055)/.05),shade=bell(y,1.685,.014)*bell(a,.033,.026)*front,lip=bell(y,1.615,.004)*bell(a,0,.024)*front,brow=bell(y,1.705,.004)*bell(a,.036,.023)*front;let base=[190,153,125];if(k===4){let r=Math.hypot(a-.0305,y-1.687);return z>.084&&r<.010?(r<.005?[30,30,27]:[82,93,88]):[186,181,166]}return base.map((v,i)=>v-(shade*.29+brow*.39)*[83,73,63][i]-lip*[63,86,76][i]);}
 for(let i=0;i<idx.length;i+=3){let V=[0,1,2].map(k=>Array.from(p.slice(idx[i+k]*3,idx[i+k]*3+3))),mid=mul(add(add(V[0],V[1]),V[2]),1/3),[x,y,z]=mid;if(y<1.545||Math.abs(x)>.108)continue;let k=mats[i/3],hair=y>1.65&&(z<-.018||Math.abs(x)>.065&&z<.055&&y>1.695||y>1.755+.009*Math.cos(x*38)&&z<.10);let col=hair?[91+25*bell(Math.abs(x),.063,.018),85+25*bell(Math.abs(x),.063,.018),76+25*bell(Math.abs(x),.063,.018)]:faceColor(mid,k);let A=V.map(v=>{let q=head(v);if(hair){q[0]*=1.006;q[2]+=(q[2]>.01?.0006:-.0006);q[1]+=.001}return q});tri(...A,hair?'hair':'skin',col);}
 // Thin rectangular wire frames follow face, with no opaque lens surface.
 const eyeY=head([0,1.687,0])[1],eyeZ=.108;
 for(let s of [-1,1]){let x=s*.031;for(let y of [eyeY-.014,eyeY+.014])box(x,y,eyeZ,.050,.0028,.003,'frame');for(let xx of [x-.026,x+.026])box(xx,eyeY,eyeZ,.0028,.028,.003,'frame');tube([[s*.057,eyeY+.009,eyeZ,.0026,.0026],[s*.078,eyeY+.009,.051,.0026,.0026],[s*.080,eyeY,.004,.0026,.0026]],'frame',6)}
 box(0,eyeY+.004,eyeZ,.013,.004,.004,'frame');
 return {triangles:out, height:Math.max(...out.flatMap(t=>t.p.map(v=>v[1]))),sleeveSeams,source:'MAINT_MH_DATA CC0, connected coat and revised head'};
})();
