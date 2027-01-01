/* B1 completed survivor atlas loader — 2 clips, 120 retained frames; guard uses true geometry. */
window.B1_SURVIVOR_ATLAS_READY=(async()=>{
 const response=await fetch('b1_completed_survivors_asset_pack.json',{cache:'no-cache'});
 if(!response.ok)throw Error('Survivor atlas HTTP '+response.status);
 const pack=await response.json();
 if(pack.schema!=='DUMB-B1-SURVIVORS-1'||pack.tile!==256||pack.ppm!==112||pack.foot!==242||pack.angles.length!==12)throw Error('Unexpected survivor atlas format');
 const expected={maintenance:{idle:4},research:{rise:9}},bank={tile:pack.tile,ppm:pack.ppm,foot:pack.foot,angles:pack.angles,actors:{}};
 const canvas=document.createElement('canvas');canvas.width=canvas.height=pack.tile;
 const g=canvas.getContext('2d',{willReadFrequently:true});if(!g)throw Error('Survivor atlas canvas unavailable');let count=0;
 for(const [actor,clips] of Object.entries(expected)){
  bank.actors[actor]={};
  for(const [mode,n] of Object.entries(clips)){
   const item=pack.actors?.[actor]?.[mode];if(item?.count!==n)throw Error('Missing '+actor+'/'+mode);
   const image=new Image();await new Promise((ok,fail)=>{image.onload=ok;image.onerror=()=>fail(Error('Could not decode '+actor+'/'+mode));image.src=item.uri;});
   if(image.width!==pack.tile*12||image.height!==pack.tile*n)throw Error('Wrong atlas dimensions '+actor+'/'+mode);
   const views=pack.angles.map(()=>[]);
   for(let a=0;a<12;a++)for(let f=0;f<(actor==='maintenance'?1:n);f++){
    g.clearRect(0,0,pack.tile,pack.tile);g.drawImage(image,a*pack.tile,f*pack.tile,pack.tile,pack.tile,0,0,pack.tile,pack.tile);
    const p=g.getImageData(0,0,pack.tile,pack.tile).data;let x0=pack.tile,y0=pack.tile,x1=-1,y1=-1;
    for(let y=0;y<pack.tile;y++)for(let x=0;x<pack.tile;x++)if(p[(y*pack.tile+x)*4+3]>=128){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
    if(x1<x0||x0<=0||y0<=0||x1>=pack.tile-1||y1>=pack.tile-1)throw Error('Empty or clipped atlas '+actor+'/'+mode);
    const w=x1-x0+1,h=y1-y0+1,pixels=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++)pixels.set(p.subarray(((y0+y)*pack.tile+x0)*4,((y0+y)*pack.tile+x0+w)*4),y*w*4);
    views[a].push({w,h,ox:x0,oy:y0,p:pixels});count++;
   }
   bank.actors[actor][mode]={count:actor==='maintenance'?1:n,views};image.src='';
  }
 }
 if(count!==120)throw Error('Unexpected total frame count '+count);
 window.B1_COMPLETED_ATLAS=bank;return count;
})();