/* FB-014 sublevel completion report renderer v1 (D.U.M.B.).
 *
 * Classified 1997 Department of Defense field operations report. The renderer
 * is display-only: it never computes statistics and never writes saves. The
 * caller passes a report object built from recorded gameplay events:
 *
 *   {reportId, synthetic:false, sublevel:'B1', sublevelTitle, status:'COMPLETE',
 *    stats:{elapsedMs, hostilesDefeated, survivorsAssisted, terminalsAccessed},
 *    commendations:[{id,title}], next:{id,title}|null, recovered:false}
 *
 * Behaviour:
 *   - brief restrained fade-in (~0.55 s); the CONTINUE button is interactive
 *     from the first frame and never auto-dismisses
 *   - one CONTINUE activation only; the caller's onContinue decides what
 *     happens (transition launch / preview close / recovery)
 *   - synthetic previews (report.synthetic === true or opts.synthetic) show a
 *     permanent "SYNTHETIC PREVIEW - NOT GAMEPLAY DATA" banner
 *   - no animation loop, no timers while hidden; pointer events stay on the
 *     overlay (no touch-through), the document area alone can scroll if a
 *     very small viewport needs it (CONTINUE stays pinned and visible)
 *
 * No letter grades, rankings, scores or completion percentages are shown.
 */
