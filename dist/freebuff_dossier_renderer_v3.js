/* FB-017 classified dossier report renderer v3 (D.U.M.B.).
 *
 * FB-014B classified dossier presentation with the FB-017 Personnel
 * Commendations integration. Everything outside the Personnel Commendations
 * content is unchanged from renderer v2: same desk, manila envelope, paper
 * dimensions and margins, letterhead, operational summary, dividers, Next
 * Assignment footer, CONTINUE control, filing animation and timings.
 *
 * FB-017 change (one section only):
 *   - A report may carry `report.achievements`: eight entries
 *     {id, code?, title, earned} in print order (left column rows 1-4, then
 *     right column rows 1-4). They are printed in a fixed two-column,
 *     four-row grid inside the existing Personnel Commendations area (below
 *     the heading and its rule, above the footer divider, inside the paper
 *     margins). All eight names are always printed. Earned entries use the
 *     full-strength dossier ink and square bullet; unearned entries use the
 *     same ink faded. Unlock state changes emphasis only: positions, font
 *     size, column widths, row heights and spacing are identical for every
 *     state.
 *   - Before building the paper, show() calls
 *     window.FreebuffFB017Hooks.prepareReport(report) when present, so the
 *     completion evaluation and the permanent unlock state are resolved
 *     synchronously (first frame is always correct; no delayed rendering).
 *   - Reports without `achievements` (for example a non-FB-017 level or a
 *     legacy caller) keep the approved v2 commendation list / NO ENTRIES.
 *
 * FB-014B dossier presentation with the corrected paper pickup and insertion
 * illusion: the report is lifted off the envelope, the flap opens to expose a
 * dark interior/mouth, the report aligns above the mouth with its bottom edge
 * first, and it slides down behind the envelope's front cardboard panel (real
 * occlusion, no animated crop). Flap closure, string fastening, CLASSIFIED
 * stamp, final hold and fade are unchanged. See FB-014B_PAPER_INSERTION.md.
 *
 * Physical presentation for the approved FB-014 sublevel completion report:
 * an overhead view of a dark wooden desk, a worn manila document envelope with
 * a real folding flap, two circular string fasteners, and an off-white typed
 * Special Agent report resting on top. The report stays stationary until the
 * player selects CONTINUE; CONTINUE then plays one continuous ~3.5 s filing
 * sequence (paper pickup, insertion into the envelope, flap closure, string
 * fastening in a figure-eight, distressed red CLASSIFIED stamp, short hold)
 * before calling the caller's onContinue (the approved campaign transition).
 *
 * Display-only module with the same public contract as FB-014's
 * FreebuffReportRenderer v1 so the approved page v7 orchestrator, persistence
 * and recovery code run unchanged:
 *
 *   show(report,{recovered,onContinue})  render the dossier (dynamic data only)
 *   hide(immediate)                      fade out (after onContinue) / hide now
 *   isVisible(), isSynthetic(), state(), element(), triggerContinue(),
 *   unmountNow(), fmtElapsed(), META
 *
 * report: {reportId, synthetic, sublevel, sublevelTitle, status:'COMPLETE',
 *          stats:{elapsedMs, hostilesDefeated, survivorsAssisted, terminalsAccessed},
 *          commendations:[{id,title}], next:{id,title}|null, recovered:false}
 *
 * Behaviour kept from FB-014:
 *   - no statistics are computed here; only the four approved visible counters
 *     and earned commendations are rendered (no grades/scores/percentages)
 *   - synthetic previews keep the permanent "SYNTHETIC PREVIEW" marker
 *   - recovered reports keep the RECOVERED REPORT note (.fb014-recovered)
 *   - CONTINUE accepts one activation per report; during the closing sequence
 *     the button is disabled, gameplay input stays blocked, duplicate sounds
 *     are not started, and onContinue runs exactly once, after the animation.
 *     The animation never writes saves or advances progression itself.
 *   - timers pause while the document is hidden (backgrounded) and resume.
 *   - no animation runs while the dossier is stationary or hidden.
 */
