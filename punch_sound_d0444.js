// D04.4.3.1 — original, locally synthesized first-person foley. No remote assets.
const PunchSound=(()=>{
 const SR=24000,SWING_MS=68;
 function render(kind,seed=1729){
  if(!['swing','impact'].includes(kind))throw Error('Unknown punch sound');
  const swing=kind==='swing',duration=swing?.126:.184,n=Math.ceil(duration*SR),a=new Float32Array(n);
  let low=0,mid=0,slow=0,phase=0,air=0;
  for(let i=0;i<n;i++){
   const t=i/SR,u=t/duration;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const w=seed/4294967296*2-1;
   low+=(swing?.16+.27*Math.sin(Math.PI*u):.27)*(w-low);mid+=.055*(w-mid);slow+=.016*(w-slow);
   if(swing){
    const env=Math.pow(Math.sin(Math.PI*u),1.65)*(.65+.35*u);
    // Soft, low-pass air movement, without the abrasive high-frequency fabric component.
    air+=.095*(low-air);a[i]=env*(.78*air+.22*mid);
   }else{
    const attack=Math.min(1,t/.0025),tail=Math.min(1,(duration-t)/.025),body=Math.exp(-t*28),snap=Math.exp(-t*115);
    phase+=2*Math.PI*(75+63*Math.exp(-t*35))/SR;
    a[i]=attack*tail*(.50*Math.sin(phase)*body+.36*(low-slow)*Math.exp(-t*48)+.19*(w-low)*snap+.14*slow*body);
   }
  }
  // Controlled peak, avoid clipping even when ambience and strike overlap.
  let peak=0;for(const v of a)peak=Math.max(peak,Math.abs(v));const scale=(swing?.54:.80)/Math.max(.001,peak);
  for(let i=0;i<n;i++)a[i]*=scale;
  return a;
 }
 function plan(impactMs,simulatedHit){return [{kind:'swing',ms:SWING_MS},...(simulatedHit?[{kind:'impact',ms:impactMs}]:[])];}
 function create(){
  let ctx=null,buffers=new Map(),pending=new Set();
  function cancel(){for(const s of pending){try{s.stop()}catch(e){}}pending.clear();}
  function play(context,bus,impactMs,simulatedHit,side,count,impactOnly=false){
   if(!context||!bus||context.state!=='running')return false;
   if(ctx!==context){cancel();ctx=context;buffers=new Map();}
   const variant=(count%3),base=ctx.currentTime;
   for(const ev of (impactOnly?[{kind:'impact',ms:0}]:plan(impactMs,simulatedHit))){
    const key=ev.kind+variant;let b=buffers.get(key);
    if(!b){const samples=render(ev.kind,1729+variant*8191+(ev.kind==='impact'?441:0));b=ctx.createBuffer(1,samples.length,SR);b.getChannelData(0).set(samples);buffers.set(key,b);}
    const src=ctx.createBufferSource(),g=ctx.createGain(),pan=ctx.createStereoPanner?ctx.createStereoPanner():null;
    src.buffer=b;g.gain.value=ev.kind==='impact'?.60:.09;src.connect(g);
    if(pan){pan.pan.value=side==='left'?-.12:.12;g.connect(pan);pan.connect(bus);}else g.connect(bus);
    pending.add(src);src.onended=()=>{pending.delete(src);try{src.disconnect();g.disconnect();if(pan)pan.disconnect()}catch(e){}};
    src.start(base+ev.ms/1000);
   }
   return true;
  }
  return {play,cancel};
 }
 return {render,plan,create,SR};
})();