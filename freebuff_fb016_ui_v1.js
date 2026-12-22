/* FB-016 D.U.M.B. application-management interface v1.
 *
 * Compact dark military-terminal panel opened from the APP button on the
 * campaign title gate. It is the only PWA UI on the title screen: no new
 * gameplay HUD elements, no changes to the approved Agent Interface. All
 * destructive actions use an explicit confirmation dialog. The panel is only
 * reachable at the gate, which is the safe point for offline content
 * management, update activation and backup import.
 *
 * Developer diagnostics (?fb016=diag or ?fb016=selftest) add a separate
 * "FB-016 PWA" chip and diagnostics overlay; without the query parameter no
 * diagnostics DOM or timers are created.
 *
 * API: window.FreebuffFB016UI { version, open, close, refresh, installHint }
 */
(function(root){
'use strict';
var FB=root.FreebuffFB016;
if(!FB)return;
if(root.FreebuffFB016UI&&root.FreebuffFB016UI.version>=1)return;
var VERSION=1;
var R=FB.release,U=FB.update,B=FB.backup;
var doc=document;
var panelOpen=false,latest=null,storageInfo=null,progressLive=null,renderQueued=false;
var msg={text:'',kind:''};
var validationPending=null,confirmAction=null,confirmCancelMsg='';
var els={},diagOpen=false,diagTimer=0,diagHandlersInstalled=false;

function el(tag,attrs,text){
  var e=doc.createElement(tag);
  if(attrs)Object.keys(attrs).forEach(function(k){if(k==='style')e.style.cssText=attrs[k];else if(k==='hidden')e.hidden=(attrs[k]!==false);else if(k==='className')e.className=attrs[k];else e.setAttribute(k,attrs[k]);});
  if(text!==undefined&&text!==null)e.textContent=String(text);
  return e;
}
function setText(id,text){var e=typeof id==='string'?doc.getElementById(id):id;if(e)e.textContent=text==null?'':String(text);}
function setHidden(id,hide){var e=typeof id==='string'?doc.getElementById(id):id;if(e)e.hidden=!!hide;}
function setDisabled(id,dis){var e=typeof id==='string'?doc.getElementById(id):id;if(e)e.disabled=!!dis;}
function fmtBytes(n){return R.formatBytes(n);}
function setMsg(text,kind){msg={text:String(text||''),kind:kind||'info'};renderMsg();}
function renderMsg(){var e=els.msg;if(!e)return;e.textContent=msg.text||'';e.className='fb016-msg'+(msg.kind?' fb016-'+msg.kind:'');e.hidden=!msg.text;}

function css(){
  return '#fb016AppBtn{position:fixed;z-index:44;top:max(5px,env(safe-area-inset-top,0px));right:max(5px,env(safe-area-inset-right,0px));min-height:38px;padding:0 11px;border:1px solid #8f8a5c;border-radius:2px;background:rgba(8,14,10,.88);color:#f0d79f;font:bold 10px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.1em;touch-action:manipulation;cursor:pointer;-webkit-tap-highlight-color:transparent}'+
  '#fb016AppBtn:active{background:#f0d79f;color:#1b1608}'+
  '#fb016AppBtn[hidden],#gate[hidden]~#fb016AppBtn{display:none!important}'+
  '#fb016InstallHint,#fb016Notice{position:fixed;z-index:43;bottom:max(6px,env(safe-area-inset-bottom,0px));max-width:min(360px,calc(100vw - 24px));display:flex;align-items:center;gap:8px;padding:5px 8px;border:1px solid #4f6c57;background:rgba(8,14,10,.9);color:#c9d9c4;font:10px/1.35 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.03em;box-sizing:border-box}'+
  '#fb016InstallHint{left:max(6px,env(safe-area-inset-left,0px))}'+
  '#fb016Notice{right:max(6px,env(safe-area-inset-right,0px));border-color:#c9a25e;color:#f0d79f;cursor:pointer;touch-action:manipulation}'+
  '#fb016InstallHint[hidden],#fb016Notice[hidden],#gate[hidden]~#fb016InstallHint,#gate[hidden]~#fb016Notice{display:none!important}'+
  '#fb016InstallHint button,#fb016Notice button{flex:none;min-height:28px;padding:0 7px;border:1px solid #4f6c57;background:#16241b;color:#d7e8d2;font:bold 9px ui-monospace,monospace;letter-spacing:.06em;touch-action:manipulation;cursor:pointer}'+
  '.fb016-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:stretch;justify-content:center;background:rgba(2,4,5,.9);padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));box-sizing:border-box}'+
  '.fb016-overlay[hidden]{display:none!important}'+
  '.fb016-card{display:flex;flex-direction:column;width:100%;max-width:720px;min-height:0;border:1px solid #647a65;background:#101713;color:#d6e0d3;font-family:ui-monospace,Menlo,Consolas,monospace;box-shadow:0 0 0 1px #060a08,0 0 30px rgba(0,0,0,.6)}'+
  '.fb016-head{flex:none;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:7px 9px;border-bottom:1px solid #3d5545;background:#16241b}'+
  '.fb016-head b{font-size:11px;letter-spacing:.1em;color:#d7e8d2;margin-right:auto}'+
  '.fb016-head .fb016-ver{font-size:9px;color:#f0d79f;letter-spacing:.06em;margin-right:6px}'+
  '.fb016-head button{min-height:34px;padding:0 9px;border:1px solid #647a65;background:#0f1a13;color:#d7e8d2;font:bold 10px/1 ui-monospace,monospace;letter-spacing:.06em;touch-action:manipulation;cursor:pointer}'+
  '.fb016-head button:active{background:#b5c9a0;color:#10200f}'+
  '.fb016-body{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;user-select:text;-webkit-user-select:text;padding:9px 10px 14px}'+
  '.fb016-sec{border:1px solid #2f4436;background:#16221b;padding:8px 9px;margin:0 0 9px}'+
  '.fb016-sec h2{margin:0 0 6px;font-size:10px;letter-spacing:.12em;color:#f0d79f;font-weight:bold}'+
  '.fb016-line{margin:0 0 4px;font-size:11.5px;line-height:1.42;color:#d6e0d3;overflow-wrap:anywhere}'+
  '.fb016-small{font-size:10.5px;line-height:1.42;color:#9fb39f;margin:4px 0 0;overflow-wrap:anywhere}'+
  '.fb016-ok{color:#b5e0b0}.fb016-warn{color:#f0d79f}.fb016-bad{color:#ffb3a3}'+
  '.fb016-msg{margin:0 0 8px;padding:6px 8px;border:1px solid #4f6c57;background:#0d1711;font-size:11px;line-height:1.4;color:#d7e8d2;overflow-wrap:anywhere}'+
  '.fb016-msg.fb016-bad{border-color:#b35a4a;background:#241310;color:#ffc2b3}'+
  '.fb016-msg.fb016-ok{border-color:#5c8b63;background:#0f1e13;color:#c9efc2}'+
  '.fb016-actions{display:flex;gap:6px;flex-wrap:wrap;margin:7px 0 0}'+
  '.fb016-btn{flex:1 1 150px;min-height:42px;padding:6px 10px;border:1px solid #4f6c57;border-radius:2px;background:#203126;color:#e0e6d8;font:bold 11px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.05em;touch-action:manipulation;cursor:pointer;text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box}'+
  '.fb016-btn:active{background:#b5c9a0;color:#162218}'+
  '.fb016-btn.primary{border-color:#d9efd0;background:#b5c9a0;color:#162218}'+
  '.fb016-btn.danger{border-color:#c98a6e;background:#3a1f18;color:#ffd0bd}'+
  '.fb016-btn:disabled,.fb016-btn[disabled]{opacity:.42;cursor:default}'+
  '.fb016-bar{height:8px;border:1px solid #4f6c57;background:#0b120e;margin:5px 0;overflow:hidden}'+
  '.fb016-bar>i{display:block;height:100%;width:0;background:#b5c9a0}'+
  '.fb016-bar.warn>i{background:#f0d79f}'+
  '#fb016Confirm{position:fixed;inset:0;z-index:90;display:grid;place-items:center;background:rgba(2,4,5,.88);padding:max(12px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));box-sizing:border-box}'+
  '#fb016Confirm[hidden]{display:none!important}'+
  '#fb016ConfirmBox{max-width:520px;width:100%;max-height:100%;overflow-y:auto;-webkit-overflow-scrolling:touch;border:1px solid #c9a25e;background:#2e2a1b;color:#f4e2b8;padding:12px;font-family:ui-monospace,Menlo,Consolas,monospace}'+
  '#fb016ConfirmBox h3{margin:0 0 7px;font-size:12px;letter-spacing:.08em;color:#f0d79f}'+
  '#fb016ConfirmText{margin:0 0 9px;font-size:11.5px;line-height:1.48;white-space:pre-wrap;overflow-wrap:anywhere}'+
  '#fb016ConfirmBox .fb016-btn{flex:1 1 180px}'+
  '#fb016ConfirmYes{border-color:#f0d79f;background:#c9a25e;color:#241c08}'+
  '#fb016DiagChip{position:fixed;z-index:70;right:max(4px,env(safe-area-inset-right,0px));top:calc(env(safe-area-inset-top,0px) + 30px);min-height:24px;padding:0 7px;border:1px dashed #c9a25e;border-radius:2px;background:rgba(10,10,6,.9);color:#f0d79f;font:bold 8px/24px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.1em;touch-action:manipulation;cursor:pointer}'+
  '#fb016DiagPanel{position:fixed;inset:0;z-index:86;display:flex;align-items:stretch;justify-content:center;background:rgba(2,4,5,.94);padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));box-sizing:border-box}'+
  '#fb016DiagPanel[hidden]{display:none!important}'+
  '#fb016DiagPanel pre{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;margin:0;padding:8px;border:1px solid #2f4436;background:#070c09;color:#cfe0d6;font:10px/1.42 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text}'+
  '@media (orientation:landscape) and (max-height:460px){.fb016-head{padding:4px 7px}.fb016-body{padding:6px 7px 10px}.fb016-sec{padding:6px 7px;margin-bottom:6px}.fb016-btn{min-height:38px;flex-basis:130px}.fb016-head button{min-height:36px}}';
}

function ensureShellUi(){
  if(els.appBtn)return;
  try{
    var st=el('style',{id:'fb016Style'});st.textContent=css();doc.head.appendChild(st);
    // APP button (visible only while the gate/title screen is shown)
    els.appBtn=el('button',{id:'fb016AppBtn',type:'button','aria-label':'Open Application Management','aria-haspopup':'dialog'},'APP');
    els.appBtn.addEventListener('click',function(){if(panelOpen)closePanel();else openPanel();});
    doc.body.appendChild(els.appBtn);
    // install hint (iOS Safari, dismissible, gate only)
    els.installHint=el('div',{id:'fb016InstallHint',hidden:'','aria-live':'polite'});
    els.installHint.append(el('span',null,'INSTALL ON IPHONE: SHARE → ADD TO HOME SCREEN → ADD'));
    var hb=el('button',{type:'button','aria-label':'Hide installation hint'},'HIDE');
    hb.addEventListener('click',function(){FB.dismissInstallHint();});
    els.installHint.appendChild(hb);
    doc.body.appendChild(els.installHint);
    // update notice (gate only, unobtrusive)
    els.notice=el('button',{id:'fb016Notice',type:'button',hidden:''});
    els.notice.addEventListener('click',openPanel);
    doc.body.appendChild(els.notice);
    ensurePanel();
    ensureDiag();
  }catch(e){R.recordError('ui-shell',e);}
}

function ensurePanel(){
  if(els.panel)return;
  function sec(title,idPrefix){
    var s=el('section',{className:'fb016-sec'});
    s.appendChild(el('h2',null,title));
    els[idPrefix+'Sec']=s;
    return s;
  }
  els.panel=el('div',{id:'fb016Panel',className:'fb016-overlay',hidden:'',role:'dialog','aria-modal':'true','aria-label':'Application Management'});
  var card=el('div',{className:'fb016-card'});
  var head=el('div',{className:'fb016-head'});
  head.appendChild(el('b',null,'D.U.M.B. // APPLICATION MANAGEMENT'));
  els.ver=el('span',{className:'fb016-ver'},'FB-016 V1.0.0');
  head.appendChild(els.ver);
  els.closeBtn=el('button',{type:'button',id:'fb016PanelClose','aria-label':'Close Application Management'},'CLOSE');
  els.closeBtn.addEventListener('click',closePanel);
  head.appendChild(els.closeBtn);
  card.appendChild(head);
  var body=el('div',{className:'fb016-body'});
  els.msg=el('p',{id:'fb016Msg',className:'fb016-msg',hidden:'','aria-live':'polite'});
  body.appendChild(els.msg);
  els.releaseLine=el('p',{className:'fb016-line fb016-warn'});
  body.appendChild(els.releaseLine);

  // ---- installation ----
  var s1=sec('1 · INSTALLATION','inst');
  els.instStatus=el('p',{className:'fb016-line'});s1.appendChild(els.instStatus);
  els.instSteps=el('p',{className:'fb016-small'});s1.appendChild(els.instSteps);
  var a1=el('div',{className:'fb016-actions'});
  els.installBtn=el('button',{id:'fb016BtnInstall',type:'button',className:'fb016-btn primary'},'INSTALL APP');els.installBtn.addEventListener('click',doInstall);a1.appendChild(els.installBtn);
  els.openApp=el('a',{id:'fb016OpenApp',className:'fb016-btn primary'},'OPEN INSTALLABLE APP');a1.appendChild(els.openApp);
  els.hideHintBtn=el('button',{id:'fb016BtnHideHint',type:'button',className:'fb016-btn'},'HIDE INSTALL HINT');els.hideHintBtn.addEventListener('click',function(){FB.dismissInstallHint();});a1.appendChild(els.hideHintBtn);
  s1.appendChild(a1);body.appendChild(s1);

  // ---- offline content ----
  var s2=sec('2 · OFFLINE CONTENT','off');
  els.shellLine=el('p',{className:'fb016-line'});s2.appendChild(els.shellLine);
  els.campLine=el('p',{className:'fb016-line'});s2.appendChild(els.campLine);
  els.offBarWrap=el('div',{className:'fb016-bar'});els.offBar=el('i');els.offBarWrap.appendChild(els.offBar);s2.appendChild(els.offBarWrap);
  els.offProg=el('p',{className:'fb016-small'});s2.appendChild(els.offProg);
  var a2=el('div',{className:'fb016-actions'});
  els.dlBtn=el('button',{id:'fb016BtnDownload',type:'button',className:'fb016-btn primary'},'DOWNLOAD OFFLINE CONTENT');els.dlBtn.addEventListener('click',doDownloadOffline);a2.appendChild(els.dlBtn);
  els.cancelBtn=el('button',{id:'fb016BtnCancel',type:'button',className:'fb016-btn'},'CANCEL DOWNLOAD');els.cancelBtn.addEventListener('click',function(){FB.cancelDownload();setMsg('Cancelling download; verified assets are kept for repair.','warn');});a2.appendChild(els.cancelBtn);
  els.verifyBtn=el('button',{id:'fb016BtnVerify',type:'button',className:'fb016-btn'},'VERIFY OFFLINE CONTENT');els.verifyBtn.addEventListener('click',doVerify);a2.appendChild(els.verifyBtn);
  els.removeBtn=el('button',{id:'fb016BtnRemove',type:'button',className:'fb016-btn danger'},'REMOVE OFFLINE CONTENT');els.removeBtn.addEventListener('click',confirmRemoveOffline);a2.appendChild(els.removeBtn);
  s2.appendChild(a2);
  els.storageLine=el('p',{className:'fb016-small'});s2.appendChild(els.storageLine);
  els.offNote=el('p',{className:'fb016-small'},'Offline readiness is reported only after every required release asset is present and verified against the release inventory. Interrupted downloads resume from verified assets.');s2.appendChild(els.offNote);
  body.appendChild(s2);

  // ---- updates ----
  var s3=sec('3 · UPDATES','upd');
  els.updLine=el('p',{className:'fb016-line'});s3.appendChild(els.updLine);
  els.updStatus=el('p',{className:'fb016-line'});s3.appendChild(els.updStatus);
  els.updBarWrap=el('div',{className:'fb016-bar'});els.updBar=el('i');els.updBarWrap.appendChild(els.updBar);s3.appendChild(els.updBarWrap);
  els.updProg=el('p',{className:'fb016-small'});s3.appendChild(els.updProg);
  var a3=el('div',{className:'fb016-actions'});
  els.checkBtn=el('button',{id:'fb016BtnCheck',type:'button',className:'fb016-btn'},'CHECK FOR UPDATES');els.checkBtn.addEventListener('click',doCheckUpdate);a3.appendChild(els.checkBtn);
  els.stageBtn=el('button',{id:'fb016BtnStage',type:'button',className:'fb016-btn primary'},'DOWNLOAD UPDATE');els.stageBtn.addEventListener('click',doStageUpdate);a3.appendChild(els.stageBtn);
  els.actBtn=el('button',{id:'fb016BtnActivate',type:'button',className:'fb016-btn primary'},'INSTALL UPDATE — RESTART');els.actBtn.addEventListener('click',confirmActivate);a3.appendChild(els.actBtn);
  els.workerBtn=el('button',{id:'fb016BtnWorker',type:'button',className:'fb016-btn',hidden:''},'RESTART TO APPLY WORKER UPDATE');els.workerBtn.addEventListener('click',doWorkerUpdate);a3.appendChild(els.workerBtn);
  s3.appendChild(a3);
  els.updNote=el('p',{className:'fb016-small'},'Updates are downloaded into a separate cache and verified before they become available. The active release is never replaced during gameplay; installation only happens here at the title screen after confirmation. Saved checkpoints, settings and achievements are preserved. Any progress since the last checkpoint that was not saved is lost.');s3.appendChild(els.updNote);
  body.appendChild(s3);

  // ---- backup & migration ----
  var s4=sec('4 · BACKUP & MIGRATION','bak');
  var a4=el('div',{className:'fb016-actions'});
  els.exportBtn=el('button',{id:'fb016BtnExport',type:'button',className:'fb016-btn primary'},'EXPORT BACKUP (.json)');els.exportBtn.addEventListener('click',doExport);a4.appendChild(els.exportBtn);
  els.importBtn=el('button',{id:'fb016BtnImport',type:'button',className:'fb016-btn'},'IMPORT BACKUP…');els.importBtn.addEventListener('click',function(){if(els.fileInput)els.fileInput.click();});a4.appendChild(els.importBtn);
  s4.appendChild(a4);
  els.fileInput=el('input',{type:'file',id:'fb016ImportFile',accept:'.json,application/json',hidden:'','aria-label':'Select D.U.M.B. backup file'});
  els.fileInput.addEventListener('change',onImportFile);
  s4.appendChild(els.fileInput);
  els.backupStatus=el('p',{className:'fb016-line'});s4.appendChild(els.backupStatus);
  var inc=el('p',{className:'fb016-small'},'Backup includes: campaign checkpoints and progress, difficulty, health and armor, weapons and ammunition, inventory and progression flags, map discovery, objectives, completion statistics, achievements and settings. It does not include the Dialogue Recording Studio, other site data or diagnostics.');s4.appendChild(inc);
  var mig=el('p',{className:'fb016-small'},'Safari ↔ installed app migration (manual, no account or cloud): 1. Export a backup in the browser version. 2. On iPhone Safari open the install URL and add D.U.M.B. to the Home Screen. 3. Open the installed app. 4. Import the backup here and confirm. 5. Verify CONTINUE GAME, achievements and settings. To migrate back, export in the installed app and import in Safari using the same file.');s4.appendChild(mig);
  var warn=el('p',{className:'fb016-small fb016-warn'},'Removing the installed app or clearing website data can remove local progress. Keep portable backups.');s4.appendChild(warn);
  body.appendChild(s4);

  // ---- diagnostics (dev only) ----
  var s5=sec('5 · DIAGNOSTICS (DEVELOPER)','diag');
  var a5=el('div',{className:'fb016-actions'});
  els.diagBtn=el('button',{id:'fb016BtnDiag',type:'button',className:'fb016-btn'},'OPEN DIAGNOSTICS');els.diagBtn.addEventListener('click',function(){closePanel();diagShow();});a5.appendChild(els.diagBtn);
  s5.appendChild(a5);
  s5.appendChild(el('p',{className:'fb016-small'},'Developer diagnostics are disabled by default. They are enabled only with ?fb016=diag (or ?fb016=selftest) in the URL.'));
  body.appendChild(s5);
  els.diagSec=s5;
  card.appendChild(body);
  els.panel.appendChild(card);
  doc.body.appendChild(els.panel);

  // ---- confirm dialog ----
  els.confirm=el('div',{id:'fb016Confirm',hidden:'',role:'alertdialog','aria-modal':'true'});
  var cb=el('div',{id:'fb016ConfirmBox'});
  cb.appendChild(el('h3',{id:'fb016ConfirmTitle'},'CONFIRM'));
  els.confirmText=el('p',{id:'fb016ConfirmText'});cb.appendChild(els.confirmText);
  var ca=el('div',{className:'fb016-actions'});
  els.confirmYes=el('button',{type:'button',id:'fb016ConfirmYes',className:'fb016-btn'},'CONFIRM');els.confirmYes.addEventListener('click',function(){hideConfirm(true);});
  els.confirmNo=el('button',{type:'button',id:'fb016ConfirmNo',className:'fb016-btn'},'CANCEL');els.confirmNo.addEventListener('click',function(){hideConfirm(false);});
  ca.appendChild(els.confirmYes);ca.appendChild(els.confirmNo);cb.appendChild(ca);
  els.confirm.appendChild(cb);doc.body.appendChild(els.confirm);
}

function openConfirm(title,text,yesLabel,fn,cancelMsg){
  if(!els.confirm)return;
  setText('fb016ConfirmTitle',title);els.confirmText.textContent=text;
  els.confirmYes.textContent=yesLabel||'CONFIRM';
  confirmAction=fn||null;confirmCancelMsg=cancelMsg||'';
  els.confirm.hidden=false;
}
function hideConfirm(accepted){
  if(!els.confirm)return;
  els.confirm.hidden=true;
  var fn=confirmAction;confirmAction=null;
  if(accepted&&typeof fn==='function')setTimeout(fn,0);
  else if(!accepted&&confirmCancelMsg){setMsg(confirmCancelMsg,'warn');renderPanel();}
  confirmCancelMsg='';
}

// ---- panel open/render -----------------------------------------------------
function openPanel(){
  ensureShellUi();if(!els.panel)return false;
  panelOpen=true;els.panel.hidden=false;els.appBtn.setAttribute('aria-expanded','true');
  refreshAll();
  return true;
}
function closePanel(){panelOpen=false;if(els.panel)els.panel.hidden=true;if(els.appBtn)els.appBtn.setAttribute('aria-expanded','false');}

function scheduleRender(){
  if(renderQueued)return;renderQueued=true;
  setTimeout(function(){renderQueued=false;if(panelOpen)renderPanel();updateHint();updateNotice();},40);
}
function refreshAll(){
  return (async function(){
    try{
      if(FB.isPwaScope()&&!FB.busy())await FB.refreshReadiness({deep:false});
      latest=await FB.getStatus();
      storageInfo=await U.storageStatus();
    }catch(e){R.recordError('ui-refresh',e);}
    renderPanel();updateHint();updateNotice();
    return latest;
  })();
}

function readStatus(){
  var rd=latest&&latest.readiness;
  return {rd:rd,read:rd&&rd.readiness?rd.readiness:null,st:rd&&rd.status?rd.status:null};
}
function renderPanel(){
  if(!els.panel)return;
  var L=latest;
  if(!L){renderMsg();return;}
  var scope=L.isPwaScope;
  var installed=!!L.standalone;
  els.ver.textContent='RELEASE '+(L.activeRelease||'—')+' · '+(installed?'INSTALLED APP':(scope?'PWA WINDOW':'BROWSER PLAYTEST'));
  els.releaseLine.textContent='Active release: '+(L.activeRelease||'not selected')+'  ·  Display mode: '+(installed?'standalone':(scope?'in-scope window':'browser'))+'  ·  Service worker: '+(L.sw.controller?'controlling':(scope?'registered':'out of scope'))+'  ·  Manifest current: '+(L.manifestCurrent||'unavailable while offline');
  renderMsg();

  // Installation
  var installStatus,installSteps='';
  if(installed){installStatus='Installed app mode active (standalone display). Installation guidance is hidden.';}
  else if(L.ios&&L.safari){installStatus='iPhone / iPad Safari — install instructions available.';installSteps='Tap Share (□↑) → Add to Home Screen → Add → Open D.U.M.B. from the Home Screen. In the installed app, export a backup from Safari first if you want to move existing progress.';}
  else if(L.install.promptAvailable){installStatus='This browser can install D.U.M.B. as a standalone app.';installSteps='Tap INSTALL APP to open the browser installation prompt. Installation is confirmed only when the browser reports the app was installed.';}
  else if(L.ios){installStatus='On iPhone / iPad use Safari to add D.U.M.B. to the Home Screen.';installSteps='Open this URL in Safari, tap Share → Add to Home Screen → Add.';}
  else{installStatus='Native install prompt not offered by this browser right now.';installSteps='Use the browser menu (Install app / Add to Home screen) or open the install URL in Safari on iPhone.';}
  if(!scope){installStatus+=' (Browser playtest page — offline content and updates live in the installed app.)';installSteps='Open the installable app: '+R.bootUrl();}
  setText(els.instStatus,installStatus);setText(els.instSteps,installSteps);
  els.installBtn.hidden=installed||!L.install.promptAvailable;
  els.openApp.href=R.bootUrl()||'#';els.openApp.hidden=installed||scope;
  els.hideHintBtn.hidden=installed||!(L.ios&&L.safari)||L.install.hintDismissed;

  // Offline content
  var s=readStatus();var read=s.read,st=s.st;
  if(!scope){
    setText(els.shellLine,'Application shell: managed by the installed app at '+R.bootUrl());
    setText(els.campLine,'Campaign offline content: open the installable app to download or repair it.');
    els.dlBtn.disabled=true;els.cancelBtn.hidden=true;els.verifyBtn.disabled=true;els.removeBtn.disabled=true;
    els.offBarWrap.hidden=true;els.offProg.hidden=true;
  }else if(!read||!st){
    setText(els.shellLine,'Application shell: checking…');setText(els.campLine,'Campaign content: checking…');
    els.dlBtn.disabled=true;els.cancelBtn.hidden=true;els.verifyBtn.disabled=true;els.removeBtn.disabled=!!L.busy;
    els.offBarWrap.hidden=true;els.offProg.hidden=true;
  }else{
    var shellOK=read.shellReady,campOK=read.campaignReady,busy=!!L.busy;
    setText(els.shellLine,'Application shell: '+(shellOK?'READY ('+st.shell.totalAssets+' assets · '+fmtBytes(st.shell.totalBytes)+' verified)':'INCOMPLETE ('+st.shell.missing+' shell assets missing — online start page can repair)'));
    els.shellLine.className='fb016-line '+(shellOK?'fb016-ok':'fb016-bad');
    var completeText=campOK?'READY ('+st.campaign.totalAssets+' assets · '+fmtBytes(st.campaign.totalBytes)+' verified)':(st.campaign.assets>0?'INCOMPLETE — '+st.campaign.missing+' of '+st.campaign.totalAssets+' assets missing or invalid ('+fmtBytes(st.campaign.bytes)+' / '+fmtBytes(st.campaign.totalBytes)+')':'NOT DOWNLOADED — 0 / '+st.campaign.totalAssets+' assets ('+fmtBytes(st.campaign.totalBytes)+')');
    setText(els.campLine,'Campaign content: '+completeText);
    els.campLine.className='fb016-line '+(campOK?'fb016-ok':(st.campaign.assets>0?'fb016-warn':'fb016-warn'));
    if(L.busy&&L.job&&L.job.kind==='offline'&&progressLive&&progressLive.kind==='offline'){
      var pg=progressLive;var pct=pg.total.bytes>0?Math.round(pg.done.bytes/pg.total.bytes*100):Math.round(pg.done.assets/Math.max(1,pg.total.assets)*100);
      els.offBarWrap.hidden=false;els.offBar.style.width=Math.max(0,Math.min(100,pct))+'%';els.offBarWrap.className='fb016-bar';
      els.offProg.hidden=false;setText(els.offProg,'DOWNLOADING '+pg.done.assets+' / '+pg.total.assets+' assets · '+fmtBytes(pg.done.bytes)+' / '+fmtBytes(pg.total.bytes)+' ('+pct+'%)'+(pg.current?' · '+pg.current:''));
    }else if(st.completeAssets>0&&!st.offlineReady){
      var pct2=st.totalBytes>0?Math.round(st.completeBytes/st.totalBytes*100):0;
      els.offBarWrap.hidden=false;els.offBar.style.width=pct2+'%';els.offBarWrap.className='fb016-bar warn';
      els.offProg.hidden=false;setText(els.offProg,st.completeAssets+' / '+st.totalAssets+' verified assets · '+fmtBytes(st.completeBytes)+' / '+fmtBytes(st.totalBytes)+' ('+pct2+'%)');
    }else if(st.offlineReady){
      els.offBarWrap.hidden=false;els.offBar.style.width='100%';els.offBarWrap.className='fb016-bar';
      els.offProg.hidden=false;setText(els.offProg,'OFFLINE READY · '+st.totalAssets+' / '+st.totalAssets+' assets verified · '+fmtBytes(st.totalBytes)+(st.deep?' · deep hash check passed':''));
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
  if(stInfo&&stInfo.estimateSupported&&stInfo.usage!==null){setText(els.storageLine,'Storage estimate: '+fmtBytes(stInfo.usage)+' used of '+fmtBytes(stInfo.quota)+' available (browser estimate) · Persistent storage: '+(stInfo.persistedSupported?(stInfo.persisted?'granted':'not granted'):'unavailable'));}
  else{setText(els.storageLine,'Storage estimate: not provided by this browser. Persistent storage: '+(stInfo&&stInfo.persistedSupported?(stInfo.persisted?'granted':'not granted'):'unavailable'));}

  // Updates
  var state=L.state||{},upd=state.update||null,chk=state.lastUpdateCheckResult||null;
  setText(els.updLine,'Current release: '+(L.activeRelease||'—')+'  ·  Staged: '+((L.staged&&L.staged.length)?L.staged.join(', '):'none')+'  ·  Latest checked: '+(chk?(chk.ok?(chk.available?'update '+chk.current+' available':'up to date'):'check failed ('+chk.reason+')'):'not checked yet'));
  var updStatus='',updCls='fb016-line';
  if(!scope){updStatus='Update management is available in the installed app (outside the browser playtest scope).';els.checkBtn.disabled=true;els.stageBtn.hidden=true;els.actBtn.hidden=true;}
  else{
    var status=upd&&upd.id?(upd.status||'available'):(L.manifestCurrent&&L.activeRelease&&L.manifestCurrent!==L.activeRelease?'available':'current');
    if(!upd||!upd.id)updStatus=(L.manifestCurrent&&L.activeRelease&&L.manifestCurrent!==L.activeRelease)?'Update '+L.manifestCurrent+' available. Open DOWNLOAD UPDATE to stage it.':'Release '+L.activeRelease+' is active and up to date. No update is available.';
    else if(status==='available')updStatus='Release '+upd.id+' is available. The active release '+L.activeRelease+' is unchanged.';
    else if(status==='downloading')updStatus='Downloading release '+upd.id+' into a separate cache. Current gameplay release is unchanged.';
    else if(status==='staged')updStatus='Release '+upd.id+' is STAGED and VERIFIED — ready to install at this title screen.';
    else if(status==='activating')updStatus='Activating release '+upd.id+' and restarting…';
    else if(status==='activated')updStatus='Release '+(upd.id||L.activeRelease)+' activated.';
    else if(status==='failed')updStatus='Update '+upd.id+' failed: '+String(upd.reason||upd.error||'unknown')+'. The working release '+L.activeRelease+' is preserved.'+(upd.reason==='quota'?' Free device storage or remove offline content, then retry.':' You can retry the download.');
    else updStatus='Update state: '+status;
    if(status==='failed'||/failed/.test(updStatus))updCls+=' fb016-bad';else if(status==='staged')updCls+=' fb016-ok';else if(status==='available'||status==='downloading')updCls+=' fb016-warn';
    els.checkBtn.disabled=!!L.busy;els.checkBtn.textContent='CHECK FOR UPDATES';
    var canStage=status==='available'||(status==='failed'&&L.manifestCurrent&&L.manifestCurrent!==L.activeRelease);
    els.stageBtn.hidden=!(status==='available'||(status==='failed'&&upd&&upd.id));
    els.stageBtn.disabled=!!L.busy||!(status==='available'||status==='failed');
    els.stageBtn.textContent=(status==='failed'?'RETRY UPDATE DOWNLOAD':'DOWNLOAD UPDATE');
    els.actBtn.hidden=!(status==='staged');
    els.actBtn.disabled=!!L.busy||!FB.isSafeGate();
    if(status==='downloading'&&progressLive&&progressLive.kind==='update'){
      var pu=progressLive;var pctu=pu.total.bytes>0?Math.round(pu.done.bytes/pu.total.bytes*100):Math.round(pu.done.assets/Math.max(1,pu.total.assets)*100);
      els.updBarWrap.hidden=false;els.updBar.style.width=pctu+'%';els.updProg.hidden=false;setText(els.updProg,'DOWNLOADING UPDATE '+pu.done.assets+' / '+pu.total.assets+' assets · '+fmtBytes(pu.done.bytes)+' / '+fmtBytes(pu.total.bytes)+' ('+pctu+'%)'+(pu.current?' · '+pu.current:''));
    }else if(status==='staged'&&upd.totalBytes){els.updBarWrap.hidden=false;els.updBar.style.width='100%';els.updProg.hidden=false;setText(els.updProg,'STAGED AND VERIFIED · '+(upd.totalAssets||0)+' assets · '+fmtBytes(upd.totalBytes));}
    else{els.updBarWrap.hidden=true;els.updProg.hidden=true;}
  }
  if(!scope){els.updBarWrap.hidden=true;els.updProg.hidden=true;}
  setText(els.updStatus,updStatus);els.updStatus.className=updCls;
  els.workerBtn.hidden=!L.sw.waiting;els.workerBtn.disabled=!L.sw.waiting||!FB.isSafeGate();

  // Backup
  var bstate='';
  if(state.lastBackup)bstate+='Last export: '+state.lastBackup.filename+' · '+R.formatTime(state.lastBackup.at)+'. ';
  if(state.lastImport)bstate+='Last import: '+R.formatTime(state.lastImport.at)+' · checkpoint '+(state.lastImport.hasSave?'restored':'none')+' · achievements '+state.lastImport.achievements+'. ';
  if(!bstate)bstate='No backup exported or imported in this install yet.';
  setText(els.backupStatus,bstate);
  els.exportBtn.disabled=false;els.importBtn.disabled=!FB.isSafeGate();
  els.diagSec.hidden=!FB.dev;
}

// ---- background status refresh when panel is closed ------------------------
function updateHint(){
  if(!els.installHint||!latest)return;
  var L=latest;
  var show=!L.standalone&&L.ios&&L.safari&&!(L.install&&L.install.hintDismissed)&&!panelOpen;
  els.installHint.hidden=!show;
}
function updateNotice(){
  if(!els.notice)return;
  var txt='';
  if(latest){
    var st=latest.state||{},upd=st.update||null;
    if(upd&&upd.id&&upd.status==='staged')txt='UPDATE '+upd.id+' READY — OPEN APP';
    else if(upd&&upd.id&&upd.status==='downloading')txt='UPDATE '+upd.id+' DOWNLOADING '+Math.round((upd.doneBytes||0)/Math.max(1,upd.totalBytes||1)*100)+'% — OPEN APP';
    else if(latest.manifestCurrent&&latest.activeRelease&&latest.manifestCurrent!==latest.activeRelease&&upd&&upd.status==='available')txt='UPDATE '+upd.id+' AVAILABLE — OPEN APP';
    else if(latest.sw&&latest.sw.waiting)txt='APP UPDATE READY — OPEN APP';
  }
  els.notice.textContent=txt;els.notice.hidden=!txt||panelOpen;
}

// ---- actions ---------------------------------------------------------------
async function doInstall(){
  var r=await FB.installApp();
  if(r.ok)setMsg('Browser accepted the install request (outcome: '+r.outcome+'). Confirm D.U.M.B. appears on the Home Screen or app list.','ok');
  else if(r.reason==='already-standalone')setMsg('D.U.M.B. is already running as the installed app.','ok');
  else if(r.outcome==='dismissed')setMsg('Install prompt dismissed. You can install later from this panel or the browser menu.','warn');
  else setMsg('The browser did not offer an install prompt right now. Use the browser menu or Safari Share → Add to Home Screen.','warn');
  refreshAll();
}
async function doDownloadOffline(){
  setMsg('Preparing offline content: downloading and verifying release assets…','info');
  renderPanel();
  var res=await FB.startOfflineDownload();
  progressLive=null;
  await refreshAll();
  if(res.ok)setMsg('Offline content is ready: every required asset was downloaded and verified.','ok');
  else if(res.reason==='cancelled')setMsg('Download interrupted. Verified assets were kept — use REPAIR MISSING ASSETS to continue.','warn');
  else if(res.reason==='quota')setMsg('Download failed: not enough storage. Remove offline content or free device storage, then retry. Current progress and saves are untouched.','bad');
  else setMsg('Download failed ('+String(res.reason||'error')+'). Offline readiness is NOT advertised. Verified assets were kept — retry to resume.','bad');
  renderPanel();
}
async function doVerify(){
  setMsg('Verifying every required asset against the release inventory (deep SHA-256 check)…','info');renderPanel();
  var res=await FB.refreshReadiness({deep:true});
  latest=await FB.getStatus();renderPanel();
  if(res.ok&&res.readiness.readiness.offlineReady)setMsg('Verification passed: offline content is complete and matches the release inventory.','ok');
  else setMsg('Verification found '+(res.ok&&res.readiness.readiness.missingCount||0)+' missing or invalid asset(s). Offline readiness is NOT advertised; repair is available.','bad');
  renderPanel();
}
function confirmRemoveOffline(){
  openConfirm('REMOVE OFFLINE CONTENT','This removes downloaded campaign content, staged updates and the rollback copy from this device. The application shell stays installed for starting the app.\n\nCampaign checkpoints, achievements, statistics and settings are NOT changed. You will need to download campaign content again for offline play.',
    'REMOVE OFFLINE CONTENT',async function(){
      setMsg('Removing downloaded offline content…','info');renderPanel();
      var res=await FB.removeOfflineContent();
      await refreshAll();
      if(res.ok)setMsg('Offline content removed ('+res.removed.assets+' campaign assets, '+res.removed.caches.length+' extra cache(s)). Campaign saves, settings and achievements are preserved.','ok');
      else setMsg('Offline content could not be removed: '+String(res.reason||'error'),'bad');
      renderPanel();
    },'Offline content removal cancelled — nothing was changed.');
}
async function doCheckUpdate(){
  setMsg('Checking for a newer release…','info');renderPanel();
  var res=await FB.checkForUpdate();
  latest=await FB.getStatus();renderPanel();
  if(!res.ok)setMsg(res.reason==='offline'?'Update check failed: the device is offline or the release manifest is unavailable. The active release is unchanged.':'Update check failed: '+String(res.reason||'error'),'bad');
  else if(res.available)setMsg('Update '+res.current+' is available'+(res.staged?' and already staged and verified — ready to install.':'. Use DOWNLOAD UPDATE to stage it separately from the active release.'),'warn');
  else setMsg('Release '+res.active+' is active and up to date.','ok');
  renderPanel();
}
async function doStageUpdate(){
  setMsg('Downloading and verifying the update into a separate cache. The active release is untouched…','info');renderPanel();
  var res=await FB.stageUpdate();
  progressLive=null;latest=await FB.getStatus();await refreshAll();
  if(res.ok)setMsg('Update '+res.releaseId+' is staged and verified. Install it from this title screen when ready.','ok');
  else if(res.reason==='quota')setMsg('Update failed: not enough storage to stage the new release. The working release is preserved. Remove offline content or free device storage, then retry.','bad');
  else setMsg('Update failed ('+String(res.reason||'error')+'). Incomplete content cannot activate; the working release is preserved. Retry when ready.','bad');
  renderPanel();
}
async function confirmActivate(){
  var info=await FB.activationInfo();
  if(!info.stagedId||!info.staged)return setMsg('No verified staged release is ready to install.','warn');
  if(!info.safe){
    var why=!info.checks.safePoint?'The title screen is not the active safe point right now.':!info.checks.stagedCacheComplete?'The staged release did not pass verification.':!info.checks.stagedRelease?'The staged release is not ready.':'A transition or save operation is in progress.';
    return setMsg('Update cannot be installed now: '+why,'warn');
  }
  var cp=info.checkpoint;
  var text='Install release '+info.stagedId+' and restart D.U.M.B.?\n\nThe app returns to its start page and loads '+info.stagedId+' from the verified staged cache. The previous release '+latest.activeRelease+' is kept as a rollback copy.\n\n'+
    (cp?'Saved checkpoint kept: '+cp.sublevel+' · '+String(cp.label||cp.checkpointId)+' · '+String(cp.difficulty||'').toUpperCase()+'.':'No saved campaign checkpoint exists yet.')+'\nSettings and achievements are preserved. Any progress since the last checkpoint that was not saved will be lost.';
  openConfirm('INSTALL UPDATE — RESTART',text,'INSTALL UPDATE — RESTART',async function(){
    setMsg('Activating release '+info.stagedId+' and restarting…','info');renderPanel();
    var res=await FB.activateUpdate({releaseId:info.stagedId});
    if(res.ok){setMsg('Restarting into release '+res.to+'…','ok');renderPanel();}
    else{await refreshAll();setMsg('Update could not be activated: '+String(res.reason||'error')+'. The working release is unchanged.','bad');renderPanel();}
  },'Update installation cancelled — the active release is unchanged.');
}
async function doWorkerUpdate(){
  if(!FB.isSafeGate())return setMsg('Worker update can only be applied at the title screen.','warn');
  var res=FB.applyWorkerUpdate();
  if(res.ok)setMsg('Restarting to apply the service-worker update…','ok');
  else setMsg('Worker update could not start: '+String(res.reason||'error'),'bad');
  renderPanel();
}
function downloadText(filename,text){
  var blob=new Blob([text],{type:'application/json'});
  var url=URL.createObjectURL(blob);
  var a=el('a',{href:url,download:filename,style:'position:fixed;left:-999px;top:0'});
  doc.body.appendChild(a);a.click();
  setTimeout(function(){try{doc.body.removeChild(a);URL.revokeObjectURL(url);}catch(e){}},600);
}
async function doExport(){
  setMsg('Building portable backup from the approved save, settings and progress stores…','info');renderPanel();
  try{
    var res=await FB.exportBackup();
    if(!res.ok){setMsg('Backup export failed: '+String(res.reason||'error'),'bad');renderPanel();return;}
    downloadText(res.filename,res.text);
    latest=await FB.getStatus();
    var s=res.summary;
    setMsg('Backup exported: '+res.filename+' · '+(s.hasSave?('checkpoint '+(s.newest?s.newest.sublevel+' '+s.newest.label:'included')):'no campaign checkpoint')+' · '+s.achievements.unlocked+' achievement(s)'+(res.warnings.length?' · warnings: '+res.warnings.map(function(w){return w.key+' '+w.problem;}).join(', '):'')+'. Save the file with the iOS Files app or another safe location.','ok');
  }catch(e){setMsg('Backup export failed: '+String(e&&e.message||e),'bad');}
  renderPanel();
}
function onImportFile(){
  var input=els.fileInput;if(!input||!input.files||!input.files[0])return;
  var file=input.files[0];
  input.value='';
  if(file.size>B.MAX_BYTES+65536){setMsg('IMPORT REJECTED: file is larger than the '+Math.round(B.MAX_BYTES/1048576)+' MB limit. Existing progress is unchanged.','bad');renderPanel();return;}
  var reader=new FileReader();
  reader.onerror=function(){setMsg('IMPORT REJECTED: the selected file could not be read. Existing progress is unchanged.','bad');renderPanel();};
  reader.onload=function(){handleImportText(String(reader.result||''));};
  reader.readAsText(file);
}
async function handleImportText(text){
  setMsg('Validating backup file…','info');renderPanel();
  var v=await FB.validateBackupText(text);
  if(!v.ok){
    latest=await FB.getStatus();
    setMsg('IMPORT REJECTED: '+(v.message||v.code||'invalid backup')+' Existing progress is unchanged.', 'bad');
    renderPanel();return;
  }
  validationPending=v;
  var s=v.summary;
  var lines=['Backup created: '+(s.createdAt||'unknown')+(s.appRelease?' · app release '+s.appRelease:'')];
  if(s.hasSave&&s.newest)lines.push('Campaign: '+s.checkpoints.length+' checkpoint(s); newest: '+s.newest.sublevel+' · '+String(s.newest.label||s.newest.id)+' · '+String(s.newest.difficulty||'').toUpperCase()+' · health '+String(s.newest.health)+'%');
  else lines.push('Campaign: no saved checkpoint in this backup (a new game will be required).');
  lines.push('Achievements: '+s.achievements.unlocked+' unlocked'+(s.completions.length?' · completions: '+s.completions.join(', '):''));
  if(s.settings)lines.push('Settings: master '+s.settings.audio.master+' · music '+s.settings.audio.music+' · dialogue '+s.settings.audio.dialogue+' · sfx '+s.settings.audio.sfx+' · sensitivity '+s.settings.controls.lookSensitivity+' · classic64 '+(s.settings.display.classic64?'ON':'OFF'));
  lines.push('');
  lines.push('Restoring REPLACES the current campaign progress, settings and achievements on this device. A recovery copy of the current data is stored before restoration; if any write fails the previous data is restored.');
  openConfirm('IMPORT BACKUP — CONFIRM RESTORATION',lines.join('\n'),'REPLACE CURRENT PROGRESS',async function(){
    setMsg('Restoring backup…','info');renderPanel();
    var res=await FB.applyValidatedBackup(validationPending);
    validationPending=null;
    if(res.ok){
      setMsg('Backup restored'+(res.recoverySaved?' (recovery copy saved)':'')+'. Reloading to apply the restored progress…','ok');renderPanel();
      setTimeout(function(){try{location.reload();}catch(e){}},900);
    }else{
      latest=await FB.getStatus();
      setMsg('IMPORT FAILED: '+String(res.detail||res.reason||'error')+(res.rolledBack?' — previous valid data was restored.':' — previous data may be incomplete; recovery copy is stored under '+res.recoveryKey+'.'),'bad');
      renderPanel();
    }
  },'Import cancelled — existing progress is unchanged.');
}

// ---- developer diagnostics overlay (dev modes only) ------------------------
function ensureDiag(){
  if(!FB.dev)return;
  if(els.diagChip)return;
  try{
    els.diagChip=el('button',{id:'fb016DiagChip',type:'button',title:'FB-016 developer PWA diagnostics (dev only)'},'FB-016 PWA');
    els.diagChip.addEventListener('click',function(){if(diagOpen)diagHide();else diagShow();});
    doc.body.appendChild(els.diagChip);
    els.diagPanel=el('div',{id:'fb016DiagPanel',hidden:'',role:'dialog','aria-modal':'true','aria-label':'FB-016 diagnostics'});
    var card=el('div',{className:'fb016-card'});
    var head=el('div',{className:'fb016-head'});
    head.appendChild(el('b',null,'FB-016 PWA DIAGNOSTICS — DEV ONLY ('+FB.mode.toUpperCase()+')'));
    var bR=el('button',{type:'button'},'REFRESH');bR.addEventListener('click',diagRefresh);
    var bC=el('button',{type:'button'},'COPY JSON');bC.addEventListener('click',diagCopy);
    var bX=el('button',{type:'button'},'CLOSE');bX.addEventListener('click',diagHide);
    head.appendChild(bR);head.appendChild(bC);head.appendChild(bX);
    card.appendChild(head);
    var body=el('div',{className:'fb016-body'});body.style.display='flex';body.style.flexDirection='column';
    els.diagMsg=el('p',{className:'fb016-msg',hidden:''});
    els.diagPre=el('pre',null,'…');
    body.appendChild(els.diagMsg);body.appendChild(els.diagPre);
    card.appendChild(body);els.diagPanel.appendChild(card);doc.body.appendChild(els.diagPanel);
    FB.diagnostics.show=diagShow;FB.diagnostics.hide=diagHide;FB.diagnostics.refresh=diagRefresh;FB.diagnostics.copy=diagCopy;
    FB.diagnostics.status=function(){return {version:1,enabled:true,open:diagOpen,chip:!!els.diagChip,panel:!!els.diagPanel,mode:FB.mode};};
    if(!FB.dev){FB.diagnostics.show=FB.diagnostics.hide=FB.diagnostics.refresh=FB.diagnostics.copy=function(){return false;};}
  }catch(e){R.recordError('diag-ui',e);}
}
function diagShow(){
  if(!FB.dev||!els.diagPanel)return false;
  diagOpen=true;els.diagPanel.hidden=false;diagRefresh();
  if(!diagTimer)diagTimer=setInterval(function(){if(diagOpen)diagRefresh();},1500);
  return true;
}
function diagHide(){diagOpen=false;if(els.diagPanel)els.diagPanel.hidden=true;if(diagTimer){clearInterval(diagTimer);diagTimer=0;}return true;}
async function diagRefresh(){
  if(!FB.dev||!els.diagPanel)return false;
  try{
    var snap=await FB.diagnostics.snapshot();
    els.diagPre.textContent=JSON.stringify(snap,null,1);
    els.diagMsg.hidden=true;
  }catch(e){if(els.diagMsg){els.diagMsg.hidden=false;els.diagMsg.textContent='Diagnostics error: '+String(e&&e.message||e);}}
  return true;
}
function diagCopy(){
  try{
    var txt=els.diagPre?els.diagPre.textContent:'';
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(txt).then(function(){if(els.diagMsg){els.diagMsg.hidden=false;els.diagMsg.textContent='Diagnostics JSON copied.';}},function(){diagCopyFallback(txt);});return true;}
    diagCopyFallback(txt);return true;
  }catch(e){return false;}
}
function diagCopyFallback(txt){
  try{var ta=el('textarea',{style:'position:fixed;left:-999px;top:0'});ta.value=txt;doc.body.appendChild(ta);ta.select();var ok=doc.execCommand&&doc.execCommand('copy');doc.body.removeChild(ta);if(els.diagMsg){els.diagMsg.hidden=false;els.diagMsg.textContent=ok?'Diagnostics JSON copied.':'Copy unavailable; select the text manually.';}}catch(e){}
}

// ---- wiring ----------------------------------------------------------------
function onControllerEvent(ev){
  if(!ev)return;
  if(ev.type==='progress'){progressLive=ev;if(latest){latest.busy=true;latest.job={kind:ev.kind,releaseId:ev.releaseId};}updateNotice();scheduleRender();return;}
  if(ev.type==='offline'||ev.type==='update'){if(!ev.res||ev.status!=='downloading'){progressLive=(ev.type==='update'&&ev.status==='downloading')?progressLive:null;}refreshAll();return;}
  if(ev.type==='backup'&&ev.result&&ev.result.filename){/* export handled inline */ }
  if(ev.type==='ready'||ev.type==='readiness'||ev.type==='install'||ev.type==='sw'||ev.type==='online'||ev.type==='displaymode'||ev.type==='viewport'){refreshAll();return;}
  scheduleRender();
}
function init(){
  ensureShellUi();
  if(FB.dev){try{FB.diagnostics.show=diagShow;FB.diagnostics.hide=diagHide;FB.diagnostics.status=function(){return {version:1,enabled:true,open:diagOpen,chip:!!els.diagChip,panel:!!els.diagPanel,mode:FB.mode};};}catch(e){}}
  FB.on(onControllerEvent);
  try{U.on(function(ev){
    if(!ev||ev.type!=='progress'||!ev.done||!ev.total)return;
    progressLive=ev;
    if(latest){latest.busy=true;latest.job={kind:ev.kind,releaseId:ev.releaseId};}
    updateNotice();scheduleRender();
  });}catch(e){}
  refreshAll();
}
window.FreebuffFB016UI={version:VERSION,open:openPanel,close:closePanel,refresh:refreshAll,refreshAll:refreshAll,get open(){return panelOpen;},_render:renderPanel};
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init);else init();
})(typeof window!=='undefined'?window:globalThis);
