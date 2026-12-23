/* B2 initial scientist briefing — real skinned mesh, original V2 MP3.
   The level owns movement, doors, projection and the observation-window geometry. */
(function(){
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),mix=(a,b,t)=>a+(b-a)*t,smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const lines=[
 [0.300,3.445,'Scientist'],[4.296,8.336,'Frank'],[8.556,17.318,'Scientist'],[18.075,19.645,'Frank'],
 [19.865,26.538,'Scientist'],[27.326,28.366,'Frank'],[28.586,36.219,'Scientist'],[36.982,39.372,'Frank']
];
const dec=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const I=[1,0,0,0,1,0,0,0,1];
function mm(a,b){const c=new Array(9);for(let i=0;i<3;i++)for(let j=0;j<3;j++)c[3*i+j]=a[3*i]*b[j]+a[3*i+1]*b[j+3]+a[3*i+2]*b[j+6];return c;}
function mv(a,v){return [a[0]*v[0]+a[1]*v[1]+a[2]*v[2],a[3]*v[0]+a[4]*v[1]+a[5]*v[2],a[6]*v[0]+a[7]*v[1]+a[8]*v[2]];}
function rot(x,y,z){const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);return mm(mm([e,-f,0,f,e,0,0,0,1],[c,0,d,0,1,0,-d,0,c]),[1,0,0,0,a,-b,0,b,a]);}
function prepare(d){
 const r=d.rig;if(r.schema!=='DUMB-SCI-RIG-1'||r.joints!==82||d.meshes.length!==6)throw Error('Unexpected scientist rig');
 const meshes=d.meshes.map((m,i)=>{
  let p=r.meshes[i],j=dec(p.j),w=dec(p.w);if(m.p.length!==p.count*3||j.length!==p.count*4||w.length!==j.length||m.n2.length!==m.p.length)throw Error('Rig mismatch '+i);
  let size=Math.max(1,m.w,m.h),rgba=new Uint8ClampedArray(size*size*4),rgb=m.w?dec(m.tex):null;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){let k=(y*size+x)*4,h=(Math.floor(y*m.h/size)*m.w+Math.floor(x*m.w/size))*3;for(let c=0;c<3;c++)rgba[k+c]=rgb?rgb[h+c]:m.color[c];rgba[k+3]=255;}
  return {p:m.p,n:m.n2,uv:m.uv,f:m.f,j,w,tex:{id:'scientist_body_'+i,width:size,height:size,rgba}};
 });
 return {r,meshes,triangles:meshes.reduce((n,m)=>n+m.f.length/3,0)};
}
function pose(model,s,clock,audioTime){
 const r=model.r,angles=Array.from({length:r.joints},()=>[0,0,0]),set=(i,x=0,y=0,z=0)=>angles[i]=[x,y,z];
 let work=s.state==='working'?1:s.state==='noticing'?1-smooth(s.age/.55):0;
 let walking=s.state==='approaching'?Math.min(1,s.age/.18):0;
 let phase=s.walked/0.94*Math.PI*2;
 let speaking=s.talk||s.state==='speaking'&&lines.some(l=>l[2]==='Scientist'&&audioTime>=l[0]&&audioTime<l[1]);
 let gesture=speaking?.10*(.5+.5*Math.sin(audioTime*1.65)) :0;
 let press=s.state==='intercom'?smooth(s.age/.22):s.state==='speaking'&&audioTime<.65?1-smooth(audioTime/.65):0;
 let wave=s.state==='wave'?Math.min(smooth(s.age/.24),smooth((1.8-s.age)/.30)):0;
 set(15,.075*work);set(17,.075*work);set(19,.12*work);set(20,.14*work,0,0);
 set(24,.16*work+.14*Math.sin(phase)*walking,0,-.62);
 set(52,.16*work-.14*Math.sin(phase)*walking,0,.62);
 set(25,-.30-.34*work);set(53,-.30-.34*work-.54*press-gesture);
 // Raise one arm with elbow bent, then wave at the wrist; preserve steady head.
 if(wave>0){set(52,mix(0,-.12,wave),0,mix(.62,-1.05,wave));set(53,mix(-.30,-.22,wave),0,-.95*wave);set(54,0,.12*wave,Math.sin(s.age*14)*.22*wave);}
 set(5,-.32*Math.sin(phase)*walking);set(10,.32*Math.sin(phase)*walking);
 let l=.34*Math.max(0,-Math.sin(phase))*walking,rr=.34*Math.max(0,Math.sin(phase))*walking;
 set(6,l);set(11,rr);set(7,.32*Math.sin(phase)*walking-l);set(12,-.32*Math.sin(phase)*walking-rr);
 if(s.walked!==undefined&&s.talk!==undefined){
  const nod=s.talk?Math.sin(clock*5)*.06:Math.sin(clock*1.9)*.027
  angles[19][0]+=nod;angles[20][1]=.075*Math.sin(clock*1.72)
  angles[17][2]+=.018*Math.cos(clock*2)
  if(s.talk){angles[53][0]-=.31+.24*Math.sin(clock*2.4);angles[25][0]-=.23+.18*Math.cos(clock*2)}
  if(press)angles[52][0]-=.89*press
 }
 const R=[],C=[];
 for(let i=0;i<r.joints;i++){let p=r.parents[i],c=r.centers[i],d=rot(...angles[i]);if(p<0){R[i]=d;C[i]=c.slice();}else{R[i]=mm(R[p],d);let v=mv(R[p],c.map((x,k)=>x-r.centers[p][k]));C[i]=v.map((x,k)=>x+C[p][k]);}}
 let floor=Infinity;
 const out=model.meshes.map(m=>{let p=new Float32Array(m.p.length),n=new Float32Array(m.n.length);for(let i=0;i<m.p.length/3;i++){let k=i*3,v=m.p.slice(k,k+3),normal=m.n.slice(k,k+3),sum=0;for(let h=0;h<4;h++){let j=m.j[4*i+h],w=m.w[4*i+h];if(!w)continue;if(!R[j])throw Error('Invalid joint '+j);let u=mv(R[j],v.map((x,a)=>x-r.centers[j][a])),q=mv(R[j],normal);for(let a=0;a<3;a++){p[k+a]+=(u[a]+C[j][a])*w;n[k+a]+=q[a]*w;}sum+=w;}if(sum){for(let a=0;a<3;a++){p[k+a]/=sum;n[k+a]/=sum;}}else{p.set(v,k);n.set(normal,k);}floor=Math.min(floor,p[k+1]);}return {p,n,uv:m.uv,f:m.f,tex:m.tex};});
 for(let m of out)for(let i=1;i<m.p.length;i+=3)m.p[i]-=floor;
 return out;
}
window.B2InitialScientist={
 lines,prepare,pose,
 async load(){let r=await fetch('b2_scientist_briefing_rig_v1.json',{cache:'no-cache'});if(!r.ok)throw Error('Scientist rig HTTP '+r.status);return prepare(await r.json());}
};
})();