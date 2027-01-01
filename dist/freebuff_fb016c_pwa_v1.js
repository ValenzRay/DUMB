/* FB-016C D.U.M.B. PWA controller v2 (campaign shell side).
 *
 * Reliability-focused replacement for freebuff_fb016_pwa_v1.js in the
 * fb016.1.3 release. It exposes the same API as window.FreebuffFB016 (and
 * window.FreebuffFB016C), keeps every approved runtime behaviour (backup
 * hooks, worker updates at the safe title gate, preload bridge, background
 * pause safety, install guidance) and changes the lifecycle so the app stays
 * light and predictable:
 *   - init never scans the cache for readiness in the installed-app scope;
 *     it confirms the boot marker (no manifest fetch, no cache scan), registers
 *     the service worker and schedules one lightweight update check at the
 *     title screen. Cache readiness is measured only when Download Management
 *     asks for it, or when the user requests a deep verification.
 *   - refreshReadiness is single-flight and emits one event per completed
 *     check; no controller event handler triggers another readiness check.
 *   - update checks, staging and activation are single-flight here as well as
 *     in the update manager, so repeated taps cannot start duplicate jobs.
 *   - activationInfo is shallow (presence + recorded hash/size headers +
 *     staged manifest digest) and never re-hashes the release.
 *   - visibility changes pause/resume background safety and write one bounded
 *     journal entry; they never start a readiness scan.
 *   - diagnostics.snapshot() adds the bounded persistent journal and
 *     diagnostics.report() builds a compact copyable text report for device
 *     testing. Developer diagnostics stay behind ?fb016=dev / ?fb016=diag /
 *     ?fb016=selftest.
 *
 * API: window.FreebuffFB016 / window.FreebuffFB016C { version, mode, dev,
 *   activeRelease, manifest, readiness, release, update, backup,
 *   isStandalone, isControlled, isPwaScope, isSafeGate, getStatus,
 *   refreshReadiness, refreshManifest, checkForUpdate, stageUpdate,
 *   activationInfo, activateUpdate, startOfflineDownload, cancelDownload,
 *   removeOfflineContent, exportBackup, validateBackupText,
 *   applyValidatedBackup, installApp, dismissInstallHint, applyWorkerUpdate,
 *   diagnostics:{snapshot,report,status}, on, busy, _lifecycle, _boot }
 */
(function(root){
'use strict';
var R=root.FreebuffFB016Release,U=root.FreebuffFB016Update,B=root.FreebuffFB016Backup;
if(!R||!U||!B){try{console.warn('[FB-016C] PWA controller: required modules missing');}catch(e){}return;}
if(root.FreebuffFB016&&root.FreebuffFB016.version>=2&&root.FreebuffFB016C)return;
var VERSION=2;
var mode=(function(){
  try{
    var m=/[?&]fb016=([a-z]+)/i.exec(String(location.search||''));
    if(!m)return 'normal';var v=String(m[1]).toLowerCase();
    if(v==='dev'||v==='diagnostics'||v==='diag')return 'diag';
    if(v==='test'||v==='selftest')return 'selftest';
  }catch(e){}
  return 'normal';
})();
var DEV=mode!=='normal';
var listeners=[];
var manifestRef=null,metaRef=R.defaultMeta(),readiness=null,bootConfirmed=false;
var swReg=null,swWaiting=false,pendingReload=false,installPrompt=null,installedEvent=false;
var bgPause={active:false,win:null,at:0};
var updateNotice=null,autoChecked=false,autoCheckTimer=0;
var readinessInFlight=null,checkInFlight=null,stageInFlight=null,activateInFlight=null;

function emit(ev){listeners.slice().forEach(function(fn){try{fn(ev);}catch(e){}});}
function on(fn){if(typeof fn==='function')listeners.push(fn);return function(){var i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);};}
function errMsg(e){return String(e&&e.message||e||'error');}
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
  if(mf.ok){manifestRef=mf.manifest;return {ok:true,manifest:mf.manifest,source:mf.source||'network'};}
  return {ok:false,reason:mf.reason};
}