(function(){
'use strict';
if(window.FreebuffReportRenderer&&window.FreebuffReportRenderer.fb014a>=3)return;
var VERSION=3;
var ANIM_MS=3500;
var STAGE_INSERT_MS=800;
var STAGE_C_MS=1500;
var FONT='"Courier New",Courier,ui-monospace,Menlo,Consolas,monospace';
var META={department:'DEPARTMENT OF DEFENSE',division:'RESEARCH ACTIVITIES DIVISION',classification:'CLASSIFIED // RESTRICTED ACCESS',
  title:'SPECIAL AGENT REPORT',subtitle:'(OPERATIONAL)',agent:'FRANK IRONS',date:'OCTOBER 17, 1997',status:'COMPLETE'};
var NOISE='url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27140%27 height=%27140%27%3E%3Cfilter id=%27n%27%3E%3CfeTurbulence type=%27fractalNoise%27 baseFrequency=%270.85%27 numOctaves=%272%27 stitchTiles=%27stitch%27/%3E%3CfeColorMatrix values=%270 0 0 0 0.28 0 0 0 0 0.2 0 0 0 0 0.1 0 0 0 0.6 0%27/%3E%3C/filter%3E%3Crect width=%27140%27 height=%27140%27 filter=%27url(%23n)%27/%3E%3C/svg%3E")';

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
function perfNow(){try{return (window.performance&&performance.now)?performance.now():Date.now();}catch(e){return Date.now();}}

function sealSvg(){
  return '<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20.4" fill="none" stroke="currentColor" stroke-width="1.7"/>'+
    '<circle cx="22" cy="22" r="16.6" fill="none" stroke="currentColor" stroke-width=".8"/>'+
    '<circle cx="22" cy="22" r="12.4" fill="none" stroke="currentColor" stroke-width=".6" stroke-dasharray="1.6 1.4"/>'+
    '<path d="M22 11.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="currentColor"/></svg>';
}
function stampSvg(){
  return '<svg viewBox="0 0 400 120" preserveAspectRatio="xMidYMid meet" aria-hidden="true">'+
    '<defs><filter id="fb014StampRough" x="-8%" y="-15%" width="116%" height="130%">'+
    '<feTurbulence type="fractalNoise" baseFrequency="0.055 0.085" numOctaves="2" seed="7" result="warp"/>'+
    '<feDisplacementMap in="SourceGraphic" in2="warp" scale="4.2" xChannelSelector="R" yChannelSelector="G" result="dis"/>'+
    '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="grain"/>'+
    '<feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 2.3 -0.72" result="mask"/>'+
    '<feComposite in="dis" in2="mask" operator="in"/></filter></defs>'+
    '<g filter="url(#fb014StampRough)" fill="none" stroke="#9b2019" stroke-width="7">'+
    '<rect x="16" y="20" width="368" height="80" rx="6"/><rect x="29" y="32" width="342" height="56" rx="3" stroke-width="2.4"/></g>'+
    '<g filter="url(#fb014StampRough)" fill="#9b2019">'+
    '<text x="200" y="78" text-anchor="middle" font-family="&#39;Courier New&#39;,Courier,monospace" font-weight="900" font-size="50" letter-spacing="4.5">CLASSIFIED</text></g>'+
    '</svg>';
}

function cssText(){
  var fs='var(--fb014-fs)';
  var L=[];
  L.push('#fb014Report{--fb014-fs:clamp(8.8px,2.78dvh,11.8px);--fb014-noise:'+NOISE+';position:fixed;inset:0;z-index:44;overflow:hidden;background:#0a0705;color:#2b251c;font-family:'+FONT+';font-size:'+fs+';line-height:1.16;letter-spacing:.02em;opacity:0;transition:opacity .5s ease-out;touch-action:none;box-sizing:border-box;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}');
  L.push('#fb014Report *{box-sizing:border-box}');
  L.push('#fb014Report[hidden]{display:none!important}');
  L.push('#fb014Report.fb014-visible{opacity:1}');
  L.push('#fb014Report.fb014-leaving{opacity:0;transition:opacity .24s linear;pointer-events:none}');
  // ---- desk ----
  L.push('.fb014-desk{position:fixed;inset:0;overflow:hidden;background-color:#22160e;background-image:radial-gradient(120% 100% at 50% 42%,rgba(128,88,52,.40) 0%,rgba(40,24,14,0) 62%),repeating-linear-gradient(92deg,rgba(0,0,0,.24) 0 2px,rgba(62,38,20,.20) 2px 7px,rgba(0,0,0,.08) 7px 12px,rgba(72,46,24,.15) 12px 19px),linear-gradient(180deg,#33200f 0%,#24160c 55%,#170e08 100%)}');
  L.push('.fb014-desk::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:'+NOISE+';opacity:.4;mix-blend-mode:overlay}');
  L.push('.fb014-desk::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(92% 82% at 50% 48%,rgba(0,0,0,0) 44%,rgba(0,0,0,.64) 100%),linear-gradient(180deg,rgba(0,0,0,.38),rgba(0,0,0,0) 18%,rgba(0,0,0,0) 80%,rgba(0,0,0,.46))}');
  L.push('.fb014-prop{position:absolute;pointer-events:none}');
  L.push('.fb014-prop-mug{left:max(1.5%,calc(env(safe-area-inset-left,0px) + 1%));top:2.5%;width:12vmin;height:13vmin;min-width:52px;min-height:56px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 50%,#0d0906 0 50%,#584838 52% 58%,#8a7863 59% 66%,#4a3c2e 67% 74%,#251c15 75% 100%);box-shadow:0 .8vmin 2vmin rgba(0,0,0,.6),inset 0 0 2.4vmin rgba(0,0,0,.8);filter:blur(.4px);opacity:.82}');
  L.push('.fb014-prop-mug span{font-size:1.45vmin;font-weight:bold;letter-spacing:.14em;color:#b8b3a5;opacity:.6;transform:rotate(-8deg)}');
  L.push('.fb014-prop-photo{right:max(1%,calc(env(safe-area-inset-right,0px) + .5%));bottom:2.5%;width:13vmin;height:10vmin;min-width:56px;min-height:44px;background:linear-gradient(160deg,#cfc7b2,#a3987f);transform:rotate(7deg);box-shadow:0 .6vmin 1.6vmin rgba(0,0,0,.6);filter:blur(.5px);opacity:.68}');
  L.push('.fb014-prop-photo::after{content:"";position:absolute;left:10%;right:10%;top:10%;bottom:24%;background:linear-gradient(140deg,#4a4034,#2a221a 60%,#5a4c38)}');
  // ---- scene + envelope ----
  L.push('.fb014-sheet{position:absolute;top:env(safe-area-inset-top,0px);right:env(safe-area-inset-right,0px);bottom:env(safe-area-inset-bottom,0px);left:env(safe-area-inset-left,0px);overflow:hidden;display:flex;align-items:center;justify-content:center}');
  L.push('.fb014-env{--env-ty:3dvh;--zone-top:6%;--flap-h:25%;--mouth-y:var(--flap-h);--mouth-c:25cqh;--cam-s:.60;--eye-up-c:13.4cqw;--eye-dn-c:23.0cqw;--lift-y:-5cqh;--lift-z:72px;--lift-rz:-1.6deg;--lift-rx:6deg;--align-rx:30deg;--paper-align-ty:calc(var(--mouth-c) - 99.5cqh);--paper-inside-ty:calc(var(--mouth-c) + .5cqh);position:relative;container-type:size;height:min(80dvh,50vw);aspect-ratio:1.58;transform:translateY(var(--env-ty));perspective:900px}');
  L.push('@media (orientation:portrait){#fb014Report{--fb014-fs:clamp(9.5px,1.4dvh,11.5px)}.fb014-env{--env-ty:1.4dvh;--flap-h:17.5%;--mouth-c:17.5cqh;--cam-s:.80;--eye-up-c:17.3cqw;--eye-dn-c:26.9cqw;height:auto;width:92vw;aspect-ratio:0.783}.fb014-prop{display:none}.fb014-head{gap:calc(var(--fb014-fs) * .35)}.fb014-seal{width:1.9em;height:1.9em}.fb014-dod{font-size:.8em}.fb014-div{font-size:.66em}.fb014-title{font-size:.8em}.fb014-subtitle{font-size:.66em}.fb014-idrow{font-size:.86em}}');
  L.push('@media (orientation:landscape) and (max-width:620px){.fb014-prop{display:none}}');
  L.push('.fb014-env-back{position:absolute;inset:0;z-index:1;border-radius:.9cqw;background:linear-gradient(160deg,#a98143,#94703a);box-shadow:inset 0 0 0 1px rgba(70,46,16,.6),0 .6cqw 1.6cqw rgba(0,0,0,.55)}');
  L.push('.fb014-interior{position:absolute;left:0;right:0;top:0;height:var(--mouth-y);z-index:3;border-radius:.9cqw .9cqw 0 0;opacity:0;pointer-events:none;background:linear-gradient(180deg,#5c4420 0%,#2c2011 7%,#181008 30%,#0d0905 70%,#070503 100%);box-shadow:inset 0 1.1cqw 2.2cqw rgba(0,0,0,.85),inset 0 -.35cqw .7cqw rgba(0,0,0,.7),inset 0 0 0 1px rgba(70,46,16,.55)}');
  L.push('.fb014-frontface{position:absolute;inset:0;z-index:2;border-radius:.9cqw;overflow:hidden;background-color:#c99c55;background-image:linear-gradient(158deg,#d6ac63 0%,#c99b52 46%,#ba8a45 100%);box-shadow:inset 0 0 0 1px rgba(88,58,20,.6),inset 0 0 6cqw rgba(78,50,16,.34),0 .5cqw 1.4cqw rgba(0,0,0,.42)}');
  L.push('.fb014-frontface::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:'+NOISE+';opacity:.6;mix-blend-mode:multiply}');
  L.push('.fb014-frontface::after{content:"";position:absolute;left:0;right:0;top:14%;height:1px;background:rgba(74,48,16,.55);box-shadow:0 1px 0 rgba(255,238,196,.26),0 -.6cqw .9cqw rgba(72,46,14,.16)}');
  L.push('.fb014-env-cover{z-index:6;pointer-events:none;visibility:hidden;clip-path:inset(var(--mouth-y) 0 0 0);-webkit-clip-path:inset(var(--mouth-y) 0 0 0)}');
  L.push('.fb014-sheet.fb014-stage-insert .fb014-env-cover{visibility:visible}');
  L.push('.fb014-mouth{position:absolute;left:0;right:0;top:calc(var(--mouth-y) - .1cqh);height:.55cqh;z-index:6;pointer-events:none;visibility:hidden;border-radius:.2cqw;background:linear-gradient(180deg,rgba(255,240,204,.62) 0%,rgba(214,172,99,.5) 45%,rgba(70,46,16,.55) 100%);box-shadow:0 -.4cqh .9cqh rgba(18,11,4,.5)}');
  L.push('.fb014-sheet.fb014-stage-insert .fb014-mouth{visibility:visible}');
  // eyelets (brass washers with dark hole)
  L.push('.fb014-eyelet{position:absolute;left:calc(50% - 2.45cqw);width:4.9cqw;height:4.9cqw;border-radius:50%;z-index:3;background:radial-gradient(circle at 38% 32%,#dcc391 0%,#a88246 34%,#6f5126 62%,#3a2a12 82%,#1a1208 100%);box-shadow:0 0 0 .26cqw rgba(44,30,12,.78),inset 0 0 0 .36cqw rgba(34,24,10,.55),0 .22cqw .3cqw rgba(0,0,0,.5)}');
  L.push('.fb014-eyelet::after{content:"";position:absolute;left:50%;top:50%;width:2.1cqw;height:2.1cqw;margin:-1.05cqw 0 0 -1.05cqw;border-radius:50%;background:radial-gradient(circle at 45% 40%,#2a2118,#0c0906 70%);box-shadow:inset 0 .1cqw .18cqw rgba(0,0,0,.9),0 0 0 .16cqw rgba(90,66,30,.6)}');
  L.push('.fb014-eyelet-body{top:calc(var(--eye-dn-c) - 2.45cqw)}');
  L.push('.fb014-eyelet-flap{top:calc(var(--eye-up-c) - 2.45cqw)}');
  // flap
  L.push('.fb014-flap{position:absolute;left:0;top:0;width:100%;height:var(--flap-h);z-index:4;transform-origin:50% 0;transform:rotateX(0deg)}');
  L.push('.fb014-flap-face{position:absolute;inset:0;border-radius:0 0 1.3cqw 1.3cqw;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(88,58,20,.6),inset 0 0 3.4cqw rgba(78,50,16,.3)}');
  L.push('.fb014-flap-outer{background-color:#d1a45b;background-image:linear-gradient(180deg,#d9b067 0%,#ca9c53 58%,#bb8c46 100%);box-shadow:inset 0 0 0 1px rgba(88,58,20,.6),inset 0 -.8cqw 1cqw -.5cqw rgba(60,40,12,.5),0 .4cqw .9cqw rgba(0,0,0,.45)}');
  L.push('.fb014-flap-inner{opacity:0;background-color:#bf9350;background-image:linear-gradient(180deg,#c6974e 0%,#b2843f 100%);box-shadow:inset 0 0 0 1px rgba(88,58,20,.6),0 .9cqw 1.4cqw rgba(0,0,0,.4)}');
  L.push('.fb014-flap-face::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:'+NOISE+';opacity:.55;mix-blend-mode:multiply}');
  L.push('.fb014-env-print{position:absolute;left:8%;top:18%;display:flex;flex-direction:column;gap:.1em;font-size:.68em;font-weight:bold;line-height:1.22;letter-spacing:.045em;color:#4a3418}');
  // strings
  L.push('.fb014-string{position:absolute;left:35%;top:var(--zone-top);width:30cqw;height:30cqw;z-index:8;overflow:visible;pointer-events:none;visibility:hidden;filter:drop-shadow(0 .12cqw .14cqw rgba(0,0,0,.55))}');
  L.push('.fb014-str-loose{transform-box:view-box;transform-origin:50px 64px;opacity:0}');
  L.push('.fb014-str-loose path{fill:none;stroke:#e4d2a6;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}');
  L.push('.fb014-str-tie,.fb014-str-slack{fill:none;stroke:#e8d8b0;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;opacity:0;stroke-dasharray:1;stroke-dashoffset:1}');
  L.push('.fb014-str-tie2{stroke:#d6c398}');
  L.push('.fb014-str-slack{transform-box:view-box;transform-origin:50px 50px}');
  L.push('.fb014-sheet.fb014-closing .fb014-string{visibility:visible}');
  // stamp
  L.push('.fb014-stamp{position:absolute;left:7.5%;right:7.5%;top:39.5%;height:29%;z-index:9;pointer-events:none;opacity:0;transform:rotate(-7.4deg) scale(1);mix-blend-mode:multiply}');
  L.push('.fb014-stamp svg{display:block;width:100%;height:100%}');
  // paper
  L.push('.fb014-paperclip{position:absolute;left:-60cqw;right:-60cqw;top:-120cqh;bottom:0;z-index:5;overflow:hidden;pointer-events:none;perspective:900px;perspective-origin:50% 77.27%}');
  L.push('.fb014-paper{position:absolute;left:50%;bottom:2.5cqh;width:87cqw;height:94.5cqh;margin-left:-43.5cqw;display:flex;flex-direction:column;overflow:hidden;pointer-events:auto;padding:calc('+fs+' * .43) calc('+fs+' * .95) calc('+fs+' * .32);background-color:#eae2cc;color:#2b251c;background-image:radial-gradient(120% 90% at 50% 40%,rgba(255,252,240,.55) 0%,rgba(255,252,240,0) 55%),linear-gradient(180deg,#ece5d1 0%,#e6ddc4 100%);box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 .25cqw .5cqw rgba(0,0,0,.45),0 1.3cqw 2.4cqw rgba(0,0,0,.42);transform-origin:50% 100%}');
  L.push('.fb014-paper::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:'+NOISE+';opacity:.34;mix-blend-mode:multiply;z-index:0}');
  L.push('.fb014-paper::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(100% 90% at 50% 50%,rgba(96,66,22,0) 62%,rgba(96,66,22,.22) 100%);z-index:0}');
  L.push('.fb014-scroll{position:relative;z-index:1;flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;transform-origin:50% 50%}');
  L.push('.fb014-banner{display:block;margin:0 0 calc('+fs+' * .26);padding:calc('+fs+' * .12) calc('+fs+' * .4);border:1.5px solid #6b4a12;background:#f2e2a8;color:#5a2b08;text-align:center;font-weight:bold;letter-spacing:.08em;font-size:.8em;line-height:1.3}');
  // FB-017: the synthetic-preview marker adds one banner line above the 8-item
  // commendations grid; give that dev-only preview sheet the extra height so
  // all 8 names fit without scrolling. In-game reports are unchanged.
  L.push('#fb014Report[data-synthetic="true"] .fb014-paper{height:calc(94.5cqh + 14px)}');
  L.push('.fb014-recovered{margin:0 0 calc('+fs+' * .16);padding:calc('+fs+' * .1) calc('+fs+' * .4);border:1px dashed #8a2a1e;color:#7a2418;font-weight:bold;letter-spacing:.01em;font-size:.78em;line-height:1.25}');
  L.push('.fb014-recovered[hidden]{display:none}');
  L.push('.fb014-head{display:flex;align-items:flex-start;gap:calc('+fs+' * .5)}');
  L.push('.fb014-seal{flex:none;width:2.25em;height:2.25em;color:#2b251c;margin-top:-.1em}.fb014-seal svg{display:block;width:100%;height:100%}');
  L.push('.fb014-head-l{flex:1;min-width:0;display:flex;flex-direction:column;gap:.04em}');
  L.push('.fb014-dod{font-weight:bold;letter-spacing:.055em;font-size:.98em;line-height:1.15}');
  L.push('.fb014-div{font-weight:bold;letter-spacing:.05em;font-size:.82em;line-height:1.15}');
  L.push('.fb014-head-r{flex:none;text-align:right;display:flex;flex-direction:column;gap:.04em}');
  L.push('.fb014-title{margin:0;font-weight:bold;letter-spacing:.045em;font-size:.94em;line-height:1.15;color:#2b251c}');
  L.push('.fb014-subtitle{font-weight:bold;letter-spacing:.05em;font-size:.82em;line-height:1.15}');
  L.push('.fb014-rule{height:0;border-top:1.5px solid #2b251c;margin:calc('+fs+' * .22) 0 calc('+fs+' * .16)}');
  L.push('.fb014-rule-short{height:0;border-top:1px solid rgba(43,37,28,.62);margin:calc('+fs+' * .08) 0 calc('+fs+' * .16)}');
  L.push('.fb014-idrow{display:flex;justify-content:space-between;gap:.6em;flex-wrap:wrap;font-weight:bold;letter-spacing:.03em;font-size:.94em}');
  L.push('.fb014-subj{margin-top:calc('+fs+' * .14)}');
  L.push('.fb014-sublevel{font-weight:bold;font-size:1.2em;letter-spacing:.035em;line-height:1.16}');
  L.push('.fb014-room{font-weight:bold;letter-spacing:.03em;font-size:.94em;line-height:1.2}');
  L.push('.fb014-status{font-weight:bold;letter-spacing:.03em;font-size:.94em;line-height:1.2}');
  L.push('.fb014-status mark{background:#a9c06a;color:#1d2a0f;padding:0 .32em;border-radius:1px}');
  L.push('.fb014-sec{margin-top:calc('+fs+' * .24)}');
  L.push('.fb014-sec h2{margin:0;font-size:.96em;font-weight:bold;letter-spacing:.055em}');
  L.push('.fb014-stats{margin:0}');
  L.push('.fb014-stat{display:flex;align-items:baseline;gap:.4em;line-height:1.18}');
  L.push('.fb014-stat dt{flex:none;letter-spacing:.03em;font-size:.94em;font-weight:bold}');
  L.push('.fb014-dots{flex:1;min-width:.8em;border-bottom:1px dotted rgba(43,37,28,.6);transform:translateY(-.24em)}');
  L.push('.fb014-stat dd{flex:none;margin:0;font-weight:bold;text-align:right;min-width:4.4ch;font-variant-numeric:tabular-nums;letter-spacing:.04em}');
  L.push('.fb014-comm{list-style:none;margin:0;padding:0}');
  L.push('.fb014-comm li{display:flex;align-items:baseline;gap:.5em;font-weight:bold;letter-spacing:.03em;line-height:1.18}');
  L.push('.fb014-commark{color:#2b251c;font-size:.72em;flex:none}');
  L.push('.fb014-comm-none{font-weight:bold;letter-spacing:.05em;color:#5f5540;font-size:.9em}');
  // ---- FB-017 Personnel Commendations: 2 columns x 4 rows -------------------
  // Fixed grid inside the existing section; only ink emphasis changes between
  // earned and unearned entries (no neon, glow, badges, cards or animation).
  L.push('.fb017-comm-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:repeat(4,auto);grid-auto-flow:column;column-gap:calc('+fs+' * 1.1);row-gap:calc('+fs+' * .26);align-items:start;margin:0;padding:0}');
  L.push('.fb017-comm-item{display:flex;align-items:baseline;gap:.5em;min-width:0;font-weight:bold;letter-spacing:.03em;line-height:1.2;white-space:nowrap}');
  L.push('.fb017-commark{flex:none;font-size:.68em;line-height:1}');
  L.push('.fb017-commtitle{white-space:nowrap}');
  L.push('.fb017-comm-item[data-earned="true"]{color:#211b13}');
  L.push('.fb017-comm-item[data-earned="true"] .fb017-commark{color:#1a140d}');
  L.push('.fb017-comm-item[data-earned="false"]{color:rgba(43,37,28,.42)}');
  L.push('.fb017-comm-item[data-earned="false"] .fb017-commark{color:rgba(43,37,28,.34)}');
  L.push('.fb014-foot{position:relative;z-index:1;flex:none;display:flex;align-items:center;justify-content:space-between;gap:calc('+fs+' * .8);margin-top:calc('+fs+' * .2);padding-top:calc('+fs+' * .24);border-top:1.5px solid #2b251c}');
  L.push('.fb014-next{min-width:0;display:flex;flex-direction:column;gap:.06em}');
  L.push('.fb014-nextlabel{font-size:.8em;font-weight:bold;letter-spacing:.055em}');
  L.push('.fb014-nextval{font-weight:bold;letter-spacing:.03em;font-size:.96em;overflow-wrap:anywhere}');
  L.push('.fb014-continue{flex:none;min-width:8.6em;min-height:44px;padding:0 .8em;border:1.5px solid #2b2418;border-radius:2px;background:#2b2418;color:#ece0b8;font-family:inherit;font-size:.94em;font-weight:bold;line-height:1;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;touch-action:manipulation;box-shadow:inset 0 0 0 1px rgba(236,224,184,.22),0 .1em 0 rgba(40,26,8,.4)}');
  L.push('.fb014-continue::before{content:"[ "}.fb014-continue::after{content:" ]"}');
  L.push('.fb014-continue:active{background:#4a3a1c;color:#fff3cc}');
  L.push('.fb014-continue:focus-visible{outline:1.5px solid #6b4a12;outline-offset:2px}');
  L.push('.fb014-continue[disabled]{opacity:.68;cursor:default}');
  // ---- closing sequence animations (single 3.5 s timeline, fixed offsets) ----
  // FB-014B timeline: A pickup 0-.40 | B flap opens + report aligns above the mouth .40-.80
  // | C report slides behind the front panel .80-1.50 | D flap closes 1.50-1.90
  // | E string 1.90-2.60 | F stamp 2.61-2.91 | hold to 3.50
  L.push('.fb014-sheet.fb014-stage-c .fb014-flap{z-index:7}');
  L.push('.fb014-sheet.fb014-closing .fb014-env{animation:fbEnvCam 1.5s linear 0s forwards,fbEnvThud .3s linear 2.61s forwards}');
  L.push('@keyframes fbEnvCam{0%{transform:translateY(var(--env-ty)) scale(1)}30%{transform:translateY(var(--env-ty)) scale(var(--cam-s))}53.3%{transform:translateY(var(--env-ty)) scale(var(--cam-s))}100%{transform:translateY(var(--env-ty)) scale(1)}}');
  L.push('@keyframes fbEnvThud{0%{transform:translateY(var(--env-ty)) scale(1,1)}18%{transform:translateY(calc(var(--env-ty) + 1.5px)) scale(.995,.988)}55%{transform:translateY(calc(var(--env-ty) - .5px)) scale(1.002,1.003)}100%{transform:translateY(var(--env-ty)) scale(1,1)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-interior{animation:fbInterior 1.5s linear .40s forwards}');
  L.push('@keyframes fbInterior{0%{opacity:0}8%{opacity:1}90%{opacity:1}100%{opacity:0}}');
  L.push('.fb014-sheet.fb014-closing .fb014-paper{animation:fbPaperA .40s cubic-bezier(.22,.6,.3,1) 0s forwards,fbPaperAlign .38s cubic-bezier(.45,.05,.35,1) .42s forwards,fbPaperInsert .70s cubic-bezier(.42,.02,.58,.98) .80s forwards,fbPaperShadow 1.5s linear 0s forwards}');
  L.push('@keyframes fbPaperA{0%{transform:none}100%{transform:translateY(var(--lift-y)) translateZ(var(--lift-z)) rotateZ(var(--lift-rz)) rotateX(var(--lift-rx))}}');
  L.push('@keyframes fbPaperAlign{0%{transform:translateY(var(--lift-y)) translateZ(var(--lift-z)) rotateZ(var(--lift-rz)) rotateX(var(--lift-rx))}100%{transform:translateY(var(--paper-align-ty)) translateZ(0px) rotateZ(0deg) rotateX(var(--align-rx))}}');
  L.push('@keyframes fbPaperInsert{0%{transform:translateY(var(--paper-align-ty)) translateZ(0px) rotateZ(0deg) rotateX(var(--align-rx))}100%{transform:translateY(var(--paper-inside-ty)) translateZ(0px) rotateZ(0deg) rotateX(0deg)}}');
  L.push('@keyframes fbPaperShadow{0%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 .25cqw .5cqw rgba(0,0,0,.45),0 1.3cqw 2.4cqw rgba(0,0,0,.42)}27%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 3cqh 3.6cqh rgba(0,0,0,.62),0 1.2cqh 1.8cqh rgba(0,0,0,.42)}53%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 3cqh 3.6cqh rgba(0,0,0,.62),0 1.2cqh 1.8cqh rgba(0,0,0,.42)}66%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 1.2cqh 1.6cqh rgba(0,0,0,.4),0 .5cqh .8cqh rgba(0,0,0,.3)}100%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 0 0 rgba(0,0,0,0),0 0 0 rgba(0,0,0,0)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-scroll{animation:fbPaperFlex .40s ease-out 0s forwards}');
  L.push('@keyframes fbPaperFlex{0%{transform:none}45%{transform:skewY(.7deg) skewX(-.45deg)}100%{transform:none}}');
  L.push('.fb014-sheet.fb014-closing .fb014-flap{animation:fbFlapOpen .30s linear .40s forwards,fbFlapClose .40s linear 1.50s forwards}');
  L.push('@keyframes fbFlapOpen{0%{transform:rotateX(0deg)}100%{transform:rotateX(112deg)}}');
  L.push('@keyframes fbFlapClose{0%{transform:rotateX(112deg)}82%{transform:rotateX(-2.5deg)}92%{transform:rotateX(.6deg)}100%{transform:rotateX(0deg)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-flap-outer{animation:fbFlapOuter 1.5s linear .40s forwards}');
  L.push('@keyframes fbFlapOuter{0%,15.9%{opacity:1}16.1%,77.4%{opacity:0}77.6%,100%{opacity:1}}');
  L.push('.fb014-sheet.fb014-closing .fb014-flap-inner{animation:fbFlapInner 1.5s linear .40s forwards}');
  L.push('@keyframes fbFlapInner{0%,15.9%{opacity:0}16.1%,77.4%{opacity:1}77.6%,100%{opacity:0}}');
  L.push('.fb014-sheet.fb014-closing .fb014-str-loose{animation:fbStrLoose .96s linear 1.21s forwards}');
  L.push('@keyframes fbStrLoose{0%{opacity:0;transform:rotate(0deg) scale(1)}5%{opacity:1;transform:rotate(0deg) scale(1)}72%{opacity:1;transform:rotate(0deg) scale(1)}90%{opacity:1;transform:rotate(-150deg) scale(.58)}100%{opacity:0;transform:rotate(-170deg) scale(.5)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-str-tie1{animation:fbTie1 .46s cubic-bezier(.3,.08,.4,1) 2.07s forwards}');
  L.push('@keyframes fbTie1{0%{opacity:1;stroke-dashoffset:1}100%{opacity:1;stroke-dashoffset:0}}');
  L.push('.fb014-sheet.fb014-closing .fb014-str-tie2{animation:fbTie2 .42s cubic-bezier(.3,.08,.4,1) 2.16s forwards}');
  L.push('@keyframes fbTie2{0%{opacity:1;stroke-dashoffset:1}100%{opacity:1;stroke-dashoffset:0}}');
  L.push('.fb014-sheet.fb014-closing .fb014-str-slack{animation:fbSlack .4s linear 2.17s forwards}');
  L.push('@keyframes fbSlack{0%{opacity:0;stroke-dashoffset:1;transform:scale(1)}30%{opacity:1;stroke-dashoffset:0;transform:scale(1)}55%{opacity:1;stroke-dashoffset:0;transform:scale(1)}100%{opacity:0;stroke-dashoffset:0;transform:scale(.18)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-stamp{animation:fbStamp .3s cubic-bezier(.2,.9,.3,1) 2.61s forwards}');
  L.push('@keyframes fbStamp{0%{opacity:0;transform:rotate(-11deg) scale(1.55)}45%{opacity:.96;transform:rotate(-7.4deg) scale(.955)}70%{opacity:.95;transform:rotate(-7.4deg) scale(1.018)}100%{opacity:.94;transform:rotate(-7.4deg) scale(1)}}');
  return L.join('\n');
}
function addStyle(){
  if(document.getElementById('fb014-dossier-style'))return;
  var s=document.createElement('style');s.id='fb014-dossier-style';s.textContent=cssText();
  (document.head||document.documentElement).appendChild(s);
}

function create(opts){
  opts=opts||{};
  addStyle();
  var mount=opts.mount||document.getElementById('fb014Report');
  if(!mount){mount=document.createElement('div');mount.id='fb014Report';mount.hidden=true;document.body.appendChild(mount);}
  var state={visible:false,phase:'hidden',synthetic:false,reportId:null,recovered:false,onContinue:null,busy:false,
    activations:0,closingStartedAt:null,closingEndedAt:null,lastClosingMs:null,lastReport:null};
  var hideTimer=0,showTimer=0,stageTimer=0,insertTimer=0,finishTimer=0;
  var finishRemaining=0,finishStartedAt=0,visBound=false;

  function clearTimers(){
    if(hideTimer){clearTimeout(hideTimer);hideTimer=0;}
    if(showTimer){clearTimeout(showTimer);showTimer=0;}
    if(stageTimer){clearTimeout(stageTimer);stageTimer=0;}
    if(insertTimer){clearTimeout(insertTimer);insertTimer=0;}
    if(finishTimer){clearTimeout(finishTimer);finishTimer=0;}
    finishRemaining=0;
  }
  function onVisibility(){
    if(state.phase!=='closing')return;
    try{
      if(document.hidden){
        if(finishTimer){
          clearTimeout(finishTimer);finishTimer=0;
          finishRemaining=Math.max(0,finishRemaining-(perfNow()-finishStartedAt));
        }
      }else if(!finishTimer){
        runFinishTimer();
      }
    }catch(e){}
  }
  function bindVisibility(){
    if(visBound)return;visBound=true;
    try{document.addEventListener('visibilitychange',onVisibility);}catch(e){}
  }
  function sheetEl(){return mount.querySelector('.fb014-sheet');}

  function html(report){
    var stats=(report&&report.stats)||{};
    var comm=Array.isArray(report&&report.commendations)?report.commendations:[];
    var achievements=Array.isArray(report&&report.achievements)?report.achievements:[];
    var next=report&&report.next&&report.next.title?report.next:null;
    var nextLabel=next?((typeof next.id==='string'&&next.id?esc(next.id)+' \u2014 ':'')+esc(String(next.title).toUpperCase())):'AWAITING ORDERS';
    var h='';
    h+='<div class="fb014-desk" aria-hidden="true"><div class="fb014-prop fb014-prop-mug"><span>D.U.M.B.</span></div><div class="fb014-prop fb014-prop-photo"></div></div>';
    h+='<div class="fb014-sheet">';
    h+='<div class="fb014-env">';
    h+='<div class="fb014-env-back" aria-hidden="true"></div>';
    h+='<div class="fb014-interior" aria-hidden="true"></div>';
    h+='<div class="fb014-frontface fb014-env-front" aria-hidden="true"><span class="fb014-eyelet fb014-eyelet-body"></span></div>';
    h+='<div class="fb014-frontface fb014-env-cover" aria-hidden="true"><span class="fb014-eyelet fb014-eyelet-body"></span></div>';
    h+='<div class="fb014-mouth" aria-hidden="true"></div>';
    h+='<div class="fb014-flap" aria-hidden="true">';
    h+='<div class="fb014-flap-face fb014-flap-outer"><div class="fb014-env-print"><span>DEPARTMENT OF DEFENSE</span><span>RESEARCH ACTIVITIES DIVISION</span></div><span class="fb014-eyelet fb014-eyelet-flap"></span></div>';
    h+='<div class="fb014-flap-face fb014-flap-inner"><span class="fb014-eyelet fb014-eyelet-flap"></span></div>';
    h+='</div>';
    h+='<svg class="fb014-string" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">';
    h+='<g class="fb014-str-loose"><path d="M50 64 C 55.5 74, 63.5 84.5, 58.5 96.5"/></g>';
    h+='<path class="fb014-str-slack" pathLength="1" d="M50 50 C 63 52.5, 73 61, 69 75"/>';
    h+='<path class="fb014-str-tie fb014-str-tie2" pathLength="1" d="M50 78 C 33 78, 32.5 57, 47 50 C 32.5 43, 33 18, 50 18 C 67 18, 67.5 43, 53 50 C 67.5 57, 67 78, 50 78"/>';
    h+='<path class="fb014-str-tie fb014-str-tie1" pathLength="1" d="M50 75.5 C 36.5 75.5, 36 58.5, 50 52 C 36 45.5, 36.5 20.5, 50 20.5 C 63.5 20.5, 64 45.5, 50 52 C 64 58.5, 63.5 75.5, 50 75.5"/>';
    h+='</svg>';
    h+='<div class="fb014-stamp" aria-hidden="true">'+stampSvg()+'</div>';
    h+='<div class="fb014-paperclip"><div class="fb014-paper fb014-doc" id="fb014Paper">';
    h+='<div class="fb014-scroll">';
    if(report.synthetic)h+='<div class="fb014-banner" id="fb014SynthBanner" role="note">SYNTHETIC PREVIEW \u2014 NOT GAMEPLAY DATA</div>';
    h+='<div class="fb014-recovered" id="fb014RecoveredNote" role="note"'+(report.recovered?'':' hidden')+'>RECOVERED REPORT \u2014 THE PREVIOUS TRANSITION WAS INTERRUPTED. SELECT CONTINUE TO RESUME THE DESCENT.</div>';
    h+='<div class="fb014-head">';
    h+='<div class="fb014-seal" aria-hidden="true">'+sealSvg()+'</div>';
    h+='<div class="fb014-head-l"><div class="fb014-dod">'+esc(META.department)+'</div><div class="fb014-div">'+esc(META.division)+'</div></div>';
    h+='<div class="fb014-head-r"><h1 class="fb014-title" id="fb014ReportTitle">'+esc(META.title)+'</h1><div class="fb014-subtitle">'+esc(META.subtitle)+'</div></div>';
    h+='</div>';
    h+='<div class="fb014-rule"></div>';
    h+='<div class="fb014-idrow"><span>AGENT: '+esc(META.agent)+'</span><span>DATE: '+esc(META.date)+'</span></div>';
    h+='<div class="fb014-subj">';
    h+='<div class="fb014-sublevel" id="fb014Sublevel">SUBLEVEL '+esc(report.sublevel)+'</div>';
    h+='<div class="fb014-room" id="fb014Room">'+esc(String(report.sublevelTitle||'').toUpperCase())+'</div>';
    h+='<div class="fb014-status" id="fb014Status">STATUS: <mark>'+esc(report.status||META.status)+'</mark></div>';
    h+='</div>';
    h+='<section class="fb014-sec" aria-labelledby="fb014SummaryHead"><h2 id="fb014SummaryHead">OPERATIONAL SUMMARY</h2><div class="fb014-rule-short"></div>';
    h+='<dl class="fb014-stats">';
    h+='<div class="fb014-stat" data-stat="elapsed"><dt>ELAPSED TIME</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Elapsed">'+esc(fmtElapsed(stats.elapsedMs))+'</dd></div>';
    h+='<div class="fb014-stat" data-stat="hostiles"><dt>HOSTILE ENTITIES DEFEATED</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Hostiles">'+esc(fmtCount(stats.hostilesDefeated))+'</dd></div>';
    h+='<div class="fb014-stat" data-stat="survivors"><dt>SURVIVORS ASSISTED</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Survivors">'+esc(fmtCount(stats.survivorsAssisted))+'</dd></div>';
    h+='<div class="fb014-stat" data-stat="terminals"><dt>TERMINALS ACCESSED</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Terminals">'+esc(fmtCount(stats.terminalsAccessed))+'</dd></div>';
    h+='</dl></section>';
    h+='<section class="fb014-sec" aria-labelledby="fb014CommHead"><h2 id="fb014CommHead">PERSONNEL COMMENDATIONS</h2><div class="fb014-rule-short"></div>';
    if(achievements.length){
      var earnedN=0;achievements.forEach(function(a){if(a&&a.earned===true)earnedN++;});
      h+='<div class="fb017-comm-grid" id="fb014Commendations" role="list" data-achievements="'+achievements.length+'" data-earned="'+earnedN+'">';
      achievements.forEach(function(a){
        var on=!!(a&&a.earned===true);
        h+='<div class="fb017-comm-item" role="listitem" data-achievement-id="'+esc(a&&a.id)+'" data-earned="'+(on?'true':'false')+'"><span class="fb017-commark" aria-hidden="true">&#9632;</span><span class="fb017-commtitle">'+esc(String(a&&a.title||'').toUpperCase())+'</span></div>';
      });
      h+='</div>';
    }else if(comm.length){
      h+='<ul class="fb014-comm" id="fb014Commendations">';
      comm.forEach(function(c){h+='<li data-achievement-id="'+esc(c.id)+'"><span class="fb014-commark" aria-hidden="true">&#9632;</span><span>'+esc(String(c.title||'').toUpperCase())+'</span></li>';});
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
    h+='</div></div>'; // paper, paperclip
    h+='</div></div>'; // env, sheet
    return h;
  }

  // ---- closing sequence -----------------------------------------------------
  function runFinishTimer(){
    if(finishTimer)clearTimeout(finishTimer);
    finishStartedAt=perfNow();
    finishTimer=setTimeout(function(){finishTimer=0;finishClosing();},Math.max(0,finishRemaining));
  }
  function startClosing(){
    if(!state.visible||state.phase!=='shown'||state.busy)return false;
    state.busy=true;state.activations++;
    var btn=mount.querySelector('#fb014Continue');
    if(btn)btn.disabled=true;
    state.phase='closing';state.closingStartedAt=perfNow();state.closingEndedAt=null;
    mount.setAttribute('data-phase','closing');
    var sheet=sheetEl();if(sheet)sheet.classList.add('fb014-closing');
    bindVisibility();
    try{
      if(window.FreebuffDossierAudio&&typeof window.FreebuffDossierAudio.playClosing==='function')window.FreebuffDossierAudio.playClosing();
    }catch(e){}
    insertTimer=setTimeout(function(){insertTimer=0;if(state.phase==='closing'){var s=sheetEl();if(s)s.classList.add('fb014-stage-insert');}},STAGE_INSERT_MS);
    stageTimer=setTimeout(function(){stageTimer=0;if(state.phase==='closing'){var s=sheetEl();if(s)s.classList.add('fb014-stage-c');}},STAGE_C_MS);
    finishRemaining=ANIM_MS;
    runFinishTimer();
    return true;
  }
  function finishClosing(){
    if(finishTimer){clearTimeout(finishTimer);finishTimer=0;}
    if(state.phase!=='closing')return;
    if(stageTimer){clearTimeout(stageTimer);stageTimer=0;}
    var sheet=sheetEl();if(sheet)sheet.classList.add('fb014-stage-insert','fb014-stage-c');
    state.phase='closed';state.closingEndedAt=perfNow();
    try{state.lastClosingMs=Math.round(state.closingEndedAt-state.closingStartedAt);}catch(e){}
    mount.setAttribute('data-phase','closed');
    var fn=state.onContinue;state.onContinue=null;
    var res=null;
    if(typeof fn==='function'){
      try{res=fn();}catch(err){res=false;}
    }
    if(res===false&&state.phase==='closed')restoreShown(fn);
  }
  function restoreShown(retryFn){
    clearTimers();
    state.phase='shown';state.busy=false;state.onContinue=typeof retryFn==='function'?retryFn:null;
    mount.setAttribute('data-phase','shown');
    var sheet=sheetEl();if(sheet)sheet.classList.remove('fb014-closing','fb014-stage-c','fb014-stage-insert');
    var btn=mount.querySelector('#fb014Continue');if(btn)btn.disabled=false;
  }
  function trigger(){
    if(!state.visible||state.busy||state.phase!=='shown')return false;
    return startClosing();
  }

  function onKey(e){
    if(!state.visible)return;
    if(e.key==='Enter'&&document.activeElement&&document.activeElement.id==='fb014Continue'){e.preventDefault();trigger();return;}
    e.stopPropagation();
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
    try{
      var hook=window.FreebuffFB017Hooks;
      if(hook&&typeof hook.prepareReport==='function'){
        var prepared=hook.prepareReport(report);
        if(prepared&&typeof prepared==='object')report=prepared;
      }
    }catch(e){}
    exitStageFullscreen();
    clearTimers();
    try{if(window.FreebuffDossierAudio&&typeof window.FreebuffDossierAudio.stop==='function')window.FreebuffDossierAudio.stop();}catch(e){}
    var synthetic=report.synthetic===true||o.synthetic===true;
    var rep=Object.assign({},report,{synthetic:synthetic,recovered:!!(report.recovered||o.recovered),actionLabel:report.actionLabel||'CONTINUE'});
    state.synthetic=synthetic;state.reportId=rep.reportId||null;state.recovered=rep.recovered;
    state.onContinue=typeof o.onContinue==='function'?o.onContinue:null;state.busy=false;state.activations=0;
    state.closingStartedAt=null;state.closingEndedAt=null;state.lastReport=rep;
    mount.innerHTML=html(rep);
    mount.dataset.synthetic=String(synthetic);
    mount.setAttribute('data-report-id',rep.reportId||'');
    mount.setAttribute('data-phase','shown');
    mount.hidden=false;
    mount.classList.remove('fb014-visible','fb014-leaving');
    void mount.offsetWidth;
    state.visible=true;state.phase='shown';
    showTimer=setTimeout(function(){showTimer=0;if(state.visible&&state.phase==='shown')mount.classList.add('fb014-visible');},20);
    var btn=mount.querySelector('#fb014Continue');
    if(btn){try{btn.focus({preventScroll:true});}catch(e){}}
    return {ok:true,state:stateStatus()};
  }
  function hide(immediate){
    if(!state.visible&&state.phase!=='leaving'){mount.hidden=true;return false;}
    clearTimers();
    if(immediate){
      try{if(window.FreebuffDossierAudio&&typeof window.FreebuffDossierAudio.stop==='function')window.FreebuffDossierAudio.stop();}catch(e){}
    }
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
      var sheet=sheetEl();if(sheet)sheet.classList.remove('fb014-closing','fb014-stage-c','fb014-stage-insert');
      state.phase='hidden';state.onContinue=null;
    },260);
    return true;
  }
  function stateStatus(){
    var btn=mount.querySelector('#fb014Continue');
    var sheet=sheetEl();
    return {visible:state.visible,phase:state.phase,synthetic:state.synthetic,reportId:state.reportId,recovered:state.recovered,
      busy:state.busy,continueDisabled:!!(btn&&btn.disabled),mounted:!mount.hidden,
      closing:state.phase==='closing',closed:state.phase==='closed',animating:state.phase==='closing',
      animationMs:ANIM_MS,activations:state.activations,
      closingStartedAt:state.closingStartedAt,closingEndedAt:state.closingEndedAt,lastClosingMs:state.lastClosingMs,
      stageClass:sheet?sheet.className:''};
  }
  function unmountNow(){
    clearTimers();
    try{if(window.FreebuffDossierAudio&&typeof window.FreebuffDossierAudio.stop==='function')window.FreebuffDossierAudio.stop();}catch(e){}
    state.visible=false;state.phase='hidden';state.busy=false;state.onContinue=null;
    mount.hidden=true;mount.innerHTML='';
  }

  return {version:VERSION,fb014a:3,fb014b:1,fb017:1,show:show,hide:hide,isVisible:function(){return state.visible;},isSynthetic:function(){return state.synthetic;},
    state:stateStatus,element:function(){return mount;},triggerContinue:trigger,unmountNow:unmountNow,fmtElapsed:fmtElapsed,META:META,
    ANIMATION_MS:ANIM_MS};
}

window.FreebuffDossierRenderer={version:VERSION,fb014a:3,fb014b:1,fb017:1,create:create,fmtElapsed:fmtElapsed,META:META,ANIMATION_MS:ANIM_MS};
// Approved page v7 expects FreebuffReportRenderer. Only claim that name when the
// FB-014 v1 renderer is not already loaded on the page.
if(!window.FreebuffReportRenderer){window.FreebuffReportRenderer=window.FreebuffDossierRenderer;}
})();
