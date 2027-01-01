/* FB-016 D.U.M.B. standalone PWA service worker (stable shell worker).
 *
 * Scope: /DUMB/pwa/ only (the worker lives in pwa/ and registers with
 * scope './'). It never controls repository-root playtests or the dialogue
 * studio. No skipWaiting() or clients.claim() runs automatically: activation
 * of a newer worker only happens after the app explicitly confirms a safe
 * point, and the first install is activated by the boot page which has no
 * running game.
 *
 * Versioned release content is cached per release in app-private caches
 * named dumb-pwa-asset-<releaseId>. This worker serves assets for the release
 * recorded in the meta cache; virtual in-scope paths /pwa/run/<path> map to
 * logical release assets and all other same-origin asset requests from a
 * controlled app window use the same mapping. Requests from pages outside
 * the app are never handled (out of scope).
 *
 * Cache names owned by this app always start with "dumb-pwa-". The worker
 * only deletes caches with that prefix and never clears caches of other apps
 * or playtests.
 */
'use strict';
var SW_VERSION='campaign-rc2-1-sw';
var APP_ID='dumb-pwa';
var SCHEMA_META='DUMB-PWA-META';
var PWA_ROOT=new URL('./',self.location.href);
var REPO_ROOT=new URL('../',PWA_ROOT.href);
var PREFIX='dumb-pwa-';
var SHELL_CACHE='dumb-pwa-shell-v1';
var META_CACHE='dumb-pwa-meta-v1';
var ASSET_PREFIX='dumb-pwa-asset-';
var META_KEY=new URL('__meta__/releases',PWA_ROOT).href;
var SHELL_FILES=['index.html','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png','icons/apple-touch-icon-180.png','releases.json'];
var INFRA=['index.html','manifest.webmanifest','sw.js','releases.json'];

var memoMeta=null;
var clientReleases=new Map();

