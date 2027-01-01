/* FB-014 B1 gameplay event adapter v1 (runs inside the B1 gameplay window).
 *
 * Injected by the campaign page v7 extension after the approved B1 campaign
 * scripts and the Agent Interface v2 are loaded. Additive wrappers only:
 *   - elapsed time: frame-based accumulation inside update() using the pause
 *     controller clock, only during active player-controlled gameplay
 *   - terminal.accessed: authoritative openTerminal(id) success
 *   - b1.clue.code-found: authoritative openInspect('codeNote') success
 *   - document.accessed: authoritative openInspect('doc_*') success (internal)
 *   - damage.received: applyFrankDamage() actual healthLost + armorLost
 *   - health.restored: recoverInCabin() actual health gain
 *   - optional objectives: objective engine 'completed' events (kind optional)
 *   - checkpoint-scoped statistics: FreebuffB1Save.capture() attaches the
 *     additive state.fb014Stats; restore() restores it
 *   - notification suppression + achievement review host hooks
 * B1 emits NO hostile.defeated and NO survivor.assisted events: the approved
 * B1 build has no authoritative player-defeat or survivor-assistance event
 * (the scripted B1 patient transformation is not a player kill and the three
 * B1 survivors are dialogue-only). Both counters therefore stay 0 in B1.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffFB014B1&&win.FreebuffFB014B1.version>=1)return;
var VERSION=1;
var api=null;
try{api=win.top&&win.top.FreebuffFB014?win.top.FreebuffFB014:null;}catch(e){api=null;}
if(!api)return;

function emit(type,payload){
  try{return api.recordEvent(type,payload,{source:'b1-adapter'});}catch(e){return null;}
}
function pauseApi(){try{return win.FreebuffAgentHost&&win.FreebuffAgentHost.pause?win.FreebuffAgentHost.pause:null;}catch(e){return null;}}
function rawNow(){
  var p=pauseApi();
  if(p&&typeof p.clock==='function'){try{var t=p.clock();if(isFinite(t))return t;}catch(e){}}
  return performance.now();
}
function isPaused(){var p=pauseApi();try{return !!(p&&typeof p.isPaused==='function'&&p.isPaused());}catch(e){return false;}}
function isActive(){
  try{
    if(doc.hidden)return false;
    if(!(typeof releaseStarted!=='undefined'&&releaseStarted===true))return false;
    if(!(typeof baselineStarted!=='undefined'&&baselineStarted===true))return false;
    if(typeof reveal!=='undefined'&&reveal)return false;
    if(typeof playerStatus!=='undefined'&&playerStatus&&!(Number(playerStatus.health)>0))return false;
    return true;
  }catch(e){return false;}
}

// ---- elapsed gameplay time (frame accumulation through the pause clock) ----
var lastNow=null;
function onVisibility(){lastNow=null;}
doc.addEventListener('visibilitychange',onVisibility,false);
var prevUpdate=win.update;
if(typeof prevUpdate==='function'){
  win.update=function(){
    var now=rawNow();
    var delta=lastNow===null?0:now-lastNow;
    lastNow=now;
    if(isActive()&&!isPaused()&&delta>0&&delta<=1000){
      try{api.addTime(delta,'B1');}catch(e){}
    }
    return prevUpdate.apply(this,arguments);
  };
}

// ---- terminals (unique stable ids; only the three real terminals) ----------
var TERMINALS={admin:{id:'b1.terminal.admin',title:'ADMINISTRATIVE OFFICES',category:'operations'},
  research:{id:'b1.terminal.research',title:'RESEARCH ADMINISTRATION',category:'research'},
  security:{id:'b1.terminal.security',title:'SECURITY OFFICE',category:'operations'}};
var prevOpenTerminal=win.openTerminal;
if(typeof prevOpenTerminal==='function'){
  win.openTerminal=function(id){
    var r=prevOpenTerminal.apply(this,arguments);
    try{
      if(r===true&&typeof id==='string'){
        var meta=TERMINALS[id]||{id:'b1.terminal.'+id,title:String(id).toUpperCase(),category:'operations'};
        emit('terminal.accessed',{sublevel:'B1',terminalId:meta.id,title:meta.title,category:meta.category});
      }
    }catch(e){}
    return r;
  };
}

// ---- environmental clue + documents (openInspect success) ------------------
var prevOpenInspect=win.openInspect;
if(typeof prevOpenInspect==='function'){
  win.openInspect=function(key,b,face){
    var r=prevOpenInspect.apply(this,arguments);
    try{
      var nowInspecting=false;try{nowInspecting=(inspecting===true);}catch(e){}
      if(nowInspecting&&typeof key==='string'){
        if(key==='codeNote'){
          emit('b1.clue.code-found',{sublevel:'B1',clueId:'b1.clue.code-note'});
        }else if(key.indexOf('doc_')===0){
          emit('document.accessed',{sublevel:'B1',documentId:'b1.doc.'+key.slice(4)});
        }
      }
    }catch(e){}
    return r;
  };
}

// ---- damage received (every B1 hit path goes through applyFrankDamage) -----
var prevApplyDamage=win.applyFrankDamage;
if(typeof prevApplyDamage==='function'){
  win.applyFrankDamage=function(amount,options){
    var hit=prevApplyDamage.apply(this,arguments);
    try{
      var hl=Number(hit&&hit.healthLost)||0,al=Number(hit&&hit.armorLost)||0;
      if(hl+al>0)emit('damage.received',{sublevel:'B1',amount:hl+al,healthLost:hl,armorLost:al});
    }catch(e){}
    return hit;
  };
}

// ---- health restored (existing emergency medkit event) ---------------------
var prevRecover=win.recoverInCabin;
if(typeof prevRecover==='function'){
  win.recoverInCabin=function(){
    var before=0;try{before=Number(playerStatus.health)||0;}catch(e){}
    var r=prevRecover.apply(this,arguments);
    try{
      if(r){var after=Number(playerStatus&&playerStatus.health)||0;if(after>before)emit('health.restored',{sublevel:'B1',amount:after-before});}
    }catch(e){}
    return r;
  };
}

// ---- optional objectives (hook only; B1 has no optional objectives in V1) --
try{
  var Obj=win.FreebuffB1Objectives;
  if(Obj&&Obj.engine&&typeof Obj.engine.on==='function'){
    Obj.engine.on('completed',function(ev){
      try{
        if(!ev||!ev.objectiveId)return;
        var d=Obj.engine.getDefinition?Obj.engine.getDefinition(ev.objectiveId):null;
        if(d&&d.kind==='optional')emit('objective.optional.completed',{sublevel:'B1',objectiveId:ev.objectiveId});
      }catch(e){}
    });
  }
}catch(e){}

// ---- checkpoint-scoped statistics in approved save states ------------------
var S=win.FreebuffB1Save;
function currentDifficulty(){try{var st=S&&S.status?S.status():null;return st&&st.difficulty==='veteran'?'veteran':'rookie';}catch(e){return 'rookie';}}
if(S){
  var prevCapture=S.capture,prevRestore=S.restore;
  if(typeof prevCapture==='function'){
    S.capture=function(id,label){
      var st=prevCapture.apply(this,arguments);
      try{if(st&&typeof st==='object')st.fb014Stats=api.statsForCapture('B1',(st&&st.difficulty)||currentDifficulty());}catch(e){}
      return st;
    };
  }
  if(typeof prevRestore==='function'){
    S.restore=function(state){
      var r=prevRestore.apply(this,arguments);
      try{
        if(r&&r.ok&&api.restoreRun)api.restoreRun('B1',(state&&state.fb014Stats)||null,(state&&state.difficulty)||currentDifficulty());
        lastNow=null;
      }catch(e){}
      return r;
    };
  }
}

// ---- achievement notification suppression (defer during important moments) -
try{
  var N=win.FreebuffFB014Notify;
  if(N&&typeof N.setSuppressedProvider==='function'){
    N.setSuppressedProvider(function(){
      try{
        if(typeof releaseStarted==='undefined'||!releaseStarted)return true;
        if(typeof inspecting!=='undefined'&&inspecting)return true;
        if(typeof activeTerminal!=='undefined'&&activeTerminal!==null)return true;
        if(typeof activeSecurity!=='undefined'&&activeSecurity)return true;
        if(typeof liftPanelOpen!=='undefined'&&liftPanelOpen)return true;
        if(typeof pendingUse!=='undefined'&&pendingUse)return true;
        if(typeof reveal!=='undefined'&&reveal)return true;
        if(typeof lift!=='undefined'&&lift&&(lift.state==='closing'||lift.state==='travel'))return true;
        if(win.FreebuffAgentInterface&&win.FreebuffAgentInterface.isOpen&&win.FreebuffAgentInterface.isOpen())return true;
        if(S&&S.isTransitioning&&S.isTransitioning())return true;
        return false;
      }catch(e){return true;}
    });
    N.wake();
  }
}catch(e){}

win.FreebuffFB014B1={version:VERSION,sublevel:'B1',
  status:function(){
    var run=null;try{run=api.engine?api.engine.current():null;}catch(e){}
    return {version:VERSION,attached:true,active:isActive(),paused:isPaused(),difficulty:currentDifficulty(),
      clamps:{inspecting:typeof inspecting!=='undefined'&&inspecting,terminal:typeof activeTerminal!=='undefined'&&activeTerminal,liftPanelOpen:typeof liftPanelOpen!=='undefined'&&liftPanelOpen},
      runElapsedMs:run&&run.sublevel==='B1'?run.elapsedMs:null};
  }};
try{api.onWindowReady('B1',win);}catch(e){}
})();
