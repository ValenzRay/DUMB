/* FB-008 Freebuff reusable save engine v1.
 * Sublevel-independent persistent save storage with a versioned schema.
 * One active campaign save (id 'dumb-main') holding a short list of
 * checkpoints; the newest valid checkpoint is the active one.
 *
 * Usage:  const save = FreebuffSave.createSaveEngine({key, storage, migrate, isDead});
 * Methods:
 *   peek()                     -> {exists, valid, reason, checkpoint?, checkpointCount?, storage}
 *   hasValidSave()             -> boolean
 *   validate(raw)              -> {ok, reason?, save?, warnings?}   (raw JSON string or object)
 *   saveCheckpoint(sublevel, checkpointId, state, meta) -> {ok, checkpoint?, save?, reason?}
 *   load()                     -> {ok, checkpoint?, state?, save?, reason?}  (newest valid checkpoint)
 *   getMostRecent()            -> same as load()
 *   listCheckpoints()          -> newest-first summaries [{id, sublevel, label, savedAt, seq, difficulty, health}]
 *   deleteSave()               -> {ok, removed}                     (deletes the save and any corrupt backup)
 *   storageInfo()              -> {kind:'localStorage'|'custom'|'memory', persistent, errors}
 * Restoring a checkpoint into the running game is the floor adapter's job
 * (for B2: freebuff_b2_save_v1.js restore(state)). Checkpoints with a dead
 * player state (health <= 0 or isDead(state)) are refused and never replace a
 * valid checkpoint.
 *
 * Stored document (localStorage key, JSON):
 *   { schema:'DUMB-SAVE', schemaVersion:1, campaignId, createdAt, updatedAt,
 *     activeCheckpointId, checkpoints:[{id, sublevel, label, seq, savedAt, state}] }
 */
