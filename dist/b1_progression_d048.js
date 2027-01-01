// D04.8 deterministic camera route and encounter coordination.
const B1Progression=(()=>{
 function create(){const completed=new Set();let route=null,resolved=false,kit=false;return {complete(id){if(['maintenance','research','security'].includes(id))completed.add(id);return completed.size;},claim(r){if(route||!['npc','code'].includes(r)||r==='npc'&&completed.size!==3)return false;route=r;return true;},resolve(){if(!route)return false;resolved=true;return true;},recover(){if(!resolved||kit)return false;kit=true;return true;},get count(){return completed.size},get route(){return route},get resolved(){return resolved},get kit(){return kit}}}
 function path(start,goal,clear,step=.125){
  const N=21/step,idx=(x,y)=>y*N+x,point=(x,y)=>[x*step,y*step],key=(p)=>[Math.round(p[0]/step),Math.round(p[1]/step)],dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function segment(a,b){let n=Math.max(1,Math.ceil(dist(a,b)/.04));for(let i=0;i<=n;i++){let t=i/n;if(!clear(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t))return false;}return true;}
  if(segment(start,goal))return [start,goal];
  const [sx,sy]=key(start),[gx,gy]=key(goal),open=[],cost=new Map(),prev=new Map(),closed=new Set();
  for(let y=sy-2;y<=sy+2;y++)for(let x=sx-2;x<=sx+2;x++){let p=point(x,y);if(segment(start,p)){let k=idx(x,y),g=dist(start,p);cost.set(k,g);prev.set(k,null);open.push({x,y,k,g,f:g+dist(p,goal)});}}
  let best=null;
  while(open.length){let bi=0;for(let i=1;i<open.length;i++)if(open[i].f<open[bi].f)bi=i;const c=open.splice(bi,1)[0];if(closed.has(c.k))continue;closed.add(c.k);let p=point(c.x,c.y);if(Math.abs(c.x-gx)<=2&&Math.abs(c.y-gy)<=2&&segment(p,goal)){best=c.k;break;}
   for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){let x=c.x+dx,y=c.y+dy;if(x<1||y<1||x>=N-1||y>=N-1)continue;let k=idx(x,y),q=point(x,y),g=c.g+dist(p,q);if(closed.has(k)||g>=(cost.get(k)??Infinity)||!segment(p,q))continue;cost.set(k,g);prev.set(k,c.k);open.push({x,y,k,g,f:g+dist(q,goal)});}
  }
  if(best===null)return null;let raw=[goal];for(let k=best;k!==null;k=prev.get(k)){raw.push(point(k%N,Math.floor(k/N)));}raw.push(start);raw.reverse();
  let out=[start];for(let i=0;i<raw.length-1;){let j=raw.length-1;while(j>i+1&&!segment(raw[i],raw[j]))j--;out.push(raw[j]);i=j;}return out;
 }
 return {create,path};
})();
