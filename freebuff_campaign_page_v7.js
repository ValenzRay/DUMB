/* FB-014 campaign page extension v7 (D.U.M.B. campaign progression framework).
 *
 * Loaded by playtest_freebuff_campaign_reports_v1.html AFTER the approved
 * chain freebuff_save_engine_v1.js, freebuff_campaign_manager_v1.js,
 * freebuff_campaign_page_v3.js, _v4.js and _v5.js. Nothing in those files is
 * edited. This extension composes the FB-014 modules and adds:
 *
 *   1. B1->B2 completion report: wraps window.FreebuffCampaign.beginTransition
 *      (the entry point the approved B1 agent calls). The real transition is
 *      held; the completed B1 run is captured and committed, the report is
 *      shown, and B1 is paused. CONTINUE calls the original beginTransition
 *      with the saved source state so the approved v3 transition, B2 arrival
 *      and b2-entry checkpoint run unchanged. The destination checkpoint is
 *      still created only by v3 completeTransition after B2 is operational.
 *   2. Interrupted-report recovery: the pending record (sourceState, run
 *      snapshot, report, commendations, status report|continuing) is persisted
 *      in dumb_campaign_fb014_v1. On reload with a valid pending record the
 *      report is shown again (recovered banner) and CONTINUE resumes the same
 *      transition. Recovery is deterministic and idempotent (see docs).
 *   3. Child window injection: freebuff_achievement_notify_v1.js,
 *      freebuff_agent_interface_achievements_v1.js and the B1/B2 adapter are
 *      loaded into the active gameplay window once its approved campaign
 *      scripts are ready (same poll pattern as page v4/v5).
 *   4. Checkpoint-scoped stats: the approved save.saveCheckpoint is wrapped to
 *      attach state.fb014Stats = statsForCapture(sublevel) when a state does
 *      not already carry it (all checkpoint paths, including B2 auto-saves).
 *   5. New Game resets campaign statistics + pending record but never
 *      achievements; B1 Restart Checkpoint is counted and restores
 *      checkpoint-scoped statistics through the approved save state.
 *
 * Public: window.FreebuffFB014 (engine, achievements, store, renderer, dev
 * snapshot/reset, previewReport synthetic-only). window.FreebuffCampaignPage
 * keeps its v3 API (version marked 7).
 */
