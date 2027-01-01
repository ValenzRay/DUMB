// B2 medical wing. Coordinates are metres. Compile the actual B2 furniture and
// open door leaves into a walk graph once. Separate components enforce containment.
const N=4, step=1.4/N, cols=38*N, rows=43*N, size=cols*rows
const cell=(x,z)=>Math.floor(x/step)+cols*Math.floor(z/step)
const X=i=>(i%cols+.5)*step, Z=i=>((i/cols|0)+.5)*step
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export function navigation(){
 const blocks=new Uint8Array(size), high=new Uint8Array(size),group=new Uint8Array(size),edge=new Uint8Array(size)
 function box(out,x,z,w,d,pad){
  for(let j=Math.max(0,Math.ceil((z-d*.5-pad)/step-.5));j<=Math.min(rows-1,Math.floor((z+d*.5+pad)/step-.5));j++)
   for(let i=Math.max(0,Math.ceil((x-w*.5-pad)/step-.5));i<=Math.min(cols-1,Math.floor((x+w*.5+pad)/step-.5));i++)out[j*cols+i]=1
 }
 for(const p of furnishingColliders)box(blocks,p.x,p.z,p.w,p.d,.36)
 for(const o of securityInstances)if(o.solid){
  const c=Math.round(Math.cos(o.turn*Math.PI/2)),s=Math.round(Math.sin(o.turn*Math.PI/2))
  for(const p of o.model.parts)if(o.y+p.y+p.h/2>1.22&&o.y+p.y-p.h/2<1.75)
   box(high,o.x+c*p.x+s*p.z,o.z-s*p.x+c*p.z,c?p.w:p.d,c?p.d:p.w,.07)
 }
 const doors=levelDoors.slice(0,thresholdGroups.length).map((d,i)=>({d,adj:thresholdGroups[i].adj})).filter(o=>o.d.z<42*CELL)
 const openable=doors.filter(o=>!o.adj.some(v=>v===ward||v===refuge||v===storage)).map(o=>o.d)
 for(const {d} of doors)for(const {A,B} of leaves(d,1)){
  const world=([u,v])=>[d.x-u*d.dz+v*d.dx,d.z+u*d.dx+v*d.dz]
  const [a,b]=world(A),[c,e]=world(B)
  box(blocks,(a+c)/2,(b+e)/2,Math.abs(c-a),Math.abs(e-b),.28)
 }
 const region=(x,z)=>{
  const u=x/CELL,v=z/CELL,id=get(u,v)
  if(!id||v>=42||id===refuge)return 0
  if(id===ward)return 2
  if(id===storage)return 3
  if(id===door&&(u>=19&&u<20&&v<11||u>=34&&v<14||u>=29&&u<31&&v>=21&&v<22||u>=14&&u<17&&v>=30&&v<37))return 0
  return 1
 }
 const valid=(x,z,g)=>{
  if(!g||region(x,z)!==g||blocks[cell(x,z)])return false
  const id=get(x/CELL,z/CELL),r=.26
  for(const dx of [-r,r])for(const dz of [-r,r]){
   const a=get((x+dx)/CELL,z/CELL),b=get(x/CELL,(z+dz)/CELL),c=get((x+dx)/CELL,(z+dz)/CELL)
   if(!openEdge(id,a)||!openEdge(id,b)||!openEdge(a,c)||!openEdge(b,c)||region(x+dx,z+dz)!==g)return false
  }
  return true
 }
 const dirs=[1,-1,cols,-cols,1+cols,1-cols,-1+cols,-1-cols]
 for(let i=0;i<size;i++){const g=region(X(i),Z(i));if(valid(X(i),Z(i),g))group[i]=g}
 for(let i=0;i<size;i++)if(group[i])for(let j=0;j<8;j++){
  const k=i+dirs[j],g=group[i]
  if(group[k]===g&&(j<4||group[i+dirs[(j-4)>>1]]===g&&group[i+dirs[2+(j&1)]]===g))edge[i]|=1<<j
 }
 const q=new Int32Array(size),prev=new Int32Array(size),used=new Uint8Array(size)
 function flood(start,end){
  let n=1;q[0]=start;prev.fill(-1);prev[start]=start
  for(let h=0;h<n;h++){
   const a=q[h],links=edge[a]
   if(a===end)break
   for(let k=0;k<8;k++)if(links&(1<<k)){
    const b=a+dirs[k];if(prev[b]<0){prev[b]=a;q[n++]=b}
   }
  }
  return n
 }
 const pools=[[],[],[],[]]
 for(let i=0;i<size;i++)if(group[i]&&!used[i]){
  const n=flood(i,-1);for(let k=0;k<n;k++)used[q[k]]=1
  if(n>pools[group[i]].length)pools[group[i]]=Array.from(q.subarray(0,n))
 }
 const point=i=>({x:X(i),z:Z(i),i})
 const nearest=(x,z,g)=>{
  let best=-1,d=Infinity
  for(const i of pools[g]){
   const a=(x-X(i))**2+(z-Z(i))**2
   if(a<d){best=i;d=a;if(d<.018)break}
  }
  if(best<0)throw Error('Empty navigation zone '+g)
  return point(best)
 }
 function route(a,b){
  const start=nearest(a.x,a.z,a.g).i,end=b.i??nearest(b.x,b.z,a.g).i
  flood(start,end);if(prev[end]<0)return []
  const path=[]
  for(let k=end;k!==start;k=prev[k])path.push(point(k))
  if(dist(a,point(start))>.25)path.push(point(start))
  return path.reverse()
 }
 // Cross an exact leaf segment, including while it swings. Reject wall corners.
 function clear(a,b,tall=true){
  const dx=b.x-a.x,dz=b.z-a.z,n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.14))
  let x=a.x,z=a.z,id=get(x/CELL,z/CELL)
  for(let k=1;k<=n;k++){
   const u=a.x+dx*k/n,v=a.z+dz*k/n,next=get(u/CELL,v/CELL)
   if(!openEdge(id,next)||!openEdge(id,get(u/CELL,z/CELL))||!openEdge(id,get(x/CELL,v/CELL))||tall&&high[cell(u,v)])return false
   x=u;z=v;id=next
  }
  for(const {d} of doors){
   const h=d.width*.5+.06
   if(d.x<Math.min(a.x,b.x)-h||d.x>Math.max(a.x,b.x)+h||d.z<Math.min(a.z,b.z)-h||d.z>Math.max(a.z,b.z)+h)continue
   const u=-(a.x-d.x)*d.dz+(a.z-d.z)*d.dx,v=(a.x-d.x)*d.dx+(a.z-d.z)*d.dz
   const du=-dx*d.dz+dz*d.dx,dv=dx*d.dx+dz*d.dz
   for(const {A,B} of leaves(d)){
    const p=B[0]-A[0],r=B[1]-A[1],det=du*r-dv*p
    if(Math.abs(det)<1e-8)continue
    const t=((A[0]-u)*r-(A[1]-v)*p)/det,w=((A[0]-u)*dv-(A[1]-v)*du)/det
    if(t>=0&&t<=1&&w>=-.035&&w<=1.035)return false
   }
  }
  return true
 }
 function threshold(a,b){
  if(a.g!==1)return false
  for(const d of openable){
   if(Math.abs(a.x-d.x)>1.9||Math.abs(a.z-d.z)>1.9)continue
   const v=(a.x-d.x)*d.dx+(a.z-d.z)*d.dz,u=-(a.x-d.x)*d.dz+(a.z-d.z)*d.dx
   if(Math.abs(u)>d.width/2||Math.abs(v)>1.53||Math.abs(v)>.15&&v*((b.x-a.x)*d.dx+(b.z-a.z)*d.dz)>=0)continue
   if(!d.target&&!d.locked&&!window.B2BriefingRuntime.denyDoor(d))d.target=1
   if(d.amount<.87&&Math.abs(v)<(v<0?d.width*.5+.18:.41))return true
  }
  return false
 }
 return {pools,point,route,valid,nearest,clear,region,threshold,openable}
}
