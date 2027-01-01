
// V5 isolated fork of frank_hud_v82_checkpoint_bridge.js. Existing checkpoint,
// guard meshes and pickup remain independent of the medical wing population.
(function(){
let field=null
const blockedInput=()=>field&&(field.clive.busy||field.piper.busy||field.sarah.busy||field.state.observer||field.state.paused||!field.state.started)
const guard={x:11.25,z:64.75,yaw:1.1},guard2={x:17.42,z:67.65,yaw:Math.PI/2},patient={x:16.5,z:64.6,yaw:Math.PI,tilt:Math.PI/2,hp:100,state:'dormant',at:0,lastAttack:0},pickup={x:11.40,z:66.05};
let armed=false,picked=false,punchAt=-Infinity,punchSide=0,rounds=15,reserve=30,health=100,reloadAt=0,noticeAt=0,shotAt=-Infinity,ready=false,fxActive=false,emptySelected=false,reloading=false,lastRoute='READY',cut=null;
const oldRender=render,oldTick=tick,oldAction=requestAction,oldRefresh=refreshAction,oldReset=reset;
start.x=9;start.z=59.3;start.a=-Math.PI/2;px=start.x;pz=start.z;ang=start.a;pitch=0;
const mask=new Uint8Array(VW*VH),actorDepth=new Float32Array(VW*VH),faceMask=new Int32Array(VW*VH);let activeFace=-1;const hitMarks=new Set();
const notice=document.createElement('div');Object.assign(notice.style,{position:'absolute',left:'50%',top:'13%',transform:'translateX(-50%)',padding:'5px 9px',font:'bold 12px monospace',color:'#e4d7a7',background:'#111c',zIndex:'8',pointerEvents:'none',display:'none',textAlign:'center'});document.body.append(notice);
function say(t){notice.textContent=t;notice.style.display='block';noticeAt=performance.now()+2300}
const layer=document.getElementById('handLayer'),right=document.getElementById('rightHand'),left=document.getElementById('leftHand'),overlay=document.createElement('canvas');
overlay.width=112;overlay.height=88;Object.assign(overlay.style,{position:'absolute',pointerEvents:'none',imageRendering:'pixelated',zIndex:'3',display:'none'});layer.append(overlay);
const g=overlay.getContext('2d'),img=new Image();g.imageSmoothingEnabled=false;
let readyArt;
img.onload=()=>{readyArt=window.DUMBBerettaArt.repair(img);buildEmptyArt();sourceLoaded=true;buildReleaseArt();g.clearRect(0,0,112,88);drawBase();ready=true};img.src=window.DUMBBerettaArt.source;
 const emptyArt=document.createElement('canvas');emptyArt.width=112;emptyArt.height=88;
 const eg=emptyArt.getContext('2d');eg.imageSmoothingEnabled=false;
 function buildEmptyArt(){
   eg.clearRect(0,0,112,88);eg.drawImage(readyArt,0,0);
   // Only the small upper weapon region is edited. Rearward is down/right
   // in this oblique view, toward the original grip.
   const slide=[[56,24],[64,24],[71,30],[73,34],[70,37],[65,33],[56,28]];
   function path(c,pts){c.beginPath();c.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)c.lineTo(pts[i][0],pts[i][1]);c.closePath();}
   eg.save();path(eg,slide);eg.clip();eg.clearRect(54,22,21,18);eg.restore();
   // Preserve the forward tip as a narrow exposed shape, rather than
   // filling the former slide outline with a second full-width shape.
   eg.fillStyle='#222529';path(eg,[[56,25],[58,24],[66,30],[66,33],[63,31],[56,27]]);eg.fill();
   eg.fillStyle='#77797b';path(eg,[[57,25],[58,25],[64,30],[63,30]]);eg.fill();
   // Clearly separated dark recess behind the exposed forward section.
   eg.fillStyle='#0b0d0f';path(eg,[[62,28],[66,29],[71,34],[68,36],[64,32]]);eg.fill();
   // Move original slide pixels farther toward the grip, without scaling.
   eg.save();eg.translate(6,5);path(eg,slide);eg.clip();eg.drawImage(readyArt,0,0);eg.restore();
   // A small dark/steel contrast at the leading edge makes the offset readable.
   eg.fillStyle='#101214';path(eg,[[62,29],[65,30],[68,33],[66,34]]);eg.fill();
   eg.fillStyle='#575b5e';eg.fillRect(64,30,2,1);
 }
 function drawBase(){g.drawImage(emptySelected?emptyArt:readyArt,0,0)}
 const supportArt=document.createElement('canvas'),holdArt=document.createElement('canvas');
 for(const c of [supportArt,holdArt]){c.width=112;c.height=88;}
 const sg=supportArt.getContext('2d'),hg=holdArt.getContext('2d');
 sg.imageSmoothingEnabled=hg.imageSmoothingEnabled=false;
 let releaseAt=-Infinity,releaseOn=false,releaseSpeed=1;
 function shape(c,pts){c.beginPath();c.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)c.lineTo(pts[i][0],pts[i][1]);c.closePath();}
 const handAtlas=new Image(),gripCel=new Image();let releaseArtReady=false,sourceLoaded=false,atlasLoaded=false,gripLoaded=false;
 function buildReleaseArt(){
   if(!sourceLoaded||!atlasLoaded||!gripLoaded)return;
   // Use the complete existing open left hand and the complete right fist.
   // No hand or cuff is cut out of the two-handed composite.
   sg.clearRect(0,0,112,88);
   sg.drawImage(handAtlas,0,92,72,46,4,50,59,38);
   hg.clearRect(0,0,112,88);
   const gun=document.createElement('canvas');gun.width=112;gun.height=88;
   const gg=gun.getContext('2d');gg.save();shape(gg,[[53,22],[83,22],[83,43],[76,47],[73,51],[65,52],[60,49],[57,44],[54,40],[53,34]]);gg.clip();gg.drawImage(emptyArt,0,0);gg.restore();
   const pix=gg.getImageData(0,0,112,88),d=pix.data;
   for(let i=0;i<d.length;i+=4){if(d[i]>d[i+2]+24&&d[i]>d[i+1]+10&&d[i]>75)d[i+3]=0;}
   gg.putImageData(pix,0,0);hg.drawImage(gun,0,0);
   // Local finish pass only: preserve the complete v2 grip geometry.
   const finish=document.createElement('canvas');finish.width=112;finish.height=88;
   const fc=finish.getContext('2d');fc.imageSmoothingEnabled=false;fc.drawImage(gripCel,0,0);
   const layerPixels=fc.getImageData(0,0,112,88),p=layerPixels.data;
   const source=eg.getImageData(0,0,112,88).data;
   const skin=(r,g,b,a)=>a>200&&r>g+15&&g>b+10&&r>65;
   const palette=[];
   for(let y=42;y<66;y++)for(let x=40;x<79;x++){
     const k=(y*112+x)*4;if(skin(source[k],source[k+1],source[k+2],source[k+3]))palette.push([source[k],source[k+1],source[k+2]]);
   }
   const clamp=v=>Math.max(0,Math.min(255,v));
   // Use the actual approved sprite's skin palette, with restrained, fixed
   // per-texel grain. No alpha changes, resampling or silhouette deformation.
   for(let y=43;y<71;y++)for(let x=54;x<85;x++){
     const k=(y*112+x)*4;if(!skin(p[k],p[k+1],p[k+2],p[k+3]))continue;
     const n=((Math.imul(x+17,374761393)^Math.imul(y+41,668265263))>>>0)%19-9;
     const rr=clamp(127+(p[k]-127)*1.12+n),gg=clamp(93+(p[k+1]-93)*1.12+n),bb=clamp(57+(p[k+2]-57)*1.12+n);
     let best=null,dist=Infinity;
     for(const q of palette){const v=(q[0]-rr)**2+(q[1]-gg)**2+(q[2]-bb)**2;if(v<dist){dist=v;best=q;}}
     if(best)for(let j=0;j<3;j++)p[k+j]=Math.round(best[j]*.8+[rr,gg,bb][j]*.2);
   }
   // Replace the detached cuff patch with a continuous sleeve extension.
   // Fill from the actual existing cloth boundary on each row, not a floating strip.
   for(const [y,rightEdge] of [[63,84],[64,85],[65,86],[66,87],[67,88],[68,89],[69,90],[70,91],[71,92],[72,93],[73,94],[74,95],[75,96]]){
     let anchor=-1;
     for(let x=77;x<=rightEdge;x++){
       const k=(y*112+x)*4;
       if(p[k+3]>=128&&Math.max(p[k],p[k+1],p[k+2])<100)anchor=x;
     }
     if(anchor<0)continue;
     for(let x=anchor+1;x<=rightEdge;x++){
       const k=(y*112+x)*4;if(p[k+3]>=128)continue;
       const s=((y+4)*112+Math.min(99,x+1))*4;
       const j=(y*112+anchor)*4;
       const useSource=source[s+3]>200&&Math.max(source[s],source[s+1],source[s+2])<90;
       for(let c=0;c<3;c++)p[k+c]=useSource?source[s+c]:p[j+c];
       p[k+3]=255;
     }
   }
   fc.putImageData(layerPixels,0,0);hg.drawImage(finish,0,0);

   releaseArtReady=true;
 }
 gripCel.onload=()=>{gripLoaded=true;buildReleaseArt();};
 gripCel.onerror=()=>{lastRoute='GRIP ART FAILED TO LOAD';};
 gripCel.src="data:image/webp;base64,UklGRqQEAABXRUJQVlA4WAoAAAAQAAAAbwAAVwAAQUxQSF8AAAABYOS2bST//9O6tbPE8ewTEYrctm1kpfvc/EF2+f3n0oRhXE6sFixJdXowDPkmxXuMH3aSeiIJdpJP1sSObM1Qkt2ivjJ8EM8e+iGVNfxOk0tVAqpe5JBKTeJLAlmvAABWUDggHgQAAPAYAJ0BKnAAWAA+IRCHQqGhCGKaDAECWUAd3f3axAPsA95/g3/M/cBvC+4A/WbfAP7Z/RvUz9QD0AP1g9LX9ivgr/br9sfgA/V///3lh9L8F/CR5GPs+mvP+b0VxT+i8QGkCxx+qJ/Gf9vyWfQ3/b9wP+Zf1X/ietV7AP2j9kj9gByDu7u7u7u7uZnE6fd/tPj7gWGxk4iB3nX8zU47e+rNk7PnH1jRsUd8S/UZND5Ai4k9xJ3P9VCKjWkw4iDuzmUWHmEteIV90tcCs9fLKWgA/v9gGAAOv/JJXuPDSDez0PKY/wJcSA/HEVeOlVZdf5Dze+z0NqysINaDDfhH4/KcPe/7UoMK2P2FnbLmTv/1/f3zGiYSlIpk3++8QAUnpbbF8uf+i9NqHZx/ND1hvnj/blS1sP1TDzkDffyADoTu4GHoQ5V2xzuQjjDe1c/qICFJ55E5dXuF/ucVJqc6vHY9ecT542/vR2Ixf4lTspL7Ow/4/vSSXvgM56SvhvWqBKVZVAl+IsjH+ZuqIzBqI/KbDOhFvllqYehxkf17+R4ZeBL8a8ZB9wkLThKl+7ffBrX/XtfE5885Rv8j//f6EqwbWOvIcv5XAK/qU/6A/wtCWxsI/x/PzYtg31tkYC8zheUQOu8XKWwIH96m7AtPPuBYWh5XMe3LbDwZWeRStqurWRpc5cOAgJk5ElDXPXpA+SRffZhFrWHzxvI40HxywpuIbkiZfkC94RgIhuv0FYi/+gcL+SD9ctcNgZr3esNzTu5TgXs26J3zRzONto7mpK+9fmCIZL//Fi5kLZcCGP+3mLbMJLOKtNGybL1Wfms8xiCj2HBMWxpm88aPcw5S5bl0k3Ye75NH+VTG13mt8vKfF5u4YB1oqP+0BRkQ2lEhlve9IX4/Gcx0qike7E6mO0AECtRwUWPTVr8f2jGe6uKNSn93DeLFdJgVznYLulF2CFe/QP8vT+pMxvkV+YXKvJPA/zsjdfxjVfZ3KumL8eIZ35QfO19rC51wj4uzK50zm0f32RnmBl68pGAFC7WQ1FfbpynTpQc9uwWdFtG1/dQRXxmI9Z3rS9XXh/yAo0AeNQ6cKWx8Sb/1LiiDypXk1nBN/60kvwjLmCDD/k+Pt2bXLfII6SVsH/1/J+lP1+dC0ojA6TtOggQcaGm8JdJ3AV9nSjyudagbGL1fAWgxOqlJotYt9Kk/ZstLJgmMwFkzIqb8UstnDWDXJkfyqNGKlLfDx4mBDW3iC1K8sVx/uUYF45qItl+AvIpyxyTz/hCorOH9w8R+qL0/lL+Ip6yt2s8KIsISGDLIk9T0vh5jjatPP6p7AQ88s6f+7cZKqpUSeS2Vf2fq+pJJaHyorQOmGkwWvD1lHHgYUaJWZEMTqxdYRxXIywjhFHLCKqZ4AAA=";
 handAtlas.onload=()=>{atlasLoaded=true;buildReleaseArt();};
 handAtlas.onerror=()=>{lastRoute='HAND ART FAILED TO LOAD';};
 handAtlas.src="data:image/webp;base64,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";
 function ease01(v){v=Math.max(0,Math.min(1,v));return v*v*(3-2*v)}
 let magPose='grip',magAnimating=false;const freshCel=new Image(),insertCel=new Image();let freshReady=false,insertReady=false;
 freshCel.onload=()=>{freshReady=true;};insertCel.onload=()=>{insertReady=true;};
 freshCel.src="data:image/webp;base64,UklGRiIFAABXRUJQVlA4TBYFAAAvIwAIENVIsgCAdJyVFX7GTmeSsW3btm3btu2Ztju3R2h3PoDbY3T1f25QO8vaWtluHkRJkkxb0z177rNt29b1vQ/HPufx/z+CEhxJUiSpKyOyZv//Ibprrmka5mlaZubtPwO3bRuxe7d3vzgvW2D3PkVOz9s3Dj2W6vOyBh4P4qaWjUuR5/xMNPAmK4oYG6PWBgAGdDkwoGVTZASrsTCUGuUqJAYcAhAjI+Iv9GCFULpCpGQTgBEZFdyelVdr3f4/iVqpIYOQZSzjZVwdZ1le3hYsV/167Cuz3ril/Q4kFmGK180Gv+jObPgt3u5Fa0UwkaaDSVkQlfzRdyGsRFUbJvFpPPEZFLkVXtVBtpbEbf6wP3VdRVoQFpLNS7qoQYUssW5n/dhH3pRVaW6FU3nkFtJoJXBJdul6v/Gsrbmr1wSIQMFVZVRMoj+afhvnv9QOt1t8muJ0tgy2PWczYZLn5fS5eyXrR0uMkBQZ6lkk/BCafXCp1rZXrd3pDpeUzmjm/d+2F7dhDxuyOLA6J4y8qosnVkqMMij0P8sc/XA8q+Pr81bPlfg5LjHNeUcaLEfJdJxm+oXxaUcaeaHSGBkVGQB/ajD71JdXk8V4S5pM5WFse4JHwO22yM1b4nA8iTaCbCBxLUnGW7gF/tXEUoEK5dvanHUT7+N2u6+JyvDHifVJg0dMbVYbJj2ZPxFH6362GCc9RWi2ff7WxCKLgIWa/V82N713dWdxWRsddLjahU7elfkTebjmuK3OsC9I6vPQ8bADf+0fOoUpZA19el826a1Zz3PeFjo8gu5WbUk08OrPptFWz3WFcYXrquPUYP0a/bNSi3QCBjK98Za8mgrXk3lQGGR4ZDxWTVHUm4bjRTAQRzWuK7Lz5OcKGX1j/6uOgklQ/2F63Cc7m9jO1uV+bXrc4pDwWDQnYXMYNUZxXZBUua7gpUh/KZyutkTzp0PqKr+A/1CtfPtV15H1TUxz7n5dY2of4MjE98x5PZYE/aXf4Kcx7SqmM0p/KqPaE978PePfmlrqWrHmlhrSMga+ipOqK131v7mgxhJLap/uHZQDAzhr6YHpt3E7Gyv85iDzuF86XG+9Wkvjgwtl8ZTwpyIeUQQFgT9lzj1419ee1Q1GTaT8uYl0tDjZJyeGvGM9ODjyPfxY1iSJb30V/LQsey1L0sL1esfbuGYs3ELTD8SxZ+3hN/XKB1YvT8kgKBAWSSUIQEuPHB329vTq0uyHZ2ORbI+6S9dQZv1l0lVEhWEe9TR1vN7xV68x92ARTBKAyBmAUMkm6GRjH4eHOd4zGNy4rQxdqj1qypLWLK6IXXnsojpT4/1TzIQACEEj6QSPFJNcQmhUTgRK+7hvCPv7kXbau9YXqXaV7JahnZnd1V66d4aZWAANkPNV74tU2cqXDAKCECASlbUBGe8fFE5/Ghy10t1z06NOZ+sc+2/AFAUKCFVh4iabBCAwhCSGIoYJaED0VEoHtGtI/Sfe8fxTllL+X6j8jADyOwiEAKN4DwBECEEkq48DQxZPesVTMoAvHJIsRsEhWAQZghI88g9BDIvUEPGrIK+fODBU/7/kk3QChChuf4EIQAQlaAAJQiPkWmLYKh69PAfzf3CU2pD3jxDg5aM3f2FCceMPEeYjUQxVjBoMZg2l8AgmeYsscgOAcEk+effzfyYAEBBAgdx7oSneC00xmFACBdTFXFU8AkVA4IqA5JAKAEKFPH9KhKiL9/k5pvM=";insertCel.src="data:image/webp;base64,UklGRkYEAABXRUJQVlA4TDkEAAAvI4AGEE0obNsGDakwXkT/A8AdZnTC/GmqaqGgbRvJ2+6OP9z/cChqJElpCetf3jHTE6OobSTH2658jz+sA9T/ANi/BaRh4q7+7Sh/MBTuzv2ggUACQK62f4Zk/UvdvbZt2/amR5HPyU9+citjdi7Al+DQjKyxPdUz1dVh19yBHNvaju051/0+z/vbZpkqQ7AzjPyjTK3OnW1bL3JfkmPbVm1lzrXPff/j0PIQCILIPCkLh97v4nLPMpC2Te58V16FadswLqb7EYADUFhMldV/IwkMqxgUan+9VByjXGoG2HJJwdIKhEkRA4NiwBATCFthjC8dsV/KqpjEpASSUerNjYtf0r2VCSD9G/Xk8pYcT3kFCiArKeCE4uTywcfqWIxRVT1+Td4RVfBRr15gZPfi7JE7Xn/67fVjSMSBWj5/8Lmu/0EjuKQ5Qqov3/T2o2CsnbUxufSQ0V/MHr6rbz++Pn8pXn9T8tyxm6Yryr4dQrN4D7z9whr9/gb3x+3MIfSu3cJ/PfJf438vWU5xAQEVAN6bymrgCNZGSaPvX+Pje4gRPqKm/6WBryq4kR+X6a2lZg02UOrLZ16N1oJAtgSWGuaiZU6xH2EOiNTwTxzq/V+VviFsbUuBgLYGpZxgYRq1f6VHmI58DDSp7mWVuirHUyQU0OJhkFpsQtbPaDoGJaBAlMDSVKfFFmNLWl0bQ5NR+aeqULWKWzkAU1uRwvNOjaelQpbHkxV2iWgr4NSsmhZ6jOIO5f9QDgxJShbiUSXd4voEgFPJ0RFxBCgcCpQRrYiXSLSDt8MWigVdgTOyUUyh/x6NDalkK1/MDIgyLCmU4paWkSoy2+AhqmhsVTQlUyOm0rrDzw+xumgqWSQoYiCqAKkioi4Fls9yd+DG0GpULm+lG1W8+k960NOPqphIChy58KThqWpVaa7KhK7yT47UxCAhEZEjWv4pGOidwH4/2NT2cXZT2d9cfpC1rZL1cC0doIZh5YCR4III1AXK6+KpSljN4H+Fr6DzjxS8N3+/Eaq4L8bJv3HAXZRTZRmaYbgoyrjyrrSFPayo3/VkMBTySLmuRpiXNlW7eeJjTF/a5F/YpQIlQihhRBwpF/dom60xxz+Fgm1xiQJMCECFEw2OFnTfiZZrCmV4GH97/Ou34FDRoSont8FavoxYlrPdzXUYYCQo6dI14uBAFM73Rq+j5hFC3mLdlk1kDaBKI1yGS5tj7jIBsIGGCDApZFiAghi4v74Zvz8Yvyt7UNP0obqG3i4KXx006cIGRZKyXAIgpEsEJXzC4O7Gf1+m3hp+fWj9PejEAAngnSUpAFQiyEI20CMIAEEgQAYBIGckI3pVCb32VXCuW2Q2Qsi0pIQMpgAkrdIIadiGFGyEBTuQMWpCSG99a/9yzM1BEiAJCWYWQQIIQ7iAsoAdsICkhCEBojgAVwPvOWYAAA==";
 // Original short mechanical Foley for the game's existing visual cues.
 const reloadCues=[
   {ms:112,kind:'cloth',gain:.14},
   {ms:180,kind:'click',gain:.43},
   {ms:444,kind:'cloth',gain:.13},
   {ms:715,kind:'thunk',gain:.78},
   {ms:900,kind:'snap',gain:.65}
 ];
 let reloadNodes=[],reloadSerial=0,reloadBank={};
 function makeReloadFoley(kind,sr){
   const rate=11025,len=Math.ceil(rate*.16),raw=new Float32Array(len);
   let seed=92417+kind.length*271,lo=0,mid=0,prev=0;
   for(let j=0;j<len;j++){
     const t=j/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;
     const n=seed/2147483648-1;lo+=.17*(n-lo);mid+=.55*(n-mid);
     const edge=mid-lo,high=n-mid;
     let v=0;
     if(kind==='cloth')v=(lo*.9+edge*.33)*Math.sin(Math.PI*Math.min(1,t/.095))**2*(t<.095?1:0);
     if(kind==='click')v=(.68*edge+.25*high+.55*lo)*Math.exp(-t*115);
     if(kind==='thunk')v=(.94*lo+.62*edge+.22*high)*Math.exp(-t*65)+.20*Math.sin(2*Math.PI*190*t)*Math.exp(-t*90);
     if(kind==='snap'){
       v=(.64*edge+.40*high+.35*lo)*Math.exp(-t*85);
       const u=t-.017;if(u>=0)v+=(.8*lo+.36*edge)*Math.exp(-u*115);
     }
     raw[j]=Math.round(Math.tanh(v*2)*127)/127;
     prev=n;
   }
   const result=new Float32Array(Math.ceil(sr*len/rate));
   for(let j=0;j<result.length;j++){const at=j*rate/sr,i=Math.floor(at),u=at-i;result[j]=((raw[i]||0)*(1-u)+(raw[i+1]||0)*u)*Math.max(0,Math.min(1,(result.length-1-j)/(sr*.012)));}
   return result;
 }
 function cancelReloadAudio(){
   reloadSerial++;for(const n of reloadNodes){try{n.stop()}catch(e){}}reloadNodes=[];
 }
 function startReloadAudio(){
   cancelReloadAudio();if(muted)return;
   const token=reloadSerial;
   try{
     initAudio();
     const schedule=()=>{
       if(token!==reloadSerial||!magAnimating||!releaseOn||muted)return;
       for(const cue of reloadCues){
         const elapsed=(performance.now()-releaseAt)*releaseSpeed;
         if(cue.ms<elapsed-30)continue;
         if(!reloadBank[cue.kind]){
           const sample=makeReloadFoley(cue.kind,audioCtx.sampleRate);
           const buf=audioCtx.createBuffer(1,sample.length,audioCtx.sampleRate);
           buf.getChannelData(0).set(sample);reloadBank[cue.kind]=buf;
         }
         const node=audioCtx.createBufferSource(),gain=audioCtx.createGain();
         node.buffer=reloadBank[cue.kind];gain.gain.value=cue.gain;
         node.connect(gain);gain.connect(output);
         node.start(audioCtx.currentTime+Math.max(0,(cue.ms-elapsed)/1000/releaseSpeed));
         reloadNodes.push(node);
       }
       audioError='';
     };
     if(audioCtx.state==='running')schedule();else audioCtx.resume().then(schedule).catch(e=>{audioError=String(e)});
   }catch(e){audioError=String(e)}
 }
 function drawRelease(now){
   if(!ready)return;
   if(!magAnimating)return;
   const t=Math.max(0,(now-releaseAt)*releaseSpeed);
   // Use locked cels as rigid artwork. Continue the existing sequence after
   // the hand has cleared the frame; no blending or deformation of fingers.
   // Finish the visual sequence with the existing support-hand cel
   // and the exact original two-hand artwork. Review only.
   if(t>=900){
     g.clearRect(0,0,112,88);g.drawImage(readyArt,0,0);
     if(reloading)finishReload();
     else emptySelected=false;
     lastRoute='TWO HAND READY';return;
   }
   if(t>=870){
     g.clearRect(0,0,112,88);g.drawImage(emptyArt,0,0);
     lastRoute='TWO HAND RECOVER';return;
   }
   if(t>=750){
     const u=ease01((t-750)/120);
     g.clearRect(0,0,112,88);g.drawImage(holdArt,0,0);
     g.drawImage(supportArt,Math.round(12-8*u),Math.round(13*(1-u)));
     lastRoute='SUPPORT GRIP RETURN';return;
   }
   if(t>=420){
     g.clearRect(0,0,112,88);
     g.imageSmoothingEnabled=false;
     if(t<580){
       const u=ease01((t-420)/160);
       g.drawImage(freshCel,15-Math.round(7*(1-u)),45+Math.round(46*(1-u)),47,43);
       lastRoute='FRESH MAG RETURN';
     }else if(t<640){
       const u=ease01((t-580)/60);
       g.drawImage(freshCel,15+Math.round(5*u),45+Math.round(4*u),47,43);
       lastRoute='FRESH MAG POSE';
     }else{
       const u=ease01((t-640)/80);
       g.drawImage(insertCel,24,57+Math.round(5*(1-u)),47,35);
       lastRoute=t<720?'INSERTION':'INSERTION HOLD';
     }
     g.drawImage(holdArt,0,0);
     return;
   }
   g.clearRect(0,0,112,88);
   if(t<=80){g.drawImage(emptyArt,0,0);return;}
   const breakaway=ease01((t-80)/100),depart=ease01((t-180)/150);
   const rx=0,ry=0;
   // Brief, stylized dropped-magazine cel, occluded by the holding hand.
   if(t>=180&&t<420){
     const v=(t-180)/240;
     g.save();g.translate(66+rx+Math.round(v*3),62+Math.round(38*v*v+11*v));
     g.rotate(-.12+v*.22);
     poly([[-3,-8],[3,-8],[4,5],[3,7],[-4,7]],'#14171a');
     poly([[-2,-7],[0,-7],[1,5],[-2,5]],'#515357');
     poly([[-5,5],[4,5],[4,7],[-5,7]],'#282b2f');
     g.restore();
   }
   g.drawImage(holdArt,rx,0);
   g.drawImage(supportArt,Math.round(4-10*breakaway-11*depart),Math.round(3*breakaway+48*depart));
   lastRoute=t<180?'SUPPORT HAND RELEASE':t<330?'MAGAZINE DROP':t<420?'HAND OFFSCREEN':'HOLD — NEXT BEAT';
 }
 function shotFrame(ms){
   if(ms>=0&&ms<30)return {x:0,y:-1.8,flash:true};
   if(ms>=30&&ms<55)return {x:0,y:-1.1,flash:false};
   if(ms>=55&&ms<90)return {x:0,y:-.4,flash:false};
   return {x:0,y:0,flash:false};
 }
 function poly(points,color){g.fillStyle=color;g.beginPath();g.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)g.lineTo(points[i][0],points[i][1]);g.closePath();g.fill();}
 function drawShot(ms){
   if(!ready)return;
   const active=ms>=0&&ms<290;
   if(!active&&!fxActive)return;
   fxActive=active;g.clearRect(0,0,112,88);drawBase();
   if(!active)return;
   const q=shotFrame(ms);
   if(q.flash){
     g.save();g.globalCompositeOperation='source-atop';
     const glow=g.createRadialGradient(56,29,0,56,29,30);
     glow.addColorStop(0,'rgba(255,205,111,.25)');glow.addColorStop(1,'rgba(255,180,70,0)');
     g.fillStyle=glow;g.fillRect(0,0,112,88);g.restore();
     g.save();g.translate(56,29);g.rotate(-.65);
     poly([[-2,1],[-6,-4],[-2,-4],[-4,-9],[0,-6],[2,-13],[4,-5],[7,-7],[5,-1],[8,1],[2,3]],'#c8732b');
     poly([[-1,1],[-3,-3],[0,-3],[2,-9],[3,-3],[5,-1],[2,2]],'#ffd789');
     poly([[0,1],[0,-4],[2,-2],[3,0],[1,2]],'#fff9df');g.restore();
   }
   if(ms>=42){
     const u=(ms-42)/1000,x=74+u*95,y=34-u*88+u*u*240;
     g.save();g.translate(Math.round(x),Math.round(y));g.rotate(u*14);g.fillStyle='#765033';g.fillRect(-2,-1,4,3);g.fillStyle='#cfaf73';g.fillRect(-2,-1,3,1);g.restore();
   }
 }
 let audioCtx=null,output=null,bank=[],muted=false,audioError='',played=0;
 // Original low-resolution sound design, inspired by the DOS-era PCM character.
 function makeRetroShot(sr,seed){
   const rate=7000,n=Math.ceil(rate*.43),dry=new Float32Array(n),out=new Float32Array(n);
   let slow=0,fast=0;
   function noise(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1}
   for(let j=0;j<n;j++){
     const t=j/rate,w=noise();slow+=.16*(w-slow);fast+=.72*(w-fast);
     const crack=(.88*(w-slow)+.4*(fast-slow))*Math.exp(-t*62);
     const weight=(2.1*slow+.26*fast)*Math.exp(-t*25);
     const rough=.65*(fast-slow)*Math.exp(-t*35);
     dry[j]=Math.tanh((crack+weight+rough)*2.1)*Math.min(1,(j+1)/2);
   }
   for(let j=0;j<n;j++){
     let v=dry[j];for(const [d,g] of [[.023,.17],[.045,.10],[.081,.055],[.128,.026]]){
       const k=j-Math.round(d*rate);if(k>=0)v+=g*dry[k];
     }
     const fade=Math.max(0,Math.min(1,(n-1-j)/(rate*.035)));
     out[j]=Math.round(Math.max(-1,Math.min(1,v))*127)/127*fade;
   }
   const result=new Float32Array(Math.ceil(sr*n/rate));let peak=0;
   for(let j=0;j<result.length;j++){
     const at=j*rate/sr,i=Math.floor(at),u=at-i;
     result[j]=(out[i]||0)*(1-u)+(out[i+1]||0)*u;peak=Math.max(peak,Math.abs(result[j]));
   }
   if(peak>0)for(let j=0;j<result.length;j++)result[j]*=.78/peak;
   return result;
 }
 function initAudio(){
   if(audioCtx)return;
   const AC=window.AudioContext||window.webkitAudioContext;
   if(!AC)throw Error('Web Audio unavailable');
   audioCtx=new AC();output=audioCtx.createGain();output.gain.value=muted?0:.62;
   const limiter=audioCtx.createDynamicsCompressor();limiter.threshold.value=-9;limiter.knee.value=5;limiter.ratio.value=8;limiter.attack.value=.003;limiter.release.value=.11;
   output.connect(limiter);limiter.connect(audioCtx.destination);
   for(const seed of [41871,97139,182723]){
     const retro=makeRetroShot(audioCtx.sampleRate,seed);const rb=audioCtx.createBuffer(1,retro.length,audioCtx.sampleRate);rb.getChannelData(0).set(retro);bank.push(rb);
   }
 }
 // C.3B audio polish: original, restrained inventory confirmation.
 let pickupAudioBuffer=null,pickupAudioCount=0;
 function makePickupClick(sr){
   const rate=11025,n=Math.ceil(rate*.078),raw=new Float32Array(n);let seed=52713,low=0;
   for(let i=0;i<n;i++){
     const t=i/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;
     const noise=seed/2147483648-1;low+=.30*(noise-low);
     const a=Math.exp(-t*130),u=t-.018,b=u>=0?Math.exp(-u*170):0;
     const v=(.49*low+.24*(noise-low)+.16*Math.sin(2*Math.PI*920*t))*a+(.22*low+.12*Math.sin(2*Math.PI*640*u))*b;
     raw[i]=Math.round(Math.max(-1,Math.min(1,v))*127)/127*Math.min(1,(i+1)/3);
   }
   const out=new Float32Array(Math.ceil(sr*n/rate));
   for(let i=0;i<out.length;i++){const p=i*rate/sr,j=Math.floor(p),u=p-j;out[i]=((raw[j]||0)*(1-u)+(raw[j+1]||0)*u)*Math.min(1,(out.length-1-i)/(sr*.008));}
   return out;
 }
 function unlockPickupAudio(){
   if(muted)return;try{initAudio();if(audioCtx.state!=='running')audioCtx.resume().catch(()=>{});}catch(e){audioError=String(e);}
 }
 // A movement gesture unlocks audio before an automatic walk-over pickup.
 for(const type of ['pointerdown','touchend','keydown'])document.addEventListener(type,unlockPickupAudio,{capture:true,passive:true});
 function playPickupClick(){
   if(muted)return;
   try{
     initAudio();const stamp=performance.now();
     const play=()=>{
       if(muted||performance.now()-stamp>350)return;
       if(!pickupAudioBuffer){const a=makePickupClick(audioCtx.sampleRate);pickupAudioBuffer=audioCtx.createBuffer(1,a.length,audioCtx.sampleRate);pickupAudioBuffer.getChannelData(0).set(a);}
       const node=audioCtx.createBufferSource(),gain=audioCtx.createGain();
       node.buffer=pickupAudioBuffer;gain.gain.value=.50;node.connect(gain);gain.connect(output);node.start();pickupAudioCount++;
     };
     if(audioCtx.state==='running')play();else audioCtx.resume().then(play).catch(e=>{audioError=String(e)});
   }catch(e){audioError=String(e);}
 }
 window.d064c3bPickupAudioStatus=()=>({played:pickupAudioCount,muted,state:audioCtx?audioCtx.state:'not initialized'});
 window.d064c3bLooseTest=()=>{placeAmmoPickups();lastRoute='LOOSE PICKUP AUDIO TEST';unlockPickupAudio();};
 function playShot(){
   if(muted)return;
   try{
     initAudio();
     const stamp=performance.now();
     const play=()=>{if(muted||performance.now()-stamp>300)return;const src=audioCtx.createBufferSource();src.buffer=bank[played%bank.length];src.connect(output);src.start();played++;audioError='';};
     if(audioCtx.state==='running')play();else audioCtx.resume().then(play).catch(e=>{audioError=String(e)});
   }catch(e){audioError=String(e)}
 }
