/* FB-011B campaign launcher logic v3.
 * Loaded by playtest_freebuff_campaign_v3.html after the approved FB-008 save
 * engine and the FB-011 campaign manager. Direct baseline: FB-011A page v2.
 * FB-011B adds:
 *   - FreebuffObjectiveContract v1 loaded before the objective adapters, with
 *     dev-only validation of every registered objective's completion binding;
 *   - B1 objectives v3 (progressive "Access B2" + Post-it code discovery and
 *     keypad/code-entry fallback) and B1 save v2 (persists discovery latches);
 *   - B2 objectives v4 (historical b1.access-b2, FB-011A/legacy migration,
 *     B2 behavior unchanged) and the B2 entry path v2 (no timer auto-click
 *     outside a user gesture when audio is gesture-gated; operational
 *     readiness check; preserves the previous valid checkpoint until ready);
 *   - B1->B2 transition completes "Access the B2 elevator" in the live B2
 *     engine only after B2 entry is operational, completing "Access B2"
 *     before the valid B2 arrival checkpoint is committed.
 */
(function(){
'use strict';
var SAVE_KEY='dumb_campaign_save_v1';
var stage=document.getElementById('stage'),fade=document.getElementById('fade'),gate=document.getElementById('gate');
var gateStatus=document.getElementById('gateStatus'),saveInfo=document.getElementById('saveInfo'),storageNote=document.getElementById('storageNote');
var newBtn=document.getElementById('newGame'),contBtn=document.getElementById('continueGame'),confirmBox=document.getElementById('confirmBox');
var confirmText=document.getElementById('confirmText'),confirmBtn=document.getElementById('confirmNew'),cancelBtn=document.getElementById('cancelNew');
var errorPanel=document.getElementById('errorPanel'),errorText=document.getElementById('errorText'),retryBtn=document.getElementById('retryTransition'),recoverBtn=document.getElementById('recoverCheckpoint');

var save=FreebuffSave.createSaveEngine({key:SAVE_KEY});
var campaign=FreebuffCampaign.createCampaign({save:save});
campaign.registerSublevel('B1',{title:'Reception / Administration',playable:true,scene:'dumb_b1_v81.html',checkpointId:'b1-arrival'});
campaign.registerSublevel('B2',{title:'Medical Intake / Triage',playable:true,scene:'playtest_b2_scientist_v81_scene.html',checkpointId:'b2-entry'});

var starting=false,pageMode='gate',activeGameWindow=null,transitionRunning=false,gateMessage='',lastError='';

function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function waitFor(fn,ms,label){
  return new Promise(function(resolve,reject){
    var t0=Date.now();
    (function tick(){
      var v=false;try{v=fn();}catch(e){}
      if(v){resolve(v);return;}
      if(Date.now()-t0>ms){reject(Error((label||'wait')+' timed out'));return;}
      setTimeout(tick,60);
    })();
  });
}
function loadScript(d,src){
  return new Promise(function(ok,no){
    var s=d.createElement('script');
    s.src=new URL(src,location.href).href;
    s.onload=function(){ok();};
    s.onerror=function(){no(Error('Unable to load '+src));};
    (d.head||d.body||d.documentElement).appendChild(s);
  });
}
function fmtTime(t){try{return new Date(t).toLocaleString();}catch(e){return String(t);}}
function sublevelLabel(id){
  if(id==='B1')return 'B1 RECEPTION / ADMINISTRATION';
  if(id==='B2')return 'B2 MEDICAL INTAKE / TRIAGE';
  return String(id||'\u2014');
}
function setFade(on){fade.style.opacity=on?'1':'0';}
function unloadStage(){try{stage.src='about:blank';}catch(e){}}
function setControls(){newBtn.disabled=starting;contBtn.disabled=starting;confirmBtn.disabled=starting;cancelBtn.disabled=starting;}
function refreshGate(){
  var p=campaign.peek();
  if(p.valid){
    var c=p.checkpoint;
    saveInfo.textContent='Saved progress: '+c.difficulty.toUpperCase()+' \u00b7 '+sublevelLabel(c.sublevel)+' \u00b7 '+c.label+' \u00b7 health '+Math.round(c.health)+'% \u00b7 '+fmtTime(c.savedAt);
    contBtn.hidden=false;
  }else{
    if(p.exists&&p.reason==='sublevel-not-playable')saveInfo.textContent='Saved progress is for a sublevel that is not installed in this demonstration. Continue Game is unavailable; a new game replaces it.';
    else saveInfo.textContent=p.exists?'Saved data is unreadable or from an unsupported version ('+p.reason+'). Continue Game is unavailable; a new game replaces it.':'No saved progress.';
    contBtn.hidden=true;confirmBox.hidden=true;
  }
  storageNote.textContent=p.storage&&p.storage.persistent?'':'Storage is unavailable in this browser. Progress will be kept in memory only and will not survive a reload.';
  gateStatus.textContent=gateMessage||(starting?'Loading\u2026':'Ready. Choose NEW GAME or CONTINUE GAME.');
  setControls();
}
function showGate(){
  gate.hidden=false;errorPanel.hidden=true;setFade(false);refreshGate();
  try{campaign.resetTransition();}catch(e){}
}
function failToGate(message){
  starting=false;pageMode='gate';transitionRunning=false;gateMessage=String(message||'Unable to start');
  unloadStage();activeGameWindow=null;try{campaign.setActiveSublevel(null);}catch(e){}
  gate.hidden=false;errorPanel.hidden=true;setFade(false);
  gateStatus.textContent=gateMessage;setControls();refreshGate();
}
function showError(message){
  errorText.textContent=String(message||'Unknown transition failure')+' The previous valid checkpoint was kept. Retry the transition or continue from the saved checkpoint.';
  errorPanel.hidden=false;
}
function pageApi(){return window.FreebuffCampaignPage;}

// ---- approved B1 scripts + campaign v2 scripts ------------------------------
var APPROVED_B1=[
  'v62_frank_geometry_atlas.js','v61_hud_review_data.js','b1_completed_frank_v1.js','v64_restroom_action_guard.js',
  'b1_completed_atlas_loader_v2.js','b1_guard_true3d_v1.js','frank_hud_v8_shared.js','frank_hud_v8_b1.js'
];
async function injectApprovedB1Scripts(w,d){
  for(var i=0;i<APPROVED_B1.length;i++){
    var src=APPROVED_B1[i];
    await loadScript(d,src);
    if(src==='b1_completed_frank_v1.js'){var ok=await w.V61_READY;if(!ok)throw Error('Frank B1 model did not initialize');}
  }
  await Promise.all([w.B1_SURVIVOR_ATLAS_READY,w.B1_GUARD_TRUE3D_READY]);
}
async function bootB1CampaignScripts(w,difficulty){
  w.FREEBUFF_MAP_MODE=difficulty;
  var d=w.document,scripts=[];
  if(difficulty==='rookie')scripts.push('freebuff_map_v3.js','freebuff_map_save_v1.js','freebuff_b1_map_v1.js');
  scripts.push('freebuff_b1_encounter_v2.js','freebuff_agent_settings_v1.js','freebuff_agent_audio_v2.js','freebuff_agent_pause_v1.js',
    'freebuff_objective_engine_v1.js','freebuff_objective_contract_v1.js','freebuff_b1_objectives_v3.js','freebuff_objective_hud_v1.js',
    'freebuff_b1_save_v2.js','freebuff_b1_agent_v2.js','freebuff_agent_interface_v2.js','freebuff_b1_ui_v2.js',
    'freebuff_b1_survivor_audio_v1.js');
  for(var i=0;i<scripts.length;i++)await loadScript(d,scripts[i]);
  if(difficulty==='rookie'&&!w.FREEBUFF_B1_MAP_READY)throw Error('B1 Rookie map did not initialize');
  if(!w.FreebuffAgentHost||!w.FreebuffAgentInterface)throw Error('B1 Agent Interface did not initialize');
  if(!w.FreebuffB1Objectives||w.FreebuffB1Objectives.version<3)throw Error('B1 objectives v3 did not initialize');
  if(!w.FreebuffB1Save||w.FreebuffB1Save.adapterVersion<2)throw Error('B1 save adapter v2 did not initialize');
  if(!w.FreebuffObjectiveContract||w.FreebuffObjectiveContract.version<1)throw Error('Objective contract v1 did not initialize');
  if(!w.FREEBUFF_B1_ENCOUNTER_V2_READY)throw Error('B1 patient encounter v2 did not initialize');
  if(!w.FreebuffB1SurvivorAudio)throw Error('B1 survivor audio preload did not initialize');
}
function installB1EnterTap(w){
  var d=w.document;
  var btn=d.getElementById('fb011-b1-enter');
  if(!btn){
    btn=d.createElement('button');btn.id='fb011-b1-enter';btn.type='button';
    btn.textContent='D.U.M.B. // B1 \u2014 TAP TO CONTINUE';
    btn.style.cssText='position:fixed;inset:0;z-index:3000;width:100%;height:100%;border:0;background:#101713;color:#d7e8d2;font:bold 16px monospace;letter-spacing:.08em;touch-action:manipulation;';
    d.body.appendChild(btn);
  }
  btn.addEventListener('click',async function(){
    if(btn.disabled)return;btn.disabled=true;btn.textContent='ENTERING B1\u2026';
    try{
      w.DUMB_GAME.unlock();
      await w.DUMB_GAME.start();
      try{btn.remove();}catch(e){}
      pageMode='b1';activeGameWindow=w;starting=false;campaign.setActiveSublevel('B1');
    }catch(e){
      btn.disabled=false;btn.textContent='TAP TO RETRY \u2014 '+String(e&&e.message||e);
    }
  });
}

// ---- B1: approved front-end New Game ---------------------------------------
async function launchB1FrontEnd(){
  pageMode='b1';starting=true;activeGameWindow=null;
  setFade(true);
  stage.src='playtest_b1_demo_v1.html';
  await waitFor(function(){try{return stage.contentDocument&&stage.contentDocument.readyState==='complete';}catch(e){return false;}},20000,'B1 front-end');
  setFade(false);
  var demoWin=stage.contentWindow;
  await waitFor(function(){try{var d=demoWin.document,g=d&&d.getElementById('game');return !!(g&&g.contentWindow&&g.contentWindow.DUMB_GAME);}catch(e){return false;}},30000,'B1 game frame');
  var demoDoc=demoWin.document,gameFrame=demoDoc.getElementById('game'),w=gameFrame.contentWindow;
  var api=w.DUMB_GAME,origPrepare=api.prepare.bind(api);
  api.prepare=async function(dry,mode){
    var difficulty=mode==='veteran'?'veteran':'rookie';
    var r=await origPrepare(dry,mode);
    await bootB1CampaignScripts(w,difficulty);
    w.FreebuffB1Objectives.install();
    w.FreebuffB1Save.install({difficulty:difficulty,restored:false});
    var saved=w.FreebuffB1Save.saveCheckpoint('b1-arrival','B1 arrival');
    if(!saved||!saved.ok)throw Error('could not write the B1 arrival checkpoint: '+((saved&&saved.reason)||'unknown'));
    campaign.setActiveSublevel('B1');
    activeGameWindow=w;pageMode='b1';starting=false;
    return r;
  };
}

// ---- B1: Continue / Restart ------------------------------------------------
async function launchB1Resume(state,opts){
  opts=opts||{};
  pageMode='b1';starting=true;activeGameWindow=null;
  setFade(true);
  stage.src='dumb_b1_v81.html';
  await waitFor(function(){try{return stage.contentDocument&&stage.contentDocument.readyState==='complete'&&stage.contentWindow.DUMB_GAME;}catch(e){return false;}},30000,'B1 scene');
  var w=stage.contentWindow;
  var difficulty=state.difficulty==='veteran'?'veteran':'rookie';
  await bootB1CampaignScripts(w,difficulty);
  await w.DUMB_GAME.prepare(null,difficulty);
  await injectApprovedB1Scripts(w,w.document);
  w.FreebuffB1Objectives.install();
  w.FreebuffB1Save.install({difficulty:difficulty,restored:true});
  var rr=w.FreebuffB1Save.restore(state);
  if(!rr||!rr.ok)throw Error('could not restore the B1 checkpoint: '+((rr&&rr.reason)||'unknown'));
  activeGameWindow=w;
  installB1EnterTap(w);
  setFade(false);
  refreshGate();
}

// ---- B2 scene preparation ---------------------------------------------------
async function prepareB2Scene(w){
  var d=w.document;
  var deps=['frank_mh2a_data.js','maintenance_mh_v1_data.js','research_mh_v1_data.js','security_mh_v1_data.js','b1_survivors_d042d.js',
    'patient_mesh_d0452.js','patient_rig_d0453.js','b2_patient_variants_v1.js','patient_combat_voices_c4a_v2.js','beretta_two_hand_art_v2.js',
    'combat_feedback_v1.js','b2_reanimation_voice_v1.js','b2_patient_approved_geometry_v81.js','frank_hud_v81_checkpoint_bridge_v2.js',
    'frank_hud_v81_shared.js','freebuff_b2_holster_v1.js','frank_hud_v81_b2.js'];
  for(var i=0;i<deps.length;i++)await loadScript(d,deps[i]);
  if(!w.FrankHUDB2State)throw Error('B2 save bridge did not initialize');
  if(!w.FrankHUDCheckpointView||!w.FREEBUFF_B2_HOLSTER_READY)throw Error('B2 integration not initialized');
  await w.FRANK_HUD_V8_READY;
  await loadScript(d,'freebuff_b2_flicker_v1.js');
  if(!w.FREEBUFF_B2_FLICKER_READY)throw Error('FB-002 flicker patch not applied');
}
function b2EngineProxy(){
  var proxy=Object.assign({},save);
  proxy.saveCheckpoint=function(sublevel,checkpointId,state,meta){
    try{
      var copy=JSON.parse(JSON.stringify(state));
      var pers=campaign.persistentFromState(copy);
      if(pers)copy.persistent=pers;
      return save.saveCheckpoint(sublevel,checkpointId,copy,meta);
    }catch(e){return save.saveCheckpoint(sublevel,checkpointId,state,meta);}
  };
  return proxy;
}
async function bootB2CampaignScripts(w,difficulty,opts){
  opts=opts||{};
  w.FREEBUFF_MAP_MODE=difficulty;
  var d=w.document;
  if(difficulty==='rookie'){
    await loadScript(d,'freebuff_map_v3.js');
    await loadScript(d,'freebuff_map_save_v1.js');
    await loadScript(d,'freebuff_b2_map_v3.js');
    if(!w.FREEBUFF_B2_MAP_READY)throw Error('B2 Rookie map did not initialize');
    if(!w.FreebuffMap||w.FreebuffMap.saveExtension!==1)throw Error('Map save extension did not load');
  }
  await loadScript(d,'freebuff_objective_engine_v1.js');
  await loadScript(d,'freebuff_objective_contract_v1.js');
  await loadScript(d,'freebuff_b2_objectives_v4.js');
  if(!w.FreebuffObjectives||!w.FreebuffObjectiveContract||!w.FreebuffB2Objectives||w.FreebuffB2Objectives.version<4)throw Error('B2 objective engine v4 did not initialize');
  await loadScript(d,'freebuff_b2_save_v2.js');
  if(!w.FreebuffB2Save)throw Error('B2 save adapter did not initialize');
  var api=w.FreebuffB2Save;
  api.install({engine:b2EngineProxy(),difficulty:difficulty,entrySaveOnEnter:false,restored:!!opts.restored,onEvent:function(){}});
  w.FreebuffB2Objectives.install();
  if(opts.restoreState){
    var r=api.restore(opts.restoreState);
    if(!r.ok)throw Error('could not restore the B2 checkpoint: '+r.reason);
  }
  var agent=['freebuff_agent_settings_v1.js','freebuff_agent_audio_v1.js','freebuff_agent_pause_v1.js','freebuff_b2_agent_v1.js','freebuff_objective_hud_v1.js','freebuff_b2_agent_v2.js','freebuff_agent_interface_v2.js'];
  for(var i=0;i<agent.length;i++)await loadScript(d,agent[i]);
  if(!w.FreebuffAgentHost||!w.FreebuffAgentInterface)throw Error('B2 Agent Interface did not initialize');
  await loadScript(d,'freebuff_campaign_b2_entry_v2.js');
  if(!w.FreebuffCampaignB2Entry||w.FreebuffCampaignB2Entry.version<2)throw Error('B2 campaign entry path v2 did not initialize');
  return api;
}
async function waitB2Frame(){
  await waitFor(function(){try{return stage.contentDocument&&stage.contentDocument.readyState==='complete'&&stage.contentWindow&&stage.contentWindow.document.readyState==='complete'&&stage.contentWindow.B2BriefingRuntime;}catch(e){return false;}},30000,'B2 scene');
  return stage.contentWindow;
}
// FB-011B destination readiness: the approved runtime is ready AND unlocked AND
// gameplay is operational (finite player pose, tick present, B2 save adapter
// reports gameplay safe). Rendering the elevator interior is not sufficient.
// Rejects on a hard approved model/audio error; returns false on timeout.
async function waitB2EntryReady(w,ms){
  var t0=Date.now();
  while(true){
    var E=null;try{E=w.FreebuffCampaignB2Entry||null;}catch(e){}
    if(E&&typeof E.hardError==='function'){var he=E.hardError();if(he)throw Error('B2 initialization failed: '+he);}
    if(E&&typeof E.isReady==='function'&&E.isReady())return true;
    if(Date.now()-t0>ms)return false;
    await sleep(60);
  }
}

// ---- B2: Continue -----------------------------------------------------------
async function launchB2Resume(state){
  pageMode='b2';starting=true;activeGameWindow=null;
  setFade(true);
  stage.src='playtest_b2_scientist_v81_scene.html';
  var w=await waitB2Frame();
  await prepareB2Scene(w);
  await bootB2CampaignScripts(w,state.difficulty==='veteran'?'veteran':'rookie',{restored:true,restoreState:state});
  activeGameWindow=w;campaign.setActiveSublevel('B2');pageMode='b2';starting=false;
  var early=false;
  try{early=await waitB2EntryReady(w,1200);}catch(e){failToGate('Continue could not initialize B2: '+String(e&&e.message||e));return;}
  // Reveal B2 even if audio is gesture-gated so the first natural touch can
  // perform the existing approved audio unlock. No extra screen or button.
  setFade(false);
  refreshGate();
  if(!early){
    try{await waitB2EntryReady(w,180000);}
    catch(e){
      lastError=String(e&&e.message||e);
      failToGate('Continue could not initialize B2: '+lastError);
      return;
    }
  }
}

// ---- B1 -> B2 campaign transition ------------------------------------------
function suspendSourceAudio(){
  var w=activeGameWindow;
  if(!w)return;
  try{if(w.FreebuffAgentAudio&&w.FreebuffAgentAudio.defaultMixer)w.FreebuffAgentAudio.defaultMixer.suspendAll();}catch(e){}
  try{if(w.tapeContext&&typeof w.tapeContext.suspend==='function')w.tapeContext.suspend();}catch(e){}
}
// FB-011B Correction C stage 4: complete "Access the B2 elevator" with the
// authoritative live B2 gameplay event (successful transition into playable
// B2). The approved engine then completes parent "Access B2" automatically.
// Never called before B2 entry is operational; never called from B1.
function completeB1AccessObjective(w){
  var O=w&&w.FreebuffB2Objectives,E=O&&O.engine;
  if(!E||typeof E.updateSubObjective!=='function')throw Error('B2 objective engine is unavailable');
  // Defensive repair for staged/legacy B1 sources that reached the real B2
  // transition without the progressive objective entry: seed it silently with
  // the code step already satisfied by B1 access, then complete through the
  // live step event below (never write completed state directly).
  if(!E.isDiscovered('b1.access-b2')){
    var snap=E.exportState();
    if(!snap.objectives)snap.objectives={};
    snap.objectives['b1.access-b2']={discovered:true,active:true,completed:false,steps:{'find-elevator-code':true,'access-b2-elevator':false}};
    E.importState(snap,{silent:true});
  }
  var r=E.updateSubObjective('b1.access-b2','access-b2-elevator',true);
  if(!E.isCompleted('b1.access-b2'))throw Error('B1 access objective did not complete: '+((r&&r.reason)||'unknown'));
  return r;
}
async function loadB2ForTransition(b1State){
  var P=campaign.persistentFromState(b1State);
  if(!P)throw Error('transferred persistent player state is unavailable');
  var difficulty=P.difficulty==='veteran'?'veteran':'rookie';
  stage.src='playtest_b2_scientist_v81_scene.html';
  var w=await waitB2Frame();
  await prepareB2Scene(w);
  var api=await bootB2CampaignScripts(w,difficulty,{restored:false,restoreState:null});
  activeGameWindow=w;
  var arrival=api.capture('b2-entry','Entered B2');
  arrival.difficulty=difficulty;
  arrival.player={x:arrival.player.x,z:arrival.player.z,angle:arrival.player.angle,pitch:arrival.player.pitch,
    health:Math.max(1,Math.min(100,Number(P.health))),armor:Math.max(0,Math.min(100,Number(P.armor)||0))};
  arrival.weapons={owned:[],equipped:'unarmed'};
  arrival.ammo={loaded:isFinite(arrival.ammo&&arrival.ammo.loaded)?arrival.ammo.loaded:15,reserve:isFinite(arrival.ammo&&arrival.ammo.reserve)?arrival.ammo.reserve:30,capacity:{loaded:15,reserve:30}};
  arrival.enemies=[];arrival.items={collected:[]};arrival.doors=[];arrival.interlocks={};arrival.npcs={};
  arrival.objectives={completed:Array.isArray(b1State.objectives&&b1State.objectives.completed)?b1State.objectives.completed.slice():[],
    engine:b1State.objectives&&b1State.objectives.engine?b1State.objectives.engine:undefined};
  arrival.map=(w.FreebuffB2Map&&w.FreebuffB2Map.engine&&typeof w.FreebuffB2Map.engine.exportState==='function')?w.FreebuffB2Map.engine.exportState():null;
  var rr=api.restore(arrival);
  if(!rr||!rr.ok)throw Error('could not initialize the B2 arrival state: '+((rr&&rr.reason)||'unknown'));
  // Stay on the black elevator fade while B2 initializes. The campaign B2
  // entry path v2 never shows the standalone development launcher and never
  // auto-clicks outside a gesture when audio is gesture-gated. If the approved
  // entry did not become operational during the fade, reveal the B2 arrival
  // interior so the first natural touch performs the existing audio unlock.
  var ready=false;
  try{ready=await waitB2EntryReady(w,2200);}catch(e){throw e;}
  if(!ready)setFade(false);
  if(!ready)await waitB2EntryReady(w,180000);
  // Do not treat rendering as readiness; verify operational gameplay again.
  if(!w.FreebuffCampaignB2Entry.isReady())throw Error('B2 gameplay is not operational after the transition');
  w.FreebuffB2Objectives.observeNow();
  // B1 progression was satisfied and B2 gameplay is operational: complete the
  // elevator-access step in the live B2 objective engine before the arrival
  // checkpoint is captured, so the checkpoint and the live view agree.
  completeB1AccessObjective(w);
  if(!w.FreebuffCampaignB2Entry.isReady())throw Error('B2 gameplay stopped before the arrival checkpoint was valid');
  var finalState=api.capture('b2-entry','Entered B2');
  finalState.difficulty=difficulty;
  finalState.persistent=campaign.persistentFromState(finalState);
  var done=campaign.completeTransition('B2',finalState,{checkpointId:'b2-entry',label:'Entered B2'});
  if(!done||!done.ok)throw Error('could not create the B2 arrival checkpoint: '+((done&&done.reason)||'unknown'));
  activeGameWindow=w;pageMode='b2';transitionRunning=false;starting=false;
  setFade(false);
  refreshGate();
  return done;
}
async function runTransition(){
  transitionRunning=true;lastError='';
  try{
    var failReason=campaign.testHooks.consumeFailure();
    setFade(true);
    await sleep(260);
    suspendSourceAudio();
    unloadStage();
    activeGameWindow=null;
    var b1State=campaign.transitionSource();
    if(!b1State)throw Error('source checkpoint state is unavailable');
    if(failReason)throw Error(failReason);
    await loadB2ForTransition(b1State);
    transitionRunning=false;
  }catch(e){
    transitionRunning=false;lastError=String(e&&e.message||e);
    try{campaign.failTransition(lastError);}catch(e2){}
    unloadStage();activeGameWindow=null;
    setFade(true);
    showError(lastError);
  }
}
campaign.on(function(ev){
  if(ev.type==='transition'&&ev.transition&&ev.transition.status==='closing'){
    if(transitionRunning)return;
    runTransition();
  }
});

// ---- gate actions -----------------------------------------------------------
function startNewGame(){
  confirmBox.hidden=true;gateMessage='';starting=true;setControls();
  campaign.startNewGame();
  gate.hidden=true;errorPanel.hidden=true;
  launchB1FrontEnd().catch(function(e){failToGate('New Game could not start B1: '+String(e&&e.message||e));});
}
function continueGame(){
  if(starting)return;
  var loaded=campaign.continueGame();
  if(!loaded.ok){
    confirmBox.hidden=true;gateMessage='';
    gateStatus.textContent='No valid saved progress to continue ('+loaded.reason+').';
    return;
  }
  gateMessage='';confirmBox.hidden=true;starting=true;setControls();gate.hidden=true;errorPanel.hidden=true;
  if(loaded.sublevel==='B1'){
    launchB1Resume(loaded.state).catch(function(e){failToGate('Continue could not restore B1: '+String(e&&e.message||e));});
  }else if(loaded.sublevel==='B2'){
    launchB2Resume(loaded.state).catch(function(e){failToGate('Continue could not restore B2: '+String(e&&e.message||e));});
  }else{
    failToGate('Saved sublevel '+loaded.sublevel+' is not installed.');
  }
}
newBtn.addEventListener('click',function(){
  if(starting)return;
  var p=campaign.peek();
  if(p.valid){
    gateMessage='';
    confirmText.textContent='Saved progress exists ('+p.checkpoint.difficulty.toUpperCase()+' \u00b7 '+sublevelLabel(p.checkpoint.sublevel)+' \u00b7 '+p.checkpoint.label+' \u00b7 health '+Math.round(p.checkpoint.health)+'%). Starting a new game overwrites it.';
    confirmBox.hidden=false;gateStatus.textContent='Confirm the new game to overwrite saved progress.';
    return;
  }
  if(p.exists&&p.reason==='sublevel-not-playable'){
    gateMessage='';
    confirmText.textContent='Saved progress exists for a sublevel that is not installed in this demonstration ('+sublevelLabel(p.checkpoint&&p.checkpoint.sublevel)+'). Starting a new game overwrites it.';
    confirmBox.hidden=false;gateStatus.textContent='Confirm the new game to overwrite saved progress.';
    return;
  }
  confirmBox.hidden=true;startNewGame();
});
confirmBtn.addEventListener('click',function(){if(starting)return;startNewGame();});
cancelBtn.addEventListener('click',function(){if(starting)return;confirmBox.hidden=true;gateMessage='';refreshGate();});
contBtn.addEventListener('click',function(){if(starting)return;continueGame();});
retryBtn.addEventListener('click',function(){
  if(transitionRunning)return;
  errorPanel.hidden=true;lastError='';
  var r=campaign.retryTransition();
  if(!r.ok){failToGate('Transition could not be retried: '+r.reason);}
});
recoverBtn.addEventListener('click',function(){
  if(transitionRunning)return;
  errorPanel.hidden=true;lastError='';starting=false;
  var src=campaign.transitionSource();
  try{campaign.resetTransition();}catch(e){}
  var pk=campaign.peek();
  if(src&&src.sublevel==='B1'&&pk.valid&&pk.checkpoint.sublevel==='B1'){
    continueGame();
  }else{
    showGate();
  }
});

// ---- host callbacks used by the B1/B2 Agent Interface adapters --------------
function returnToMainMenu(){
  if(transitionRunning)return {ok:false,reason:'transition-in-progress'};
  suspendSourceAudio();
  unloadStage();activeGameWindow=null;pageMode='gate';starting=false;
  try{campaign.setActiveSublevel(null);}catch(e){}
  showGate();
  return {ok:true};
}
function restartCheckpoint(){
  if(pageMode!=='b1')return {ok:false,reason:'not-in-b1'};
  var loaded=campaign.continueGame();
  if(!loaded.ok)return {ok:false,reason:loaded.reason};
  if(loaded.sublevel!=='B1')return {ok:false,reason:'checkpoint-sublevel-mismatch'};
  setTimeout(function(){
    pageMode='gate';starting=true;unloadStage();activeGameWindow=null;
    try{campaign.setActiveSublevel(null);}catch(e){}
    launchB1Resume(loaded.state).catch(function(e){failToGate('Restart Checkpoint failed: '+String(e&&e.message||e));});
  },0);
  return {ok:true,checkpoint:loaded.checkpoint};
}

window.FreebuffB2SaveGate={
  peek:function(){return campaign.peek();},
  exitToMainMenu:function(){return returnToMainMenu();}
};
window.FreebuffCampaignPage={
  campaign:campaign,save:save,key:SAVE_KEY,
  status:function(){return {mode:pageMode,starting:starting,transitionRunning:transitionRunning,activeSublevel:campaign.activeSublevel(),
    transition:campaign.transition(),peek:campaign.peek(),lastError:lastError};},
  gameWindow:function(){return activeGameWindow;},
  stageWindow:function(){try{return stage.contentWindow;}catch(e){return null;}},
  startNewGame:startNewGame,continueGame:continueGame,restartCheckpoint:restartCheckpoint,returnToMainMenu:returnToMainMenu,
  objectiveIds:{b1Access:'b1.access-b2',b1Code:'find-elevator-code',b1Elevator:'access-b2-elevator'}
};
window.FreebuffCampaign=Object.assign({},window.FreebuffCampaign,campaign);

function refit(){
  try{var w=activeGameWindow;if(w&&w.dispatchEvent)w.dispatchEvent(new Event('resize'));}catch(e){}
}
window.addEventListener('orientationchange',function(){setTimeout(refit,120);setTimeout(refit,450);});
window.addEventListener('resize',function(){setTimeout(refit,500);});
refreshGate();
})();
