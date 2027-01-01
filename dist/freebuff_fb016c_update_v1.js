/* FB-016C D.U.M.B. offline content + staged update manager v2.
 *
 * Reliability hardening of the FB-016 update manager. Same responsibilities
 * and API shape as freebuff_fb016_update_v1.js, with these changes:
 *   - incremental (chunked) SHA-256: downloads are hashed while they stream in
 *     and cached from a single Blob, so large assets never exist as several
 *     full ArrayBuffer/Response copies in memory. Deep verification streams
 *     cached responses instead of loading whole files.
 *   - downloads use bounded concurrency: at most 2 small assets (< 1 MiB) in
 *     parallel; large assets run one at a time. A stalled connection times out
 *     after 30 s without progress. Stopped/failed downloads keep every
 *     verified file; the next attempt re-scans and resumes from them.
 *   - no duplicate jobs: a start lock plus the active-job check reject
 *     overlapping stage/offline/activate requests.
 *   - update checks and activation are lightweight: checks fetch the manifest
 *     and compare stored hash/size headers only. Each asset is hash-verified
 *     when downloaded; a release is deep-verified (streaming) once when its
 *     download completes, then its staged record stores a manifest digest.
 *     Activation re-checks presence/headers plus the digest; it never
 *     re-hashes the whole release.
 *   - a bounded persistent diagnostic journal (localStorage dumb_pwa_diag_v1,
 *     <= 50 entries / <= 12 KB) keeps lastCompleted / lastError across restarts.
 *
 * API: window.FreebuffFB016Update { version, on(fn), loadManifest(opts),
 *   validateManifest(m), checkRelease(release,opts), readinessFrom(status),
 *   startOfflineDownload(opts), cancelDownload(), removeOfflineContent(),
 *   checkForUpdate(opts), stageUpdate(opts), activateUpdate(opts),
 *   confirmBoot(releaseId,manifest), cleanupObsoleteCaches(), storageStatus(),
 *   requestPersistence(), cacheInventory(), status(), activeJob(),
 *   lastManifest(), releaseDigest(release), Sha256, hashResponseBody(r),
 *   journal:{event,read} }
 */
