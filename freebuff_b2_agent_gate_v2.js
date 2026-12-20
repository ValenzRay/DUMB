/* FB-010 B2 Agent Interface gate v2 (launcher window).
 * Based on the approved FB-009 gate (freebuff_b2_agent_gate_v1.js), which stays
 * unchanged for the FB-009 playtest. Same FB-008 save engine, save key and
 * launcher DOM/controls. FB-010 changes inside the gameplay window:
 *   - loads the reusable objective engine + B2 objective definitions/observer
 *     (freebuff_objective_engine_v1.js, freebuff_b2_objectives_v1.js) before
 *     the save adapter;
 *   - loads the FB-008 save adapter v2 (freebuff_b2_save_v2.js: same document,
 *     adds objective capture/restore and legacy-save derivation);
 *   - Continue restores gameplay and objective state before anything runs;
 *   - loads the FB-010 Agent Interface v2 (MAP/OBJECTIVES/SETTINGS for Rookie,
 *     OBJECTIVES/SETTINGS for Veteran), the B2 host extension v2 and the
 *     objective notification HUD.
 * exitToMainMenu(), New Game overwrite confirmation, Continue, the dev-bar
 * status fields and the gate DOM are the approved FB-009 behavior.
 * Owns the single campaign save (freebuff_save_engine_v1.js). Exposes
 * window.FreebuffB2SaveGate for the playtest page, dev controls and the
 * in-scene Agent Interface (EXIT TO MAIN MENU). */
