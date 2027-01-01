/* FB-015 campaign page extension v1 (D.U.M.B. global audio infrastructure).
 *
 * Loaded by playtest_freebuff_campaign_audio_v1.html AFTER the approved chain
 * (save engine, campaign manager, page v3/v4/v5, stats/achievements, dossier
 * audio/renderer, page v7, FB-014 devtools). Nothing in those files is edited.
 *
 * Access modes (URL query, documented on the gate page):
 *   (none)             normal campaign with the FB-015 audio manager + adapters
 *   ?fb015=diag        + developer audio diagnostics overlay (disabled by default)
 *   ?fb015=acoustic    + developer acoustic test mode inside B1 (real geometry)
 *   ?fb015=baseline    approved audio only (no manager/adapters) + audio probe,
 *                      for baseline-vs-optimized comparison.
 *
 * Injection: the FB-015 sources are preloaded once (same origin) and evaluated
 * synchronously inside each gameplay window the moment it is detected, so:
 *   - B2 gets the shared-context wrapper before the first user gesture;
 *   - B1 gets the manager/adapter before startAmbience() runs (and migrates an
 *     already-running approved ambience if injected late);
 *   - each window is injected once (window.__fb015Injected); a persistent
 *     lightweight scan covers B1->B2 transitions, checkpoint reloads and
 *     returns to the menu.
 * Any injection/audio error is recorded and never blocks gameplay.
 *
 * Public: window.FreebuffFB015 {version, mode, status(), snapshot(), report(),
 *   activeWindow(), manager(), adapter(), injectNow(), errors,
 *   diagnostics (dev modes: show/hide/refresh/report/copy/status),
 *   acoustic() (acoustic mode), benchmark: FreebuffFB015Benchmark}
 */
