/* FB-016 D.U.M.B. standalone PWA release helper v1.
 *
 * Shared by the PWA boot page, the campaign shell inside /DUMB/pwa/run/ and
 * the browser playtest page. Pure data + URL + cache + hashing helpers; it
 * never starts gameplay and never changes approved files. All paths work under
 * the GitHub Pages repository subdirectory (/DUMB/) and are derived from the
 * page location, never from a domain root.
 *
 * API: window.FreebuffFB016Release { version, APP_ID, PWA_DIR, KEYS, CACHE,
 *   MIME, pwaRoot(), repoRoot(), isPwaScope(), isRunScope(), isControlled(),
 *   normalizePath(), encodePath(), url helpers, assetKey(), metaKey(),
 *   netUrl(), runUrl(), bootUrl(), shellUrl(), cacheNameFor(),
 *   mimeFor(), normalizeRelease(), loadState(), saveState(), updateState(),
 *   readMeta(), writeMeta(), defaultMeta(), sha256Hex(), verifyAssetResponse(),
 *   buildCachedResponse(), fetchWithTimeout(), formatBytes(), formatTime(),
 *   recordError(), isStandalone(), isIOS(), isSafari() }
 */
(function(root){
'use strict';
if(root.FreebuffFB016Release&&root.FreebuffFB016Release.version>=1)return;
var VERSION=1;
var APP_ID='dumb-pwa';
var PWA_DIR='pwa/';
var FB='FB-016';
var SCHEMA_RELEASES='DUMB-PWA-RELEASES';
var SCHEMA_META='DUMB-PWA-META';
var SCHEMA_STATE='DUMB-PWA-STATE';
var KEYS={state:'dumb_pwa_state_v1',recovery:'dumb_pwa_recovery_v1'};
var CACHE={shell:'dumb-pwa-shell-v1',meta:'dumb-pwa-meta-v1',assetPrefix:'dumb-pwa-asset-',prefix:'dumb-pwa-'};
var MIME={html:'text/html; charset=utf-8',htm:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',
  json:'application/json; charset=utf-8',webmanifest:'application/manifest+json; charset=utf-8',css:'text/css; charset=utf-8',
  mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',mp4:'video/mp4',ogg:'audio/ogg',webm:'video/webm',
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',ico:'image/x-icon',woff2:'font/woff2',txt:'text/plain; charset=utf-8'};
var memState=null;

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function clone(v){try{return JSON.parse(JSON.stringify(v));}catch(e){return null;}}
function now(){return Date.now();}

function pwaRoot(){
  try{
    var p=String(location.pathname||'/');
    var m=/^(.*\/)pwa\/(?:run\/)?/.exec(p);
    if(m)return location.origin+m[1]+PWA_DIR;
    var dir=p.replace(/[^\/]*$/,'');
    return location.origin+dir+PWA_DIR;
  }catch(e){return null;}
}
function repoRoot(){try{return new URL('../',pwaRoot()).href;}catch(e){return null;}}
function pwaPathname(){try{return new URL(pwaRoot()).pathname;}catch(e){return '/';}}
function isPwaScope(){try{return String(location.pathname||'').indexOf(pwaPathname())===0;}catch(e){return false;}}
function isRunScope(){try{return String(location.pathname||'').indexOf(pwaPathname()+'run/')===0;}catch(e){return false;}}
function isControlled(){try{return !!(root.navigator&&navigator.serviceWorker&&navigator.serviceWorker.controller);}catch(e){return false;}}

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
function shellUrl(rel){try{return new URL(String(rel||''),pwaRoot()).href;}catch(e){return null;}}
function repoUrl(rel){try{return new URL(encodePath(rel),repoRoot()).href;}catch(e){return null;}}
function netUrl(logical){
  try{
    var p=normalizePath(logical);
    if(isControlled())return pwaRoot()+'__net__/'+encodePath(p);
    return repoRoot()+encodePath(p);
  }catch(e){return null;}
}
function runUrl(entry){try{return new URL('run/'+String(entry||'index.html'),pwaRoot()).href;}catch(e){return null;}}
function bootUrl(){try{return pwaRoot();}catch(e){return null;}}
function cacheNameFor(releaseId){return CACHE.assetPrefix+String(releaseId||'unknown');}
function assetKey(releaseId,path){return pwaRoot()+'__asset__/'+encodeURIComponent(String(releaseId))+'/'+encodePath(path);}
function metaKey(){return pwaRoot()+'__meta__/releases';}
function mimeFor(path){
  var m=/\.([a-z0-9]+)(?:[?#].*)?$/i.exec(String(path||''));
  return (m&&MIME[m[1].toLowerCase()])||'application/octet-stream';
}
function formatBytes(n){
  n=Number(n);if(!isFinite(n)||n<0)return '0 B';
  if(n<1024)return Math.round(n)+' B';
  if(n<1048576)return (n/1024).toFixed(1)+' KB';
  if(n<1073741824)return (n/1048576).toFixed(1)+' MB';
  return (n/1073741824).toFixed(2)+' GB';
}
function formatTime(ms){try{return new Date(ms).toLocaleString();}catch(e){return String(ms);}}

// ---- environment detection -------------------------------------------------
function isStandalone(){
  try{
    if(root.navigator&&root.navigator.standalone===true)return true;
    if(root.matchMedia&&root.matchMedia('(display-mode: standalone)').matches)return true;
    if(root.matchMedia&&root.matchMedia('(display-mode: fullscreen)').matches)return true;
  }catch(e){}
  return false;
}
function isIOS(){
  try{
    if(/iPad|iPhone|iPod/.test(String(navigator.platform||'')))return true;
    if(/iPad|iPhone|iPod/.test(String(navigator.userAgent||'')))return true;
    if(navigator.platform==='MacIntel'&&Number(navigator.maxTouchPoints)>1)return true;
  }catch(e){}
  return false;
}
function isSafari(){
  try{
    var ua=String(navigator.userAgent||'');
    if(!/Safari\//.test(ua))return false;
    if(/CriOS|FxiOS|EdgiOS|OPiOS|Chrome\/|Chromium\/|Android/.test(ua))return false;
    return true;
  }catch(e){return false;}
}

// ---- persisted PWA state (separate from save / settings / progress) --------
function defaultState(){
  return {schema:SCHEMA_STATE,schemaVersion:1,
    ui:{installHintDismissed:false,installHintDismissedAt:0},
    download:null,pendingUpdate:null,update:null,
    lastUpdate:null,lastActivation:null,lastRecovery:null,lastBackup:null,lastImport:null,
    lastBootAttempt:null,lastOfflineVerifiedAt:0,lastUpdateCheckAt:0,lastUpdateCheckResult:null,
    installedAt:0,errors:[]};
}
function loadState(){
  try{
    var raw=root.localStorage?root.localStorage.getItem(KEYS.state):null;
    if(raw){var d=JSON.parse(raw);if(isObj(d)&&d.schema===SCHEMA_STATE&&d.schemaVersion===1){var def=defaultState();Object.keys(def).forEach(function(k){if(d[k]===undefined)d[k]=def[k];});return d;}}
  }catch(e){}
  if(memState)return clone(memState);
  return defaultState();
}
function saveState(s){
  try{s.schema=SCHEMA_STATE;s.schemaVersion=1;root.localStorage.setItem(KEYS.state,JSON.stringify(s));}
  catch(e){memState=clone(s);}
  return s;
}
function updateState(fn){
  var s=loadState();
  try{if(typeof fn==='function')fn(s);}catch(e){}
  return saveState(s);
}
function recordError(where,err){
  var msg=String(err&&err.message||err||'error');
  try{
    updateState(function(s){
      if(!Array.isArray(s.errors))s.errors=[];
      s.errors.push({at:now(),where:String(where||'pwa'),message:msg.slice(0,240)});
      if(s.errors.length>14)s.errors=s.errors.slice(-14);
    });
  }catch(e){}
  try{console.warn('[FB-016] '+where+': '+msg);}catch(e){}
  return msg;
}

// ---- shared release metadata stored in the app-private meta cache ----------
function defaultMeta(){return {schema:SCHEMA_META,schemaVersion:1,appId:APP_ID,activeRelease:null,previousRelease:null,staged:[],updatedAt:0,activatedAt:0};}
function metaCacheAvailable(){try{return !!(root.caches&&root.caches.open);}catch(e){return false;}}
async function readMeta(){
  try{
    if(!metaCacheAvailable())return defaultMeta();
    var c=await caches.open(CACHE.meta);
    var r=await c.match(metaKey());
    if(!r)return defaultMeta();
    var d=await r.json();
    if(!isObj(d)||d.schema!==SCHEMA_META||d.schemaVersion!==1)return defaultMeta();
    var def=defaultMeta();Object.keys(def).forEach(function(k){if(d[k]===undefined)d[k]=def[k];});
    if(!Array.isArray(d.staged))d.staged=[];
    return d;
  }catch(e){return defaultMeta();}
}
async function writeMeta(meta){
  try{
    if(!metaCacheAvailable())return {ok:false,reason:'cache-unavailable'};
    meta=Object.assign(defaultMeta(),meta||{});
    meta.schema=SCHEMA_META;meta.schemaVersion=1;meta.appId=APP_ID;meta.updatedAt=now();
    if(!Array.isArray(meta.staged))meta.staged=[];
    var c=await caches.open(CACHE.meta);
    await c.put(metaKey(),new Response(JSON.stringify(meta),{status:200,headers:{'Content-Type':'application/json; charset=utf-8'}}));
    return {ok:true,meta:meta};
  }catch(e){return {ok:false,reason:String(e&&e.name==='QuotaExceededError'?'quota':(e&&e.message||e))};}
}
function notifySW(msg){
  try{
    var sw=root.navigator&&navigator.serviceWorker;
    if(!sw)return false;
    var targets=[];
    if(sw.controller)targets.push(sw.controller);
    if(sw.registration){if(sw.registration.waiting&&targets.indexOf(sw.registration.waiting)<0)targets.push(sw.registration.waiting);if(sw.registration.active&&targets.indexOf(sw.registration.active)<0)targets.push(sw.registration.active);}
    targets.forEach(function(t){try{t.postMessage(msg);}catch(e){}});
    return targets.length>0;
  }catch(e){return false;}
}

// ---- SHA-256 (WebCrypto with a compact pure-JS fallback) -------------------
function toBytes(input){
  if(input instanceof ArrayBuffer)return new Uint8Array(input);
  if(input&&input.buffer instanceof ArrayBuffer)return new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
  if(typeof input==='string'){
    if(root.TextEncoder)return new TextEncoder().encode(input);
    var out=[];for(var i=0;i<input.length;i++){var c=input.charCodeAt(i);if(c<128)out.push(c);else if(c<2048){out.push(192|(c>>6),128|(c&63));}else{out.push(224|(c>>12),128|((c>>6)&63),128|(c&63));}}
    return new Uint8Array(out);
  }
  return new Uint8Array(0);
}
function bytesToHex(b){var s='';for(var i=0;i<b.length;i++)s+=(b[i]<16?'0':'')+b[i].toString(16);return s;}
function sha256Fallback(bytes){
  var K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  var H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  var l=bytes.length,bitLen=l*8,total=(((l+9+63)>>6)<<6),m=new Uint8Array(total);m.set(bytes);m[l]=0x80;
  var dv=new DataView(m.buffer);dv.setUint32(total-8,Math.floor(bitLen/4294967296));dv.setUint32(total-4,bitLen>>>0);
  var W=new Uint32Array(64);
  function rr(x,n){return (x>>>n)|(x<<(32-n));}
  for(var off=0;off<total;off+=64){
    for(var i=0;i<16;i++)W[i]=dv.getUint32(off+i*4);
    for(i=16;i<64;i++){var s0=rr(W[i-15],7)^rr(W[i-15],18)^(W[i-15]>>>3);var s1=rr(W[i-2],17)^rr(W[i-2],19)^(W[i-2]>>>10);W[i]=(W[i-16]+s0+W[i-7]+s1)>>>0;}
    var a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
    for(i=0;i<64;i++){
      var S1=rr(e,6)^rr(e,11)^rr(e,25),ch=(e&f)^((~e)&g),t1=(h+S1+ch+K[i]+W[i])>>>0;
      var S0=rr(a,2)^rr(a,13)^rr(a,22),maj=(a&b)^(a&c)^(b&c),t2=(S0+maj)>>>0;
      h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
    }
    H[0]=(H[0]+a)>>>0;H[1]=(H[1]+b)>>>0;H[2]=(H[2]+c)>>>0;H[3]=(H[3]+d)>>>0;H[4]=(H[4]+e)>>>0;H[5]=(H[5]+f)>>>0;H[6]=(H[6]+g)>>>0;H[7]=(H[7]+h)>>>0;
  }
  var out=new Uint8Array(32);var od=new DataView(out.buffer);for(var k=0;k<8;k++)od.setUint32(k*4,H[k]);
  return bytesToHex(out);
}
async function sha256Hex(input){
  var bytes=toBytes(input);
  try{
    if(root.crypto&&root.crypto.subtle&&typeof root.crypto.subtle.digest==='function'){
      var d=await root.crypto.subtle.digest('SHA-256',bytes);
      return bytesToHex(new Uint8Array(d));
    }
  }catch(e){}
  return sha256Fallback(bytes);
}

// ---- asset download verification + cache entry construction ----------------
async function verifyAssetResponse(releaseId,asset,response){
  if(!asset||typeof asset.path!=='string'||!asset.path)return {ok:false,reason:'invalid-asset'};
  if(!response)return {ok:false,reason:'no-response'};
  if(!response.ok)return {ok:false,reason:'http-'+response.status};
  var ct=String(response.headers.get('content-type')||'').toLowerCase();
  var isHtml=/\.html?$/i.test(asset.path);
  if(!isHtml&&/text\/html|application\/xhtml/.test(ct))return {ok:false,reason:'html-instead-of-asset'};
  var buf;
  try{buf=await response.arrayBuffer();}catch(e){return {ok:false,reason:'body-read-failed'};}
  if(buf.byteLength!==asset.bytes)return {ok:false,reason:'size-mismatch:'+buf.byteLength+'/'+asset.bytes};
  var sha;
  try{sha=await sha256Hex(buf);}catch(e){return {ok:false,reason:'hash-failed'};}
  if(sha!==asset.sha256)return {ok:false,reason:'hash-mismatch'};
  return {ok:true,buffer:buf,sha256:sha,bytes:buf.byteLength};
}
function buildCachedResponse(releaseId,asset,buffer){
  return new Response(buffer,{status:200,statusText:'OK',headers:{
    'Content-Type':mimeFor(asset.path),
    'Content-Length':String(buffer.byteLength),
    'X-DUMB-Release':String(releaseId),
    'X-DUMB-Sha256':String(asset.sha256),
    'X-DUMB-Bytes':String(asset.bytes)
  }});
}
function fetchWithTimeout(url,opts,ms){
  opts=opts||{};
  var timeout=Math.max(1000,Number(ms)||45000);
  var ctl=typeof AbortController!=='undefined'?new AbortController():null;
  var timer=0;
  if(ctl&&!opts.signal)opts=Object.assign({},opts,{signal:ctl.signal});
  var p=fetch(url,opts);
  if(!ctl)return p;
  return new Promise(function(resolve,reject){
    if(opts.signal&&opts.signal!==ctl.signal&&opts.signal.aborted){try{ctl.abort();}catch(e){}reject(Error('aborted'));return;}
    timer=setTimeout(function(){try{ctl.abort();}catch(e){}reject(Error('timeout'));},timeout);
    p.then(function(r){clearTimeout(timer);resolve(r);},function(e){clearTimeout(timer);reject(e);});
  });
}

root.FreebuffFB016Release={
  version:VERSION,FB:FB,APP_ID:APP_ID,PWA_DIR:PWA_DIR,
  SCHEMA_RELEASES:SCHEMA_RELEASES,SCHEMA_META:SCHEMA_META,SCHEMA_STATE:SCHEMA_STATE,
  KEYS:KEYS,CACHE:CACHE,MIME:MIME,
  pwaRoot:pwaRoot,repoRoot:repoRoot,pwaPathname:pwaPathname,isPwaScope:isPwaScope,isRunScope:isRunScope,isControlled:isControlled,
  normalizePath:normalizePath,encodePath:encodePath,shellUrl:shellUrl,repoUrl:repoUrl,netUrl:netUrl,runUrl:runUrl,bootUrl:bootUrl,
  cacheNameFor:cacheNameFor,assetKey:assetKey,metaKey:metaKey,mimeFor:mimeFor,
  formatBytes:formatBytes,formatTime:formatTime,isObj:isObj,clone:clone,
  isStandalone:isStandalone,isIOS:isIOS,isSafari:isSafari,
  defaultState:defaultState,loadState:loadState,saveState:saveState,updateState:updateState,recordError:recordError,
  defaultMeta:defaultMeta,readMeta:readMeta,writeMeta:writeMeta,notifySW:notifySW,
  sha256Hex:sha256Hex,verifyAssetResponse:verifyAssetResponse,buildCachedResponse:buildCachedResponse,fetchWithTimeout:fetchWithTimeout
};
})(typeof window!=='undefined'?window:globalThis);
