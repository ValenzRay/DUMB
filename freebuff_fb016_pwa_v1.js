/* FB-016 D.U.M.B. PWA controller v1 (campaign shell side).
 *
 * Runs in the campaign shell page: at /DUMB/pwa/run/... when launched from
 * the installed app (controlled by pwa/sw.js), and at the public browser
 * playtest URL playtest_freebuff_campaign_pwa_v1.html (ordinary browser mode,
 * outside the service-worker scope). It never changes the approved campaign
 * files; it adds:
 *   - manifest link/installability metadata for the current URL shape,
 *   - service-worker registration/status (PWA scope only) and controlled
 *     worker updates at an explicit safe restart,
 *   - offline readiness inspection, update detection at the title screen,
 *   - backup export / import hooks (see freebuff_fb016_backup_v1.js),
 *   - installation guidance and native install prompt handling,
 *   - background pause safety using the approved FB-009 pause controller and
 *     Agent Interface (no duplicate audio contexts, no automatic combat resume),
 *   - developer diagnostics data (?fb016=diag / ?fb016=selftest).
 *
 * API: window.FreebuffFB016 { version, mode, dev, activeRelease, manifest,
 *   readiness, isStandalone, isControlled, isPwaScope, isSafeGate,
 *   getStatus, refreshReadiness, checkForUpdate, stageUpdate,
 *   activationInfo, activateUpdate, startOfflineDownload, cancelDownload,
 *   removeOfflineContent, exportBackup, validateBackupText,
 *   applyValidatedBackup, installApp, dismissInstallHint, applyWorkerUpdate,
 *   diagnostics, busy, on(fn), _lifecycle:{pauseForBackground,resumeFromBackground} }
 */
