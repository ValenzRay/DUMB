/* FB-010 Freebuff objective notification HUD v1 (core, sublevel-independent).
 * Shows brief, unobtrusive, non-interactive notifications for objective events:
 *   NEW OBJECTIVE / OPTIONAL OBJECTIVE / OBJECTIVE UPDATED / OBJECTIVE COMPLETE
 * with the objective title beneath the category.
 *
 * Behaviour
 *   - One toast at a time; close events wait in a short queue (no overlap/flood).
 *   - Visible for displayMs (default 3000 ms), then a short CSS opacity fade
 *     (fadeMs, default 350 ms) and automatic removal. Never pauses gameplay,
 *     never needs a tap, never leaves permanent text on the gameplay HUD.
 *   - Duplicate notifications (same kind + objective id within dedupeMs) are
 *     suppressed; the engine already emits once per real state transition.
 *   - opts.isSuppressed() true (cinematic, dialogue, reading, interface open):
 *     new toasts wait in the queue; a visible toast is removed at once. Queued
 *     toasts are shown in order when gameplay is visible again.
 *   - clear() drops the visible toast and the queue (checkpoint restore).
 *   - No sound is played. setAudioHook(fn) is the documented optional audio
 *     integration hook: fn({kind, category, objectiveId, title}) is called when
 *     a toast actually appears. Default: no hook, no sound.
 *
 * Placement: top centre, clear of the minimap / PAUSE anchor, crosshair,
 * status bar and touch sticks in landscape; below the minimap in portrait.
 *
 * API (window.FreebuffObjectiveHud):
 *   install(opts) -> controller, active() -> controller|null, clear(), status(),
 *   setAudioHook(fn|null)
 *   opts: {engine, win, isSuppressed, displayMs, fadeMs, dedupeMs, maxQueue, audioHook}
 *   controller: enqueue(notification), clear(), destroy(), status()
 */
