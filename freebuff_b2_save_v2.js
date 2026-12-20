/* FB-010 B2 save adapter v2 — connects the reusable save engine
 * (freebuff_save_engine_v1.js) and the reusable objective engine
 * (freebuff_objective_engine_v1.js) to the approved B2 gameplay scene.
 * Load this INSIDE the B2 scene window (the launcher adds it as a script to
 * the game iframe) after frank_hud_v81_checkpoint_bridge_v2.js, the approved
 * Rookie map scripts (Rookie Agent only) and the FB-010 objective scripts
 * (freebuff_objective_engine_v1.js + freebuff_b2_objectives_v1.js).
 *
 * Same approved FB-008 save document and schema (DUMB-SAVE v1, stateVersion 1).
 * FB-010 additions inside the existing checkpoint state:
 *   - state.objectives.engine = FreebuffObjectives.exportState() snapshot
 *     (discovered/active/completed objectives, sub-objective states).
 *   - restore(): exact objective restore from that snapshot (replaces the whole
 *     objective state, silent, no notifications). Legacy FB-008/FB-009 saves
 *     without state.objectives.engine use a documented derivation from the
 *     authoritative saved gameplay flags (FreebuffB2Objectives.legacySnapshot).
 *   - saveCheckpoint(): observes the current gameplay state once before capture
 *     so a checkpoint always represents the same progression as its gameplay.
 * No separate objective save key exists. Armor / interlocks keep their FB-008
 * hooks; no automatic checkpoint timing is added.
 *
 * Public API (window.FreebuffB2Save):
 *   install({engine, difficulty, entrySaveOnEnter, restored, onEvent, onSave})
 *   capture(checkpointId, label) -> save state object (schema v1 + objectives.engine)
 *   restore(state)               -> {ok, warnings, reason?}  (synchronous)
 *   saveCheckpoint(id, label)    -> engine.saveCheckpoint('B2', id, capture(), {label})
 *   restartFromCheckpoint()      -> load newest valid checkpoint and restore it
 *   isGameplaySafe()             -> can a checkpoint be written now
 *   status()                     -> live adapter/game state summary
 *   autoEvents                   -> developer-defined automatic checkpoint events
 *   hooks                        -> {armor:{get,set}} integration hook object
 */
