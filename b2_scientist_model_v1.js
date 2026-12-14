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
 rings([[0,.87,-.01,.179,.108],[0,1.05,-.01,.158,.102],[0,1.25,-.01,.174,.104],[0,1.40,-.012,.183,.10],[0,1.49,-.018,.12,.075],[0,1.535,-.018,.061,.055]],'shirt',24);
 // Separate long lab coat, slight irregular folds, open lower front.
 const coat=rings([[0,.765,-.01,.193,.135,.43],[0,.87,-.012,.190,.132,.37],[0,1.04,-.015,.181,.12,.26],[0,1.22,-.015,.184,.119,.25],[0,1.40,-.019,.205,.126,.38],[0,1.48,-.021,.169,.096,.54],[0,1.54,-.021,.076,.066,.78]],'coat',28,true);
 for(let s of [-1,1]){
  let a=[s*.062,1.527,.029],b=[s*.132,1.44,.087],c=[s*.095,1.388,.119],d=[s*.031,1.19,.112],e=[s*.052,1.437,.098];
  tri(a,b,e,'lapel');tri(e,b,c,'lapel');tri(e,c,d,'lapel');tri(a,e,[s*.018,1.48,.074],'shirt',[172,186,187]);
  const sh=[s*.188,1.422,-.018],el=[s*.239,1.185,.011],wr=[s*.244,.963,.049];tube([[...sh,.081,.085],[s*.220,1.328,-.01,.066,.067],[...el,.058,.061],[s*.244,1.075,.031,.051,.051],[...wr,.045,.044]],'coat');
  tube([[s*.244,.991,.046,.047,.046],[s*.244,.945,.052,.045,.043]],'lapel');
  // Original articulated human hand mesh, oriented downward from matching wrist.
  const orig=[s*.491010,1.132884,.158869],axis=unit([s*.129282,-.122515,.182142]),right=unit(cross(axis,[0,1,0])),up=unit(cross(right,axis)),target=[s*.244,.952,.052],dest=unit([s*.005,-1,.09]),dr=unit(cross(dest,[0,0,1])),du=unit(cross(dr,dest));
  function hand(v){let d=sub(v,orig);return add(target,add(mul(dest,dot(d,axis)*.92),add(mul(dr,dot(d,right)*.89),mul(du,dot(d,up)*.89))))}
  for(let i=0;i<idx.length;i+=3){let V=[0,1,2].map(k=>Array.from(p.slice(idx[i+k]*3,idx[i+k]*3+3))),mid=mul(add(add(V[0],V[1]),V[2]),1/3);if(mid[0]*s>.425&&mid[2]>.09&&dot(sub(mid,orig),axis)>-.029)tri(...V.map(hand),'skin')}
 }
 // Tie, shirt collar, chest badge/pen and large coat patch pockets.
 quad([-.027,1.48,.064],[.027,1.48,.064],[.022,1.43,.103],[-.022,1.43,.103],'tie');
 tri([-.020,1.43,.105],[.020,1.43,.105],[.032,1.225,.093],'tie');tri([-.020,1.43,.105],[.032,1.225,.093],[0,1.18,.10],'tie');tri([-.020,1.43,.105],[0,1.18,.10],[-.031,1.225,.093],'tie');
 for(let s of [-1,1]){let x=s*.116;box(x,.946,.102,.112,.13,.019,'coat',[192,196,183]);box(x,1.012,.115,.115,.014,.023,'seam');}
 box(.114,1.339,.103,.094,.078,.017,'coat',[191,197,183]);box(.114,1.382,.117,.098,.014,.022,'seam');box(.106,1.405,.118,.011,.075,.018,'pen');box(.126,1.402,.119,.009,.068,.018,'frame');box(-.119,1.355,.109,.075,.047,.015,'badge');box(-.119,1.371,.12,.061,.009,.005,'frame');box(-.133,1.349,.12,.018,.019,.005,'seam');
 // Distinct face: narrower jaw, longer midface, receding salt-and-pepper side part.
 function head(v){let [x,y,z]=v,t=sm((y-1.53)/.09);return [x*(1-.12*t-.04*bell(y,1.59,.05)),y+.026*t+.012*bell(y,1.64,.06),z*(1-.07*t)+.007*t+bell(y,1.649,.027)*bell(x,0,.022)*.006]}
 function faceColor(v,k){let [x,y,z]=v,a=Math.abs(x),front=sm((z-.055)/.05),shade=bell(y,1.685,.014)*bell(a,.033,.026)*front,lip=bell(y,1.615,.004)*bell(a,0,.024)*front,brow=bell(y,1.705,.004)*bell(a,.036,.023)*front;let base=[190,153,125];if(k===4){let r=Math.hypot(a-.0305,y-1.687);return z>.084&&r<.010?(r<.005?[30,30,27]:[82,93,88]):[186,181,166]}return base.map((v,i)=>v-(shade*.29+brow*.39)*[83,73,63][i]-lip*[63,86,76][i]);}
 for(let i=0;i<idx.length;i+=3){let V=[0,1,2].map(k=>Array.from(p.slice(idx[i+k]*3,idx[i+k]*3+3))),mid=mul(add(add(V[0],V[1]),V[2]),1/3),[x,y,z]=mid;if(y<1.49||Math.abs(x)>.133)continue;let k=mats[i/3],hair=y>1.65&&(z<-.018||Math.abs(x)>.065&&z<.055&&y>1.695||y>1.755+.009*Math.cos(x*38)&&z<.10);let col=hair?[91+25*bell(Math.abs(x),.063,.018),85+25*bell(Math.abs(x),.063,.018),76+25*bell(Math.abs(x),.063,.018)]:faceColor(mid,k);let A=V.map(v=>{let q=head(v);if(hair){q[0]*=1.035;q[2]+=(q[2]>.01?.003:-.004);q[1]+=.006}return q});tri(...A,hair?'hair':'skin',col);}
 // Thin rectangular wire frames follow face, with no opaque lens surface.
 const eyeY=head([0,1.687,0])[1],eyeZ=.119;
 for(let s of [-1,1]){let x=s*.031;for(let y of [eyeY-.014,eyeY+.014])box(x,y,eyeZ,.052,.004,.004,'frame');for(let xx of [x-.026,x+.026])box(xx,eyeY,eyeZ,.004,.028,.004,'frame');tube([[s*.057,eyeY+.009,eyeZ,.0026,.0026],[s*.078,eyeY+.009,.051,.0026,.0026],[s*.080,eyeY,.004,.0026,.0026]],'frame',6)}
 box(0,eyeY+.004,eyeZ,.013,.004,.004,'frame');
 return {triangles:out, height:Math.max(...out.flatMap(t=>t.p.map(v=>v[1]))),source:'MAINT_MH_DATA CC0, new coat and accessories'};
})();
