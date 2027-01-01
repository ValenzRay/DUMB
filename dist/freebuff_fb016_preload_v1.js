/* FB-016 D.U.M.B. synchronous-XHR preload bridge v1.
 *
 * The approved FB-015 page extension and the approved FB-008 B2 save bridge
 * read local source files with same-realm synchronous XMLHttpRequest. Service
 * workers do not intercept synchronous XHR in Chromium, so inside the
 * installed app (virtual /pwa/run/ paths) those reads would hit the static
 * host and return 404 - both online and offline.
 *
 * This bridge patches XMLHttpRequest inside the campaign shell window and the
 * gameplay stage frame so that synchronous GET requests for the few files the
 * approved code reads this way are answered from a verified preload bundle
 * the boot page copies out of the active release cache into sessionStorage
 * before it opens the shell. Nothing else is intercepted: async requests,
 * other methods, other URLs and non-PWA pages keep the native XHR.
 *
 * It never changes approved files and is active only under /pwa/run/. Outside
 * that path (the public browser playtest page) the native XHR is untouched.
 *
 * API: window.FreebuffFB016Preload { version, installed, hasPreload,
 *   install(win), files() }
 */
(function(root){
'use strict';
if(root.FreebuffFB016Preload&&root.FreebuffFB016Preload.version>=1)return;
var VERSION=1;
var KEY='__fb016_preload_v1';
var files=null;
try{
  if(/\/pwa\/run\//.test(String(location.pathname||''))){
    var raw=root.sessionStorage?root.sessionStorage.getItem(KEY):null;
    if(raw){
      var pack=JSON.parse(raw);
      if(pack&&pack.files&&typeof pack.files==='object')files=pack.files;
    }
  }
}catch(e){files=null;}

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
var installed=files?patchWindow(root):false;
function install(win){
  try{
    if(!win||win===root)return !!installed||patchWindow(root);
    return patchWindow(win);
  }catch(e){return false;}
}
root.FreebuffFB016Preload={version:VERSION,installed:installed,hasPreload:!!files,install:install,files:function(){return files?Object.keys(files):[];}};
})(typeof window!=='undefined'?window:globalThis);