// ---- readiness against the release inventory (single-flight, explicit) -----
function readinessViewFromState(st){
  var lr=st&&st.lastReadiness;
  if(!lr||!lr.shell||!lr.campaign)return null;
  return {
    releaseId:lr.releaseId,deep:!!lr.deep,at:lr.at,reason:null,
    readiness:{shellReady:!!lr.shellReady,campaignReady:!!lr.campaignReady,offlineReady:!!lr.offlineReady,missingCount:Number(lr.missingCount)||0},
    status:{releaseId:lr.releaseId,checkedAt:lr.at,deep:!!lr.deep,
      completeAssets:lr.completeAssets,totalAssets:lr.totalAssets,
      completeBytes:lr.completeBytes,totalBytes:lr.totalBytes,
      missing:[],corrupt:[],missingBytes:Math.max(0,(lr.totalBytes||0)-(lr.completeBytes||0)),
      shell:{complete:!!lr.shell.complete,assets:lr.shell.assets,totalAssets:lr.shell.totalAssets,bytes:lr.shell.bytes,totalBytes:lr.shell.totalBytes,missing:lr.shell.missing},
      campaign:{complete:!!lr.campaign.complete,assets:lr.campaign.assets,totalAssets:lr.campaign.totalAssets,bytes:lr.campaign.bytes,totalBytes:lr.campaign.totalBytes,missing:lr.campaign.missing},
      offlineReady:!!lr.offlineReady}
  };
}
function refreshReadiness(opts){
  opts=opts||{};
  if(readinessInFlight)return readinessInFlight;
  readinessInFlight=(async function(){
    try{
      metaRef=await R.readMeta();
      if(!manifestRef)await refreshManifest();
      var id=metaRef.activeRelease||(manifestRef&&manifestRef.current)||null;
      var rel=id&&manifestRef&&manifestRef.releases[id]?manifestRef.releases[id]:null;
      if(!rel){
        readiness={releaseId:id,status:null,readiness:U.readinessFrom(null),at:Date.now(),deep:false,reason:'release-inventory-unavailable'};
        emit({type:'readiness',readiness:readiness});
        return {ok:false,reason:'release-inventory-unavailable',releaseId:id};
      }
      var st=await U.checkRelease(rel,{deep:!!opts.deep});
      var rd=U.readinessFrom(st);
      readiness={releaseId:id,status:st,readiness:rd,at:Date.now(),deep:!!opts.deep};
      R.updateState(function(s){
        s.lastReadiness={releaseId:id,completeAssets:st.completeAssets,totalAssets:st.totalAssets,completeBytes:st.completeBytes,totalBytes:st.totalBytes,
          shellReady:rd.shellReady,campaignReady:rd.campaignReady,offlineReady:rd.offlineReady,missingCount:rd.missingCount,at:Date.now(),deep:!!opts.deep,
          shell:{complete:st.shell.complete,assets:st.shell.assets,totalAssets:st.shell.totalAssets,bytes:st.shell.bytes,totalBytes:st.shell.totalBytes,missing:st.shell.missing},
          campaign:{complete:st.campaign.complete,assets:st.campaign.assets,totalAssets:st.campaign.totalAssets,bytes:st.campaign.bytes,totalBytes:st.campaign.totalBytes,missing:st.campaign.missing}};
        if(st.offlineReady&&st.deep)s.lastOfflineVerifiedAt=Date.now();
      });
      U.journal.event('readiness-check',{release:id,deep:!!opts.deep,missing:rd.missingCount,offlineReady:rd.offlineReady});
      emit({type:'readiness',readiness:readiness});
      return {ok:true,readiness:readiness,status:st};
    }catch(e){
      R.recordError('readiness',e);
      return {ok:false,reason:errMsg(e)};
    }finally{readinessInFlight=null;}
  })();
  return readinessInFlight;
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
    return {ok:outcome==='accepted',outcome:outcome,confirmed:false};
  }catch(e){return {ok:false,reason:errMsg(e)};}
}
function dismissInstallHint(){
  R.updateState(function(s){s.ui.installHintDismissed=true;s.ui.installHintDismissedAt=Date.now();});
  emit({type:'install',hintDismissed:true});
  return {ok:true};
}

