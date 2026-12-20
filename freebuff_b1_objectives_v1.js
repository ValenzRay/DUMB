/* FB-011 B1 objective definitions and gameplay observer v1.
 * Runs INSIDE the B1 gameplay window after freebuff_objective_engine_v1.js.
 * Reuses the approved FB-010 objective engine and notification HUD unchanged;
 * it only observes existing approved B1 progression state and never changes
 * B1 locks, the patient encounter, survivor dialogue or the service elevator.
 *
 * B1 objectives (namespaced ids, sublevel B1):
 *   b1.investigate-facility  primary  discover: B1 gameplay starts
 *                            steps: maintenance / research / security
 *                                   (the three existing survivor encounters)
 *                            complete: all three survivor encounters finished
 *   b1.reach-service-elevator primary discover: scripted patient encounter
 *                                    resolved / B2 access granted
 *                                    complete: Frank activates the service
 *                                    elevator trip to B2 (transition start)
 * Routine actions (walking, opening unlocked doors, reading signs, using the
 * terminal or mirror, picking up items) never create player-facing objectives.
 *
 * API (window.FreebuffB1Objectives): engine, definitions, install(),
 * observeNow(), syncFromProbe(probe), viewModel(sublevel),
 * restoreFromSave(saveState,opts), legacySnapshot(saveState),
 * events.elevatorDeparture(), hooks.audio.set(fn), status().
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB1Objectives)return;
var FO=win.FreebuffObjectives;
if(!FO||typeof FO.createObjectiveEngine!=='function')throw Error('FB-011 B1 objectives: objective engine is not loaded');
var VERSION=1,SUBLEVEL='B1';
var OBJ_INVESTIGATE='b1.investigate-facility';
var OBJ_ELEVATOR='b1.reach-service-elevator';
var SURVIVORS=[
  {id:'maintenance',title:'Find the file clerk in Maintenance'},
  {id:'research',title:'Find the research assistant in Conference Room A'},
  {id:'security',title:'Find the security officer in the Security Office'}
];
var DEFINITIONS=[
  {id:OBJ_INVESTIGATE,sublevel:SUBLEVEL,kind:'primary',title:'Investigate the facility',
   description:'Search B1 reception and administration and find the surviving staff.',
   steps:SURVIVORS.map(function(s){return {id:s.id,title:s.title};})},
  {id:OBJ_ELEVATOR,sublevel:SUBLEVEL,kind:'primary',title:'Reach the service elevator',
   description:'Board the B1 service elevator and descend to B2.'}
];

var engine=FO.createObjectiveEngine({now:function(){return Date.now();}});
engine.registerObjectives(DEFINITIONS);
var installed=false,lastError=null,lastProbeAt=0,departing=false;
var survivorDone={maintenance:false,research:false,security:false};

function completionFlags(){
  var out=[];
  try{if(progression.count>=3)out.push('b1-survivors-complete');}catch(e){}
  try{if(progression.resolved)out.push('b1-patient-encounter-resolved');}catch(e){}
  if(departing)out.push('b1-service-elevator-activated');
  return out;
}
function probeScene(){
  var p={ready:false,count:0,resolved:false,authorized:false,departing:departing};
  try{p.ready=!!(typeof releaseWorldReady!=='undefined'?releaseWorldReady:(baselineStarted&&releaseStarted))&&!!playerStatus.health;if(typeof releaseWorldReady!=='undefined'&&!releaseWorldReady)p.ready=false;}catch(e){lastError='probe ready: '+e.message;}
  try{p.count=progression.count||0;}catch(e){lastError='probe progression: '+e.message;}
  try{p.resolved=!!progression.resolved;}catch(e){}
  try{p.authorized=typeof isAuthorized==='function'&&!!isAuthorized('b2-elevator');}catch(e){}
  if(p.count>=3){survivorDone.maintenance=survivorDone.research=survivorDone.security=true;}
  return p;
}
function syncFromProbe(probe){
  var p=probe||{};var out=[];lastProbeAt=Date.now();
  if(!p.ready)return {ok:true,changed:out,skipped:'runtime-not-ready'};
  function step(name,id,r){if(r&&r.changed)out.push({action:name,id:id});return r;}
  step('discover',OBJ_INVESTIGATE,engine.discover(OBJ_INVESTIGATE));
  SURVIVORS.forEach(function(s){
    step('step:'+s.id,OBJ_INVESTIGATE,engine.updateSubObjective(OBJ_INVESTIGATE,s.id,!!survivorDone[s.id]));
  });
  if(p.count>=3)step('complete',OBJ_INVESTIGATE,engine.complete(OBJ_INVESTIGATE));
  if(p.resolved||p.authorized){
    step('discover',OBJ_ELEVATOR,engine.discover(OBJ_ELEVATOR));
  }
  if(p.departing){
    step('discover',OBJ_ELEVATOR,engine.discover(OBJ_ELEVATOR));
    step('complete',OBJ_ELEVATOR,engine.complete(OBJ_ELEVATOR));
  }
  return {ok:true,changed:out};
}
function observeNow(){
  try{return syncFromProbe(probeScene());}catch(e){lastError='observe: '+e.message;return {ok:false,reason:lastError,changed:[]};}
}
function install(){
  if(installed)return {ok:true,already:true};
  installed=true;
  // Observe existing survivor encounters through the approved progression API
  // (no gameplay change: the original method still runs and returns normally).
  try{
    if(typeof progression!=='undefined'&&progression&&typeof progression.complete==='function'&&!progression.__fb011Wrapped){
      var origComplete=progression.complete.bind(progression);
      progression.complete=function(id){
        var r=origComplete(id);
        if(Object.prototype.hasOwnProperty.call(survivorDone,id)){survivorDone[id]=true;try{observeNow();}catch(e){}}
        return r;
      };
      progression.__fb011Wrapped=true;
    }
  }catch(e){lastError='install progression: '+e.message;}
  var prev=win.update;
  if(typeof prev==='function'){
    win.update=function(){var r=prev.apply(this,arguments);observeNow();return r;};
  }
  observeNow();
  return {ok:true};
}
function elevatorDeparture(){
  departing=true;
  try{return observeNow();}catch(e){return {ok:false,reason:String(e&&e.message||e)};}
}

// ---- view model for the Agent Interface OBJECTIVES view --------------------
function viewModel(sublevel){
  var filter=sublevel===undefined?SUBLEVEL:sublevel;
  var vis=filter==='*'?engine.getVisible(null):engine.getVisible(filter);
  function requiresOf(o){
    return (o.prerequisites||[]).map(function(pid){
      var pd=engine.getDefinition(pid);
      return {id:pid,title:pd?pd.title:pid,completed:engine.isCompleted(pid)};
    });
  }
  ['primary','optional','completed'].forEach(function(k){vis[k].forEach(function(o){o.requires=requiresOf(o);});});
  var sections=[];
  if(vis.primary.length)sections.push({key:'primary',title:'PRIMARY OBJECTIVES',items:vis.primary});
  if(vis.optional.length)sections.push({key:'optional',title:'OPTIONAL OBJECTIVES',items:vis.optional});
  if(vis.completed.length)sections.push({key:'completed',title:'COMPLETED OBJECTIVES',items:vis.completed});
  return {sublevel:filter,sections:sections,total:vis.primary.length+vis.optional.length+vis.completed.length};
}

// ---- FB-008/FB-011 save compatibility / legacy derivation ------------------
function legacySnapshot(saveState){
  var s=saveState&&typeof saveState==='object'?saveState:{};
  var b1=s.b1&&typeof s.b1==='object'?s.b1:{};
  var prog=b1.progression&&typeof b1.progression==='object'?b1.progression:null;
  var flags=s.objectives&&Array.isArray(s.objectives.completed)?s.objectives.completed:[];
  var count=prog?Number(prog.count)||0:(flags.indexOf('b1-survivors-complete')>=0?3:0);
  var resolved=!!(prog&&prog.resolved)||flags.indexOf('b1-patient-encounter-resolved')>=0||!!b1.b2AccessAuthorized;
  var departing=flags.indexOf('b1-service-elevator-activated')>=0;
  var entries={};
  if(count>0||resolved||s.checkpointId==='b1-arrival'||s.sublevel==='B1'){
    var steps={maintenance:count>=1,research:count>=2,security:count>=3};
    if(count>=3||flags.indexOf('b1-survivors-complete')>=0){steps={maintenance:true,research:true,security:true};}
    entries[OBJ_INVESTIGATE]={discovered:true,active:count<3,completed:count>=3,steps:steps};
  }
  if(resolved){
    entries[OBJ_ELEVATOR]={discovered:true,active:!departing,completed:departing,steps:{}};
  }
  return {schema:FO.SCHEMA,schemaVersion:FO.SCHEMA_VERSION,objectives:entries};
}
function restoreFromSave(saveState,opts){
  opts=opts||{};
  try{if(win.FreebuffObjectiveHud&&typeof win.FreebuffObjectiveHud.clear==='function')win.FreebuffObjectiveHud.clear();}catch(e){}
  departing=false;
  survivorDone={maintenance:false,research:false,security:false};
  var block=saveState&&saveState.objectives&&saveState.objectives.engine;
  if(block&&typeof block==='object'){
    var r=engine.importState(block,{silent:true});
    if(r.ok){
      if(saveState.b1&&saveState.b1.progression&&Number(saveState.b1.progression.count)>=3){survivorDone.maintenance=survivorDone.research=survivorDone.security=true;}
      try{
        var st=engine.getState(OBJ_INVESTIGATE);
        if(st&&st.steps){for(var k in survivorDone)if(Object.prototype.hasOwnProperty.call(survivorDone,k)&&st.steps[k])survivorDone[k]=true;}
        if(engine.isCompleted(OBJ_ELEVATOR))departing=true;
      }catch(e){}
      return {ok:true,mode:'engine',restored:r.restored,preserved:r.preserved,warnings:r.warnings||[]};
    }
    var derived=legacySnapshot(saveState);
    var fallback=engine.importState(derived,{silent:true});
    return {ok:fallback.ok,mode:'legacy-fallback',restored:fallback.restored,preserved:fallback.preserved,
      warnings:['engine-state-'+r.reason].concat(fallback.warnings||[])};
  }
  var snap=legacySnapshot(saveState);
  var count=Object.keys(snap.objectives).length;
  var res=engine.importState(snap,{silent:true});
  return {ok:res.ok,mode:count?'legacy-derived':'legacy-empty',restored:res.restored,preserved:res.preserved,warnings:res.warnings||[]};
}
function status(){
  return {version:VERSION,sublevel:SUBLEVEL,installed:installed,engine:engine.status(),view:viewModel(SUBLEVEL),
    departing:departing,survivors:Object.assign({},survivorDone),completionFlags:completionFlags(),lastProbeAt:lastProbeAt,lastError:lastError};
}
win.FreebuffB1Objectives={
  version:VERSION,sublevel:SUBLEVEL,definitions:DEFINITIONS.map(function(d){return JSON.parse(JSON.stringify(d));}),
  engine:engine,install:install,observeNow:observeNow,syncFromProbe:syncFromProbe,viewModel:viewModel,
  legacySnapshot:legacySnapshot,restoreFromSave:restoreFromSave,
  events:{elevatorDeparture:elevatorDeparture},
  hooks:{audio:{set:function(fn){return engine.setSoundHook(fn);}}},
  status:status
};
})();