(function(){
'use strict';
if(window.FreebuffFB015&&window.FreebuffFB015.version>=1)return;
var doc=document;
var MODES=['normal','diag','acoustic','baseline'];
var mode='normal';
try{
  var m=/[?&]fb015=([a-z]+)/i.exec(String(location.search||''));
  if(m){var v=String(m[1]).toLowerCase();if(v==='dev'||v==='diagnostics')v='diag';if(v==='test')v='acoustic';if(MODES.indexOf(v)>=0)mode=v;}
}catch(e){}
var DEV=(mode==='diag'||mode==='acoustic');
var ERRORS=[];
function logErr(where,e){var msg=String(e&&e.message||e);ERRORS.push({at:Date.now(),where:where,message:msg});if(ERRORS.length>30)ERRORS.shift();try{console.warn('[FB-015] '+where+': '+msg);}catch(_){}}

// ---- preload FB-015 sources once (small classic scripts, same origin) ------
var FILES={manager:'freebuff_audio_manager_v1.js',probe:'freebuff_audio_probe_v1.js',b1:'freebuff_audio_adapter_b1_v1.js',b2:'freebuff_audio_adapter_b2_v1.js',acoustic:'freebuff_fb015_acoustic_test_v1.js'};
var SOURCES={},PRELOAD_ERRORS={};
function preload(file){
  try{
    var x=new XMLHttpRequest();x.open('GET',file,false);x.send(null);
    if(x.status===200||x.status===0)return x.responseText;
    PRELOAD_ERRORS[file]='HTTP '+x.status;
  }catch(e){PRELOAD_ERRORS[file]=String(e&&e.message||e);}
  return null;
}
Object.keys(FILES).forEach(function(k){SOURCES[k]=preload(FILES[k]);});

// ---- gameplay window detection + injection ---------------------------------
var windows=[]; // {win,role,mode,at}
function eachWindow(fn){
  try{
    var stage=doc.getElementById('stage');
    if(!stage)return;
    var list=[];
    try{if(stage.contentWindow)list.push(stage.contentWindow);}catch(e){}
    try{
      var sd=stage.contentDocument;
      if(sd){
        var g=sd.getElementById('game');
        if(g&&g.contentWindow)list.push(g.contentWindow);
        var ifr=sd.querySelectorAll('iframe');
        for(var i=0;i<ifr.length;i++){if(ifr[i].contentWindow&&list.indexOf(ifr[i].contentWindow)<0)list.push(ifr[i].contentWindow);}
      }
    }catch(e){}
    list.forEach(function(w){try{fn(w);}catch(e){}});
  }catch(e){}
}
function docComplete(w){try{return w.document&&w.document.readyState==='complete';}catch(e){return false;}}
function detectRole(w){
  try{
    if(!w||w===window||!w.document)return null;
    if(!docComplete(w)||w.location.pathname.includes('/wing/'))return null;
    if(w.DUMB_GAME&&typeof w.tileAt==='function')return 'B1';
    if(w.FreebuffB1Save&&w.FreebuffAgentHost&&w.DUMB_GAME)return 'B1';
    var path='';try{path=String(w.location.pathname||'');}catch(e){}
    if(/playtest_b2_scientist_v81_scene\.html/.test(path))return 'B2';
    if(w.FreebuffB2Save||w.FreebuffB2Objectives||w.FreebuffCampaignB2Entry||(w.B2Acoustics&&w.FreebuffAgentHost))return 'B2';
  }catch(e){}
  return null;
}
function evalIn(w,key,label){
  var src=SOURCES[key];
  if(!src){logErr('inject:'+label,PRELOAD_ERRORS[FILES[key]]||'source not preloaded');return false;}
  try{w.eval(src);return true;}catch(e){logErr('eval:'+label,e);return false;}
}
function injectInto(w,role){
  try{
    if(!w||w.__fb015Injected)return false;
    if(mode==='baseline'){
      w.__fb015Injected='baseline-'+role;
      evalIn(w,'probe','probe');
    }else{
      w.__fb015Injected='pending-'+role;
      evalIn(w,'probe','probe');
      var okM=evalIn(w,'manager','manager');
      var okA=evalIn(w,role==='B1'?'b1':'b2','adapter-'+role);
      if(mode==='acoustic'&&role==='B1')evalIn(w,'acoustic','acoustic-test');
      w.__fb015Injected=(okM&&okA?'optimized':'partial')+'-'+role;
    }
    windows=windows.filter(function(x){return x.win!==w;});
    windows.push({win:w,role:role,mode:mode,at:Date.now()});
    return true;
  }catch(e){logErr('injectInto',e);return false;}
}
function scan(){
  eachWindow(function(w){
    if(!w||w.__fb015Injected)return;
    var role=detectRole(w);
    if(role)injectInto(w,role);
  });
}
var scanTimer=0;
try{
  var stage=doc.getElementById('stage');
  if(stage)stage.addEventListener('load',function(){scan();setTimeout(scan,30);},true);
}catch(e){}
// re-evaluate at the end of the current task so the stage 'load' listener runs
// before a newly loaded B2 document receives its first user gesture.
setTimeout(scan,0);
scanTimer=setInterval(scan,250);

function liveWindows(){
  return windows.filter(function(x){
    try{return !!(x.win&&!x.win.closed&&x.win.__fb015Injected&&x.win.document&&x.win.document.readyState);}catch(e){return false;}
  });
}
function activeEntry(){
  var live=liveWindows();
  if(!live.length)return null;
  // Prefer the most recently injected gameplay window.
  var best=live[0];
  for(var i=1;i<live.length;i++)if(live[i].at>=best.at)best=live[i];
  return best;
}
function activeWindow(){var e=activeEntry();return e?e.win:null;}
function roleOfEntry(e){
  try{if(!e)return null;var p=String(e.win.__fb015Injected||'');return e.role||(p.indexOf('B1')>=0?'B1':null);}catch(err){return e?e.role:null;}
}
function probeOf(w){try{return w&&w.FreebuffAudioProbe?w.FreebuffAudioProbe.status():null;}catch(e){return null;}}
function managerOf(w){try{return w&&w.FreebuffAudioManager?w.FreebuffAudioManager.getInstance(w):null;}catch(e){return null;}}
function adapterOf(w,role){
  try{
    if(!w)return null;
    if(role==='B1'&&w.FreebuffAudioAdapterB1)return w.FreebuffAudioAdapterB1;
    if(role==='B2'&&w.FreebuffAudioAdapterB2)return w.FreebuffAudioAdapterB2;
    return w.FreebuffAudioAdapterB1||w.FreebuffAudioAdapterB2||null;
  }catch(e){return null;}
}
function snapshot(){
  var e=activeEntry();
  var out={fb:'FB-015',version:1,mode:mode,url:String(location.href),capturedAt:new Date().toISOString(),errors:ERRORS.slice(),windows:liveWindows().map(function(x){return {role:x.role,injected:String(x.win.__fb015Injected||''),probe:probeOf(x.win),hasManager:!!managerOf(x.win),hasAdapter:!!adapterOf(x.win,x.role)};})};
  if(!e){out.active=null;return out;}
  var w=e.win,m=managerOf(w),a=adapterOf(w,e.role);
  out.active={role:e.role,injected:String(w.__fb015Injected||''),probe:probeOf(w),adapter:a&&a.status?a.status():null,
    manager:m?m.diagnostics({emitters:true,assets:true}):null,
    acoustic:(mode==='acoustic'&&w.FreebuffFB015Acoustic)?true:undefined,
    b2Legacy:(function(){try{if(typeof w.B2Acoustics!=='undefined'&&w.B2Acoustics){return {sources:w.B2Acoustics.sources?w.B2Acoustics.sources.length:null};}}catch(err){}return null;})()};
  return out;
}

// ---- benchmark helper (dev measurement; no DOM, no timers until called) ----
var bench=null;
function benchmarkStart(win,ms){
  stopBenchmark();
  var w=win||activeWindow()||window;
  var dur=Math.max(500,Number(ms)||8000);
  var b={win:w,durationMs:dur,samples:[],startedAt:(w.performance&&w.performance.now?w.performance.now():Date.now()),done:false,result:null};
  bench=b;
  var raf=w.requestAnimationFrame?w.requestAnimationFrame.bind(w):function(fn){return setTimeout(fn,16);};
  var now=function(){return w.performance&&w.performance.now?w.performance.now():Date.now();};
  var last=b.startedAt;
  b.promise=new Promise(function(resolve){
    function step(t){
      if(bench!==b){resolve(b.result);return;}
      var dt=t-last;if(dt>0&&dt<2000)b.samples.push(dt);
      last=t;
      if(t-b.startedAt>=dur){b.result=benchmarkSummary(b);b.done=true;resolve(b.result);return;}
      raf(step);
    }
    raf(step);
  });
  return true;
}
function pct(sorted,p){if(!sorted.length)return 0;var i=Math.min(sorted.length-1,Math.max(0,Math.ceil(p*sorted.length)-1));return Math.round(sorted[i]*100)/100;}
function benchmarkSummary(b){
  var s=(b.samples||[]).slice().sort(function(x,y){return x-y;});
  var n=s.length,sum=0,spikes33=0,spikes50=0,long100=0;
  (b.samples||[]).forEach(function(d){sum+=d;if(d>33.4)spikes33++;if(d>50)spikes50++;if(d>100)long100++;});
  var dur=b.samples.reduce(function(a,d){return a+d;},0);
  return {frames:n,durationMs:Math.round(dur),avgFps:dur>0?Math.round(n/(dur/1000)*100)/100:0,
    avgFrameMs:n?Math.round(sum/n*100)/100:0,p50:pct(s,0.5),p95:pct(s,0.95),p99:pct(s,0.99),maxMs:s.length?Math.round(s[s.length-1]*100)/100:0,
    spikesOver33ms:spikes33,spikesOver50ms:spikes50,longFramesOver100ms:long100};
}
function stopBenchmark(){
  if(!bench)return Promise.resolve(null);
  var b=bench;bench=null;
  if(b.done)return Promise.resolve(b.result);
  b.result=benchmarkSummary(b);b.done=true;
  return Promise.resolve(b.result);
}
function benchmarkNow(){
  if(!bench)return null;
  var b=bench;
  return {done:b.done,result:b.done?b.result:benchmarkSummary(b)};
}

// ---- diagnostics overlay (ONLY in ?fb015=diag / ?fb015=acoustic) -----------
var diagOpen=false,dchip=null,dpanel=null,dbody=null,dmsg=null,dinput=null,dtimer=0;
function reportText(){
  var s=snapshot();
  var lines=['FB-015 AUDIO DIAGNOSTIC REPORT','mode='+mode+'  url='+location.href,'capturedAt='+s.capturedAt];
  var e=activeEntry();
  if(e){
    lines.push('window role='+e.role+'  injected='+e.win.__fb015Injected);
    var m=managerOf(e.win);
    if(m){lines.push(m.diagnosticReport());}
    else{lines.push('NO FB-015 MANAGER (baseline audio) — probe counters only');try{lines.push('PROBE '+JSON.stringify(probeOf(e.win)));}catch(err){}}
    var a=adapterOf(e.win,e.role);
    if(a&&a.status)lines.push('ADAPTER '+JSON.stringify(a.status()));
    try{if(e.win.FreebuffAudioProbe)lines.push('PROBE '+JSON.stringify(e.win.FreebuffAudioProbe.status()));}catch(err){}
  }else lines.push('No gameplay window detected yet.');
  if(s.errors.length){lines.push('PAGE ERRORS:');s.errors.forEach(function(x){lines.push('  '+x.where+': '+x.message);});}
  return lines.join('\n');
}
function diagCss(){
  return '#fb015DiagChip{position:fixed;z-index:70;right:max(4px,env(safe-area-inset-right,0px));top:calc(env(safe-area-inset-top,0px) + 2px);min-height:24px;padding:0 7px;border:1px dashed #8fb7c9;border-radius:2px;background:rgba(8,12,12,.86);color:#bfe0ee;font:bold 8px/24px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.12em;touch-action:manipulation;cursor:pointer}'+
    '#fb015DiagPanel{position:fixed;inset:0;z-index:75;display:flex;align-items:stretch;justify-content:center;background:rgba(2,4,5,.9);padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));box-sizing:border-box}'+
    '#fb015DiagPanel[hidden]{display:none!important}'+
    '#fb015DiagCard{display:flex;flex-direction:column;width:100%;max-width:760px;min-height:0;border:1px solid #8fb7c9;background:#060909;color:#c9d6d9;font-family:ui-monospace,Menlo,Consolas,monospace}'+
    '#fb015DiagHead{flex:none;display:flex;align-items:center;gap:5px;flex-wrap:wrap;padding:6px 8px;border-bottom:1px solid rgba(143,183,201,.5)}'+
    '#fb015DiagHead b{font-size:10px;letter-spacing:.12em;color:#bfe0ee;margin-right:auto}'+
    '#fb015DiagHead button{min-height:32px;padding:0 7px;border:1px solid rgba(143,183,201,.5);border-radius:2px;background:#0d1416;color:#dbe7ea;font:bold 9px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.06em;touch-action:manipulation;cursor:pointer}'+
    '#fb015DiagHead button:active{background:#8fb7c9;color:#08100f}'+
    '#fb015DiagMsg{margin:0;padding:3px 8px;font:9px/1.4 ui-monospace,monospace;color:#f0d79f;min-height:0}#fb015DiagMsg:empty{display:none}'+
    '#fb015DiagBody{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:6px 8px 10px}'+
    '#fb015DiagBody pre{margin:0 0 8px;padding:6px;border:1px solid rgba(143,183,201,.25);background:#0a1012;color:#c9d6d9;font:9px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}'+
    '#fb015DiagInspect{display:flex;gap:5px;margin:0 0 6px;flex-wrap:wrap}'+
    '#fb015DiagInspect input{flex:1 1 160px;min-height:30px;background:#0a1012;border:1px solid #4f6c72;color:#dbe7ea;font:10px monospace;padding:2px 5px}';
}
function el(tag,attrs,text){var e=doc.createElement(tag);if(attrs)Object.keys(attrs).forEach(function(k){e.setAttribute(k,attrs[k]);});if(text!==undefined)e.textContent=text;return e;}
function ensureDiagUi(){
  if(!DEV||dchip)return;
  try{
    var st=doc.createElement('style');st.id='fb015DiagStyle';st.textContent=diagCss();doc.head.appendChild(st);
    dchip=el('button',{id:'fb015DiagChip',type:'button',title:'FB-015 developer audio diagnostics (dev only)'},'FB-015 AUDIO');
    dchip.addEventListener('click',function(){if(diagOpen)diagHide();else diagShow();});
    doc.body.appendChild(dchip);
    dpanel=el('div',{id:'fb015DiagPanel',hidden:''});
    var card=el('div',{id:'fb015DiagCard'}),head=el('div',{id:'fb015DiagHead'});
    head.appendChild(el('b',null,'FB-015 AUDIO DIAGNOSTICS — DEV ONLY ('+mode.toUpperCase()+')'));
    var bRef=el('button',{type:'button'},'REFRESH'),bCopy=el('button',{type:'button',id:'fb015DiagCopy'},'COPY REPORT'),bDl=el('button',{type:'button'},'EXPORT .TXT'),bClose=el('button',{type:'button'},'CLOSE');
    bRef.addEventListener('click',function(){diagRefresh(true);});
    bCopy.addEventListener('click',diagCopy);
    bDl.addEventListener('click',diagDownload);
    bClose.addEventListener('click',diagHide);
    [bRef,bCopy,bDl,bClose].forEach(function(b){head.appendChild(b);});
    dmsg=el('p',{id:'fb015DiagMsg','aria-live':'polite'});
    dbody=el('div',{id:'fb015DiagBody'});
    var ins=el('div',{id:'fb015DiagInspect'});
    dinput=el('input',{type:'text',placeholder:'emitter id (e.g. b1:amb:0:computer)','aria-label':'Emitter id to inspect'});
    var bIns=el('button',{type:'button',id:'fb015DiagInspectBtn',style:'min-height:30px;padding:0 8px;border:1px solid rgba(143,183,201,.5);background:#0d1416;color:#dbe7ea;font:bold 9px monospace'},'INSPECT EMITTER');
    bIns.addEventListener('click',function(){diagInspect();});
    ins.appendChild(dinput);ins.appendChild(bIns);
    dbody.appendChild(ins);
    var live=el('pre',{id:'fb015DiagLive'},'…');dbody.appendChild(live);
    var out=el('pre',{id:'fb015DiagOut',hidden:''});dbody.appendChild(out);
    card.appendChild(head);card.appendChild(dmsg);card.appendChild(dbody);
    dpanel.appendChild(card);doc.body.appendChild(dpanel);
  }catch(e){logErr('diag-ui',e);}
}
function diagShow(){
  ensureDiagUi();if(!dpanel)return;
  diagOpen=true;dpanel.hidden=false;diagRefresh(true);diagStart();
}
function diagHide(){diagOpen=false;if(dpanel)dpanel.hidden=true;diagStop();}
function diagStart(){if(!dtimer)dtimer=setInterval(function(){diagRefresh(false);},700);}
function diagStop(){if(dtimer){clearInterval(dtimer);dtimer=0;}}
function diagRefresh(force){
  if(!diagOpen||!dbody)return;
  try{
    var s=snapshot(),e=s.active,lines=[];
    if(!e){lines.push('No gameplay window detected yet.');}
    else{
      lines.push('window='+e.role+'  injected='+e.injected+'  ctx='+(e.manager?e.manager.context.state:'n/a (baseline)'));
      if(e.manager){
        var d=e.manager;
        lines.push('emitters total='+d.emitters.total+' audible='+d.emitters.audible+' virtualized='+d.emitters.virtualized+' occluded='+d.emitters.occluded);
        lines.push('voices oneShot='+d.voices.oneShots+' loops='+d.voices.loops+' dialogue='+d.voices.dialogue+' music='+d.voices.music+' (peak oneShot='+d.voices.peak.oneShots+' loops='+d.voices.peak.loops+')');
        lines.push('sources active='+d.sources.active+' loopsActive='+d.sources.loopsActive+' peak='+d.sources.peak+'  nodes filters='+d.nodes.activeFilters+' panners='+d.nodes.activePanners);
        lines.push('assets cached='+d.assets.cached+'/'+d.assets.max+' loading='+d.assets.loading+'  update avg='+d.update.avgMs+'ms max='+d.update.maxMs+'ms ticks='+d.update.ticks+' occQueries='+d.occlusion.queries);
        lines.push('vol master='+d.categories.master+' music='+d.categories.music+' dialogue='+d.categories.dialogue+' sfx='+d.categories.sfx+' ambience(sub)='+d.categories.subcategories.ambience+' duck='+JSON.stringify(d.ducks.factors));
        lines.push('lifecycle ctxState='+d.lifecycle.contextState+' unlocked='+d.lifecycle.unlocked+' hidden='+d.lifecycle.hidden+' paused='+d.lifecycle.paused+' needsGesture='+d.lifecycle.needsGesture+' interrupted='+d.lifecycle.interrupted);
        lines.push('occlusion walls='+d.occlusion.hasWallQuery+' doors='+d.occlusion.hasDoorQuery+' doorRev='+d.occlusion.doorRevision+'  hints top='+d.hints.top+' compat mixerHooked='+d.compat.mixerHooked+' connectReinstalls='+d.compat.connectReinstalls);
        lines.push('priorities '+JSON.stringify(d.priorities)+'  banks='+d.banks.length+'  errors='+d.errorCount);
        if(d.errors&&d.errors.length)d.errors.slice(-3).forEach(function(x){lines.push('  err #'+x.n+' '+x.where+': '+x.message);});
        lines.push('nearest emitters:');
        (d.emitters.list||[]).slice(0,6).forEach(function(x){lines.push('  '+x.id+' ['+x.state+'] d='+x.dist+'m g='+x.gainCurrent+'/'+x.gainTarget+' pan='+x.pan+' occ='+(x.occlusion?x.occlusion.cls+' '+x.occlusion.gain+'/'+x.occlusion.cutoff+'Hz':'-')+' prio='+x.priority);});
      }
      if(e.probe){var p=e.probe;lines.push('probe(ctx since inject) contexts='+p.contextsCreated+' sources started='+p.sourcesStarted+' ended='+p.sourcesEnded+' active='+p.sourcesActive+' peak='+p.sourcesPeak+' loopsActive='+p.loopsActive+' loopsPeak='+p.loopsPeak);}
    }
    if(s.errors.length)lines.push('page errors: '+s.errors.length+' (see report)');
    var live=doc.getElementById('fb015DiagLive');if(live)live.textContent=lines.join('\n');
    if(force){var o=doc.getElementById('fb015DiagOut');if(o&&!o.__keepHidden)o.hidden=true;}
  }catch(err){}
}
function diagInspect(){
  try{
    var id=(dinput&&dinput.value||'').trim();
    var w=activeWindow(),e=activeEntry(),m=managerOf(w);var out=doc.getElementById('fb015DiagOut');
    if(!out)return;
    out.hidden=false;out.__keepHidden=true;
    if(!m){out.textContent='No FB-015 manager in the active window (baseline mode or no gameplay window).';return;}
    if(!id){out.textContent='Enter an emitter id. Known ids:\n'+(m.diagnostics({emitters:true}).emitters.list||[]).map(function(x){return x.id;}).join('\n');return;}
    var info=m.inspectEmitter(id);
    out.textContent=info?('EMITTER '+id+'\n'+JSON.stringify(info,null,1)):('Emitter "'+id+'" not found. Use a blank INSPECT to list known emitter ids.');
  }catch(err){if(dmsg)dmsg.textContent='Inspect error: '+String(err&&err.message||err);}
}
function diagCopy(){
  var txt=reportText();
  try{
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(txt).then(function(){if(dmsg)dmsg.textContent='Diagnostic report copied ('+txt.length+' chars).';},function(){fallbackCopy(txt);});return;}
  }catch(e){}
  fallbackCopy(txt);
  function fallbackCopy(t){
    try{
      var ta=doc.createElement('textarea');ta.value=t;ta.style.cssText='position:fixed;left:-999px;top:0';doc.body.appendChild(ta);ta.select();
      var ok=doc.execCommand&&doc.execCommand('copy');doc.body.removeChild(ta);
      if(dmsg)dmsg.textContent=ok?'Diagnostic report copied.':'Copy unavailable — use EXPORT .TXT.';
    }catch(e2){if(dmsg)dmsg.textContent='Copy unavailable — use EXPORT .TXT.';}
  }
}
function diagDownload(){
  try{
    var txt=reportText(),blob=new Blob([txt],{type:'text/plain'}),url=URL.createObjectURL(blob);
    var a=doc.createElement('a');a.href=url;a.download='fb015_audio_diagnostics_'+mode+'_'+Date.now()+'.txt';doc.body.appendChild(a);a.click();
    setTimeout(function(){try{doc.body.removeChild(a);URL.revokeObjectURL(url);}catch(e){}},400);
    if(dmsg)dmsg.textContent='Diagnostic report exported.';
  }catch(e){if(dmsg)dmsg.textContent='Export failed: '+String(e&&e.message||e);}
}

var diagApi=DEV?{
  show:diagShow,hide:diagHide,refresh:function(){diagRefresh(true);},report:reportText,copy:diagCopy,download:diagDownload,
  inspect:function(id){if(dinput){dinput.value=id||'';}diagShow();if(id)diagInspect();return true;},
  status:function(){return {version:1,enabled:true,open:diagOpen,chip:!!dchip,panel:!!dpanel,mode:mode};}
}:{
  // Disabled by default: no DOM, no timers; calls are refused except report text.
  show:function(){return false;},hide:function(){return false;},refresh:function(){return false;},copy:function(){return false;},download:function(){return false;},inspect:function(){return false;},
  report:function(){return reportText();},status:function(){return {version:1,enabled:false,open:false,chip:false,panel:false,mode:mode};}
};

window.FreebuffFB015Benchmark={
  version:1,
  start:function(win,ms){return benchmarkStart(win,ms);},
  stop:function(){return stopBenchmark();},
  now:benchmarkNow,
  // convenience: start, wait, stop in the active gameplay window
  run:function(ms,win){
    return new Promise(function(resolve){
      if(!benchmarkStart(win,ms)){resolve(null);return;}
      var b=bench;
      var poll=setInterval(function(){
        if(!b||b.done){clearInterval(poll);resolve(b&&b.result?b.result:(benchmarkNow()&&benchmarkNow().result)||null);}
      },100);
    });
  }
};

window.FreebuffFB015={
  version:1,mode:mode,dev:DEV,errors:ERRORS,
  status:function(){
    return {version:1,mode:mode,dev:DEV,errors:ERRORS.slice(),preloadErrors:Object.keys(PRELOAD_ERRORS).length?PRELOAD_ERRORS:null,
      windows:liveWindows().map(function(x){return {role:x.role,injected:String(x.win.__fb015Injected||''),hasManager:!!managerOf(x.win)};}),overlay:diagOpen};
  },
  snapshot:snapshot,report:reportText,activeWindow:activeWindow,
  manager:function(){return managerOf(activeWindow());},
  adapter:function(){var e=activeEntry();return e?adapterOf(e.win,e.role):null;},
  injectNow:function(){scan();return true;},
  probe:function(){return probeOf(activeWindow());},
  diagnostics:diagApi,
  acoustic:function(){if(mode!=='acoustic')return null;try{var w=activeWindow();return w&&w.FreebuffFB015Acoustic?w.FreebuffFB015Acoustic:null;}catch(e){return null;}}
};

// In ?fb015=diag build only the small FB-015 AUDIO chip; the diagnostics panel
// opens when the developer taps it (it never covers the gate or gameplay by
// itself). ?fb015=acoustic uses its own in-game acoustic test panel.
if(mode==='diag'){
  function bootDiag(){try{ensureDiagUi();}catch(e){logErr('bootDiag',e);}}
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',bootDiag);else bootDiag();
}
})();
