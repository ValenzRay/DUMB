/* FB-011B B1 objective definitions and gameplay observer v3.
 * Reuses the approved FB-010 objective engine and notification HUD unchanged.
 * Replaces the FB-011A two-objective sequence with one progressive primary
 * objective:
 *
 *   b1.access-b2 (primary, sublevel B1, title "Access B2")
 *     step find-elevator-code  "Find the elevator access code"
 *     step access-b2-elevator  "Access the B2 elevator"
 *
 * Authoritative gameplay bindings:
 *   - Keypad discovery: existing openSecurity('b2-elevator') actually opens the
 *     locked keypad panel -> panelSeen latch; when the panel closes the parent
 *     is assigned (NEW OBJECTIVE). Step 2 is progressively hidden until step 1
 *     is done.
 *   - Code discovery (Post-it): existing openInspect('codeNote',...) actually
 *     opens the readable Post-it presentation -> codeSeen latch; if the parent
 *     is already assigned, step 1 completes immediately (OBJECTIVE UPDATED,
 *     queued by the approved HUD while the readable overlay is open and shown
 *     when it closes). Walking near or looking at the note never registers it.
 *   - Post-it before keypad: codeSeen latched internally, NO objective and NO
 *     notification. The later keypad discovery assigns "Access B2" with step 1
 *     already satisfied (silent pre-satisfied step, no redundant UPDATED toast).
 *   - Code-entry fallback: existing authorizeDevice/isAuthorized('b2-elevator')
 *     or the encounter's existing access grant satisfies code discovery.
 *   - Parent completion: ONLY the campaign page after the real B1 elevator
 *     departure, successful B2 initialization, and live B2 objective update
 *     (FreebuffB2Objectives.engine.updateSubObjective('b1.access-b2',
 *     'access-b2-elevator',true)). B1 departure itself never completes it.
 *   - Repeated interactions are safe (latches + idempotent engine calls).
 *
 * Persistence: B1 save adapter v2 stores objectives.discovery={panelSeen,
 * codeSeen} alongside the engine snapshot. Restores clear the HUD silently and
 * replace the whole objective state; historical notifications never replay.
 * Old FB-011A ids (b1.find-elevator-code, b1.gain-access-to-b2) are migrated to
 * b1.access-b2; obsolete FB-011 ids (b1.investigate-facility,
 * b1.reach-service-elevator) are stripped. Unrelated progress is preserved.
 *
 * Registers its completion contracts with FreebuffObjectiveContract v1.
 * API: version(3), engine, definitions, install(), observeNow(), syncFromProbe(),
 * viewModel(), restoreFromSave(), legacySnapshot(), discoverySnapshot(),
 * events.elevatorDeparture(), hooks.audio, status().
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB1Objectives&&win.FreebuffB1Objectives.version>=3)return;
if(win.FreebuffB1Objectives)return;
var FO=win.FreebuffObjectives;
if(!FO||typeof FO.createObjectiveEngine!=='function')throw Error('FB-011B B1 objectives: objective engine is not loaded');
var VERSION=3,SUBLEVEL='B1';
var OBJ_ACCESS='b1.access-b2';
var STEP_CODE='find-elevator-code',STEP_ELEVATOR='access-b2-elevator';
var LEGACY_CODE='b1.find-elevator-code',LEGACY_GAIN='b1.gain-access-to-b2';
var OBSOLETE=['b1.investigate-facility','b1.reach-service-elevator'];
var DEFINITIONS=[
  {id:OBJ_ACCESS,sublevel:SUBLEVEL,kind:'primary',title:'Access B2',
   description:'Reach B2 through the service elevator.',
   steps:[
     {id:STEP_CODE,title:'Find the elevator access code'},
     {id:STEP_ELEVATOR,title:'Access the B2 elevator'}
   ]}
];
var engine=FO.createObjectiveEngine({now:function(){return Date.now();}});
engine.registerObjectives(DEFINITIONS);
var installed=false,panelSeen=false,codeSeen=false,departing=false,lastError=null,lastProbeAt=0;

function accessGranted(){
  try{if(typeof isAuthorized==='function'&&isAuthorized('b2-elevator'))return true;}catch(e){}
  try{if(typeof progression!=='undefined'&&progression&&progression.resolved)return true;}catch(e){}
  return false;
}
function probeScene(){
  var p={ready:false,panelSeen:panelSeen,codeSeen:codeSeen,panelOpen:false,authorized:false,resolved:false,count:0,departing:departing};
  try{p.ready=!!(typeof releaseStarted!=='undefined'&&releaseStarted)&&!!playerStatus.health;}catch(e){lastError='probe ready: '+e.message;}
  try{p.panelOpen=typeof activeSecurity!=='undefined'&&!!activeSecurity;}catch(e){}
  try{p.authorized=typeof isAuthorized==='function'&&!!isAuthorized('b2-elevator');}catch(e){}
  try{p.resolved=!!progression.resolved;}catch(e){}
  try{p.count=progression.count||0;}catch(e){}
  return p;
}
function setStep1Silent(){
  try{
    var snap=engine.exportState(),rec=snap&&snap.objectives?snap.objectives[OBJ_ACCESS]:null;
    if(rec&&rec.steps&&!rec.steps[STEP_CODE]){
      rec.steps[STEP_CODE]=true;
      engine.importState(snap,{silent:true});
    }
  }catch(e){lastError='silent-step: '+e.message;}
}
function syncFromProbe(probe){
  var p=probe||{},out=[];lastProbeAt=Date.now();
  if(!p.ready)return {ok:true,changed:out,skipped:'runtime-not-ready'};
  if(p.panelSeen)panelSeen=true;
  var granted=!!(p.authorized||p.resolved);
  if(p.codeSeen||granted)codeSeen=true;
  // Defer objective notifications until the keypad modal closes so the
  // approved FB-010 HUD suppression never drops the NEW OBJECTIVE toast.
  if(p.panelOpen)return {ok:true,changed:out,skipped:'keypad-open'};
  function step(name,id,r){if(r&&r.changed)out.push({action:name,id:id});return r;}
  // Assignment: keypad discovered, or access already granted (code-entry
  // fallback / encounter unlock). A Post-it read alone never assigns.
  if((panelSeen||granted)&&!engine.isDiscovered(OBJ_ACCESS)){
    step('discover',OBJ_ACCESS,engine.discover(OBJ_ACCESS));
    if(codeSeen||granted){
      // Step 1 is already satisfied at assignment time: set it without a
      // redundant OBJECTIVE UPDATED notification immediately after NEW.
      setStep1Silent();out.push({action:'pre-satisfied-step',id:OBJ_ACCESS,stepId:STEP_CODE});
    }
  }
  if(engine.isDiscovered(OBJ_ACCESS)&&!engine.isCompleted(OBJ_ACCESS)){
    var st=engine.getState(OBJ_ACCESS);
    if(st&&!st.steps[STEP_CODE]&&(codeSeen||granted)){
      step('complete-step',OBJ_ACCESS,engine.updateSubObjective(OBJ_ACCESS,STEP_CODE,true));
    }
  }
  return {ok:true,changed:out};
}
function observeNow(){
  try{return syncFromProbe(probeScene());}catch(e){lastError='observe: '+e.message;return {ok:false,reason:lastError,changed:[]};}
}
function markCodeSeen(source){
  if(codeSeen)return;
  codeSeen=true;
  try{observeNow();}catch(e){lastError='code-seen: '+e.message;}
}
function install(){
  if(installed)return {ok:true,already:true};
  installed=true;
  // Existing locked keypad interaction (read-only latch; original still runs).
  try{
    if(typeof win.openSecurity==='function'&&!win.openSecurity.__fb011bWrapped){
      var origOpen=win.openSecurity;
      win.openSecurity=function(id){
        var r=origOpen.apply(this,arguments);
        try{if(r&&id==='b2-elevator'&&!(typeof isAuthorized==='function'&&isAuthorized(id)))panelSeen=true;}catch(e){}
        return r;
      };
      win.openSecurity.__fb011bWrapped=true;
    }
  }catch(e){lastError='install keypad: '+e.message;}
  // Existing readable Post-it presentation: openInspect('codeNote',...) that
  // really opens the readable overlay registers authoritative discovery.
  try{
    if(typeof win.openInspect==='function'&&!win.openInspect.__fb011bWrapped){
      var origInspect=win.openInspect;
      win.openInspect=function(key){
        var r=origInspect.apply(this,arguments);
        try{
          if(key==='codeNote'){
            var opened=false;
            try{opened=(typeof inspecting!=='undefined'&&inspecting===true);}catch(e){opened=true;}
            if(opened)markCodeSeen('post-it');
          }
        }catch(e){lastError='inspect latch: '+e.message;}
        return r;
      };
      win.openInspect.__fb011bWrapped=true;
    }
  }catch(e){lastError='install post-it: '+e.message;}
  var prev=win.update;
  if(typeof prev==='function'){
    win.update=function(){var r=prev.apply(this,arguments);observeNow();return r;};
  }
  observeNow();
  registerContract();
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
  function disclose(o){
    o.requires=requiresOf(o);
    if(o.id===OBJ_ACCESS&&!o.completed&&Array.isArray(o.steps)){
      var codeDone=false;
      for(var i=0;i<o.steps.length;i++)if(o.steps[i].id===STEP_CODE&&o.steps[i].done)codeDone=true;
      // Progressive disclosure: step 2 is hidden until step 1 is completed.
      if(!codeDone)o.steps=o.steps.filter(function(s){return s.id===STEP_CODE;});
    }
    return o;
  }
  ['primary','optional','completed'].forEach(function(k){vis[k].forEach(disclose);});
  var sections=[];
  if(vis.primary.length)sections.push({key:'primary',title:'PRIMARY OBJECTIVES',items:vis.primary});
  if(vis.optional.length)sections.push({key:'optional',title:'OPTIONAL OBJECTIVES',items:vis.optional});
  if(vis.completed.length)sections.push({key:'completed',title:'COMPLETED OBJECTIVES',items:vis.completed});
  return {sublevel:filter,sections:sections,total:vis.primary.length+vis.optional.length+vis.completed.length};
}

// ---- FB-008/FB-011/FB-011A/FB-011B save compatibility ----------------------
function sanitizeEngineBlock(block,saveState,discovery){
  var copy={schema:block.schema,schemaVersion:block.schemaVersion,objectives:{}};
  var src=block.objectives&&typeof block.objectives==='object'?block.objectives:{};
  var oldCode=null,oldGain=null;
  for(var id in src){
    if(!Object.prototype.hasOwnProperty.call(src,id))continue;
    if(OBSOLETE.indexOf(id)>=0)continue;
    if(id===LEGACY_CODE){oldCode=src[id];continue;}
    if(id===LEGACY_GAIN){oldGain=src[id];continue;}
    copy.objectives[id]=src[id];
  }
  var s=saveState&&typeof saveState==='object'?saveState:{};
  var b1=s.b1&&typeof s.b1==='object'?s.b1:{};
  var flags=s.objectives&&Array.isArray(s.objectives.completed)?s.objectives.completed:[];
  var authorized=!!b1.b2AccessAuthorized||flags.indexOf('b1-service-elevator-activated')>=0||!!(b1.progression&&b1.progression.resolved);
  if(!copy.objectives[OBJ_ACCESS]){
    if(oldGain&&oldGain.discovered){
      var done=!!oldGain.completed;
      copy.objectives[OBJ_ACCESS]={discovered:true,active:!done,completed:done,
        steps:(function(){var st={};st[STEP_CODE]=true;st[STEP_ELEVATOR]=done;return st;})()};
    }else if(oldCode&&oldCode.discovered){
      var st2={};st2[STEP_CODE]=!!oldCode.completed;st2[STEP_ELEVATOR]=false;
      copy.objectives[OBJ_ACCESS]={discovered:true,active:true,completed:false,steps:st2};
    }else if(authorized){
      var st3={};st3[STEP_CODE]=true;st3[STEP_ELEVATOR]=false;
      copy.objectives[OBJ_ACCESS]={discovered:true,active:true,completed:false,steps:st3};
    }
  }
  // Derive latches from persisted discovery plus authoritative legacy facts.
  var latches={panelSeen:false,codeSeen:false};
  if(discovery&&typeof discovery==='object'){
    latches.panelSeen=!!discovery.panelSeen;
    latches.codeSeen=!!discovery.codeSeen;
  }
  var parent=copy.objectives[OBJ_ACCESS];
  if(parent&&parent.discovered){
    latches.panelSeen=true;
    if(parent.steps&&(parent.steps[STEP_CODE]||parent.steps[STEP_ELEVATOR]||parent.completed))latches.codeSeen=true;
  }
  if(oldCode&&oldCode.discovered){latches.panelSeen=true;if(oldCode.completed)latches.codeSeen=true;}
  if(oldGain&&oldGain.discovered){latches.panelSeen=true;latches.codeSeen=true;}
  if(authorized){latches.codeSeen=true;if(!discovery)latches.panelSeen=true;}
  return {block:copy,latches:latches,authorized:authorized,migrated:!!(oldCode||oldGain)};
}
function legacySnapshot(saveState){
  var s=saveState&&typeof saveState==='object'?saveState:{};
  var b1=s.b1&&typeof s.b1==='object'?s.b1:{};
  var flags=s.objectives&&Array.isArray(s.objectives.completed)?s.objectives.completed:[];
  var authorized=!!b1.b2AccessAuthorized||flags.indexOf('b1-service-elevator-activated')>=0||!!(b1.progression&&b1.progression.resolved);
  var entries={};
  if(authorized){
    var st={};st[STEP_CODE]=true;st[STEP_ELEVATOR]=false;
    entries[OBJ_ACCESS]={discovered:true,active:!departing,completed:false,steps:st};
  }
  return {schema:FO.SCHEMA,schemaVersion:FO.SCHEMA_VERSION,objectives:entries};
}
function restoreFromSave(saveState,opts){
  opts=opts||{};
  try{if(win.FreebuffObjectiveHud&&typeof win.FreebuffObjectiveHud.clear==='function')win.FreebuffObjectiveHud.clear();}catch(e){}
  var s=saveState&&typeof saveState==='object'?saveState:{};
  var block=s.objectives&&s.objectives.engine;
  var discovery=s.objectives&&s.objectives.discovery&&typeof s.objectives.discovery==='object'?s.objectives.discovery:null;
  departing=!!(s.objectives&&Array.isArray(s.objectives.completed)&&s.objectives.completed.indexOf('b1-service-elevator-activated')>=0);
  var latches={panelSeen:false,codeSeen:false};
  if(discovery){latches.panelSeen=!!discovery.panelSeen;latches.codeSeen=!!discovery.codeSeen;}
  var result=null;
  if(block&&typeof block==='object'){
    var clean=sanitizeEngineBlock(block,s,discovery);
    latches=clean.latches;
    var r=engine.importState(clean.block,{silent:true});
    if(r.ok)result={ok:true,mode:clean.migrated?'engine-migrated':'engine',restored:r.restored,preserved:r.preserved,
      migratedB1:clean.migrated,warnings:r.warnings||[]};
    else{
      var derived=legacySnapshot(s);
      var fallback=engine.importState(derived,{silent:true});
      latches={panelSeen:!!(clean.authorized),codeSeen:!!clean.authorized};
      result={ok:fallback.ok,mode:'legacy-fallback',restored:fallback.restored,preserved:fallback.preserved,
        warnings:['engine-state-'+r.reason].concat(fallback.warnings||[])};
    }
  }else{
    var snap=legacySnapshot(s);
    var count=Object.keys(snap.objectives).length;
    var res=engine.importState(snap,{silent:true});
    if(count){latches.panelSeen=true;latches.codeSeen=true;}
    result={ok:res.ok,mode:count?'legacy-derived':'legacy-empty',restored:res.restored,preserved:res.preserved,warnings:res.warnings||[]};
  }
  panelSeen=!!latches.panelSeen;codeSeen=!!latches.codeSeen;
  return result;
}
function discoverySnapshot(){return {panelSeen:!!panelSeen,codeSeen:!!codeSeen};}
function status(){
  return {version:VERSION,sublevel:SUBLEVEL,installed:installed,engine:engine.status(),view:viewModel(SUBLEVEL),
    panelSeen:panelSeen,codeSeen:codeSeen,departing:departing,lastProbeAt:lastProbeAt,lastError:lastError,
    discovery:discoverySnapshot(),objectiveIds:{accessB2:OBJ_ACCESS,code:STEP_CODE,elevator:STEP_ELEVATOR},
    legacyIds:{code:LEGACY_CODE,gainAccess:LEGACY_GAIN},obsoleteRemoved:OBSOLETE.slice(),
    contract:(win.FreebuffObjectiveContract&&win.FreebuffObjectiveContract.report)?win.FreebuffObjectiveContract.report():null};
}

// ---- completion contract registration (FB-011B Correction B) --------------
function registerContract(){
  var C=win.FreebuffObjectiveContract;
  if(!C||typeof C.register!=='function')return;
  C.register(OBJ_ACCESS,{
    completion:{kind:'steps'},
    steps:(function(){
      var st={};
      st[STEP_CODE]={kind:'event',event:'B1 readable Post-it opened (openInspect key "codeNote" sets inspecting) OR challenge fallback: authorizeDevice/isAuthorized("b2-elevator") accepted / B1 encounter access grant'};
      st[STEP_ELEVATOR]={kind:'event',event:'Campaign page B2 transition success: after B2 gameplay entry is ready, live B2 engine FreebuffB2Objectives.engine.updateSubObjective("b1.access-b2","access-b2-elevator",true) completes this step and the parent before the B2 arrival checkpoint is written'};
      return st;
    })(),
    notes:'Parent completes automatically in the approved FB-010 engine when both required steps are done.'
  });
  try{C.validateEngine(engine,{warn:true,source:'B1 objectives v3'});}catch(e){lastError='contract: '+e.message;}
}
win.FreebuffB1Objectives={
  version:VERSION,sublevel:SUBLEVEL,definitions:DEFINITIONS.map(function(d){return JSON.parse(JSON.stringify(d));}),
  engine:engine,install:install,observeNow:observeNow,syncFromProbe:syncFromProbe,viewModel:viewModel,
  legacySnapshot:legacySnapshot,restoreFromSave:restoreFromSave,discoverySnapshot:discoverySnapshot,
  events:{elevatorDeparture:elevatorDeparture},
  hooks:{audio:{set:function(fn){return engine.setSoundHook(fn);}}},
  status:status
};
})();
