/* FB-016C D.U.M.B. OPTIONS — redesigned interface (FB-016B presentation) v1.
 *
 * FB-016C reliability changes (presentation, hierarchy, element ids, classes and
 * storage keys are unchanged from FB-016B):
 *   - no recursive refresh: opening the panel or receiving controller events
 *     never triggers refreshReadiness in a loop. pullStatus() only reads the
 *     current status snapshot and renders.
 *   - entering Download Management runs at most one guarded shallow presence
 *     check (throttled); Game Updates does not auto-start any job.
 *   - download / verify / check / stage / activate handlers are busy-guarded
 *     so repeated taps cannot start duplicate jobs.
 *   - the dev diagnostics overlay refreshes on demand only (no interval) and
 *     adds COPY REPORT for device testing.
 *
 * Presentation redesign of the approved FB-016B Options module. Same
 * hierarchy, same functions, same storage keys:
 *
 *   GAME SETTINGS       audio / controls / display / Rookie Agent map prefs / restore defaults
 *   SAVE MANAGEMENT     EXPORT BACKUP / IMPORT BACKUP (in-place restore, no page reload)
 *   DOWNLOAD MANAGEMENT offline content status, download, repair, remove, storage, install guidance
 *   GAME UPDATES        installed release, update check, download, install verified update
 *   ABOUT               D.U.M.B., Bean Boy Studios, release version, credits
 *   BACK                BACK TO TITLE returns to the title menu (distinct from submenu BACK)
 *
 * Presentation: dark charcoal / gunmetal / weathered steel panels, restrained
 * red accents, condensed retro menu typography, static CSS textures only (no
 * animated backgrounds, no continuous rendering, no continuous timers while
 * the panel is open). A clean release identifier is shown only in ABOUT; the
 * old release/display-mode/service-worker/manifest diagnostic lines are not
 * part of the player interface. Developer diagnostics stay available through
 * the existing dev modes (?fb016=diag / ?fb016=selftest) and this module's
 * dev-only diagnostics panel (_diag).
 *
 * API: window.FreebuffFB016CUI { version, open, close, show, back, refresh,
 *   isOpen, view, message, lastImport, _render, _els, _diag }
 */
