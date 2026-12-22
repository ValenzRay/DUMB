/* FB-016 D.U.M.B. offline content + staged update manager v1.
 *
 * Owns:
 *   - release manifest loading/validation (pwa/releases.json)
 *   - offline content preparation: downloads missing release assets with bounded
 *     concurrency into the release's own cache (dumb-pwa-asset-<id>), verifies
 *     HTTP status, content type, byte size and SHA-256 before caching
 *   - readiness verification against the release inventory (presence + stored
 *     checksum headers; optional deep re-hash)
 *   - staged updates: a new release is downloaded and verified in a separate
 *     cache; the active release cache is never modified or deleted for staging;
 *     incomplete/failed downloads cannot activate; activation only rewrites
 *     the release pointer (the caller then returns to the boot page)
 *   - storage diagnostics, persistence request and removal of downloaded
 *     offline content without touching save, settings or achievements
 *   - cleanup of obsolete app caches only (names starting "dumb-pwa-")
 *
 * API: window.FreebuffFB016Update { version, on(fn), loadManifest(opts),
 *   validateManifest(m), checkRelease(release,opts), readinessFrom(status),
 *   startOfflineDownload(opts), cancelDownload(), removeOfflineContent(),
 *   checkForUpdate(opts), stageUpdate(opts), activateUpdate(opts),
 *   confirmBoot(releaseId,manifest), cleanupObsoleteCaches(),
 *   storageStatus(), cacheInventory(), status(), activeJob(), canActivateStatus(s) }
 */
