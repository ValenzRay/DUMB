// D04.2D development audio: approved audition references, local file fallback.
const SurvivorVoice=(()=>{
 const clips=[
  {
    "actor": "maintenance",
    "index": 0,
    "id": "MNT_01",
    "line": "Something came up from downstairs. That wasn't a person anymore.",
    "duration": 4700,
    "url": "https://storage.googleapis.com/adm--audio-playback--7d--public/mcp-preview/a782615a-6cab-4f4c-afe1-aec250b7e79e.mp3"
  },
  {
    "actor": "maintenance",
    "index": 1,
    "id": "MNT_02",
    "line": "I heard somebody screaming inside the elevator. Then I realized the screaming was coming from inside my own head.",
    "duration": 8000,
    "url": "https://storage.googleapis.com/adm--audio-playback--7d--public/mcp-preview/73a0175a-83df-4faa-bf7f-853a0d5572e6.mp3"
  },
  {
    "actor": "research",
    "index": 0,
    "id": "RES_01",
    "line": "They were never supposed to accelerate the process that quickly.",
    "duration": 4500,
    "url": "https://storage.googleapis.com/adm--audio-playback--7d--public/mcp-preview/4bd1dc21-03ce-42ef-9f84-ea9dadc2a332.mp3"
  },
  {
    "actor": "research",
    "index": 1,
    "id": "RES_02",
    "line": "We were told the subjects wouldn't be conscious during the procedure. They lied to us.",
    "duration": 6000,
    "url": "https://storage.googleapis.com/adm--audio-playback--7d--public/mcp-preview/08f7b17e-c8a8-41bb-97c5-5e8e83bed6dc.mp3"
  },
  {
    "actor": "security",
    "index": 0,
    "id": "SEC_01",
    "line": "Main elevators are out. Your best bet is the service elevator. Take it down to B2... see if you can find another way out.",
    "duration": 9000,
    "url": "https://storage.googleapis.com/adm--audio-playback--7d--public/mcp-preview/77abec9c-4137-48b2-9331-a0f53f43e334.mp3"
  },
  {
    "actor": "security",
    "index": 1,
    "id": "SEC_02",
    "line": "Check administration. They write their security codes on damn sticky notes.",
    "duration": 5000,
    "url": "https://storage.googleapis.com/adm--audio-playback--7d--public/mcp-preview/e986e984-4f5f-4c2c-af51-8383a2672ca0.mp3"
  }
];
 const buffers=new Map(),pending=new Map();let graph=null,attempt=null;
 const status=()=>{const el=document.getElementById('npcAudioStatus');if(el)el.textContent=buffers.size+'/6 survivor recordings ready'+(pending.size?' — loading '+pending.size:'')+(buffers.size<6?' — unavailable lines use subtitles.':'');};
 function context(){if(!tapeContext){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio unavailable');tapeContext=new AC()}return tapeContext}
 async function decode(clip,bytes){const b=await context().decodeAudioData(bytes);if(!Number.isFinite(b.duration)||b.duration<=0)throw Error('Invalid clip');buffers.set(clip.id,b);status();return b;}
 function load(clip){if(buffers.has(clip.id)||pending.has(clip.id))return;const job=(async()=>{try{const r=await fetch(clip.url,{mode:'cors'});if(!r.ok)throw Error('HTTP '+r.status);if(!buffers.has(clip.id))await decode(clip,await r.arrayBuffer());}catch(e){console.warn('Survivor audio unavailable',clip.id,e.message)}finally{pending.delete(clip.id);status();}})();pending.set(clip.id,job);status()}
 function setup(){const holder=document.getElementById('npcAudioFiles');for(const clip of clips){const label=document.createElement('label');label.style.cssText='display:block;font:11px monospace;margin:3px';label.textContent=clip.id+' ';const inp=document.createElement('input');inp.type='file';inp.accept='audio/*,.m4a,.mp3,.wav';inp.style.maxWidth='65%';inp.addEventListener('change',async()=>{if(!inp.files[0])return;try{await decode(clip,await inp.files[0].arrayBuffer());}catch(e){console.warn(clip.id,e);status()}});label.append(inp);holder.append(label)}status();for(const id of ['tapeStart','tapeSilent'])document.getElementById(id).addEventListener('click',preload);document.getElementById('npcAudioLoad').addEventListener('click',preload)}
 function preload(){try{context().resume().catch(()=>{});clips.forEach(load)}catch(e){status()}}
 function dispose(stop=false){if(!graph)return;const g=graph;graph=null;g.source.onended=null;if(stop)try{g.source.stop()}catch(e){}for(const n of g.nodes)try{n.disconnect()}catch(e){}}
 function mix(a,p,blocked){const dx=a.x-p.x,dy=a.y-p.y,d=Math.hypot(dx,dy),meters=d*2.8;return {gain:.74/(1+Math.pow(Math.max(0,meters-.8)/3.2,2))*(blocked?.20:1),pan:d>.001?Math.max(-.92,Math.min(.92,(-Math.sin(p.angle)*dx+Math.cos(p.angle)*dy)/d)):0,cutoff:blocked?650:10500}}
 function blocked(a){if(!lightLine(player.x,player.y,a.x,a.y))return true;const dx=a.x-player.x,dy=a.y-player.y,n=Math.ceil(Math.hypot(dx,dy)/.06);for(let i=1;i<n;i++){const f=i/n;if(!doorClear(player.x+dx*f,player.y+dy*f,.015))return true}return false}
 function updateMix(g,immediate=false){const c=tapeContext,t=c.currentTime,m=mix(g.a,player,blocked(g.a));for(const [param,val] of [[g.gain.gain,m.gain],[g.filter.frequency,m.cutoff],...(g.pan?[[g.pan.pan,m.pan]]:[])]){if(immediate)param.setValueAtTime(val,t);else param.setTargetAtTime(val,t,.07)}}
 function start(a,clip,buffer){if(!buffer||!ambientBus)return;const c=tapeContext,kind=a.id==='maintenance'?'concrete':'office',p=dialogueAcoustics[kind];if(!dialogueIRs.has(kind))dialogueIRs.set(kind,buildDialogueIR(c,kind));const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain(),pan=c.createStereoPanner?c.createStereoPanner():null,dry=c.createGain(),wet=c.createGain(),verb=c.createConvolver(),damp=c.createBiquadFilter();
 source.buffer=buffer;filter.type='lowpass';dry.gain.value=.86;wet.gain.value=p.wet;verb.normalize=false;verb.buffer=dialogueIRs.get(kind);damp.type='lowpass';damp.frequency.value=p.cutoff;source.connect(filter);filter.connect(gain);if(pan){gain.connect(pan)}const out=pan||gain;out.connect(dry);dry.connect(ambientBus);out.connect(verb);verb.connect(damp);damp.connect(wet);wet.connect(ambientBus);const g={a,source,filter,gain,pan,nodes:[source,filter,gain,pan,dry,wet,verb,damp].filter(Boolean),tailUntil:Infinity};graph=g;source.onended=()=>{if(graph===g)g.tailUntil=c.currentTime+p.tail+.08};updateMix(g,true);try{source.start()}catch(e){dispose(true);console.warn(e)}}
 function begin(a,t){if(graph||voiceGraph||t<mirrorQuipUntil||B1Survivors.active)return false;const clip=clips.find(c=>c.actor===a.id&&c.index===B1Survivors.nextIndex(a));if(!clip)return false;const buffer=buffers.get(clip.id);const runtime={...clip,duration:buffer?Math.max(500,buffer.duration*1000):clip.duration,buffer};return B1Survivors.begin(a,t,runtime)}
 function tick(t){if(document.hidden||currentLevel!==1){cancel();return}B1Survivors.tick(t,player,currentLevel,a=>{const el=document.getElementById('survivorSpeech');const active=B1Survivors.active;el.hidden=!a;if(a&&active){document.getElementById('survivorSpeaker').textContent=a.name;document.getElementById('survivorLine').textContent=active.clip.line;if(attempt!==active){attempt=active;try{start(a,active.clip,active.clip.buffer)}catch(e){dispose(true);console.warn(e)}}}});if(graph){if(tapeContext.currentTime>=graph.tailUntil)dispose();else updateMix(graph)}if(!B1Survivors.active)attempt=null;}
 function cancel(){dispose(true);B1Survivors.cancel();attempt=null;document.getElementById('survivorSpeech').hidden=true}
 return {setup,begin,tick,cancel,mix,get busy(){return !!graph||!!B1Survivors.active}};
})();