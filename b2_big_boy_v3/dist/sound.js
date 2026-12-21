// Optional synthetic timing cues. Kept independent of campaign audio.
const cues=[
 [[.46,'hit'],[5.12,'breath'],[5.94,'roar']],
 [[1.06,'air']],[[.22,'charge'],[2.34,'air']],
 [[1.8,'air'],[2.17,'hit']],
 [[.35,'step'],[1.08,'step'],[2.14,'metal'],[4.15,'air'],[5.11,'crash'],[5.49,'metal']],
 [[.55,'tap'],[1.06,'air']],[[.55,'tap'],[1.06,'air']],
 [[.22,'charge'],[1.72,'broken'],[3.02,'air']],
 [[.16,'broken'],[.78,'step'],[1.54,'step']],
 [[.02,'breath'],[1.68,'breath'],[3.33,'breath'],[4.97,'breath']],
 [[.08,'broken'],[1.56,'step'],[2.07,'breath'],[4.52,'hit']]
]
export function sound(btn){
 let ac,master,enabled=false,sources=new Set()
 function stop(){for(const s of sources)s.stop();sources.clear()}
 btn.onclick=()=>{
  if(!ac){
   ac=new (window.AudioContext||window.webkitAudioContext)()
   const limiter=ac.createDynamicsCompressor()
   master=ac.createGain();master.gain.value=.47;master.connect(limiter);limiter.connect(ac.destination)
  }
  ac.resume();enabled=!enabled;btn.setAttribute('aria-pressed',String(enabled));if(!enabled)stop()
 }
 function play(k){
  const now=ac.currentTime
  function voice(freq,end,len,vol,type='sine',attack=.017,delay=0){
   const t=now+delay,env=ac.createGain()
   let src,signal
   if(type==='noise'){
    const buf=ac.createBuffer(1,Math.ceil(ac.sampleRate*len),ac.sampleRate),x=buf.getChannelData(0)
    for(let i=0;i<x.length;i++)x[i]=Math.random()*2-1
    src=ac.createBufferSource();src.buffer=buf;signal=ac.createBiquadFilter();signal.type='bandpass';signal.Q.value=1.1;src.connect(signal)
   }else{src=ac.createOscillator();signal=src;src.type=type}
   signal.frequency.setValueAtTime(freq,t);signal.frequency.exponentialRampToValueAtTime(end,t+len)
   env.gain.setValueAtTime(.0001,t);env.gain.linearRampToValueAtTime(vol,t+attack);env.gain.exponentialRampToValueAtTime(.0001,t+len)
   signal.connect(env);env.connect(master);src.start(t);src.stop(t+len);sources.add(src);src.onended=()=>sources.delete(src)
  }
  if(['hit','crash','step','tap'].includes(k)){
   const v=k==='tap'?.24:k==='step'?.55:1
   voice(152,32,.81*v,.81*v,'triangle',.008);voice(670,100,.98*v,1.46*v,'noise',.008)
  }
  if(['hit','crash','metal'].includes(k)){
   const v=k==='metal'?.4:1
   for(let i=0;i<5;i++){const hz=[249,365,861,1200,1662][i];voice(hz,hz*.98,.93-i*.08,v*.113,'sine',.006,i*.028)}
   if(k==='crash')voice(2780,425,.68,.86,'noise')
  }
  if(k==='breath')voice(350,1230,.86,.51,'noise',.51)
  if(k==='air')voice(188,1400,.49,.92,'noise',.13)
  if(k==='charge'){voice(122,487,2,.13,'sine',1.51);voice(123,502,2,.12,'sine',1.49)}
  if(k==='broken'){voice(690,65,.61,.15,'triangle');voice(2400,148,.38,.53,'noise')}
  if(k==='roar'){
   for(let i=0;i<20;i++){
    const f=74+19*Math.sin(i*.24)+6*Math.cos(i*2.8),v=Math.min(1,(20-i)/7)
    voice(f,f*.73,.33,.28*v,'sawtooth',.047,i*.086)
    voice(f*1.52,f*.89,.36,.18*v,'triangle',.035,i*.086)
    voice(f*8,f*3,.37,.85*v,'noise',.063,i*.086)
   }
  }
 }
 return {stop,step(id,a,b){if(enabled)for(const [t,k]of cues[id])if(t>a&&t<=b)play(k)}}
}