function layout(){const scale=Math.min(right.getBoundingClientRect().width/72,layer.clientHeight/98);const a=left.getBoundingClientRect(),b=right.getBoundingClientRect(),l=layer.getBoundingClientRect();overlay.style.width=112*scale+'px';overlay.style.height=88*scale+'px';overlay.style.left=((a.left+a.width/2+b.left+b.width/2)/2-l.left-60*scale)+'px';overlay.style.bottom=-12*scale+'px';const recoil=shotFrame(performance.now()-shotAt).y;overlay.style.transform='translate('+handMotion.turn*2+'px,'+(Math.sin(handMotion.phase*2)*handMotion.weight*2+recoil*scale)+'px)'}
function hud(){document.getElementById('healthValue').textContent=health+'%';document.getElementById('weaponName').textContent=armed?'PISTOL':'UNARMED';let a=document.getElementById('ammoValue');a.style.display=armed?'':'none';a.textContent='AMMO '+rounds+' / 15';document.getElementById('inv0').textContent=armed?'AMMO '+reserve:'';overlay.style.display=armed?'block':'none';left.style.visibility=right.style.visibility=armed?'hidden':'visible'}
const pTris=B2PatientVariants.make('b1like').triangles.map(t=>({p:t.p,c:t.color.map(v=>v*255),n:t.n}));
const RecoveryMotion=(()=>{
 const R=PatientRig,B=R.bones,ID=R.ids,P=Math.PI,cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),smooth=x=>{x=cl(x);return x*x*(3-2*x)};
 const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>mul(a,1/(Math.hypot(...a)||1)),I=[1,0,0,0,1,0,0,0,1];
 const mv=(m,v)=>[dot(m.slice(0,3),v),dot(m.slice(3,6),v),dot(m.slice(6,9),v)],tr=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]],mm=(a,b)=>Array.from({length:9},(_,i)=>dot(a.slice(Math.floor(i/3)*3,Math.floor(i/3)*3+3),[b[i%3],b[i%3+3],b[i%3+6]]));
 function rotX(t){let c=Math.cos(t),s=Math.sin(t);return [1,0,0,0,c,-s,0,s,c]}
 function align(a,b){a=norm(a);b=norm(b);let v=cross(a,b),c=cl(dot(a,b),-1,1),l=Math.hypot(...v);if(l<1e-7){if(c>0)return I;v=norm(cross(a,Math.abs(a[0])<.8?[1,0,0]:[0,1,0]));c=-1;l=0}else v=mul(v,1/l);let [x,y,z]=v,k=1-c;return [c+x*x*k,x*y*k-z*l,x*z*k+y*l,y*x*k+z*l,c+y*y*k,y*z*k-x*l,z*x*k-y*l,z*y*k+x*l,c+z*z*k]}
 function euler(m){let y=Math.asin(cl(-m[6],-1,1));return Math.abs(Math.cos(y))>1e-6?[Math.atan2(m[7],m[8]),y,Math.atan2(m[3],m[0])]:[0,y,Math.atan2(-m[1],m[4])]}
 function solve(p,n,chain,target,pole,endR){let [a,b,c]=chain.map(k=>ID[n+'_'+k]),T=R.transforms(p),A=T[a].p,par=T[B[a].parent].R,upper=sub(B[b].p,B[a].p),lower=sub(B[c].p,B[b].p),l1=Math.hypot(...upper),l2=Math.hypot(...lower),dir=norm(sub(target,A)),d=cl(Math.hypot(...sub(target,A)),Math.abs(l1-l2)+.003,l1+l2-.003),W=add(A,mul(dir,d)),side=sub(pole,A);side=norm(sub(side,mul(dir,dot(side,dir))));if(Math.hypot(...side)<.01)side=norm(cross(dir,[1,0,0]));let along=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-along*along)),E=add(add(A,mul(dir,along)),mul(side,h)),ar=mm(align(mv(par,upper),sub(E,A)),par),br=mm(align(mv(ar,lower),sub(W,E)),ar);p[n+'_'+chain[0]]=euler(mm(tr(par),ar));p[n+'_'+chain[1]]=euler(mm(tr(ar),br));p[n+'_'+chain[2]]=euler(mm(tr(br),endR))}
 // Ground-space keyframes: pelvis, torso pitch, human/mutant ankles, human/mutant wrists, palm blend.
 // Hands remain anchored during push-up. One foot plants while the other knee is grounded.
 const keys=[
  [0,.215,.960,P/2,[-.086,.212,.075],[.086,.212,.075],[-.279,.145,.937],[.345,.153,.796],0],
  [.24,.225,.95,1.49,[-.09,.17,.10],[.09,.17,.10],[-.31,.11,1.19],[.35,.12,1.11],1],
  [.72,.445,.93,1.35,[-.12,.085,.30],[.13,.085,.27],[-.32,.08,1.24],[.35,.085,1.19],1],
  [1.26,.49,.83,1.30,[-.13,.075,.45],[.13,.075,.34],[-.32,.08,1.24],[.35,.085,1.19],1],
  [1.76,.55,.88,1.18,[-.14,.075,1.14],[.13,.075,.41],[-.29,.29,1.27],[.35,.085,1.19],1],
  [2.20,.62,.95,.84,[-.14,.075,1.14],[.15,.10,.67],[-.29,.48,1.22],[.35,.24,1.19],1],
  [2.62,.72,.97,.44,[-.14,.075,1.14],[.15,.075,.86],[-.28,.60,1.24],[.34,.26,1.23],1],
  [3.02,.86,.97,.22,[-.14,.075,1.14],[.15,.075,.86],[-.28,.83,1.10],[.34,.64,1.14],1],
  [3.38,.96,.97,0,[-.086,.075,1.03],[.086,.075,.978],[-.279,.937,1.04],[.345,.796,1.037],0]
 ];
 const lerp=(a,b,u)=>a.map((v,i)=>v+(b[i]-v)*u);
 function sample(t){t=cl(t,0,3.38);let j=keys.findIndex(k=>k[0]>=t);if(j<=0)j=1;let a=keys[j-1],b=keys[j],u=smooth((t-a[0])/(b[0]-a[0])),k=a.map((v,i)=>Array.isArray(v)?lerp(v,b[i],u):v+(b[i]-v)*u),[time,h,z,pitch,ha,ma,hw,mw,plant]=k;
  if(t<=.0001)return {root:[P/2,0,0],translation:[0,.22,0]};
  if(t>=3.3799)return {translation:[0,0,.97]};
  let p={root:[pitch,0,0],translation:[0,h-(.96*Math.cos(pitch)-.005*Math.sin(pitch)),z-(.96*Math.sin(pitch)+.005*Math.cos(pitch))],spine:[-.08*Math.sin(P*t/3.38),0,0],neck:[-.12*Math.sin(P*t/3.38),0,0],head:[-.18*Math.sin(P*t/3.38),0,.09*Math.sin(P*t/3.38)]};
  let original={...p};let footAngle=t<1.3?1.1*(1-smooth(t/1.3)):0;
  for(const [n,ankle,wrist,sgn] of [['human',ha,hw,-1],['mutant',ma,mw,1]]){
    solve(p,n,['hip','knee','ankle'],ankle,[sgn*.17,.10,1.7],rotX(footAngle));
    solve(p,n,['shoulder','elbow','wrist'],wrist,[sgn*.70,.40,.90],rotX(P/2*plant));
  }
  const strength=Math.min(smooth(t/.24),smooth((3.38-t)/.36));
  for(const name of Object.keys(p))if(name.includes('_'))p[name]=mul(p[name],strength);
  return p;
 }
 function swipe(t){
   const wind=smooth(t/.37),cut=smooth((t-.37)/.20),easeOut=smooth((t-.57)/.36)
   const k=wind*(1-easeOut),q={spine:[.17*k,(.29-.62*cut)*k,0]}
   // Rotate the same skeleton used to get up. Its extended wrist arcs across Frank.
   const wrist=[.345+k*(.47-.96*cut),.796+k*(.62-.17*cut),.067+k*(.04+.80*cut)]
   solve(q,'mutant',['shoulder','elbow','wrist'],wrist,[1.1,1.0,.08],rotX(-1.25*k))
   for(const name in q)if(name.includes('_'))q[name]=mul(q[name],Math.min(1,k*3))
   return q
 }
 return {swipe,sample,duration:3.38,offset:.97};
})();
const recoveryVariant=B2PatientVariants.make('b1like'),recoveryBound=PatientRig.bound.map((b,i)=>({...b,variant:recoveryVariant.groups[i]}));
const recoveryFaces=recoveryVariant.groups.map(g=>{let a=[];for(let i=0;i<g.indices.length;i+=3){let ids=g.indices.slice(i,i+3),mid=[0,1,2].map(k=>(g.positions[ids[0]*3+k]+g.positions[ids[1]*3+k]+g.positions[ids[2]*3+k])/3);a.push({ids,c:AccelerationPatient.color(g.material,mid).map(v=>v*255)})}return a});

 // Recovery-only thigh continuity: the original mesh ends at the gown hem.
 // Continue each existing upper-leg ring all the way to its hip joint, using
 // the identical first-ring vertices and skin weights to eliminate separation.
 const recoveryThighs=['human','mutant'].map(side=>{
  const idx=recoveryBound.findIndex(b=>b.g.name===side+'_leg'),b=recoveryBound[idx],N=14,hip=PatientRig.ids[side+'_hip'],pelvis=PatientRig.ids.pelvis,center=PatientRig.bones[hip].p,verts=[],weights=[],faces=[];
  const rings=[[.71,1,0],[.79,1.10,0],[.88,1.05,.18],[.96,.80,.70],[1.015,.50,1]];
  for(let j=0;j<rings.length;j++){const [y,r,pw]=rings[j];for(let k=0;k<N;k++){let original=b.variant.positions.slice(k*3,k*3+3);verts.push(j===0?Array.from(original):[center[0]+(original[0]-center[0])*r,y+(original[1]-.71)*r,center[2]+(original[2]-.01)*r]);weights.push(j===0?b.weights[k]:[[hip,1-pw],[pelvis,pw]].filter(q=>q[1]>0));}}
  for(let j=0;j<rings.length-1;j++)for(let k=0;k<N;k++){let a=j*N+k,b=j*N+(k+1)%N,c=a+N,d=b+N;faces.push({ids:[a,c,b],material:j<2?'skin':'gown'},{ids:[b,c,d],material:j<2?'skin':'gown'})}
  const cap=verts.length;verts.push([center[0],1.015,center[2]]);weights.push([[pelvis,1]]);for(let k=0;k<N;k++)faces.push({ids:[cap,4*N+k,4*N+(k+1)%N],material:'gown'});
  return {side,idx,verts,weights,faces};
 });
 function recoveryThighMesh(T,group){const v=group.verts.map((p,i)=>{let q=[0,0,0];for(let [j,w] of group.weights[i]){let a=T[j],b=PatientRig.bones[j].p,d=p.map((x,k)=>x-b[k]);for(let k=0;k<3;k++)q[k]+=w*(a.p[k]+a.R[k*3]*d[0]+a.R[k*3+1]*d[1]+a.R[k*3+2]*d[2])}return q});
 return {v,triangles:group.faces.map(f=>{let p=f.ids.map(i=>v[i]),mid=[0,1,2].map(k=>f.ids.reduce((sum,i)=>sum+group.verts[i][k],0)/3),a=p[1].map((x,k)=>x-p[0][k]),b=p[2].map((x,k)=>x-p[0][k]),n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],l=Math.hypot(...n)||1;return {p,c:AccelerationPatient.color(f.material,mid).map(x=>x*255),n:n.map(x=>x/l)}})};
 }

