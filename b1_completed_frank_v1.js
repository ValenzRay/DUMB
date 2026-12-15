/* D.U.M.B. V6.3C — constant unarmed HUD resting position; mirror action atlas pending. */
window.V61_READY=(async()=>{
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const angles=[0,45,90,180,270,315];
const bank=window.V62_ATLAS,hudSource=window.V61_HUD;
if(!bank||!hudSource)throw Error("Missing review assets");
const temp=document.createElement('canvas'),tg=temp.getContext('2d',{willReadFrequently:true});
function rgba(url){return new Promise((res,rej)=>{let img=new Image();img.onload=()=>{temp.width=img.width;temp.height=img.height;tg.drawImage(img,0,0);res(tg.getImageData(0,0,img.width,img.height));};img.onerror=()=>rej(Error('Review image decode failed'));img.src=url;});}
// V6.1C: retain dark garment pixels, rather than treating every low-contrast
// sample as transparent. Key only background-connected pixels and large
// enclosed negative spaces; repair small internal holes before downsampling.
function cut(img,alreadyAlpha=false,step=1){
 const w=img.width,h=img.height,p=img.data,n=w*h,sw=Math.ceil(w/step),sh=Math.ceil(h/step);
 const candidate=new Uint8Array(n),seen=new Uint8Array(n),mask=new Uint8Array(n),queue=new Int32Array(n);
 if(!alreadyAlpha){
  for(let y=0;y<h;y++){
   const row=y*w*4,right=row+(w-1)*4;
   const bg=[(p[row]+p[right])/2,(p[row+1]+p[right+1])/2,(p[row+2]+p[right+2])/2];
   for(let x=0;x<w;x++){
    const i=row+x*4;
    const d=Math.max(Math.abs(p[i]-bg[0]),Math.abs(p[i+1]-bg[1]),Math.abs(p[i+2]-bg[2]));
    const chroma=Math.abs((p[i+1]-p[i])-(bg[1]-bg[0]));
    candidate[y*w+x]=(p[i+3]===0||(d<=4&&chroma<=2.5))?1:0;
   }
  }
  function component(seed){
   let head=0,tail=1,border=false;queue[0]=seed;seen[seed]=1;
   function add(i){if(candidate[i]&&!seen[i]){seen[i]=1;queue[tail++]=i;}}
   while(head<tail){
    const i=queue[head++],x=i%w,y=(i/w)|0;
    if(!x||x===w-1||!y||y===h-1)border=true;
    if(x)add(i-1);if(x<w-1)add(i+1);if(y)add(i-w);if(y<h-1)add(i+w);
   }
   return {tail,border};
  }
  for(let i=0;i<n;i++)if(candidate[i]&&!seen[i]){
   const c=component(i);
   if(c.border||(step===1&&c.tail>90))for(let j=0;j<c.tail;j++)mask[queue[j]]=1;
  }
  // The HUD consists of two separate sleeves. Restore any pixels lost inside
  // each sleeve's row span, without bridging the gap between the two arms.
  if(step>1)for(let y=0;y<h;y++)for(let side=0;side<2;side++){
   const begin=side?Math.floor(w/2):0,end=side?w:Math.floor(w/2);let lo=end,hi=-1;
   for(let x=begin;x<end;x++)if(!mask[y*w+x]&&!candidate[y*w+x]){lo=Math.min(lo,x);hi=Math.max(hi,x);}
   if(hi>=lo&&hi-lo< w*.30)for(let x=lo;x<=hi;x++)mask[y*w+x]=0;
  }
 }
 const a=new Uint8ClampedArray(sw*sh*4);let minx=sw,miny=sh,maxx=-1,maxy=-1;
 for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
  const j=Math.min(h-1,y*step)*w+Math.min(w-1,x*step),i=j*4,k=(y*sw+x)*4;
  if(alreadyAlpha?p[i+3]>0:!mask[j]&&p[i+3]>0){
   a[k]=p[i];a[k+1]=p[i+1];a[k+2]=p[i+2];a[k+3]=255;
   minx=Math.min(minx,x);miny=Math.min(miny,y);maxx=Math.max(maxx,x);maxy=Math.max(maxy,y);
  }
 }
 if(maxx<0)throw Error('Empty keyed character frame');
 return {w:sw,h:sh,p:a,minx,miny,maxx,maxy};
}
// Direct geometry alpha. Store occupied pixels with original fixed-origin offsets;
// bounding boxes are a storage optimization only, never used to resize the model.
const frank={},frankAngles=[0,45,90,135,180,225,270,315],tile=256,ppm=128,feet=246;
async function decodeAtlas(clip){
 const im=new Image();await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=()=>reject(Error("Geometry atlas decode failed"));im.src=clip.uri;});
 if(im.width!==tile*frankAngles.length||im.height!==tile*clip.count)throw Error("Unexpected geometry atlas dimensions");
 const c=document.createElement("canvas");c.width=tile;c.height=tile;const ctx=c.getContext("2d",{willReadFrequently:true});
 const views=frankAngles.map(()=>[]);
 for(let j=0;j<frankAngles.length;j++)for(let k=0;k<clip.count;k++){
  ctx.clearRect(0,0,tile,tile);ctx.drawImage(im,j*tile,k*tile,tile,tile,0,0,tile,tile);
  const image=ctx.getImageData(0,0,tile,tile),p=image.data;let x0=tile,y0=tile,x1=-1,y1=-1;
  for(let y=0;y<tile;y++)for(let x=0;x<tile;x++)if(p[(y*tile+x)*4+3]){
   x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
  }
  if(x0<=0||y0<=0||x1>=tile-1||y1>=tile-1||x1<x0||y1<y0)throw Error("Geometry frame clipped or empty");
  const w=x1-x0+1,h=y1-y0+1,bytes=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)bytes.set(p.subarray(((y+y0)*tile+x0)*4,((y+y0)*tile+x0+w)*4),y*w*4);
  views[j].push({w,h,p:bytes,minx:0,miny:0,maxx:w-1,maxy:h-1,ox:x0,oy:y0});
 }
 return {duration:clip.duration,views};
}
for(const [name,clip] of Object.entries(bank))frank[name]=await decodeAtlas(clip);
const scientist=[];
 function gifFrames(url){
 const b=Uint8Array.from(atob(url.split(',')[1]),x=>x.charCodeAt(0));let q=6;
 const u16=()=>{const n=b[q]|b[q+1]<<8;q+=2;return n;};
 const w=u16(),h=u16(),flags=b[q++],background=b[q++];q++;
 const palette=n=>{let a=b.slice(q,q+3*n);q+=3*n;return a;};
 const global=flags&128?palette(2<<(flags&7)):null;
 function blocks(){const a=[];let n;while((n=b[q++])&&q<=b.length){for(let i=0;i<n;i++)a.push(b[q++]);}return Uint8Array.from(a);}
 function lzw(src,min,n){let bit=0,size=min+1,clear=1<<min,stop=clear+1,dict=[],next=0,prev=null;const out=new Uint8Array(n);let pos=0;
 function reset(){dict=Array.from({length:clear},(_,i)=>[i]);dict[clear]=dict[stop]=null;next=stop+1;size=min+1;prev=null;}
 reset();
 while(bit+size<=src.length*8&&pos<n){let v=0;for(let i=0;i<size;i++,bit++)v|=((src[bit>>3]>>(bit&7))&1)<<i;
 if(v===clear){reset();continue;}if(v===stop)break;
 const e=dict[v]||(v===next&&prev?prev.concat(prev[0]):null);if(!e)break;
 for(const j of e){if(pos<n)out[pos++]=j;}
 if(prev&&next<4096){dict[next++]=prev.concat(e[0]);if(next===(1<<size)&&size<12)size++;}
 prev=e;
 }return out;}
 let surface=new Uint8ClampedArray(w*h*4),delay=50,trans=-1,disp=0;const frames=[];let total=0;
 if(global)for(let i=0;i<w*h;i++){surface.set([global[background*3],global[background*3+1],global[background*3+2],255],i*4);}
 while(q<b.length){const tag=b[q++];if(tag===0x3b)break;if(tag===0x21){const kind=b[q++];if(kind===0xf9){const len=b[q++],f=b[q++];disp=(f>>2)&7;delay=Math.max(20,u16()*10);const t=b[q++];trans=f&1?t:-1;q++;}else blocks();continue;}
 if(tag!==0x2c)throw Error("Unexpected GIF block");
 const x=u16(),y=u16(),fw=u16(),fh=u16(),f=b[q++],pal=f&128?palette(2<<(f&7)):global,min=b[q++],indices=lzw(blocks(),min,fw*fh);
 const saved=disp===3?surface.slice():null,rows=[];
 if(f&64){for(const [a,d] of [[0,8],[4,8],[2,4],[1,2]])for(let i=a;i<fh;i+=d)rows.push(i);}else for(let i=0;i<fh;i++)rows.push(i);
 for(let j=0;j<fh;j++)for(let i=0;i<fw;i++){const k=indices[j*fw+i],dst=((y+rows[j])*w+x+i)*4;if(k===trans||dst>=surface.length)continue;surface.set([pal[k*3],pal[k*3+1],pal[k*3+2],255],dst);}
 const tex=cut({width:w,height:h,data:surface},false,2);frames.push({tex,end:total+=delay});
 if(disp===2){for(let j=0;j<fh;j++)for(let i=0;i<fw;i++){const k=((y+j)*w+x+i)*4;surface.set(global?[global[background*3],global[background*3+1],global[background*3+2],255]:[0,0,0,0],k);}}else if(saved)surface=saved;
 trans=-1;disp=0;delay=50;
 }
 if(!frames.length)throw Error('No HUD frames');
 return {frames,total};
}
const hudClips=hudSource.map(gifFrames);
const hudLayer=document.getElementById('handLayer'),hudCanvas=document.createElement('canvas');
hudCanvas.width=hudClips[0].frames[0].tex.w;hudCanvas.height=hudClips[0].frames[0].tex.h;
hudCanvas.style.cssText='position:absolute;left:50%;bottom:0;transform:translateX(-50%);width:min(82%,100dvh);height:auto;image-rendering:pixelated;pointer-events:none;';
hudLayer.append(hudCanvas);const hg=hudCanvas.getContext('2d');
const lobby=[];
for(const a of lobby)if(!clear(a.x,a.y))throw Error('Lobby actor location blocked');
const originalClear=clear;clear=function(x,y){return originalClear(x,y)&&lobby.every(a=>Math.hypot(x-a.x,y-a.y)>.30)};
let phase=0,kind='Idle',hudIndex=0,prev=performance.now();
function updateState(now){const dt=Math.min(.1,(now-prev)/1000);prev=now;
 const moving=handMotion.walking,mag=Math.hypot(move.x,move.y);
 const next=moving?(mag>.78||keys.KeyW||keys.ArrowUp?'Jog':'Formal walk'):'Idle';
 if(next!==kind){kind=next;phase=0;}phase=(phase+dt/frank[kind].duration)%1;hudIndex=kind==='Idle'?0:kind==='Formal walk'?1:2;
}
function getTex(actor,reflect){let vx=player.x,vy=reflect?2*MIRROR_Y-player.y:player.y;
 let rel=(Math.atan2(vy-actor.y,vx-actor.x)-actor.angle)*180/Math.PI;
 rel=(rel%360+360)%360;
 const dirs=actor.type==='scientist'?angles:frankAngles;
 let j=dirs.reduce((best,a,i)=>Math.abs(((rel-a+540)%360)-180)<Math.abs(((rel-dirs[best]+540)%360)-180)?i:best,0);
 if(actor.type==='scientist')return scientist[j];
 const clip=frank[reflect?kind:'Idle'],v=clip.views[j];return v[Math.min(v.length-1,Math.floor((reflect?phase:((performance.now()/1000/clip.duration)%1))*v.length))];
}
function drawActor(actor,c,reflect=false){
 const wy=reflect?2*MIRROR_Y-actor.y:actor.y,dx=actor.x-player.x,dy=wy-player.y,bot=projectPoint(c,dx,dy,-EYE_Z),top=projectPoint(c,dx,dy,actor.height/M-EYE_Z);
 if(bot.d<.05||top.d<.05)return;
 const h=bot.y-top.y;if(h<1)return;
 const t=getTex(actor,reflect),bw=t.maxx-t.minx+1,bh=t.maxy-t.miny+1,xc=(bot.x+top.x)/2;
 const geometry=actor.type==='frank',scale=h/(actor.height*ppm);
 const ww=geometry?bw*scale:h*bw/bh,hh=geometry?bh*scale:h;
 // All Frank poses use the same 128px/m scale and ground origin (128,246).
 // Reflect the crop offset as well as its pixels so the world anchor stays fixed.
 const ox=geometry?(reflect?tile-t.ox-bw:t.ox):0;
 const x0=geometry?xc+(ox-tile/2)*scale:xc-ww/2;
 const y0=geometry?bot.y+(t.oy-feet)*scale:top.y;
 const L=sampleLight(actor.x,actor.y,.52),distance=Math.hypot(dx,dy),shade=Math.max(.72,1/(1+distance*.035));
 const zbuf=reflect?reflectedDepth:depth;
 for(let yy=Math.max(0,Math.floor(y0));yy<Math.min(H,Math.ceil(y0+hh));yy++){
 const sy=clamp(t.miny+Math.floor((yy-y0)/hh*bh),t.miny,t.maxy);
 for(let xx=Math.max(0,Math.floor(x0));xx<Math.min(W,Math.ceil(x0+ww));xx++){
 let col=clamp(Math.floor((xx-x0)/ww*bw),0,bw-1);if(reflect)col=bw-1-col;const sx=t.minx+col,src=(sy*t.w+sx)*4,i=yy*W+xx;
 if(!t.p[src+3])continue;
 const d=top.d+(bot.d-top.d)*clamp((yy-top.y)/h,0,1);
 if(d>=zbuf[i]||(reflect&&(!mirrorMask[i]||d<=depth[i]+.00001)))continue;
 for(let k=0;k<3;k++)pixels[i*4+k]=t.p[src+k]*clamp(L[k]*shade*1.18,.45,1.06);pixels[i*4+3]=255;zbuf[i]=d;
 }}
}
const originalFurniture=renderFurniture;renderFurniture=function(c,reflection=null){originalFurniture(c,reflection);if(!reflection&&currentLevel===1)for(const a of lobby)drawActor(a,c);};
const originalDraw=FrankB1.draw;FrankB1.draw=function(opts){if(opts.reflection&&currentLevel===1&&playerStatus.weapon==='UNARMED'){drawActor({x:player.x,y:player.y,angle:player.angle,height:1.8085,type:'frank'},cameraBasis(player.angle,player.pitch),true);return 1;}return originalDraw.call(this,opts);};
// One continuous unarmed HUD renderer, including action states.
// Existing game events still control all gameplay and sound; this is visual only.
const v61bStyle=document.createElement('style');
v61bStyle.textContent='#handLayer.v61b-newhands #leftHand,#handLayer.v61b-newhands #rightHand,#handLayer.v61b-newhands #punchSleeve{visibility:hidden!important}';
document.head.append(v61bStyle);
// Actual Frank V5.3 right arm geometry, UV textures and alpha, rest pose render.
const v63Hand=new Image();v63Hand.src='data:image/webp;base64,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';await v63Hand.decode();
const art=document.createElement('canvas');art.width=hudCanvas.width;art.height=hudCanvas.height;
const ag=art.getContext('2d');let lastTex=null,reachStart=-Infinity,wasReaching=false;
function drawHud(tex,lower,action,side,amount,openRight=false){
 const w=hudCanvas.width,h=hudCanvas.height,mid=Math.floor(w/2);
 if(tex!==lastTex){ag.clearRect(0,0,w,h);ag.putImageData(new ImageData(tex.p,tex.w,tex.h),0,0);lastTex=tex;}
 hg.clearRect(0,0,w,h);hg.imageSmoothingEnabled=false;
 for(let i=0;i<2;i++){
  if(i===1&&openRight){
   const reach=clamp((performance.now()-reachStart)/110,0,1),smooth=reach*reach*(3-2*reach);
   const dh=h*(.54+.10*smooth),dw=dh*v63Hand.width/v63Hand.height;
   hg.drawImage(v63Hand,w*.68-dw*.5,h-dh+dh*.08,dw,dh);
   continue;
  }
  const active=action&&i===side,dir=i===0?1:-1;
  // A bottom-anchored affine motion keeps the white cuff and sleeve connected.
  const extension=active?amount:0;
  const sy=1+.19*extension,shx=-dir*.23*extension;
  const dy=lower-(active?lower*.8*extension:0);
  const x=i===0?0:mid,width=i===0?mid:w-mid;
  hg.save();hg.setTransform(1,0,shx,sy,-shx*h,h*(1-sy)+dy);
  hg.drawImage(art,x,0,width,h,x,0,width,h);hg.restore();
 }
}
function hudTick(now){requestAnimationFrame(hudTick);if(!baselineStarted)return;
 updateState(now);
 const unarmed=playerStatus.weapon==='UNARMED';
 const visible=unarmed&&!reveal&&!inspecting&&playerStatus.health>0;
 hudLayer.classList.toggle('v61b-newhands',unarmed);
 hudCanvas.style.display=visible?'block':'none';
 const reaching=!!pendingUse;
 const openRight=visible&&reaching&&!punchEvent;
 
 if(reaching&&!wasReaching)reachStart=now;
 wasReaching=reaching;
 if(!visible){reachStart=-Infinity;return;}
 let action=null,side=1,amount=0;
 if(punchEvent){
  const p=FrankPunch.pose(now-punchEvent.now);
  if(p.active){action='punch';side=punchEvent.side==='right'?1:0;amount=clamp(p.x/.18,-.15,1);}
 }else if(openRight){
  action='interact';amount=0;
 }
 const index=action?0:hudIndex,clip=hudClips[index],j=Math.max(0,clip.frames.findIndex(f=>f.end>phase*clip.total));
 const tex=clip.frames[j].tex;
 // Keep the approved idle depth for idle, walk and jog; retain original animated frames.
 const lower=hudCanvas.height*.16;
 drawHud(tex,lower,action,side,amount,openRight);
 if(mirrorPixels||lobby.some(a=>Math.hypot(a.x-player.x,a.y-player.y)<4))frameKey='';
}
requestAnimationFrame(hudTick);
// No character inspection label in the completed B1 playtest.
return {frankFrames:Object.values(frank).reduce((n,x)=>n+x.views.reduce((a,v)=>a+v.length,0),0),scientistViews:scientist.length,hudFrames:hudClips.map(c=>c.frames.length)};
})();