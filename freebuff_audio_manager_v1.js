/* FB-015 Freebuff global audio manager v1 (D.U.M.B.).
 * Sublevel-independent audio infrastructure. No B1/B2 knowledge lives here:
 * floor adapters configure the coordinate system, occlusion queries and
 * compatibility hooks. One AudioContext is shared per window; every later
 * new AudioContext()/webkitAudioContext() returns that same shared context.
 *
 * Routing hierarchy (player-facing settings in brackets):
 *   master [audio.master]
 *     music [audio.music]
 *     dialogue [audio.dialogue]
 *     sfx [audio.sfx]
 *       player | weapon | enemyVoice | enemyAttack | npc | doors | ui |
 *       cinematic | ambience | default          (internal subcategories)
 *
 * API (window.FreebuffAudioManager):
 *   version, PRIORITY, CATEGORIES, SUBCATEGORIES, DEFAULT_LIMITS,
 *   DEFAULT_OCCLUSION, DEFAULT_DUCK
 *   acquire(win, opts) -> manager singleton for that window
 *   getInstance(win) -> manager or null
 *   createManager(win, opts) -> new manager (not stored on win unless opts.singleton)
 *
 * Manager API (all methods fail gracefully and never throw into gameplay):
 *   configure({...}) / init(opts) / attachContext(ctx) / getContext() /
 *   ensureContext() / getLegacyAmbientTarget() / getBuses() / state()
 *   unlock() / start() / tick(nowMs) / isReady() / isPaused()
 *   lockScene(owner) / currentScene()
 *   loadAsset({key,url,owner,buffer,decode}) / createProceduralAsset(key,fn,opts) /
 *   hasAsset(key) / getAsset(key) / releaseAsset(key) / cacheStatus()
 *   playOneShot(opts) / createLoop(opts) / playDialogue(opts) /
 *   startMusic(opts) / stopMusic(opts)
 *   registerEmitter(def) / registerEmitters(list) / updateEmitter(id,patch) /
 *   setEmitterPosition(id,x,y) / removeEmitter(id) / removeOwnerEmitters(owner)
 *   setListener({x,y,angle}) / updateListener(x,y,angle)
 *   applySettings(settingsOrAudio,opts) / setCategoryVolume(name,value) /
 *   setSubcategoryVolume(name,value) / getVolumes() / refreshSettings()
 *   pause(reason) / resume()
 *   duck(id,levels) / unduck(id)
 *   stopVoice(handleOrId,fadeMs) / stopOwner(owner,opts) / stopAll(opts) /
 *   cancelDialogue(opts) / disposeScene(owner) / dispose(opts)
 *   createVoiceBank(def) / removeVoiceBank(id)
 *   pushHint(category) / popHint() / withHint(category,fn) /
 *   setCreationHint(category,holdMs) / setDiagnosticsEnabled(bool) /
 *   diagnostics(opts) / inspectEmitter(id) / diagnosticReport() / errors()
 *
 * Coordinates: the positional engine works in METRES on the same top-down
 * plane as the game map: +x is map right, +y is map row-down. The listener
 * faces (cos(angle), sin(angle)); the right vector is (-sin(angle), cos(angle)).
 * pan = dot(normalize(source - listener), right), positive = right speaker.
 * This matches the approved B1/B2 pan formulas exactly.
 */
