/* FB-016D D.U.M.B. synchronous-XHR preload bridge v2.
 *
 * FB-016D copy of freebuff_fb016_preload_v1.js (v1 stays unchanged for every
 * earlier release entry). The only addition is ensure(win):
 *
 *   The approved FB-015 page extension and the approved FB-008 B2 save bridge
 *   read local source files with same-realm synchronous XMLHttpRequest. Service
 *   workers do not intercept synchronous XHR in Chromium, so inside the
 *   installed app (virtual /pwa/run/ paths) those reads would hit the static
 *   host and return 404 - both online and offline.
 *
 *   v1 answers those reads from a bundle the boot page placed in
 *   sessionStorage before opening the shell. If that bundle is missing (for
 *   example a release was started from a recovery path that did not prepare
 *   it), v1 leaves the native XHR untouched and the B2 save bridge cannot
 *   initialize. ensure(win) rebuilds the bundle from the verified active
 *   release cache (Cache Storage) or, as a last resort, from the same /run/
 *   URLs the scripts use, then patches the shell window and the requested
 *   window (the B2 gameplay frame). It performs one bounded read - no polling,
 *   no timers - and is a no-op outside /pwa/run/.
 *
 * The bridge still never changes approved files. Outside /pwa/run/ (the
 * public browser playtest page) native XHR is untouched.
 *
 * API: window.FreebuffFB016Preload { version, installed, hasPreload,
 *   install(win), ensure(win), files(), releaseId() }
 */