(function(){
'use strict';
if(window.FreebuffCampaignPageV7&&window.FreebuffCampaignPageV7.version>=7)return;
var page=window.FreebuffCampaignPage;
if(!page||!page.campaign||!page.save)throw Error('FB-014: campaign page v3 is not loaded');
var campaign=page.campaign,save=page.save;
if(!window.FreebuffStatsStore||!window.FreebuffStats||!window.FreebuffAchievements||!window.FreebuffAchievementRegistry||!window.FreebuffReportRenderer){
  throw Error('FB-014: required modules are not loaded');
}
var KEY='dumb_campaign_fb014_v1';
var store=FreebuffStatsStore.create({key:KEY});
var stats=FreebuffStats.createEngine({store:store});
var ach=FreebuffAchievements.create({store:store});
ach.registerMany(FreebuffAchievementRegistry.definitions);
var renderer=FreebuffReportRenderer.create({mount:document.getElementById('fb014Report')});

var phase='idle';          // idle | report | continuing
var pending=null;          // active pending record (report/continuing)
var continuingBusy=false;
var levelWindows={B1:null,B2:null};
var attachedWindows=[];

function log(w,e){try{console.warn('[FB-014] '+w+': '+String(e&&e.message||e));}catch(_){}}
function clone(v){try{return JSON.parse(JSON.stringify(v));}catch(e){return null;}}
function gameWin(){try{return page.gameWindow?page.gameWindow():null;}catch(e){return null;}}
function stageEl(){return document.getElementById('stage');}
function gateEl(){return document.getElementById('gate');}
function difficultyOf(level,win){
  try{
    if(level==='B1'){var s1=win&&win.FreebuffB1Save&&win.FreebuffB1Save.status?win.FreebuffB1Save.status():null;if(s1&&(s1.difficulty==='rookie'||s1.difficulty==='veteran'))return s1.difficulty;}
    else{var s2=win&&win.FreebuffB2Save&&win.FreebuffB2Save.status?win.FreebuffB2Save.status():null;if(s2&&(s2.difficulty==='rookie'||s2.difficulty==='veteran'))return s2.difficulty;}
  }catch(e){}
  try{var pk=campaign.peek();if(pk&&pk.valid&&pk.checkpoint&&(pk.checkpoint.difficulty==='rookie'||pk.checkpoint.difficulty==='veteran'))return pk.checkpoint.difficulty;}catch(e){}
  return 'rookie';
}
function viewWin(level){
  var w=level?levelWindows[level]:null;
  if(w){try{if(w.document&&w.document.defaultView===w)return w;}catch(e){}}
  return gameWin();
}

// ---- events + achievements -------------------------------------------------
function recordEvent(type,payload){
  payload=payload&&typeof payload==='object'?payload:{};
  var run=stats.current();
  var event=Object.assign({},payload,{type:type});
  if(!event.sublevel&&run)event.sublevel=run.sublevel;
  if(!event.difficulty&&run)event.difficulty=run.difficulty;
  var res=stats.recordEvent(type,payload);
  var unlocked=ach.processEvent(event,{sublevel:event.sublevel,difficulty:event.difficulty,runId:run?run.runId:null,runId2:null});
  if(unlocked.length){
    refreshAchievementsUi();
    deliverNotifications();
  }
  return {ok:!!(res&&res.ok),stats:res,unlocked:unlocked};
}
function addTime(ms,level){
  if(phase!=='idle')return {ok:false,changed:false,reason:'transition-'+phase};
  return stats.addTime(ms,level);
}
function restoreRun(level,snapshot,difficulty){
  if(level==='B2'&&(phase==='continuing'||(pending&&pending.status==='continuing')))return {ok:true,skipped:true,reason:'destination-arrival'};
  var r=stats.restoreRun(level,snapshot,difficulty);
  refreshAchievementsUi();
  return r;
}
function statsForCapture(level,difficulty){return stats.statsForCapture(level,difficulty);}
function recordCheckpointRestart(level){
  var c=stats.recordCheckpointRestart();
  refreshAchievementsUi();
  return c;
}
function deliverNotifications(){
  var doc=store.get();
  var list=doc.notifications&&Array.isArray(doc.notifications.pending)?doc.notifications.pending.slice():[];
  if(!list.length)return 0;
  var run=stats.current();
  var w=viewWin(run?run.sublevel:null);
  var N=w&&w.FreebuffFB014Notify;
  if(!N){
    for(var i=0;i<attachedWindows.length&&!N;i++){
      var ww=attachedWindows[i].win;
      try{if(ww&&!ww.closed&&ww.FreebuffFB014Notify)N=ww.FreebuffFB014Notify;}catch(e){}
    }
  }
  if(!N||typeof N.push!=='function')return 0;
  try{return N.push(list);}catch(e){return 0;}
}
function notificationShown(id,achievementId){
  var doc=store.get();
  var list=doc.notifications&&Array.isArray(doc.notifications.pending)?doc.notifications.pending:[];
  if(!list.length)return;
  store.update(function(d){
    d.notifications.pending=(d.notifications&&Array.isArray(d.notifications.pending)?d.notifications.pending:[]).filter(function(n){
      return !(n.id===id||(achievementId&&n.achievementId===achievementId));
    });
  });
}
function clearNotificationsInWindows(){
  attachedWindows.forEach(function(a){try{if(a.win&&a.win.FreebuffFB014Notify)a.win.FreebuffFB014Notify.clear();}catch(e){}});
}
function refreshAchievementsUi(){
  var run=stats.current();
  var w=viewWin(run?run.sublevel:null)||gameWin();
  if(w&&w.FreebuffFB014Achievements){try{w.FreebuffFB014Achievements.refresh();}catch(e){}}
}
function getAchievementView(){
  var run=stats.current();
  return ach.view({sublevel:run?run.sublevel:null,difficulty:run?run.difficulty:null,runId:run?run.runId:null,run:run,stats:stats,store:store});
}

// ---- report builder --------------------------------------------------------
function newReportId(){return 'rpt-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6);}
function buildReport(o){
  o=o||{};
  var sub=o.sublevel||'B1';
  var next=null;
  if(o.next!==undefined){next=o.next;}
  else{
    var nextId=FreebuffStats.nextSublevel(sub);
    if(nextId){
      var def=campaign.getSublevel?campaign.getSublevel(nextId):null;
      next={id:nextId,title:(def&&def.title)||FreebuffStats.sublevelTitle(nextId)};
    }
  }
  var st=o.stats||{};
  return {kind:o.synthetic?'preview':'completion',synthetic:!!o.synthetic,reportId:o.reportId||newReportId(),
    sublevel:sub,sublevelTitle:o.sublevelTitle||FreebuffStats.sublevelTitle(sub),status:'COMPLETE',
    stats:{elapsedMs:Math.max(0,Number(st.elapsedMs)||0),
      hostilesDefeated:Math.max(0,Math.floor(Number(st.hostilesDefeated)||0)),
      survivorsAssisted:Math.max(0,Math.floor(Number(st.survivorsAssisted)||0)),
      terminalsAccessed:Math.max(0,Math.floor(Number(st.terminalsAccessed)||0))},
    commendations:Array.isArray(o.commendations)?o.commendations.slice():[],next:next,recovered:false,actionLabel:'CONTINUE'};
}

// ---- report show + CONTINUE ------------------------------------------------
function showReport(report,opts){
  opts=opts||{};
  return renderer.show(report,{recovered:!!opts.recovered,onContinue:opts.onContinue||onReportContinue});
}
function hideGateForReport(){var g=gateEl();if(g)g.hidden=true;}

var origBeginTransition=window.FreebuffCampaign.beginTransition;

function interceptDeparture(sourceState){
  if(phase!=='idle')return {ok:false,reason:'fb014-'+phase};
  var win=levelWindows.B1||gameWin();
  if(!win)return {ok:false,reason:'b1-window-unavailable'};
  // 1. Capture the final B1 run snapshot (authoritative accumulated stats).
  var run=stats.current();
  var snapshot=null;
  if(run&&run.sublevel==='B1'&&!stats.isCommitted()){
    snapshot=stats.commit();
  }else if(sourceState&&sourceState.fb014Stats){
    stats.restoreRun('B1',sourceState.fb014Stats,(sourceState&&sourceState.difficulty)||difficultyOf('B1',win));
    snapshot=stats.commit();
  }else{
    stats.beginRun('B1',(sourceState&&sourceState.difficulty)||difficultyOf('B1',win),null);
    snapshot=stats.commit();
  }
  if(!snapshot)return {ok:false,reason:'no-run-snapshot'};

  // 2. Completion event -> provisional achievements (The Descent: report-only).
  var unlocked=ach.processEvent({type:'sublevel.completed',sublevel:'B1',to:'B2',difficulty:snapshot.difficulty,runId:snapshot.runId},
    {sublevel:'B1',difficulty:snapshot.difficulty,runId:snapshot.runId});

  // 3. Commendations shown in the report: deferred notifications + report-only
  //    achievements. Already-shown toasts are never repeated.
  var doc=store.get();
  var pendingNotes=doc.notifications&&Array.isArray(doc.notifications.pending)?doc.notifications.pending.slice():[];
  var comm=[],seen={};
  function addComm(id,title){if(!id||seen[id])return;seen[id]=true;comm.push({id:id,title:String(title||'').toUpperCase()});}
  pendingNotes.forEach(function(n){addComm(n.achievementId,n.title);});
  unlocked.forEach(function(u){if(u.notify===false)addComm(u.id,u.title);});
  store.update(function(d){d.notifications={pending:[]};});
  try{if(win.FreebuffFB014Notify)win.FreebuffFB014Notify.clear();}catch(e){}

  // 4. Report + completion ledger (replaces any previous entry for B1).
  var report=buildReport({sublevel:'B1',stats:snapshot,commendations:comm,sublevelTitle:FreebuffStats.sublevelTitle('B1')});
  stats.recordCompletion('B1',snapshot,report,comm.map(function(c){return c.id;}));

  // 5. Persist the pending record before showing the report.
  pending={id:'fb014-'+report.reportId,from:'B1',to:'B2',status:'report',createdAt:Date.now(),updatedAt:Date.now(),
    sourceState:clone(sourceState),run:snapshot,report:report,commendationIds:comm.map(function(c){return c.id;})};
  store.update(function(d){d.pending=pending;});
  phase='report';continuingBusy=false;

  // 6. Pause B1 (frames, input, audio already suspended by the B1 agent).
  try{
    if(win.FreebuffAgentHost&&win.FreebuffAgentHost.pause&&typeof win.FreebuffAgentHost.pause.pause==='function'){
      win.FreebuffAgentHost.pause.pause('fb014-report');
    }
  }catch(e){log('pause',e);}
  showReport(report,{recovered:false});
  refreshAchievementsUi();
  return {ok:true,transition:{status:'awaiting-input',from:'B1',to:'B2',fb014:'report'}};
}

function onReportContinue(){
  if(phase!=='report'||!pending||continuingBusy)return false;
  continuingBusy=true;
  pending.status='continuing';pending.updatedAt=Date.now();
  store.update(function(d){d.pending=pending;});
  phase='continuing';
  try{
    if(campaign.activeSublevel()!==pending.from){
      var set=campaign.setActiveSublevel(pending.from);
      if(set&&set.ok===false)throw Error('source sublevel unavailable ('+set.reason+')');
    }
    var res=origBeginTransition.call(window.FreebuffCampaign,pending.to,pending.sourceState);
    if(!res||!res.ok)throw Error('campaign refused transition ('+((res&&res.reason)||'unknown')+')');
    renderer.hide(); // fade out; v3 runTransition raises #fade synchronously
    return true;
  }catch(e){
    log('continue',e);
    phase='report';continuingBusy=false;
    pending.status='report';pending.updatedAt=Date.now();
    store.update(function(d){d.pending=pending;});
    showReport(Object.assign({},pending.report,{recovered:false}),{recovered:false});
    var note=document.querySelector('#fb014Report .fb014-recovered');
    if(note){note.hidden=false;note.textContent='TRANSITION COULD NOT START \u2014 '+String(e&&e.message||e).toUpperCase()+'. SELECT CONTINUE TO TRY AGAIN.';}
    return false;
  }
}

function abandonPending(reason){
  try{store.update(function(d){d.pending=null;});}catch(e){}
  pending=null;phase='idle';continuingBusy=false;
}

function completePending(){
  if(phase!=='continuing'||!pending)return;
  abandonPending('transition-complete');
  var destWin=levelWindows.B2||gameWin();
  var restored=null,diff=difficultyOf('B2',destWin);
  try{
    var ld=save.load();
    if(ld.ok&&ld.state&&ld.state.sublevel==='B2'){restored=ld.state.fb014Stats||null;diff=ld.state.difficulty||diff;}
  }catch(e){}
  stats.beginRun('B2',diff,restored);
  deliverNotifications();
  refreshAchievementsUi();
}

// ---- boot recovery (refresh/close/background during the report) ------------
function bootRecover(){
  var p=store.get().pending;
  if(!p)return false;
  var pk=null;try{pk=campaign.peek();}catch(e){}
  var newest=null;try{var ld=save.load();if(ld.ok)newest=ld.state;}catch(e){}
  // Destination checkpoint already committed -> the transition finished.
  if(newest&&newest.sublevel===p.to&&pk&&pk.valid&&pk.checkpoint&&pk.checkpoint.sublevel===p.to){
    abandonPending('destination-checkpoint-exists');return false;
  }
  // The source checkpoint must still be the newest valid checkpoint.
  if(!newest||newest.sublevel!==p.from||!(pk&&pk.valid)){
    abandonPending('source-checkpoint-unavailable');return false;
  }
  var bad=typeof FreebuffSave.validateState==='function'?FreebuffSave.validateState(p.sourceState):null;
  if(bad||!p.report||typeof p.report!=='object'||!p.run){
    abandonPending('pending-invalid');return false;
  }
  // Restore committed run view for inspection (not re-recorded, not re-unlocked).
  stats.restoreRun(p.from,p.run,p.run.difficulty);
  stats.commit();
  pending=p;phase='report';continuingBusy=false;
  pending.status='report';pending.updatedAt=Date.now();
  store.update(function(d){d.pending=pending;});
  hideGateForReport();
  showReport(p.report,{recovered:true});
  refreshAchievementsUi();
  return true;
}

// ---- window lifecycle ------------------------------------------------------
function onWindowReady(level,win){
  try{
    if(!win)return;
    levelWindows[level]=win;
    var known=false;
    attachedWindows.forEach(function(a){if(a.win===win)known=true;});
    if(!known)attachedWindows.push({level:level,win:win});
    // Normal gate path after an abandoned/failed pending record: clear stale pending.
    if(store.get().pending&&phase==='idle')abandonPending('stale-pending-'+level);
    if(level==='B1'){
      if(phase==='idle'){
        var restored=null,diff=null;
        try{
          var ld=save.load();
          if(ld.ok&&ld.state&&ld.state.sublevel==='B1'&&ld.state.checkpointId!=='b1-departure'){
            restored=ld.state.fb014Stats||null;diff=ld.state.difficulty||null;
          }
        }catch(e){}
        stats.beginRun('B1',diff||difficultyOf('B1',win),restored);
      }
    }else if(level==='B2'){
      var t=null;try{t=campaign.transition();}catch(e){}
      var inProgress=!!(t&&(t.status==='closing'||t.status==='loading'||t.status==='active'||t.status==='awaiting-input'));
      if(phase==='continuing'||inProgress){
        // Destination run starts on the campaign transition 'complete' event.
      }else if(phase==='idle'){
        var cur=stats.current();
        if(!(cur&&cur.sublevel==='B2'&&!stats.isCommitted())){
          var st=null,difficulty=difficultyOf('B2',win);
          try{
            var ld2=save.load();
            if(ld2.ok&&ld2.state&&ld2.state.sublevel==='B2'){st=ld2.state.fb014Stats||null;difficulty=ld2.state.difficulty||difficulty;}
          }catch(e){}
          stats.beginRun('B2',difficulty,st);
        }
      }
    }
    deliverNotifications();
    refreshAchievementsUi();
  }catch(e){log('onWindowReady',e);}
}

var CHILD={notify:'freebuff_achievement_notify_v1.js',achievements:'freebuff_agent_interface_achievements_v1.js',B1:'freebuff_b1_reports_v1.js',B2:'freebuff_b2_reports_v1.js'};
var watchTimer=0,watchUntil=0,pendingInject=0,attachedInStage=false;

function loadInto(w,src){
  return new Promise(function(ok,no){
    try{
      var d=w.document;
      if(!d){no(Error('no-document'));return;}
      var s=d.createElement('script');
      s.src=new URL(src,location.href).href;
      s.async=false;
      s.onload=function(){ok();};
      s.onerror=function(){no(Error('load-failed '+src));};
      (d.head||d.body||d.documentElement).appendChild(s);
    }catch(e){no(e);}
  });
}
function probeReady(w){
  try{
    if(!w||w===window)return null;
    var d=w.document;
    if(!d||d.readyState!=='complete')return null;
    if(w.FreebuffB2Save&&w.FreebuffB2Objectives&&w.FreebuffB2Objectives.version>=4&&w.FreebuffAgentInterface&&w.FreebuffCampaignB2Entry&&w.FreebuffAgentHost)return 'B2';
    if(w.FreebuffB1Save&&w.FreebuffB1Save.adapterVersion>=2&&w.FreebuffB1Objectives&&w.FreebuffB1Objectives.version>=3&&w.FreebuffAgentInterface&&w.FreebuffAgentHost)return 'B1';
  }catch(e){}
  return null;
}
function injectWindow(level,w){
  if(isAttached(w))return;
  try{w.__fb014Attached='pending';}catch(e){return;}
  pendingInject++;
  var chain=loadInto(w,CHILD.notify)
    .then(function(){return loadInto(w,CHILD.achievements);})
    .then(function(){return loadInto(w,level==='B1'?CHILD.B1:CHILD.B2);})
    .then(function(){
      try{w.__fb014Attached=true;}catch(e){}
      attachedInStage=true;
    })
    .catch(function(e){
      log('inject-'+level,e);
      try{w.__fb014Attached=false;}catch(_){}
    })
    .then(function(){pendingInject=Math.max(0,pendingInject-1);});
  return chain;
}
function isAttached(w){
  try{var v=w.__fb014Attached;return v===true||v==='pending';}catch(e){return true;}
}
function stageBlank(){
  try{var s=stageEl();if(!s)return true;var src=s.getAttribute('src')||'';return !src||src==='about:blank';}catch(e){return true;}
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
      if(isAttached(w))return;
      var level=probeReady(w);
      if(level==='B1'||level==='B2')injectWindow(level,w);
    });
  }catch(e){}
}
function scanTick(){
  if(Date.now()>watchUntil){stopWatch();return;}
  if(stageBlank()){stopWatch();return;}
  scan();
  if(attachedInStage&&pendingInject===0)stopWatch();
}
function startWatch(){
  attachedInStage=false;
  watchUntil=Date.now()+360000;
  if(!watchTimer)watchTimer=setInterval(scanTick,100);
  scan();
}
function stopWatch(){if(watchTimer){clearInterval(watchTimer);watchTimer=0;}}
try{
  var st=stageEl();
  if(st)st.addEventListener('load',function(){startWatch();},true);
}catch(e){}

