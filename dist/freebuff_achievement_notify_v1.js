/* FB-014 achievement notification renderer v1 (runs inside the gameplay window).
 *
 * Restrained military-terminal toast:
 *   COMMENDATION RECORDED
 *   <TITLE>
 * ~250 ms fade-in, 2.6 s hold, 300 ms fade-out (about 3.1 s visible).
 * pointer-events:none on the whole layer so touch controls are never blocked.
 * Positioned top-right, clear of the objective HUD, minimap, pause button and
 * dialogue subtitles. No sound. One toast at a time.
 *
 * Queue rules:
 *   - push(items) adds only items not already shown in this window
 *   - a toast is acknowledged to the parent (top.FreebuffFB014.notificationShown)
 *     at the start of its presentation, so it is never repeated
 *   - while the supplied suppressed() returns true (dialogue, terminal,
 *     cinematic, elevator, interface open, hidden tab, pending interaction) or
 *     the document is hidden, delivery waits; the retry timer exists ONLY
 *     while the queue is non-empty and is cleared when it empties
 *   - clear() drops queued/visible toasts (used when the completion report
 *     absorbs pending commendations or the stage unloads)
 * No frame loop, no polling while the queue is empty.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffFB014Notify)return;
var VERSION=1;
var queue=[],shownIds={},active=null,activeEl=null,retryTimer=0,phaseTimer=0,checkTimer=0,suppressedFn=null;
var FADE_IN=250,HOLD_MS=2600,FADE_OUT=300,RETRY_MS=350;

function css(){
  return [
  '#fb014Toast{position:fixed;z-index:9;top:calc(env(safe-area-inset-top,0px) + 4px);right:max(8px,env(safe-area-inset-right,0px));display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-width:min(44vw,170px);pointer-events:none;font-family:ui-monospace,Menlo,Consolas,monospace}',
  '#fb014Toast .fb014-toast{pointer-events:none;max-width:100%;padding:4px 8px 5px 7px;border:1px solid rgba(143,169,141,.5);border-left:3px solid #c9a25e;border-radius:2px;background:rgba(5,9,6,.9);color:#dde2d3;opacity:0;transform:translateY(-3px);transition:opacity .25s ease-out,transform .25s ease-out}',
  '#fb014Toast .fb014-toast.fb014-toast-in{opacity:1;transform:none}',
  '#fb014Toast .fb014-toast.fb014-toast-out{opacity:0;transform:translateY(-3px);transition:opacity .3s linear,transform .3s linear}',
  '#fb014Toast .fb014-toast-kicker{font:bold 8px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.15em;color:#d2a35c;white-space:nowrap}',
  '#fb014Toast .fb014-toast-title{margin-top:2px;font:bold 10px/1.25 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.1em;color:#eceae0;overflow-wrap:anywhere}'
  ].join('\n');
}
function ensureStyle(){
  if(doc.getElementById('fb014ToastStyle'))return;
  var s=doc.createElement('style');s.id='fb014ToastStyle';s.textContent=css();
  (doc.head||doc.documentElement).appendChild(s);
}
function ensureBox(){
  var box=doc.getElementById('fb014Toast');
  if(box)return box;
  box=doc.createElement('div');box.id='fb014Toast';box.setAttribute('aria-live','polite');
  (doc.body||doc.documentElement).appendChild(box);
  return box;
}
function isSuppressed(){
  try{if(doc.hidden)return true;}catch(e){}
  if(suppressedFn){try{return !!suppressedFn();}catch(e){return true;}}
  return false;
}
function clearRetry(){if(retryTimer){clearTimeout(retryTimer);retryTimer=0;}}
function clearPhase(){if(phaseTimer){clearTimeout(phaseTimer);phaseTimer=0;}if(checkTimer){clearInterval(checkTimer);checkTimer=0;}}
function scheduleRetry(){
  if(retryTimer||!queue.length)return;
  retryTimer=setTimeout(function(){retryTimer=0;pump();},RETRY_MS);
}
function finishActive(){
  clearPhase();
  var el=activeEl,item=active;
  active=null;activeEl=null;
  if(el){
    el.classList.remove('fb014-toast-in');el.classList.add('fb014-toast-out');
    setTimeout(function(){try{if(el.parentNode)el.parentNode.removeChild(el);}catch(e){}},FADE_OUT+30);
  }
  if(item)setTimeout(pump,0);
}
function showItem(item){
  ensureStyle();
  var box=ensureBox();
  active=item;
  var el=doc.createElement('div');el.className='fb014-toast';el.dataset.achievementId=item.achievementId;
  var k=doc.createElement('div');k.className='fb014-toast-kicker';k.textContent='COMMENDATION RECORDED';
  var t=doc.createElement('div');t.className='fb014-toast-title';t.textContent=item.title;
  el.appendChild(k);el.appendChild(t);box.appendChild(el);activeEl=el;
  try{el.getBoundingClientRect();}catch(e){}
  setTimeout(function(){if(activeEl===el&&!isSuppressed())el.classList.add('fb014-toast-in');},20);
  // Suppression guard while visible: hide immediately if an important moment starts.
  checkTimer=setInterval(function(){if(activeEl===el&&isSuppressed())finishActive();},150);
  phaseTimer=setTimeout(function(){if(activeEl===el)finishActive();},FADE_IN+HOLD_MS);
}
function pump(){
  clearRetry();
  if(active||!queue.length)return;
  if(isSuppressed()){scheduleRetry();return;}
  var item=queue.shift();
  if(!item||shownIds[item.achievementId]){if(queue.length)setTimeout(pump,0);return;}
  shownIds[item.achievementId]=true;
  try{
    if(win.top&&win.top.FreebuffFB014&&typeof win.top.FreebuffFB014.notificationShown==='function')win.top.FreebuffFB014.notificationShown(item.id,item.achievementId);
  }catch(e){}
  showItem(item);
}
function push(items){
  if(!Array.isArray(items))items=[items];
  var added=0;
  items.forEach(function(item){
    if(!item||typeof item.achievementId!=='string'||typeof item.title!=='string')return;
    if(shownIds[item.achievementId])return;
    if(queue.some(function(q){return q.achievementId===item.achievementId;}))return;
    queue.push({id:typeof item.id==='string'?item.id:null,achievementId:item.achievementId,title:item.title});
    added++;
  });
  if(added){try{ensureStyle();ensureBox();}catch(e){}pump();}
  return added;
}
function clear(){
  queue=[];
  clearRetry();clearPhase();
  if(activeEl){try{if(activeEl.parentNode)activeEl.parentNode.removeChild(activeEl);}catch(e){}}
  active=null;activeEl=null;
  var box=doc.getElementById('fb014Toast');
  if(box){try{while(box.firstChild)box.removeChild(box.firstChild);}catch(e){}}
}
function wake(){if(queue.length&&!active)pump();}
function status(){
  return {version:VERSION,queued:queue.length,active:active?{achievementId:active.achievementId,title:active.title}:null,
    shown:Object.keys(shownIds),retryScheduled:!!retryTimer,suppressed:isSuppressed(),boxPresent:!!doc.getElementById('fb014Toast')};
}

win.FreebuffFB014Notify={version:VERSION,push:push,clear:clear,wake:wake,status:status,
  setSuppressedProvider:function(fn){suppressedFn=typeof fn==='function'?fn:null;},
  _queue:queue};
})();
