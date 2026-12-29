/* FB-017 B2 gameplay adapter v1 (runs INSIDE the B2 gameplay window).
 *
 * Injected by the FB-017 campaign page module AFTER the approved B2 campaign
 * scripts and the FB-014 B2 adapter. Additive wrappers only; no B2 enemy,
 * combat, checkpoint or layout behaviour is changed:
 *
 *   - active play time (B2-08): frame accumulation through the pause clock
 *     while the B2 runtime is ready, unlocked (normal control after the
 *     mandatory briefing), in control (not in the acquisition cutscene),
 *     alive, visible and not paused. Frozen at B2 completion when a B2
 *     completion route exists.
 *   - terminals + documents (B2-06): openTerminal(A) === true and
 *     readDocument(A) === true for the 5 accessible terminals (records 0-4;
 *     record 5 restricted-research is inside the sealed chamber) and the 19
 *     accessible documents (C01-C08, M01-M05, R01-R03, N01-N03; R04 is
 *     inside the sealed chamber).
 *   - hostile patients (B2-04/B2-05): the approved B2 save bridge
 *     (FrankHUDB2State.capture) is observed once per tick. A rise of
 *     patientHits is one landed hit; the patient HP loss of that hit gives
 *     the authoritative damage source (unarmed punch 10, pistol round 20).
 *     hostile -> falling/dead after player damage is the defeat event for the
 *     stable entity id b2-patient-01. Restored falling/dead states are
 *     baselined and never counted. A legacy checkpoint without FB-017 run
 *     data whose patient already took hits cannot prove an unarmed-only
 *     history, so that enemy is marked as mixed for the run.
 *   - B2-01/02 (rescue), B2-03 (cargo elevator boss) and B2-07 (health kits)
 *     have no gameplay source in this baseline. The adapter keeps documented
 *     hooks (win.FreebuffB2Rescue completion events, boss encounter events,
 *     health-kit consumption functions) that are wired only when such an
 *     authoritative API exists; without it the achievements stay registered
 *     and unevaluable (see FB-017 documentation).
 *   - checkpoint progress: FreebuffB2Save.capture() attaches state.fb017Run;
 *     restore() and restartFromCheckpoint() restore it.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffFB017B2&&win.FreebuffFB017B2.version>=1)return;
var VERSION=1;
var api=null;
try{api=win.top&&win.top.FreebuffFB017?win.top.FreebuffFB017:null;}catch(e){api=null;}
if(!api)return;

var ENEMY='b2-patient-01';
var TERMINAL_IDS=['b2.terminal.security-operations','b2.terminal.medical-intake','b2.terminal.departmental-correspondence','b2.terminal.subject-records','b2.terminal.clinical-review'];
var DOC_IDS=['C01','C02','C03','C04','C05','C06','C07','C08','M01','M02','M03','M04','M05','R01','R02','R03','N01','N02','N03'];

function pauseApi(){try{return win.FreebuffAgentHost&&win.FreebuffAgentHost.pause?win.FreebuffAgentHost.pause:null;}catch(e){return null;}}
function rawNow(){var p=pauseApi();if(p&&typeof p.clock==='function'){try{var t=p.clock();if(isFinite(t))return t;}catch(e){}}return performance.now();}
function isPaused(){var p=pauseApi();try{return !!(p&&typeof p.isPaused==='function'&&p.isPaused());}catch(e){return false;}}
function hudView(){try{return win.FrankHUDCheckpointView?win.FrankHUDCheckpointView():null;}catch(e){return null;}}
function captureState(){try{return win.FrankHUDB2State&&typeof win.FrankHUDB2State.capture==='function'?win.FrankHUDB2State.capture():null;}catch(e){return null;}}
function inControl(){
  try{
    if(doc.hidden)return false;
    var R=win.B2BriefingRuntime;
    if(!R||!R.ready)return false;
    if(typeof R.locked==='function'&&R.locked())return false;
    var v=hudView();
    if(v&&v.cut)return false;
    if(v&&!(Number(v.health)>0))return false;
    return true;
  }catch(e){return false;}
}

// ---- baselines + per-tick observation --------------------------------------
var obs=null,timerArmed=false,lastNow=null;
function resetBaselines(withSnapshot){
  var s=captureState();
  if(s&&s.patient){
    obs={hits:isFinite(Number(s.patientHits))?Number(s.patientHits):0,hp:isFinite(Number(s.patient.hp))?Number(s.patient.hp):0,state:s.patient.state||null};
  }else obs=null;
  lastNow=null;timerArmed=false;
  return obs;
}
function observe(){
  var s=captureState();
  if(!s||!s.patient)return;
  var hits=isFinite(Number(s.patientHits))?Number(s.patientHits):0;
  var hp=isFinite(Number(s.patient.hp))?Number(s.patient.hp):0;
  var st=s.patient.state||null;
  if(!obs){obs={hits:hits,hp:hp,state:st};return;}
  if(hits>obs.hits){
    var dh=hits-obs.hits,dmg=Math.max(0,obs.hp-hp);
    var per=dh>0?dmg/dh:0;
    // Punch = 10 HP, pistol round = 20 HP in the approved B2 combat bridge.
    // Anything in between is treated as mixed (cannot qualify Old School).
    var kind=per<=12?'unarmed':'other';
    try{api.b2EnemyDamage(ENEMY,kind);}catch(e){}
  }
  if(obs.state==='hostile'&&(st==='falling'||st==='dead')){
    try{api.b2EnemyDefeated(ENEMY);}catch(e){}
  }
  obs={hits:hits,hp:hp,state:st};
}

var prevTick=win.tick;
if(typeof prevTick==='function'&&!prevTick.__fb017Wrapped){
  var wrappedTick=function(){
    var now=rawNow();
    try{
      if(!inControl()||isPaused()){
        if(!inControl()){timerArmed=false;lastNow=null;}
      }else{
        var delta=lastNow===null?0:now-lastNow;
        lastNow=now;
        if(!timerArmed)timerArmed=true;
        else if(delta>0&&delta<=1000)api.trackTime('B2',delta);
      }
    }catch(e){}
    var r=prevTick.apply(this,arguments);
    try{observe();}catch(e){}
    return r;
  };
  wrappedTick.__fb017Wrapped=true;
  win.tick=wrappedTick;
}
doc.addEventListener('visibilitychange',function(){lastNow=null;},false);

// ---- terminals (accessible records 0-4) ------------------------------------
try{
  if(typeof win.openTerminal==='function'&&!win.openTerminal.__fb017Wrapped){
    var prevTerm=win.openTerminal;
    var wrappedTerm=function(A){
      var r=prevTerm.apply(this,arguments);
      try{
        if(r===true&&A&&typeof A.meta==='number'&&isFinite(A.meta)){
          var idx=Math.max(0,Math.floor(A.meta));
          if(TERMINAL_IDS[idx])api.b2Terminal(TERMINAL_IDS[idx]);
        }
      }catch(e){}
      return r;
    };
    wrappedTerm.__fb017Wrapped=true;
    win.openTerminal=wrappedTerm;
  }
}catch(e){}

// ---- documents (accessible set; R04 excluded) ------------------------------
try{
  if(typeof win.readDocument==='function'&&!win.readDocument.__fb017Wrapped){
    var prevDoc=win.readDocument;
    var wrappedDoc=function(A){
      var r=prevDoc.apply(this,arguments);
      try{
        if(r===true&&A&&typeof A.meta==='string'&&DOC_IDS.indexOf(A.meta)>=0)api.b2Document('b2.doc.'+A.meta);
      }catch(e){}
      return r;
    };
    wrappedDoc.__fb017Wrapped=true;
    win.readDocument=wrappedDoc;
  }
}catch(e){}

// ---- optional authoritative sources for content absent from this baseline --
var hooks={rescue:false,boss:false,healthKit:false};
try{
  var R=win.FreebuffB2Rescue;
  if(R&&typeof R.on==='function'){
    hooks.rescue=true;
    R.on('completed',function(){try{api.b2Rescue({freed:true,completed:true});}catch(e){}});
    R.on('freed',function(){try{api.b2Rescue({freed:true});}catch(e){}});
  }
  var B=win.FreebuffB2Boss||win.FreebuffB2CargoBoss;
  if(B&&typeof B.on==='function'){
    hooks.boss=true;
    B.on('start',function(){try{api.b2Boss({started:true});}catch(e){}});
    B.on('damage',function(){try{api.b2Boss({damaged:true});}catch(e){}});
    B.on('defeated',function(){try{api.b2Boss({defeated:true});}catch(e){}});
  }
  ['useHealthKit','consumeHealthKit'].forEach(function(name){
    if(typeof win[name]==='function'&&!win[name].__fb017Wrapped){
      hooks.healthKit=true;
      var prevHK=win[name];
      var wrappedHK=function(){var r=prevHK.apply(this,arguments);try{if(r!==false)api.b2KitUsed();}catch(e){}return r;};
      wrappedHK.__fb017Wrapped=true;
      win[name]=wrappedHK;
    }
  });
}catch(e){}

// ---- checkpoint progress in the approved B2 save states --------------------
var S=win.FreebuffB2Save;
var restoredSeen=false;
function currentDifficulty(){try{var st=S&&S.status?S.status():null;return st&&st.difficulty==='veteran'?'veteran':'rookie';}catch(e){return 'rookie';}}
function applyRestore(state){
  var snap=(state&&state.fb017Run)||null;
  var res=null;
  try{res=api.restoreFromCheckpoint('B2',snap,{checkpointId:(state&&state.checkpointId)||null,difficulty:(state&&state.difficulty)||currentDifficulty()});}catch(e){res=null;}
  resetBaselines();
  // Legacy mid-level checkpoint without FB-017 history: existing patient
  // damage cannot be attributed to unarmed attacks.
  try{
    if(res&&res.legacy===true&&obs&&obs.hits>0&&obs.state==='hostile')api.b2EnemyDamage(ENEMY,'other');
  }catch(e){}
}
if(S){
  var prevCapture=S.capture,prevRestore=S.restore,prevRestart=S.restartFromCheckpoint;
  if(typeof prevCapture==='function'&&!prevCapture.__fb017Wrapped){
    var wrappedCapture=function(){
      var st=prevCapture.apply(this,arguments);
      try{
        if(st&&typeof st==='object'&&st.fb017Run===undefined){
          var snap=api.snapshotRun('B2');
          if(snap)st.fb017Run=snap;
        }
      }catch(e){}
      return st;
    };
    wrappedCapture.__fb017Wrapped=true;
    S.capture=wrappedCapture;
  }
  if(typeof prevRestore==='function'&&!prevRestore.__fb017Wrapped){
    var wrappedRestore=function(state){
      var r=prevRestore.apply(this,arguments);
      try{if(r&&r.ok){restoredSeen=true;applyRestore(state);}}catch(e){}
      return r;
    };
    wrappedRestore.__fb017Wrapped=true;
    S.restore=wrappedRestore;
  }
  if(typeof prevRestart==='function'&&!prevRestart.__fb017Wrapped){
    var wrappedRestart=function(){
      var r=prevRestart.apply(this,arguments);
      try{
        if(r&&r.ok){
          var st=null;
          try{
            var ld=win.top&&win.top.FreebuffCampaignPage&&win.top.FreebuffCampaignPage.save?win.top.FreebuffCampaignPage.save.load():null;
            if(ld&&ld.ok&&ld.state&&ld.state.sublevel==='B2')st=ld.state;
          }catch(e){}
          applyRestore(st);
        }
      }catch(e){}
      return r;
    };
    wrappedRestart.__fb017Wrapped=true;
    S.restartFromCheckpoint=wrappedRestart;
  }
}

// ---- attach handshake -------------------------------------------------------
function fallbackRestore(){
  if(restoredSeen)return;
  try{
    var lr=S&&S.status?S.status().lastRestore:null;
    if(lr&&lr.checkpointId){
      var pg=win.top&&win.top.FreebuffCampaignPage;
      var ld=pg&&pg.save&&pg.save.load?pg.save.load():null;
      if(ld&&ld.ok&&ld.state&&ld.state.sublevel==='B2'&&ld.state.checkpointId===lr.checkpointId){
        var r=api.restoreFromCheckpoint('B2',ld.state.fb017Run||null,{checkpointId:ld.state.checkpointId,difficulty:ld.state.difficulty||currentDifficulty()});
        restoredSeen=true;resetBaselines();
        try{if(r&&r.legacy===true&&obs&&obs.hits>0&&obs.state==='hostile')api.b2EnemyDamage(ENEMY,'other');}catch(e){}
      }
    }
  }catch(e){}
}
try{fallbackRestore();}catch(e){}
try{api.adapterReady('B2',win,{restoredSeen:restoredSeen});}catch(e){}

win.FreebuffFB017B2={version:VERSION,sublevel:'B2',
  status:function(){
    return {version:VERSION,attached:true,restoredSeen:restoredSeen,armed:timerArmed,inControl:inControl(),paused:isPaused(),
      hooks:{rescue:hooks.rescue,boss:hooks.boss,healthKit:hooks.healthKit},observed:obs?{hits:obs.hits,hp:obs.hp,state:obs.state}:null};
  }};
})();