(function(root){
'use strict';
var R=root.FreebuffFB016Release;
if(!R)return;
if(root.FreebuffFB016Update&&root.FreebuffFB016Update.version>=2)return;
var VERSION=2;
var listeners=[],activeJob=null,lastManifest=null,lastCheck=null,startLock=false;
var DIAG_KEY='dumb_pwa_diag_v1',DIAG_MAX_ENTRIES=50,DIAG_MAX_CHARS=12000,LARGE_ASSET=1048576;

function emit(ev){listeners.slice().forEach(function(fn){try{fn(ev);}catch(e){}});}
function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function sumBytes(assets){var b=0;for(var i=0;i<assets.length;i++)b+=Math.max(0,Number(assets[i].bytes)||0);return b;}
function errMsg(e){return String(e&&e.message||e||'error');}

// ---- bounded persistent diagnostic journal (no sensitive data) --------------
function defaultJournal(){return {schema:'DUMB-PWA-DIAG',schemaVersion:1,entries:[],lastCompleted:null,lastError:null};}
function readJournal(){
  try{
    var raw=root.localStorage?root.localStorage.getItem(DIAG_KEY):null;
    if(raw){var d=JSON.parse(raw);if(isObj(d)&&Array.isArray(d.entries)){if(d.entries.length>60)d.entries=d.entries.slice(-60);if(!('lastCompleted' in d))d.lastCompleted=null;if(!('lastError' in d))d.lastError=null;return d;}}
  }catch(e){}
  return defaultJournal();
}
function writeJournal(j){
  try{
    var s=JSON.stringify(j);
    while(s.length>DIAG_MAX_CHARS&&j.entries.length>8){j.entries.shift();s=JSON.stringify(j);}
    if(root.localStorage)root.localStorage.setItem(DIAG_KEY,s);
  }catch(e){}
}
function journalEvent(type,data,kind){
  try{
    var j=readJournal(),e={at:Date.now(),type:String(type).slice(0,40)};
    if(isObj(data))Object.keys(data).forEach(function(k){
      var v=data[k];
      if(v===null||typeof v==='number'||typeof v==='boolean')e[k]=v;
      else if(typeof v==='string')e[k]=v.slice(0,160);
    });
    j.entries.push(e);
    if(j.entries.length>DIAG_MAX_ENTRIES)j.entries=j.entries.slice(-DIAG_MAX_ENTRIES);
    if(kind==='complete')j.lastCompleted={at:e.at,op:e.type,detail:String((data&&data.detail)||'')};
    if(kind==='error')j.lastError={at:e.at,where:e.type,message:String((data&&(data.message||data.reason||data.detail))||'error')};
    writeJournal(j);
  }catch(err){}
}

// ---- incremental SHA-256 (chunked; no whole-file ArrayBuffer needed) --------
var K256=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
function Sha256(){
  this.h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  this.w=new Uint32Array(64);this.buf=new Uint8Array(64);this.bufLen=0;this.total=0;
}
Sha256.prototype._block=function(d,o){
  var w=this.w,i;
  for(i=0;i<16;i++){var j=o+i*4;w[i]=((d[j]<<24)|(d[j+1]<<16)|(d[j+2]<<8)|d[j+3])>>>0;}
  for(i=16;i<64;i++){var x=w[i-15],y=w[i-2];var s0=((x>>>7)|(x<<25))^((x>>>18)|(x<<14))^(x>>>3);var s1=((y>>>17)|(y<<15))^((y>>>19)|(y<<13))^(y>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0;}
  var a=this.h[0],b=this.h[1],c=this.h[2],dd=this.h[3],e=this.h[4],f=this.h[5],g=this.h[6],h=this.h[7];
  for(i=0;i<64;i++){
    var S1=((e>>>6)|(e<<26))^((e>>>11)|(e<<21))^((e>>>25)|(e<<7));
    var ch=(e&f)^((~e)&g);
    var t1=(h+S1+ch+K256[i]+w[i])>>>0;
    var S0=((a>>>2)|(a<<30))^((a>>>13)|(a<<19))^((a>>>22)|(a<<10));
    var maj=(a&b)^(a&c)^(b&c);
    var t2=(S0+maj)>>>0;
    h=g;g=f;f=e;e=(dd+t1)>>>0;dd=c;c=b;b=a;a=(t1+t2)>>>0;
  }
  this.h[0]=(this.h[0]+a)>>>0;this.h[1]=(this.h[1]+b)>>>0;this.h[2]=(this.h[2]+c)>>>0;this.h[3]=(this.h[3]+dd)>>>0;
  this.h[4]=(this.h[4]+e)>>>0;this.h[5]=(this.h[5]+f)>>>0;this.h[6]=(this.h[6]+g)>>>0;this.h[7]=(this.h[7]+h)>>>0;
};
Sha256.prototype.update=function(chunk){
  var d=chunk;
  if(!(d instanceof Uint8Array))d=new Uint8Array(chunk.buffer||chunk,chunk.byteOffset||0,chunk.byteLength);
  var len=d.length;this.total+=len;var pos=0;
  if(this.bufLen>0){var need=64-this.bufLen,take=Math.min(need,len);this.buf.set(d.subarray(0,take),this.bufLen);this.bufLen+=take;pos+=take;if(this.bufLen===64){this._block(this.buf,0);this.bufLen=0;}}
  while(pos+64<=len){this._block(d,pos);pos+=64;}
  if(pos<len){this.buf.set(d.subarray(pos),0);this.bufLen=len-pos;}
  return this;
};
Sha256.prototype.hex=function(){
  var bits=this.total*8,hi=Math.floor(bits/4294967296)>>>0,lo=bits>>>0;
  var padLen=this.bufLen<56?(56-this.bufLen):(120-this.bufLen);
  var pad=new Uint8Array(padLen+8);pad[0]=0x80;var dv=new DataView(pad.buffer);dv.setUint32(padLen,hi);dv.setUint32(padLen+4,lo);
  this.update(pad);
  var out=new Uint8Array(32),od=new DataView(out.buffer);for(var i=0;i<8;i++)od.setUint32(i*4,this.h[i]);
  var s='';for(i=0;i<out.length;i++)s+=(out[i]<16?'0':'')+out[i].toString(16);return s;
};
async function hashResponseBody(hit){
  var hasher=new Sha256(),bytes=0;
  if(hit&&hit.body&&typeof hit.body.getReader==='function'){
    var reader=hit.body.getReader();
    try{while(true){var r=await reader.read();if(r.done)break;var c=r.value;bytes+=c.byteLength;hasher.update(c);}}
    finally{try{reader.releaseLock&&reader.releaseLock();}catch(e){}}
    return {bytes:bytes,sha256:hasher.hex()};
  }
  var buf=await hit.arrayBuffer();hasher.update(new Uint8Array(buf));return {bytes:buf.byteLength,sha256:hasher.hex()};
}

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
async function releaseDigest(rel){
  if(!rel||!Array.isArray(rel.assets))return '';
  var lines=rel.assets.map(function(a){return a.path+':'+a.sha256+':'+a.bytes;}).sort();
  return await R.sha256Hex(lines.join('\n'));
}

// ---- manifest fetch (network first, cached shell copy when offline) --------
async function loadManifest(opts){
  opts=opts||{};
  var url=R.netUrl('pwa/releases.json');
  if(url){
    try{
      var resp=await R.fetchWithTimeout(url+(url.indexOf('?')>=0?'&':'?')+'t='+Date.now(),{cache:'no-store',credentials:'same-origin'},9000);
      if(resp&&resp.ok){
        var m=await resp.json();
        var v=validateManifest(m);
        if(v.ok){lastManifest=m;return {ok:true,manifest:m,source:'network'};}
      }
    }catch(e){}
  }
  try{
    if(root.caches){
      var c=await caches.open(R.CACHE.shell);
      var hit=await c.match(R.shellUrl('releases.json'));
      if(hit){
        var m2=await hit.json();
        var v2=validateManifest(m2);
        if(v2.ok){lastManifest=m2;return {ok:true,manifest:m2,source:'cache'};}
      }
    }
  }catch(e){}
  return {ok:false,reason:navigator.onLine===false?'offline':'manifest-unavailable'};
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
        try{var h=await hashResponseBody(hit);ok=(h.bytes===a.bytes&&h.sha256===a.sha256);}catch(e){ok=false;}
      }
    }
    if(!ok){
      if(hit&&hit.headers.get('x-dumb-sha256'))out.corrupt.push(a.path);
      out.missing.push(a.path);out.missingBytes+=a.bytes;g.missing++;
      continue;
    }
    out.completeAssets++;out.completeBytes+=a.bytes;g.assets++;g.bytes+=a.bytes;
    // Deep verification is explicit and streaming; yield regularly so the UI stays responsive.
    if(opts.deep&&(i%8===7))await new Promise(function(r){setTimeout(r,0);});
  }
  out.shell.complete=out.shell.assets===out.shell.totalAssets&&out.shell.totalAssets>0;
  out.campaign.complete=out.campaign.assets===out.campaign.totalAssets&&out.campaign.totalAssets>0;
  out.offlineReady=out.completeAssets===out.totalAssets&&out.totalAssets>0;
  lastCheck={releaseId:out.releaseId,status:out};
  return out;
}
function readinessFrom(status){
  if(!status)return {shellReady:false,campaignReady:false,offlineReady:false,missingCount:-1};
  // status.missing already includes entries listed in status.corrupt (corrupt is a subset).
  var missing=status.missing?status.missing.length:0;
  return {shellReady:!!(status.shell&&status.shell.complete),campaignReady:!!(status.campaign&&status.campaign.complete),offlineReady:!!status.offlineReady,missingCount:missing};
}
function canActivateStatus(s){return s==='staged'||s==='verified'||s==='ready';}

