/* FB-008 B2 save gate v1 (launcher window, production-intended gate logic).
 * Owns the single campaign save (freebuff_save_engine_v1.js) and the start
 * menu: NEW GAME (with overwrite confirmation), CONTINUE GAME (only with
 * valid saved progress; uses the saved difficulty), and the entry into the
 * approved B2 scene. Development controls live in a separate file
 * (freebuff_b2_save_dev_v1.js) and are not part of this module.
 * Exposes window.FreebuffB2SaveGate for the playtest page and dev controls.
 * DOM ids used: #game, #gate, #gateStatus, #saveInfo, #storageNote,
 * #newGame, #continueGame, #confirmBox, #confirmText, #confirmNew,
 * #cancelNew, .opts button[data-mode]. */
(function(){
'use strict';
if(window.FreebuffB2SaveGate)return;
const f=document.getElementById('game'),gate=document.getElementById('gate'),gateStatus=document.getElementById('gateStatus'),saveInfo=document.getElementById('saveInfo'),storageNote=document.getElementById('storageNote'),newBtn=document.getElementById('newGame'),contBtn=document.getElementById('continueGame'),confirmBox=document.getElementById('confirmBox'),confirmText=document.getElementById('confirmText'),confirmBtn=document.getElementById('confirmNew'),cancelBtn=document.getElementById('cancelNew'),modeButtons=[...document.querySelectorAll('.opts button')];
const SAVE_KEY='dumb_campaign_save_v1';
const save=FreebuffSave.createSaveEngine({key:SAVE_KEY});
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
function fail(message){gateMessage=message;gateStatus.textContent='FB-008: '+message;starting=false;setControls();}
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
    await loadScript(d,'freebuff_b2_save_v1.js');
    if(!w.FreebuffB2Save)throw Error('Save adapter did not initialize');
    const api=w.FreebuffB2Save;
    // A new game replaces old or unreadable progress only after its scripts loaded.
    if(isNew)save.deleteSave();
    api.install({engine:save,difficulty:difficulty,entrySaveOnEnter:isNew,restored:!isNew,onEvent:function(){}});
    // Continue: apply the full saved state while the runtime is still not
    // ready, so no movement or enemy activity runs before the restore.
    if(state){const r=api.restore(state);if(!r.ok)throw Error('could not restore saved progress: '+r.reason);}
    started=true;starting=false;activeDifficulty=difficulty;activeMode=isNew?'new':'continue';
    gate.hidden=true;setControls();refreshGate();
    // Enter B2: the scene's own ENTER B2 tap starts audio and gameplay. The
    // launcher clicks it inside this tap; if audio stays suspended the scene
    // shows "tap again" and the player taps it once.
    try{const btn=d.getElementById('briefingEnter');if(btn&&!btn.disabled)btn.click();}catch(e){}
    return true;
  }catch(e){fail('could not start: '+e.message);return false;}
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
  save:save,key:SAVE_KEY,
  get frame(){return f;},
  gameWindow(){return f.contentWindow;},
  isStarted(){return started;},
  difficulty(){return activeDifficulty;},
  mode(){return activeMode;},
  refresh(){clearMessage();refreshGate();},
  peek(){return save.peek();},
  startNewGame:startNewGame,
  continueGame:continueGame,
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
    const w=f.contentWindow;let adapter=null;
    try{adapter=w&&w.FreebuffB2Save?w.FreebuffB2Save.status():null;}catch(e){}
    return {started:started,difficulty:activeDifficulty,mode:activeMode,adapter:adapter,mapOpen:!!(adapter&&adapter.mapOpen),peek:save.peek(),storage:save.storageInfo()};
  }
};
})();