// Recovery gown drape: independent from the rigid pelvis skinning of the
// original standing model. Upper cloth stays attached; hem follows the thighs.
const recoveryGown=(()=>{
 const ids=PatientRig.ids,bones=PatientRig.bones,cl=x=>Math.max(0,Math.min(1,x)),smooth=x=>{x=cl(x);return x*x*(3-2*x)},mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
 function skin(T,id,p){const a=T[id],d=p.map((v,k)=>v-bones[id].p[k]);return a.p.map((v,k)=>v+a.R[k*3]*d[0]+a.R[k*3+1]*d[1]+a.R[k*3+2]*d[2])}
 function pose(T,p,base){
  const [x,y,z]=p;
  if(y>=.99)return base;
  const follow=.92*smooth((.99-y)/.335),side=smooth((x+.145)/.29);
  // At a given height, follow the near-side upper thigh, with a soft
  // transition across the front/back panels rather than two separate skirts.
  const H=ids.human_hip,M=ids.mutant_hip,P=ids.pelvis;
  const rigid=skin(T,P,p),left=skin(T,H,p),right=skin(T,M,p),drape=mix(left,right,side);
  // Preserve the roomy silhouette by retaining a small pelvis contribution.
  const q=mix(base,drape,follow);
  const bend=Math.min(1,Math.hypot(...left.map((v,i)=>v-rigid[i]))+Math.hypot(...right.map((v,i)=>v-rigid[i])));
  // Gravity softens the lower cloth during the push-up; no constant offset
  // in the bind pose and no frame-dependent oscillation.
  q[1]=Math.max(.008,q[1]-.055*follow*bend);
  return q;
 }
 return {pose,skin};
})();
function recoveryMesh(t){let T=PatientRig.transforms(RecoveryMotion.sample(t)),out=[];for(let bi=0;bi<recoveryBound.length;bi++){let {g,weights,variant}=recoveryBound[bi],v=new Array(weights.length);for(let i=0;i<v.length;i++){let p=variant.positions.slice(i*3,i*3+3),q=[0,0,0];for(let [j,w] of weights[i]){let a=T[j],b=PatientRig.bones[j].p,d=p.map((x,k)=>x-b[k]);for(let k=0;k<3;k++)q[k]+=w*(a.p[k]+a.R[k*3]*d[0]+a.R[k*3+1]*d[1]+a.R[k*3+2]*d[2])}v[i]=g.name==='gown_body'?recoveryGown.pose(T,p,q):q}for(let f of recoveryFaces[bi]){let p=f.ids.map(i=>v[i]),a=p[1].map((x,k)=>x-p[0][k]),b=p[2].map((x,k)=>x-p[0][k]),n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],l=Math.hypot(...n)||1;out.push({p,c:f.c,n:n.map(x=>x/l)})}}for(const group of recoveryThighs)out.push(...recoveryThighMesh(T,group).triangles);return out}

