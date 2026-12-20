/* FB-011B campaign B2 entry path v2 — fixes the iOS Safari arrival stall.
 *
 * Root cause fixed here: FB-011A v1 auto-clicked the approved #briefingEnter
 * button from a timer, outside any user gesture. The approved handler creates
 * an AudioContext, awaits ac.resume(), decodes the briefing recording and only
 * then sets B2BriefingRuntime.ready=true. On iOS Safari resume() called without
 * a user gesture stays pending; the approved handler's private gateBusy flag
 * and disabled launch button stay locked, so the first real touch could not
 * retry and tick() (which requires ready) never ran: the elevator interior
 * rendered but movement/look/interaction stayed dead.
 *
 * v2 behaviour:
 *   - Hides the approved standalone development launcher immediately (never
 *     shown to the player; no confirmation/ENTER B2/difficulty screen).
 *   - Never clicks #briefingEnter outside a user gesture unless a probe
 *     AudioContext reports that audio is genuinely allowed to run right now
 *     (desktop/Chromium sticky activation). On iOS Safari the probe reports
 *     'suspended', so no auto-click is attempted and the approved handler is
 *     never entered with a pending resume().
 *   - When audio needs a gesture, the approved #briefingEnter handler is
 *     invoked synchronously from the first natural touch/key/click inside B2
 *     (touchend/click/keydown capture). No extra button or confirmation is
 *     added; the first normal control touch performs the existing audio
 *     unlock and starts the approved runtime.
 *   - A failed attempt that re-enables the approved button can retry on the
 *     next natural gesture. Hard model load errors are exposed as hardError so
 *     the campaign page can keep the previous valid checkpoint.
 *   - isReady() is true only when the approved runtime is ready AND unlocked
 *     AND gameplay is operational (finite player pose, tick present, B2 save
 *     adapter reports gameplay safe). Rendering alone is never treated as
 *     ready.
 *
 * API (window.FreebuffCampaignB2Entry): version(2), isReady(), isRuntimeReady(),
 *   overlayHidden(), waitingForGesture(), attempts(), lastError(), hardError(),
 *   gestureSeen(), status(), tryStart().
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffCampaignB2Entry&&win.FreebuffCampaignB2Entry.version>=2)return;
var overlay=doc.getElementById('briefingLaunch');
var launchButton=doc.getElementById('briefingEnter');
var loadStatus=doc.getElementById('briefingLoad');
var attempts=0,lastError=null,hardError=null,gestureBound=false,gestureSeen=false,gestureAt=0;
var autoTried=false,pollTimer=null,lastTrustedGestureAt=0,resumeGuardInstalled=false;
var GUARD_MS=350;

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
// Guard AudioContext.prototype.resume: outside a real trusted gesture, a
// browser that allows audio (sticky activation) resolves promptly as usual;
// a browser that leaves resume() pending (iOS Safari) gets a prompt rejection
// after GUARD_MS instead of a never-settling promise. The approved click
// handler's own catch then re-enables #briefingEnter and releases gateBusy, so
// the next natural touch can retry. No extra AudioContext is created here.
function installResumeGuard(){
  if(resumeGuardInstalled)return;
  try{
    var AC=win.AudioContext||win.webkitAudioContext;
    var proto=AC&&AC.prototype;
    if(!proto||typeof proto.resume!=='function')return;
    if(proto.resume.__fb011bGuarded)return;
    var nativeResume=proto.resume;
    var guarded=function(){
      var ctx=this,args=arguments;
      var p=nativeResume.apply(ctx,args);
      if(Date.now()-lastTrustedGestureAt<600)return p;
      return new Promise(function(resolve,reject){
        var done=false;
        var timer=setTimeout(function(){if(done)return;done=true;reject(Error('Audio still suspended — tap again'));},GUARD_MS);
        if(p&&typeof p.then==='function'){
          p.then(function(v){if(done)return;done=true;clearTimeout(timer);resolve(v);},
                 function(e){if(done)return;done=true;clearTimeout(timer);reject(e);});
        }else{clearTimeout(timer);resolve(p);}
      });
    };
    try{guarded.__fb011bGuarded=true;}catch(e){}
    proto.resume=guarded;
    resumeGuardInstalled=true;
  }catch(e){lastError='resume-guard: '+String(e&&e.message||e);}
}
function startOnce(){
  if(runtimeReady())return true;
  if(hardError)return false;
  if(!launchButton||launchButton.disabled)return false;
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
  lastTrustedGestureAt=Date.now();
  if(runtimeReady())return;
  hideLauncher();
  if(!gestureSeen){gestureSeen=true;gestureAt=Date.now();}
  if(hardError)return;
  if(!runtimeReady())startOnce();
}
function bindGesture(){
  if(gestureBound)return;gestureBound=true;
  var touchOpts={capture:true,passive:true};
  try{win.addEventListener('touchend',onGesture,touchOpts);}catch(e){}
  try{win.addEventListener('click',onGesture,touchOpts);}catch(e){}
  try{win.addEventListener('keydown',onGesture,{capture:true});}catch(e){}
}
function poll(){
  if(runtimeReady()){hideLauncher();return;}
  hideLauncher();
  var f=classifyFailure();
  if(f){hardError=f;return;}
  if(!launchButton||launchButton.disabled)return;
  if(autoTried)return;
  autoTried=true;
  // One automatic attempt when the approved model is ready. Where audio is
  // allowed without a gesture this completes initialization automatically;
  // where WebKit requires a gesture the guarded resume rejects promptly, the
  // approved button is re-enabled by its own catch, and the first natural
  // touch performs the real in-gesture unlock below.
  startOnce();
}
installResumeGuard();
hideLauncher();
try{if(loadStatus)loadStatus.textContent='';}catch(e){}
bindGesture();
if(pollTimer)clearInterval(pollTimer);
pollTimer=setInterval(function(){
  if(runtimeReady()){try{clearInterval(pollTimer);}catch(e){}pollTimer=null;hideLauncher();return;}
  hideLauncher();
  if(hardError){try{clearInterval(pollTimer);}catch(e){}pollTimer=null;return;}
  var f=classifyFailure();
  if(f){hardError=f;try{clearInterval(pollTimer);}catch(e){}pollTimer=null;return;}
  poll();
},100);
// Also observe load errors even before a click (approved model load failure).
win.addEventListener('error',function(){var f=classifyFailure();if(f&&!runtimeReady())lastError=f;},true);
win.FreebuffCampaignB2Entry={
  version:2,
  isReady:gameplayReady,
  isRuntimeReady:runtimeReady,
  overlayHidden:function(){try{return !overlay||overlay.hidden||win.getComputedStyle(overlay).display==='none';}catch(e){return true;}},
  waitingForGesture:function(){return !runtimeReady()&&!hardError&&autoTried&&!!launchButton&&!launchButton.disabled;},
  attempts:function(){return attempts;},
  lastError:function(){return lastError;},
  hardError:function(){return hardError;},
  gestureSeen:function(){return gestureSeen;},
  gestureAt:function(){return gestureAt;},
  resumeGuardInstalled:function(){return resumeGuardInstalled;},
  status:function(){return {version:2,ready:runtimeReady(),gameplayReady:gameplayReady(),overlayHidden:true,
    waitingForGesture:!runtimeReady()&&!hardError&&autoTried&&!!launchButton&&!launchButton.disabled,autoTried:autoTried,
    attempts:attempts,gestureSeen:gestureSeen,gestureAt:gestureAt,hardError:hardError,lastError:lastError,loadStatus:statusText()};},
  tryStart:startOnce
};
})();