(function(root){
'use strict';
var R=root.FreebuffFB016Release,U=root.FreebuffFB016Update,B=root.FreebuffFB016Backup;
if(!R||!U||!B){try{console.warn('[FB-016] PWA controller: required modules missing');}catch(e){}return;}
if(root.FreebuffFB016&&root.FreebuffFB016.version>=1)return;
var VERSION=1;
var mode=(function(){
  try{
    var m=/[?&]fb016=([a-z]+)/i.exec(String(location.search||''));
    if(!m)return 'normal';var v=String(m[1]).toLowerCase();
    if(v==='dev'||v==='diagnostics')return 'diag';
    if(v==='test'||v==='selftest')return 'selftest';
    if(v==='diag')return 'diag';
  }catch(e){}
  return 'normal';
})();
var DEV=mode!=='normal';
var listeners=[];
var manifestRef=null,metaRef=R.defaultMeta(),readiness=null,bootConfirmed=false;
var swReg=null,swWaiting=false,pendingReload=false,installPrompt=null,installedEvent=false;
var bgPause={active:false,win:null,at:0};
var updateNotice=null,autoChecked=false;

function emit(ev){listeners.slice().forEach(function(fn){try{fn(ev);}catch(e){}});}
function on(fn){if(typeof fn==='function')listeners.push(fn);return function(){var i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);};}
function pageStatus(){try{return root.FreebuffCampaignPage&&root.FreebuffCampaignPage.status?root.FreebuffCampaignPage.status():null;}catch(e){return null;}}
function activeGame(){try{return root.FreebuffCampaignPage&&root.FreebuffCampaignPage.gameWindow?root.FreebuffCampaignPage.gameWindow():null;}catch(e){return null;}}
function gateVisible(){try{var g=document.getElementById('gate');return !!(g&&!g.hidden);}catch(e){return false;}}
function isSafeGate(){
  var p=pageStatus();
  if(!p)return false;
  if(p.mode!=='gate')return false;
  if(p.starting||p.transitionRunning)return false;
  if(!gateVisible())return false;
  try{if(root.FreebuffFB014&&root.FreebuffFB014.report&&root.FreebuffFB014.report.isVisible&&root.FreebuffFB014.report.isVisible())return false;}catch(e){}
  return true;
}
function activeReleaseId(){return (metaRef&&metaRef.activeRelease)||(manifestRef&&manifestRef.current)||null;}
function activeReleaseObj(){var id=activeReleaseId();return id&&manifestRef&&manifestRef.releases[id]?manifestRef.releases[id]:null;}

// ---- manifest link + iOS metadata for the current URL shape ----------------
function injectHeadLinks(){
  try{
    var head=document.head,pwa=R.pwaRoot();
    if(!head||!pwa)return;
    var inScope=R.isPwaScope();
    var relManifest=inScope?'../manifest.webmanifest':'pwa/manifest.webmanifest';
    if(!head.querySelector('link[rel="manifest"]')){var l=document.createElement('link');l.rel='manifest';l.href=relManifest;head.appendChild(l);}
    var relIcon=inScope?'../icons/apple-touch-icon-180.png':'pwa/icons/apple-touch-icon-180.png';
    if(!head.querySelector('link[rel="apple-touch-icon"]')){var t=document.createElement('link');t.rel='apple-touch-icon';t.sizes='180x180';t.href=relIcon;head.appendChild(t);}
    var metas=[['theme-color','#101713'],['apple-mobile-web-app-capable','yes'],['apple-mobile-web-app-status-bar-style','black-translucent'],['apple-mobile-web-app-title','D.U.M.B.'],['mobile-web-app-capable','yes']];
    metas.forEach(function(m){if(head.querySelector('meta[name="'+m[0]+'"]'))return;var e=document.createElement('meta');e.name=m[0];e.content=m[1];head.appendChild(e);});
  }catch(e){R.recordError('head-links',e);}
}

// ---- manifest (network first, cached shell copy when offline) --------------
async function refreshManifest(){
  var mf=await U.loadManifest();
  if(mf.ok){manifestRef=mf.manifest;return {ok:true,manifest:mf.manifest,source:'network'};}
  try{
    if(root.caches){
      var c=await caches.open(R.CACHE.shell);
      var hit=await c.match(new URL('releases.json',R.pwaRoot()).href);
      if(hit){
        var m=await hit.json();
        var v=U.validateManifest(m);
        if(v.ok){manifestRef=m;return {ok:true,manifest:m,source:'cache'};}
      }
    }
  }catch(e){}
  return {ok:false,reason:mf.reason};
}

// ---- readiness against the release inventory -------------------------------
async function refreshReadiness(opts){
  opts=opts||{};
  metaRef=await R.readMeta();
  if(!manifestRef)await refreshManifest();
  var id=metaRef.activeRelease||(manifestRef&&manifestRef.current)||null;
  var rel=id&&manifestRef&&manifestRef.releases[id]?manifestRef.releases[id]:null;
  if(!rel){readiness={releaseId:id,status:null,readiness:U.readinessFrom(null),at:Date.now(),deep:false,reason:'release-inventory-unavailable'};emit({type:'readiness',readiness:readiness});return {ok:false,reason:'release-inventory-unavailable',releaseId:id};}
  var st=await U.checkRelease(rel,{deep:!!opts.deep});
  var rd=U.readinessFrom(st);
  readiness={releaseId:id,status:st,readiness:rd,at:Date.now(),deep:!!opts.deep};
  R.updateState(function(s){
    var prev=s.lastReadiness;
    if(!prev||prev.releaseId!==id||prev.completeAssets!==st.completeAssets||prev.totalAssets!==st.totalAssets||prev.shellReady!==rd.shellReady||prev.campaignReady!==rd.campaignReady||prev.offlineReady!==rd.offlineReady||prev.deep!==!!opts.deep){
      s.lastReadiness={releaseId:id,completeAssets:st.completeAssets,totalAssets:st.totalAssets,completeBytes:st.completeBytes,totalBytes:st.totalBytes,shellReady:rd.shellReady,campaignReady:rd.campaignReady,offlineReady:rd.offlineReady,missingCount:rd.missingCount,at:Date.now(),deep:!!opts.deep};
    }
    if(st.offlineReady&&st.deep)s.lastOfflineVerifiedAt=Date.now();
  });
  emit({type:'readiness',readiness:readiness});
  return {ok:true,readiness:readiness,status:st};
}

// ---- native install prompt + standalone mode -------------------------------
function onBeforeInstallPrompt(e){
  try{e.preventDefault();installPrompt=e;emit({type:'install',promptAvailable:true});}catch(err){}
}
async function installApp(){
  if(R.isStandalone())return {ok:false,reason:'already-standalone'};
  if(!installPrompt)return {ok:false,reason:'no-prompt'};
  var p=installPrompt;installPrompt=null;
  try{
    p.prompt();
    var choice=await p.userChoice;
    var outcome=choice&&choice.outcome||'unknown';
    R.updateState(function(s){s.installOutcome={outcome:outcome,at:Date.now()};});
    emit({type:'install',promptAvailable:false,outcome:outcome});
    // Installation is only confirmed by the appinstalled event / standalone mode.
    return {ok:outcome==='accepted',outcome:outcome,confirmed:false};
  }catch(e){return {ok:false,reason:String(e&&e.message||e)};}
}
function dismissInstallHint(){
  R.updateState(function(s){s.ui.installHintDismissed=true;s.ui.installHintDismissedAt=Date.now();});
  emit({type:'install',hintDismissed:true});
  return {ok:true};
}

// ---- synchronous-XHR preload bridge for gameplay stage frames --------------
// The B2 save bridge reads one local source file with synchronous XHR. The
// boot page placed the verified preload bundle in sessionStorage; patch each
// stage document's XMLHttpRequest before its preparation scripts run.
function installPreloadInto(w){
  try{if(w&&root.FreebuffFB016Preload&&root.FreebuffFB016Preload.install)root.FreebuffFB016Preload.install(w);}catch(e){}
}
function attachStagePreload(){
  try{
    document.addEventListener('load',function(ev){
      var t=ev.target;
      if(t&&t.tagName==='IFRAME'&&t.id==='stage'){installPreloadInto(t.contentWindow);}
    },true);
  }catch(e){}
  try{var st=document.getElementById('stage');if(st&&st.contentWindow)installPreloadInto(st.contentWindow);}catch(e){}
}

// ---- service worker registration / controlled update -----------------------
async function registerSW(){
  if(!R.isPwaScope()||!('serviceWorker' in navigator))return {ok:false,reason:'out-of-scope-or-unsupported'};
  try{
    swReg=await navigator.serviceWorker.register(R.pwaRoot()+'sw.js',{scope:R.pwaRoot(),updateViaCache:'none'});
    if(swReg.waiting){swWaiting=true;emit({type:'sw',waiting:true});}
    swReg.addEventListener('updatefound',function(){
      var nw=swReg.installing;if(!nw)return;
      nw.addEventListener('statechange',function(){
        if(nw.state==='installed'&&navigator.serviceWorker.controller){swWaiting=true;emit({type:'sw',waiting:true});}
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange',function(){
      emit({type:'sw',controllerchange:true});
      if(pendingReload){pendingReload=false;try{location.reload();}catch(e){}}
    });
    try{await Promise.race([navigator.serviceWorker.ready,new Promise(function(res){setTimeout(res,4000);})]);}catch(e){}
    try{swReg.update();}catch(e){}
    return {ok:true,scope:swReg.scope};
  }catch(e){R.recordError('sw-register',e);return {ok:false,reason:String(e&&e.message||e)};}
}
function applyWorkerUpdate(){
  if(!swReg||!swWaiting||!swReg.waiting)return {ok:false,reason:'no-waiting-worker'};
  if(!isSafeGate())return {ok:false,reason:'not-at-safe-point'};
  pendingReload=true;
  try{swReg.waiting.postMessage({type:'FB016_SKIP_WAITING',safe:true,reason:'confirmed-safe-restart'});}catch(e){pendingReload=false;return {ok:false,reason:String(e&&e.message||e)};}
  return {ok:true,restarting:true};
}
function messageSW(msg,timeoutMs){
  return new Promise(function(resolve){
    try{
      var sw=navigator.serviceWorker&&navigator.serviceWorker.controller;
      if(!sw)return resolve(null);
      var ch=new MessageChannel(),done=false;
      var timer=setTimeout(function(){if(!done){done=true;resolve(null);}},Math.max(200,timeoutMs||1500));
      ch.port1.onmessage=function(ev){if(done)return;done=true;clearTimeout(timer);resolve(ev.data);};
      sw.postMessage(msg,[ch.port2]);
    }catch(e){resolve(null);}
  });
}

// ---- background pause safety (approved FB-009 pause + Agent Interface) -----
function pauseForBackground(){
  var p=pageStatus();
  if(!p||(p.mode!=='b1'&&p.mode!=='b2'))return {paused:false,reason:'not-in-gameplay'};
  var w=activeGame();if(!w)return {paused:false,reason:'no-game-window'};
  var host=null;try{host=w.FreebuffAgentHost;}catch(e){}
  if(!host||!host.pause||typeof host.pause.pause!=='function')return {paused:false,reason:'no-pause-controller'};
  try{
    if(host.isUiOpen&&host.isUiOpen())return {paused:false,reason:'interface-open'};
    if(host.pause.isPaused())return {paused:false,reason:'already-paused'};
    host.pause.pause('fb016-background');
    bgPause={active:true,win:w,at:Date.now()};
    R.updateState(function(s){s.lastLifecycle={event:'background-pause',at:Date.now(),role:p.mode};});
    return {paused:true};
  }catch(e){R.recordError('lifecycle:pause',e);return {paused:false,reason:'error'};}
}
function resumeFromBackground(){
  if(!bgPause.active)return {resumed:false,reason:'no-background-pause'};
  var w=bgPause.win;bgPause={active:false,win:null,at:0};
  try{
    if(!w||w.closed||!w.document)return {resumed:false,reason:'window-gone'};
    var host=w.FreebuffAgentHost;
    if(!host||!host.pause)return {resumed:false,reason:'no-host'};
    if(host.isUiOpen&&host.isUiOpen())return {resumed:false,reason:'interface-open'};
    var iface=w.FreebuffAgentInterface;
    if(iface&&typeof iface.open==='function'){
      var ok=false;
      try{ok=iface.open(null,{message:'PAUSED — background interruption. Tap RESUME to continue.'});}catch(e){ok=false;}
      if(ok){R.updateState(function(s){s.lastLifecycle={event:'foreground-paused-ui',at:Date.now()};});return {resumed:false,pausedUi:true};}
    }
    // Not in a pausable combat state (cutscene / reading / terminal): release the freeze.
    if(host.pause.isPaused())host.pause.resume();
    R.updateState(function(s){s.lastLifecycle={event:'foreground-resumed-noncombat',at:Date.now()};});
    return {resumed:true};
  }catch(e){R.recordError('lifecycle:resume',e);return {resumed:false,reason:'error'};}
}
function onVisibility(){
  try{
    if(document.hidden||document.visibilityState==='hidden'){pauseForBackground();return;}
    resumeFromBackground();
    if(isSafeGate())refreshReadiness({deep:false}).then(function(){emit({type:'readiness',readiness:readiness});},function(){});
  }catch(e){R.recordError('visibility',e);}
}
function onPageHide(){try{pauseForBackground();}catch(e){}}
function onPageShow(ev){try{if(ev&&ev.persisted)resumeFromBackground();}catch(e){}}

// ---- update detection (title screen only; one automatic check per launch) --
function scheduleAutoUpdateCheck(){
  if(autoChecked||!R.isPwaScope())return;
  autoChecked=true;
  setTimeout(function(){
    try{
      if(document.hidden||!isSafeGate()||navigator.onLine===false)return;
      checkForUpdate({auto:true}).catch(function(){});
    }catch(e){}
  },1500);
}
async function checkForUpdate(opts){
  opts=opts||{};
  if(U.activeJob())return {ok:false,reason:'busy'};
  var res=await U.checkForUpdate();
  if(res.ok){
    if(res.manifest)manifestRef=res.manifest;
    if(res.available){updateNotice={id:res.current,staged:!!res.staged,at:Date.now()};}
    else updateNotice=null;
    emit({type:'update',status:res.available?(res.staged?'staged':'available'):'current',res:res,notice:updateNotice});
  }else if(!opts.auto){emit({type:'update',status:'check-failed',reason:res.reason});}
  return res;
}
async function stageUpdate(opts){
  opts=opts||{};
  // Refresh the release inventory first so staging never uses a stale manifest.
  if(!opts.manifest)await refreshManifest();
  var res=await U.stageUpdate({manifest:opts.manifest||manifestRef||undefined,releaseId:opts.releaseId});
  if(res.ok){updateNotice={id:res.releaseId,staged:true,ready:true,at:Date.now()};}
  emit({type:'update',status:res.ok?'staged':'failed',res:res,notice:updateNotice});
  return res;
}
async function activationInfo(){
  var meta=await R.readMeta();metaRef=meta;
  var st=R.loadState();
  var stagedId=(meta.staged&&meta.staged.length)?meta.staged[meta.staged.length-1].id:null;
  var updateStatus=st.update&&st.update.status||null;
  var ready=!!stagedId&&U.canActivateStatus(updateStatus==='staged'?'staged':updateStatus);
  // A staged worker update or staged release both need the safe title screen.
  var safe=isSafeGate();
  var pk=null,hasValidSave=false;
  try{pk=root.FreebuffCampaignPage&&root.FreebuffCampaignPage.campaign?root.FreebuffCampaignPage.campaign.peek():null;hasValidSave=!!(pk&&pk.valid);}catch(e){}
  var checks={safePoint:safe,stagedRelease:ready,stagedId:stagedId,saveInProgress:false,transitionInProgress:!!(pageStatus()&&pageStatus().transitionRunning),checkpointValid:hasValidSave,workerWaiting:!!swWaiting};
  if(stagedId&&manifestRef&&manifestRef.releases[stagedId]){
    var chk=await U.checkRelease(manifestRef.releases[stagedId],{deep:true});
    checks.stagedCacheComplete=chk.offlineReady;
    checks.stagedTotals={assets:chk.totalAssets,bytes:chk.totalBytes};
  }else if(stagedId){checks.stagedCacheComplete=false;}
  return {safe:!!(safe&&ready&&checks.stagedCacheComplete!==false&&!checks.transitionInProgress),checks:checks,stagedId:stagedId,staged:ready,checkpoint:hasValidSave&&pk&&pk.checkpoint?pk.checkpoint:null,workerUpdate:!!swWaiting};
}
async function activateUpdate(opts){
  opts=opts||{};
  if(!isSafeGate())return {ok:false,reason:'not-at-safe-point'};
  var info=await activationInfo();
  if(!info.stagedId||!info.checks.stagedRelease||info.checks.stagedCacheComplete===false)return {ok:false,reason:'no-verified-staged-release'};
  var res=await U.activateUpdate({manifest:manifestRef||undefined,releaseId:info.stagedId});
  if(!res.ok)return res;
  R.updateState(function(s){s.ui.updateActivatedAt=Date.now();});
  emit({type:'update',status:'activating',res:res});
  setTimeout(function(){try{location.replace(R.bootUrl());}catch(e){location.reload();}},250);
  return {ok:true,from:res.from,to:res.to,restarting:true};
}

// ---- offline content + storage actions --------------------------------------
async function startOfflineDownload(opts){return U.startOfflineDownload(Object.assign({manifest:manifestRef||undefined},opts||{}));}
function cancelDownload(){return U.cancelDownload();}
async function removeOfflineContent(){
  var res=await U.removeOfflineContent();
  if(res.ok){await refreshReadiness({deep:false});emit({type:'offline',status:'removed',res:res});}
  return res;
}

// ---- backup export / import ------------------------------------------------
async function exportBackup(opts){
  var built=await B.buildBackup(Object.assign({release:activeReleaseId()},opts||{}));
  if(built.ok){
    R.updateState(function(s){s.lastBackup={at:Date.now(),filename:built.filename,createdAt:built.summary.createdAt,hasSave:built.summary.hasSave,achievements:built.summary.achievements.unlocked};});
    emit({type:'backup',status:'exported',result:{filename:built.filename,summary:built.summary,warnings:built.warnings}});
  }
  return built;
}
async function validateBackupText(text){return B.validateBackupText(text);}
async function applyValidatedBackup(validation){
  if(!isSafeGate())return {ok:false,reason:'not-at-safe-point'};
  var res=await B.applyBackup(validation,{});
  if(res.ok){R.updateState(function(s){s.lastImport={at:Date.now(),createdAt:validation.summary&&validation.summary.createdAt||null,hasSave:!!(validation.summary&&validation.summary.hasSave),achievements:validation.summary&&validation.summary.achievements?validation.summary.achievements.unlocked:0,recoverySaved:!!res.recoverySaved};});emit({type:'backup',status:'imported',result:res});}
  else emit({type:'backup',status:'import-failed',result:res});
  return res;
}

// ---- status + diagnostics ---------------------------------------------------
async function getStatus(){
  metaRef=await R.readMeta();
  var st=R.loadState();
  return {version:VERSION,mode:mode,dev:DEV,isPwaScope:R.isPwaScope(),isRunScope:R.isRunScope(),controlled:R.isControlled(),standalone:R.isStandalone(),ios:R.isIOS(),safari:R.isSafari(),
    activeRelease:metaRef.activeRelease,previousRelease:metaRef.previousRelease,staged:(metaRef.staged||[]).map(function(x){return x.id;}),manifestCurrent:manifestRef?manifestRef.current:null,
    readiness:readiness?{releaseId:readiness.releaseId,deep:readiness.deep,at:readiness.at,reason:readiness.reason||null,readiness:readiness.readiness,status:readiness.status}:null,
    state:st,busy:!!U.activeJob(),job:U.activeJob(),install:{promptAvailable:!!installPrompt,installedEvent:installedEvent,outcome:st.installOutcome||null,hintDismissed:!!(st.ui&&st.ui.installHintDismissed)},
    sw:{supported:('serviceWorker' in navigator),scope:swReg?swReg.scope:null,waiting:swWaiting,controller:!!R.isControlled()},
    notice:updateNotice,errors:(st.errors||[]).slice(-10)};
}
async function diagnosticsSnapshot(){
  var base=await getStatus();
  var out={capturedAt:new Date().toISOString(),app:{id:R.APP_ID,fb:R.FB,controllerVersion:VERSION,mode:mode,dev:DEV},
    display:{standalone:base.standalone,ios:base.ios,safari:base.safari,pwaScope:base.isPwaScope,runScope:base.isRunScope,controlled:base.controlled,href:location.href,displayMode:(function(){try{return ['standalone','minimal-ui','browser','fullscreen','window-controls-overlay'].filter(function(m){return root.matchMedia&&root.matchMedia('(display-mode: '+m+')').matches;})[0]||'browser';}catch(e){return 'unknown';}})()},
    serviceWorker:{supported:base.sw.supported,scope:base.sw.scope,waiting:base.sw.waiting,controller:base.sw.controller,worker:null,registrationState:null},
    releases:{active:base.activeRelease,previous:base.previousRelease,staged:base.staged,manifestCurrent:base.manifestCurrent},
    readiness:base.readiness?{releaseId:base.readiness.releaseId,deep:base.readiness.deep,shellReady:base.readiness.readiness?base.readiness.readiness.shellReady:null,campaignReady:base.readiness.readiness?base.readiness.readiness.campaignReady:null,offlineReady:base.readiness.readiness?base.readiness.readiness.offlineReady:null,missingCount:base.readiness.readiness?base.readiness.readiness.missingCount:null,completeAssets:base.readiness.status?base.readiness.status.completeAssets:null,totalAssets:base.readiness.status?base.readiness.status.totalAssets:null,completeBytes:base.readiness.status?base.readiness.status.completeBytes:null,totalBytes:base.readiness.status?base.readiness.status.totalBytes:null}:null,
    download:base.busy?base.job:null,downloadState:base.state.download,updateState:base.state.update,lastUpdate:base.state.lastUpdate,lastUpdateCheck:base.state.lastUpdateCheckResult,lastActivation:base.state.lastActivation,lastRecovery:base.state.lastRecovery,lastBackup:base.state.lastBackup,lastImport:base.state.lastImport,
    caches:null,storage:null,
    saveInfo:null,audio:null,lifecycle:base.state.lastLifecycle||null,errors:base.errors};
  try{out.caches=await U.cacheInventory();}catch(e){out.caches={error:String(e&&e.message||e)};}
  try{out.storage=await U.storageStatus();}catch(e){out.storage={error:String(e&&e.message||e)};}
  try{
    var sw=await messageSW({type:'FB016_STATUS'},1200);
    out.serviceWorker.worker=sw;
    if(navigator.serviceWorker&&navigator.serviceWorker.controller)out.serviceWorker.registrationState='controlling';
    else if(swReg)out.serviceWorker.registrationState=swReg.active?'active-uncontrolled':(swReg.installing?'installing':(swReg.waiting?'waiting':'registered'));
  }catch(e){}
  try{
    var pk=root.FreebuffCampaignPage&&root.FreebuffCampaignPage.campaign?root.FreebuffCampaignPage.campaign.peek():null;
    out.saveInfo={saveKey:root.FreebuffCampaignPage?root.FreebuffCampaignPage.key:null,saveSchema:root.FreebuffSave?root.FreebuffSave.SCHEMA:null,saveSchemaVersion:root.FreebuffSave?root.FreebuffSave.SCHEMA_VERSION:null,campaignStateSchema:root.FreebuffCampaign?root.FreebuffCampaign.stateSchema:null,campaignStateSchemaVersion:root.FreebuffCampaign?root.FreebuffCampaign.stateSchemaVersion:null,checkpointCount:pk&&pk.checkpointCount||0,savedCheckpoint:pk&&pk.valid&&pk.checkpoint?{sublevel:pk.checkpoint.sublevel,checkpointId:pk.checkpoint.checkpointId,difficulty:pk.checkpoint.difficulty,label:pk.checkpoint.label,savedAt:pk.checkpoint.savedAt}:null,
      settingsKey:root.FreebuffAgentSettings?root.FreebuffAgentSettings.STORAGE_KEY:null,settingsSchema:root.FreebuffAgentSettings?root.FreebuffAgentSettings.SCHEMA:null,settingsSchemaVersion:root.FreebuffAgentSettings?root.FreebuffAgentSettings.SCHEMA_VERSION:null,
      progressKey:root.FreebuffStatsStore?root.FreebuffStatsStore.KEY:null,progressSchema:root.FreebuffStatsStore?root.FreebuffStatsStore.SCHEMA:null,progressSchemaVersion:root.FreebuffStatsStore?root.FreebuffStatsStore.SCHEMA_VERSION:null,achievements:root.FreebuffFB014&&root.FreebuffFB014.achievements&&root.FreebuffFB014.achievements.status?root.FreebuffFB014.achievements.status():null};
  }catch(e){}
  try{
    var w=activeGame();
    if(w){
      var m=w.FreebuffAudioManager&&w.FreebuffAudioManager.getInstance?w.FreebuffAudioManager.getInstance(w):null;
      var diag=m&&typeof m.diagnostics==='function'?m.diagnostics({}):null;
      out.audio={activeWindow:true,manager:!!m,contextState:diag&&diag.context?diag.context.state:null,lifecycle:diag?diag.lifecycle:null,sources:diag?diag.sources:null,voices:diag?diag.voices:null,fb015:w.FreebuffFB015&&w.FreebuffFB015.status?w.FreebuffFB015.status():null,probe:w.FreebuffAudioProbe&&w.FreebuffAudioProbe.status?w.FreebuffAudioProbe.status():null,hostPause:w.FreebuffAgentHost&&w.FreebuffAgentHost.pause&&w.FreebuffAgentHost.pause.status?w.FreebuffAgentHost.pause.status():null};
    }else out.audio={activeWindow:false};
  }catch(e){out.audio={error:String(e&&e.message||e)};}
  return out;
}
async function confirmBootFlow(){
  try{
    metaRef=await R.readMeta();
    if(!metaRef.activeRelease)return;
    await refreshReadiness({deep:false});
    await U.confirmBoot(metaRef.activeRelease,manifestRef||null);
    bootConfirmed=true;
    R.updateState(function(s){if(s.lastBootAttempt)s.lastBootAttempt.confirmed=true;});
  }catch(e){R.recordError('confirm-boot',e);}
}
function attachLifecycle(){
  try{document.addEventListener('visibilitychange',onVisibility);}catch(e){}
  try{root.addEventListener('pagehide',onPageHide);}catch(e){}
  try{root.addEventListener('pageshow',onPageShow);}catch(e){}
  try{root.addEventListener('beforeinstallprompt',onBeforeInstallPrompt);}catch(e){}
  try{root.addEventListener('appinstalled',function(){installedEvent=true;R.updateState(function(s){s.platformInstalled=true;s.platformInstalledAt=Date.now();});emit({type:'install',installedEvent:true});});}catch(e){}
  try{
    if(root.matchMedia){var mq=root.matchMedia('(display-mode: standalone)');if(mq&&mq.addEventListener)mq.addEventListener('change',function(){emit({type:'displaymode',standalone:R.isStandalone()});});}
  }catch(e){}
  try{root.addEventListener('online',function(){emit({type:'online',online:true});});root.addEventListener('offline',function(){emit({type:'online',online:false});});}catch(e){}
  try{root.addEventListener('resize',function(){emit({type:'viewport'});});root.addEventListener('orientationchange',function(){emit({type:'viewport'});});}catch(e){}
}

async function init(){
  injectHeadLinks();
  attachLifecycle();
  attachStagePreload();
  try{await refreshManifest();}catch(e){R.recordError('manifest',e);}
  await refreshReadiness({deep:false});
  if(R.isPwaScope()&&'serviceWorker' in navigator){
    await registerSW();
    await confirmBootFlow();
  }
  scheduleAutoUpdateCheck();
  emit({type:'ready',status:{activeRelease:activeReleaseId(),standalone:R.isStandalone(),controlled:R.isControlled()}});
}

root.FreebuffFB016={
  version:VERSION,mode:mode,dev:DEV,
  get activeRelease(){return activeReleaseId();},
  get manifest(){return manifestRef;},
  get readiness(){return readiness;},
  release:R,update:U,backup:B,
  isStandalone:R.isStandalone,isControlled:R.isControlled,isPwaScope:R.isPwaScope,isSafeGate:isSafeGate,
  getStatus:getStatus,refreshReadiness:refreshReadiness,refreshManifest:refreshManifest,
  checkForUpdate:checkForUpdate,stageUpdate:stageUpdate,activationInfo:activationInfo,activateUpdate:activateUpdate,
  startOfflineDownload:startOfflineDownload,cancelDownload:cancelDownload,removeOfflineContent:removeOfflineContent,
  exportBackup:exportBackup,validateBackupText:validateBackupText,applyValidatedBackup:applyValidatedBackup,
  installApp:installApp,dismissInstallHint:dismissInstallHint,applyWorkerUpdate:applyWorkerUpdate,
  diagnostics:{snapshot:diagnosticsSnapshot,status:function(){return {version:1,enabled:DEV,open:false};}},
  on:on,_init:init,_listen:function(fn){listeners.push(fn);},
  _lifecycle:{pauseForBackground:pauseForBackground,resumeFromBackground:resumeFromBackground,state:function(){return {active:bgPause.active,at:bgPause.at};}},
  _boot:{confirmed:function(){return bootConfirmed;},swWaiting:function(){return swWaiting;}},busy:function(){return !!U.activeJob();}
};
init().catch(function(e){R.recordError('init',e);});
})(typeof window!=='undefined'?window:globalThis);