// Static approved meshes; placement is audited against the real room and furniture grid.
const militaryGroups=window.B2MilitarySecurityMeshes;
if(!militaryGroups||militaryGroups.length!==2)throw Error('Security meshes not ready');
function placeMilitary(group,o,id){
 const origin={x:o.x,z:o.z,yaw:o.yaw};let chosen=null;
 const shifts=[[0,0],[.15,0],[-.15,0],[0,.15],[0,-.15],[.3,0],[-.3,0],[0,.3],[0,-.3],[.3,.3],[-.3,.3],[.3,-.3],[-.3,-.3],[.45,0],[-.45,0],[0,.45],[0,-.45],[.55,.25],[-.55,.25],[.55,-.25],[-.55,-.25]];
 for(const [dx,dz] of shifts){for(const turn of [0,.15,-.15,.3,-.3,Math.PI/2,-Math.PI/2,Math.PI]){
  const x=origin.x+dx,z=origin.z+dz,yaw=origin.yaw+turn,co=Math.cos(yaw),si=Math.sin(yaw);let clear=true,minPickup=Infinity;
  for(const m of group){for(let j=0;j<m.p.length;j+=3){const wx=x+m.p[j]*co+m.p[j+2]*si,wz=z-m.p[j]*si+m.p[j+2]*co;const cx=wx/CELL,cz=wz/CELL;
   if(get(cx,cz)!==(id===7?main:security)||furnishingBlocked(cx,cz)||doorBlocked(cx,cz)){clear=false;break}
   minPickup=Math.min(minPickup,Math.hypot(wx-pickup.x,wz-pickup.z));}if(!clear)break}
  if(clear&&(id!==2||minPickup>.18)){chosen={x,z,yaw,clear,minPickup};break}
 }if(chosen)break}
 if(!chosen)throw Error('No clear placement for security officer '+id);
 Object.assign(o,chosen);const co=Math.cos(o.yaw),si=Math.sin(o.yaw);
 const meshes=group.map(m=>{const p=new Float32Array(m.p.length),shade=new Float32Array(m.f.length/3);
  for(let j=0;j<p.length;j+=3){p[j]=o.x+m.p[j]*co+m.p[j+2]*si;p[j+1]=m.p[j+1];p[j+2]=o.z-m.p[j]*si+m.p[j+2]*co}
  for(let k=0;k<m.f.length;k+=3){const a=m.f[k]*3,b=m.f[k+1]*3,c=m.f[k+2]*3;let nx=m.n[a]+m.n[b]+m.n[c],ny=m.n[a+1]+m.n[b+1]+m.n[c+1],nz=m.n[a+2]+m.n[b+2]+m.n[c+2];if(m.changed&&[a,b,c].some(j=>m.changed[j]||m.changed[j+1]||m.changed[j+2])){const ux=m.p[b]-m.p[a],uy=m.p[b+1]-m.p[a+1],uz=m.p[b+2]-m.p[a+2],vx=m.p[c]-m.p[a],vy=m.p[c+1]-m.p[a+1],vz=m.p[c+2]-m.p[a+2];let tx=uy*vz-uz*vy,ty=uz*vx-ux*vz,tz=ux*vy-uy*vx;if(tx*nx+ty*ny+tz*nz<0){tx=-tx;ty=-ty;tz=-tz}if(Math.hypot(tx,ty,tz)>1e-8){nx=tx;ny=ty;nz=tz}}
  const wx=nx*co+nz*si,wz=-nx*si+nz*co;shade[k/3]=.63+.37*Math.max(0,(-.35*wx+ny+.45*wz)/(Math.hypot(nx,ny,nz)*1.16||1));}
  return {...m,p,shade,projected:new Float32Array(p.length)}});
 return {id,origin,placement:chosen,meshes,minY:Math.min(...meshes.map(m=>{let y=Infinity;for(let j=1;j<m.p.length;j+=3)y=Math.min(y,m.p[j]);return y}))};
}
const military=[placeMilitary(militaryGroups[0],guard,2),placeMilitary(militaryGroups[1],guard2,4)];
window.B2MilitarySecurityAudit=()=>military.map(m=>({id:m.id,origin:m.origin,placement:m.placement,minY:m.minY,triangles:m.meshes.reduce((n,g)=>n+g.f.length/3,0)}));
function drawMilitary(body){
 const o=body.placement,d=Math.hypot(o.x-px*CELL,o.z-pz*CELL);if(d>17)return;
 const co=Math.cos(ang),si=Math.sin(ang),ct=Math.cos(pitch),st=Math.sin(pitch),cx=px*CELL,cz=pz*CELL;
 if((o.x-cx)*co+(o.z-cz)*si < -1.5)return;
 const L=lightAt(body.id===7?main:security,o.x,.2,o.z),rgb=L.rgb.map((v,k)=>Math.max(.13,v-(breachFlickerState?0:.9)*L.fl[k]));for(const [i,r,g,b] of L.local){const loss=unstableFixtures[i].loss;rgb[0]-=r*loss;rgb[1]-=g*loss;rgb[2]-=b*loss}
 for(const m of body.meshes){
  const p=m.p,v=m.projected,uv=m.u,idx=m.f,tex=m.tex;
  for(let j=0;j<p.length;j+=3){const dx=p[j]-cx,dz=p[j+2]-cz,dy=p[j+1]-1.68,fw=dx*co+dz*si,D=fw*ct+dy*st;if(D<.055){v[j+2]=0;continue}const iz=1/D;v[j]=VW/2+(-dx*si+dz*co)*proj*iz;v[j+1]=VH/2-(dy*ct-fw*st)*VH*iz;v[j+2]=iz}
  for(let k=0;k<idx.length;k+=3){const ia=idx[k],ib=idx[k+1],ic=idx[k+2],a=ia*3,b=ib*3,c=ic*3,az=v[a+2],bz=v[b+2],cz1=v[c+2];if(!az||!bz||!cz1)continue;
   const ax=v[a],ay=v[a+1],bx=v[b],by=v[b+1],cx1=v[c],cy=v[c+1],x0=Math.max(0,Math.floor(Math.min(ax,bx,cx1))),x1=Math.min(VW-1,Math.ceil(Math.max(ax,bx,cx1))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(VH-1,Math.ceil(Math.max(ay,by,cy)));if(x0>x1||y0>y1)continue;
   const det=(bx-ax)*(cy-ay)-(cx1-ax)*(by-ay);if(Math.abs(det)<.001)continue;
   const au=uv[ia*2]*az,av=uv[ia*2+1]*az,bu=uv[ib*2]*bz,bv=uv[ib*2+1]*bz,cu=uv[ic*2]*cz1,cv=uv[ic*2+1]*cz1,shade=m.shade[k/3]*Math.max(.76,1-d*.008);
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const u=((x+.5-ax)*(cy-ay)-(y+.5-ay)*(cx1-ax))/det,w=((bx-ax)*(y+.5-ay)-(by-ay)*(x+.5-ax))/det,t=1-u-w;if(Math.min(u,w,t)<-.00001)continue;const z=1/(t*az+u*bz+w*cz1),i=y*VW+x;if(z>=actorDepth[i])continue;const tx=Math.floor((t*au+u*bu+w*cu)*z*256)&255,ty=Math.floor((t*av+u*bv+w*cv)*z*256)&255,j=(ty*256+tx)*4,q=i*4;
    actorDepth[i]=z;mask[i]=body.id;faceMask[i]=-1;pix[q]=tex[j]*shade*Math.max(.13,rgb[0]);pix[q+1]=tex[j+1]*shade*Math.max(.13,rgb[1]);pix[q+2]=tex[j+2]*shade*Math.max(.13,rgb[2]);
   }
  }
 }
}
function boxTriangles(x,y,z,w,h,d,c){let a=w/2,b=h/2,k=d/2,v=[[x-a,y-b,z-k],[x+a,y-b,z-k],[x+a,y+b,z-k],[x-a,y+b,z-k],[x-a,y-b,z+k],[x+a,y-b,z+k],[x+a,y+b,z+k],[x-a,y+b,z+k]];return [[0,1,2,3],[4,5,6,7],[0,4,7,3],[1,5,6,2],[3,2,6,7],[0,1,5,4]].flatMap((ids,i)=>[[0,1,2],[0,2,3]].map(q=>({p:q.map(j=>v[ids[j]]),c:c.map(v=>v*(i===4?1:.76)),n:[0,1,0]})))}
// D06.2G.1 v5: stylized floor pickup, visual-only mesh, not a functional firearm model.
// Artwork coordinates are arbitrary normalized silhouette units; deliberately exaggerated for 320x200 readability.
const gunTris=(()=>{
 const out=[],S=.0064;
 const point=(p,h)=>[(p[0]-44)*S,h,(p[1]-29)*S];
 function tri(a,b,c,col){out.push({p:[a,b,c],c:col,n:[0,1,0]})}
 // Each polygon is a convex decorative patch. Open space in the silhouette stays open.
 function patch(poly,low,high,top,edge){
  for(let i=1;i<poly.length-1;i++){tri(point(poly[0],high),point(poly[i],high),point(poly[i+1],high),top);tri(point(poly[0],low),point(poly[i+1],low),point(poly[i],low),edge)}
  for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length],k=i%2?.83:1,c=edge.map(v=>v*k);tri(point(a,low),point(b,low),point(b,high),c);tri(point(a,low),point(b,high),point(a,high),c)}
 }
 // Broad upper silhouette; a contrasting slim highlight keeps it legible in dim B2.
 patch([[9,8],[83,8],[88,12],[88,23],[10,23],[5,18]],.006,.068,[87,90,94],[37,40,44]);
 patch([[10,10],[83,10],[85,12],[11,12]],.069,.071,[139,142,144],[70,72,76]);
 patch([[9,24],[77,24],[77,29],[32,32],[10,28]],.008,.052,[57,60,63],[30,32,35]);
 // Distinct angled dark grip and base; no rectangular lump underneath the main silhouette.
 patch([[12,25],[32,27],[36,36],[23,62],[4,57]],.005,.064,[71,60,53],[31,29,27]);
 patch([[14,30],[29,31],[29,37],[20,56],[9,53]],.065,.067,[92,77,64],[44,40,35]);
 patch([[4,57],[23,62],[22,66],[1,61]],.006,.061,[101,103,104],[43,45,47]);
 // Open decorative loop; separate rim strips leave the tile visible through it.
 patch([[32,30],[38,30],[40,37],[36,40]],.009,.052,[77,79,82],[31,33,35]);
 patch([[36,40],[40,37],[52,37],[56,42],[38,45]],.009,.052,[100,101,102],[36,37,39]);
 patch([[52,37],[56,29],[62,29],[60,38],[56,42]],.009,.052,[80,82,85],[32,34,36]);
 patch([[43,30],[47,30],[47,34],[49,36],[45,37],[42,34]],.012,.045,[109,109,107],[40,42,44]);
 // Tiny painted accent patches, solely for retro surface readability.
 for(let x=13;x<29;x+=4)patch([[x,13],[x+1.5,13],[x+1.5,21],[x,21]],.069,.071,[49,51,55],[42,43,46]);
 for(let y=35;y<52;y+=4)patch([[13-(y-35)*.34,y],[24-(y-35)*.34,y+1],[23-(y-35)*.34,y+2],[12-(y-35)*.34,y+1]],.068,.070,[63,53,46],[48,41,36]);
 return out;
})();
function project(x,y,z){let dx=x-px*CELL,dz=z-pz*CELL,dy=y-1.68,forward=dx*Math.cos(ang)+dz*Math.sin(ang),D=forward*Math.cos(pitch)+dy*Math.sin(pitch);if(D<.07)return null;return [VW/2+(-dx*Math.sin(ang)+dz*Math.cos(ang))*proj/D,VH/2-(dy*Math.cos(pitch)-forward*Math.sin(pitch))*VH/D,1/D]}
function triangle(a,b,c,col,id){if(!a||!b||!c)return;let det=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(Math.abs(det)<.001)return;let x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(VW-1,Math.ceil(Math.max(a[0],b[0],c[0]))),y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(VH-1,Math.ceil(Math.max(a[1],b[1],c[1])));for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let u=((x+.5-a[0])*(c[1]-a[1])-(y+.5-a[1])*(c[0]-a[0]))/det,v=((b[0]-a[0])*(y+.5-a[1])-(b[1]-a[1])*(x+.5-a[0]))/det,w=1-u-v;if(Math.min(u,v,w)<0)continue;let d=1/(w*a[2]+u*b[2]+v*c[2]),i=y*VW+x;if(d>=actorDepth[i])continue;actorDepth[i]=d;mask[i]=id;faceMask[i]=id===1||id>=30?activeFace:-1;let j=i*4;
 pix[j]=col[0];pix[j+1]=col[1];pix[j+2]=col[2]}}