// ---- streaming download: one hash pass, single cached copy -----------------
function makeJob(kind,releaseId){
  return {kind:kind,releaseId:releaseId,startedAt:Date.now(),cancelled:false,controllers:[],
    abortRequests:function(){this.controllers.slice().forEach(function(c){try{c.abort();}catch(e){}});},
    abortAll:function(){this.cancelled=true;this.abortRequests();}};
}
async function downloadAsset(job,release,asset,cache,onBytes){
  if(job.cancelled)throw Error('cancelled');
  var base=R.netUrl(asset.path);if(!base)throw Error('no-url');
  var url=base+(base.indexOf('?')>=0?'&':'?')+'fb016dl='+Date.now()+'-'+Math.floor(Math.random()*1e6);
  var ctl=typeof AbortController!=='undefined'?new AbortController():null;
  if(ctl)job.controllers.push(ctl);
  var timedOut=false,idle=0;
  function arm(){if(!ctl)return;clearTimeout(idle);idle=setTimeout(function(){timedOut=true;try{ctl.abort();}catch(e){}},30000);}
  arm();
  try{
    var resp=await fetch(url,{cache:'no-store',credentials:'same-origin',signal:ctl?ctl.signal:undefined});
    if(!resp||!resp.ok)throw Error('http-'+(resp?resp.status:'none'));
    var ct=String(resp.headers.get('content-type')||'').toLowerCase(),isHtml=/\.html?$/i.test(asset.path);
    if(!isHtml&&/text\/html|application\/xhtml/.test(ct))throw Error('html-instead-of-asset');
    var hasher=new Sha256(),chunks=[],bytes=0;
    if(resp.body&&typeof resp.body.getReader==='function'){
      var reader=resp.body.getReader();
      try{
        while(true){
          var r=await reader.read();if(r.done)break;
          var c=r.value;bytes+=c.byteLength;arm();
          if(bytes>asset.bytes){try{reader.cancel();}catch(e){}throw Error('size-mismatch:'+bytes+'/'+asset.bytes);}
          hasher.update(c);chunks.push(c);if(onBytes)onBytes(bytes);
        }
      }catch(e){
        if(e&&/^size-mismatch/.test(String(e.message||'')))throw e;
        if(job.cancelled)throw Error('cancelled');
        if(timedOut)throw Error('timeout');
        throw Error('network:'+errMsg(e));
      }
    }else{
      var buf=await resp.arrayBuffer();bytes=buf.byteLength;
      if(bytes>asset.bytes)throw Error('size-mismatch:'+bytes+'/'+asset.bytes);
      hasher.update(new Uint8Array(buf));chunks.push(new Uint8Array(buf));if(onBytes)onBytes(bytes);
    }
    if(job.cancelled)throw Error('cancelled');
    if(bytes!==asset.bytes)throw Error('size-mismatch:'+bytes+'/'+asset.bytes);
    var sha=hasher.hex();
    if(sha!==asset.sha256)throw Error('hash-mismatch');
    var blob=new Blob(chunks,{type:R.mimeFor(asset.path)});chunks=null;
    await cache.put(R.assetKey(release.id,asset.path),new Response(blob,{status:200,statusText:'OK',headers:{
      'Content-Type':R.mimeFor(asset.path),'Content-Length':String(bytes),
      'X-DUMB-Release':String(release.id),'X-DUMB-Sha256':String(asset.sha256),'X-DUMB-Bytes':String(asset.bytes)
    }}));
  }catch(e){
    if(job.cancelled)throw Error('cancelled');
    if(timedOut)throw Error('timeout');
    if(e&&(e.name==='QuotaExceededError'||/quota/i.test(String(e.message||''))))throw Error('quota');
    throw e instanceof Error?e:Error(errMsg(e));
  }finally{
    clearTimeout(idle);
    if(ctl){var ix=job.controllers.indexOf(ctl);if(ix>=0)job.controllers.splice(ix,1);}
  }
}
async function runDownload(job,release,todo,opts){
  opts=opts||{};
  var total=opts.total||{assets:todo.length,bytes:sumBytes(todo)};
  var done={assets:(opts.initialDone&&opts.initialDone.assets)||0,bytes:(opts.initialDone&&opts.initialDone.bytes)||0};
  var cache;
  try{cache=await caches.open(R.cacheNameFor(release.id));}catch(e){return {ok:false,reason:'cache-unavailable',path:null,done:done,total:total};}
  var small=[],big=[];
  todo.forEach(function(a){if(a.bytes>=LARGE_ASSET)big.push(a);else small.push(a);});
  var failure=null,lastPersist=0;
  function persist(force){
    var t=Date.now();if(!force&&t-lastPersist<350)return;lastPersist=t;
    var snap={doneAssets:done.assets,totalAssets:total.assets,doneBytes:done.bytes,totalBytes:total.bytes};
    R.updateState(function(s){
      if(job.kind==='offline'&&s.download&&s.download.releaseId===release.id)Object.assign(s.download,snap);
      if(job.kind==='update'&&s.update&&s.update.id===release.id)Object.assign(s.update,snap);
    });
  }
  function progress(a,partial){
    persist(false);
    emit({type:'progress',kind:job.kind,releaseId:release.id,done:{assets:done.assets,bytes:done.bytes},total:total,partial:partial||0,current:a?a.path:null,phase:'downloading'});
  }
  function pool(list,limit,isBig){
    return new Promise(function(resolve){
      var i=0,active=0;
      function next(){
        if(failure||job.cancelled||i>=list.length){if(active===0)resolve();return;}
        var a=list[i++];active++;
        (async function(){
          try{
            await downloadAsset(job,release,a,cache,function(n){if(isBig)progress(a,n);});
            done.assets++;done.bytes+=a.bytes;
            progress(a,0);
          }catch(e){
            if(!failure){
              var reason=job.cancelled?'cancelled':String(e&&e.message||e||'error');
              failure={reason:reason,path:a.path};
              try{job.abortRequests();}catch(_){}
            }
          }
          active--;
          next();
        })();
      }
      if(!list.length)return resolve();
      for(var k=0;k<Math.min(limit,list.length);k++)next();
    });
  }
  progress(null,0);
  await pool(small,2,false);
  if(!failure&&!job.cancelled)await pool(big,1,true);
  persist(true);
  if(failure&&failure.reason!=='cancelled'&&!job.cancelled)emit({type:'progress',kind:job.kind,releaseId:release.id,done:{assets:done.assets,bytes:done.bytes},total:total,partial:0,current:failure.path,phase:'failed'});
  if(failure)return {ok:false,reason:failure.reason,path:failure.path,done:done,total:total};
  if(job.cancelled)return {ok:false,reason:'cancelled',path:null,done:done,total:total};
  return {ok:true,done:done,total:total};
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
  if(activeJob||startLock)return {ok:false,reason:'busy'};
  startLock=true;
  var job=null;
  try{
    var mf=opts.manifest?{ok:true,manifest:opts.manifest}:(lastManifest?{ok:true,manifest:lastManifest}:await loadManifest());
    if(!mf.ok)return {ok:false,reason:'manifest-unavailable'};
    var manifest=mf.manifest;lastManifest=manifest;
    var meta=await R.readMeta();
    var active=meta.activeRelease&&manifest.releases[meta.activeRelease]?meta.activeRelease:manifest.current;
    var rel=manifest.releases[active];
    if(!rel)return {ok:false,reason:'release-missing'};
    var status=await checkRelease(rel,{});
    var plan=todoFromStatus(rel,status,['shell','campaign']);
    if(!plan.todo.length){
      // Everything is present by header: run the explicit streaming deep check
      // before reporting "ready"; re-download only entries whose content fails.
      emit({type:'offline',status:'verifying',releaseId:active});
      var deep=await checkRelease(rel,{deep:true});
      if(deep.offlineReady){
        R.updateState(function(s){s.download={releaseId:active,status:'complete',doneAssets:deep.totalAssets,totalAssets:deep.totalAssets,doneBytes:deep.totalBytes,totalBytes:deep.totalBytes,completedAt:Date.now()};s.lastOfflineVerifiedAt=Date.now();});
        journalEvent('offline-ready',{release:active,detail:deep.totalAssets+' files deep-verified'},'complete');
        emit({type:'offline',status:'complete',releaseId:active});
        return {ok:true,alreadyReady:true,status:deep};
      }
      var bad={};deep.missing.forEach(function(p){bad[p]=true;});
      plan.todo=rel.assets.filter(function(a){return bad[a.path];});
      plan.total={assets:rel.assets.length,bytes:sumBytes(rel.assets)};
      plan.initialDone={assets:rel.assets.length-plan.todo.length,bytes:plan.total.bytes-sumBytes(plan.todo)};
      if(!plan.todo.length)return {ok:false,reason:'verification-incomplete',status:deep};
    }
    job=makeJob('offline',active);activeJob=job;
    R.updateState(function(s){
      s.download={releaseId:active,status:'downloading',startedAt:job.startedAt,doneAssets:plan.initialDone.assets,totalAssets:plan.total.assets,doneBytes:plan.initialDone.bytes,totalBytes:plan.total.bytes,error:null};
    });
    journalEvent('offline-start',{release:active,todo:plan.todo.length,files:plan.total.assets,bytes:plan.total.bytes});
    emit({type:'offline',status:'downloading',releaseId:active,plan:plan});
    if(!opts.skipPersist)try{await requestPersistence();}catch(e){}
    var res=await runDownload(job,rel,plan.todo,{total:plan.total,initialDone:plan.initialDone});
    activeJob=null;
    if(!res.ok){
      var interrupted=res.reason==='cancelled';
      R.updateState(function(s){if(s.download){s.download.status=interrupted?'interrupted':'failed';s.download.error=res.reason;s.download.failedPath=res.path||null;}});
      if(interrupted)journalEvent('offline-interrupted',{release:active,done:res.done.assets,of:res.total.assets});
      else journalEvent('offline-failed',{release:active,reason:res.reason,path:res.path||''},'error');
      emit({type:'offline',status:interrupted?'interrupted':'failed',releaseId:active,reason:res.reason,path:res.path});
      return {ok:false,reason:res.reason,path:res.path,done:res.done,total:res.total};
    }
    emit({type:'offline',status:'verifying',releaseId:active});
    var finalStatus=await checkRelease(rel,{deep:true});
    if(!finalStatus.offlineReady){
      R.updateState(function(s){if(s.download){s.download.status='failed';s.download.error='verification-incomplete';}});
      journalEvent('offline-failed',{release:active,reason:'verification-incomplete'},'error');
      emit({type:'offline',status:'failed',releaseId:active,reason:'verification-incomplete'});
      return {ok:false,reason:'verification-incomplete',status:finalStatus};
    }
    R.updateState(function(s){
      if(s.download){s.download.status='complete';s.download.completedAt=Date.now();s.download.doneAssets=finalStatus.totalAssets;s.download.doneBytes=finalStatus.totalBytes;s.download.totalAssets=finalStatus.totalAssets;s.download.totalBytes=finalStatus.totalBytes;}
      s.lastOfflineVerifiedAt=Date.now();
    });
    journalEvent('offline-ready',{release:active,detail:finalStatus.totalAssets+' files deep-verified'},'complete');
    emit({type:'offline',status:'complete',releaseId:active,statusInfo:finalStatus});
    return {ok:true,status:finalStatus};
  }catch(e){
    activeJob=null;
    journalEvent('offline-failed',{reason:errMsg(e)},'error');
    return {ok:false,reason:errMsg(e)};
  }finally{startLock=false;}
}
function cancelDownload(){
  if(!activeJob)return {ok:false,reason:'no-active-download'};
  activeJob.abortAll();
  return {ok:true};
}

