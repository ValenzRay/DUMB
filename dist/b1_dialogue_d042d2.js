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
 const buffers=new Map(),pending=new Map(),errors=new Map(),rows=new Map();let graph=null,attempt=null,testSource=null,rawTest=null;
 const el=id=>document.getElementById(id);
 function status(){const n=buffers.size;el('npcAudioStatus').textContent=n+'/6 survivor recordings decoded'+(pending.size?' — loading '+pending.size:'')+(n===6?' — ready for spatial audio.':' — load missing clips before testing.');el('tapeStart').disabled=n!==6;el('tapeSilent').disabled=n!==6;for(const clip of clips){const row=rows.get(clip.id);if(row)row.textContent=buffers.has(clip.id)?'Ready ('+buffers.get(clip.id).duration.toFixed(1)+' s)':pending.has(clip.id)?'Loading…':errors.get(clip.id)||'Not loaded';} }
 function context(){if(!tapeContext){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio unavailable');tapeContext=new AC()}return tapeContext}
 async function decode(clip,bytes){const b=await context().decodeAudioData(bytes);if(!Number.isFinite(b.duration)||b.duration<=0)throw Error('Invalid clip');buffers.set(clip.id,b);errors.delete(clip.id);status();return b;}
 async function request(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);try{const r=await fetch(url,{mode:'cors',signal:controller.signal});if(!r.ok)throw Error('HTTP '+r.status);return await r.arrayBuffer();}finally{clearTimeout(timer)}}
 function load(clip){if(buffers.has(clip.id)||pending.has(clip.id))return;const job=(async()=>{try{const data=await request('audio/'+clip.id+'.mp3');if(!buffers.has(clip.id))await decode(clip,data);}catch(e){if(!buffers.has(clip.id))errors.set(clip.id,'Bundled clip failed to load — retry');console.warn('Survivor audio unavailable',clip.id,e)}finally{pending.delete(clip.id);status();}})();pending.set(clip.id,job);status()}
 function stopTest(){if(testSource){try{testSource.stop()}catch(e){}testSource=null}if(rawTest){rawTest.pause();rawTest=null}}
 async function test(clip){stopTest();const buffer=buffers.get(clip.id),msg=el('npcTestStatus');if(buffer){try{const c=context();await c.resume();if(c.state!=='running')throw Error('Audio context '+c.state);const s=c.createBufferSource(),g=c.createGain();s.buffer=buffer;g.gain.value=.65;s.connect(g);g.connect(c.destination);testSource=s;s.onended=()=>{try{s.disconnect();g.disconnect()}catch(e){}if(testSource===s)testSource=null};s.start();msg.textContent=clip.id+' — decoded Web Audio test (dry)';}catch(e){msg.textContent='Web Audio test failed: '+e.message}return}try{const a=new Audio(clip.url);rawTest=a;a.addEventListener('error',()=>{if(rawTest===a)msg.textContent=clip.id+' — provider direct playback failed.'},{once:true});await a.play();if(rawTest===a)msg.textContent=clip.id+' — direct provider playback only; not spatial-ready.'}catch(e){msg.textContent=clip.id+' — direct playback failed: '+e.message}}
 function setup(){const holder=el('npcAudioFiles');for(const clip of clips){const label=document.createElement('div');label.style.cssText='font:11px monospace;margin:5px 0;border-bottom:1px solid #59635f;padding:4px 0';const title=document.createElement('strong');title.textContent=clip.id+' ';const st=document.createElement('span');rows.set(clip.id,st);const inp=document.createElement('input');inp.type='file';inp.accept='audio/*,.m4a,.mp3,.wav';inp.style.maxWidth='100%';inp.addEventListener('change',async()=>{if(!inp.files[0])return;try{await decode(clip,await inp.files[0].arrayBuffer())}catch(e){errors.set(clip.id,'Local file could not decode');status()}});const dl=document.createElement('a');dl.href=clip.url;dl.target='_blank';dl.rel='noopener';dl.textContent='Open recording';dl.style.cssText='color:#b5dfc8;margin-right:9px';const t=document.createElement('button');t.type='button';t.textContent='Test sound';t.onclick=()=>test(clip);label.append(title,st,document.createElement('br'),dl,t,document.createElement('br'),inp);holder.append(label)}el('npcAudioLoad').addEventListener('click',preload);el('npcAudioMulti').addEventListener('change',async e=>{for(const f of e.target.files){const clip=clips.find(c=>f.name.toUpperCase().startsWith(c.id)||f.name.includes(c.url.split('/').pop().split('.')[0]));if(clip)try{await decode(clip,await f.arrayBuffer())}catch(err){errors.set(clip.id,'Local file could not decode')}}status()});for(const id of ['tapeStart','tapeSilent'])el(id).addEventListener('click',()=>{stopTest();context().resume().catch(()=>{})});el('npcSkip').addEventListener('click',()=>{stopTest();startAmbience();baselineStarted=true;tapeStart=performance.now();el('tapeSetup').style.display='none'});status();clips.forEach(load)}
 function preload(){try{context().resume().catch(()=>{});clips.forEach(load)}catch(e){el('npcTestStatus').textContent=e.message}}
 function dispose(stop=false){if(!graph)return;const g=graph;graph=null;g.source.onended=null;if(stop)try{g.source.stop()}catch(e){}for(const n of g.nodes)try{n.disconnect()}catch(e){}}
 function mix(a,p,blocked){const dx=a.x-p.x,dy=a.y-p.y,d=Math.hypot(dx,dy),meters=d*2.8;return {gain:.74/(1+Math.pow(Math.max(0,meters-.8)/3.2,2))*(blocked?.20:1),pan:d>.001?Math.max(-.92,Math.min(.92,(-Math.sin(p.angle)*dx+Math.cos(p.angle)*dy)/d)):0,cutoff:blocked?650:10500}}
 function blocked(a){if(!lightLine(player.x,player.y,a.x,a.y))return true;const dx=a.x-player.x,dy=a.y-player.y,n=Math.ceil(Math.hypot(dx,dy)/.06);for(let i=1;i<n;i++){const f=i/n;if(!doorClear(player.x+dx*f,player.y+dy*f,.015))return true}return false}
 function updateMix(g,immediate=false){const c=tapeContext,t=c.currentTime,m=mix(g.a,player,blocked(g.a));for(const [param,val] of [[g.gain.gain,m.gain],[g.filter.frequency,m.cutoff],...(g.pan?[[g.pan.pan,m.pan]]:[])]){if(immediate)param.setValueAtTime(val,t);else param.setTargetAtTime(val,t,.07)}}
 function start(a,clip,buffer){if(!buffer){console.warn('No decoded survivor clip',clip.id);return}if(!ambientBus&&!startAmbience()){console.warn('Survivor audio bus unavailable');return}const c=tapeContext,kind=a.id==='maintenance'?'concrete':'office',p=dialogueAcoustics[kind];if(!dialogueIRs.has(kind))dialogueIRs.set(kind,buildDialogueIR(c,kind));const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain(),pan=c.createStereoPanner?c.createStereoPanner():null,dry=c.createGain(),wet=c.createGain(),verb=c.createConvolver(),damp=c.createBiquadFilter();
 source.buffer=buffer;filter.type='lowpass';dry.gain.value=.86;wet.gain.value=p.wet;verb.normalize=false;verb.buffer=dialogueIRs.get(kind);damp.type='lowpass';damp.frequency.value=p.cutoff;source.connect(filter);filter.connect(gain);if(pan){gain.connect(pan)}const out=pan||gain;out.connect(dry);dry.connect(ambientBus);out.connect(verb);verb.connect(damp);damp.connect(wet);wet.connect(ambientBus);const g={a,source,filter,gain,pan,nodes:[source,filter,gain,pan,dry,wet,verb,damp].filter(Boolean),tailUntil:Infinity};graph=g;source.onended=()=>{if(graph===g)g.tailUntil=c.currentTime+p.tail+.08};updateMix(g,true);try{source.start()}catch(e){dispose(true);console.warn(e)}}
 function begin(a,t){if(tapeContext?.state==='suspended')tapeContext.resume().catch(()=>{});if(graph||voiceGraph||t<mirrorQuipUntil||B1Survivors.active)return false;const clip=clips.find(c=>c.actor===a.id&&c.index===B1Survivors.nextIndex(a));if(!clip)return false;const buffer=buffers.get(clip.id);const runtime={...clip,duration:buffer?Math.max(500,buffer.duration*1000):clip.duration,buffer};return B1Survivors.begin(a,t,runtime)}
 function skipDialogue(){
  const a=B1Survivors.active,now=performance.now()
  if(!a||!a.announced||now<a.speechStart||now>=a.speechEnd)return
  dispose(true)
  // Keep the return animation and let normal completion award interaction credit.
  a.end-=a.speechEnd-now;a.speechEnd=now
  CampaignDialogue.clear('survivor');CampaignDialogue.allow('survivor',null)
 }
 function tick(t){if(document.hidden||currentLevel!==1){cancel();return}B1Survivors.tick(t,player,currentLevel,a=>{const active=B1Survivors.active;
 CampaignDialogue.allow('survivor',a&&active?skipDialogue:null)
 if(!a)CampaignDialogue.clear('survivor')
 if(a&&active){CampaignDialogue.show('survivor',a.name,active.clip.line);if(attempt!==active){attempt=active;try{start(a,active.clip,active.clip.buffer)}catch(e){dispose(true);console.warn(e)}}}});if(graph){if(tapeContext.currentTime>=graph.tailUntil)dispose();else updateMix(graph)}if(!B1Survivors.active)attempt=null;}
 function cancel(){dispose(true);B1Survivors.cancel();attempt=null;CampaignDialogue.clear('survivor');CampaignDialogue.allow('survivor',null)}
 return {setup,begin,tick,cancel,mix,get busy(){return !!graph||!!B1Survivors.active}};
})();