function actor(tris,o,tilt,id){let d=Math.hypot(o.x-px*CELL,o.z-pz*CELL);if(d>22)return;let co=Math.cos(o.yaw||0),si=Math.sin(o.yaw||0),ct=Math.cos(tilt),st=Math.sin(tilt),base=tilt>.1?.22:.015;let light=Math.max(.32,.79-d*.013);for(let ti=0;ti<tris.length;ti++){let t=tris[ti];activeFace=id===1?ti:-1;let a=t.p.map(([x,y,z])=>{let yy=y*ct-z*st,zz=y*st+z*ct;return project(o.x+x*co+zz*si,Math.max(.025,yy+base),o.z-x*si+zz*co)});let shade=light*(.8+.2*Math.max(0,t.n?.[1]||0));const col=id===1&&hitMarks.has(ti)?t.c.map((v,k)=>v*.42+[81,22,109][k]*.58):t.c;triangle(...a,col.map(v=>v*shade),id)}}
const pickupAlpha=new Float32Array(VW*VH);
function pistolOutline(){
 if(picked||!near(pickup,5.5))return;
 pickupAlpha.fill(0);const focus=target(VW/2,VH/2)===3;
 for(let y=1;y<VH-1;y++)for(let x=1;x<VW-1;x++){let i=y*VW+x;if(mask[i]!==3||[i-1,i+1,i-VW,i+VW].every(j=>mask[j]===3))continue;
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){let xx=x+dx,yy=y+dy,d=Math.hypot(dx,dy);if(xx<0||xx>=VW||yy<0||yy>=VH||d>2.25)continue;let j=yy*VW+xx;if(d>0&&(mask[j]===3||actorDepth[j]<actorDepth[i]-.12))continue;
 pickupAlpha[j]=Math.max(pickupAlpha[j],d===0?(focus?.98:.88):d<=1.45?.43:.15);}}
 for(let i=0;i<pickupAlpha.length;i++)if(pickupAlpha[i]){let j=i*4,a=pickupAlpha[i];pix[j]=pix[j]*(1-a)+255*a;pix[j+1]=pix[j+1]*(1-a)+220*a;pix[j+2]=pix[j+2]*(1-a)+148*a;}
}
const approved=window.B2ApprovedPatientV81;let approvedCache=null,approvedKey='',bindCenters=[];
function approvedMesh(pose,key,ground=false){if(key===approvedKey&&approvedCache)return approvedCache;const groups=approved.rig.deform(pose,0,0).filter(g=>!g.name.startsWith('rear_hip_'));let floor=Infinity;if(ground)for(const g of groups)for(let i=1;i<g.positions.length;i+=3)floor=Math.min(floor,g.positions[i]);else floor=0;const out=[],centers=[];for(const g of groups)for(let i=0;i<g.indices.length;i+=3){const ids=Array.from(g.indices.slice(i,i+3)),p=ids.map(j=>[g.positions[j*3],g.positions[j*3+1]-floor,g.positions[j*3+2]]),c=[0,1,2].map(k=>ids.reduce((v,j)=>v+g.colors[j][k],0)/3),n=[0,1,2].map(k=>ids.reduce((v,j)=>v+g.normals[j*3+k],0)/3);out.push({p,c,n});centers.push([0,1,2].map(k=>ids.reduce((v,j)=>v+g.bindPositions[j*3+k],0)/3));}bindCenters=centers;approvedKey=key;approvedCache=out;return out;}
function drawActors(){actorDepth.set(depth);mask.fill(0);faceMask.fill(-1);drawMilitary(military[0]);drawMilitary(military[1]);if(cut){const t=Math.max(0,Math.min(RecoveryMotion.duration,(performance.now()-patient.at)/1000)),frame=Math.floor(t*12);actor(approvedMesh(RecoveryMotion.sample(frame/12),'rise'+frame,true),patient,0,1);}else if(patient.state==='hostile'&&patient.swing){
  const frame=Math.max(0,Math.min(15,Math.floor((performance.now()-patient.swing)*.016)))
  actor(approvedMesh(RecoveryMotion.swipe(frame/16),'swipe'+frame),patient,0,1)
 }else actor(approvedMesh({},'rest'),patient,patient.tilt,1);if(!picked)actor(gunTris,{...pickup,yaw:.4},0,3);if(!cut)field?.draw();if(!field?.state.veteran)pistolOutline();ctx.putImageData(im,0,0)}
