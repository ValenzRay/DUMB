/* FB-011A B1 Agent Interface host adapter v2 (produces FB-011A campaign).
 * Runs INSIDE the B1 gameplay window after the approved reusable FB-009/FB-010
 * core scripts (settings, audio v2, pause, objective engine, B1 objectives,
 * objective HUD, B1 save, and for Rookie the map engine + B1 map adapter).
 * It mirrors the approved B2 host (freebuff_b2_agent_v1.js + v2 extension) so
 * the unified Agent Interface v2 (heading D.U.M.B. // B1) works unchanged:
 *   - Rookie: B1 minimap / compact MAP opens the interface (MAP default);
 *   - Veteran: PAUSE button at the Rookie minimap anchor (OBJECTIVES default),
 *     no map script, DOM, data or settings are loaded;
 *   - pause controller: rAF gate, frozen gameplay clock, audio suspend, input
 *     reset (settled joystick state is cleared on pause and resume);
 *   - settings: audio mixer gains, look sensitivity, joystick opacity,
 *     Classic 64 presentation;
 *   - Restart Checkpoint -> campaign launcher reloads B1 at its arrival
 *     checkpoint; Exit to Main Menu -> campaign launcher gate;
 *   - objectives: FB-010 HUD + B1 objective view (primary/optional/completed);
 *   - elevator transition: the existing B1 service elevator trip is observed
 *     at the end of its established travel presentation. Only when the
 *     approved B1 progression is resolved does it hand the captured persistent
 *     state to the campaign manager for B2. It never bypasses B1 locks.
 *
 * FB-011A correction: the approved FB-009 pause controller freezes
 * performance.now() and subtracts paused time after resume, while B1 starts
 * touch events with performance.now() and advances them from its rAF loop with
 * the raw rAF timestamp. v2 feeds the loop the same gameplay clock so punches,
 * right-hand interaction reach, NPC dialogue and the scripted encounter keep
 * working after the Agent Interface has been opened once.
 *
 * API (window.FreebuffB1Agent / window.FreebuffAgentHost):
 *   same host contract as FB-009/FB-010 plus objectives + objectiveHud.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffAgentHost)return;
var MODE=(typeof win.FREEBUFF_MAP_MODE!=='undefined')?(win.FREEBUFF_MAP_MODE==='veteran'?'veteran':'rookie'):((typeof releaseDifficulty!=='undefined'&&releaseDifficulty==='veteran')?'veteran':'rookie');
var SUBLEVEL='B1';
function hasMap(){try{return MODE==='rookie'&&!!(win.FreebuffB1Map&&win.FreebuffB1Map.engine&&win.FreebuffB1Map.engine.state);}catch(e){return false;}}
function audio(){return win.FreebuffAgentAudio&&win.FreebuffAgentAudio.defaultMixer;}
function settingsApi(){return win.FreebuffAgentSettings;}
function pauseApi(){return win.FreebuffAgentPause;}
if(!settingsApi()||!audio()||!pauseApi())throw Error('FB-011 B1 agent core scripts are not loaded');
var lastError=null;

// ---- input reset ------------------------------------------------------------
function clearInput(){
  try{if(typeof resetSticks==='function')resetSticks();}catch(e){}
  try{if(typeof move!=='undefined'&&move){move.x=0;move.y=0;}}catch(e){}
  try{if(typeof look!=='undefined'&&look){look.x=0;look.y=0;}}catch(e){}
  try{if(typeof keys!=='undefined'&&keys)for(var k in keys)keys[k]=false;}catch(e){}
  try{if(typeof pendingUse!=='undefined'&&pendingUse&&typeof resetInteraction==='function')resetInteraction();}catch(e){}
}

// ---- settings ---------------------------------------------------------------
var settings=settingsApi().createSettingsEngine({});
var lookSensitivity=1,styleEl=null;
function ensureStyle(){
  if(styleEl&&styleEl.parentNode)return styleEl;
  styleEl=doc.getElementById('fb011-b1-agent-style');
  if(!styleEl){styleEl=doc.createElement('style');styleEl.id='fb011-b1-agent-style';doc.head.appendChild(styleEl);}
  return styleEl;
}
function applyStyle(s){
  var op=Math.max(.25,Math.min(1,Number(s.controls&&s.controls.joystickOpacity)||1));
  var c64=(s.display&&s.display.classic64===false)?'auto':'pixelated';
  ensureStyle().textContent='#move,#look{opacity:'+op+'}'+'#screen,#handLayer .fpHand{image-rendering:'+c64+'!important}';
}
// B1 creates its shared audio context while preparing the world, possibly
// before this script loads. The v2 mixer can track that existing context.
function syncAudio(){
  try{if(typeof tapeContext!=='undefined'&&tapeContext&&audio())audio().track(tapeContext,'sfx');}catch(e){}
}
function applySettings(s){
  lookSensitivity=Math.max(.5,Math.min(2,Number(s.controls&&s.controls.lookSensitivity)||1));
  try{syncAudio();audio().apply(s);}catch(e){lastError='audio-apply: '+e.message;}
  applyStyle(s);
}
settings.subscribe(function(s){applySettings(s);});
setInterval(syncAudio,400);

// ---- pause controller and B1 guards ----------------------------------------
var pause=pauseApi().create({win:win,audio:audio(),onPause:function(){clearInput();},onResume:function(){clearInput();}});
// FB-011A: align B1's rAF loop timestamp with the pause controller's gameplay
// clock (the same clock performance.now() returns). The approved pause queue
// still stops and resumes the loop; only the timestamp value changes.
(function alignRafClock(){
  try{
    var raf=win.requestAnimationFrame;
    if(typeof raf!=='function')return;
    var wrapped=function(cb){
      if(typeof cb!=='function')return raf.call(win,cb);
      return raf.call(win,function(){return cb(pause.clock());});
    };
    wrapped.__fb011aClock=true;
    win.requestAnimationFrame=wrapped;
  }catch(e){lastError='raf-clock: '+e.message;}
})();
function isTransitioning(){
  if(transitioning)return true;
  try{return !!(win.FreebuffB1Save&&win.FreebuffB1Save.isTransitioning&&win.FreebuffB1Save.isTransitioning());}catch(e){return false;}
}
(function installGuards(){
  var prevUpdate=win.update;
  if(typeof prevUpdate==='function'){
    win.update=function(dt){
      if(pause.isPaused())return false;
      if(lookSensitivity===1||typeof look==='undefined'||!look)return prevUpdate.apply(this,arguments);
      var lx=look.x,ly=look.y;look.x=lx*lookSensitivity;look.y=ly*lookSensitivity;
      try{return prevUpdate.apply(this,arguments);}finally{look.x=lx;look.y=ly;}
    };
  }
  ['renderWorld','updateInteraction','updateCombat','advanceDoors','updateElevator','updatePatient','updateReveal','requestAction','toggleDoor'].forEach(function(name){
    try{pause.wrap(win,name,false);}catch(e){}
  });
})();

// ---- B1 service elevator -> campaign transition (B1 -> B2) -----------------
var transitioning=false;
function beginB2Transition(){
  if(transitioning||pause.isPaused())return false;
  // Never bypass the established B1 progression conditions.
  var resolved=false,level=1;
  try{resolved=!!progression.resolved;level=currentLevel;}catch(e){resolved=false;}
  if(!resolved||level!==1)return false;
  transitioning=true;
  try{if(typeof lift!=='undefined'&&lift&&lift.state==='travel')lift.elapsed=3.2;}catch(e){}
  clearInput();
  try{if(typeof pendingUse!=='undefined'&&pendingUse&&typeof resetInteraction==='function')resetInteraction();}catch(e){}
  try{if(win.FreebuffB1Objectives)win.FreebuffB1Objectives.events.elevatorDeparture();}catch(e){lastError='objective-departure: '+e.message;}
  var state=null;
  try{
    if(win.FreebuffB1Save){
      win.FreebuffB1Save.markTransitioning();
      state=win.FreebuffB1Save.capture('b1-departure','B1 service elevator');
    }
  }catch(e){lastError='transition-capture: '+e.message;}
  // Existing B1 audio stops immediately; the campaign launcher then unloads
  // this whole window (loop, timers, listeners, audio and touch bindings).
  try{audio().suspendAll();}catch(e){}
  try{if(typeof tapeContext!=='undefined'&&tapeContext&&tapeContext.suspend)tapeContext.suspend();}catch(e){}
  syncPauseButton();
  if(!state){lastError='transition-capture-missing';return false;}
  var C=win.top&&win.top.FreebuffCampaign;
  if(!C||typeof C.beginTransition!=='function'){lastError='campaign-unavailable';transitioning=false;return false;}
  try{
    var P=C.persistentFromState(state);
    if(P)state.persistent=P;
    var res=C.beginTransition('B2',state);
    if(!res||!res.ok){lastError='transition-refused:'+(res&&res.reason);transitioning=false;return false;}
    return true;
  }catch(e){lastError='transition-start: '+e.message;transitioning=false;return false;}
}
(function wrapElevator(){
  var prevElevator=win.updateElevator;
  if(typeof prevElevator!=='function')return;
  win.updateElevator=function(dt,now){
    if(transitioning)return false; // hold the existing travel presentation
    var moving=false;
    try{moving=typeof lift!=='undefined'&&lift&&lift.state==='travel'&&lift.destination===2&&(lift.elapsed+dt)>=3.2;}catch(e){}
    if(moving){beginB2Transition();return false;} // never enters the B1 placeholder level 2
    return prevElevator.apply(this,arguments);
  };
})();

// ---- pause permission -------------------------------------------------------
function canPause(){
  try{
    if(doc.hidden)return false;
    if(!(typeof releaseStarted!=='undefined'&&releaseStarted)||!(typeof baselineStarted!=='undefined'&&baselineStarted))return false;
    if(!playerStatus.health||playerStatus.health<=0)return false;
    if(typeof inspecting!=='undefined'&&inspecting)return false;
    if(typeof pendingUse!=='undefined'&&pendingUse)return false;
    if(typeof elevatorBusy==='function'&&elevatorBusy())return false;
    if(typeof liftPanelOpen!=='undefined'&&liftPanelOpen)return false;
    if(typeof activeTerminal!=='undefined'&&activeTerminal!==null&&activeTerminal!==undefined)return false;
    if(typeof activeSecurity!=='undefined'&&activeSecurity)return false;
    if(typeof reveal!=='undefined'&&reveal)return false;
    if(isTransitioning())return false;
    if(doc.getElementById('fb011-b1-enter'))return false;
    return true;
  }catch(e){return false;}
}

// ---- Rookie map adoption ----------------------------------------------------
function openMapState(){if(!hasMap())return;try{win.FreebuffB1Map.engine.state.fullOpen=true;win.dispatchEvent(new Event('resize'));}catch(e){}}
function closeMapState(){if(!hasMap())return;try{win.FreebuffB1Map.engine.state.fullOpen=false;win.dispatchEvent(new Event('resize'));}catch(e){}}
function attachMapContent(mount){
  if(!hasMap()||!mount)return null;
  var full=doc.querySelector('.fbmap-full');if(!full)return null;
  var body=full.querySelector('.fbmap-body'),legend=full.querySelector('.fbmap-legend'),loc=full.querySelector('#fbmap-loc');
  if(body&&mount.body)mount.body.appendChild(body);
  if(legend&&mount.legend)mount.legend.appendChild(legend);
  if(loc&&mount.loc)mount.loc.appendChild(loc);
  try{full.style.setProperty('display','none','important');}catch(e){}
  full.dataset.fbagentAdopted='true';
  return {full:full,body:body,legend:legend,loc:loc};
}
function getMapPrefs(){if(!hasMap())return null;try{var p=win.FreebuffB1Map.engine.prefs;return {size:p.size||'medium',hideMinimap:!!p.hideMinimap};}catch(e){return null;}}
function setMapPrefs(patch){
  if(!hasMap()||!patch)return getMapPrefs();
  try{
    var engine=win.FreebuffB1Map.engine,p=engine.prefs,ratios=win.FreebuffMap&&win.FreebuffMap.SIZE_RATIO;
    if(patch.size&&ratios&&ratios[patch.size])p.size=patch.size;
    if(typeof patch.hideMinimap==='boolean')p.hideMinimap=patch.hideMinimap;
    try{win.localStorage.setItem('freebuff_map_prefs_v1',JSON.stringify({size:p.size,hideMinimap:p.hideMinimap}));}catch(e){}
    win.dispatchEvent(new Event('resize'));
  }catch(e){}
  return getMapPrefs();
}

// ---- interface lifecycle ----------------------------------------------------
var uiOpen=false,enterCount=0,leaveCount=0;
function enterInterface(view){
  if(uiOpen)return true;
  if(!canPause())return false;
  enterCount++;
  pause.pause('agent-interface');
  if(hasMap())openMapState();
  uiOpen=true;syncPauseButton();
  return true;
}
function setView(view){if(!uiOpen)return;if(hasMap()&&view==='map'){try{win.dispatchEvent(new Event('resize'));}catch(e){}}}
function leaveInterface(){
  if(!uiOpen&&!pause.isPaused())return false;
  leaveCount++;
  if(hasMap())closeMapState();
  uiOpen=false;pause.resume();clearInput();syncPauseButton();
  return true;
}

// ---- checkpoint restart / exit to main menu (campaign launcher) -------------
function pageApi(){try{return win.top&&win.top.FreebuffCampaignPage?win.top.FreebuffCampaignPage:null;}catch(e){return null;}}
function campaignApi(){try{return win.top&&win.top.FreebuffCampaign?win.top.FreebuffCampaign:null;}catch(e){return null;}}
function canRestart(){
  try{
    var C=campaignApi();if(!C||typeof C.peek!=='function')return false;
    var p=C.peek();
    return !!(p&&p.valid&&p.checkpoint&&p.checkpoint.sublevel===SUBLEVEL);
  }catch(e){return false;}
}
function restartCheckpoint(){
  if(win.FreebuffAgentInterface&&win.FreebuffAgentInterface.isOpen())win.FreebuffAgentInterface.close('restart');
  var pg=pageApi();if(!pg||typeof pg.restartCheckpoint!=='function')return {ok:false,reason:'campaign-page-unavailable'};
  try{return pg.restartCheckpoint();}catch(e){return {ok:false,reason:String(e&&e.message||e)};}
}
function exitToMainMenu(){
  var pg=pageApi();if(!pg||typeof pg.returnToMainMenu!=='function')return {ok:false,reason:'campaign-page-unavailable'};
  try{return pg.returnToMainMenu();}catch(e){return {ok:false,reason:String(e&&e.message||e)};}
}
function restoreDefaults(){var r=settings.reset();if(hasMap())setMapPrefs({size:'medium',hideMinimap:false});return r;}

// ---- objectives (FB-010 engine + HUD unchanged) -----------------------------
var O=win.FreebuffB1Objectives&&win.FreebuffB1Objectives.engine?win.FreebuffB1Objectives:null;
var objectiveEngine=O?O.engine:null;
function hasObjectives(){return !!objectiveEngine;}
function defaultView(){return hasMap()?'map':'objectives';}
function getObjectiveView(){try{return O.viewModel(SUBLEVEL);}catch(e){return {sublevel:SUBLEVEL,sections:[],total:0};}}
function subscribeObjectives(fn){if(typeof fn!=='function'||!objectiveEngine)return function(){};return objectiveEngine.on('change',fn);}
function notificationSuppressed(){
  try{
    if(uiOpen)return true;
    if(doc.hidden)return true;
    if(!(typeof releaseStarted!=='undefined'&&releaseStarted))return true;
    if(typeof inspecting!=='undefined'&&inspecting)return true;
    if(typeof pendingUse!=='undefined'&&pendingUse)return true;
    if(typeof liftPanelOpen!=='undefined'&&liftPanelOpen)return true;
    if(typeof activeTerminal!=='undefined'&&activeTerminal!==null)return true;
    if(typeof activeSecurity!=='undefined'&&activeSecurity)return true;
    if(typeof reveal!=='undefined'&&reveal)return true;
    if(isTransitioning())return true;
    return false;
  }catch(e){return false;}
}
var hud=null;
try{
  if(objectiveEngine&&win.FreebuffObjectiveHud&&typeof win.FreebuffObjectiveHud.install==='function'){
    hud=win.FreebuffObjectiveHud.install({engine:objectiveEngine,win:win,isSuppressed:notificationSuppressed,displayMs:3000,fadeMs:350});
  }
}catch(e){hud=null;lastError='objective-hud: '+e.message;}

// ---- Veteran PAUSE button (Rookie minimap anchor) --------------------------
var pauseBtn=null;
function installPauseButton(){
  if(hasMap()||pauseBtn)return;
  var css='.fbagent-pause{position:fixed;z-index:8;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:0 10px;border:1px solid rgba(137,180,139,.55);border-radius:2px;background:rgba(7,17,12,.58);color:#b9d6b9;font:bold 10px/1 monospace;letter-spacing:.12em;text-shadow:0 0 4px rgba(157,255,138,.25);touch-action:none;cursor:pointer;-webkit-tap-highlight-color:transparent;pointer-events:auto;'
    +'top:calc(env(safe-area-inset-top,0px) + 30px);left:calc(env(safe-area-inset-left,0px) + 10px)}'
    +'.fbagent-pause .bars{display:inline-flex;gap:2px}.fbagent-pause .bars i{display:block;width:3px;height:10px;background:currentColor}'
    +'.fbagent-pause:active{background:#b9ffc0;color:#0a170e}'
    +'.fbagent-pause[data-suppressed="true"]{opacity:.42;pointer-events:none}'
    +'.fbagent-pause[hidden]{display:none!important}';
  var st=doc.createElement('style');st.id='fbagent-pause-style';st.textContent=css;doc.head.appendChild(st);
  pauseBtn=doc.createElement('button');
  pauseBtn.type='button';pauseBtn.id='fbagent-pause';pauseBtn.className='fbagent-pause';
  pauseBtn.setAttribute('role','button');pauseBtn.setAttribute('aria-label','Pause game and open Agent Interface');pauseBtn.title='PAUSE';
  pauseBtn.innerHTML='<span class="bars" aria-hidden="true"><i></i><i></i></span><span>PAUSE</span>';
  doc.body.appendChild(pauseBtn);
  var lastTap=0;
  function tap(e){
    if(e.cancelable)e.preventDefault();e.stopPropagation();
    var t=Date.now();if(t-lastTap<300)return;lastTap=t;
    if(win.FreebuffAgentInterface)win.FreebuffAgentInterface.open('settings');
  }
  pauseBtn.addEventListener('pointerdown',tap,{passive:false});
  pauseBtn.addEventListener('touchstart',tap,{passive:false});
  pauseBtn.addEventListener('click',function(e){if(e.cancelable)e.preventDefault();e.stopPropagation();},{passive:false});
}
function syncPauseButton(){
  if(!pauseBtn)return;
  var setup=doc.getElementById('tapeSetup');
  var setupVisible=!!(setup&&setup.style.display!=='none');
  var enter=doc.getElementById('fb011-b1-enter');
  pauseBtn.hidden=uiOpen||setupVisible||!!enter;
  pauseBtn.dataset.suppressed=String(!canPause());
}
installPauseButton();
setInterval(syncPauseButton,150);

// ---- Rookie minimap / compact MAP access -----------------------------------
function blockEvt(e){if(e.cancelable)e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}
function mapAccessTarget(t){return !!(t&&t.closest&&(t.closest('[data-fbmap-ui="minimap"]')||t.closest('[data-fbmap-ui="compact"]')));}
function onMapAccess(e){
  if(!hasMap())return;
  if(!mapAccessTarget(e.target))return;
  var iface=win.FreebuffAgentInterface;if(!iface)return;
  if(iface.isOpen()){blockEvt(e);return;}
  if(!canPause())return;
  blockEvt(e);
  iface.open('map');
}
win.addEventListener('pointerdown',onMapAccess,true);
win.addEventListener('touchstart',onMapAccess,true);
win.addEventListener('click',onMapAccess,true);

// ---- host object ------------------------------------------------------------
var host={
  version:2,
  sublevel:SUBLEVEL,sublevelLabel:SUBLEVEL,
  roleId:MODE,role:MODE==='veteran'?'VETERAN AGENT':'ROOKIE AGENT',
  hasMap:hasMap,
  hasObjectives:hasObjectives,defaultView:defaultView,getObjectiveView:getObjectiveView,subscribeObjectives:subscribeObjectives,
  objectives:objectiveEngine,objectiveHud:hud,isObjectiveNotificationSuppressed:notificationSuppressed,
  settings:settings,audio:audio(),pause:pause,
  canPause:canPause,isUiOpen:function(){return uiOpen;},
  enterInterface:enterInterface,setView:setView,leaveInterface:leaveInterface,
  attachMapContent:attachMapContent,
  getMapPrefs:getMapPrefs,setMapPrefs:setMapPrefs,resetMapPrefs:function(){return setMapPrefs({size:'medium',hideMinimap:false});},
  canRestart:canRestart,restartCheckpoint:restartCheckpoint,exitToMainMenu:exitToMainMenu,
  restoreDefaults:restoreDefaults,applySettings:applySettings,clearInput:clearInput,
  refreshPauseButton:syncPauseButton,
  beginB2Transition:beginB2Transition,isTransitioning:isTransitioning,
  asyncStatus:function(){
    return {
      version:2,sublevel:SUBLEVEL,roleId:MODE,role:host.role,hasMap:hasMap(),
      uiOpen:uiOpen,canPause:canPause(),pause:pause.status(),audio:audio().status(),
      settings:settings.get(),mapPrefs:getMapPrefs(),canRestart:canRestart(),transitioning:isTransitioning(),
      objectives:O&&O.status?O.status():null,objectiveHud:hud&&hud.status?hud.status():null,lastError:lastError,
      pauseButton:pauseBtn?{visible:!pauseBtn.hidden,suppressed:pauseBtn.dataset.suppressed==='true',rect:(function(){var r=pauseBtn.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};})()}:null,
      enterCount:enterCount,leaveCount:leaveCount
    };
  }
};
win.FreebuffAgentHost=host;
win.FreebuffB1Agent=host;
win.FREEBUFF_B1_AGENT_READY=true;
applySettings(settings.get());
syncAudio();
})();
