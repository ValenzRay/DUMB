/* Rookie-only visible-surface environmental cues. No glint or pulsing paper. */
const RookieCue=(()=>{
const style={document:{color:[255,220,148],range:4.5,edge:.88,outer:.43,far:.15,focus:.98},terminal:{color:[151,255,142],range:6,edge:.82,outer:.40,far:.16,focus:.96},control:{color:[235,210,153],range:0,edge:.68,outer:.29,far:.08,focus:.82}};
function create(w,h){const ids=new Uint16Array(w*h),z=new Float32Array(w*h),out=new Uint8ClampedArray(w*h*4),objects=[null];let map=new Map(),seen=new Uint8Array(1);
function begin(){ids.fill(0);z.fill(Infinity);objects.length=1;map.clear();}
function register(key,type,dist,meta){if(map.has(key))return map.get(key);let n=objects.length;objects.push({key,type,dist,meta});map.set(key,n);return n;}
function mark(i,id,d){ids[i]=id;z[i]=d;}
function draw(depth,focus=0,unit=1){out.fill(0);seen=new Uint8Array(objects.length);const valid=(i)=>{let id=ids[i],o=objects[id];return o&&z[i]<=depth[i]+.025/unit&&(id===focus||o.dist<=style[o.type].range)?id:0;};
for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){let i=y*w+x,id=valid(i);if(!id)continue;let o=objects[id],st=style[o.type],active=id===focus;seen[id]=1;let edge=valid(i-1)!==id||valid(i+1)!==id||valid(i-w)!==id||valid(i+w)!==id;if(!edge)continue;
for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){let xx=x+dx,yy=y+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;let j=yy*w+xx,d=Math.hypot(dx,dy);if(d>2.25)continue;let other=valid(j);if(d>0&&(other||depth[j]<z[i]-.12/unit))continue;let a=d===0?(active?st.focus:st.edge):d<=1.45?st.outer*(active?1.18:1):st.far;let p=j*4+3,alpha=Math.round(255*Math.min(1,a));if(alpha>out[p]){out[p-3]=st.color[0];out[p-2]=st.color[1];out[p-1]=st.color[2];out[p]=alpha;}}
}return {out,seen};}
return {begin,register,mark,draw,objects,ids,z,id:key=>map.get(key)||0};}
return {create,style};})();
