/* FB-016A D.U.M.B. OPTIONS — secondary management interface v1.
 *
 * The established green military-terminal interface, opened only from the
 * D.U.M.B. title menu (OPTIONS). It is never the launch screen and never
 * replaces the title presentation. Categories:
 *
 *   GAME SETTINGS       audio / controls / display / Rookie Agent map prefs / restore defaults
 *   SAVE MANAGEMENT     EXPORT BACKUP / IMPORT BACKUP (in-place restore, no page reload)
 *   DOWNLOAD MANAGEMENT offline content status / download / repair / verify / remove / storage
 *                       + installation guidance (Safari; hidden in standalone mode)
 *   GAME UPDATES        installed release / availability / staged download / install verified update
 *   ABOUT               application name, studio, release version, existing credits only
 *   BACK                returns to the D.U.M.B. title menu (no startup replay)
 *
 * Storage: uses the existing authoritative stores only —
 *   dumb_agent_settings_v1 (FreebuffAgentSettings), freebuff_map_prefs_v1
 *   (Rookie-only minimap prefs), dumb_campaign_save_v1 (via FreebuffFB016 backup),
 *   dumb_campaign_fb014_v1 (via FreebuffFB016 backup), dumb_pwa_state_v1.
 * No new settings or save storage is created.
 *
 * API: window.FreebuffFB016AUI { version, open, close, show, back, refresh,
 *   isOpen, view, message, lastImport, _render, _els }
 */