(function(root){
'use strict';
var FB=root.FreebuffFB016C||root.FreebuffFB016;
if(!FB)return;
if(root.FreebuffFB016CUI&&root.FreebuffFB016CUI.version>=1)return;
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
var jobBusy=false,verifyBusy=false,checkBusy=false,stageBusy=false,activateBusy=false;
var verifyPhase='',downloadCheckAt=0,downloadChecking=false,pullQueued=false,pullTimer=0;
var VIEWS=['main','game-settings','save','download','updates','about'];
var CATS=[['game-settings','GAME SETTINGS','AUDIO \u00b7 CONTROLS \u00b7 DISPLAY'],
  ['save','SAVE MANAGEMENT','BACKUP EXPORT / IMPORT'],
  ['download','DOWNLOAD MANAGEMENT','OFFLINE CONTENT \u00b7 STORAGE'],
  ['updates','GAME UPDATES','VERSION \u00b7 UPDATES'],
  ['about','ABOUT','D.U.M.B. \u00b7 BEAN BOY STUDIOS']];

function el(tag,attrs,text){
  var e=doc.createElement(tag);
  if(attrs)Object.keys(attrs).forEach(function(k){if(k==='style')e.style.cssText=attrs[k];else if(k==='hidden')e.hidden=(attrs[k]!==false);else if(k==='className')e.className=attrs[k];else e.setAttribute(k,attrs[k]);});
  if(text!==undefined&&text!==null)e.textContent=String(text);
  return e;
}
function setText(e,text){if(typeof e==='string')e=doc.getElementById(e);if(e)e.textContent=text==null?'':String(text);}
function fmtBytes(n){return R.formatBytes(n);}
function setMsg(text,kind){msg={text:String(text||''),kind:kind||'info'};renderMsg();}
function renderMsg(){var e=els.msg;if(!e)return;e.textContent=msg.text||'';e.className='fb016b-msg'+(msg.kind?' fb016b-'+msg.kind:'');e.hidden=!msg.text;}

function css(){
  var D="'Arial Narrow','Helvetica Neue',Impact,'Franklin Gothic Medium',Haettenschweiler,sans-serif";
  var M="ui-monospace,Menlo,Consolas,'Courier New',monospace";
  return '#fb016bPanel.fb016b-overlay{position:fixed;inset:0;z-index:70;display:flex;align-items:stretch;justify-content:center;padding:max(6px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(6px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));box-sizing:border-box;background:radial-gradient(130% 100% at 50% 0%,#2a2e31 0%,#15181a 46%,#060708 100%)}'+
  '.fb016b-overlay[hidden]{display:none!important}'+
  '#fb016bPanel [hidden],#fb016bConfirm [hidden]{display:none!important}'+
  '.fb016b-card{display:flex;flex-direction:column;width:100%;max-width:860px;min-height:0;position:relative;border:1px solid #464c50;border-top-color:#6a7175;border-bottom-color:#050607;border-radius:3px;background:linear-gradient(180deg,#1b1f21 0%,#14171a 40%,#101214 100%);color:#dcd7c8;font-family:'+M+';box-shadow:0 0 0 1px #050607,0 0 0 4px #0e1011,0 0 0 5px #2c3134,0 14px 44px rgba(0,0,0,.72)}'+
  '.fb016b-card:before{content:"";position:absolute;inset:0;pointer-events:none;border-radius:2px;opacity:.55;background:repeating-linear-gradient(90deg,rgba(255,255,255,.028) 0 1px,transparent 1px 3px),repeating-linear-gradient(0deg,rgba(0,0,0,.16) 0 1px,transparent 1px 4px)}'+
  '.fb016b-card>*{position:relative}'+
  '.fb016b-head{flex:none;display:flex;align-items:center;gap:10px;min-height:48px;padding:5px 10px 5px 12px;border-bottom:2px solid #7d1f17;background:linear-gradient(180deg,#30363a 0%,#22272a 55%,#181c1e 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.09),0 1px 0 #050607;box-sizing:border-box}'+
  '.fb016b-brand{display:flex;align-items:center;gap:8px;flex:none}'+
  '.fb016b-lamp{width:9px;height:9px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#ff9a7a,#c2301c 55%,#4d0f08);box-shadow:0 0 6px #d2402a,0 0 0 1px #1a0906}'+
  '.fb016b-brand b{font:700 19px/1 '+D+';letter-spacing:.1em;color:#ece6d6;text-shadow:0 1px 0 #000}'+
  '.fb016b-crumb{flex:1;min-width:0;padding-left:10px;border-left:1px solid #4a5054;font:700 13px/1.1 '+D+';letter-spacing:.18em;color:#e3b95e;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'+
  '#fb016bBack{flex:none;min-height:40px;padding:0 14px;border:1px solid #666d71;border-bottom-color:#07080a;border-radius:2px;background:linear-gradient(180deg,#3a4044,#202528 60%,#16191b);color:#f0ead9;font:700 12px/1 '+D+';letter-spacing:.14em;text-transform:uppercase;cursor:pointer;touch-action:manipulation;box-shadow:inset 0 1px 0 rgba(255,255,255,.12);text-shadow:0 1px 0 #000}'+
  '#fb016bBack:active{background:linear-gradient(180deg,#131618,#24292c);box-shadow:inset 0 2px 3px #000;color:#ffd2bf;border-color:#8a2a1e}'+
  '.fb016b-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:10px 12px 16px;user-select:text;-webkit-user-select:text}'+
  '.fb016b-view[hidden]{display:none!important}'+
  '.fb016b-cats{display:flex;flex-direction:column;gap:6px}'+
  '.fb016b-cat{position:relative;display:block;width:100%;min-height:54px;padding:9px 14px 9px 40px;border:1px solid #3e4448;border-left:3px solid #565d61;border-radius:2px;background:linear-gradient(180deg,#2a2f33 0%,#1d2124 52%,#15181a 100%);color:#ece6d6;font:700 18px/1.1 '+D+';letter-spacing:.12em;text-align:left;text-transform:uppercase;cursor:pointer;touch-action:manipulation;box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 1px 0 #050607;box-sizing:border-box;text-shadow:0 1px 0 #000}'+
  '.fb016b-cat:before{content:"";position:absolute;left:13px;top:50%;margin-top:-7px;border-left:10px solid #c4462f;border-top:7px solid transparent;border-bottom:7px solid transparent;opacity:.3}'+
  '.fb016b-cat small{display:block;margin-top:3px;font:700 10px/1.3 '+M+';letter-spacing:.12em;color:#8d9599;text-shadow:none}'+
  '.fb016b-cat:hover,.fb016b-cat:focus-visible{background:linear-gradient(180deg,#3a4045 0%,#272c30 52%,#1a1e20 100%);border-left-color:#c4462f;outline:none}'+
  '.fb016b-cat:hover:before,.fb016b-cat:focus-visible:before{opacity:1}'+
  '.fb016b-cat:active{background:linear-gradient(180deg,#101214,#1d2124);box-shadow:inset 0 2px 4px #000;border-color:#7d1f17;color:#ffd7c5}'+
  '.fb016b-cat.back{border-left-color:#7d1f17;background:linear-gradient(180deg,#241917 0%,#1a1413 60%,#121010 100%);color:#f0d9c8}'+
  '.fb016b-cat.back small{color:#a3908a}'+
  '.fb016b-sec{margin:0 0 12px}'+
  '.fb016b-sec h2{display:flex;align-items:center;gap:10px;margin:0 0 2px;font:700 12.5px/1 '+D+';letter-spacing:.2em;color:#d7c9a8;text-transform:uppercase}'+
  '.fb016b-sec h2:after{content:"";flex:1;height:1px;background:linear-gradient(90deg,#8a2a1e 0%,#4a2a26 45%,transparent 100%)}'+
  '.fb016b-line{margin:0 0 5px;font:12.5px/1.45 '+M+';color:#ddd8ca;overflow-wrap:anywhere}'+
  '.fb016b-small{margin:4px 0 0;font:10.5px/1.45 '+M+';color:#8f979b;overflow-wrap:anywhere}'+
  '.fb016b-ok{color:#c3d49e}.fb016b-warn{color:#e6b95c}.fb016b-bad{color:#ff9c84}'+
  '.fb016b-msg{margin:0 0 10px;padding:7px 10px 7px 12px;border:1px solid #4a5054;border-left:4px solid #9aa1a5;border-radius:2px;background:#0d1012;font:11.5px/1.42 '+M+';color:#e3ded0;overflow-wrap:anywhere}'+
  '.fb016b-msg.fb016b-bad{border-color:#7d1f17;border-left-color:#e0593f;background:#1d100d;color:#ffc7b8}'+
  '.fb016b-msg.fb016b-ok{border-color:#4f5a3c;border-left-color:#b8c97f;background:#12160d;color:#dfe7c3}'+
  '.fb016b-msg.fb016b-warn{border-color:#66542a;border-left-color:#e6b95c;background:#1a160c;color:#f2d896}'+
  '.fb016b-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:46px;padding:4px 2px;border-bottom:1px solid #23282b}'+
  '.fb016b-row:last-child{border-bottom:0}'+
  '.fb016b-row label,.fb016b-row .fb016b-label{flex:1 1 140px;font:700 12px/1.25 '+D+';letter-spacing:.1em;color:#e4dfd0;text-transform:uppercase}'+
  '.fb016b-row output{flex:none;width:50px;text-align:right;font:700 12px/1 '+M+';color:#e6b95c}'+
  '.fb016b-row input[type="range"]{-webkit-appearance:none;appearance:none;flex:1 1 150px;min-width:120px;width:100%;height:38px;margin:0;background:transparent;touch-action:pan-y;cursor:pointer}'+
  '.fb016b-row input[type="range"]::-webkit-slider-runnable-track{height:10px;border:1px solid #3c4246;border-radius:2px;background:linear-gradient(90deg,#b8402a 0,var(--f,50%),#0a0c0d var(--f,50%));box-shadow:inset 0 1px 3px #000}'+
  '.fb016b-row input[type="range"]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:22px;height:28px;margin-top:-10px;border:1px solid #6a7175;border-bottom-color:#07080a;border-radius:2px;background:linear-gradient(180deg,#4d5458 0%,#2a2f32 55%,#181b1d 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.2),0 1px 2px #000}'+
  '.fb016b-row input[type="range"]::-moz-range-track{height:10px;border:1px solid #3c4246;border-radius:2px;background:#0a0c0d}'+
  '.fb016b-row input[type="range"]::-moz-range-progress{height:10px;border-radius:2px;background:#b8402a}'+
  '.fb016b-row input[type="range"]::-moz-range-thumb{width:20px;height:26px;border:1px solid #6a7175;border-radius:2px;background:linear-gradient(180deg,#4d5458,#181b1d)}'+
  '.fb016b-row input[type="range"]:focus-visible{outline:1px dotted #c9c3ae}'+
  '.fb016b-btn,.fb016b-toggle,.fb016b-seg button{min-height:44px;padding:0 14px;border:1px solid #5b6266;border-bottom-color:#07080a;border-radius:2px;background:linear-gradient(180deg,#3a4044 0%,#24292c 55%,#181b1d 100%);color:#ece6d6;font:700 12.5px/1.1 '+D+';letter-spacing:.12em;text-transform:uppercase;cursor:pointer;touch-action:manipulation;text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 1px 0 #050607;text-shadow:0 1px 0 #000}'+
  '.fb016b-btn:active,.fb016b-toggle:active,.fb016b-seg button:active{background:linear-gradient(180deg,#121517,#24292c);box-shadow:inset 0 2px 4px #000;border-color:#8a2a1e;color:#ffd7c5}'+
  '.fb016b-btn.primary{background:linear-gradient(180deg,#b23a25 0%,#872515 55%,#671a0e 100%);border-color:#d8694c;border-bottom-color:#3d0f08;color:#fff4e8}'+
  '.fb016b-btn.primary:active{background:linear-gradient(180deg,#671a0e,#8f2717)}'+
  '.fb016b-btn.danger{background:linear-gradient(180deg,#2b1a17,#1b1211);border-color:#8a2a1e;color:#f6c2b2}'+
  '.fb016b-btn:disabled,.fb016b-btn[disabled]{opacity:.36;cursor:default;box-shadow:none}'+
  '.fb016b-btn.sel,.fb016b-toggle[data-active="true"],.fb016b-seg button[data-active="true"]{background:linear-gradient(180deg,#c0432c 0%,#8c2717 55%,#671a0e 100%);border-color:#eb8a6c;color:#fff4e8}'+
  '.fb016b-toggle[data-active="false"],.fb016b-seg button[data-active="false"]{color:#b9b4a6}'+
  '.fb016b-seg{display:flex;gap:6px;flex-wrap:wrap}'+
  '.fb016b-actions{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 4px}'+
  '.fb016b-actions .fb016b-btn{flex:1 1 170px}'+
  '.fb016b-bar{height:10px;margin:6px 0;border:1px solid #3c4246;border-radius:2px;background:#090b0c;box-shadow:inset 0 1px 3px #000;overflow:hidden}'+
  '.fb016b-bar>i{display:block;height:100%;width:0;background:repeating-linear-gradient(90deg,#b8402a 0 6px,#8c2717 6px 8px)}'+
  '.fb016b-bar.warn>i{background:repeating-linear-gradient(90deg,#e0b45a 0 6px,#a67e2c 6px 8px)}'+
  '.fb016b-bar[hidden]{display:none!important}'+
  '.fb016b-aboutname{margin:2px 0 2px;font:700 32px/1 '+D+';letter-spacing:.14em;color:#f0ead9;text-shadow:0 2px 0 #000}'+
  '.fb016b-aboutsub{margin:0 0 12px;font:700 11px/1.3 '+M+';letter-spacing:.18em;color:#9aa1a5}'+
  '#fb016bConfirm{position:fixed;inset:0;z-index:90;display:grid;place-items:center;padding:max(12px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));background:rgba(3,4,5,.86);box-sizing:border-box}'+
  '#fb016bConfirm[hidden]{display:none!important}'+
  '#fb016bConfirmBox{width:100%;max-width:520px;max-height:100%;overflow-y:auto;overscroll-behavior:contain;border:1px solid #6a7175;border-top:3px solid #a8321f;border-radius:2px;background:linear-gradient(180deg,#202427,#14171a);color:#e6e0d0;padding:14px 14px 12px;font-family:'+M+';box-shadow:0 0 0 1px #050607,0 16px 44px rgba(0,0,0,.75);box-sizing:border-box}'+
  '#fb016bConfirmBox h3{margin:0 0 8px;font:700 15px/1.15 '+D+';letter-spacing:.14em;color:#f0ead9;text-transform:uppercase}'+
  '#fb016bConfirmText{margin:0 0 10px;font:11.5px/1.5 '+M+';white-space:pre-wrap;overflow-wrap:anywhere;color:#d6d1c2}'+
  '#fb016bConfirmBox .fb016b-btn{flex:1 1 180px}'+
  '#fb016bConfirmYes{background:linear-gradient(180deg,#b23a25,#7a2013);border-color:#e0765a;border-bottom-color:#3d0f08;color:#fff4e8}'+
  '#fb016bDiagPanel{position:fixed;inset:0;z-index:86;display:flex;align-items:stretch;justify-content:center;background:rgba(3,4,5,.95);padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));box-sizing:border-box}'+
  '#fb016bDiagPanel[hidden]{display:none!important}'+
  '#fb016bDiagPanel pre{flex:1;min-height:0;overflow:auto;margin:0;padding:8px;border:1px solid #3c4246;background:#080a0b;color:#cfd6d2;font:10px/1.42 '+M+';white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text}'+
  '@media (orientation:landscape) and (max-height:460px){.fb016b-head{min-height:42px;padding:3px 8px}.fb016b-brand b{font-size:16px}.fb016b-crumb{font-size:11.5px}.fb016b-body{padding:7px 9px 12px}.fb016b-cat{min-height:46px;padding:6px 10px 6px 36px;font-size:15px}.fb016b-cat small{font-size:9.5px}.fb016b-row{min-height:40px}.fb016b-btn,.fb016b-toggle,.fb016b-seg button{min-height:40px;font-size:11.5px}.fb016b-actions .fb016b-btn{flex-basis:140px}#fb016bBack{min-height:36px}.fb016b-aboutname{font-size:24px}}';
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
  var s=el('section',{className:'fb016b-sec'});
  s.appendChild(el('h2',null,title));
  return s;
}
function btn(id,label,cls,fn){
  var b=el('button',{id:id,type:'button',className:'fb016b-btn'+(cls?' '+cls:'')},label);
  if(fn)b.addEventListener('click',fn);
  return b;
}
function ensureShell(){
  if(els.panel)return;
  try{
    var st=el('style',{id:'fb016bStyle'});st.textContent=css();doc.head.appendChild(st);

    els.panel=el('div',{id:'fb016bPanel',className:'fb016b-overlay',hidden:'',role:'dialog','aria-modal':'true','aria-label':'D.U.M.B. Options'});
    var card=el('div',{className:'fb016b-card'});
    var head=el('div',{className:'fb016b-head'});
    var brand=el('div',{className:'fb016b-brand'});
    brand.appendChild(el('span',{className:'fb016b-lamp','aria-hidden':'true'}));
    brand.appendChild(el('b',null,'D.U.M.B.'));
    head.appendChild(brand);
    els.crumb=el('div',{id:'fb016bCrumb',className:'fb016b-crumb'},'OPTIONS');
    head.appendChild(els.crumb);
    els.backBtn=el('button',{id:'fb016bBack',type:'button','aria-label':'Back'},'\u25c2 BACK TO TITLE');
    els.backBtn.addEventListener('click',goBack);
    head.appendChild(els.backBtn);
    card.appendChild(head);
    var body=el('div',{className:'fb016b-body'});
    els.msg=el('p',{id:'fb016bMsg',className:'fb016b-msg',hidden:'','aria-live':'polite'});
    body.appendChild(els.msg);

    // ---- main category list ----
    var main=el('div',{id:'fb016bMain',className:'fb016b-view fb016b-cats'});
    CATS.forEach(function(c){
      var id='fb016bCat'+c[0].replace(/(^|-)([a-z])/g,function(m,a,b){return b.toUpperCase();});
      var b=el('button',{id:id,type:'button',className:'fb016b-cat','data-fb016b-cat':c[0]},c[1]);
      b.appendChild(el('small',null,c[2]));
      b.addEventListener('click',function(){showView(c[0]);});
      main.appendChild(b);
    });
    var backCat=el('button',{id:'fb016bCatBack',type:'button',className:'fb016b-cat back'},'BACK');
    backCat.appendChild(el('small',null,'RETURN TO TITLE MENU'));
    backCat.addEventListener('click',function(){closePanel('back');});
    main.appendChild(backCat);
    body.appendChild(main);els.viewMain=main;

    // ---- GAME SETTINGS ----
    var vSet=el('div',{id:'fb016bViewGameSettings',className:'fb016b-view',hidden:''});
    var audioSec=section('AUDIO');
    els.setAudioRows=el('div');audioSec.appendChild(els.setAudioRows);
    audioSec.appendChild(el('p',{className:'fb016b-small'},'Music volume is saved for future levels with a music source; it does not change current gameplay audio.'));
    vSet.appendChild(audioSec);
    var ctlSec=section('CONTROLS');
    els.setControlRows=el('div');ctlSec.appendChild(els.setControlRows);
    vSet.appendChild(ctlSec);
    var dispSec=section('DISPLAY');
    var rowC=el('div',{className:'fb016b-row'});
    rowC.appendChild(el('span',{className:'fb016b-label'},'CLASSIC 64 FILTER'));
    els.classicBtn=el('button',{id:'fb016bClassic64',type:'button',className:'fb016b-toggle',draggable:'false'},'ON');
    els.classicBtn.addEventListener('click',function(){
      var eng=getSettings();
      var cur=!!(eng.get('display')||{}).classic64;
      eng.set('display.classic64',!cur);
      setMsg('Classic 64 filter '+(cur?'OFF':'ON')+'.','ok');renderSettings();render();
    });
    rowC.appendChild(els.classicBtn);dispSec.appendChild(rowC);
    vSet.appendChild(dispSec);
    var mapSec=section('ROOKIE AGENT MAP');
    var rowS=el('div',{className:'fb016b-row'});
    rowS.appendChild(el('span',{className:'fb016b-label'},'MINIMAP SIZE'));
    var seg=el('span',{className:'fb016b-seg',role:'group','aria-label':'Minimap size'});
    els.mapSizeBtns=[];
    MAP_SIZES.forEach(function(sz){
      var b=el('button',{type:'button','data-size':sz},MAP_LABELS[sz]);
      b.addEventListener('click',function(){writeMapPrefs({size:sz});setMsg('Rookie Agent minimap size: '+MAP_LABELS[sz]+'.','ok');renderSettings();render();});
      seg.appendChild(b);els.mapSizeBtns.push(b);
    });
    rowS.appendChild(seg);mapSec.appendChild(rowS);
    var rowH=el('div',{className:'fb016b-row'});
    rowH.appendChild(el('span',{className:'fb016b-label'},'MINIMAP VISIBILITY'));
    els.hideMinimapBtn=el('button',{id:'fb016bHideMinimap',type:'button',className:'fb016b-toggle'},'HIDE MINIMAP');
    els.hideMinimapBtn.addEventListener('click',function(){
      var mp=readMapPrefs();writeMapPrefs({hideMinimap:!mp.hideMinimap});
      setMsg('Rookie Agent minimap '+(mp.hideMinimap?'shown':'hidden')+' (a compact MAP button stays available).','ok');renderSettings();render();
    });
    rowH.appendChild(els.hideMinimapBtn);mapSec.appendChild(rowH);
    mapSec.appendChild(el('p',{className:'fb016b-small'},'Rookie Agent only. The Veteran Agent has no minimap, so these preferences never apply in Veteran mode.'));
    vSet.appendChild(mapSec);
    var defSec=section('RESET');
    var actDef=el('div',{className:'fb016b-actions'});
    els.defaultsBtn=btn('fb016bDefaults','RESTORE DEFAULTS','',confirmDefaults);
    actDef.appendChild(els.defaultsBtn);defSec.appendChild(actDef);
    defSec.appendChild(el('p',{className:'fb016b-small'},'Restores settings and Rookie map preferences. Campaign progress, achievements and statistics are not changed.'));
    els.setStorageNote=el('p',{className:'fb016b-small'});defSec.appendChild(els.setStorageNote);
    vSet.appendChild(defSec);
    body.appendChild(vSet);els.viewGameSettings=vSet;

    // ---- SAVE MANAGEMENT ----
    var vSave=el('div',{id:'fb016bViewSave',className:'fb016b-view',hidden:''});
    var sSave=section('SAVE MANAGEMENT');
    sSave.appendChild(el('p',{className:'fb016b-line'},'Portable backup of campaign progress, achievements and settings as a .json file. Every backup is validated before anything is replaced.'));
    var actB=el('div',{className:'fb016b-actions'});
    els.exportBtn=btn('fb016bExport','EXPORT BACKUP (.json)','primary',doExport);actB.appendChild(els.exportBtn);
    els.importBtn=btn('fb016bImport','IMPORT BACKUP\u2026','',function(){if(els.fileInput&&!importBusy)els.fileInput.click();});actB.appendChild(els.importBtn);
    sSave.appendChild(actB);
    els.fileInput=el('input',{type:'file',id:'fb016bImportFile',accept:'.json,application/json',hidden:'','aria-label':'Select D.U.M.B. backup file'});
    els.fileInput.addEventListener('change',onImportFile);
    sSave.appendChild(els.fileInput);
    els.backupStatus=el('p',{className:'fb016b-line'});sSave.appendChild(els.backupStatus);
    sSave.appendChild(el('p',{className:'fb016b-small'},'Importing replaces the save and settings on this device and merges achievements: achievements already earned on this device are kept, and achievements missing from the backup are added. A recovery copy of the current data is stored first; if anything fails, the previous data is restored.'));
    sSave.appendChild(el('p',{className:'fb016b-small'},'Backups also move progress between Safari and the installed app: export in one, install or open the other, then import here.'));
    sSave.appendChild(el('p',{className:'fb016b-small fb016b-warn'},'Removing the installed app or clearing website data can erase local progress. Keep portable backups.'));
    vSave.appendChild(sSave);body.appendChild(vSave);els.viewSave=vSave;

    // ---- DOWNLOAD MANAGEMENT ----
    var vDl=el('div',{id:'fb016bViewDownload',className:'fb016b-view',hidden:''});
    var sDl=section('OFFLINE CONTENT');
    els.shellLine=el('p',{className:'fb016b-line'});sDl.appendChild(els.shellLine);
    els.campLine=el('p',{className:'fb016b-line'});sDl.appendChild(els.campLine);
    els.offBarWrap=el('div',{className:'fb016b-bar',hidden:''});els.offBar=el('i');els.offBarWrap.appendChild(els.offBar);sDl.appendChild(els.offBarWrap);
    els.offProg=el('p',{className:'fb016b-small',hidden:''});sDl.appendChild(els.offProg);
    var actD=el('div',{className:'fb016b-actions'});
    els.dlBtn=btn('fb016bDl','DOWNLOAD OFFLINE CONTENT','primary',doDownloadOffline);actD.appendChild(els.dlBtn);
    els.cancelBtn=btn('fb016bCancel','CANCEL DOWNLOAD','',function(){FB.cancelDownload();setMsg('Download stopped. Verified files were kept for repair.','warn');render();});els.cancelBtn.hidden=true;actD.appendChild(els.cancelBtn);
    els.verifyBtn=btn('fb016bVerify','VERIFY OFFLINE CONTENT','',doVerify);actD.appendChild(els.verifyBtn);
    els.removeBtn=btn('fb016bRemove','REMOVE OFFLINE CONTENT','danger',confirmRemoveOffline);actD.appendChild(els.removeBtn);
    sDl.appendChild(actD);
    els.storageLine=el('p',{className:'fb016b-small'});sDl.appendChild(els.storageLine);
    sDl.appendChild(el('p',{className:'fb016b-small'},'Offline content is marked ready only when every required file is present and verified. Stopped downloads resume from verified files. Removing offline content deletes downloaded campaign content and staged updates; campaign saves, settings and achievements are not changed.'));
    vDl.appendChild(sDl);
    els.installSec=section('INSTALL');
    els.instStatus=el('p',{className:'fb016b-line'});els.installSec.appendChild(els.instStatus);
    els.instSteps=el('p',{className:'fb016b-small'});els.installSec.appendChild(els.instSteps);
    var actI=el('div',{className:'fb016b-actions'});
    els.installBtn=btn('fb016bInstall','INSTALL APP','primary',doInstall);actI.appendChild(els.installBtn);
    els.openApp=el('a',{id:'fb016bOpenApp',className:'fb016b-btn primary'},'OPEN INSTALLABLE APP');actI.appendChild(els.openApp);
    els.installSec.appendChild(actI);
    vDl.appendChild(els.installSec);
    body.appendChild(vDl);els.viewDownload=vDl;

    // ---- GAME UPDATES ----
    var vUp=el('div',{id:'fb016bViewUpdates',className:'fb016b-view',hidden:''});
    var sUp=section('GAME UPDATES');
    els.updLine=el('p',{className:'fb016b-line'});sUp.appendChild(els.updLine);
    els.updStatus=el('p',{className:'fb016b-line'});sUp.appendChild(els.updStatus);
    els.updBarWrap=el('div',{className:'fb016b-bar',hidden:''});els.updBar=el('i');els.updBarWrap.appendChild(els.updBar);sUp.appendChild(els.updBarWrap);
    els.updProg=el('p',{className:'fb016b-small',hidden:''});sUp.appendChild(els.updProg);
    var actU=el('div',{className:'fb016b-actions'});
    els.checkBtn=btn('fb016bCheck','CHECK FOR UPDATES','',doCheckUpdate);actU.appendChild(els.checkBtn);
    els.stageBtn=btn('fb016bStage','DOWNLOAD UPDATE','primary',doStageUpdate);actU.appendChild(els.stageBtn);
    els.actBtn=btn('fb016bActivate','INSTALL VERIFIED UPDATE','primary',confirmActivate);actU.appendChild(els.actBtn);
    els.workerBtn=btn('fb016bWorker','RESTART TO APPLY APP UPDATE','',doWorkerUpdate);els.workerBtn.hidden=true;actU.appendChild(els.workerBtn);
    sUp.appendChild(actU);
    sUp.appendChild(el('p',{className:'fb016b-small'},'Updates are downloaded and verified separately from the active release. Installation happens here, at the title screen, after confirmation. Saved progress, settings and achievements are kept; progress since the last checkpoint that was not saved is lost.'));
    vUp.appendChild(sUp);body.appendChild(vUp);els.viewUpdates=vUp;

    // ---- ABOUT ----
    var vAb=el('div',{id:'fb016bViewAbout',className:'fb016b-view',hidden:''});
    var sAb=section('ABOUT');
    sAb.appendChild(el('p',{className:'fb016b-aboutname'},'D.U.M.B.'));
    sAb.appendChild(el('p',{className:'fb016b-aboutsub'},'DEEP UNDERGROUND MILITARY BASE'));
    els.aboutStudio=el('p',{className:'fb016b-line'});sAb.appendChild(els.aboutStudio);
    els.aboutVersion=el('p',{className:'fb016b-line'});sAb.appendChild(els.aboutVersion);
    els.aboutCredits=el('p',{className:'fb016b-small'});sAb.appendChild(els.aboutCredits);
    // Developer diagnostics are not part of the player interface: the entry exists only in dev modes.
    if(FB.dev){
      var actAb=el('div',{className:'fb016b-actions'});
      els.diagBtn=btn('fb016bDiag','DEV DIAGNOSTICS','',function(){closePanel('diagnostics');diagShow();});actAb.appendChild(els.diagBtn);
      els.diagNote=el('p',{className:'fb016b-small'},'Developer mode only: also available with ?fb016=diag or ?fb016=selftest in the URL.');actAb.appendChild(els.diagNote);
      sAb.appendChild(actAb);
    }
    vAb.appendChild(sAb);body.appendChild(vAb);els.viewAbout=vAb;

    card.appendChild(body);
    els.panel.appendChild(card);
    doc.body.appendChild(els.panel);

    // ---- confirm dialog ----
    els.confirm=el('div',{id:'fb016bConfirm',hidden:'',role:'alertdialog','aria-modal':'true'});
    var cb=el('div',{id:'fb016bConfirmBox'});
    cb.appendChild(el('h3',{id:'fb016bConfirmTitle'},'CONFIRM'));
    els.confirmText=el('p',{id:'fb016bConfirmText'});cb.appendChild(els.confirmText);
    var ca=el('div',{className:'fb016b-actions'});
    els.confirmYes=el('button',{type:'button',id:'fb016bConfirmYes',className:'fb016b-btn'},'CONFIRM');
    els.confirmYes.addEventListener('click',function(){hideConfirm(true);});
    els.confirmNo=el('button',{type:'button',id:'fb016bConfirmNo',className:'fb016b-btn'},'CANCEL');
    els.confirmNo.addEventListener('click',function(){hideConfirm(false);});
    ca.appendChild(els.confirmYes);ca.appendChild(els.confirmNo);cb.appendChild(ca);
    els.confirm.appendChild(cb);doc.body.appendChild(els.confirm);

    // ---- settings rows (existing settings store, unchanged paths) ----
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
        var id='fb016b-set-'+i;
        var row=el('div',{className:'fb016b-row'});
        row.appendChild(el('label',{for:id},d.label));
        var out=el('output',{id:id+'-out',for:id},'100%');
        var inp=el('input',{id:id,type:'range',min:String(d.min),max:String(d.max),step:String(d.step),value:'100','data-fb016b-setting':d.path,'aria-label':d.label.toLowerCase()});
        inp.addEventListener('input',function(){
          var v=Number(inp.value)/100;
          if(!isFinite(v))return;
          var eng=getSettings();var r=eng.set(d.path,v);
          setText(out,inp.value+'%');
          try{inp.style.setProperty('--f',Math.max(0,Math.min(100,(Number(inp.value)-d.min)/(d.max-d.min)*100))+'%');}catch(e){}
          if(r&&r.ok)setMsg('Setting saved: '+d.label+'.','ok');else setMsg('Setting could not be saved ('+String((r&&r.reason)||'storage')+').','bad');
        });
        row.appendChild(out);row.appendChild(inp);
        (d.section==='audio'?els.setAudioRows:els.setControlRows).appendChild(row);
        els.setInputs.push({def:d,input:inp,output:out});
      });
    }
  }catch(e){R.recordError('fb016b-ui-shell',e);}
}
function getSettings(){
  if(!settingsEngine&&root.FreebuffAgentSettings)settingsEngine=root.FreebuffAgentSettings.createSettingsEngine();
  return settingsEngine;
}
function openConfirm(title,text,yesLabel,fn,cancelMsg){
  if(!els.confirm)return;
  setText('fb016bConfirmTitle',title);els.confirmText.textContent=text;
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
  pullStatus();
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
  if(els.backBtn)els.backBtn.textContent=(v==='main')?'\u25c2 BACK TO TITLE':'\u25c2 BACK';
  if(els.crumb){
    var crumb='OPTIONS';
    CATS.forEach(function(c){if(c[0]===v)crumb='OPTIONS \u203a '+c[1];});
    els.crumb.textContent=crumb;
  }
  if(v==='game-settings')renderSettings();
  if(!silent)render();
  try{if(els.panel&&els.panel.querySelector)els.panel.querySelector('.fb016b-body').scrollTop=0;}catch(e){}
  if(v==='download')maybeCheckDownload();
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
function schedulePull(){
  if(pullQueued)return;pullQueued=true;
  if(pullTimer)clearTimeout(pullTimer);
  pullTimer=setTimeout(function(){pullTimer=0;pullQueued=false;if(open)pullStatus();},60);
}
// Lightweight status pull: reads the current snapshot and renders. It never
// starts a readiness scan, a download or any gameplay work.
async function pullStatus(){
  try{
    latest=await FB.getStatus();
    storageInfo=await U.storageStatus();
  }catch(e){R.recordError('fb016c-ui-pull',e);}
  renderSettings();
  render();
  return latest;
}
// Entering Download Management asks for one shallow, throttled presence check
// in the installed-app scope. It never starts a download or deep verification.
function maybeCheckDownload(){
  if(!FB.isPwaScope()||downloadChecking)return;
  if(FB.busy())return;
  var now=Date.now();
  if(latest&&latest.readiness&&now-downloadCheckAt<15000)return;
  downloadChecking=true;
  Promise.resolve().then(function(){return FB.refreshReadiness({deep:false});}).then(function(){downloadCheckAt=Date.now();return pullStatus();},function(){downloadCheckAt=Date.now();}).then(function(){downloadChecking=false;},function(){downloadChecking=false;});
}
// Compatibility API: never triggers a recursive readiness loop. Pass
// {readiness:true,deep:false} for an explicit shallow refresh.
async function refreshAll(opts){
  if(opts&&opts.readiness){try{await FB.refreshReadiness({deep:!!opts.deep});}catch(e){}}
  return pullStatus();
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
      try{var mn=Number(r.def.min),mx=Number(r.def.max),cur=Number(r.input.value);r.input.style.setProperty('--f',Math.max(0,Math.min(100,mx>mn?(cur-mn)/(mx-mn)*100:50))+'%');}catch(e){}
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
  if(!bstate)bstate='No backup has been exported or imported on this device yet.';
  if(lastImport&&lastImport.ok)bstate+=' Backup restored: Continue Game is available on the title menu.';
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
    setText(els.shellLine,'Application: managed by the installed app at '+R.bootUrl());
    setText(els.campLine,'Campaign content: open the installed app to download or repair offline content.');
    els.dlBtn.disabled=true;els.cancelBtn.hidden=true;els.verifyBtn.disabled=true;els.removeBtn.disabled=true;
    els.offBarWrap.hidden=true;els.offProg.hidden=true;
  }else if(!read||!st){
    setText(els.shellLine,'Application: checking\u2026');setText(els.campLine,'Campaign content: checking\u2026');
    els.dlBtn.disabled=true;els.cancelBtn.hidden=true;els.verifyBtn.disabled=true;els.removeBtn.disabled=!!L.busy;
    els.offBarWrap.hidden=true;els.offProg.hidden=true;
  }else{
    var shellOK=read.shellReady,campOK=read.campaignReady,busy=!!L.busy;
    setText(els.shellLine,'Application: '+(shellOK?'READY \u00b7 '+st.shell.totalAssets+' files \u00b7 '+fmtBytes(st.shell.totalBytes)+' verified':'INCOMPLETE \u00b7 '+st.shell.missing+' files missing (start the app online to repair)'));
    els.shellLine.className='fb016b-line '+(shellOK?'fb016b-ok':'fb016b-bad');
    var completeText=campOK?'READY \u00b7 '+st.campaign.totalAssets+' files \u00b7 '+fmtBytes(st.campaign.totalBytes)+' verified':(st.campaign.assets>0?'INCOMPLETE \u00b7 '+st.campaign.missing+' of '+st.campaign.totalAssets+' files missing or invalid ('+fmtBytes(st.campaign.bytes)+' / '+fmtBytes(st.campaign.totalBytes)+')':'NOT DOWNLOADED \u00b7 '+st.campaign.totalAssets+' files \u00b7 '+fmtBytes(st.campaign.totalBytes));
    setText(els.campLine,'Campaign content: '+completeText);
    els.campLine.className='fb016b-line '+(campOK?'fb016b-ok':'fb016b-warn');
    if(L.busy&&L.job&&L.job.kind==='offline'&&verifyPhase){
      els.offBarWrap.hidden=false;els.offBar.style.width='100%';els.offBarWrap.className='fb016b-bar';
      els.offProg.hidden=false;setText(els.offProg,verifyPhase);
    }else if(L.busy&&L.job&&L.job.kind==='offline'&&progressLive&&progressLive.kind==='offline'){
      var pg=progressLive;var pgDone=pg.done.bytes+(pg.partial||0);var pct=pg.total.bytes>0?Math.round(pgDone/pg.total.bytes*100):Math.round(pg.done.assets/Math.max(1,pg.total.assets)*100);
      els.offBarWrap.hidden=false;els.offBar.style.width=Math.max(0,Math.min(100,pct))+'%';els.offBarWrap.className='fb016b-bar';
      els.offProg.hidden=false;setText(els.offProg,'DOWNLOADING \u00b7 '+pg.done.assets+' / '+pg.total.assets+' files \u00b7 '+fmtBytes(pgDone)+' / '+fmtBytes(pg.total.bytes)+' ('+pct+'%)');
    }else if(st.completeAssets>0&&!st.offlineReady){
      var pct2=st.totalBytes>0?Math.round(st.completeBytes/st.totalBytes*100):0;
      els.offBarWrap.hidden=false;els.offBar.style.width=pct2+'%';els.offBarWrap.className='fb016b-bar warn';
      els.offProg.hidden=false;setText(els.offProg,st.completeAssets+' / '+st.totalAssets+' files verified \u00b7 '+fmtBytes(st.completeBytes)+' / '+fmtBytes(st.totalBytes)+' ('+pct2+'%)');
    }else if(st.offlineReady){
      els.offBarWrap.hidden=false;els.offBar.style.width='100%';els.offBarWrap.className='fb016b-bar';
      els.offProg.hidden=false;setText(els.offProg,'OFFLINE READY \u00b7 '+st.totalAssets+' / '+st.totalAssets+' files verified \u00b7 '+fmtBytes(st.totalBytes));
    }else{
      els.offBarWrap.hidden=true;els.offProg.hidden=true;
    }
    var missing=read.missingCount||0;
    els.dlBtn.textContent=(missing>0&&st.completeAssets>0)?'REPAIR MISSING FILES':'DOWNLOAD OFFLINE CONTENT';
    els.dlBtn.disabled=busy||(st.offlineReady&&!missing);
    els.cancelBtn.hidden=!(busy&&L.job&&L.job.kind==='offline');
    els.verifyBtn.disabled=busy;
    els.removeBtn.disabled=busy||(st.campaign.assets===0&&(L.staged||[]).length===0&&!L.state.previousRelease);
  }
  var stInfo=storageInfo;
  if(stInfo&&stInfo.estimateSupported&&stInfo.usage!==null){setText(els.storageLine,'Device storage: '+fmtBytes(stInfo.usage)+' used of '+fmtBytes(stInfo.quota)+' available (browser estimate) \u00b7 Persistent storage: '+(stInfo.persistedSupported?(stInfo.persisted?'granted':'not granted'):'unavailable'));}
  else{setText(els.storageLine,'Device storage: not reported by this browser \u00b7 Persistent storage: '+(stInfo&&stInfo.persistedSupported?(stInfo.persisted?'granted':'not granted'):'unavailable'));}

  // installation guidance: only here, only when not already running installed
  if(els.installSec){
    els.installSec.hidden=installed;
    if(!installed){
      var ist='',steps='';
      if(L.ios&&L.safari){ist='iPhone / iPad Safari \u2014 install D.U.M.B.:';steps='Tap Share (\u25a1\u2191) \u2192 Add to Home Screen \u2192 Add \u2192 open D.U.M.B. from the Home Screen. To move existing progress, export a backup here first, then import it in the installed app.';}
      else if(L.install.promptAvailable){ist='This browser can install D.U.M.B. as an app.';steps='Tap INSTALL APP and confirm the browser prompt.';}
      else if(L.ios){ist='On iPhone / iPad, use Safari to add D.U.M.B. to the Home Screen.';steps='Open the install URL in Safari, tap Share \u2192 Add to Home Screen \u2192 Add.';}
      else{ist='This browser is not offering an install prompt right now.';steps='Use the browser menu (Install app / Add to Home screen) or open the install URL in Safari on iPhone.';}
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
  var shownRel=L.activeRelease||(FB.manifest&&FB.manifest.current)||'\u2014';
  setText(els.updLine,'Installed release: '+shownRel+'  \u00b7  Latest checked: '+(chk?(chk.ok?(chk.available?'update '+chk.current+' available':'up to date'):'check failed'):'not checked yet'));
  var updStatus='',updCls='fb016b-line';
  if(!scope){
    updStatus='Updates are managed in the installed app. This browser playtest page always loads the current release files.';
    els.checkBtn.disabled=true;els.stageBtn.hidden=true;els.actBtn.hidden=true;els.workerBtn.hidden=true;
  }else{
    var status=upd&&upd.id?(upd.status||'available'):(L.manifestCurrent&&L.activeRelease&&L.manifestCurrent!==L.activeRelease?'available':'current');
    if(!upd||!upd.id)updStatus=(L.manifestCurrent&&L.activeRelease&&L.manifestCurrent!==L.activeRelease)?'Update '+L.manifestCurrent+' is available. Use DOWNLOAD UPDATE to get it.':'Release '+L.activeRelease+' is active and up to date.';
    else if(status==='available')updStatus='Update '+upd.id+' is available. Release '+L.activeRelease+' stays active until you install it.';
    else if(status==='downloading')updStatus='Downloading update '+upd.id+'\u2026 The active release is unchanged.';
    else if(status==='staged')updStatus='Update '+upd.id+' is downloaded and verified \u2014 ready to install at the title screen.';
    else if(status==='activating')updStatus='Installing update '+upd.id+' and restarting\u2026';
    else if(status==='activated')updStatus='Update '+(upd.id||L.activeRelease)+' installed.';
    else if(status==='failed')updStatus='Update '+upd.id+' failed ('+String(upd.reason||upd.error||'unknown')+'). Release '+L.activeRelease+' is preserved.'+(upd.reason==='quota'?' Free device storage or remove offline content, then try again.':' You can try the download again.');
    else updStatus='Update state: '+status;
    if(status==='failed'||/failed/.test(updStatus))updCls+=' fb016b-bad';else if(status==='staged')updCls+=' fb016b-ok';else if(status==='available'||status==='downloading')updCls+=' fb016b-warn';
    els.checkBtn.disabled=!!L.busy;els.checkBtn.textContent='CHECK FOR UPDATES';
    var canStage=status==='available'||(status==='failed'&&L.manifestCurrent&&L.manifestCurrent!==L.activeRelease);
    els.stageBtn.hidden=!(status==='available'||(status==='failed'&&upd&&upd.id));
    els.stageBtn.disabled=!!L.busy||!(status==='available'||status==='failed');
    els.stageBtn.textContent=(status==='failed'?'RETRY UPDATE DOWNLOAD':'DOWNLOAD UPDATE');
    els.actBtn.hidden=!(status==='staged');
    els.actBtn.disabled=!!L.busy||!canModify();
    if(status==='downloading'&&verifyPhase){
      els.updBarWrap.hidden=false;els.updBar.style.width='100%';els.updProg.hidden=false;setText(els.updProg,verifyPhase);
    }else if(status==='downloading'&&progressLive&&progressLive.kind==='update'){
      var pu=progressLive;var puDone=pu.done.bytes+(pu.partial||0);var pctu=pu.total.bytes>0?Math.round(puDone/pu.total.bytes*100):Math.round(pu.done.assets/Math.max(1,pu.total.assets)*100);
      els.updBarWrap.hidden=false;els.updBar.style.width=pctu+'%';els.updProg.hidden=false;setText(els.updProg,'DOWNLOADING UPDATE \u00b7 '+pu.done.assets+' / '+pu.total.assets+' files \u00b7 '+fmtBytes(puDone)+' / '+fmtBytes(pu.total.bytes)+' ('+pctu+'%)');
    }else if(status==='staged'&&upd.totalBytes){els.updBarWrap.hidden=false;els.updBar.style.width='100%';els.updProg.hidden=false;setText(els.updProg,'DOWNLOADED AND VERIFIED \u00b7 '+(upd.totalAssets||0)+' files \u00b7 '+fmtBytes(upd.totalBytes));}
    else{els.updBarWrap.hidden=true;els.updProg.hidden=true;}
    els.workerBtn.hidden=!L.sw.waiting;els.workerBtn.disabled=!L.sw.waiting||!canModify();
  }
  if(!scope){els.updBarWrap.hidden=true;els.updProg.hidden=true;}
  setText(els.updStatus,updStatus);els.updStatus.className=updCls;
}
function renderAbout(){
  if(!els.panel)return;
  var L=latest;
  // Clean release identifier only (no display mode, service worker, manifest or milestone diagnostics).
  var relId=(L&&L.activeRelease)||(FB.manifest&&FB.manifest.current)||'\u2014';
  setText(els.aboutStudio,'A Bean Boy Studios production.');
  setText(els.aboutVersion,'Release '+relId);
  setText(els.aboutCredits,'Credits: Bean Boy Studios \u2014 D.U.M.B. (Deep Underground Military Base).');
  if(els.diagBtn)els.diagBtn.hidden=!FB.dev;
  if(els.diagNote)els.diagNote.hidden=!FB.dev;
}

// ---- actions ---------------------------------------------------------------
async function doInstall(){
  var r=await FB.installApp();
  if(r.ok)setMsg('Install requested. Confirm D.U.M.B. appears on the Home Screen or app list.','ok');
  else if(r.reason==='already-standalone')setMsg('D.U.M.B. is already running as the installed app.','ok');
  else if(r.outcome==='dismissed')setMsg('Install prompt dismissed. You can install later from this browser menu.','warn');
  else setMsg('The browser did not offer an install prompt right now. Use the browser menu or Safari Share \u2192 Add to Home Screen.','warn');
  await pullStatus();
}
async function doDownloadOffline(){
  if(jobBusy||verifyBusy||FB.busy())return;
  jobBusy=true;verifyPhase='';
  setMsg('Downloading offline content\u2026','info');render();
  var res=null;
  try{res=await FB.startOfflineDownload();}catch(e){res={ok:false,reason:String(e&&e.message||e)};}
  progressLive=null;verifyPhase='';jobBusy=false;
  await pullStatus();
  if(res.ok)setMsg('Offline content is ready. All files were downloaded and verified.','ok');
  else if(res.reason==='cancelled')setMsg('Download stopped. Verified files were kept \u2014 use REPAIR MISSING FILES to continue.','warn');
  else if(res.reason==='quota')setMsg('Download failed: not enough storage. Remove offline content or free device storage, then try again. Progress and saves are untouched.','bad');
  else setMsg('Download failed ('+String(res.reason||'error')+'). Verified files were kept \u2014 try again to resume.','bad');
  render();
}
async function doVerify(){
  if(verifyBusy||jobBusy)return;
  verifyBusy=true;
  setMsg('Checking offline content\u2026','info');render();
  var res=null;
  try{res=await FB.refreshReadiness({deep:true});}catch(e){res={ok:false,reason:String(e&&e.message||e)};}
  verifyBusy=false;
  latest=await FB.getStatus();render();
  if(res.ok&&res.readiness&&res.readiness.readiness.offlineReady)setMsg('Offline content is complete and verified.','ok');
  else setMsg('Check found '+((res.ok&&res.readiness&&res.readiness.readiness.missingCount)||0)+' missing or invalid file(s). Offline play is not available until they are repaired.','bad');
  render();
}
function confirmRemoveOffline(){
  openConfirm('REMOVE OFFLINE CONTENT','This removes downloaded campaign content, staged updates and the rollback copy from this device. The app itself stays installed.\n\nCampaign saves, achievements, statistics and settings are NOT changed. Campaign content must be downloaded again for offline play.',
    'REMOVE OFFLINE CONTENT',async function(){
      setMsg('Removing offline content\u2026','info');render();
      var res=await FB.removeOfflineContent();
      await pullStatus();
      if(res.ok)setMsg('Offline content removed. Saves, settings and achievements are preserved.','ok');
      else setMsg('Offline content could not be removed ('+String(res.reason||'error')+').','bad');
      render();
    },'Offline content removal cancelled \u2014 nothing was changed.');
}
async function doCheckUpdate(){
  if(checkBusy||jobBusy||stageBusy||verifyBusy)return;
  checkBusy=true;
  setMsg('Checking for updates\u2026','info');render();
  var res=null;
  try{res=await FB.checkForUpdate();}catch(e){res={ok:false,reason:String(e&&e.message||e)};}
  checkBusy=false;
  latest=await FB.getStatus();render();
  if(!res.ok)setMsg(res.reason==='offline'?'Update check failed: the device is offline or the update list could not be loaded. Release '+latest.activeRelease+' is unchanged.':'Update check failed ('+String(res.reason||'error')+'). Release '+latest.activeRelease+' is unchanged.','bad');
  else if(res.available)setMsg('Update '+res.current+' is available'+(res.staged?' and already downloaded \u2014 ready to install.':'. Use DOWNLOAD UPDATE to get it.'),'warn');
  else setMsg('Release '+res.active+' is active and up to date.','ok');
  render();
}
async function doStageUpdate(){
  if(stageBusy||jobBusy||checkBusy||verifyBusy||FB.busy())return;
  stageBusy=true;verifyPhase='';
  setMsg('Downloading update\u2026 The active release is unchanged.','info');render();
  var res=null;
  try{res=await FB.stageUpdate();}catch(e){res={ok:false,reason:String(e&&e.message||e)};}
  progressLive=null;verifyPhase='';stageBusy=false;await pullStatus();
  if(res.ok)setMsg('Update '+res.releaseId+' is downloaded and verified. Install it from the title screen when ready.','ok');
  else if(res.reason==='quota')setMsg('Not enough storage to download the update. Release '+latest.activeRelease+' is preserved. Free device storage or remove offline content, then try again.','bad');
  else setMsg('Update failed ('+String(res.reason||'error')+'). Incomplete files cannot be installed; release '+latest.activeRelease+' is preserved. Try again when ready.','bad');
  render();
}
async function confirmActivate(){
  if(activateBusy||stageBusy||jobBusy||checkBusy||verifyBusy||FB.busy())return;
  var info=await FB.activationInfo();
  if(!info.stagedId||!info.staged)return setMsg('No verified update is ready to install.','warn'),render();
  if(!info.safe){
    var why=!info.checks.safePoint?'the title screen is not the active screen right now.':!info.checks.stagedCacheComplete?'the downloaded update did not pass verification.':!info.checks.stagedRelease?'the update is not ready.':'a transition or save operation is in progress.';
    setMsg('Update cannot be installed now: '+why,'warn');render();return;
  }
  var cp=info.checkpoint;
  var text='Install release '+info.stagedId+' and restart D.U.M.B.?\n\nThe app restarts into release '+info.stagedId+'. The previous release '+latest.activeRelease+' is kept as a rollback copy.\n\n'+
    (cp?'Saved checkpoint kept: '+cp.sublevel+' \u00b7 '+String(cp.label||cp.checkpointId)+' \u00b7 '+String(cp.difficulty||'').toUpperCase()+'.':'No saved campaign checkpoint exists yet.')+'\nSettings and achievements are kept. Progress since the last checkpoint that was not saved is lost.';
  openConfirm('INSTALL UPDATE \u2014 RESTART',text,'INSTALL VERIFIED UPDATE',async function(){
    if(activateBusy)return;activateBusy=true;
    setMsg('Installing release '+info.stagedId+' and restarting\u2026','info');render();
    var res=null;
    try{res=await FB.activateUpdate({releaseId:info.stagedId});}catch(e){res={ok:false,reason:String(e&&e.message||e)};}
    activateBusy=false;
    if(res.ok){setMsg('Restarting into release '+res.to+'\u2026','ok');render();}
    else{await pullStatus();setMsg('Update could not be installed ('+String(res.reason||'error')+'). Release '+latest.activeRelease+' is unchanged.','bad');render();}
  },'Update installation cancelled \u2014 the active release is unchanged.');
}
async function doWorkerUpdate(){
  if(!canModify())return setMsg('An app cache update can only be applied at the title screen.','warn'),render();
  var res=FB.applyWorkerUpdate();
  if(res.ok)setMsg('Restarting to finish the app update\u2026','ok');
  else setMsg('The app update could not start ('+String(res.reason||'error')+').','bad');
  render();
}
function confirmDefaults(){
  openConfirm('RESTORE DEFAULTS','Restore all settings and Rookie Agent map preferences to their approved defaults? Campaign progress, achievements and statistics are not changed.',
    'RESTORE DEFAULTS',function(){
      var eng=getSettings(),r=null;
      try{r=eng.reset();}catch(e){r={ok:false,reason:String(e&&e.message||e)};}
      writeMapPrefs({size:'medium',hideMinimap:false});
      renderSettings();render();
      if(r&&r.ok)setMsg('Settings restored to defaults.','ok');else setMsg('Settings could not be reset ('+String((r&&r.reason)||'storage')+').','bad');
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
  setMsg('Building backup\u2026','info');render();
  try{
    var res=await FB.exportBackup();
    if(!res.ok){setMsg('Backup export failed ('+String(res.reason||'error')+'). Nothing was changed.','bad');render();return;}
    downloadText(res.filename,res.text);
    latest=await FB.getStatus();
    var s=res.summary;
    setMsg('Backup exported: '+res.filename+' \u00b7 '+(s.hasSave?('checkpoint '+(s.newest?s.newest.sublevel+' '+s.newest.label:'included')):'no campaign checkpoint')+' \u00b7 '+s.achievements.unlocked+' achievement(s)'+(res.warnings.length?' \u00b7 warnings: '+res.warnings.map(function(w){return w.key+' '+w.problem;}).join(', '):'')+'. Save the file with the iOS Files app or another safe location.','ok');
  }catch(e){setMsg('Backup export failed ('+String(e&&e.message||e)+').','bad');}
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
    render();pullStatus();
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
  setMsg('Checking backup file\u2026','info');render();
  var v=null;
  try{v=await FB.validateBackupText(text);}catch(e){v={ok:false,code:'validate-error',message:String(e&&e.message||e)};}
  if(!v||!v.ok){
    importBusy=false;
    await pullStatus();
    setMsg('IMPORT REJECTED: '+((v&&(v.message||v.code))||'invalid backup')+' Existing progress is unchanged.','bad');
    render();return;
  }
  importBusy=false;
  var s=v.summary;
  var lines=['Backup created: '+(s.createdAt||'unknown')+(s.appRelease?' \u00b7 release '+s.appRelease:'')];
  if(s.hasSave&&s.newest)lines.push('Campaign: '+s.checkpoints.length+' checkpoint(s); newest: '+s.newest.sublevel+' \u00b7 '+String(s.newest.label||s.newest.id)+' \u00b7 '+String(s.newest.difficulty||'').toUpperCase()+' \u00b7 health '+String(s.newest.health)+'%');
  else lines.push('Campaign: no saved checkpoint in this backup (a new game will be required).');
  lines.push('Achievements: '+s.achievements.unlocked+' unlocked'+(s.completions.length?' \u00b7 completions: '+s.completions.join(', '):''));
  if(s.settings)lines.push('Settings: master '+s.settings.audio.master+' \u00b7 music '+s.settings.audio.music+' \u00b7 dialogue '+s.settings.audio.dialogue+' \u00b7 sfx '+s.settings.audio.sfx+' \u00b7 sensitivity '+s.settings.controls.lookSensitivity+' \u00b7 classic64 '+(s.settings.display.classic64?'ON':'OFF'));
  lines.push('');
  lines.push('Restoring replaces the save and settings on this device and merges achievements (achievements already earned on this device are kept). A recovery copy is stored first; if anything fails, the previous data is restored.');
  var validated=v;
  openConfirm('IMPORT BACKUP \u2014 CONFIRM RESTORE',lines.join('\n'),'REPLACE CURRENT PROGRESS',async function(){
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
      setMsg('BACKUP RESTORED'+(res.recoverySaved?' (recovery copy saved)':'')+(res.achievementsMerge&&res.achievementsMerge.keptDeviceOnly?' \u00b7 '+res.achievementsMerge.keptDeviceOnly+' achievement'+(res.achievementsMerge.keptDeviceOnly===1?'':'s')+' kept on this device':'')+' \u2014 Continue Game is now available on the title menu.','ok');
      render();
      if(closeTimer)clearTimeout(closeTimer);
      closeTimer=setTimeout(function(){closeTimer=0;if(open&&view==='save')closePanel('imported');},1400);
    }else{
      lastImport={ok:false,at:Date.now(),reason:String((res&&(res.detail||res.reason))||'error')};
      var why=res?String(res.detail||res.reason||'error'):'error';
      if(why==='not-at-safe-point'){
        setMsg('IMPORT FAILED: the title menu is not the active screen right now, so nothing was restored. Existing progress is unchanged. Return to the title menu and try again.','bad');
      }else{
        setMsg('IMPORT FAILED: '+why+((res&&res.rolledBack)?' \u2014 the previous data was restored.':' \u2014 existing progress is preserved; you can try again.'),'bad');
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
    els.diagPanel=el('div',{id:'fb016bDiagPanel',hidden:'',role:'dialog','aria-modal':'true','aria-label':'FB-016 diagnostics'});
    var card=el('div',{className:'fb016b-card'});
    var head=el('div',{className:'fb016b-head'});
    head.appendChild(el('b',null,'FB-016B DIAGNOSTICS \u2014 DEV ONLY ('+FB.mode.toUpperCase()+')'));
    var bR=el('button',{type:'button'},'REFRESH');bR.addEventListener('click',diagRefresh);
    var bC=el('button',{type:'button'},'COPY JSON');bC.addEventListener('click',diagCopy);
    var bRpt=el('button',{type:'button'},'COPY REPORT');bRpt.addEventListener('click',diagReport);
    var bX=el('button',{type:'button'},'CLOSE');bX.addEventListener('click',function(){diagHide();});
    head.appendChild(bR);head.appendChild(bC);head.appendChild(bRpt);head.appendChild(bX);
    card.appendChild(head);
    var body=el('div',{className:'fb016b-body'});body.style.display='flex';body.style.flexDirection='column';
    els.diagMsg=el('p',{className:'fb016b-msg',hidden:''});
    els.diagPre=el('pre',null,'\u2026');
    body.appendChild(els.diagMsg);body.appendChild(els.diagPre);
    card.appendChild(body);els.diagPanel.appendChild(card);doc.body.appendChild(els.diagPanel);
  }catch(e){R.recordError('fb016b-diag-ui',e);}
}
function diagShow(){
  if(!FB.dev)return false;
  ensureDiag();if(!els.diagPanel)return false;
  diagOpen=true;els.diagPanel.hidden=false;diagRefresh();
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
  try{var ta=el('textarea',{style:'position:fixed;left:-999px;top:0'});ta.value=txt;doc.body.appendChild(ta);ta.select();var ok=doc.execCommand&&doc.execCommand('copy');doc.body.removeChild(ta);if(els.diagMsg){els.diagMsg.hidden=false;els.diagMsg.textContent=ok?'Diagnostics copied.':'Copy unavailable; select the text manually.';}}catch(e){}
}
function diagReport(){
  if(!FB.dev)return false;
  Promise.resolve().then(function(){return FB.diagnostics.report();}).then(function(txt){
    if(els.diagPre)els.diagPre.textContent=txt;
    if(els.diagMsg)els.diagMsg.hidden=true;
    return copyText(txt);
  }).then(function(ok){
    if(els.diagMsg){els.diagMsg.hidden=false;els.diagMsg.textContent=ok?'Diagnostic report copied (text shown above).':'Copy was blocked; the report is shown above — select it and copy.';}
  },function(e){if(els.diagMsg){els.diagMsg.hidden=false;els.diagMsg.textContent='Report failed: '+String(e&&e.message||e);}});
  return true;
}
function copyText(txt){
  try{
    if(navigator.clipboard&&navigator.clipboard.writeText){return navigator.clipboard.writeText(txt).then(function(){return true;},function(){diagCopyFallback(txt);return false;});}
    diagCopyFallback(txt);return Promise.resolve(false);
  }catch(e){return Promise.resolve(false);}
}

// ---- controller events -----------------------------------------------------
// Events only schedule a render or a debounced status pull. No event handler
// starts a readiness check, a download or any other controller job.
function onControllerEvent(ev){
  if(!ev)return;
  if(ev.type==='progress'){progressLive=ev;if(latest){latest.busy=true;latest.job={kind:ev.kind,releaseId:ev.releaseId};}if(open)scheduleRender();return;}
  if(ev.type==='offline'||ev.type==='update'){
    var st=String(ev.status||'');
    if(st==='downloading'){if(latest){latest.busy=true;if(ev.kind&&!latest.job)latest.job={kind:ev.kind,releaseId:ev.releaseId};}if(open)scheduleRender();return;}
    if(st==='verifying'){verifyPhase=ev.type==='offline'?'VERIFYING OFFLINE CONTENT\u2026':'VERIFYING UPDATE FILES\u2026';if(open)scheduleRender();return;}
    verifyPhase='';progressLive=null;
    if(open)schedulePull();
    return;
  }
  if(ev.type==='readiness'){if(open)scheduleRender();return;}
  if(ev.type==='sw'||ev.type==='online'||ev.type==='install'||ev.type==='displaymode'){if(open)schedulePull();return;}
  if(open)scheduleRender();
}
function init(){
  try{FB.on(onControllerEvent);}catch(e){}
}
init();
window.FreebuffFB016CUI={version:VERSION,open:openPanel,close:closePanel,show:showView,back:goBack,refresh:refreshAll,
  isOpen:isOpen,view:function(){return view;},get message(){return msg;},get lastImport(){return lastImport;},
  closeNow:function(){if(closeTimer){clearTimeout(closeTimer);closeTimer=0;}return closePanel('now');},
  _render:render,_els:function(){return els;},_diag:{show:diagShow,hide:diagHide,report:diagReport}};
})(typeof window!=='undefined'?window:globalThis);