(function(){
'use strict';
if(window.FreebuffReportRenderer&&window.FreebuffReportRenderer.version>=1)return;
var VERSION=1;
var META={department:'DEPARTMENT OF DEFENSE',division:'RESEARCH ACTIVITIES DIVISION',classification:'CLASSIFIED // RESTRICTED ACCESS',
  title:'FIELD OPERATIONS REPORT',agent:'FRANK IRONS',date:'OCTOBER 17, 1997',status:'COMPLETE'};
var FONT='ui-monospace,"SFMono-Regular",Menlo,Consolas,"Liberation Mono",monospace';

function esc(v){return String(v===null||v===undefined?'':v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function pad2(n){return n<10?'0'+n:String(n);}
function fmtElapsed(ms){
  ms=Number(ms);if(!isFinite(ms)||ms<0)ms=0;
  var total=Math.floor(ms/1000),h=Math.floor(total/3600),m=Math.floor(total/60)%60,s=total%60;
  return h>0?h+':'+pad2(m)+':'+pad2(s):pad2(m)+':'+pad2(s);
}
function fmtCount(v){
  v=Number(v);if(!isFinite(v)||v<0)v=0;
  return String(Math.floor(v));
}

function cssText(){
  var fs='var(--fb014-fs)';
  return [
  '#fb014Report{--fb014-fs:clamp(9px,2.72vh,11.5px);position:fixed;inset:0;z-index:44;display:flex;align-items:stretch;justify-content:center;background:#040604;color:#c9d1bf;font-family:'+FONT+';font-size:'+fs+';line-height:1.24;letter-spacing:.04em;opacity:0;transition:opacity .55s ease-out;overflow:hidden;touch-action:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);box-sizing:border-box;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}',
  '#fb014Report *{box-sizing:border-box}',
  '#fb014Report[hidden]{display:none!important}',
  '#fb014Report.fb014-visible{opacity:1}',
  '#fb014Report.fb014-leaving{opacity:0;transition:opacity .24s linear;pointer-events:none}',
  '#fb014Report::before{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(150,180,140,.05) 0px,rgba(150,180,140,.05) 1px,transparent 1px,transparent 3px)}',
  '#fb014Report::after{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(0,0,0,.22) 0px,rgba(0,0,0,.22) 1px,transparent 1px,transparent 3px)}',
  '#fb014Report .fb014-sheet{position:relative;z-index:1;display:flex;flex-direction:column;width:100%;max-width:720px;height:100%;padding:calc('+fs+' * .55) calc('+fs+' * 1.05)}',
  '#fb014Report .fb014-doc{flex:1;min-height:0;display:flex;flex-direction:column;border:1px solid rgba(143,169,141,.42);background:#070a07;padding:calc('+fs+' * .6) calc('+fs+' * 1.25) calc('+fs+' * .5);overflow:hidden}',
  '#fb014Report .fb014-scroll{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding-right:2px}',
  '#fb014Report .fb014-banner{display:block;margin:0 0 calc('+fs+' * .4);padding:calc('+fs+' * .22) calc('+fs+' * .4);border:1px solid #d2a35c;background:#1b1608;color:#f0d79f;text-align:center;font-weight:bold;letter-spacing:.14em;font-size:.92em}',
  '#fb014Report .fb014-recovered{margin:0 0 calc('+fs+' * .4);padding:calc('+fs+' * .2) calc('+fs+' * .4);border:1px dashed rgba(143,169,141,.55);color:#b9d3a8;letter-spacing:.06em;font-size:.9em}',
  '#fb014Report .fb014-dod{font-weight:bold;letter-spacing:.18em;color:#dde2d3;font-size:1em}',
  '#fb014Report .fb014-div{letter-spacing:.2em;color:#93ab8b;font-size:.9em;margin-top:.1em}',
  '#fb014Report .fb014-class{font-weight:bold;letter-spacing:.14em;color:#d2a35c;font-size:.9em;margin-top:.22em}',
  '#fb014Report .fb014-title{margin:calc('+fs+' * .24) 0 0;font-size:1.3em;line-height:1.15;letter-spacing:.16em;color:#e6e9dc}',
  '#fb014Report .fb014-rule{height:1px;background:rgba(143,169,141,.38);margin:calc('+fs+' * .32) 0}',
  '#fb014Report .fb014-rule-short{height:1px;background:rgba(143,169,141,.24);margin:calc('+fs+' * .18) 0 calc('+fs+' * .28)}',
  '#fb014Report .fb014-idrow{display:flex;justify-content:space-between;gap:.6em;flex-wrap:wrap;color:#b6c1ad;letter-spacing:.08em;font-size:.96em}',
  '#fb014Report .fb014-subj{margin-top:calc('+fs+' * .3)}',
  '#fb014Report .fb014-sublevel{font-weight:bold;font-size:1.22em;letter-spacing:.14em;color:#e6e9dc}',
  '#fb014Report .fb014-room{letter-spacing:.12em;color:#a6b79e;margin-top:.1em}',
  '#fb014Report .fb014-status{font-weight:bold;letter-spacing:.14em;color:#9dbd8f;margin-top:.1em}',
  '#fb014Report .fb014-sec{margin-top:calc('+fs+' * .55)}',
  '#fb014Report .fb014-sec h2{margin:0;font-size:.9em;letter-spacing:.18em;color:#93ab8b}',
  '#fb014Report .fb014-stats{margin:0}',
  '#fb014Report .fb014-stat{display:flex;align-items:baseline;gap:.5em;min-height:1.24em}',
  '#fb014Report .fb014-stat dt{flex:none;color:#b6c1ad;letter-spacing:.1em;font-size:.98em}',
  '#fb014Report .fb014-dots{flex:1;min-width:1em;border-bottom:1px dotted rgba(143,169,141,.34);transform:translateY(-.28em)}',
  '#fb014Report .fb014-stat dd{flex:none;margin:0;font-weight:bold;color:#e6e9dc;text-align:right;min-width:5.2ch;font-variant-numeric:tabular-nums;letter-spacing:.08em}',
  '#fb014Report .fb014-comm{list-style:none;margin:0;padding:0}',
  '#fb014Report .fb014-comm li{display:flex;align-items:baseline;gap:.55em;letter-spacing:.1em;color:#dde2d3;min-height:1.24em}',
  '#fb014Report .fb014-comm .fb014-commark{flex:none;color:#d2a35c;font-size:.8em}',
  '#fb014Report .fb014-comm-none{color:#7f9079;letter-spacing:.14em}',
  '#fb014Report .fb014-foot{flex:none;display:flex;align-items:center;justify-content:space-between;gap:calc('+fs+' * .9);margin-top:calc('+fs+' * .45);padding-top:calc('+fs+' * .42);border-top:1px solid rgba(143,169,141,.38)}',
  '#fb014Report .fb014-next{min-width:0;display:flex;flex-direction:column;gap:.12em}',
  '#fb014Report .fb014-nextlabel{font-size:.82em;letter-spacing:.18em;color:#93ab8b}',
  '#fb014Report .fb014-nextval{font-weight:bold;letter-spacing:.1em;color:#e6e9dc;font-size:1em;overflow-wrap:anywhere}',
  '#fb014Report .fb014-continue{flex:none;min-width:128px;min-height:44px;padding:0 16px;border:1px solid #d2a35c;border-radius:2px;background:#0e140e;color:#f0d79f;font-family:inherit;font-size:.98em;font-weight:bold;line-height:1;letter-spacing:.18em;text-transform:uppercase;touch-action:manipulation;cursor:pointer}',
  '#fb014Report .fb014-continue:active{background:#d2a35c;color:#0b0d09}',
  '#fb014Report .fb014-continue:focus-visible{outline:1px solid #f0d79f;outline-offset:2px}',
  '#fb014Report .fb014-continue[disabled]{opacity:.5;cursor:default}',
  '@media (orientation:landscape) and (max-height:380px){#fb014Report{--fb014-fs:clamp(8.5px,2.6vh,10.5px)}#fb014Report .fb014-sheet{max-width:680px;padding-top:calc(var(--fb014-fs) * .4);padding-bottom:calc(var(--fb014-fs) * .4)}#fb014Report .fb014-doc{padding-top:calc(var(--fb014-fs) * .45);padding-bottom:calc(var(--fb014-fs) * .4)}#fb014Report .fb014-continue{min-height:40px;min-width:120px}}',
  '@media (orientation:portrait){#fb014Report{--fb014-fs:12px}#fb014Report .fb014-sheet{max-width:620px;padding-top:max(10px,env(safe-area-inset-top,0px));padding-bottom:max(12px,env(safe-area-inset-bottom,0px))}}'
  ].join('\n');
}
function addStyle(){
  if(document.getElementById('fb014-report-style'))return;
  var s=document.createElement('style');s.id='fb014-report-style';s.textContent=cssText();
  (document.head||document.documentElement).appendChild(s);
}

function create(opts){
  opts=opts||{};
  addStyle();
  var mount=opts.mount||document.getElementById('fb014Report');
  if(!mount){mount=document.createElement('div');mount.id='fb014Report';mount.hidden=true;document.body.appendChild(mount);}
  var state={visible:false,phase:'hidden',synthetic:false,reportId:null,recovered:false,onContinue:null,busy:false};
  var hideTimer=0,showTimer=0;
  var builtFor=null;

  function html(report){
    var stats=(report&&report.stats)||{};
    var comm=Array.isArray(report&&report.commendations)?report.commendations:[];
    var next=report&&report.next&&report.next.title?report.next:null;
    var nextLabel=next?((typeof next.id==='string'&&next.id?esc(next.id)+' \u2014 ':'')+esc(String(next.title).toUpperCase())):'AWAITING ORDERS';
    var h='';
    h+='<div class="fb014-sheet">';
    h+='<div class="fb014-doc">';
    h+='<div class="fb014-scroll">';
    if(report.synthetic)h+='<div class="fb014-banner" id="fb014SynthBanner" role="note">SYNTHETIC PREVIEW \u2014 NOT GAMEPLAY DATA</div>';
    if(report.recovered)h+='<div class="fb014-recovered" id="fb014RecoveredNote" role="note">RECOVERED REPORT \u2014 THE PREVIOUS TRANSITION WAS INTERRUPTED. SELECT CONTINUE TO RESUME THE DESCENT.</div>';
    h+='<div class="fb014-head">';
    h+='<div class="fb014-dod">'+esc(META.department)+'</div>';
    h+='<div class="fb014-div">'+esc(META.division)+'</div>';
    h+='<div class="fb014-class">'+esc(META.classification)+'</div>';
    h+='<h1 class="fb014-title" id="fb014ReportTitle">'+esc(META.title)+'</h1>';
    h+='</div>';
    h+='<div class="fb014-rule"></div>';
    h+='<div class="fb014-idrow"><span>AGENT: '+esc(META.agent)+'</span><span>DATE: '+esc(META.date)+'</span></div>';
    h+='<div class="fb014-subj">';
    h+='<div class="fb014-sublevel" id="fb014Sublevel">SUBLEVEL '+esc(report.sublevel)+'</div>';
    h+='<div class="fb014-room" id="fb014Room">'+esc(String(report.sublevelTitle||'').toUpperCase())+'</div>';
    h+='<div class="fb014-status" id="fb014Status">STATUS: '+esc(report.status||META.status)+'</div>';
    h+='</div>';
    h+='<section class="fb014-sec" aria-labelledby="fb014SummaryHead"><h2 id="fb014SummaryHead">OPERATIONAL SUMMARY</h2><div class="fb014-rule-short"></div>';
    h+='<dl class="fb014-stats">';
    h+='<div class="fb014-stat" data-stat="elapsed"><dt>ELAPSED TIME</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Elapsed">'+esc(fmtElapsed(stats.elapsedMs))+'</dd></div>';
    h+='<div class="fb014-stat" data-stat="hostiles"><dt>HOSTILE ENTITIES DEFEATED</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Hostiles">'+esc(fmtCount(stats.hostilesDefeated))+'</dd></div>';
    h+='<div class="fb014-stat" data-stat="survivors"><dt>SURVIVORS ASSISTED</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Survivors">'+esc(fmtCount(stats.survivorsAssisted))+'</dd></div>';
    h+='<div class="fb014-stat" data-stat="terminals"><dt>TERMINALS ACCESSED</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Terminals">'+esc(fmtCount(stats.terminalsAccessed))+'</dd></div>';
    h+='</dl></section>';
    h+='<section class="fb014-sec" aria-labelledby="fb014CommHead"><h2 id="fb014CommHead">PERSONNEL COMMENDATIONS</h2><div class="fb014-rule-short"></div>';
    if(comm.length){
      h+='<ul class="fb014-comm" id="fb014Commendations">';
      comm.forEach(function(c){h+='<li data-achievement-id="'+esc(c.id)+'"><span class="fb014-commark" aria-hidden="true">&#9670;</span><span>'+esc(String(c.title||'').toUpperCase())+'</span></li>';});
      h+='</ul>';
    }else{
      h+='<div class="fb014-comm-none" id="fb014Commendations">NO ENTRIES</div>';
    }
    h+='</section>';
    h+='</div>'; // scroll
    h+='<footer class="fb014-foot">';
    h+='<div class="fb014-next"><span class="fb014-nextlabel">NEXT ASSIGNMENT</span><span class="fb014-nextval" id="fb014Next">'+nextLabel+'</span></div>';
    h+='<button type="button" class="fb014-continue" id="fb014Continue">'+esc(String(report.actionLabel||'CONTINUE').toUpperCase())+'</button>';
    h+='</footer>';
    h+='</div></div>';
    return h;
  }

  function onKey(e){
    if(!state.visible)return;
    if(e.key==='Enter'&&document.activeElement&&document.activeElement.id==='fb014Continue'){e.preventDefault();trigger();return;}
    e.stopPropagation();
  }
  function trigger(){
    if(!state.visible||state.busy||state.phase!=='shown')return;
    state.busy=true;
    var btn=mount.querySelector('#fb014Continue');
    if(btn)btn.disabled=true;
    var fn=state.onContinue;
    if(typeof fn==='function'){try{fn();}catch(err){state.busy=false;if(btn)btn.disabled=false;throw err;}}
  }
  function onClick(e){
    if(!state.visible)return;
    e.stopPropagation();
    var btn=e.target&&e.target.closest?e.target.closest('#fb014Continue'):null;
    if(btn){e.preventDefault();trigger();}
  }
  function block(e){if(state.visible)e.stopPropagation();}
  mount.addEventListener('click',onClick);
  ['pointerdown','pointerup','touchstart','touchend','mousedown','mouseup','contextmenu','wheel'].forEach(function(ev){mount.addEventListener(ev,block);});
  mount.addEventListener('keydown',onKey);

    // A fullscreen stage iframe (approved B1 front-end best-effort fullscreen on
  // platforms that support it; iPhone Safari does not) lives in the browser
  // top layer and would cover this overlay. Leave fullscreen before showing so
  // the report is visible and interactive everywhere.
  function exitStageFullscreen(){
    try{
      var fs=document.fullscreenElement||document.webkitFullscreenElement||null;
      if(!fs||mount.contains(fs))return;
      var fn=document.exitFullscreen||document.webkitExitFullscreen;
      if(typeof fn==='function'){
        var p=fn.call(document);
        if(p&&typeof p.catch==='function')p.catch(function(){});
      }
    }catch(e){}
  }
  function show(report,o){
    o=o||{};
    if(!report||typeof report!=='object')throw Error('report required');
    exitStageFullscreen();
    if(hideTimer){clearTimeout(hideTimer);hideTimer=0;} 
    if(showTimer){clearTimeout(showTimer);showTimer=0;}
    var synthetic=report.synthetic===true||o.synthetic===true;
    var rep=Object.assign({},report,{synthetic:synthetic,recovered:!!(report.recovered||o.recovered),actionLabel:report.actionLabel||'CONTINUE'});
    state.synthetic=synthetic;state.reportId=rep.reportId||null;state.recovered=rep.recovered;
    state.onContinue=typeof o.onContinue==='function'?o.onContinue:null;state.busy=false;
    builtFor=JSON.stringify(rep);
    mount.innerHTML=html(rep);
    mount.dataset.synthetic=String(synthetic);
    mount.setAttribute('data-report-id',rep.reportId||'');
    mount.setAttribute('data-phase','shown');
    mount.hidden=false;
    mount.classList.remove('fb014-visible','fb014-leaving');
    // Force style flush so the opacity transition always runs.
    void mount.offsetWidth;
    state.visible=true;state.phase='shown';
    showTimer=setTimeout(function(){showTimer=0;if(state.visible&&state.phase==='shown')mount.classList.add('fb014-visible');},20);
    var btn=mount.querySelector('#fb014Continue');
    if(btn){try{btn.focus({preventScroll:true});}catch(e){}}
    return {ok:true,state:stateStatus()};
  }
  function hide(immediate){
    if(!state.visible&&state.phase!=='leaving'){mount.hidden=true;return false;}
    if(showTimer){clearTimeout(showTimer);showTimer=0;}
    state.visible=false;state.phase='leaving';state.busy=true;
    mount.setAttribute('data-phase','leaving');
    var btn=mount.querySelector('#fb014Continue');if(btn)btn.disabled=true;
    mount.classList.remove('fb014-visible');mount.classList.add('fb014-leaving');
    if(immediate){
      mount.hidden=true;mount.classList.remove('fb014-leaving');mount.setAttribute('data-phase','hidden');
      state.phase='hidden';state.onContinue=null;
      return true;
    }
    hideTimer=setTimeout(function(){
      hideTimer=0;
      mount.hidden=true;mount.classList.remove('fb014-leaving');mount.setAttribute('data-phase','hidden');
      state.phase='hidden';state.onContinue=null;
    },260);
    return true;
  }
  function stateStatus(){
    var btn=mount.querySelector('#fb014Continue');
    return {visible:state.visible,phase:state.phase,synthetic:state.synthetic,reportId:state.reportId,recovered:state.recovered,
      busy:state.busy,continueDisabled:!!(btn&&btn.disabled),mounted:!mount.hidden};
  }
  function unmountNow(){if(hideTimer){clearTimeout(hideTimer);hideTimer=0;}state.visible=false;state.phase='hidden';state.busy=false;state.onContinue=null;mount.hidden=true;mount.innerHTML='';}

  return {version:VERSION,show:show,hide:hide,isVisible:function(){return state.visible;},isSynthetic:function(){return state.synthetic;},
    state:stateStatus,element:function(){return mount;},triggerContinue:trigger,unmountNow:unmountNow,fmtElapsed:fmtElapsed,META:META};
}

window.FreebuffReportRenderer={version:VERSION,create:create,fmtElapsed:fmtElapsed,META:META};
})();