// ---- remove downloaded offline content (keeps shell, saves, settings) ------
async function removeOfflineContent(opts){
  opts=opts||{};
  if(activeJob||startLock)return {ok:false,reason:'busy'};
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
    R.updateState(function(s){s.download=null;s.update=null;s.pendingUpdate=null;s.lastOfflineVerifiedAt=0;s.lastReadiness=null;});
    journalEvent('offline-removed',{detail:removed.assets+' campaign files removed'},'complete');
  }catch(e){
    journalEvent('offline-remove-failed',{reason:errMsg(e)},'error');
    return {ok:false,reason:errMsg(e)};
  }
  emit({type:'offline',status:'removed'});
  return {ok:true,removed:removed};
}

// ---- update detection (lightweight: manifest + stored headers only) --------
async function checkForUpdate(opts){
  opts=opts||{};
  if(activeJob||startLock)return {ok:false,reason:'busy'};
  var mf=await loadManifest({fresh:true});
  if(!mf.ok){
    R.updateState(function(s){s.lastUpdateCheckAt=Date.now();s.lastUpdateCheckResult={ok:false,reason:mf.reason,at:Date.now()};});
    journalEvent('update-check',{ok:false,reason:mf.reason},'error');
    return {ok:false,reason:mf.reason};
  }
  var manifest=mf.manifest;lastManifest=manifest;
  var meta=await R.readMeta();
  var active=meta.activeRelease||manifest.current;
  var currentId=manifest.current;
  var available=currentId!==active;
  var stagedRec=available?((meta.staged||[]).filter(function(x){return x.id===currentId;})[0]||null):null;
  var res={ok:true,active:active,current:currentId,available:available,staged:!!stagedRec,manifest:manifest};
  R.updateState(function(s){
    s.lastUpdateCheckAt=Date.now();
    s.lastUpdateCheckResult={ok:true,active:active,current:currentId,available:available,at:Date.now()};
    if(available&&!(s.update&&s.update.id===currentId)){
      var prevRec=s.update&&s.update.id===currentId?s.update:null;
      s.update={id:currentId,status:(stagedRec?'staged':'available'),detectedAt:Date.now(),doneAssets:prevRec&&prevRec.doneAssets,totalAssets:prevRec&&prevRec.totalAssets,doneBytes:prevRec&&prevRec.doneBytes,totalBytes:prevRec&&prevRec.totalBytes};
    }
    if(!available&&s.update&&s.update.id!==currentId&&s.update.status!=='activating')s.update=null;
    s.pendingUpdate=available?{id:currentId,detectedAt:(s.pendingUpdate&&s.pendingUpdate.id===currentId?s.pendingUpdate.detectedAt:Date.now())}:null;
  });
  if(available&&stagedRec){
    var rel=manifest.releases[currentId];
    var digest=await releaseDigest(rel);
    var st=await checkRelease(rel,{});
    if(!st.offlineReady||stagedRec.digest!==digest){
      R.updateState(function(s){if(s.update&&s.update.id===currentId){s.update.status='failed';s.update.reason='staged-incomplete';s.update.error='staged-incomplete';}});
      res.staged=false;
      journalEvent('update-check',{release:currentId,result:'staged-incomplete'},'error');
    }else{
      res.statusInfo=st;
      R.updateState(function(s){if(s.update&&s.update.id===currentId){s.update.status='staged';s.update.verifiedAt=s.update.verifiedAt||Date.now();}});
      journalEvent('update-check',{release:currentId,result:'staged'},'complete');
    }
  }else{
    journalEvent('update-check',{release:currentId,result:available?'available':'current'},'complete');
  }
  emit({type:'update',status:available?(res.staged?'staged':'available'):'current',releaseId:currentId});
  return res;
}

