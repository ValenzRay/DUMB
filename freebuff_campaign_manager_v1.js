/* FB-011 Freebuff global campaign manager v1.
 * Sublevel-independent campaign state, sublevel registry, persistent player
 * state, transition state and checkpoint coordination for D.U.M.B. B1-B9.
 * It owns no gameplay code and no DOM: the campaign launcher registers each
 * playable sublevel with a loader callback, and the sublevel adapters report
 * persistent state and checkpoints. The single campaign save is the approved
 * FB-008 save engine (freebuff_save_engine_v1.js, key dumb_campaign_save_v1,
 * schema DUMB-SAVE v1). No competing save key is created.
 *
 * Stable sublevel identifiers: B1 B2 B3 B4 B5 B6 B7 B8 B9.
 * Only sublevels registered with {playable:true} can be loaded. Adding B3+
 * later needs registerSublevel('B3',{playable:true,title,launcher}) and a
 * sublevel adapter; this file does not change.
 *
 * Persistent player state (documented reusable representation):
 *   { schema:'DUMB-CAMPAIGN-STATE', schemaVersion:1,
 *     difficulty:'rookie'|'veteran',
 *     health, armor,
 *     weapons:{ owned:[weaponId...], equipped:weaponId|'unarmed' },
 *     ammoByWeapon:{ <weaponId>:{ loaded, reserve, capacity:{loaded,reserve} } },
 *     items:[persistent campaign item ids],
 *     flags:{ campaign progression flags } }
 * Temporary encounter/enemy/local interaction state is NOT persistent state
 * and stays in each sublevel's save block.
 *
 * API (window.FreebuffCampaign):
 *   SUBLEVEL_IDS, schema, schemaVersion, save, key
 *   registerSublevel(id,def), getSublevel(id), listRegistered(), isPlayable(id)
 *   activeSublevel(), setActiveSublevel(id)
 *   startNewGame(), continueGame(), peek(), listCheckpoints()
 *   persistentFromState(state), applyPersistent(state,persistent)
 *   beginTransition(to, sourceState), completeTransition(to, state, opts),
 *   failTransition(reason), retryTransition(), resetTransition(), transition()
 *   on(fn), status(), testHooks
 */
