/* FB-014 B2 gameplay event adapter v1 (runs inside the B2 gameplay window).
 *
 * Injected by the campaign page v7 extension after the approved B2 campaign
 * scripts and the Agent Interface v2 are loaded. Additive wrappers only; Echo's
 * patient, NPC, dialogue and boss systems are untouched:
 *   - elapsed time: frame-based accumulation inside tick() using the pause
 *     controller clock, only while the B2 runtime is ready, unlocked, in
 *     control (not cut), alive and the tab is visible
 *   - terminal.accessed: authoritative openTerminal(A) success (6 unique
 *     terminals; RESTRICTED RESEARCH ADMINISTRATION is category research)
 *   - document.accessed: authoritative readDocument(A) success (internal)
 *   - hostile.defeated: the approved B2 patient state changes hostile ->
 *     falling/dead after player damage (stable entity id b2-patient-01,
 *     source player-combat). Falling/dead states restored from a checkpoint
 *     are baselined and never counted.
 *   - damage.received / health.restored: health changes between ticks
 *     (baselined after every restore so checkpoint restores never count)
 *   - shots.fired: FrankHUDCheckpointView().shotAt advances (pistol shot)
 *   - shots.hit: FrankHUDCheckpointState().patientHits rises (successful hit)
 *   - optional objectives: objective engine 'completed' events (kind optional)
 *   - checkpoint-scoped statistics: capture() attaches state.fb014Stats;
 *     restore() and restartFromCheckpoint() restore it and count restarts
 *   - notification suppression + achievement review host hooks
 * Survivor assistance is not emitted: the B2 Sarah escort / restrained
 * patient rescue are not implemented in this approved build.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffFB014B2&&win.FreebuffFB014B2.version>=1)return;
var VERSION=1;
var api=null;
try{api=win.top&&win.top.FreebuffFB014?win.top.FreebuffFB014:null;}catch(e){api=null;}
if(!api)return;

var ENTITY_PATIENT='b2-patient-01';
var TERMINALS=[
  {id:'b2.terminal.security-operations',category:'operations'},
  {id:'b2.terminal.medical-intake',category:'operations'},
  {id:'b2.terminal.departmental-correspondence',category:'operations'},
  {id:'b2.terminal.subject-records',category:'operations'},
  {id:'b2.terminal.clinical-review',category:'operations'},
  {id:'b2.terminal.restricted-research',category:'research'}
];

function emit(type,payload){
  try{return api.recordEvent(type,payload,{source:'b2-adapter'});}catch(e){return null;}
}
function pauseApi(){try{return win.FreebuffAgentHost&&win.FreebuffAgentHost.pause?win.FreebuffAgentHost.pause:null;}catch(e){return null;}}
function rawNow(){
  var p=pauseApi();
  if(p&&typeof p.clock==='function'){try{var t=p.clock();if(isFinite(t))return t;}catch(e){}}
  return performance.now();
}
function isPaused(){var p=pauseApi();try{return !!(p&&typeof p.isPaused==='function'&&p.isPaused());}catch(e){return false;}}
function hudView(){try{return win.FrankHUDCheckpointView?win.FrankHUDCheckpointView():null;}catch(e){return null;}}
function captureState(){try{return win.FrankHUDB2State&&typeof win.FrankHUDB2State.capture==='function'?win.FrankHUDB2State.capture():null;}catch(e){return null;}}
function isActive(){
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

// ---- baselines (never emit on restore) -------------------------------------
var prevPatientState=null,prevHealth=null,prevHits=null,prevShotAt=null;
function resetBaselines(){
  var s=captureState();
  if(s){
    prevPatientState=s.patient&&s.patient.state?s.patient.state:null;
    prevHealth=isFinite(Number(s.health))?Number(s.health):null;
    prevHits=isFinite(Number(s.patientHits))?Number(s.patientHits):null;
  }
  var v=hudView();
  prevShotAt=v&&Number.isFinite(v.shotAt)?v.shotAt:null;
  lastNow=null;
}

// ---- per-frame observation (runs inside tick, after approval tick work) ----
function observe(){
  var s=captureState();
  if(s){
    var st=s.patient&&s.patient.state?s.patient.state:null;
    if(prevPatientState==='hostile'&&(st==='falling'||st==='dead')){
      emit('hostile.defeated',{sublevel:'B2',entityId:ENTITY_PATIENT,entityType:'patient',entityLabel:'B2 PATIENT',source:'player-combat'});
    }
    prevPatientState=st;
    var h=Number(s.health);
    if(isFinite(h)){
      if(prevHealth!==null){
        if(h<prevHealth)emit('damage.received',{sublevel:'B2',amount:prevHealth-h});
        else if(h>prevHealth)emit('health.restored',{sublevel:'B2',amount:h-prevHealth});
      }
      prevHealth=h;
    }
    var hits=Number(s.patientHits);
    if(isFinite(hits)){
      if(prevHits!==null&&hits>prevHits)emit('shots.hit',{sublevel:'B2',count:Math.floor(hits-prevHits)});
      prevHits=hits;
    }
  }
  var v=hudView();
  if(v){
    var sa=v.shotAt;
    if(Number.isFinite(sa)&&sa!==prevShotAt){
      emit('shots.fired',{sublevel:'B2'});
      prevShotAt=sa;
    }
  }
}

// ---- elapsed time + observation through tick -------------------------------
var lastNow=null;
function onVisibility(){lastNow=null;}
doc.addEventListener('visibilitychange',onVisibility,false);
var prevTick=win.tick;
if(typeof prevTick==='function'){
  win.tick=function(){
    var now=rawNow();
    var delta=lastNow===null?0:now-lastNow;
    lastNow=now;
    if(isActive()&&!isPaused()&&delta>0&&delta<=1000){
      try{api.addTime(delta,'B2');}catch(e){}
    }
    var r=prevTick.apply(this,arguments);
    try{observe();}catch(e){}
    return r;
  };
}

// ---- terminals -------------------------------------------------------------
var prevOpenTerminal=win.openTerminal;
if(typeof prevOpenTerminal==='function'){
  win.openTerminal=function(A){
    var r=prevOpenTerminal.apply(this,arguments);
    try{
      if(r===true&&A&&typeof A.meta==='number'&&isFinite(A.meta)){
        var idx=Math.max(0,Math.floor(A.meta));
        var meta=TERMINALS[idx]||{id:'b2.terminal.'+idx,category:'operations'};
        var title='';
        try{
          if(typeof B2TerminalRecords!=='undefined'&&B2TerminalRecords[idx]&&B2TerminalRecords[idx].title)title=B2TerminalRecords[idx].title;
        }catch(e){}
        emit('terminal.accessed',{sublevel:'B2',terminalId:meta.id,title:title,category:meta.category});
      }
    }catch(e){}
    return r;
  };
}

// ---- documents (internal statistic only) -----------------------------------
var prevReadDocument=win.readDocument;
if(typeof prevReadDocument==='function'){
  win.readDocument=function(A){
    var r=prevReadDocument.apply(this,arguments);
    try{
      if(r===true&&A&&typeof A.meta==='string'&&A.meta)emit('document.accessed',{sublevel:'B2',documentId:'b2.doc.'+A.meta});
    }catch(e){}
    return r;
  };
}

// ---- optional objectives hook ----------------------------------------------
try{
  var Obj=win.FreebuffB2Objectives;
  if(Obj&&Obj.engine&&typeof Obj.engine.on==='function'){
    Obj.engine.on('completed',function(ev){
      try{
        if(!ev||!ev.objectiveId)return;
        var d=Obj.engine.getDefinition?Obj.engine.getDefinition(ev.objectiveId):null;
        if(d&&d.kind==='optional')emit('objective.optional.completed',{sublevel:'B2',objectiveId:ev.objectiveId});
      }catch(e){}
    });
  }
}catch(e){}

// ---- checkpoint-scoped statistics in approved save states ------------------
var S=win.FreebuffB2Save;
function currentDifficulty(){try{var st=S&&S.status?S.status():null;return st&&st.difficulty==='veteran'?'veteran':'rookie';}catch(e){return 'rookie';}}
if(S){
  var prevCapture=S.capture,prevRestore=S.restore,prevRestart=S.restartFromCheckpoint;
  if(typeof prevCapture==='function'){
    S.capture=function(id,label){
      var st=prevCapture.apply(this,arguments);
      try{if(st&&typeof st==='object')st.fb014Stats=api.statsForCapture('B2',(st&&st.difficulty)||currentDifficulty());}catch(e){}
      return st;
    };
  }
  if(typeof prevRestore==='function'){
    S.restore=function(state){
      var r=prevRestore.apply(this,arguments);
      try{
        if(r&&r.ok){
          if(api.restoreRun)api.restoreRun('B2',(state&&state.fb014Stats)||null,(state&&state.difficulty)||currentDifficulty());
          resetBaselines();
        }
      }catch(e){}
      return r;
    };
  }
  if(typeof prevRestart==='function'){
    S.restartFromCheckpoint=function(){
      var r=prevRestart.apply(this,arguments);
      try{
        if(r&&r.ok){
          // The approved restart uses its internal restore(); read the restored
          // checkpoint's FB-014 stats from the newest valid campaign save.
          var st=null,diff=currentDifficulty();
          try{
            var ld=win.top&&win.top.FreebuffCampaignPage&&win.top.FreebuffCampaignPage.save?win.top.FreebuffCampaignPage.save.load():null;
            if(ld&&ld.ok&&ld.state&&ld.state.sublevel==='B2'){st=ld.state.fb014Stats||null;diff=ld.state.difficulty||diff;}
          }catch(e){}
          if(api.restoreRun)api.restoreRun('B2',st,diff);
          resetBaselines();
          if(api.recordCheckpointRestart)api.recordCheckpointRestart('B2');
        }
      }catch(e){}
      return r;
    };
  }
}

// ---- achievement notification suppression ----------------------------------
try{
  var N=win.FreebuffFB014Notify;
  if(N&&typeof N.setSuppressedProvider==='function'){
    N.setSuppressedProvider(function(){
      try{
        var R=win.B2BriefingRuntime;
        if(!R||!R.ready)return true;
        if(typeof R.locked==='function'&&R.locked())return true;
        var v=hudView();
        if(v&&v.cut)return true;
        if(typeof pendingUse!=='undefined'&&pendingUse)return true;
        if(typeof signReading!=='undefined'&&signReading)return true;
        if(typeof activeTerminal!=='undefined'&&activeTerminal!==null)return true;
        if(win.FreebuffAgentInterface&&win.FreebuffAgentInterface.isOpen&&win.FreebuffAgentInterface.isOpen())return true;
        return false;
      }catch(e){return true;}
    });
    N.wake();
  }
}catch(e){}

window.FreebuffFB014B2={version:VERSION,sublevel:'B2',
  status:function(){
    var run=null;try{run=api.engine?api.engine.current():null;}catch(e){}
    return {version:VERSION,attached:true,active:isActive(),paused:isPaused(),difficulty:currentDifficulty(),
      baselines:{patient:prevPatientState,health:prevHealth,hits:prevHits,shotAt:prevShotAt},
      runElapsedMs:run&&run.sublevel==='B2'?run.elapsedMs:null};
  }};
window.FreebuffFB014B2.resetBaselines=resetBaselines;
try{api.onWindowReady('B2',win);}catch(e){}
})();
