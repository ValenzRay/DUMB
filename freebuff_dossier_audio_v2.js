/* FB-014B classified dossier closing sequence - procedural sound module v2 (D.U.M.B.).
 *
 * Same procedural sounds as FB-014A v1, re-timed for the corrected paper pickup
 * and insertion sequence (lift, flap opening, report sliding into the envelope
 * pocket, flap closing, string, stamp).
 *
 * All sounds are generated in the browser with the Web Audio API (noise and
 * sine bursts). No audio files are added and no music or fanfare is played.
 * Every call schedules the complete restrained physical sound set for the
 * ~3.5 s close sequence at fixed offsets so the sounds stay synchronised with
 * the CSS animation stages:
 *
 *   0.01 s  paper lift / rustle      (Stage A pickup 0.00-0.40 s)
 *   0.40 s  cardboard flap opening   (Stage B 0.40-0.70 s)
 *   0.80 s  paper sliding into the envelope pocket (Stage C 0.80-1.50 s)
 *   1.50 s  cardboard flap closing   (Stage D 1.50-1.90 s)
 *   1.78 s  soft flap settle tap
 *   1.92 s  string movement          (Stage E 1.90-2.60 s)
 *   2.26 s  string tightening
 *   2.63 s  rubber-stamp impact      (Stage F 2.61-2.91 s) - authoritative low thump
 *   ~2.97 s last sound ends (Stage F is silent; the campaign transition starts
 *           only after 3.5 s, so the report audio never overlaps the elevator
 *           transition or the next-sublevel arrival).
 *
 * Volume: reads the approved Agent Interface settings key
 * dumb_agent_settings_v1 (audio.master * audio.sfx, clamped 0..1). Missing or
 * corrupt settings fall back to 1. The module never writes storage.
 *
 * Public: window.FreebuffDossierAudio
 *   playClosing() -> {ok, volume, plays, durationMs, soundEndMs, scheduled}
 *   stop()        -> silences the current sequence (used when a report is
 *                    abandoned/dismissed mid-animation)
 *   volume()      -> {master, sfx, volume}
 *   status()      -> {plays, lastPlay, volume, active}
 */