(function(root){
'use strict';
var ENGINE='FreebuffSave',ENGINE_VERSION=1,SCHEMA='DUMB-SAVE',SCHEMA_VERSION=1;
var DEFAULT_KEY='dumb_campaign_save_v1',CORRUPT_SUFFIX='_corrupt',MAX_CHECKPOINTS=8;
var DIFFICULTIES=['rookie','veteran'];

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function finite(v){return typeof v==='number'&&isFinite(v);}
function nowMs(){return Date.now();}

function resolveStorage(explicit){
  var errors=[],i;
  var candidates=[];
  if(explicit)candidates.push(explicit);
  try{if(root.localStorage)candidates.push(root.localStorage);}catch(e){errors.push('localStorage unavailable: '+e.message);}
  for(i=0;i<candidates.length;i++){
    var st=candidates[i];
    if(!st||typeof st.getItem!=='function'||typeof st.setItem!=='function'||typeof st.removeItem!=='function')continue;
    try{
      var probe='__dumb_save_probe__';
      st.setItem(probe,'1');
      if(st.getItem(probe)!=='1')throw Error('read-back mismatch');
      st.removeItem(probe);
      return {kind:explicit&&st===explicit?'custom':'localStorage',persistent:true,impl:st,errors:errors};
    }catch(e){errors.push('storage write failed: '+e.message);}
  }
  var mem={};
  return {kind:'memory',persistent:false,errors:errors,impl:{
    getItem:function(k){return Object.prototype.hasOwnProperty.call(mem,k)?mem[k]:null;},
    setItem:function(k,v){mem[k]=String(v);},
    removeItem:function(k){delete mem[k];}
  }};
}

// Generic state validation for the FB-008 save state schema. Floor adapters
// may extend their own state, but these common fields are required.
function validateState(state){
  if(!isObj(state))return 'state-not-an-object';
  if(typeof state.sublevel!=='string'||!state.sublevel)return 'sublevel';
  if(typeof state.checkpointId!=='string'||!state.checkpointId)return 'checkpointId';
  if(DIFFICULTIES.indexOf(state.difficulty)<0)return 'difficulty';
  var p=state.player;
  if(!isObj(p))return 'player';
  if(!finite(p.x)||!finite(p.z)||!finite(p.angle)||!finite(p.pitch))return 'player-pose';
  if(!finite(p.health)||p.health<-1000||p.health>10000)return 'player-health';
  if(!finite(p.armor)||p.armor<0)return 'player-armor';
  if(!isObj(state.weapons)||typeof state.weapons.equipped!=='string'||!Array.isArray(state.weapons.owned))return 'weapons';
  if(!isObj(state.ammo)||!finite(state.ammo.loaded)||!finite(state.ammo.reserve)||state.ammo.loaded<0||state.ammo.reserve<0)return 'ammo';
  if(!Array.isArray(state.enemies))return 'enemies';
  if(!isObj(state.items)||!Array.isArray(state.items.collected))return 'items';
  if(!Array.isArray(state.doors))return 'doors';
  if(!isObj(state.objectives)||!Array.isArray(state.objectives.completed))return 'objectives';
  if(!isObj(state.interlocks))return 'interlocks';
  if(!isObj(state.npcs))return 'npcs';
  if(!(state.map===null||isObj(state.map)))return 'map';
  return null;
}

function validateSave(data,opts){
  opts=opts||{};
  if(!isObj(data))return {ok:false,reason:'not-an-object'};
  if(data.schema!==SCHEMA)return {ok:false,reason:'unknown-schema'};
  if(!Number.isInteger(data.schemaVersion))return {ok:false,reason:'missing-version'};
  if(data.schemaVersion>SCHEMA_VERSION)return {ok:false,reason:'incompatible-version'};
  if(data.schemaVersion<SCHEMA_VERSION)return {ok:false,reason:'incompatible-version'};
  if(!Array.isArray(data.checkpoints)||!data.checkpoints.length)return {ok:false,reason:'no-checkpoints'};
  var warnings=[],valid=[];
  for(var i=0;i<data.checkpoints.length;i++){
    var cp=data.checkpoints[i];
    if(!isObj(cp)||typeof cp.id!=='string'||!cp.id||typeof cp.sublevel!=='string'||!cp.sublevel||!finite(cp.savedAt)||!isObj(cp.state)){warnings.push('skip-checkpoint-'+i);continue;}
    var bad=validateState(cp.state);
    if(bad){warnings.push('skip-checkpoint-'+i+':'+bad);continue;}
    valid.push(cp);
  }
  if(!valid.length)return {ok:false,reason:'no-valid-checkpoint'};
  var save=Object.assign({},data);save.checkpoints=valid;
  return {ok:true,save:save,warnings:warnings};
}

function newestCheckpoint(data){
  var best=null;
  for(var i=0;i<data.checkpoints.length;i++){
    var cp=data.checkpoints[i];
    if(!best||(cp.savedAt>best.savedAt)||(cp.savedAt===best.savedAt&&(cp.seq||0)>=(best.seq||0)))best=cp;
  }
  return best;
}
function cpSummary(cp){
  return {id:cp.id,sublevel:cp.sublevel,label:cp.label||cp.id,savedAt:cp.savedAt,seq:cp.seq||0,difficulty:cp.state.difficulty,health:cp.state.player.health,checkpointId:cp.state.checkpointId};
}

function createSaveEngine(opts){
  opts=opts||{};
  var key=opts.key||DEFAULT_KEY,store=resolveStorage(opts.storage);
  var campaignId=opts.campaignId||'dumb-main',maxCheckpoints=opts.maxCheckpoints||MAX_CHECKPOINTS;
  var isDeadHook=typeof opts.isDead==='function'?opts.isDead:null;
  var migrateHook=typeof opts.migrate==='function'?opts.migrate:null;
  var now=typeof opts.now==='function'?opts.now:nowMs;
  var lastError=null;

  function storageInfo(){return {kind:store.kind,persistent:store.persistent,errors:store.errors.slice()};}
  function readRaw(){try{return store.impl.getItem(key);}catch(e){lastError='read-failed: '+e.message;return null;}}
  function writeRaw(text){try{store.impl.setItem(key,text);return null;}catch(e){return 'write-failed: '+e.message;}}
  function read(){
    lastError=null;
    var raw=readRaw();
    if(raw===null||raw===undefined||raw==='')return {exists:false,valid:false,reason:'no-save',raw:null};
    var data;
    try{data=JSON.parse(raw);}catch(e){return {exists:true,valid:false,reason:'corrupt-json',raw:raw};}
    if(isObj(data)&&Number.isInteger(data.schemaVersion)&&data.schemaVersion<SCHEMA_VERSION&&migrateHook){
      try{var m=migrateHook(data);if(m)data=m;}catch(e){lastError='migrate-failed: '+e.message;}
    }
    var v=validateSave(data);
    if(!v.ok)return {exists:true,valid:false,reason:v.reason,raw:raw,data:data,warnings:v.warnings};
    return {exists:true,valid:true,raw:raw,data:v.save,warnings:v.warnings};
  }
  function peek(){
    var r=read();
    if(!r.exists)return {exists:false,valid:false,reason:'no-save',storage:storageInfo()};
    if(!r.valid)return {exists:true,valid:false,reason:r.reason,storage:storageInfo()};
    var cp=newestCheckpoint(r.data);
    return {exists:true,valid:true,reason:null,storage:storageInfo(),checkpoint:cpSummary(cp),checkpointCount:r.data.checkpoints.length,warnings:r.warnings||[]};
  }
  function hasValidSave(){return peek().valid;}
  function validate(raw){
    var data=raw;
    if(typeof raw==='string'){try{data=JSON.parse(raw);}catch(e){return {ok:false,reason:'corrupt-json'};}}
    if(isObj(data)&&Number.isInteger(data.schemaVersion)&&data.schemaVersion<SCHEMA_VERSION&&migrateHook){
      try{var m=migrateHook(data);if(m)data=m;}catch(e){return {ok:false,reason:'migration-failed'};}
    }
    var v=validateSave(data);
    if(!v.ok)return {ok:false,reason:v.reason};
    return {ok:true,save:v.save,warnings:v.warnings,checkpoint:cpSummary(newestCheckpoint(v.save))};
  }
  function stateIsDead(state){
    if(isDeadHook){try{if(isDeadHook(state))return true;}catch(e){}}
    return !isObj(state)||!isObj(state.player)||!(state.player.health>0);
  }
  function saveCheckpoint(sublevel,checkpointId,state,meta){
    meta=meta||{};
    if(typeof sublevel!=='string'||!sublevel)return {ok:false,reason:'invalid-sublevel'};
    if(typeof checkpointId!=='string'||!checkpointId)return {ok:false,reason:'invalid-checkpoint-id'};
    if(!isObj(state))return {ok:false,reason:'invalid-state'};
    var copy;
    try{copy=JSON.parse(JSON.stringify(state));}catch(e){return {ok:false,reason:'state-not-serializable'};}
    var t=now();
    copy.sublevel=sublevel;copy.checkpointId=checkpointId;copy.savedAt=t;
    if(stateIsDead(copy))return {ok:false,reason:'dead-state'};
    var bad=validateState(copy);
    if(bad)return {ok:false,reason:'invalid-state:'+bad};
    var existing=read(),data;
    if(existing.exists&&!existing.valid){
      // Keep one copy of unreadable data aside, then replace it with a clean save.
      try{store.impl.setItem(key+CORRUPT_SUFFIX,String(existing.raw).slice(0,65536));}catch(e){}
    }
    if(existing.exists&&existing.valid)data=existing.data;
    else data={schema:SCHEMA,schemaVersion:SCHEMA_VERSION,campaignId:campaignId,createdAt:t,updatedAt:t,activeCheckpointId:null,checkpoints:[]};
    var maxSeq=0;
    for(var i=0;i<data.checkpoints.length;i++)maxSeq=Math.max(maxSeq,Number(data.checkpoints[i].seq)||0);
    var cp={id:checkpointId,sublevel:sublevel,label:(typeof meta.label==='string'&&meta.label)?meta.label:checkpointId,seq:maxSeq+1,savedAt:t,state:copy};
    var kept=[];
    for(i=0;i<data.checkpoints.length;i++)if(data.checkpoints[i].id!==checkpointId)kept.push(data.checkpoints[i]);
    kept.push(cp);
    kept.sort(function(a,b){return (a.seq||0)-(b.seq||0);});
    while(kept.length>maxCheckpoints)kept.shift();
    data.checkpoints=kept;data.activeCheckpointId=cp.id;data.updatedAt=t;
    var err=writeRaw(JSON.stringify(data));
    if(err){lastError=err;return {ok:false,reason:err};}
    return {ok:true,checkpoint:cpSummary(cp),save:data,checkpointCount:kept.length,storage:storageInfo()};
  }
  function load(){
    var r=read();
    if(!r.exists)return {ok:false,reason:'no-save'};
    if(!r.valid)return {ok:false,reason:r.reason};
    var cp=newestCheckpoint(r.data);
    return {ok:true,checkpoint:cpSummary(cp),state:cp.state,save:r.data};
  }
  function listCheckpoints(){
    var r=read();
    if(!r.valid)return [];
    return r.data.checkpoints.slice().sort(function(a,b){return (b.savedAt-a.savedAt)||((b.seq||0)-(a.seq||0));}).map(cpSummary);
  }
  function deleteSave(){
    var removed=false;
    try{if(store.impl.getItem(key)!==null){store.impl.removeItem(key);removed=true;}}catch(e){lastError='delete-failed: '+e.message;}
    try{store.impl.removeItem(key+CORRUPT_SUFFIX);}catch(e){}
    return {ok:true,removed:removed};
  }
  return {
    engine:ENGINE,engineVersion:ENGINE_VERSION,schema:SCHEMA,schemaVersion:SCHEMA_VERSION,key:key,campaignId:campaignId,
    peek:peek,hasValidSave:hasValidSave,validate:validate,saveCheckpoint:saveCheckpoint,load:load,getMostRecent:load,
    listCheckpoints:listCheckpoints,deleteSave:deleteSave,storageInfo:storageInfo,
    get lastError(){return lastError;}
  };
}

root.FreebuffSave={createSaveEngine:createSaveEngine,SCHEMA:SCHEMA,SCHEMA_VERSION:SCHEMA_VERSION,ENGINE:ENGINE,ENGINE_VERSION:ENGINE_VERSION,DIFFICULTIES:DIFFICULTIES.slice(),validateState:validateState,validateSave:validateSave};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffSave;
})(typeof window!=='undefined'?window:globalThis);