(function(){
'use strict';
if(window.FreebuffB2Save)return;
const win=window;
const ADAPTER_VERSION=2,STATE_VERSION=1,SUBLEVEL='B2';
const PATIENT_ID='b2-patient-01',PISTOL_ID='pistol-b2-security',SCIENTIST_NPC='b2-scientist-briefing';
const DEV_CHECKPOINT_ID='b2-dev-manual';
// Documented integration hooks for systems not yet implemented in the B2
// preview. Armor is stored and restored through this object; B2 has no armor
// source yet, so the default value is 0 and the HUD armor line is unchanged.
let armorValue=0;
const hooks={
  armor:{
    get(){return armorValue;},
    set(v){armorValue=clampArmor(v);return armorValue;}
  }
};
let installed=null,restoring=false,entered=false,dead=false,fired={},lastError=null,lastSave=null,lastRestore=null;
let runtimeWrapped=false,savedScientistComplete=false;
let chamberDoorObj=null;

function clamp(n,a,b){n=Number(n);if(!Number.isFinite(n))return a;return Math.max(a,Math.min(b,n));}
function clampArmor(v){return clamp(v,0,100);}
function now(){return Date.now();}
function mapApi(){try{const M=win.FreebuffB2Map;return (M&&M.engine&&typeof M.engine.exportState==='function'&&typeof M.engine.importState==='function')?M:null;}catch(e){return null;}}
function mapOpen(){try{const M=win.FreebuffB2Map;return !!(M&&M.engine&&M.engine.state&&M.engine.state.fullOpen);}catch(e){return false;}}
function bridge(){return win.FrankHUDB2State||null;}
function rt(){return win.B2BriefingRuntime||null;}
function findChamberDoor(){return levelDoors.find(d=>Math.abs(d.z-65.8)<.15&&(Math.abs(d.x-37.8)<.15||Math.abs(d.x-39.2)<.15))||null;}
chamberDoorObj=findChamberDoor();

// ---- runtime reading -------------------------------------------------------
function bridgeState(){
  try{return bridge()?bridge().capture():null;}catch(e){return null;}
}
function scientistCompleted(){
  if(savedScientistComplete)return true;
  try{const R=rt();if(!R||typeof R.audit!=='function')return false;const a=R.audit();return !!(a&&a.state&&(a.state.completed===true||a.state.state==='complete'));}catch(e){return false;}
}
function patientDefeated(){
  const b=bridgeState();return !!(b&&b.patient&&b.patient.state==='dead');
}
function runtimeBusy(){
  try{const R=rt();return !!(R&&R.ready&&typeof R.locked==='function'&&R.locked());}catch(e){return false;}
}
function isCut(){
  try{const v=win.FrankHUDCheckpointView?win.FrankHUDCheckpointView():null;return !!(v&&v.cut);}catch(e){return false;}
}
function isReadingOrBusy(){
  try{return !!(activeTerminal!==null||signReading||pendingUse);}catch(e){return false;}
}
// True when a checkpoint may be written: in B2, runtime ready and unlocked,
// no cutscene/reading/terminal, map closed, and the player is not dead.
function isGameplaySafe(){
  const R=rt();if(!R||!R.ready)return false;
  if(runtimeBusy())return false;
  if(isCut())return false;
  if(isReadingOrBusy())return false;
  if(mapOpen())return false;
  const b=bridgeState();if(!b||!(b.health>0))return false;
  return true;
}

// ---- scientist NPC completion (completed encounters must not replay) ------
// After a load the runtime is fresh (untriggered). If the checkpoint says the
// scientist briefing is complete, the adapter overrides the runtime's gate
// functions so the briefing does not trigger again and the locked zones stay
// open, matching the completed runtime. The permanent sealed zones remain
// blocked exactly as in the completed runtime.
function applyScientistCompletion(done){
  savedScientistComplete=!!done;
  const R=rt();if(!R||runtimeWrapped)return;
  runtimeWrapped=true;
  const origDenyDoor=R.denyDoor.bind(R),origDenyAt=R.denyAt.bind(R),origLocked=R.locked.bind(R),origAudit=R.audit.bind(R),origTick=R.tick.bind(R);
  R.denyDoor=function(d){
    if(!savedScientistComplete)return origDenyDoor(d);
    if(chamberDoorObj&&d===chamberDoorObj)return origDenyDoor(d);
    return false;
  };
  // The runtime also auto-triggers when the player stands in the briefing
  // passage near the main exit. While the briefing is restored as completed,
  // run the original tick with the player temporarily moved out of range so
  // the encounter can never trigger or walk the player again. The scientist
  // idle animation still runs; the player pose is restored afterwards.
  R.tick=function(dt,t){
    if(!savedScientistComplete)return origTick(dt,t);
    const spx=px,spz=pz,sa=ang,sp=pitch;
    try{px=1e6;pz=1e6;return origTick(dt,t);}
    finally{px=spx;pz=spz;ang=sa;pitch=sp;}
  };
  R.denyAt=function(x,z){
    if(!savedScientistComplete)return origDenyAt(x,z);
    const a=Math.floor(x),b=Math.floor(z),id=get(x,z);
    if(id===scientist||id===loading||id===cargo||id===bigDoor)return true;
    if(a===27&&b>=46&&b<=47)return true;
    if(a===34&&b>=46&&b<=47)return true;
    return false;
  };
  R.locked=function(){return savedScientistComplete?false:origLocked();};
  R.audit=function(){
    const a=origAudit();
    if(savedScientistComplete&&a&&a.state){
      a.state=Object.assign({},a.state,{completed:true,state:'complete'});
      if(a.guide)a.guide=Object.assign({},a.guide,{stage:'complete'});
    }
    return a;
  };
}

// ---- capture ---------------------------------------------------------------
function capture(checkpointId,label){
  const b=bridgeState();
  const M=mapApi();
  const mapSnap=M?M.engine.exportState():null;
  const doors=levelDoors.map((D,i)=>({id:'d'+i,kind:D.kind,open:D.amount>=.5,amount:Math.round(D.amount*100)/100,target:D.target?1:0}));
  const patient=b?b.patient:null;
  const owned=b&&b.weapon&&Array.isArray(b.weapon.owned)?b.weapon.owned.slice():[];
  const equipped=b&&b.weapon?b.weapon.equipped:'unarmed';
  const sciDone=scientistCompleted();
  const completed=[];
  if(owned.indexOf('pistol')>=0)completed.push('pistol-acquired');
  if(patient&&patient.state==='dead')completed.push('patient-neutralized');
  if(sciDone)completed.push('scientist-briefing-complete');
  const interlocks={};
  if(mapSnap&&Array.isArray(mapSnap.pois))for(const p of mapSnap.pois){
    if(p&&typeof p.id==='string'&&p.id.indexOf('interlock-')===0){
      const id=p.id.slice('interlock-'.length);
      interlocks[id]={encountered:true,interacted:true,completed:p.status==='completed'};
    }
  }
  const npcs={};npcs[SCIENTIST_NPC]={completed:!!sciDone};
  // FB-010: objective state travels in the same checkpoint document.
  const objectives={completed:completed};
  try{
    const O=win.FreebuffB2Objectives;
    if(O&&O.engine&&typeof O.engine.exportState==='function')objectives.engine=O.engine.exportState();
  }catch(e){lastError='objective-export: '+e.message;}
  const difficulty=installed?installed.difficulty:(win.FREEBUFF_MAP_MODE==='veteran'?'veteran':'rookie');
  return {
    stateVersion:STATE_VERSION,
    sublevel:SUBLEVEL,
    checkpointId:checkpointId||DEV_CHECKPOINT_ID,
    difficulty:difficulty,
    player:{x:px*CELL,z:pz*CELL,angle:ang,pitch:pitch,health:b?b.health:0,armor:armorValue},
    weapons:{equipped:equipped,owned:owned},
    ammo:{loaded:b?b.loaded:0,reserve:b?b.reserve:0,capacity:{loaded:15,reserve:30}},
    enemies:[{
      id:PATIENT_ID,type:'hostile-patient',
      defeated:!!(patient&&patient.state==='dead'),
      hp:patient?patient.hp:0,hits:b?b.patientHits:0,
      x:patient?patient.x:0,z:patient?patient.z:0,yaw:patient?patient.yaw:0,tilt:patient?patient.tilt:0,
      state:patient?patient.state:'dormant'
    }],
    items:{collected:owned.indexOf('pistol')>=0?[PISTOL_ID]:[]},
    doors:doors,
    objectives:objectives,
    interlocks:interlocks,
    npcs:npcs,
    map:mapSnap
  };
}

// ---- restore ---------------------------------------------------------------
// Applies a complete save state synchronously. The launcher calls this before
// the runtime becomes ready (Continue) or between frames (dev restart), so no
// player movement or enemy activity runs during the restore.
function restore(state){
  if(!state||typeof state!=='object')return {ok:false,reason:'missing-state',warnings:[]};
  const warnings=[];
  restoring=true;
  const prev={px:px,pz:pz,ang:ang,pitch:pitch,armor:armorValue};
  try{
    // 1. Close transient UI and the full-screen map, release sticks.
    if(mapOpen()){try{win.FreebuffB2Map.engine.closeFull();}catch(e){warnings.push('map-close-failed');}}
    try{if(activeTerminal!==null&&typeof closeTerminal==='function')closeTerminal();}catch(e){warnings.push('terminal-close-failed');}
    try{if(signReading&&typeof closeSign==='function')closeSign();}catch(e){warnings.push('reading-close-failed');}
    try{pendingUse=null;}catch(e){}
    try{if(typeof resetSticks==='function')resetSticks();}catch(e){}
    // 2. Validate the core state before changing anything.
    const P=state.player;
    if(!P||!Number.isFinite(P.x)||!Number.isFinite(P.z)||!Number.isFinite(P.angle)||!Number.isFinite(P.pitch))return {ok:false,reason:'invalid-player',warnings:warnings};
    if(installed&&state.difficulty&&state.difficulty!==installed.difficulty)warnings.push('difficulty-mismatch');
    // 3. Player pose and armor hook.
    px=P.x/CELL;pz=P.z/CELL;ang=P.angle;pitch=P.pitch;
    armorValue=clampArmor(P.armor);
    // 4. Door open/closed state (access/knowledge is in the map block).
    const savedDoors={};
    (Array.isArray(state.doors)?state.doors:[]).forEach(d=>{if(d&&typeof d.id==='string')savedDoors[d.id]=d;});
    levelDoors.forEach((D,i)=>{
      const s=savedDoors['d'+i];const open=!!(s&&s.open);D.amount=open?1:0;D.target=open?1:0;
    });
    // 5. Health, weapons, ammo and the hostile patient.
    const B=bridge();
    if(B){
      const enemy=(Array.isArray(state.enemies)?state.enemies:[]).find(e=>e&&e.id===PATIENT_ID)||null;
      const bs={
        health:P.health,
        loaded:state.ammo?state.ammo.loaded:0,
        reserve:state.ammo?state.ammo.reserve:0,
        patientHits:enemy&&Number.isFinite(enemy.hits)?enemy.hits:0,
        weapon:state.weapons?{owned:Array.isArray(state.weapons.owned)?state.weapons.owned:[],equipped:state.weapons.equipped||'unarmed'}:{owned:[],equipped:'unarmed'},
        patient:enemy?{x:enemy.x,z:enemy.z,yaw:enemy.yaw,tilt:enemy.tilt,hp:enemy.hp,state:enemy.defeated?'dead':enemy.state}:null
      };
      if(!B.restore(bs))warnings.push('bridge-restore-failed');
    }else warnings.push('bridge-missing');
    // 6. Completed NPC encounters: scientist briefing must not replay.
    const npc=state.npcs&&state.npcs[SCIENTIST_NPC];
    applyScientistCompletion(!!(npc&&npc.completed));
    // 6b. FB-010 objective state: exact snapshot restore (silent), or a safe
    // derivation from authoritative saved gameplay flags for legacy saves.
    try{
      const O=win.FreebuffB2Objectives;
      if(O&&typeof O.restoreFromSave==='function'){
        const or=O.restoreFromSave(state,{silent:true});
        if(!or||!or.ok)warnings.push('objectives-restore:'+((or&&or.reason)||'failed'));
        else{
          if(or.mode!=='engine')warnings.push('objectives-legacy');
          if(or.warnings&&or.warnings.length)for(const ow of or.warnings)warnings.push('objectives:'+ow);
        }
      }else if(state.objectives&&state.objectives.engine)warnings.push('objectives-adapter-missing');
    }catch(e){warnings.push('objectives-restore-failed');}
    // 7. FB-007 map discovery, known doors and POIs.
    const M=mapApi();
    if(M){
      if(state.map){
        const r=M.engine.importState(state.map);
        if(!r.ok)warnings.push('map-import:'+r.reason);
        else if(r.warnings&&r.warnings.length)warnings.push('map-warnings:'+r.warnings.join(','));
      }else warnings.push('map-state-missing');
    }else if(state.map)warnings.push('map-not-loaded');
    // 8. Interlocks: not implemented in the B2 preview. Their map POIs are in
    // the map block above; runtime interlock state uses
    // FreebuffB2Map.events.interlockEncounter / interlockInteraction.
    try{if(typeof render==='function')render();}catch(e){warnings.push('render-failed');}
    lastRestore={at:now(),checkpointId:state.checkpointId||null,warnings:warnings.slice()};
    markSatisfiedEvents();
    return {ok:true,warnings:warnings,restored:{player:true,bridge:!!B,map:!!(M&&state.map),scientist:savedScientistComplete}};
  }catch(e){
    lastError='restore-failed: '+e.message;
    try{px=prev.px;pz=prev.pz;ang=prev.ang;pitch=prev.pitch;armorValue=prev.armor;}catch(e2){}
    return {ok:false,reason:lastError,warnings:warnings};
  }finally{restoring=false;}
}

// ---- developer-defined automatic checkpoint events ------------------------
// Evaluated on gameplay ticks only. Each event saves at most once per session
// (and is marked satisfied when a restored state already satisfies it), so
// movement and combat never save continuously.
const AUTO_EVENTS=[
  {id:'b2-checkpoint-room',label:'Reached Military Security',test(){return get(px,pz)===security;}},
  {id:'b2-scientist-complete',label:'Scientist encounter complete',test(){return scientistCompleted();}},
  {id:'b2-patient-neutralized',label:'Patient neutralized',test(){return patientDefeated();}}
];
function markSatisfiedEvents(){
  fired=fired||{};
  for(const ev of AUTO_EVENTS){
    let ok=false;try{ok=!!ev.test();}catch(e){}
    if(ok)fired[ev.id]=true;
  }
}
function emit(ev){try{if(installed&&installed.onEvent)installed.onEvent(ev);}catch(e){}}
function saveCheckpoint(id,label){
  if(!installed||!installed.engine)return {ok:false,reason:'not-installed'};
  if(restoring)return {ok:false,reason:'restoring'};
  if(!isGameplaySafe())return {ok:false,reason:'not-saveable'};
  // FB-010: make sure current gameplay observations are represented first.
  try{if(win.FreebuffB2Objectives&&typeof win.FreebuffB2Objectives.observeNow==='function')win.FreebuffB2Objectives.observeNow();}catch(e){}
  const state=capture(id,label);
  const res=installed.engine.saveCheckpoint(SUBLEVEL,id,state,{label:label||id});
  if(res.ok){
    lastSave={at:now(),id:id,label:label||id,targetSavedAt:res.checkpoint.savedAt};
    lastError=null;emit({type:'save',checkpoint:res.checkpoint});
  }else{lastError='save-failed: '+res.reason;}
  return res;
}
function restartFromCheckpoint(){
  if(!installed||!installed.engine)return {ok:false,reason:'not-installed'};
  const loaded=installed.engine.load();
  if(!loaded.ok)return {ok:false,reason:loaded.reason};
  const r=restore(loaded.state);
  if(!r.ok)return r;
  dead=false;entered=true;
  return {ok:true,checkpoint:loaded.checkpoint,warnings:r.warnings,restored:r.restored};
}

// ---- runtime hooks ---------------------------------------------------------
function checkEvents(){
  if(!installed||restoring||!entered)return;
  const b=bridgeState();
  if(b){
    if(b.health<=0&&!dead){dead=true;emit({type:'death'});}
    else if(b.health>0&&dead)dead=false;
  }
  for(const ev of AUTO_EVENTS){
    if(fired[ev.id])continue;
    let hit=false;try{hit=!!ev.test();}catch(e){}
    if(!hit)continue;
    const res=saveCheckpoint(ev.id,ev.label);
    if(res.ok){fired[ev.id]=true;emit({type:'auto-checkpoint',id:ev.id,label:ev.label,checkpoint:res.checkpoint});}
    else if(res.reason==='not-saveable'){/* try again on a later tick when gameplay is free */}
    else fired[ev.id]=true; // invalid/dead state: do not retry every frame
  }
}
function tickHook(){
  if(restoring||!installed)return;
  try{
    if(mapOpen())return;
    const R=rt();
    if(!entered){
      if(R&&R.ready){
        entered=true;
        if(installed.entrySaveOnEnter){
          const res=saveCheckpoint('b2-entry','Entered B2');
          if(res.ok)emit({type:'auto-checkpoint',id:'b2-entry',label:'Entered B2',checkpoint:res.checkpoint});
        }
        markSatisfiedEvents();
      }
      return;
    }
    checkEvents();
  }catch(e){lastError='tick: '+e.message;}
}
function install(opts){
  opts=opts||{};
  if(installed)return {adapterVersion:ADAPTER_VERSION,difficulty:installed.difficulty,already:true};
  installed={
    engine:opts.engine||null,
    difficulty:opts.difficulty==='veteran'?'veteran':'rookie',
    entrySaveOnEnter:opts.entrySaveOnEnter!==false,
    restored:!!opts.restored,
    onEvent:typeof opts.onEvent==='function'?opts.onEvent:null,
    onSave:typeof opts.onSave==='function'?opts.onSave:null
  };
  entered=!!opts.restored;dead=false;fired={};
  const prev=win.tick||tick;
  win.tick=function(){tickHook();return prev.apply(this,arguments);};
  return {adapterVersion:ADAPTER_VERSION,difficulty:installed.difficulty};
}
function status(){
  const b=bridgeState();
  const M=mapApi();
  return {
    adapterVersion:ADAPTER_VERSION,stateVersion:STATE_VERSION,sublevel:SUBLEVEL,
    installed:!!installed,difficulty:installed?installed.difficulty:null,entered:entered,dead:dead,
    health:b?b.health:null,armor:armorValue,weapon:b?b.weapon:null,loaded:b?b.loaded:null,reserve:b?b.reserve:null,
    patient:b?b.patient:null,scientistComplete:scientistCompleted(),
    mapAvailable:!!M,mapOpen:mapOpen(),gameplaySafe:isGameplaySafe(),
    fired:Object.keys(fired||[]),lastSave:lastSave,lastRestore:lastRestore,lastError:lastError,
    autoEvents:AUTO_EVENTS.map(e=>({id:e.id,label:e.label,fired:!!fired[e.id]})),
    objectives:(function(){try{const O=win.FreebuffB2Objectives;return O&&typeof O.status==='function'?O.status():null;}catch(e){return null;}})()
  };
}

win.FreebuffB2Save={
  adapterVersion:ADAPTER_VERSION,stateVersion:STATE_VERSION,sublevel:SUBLEVEL,objectivesIntegration:1,
  devCheckpointId:DEV_CHECKPOINT_ID,patientId:PATIENT_ID,pistolItemId:PISTOL_ID,scientistNpcId:SCIENTIST_NPC,
  autoEvents:AUTO_EVENTS,hooks:hooks,
  install:install,capture:capture,restore:restore,saveCheckpoint:saveCheckpoint,restartFromCheckpoint:restartFromCheckpoint,
  isGameplaySafe:isGameplaySafe,status:status
};
})();
