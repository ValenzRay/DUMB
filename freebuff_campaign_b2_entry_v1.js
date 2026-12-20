/* FB-011A campaign B2 entry path v1.
 * Runs INSIDE the B2 scene window when B2 is entered through the campaign
 * manager. The approved standalone B2 development launcher (#briefingLaunch
 * with review text and the ENTER B2 button) is hidden and never shown. The
 * approved #briefingEnter handler still performs the real initialization
 * (AudioContext, approved briefing recording decode, runtime ready). The
 * campaign entry triggers it automatically once the approved model is ready.
 * If the browser blocks audio without a user gesture (iOS Safari), the same
 * handler is triggered automatically by the first touch or key press inside
 * B2; no confirmation screen, button or extra step is shown.
 * The approved standalone page playtest_b2_scientist_v81_scene.html is not
 * modified. Only this campaign entry script hides its development overlay.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffCampaignB2Entry)return;
var overlay=doc.getElementById('briefingLaunch');
var launchButton=doc.getElementById('briefingEnter');
var loadStatus=doc.getElementById('briefingLoad');
var attempts=0,lastError=null,gestureBound=false,pollTimer=null;
function runtimeReady(){try{return !!(win.B2BriefingRuntime&&win.B2BriefingRuntime.ready===true);}catch(e){return false;}}
function hideLauncher(){
  try{if(overlay){overlay.hidden=true;overlay.setAttribute('aria-hidden','true');overlay.style.setProperty('display','none','important');}}catch(e){}
  try{var box=overlay&&overlay.querySelector('section');if(box)box.style.setProperty('display','none','important');}catch(e){}
  try{var st=doc.getElementById('fb011a-b2-entry-style');if(!st){st=doc.createElement('style');st.id='fb011a-b2-entry-style';st.textContent='#briefingLaunch{display:none!important}';doc.head.appendChild(st);}}catch(e){}
}
function startOnce(){
  if(runtimeReady())return true;
  if(!launchButton||launchButton.disabled)return false;
  attempts++;
  try{launchButton.click();}catch(e){lastError=String(e&&e.message||e);}
  return runtimeReady();
}
function onGesture(){
  if(runtimeReady())return;
  hideLauncher();
  startOnce();
  // A second attempt in the same gesture covers a handler that was still busy.
  if(!runtimeReady()){try{setTimeout(startOnce,0);}catch(e){}}
}
function bindGesture(){
  if(gestureBound)return;gestureBound=true;
  var opts={capture:true,passive:true};
  try{win.addEventListener('pointerdown',onGesture,opts);}catch(e){}
  try{win.addEventListener('touchstart',onGesture,opts);}catch(e){}
  try{win.addEventListener('mousedown',onGesture,opts);}catch(e){}
  try{win.addEventListener('keydown',onGesture,{capture:true});}catch(e){}
}
function poll(){
  if(runtimeReady()){hideLauncher();return;}
  if(pollTimer){try{clearInterval(pollTimer);}catch(e){}pollTimer=null;}
  hideLauncher();
  startOnce();
  if(runtimeReady()){hideLauncher();return;}
  // The approved model or button may still be loading; retry automatically.
  var tries=0;
  pollTimer=setInterval(function(){
    if(runtimeReady()){try{clearInterval(pollTimer);}catch(e){}pollTimer=null;hideLauncher();return;}
    hideLauncher();
    if(!launchButton||launchButton.disabled)return;
    if(++tries>40){try{clearInterval(pollTimer);}catch(e){}pollTimer=null;return;}
    startOnce();
    if(runtimeReady()){try{clearInterval(pollTimer);}catch(e){}pollTimer=null;hideLauncher();}
  },250);
}
hideLauncher();
bindGesture();
if(launchButton&&!launchButton.disabled)poll();else{
  var wait=setInterval(function(){
    if(runtimeReady()){try{clearInterval(wait);}catch(e){}hideLauncher();return;}
    hideLauncher();
    if(!launchButton||launchButton.disabled)return;
    try{clearInterval(wait);}catch(e){}
    poll();
  },120);
}
if(loadStatus){try{loadStatus.textContent='';}catch(e){}}
win.FreebuffCampaignB2Entry={
  version:1,
  isReady:runtimeReady,
  overlayHidden:function(){try{return !overlay||overlay.hidden||win.getComputedStyle(overlay).display==='none';}catch(e){return true;}},
  attempts:function(){return attempts;},
  lastError:function(){return lastError;},
  tryStart:startOnce
};
})();
