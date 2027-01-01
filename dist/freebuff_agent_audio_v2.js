/* FB-011 Freebuff audio category mixer v2.
 * Same approved FB-009 mixer behavior as freebuff_agent_audio_v1.js (v1 stays
 * unchanged for earlier playtests). FB-011 adds one documented hook:
 *   mixer.track(ctx, category)  register an AudioContext that was created
 *                               BEFORE this script loaded (B1 creates its
 *                               shared audio context while preparing its
 *                               world). attach(ctx, category) now calls track.
 * The tracked context is routed through the same master/category gains and
 * is suspended/resumed by the Agent Interface pause controller.
 */
(function(root){
'use strict';
if(root.FreebuffAgentAudio&&root.FreebuffAgentAudio.version>=2)return;
var CATEGORIES=['sfx','dialogue','music'];
var DEFAULT_AUDIO={master:1,music:1,sfx:1,dialogue:1};

function createMixer(win){
  win=win||root;
  var records=[],suspendedByAgent=[],hint=null,hintTimer=null,currentAudio=Object.assign({},DEFAULT_AUDIO);
  var wrapped=false,connectWrapped=false,OrigAC=null,ACKey=null;

  function validCategory(c){return CATEGORIES.indexOf(c)>=0;}
  function setCreationHint(category,holdMs){
    hint=validCategory(category)?category:null;
    if(hintTimer){try{clearTimeout(hintTimer);}catch(e){}hintTimer=null;}
    if(hint){
      hintTimer=setTimeout(function(){hint=null;hintTimer=null;},holdMs||60);
      if(hintTimer&&typeof hintTimer.unref==='function')hintTimer.unref();
    }
    return hint;
  }
  function busFor(rec){
    if(rec.bus)return rec.bus;
    var ctx=rec.ctx;
    var master=ctx.createGain();
    master.gain.value=currentAudio.master;
    var cats={};
    CATEGORIES.forEach(function(cat){
      var g=ctx.createGain();
      g.gain.value=currentAudio[cat];
      origConnect.call(g,master);
      cats[cat]=g;
    });
    origConnect.call(master,ctx.destination);
    rec.bus={master:master,cats:cats};
    applyAudioTo(rec);
    return rec.bus;
  }
  function applyAudioTo(rec){
    if(!rec.bus)return;
    try{
      rec.bus.master.gain.value=currentAudio.master;
      CATEGORIES.forEach(function(cat){rec.bus.cats[cat].gain.value=currentAudio[cat];});
    }catch(e){}
  }
  function findRecord(ctx){
    for(var i=0;i<records.length;i++)if(records[i].ctx===ctx)return records[i];
    return null;
  }
  function assignCategory(ctx,category){
    if(!ctx||!validCategory(category))return false;
    var rec=findRecord(ctx);
    if(!rec)return false;
    rec.category=category;
    return true;
  }
  var holdResume=false;
  function wrapResume(ctx){
    try{
      if(!ctx||typeof ctx.resume!=='function'||ctx.__fbagentResumeWrapped)return;
      var origResume=ctx.resume.bind(ctx);
      ctx.resume=function(){
        if(holdResume)return Promise.resolve();
        return origResume.apply(ctx,arguments);
      };
      try{ctx.__fbagentResumeWrapped=true;}catch(e){}
    }catch(e){}
  }
  function register(ctx,category){
    var rec={ctx:ctx,category:validCategory(category)?category:'sfx',bus:null};
    records.push(rec);
    wrapResume(ctx);
    busFor(rec);
    return rec;
  }
  // FB-011: register a context created before this mixer loaded.
  function track(ctx,category){
    if(!ctx)return false;
    var rec=findRecord(ctx);
    if(rec){if(validCategory(category))rec.category=category;applyAudioTo(rec);return true;}
    try{register(ctx,category);return true;}catch(e){return false;}
  }

  var origConnect=null;
  try{origConnect=win.AudioNode.prototype.connect;}catch(e){}
  if(typeof origConnect!=='function')return null;

  function wrapKey(key){
    var Orig=win[key];
    if(typeof Orig!=='function')return;
    OrigAC=Orig;ACKey=key;
    var Wrapped=function(){
      var ctx=Reflect.construct(Orig,arguments,Orig);
      try{register(ctx,hint||'sfx');}catch(e){}
      return ctx;
    };
    Wrapped.prototype=Orig.prototype;
    try{Object.setPrototypeOf(Wrapped,Orig);}catch(e){}
    try{win[key]=Wrapped;}catch(e){}
  }
  function installConstructors(){
    if(wrapped)return;
    wrapKey('AudioContext');
    wrapKey('webkitAudioContext');
    wrapped=true;
  }
  function installConnect(){
    if(connectWrapped)return;connectWrapped=true;
    win.AudioNode.prototype.connect=function(dest){
      try{
        if(dest&&dest===this.context.destination){
          var rec=findRecord(this.context);
          if(rec){
            var bus=busFor(rec);
            var target=bus.cats[rec.category]||bus.cats.sfx;
            return origConnect.apply(this,[target].concat(Array.prototype.slice.call(arguments,1)));
          }
        }
      }catch(e){}
      return origConnect.apply(this,arguments);
    };
  }
  installConstructors();
  installConnect();

  function apply(settings){
    var a=(settings&&settings.audio)||{};
    CATEGORIES.forEach(function(cat){currentAudio[cat]=clamp01(Number(a[cat]));});
    currentAudio.master=clamp01(Number(a.master));
    records.forEach(applyAudioTo);
    return mixer;
  }
  function clamp01(n){return typeof n==='number'&&isFinite(n)?Math.max(0,Math.min(1,n)):1;}
  function suspendAll(){
    holdResume=true;
    var changed=[];
    records.forEach(function(rec){
      var c=rec.ctx;
      try{
        if(c.state==='running'){
          suspendedByAgent.push(c);
          var p=c.suspend();
          if(p&&p.catch)p.catch(function(){});
          changed.push(c);
        }
      }catch(e){}
    });
    return changed.length;
  }
  function resumeAll(){
    holdResume=false;
    var list=suspendedByAgent;suspendedByAgent=[];
    list.forEach(function(c){
      try{
        var p=c.resume();
        if(p&&p.catch)p.catch(function(){});
      }catch(e){}
    });
    return list.length;
  }
  function latest(category){
    for(var i=records.length-1;i>=0;i--){
      var rec=records[i];
      if(rec.category===category&&rec.bus){try{return rec.bus.cats[category].gain.value;}catch(e){}}
    }
    return undefined;
  }
  function status(){
    return {
      version:2,
      hint:hint,
      gains:{master:currentAudio.master,sfx:currentAudio.sfx,dialogue:currentAudio.dialogue,music:currentAudio.music},
      contexts:records.map(function(rec){
        var state='unknown';try{state=rec.ctx.state;}catch(e){}
        return {category:rec.category,state:state,hasBus:!!rec.bus};
      }),
      suspendedByAgent:suspendedByAgent.length,holdResume:holdResume
    };
  }
  var mixer={
    version:2,categories:CATEGORIES.slice(),
    setCreationHint:setCreationHint,assignCategory:assignCategory,find:findRecord,track:track,
    apply:apply,suspendAll:suspendAll,resumeAll:resumeAll,latest:latest,status:status,
    attach:function(ctx,category){return track(ctx,category);}
  };
  return mixer;
}

var defaultMixer=null;
try{defaultMixer=createMixer(root);}catch(e){}
root.FreebuffAgentAudio={version:2,categories:CATEGORIES.slice(),createMixer:createMixer,defaultMixer:defaultMixer};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffAgentAudio;
})(typeof window!=='undefined'?window:globalThis);
