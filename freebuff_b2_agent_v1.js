/* FB-009 B2 Agent Interface floor adapter v1.
 * Runs INSIDE the B2 gameplay window (added as a script by
 * freebuff_b2_agent_gate_v1.js) after the approved map / save scripts and
 * after freebuff_agent_settings_v1.js, freebuff_agent_audio_v1.js and
 * freebuff_agent_pause_v1.js.
 *
 * This file is the only FB-009 file that knows B2. It connects the reusable
 * Agent Interface core to the approved B2 scene:
 *   - settings -> audio mixer categories, look sensitivity (tick wrapper),
 *     joystick opacity (CSS), Classic 64 filter presentation (CSS);
 *   - pause controller -> rAF gate, frozen gameplay clock, audio suspend,
 *     input reset and guards on the approved scene functions;
 *   - Rookie -> adopts the approved map full-screen content into the unified
 *     interface and opens it through engine.state.fullOpen (no map logic is
 *     changed or copied); minimap prefs stay in freebuff_map_prefs_v1;
 *   - Veteran -> creates the compact PAUSE button at the same safe-area HUD
 *     anchor as the Rookie minimap; no map code, DOM or data is loaded;
 *   - checkpoint restart -> approved FreebuffB2Save.restartFromCheckpoint();
 *   - exit to main menu -> parent FreebuffB2SaveGate.exitToMainMenu().
 *
 * Sublevel hooks for future levels (see FB-009_AGENT_INTERFACE.md):
 *   window.FreebuffAgentHost = { sublevel, role, hasMap, settings, audio,
 *     pause, canPause, enterInterface, setView, leaveInterface,
 *     attachMapContent, getMapPrefs/setMapPrefs, canRestart,
 *     restartCheckpoint, exitToMainMenu, restoreDefaults }
 * A B3 adapter provides the same host object; the interface core never needs
 * to change. FreebuffAgentAudio.setCreationHint('dialogue'|'music') or
 * FreebuffAgentAudio.attach(ctx,'music') connects new audio buses.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffAgentHost)return;
var MODE=win.FREEBUFF_MAP_MODE==='veteran'?'veteran':'rookie';
var SUBLEVEL='B2';
function hasMap(){try{return MODE==='rookie'&&!!(win.FreebuffB2Map&&win.FreebuffB2Map.engine&&win.FreebuffB2Map.engine.state);}catch(e){return false;}}
function audio(){return win.FreebuffAgentAudio&&win.FreebuffAgentAudio.defaultMixer;}
function settingsApi(){return win.FreebuffAgentSettings;}
function pauseApi(){return win.FreebuffAgentPause;}
if(!settingsApi()||!audio()||!pauseApi())throw Error('FB-009 agent core scripts are not loaded');

// ---- input reset ------------------------------------------------------------
function clearInput(){
  try{if(typeof resetSticks==='function')resetSticks();}catch(e){}
  try{if(typeof pendingUse!=='undefined')pendingUse=null;}catch(e){}
  try{if(typeof setHandPose==='function')setHandPose(0);}catch(e){}
  try{if(typeof keys!=='undefined'&&keys&&typeof keys.clear==='function')keys.clear();}catch(e){}
  try{if(typeof moveStick==='object'&&moveStick){moveStick.x=0;moveStick.y=0;}}catch(e){}
  try{if(typeof lookStick==='object'&&lookStick){lookStick.x=0;lookStick.y=0;}}catch(e){}
}

// ---- settings ---------------------------------------------------------------
var settings=settingsApi().createSettingsEngine({});
var lookSensitivity=1;
var styleEl=null;
function ensureStyle(){
  if(styleEl&&styleEl.parentNode)return styleEl;
  styleEl=doc.getElementById('fbagent-b2-style');
  if(!styleEl){styleEl=doc.createElement('style');styleEl.id='fbagent-b2-style';doc.head.appendChild(styleEl);}
  return styleEl;
}
function applyStyle(s){
  var op=Math.max(.25,Math.min(1,Number(s.controls&&s.controls.joystickOpacity)||1));
  var c64=(s.display&&s.display.classic64===false)?'auto':'pixelated';
  ensureStyle().textContent=
    '#move,#look{opacity:'+op+'}'+
    '#screen,#rookieCue,#handLayer .fpHand{image-rendering:'+c64+'!important}';
}
function applySettings(s){
  lookSensitivity=Math.max(.5,Math.min(2,Number(s.controls&&s.controls.lookSensitivity)||1));
  try{audio().apply(s);}catch(e){}
  applyStyle(s);
}
settings.subscribe(function(s){applySettings(s);});

// Briefing voice context: the approved scene creates its AudioContext inside
// the #briefingEnter click handler. Mark that creation as the dialogue bus.
doc.addEventListener('click',function(e){
  var t=e.target;
  if(t&&t.closest&&t.closest('#briefingEnter')){try{audio().setCreationHint('dialogue',150);}catch(err){}}
},true);

// ---- pause controller and B2 guards ----------------------------------------
var pause=pauseApi().create({
  win:win,audio:audio(),
  onPause:function(){clearInput();},
  onResume:function(){clearInput();}
});
(function installGuards(){
  // tick gets look sensitivity on top of the pause guard.
  var prevTick=win.tick;
  if(typeof prevTick==='function'){
    win.tick=function(dt){
      if(pause.isPaused())return false;
      if(lookSensitivity===1||typeof lookStick==='undefined'||!lookStick)return prevTick.apply(this,arguments);
      var sx=lookStick.x,sy=lookStick.y;
      lookStick.x=sx*lookSensitivity;lookStick.y=sy*lookSensitivity;
      try{return prevTick.apply(this,arguments);}finally{lookStick.x=sx;lookStick.y=sy;}
    };
  }
  ['render','stepDoors','updateInteraction','updateHandMotion','advanceUnstable','useDoor','requestAction'].forEach(function(name){
    try{pause.wrap(win,name,false);}catch(e){}
  });
  try{
    if(typeof B2Acoustics==='object'&&B2Acoustics){
      ['mix','advanceFeet'].forEach(function(name){
        var fn=B2Acoustics[name];if(typeof fn!=='function')return;
        B2Acoustics[name]=function(){if(pause.isPaused())return false;return fn.apply(this,arguments);};
      });
    }
  }catch(e){}
  try{
    var R=win.B2BriefingRuntime;
    if(R&&typeof R.tick==='function'){
      var rt=R.tick;R.tick=function(){if(pause.isPaused())return false;return rt.apply(this,arguments);};
    }
  }catch(e){}
})();

// ---- pause permission (cinematics / reading / terminal / busy) -------------
function canPause(){
  try{
    if(doc.hidden)return false;
    var R=win.B2BriefingRuntime;
    if(!R||!R.ready)return false;
    if(typeof R.locked==='function'&&R.locked())return false;
    var v=win.FrankHUDCheckpointView?win.FrankHUDCheckpointView():null;
    if(v&&v.cut)return false;
    if(typeof signReading!=='undefined'&&signReading)return false;
    if(typeof activeTerminal!=='undefined'&&activeTerminal!==null)return false;
    if(typeof pendingUse!=='undefined'&&pendingUse)return false;
    if(hasMap()){
      var m=win.FreebuffB2Map&&win.FreebuffB2Map.status?win.FreebuffB2Map.status():null;
      if(m&&typeof m.gameplayRunning==='boolean'&&!m.gameplayRunning)return false;
    }
    return true;
  }catch(e){return false;}
}

// ---- Rookie map adoption ----------------------------------------------------
function openMapState(){
  if(!hasMap())return;
  try{
    win.FreebuffB2Map.engine.state.fullOpen=true;
    win.dispatchEvent(new Event('resize'));
  }catch(e){}
}
function closeMapState(){
  if(!hasMap())return;
  try{
    win.FreebuffB2Map.engine.state.fullOpen=false;
    win.dispatchEvent(new Event('resize'));
  }catch(e){}
}
function attachMapContent(mount){
  if(!hasMap()||!mount)return null;
  var full=doc.querySelector('.fbmap-full');
  if(!full)return null;
  var body=full.querySelector('.fbmap-body');
  var legend=full.querySelector('.fbmap-legend');
  var loc=full.querySelector('#fbmap-loc');
  if(body&&mount.body)mount.body.appendChild(body);
  if(legend&&mount.legend)mount.legend.appendChild(legend);
  if(loc&&mount.loc)mount.loc.appendChild(loc);
  // The approved map dialog shell stays in the document but is not shown:
  // its content now lives inside the unified Agent Interface.
  try{full.style.setProperty('display','none','important');}catch(e){}
  full.dataset.fbagentAdopted='true';
  return {full:full,body:body,legend:legend,loc:loc};
}
function getMapPrefs(){
  if(!hasMap())return null;
  try{var p=win.FreebuffB2Map.engine.prefs;return {size:p.size||'medium',hideMinimap:!!p.hideMinimap};}catch(e){return null;}
}
function setMapPrefs(patch){
  if(!hasMap()||!patch)return getMapPrefs();
  try{
    var engine=win.FreebuffB2Map.engine,p=engine.prefs;
    var ratios=win.FreebuffMap&&win.FreebuffMap.SIZE_RATIO;
    if(patch.size&&ratios&&ratios[patch.size])p.size=patch.size;
    if(typeof patch.hideMinimap==='boolean')p.hideMinimap=patch.hideMinimap;
    try{win.localStorage.setItem('freebuff_map_prefs_v1',JSON.stringify({size:p.size,hideMinimap:p.hideMinimap}));}catch(e){}
    win.dispatchEvent(new Event('resize'));
  }catch(e){}
  return getMapPrefs();
}

// ---- interface lifecycle host hooks ----------------------------------------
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
function setView(view){
  if(!uiOpen)return;
  if(hasMap()&&view==='map'){
    // Settings hides the map view; returning to MAP requests a fresh draw.
    try{win.dispatchEvent(new Event('resize'));}catch(e){}
  }
}
function leaveInterface(){
  if(!uiOpen&&!pause.isPaused())return false;
  leaveCount++;
  if(hasMap())closeMapState();
  uiOpen=false;
  pause.resume();
  clearInput();
  syncPauseButton();
  return true;
}

// ---- checkpoint restart (approved FB-008 system) ---------------------------
function gateApi(){
  try{return win.parent&&win.parent.FreebuffB2SaveGate?win.parent.FreebuffB2SaveGate:null;}catch(e){return null;}
}
function canRestart(){
  try{
    var g=gateApi();
    if(!g||typeof g.peek!=='function')return false;
    var p=g.peek();
    return !!(p&&p.valid);
  }catch(e){return false;}
}
function restartCheckpoint(){
  var api=win.FreebuffB2Save;
  if(!api||typeof api.restartFromCheckpoint!=='function')return {ok:false,reason:'adapter-missing'};
  // Close the interface first: the approved restore path runs exactly as it
  // does for Continue / dev restart, in the same task before the next frame.
  if(win.FreebuffAgentInterface&&win.FreebuffAgentInterface.isOpen())win.FreebuffAgentInterface.close('restart');
  try{return api.restartFromCheckpoint();}catch(e){return {ok:false,reason:String(e&&e.message||e)};}
}
function exitToMainMenu(){
  var g=gateApi();
  if(!g||typeof g.exitToMainMenu!=='function')return {ok:false,reason:'gate-unavailable'};
  try{var r=g.exitToMainMenu();return r&&typeof r==='object'?r:{ok:true};}catch(e){return {ok:false,reason:String(e&&e.message||e)};}
}
function restoreDefaults(){
  var r=settings.reset();
  if(hasMap())setMapPrefs({size:'medium',hideMinimap:false});
  return r;
}

// ---- Veteran PAUSE button (same HUD anchor as the Rookie minimap) ----------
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
  var overlay=doc.getElementById('briefingLaunch');
  var overlayVisible=!!(overlay&&!overlay.hidden);
  var hide=uiOpen||overlayVisible;
  pauseBtn.hidden=hide;
  pauseBtn.dataset.suppressed=String(!canPause());
}
installPauseButton();
setInterval(syncPauseButton,150);

// ---- Rookie minimap / compact MAP access -----------------------------------
function blockEvt(e){if(e.cancelable)e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}
function mapAccessTarget(t){
  return !!(t&&t.closest&&(t.closest('[data-fbmap-ui="minimap"]')||t.closest('[data-fbmap-ui="compact"]')));
}
function onMapAccess(e){
  if(!hasMap())return;
  if(!mapAccessTarget(e.target))return;
  var iface=win.FreebuffAgentInterface;
  if(!iface)return;
  if(iface.isOpen()){blockEvt(e);return;}
  if(!canPause())return; // cutscene / reading / busy: approved map stays blocked
  blockEvt(e);
  iface.open('map');
}
win.addEventListener('pointerdown',onMapAccess,true);
win.addEventListener('touchstart',onMapAccess,true);
win.addEventListener('click',onMapAccess,true);

// ---- host object ------------------------------------------------------------
var host={
  version:1,
  sublevel:SUBLEVEL,sublevelLabel:SUBLEVEL,
  roleId:MODE,role:MODE==='veteran'?'VETERAN AGENT':'ROOKIE AGENT',
  hasMap:hasMap,
  settings:settings,audio:audio(),pause:pause,
  canPause:canPause,
  isUiOpen:function(){return uiOpen;},
  enterInterface:enterInterface,setView:setView,leaveInterface:leaveInterface,
  attachMapContent:attachMapContent,
  getMapPrefs:getMapPrefs,setMapPrefs:setMapPrefs,resetMapPrefs:function(){return setMapPrefs({size:'medium',hideMinimap:false});},
  canRestart:canRestart,restartCheckpoint:restartCheckpoint,exitToMainMenu:exitToMainMenu,
  restoreDefaults:restoreDefaults,applySettings:applySettings,clearInput:clearInput,
  refreshPauseButton:syncPauseButton,
  asyncStatus:function(){
    return {
      version:1,sublevel:SUBLEVEL,roleId:MODE,role:host.role,hasMap:hasMap(),
      uiOpen:uiOpen,canPause:canPause(),pause:pause.status(),audio:audio().status(),
      settings:settings.get(),mapPrefs:getMapPrefs(),canRestart:canRestart(),
      pauseButton:pauseBtn?{visible:!pauseBtn.hidden,suppressed:pauseBtn.dataset.suppressed==='true',rect:(function(){var r=pauseBtn.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};})()}:null,
      enterCount:enterCount,leaveCount:leaveCount
    };
  }
};
win.FreebuffAgentHost=host;
win.FreebuffB2Agent=host;
applySettings(settings.get());
})();
