/* FB-009 Freebuff unified Agent Interface v1 (core, sublevel-independent).
 * Loaded inside the gameplay window AFTER the floor adapter
 * (freebuff_b2_agent_v1.js for B2) and after the approved map engine when the
 * role has a map.
 *
 * Builds one interface used by both difficulties:
 *   heading  D.U.M.B. // <sublevel>   +   AGENT INTERFACE
 *   controls MAP (Rookie only), SETTINGS, RESTART CHECKPOINT,
 *            EXIT TO MAIN MENU, RESUME GAME (always visible in the header)
 *   MAP / SETTINGS replace the content area; confirmation dialogs run inside
 *   the same interface.
 * For Rookie the approved FB-007 full-screen map DOM (canvas, legend,
 * location line) is adopted unchanged into the MAP view. For Veteran no map
 * DOM exists and no MAP tab, map view or map settings are created.
 *
 * All floor-specific work goes through window.FreebuffAgentHost:
 *   sublevel, role, hasMap, settings, audio, pause, canPause,
 *   enterInterface(view), setView(view), leaveInterface(),
 *   attachMapContent({body,legend,loc}), getMapPrefs(), setMapPrefs(patch),
 *   canRestart(), restartCheckpoint(), exitToMainMenu(), restoreDefaults().
 *
 * DOM: #fbagent (dialog). Public API: window.FreebuffAgentInterface
 *   open(view?) / close(reason?) / setView(view) / isOpen() / currentView()
 *   status()
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffAgentInterface)return;
var host=win.FreebuffAgentHost;
if(!host||!host.settings)throw Error('FB-009 Agent Interface: host adapter is not loaded');

var RANGES=[
  {path:'audio.master',label:'MASTER VOLUME',section:'audio',min:0,max:100,step:5},
  {path:'audio.music',label:'MUSIC VOLUME',section:'audio',min:0,max:100,step:5},
  {path:'audio.sfx',label:'SOUND EFFECTS VOLUME',section:'audio',min:0,max:100,step:5},
  {path:'audio.dialogue',label:'DIALOGUE VOLUME',section:'audio',min:0,max:100,step:5},
  {path:'controls.lookSensitivity',label:'LOOK SENSITIVITY',section:'controls',min:50,max:200,step:10},
  {path:'controls.joystickOpacity',label:'TOUCH JOYSTICK OPACITY',section:'controls',min:25,max:100,step:5}
];
var CONFIRMS={
  restart:{title:'RESTART CHECKPOINT',text:'Progress since the last checkpoint will be lost. Restore the most recent valid checkpoint?',yes:'RESTART CHECKPOINT'},
  exit:{title:'EXIT TO MAIN MENU',text:'Unsaved progress will be lost. The most recent valid checkpoint is kept. Return to the main menu?',yes:'EXIT TO MAIN MENU'},
  defaults:{title:'RESTORE DEFAULTS',text:'Restore all settings to their approved defaults? Campaign progress is not changed.',yes:'RESTORE DEFAULTS'}
};
var CSS=[
'#fbagent.fbagent{position:fixed;inset:0;z-index:70;display:none;flex-direction:column;background:radial-gradient(ellipse at 50% 46%,#0b1b12 0%,#07110c 62%,#040906 100%);color:#bcd7bd;font-family:monospace;touch-action:none;-webkit-user-select:none;user-select:none;overflow:hidden}',
'#fbagent.fbagent[data-open="true"]{display:flex}',
'#fbagent.fbagent[hidden]{display:none!important}',
'#fbagent.fbagent::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.16;background:repeating-linear-gradient(0deg,rgba(170,220,176,.20) 0px,rgba(170,220,176,.20) 1px,transparent 1px,transparent 3px);mix-blend-mode:screen}',
'#fbagent .fbagent-top{position:relative;z-index:1;display:flex;align-items:center;gap:10px;padding:max(6px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) 6px max(10px,env(safe-area-inset-left,0px));border-bottom:1px solid rgba(137,180,139,.28);flex:none}',
'#fbagent .fbagent-title{display:flex;flex-direction:column;gap:2px;min-width:0}',
'#fbagent .fbagent-sig{font:bold 13px/1.1 monospace;letter-spacing:.14em;color:#b9ffc0;text-shadow:0 0 7px rgba(157,255,138,.28);white-space:nowrap}',
'#fbagent .fbagent-sub{font:9px/1.1 monospace;letter-spacing:.16em;color:rgba(154,190,156,.76);white-space:nowrap}',
'#fbagent .fbagent-loc{flex:1;min-width:0;text-align:center;font:bold 11px/1.2 monospace;letter-spacing:.08em;color:#d7e8d2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
'#fbagent .fbagent-resume{flex:none;min-height:36px;padding:0 12px;border:1px solid rgba(157,255,138,.55);border-radius:2px;background:rgba(22,44,29,.72);color:#d9ffd6;font:bold 11px/1 monospace;letter-spacing:.1em;touch-action:manipulation;cursor:pointer}',
'#fbagent .fbagent-resume:active{background:#b9ffc0;color:#0a170e}',
'#fbagent .fbagent-nav{position:relative;z-index:1;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px max(10px,env(safe-area-inset-right,0px)) 6px max(10px,env(safe-area-inset-left,0px));border-bottom:1px solid rgba(137,180,139,.22);background:rgba(4,10,7,.42);flex:none}',
'#fbagent .fbagent-navgap{flex:1 1 8px;min-width:0}',
'#fbagent .fbagent-tab,#fbagent .fbagent-act,#fbagent .fbagent-toggle,#fbagent .fbagent-seg button{min-height:34px;padding:0 11px;border:1px solid rgba(137,180,139,.34);border-radius:2px;background:rgba(10,24,16,.72);color:#b7d3b7;font:bold 10px/1 monospace;letter-spacing:.09em;touch-action:manipulation;cursor:pointer}',
'#fbagent .fbagent-tab[data-active="true"],#fbagent .fbagent-toggle[data-active="true"],#fbagent .fbagent-seg button[data-active="true"]{border-color:#9dff8a;color:#dcffd8;background:rgba(34,68,44,.8);box-shadow:0 0 6px rgba(157,255,138,.18)}',
'#fbagent .fbagent-act:active,#fbagent .fbagent-tab:active,#fbagent .fbagent-toggle:active,#fbagent .fbagent-seg button:active{background:#b9ffc0;color:#0a170e}',
'#fbagent .fbagent-act:disabled{opacity:.45;cursor:default}',
'#fbagent .fbagent-body{position:relative;z-index:1;flex:1;min-height:0;display:flex}',
'#fbagent .fbagent-view{flex:1;min-width:0;min-height:0}',
'#fbagent .fbagent-view[hidden]{display:none!important}',
'#fbagent .fbagent-view[data-fbagent-view="map"]{display:flex;flex-direction:column}',
'#fbagent .fbagent-mapbody{position:relative;flex:1;min-height:0;display:flex}',
'#fbagent .fbagent-mapbody>.fbmap-body{flex:1;min-height:0}',
'#fbagent .fbagent-mapbottom{flex:none;display:flex;align-items:center;padding:6px max(12px,env(safe-area-inset-right,0px)) max(7px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));border-top:1px solid rgba(137,180,139,.28);background:rgba(4,10,7,.55)}',
'#fbagent .fbagent-maplegend{display:flex;flex:1;min-width:0}',
'#fbagent .fbagent-scroll{overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:8px max(10px,env(safe-area-inset-right,0px)) max(10px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px))}',
'#fbagent [data-fbagent-scroll="true"] *{touch-action:pan-y!important}',
'#fbagent .fbagent-sec{margin:0 0 8px;padding:7px 9px;border:1px solid rgba(137,180,139,.24);border-radius:2px;background:rgba(8,20,13,.55)}',
'#fbagent .fbagent-sec h3{margin:0 0 6px;font:bold 10px/1 monospace;letter-spacing:.14em;color:#9dff8a}',
'#fbagent .fbagent-rows{display:grid;grid-template-columns:repeat(auto-fit,minmax(255px,1fr));gap:4px 18px}',
'#fbagent .fbagent-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:34px}',
'#fbagent .fbagent-label{flex:1 1 120px;font:bold 10px/1.2 monospace;letter-spacing:.07em;color:#cfe2c8}',
'#fbagent .fbagent-row output{flex:none;width:42px;text-align:right;font:bold 10px/1 monospace;color:#f0d79f}',
'#fbagent .fbagent-row input[type="range"]{flex:1 1 130px;min-width:110px;width:100%;height:30px;margin:0;accent-color:#9dff8a;background:transparent;font:11px monospace}',
'#fbagent .fbagent-seg{display:inline-flex;gap:4px;flex-wrap:wrap}',
'#fbagent .fbagent-note{margin:5px 0 0;font:9px/1.4 monospace;letter-spacing:.03em;color:rgba(185,214,186,.72)}',
'#fbagent .fbagent-defaultsrow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:2px 0 4px}',
'#fbagent #fbagent-msg{color:#f0d79f;min-height:12px;margin:4px 0 0;font:10px/1.35 monospace}',
'#fbagent .fbagent-confirm{position:absolute;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(2,7,4,.72)}',
'#fbagent .fbagent-confirm[hidden]{display:none!important}',
'#fbagent .fbagent-confirm-card{width:100%;max-width:420px;max-height:100%;overflow:auto;padding:12px 14px;border:1px solid #c9a25e;border-radius:2px;background:#1b2617;color:#f4e2b8;box-shadow:0 0 18px rgba(0,0,0,.55)}',
'#fbagent .fbagent-confirm-card h3{margin:0 0 6px;font:bold 11px/1.2 monospace;letter-spacing:.12em;color:#f0d79f}',
'#fbagent .fbagent-confirm-card p{margin:0 0 9px;font:11px/1.45 monospace;color:#f4e2b8}',
'#fbagent .fbagent-confirm-err{color:#ffb3a3!important}',
'#fbagent .fbagent-confirm-acts{display:flex;gap:8px;flex-wrap:wrap}',
'#fbagent .fbagent-confirm-acts button{flex:1 1 140px;min-height:36px;padding:0 10px;border-radius:2px;font:bold 10px/1 monospace;letter-spacing:.08em;touch-action:manipulation;cursor:pointer}',
'#fbagent #fbagent-confirm-yes{border:1px solid #f0d79f;background:#c9a25e;color:#241c08}',
'#fbagent #fbagent-confirm-no{border:1px solid #4f6c57;background:#16241b;color:#c7d8c3}',
'@media (orientation:portrait){#fbagent .fbagent-top{flex-wrap:wrap}#fbagent .fbagent-loc{order:3;flex-basis:100%;text-align:left;padding-top:2px}#fbagent .fbagent-sig{font-size:12px}#fbagent .fbagent-nav{gap:5px}#fbagent .fbagent-tab,#fbagent .fbagent-act{min-height:32px;padding:0 9px;font-size:9px}#fbagent .fbagent-resume{min-height:34px;padding:0 10px;font-size:10px}}',
'@media (orientation:landscape) and (max-height:460px){#fbagent .fbagent-top{padding-top:max(5px,env(safe-area-inset-top,0px));padding-bottom:5px}#fbagent .fbagent-nav{padding-top:4px;padding-bottom:4px}#fbagent .fbagent-tab,#fbagent .fbagent-act,#fbagent .fbagent-toggle,#fbagent .fbagent-seg button{min-height:32px;padding:0 9px}#fbagent .fbagent-resume{min-height:32px}#fbagent .fbagent-sec{padding:5px 8px;margin-bottom:6px}#fbagent .fbagent-row{min-height:30px}#fbagent .fbagent-row input[type="range"]{height:28px}#fbagent .fbagent-mapbottom{padding-top:4px;padding-bottom:max(5px,env(safe-area-inset-bottom,0px))}}'
].join('\n');

function addStyle(id,css){if(doc.getElementById(id))return;var s=doc.createElement('style');s.id=id;s.textContent=css;doc.head.appendChild(s);}
function esc(v){return String(v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}

function rangeRowsHtml(section){
  return RANGES.filter(function(r){return r.section===section;}).map(function(r){
    var id='fbagent-set-'+r.path.replace(/\./g,'-');
    return '<div class="fbagent-row"><label class="fbagent-label" for="'+id+'">'+esc(r.label)+'</label><output id="'+id+'-out" for="'+id+'">100%</output><input id="'+id+'" type="range" data-setting="'+r.path+'" min="'+r.min+'" max="'+r.max+'" step="'+r.step+'" value="100" aria-label="'+esc(r.label.toLowerCase())+'"></div>';
  }).join('');
}

var sublevel=host.sublevel||'B2';
var hasMap=!!host.hasMap();
var root=doc.createElement('div');
root.id='fbagent';root.className='fbagent';root.dataset.open='false';root.dataset.view='settings';
root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','Agent Interface');root.hidden=true;
root.innerHTML=
 '<div class="fbagent-top">'
 +'<div class="fbagent-title"><span class="fbagent-sig" id="fbagent-sig"></span><span class="fbagent-sub" id="fbagent-sub">AGENT INTERFACE</span></div>'
 +'<div class="fbagent-loc" id="fbagent-loc"></div>'
 +'<button type="button" class="fbagent-resume" id="fbagent-resume" data-fbagent-action="resume" aria-label="Resume game">&#9654; RESUME GAME</button>'
 +'</div>'
 +'<div class="fbagent-nav" role="tablist" aria-label="Agent Interface controls">'
 +'<button type="button" class="fbagent-tab" id="fbagent-tab-map" data-fbagent-action="view" data-view="map" role="tab">MAP</button>'
 +'<button type="button" class="fbagent-tab" id="fbagent-tab-settings" data-fbagent-action="view" data-view="settings" role="tab">SETTINGS</button>'
 +'<span class="fbagent-navgap"></span>'
 +'<button type="button" class="fbagent-act" id="fbagent-restart" data-fbagent-action="restart">RESTART CHECKPOINT</button>'
 +'<button type="button" class="fbagent-act" id="fbagent-exit" data-fbagent-action="exit">EXIT TO MAIN MENU</button>'
 +'</div>'
 +'<div class="fbagent-body">'
 +'<div class="fbagent-view" data-fbagent-view="map" hidden>'
 +'<div class="fbagent-mapbody" id="fbagent-mapbody"></div>'
 +'<div class="fbagent-mapbottom"><div class="fbagent-maplegend" id="fbagent-maplegend"></div></div>'
 +'</div>'
 +'<div class="fbagent-view fbagent-scroll" data-fbagent-view="settings" data-fbagent-scroll="true" hidden>'
 +'<section class="fbagent-sec"><h3>AUDIO</h3><div class="fbagent-rows">'+rangeRowsHtml('audio')+'</div><p class="fbagent-note" id="fbagent-music-note">MUSIC: the approved B2 build has no music source. This setting is saved and controls any source registered through the music audio hook (Future levels).</p></section>'
 +'<section class="fbagent-sec"><h3>CONTROLS</h3><div class="fbagent-rows">'+rangeRowsHtml('controls')+'</div></section>'
 +'<section class="fbagent-sec" id="fbagent-display-sec"><h3>DISPLAY</h3><div class="fbagent-rows">'
 +'<div class="fbagent-row"><span class="fbagent-label">CLASSIC 64 FILTER</span><button type="button" class="fbagent-toggle" id="fbagent-classic64" data-fbagent-action="toggle-classic64" aria-label="Classic 64 filter">ON</button></div>'
 +'<div class="fbagent-row" data-fbagent-rookie-only="true"><span class="fbagent-label">MINIMAP SIZE</span><span class="fbagent-seg" role="group" aria-label="Minimap size"><button type="button" data-fbagent-action="minimap-size" data-size="small">SMALL</button><button type="button" data-fbagent-action="minimap-size" data-size="medium">MED-SMALL</button><button type="button" data-fbagent-action="minimap-size" data-size="large">LARGE</button></span></div>'
 +'<div class="fbagent-row" data-fbagent-rookie-only="true"><span class="fbagent-label">MINIMAP VISIBILITY</span><button type="button" class="fbagent-toggle" id="fbagent-hide-minimap" data-fbagent-action="toggle-minimap" aria-label="Minimap visibility">HIDE MINIMAP</button></div>'
 +'</div></section>'
 +'<div class="fbagent-defaultsrow"><button type="button" class="fbagent-act" id="fbagent-defaults" data-fbagent-action="defaults">RESTORE DEFAULTS</button><span class="fbagent-note" id="fbagent-storage-note"></span></div>'
 +'<p class="fbagent-note" id="fbagent-msg" aria-live="polite"></p>'
 +'</div>'
 +'</div>'
 +'<div class="fbagent-confirm" id="fbagent-confirm" hidden><div class="fbagent-confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="fbagent-confirm-title">'
 +'<h3 id="fbagent-confirm-title"></h3><p id="fbagent-confirm-text"></p>'
 +'<div class="fbagent-confirm-acts"><button type="button" id="fbagent-confirm-yes" data-fbagent-action="confirm-yes"></button><button type="button" id="fbagent-confirm-no" data-fbagent-action="confirm-no">CANCEL</button></div>'
 +'</div></div>';
addStyle('fbagent-style',CSS);
doc.body.appendChild(root);

// ---- element references -----------------------------------------------------
var sigEl=root.querySelector('#fbagent-sig'),locEl=root.querySelector('#fbagent-loc');
var mapViewEl=root.querySelector('[data-fbagent-view="map"]'),settingsViewEl=root.querySelector('[data-fbagent-view="settings"]');
var mapBodyEl=root.querySelector('#fbagent-mapbody'),mapLegendEl=root.querySelector('#fbagent-maplegend');
var mapTabEl=root.querySelector('#fbagent-tab-map'),settingsTabEl=root.querySelector('#fbagent-tab-settings');
var restartBtn=root.querySelector('#fbagent-restart'),exitBtn=root.querySelector('#fbagent-exit'),resumeBtn=root.querySelector('#fbagent-resume');
var classicBtn=root.querySelector('#fbagent-classic64'),hideMinimapBtn=root.querySelector('#fbagent-hide-minimap');
var defaultsBtn=root.querySelector('#fbagent-defaults');
var storageNoteEl=root.querySelector('#fbagent-storage-note'),msgEl=root.querySelector('#fbagent-msg');
var confirmEl=root.querySelector('#fbagent-confirm'),confirmTitleEl=root.querySelector('#fbagent-confirm-title'),confirmTextEl=root.querySelector('#fbagent-confirm-text'),confirmYesBtn=root.querySelector('#fbagent-confirm-yes');
var rangeInputs=Array.prototype.slice.call(root.querySelectorAll('input[type="range"][data-setting]'));
var sizeBtns=Array.prototype.slice.call(root.querySelectorAll('[data-fbagent-action="minimap-size"]'));

sigEl.textContent='D.U.M.B. // '+sublevel;
if(!hasMap){
  // Veteran: no map tab, no map view, no map settings, no unused map panel.
  if(mapTabEl&&mapTabEl.parentNode)mapTabEl.parentNode.removeChild(mapTabEl);
  if(mapViewEl&&mapViewEl.parentNode)mapViewEl.parentNode.removeChild(mapViewEl);
  Array.prototype.slice.call(root.querySelectorAll('[data-fbagent-rookie-only="true"]')).forEach(function(el){
    if(el.parentNode)el.parentNode.removeChild(el);
  });
  locEl.textContent=(host.role||'VETERAN AGENT');
}else{
  locEl.textContent='';
  try{host.attachMapContent({body:mapBodyEl,legend:mapLegendEl,loc:locEl});}catch(e){}
}

// ---- state ------------------------------------------------------------------
var open=false,view='settings',confirmKind=null;
var lastActionKey='',lastActionAt=0,lastPointerEl=null,suppressClickUntil=0;

function settingsValue(path){return host.settings.get(path);}
function refreshSettingsUi(){
  var s=host.settings.get();
  rangeInputs.forEach(function(input){
    var path=input.dataset.setting;
    var v=settingsValue(path);
    var pct=Math.round((typeof v==='number'?v:1)*100);
    input.value=String(pct);
    var out=root.querySelector('#'+input.id+'-out');
    if(out)out.textContent=pct+'%';
  });
  if(classicBtn){
    var on=!!(s.display&&s.display.classic64);
    classicBtn.textContent=on?'ON':'OFF';
    classicBtn.dataset.active=String(on);
    classicBtn.setAttribute('aria-pressed',String(on));
  }
  if(hasMap){
    var mp=host.getMapPrefs?host.getMapPrefs():null;
    sizeBtns.forEach(function(b){b.dataset.active=String(!!mp&&b.dataset.size===mp.size);b.setAttribute('aria-pressed',String(!!mp&&b.dataset.size===mp.size));});
    if(hideMinimapBtn){
      var hidden=!!(mp&&mp.hideMinimap);
      hideMinimapBtn.textContent=hidden?'SHOW MINIMAP':'HIDE MINIMAP';
      hideMinimapBtn.dataset.active=String(hidden);
      hideMinimapBtn.setAttribute('aria-pressed',String(hidden));
    }
  }
  var canR=!!(host.canRestart&&host.canRestart());
  restartBtn.disabled=!canR;
  restartBtn.title=canR?'Restore the most recent valid checkpoint':'No valid checkpoint is available';
  try{
    var st=host.settings.peek();
    storageNoteEl.textContent=st&&st.storage&&st.storage.persistent===false?'Settings storage is unavailable. Changes apply to this session only.':'';
  }catch(e){storageNoteEl.textContent='';}
}
function setMsg(text){msgEl.textContent=text||'';}

function setView(next){
  if(!open)return false;
  if(!hasMap&&next==='map')next='settings';
  if(next!=='map'&&next!=='settings')next='settings';
  view=next;
  root.dataset.view=view;
  if(mapViewEl)mapViewEl.hidden=view!=='map';
  settingsViewEl.hidden=view!=='settings';
  if(mapTabEl){mapTabEl.dataset.active=String(view==='map');mapTabEl.setAttribute('aria-selected',String(view==='map'));}
  if(settingsTabEl){settingsTabEl.dataset.active=String(view==='settings');settingsTabEl.setAttribute('aria-selected',String(view==='settings'));}
  setMsg('');
  try{if(host.setView)host.setView(view);}catch(e){}
  if(view==='settings')refreshSettingsUi();
  return true;
}
function hideConfirm(){confirmKind=null;confirmEl.hidden=true;}
function showConfirm(kind){
  var c=CONFIRMS[kind];if(!c)return;
  confirmKind=kind;
  confirmTitleEl.textContent=c.title;confirmTextEl.textContent=c.text;confirmYesBtn.textContent=c.yes;
  confirmEl.hidden=false;
}
function openInterface(requestedView,opts){
  opts=opts||{};
  if(open){if(requestedView)setView(requestedView);return true;}
  var wanted=hasMap?(requestedView==='settings'?'settings':'map'):'settings';
  if(requestedView==='settings')wanted='settings';
  if(requestedView==='map'&&hasMap)wanted='map';
  var allowed=false;
  try{allowed=host.enterInterface(wanted);}catch(e){allowed=false;}
  if(!allowed)return false;
  open=true;root.hidden=false;root.dataset.open='true';
  hideConfirm();
  setView(wanted);
  refreshSettingsUi();
  if(opts.message)setMsg(opts.message);
  return true;
}
function closeInterface(reason){
  if(!open)return false;
  hideConfirm();
  open=false;root.dataset.open='false';root.hidden=true;
  setMsg('');
  try{host.leaveInterface(reason);}catch(e){}
  return true;
}

function handleAction(el){
  if(!el)return;
  var a=el.dataset.fbagentAction;
  if(confirmKind){
    if(a==='confirm-no'){hideConfirm();return;}
    if(a==='confirm-yes'){confirmYes();return;}
    return; // modal confirmation: other controls wait for Cancel/Confirm
  }
  if(a==='resume'){closeInterface('resume');return;}
  if(a==='view'){setView(el.dataset.view);return;}
  if(a==='restart'){
    if(!host.canRestart||!host.canRestart()){refreshSettingsUi();setMsg('No valid checkpoint is available.');return;}
    showConfirm('restart');return;
  }
  if(a==='exit'){showConfirm('exit');return;}
  if(a==='defaults'){showConfirm('defaults');return;}
  if(a==='toggle-classic64'){
    host.settings.set('display.classic64',!host.settings.get('display.classic64'));
    refreshSettingsUi();return;
  }
  if(a==='minimap-size'){
    if(hasMap&&host.setMapPrefs)host.setMapPrefs({size:el.dataset.size});
    refreshSettingsUi();return;
  }
  if(a==='toggle-minimap'){
    if(hasMap&&host.getMapPrefs&&host.setMapPrefs){
      var mp=host.getMapPrefs();
      host.setMapPrefs({hideMinimap:!(mp&&mp.hideMinimap)});
    }
    refreshSettingsUi();return;
  }
}
function confirmYes(){
  var kind=confirmKind;
  if(kind==='defaults'){
    hideConfirm();
    try{host.restoreDefaults();}catch(e){}
    refreshSettingsUi();setMsg('Settings restored to defaults.');return;
  }
  if(kind==='restart'){
    hideConfirm();
    if(!host.canRestart||!host.canRestart()){refreshSettingsUi();setMsg('No valid checkpoint is available.');return;}
    var r=null;
    try{r=host.restartCheckpoint();}catch(e){r={ok:false,reason:String(e&&e.message||e)};}
    if(!r||!r.ok){
      var reopened=openInterface('settings',{message:'Checkpoint restore failed: '+((r&&r.reason)||'unknown')});
      if(!reopened)setMsg('Checkpoint restore failed.');
    }
    return;
  }
  if(kind==='exit'){
    hideConfirm();
    var x=null;
    try{x=host.exitToMainMenu();}catch(e){x={ok:false,reason:String(e&&e.message||e)};}
    if(x&&x.ok===false)setMsg('Could not return to the main menu: '+(x.reason||'unknown'));
    return;
  }
}

// ---- settings live updates --------------------------------------------------
rangeInputs.forEach(function(input){
  input.addEventListener('input',function(){
    var pct=Number(input.value);
    if(!isFinite(pct))return;
    var out=root.querySelector('#'+input.id+'-out');
    if(out)out.textContent=Math.round(pct)+'%';
    host.settings.set(input.dataset.setting,pct/100);
  });
});
host.settings.subscribe(function(){if(open)refreshSettingsUi();});

// ---- input isolation --------------------------------------------------------
var CAPTURE_EVENTS=['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel','mousedown','mouseup','click','dblclick','contextmenu','wheel','dragstart','keydown','keyup'];
var SCROLL_EVENTS=['touchstart','touchmove','touchend','touchcancel','pointerdown','pointermove','pointerup','pointercancel','wheel'];
function eventTarget(e){
  if((e.type==='touchstart'||e.type==='touchend'||e.type==='touchmove')&&e.changedTouches&&e.changedTouches[0]){
    var t=e.changedTouches[0];var el=doc.elementFromPoint(t.clientX,t.clientY);if(el)return el;
  }
  return e.target;
}
function isRangeTarget(t){return !!(t&&t.closest&&t.closest('input[type="range"]'));}
function isScrollTarget(t){return !!(t&&t.closest&&t.closest('[data-fbagent-scroll="true"]'));}
function block(e){if(e.cancelable)e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}
function onCapture(e){
  if(!open)return;
  var t=eventTarget(e);
  var inside=!!(t&&t.contains&&root.contains(t));
  if(e.type==='keydown'){
    if(e.key==='Escape'){
      block(e);
      if(confirmKind)hideConfirm();else closeInterface('escape');
      return;
    }
    if(isRangeTarget(t))return;
    block(e);return;
  }
  if(isRangeTarget(t)){
    // Native sliders need their own input events. Game sticks were reset on
    // open and the audio resume guard stops unlock listeners resuming audio.
    return;
  }
  if(inside){
    var el=t.closest?t.closest('[data-fbagent-action]'):null;
    if((e.type==='pointerdown'||e.type==='touchstart'||e.type==='click')&&el){
      block(e);
      var now=Date.now();
      if(e.type==='click'){
        if(el===lastPointerEl&&now<suppressClickUntil)return;
        handleAction(el);return;
      }
      var key=(el.dataset.fbagentAction||'')+'|'+(el.dataset.view||'')+'|'+(el.dataset.size||'')+'|'+(el.id||'');
      if(key===lastActionKey&&now-lastActionAt<400)return;
      lastActionAt=now;lastActionKey=key;
      lastPointerEl=el;suppressClickUntil=now+900;
      handleAction(el);
      return;
    }
    if(isScrollTarget(t)&&SCROLL_EVENTS.indexOf(e.type)>=0){
      // Settings list scroll: keep native touch / wheel scrolling alive, but
      // stop the event before gameplay-level listeners can see it.
      if(e.type==='wheel'){if(e.cancelable)e.preventDefault();e.stopPropagation();return;}
      // touch: do not stop propagation so the browser keeps native momentum scroll
      e.stopPropagation();
      return;
    }
    block(e);return;
  }
  // Event outside the interface: never reaches gameplay controls.
  block(e);
}
CAPTURE_EVENTS.forEach(function(ev){win.addEventListener(ev,onCapture,{capture:true,passive:false});});

function status(){
  var confirmElVisible=!confirmEl.hidden;
  return {
    version:1,open:open,view:view,confirm:confirmKind,confirmVisible:confirmElVisible,
    hasMap:hasMap,sublevel:sublevel,sig:sigEl.textContent,role:host.role,
    restartDisabled:restartBtn.disabled,
    tabs:Array.prototype.slice.call(root.querySelectorAll('.fbagent-tab')).map(function(b){return {view:b.dataset.view,active:b.dataset.active==='true'};}),
    mapViewPresent:!!(mapViewEl&&mapViewEl.isConnected),mapSettingsPresent:sizeBtns.some(function(b){return b.isConnected;})||!!(hideMinimapBtn&&hideMinimapBtn.isConnected),
    bounds:(function(){var r=root.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};})()
  };
}
win.FreebuffAgentInterface={
  version:1,
  open:openInterface,close:closeInterface,setView:setView,isOpen:function(){return open;},currentView:function(){return view;},
  status:status,
  // Test helpers (do not use in gameplay code).
  _root:root
};
})();
