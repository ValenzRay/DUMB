/* FB-011A B2 objective definitions and gameplay observer v3 (campaign).
 * v3 carries FB-011 v2 behavior unchanged and replaces the B1 historical
 * definitions with the FB-011A B1 objectives (b1.find-elevator-code,
 * b1.gain-access-to-b2). The obsolete FB-011 B1 NPC-location objectives
 * (b1.investigate-facility, b1.reach-service-elevator) are no longer
 * registered and are stripped from restored engine snapshots, so migrated
 * FB-011 saves never show them again. Unrelated campaign progress stays.
 * Reuses the approved FB-010 objective engine and notification HUD. The v1
 * file (freebuff_b2_objectives_v1.js) stays unchanged for the FB-010 playtest;
 * this version applies the two mandatory FB-010 carry-forward corrections:
 *
 * Correction A — selective player-facing objectives:
 *   No player-facing objective is created for the pistol pickup, ammunition,
 *   health/armor pickups, ordinary doors, routine enemy actions or ordinary
 *   environmental interactions. The checkpoint pistol/patient objectives from
 *   v1 are removed. Gameplay flags (pistol-owned, patient-neutralized,
 *   scientist-briefing-complete) remain internal and still drive save data.
 *
 * Correction B — assignment and completion timing:
 *   b2.locate-research-personnel is assigned at B2 arrival (mission intention)
 *   and stays active until Frank actually makes contact with the scientist
 *   (approved briefing trigger/dialogue). Leaving the security checkpoint no
 *   longer completes it. The redundant "Speak with the scientist" objective is
 *   removed; the scientist contact completes the research-personnel objective.
 *   b2.release-security-interlocks is assigned by the existing scientist
 *   briefing (lockdown dialogue cue) and never completes in B2.
 *
 * B2 objectives (namespaced ids, sublevel B2):
 *   b2.investigate-facility        primary  discover: gameplay starts
 *                                           complete: enters security checkpoint
 *   b2.locate-research-personnel   primary  discover: gameplay starts (arrival)
 *                                           complete: contact with the scientist
 *   b2.release-security-interlocks primary  discover: scientist lockdown cue
 *                                    steps: interlock-01, interlock-02 (both incomplete)
 *   b2.optional-review-checkpoint-terminal optional
 *                                           discover: checkpoint terminal opened
 *                                           complete: a terminal file is opened
 * B1 historical definitions (b1.investigate-facility, b1.reach-service-elevator)
 * are registered so completed B1 objective history imported from a campaign
 * checkpoint stays visible in the completed-history section. They are never
 * active in B2.
 *
 * API (window.FreebuffB2Objectives): version(2), engine, definitions, install(),
 * observeNow(), syncFromProbe(probe), viewModel(sublevel), restoreFromSave(),
 * legacySnapshot(), events.interlock(id,{completed:true}), hooks, status().
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB2Objectives&&win.FreebuffB2Objectives.version>=3)return;
if(win.FreebuffB2Objectives)return;
if(win.FreebuffB1Objectives)throw Error('FB-011A B2 objectives v3 must not run in the B1 window');
var FO=win.FreebuffObjectives;
if(!FO||typeof FO.createObjectiveEngine!=='function')throw Error('FB-011A B2 objectives: objective engine is not loaded');
var VERSION=3,SUBLEVEL='B2';
var B1_CODE='b1.find-elevator-code';
var B1_GAIN='b1.gain-access-to-b2';
var OBSOLETE_B1=['b1.investigate-facility','b1.reach-service-elevator'];
var OBJ_INVESTIGATE='b2.investigate-facility';
var OBJ_LOCATE='b2.locate-research-personnel';
var OBJ_INTERLOCKS='b2.release-security-interlocks';
var OBJ_TERMINAL='b2.optional-review-checkpoint-terminal';
var PATIENT_ID='b2-patient-01',PISTOL_ITEM='pistol-b2-security',SCIENTIST_NPC='b2-scientist-briefing';
var DEFAULT_LOCKDOWN_CUE=8.556;

// Completed B1 history only; never active in B2. No NPC or code location text.
var HISTORICAL_DEFINITIONS=[
  {id:B1_CODE,sublevel:'B1',kind:'primary',title:'Find the B2 elevator access code',
   description:'The B2 service elevator keypad requires an access code.'},
  {id:B1_GAIN,sublevel:'B1',kind:'primary',title:'Gain access to B2',
   description:'Use the service elevator to descend to B2.'}
];
var DEFINITIONS=[
  {id:OBJ_INVESTIGATE,sublevel:SUBLEVEL,kind:'primary',title:'Investigate the facility',
   description:'Leave the arrival elevator and search the facility.'},
  {id:OBJ_LOCATE,sublevel:SUBLEVEL,kind:'primary',title:'Locate surviving research personnel',
   description:'Find the research staff assigned to this level.'},
  {id:OBJ_INTERLOCKS,sublevel:SUBLEVEL,kind:'primary',title:'Release the security interlocks',
   description:'The research chamber is sealed. Two security interlocks are required.',
   steps:[{id:'interlock-01',title:'Release Interlock 01'},{id:'interlock-02',title:'Release Interlock 02'}]},
  {id:OBJ_TERMINAL,sublevel:SUBLEVEL,kind:'optional',title:'Review the checkpoint terminal',
   description:'Read the security operations terminal at the checkpoint.'}
];

function lockdownCue(){
  try{
    var sciDef=win.B2InitialScientist||(typeof B2InitialScientist!=='undefined'?B2InitialScientist:null);
    var lines=(sciDef&&sciDef.lines)||[];
    var sci=lines.filter(function(l){return l[2]==='Scientist';});
    var cue=sci.filter(function(l){return Math.abs(l[0]-DEFAULT_LOCKDOWN_CUE)<0.02;})[0]||sci[1];
    if(cue&&Number.isFinite(cue[0]))return cue[0];
  }catch(e){}
  return DEFAULT_LOCKDOWN_CUE;
}
function checkpointTerminalIndex(){
  try{
    var list=win.B2TerminalRecords;if(!Array.isArray(list)&&typeof B2TerminalRecords!=='undefined')list=B2TerminalRecords;
    if(Array.isArray(list))for(var i=0;i<list.length;i++){var t=list[i]||{};if(t.title==='SECURITY OPERATIONS'||t.location==='Checkpoint')return i;}
  }catch(e){}
  return -1;
}

var engine=FO.createObjectiveEngine({now:function(){return Date.now();}});
engine.registerObjectives(HISTORICAL_DEFINITIONS.concat(DEFINITIONS));
var installed=false,lastError=null,lastProbeAt=0;

function syncFromProbe(probe){
  var p=probe||{};var out=[];lastProbeAt=Date.now();
  function step(name,id,r){if(r&&r.changed)out.push({action:name,id:id});return r;}
  if(!p.runtimeReady)return {ok:true,changed:out,skipped:'runtime-not-ready'};
  // Assigned at B2 arrival: Frank's mission is to investigate and find staff.
  step('discover',OBJ_INVESTIGATE,engine.discover(OBJ_INVESTIGATE));
  step('discover',OBJ_LOCATE,engine.discover(OBJ_LOCATE));
  if(p.inSecurityRoom)step('complete',OBJ_INVESTIGATE,engine.complete(OBJ_INVESTIGATE));
  // Actual contact with the scientist completes the research-personnel objective.
  if(p.guideTriggered||p.briefingComplete)step('complete',OBJ_LOCATE,engine.complete(OBJ_LOCATE));
  if(p.briefingComplete)step('discover',OBJ_INTERLOCKS,engine.discover(OBJ_INTERLOCKS));
  var cue=Number.isFinite(p.lockdownCue)?p.lockdownCue:lockdownCue();
  if(p.briefingSpeaking&&Number.isFinite(p.briefingAge)&&p.briefingAge>=cue-0.10){
    step('discover',OBJ_INTERLOCKS,engine.discover(OBJ_INTERLOCKS));
  }
  if(p.activeTerminal!==null&&p.activeTerminal!==undefined&&Number.isInteger(p.activeTerminal)&&p.activeTerminal===p.terminalIndex&&p.terminalIndex>=0){
    step('discover',OBJ_TERMINAL,engine.discover(OBJ_TERMINAL));
    if(Number.isFinite(p.terminalPage)&&p.terminalPage>=0)step('complete',OBJ_TERMINAL,engine.complete(OBJ_TERMINAL));
  }
  return {ok:true,changed:out};
}
function probeScene(){
  var p={runtimeReady:false,guideTriggered:false,briefingSpeaking:false,briefingComplete:false,briefingAge:0,
    inSecurityRoom:false,inBriefingPassage:false,pistolPicked:false,patientDefeated:false,
    terminalIndex:checkpointTerminalIndex(),activeTerminal:null,terminalPage:-1,lockdownCue:lockdownCue()};
  try{
    var R=win.B2BriefingRuntime;
    if(R&&R.ready){
      p.runtimeReady=true;
      var a=typeof R.audit==='function'?R.audit():null;
      if(a){var st=a.state||{},g=a.guide||{};p.guideTriggered=!!g.triggered;p.briefingComplete=!!(st.completed||st.state==='complete');p.briefingSpeaking=st.state==='speaking';p.briefingAge=Number(st.age)||0;}
    }
  }catch(e){lastError='probe runtime: '+e.message;}
  // Internal gameplay flags remain observed (used for save compatibility only,
  // not for player-facing objectives).
  try{var z=get(px,pz);p.inSecurityRoom=z===security;p.inBriefingPassage=z===brief;}catch(e){lastError='probe zone: '+e.message;}
  try{var cs=win.checkpointStatus?win.checkpointStatus():null;if(cs){p.pistolPicked=!!cs.picked;p.patientDefeated=cs.patient==='dead';}}catch(e){lastError='probe combat: '+e.message;}
  try{if(typeof activeTerminal!=='undefined')p.activeTerminal=activeTerminal;if(typeof terminalPage!=='undefined')p.terminalPage=terminalPage;}catch(e){lastError='probe terminal: '+e.message;}
  return p;
}
function observeNow(){
  try{return syncFromProbe(probeScene());}catch(e){lastError='observe: '+e.message;return {ok:false,reason:lastError,changed:[]};}
}
function install(){
  if(installed)return {ok:true,already:true};
  installed=true;
  var prev=win.tick;
  if(typeof prev==='function'){
    win.tick=function(){var res=prev.apply(this,arguments);observeNow();return res;};
  }
  return {ok:true};
}

// ---- view model for the Agent Interface OBJECTIVES view ---------------------
function viewModel(sublevel){
  var filter=sublevel===undefined?SUBLEVEL:sublevel;
  var cur=filter==='*'?engine.getVisible(null):engine.getVisible(filter);
  // Completed history keeps earlier sublevel objectives (for example B1)
  // visible without presenting them as active objectives of this sublevel.
  var allCompleted=engine.getVisible(null).completed;
  var completed=allCompleted.slice().sort(function(a,b){
    var da=a.sublevel===filter?0:1,db=b.sublevel===filter?0:1;return da-db;
  });
  function requiresOf(o){
    return (o.prerequisites||[]).map(function(pid){var pd=engine.getDefinition(pid);return {id:pid,title:pd?pd.title:pid,completed:engine.isCompleted(pid)};});
  }
  cur.primary.forEach(function(o){o.requires=requiresOf(o);});
  cur.optional.forEach(function(o){o.requires=requiresOf(o);});
  completed.forEach(function(o){o.requires=requiresOf(o);});
  var sections=[];
  if(cur.primary.length)sections.push({key:'primary',title:'PRIMARY OBJECTIVES',items:cur.primary});
  if(cur.optional.length)sections.push({key:'optional',title:'OPTIONAL OBJECTIVES',items:cur.optional});
  if(completed.length)sections.push({key:'completed',title:'COMPLETED OBJECTIVES',items:completed});
  return {sublevel:filter,sections:sections,total:cur.primary.length+cur.optional.length+completed.length};
}

// ---- FB-008/FB-010/FB-011 save compatibility / legacy derivation ------------
function legacySnapshot(saveState){
  var s=saveState&&typeof saveState==='object'?saveState:{};
  var obj=s.objectives&&typeof s.objectives==='object'?s.objectives:{};
  var legacy=Array.isArray(obj.completed)?obj.completed:[];
  var items=s.items&&Array.isArray(s.items.collected)?s.items.collected:[];
  var enemies=Array.isArray(s.enemies)?s.enemies:[];
  var npc=s.npcs&&s.npcs[SCIENTIST_NPC]?s.npcs[SCIENTIST_NPC]:null;
  var patientDefeated=legacy.indexOf('patient-neutralized')>=0||enemies.some(function(e){return e&&e.id===PATIENT_ID&&(e.defeated===true||e.state==='dead');});
  var pistolPicked=legacy.indexOf('pistol-acquired')>=0||items.indexOf(PISTOL_ITEM)>=0;
  var briefingDone=legacy.indexOf('scientist-briefing-complete')>=0||!!(npc&&npc.completed);
  var cp=s.checkpointId;
  var reachedSecurity=briefingDone||patientDefeated||cp==='b2-checkpoint-room'||cp==='b2-patient-neutralized'||cp==='b2-scientist-complete';
  var b2Save=s.sublevel==='B2'||(typeof cp==='string'&&cp.indexOf('b2-')===0)||briefingDone||pistolPicked||patientDefeated;
  var entries={};
  if(b2Save){
    if(reachedSecurity)entries[OBJ_INVESTIGATE]={discovered:true,active:false,completed:true,steps:{}};
    else entries[OBJ_INVESTIGATE]={discovered:true,active:true,completed:false,steps:{}};
    if(briefingDone)entries[OBJ_LOCATE]={discovered:true,active:false,completed:true,steps:{}};
    else entries[OBJ_LOCATE]={discovered:true,active:true,completed:false,steps:{}};
  }
  if(briefingDone){
    entries[OBJ_INTERLOCKS]={discovered:true,active:true,completed:false,steps:{'interlock-01':false,'interlock-02':false}};
  }
  // FB-011A historical B1 completion (old FB-011 completed elevator objective or
  // persistent access flag). Obsolete NPC-location entries are never derived.
  var pf=s.persistent&&s.persistent.flags?s.persistent.flags:{};
  var b1=s.b1&&typeof s.b1==='object'?s.b1:{};
  if(b2Save&&(pf.b1AccessGranted||!!b1.b2AccessAuthorized||legacy.indexOf('b1-service-elevator-activated')>=0)){
    entries[B1_GAIN]={discovered:true,active:false,completed:true,steps:{}};
  }
  return {schema:FO.SCHEMA,schemaVersion:FO.SCHEMA_VERSION,objectives:entries};
}
// FB-011A save compatibility: drop obsolete B1 NPC-location definitions from
// restored FB-011 snapshots, keep every unrelated objective (including all B2
// objectives), and migrate a completed old elevator objective to the new
// completed 'Gain access to B2' history entry when appropriate.
function sanitizeEngineBlock(block,saveState){
  var copy={schema:block.schema,schemaVersion:block.schemaVersion,objectives:{}};
  var src=block.objectives&&typeof block.objectives==='object'?block.objectives:{};
  var oldElevatorCompleted=false;
  for(var id in src){
    if(!Object.prototype.hasOwnProperty.call(src,id))continue;
    if(OBSOLETE_B1.indexOf(id)>=0){if(id==='b1.reach-service-elevator'&&src[id]&&src[id].completed)oldElevatorCompleted=true;continue;}
    copy.objectives[id]=src[id];
  }
  var pf=saveState&&saveState.persistent&&saveState.persistent.flags?saveState.persistent.flags:{};
  if((oldElevatorCompleted||pf.b1AccessGranted)&&!copy.objectives[B1_GAIN]){
    copy.objectives[B1_GAIN]={discovered:true,active:false,completed:true,steps:{}};
  }
  return copy;
}
function restoreFromSave(saveState,opts){
  opts=opts||{};
  try{if(win.FreebuffObjectiveHud&&typeof win.FreebuffObjectiveHud.clear==='function')win.FreebuffObjectiveHud.clear();}catch(e){}
  var block=saveState&&saveState.objectives&&saveState.objectives.engine;
  if(block&&typeof block==='object'){
    var clean=sanitizeEngineBlock(block,saveState);
    var r=engine.importState(clean,{silent:true});
    if(r.ok)return {ok:true,mode:'engine',restored:r.restored,preserved:r.preserved,obsoleteB1Removed:true,warnings:r.warnings||[]};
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

// ---- documented future interlock hook (NOT called in B2) --------------------
function interlockEvent(id,opts){
  var key=String(id===undefined||id===null?'':id).replace(/^0+/,'');
  if(key.length===1)key='0'+key;
  if(key!=='01'&&key!=='02')return {ok:false,reason:'unknown-interlock'};
  if(!opts||opts.completed!==true)return {ok:false,reason:'no-activation'};
  var r=engine.updateSubObjective(OBJ_INTERLOCKS,'interlock-'+key,true);
  if(r&&r.reason==='not-discovered')return {ok:false,reason:'objective-not-discovered'};
  return r;
}
function mapFor(options){
  if(options&&options.map)return options.map;
  try{var M=win.FreebuffB2Map;return M&&M.engine?M.engine:null;}catch(e){return null;}
}
function linkMapPoi(objectiveId,poiId,options){
  if(!engine.has(objectiveId))return {ok:false,reason:'unknown-objective'};
  if(typeof poiId!=='string'||!poiId)return {ok:false,reason:'invalid-poi'};
  var m=mapFor(options);
  if(!m||typeof m.getPoi!=='function'||typeof m.completePoi!=='function')return {ok:false,reason:'map-unavailable'};
  if(!m.getPoi(poiId))return {ok:false,reason:'poi-not-discovered'};
  if(engine.isCompleted(objectiveId)){try{m.completePoi(poiId);}catch(e){}return {ok:true,completedNow:true};}
  engine.on('completed',function(ev){
    if(!ev||ev.objectiveId!==objectiveId)return;
    var mm=mapFor(options);
    if(mm&&typeof mm.getPoi==='function'&&typeof mm.completePoi==='function'&&mm.getPoi(poiId)){try{mm.completePoi(poiId);}catch(e){}}
  });
  return {ok:true,completedNow:false,waiting:true};
}
function status(){
  return {
    version:VERSION,sublevel:SUBLEVEL,installed:installed,engine:engine.status(),view:viewModel(SUBLEVEL),
    lockdownCue:lockdownCue(),terminalIndex:checkpointTerminalIndex(),lastProbeAt:lastProbeAt,lastError:lastError,
    carryForwardCorrections:{selectiveObjectives:true,personnelAssignedAtArrival:true,obsoleteB1ObjectivesRemoved:true}
  };
}
win.FreebuffB2Objectives={
  version:VERSION,sublevel:SUBLEVEL,definitions:HISTORICAL_DEFINITIONS.concat(DEFINITIONS).map(function(d){return JSON.parse(JSON.stringify(d));}),
  engine:engine,install:install,observeNow:observeNow,syncFromProbe:syncFromProbe,viewModel:viewModel,
  legacySnapshot:legacySnapshot,restoreFromSave:restoreFromSave,
  events:{interlock:interlockEvent},
  hooks:{mapPoi:{link:linkMapPoi},audio:{set:function(fn){return engine.setSoundHook(fn);}}},
  status:status
};
})();