(function(root){
'use strict';
var FB=root.FreebuffFB016;
if(!FB)return;
if(root.FreebuffFB016AUI&&root.FreebuffFB016AUI.version>=1)return;
var VERSION=1;
var R=FB.release,U=FB.update,B=FB.backup;
var doc=document;
var open=false,view='main',latest=null,storageInfo=null,progressLive=null,renderQueued=false;
var msg={text:'',kind:''};
var confirmAction=null,confirmCancelMsg='';
var els={},diagOpen=false,diagTimer=0;
var settingsEngine=null,settingsLoaded=false;
var MAP_KEY='freebuff_map_prefs_v1',MAP_SIZES=['small','medium','large'],MAP_LABELS={small:'SMALL',medium:'MED-SMALL',large:'LARGE'};
var closeTimer=0,importBusy=false,lastImport=null;
var VIEWS=['main','game-settings','save','download','updates','about'];
var CATS=[['game-settings','GAME SETTINGS','Audio, controls, display and Rookie Agent map preferences'],
  ['save','SAVE MANAGEMENT','Export Backup / Import Backup'],
  ['download','DOWNLOAD MANAGEMENT','Offline content status, download, repair, storage and installation guidance'],
  ['updates','GAME UPDATES','Installed release, update availability, staged download and verified installation'],
  ['about','ABOUT','D.U.M.B., Bean Boy Studios, release version and credits']];

function el(tag,attrs,text){
  var e=doc.createElement(tag);
  if(attrs)Object.keys(attrs).forEach(function(k){if(k==='style')e.style.cssText=attrs[k];else if(k==='hidden')e.hidden=(attrs[k]!==false);else if(k==='className')e.className=attrs[k];else e.setAttribute(k,attrs[k]);});
  if(text!==undefined&&text!==null)e.textContent=String(text);
  return e;
}
function setText(e,text){if(typeof e==='string')e=doc.getElementById(e);if(e)e.textContent=text==null?'':String(text);}
function fmtBytes(n){return R.formatBytes(n);}
function setMsg(text,kind){msg={text:String(text||''),kind:kind||'info'};renderMsg();}
function renderMsg(){var e=els.msg;if(!e)return;e.textContent=msg.text||'';e.className='fb016a-msg'+(msg.kind?' fb016a-'+msg.kind:'');e.hidden=!msg.text;}

function css(){
  return '#fb016aPanel.fb016a-overlay{position:fixed;inset:0;z-index:70;display:flex;align-items:stretch;justify-content:center;background:rgba(2,4,5,.9);padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));box-sizing:border-box}'+
  '.fb016a-overlay[hidden]{display:none!important}'+
  '.fb016a-card{display:flex;flex-direction:column;width:100%;max-width:720px;min-height:0;border:1px solid #647a65;background:#101713;color:#d6e0d3;font-family:ui-monospace,Menlo,Consolas,monospace;box-shadow:0 0 0 1px #060a08,0 0 30px rgba(0,0,0,.6)}'+
  '.fb016a-head{flex:none;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:7px 9px;border-bottom:1px solid #3d5545;background:#16241b}'+
  '.fb016a-head b{font-size:11px;letter-spacing:.1em;color:#d7e8d2;margin-right:auto}'+
  '.fb016a-head .fb016a-ver{font-size:9px;color:#f0d79f;letter-spacing:.06em;margin-right:6px}'+
  '.fb016a-head button{min-height:38px;padding:0 10px;border:1px solid #8f8a5c;border-radius:2px;background:#0f1a13;color:#f0d79f;font:bold 10px/1 ui-monospace,monospace;letter-spacing:.08em;touch-action:manipulation;cursor:pointer}'+
  '.fb016a-head button:active{background:#b5c9a0;color:#10200f}'+
  '.fb016a-body{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;user-select:text;-webkit-user-select:text;padding:9px 10px 14px}'+
  '.fb016a-view[hidden]{display:none!important}'+
  '.fb016a-sec{border:1px solid #2f4436;background:#16221b;padding:8px 9px;margin:0 0 9px}'+
  '.fb016a-sec h2{margin:0 0 6px;font-size:10px;letter-spacing:.12em;color:#f0d79f;font-weight:bold}'+
  '.fb016a-line{margin:0 0 4px;font-size:11.5px;line-height:1.42;color:#d6e0d3;overflow-wrap:anywhere}'+
  '.fb016a-small{font-size:10.5px;line-height:1.42;color:#9fb39f;margin:4px 0 0;overflow-wrap:anywhere}'+
  '.fb016a-ok{color:#b5e0b0}.fb016a-warn{color:#f0d79f}.fb016a-bad{color:#ffb3a3}'+
  '.fb016a-msg{margin:0 0 8px;padding:6px 8px;border:1px solid #4f6c57;background:#0d1711;font-size:11px;line-height:1.4;color:#d7e8d2;overflow-wrap:anywhere}'+
  '.fb016a-msg.fb016a-bad{border-color:#b35a4a;background:#241310;color:#ffc2b3}'+
  '.fb016a-msg.fb016a-ok{border-color:#5c8b63;background:#0f1e13;color:#c9efc2}'+
  '.fb016a-msg.fb016a-warn{border-color:#8f8a5c;background:#1c1a0d;color:#f0d79f}'+
  '.fb016a-actions{display:flex;gap:6px;flex-wrap:wrap;margin:7px 0 0}'+
  '.fb016a-btn{flex:1 1 150px;min-height:42px;padding:6px 10px;border:1px solid #4f6c57;border-radius:2px;background:#203126;color:#e0e6d8;font:bold 11px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.05em;touch-action:manipulation;cursor:pointer;text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box}'+
  '.fb016a-btn:active{background:#b5c9a0;color:#162218}'+
  '.fb016a-btn.primary{border-color:#d9efd0;background:#b5c9a0;color:#162218}'+
  '.fb016a-btn.danger{border-color:#c98a6e;background:#3a1f18;color:#ffd0bd}'+
  '.fb016a-btn.sel{border-color:#d9efd0;background:#b5c9a0;color:#162218}'+
  '.fb016a-btn:disabled,.fb016a-btn[disabled]{opacity:.42;cursor:default}'+
  '.fb016a-cat{display:block;width:100%;min-height:54px;margin:0 0 7px;padding:8px 10px;border:1px solid #4f6c57;border-radius:2px;background:#203126;color:#e0e6d8;font:bold 12px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.07em;text-align:left;touch-action:manipulation;cursor:pointer;box-sizing:border-box}'+
  '.fb016a-cat small{display:block;margin-top:3px;font:10px/1.35 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.02em;color:#9fb39f}'+
  '.fb016a-cat:active{background:#b5c9a0;color:#162218}'+
  '.fb016a-cat.back{border-color:#8f8a5c;color:#f0d79f}'+
  '.fb016a-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:38px;margin:0 0 3px}'+
  '.fb016a-row label,.fb016a-row .fb016a-label{flex:1 1 130px;font-size:11px;letter-spacing:.05em;color:#d6e0d3}'+
  '.fb016a-row output{flex:none;width:46px;text-align:right;font:bold 10.5px/1 ui-monospace,monospace;color:#f0d79f}'+
  '.fb016a-row input[type="range"]{flex:1 1 150px;min-width:120px;width:100%;height:34px;margin:0;accent-color:#9dff8a;background:transparent}'+
  '.fb016a-toggle{flex:none;min-height:36px;padding:0 12px;border:1px solid #4f6c57;border-radius:2px;background:#16241b;color:#d7e8d2;font:bold 10.5px ui-monospace,monospace;letter-spacing:.06em;touch-action:manipulation;cursor:pointer}'+
  '.fb016a-toggle[data-active="true"]{border-color:#d9efd0;background:#b5c9a0;color:#162218}'+
  '.fb016a-seg{display:flex;gap:5px;flex-wrap:wrap}'+
  '.fb016a-seg button{min-height:36px;padding:0 10px;border:1px solid #4f6c57;border-radius:2px;background:#16241b;color:#d7e8d2;font:bold 10px ui-monospace,monospace;letter-spacing:.05em;touch-action:manipulation;cursor:pointer}'+
  '.fb016a-seg button[data-active="true"]{border-color:#d9efd0;background:#b5c9a0;color:#162218}'+
  '.fb016a-bar{height:8px;border:1px solid #4f6c57;background:#0b120e;margin:5px 0;overflow:hidden}'+
  '.fb016a-bar>i{display:block;height:100%;width:0;background:#b5c9a0}'+
  '.fb016a-bar.warn>i{background:#f0d79f}'+
  '.fb016a-bar[hidden]{display:none!important}'+
  '#fb016aConfirm{position:fixed;inset:0;z-index:90;display:grid;place-items:center;background:rgba(2,4,5,.88);padding:max(12px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));box-sizing:border-box}'+
  '#fb016aConfirm[hidden]{display:none!important}'+
  '#fb016aConfirmBox{max-width:520px;width:100%;max-height:100%;overflow-y:auto;-webkit-overflow-scrolling:touch;border:1px solid #c9a25e;background:#2e2a1b;color:#f4e2b8;padding:12px;font-family:ui-monospace,Menlo,Consolas,monospace}'+
  '#fb016aConfirmBox h3{margin:0 0 7px;font-size:12px;letter-spacing:.08em;color:#f0d79f}'+
  '#fb016aConfirmText{margin:0 0 9px;font-size:11.5px;line-height:1.48;white-space:pre-wrap;overflow-wrap:anywhere}'+
  '#fb016aConfirmBox .fb016a-btn{flex:1 1 180px}'+
  '#fb016aConfirmYes{border-color:#f0d79f;background:#c9a25e;color:#241c08}'+
  '#fb016aDiagPanel{position:fixed;inset:0;z-index:86;display:flex;align-items:stretch;justify-content:center;background:rgba(2,4,5,.94);padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));box-sizing:border-box}'+
  '#fb016aDiagPanel[hidden]{display:none!important}'+
  '#fb016aDiagPanel pre{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;margin:0;padding:8px;border:1px solid #2f4436;background:#070c09;color:#cfe0d6;font:10px/1.42 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text}'+
  '@media (orientation:landscape) and (max-height:460px){.fb016a-head{padding:4px 7px}.fb016a-body{padding:6px 7px 10px}.fb016a-sec{padding:6px 7px;margin-bottom:6px}.fb016a-btn{min-height:38px;flex-basis:130px}.fb016a-head button{min-height:36px}.fb016a-cat{min-height:46px;margin-bottom:5px;padding:6px 9px}.fb016a-row{min-height:34px}}';
}

// ---- Rookie Agent map preferences (existing key, Rookie-only) ---------------
function readMapPrefs(){
  try{
    var raw=root.localStorage?root.localStorage.getItem(MAP_KEY):null;
    var p=raw?JSON.parse(raw):null;
    return {size:(p&&MAP_SIZES.indexOf(p.size)>=0)?p.size:'medium',hideMinimap:!!(p&&p.hideMinimap)};
  }catch(e){return {size:'medium',hideMinimap:false};}
}
function writeMapPrefs(patch){
  var p=readMapPrefs();
  if(patch&&MAP_SIZES.indexOf(patch.size)>=0)p.size=patch.size;
  if(patch&&typeof patch.hideMinimap==='boolean')p.hideMinimap=patch.hideMinimap;
  try{if(root.localStorage)root.localStorage.setItem(MAP_KEY,JSON.stringify({size:p.size,hideMinimap:p.hideMinimap}));}catch(e){}
  return p;
}

// ---- panel construction -----------------------------------------------------
function section(title){
  var s=el('section',{className:'fb016a-sec'});
  s.appendChild(el('h2',null,title));
  return s;
}
function btn(id,label,cls,fn){
  var b=el('button',{id:id,type:'button',className:'fb016a-btn'+(cls?' '+cls:'')},label);
  if(fn)b.addEventListener('click',fn);
  return b;
}
function ensureShell(){
  if(els.panel)return;
  try{
    var st=el('style',{id:'fb016aStyle'});st.textContent=css();doc.head.appendChild(st);

    els.panel=el('div',{id:'fb016aPanel',className:'fb016a-overlay',hidden:'',role:'dialog','aria-modal':'true','aria-label':'D.U.M.B. Options'});
    var card=el('div',{className:'fb016a-card'});
    var head=el('div',{className:'fb016a-head'});
    head.appendChild(el('b',null,'D.U.M.B. // OPTIONS'));
    els.ver=el('span',{className:'fb016a-ver'},'FB-016A');
    head.appendChild(els.ver);
    els.backBtn=el('button',{id:'fb016aBack',type:'button','aria-label':'Back'},'BACK');
    els.backBtn.addEventListener('click',goBack);
    head.appendChild(els.backBtn);
    card.appendChild(head);
    var body=el('div',{className:'fb016a-body'});
    els.msg=el('p',{id:'fb016aMsg',className:'fb016a-msg',hidden:'','aria-live':'polite'});
    body.appendChild(els.msg);
    els.releaseLine=el('p',{className:'fb016a-line fb016a-warn'});
    body.appendChild(els.releaseLine);

    // ---- main category list ----
    var main=el('div',{id:'fb016aMain',className:'fb016a-view'});
    CATS.forEach(function(c){
      var id='fb016aCat'+c[0].replace(/(^|-)([a-z])/g,function(m,a,b){return b.toUpperCase();});
      var b=el('button',{id:id,type:'button',className:'fb016a-cat','data-fb016a-cat':c[0]},c[1]);
      b.appendChild(el('small',null,c[2]));
      b.addEventListener('click',function(){showView(c[0]);});
      main.appendChild(b);
    });
    var backCat=el('button',{id:'fb016aCatBack',type:'button',className:'fb016a-cat back'},'BACK');
    backCat.appendChild(el('small',null,'Return to the D.U.M.B. title menu'));
    backCat.addEventListener('click',function(){closePanel('back');});
    main.appendChild(backCat);
    body.appendChild(main);els.viewMain=main;

    // ---- GAME SETTINGS ----
    var vSet=el('div',{id:'fb016aViewGameSettings',className:'fb016a-view',hidden:''});
    var audioSec=section('AUDIO');
    els.setAudioRows=el('div');audioSec.appendChild(els.setAudioRows);
    audioSec.appendChild(el('p',{className:'fb016a-small'},'MUSIC: the approved B2 build has no music source. This setting is saved and controls any source registered through the music audio hook (Future levels).'));
    vSet.appendChild(audioSec);
    var ctlSec=section('CONTROLS');
    els.setControlRows=el('div');ctlSec.appendChild(els.setControlRows);
    vSet.appendChild(ctlSec);
    var dispSec=section('DISPLAY');
    var rowC=el('div',{className:'fb016a-row'});
    rowC.appendChild(el('span',{className:'fb016a-label'},'CLASSIC 64 FILTER'));
    els.classicBtn=el('button',{id:'fb016aClassic64',type:'button',className:'fb016a-toggle',draggable:'false'},'ON');
    els.classicBtn.addEventListener('click',function(){
      var eng=getSettings();
      var cur=!!(eng.get('display')||{}).classic64;
      eng.set('display.classic64',!cur);
      setMsg('Classic 64 filter '+(cur?'OFF':'ON')+'.','ok');renderSettings();render();
    });
    rowC.appendChild(els.classicBtn);dispSec.appendChild(rowC);
    vSet.appendChild(dispSec);
    var mapSec=section('ROOKIE AGENT MAP (ROOKIE AGENT ONLY)');
    var rowS=el('div',{className:'fb016a-row'});
    rowS.appendChild(el('span',{className:'fb016a-label'},'MINIMAP SIZE'));
    var seg=el('span',{className:'fb016a-seg',role:'group','aria-label':'Minimap size'});
    els.mapSizeBtns=[];
    MAP_SIZES.forEach(function(sz){
      var b=el('button',{type:'button','data-size':sz},MAP_LABELS[sz]);
      b.addEventListener('click',function(){writeMapPrefs({size:sz});setMsg('Rookie Agent minimap size: '+MAP_LABELS[sz]+'.','ok');renderSettings();render();});
      seg.appendChild(b);els.mapSizeBtns.push(b);
    });
    rowS.appendChild(seg);mapSec.appendChild(rowS);
    var rowH=el('div',{className:'fb016a-row'});
    rowH.appendChild(el('span',{className:'fb016a-label'},'MINIMAP VISIBILITY'));
    els.hideMinimapBtn=el('button',{id:'fb016aHideMinimap',type:'button',className:'fb016a-toggle'},'HIDE MINIMAP');
    els.hideMinimapBtn.addEventListener('click',function(){
      var mp=readMapPrefs();writeMapPrefs({hideMinimap:!mp.hideMinimap});
      setMsg('Rookie Agent minimap '+(mp.hideMinimap?'shown':'hidden')+' (a compact MAP button stays available).','ok');renderSettings();render();
    });
    rowH.appendChild(els.hideMinimapBtn);mapSec.appendChild(rowH);
    mapSec.appendChild(el('p',{className:'fb016a-small'},'Rookie Agent only: the Veteran Agent has no minimap and these preferences never apply in Veteran mode. Stored with the same Rookie map preferences key (freebuff_map_prefs_v1) as the in-game Agent Interface.'));
    vSet.appendChild(mapSec);
    var defSec=section('RESTORE DEFAULTS');
    var actDef=el('div',{className:'fb016a-actions'});
    els.defaultsBtn=btn('fb016aDefaults','RESTORE DEFAULTS','',confirmDefaults);
    actDef.appendChild(els.defaultsBtn);defSec.appendChild(actDef);
    defSec.appendChild(el('p',{className:'fb016a-small'},'Restores all settings and Rookie map preferences to their approved defaults. Campaign progress, achievements and statistics are not changed.'));
    els.setStorageNote=el('p',{className:'fb016a-small'});defSec.appendChild(els.setStorageNote);
    vSet.appendChild(defSec);
    body.appendChild(vSet);els.viewGameSettings=vSet;

    // ---- SAVE MANAGEMENT ----
    var vSave=el('div',{id:'fb016aViewSave',className:'fb016a-view',hidden:''});
    var sSave=section('SAVE MANAGEMENT');
    sSave.appendChild(el('p',{className:'fb016a-line'},'Portable backup of the single campaign checkpoint, achievements, statistics and settings. Backup files are standard D.U.M.B. PWA backup (.json) files; they are validated and checksum-verified before anything is replaced.'));
    var actB=el('div',{className:'fb016a-actions'});
    els.exportBtn=btn('fb016aExport','EXPORT BACKUP (.json)','primary',doExport);actB.appendChild(els.exportBtn);
    els.importBtn=btn('fb016aImport','IMPORT BACKUP\u2026','',function(){if(els.fileInput&&!importBusy)els.fileInput.click();});actB.appendChild(els.importBtn);
    sSave.appendChild(actB);
    els.fileInput=el('input',{type:'file',id:'fb016aImportFile',accept:'.json,application/json',hidden:'','aria-label':'Select D.U.M.B. backup file'});
    els.fileInput.addEventListener('change',onImportFile);
    sSave.appendChild(els.fileInput);
    els.backupStatus=el('p',{className:'fb016a-line'});sSave.appendChild(els.backupStatus);
    sSave.appendChild(el('p',{className:'fb016a-small'},'A successful import restores the checkpoint, settings, achievements and statistics in place and returns to the D.U.M.B. title menu, where Continue Game is available. Restoring replaces the current campaign progress, settings and achievements on this device. A recovery copy of the current data is stored before restoration; if any write fails the previous data is restored.'));
    sSave.appendChild(el('p',{className:'fb016a-small'},'Backup includes: campaign checkpoints and progress, difficulty, health and armor, weapons and ammunition, inventory and progression flags, map discovery, objectives, completion statistics, achievements and settings. It does not include the Dialogue Recording Studio, other site data or diagnostics.'));
    sSave.appendChild(el('p',{className:'fb016a-small fb016a-warn'},'Safari \u2194 installed app migration is manual (no account or cloud): export a backup in the browser version, install the app from the install URL, then import the backup here. To migrate back, export in the installed app and import in Safari. Removing the installed app or clearing website data can remove local progress \u2014 keep portable backups.'));
    vSave.appendChild(sSave);body.appendChild(vSave);els.viewSave=vSave;

    // ---- DOWNLOAD MANAGEMENT ----
    var vDl=el('div',{id:'fb016aViewDownload',className:'fb016a-view',hidden:''});
    var sDl=section('OFFLINE CONTENT');
    els.shellLine=el('p',{className:'fb016a-line'});sDl.appendChild(els.shellLine);
    els.campLine=el('p',{className:'fb016a-line'});sDl.appendChild(els.campLine);
    els.offBarWrap=el('div',{className:'fb016a-bar',hidden:''});els.offBar=el('i');els.offBarWrap.appendChild(els.offBar);sDl.appendChild(els.offBarWrap);
    els.offProg=el('p',{className:'fb016a-small',hidden:''});sDl.appendChild(els.offProg);
    var actD=el('div',{className:'fb016a-actions'});
    els.dlBtn=btn('fb016aDl','DOWNLOAD OFFLINE CONTENT','primary',doDownloadOffline);actD.appendChild(els.dlBtn);
    els.cancelBtn=btn('fb016aCancel','CANCEL DOWNLOAD','',function(){FB.cancelDownload();setMsg('Cancelling download; verified assets are kept for repair.','warn');render();});els.cancelBtn.hidden=true;actD.appendChild(els.cancelBtn);
    els.verifyBtn=btn('fb016aVerify','VERIFY OFFLINE CONTENT','',doVerify);actD.appendChild(els.verifyBtn);
    els.removeBtn=btn('fb016aRemove','REMOVE OFFLINE CONTENT','danger',confirmRemoveOffline);actD.appendChild(els.removeBtn);
    sDl.appendChild(actD);
    els.storageLine=el('p',{className:'fb016a-small'});sDl.appendChild(els.storageLine);
    sDl.appendChild(el('p',{className:'fb016a-small'},'Offline readiness is reported only after every required release asset is present and verified against the release inventory. Interrupted downloads resume from verified assets. Removing downloaded content deletes campaign content, staged updates and the rollback copy; campaign saves, settings and achievements are NOT changed.'));
    vDl.appendChild(sDl);
    els.installSec=section('INSTALLATION');
    els.instStatus=el('p',{className:'fb016a-line'});els.installSec.appendChild(els.instStatus);
    els.instSteps=el('p',{className:'fb016a-small'});els.installSec.appendChild(els.instSteps);
    var actI=el('div',{className:'fb016a-actions'});
    els.installBtn=btn('fb016aInstall','INSTALL APP','primary',doInstall);actI.appendChild(els.installBtn);
    els.openApp=el('a',{id:'fb016aOpenApp',className:'fb016a-btn primary'},'OPEN INSTALLABLE APP');actI.appendChild(els.openApp);
    els.installSec.appendChild(actI);
    vDl.appendChild(els.installSec);
    body.appendChild(vDl);els.viewDownload=vDl;

    // ---- GAME UPDATES ----
    var vUp=el('div',{id:'fb016aViewUpdates',className:'fb016a-view',hidden:''});
    var sUp=section('GAME UPDATES');
    els.updLine=el('p',{className:'fb016a-line'});sUp.appendChild(els.updLine);
    els.updStatus=el('p',{className:'fb016a-line'});sUp.appendChild(els.updStatus);
    els.updBarWrap=el('div',{className:'fb016a-bar',hidden:''});els.updBar=el('i');els.updBarWrap.appendChild(els.updBar);sUp.appendChild(els.updBarWrap);
    els.updProg=el('p',{className:'fb016a-small',hidden:''});sUp.appendChild(els.updProg);
    var actU=el('div',{className:'fb016a-actions'});
    els.checkBtn=btn('fb016aCheck','CHECK FOR UPDATES','',doCheckUpdate);actU.appendChild(els.checkBtn);
    els.stageBtn=btn('fb016aStage','DOWNLOAD UPDATE','primary',doStageUpdate);actU.appendChild(els.stageBtn);
    els.actBtn=btn('fb016aActivate','INSTALL VERIFIED UPDATE','primary',confirmActivate);actU.appendChild(els.actBtn);
    els.workerBtn=btn('fb016aWorker','RESTART TO APPLY WORKER UPDATE','',doWorkerUpdate);els.workerBtn.hidden=true;actU.appendChild(els.workerBtn);
    sUp.appendChild(actU);
    sUp.appendChild(el('p',{className:'fb016a-small'},'Updates are downloaded into a separate cache and verified before they become available. The active release is never replaced during gameplay; installation only happens here at the title screen after confirmation. Saved checkpoints, settings and achievements are preserved. Any progress since the last checkpoint that was not saved is lost.'));
    vUp.appendChild(sUp);body.appendChild(vUp);els.viewUpdates=vUp;

    // ---- ABOUT ----
    var vAb=el('div',{id:'fb016aViewAbout',className:'fb016a-view',hidden:''});
    var sAb=section('ABOUT');
    els.aboutApp=el('p',{className:'fb016a-line'});sAb.appendChild(els.aboutApp);
    els.aboutStudio=el('p',{className:'fb016a-line'});sAb.appendChild(els.aboutStudio);
    els.aboutVersion=el('p',{className:'fb016a-line'});sAb.appendChild(els.aboutVersion);
    els.aboutCredits=el('p',{className:'fb016a-small'});sAb.appendChild(els.aboutCredits);
    var actAb=el('div',{className:'fb016a-actions'});
    els.diagBtn=btn('fb016aDiag','OPEN DIAGNOSTICS','',function(){closePanel('diagnostics');diagShow();});actAb.appendChild(els.diagBtn);
    sAb.appendChild(actAb);
    sAb.appendChild(el('p',{className:'fb016a-small'},'Developer diagnostics are disabled by default. They are enabled only with ?fb016=diag (or ?fb016=selftest) in the URL.'));
    els.diagBtn.hidden=!FB.dev;
    vAb.appendChild(sAb);body.appendChild(vAb);els.viewAbout=vAb;

    card.appendChild(body);
    els.panel.appendChild(card);
    doc.body.appendChild(els.panel);

    // ---- confirm dialog ----
    els.confirm=el('div',{id:'fb016aConfirm',hidden:'',role:'alertdialog','aria-modal':'true'});
    var cb=el('div',{id:'fb016aConfirmBox'});
    cb.appendChild(el('h3',{id:'fb016aConfirmTitle'},'CONFIRM'));
    els.confirmText=el('p',{id:'fb016aConfirmText'});cb.appendChild(els.confirmText);
    var ca=el('div',{className:'fb016a-actions'});
    els.confirmYes=el('button',{type:'button',id:'fb016aConfirmYes',className:'fb016a-btn'},'CONFIRM');
    els.confirmYes.addEventListener('click',function(){hideConfirm(true);});
    els.confirmNo=el('button',{type:'button',id:'fb016aConfirmNo',className:'fb016a-btn'},'CANCEL');
    els.confirmNo.addEventListener('click',function(){hideConfirm(false);});
    ca.appendChild(els.confirmYes);ca.appendChild(els.confirmNo);cb.appendChild(ca);
    els.confirm.appendChild(cb);doc.body.appendChild(els.confirm);

    // ---- settings rows ----
    var S=root.FreebuffAgentSettings;
    if(S&&S.createSettingsEngine){
      var defs=[
        {path:'audio.master',label:'MASTER VOLUME',section:'audio',min:0,max:100,step:5},
        {path:'audio.music',label:'MUSIC VOLUME',section:'audio',min:0,max:100,step:5},
        {path:'audio.sfx',label:'SOUND EFFECTS VOLUME',section:'audio',min:0,max:100,step:5},
        {path:'audio.dialogue',label:'DIALOGUE VOLUME',section:'audio',min:0,max:100,step:5},
        {path:'controls.lookSensitivity',label:'LOOK SENSITIVITY',section:'controls',min:50,max:200,step:10},
        {path:'controls.joystickOpacity',label:'TOUCH JOYSTICK OPACITY',section:'controls',min:25,max:100,step:5}
      ];
      els.setInputs=[];
      defs.forEach(function(d,i){
        var id='fb016a-set-'+i;
        var row=el('div',{className:'fb016a-row'});
        row.appendChild(el('label',{for:id},d.label));
        var out=el('output',{id:id+'-out',for:id},'100%');
        var inp=el('input',{id:id,type:'range',min:String(d.min),max:String(d.max),step:String(d.step),value:'100','data-fb016a-setting':d.path,'aria-label':d.label.toLowerCase()});
        inp.addEventListener('input',function(){
          var v=Number(inp.value)/100;
          if(!isFinite(v))return;
          var eng=getSettings();var r=eng.set(d.path,v);
          setText(out,inp.value+'%');
          if(r&&r.ok)setMsg('Setting saved: '+d.label+'.','ok');else setMsg('Setting could not be saved: '+String((r&&r.reason)||'storage'),'bad');
        });
        row.appendChild(out);row.appendChild(inp);
        (d.section==='audio'?els.setAudioRows:els.setControlRows).appendChild(row);
        els.setInputs.push({def:d,input:inp,output:out});
      });
    }
  }catch(e){R.recordError('fb016a-ui-shell',e);}
}
function getSettings(){
  if(!settingsEngine&&root.FreebuffAgentSettings)settingsEngine=root.FreebuffAgentSettings.createSettingsEngine();
  return settingsEngine;
}
function openConfirm(title,text,yesLabel,fn,cancelMsg){
  if(!els.confirm)return;
  setText('fb016aConfirmTitle',title);els.confirmText.textContent=text;
  els.confirmYes.textContent=yesLabel||'CONFIRM';
  confirmAction=fn||null;confirmCancelMsg=cancelMsg||'';
  els.confirm.hidden=false;
}
function hideConfirm(accepted){
  if(!els.confirm)return;
  els.confirm.hidden=true;
  var fn=confirmAction;confirmAction=null;
  if(accepted&&typeof fn==='function')setTimeout(fn,0);
  else if(!accepted&&confirmCancelMsg){setMsg(confirmCancelMsg,'warn');render();}
  confirmCancelMsg='';
}

// ---- open / close / navigation ---------------------------------------------
function openPanel(){
  ensureShell();if(!els.panel)return false;
  if(els.confirm&&!els.confirm.hidden)return false;
  open=true;els.panel.hidden=false;
  showView('main',true);
  refreshAll();
  return true;
}
function closePanel(reason){
  open=false;if(closeTimer){clearTimeout(closeTimer);closeTimer=0;}
  if(els.panel)els.panel.hidden=true;
  try{if(root.FreebuffCampaignPage&&typeof root.FreebuffCampaignPage.refreshSaveState==='function')root.FreebuffCampaignPage.refreshSaveState();}catch(e){}
  try{if(root.FreebuffCampaignPage&&typeof root.FreebuffCampaignPage.optionsClosed==='function')root.FreebuffCampaignPage.optionsClosed();}catch(e){}
  return {ok:true,reason:reason||'closed'};
}
function showView(v,silent){
  if(VIEWS.indexOf(v)<0)v='main';
  view=v;
  var map={main:['viewMain'],'game-settings':['viewGameSettings'],save:['viewSave'],download:['viewDownload'],updates:['viewUpdates'],about:['viewAbout']};
  Object.keys(map).forEach(function(k){map[k].forEach(function(n){if(els[n])els[n].hidden=(k!==v);});});
  if(els.backBtn)els.backBtn.textContent=(v==='main')?'BACK TO TITLE':'BACK';
  if(v==='game-settings')renderSettings();
  if(!silent)render();
  try{if(els.panel&&els.panel.querySelector)els.panel.querySelector('.fb016a-body').scrollTop=0;}catch(e){}
  return v;
}
function goBack(){
  if(view!=='main'){showView('main');return;}
  closePanel('back');
}
function isOpen(){return open;}

// ---- rendering --------------------------------------------------------------
function scheduleRender(){
  if(renderQueued)return;renderQueued=true;
  setTimeout(function(){renderQueued=false;if(open)render();},40);
}
async function refreshAll(){
  try{
    if(FB.isPwaScope()&&!FB.busy())await FB.refreshReadiness({deep:false});
    latest=await FB.getStatus();
    storageInfo=await U.storageStatus();
  }catch(e){R.recordError('fb016a-ui-refresh',e);}
  renderSettings();
  render();
  return latest;
}
function readStatus(){
  var rd=latest&&latest.readiness;
  return {rd:rd,read:rd&&rd.readiness?rd.readiness:null,st:rd&&rd.status?rd.status:null};
}
function render(){
  if(!els.panel)return;
  var L=latest;
  renderMsg();
  if(!L)return;
  var scope=L.isPwaScope,installed=!!L.standalone;
  els.ver.textContent='RELEASE '+(L.activeRelease||'\u2014')+' \u00b7 '+(installed?'INSTALLED APP':(scope?'PWA WINDOW':'BROWSER'));
  els.releaseLine.textContent='Installed release: '+(L.activeRelease||'not selected')+'  \u00b7  Display mode: '+(installed?'standalone':(scope?'in-scope window':'browser'))+'  \u00b7  Service worker: '+(L.sw.controller?'controlling':(scope?'registered':'out of scope'))+'  \u00b7  Manifest current: '+(L.manifestCurrent||'unavailable while offline');
  renderSettings();
  renderSave();
  renderDownload();
  renderUpdates();
  renderAbout();
}
function renderSettings(){
  if(!els.panel)return;
  var S=root.FreebuffAgentSettings;
  if(S&&els.setInputs){
    var eng=getSettings(),s=null;
    try{s=eng.get();}catch(e){s=null;}
    els.setInputs.forEach(function(r){
      var v=null;try{v=eng.get(r.def.path);}catch(e){}
      if(typeof v!=='number'||!isFinite(v)){
        var d=(S.DEFAULTS||{}),parts=r.def.path.split('.');
        v=(d[parts[0]]&&typeof d[parts[0]][parts[1]]==='number')?d[parts[0]][parts[1]]:1;
      }
      var pct=Math.round(v*100);
      if(doc.activeElement!==r.input||!open)r.input.value=String(pct);
      r.output.textContent=(Number(r.input.value)||pct)+'%';
    });
    if(els.classicBtn){
      var on=!!(s&&s.display&&s.display.classic64);
      els.classicBtn.textContent=on?'ON':'OFF';els.classicBtn.dataset.active=String(on);
      els.classicBtn.setAttribute('aria-pressed',String(on));
    }
    try{
      var pk=eng.peek();
      els.setStorageNote.textContent=(pk&&pk.storage&&pk.storage.persistent===false)?'Settings storage is unavailable. Changes apply to this session only.':'';
    }catch(e){els.setStorageNote.textContent='';}
  }
  var mp=readMapPrefs();
  if(els.mapSizeBtns)els.mapSizeBtns.forEach(function(b){var a=b.dataset.size===mp.size;b.dataset.active=String(a);b.setAttribute('aria-pressed',String(a));});
  if(els.hideMinimapBtn){
    els.hideMinimapBtn.textContent=mp.hideMinimap?'SHOW MINIMAP':'HIDE MINIMAP';
    els.hideMinimapBtn.dataset.active=String(!!mp.hideMinimap);
    els.hideMinimapBtn.setAttribute('aria-pressed',String(!!mp.hideMinimap));
  }
}
function renderSave(){
  if(!els.panel)return;
  var L=latest,state=(L&&L.state)||{};
  var bstate='';
  if(state.lastBackup)bstate+='Last export: '+state.lastBackup.filename+' \u00b7 '+R.formatTime(state.lastBackup.at)+'. ';
  if(state.lastImport)bstate+='Last import: '+R.formatTime(state.lastImport.at)+' \u00b7 checkpoint '+(state.lastImport.hasSave?'restored':'none')+' \u00b7 achievements '+state.lastImport.achievements+'. ';
  if(!bstate)bstate='No backup exported or imported in this install yet.';
  if(lastImport&&lastImport.ok)bstate+=' Current session: backup restored in place; Continue Game is available on the title menu.';
  setText(els.backupStatus,bstate);
  var can=canModify();
  if(els.exportBtn)els.exportBtn.disabled=false;
  if(els.importBtn)els.importBtn.disabled=!can||importBusy;
  if(els.fileInput)els.fileInput.disabled=!can||importBusy;
}
function canModify(){
  try{return !!(root.FreebuffFB016&&FB.isSafeGate&&FB.isSafeGate());}catch(e){return false;}
}
function renderDownload(){
  if(!els.panel)return;
  var L=latest,scope=L.isPwaScope,installed=!!L.standalone;
  var s=readStatus();var read=s.read,st=s.st;
  if(!scope){
    setText(els.shellLine,'Application shell: managed by the installed app at '+R.bootUrl());
    setText(els.campLine,'Campaign offline content: open the installable app to download or repair it.');
    els.dlBtn.disabled=true;els.cancelBtn.hidden=true;els.verifyBtn.disabled=true;els.removeBtn.disabled=true;
    els.offBarWrap.hidden=true;els.offProg.hidden=true;
  }else if(!read||!st){
    setText(els.shellLine,'Application shell: checking\u2026');setText(els.campLine,'Campaign content: checking\u2026');
    els.dlBtn.disabled=true;els.cancelBtn.hidden=true;els.verifyBtn.disabled=true;els.removeBtn.disabled=!!L.busy;
    els.offBarWrap.hidden=true;els.offProg.hidden=true;
  }else{
    var shellOK=read.shellReady,campOK=read.campaignReady,busy=!!L.busy;
    setText(els.shellLine,'Offline status \u00b7 Application shell: '+(shellOK?'READY ('+st.shell.totalAssets+' assets \u00b7 '+fmtBytes(st.shell.totalBytes)+' verified)':'INCOMPLETE ('+st.shell.missing+' shell assets missing \u2014 online start page can repair)'));
    els.shellLine.className='fb016a-line '+(shellOK?'fb016a-ok':'fb016a-bad');
    var completeText=campOK?'READY ('+st.campaign.totalAssets+' assets \u00b7 '+fmtBytes(st.campaign.totalBytes)+' verified)':(st.campaign.assets>0?'INCOMPLETE \u2014 '+st.campaign.missing+' of '+st.campaign.totalAssets+' assets missing or invalid ('+fmtBytes(st.campaign.bytes)+' / '+fmtBytes(st.campaign.totalBytes)+')':'NOT DOWNLOADED \u2014 0 / '+st.campaign.totalAssets+' assets ('+fmtBytes(st.campaign.totalBytes)+')');
    setText(els.campLine,'Offline status \u00b7 Campaign content: '+completeText);
    els.campLine.className='fb016a-line '+(campOK?'fb016a-ok':'fb016a-warn');
    if(L.busy&&L.job&&L.job.kind==='offline'&&progressLive&&progressLive.kind==='offline'){
      var pg=progressLive;var pct=pg.total.bytes>0?Math.round(pg.done.bytes/pg.total.bytes*100):Math.round(pg.done.assets/Math.max(1,pg.total.assets)*100);
      els.offBarWrap.hidden=false;els.offBar.style.width=Math.max(0,Math.min(100,pct))+'%';els.offBarWrap.className='fb016a-bar';
      els.offProg.hidden=false;setText(els.offProg,'DOWNLOADING '+pg.done.assets+' / '+pg.total.assets+' assets \u00b7 '+fmtBytes(pg.done.bytes)+' / '+fmtBytes(pg.total.bytes)+' ('+pct+'%)'+(pg.current?' \u00b7 '+pg.current:''));
    }else if(st.completeAssets>0&&!st.offlineReady){
      var pct2=st.totalBytes>0?Math.round(st.completeBytes/st.totalBytes*100):0;
      els.offBarWrap.hidden=false;els.offBar.style.width=pct2+'%';els.offBarWrap.className='fb016a-bar warn';
      els.offProg.hidden=false;setText(els.offProg,st.completeAssets+' / '+st.totalAssets+' verified assets \u00b7 '+fmtBytes(st.completeBytes)+' / '+fmtBytes(st.totalBytes)+' ('+pct2+'%)');
    }else if(st.offlineReady){
      els.offBarWrap.hidden=false;els.offBar.style.width='100%';els.offBarWrap.className='fb016a-bar';
      els.offProg.hidden=false;setText(els.offProg,'OFFLINE READY \u00b7 '+st.totalAssets+' / '+st.totalAssets+' assets verified \u00b7 '+fmtBytes(st.totalBytes)+(st.deep?' \u00b7 deep hash check passed':''));
    }else{
      els.offBarWrap.hidden=true;els.offProg.hidden=true;
    }
    var missing=read.missingCount||0;
    els.dlBtn.textContent=(missing>0&&st.completeAssets>0)?'REPAIR MISSING ASSETS':'DOWNLOAD OFFLINE CONTENT';
    els.dlBtn.disabled=busy||(st.offlineReady&&!missing);
    els.cancelBtn.hidden=!(busy&&L.job&&L.job.kind==='offline');
    els.verifyBtn.disabled=busy;
    els.removeBtn.disabled=busy||(st.campaign.assets===0&&(L.staged||[]).length===0&&!L.state.previousRelease);
  }
  var stInfo=storageInfo;
  if(stInfo&&stInfo.estimateSupported&&stInfo.usage!==null){setText(els.storageLine,'Storage estimate: '+fmtBytes(stInfo.usage)+' used of '+fmtBytes(stInfo.quota)+' available (browser estimate) \u00b7 Persistent storage: '+(stInfo.persistedSupported?(stInfo.persisted?'granted':'not granted'):'unavailable'));}
  else{setText(els.storageLine,'Storage estimate: not provided by this browser. Persistent storage: '+(stInfo&&stInfo.persistedSupported?(stInfo.persisted?'granted':'not granted'):'unavailable'));}

  // installation guidance: only here, only when not already running standalone
  if(els.installSec){
    els.installSec.hidden=installed;
    if(!installed){
      var ist='',steps='';
      if(L.ios&&L.safari){ist='iPhone / iPad Safari \u2014 install instructions:';steps='Tap Share (\u25a1\u2191) \u2192 Add to Home Screen \u2192 Add \u2192 Open D.U.M.B. from the Home Screen. To move existing progress, export a backup here first, then import it in the installed app.';}
      else if(L.install.promptAvailable){ist='This browser can install D.U.M.B. as a standalone app.';steps='Tap INSTALL APP to open the browser installation prompt. Installation is confirmed only when the browser reports the app was installed.';}
      else if(L.ios){ist='On iPhone / iPad use Safari to add D.U.M.B. to the Home Screen.';steps='Open the install URL in Safari, tap Share \u2192 Add to Home Screen \u2192 Add.';}
      else{ist='Native install prompt not offered by this browser right now.';steps='Use the browser menu (Install app / Add to Home screen) or open the install URL in Safari on iPhone.';}
      if(!scope){ist+=' (Browser playtest page \u2014 offline content and updates live in the installed app.)';steps='Installable app entry: '+R.bootUrl();}
      setText(els.instStatus,ist);setText(els.instSteps,steps);
      els.installBtn.hidden=!L.install.promptAvailable;
      els.openApp.href=R.bootUrl()||'#';els.openApp.hidden=scope;
    }
  }
}
function renderUpdates(){
  if(!els.panel)return;
  var L=latest,scope=L.isPwaScope;
  var state=L.state||{},upd=state.update||null,chk=state.lastUpdateCheckResult||null;
  setText(els.updLine,'Current installed release: '+(L.activeRelease||'\u2014')+'  \u00b7  Staged: '+((L.staged&&L.staged.length)?L.staged.join(', '):'none')+'  \u00b7  Latest checked: '+(chk?(chk.ok?(chk.available?'update '+chk.current+' available':'up to date'):'check failed ('+chk.reason+')'):'not checked yet'));
  var updStatus='',updCls='fb016a-line';
  if(!scope){
    updStatus='Update management is available in the installed app (outside the browser playtest scope). The browser playtest page always loads the current repository files.';
    els.checkBtn.disabled=true;els.stageBtn.hidden=true;els.actBtn.hidden=true;els.workerBtn.hidden=true;
  }else{
    var status=upd&&upd.id?(upd.status||'available'):(L.manifestCurrent&&L.activeRelease&&L.manifestCurrent!==L.activeRelease?'available':'current');
    if(!upd||!upd.id)updStatus=(L.manifestCurrent&&L.activeRelease&&L.manifestCurrent!==L.activeRelease)?'Update '+L.manifestCurrent+' available. Open DOWNLOAD UPDATE to stage it.':'Release '+L.activeRelease+' is active and up to date. No update is available.';
    else if(status==='available')updStatus='Release '+upd.id+' is available. The active release '+L.activeRelease+' is unchanged.';
    else if(status==='downloading')updStatus='Downloading release '+upd.id+' into a separate cache. Current gameplay release is unchanged.';
    else if(status==='staged')updStatus='Release '+upd.id+' is STAGED and VERIFIED \u2014 ready to install at the title screen.';
    else if(status==='activating')updStatus='Activating release '+upd.id+' and restarting\u2026';
    else if(status==='activated')updStatus='Release '+(upd.id||L.activeRelease)+' activated.';
    else if(status==='failed')updStatus='Update '+upd.id+' failed: '+String(upd.reason||upd.error||'unknown')+'. The working release '+L.activeRelease+' is preserved.'+(upd.reason==='quota'?' Free device storage or remove offline content, then retry.':' You can retry the download.');
    else updStatus='Update state: '+status;
    if(status==='failed'||/failed/.test(updStatus))updCls+=' fb016a-bad';else if(status==='staged')updCls+=' fb016a-ok';else if(status==='available'||status==='downloading')updCls+=' fb016a-warn';
    els.checkBtn.disabled=!!L.busy;els.checkBtn.textContent='CHECK FOR UPDATES';
    var canStage=status==='available'||(status==='failed'&&L.manifestCurrent&&L.manifestCurrent!==L.activeRelease);
    els.stageBtn.hidden=!(status==='available'||(status==='failed'&&upd&&upd.id));
    els.stageBtn.disabled=!!L.busy||!(status==='available'||status==='failed');
    els.stageBtn.textContent=(status==='failed'?'RETRY UPDATE DOWNLOAD':'DOWNLOAD UPDATE');
    els.actBtn.hidden=!(status==='staged');
    els.actBtn.disabled=!!L.busy||!canModify();
    if(status==='downloading'&&progressLive&&progressLive.kind==='update'){
      var pu=progressLive;var pctu=pu.total.bytes>0?Math.round(pu.done.bytes/pu.total.bytes*100):Math.round(pu.done.assets/Math.max(1,pu.total.assets)*100);
      els.updBarWrap.hidden=false;els.updBar.style.width=pctu+'%';els.updProg.hidden=false;setText(els.updProg,'DOWNLOADING UPDATE '+pu.done.assets+' / '+pu.total.assets+' assets \u00b7 '+fmtBytes(pu.done.bytes)+' / '+fmtBytes(pu.total.bytes)+' ('+pctu+'%)'+(pu.current?' \u00b7 '+pu.current:''));
    }else if(status==='staged'&&upd.totalBytes){els.updBarWrap.hidden=false;els.updBar.style.width='100%';els.updProg.hidden=false;setText(els.updProg,'STAGED AND VERIFIED \u00b7 '+(upd.totalAssets||0)+' assets \u00b7 '+fmtBytes(upd.totalBytes));}
    else{els.updBarWrap.hidden=true;els.updProg.hidden=true;}
    els.workerBtn.hidden=!L.sw.waiting;els.workerBtn.disabled=!L.sw.waiting||!canModify();
  }
  if(!scope){els.updBarWrap.hidden=true;els.updProg.hidden=true;}
  setText(els.updStatus,updStatus);els.updStatus.className=updCls;
}
function renderAbout(){
  if(!els.panel)return;
  var L=latest;
  var relObj=(L&&FB.manifest&&L.activeRelease&&FB.manifest.releases)?FB.manifest.releases[L.activeRelease]:null;
  setText(els.aboutApp,'D.U.M.B. \u2014 Deep Underground Military Base');
  setText(els.aboutStudio,'A Bean Boy Studios production.');
  var ver='Release version: installed '+(L&&L.activeRelease||'\u2014');
  if(relObj&&relObj.label)ver+=' \u00b7 '+relObj.label;
  if(L&&L.manifestCurrent&&L.manifestCurrent!==L.activeRelease)ver+=' \u00b7 latest available '+L.manifestCurrent;
  setText(els.aboutVersion,ver);
  setText(els.aboutCredits,'Credits: Bean Boy Studios \u2014 D.U.M.B. (Deep Underground Military Base). No further personnel credits are recorded in this build.');
  if(els.diagBtn)els.diagBtn.hidden=!FB.dev;
}

// ---- actions ---------------------------------------------------------------
async function doInstall(){
  var r=await FB.installApp();
  if(r.ok)setMsg('Browser accepted the install request (outcome: '+r.outcome+'). Confirm D.U.M.B. appears on the Home Screen or app list.','ok');
  else if(r.reason==='already-standalone')setMsg('D.U.M.B. is already running as the installed app.','ok');
  else if(r.outcome==='dismissed')setMsg('Install prompt dismissed. You can install later from this browser menu.','warn');
  else setMsg('The browser did not offer an install prompt right now. Use the browser menu or Safari Share \u2192 Add to Home Screen.','warn');
  refreshAll();
}
async function doDownloadOffline(){
  setMsg('Preparing offline content: downloading and verifying release assets\u2026','info');render();
  var res=await FB.startOfflineDownload();
  progressLive=null;
  await refreshAll();
  if(res.ok)setMsg('Offline content is ready: every required asset was downloaded and verified.','ok');
  else if(res.reason==='cancelled')setMsg('Download interrupted. Verified assets were kept \u2014 use REPAIR MISSING ASSETS to continue.','warn');
  else if(res.reason==='quota')setMsg('Download failed: not enough storage. Remove offline content or free device storage, then retry. Current progress and saves are untouched.','bad');
  else setMsg('Download failed ('+String(res.reason||'error')+'). Offline readiness is NOT advertised. Verified assets were kept \u2014 retry to resume.','bad');
  render();
}
async function doVerify(){
  setMsg('Verifying every required asset against the release inventory (deep SHA-256 check)\u2026','info');render();
  var res=await FB.refreshReadiness({deep:true});
  latest=await FB.getStatus();render();
  if(res.ok&&res.readiness.readiness.offlineReady)setMsg('Verification passed: offline content is complete and matches the release inventory.','ok');
  else setMsg('Verification found '+((res.ok&&res.readiness.readiness.missingCount)||0)+' missing or invalid asset(s). Offline readiness is NOT advertised; repair is available.','bad');
  render();
}
function confirmRemoveOffline(){
  openConfirm('REMOVE OFFLINE CONTENT','This removes downloaded campaign content, staged updates and the rollback copy from this device. The application shell stays installed for starting the app.\n\nCampaign checkpoints, achievements, statistics and settings are NOT changed. You will need to download campaign content again for offline play.',
    'REMOVE OFFLINE CONTENT',async function(){
      setMsg('Removing downloaded offline content\u2026','info');render();
      var res=await FB.removeOfflineContent();
      await refreshAll();
      if(res.ok)setMsg('Offline content removed ('+res.removed.assets+' campaign assets, '+res.removed.caches.length+' extra cache(s)). Campaign saves, settings and achievements are preserved.','ok');
      else setMsg('Offline content could not be removed: '+String(res.reason||'error'),'bad');
      render();
    },'Offline content removal cancelled \u2014 nothing was changed.');
}
async function doCheckUpdate(){
  setMsg('Checking for a newer release\u2026','info');render();
  var res=await FB.checkForUpdate();
  latest=await FB.getStatus();render();
  if(!res.ok)setMsg(res.reason==='offline'?'Update check failed: the device is offline or the release manifest is unavailable. The active release is unchanged.':'Update check failed: '+String(res.reason||'error'),'bad');
  else if(res.available)setMsg('Update '+res.current+' is available'+(res.staged?' and already staged and verified \u2014 ready to install.':'. Use DOWNLOAD UPDATE to stage it separately from the active release.'),'warn');
  else setMsg('Release '+res.active+' is active and up to date.','ok');
  render();
}
async function doStageUpdate(){
  setMsg('Downloading and verifying the update into a separate cache. The active release is untouched\u2026','info');render();
  var res=await FB.stageUpdate();
  progressLive=null;latest=await FB.getStatus();await refreshAll();
  if(res.ok)setMsg('Update '+res.releaseId+' is staged and verified. Install it from the title screen when ready.','ok');
  else if(res.reason==='quota')setMsg('Update failed: not enough storage to stage the new release. The working release is preserved. Remove offline content or free device storage, then retry.','bad');
  else setMsg('Update failed ('+String(res.reason||'error')+'). Incomplete content cannot activate; the working release is preserved. Retry when ready.','bad');
  render();
}
async function confirmActivate(){
  var info=await FB.activationInfo();
  if(!info.stagedId||!info.staged)return setMsg('No verified staged release is ready to install.','warn'),render();
  if(!info.safe){
    var why=!info.checks.safePoint?'The title screen is not the active safe point right now.':!info.checks.stagedCacheComplete?'The staged release did not pass verification.':!info.checks.stagedRelease?'The staged release is not ready.':'A transition or save operation is in progress.';
    setMsg('Update cannot be installed now: '+why,'warn');render();return;
  }
  var cp=info.checkpoint;
  var text='Install release '+info.stagedId+' and restart D.U.M.B.?\n\nThe app returns to its start page and loads '+info.stagedId+' from the verified staged cache. The previous release '+latest.activeRelease+' is kept as a rollback copy.\n\n'+
    (cp?'Saved checkpoint kept: '+cp.sublevel+' \u00b7 '+String(cp.label||cp.checkpointId)+' \u00b7 '+String(cp.difficulty||'').toUpperCase()+'.':'No saved campaign checkpoint exists yet.')+'\nSettings and achievements are preserved. Any progress since the last checkpoint that was not saved will be lost.';
  openConfirm('INSTALL VERIFIED UPDATE \u2014 RESTART',text,'INSTALL VERIFIED UPDATE',async function(){
    setMsg('Activating release '+info.stagedId+' and restarting\u2026','info');render();
    var res=await FB.activateUpdate({releaseId:info.stagedId});
    if(res.ok){setMsg('Restarting into release '+res.to+'\u2026','ok');render();}
    else{await refreshAll();setMsg('Update could not be activated: '+String(res.reason||'error')+'. The working release is unchanged.','bad');render();}
  },'Update installation cancelled \u2014 the active release is unchanged.');
}
async function doWorkerUpdate(){
  if(!canModify())return setMsg('Worker update can only be applied at the title screen.','warn'),render();
  var res=FB.applyWorkerUpdate();
  if(res.ok)setMsg('Restarting to apply the service-worker update\u2026','ok');
  else setMsg('Worker update could not start: '+String(res.reason||'error'),'bad');
  render();
}
function confirmDefaults(){
  openConfirm('RESTORE DEFAULTS','Restore all settings and Rookie Agent map preferences to their approved defaults? Campaign progress, achievements and statistics are not changed.',
    'RESTORE DEFAULTS',function(){
      var eng=getSettings(),r=null;
      try{r=eng.reset();}catch(e){r={ok:false,reason:String(e&&e.message||e)};}
      writeMapPrefs({size:'medium',hideMinimap:false});
      renderSettings();render();
      if(r&&r.ok)setMsg('Settings restored to defaults.','ok');else setMsg('Settings could not be reset: '+String((r&&r.reason)||'storage'),'bad');
    },'Restore defaults cancelled \u2014 settings are unchanged.');
}
function downloadText(filename,text){
  var blob=new Blob([text],{type:'application/json'});
  var url=URL.createObjectURL(blob);
  var a=el('a',{href:url,download:filename,style:'position:fixed;left:-999px;top:0'});
  doc.body.appendChild(a);a.click();
  setTimeout(function(){try{doc.body.removeChild(a);URL.revokeObjectURL(url);}catch(e){}},600);
}
async function doExport(){
  setMsg('Building portable backup from the approved save, settings and progress stores\u2026','info');render();
  try{
    var res=await FB.exportBackup();
    if(!res.ok){setMsg('Backup export failed: '+String(res.reason||'error'),'bad');render();return;}
    downloadText(res.filename,res.text);
    latest=await FB.getStatus();
    var s=res.summary;
    setMsg('Backup exported: '+res.filename+' \u00b7 '+(s.hasSave?('checkpoint '+(s.newest?s.newest.sublevel+' '+s.newest.label:'included')):'no campaign checkpoint')+' \u00b7 '+s.achievements.unlocked+' achievement(s)'+(res.warnings.length?' \u00b7 warnings: '+res.warnings.map(function(w){return w.key+' '+w.problem;}).join(', '):'')+'. Save the file with the iOS Files app or another safe location.','ok');
  }catch(e){setMsg('Backup export failed: '+String(e&&e.message||e),'bad');}
  render();
}
// File selection: read the File object first; the input is cleared only after the
// read settles. Abort / error / timeout all produce a clear rejection message so
// the panel can never remain in a validating or restoring state.
function onImportFile(){
  var input=els.fileInput;if(!input||!input.files||!input.files[0])return;
  var file=input.files[0];
  if(importBusy)return;
  function failRead(reason){
    if(input){try{input.value='';}catch(e){}}
    importBusy=false;
    latest=null;
    setMsg('IMPORT REJECTED: the selected file could not be read ('+reason+'). Existing progress is unchanged.','bad');
    render();refreshAll();
  }
  if(file.size>B.MAX_BYTES+65536){
    try{input.value='';}catch(e){}
    setMsg('IMPORT REJECTED: file is larger than the '+Math.round(B.MAX_BYTES/1048576)+' MB limit. Existing progress is unchanged.','bad');render();return;
  }
  var settled=false,reader=new FileReader();
  var timer=setTimeout(function(){
    if(settled)return;settled=true;
    try{if(reader.abort)reader.abort();}catch(e){}
    failRead('timed out');
  },30000);
  function done(text,err){
    if(settled)return;settled=true;clearTimeout(timer);
    try{if(input)input.value='';}catch(e){}
    if(err){latest=null;setMsg('IMPORT REJECTED: the selected file could not be read ('+err+'). Existing progress is unchanged.','bad');render();return;}
    handleImportText(text);
  }
  reader.onload=function(){done(String(reader.result||''),null);};
  reader.onerror=function(){done(null,'read error');};
  reader.onabort=function(){done(null,'read aborted');};
  try{reader.readAsText(file);}catch(e){done(null,String(e&&e.message||e));}
}
async function handleImportText(text){
  importBusy=true;
  setMsg('Validating backup file\u2026','info');render();
  var v=null;
  try{v=await FB.validateBackupText(text);}catch(e){v={ok:false,code:'validate-error',message:String(e&&e.message||e)};}
  if(!v||!v.ok){
    importBusy=false;
    await refreshAll();
    setMsg('IMPORT REJECTED: '+((v&&(v.message||v.code))||'invalid backup')+' Existing progress is unchanged.','bad');
    render();return;
  }
  importBusy=false;
  var s=v.summary;
  var lines=['Backup created: '+(s.createdAt||'unknown')+(s.appRelease?' \u00b7 app release '+s.appRelease:'')];
  if(s.hasSave&&s.newest)lines.push('Campaign: '+s.checkpoints.length+' checkpoint(s); newest: '+s.newest.sublevel+' \u00b7 '+String(s.newest.label||s.newest.id)+' \u00b7 '+String(s.newest.difficulty||'').toUpperCase()+' \u00b7 health '+String(s.newest.health)+'%');
  else lines.push('Campaign: no saved checkpoint in this backup (a new game will be required).');
  lines.push('Achievements: '+s.achievements.unlocked+' unlocked'+(s.completions.length?' \u00b7 completions: '+s.completions.join(', '):''));
  if(s.settings)lines.push('Settings: master '+s.settings.audio.master+' \u00b7 music '+s.settings.audio.music+' \u00b7 dialogue '+s.settings.audio.dialogue+' \u00b7 sfx '+s.settings.audio.sfx+' \u00b7 sensitivity '+s.settings.controls.lookSensitivity+' \u00b7 classic64 '+(s.settings.display.classic64?'ON':'OFF'));
  lines.push('');
  lines.push('Restoring REPLACES the current campaign progress, settings and achievements on this device. A recovery copy of the current data is stored before restoration; if any write fails the previous data is restored.');
  var validated=v;
  openConfirm('IMPORT BACKUP \u2014 CONFIRM RESTORATION',lines.join('\n'),'REPLACE CURRENT PROGRESS',async function(){
    importBusy=true;
    setMsg('Restoring backup\u2026','info');render();
    var res=null;
    try{res=await FB.applyValidatedBackup(validated);}catch(e){res={ok:false,reason:'restore-failed',detail:String(e&&e.message||e),rolledBack:false};}
    importBusy=false;
    latest=await FB.getStatus();
    if(res&&res.ok){
      lastImport={ok:true,at:Date.now(),checkpoint:validated.summary&&validated.summary.newest?validated.summary.newest:null};
      // In-place refresh of the approved stores and the title menu; no page reload.
      try{if(root.FreebuffFB014&&root.FreebuffFB014.store&&typeof root.FreebuffFB014.store.load==='function')root.FreebuffFB014.store.load();}catch(e){}
      try{settingsEngine=null;}catch(e){}
      try{if(root.FreebuffCampaignPage&&typeof root.FreebuffCampaignPage.refreshSaveState==='function')root.FreebuffCampaignPage.refreshSaveState();}catch(e){}
      setMsg('BACKUP RESTORED'+(res.recoverySaved?' (recovery copy saved)':'')+' \u2014 Continue Game is now available on the D.U.M.B. title menu. Returning to the title menu\u2026','ok');
      render();
      if(closeTimer)clearTimeout(closeTimer);
      closeTimer=setTimeout(function(){closeTimer=0;if(open&&view==='save')closePanel('imported');},1400);
    }else{
      lastImport={ok:false,at:Date.now(),reason:String((res&&(res.detail||res.reason))||'error')};
      var why=res?String(res.detail||res.reason||'error'):'error';
      if(why==='not-at-safe-point'){
        // Nothing was written: the controller refuses imports outside the title safe point.
        setMsg('IMPORT FAILED: the title menu is not the active screen right now, so nothing was restored. Existing progress is unchanged. Return to the title menu and retry the import.','bad');
      }else{
        setMsg('IMPORT FAILED: '+why+((res&&res.rolledBack)?' \u2014 previous valid data was restored.':' \u2014 previous data may be incomplete; recovery copy is stored under '+String((res&&res.recoveryKey)||B.RECOVERY_KEY)+'.')+' Existing progress is preserved; you can retry the import.','bad');
      }
      try{if(root.FreebuffCampaignPage&&typeof root.FreebuffCampaignPage.refreshSaveState==='function')root.FreebuffCampaignPage.refreshSaveState();}catch(e){}
      render();
    }
  },'Import cancelled \u2014 existing progress is unchanged.');
  render();
}

// ---- developer diagnostics overlay (dev modes only, reuses FB.diagnostics) --
function ensureDiag(){
  if(!FB.dev||els.diagPanel)return;
  try{
    els.diagPanel=el('div',{id:'fb016aDiagPanel',hidden:'',role:'dialog','aria-modal':'true','aria-label':'FB-016 diagnostics'});
    var card=el('div',{className:'fb016a-card'});
    var head=el('div',{className:'fb016a-head'});
    head.appendChild(el('b',null,'FB-016A PWA DIAGNOSTICS \u2014 DEV ONLY ('+FB.mode.toUpperCase()+')'));
    var bR=el('button',{type:'button'},'REFRESH');bR.addEventListener('click',diagRefresh);
    var bC=el('button',{type:'button'},'COPY JSON');bC.addEventListener('click',diagCopy);
    var bX=el('button',{type:'button'},'CLOSE');bX.addEventListener('click',function(){diagHide();});
    head.appendChild(bR);head.appendChild(bC);head.appendChild(bX);
    card.appendChild(head);
    var body=el('div',{className:'fb016a-body'});body.style.display='flex';body.style.flexDirection='column';
    els.diagMsg=el('p',{className:'fb016a-msg',hidden:''});
    els.diagPre=el('pre',null,'\u2026');
    body.appendChild(els.diagMsg);body.appendChild(els.diagPre);
    card.appendChild(body);els.diagPanel.appendChild(card);doc.body.appendChild(els.diagPanel);
  }catch(e){R.recordError('fb016a-diag-ui',e);}
}
function diagShow(){
  if(!FB.dev)return false;
  ensureDiag();if(!els.diagPanel)return false;
  diagOpen=true;els.diagPanel.hidden=false;diagRefresh();
  if(!diagTimer)diagTimer=setInterval(function(){if(diagOpen)diagRefresh();},1500);
  return true;
}
function diagHide(){diagOpen=false;if(els.diagPanel)els.diagPanel.hidden=true;if(diagTimer){clearInterval(diagTimer);diagTimer=0;}return true;}
async function diagRefresh(){
  if(!FB.dev||!els.diagPanel)return false;
  try{els.diagPre.textContent=JSON.stringify(await FB.diagnostics.snapshot(),null,1);els.diagMsg.hidden=true;}
  catch(e){els.diagMsg.hidden=false;els.diagMsg.textContent='Diagnostics error: '+String(e&&e.message||e);}
  return true;
}
function diagCopy(){
  try{
    var txt=els.diagPre?els.diagPre.textContent:'';
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(function(){els.diagMsg.hidden=false;els.diagMsg.textContent='Diagnostics JSON copied.';},function(){diagCopyFallback(txt);});return true;
    }
    diagCopyFallback(txt);return true;
  }catch(e){return false;}
}
function diagCopyFallback(txt){
  try{var ta=el('textarea',{style:'position:fixed;left:-999px;top:0'});ta.value=txt;doc.body.appendChild(ta);ta.select();var ok=doc.execCommand&&doc.execCommand('copy');doc.body.removeChild(ta);if(els.diagMsg){els.diagMsg.hidden=false;els.diagMsg.textContent=ok?'Diagnostics JSON copied.':'Copy unavailable; select the text manually.';}}catch(e){}
}

// ---- controller events -----------------------------------------------------
function onControllerEvent(ev){
  if(!ev)return;
  if(ev.type==='progress'){progressLive=ev;if(latest){latest.busy=true;latest.job={kind:ev.kind,releaseId:ev.releaseId};}if(open)scheduleRender();return;}
  if(ev.type==='offline'||ev.type==='update'){if(!ev.res||ev.status!=='downloading'){progressLive=(ev.type==='update'&&ev.status==='downloading')?progressLive:null;}if(open)refreshAll();return;}
  if(ev.type==='ready'||ev.type==='readiness'||ev.type==='install'||ev.type==='sw'||ev.type==='online'||ev.type==='displaymode'||ev.type==='viewport'){if(open)refreshAll();return;}
  if(open)scheduleRender();
}
function init(){
  try{FB.on(onControllerEvent);}catch(e){}
  try{U.on(function(ev){if(!ev||ev.type!=='progress'||!ev.done||!ev.total)return;progressLive=ev;if(latest){latest.busy=true;latest.job={kind:ev.kind,releaseId:ev.releaseId};}if(open)scheduleRender();});}catch(e){}
}
init();
window.FreebuffFB016AUI={version:VERSION,open:openPanel,close:closePanel,show:showView,back:goBack,refresh:refreshAll,
  isOpen:isOpen,view:function(){return view;},get message(){return msg;},get lastImport(){return lastImport;},
  closeNow:function(){if(closeTimer){clearTimeout(closeTimer);closeTimer=0;}return closePanel('now');},
  _render:render,_els:function(){return els;},_diag:{show:diagShow,hide:diagHide}};
})(typeof window!=='undefined'?window:globalThis);
