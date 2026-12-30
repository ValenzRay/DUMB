/* FB-017B B2 stability helper v1 (playtest-only; loaded only by fb017.2.0).
 *
 * Runs inside the B2 window before the campaign boot scripts and before the
 * FB-015 audio manager is injected. It changes no approved gameplay logic.
 *
 *   - Records every AudioContext constructed in B2 (diagnostics and resume).
 *   - On a trusted gesture, resumes a suspended shared context through the
 *     FB-015 manager unlock path, never against an active pause/hidden state.
 *   - Supplies compact status to the opt-in ?fb017b=diag panel and keeps a
 *     bounded list of initialization errors.
 *
 * Public: window.FreebuffFB017BStability {version, status(), contexts(), resume()}.
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffFB017BStability&&win.FreebuffFB017BStability.version>=1)return;
var state={version:1,installedAt:new Date().toISOString(),contexts:[],errors:[],gestures:0,lastGestureAt:0,resumeAttempts:0,resumeOk:0,resumeFail:0};
function err(where,e){try{if(state.errors.length<20)state.errors.push(where+': '+String(e&&e.message||e));}catch(x){}}
function isTrusted(ev){try{return !ev||ev.isTrusted!==false;}catch(e){return true;}}
function wrapAC(name){
  try{
    var Native=win[name];
    if(typeof Native!=='function'||Native.__fb017bWrapped)return;
    var Wrapped=function(){
      var ctx;
      if(new.target){ctx=Reflect.construct(Native,Array.prototype.slice.call(arguments),new.target);}
      else{ctx=new (Function.prototype.bind.apply(Native,[null].concat(Array.prototype.slice.call(arguments))))();}
      try{state.contexts.push(ctx);}catch(e){}
      try{ctx.addEventListener&&ctx.addEventListener('statechange',function(){try{win.dispatchEvent(new win.Event('fb017b-ctxchange'));}catch(e){}});}catch(e){}
      return ctx;
    };
    Wrapped.prototype=Native.prototype;
    try{Object.setPrototypeOf(Wrapped,Native);}catch(e){}
    Wrapped.__fb017bWrapped=true;Wrapped.__fb017bNative=Native;
    try{Object.defineProperty(win,name,{value:Wrapped,writable:true,configurable:true});}catch(e){win[name]=Wrapped;}
  }catch(e){err('wrapAC '+name,e);}
}
wrapAC('AudioContext');wrapAC('webkitAudioContext');
function manager(){try{return win.FreebuffAudioManager&&win.FreebuffAudioManager.getInstance?win.FreebuffAudioManager.getInstance(win):(win.__fbAudioManagerInstance||null);}catch(e){return null;}}
function shared(){var m=manager();try{if(m&&typeof m.getContext==='function')return m.getContext();}catch(e){}return null;}
function contexts(){
  var out=[],seen=[];
  function add(c){if(c&&seen.indexOf(c)<0){seen.push(c);out.push(c);}}
  add(shared());
  for(var i=0;i<state.contexts.length;i++)add(state.contexts[i]);
  return out;
}
function resume(reason){
  var m=manager();
  try{
    if(m&&m.lifecycle&&(m.lifecycle.paused||m.lifecycle.hidden))return false;
    if(!m&&win.document&&win.document.hidden)return false;
  }catch(e){}
  state.resumeAttempts++;
  var ok=false;
  try{
    if(m&&typeof m.unlock==='function'){
      var c=m.getContext?m.getContext():null;
      if(!c||c.state==='running'){ok=true;}
      else{var p=m.unlock();if(p&&typeof p.catch==='function')p.catch(function(){});ok=true;}
    }
  }catch(e){err('manager.unlock',e);}
  var list=contexts();
  for(var i=0;i<list.length;i++){
    (function(ctx){
      try{
        if(!ctx||ctx.state==='running'||ctx.state==='closed')return;
        var p=ctx.resume();ok=true;
        if(p&&typeof p.then==='function')p.then(function(){state.resumeOk++;},function(){state.resumeFail++;});
      }catch(e){state.resumeFail++;err('resume',e);}
    })(list[i]);
  }
  return ok;
}
function onGesture(ev){
  if(!isTrusted(ev))return;
  state.gestures++;state.lastGestureAt=Date.now();
  var m=manager();
  var paused=false;try{paused=!!(m&&m.lifecycle&&(m.lifecycle.paused||m.lifecycle.hidden));}catch(e){}
  var list=contexts(),anySuspended=false;
  for(var i=0;i<list.length;i++){try{if(list[i].state!=='running'&&list[i].state!=='closed')anySuspended=true;}catch(e){}}
  if(anySuspended&&!paused)resume('gesture');
}
(function(){
  var evs=['touchend','pointerup','click','keydown'];
  for(var i=0;i<evs.length;i++){
    try{win.addEventListener(evs[i],onGesture,{capture:true,passive:true});}catch(e){try{win.addEventListener(evs[i],onGesture,true);}catch(x){}}
  }
  try{win.addEventListener('error',function(ev){err('window',ev&&ev.message||'error');});}catch(e){}
})();
function status(){
  var m=manager(),c=shared(),ctxs=contexts(),states=[];
  for(var i=0;i<ctxs.length;i++){try{states.push(ctxs[i].state);}catch(e){states.push('?');}}
  var paused=false,hidden=false,unlocked=false;
  try{if(m&&m.lifecycle){paused=!!m.lifecycle.paused;hidden=!!m.lifecycle.hidden;unlocked=!!m.lifecycle.unlocked;}}catch(e){}
  return {version:1,manager:!!m,ctx:c?c.state:'none',contextsTracked:state.contexts.length,contextStates:states,ctxCount:ctxs.length,paused:paused,hidden:hidden,unlocked:unlocked,gestures:state.gestures,lastGestureAt:state.lastGestureAt,resumeAttempts:state.resumeAttempts,resumeOk:state.resumeOk,resumeFail:state.resumeFail,errors:state.errors.slice()};
}
win.FreebuffFB017BStability={version:1,status:status,contexts:function(){return contexts().slice();},resume:resume};
})();