(function(root){
'use strict';
if(root.FreebuffAudioManager&&root.FreebuffAudioManager.version>=1)return;
var VERSION=1;
var PRIORITY={ESSENTIAL_DIALOGUE:1,PLAYER_FEEDBACK:2,ENEMY_ATTACK:3,VOCALIZATION:4,ENVIRONMENT:5,DISTANT:6};
var CATEGORIES=['music','dialogue','sfx'];
var SUBCATEGORIES=['player','weapon','enemyVoice','enemyAttack','npc','doors','ui','cinematic','ambience','default'];
var DEFAULT_LIMITS={
  maxOneShots:24,             // active one-shot voices (priority 2..6)
  reserveForCritical:4,       // priority >= 4 voices cannot use the last 4 one-shot slots
  maxPerOwner:10,
  maxPositionalEmitters:12,   // audible positional emitters; nearest selected, rest virtualized
  emitterHysteresisSlots:2,   // active emitters keep their slot slightly past the cap
  maxLoops:36,                // active non-emitter loops (beds, machinery, music excluded)
  maxDialogue:1,              // essential dialogue slot: accidental overlap is refused
  maxDialogueTotal:2,         // only with allowOverlap / crowd lines
  maxMusic:1,
  maxVocalizationsPerBank:2
};
var DEFAULT_OCCLUSION={
  wallGain:0.18, wallCutoffFactor:0.22,
  doorGain:0.34, doorCutoffFactor:0.30,
  doorwayGain:0.94, doorwayCutoffFactor:0.90,
  minCutoff:220, maxWalls:4, baseCutoff:6000,
  updateIntervalMs:160, staleMs:40
};
var DEFAULT_DUCK={music:0.65,sfx:0.85,ambience:0.75,dialogue:1,master:1,attackMs:350,releaseMs:700};
var SETTINGS_KEY='dumb_agent_settings_v1';
var UNITY_AUDIO={master:1,music:1,sfx:1,dialogue:1};

function isObj(v){return !!v&&typeof v==='object';}
function clone(v){try{return JSON.parse(JSON.stringify(v));}catch(e){return null;}}
function clamp(n,a,b){return Math.max(a,Math.min(b,n));}
function clamp01(n){n=Number(n);return isFinite(n)?clamp(n,0,1):1;}
function num(n,d){n=Number(n);return isFinite(n)?n:d;}
function merge(){var out={};for(var i=0;i<arguments.length;i++){var a=arguments[i];if(!isObj(a))continue;for(var k in a)if(Object.prototype.hasOwnProperty.call(a,k))out[k]=a[k];}return out;}
function nowReal(){return Date.now();}
function perfMs(win){try{if(win&&win.performance&&typeof win.performance.now==='function')return win.performance.now();}catch(e){}return Date.now();}

function resolveStorage(win){
  try{if(win&&win.localStorage)return win.localStorage;}catch(e){}
  try{if(root&&root.localStorage)return root.localStorage;}catch(e){}
  return null;
}
function readStoredAudio(win){
  var out={master:1,music:1,sfx:1,dialogue:1};
  try{
    var st=resolveStorage(win);if(!st)return out;
    var raw=st.getItem(SETTINGS_KEY);if(!raw)return out;
    var d=JSON.parse(raw);
    if(d&&d.schema==='DUMB-AGENT-SETTINGS'&&d.audio){
      ['master','music','sfx','dialogue'].forEach(function(k){if(typeof d.audio[k]==='number')out[k]=clamp01(d.audio[k]);});
    }
  }catch(e){}
  return out;
}

function createManager(win,opts){
  win=win||root;opts=opts||{};
  if(!win||!win.document&&!opts.headless)throw Error('FreebuffAudioManager needs a window');
  var doc=win.document||null;
  var mgr={version:VERSION,win:win,disposed:false,started:false};
  var ctx=opts.context||null;
  var adoptedContext=!!opts.context;
  var buses=null;
  var settings={master:1,music:1,sfx:1,dialogue:1};
  var subVolumes={};SUBCATEGORIES.forEach(function(s){subVolumes[s]=1;});
  var ducks={};
  var config={
    metersPerUnit:num(opts.metersPerUnit,1),
    defaultCategory:opts.defaultCategory||'sfx',
    occlusion:merge(DEFAULT_OCCLUSION,opts.occlusion||{}),
    limits:merge(DEFAULT_LIMITS,opts.limits||{}),
    updateIntervalMs:num(opts.updateIntervalMs,70),
    recoveryUi:opts.recoveryUi!==false,
    smoothTau:num(opts.smoothTau,0.10),
    maxCachedAssets:num(opts.maxCachedAssets,32),
    diagEnabled:false
  };
  var occlusionFns={isSolidTile:null,doorQuery:null,doorRevision:null};
  if(isObj(opts.occlusionFns)){occlusionFns=merge(occlusionFns,opts.occlusionFns);}
  var listener={x:0,y:0,angle:0,set:false};
  var emitters=[],emitterMap=new Map(),emitterSeq=0;
  var voices=[],voiceSeq=0,activeOneShots=0,peakOneShots=0,activeLoops=0,peakLoops=0,activeDialogue=0,peakDialogue=0,activeMusic=0;
  var duckState={active:0};
  var duckSeq=0;
  var musicVoice=null;
  var assetCache=new Map(),assetLoading=new Map();
  var banks=new Map(),bankSeq=0;
  var hints=[],creationHint=null;
  var legacyTargets=new WeakMap?new WeakMap():new Map();
  var legacyTargetNodes=[];
  var errors=[],errorSeq=0;
  var timing={lastMs:0,avgMs:0,maxMs:0,samples:0,ticks:0,occQueries:0};
  var srcStats={contextsCreated:0,started:0,ended:0,active:0,peak:0,loopsActive:0,loopsPeak:0,oscActive:0};
  var nodeStats={gain:0,filter:0,panner:0,oscillator:0,bufferSource:0,convolver:0,compressor:0};
  var managedStats={filtersActive:0,pannersActive:0};
  var activeSources=new Set();
  var activeOscillators=new Set();
  var tickTimer=null,lastTickReal=0,lastTickNow=0;
  var lifecycle={installed:false,unlocked:false,hidden:false,paused:false,pausedReason:null,needsGesture:false,wasRunningBeforeHidden:false,contextState:'none',lastGestureAt:0,visibilityHandler:null,pagehideHandler:null,pageshowHandler:null,gestureHandlers:[],resume:'unsupported',interrupted:false};
  var recoveryBtn=null,recoveryTimer=null;
  var nativeConnect=null;
  try{if(win.AudioNode&&win.AudioNode.prototype&&typeof win.AudioNode.prototype.connect==='function')nativeConnect=win.AudioNode.prototype.connect;}catch(e){}
  var underlyingConnect=null,prevAC=null,acWrapped=null,wacWrapped=null;
  var mixerHooked=false,mixerOrig=null,mixerApplyOrig=null,mixerSuspendOrig=null,mixerResumeOrig=null;
  var pollTimer=null,connectReinstalls=0,ctorReinstalls=0;
  var internalBuild=false;
  var maxVoiceErrors=24;
  var diagEnabled=config.diagEnabled;
  var nativePerf=null;try{nativePerf=win.performance&&win.performance.now?win.performance.now.bind(win.performance):null;}catch(e){}

  // ---- errors ---------------------------------------------------------------
  function recordError(where,e){
    errorSeq++;
    var msg=String(e&&e.message||e||'error');
    errors.push({n:errorSeq,at:nowReal(),where:String(where||'audio'),message:msg});
    if(errors.length>maxVoiceErrors)errors.shift();
  }
  mgr.recordError=recordError;

  // ---- context, constructors, connect interception ---------------------------
  function attachContext(c){
    if(!c)return null;
    if(ctx&&ctx!==c)return ctx;
    if(ctx===c)return ctx;
    ctx=c;
    try{c.__fbAudioManaged=true;}catch(e){}
    buildBuses();
    try{ctx.addEventListener('statechange',onContextState);}catch(e){}
    installSourceTracking();
    return ctx;
  }
  function ensureContext(){
    if(ctx)return ctx;
    if(mgr.disposed)return null;
    try{
      var AC=win.AudioContext||win.webkitAudioContext;
      if(typeof AC!=='function'){recordError('ensureContext','Web Audio API unavailable');return null;}
      // Use the constructor currently installed on the window. If it is our
      // wrapper it creates the shared context through the real constructor.
      var c=new AC();
      // The constructor wrapper counts real constructions; only count here when
      // the current constructor is not our wrapper (fallback path).
      if(!ctx){srcStats.contextsCreated++;attachContext(c);}
      return ctx;
    }catch(e){recordError('ensureContext',e);return null;}
  }
  function getContext(){return ctx||ensureContext();}

  function makeACWrapper(PrevAC){
    if(typeof PrevAC!=='function')return null;
    function WrappedAC(){
      if(mgr.disposed){return Reflect.construct(PrevAC,arguments,PrevAC);}
      if(ctx&&!mgr._creatingCtx)return ctx;
      var outer=!mgr._creatingCtx;
      if(outer)mgr._creatingCtx=true;
      var c;
      try{c=Reflect.construct(PrevAC,arguments,PrevAC);}
      finally{if(outer)mgr._creatingCtx=false;}
      if(outer){if(!ctx){srcStats.contextsCreated++;attachContext(c);}}
      return c;
    }
    WrappedAC.prototype=PrevAC.prototype;
    try{Object.setPrototypeOf(WrappedAC,PrevAC);}catch(e){}
    try{WrappedAC.__fbAudioManagerWrapperV1=true;}catch(e){}
    return WrappedAC;
  }
  function installConstructors(){
    try{
      var keys=['AudioContext','webkitAudioContext'],changed=false;
      for(var i=0;i<keys.length;i++){
        var k=keys[i],cur=win[k];
        if(typeof cur!=='function')continue;
        if(cur.__fbAudioManagerWrapperV1&&cur.__fbAudioOwner===mgr)continue;
        var w=makeACWrapper(cur);
        if(!w)continue;
        try{w.__fbAudioOwner=mgr;}catch(e){}
        try{win[k]=w;changed=true;if(k==='AudioContext'){acWrapped=w;prevAC=cur;}else wacWrapped=w;}catch(e){recordError('installConstructors',e);}
      }
      if(changed)ctorReinstalls++;
    }catch(e){recordError('installConstructors',e);}
  }
  mgr._attachContext=attachContext;

  function categoryForConnect(){
    var h=null;
    if(hints.length)h=hints[hints.length-1];
    else if(creationHint&&nowReal()<creationHint.until)h=creationHint.category;
    return h||null;
  }
  function busForCategory(cat,legacyDefault){
    if(!buses)return null;
    if(cat==='music')return buses.music;
    if(cat==='dialogue')return buses.dialogue;
    if(cat==='ambience')return legacyDefault?buses.ambienceInput:buses.subs.ambience;
    if(cat==='legacyAmbience')return buses.ambienceInput;
    if(cat&&buses.subs[cat])return buses.subs[cat];
    if(legacyDefault)return buses.legacyInput;
    return buses.sfx;
  }
  function routeVoiceNode(node,cat,legacyDefault){
    if(!buses)return null;
    return busForCategory(cat,legacyDefault);
  }
  function installConnect(){
    try{
      var proto=win.AudioNode&&win.AudioNode.prototype;
      if(!proto||typeof proto.connect!=='function')return false;
      var cur=proto.connect;
      if(cur.__fbAudioManagerWrapperV1&&cur.__fbAudioOwner===mgr)return true;
      underlyingConnect=cur;
      var wrapper=function connect(dest){
        try{
          if(!mgr.disposed&&ctx&&buses){
            if(dest===ctx.destination){
              var target=routeVoiceNode(this,categoryForConnect(),false);
              if(target){rawConnectTo(this,target,arguments);return dest;}
            }else{
              var marker=findLegacyTarget(dest);
              if(marker){
                var h=categoryForConnect();
                var target2=routeVoiceNode(this,h,true);
                if(target2){rawConnectTo(this,target2,arguments);return dest;}
              }
            }
          }
        }catch(e){recordError('connect',e);}
        return rawConnectApply(this,arguments);
      };
      wrapper.__fbAudioManagerWrapperV1=true;
      wrapper.__fbAudioOwner=mgr;
      proto.connect=wrapper;
      connectReinstalls++;
      return true;
    }catch(e){recordError('installConnect',e);return false;}
  }
  // Underlying connect (mixer wrapper or native). Kept in a closure variable
  // that is refreshed every time our wrapper is installed.
  // Internal manager wiring and routed legacy connections always use the
  // native connect captured before ANY wrapper existed, so nested wrappers
  // (FB-009 mixer, earlier installs) can never recurse into each other.
  function rawConnectApply(node,args){try{return nativeConnect?nativeConnect.apply(node,args):undefined;}catch(e){recordError('rawConnect',e);return undefined;}}
  function rawConnectTo(node,target,args){
    try{
      var out=[target];
      for(var i=1;i<args.length;i++)out.push(args[i]);
      return nativeConnect?nativeConnect.apply(node,out):undefined;
    }catch(e){recordError('rawConnect',e);return undefined;}
  }
  function rawConnect(node,target){try{return nativeConnect?nativeConnect.call(node,target):undefined;}catch(e){recordError('rawConnect',e);return undefined;}}
  function findLegacyTarget(dest){try{return legacyTargets.get(dest)||null;}catch(e){return null;}}
  // Expose internals for the connect wrapper installed once per window.
  mgr._ctx=function(){return ctx;};
  mgr._buses=function(){return buses;};
  mgr._activeHint=categoryForConnect;
  mgr._busForCategory=busForCategory;
  mgr._legacyTarget=findLegacyTarget;
  mgr._rawConnect=rawConnectApply;

  // ---- buses ----------------------------------------------------------------
  function buildBuses(){
    if(buses||!ctx)return buses;
    try{
      var c=ctx;
      var master=c.createGain();master.gain.value=settings.master;
      var music=c.createGain();music.gain.value=settings.music;
      var dialogue=c.createGain();dialogue.gain.value=settings.dialogue;
      var sfx=c.createGain();sfx.gain.value=settings.sfx;
      var subs={};
      SUBCATEGORIES.forEach(function(name){
        var g=c.createGain();g.gain.value=(subVolumes[name]||1);
        try{rawConnect(g,sfx);}catch(e){}
        subs[name]=g;
      });
      try{rawConnect(music,master);rawConnect(dialogue,master);rawConnect(sfx,master);}catch(e){}
      // Approved B1 legacy chain: 0.80 ambient trim -> limiter (-12 dB, 3:1) -> sfx.
      var legacyInput=c.createGain();legacyInput.gain.value=0.80;
      var ambienceInput=c.createGain();ambienceInput.gain.value=0.80;
      var limiter=c.createDynamicsCompressor();
      try{limiter.threshold.value=-12;limiter.ratio.value=3;}catch(e){}
      try{rawConnect(legacyInput,limiter);rawConnect(ambienceInput,limiter);rawConnect(limiter,sfx);}catch(e){}
      // Marker node for legacy code that connects to "ambientBus": connections to
      // this node are redirected by the connect wrapper (never reaches it).
      var legacyTarget=c.createGain();legacyTarget.gain.value=1;
      try{legacyTargets.set(legacyTarget,{kind:'legacyAmbient'});legacyTargetNodes.push(legacyTarget);}catch(e){}
      buses={master:master,music:music,dialogue:dialogue,sfx:sfx,subs:subs,legacyInput:legacyInput,ambienceInput:ambienceInput,limiter:limiter,legacyTarget:legacyTarget};
      try{rawConnect(master,c.destination);}catch(e){recordError('master-connect',e);}
      applyBusGains(0.02);
      return buses;
    }catch(e){recordError('buildBuses',e);return null;}
  }
  function effectiveGain(key){
    var g=settings[key];
    if(key==='sfx')g*=duckFactor('sfx');
    if(key==='music')g*=duckFactor('music');
    if(key==='dialogue')g*=duckFactor('dialogue');
    return clamp01(g);
  }
  function duckFactor(key){
    var f=1;
    for(var id in ducks){if(!Object.prototype.hasOwnProperty.call(ducks,id))continue;var d=ducks[id];var v=d[key];if(typeof v==='number'&&isFinite(v))f=Math.min(f,clamp(v,0,1));}
    return f;
  }
  function applyBusGains(tau){
    if(!buses||!ctx)return;
    try{
      var t=ctx.currentTime;
      if(tau&&tau>0){
        buses.master.gain.setTargetAtTime(clamp01(settings.master),t,tau);
        buses.music.gain.setTargetAtTime(effectiveGain('music'),t,tau);
        buses.dialogue.gain.setTargetAtTime(effectiveGain('dialogue'),t,tau);
        buses.sfx.gain.setTargetAtTime(effectiveGain('sfx'),t,tau);
        SUBCATEGORIES.forEach(function(name){
          var base=(name==='ambience')?clamp01(subVolumes[name]*duckFactor('ambience')):clamp01(subVolumes[name]||1);
          buses.subs[name].gain.setTargetAtTime(base,t,tau);
        });
      }else{
        buses.master.gain.value=clamp01(settings.master);
        buses.music.gain.value=effectiveGain('music');
        buses.dialogue.gain.value=effectiveGain('dialogue');
        buses.sfx.gain.value=effectiveGain('sfx');
        SUBCATEGORIES.forEach(function(name){
          buses.subs[name].gain.value=(name==='ambience')?clamp01(subVolumes[name]*duckFactor('ambience')):clamp01(subVolumes[name]||1);
        });
      }
    }catch(e){recordError('applyBusGains',e);}
  }
  function normalizeAudioInput(settingsOrAudio){
    var out={master:1,music:1,sfx:1,dialogue:1};
    if(!settingsOrAudio){return readStoredAudio(win);}
    var a=isObj(settingsOrAudio.audio)?settingsOrAudio.audio:settingsOrAudio;
    if(!isObj(a))return readStoredAudio(win);
    ['master','music','sfx','dialogue'].forEach(function(k){out[k]=clamp01(a[k]===undefined?1:a[k]);});
    return out;
  }
  function applySettings(settingsOrAudio,opt){
    opt=opt||{};
    if(settingsOrAudio&&isObj(settingsOrAudio.audio)&&settingsOrAudio.schema&&settingsOrAudio.schema!=='DUMB-AGENT-SETTINGS'){/* still accept audio block */}
    var next=normalizeAudioInput(settingsOrAudio);
    settings=next;
    var tau=(opt.tau!==undefined)?Number(opt.tau):0.06;
    if(ctx){
      if(ctx.state==='running')applyBusGains(tau);
      else applyBusGains(0);
    }
    return getVolumes();
  }
  function getVolumes(){
    return {master:settings.master,music:settings.music,dialogue:settings.dialogue,sfx:settings.sfx,
      effective:{master:clamp01(settings.master),music:effectiveGain('music'),dialogue:effectiveGain('dialogue'),sfx:effectiveGain('sfx')},
      subcategories:merge(subVolumes,{ambience:clamp01(subVolumes.ambience*duckFactor('ambience'))}),
      duck:activeDuckSummary()};
  }
  function activeDuckSummary(){var ids=Object.keys(ducks);return {active:ids.length,ids:ids,factors:{music:duckFactor('music'),sfx:duckFactor('sfx'),ambience:duckFactor('ambience'),dialogue:duckFactor('dialogue')}};}
  function setCategoryVolume(name,value){
    if(CATEGORIES.indexOf(name)<0)return false;
    settings[name]=clamp01(value);
    if(ctx)applyBusGains(ctx.state==='running'?0.04:0);
    return true;
  }
  function setSubcategoryVolume(name,value){
    if(SUBCATEGORIES.indexOf(name)<0)return false;
    subVolumes[name]=clamp01(value);
    if(ctx)applyBusGains(ctx.state==='running'?0.04:0);
    return true;
  }
  function refreshSettings(){return applySettings(null,{tau:0.06});}

  // ---- source tracking (diagnostics) ----------------------------------------
  function trackSource(node,kind){
    try{
      if(activeSources.has(node))return;
      activeSources.add(node);
      srcStats.started++;srcStats.active=activeSources.size;srcStats.peak=Math.max(srcStats.peak,srcStats.active);
      if(kind==='buffer'&&node.loop===true){srcStats.loopsActive++;srcStats.loopsPeak=Math.max(srcStats.loopsPeak,srcStats.loopsActive);node.__fbCountedLoop=true;}
      if(kind==='osc'){activeOscillators.add(node);srcStats.oscActive=activeOscillators.size;}
      node.addEventListener('ended',function onEnd(){
        try{node.removeEventListener('ended',onEnd);}catch(e){}
        if(!activeSources.has(node))return;
        activeSources.delete(node);srcStats.ended++;srcStats.active=activeSources.size;
        if(node.__fbCountedLoop){node.__fbCountedLoop=false;srcStats.loopsActive=Math.max(0,srcStats.loopsActive-1);}
        if(activeOscillators.has(node)){activeOscillators.delete(node);srcStats.oscActive=activeOscillators.size;}
      });
    }catch(e){}
  }
  function installSourceTracking(){
    if(!ctx||ctx.__fbSourceTracking)return;
    try{
      ctx.__fbSourceTracking=true;
      var c=ctx;
      ['createGain','createBiquadFilter','createStereoPanner','createPanner','createConvolver','createDynamicsCompressor','createOscillator','createBufferSource'].forEach(function(fn){
        if(typeof c[fn]!=='function'||c[fn].__fbCounted)return;
        var orig=c[fn];
        var counted=function(){
          var n=orig.apply(c,arguments);
          try{
            if(fn==='createGain')nodeStats.gain++;
            else if(fn==='createBiquadFilter'){nodeStats.filter++;if(n&&(fn==='createBiquadFilter'))n.__fbFilter=true;}
            else if(fn==='createStereoPanner'||fn==='createPanner')nodeStats.panner++;
            else if(fn==='createConvolver')nodeStats.convolver++;
            else if(fn==='createDynamicsCompressor')nodeStats.compressor++;
            else if(fn==='createOscillator')nodeStats.oscillator++;
            else if(fn==='createBufferSource')nodeStats.bufferSource++;
          }catch(e){}
          return n;
        };
        counted.__fbCounted=true;
        try{Object.defineProperty(counted,'__fbOrig',{value:orig});}catch(e){}
        c[fn]=counted;
      });
      var bufProto=win.AudioBufferSourceNode&&win.AudioBufferSourceNode.prototype;
      var oscProto=win.OscillatorNode&&win.OscillatorNode.prototype;
      function wrapStart(proto,kind){
        if(!proto||typeof proto.start!=='function'||proto.start.__fbTracked)return;
        var orig=proto.start;
        proto.start=function(){
          try{trackSource(this,kind);}catch(e){}
          return orig.apply(this,arguments);
        };
        proto.start.__fbTracked=true;
        try{proto.start.__fbOrig=orig;}catch(e){}
      }
      wrapStart(bufProto,'buffer');
      wrapStart(oscProto,'osc');
    }catch(e){recordError('installSourceTracking',e);}
  }

  // ---- FB-009 mixer compatibility -------------------------------------------
  function neutralizeMixer(){
    try{
      var mix=win.FreebuffAgentAudio&&win.FreebuffAgentAudio.defaultMixer;
      if(!mix)return false;
      if(mix===mixerHooked)return true;
      if(typeof mix.apply==='function'){
        var origApply=mix.apply;
        mix.apply=function(s){
          try{mgr.applySettings(s);}catch(e){}
          try{return origApply.call(mix,{audio:UNITY_AUDIO});}catch(e){return mix;}
        };
      }
      if(typeof mix.suspendAll==='function'){
        var origSus=mix.suspendAll;
        mix.suspendAll=function(){
          var n=origSus.apply(mix,arguments);
          try{mgr.pause('interface');}catch(e){}
          return n;
        };
      }
      if(typeof mix.resumeAll==='function'){
        var origRes=mix.resumeAll;
        mix.resumeAll=function(){
          var n=origRes.apply(mix,arguments);
          try{mgr.resume();}catch(e){}
          return n;
        };
      }
      if(typeof mix.setCreationHint==='function'){
        var origHint=mix.setCreationHint;
        mix.setCreationHint=function(cat,holdMs){
          var r=origHint.apply(mix,arguments);
          try{if(cat==='music'||cat==='dialogue'||cat==='sfx'||cat==='ambience')mgr.setCreationHint(cat,holdMs||60);}catch(e){}
          return r;
        };
      }
      mixerHooked=mix;
      // Neutralize the FB-009 mixer's own gains with the ORIGINAL apply (calling
      // the wrapped apply here would push unity into the manager), then reload
      // the persisted audio settings so they are never overwritten by unity.
      try{if(typeof origApply==='function')origApply.call(mix,{audio:UNITY_AUDIO});else if(typeof mix.apply==='function')mix.apply({audio:UNITY_AUDIO});}catch(e){}
      try{mgr.applySettings(null,{tau:0.02});}catch(e){}
      return true;
    }catch(e){recordError('neutralizeMixer',e);return false;}
  }
  function hookPoll(){
    if(mgr.disposed)return;
    if(!mixerHooked)neutralizeMixer();
    try{
      var proto=win.AudioNode&&win.AudioNode.prototype;
      if(proto&&typeof proto.connect==='function'&&!(proto.connect.__fbAudioManagerWrapperV1&&proto.connect.__fbAudioOwner===mgr))installConnect();
      var AC=win.AudioContext;
      if(typeof AC==='function'&&(!AC.__fbAudioManagerWrapperV1||AC.__fbAudioOwner!==mgr))installConstructors();
    }catch(e){}
  }

  // ---- lifecycle ------------------------------------------------------------
  function onContextState(){
    try{
      lifecycle.contextState=ctx.state;
      if(ctx.state==='running'){
        lifecycle.unlocked=true;lifecycle.interrupted=false;
        if(lifecycle.needsGesture){lifecycle.needsGesture=false;}
        hideRecovery();
      }else if(ctx.state==='suspended'||ctx.state==='interrupted'){
        if(ctx.state==='interrupted')lifecycle.interrupted=true;
        if(lifecycle.unlocked&&!lifecycle.paused&&!lifecycle.hidden&&mgr.started){
          lifecycle.needsGesture=true;
          showRecovery();
        }
      }
    }catch(e){recordError('statechange',e);}
  }
  function unlock(){
    try{
      var c=getContext();
      if(!c)return Promise.resolve(false);
      lifecycle.unlocked=true;
      if(lifecycle.paused||lifecycle.hidden)return Promise.resolve(c.state==='running');
      if(c.state==='running'){lifecycle.needsGesture=false;hideRecovery();return Promise.resolve(true);}
      var p;
      try{p=c.resume();}catch(e){recordError('unlock-resume',e);return Promise.resolve(false);}
      return Promise.resolve(p).then(function(){
        var ok=ctx.state==='running';
        if(ok){lifecycle.unlocked=true;lifecycle.needsGesture=false;hideRecovery();}
        return ok;
      }).catch(function(e){recordError('unlock',e);return false;});
    }catch(e){recordError('unlock',e);return Promise.resolve(false);}
  }
  function onGesture(ev){
    try{
      if(ev&&ev.isTrusted===false)return;
      lifecycle.lastGestureAt=nowReal();
      if(!ctx)return;
      if(lifecycle.paused||lifecycle.hidden)return;
      if(ctx.state!=='running')unlock();
    }catch(e){}
  }
  function onVisibility(){
    try{
      var hidden=!!doc.hidden;
      if(hidden){
        if(lifecycle.hidden)return;
        lifecycle.hidden=true;
        lifecycle.wasRunningBeforeHidden=!!(ctx&&ctx.state==='running');
        if(ctx&&ctx.state==='running'){try{var p=ctx.suspend();if(p&&p.catch)p.catch(function(){});}catch(e){}}
      }else{
        if(!lifecycle.hidden)return;
        lifecycle.hidden=false;
        if(ctx&&lifecycle.wasRunningBeforeHidden&&!lifecycle.paused){
          try{
            var pr=ctx.resume();
            if(pr&&pr.then)pr.then(function(){if(ctx.state!=='running'){lifecycle.needsGesture=true;showRecovery();}}).catch(function(){lifecycle.needsGesture=true;showRecovery();});
            else if(ctx.state!=='running'){lifecycle.needsGesture=true;showRecovery();}
          }catch(e){lifecycle.needsGesture=true;showRecovery();}
        }
        lastTickReal=0;
      }
    }catch(e){recordError('visibility',e);}
  }
  function onPageHide(ev){
    try{
      if(ev&&ev.persisted){if(ctx&&ctx.state==='running'){try{ctx.suspend();}catch(e){}}return;}
      dispose({closeContext:true,keepInstance:false});
    }catch(e){}
  }
  function onPageShow(ev){
    try{
      if(ev&&ev.persisted){lifecycle.hidden=false;if(ctx&&ctx.state!=='running'&&!lifecycle.paused)unlock();}
    }catch(e){}
  }
  function installLifecycle(){
    if(lifecycle.installed)return;
    lifecycle.installed=true;
    if(doc){
      lifecycle.visibilityHandler=onVisibility;
      try{doc.addEventListener('visibilitychange',onVisibility);}catch(e){}
      lifecycle.pagehideHandler=onPageHide;
      try{win.addEventListener('pagehide',onPageHide);}catch(e){}
      lifecycle.pageshowHandler=onPageShow;
      try{win.addEventListener('pageshow',onPageShow);}catch(e){}
      var types=['pointerdown','touchstart','touchend','click','keydown'];
      types.forEach(function(t){
        try{
          var h=function(ev){onGesture(ev);};
          win.addEventListener(t,h,{capture:true,passive:true});
          lifecycle.gestureHandlers.push({type:t,fn:h,opts:{capture:true,passive:true}});
        }catch(e){}
      });
    }
    lifecycle.hidden=!!(doc&&doc.hidden);
  }
  function uninstallLifecycle(){
    if(!lifecycle.installed)return;
    lifecycle.installed=false;
    try{if(lifecycle.visibilityHandler&&doc)doc.removeEventListener('visibilitychange',lifecycle.visibilityHandler);}catch(e){}
    try{if(lifecycle.pagehideHandler)win.removeEventListener('pagehide',lifecycle.pagehideHandler);}catch(e){}
    try{if(lifecycle.pageshowHandler)win.removeEventListener('pageshow',lifecycle.pageshowHandler);}catch(e){}
    lifecycle.gestureHandlers.forEach(function(h){try{win.removeEventListener(h.type,h.fn,h.opts);}catch(e){}});
    lifecycle.gestureHandlers=[];
  }
  function showRecovery(){
    if(!config.recoveryUi||!doc||!lifecycle.unlocked)return;
    try{
      if(lifecycle.paused)return;
      if(!recoveryBtn){
        recoveryBtn=doc.createElement('button');
        recoveryBtn.id='fb015-audio-recovery';
        recoveryBtn.type='button';
        recoveryBtn.textContent='TAP FOR SOUND';
        recoveryBtn.setAttribute('aria-label','Restore game audio');
        recoveryBtn.style.cssText='position:fixed;top:calc(env(safe-area-inset-top,0px) + 6px);left:50%;transform:translateX(-50%);z-index:2600;padding:5px 12px;font:bold 10px monospace;letter-spacing:.08em;background:#16241b;color:#d7e8d2;border:1px solid #647a65;border-radius:2px;opacity:.92;touch-action:manipulation;display:none;';
        recoveryBtn.addEventListener('click',function(e){if(e&&e.stopPropagation)e.stopPropagation();unlock();},{passive:true});
        (doc.body||doc.documentElement).appendChild(recoveryBtn);
      }
      recoveryBtn.style.display='block';
    }catch(e){}
  }
  function hideRecovery(){
    try{
      if(recoveryTimer){win.clearTimeout(recoveryTimer);recoveryTimer=null;}
      if(recoveryBtn)recoveryBtn.style.display='none';
    }catch(e){}
  }

  // ---- assets ---------------------------------------------------------------
  function decodeAudio(c,arrayBuffer){
    return new Promise(function(resolve,reject){
      var done=false;
      function ok(b){if(done)return;done=true;resolve(b);}
      function no(e){if(done)return;done=true;reject(e);}
      try{
        var p=c.decodeAudioData(arrayBuffer,ok,no);
        if(p&&typeof p.then==='function')p.then(ok,no);
      }catch(e){no(e);}
    });
  }
  function cacheStatus(){
    var used=0;assetCache.forEach(function(v){used++;});
    return {entries:used,max:config.maxCachedAssets,loading:assetLoading.size,keys:Array.from(assetCache.keys())};
  }
  function evictCache(){
    try{
      while(assetCache.size>config.maxCachedAssets){
        var victim=null,victimAt=Infinity;
        assetCache.forEach(function(v,k){
          if(v.refs>0||v.pinned||v.sceneCurrent)return;
          if(v.lastUsed<victimAt){victimAt=v.lastUsed;victim=k;}
        });
        if(!victim)break;
        assetCache.delete(victim);
      }
    }catch(e){}
  }
  function loadAsset(def){
    def=def||{};var key=def.key||def.url;if(!key)return Promise.resolve(null);
    if(assetCache.has(key)){
      var e=assetCache.get(key);e.lastUsed=nowReal();e.refs++;if(def.owner&&!e.owner)e.owner=def.owner;
      return Promise.resolve(e.buffer);
    }
    if(assetLoading.has(key))return assetLoading.get(key);
    var c=ensureContext();
    if(!c)return Promise.resolve(null);
    var owner=def.owner||null;
    var job;
    if(def.buffer){job=Promise.resolve(def.buffer);}
    else if(typeof def.decode==='function'){
      job=Promise.resolve().then(function(){return def.decode(c,key);});
    }else if(typeof def.url==='string'&&typeof win.fetch==='function'){
      job=win.fetch(def.url).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.arrayBuffer();}).then(function(ab){return decodeAudio(c,ab);});
    }else{return Promise.resolve(null);}
    job=job.then(function(buffer){
      assetLoading.delete(key);
      if(!buffer||!isFinite(buffer.duration)||buffer.duration<=0){recordError('loadAsset','invalid buffer for '+key);return null;}
      if(assetCache.has(key)){var old=assetCache.get(key);return old.buffer;}
      var entry={key:key,buffer:buffer,duration:buffer.duration,owner:owner,refs:(def.keep?1:0),pinned:!!def.pinned,lastUsed:nowReal(),createdAt:nowReal()};
      assetCache.set(key,entry);
      evictCache();
      return buffer;
    }).catch(function(e){assetLoading.delete(key);recordError('loadAsset:'+key,e);return null;});
    assetLoading.set(key,job);
    return job;
  }
  function createProceduralAsset(key,fn,opt){
    opt=opt||{};
    if(assetCache.has(key)){var e=assetCache.get(key);e.lastUsed=nowReal();return e.buffer;}
    var c=ensureContext();if(!c)return null;
    try{
      var b=fn(c,mgr);
      if(!b||!isFinite(b.duration)||b.duration<=0)throw Error('invalid procedural buffer');
      assetCache.set(key,{key:key,buffer:b,duration:b.duration,owner:opt.owner||null,refs:opt.keep?1:0,pinned:!!opt.pinned,lastUsed:nowReal(),createdAt:nowReal()});
      evictCache();
      return b;
    }catch(err){recordError('createProceduralAsset:'+key,err);return null;}
  }
  function getAsset(key){var e=assetCache.get(key);if(!e)return null;e.lastUsed=nowReal();return e.buffer;}
  function hasAsset(key){return assetCache.has(key);}
  function releaseAsset(key){
    var e=assetCache.get(key);if(!e)return false;
    e.refs=Math.max(0,e.refs-1);
    if(e.refs===0&&!e.pinned&&e.evictNow){assetCache.delete(key);return true;}
    return false;
  }

  // ---- spatial / occlusion --------------------------------------------------
  function emitterPos(e){return e.def.position||{x:0,y:0};}
  function attenuation(def,dist){
    var range=num(def.range,12),ref=Math.max(0.01,num(def.refDistance,0.5));
    if(!(dist<range))return 0;
    var mode=def.rolloff||'quadratic';
    var att;
    if(mode==='linear'){att=clamp(1-dist/range,0,1);}
    else if(mode==='inverse'){
      var k=num(def.rolloffFactor,1);
      var inv=dist<=ref?1:(ref/(ref+k*(dist-ref)));
      var edge=clamp((range-dist)/(range*0.25),0,1);
      att=inv*edge;
    }else{
      var f=clamp(1-dist/range,0,1);att=f*f;
    }
    if(dist<ref)att=1;
    return clamp(att,0,1);
  }
  function wallRunsBetween(from,to){
    if(!occlusionFns.isSolidTile||!config.metersPerUnit)return 0;
    try{
      var mpu=config.metersPerUnit;
      var ax=from.x/mpu,ay=from.y/mpu,bx=to.x/mpu,by=to.y/mpu;
      var x=Math.floor(ax),y=Math.floor(ay),ex=Math.floor(bx),ey=Math.floor(by);
      if(x===ex&&y===ey)return 0;
      var dx=bx-ax,dy=by-ay,sx=Math.sign(dx),sy=Math.sign(dy);
      var tDeltaX=dx===0?Infinity:Math.abs(1/dx),tDeltaY=dy===0?Infinity:Math.abs(1/dy);
      var tMaxX=dx===0?Infinity:(dx<0?ax-x:x+1-ax)*tDeltaX;
      var tMaxY=dy===0?Infinity:(dy<0?ay-y:y+1-ay)*tDeltaY;
      var inSolid=!!occlusionFns.isSolidTile(x,y),runs=0,steps=0;
      while((x!==ex||y!==ey)&&steps++<128){
        if(Math.abs(tMaxX-tMaxY)<1e-9){x+=sx;y+=sy;tMaxX+=tDeltaX;tMaxY+=tDeltaY;}
        else if(tMaxX<tMaxY){x+=sx;tMaxX+=tDeltaX;}else{y+=sy;tMaxY+=tDeltaY;}
        if(x===ex&&y===ey)break; // never count the endpoint cell
        var solid=!!occlusionFns.isSolidTile(x,y);
        if(solid&&!inSolid)runs++;
        inSolid=solid;
      }
      return runs;
    }catch(e){return 0;}
  }
  function doorSignature(){
    try{if(typeof occlusionFns.doorRevision==='function')return String(occlusionFns.doorRevision()==null?'0':occlusionFns.doorRevision());}catch(e){}
    return '0';
  }
  function computeOcclusion(fromM,toM,def){
    var prof=config.occlusion;
    if(def&&def.occlusionProfile)prof=merge(prof,def.occlusionProfile);
    var baseCutoff=num(def&&def.baseCutoff,prof.baseCutoff||6000);
    var walls=wallRunsBetween(fromM,toM);
    var doorRes={closed:0,open:0};
    if(typeof occlusionFns.doorQuery==='function'){
      try{var r=occlusionFns.doorQuery(fromM,toM,def);if(r){doorRes.closed=Math.max(0,num(r.closed,0));doorRes.open=Math.max(0,num(r.open,0));}}catch(e){recordError('doorQuery',e);}
    }
    var gain=1,cut=1;
    var wc=Math.min(walls,prof.maxWalls||4);
    if(wc>0){gain*=Math.pow(prof.wallGain,wc);cut*=Math.pow(prof.wallCutoffFactor,wc);}
    if(doorRes.closed>0.001){gain*=Math.pow(prof.doorGain,doorRes.closed);cut*=Math.pow(prof.doorCutoffFactor,doorRes.closed);}
    if(doorRes.open>0&&doorRes.closed<=0.001){gain*=prof.doorwayGain;cut*=prof.doorwayCutoffFactor;}
    else if(doorRes.open>0){/* partially open leaf: closed weight already interpolates */}
    var cls='clear';
    if(walls>0&&doorRes.closed>0.15)cls=walls>1?'wall+door':'wall+door';
    else if(walls>1)cls='multi-wall';
    else if(walls>0)cls='wall';
    else if(doorRes.closed>0.15)cls='door';
    else if(doorRes.open>0)cls='doorway';
    return {cls:cls,walls:walls,closedDoors:Math.round(doorRes.closed*100)/100,openDoors:doorRes.open,
      gain:clamp(gain,0,1),cutoff:Math.max(prof.minCutoff,baseCutoff*cut)};
  }
  function spatialFor(def,pos){
    var lx=listener.x,ly=listener.y;
    var dx=pos.x-lx,dy=pos.y-ly,d=Math.hypot(dx,dy);
    var range=num(def.range,12),ref=Math.max(0.01,num(def.refDistance,0.5));
    var base=attenuation(def,d);
    var occ=def.occlusion===false?{cls:'clear',walls:0,closedDoors:0,openDoors:0,gain:1,cutoff:num(def.baseCutoff,20000)}:computeOcclusion(listener,pos,def);
    var g=clamp(base*occ.gain*num(def.maxGain,1),clamp(num(def.minGain,0),0,1),num(def.maxGain,1));
    if(d>=range)g=0;
    var pan=0;
    if(d>0.01){pan=(-Math.sin(listener.angle)*dx+Math.cos(listener.angle)*dy)/d;pan=clamp(pan,-1,1);}
    return {dist:d,attenuation:base,gain:g,cutoff:occ.cutoff,pan:pan,occlusion:occ,baseCutoff:def.baseCutoff};
  }
  function listenerOk(){return listener.set;}

  // ---- voices ---------------------------------------------------------------
  function activeVoiceCounts(){
    var oneshot=0,loop=0,dialogue=0;
    for(var i=0;i<voices.length;i++){var v=voices[i];if(!v||v.done)continue;if(v.kind==='oneshot')oneshot++;else if(v.kind==='loop')loop++;else if(v.kind==='dialogue')dialogue++;}
    return {oneshot:oneshot,loop:loop,dialogue:dialogue};
  }
  function ownerVoiceCount(owner,kind){
    if(!owner)return 0;var n=0;
    for(var i=0;i<voices.length;i++){var v=voices[i];if(v&&!v.done&&v.owner===owner&&(!kind||v.kind===kind))n++;}
    return n;
  }
  function requestOneShotSlot(priority,owner){
    var lim=config.limits,cnt=activeVoiceCounts();
    var reserved=(priority>=4)?lim.reserveForCritical:0;
    var limit=Math.max(0,lim.maxOneShots-reserved);
    var ownerOk=!owner||!lim.maxPerOwner||ownerVoiceCount(owner,'oneshot')<lim.maxPerOwner;
    if(cnt.oneshot<limit&&ownerOk)return {ok:true};
    // Preemption: only voices of strictly lower importance (priority number bigger)
    // and priority >= 3 can be replaced. Dialogue, music and priority 2 feedback
    // are never evicted by this path.
    var victim=null;
    for(var i=0;i<voices.length;i++){
      var v=voices[i];if(!v||v.done||v.kind!=='oneshot')continue;
      if(v.priority>=3&&v.priority>priority){
        if(!victim||v.priority>victim.priority||(v.priority===victim.priority&&v.startedAt<victim.startedAt))victim=v;
      }
    }
    if(victim){try{victim._stopInternal(0.03,true);}catch(e){}return {ok:true,evicted:victim.id};}
    return {ok:false,reason:'voice-limit'};
  }
  function requestLoopSlot(priority,owner){
    var lim=config.limits,cnt=activeVoiceCounts();
    var ownerOk=!owner||!lim.maxPerOwner||ownerVoiceCount(owner,'loop')<lim.maxPerOwner;
    if(cnt.loop<lim.maxLoops&&ownerOk)return {ok:true};
    var victim=null;
    for(var i=0;i<voices.length;i++){
      var v=voices[i];if(!v||v.done||v.kind!=='loop'||v.priority<3)continue;
      if(v.priority>priority&&(!victim||v.priority>victim.priority))victim=v;
    }
    if(victim){try{victim._stopInternal(0.05,true);}catch(e){}return {ok:true,evicted:victim.id};}
    return {ok:false,reason:'voice-limit'};
  }
  function resolveBuffer(opts){
    if(opts.buffer)return opts.buffer;
    var key=opts.assetKey||opts.key;
    if(key){var b=getAsset(key);if(b)return b;}
    return null;
  }
  function makePanNode(){
    try{if(ctx&&typeof ctx.createStereoPanner==='function')return ctx.createStereoPanner();}catch(e){}
    return null;
  }
  function removeVoice(v){
    var i=voices.indexOf(v);if(i>=0)voices.splice(i,1);
    v.done=true;
  }
  function makeHandle(v){
    var h={
      ok:true,id:v.id,kind:v.kind,owner:v.owner,priority:v.priority,category:v.category,subcategory:v.subcategory,
      stop:function(fadeMs){try{v.stop(fadeMs);}catch(e){}return true;},
      cancel:function(fadeMs){try{v.cancel(fadeMs);}catch(e){}return true;},
      setGain:function(g){try{v.setGain(g);}catch(e){}return h;},
      setPosition:function(x,y){try{v.setPosition(x,y);}catch(e){}return h;},
      isActive:function(){return !v.done;},
      onEnded:function(fn){try{v.addEndedListener(fn);}catch(e){}return h;},
      onCanceled:function(fn){try{v.addCanceledListener(fn);}catch(e){}return h;},
      info:function(){return v.info();}
    };
    v.handle=h;return h;
  }
  function createVoice(opt){
    // opt: kind, sourceNode, gainNode, filterNode, panNode, busNode, category,
    // subcategory, owner, priority, baseGain, buffer, metadata, loop
    var v={id:++voiceSeq,kind:opt.kind,owner:opt.owner||null,priority:num(opt.priority,5),category:opt.category||'sfx',subcategory:opt.subcategory||'default',
      source:opt.source,gain:opt.gain,filter:opt.filter||null,panNode:opt.panNode||null,extra:opt.extra||null,
      baseGain:num(opt.baseGain,1),startedAt:nowReal(),ctxStartedAt:ctx?ctx.currentTime:0,endedAt:0,done:false,canceled:false,
      endedListeners:[],canceledListeners:[],metadata:opt.metadata||null,loop:!!opt.loop,
      bufferDuration:opt.bufferDuration||0,phaseOffset:num(opt.phaseOffset,0),startedOffset:num(opt.phaseOffset,0),
      spatial:opt.spatial||null,emitterId:opt.emitterId||null,followEmitter:opt.followEmitter||null,
      duckId:opt.duckId||null,onEndedCb:opt.onEnded||null,onCanceledCb:opt.onCanceled||null,
      _stopping:false,_nodes:[opt.source,opt.gain,opt.filter,opt.panNode].concat(opt.extra||[]).filter(Boolean)
    };
    function cleanup(){
      if(v.done)return;v.done=true;v.endedAt=nowReal();removeVoice(v);
      try{if(v.source)v.source.onended=null;}catch(e){}
      for(var i=0;i<v._nodes.length;i++){try{v._nodes[i].disconnect();}catch(e){}}
      if(v.filter)managedStats.filtersActive=Math.max(0,managedStats.filtersActive-1);
      if(v.panNode)managedStats.pannersActive=Math.max(0,managedStats.pannersActive-1);
      if(v.duckId)try{unduck(v.duckId);}catch(e){}
      if(v.kind==='music'&&musicVoice===v)musicVoice=null;
      if(v.kind==='emitter'&&v.emitterRef){/* emitter handles its own voice */}
      var evt={id:v.id,kind:v.kind,owner:v.owner,priority:v.priority,canceled:v.canceled,reason:v.canceled?'canceled':'ended',durationMs:v.endedAt-v.startedAt,metadata:v.metadata};
      if(v.canceled){
        v.canceledListeners.slice().forEach(function(fn){try{fn(evt);}catch(e){recordError('onCanceled',e);}});
        if(typeof v.onCanceledCb==='function')try{v.onCanceledCb(evt);}catch(e){recordError('onCanceled',e);}
      }else{
        v.endedListeners.slice().forEach(function(fn){try{fn(evt);}catch(e){recordError('onEnded',e);}});
        if(typeof v.onEndedCb==='function')try{v.onEndedCb(evt);}catch(e){recordError('onEnded',e);}
      }
    }
    v._cleanup=cleanup;
    v.addEndedListener=function(fn){if(typeof fn==='function')v.endedListeners.push(fn);};
    v.addCanceledListener=function(fn){if(typeof fn!=='function')return;if(v.done&&v.canceled){try{fn({id:v.id,kind:v.kind,owner:v.owner,canceled:true,reason:'canceled'});}catch(e){}}else v.canceledListeners.push(fn);};
    v.stop=function(fadeMs){v._stopInternal(fadeMs||0,false);};
    v.cancel=function(fadeMs){v.canceled=true;v._stopInternal(fadeMs===undefined?0.04:fadeMs,false);};
    v.setGain=function(g){v.baseGain=clamp(num(g,1),0,8);try{if(v.gain)v.gain.gain.setTargetAtTime(v.baseGain*(v.spatial?v.spatial.gain:1),ctx.currentTime,0.03);}catch(e){}};
    v.setPosition=function(x,y){if(v.spatial)v.spatial.pos={x:x,y:y};};
    v._stopInternal=function(fadeMs,preempted){
      if(v.done||v._stopping)return;v._stopping=true;if(preempted&&v.kind==='oneshot'){/* preempted voice is canceled */v.canceled=false;}
      try{
        var t=ctx?ctx.currentTime:0;
        if(fadeMs>0&&v.gain){try{v.gain.gain.cancelScheduledValues(t);v.gain.gain.setTargetAtTime(0.0001,t,Math.max(0.005,fadeMs/3));}catch(e){}}
        else if(v.gain){try{v.gain.gain.setValueAtTime(0.0001,t);}catch(e){}}
        if(v.source){try{v.source.stop(t+(fadeMs>0?fadeMs+0.03:0.01));}catch(e){try{cleanup();}catch(e2){}}}
        else cleanup();
      }catch(e){cleanup();}
    };
    v.info=function(){
      return {id:v.id,kind:v.kind,owner:v.owner,priority:v.priority,category:v.category,subcategory:v.subcategory,
        active:!v.done,canceled:v.canceled,ageMs:nowReal()-v.startedAt,spatial:v.spatial?{dist:v.spatial.dist,gain:v.spatial.gain,occlusion:v.spatial.occlusion.cls}:null};
    };
    // Wire up ended + error handling after caller starts the source.
    v._attachEnded=function(){
      if(!v.source)return;
      try{
        v.source.onended=function(){try{cleanup();}catch(e){recordError('voice-cleanup',e);}};
      }catch(e){}
    };
    return v;
  }
  function startSourceSafely(source,when,offset){
    try{
      if(offset!==undefined&&offset!==null)source.start(when,offset);
      else source.start(when);
      return true;
    }catch(e){recordError('source.start',e);try{source.start();return true;}catch(e2){return false;}}
  }

  // ---- one-shot / loop ------------------------------------------------------
  function playOneShot(opt){
    opt=opt||{};
    try{
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      if(lifecycle.paused)return {ok:false,reason:'paused'};
      if(lifecycle.hidden)return {ok:false,reason:'hidden'};
      var c=ensureContext();if(!c)return {ok:false,reason:'no-audio-context'};
      if(c.state!=='running')return {ok:false,reason:'suspended'};
      var buf=resolveBuffer(opt);if(!buf)return {ok:false,reason:'asset-not-loaded'};
      var priority=num(opt.priority,opt.positional?PRIORITY.VOCALIZATION:PRIORITY.ENVIRONMENT);
      var cat=opt.category||'sfx';
      var sub=opt.subcategory||(cat==='ambience'?'ambience':'default');
      if(SUBCATEGORIES.indexOf(sub)<0)sub='default';
      var slot=requestOneShotSlot(priority,opt.owner||null);
      if(!slot.ok)return slot;
      var spatial=null,pos=null;
      if(opt.positional&&opt.position){pos=opt.position;spatial=spatialFor(opt,pos);}
      else if(opt.positional&&opt.emitterId){var em=emitterMap.get(opt.emitterId);if(em){pos=em.def.position||{x:0,y:0};spatial=spatialFor(merge(em.def,opt),pos);}}
      var src=c.createBufferSource();src.buffer=buf;try{src.playbackRate.value=clamp(num(opt.rate,1),0.25,4);}catch(e){}
      var gain=c.createGain();var baseGain=num(opt.gain,1)*(spatial?spatial.gain:1)*(opt.positional&&!spatial?0:1);
      if(opt.fadeInMs>0){gain.gain.setValueAtTime(0.0001,c.currentTime);gain.gain.setTargetAtTime(baseGain,c.currentTime,Math.max(0.005,opt.fadeInMs/3000));}
      else gain.gain.value=baseGain;
      var filter=null;
      var cutoff=opt.cutoff||(spatial&&spatial.occlusion&&spatial.occlusion.cls!=='clear'?spatial.occlusion.cutoff:null);
      if(cutoff&&cutoff<19000){filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=cutoff;managedStats.filtersActive++;}
      var panNode=null,panVal=spatial?spatial.pan:clamp(num(opt.pan,0),-1,1);
      if(c.createStereoPanner){panNode=c.createStereoPanner();panNode.pan.value=panVal;managedStats.pannersActive++;}
      var bus=null;
      if(cat==='dialogue')bus=buses.dialogue;else if(cat==='music')bus=buses.music;else if(cat==='ambience')bus=opt.legacyRoute?buses.ambienceInput:buses.subs.ambience;else bus=buses.subs[sub]||buses.sfx;
      try{
        var chainStart=src;
        if(filter){rawConnect(chainStart,filter);chainStart=filter;}
        rawConnect(chainStart,gain);
        if(panNode){rawConnect(gain,panNode);rawConnect(panNode,bus);}else rawConnect(gain,bus);
      }catch(e){recordError('oneshot-connect',e);try{src.disconnect();gain.disconnect();if(filter)filter.disconnect();if(panNode)panNode.disconnect();}catch(_){}return {ok:false,reason:'connect-failed'};}
      var v=createVoice({kind:'oneshot',source:src,gain:gain,filter:filter,panNode:panNode,owner:opt.owner||null,priority:priority,category:cat,subcategory:sub,
        baseGain:num(opt.gain,1),bufferDuration:buf.duration,spatial:spatial?{pos:pos,dist:spatial.dist,gain:spatial.gain,occlusion:spatial.occlusion,pan:panVal,cutoff:cutoff}:null,
        metadata:opt.metadata||null,onEnded:opt.onEnded,onCanceled:opt.onCanceled});
      v._attachEnded();
      voices.push(v);
      activeOneShots=activeVoiceCounts().oneshot;peakOneShots=Math.max(peakOneShots,activeOneShots);
      startSourceSafely(src,c.currentTime,opt.offset);
      return makeHandle(v);
    }catch(e){recordError('playOneShot',e);return {ok:false,reason:'error',error:String(e&&e.message||e)};}
  }
  function createLoop(opt){
    opt=opt||{};
    try{
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      if(lifecycle.paused)return {ok:false,reason:'paused'};
      var c=ensureContext();if(!c)return {ok:false,reason:'no-audio-context'};
      if(c.state!=='running')return {ok:false,reason:'suspended'};
      var buf=resolveBuffer(opt);if(!buf)return {ok:false,reason:'asset-not-loaded'};
      var priority=num(opt.priority,PRIORITY.ENVIRONMENT);
      var cat=opt.category||'sfx';var sub=opt.subcategory||(cat==='ambience'?'ambience':'default');
      var slot=requestLoopSlot(priority,opt.owner||null);if(!slot.ok)return slot;
      var src=c.createBufferSource();src.buffer=buf;src.loop=opt.loop!==false;try{src.playbackRate.value=clamp(num(opt.rate,1),0.25,4);}catch(e){}
      var gain=c.createGain();var baseGain=num(opt.gain,1);
      gain.gain.value=opt.fadeInMs>0?0.0001:baseGain;
      var filter=null;if(opt.cutoff&&opt.cutoff<19000){filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=opt.cutoff;managedStats.filtersActive++;}
      var panNode=null;if(c.createStereoPanner){panNode=c.createStereoPanner();panNode.pan.value=clamp(num(opt.pan,0),-1,1);managedStats.pannersActive++;}
      var bus=busForCategory(opt.route||cat,false)||buses.sfx;
      if(cat==='music')bus=buses.music;if(cat==='dialogue')bus=buses.dialogue;
      var chainStart=src;if(filter){rawConnect(chainStart,filter);chainStart=filter;}rawConnect(chainStart,gain);if(panNode){rawConnect(gain,panNode);rawConnect(panNode,bus);}else rawConnect(gain,bus);
      var v=createVoice({kind:'loop',source:src,gain:gain,filter:filter,panNode:panNode,owner:opt.owner||null,priority:priority,category:cat,subcategory:sub,
        baseGain:baseGain,bufferDuration:buf.duration,loop:true,phaseOffset:num(opt.offset,0),metadata:opt.metadata||null,onEnded:opt.onEnded,onCanceled:opt.onCanceled});
      v._attachEnded();voices.push(v);
      if(opt.fadeInMs>0){try{gain.gain.setTargetAtTime(baseGain,c.currentTime,Math.max(0.005,opt.fadeInMs/3000));}catch(e){}}
      startSourceSafely(src,c.currentTime,opt.offset!==undefined?opt.offset:undefined);
      var cnt=activeVoiceCounts();activeLoops=cnt.loop;peakLoops=Math.max(peakLoops,activeLoops);
      return makeHandle(v);
    }catch(e){recordError('createLoop',e);return {ok:false,reason:'error',error:String(e&&e.message||e)};}
  }

  // ---- music ----------------------------------------------------------------
  function startMusic(opt){
    opt=opt||{};
    try{
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      var c=ensureContext();if(!c)return {ok:false,reason:'no-audio-context'};
      if(c.state!=='running')return {ok:false,reason:'suspended'};
      var buf=resolveBuffer(opt);if(!buf)return {ok:false,reason:'asset-not-loaded'};
      if(musicVoice&&!musicVoice.done)stopMusic({fadeMs:opt.crossfadeMs!==undefined?opt.crossfadeMs:num(opt.fadeOutMs,400)});
      var src=c.createBufferSource();src.buffer=buf;src.loop=opt.loop!==false;
      var gain=c.createGain();var target=clamp(num(opt.gain,1),0,4);
      var fadeIn=num(opt.fadeInMs,400);
      gain.gain.value=0.0001;
      var filter=null;if(opt.cutoff&&opt.cutoff<19000){filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=opt.cutoff;managedStats.filtersActive++;}
      var chainStart=src;if(filter){rawConnect(chainStart,filter);chainStart=filter;}rawConnect(chainStart,gain);rawConnect(gain,buses.music);
      var v=createVoice({kind:'music',source:src,gain:gain,filter:filter,owner:opt.owner||null,priority:PRIORITY.ESSENTIAL_DIALOGUE,category:'music',subcategory:'default',
        baseGain:target,bufferDuration:buf.duration,loop:true,phaseOffset:num(opt.offset,0),metadata:opt.metadata||null,onEnded:opt.onEnded,onCanceled:opt.onCanceled});
      v._attachEnded();voices.push(v);musicVoice=v;activeMusic=1;
      if(fadeIn>0){try{gain.gain.setTargetAtTime(target,c.currentTime,Math.max(0.01,fadeIn/3000));}catch(e){}}else{try{gain.gain.value=target;}catch(e){}}
      startSourceSafely(src,c.currentTime,opt.offset!==undefined?opt.offset:undefined);
      // gain modulation helper for future crossfades
      v.setTargetGain=function(g,tauMs){target=clamp(num(g,1),0,4);try{gain.gain.setTargetAtTime(target,c.currentTime,Math.max(0.01,num(tauMs,200)/3000));}catch(e){}};
      return makeHandle(v);
    }catch(e){recordError('startMusic',e);return {ok:false,reason:'error'};}
  }
  function stopMusic(opt){
    opt=opt||{};
    try{if(!musicVoice||musicVoice.done)return false;var fade=num(opt.fadeMs,600);if(fade>0)musicVoice.stop(fade);else musicVoice.cancel(0.02);activeMusic=0;return true;}catch(e){recordError('stopMusic',e);return false;}
  }

  // ---- dialogue -------------------------------------------------------------
  function dialogueList(){var out=[];for(var i=0;i<voices.length;i++)if(voices[i]&&!voices[i].done&&voices[i].kind==='dialogue')out.push(voices[i]);return out;}
  function playDialogue(opt){
    opt=opt||{};
    try{
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      if(lifecycle.paused)return {ok:false,reason:'paused'};
      if(lifecycle.hidden)return {ok:false,reason:'hidden'};
      var c=ensureContext();if(!c)return {ok:false,reason:'no-audio-context'};
      if(c.state!=='running')return {ok:false,reason:'suspended'};
      var buf=resolveBuffer(opt);if(!buf)return {ok:false,reason:'asset-not-loaded'};
      var priority=num(opt.priority,PRIORITY.ESSENTIAL_DIALOGUE);
      var lim=config.limits;
      var active=dialogueList();
      if(active.length){
        // Least important active dialogue voice is the eviction candidate.
        var lowest=active[0];for(var i=1;i<active.length;i++)if(active[i].priority>lowest.priority||(active[i].priority===lowest.priority&&active[i].startedAt<lowest.startedAt))lowest=active[i];
        var incomingMoreImportant=priority<lowest.priority;
        var interruptRequested=opt.interrupt===true||opt.exclusive===true;
        var canReplace=false;
        if(!opt.allowOverlap){
          if(incomingMoreImportant)canReplace=true;
          else if(interruptRequested&&opt.priority<=lowest.priority&&incomingMoreImportant)canReplace=true;
          if(opt.interrupt===true&&incomingMoreImportant)canReplace=true;
        }
        if(!opt.allowOverlap){
          if(!canReplace)return {ok:false,reason:'dialogue-busy',active:lowest.handle?lowest.handle.info():{id:lowest.id,priority:lowest.priority}};
          try{lowest.cancel(num(opt.interruptFadeMs,40)/1000);}catch(e){}
        }else{
          var maxTotal=lim.maxDialogueTotal||2;
          if(active.length>=maxTotal){
            if(incomingMoreImportant){try{lowest.cancel(0.04);}catch(e){}}
            else return {ok:false,reason:'dialogue-busy',active:lowest.handle?lowest.handle.info():{id:lowest.id}};
          }
        }
      }
      var spatial=null,pos=null;
      if(opt.positional){
        if(opt.emitterId){var em=emitterMap.get(opt.emitterId);if(em){pos=em.def.position||{x:0,y:0};spatial=spatialFor(merge(em.def,opt),pos);}}
        else if(opt.position){pos=opt.position;spatial=spatialFor(opt,pos);}
      }
      var src=c.createBufferSource();src.buffer=buf;try{src.playbackRate.value=clamp(num(opt.rate,1),0.25,4);}catch(e){}
      var gain=c.createGain();var base=num(opt.gain,1)*(spatial?spatial.gain:1);
      gain.gain.value=base;
      var filter=null;if(spatial&&spatial.occlusion.cls!=='clear'&&spatial.occlusion.cutoff<19000){filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=spatial.occlusion.cutoff;managedStats.filtersActive++;}
      var panNode=null;if(c.createStereoPanner){panNode=c.createStereoPanner();panNode.pan.value=spatial?spatial.pan:clamp(num(opt.pan,0),-1,1);managedStats.pannersActive++;}
      var route=opt.route||'dialogue';var bus=route==='music'?buses.music:(route==='sfx'?(buses.subs[opt.subcategory||'default']||buses.sfx):buses.dialogue);
      var chainStart=src;if(filter){rawConnect(chainStart,filter);chainStart=filter;}rawConnect(chainStart,gain);if(panNode){rawConnect(gain,panNode);rawConnect(panNode,bus);}else rawConnect(gain,bus);
      var duckId=null;
      if(opt.duck&&isObj(opt.duck)){duckId='fb015-dialogue-duck-'+(++duckSeq);duck(duckId,merge({dialogue:1,master:1},opt.duck));}
      var v=createVoice({kind:'dialogue',source:src,gain:gain,filter:filter,panNode:panNode,owner:opt.owner||null,priority:priority,category:'dialogue',subcategory:'dialogue',
        baseGain:num(opt.gain,1),bufferDuration:buf.duration,spatial:spatial?{pos:pos,dist:spatial.dist,gain:spatial.gain,occlusion:spatial.occlusion,pan:panNode?panNode.pan.value:0,cutoff:filter?filter.frequency.value:null,followEmitter:spatial?opt.emitterId||null:null}:null,
        emitterId:opt.emitterId||null,followEmitter:opt.followEmitter||(spatial?opt.emitterId||null:null),metadata:opt.metadata||null,duckId:duckId,onEnded:opt.onEnded,onCanceled:opt.onCanceled});
      v._attachEnded();voices.push(v);var d=dialogueList();activeDialogue=d.length;peakDialogue=Math.max(peakDialogue,activeDialogue);
      v.duckOpt=opt.duck||null;
      startSourceSafely(src,c.currentTime,opt.offset);
      return makeHandle(v);
    }catch(e){recordError('playDialogue',e);return {ok:false,reason:'error'};}
  }
  function cancelDialogue(opt){
    opt=opt||{};var n=0;var list=dialogueList();
    for(var i=0;i<list.length;i++){
      var v=list[i];
      if(opt.id&&v.id!==opt.id)continue;
      if(opt.owner&&v.owner!==opt.owner)continue;
      try{v.cancel(opt.fadeMs===undefined?0.04:opt.fadeMs);n++;}catch(e){}
    }
    return n;
  }

  // ---- ducking --------------------------------------------------------------
  function duck(id,levels){
    if(!id||!isObj(levels))return false;
    var prev=ducks[id];
    var d=merge({},prev||DEFAULT_DUCK,levels);
    d.music=clamp(num(d.music,1),0,1);d.sfx=clamp(num(d.sfx,1),0,1);d.ambience=clamp(num(d.ambience,1),0,1);
    d.dialogue=clamp(num(d.dialogue,1),0,1);d.master=clamp(num(d.master,1),0,1);
    d.attackMs=Math.max(0,num(d.attackMs,DEFAULT_DUCK.attackMs));d.releaseMs=Math.max(0,num(d.releaseMs,DEFAULT_DUCK.releaseMs));
    ducks[id]=d;duckState.active=Object.keys(ducks).length;
    if(ctx)applyBusGains(Math.max(0.01,d.attackMs/3000));
    return true;
  }
  function unduck(id){
    if(!ducks[id])return false;
    var d=ducks[id];delete ducks[id];duckState.active=Object.keys(ducks).length;
    if(ctx)applyBusGains(Math.max(0.01,(d.releaseMs||DEFAULT_DUCK.releaseMs)/3000));
    return true;
  }

  // ---- emitters -------------------------------------------------------------
  function resolveEmitterBuffer(e){
    if(e.def.buffer)return e.def.buffer;
    if(e.def.assetKey){var b=getAsset(e.def.assetKey);if(b)return b;}
    if(e.def.procedural&&!e.procTried){
      e.procTried=true;var c=ensureContext();if(c){try{var buf=e.def.procedural(c,mgr);if(buf){e.def.buffer=buf;e.def.assetKey=e.def.assetKey||('proc:'+e.id);assetCache.set(e.def.assetKey,{key:e.def.assetKey,buffer:buf,duration:buf.duration,owner:e.def.owner||null,refs:1,pinned:true,lastUsed:nowReal(),createdAt:nowReal()});return buf;}}catch(err){recordError('emitter-procedural:'+e.id,err);}}
    }
    return null;
  }
  function registerEmitter(def){
    try{
      if(!def||typeof def.id!=='string'||!def.id)return {ok:false,reason:'invalid-id'};
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      if(emitterMap.has(def.id))return updateEmitter(def.id,def);
      var d=merge({id:def.id,owner:def.owner||null,category:def.category||'ambience',subcategory:def.subcategory||null,
        route:def.route||null,position:def.position||{x:0,y:0},baseGain:num(def.baseGain,1),range:num(def.range,12),refDistance:num(def.refDistance,0.5),
        rolloff:def.rolloff||'quadratic',rolloffFactor:num(def.rolloffFactor,1),minGain:clamp(num(def.minGain,0),0,1),maxGain:clamp(num(def.maxGain,1),0,4),
        baseCutoff:def.baseCutoff===undefined?null:def.baseCutoff,priority:num(def.priority,PRIORITY.ENVIRONMENT),hysteresis:num(def.hysteresis,0.10),
        fadeMs:num(def.fadeMs,160),smoothTau:num(def.smoothTau,config.smoothTau),startOffset:num(def.startOffset,0),
        gainMod:typeof def.gainMod==='function'?def.gainMod:null,occlusion:def.occlusion!==false,occlusionProfile:def.occlusionProfile||null,
        follow:def.follow||null,metadata:def.metadata||null},def);
      var e={id:d.id,def:d,state:'virtual',voice:null,dist:Infinity,gainTarget:0,gainCurrent:0,pan:0,cutoff:20000,occ:{cls:'clear',walls:0,closedDoors:0,openDoors:0,gain:1,cutoff:20000},
        occAt:0,occKey:'',nextOccAt:0,phaseOffset:num(d.startOffset,0),lastPhase:num(d.startOffset,0),initialOffset:num(d.startOffset,0),
        activateCount:0,deactivateCount:0,lastActiveAt:0,lastVirtualAt:0,rank:-1,moving:false,procTried:false,stopTimer:0,fadeAt:0};
      if(d.follow){e.moving=true;}
      emitters.push(e);emitterMap.set(d.id,e);
      if(d.assetKey&&!d.buffer&&!d.procedural)loadAsset({key:d.assetKey,url:d.url,owner:d.owner});
      return {ok:true,id:d.id,state:e.state};
    }catch(err){recordError('registerEmitter',err);return {ok:false,reason:'error'};}
  }
  function updateEmitter(id,patch){
    try{
      var e=emitterMap.get(id);if(!e)return {ok:false,reason:'not-found'};
      patch=patch||{};
      var d=e.def;
      if(patch.position){d.position={x:num(patch.position.x,d.position.x),y:num(patch.position.y,d.position.y)};e.moving=true;}
      ['baseGain','range','refDistance','rolloff','rolloffFactor','minGain','maxGain','baseCutoff','priority','hysteresis','fadeMs','smoothTau','gainMod','occlusion','occlusionProfile','owner','category','subcategory','route'].forEach(function(k){
        if(patch[k]!==undefined)d[k]=patch[k];
      });
      if(patch.buffer){d.buffer=patch.buffer;if(e.voice){releaseEmitterVoice(e,true);}}
      if(patch.assetKey&&!d.buffer){d.assetKey=patch.assetKey;loadAsset({key:patch.assetKey,url:patch.url,owner:d.owner});}
      e.occAt=0;
      return {ok:true,id:id};
    }catch(err){recordError('updateEmitter',err);return {ok:false,reason:'error'};}
  }
  function setEmitterPosition(id,x,y){return updateEmitter(id,{position:{x:x,y:y}});}
  function removeEmitter(id,opt){
    try{
      var e=emitterMap.get(id);if(!e)return false;
      releaseEmitterVoice(e,true);
      emitterMap.delete(id);var i=emitters.indexOf(e);if(i>=0)emitters.splice(i,1);
      return true;
    }catch(err){recordError('removeEmitter',err);return false;}
  }
  function removeOwnerEmitters(owner){
    var n=0;emitters.slice().forEach(function(e){if(e.def.owner===owner){if(removeEmitter(e.id))n++;}});return n;
  }
  function emitterBus(e){
    if(!buses)return null;
    var d=e.def;
    if(d.route)return busForCategory(d.route,false)||buses.sfx;
    if(d.category==='music')return buses.music;
    if(d.category==='dialogue')return buses.dialogue;
    var sub=d.subcategory||(d.category==='ambience'?'ambience':'default');
    if(buses.subs[sub])return buses.subs[sub];
    if(d.category==='ambience')return buses.subs.ambience;
    return buses.sfx;
  }
  function activateEmitter(e,nowMs){
    var c=ctx;if(!c)return false;
    var buf=resolveEmitterBuffer(e);if(!buf)return false;
    var d=e.def;
    try{
      var src=c.createBufferSource();src.buffer=buf;src.loop=true;
      var filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=num(d.baseCutoff,20000);
      var gain=c.createGain();gain.gain.value=0.0001;
      var panNode=c.createStereoPanner?c.createStereoPanner():null;
      var bus=emitterBus(e);
      rawConnect(src,filter);rawConnect(filter,gain);
      if(panNode){rawConnect(gain,panNode);rawConnect(panNode,bus);}else rawConnect(gain,bus);
      var off=e.phaseOffset||0;var dur=buf.duration||1;off=((off%dur)+dur)%dur;
      e.voice={src:src,filter:filter,gain:gain,panNode:panNode,bus:bus,startCtxTime:c.currentTime,startOffset:off,duration:dur,releasing:false};
      e.state='active';e.activateCount++;e.lastActiveAt=nowReal();
      e.gainCurrent=0;e.gainTarget=0;
      if(e.stopTimer){try{win.clearTimeout(e.stopTimer);}catch(err){}e.stopTimer=0;}
      managedStats.filtersActive++;if(panNode)managedStats.pannersActive++;
      var fade=Math.max(0.01,num(d.fadeMs,160));
      try{gain.gain.setTargetAtTime(Math.max(0.0001,e.gainTarget),c.currentTime,Math.max(0.01,fade/3000));}catch(err){}
      src.onended=function(){if(e.voice&&e.voice.src===src){e.voice=null;}try{src.disconnect();filter.disconnect();gain.disconnect();if(panNode)panNode.disconnect();}catch(err){}managedStats.filtersActive=Math.max(0,managedStats.filtersActive-1);if(panNode)managedStats.pannersActive=Math.max(0,managedStats.pannersActive-1);};
      try{src.start(c.currentTime,off);}catch(err){recordError('emitter-start:'+e.id,err);}
      return true;
    }catch(err){recordError('activateEmitter:'+e.id,err);return false;}
  }
  function releaseEmitterVoice(e,hard){
    try{
      var v=e.voice;if(!v)return;
      var c=ctx,d=e.def;
      if(c&&!hard){
        // Record the apparent phase before fading out so reactivation resumes in place.
        var elapsed=Math.max(0,c.currentTime-v.startCtxTime);
        var dur=v.duration||1;
        e.phaseOffset=((v.startOffset+elapsed)%dur+dur)%dur;
      }else if(c&&hard&&v.duration){
        var elapsed2=Math.max(0,c.currentTime-v.startCtxTime);
        e.phaseOffset=((v.startOffset+elapsed2)%v.duration+v.duration)%v.duration;
      }
      e.voice=null;e.state='virtual';e.lastVirtualAt=nowReal();
      e.gainTarget=0;e.gainCurrent=0;
      var fade=hard?0.02:Math.max(0.02,num(d.fadeMs,160)/1000);
      try{v.gain.gain.cancelScheduledValues(c.currentTime);v.gain.gain.setTargetAtTime(0.0001,c.currentTime,Math.max(0.005,fade/3));}catch(err){}
      var stopAt=c.currentTime+fade+0.04;
      try{v.src.stop(stopAt);}catch(err){try{v.src.stop();}catch(e2){}}
      e.deactivateCount++;
    }catch(err){recordError('releaseEmitterVoice',err);}
  }
  function updateEmitterSpatial(e,nowMs,force){
    var c=ctx,d=e.def,pos=d.position;
    var dx=pos.x-listener.x,dy=pos.y-listener.y,dist=Math.hypot(dx,dy);
    e.dist=dist;
    var range=num(d.range,12);
    var occKey=(listener.x.toFixed(1)+','+listener.y.toFixed(1)+'|'+pos.x.toFixed(1)+','+pos.y.toFixed(1)+'|'+doorSignature());
    var now=nowReal();
    var needOcc=force||occKey!==e.occKey||now>=e.nextOccAt;
    if(needOcc&&d.occlusion!==false){
      e.occ=computeOcclusion(listener,pos,d);e.occKey=occKey;e.occAt=now;e.nextOccAt=now+Math.max(60,num(config.occlusion.updateIntervalMs,160));
      timing.occQueries++;
    }else if(d.occlusion===false&&force){
      e.occ={cls:'clear',walls:0,closedDoors:0,openDoors:0,gain:1,cutoff:num(d.baseCutoff,20000)};
    }
    var att=attenuation(d,dist);
    var mod=1;if(typeof d.gainMod==='function'){try{mod=num(d.gainMod(nowMs,e),1);}catch(err){recordError('gainMod:'+e.id,err);mod=1;}}
    var occGain=d.occlusion===false?1:e.occ.gain;
    var g=clamp(num(d.baseGain,1)*att*mod*occGain,0,Math.max(0,num(d.maxGain,1)));
    if(g<num(d.minGain,0)&&dist<range)g=num(d.minGain,0);
    if(dist>=range)g=0;
    e.gainTarget=g;
    e.mod=mod;
    var pan=0;if(dist>0.01){pan=clamp(((-Math.sin(listener.angle)*dx+Math.cos(listener.angle)*dy)/dist),-1,1);}
    e.pan=pan;
    var baseCut=num(d.baseCutoff,config.occlusion.baseCutoff||6000);
    var cutoff=d.occlusion===false?(d.baseCutoff||20000):Math.max(config.occlusion.minCutoff,baseCut*((e.occ.cutoff||baseCut)/baseCut));
    if(e.occ.cutoff&&d.occlusion!==false)cutoff=e.occ.cutoff;
    e.cutoff=cutoff;
    if(e.voice&&c){
      var t=c.currentTime,tau=Math.max(0.02,num(d.smoothTau,config.smoothTau));
      try{
        var tg=Math.max(0.0001,g);
        if(e.voice.releasing||Math.abs((e.voice.lastGain===undefined?0:e.voice.lastGain)-g)>0.0005){var prevG=e.voice.lastGain;e.voice.lastGain=g;
          if(prevG===undefined||Math.abs(prevG-g)/Math.max(0.0001,prevG)>0.02||g===0||prevG===0)e.voice.gain.gain.setTargetAtTime(tg,t,tau);}
        if(Math.abs((e.voice.lastCut===undefined?0:e.voice.lastCut)-cutoff)>5){e.voice.lastCut=cutoff;e.voice.filter.frequency.setTargetAtTime(Math.max(40,cutoff),t,0.12);}
        if(e.voice.panNode&&e.voice.panNode.pan){if(e.voice.lastPan===undefined||Math.abs(e.voice.lastPan-pan)>0.004){e.voice.lastPan=pan;e.voice.panNode.pan.setTargetAtTime(pan,t,0.08);}}
      }catch(err){recordError('emitter-param:'+e.id,err);}
      e.gainCurrent=g;
    }
  }
  function selectEmitters(nowMs){
    var lim=config.limits;
    var maxE=Math.max(1,num(lim.maxPositionalEmitters,12));
    var hystMeters=1.0;
    // Recompute distance and desired ranking without allocating if possible.
    var candidates=[];
    for(var i=0;i<emitters.length;i++){
      var e=emitters[i],d=e.def,pos=d.position;
      if(d.follow){try{d.follow(e,listener,d);}catch(err){}}
      var dx=pos.x-listener.x,dy=pos.y-listener.y,dist=Math.hypot(dx,dy);
      e.dist=dist;e.rank=-1;
      var range=num(d.range,12);
      var active=e.voice!=null;
      var within=dist<range;
      var withinKeep=active&&dist<range*(1+clamp(num(d.hysteresis,0.10),0,0.5));
      if(within||withinKeep){candidates.push(e);e._sortKey=dist-(active?hystMeters:0);}
    }
    candidates.sort(function(a,b){return a._sortKey-b._sortKey;});
    var chosen=new Set();
    var cap=maxE;
    for(var k=0;k<candidates.length;k++){
      var ce=candidates[k];
      var alreadyActive=ce.voice!=null;
      var allowed=alreadyActive?(k<Math.min(candidates.length,maxE+ (lim.emitterHysteresisSlots||0))):k<cap;
      // Active emitters can stay while within range hysteresis and rank <= cap+slots;
      // virtual ones only activate when strictly within range and inside the cap.
      if(!alreadyActive&&ce.dist>=num(ce.def.range,12))allowed=false;
      if(allowed){chosen.add(ce);ce.rank=k;}
    }
    // Deactivate voices that lost their slot or left the range.
    for(var m=0;m<emitters.length;m++){
      var em=emitters[m];
      if(em.voice&&!chosen.has(em)){releaseEmitterVoice(em,false);}
    }
    // Activate or update chosen ones.
    for(var n=0;n<emitters.length;n++){
      var e2=emitters[n];
      if(!chosen.has(e2)){
        if(e2.voice){releaseEmitterVoice(e2,false);}
        continue;
      }
      if(!e2.voice){activateEmitter(e2,nowMs);}
      if(e2.voice){updateEmitterSpatial(e2,nowMs,false);}
    }
  }
  function setListener(l){
    l=l||{};
    if(typeof l.x==='number')listener.x=l.x;
    if(typeof l.y==='number')listener.y=l.y;
    if(typeof l.angle==='number')listener.angle=l.angle;
    listener.set=true;
    return listener;
  }
  function updateListener(x,y,angle){listener.x=x;listener.y=y;listener.angle=angle;listener.set=true;return listener;}

  // ---- voice banks ----------------------------------------------------------
  function createVoiceBank(def){
    def=def||{};
    var id=def.id||('bank-'+(++bankSeq));
    var clips=def.clips||{}; // name -> {key|buffer|url}
    var names=Object.keys(clips);
    var bank={id:id,owner:def.owner||null,name:def.name||id,names:names,clips:clips,
      cooldownMs:num(def.cooldownMs,1200),probability:def.probability===undefined?1:clamp01(def.probability),
      maxConcurrent:num(def.maxConcurrent,config.limits.maxVocalizationsPerBank||2),
      gainRange:def.gainRange||[0.94,1.06],pitchRange:def.pitchRange||[0.97,1.03],
      priority:num(def.priority,PRIORITY.VOCALIZATION),positional:def.positional!==false,
      category:def.category||'sfx',subcategory:def.subcategory||'enemyVoice',
      range:num(def.range,14),refDistance:num(def.refDistance,1),rolloff:def.rolloff||'quadratic',
      occlusion:def.occlusion!==false,occlusionProfile:def.occlusionProfile||null,
      random:typeof def.random==='function'?def.random:Math.random,
      lastPlayByEmitter:{},lastClipByEmitter:{},active:0,plays:0,skipped:{cooldown:0,probability:0,limit:0,noAsset:0},lastAt:0};
    banks.set(id,bank);
    // Preload keyed clips if the manager has a loader hint.
    if(isObj(def.loader)){names.forEach(function(name){var c=clips[name];if(c&&c.key)loadAsset({key:c.key,url:c.url||(def.loader&&def.loader.urlFor?def.loader.urlFor(name):null),owner:def.owner,decode:def.loader.decode});});}
    return {id:id,names:names.slice(),vocalize:function(opt){return vocalize(bank,opt);},stop:function(){stopBank(bank);},status:function(){return bankStatus(bank);}};
  }
  function bankClipBuffer(bank,name){
    var c=bank.clips[name];if(!c)return null;
    if(c.buffer)return c.buffer;
    if(c.key&&assetCache.has(c.key))return getAsset(c.key);
    return null;
  }
  function bankStatus(bank){
    return {id:bank.id,name:bank.name,clips:bank.names.length,active:bank.active,plays:bank.plays,cooldownMs:bank.cooldownMs,probability:bank.probability,
      lastAt:bank.lastAt,lastPlayByEmitter:merge({},bank.lastPlayByEmitter),skipped:merge({},bank.skipped)};
  }
  function stopBank(bank){/* active vocalizations are one-shots owned by callers; stop by owner if required */}
  function vocalize(bank,opt){
    opt=opt||{};
    try{
      var now=nowReal();
      var emitterId=opt.emitterId||'global';
      var rnd=bank.random;
      var target=opt.target||opt.position||(function(){var em=emitterMap.get(opt.emitterId);return em?em.def.position:null;})();
      if(bank.positional&&!target)return null;
      if(bank.active>=bank.maxConcurrent&&!opt.force){bank.skipped.limit++;return null;}
      var name=opt.clip;
      if(!name||!bank.clips[name]){
        if(!bank.names.length)return null;
        var pool=bank.names.slice();
        if(pool.length>1&&bank.lastClipByEmitter[emitterId]){pool=pool.filter(function(n){return n!==bank.lastClipByEmitter[emitterId];});if(!pool.length)pool=bank.names.slice();}
        name=pool[Math.floor(rnd()*pool.length)%pool.length];
      }
      var cd=num(opt.cooldownMs,bank.cooldownMs);
      var last=bank.lastPlayByEmitter[emitterId]||0;
      if(!opt.force&&cd>0&&now-last<cd){bank.skipped.cooldown++;return null;}
      var prob=opt.probability===undefined?bank.probability:clamp01(opt.probability);
      if(!opt.force&&prob<1&&rnd()>prob){bank.skipped.probability++;return null;}
      var buf=opt.buffer||bankClipBuffer(bank,name);
      if(!buf){bank.skipped.noAsset++;return null;}
      var gr=bank.gainRange||[1,1],pr=bank.pitchRange||[1,1];
      var gain=num(opt.gain,1)*(gr[0]+(gr[1]-gr[0])*rnd());
      var rate=clamp((pr[0]+(pr[1]-pr[0])*rnd())*(opt.rate||1),0.25,4);
      var clipDef=bank.clips[name]||{};
      var playDef={positional:bank.positional,position:target&&target.x!==undefined?target:null,emitterId:opt.emitterId||null,
        range:bank.range,refDistance:bank.refDistance,rolloff:bank.rolloff,minGain:0,maxGain:1,
        baseCutoff:opt.baseCutoff===undefined?null:opt.baseCutoff,occlusion:bank.occlusion,occlusionProfile:bank.occlusionProfile,
        priority:num(opt.priority,bank.priority),category:bank.category,subcategory:bank.subcategory,owner:opt.owner||bank.owner,
        gain:gain,rate:rate,buffer:buf,metadata:{bank:bank.id,clip:name,emitterId:opt.emitterId||null}};
      if(bank.positional&&opt.emitterId){
        var em=emitterMap.get(opt.emitterId);
        if(em){playDef.position=em.def.position;playDef.range=opt.range!==undefined?opt.range:em.def.range;playDef.refDistance=em.def.refDistance;playDef.rolloff=em.def.rolloff;playDef.occlusionProfile=em.def.occlusionProfile||bank.occlusionProfile;}
      }
      var h=playOneShot(playDef);
      if(!h||!h.ok)return h||null;
      bank.lastPlayByEmitter[emitterId]=now;bank.lastClipByEmitter[emitterId]=name;bank.plays++;bank.lastAt=now;bank.active++;
      var dec=function(){bank.active=Math.max(0,bank.active-1);};
      h.onEnded(dec);h.onCanceled(dec);
      return h;
    }catch(err){recordError('vocalize',err);return null;}
  }
  function removeVoiceBank(id){var b=banks.get(id);if(!b)return false;banks.delete(id);return true;}

  // ---- hints ----------------------------------------------------------------
  function pushHint(cat){if(!cat)return hints.length;hints.push(cat);return hints.length;}
  function popHint(){return hints.pop();}
  function withHint(cat,fn){pushHint(cat);try{return fn();}finally{popHint();}}
  function setCreationHint(cat,holdMs){
    if(!cat){creationHint=null;return null;}
    creationHint={category:cat,until:nowReal()+Math.max(10,Number(holdMs)||60)};
    return creationHint;
  }

  // ---- tick -----------------------------------------------------------------
  function tick(nowMs){
    if(mgr.disposed||lifecycle.paused||lifecycle.hidden)return false;
    if(!ctx)return false;
    var real=nowReal();
    if(real-lastTickReal<config.updateIntervalMs)return false;
    lastTickReal=real;
    var t0=perfMs(win);
    try{
      if(listener.set&&emitters.length)selectEmitters(nowMs!==undefined?nowMs:nowReal());
      var active=listener.set;
      // Clean finished flags; counts derived
      var cnt=activeVoiceCounts();activeOneShots=cnt.oneshot;activeLoops=cnt.loop;activeDialogue=cnt.dialogue;activeMusic=musicVoice&&!musicVoice.done?1:0;
      peakOneShots=Math.max(peakOneShots,activeOneShots);peakLoops=Math.max(peakLoops,activeLoops);peakDialogue=Math.max(peakDialogue,activeDialogue);
    }catch(e){recordError('tick',e);}
    var dt=perfMs(win)-t0;if(dt<0)dt=0;
    timing.lastMs=dt;timing.ticks++;timing.samples++;
    timing.avgMs=timing.avgMs?timing.avgMs*0.9+dt*0.1:dt;timing.maxMs=Math.max(timing.maxMs,dt);
    return true;
  }
  function ensureTimer(){
    if(tickTimer||mgr.disposed)return;
    try{
      tickTimer=win.setInterval(function(){try{tick();}catch(e){recordError('timer',e);}},Math.max(30,num(config.updateIntervalMs,70)));
      if(tickTimer&&typeof tickTimer.unref==='function')tickTimer.unref();
    }catch(e){recordError('timer',e);}
  }
  function start(){
    if(mgr.disposed)return false;
    mgr.started=true;
    installConstructors();installConnect();neutralizeMixer();
    if(ctx){installSourceTracking();installLifecycle();}
    ensureTimer();
    return true;
  }

  // ---- pause/resume ---------------------------------------------------------
  function pause(reason){
    if(lifecycle.paused)return false;
    lifecycle.paused=true;lifecycle.pausedReason=reason||'pause';
    hideRecovery();
    try{if(ctx&&ctx.state==='running'){var p=ctx.suspend();if(p&&p.catch)p.catch(function(){});}}catch(e){recordError('pause',e);}
    return true;
  }
  function resume(){
    if(!lifecycle.paused)return false;
    lifecycle.paused=false;lifecycle.pausedReason=null;
    try{if(ctx&&!lifecycle.hidden&&ctx.state!=='running'){var p=ctx.resume();if(p&&p.catch)p.catch(function(){recordError('resume',function(){return '';});});}}catch(e){recordError('resume',e);}
    lastTickReal=0;
    return true;
  }
  function isPaused(){return lifecycle.paused;}

  // ---- stop / dispose -------------------------------------------------------
  function stopVoice(handleOrId,fadeMs){
    try{
      if(handleOrId&&typeof handleOrId==='object'){
        if(typeof handleOrId.stop==='function'){handleOrId.stop(fadeMs);return true;}
        handleOrId=handleOrId.id;
      }
      for(var i=0;i<voices.length;i++){if(voices[i].id===handleOrId){voices[i].stop(fadeMs);return true;}}
    }catch(e){recordError('stopVoice',e);}
    return false;
  }
  function stopOwner(owner,opt){
    opt=opt||{};var fade=num(opt.fadeMs,0.05);var n=0;
    var list=voices.slice();
    for(var i=0;i<list.length;i++){
      var v=list[i];if(v.owner!==owner)continue;
      if(opt.kind&&v.kind!==opt.kind)continue;
      try{if(v.kind==='music'&&opt.keepMusic)continue;if(v.kind==='dialogue')v.cancel(fade);else v.stop(fade);n++;}catch(e){}
    }
    var ems=ownerEmitterIds(owner);
    for(var k=0;k<ems.length;k++){try{removeEmitter(ems[k]);n++;}catch(e){}}
    banks.forEach(function(b){if(b.owner===owner){/* clips remain cached; bank kept */}});
    return n;
  }
  function ownerEmitterIds(owner){var out=[];for(var i=0;i<emitters.length;i++)if(emitters[i].def.owner===owner)out.push(emitters[i].id);return out;}
  function stopAll(opt){
    opt=opt||{};var fade=num(opt.fadeMs,0.03);var n=0;
    voices.slice().forEach(function(v){try{if(v.kind==='dialogue')v.cancel(fade);else v.stop(fade);n++;}catch(e){}});
    emitters.slice().forEach(function(e){try{removeEmitter(e.id);n++;}catch(err){}});
    return n;
  }
  function disposeScene(owner){
    var stop=stopOwner(owner,{fadeMs:0.04,keepMusic:false});
    var removedAssets=0;
    assetCache.forEach(function(v,k){if(v.owner===owner&&v.refs<=0){assetCache.delete(k);removedAssets++;}});
    banks.forEach(function(b,k){if(b.owner===owner)banks.delete(k);});
    return {voices:stop,assets:removedAssets};
  }
  function dispose(opt){
    opt=opt||{};
    if(mgr.disposed)return true;
    stopAll({fadeMs:0.02});
    mgr.disposed=true;mgr.started=false;
    try{if(tickTimer){win.clearInterval(tickTimer);tickTimer=null;}}catch(e){}
    try{if(pollTimer){win.clearInterval(pollTimer);pollTimer=null;}}catch(e){}
    hideRecovery();
    try{if(recoveryBtn&&recoveryBtn.parentNode)recoveryBtn.parentNode.removeChild(recoveryBtn);}catch(e){}
    recoveryBtn=null;
    uninstallLifecycle();
    ducks={};duckState.active=0;
    if(buses&&ctx){
      try{var b=buses;Object.keys(b.subs).forEach(function(k){try{b.subs[k].disconnect();}catch(e){}});['music','dialogue','sfx','legacyInput','ambienceInput','limiter','legacyTarget','master'].forEach(function(k){try{b[k].disconnect();}catch(e){}});}catch(e){}
    }
    buses=null;
    try{if(opt.closeContext!==false&&ctx&&typeof ctx.close==='function'){var cp=ctx.close();if(cp&&cp.catch)cp.catch(function(){});}}catch(e){}
    if(opt.keepContext!==true)ctx=null;
    emitters=[];emitterMap.clear();voices=[];assetCache.clear();assetLoading.clear();banks.clear();legacyTargetNodes=[];
    try{if(!opt.keepInstance&&win.__fbAudioManagerInstance===mgr)win.__fbAudioManagerInstance=null;}catch(e){}
    return true;
  }

  // ---- diagnostics ----------------------------------------------------------
  function emitterSummary(e){
    var d=e.def;
    return {id:e.id,owner:d.owner,category:d.category,route:d.route||d.subcategory||d.category,
      position:{x:Math.round(d.position.x*100)/100,y:Math.round(d.position.y*100)/100},
      state:e.voice?'active':'virtualized',active:!!e.voice,suspended:e.voice?false:true,
      rank:e.rank,dist:Math.round(e.dist*100)/100,range:d.range,
      gainTarget:Math.round(e.gainTarget*1000)/1000,gainCurrent:e.voice?(typeof e.voice.gain.gain.value==='number'?Math.round(e.voice.gain.gain.value*1000)/1000:null):0,
      attenuated:e.voice?(e.dist>d.refDistance):null,
      pan:e.voice?Math.round(e.pan*100)/100:null,
      occluded:e.occ.cls!=='clear',occlusion:e.voice?{cls:e.occ.cls,walls:e.occ.walls,closedDoors:e.occ.closedDoors,openDoors:e.occ.openDoors,gain:Math.round(e.occ.gain*1000)/1000,cutoff:Math.round(e.occ.cutoff)}:null,
      cutoff:e.voice?Math.round(e.cutoff):null,priority:d.priority,
      phase:Math.round((e.phaseOffset||0)*100)/100,activateCount:e.activateCount,deactivateCount:e.deactivateCount,
      lastActiveAt:e.lastActiveAt||null,lastVirtualAt:e.lastVirtualAt||null};
  }
  function diagnostics(opt){
    opt=opt||{};
    var cnt=activeVoiceCounts();
    var audible=0,occluded=0,withFilter=0,withPan=0;
    for(var i=0;i<emitters.length;i++){var e=emitters[i];if(e.voice){audible++;if(e.occ.cls!=='clear')occluded++;}}
    var dialogue=dialogueList().map(function(v){return {id:v.id,owner:v.owner,priority:v.priority,ageMs:nowReal()-v.startedAt,metadata:v.metadata};});
    var out={
      version:VERSION,enabled:!!diagEnabled,generatedAt:new Date().toISOString(),
      context:{state:ctx?ctx.state:'none',sampleRate:ctx?ctx.sampleRate:0,currentTime:ctx?Math.round(ctx.currentTime*100)/100:0,contextsCreated:srcStats.contextsCreated,shared:!!ctx},
      lifecycle:{unlocked:lifecycle.unlocked,hidden:lifecycle.hidden,paused:lifecycle.paused,pausedReason:lifecycle.pausedReason,needsGesture:lifecycle.needsGesture,interrupted:lifecycle.interrupted,contextState:lifecycle.contextState,visibility:lifecycle.installed},
      paused:lifecycle.paused,
      listeners:{installed:lifecycle.installed,gestures:lifecycle.gestureHandlers.length},
      emitters:{total:emitters.length,audible:audible,occluded:occluded,virtualized:emitters.length-audible,positions:emitters.length,list:opt.emitters?emitters.map(emitterSummary):(opt.nearest?emitters.slice().sort(function(a,b){return a.dist-b.dist;}).slice(0,5).map(emitterSummary):undefined)},
      voices:{oneShots:cnt.oneshot,loops:cnt.loop,dialogue:cnt.dialogue,music:musicVoice&&!musicVoice.done?1:0,total:voices.length,
        peak:{oneShots:peakOneShots,loops:peakLoops,dialogue:peakDialogue}},
      dialogue:dialogue,
      priorities:voices.reduce(function(acc,v){var k='p'+v.priority;acc[k]=(acc[k]||0)+1;return acc;},{}),
      sources:{active:srcStats.active,started:srcStats.started,ended:srcStats.ended,peak:srcStats.peak,loopsActive:srcStats.loopsActive,loopsPeak:srcStats.loopsPeak,oscillatorsActive:srcStats.oscActive},
      nodes:{activeFilters:managedStats.filtersActive,activePanners:managedStats.pannersActive,created:merge({},nodeStats)},
      assets:{cached:assetCache.size,loading:assetLoading.size,max:config.maxCachedAssets,keys:opt.assets?Array.from(assetCache.keys()):undefined},
      categories:getVolumes(),
      ducks:activeDuckSummary(),
      limits:merge({},config.limits),
      occlusion:{profile:merge({},config.occlusion),queries:timing.occQueries,doorRevision:doorSignature(),hasWallQuery:!!occlusionFns.isSolidTile,hasDoorQuery:!!occlusionFns.doorQuery},
      update:{lastMs:Math.round(timing.lastMs*1000)/1000,avgMs:Math.round(timing.avgMs*1000)/1000,maxMs:Math.round(timing.maxMs*1000)/1000,samples:timing.samples,ticks:timing.ticks,intervalMs:config.updateIntervalMs},
      banks:Array.from(banks.values()).map(bankStatus),
      hints:{depth:hints.length,top:hints.length?hints[hints.length-1]:null,creationHint:creationHint&&nowReal()<creationHint.until?creationHint.category:null},
      errors:errors.slice(),errorCount:errorSeq,
      compat:{mixerHooked:!!mixerHooked,connectReinstalls:connectReinstalls,ctorReinstalls:ctorReinstalls}
    };
    if(opt.emitter!==undefined){out.emitter=inspectEmitter(opt.emitter);}
    return out;
  }
  function inspectEmitter(id){
    var e=emitterMap.get(id);if(!e)return null;
    return merge(emitterSummary(e),{definition:{range:e.def.range,refDistance:e.def.refDistance,rolloff:e.def.rolloff,baseGain:e.def.baseGain,minGain:e.def.minGain,maxGain:e.def.maxGain,baseCutoff:e.def.baseCutoff,priority:e.def.priority,occlusion:e.def.occlusion,fadeMs:e.def.fadeMs,hysteresis:e.def.hysteresis}});
  }
  function formatReport(d){
    d=d||diagnostics({emitters:true,assets:true});
    var L=[];
    L.push('FB-015 AUDIO DIAGNOSTICS v'+VERSION+'  '+d.generatedAt);
    L.push('CONTEXT '+d.context.state.toUpperCase()+'  sr='+d.context.sampleRate+'  t='+d.context.currentTime+'s  contextsCreated='+d.context.contextsCreated+'  paused='+d.paused+'  hidden='+d.lifecycle.hidden+'  needsGesture='+d.lifecycle.needsGesture);
    L.push('EMITTERS total='+d.emitters.total+' audible='+d.emitters.audible+' virtualized='+d.emitters.virtualized+' occluded='+d.emitters.occluded);
    L.push('VOICES oneShots='+d.voices.oneShots+' loops='+d.voices.loops+' dialogue='+d.voices.dialogue+' music='+d.voices.music+' (peak oneShots='+d.voices.peak.oneShots+' loops='+d.voices.peak.loops+')');
    L.push('SOURCES active='+d.sources.active+' started='+d.sources.started+' ended='+d.sources.ended+' peak='+d.sources.peak+' loopsActive='+d.sources.loopsActive+' loopsPeak='+d.sources.loopsPeak);
    L.push('NODES filtersActive='+d.nodes.activeFilters+' pannersActive='+d.nodes.activePanners+' created[gain='+d.nodes.created.gain+' filter='+d.nodes.created.filter+' panner='+d.nodes.created.panner+' osc='+d.nodes.created.oscillator+' buffer='+d.nodes.created.bufferSource+']');
    L.push('VOLUMES master='+d.categories.master+' music='+d.categories.music+' dialogue='+d.categories.dialogue+' sfx='+d.categories.sfx+' ambience(sub)='+d.categories.subcategories.ambience+' duck='+JSON.stringify(d.ducks.factors));
    L.push('ASSETS cached='+d.assets.cached+'/'+d.assets.max+' loading='+d.assets.loading);
    L.push('UPDATE last='+d.update.lastMs+'ms avg='+d.update.avgMs+'ms max='+d.update.maxMs+'ms ticks='+d.update.ticks+' occlusionQueries='+d.occlusion.queries);
    L.push('ERRORS '+d.errorCount);
    (d.errors||[]).slice(-5).forEach(function(e){L.push('  #'+e.n+' '+e.where+': '+e.message);});
    if(d.emitters.list){
      L.push('EMITTERS:');
      d.emitters.list.forEach(function(e){
        L.push('  '+e.id+' ['+e.state+'] d='+e.dist+'m rank='+e.rank+' gain='+e.gainCurrent+' target='+e.gainTarget+' pan='+e.pan+' occ='+(e.occlusion?e.occlusion.cls+'('+e.occlusion.gain+'/'+e.occlusion.cutoff+'Hz)':'-')+' cutoff='+e.cutoff+' prio='+e.priority+' act='+e.activateCount+'/'+e.deactivateCount);
      });
    }
    if(d.assets.keys)L.push('ASSET KEYS: '+d.assets.keys.join(', '));
    return L.join('\n');
  }
  function setDiagnosticsEnabled(on){diagEnabled=!!on;config.diagEnabled=diagEnabled;return diagEnabled;}

  // ---- init / singleton -----------------------------------------------------
  function init(initOpts){
    initOpts=initOpts||{};
    try{
      if(initOpts.context&&!ctx)attachContext(initOpts.context);
      if(!ctx)ensureContext();
      if(ctx){installSourceTracking();buildBuses();}
      installConstructors();
      installConnect();
      neutralizeMixer();
      installLifecycle();
      if(initOpts.listen){setListener(initOpts.listen);}
      // settings: explicit, FB-009 engine, or stored key
      var s=initOpts.settings;
      if(!s&&win.FreebuffAgentSettings&&typeof win.FreebuffAgentSettings.createSettingsEngine==='function'){
        // Do not create a second settings engine (would duplicate storage); read storage instead.
        s=null;
      }
      applySettings(s||null,{tau:0});
      if(initOpts.autoStart!==false)start();
      hookPoll();
      if(!pollTimer){try{pollTimer=win.setInterval(hookPoll,180);if(pollTimer&&typeof pollTimer.unref==='function')pollTimer.unref();}catch(e){}}
      return {ok:!!ctx,state:ctx?ctx.state:'none',reason:ctx?null:'no-context'};
    }catch(e){recordError('init',e);return {ok:false,reason:String(e&&e.message||e)};}
  }
  function configure(patch){
    patch=patch||{};
    if(patch.metersPerUnit!==undefined)config.metersPerUnit=num(patch.metersPerUnit,config.metersPerUnit);
    if(patch.defaultCategory)config.defaultCategory=patch.defaultCategory;
    if(patch.updateIntervalMs!==undefined){config.updateIntervalMs=Math.max(20,num(patch.updateIntervalMs,70));if(tickTimer){try{win.clearInterval(tickTimer);}catch(e){}tickTimer=null;}ensureTimer();}
    if(isObj(patch.limits))config.limits=merge(config.limits,patch.limits);
    if(isObj(patch.occlusion))config.occlusion=merge(config.occlusion,patch.occlusion);
    if(isObj(patch.occlusionFns)){for(var k in patch.occlusionFns)if(Object.prototype.hasOwnProperty.call(patch.occlusionFns,k))occlusionFns[k]=patch.occlusionFns[k];}
    if(patch.recoveryUi!==undefined)config.recoveryUi=!!patch.recoveryUi;
    if(patch.maxCachedAssets!==undefined){config.maxCachedAssets=Math.max(1,num(patch.maxCachedAssets,32));evictCache();}
    if(patch.smoothTau!==undefined)config.smoothTau=num(patch.smoothTau,0.10);
    return merge({},config);
  }
  function state(){
    return {version:VERSION,disposed:mgr.disposed,started:mgr.started,contextState:ctx?ctx.state:'none',paused:lifecycle.paused,hidden:lifecycle.hidden,
      emitters:emitters.length,voices:voices.length,assets:assetCache.size,owner:mgr.owner||null};
  }
  function getLegacyAmbientTarget(){
    if(!ctx)ensureContext();
    if(!buses)buildBuses();
    return buses?buses.legacyTarget:null;
  }
  function getBuses(){if(!ctx)ensureContext();if(!buses)buildBuses();return buses;}
  function lockScene(owner){mgr.owner=owner||null;return mgr.owner;}
  function currentScene(){return mgr.owner||null;}

  // Public object -------------------------------------------------------------
  // merge() returns a new object, so copy descriptors onto the live instance
  // (getters such as lifecycle/limits stay live).
  (function(obj){for(var k in obj){if(Object.prototype.hasOwnProperty.call(obj,k)){try{Object.defineProperty(mgr,k,Object.getOwnPropertyDescriptor(obj,k));}catch(e){mgr[k]=obj[k];}}}})({
    PRIORITY:PRIORITY,CATEGORIES:CATEGORIES.slice(),SUBCATEGORIES:SUBCATEGORIES.slice(),
    configure:configure,init:init,attachContext:attachContext,getContext:getContext,ensureContext:ensureContext,
    getLegacyAmbientTarget:getLegacyAmbientTarget,getBuses:getBuses,state:state,isReady:function(){return !!(ctx&&!mgr.disposed);},
    unlock:unlock,start:start,tick:tick,isPaused:isPaused,
    lockScene:lockScene,currentScene:currentScene,
    loadAsset:loadAsset,createProceduralAsset:createProceduralAsset,hasAsset:hasAsset,getAsset:getAsset,releaseAsset:releaseAsset,cacheStatus:cacheStatus,
    playOneShot:playOneShot,createLoop:createLoop,playDialogue:playDialogue,startMusic:startMusic,stopMusic:stopMusic,
    registerEmitter:registerEmitter,registerEmitters:function(list){return (list||[]).map(registerEmitter);},
    updateEmitter:updateEmitter,setEmitterPosition:setEmitterPosition,removeEmitter:removeEmitter,removeOwnerEmitters:removeOwnerEmitters,
    setListener:setListener,updateListener:updateListener,
    applySettings:applySettings,setCategoryVolume:setCategoryVolume,setSubcategoryVolume:setSubcategoryVolume,getVolumes:getVolumes,refreshSettings:refreshSettings,
    pause:pause,resume:resume,duck:duck,unduck:unduck,
    stopVoice:stopVoice,stopOwner:stopOwner,stopAll:stopAll,cancelDialogue:cancelDialogue,disposeScene:disposeScene,dispose:dispose,
    createVoiceBank:createVoiceBank,removeVoiceBank:removeVoiceBank,
    pushHint:pushHint,popHint:popHint,withHint:withHint,setCreationHint:setCreationHint,
    setDiagnosticsEnabled:setDiagnosticsEnabled,diagnostics:diagnostics,inspectEmitter:inspectEmitter,diagnosticReport:function(){return formatReport(diagnostics({emitters:true,assets:true}));},errors:function(){return errors.slice();},
    get lifecycle(){return lifecycle;},get metersPerUnit(){return config.metersPerUnit;},get limits(){return merge({},config.limits);},get occlusionProfile(){return merge({},config.occlusion);}
  });

  // Initialize context/buses/wrappers right away so later new AudioContext()
  // calls share this context.
  installConstructors();
  installConnect();
  installLifecycle();
  if(ctx){attachContext(ctx);}
  return mgr;
}

function acquire(win,opts){
  win=win||root;opts=opts||{};
  try{
    var existing=win.__fbAudioManagerInstance;
    if(existing&&!existing.disposed)return existing;
  }catch(e){}
  var m=createManager(win,merge({singleton:true},opts));
  try{win.__fbAudioManagerInstance=m;}catch(e){}
  return m;
}
function getInstance(win){try{return (win||root).__fbAudioManagerInstance||null;}catch(e){return null;}}

root.FreebuffAudioManager={
  version:VERSION,PRIORITY:PRIORITY,CATEGORIES:CATEGORIES.slice(),SUBCATEGORIES:SUBCATEGORIES.slice(),
  DEFAULT_LIMITS:merge({},DEFAULT_LIMITS),DEFAULT_OCCLUSION:merge({},DEFAULT_OCCLUSION),DEFAULT_DUCK:merge({},DEFAULT_DUCK),
  SETTINGS_KEY:SETTINGS_KEY,acquire:acquire,getInstance:getInstance,createManager:createManager,readStoredAudio:readStoredAudio
};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffAudioManager;
})(typeof window!=='undefined'?window:globalThis);