// ---- staging: download missing files, then one streaming deep verification -
async function stageUpdate(opts){
  opts=opts||{};
  if(activeJob||startLock)return {ok:false,reason:'busy'};
  startLock=true;
  var job=null;
  try{
    var mf=opts.manifest?{ok:true,manifest:opts.manifest}:await loadManifest({fresh:true});
    if(!mf.ok)return {ok:false,reason:'manifest-unavailable'};
    var manifest=mf.manifest;lastManifest=manifest;
    var meta=await R.readMeta();
    var active=meta.activeRelease||manifest.current;
    var target=opts.releaseId||manifest.current;
    if(!target||target===active)return {ok:false,reason:'already-active'};
    var rel=manifest.releases[target];
    if(!rel)return {ok:false,reason:'unknown-release'};
    // Never touch the active cache while staging into a separate release cache.
    var existing=await checkRelease(rel,{});
    var plan=todoFromStatus(rel,existing,['shell','campaign']);
    job=makeJob('update',target);activeJob=job;
    R.updateState(function(s){
      s.update={id:target,status:'downloading',startedAt:job.startedAt,doneAssets:plan.initialDone.assets,totalAssets:plan.total.assets,doneBytes:plan.initialDone.bytes,totalBytes:plan.total.bytes,error:null};
      s.pendingUpdate={id:target,detectedAt:(s.pendingUpdate&&s.pendingUpdate.id===target?s.pendingUpdate.detectedAt:Date.now())};
    });
    journalEvent('update-download-start',{release:target,from:active,todo:plan.todo.length,files:plan.total.assets,bytes:plan.total.bytes});
    emit({type:'update',status:'downloading',releaseId:target,plan:plan});
    var res={ok:true,done:plan.initialDone,total:plan.total};
    if(plan.todo.length)res=await runDownload(job,rel,plan.todo,{total:plan.total,initialDone:plan.initialDone});
    if(res.ok){
      // Explicit streaming deep verification of the completed staged release.
      emit({type:'update',status:'verifying',releaseId:target});
      var st=await checkRelease(rel,{deep:true});
      if(!st.offlineReady){
        res={ok:false,reason:'verification-incomplete',done:res.done,total:res.total};
      }else{
        var digest=await releaseDigest(rel);
        var mm=await R.readMeta();
        mm.staged=(mm.staged||[]).filter(function(x){return x.id!==target;});
        mm.staged.push({id:target,verifiedAt:Date.now(),assets:st.totalAssets,bytes:st.totalBytes,digest:digest});
        var wr=await R.writeMeta(mm);
        activeJob=null;
        if(!wr.ok){
          R.updateState(function(s){s.update={id:target,status:'failed',reason:'state-write-failed',error:'state-write-failed',at:Date.now(),doneAssets:st.totalAssets,doneBytes:st.totalBytes,totalAssets:st.totalAssets,totalBytes:st.totalBytes};});
          journalEvent('update-failed',{release:target,reason:'state-write-failed'},'error');
          emit({type:'update',status:'failed',releaseId:target,reason:'state-write-failed'});
          return {ok:false,reason:'state-write-failed'};
        }
        R.notifySW({type:'FB016_META_CHANGED'});
        R.updateState(function(s){s.update={id:target,status:'staged',stagedAt:Date.now(),verifiedAt:Date.now(),doneAssets:st.totalAssets,totalAssets:st.totalAssets,doneBytes:st.totalBytes,totalBytes:st.totalBytes,error:null};});
        journalEvent('update-staged',{release:target,detail:st.totalAssets+' files deep-verified'},'complete');
        emit({type:'update',status:'staged',releaseId:target,statusInfo:st});
        return {ok:true,status:'staged',releaseId:target,statusInfo:st};
      }
    }
    activeJob=null;
    R.updateState(function(s){s.update={id:target,status:'failed',reason:res.reason,error:res.reason,at:Date.now(),doneAssets:res.done?res.done.assets:0,doneBytes:res.done?res.done.bytes:0,totalAssets:plan.total.assets,totalBytes:plan.total.bytes,failedPath:res.path||null};});
    if(res.reason==='cancelled')journalEvent('update-download-interrupted',{release:target,done:res.done?res.done.assets:0,of:plan.total.assets});
    else journalEvent('update-failed',{release:target,reason:res.reason,path:res.path||''},'error');
    emit({type:'update',status:'failed',releaseId:target,reason:res.reason});
    return {ok:false,reason:res.reason,path:res.path,done:res.done,total:res.total};
  }catch(e){
    activeJob=null;
    journalEvent('update-failed',{reason:errMsg(e)},'error');
    return {ok:false,reason:errMsg(e)};
  }finally{startLock=false;}
}