(function(root){
'use strict';
var R=root.FreebuffFB016Release;
if(!R||!root.FreebuffFB016Update&&false){}
if(root.FreebuffFB016Update&&root.FreebuffFB016Update.version>=1)return;
var VERSION=1;
var listeners=[],activeJob=null,lastManifest=null,lastCheck=null;
function emit(ev){listeners.slice().forEach(function(fn){try{fn(ev);}catch(e){}});}
function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function sumBytes(assets){var b=0;for(var i=0;i<assets.length;i++)b+=Math.max(0,Number(assets[i].bytes)||0);return b;}
function pad(n){return (n<10?'0':'')+n;}

// ---- release manifest validation ------------------------------------------
function validateAsset(a){
  if(!isObj(a))return 'asset-not-object';
  if(typeof a.path!=='string'||!a.path||a.path.length>256)return 'asset-path';
  if(a.path.charAt(0)==='/'||a.path.indexOf('..')>=0||a.path.indexOf('\\')>=0||/^[a-z]+:/i.test(a.path))return 'asset-path-unsafe';
  if(!a.sha256||!/^[0-9a-f]{64}$/.test(a.sha256))return 'asset-sha256';
  if(!(typeof a.bytes==='number'&&isFinite(a.bytes)&&Math.floor(a.bytes)===a.bytes&&a.bytes>=0))return 'asset-bytes';
  if(a.group!=='shell'&&a.group!=='campaign')return 'asset-group';
  if(typeof a.category!=='string'||!a.category)return 'asset-category';
  return null;
}
function validateRelease(rel,id){
  if(!isObj(rel))return 'release-not-object';
  if(rel.id!==id||typeof id!=='string'||!id)return 'release-id';
  if(typeof rel.entry!=='string'||!rel.entry||rel.entry.charAt(0)==='/'||rel.entry.indexOf('..')>=0)return 'release-entry';
  if(!Array.isArray(rel.assets)||!rel.assets.length)return 'release-assets-empty';
  var seen={},shell=0,campaign=0;
  for(var i=0;i<rel.assets.length;i++){
    var a=rel.assets[i];var bad=validateAsset(a);if(bad)return bad+':'+String(a&&a.path||i);
    if(seen[a.path])return 'asset-duplicate:'+a.path;seen[a.path]=true;
    if(a.group==='shell')shell++;else campaign++;
  }
  if(!seen[rel.entry])return 'release-entry-not-inventoried';
  if(!shell)return 'release-shell-empty';
  if(rel.totals){
    if(rel.totals.assets!==rel.assets.length)return 'release-totals-assets';
    if(rel.totals.bytes!==sumBytes(rel.assets))return 'release-totals-bytes';
  }
  return null;
}
function validateManifest(m){
  if(!isObj(m))return {ok:false,reason:'manifest-not-object'};
  if(m.schema!==R.SCHEMA_RELEASES||m.schemaVersion!==1)return {ok:false,reason:'manifest-schema'};
  if(m.appId!==R.APP_ID)return {ok:false,reason:'manifest-app-id'};
  if(typeof m.current!=='string'||!m.current)return {ok:false,reason:'manifest-current'};
  if(!isObj(m.releases))return {ok:false,reason:'manifest-releases'};
  if(!m.releases[m.current])return {ok:false,reason:'manifest-current-missing'};
  var ids=Object.keys(m.releases);
  for(var i=0;i<ids.length;i++){
    var bad=validateRelease(m.releases[ids[i]],ids[i]);
    if(bad)return {ok:false,reason:'manifest-release-invalid',detail:bad,release:ids[i]};
  }
  return {ok:true};
}

// ---- manifest fetch --------------------------------------------------------
async function loadManifest(opts){
  opts=opts||{};
  var url=R.netUrl('pwa/releases.json');
  if(!url)return {ok:false,reason:'no-url'};
  try{
    var resp=await R.fetchWithTimeout(url+(url.indexOf('?')>=0?'&':'?')+'t='+Date.now(),{cache:'no-store',credentials:'same-origin'},12000);
    if(!resp||!resp.ok)return {ok:false,reason:'http-'+(resp?resp.status:'none')};
    var m=await resp.json();
    var v=validateManifest(m);
    if(!v.ok)return {ok:false,reason:v.reason,detail:v.detail};
    lastManifest=m;
    return {ok:true,manifest:m,source:'network'};
  }catch(e){
    return {ok:false,reason:navigator.onLine===false?'offline':String(e&&e.message||e)};
  }
}

// ---- cache verification (release inventory vs actual cache) ----------------
async function checkRelease(release,opts){
  opts=opts||{};
  var out={releaseId:release&&release.id||null,checkedAt:Date.now(),deep:!!opts.deep,
    completeAssets:0,totalAssets:0,completeBytes:0,totalBytes:0,missing:[],corrupt:[],missingBytes:0,
    shell:{complete:false,assets:0,totalAssets:0,bytes:0,totalBytes:0,missing:0},
    campaign:{complete:false,assets:0,totalAssets:0,bytes:0,totalBytes:0,missing:0},
    offlineReady:false};
  if(!release||!Array.isArray(release.assets))return out;
  var cache=null;
  try{cache=await caches.open(R.cacheNameFor(release.id));}catch(e){out.reason='cache-unavailable';return out;}
  for(var i=0;i<release.assets.length;i++){
    var a=release.assets[i],g=a.group==='campaign'?out.campaign:out.shell;
    out.totalAssets++;out.totalBytes+=a.bytes;g.totalAssets++;g.totalBytes+=a.bytes;
    var hit=null;
    try{hit=await cache.match(R.assetKey(release.id,a.path));}catch(e){hit=null;}
    var ok=false;
    if(hit){
      var sha=hit.headers.get('x-dumb-sha256'),bytes=Number(hit.headers.get('x-dumb-bytes'));
      ok=(sha===a.sha256&&bytes===a.bytes);
      if(ok&&opts.deep){
        try{var buf=await hit.arrayBuffer();ok=(buf.byteLength===a.bytes)&&((await R.sha256Hex(buf))===a.sha256);}catch(e){ok=false;}
      }
    }
    if(!ok){
      if(hit&&hit.headers.get('x-dumb-sha256'))out.corrupt.push(a.path);
      out.missing.push(a.path);out.missingBytes+=a.bytes;g.missing++;
      if(!hit)continue;
      continue;
    }
    out.completeAssets++;out.completeBytes+=a.bytes;g.assets++;g.bytes+=a.bytes;
  }
  out.shell.complete=out.shell.assets===out.shell.totalAssets&&out.shell.totalAssets>0;
  out.campaign.complete=out.campaign.assets===out.campaign.totalAssets&&out.campaign.totalAssets>0;
  out.offlineReady=out.completeAssets===out.totalAssets&&out.totalAssets>0;
  lastCheck={releaseId:out.releaseId,status:out};
  return out;
}
function readinessFrom(status){
  if(!status)return {shellReady:false,campaignReady:false,offlineReady:false,missingCount:-1};
  var missing=(status.missing?status.missing.length:0)+(status.corrupt?status.corrupt.length:0);
  return {shellReady:!!(status.shell&&status.shell.complete),campaignReady:!!(status.campaign&&status.campaign.complete),offlineReady:!!status.offlineReady,missingCount:missing};
}
function canActivateStatus(s){return s==='staged'||s==='verified'||s==='ready';}

// ---- bounded-concurrency download with per-asset verification --------------
async function runDownload(job,release,todo,opts){
  opts=opts||{};
  var initial=opts.initialDone||{assets:0,bytes:0};
  var total=opts.total||{assets:todo.length,bytes:sumBytes(todo)};
  var done={assets:initial.assets||0,bytes:initial.bytes||0};
  var cache=await caches.open(R.cacheNameFor(release.id));
  var queue=todo.slice(),limit=Math.max(1,Math.min(4,opts.concurrency||3));
  var ctl=typeof AbortController!=='undefined'?new AbortController():null;
  job.controller=ctl;
  var failure=null,active=0,lastPersist=0;
  function persist(force){
    var t=Date.now();if(!force&&t-lastPersist<350)return;lastPersist=t;
    var snap={doneAssets:done.assets,totalAssets:total.assets,doneBytes:done.bytes,totalBytes:total.bytes};
    R.updateState(function(s){
      if(job.kind==='offline'&&s.download&&s.download.releaseId===release.id)Object.assign(s.download,snap);
      if(job.kind==='update'&&s.update&&s.update.id===release.id)Object.assign(s.update,snap);
    });
  }
  return new Promise(function(resolve){
    function finish(){
      persist(true);
      if(!failure)return resolve({ok:true,done:done,total:total});
      resolve({ok:false,reason:failure.reason,path:failure.path,done:done,total:total});
    }
    function next(){
      if(job.cancelled&&!failure)failure={reason:'cancelled',path:null};
      if(failure){if(active===0)finish();return;}
      if(!queue.length){if(active===0)finish();return;}
      var a=queue.shift();active++;
      (async function(){
        try{
          var url=R.netUrl(a.path)+'?fb016dl='+Date.now()+'-'+Math.floor(Math.random()*1e6);
          var fopts={cache:'no-store',credentials:'same-origin'};
          if(ctl)fopts.signal=ctl.signal;
          var resp=await R.fetchWithTimeout(url,fopts,60000);
          var v=await R.verifyAssetResponse(release.id,a,resp);
          if(!v.ok)throw Error(v.reason||'verify-failed');
          try{
            await cache.put(R.assetKey(release.id,a.path),R.buildCachedResponse(release.id,a,v.buffer));
          }catch(e){
            var er=Error((e&&e.name==='QuotaExceededError')?'quota':(e&&e.message||e));
            er.quota=(e&&e.name==='QuotaExceededError')||false;
            throw er;
          }
          done.assets++;done.bytes+=a.bytes;
          persist(false);
          emit({type:'progress',kind:job.kind,releaseId:release.id,done:{assets:done.assets,bytes:done.bytes},total:total,current:a.path,phase:'downloading'});
        }catch(e){
          if(!failure){
            var reason=job.cancelled||(e&&e.name==='AbortError')?'cancelled':((e&&e.name==='QuotaExceededError')||(e&&e.quota)?'quota':String(e&&e.message||e));
            failure={reason:reason,path:a.path};
            if(ctl)try{ctl.abort();}catch(_){}
          }
        }
        active--;
        if(failure&&queue.length)queue.length=0;
        next();
      })();
    }
    if(!queue.length){finish();return;}
    for(var i=0;i<limit;i++)next();
  });
}
function todoFromStatus(release,status,groups){
  var missing={};
  (status.missing||[]).forEach(function(p){missing[p]=true;});
  var all=[],todo=[];
  for(var i=0;i<release.assets.length;i++){
    var a=release.assets[i];
    if(groups&&groups.indexOf(a.group)<0)continue;
    all.push(a);
    if(missing[a.path])todo.push(a);
  }
  var allBytes=sumBytes(all),todoBytes=sumBytes(todo);
  return {all:all,todo:todo,total:{assets:all.length,bytes:allBytes},initialDone:{assets:all.length-todo.length,bytes:allBytes-todoBytes}};
}

// ---- offline content preparation / repair ---------------------------------
async function startOfflineDownload(opts){
  opts=opts||{};
  if(activeJob)return {ok:false,reason:'busy'};
  var mf=opts.manifest?{ok:true,manifest:opts.manifest}:lastManifest?{ok:true,manifest:lastManifest}:await loadManifest();
  if(!mf.ok)return {ok:false,reason:'manifest-unavailable'};
  var manifest=mf.manifest;
  var meta=await R.readMeta();
  var active=meta.activeRelease&&manifest.releases[meta.activeRelease]?meta.activeRelease:manifest.current;
  var rel=manifest.releases[active];
  if(!rel)return {ok:false,reason:'release-missing'};
  var status=await checkRelease(rel,{});
  var plan=todoFromStatus(rel,status,['shell','campaign']);
  if(!plan.todo.length){
    var deep=await checkRelease(rel,{deep:true});
    if(deep.offlineReady){R.updateState(function(s){s.download={releaseId:active,status:'complete',doneAssets:deep.totalAssets,totalAssets:deep.totalAssets,doneBytes:deep.totalBytes,totalBytes:deep.totalBytes,completedAt:Date.now()};s.lastOfflineVerifiedAt=Date.now();});emit({type:'offline',status:'complete',releaseId:active});return {ok:true,alreadyReady:true,status:deep};}
  }
  var job={kind:'offline',releaseId:active,startedAt:Date.now(),cancelled:false};
  activeJob=job;
  R.updateState(function(s){
    s.download={releaseId:active,status:'downloading',startedAt:job.startedAt,doneAssets:plan.initialDone.assets,totalAssets:plan.total.assets,doneBytes:plan.initialDone.bytes,totalBytes:plan.total.bytes,error:null};
  });
  emit({type:'offline',status:'downloading',releaseId:active,plan:plan});
  // Ask for persistent storage where supported; never assumed to succeed.
  if(!opts.skipPersist)try{await requestPersistence();}catch(e){}
  var res=await runDownload(job,rel,plan.todo,{total:plan.total,initialDone:plan.initialDone,concurrency:opts.concurrency||3});
  activeJob=null;
  if(!res.ok){
    R.updateState(function(s){if(s.download){s.download.status=res.reason==='cancelled'?'interrupted':'failed';s.download.error=res.reason;s.download.failedPath=res.path||null;}});
    emit({type:'offline',status:res.reason==='cancelled'?'interrupted':'failed',releaseId:active,reason:res.reason,path:res.path});
    return {ok:false,reason:res.reason,path:res.path,done:res.done,total:res.total};
  }
  var finalStatus=await checkRelease(rel,{deep:true});
  if(!finalStatus.offlineReady){
    R.updateState(function(s){if(s.download){s.download.status='failed';s.download.error='verification-incomplete';}});
    emit({type:'offline',status:'failed',releaseId:active,reason:'verification-incomplete'});
    return {ok:false,reason:'verification-incomplete',status:finalStatus};
  }
  R.updateState(function(s){
    if(s.download){s.download.status='complete';s.download.completedAt=Date.now();s.download.doneAssets=finalStatus.totalAssets;s.download.doneBytes=finalStatus.totalBytes;s.download.totalAssets=finalStatus.totalAssets;s.download.totalBytes=finalStatus.totalBytes;}
    s.lastOfflineVerifiedAt=Date.now();
  });
  emit({type:'offline',status:'complete',releaseId:active,statusInfo:finalStatus});
  return {ok:true,status:finalStatus};
}
function cancelDownload(){
  if(!activeJob||!activeJob.controller)return {ok:false,reason:'no-active-download'};
  activeJob.cancelled=true;
  try{activeJob.controller.abort();}catch(e){}
  return {ok:true};
}

// ---- remove downloaded offline content (keeps shell, saves, settings) ------
async function removeOfflineContent(opts){
  opts=opts||{};
  if(activeJob)return {ok:false,reason:'busy'};
  var mf=lastManifest?{ok:true,manifest:lastManifest}:await loadManifest();
  var manifest=mf.ok?mf.manifest:null;
  var meta=await R.readMeta();
  var removed={assets:0,bytes:0,caches:[]};
  try{
    if(manifest&&meta.activeRelease&&manifest.releases[meta.activeRelease]){
      var rel=manifest.releases[meta.activeRelease];
      var cache=await caches.open(R.cacheNameFor(rel.id));
      for(var i=0;i<rel.assets.length;i++){
        var a=rel.assets[i];
        if(a.group!=='campaign')continue;
        var key=R.assetKey(rel.id,a.path);
        var had=await cache.match(key);
        if(had){await cache.delete(key);removed.assets++;removed.bytes+=a.bytes;}
      }
    }
    // Staged updates and the rollback copy are downloaded content too; the
    // active shell cache is kept so the installed app can always start.
    var names=await caches.keys();
    for(var j=0;j<names.length;j++){
      var n=names[j];
      if(String(n).indexOf(R.CACHE.assetPrefix)!==0)continue;
      if(meta.activeRelease&&n===R.cacheNameFor(meta.activeRelease))continue;
      await caches.delete(n);removed.caches.push(n);
    }
    meta.staged=[];meta.previousRelease=null;
    await R.writeMeta(meta);
    R.notifySW({type:'FB016_META_CHANGED'});
    R.updateState(function(s){s.download=null;s.update=null;s.pendingUpdate=null;s.lastOfflineVerifiedAt=0;});
  }catch(e){
    return {ok:false,reason:String(e&&e.message||e)};
  }
  emit({type:'offline',status:'removed'});
  return {ok:true,removed:removed};
}

// ---- update detection, staging, activation, confirmation -------------------
async function checkForUpdate(opts){
  opts=opts||{};
  if(activeJob)return {ok:false,reason:'busy'};
  var mf=await loadManifest({fresh:true});
  if(!mf.ok){
    R.updateState(function(s){s.lastUpdateCheckAt=Date.now();s.lastUpdateCheckResult={ok:false,reason:mf.reason,at:Date.now()};});
    return {ok:false,reason:mf.reason};
  }
  var manifest=mf.manifest;
  var meta=await R.readMeta();
  var active=meta.activeRelease||manifest.current;
  var currentId=manifest.current;
  var available=currentId!==active;
  var staged=available&&(meta.staged||[]).some(function(x){return x.id===currentId;});
  var res={ok:true,active:active,current:currentId,available:available,staged:staged,manifest:manifest};
  R.updateState(function(s){
    s.lastUpdateCheckAt=Date.now();
    s.lastUpdateCheckResult={ok:true,active:active,current:currentId,available:available,at:Date.now()};
    if(available&&!(s.update&&s.update.id===currentId))s.update={id:currentId,status:staged?'staged':'available',detectedAt:Date.now()};
    if(!available&&s.update&&s.update.id!==currentId&&s.update.status!=='activating')s.update=null;
    s.pendingUpdate=available?{id:currentId,detectedAt:(s.pendingUpdate&&s.pendingUpdate.id===currentId?s.pendingUpdate.detectedAt:Date.now())}:null;
  });
  if(available&&staged){
    var st=await checkRelease(manifest.releases[currentId],{deep:true});
    if(!st.offlineReady){
      R.updateState(function(s){if(s.update&&s.update.id===currentId){s.update.status='failed';s.update.reason='staged-incomplete';s.update.error='staged-incomplete';}});
      res.staged=false;
    }else{
      res.statusInfo=st;
      R.updateState(function(s){if(s.update&&s.update.id===currentId){s.update.status='staged';s.update.verifiedAt=s.update.verifiedAt||Date.now();}});
    }
  }
  emit({type:'update',status:available?(res.staged?'staged':'available'):'current',releaseId:currentId});
  return res;
}
async function stageUpdate(opts){
  opts=opts||{};
  if(activeJob)return {ok:false,reason:'busy'};
  var mf=opts.manifest?{ok:true,manifest:opts.manifest}:lastManifest?{ok:true,manifest:lastManifest}:await loadManifest({fresh:true});
  if(!mf.ok)return {ok:false,reason:'manifest-unavailable'};
  var manifest=mf.manifest;
  lastManifest=manifest;
  var meta=await R.readMeta();
  var active=meta.activeRelease||manifest.current;
  var target=opts.releaseId||manifest.current;
  if(!target||target===active)return {ok:false,reason:'already-active'};
  var rel=manifest.releases[target];
  if(!rel)return {ok:false,reason:'unknown-release'};
  // Never touch the active cache while staging into a separate release cache.
  var existing=await checkRelease(rel,{});
  var plan=todoFromStatus(rel,existing,['shell','campaign']);
  var job={kind:'update',releaseId:target,startedAt:Date.now(),cancelled:false};
  activeJob=job;
  R.updateState(function(s){
    s.update={id:target,status:'downloading',startedAt:job.startedAt,doneAssets:plan.initialDone.assets,totalAssets:plan.total.assets,doneBytes:plan.initialDone.bytes,totalBytes:plan.total.bytes,error:null};
    s.pendingUpdate={id:target,detectedAt:(s.pendingUpdate&&s.pendingUpdate.id===target?s.pendingUpdate.detectedAt:Date.now())};
  });
  emit({type:'update',status:'downloading',releaseId:target,plan:plan});
  if(!plan.todo.length){
    var pre=await checkRelease(rel,{deep:true});
    if(!pre.offlineReady){plan.todo=[];}
  }
  var res=plan.todo.length?await runDownload(job,rel,plan.todo,{total:plan.total,initialDone:plan.initialDone,concurrency:opts.concurrency||3}):{ok:true,done:plan.initialDone,total:plan.total};
  if(res.ok){
    var st=await checkRelease(rel,{deep:true});
    if(!st.offlineReady){res={ok:false,reason:'verification-incomplete',done:res.done,total:res.total};}
    else{
      var mm=await R.readMeta();
      mm.staged=(mm.staged||[]).filter(function(x){return x.id!==target;});
      mm.staged.push({id:target,verifiedAt:Date.now(),assets:st.totalAssets,bytes:st.totalBytes});
      var wr=await R.writeMeta(mm);
      activeJob=null;
      if(!wr.ok){
        R.updateState(function(s){s.update={id:target,status:'failed',reason:'state-write-failed',error:'state-write-failed',at:Date.now(),doneAssets:st.totalAssets,doneBytes:st.totalBytes,totalAssets:st.totalAssets,totalBytes:st.totalBytes};});
        emit({type:'update',status:'failed',releaseId:target,reason:'state-write-failed'});
        return {ok:false,reason:'state-write-failed'};
      }
      R.notifySW({type:'FB016_META_CHANGED'});
      R.updateState(function(s){s.update={id:target,status:'staged',stagedAt:Date.now(),verifiedAt:Date.now(),doneAssets:st.totalAssets,totalAssets:st.totalAssets,doneBytes:st.totalBytes,totalBytes:st.totalBytes,error:null};});
      emit({type:'update',status:'staged',releaseId:target,statusInfo:st});
      return {ok:true,status:'staged',releaseId:target,statusInfo:st};
    }
  }
  activeJob=null;
  R.updateState(function(s){s.update={id:target,status:'failed',reason:res.reason,error:res.reason,at:Date.now(),doneAssets:res.done.assets,doneBytes:res.done.bytes,totalAssets:plan.total.assets,totalBytes:plan.total.bytes,failedPath:res.path||null};});
  emit({type:'update',status:'failed',releaseId:target,reason:res.reason});
  return {ok:false,reason:res.reason,path:res.path,done:res.done,total:res.total};
}
async function activateUpdate(opts){
  opts=opts||{};
  if(activeJob)return {ok:false,reason:'busy'};
  var mm=await R.readMeta();
  var target=opts.releaseId||((mm.staged&&mm.staged.length)?mm.staged[mm.staged.length-1].id:null);
  if(!target)return {ok:false,reason:'nothing-staged'};
  if(!mm.activeRelease)return {ok:false,reason:'no-active-release'};
  if(target===mm.activeRelease)return {ok:false,reason:'already-active'};
  var manifest=opts.manifest||lastManifest;
  if(!manifest||!manifest.releases[target]){
    var mf=await loadManifest({fresh:true});
    if(mf.ok)manifest=mf.manifest;
  }
  // A staged release is activated only when its full cache verifies now.
  var rel=manifest&&manifest.releases[target];
  if(rel){
    var st=await checkRelease(rel,{deep:true});
    if(!st.offlineReady)return {ok:false,reason:'staged-incomplete'};
  }else{
    // No manifest entry (offline): verify staged cache against the staged asset record if present.
    var rec=(mm.staged||[]).filter(function(x){return x.id===target;})[0];
    if(!rec||!rec.assets)return {ok:false,reason:'staged-unverifiable'};
    try{var c=await caches.open(R.cacheNameFor(target));var ks=await c.keys();if(ks.length<rec.assets)return {ok:false,reason:'staged-incomplete'};}catch(e){return {ok:false,reason:'staged-incomplete'};}
  }
  var activeRel=manifest&&manifest.releases[mm.activeRelease];
  if(activeRel){
    var as=await checkRelease(activeRel,{});
    if(!as.shell.complete)return {ok:false,reason:'active-release-damaged'};
  }
  var prev=mm.activeRelease;
  var meta={activeRelease:target,previousRelease:prev,staged:(mm.staged||[]).filter(function(x){return x.id!==target;}),activatedAt:Date.now(),updatedAt:mm.updatedAt};
  var wr=await R.writeMeta(meta);
  if(!wr.ok)return {ok:false,reason:'state-write-failed'};
  R.updateState(function(s){
    s.lastActivation={from:prev,to:target,at:Date.now(),status:'pending-boot'};
    s.update={id:target,status:'activating',at:Date.now()};
    s.pendingUpdate=null;
  });
  R.notifySW({type:'FB016_META_CHANGED'});
  emit({type:'update',status:'activating',releaseId:target});
  return {ok:true,from:prev,to:target,meta:meta};
}
async function confirmBoot(releaseId,manifestArg){
  var manifest=manifestArg||lastManifest;
  if(!manifest||!manifest.releases[releaseId]){
    var mf=await loadManifest();
    if(mf.ok)manifest=mf.manifest;
  }
  var state=R.loadState();
  var wasPending=!!(state.lastActivation&&state.lastActivation.to===releaseId&&state.lastActivation.status==='pending-boot');
  R.updateState(function(s){
    if(s.lastBootAttempt&&s.lastBootAttempt.release===releaseId)s.lastBootAttempt.confirmed=true;
    if(s.lastActivation&&s.lastActivation.to===releaseId&&s.lastActivation.status==='pending-boot'){s.lastActivation.status='booted';s.lastActivation.bootedAt=Date.now();}
    if(wasPending){s.lastUpdate={from:s.lastActivation.from,to:releaseId,at:Date.now(),result:'activated'};}
    if(s.update&&s.update.id===releaseId){s.update.status='activated';s.update.activatedAt=Date.now();s.update.error=null;}
  });
  var mm=await R.readMeta();
  if(wasPending||(mm.staged||[]).some(function(x){return x.id===releaseId;})){
    mm.staged=(mm.staged||[]).filter(function(x){return x.id!==releaseId;});
    await R.writeMeta(mm);
  }
  R.notifySW({type:'FB016_META_CHANGED'});
  await cleanupObsoleteCaches();
  emit({type:'update',status:'activated',releaseId:releaseId});
  return {ok:true,booted:true,releaseId:releaseId};
}
async function cleanupObsoleteCaches(){
  if(!window.caches)return {ok:false,reason:'cache-unavailable'};
  var mm=await R.readMeta();
  var keep={};keep[R.CACHE.shell]=true;keep[R.CACHE.meta]=true;
  if(mm.activeRelease)keep[R.cacheNameFor(mm.activeRelease)]=true;
  if(mm.previousRelease)keep[R.cacheNameFor(mm.previousRelease)]=true;
  (mm.staged||[]).forEach(function(s){if(s&&s.id)keep[R.cacheNameFor(s.id)]=true;});
  if(activeJob&&activeJob.releaseId)keep[R.cacheNameFor(activeJob.releaseId)]=true;
  var deleted=[];
  try{
    var names=await caches.keys();
    for(var i=0;i<names.length;i++){
      var n=names[i];
      if(String(n).indexOf(R.CACHE.prefix)!==0)continue; // unrelated caches untouched
      if(!keep[n]){await caches.delete(n);deleted.push(n);}
    }
  }catch(e){return {ok:false,reason:String(e&&e.message||e)};}
  return {ok:true,deleted:deleted,kept:Object.keys(keep)};
}

// ---- storage diagnostics ---------------------------------------------------
async function storageStatus(){
  var out={estimateSupported:false,persistedSupported:false,persisted:null,usage:null,quota:null,persistResult:null};
  try{
    if(navigator.storage&&typeof navigator.storage.estimate==='function'){
      out.estimateSupported=true;
      var est=await navigator.storage.estimate();
      if(est&&typeof est.usage==='number'&&typeof est.quota==='number'&&est.quota>0){out.usage=est.usage;out.quota=est.quota;}
    }
  }catch(e){}
  try{
    if(navigator.storage&&typeof navigator.storage.persisted==='function'){
      out.persistedSupported=true;out.persisted=!!(await navigator.storage.persisted());
    }
  }catch(e){}
  return out;
}
async function requestPersistence(){
  try{
    if(!(navigator.storage&&typeof navigator.storage.persist==='function'))return {supported:false,persisted:false};
    var granted=!!(await navigator.storage.persist());
    R.updateState(function(s){s.persisted=granted;s.persistRequestedAt=Date.now();});
    return {supported:true,persisted:granted};
  }catch(e){return {supported:false,persisted:false,reason:String(e&&e.message||e)};}
}
async function cacheInventory(){
  var out={caches:[],totalEntries:0,totalBytes:0};
  if(!window.caches)return out;
  try{
    var names=await caches.keys();
    for(var i=0;i<names.length;i++){
      var n=names[i];if(String(n).indexOf(R.CACHE.prefix)!==0)continue;
      var c=await caches.open(n);var keys=await c.keys();var bytes=0;
      for(var j=0;j<keys.length;j++){
        try{var m=await c.match(keys[j]);if(m){var len=Number(m.headers.get('content-length'))||Number(m.headers.get('x-dumb-bytes'))||0;bytes+=len;}}catch(e){}
      }
      out.caches.push({name:n,entries:keys.length,bytes:bytes});out.totalEntries+=keys.length;out.totalBytes+=bytes;
    }
  }catch(e){}
  return out;
}

// ---- status snapshot -------------------------------------------------------
async function status(){
  var meta=await R.readMeta();
  var st=R.loadState();
  return {activeRelease:meta.activeRelease,previousRelease:meta.previousRelease,staged:(meta.staged||[]).map(function(x){return x.id;}),meta:meta,state:st,
    busy:!!activeJob,job:activeJob?{kind:activeJob.kind,releaseId:activeJob.releaseId}:null,manifestCurrent:lastManifest?lastManifest.current:null,
    lastCheck:lastCheck?{releaseId:lastCheck.releaseId,readiness:readinessFrom(lastCheck.status)}:null};
}

root.FreebuffFB016Update={
  version:VERSION,
  on:function(fn){if(typeof fn==='function')listeners.push(fn);return function(){var i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);};},
  validateManifest:validateManifest,validateRelease:validateRelease,
  loadManifest:loadManifest,checkRelease:checkRelease,readinessFrom:readinessFrom,canActivateStatus:canActivateStatus,
  startOfflineDownload:startOfflineDownload,cancelDownload:cancelDownload,removeOfflineContent:removeOfflineContent,
  checkForUpdate:checkForUpdate,stageUpdate:stageUpdate,activateUpdate:activateUpdate,confirmBoot:confirmBoot,
  cleanupObsoleteCaches:cleanupObsoleteCaches,storageStatus:storageStatus,requestPersistence:requestPersistence,cacheInventory:cacheInventory,
  status:status,activeJob:function(){return activeJob?{kind:activeJob.kind,releaseId:activeJob.releaseId}:null;},
  lastManifest:function(){return lastManifest;}
};
})(typeof window!=='undefined'?window:globalThis);
