/* FB-014 developer-only inspection tools v1 (D.U.M.B.).
 *
 * ENABLED ONLY when the page URL contains ?fb014=dev (for example
 * playtest_freebuff_campaign_reports_v1.html?fb014=dev). Without that query
 * parameter this file does nothing: no DOM, no listeners, no timers, no global
 * besides the guarded module check. Ordinary gameplay never exposes debug
 * controls.
 *
 * When enabled: a small "FB-014 DEV" chip toggles a panel that inspects
 *   - current sublevel statistics (active run)
 *   - campaign aggregates
 *   - achievement registry
 *   - unlock history
 *   - pending notifications
 *   - completion report state
 *   - transition state
 *   - persistence schema (keys + document)
 * Dev-only actions:
 *   - PREVIEW REPORT (SYNTHETIC): renders a clearly labelled synthetic report
 *     through the normal renderer only. It never touches the engine, the
 *     progress store, the campaign save or achievement records.
 *   - RESET FB-014 TEST DATA: resets the FB-014 progress store key (campaign
 *     statistics, achievements, pending record) and reloads. The approved
 *     campaign save key (dumb_campaign_save_v1) is not touched.
 */
(function(){
'use strict';
if(window.FreebuffFB014Dev&&window.FreebuffFB014Dev.version>=1)return;
var on=false;
try{on=/(?:^|[?&])fb014=dev(?:&|$)/.test(String(window.location.search||''));}catch(e){on=false;}
if(!on)return;
var api=window.FreebuffFB014;
if(!api)return;
var doc=document;
var open=false,pollTimer=0;
var chip=null,panel=null,body=null,msg=null;

function css(){
  return [
  '#fb014DevChip{position:fixed;z-index:64;left:max(4px,env(safe-area-inset-left,0px));top:calc(env(safe-area-inset-top,0px) + 2px);min-height:24px;padding:0 7px;border:1px dashed #d2a35c;border-radius:2px;background:rgba(8,12,8,.86);color:#f0d79f;font:bold 8px/24px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.12em;touch-action:manipulation;cursor:pointer}',
  '#fb014DevChip[hidden]{display:none!important}',
  '#fb014DevPanel{position:fixed;inset:0;z-index:65;display:flex;align-items:stretch;justify-content:center;background:rgba(2,4,2,.9);padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));box-sizing:border-box}',
  '#fb014DevPanel[hidden]{display:none!important}',
  '#fb014DevCard{display:flex;flex-direction:column;width:100%;max-width:760px;min-height:0;border:1px solid #d2a35c;background:#060906;color:#c9d1bf;font-family:ui-monospace,Menlo,Consolas,monospace}',
  '#fb014DevHead{flex:none;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 8px;border-bottom:1px solid rgba(210,163,92,.5)}',
  '#fb014DevHead b{font-size:10px;letter-spacing:.14em;color:#f0d79f;margin-right:auto}',
  '#fb014DevHead button{min-height:32px;padding:0 8px;border:1px solid rgba(143,169,141,.5);border-radius:2px;background:#0e140e;color:#dde2d3;font:bold 9px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;touch-action:manipulation;cursor:pointer}',
  '#fb014DevHead button:active{background:#d2a35c;color:#0b0d09}',
  '#fb014DevMsg{flex:none;margin:0;padding:0 8px;font:9px/1.5 ui-monospace,monospace;color:#f0d79f;min-height:0}',
  '#fb014DevMsg:empty{display:none}',
  '#fb014DevBody{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:6px 8px 10px;font-size:10px;line-height:1.35}',
  '#fb014DevBody h3{margin:9px 0 3px;font:bold 9px/1.2 ui-monospace,monospace;letter-spacing:.14em;color:#d2a35c}',
  '#fb014DevBody pre{margin:0;padding:5px 6px;border:1px solid rgba(143,169,141,.24);background:#0a0f0a;color:#c9d1bf;font:9px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}'
  ].join('\n');
}
function addStyle(){if(doc.getElementById('fb014DevStyle'))return;var s=doc.createElement('style');s.id='fb014DevStyle';s.textContent=css();doc.head.appendChild(s);}
function el(tag,attrs,text){
  var e=doc.createElement(tag);
  if(attrs)Object.keys(attrs).forEach(function(k){if(k==='class')e.className=attrs[k];else e.setAttribute(k,attrs[k]);});
  if(text!==undefined)e.textContent=text;
  return e;
}
function section(title,data){
  var h=el('h3',null,title);
  var pre=el('pre',null,typeof data==='string'?data:JSON.stringify(data,null,1));
  body.appendChild(h);body.appendChild(pre);
}
function refresh(){
  if(!open||!body)return;
  var s=api.devSnapshot();
  body.textContent='';
  section('LEGEND',{fb:s.fb,provisional:s.provisional,devMode:'?fb014=dev',note:'Synthetic preview data is never written to saves or achievements.'});
  section('REPORT STATE',s.report);
  section('TRANSITION STATE',s.transition);
  section('PENDING INTERRUPTED REPORT',s.pending);
  section('CURRENT SUBLEVEL STATISTICS (ACTIVE RUN)',{activeRun:s.activeRun,committed:s.committed});
  section('CAMPAIGN AGGREGATES',s.aggregate);
  section('ACHIEVEMENT REGISTRY',s.registry);
  section('UNLOCK HISTORY',s.unlocked);
  section('PENDING NOTIFICATIONS',s.pendingNotifications);
  section('PERSISTENCE SCHEMA',{store:s.schema.store,runSchema:s.schema.runSchema,runSchemaVersion:s.schema.runSchemaVersion,keys:s.schema.keys,document:s.schema.document,raw:s.persistenceDoc});
  chip.hidden=!!(s.report&&s.report.renderer&&s.report.renderer.visible&&!s.report.renderer.synthetic);
}
function startPoll(){if(!pollTimer)pollTimer=setInterval(refresh,500);}
function stopPoll(){if(pollTimer){clearInterval(pollTimer);pollTimer=0;}}
function openPanel(){if(open)return;open=true;panel.hidden=false;msg.textContent='';refresh();startPoll();}
function closePanel(){if(!open)return;open=false;panel.hidden=true;stopPoll();}
function preview(){
  closePanel();
  var r=api.previewReport();
  if(!r||!r.ok){msg.textContent='Preview refused: '+((r&&r.reason)||'unavailable');}
}
function resetTestData(){
  msg.textContent='Resetting FB-014 test data...';
  try{if(!window.confirm('Reset FB-014 test data (campaign statistics, achievements, pending report)? The approved campaign save key is not touched.'))return;}catch(e){}
  try{api.devReset();}catch(e){}
  try{window.location.reload();}catch(e){}
}

function init(){
  addStyle();
  chip=el('button',{id:'fb014DevChip',type:'button',title:'FB-014 developer tools (dev only)'},'FB-014 DEV');
  chip.hidden=false;
  chip.addEventListener('click',function(){if(open)closePanel();else openPanel();});
  doc.body.appendChild(chip);

  panel=el('div',{id:'fb014DevPanel',hidden:''});
  var card=el('div',{id:'fb014DevCard'});
  var head=el('div',{id:'fb014DevHead'});
  head.appendChild(el('b',null,'FB-014 DEVELOPER TOOLS — DEV ONLY'));
  var bRefresh=el('button',{type:'button'},'REFRESH');
  var bPreview=el('button',{type:'button',id:'fb014DevPreview'},'PREVIEW REPORT (SYNTHETIC)');
  var bReset=el('button',{type:'button'},'RESET FB-014 TEST DATA');
  var bClose=el('button',{type:'button'},'CLOSE');
  bRefresh.addEventListener('click',refresh);
  bPreview.addEventListener('click',preview);
  bReset.addEventListener('click',resetTestData);
  bClose.addEventListener('click',closePanel);
  [bRefresh,bPreview,bReset,bClose].forEach(function(b){head.appendChild(b);});
  msg=el('p',{id:'fb014DevMsg','aria-live':'polite'});
  body=el('div',{id:'fb014DevBody'});
  card.appendChild(head);card.appendChild(msg);card.appendChild(body);
  panel.appendChild(card);
  doc.body.appendChild(panel);
  api._devOpen=openPanel;
  api._devClose=closePanel;
  api._devRefresh=refresh;
}

if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init);else init();

window.FreebuffFB014Dev={version:1,enabled:true,
  open:function(){openPanel();},close:function(){closePanel();},refresh:function(){refresh();},
  previewReport:preview,resetTestData:resetTestData,
  status:function(){return {version:1,enabled:true,panelOpen:open,chipPresent:!!chip};}};
})();