// ---- synchronous-XHR preload bridge for gameplay stage frames --------------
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
  }catch(e){R.recordError('sw-register',e);return {ok:false,reason:errMsg(e)};}
}
function applyWorkerUpdate(){
  if(!swReg||!swWaiting||!swReg.waiting)return {ok:false,reason:'no-waiting-worker'};
  if(!isSafeGate())return {ok:false,reason:'not-at-safe-point'};
  pendingReload=true;
  try{swReg.waiting.postMessage({type:'FB016_SKIP_WAITING',safe:true,reason:'confirmed-safe-restart'});}catch(e){pendingReload=false;return {ok:false,reason:errMsg(e)};}
  U.journal.event('worker-update-applied',{detail:'safe restart requested'},'complete');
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
    var hidden=document.hidden||document.visibilityState==='hidden';
    U.journal.event('visibility',{state:hidden?'hidden':'visible',mode:mode});
    if(hidden){pauseForBackground();return;}
    resumeFromBackground(); // no readiness scan here: visibility changes stay lightweight
  }catch(e){R.recordError('visibility',e);}
}
function onPageHide(){try{pauseForBackground();}catch(e){}}
function onPageShow(ev){try{if(ev&&ev.persisted)resumeFromBackground();}catch(e){}}

// ---- update detection (title screen only; one lightweight check per launch) -
function scheduleAutoUpdateCheck(){
  if(autoChecked||!R.isPwaScope())return;
  autoChecked=true;
  autoCheckTimer=setTimeout(function(){
    autoCheckTimer=0;
    try{
      if(document.hidden||!isSafeGate()||navigator.onLine===false)return;
      checkForUpdate({auto:true}).catch(function(){});
    }catch(e){}
  },1500);
}
function checkForUpdate(opts){
  opts=opts||{};
  if(checkInFlight)return checkInFlight;
  if(U.activeJob())return Promise.resolve({ok:false,reason:'busy'});
  checkInFlight=(async function(){
    try{
      var res=await U.checkForUpdate();
      if(res.ok){
        if(res.manifest)manifestRef=res.manifest;
        if(res.available){updateNotice={id:res.current,staged:!!res.staged,at:Date.now()};}else updateNotice=null;
        emit({type:'update',status:res.available?(res.staged?'staged':'available'):'current',res:res,notice:updateNotice});
      }else if(!opts.auto){emit({type:'update',status:'check-failed',reason:res.reason});}
      return res;
    }catch(e){
      if(!opts.auto)emit({type:'update',status:'check-failed',reason:errMsg(e)});
      return {ok:false,reason:errMsg(e)};
    }finally{checkInFlight=null;}
  })();
  return checkInFlight;
}
function stageUpdate(opts){
  opts=opts||{};
  if(stageInFlight)return stageInFlight;
  if(U.activeJob())return Promise.resolve({ok:false,reason:'busy'});
  stageInFlight=(async function(){
    try{
      // Refresh the release inventory first so staging never uses a stale manifest.
      if(!opts.manifest){var mf=await refreshManifest();if(mf.ok)opts.manifest=mf.manifest;}
      var res=await U.stageUpdate({manifest:opts.manifest||manifestRef||undefined,releaseId:opts.releaseId});
      if(res.ok){updateNotice={id:res.releaseId,staged:true,ready:true,at:Date.now()};}
      emit({type:'update',status:res.ok?'staged':'failed',res:res,notice:updateNotice});
      return res;
    }catch(e){
      emit({type:'update',status:'failed',res:{ok:false,reason:errMsg(e)}});
      return {ok:false,reason:errMsg(e)};
    }finally{stageInFlight=null;}
  })();
  return stageInFlight;
}
async function activationInfo(){
  var meta=await R.readMeta();metaRef=meta;
  var st=R.loadState();
  var recs=meta.staged||[];
  var rec=recs.length?recs[recs.length-1]:null;
  var stagedId=rec?rec.id:null;
  var updateStatus=st.update&&st.update.status||null;
  var ready=!!stagedId&&!!rec.digest&&U.canActivateStatus(updateStatus==='staged'?'staged':updateStatus);
  // A staged worker update or staged release both need the safe title screen.
  var safe=isSafeGate();
  var pk=null,hasValidSave=false;
  try{pk=root.FreebuffCampaignPage&&root.FreebuffCampaignPage.campaign?root.FreebuffCampaignPage.campaign.peek():null;hasValidSave=!!(pk&&pk.valid);}catch(e){}
  var checks={safePoint:safe,stagedRelease:ready,stagedId:stagedId,saveInProgress:false,transitionInProgress:!!(pageStatus()&&pageStatus().transitionRunning),checkpointValid:hasValidSave,workerWaiting:!!swWaiting,stagedCacheComplete:false};
  if(stagedId){
    if(!manifestRef)await refreshManifest();
    var rel=manifestRef&&manifestRef.releases[stagedId];
    if(rel){
      // Shallow only: presence + stored hash/size headers + staged manifest digest.
      var chk=await U.checkRelease(rel,{});
      var digest=await U.releaseDigest(rel);
      checks.stagedCacheComplete=chk.offlineReady&&digest===rec.digest;
      checks.stagedTotals={assets:chk.totalAssets,bytes:chk.totalBytes};
    }else{checks.stagedCacheComplete=false;}
  }
  return {safe:!!(safe&&ready&&checks.stagedCacheComplete&&!checks.transitionInProgress),checks:checks,stagedId:stagedId,staged:ready,checkpoint:hasValidSave&&pk&&pk.checkpoint?pk.checkpoint:null,workerUpdate:!!swWaiting};
}
function activateUpdate(opts){
  opts=opts||{};
  if(activateInFlight)return activateInFlight;
  activateInFlight=(async function(){
    try{
      if(!isSafeGate())return {ok:false,reason:'not-at-safe-point'};
      var info=await activationInfo();
      if(!info.stagedId||!info.checks.stagedRelease||!info.checks.stagedCacheComplete)return {ok:false,reason:'no-verified-staged-release'};
      var res=await U.activateUpdate({manifest:manifestRef||undefined,releaseId:info.stagedId});
      if(!res.ok)return res;
      R.updateState(function(s){s.ui.updateActivatedAt=Date.now();});
      emit({type:'update',status:'activating',res:res});
      setTimeout(function(){try{location.replace(R.bootUrl());}catch(e){location.reload();}},250);
      return {ok:true,from:res.from,to:res.to,restarting:true};
    }catch(e){
      return {ok:false,reason:errMsg(e)};
    }finally{activateInFlight=null;}
  })();
  return activateInFlight;
}