// ---- activation: staged record digest + shallow presence/headers only ------
async function activateUpdate(opts){
  opts=opts||{};
  if(activeJob||startLock)return {ok:false,reason:'busy'};
  startLock=true;
  try{
    var mm=await R.readMeta();
    var recs=mm.staged||[];
    var target=opts.releaseId||(recs.length?recs[recs.length-1].id:null);
    if(!target)return {ok:false,reason:'nothing-staged'};
    if(!mm.activeRelease)return {ok:false,reason:'no-active-release'};
    if(target===mm.activeRelease)return {ok:false,reason:'already-active'};
    var rec=recs.filter(function(x){return x.id===target;})[0]||null;
    if(!rec||!rec.digest)return {ok:false,reason:'staged-unverifiable'};
    var manifest=opts.manifest||lastManifest;
    if(!manifest||!manifest.releases||!manifest.releases[target]){
      var mf=await loadManifest();
      if(mf.ok){manifest=mf.manifest;lastManifest=manifest;}
    }
    var rel=manifest&&manifest.releases[target];
    if(!rel)return {ok:false,reason:'manifest-unavailable'};
    // The digest proves the staged download was verified against this exact
    // release definition. A changed manifest requires a new download.
    var digest=await releaseDigest(rel);
    if(digest!==rec.digest)return {ok:false,reason:'staged-manifest-changed'};
    // Every asset was hash-verified during download; confirm all are still
    // present with matching recorded hash/size headers (no re-hash here).
    var st=await checkRelease(rel,{});
    if(!st.offlineReady)return {ok:false,reason:'staged-incomplete'};
    var activeRel=manifest.releases[mm.activeRelease];
    if(activeRel){
      var as=await checkRelease(activeRel,{});
      if(!as.shell.complete)return {ok:false,reason:'active-release-damaged'};
    }
    var prev=mm.activeRelease;
    var meta={activeRelease:target,previousRelease:prev,staged:recs.filter(function(x){return x.id!==target;}),activatedAt:Date.now(),updatedAt:mm.updatedAt};
    var wr=await R.writeMeta(meta);
    if(!wr.ok)return {ok:false,reason:'state-write-failed'};
    R.updateState(function(s){
      s.lastActivation={from:prev,to:target,at:Date.now(),status:'pending-boot'};
      s.update={id:target,status:'activating',at:Date.now()};
      s.pendingUpdate=null;
    });
    R.notifySW({type:'FB016_META_CHANGED'});
    journalEvent('update-activating',{release:target,from:prev});
    emit({type:'update',status:'activating',releaseId:target});
    return {ok:true,from:prev,to:target,meta:meta};
  }catch(e){
    journalEvent('update-activation-failed',{reason:errMsg(e)},'error');
    return {ok:false,reason:errMsg(e)};
  }finally{startLock=false;}
}

