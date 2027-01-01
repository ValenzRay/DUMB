/* FB-010 B2 objective definitions and gameplay observer v1.
 * Runs INSIDE the B2 gameplay window after freebuff_objective_engine_v1.js and
 * before freebuff_b2_save_v2.js is installed. The only FB-010 file that knows
 * B2 gameplay. It never changes gameplay locks, doors, encounters, dialogue
 * or quest logic: it observes existing approved B2 state and reports it to the
 * reusable objective engine.
 *
 * B2 objectives (registered on load)
 *   b2.investigate-facility        primary   discover: B2 gameplay starts
 *                                            complete: Frank enters the security checkpoint room
 *   b2.secure-security-checkpoint  primary   discover: enters the security checkpoint room
 *                                    steps: pistol  (existing pistol pickup event)
 *                                           patient (existing hostile patient neutralized)
 *   b2.locate-research-personnel   primary   discover: enters the briefing passage
 *                                            complete: approved scientist encounter triggers
 *   b2.speak-with-scientist        primary   prerequisite: locate-research-personnel
 *                                            discover: enters the briefing passage (pending)
 *                                            active: when the scientist is located
 *                                            complete: approved briefing reaches complete
 *   b2.release-security-interlocks primary   discover: approved lockdown dialogue line
 *                                    steps: interlock-01, interlock-02 (both stay incomplete)
 *   b2.optional-review-checkpoint-terminal optional
 *                                            discover: SECURITY OPERATIONS checkpoint terminal opened
 *                                            complete: a terminal file is opened
 *
 * API (window.FreebuffB2Objectives):
 *   engine, definitions, install(), observeNow(), syncFromProbe(probe),
 *   viewModel(sublevel), restoreFromSave(saveState,opts), legacySnapshot(saveState),
 *   events.interlock(id,{completed:true})  future interlock hook (NOT called in B2)
 *   hooks.mapPoi.link(objectiveId,poiId,opts) optional already-discovered POI hook
 *   hooks.audio.set(fn)                    optional audio hook (HUD/engine sound hook)
 *   status()
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB2Objectives)return;
var FO=win.FreebuffObjectives;
if(!FO||typeof FO.createObjectiveEngine!=='function')throw Error('FB-010 B2 objectives: objective engine is not loaded');
var VERSION=1,SUBLEVEL='B2';
var OBJ_INVESTIGATE='b2.investigate-facility';
var OBJ_SECURITY='b2.secure-security-checkpoint';
var OBJ_LOCATE='b2.locate-research-personnel';
var OBJ_SPEAK='b2.speak-with-scientist';
var OBJ_INTERLOCKS='b2.release-security-interlocks';
var OBJ_TERMINAL='b2.optional-review-checkpoint-terminal';
var PATIENT_ID='b2-patient-01',PISTOL_ITEM='pistol-b2-security',SCIENTIST_NPC='b2-scientist-briefing';
var DEFAULT_LOCKDOWN_CUE=8.556;

var DEFINITIONS=[
  {id:OBJ_INVESTIGATE,sublevel:SUBLEVEL,kind:'primary',title:'Investigate the facility',
   description:'Leave the arrival elevator and search the security checkpoint.'},
  {id:OBJ_SECURITY,sublevel:SUBLEVEL,kind:'primary',title:'Secure the security checkpoint',
   description:'Collect the fallen officer\'s pistol and stop the hostile patient.',
   steps:[{id:'pistol',title:'Collect the pistol'},{id:'patient',title:'Stop the hostile patient'}]},
  {id:OBJ_LOCATE,sublevel:SUBLEVEL,kind:'primary',title:'Locate surviving research personnel',
   description:'Search the briefing passage for a survivor.'},
  {id:OBJ_SPEAK,sublevel:SUBLEVEL,kind:'primary',title:'Speak with the scientist',
   description:'Hear the scientist\'s briefing.',
   prerequisites:[OBJ_LOCATE]},
  {id:OBJ_INTERLOCKS,sublevel:SUBLEVEL,kind:'primary',title:'Release the security interlocks.',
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
    if(Array.isArray(list)){
      for(var i=0;i<list.length;i++){
        var t=list[i]||{};
        if(t.title==='SECURITY OPERATIONS'||t.location==='Checkpoint')return i;
      }
    }
  }catch(e){}
  return -1;
}

var engine=FO.createObjectiveEngine({now:function(){return Date.now();}});
engine.registerObjectives(DEFINITIONS);
var installed=false,lastError=null,lastProbeAt=0,links=[];

// ---- deterministic state transitions from a gameplay probe -----------------
function syncFromProbe(probe){
  var p=probe||{};
  var out=[];lastProbeAt=Date.now();
  function step(name,id,r){if(r&&r.changed)out.push({action:name,id:id});return r;}
  if(!p.runtimeReady)return {ok:true,changed:out,skipped:'runtime-not-ready'};
  step('discover',OBJ_INVESTIGATE,engine.discover(OBJ_INVESTIGATE));
  if(p.inSecurityRoom){
    step('complete',OBJ_INVESTIGATE,engine.complete(OBJ_INVESTIGATE));
    step('discover',OBJ_SECURITY,engine.discover(OBJ_SECURITY));
  }
  if(p.pistolPicked){
    step('discover',OBJ_SECURITY,engine.discover(OBJ_SECURITY));
    step('step:pistol',OBJ_SECURITY,engine.updateSubObjective(OBJ_SECURITY,'pistol',true));
  }
  if(p.patientDefeated){
    step('discover',OBJ_SECURITY,engine.discover(OBJ_SECURITY));
    step('step:patient',OBJ_SECURITY,engine.updateSubObjective(OBJ_SECURITY,'patient',true));
  }
  if(p.inBriefingPassage){
    step('discover',OBJ_LOCATE,engine.discover(OBJ_LOCATE));
    step('discover',OBJ_SPEAK,engine.discover(OBJ_SPEAK));
  }
  if(p.guideTriggered){
    step('discover',OBJ_LOCATE,engine.discover(OBJ_LOCATE));
    step('complete',OBJ_LOCATE,engine.complete(OBJ_LOCATE));
    step('discover',OBJ_SPEAK,engine.discover(OBJ_SPEAK));
  }
  if(p.briefingComplete){
    step('discover',OBJ_LOCATE,engine.discover(OBJ_LOCATE));
    step('complete',OBJ_LOCATE,engine.complete(OBJ_LOCATE));
    step('discover',OBJ_SPEAK,engine.discover(OBJ_SPEAK));
    step('complete',OBJ_SPEAK,engine.complete(OBJ_SPEAK));
    step('discover',OBJ_INTERLOCKS,engine.discover(OBJ_INTERLOCKS));
  }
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

// ---- live scene probe (reads only approved gameplay state) ------------------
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
    win.tick=function(){
      var res=prev.apply(this,arguments);
      observeNow();
      return res;
    };
  }
  return {ok:true};
}

// ---- view model for the Agent Interface OBJECTIVES view ---------------------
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

// ---- FB-008 save compatibility / legacy derivation --------------------------
// Saves written before FB-010 have no objectives.engine block. Only objectives
// evidenced by authoritative saved gameplay flags are derived; nothing is
// invented. Imported state is silent (no notifications, no replay).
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
  var entries={};
  if(reachedSecurity){
    entries[OBJ_INVESTIGATE]={discovered:true,active:false,completed:true,steps:{}};
  }
  if(pistolPicked||patientDefeated||briefingDone){
    var done=!!(pistolPicked&&patientDefeated);
    entries[OBJ_SECURITY]={discovered:true,active:!done,completed:done,steps:{pistol:!!pistolPicked,patient:!!patientDefeated}};
  }
  if(briefingDone){
    entries[OBJ_LOCATE]={discovered:true,active:false,completed:true,steps:{}};
    entries[OBJ_SPEAK]={discovered:true,active:false,completed:true,steps:{}};
    entries[OBJ_INTERLOCKS]={discovered:true,active:true,completed:false,steps:{'interlock-01':false,'interlock-02':false}};
  }
  return {schema:FO.SCHEMA,schemaVersion:FO.SCHEMA_VERSION,objectives:entries};
}
function restoreFromSave(saveState,opts){
  opts=opts||{};
  try{if(win.FreebuffObjectiveHud&&typeof win.FreebuffObjectiveHud.clear==='function')win.FreebuffObjectiveHud.clear();}catch(e){}
  var block=saveState&&saveState.objectives&&saveState.objectives.engine;
  if(block&&typeof block==='object'){
    var r=engine.importState(block,{silent:true});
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

// ---- documented future integration hooks (not called by normal B2) ---------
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
// Optional association hook: if the referenced POI is ALREADY discovered by the
// approved Rookie map, completing the objective marks that existing POI
// completed. It never creates a POI, never reveals a room/door/POI and is not
// wired to any objective by default (no change to existing map behavior).
function linkMapPoi(objectiveId,poiId,options){
  if(!engine.has(objectiveId))return {ok:false,reason:'unknown-objective'};
  if(typeof poiId!=='string'||!poiId)return {ok:false,reason:'invalid-poi'};
  var m=mapFor(options);
  if(!m||typeof m.getPoi!=='function'||typeof m.completePoi!=='function')return {ok:false,reason:'map-unavailable'};
  if(!m.getPoi(poiId))return {ok:false,reason:'poi-not-discovered'};
  if(engine.isCompleted(objectiveId)){try{m.completePoi(poiId);}catch(e){}return {ok:true,completedNow:true};}
  var off=engine.on('completed',function(ev){
    if(!ev||ev.objectiveId!==objectiveId)return;
    var mm=mapFor(options);
    if(mm&&typeof mm.getPoi==='function'&&typeof mm.completePoi==='function'&&mm.getPoi(poiId)){try{mm.completePoi(poiId);}catch(e){}}
  });
  links.push({objectiveId:objectiveId,poiId:poiId,off:off});
  return {ok:true,completedNow:false,waiting:true};
}

function status(){
  return {
    version:VERSION,sublevel:SUBLEVEL,installed:installed,engine:engine.status(),view:viewModel(SUBLEVEL),
    lockdownCue:lockdownCue(),terminalIndex:checkpointTerminalIndex(),lastProbeAt:lastProbeAt,lastError:lastError,
    links:links.map(function(l){return {objectiveId:l.objectiveId,poiId:l.poiId};})
  };
}

win.FreebuffB2Objectives={
  version:VERSION,sublevel:SUBLEVEL,definitions:DEFINITIONS.map(function(d){return JSON.parse(JSON.stringify(d));}),
  engine:engine,install:install,observeNow:observeNow,syncFromProbe:syncFromProbe,viewModel:viewModel,
  legacySnapshot:legacySnapshot,restoreFromSave:restoreFromSave,
  events:{interlock:interlockEvent},
  hooks:{mapPoi:{link:linkMapPoi},audio:{set:function(fn){return engine.setSoundHook(fn);}}},
  status:status
};
})();