function markHit(x,y){let best=-1,dist=Infinity;for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){let xx=Math.floor(x)+dx,yy=Math.floor(y)+dy;if(xx<0||yy<0||xx>=VW||yy>=VH)continue;let f=faceMask[yy*VW+xx],d=dx*dx+dy*dy;if(f>=0&&d<dist){best=f;dist=d}}if(best<0||!bindCenters[best])return;const p=bindCenters[best];for(let i=0;i<bindCenters.length;i++){const q=bindCenters[i];if(Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2])<.065)hitMarks.add(i);}hitMarks.add(best);}

function target(x,y){let i=Math.floor(y)*VW+Math.floor(x);return x>=0&&x<VW&&y>=0&&y<VH?mask[i]:0}
function near(o,d=1.9){return Math.hypot(o.x-px*CELL,o.z-pz*CELL)<=d}
let riseBuffer=null,riseLoad=null,riseSerial=0,risePlayed=0,riseNode=null;
const patientCombatVoice=window.DUMBCombatFeedback.createPatientVoice({context:()=>{initAudio();return audioCtx},output:()=>output,bank:window.PatientCombatVoiceBank,position:()=>({dx:patient.x-px*CELL,dz:patient.z-pz*CELL,angle:ang}),muted:()=>muted});
function preloadRise(){try{initAudio();void patientCombatVoice.preload();if(!riseLoad)riseLoad=window.B2ReanimationVoice.decode(audioCtx).then(b=>riseBuffer=b).catch(e=>{riseLoad=null;console.warn(e)});if(audioCtx.state!=='running')audioCtx.resume().catch(()=>{});}catch(e){console.warn(e)}}
for(const event of ['pointerdown','touchstart','keydown'])document.addEventListener(event,preloadRise,{capture:true,passive:true});
function playRise(){let token=++riseSerial;preloadRise();const run=()=>{if(token!==riseSerial||!armed||!riseBuffer||audioCtx.state!=='running')return;const src=audioCtx.createBufferSource(),gain=audioCtx.createGain();src.buffer=riseBuffer;gain.gain.value=.85;src.connect(gain);gain.connect(output);riseNode=src;src.start();risePlayed++;};if(riseBuffer&&audioCtx.state==='running')run();else if(audioCtx)Promise.all([riseLoad,audioCtx.resume()]).then(run).catch(console.warn)}
const cutControls=['move','look','useButton','crosshair','handLayer'].map(id=>document.getElementById(id)).filter(Boolean);
function cutVisibility(active){for(const el of cutControls)el.style.visibility=active?'hidden':'';rookieCanvas.style.visibility=active?'hidden':'';rookiePrompt.style.visibility=active?'hidden':''}
function beginCut(){const now=performance.now();let choices=[[13.45,65.8],[13.6,63.4],[15.0,67.0],[px*CELL,pz*CELL]];let camera=choices.find(([x,z])=>pass(x/CELL,z/CELL)&&lineClear(x,z))||choices[choices.length-1];cut={start:now,duration:4000,x:camera[0]/CELL,z:camera[1]/CELL,frankView:[px,pz,ang,pitch]};patient.state='rising';patient.at=now+240;resetSticks();cutVisibility(true);playRise()}
function endCut(){const frankView=cut.frankView;cut=null;patient.x+=Math.sin(patient.yaw)*RecoveryMotion.offset;patient.z+=Math.cos(patient.yaw)*RecoveryMotion.offset;patient.tilt=0;patient.state='hostile';patient.lastAttack=performance.now();[px,pz,ang,pitch]=frankView;resetSticks();cutVisibility(false);render()}
function acquire(){if(picked)return;picked=true;armed=true;hud();playPickupClick();say('PISTOL ACQUIRED');beginCut();render()}
let patientHits=0;
function damagePatient(amount,x,y,mark=false){if(patient.state!=='hostile'||patient.hp<=0)return false;const now=performance.now();patient.hp=Math.max(0,patient.hp-amount);window.wingHit(1,amount,patient.hp);patientHits++;if(mark)markHit(x,y);if(!patient.hp){patientCombatVoice.play(true);patient.state='falling';patient.at=now;patient.fromTilt=patient.tilt;say('PATIENT NEUTRALIZED')}else{patient.hitAt=now;if(patientHits===1||patientHits===3)patientCombatVoice.play(false)}return true;}
function punch(now,x,y){if(now-punchAt<550)return false;punchAt=now;punchSide=1-punchSide;if(near(patient,1.45)&&target(x,y)===1)damagePatient(10,x,y);
else if(field){field.hit(field.aim(x,y,field.state.veteran?0:5),10);field.noise(2.8)}render();return true;}
let savedDialogueWeapon=null;
function syncDialogueWeapon(){
 const locked=field?.clive.busy||field?.piper.busy||field?.sarah.busy||!!window.B2BriefingRuntime?.locked();
 if(locked&&savedDialogueWeapon===null){savedDialogueWeapon=armed;armed=false;shotAt=punchAt=-Infinity;if(reloadAt||reloading){cancelReloadAudio();reloadAt=0;reloading=releaseOn=magAnimating=false;emptySelected=rounds===0;}fxActive=true;hud();}
 else if(!locked&&savedDialogueWeapon!==null){armed=savedDialogueWeapon&&picked;savedDialogueWeapon=null;shotAt=punchAt=-Infinity;fxActive=true;hud();}
 return locked;
}
function toggleWeapon(){if(blockedInput()||!picked||cut||!health||reloadAt||reloading||pendingUse||signReading||activeTerminal!==null||window.B2BriefingRuntime?.locked())return false;armed=!armed;shotAt=-Infinity;punchAt=-Infinity;hud();render();return true;}
const weaponToggle=document.getElementById('weaponName');weaponToggle.style.pointerEvents='auto';weaponToggle.style.cursor='pointer';weaponToggle.setAttribute('role','button');weaponToggle.title='Tap to equip or stow';weaponToggle.tabIndex=0;weaponToggle.addEventListener('click',toggleWeapon);weaponToggle.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleWeapon()}});document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='h'&&!e.repeat)toggleWeapon()});
function shoot(x,y,fromTap){let now=performance.now(),hit=patient.hp>0&&patient.state==='hostile'&&!!window.DUMBCombatFeedback.aim(mask,VW,VH,x,y,1,fromTap||field?.state.veteran?0:5);
const other=field?.aim(x,y,fromTap||field.state.veteran?0:6);
if(target(x,y)===6||target(x,y)===5||blockedInput()||window.B2BriefingRuntime?.locked()||cut||!armed||health<=0||reloadAt||!ready||now-shotAt<155||pendingUse||signReading||activeTerminal!==null)return false;if(fromTap&&!hit&&!other)return false;if(rounds<=0){reload();return false}rounds--;shotAt=now;playShot();drawShot(0);field?.noise(14);if(other){field.hit(other,20);render()}else if(hit){damagePatient(20,x,y,true);render();}hud();if(!rounds){emptySelected=true;fxActive=true;if(reserve)reload()}return true}
function reload(){if(!blockedInput()&&!window.B2BriefingRuntime?.locked()&&!cut&&armed&&health>0&&rounds<15&&reserve>0&&!reloadAt&&!reloading&&ready&&releaseArtReady&&freshReady&&insertReady&&!pendingUse&&!signReading&&activeTerminal===null){reloadAt=Math.max(performance.now(),shotAt+155);say('RELOADING');return true}return false}
function beginReload(now){reloading=true;releaseAt=now;releaseSpeed=1;releaseOn=magAnimating=true;emptySelected=true;shotAt=-Infinity;fxActive=false;drawRelease(now);startReloadAudio()}
function finishReload(){let n=Math.min(15-rounds,reserve);rounds+=n;reserve-=n;reloadAt=0;reloading=false;releaseOn=magAnimating=false;emptySelected=rounds===0;fxActive=true;hud();say('RELOAD COMPLETE')}
const reloadSlot=document.getElementById('inv0');reloadSlot.style.pointerEvents='auto';reloadSlot.style.touchAction='manipulation';reloadSlot.setAttribute('role','button');reloadSlot.setAttribute('aria-label','Tap reserve ammunition to reload');reloadSlot.tabIndex=0;
let reloadTouch=-Infinity;
reloadSlot.addEventListener('touchstart',e=>{e.preventDefault();e.stopPropagation();reloadTouch=performance.now();reload()},{passive:false});
reloadSlot.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(performance.now()-reloadTouch>800)reload()});
reloadSlot.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();reload()}});
document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='r'&&armed&&!e.repeat){e.preventDefault();e.stopImmediatePropagation();reload()}},true);
requestAction=function(now=performance.now(),x=VW/2,y=VH/2){if(blockedInput()||cut||!health||window.B2BriefingRuntime?.locked()||!window.B2BriefingRuntime?.ready)return false;let id=target(x,y);if(signReading||activeTerminal!==null||pendingUse)return oldAction(now,x,y);if(field?.clive.interact()||field?.piper.interact()||field?.sarah.interact())return true;if(id===6||id===5)return false;if(id>=10)return armed?shoot(x,y,false):punch(now,x,y);if(id===3&&!picked&&near(pickup)){acquire();return true}if((id===2&&near(guard))||(id===4&&near(guard2))){say('SECURITY OFFICER — DECEASED');return true}if(id===1){if(!armed&&patient.state==='dormant'&&near(patient,2.6)){say('NO RESPONSE');return true}if(armed)return shoot(x,y,false);if(patient.state==='hostile')return punch(now,x,y)}if(traceTarget(x,y))return oldAction(now,x,y);if(armed&&x===VW/2&&y===VH/2)return shoot(x,y,false);if(!armed&&x===VW/2&&y===VH/2)return punch(now,x,y);return false};
refreshAction=function(){oldRefresh();let id=target(VW/2,VH/2),interact=field?.clive.near()||field?.piper.near()||field?.sarah.near()||(id===3&&near(pickup)&&!picked)||(id===2&&near(guard))||(id===4&&near(guard2))||(id===1&&!armed&&patient.state==='dormant'&&near(patient,2.6));if(interact||armed&&(id>=10||!traceTarget())){let mode=interact?'interact':'armed';if(displayedAction!==mode){displayedAction=mode;useButton.innerHTML=actionIcons[mode];useButton.title=interact?'Interact':'Fire';useButton.setAttribute('aria-label',useButton.title)}useButton.setAttribute('data-ready','true')}};
const oldRookieRefresh=rookieRefresh;
rookieRefresh=function(now){oldRookieRefresh(now);if(armed&&(target(VW/2,VH/2)===1||target(VW/2,VH/2)>=10)){rookiePrompt.hidden=true;return}if(!cut&&!picked&&!pendingUse&&!signReading&&activeTerminal===null&&target(VW/2,VH/2)===3&&near(pickup)){rookiePrompt.hidden=false;rookiePrompt.textContent='PICK UP PISTOL'}};
// Reuse the unobstructed scene when only patients have moved. The level loop
// still rebuilds on camera, door, briefing and lighting changes.
const background=new Uint8ClampedArray(pix.length)
let cached=false
render=function(){syncDialogueWeapon();if(!cut){oldRender();background.set(pix);cached=true;drawActors();refreshAction();return}
const save=[px,pz,ang,pitch];try{px=cut.x;pz=cut.z;const dx=patient.x-px*CELL,dz=patient.z-pz*CELL;ang=Math.atan2(dz,dx);const t=Math.max(0,(performance.now()-patient.at)/1000),up=Math.min(1,t/RecoveryMotion.duration);pitch=Math.atan2(.42+.62*up-1.68,Math.max(.2,Math.hypot(dx,dz)));oldRender();drawActors()}finally{[px,pz,ang,pitch]=save}};
function lineClear(x,z){let dx=x-patient.x,dz=z-patient.z,d=Math.hypot(dx,dz);for(let k=.2;k<d;k+=.2){let xx=(patient.x+dx*k/d)/CELL,zz=(patient.z+dz*k/d)/CELL;if(!get(xx,zz)||doorBlocked(xx,zz)||furnishingBlocked(xx,zz))return false}return true}
let lastWorldDraw=0;
tick=function(dt){let now=performance.now();if(field?.state.paused||syncDialogueWeapon()||!window.B2BriefingRuntime?.ready)return;
if(field?.state.observer){oldTick(dt);return}
if(cut){resetSticks();let u=Math.max(0,Math.min(1,(now-patient.at)/(RecoveryMotion.duration*1000)));patient.tilt=Math.PI/2;if(now-cut.start>=cut.duration){endCut();return}if(now-lastWorldDraw>65){lastWorldDraw=now;render()}return}oldTick(dt);if(noticeAt&&now>noticeAt){noticeAt=0;notice.style.display='none'}if(ready&&armed){layout();if(reloadAt&&!reloading&&now>=reloadAt)beginReload(now);if(reloading)drawRelease(now);else drawShot(now-shotAt);if(!rounds&&reserve&&!reloadAt&&!reloading)reload()}if(!picked&&near(pickup,.60))acquire();if(pendingUse||signReading||activeTerminal!==null||!health)return;
let changed=false;if(patient.state==='rising'){patient.tilt=Math.PI/2*(1-Math.min(1,(now-patient.at)/1250));changed=true;if(!patient.tilt)patient.state='hostile'}
if(patient.state==='hostile'){
 const dx=px*CELL-patient.x,dz=pz*CELL-patient.z,d=Math.hypot(dx,dz)
 if(patient.swing){
  const t=now-patient.swing
  if(t>=490&&!patient.swung){
   patient.swung=true
   if(d<1.5&&dx*Math.sin(patient.yaw)+dz*Math.cos(patient.yaw)>.45*d&&lineClear(px*CELL,pz*CELL)){
    health=Math.max(0,health-12);hud();field?.damage()
   }
  }
  if(t>=940)patient.swing=0
  changed=true
 }else{
  patient.yaw=Math.atan2(dx,dz)
  if(d<=1.28&&now-patient.lastAttack>1350&&lineClear(px*CELL,pz*CELL)){
   patient.swing=patient.lastAttack=now;patient.swung=false;changed=true
  }else if(d>1.0&&lineClear(px*CELL,pz*CELL)){
   const x=patient.x+dx/d*dt*1.4,z=patient.z+dz/d*dt*1.4
   if(pass(x/CELL,z/CELL)){patient.x=x;patient.z=z;changed=true}
  }
 }
}
if(patient.state==='falling'){patient.tilt=patient.fromTilt+(Math.PI/2-patient.fromTilt)*Math.min(1,(now-patient.at)/650);changed=true;if(now-patient.at>=650)patient.state='dead'}
if(changed&&now-lastWorldDraw>90){lastWorldDraw=now;render()}};
reset=function(){if(window.B2BriefingRuntime?.locked())return;savedDialogueWeapon=null;patientHits=0;hitMarks.clear();picked=false;punchAt=-Infinity;punchSide=0;patientCombatVoice.reset();cut=null;cutVisibility(false);riseSerial++;if(riseNode)try{riseNode.stop()}catch(e){};cancelReloadAudio();reloading=releaseOn=magAnimating=emptySelected=false;shotAt=-Infinity;fxActive=true;drawShot(-1);armed=false;rounds=15;reserve=30;health=100;reloadAt=0;Object.assign(patient,{x:16.5,z:64.6,yaw:Math.PI,tilt:Math.PI/2,hp:100,state:'dormant',at:0,lastAttack:0});notice.style.display='none';hud();oldReset()};
window.FrankHUDCheckpointView=()=>{syncDialogueWeapon();const film=field?.clive.busy||window.B2BriefingRuntime.locked(),draw=field?.clive.drawWeapon
 return ({cinematic:film,down:film&&!draw,armed:film?!!savedDialogueWeapon:armed,shotAt,punchAt,punchSide,reloading,releaseAt,cut:!!cut||!!field?.piper.busy||!!field?.sarah.busy,health,ready,played});};