(function(root){
'use strict';
if(root.FreebuffObjectiveHud)return;
var VERSION=1;
var CSS=[
'#fbobj-hud{position:fixed;z-index:9;top:calc(env(safe-area-inset-top,0px) + 38px);left:50%;transform:translateX(-50%);width:min(300px,calc(100vw - 150px));display:flex;flex-direction:column;align-items:stretch;gap:4px;pointer-events:none;font-family:monospace;-webkit-user-select:none;user-select:none}',
'#fbobj-hud .fbobj-toast{background:rgba(6,16,10,.84);border:1px solid rgba(137,180,139,.55);border-left:3px solid #9dff8a;border-radius:2px;padding:5px 9px 6px;box-shadow:0 0 8px rgba(0,0,0,.5);opacity:0;transition:opacity .35s ease;text-shadow:0 0 4px rgba(0,0,0,.6)}',
'#fbobj-hud .fbobj-toast.fbobj-on{opacity:1}',
'#fbobj-hud .fbobj-cat{font:bold 9px/1.2 monospace;letter-spacing:.14em;color:#9dff8a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
'#fbobj-hud .fbobj-title{margin-top:2px;font:bold 11px/1.25 monospace;letter-spacing:.03em;color:#d7e8d2;overflow-wrap:anywhere}',
'#fbobj-hud .fbobj-toast[data-kind="optional"]{border-left-color:#f0d79f}',
'#fbobj-hud .fbobj-toast[data-kind="optional"] .fbobj-cat{color:#f0d79f}',
'#fbobj-hud .fbobj-toast[data-kind="updated"]{border-left-color:#b7d3b7}',
'#fbobj-hud .fbobj-toast[data-kind="updated"] .fbobj-cat{color:#cfe2c8}',
'#fbobj-hud .fbobj-toast[data-kind="complete"]{border-left-color:#86c98c}',
'#fbobj-hud .fbobj-toast[data-kind="complete"] .fbobj-cat{color:#a9d6a6}',
'#fbobj-hud .fbobj-toast[data-kind="complete"] .fbobj-title{color:#a9d6a6}',
'#fbobj-hud .fbobj-toast[data-kind="complete"] .fbobj-title::before{content:"\\2713  ";color:#86c98c}',
'@media (orientation:portrait){#fbobj-hud{top:calc(env(safe-area-inset-top,0px) + 144px);width:calc(100vw - 24px)}}',
'@media (orientation:landscape) and (max-height:380px){#fbobj-hud{top:calc(env(safe-area-inset-top,0px) + 32px);width:min(280px,calc(100vw - 150px))}#fbobj-hud .fbobj-toast{padding:4px 8px 5px}#fbobj-hud .fbobj-title{font-size:10px}}'
].join('\n');
var moduleAudioHook=null,active=null;

function addStyle(doc,id,css){
  if(doc.getElementById(id))return;
  var s=doc.createElement('style');s.id=id;s.textContent=css;doc.head.appendChild(s);
}
function createHud(opts){
  opts=opts||{};
  var win=opts.win||root,doc=win.document;
  var engine=opts.engine;
  if(!engine||typeof engine.onNotification!=='function')throw Error('FB-010 objective HUD needs an objective engine');
  if(!doc||!doc.body)throw Error('FB-010 objective HUD needs a document body');
  var displayMs=Number.isFinite(opts.displayMs)?Math.max(500,opts.displayMs):3000;
  var fadeMs=Number.isFinite(opts.fadeMs)?Math.max(0,opts.fadeMs):350;
  var dedupeMs=Number.isFinite(opts.dedupeMs)?Math.max(0,opts.dedupeMs):4000;
  var maxQueue=Number.isFinite(opts.maxQueue)?Math.max(1,opts.maxQueue):8;
  var soundHook=typeof opts.audioHook==='function'?opts.audioHook:moduleAudioHook;
  var queue=[],current=null,timer=null,fadeTimer=null,recent={},shownCount=0,droppedCount=0,duplicateCount=0,lastError=null,destroyed=false;
  addStyle(doc,'fbobj-hud-style',CSS);
  var rootEl=doc.createElement('div');rootEl.id='fbobj-hud';rootEl.setAttribute('role','status');rootEl.setAttribute('aria-live','polite');doc.body.appendChild(rootEl);
  function now(){return Date.now();}
  function isSuppressed(){if(destroyed)return true;try{return !!(opts.isSuppressed&&opts.isSuppressed());}catch(e){lastError='suppress: '+e.message;return false;}}
  function keyOf(n){return String(n.kind)+'|'+String(n.objectiveId);}
  function clearTimers(){if(timer){clearTimeout(timer);timer=null;}if(fadeTimer){clearTimeout(fadeTimer);fadeTimer=null;}}
  function removeCurrent(){
    clearTimers();
    var el=rootEl.firstChild;while(el){var nx=el.nextSibling;rootEl.removeChild(el);el=nx;}
    current=null;
  }
  function scheduleRetry(){if(timer||destroyed)return;timer=setTimeout(function(){timer=null;pump();},250);}
  function pump(){
    if(destroyed||current||!queue.length)return;
    if(isSuppressed()){scheduleRetry();return;}
    var n=queue.shift();current=n;recent[keyOf(n)]=now();
    var el=doc.createElement('div');el.className='fbobj-toast';el.dataset.kind=n.kind;el.dataset.objectiveId=n.objectiveId;
    var cat=doc.createElement('div');cat.className='fbobj-cat';cat.textContent=n.category;
    var title=doc.createElement('div');title.className='fbobj-title';title.textContent=n.title;
    el.appendChild(cat);el.appendChild(title);rootEl.appendChild(el);
    // Start the opacity transition on the next tick; independent of the gameplay rAF gate.
    setTimeout(function(){if(!destroyed&&el.parentNode)el.classList.add('fbobj-on');},20);
    shownCount++;
    if(soundHook){try{soundHook({kind:n.kind,category:n.category,objectiveId:n.objectiveId,title:n.title});}catch(e){lastError='audio hook: '+e.message;}}
    timer=setTimeout(function(){
      timer=null;
      el.classList.remove('fbobj-on');
      fadeTimer=setTimeout(function(){
        fadeTimer=null;
        if(el.parentNode)el.parentNode.removeChild(el);
        if(current===n)current=null;
        pump();
      },fadeMs);
    },displayMs);
  }
  function enqueue(n){
    if(destroyed||!n||!n.objectiveId)return false;
    var key=keyOf(n),t=now();
    if(recent[key]&&t-recent[key]<dedupeMs){duplicateCount++;return false;}
    for(var i=0;i<queue.length;i++)if(keyOf(queue[i])===key){duplicateCount++;return false;}
    if(current&&keyOf(current)===key&&n.kind===current.kind&&t-recent[key]<dedupeMs){duplicateCount++;return false;}
    var item={kind:n.kind||'new',category:n.category||((engine.CATEGORY&&engine.CATEGORY[n.kind])||'NEW OBJECTIVE'),objectiveId:String(n.objectiveId),title:String(n.title||n.objectiveId)};
    if(queue.length>=maxQueue){queue.shift();droppedCount++;}
    queue.push(item);
    pump();
    return true;
  }
  function clear(){
    queue.length=0;recent={};removeCurrent();
  }
  var unsubscribe=engine.onNotification(enqueue);
  // If a cinematic / blocking UI starts while a toast is visible, hide it at
  // once (it is not requeued, so it never duplicates). Queued items wait.
  var watcher=setInterval(function(){
    if(destroyed)return;
    if(current&&isSuppressed()){removeCurrent();}
    if(!current&&queue.length)pump();
  },200);
  function destroy(){
    if(destroyed)return;destroyed=true;
    try{unsubscribe();}catch(e){}
    clearInterval(watcher);clear();recent={};
    if(rootEl.parentNode)rootEl.parentNode.removeChild(rootEl);
  }
  return {
    version:VERSION,enqueue:enqueue,clear:clear,destroy:destroy,
    setAudioHook:function(fn){if(fn!==null&&typeof fn!=='function')return {ok:false,reason:'not-a-function'};soundHook=fn;return {ok:true,enabled:!!fn};},
    status:function(){
      return {version:VERSION,installed:!destroyed,displayMs:displayMs,fadeMs:fadeMs,dedupeMs:dedupeMs,
        visible:!!current,current:current?{kind:current.kind,category:current.category,objectiveId:current.objectiveId,title:current.title}:null,
        queued:queue.length,shownCount:shownCount,droppedCount:droppedCount,duplicateCount:duplicateCount,
        audioHook:!!soundHook,lastError:lastError};
    }
  };
}
root.FreebuffObjectiveHud={
  version:VERSION,CSS:CSS,
  create:createHud,
  install:function(opts){if(active){try{active.destroy();}catch(e){}}active=createHud(opts);return active;},
  active:function(){return active;},
  clear:function(){if(active)active.clear();},
  setAudioHook:function(fn){if(fn!==null&&typeof fn!=='function')return {ok:false,reason:'not-a-function'};moduleAudioHook=fn;if(active)active.setAudioHook(fn);return {ok:true,enabled:!!fn};},
  status:function(){return active?active.status():{version:VERSION,installed:false,visible:false,queued:0,shownCount:0,audioHook:!!moduleAudioHook};}
};
 })(typeof window!=='undefined'?window:this);