// ---- offline content + storage actions --------------------------------------
async function startOfflineDownload(opts){
  var result=await U.startOfflineDownload(Object.assign({manifest:manifestRef||undefined},opts||{}));
  // Refresh the options screen's cached counts after installation or partial repair.
  if(readinessInFlight)await readinessInFlight;
  await refreshReadiness({deep:false});
  return result;
}
function cancelDownload(){return U.cancelDownload();}
async function removeOfflineContent(){
  var res=await U.removeOfflineContent();
  if(res.ok){readiness=null;await refreshReadiness({deep:false});emit({type:'offline',status:'removed',res:res});}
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
  var rdView=readiness||readinessViewFromState(st);
  return {version:VERSION,mode:mode,dev:DEV,isPwaScope:R.isPwaScope(),isRunScope:R.isRunScope(),controlled:R.isControlled(),standalone:R.isStandalone(),ios:R.isIOS(),safari:R.isSafari(),
    activeRelease:metaRef.activeRelease,previousRelease:metaRef.previousRelease,staged:(metaRef.staged||[]).map(function(x){return x.id;}),manifestCurrent:manifestRef?manifestRef.current:null,
    readiness:rdView?{releaseId:rdView.releaseId,deep:rdView.deep,at:rdView.at,reason:rdView.reason||null,readiness:rdView.readiness,status:rdView.status}:null,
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
    readiness:base.readiness?{releaseId:base.readiness.releaseId,deep:base.readiness.deep,shellReady:base.readiness.readiness?base.readiness.readiness.shellReady:null,campaignReady:base.readiness.readiness?base.readiness.readiness.campaignReady:null,offlineReady:base.readiness.readiness?base.readiness.readiness.offlineReady:null,missingCount:base.readiness.readiness?base.readiness.readiness.missingCount:null,completeAssets:base.readiness.status?base.readiness.status.completeAssets:null,totalAssets:base.readiness.status?base.readiness.status.totalAssets:null,completeBytes:base.readiness.status?base.readiness.status.completeBytes:null,totalBytes:base.readiness.status?base.readiness.status.totalBytes:null,at:base.readiness.at}:null,
    download:base.busy?base.job:null,downloadState:base.state.download,updateState:base.state.update,lastUpdate:base.state.lastUpdate,lastUpdateCheck:base.state.lastUpdateCheckResult,lastActivation:base.state.lastActivation,lastRecovery:base.state.lastRecovery,lastBootAttempt:base.state.lastBootAttempt,lastBackup:base.state.lastBackup,lastImport:base.state.lastImport,
    caches:null,storage:null,journal:U.journal.read(),
    saveInfo:null,audio:null,lifecycle:base.state.lastLifecycle||null,errors:base.errors};
  try{out.caches=await U.cacheInventory();}catch(e){out.caches={error:errMsg(e)};}
  try{out.storage=await U.storageStatus();}catch(e){out.storage={error:errMsg(e)};}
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
  }catch(e){out.audio={error:errMsg(e)};}
  return out;
}
async function diagnosticsReport(){
  var snap=null;try{snap=await diagnosticsSnapshot();}catch(e){}
  var st=snap||{};
  var j=U.journal.read();
  var mm=await R.readMeta();
  var gateV='unknown';try{gateV=root.sessionStorage?String(sessionStorage.getItem('__fb016_gate_v1')||'unknown'):'unknown';}catch(e){}
  var lines=[];
  lines.push('D.U.M.B. PWA DIAGNOSTIC REPORT');
  lines.push('capturedAt: '+new Date().toISOString());
  lines.push('page: '+location.href);
  lines.push('controller: v'+VERSION+' mode='+mode+' dev='+DEV);
  var disp=st.display||{};
  lines.push('display: standalone='+!!disp.standalone+' pwaScope='+!!disp.pwaScope+' runScope='+!!disp.runScope+' controlled='+!!disp.controlled+' online='+(navigator.onLine!==false)+(navigator.standalone===true?' ios-standalone':''));
  var swv=(st.serviceWorker&&st.serviceWorker.worker)||{};
  lines.push('serviceWorker: version='+String(swv.swVersion||'unknown')+' controller='+!!(st.serviceWorker&&st.serviceWorker.controller)+' waiting='+!!(st.serviceWorker&&st.serviceWorker.waiting)+' state='+String(st.serviceWorker&&st.serviceWorker.registrationState||'')+' gate='+gateV);
  lines.push('releases: active='+String(mm.activeRelease||'none')+' previous='+String(mm.previousRelease||'none')+' staged='+(mm.staged||[]).map(function(x){return x.id;}).join(',')+' manifestCurrent='+String(st.releases&&st.releases.manifestCurrent||'unknown'));
  var r=st.readiness;
  lines.push('readiness: '+(r?('release='+r.releaseId+' shell='+r.shellReady+' campaign='+r.campaignReady+' offline='+r.offlineReady+' missing='+r.missingCount+' deep='+r.deep+' assets='+r.completeAssets+'/'+r.totalAssets+' bytes='+r.completeBytes+'/'+r.totalBytes):'not checked this session'));
  lines.push('downloadState: '+JSON.stringify(st.downloadState));
  lines.push('updateState: '+JSON.stringify(st.updateState));
  lines.push('lastUpdate: '+JSON.stringify(st.lastUpdate));
  lines.push('lastActivation: '+JSON.stringify(st.lastActivation));
  lines.push('lastRecovery: '+JSON.stringify(st.lastRecovery));
  lines.push('lastBootAttempt: '+JSON.stringify(st.lastBootAttempt));
  lines.push('lastUpdateCheck: '+JSON.stringify(st.lastUpdateCheck));
  lines.push('lastLifecycle: '+JSON.stringify(st.lifecycle));
  lines.push('lastCompleted: '+JSON.stringify(j.lastCompleted));
  lines.push('lastError: '+JSON.stringify(j.lastError));
  lines.push('storage: '+(st.storage?JSON.stringify(st.storage):'unavailable'));
  lines.push('caches: '+(st.caches?((st.caches.caches||[]).map(function(c){return c.name+':'+c.entries;}).join(', ')||'none'):'unavailable'));
  try{
    var p=st.saveInfo||{};var cp=p.savedCheckpoint;
    lines.push('save: checkpoint='+(cp?(cp.sublevel+'/'+cp.checkpointId+'/'+cp.difficulty):'none')+' achievementsReported='+(p.achievements?'yes':'no'));
  }catch(e){lines.push('save: unavailable');}
  lines.push('errors: '+JSON.stringify((st.errors||[]).slice(-6)));
  lines.push('journal:');
  (j.entries||[]).slice(-40).forEach(function(e){var copy={};Object.keys(e).forEach(function(k){if(k!=='at'&&k!=='type')copy[k]=e[k];});lines.push('  '+new Date(e.at).toISOString()+' '+e.type+' '+JSON.stringify(copy));});
  return lines.join('\n');
}
async function confirmBootFlow(){
  try{
    metaRef=await R.readMeta();
    if(!metaRef.activeRelease)return;
    // No manifest fetch and no cache scan here: just confirm that the release
    // shell initialized so the boot gate clears the pending-boot marker.
    await U.confirmBoot(metaRef.activeRelease,manifestRef||null);
    bootConfirmed=true;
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
  try{U.on(function(ev){emit(ev);});}catch(e){}
  if(R.isPwaScope()){
    if('serviceWorker' in navigator){
      await registerSW();
      await confirmBootFlow();
    }
    scheduleAutoUpdateCheck();
  }else{
    // Browser playtest page: outside the installed app scope. One manifest
    // load and one shallow readiness read at launch; no auto update jobs.
    try{await refreshManifest();}catch(e){R.recordError('manifest',e);}
    await refreshReadiness({deep:false});
  }
  emit({type:'ready',status:{activeRelease:activeReleaseId(),standalone:R.isStandalone(),controlled:R.isControlled()}});
}

var API={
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
  diagnostics:{snapshot:diagnosticsSnapshot,report:diagnosticsReport,status:function(){return {version:VERSION,enabled:DEV,open:false};}},
  on:on,_init:init,_listen:function(fn){listeners.push(fn);},
  _lifecycle:{pauseForBackground:pauseForBackground,resumeFromBackground:resumeFromBackground,state:function(){return {active:bgPause.active,at:bgPause.at};}},
  _boot:{confirmed:function(){return bootConfirmed;},swWaiting:function(){return swWaiting;}},busy:function(){return !!U.activeJob();}
};
root.FreebuffFB016C=API;
root.FreebuffFB016=API;
init().catch(function(e){R.recordError('init',e);});
})(typeof window!=='undefined'?window:globalThis);