function metaKeyUrl(){return META_KEY;}
function assetKey(releaseId,path){
  var enc=String(path||'').split('/').map(encodeURIComponent).join('/');
  return PWA_ROOT.href+'__asset__/'+encodeURIComponent(String(releaseId))+'/'+enc;
}
function cacheNameFor(releaseId){return ASSET_PREFIX+String(releaseId);}
function normalizePath(p){
  p=String(p||'').replace(/\\/g,'/');
  try{p=decodeURIComponent(p);}catch(e){}
  var parts=p.split('/'),out=[];
  for(var i=0;i<parts.length;i++){
    var s=parts[i];
    if(!s||s==='.')continue;
    if(s==='..'){out.pop();continue;}
    out.push(s);
  }
  return out.join('/');
}
function encodePath(p){return normalizePath(p).split('/').map(encodeURIComponent).join('/');}
function decodeSegments(p){
  return String(p||'').split('/').filter(function(s){return s!=='';}).map(function(s){try{return decodeURIComponent(s);}catch(e){return s;}}).join('/');
}
function defaultMeta(){return {schema:SCHEMA_META,schemaVersion:1,appId:APP_ID,activeRelease:null,previousRelease:null,staged:[],updatedAt:0,activatedAt:0};}
async function readMeta(force){
  if(memoMeta&&!force)return memoMeta;
  try{
    var c=await caches.open(META_CACHE);
    var r=await c.match(META_KEY);
    if(r){
      var d=await r.json();
      if(d&&typeof d==='object'&&d.schema===SCHEMA_META&&d.schemaVersion===1){
        var def=defaultMeta();Object.keys(def).forEach(function(k){if(d[k]===undefined)d[k]=def[k];});
        if(!Array.isArray(d.staged))d.staged=[];
        memoMeta=d;return d;
      }
    }
  }catch(e){}
  memoMeta=defaultMeta();return memoMeta;
}
function logicalFromUrl(url){
  var p=url.pathname;
  var pwa=PWA_ROOT.pathname;
  var repo=REPO_ROOT.pathname;
  if(p.indexOf(pwa+'__net__/')===0)return {kind:'net',path:decodeSegments(p.slice((pwa+'__net__/').length))};
  if(p.indexOf(pwa+'run/')===0)return {kind:'run',path:decodeSegments(p.slice((pwa+'run/').length))};
  if(p===pwa||p===pwa+'index.html')return {kind:'infra',path:'index.html'};
  if(p.indexOf(pwa)===0){
    var rest=p.slice(pwa.length);
    if(rest===''||rest==='index.html'||rest==='manifest.webmanifest'||rest==='sw.js'||rest==='releases.json'||rest.indexOf('icons/')===0)return {kind:'infra',path:rest||'index.html'};
    return {kind:'virtual',path:decodeSegments(rest)};
  }
  if(p.indexOf(repo)===0)return {kind:'repo',path:decodeSegments(p.slice(repo.length))};
  return {kind:'other'};
}
function offlinePage(title,text){
  var html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>D.U.M.B. — '+title+'</title><style>html,body{height:100%;margin:0;background:#101713;color:#e5e8db;font:13px/1.45 ui-monospace,Menlo,Consolas,monospace}main{min-height:100dvh;display:grid;place-items:center;padding:max(16px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));box-sizing:border-box}div{max-width:560px;padding:16px;border:1px solid #647a65;background:#243127;text-align:center}h1{margin:0 0 8px;font-size:15px;letter-spacing:.06em;color:#f0d79f}p{margin:0 0 10px;font-size:12px;color:#c9d9c4}a{display:inline-block;min-height:42px;line-height:42px;padding:0 14px;border:1px solid #b5c9a0;background:#203126;color:#e0e6d8;text-decoration:none;font-weight:bold;letter-spacing:.05em}</style></head><body><main><div><h1>D.U.M.B. // '+title+'</h1><p>'+text+'</p><a href="'+PWA_ROOT.href+'">OPEN APP START PAGE</a></div></main></body></html>';
  return new Response(html,{status:503,statusText:'Offline',headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
function errorResponse(status,text){
  return new Response(text||'',{status:status,statusText:status===503?'Offline':'Error',headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
}

// ---- range support for cached media (video/audio seek requests) ------------
// FB-016C: serve byte ranges by streaming the cached body and skipping bytes
// before the requested range. This never loads a whole cached video/audio
// file into one ArrayBuffer. A buffered fallback is kept for responses whose
// body stream or total length is unavailable.
async function rangeResponse(cached,req){
  var range=req.headers.get('range');
  if(!range)return cached;
  var total=Number(cached.headers.get('content-length')||cached.headers.get('x-dumb-bytes'));
  if(!(total>=0)||!cached.body||typeof cached.body.getReader!=='function'||typeof ReadableStream==='undefined'){
    return rangeBuffered(cached,req);
  }
  var m=/^bytes=(\d*)-(\d*)$/i.exec(String(range).trim());
  if(!m||(m[1]===''&&m[2]===''))return new Response(cached.body,{status:200,headers:baseHeaders(cached.headers,total)});
  var start,end;
  if(m[1]===''){
    var suffix=parseInt(m[2],10);
    if(!isFinite(suffix)||suffix<=0)return rangeNotSatisfiable(cached,total);
    start=Math.max(0,total-suffix);end=total-1;
  }else{
    start=parseInt(m[1],10);
    end=m[2]===''?total-1:Math.min(total-1,parseInt(m[2],10));
    if(!isFinite(start)||!isFinite(end)||start>end||start>=total)return rangeNotSatisfiable(cached,total);
  }
  var headers=baseHeaders(cached.headers,total);
  headers.set('Content-Range','bytes '+start+'-'+end+'/'+total);
  headers.set('Content-Length',String(end-start+1));
  var reader=cached.body.getReader();
  var pos=0,finished=false;
  var stream=new ReadableStream({
    pull:async function(controller){
      try{
        while(!finished){
          var r=await reader.read();
          if(r.done){finished=true;controller.close();return;}
          var chunk=r.value,len=chunk.byteLength,from=pos,to=pos+len;
          pos=to;
          if(to<=start)continue;
          var a=Math.max(0,start-from),b=Math.min(len,end-from+1);
          if(b>a)controller.enqueue(chunk.subarray(a,b));
          if(pos>end){finished=true;try{reader.cancel();}catch(e){}controller.close();}
          return;
        }
      }catch(e){finished=true;try{controller.error(e);}catch(_){}}
    },
    cancel:function(){finished=true;try{reader.cancel();}catch(e){}}
  },{highWaterMark:1});
  return new Response(stream,{status:206,statusText:'Partial Content',headers:headers});
}
async function rangeBuffered(cached,req){
  var range=req.headers.get('range');
  var buf;
  try{buf=await cached.arrayBuffer();}catch(e){return cached;}
  var total=buf.byteLength;
  var m=/^bytes=(\d*)-(\d*)$/i.exec(String(range||'').trim());
  if(!m||(m[1]===''&&m[2]===''))return new Response(buf,{status:200,headers:baseHeaders(cached.headers,total)});
  var start,end;
  if(m[1]===''){
    var suffix=parseInt(m[2],10);
    if(!isFinite(suffix)||suffix<=0)return rangeNotSatisfiable(cached,total);
    start=Math.max(0,total-suffix);end=total-1;
  }else{
    start=parseInt(m[1],10);
    end=m[2]===''?total-1:Math.min(total-1,parseInt(m[2],10));
    if(!isFinite(start)||!isFinite(end)||start>end||start>=total)return rangeNotSatisfiable(cached,total);
  }
  var slice=buf.slice(start,end+1);
  var headers=baseHeaders(cached.headers,total);
  headers.set('Content-Range','bytes '+start+'-'+end+'/'+total);
  headers.set('Content-Length',String(slice.byteLength));
  return new Response(slice,{status:206,statusText:'Partial Content',headers:headers});
}
function baseHeaders(src,total){
  var h=new Headers();
  h.set('Content-Type',src.get('content-type')||'application/octet-stream');
  h.set('Accept-Ranges','bytes');
  h.set('Content-Length',String(total));
  var sha=src.get('x-dumb-sha256');if(sha)h.set('X-DUMB-Sha256',sha);
  var rel=src.get('x-dumb-release');if(rel)h.set('X-DUMB-Release',rel);
  return h;
}
function rangeNotSatisfiable(cached,total){
  var h=new Headers();
  h.set('Content-Type',cached.headers.get('content-type')||'application/octet-stream');
  h.set('Content-Range','bytes */'+total);
  return new Response(null,{status:416,statusText:'Range Not Satisfiable',headers:h});
}

// ---- asset serving ---------------------------------------------------------
async function serveFromCache(releaseId,path,req){
  if(!releaseId)return null;
  var cache;
  try{cache=await caches.open(cacheNameFor(releaseId));}catch(e){return null;}
  var hit;
  try{hit=await cache.match(assetKey(releaseId,path));}catch(e){hit=null;}
  if(!hit)return null;
  if(req.method==='HEAD')return new Response(null,{status:200,headers:hit.headers});
  if(req.headers.get('range'))return rangeResponse(hit,req);
  return hit;
}
async function fetchFromRepo(path,req){
  var url;
  try{url=new URL(encodePath(path),REPO_ROOT).href;}catch(e){return null;}
  try{
    var opts={credentials:'same-origin',cache:'no-store'};
    var r=await fetch(url,opts);
    if(!r)return null;
    return r;
  }catch(e){return null;}
}
function releaseForClient(clientId){
  if(clientId&&clientReleases.has(clientId))return clientReleases.get(clientId);
  return null;
}
function rememberClient(clientId,releaseId){
  if(!clientId||!releaseId)return;
  clientReleases.set(clientId,releaseId);
  if(clientReleases.size>96){var first=clientReleases.keys().next();if(!first.done)clientReleases.delete(first.value);}
}

// ---- shell precache (stable PWA files only) --------------------------------
async function precacheShell(){
  var cache=await caches.open(SHELL_CACHE);
  for(var i=0;i<SHELL_FILES.length;i++){
    var rel=SHELL_FILES[i];
    try{
      var url=new URL(rel,PWA_ROOT).href;
      var r=await fetch(url,{cache:'reload',credentials:'same-origin'});
      if(r&&r.ok)await cache.put(url,r);
    }catch(e){}
  }
}
async function cleanupOwnCaches(){
  var meta=await readMeta(true);
  var keep={};
  keep[SHELL_CACHE]=true;keep[META_CACHE]=true;
  if(meta.activeRelease)keep[cacheNameFor(meta.activeRelease)]=true;
  if(meta.previousRelease)keep[cacheNameFor(meta.previousRelease)]=true;
  (meta.staged||[]).forEach(function(s){if(s&&s.id)keep[cacheNameFor(s.id)]=true;});
  try{
    var names=await caches.keys();
    for(var i=0;i<names.length;i++){
      var n=names[i];
      if(String(n).indexOf(PREFIX)!==0)continue;       // never touch caches of other apps/playtests
      if(n.indexOf(ASSET_PREFIX)===0&&!keep[n])await caches.delete(n);
      else if(n.indexOf('dumb-pwa-shell-')===0&&!keep[n])await caches.delete(n);
    }
  }catch(e){}
}

// ---- fetch handling --------------------------------------------------------
async function handleInfra(req,url,path,event){
  if(path==='sw.js'){try{return await fetch(req);}catch(e){return errorResponse(503,'Service worker unavailable offline.');}}
  var cache=await caches.open(SHELL_CACHE);
  var real=new URL(path===''?'index.html':path,PWA_ROOT).href;
  if(path==='releases.json'){
    try{
      var fresh=await fetch(new URL(real,self.location.href).href,{cache:'no-store',credentials:'same-origin'});
      if(fresh&&fresh.ok)return fresh;
    }catch(e){}
    var cr=await cache.match(real);
    if(cr)return cr;
    return errorResponse(503,'Release manifest unavailable.');
  }
  var hit=await cache.match(real);
  if(hit&&req.method!=='HEAD')return hit;
  if(hit&&req.method==='HEAD')return new Response(null,{status:200,headers:hit.headers});
  try{
    var r=await fetch(req);
    if(r&&r.ok){try{await cache.put(real,r.clone());}catch(e){}return r;}
  }catch(e){}
  if(req.mode==='navigate'||path==='index.html')return offlinePage('OFFLINE','The application start page is not cached yet. Connect to the internet and reload.');
  return errorResponse(503,'Offline.');
}
async function handleNet(info){
  var url;
  try{url=new URL(encodePath(info.path),REPO_ROOT).href;}catch(e){return errorResponse(400,'Bad asset path.');}
  try{
    var r=await fetch(url,{cache:'reload',credentials:'same-origin'});
    if(!r)return errorResponse(503,'No response.');
    return r;
  }catch(e){return errorResponse(503,'Network unavailable.');}
}
async function handleAssetRequest(req,path,event,isNavigation){
  var meta=await readMeta(isNavigation);
  var releaseId=null;
  if(isNavigation){
    releaseId=meta.activeRelease||null;
    rememberClient(event.resultingClientId||event.clientId,releaseId);
  }else{
    releaseId=releaseForClient(event.clientId)||meta.activeRelease||null;
  }
  if(releaseId){
    var hit=await serveFromCache(releaseId,path,req);
    if(hit)return hit;
  }
  // Cache miss: online fallback to the repository file (never cached ad hoc,
  // never taken from another release's cache).
  if(!isNavigation||req.method==='GET'){
    var net=await fetchFromRepo(path,req);
    if(net&&net.ok)return net;
  }
  if(isNavigation)return offlinePage('CONTENT NOT AVAILABLE OFFLINE','This part of the campaign has not been downloaded and verified for offline use. Connect to the internet, open Application Management and download or repair offline content.');
  return errorResponse(503,'Asset not available offline: '+path);
}
async function handleFetch(event){
  var req=event.request;
  var url;
  try{url=new URL(req.url);}catch(e){return; }
  if(url.origin!==PWA_ROOT.origin)return;
  var info=logicalFromUrl(url);
  if(info.kind==='other')return;
  if(info.kind==='net'){event.respondWith(handleNet(info));return;}
  if(info.kind==='infra'){event.respondWith(handleInfra(req,url,info.path,event));return;}
  if(info.kind==='run'){
    var isNav=req.mode==='navigate';
    if(!info.path){event.respondWith(offlinePage('NO ENTRY','The campaign entry path is invalid.'));return;}
    event.respondWith(handleAssetRequest(req,info.path,event,isNav));return;
  }
  // 'virtual' (/pwa/<name>) and 'repo' (/DUMB/<path>) asset requests made by a
  // controlled app window. Uncached files (not part of any release) pass
  // through to the network and are not stored.
  event.respondWith(handleAssetRequest(req,info.path,event,false));
}
self.addEventListener('fetch',function(event){
  var req=event.request;
  if(req.method!=='GET'&&req.method!=='HEAD')return;
  handleFetch(event);
});

// ---- lifecycle -------------------------------------------------------------
self.addEventListener('install',function(event){
  event.waitUntil(precacheShell());
  // No skipWaiting() here: the boot page requests activation for the first
  // install; later worker updates wait for an explicit safe restart.
});
self.addEventListener('activate',function(event){
  event.waitUntil(cleanupOwnCaches());
});

// ---- messages --------------------------------------------------------------
self.addEventListener('message',function(event){
  var msg=event.data||{};
  var port=event.ports&&event.ports[0];
  function reply(d){if(port){try{port.postMessage(d);}catch(e){}}}
  if(msg.type==='FB016_SKIP_WAITING'){
    if(msg.safe===true){
      memoMeta=null;
      // Activation is only allowed after the caller confirms a safe point. The
      // boot page passes reason 'first-install-no-game' when no game exists
      // and no controller has been set yet; only then may the worker also
      // claim the uncontrolled boot page so the run/ navigation is handled.
      var firstInstall=msg.reason==='first-install-no-game';
      self.skipWaiting();
      if(firstInstall&&self.clients&&typeof self.clients.claim==='function'){try{self.clients.claim();}catch(e){}}
      reply({ok:true,swVersion:SW_VERSION,claimed:firstInstall});
    }
    else reply({ok:false,reason:'safe-point-confirmation-required'});
    return;
  }
  if(msg.type==='FB016_META_CHANGED'){
    memoMeta=null;
    if(event.waitUntil)event.waitUntil(cleanupOwnCaches());
    reply({ok:true});
    return;
  }
  if(msg.type==='FB016_PING'){reply({ok:true,swVersion:SW_VERSION});return;}
  if(msg.type==='FB016_STATUS'){
    if(event.waitUntil)event.waitUntil((async function(){
      var meta=await readMeta(true);
      var names=[];
      try{
        var all=await caches.keys();
        for(var i=0;i<all.length;i++){
          var n=all[i];if(String(n).indexOf(PREFIX)!==0)continue;
          var c=await caches.open(n);
          var keys=await c.keys();
          names.push({name:n,entries:keys.length});
        }
      }catch(e){}
      reply({ok:true,swVersion:SW_VERSION,scope:self.registration.scope,activeRelease:meta.activeRelease,previousRelease:meta.previousRelease,staged:(meta.staged||[]).map(function(s){return s.id;}),caches:names,clients:clientReleases.size});
    })());
    return;
  }
  reply({ok:false,reason:'unknown-message'});
});
