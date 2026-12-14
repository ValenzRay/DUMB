/* Shared original B1 service elevator, 1 unit = 2.8m. */
const DumbLift=(()=>{
function rng(seed){let q=seed>>>0;return ()=>{q=(Math.imul(q,1664525)+1013904223)>>>0;return q/4294967296}}
function stainTexture(id,kind,seed,mode='pool'){
 let R=rng(seed),N=64,a=new Uint8ClampedArray(N*N*4),blobs=[],purple=kind==='purple',base=purple?[154,69,180]:[104,44,40],core=purple?[106,36,139]:[76,29,27];
 if(mode==='drop')blobs.push([.5,.5,.29,.33]);
 for(let i=0;i<(mode==='drop'?6:24);i++){let t=R()*Math.PI*2,r=R()*.22;blobs.push([.5+Math.cos(t)*r*(mode==='smear'?.48:1),.5+Math.sin(t)*r*(mode==='smear'?1.45:1),.035+R()*(mode==='drop'?.075:.14),.045+R()*(mode==='smear'?.23:.12)]);}
 for(let i=0;i<(mode==='drop'?4:13);i++)blobs.push([.10+R()*.80,.10+R()*.80,.012+R()*.026,.012+R()*.035]);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){let u=(x+.5)/N,v=(y+.5)/N,k=Infinity;for(let [cx,cy,rx,ry] of blobs)k=Math.min(k,((u-cx)/rx)**2+((v-cy)/ry)**2);let noise=R();if(k>1+noise*.22||u<.025||u>.975||v<.025||v>.975)continue;let p=(y*N+x)*4,m=Math.min(1,k*.68),shine=purple&&noise>.88?24:0;for(let j=0;j<3;j++)a[p+j]=Math.round(core[j]*(1-m)+base[j]*m+(noise-.5)*13+shine);a[p+3]=255;}
 return a;
}

function stamp(a,mask,cx,cy,w,h){for(let y=0;y<64;y++)for(let x=0;x<64;x++){let u=((x+.5)/64-cx)/w+.5,v=((y+.5)/64-cy)/h+.5;if(u<0||u>=1||v<0||v>=1)continue;let j=(Math.floor(v*64)*64+Math.floor(u*64))*4;if(mask[j+3])a.set(mask.subarray(j,j+4),(y*64+x)*4);}}
function paintDrops(a){for(let [x,y,w,h,seed] of [[12.35,82.05,.35,.42,104],[12.65,81.63,.23,.28,105]])stamp(a,stainTexture('drop','purple',seed,'drop'),(x-11.2)/2.8,(y-80.948)/2.8,w/2.8,h/2.8);}
function carpet(){
 const a=new Uint8ClampedArray(64*64*4);
 for(let y=0;y<64;y++)for(let x=0;x<64;x++){const i=(y*64+x)*4,n=((Math.imul(x+17,73856093)^Math.imul(y+53,19349663))>>>0)%27-13,grain=(x+y)%3===0?7:-2; a[i]=65+n+grain;a[i+1]=76+n+grain;a[i+2]=83+n+grain;a[i+3]=255;}paintDrops(a);return a;
}

function indicator(faceArt,name,floor,direction=''){
 faceArt(name,g=>{g.fillStyle='#66685f';g.fillRect(0,0,64,64);g.fillStyle='#a6a69a';g.fillRect(2,2,60,60);g.fillStyle='#191f1b';g.fillRect(6,8,52,48);g.fillStyle='#c7e19b';g.font='bold 34px monospace';g.textAlign='center';g.textBaseline='middle';g.fillText(floor,32,34,44);if(direction){g.font='10px monospace';g.fillText(direction,53,13);}});
}

function materials(faceArt,floor){
 faceArt('liftSteel',g=>{for(let x=0;x<64;x++){const v=155+Math.round(5*Math.sin(x*.15)+3*Math.sin(x*2.8));g.fillStyle='rgb('+v+','+(v+2)+','+(v+3)+')';g.fillRect(x,0,1,64);}g.fillStyle='#484c4b';g.fillRect(0,0,3,64);g.fillStyle='#c1c3bd';g.fillRect(3,0,1,64);g.fillStyle='#5c605e';g.fillRect(61,0,3,64);});
 faceArt('liftLeaf',g=>{for(let x=0;x<64;x++){const v=151+Math.round(8*Math.sin(x*Math.PI/64)+2*Math.sin(x*2.8));g.fillStyle='rgb('+v+','+(v+2)+','+(v+4)+')';g.fillRect(x,0,1,64);}g.fillStyle='#292e2d';g.fillRect(0,0,2,64);g.fillRect(62,0,2,64);g.fillStyle='#c6c7c0';g.fillRect(2,0,1,64);g.fillRect(61,0,1,64);g.fillStyle='#777b78';g.fillRect(0,0,64,1);g.fillRect(0,63,64,1);});
 faceArt('liftWall',g=>{g.fillStyle='#b2aa91';g.fillRect(0,0,64,64);for(let y=0;y<64;y++){g.fillStyle=y%3===0?'#b8b09a':'#afa890';g.fillRect(0,y,64,1);}g.fillStyle='#777b76';g.fillRect(0,36,64,28);g.fillStyle='#b7b9ad';g.fillRect(0,35,64,2);g.fillStyle='#424944';g.fillRect(0,61,64,3);g.fillRect(0,0,1,64);g.fillRect(63,0,1,64);});
 faceArt('liftRail',g=>{g.fillStyle='#686e69';g.fillRect(0,0,64,64);g.fillStyle='#c9ccc0';g.fillRect(0,3,64,18);g.fillStyle='#a2a8a0';g.fillRect(0,21,64,25);g.fillStyle='#515952';g.fillRect(0,46,64,18);});
 indicator(faceArt,'liftLandingDisplay',floor);indicator(faceArt,'liftCabinDisplay',floor);
 faceArt('liftPanelFace',g=>{g.fillStyle='#696e6a';g.fillRect(0,0,64,64);g.fillStyle='#161c18';g.fillRect(7,5,50,19);g.fillStyle='#b6d68b';g.font='bold 13px monospace';g.fillText(floor,21,19);for(const [y,label] of [[30,'B1'],[47,'B2']]){g.fillStyle='#292e2b';g.fillRect(16,y,32,13);g.fillStyle='#e4dfc8';g.font='10px monospace';g.fillText(label,25,y+10);}});
 faceArt('liftLight',g=>{g.fillStyle='#e2e4cf';g.fillRect(0,0,64,64);});

faceArt('liftWallStained',g=>{g.fillStyle='#b2aa91';g.fillRect(0,0,64,64);for(let y=0;y<64;y++){g.fillStyle=y%3===0?'#b8b09a':'#afa890';g.fillRect(0,y,64,1);}g.fillStyle='#777b76';g.fillRect(0,36,64,28);g.fillStyle='#b7b9ad';g.fillRect(0,35,64,2);g.fillStyle='#424944';g.fillRect(0,61,64,3);g.fillRect(0,0,1,64);g.fillRect(63,0,1,64);let im=g.getImageData(0,0,64,64);stamp(im.data,stainTexture('wall','purple',101,'smear'),.5,1-1.23/2.8,.38/(.283*2.8),.80/2.8);g.putImageData(im,0,0);});
}
function trim(liftBox){ // cabin trim and recessed back control plate
 for(let i=0;i<3;i++){const a=20.09+i*.283,b=a+.283;liftBox(17.015,a,0,17.055,b,1,'liftWall');liftBox(17.945,a,0,17.985,b,1,i===1?'liftWallStained':'liftWall');}
 for(let i=0;i<3;i++)liftBox(17.05+i*.30,20.94,0,17.35+i*.30,20.99,1,'liftWall');
 liftBox(17.055,20.14,.34,17.078,20.88,.38,'liftRail');liftBox(17.922,20.14,.34,17.945,20.88,.38,'liftRail');liftBox(17.10,20.91,.34,17.90,20.94,.38,'liftRail');
 liftBox(17.12,20.16,.955,17.88,20.84,.974,'liftSteel');
 liftBox(17.18,20.22,.945,17.82,20.78,.957,'liftLight');
 liftBox(17.59,20.91,.36,17.75,20.94,.67,'metal',{2:'liftPanelFace'});
}
return {carpet,materials,indicator,trim};
})();