async function confirmBoot(releaseId,manifestArg){
  var state=R.loadState();
  var wasPending=!!(state.lastActivation&&state.lastActivation.to===releaseId&&state.lastActivation.status==='pending-boot');
  R.updateState(function(s){
    if(s.lastBootAttempt&&s.lastBootAttempt.release===releaseId)s.lastBootAttempt.confirmed=true;
    if(s.lastActivation&&s.lastActivation.to===releaseId&&s.lastActivation.status==='pending-boot'){s.lastActivation.status='booted';s.lastActivation.bootedAt=Date.now();}
    if(wasPending){s.lastUpdate={from:s.lastActivation.from,to:releaseId,at:Date.now(),result:'activated'};}
    if(s.update&&s.update.id===releaseId){s.update.status='activated';s.update.activatedAt=Date.now();s.update.error=null;}
  });
  var mm=await R.readMeta();
  var hasStaged=(mm.staged||[]).some(function(x){return x.id===releaseId;});
  if(wasPending||hasStaged){
    mm.staged=(mm.staged||[]).filter(function(x){return x.id!==releaseId;});
    await R.writeMeta(mm);
    R.notifySW({type:'FB016_META_CHANGED'});
  }
  await cleanupObsoleteCaches();
  journalEvent('boot-confirmed',{release:releaseId},'complete');
  emit({type:'update',status:'activated',releaseId:releaseId});
  return {ok:true,booted:true,releaseId:releaseId};
}
async function cleanupObsoleteCaches(){
  if(!root.caches)return {ok:false,reason:'cache-unavailable'};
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
  }catch(e){return {ok:false,reason:errMsg(e)};}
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
  }catch(e){return {supported:false,persisted:false,reason:errMsg(e)};}
}
async function cacheInventory(){
  var out={caches:[],totalEntries:0,totalBytes:0};
  if(!root.caches)return out;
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
  releaseDigest:releaseDigest,hashResponseBody:hashResponseBody,Sha256:Sha256,
  startOfflineDownload:startOfflineDownload,cancelDownload:cancelDownload,removeOfflineContent:removeOfflineContent,
  checkForUpdate:checkForUpdate,stageUpdate:stageUpdate,activateUpdate:activateUpdate,confirmBoot:confirmBoot,
  cleanupObsoleteCaches:cleanupObsoleteCaches,storageStatus:storageStatus,requestPersistence:requestPersistence,cacheInventory:cacheInventory,
  status:status,activeJob:function(){return activeJob?{kind:activeJob.kind,releaseId:activeJob.releaseId}:null;},
  lastManifest:function(){return lastManifest;},
  journal:{event:journalEvent,read:readJournal,KEY:DIAG_KEY,MAX_ENTRIES:DIAG_MAX_ENTRIES}
};
})(typeof window!=='undefined'?window:globalThis);
