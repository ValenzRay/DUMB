/* FB-017 campaign page module v1 (D.U.M.B. level-specific achievements).
 *
 * Loaded by playtest_freebuff_campaign_fb017_v1.html after the approved
 * campaign page chain. Composes the FB-017 modules with the approved
 * FB-014 page orchestrator (window.FreebuffFB014) and never edits it:
 *
 *   1. Registers the 16 FB-017 definitions in the approved achievement engine
 *      with notify:false (no toasts, no agent notifications) so permanent
 *      unlocks live in the existing DUMB-PROGRESS v1 document and travel in
 *      backup export/import unchanged.
 *   2. Creates the run tracker (freebuff_fb017_achievement_tracker_v1.js)
 *      with the registry (freebuff_fb017_achievement_registry_v1.js).
 *   3. Freezes the B1 run timer when the B1->B2 transition begins (the exact
 *      completion instant, before the approved page v7 builds the report).
 *   4. Replaces the early dossier hook: every rendered dossier gets its
 *      `achievements` array (8 entries, layout order, earned = permanently
 *      unlocked) synchronously BEFORE the renderer builds the paper, so
 *      completion achievements are evaluated and shown in their final state
 *      on the first frame, with no dependency on later initialisation.
 *   5. Injects the B1/B2 FB-017 adapters into the gameplay windows after the
 *      FB-014 adapters are attached, exposes the adapter bridge
 *      (trackTime/tvSample/event records/checkpoint snapshot/restore) and
 *      starts a fresh verified run for new level entries, restores or
 *      marks legacy mid-level checkpoints unverified.
 *   6. New Game clears the active run only; permanent unlocks are kept.
 *
 * Public: window.FreebuffFB017 {registry, tracker, phase, status,
 *   dossierEntries, previewDossier, restoreFromCheckpoint, ...}.
 */
