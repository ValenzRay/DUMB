/* FB-001: expose the approved V8 no-punching notice in the shared inspection view. */
(function(){
 "use strict";
 const key='sign_noPunching',source=furnitureTex[key],size=signTexSize;
 if(!source||source.length!==64*64*4||typeof inspectionArt==='undefined')return;
 const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
 const g=canvas.getContext('2d'),image=g.createImageData(size,size),out=image.data,scale=size/64;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=(Math.floor(y/scale)*64+Math.floor(x/scale))*4,j=(y*size+x)*4;
  out[j]=source[i];out[j+1]=source[i+1];out[j+2]=source[i+2];out[j+3]=source[i+3];
 }
 g.putImageData(image,0,0);inspectionArt[key]=canvas;
 window.FREEBUFF_B1_SIGN_READY=true;
})();
