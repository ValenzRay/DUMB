/* FB-015 B1 compatibility adapter v1 (runs INSIDE the B1 gameplay window).
 * Injected by the FB-015 campaign page extension AFTER freebuff_audio_manager_v1.js.
 * It owns every B1-specific decision so the global manager stays reusable:
 *   - adopts the approved B1 AudioContext (tapeContext) and coordinate system
 *     (tile * M metres, forward = (cos angle, sin angle), right = (-sin, cos));
 *   - configures lightweight wall-door occlusion queries on the real B1 map
 *     (tileAt walls + hinged door leaves, read-only);
 *   - replaces the approved startAmbience()/updateAmbience() pair with a
 *     virtualized emitter set: the 38 approved ambient specs become manager
 *     emitters (only the nearest in-range emitters exist as Web Audio voices;
 *     distant emitters are virtualized with hysteresis and phase-preserving
 *     resume). Original levels, power modulation, room occlusion behaviour,
 *     0.80 ambient trim and limiter are preserved;
 *   - redirects legacy B1 graphs to the right manager buses through route
 *     hints (survivor dialogue, Frank voice, patient lines, final patient
 *     voice -> dialogue; patient boss cue -> music; legacy ambientBus and
 *     destination connections -> sfx/ambience chain);
 *   - neutralizes the FB-009 mixer's own gains (the manager owns gains) while
 *     keeping its pause suspend/resume hooks.
 * If anything fails, the approved original startAmbience() is used unchanged.
 * Public: window.FreebuffAudioAdapterB1 = {version, status(), manager()}
 */