(function(root){
'use strict';
if(root.FreebuffFB016Preload&&root.FreebuffFB016Preload.version>=2)return;
var VERSION=2;
var KEY='__fb016_preload_v1';
var PRELOAD_FILES=['freebuff_audio_manager_v1.js','freebuff_audio_probe_v1.js','freebuff_audio_adapter_b1_v1.js','freebuff_audio_adapter_b2_v1.js','freebuff_fb015_acoustic_test_v1.js','frank_hud_v81_checkpoint_bridge.js'];
var META_CACHE='dumb-pwa-meta-v1',ASSET_PREFIX='dumb-pwa-asset-';
var files=null,bundleRelease=null;

function inRunScope(win){
  try{return /\/pwa\/run\//.test(String(win&&win.location&&win.location.pathname||''));}catch(e){return false;}
}
function readStored(){
  try{
    if(!inRunScope(root))return;
    var raw=root.sessionStorage?root.sessionStorage.getItem(KEY):null;
    if(raw){
      var pack=JSON.parse(raw);
      if(pack&&pack.files&&typeof pack.files==='object'){files=pack.files;bundleRelease=pack.releaseId?String(pack.releaseId):null;}
    }
  }catch(e){files=null;bundleRelease=null;}
}
readStored();

function runPrefixOf(win){
  var p=String(win.location.pathname||'');
  if(!/\/pwa\/run\//.test(p))return null;
  return p.replace(/\/run\/.*$/,'/')+'run/';
}
function logicalFor(win,absUrl){
  try{
    if(!files)return null;
    var pre=runPrefixOf(win);
    if(!pre)return null;
    var u=new URL(String(absUrl),win.document.baseURI);
    if(u.origin!==win.location.origin)return null;
    if(u.pathname.indexOf(pre)!==0)return null;
    var rest=u.pathname.slice(pre.length);
    try{rest=rest.split('/').map(decodeURIComponent).join('/');}catch(e){}
    if(Object.prototype.hasOwnProperty.call(files,rest))return rest;
    var base=rest.replace(/^.*\//,'');
    if(Object.prototype.hasOwnProperty.call(files,base))return base;
  }catch(e){}
  return null;
}
function applyFake(xhr,text,url){
  function ro(name,val){try{Object.defineProperty(xhr,name,{configurable:true,get:function(){return val;}});}catch(e){}}
  ro('readyState',4);ro('status',200);ro('statusText','OK');
  ro('responseText',text);ro('response',text);ro('responseURL',String(url||''));ro('responseXML',null);
  try{
    xhr.getResponseHeader=function(n){
      n=String(n||'').toLowerCase();
      if(n==='content-type')return 'text/javascript; charset=utf-8';
      if(n==='content-length')return String(text.length);
      if(n==='x-dumb-preload')return '1';
      return null;
    };
    xhr.getAllResponseHeaders=function(){return 'content-type: text/javascript; charset=utf-8\r\nx-dumb-preload: 1\r\n';};
  }catch(e){}
  try{if(typeof xhr.onreadystatechange==='function'){var cb=xhr.onreadystatechange;setTimeout(function(){try{cb.call(xhr);}catch(e){}},0);}}catch(e){}
  try{if(typeof xhr.onload==='function'){var lb=xhr.onload;setTimeout(function(){try{lb.call(xhr);}catch(e){}},0);}}catch(e){}
}
function patchWindow(win){
  try{
    if(!win||!files)return false;
    if(runPrefixOf(win)===null)return false;
    var X=win.XMLHttpRequest;
    if(!X||!X.prototype)return false;
    var proto=X.prototype;
    if(proto.__fb016Patched)return true;
    var origOpen=proto.open,origSend=proto.send;
    proto.open=function(method,url,async){
      try{
        this.__fb016Sync=null;this.__fb016Url=null;
        if(String(method||'GET').toUpperCase()==='GET'&&async===false){
          var lg=logicalFor(win,url);
          if(lg){
            this.__fb016Sync={path:lg};
            try{this.__fb016Url=new URL(String(url),win.document.baseURI).href;}catch(e){this.__fb016Url='';}
            return;
          }
        }
      }catch(e){}
      return origOpen.apply(this,arguments);
    };
    proto.send=function(){
      var f=this.__fb016Sync;
      if(f){this.__fb016Sync=null;applyFake(this,String(files[f.path]),this.__fb016Url);return;}
      return origSend.apply(this,arguments);
    };
    proto.__fb016Patched=true;
    return true;
  }catch(e){return false;}
}
function rootPatched(){
  try{
    if(!files||!inRunScope(root))return false;
    return patchWindow(root);
  }catch(e){return false;}
}
var installed=rootPatched();

// ---- FB-016D: rebuild a missing/stale bundle from the verified release ------
function pwaRootHref(){
  try{return new URL('../',root.location.href).href;}catch(e){return null;}
}
async function readActiveReleaseId(){
  try{
    if(typeof caches==='undefined'||typeof caches.open!=='function')return null;
    var rootHref=pwaRootHref();if(!rootHref)return null;
    var cache=await caches.open(META_CACHE);
    var hit=await cache.match(new URL('__meta__/releases',rootHref).href);
    if(!hit)return null;
    var meta=await hit.json();
    if(meta&&meta.schema&&meta.schema!=='DUMB-PWA-META')return null;
    if(meta&&typeof meta.activeRelease==='string'&&meta.activeRelease)return meta.activeRelease;
  }catch(e){}
  return null;
}
async function readFromCache(releaseId){
  try{
    if(!releaseId||typeof caches==='undefined'||typeof caches.open!=='function')return null;
    var rootHref=pwaRootHref();if(!rootHref)return null;
    var cache=await caches.open(ASSET_PREFIX+releaseId),out={};
    for(var i=0;i<PRELOAD_FILES.length;i++){
      var n=PRELOAD_FILES[i];
      var key=rootHref+'__asset__/'+encodeURIComponent(releaseId)+'/'+encodeURIComponent(n);
      var hit=await cache.match(key);
      if(!hit)return null;
      out[n]=await hit.text();
    }
    return {files:out,releaseId:releaseId};
  }catch(e){return null;}
}
async function readFromRunUrls(){
  try{
    if(typeof fetch!=='function')return null;
    var out={};
    for(var i=0;i<PRELOAD_FILES.length;i++){
      var n=PRELOAD_FILES[i];
      var r=await fetch(new URL(n,root.location.href).href,{cache:'no-store',credentials:'same-origin'});
      if(!r||!r.ok)return null;
      out[n]=await r.text();
    }
    return {files:out,releaseId:null};
  }catch(e){return null;}
}
function setBundle(list,releaseId){
  files=list;bundleRelease=releaseId||null;
  try{root.sessionStorage.setItem(KEY,JSON.stringify({releaseId:bundleRelease,at:Date.now(),files:files}));}catch(e){}
  installed=rootPatched()||installed;
}
var ensureInFlight=null;
function ensure(win){
  if(!inRunScope(root))return Promise.resolve(false);
  if(!ensureInFlight){
    ensureInFlight=(async function(){
      try{
        var activeId=await readActiveReleaseId();
        if(files&&(!activeId||!bundleRelease||bundleRelease===activeId))return true;
        var loaded=null;
        if(activeId)loaded=await readFromCache(activeId);
        if(!loaded)loaded=await readFromRunUrls();
        if(!loaded||!loaded.files)return false;
        setBundle(loaded.files,loaded.releaseId||activeId||null);
        return true;
      }catch(e){return false;}
    })().then(function(ok){ensureInFlight=null;return !!ok;},function(){ensureInFlight=null;return false;});
  }
  return ensureInFlight.then(function(ok){
    if(ok&&win){try{patchWindow(win);}catch(e){}}
    return !!ok;
  });
}

root.FreebuffFB016Preload={
  version:VERSION,
  get installed(){return !!installed;},
  get hasPreload(){return !!files;},
  install:function(win){
    try{
      if(!win||win===root)return !!installed||rootPatched();
      return patchWindow(win);
    }catch(e){return false;}
  },
  ensure:ensure,
  files:function(){return files?Object.keys(files):[];},
  releaseId:function(){return bundleRelease;}
};
if(!files){try{ensure(null);}catch(e){}}
})(typeof window!=='undefined'?window:globalThis);
