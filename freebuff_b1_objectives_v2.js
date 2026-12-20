/* FB-011A B1 objective definitions and gameplay observer v2.
 * Runs INSIDE the B1 gameplay window after freebuff_objective_engine_v1.js.
 * Reuses the approved FB-010 objective engine and notification HUD unchanged;
 * it only observes authoritative existing B1 gameplay state.
 *
 * Correction D — narrative knowledge:
 *   - New Game arrival in B1 discovers NO objective, shows NO notification,
 *     lists NO surviving staff and discloses NO NPC locations.
 *   - Interacting with the locked B2 elevator access keypad (existing
 *     openSecurity('b2-elevator') when not yet authorized) records the
 *     discovery; once the keypad is closed the access-code objective is
 *     assigned: "Find the B2 elevator access code". Its description does not
 *     reveal the code, its location, the room or the clue.
 *   - Entering the correct code (existing authorizeDevice / isAuthorized) is
 *     the authoritative completion condition; the approved sticky-note clue
 *     is purely visual, so no new mandatory clue interaction is invented.
 *   - When access is granted (code accepted or existing encounter unlock), the
 *     next objective "Gain access to B2" is assigned. It stays active in B1
 *     and is completed by the campaign page only when the real B1 progression
 *     requirements are satisfied and the B1->B2 transition succeeds.
 *   - Alternative order: if access is already granted before the code objective
 *     was ever discovered, no fulfilled/redundant "Find the code" objective is
 *     created. Opening the keypad after access is granted creates nothing.
 *   - Syllable observations happen after the existing keypad modal closes, so
 *     the approved FB-010 HUD suppression inside modals never swallows the
 *     NEW OBJECTIVE notification, and no NEW OBJECTIVE + OBJECTIVE COMPLETE
 *     pair is emitted for the same already-satisfied condition.
 *   - Existing FB-011 save snapshots with the obsolete NPC-location objective
 *     definitions (b1.investigate-facility, b1.reach-service-elevator) are
 *     sanitized on restore so those definitions never reappear. Unrelated
 *     campaign progress (progression, health, map, other objectives) is kept.
 *
 * B1 objectives (namespaced ids, sublevel B1):
 *   b1.find-elevator-code  primary  discover: locked B2 elevator keypad used
 *                                   complete: access code accepted / access granted
 *   b1.gain-access-to-b2   primary  discover: B2 access granted
 *                                   complete: campaign page after B1->B2 succeeds
 * Routine actions (walking, doors, signs, terminal, mirror, pickups, survivor
 * conversations) never create player-facing objectives.
 *
 * API (window.FreebuffB1Objectives): version(2), engine, definitions, install(),
 * observeNow(), syncFromProbe(probe), viewModel(sublevel), restoreFromSave(),
 * legacySnapshot(), events.elevatorDeparture(), status().
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB1Objectives)return;
var FO=win.FreebuffObjectives;
if(!FO||typeof FO.createObjectiveEngine!=='function')throw Error('FB-011A B1 objectives: objective engine is not loaded');
var VERSION=2,SUBLEVEL='B1';
var OBJ_CODE='b1.find-elevator-code',OBJ_GAIN='b1.gain-access-to-b2';
var OBSOLETE=['b1.investigate-facility','b1.reach-service-elevator'];
var DEFINITIONS=[
  {id:OBJ_CODE,sublevel:SUBLEVEL,kind:'primary',title:'Find the B2 elevator access code',
   description:'The B2 service elevator keypad requires an access code.'},
  {id:OBJ_GAIN,sublevel:SUBLEVEL,kind:'primary',title:'Gain access to B2',
   description:'Use the service elevator to descend to B2.'}
];
var engine=FO.createObjectiveEngine({now:function(){return Date.now();}});
engine.registerObjectives(DEFINITIONS);
var installed=false,panelSeen=false,departing=false,lastError=null,lastProbeAt=0;

function accessGranted(){
  try{if(typeof isAuthorized==='function'&&isAuthorized('b2-elevator'))return true;}catch(e){}
  try{if(typeof progression!=='undefined'&&progression&&progression.resolved)return true;}catch(e){}
  return false;
}
function probeScene(){
  var p={ready:false,panelSeen:panelSeen,panelOpen:false,authorized:false,resolved:false,count:0,departing:departing};
  try{p.ready=!!(typeof releaseStarted!=='undefined'&&releaseStarted)&&!!playerStatus.health;}catch(e){lastError='probe ready: '+e.message;}
  try{p.panelOpen=typeof activeSecurity!=='undefined'&&!!activeSecurity;}catch(e){}
  try{p.authorized=typeof isAuthorized==='function'&&!!isAuthorized('b2-elevator');}catch(e){}
  try{p.resolved=!!progression.resolved;}catch(e){}
  try{p.count=progression.count||0;}catch(e){}
  return p;
}
function syncFromProbe(probe){
  var p=probe||{},out=[];lastProbeAt=Date.now();
  if(!p.ready)return {ok:true,changed:out,skipped:'runtime-not-ready'};
  if(p.panelOpen)return {ok:true,changed:out,skipped:'keypad-open'};
  function step(name,id,r){if(r&&r.changed)out.push({action:name,id:id});return r;}
  var granted=!!(p.authorized||p.resolved);
  if(granted){
    if(engine.isDiscovered(OBJ_CODE)&&!engine.isCompleted(OBJ_CODE))step('complete',OBJ_CODE,engine.complete(OBJ_CODE));
    if(!engine.isDiscovered(OBJ_GAIN))step('discover',OBJ_GAIN,engine.discover(OBJ_GAIN));
  }else if(p.panelSeen){
    if(!engine.isDiscovered(OBJ_CODE))step('discover',OBJ_CODE,engine.discover(OBJ_CODE));
  }
  return {ok:true,changed:out};
}
function observeNow(){
  try{return syncFromProbe(probeScene());}catch(e){lastError='observe: '+e.message;return {ok:false,reason:lastError,changed:[]};}
}
function install(){
  if(installed)return {ok:true,already:true};
  installed=true;
  // Observe the existing locked keypad interaction (read-only latch; the
  // original openSecurity still runs and returns its own result).
  try{
    if(typeof win.openSecurity==='function'&&!win.openSecurity.__fb011aWrapped){
      var origOpen=win.openSecurity;
      win.openSecurity=function(id){
        var r=origOpen.apply(this,arguments);
        try{if(r&&id==='b2-elevator'&&!(typeof isAuthorized==='function'&&isAuthorized(id)))panelSeen=true;}catch(e){}
        return r;
      };
      win.openSecurity.__fb011aWrapped=true;
    }
  }catch(e){lastError='install keypad: '+e.message;}
  var prev=win.update;
  if(typeof prev==='function'){
    win.update=function(){var r=prev.apply(this,arguments);observeNow();return r;};
  }
  observeNow();
  return {ok:true};
}
function elevatorDeparture(){
  departing=true;
  try{
    var p=probeScene();
    if(p.authorized||p.resolved){ if(!engine.isDiscovered(OBJ_GAIN))engine.discover(OBJ_GAIN); }
    return observeNow();
  }catch(e){return {ok:false,reason:String(e&&e.message||e)};}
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

// ---- FB-008/FB-011/FB-011A save compatibility ------------------------------
function sanitizeEngineBlock(block){
  var copy={schema:block.schema,schemaVersion:block.schemaVersion,objectives:{}};
  var src=block.objectives&&typeof block.objectives==='object'?block.objectives:{};
  for(var id in src){
    if(!Object.prototype.hasOwnProperty.call(src,id))continue;
    if(OBSOLETE.indexOf(id)>=0)continue;
    copy.objectives[id]=src[id];
  }
  return copy;
}
function legacySnapshot(saveState){
  var s=saveState&&typeof saveState==='object'?saveState:{};
  var b1=s.b1&&typeof s.b1==='object'?s.b1:{};
  var flags=s.objectives&&Array.isArray(s.objectives.completed)?s.objectives.completed:[];
  var authorized=!!b1.b2AccessAuthorized||flags.indexOf('b1-service-elevator-activated')>=0||(b1.progression&&!!b1.progression.resolved);
  var entries={};
  if(authorized)entries[OBJ_GAIN]={discovered:true,active:!departing,completed:false,steps:{}};
  return {schema:FO.SCHEMA,schemaVersion:FO.SCHEMA_VERSION,objectives:entries};
}
function restoreFromSave(saveState,opts){
  opts=opts||{};
  try{if(win.FreebuffObjectiveHud&&typeof win.FreebuffObjectiveHud.clear==='function')win.FreebuffObjectiveHud.clear();}catch(e){}
  var block=saveState&&saveState.objectives&&saveState.objectives.engine;
  panelSeen=false;
  departing=!!(saveState&&saveState.objectives&&Array.isArray(saveState.objectives.completed)&&saveState.objectives.completed.indexOf('b1-service-elevator-activated')>=0);
  if(block&&typeof block==='object'){
    var clean=sanitizeEngineBlock(block);
    var r=engine.importState(clean,{silent:true});
    if(r.ok)return {ok:true,mode:'engine',restored:r.restored,preserved:r.preserved,warnings:r.warnings||[]};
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
    panelSeen:panelSeen,departing:departing,lastProbeAt:lastProbeAt,lastError:lastError,
    objectiveIds:{code:OBJ_CODE,gainAccess:OBJ_GAIN},obsoleteRemoved:OBSOLETE.slice()};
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