// ---- approved save checkpoint hook (checkpoint-scoped stats) ---------------
var origSaveCheckpoint=save.saveCheckpoint;
save.saveCheckpoint=function(sublevel,id,state,opts){
  try{
    if(state&&typeof state==='object'&&state.fb014Stats===undefined){
      state.fb014Stats=stats.statsForCapture(sublevel||state.sublevel,(state&&state.difficulty)||undefined);
    }
  }catch(e){log('saveCheckpoint-stats',e);}
  return origSaveCheckpoint.apply(save,arguments);
};

// ---- approved page hooks ---------------------------------------------------
var origRestartB1=page.restartCheckpoint;
page.restartCheckpoint=function(){
  var r=origRestartB1.apply(page,arguments);
  if(r&&r.ok){
    try{recordCheckpointRestart('B1');}catch(e){log('restartB1',e);}
  }
  return r;
};

var recoverBtnEl=document.getElementById('recoverCheckpoint');
if(recoverBtnEl){
  recoverBtnEl.addEventListener('click',function(){
    try{
      if(phase==='report'||phase==='continuing'){
        abandonPending('saved-checkpoint');
        renderer.hide(true);
      }
    }catch(e){}
  },true);
}

// ---- campaign events -------------------------------------------------------
campaign.on(function(ev){
  try{
    if(!ev)return;
    if(ev.type==='new-game'){
      // Campaign statistics reset; permanently unlocked achievements stay.
      stats.resetCampaign();
      stats.clear();
      pending=null;phase='idle';continuingBusy=false;
      if(renderer.isVisible()&&!renderer.isSynthetic())renderer.hide(true);
      clearNotificationsInWindows();
      refreshAchievementsUi();
    }else if(ev.type==='transition'&&ev.transition){
      var t=ev.transition;
      if(t.status==='complete'&&t.to==='B2'&&phase==='continuing')completePending();
    }
  }catch(e){log('campaign-event',e);}
});

