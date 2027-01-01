/* FB-017B campaign stabilization page helper v1 (playtest-only).
 *
 * Adds the lightweight opt-in diagnostics panel (?fb017b=diag) and a public
 * status bridge. No UI is created and no gameplay state is touched unless the
 * URL carries ?fb017b=diag. Loaded only by playtest_freebuff_campaign_fb017_v2.html
 * after the FB-017 page module.
 *
 * Public: window.FreebuffFB017B {version, release, diagEnabled(), status(),
 *   setDiag(on), errorCount()}.
 */
(function(){
'use strict';
if(window.FreebuffFB017B&&window.FreebuffFB017B.version>=1)return;
var RELEASE='FB017.2.0';
var enabled=false,el=null,timer=0,errors=[];
window.__fb017bDiag=false;
function flag(){
  try{return /[?&]fb017b=diag(?:&|$)/i.test(String(location.search||''));}catch(e){return false;}
}
function collect(){
  try{if(window.FreebuffFB017BShell&&typeof window.FreebuffFB017BShell.diagnostics==='function')return window.FreebuffFB017BShell.diagnostics();}catch(e){}
  return {release:RELEASE};
}
function lines(){
  var d=collect(),out=[];
  out.push(RELEASE+'  mode='+String(d.mode||'?')+'  level='+String(d.activeSublevel||'-')+'  starting='+!!d.starting);
  var save=d.save||{};
  out.push('save: difficulty='+String(save.difficulty||'-')+' checkpoint='+String((save.checkpoint&&save.checkpoint.id)||save.checkpointId||'-')+'  restored='+String(d.restored===undefined?'-':d.restored));
  if(d.entry)out.push('entry: v'+String(d.entry.version||'?')+' ready='+!!d.entry.ready+' attempts='+String(d.entry.attempts||0)+' overlay='+(d.entry.overlayHidden?'hidden':'visible')+' gesture='+!!d.entry.gestureSeen+' err='+String(d.entry.lastError||d.entry.hardError||'-'));
  if(d.audio)out.push('audio: ctx='+String(d.audio.ctx)+' paused='+!!d.audio.paused+' hidden='+!!d.audio.hidden+' contexts='+String(d.audio.contextsCreated===null?'-':d.audio.contextsCreated)+' errors='+String(d.audio.errors===null?'-':d.audio.errors));
  if(d.stability)out.push('stability: tracked='+String(d.stability.contextsTracked)+' states='+(d.stability.contextStates||[]).join(',')+' gestures='+String(d.stability.gestures)+' resumeFail='+String(d.stability.resumeFail));
  if(d.fb015)out.push('fb015: injected='+String(d.fb015.injected||'-'));
  if(d.scientist)out.push('scientist: state='+String(d.scientist.state||'-')+' guide='+String(d.scientist.guide||'-')+' locked='+!!d.scientist.locked+' fallback='+!!(d.scientist.recovery&&d.scientist.recovery.audioFallback)+' recoveries='+String((d.scientist.recovery&&d.scientist.recovery.recoveries)||0));
  if(d.entities)out.push('entities: patient='+(d.entities.patient?String(d.entities.patient.state)+' hp'+String(d.entities.patient.hp):'none'));
  var errs=(d.errors||[]).concat(errors);
  out.push('init errors: '+errs.length+(errs.length?'  last='+String(errs[errs.length-1]):'')+'  lastError='+String(d.lastError||'-'));
  return out;
}
function ensure(){
  if(!enabled)return;
  if(!el){
    el=document.createElement('pre');
    el.id='fb017bDiag';
    el.setAttribute('aria-hidden','true');
    el.style.cssText='position:fixed;left:6px;bottom:6px;z-index:9999;margin:0;padding:5px 7px;max-width:min(94vw,560px);white-space:pre-wrap;word-break:break-word;pointer-events:none;opacity:.86;border-radius:2px;background:rgba(6,10,12,.82);color:#cfe2e6;font:9px/1.35 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.01em';
    (document.body||document.documentElement).appendChild(el);
  }
  el.textContent=lines().join('\n');
}
function setDiag(on){
  enabled=!!on;window.__fb017bDiag=enabled;
  if(timer){try{clearInterval(timer);}catch(e){}timer=0;}
  if(!enabled){if(el&&el.parentNode)el.parentNode.removeChild(el);el=null;return false;}
  ensure();timer=setInterval(ensure,1000);
  return true;
}
window.addEventListener('error',function(ev){try{if(errors.length<20)errors.push(String(ev&&ev.message||'error'));}catch(e){}});
setDiag(flag());
window.FreebuffFB017B={version:1,release:RELEASE,diagEnabled:function(){return enabled;},status:function(){return collect();},diagLines:function(){return lines();},setDiag:setDiag,errorCount:function(){return errors.length+((collect().errors||[]).length);}};
})();
