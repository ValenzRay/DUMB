// Shared combat policy for D.U.M.B. armed gameplay, independent of level geometry.
// No target text prompt; aim assist returns a visible enemy mask pixel only when the player fires.
window.DUMBCombatFeedback=Object.freeze({
 targetPrompt:()=>null,
 aim(mask,width,height,x,y,id,radius=0){let ix=Math.floor(x),iy=Math.floor(y);if(ix<0||iy<0||ix>=width||iy>=height)return null;let at=(a,b)=>mask[b*width+a];if(at(ix,iy)===id)return {x:ix,y:iy};if(at(ix,iy)!==0)return null;let best=null,dist=radius*radius;for(let j=Math.max(0,iy-radius);j<=Math.min(height-1,iy+radius);j++)for(let i=Math.max(0,ix-radius);i<=Math.min(width-1,ix+radius);i++){let d=(i-ix)**2+(j-iy)**2;if(d<=dist&&at(i,j)===id){best={x:i,y:j};dist=d}}return best},
 createPatientVoice({context,output,bank,position,muted=()=>false,now=()=>performance.now(),random=Math.random}){
  const clips={},names=['hit_1','hit_2','death_1','death_2'];let loading=null,node=null,serial=0,last={hit:-1,death:-1};
  function preload(){if(!loading)loading=Promise.all(names.map(async n=>{clips[n]=await bank.decode(context(),n)})).then(()=>true).catch(()=>{loading=null;return false});return loading}
  function stop(){serial++;if(node){try{node.stop()}catch(e){}node=null}}
  function reset(){stop();last={hit:-1,death:-1}}
  function play(fatal){if(muted())return;stop();const token=serial,stamp=now(),kind=fatal?'death':'hit',index=last[kind]<0?Math.floor(random()*2):1-last[kind];last[kind]=index;const name=kind+'_'+(index+1);
   function start(){if(token!==serial||muted()||now()-stamp>300||!clips[name])return;const ctx=context(),src=ctx.createBufferSource(),g=ctx.createGain(),p=position(),d=Math.hypot(p.dx,p.dz);g.gain.value=(fatal?1.55:1.35)/(1+(d/6)**2);src.buffer=clips[name];src.connect(g);if(ctx.createStereoPanner){const pan=ctx.createStereoPanner();pan.pan.value=Math.max(-.85,Math.min(.85,(-Math.sin(p.angle)*p.dx+Math.cos(p.angle)*p.dz)/Math.max(.01,d)));g.connect(pan);pan.connect(output())}else g.connect(output());src.onended=()=>{if(node===src)node=null};node=src;src.start()}
   const run=()=>{let ctx=context();if(ctx.state==='running')start();else ctx.resume().then(start).catch(()=>{})};if(clips[name])run();else preload().then(ok=>{if(ok)run()});
  }
  return {preload,play,stop,reset};
 }
});
