/* FB-010 Freebuff reusable global objective engine v1.
 * Sublevel-independent objective tracking and progression. No B2 code, no DOM,
 * no storage: gameplay systems stay authoritative and call the documented
 * methods below (or a floor adapter does it for them).
 *
 * Concept
 *   An objective is registered once with a stable, namespaced id
 *   ("<sublevel>.<name>", for example "b2.investigate-facility").
 *   State per objective: discovered -> active -> completed.
 *     - discovered: Frank has learned about it. Undiscovered objectives are
 *       hidden from every player-facing query.
 *     - active: discovered, not completed and every prerequisite is completed.
 *       Only active objectives are listed in the PRIMARY / OPTIONAL sections.
 *     - completed: the objective's gameplay condition or every required
 *       sub-objective is satisfied. Completion is final until a checkpoint
 *       restore or reset() replaces the state.
 *   A discovered objective whose prerequisites are not yet complete stays
 *   pending (hidden, no notification) and activates automatically when its
 *   prerequisites complete.
 *
 * API (window.FreebuffObjectives):
 *   createObjectiveEngine(options) -> engine
 *     engine.registerObjective(def) / registerObjectives(defs)
 *     engine.setCondition(objectiveId, fn)      deterministic completion condition
 *     engine.evaluate(objectiveId, facts)        run the registered condition
 *     engine.discover(objectiveId)               safe to repeat
 *     engine.updateSubObjective(id, stepId, done=true)  safe to repeat
 *     engine.complete(objectiveId, meta)         safe to repeat
 *     engine.refreshAvailability()
 *     engine.isPrerequisitesSatisfied(objectiveId) -> {ok, satisfied, missing}
 *     engine.isDiscovered/isActive/isCompleted/has/getDefinition/getObjective/getState
 *     engine.list({sublevel, includeUndiscovered})
 *     engine.getVisible(sublevel) -> {primary, optional, completed}
 *     engine.exportState() / engine.importState(snapshot) / engine.reset()
 *     engine.on(type, fn) -> unsubscribe
 *         types: change, discovered, activated, step, completed, notification,
 *                restore, reset
 *     engine.onNotification(fn) -> unsubscribe   same as on('notification', fn)
 *     engine.setSoundHook(fn|null)               optional audio hook, default none
 *     engine.setMapPoiHook(fn|null)              optional map association hook
 *     engine.status()
 *
 * Objective definition
 *   { id:'b2.example', sublevel:'B2', kind:'primary'|'optional',
 *     title:'...', description:'...', prerequisites:['b2.other'],
 *     steps:[{id:'step-a', title:'...'}, {id:'step-b', title:'...', optional:true}],
 *     condition:function(facts){ return true|false } }
 *   Steps are required unless optional:true. The parent completes only when
 *   every required step is done; steps may complete in any order. An objective
 *   without steps completes through complete() or a registered condition.
 *   complete() from an explicit gameplay event does not require step flags.
 *
 * Notifications
 *   Emitted once per real state transition, never for repeated calls, never by
 *   query methods, importState() or restore:
 *     { kind:'new'|'optional'|'updated'|'complete',
 *       category:'NEW OBJECTIVE'|'OPTIONAL OBJECTIVE'|'OBJECTIVE UPDATED'|'OBJECTIVE COMPLETE',
 *       objectiveId, title, at }
 *   No sound is played here. setSoundHook(fn) receives the same event object.
 *
 * State document (schema DUMB-OBJECTIVES v1)
 *   { schema:'DUMB-OBJECTIVES', schemaVersion:1,
 *     objectives:{ "<id>":{discovered:true, active:bool, completed:bool,
 *                          steps:{"<stepId>":bool}} } }
 *   Only discovered objectives are stored. Entries for objective ids that are
 *   not registered in the current session are preserved and exported again
 *   (future sublevels / campaign history). importState() replaces the whole
 *   state from the snapshot, so objectives discovered or completed after the
 *   snapshot disappear when it is restored.
 */