const checkpointTick=tick
tick=function(dt){
 const x=px,z=pz,u=ang,v=pitch
 if(field?.clive.busy){syncDialogueWeapon();return}
 if(field?.piper.busy){field.piper.update(dt);render();return}
 if(field?.sarah.busy){field.sarah.update(dt);render();return}
 checkpointTick(dt)
 if(!field?.clive.riding&&field?.step(dt)&&x===px&&z===pz&&u===ang&&v===pitch){
  if(!cached||cut||pz>42)render()
  else{pix.set(background);drawActors();refreshAction()}
 }
}

// D06.4C.3A approved 28x40 transparent pickup.
let magazinePixels
const art=new Image()
art.onload=()=>{
 const c=document.createElement('canvas');c.width=28;c.height=40
 const cx=c.getContext('2d');cx.drawImage(art,0,0)
 magazinePixels=cx.getImageData(0,0,28,40).data
}
art.src='data:image/webp;base64,UklGRsIFAABXRUJQVlA4TLUFAAAvG8AJEA0oattImrTPDn/CsyeDiP5PAEBSg17VykFfAUcMa8AokiRFGR0rYP3rxNcxWGDTRpIkQ1gIxR/cvhdeICBJ7P/n6P8EAJtFbAaIKn+NTABQh/XB38APYHl4DAiAJMkNASAoaNuGcfnD3oUQERPgPULqKZ0Vcm3bOrZnv/hs29/P2LZV2klno2bLWzB6p7RT2bbz+UFw3i+5BImRJCmS5NkDu/fM+gvIjFMpybZt1U7mPvffnwR36H9DaAEld6i5E0/e+0dAUOT/aBNAS5IkRZJlHlldy8zMn7x7/1MwM3Nzd2aG74NDGEjbJr1/zZ/Dtm0Dicr+E9/dvyNBwL9HawEOQIUqQMD/DNc1/ED/REcmhi9tZy1CJToNBGouwdVShiwmTF/Dh/K51IWARYt1NWYiMkTQnI/roUUpLOpt3/Cu8UN7uC6VnNMzYIY+/4ddmaYYrCWKpjonOxBa5MuPmZ7mD/bmKfN+oeW6q9d56uvT8vHxLTtftiWdtmRjmiHcZhSpvYka+osijrviyXkhfvuj/41Fb85p/w+YW279fORWbsjeD30+SuSKpY05E4FCRS+zFToWtwRTzlldyKRvl/q9fGXMi6eya9L+3WD9d8P9+yc1q9r7R15+2+fNqUSZO4wZgoXy10tW6aWc0m5tq2/i67XP//SHHi/eCTr1vAs9O9o12U2OvXi/H4r+2hlf1mea3dKtEWmjetbzU75kOD2rOzPYz0P+84suj58wnz+V5oaO6w51X13ZuP/5Ov8MO2zty9bWNa22Ma6lR8Ng8PS9cSxN7ovAcWj4y0+GPX4svn/h+H1DLeHAvRnevRvebFP7/cRmBxYqfYceja4lXsIgnOOe2rDEYdiffTHx3VPt65CtrW4j8/9cQ7y8/3T794FPj+779J/ccW5t94xRWkrX0jqEAforztXSIzEqw95ZyPtfPR9/ZjlPVFfoVt79J7WYbVT/TQ9d9/Djvt6NlaYBjZbS2WgtkTYCyLYf33AmfqZERamTeV3acY9dSiiJM108uFrrbIn9XccmNQkFANlSjyp2rWUNagrsoOEdJgKOFxkQSl3s3A4rZYAKBKiW6YeXcIB2u8WiAWDAMMRWKaVcn9WGYglICIAIL3vKmBLSzLgvTG1KQmM6CaBo7xJfsFuDusB413bsTWwvX/SO+7Ugwd7zJFsGRbm8GQyEUAKSiV3cszIDG0btSYB1ObtQtvkzYlvNhFUGKyDC1OolkiSUDJpmw15NtiRjAACDEAUgRW5H7Dcz6uzaJrQwqUJhSwJpAEjRFFDItZO1Es5Qw+SsI2xioYaoAkgD6ABvMR4RaPMkPVPKhFyAGECwsoYAEebVTmKUsKksbcCUGtvuDWSYAwCSCABpwvU5aLn/T3kbbBKHwohoM6tAG4AF6kAhtBnVazVRwQhjYwBLKqKWDUAANIQiMkqaZYIFTeMIJdDYGFGtmlxQ0GIOtO/faq1nsmmAiTam1EyVMOQLTBeICLIoTqyWDjVGJBWG0VRLrDRtGMgAcrCdBSYBAqTXrEJgJNFTZWcHAUXdmtP2m+UsKiZgsGIT2z09M1IekCVrqgQTICbKrbExtxEn6QiBmjq9hFS1U5fLVfiqCbBlJUd0YgXBYhaliAXbZjPNVhSu1jXZBJ8dAACi0zPBxK2Z5zWHCM3Nk1USG+vtSadpKrqq3Rn0XN81swIAIT1P2MU7Q9iwKYYZEVE7Vm1pXzTNsI6wJ+I3v2cTBbADALyR1Zamzdx58L/GH7bAbMsSHhIwx297KfqlH6siYikaAACyhBIisLZC8HZWoF90hDBGdr6W80sVCMGKOkAAoITWhKXxFsOQQgwpiwBDGCVqr5oLAbXAIRsgAAA0JBVPotomCQBhAQhwNCd0phJLtjUgAfwNkmp7scIRlgwQ/G86oRVdAiDAUGGRAtrAwpDMAJKZH6xpgDEA'
window.installB2V5=async boot=>{
 field=await boot({
  captureGuard:()=>({...patient}),restoreGuard(q){Object.assign(patient,q);cut=null;cached=false;render()},
  magazine(o,rookie){
   const q=project(o.x,.31,o.z),data=magazinePixels;if(!q||!data)return
   const h=Math.max(19,Math.min(97,Math.round(proj*.67*q[2]))),w=Math.round(h*.7),d=1/q[2]
   const x0=Math.round(q[0]-w*.5),y0=Math.round(q[1]-h*.5)
   for(let y=Math.max(0,y0);y<Math.min(VH,y0+h);y++)for(let x=Math.max(0,x0);x<Math.min(VW,x0+w);x++){
    const k=y*VW+x;if(actorDepth[k]<d-.09)continue
    const u=Math.floor((x-x0)*28/w),v=Math.floor((y-y0)*40/h),i=(v*28+u)*4
    if(data[i+3]>100)pix.set(data.subarray(i,i+3),k*4)
    else if(rookie&&(data[i-109]>128||data[i+115]>128||u&&data[i-1]>128||u<27&&data[i+7]>128))pix.set([164,221,112],k*4)
    else continue
    actorDepth[k]=d;mask[k]=0
   }
  },
  mask,actorDepth,project,triangle,notice:say,faceMask,face(i){activeFace=i},
  officer(o,i){return placeMilitary(militaryGroups[i%2],o,7)},drawMilitary,
  stock:()=>({rounds,reserve,health,picked,armed}),
  grant(ammo,hp){reserve+=ammo;health=Math.min(100,health+hp);hud()},
  loadStock(q){cancelReloadAudio();reloading=releaseOn=magAnimating=false;reloadAt=0;rounds=q.rounds;reserve=q.reserve;health=q.health;picked=q.picked;armed=q.armed??picked;emptySelected=!rounds;hud()},health:()=>health,cut:()=>!!cut,
  unlock:unlockPickupAudio,audio:()=>[audioCtx,output],
  blocked:()=>!!(cut||!health||!window.B2BriefingRuntime.ready||window.B2BriefingRuntime.locked()||signReading||activeTerminal!==null),
  hurt(n){
   if(blockedInput()||cut||!health||window.B2BriefingRuntime.locked())return
   health=Math.max(0,health-n);window.wingDamage(n);hud();field.damage()
  },
  equip(){picked=armed=true;rounds=15;reserve=90;health=100;hud()},
  restore(){
   cancelReloadAudio();reloading=releaseOn=magAnimating=emptySelected=false;reloadAt=0;shotAt=-Infinity
   health=100;rounds=15;reserve=90;notice.style.display='none';hud()
  }
 })
 return true
}
window.checkpointReset=reset;window.checkpointStatus=()=>({armed,rounds,reserve,health,patient:patient.state,patientHP:patient.hp,patientHits,marks:hitMarks.size,picked,cinematic:!!cut,reloading,voicePlays:risePlayed,reloadAssets:releaseArtReady&&freshReady&&insertReady});window.checkpointJump=()=>{if(cut)return;px=12.5/CELL;pz=68.5/CELL;ang=-Math.PI/2;pitch=0;render()};hud();render();
})();