/* FB-017B campaign B2 entry path v4 — post-import input restoration hardening.
 *
 * Based on the physically approved FB-016E entry path v3 (unchanged approved
 * #briefingEnter handler, unchanged guard rules). Differences:
 *   1. The approved #briefingLaunch overlay (ENTER B2 button + status line) is
 *      kept visible until B2 gameplay is actually ready. v3 hid it at script
 *      load, so a missed/failed gesture left a normal-looking scene with dead
 *      controls and no prompt. Now a failed gesture or audio resume shows the
 *      approved status text ("Audio still suspended — tap again") and the
 *      button stays available for the next natural tap.
 *   2. The approved click handler is invoked on every trusted touchend / click
 *      / keydown / pointerup until ready (bounded by the guard; no recursion).
 *   3. The resume guard window is 1200 ms instead of 500 ms (still bounded) to
 *      tolerate slow first audio start on a phone without rejecting a valid
 *      in-gesture resume.
 *   4. Own resume wrappers are wrapped before every click, as in v3.
 *
 * Public API: version(4), isReady(), isRuntimeReady(), overlayHidden(),
 *   overlayVisible(), waitingForGesture(), attempts(), autoTried(), lastError(),
 *   hardError(), gestureSeen(), status(), tryStart().
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffCampaignB2Entry&&win.FreebuffCampaignB2Entry.version>=4)return;
var overlay=doc.getElementById('briefingLaunch');
var launchButton=doc.getElementById('briefingEnter');
var loadStatus=doc.getElementById('briefingLoad');
var attempts=0,lastError=null,hardError=null,gestureBound=false,gestureSeen=false,gestureAt=0;
var autoTried=false,pollTimer=null,resumeGuardInstalled=false;
var GUARD_MS=1200;
var guardHits=0,guardTimeouts=0,ownGuardWraps=0;
// WebKit-only API: present on iOS Safari, every iOS browser and desktop Safari.
// Those engines start an AudioContext only from a resume() made while a user
// gesture is being dispatched; a timer call stays pending.
var GESTURE_GATED=('GestureEvent' in win);

function runtimeApi(){try{return win.B2BriefingRuntime||null;}catch(e){return null;}}
function runtimeReady(){try{var R=runtimeApi();return !!(R&&R.ready===true);}catch(e){return false;}}
function gameplayReady(){
  if(!runtimeReady())return false;
  try{var R=runtimeApi();if(R&&typeof R.locked==='function'&&R.locked())return false;}catch(e){return false;}
  try{if(typeof tick!=='function'&&typeof win.tick!=='function')return false;}catch(e){return false;}
  try{if(!isFinite(px)||!isFinite(pz)||!isFinite(ang)||!isFinite(pitch))return false;}catch(e){return false;}
  try{
    var S=win.FreebuffB2Save;
    if(!S||typeof S.isGameplaySafe!=='function')return false;
    if(!S.isGameplaySafe())return false;
  }catch(e){return false;}
  return true;
}
function hideLauncher(){
  if(!runtimeReady())return; // FB-017B: keep the approved overlay visible until gameplay is ready
  try{if(overlay){overlay.hidden=true;overlay.setAttribute('aria-hidden','true');overlay.style.setProperty('display','none','important');}}catch(e){}
  try{var box=overlay&&overlay.querySelector('section');if(box)box.style.setProperty('display','none','important');}catch(e){}
  try{var st=doc.getElementById('fb011b-b2-entry-style');if(!st){st=doc.createElement('style');st.id='fb011b-b2-entry-style';st.textContent='#briefingLaunch{display:none!important}';doc.head.appendChild(st);}}catch(e){}
}
function statusText(){try{return loadStatus?String(loadStatus.textContent||''):'';}catch(e){return '';}}
function classifyFailure(){
  var t=statusText();
  if(!t)return '';
  if(/Unable to prepare:|Web Audio unavailable|duration mismatch|recording mismatch|decodeAudioData|decode/i.test(t))return t;
  return '';
}

// ---- bounded resume guard ---------------------------------------------------
function isGuarded(fn){try{return !!(fn&&fn.__fb011bGuarded);}catch(e){return false;}}
// Always race the underlying resume against GUARD_MS. Inside a real gesture
// the engine resolves it in milliseconds; a pending (non-gesture) resume on a
// gesture-gated engine becomes the approved handler's own prompt so its catch
// re-enables #briefingEnter and releases gateBusy. Never returns an
// unbounded raw promise.
function race(prev,ctx,args){
  guardHits++;
  var p;
  try{p=prev.apply(ctx,args);}catch(e){return Promise.reject(e);}
  if(!p||typeof p.then!=='function')return Promise.resolve(p);
  return new Promise(function(resolve,reject){
    var done=false;
    var timer=setTimeout(function(){
      if(done)return;done=true;guardTimeouts++;
      reject(Error('Audio still suspended — tap again'));
    },GUARD_MS);
    p.then(function(v){if(done)return;done=true;clearTimeout(timer);resolve(v);},
           function(e){if(done)return;done=true;clearTimeout(timer);reject(e);});
  });
}
function guardPrototype(){
  var wrapped=false;
  try{
    var AC=win.AudioContext||win.webkitAudioContext;
    var proto=AC&&AC.prototype;
    if(!proto||typeof proto.resume!=='function')return false;
    if(!isGuarded(proto.resume)){
      var nativeResume=proto.resume;
      var guarded=function(){return race(nativeResume,this,arguments);};
      try{guarded.__fb011bGuarded=true;}catch(e){}
      proto.resume=guarded;
      wrapped=true;
    }
    resumeGuardInstalled=true;
  }catch(e){lastError='resume-guard: '+String(e&&e.message||e);}
  return wrapped||resumeGuardInstalled;
}
// The shared B2 context can carry an own resume bound by the FB-009 mixer
// (wrapResume) before this guard existed. Bound own wrappers are re-wrapped so
// the bounded race applies; the previous wrapper stays in the chain.
function guardSharedContext(){
  try{
    var M=win.FreebuffAudioManager;
    if(!M||typeof M.getInstance!=='function')return false;
    var m=M.getInstance(win);
    if(!m||typeof m.getContext!=='function')return false;
    var ctx=m.getContext();
    if(!ctx)return false;
    if(!Object.prototype.hasOwnProperty.call(ctx,'resume'))return true; // prototype guard covers it
    var fn=ctx.resume;
    if(typeof fn==='function'&&!isGuarded(fn)){
      var prev=fn;
      var bounded=function(){return race(prev,this,arguments);};
      try{bounded.__fb011bGuarded=true;bounded.__fb011bOwnGuard=true;}catch(e){}
      try{ctx.resume=bounded;ownGuardWraps++;}catch(e){return false;}
    }
    return true;
  }catch(e){return false;}
}
function ensureGuard(){
  guardPrototype();
  guardSharedContext();
}

// ---- approved handler entry ---------------------------------------------------
function startOnce(){
  if(runtimeReady())return true;
  if(hardError)return false;
  if(!launchButton||launchButton.disabled)return false;
  ensureGuard();
  attempts++;
  try{launchButton.click();}catch(e){lastError=String(e&&e.message||e);}
  // Approved handler re-enables the button on catch; check status for hard errors.
  setTimeout(function(){
    var f=classifyFailure();
    if(f&&!runtimeReady())hardError=f;
  },0);
  return runtimeReady();
}
function onGesture(ev){
  // Real user gestures only: ignore the synthetic click dispatched by our own
  // approved-button click (launchButton.click()) so it can never recurse or
  // count as the first touch.
  if(ev&&ev.isTrusted===false)return;
  if(runtimeReady())return;
  if(!gestureSeen){gestureSeen=true;gestureAt=Date.now();}
  if(hardError)return;
  ensureGuard();
  if(!runtimeReady())startOnce();
}
function bindGesture(){
  if(gestureBound)return;gestureBound=true;
  var touchOpts={capture:true,passive:true};
  try{win.addEventListener('touchend',onGesture,touchOpts);}catch(e){}
  try{win.addEventListener('pointerup',onGesture,touchOpts);}catch(e){}
  try{win.addEventListener('click',onGesture,touchOpts);}catch(e){}
  try{win.addEventListener('keydown',onGesture,{capture:true});}catch(e){}
}
function poll(){
  if(runtimeReady()){hideLauncher();return;}
  var f=classifyFailure();
  if(f){hardError=f;return;}
  ensureGuard();
  if(!launchButton||launchButton.disabled)return;
  if(autoTried)return;
  // Gesture-gated engines: never enter the approved handler from this timer.
  // The first natural touch/key/click starts it synchronously (onGesture).
  if(GESTURE_GATED)return;
  autoTried=true;
  // Browsers that allow audio after page activation: one automatic attempt.
  // If it is refused anyway, the bounded guard rejects, the approved catch
  // re-enables the button and the next natural gesture retries.
  startOnce();
}
function waiting(){
  return !runtimeReady()&&!hardError&&!!launchButton&&!launchButton.disabled&&(autoTried||GESTURE_GATED);
}
ensureGuard();
hideLauncher();
try{if(loadStatus)loadStatus.textContent='';}catch(e){}
bindGesture();
if(pollTimer)clearInterval(pollTimer);
pollTimer=setInterval(function(){
  if(runtimeReady()){try{clearInterval(pollTimer);}catch(e){}pollTimer=null;hideLauncher();return;}
  if(hardError){try{clearInterval(pollTimer);}catch(e){}pollTimer=null;return;}
  var f=classifyFailure();
  if(f){hardError=f;try{clearInterval(pollTimer);}catch(e){}pollTimer=null;return;}
  poll();
},100);
// Also observe load errors even before a click (approved model load failure).
win.addEventListener('error',function(){var f=classifyFailure();if(f&&!runtimeReady())lastError=f;},true);
win.FreebuffCampaignB2Entry={
  version:4,
  isReady:gameplayReady,
  overlayVisible:function(){try{return !!(overlay&&!overlay.hidden&&win.getComputedStyle(overlay).display!=='none');}catch(e){return false;}},
  isRuntimeReady:runtimeReady,
  overlayHidden:function(){try{return !overlay||overlay.hidden||win.getComputedStyle(overlay).display==='none';}catch(e){return true;}},
  waitingForGesture:waiting,
  attempts:function(){return attempts;},
  autoTried:function(){return autoTried;},
  lastError:function(){return lastError;},
  hardError:function(){return hardError;},
  gestureSeen:function(){return gestureSeen;},
  gestureAt:function(){return gestureAt;},
  resumeGuardInstalled:function(){return resumeGuardInstalled;},
  gestureGated:function(){return GESTURE_GATED;},
  guardStatus:function(){
    var protoGuarded=false,ownGuarded=null,ctxState=null;
    try{var AC=win.AudioContext||win.webkitAudioContext;protoGuarded=isGuarded(AC&&AC.prototype&&AC.prototype.resume);}catch(e){}
    try{
      var M=win.FreebuffAudioManager;var m=M&&typeof M.getInstance==='function'?M.getInstance(win):null;
      var c=m&&typeof m.getContext==='function'?m.getContext():null;
      if(c){ownGuarded=Object.prototype.hasOwnProperty.call(c,'resume')?isGuarded(c.resume):true;ctxState=c.state;}
    }catch(e){}
    return {engine:GESTURE_GATED?'webkit-gesture':'auto',guardMs:GUARD_MS,protoGuarded:protoGuarded,ownGuarded:ownGuarded,ctxState:ctxState,hits:guardHits,timeouts:guardTimeouts,ownWraps:ownGuardWraps};
  },
  status:function(){return {version:4,ready:runtimeReady(),gameplayReady:gameplayReady(),overlayHidden:this.overlayHidden(),overlayVisible:this.overlayVisible(),
    gestureGated:GESTURE_GATED,waitingForGesture:waiting(),autoTried:autoTried,
    attempts:attempts,gestureSeen:gestureSeen,gestureAt:gestureAt,hardError:hardError,lastError:lastError,loadStatus:statusText(),
    guard:this.guardStatus()};},
  tryStart:startOnce
};
})();