(function(win){
'use strict';
if(win.FreebuffAudioAdapterB1&&win.FreebuffAudioAdapterB1.version>=1)return;
var doc=win.document;
var STATE={version:1,ready:false,ambience:false,migrated:false,legacyLoopsStopped:0,lastError:null,startedAt:Date.now(),hints:[],emitters:0};
function logError(where,e){STATE.lastError=where+': '+String(e&&e.message||e);try{console.warn('[FB-015 B1] '+STATE.lastError);}catch(_){}}
var AM=win.FreebuffAudioManager;
if(!AM||typeof AM.acquire!=='function'){
  STATE.lastError='freebuff_audio_manager_v1.js missing';
  win.FreebuffAudioAdapterB1={version:1,status:function(){return STATE;},manager:function(){return null;}};
  return;
}

// ---- B1 scene facts (global lexical bindings of dumb_b1_v81.html) ----------
var MPU=(typeof M==='number'&&isFinite(M))?M:2.8;
function hasB1World(){try{return typeof tileAt==='function'&&typeof player==='object'&&player&&typeof player.x==='number';}catch(e){return false;}}
function b1TapeContext(){try{return (typeof tapeContext!=='undefined'&&tapeContext)?tapeContext:null;}catch(e){return null;}}
function b1AmbientNodes(){try{return (typeof ambientNodes!=='undefined'&&ambientNodes)?ambientNodes:null;}catch(e){return null;}}

// Hinged B1 doors expressed as crossing queries in metres. Read-only: this
// never moves, opens, closes or collides with a door.
function doorQuery(fromM,toM){
  var res={closed:0,open:0};
  try{
    if(typeof doors==='undefined'||!doors||typeof doorPose!=='function')return res;
    var ax=fromM.x/MPU,ay=fromM.y/MPU,bx=toM.x/MPU,by=toM.y/MPU;
    var r1x=bx-ax,r1y=by-ay;
    if(Math.abs(r1x)<1e-9&&Math.abs(r1y)<1e-9)return res;
    for(var i=0;i<doors.length;i++){
      var d=doors[i];
      // Test the static doorway opening (closed-leaf position). The amount
      // decides whether the crossing is a closed leaf or an open doorway; the
      // swung leaf itself never blocks the opening path in this model.
      var pose=doorPose(d,0);
      var cx=d.hx,cy=d.hy,dx=pose[0]*d.width,dy=pose[1]*d.width;
      var den=r1x*dy-r1y*dx;
      if(Math.abs(den)<1e-9)continue;
      var qx=cx-ax,qy=cy-ay;
      var t=(qx*dy-qy*dx)/den,u=(qx*r1y-qy*r1x)/den;
      if(t<=0||t>=1||u<0||u>1)continue;
      var amount=Math.max(0,Math.min(1,Number(d.amount)||0));
      var closed=1-amount;
      if(closed>0.03)res.closed+=closed;else res.open+=1;
    }
  }catch(e){logError('doorQuery',e);}
  return res;
}
function doorRevision(){
  try{return (typeof doorRevision!=='undefined'&&typeof doorRevision==='number')?doorRevision:0;}catch(e){return 0;}
}
function solidTile(tx,ty){
  try{return typeof tileAt==='function'?tileAt(tx,ty)!=='0':false;}catch(e){return false;}
}

// ---- manager setup ---------------------------------------------------------
var manager=null;
try{
  manager=AM.acquire(win,{metersPerUnit:MPU,recoveryUi:true,context:b1TapeContext(),maxCachedAssets:40});
  manager.configure({
    metersPerUnit:MPU,
    occlusionFns:{isSolidTile:solidTile,doorQuery:doorQuery,doorRevision:doorRevision},
    occlusion:{wallGain:0.13,wallCutoffFactor:0.0905,doorGain:0.34,doorCutoffFactor:0.30,doorwayGain:0.94,doorwayCutoffFactor:0.92,minCutoff:220,maxWalls:4,baseCutoff:6000,updateIntervalMs:160},
    limits:{maxOneShots:24,reserveForCritical:4,maxPositionalEmitters:12,emitterHysteresisSlots:2,maxLoops:36,maxDialogue:1,maxDialogueTotal:2,maxPerOwner:10}
  });
  var initRes=manager.init({autoStart:true});
  STATE.ready=!!(initRes&&initRes.ok)&&hasB1World();
}catch(e){logError('setup',e);STATE.ready=false;}

// ---- legacy graph routing --------------------------------------------------
// The approved B1 graph connects to the global "ambientBus" binding. Point it
// at the manager's legacy marker so connections are redirected to the right
// bus (default: 0.80 trim -> limiter -> sfx; dialogue/music hints select those
// buses instead).
function installLegacyBus(){
  try{
    if(!manager||!STATE.ready)return false;
    var marker=manager.getLegacyAmbientTarget();
    if(!marker)return false;
    ambientBus=marker;
    return true;
  }catch(e){logError('installLegacyBus',e);return false;}
}
function wrapHint(name,cat){
  try{
    var fn=win[name];
    if(typeof fn!=='function')return false;
    if(fn.__fb015Hint)return true;
    var wrapped=function(){
      manager.pushHint(cat);
      try{return fn.apply(this,arguments);}finally{try{manager.popHint();}catch(e){}}
    };
    wrapped.__fb015Hint=true;wrapped.__fb015Orig=fn;
    win[name]=wrapped;
    return true;
  }catch(e){logError('wrapHint:'+name,e);return false;}
}
function installRouteHints(){
  if(!manager)return;
  wrapHint('startFrankVoice','dialogue');
  wrapHint('patientLine','dialogue');
  wrapHint('patientMusicStart','music');
  wrapHint('finalPatientVoiceTick','dialogue');
  // Survivor dialogue: approved object literal in global lexical scope.
  try{
    if(typeof SurvivorVoice!=='undefined'&&SurvivorVoice&&typeof SurvivorVoice.start==='function'&&!SurvivorVoice.start.__fb015Hint){
      var origStart=SurvivorVoice.start;
      var wrappedStart=function(){
        manager.pushHint('dialogue');
        try{return origStart.apply(this,arguments);}finally{try{manager.popHint();}catch(e){}}
      };
      wrappedStart.__fb015Hint=true;
      SurvivorVoice.start=wrappedStart;
    }
  }catch(e){logError('SurvivorVoice-hint',e);}
}

// ---- ambient emitter virtualization ---------------------------------------
function stopLegacyAmbientNodes(){
  try{
    var nodes=b1AmbientNodes();
    if(nodes&&nodes.length){
      for(var i=0;i<nodes.length;i++){
        var n=nodes[i];
        try{n.source.stop();}catch(e){}
        try{n.source.disconnect();}catch(e){}
        try{n.filter.disconnect();}catch(e){}
        try{n.gain.disconnect();}catch(e){}
        try{if(n.pan)n.pan.disconnect();}catch(e){}
      }
      var count=nodes.length;
      nodes.length=0;
      STATE.legacyLoopsStopped+=count;
    }
  }catch(e){logError('stopLegacyAmbientNodes',e);}
}
function registerB1Emitters(){
  if(!manager||STATE.emitters)return STATE.emitters;
  var c=manager.getContext();if(!c)return 0;
  var specs=null;try{specs=ambientSpecs;}catch(e){}
  if(!specs||!specs.length)return 0;
  var buffersByKind={},kindCount=0;
  for(var i=0;i<specs.length;i++){
    (function(spec,index){
      var kind=spec[0],sx=spec[1],sy=spec[2],base=spec[3],radius=spec[4];
      var buf=buffersByKind[kind];
      if(!buf){
        try{buf=makeAmbientBuffer(c,kind,12345+kindCount*173);}catch(e){logError('makeAmbientBuffer:'+kind,e);return;}
        kindCount++;buffersByKind[kind]=buf;
      }
      var baseCutoff=kind==='archive'?2600:4200;
      var occProfile=kind==='archive'?{wallGain:0.13,wallCutoffFactor:380/2600}:{wallGain:0.13,wallCutoffFactor:380/4200};
      var res=manager.registerEmitter({
        id:'b1:amb:'+index+':'+kind,owner:'B1',category:'ambience',route:'legacyAmbience',priority:AM.PRIORITY.ENVIRONMENT,
        buffer:buf,position:{x:sx*MPU,y:sy*MPU},baseGain:base,range:radius,refDistance:0.5,rolloff:'quadratic',minGain:0,maxGain:1,
        baseCutoff:baseCutoff,startOffset:(sx*1.71+sy*0.93)%Math.max(1,buf.duration),fadeMs:180,hysteresis:0.10,smoothTau:0.12,
        occlusion:true,occlusionProfile:occProfile,
        metadata:{diagnostic:false,b1Ambient:true,kind:kind,specIndex:index},
        gainMod:(function(k,sx2,sy2){
          return function(now){
            var power;
            if(k==='archive'){
              var ap=1;try{ap=archivePulse;}catch(e){}
              power=ap<0.08?0.025:0.48+0.52*ap;
            }else if(k==='compressor'||k==='cooler'){
              power=0.70+0.30*Math.sin(now*0.00024+sx2);
            }else{
              power=0.86+0.14*Math.sin(now*0.00037+sx2*0.83+sy2*0.3);
            }
            var tvD=0,duck=1;
            try{tvD=Math.hypot(player.x-TVX,player.y-TVY)*MPU;}catch(e){}
            try{if(typeof tapeAudio!=='undefined'&&tapeAudio&&!tapeAudio.paused)duck=0.62+0.38*Math.min(1,tvD/7);}catch(e){}
            return power*duck;
          };
        })(kind,sx,sy)
      });
      if(res&&res.ok)STATE.emitters++;
    })(specs[i],i);
  }
  try{manager.lockScene('B1');}catch(e){}
  return STATE.emitters;
}
var footRouted=false;
function fixFootBus(){
  try{
    if(footRouted)return;
    if(typeof footBus==='undefined'||!footBus||!ambientBus)return;
    footBus.disconnect();
    footBus.connect(ambientBus);
    footRouted=true;
  }catch(e){logError('fixFootBus',e);}
}

var origStartAmbience=null,origUpdateAmbience=null;
try{origStartAmbience=typeof startAmbience==='function'?startAmbience:null;}catch(e){}
try{origUpdateAmbience=typeof updateAmbience==='function'?updateAmbience:null;}catch(e){}

function fb015StartAmbience(){
  try{
    if(!manager||!STATE.ready){
      if(origStartAmbience)return origStartAmbience.apply(this,arguments);
      return false;
    }
    try{mysteryTest=false;}catch(e){}
    var c=b1TapeContext();
    if(c&&manager.getContext()!==c)manager.attachContext(c);
    c=manager.getContext();
    if(!c){if(origStartAmbience)return origStartAmbience.apply(this,arguments);return false;}
    try{var p=c.resume();if(p&&p.catch)p.catch(function(){});}catch(e){}
    installLegacyBus();
    stopLegacyAmbientNodes();
    fixFootBus();
    registerB1Emitters();
    STATE.ambience=STATE.emitters>0;
    try{manager.updateListener(player.x*MPU,player.y*MPU,player.angle);manager.tick(performance.now());}catch(e){logError('ambience-tick',e);}
    return true;
  }catch(e){
    logError('startAmbience',e);
    if(!STATE.ambience&&origStartAmbience){try{return origStartAmbience.apply(this,arguments);}catch(e2){logError('startAmbience-fallback',e2);}}
    return false;
  }
}
function fb015UpdateAmbience(now){
  try{
    if(!manager||!STATE.ready||!STATE.ambience){
      if(origUpdateAmbience)return origUpdateAmbience.apply(this,arguments);
      return;
    }
    fixFootBus();
    try{manager.updateListener(player.x*MPU,player.y*MPU,player.angle);}catch(e){}
    manager.tick(now);
  }catch(e){logError('updateAmbience',e);}
}
try{win.startAmbience=fb015StartAmbience;}catch(e){logError('replace-startAmbience',e);}
try{win.updateAmbience=fb015UpdateAmbience;}catch(e){logError('replace-updateAmbience',e);}

// ---- boot -----------------------------------------------------------------
(function boot(){
  try{
    if(!STATE.ready){logError('boot','manager not ready');return;}
    installLegacyBus();
    installRouteHints();
    installLegacyBus(); // legacy bus first, then hints; both idempotent
    // Late-injection migration: approved ambience already started? Move to manager.
    var nodes=b1AmbientNodes();
    if(nodes&&nodes.length){
      STATE.migrated=true;
      stopLegacyAmbientNodes();
      fixFootBus();
      registerB1Emitters();
      STATE.ambience=STATE.emitters>0;
      try{manager.updateListener(player.x*MPU,player.y*MPU,player.angle);manager.tick(performance.now());}catch(e){}
    }
    // Keep the pause/resume state in sync when the approved B1 loop is hidden.
    try{
      doc.addEventListener('visibilitychange',function(){
        if(doc.hidden){try{manager.pause('hidden');}catch(e){}}
        else{try{manager.resume();}catch(e){}}
      });
    }catch(e){}
  }catch(e){logError('boot',e);}
})();

win.FreebuffAudioAdapterB1={
  version:1,
  manager:function(){return manager;},
  refresh:function(){try{manager&&manager.refreshSettings();}catch(e){}return true;},
  status:function(){
    var ms=null;try{ms=manager?manager.state():null;}catch(e){}
    return {version:1,ready:STATE.ready,ambience:STATE.ambience,migrated:STATE.migrated,emitters:STATE.emitters,legacyLoopsStopped:STATE.legacyLoopsStopped,lastError:STATE.lastError,startedAt:STATE.startedAt,manager:ms,
      tapeContext:!!b1TapeContext(),mpu:MPU,footRouted:footRouted};
  }
};
})(window);