(function(root){
'use strict';
if(root.FreebuffObjectives)return;
var ENGINE='FreebuffObjectives',ENGINE_VERSION=1,SCHEMA='DUMB-OBJECTIVES',SCHEMA_VERSION=1;
var KINDS=['primary','optional'];
var CATEGORY={new:'NEW OBJECTIVE',optional:'OPTIONAL OBJECTIVE',updated:'OBJECTIVE UPDATED',complete:'OBJECTIVE COMPLETE'};

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function clone(v){return v===undefined?undefined:JSON.parse(JSON.stringify(v));}
function unique(list){var out=[],seen={};for(var i=0;i<list.length;i++){var v=list[i];if(!seen[v]){seen[v]=1;out.push(v);}}return out;}

function normalizeDefinition(def){
  if(!isObj(def))throw Error('FB-010 objectives: definition must be an object');
  if(typeof def.id!=='string'||!def.id)throw Error('FB-010 objectives: definition needs a stable id');
  if(typeof def.sublevel!=='string'||!def.sublevel)throw Error('FB-010 objectives: '+def.id+' needs a sublevel');
  var prefix=def.sublevel.toLowerCase()+'.';
  if(def.id.indexOf(prefix)!==0)throw Error('FB-010 objectives: id "'+def.id+'" must start with "'+prefix+'" so sublevel ids cannot collide');
  if(typeof def.title!=='string'||!def.title)throw Error('FB-010 objectives: '+def.id+' needs a title');
  var kind=def.kind===undefined?'primary':def.kind;
  if(KINDS.indexOf(kind)<0)throw Error('FB-010 objectives: '+def.id+' kind must be primary or optional');
  var prerequisites=Array.isArray(def.prerequisites)?unique(def.prerequisites.map(String)):[];
  if(prerequisites.indexOf(def.id)>=0)throw Error('FB-010 objectives: '+def.id+' cannot require itself');
  var steps=[],stepIds={};
  if(def.steps!==undefined){
    if(!Array.isArray(def.steps))throw Error('FB-010 objectives: '+def.id+' steps must be a list');
    for(var i=0;i<def.steps.length;i++){
      var s=def.steps[i];
      if(typeof s==='string')s={id:s,title:s};
      if(!isObj(s)||typeof s.id!=='string'||!s.id)throw Error('FB-010 objectives: '+def.id+' has an invalid step');
      if(stepIds[s.id])throw Error('FB-010 objectives: '+def.id+' has duplicate step '+s.id);
      stepIds[s.id]=1;
      steps.push({id:s.id,title:typeof s.title==='string'&&s.title?s.title:s.id,optional:!!s.optional});
    }
  }
  return {
    id:def.id,sublevel:def.sublevel,kind:kind,title:def.title,
    description:typeof def.description==='string'?def.description:'',
    prerequisites:prerequisites,steps:steps,
    condition:typeof def.condition==='function'?def.condition:null,
    order:0
  };
}

function createObjectiveEngine(options){
  options=options||{};
  var defs={},order=[],state={},preserved={},conditions={},listeners={};
  var soundHook=null,mapPoiHook=null;
  var now=typeof options.now==='function'?options.now:function(){return Date.now();};
  var lastError=null;

  function emit(type,payload){
    var list=listeners[type];if(!list||!list.length)return;
    var copy=list.slice();
    for(var i=0;i<copy.length;i++){try{copy[i](payload);}catch(e){lastError='listener '+type+': '+e.message;}}
  }
  function changed(){emit('change',{type:'change'});}
  function notify(kind,def){
    var n={kind:kind,category:CATEGORY[kind],objectiveId:def.id,title:def.title,at:now()};
    emit('notification',n);
    if(soundHook){try{soundHook(n);}catch(e){lastError='sound hook: '+e.message;}}
    return n;
  }
  function ensure(id){
    if(!state[id])state[id]={discovered:false,active:false,completed:false,steps:{}};
    return state[id];
  }
  function defOrThrow(id){
    var d=defs[id];if(!d)throw Error('FB-010 objectives: unknown objective "'+id+'"');return d;
  }
  function missingPrerequisites(def){
    var missing=[];
    for(var i=0;i<def.prerequisites.length;i++){
      var p=def.prerequisites[i],ps=state[p];
      if(!ps||!ps.completed)missing.push(p);
    }
    return missing;
  }
  function requiredStepsDone(def,st){
    for(var i=0;i<def.steps.length;i++){
      var s=def.steps[i];
      if(s.optional)continue;
      if(!st.steps||!st.steps[s.id])return false;
    }
    return true;
  }
  function hasRequiredSteps(def){
    for(var i=0;i<def.steps.length;i++)if(!def.steps[i].optional)return true;
    return false;
  }

  // Activates discovered objectives whose prerequisites are now complete.
  // Notifications are emitted unless silent (restore).
  function refreshActive(silent){
    var activated=[];
    for(var i=0;i<order.length;i++){
      var def=defs[order[i]],st=state[def.id];
      if(!st||!st.discovered||st.completed)continue;
      var ready=missingPrerequisites(def).length===0;
      if(ready&&!st.active){
        st.active=true;activated.push(def.id);
        if(!silent){emit('activated',{objectiveId:def.id,title:def.title,kind:def.kind});notify(def.kind==='optional'?'optional':'new',def);}
      }else if(!ready&&st.active){st.active=false;}
    }
    return activated;
  }

  function registerObjective(def){
    var norm=normalizeDefinition(def);
    var existing=defs[norm.id];
    if(existing){
      // Identical re-registration is safe; a conflicting definition is an error.
      var a=JSON.stringify({s:existing.sublevel,k:existing.kind,t:existing.title,d:existing.description,p:existing.prerequisites,st:existing.steps});
      var b=JSON.stringify({s:norm.sublevel,k:norm.kind,t:norm.title,d:norm.description,p:norm.prerequisites,st:norm.steps});
      if(a!==b)throw Error('FB-010 objectives: objective "'+norm.id+'" is already registered with a different definition');
      return {ok:true,id:norm.id,already:true};
    }
    norm.order=order.length;
    defs[norm.id]=norm;order.push(norm.id);
    if(norm.condition)conditions[norm.id]=norm.condition;
    // A preserved entry from a saved campaign (future sublevel) is adopted silently.
    if(preserved[norm.id]){
      var rec=preserved[norm.id];delete preserved[norm.id];
      state[norm.id]=normalizeRecord(norm,rec);
      var st=state[norm.id];
      st.active=!!(st.discovered&&!st.completed&&missingPrerequisites(norm).length===0);
    }
    return {ok:true,id:norm.id,already:false};
  }
  function registerObjectives(defsList){
    if(!Array.isArray(defsList))return {ok:false,reason:'not-a-list'};
    var out=[];for(var i=0;i<defsList.length;i++)out.push(registerObjective(defsList[i]));
    return {ok:true,registered:out};
  }
  function normalizeRecord(def,rec){
    var st={discovered:!!(rec&&rec.discovered),active:false,completed:!!(rec&&rec.completed),steps:{}};
    if(st.completed)st.discovered=true;
    var srcSteps=rec&&isObj(rec.steps)?rec.steps:{};
    for(var i=0;i<def.steps.length;i++){
      var id=def.steps[i].id;st.steps[id]=!!srcSteps[id];
    }
    return st;
  }

  function setCondition(id,fn){
    defOrThrow(id);
    if(fn===null||fn===undefined){delete conditions[id];return {ok:true,id,cleared:true};}
    if(typeof fn!=='function')return {ok:false,reason:'not-a-function'};
    conditions[id]=fn;return {ok:true,id};
  }
  function evaluate(id,facts){
    var def=defOrThrow(id),st=state[id];
    if(st&&st.completed)return {ok:true,id,completed:true,changed:false};
    var fn=conditions[id];if(typeof fn!=='function')return {ok:true,id,completed:false,changed:false,reason:'no-condition'};
    var result=false;try{result=!!fn(facts||{});}catch(e){lastError='condition '+id+': '+e.message;return {ok:false,id,completed:false,changed:false,reason:'condition-error'};}
    if(!result)return {ok:true,id,completed:false,changed:false};
    var r=complete(id,{source:'condition'});return {ok:true,id,completed:true,changed:r.changed};
  }
  function evaluateAll(facts){
    var out=[];for(var i=0;i<order.length;i++)out.push(evaluate(order[i],facts));
    return out;
  }

  function discover(id){
    var def=defOrThrow(id),st=ensure(id);
    if(st.discovered){
      // Already known: still make sure availability is in sync (safe repeat).
      refreshActive(false);
      return {ok:true,id,changed:false,reason:'already-discovered',active:state[id].active,completed:state[id].completed};
    }
    st.discovered=true;
    var ready=missingPrerequisites(def).length===0;
    emit('discovered',{objectiveId:id,title:def.title,kind:def.kind});
    if(ready){
      st.active=true;
      emit('activated',{objectiveId:id,title:def.title,kind:def.kind});
      notify(def.kind==='optional'?'optional':'new',def);
    }
    changed();
    return {ok:true,id,changed:true,active:st.active,pendingPrerequisite:!ready,completed:false};
  }

  // Internal completion; caller has checked that the objective is not complete.
  function finish(def,meta){
    var st=ensure(def.id);
    st.discovered=true;st.completed=true;st.active=false;
    // Completion notification first, then dependent activation notifications.
    emit('completed',{objectiveId:def.id,title:def.title,kind:def.kind,meta:meta||null});
    notify('complete',def);
    var dependents=refreshActive(false);
    changed();
    return {ok:true,id:def.id,changed:true,completed:true,activatedDependents:dependents};
  }
  function complete(id,meta){
    var def=defOrThrow(id),st=ensure(id);
    if(st.completed)return {ok:true,id,changed:false,reason:'already-completed',completed:true};
    return finish(def,meta);
  }

  function updateSubObjective(id,stepId,done){
    var def=defOrThrow(id),st=ensure(id);
    if(done===undefined)done=true;else done=!!done;
    var step=null;for(var i=0;i<def.steps.length;i++)if(def.steps[i].id===stepId)step=def.steps[i];
    if(!step)return {ok:false,id,stepId,reason:'unknown-step'};
    if(!st.discovered)return {ok:false,id,stepId,reason:'not-discovered'};
    if(st.completed&&done)return {ok:true,id,stepId,changed:false,reason:'already-completed',completed:true};
    var prev=!!st.steps[stepId];
    if(prev===done)return {ok:true,id,stepId,changed:false,completed:st.completed,stepDone:done};
    st.steps[stepId]=done;
    if(done&&hasRequiredSteps(def)&&requiredStepsDone(def,st)){
      var fin=finish(def,{source:'steps'});
      return {ok:true,id,stepId,changed:true,stepDone:true,completed:true,objectiveChanged:fin.changed};
    }
    emit('step',{objectiveId:id,stepId:stepId,done:done,title:def.title});
    if(done)notify('updated',def);
    changed();
    return {ok:true,id,stepId,changed:true,stepDone:done,completed:false};
  }

  function isDiscovered(id){return !!(state[id]&&state[id].discovered);}
  function isActive(id){return !!(state[id]&&state[id].active);}
  function isCompleted(id){return !!(state[id]&&state[id].completed);}
  function isPrerequisitesSatisfied(id){
    var def=defs[id];if(!def)return {ok:false,reason:'unknown-objective',satisfied:false,missing:[]};
    var missing=missingPrerequisites(def);
    return {ok:true,id,satisfied:missing.length===0,missing};
  }

  function getObjective(id){
    var def=defs[id];if(!def)return null;
    var st=state[id]||{discovered:false,active:false,completed:false,steps:{}};
    return {
      id:def.id,sublevel:def.sublevel,kind:def.kind,title:def.title,description:def.description,
      prerequisites:def.prerequisites.slice(),
      steps:def.steps.map(function(s){return {id:s.id,title:s.title,optional:!!s.optional,done:!!(st.steps&&st.steps[s.id])};}),
      discovered:!!st.discovered,active:!!st.active,completed:!!st.completed
    };
  }
  function getState(id){
    var def=defs[id];if(!def)return null;
    var st=state[id];if(!st)return {discovered:false,active:false,completed:false,steps:{}};
    var steps={};for(var i=0;i<def.steps.length;i++)steps[def.steps[i].id]=!!(st.steps&&st.steps[def.steps[i].id]);
    return {discovered:!!st.discovered,active:!!st.active,completed:!!st.completed,steps:steps};
  }
  function list(filter){
    filter=filter||{};
    var out=[];
    for(var i=0;i<order.length;i++){
      var def=defs[order[i]];
      if(filter.sublevel&&def.sublevel!==filter.sublevel)continue;
      if(!filter.includeUndiscovered&&!isDiscovered(def.id))continue;
      out.push(getObjective(def.id));
    }
    return out;
  }
  function getVisible(sublevel){
    var out={primary:[],optional:[],completed:[]};
    for(var i=0;i<order.length;i++){
      var def=defs[order[i]],obj=getObjective(def.id);
      if(!obj.discovered)continue;
      if(sublevel&&def.sublevel!==sublevel)continue;
      if(obj.completed){out.completed.push(obj);continue;}
      if(!obj.active)continue;
      if(def.kind==='optional')out.optional.push(obj);else out.primary.push(obj);
    }
    return out;
  }

  function exportState(){
    var entries={};
    for(var i=0;i<order.length;i++){
      var id=order[i],st=state[id];
      if(!st||!st.discovered)continue;
      entries[id]=getState(id);
    }
    for(var pid in preserved)if(Object.prototype.hasOwnProperty.call(preserved,pid))entries[pid]=clone(preserved[pid]);
    return {schema:SCHEMA,schemaVersion:SCHEMA_VERSION,objectives:entries};
  }

  function importState(snapshot,opts){
    opts=opts||{};
    if(!isObj(snapshot))return {ok:false,reason:'missing-state'};
    if(snapshot.schema!==undefined&&snapshot.schema!==SCHEMA)return {ok:false,reason:'unknown-schema'};
    if(snapshot.schemaVersion!==undefined&&snapshot.schemaVersion!==SCHEMA_VERSION)return {ok:false,reason:'incompatible-version'};
    var entries=snapshot.objectives;
    if(!isObj(entries))return {ok:false,reason:'missing-objectives'};
    // Replace the whole state: anything discovered after the snapshot disappears.
    state={};preserved={};
    var warnings=[],restored=0,kept=0;
    for(var id in entries){
      if(!Object.prototype.hasOwnProperty.call(entries,id))continue;
      var rec=entries[id];
      if(!isObj(rec)){warnings.push('skip-entry:'+id);continue;}
      if(defs[id]){
        state[id]=normalizeRecord(defs[id],rec);
        restored++;
      }else{
        preserved[id]={discovered:!!rec.discovered,active:!!rec.active,completed:!!rec.completed,steps:isObj(rec.steps)?clone(rec.steps):{}};
        kept++;
      }
    }
    for(var i=0;i<order.length;i++){
      var d=defs[order[i]],st=state[d.id];
      if(!st||!st.discovered)continue;
      if(st.completed)st.active=false;
      else st.active=missingPrerequisites(d).length===0;
    }
    if(!opts.silent){emit('restore',{restored:restored,preserved:kept});changed();}
    return {ok:true,restored:restored,preserved:kept,warnings:warnings};
  }

  function reset(){
    state={};preserved={};
    emit('reset',{});
    changed();
    return {ok:true};
  }

  function on(type,fn){
    if(typeof fn!=='function')return function(){};
    if(!listeners[type])listeners[type]=[];
    listeners[type].push(fn);
    return function(){var l=listeners[type]||[],i=l.indexOf(fn);if(i>=0)l.splice(i,1);};
  }
  function status(){
    var discovered=0,active=0,completed=0,pending=0;
    for(var i=0;i<order.length;i++){
      var st=state[order[i]];if(!st||!st.discovered)continue;
      discovered++;if(st.completed)completed++;else if(st.active)active++;else pending++;
    }
    return {
      engine:ENGINE,version:ENGINE_VERSION,schema:SCHEMA,schemaVersion:SCHEMA_VERSION,
      registered:order.length,discovered:discovered,active:active,completed:completed,
      pendingPrerequisite:pending,preserved:Object.keys(preserved).length,
      registeredIds:order.slice(),lastError:lastError,
      soundHook:!!soundHook,mapPoiHook:!!mapPoiHook
    };
  }

  return {
    engine:ENGINE,version:ENGINE_VERSION,schema:SCHEMA,schemaVersion:SCHEMA_VERSION,
    registerObjective:registerObjective,registerObjectives:registerObjectives,
    setCondition:setCondition,evaluate:evaluate,evaluateAll:evaluateAll,
    discover:discover,updateSubObjective:updateSubObjective,complete:complete,
    refreshAvailability:function(){var a=refreshActive(false);if(a.length)changed();return {ok:true,activated:a};},
    isPrerequisitesSatisfied:isPrerequisitesSatisfied,
    isDiscovered:isDiscovered,isActive:isActive,isCompleted:isCompleted,
    has:function(id){return !!defs[id];},getDefinition:function(id){return defs[id]?clone({id:defs[id].id,sublevel:defs[id].sublevel,kind:defs[id].kind,title:defs[id].title,description:defs[id].description,prerequisites:defs[id].prerequisites,steps:defs[id].steps}):null;},
    getObjective:getObjective,getState:getState,list:list,getVisible:getVisible,
    exportState:exportState,importState:importState,reset:reset,on:on,onNotification:function(fn){return on('notification',fn);},
    setSoundHook:function(fn){if(fn!==null&&typeof fn!=='function')return {ok:false,reason:'not-a-function'};soundHook=fn;return {ok:true,enabled:!!fn};},
    setMapPoiHook:function(fn){if(fn!==null&&typeof fn!=='function')return {ok:false,reason:'not-a-function'};mapPoiHook=fn;return {ok:true,enabled:!!fn};},
    getMapPoiHook:function(){return mapPoiHook;},
    status:status
  };
}

root.FreebuffObjectives={
  ENGINE:ENGINE,ENGINE_VERSION:ENGINE_VERSION,SCHEMA:SCHEMA,SCHEMA_VERSION:SCHEMA_VERSION,
  CATEGORY:CATEGORY,KINDS:KINDS.slice(),createObjectiveEngine:createObjectiveEngine
};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffObjectives;
})(typeof window!=='undefined'?window:globalThis);