(function(){
'use strict';
if(window.FreebuffFB017&&window.FreebuffFB017.version>=1)return;
var F=window.FreebuffFB014;
var Registry=window.FreebuffFB017Registry,Tracker=window.FreebuffFB017Tracker;
if(!F||!F.achievements||!Registry||!Tracker){
  try{console.warn('[FB-017] required modules are not loaded');}catch(e){}
  return;
}
var page=window.FreebuffCampaignPage,campaign=window.FreebuffCampaign;
var save=page&&page.save?page.save:null;
var ach=F.achievements;
var VERSION=1;
var attached={B1:null,B2:null};
var lastEval=null;

function log(w,e){try{console.warn('[FB-017] '+w+': '+String(e&&e.message||e));}catch(_){}}
function clone(v){try{return JSON.parse(JSON.stringify(v));}catch(e){return null;}}
function unlockedMap(){try{return ach.unlockedMap();}catch(e){return {};}}
function attachedWins(){var out=[];['B1','B2'].forEach(function(k){if(attached[k])out.push(attached[k]);});return out;}
function refreshUi(){
  try{
    attachedWins().forEach(function(w){
      try{if(w&&w.FreebuffFB014Achievements&&typeof w.FreebuffFB014Achievements.refresh==='function')w.FreebuffFB014Achievements.refresh();}catch(e){}
    });
  }catch(e){}
}

// ---- register the level definitions (no notifications) ---------------------
try{
  Registry.levels().forEach(function(L){
    ach.registerMany(L.achievements.map(function(def){
      return {id:def.id,title:def.title,description:def.description,condition:function(){return false;},
        hidden:false,notify:false,sublevels:[L.id],category:L.id,provisional:def.provisional===true};
    }));
  });
}catch(e){log('register',e);}

var tracker=Tracker.create({ach:ach,registry:Registry,onUnlock:function(rec){
  try{refreshUi();}catch(e){}
  try{api.lastUnlock=rec;}catch(e){}
}});

// ---- context helpers ---------------------------------------------------------
function statsRun(){try{return F.engine&&F.engine.current?F.engine.current():null;}catch(e){return null;}}
function currentDifficulty(){var r=statsRun();return r&&(r.difficulty==='veteran'||r.difficulty==='rookie')?r.difficulty:null;}
function diffOf(level,win){
  try{
    if(level==='B1'){var s1=win&&win.FreebuffB1Save&&win.FreebuffB1Save.status?win.FreebuffB1Save.status():null;if(s1&&(s1.difficulty==='rookie'||s1.difficulty==='veteran'))return s1.difficulty;}
    else{var s2=win&&win.FreebuffB2Save&&win.FreebuffB2Save.status?win.FreebuffB2Save.status():null;if(s2&&(s2.difficulty==='rookie'||s2.difficulty==='veteran'))return s2.difficulty;}
  }catch(e){}
  try{var pk=campaign&&campaign.peek?campaign.peek():null;if(pk&&pk.valid&&pk.checkpoint&&(pk.checkpoint.difficulty==='rookie'||pk.checkpoint.difficulty==='veteran'))return pk.checkpoint.difficulty;}catch(e){}
  return 'rookie';
}
function gameWin(){try{return page.gameWindow?page.gameWindow():null;}catch(e){return null;}}
function storedUnlocked(){
  // Reads the persisted document directly; used only if the live engine map is unavailable.
  try{var raw=window.localStorage.getItem(F.key||'dumb_campaign_fb014_v1');if(!raw)return {};var d=JSON.parse(raw);return d&&d.achievements&&d.achievements.unlocked?d.achievements.unlocked:{};}catch(e){return {};}
}

// ---- dossier entries (presentation order = registry layout) ----------------
function entriesFor(level,forceIds){
  var L=Registry.level(level);
  if(!L)return null;
  var un=unlockedMap(),forced=null;
  if(Array.isArray(forceIds)){forced={};forceIds.forEach(function(id){forced[id]=true;});}
  return Registry.layout(level).map(function(x){
    return {id:x.id,code:x.code,title:x.title,earned:forced?!!forced[x.id]:!!un[x.id]};
  });
}

// ---- report preparation (called by the renderer BEFORE building the paper) --
function prepareReport(report){
  if(!report||typeof report!=='object')return report;
  if(report.achievements!==undefined)return report;
  var level=report.sublevel;
  if(!Registry.hasLevel(level))return report;
  if(report.synthetic===true){
    report.achievements=entriesFor(level,Array.isArray(report.previewEarned)?report.previewEarned:[]);
    return report;
  }
  if(report.kind==='completion'){
    var run=tracker.current();
    var res=null;
    try{res=tracker.evaluateCompletion(level,{difficulty:(run&&run.difficulty)||currentDifficulty()});}catch(e){log('evaluate',e);}
    lastEval=res;
    if(res&&res.unlocked&&res.unlocked.length)refreshUi();
  }
  var un=unlockedMap();
  if(!un||!Object.keys(un).length)un=storedUnlocked();
  report.achievements=Registry.layout(level).map(function(x){
    return {id:x.id,code:x.code,title:x.title,earned:!!un[x.id]};
  });
  return report;
}
window.FreebuffFB017Hooks={version:2,prepareReport:prepareReport,entries:entriesFor};

// ---- run lifecycle ----------------------------------------------------------
function runDifficulty(){var r=tracker.current();return (r&&r.difficulty)||currentDifficulty();}
function beginFresh(level,win){
  var r=tracker.beginRun(level,{verified:true,difficulty:diffOf(level,win)});
  tracker.current().difficulty=diffOf(level,win);
  return r;
}
function restoreFromCheckpoint(level,snap,meta){
  meta=meta||{};
  if(!Registry.hasLevel(level))return {ok:false,reason:'unknown-level'};
  var cpId=meta.checkpointId||null;
  var fresh=(level==='B1'&&cpId==='b1-arrival')||(level==='B2'&&cpId==='b2-entry');
  var res=tracker.restoreRun(level,snap||null,{freshOnMissing:fresh});
  if(tracker.current())tracker.current().difficulty=meta.difficulty||currentDifficulty()||'rookie';
  return res;
}
function freezeRun(level){
  var r=tracker.current();
  if(!r||r.level!==level)return false;
  return tracker.freeze();
}

// ---- adapter bridge (called from the B1/B2 gameplay windows) ---------------
function trackTime(level,ms){
  var r=tracker.current();
  if(!r||r.level!==level)return false;
  var ok=tracker.addTime(ms);
  if(ok)r.difficulty=r.difficulty||currentDifficulty();
  return ok;
}
function tvSample(level,marks){
  if(level!=='B1')return null;
  var r=tracker.current();
  if(!r||r.level!=='B1')return null;
  return tracker.tvMark(marks);
}
function tvStatus(level){
  var r=tracker.current();
  if(!r||r.level!==level)return null;
  return tracker.tvCoverage(r);
}
function ev(level,fn){var r=tracker.current();if(!r||r.level!==level)return null;return fn();}
function snapshotRun(level){
  var r=tracker.current();
  if(!r||r.level!==level)return null;
  return tracker.snapshot();
}

var injectWatch={timer:0,until:0,pending:false};
var ADAPTERS={B1:'freebuff_fb017_b1_adapter_v1.js',B2:'freebuff_fb017_b2_adapter_v1.js'};
function stageEl(){return document.getElementById('stage');}
function stageBlank(){try{var s=stageEl();if(!s)return true;var src=s.getAttribute('src')||'';return !src||src==='about:blank';}catch(e){return true;}}
function injectAdapter(w,level){
  try{if(w.__fb017Injecting)return;}catch(e){return;}
  try{w.__fb017Injecting=true;}catch(e){return;}
  injectWatch.pending=true;
  try{
    var d=w.document,s=d.createElement('script');
    s.src=new URL(ADAPTERS[level],location.href).href;
    s.async=false;
    s.onload=function(){try{w.__fb017Injecting=false;}catch(e){}injectWatch.pending=false;};
    s.onerror=function(){try{w.__fb017Injecting=false;}catch(e){}injectWatch.pending=false;log('adapter-load-'+level,Error('load failed'));};
    (d.head||d.body||d.documentElement).appendChild(s);
  }catch(e){try{w.__fb017Injecting=false;}catch(_){}injectWatch.pending=false;log('adapter-inject',e);}
}
function scan(){
  try{
    var stage=stageEl();
    if(!stage||stageBlank())return;
    var list=[];
    try{if(stage.contentWindow)list.push(stage.contentWindow);}catch(e){}
    try{
      var sd=stage.contentDocument;
      if(sd){
        if(sd.getElementById('game')&&sd.getElementById('game').contentWindow)list.push(sd.getElementById('game').contentWindow);
        var ifr=sd.querySelectorAll('iframe');
        for(var i=0;i<ifr.length;i++){if(ifr[i].contentWindow&&list.indexOf(ifr[i].contentWindow)<0)list.push(ifr[i].contentWindow);}
      }
    }catch(e){}
    list.forEach(function(w){
      try{
        if(!w||w===window)return;
        if(w.FreebuffFB017B1||w.FreebuffFB017B2||w.__fb017Injecting)return;
        if(w.__fb014Attached!==true)return;
        var d=w.document;if(!d||d.readyState!=='complete')return;
        var level=null;
        if(w.FreebuffB2Save&&w.FreebuffB2Objectives&&w.FreebuffB2Objectives.version>=4&&w.FreebuffAgentInterface&&w.FreebuffAgentHost)level='B2';
        else if(w.FreebuffB1Save&&w.FreebuffB1Save.adapterVersion>=2&&w.FreebuffB1Objectives&&w.FreebuffB1Objectives.version>=3&&w.FreebuffAgentInterface&&w.FreebuffAgentHost)level='B1';
        if(!level)return;
        injectAdapter(w,level);
      }catch(e){}
    });
  }catch(e){}
}
function scanTick(){
  if(Date.now()>injectWatch.until){stopWatch();return;}
  if(stageBlank()){stopWatch();return;}
  scan();
  if(!injectWatch.pending&&(attached.B1||attached.B2))stopWatch();
}
function startWatch(){
  injectWatch.until=Date.now()+600000;
  if(!injectWatch.timer)injectWatch.timer=setInterval(scanTick,140);
  scan();
}
function stopWatch(){if(injectWatch.timer){clearInterval(injectWatch.timer);injectWatch.timer=0;}}
try{var st=stageEl();if(st)st.addEventListener('load',function(){startWatch();},true);}catch(e){}
if(stageBlank())startWatch();

function adapterReady(level,win,info){
  info=info||{};
  attached[level]=win;
  try{
    if(level==='B1'){
      // Fresh level entry (New Game). A Continue restore that arrives a moment
      // later replaces this run through restoreFromCheckpoint(); if it already
      // arrived, a live run exists and is kept. A frozen run (previous session
      // paused at the completion instant) is also kept.
      var curB1=tracker.current();
      if(!(curB1&&curB1.level==='B1'&&curB1.frozen===true))beginFresh('B1',win);
    }else if(level==='B2'){
      var lr=null;try{lr=win.FreebuffB2Save&&win.FreebuffB2Save.status?win.FreebuffB2Save.status().lastRestore:null;}catch(e){}
      var ld=null;try{ld=save&&save.load?save.load():null;}catch(e){}
      if(info.restoredSeen!==true){
        if(lr&&lr.checkpointId&&ld&&ld.ok&&ld.state&&ld.state.sublevel==='B2'&&ld.state.checkpointId===lr.checkpointId){
          restoreFromCheckpoint('B2',ld.state.fb017Run||null,{checkpointId:ld.state.checkpointId,difficulty:ld.state.difficulty});
        }else if(!lr||!(lr.checkpointId)){
          // Direct entry with no checkpoint restore: fresh verified run.
          beginFresh('B2',win);
        }else if(ld&&ld.ok&&ld.state&&ld.state.sublevel==='B2'&&ld.state.checkpointId===lr.checkpointId){
          restoreFromCheckpoint('B2',ld.state.fb017Run||null,{checkpointId:ld.state.checkpointId,difficulty:ld.state.difficulty});
        }else{
          // Restore happened but the matching saved state is not readable yet
          // (transition arrival before the b2-entry checkpoint exists): the
          // run starts at the B2 entrance, so a fresh verified run is exact.
          beginFresh('B2',win);
        }
      }
    }
  }catch(e){log('adapterReady-'+level,e);}
  injectWatch.pending=false;
  refreshUi();
}

// ---- completion instant: freeze the run when the B1->B2 transition starts ---
try{
  var prevBegin=window.FreebuffCampaign.beginTransition;
  window.FreebuffCampaign.beginTransition=function(to,sourceState){
    try{
      if(to==='B2'&&sourceState&&sourceState.sublevel==='B1')freezeRun('B1');
    }catch(e){log('beginTransition',e);}
    return prevBegin.apply(this,arguments);
  };
}catch(e){log('wrap-beginTransition',e);}

// ---- campaign events: New Game clears only the active run -------------------
try{
  campaign.on(function(evt){
    try{
      if(!evt)return;
      if(evt.type==='new-game'){
        // The New Game handshake normally arrives before the level adapter
        // starts its run. Never clear a live, unfrozen run.
        var cur=tracker.current();
        if(!cur||cur.frozen===true){tracker.clear();lastEval=null;}
      }
    }catch(e){log('campaign-event',e);}
  });
}catch(e){}

// ---- synthetic dossier preview (development / visual validation only) ------
function previewDossier(level,earnedIds){
  level=Registry.hasLevel(level)?level:'B1';
  if(F.phase()!=='idle')return {ok:false,reason:'transition-'+F.phase()};
  if(F.report&&F.report.isVisible&&F.report.isVisible())return {ok:false,reason:'report-visible'};
  var w=attached[level]||gameWin();
  var pausedByPreview=false;
  try{
    if(w&&w.FreebuffAgentHost&&w.FreebuffAgentHost.pause&&w.FreebuffAgentHost.canPause&&w.FreebuffAgentHost.canPause()){
      w.FreebuffAgentHost.pause.pause('fb017-preview');
      pausedByPreview=true;
      if(w.FreebuffAgentHost.isUiOpen)pausedByPreview=false;
    }
  }catch(e){pausedByPreview=false;}
  var next=(level==='B1')?{id:'B2',title:(campaign.getSublevel&&campaign.getSublevel('B2')&&campaign.getSublevel('B2').title)||'Medical Intake / Triage'}:{id:'B3',title:'ACCESS GRANTED'};
  var title='';
  try{title=(campaign.getSublevel&&campaign.getSublevel(level)&&campaign.getSublevel(level).title)||(window.FreebuffStats&&FreebuffStats.sublevelTitle?FreebuffStats.sublevelTitle(level):level);}catch(e){title=level;}
  var stats=(level==='B2')?{elapsedMs:534000,hostilesDefeated:8,survivorsAssisted:2,terminalsAccessed:0}:{elapsedMs:522000,hostilesDefeated:0,survivorsAssisted:3,terminalsAccessed:3};
  var report={kind:'preview',synthetic:true,reportId:'fb017-preview-'+level.toLowerCase(),sublevel:level,sublevelTitle:title,status:'COMPLETE',
    stats:stats,commendations:[],next:next,recovered:false,actionLabel:'CONTINUE',
    previewEarned:Array.isArray(earnedIds)?earnedIds.slice():[]};
  F.report.show(report,{onContinue:function(){
    F.report.hide();
    if(pausedByPreview&&w&&w.FreebuffAgentHost&&w.FreebuffAgentHost.pause){try{w.FreebuffAgentHost.pause.resume();}catch(e){}}
  }});
  return {ok:true,synthetic:true,sublevel:level,reportId:report.reportId};
}

function status(){
  var run=tracker.current();
  return {version:VERSION,phase:F.phase(),lastEvaluation:clone(lastEval),
    activeRun:tracker.snapshot(),runDifficulty:run?run.difficulty||null:null,frozen:tracker.isFrozen(),
    view:tracker.status().thresholds,adapters:{B1:!!attached.B1,B2:!!attached.B2},
    lastUnlock:clone(api.lastUnlock||null),stored:clone(entriesFor('B1'))};
}

var api={version:VERSION,fb:'FB-017',registry:Registry,tracker:tracker,
  phase:function(){return F.phase();},status:status,
  dossierEntries:entriesFor,prepareReport:prepareReport,previewDossier:previewDossier,
  restoreFromCheckpoint:restoreFromCheckpoint,freezeRun:freezeRun,adapterReady:adapterReady,
  trackTime:trackTime,tvSample:tvSample,tvStatus:tvStatus,snapshotRun:snapshotRun,
  b1Npc:function(id){return ev('B1',function(){return tracker.recordNpc(id);});},
  b1Room:function(id){return ev('B1',function(){return tracker.recordRoom(id);});},
  b1Terminal:function(id){return ev('B1',function(){return tracker.recordTerminal(id);});},
  b1Document:function(id){return ev('B1',function(){return tracker.recordDocument(id);});},
  b1Damage:function(amount){return ev('B1',function(){return tracker.recordDamage(amount);});},
  b1Mirror:function(){return ev('B1',function(){return tracker.recordMirror();});},
  b2Terminal:function(id){return ev('B2',function(){return tracker.recordTerminal(id);});},
  b2Document:function(id){return ev('B2',function(){return tracker.recordDocument(id);});},
  b2EnemyDamage:function(enemyId,kind){return ev('B2',function(){return tracker.recordEnemyDamage('B2',enemyId,kind);});},
  b2EnemyDefeated:function(enemyId){return ev('B2',function(){return tracker.recordHostileDefeated('B2',enemyId);});},
  b2KitUsed:function(){return ev('B2',function(){return tracker.recordKitUsed('B2');});},
  b2Rescue:function(state){return ev('B2',function(){return tracker.recordRescue('B2',state);});},
  b2Boss:function(state){return ev('B2',function(){return tracker.recordBoss('B2',state);});},
  _scan:scan,_startWatch:startWatch};
window.FreebuffFB017=api;
window.FreebuffFB017Page={version:VERSION,status:status,startWatch:startWatch};
})();
