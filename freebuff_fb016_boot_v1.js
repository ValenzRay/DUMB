/* FB-016 D.U.M.B. standalone PWA boot page controller v1.
 *
 * Runs on /DUMB/pwa/ (the stable manifest start URL) before any gameplay.
 * It registers the dedicated service worker (scope /DUMB/pwa/ only), makes
 * sure the application shell for the active release is downloaded and
 * hash-verified in the release's own cache, then opens the campaign shell
 * through the virtual in-scope path /DUMB/pwa/run/<entry>. Campaign content
 * (levels, models, audio, video) is NOT downloaded here; the app management
 * panel prepares it explicitly.
 *
 * Update activation: when the campaign shell confirms a new staged release
 * it writes the meta record and returns to this page. If that release fails
 * to confirm its boot, the next boot restores the previous verified release
 * automatically and records the recovery result.
 */
(function(){
'use strict';
var R=window.FreebuffFB016Release;
var doc=document;
var els={};
function $(id){return doc.getElementById(id);}
function setStatus(text,detail){if(els.status)els.status.textContent=text||'';if(els.detail)els.detail.textContent=detail||'';}
function setProgress(done,total){if(!els.bar)return;var p=total>0?Math.max(0,Math.min(100,Math.round(done/total*100))):0;els.bar.style.width=p+'%';els.bar.parentNode.setAttribute('aria-valuenow',String(p));}
function clearActions(){if(els.actions)els.actions.innerHTML='';}
function addAction(label,fn){if(!els.actions)return;var b=doc.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);els.actions.appendChild(b);return b;}
function showError(title,text,actions){
  setProgress(0,0);
  if(els.title)els.title.textContent=title||'STARTUP BLOCKED';
  setStatus(text||'','');
  clearActions();
  (actions||[]).forEach(function(a){addAction(a.label,a.fn);});
  if(els.actions)els.actions.hidden=false;
  if(els.spinner)els.spinner.hidden=true;
}

if(!R){doc.body.innerHTML='<main><div><h1>D.U.M.B. // STARTUP ERROR</h1><p>The application helper did not load. Connect to the internet and reload.</p></div></main>';return;}

function validateManifest(m){
  if(!R.isObj(m))return {ok:false,reason:'manifest-not-object'};
  if(m.schema!==R.SCHEMA_RELEASES||m.schemaVersion!==1)return {ok:false,reason:'manifest-schema'};
  if(m.appId!==R.APP_ID)return {ok:false,reason:'manifest-app-id'};
  if(typeof m.current!=='string'||!m.current)return {ok:false,reason:'manifest-current'};
  if(!R.isObj(m.releases)||!R.isObj(m.releases[m.current]))return {ok:false,reason:'manifest-release-missing'};
  var rel=m.releases[m.current];
  if(!rel.id||rel.id!==m.current)return {ok:false,reason:'manifest-release-id'};
  if(typeof rel.entry!=='string'||!rel.entry)return {ok:false,reason:'manifest-entry'};
  if(!Array.isArray(rel.assets)||!rel.assets.length)return {ok:false,reason:'manifest-assets'};
  return {ok:true};
}
function assetsOf(release,group){
  return (release.assets||[]).filter(function(a){return !group||a.group===group;});
}
function totalsOf(assets){var b=0;assets.forEach(function(a){b+=Math.max(0,Number(a.bytes)||0);});return {assets:assets.length,bytes:b};}

async function fetchManifest(){
  var url=R.netUrl('pwa/releases.json');
  try{
    var r=await R.fetchWithTimeout(url+'?t='+Date.now(),{cache:'no-store',credentials:'same-origin'},12000);
    if(r&&r.ok){
      var m=await r.json();
      var v=validateManifest(m);
      if(v.ok)return {ok:true,manifest:m,source:'network'};
    }
  }catch(e){}
  try{
    if(window.caches){
      var c=await caches.open(R.CACHE.shell);
      var hit=await c.match(new URL('releases.json',R.pwaRoot()).href);
      if(hit){
        var m2=await hit.json();var v2=validateManifest(m2);
        if(v2.ok)return {ok:true,manifest:m2,source:'cache'};
      }
    }
  }catch(e){}
  return {ok:false,reason:'offline'};
}

async function registerServiceWorker(){
  if(!('serviceWorker' in navigator))return {ok:false,supported:false,reason:'unsupported'};
  try{
    var reg=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
    // First install only: no active worker and no controlled game exists yet,
    // so the freshly installed worker may activate immediately.
    if(!navigator.serviceWorker.controller&&!reg.active){
      var w=reg.installing||reg.waiting;
      if(w){
        await new Promise(function(resolve){
          var done=false;function fin(){if(done)return;done=true;resolve();}
          if(w.state==='installed'||w.state==='activated'){fin();return;}
          w.addEventListener('statechange',function(){if(w.state==='installed'||w.state==='activated'||w.state==='redundant')fin();});
          setTimeout(fin,5000);
        });
        var target=reg.waiting||reg.installing;
        if(target){try{target.postMessage({type:'FB016_SKIP_WAITING',safe:true,reason:'first-install-no-game'});}catch(e){}}
        try{await Promise.race([navigator.serviceWorker.ready,new Promise(function(res){setTimeout(res,5000);})]);}catch(e){}
        if(!navigator.serviceWorker.controller){
          await new Promise(function(resolve){
            if(navigator.serviceWorker.controller)return resolve();
            var done=false;function fin(){if(done)return;done=true;try{navigator.serviceWorker.removeEventListener('controllerchange',fin);}catch(e){}resolve();}
            try{navigator.serviceWorker.addEventListener('controllerchange',fin);}catch(e){}
            setTimeout(fin,2500);
          });
        }
      }
      try{await Promise.race([navigator.serviceWorker.ready,new Promise(function(res){setTimeout(res,5000);})]);}catch(e){}
      return {ok:true,supported:true,registration:reg,controlled:!!navigator.serviceWorker.controller};
    }
    try{await navigator.serviceWorker.ready;}catch(e){}
    return {ok:true,supported:true,registration:reg,controlled:!!navigator.serviceWorker.controller};
  }catch(e){
    R.recordError('boot:register',e);
    return {ok:false,supported:true,reason:String(e&&e.message||e)};
  }
}

async function checkShell(release){
  var assets=assetsOf(release,'shell');
  var missing=[];var present=0;
  if(!window.caches)return {ok:false,missing:assets,present:0,total:assets.length};
  try{
    var cache=await caches.open(R.cacheNameFor(release.id));
    for(var i=0;i<assets.length;i++){
      var a=assets[i];var hit=await cache.match(R.assetKey(release.id,a.path));
      if(!hit){missing.push(a);continue;}
      var sha=hit.headers.get('x-dumb-sha256'),bytes=hit.headers.get('x-dumb-bytes');
      if(sha!==a.sha256||Number(bytes)!==a.bytes){missing.push(a);continue;}
      present++;
    }
  }catch(e){return {ok:false,missing:assets,present:0,total:assets.length,reason:String(e&&e.message||e)};}
  return {ok:missing.length===0,missing:missing,present:present,total:assets.length};
}

async function downloadAssets(release,assets,onProgress,concurrency){
  var total={assets:assets.length,bytes:totalsOf(assets).bytes};
  var done={assets:0,bytes:0};
  var cache=await caches.open(R.cacheNameFor(release.id));
  var queue=assets.slice();var failed=null;var active=0;var limit=Math.max(1,Math.min(4,concurrency||2));
  return new Promise(function(resolve){
    function finish(){
      if(failed)resolve({ok:false,reason:failed.reason,path:failed.path,done:done,total:total});
      else resolve({ok:true,done:done,total:total});
    }
    function next(){
      if(failed){if(active===0)finish();return;}
      if(!queue.length){if(active===0)finish();return;}
      var a=queue.shift();active++;
      (async function(){
        try{
          var resp=await R.fetchWithTimeout(R.netUrl(a.path)+'?fb016dl='+Date.now(),{cache:'no-store',credentials:'same-origin'},60000);
          var v=await R.verifyAssetResponse(release.id,a,resp);
          if(!v.ok)throw Error(v.reason||'verify-failed');
          await cache.put(R.assetKey(release.id,a.path),R.buildCachedResponse(release.id,a,v.buffer));
          done.assets++;done.bytes+=a.bytes;
          if(onProgress)try{onProgress(done,total,a);}catch(e){}
        }catch(e){
          if(!failed)failed={path:a.path,reason:String(e&&e.name==='QuotaExceededError'?'quota':(e&&e.message||e))};
        }
        active--;
        next();
      })();
    }
    if(!queue.length){finish();return;}
    for(var i=0;i<limit;i++)next();
  });
}

// Files the approved code reads with synchronous XMLHttpRequest. They are
// part of the shell group and are copied from the verified release cache into
// sessionStorage so the preload bridge can answer those reads in the PWA.
var PRELOAD_KEY='__fb016_preload_v1';
var PRELOAD_FILES=['freebuff_audio_manager_v1.js','freebuff_audio_probe_v1.js','freebuff_audio_adapter_b1_v1.js','freebuff_audio_adapter_b2_v1.js','freebuff_fb015_acoustic_test_v1.js','frank_hud_v81_checkpoint_bridge.js'];
async function preparePreload(release){
  try{
    var cache=await caches.open(R.cacheNameFor(release.id));
    var files={};
    for(var i=0;i<PRELOAD_FILES.length;i++){
      var name=PRELOAD_FILES[i];
      var hit=await cache.match(R.assetKey(release.id,name));
      if(!hit)return false;
      files[name]=await hit.text();
    }
    sessionStorage.setItem(PRELOAD_KEY,JSON.stringify({releaseId:release.id,at:Date.now(),files:files}));
    return true;
  }catch(e){R.recordError('boot:preload',e);return false;}
}

async function boot(){
  clearActions();
  if(els.actions)els.actions.hidden=true;
  if(els.spinner)els.spinner.hidden=false;
  if(els.title)els.title.textContent='D.U.M.B.';
  setStatus('STARTING RELEASE…','Preparing the offline application shell.');
  if(!R.pwaRoot()||!window.caches){showError('STARTUP BLOCKED','This browser cannot run the installed app (Cache Storage is unavailable). Use the browser playtest page.',[{label:'OPEN BROWSER PLAYTEST',fn:function(){location.href=R.repoRoot()+'playtest_freebuff_campaign_pwa_v1.html';}}]);return;}
  var sw=await registerServiceWorker();
  if(!sw.supported){showError('STARTUP BLOCKED','This browser does not support service workers. Use the browser playtest page.',[{label:'OPEN BROWSER PLAYTEST',fn:function(){location.href=R.repoRoot()+'playtest_freebuff_campaign_pwa_v1.html';}}]);return;}
  // First install: skipWaiting() activates the new worker but does not control
  // this already-open page by itself. If the worker did not claim the boot
  // page, reload once so the navigation to run/ is handled by the worker.
  var RELOAD_FLAG='fb016_boot_reload_once';
  if(!navigator.serviceWorker.controller){
    var didReload=false;try{didReload=sessionStorage.getItem(RELOAD_FLAG)==='1';}catch(e){}
    if(!didReload){
      try{sessionStorage.setItem(RELOAD_FLAG,'1');}catch(e){}
      setStatus('FINISHING INSTALLATION…','Activating the offline application shell and reloading the start page.');
      setTimeout(function(){location.reload();},120);
      return;
    }
    try{sessionStorage.removeItem(RELOAD_FLAG);}catch(e){}
    showError('STARTUP BLOCKED','The service worker did not take control of the application start page. Reload the page, or open the browser playtest entry.',[{label:'RELOAD',fn:function(){location.reload();}},{label:'OPEN BROWSER PLAYTEST',fn:function(){location.href=R.repoRoot()+'playtest_freebuff_campaign_pwa_v1.html';}}]);
    return;
  }
  try{sessionStorage.removeItem(RELOAD_FLAG);}catch(e){}
  setStatus('CHECKING RELEASE MANIFEST…','Reading pwa/releases.json.');
  var mf=await fetchManifest();
  if(!mf.ok){showError('RELEASE MANIFEST UNAVAILABLE','The app cannot read its release manifest and no cached copy exists. Connect to the internet and retry.',[{label:'RETRY',fn:boot}]);return;}
  var manifest=mf.manifest;
  var state=R.loadState();
  var meta=await R.readMeta();
  var target=meta.activeRelease&&manifest.releases[meta.activeRelease]?meta.activeRelease:manifest.current;
  var previous=meta.previousRelease&&meta.previousRelease!==target?meta.previousRelease:null;

  // Automatic rollback: the previous boot of this release never confirmed
  // that the campaign shell initialized. Restore the previous verified release.
  var attempt=state.lastBootAttempt;
  if(attempt&&attempt.confirmed===false&&attempt.release===target&&previous&&manifest.releases[previous]){
    var prevRel=manifest.releases[previous];
    var prevCheck=await checkShell(prevRel);
    if(prevCheck.ok){
      var failedId=target;
      meta.activeRelease=previous;meta.previousRelease=null;
      await R.writeMeta(meta);R.notifySW({type:'FB016_META_CHANGED'});
      R.updateState(function(s){s.lastRecovery={type:'auto-rollback',from:target,to:previous,at:Date.now(),reason:'previous boot was not confirmed'};s.pendingUpdate=null;s.update=null;});
      state=R.loadState();
      target=previous;previous=null;meta=await R.readMeta();
      setStatus('PREVIOUS RELEASE RESTORED','Release '+failedId+' did not confirm startup. Previous verified release '+target+' is starting.');
      await new Promise(function(r){setTimeout(r,900);});
    }else{
      R.updateState(function(s){s.lastBootAttempt=null;});
    }
  }else if(attempt&&attempt.confirmed===true){
    R.updateState(function(s){s.lastBootAttempt=null;});
  }

  var release=manifest.releases[target];
  var shell=await checkShell(release);
  if(!shell.ok){
    setStatus('PREPARING APPLICATION SHELL','Downloading '+shell.missing.length+' required shell assets for release '+target+'.');
    var res=await downloadAssets(release,shell.missing,function(done,total){
      setStatus('PREPARING APPLICATION SHELL',done.assets+' / '+total.assets+' assets · '+R.formatBytes(done.bytes)+' / '+R.formatBytes(total.bytes));
      setProgress(done.bytes,total.bytes);
    },2);
    if(!res.ok){
      var reason=String(res.reason||'download-failed');
      var friendly=reason==='quota'?'Not enough storage to prepare the application shell. Free some device storage and retry.':(navigator.onLine===false?'The device is offline and the application shell is not cached yet. Connect to the internet and retry.':'The application shell could not be downloaded and verified ('+reason+'). The active release was not changed.');
      var acts=[{label:'RETRY',fn:boot}];
      if(previous&&manifest.releases[previous]){
        var pc=await checkShell(manifest.releases[previous]);
        if(pc.ok)acts.push({label:'START PREVIOUS RELEASE',fn:async function(){
          var mm=await R.readMeta();mm.activeRelease=previous;if(mm.previousRelease===previous)mm.previousRelease=null;
          await R.writeMeta(mm);R.notifySW({type:'FB016_META_CHANGED'});
          R.updateState(function(s){s.lastRecovery={type:'manual-rollback',from:target,to:previous,at:Date.now(),reason:'shell-preparation-failed'};});
          boot();
        }});
      }
      showError('APPLICATION SHELL NOT READY',friendly,acts);
      return;
    }
    shell=await checkShell(release);
    if(!shell.ok){showError('SHELL VERIFICATION FAILED','The application shell is still incomplete after download. Retry.',[{label:'RETRY',fn:boot}]);return;}
  }
  // Persist release identity before navigating.
  var oldActive=meta.activeRelease;
  meta.activeRelease=target;
  meta.previousRelease=previous||((oldActive&&oldActive!==target)?oldActive:null);
  var wr=await R.writeMeta(meta);
  if(!wr.ok){
    showError('RELEASE STATE NOT SAVED','The app could not save its release state ('+String(wr.reason||'storage')+'). Free storage and retry.',[{label:'RETRY',fn:boot}]);
    return;
  }
  R.notifySW({type:'FB016_META_CHANGED'});
  R.updateState(function(s){s.lastBootAttempt={release:target,previous:meta.previousRelease||null,at:Date.now(),confirmed:false};});
  setProgress(100,100);
  setStatus('STARTING RELEASE '+target,'Opening the campaign shell from the verified offline cache.');
  await preparePreload(release);
  var entry=release.entry||'playtest_freebuff_campaign_pwa_v1.html';
  location.replace(R.runUrl(entry));
}

function init(){
  els.status=$('bootStatus');els.detail=$('bootDetail');els.bar=$('bootBar');els.actions=$('bootActions');els.title=$('bootTitle');els.spinner=$('bootSpin');
  if(!els.status)return;
  boot().catch(function(e){
    R.recordError('boot',e);
    showError('STARTUP ERROR','The app could not start: '+String(e&&e.message||e),[{label:'RETRY',fn:boot}]);
  });
}
window.FreebuffFB016Boot={version:1,boot:boot,checkShell:checkShell,validateManifest:validateManifest};
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init);else init();
})();