(function(root){
'use strict';
if(root.FreebuffCampaign)return;
var ENGINE='FreebuffCampaign',ENGINE_VERSION=1;
var SCHEMA='DUMB-CAMPAIGN',SCHEMA_VERSION=1;
var STATE_SCHEMA='DUMB-CAMPAIGN-STATE',STATE_SCHEMA_VERSION=1;
var SUBLEVEL_IDS=['B1','B2','B3','B4','B5','B6','B7','B8','B9'];
var DEFAULT_KEY='dumb_campaign_save_v1';

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function clone(v){return v===undefined?undefined:JSON.parse(JSON.stringify(v));}
function finite(n){return typeof n==='number'&&isFinite(n);}
function nowMs(){return Date.now();}
function clamp(n,a,b){return Math.max(a,Math.min(b,n));}

function createCampaign(opts){
  opts=opts||{};
  var save=opts.save||(root.FreebuffSave&&root.FreebuffSave.createSaveEngine({key:opts.key||DEFAULT_KEY}));
  if(!save)throw Error('FB-011 campaign manager needs the FB-008 save engine');
  var key=opts.key||save.key||DEFAULT_KEY;
  var sublevels=new Map(),listeners=[],active=null,pendingFailure=null;
  // Explicit persistent campaign item registry (extension point). Sublevel-local
  // keys, permissions and pickups never travel unless registered here.
  var persistentItems=new Set(Array.isArray(opts.persistentItems)?opts.persistentItems:[]);
  function registerPersistentItem(id){if(typeof id!=='string'||!id)return {ok:false,reason:'invalid-item-id'};persistentItems.add(id);return {ok:true,id:id};}
  var transition=emptyTransition();

  function emptyTransition(){return {status:'idle',from:null,to:null,startedAt:0,completedAt:0,failedAt:0,error:null,attempt:0,sourceState:null};}
  function publicTransition(){
    return {status:transition.status,from:transition.from,to:transition.to,startedAt:transition.startedAt,
      completedAt:transition.completedAt,failedAt:transition.failedAt,error:transition.error,attempt:transition.attempt};
  }
  function emit(type,detail){
    var ev=Object.assign({type:type,at:nowMs()},detail||{});
    listeners.slice().forEach(function(fn){try{fn(ev);}catch(e){}});
    return ev;
  }

  // ---- sublevel registry ---------------------------------------------------
  function registerSublevel(id,def){
    if(SUBLEVEL_IDS.indexOf(id)<0)return {ok:false,reason:'invalid-sublevel-id'};
    if(sublevels.has(id))return {ok:false,reason:'already-registered'};
    var d=Object.assign({id:id,playable:false,installed:false,title:id},def||{});
    d.id=id;d.playable=!!d.playable;d.installed=d.playable;
    sublevels.set(id,d);
    return {ok:true,sublevel:publicSublevel(d)};
  }
  function publicSublevel(d){return {id:d.id,title:d.title,playable:!!d.playable,installed:!!d.installed};}
  function getSublevel(id){return sublevels.get(id)||null;}
  function listRegistered(){return [...sublevels.values()].map(publicSublevel);}
  function isPlayable(id){var d=sublevels.get(id);return !!(d&&d.playable);}
  function activeSublevel(){return active;}
  function setActiveSublevel(id){
    if(id===null||id===undefined){active=null;return {ok:true,activeSublevel:null};}
    if(!isPlayable(id))return {ok:false,reason:'sublevel-not-playable'};
    active=id;emit('sublevel',{sublevel:id});
    return {ok:true,activeSublevel:id};
  }

  // ---- save helpers --------------------------------------------------------
  function validateState(state){
    if(typeof root.FreebuffSave==='undefined'||!root.FreebuffSave.validateState)return null;
    return root.FreebuffSave.validateState(state);
  }
  function validateCheckpointState(state){
    var bad=validateState(state);if(bad)return bad;
    if(SUBLEVEL_IDS.indexOf(state.sublevel)<0)return 'unknown-sublevel';
    if(!isPlayable(state.sublevel))return 'sublevel-not-playable';
    return null;
  }
  function peek(){
    var p=save.peek();
    if(p&&p.valid){
      // save.peek() returns a checkpoint summary; validate the full state of
      // the newest valid checkpoint so callers only see playable saves.
      var loaded=save.load();
      if(!loaded.ok)return Object.assign({},p,{valid:false,reason:loaded.reason||'invalid-checkpoint',playable:false});
      var bad=validateCheckpointState(loaded.state);
      if(bad)return Object.assign({},p,{valid:false,reason:bad,playable:false});
    }
    return p;
  }
  function continueGame(){
    var loaded=save.load();
    if(!loaded.ok)return {ok:false,reason:loaded.reason,checkpoint:null,state:null};
    var bad=validateCheckpointState(loaded.state);
    if(bad)return {ok:false,reason:bad,checkpoint:loaded.checkpoint||null,state:null};
    var d=sublevels.get(loaded.state.sublevel);
    return {ok:true,checkpoint:loaded.checkpoint,state:loaded.state,sublevel:d.id,title:d.title,save:loaded.save};
  }
  function listCheckpoints(){return save.listCheckpoints?save.listCheckpoints():[];}
  function startNewGame(opts){
    opts=opts||{};
    var r=save.deleteSave();
    active=null;transition=emptyTransition();pendingFailure=null;
    emit('new-game',{difficulty:opts.difficulty||null});
    return {ok:true,removed:!!(r&&r.removed),activeSublevel:null};
  }

  // ---- persistent player state ---------------------------------------------
  function sublevelFlags(state){
    var f={},b1=isObj(state.b1)?state.b1:null;
    if(b1&&isObj(b1.progression)){
      f.b1PatientEncounterResolved=!!b1.progression.resolved;
      f.b1SurvivorsSpoken=Math.max(0,Math.min(3,Math.round(Number(b1.progression.count)||0)));
    }
    if(b1)f.b1AccessGranted=!!b1.b2AccessAuthorized;
    if(state.sublevel==='B2'){
      var owned=isObj(state.weapons)&&Array.isArray(state.weapons.owned)?state.weapons.owned:[];
      f.b2PistolAcquired=owned.indexOf('pistol')>=0;
      f.b2PatientNeutralized=Array.isArray(state.enemies)&&state.enemies.some(function(e){return e&&e.id==='b2-patient-01'&&(e.defeated===true||e.state==='dead');});
      var sci=isObj(state.npcs)?state.npcs['b2-scientist-briefing']:null;
      f.b2ScientistBriefingComplete=!!(sci&&sci.completed);
    }
    return f;
  }
  function persistentFromState(state){
    if(!isObj(state)||!isObj(state.player))return null;
    var prev=isObj(state.persistent)?state.persistent:null;
    var owned=isObj(state.weapons)&&Array.isArray(state.weapons.owned)?state.weapons.owned.filter(function(w){return typeof w==='string';}):[];
    var equipped=isObj(state.weapons)&&typeof state.weapons.equipped==='string'&&owned.indexOf(state.weapons.equipped)>=0?state.weapons.equipped:'unarmed';
    if(!owned.length)equipped='unarmed';
    var ammoByWeapon={};
    if(prev&&isObj(prev.ammoByWeapon))ammoByWeapon=clone(prev.ammoByWeapon);
    for(var i=0;i<owned.length;i++){
      var wid=owned[i];
      if(wid==='pistol'&&isObj(state.ammo)){
        ammoByWeapon.pistol={loaded:Math.max(0,Number(state.ammo.loaded)||0),reserve:Math.max(0,Number(state.ammo.reserve)||0),
          capacity:isObj(state.ammo.capacity)?{loaded:Number(state.ammo.capacity.loaded)||15,reserve:Number(state.ammo.capacity.reserve)||30}:{loaded:15,reserve:30}};
      }else if(!ammoByWeapon[wid])ammoByWeapon[wid]={loaded:0,reserve:0,capacity:{loaded:0,reserve:0}};
    }
    // Drop ammo records for weapons that are no longer owned in this campaign.
    Object.keys(ammoByWeapon).forEach(function(wid){if(owned.indexOf(wid)<0)delete ammoByWeapon[wid];});
    var items=[];
    if(prev&&Array.isArray(prev.items))items=prev.items.filter(function(v){return typeof v==='string';}).slice();
    if(isObj(state.items)&&Array.isArray(state.items.collected)){
      state.items.collected.forEach(function(v){if(typeof v==='string'&&persistentItems.has(v)&&items.indexOf(v)<0)items.push(v);});
    }
    var flags=Object.assign({},prev&&isObj(prev.flags)?prev.flags:{},sublevelFlags(state));
    return {schema:STATE_SCHEMA,schemaVersion:STATE_SCHEMA_VERSION,difficulty:state.difficulty==='veteran'?'veteran':'rookie',
      health:Number(state.player.health),armor:Math.max(0,Number(state.player.armor)||0),
      weapons:{owned:owned,equipped:equipped},ammoByWeapon:ammoByWeapon,items:items,flags:flags};
  }
  // Applies persistent state to a save state. Only categories defined as
  // persistent travel; destination-specific transient state stays intact.
  function applyPersistent(state,persistent){
    if(!isObj(state)||!isObj(persistent))return state;
    var p=clone(persistent);
    p.schema=STATE_SCHEMA;p.schemaVersion=STATE_SCHEMA_VERSION;
    if(p.difficulty!=='rookie'&&p.difficulty!=='veteran')p.difficulty=state.difficulty||'rookie';
    state.persistent=p;
    state.difficulty=p.difficulty;
    state.player.health=clamp(finite(Number(p.health))?Number(p.health):state.player.health,0,100);
    state.player.armor=clamp(Math.max(0,Number(p.armor)||0),0,100);
    var owned=isObj(p.weapons)&&Array.isArray(p.weapons.owned)?p.weapons.owned.filter(function(w){return typeof w==='string';}):[];
    var equipped=isObj(p.weapons)&&owned.indexOf(p.weapons.equipped)>=0?p.weapons.equipped:'unarmed';
    state.weapons={owned:owned,equipped:equipped};
    var ammoByWeapon=isObj(p.ammoByWeapon)?p.ammoByWeapon:{};
    if(owned.indexOf('pistol')>=0){
      var pa=isObj(ammoByWeapon.pistol)?ammoByWeapon.pistol:null;
      if(pa)state.ammo={loaded:Math.max(0,Number(pa.loaded)||0),reserve:Math.max(0,Number(pa.reserve)||0),
        capacity:isObj(pa.capacity)?{loaded:Number(pa.capacity.loaded)||15,reserve:Number(pa.capacity.reserve)||30}:{loaded:15,reserve:30}};
    }
    return state;
  }

  // ---- transition state ----------------------------------------------------
  function beginTransition(to, sourceState){
    if(transition.status==='closing'||transition.status==='loading'||transition.status==='active'||transition.status==='awaiting-input')
      return {ok:false,reason:'transition-in-progress'};
    if(!active)return {ok:false,reason:'no-active-sublevel'};
    if(to===active)return {ok:false,reason:'already-active'};
    if(!isPlayable(to))return {ok:false,reason:'destination-not-playable'};
    if(!isObj(sourceState)||sourceState.sublevel!==active)return {ok:false,reason:'source-state-mismatch'};
    var bad=validateState(sourceState);
    if(bad)return {ok:false,reason:'invalid-source:'+bad};
    transition={status:'closing',from:active,to:to,startedAt:nowMs(),completedAt:0,failedAt:0,error:null,
      attempt:transition.attempt+1,sourceState:clone(sourceState),testFailure:null};
    var ev=emit('transition',{transition:publicTransition()});
    return {ok:true,transition:publicTransition()};
  }
  function markTransition(status,extra){
    if(transition.status==='idle')return {ok:false,reason:'no-transition'};
    transition.status=status;
    if(extra&&extra.error!==undefined)transition.error=extra.error;
    emit('transition',{transition:publicTransition()});
    return {ok:true,transition:publicTransition()};
  }
  function completeTransition(to, state, opts){
    opts=opts||{};
    if(transition.status==='idle')return {ok:false,reason:'no-transition'};
    if(!isObj(state))return failTransition('missing-destination-state');
    var checkpointId=opts.checkpointId||state.checkpointId||(String(to).toLowerCase()+'-entry');
    var label=opts.label||state.label||'Entered '+to;
    var copy;
    try{copy=JSON.parse(JSON.stringify(state));}catch(e){return failTransition('destination-state-not-serializable');}
    copy.sublevel=to;copy.checkpointId=checkpointId;
    var bad=validateCheckpointState(copy);
    if(bad)return failTransition('invalid-destination-state:'+bad);
    if(!copy.persistent)copy.persistent=persistentFromState(copy);
    var res=save.saveCheckpoint(to,checkpointId,copy,{label:label});
    if(!res.ok)return failTransition('checkpoint-failed:'+res.reason);
    var loaded=save.load();
    if(!loaded.ok||!loaded.checkpoint||loaded.checkpoint.sublevel!==to)
      return failTransition('checkpoint-verification-failed');
    var from=transition.from;
    active=to;
    transition=Object.assign({},transition,{status:'complete',completedAt:nowMs(),error:null});
    emit('transition',{transition:publicTransition(),checkpoint:res.checkpoint});
    emit('sublevel',{sublevel:to});
    return {ok:true,from:from,to:to,checkpoint:res.checkpoint,transition:publicTransition()};
  }
  function failTransition(reason){
    var msg=String(reason||'transition-failed');
    var t=transition;
    transition=Object.assign({},t,{status:'failed',failedAt:nowMs(),error:msg});
    emit('transition',{transition:publicTransition(),reason:msg});
    return {ok:false,reason:msg,transition:publicTransition(),activeSublevel:active};
  }
  function retryTransition(){
    if(transition.status!=='failed')return {ok:false,reason:'no-failed-transition'};
    var from=transition.from,to=transition.to,src=transition.sourceState;
    var attempt=transition.attempt;
    transition.status='closing';transition.error=null;transition.failedAt=0;transition.attempt=attempt+1;
    // A retry keeps the same source sublevel active for guard checks.
    active=from||active;
    emit('transition',{transition:publicTransition(),retry:true});
    return {ok:true,transition:publicTransition(),sourceState:src?clone(src):null};
  }
  function resetTransition(){
    if(transition.status==='closing'||transition.status==='loading'||transition.status==='active'||transition.status==='awaiting-input')
      return {ok:false,reason:'transition-in-progress'};
    transition=emptyTransition();
    emit('transition-reset',{});
    return {ok:true};
  }
  function transitionInfo(){return publicTransition();}
  function transitionSource(){return transition.sourceState?clone(transition.sourceState):null;}

  // ---- events / status -----------------------------------------------------
  function on(fn){
    if(typeof fn!=='function')return function(){};
    listeners.push(fn);
    return function(){var i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);};
  }
  function status(){
    return {engine:ENGINE,version:ENGINE_VERSION,schema:SCHEMA,schemaVersion:SCHEMA_VERSION,key:key,
      activeSublevel:active,sublevels:listRegistered(),transition:publicTransition(),
      save:(function(){try{return peek();}catch(e){return {valid:false,reason:'peek-failed'};}})()};
  }

  var api={
    engine:ENGINE,version:ENGINE_VERSION,schema:SCHEMA,schemaVersion:SCHEMA_VERSION,stateSchema:STATE_SCHEMA,stateSchemaVersion:STATE_SCHEMA_VERSION,
    SUBLEVEL_IDS:SUBLEVEL_IDS.slice(),key:key,save:save,
    registerSublevel:registerSublevel,getSublevel:getSublevel,listRegistered:listRegistered,isPlayable:isPlayable,
    activeSublevel:activeSublevel,setActiveSublevel:setActiveSublevel,
    startNewGame:startNewGame,continueGame:continueGame,peek:peek,listCheckpoints:listCheckpoints,validateCheckpointState:validateCheckpointState,
    persistentFromState:persistentFromState,applyPersistent:applyPersistent,registerPersistentItem:registerPersistentItem,
    beginTransition:beginTransition,completeTransition:completeTransition,failTransition:failTransition,
    retryTransition:retryTransition,resetTransition:resetTransition,transition:transitionInfo,transitionSource:transitionSource,
    markTransition:markTransition,on:on,status:status,
    // Documented test hook (not part of normal gameplay): the next transition
    // fails after the source sublevel is unloaded and before the destination
    // checkpoint is committed. The previous valid checkpoint is preserved.
    testHooks:{
      failNextTransition:function(reason){pendingFailure=String(reason||'simulated transition failure');return pendingFailure;},
      consumeFailure:function(){var r=pendingFailure;pendingFailure=null;return r;}
    }
  };
  return api;
}

root.FreebuffCampaign={engine:ENGINE,version:ENGINE_VERSION,schema:SCHEMA,schemaVersion:SCHEMA_VERSION,
  SUBLEVEL_IDS:SUBLEVEL_IDS.slice(),createCampaign:createCampaign};
if(typeof module!=='undefined'&&module.exports){
  module.exports={FreebuffCampaign:root.FreebuffCampaign,createCampaign:createCampaign,SUBLEVEL_IDS:SUBLEVEL_IDS};
}
})(typeof window!=='undefined'?window:globalThis);