// ---- wrapped beginTransition (the entry point the B1 agent calls) ---------
window.FreebuffCampaign.beginTransition=function(to,sourceState){
  try{
    if(to==='B2'&&sourceState&&sourceState.sublevel==='B1'){
      if(phase==='report'||phase==='continuing')return {ok:false,reason:'fb014-transition-pending'};
      var ts=campaign.transition();
      if(phase==='idle'&&ts&&ts.status==='idle'&&campaign.activeSublevel()==='B1'){
        return interceptDeparture(sourceState);
      }
    }
  }catch(e){log('beginTransition-hook',e);}
  return origBeginTransition.apply(this,arguments);
};

// ---- developer-only hooks (no UI here; UI is freebuff_fb014_devtools_v1.js) -
function previewReport(){
  if(phase!=='idle')return {ok:false,reason:'transition-'+phase};
  if(renderer.isVisible())return {ok:false,reason:'report-visible'};
  var w=gameWin();
  var pausedByPreview=false;
  try{
    if(w&&w.FreebuffAgentHost&&w.FreebuffAgentHost.pause&&w.FreebuffAgentHost.canPause&&w.FreebuffAgentHost.canPause()){
      w.FreebuffAgentHost.pause.pause('fb014-preview');
      pausedByPreview=true;
      if(phase==='idle'&&w.FreebuffAgentHost.isUiOpen)pausedByPreview=false;
    }
  }catch(e){pausedByPreview=false;}
  var sample=buildReport({synthetic:true,reportId:'synthetic-preview',sublevel:'B1',
    stats:{elapsedMs:522000,hostilesDefeated:3,survivorsAssisted:2,terminalsAccessed:4},
    commendations:[{id:'preview-sample',title:'SAMPLE COMMENDATION'}],
    next:{id:'B2',title:(campaign.getSublevel&&campaign.getSublevel('B2')&&campaign.getSublevel('B2').title)||FreebuffStats.sublevelTitle('B2')}});
  showReport(sample,{onContinue:function(){
    renderer.hide();
    if(pausedByPreview&&w&&w.FreebuffAgentHost&&w.FreebuffAgentHost.pause){
      try{w.FreebuffAgentHost.pause.resume();}catch(e){}
    }
  }});
  return {ok:true,synthetic:true,reportId:sample.reportId};
}
function devReset(){
  stats.clear();
  pending=null;phase='idle';continuingBusy=false;
  store.resetAll();
  clearNotificationsInWindows();
  if(renderer.isVisible())renderer.hide(true);
  refreshAchievementsUi();
  return {ok:true,key:store.key};
}
function devSnapshot(){
  var doc=store.get();
  return {version:7,fb:'FB-014',provisional:true,phase:phase,
    pending:pending?{id:pending.id,from:pending.from,to:pending.to,status:pending.status,reportId:pending.report&&pending.report.reportId,createdAt:pending.createdAt,updatedAt:pending.updatedAt,commendationIds:(pending.commendationIds||[]).slice()}:null,
    activeRun:stats.current(),committed:stats.isCommitted(),aggregate:stats.aggregate(),
    registry:ach.list().map(function(d){return {id:d.id,title:d.title,description:d.description,hidden:d.hidden,notify:d.notify,sublevels:d.sublevels,difficulties:d.difficulties,hasProgress:!!d.progress};}),
    achievementStatus:ach.status(),unlocked:ach.unlockedMap(),
    pendingNotifications:(doc.notifications&&Array.isArray(doc.notifications.pending)?doc.notifications.pending:[]).map(function(n){return {id:n.id,achievementId:n.achievementId,title:n.title,at:n.at};}),
    report:{renderer:renderer.state(),synthetic:renderer.isSynthetic()},
    transition:(function(){try{return {running:page.status().transitionRunning,mode:page.status().mode,activeSublevel:campaign.activeSublevel(),campaign:campaign.transition()};}catch(e){return null;}})(),
    schema:{store:store.status(),runSchema:FreebuffStats.RUN_SCHEMA,runSchemaVersion:FreebuffStats.RUN_SCHEMA_VERSION,
      keys:{campaignSave:save.key||'dumb_campaign_save_v1',progress:store.key,corruptBackup:store.key+'_corrupt'},
      document:store.exportDoc()},
    windows:attachedWindows.map(function(a){return {level:a.level};}),
    persistenceDoc:store.raw()};
}

window.FreebuffFB014={version:7,fb:'FB-014',key:KEY,storeKey:KEY,
  phase:function(){return phase;},
  pending:function(){return pending?clone(pending):null;},
  addTime:addTime,recordEvent:recordEvent,notificationShown:notificationShown,
  statsForCapture:statsForCapture,restoreRun:restoreRun,recordCheckpointRestart:recordCheckpointRestart,
  onWindowReady:onWindowReady,
  getAchievementView:getAchievementView,
  report:renderer,engine:stats,achievements:ach,store:store,
  previewReport:previewReport,devReset:devReset,devSnapshot:devSnapshot,
  abandonPending:function(){abandonPending('manual');renderer.hide(true);if(gateEl())gateEl().hidden=false;},
  _bootRecover:bootRecover,_interceptDeparture:interceptDeparture};

window.FreebuffCampaignPage.version=7;
window.FreebuffCampaignPageV7={version:7,
  status:function(){return {version:7,phase:phase,page:page.status(),fb014:window.FreebuffFB014.devSnapshot()};},
  startWatch:startWatch,scan:scan,devReset:devReset};

// Boot: recover an interrupted report/transition before anything else.
try{bootRecover();}catch(e){log('bootRecover',e);}
startWatch();
})();