(function(){
'use strict';
if(window.FreebuffB2SaveGate)return;
const f=document.getElementById('game'),gate=document.getElementById('gate'),gateStatus=document.getElementById('gateStatus'),saveInfo=document.getElementById('saveInfo'),storageNote=document.getElementById('storageNote'),newBtn=document.getElementById('newGame'),contBtn=document.getElementById('continueGame'),confirmBox=document.getElementById('confirmBox'),confirmText=document.getElementById('confirmText'),confirmBtn=document.getElementById('confirmNew'),cancelBtn=document.getElementById('cancelNew'),modeButtons=[...document.querySelectorAll('.opts button')];
const SAVE_KEY='dumb_campaign_save_v1';
const save=FreebuffSave.createSaveEngine({key:SAVE_KEY});
// FB-010 objective scripts loaded into the B2 scene before the save adapter.
const OBJECTIVE_SCRIPTS=['freebuff_objective_engine_v1.js','freebuff_b2_objectives_v1.js'];
// FB-010 Agent Interface scripts loaded into the B2 scene in this order.
const AGENT_SCRIPTS=['freebuff_agent_settings_v1.js','freebuff_agent_audio_v1.js','freebuff_agent_pause_v1.js','freebuff_b2_agent_v1.js','freebuff_objective_hud_v1.js','freebuff_b2_agent_v2.js','freebuff_agent_interface_v2.js'];
const SAVE_ADAPTER='freebuff_b2_save_v2.js';
const SCENE_SRC=f.getAttribute('src')||'playtest_b2_scientist_v81_scene.html';
let selected='rookie',prepared=false,starting=false,started=false,activeDifficulty='rookie',activeMode=null,gateMessage='';

function loadScript(d,src){return new Promise((ok,no)=>{const s=d.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>no(Error('Unable to load '+src));d.body.append(s);});}
function fmtTime(t){try{return new Date(t).toLocaleString();}catch(e){return String(t);}}
function setControls(){
  newBtn.disabled=!prepared||starting;
  contBtn.disabled=!prepared||starting;
  for(const b of modeButtons)b.disabled=!prepared||starting;
  confirmBtn.disabled=starting;cancelBtn.disabled=starting;
}
function refreshGate(){
  const p=save.peek();
  if(p.valid){
    const c=p.checkpoint;
    saveInfo.textContent='Saved progress: '+c.difficulty.toUpperCase()+' · '+c.label+' · health '+Math.round(c.health)+'% · '+fmtTime(c.savedAt);
    contBtn.hidden=false;
  }else{
    saveInfo.textContent=p.exists
      ?'Saved data is unreadable or from an unsupported version ('+p.reason+'). Continue Game is unavailable; a new game replaces it.'
      :'No saved progress.';
    contBtn.hidden=true;confirmBox.hidden=true;
  }
  storageNote.textContent=p.storage.persistent?'':'Storage is unavailable in this browser. Progress will be kept in memory only and will not survive a reload.';
  if(!gateMessage)gateStatus.textContent=prepared?'Ready. Choose NEW GAME or CONTINUE GAME.':'Loading checkpoint, scientist, approved HUD and lighting…';
  setControls();
}
function fail(message){gateMessage=message;gateStatus.textContent='FB-010: '+message;starting=false;setControls();}
function clearMessage(){gateMessage='';}

async function prepare(){
  if(prepared||starting)return;
  try{
    const d=f.contentDocument,w=f.contentWindow;
    if(!d||!w||!d.body)throw Error('Game frame is not available');
    for(const p of [...['frank_mh2a_data.js','maintenance_mh_v1_data.js','research_mh_v1_data.js','security_mh_v1_data.js','b1_survivors_d042d.js','patient_mesh_d0452.js','patient_rig_d0453.js','b2_patient_variants_v1.js','patient_combat_voices_c4a_v2.js','beretta_two_hand_art_v2.js','combat_feedback_v1.js','b2_reanimation_voice_v1.js'],'b2_patient_approved_geometry_v81.js','frank_hud_v81_checkpoint_bridge_v2.js','frank_hud_v81_shared.js','freebuff_b2_holster_v1.js','frank_hud_v81_b2.js'])await loadScript(d,p);
    if(!w.FrankHUDB2State)throw Error('Save bridge did not initialize');
    if(!w.FrankHUDCheckpointView||!w.FREEBUFF_B2_HOLSTER_READY)throw Error('Integration not initialized');
    await w.FRANK_HUD_V8_READY;
    await loadScript(d,'freebuff_b2_flicker_v1.js');
    if(!w.FREEBUFF_B2_FLICKER_READY)throw Error('FB-002 flicker patch not applied');
    prepared=true;clearMessage();refreshGate();
  }catch(e){fail('could not load: '+e.message);}
}

async function startNewGame(){
  if(!prepared||starting)return;
  confirmBox.hidden=true;clearMessage();starting=true;setControls();
  gateStatus.textContent='Starting a new game…';
  await enter(selected,null,true);
}
async function continueGame(){
  if(!prepared||starting)return;
  const loaded=save.load();
  if(!loaded.ok){clearMessage();refreshGate();gateStatus.textContent='No valid saved progress to continue ('+loaded.reason+').';return;}
  clearMessage();starting=true;setControls();
  gateStatus.textContent='Restoring checkpoint: '+loaded.checkpoint.label+'…';
  await enter(loaded.checkpoint.difficulty,loaded.state,false);
}

async function enter(difficulty,state,isNew){
  try{
    const d=f.contentDocument,w=f.contentWindow;
    w.FREEBUFF_MAP_MODE=difficulty;
    if(difficulty==='rookie'){
      await loadScript(d,'freebuff_map_v3.js');
      await loadScript(d,'freebuff_map_save_v1.js');
      await loadScript(d,'freebuff_b2_map_v3.js');
      if(!w.FREEBUFF_B2_MAP_READY)throw Error('Map did not initialize');
      if(!w.FreebuffMap||w.FreebuffMap.saveExtension!==1)throw Error('Map save extension did not load');
    }
    // FB-010 objective engine + B2 objective definitions/observer.
    for(const p of OBJECTIVE_SCRIPTS)await loadScript(d,p);
    if(!w.FreebuffObjectives||!w.FreebuffB2Objectives)throw Error('Objective engine did not initialize');
    // FB-008 save adapter v2: same save engine and document, plus objective state.
    await loadScript(d,SAVE_ADAPTER);
    if(!w.FreebuffB2Save)throw Error('Save adapter did not initialize');
    const api=w.FreebuffB2Save;
    // A new game replaces old or unreadable progress only after its scripts loaded.
    if(isNew)save.deleteSave();
    api.install({engine:save,difficulty:difficulty,entrySaveOnEnter:isNew,restored:!isNew,onEvent:function(){}});
    w.FreebuffB2Objectives.install();
    // Continue: apply the full saved state (gameplay + objectives) while the
    // runtime is still not ready, so nothing runs before the restore.
    if(state){const r=api.restore(state);if(!r.ok)throw Error('could not restore saved progress: '+r.reason);}
    // FB-010 Agent Interface v2: approved core + objective HUD + B2 host + interface v2.
    for(const p of AGENT_SCRIPTS)await loadScript(d,p);
    if(!w.FreebuffAgentHost||!w.FreebuffAgentInterface)throw Error('Agent Interface did not initialize');
    started=true;starting=false;activeDifficulty=difficulty;activeMode=isNew?'new':'continue';
    gate.hidden=true;setControls();refreshGate();
    // Enter B2: the scene's own ENTER B2 tap starts audio and gameplay. The
    // launcher clicks it inside this tap; if audio stays suspended the scene
    // shows "tap again" and the player taps it once.
    try{const btn=d.getElementById('briefingEnter');if(btn&&!btn.disabled)btn.click();}catch(e){}
    return true;
  }catch(e){fail('could not start: '+e.message);return false;}
}

// FB-009: EXIT TO MAIN MENU returns to this FB-008 New Game / Continue gate.
// The newest valid checkpoint is left exactly as it is (never overwritten by
// the current gameplay state). The approved B2 scene is reloaded so the next
// New Game or Continue starts from a clean scene; map, save and Agent scripts
// then load again for the chosen difficulty.
function exitToMainMenu(){
  if(!started)return {ok:false,reason:'not-in-game'};
  started=false;starting=false;prepared=false;activeDifficulty=null;activeMode=null;
  clearMessage();confirmBox.hidden=true;
  gate.hidden=false;
  gateStatus.textContent='Returning to main menu…';
  setControls();
  refreshGate();
  try{
    const w=f.contentWindow;
    if(w&&w.location&&typeof w.location.reload==='function')w.location.reload();
    else f.src=SCENE_SRC;
  }catch(e){try{f.src=SCENE_SRC;}catch(e2){}}
  return {ok:true};
}

// Gate controls
for(const b of modeButtons)b.addEventListener('click',()=>{if(starting||started)return;selected=b.dataset.mode==='veteran'?'veteran':'rookie';for(const x of modeButtons)x.classList.toggle('sel',x===b);});
newBtn.addEventListener('click',()=>{
  if(!prepared||starting||started)return;
  const p=save.peek();
  if(p.valid){
    clearMessage();
    confirmText.textContent='Saved progress exists ('+p.checkpoint.difficulty.toUpperCase()+' · '+p.checkpoint.label+' · health '+Math.round(p.checkpoint.health)+'%). Starting a new game overwrites it.';
    confirmBox.hidden=false;gateStatus.textContent='Confirm the new game to overwrite saved progress.';
    return;
  }
  confirmBox.hidden=true;startNewGame();
});
confirmBtn.addEventListener('click',()=>{if(starting||started)return;startNewGame();});
cancelBtn.addEventListener('click',()=>{if(starting||started)return;confirmBox.hidden=true;clearMessage();refreshGate();});
contBtn.addEventListener('click',()=>{if(starting||started)return;continueGame();});

// Keep layout correct after rotation (iOS Safari updates the viewport late).
function refit(){try{const w=f.contentWindow;if(w&&w.dispatchEvent)w.dispatchEvent(new Event('resize'));}catch(e){}}
window.addEventListener('orientationchange',()=>{setTimeout(refit,120);setTimeout(refit,450);});
window.addEventListener('resize',()=>setTimeout(refit,150));

f.addEventListener('load',prepare);
try{if(f.contentDocument&&f.contentDocument.readyState==='complete'&&f.contentDocument.getElementById('screen'))prepare();}catch(e){}
refreshGate();

window.FreebuffB2SaveGate={
  save:save,key:SAVE_KEY,agentScripts:AGENT_SCRIPTS.slice(),objectiveScripts:OBJECTIVE_SCRIPTS.slice(),saveAdapter:SAVE_ADAPTER,
  get frame(){return f;},
  gameWindow(){return f.contentWindow;},
  isStarted(){return started;},
  difficulty(){return activeDifficulty;},
  mode(){return activeMode;},
  refresh(){clearMessage();refreshGate();},
  peek(){return save.peek();},
  startNewGame:startNewGame,
  continueGame:continueGame,
  exitToMainMenu:exitToMainMenu,
  // Development-only helpers; used by freebuff_b2_save_dev_v1.js.
  devSave(){
    if(!started)return {ok:false,reason:'not-in-game'};
    const w=f.contentWindow;if(!w||!w.FreebuffB2Save)return {ok:false,reason:'adapter-missing'};
    const r=w.FreebuffB2Save.saveCheckpoint('b2-dev-manual','Developer checkpoint');
    refreshGate();return r;
  },
  devRestart(){
    if(!started)return {ok:false,reason:'not-in-game'};
    const w=f.contentWindow;if(!w||!w.FreebuffB2Save)return {ok:false,reason:'adapter-missing'};
    const r=w.FreebuffB2Save.restartFromCheckpoint();
    refreshGate();return r;
  },
  devClear(){
    const r=save.deleteSave();
    refreshGate();return r;
  },
  status(){
    const w=f.contentWindow;let adapter=null,agentOpen=false,objectives=null,interfaceApi=null;
    try{adapter=w&&w.FreebuffB2Save?w.FreebuffB2Save.status():null;}catch(e){}
    try{agentOpen=!!(w&&w.FreebuffAgentInterface&&w.FreebuffAgentInterface.isOpen());}catch(e){}
    try{objectives=w&&w.FreebuffB2Objectives?w.FreebuffB2Objectives.status():null;}catch(e){}
    try{interfaceApi=w&&w.FreebuffAgentInterface?w.FreebuffAgentInterface.status():null;}catch(e){}
    return {started:started,difficulty:activeDifficulty,mode:activeMode,adapter:adapter,agentOpen:agentOpen,objectives:objectives,agentInterface:interfaceApi,mapOpen:!!(adapter&&adapter.mapOpen)||agentOpen,peek:save.peek(),storage:save.storageInfo()};
  }
};
})();
