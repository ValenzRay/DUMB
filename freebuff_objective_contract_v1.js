/* FB-011B global objective completion contract + validation v1.
 * Sublevel-independent, DOM-free, storage-free. Load BEFORE the objective
 * adapters (B1 objectives v3 / B2 objectives v4) in the gameplay window.
 *
 * Purpose (Ray's global requirement): every player-facing objective must have
 * an explicitly defined, achievable gameplay completion condition bound to an
 * authoritative event or state. Assignment alone is not a completion path.
 *
 * Contract shape registered per stable objective id:
 *   {
 *     completion:{ kind:'event'|'condition', event:'...' },      // plain objective
 *     completion:{ kind:'steps' },                               // multi-step parent
 *     steps:{ '<stepId>':{ kind:'event'|'condition', event:'...' } },
 *     future:true|false,   // true = documented hook for content not implemented yet
 *     notes:'...'
 *   }
 * A binding without a non-empty event/condition description is invalid, and
 * any registered objective without a contract is reported as missing.
 *
 * Validation:
 *   FreebuffObjectiveContract.validateEngine(engine,{warn:true,source:'...'})
 *     -> {ok, registered, missing:[ids], invalid:[details], futureHooks:[...],
 *         contracts, source, at}
 *   - Checks every registered objective definition in the engine (including
 *     required sub-objective step bindings).
 *   - Missing/invalid contracts are collected in the report. With warn:true a
 *     single console.warn is issued for developers. Nothing is shown to the
 *     player during gameplay (no DOM, no HUD, no player-facing text).
 *   - Future hooks are listed separately and do not mark the report failed:
 *     they document the required hook for unfinished content without
 *     fabricating completion events.
 *   report() -> last validation report, registry() -> contract snapshot.
 *
 * API: register(id,contract), registerMany(map), unregister(id), get(id),
 *      validateEngine(engine,opts), report(), registry(), version.
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffObjectiveContract&&win.FreebuffObjectiveContract.version>=1)return;
var VERSION=1;
var contracts={},lastReport=null;

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function nonEmpty(v){return typeof v==='string'&&v.replace(/\s+/g,' ').trim().length>0;}
function clone(v){return v===undefined?undefined:JSON.parse(JSON.stringify(v));}
function validBinding(b){
  if(!isObj(b))return false;
  if(b.kind==='event')return nonEmpty(b.event);
  if(b.kind==='condition')return nonEmpty(b.condition);
  return false;
}
function normalizeContract(c){
  if(!isObj(c))throw Error('FB-011B contract: contract must be an object');
  var out={future:!!c.future,notes:typeof c.notes==='string'?c.notes:'',completion:null,steps:{}};
  if(isObj(c.completion))out.completion={kind:c.completion.kind};
  if(out.completion){
    if(out.completion.kind==='event')out.completion.event=c.completion.event;
    else if(out.completion.kind==='condition')out.completion.condition=c.completion.condition;
    else if(out.completion.kind==='steps')out.completion.kind='steps';
  }
  if(isObj(c.steps)){
    for(var sid in c.steps){
      if(!Object.prototype.hasOwnProperty.call(c.steps,sid))continue;
      var b=c.steps[sid]||{};
      out.steps[sid]={kind:b.kind,future:!!b.future,event:b.event,condition:b.condition,notes:typeof b.notes==='string'?b.notes:''};
    }
  }
  return out;
}
function register(id,contract){
  if(!nonEmpty(id))return {ok:false,reason:'invalid-id'};
  contracts[id]=normalizeContract(contract);
  return {ok:true,id:id};
}
function registerMany(map){
  var out=[];
  if(!isObj(map))return {ok:false,reason:'not-a-map'};
  for(var id in map){if(Object.prototype.hasOwnProperty.call(map,id))out.push(register(id,map[id]));}
  return {ok:true,registered:out};
}
function unregister(id){if(contracts[id]){delete contracts[id];return {ok:true,id:id};}return {ok:false,reason:'unknown-contract'};}
function get(id){return contracts[id]?clone(contracts[id]):null;}
function registry(){return clone(contracts);}

function validateEngine(engine,opts){
  opts=opts||{};
  var at=Date.now(),source=typeof opts.source==='string'?opts.source:'objective-contract-v1';
  var ids=[],missing=[],invalid=[],futureHooks=[],missingSteps=[];
  try{
    var st=engine&&typeof engine.status==='function'?engine.status():null;
    if(st&&Array.isArray(st.registeredIds))ids=st.registeredIds.slice();
  }catch(e){invalid.push({id:'engine',reason:'status-error: '+String(e&&e.message||e)});}
  for(var i=0;i<ids.length;i++){
    var id=ids[i];
    var c=contracts[id];
    if(!c){missing.push(id);continue;}
    var def=null;try{def=engine.getDefinition(id);}catch(e){def=null;}
    var steps=def&&Array.isArray(def.steps)?def.steps:[];
    if(steps.length){
      if(!c.completion||c.completion.kind!=='steps'){
        invalid.push({id:id,reason:'multi-step objective needs completion.kind="steps"'});
      }
      for(var s=0;s<steps.length;s++){
        var step=steps[s];if(!step||step.optional)continue;
        var sb=c.steps&&c.steps[step.id];
        if(!sb){missingSteps.push(id+'.'+step.id);continue;}
        if(!validBinding(sb)){invalid.push({id:id+'.'+step.id,reason:'step lacks event/condition binding'});}
        if(sb.future||c.future)futureHooks.push({objectiveId:id,stepId:step.id,binding:sb.event||sb.condition||'',status:'documented-future-hook',notes:sb.notes||c.notes||''});
      }
      if(c.future&&!steps.length)futureHooks.push({objectiveId:id,binding:c.completion&&(c.completion.event||c.completion.condition)||'',status:'documented-future-hook',notes:c.notes||''});
    }else{
      if(!c.completion||!validBinding(c.completion)){
        invalid.push({id:id,reason:'objective lacks completion event/condition binding'});
      }else if(c.completion.future||c.future){
        futureHooks.push({objectiveId:id,binding:c.completion.event||c.completion.condition||'',status:'documented-future-hook',notes:c.notes||''});
      }
    }
  }
  var ok=missing.length===0&&missingSteps.length===0&&invalid.length===0;
  var report={ok:ok,registered:ids.length,missing:missing,missingSteps:missingSteps,invalid:invalid,futureHooks:futureHooks,
    contracts:Object.keys(contracts).length,source:source,at:at};
  lastReport=report;
  if(opts.warn!==false&&!ok){
    try{
      if(win.console&&typeof win.console.warn==='function'){
        win.console.warn('[FB-011B objective contract] validation failed ('+source+'): '+JSON.stringify({missing:report.missing,missingSteps:report.missingSteps,invalid:report.invalid}));
      }
    }catch(e){}
  }
  return report;
}
function report(){return lastReport?clone(lastReport):null;}

win.FreebuffObjectiveContract={
  version:VERSION,register:register,registerMany:registerMany,unregister:unregister,get:get,
  validateEngine:validateEngine,report:report,registry:registry,bindingValid:validBinding
};
})();