(function(){
'use strict';
if(window.FreebuffDossierAudio&&window.FreebuffDossierAudio.version>=2)return;
var VERSION=2;
var SETTINGS_KEY='dumb_agent_settings_v1';
var TOTAL_MS=3500;
var SOUND_END_MS=2970;
var ctx=null,master=null,noiseBuf=null,plays=0,lastPlay=null;

function perfNow(){try{return (window.performance&&performance.now)?performance.now():Date.now();}catch(e){return Date.now();}}
function clamp01(v){v=Number(v);if(!isFinite(v))return 1;return v<0?0:(v>1?1:v);}
function readVolume(){
  var m=1,s=1;
  try{
    var raw=window.localStorage?localStorage.getItem(SETTINGS_KEY):null;
    if(raw){
      var d=JSON.parse(raw);
      if(d&&d.audio){
        if(typeof d.audio.master==='number')m=d.audio.master;
        if(typeof d.audio.sfx==='number')s=d.audio.sfx;
      }
    }
  }catch(e){}
  m=clamp01(m);s=clamp01(s);
  return {master:m,sfx:s,volume:m*s};
}
function ensure(){
  try{
    if(!ctx){
      var AC=window.AudioContext||window.webkitAudioContext;
      if(!AC)return null;
      ctx=new AC();
      master=ctx.createGain();
      master.gain.value=1;
      master.connect(ctx.destination);
    }
    if(ctx.state==='suspended'&&typeof ctx.resume==='function'){
      var p=ctx.resume();
      if(p&&typeof p.catch==='function')p.catch(function(){});
    }
    if(!noiseBuf){
      var len=Math.floor(ctx.sampleRate*1.6);
      var b=ctx.createBuffer(1,len,ctx.sampleRate);
      var ch=b.getChannelData(0);
      var seed=987654321;
      for(var i=0;i<len;i++){seed=(seed*1664525+1013904223)>>>0;ch[i]=(seed/4294967296)*2-1;}
      noiseBuf=b;
    }
    return ctx;
  }catch(e){return null;}
}
function noise(c,t,dur,type,freq,q,peak,att,freqEnd){
  try{
    var s=c.createBufferSource();s.buffer=noiseBuf;s.loop=true;
    var f=c.createBiquadFilter();f.type=type||'bandpass';
    f.frequency.setValueAtTime(Math.max(20,freq||1000),t);
    if(freqEnd)f.frequency.exponentialRampToValueAtTime(Math.max(20,freqEnd),t+dur);
    f.Q.value=q||0.8;
    var g=c.createGain();
    g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(Math.max(0.0001,peak),t+Math.max(0.002,att||0.02));
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    s.connect(f);f.connect(g);g.connect(master);
    s.start(t,0.05);s.stop(t+dur+0.04);
  }catch(e){}
}
function tone(c,t,dur,f0,f1,peak,att){
  try{
    var o=c.createOscillator();o.type='sine';
    o.frequency.setValueAtTime(Math.max(20,f0),t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);
    var g=c.createGain();
    g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(Math.max(0.0001,peak),t+Math.max(0.004,att||0.008));
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    o.connect(g);g.connect(master);
    o.start(t);o.stop(t+dur+0.04);
  }catch(e){}
}
function playClosing(){
  var v=readVolume();
  var startedAt=perfNow();
  plays++;
  var c=ensure();
  if(!c||v.volume<=0.0005){
    lastPlay={at:Date.now(),startedAt:startedAt,ok:false,reason:(!c?'no-audio-context':'muted'),volume:v.volume,plays:plays,scheduled:[],durationMs:TOTAL_MS,soundEndMs:SOUND_END_MS};
    return {ok:false,volume:v.volume,plays:plays,durationMs:TOTAL_MS,soundEndMs:SOUND_END_MS,scheduled:[]};
  }
  var t0=c.currentTime+0.03;
  var V=v.volume;
  var scheduled=[];
  function add(name,atMs,durMs,fn){
    try{
      master.gain.cancelScheduledValues(t0);
      master.gain.setValueAtTime(V,t0);
    }catch(e){}
    fn(c,t0+atMs/1000,durMs/1000,V);
    scheduled.push({name:name,atMs:atMs,durMs:durMs,endMs:atMs+durMs});
  }
  // Stage A - paper lift and rustle
  add('paper-lift',10,420,function(c,t,d,V){
    noise(c,t,d,'bandpass',1500,0.7,0.16*V,0.07);
    noise(c,t+80/1000,Math.max(0.1,d-0.08),'highpass',3600,0.6,0.045*V,0.05);
  });
  // Stage B - flap opens, paper slides into the pocket
  add('flap-open',400,300,function(c,t,d,V){
    noise(c,t,d,'lowpass',420,0.9,0.10*V,0.05,170);
  });
  add('paper-slide',800,680,function(c,t,d,V){
    noise(c,t,d,'bandpass',900,1.1,0.14*V,0.09,520);
    noise(c,t+0.13,d-0.16,'bandpass',1500,1.4,0.065*V,0.08,1000);
  });
  // Stage C - flap closes and settles
  add('flap-close',1500,360,function(c,t,d,V){
    noise(c,t,d,'lowpass',720,0.9,0.13*V,0.06,220);
  });
  add('flap-tap',1780,160,function(c,t,d,V){
    tone(c,t,d,150,82,0.16*V,0.012);
    noise(c,t,0.05,'lowpass',900,0.8,0.05*V,0.005);
  });
  // Stage D - string movement and tightening
  add('string-move',1920,300,function(c,t,d,V){
    noise(c,t,d,'bandpass',2400,2.6,0.055*V,0.08,3000);
  });
  add('string-tighten',2260,300,function(c,t,d,V){
    noise(c,t,d,'bandpass',1700,2.2,0.075*V,0.05,3800);
  });
  // Stage E - authoritative rubber-stamp impact
  add('stamp-thump',2630,340,function(c,t,d,V){
    tone(c,t,d,62,36,0.62*V,0.008);
    tone(c,t,d*0.5,110,58,0.20*V,0.006);
  });
  add('stamp-body',2630,100,function(c,t,d,V){
    noise(c,t,d,'lowpass',260,0.7,0.40*V,0.004);
  });
  add('stamp-click',2630,25,function(c,t,d,V){
    noise(c,t,d,'bandpass',1750,1.5,0.10*V,0.003);
  });
  lastPlay={at:Date.now(),startedAt:startedAt,ok:true,volume:v.volume,master:v.master,sfx:v.sfx,plays:plays,durationMs:TOTAL_MS,soundEndMs:SOUND_END_MS,scheduled:scheduled.slice()};
  return {ok:true,volume:v.volume,plays:plays,durationMs:TOTAL_MS,soundEndMs:SOUND_END_MS,scheduled:scheduled.slice()};
}
function stop(){
  try{
    if(ctx&&master){
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0.0001,ctx.currentTime,0.02);
    }
  }catch(e){}
}
window.FreebuffDossierAudio={version:VERSION,
  playClosing:playClosing,stop:stop,volume:readVolume,
  status:function(){return {version:VERSION,plays:plays,lastPlay:lastPlay?JSON.parse(JSON.stringify(lastPlay)):null,volume:readVolume(),active:!!ctx};},
  SETTINGS_KEY:SETTINGS_KEY,DURATION_MS:TOTAL_MS,SOUND_END_MS:SOUND_END_MS};
})();
