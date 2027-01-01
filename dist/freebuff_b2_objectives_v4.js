/* FB-011B B2 objective definitions and gameplay observer v4 (campaign).
 * Carries the approved FB-011A B2 behavior (selective objectives, research
 * personnel assigned at arrival and completed by actual scientist contact,
 * security interlocks documented future hook, optional checkpoint terminal)
 * and replaces the FB-011A B1 historical definitions with the FB-011B
 * progressive objective:
 *
 *   b1.access-b2 (historical, sublevel B1, title "Access B2")
 *     step find-elevator-code  "Find the elevator access code"
 *     step access-b2-elevator  "Access the B2 elevator"
 *
 * The campaign page completes step 2 in the live B2 engine only after the
 * real B1 elevator departure and successful B2 initialization; the approved
 * engine then completes the parent and emits OBJECTIVE COMPLETE. Continuing a
 * B2 checkpoint restores the completed parent silently (no replay).
 *
 * Save compatibility/migration (FB-011A / FB-011 / FB-010):
 *   - Old B1 entries b1.find-elevator-code / b1.gain-access-to-b2 are migrated
 *     to the new b1.access-b2 history entry and removed.
 *   - Obsolete FB-011 B1 NPC-location entries (b1.investigate-facility,
 *     b1.reach-service-elevator) are removed; a completed old elevator entry
 *     migrates to completed b1.access-b2.
 *   - In a B2 save (the scene is only reachable after a successful B1->B2
 *     transition) legacy B1 access evidence maps to the completed parent and
 *     both steps completed, so old FB-011A defective B2 arrival saves recover
 *     with the B1 objective already completed and never reactivated.
 *   - Unrelated B2 objective progress (investigate/personnel/interlocks/
 *     terminal) is preserved exactly.
 *
 * B2 objectives (unchanged from FB-011A v3):
 *   b2.investigate-facility        primary  discover: gameplay starts
 *                                           complete: enters security checkpoint
 *   b2.locate-research-personnel   primary  discover: arrival
 *                                           complete: actual scientist contact
 *   b2.release-security-interlocks primary  discover: scientist lockdown cue
 *                                    steps: interlock-01, interlock-02 (future)
 *   b2.optional-review-checkpoint-terminal optional
 *                                           discover: checkpoint terminal opened
 *                                           complete: terminal file opened
 *
 * Registers completion contracts with FreebuffObjectiveContract v1. Future
 * interlock encounters are documented hooks only and are never completed here.
 * API: version(4), engine, definitions, install(), observeNow(), syncFromProbe(),
 * viewModel(), restoreFromSave(), legacySnapshot(), events.interlock(), hooks,
 * status().
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB2Objectives&&win.FreebuffB2Objectives.version>=4)return;
if(win.FreebuffB2Objectives)return;
if(win.FreebuffB1Objectives)throw Error('FB-011B B2 objectives v4 must not run in the B1 window');
var FO=win.FreebuffObjectives;
if(!FO||typeof FO.createObjectiveEngine!=='function')throw Error('FB-011B B2 objectives: objective engine is not loaded');
var VERSION=4,SUBLEVEL='B2';
var B1_ACCESS='b1.access-b2',STEP_CODE='find-elevator-code',STEP_ELEVATOR='access-b2-elevator';
var LEGACY_CODE='b1.find-elevator-code',LEGACY_GAIN='b1.gain-access-to-b2';
var OBSOLETE_B1=['b1.investigate-facility','b1.reach-service-elevator'];
var OBJ_INVESTIGATE='b2.investigate-facility';
var OBJ_LOCATE='b2.locate-research-personnel';
var OBJ_INTERLOCKS='b2.release-security-interlocks';
var OBJ_TERMINAL='b2.optional-review-checkpoint-terminal';
var PATIENT_ID='b2-patient-01',PISTOL_ITEM='pistol-b2-security',SCIENTIST_NPC='b2-scientist-briefing';
var DEFAULT_LOCKDOWN_CUE=8.556;

// Completed B1 history only; never active in B2. No NPC or code location text.
var HISTORICAL_DEFINITIONS=[
  {id:B1_ACCESS,sublevel:'B1',kind:'primary',title:'Access B2',
   description:'Reach B2 through the service elevator.',
   steps:[
     {id:STEP_CODE,title:'Find the elevator access code'},
     {id:STEP_ELEVATOR,title:'Access the B2 elevator'}
   ]}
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
  registerContract();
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

// ---- FB-008/FB-010/FB-011/FB-011A/FB-011B save compatibility ----------------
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
    // A B2 save is only reachable after the successful B1 elevator transition,
    // so the historical B1 access objective is derived as completed history.
    var st={};st[STEP_CODE]=true;st[STEP_ELEVATOR]=true;
    entries[B1_ACCESS]={discovered:true,active:false,completed:true,steps:st};
  }
  if(briefingDone){
    entries[OBJ_INTERLOCKS]={discovered:true,active:true,completed:false,steps:{'interlock-01':false,'interlock-02':false}};
  }
  return {schema:FO.SCHEMA,schemaVersion:FO.SCHEMA_VERSION,objectives:entries};
}
function b2SaveContext(saveState){
  var s=saveState&&typeof saveState==='object'?saveState:{};
  var legacy=s.objectives&&Array.isArray(s.objectives.completed)?s.objectives.completed:[];
  var items=s.items&&Array.isArray(s.items.collected)?s.items.collected:[];
  var enemies=Array.isArray(s.enemies)?s.enemies:[];
  var npc=s.npcs&&s.npcs[SCIENTIST_NPC]?s.npcs[SCIENTIST_NPC]:null;
  var cp=s.checkpointId;
  var patientDefeated=legacy.indexOf('patient-neutralized')>=0||enemies.some(function(e){return e&&e.id===PATIENT_ID&&(e.defeated===true||e.state==='dead');});
  var pistolPicked=legacy.indexOf('pistol-acquired')>=0||items.indexOf(PISTOL_ITEM)>=0;
  var briefingDone=legacy.indexOf('scientist-briefing-complete')>=0||!!(npc&&npc.completed);
  return s.sublevel==='B2'||(typeof cp==='string'&&cp.indexOf('b2-')===0)||briefingDone||pistolPicked||patientDefeated;
}
function completedB1Access(){
  var st={};st[STEP_CODE]=true;st[STEP_ELEVATOR]=true;
  return {discovered:true,active:false,completed:true,steps:st};
}
function sanitizeEngineBlock(block,saveState){
  var copy={schema:block.schema,schemaVersion:block.schemaVersion,objectives:{}};
  var src=block.objectives&&typeof block.objectives==='object'?block.objectives:{};
  var oldCode=null,oldGain=null,oldElevatorCompleted=false,migrated=false;
  for(var id in src){
    if(!Object.prototype.hasOwnProperty.call(src,id))continue;
    if(OBSOLETE_B1.indexOf(id)>=0){
      if(id==='b1.reach-service-elevator'&&src[id]&&src[id].completed)oldElevatorCompleted=true;
      migrated=true;continue;
    }
    if(id===LEGACY_CODE){oldCode=src[id];migrated=true;continue;}
    if(id===LEGACY_GAIN){oldGain=src[id];migrated=true;continue;}
    copy.objectives[id]=src[id];
  }
  var s=saveState&&typeof saveState==='object'?saveState:{};
  var pf=s.persistent&&s.persistent.flags?s.persistent.flags:{};
  var b1=s.b1&&typeof s.b1==='object'?s.b1:{};
  var legacy=s.objectives&&Array.isArray(s.objectives.completed)?s.objectives.completed:[];
  var authorized=!!(pf.b1AccessGranted||b1.b2AccessAuthorized||legacy.indexOf('b1-service-elevator-activated')>=0);
  var b2ctx=b2SaveContext(s);
  if(!copy.objectives[B1_ACCESS]){
    if(oldGain&&oldGain.discovered){
      // FB-011A B1 gain objective: in B2 it is completed history; if somehow
      // active, map to the appropriate incomplete state only outside B2.
      if(oldGain.completed||b2ctx)copy.objectives[B1_ACCESS]=completedB1Access();
      else{
        var stg={};stg[STEP_CODE]=true;stg[STEP_ELEVATOR]=false;
        copy.objectives[B1_ACCESS]={discovered:true,active:true,completed:false,steps:stg};
      }
    }else if(oldCode&&oldCode.discovered){
      if(oldCode.completed&&b2ctx)copy.objectives[B1_ACCESS]=completedB1Access();
      else{
        var stc={};stc[STEP_CODE]=!!oldCode.completed;stc[STEP_ELEVATOR]=false;
        copy.objectives[B1_ACCESS]={discovered:true,active:true,completed:false,steps:stc};
      }
    }else if((oldElevatorCompleted||authorized)&&b2ctx){
      copy.objectives[B1_ACCESS]=completedB1Access();
    }
  }
  return {block:copy,migrated:migrated,oldElevatorCompleted:oldElevatorCompleted};
}
function restoreFromSave(saveState,opts){
  opts=opts||{};
  try{if(win.FreebuffObjectiveHud&&typeof win.FreebuffObjectiveHud.clear==='function')win.FreebuffObjectiveHud.clear();}catch(e){}
  var block=saveState&&saveState.objectives&&saveState.objectives.engine;
  if(block&&typeof block==='object'){
    var clean=sanitizeEngineBlock(block,saveState);
    var r=engine.importState(clean.block,{silent:true});
    if(r.ok)return {ok:true,mode:clean.migrated?'engine-migrated':'engine',restored:r.restored,preserved:r.preserved,obsoleteB1Removed:true,migratedB1:clean.migrated,warnings:r.warnings||[]};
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

// ---- completion contract registration (FB-011B Correction B) --------------
function registerContract(){
  var C=win.FreebuffObjectiveContract;
  if(!C||typeof C.register!=='function')return;
  var st={};
  st[STEP_CODE]={kind:'event',event:'B1 readable Post-it opened (openInspect key "codeNote") OR authorizeDevice/isAuthorized("b2-elevator") accepted fallback (recorded in B1)'};
  st[STEP_ELEVATOR]={kind:'event',event:'Campaign page B2 transition success: FreebuffB2Objectives.engine.updateSubObjective("b1.access-b2","access-b2-elevator",true) after B2 gameplay entry is ready; engine completes parent'};
  C.registerMany({
    'b1.access-b2':{completion:{kind:'steps'},steps:st,
      notes:'Historical B1 objective in B2. Completed only by the real B1->B2 transition; restored as completed history.'},
    'b2.investigate-facility':{completion:{kind:'event',event:'B2 runtime ready and Frank enters the security checkpoint zone (probe.inSecurityRoom: get(px,pz)===security)'},
      notes:'Assigned by syncFromProbe at runtimeReady; completed on entering the checkpoint room.'},
    'b2.locate-research-personnel':{completion:{kind:'event',event:'B2 runtime ready and actual scientist contact: B2BriefingRuntime.audit().guide.triggered===true or briefing state completed'},
      notes:'Assigned at B2 arrival; completed only by the approved scientist briefing contact.'},
    'b2.release-security-interlocks':{completion:{kind:'steps'},future:true,
      steps:{
        'interlock-01':{kind:'event',future:true,event:'Future Security Interlock encounter (not implemented): on authoritative interlock completion call FreebuffB2Objectives.events.interlock("01",{completed:true})',notes:'Unfinished FB-012+ content. Never called by the B2 preview.'},
        'interlock-02':{kind:'event',future:true,event:'Future Security Interlock encounter (not implemented): on authoritative interlock completion call FreebuffB2Objectives.events.interlock("02",{completed:true})',notes:'Unfinished FB-012+ content. Never called by the B2 preview.'}
      },
      notes:'Assigned by the approved scientist lockdown cue. Remains active until the future interlock encounters are implemented; no completion is fabricated.'},
    'b2.optional-review-checkpoint-terminal':{completion:{kind:'event',event:'Checkpoint terminal page opened: probe.activeTerminal===terminalIndex (SECURITY OPERATIONS / Checkpoint) and terminalPage>=0'},
      notes:'Discovered when the checkpoint terminal opens; completed when a terminal file page is displayed.'}
  });
  try{C.validateEngine(engine,{warn:true,source:'B2 objectives v4'});}catch(e){lastError='contract: '+e.message;}
}
function status(){
  return {
    version:VERSION,sublevel:SUBLEVEL,installed:installed,engine:engine.status(),view:viewModel(SUBLEVEL),
    lockdownCue:lockdownCue(),terminalIndex:checkpointTerminalIndex(),lastProbeAt:lastProbeAt,lastError:lastError,
    objectiveIds:{b1Access:B1_ACCESS,code:STEP_CODE,elevator:STEP_ELEVATOR,investigate:OBJ_INVESTIGATE,locate:OBJ_LOCATE,interlocks:OBJ_INTERLOCKS,terminal:OBJ_TERMINAL},
    carryForwardCorrections:{selectiveObjectives:true,personnelAssignedAtArrival:true,obsoleteB1ObjectivesRemoved:true,progressiveB1Access:true},
    contract:(win.FreebuffObjectiveContract&&win.FreebuffObjectiveContract.report)?win.FreebuffObjectiveContract.report():null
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
