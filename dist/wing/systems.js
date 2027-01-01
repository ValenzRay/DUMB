window.FREEBUFF_FB013={optimize:true,level:'B2',overlay:false,mode:'opt'}
;/* FB-008 Freebuff reusable save engine v1.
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

;
/* FB-009 Freebuff reusable Agent Interface settings model v1.
 * Sublevel-independent settings storage, defaults and change notifications.
 * Dedicated, versioned localStorage key, separate from the FB-008 campaign
 * save (dumb_campaign_save_v1) and from the approved Rookie map prefs
 * (freebuff_map_prefs_v1, Rookie-only minimap size / visibility).
 *
 * Settings document (key dumb_agent_settings_v1, JSON):
 *   { schema:'DUMB-AGENT-SETTINGS', schemaVersion:1,
 *     audio:{master,music,sfx,dialogue},
 *     controls:{lookSensitivity,joystickOpacity},
 *     display:{classic64} }
 * Values are clamped to their allowed range. Invalid, corrupt or
 * incompatible documents fall back to the defaults field by field; a missing
 * or blocked storage falls back to an in-memory store without throwing.
 *
 * API (window.FreebuffAgentSettings):
 *   createSettingsEngine({key, storage}) -> engine
 *     engine.get() / engine.get(path)
 *     engine.set(path, value) -> {ok, value, reason?}
 *     engine.update(patch) -> {ok, settings}
 *     engine.reset() -> {ok, settings}          (settings key only; never touches campaign save)
 *     engine.subscribe(fn) -> unsubscribe        fn(settings, {path, value, source})
 *     engine.peek() -> {ok, source, reason, settings, storage}
 *     engine.storageInfo()
 *   DEFAULTS, RANGES, STORAGE_KEY, SCHEMA, SCHEMA_VERSION, cloneDefaults()
 * Paths: audio.master audio.music audio.sfx audio.dialogue
 *        controls.lookSensitivity controls.joystickOpacity display.classic64
 * Minimap size / visibility are NOT stored here: they stay in the approved
 * Rookie-only map prefs key and the interface routes them through the map.
 */
(function(root){
'use strict';
if(root.FreebuffAgentSettings)return;
var ENGINE='FreebuffAgentSettings',ENGINE_VERSION=1;
var STORAGE_KEY='dumb_agent_settings_v1';
var SCHEMA='DUMB-AGENT-SETTINGS',SCHEMA_VERSION=1;
var DEFAULTS={
  audio:{master:1,music:1,sfx:1,dialogue:1},
  controls:{lookSensitivity:1,joystickOpacity:1},
  display:{classic64:true}
};
var RANGES={
  'audio.master':[0,1],
  'audio.music':[0,1],
  'audio.sfx':[0,1],
  'audio.dialogue':[0,1],
  'controls.lookSensitivity':[0.5,2],
  'controls.joystickOpacity':[0.25,1]
};
var BOOLEANS=['display.classic64'];
var PATHS=Object.keys(RANGES).concat(BOOLEANS);

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function clone(v){return JSON.parse(JSON.stringify(v));}
function cloneDefaults(){return clone(DEFAULTS);}
function clamp(n,a,b){return Math.max(a,Math.min(b,n));}
function round4(n){return Math.round(n*10000)/10000;}

function resolveStorage(explicit){
  var errors=[],candidates=[];
  if(explicit)candidates.push(explicit);
  try{if(root.localStorage)candidates.push(root.localStorage);}catch(e){errors.push('localStorage unavailable: '+e.message);}
  for(var i=0;i<candidates.length;i++){
    var st=candidates[i];
    if(!st||typeof st.getItem!=='function'||typeof st.setItem!=='function'||typeof st.removeItem!=='function')continue;
    try{
      var probe='__dumb_agent_settings_probe__';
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

function normalize(raw){
  var out=cloneDefaults(),applied=0,invalid=0;
  if(!isObj(raw))return {settings:out,source:'invalid',reason:'not-an-object'};
  if(raw.schema!==SCHEMA)return {settings:out,source:'invalid',reason:'unknown-schema'};
  if(raw.schemaVersion!==SCHEMA_VERSION)return {settings:out,source:'invalid',reason:'incompatible-version'};
  ['audio','controls','display'].forEach(function(section){
    var src=isObj(raw[section])?raw[section]:null;
    Object.keys(DEFAULTS[section]).forEach(function(name){
      var path=section+'.'+name;
      if(!src||!Object.prototype.hasOwnProperty.call(src,name)){invalid++;return;}
      var v=src[name];
      if(BOOLEANS.indexOf(path)>=0){
        if(typeof v==='boolean'){out[section][name]=v;applied++;}
        else invalid++;
      }else{
        var r=RANGES[path];
        if(typeof v==='number'&&isFinite(v)&&v>=r[0]&&v<=r[1]){out[section][name]=round4(v);applied++;}
        else invalid++;
      }
    });
  });
  return {settings:out,source:invalid?'partial':(applied?'stored':'defaults'),reason:invalid?'invalid-fields':null};
}

function createSettingsEngine(opts){
  opts=opts||{};
  var key=opts.key||STORAGE_KEY,store=resolveStorage(opts.storage);
  var listeners=[];
  var lastError=null;

  function storageInfo(){return {kind:store.kind,persistent:store.persistent,errors:store.errors.slice()};}
  function readRaw(){try{return store.impl.getItem(key);}catch(e){lastError='read-failed: '+e.message;return null;}}
  function writeRaw(text){try{store.impl.setItem(key,text);return null;}catch(e){return 'write-failed: '+e.message;}}
  function load(){
    lastError=null;var raw=readRaw();
    if(raw===null||raw===undefined||raw==='')return {ok:false,source:'empty',reason:'no-settings',settings:cloneDefaults()};
    var parsed;
    try{parsed=JSON.parse(raw);}catch(e){return {ok:false,source:'invalid',reason:'corrupt-json',settings:cloneDefaults()};}
    var n=normalize(parsed);
    if(n.source==='invalid')return {ok:false,source:'invalid',reason:n.reason,settings:n.settings};
    return {ok:true,source:n.source,reason:n.reason,settings:n.settings};
  }
  function persist(settings){
    var err=writeRaw(JSON.stringify(Object.assign({schema:SCHEMA,schemaVersion:SCHEMA_VERSION},settings)));
    if(err){lastError=err;return err;}
    return null;
  }
  var initial=load();
  var current=initial.settings;
  // Persist normalized defaults once when the stored document is missing,
  // damaged or partial, so later loads are deterministic. Only the settings
  // key is touched; the campaign save is never read or written here.
  if(initial.source!=='stored')persist(current);

  function get(path){
    if(!path)return clone(current);
    var parts=String(path).split('.');
    var v=current;
    for(var i=0;i<parts.length;i++){if(!isObj(v)||!Object.prototype.hasOwnProperty.call(v,parts[i]))return undefined;v=v[parts[i]];}
    return v;
  }
  function emit(path,value,source){
    var snap=clone(current);
    listeners.slice().forEach(function(fn){try{fn(snap,{path:path,value:value,source:source});}catch(e){}});
  }
  function set(path,value,source){
    if(BOOLEANS.indexOf(path)>=0){
      if(typeof value!=='boolean')return {ok:false,reason:'invalid-value'};
    }else if(RANGES[path]){
      if(typeof value!=='number'||!isFinite(value))return {ok:false,reason:'invalid-value'};
      value=round4(clamp(value,RANGES[path][0],RANGES[path][1]));
    }else return {ok:false,reason:'unknown-setting'};
    var parts=path.split('.'),section=parts[0],name=parts[1];
    if(current[section][name]===value)return {ok:true,value:value,changed:false};
    current[section][name]=value;
    var err=persist(current);
    emit(path,value,source||'set');
    return err?{ok:false,reason:err,value:value}:{ok:true,value:value,changed:true};
  }
  function update(patch){
    if(!isObj(patch))return {ok:false,reason:'invalid-patch'};
    var changed=false;
    PATHS.forEach(function(path){
      var parts=path.split('.'),section=parts[0],name=parts[1];
      if(isObj(patch[section])&&Object.prototype.hasOwnProperty.call(patch[section],name)){
        var r=set(path,patch[section][name],'update');
        if(r.ok&&r.changed)changed=true;
      }
    });
    return {ok:true,changed:changed,settings:clone(current)};
  }
  function reset(){
    current=cloneDefaults();
    var err=persist(current);
    emit(null,null,'reset');
    return err?{ok:false,reason:err,settings:clone(current)}:{ok:true,settings:clone(current)};
  }
  function subscribe(fn){
    if(typeof fn!=='function')return function(){};
    listeners.push(fn);
    return function(){var i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);};
  }
  function peek(){
    var r=load();
    return {ok:r.ok,source:r.source,reason:r.reason,settings:clone(current),storage:storageInfo()};
  }
  return {
    engine:ENGINE,engineVersion:ENGINE_VERSION,key:key,schema:SCHEMA,schemaVersion:SCHEMA_VERSION,
    get:get,set:set,update:update,reset:reset,subscribe:subscribe,peek:peek,storageInfo:storageInfo,
    get lastError(){return lastError;}
  };
}

root.FreebuffAgentSettings={
  ENGINE:ENGINE,ENGINE_VERSION:ENGINE_VERSION,STORAGE_KEY:STORAGE_KEY,SCHEMA:SCHEMA,SCHEMA_VERSION:SCHEMA_VERSION,
  DEFAULTS:clone(DEFAULTS),RANGES:clone(RANGES),PATHS:PATHS.slice(),
  cloneDefaults:cloneDefaults,createSettingsEngine:createSettingsEngine,normalize:normalize
};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffAgentSettings;
})(typeof window!=='undefined'?window:globalThis);

;
/* FB-009 Freebuff reusable audio category mixer v1.
 * Sublevel-independent. Load inside the gameplay window BEFORE the first
 * gesture so every AudioContext the approved gameplay creates is tracked.
 *
 * What it does:
 *  - Wraps window.AudioContext / window.webkitAudioContext to track contexts.
 *  - Wraps AudioNode.prototype.connect so any node connected to
 *    ctx.destination is routed through per-context gain buses:
 *        node -> category gain -> master gain -> ctx.destination
 *    Gain values come from FB-009 settings:
 *        master   -> settings.audio.master  (affects every category)
 *        sfx      -> settings.audio.sfx
 *        dialogue -> settings.audio.dialogue
 *        music    -> settings.audio.music
 *    At the default settings every gain is 1, so the approved audio graph
 *    sounds exactly as before (a unity gain adds no change).
 *  - Assigns each new context a category. Default is 'sfx'. A sublevel
 *    adapter can wrap a context creation with setCreationHint('dialogue') or
 *    setCreationHint('music'), or call assignCategory(ctx, category).
 *  - suspendAll() / resumeAll() suspend and resume tracked contexts for the
 *    Agent Interface pause. Existing state is restored on resume. While the
 *    audio is suspended, ctx.resume() calls from gameplay gesture-unlock
 *    listeners are held until resumeAll().
 *
 * Categories without a source in the current sublevel stay functional
 * through the same hook: a future level creates its music AudioContext while
 * the creation hint is 'music' (or calls assignCategory(ctx,'music')) and the
 * Music volume setting controls it with no change to this file.
 *
 * API (window.FreebuffAgentAudio):
 *   version, categories
 *   createMixer(win) -> mixer       (default mixer for this window is exported)
 *   mixer.setCreationHint(category|null)   ('sfx'|'dialogue'|'music'|null)
 *   mixer.assignCategory(ctx, category)
 *   mixer.apply(settings)           (reads settings.audio)
 *   mixer.suspendAll() / mixer.resumeAll()
 *   mixer.latest(category) -> gain value or undefined
 *   mixer.status() -> {contexts:[{category,state,hasBus}],gains:{master,sfx,dialogue,music},hint}
 */
(function(root){
'use strict';
if(root.FreebuffAgentAudio)return;
var CATEGORIES=['sfx','dialogue','music'];
var DEFAULT_AUDIO={master:1,music:1,sfx:1,dialogue:1};

function createMixer(win){
  win=win||root;
  var records=[],suspendedByAgent=[],hint=null,hintTimer=null,currentAudio=Object.assign({},DEFAULT_AUDIO);
  var wrapped=false,connectWrapped=false,OrigAC=null,ACKey=null;

  function validCategory(c){return CATEGORIES.indexOf(c)>=0;}
  function setCreationHint(category,holdMs){
    hint=validCategory(category)?category:null;
    if(hintTimer){try{clearTimeout(hintTimer);}catch(e){}hintTimer=null;}
    if(hint){
      hintTimer=setTimeout(function(){hint=null;hintTimer=null;},holdMs||60);
      if(hintTimer&&typeof hintTimer.unref==='function')hintTimer.unref();
    }
    return hint;
  }
  function busFor(rec){
    if(rec.bus)return rec.bus;
    var ctx=rec.ctx;
    var master=ctx.createGain();
    master.gain.value=currentAudio.master;
    var cats={};
    CATEGORIES.forEach(function(cat){
      var g=ctx.createGain();
      g.gain.value=currentAudio[cat];
      origConnect.call(g,master);
      cats[cat]=g;
    });
    // Trusted direct connection to the real destination (bypasses our wrap).
    origConnect.call(master,ctx.destination);
    rec.bus={master:master,cats:cats};
    applyAudioTo(rec);
    return rec.bus;
  }
  function applyAudioTo(rec){
    if(!rec.bus)return;
    try{
      rec.bus.master.gain.value=currentAudio.master;
      CATEGORIES.forEach(function(cat){rec.bus.cats[cat].gain.value=currentAudio[cat];});
    }catch(e){}
  }
  function assignCategory(ctx,category){
    if(!ctx||!validCategory(category))return false;
    var rec=findRecord(ctx);
    if(!rec)return false;
    rec.category=category;
    return true;
  }
  function findRecord(ctx){
    for(var i=0;i<records.length;i++)if(records[i].ctx===ctx)return records[i];
    return null;
  }
  var holdResume=false;
  function wrapResume(ctx){
    try{
      if(!ctx||typeof ctx.resume!=='function'||ctx.__fbagentResumeWrapped)return;
      var origResume=ctx.resume.bind(ctx);
      ctx.resume=function(){
        // While the Agent Interface has the audio suspended, gesture unlock
        // listeners in the gameplay (pointerdown -> ctx.resume()) must not
        // restart sound. The resumeAll() call lifts this guard.
        if(holdResume)return Promise.resolve();
        return origResume.apply(ctx,arguments);
      };
      try{ctx.__fbagentResumeWrapped=true;}catch(e){}
    }catch(e){}
  }
  function register(ctx,category){
    var rec={ctx:ctx,category:validCategory(category)?category:'sfx',bus:null};
    records.push(rec);
    wrapResume(ctx);
    busFor(rec);
    return rec;
  }

  // Capture the real prototype methods before wrapping.
  var origConnect=null;
  try{origConnect=win.AudioNode.prototype.connect;}catch(e){}
  if(typeof origConnect!=='function')return null;

  function wrapKey(key){
    var Orig=win[key];
    if(typeof Orig!=='function')return;
    OrigAC=Orig;ACKey=key;
    var Wrapped=function(){
      var ctx=Reflect.construct(Orig,arguments,Orig);
      try{register(ctx,hint||'sfx');}catch(e){}
      return ctx;
    };
    Wrapped.prototype=Orig.prototype;
    try{Object.setPrototypeOf(Wrapped,Orig);}catch(e){}
    try{win[key]=Wrapped;}catch(e){}
  }
  function installConstructors(){
    if(wrapped)return;
    wrapKey('AudioContext');
    wrapKey('webkitAudioContext');
    wrapped=true;
  }
  function installConnect(){
    if(connectWrapped)return;connectWrapped=true;
    win.AudioNode.prototype.connect=function(dest){
      try{
        if(dest&&dest===this.context.destination){
          var rec=findRecord(this.context);
          if(rec){
            var bus=busFor(rec);
            var target=bus.cats[rec.category]||bus.cats.sfx;
            return origConnect.apply(this,[target].concat(Array.prototype.slice.call(arguments,1)));
          }
        }
      }catch(e){}
      return origConnect.apply(this,arguments);
    };
  }
  installConstructors();
  installConnect();

  function apply(settings){
    var a=(settings&&settings.audio)||{};
    CATEGORIES.forEach(function(cat){currentAudio[cat]=clamp01(Number(a[cat]));});
    currentAudio.master=clamp01(Number(a.master));
    records.forEach(applyAudioTo);
    return mixer;
  }
  function clamp01(n){return typeof n==='number'&&isFinite(n)?Math.max(0,Math.min(1,n)):1;}
  function suspendAll(){
    holdResume=true;
    var changed=[];
    records.forEach(function(rec){
      var c=rec.ctx;
      try{
        if(c.state==='running'){
          suspendedByAgent.push(c);
          var p=c.suspend();
          if(p&&p.catch)p.catch(function(){});
          changed.push(c);
        }
      }catch(e){}
    });
    return changed.length;
  }
  function resumeAll(){
    holdResume=false;
    var list=suspendedByAgent;suspendedByAgent=[];
    list.forEach(function(c){
      try{
        var p=c.resume();
        if(p&&p.catch)p.catch(function(){});
      }catch(e){}
    });
    return list.length;
  }
  function latest(category){
    for(var i=records.length-1;i>=0;i--){
      var rec=records[i];
      if(rec.category===category&&rec.bus){try{return rec.bus.cats[category].gain.value;}catch(e){}}
    }
    return undefined;
  }
  function status(){
    return {
      version:1,
      hint:hint,
      gains:{master:currentAudio.master,sfx:currentAudio.sfx,dialogue:currentAudio.dialogue,music:currentAudio.music},
      contexts:records.map(function(rec){
        var state='unknown';try{state=rec.ctx.state;}catch(e){}
        return {category:rec.category,state:state,hasBus:!!rec.bus};
      }),
      suspendedByAgent:suspendedByAgent.length,holdResume:holdResume
    };
  }
  var mixer={
    version:1,categories:CATEGORIES.slice(),
    setCreationHint:setCreationHint,assignCategory:assignCategory,find:findRecord,
    apply:apply,suspendAll:suspendAll,resumeAll:resumeAll,latest:latest,status:status,
    // Documented hook for future levels with their own music/voice bus.
    attach:function(ctx,category){return assignCategory(ctx,category);}
  };
  return mixer;
}

var defaultMixer=null;
try{defaultMixer=createMixer(root);}catch(e){}
root.FreebuffAgentAudio={version:1,categories:CATEGORIES.slice(),createMixer:createMixer,defaultMixer:defaultMixer};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffAgentAudio;
})(typeof window!=='undefined'?window:globalThis);

;
/* FB-015 Freebuff global audio manager v1 (D.U.M.B.).
 * Sublevel-independent audio infrastructure. No B1/B2 knowledge lives here:
 * floor adapters configure the coordinate system, occlusion queries and
 * compatibility hooks. One AudioContext is shared per window; every later
 * new AudioContext()/webkitAudioContext() returns that same shared context.
 *
 * Routing hierarchy (player-facing settings in brackets):
 *   master [audio.master]
 *     music [audio.music]
 *     dialogue [audio.dialogue]
 *     sfx [audio.sfx]
 *       player | weapon | enemyVoice | enemyAttack | npc | doors | ui |
 *       cinematic | ambience | default          (internal subcategories)
 *
 * API (window.FreebuffAudioManager):
 *   version, PRIORITY, CATEGORIES, SUBCATEGORIES, DEFAULT_LIMITS,
 *   DEFAULT_OCCLUSION, DEFAULT_DUCK
 *   acquire(win, opts) -> manager singleton for that window
 *   getInstance(win) -> manager or null
 *   createManager(win, opts) -> new manager (not stored on win unless opts.singleton)
 *
 * Manager API (all methods fail gracefully and never throw into gameplay):
 *   configure({...}) / init(opts) / attachContext(ctx) / getContext() /
 *   ensureContext() / getLegacyAmbientTarget() / getBuses() / state()
 *   unlock() / start() / tick(nowMs) / isReady() / isPaused()
 *   lockScene(owner) / currentScene()
 *   loadAsset({key,url,owner,buffer,decode}) / createProceduralAsset(key,fn,opts) /
 *   hasAsset(key) / getAsset(key) / releaseAsset(key) / cacheStatus()
 *   playOneShot(opts) / createLoop(opts) / playDialogue(opts) /
 *   startMusic(opts) / stopMusic(opts)
 *   registerEmitter(def) / registerEmitters(list) / updateEmitter(id,patch) /
 *   setEmitterPosition(id,x,y) / removeEmitter(id) / removeOwnerEmitters(owner)
 *   setListener({x,y,angle}) / updateListener(x,y,angle)
 *   applySettings(settingsOrAudio,opts) / setCategoryVolume(name,value) /
 *   setSubcategoryVolume(name,value) / getVolumes() / refreshSettings()
 *   pause(reason) / resume()
 *   duck(id,levels) / unduck(id)
 *   stopVoice(handleOrId,fadeMs) / stopOwner(owner,opts) / stopAll(opts) /
 *   cancelDialogue(opts) / disposeScene(owner) / dispose(opts)
 *   createVoiceBank(def) / removeVoiceBank(id)
 *   pushHint(category) / popHint() / withHint(category,fn) /
 *   setCreationHint(category,holdMs) / setDiagnosticsEnabled(bool) /
 *   diagnostics(opts) / inspectEmitter(id) / diagnosticReport() / errors()
 *
 * Coordinates: the positional engine works in METRES on the same top-down
 * plane as the game map: +x is map right, +y is map row-down. The listener
 * faces (cos(angle), sin(angle)); the right vector is (-sin(angle), cos(angle)).
 * pan = dot(normalize(source - listener), right), positive = right speaker.
 * This matches the approved B1/B2 pan formulas exactly.
 */
(function(root){
'use strict';
if(root.FreebuffAudioManager&&root.FreebuffAudioManager.version>=1)return;
var VERSION=1;
var PRIORITY={ESSENTIAL_DIALOGUE:1,PLAYER_FEEDBACK:2,ENEMY_ATTACK:3,VOCALIZATION:4,ENVIRONMENT:5,DISTANT:6};
var CATEGORIES=['music','dialogue','sfx'];
var SUBCATEGORIES=['player','weapon','enemyVoice','enemyAttack','npc','doors','ui','cinematic','ambience','default'];
var DEFAULT_LIMITS={
  maxOneShots:24,             // active one-shot voices (priority 2..6)
  reserveForCritical:4,       // priority >= 4 voices cannot use the last 4 one-shot slots
  maxPerOwner:10,
  maxPositionalEmitters:12,   // audible positional emitters; nearest selected, rest virtualized
  emitterHysteresisSlots:2,   // active emitters keep their slot slightly past the cap
  maxLoops:36,                // active non-emitter loops (beds, machinery, music excluded)
  maxDialogue:1,              // essential dialogue slot: accidental overlap is refused
  maxDialogueTotal:2,         // only with allowOverlap / crowd lines
  maxMusic:1,
  maxVocalizationsPerBank:2
};
var DEFAULT_OCCLUSION={
  wallGain:0.18, wallCutoffFactor:0.22,
  doorGain:0.34, doorCutoffFactor:0.30,
  doorwayGain:0.94, doorwayCutoffFactor:0.90,
  minCutoff:220, maxWalls:4, baseCutoff:6000,
  updateIntervalMs:160, staleMs:40
};
var DEFAULT_DUCK={music:0.65,sfx:0.85,ambience:0.75,dialogue:1,master:1,attackMs:350,releaseMs:700};
var SETTINGS_KEY='dumb_agent_settings_v1';
var UNITY_AUDIO={master:1,music:1,sfx:1,dialogue:1};

function isObj(v){return !!v&&typeof v==='object';}
function clone(v){try{return JSON.parse(JSON.stringify(v));}catch(e){return null;}}
function clamp(n,a,b){return Math.max(a,Math.min(b,n));}
function clamp01(n){n=Number(n);return isFinite(n)?clamp(n,0,1):1;}
function num(n,d){n=Number(n);return isFinite(n)?n:d;}
function merge(){var out={};for(var i=0;i<arguments.length;i++){var a=arguments[i];if(!isObj(a))continue;for(var k in a)if(Object.prototype.hasOwnProperty.call(a,k))out[k]=a[k];}return out;}
function nowReal(){return Date.now();}
function perfMs(win){try{if(win&&win.performance&&typeof win.performance.now==='function')return win.performance.now();}catch(e){}return Date.now();}

function resolveStorage(win){
  try{if(win&&win.localStorage)return win.localStorage;}catch(e){}
  try{if(root&&root.localStorage)return root.localStorage;}catch(e){}
  return null;
}
function readStoredAudio(win){
  var out={master:1,music:1,sfx:1,dialogue:1};
  try{
    var st=resolveStorage(win);if(!st)return out;
    var raw=st.getItem(SETTINGS_KEY);if(!raw)return out;
    var d=JSON.parse(raw);
    if(d&&d.schema==='DUMB-AGENT-SETTINGS'&&d.audio){
      ['master','music','sfx','dialogue'].forEach(function(k){if(typeof d.audio[k]==='number')out[k]=clamp01(d.audio[k]);});
    }
  }catch(e){}
  return out;
}

function createManager(win,opts){
  win=win||root;opts=opts||{};
  if(!win||!win.document&&!opts.headless)throw Error('FreebuffAudioManager needs a window');
  var doc=win.document||null;
  var mgr={version:VERSION,win:win,disposed:false,started:false};
  var ctx=opts.context||null;
  var adoptedContext=!!opts.context;
  var buses=null;
  var settings={master:1,music:1,sfx:1,dialogue:1};
  var subVolumes={};SUBCATEGORIES.forEach(function(s){subVolumes[s]=1;});
  var ducks={};
  var config={
    metersPerUnit:num(opts.metersPerUnit,1),
    defaultCategory:opts.defaultCategory||'sfx',
    occlusion:merge(DEFAULT_OCCLUSION,opts.occlusion||{}),
    limits:merge(DEFAULT_LIMITS,opts.limits||{}),
    updateIntervalMs:num(opts.updateIntervalMs,70),
    recoveryUi:opts.recoveryUi!==false,
    smoothTau:num(opts.smoothTau,0.10),
    maxCachedAssets:num(opts.maxCachedAssets,32),
    diagEnabled:false
  };
  var occlusionFns={isSolidTile:null,doorQuery:null,doorRevision:null};
  if(isObj(opts.occlusionFns)){occlusionFns=merge(occlusionFns,opts.occlusionFns);}
  var listener={x:0,y:0,angle:0,set:false};
  var emitters=[],emitterMap=new Map(),emitterSeq=0;
  var voices=[],voiceSeq=0,activeOneShots=0,peakOneShots=0,activeLoops=0,peakLoops=0,activeDialogue=0,peakDialogue=0,activeMusic=0;
  var duckState={active:0};
  var duckSeq=0;
  var musicVoice=null;
  var assetCache=new Map(),assetLoading=new Map();
  var banks=new Map(),bankSeq=0;
  var hints=[],creationHint=null;
  var legacyTargets=new WeakMap?new WeakMap():new Map();
  var legacyTargetNodes=[];
  var errors=[],errorSeq=0;
  var timing={lastMs:0,avgMs:0,maxMs:0,samples:0,ticks:0,occQueries:0};
  var srcStats={contextsCreated:0,started:0,ended:0,active:0,peak:0,loopsActive:0,loopsPeak:0,oscActive:0};
  var nodeStats={gain:0,filter:0,panner:0,oscillator:0,bufferSource:0,convolver:0,compressor:0};
  var managedStats={filtersActive:0,pannersActive:0};
  var activeSources=new Set();
  var activeOscillators=new Set();
  var tickTimer=null,lastTickReal=0,lastTickNow=0;
  var lifecycle={installed:false,unlocked:false,hidden:false,paused:false,pausedReason:null,needsGesture:false,wasRunningBeforeHidden:false,contextState:'none',lastGestureAt:0,visibilityHandler:null,pagehideHandler:null,pageshowHandler:null,gestureHandlers:[],resume:'unsupported',interrupted:false};
  var recoveryBtn=null,recoveryTimer=null;
  var nativeConnect=null;
  try{if(win.AudioNode&&win.AudioNode.prototype&&typeof win.AudioNode.prototype.connect==='function')nativeConnect=win.AudioNode.prototype.connect;}catch(e){}
  var underlyingConnect=null,prevAC=null,acWrapped=null,wacWrapped=null;
  var mixerHooked=false,mixerOrig=null,mixerApplyOrig=null,mixerSuspendOrig=null,mixerResumeOrig=null;
  var pollTimer=null,connectReinstalls=0,ctorReinstalls=0;
  var internalBuild=false;
  var maxVoiceErrors=24;
  var diagEnabled=config.diagEnabled;
  var nativePerf=null;try{nativePerf=win.performance&&win.performance.now?win.performance.now.bind(win.performance):null;}catch(e){}

  // ---- errors ---------------------------------------------------------------
  function recordError(where,e){
    errorSeq++;
    var msg=String(e&&e.message||e||'error');
    errors.push({n:errorSeq,at:nowReal(),where:String(where||'audio'),message:msg});
    if(errors.length>maxVoiceErrors)errors.shift();
  }
  mgr.recordError=recordError;

  // ---- context, constructors, connect interception ---------------------------
  function attachContext(c){
    if(!c)return null;
    if(ctx&&ctx!==c)return ctx;
    if(ctx===c)return ctx;
    ctx=c;
    try{c.__fbAudioManaged=true;}catch(e){}
    buildBuses();
    try{ctx.addEventListener('statechange',onContextState);}catch(e){}
    installSourceTracking();
    return ctx;
  }
  function ensureContext(){
    if(ctx)return ctx;
    if(mgr.disposed)return null;
    try{
      var AC=win.AudioContext||win.webkitAudioContext;
      if(typeof AC!=='function'){recordError('ensureContext','Web Audio API unavailable');return null;}
      // Use the constructor currently installed on the window. If it is our
      // wrapper it creates the shared context through the real constructor.
      var c=new AC();
      // The constructor wrapper counts real constructions; only count here when
      // the current constructor is not our wrapper (fallback path).
      if(!ctx){srcStats.contextsCreated++;attachContext(c);}
      return ctx;
    }catch(e){recordError('ensureContext',e);return null;}
  }
  function getContext(){return ctx||ensureContext();}

  function makeACWrapper(PrevAC){
    if(typeof PrevAC!=='function')return null;
    function WrappedAC(){
      if(mgr.disposed){return Reflect.construct(PrevAC,arguments,PrevAC);}
      if(ctx&&!mgr._creatingCtx)return ctx;
      var outer=!mgr._creatingCtx;
      if(outer)mgr._creatingCtx=true;
      var c;
      try{c=Reflect.construct(PrevAC,arguments,PrevAC);}
      finally{if(outer)mgr._creatingCtx=false;}
      if(outer){if(!ctx){srcStats.contextsCreated++;attachContext(c);}}
      return c;
    }
    WrappedAC.prototype=PrevAC.prototype;
    try{Object.setPrototypeOf(WrappedAC,PrevAC);}catch(e){}
    try{WrappedAC.__fbAudioManagerWrapperV1=true;}catch(e){}
    return WrappedAC;
  }
  function installConstructors(){
    try{
      var keys=['AudioContext','webkitAudioContext'],changed=false;
      for(var i=0;i<keys.length;i++){
        var k=keys[i],cur=win[k];
        if(typeof cur!=='function')continue;
        if(cur.__fbAudioManagerWrapperV1&&cur.__fbAudioOwner===mgr)continue;
        var w=makeACWrapper(cur);
        if(!w)continue;
        try{w.__fbAudioOwner=mgr;}catch(e){}
        try{win[k]=w;changed=true;if(k==='AudioContext'){acWrapped=w;prevAC=cur;}else wacWrapped=w;}catch(e){recordError('installConstructors',e);}
      }
      if(changed)ctorReinstalls++;
    }catch(e){recordError('installConstructors',e);}
  }
  mgr._attachContext=attachContext;

  function categoryForConnect(){
    var h=null;
    if(hints.length)h=hints[hints.length-1];
    else if(creationHint&&nowReal()<creationHint.until)h=creationHint.category;
    return h||null;
  }
  function busForCategory(cat,legacyDefault){
    if(!buses)return null;
    if(cat==='music')return buses.music;
    if(cat==='dialogue')return buses.dialogue;
    if(cat==='ambience')return legacyDefault?buses.ambienceInput:buses.subs.ambience;
    if(cat==='legacyAmbience')return buses.ambienceInput;
    if(cat&&buses.subs[cat])return buses.subs[cat];
    if(legacyDefault)return buses.legacyInput;
    return buses.sfx;
  }
  function routeVoiceNode(node,cat,legacyDefault){
    if(!buses)return null;
    return busForCategory(cat,legacyDefault);
  }
  function installConnect(){
    try{
      var proto=win.AudioNode&&win.AudioNode.prototype;
      if(!proto||typeof proto.connect!=='function')return false;
      var cur=proto.connect;
      if(cur.__fbAudioManagerWrapperV1&&cur.__fbAudioOwner===mgr)return true;
      underlyingConnect=cur;
      var wrapper=function connect(dest){
        try{
          if(!mgr.disposed&&ctx&&buses){
            if(dest===ctx.destination){
              var target=routeVoiceNode(this,categoryForConnect(),false);
              if(target){rawConnectTo(this,target,arguments);return dest;}
            }else{
              var marker=findLegacyTarget(dest);
              if(marker){
                var h=categoryForConnect();
                var target2=routeVoiceNode(this,h,true);
                if(target2){rawConnectTo(this,target2,arguments);return dest;}
              }
            }
          }
        }catch(e){recordError('connect',e);}
        return rawConnectApply(this,arguments);
      };
      wrapper.__fbAudioManagerWrapperV1=true;
      wrapper.__fbAudioOwner=mgr;
      proto.connect=wrapper;
      connectReinstalls++;
      return true;
    }catch(e){recordError('installConnect',e);return false;}
  }
  // Underlying connect (mixer wrapper or native). Kept in a closure variable
  // that is refreshed every time our wrapper is installed.
  // Internal manager wiring and routed legacy connections always use the
  // native connect captured before ANY wrapper existed, so nested wrappers
  // (FB-009 mixer, earlier installs) can never recurse into each other.
  function rawConnectApply(node,args){try{return nativeConnect?nativeConnect.apply(node,args):undefined;}catch(e){recordError('rawConnect',e);return undefined;}}
  function rawConnectTo(node,target,args){
    try{
      var out=[target];
      for(var i=1;i<args.length;i++)out.push(args[i]);
      return nativeConnect?nativeConnect.apply(node,out):undefined;
    }catch(e){recordError('rawConnect',e);return undefined;}
  }
  function rawConnect(node,target){try{return nativeConnect?nativeConnect.call(node,target):undefined;}catch(e){recordError('rawConnect',e);return undefined;}}
  function findLegacyTarget(dest){try{return legacyTargets.get(dest)||null;}catch(e){return null;}}
  // Expose internals for the connect wrapper installed once per window.
  mgr._ctx=function(){return ctx;};
  mgr._buses=function(){return buses;};
  mgr._activeHint=categoryForConnect;
  mgr._busForCategory=busForCategory;
  mgr._legacyTarget=findLegacyTarget;
  mgr._rawConnect=rawConnectApply;

  // ---- buses ----------------------------------------------------------------
  function buildBuses(){
    if(buses||!ctx)return buses;
    try{
      var c=ctx;
      var master=c.createGain();master.gain.value=settings.master;
      var music=c.createGain();music.gain.value=settings.music;
      var dialogue=c.createGain();dialogue.gain.value=settings.dialogue;
      var sfx=c.createGain();sfx.gain.value=settings.sfx;
      var subs={};
      SUBCATEGORIES.forEach(function(name){
        var g=c.createGain();g.gain.value=(subVolumes[name]||1);
        try{rawConnect(g,sfx);}catch(e){}
        subs[name]=g;
      });
      try{rawConnect(music,master);rawConnect(dialogue,master);rawConnect(sfx,master);}catch(e){}
      // Approved B1 legacy chain: 0.80 ambient trim -> limiter (-12 dB, 3:1) -> sfx.
      var legacyInput=c.createGain();legacyInput.gain.value=0.80;
      var ambienceInput=c.createGain();ambienceInput.gain.value=0.80;
      var limiter=c.createDynamicsCompressor();
      try{limiter.threshold.value=-12;limiter.ratio.value=3;}catch(e){}
      try{rawConnect(legacyInput,limiter);rawConnect(ambienceInput,limiter);rawConnect(limiter,sfx);}catch(e){}
      // Marker node for legacy code that connects to "ambientBus": connections to
      // this node are redirected by the connect wrapper (never reaches it).
      var legacyTarget=c.createGain();legacyTarget.gain.value=1;
      try{legacyTargets.set(legacyTarget,{kind:'legacyAmbient'});legacyTargetNodes.push(legacyTarget);}catch(e){}
      buses={master:master,music:music,dialogue:dialogue,sfx:sfx,subs:subs,legacyInput:legacyInput,ambienceInput:ambienceInput,limiter:limiter,legacyTarget:legacyTarget};
      try{rawConnect(master,c.destination);}catch(e){recordError('master-connect',e);}
      applyBusGains(0.02);
      return buses;
    }catch(e){recordError('buildBuses',e);return null;}
  }
  function effectiveGain(key){
    var g=settings[key];
    if(key==='sfx')g*=duckFactor('sfx');
    if(key==='music')g*=duckFactor('music');
    if(key==='dialogue')g*=duckFactor('dialogue');
    return clamp01(g);
  }
  function duckFactor(key){
    var f=1;
    for(var id in ducks){if(!Object.prototype.hasOwnProperty.call(ducks,id))continue;var d=ducks[id];var v=d[key];if(typeof v==='number'&&isFinite(v))f=Math.min(f,clamp(v,0,1));}
    return f;
  }
  function applyBusGains(tau){
    if(!buses||!ctx)return;
    try{
      var t=ctx.currentTime;
      if(tau&&tau>0){
        buses.master.gain.setTargetAtTime(clamp01(settings.master),t,tau);
        buses.music.gain.setTargetAtTime(effectiveGain('music'),t,tau);
        buses.dialogue.gain.setTargetAtTime(effectiveGain('dialogue'),t,tau);
        buses.sfx.gain.setTargetAtTime(effectiveGain('sfx'),t,tau);
        SUBCATEGORIES.forEach(function(name){
          var base=(name==='ambience')?clamp01(subVolumes[name]*duckFactor('ambience')):clamp01(subVolumes[name]||1);
          buses.subs[name].gain.setTargetAtTime(base,t,tau);
        });
      }else{
        buses.master.gain.value=clamp01(settings.master);
        buses.music.gain.value=effectiveGain('music');
        buses.dialogue.gain.value=effectiveGain('dialogue');
        buses.sfx.gain.value=effectiveGain('sfx');
        SUBCATEGORIES.forEach(function(name){
          buses.subs[name].gain.value=(name==='ambience')?clamp01(subVolumes[name]*duckFactor('ambience')):clamp01(subVolumes[name]||1);
        });
      }
    }catch(e){recordError('applyBusGains',e);}
  }
  function normalizeAudioInput(settingsOrAudio){
    var out={master:1,music:1,sfx:1,dialogue:1};
    if(!settingsOrAudio){return readStoredAudio(win);}
    var a=isObj(settingsOrAudio.audio)?settingsOrAudio.audio:settingsOrAudio;
    if(!isObj(a))return readStoredAudio(win);
    ['master','music','sfx','dialogue'].forEach(function(k){out[k]=clamp01(a[k]===undefined?1:a[k]);});
    return out;
  }
  function applySettings(settingsOrAudio,opt){
    opt=opt||{};
    if(settingsOrAudio&&isObj(settingsOrAudio.audio)&&settingsOrAudio.schema&&settingsOrAudio.schema!=='DUMB-AGENT-SETTINGS'){/* still accept audio block */}
    var next=normalizeAudioInput(settingsOrAudio);
    settings=next;
    var tau=(opt.tau!==undefined)?Number(opt.tau):0.06;
    if(ctx){
      if(ctx.state==='running')applyBusGains(tau);
      else applyBusGains(0);
    }
    return getVolumes();
  }
  function getVolumes(){
    return {master:settings.master,music:settings.music,dialogue:settings.dialogue,sfx:settings.sfx,
      effective:{master:clamp01(settings.master),music:effectiveGain('music'),dialogue:effectiveGain('dialogue'),sfx:effectiveGain('sfx')},
      subcategories:merge(subVolumes,{ambience:clamp01(subVolumes.ambience*duckFactor('ambience'))}),
      duck:activeDuckSummary()};
  }
  function activeDuckSummary(){var ids=Object.keys(ducks);return {active:ids.length,ids:ids,factors:{music:duckFactor('music'),sfx:duckFactor('sfx'),ambience:duckFactor('ambience'),dialogue:duckFactor('dialogue')}};}
  function setCategoryVolume(name,value){
    if(CATEGORIES.indexOf(name)<0)return false;
    settings[name]=clamp01(value);
    if(ctx)applyBusGains(ctx.state==='running'?0.04:0);
    return true;
  }
  function setSubcategoryVolume(name,value){
    if(SUBCATEGORIES.indexOf(name)<0)return false;
    subVolumes[name]=clamp01(value);
    if(ctx)applyBusGains(ctx.state==='running'?0.04:0);
    return true;
  }
  function refreshSettings(){return applySettings(null,{tau:0.06});}

  // ---- source tracking (diagnostics) ----------------------------------------
  function trackSource(node,kind){
    try{
      if(activeSources.has(node))return;
      activeSources.add(node);
      srcStats.started++;srcStats.active=activeSources.size;srcStats.peak=Math.max(srcStats.peak,srcStats.active);
      if(kind==='buffer'&&node.loop===true){srcStats.loopsActive++;srcStats.loopsPeak=Math.max(srcStats.loopsPeak,srcStats.loopsActive);node.__fbCountedLoop=true;}
      if(kind==='osc'){activeOscillators.add(node);srcStats.oscActive=activeOscillators.size;}
      node.addEventListener('ended',function onEnd(){
        try{node.removeEventListener('ended',onEnd);}catch(e){}
        if(!activeSources.has(node))return;
        activeSources.delete(node);srcStats.ended++;srcStats.active=activeSources.size;
        if(node.__fbCountedLoop){node.__fbCountedLoop=false;srcStats.loopsActive=Math.max(0,srcStats.loopsActive-1);}
        if(activeOscillators.has(node)){activeOscillators.delete(node);srcStats.oscActive=activeOscillators.size;}
      });
    }catch(e){}
  }
  function installSourceTracking(){
    if(!ctx||ctx.__fbSourceTracking)return;
    try{
      ctx.__fbSourceTracking=true;
      var c=ctx;
      ['createGain','createBiquadFilter','createStereoPanner','createPanner','createConvolver','createDynamicsCompressor','createOscillator','createBufferSource'].forEach(function(fn){
        if(typeof c[fn]!=='function'||c[fn].__fbCounted)return;
        var orig=c[fn];
        var counted=function(){
          var n=orig.apply(c,arguments);
          try{
            if(fn==='createGain')nodeStats.gain++;
            else if(fn==='createBiquadFilter'){nodeStats.filter++;if(n&&(fn==='createBiquadFilter'))n.__fbFilter=true;}
            else if(fn==='createStereoPanner'||fn==='createPanner')nodeStats.panner++;
            else if(fn==='createConvolver')nodeStats.convolver++;
            else if(fn==='createDynamicsCompressor')nodeStats.compressor++;
            else if(fn==='createOscillator')nodeStats.oscillator++;
            else if(fn==='createBufferSource')nodeStats.bufferSource++;
          }catch(e){}
          return n;
        };
        counted.__fbCounted=true;
        try{Object.defineProperty(counted,'__fbOrig',{value:orig});}catch(e){}
        c[fn]=counted;
      });
      var bufProto=win.AudioBufferSourceNode&&win.AudioBufferSourceNode.prototype;
      var oscProto=win.OscillatorNode&&win.OscillatorNode.prototype;
      function wrapStart(proto,kind){
        if(!proto||typeof proto.start!=='function'||proto.start.__fbTracked)return;
        var orig=proto.start;
        proto.start=function(){
          try{trackSource(this,kind);}catch(e){}
          return orig.apply(this,arguments);
        };
        proto.start.__fbTracked=true;
        try{proto.start.__fbOrig=orig;}catch(e){}
      }
      wrapStart(bufProto,'buffer');
      wrapStart(oscProto,'osc');
    }catch(e){recordError('installSourceTracking',e);}
  }

  // ---- FB-009 mixer compatibility -------------------------------------------
  function neutralizeMixer(){
    try{
      var mix=win.FreebuffAgentAudio&&win.FreebuffAgentAudio.defaultMixer;
      if(!mix)return false;
      if(mix===mixerHooked)return true;
      if(typeof mix.apply==='function'){
        var origApply=mix.apply;
        mix.apply=function(s){
          try{mgr.applySettings(s);}catch(e){}
          try{return origApply.call(mix,{audio:UNITY_AUDIO});}catch(e){return mix;}
        };
      }
      if(typeof mix.suspendAll==='function'){
        var origSus=mix.suspendAll;
        mix.suspendAll=function(){
          var n=origSus.apply(mix,arguments);
          try{mgr.pause('interface');}catch(e){}
          return n;
        };
      }
      if(typeof mix.resumeAll==='function'){
        var origRes=mix.resumeAll;
        mix.resumeAll=function(){
          var n=origRes.apply(mix,arguments);
          try{mgr.resume();}catch(e){}
          return n;
        };
      }
      if(typeof mix.setCreationHint==='function'){
        var origHint=mix.setCreationHint;
        mix.setCreationHint=function(cat,holdMs){
          var r=origHint.apply(mix,arguments);
          try{if(cat==='music'||cat==='dialogue'||cat==='sfx'||cat==='ambience')mgr.setCreationHint(cat,holdMs||60);}catch(e){}
          return r;
        };
      }
      mixerHooked=mix;
      // Neutralize the FB-009 mixer's own gains with the ORIGINAL apply (calling
      // the wrapped apply here would push unity into the manager), then reload
      // the persisted audio settings so they are never overwritten by unity.
      try{if(typeof origApply==='function')origApply.call(mix,{audio:UNITY_AUDIO});else if(typeof mix.apply==='function')mix.apply({audio:UNITY_AUDIO});}catch(e){}
      try{mgr.applySettings(null,{tau:0.02});}catch(e){}
      return true;
    }catch(e){recordError('neutralizeMixer',e);return false;}
  }
  function hookPoll(){
    if(mgr.disposed)return;
    if(!mixerHooked)neutralizeMixer();
    try{
      var proto=win.AudioNode&&win.AudioNode.prototype;
      if(proto&&typeof proto.connect==='function'&&!(proto.connect.__fbAudioManagerWrapperV1&&proto.connect.__fbAudioOwner===mgr))installConnect();
      var AC=win.AudioContext;
      if(typeof AC==='function'&&(!AC.__fbAudioManagerWrapperV1||AC.__fbAudioOwner!==mgr))installConstructors();
    }catch(e){}
  }

  // ---- lifecycle ------------------------------------------------------------
  function onContextState(){
    try{
      lifecycle.contextState=ctx.state;
      if(ctx.state==='running'){
        lifecycle.unlocked=true;lifecycle.interrupted=false;
        if(lifecycle.needsGesture){lifecycle.needsGesture=false;}
        hideRecovery();
      }else if(ctx.state==='suspended'||ctx.state==='interrupted'){
        if(ctx.state==='interrupted')lifecycle.interrupted=true;
        if(lifecycle.unlocked&&!lifecycle.paused&&!lifecycle.hidden&&mgr.started){
          lifecycle.needsGesture=true;
          showRecovery();
        }
      }
    }catch(e){recordError('statechange',e);}
  }
  function unlock(){
    try{
      var c=getContext();
      if(!c)return Promise.resolve(false);
      lifecycle.unlocked=true;
      if(lifecycle.paused||lifecycle.hidden)return Promise.resolve(c.state==='running');
      if(c.state==='running'){lifecycle.needsGesture=false;hideRecovery();return Promise.resolve(true);}
      var p;
      try{p=c.resume();}catch(e){recordError('unlock-resume',e);return Promise.resolve(false);}
      return Promise.resolve(p).then(function(){
        var ok=ctx.state==='running';
        if(ok){lifecycle.unlocked=true;lifecycle.needsGesture=false;hideRecovery();}
        return ok;
      }).catch(function(e){recordError('unlock',e);return false;});
    }catch(e){recordError('unlock',e);return Promise.resolve(false);}
  }
  function onGesture(ev){
    try{
      if(ev&&ev.isTrusted===false)return;
      lifecycle.lastGestureAt=nowReal();
      if(!ctx)return;
      if(lifecycle.paused||lifecycle.hidden)return;
      if(ctx.state!=='running')unlock();
    }catch(e){}
  }
  function onVisibility(){
    try{
      var hidden=!!doc.hidden;
      if(hidden){
        if(lifecycle.hidden)return;
        lifecycle.hidden=true;
        lifecycle.wasRunningBeforeHidden=!!(ctx&&ctx.state==='running');
        if(ctx&&ctx.state==='running'){try{var p=ctx.suspend();if(p&&p.catch)p.catch(function(){});}catch(e){}}
      }else{
        if(!lifecycle.hidden)return;
        lifecycle.hidden=false;
        if(ctx&&lifecycle.wasRunningBeforeHidden&&!lifecycle.paused){
          try{
            var pr=ctx.resume();
            if(pr&&pr.then)pr.then(function(){if(ctx.state!=='running'){lifecycle.needsGesture=true;showRecovery();}}).catch(function(){lifecycle.needsGesture=true;showRecovery();});
            else if(ctx.state!=='running'){lifecycle.needsGesture=true;showRecovery();}
          }catch(e){lifecycle.needsGesture=true;showRecovery();}
        }
        lastTickReal=0;
      }
    }catch(e){recordError('visibility',e);}
  }
  function onPageHide(ev){
    try{
      if(ev&&ev.persisted){if(ctx&&ctx.state==='running'){try{ctx.suspend();}catch(e){}}return;}
      dispose({closeContext:true,keepInstance:false});
    }catch(e){}
  }
  function onPageShow(ev){
    try{
      if(ev&&ev.persisted){lifecycle.hidden=false;if(ctx&&ctx.state!=='running'&&!lifecycle.paused)unlock();}
    }catch(e){}
  }
  function installLifecycle(){
    if(lifecycle.installed)return;
    lifecycle.installed=true;
    if(doc){
      lifecycle.visibilityHandler=onVisibility;
      try{doc.addEventListener('visibilitychange',onVisibility);}catch(e){}
      lifecycle.pagehideHandler=onPageHide;
      try{win.addEventListener('pagehide',onPageHide);}catch(e){}
      lifecycle.pageshowHandler=onPageShow;
      try{win.addEventListener('pageshow',onPageShow);}catch(e){}
      var types=['pointerdown','touchstart','touchend','click','keydown'];
      types.forEach(function(t){
        try{
          var h=function(ev){onGesture(ev);};
          win.addEventListener(t,h,{capture:true,passive:true});
          lifecycle.gestureHandlers.push({type:t,fn:h,opts:{capture:true,passive:true}});
        }catch(e){}
      });
    }
    lifecycle.hidden=!!(doc&&doc.hidden);
  }
  function uninstallLifecycle(){
    if(!lifecycle.installed)return;
    lifecycle.installed=false;
    try{if(lifecycle.visibilityHandler&&doc)doc.removeEventListener('visibilitychange',lifecycle.visibilityHandler);}catch(e){}
    try{if(lifecycle.pagehideHandler)win.removeEventListener('pagehide',lifecycle.pagehideHandler);}catch(e){}
    try{if(lifecycle.pageshowHandler)win.removeEventListener('pageshow',lifecycle.pageshowHandler);}catch(e){}
    lifecycle.gestureHandlers.forEach(function(h){try{win.removeEventListener(h.type,h.fn,h.opts);}catch(e){}});
    lifecycle.gestureHandlers=[];
  }
  function showRecovery(){
    if(!config.recoveryUi||!doc||!lifecycle.unlocked)return;
    try{
      if(lifecycle.paused)return;
      if(!recoveryBtn){
        recoveryBtn=doc.createElement('button');
        recoveryBtn.id='fb015-audio-recovery';
        recoveryBtn.type='button';
        recoveryBtn.textContent='TAP FOR SOUND';
        recoveryBtn.setAttribute('aria-label','Restore game audio');
        recoveryBtn.style.cssText='position:fixed;top:calc(env(safe-area-inset-top,0px) + 6px);left:50%;transform:translateX(-50%);z-index:2600;padding:5px 12px;font:bold 10px monospace;letter-spacing:.08em;background:#16241b;color:#d7e8d2;border:1px solid #647a65;border-radius:2px;opacity:.92;touch-action:manipulation;display:none;';
        recoveryBtn.addEventListener('click',function(e){if(e&&e.stopPropagation)e.stopPropagation();unlock();},{passive:true});
        (doc.body||doc.documentElement).appendChild(recoveryBtn);
      }
      recoveryBtn.style.display='block';
    }catch(e){}
  }
  function hideRecovery(){
    try{
      if(recoveryTimer){win.clearTimeout(recoveryTimer);recoveryTimer=null;}
      if(recoveryBtn)recoveryBtn.style.display='none';
    }catch(e){}
  }

  // ---- assets ---------------------------------------------------------------
  function decodeAudio(c,arrayBuffer){
    return new Promise(function(resolve,reject){
      var done=false;
      function ok(b){if(done)return;done=true;resolve(b);}
      function no(e){if(done)return;done=true;reject(e);}
      try{
        var p=c.decodeAudioData(arrayBuffer,ok,no);
        if(p&&typeof p.then==='function')p.then(ok,no);
      }catch(e){no(e);}
    });
  }
  function cacheStatus(){
    var used=0;assetCache.forEach(function(v){used++;});
    return {entries:used,max:config.maxCachedAssets,loading:assetLoading.size,keys:Array.from(assetCache.keys())};
  }
  function evictCache(){
    try{
      while(assetCache.size>config.maxCachedAssets){
        var victim=null,victimAt=Infinity;
        assetCache.forEach(function(v,k){
          if(v.refs>0||v.pinned||v.sceneCurrent)return;
          if(v.lastUsed<victimAt){victimAt=v.lastUsed;victim=k;}
        });
        if(!victim)break;
        assetCache.delete(victim);
      }
    }catch(e){}
  }
  function loadAsset(def){
    def=def||{};var key=def.key||def.url;if(!key)return Promise.resolve(null);
    if(assetCache.has(key)){
      var e=assetCache.get(key);e.lastUsed=nowReal();e.refs++;if(def.owner&&!e.owner)e.owner=def.owner;
      return Promise.resolve(e.buffer);
    }
    if(assetLoading.has(key))return assetLoading.get(key);
    var c=ensureContext();
    if(!c)return Promise.resolve(null);
    var owner=def.owner||null;
    var job;
    if(def.buffer){job=Promise.resolve(def.buffer);}
    else if(typeof def.decode==='function'){
      job=Promise.resolve().then(function(){return def.decode(c,key);});
    }else if(typeof def.url==='string'&&typeof win.fetch==='function'){
      job=win.fetch(def.url).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.arrayBuffer();}).then(function(ab){return decodeAudio(c,ab);});
    }else{return Promise.resolve(null);}
    job=job.then(function(buffer){
      assetLoading.delete(key);
      if(!buffer||!isFinite(buffer.duration)||buffer.duration<=0){recordError('loadAsset','invalid buffer for '+key);return null;}
      if(assetCache.has(key)){var old=assetCache.get(key);return old.buffer;}
      var entry={key:key,buffer:buffer,duration:buffer.duration,owner:owner,refs:(def.keep?1:0),pinned:!!def.pinned,lastUsed:nowReal(),createdAt:nowReal()};
      assetCache.set(key,entry);
      evictCache();
      return buffer;
    }).catch(function(e){assetLoading.delete(key);recordError('loadAsset:'+key,e);return null;});
    assetLoading.set(key,job);
    return job;
  }
  function createProceduralAsset(key,fn,opt){
    opt=opt||{};
    if(assetCache.has(key)){var e=assetCache.get(key);e.lastUsed=nowReal();return e.buffer;}
    var c=ensureContext();if(!c)return null;
    try{
      var b=fn(c,mgr);
      if(!b||!isFinite(b.duration)||b.duration<=0)throw Error('invalid procedural buffer');
      assetCache.set(key,{key:key,buffer:b,duration:b.duration,owner:opt.owner||null,refs:opt.keep?1:0,pinned:!!opt.pinned,lastUsed:nowReal(),createdAt:nowReal()});
      evictCache();
      return b;
    }catch(err){recordError('createProceduralAsset:'+key,err);return null;}
  }
  function getAsset(key){var e=assetCache.get(key);if(!e)return null;e.lastUsed=nowReal();return e.buffer;}
  function hasAsset(key){return assetCache.has(key);}
  function releaseAsset(key){
    var e=assetCache.get(key);if(!e)return false;
    e.refs=Math.max(0,e.refs-1);
    if(e.refs===0&&!e.pinned&&e.evictNow){assetCache.delete(key);return true;}
    return false;
  }

  // ---- spatial / occlusion --------------------------------------------------
  function emitterPos(e){return e.def.position||{x:0,y:0};}
  function attenuation(def,dist){
    var range=num(def.range,12),ref=Math.max(0.01,num(def.refDistance,0.5));
    if(!(dist<range))return 0;
    var mode=def.rolloff||'quadratic';
    var att;
    if(mode==='linear'){att=clamp(1-dist/range,0,1);}
    else if(mode==='inverse'){
      var k=num(def.rolloffFactor,1);
      var inv=dist<=ref?1:(ref/(ref+k*(dist-ref)));
      var edge=clamp((range-dist)/(range*0.25),0,1);
      att=inv*edge;
    }else{
      var f=clamp(1-dist/range,0,1);att=f*f;
    }
    if(dist<ref)att=1;
    return clamp(att,0,1);
  }
  function wallRunsBetween(from,to){
    if(!occlusionFns.isSolidTile||!config.metersPerUnit)return 0;
    try{
      var mpu=config.metersPerUnit;
      var ax=from.x/mpu,ay=from.y/mpu,bx=to.x/mpu,by=to.y/mpu;
      var x=Math.floor(ax),y=Math.floor(ay),ex=Math.floor(bx),ey=Math.floor(by);
      if(x===ex&&y===ey)return 0;
      var dx=bx-ax,dy=by-ay,sx=Math.sign(dx),sy=Math.sign(dy);
      var tDeltaX=dx===0?Infinity:Math.abs(1/dx),tDeltaY=dy===0?Infinity:Math.abs(1/dy);
      var tMaxX=dx===0?Infinity:(dx<0?ax-x:x+1-ax)*tDeltaX;
      var tMaxY=dy===0?Infinity:(dy<0?ay-y:y+1-ay)*tDeltaY;
      var inSolid=!!occlusionFns.isSolidTile(x,y),runs=0,steps=0;
      while((x!==ex||y!==ey)&&steps++<128){
        if(Math.abs(tMaxX-tMaxY)<1e-9){x+=sx;y+=sy;tMaxX+=tDeltaX;tMaxY+=tDeltaY;}
        else if(tMaxX<tMaxY){x+=sx;tMaxX+=tDeltaX;}else{y+=sy;tMaxY+=tDeltaY;}
        if(x===ex&&y===ey)break; // never count the endpoint cell
        var solid=!!occlusionFns.isSolidTile(x,y);
        if(solid&&!inSolid)runs++;
        inSolid=solid;
      }
      return runs;
    }catch(e){return 0;}
  }
  function doorSignature(){
    try{if(typeof occlusionFns.doorRevision==='function')return String(occlusionFns.doorRevision()==null?'0':occlusionFns.doorRevision());}catch(e){}
    return '0';
  }
  function computeOcclusion(fromM,toM,def){
    var prof=config.occlusion;
    if(def&&def.occlusionProfile)prof=merge(prof,def.occlusionProfile);
    var baseCutoff=num(def&&def.baseCutoff,prof.baseCutoff||6000);
    var walls=wallRunsBetween(fromM,toM);
    var doorRes={closed:0,open:0};
    if(typeof occlusionFns.doorQuery==='function'){
      try{var r=occlusionFns.doorQuery(fromM,toM,def);if(r){doorRes.closed=Math.max(0,num(r.closed,0));doorRes.open=Math.max(0,num(r.open,0));}}catch(e){recordError('doorQuery',e);}
    }
    var gain=1,cut=1;
    var wc=Math.min(walls,prof.maxWalls||4);
    if(wc>0){gain*=Math.pow(prof.wallGain,wc);cut*=Math.pow(prof.wallCutoffFactor,wc);}
    if(doorRes.closed>0.001){gain*=Math.pow(prof.doorGain,doorRes.closed);cut*=Math.pow(prof.doorCutoffFactor,doorRes.closed);}
    if(doorRes.open>0&&doorRes.closed<=0.001){gain*=prof.doorwayGain;cut*=prof.doorwayCutoffFactor;}
    else if(doorRes.open>0){/* partially open leaf: closed weight already interpolates */}
    var cls='clear';
    if(walls>0&&doorRes.closed>0.15)cls=walls>1?'wall+door':'wall+door';
    else if(walls>1)cls='multi-wall';
    else if(walls>0)cls='wall';
    else if(doorRes.closed>0.15)cls='door';
    else if(doorRes.open>0)cls='doorway';
    return {cls:cls,walls:walls,closedDoors:Math.round(doorRes.closed*100)/100,openDoors:doorRes.open,
      gain:clamp(gain,0,1),cutoff:Math.max(prof.minCutoff,baseCutoff*cut)};
  }
  function spatialFor(def,pos){
    var lx=listener.x,ly=listener.y;
    var dx=pos.x-lx,dy=pos.y-ly,d=Math.hypot(dx,dy);
    var range=num(def.range,12),ref=Math.max(0.01,num(def.refDistance,0.5));
    var base=attenuation(def,d);
    var occ=def.occlusion===false?{cls:'clear',walls:0,closedDoors:0,openDoors:0,gain:1,cutoff:num(def.baseCutoff,20000)}:computeOcclusion(listener,pos,def);
    var g=clamp(base*occ.gain*num(def.maxGain,1),clamp(num(def.minGain,0),0,1),num(def.maxGain,1));
    if(d>=range)g=0;
    var pan=0;
    if(d>0.01){pan=(-Math.sin(listener.angle)*dx+Math.cos(listener.angle)*dy)/d;pan=clamp(pan,-1,1);}
    return {dist:d,attenuation:base,gain:g,cutoff:occ.cutoff,pan:pan,occlusion:occ,baseCutoff:def.baseCutoff};
  }
  function listenerOk(){return listener.set;}

  // ---- voices ---------------------------------------------------------------
  function activeVoiceCounts(){
    var oneshot=0,loop=0,dialogue=0;
    for(var i=0;i<voices.length;i++){var v=voices[i];if(!v||v.done)continue;if(v.kind==='oneshot')oneshot++;else if(v.kind==='loop')loop++;else if(v.kind==='dialogue')dialogue++;}
    return {oneshot:oneshot,loop:loop,dialogue:dialogue};
  }
  function ownerVoiceCount(owner,kind){
    if(!owner)return 0;var n=0;
    for(var i=0;i<voices.length;i++){var v=voices[i];if(v&&!v.done&&v.owner===owner&&(!kind||v.kind===kind))n++;}
    return n;
  }
  function requestOneShotSlot(priority,owner){
    var lim=config.limits,cnt=activeVoiceCounts();
    var reserved=(priority>=4)?lim.reserveForCritical:0;
    var limit=Math.max(0,lim.maxOneShots-reserved);
    var ownerOk=!owner||!lim.maxPerOwner||ownerVoiceCount(owner,'oneshot')<lim.maxPerOwner;
    if(cnt.oneshot<limit&&ownerOk)return {ok:true};
    // Preemption: only voices of strictly lower importance (priority number bigger)
    // and priority >= 3 can be replaced. Dialogue, music and priority 2 feedback
    // are never evicted by this path.
    var victim=null;
    for(var i=0;i<voices.length;i++){
      var v=voices[i];if(!v||v.done||v.kind!=='oneshot')continue;
      if(v.priority>=3&&v.priority>priority){
        if(!victim||v.priority>victim.priority||(v.priority===victim.priority&&v.startedAt<victim.startedAt))victim=v;
      }
    }
    if(victim){try{victim._stopInternal(0.03,true);}catch(e){}return {ok:true,evicted:victim.id};}
    return {ok:false,reason:'voice-limit'};
  }
  function requestLoopSlot(priority,owner){
    var lim=config.limits,cnt=activeVoiceCounts();
    var ownerOk=!owner||!lim.maxPerOwner||ownerVoiceCount(owner,'loop')<lim.maxPerOwner;
    if(cnt.loop<lim.maxLoops&&ownerOk)return {ok:true};
    var victim=null;
    for(var i=0;i<voices.length;i++){
      var v=voices[i];if(!v||v.done||v.kind!=='loop'||v.priority<3)continue;
      if(v.priority>priority&&(!victim||v.priority>victim.priority))victim=v;
    }
    if(victim){try{victim._stopInternal(0.05,true);}catch(e){}return {ok:true,evicted:victim.id};}
    return {ok:false,reason:'voice-limit'};
  }
  function resolveBuffer(opts){
    if(opts.buffer)return opts.buffer;
    var key=opts.assetKey||opts.key;
    if(key){var b=getAsset(key);if(b)return b;}
    return null;
  }
  function makePanNode(){
    try{if(ctx&&typeof ctx.createStereoPanner==='function')return ctx.createStereoPanner();}catch(e){}
    return null;
  }
  function removeVoice(v){
    var i=voices.indexOf(v);if(i>=0)voices.splice(i,1);
    v.done=true;
  }
  function makeHandle(v){
    var h={
      ok:true,id:v.id,kind:v.kind,owner:v.owner,priority:v.priority,category:v.category,subcategory:v.subcategory,
      stop:function(fadeMs){try{v.stop(fadeMs);}catch(e){}return true;},
      cancel:function(fadeMs){try{v.cancel(fadeMs);}catch(e){}return true;},
      setGain:function(g){try{v.setGain(g);}catch(e){}return h;},
      setPosition:function(x,y){try{v.setPosition(x,y);}catch(e){}return h;},
      isActive:function(){return !v.done;},
      onEnded:function(fn){try{v.addEndedListener(fn);}catch(e){}return h;},
      onCanceled:function(fn){try{v.addCanceledListener(fn);}catch(e){}return h;},
      info:function(){return v.info();}
    };
    v.handle=h;return h;
  }
  function createVoice(opt){
    // opt: kind, sourceNode, gainNode, filterNode, panNode, busNode, category,
    // subcategory, owner, priority, baseGain, buffer, metadata, loop
    var v={id:++voiceSeq,kind:opt.kind,owner:opt.owner||null,priority:num(opt.priority,5),category:opt.category||'sfx',subcategory:opt.subcategory||'default',
      source:opt.source,gain:opt.gain,filter:opt.filter||null,panNode:opt.panNode||null,extra:opt.extra||null,
      baseGain:num(opt.baseGain,1),startedAt:nowReal(),ctxStartedAt:ctx?ctx.currentTime:0,endedAt:0,done:false,canceled:false,
      endedListeners:[],canceledListeners:[],metadata:opt.metadata||null,loop:!!opt.loop,
      bufferDuration:opt.bufferDuration||0,phaseOffset:num(opt.phaseOffset,0),startedOffset:num(opt.phaseOffset,0),
      spatial:opt.spatial||null,emitterId:opt.emitterId||null,followEmitter:opt.followEmitter||null,
      duckId:opt.duckId||null,onEndedCb:opt.onEnded||null,onCanceledCb:opt.onCanceled||null,
      _stopping:false,_nodes:[opt.source,opt.gain,opt.filter,opt.panNode].concat(opt.extra||[]).filter(Boolean)
    };
    function cleanup(){
      if(v.done)return;v.done=true;v.endedAt=nowReal();removeVoice(v);
      try{if(v.source)v.source.onended=null;}catch(e){}
      for(var i=0;i<v._nodes.length;i++){try{v._nodes[i].disconnect();}catch(e){}}
      if(v.filter)managedStats.filtersActive=Math.max(0,managedStats.filtersActive-1);
      if(v.panNode)managedStats.pannersActive=Math.max(0,managedStats.pannersActive-1);
      if(v.duckId)try{unduck(v.duckId);}catch(e){}
      if(v.kind==='music'&&musicVoice===v)musicVoice=null;
      if(v.kind==='emitter'&&v.emitterRef){/* emitter handles its own voice */}
      var evt={id:v.id,kind:v.kind,owner:v.owner,priority:v.priority,canceled:v.canceled,reason:v.canceled?'canceled':'ended',durationMs:v.endedAt-v.startedAt,metadata:v.metadata};
      if(v.canceled){
        v.canceledListeners.slice().forEach(function(fn){try{fn(evt);}catch(e){recordError('onCanceled',e);}});
        if(typeof v.onCanceledCb==='function')try{v.onCanceledCb(evt);}catch(e){recordError('onCanceled',e);}
      }else{
        v.endedListeners.slice().forEach(function(fn){try{fn(evt);}catch(e){recordError('onEnded',e);}});
        if(typeof v.onEndedCb==='function')try{v.onEndedCb(evt);}catch(e){recordError('onEnded',e);}
      }
    }
    v._cleanup=cleanup;
    v.addEndedListener=function(fn){if(typeof fn==='function')v.endedListeners.push(fn);};
    v.addCanceledListener=function(fn){if(typeof fn!=='function')return;if(v.done&&v.canceled){try{fn({id:v.id,kind:v.kind,owner:v.owner,canceled:true,reason:'canceled'});}catch(e){}}else v.canceledListeners.push(fn);};
    v.stop=function(fadeMs){v._stopInternal(fadeMs||0,false);};
    v.cancel=function(fadeMs){v.canceled=true;v._stopInternal(fadeMs===undefined?0.04:fadeMs,false);};
    v.setGain=function(g){v.baseGain=clamp(num(g,1),0,8);try{if(v.gain)v.gain.gain.setTargetAtTime(v.baseGain*(v.spatial?v.spatial.gain:1),ctx.currentTime,0.03);}catch(e){}};
    v.setPosition=function(x,y){if(v.spatial)v.spatial.pos={x:x,y:y};};
    v._stopInternal=function(fadeMs,preempted){
      if(v.done||v._stopping)return;v._stopping=true;if(preempted&&v.kind==='oneshot'){/* preempted voice is canceled */v.canceled=false;}
      try{
        var t=ctx?ctx.currentTime:0;
        if(fadeMs>0&&v.gain){try{v.gain.gain.cancelScheduledValues(t);v.gain.gain.setTargetAtTime(0.0001,t,Math.max(0.005,fadeMs/3));}catch(e){}}
        else if(v.gain){try{v.gain.gain.setValueAtTime(0.0001,t);}catch(e){}}
        if(v.source){try{v.source.stop(t+(fadeMs>0?fadeMs+0.03:0.01));}catch(e){try{cleanup();}catch(e2){}}}
        else cleanup();
      }catch(e){cleanup();}
    };
    v.info=function(){
      return {id:v.id,kind:v.kind,owner:v.owner,priority:v.priority,category:v.category,subcategory:v.subcategory,
        active:!v.done,canceled:v.canceled,ageMs:nowReal()-v.startedAt,spatial:v.spatial?{dist:v.spatial.dist,gain:v.spatial.gain,occlusion:v.spatial.occlusion.cls}:null};
    };
    // Wire up ended + error handling after caller starts the source.
    v._attachEnded=function(){
      if(!v.source)return;
      try{
        v.source.onended=function(){try{cleanup();}catch(e){recordError('voice-cleanup',e);}};
      }catch(e){}
    };
    return v;
  }
  function startSourceSafely(source,when,offset){
    try{
      if(offset!==undefined&&offset!==null)source.start(when,offset);
      else source.start(when);
      return true;
    }catch(e){recordError('source.start',e);try{source.start();return true;}catch(e2){return false;}}
  }

  // ---- one-shot / loop ------------------------------------------------------
  function playOneShot(opt){
    opt=opt||{};
    try{
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      if(lifecycle.paused)return {ok:false,reason:'paused'};
      if(lifecycle.hidden)return {ok:false,reason:'hidden'};
      var c=ensureContext();if(!c)return {ok:false,reason:'no-audio-context'};
      if(c.state!=='running')return {ok:false,reason:'suspended'};
      var buf=resolveBuffer(opt);if(!buf)return {ok:false,reason:'asset-not-loaded'};
      var priority=num(opt.priority,opt.positional?PRIORITY.VOCALIZATION:PRIORITY.ENVIRONMENT);
      var cat=opt.category||'sfx';
      var sub=opt.subcategory||(cat==='ambience'?'ambience':'default');
      if(SUBCATEGORIES.indexOf(sub)<0)sub='default';
      var slot=requestOneShotSlot(priority,opt.owner||null);
      if(!slot.ok)return slot;
      var spatial=null,pos=null;
      if(opt.positional&&opt.position){pos=opt.position;spatial=spatialFor(opt,pos);}
      else if(opt.positional&&opt.emitterId){var em=emitterMap.get(opt.emitterId);if(em){pos=em.def.position||{x:0,y:0};spatial=spatialFor(merge(em.def,opt),pos);}}
      var src=c.createBufferSource();src.buffer=buf;try{src.playbackRate.value=clamp(num(opt.rate,1),0.25,4);}catch(e){}
      var gain=c.createGain();var baseGain=num(opt.gain,1)*(spatial?spatial.gain:1)*(opt.positional&&!spatial?0:1);
      if(opt.fadeInMs>0){gain.gain.setValueAtTime(0.0001,c.currentTime);gain.gain.setTargetAtTime(baseGain,c.currentTime,Math.max(0.005,opt.fadeInMs/3000));}
      else gain.gain.value=baseGain;
      var filter=null;
      var cutoff=opt.cutoff||(spatial&&spatial.occlusion&&spatial.occlusion.cls!=='clear'?spatial.occlusion.cutoff:null);
      if(cutoff&&cutoff<19000){filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=cutoff;managedStats.filtersActive++;}
      var panNode=null,panVal=spatial?spatial.pan:clamp(num(opt.pan,0),-1,1);
      if(c.createStereoPanner){panNode=c.createStereoPanner();panNode.pan.value=panVal;managedStats.pannersActive++;}
      var bus=null;
      if(cat==='dialogue')bus=buses.dialogue;else if(cat==='music')bus=buses.music;else if(cat==='ambience')bus=opt.legacyRoute?buses.ambienceInput:buses.subs.ambience;else bus=buses.subs[sub]||buses.sfx;
      try{
        var chainStart=src;
        if(filter){rawConnect(chainStart,filter);chainStart=filter;}
        rawConnect(chainStart,gain);
        if(panNode){rawConnect(gain,panNode);rawConnect(panNode,bus);}else rawConnect(gain,bus);
      }catch(e){recordError('oneshot-connect',e);try{src.disconnect();gain.disconnect();if(filter)filter.disconnect();if(panNode)panNode.disconnect();}catch(_){}return {ok:false,reason:'connect-failed'};}
      var v=createVoice({kind:'oneshot',source:src,gain:gain,filter:filter,panNode:panNode,owner:opt.owner||null,priority:priority,category:cat,subcategory:sub,
        baseGain:num(opt.gain,1),bufferDuration:buf.duration,spatial:spatial?{pos:pos,dist:spatial.dist,gain:spatial.gain,occlusion:spatial.occlusion,pan:panVal,cutoff:cutoff}:null,
        metadata:opt.metadata||null,onEnded:opt.onEnded,onCanceled:opt.onCanceled});
      v._attachEnded();
      voices.push(v);
      activeOneShots=activeVoiceCounts().oneshot;peakOneShots=Math.max(peakOneShots,activeOneShots);
      startSourceSafely(src,c.currentTime,opt.offset);
      return makeHandle(v);
    }catch(e){recordError('playOneShot',e);return {ok:false,reason:'error',error:String(e&&e.message||e)};}
  }
  function createLoop(opt){
    opt=opt||{};
    try{
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      if(lifecycle.paused)return {ok:false,reason:'paused'};
      var c=ensureContext();if(!c)return {ok:false,reason:'no-audio-context'};
      if(c.state!=='running')return {ok:false,reason:'suspended'};
      var buf=resolveBuffer(opt);if(!buf)return {ok:false,reason:'asset-not-loaded'};
      var priority=num(opt.priority,PRIORITY.ENVIRONMENT);
      var cat=opt.category||'sfx';var sub=opt.subcategory||(cat==='ambience'?'ambience':'default');
      var slot=requestLoopSlot(priority,opt.owner||null);if(!slot.ok)return slot;
      var src=c.createBufferSource();src.buffer=buf;src.loop=opt.loop!==false;try{src.playbackRate.value=clamp(num(opt.rate,1),0.25,4);}catch(e){}
      var gain=c.createGain();var baseGain=num(opt.gain,1);
      gain.gain.value=opt.fadeInMs>0?0.0001:baseGain;
      var filter=null;if(opt.cutoff&&opt.cutoff<19000){filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=opt.cutoff;managedStats.filtersActive++;}
      var panNode=null;if(c.createStereoPanner){panNode=c.createStereoPanner();panNode.pan.value=clamp(num(opt.pan,0),-1,1);managedStats.pannersActive++;}
      var bus=busForCategory(opt.route||cat,false)||buses.sfx;
      if(cat==='music')bus=buses.music;if(cat==='dialogue')bus=buses.dialogue;
      var chainStart=src;if(filter){rawConnect(chainStart,filter);chainStart=filter;}rawConnect(chainStart,gain);if(panNode){rawConnect(gain,panNode);rawConnect(panNode,bus);}else rawConnect(gain,bus);
      var v=createVoice({kind:'loop',source:src,gain:gain,filter:filter,panNode:panNode,owner:opt.owner||null,priority:priority,category:cat,subcategory:sub,
        baseGain:baseGain,bufferDuration:buf.duration,loop:true,phaseOffset:num(opt.offset,0),metadata:opt.metadata||null,onEnded:opt.onEnded,onCanceled:opt.onCanceled});
      v._attachEnded();voices.push(v);
      if(opt.fadeInMs>0){try{gain.gain.setTargetAtTime(baseGain,c.currentTime,Math.max(0.005,opt.fadeInMs/3000));}catch(e){}}
      startSourceSafely(src,c.currentTime,opt.offset!==undefined?opt.offset:undefined);
      var cnt=activeVoiceCounts();activeLoops=cnt.loop;peakLoops=Math.max(peakLoops,activeLoops);
      return makeHandle(v);
    }catch(e){recordError('createLoop',e);return {ok:false,reason:'error',error:String(e&&e.message||e)};}
  }

  // ---- music ----------------------------------------------------------------
  function startMusic(opt){
    opt=opt||{};
    try{
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      var c=ensureContext();if(!c)return {ok:false,reason:'no-audio-context'};
      if(c.state!=='running')return {ok:false,reason:'suspended'};
      var buf=resolveBuffer(opt);if(!buf)return {ok:false,reason:'asset-not-loaded'};
      if(musicVoice&&!musicVoice.done)stopMusic({fadeMs:opt.crossfadeMs!==undefined?opt.crossfadeMs:num(opt.fadeOutMs,400)});
      var src=c.createBufferSource();src.buffer=buf;src.loop=opt.loop!==false;
      var gain=c.createGain();var target=clamp(num(opt.gain,1),0,4);
      var fadeIn=num(opt.fadeInMs,400);
      gain.gain.value=0.0001;
      var filter=null;if(opt.cutoff&&opt.cutoff<19000){filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=opt.cutoff;managedStats.filtersActive++;}
      var chainStart=src;if(filter){rawConnect(chainStart,filter);chainStart=filter;}rawConnect(chainStart,gain);rawConnect(gain,buses.music);
      var v=createVoice({kind:'music',source:src,gain:gain,filter:filter,owner:opt.owner||null,priority:PRIORITY.ESSENTIAL_DIALOGUE,category:'music',subcategory:'default',
        baseGain:target,bufferDuration:buf.duration,loop:true,phaseOffset:num(opt.offset,0),metadata:opt.metadata||null,onEnded:opt.onEnded,onCanceled:opt.onCanceled});
      v._attachEnded();voices.push(v);musicVoice=v;activeMusic=1;
      if(fadeIn>0){try{gain.gain.setTargetAtTime(target,c.currentTime,Math.max(0.01,fadeIn/3000));}catch(e){}}else{try{gain.gain.value=target;}catch(e){}}
      startSourceSafely(src,c.currentTime,opt.offset!==undefined?opt.offset:undefined);
      // gain modulation helper for future crossfades
      v.setTargetGain=function(g,tauMs){target=clamp(num(g,1),0,4);try{gain.gain.setTargetAtTime(target,c.currentTime,Math.max(0.01,num(tauMs,200)/3000));}catch(e){}};
      return makeHandle(v);
    }catch(e){recordError('startMusic',e);return {ok:false,reason:'error'};}
  }
  function stopMusic(opt){
    opt=opt||{};
    try{if(!musicVoice||musicVoice.done)return false;var fade=num(opt.fadeMs,600);if(fade>0)musicVoice.stop(fade);else musicVoice.cancel(0.02);activeMusic=0;return true;}catch(e){recordError('stopMusic',e);return false;}
  }

  // ---- dialogue -------------------------------------------------------------
  function dialogueList(){var out=[];for(var i=0;i<voices.length;i++)if(voices[i]&&!voices[i].done&&voices[i].kind==='dialogue')out.push(voices[i]);return out;}
  function playDialogue(opt){
    opt=opt||{};
    try{
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      if(lifecycle.paused)return {ok:false,reason:'paused'};
      if(lifecycle.hidden)return {ok:false,reason:'hidden'};
      var c=ensureContext();if(!c)return {ok:false,reason:'no-audio-context'};
      if(c.state!=='running')return {ok:false,reason:'suspended'};
      var buf=resolveBuffer(opt);if(!buf)return {ok:false,reason:'asset-not-loaded'};
      var priority=num(opt.priority,PRIORITY.ESSENTIAL_DIALOGUE);
      var lim=config.limits;
      var active=dialogueList();
      if(active.length){
        // Least important active dialogue voice is the eviction candidate.
        var lowest=active[0];for(var i=1;i<active.length;i++)if(active[i].priority>lowest.priority||(active[i].priority===lowest.priority&&active[i].startedAt<lowest.startedAt))lowest=active[i];
        var incomingMoreImportant=priority<lowest.priority;
        var interruptRequested=opt.interrupt===true||opt.exclusive===true;
        var canReplace=false;
        if(!opt.allowOverlap){
          if(incomingMoreImportant)canReplace=true;
          else if(interruptRequested&&opt.priority<=lowest.priority&&incomingMoreImportant)canReplace=true;
          if(opt.interrupt===true&&incomingMoreImportant)canReplace=true;
        }
        if(!opt.allowOverlap){
          if(!canReplace)return {ok:false,reason:'dialogue-busy',active:lowest.handle?lowest.handle.info():{id:lowest.id,priority:lowest.priority}};
          try{lowest.cancel(num(opt.interruptFadeMs,40)/1000);}catch(e){}
        }else{
          var maxTotal=lim.maxDialogueTotal||2;
          if(active.length>=maxTotal){
            if(incomingMoreImportant){try{lowest.cancel(0.04);}catch(e){}}
            else return {ok:false,reason:'dialogue-busy',active:lowest.handle?lowest.handle.info():{id:lowest.id}};
          }
        }
      }
      var spatial=null,pos=null;
      if(opt.positional){
        if(opt.emitterId){var em=emitterMap.get(opt.emitterId);if(em){pos=em.def.position||{x:0,y:0};spatial=spatialFor(merge(em.def,opt),pos);}}
        else if(opt.position){pos=opt.position;spatial=spatialFor(opt,pos);}
      }
      var src=c.createBufferSource();src.buffer=buf;try{src.playbackRate.value=clamp(num(opt.rate,1),0.25,4);}catch(e){}
      var gain=c.createGain();var base=num(opt.gain,1)*(spatial?spatial.gain:1);
      gain.gain.value=base;
      var filter=null;if(spatial&&spatial.occlusion.cls!=='clear'&&spatial.occlusion.cutoff<19000){filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=spatial.occlusion.cutoff;managedStats.filtersActive++;}
      var panNode=null;if(c.createStereoPanner){panNode=c.createStereoPanner();panNode.pan.value=spatial?spatial.pan:clamp(num(opt.pan,0),-1,1);managedStats.pannersActive++;}
      var route=opt.route||'dialogue';var bus=route==='music'?buses.music:(route==='sfx'?(buses.subs[opt.subcategory||'default']||buses.sfx):buses.dialogue);
      var chainStart=src;if(filter){rawConnect(chainStart,filter);chainStart=filter;}rawConnect(chainStart,gain);if(panNode){rawConnect(gain,panNode);rawConnect(panNode,bus);}else rawConnect(gain,bus);
      var duckId=null;
      if(opt.duck&&isObj(opt.duck)){duckId='fb015-dialogue-duck-'+(++duckSeq);duck(duckId,merge({dialogue:1,master:1},opt.duck));}
      var v=createVoice({kind:'dialogue',source:src,gain:gain,filter:filter,panNode:panNode,owner:opt.owner||null,priority:priority,category:'dialogue',subcategory:'dialogue',
        baseGain:num(opt.gain,1),bufferDuration:buf.duration,spatial:spatial?{pos:pos,dist:spatial.dist,gain:spatial.gain,occlusion:spatial.occlusion,pan:panNode?panNode.pan.value:0,cutoff:filter?filter.frequency.value:null,followEmitter:spatial?opt.emitterId||null:null}:null,
        emitterId:opt.emitterId||null,followEmitter:opt.followEmitter||(spatial?opt.emitterId||null:null),metadata:opt.metadata||null,duckId:duckId,onEnded:opt.onEnded,onCanceled:opt.onCanceled});
      v._attachEnded();voices.push(v);var d=dialogueList();activeDialogue=d.length;peakDialogue=Math.max(peakDialogue,activeDialogue);
      v.duckOpt=opt.duck||null;
      startSourceSafely(src,c.currentTime,opt.offset);
      return makeHandle(v);
    }catch(e){recordError('playDialogue',e);return {ok:false,reason:'error'};}
  }
  function cancelDialogue(opt){
    opt=opt||{};var n=0;var list=dialogueList();
    for(var i=0;i<list.length;i++){
      var v=list[i];
      if(opt.id&&v.id!==opt.id)continue;
      if(opt.owner&&v.owner!==opt.owner)continue;
      try{v.cancel(opt.fadeMs===undefined?0.04:opt.fadeMs);n++;}catch(e){}
    }
    return n;
  }

  // ---- ducking --------------------------------------------------------------
  function duck(id,levels){
    if(!id||!isObj(levels))return false;
    var prev=ducks[id];
    var d=merge({},prev||DEFAULT_DUCK,levels);
    d.music=clamp(num(d.music,1),0,1);d.sfx=clamp(num(d.sfx,1),0,1);d.ambience=clamp(num(d.ambience,1),0,1);
    d.dialogue=clamp(num(d.dialogue,1),0,1);d.master=clamp(num(d.master,1),0,1);
    d.attackMs=Math.max(0,num(d.attackMs,DEFAULT_DUCK.attackMs));d.releaseMs=Math.max(0,num(d.releaseMs,DEFAULT_DUCK.releaseMs));
    ducks[id]=d;duckState.active=Object.keys(ducks).length;
    if(ctx)applyBusGains(Math.max(0.01,d.attackMs/3000));
    return true;
  }
  function unduck(id){
    if(!ducks[id])return false;
    var d=ducks[id];delete ducks[id];duckState.active=Object.keys(ducks).length;
    if(ctx)applyBusGains(Math.max(0.01,(d.releaseMs||DEFAULT_DUCK.releaseMs)/3000));
    return true;
  }

  // ---- emitters -------------------------------------------------------------
  function resolveEmitterBuffer(e){
    if(e.def.buffer)return e.def.buffer;
    if(e.def.assetKey){var b=getAsset(e.def.assetKey);if(b)return b;}
    if(e.def.procedural&&!e.procTried){
      e.procTried=true;var c=ensureContext();if(c){try{var buf=e.def.procedural(c,mgr);if(buf){e.def.buffer=buf;e.def.assetKey=e.def.assetKey||('proc:'+e.id);assetCache.set(e.def.assetKey,{key:e.def.assetKey,buffer:buf,duration:buf.duration,owner:e.def.owner||null,refs:1,pinned:true,lastUsed:nowReal(),createdAt:nowReal()});return buf;}}catch(err){recordError('emitter-procedural:'+e.id,err);}}
    }
    return null;
  }
  function registerEmitter(def){
    try{
      if(!def||typeof def.id!=='string'||!def.id)return {ok:false,reason:'invalid-id'};
      if(mgr.disposed)return {ok:false,reason:'disposed'};
      if(emitterMap.has(def.id))return updateEmitter(def.id,def);
      var d=merge({id:def.id,owner:def.owner||null,category:def.category||'ambience',subcategory:def.subcategory||null,
        route:def.route||null,position:def.position||{x:0,y:0},baseGain:num(def.baseGain,1),range:num(def.range,12),refDistance:num(def.refDistance,0.5),
        rolloff:def.rolloff||'quadratic',rolloffFactor:num(def.rolloffFactor,1),minGain:clamp(num(def.minGain,0),0,1),maxGain:clamp(num(def.maxGain,1),0,4),
        baseCutoff:def.baseCutoff===undefined?null:def.baseCutoff,priority:num(def.priority,PRIORITY.ENVIRONMENT),hysteresis:num(def.hysteresis,0.10),
        fadeMs:num(def.fadeMs,160),smoothTau:num(def.smoothTau,config.smoothTau),startOffset:num(def.startOffset,0),
        gainMod:typeof def.gainMod==='function'?def.gainMod:null,occlusion:def.occlusion!==false,occlusionProfile:def.occlusionProfile||null,
        follow:def.follow||null,metadata:def.metadata||null},def);
      var e={id:d.id,def:d,state:'virtual',voice:null,dist:Infinity,gainTarget:0,gainCurrent:0,pan:0,cutoff:20000,occ:{cls:'clear',walls:0,closedDoors:0,openDoors:0,gain:1,cutoff:20000},
        occAt:0,occKey:'',nextOccAt:0,phaseOffset:num(d.startOffset,0),lastPhase:num(d.startOffset,0),initialOffset:num(d.startOffset,0),
        activateCount:0,deactivateCount:0,lastActiveAt:0,lastVirtualAt:0,rank:-1,moving:false,procTried:false,stopTimer:0,fadeAt:0};
      if(d.follow){e.moving=true;}
      emitters.push(e);emitterMap.set(d.id,e);
      if(d.assetKey&&!d.buffer&&!d.procedural)loadAsset({key:d.assetKey,url:d.url,owner:d.owner});
      return {ok:true,id:d.id,state:e.state};
    }catch(err){recordError('registerEmitter',err);return {ok:false,reason:'error'};}
  }
  function updateEmitter(id,patch){
    try{
      var e=emitterMap.get(id);if(!e)return {ok:false,reason:'not-found'};
      patch=patch||{};
      var d=e.def;
      if(patch.position){d.position={x:num(patch.position.x,d.position.x),y:num(patch.position.y,d.position.y)};e.moving=true;}
      ['baseGain','range','refDistance','rolloff','rolloffFactor','minGain','maxGain','baseCutoff','priority','hysteresis','fadeMs','smoothTau','gainMod','occlusion','occlusionProfile','owner','category','subcategory','route'].forEach(function(k){
        if(patch[k]!==undefined)d[k]=patch[k];
      });
      if(patch.buffer){d.buffer=patch.buffer;if(e.voice){releaseEmitterVoice(e,true);}}
      if(patch.assetKey&&!d.buffer){d.assetKey=patch.assetKey;loadAsset({key:patch.assetKey,url:patch.url,owner:d.owner});}
      e.occAt=0;
      return {ok:true,id:id};
    }catch(err){recordError('updateEmitter',err);return {ok:false,reason:'error'};}
  }
  function setEmitterPosition(id,x,y){return updateEmitter(id,{position:{x:x,y:y}});}
  function removeEmitter(id,opt){
    try{
      var e=emitterMap.get(id);if(!e)return false;
      releaseEmitterVoice(e,true);
      emitterMap.delete(id);var i=emitters.indexOf(e);if(i>=0)emitters.splice(i,1);
      return true;
    }catch(err){recordError('removeEmitter',err);return false;}
  }
  function removeOwnerEmitters(owner){
    var n=0;emitters.slice().forEach(function(e){if(e.def.owner===owner){if(removeEmitter(e.id))n++;}});return n;
  }
  function emitterBus(e){
    if(!buses)return null;
    var d=e.def;
    if(d.route)return busForCategory(d.route,false)||buses.sfx;
    if(d.category==='music')return buses.music;
    if(d.category==='dialogue')return buses.dialogue;
    var sub=d.subcategory||(d.category==='ambience'?'ambience':'default');
    if(buses.subs[sub])return buses.subs[sub];
    if(d.category==='ambience')return buses.subs.ambience;
    return buses.sfx;
  }
  function activateEmitter(e,nowMs){
    var c=ctx;if(!c)return false;
    var buf=resolveEmitterBuffer(e);if(!buf)return false;
    var d=e.def;
    try{
      var src=c.createBufferSource();src.buffer=buf;src.loop=true;
      var filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=num(d.baseCutoff,20000);
      var gain=c.createGain();gain.gain.value=0.0001;
      var panNode=c.createStereoPanner?c.createStereoPanner():null;
      var bus=emitterBus(e);
      rawConnect(src,filter);rawConnect(filter,gain);
      if(panNode){rawConnect(gain,panNode);rawConnect(panNode,bus);}else rawConnect(gain,bus);
      var off=e.phaseOffset||0;var dur=buf.duration||1;off=((off%dur)+dur)%dur;
      e.voice={src:src,filter:filter,gain:gain,panNode:panNode,bus:bus,startCtxTime:c.currentTime,startOffset:off,duration:dur,releasing:false};
      e.state='active';e.activateCount++;e.lastActiveAt=nowReal();
      e.gainCurrent=0;e.gainTarget=0;
      if(e.stopTimer){try{win.clearTimeout(e.stopTimer);}catch(err){}e.stopTimer=0;}
      managedStats.filtersActive++;if(panNode)managedStats.pannersActive++;
      var fade=Math.max(0.01,num(d.fadeMs,160));
      try{gain.gain.setTargetAtTime(Math.max(0.0001,e.gainTarget),c.currentTime,Math.max(0.01,fade/3000));}catch(err){}
      src.onended=function(){if(e.voice&&e.voice.src===src){e.voice=null;}try{src.disconnect();filter.disconnect();gain.disconnect();if(panNode)panNode.disconnect();}catch(err){}managedStats.filtersActive=Math.max(0,managedStats.filtersActive-1);if(panNode)managedStats.pannersActive=Math.max(0,managedStats.pannersActive-1);};
      try{src.start(c.currentTime,off);}catch(err){recordError('emitter-start:'+e.id,err);}
      return true;
    }catch(err){recordError('activateEmitter:'+e.id,err);return false;}
  }
  function releaseEmitterVoice(e,hard){
    try{
      var v=e.voice;if(!v)return;
      var c=ctx,d=e.def;
      if(c&&!hard){
        // Record the apparent phase before fading out so reactivation resumes in place.
        var elapsed=Math.max(0,c.currentTime-v.startCtxTime);
        var dur=v.duration||1;
        e.phaseOffset=((v.startOffset+elapsed)%dur+dur)%dur;
      }else if(c&&hard&&v.duration){
        var elapsed2=Math.max(0,c.currentTime-v.startCtxTime);
        e.phaseOffset=((v.startOffset+elapsed2)%v.duration+v.duration)%v.duration;
      }
      e.voice=null;e.state='virtual';e.lastVirtualAt=nowReal();
      e.gainTarget=0;e.gainCurrent=0;
      var fade=hard?0.02:Math.max(0.02,num(d.fadeMs,160)/1000);
      try{v.gain.gain.cancelScheduledValues(c.currentTime);v.gain.gain.setTargetAtTime(0.0001,c.currentTime,Math.max(0.005,fade/3));}catch(err){}
      var stopAt=c.currentTime+fade+0.04;
      try{v.src.stop(stopAt);}catch(err){try{v.src.stop();}catch(e2){}}
      e.deactivateCount++;
    }catch(err){recordError('releaseEmitterVoice',err);}
  }
  function updateEmitterSpatial(e,nowMs,force){
    var c=ctx,d=e.def,pos=d.position;
    var dx=pos.x-listener.x,dy=pos.y-listener.y,dist=Math.hypot(dx,dy);
    e.dist=dist;
    var range=num(d.range,12);
    var occKey=(listener.x.toFixed(1)+','+listener.y.toFixed(1)+'|'+pos.x.toFixed(1)+','+pos.y.toFixed(1)+'|'+doorSignature());
    var now=nowReal();
    var needOcc=force||occKey!==e.occKey||now>=e.nextOccAt;
    if(needOcc&&d.occlusion!==false){
      e.occ=computeOcclusion(listener,pos,d);e.occKey=occKey;e.occAt=now;e.nextOccAt=now+Math.max(60,num(config.occlusion.updateIntervalMs,160));
      timing.occQueries++;
    }else if(d.occlusion===false&&force){
      e.occ={cls:'clear',walls:0,closedDoors:0,openDoors:0,gain:1,cutoff:num(d.baseCutoff,20000)};
    }
    var att=attenuation(d,dist);
    var mod=1;if(typeof d.gainMod==='function'){try{mod=num(d.gainMod(nowMs,e),1);}catch(err){recordError('gainMod:'+e.id,err);mod=1;}}
    var occGain=d.occlusion===false?1:e.occ.gain;
    var g=clamp(num(d.baseGain,1)*att*mod*occGain,0,Math.max(0,num(d.maxGain,1)));
    if(g<num(d.minGain,0)&&dist<range)g=num(d.minGain,0);
    if(dist>=range)g=0;
    e.gainTarget=g;
    e.mod=mod;
    var pan=0;if(dist>0.01){pan=clamp(((-Math.sin(listener.angle)*dx+Math.cos(listener.angle)*dy)/dist),-1,1);}
    e.pan=pan;
    var baseCut=num(d.baseCutoff,config.occlusion.baseCutoff||6000);
    var cutoff=d.occlusion===false?(d.baseCutoff||20000):Math.max(config.occlusion.minCutoff,baseCut*((e.occ.cutoff||baseCut)/baseCut));
    if(e.occ.cutoff&&d.occlusion!==false)cutoff=e.occ.cutoff;
    e.cutoff=cutoff;
    if(e.voice&&c){
      var t=c.currentTime,tau=Math.max(0.02,num(d.smoothTau,config.smoothTau));
      try{
        var tg=Math.max(0.0001,g);
        if(e.voice.releasing||Math.abs((e.voice.lastGain===undefined?0:e.voice.lastGain)-g)>0.0005){var prevG=e.voice.lastGain;e.voice.lastGain=g;
          if(prevG===undefined||Math.abs(prevG-g)/Math.max(0.0001,prevG)>0.02||g===0||prevG===0)e.voice.gain.gain.setTargetAtTime(tg,t,tau);}
        if(Math.abs((e.voice.lastCut===undefined?0:e.voice.lastCut)-cutoff)>5){e.voice.lastCut=cutoff;e.voice.filter.frequency.setTargetAtTime(Math.max(40,cutoff),t,0.12);}
        if(e.voice.panNode&&e.voice.panNode.pan){if(e.voice.lastPan===undefined||Math.abs(e.voice.lastPan-pan)>0.004){e.voice.lastPan=pan;e.voice.panNode.pan.setTargetAtTime(pan,t,0.08);}}
      }catch(err){recordError('emitter-param:'+e.id,err);}
      e.gainCurrent=g;
    }
  }
  function selectEmitters(nowMs){
    var lim=config.limits;
    var maxE=Math.max(1,num(lim.maxPositionalEmitters,12));
    var hystMeters=1.0;
    // Recompute distance and desired ranking without allocating if possible.
    var candidates=[];
    for(var i=0;i<emitters.length;i++){
      var e=emitters[i],d=e.def,pos=d.position;
      if(d.follow){try{d.follow(e,listener,d);}catch(err){}}
      var dx=pos.x-listener.x,dy=pos.y-listener.y,dist=Math.hypot(dx,dy);
      e.dist=dist;e.rank=-1;
      var range=num(d.range,12);
      var active=e.voice!=null;
      var within=dist<range;
      var withinKeep=active&&dist<range*(1+clamp(num(d.hysteresis,0.10),0,0.5));
      if(within||withinKeep){candidates.push(e);e._sortKey=dist-(active?hystMeters:0);}
    }
    candidates.sort(function(a,b){return a._sortKey-b._sortKey;});
    var chosen=new Set();
    var cap=maxE;
    for(var k=0;k<candidates.length;k++){
      var ce=candidates[k];
      var alreadyActive=ce.voice!=null;
      var allowed=alreadyActive?(k<Math.min(candidates.length,maxE+ (lim.emitterHysteresisSlots||0))):k<cap;
      // Active emitters can stay while within range hysteresis and rank <= cap+slots;
      // virtual ones only activate when strictly within range and inside the cap.
      if(!alreadyActive&&ce.dist>=num(ce.def.range,12))allowed=false;
      if(allowed){chosen.add(ce);ce.rank=k;}
    }
    // Deactivate voices that lost their slot or left the range.
    for(var m=0;m<emitters.length;m++){
      var em=emitters[m];
      if(em.voice&&!chosen.has(em)){releaseEmitterVoice(em,false);}
    }
    // Activate or update chosen ones.
    for(var n=0;n<emitters.length;n++){
      var e2=emitters[n];
      if(!chosen.has(e2)){
        if(e2.voice){releaseEmitterVoice(e2,false);}
        continue;
      }
      if(!e2.voice){activateEmitter(e2,nowMs);}
      if(e2.voice){updateEmitterSpatial(e2,nowMs,false);}
    }
  }
  function setListener(l){
    l=l||{};
    if(typeof l.x==='number')listener.x=l.x;
    if(typeof l.y==='number')listener.y=l.y;
    if(typeof l.angle==='number')listener.angle=l.angle;
    listener.set=true;
    return listener;
  }
  function updateListener(x,y,angle){listener.x=x;listener.y=y;listener.angle=angle;listener.set=true;return listener;}

  // ---- voice banks ----------------------------------------------------------
  function createVoiceBank(def){
    def=def||{};
    var id=def.id||('bank-'+(++bankSeq));
    var clips=def.clips||{}; // name -> {key|buffer|url}
    var names=Object.keys(clips);
    var bank={id:id,owner:def.owner||null,name:def.name||id,names:names,clips:clips,
      cooldownMs:num(def.cooldownMs,1200),probability:def.probability===undefined?1:clamp01(def.probability),
      maxConcurrent:num(def.maxConcurrent,config.limits.maxVocalizationsPerBank||2),
      gainRange:def.gainRange||[0.94,1.06],pitchRange:def.pitchRange||[0.97,1.03],
      priority:num(def.priority,PRIORITY.VOCALIZATION),positional:def.positional!==false,
      category:def.category||'sfx',subcategory:def.subcategory||'enemyVoice',
      range:num(def.range,14),refDistance:num(def.refDistance,1),rolloff:def.rolloff||'quadratic',
      occlusion:def.occlusion!==false,occlusionProfile:def.occlusionProfile||null,
      random:typeof def.random==='function'?def.random:Math.random,
      lastPlayByEmitter:{},lastClipByEmitter:{},active:0,plays:0,skipped:{cooldown:0,probability:0,limit:0,noAsset:0},lastAt:0};
    banks.set(id,bank);
    // Preload keyed clips if the manager has a loader hint.
    if(isObj(def.loader)){names.forEach(function(name){var c=clips[name];if(c&&c.key)loadAsset({key:c.key,url:c.url||(def.loader&&def.loader.urlFor?def.loader.urlFor(name):null),owner:def.owner,decode:def.loader.decode});});}
    return {id:id,names:names.slice(),vocalize:function(opt){return vocalize(bank,opt);},stop:function(){stopBank(bank);},status:function(){return bankStatus(bank);}};
  }
  function bankClipBuffer(bank,name){
    var c=bank.clips[name];if(!c)return null;
    if(c.buffer)return c.buffer;
    if(c.key&&assetCache.has(c.key))return getAsset(c.key);
    return null;
  }
  function bankStatus(bank){
    return {id:bank.id,name:bank.name,clips:bank.names.length,active:bank.active,plays:bank.plays,cooldownMs:bank.cooldownMs,probability:bank.probability,
      lastAt:bank.lastAt,lastPlayByEmitter:merge({},bank.lastPlayByEmitter),skipped:merge({},bank.skipped)};
  }
  function stopBank(bank){/* active vocalizations are one-shots owned by callers; stop by owner if required */}
  function vocalize(bank,opt){
    opt=opt||{};
    try{
      var now=nowReal();
      var emitterId=opt.emitterId||'global';
      var rnd=bank.random;
      var target=opt.target||opt.position||(function(){var em=emitterMap.get(opt.emitterId);return em?em.def.position:null;})();
      if(bank.positional&&!target)return null;
      if(bank.active>=bank.maxConcurrent&&!opt.force){bank.skipped.limit++;return null;}
      var name=opt.clip;
      if(!name||!bank.clips[name]){
        if(!bank.names.length)return null;
        var pool=bank.names.slice();
        if(pool.length>1&&bank.lastClipByEmitter[emitterId]){pool=pool.filter(function(n){return n!==bank.lastClipByEmitter[emitterId];});if(!pool.length)pool=bank.names.slice();}
        name=pool[Math.floor(rnd()*pool.length)%pool.length];
      }
      var cd=num(opt.cooldownMs,bank.cooldownMs);
      var last=bank.lastPlayByEmitter[emitterId]||0;
      if(!opt.force&&cd>0&&now-last<cd){bank.skipped.cooldown++;return null;}
      var prob=opt.probability===undefined?bank.probability:clamp01(opt.probability);
      if(!opt.force&&prob<1&&rnd()>prob){bank.skipped.probability++;return null;}
      var buf=opt.buffer||bankClipBuffer(bank,name);
      if(!buf){bank.skipped.noAsset++;return null;}
      var gr=bank.gainRange||[1,1],pr=bank.pitchRange||[1,1];
      var gain=num(opt.gain,1)*(gr[0]+(gr[1]-gr[0])*rnd());
      var rate=clamp((pr[0]+(pr[1]-pr[0])*rnd())*(opt.rate||1),0.25,4);
      var clipDef=bank.clips[name]||{};
      var playDef={positional:bank.positional,position:target&&target.x!==undefined?target:null,emitterId:opt.emitterId||null,
        range:bank.range,refDistance:bank.refDistance,rolloff:bank.rolloff,minGain:0,maxGain:1,
        baseCutoff:opt.baseCutoff===undefined?null:opt.baseCutoff,occlusion:bank.occlusion,occlusionProfile:bank.occlusionProfile,
        priority:num(opt.priority,bank.priority),category:bank.category,subcategory:bank.subcategory,owner:opt.owner||bank.owner,
        gain:gain,rate:rate,buffer:buf,metadata:{bank:bank.id,clip:name,emitterId:opt.emitterId||null}};
      if(bank.positional&&opt.emitterId){
        var em=emitterMap.get(opt.emitterId);
        if(em){playDef.position=em.def.position;playDef.range=opt.range!==undefined?opt.range:em.def.range;playDef.refDistance=em.def.refDistance;playDef.rolloff=em.def.rolloff;playDef.occlusionProfile=em.def.occlusionProfile||bank.occlusionProfile;}
      }
      var h=playOneShot(playDef);
      if(!h||!h.ok)return h||null;
      bank.lastPlayByEmitter[emitterId]=now;bank.lastClipByEmitter[emitterId]=name;bank.plays++;bank.lastAt=now;bank.active++;
      var dec=function(){bank.active=Math.max(0,bank.active-1);};
      h.onEnded(dec);h.onCanceled(dec);
      return h;
    }catch(err){recordError('vocalize',err);return null;}
  }
  function removeVoiceBank(id){var b=banks.get(id);if(!b)return false;banks.delete(id);return true;}

  // ---- hints ----------------------------------------------------------------
  function pushHint(cat){if(!cat)return hints.length;hints.push(cat);return hints.length;}
  function popHint(){return hints.pop();}
  function withHint(cat,fn){pushHint(cat);try{return fn();}finally{popHint();}}
  function setCreationHint(cat,holdMs){
    if(!cat){creationHint=null;return null;}
    creationHint={category:cat,until:nowReal()+Math.max(10,Number(holdMs)||60)};
    return creationHint;
  }

  // ---- tick -----------------------------------------------------------------
  function tick(nowMs){
    if(mgr.disposed||lifecycle.paused||lifecycle.hidden)return false;
    if(!ctx)return false;
    var real=nowReal();
    if(real-lastTickReal<config.updateIntervalMs)return false;
    lastTickReal=real;
    var t0=perfMs(win);
    try{
      if(listener.set&&emitters.length)selectEmitters(nowMs!==undefined?nowMs:nowReal());
      var active=listener.set;
      // Clean finished flags; counts derived
      var cnt=activeVoiceCounts();activeOneShots=cnt.oneshot;activeLoops=cnt.loop;activeDialogue=cnt.dialogue;activeMusic=musicVoice&&!musicVoice.done?1:0;
      peakOneShots=Math.max(peakOneShots,activeOneShots);peakLoops=Math.max(peakLoops,activeLoops);peakDialogue=Math.max(peakDialogue,activeDialogue);
    }catch(e){recordError('tick',e);}
    var dt=perfMs(win)-t0;if(dt<0)dt=0;
    timing.lastMs=dt;timing.ticks++;timing.samples++;
    timing.avgMs=timing.avgMs?timing.avgMs*0.9+dt*0.1:dt;timing.maxMs=Math.max(timing.maxMs,dt);
    return true;
  }
  function ensureTimer(){
    if(tickTimer||mgr.disposed)return;
    try{
      tickTimer=win.setInterval(function(){try{tick();}catch(e){recordError('timer',e);}},Math.max(30,num(config.updateIntervalMs,70)));
      if(tickTimer&&typeof tickTimer.unref==='function')tickTimer.unref();
    }catch(e){recordError('timer',e);}
  }
  function start(){
    if(mgr.disposed)return false;
    mgr.started=true;
    installConstructors();installConnect();neutralizeMixer();
    if(ctx){installSourceTracking();installLifecycle();}
    ensureTimer();
    return true;
  }

  // ---- pause/resume ---------------------------------------------------------
  function pause(reason){
    if(lifecycle.paused)return false;
    lifecycle.paused=true;lifecycle.pausedReason=reason||'pause';
    hideRecovery();
    try{if(ctx&&ctx.state==='running'){var p=ctx.suspend();if(p&&p.catch)p.catch(function(){});}}catch(e){recordError('pause',e);}
    return true;
  }
  function resume(){
    if(!lifecycle.paused)return false;
    lifecycle.paused=false;lifecycle.pausedReason=null;
    try{if(ctx&&!lifecycle.hidden&&ctx.state!=='running'){var p=ctx.resume();if(p&&p.catch)p.catch(function(){recordError('resume',function(){return '';});});}}catch(e){recordError('resume',e);}
    lastTickReal=0;
    return true;
  }
  function isPaused(){return lifecycle.paused;}

  // ---- stop / dispose -------------------------------------------------------
  function stopVoice(handleOrId,fadeMs){
    try{
      if(handleOrId&&typeof handleOrId==='object'){
        if(typeof handleOrId.stop==='function'){handleOrId.stop(fadeMs);return true;}
        handleOrId=handleOrId.id;
      }
      for(var i=0;i<voices.length;i++){if(voices[i].id===handleOrId){voices[i].stop(fadeMs);return true;}}
    }catch(e){recordError('stopVoice',e);}
    return false;
  }
  function stopOwner(owner,opt){
    opt=opt||{};var fade=num(opt.fadeMs,0.05);var n=0;
    var list=voices.slice();
    for(var i=0;i<list.length;i++){
      var v=list[i];if(v.owner!==owner)continue;
      if(opt.kind&&v.kind!==opt.kind)continue;
      try{if(v.kind==='music'&&opt.keepMusic)continue;if(v.kind==='dialogue')v.cancel(fade);else v.stop(fade);n++;}catch(e){}
    }
    var ems=ownerEmitterIds(owner);
    for(var k=0;k<ems.length;k++){try{removeEmitter(ems[k]);n++;}catch(e){}}
    banks.forEach(function(b){if(b.owner===owner){/* clips remain cached; bank kept */}});
    return n;
  }
  function ownerEmitterIds(owner){var out=[];for(var i=0;i<emitters.length;i++)if(emitters[i].def.owner===owner)out.push(emitters[i].id);return out;}
  function stopAll(opt){
    opt=opt||{};var fade=num(opt.fadeMs,0.03);var n=0;
    voices.slice().forEach(function(v){try{if(v.kind==='dialogue')v.cancel(fade);else v.stop(fade);n++;}catch(e){}});
    emitters.slice().forEach(function(e){try{removeEmitter(e.id);n++;}catch(err){}});
    return n;
  }
  function disposeScene(owner){
    var stop=stopOwner(owner,{fadeMs:0.04,keepMusic:false});
    var removedAssets=0;
    assetCache.forEach(function(v,k){if(v.owner===owner&&v.refs<=0){assetCache.delete(k);removedAssets++;}});
    banks.forEach(function(b,k){if(b.owner===owner)banks.delete(k);});
    return {voices:stop,assets:removedAssets};
  }
  function dispose(opt){
    opt=opt||{};
    if(mgr.disposed)return true;
    stopAll({fadeMs:0.02});
    mgr.disposed=true;mgr.started=false;
    try{if(tickTimer){win.clearInterval(tickTimer);tickTimer=null;}}catch(e){}
    try{if(pollTimer){win.clearInterval(pollTimer);pollTimer=null;}}catch(e){}
    hideRecovery();
    try{if(recoveryBtn&&recoveryBtn.parentNode)recoveryBtn.parentNode.removeChild(recoveryBtn);}catch(e){}
    recoveryBtn=null;
    uninstallLifecycle();
    ducks={};duckState.active=0;
    if(buses&&ctx){
      try{var b=buses;Object.keys(b.subs).forEach(function(k){try{b.subs[k].disconnect();}catch(e){}});['music','dialogue','sfx','legacyInput','ambienceInput','limiter','legacyTarget','master'].forEach(function(k){try{b[k].disconnect();}catch(e){}});}catch(e){}
    }
    buses=null;
    try{if(opt.closeContext!==false&&ctx&&typeof ctx.close==='function'){var cp=ctx.close();if(cp&&cp.catch)cp.catch(function(){});}}catch(e){}
    if(opt.keepContext!==true)ctx=null;
    emitters=[];emitterMap.clear();voices=[];assetCache.clear();assetLoading.clear();banks.clear();legacyTargetNodes=[];
    try{if(!opt.keepInstance&&win.__fbAudioManagerInstance===mgr)win.__fbAudioManagerInstance=null;}catch(e){}
    return true;
  }

  // ---- diagnostics ----------------------------------------------------------
  function emitterSummary(e){
    var d=e.def;
    return {id:e.id,owner:d.owner,category:d.category,route:d.route||d.subcategory||d.category,
      position:{x:Math.round(d.position.x*100)/100,y:Math.round(d.position.y*100)/100},
      state:e.voice?'active':'virtualized',active:!!e.voice,suspended:e.voice?false:true,
      rank:e.rank,dist:Math.round(e.dist*100)/100,range:d.range,
      gainTarget:Math.round(e.gainTarget*1000)/1000,gainCurrent:e.voice?(typeof e.voice.gain.gain.value==='number'?Math.round(e.voice.gain.gain.value*1000)/1000:null):0,
      attenuated:e.voice?(e.dist>d.refDistance):null,
      pan:e.voice?Math.round(e.pan*100)/100:null,
      occluded:e.occ.cls!=='clear',occlusion:e.voice?{cls:e.occ.cls,walls:e.occ.walls,closedDoors:e.occ.closedDoors,openDoors:e.occ.openDoors,gain:Math.round(e.occ.gain*1000)/1000,cutoff:Math.round(e.occ.cutoff)}:null,
      cutoff:e.voice?Math.round(e.cutoff):null,priority:d.priority,
      phase:Math.round((e.phaseOffset||0)*100)/100,activateCount:e.activateCount,deactivateCount:e.deactivateCount,
      lastActiveAt:e.lastActiveAt||null,lastVirtualAt:e.lastVirtualAt||null};
  }
  function diagnostics(opt){
    opt=opt||{};
    var cnt=activeVoiceCounts();
    var audible=0,occluded=0,withFilter=0,withPan=0;
    for(var i=0;i<emitters.length;i++){var e=emitters[i];if(e.voice){audible++;if(e.occ.cls!=='clear')occluded++;}}
    var dialogue=dialogueList().map(function(v){return {id:v.id,owner:v.owner,priority:v.priority,ageMs:nowReal()-v.startedAt,metadata:v.metadata};});
    var out={
      version:VERSION,enabled:!!diagEnabled,generatedAt:new Date().toISOString(),
      context:{state:ctx?ctx.state:'none',sampleRate:ctx?ctx.sampleRate:0,currentTime:ctx?Math.round(ctx.currentTime*100)/100:0,contextsCreated:srcStats.contextsCreated,shared:!!ctx},
      lifecycle:{unlocked:lifecycle.unlocked,hidden:lifecycle.hidden,paused:lifecycle.paused,pausedReason:lifecycle.pausedReason,needsGesture:lifecycle.needsGesture,interrupted:lifecycle.interrupted,contextState:lifecycle.contextState,visibility:lifecycle.installed},
      paused:lifecycle.paused,
      listeners:{installed:lifecycle.installed,gestures:lifecycle.gestureHandlers.length},
      emitters:{total:emitters.length,audible:audible,occluded:occluded,virtualized:emitters.length-audible,positions:emitters.length,list:opt.emitters?emitters.map(emitterSummary):(opt.nearest?emitters.slice().sort(function(a,b){return a.dist-b.dist;}).slice(0,5).map(emitterSummary):undefined)},
      voices:{oneShots:cnt.oneshot,loops:cnt.loop,dialogue:cnt.dialogue,music:musicVoice&&!musicVoice.done?1:0,total:voices.length,
        peak:{oneShots:peakOneShots,loops:peakLoops,dialogue:peakDialogue}},
      dialogue:dialogue,
      priorities:voices.reduce(function(acc,v){var k='p'+v.priority;acc[k]=(acc[k]||0)+1;return acc;},{}),
      sources:{active:srcStats.active,started:srcStats.started,ended:srcStats.ended,peak:srcStats.peak,loopsActive:srcStats.loopsActive,loopsPeak:srcStats.loopsPeak,oscillatorsActive:srcStats.oscActive},
      nodes:{activeFilters:managedStats.filtersActive,activePanners:managedStats.pannersActive,created:merge({},nodeStats)},
      assets:{cached:assetCache.size,loading:assetLoading.size,max:config.maxCachedAssets,keys:opt.assets?Array.from(assetCache.keys()):undefined},
      categories:getVolumes(),
      ducks:activeDuckSummary(),
      limits:merge({},config.limits),
      occlusion:{profile:merge({},config.occlusion),queries:timing.occQueries,doorRevision:doorSignature(),hasWallQuery:!!occlusionFns.isSolidTile,hasDoorQuery:!!occlusionFns.doorQuery},
      update:{lastMs:Math.round(timing.lastMs*1000)/1000,avgMs:Math.round(timing.avgMs*1000)/1000,maxMs:Math.round(timing.maxMs*1000)/1000,samples:timing.samples,ticks:timing.ticks,intervalMs:config.updateIntervalMs},
      banks:Array.from(banks.values()).map(bankStatus),
      hints:{depth:hints.length,top:hints.length?hints[hints.length-1]:null,creationHint:creationHint&&nowReal()<creationHint.until?creationHint.category:null},
      errors:errors.slice(),errorCount:errorSeq,
      compat:{mixerHooked:!!mixerHooked,connectReinstalls:connectReinstalls,ctorReinstalls:ctorReinstalls}
    };
    if(opt.emitter!==undefined){out.emitter=inspectEmitter(opt.emitter);}
    return out;
  }
  function inspectEmitter(id){
    var e=emitterMap.get(id);if(!e)return null;
    return merge(emitterSummary(e),{definition:{range:e.def.range,refDistance:e.def.refDistance,rolloff:e.def.rolloff,baseGain:e.def.baseGain,minGain:e.def.minGain,maxGain:e.def.maxGain,baseCutoff:e.def.baseCutoff,priority:e.def.priority,occlusion:e.def.occlusion,fadeMs:e.def.fadeMs,hysteresis:e.def.hysteresis}});
  }
  function formatReport(d){
    d=d||diagnostics({emitters:true,assets:true});
    var L=[];
    L.push('FB-015 AUDIO DIAGNOSTICS v'+VERSION+'  '+d.generatedAt);
    L.push('CONTEXT '+d.context.state.toUpperCase()+'  sr='+d.context.sampleRate+'  t='+d.context.currentTime+'s  contextsCreated='+d.context.contextsCreated+'  paused='+d.paused+'  hidden='+d.lifecycle.hidden+'  needsGesture='+d.lifecycle.needsGesture);
    L.push('EMITTERS total='+d.emitters.total+' audible='+d.emitters.audible+' virtualized='+d.emitters.virtualized+' occluded='+d.emitters.occluded);
    L.push('VOICES oneShots='+d.voices.oneShots+' loops='+d.voices.loops+' dialogue='+d.voices.dialogue+' music='+d.voices.music+' (peak oneShots='+d.voices.peak.oneShots+' loops='+d.voices.peak.loops+')');
    L.push('SOURCES active='+d.sources.active+' started='+d.sources.started+' ended='+d.sources.ended+' peak='+d.sources.peak+' loopsActive='+d.sources.loopsActive+' loopsPeak='+d.sources.loopsPeak);
    L.push('NODES filtersActive='+d.nodes.activeFilters+' pannersActive='+d.nodes.activePanners+' created[gain='+d.nodes.created.gain+' filter='+d.nodes.created.filter+' panner='+d.nodes.created.panner+' osc='+d.nodes.created.oscillator+' buffer='+d.nodes.created.bufferSource+']');
    L.push('VOLUMES master='+d.categories.master+' music='+d.categories.music+' dialogue='+d.categories.dialogue+' sfx='+d.categories.sfx+' ambience(sub)='+d.categories.subcategories.ambience+' duck='+JSON.stringify(d.ducks.factors));
    L.push('ASSETS cached='+d.assets.cached+'/'+d.assets.max+' loading='+d.assets.loading);
    L.push('UPDATE last='+d.update.lastMs+'ms avg='+d.update.avgMs+'ms max='+d.update.maxMs+'ms ticks='+d.update.ticks+' occlusionQueries='+d.occlusion.queries);
    L.push('ERRORS '+d.errorCount);
    (d.errors||[]).slice(-5).forEach(function(e){L.push('  #'+e.n+' '+e.where+': '+e.message);});
    if(d.emitters.list){
      L.push('EMITTERS:');
      d.emitters.list.forEach(function(e){
        L.push('  '+e.id+' ['+e.state+'] d='+e.dist+'m rank='+e.rank+' gain='+e.gainCurrent+' target='+e.gainTarget+' pan='+e.pan+' occ='+(e.occlusion?e.occlusion.cls+'('+e.occlusion.gain+'/'+e.occlusion.cutoff+'Hz)':'-')+' cutoff='+e.cutoff+' prio='+e.priority+' act='+e.activateCount+'/'+e.deactivateCount);
      });
    }
    if(d.assets.keys)L.push('ASSET KEYS: '+d.assets.keys.join(', '));
    return L.join('\n');
  }
  function setDiagnosticsEnabled(on){diagEnabled=!!on;config.diagEnabled=diagEnabled;return diagEnabled;}

  // ---- init / singleton -----------------------------------------------------
  function init(initOpts){
    initOpts=initOpts||{};
    try{
      if(initOpts.context&&!ctx)attachContext(initOpts.context);
      if(!ctx)ensureContext();
      if(ctx){installSourceTracking();buildBuses();}
      installConstructors();
      installConnect();
      neutralizeMixer();
      installLifecycle();
      if(initOpts.listen){setListener(initOpts.listen);}
      // settings: explicit, FB-009 engine, or stored key
      var s=initOpts.settings;
      if(!s&&win.FreebuffAgentSettings&&typeof win.FreebuffAgentSettings.createSettingsEngine==='function'){
        // Do not create a second settings engine (would duplicate storage); read storage instead.
        s=null;
      }
      applySettings(s||null,{tau:0});
      if(initOpts.autoStart!==false)start();
      hookPoll();
      if(!pollTimer){try{pollTimer=win.setInterval(hookPoll,180);if(pollTimer&&typeof pollTimer.unref==='function')pollTimer.unref();}catch(e){}}
      return {ok:!!ctx,state:ctx?ctx.state:'none',reason:ctx?null:'no-context'};
    }catch(e){recordError('init',e);return {ok:false,reason:String(e&&e.message||e)};}
  }
  function configure(patch){
    patch=patch||{};
    if(patch.metersPerUnit!==undefined)config.metersPerUnit=num(patch.metersPerUnit,config.metersPerUnit);
    if(patch.defaultCategory)config.defaultCategory=patch.defaultCategory;
    if(patch.updateIntervalMs!==undefined){config.updateIntervalMs=Math.max(20,num(patch.updateIntervalMs,70));if(tickTimer){try{win.clearInterval(tickTimer);}catch(e){}tickTimer=null;}ensureTimer();}
    if(isObj(patch.limits))config.limits=merge(config.limits,patch.limits);
    if(isObj(patch.occlusion))config.occlusion=merge(config.occlusion,patch.occlusion);
    if(isObj(patch.occlusionFns)){for(var k in patch.occlusionFns)if(Object.prototype.hasOwnProperty.call(patch.occlusionFns,k))occlusionFns[k]=patch.occlusionFns[k];}
    if(patch.recoveryUi!==undefined)config.recoveryUi=!!patch.recoveryUi;
    if(patch.maxCachedAssets!==undefined){config.maxCachedAssets=Math.max(1,num(patch.maxCachedAssets,32));evictCache();}
    if(patch.smoothTau!==undefined)config.smoothTau=num(patch.smoothTau,0.10);
    return merge({},config);
  }
  function state(){
    return {version:VERSION,disposed:mgr.disposed,started:mgr.started,contextState:ctx?ctx.state:'none',paused:lifecycle.paused,hidden:lifecycle.hidden,
      emitters:emitters.length,voices:voices.length,assets:assetCache.size,owner:mgr.owner||null};
  }
  function getLegacyAmbientTarget(){
    if(!ctx)ensureContext();
    if(!buses)buildBuses();
    return buses?buses.legacyTarget:null;
  }
  function getBuses(){if(!ctx)ensureContext();if(!buses)buildBuses();return buses;}
  function lockScene(owner){mgr.owner=owner||null;return mgr.owner;}
  function currentScene(){return mgr.owner||null;}

  // Public object -------------------------------------------------------------
  // merge() returns a new object, so copy descriptors onto the live instance
  // (getters such as lifecycle/limits stay live).
  (function(obj){for(var k in obj){if(Object.prototype.hasOwnProperty.call(obj,k)){try{Object.defineProperty(mgr,k,Object.getOwnPropertyDescriptor(obj,k));}catch(e){mgr[k]=obj[k];}}}})({
    PRIORITY:PRIORITY,CATEGORIES:CATEGORIES.slice(),SUBCATEGORIES:SUBCATEGORIES.slice(),
    configure:configure,init:init,attachContext:attachContext,getContext:getContext,ensureContext:ensureContext,
    getLegacyAmbientTarget:getLegacyAmbientTarget,getBuses:getBuses,state:state,isReady:function(){return !!(ctx&&!mgr.disposed);},
    unlock:unlock,start:start,tick:tick,isPaused:isPaused,
    lockScene:lockScene,currentScene:currentScene,
    loadAsset:loadAsset,createProceduralAsset:createProceduralAsset,hasAsset:hasAsset,getAsset:getAsset,releaseAsset:releaseAsset,cacheStatus:cacheStatus,
    playOneShot:playOneShot,createLoop:createLoop,playDialogue:playDialogue,startMusic:startMusic,stopMusic:stopMusic,
    registerEmitter:registerEmitter,registerEmitters:function(list){return (list||[]).map(registerEmitter);},
    updateEmitter:updateEmitter,setEmitterPosition:setEmitterPosition,removeEmitter:removeEmitter,removeOwnerEmitters:removeOwnerEmitters,
    setListener:setListener,updateListener:updateListener,
    applySettings:applySettings,setCategoryVolume:setCategoryVolume,setSubcategoryVolume:setSubcategoryVolume,getVolumes:getVolumes,refreshSettings:refreshSettings,
    pause:pause,resume:resume,duck:duck,unduck:unduck,
    stopVoice:stopVoice,stopOwner:stopOwner,stopAll:stopAll,cancelDialogue:cancelDialogue,disposeScene:disposeScene,dispose:dispose,
    createVoiceBank:createVoiceBank,removeVoiceBank:removeVoiceBank,
    pushHint:pushHint,popHint:popHint,withHint:withHint,setCreationHint:setCreationHint,
    setDiagnosticsEnabled:setDiagnosticsEnabled,diagnostics:diagnostics,inspectEmitter:inspectEmitter,diagnosticReport:function(){return formatReport(diagnostics({emitters:true,assets:true}));},errors:function(){return errors.slice();},
    get lifecycle(){return lifecycle;},get metersPerUnit(){return config.metersPerUnit;},get limits(){return merge({},config.limits);},get occlusionProfile(){return merge({},config.occlusion);}
  });

  // Initialize context/buses/wrappers right away so later new AudioContext()
  // calls share this context.
  installConstructors();
  installConnect();
  installLifecycle();
  if(ctx){attachContext(ctx);}
  return mgr;
}

function acquire(win,opts){
  win=win||root;opts=opts||{};
  try{
    var existing=win.__fbAudioManagerInstance;
    if(existing&&!existing.disposed)return existing;
  }catch(e){}
  var m=createManager(win,merge({singleton:true},opts));
  try{win.__fbAudioManagerInstance=m;}catch(e){}
  return m;
}
function getInstance(win){try{return (win||root).__fbAudioManagerInstance||null;}catch(e){return null;}}

root.FreebuffAudioManager={
  version:VERSION,PRIORITY:PRIORITY,CATEGORIES:CATEGORIES.slice(),SUBCATEGORIES:SUBCATEGORIES.slice(),
  DEFAULT_LIMITS:merge({},DEFAULT_LIMITS),DEFAULT_OCCLUSION:merge({},DEFAULT_OCCLUSION),DEFAULT_DUCK:merge({},DEFAULT_DUCK),
  SETTINGS_KEY:SETTINGS_KEY,acquire:acquire,getInstance:getInstance,createManager:createManager,readStoredAudio:readStoredAudio
};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffAudioManager;
})(typeof window!=='undefined'?window:globalThis);

;
/* FB-015 B2 compatibility adapter v1 (runs INSIDE the B2 gameplay window).
 * Injected at B2 iframe load, before the first user gesture, so the manager's
 * shared AudioContext wrapper is already in place when the approved B2 scene,
 * HUD bridge and scientist briefing create their AudioContexts. All of them
 * receive the same shared context (one context per B2 window).
 *
 * The approved B2Acoustics system (distance-gated emitters, wall/door
 * occlusion, room profiles, footsteps, doors) already meets the FB-015 goals
 * for B2 and is kept unchanged as a compatibility adapter consumer. This file
 * only:
 *   - configures B2 coordinate facts (CELL metres per tile, map x/z plane,
 *     solid = get(tx,tz)===0, levelDoors plane crossings) for manager emitters;
 *   - routes B2 graphs through manager buses (B2Acoustics/bridge -> sfx,
 *     scientist briefing -> dialogue through the existing FB-009 creation
 *     hint, future music -> music);
 *   - neutralizes the FB-009 mixer gains (manager owns gains) and forwards
 *     pause suspend/resume;
 *   - exposes B2 legacy acoustic counts for diagnostics.
 * Public: window.FreebuffAudioAdapterB2 = {version, status(), manager()}
 */
(function(win){
'use strict';
if(win.FreebuffAudioAdapterB2&&win.FreebuffAudioAdapterB2.version>=1)return;
var STATE={version:1,ready:false,lastError:null,startedAt:Date.now()};
function logError(where,e){STATE.lastError=where+': '+String(e&&e.message||e);try{console.warn('[FB-015 B2] '+STATE.lastError);}catch(_){}}
var AM=win.FreebuffAudioManager;
if(!AM||typeof AM.acquire!=='function'){
  STATE.lastError='freebuff_audio_manager_v1.js missing';
  win.FreebuffAudioAdapterB2={version:1,status:function(){return STATE;},manager:function(){return null;}};
  return;
}
var CELL=(typeof CELL==='number'&&isFinite(CELL))?CELL:1.4;
function solid(tx,tz){try{return typeof get==='function'?get(tx,tz)===0:false;}catch(e){return false;}}
// B2 levelDoors are plane crossings: (x,z) metres, (dx,dz) plane normal,
// width across the opening, amount 0 closed .. 1 open.
function doorQuery(fromM,toM){
  var res={closed:0,open:0};
  try{
    if(typeof levelDoors==='undefined'||!levelDoors)return res;
    for(var i=0;i<levelDoors.length;i++){
      var D=levelDoors[i];
      var ax=(fromM.x-D.x)*D.dx+(fromM.y-D.z)*D.dz;
      var bx=(toM.x-D.x)*D.dx+(toM.y-D.z)*D.dz;
      if(ax*bx>=0)continue;
      var t=ax/(ax-bx);
      var px=fromM.x+(toM.x-fromM.x)*t,pz=fromM.y+(toM.y-fromM.y)*t;
      var u=-(px-D.x)*D.dz+(pz-D.z)*D.dx;
      if(Math.abs(u)<D.width/2+0.12){
        var amount=Math.max(0,Math.min(1,Number(D.amount)||0));
        var closed=1-amount;
        if(closed>0.03)res.closed+=closed;else res.open+=1;
      }
    }
  }catch(e){logError('doorQuery',e);}
  return res;
}
function doorSignature(){
  try{
    if(typeof levelDoors==='undefined'||!levelDoors)return '0';
    var s='';
    for(var i=0;i<levelDoors.length;i++)s+=Math.round((Number(levelDoors[i].amount)||0)*50)+',';
    return s;
  }catch(e){return '0';}
}
var manager=null;
try{
  manager=AM.acquire(win,{metersPerUnit:CELL,recoveryUi:true,maxCachedAssets:32});
  manager.configure({
    metersPerUnit:CELL,
    occlusionFns:{isSolidTile:solid,doorQuery:doorQuery,doorRevision:doorSignature},
    occlusion:{wallGain:0.19,wallCutoffFactor:0.30,doorGain:0.34,doorCutoffFactor:0.33,doorwayGain:0.94,doorwayCutoffFactor:0.92,minCutoff:220,maxWalls:4,baseCutoff:4500,updateIntervalMs:160},
    limits:{maxOneShots:24,reserveForCritical:4,maxPositionalEmitters:12,maxLoops:36,maxDialogue:1,maxDialogueTotal:2}
  });
  var r=manager.init({autoStart:true});
  STATE.ready=!!(r&&r.ok);
}catch(e){logError('setup',e);STATE.ready=false;}

win.FreebuffAudioAdapterB2={
  version:1,
  manager:function(){return manager;},
  refresh:function(){try{manager&&manager.refreshSettings();}catch(e){}return true;},
  status:function(){
    var ms=null;try{ms=manager?manager.state():null;}catch(e){}
    var legacy=null;
    try{
      if(typeof B2Acoustics!=='undefined'&&B2Acoustics){
        legacy={sources:Array.isArray(B2Acoustics.sources)?B2Acoustics.sources.length:null,profiles:B2Acoustics.profiles&&B2Acoustics.profiles.size?B2Acoustics.profiles.size:null};
      }
    }catch(e){}
    return {version:1,ready:STATE.ready,lastError:STATE.lastError,startedAt:STATE.startedAt,manager:ms,cell:CELL,legacyAcoustics:legacy};
  }
};
})(window);

;
/* FB-014 campaign progress store v1 (D.U.M.B. campaign statistics & achievements).
 *
 * Persistence adapter, separate from the approved FB-008 campaign save
 * (dumb_campaign_save_v1). This key holds ONLY:
 *   campaign      campaign-wide aggregates, completions ledger, restarts
 *   achievements  permanently unlocked achievements (never checkpoint-scoped)
 *   notifications pending achievement notifications (queue)
 *   pending       interrupted completion-report / transition record
 *
 * Storage key: dumb_campaign_fb014_v1
 * Schema: DUMB-PROGRESS, schemaVersion 1
 * Corrupt JSON / schema -> the raw value is copied to <key>_corrupt and safe
 * defaults are returned. A newer schemaVersion puts the store into read-only
 * memory mode so a newer document is never overwritten by older code.
 * A failing campaign save never invalidates this store, and vice versa.
 */
(function(){
'use strict';
if(window.FreebuffStatsStore&&window.FreebuffStatsStore.version>=1)return;
var KEY='dumb_campaign_fb014_v1';
var SCHEMA='DUMB-PROGRESS';
var SCHEMA_VERSION=1;

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function num(v,d){v=Number(v);return isFinite(v)&&v>=0?v:d;}
function int(v,d){v=Number(v);return isFinite(v)&&v>=0?Math.floor(v):d;}
function str(v,d){return typeof v==='string'?v:d;}
function clone(v){try{return JSON.parse(JSON.stringify(v));}catch(e){return null;}}

function defaultCampaign(){return {startedAt:null,difficulty:null,checkpointRestarts:0,completions:{}};}
function defaults(){return {campaign:defaultCampaign(),achievements:{unlocked:{}},notifications:{pending:[]},pending:null};}

function memoryStorage(){
  var m={};
  return {
    getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null;},
    setItem:function(k,v){m[k]=String(v);},
    removeItem:function(k){delete m[k];}
  };
}
function pickStorage(win){
  try{
    var s=win.localStorage;
    if(!s)return null;
    var k='__dumb_fb014_probe__';
    s.setItem(k,'1');s.removeItem(k);
    return s;
  }catch(e){return null;}
}

function sanitizeCampaign(src,warnings){
  var out=defaultCampaign();
  if(!isObj(src)){warnings.push('campaign-default');return out;}
  out.startedAt=src.startedAt===null||src.startedAt===undefined?null:(isFinite(Number(src.startedAt))?Number(src.startedAt):null);
  out.difficulty=src.difficulty==='rookie'||src.difficulty==='veteran'?src.difficulty:null;
  out.checkpointRestarts=int(src.checkpointRestarts,0);
  if(isObj(src.completions)){
    Object.keys(src.completions).forEach(function(sub){
      if(!/^[A-Z][A-Z0-9]{1,4}$/.test(sub))return;
      var c=src.completions[sub];
      if(!isObj(c)||!isObj(c.stats)||!isObj(c.report)){warnings.push('completion-dropped:'+sub);return;}
      out.completions[sub]={completionId:str(c.completionId,'')||('c-'+sub),sublevel:sub,recordedAt:num(c.recordedAt,0),stats:c.stats,report:c.report,commendationIds:Array.isArray(c.commendationIds)?c.commendationIds.filter(function(x){return typeof x==='string';}):[]};
    });
  }else if(src.completions!==undefined){warnings.push('completions-default');}
  return out;
}
function sanitizeAchievements(src,warnings){
  var out={unlocked:{}};
  if(!isObj(src)||!isObj(src.unlocked)){if(src!==undefined)warnings.push('achievements-default');return out;}
  Object.keys(src.unlocked).forEach(function(id){
    if(!/^[a-z0-9][a-z0-9-]{1,47}$/.test(id))return;
    var r=src.unlocked[id];
    if(!isObj(r)||!isFinite(Number(r.unlockedAt))){warnings.push('achievement-dropped:'+id);return;}
    out.unlocked[id]={id:id,unlockedAt:Number(r.unlockedAt),sublevel:str(r.sublevel,null),runId:str(r.runId,null),event:str(r.event,null),difficulty:str(r.difficulty,null)};
  });
  return out;
}
function sanitizePendingNotifications(src,warnings){
  var out={pending:[]};
  if(!isObj(src)||!Array.isArray(src.pending)){if(src!==undefined)warnings.push('notifications-default');return out;}
  src.pending.forEach(function(n){
    if(!isObj(n)||typeof n.achievementId!=='string'||typeof n.title!=='string')return;
    out.pending.push({id:str(n.id,'ntf-'+n.achievementId),achievementId:n.achievementId,title:n.title,at:num(n.at,0)});
  });
  return out;
}
function sanitizePending(src,warnings){
  if(src===null||src===undefined)return null;
  if(!isObj(src)){warnings.push('pending-dropped');return null;}
  if(src.status!=='report'&&src.status!=='continuing'){warnings.push('pending-dropped');return null;}
  if(src.from!=='B1'||src.to!=='B2'){warnings.push('pending-dropped');return null;}
  if(!isObj(src.sourceState)||!isObj(src.run)||!isObj(src.report)){warnings.push('pending-dropped');return null;}
  return {
    id:str(src.id,'fb014-pending'),
    from:src.from,to:src.to,status:src.status,
    createdAt:num(src.createdAt,0),updatedAt:num(src.updatedAt,0),
    sourceState:src.sourceState,run:src.run,report:src.report,
    commendationIds:Array.isArray(src.commendationIds)?src.commendationIds.filter(function(x){return typeof x==='string';}):[]
  };
}

function create(opts){
  opts=opts||{};
  var key=str(opts.key,KEY);
  var storage=opts.storage||pickStorage(opts.window||window);
  var persistent=!!storage;
  if(!storage)storage=memoryStorage();
  var doc=defaults(),loaded=false,readOnly=false,warnings=[],lastError=null,corruptBackup=null,reason=null;

  function backupCorrupt(raw){
    var bk=key+'_corrupt';
    try{storage.setItem(bk,raw);corruptBackup={key:bk,at:Date.now()};return corruptBackup;}
    catch(e){corruptBackup=null;return null;}
  }
  function load(){
    loaded=true;warnings=[];lastError=null;reason=null;corruptBackup=null;readOnly=false;doc=defaults();
    var raw=null;
    try{raw=storage.getItem(key);}catch(e){lastError='read-failed: '+e.message;warnings.push('storage-read-failed');return {ok:false,reason:'storage-read-failed'};}
    if(raw===null||raw===''){reason='fresh';return {ok:true,fresh:true};}
    var parsed=null;
    try{parsed=JSON.parse(raw);}catch(e){parsed=null;}
    if(!isObj(parsed)){backupCorrupt(raw);reason='corrupt-json';warnings.push('corrupt-json');return {ok:false,reason:reason};}
    if(parsed.schema!==SCHEMA||typeof parsed.schemaVersion!=='number'){backupCorrupt(raw);reason='corrupt-schema';warnings.push('corrupt-schema');return {ok:false,reason:reason};}
    if(parsed.schemaVersion>SCHEMA_VERSION){readOnly=true;reason='newer-schema';warnings.push('newer-schema');return {ok:false,reason:reason};}
    doc={
      campaign:sanitizeCampaign(parsed.campaign,warnings),
      achievements:sanitizeAchievements(parsed.achievements,warnings),
      notifications:sanitizePendingNotifications(parsed.notifications,warnings),
      pending:sanitizePending(parsed.pending,warnings)
    };
    doc.schema=SCHEMA;doc.schemaVersion=SCHEMA_VERSION;
    reason=warnings.length?'sanitized':'ok';
    return {ok:true,fresh:false,warnings:warnings.slice()};
  }
  function save(){
    if(readOnly)return {ok:false,reason:'read-only'};
    try{
      doc.schema=SCHEMA;doc.schemaVersion=SCHEMA_VERSION;doc.updatedAt=Date.now();
      storage.setItem(key,JSON.stringify(doc));
      persistent=true;
      return {ok:true};
    }catch(e){lastError='write-failed: '+e.message;return {ok:false,reason:lastError};}
  }
  function get(){return doc;}
  function update(fn){
    var r=null;
    try{r=fn?fn(doc):null;}catch(e){lastError='update-failed: '+e.message;}
    save();
    return r;
  }
  function replace(next){doc=next||defaults();return save();}
  function resetAll(){doc=defaults();warnings=[];corruptBackup=null;readOnly=false;lastError=null;return save();}
  function removeKey(){
    var ok=true;
    try{storage.removeItem(key);}catch(e){ok=false;lastError='remove-failed: '+e.message;}
    doc=defaults();warnings=[];corruptBackup=null;reason='fresh';
    return {ok:ok};
  }
  function raw(){try{return storage.getItem(key);}catch(e){return null;}}
  function status(){
    return {key:key,schema:SCHEMA,version:SCHEMA_VERSION,loaded:loaded,persistent:persistent,readOnly:readOnly,reason:reason,
      warnings:warnings.slice(),corruptBackup:corruptBackup?{key:corruptBackup.key,at:corruptBackup.at}:null,lastError:lastError,
      hasPending:!!doc.pending,pendingStatus:doc.pending?doc.pending.status:null,
      unlockedAchievements:Object.keys(doc.achievements.unlocked).length,completions:Object.keys(doc.campaign.completions).length,
      pendingNotifications:doc.notifications.pending.length};
  }
  function exportDoc(){return clone(doc);}

  load();
  return {version:1,SCHEMA:SCHEMA,SCHEMA_VERSION:SCHEMA_VERSION,key:key,
    load:load,save:save,get:get,update:update,replace:replace,resetAll:resetAll,removeKey:removeKey,raw:raw,status:status,exportDoc:exportDoc,
    backupCorruptKey:function(){return key+'_corrupt';}};
}

window.FreebuffStatsStore={version:1,KEY:KEY,SCHEMA:SCHEMA,SCHEMA_VERSION:SCHEMA_VERSION,create:create,defaults:defaults};
})();

;
/* FB-014 achievement engine v1 (D.U.M.B. achievements).
 *
 * Event-driven achievement registry. Definitions come from a registry file
 * (freebuff_achievement_registry_v1.js) or from register(def):
 *   id            stable unique id (lowercase, digits, hyphen)
 *   title         display title
 *   description   display description
 *   condition     function(event, ctx) -> true when the authoritative event
 *                 satisfies the unlock condition
 *   hidden        optional; locked hidden records never reveal title,
 *                 description or condition
 *   sublevels     optional [..] sublevel restriction
 *   difficulties  optional ['rookie'|'veteran'] restriction
 *   notify        notification eligibility (default true; false = report-only)
 *   progress      optional function(ctx) -> {current,target}
 *   category      optional grouping label
 *
 * Unlocked state and the pending notification queue live in the FB-014
 * progress store (separate from the checkpoint-scoped run statistics and from
 * the approved campaign save). Unlocks are idempotent and timestamped.
 */
(function(){
'use strict';
if(window.FreebuffAchievements&&window.FreebuffAchievements.version>=1)return;
var VERSION=1;
var ID_RE=/^[a-z0-9][a-z0-9-]{1,47}$/;
function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function stampText(ms){
  try{return new Date(ms).toISOString().slice(0,16).replace('T',' ')+'Z';}catch(e){return '';}
}
function validateDef(def){
  if(!isObj(def))throw Error('achievement definition must be an object');
  if(typeof def.id!=='string'||!ID_RE.test(def.id))throw Error('achievement id is invalid: '+String(def.id));
  if(typeof def.title!=='string'||!def.title.trim())throw Error('achievement '+def.id+' needs a title');
  if(typeof def.description!=='string'||!def.description.trim())throw Error('achievement '+def.id+' needs a description');
  if(typeof def.condition!=='function')throw Error('achievement '+def.id+' needs an event condition');
  var sublevels=null,difficulties=null;
  if(def.sublevels!==undefined&&def.sublevels!==null){
    if(!Array.isArray(def.sublevels))throw Error('achievement '+def.id+' sublevels must be an array');
    sublevels=def.sublevels.filter(function(s){return typeof s==='string'&&s;});
  }
  if(def.difficulties!==undefined&&def.difficulties!==null){
    if(!Array.isArray(def.difficulties))throw Error('achievement '+def.id+' difficulties must be an array');
    difficulties=def.difficulties.filter(function(s){return s==='rookie'||s==='veteran';});
  }
  return {id:def.id,title:def.title.trim(),description:def.description.trim(),condition:def.condition,
    hidden:def.hidden===true,notify:def.notify!==false,sublevels:sublevels,difficulties:difficulties,
    progress:typeof def.progress==='function'?def.progress:null,
    category:typeof def.category==='string'?def.category:null,provisional:def.provisional===true};
}

function create(opts){
  opts=opts||{};
  var store=opts.store;
  if(!store)throw Error('FreebuffAchievements.create needs a stats store');
  var now=typeof opts.now==='function'?opts.now:function(){return Date.now();};
  var defs=[],byId={};

  function register(def){
    var d=validateDef(def);
    if(byId[d.id])throw Error('duplicate achievement id: '+d.id);
    defs.push(d);byId[d.id]=d;
    return d;
  }
  function registerMany(arr){
    var out=[];
    (Array.isArray(arr)?arr:[]).forEach(function(def){out.push(register(def));});
    return out;
  }
  function getDef(id){return byId[id]||null;}
  function list(){return defs.slice();}

  function unlockedMap(){
    var doc=store.get();
    return doc&&doc.achievements&&isObj(doc.achievements.unlocked)?doc.achievements.unlocked:{};
  }
  function isUnlocked(id){return !!unlockedMap()[id];}
  function unlockedCount(){return defs.filter(function(d){return isUnlocked(d.id);}).length;}

  function unlock(id,context){
    var def=byId[id];
    if(!def)return {ok:false,reason:'unknown-achievement'};
    context=isObj(context)?context:{};
    var rec=null,newly=false;
    store.update(function(doc){
      if(!isObj(doc.achievements)||!isObj(doc.achievements.unlocked))doc.achievements={unlocked:{}};
      var existing=doc.achievements.unlocked[id];
      if(existing){rec=existing;return;}
      rec={id:id,unlockedAt:now(),
        sublevel:typeof context.sublevel==='string'?context.sublevel:null,
        runId:typeof context.runId==='string'?context.runId:null,
        event:typeof context.event==='string'?context.event:null,
        difficulty:context.difficulty==='rookie'||context.difficulty==='veteran'?context.difficulty:null};
      doc.achievements.unlocked[id]=rec;
      newly=true;
      if(def.notify){
        if(!isObj(doc.notifications)||!Array.isArray(doc.notifications.pending))doc.notifications={pending:[]};
        doc.notifications.pending.push({id:'ntf-'+id+'-'+rec.unlockedAt,achievementId:id,title:def.title,at:rec.unlockedAt});
      }
    });
    return {ok:true,newly:newly,def:def,record:rec,queued:newly&&def.notify,notify:def.notify};
  }

  function eligible(def,event,ctx){
    var sub=event.sublevel||(ctx&&ctx.sublevel)||null;
    if(def.sublevels&&def.sublevels.length&&def.sublevels.indexOf(sub)<0)return false;
    var diff=event.difficulty||(ctx&&ctx.difficulty)||null;
    if(def.difficulties&&def.difficulties.length&&def.difficulties.indexOf(diff)<0)return false;
    try{return def.condition(event,ctx||{})===true;}catch(e){return false;}
  }
  function processEvent(event,ctx){
    var unlocked=[];
    if(!isObj(event)||typeof event.type!=='string')return unlocked;
    ctx=isObj(ctx)?ctx:{};
    defs.forEach(function(def){
      if(isUnlocked(def.id))return;
      if(!eligible(def,event,ctx))return;
      var r=unlock(def.id,{sublevel:event.sublevel||ctx.sublevel,runId:ctx.runId,event:event.type,difficulty:event.difficulty||ctx.difficulty});
      if(r.ok&&r.newly)unlocked.push({id:def.id,title:def.title,description:def.description,notify:def.notify,record:r.record});
    });
    return unlocked;
  }

  // Serializable view model for the Agent Interface ACHIEVEMENTS tab. Hidden
  // locked definitions are masked here so no caller can leak their details.
  function view(ctx){
    ctx=isObj(ctx)?ctx:{};
    var unlocked=unlockedMap();
    var itemsU=[],itemsL=[],unlockedCountN=0;
    defs.forEach(function(def,idx){
      var rec=unlocked[def.id];
      if(rec){
        unlockedCountN++;
        itemsU.push({id:def.id,title:def.title,description:def.description,state:'unlocked',
          unlockedAt:rec.unlockedAt,unlockedAtText:stampText(rec.unlockedAt),category:def.category,progress:null});
        return;
      }
      if(def.hidden){
        itemsL.push({id:'classified-'+(idx+1),title:'CLASSIFIED',description:'Record sealed pending discovery.',state:'classified',hidden:true,progress:null});
        return;
      }
      var prog=null;
      if(def.progress){
        try{
          var p=def.progress(ctx);
          if(p&&isFinite(Number(p.current))&&isFinite(Number(p.target))&&Number(p.target)>0){
            var cur=Math.max(0,Math.min(Number(p.target),Math.floor(Number(p.current))));
            var target=Math.floor(Number(p.target));
            prog={current:cur,target:target,text:cur+' / '+target};
          }
        }catch(e){prog=null;}
      }
      itemsL.push({id:def.id,title:def.title,description:def.description,state:'locked',category:def.category,progress:prog});
    });
    itemsU.sort(function(a,b){return (a.unlockedAt||0)-(b.unlockedAt||0);});
    var sections=[];
    if(itemsU.length)sections.push({key:'unlocked',title:'COMMENDATIONS RECORDED',items:itemsU});
    if(itemsL.length)sections.push({key:'pending',title:'RECORDS PENDING',items:itemsL});
    if(!sections.length)sections.push({key:'empty',title:'COMMENDATIONS',items:[]});
    return {total:defs.length,unlocked:unlockedCountN,sections:sections,
      registry:defs.map(function(d){return {id:d.id,hidden:d.hidden,notify:d.notify};})};
  }
  function status(){
    var unlocked=unlockedMap();
    return {version:VERSION,registrySize:defs.length,unlockedCount:unlockedCount(),
      unlockedIds:Object.keys(unlocked).sort(),ids:defs.map(function(d){return d.id;}),
      hiddenLocked:defs.filter(function(d){return d.hidden&&!unlocked[d.id];}).length};
  }

  return {version:VERSION,register:register,registerMany:registerMany,getDefinition:getDef,list:list,
    isUnlocked:isUnlocked,unlockedCount:unlockedCount,unlockedMap:unlockedMap,unlock:unlock,processEvent:processEvent,
    view:view,status:status};
}

window.FreebuffAchievements={version:VERSION,ID_RE:ID_RE,validateDef:validateDef,create:create,stampText:stampText};
})();

;
/* FB-014 provisional achievement registry v1 (D.U.M.B.).
 *
 * PROVISIONAL SET ONLY - titles, descriptions and unlock conditions are
 * subject to Ray's creative approval. Every condition uses an authoritative
 * gameplay event emitted by the FB-014 adapters; none unlocks from room load,
 * elapsed time or synthetic data.
 *
 *   the-descent     sublevel.completed (B1 -> B2)   report-only commendation
 *   field-research  terminal.accessed (research)     notification
 *   eyes-open       b1.clue.code-found (B1)          notification
 *   first-contact   hostile.defeated (player-combat) notification
 *
 * Future definitions may add hidden, sublevels, difficulties, progress and
 * notify:false (see freebuff_achievement_engine_v1.js header).
 */
(function(){
'use strict';
if(window.FreebuffAchievementRegistry&&window.FreebuffAchievementRegistry.version>=1)return;
window.FreebuffAchievementRegistry={
  version:1,
  fb:'FB-014',
  provisional:true,
  definitions:[
    {id:'the-descent',title:'THE DESCENT',category:'campaign-progression',hidden:false,notify:false,provisional:true,
      description:'Successfully complete B1 and begin the descent toward B2.',
      condition:function(ev){return ev.type==='sublevel.completed'&&ev.sublevel==='B1'&&ev.to==='B2';}},
    {id:'field-research',title:'FIELD RESEARCH',category:'exploration',hidden:false,notify:true,provisional:true,
      description:'Access an actual research terminal.',
      condition:function(ev){return ev.type==='terminal.accessed'&&ev.category==='research'&&typeof ev.terminalId==='string'&&ev.terminalId.length>0;}},
    {id:'eyes-open',title:'EYES OPEN',category:'exploration',hidden:false,notify:true,provisional:true,
      description:'Discover the B1 elevator access code through its intended environmental clue.',
      condition:function(ev){return ev.type==='b1.clue.code-found'&&ev.sublevel==='B1';}},
    {id:'first-contact',title:'FIRST CONTACT',category:'combat',hidden:false,notify:true,provisional:true,
      description:'Defeat the first hostile entity through ordinary player-controlled combat.',
      condition:function(ev){return ev.type==='hostile.defeated'&&ev.source==='player-combat'&&ev.creditPlayer!==false&&ev.scripted!==true&&typeof ev.entityId==='string'&&ev.entityId.length>0;}}
  ]
};
})();

;
/* FB-014B classified dossier closing sequence - procedural sound module v2 (D.U.M.B.).
 *
 * Same procedural sounds as FB-014A v1, re-timed for the corrected paper pickup
 * and insertion sequence (lift, flap opening, report sliding into the envelope
 * pocket, flap closing, string, stamp).
 *
 * All sounds are generated in the browser with the Web Audio API (noise and
 * sine bursts). No audio files are added and no music or fanfare is played.
 * Every call schedules the complete restrained physical sound set for the
 * ~3.5 s close sequence at fixed offsets so the sounds stay synchronised with
 * the CSS animation stages:
 *
 *   0.01 s  paper lift / rustle      (Stage A pickup 0.00-0.40 s)
 *   0.40 s  cardboard flap opening   (Stage B 0.40-0.70 s)
 *   0.80 s  paper sliding into the envelope pocket (Stage C 0.80-1.50 s)
 *   1.50 s  cardboard flap closing   (Stage D 1.50-1.90 s)
 *   1.78 s  soft flap settle tap
 *   1.92 s  string movement          (Stage E 1.90-2.60 s)
 *   2.26 s  string tightening
 *   2.63 s  rubber-stamp impact      (Stage F 2.61-2.91 s) - authoritative low thump
 *   ~2.97 s last sound ends (Stage F is silent; the campaign transition starts
 *           only after 3.5 s, so the report audio never overlaps the elevator
 *           transition or the next-sublevel arrival).
 *
 * Volume: reads the approved Agent Interface settings key
 * dumb_agent_settings_v1 (audio.master * audio.sfx, clamped 0..1). Missing or
 * corrupt settings fall back to 1. The module never writes storage.
 *
 * Public: window.FreebuffDossierAudio
 *   playClosing() -> {ok, volume, plays, durationMs, soundEndMs, scheduled}
 *   stop()        -> silences the current sequence (used when a report is
 *                    abandoned/dismissed mid-animation)
 *   volume()      -> {master, sfx, volume}
 *   status()      -> {plays, lastPlay, volume, active}
 */
(function(){
'use strict';
if(window.FreebuffDossierAudio&&window.FreebuffDossierAudio.version>=2)return;
var VERSION=2;
var SETTINGS_KEY='dumb_agent_settings_v1';
var TOTAL_MS=3500;
var SOUND_END_MS=2970;
var ctx=null,master=null,noiseBuf=null,plays=0,lastPlay=null;

function perfNow(){try{return (window.performance&&performance.now)?performance.now():Date.now();}catch(e){return Date.now();}}
function clamp01(v){v=Number(v);if(!isFinite(v))return 1;return v<0?0:(v>1?1:v);}
function readVolume(){
  var m=1,s=1;
  try{
    var raw=window.localStorage?localStorage.getItem(SETTINGS_KEY):null;
    if(raw){
      var d=JSON.parse(raw);
      if(d&&d.audio){
        if(typeof d.audio.master==='number')m=d.audio.master;
        if(typeof d.audio.sfx==='number')s=d.audio.sfx;
      }
    }
  }catch(e){}
  m=clamp01(m);s=clamp01(s);
  return {master:m,sfx:s,volume:m*s};
}
function ensure(){
  try{
    if(!ctx){
      var AC=window.AudioContext||window.webkitAudioContext;
      if(!AC)return null;
      ctx=new AC();
      master=ctx.createGain();
      master.gain.value=1;
      master.connect(ctx.destination);
    }
    if(ctx.state==='suspended'&&typeof ctx.resume==='function'){
      var p=ctx.resume();
      if(p&&typeof p.catch==='function')p.catch(function(){});
    }
    if(!noiseBuf){
      var len=Math.floor(ctx.sampleRate*1.6);
      var b=ctx.createBuffer(1,len,ctx.sampleRate);
      var ch=b.getChannelData(0);
      var seed=987654321;
      for(var i=0;i<len;i++){seed=(seed*1664525+1013904223)>>>0;ch[i]=(seed/4294967296)*2-1;}
      noiseBuf=b;
    }
    return ctx;
  }catch(e){return null;}
}
function noise(c,t,dur,type,freq,q,peak,att,freqEnd){
  try{
    var s=c.createBufferSource();s.buffer=noiseBuf;s.loop=true;
    var f=c.createBiquadFilter();f.type=type||'bandpass';
    f.frequency.setValueAtTime(Math.max(20,freq||1000),t);
    if(freqEnd)f.frequency.exponentialRampToValueAtTime(Math.max(20,freqEnd),t+dur);
    f.Q.value=q||0.8;
    var g=c.createGain();
    g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(Math.max(0.0001,peak),t+Math.max(0.002,att||0.02));
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    s.connect(f);f.connect(g);g.connect(master);
    s.start(t,0.05);s.stop(t+dur+0.04);
  }catch(e){}
}
function tone(c,t,dur,f0,f1,peak,att){
  try{
    var o=c.createOscillator();o.type='sine';
    o.frequency.setValueAtTime(Math.max(20,f0),t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);
    var g=c.createGain();
    g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(Math.max(0.0001,peak),t+Math.max(0.004,att||0.008));
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    o.connect(g);g.connect(master);
    o.start(t);o.stop(t+dur+0.04);
  }catch(e){}
}
function playClosing(){
  var v=readVolume();
  var startedAt=perfNow();
  plays++;
  var c=ensure();
  if(!c||v.volume<=0.0005){
    lastPlay={at:Date.now(),startedAt:startedAt,ok:false,reason:(!c?'no-audio-context':'muted'),volume:v.volume,plays:plays,scheduled:[],durationMs:TOTAL_MS,soundEndMs:SOUND_END_MS};
    return {ok:false,volume:v.volume,plays:plays,durationMs:TOTAL_MS,soundEndMs:SOUND_END_MS,scheduled:[]};
  }
  var t0=c.currentTime+0.03;
  var V=v.volume;
  var scheduled=[];
  function add(name,atMs,durMs,fn){
    try{
      master.gain.cancelScheduledValues(t0);
      master.gain.setValueAtTime(V,t0);
    }catch(e){}
    fn(c,t0+atMs/1000,durMs/1000,V);
    scheduled.push({name:name,atMs:atMs,durMs:durMs,endMs:atMs+durMs});
  }
  // Stage A - paper lift and rustle
  add('paper-lift',10,420,function(c,t,d,V){
    noise(c,t,d,'bandpass',1500,0.7,0.16*V,0.07);
    noise(c,t+80/1000,Math.max(0.1,d-0.08),'highpass',3600,0.6,0.045*V,0.05);
  });
  // Stage B - flap opens, paper slides into the pocket
  add('flap-open',400,300,function(c,t,d,V){
    noise(c,t,d,'lowpass',420,0.9,0.10*V,0.05,170);
  });
  add('paper-slide',800,680,function(c,t,d,V){
    noise(c,t,d,'bandpass',900,1.1,0.14*V,0.09,520);
    noise(c,t+0.13,d-0.16,'bandpass',1500,1.4,0.065*V,0.08,1000);
  });
  // Stage C - flap closes and settles
  add('flap-close',1500,360,function(c,t,d,V){
    noise(c,t,d,'lowpass',720,0.9,0.13*V,0.06,220);
  });
  add('flap-tap',1780,160,function(c,t,d,V){
    tone(c,t,d,150,82,0.16*V,0.012);
    noise(c,t,0.05,'lowpass',900,0.8,0.05*V,0.005);
  });
  // Stage D - string movement and tightening
  add('string-move',1920,300,function(c,t,d,V){
    noise(c,t,d,'bandpass',2400,2.6,0.055*V,0.08,3000);
  });
  add('string-tighten',2260,300,function(c,t,d,V){
    noise(c,t,d,'bandpass',1700,2.2,0.075*V,0.05,3800);
  });
  // Stage E - authoritative rubber-stamp impact
  add('stamp-thump',2630,340,function(c,t,d,V){
    tone(c,t,d,62,36,0.62*V,0.008);
    tone(c,t,d*0.5,110,58,0.20*V,0.006);
  });
  add('stamp-body',2630,100,function(c,t,d,V){
    noise(c,t,d,'lowpass',260,0.7,0.40*V,0.004);
  });
  add('stamp-click',2630,25,function(c,t,d,V){
    noise(c,t,d,'bandpass',1750,1.5,0.10*V,0.003);
  });
  lastPlay={at:Date.now(),startedAt:startedAt,ok:true,volume:v.volume,master:v.master,sfx:v.sfx,plays:plays,durationMs:TOTAL_MS,soundEndMs:SOUND_END_MS,scheduled:scheduled.slice()};
  return {ok:true,volume:v.volume,plays:plays,durationMs:TOTAL_MS,soundEndMs:SOUND_END_MS,scheduled:scheduled.slice()};
}
function stop(){
  try{
    if(ctx&&master){
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0.0001,ctx.currentTime,0.02);
    }
  }catch(e){}
}
window.FreebuffDossierAudio={version:VERSION,
  playClosing:playClosing,stop:stop,volume:readVolume,
  status:function(){return {version:VERSION,plays:plays,lastPlay:lastPlay?JSON.parse(JSON.stringify(lastPlay)):null,volume:readVolume(),active:!!ctx};},
  SETTINGS_KEY:SETTINGS_KEY,DURATION_MS:TOTAL_MS,SOUND_END_MS:SOUND_END_MS};
})();

;
/* FB-014B classified dossier report renderer v2 (D.U.M.B.).
 *
 * FB-014A dossier presentation with the corrected paper pickup and insertion
 * illusion: the report is lifted off the envelope, the flap opens to expose a
 * dark interior/mouth, the report aligns above the mouth with its bottom edge
 * first, and it slides down behind the envelope's front cardboard panel (real
 * occlusion, no animated crop). Flap closure, string fastening, CLASSIFIED
 * stamp, final hold and fade are unchanged. See FB-014B_PAPER_INSERTION.md.
 *
 * Physical presentation for the approved FB-014 sublevel completion report:
 * an overhead view of a dark wooden desk, a worn manila document envelope with
 * a real folding flap, two circular string fasteners, and an off-white typed
 * Special Agent report resting on top. The report stays stationary until the
 * player selects CONTINUE; CONTINUE then plays one continuous ~3.5 s filing
 * sequence (paper pickup, insertion into the envelope, flap closure, string
 * fastening in a figure-eight, distressed red CLASSIFIED stamp, short hold)
 * before calling the caller's onContinue (the approved campaign transition).
 *
 * Display-only module with the same public contract as FB-014's
 * FreebuffReportRenderer v1 so the approved page v7 orchestrator, persistence
 * and recovery code run unchanged:
 *
 *   show(report,{recovered,onContinue})  render the dossier (dynamic data only)
 *   hide(immediate)                      fade out (after onContinue) / hide now
 *   isVisible(), isSynthetic(), state(), element(), triggerContinue(),
 *   unmountNow(), fmtElapsed(), META
 *
 * report: {reportId, synthetic, sublevel, sublevelTitle, status:'COMPLETE',
 *          stats:{elapsedMs, hostilesDefeated, survivorsAssisted, terminalsAccessed},
 *          commendations:[{id,title}], next:{id,title}|null, recovered:false}
 *
 * Behaviour kept from FB-014:
 *   - no statistics are computed here; only the four approved visible counters
 *     and earned commendations are rendered (no grades/scores/percentages)
 *   - synthetic previews keep the permanent "SYNTHETIC PREVIEW" marker
 *   - recovered reports keep the RECOVERED REPORT note (.fb014-recovered)
 *   - CONTINUE accepts one activation per report; during the closing sequence
 *     the button is disabled, gameplay input stays blocked, duplicate sounds
 *     are not started, and onContinue runs exactly once, after the animation.
 *     The animation never writes saves or advances progression itself.
 *   - timers pause while the document is hidden (backgrounded) and resume.
 *   - no animation runs while the dossier is stationary or hidden.
 */
(function(){
'use strict';
if(window.FreebuffReportRenderer&&window.FreebuffReportRenderer.fb014a>=2)return;
var VERSION=2;
var ANIM_MS=3500;
var STAGE_INSERT_MS=800;
var STAGE_C_MS=1500;
var FONT='"Courier New",Courier,ui-monospace,Menlo,Consolas,monospace';
var META={department:'DEPARTMENT OF DEFENSE',division:'RESEARCH ACTIVITIES DIVISION',classification:'CLASSIFIED // RESTRICTED ACCESS',
  title:'SPECIAL AGENT REPORT',subtitle:'(OPERATIONAL)',agent:'FRANK IRONS',date:'OCTOBER 17, 1997',status:'COMPLETE'};
var NOISE='url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27140%27 height=%27140%27%3E%3Cfilter id=%27n%27%3E%3CfeTurbulence type=%27fractalNoise%27 baseFrequency=%270.85%27 numOctaves=%272%27 stitchTiles=%27stitch%27/%3E%3CfeColorMatrix values=%270 0 0 0 0.28 0 0 0 0 0.2 0 0 0 0 0.1 0 0 0 0.6 0%27/%3E%3C/filter%3E%3Crect width=%27140%27 height=%27140%27 filter=%27url(%23n)%27/%3E%3C/svg%3E")';

function esc(v){return String(v===null||v===undefined?'':v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function pad2(n){return n<10?'0'+n:String(n);}
function fmtElapsed(ms){
  ms=Number(ms);if(!isFinite(ms)||ms<0)ms=0;
  var total=Math.floor(ms/1000),h=Math.floor(total/3600),m=Math.floor(total/60)%60,s=total%60;
  return h>0?h+':'+pad2(m)+':'+pad2(s):pad2(m)+':'+pad2(s);
}
function fmtCount(v){
  v=Number(v);if(!isFinite(v)||v<0)v=0;
  return String(Math.floor(v));
}
function perfNow(){try{return (window.performance&&performance.now)?performance.now():Date.now();}catch(e){return Date.now();}}

function sealSvg(){
  return '<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20.4" fill="none" stroke="currentColor" stroke-width="1.7"/>'+
    '<circle cx="22" cy="22" r="16.6" fill="none" stroke="currentColor" stroke-width=".8"/>'+
    '<circle cx="22" cy="22" r="12.4" fill="none" stroke="currentColor" stroke-width=".6" stroke-dasharray="1.6 1.4"/>'+
    '<path d="M22 11.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="currentColor"/></svg>';
}
function stampSvg(){
  return '<svg viewBox="0 0 400 120" preserveAspectRatio="xMidYMid meet" aria-hidden="true">'+
    '<defs><filter id="fb014StampRough" x="-8%" y="-15%" width="116%" height="130%">'+
    '<feTurbulence type="fractalNoise" baseFrequency="0.055 0.085" numOctaves="2" seed="7" result="warp"/>'+
    '<feDisplacementMap in="SourceGraphic" in2="warp" scale="4.2" xChannelSelector="R" yChannelSelector="G" result="dis"/>'+
    '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="grain"/>'+
    '<feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 2.3 -0.72" result="mask"/>'+
    '<feComposite in="dis" in2="mask" operator="in"/></filter></defs>'+
    '<g filter="url(#fb014StampRough)" fill="none" stroke="#9b2019" stroke-width="7">'+
    '<rect x="16" y="20" width="368" height="80" rx="6"/><rect x="29" y="32" width="342" height="56" rx="3" stroke-width="2.4"/></g>'+
    '<g filter="url(#fb014StampRough)" fill="#9b2019">'+
    '<text x="200" y="78" text-anchor="middle" font-family="&#39;Courier New&#39;,Courier,monospace" font-weight="900" font-size="50" letter-spacing="4.5">CLASSIFIED</text></g>'+
    '</svg>';
}

function cssText(){
  var fs='var(--fb014-fs)';
  var L=[];
  L.push('#fb014Report{--fb014-fs:clamp(8.8px,2.78dvh,11.8px);--fb014-noise:'+NOISE+';position:fixed;inset:0;z-index:44;overflow:hidden;background:#0a0705;color:#2b251c;font-family:'+FONT+';font-size:'+fs+';line-height:1.16;letter-spacing:.02em;opacity:0;transition:opacity .5s ease-out;touch-action:none;box-sizing:border-box;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}');
  L.push('#fb014Report *{box-sizing:border-box}');
  L.push('#fb014Report[hidden]{display:none!important}');
  L.push('#fb014Report.fb014-visible{opacity:1}');
  L.push('#fb014Report.fb014-leaving{opacity:0;transition:opacity .24s linear;pointer-events:none}');
  // ---- desk ----
  L.push('.fb014-desk{position:fixed;inset:0;overflow:hidden;background-color:#22160e;background-image:radial-gradient(120% 100% at 50% 42%,rgba(128,88,52,.40) 0%,rgba(40,24,14,0) 62%),repeating-linear-gradient(92deg,rgba(0,0,0,.24) 0 2px,rgba(62,38,20,.20) 2px 7px,rgba(0,0,0,.08) 7px 12px,rgba(72,46,24,.15) 12px 19px),linear-gradient(180deg,#33200f 0%,#24160c 55%,#170e08 100%)}');
  L.push('.fb014-desk::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:'+NOISE+';opacity:.4;mix-blend-mode:overlay}');
  L.push('.fb014-desk::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(92% 82% at 50% 48%,rgba(0,0,0,0) 44%,rgba(0,0,0,.64) 100%),linear-gradient(180deg,rgba(0,0,0,.38),rgba(0,0,0,0) 18%,rgba(0,0,0,0) 80%,rgba(0,0,0,.46))}');
  L.push('.fb014-prop{position:absolute;pointer-events:none}');
  L.push('.fb014-prop-mug{left:max(1.5%,calc(env(safe-area-inset-left,0px) + 1%));top:2.5%;width:12vmin;height:13vmin;min-width:52px;min-height:56px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 50%,#0d0906 0 50%,#584838 52% 58%,#8a7863 59% 66%,#4a3c2e 67% 74%,#251c15 75% 100%);box-shadow:0 .8vmin 2vmin rgba(0,0,0,.6),inset 0 0 2.4vmin rgba(0,0,0,.8);filter:blur(.4px);opacity:.82}');
  L.push('.fb014-prop-mug span{font-size:1.45vmin;font-weight:bold;letter-spacing:.14em;color:#b8b3a5;opacity:.6;transform:rotate(-8deg)}');
  L.push('.fb014-prop-photo{right:max(1%,calc(env(safe-area-inset-right,0px) + .5%));bottom:2.5%;width:13vmin;height:10vmin;min-width:56px;min-height:44px;background:linear-gradient(160deg,#cfc7b2,#a3987f);transform:rotate(7deg);box-shadow:0 .6vmin 1.6vmin rgba(0,0,0,.6);filter:blur(.5px);opacity:.68}');
  L.push('.fb014-prop-photo::after{content:"";position:absolute;left:10%;right:10%;top:10%;bottom:24%;background:linear-gradient(140deg,#4a4034,#2a221a 60%,#5a4c38)}');
  // ---- scene + envelope ----
  L.push('.fb014-sheet{position:absolute;top:env(safe-area-inset-top,0px);right:env(safe-area-inset-right,0px);bottom:env(safe-area-inset-bottom,0px);left:env(safe-area-inset-left,0px);overflow:hidden;display:flex;align-items:center;justify-content:center}');
  L.push('.fb014-env{--env-ty:3dvh;--zone-top:6%;--flap-h:25%;--mouth-y:var(--flap-h);--mouth-c:25cqh;--cam-s:.60;--eye-up-c:13.4cqw;--eye-dn-c:23.0cqw;--lift-y:-5cqh;--lift-z:72px;--lift-rz:-1.6deg;--lift-rx:6deg;--align-rx:30deg;--paper-align-ty:calc(var(--mouth-c) - 99.5cqh);--paper-inside-ty:calc(var(--mouth-c) + .5cqh);position:relative;container-type:size;height:min(80dvh,50vw);aspect-ratio:1.58;transform:translateY(var(--env-ty));perspective:900px}');
  L.push('@media (orientation:portrait){#fb014Report{--fb014-fs:clamp(9.5px,1.4dvh,11.5px)}.fb014-env{--env-ty:1.4dvh;--flap-h:17.5%;--mouth-c:17.5cqh;--cam-s:.80;--eye-up-c:17.3cqw;--eye-dn-c:26.9cqw;height:auto;width:92vw;aspect-ratio:0.783}.fb014-prop{display:none}.fb014-head{gap:calc(var(--fb014-fs) * .35)}.fb014-seal{width:1.9em;height:1.9em}.fb014-dod{font-size:.8em}.fb014-div{font-size:.66em}.fb014-title{font-size:.8em}.fb014-subtitle{font-size:.66em}.fb014-idrow{font-size:.86em}}');
  L.push('@media (orientation:landscape) and (max-width:620px){.fb014-prop{display:none}}');
  L.push('.fb014-env-back{position:absolute;inset:0;z-index:1;border-radius:.9cqw;background:linear-gradient(160deg,#a98143,#94703a);box-shadow:inset 0 0 0 1px rgba(70,46,16,.6),0 .6cqw 1.6cqw rgba(0,0,0,.55)}');
  L.push('.fb014-interior{position:absolute;left:0;right:0;top:0;height:var(--mouth-y);z-index:3;border-radius:.9cqw .9cqw 0 0;opacity:0;pointer-events:none;background:linear-gradient(180deg,#5c4420 0%,#2c2011 7%,#181008 30%,#0d0905 70%,#070503 100%);box-shadow:inset 0 1.1cqw 2.2cqw rgba(0,0,0,.85),inset 0 -.35cqw .7cqw rgba(0,0,0,.7),inset 0 0 0 1px rgba(70,46,16,.55)}');
  L.push('.fb014-frontface{position:absolute;inset:0;z-index:2;border-radius:.9cqw;overflow:hidden;background-color:#c99c55;background-image:linear-gradient(158deg,#d6ac63 0%,#c99b52 46%,#ba8a45 100%);box-shadow:inset 0 0 0 1px rgba(88,58,20,.6),inset 0 0 6cqw rgba(78,50,16,.34),0 .5cqw 1.4cqw rgba(0,0,0,.42)}');
  L.push('.fb014-frontface::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:'+NOISE+';opacity:.6;mix-blend-mode:multiply}');
  L.push('.fb014-frontface::after{content:"";position:absolute;left:0;right:0;top:14%;height:1px;background:rgba(74,48,16,.55);box-shadow:0 1px 0 rgba(255,238,196,.26),0 -.6cqw .9cqw rgba(72,46,14,.16)}');
  L.push('.fb014-env-cover{z-index:6;pointer-events:none;visibility:hidden;clip-path:inset(var(--mouth-y) 0 0 0);-webkit-clip-path:inset(var(--mouth-y) 0 0 0)}');
  L.push('.fb014-sheet.fb014-stage-insert .fb014-env-cover{visibility:visible}');
  L.push('.fb014-mouth{position:absolute;left:0;right:0;top:calc(var(--mouth-y) - .1cqh);height:.55cqh;z-index:6;pointer-events:none;visibility:hidden;border-radius:.2cqw;background:linear-gradient(180deg,rgba(255,240,204,.62) 0%,rgba(214,172,99,.5) 45%,rgba(70,46,16,.55) 100%);box-shadow:0 -.4cqh .9cqh rgba(18,11,4,.5)}');
  L.push('.fb014-sheet.fb014-stage-insert .fb014-mouth{visibility:visible}');
  // eyelets (brass washers with dark hole)
  L.push('.fb014-eyelet{position:absolute;left:calc(50% - 2.45cqw);width:4.9cqw;height:4.9cqw;border-radius:50%;z-index:3;background:radial-gradient(circle at 38% 32%,#dcc391 0%,#a88246 34%,#6f5126 62%,#3a2a12 82%,#1a1208 100%);box-shadow:0 0 0 .26cqw rgba(44,30,12,.78),inset 0 0 0 .36cqw rgba(34,24,10,.55),0 .22cqw .3cqw rgba(0,0,0,.5)}');
  L.push('.fb014-eyelet::after{content:"";position:absolute;left:50%;top:50%;width:2.1cqw;height:2.1cqw;margin:-1.05cqw 0 0 -1.05cqw;border-radius:50%;background:radial-gradient(circle at 45% 40%,#2a2118,#0c0906 70%);box-shadow:inset 0 .1cqw .18cqw rgba(0,0,0,.9),0 0 0 .16cqw rgba(90,66,30,.6)}');
  L.push('.fb014-eyelet-body{top:calc(var(--eye-dn-c) - 2.45cqw)}');
  L.push('.fb014-eyelet-flap{top:calc(var(--eye-up-c) - 2.45cqw)}');
  // flap
  L.push('.fb014-flap{position:absolute;left:0;top:0;width:100%;height:var(--flap-h);z-index:4;transform-origin:50% 0;transform:rotateX(0deg)}');
  L.push('.fb014-flap-face{position:absolute;inset:0;border-radius:0 0 1.3cqw 1.3cqw;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(88,58,20,.6),inset 0 0 3.4cqw rgba(78,50,16,.3)}');
  L.push('.fb014-flap-outer{background-color:#d1a45b;background-image:linear-gradient(180deg,#d9b067 0%,#ca9c53 58%,#bb8c46 100%);box-shadow:inset 0 0 0 1px rgba(88,58,20,.6),inset 0 -.8cqw 1cqw -.5cqw rgba(60,40,12,.5),0 .4cqw .9cqw rgba(0,0,0,.45)}');
  L.push('.fb014-flap-inner{opacity:0;background-color:#bf9350;background-image:linear-gradient(180deg,#c6974e 0%,#b2843f 100%);box-shadow:inset 0 0 0 1px rgba(88,58,20,.6),0 .9cqw 1.4cqw rgba(0,0,0,.4)}');
  L.push('.fb014-flap-face::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:'+NOISE+';opacity:.55;mix-blend-mode:multiply}');
  L.push('.fb014-env-print{position:absolute;left:8%;top:18%;display:flex;flex-direction:column;gap:.1em;font-size:.68em;font-weight:bold;line-height:1.22;letter-spacing:.045em;color:#4a3418}');
  // strings
  L.push('.fb014-string{position:absolute;left:35%;top:var(--zone-top);width:30cqw;height:30cqw;z-index:8;overflow:visible;pointer-events:none;visibility:hidden;filter:drop-shadow(0 .12cqw .14cqw rgba(0,0,0,.55))}');
  L.push('.fb014-str-loose{transform-box:view-box;transform-origin:50px 64px;opacity:0}');
  L.push('.fb014-str-loose path{fill:none;stroke:#e4d2a6;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}');
  L.push('.fb014-str-tie,.fb014-str-slack{fill:none;stroke:#e8d8b0;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;opacity:0;stroke-dasharray:1;stroke-dashoffset:1}');
  L.push('.fb014-str-tie2{stroke:#d6c398}');
  L.push('.fb014-str-slack{transform-box:view-box;transform-origin:50px 50px}');
  L.push('.fb014-sheet.fb014-closing .fb014-string{visibility:visible}');
  // stamp
  L.push('.fb014-stamp{position:absolute;left:7.5%;right:7.5%;top:39.5%;height:29%;z-index:9;pointer-events:none;opacity:0;transform:rotate(-7.4deg) scale(1);mix-blend-mode:multiply}');
  L.push('.fb014-stamp svg{display:block;width:100%;height:100%}');
  // paper
  L.push('.fb014-paperclip{position:absolute;left:-60cqw;right:-60cqw;top:-120cqh;bottom:0;z-index:5;overflow:hidden;pointer-events:none;perspective:900px;perspective-origin:50% 77.27%}');
  L.push('.fb014-paper{position:absolute;left:50%;bottom:2.5cqh;width:87cqw;height:94.5cqh;margin-left:-43.5cqw;display:flex;flex-direction:column;overflow:hidden;pointer-events:auto;padding:calc('+fs+' * .43) calc('+fs+' * .95) calc('+fs+' * .32);background-color:#eae2cc;color:#2b251c;background-image:radial-gradient(120% 90% at 50% 40%,rgba(255,252,240,.55) 0%,rgba(255,252,240,0) 55%),linear-gradient(180deg,#ece5d1 0%,#e6ddc4 100%);box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 .25cqw .5cqw rgba(0,0,0,.45),0 1.3cqw 2.4cqw rgba(0,0,0,.42);transform-origin:50% 100%}');
  L.push('.fb014-paper::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:'+NOISE+';opacity:.34;mix-blend-mode:multiply;z-index:0}');
  L.push('.fb014-paper::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(100% 90% at 50% 50%,rgba(96,66,22,0) 62%,rgba(96,66,22,.22) 100%);z-index:0}');
  L.push('.fb014-scroll{position:relative;z-index:1;flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;transform-origin:50% 50%}');
  L.push('.fb014-banner{display:block;margin:0 0 calc('+fs+' * .26);padding:calc('+fs+' * .12) calc('+fs+' * .4);border:1.5px solid #6b4a12;background:#f2e2a8;color:#5a2b08;text-align:center;font-weight:bold;letter-spacing:.08em;font-size:.8em;line-height:1.3}');
  L.push('.fb014-recovered{margin:0 0 calc('+fs+' * .16);padding:calc('+fs+' * .1) calc('+fs+' * .4);border:1px dashed #8a2a1e;color:#7a2418;font-weight:bold;letter-spacing:.01em;font-size:.78em;line-height:1.25}');
  L.push('.fb014-recovered[hidden]{display:none}');
  L.push('.fb014-head{display:flex;align-items:flex-start;gap:calc('+fs+' * .5)}');
  L.push('.fb014-seal{flex:none;width:2.25em;height:2.25em;color:#2b251c;margin-top:-.1em}.fb014-seal svg{display:block;width:100%;height:100%}');
  L.push('.fb014-head-l{flex:1;min-width:0;display:flex;flex-direction:column;gap:.04em}');
  L.push('.fb014-dod{font-weight:bold;letter-spacing:.055em;font-size:.98em;line-height:1.15}');
  L.push('.fb014-div{font-weight:bold;letter-spacing:.05em;font-size:.82em;line-height:1.15}');
  L.push('.fb014-head-r{flex:none;text-align:right;display:flex;flex-direction:column;gap:.04em}');
  L.push('.fb014-title{margin:0;font-weight:bold;letter-spacing:.045em;font-size:.94em;line-height:1.15;color:#2b251c}');
  L.push('.fb014-subtitle{font-weight:bold;letter-spacing:.05em;font-size:.82em;line-height:1.15}');
  L.push('.fb014-rule{height:0;border-top:1.5px solid #2b251c;margin:calc('+fs+' * .22) 0 calc('+fs+' * .16)}');
  L.push('.fb014-rule-short{height:0;border-top:1px solid rgba(43,37,28,.62);margin:calc('+fs+' * .08) 0 calc('+fs+' * .16)}');
  L.push('.fb014-idrow{display:flex;justify-content:space-between;gap:.6em;flex-wrap:wrap;font-weight:bold;letter-spacing:.03em;font-size:.94em}');
  L.push('.fb014-subj{margin-top:calc('+fs+' * .14)}');
  L.push('.fb014-sublevel{font-weight:bold;font-size:1.2em;letter-spacing:.035em;line-height:1.16}');
  L.push('.fb014-room{font-weight:bold;letter-spacing:.03em;font-size:.94em;line-height:1.2}');
  L.push('.fb014-status{font-weight:bold;letter-spacing:.03em;font-size:.94em;line-height:1.2}');
  L.push('.fb014-status mark{background:#a9c06a;color:#1d2a0f;padding:0 .32em;border-radius:1px}');
  L.push('.fb014-sec{margin-top:calc('+fs+' * .24)}');
  L.push('.fb014-sec h2{margin:0;font-size:.96em;font-weight:bold;letter-spacing:.055em}');
  L.push('.fb014-stats{margin:0}');
  L.push('.fb014-stat{display:flex;align-items:baseline;gap:.4em;line-height:1.18}');
  L.push('.fb014-stat dt{flex:none;letter-spacing:.03em;font-size:.94em;font-weight:bold}');
  L.push('.fb014-dots{flex:1;min-width:.8em;border-bottom:1px dotted rgba(43,37,28,.6);transform:translateY(-.24em)}');
  L.push('.fb014-stat dd{flex:none;margin:0;font-weight:bold;text-align:right;min-width:4.4ch;font-variant-numeric:tabular-nums;letter-spacing:.04em}');
  L.push('.fb014-comm{list-style:none;margin:0;padding:0}');
  L.push('.fb014-comm li{display:flex;align-items:baseline;gap:.5em;font-weight:bold;letter-spacing:.03em;line-height:1.18}');
  L.push('.fb014-commark{color:#2b251c;font-size:.72em;flex:none}');
  L.push('.fb014-comm-none{font-weight:bold;letter-spacing:.05em;color:#5f5540;font-size:.9em}');
  L.push('.fb014-foot{position:relative;z-index:1;flex:none;display:flex;align-items:center;justify-content:space-between;gap:calc('+fs+' * .8);margin-top:calc('+fs+' * .2);padding-top:calc('+fs+' * .24);border-top:1.5px solid #2b251c}');
  L.push('.fb014-next{min-width:0;display:flex;flex-direction:column;gap:.06em}');
  L.push('.fb014-nextlabel{font-size:.8em;font-weight:bold;letter-spacing:.055em}');
  L.push('.fb014-nextval{font-weight:bold;letter-spacing:.03em;font-size:.96em;overflow-wrap:anywhere}');
  L.push('.fb014-continue{flex:none;min-width:8.6em;min-height:44px;padding:0 .8em;border:1.5px solid #2b2418;border-radius:2px;background:#2b2418;color:#ece0b8;font-family:inherit;font-size:.94em;font-weight:bold;line-height:1;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;touch-action:manipulation;box-shadow:inset 0 0 0 1px rgba(236,224,184,.22),0 .1em 0 rgba(40,26,8,.4)}');
  L.push('.fb014-continue::before{content:"[ "}.fb014-continue::after{content:" ]"}');
  L.push('.fb014-continue:active{background:#4a3a1c;color:#fff3cc}');
  L.push('.fb014-continue:focus-visible{outline:1.5px solid #6b4a12;outline-offset:2px}');
  L.push('.fb014-continue[disabled]{opacity:.68;cursor:default}');
  // ---- closing sequence animations (single 3.5 s timeline, fixed offsets) ----
  // FB-014B timeline: A pickup 0-.40 | B flap opens + report aligns above the mouth .40-.80
  // | C report slides behind the front panel .80-1.50 | D flap closes 1.50-1.90
  // | E string 1.90-2.60 | F stamp 2.61-2.91 | hold to 3.50
  L.push('.fb014-sheet.fb014-stage-c .fb014-flap{z-index:7}');
  L.push('.fb014-sheet.fb014-closing .fb014-env{animation:fbEnvCam 1.5s linear 0s forwards,fbEnvThud .3s linear 2.61s forwards}');
  L.push('@keyframes fbEnvCam{0%{transform:translateY(var(--env-ty)) scale(1)}30%{transform:translateY(var(--env-ty)) scale(var(--cam-s))}53.3%{transform:translateY(var(--env-ty)) scale(var(--cam-s))}100%{transform:translateY(var(--env-ty)) scale(1)}}');
  L.push('@keyframes fbEnvThud{0%{transform:translateY(var(--env-ty)) scale(1,1)}18%{transform:translateY(calc(var(--env-ty) + 1.5px)) scale(.995,.988)}55%{transform:translateY(calc(var(--env-ty) - .5px)) scale(1.002,1.003)}100%{transform:translateY(var(--env-ty)) scale(1,1)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-interior{animation:fbInterior 1.5s linear .40s forwards}');
  L.push('@keyframes fbInterior{0%{opacity:0}8%{opacity:1}90%{opacity:1}100%{opacity:0}}');
  L.push('.fb014-sheet.fb014-closing .fb014-paper{animation:fbPaperA .40s cubic-bezier(.22,.6,.3,1) 0s forwards,fbPaperAlign .38s cubic-bezier(.45,.05,.35,1) .42s forwards,fbPaperInsert .70s cubic-bezier(.42,.02,.58,.98) .80s forwards,fbPaperShadow 1.5s linear 0s forwards}');
  L.push('@keyframes fbPaperA{0%{transform:none}100%{transform:translateY(var(--lift-y)) translateZ(var(--lift-z)) rotateZ(var(--lift-rz)) rotateX(var(--lift-rx))}}');
  L.push('@keyframes fbPaperAlign{0%{transform:translateY(var(--lift-y)) translateZ(var(--lift-z)) rotateZ(var(--lift-rz)) rotateX(var(--lift-rx))}100%{transform:translateY(var(--paper-align-ty)) translateZ(0px) rotateZ(0deg) rotateX(var(--align-rx))}}');
  L.push('@keyframes fbPaperInsert{0%{transform:translateY(var(--paper-align-ty)) translateZ(0px) rotateZ(0deg) rotateX(var(--align-rx))}100%{transform:translateY(var(--paper-inside-ty)) translateZ(0px) rotateZ(0deg) rotateX(0deg)}}');
  L.push('@keyframes fbPaperShadow{0%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 .25cqw .5cqw rgba(0,0,0,.45),0 1.3cqw 2.4cqw rgba(0,0,0,.42)}27%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 3cqh 3.6cqh rgba(0,0,0,.62),0 1.2cqh 1.8cqh rgba(0,0,0,.42)}53%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 3cqh 3.6cqh rgba(0,0,0,.62),0 1.2cqh 1.8cqh rgba(0,0,0,.42)}66%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 1.2cqh 1.6cqh rgba(0,0,0,.4),0 .5cqh .8cqh rgba(0,0,0,.3)}100%{box-shadow:0 0 0 1px rgba(120,100,60,.35) inset,0 0 2.6cqw rgba(120,86,36,.32) inset,0 0 0 rgba(0,0,0,0),0 0 0 rgba(0,0,0,0)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-scroll{animation:fbPaperFlex .40s ease-out 0s forwards}');
  L.push('@keyframes fbPaperFlex{0%{transform:none}45%{transform:skewY(.7deg) skewX(-.45deg)}100%{transform:none}}');
  L.push('.fb014-sheet.fb014-closing .fb014-flap{animation:fbFlapOpen .30s linear .40s forwards,fbFlapClose .40s linear 1.50s forwards}');
  L.push('@keyframes fbFlapOpen{0%{transform:rotateX(0deg)}100%{transform:rotateX(112deg)}}');
  L.push('@keyframes fbFlapClose{0%{transform:rotateX(112deg)}82%{transform:rotateX(-2.5deg)}92%{transform:rotateX(.6deg)}100%{transform:rotateX(0deg)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-flap-outer{animation:fbFlapOuter 1.5s linear .40s forwards}');
  L.push('@keyframes fbFlapOuter{0%,15.9%{opacity:1}16.1%,77.4%{opacity:0}77.6%,100%{opacity:1}}');
  L.push('.fb014-sheet.fb014-closing .fb014-flap-inner{animation:fbFlapInner 1.5s linear .40s forwards}');
  L.push('@keyframes fbFlapInner{0%,15.9%{opacity:0}16.1%,77.4%{opacity:1}77.6%,100%{opacity:0}}');
  L.push('.fb014-sheet.fb014-closing .fb014-str-loose{animation:fbStrLoose .96s linear 1.21s forwards}');
  L.push('@keyframes fbStrLoose{0%{opacity:0;transform:rotate(0deg) scale(1)}5%{opacity:1;transform:rotate(0deg) scale(1)}72%{opacity:1;transform:rotate(0deg) scale(1)}90%{opacity:1;transform:rotate(-150deg) scale(.58)}100%{opacity:0;transform:rotate(-170deg) scale(.5)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-str-tie1{animation:fbTie1 .46s cubic-bezier(.3,.08,.4,1) 2.07s forwards}');
  L.push('@keyframes fbTie1{0%{opacity:1;stroke-dashoffset:1}100%{opacity:1;stroke-dashoffset:0}}');
  L.push('.fb014-sheet.fb014-closing .fb014-str-tie2{animation:fbTie2 .42s cubic-bezier(.3,.08,.4,1) 2.16s forwards}');
  L.push('@keyframes fbTie2{0%{opacity:1;stroke-dashoffset:1}100%{opacity:1;stroke-dashoffset:0}}');
  L.push('.fb014-sheet.fb014-closing .fb014-str-slack{animation:fbSlack .4s linear 2.17s forwards}');
  L.push('@keyframes fbSlack{0%{opacity:0;stroke-dashoffset:1;transform:scale(1)}30%{opacity:1;stroke-dashoffset:0;transform:scale(1)}55%{opacity:1;stroke-dashoffset:0;transform:scale(1)}100%{opacity:0;stroke-dashoffset:0;transform:scale(.18)}}');
  L.push('.fb014-sheet.fb014-closing .fb014-stamp{animation:fbStamp .3s cubic-bezier(.2,.9,.3,1) 2.61s forwards}');
  L.push('@keyframes fbStamp{0%{opacity:0;transform:rotate(-11deg) scale(1.55)}45%{opacity:.96;transform:rotate(-7.4deg) scale(.955)}70%{opacity:.95;transform:rotate(-7.4deg) scale(1.018)}100%{opacity:.94;transform:rotate(-7.4deg) scale(1)}}');
  return L.join('\n');
}
function addStyle(){
  if(document.getElementById('fb014-dossier-style'))return;
  var s=document.createElement('style');s.id='fb014-dossier-style';s.textContent=cssText();
  (document.head||document.documentElement).appendChild(s);
}

function create(opts){
  opts=opts||{};
  addStyle();
  var mount=opts.mount||document.getElementById('fb014Report');
  if(!mount){mount=document.createElement('div');mount.id='fb014Report';mount.hidden=true;document.body.appendChild(mount);}
  var state={visible:false,phase:'hidden',synthetic:false,reportId:null,recovered:false,onContinue:null,busy:false,
    activations:0,closingStartedAt:null,closingEndedAt:null,lastClosingMs:null,lastReport:null};
  var hideTimer=0,showTimer=0,stageTimer=0,insertTimer=0,finishTimer=0;
  var finishRemaining=0,finishStartedAt=0,visBound=false;

  function clearTimers(){
    if(hideTimer){clearTimeout(hideTimer);hideTimer=0;}
    if(showTimer){clearTimeout(showTimer);showTimer=0;}
    if(stageTimer){clearTimeout(stageTimer);stageTimer=0;}
    if(insertTimer){clearTimeout(insertTimer);insertTimer=0;}
    if(finishTimer){clearTimeout(finishTimer);finishTimer=0;}
    finishRemaining=0;
  }
  function onVisibility(){
    if(state.phase!=='closing')return;
    try{
      if(document.hidden){
        if(finishTimer){
          clearTimeout(finishTimer);finishTimer=0;
          finishRemaining=Math.max(0,finishRemaining-(perfNow()-finishStartedAt));
        }
      }else if(!finishTimer){
        runFinishTimer();
      }
    }catch(e){}
  }
  function bindVisibility(){
    if(visBound)return;visBound=true;
    try{document.addEventListener('visibilitychange',onVisibility);}catch(e){}
  }
  function sheetEl(){return mount.querySelector('.fb014-sheet');}

  function html(report){
    var stats=(report&&report.stats)||{};
    var comm=Array.isArray(report&&report.commendations)?report.commendations:[];
    var next=report&&report.next&&report.next.title?report.next:null;
    var nextLabel=next?((typeof next.id==='string'&&next.id?esc(next.id)+' \u2014 ':'')+esc(String(next.title).toUpperCase())):'AWAITING ORDERS';
    var h='';
    h+='<div class="fb014-desk" aria-hidden="true"><div class="fb014-prop fb014-prop-mug"><span>D.U.M.B.</span></div><div class="fb014-prop fb014-prop-photo"></div></div>';
    h+='<div class="fb014-sheet">';
    h+='<div class="fb014-env">';
    h+='<div class="fb014-env-back" aria-hidden="true"></div>';
    h+='<div class="fb014-interior" aria-hidden="true"></div>';
    h+='<div class="fb014-frontface fb014-env-front" aria-hidden="true"><span class="fb014-eyelet fb014-eyelet-body"></span></div>';
    h+='<div class="fb014-frontface fb014-env-cover" aria-hidden="true"><span class="fb014-eyelet fb014-eyelet-body"></span></div>';
    h+='<div class="fb014-mouth" aria-hidden="true"></div>';
    h+='<div class="fb014-flap" aria-hidden="true">';
    h+='<div class="fb014-flap-face fb014-flap-outer"><div class="fb014-env-print"><span>DEPARTMENT OF DEFENSE</span><span>RESEARCH ACTIVITIES DIVISION</span></div><span class="fb014-eyelet fb014-eyelet-flap"></span></div>';
    h+='<div class="fb014-flap-face fb014-flap-inner"><span class="fb014-eyelet fb014-eyelet-flap"></span></div>';
    h+='</div>';
    h+='<svg class="fb014-string" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">';
    h+='<g class="fb014-str-loose"><path d="M50 64 C 55.5 74, 63.5 84.5, 58.5 96.5"/></g>';
    h+='<path class="fb014-str-slack" pathLength="1" d="M50 50 C 63 52.5, 73 61, 69 75"/>';
    h+='<path class="fb014-str-tie fb014-str-tie2" pathLength="1" d="M50 78 C 33 78, 32.5 57, 47 50 C 32.5 43, 33 18, 50 18 C 67 18, 67.5 43, 53 50 C 67.5 57, 67 78, 50 78"/>';
    h+='<path class="fb014-str-tie fb014-str-tie1" pathLength="1" d="M50 75.5 C 36.5 75.5, 36 58.5, 50 52 C 36 45.5, 36.5 20.5, 50 20.5 C 63.5 20.5, 64 45.5, 50 52 C 64 58.5, 63.5 75.5, 50 75.5"/>';
    h+='</svg>';
    h+='<div class="fb014-stamp" aria-hidden="true">'+stampSvg()+'</div>';
    h+='<div class="fb014-paperclip"><div class="fb014-paper fb014-doc" id="fb014Paper">';
    h+='<div class="fb014-scroll">';
    if(report.synthetic)h+='<div class="fb014-banner" id="fb014SynthBanner" role="note">SYNTHETIC PREVIEW \u2014 NOT GAMEPLAY DATA</div>';
    h+='<div class="fb014-recovered" id="fb014RecoveredNote" role="note"'+(report.recovered?'':' hidden')+'>RECOVERED REPORT \u2014 THE PREVIOUS TRANSITION WAS INTERRUPTED. SELECT CONTINUE TO RESUME THE DESCENT.</div>';
    h+='<div class="fb014-head">';
    h+='<div class="fb014-seal" aria-hidden="true">'+sealSvg()+'</div>';
    h+='<div class="fb014-head-l"><div class="fb014-dod">'+esc(META.department)+'</div><div class="fb014-div">'+esc(META.division)+'</div></div>';
    h+='<div class="fb014-head-r"><h1 class="fb014-title" id="fb014ReportTitle">'+esc(META.title)+'</h1><div class="fb014-subtitle">'+esc(META.subtitle)+'</div></div>';
    h+='</div>';
    h+='<div class="fb014-rule"></div>';
    h+='<div class="fb014-idrow"><span>AGENT: '+esc(META.agent)+'</span><span>DATE: '+esc(META.date)+'</span></div>';
    h+='<div class="fb014-subj">';
    h+='<div class="fb014-sublevel" id="fb014Sublevel">SUBLEVEL '+esc(report.sublevel)+'</div>';
    h+='<div class="fb014-room" id="fb014Room">'+esc(String(report.sublevelTitle||'').toUpperCase())+'</div>';
    h+='<div class="fb014-status" id="fb014Status">STATUS: <mark>'+esc(report.status||META.status)+'</mark></div>';
    h+='</div>';
    h+='<section class="fb014-sec" aria-labelledby="fb014SummaryHead"><h2 id="fb014SummaryHead">OPERATIONAL SUMMARY</h2><div class="fb014-rule-short"></div>';
    h+='<dl class="fb014-stats">';
    h+='<div class="fb014-stat" data-stat="elapsed"><dt>ELAPSED TIME</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Elapsed">'+esc(fmtElapsed(stats.elapsedMs))+'</dd></div>';
    h+='<div class="fb014-stat" data-stat="hostiles"><dt>HOSTILE ENTITIES DEFEATED</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Hostiles">'+esc(fmtCount(stats.hostilesDefeated))+'</dd></div>';
    h+='<div class="fb014-stat" data-stat="survivors"><dt>SURVIVORS ASSISTED</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Survivors">'+esc(fmtCount(stats.survivorsAssisted))+'</dd></div>';
    h+='<div class="fb014-stat" data-stat="terminals"><dt>TERMINALS ACCESSED</dt><span class="fb014-dots" aria-hidden="true"></span><dd id="fb014Terminals">'+esc(fmtCount(stats.terminalsAccessed))+'</dd></div>';
    h+='</dl></section>';
    h+='<section class="fb014-sec" aria-labelledby="fb014CommHead"><h2 id="fb014CommHead">PERSONNEL COMMENDATIONS</h2><div class="fb014-rule-short"></div>';
    if(comm.length){
      h+='<ul class="fb014-comm" id="fb014Commendations">';
      comm.forEach(function(c){h+='<li data-achievement-id="'+esc(c.id)+'"><span class="fb014-commark" aria-hidden="true">&#9632;</span><span>'+esc(String(c.title||'').toUpperCase())+'</span></li>';});
      h+='</ul>';
    }else{
      h+='<div class="fb014-comm-none" id="fb014Commendations">NO ENTRIES</div>';
    }
    h+='</section>';
    h+='</div>'; // scroll
    h+='<footer class="fb014-foot">';
    h+='<div class="fb014-next"><span class="fb014-nextlabel">NEXT ASSIGNMENT</span><span class="fb014-nextval" id="fb014Next">'+nextLabel+'</span></div>';
    h+='<button type="button" class="fb014-continue" id="fb014Continue">'+esc(String(report.actionLabel||'CONTINUE').toUpperCase())+'</button>';
    h+='</footer>';
    h+='</div></div>'; // paper, paperclip
    h+='</div></div>'; // env, sheet
    return h;
  }

  // ---- closing sequence -----------------------------------------------------
  function runFinishTimer(){
    if(finishTimer)clearTimeout(finishTimer);
    finishStartedAt=perfNow();
    finishTimer=setTimeout(function(){finishTimer=0;finishClosing();},Math.max(0,finishRemaining));
  }
  function startClosing(){
    if(!state.visible||state.phase!=='shown'||state.busy)return false;
    state.busy=true;state.activations++;
    var btn=mount.querySelector('#fb014Continue');
    if(btn)btn.disabled=true;
    state.phase='closing';state.closingStartedAt=perfNow();state.closingEndedAt=null;
    mount.setAttribute('data-phase','closing');
    var sheet=sheetEl();if(sheet)sheet.classList.add('fb014-closing');
    bindVisibility();
    try{
      if(window.FreebuffDossierAudio&&typeof window.FreebuffDossierAudio.playClosing==='function')window.FreebuffDossierAudio.playClosing();
    }catch(e){}
    insertTimer=setTimeout(function(){insertTimer=0;if(state.phase==='closing'){var s=sheetEl();if(s)s.classList.add('fb014-stage-insert');}},STAGE_INSERT_MS);
    stageTimer=setTimeout(function(){stageTimer=0;if(state.phase==='closing'){var s=sheetEl();if(s)s.classList.add('fb014-stage-c');}},STAGE_C_MS);
    finishRemaining=ANIM_MS;
    runFinishTimer();
    return true;
  }
  function finishClosing(){
    if(finishTimer){clearTimeout(finishTimer);finishTimer=0;}
    if(state.phase!=='closing')return;
    if(stageTimer){clearTimeout(stageTimer);stageTimer=0;}
    var sheet=sheetEl();if(sheet)sheet.classList.add('fb014-stage-insert','fb014-stage-c');
    state.phase='closed';state.closingEndedAt=perfNow();
    try{state.lastClosingMs=Math.round(state.closingEndedAt-state.closingStartedAt);}catch(e){}
    mount.setAttribute('data-phase','closed');
    var fn=state.onContinue;state.onContinue=null;
    var res=null;
    if(typeof fn==='function'){
      try{res=fn();}catch(err){res=false;}
    }
    if(res===false&&state.phase==='closed')restoreShown(fn);
  }
  function restoreShown(retryFn){
    clearTimers();
    state.phase='shown';state.busy=false;state.onContinue=typeof retryFn==='function'?retryFn:null;
    mount.setAttribute('data-phase','shown');
    var sheet=sheetEl();if(sheet)sheet.classList.remove('fb014-closing','fb014-stage-c','fb014-stage-insert');
    var btn=mount.querySelector('#fb014Continue');if(btn)btn.disabled=false;
  }
  function trigger(){
    if(!state.visible||state.busy||state.phase!=='shown')return false;
    return startClosing();
  }

  function onKey(e){
    if(!state.visible)return;
    if(e.key==='Enter'&&document.activeElement&&document.activeElement.id==='fb014Continue'){e.preventDefault();trigger();return;}
    e.stopPropagation();
  }
  function onClick(e){
    if(!state.visible)return;
    e.stopPropagation();
    var btn=e.target&&e.target.closest?e.target.closest('#fb014Continue'):null;
    if(btn){e.preventDefault();trigger();}
  }
  function block(e){if(state.visible)e.stopPropagation();}
  mount.addEventListener('click',onClick);
  ['pointerdown','pointerup','touchstart','touchend','mousedown','mouseup','contextmenu','wheel'].forEach(function(ev){mount.addEventListener(ev,block);});
  mount.addEventListener('keydown',onKey);

  function exitStageFullscreen(){
    try{
      var fs=document.fullscreenElement||document.webkitFullscreenElement||null;
      if(!fs||mount.contains(fs))return;
      var fn=document.exitFullscreen||document.webkitExitFullscreen;
      if(typeof fn==='function'){
        var p=fn.call(document);
        if(p&&typeof p.catch==='function')p.catch(function(){});
      }
    }catch(e){}
  }
  function show(report,o){
    o=o||{};
    if(!report||typeof report!=='object')throw Error('report required');
    exitStageFullscreen();
    clearTimers();
    try{if(window.FreebuffDossierAudio&&typeof window.FreebuffDossierAudio.stop==='function')window.FreebuffDossierAudio.stop();}catch(e){}
    var synthetic=report.synthetic===true||o.synthetic===true;
    var rep=Object.assign({},report,{synthetic:synthetic,recovered:!!(report.recovered||o.recovered),actionLabel:report.actionLabel||'CONTINUE'});
    state.synthetic=synthetic;state.reportId=rep.reportId||null;state.recovered=rep.recovered;
    state.onContinue=typeof o.onContinue==='function'?o.onContinue:null;state.busy=false;state.activations=0;
    state.closingStartedAt=null;state.closingEndedAt=null;state.lastReport=rep;
    mount.innerHTML=html(rep);
    mount.dataset.synthetic=String(synthetic);
    mount.setAttribute('data-report-id',rep.reportId||'');
    mount.setAttribute('data-phase','shown');
    mount.hidden=false;
    mount.classList.remove('fb014-visible','fb014-leaving');
    void mount.offsetWidth;
    state.visible=true;state.phase='shown';
    showTimer=setTimeout(function(){showTimer=0;if(state.visible&&state.phase==='shown')mount.classList.add('fb014-visible');},20);
    var btn=mount.querySelector('#fb014Continue');
    if(btn){try{btn.focus({preventScroll:true});}catch(e){}}
    return {ok:true,state:stateStatus()};
  }
  function hide(immediate){
    if(!state.visible&&state.phase!=='leaving'){mount.hidden=true;return false;}
    clearTimers();
    if(immediate){
      try{if(window.FreebuffDossierAudio&&typeof window.FreebuffDossierAudio.stop==='function')window.FreebuffDossierAudio.stop();}catch(e){}
    }
    state.visible=false;state.phase='leaving';state.busy=true;
    mount.setAttribute('data-phase','leaving');
    var btn=mount.querySelector('#fb014Continue');if(btn)btn.disabled=true;
    mount.classList.remove('fb014-visible');mount.classList.add('fb014-leaving');
    if(immediate){
      mount.hidden=true;mount.classList.remove('fb014-leaving');mount.setAttribute('data-phase','hidden');
      state.phase='hidden';state.onContinue=null;
      return true;
    }
    hideTimer=setTimeout(function(){
      hideTimer=0;
      mount.hidden=true;mount.classList.remove('fb014-leaving');mount.setAttribute('data-phase','hidden');
      var sheet=sheetEl();if(sheet)sheet.classList.remove('fb014-closing','fb014-stage-c','fb014-stage-insert');
      state.phase='hidden';state.onContinue=null;
    },260);
    return true;
  }
  function stateStatus(){
    var btn=mount.querySelector('#fb014Continue');
    var sheet=sheetEl();
    return {visible:state.visible,phase:state.phase,synthetic:state.synthetic,reportId:state.reportId,recovered:state.recovered,
      busy:state.busy,continueDisabled:!!(btn&&btn.disabled),mounted:!mount.hidden,
      closing:state.phase==='closing',closed:state.phase==='closed',animating:state.phase==='closing',
      animationMs:ANIM_MS,activations:state.activations,
      closingStartedAt:state.closingStartedAt,closingEndedAt:state.closingEndedAt,lastClosingMs:state.lastClosingMs,
      stageClass:sheet?sheet.className:''};
  }
  function unmountNow(){
    clearTimers();
    try{if(window.FreebuffDossierAudio&&typeof window.FreebuffDossierAudio.stop==='function')window.FreebuffDossierAudio.stop();}catch(e){}
    state.visible=false;state.phase='hidden';state.busy=false;state.onContinue=null;
    mount.hidden=true;mount.innerHTML='';
  }

  return {version:VERSION,fb014a:2,fb014b:1,show:show,hide:hide,isVisible:function(){return state.visible;},isSynthetic:function(){return state.synthetic;},
    state:stateStatus,element:function(){return mount;},triggerContinue:trigger,unmountNow:unmountNow,fmtElapsed:fmtElapsed,META:META,
    ANIMATION_MS:ANIM_MS};
}

window.FreebuffDossierRenderer={version:VERSION,fb014a:2,fb014b:1,create:create,fmtElapsed:fmtElapsed,META:META,ANIMATION_MS:ANIM_MS};
// Approved page v7 expects FreebuffReportRenderer. Only claim that name when the
// FB-014 v1 renderer is not already loaded on the page.
if(!window.FreebuffReportRenderer){window.FreebuffReportRenderer=window.FreebuffDossierRenderer;}
})();

;window.startAgentSystems=function(veteran){
window.FREEBUFF_MAP_MODE=veteran?'veteran':'rookie';
if(!veteran){
/* FB-007 Freebuff reusable Rookie Agent map engine v3.
 * Builds on the FB-006 engine (freebuff_map_v2.js) without changing it.
 * FB-007 fix: corridor discovery. FB-006 only marked the single cell under the
 * player, so walking the centre of a 2-cell-wide corridor left the far wall
 * undiscovered. v3 also marks the corridor cross-section at the player's
 * position (perpendicular to travel, limited to the same corridor region),
 * so both walls of the explored portion appear. Rooms still reveal their full
 * perimeter on entry. Closed doors, connectors, rooms and other regions are
 * never sampled, and branch cells beyond the corridor cross-section stay
 * hidden. Rendering, input, pause and event bindings are unchanged from v2.
 * Floor geometry and story/event bindings are supplied by a floor adapter
 * (freebuff_b2_map_v3.js). */
(function(){
'use strict';
if(window.FreebuffMap)return;
const STYLE_ID='freebuff-map-style-v2',PREF_KEY='freebuff_map_prefs_v1';
// FB-006: medium-small stays the default, but every size is now large enough
// to read on a phone in landscape (about 128 px at 844 x 390 CSS pixels).
const SIZE_RATIO={small:.036,medium:.05,large:.07};
const MINIMAP_SPAN=18; // world metres shown across the minimap
// FB-007: how far each side of the travel line is sampled, in cells. A value
// just over 1 reaches the opposite cell of a 2-cell-wide corridor from any
// position inside the player's own cell, and never further.
const CORRIDOR_CROSS_REACH=1.08;
const COL={
  fillRoom:'rgba(128,186,138,.19)',fillRoute:'rgba(116,172,126,.16)',
  fillRoomFull:'rgba(124,178,134,.18)',fillRouteFull:'rgba(112,164,122,.14)',
  line:'rgba(168,226,172,.96)',lineFull:'rgba(158,212,162,.94)',
  lineHalo:'rgba(2,9,5,.62)',
  doorUnknown:'#b7c6b9',doorOpen:'#a6ff92',doorLocked:'#ff8070',
  amber:'#ffc967',amberDim:'rgba(255,201,103,.55)',white:'#ffffff',
  grid:'rgba(120,170,126,.055)',bg:'#07110c',text:'rgba(199,230,200,.86)'
};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const easeOut=x=>1-(1-x)*(1-x);
function loadPrefs(){
  try{const p=JSON.parse(localStorage.getItem(PREF_KEY)||'{}');
    return {size:SIZE_RATIO[p.size]?p.size:'medium',hideMinimap:!!p.hideMinimap};
  }catch(e){return {size:'medium',hideMinimap:false}}
}
function savePrefs(p){try{localStorage.setItem(PREF_KEY,JSON.stringify(p))}catch(e){}}
function addStyle(doc,id,css){
  if(doc.getElementById(id))return;
  const s=doc.createElement('style');s.id=id;s.textContent=css;doc.head.append(s);
}
const CSS=`
.fbmap-minimap{position:fixed;clip-path:inset(0 round 8px);z-index:8;display:block;background:transparent;border:0;padding:0;margin:0;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent;pointer-events:auto}
.fbmap-compact{position:fixed;z-index:8;display:none;align-items:center;justify-content:center;gap:5px;min-width:46px;height:30px;padding:0 9px;border:1px solid rgba(137,180,139,.55);border-radius:2px;background:rgba(7,17,12,.52);color:#a9cca9;font:bold 10px/1 monospace;letter-spacing:.12em;text-shadow:0 0 4px rgba(157,255,138,.25);touch-action:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
.fbmap-compact::before{content:"";width:9px;height:9px;border:1px solid currentColor;transform:rotate(45deg);opacity:.9}
.fbmap-suppressed{opacity:.42}
.fbmap-full{position:fixed;inset:0;z-index:60;display:none;flex-direction:column;background:radial-gradient(ellipse at 50% 46%,#0b1b12 0%,#07110c 62%,#040906 100%);color:#bcd7bd;font-family:monospace;touch-action:none;-webkit-user-select:none;user-select:none}
.fbmap-full[data-open="true"]{display:flex}
.fbmap-full::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.16;background:repeating-linear-gradient(0deg,rgba(170,220,176,.20) 0px,rgba(170,220,176,.20) 1px,transparent 1px,transparent 3px);mix-blend-mode:screen}
.fbmap-top{position:relative;z-index:1;display:flex;align-items:center;gap:12px;padding:max(8px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) 6px max(12px,env(safe-area-inset-left,0px));border-bottom:1px solid rgba(137,180,139,.28);flex:none}
.fbmap-title{display:flex;flex-direction:column;gap:2px;min-width:0}
.fbmap-sig{font:bold 13px/1.1 monospace;letter-spacing:.14em;color:#b9ffc0;text-shadow:0 0 7px rgba(157,255,138,.28);white-space:nowrap}
.fbmap-sub{font:9px/1.1 monospace;letter-spacing:.16em;color:rgba(154,190,156,.76);white-space:nowrap}
.fbmap-loc{flex:1;min-width:0;text-align:center;font:bold 11px/1.2 monospace;letter-spacing:.08em;color:#d7e8d2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fbmap-close{flex:none;min-height:34px;padding:0 12px;border:1px solid rgba(157,255,138,.55);background:rgba(22,44,29,.72);color:#d9ffd6;font:bold 11px/1 monospace;letter-spacing:.1em;border-radius:2px;touch-action:none;cursor:pointer}
.fbmap-close:active{background:#b9ffc0;color:#0a170e}
.fbmap-body{position:relative;flex:1;min-height:0;z-index:1}
.fbmap-full-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.fbmap-bottom{position:relative;z-index:1;display:flex;align-items:center;gap:10px 18px;flex-wrap:wrap;padding:7px max(12px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));border-top:1px solid rgba(137,180,139,.28);background:rgba(4,10,7,.55);flex:none}
.fbmap-legend{display:flex;align-items:center;gap:6px 13px;flex-wrap:wrap;flex:1;min-width:220px;font:9px/1.35 monospace;letter-spacing:.04em;color:rgba(185,214,186,.86)}
.fbmap-leg{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.fbmap-sw{display:inline-block;width:10px;height:10px;flex:none}
.fbmap-sw.room{border:1px solid rgba(145,190,148,.9);background:rgba(116,162,124,.22)}
.fbmap-sw.door{height:3px;width:13px;background:#9ba99d}
.fbmap-sw.door.open{background:#9dff8a;box-shadow:0 0 4px rgba(157,255,138,.75)}
.fbmap-sw.door.locked{background:#ff7764}
.fbmap-sw.elev{border:1px solid #ffc15c;background:rgba(255,193,92,.12)}
.fbmap-sw.poi{width:8px;height:8px;border:1px solid #ffc15c;background:rgba(255,193,92,.16);transform:rotate(45deg);margin:0 3px}
.fbmap-sw.done{width:8px;height:8px;border:1px solid rgba(255,193,92,.55);background:rgba(255,193,92,.06);transform:rotate(45deg);margin:0 3px}
.fbmap-sw.you{width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-bottom:8px solid #f4fff1}
.fbmap-sw.dot{width:6px;height:6px;border-radius:50%;background:#9ba99d}
.fbmap-sw.dot.open{background:#9dff8a}
.fbmap-sw.dot.locked{background:#ff7764}
.fbmap-settings{display:flex;align-items:center;gap:4px;flex-wrap:wrap;font:9px/1 monospace;letter-spacing:.06em;color:rgba(170,201,172,.82)}
.fbmap-settings button{min-height:28px;padding:0 8px;border:1px solid rgba(137,180,139,.34);background:rgba(10,24,16,.72);color:#b7d3b7;font:bold 9px/1 monospace;letter-spacing:.07em;border-radius:2px;touch-action:none;cursor:pointer}
.fbmap-settings button[data-active="true"]{border-color:#9dff8a;color:#dcffd8;background:rgba(34,68,44,.8);box-shadow:0 0 6px rgba(157,255,138,.18)}
.fbmap-settings button:active{background:#b9ffc0;color:#0a170e}
.fbmap-legend,.fbmap-settings{pointer-events:none}
.fbmap-legend *,.fbmap-settings *{pointer-events:none}
.fbmap-settings button{pointer-events:auto}
@media(orientation:portrait),(max-width:540px){
 .fbmap-top{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"title close" "loc loc";gap:4px 8px;padding-top:max(7px,env(safe-area-inset-top,0px))}
 .fbmap-title{grid-area:title}
 .fbmap-sig{font-size:11px}
 .fbmap-sub{font-size:8px}
 .fbmap-loc{grid-area:loc;text-align:left;font-size:10px;padding-top:2px}
 .fbmap-close{grid-area:close;min-height:32px;padding:0 9px;font-size:10px}
 .fbmap-bottom{flex-direction:column;align-items:stretch;gap:7px;padding-top:6px}
 .fbmap-legend{flex:none;width:100%;font-size:8px;gap:4px 9px;min-width:0}
 .fbmap-settings{width:100%;font-size:8px;justify-content:flex-start}
 .fbmap-settings button{min-height:26px;padding:0 6px;font-size:8px}
}
`;
const readyStates=new WeakMap();
function createEngine(cfg){
  const win=cfg.window||window,doc=win.document;
  const W=cfg.width,H=cfg.height,CELL=cfg.cellSize;
  const zoneAt=cfg.zoneAt, zoneKind=cfg.zoneKind, zoneLabel=cfg.zoneLabel;
  const isConnector=id=>id&&zoneKind(id)==='connector';
  const inBounds=(x,z)=>x>=0&&z>=0&&x<W&&z<H;
  const cellsKey=(x,z)=>z*W+x;
  // ---- static floor geometry / connected regions -------------------------
  const regionOfCell=new Int16Array(W*H);regionOfCell.fill(-1);
  const regions=[];
  for(let z=0;z<H;z++)for(let x=0;x<W;x++){
    const id=zoneAt(x,z);if(!id||regionOfCell[cellsKey(x,z)]>=0)continue;
    const index=regions.length,queue=[[x,z]],cells=[];regionOfCell[cellsKey(x,z)]=index;
    for(let qi=0;qi<queue.length;qi++){
      const [cx,cz]=queue[qi];cells.push(cellsKey(cx,cz));
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=cx+dx,nz=cz+dz;if(!inBounds(nx,nz))continue;
        const k=cellsKey(nx,nz);if(regionOfCell[k]>=0||zoneAt(nx,nz)!==id)continue;
        regionOfCell[k]=index;queue.push([nx,nz]);
      }
    }
    let x0=W,z0=H,x1=0,z1=0;for(const k of cells){const cx=k%W,cz=(k-cx)/W;if(cx<x0)x0=cx;if(cz<z0)z0=cz;if(cx>x1)x1=cx;if(cz>z1)z1=cz;}
    const region={index,id,kind:zoneKind(id),label:zoneLabel(id),cells,x0,z0,x1,z1,revealed:false};
    region.fillPath=buildRegionPath(region,true);region.strokePath=buildRegionPath(region,false);
    regions.push(region);
  }
  function lineEdge(path,x,z,dx,dz){
    const x0=x*CELL,z0=z*CELL,x1=x0+CELL,z1=z0+CELL;
    if(dx===1){path.moveTo(x1,z0);path.lineTo(x1,z1);}
    else if(dx===-1){path.moveTo(x0,z0);path.lineTo(x0,z1);}
    else if(dz===1){path.moveTo(x0,z1);path.lineTo(x1,z1);}
    else{path.moveTo(x0,z0);path.lineTo(x1,z0);}
  }
  function buildRegionPath(region,fill){
    const path=new Path2D(),set=new Set(region.cells),id=region.id;
    for(const k of region.cells){
      const x=k%W,z=(k-x)/W;
      if(fill){path.rect(x*CELL,z*CELL,CELL,CELL);continue;}
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,nz=z+dz,nk=inBounds(nx,nz)?cellsKey(nx,nz):-1;
        if(nk>=0&&set.has(nk))continue;
        const nid=inBounds(nx,nz)?zoneAt(nx,nz):0;
        let draw=false;
        if(region.kind==='room'){if(!isConnector(nid))draw=true;}
        else if(region.kind==='corridor'){if(!nid||(!isConnector(nid)&&nid!==id))draw=true;}
        else{if(!nid)draw=true;}
        if(draw)lineEdge(path,x,z,dx,dz);
      }
    }
    return path;
  }
  // ---- doors --------------------------------------------------------------
  const doors=(cfg.doors||[]).map((d,i)=>Object.assign({index:i},d));
  const doorsById=new Map(doors.map(d=>[d.id,d]));
  function findDoorRegions(d){
    const found=new Set();let connector=null;
    const probes=[[-d.dx*.45,-d.dz*.45],[d.dx*.45,d.dz*.45],[-d.dz*.45,d.dx*.45],[d.dz*.45,-d.dx*.45]];
    for(const [ox,oz] of probes){
      const x=Math.floor((d.x+ox)/CELL),z=Math.floor((d.z+oz)/CELL);if(!inBounds(x,z))continue;
      const ri=regionOfCell[cellsKey(x,z)];if(ri>=0&&regions[ri].kind==='connector'){connector=ri;break;}
    }
    if(connector!==null){
      for(const k of regions[connector].cells){
        const cx=k%W,cz=(k-cx)/W;
        for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const nx=cx+dx,nz=cz+dz;if(!inBounds(nx,nz))continue;const ri=regionOfCell[cellsKey(nx,nz)];
          if(ri>=0&&regions[ri].kind!=='connector')found.add(ri);
        }
      }
    }
    if(!found.size&&Array.isArray(d.rooms)){
      for(const ri of regions)if(d.rooms.includes(ri.id)&&ri.kind!=='connector')found.add(ri.index);
    }
    d.connectorRegion=connector;d.regionIndexes=[...found];
    return d;
  }
  doors.forEach(findDoorRegions);
  // ---- discovery state ----------------------------------------------------
  const prefs=loadPrefs();
  const state={
    regions,doors:new Map(doors.map(d=>[d.id,{discovered:false,status:'unknown'}])),
    explored:new Set(),exploredFill:new Path2D(),exploredStroke:new Path2D(),
    pois:new Map(),pulses:[],version:0,player:null,playerCell:null,location:'',
    lastRoomZone:null,fullOpen:false,pausedToken:null,
    moveDir:null,lastPlayerPos:null
  };
  const cfgElevators=cfg.elevators||[];
  function elevatorAccess(e){
    const ds=state.doors.get(e.doorId);
    if(!ds||!ds.discovered)return 'unknown';
    return ds.status==='unlocked'?'confirmed':ds.status==='locked'?'locked':'unknown';
  }
  function rebuildExploredPaths(){
    const fill=new Path2D(),stroke=new Path2D(),set=state.explored;
    for(const k of set){
      const x=k%W,z=(k-x)/W,id=zoneAt(x,z);fill.rect(x*CELL,z*CELL,CELL,CELL);
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,nz=z+dz,nk=inBounds(nx,nz)?cellsKey(nx,nz):-1;
        if(nk>=0&&set.has(nk))continue;
        const nid=inBounds(nx,nz)?zoneAt(nx,nz):0;
        let draw=false;
        if(!nid)draw=true;
        else if(isConnector(nid))draw=false;
        else if(nid===id)draw=false;
        else if(id&&isConnector(id))draw=false;
        else draw=true;
        if(draw)lineEdge(stroke,x,z,dx,dz);
      }
    }
    state.exploredFill=fill;state.exploredStroke=stroke;
  }
  function nowMs(){return win.performance?win.performance.now():Date.now()}
  function pulseDeferred(){return state.fullOpen||!!(cfg.isObscured&&cfg.isObscured());}
  function addPulse(kind,id){
    const p={kind,id,start:pulseDeferred()?-1:nowMs()};state.pulses.push(p);
    if(state.pulses.length>24)state.pulses.shift();
    fullDirty=true;
  }
  function flushPulses(now){
    if(pulseDeferred())return;
    for(const p of state.pulses)if(p.start<0)p.start=now;
  }
  function pulseAlpha(kind,id,now){
    let best=0;
    for(const p of state.pulses){if(p.kind!==kind||p.id!==id||p.start<0)continue;const u=(now-p.start)/1000;if(u>=0&&u<1){const a=1-u;if(a>best)best=a;}}
    return best;
  }
  function pulsesActive(now){return state.pulses.some(p=>p.start>=0&&now-p.start<1050)}
  function prunePulses(now){state.pulses=state.pulses.filter(p=>p.start<0||now-p.start<1050)}
  function touchVersion(){state.version++;fullDirty=true}
  function setDoor(id,status,now,opts){
    const ds=state.doors.get(id);if(!ds)return false;
    const prevDisc=ds.discovered,prevStat=ds.status;
    ds.discovered=true;
    let changed=!prevDisc;
    if(status&&status!=='unknown'&&status!==prevStat){ds.status=status;changed=true;}
    if(changed){addPulse('door',id);touchVersion();if(cfg.onKnowledge)cfg.onKnowledge('door',id,ds);}
    return changed;
  }
  function setPoi(id,data,now){
    const prev=state.pois.get(id);
    const next=Object.assign({id,type:'poi',status:'active',label:''},prev||{},data||{});
    if(!prev||prev.status!==next.status||prev.label!==next.label||prev.x!==next.x||prev.z!==next.z){
      state.pois.set(id,next);addPulse('poi',id);touchVersion();if(cfg.onKnowledge)cfg.onKnowledge('poi',id,next);return true;
    }
    return false;
  }
  function completePoi(id,now){
    const prev=state.pois.get(id);if(!prev||prev.status==='completed')return false;
    return setPoi(id,{status:'completed'},now);
  }
  function getPoi(id){return state.pois.get(id)}
  function revealRegion(reg,now){
    if(reg.kind!=='room'||reg.revealed)return false;
    reg.revealed=true;
    for(const d of doors)if(d.regionIndexes.includes(reg.index))setDoor(d.id,'unknown',now);
    for(const e of cfgElevators)if(e.zoneId===reg.id){
      const existing=state.pois.get(e.id);
      const data={id:e.id,type:'elevator',x:e.x,z:e.z,label:e.label||'ELEVATOR',status:'active',doorId:e.doorId};
      if(!existing){state.pois.set(e.id,data);addPulse('poi',e.id);}
    }
    touchVersion();if(cfg.onKnowledge)cfg.onKnowledge('region',reg.index,reg);
    return true;
  }
  // FB-007: add the corridor cross-section under the player. Samples a short
  // line perpendicular to the travel direction (or facing when standing still)
  // and keeps only cells of the player's own corridor region. It stops at the
  // first cell of another region, so a closed doorway, a room or any other
  // zone can never be revealed by this. The line is capped just past one cell
  // so it reaches the opposite side of a 2-cell corridor. A sampled cell is
  // also dropped when the corridor continues past it in the same perpendicular
  // direction, because that cell is the mouth of a side branch, not a wall.
  function exploreCorridorCross(p,regIndex,cx,cz){
    let dir=state.moveDir;
    if(!dir){const a=p.angle||0;dir={x:Math.cos(a),z:Math.sin(a)};}
    const perpX=-dir.z,perpZ=dir.x,step=CELL*.05,maxD=CELL*CORRIDOR_CROSS_REACH;
    let added=false;
    for(const sign of [1,-1]){
      const sx=perpX*sign,sz=perpZ*sign;
      const ox=Math.abs(sz)>=Math.abs(sx)?0:(sx>0?1:-1),oz=Math.abs(sz)>=Math.abs(sx)?(sz>0?1:-1):0;
      for(let d=step;d<=maxD+1e-6;d+=step){
        const wx=p.x+sx*d,wz=p.z+sz*d;
        const tx=Math.floor(wx/CELL),tz=Math.floor(wz/CELL);
        if(!inBounds(tx,tz))break;
        const k=cellsKey(tx,tz);
        if(regionOfCell[k]!==regIndex)break;
        if(tx===cx&&tz===cz)continue;
        const bx=tx+ox,bz=tz+oz;
        if(inBounds(bx,bz)&&regionOfCell[cellsKey(bx,bz)]===regIndex)continue;
        if(!state.explored.has(k)){state.explored.add(k);added=true;}
      }
    }
    return added;
  }
  function updateDiscovery(now,force){
    if(!cfg.player)return;
    const p=cfg.player();state.player=p;
    const cx=Math.floor(p.x/CELL),cz=Math.floor(p.z/CELL);
    if(!inBounds(cx,cz))return;
    const key=cellsKey(cx,cz),regIndex=regionOfCell[key],reg=regions[regIndex];
    state.playerCell=key;
    // FB-007: remember the travel direction for cross-section discovery.
    const last=state.lastPlayerPos;
    if(last){const mdx=p.x-last.x,mdz=p.z-last.z,ml=Math.hypot(mdx,mdz);if(ml>CELL*.02)state.moveDir={x:mdx/ml,z:mdz/ml};}
    state.lastPlayerPos={x:p.x,z:p.z};
    if(reg){
      const label=reg.label||'';
      if(reg.kind==='room'){
        revealRegion(reg,now);state.lastRoomZone=reg.id;if(label)state.location=label;
      }else{
        let added=false;
        if(!state.explored.has(key)){state.explored.add(key);added=true;}
        if(reg.kind==='corridor'&&exploreCorridorCross(p,regIndex,cx,cz))added=true;
        if(added){rebuildExploredPaths();touchVersion();if(cfg.onKnowledge)cfg.onKnowledge('explore',key,reg);}
        if(reg.kind==='corridor'){state.lastRoomZone=null;if(label)state.location=label;}
        else if(label)state.location=label;
      }
    }
    for(const d of doors){
      const ds=state.doors.get(d.id);if(ds.discovered)continue;
      if(cfg.canDiscoverDoor&&cfg.canDiscoverDoor(d,p))setDoor(d.id,'unknown',now);
    }
  }
  // ---- DOM / UI -----------------------------------------------------------
  addStyle(doc,STYLE_ID,CSS);
  const minimap=doc.createElement('canvas');minimap.className='fbmap-minimap';minimap.dataset.fbmapUi='minimap';minimap.setAttribute('role','button');minimap.setAttribute('aria-label','Open facility map');minimap.title='Facility map';
  const compact=doc.createElement('button');compact.type='button';compact.className='fbmap-compact';compact.dataset.fbmapUi='compact';compact.dataset.fbmapAction='open-full';compact.setAttribute('aria-label','Open facility map');compact.textContent='MAP';
  const full=doc.createElement('div');full.className='fbmap-full';full.dataset.fbmapUi='full';full.dataset.open='false';full.setAttribute('role','dialog');full.setAttribute('aria-label','Facility schematic map');
  const floorTitle=cfg.floorId||'B2';
  full.innerHTML='<div class="fbmap-top"><div class="fbmap-title"><span class="fbmap-sig">D.U.M.B. // '+floorTitle+'</span><span class="fbmap-sub">FACILITY SCHEMATIC // '+(cfg.roleLabel||'ROOKIE AGENT')+'</span></div><div class="fbmap-loc" id="fbmap-loc">LOC // --</div><button type="button" class="fbmap-close" data-fbmap-action="close" aria-label="Close map and resume">✕ CLOSE MAP</button></div><div class="fbmap-body"><canvas class="fbmap-full-canvas"></canvas></div><div class="fbmap-bottom"><div class="fbmap-legend"><span class="fbmap-leg"><i class="fbmap-sw room"></i>ROOM / ROUTE</span><span class="fbmap-leg"><i class="fbmap-sw door"></i>UNKNOWN DOOR</span><span class="fbmap-leg"><i class="fbmap-sw door open"></i>UNLOCKED</span><span class="fbmap-leg"><i class="fbmap-sw door locked"></i>LOCKED</span><span class="fbmap-leg"><i class="fbmap-sw elev"></i>ELEVATOR <i class="fbmap-sw dot open"></i>ACCESS <i class="fbmap-sw dot"></i>UNKNOWN <i class="fbmap-sw dot locked"></i>LOCKED</span><span class="fbmap-leg"><i class="fbmap-sw poi"></i>POINT OF INTEREST</span><span class="fbmap-leg"><i class="fbmap-sw done"></i>COMPLETED</span><span class="fbmap-leg"><i class="fbmap-sw you"></i>YOU</span></div><div class="fbmap-settings"><span>MINIMAP</span><button type="button" data-fbmap-action="size" data-size="small">SMALL</button><button type="button" data-fbmap-action="size" data-size="medium">MED-SMALL</button><button type="button" data-fbmap-action="size" data-size="large">LARGE</button><button type="button" data-fbmap-action="toggle-hide" id="fbmap-hide-btn">HIDE MINIMAP</button></div></div>';
  doc.body.append(minimap,compact,full);
  const fullCanvas=full.querySelector('.fbmap-full-canvas'),fullCtx=fullCanvas.getContext('2d');
  const locEl=full.querySelector('#fbmap-loc'),hideBtn=full.querySelector('#fbmap-hide-btn');
  const sizeBtns=[...full.querySelectorAll('[data-fbmap-action="size"]')];
  const miniCtx=minimap.getContext('2d');
  let fullDirty=true,dpr=1,sizeCss=100,lastMiniSig='',lastVis='',lastLayoutKey='';
  function refreshPrefsUi(){
    hideBtn.textContent=prefs.hideMinimap?'SHOW MINIMAP':'HIDE MINIMAP';
    for(const b of sizeBtns)b.dataset.active=String(b.dataset.size===prefs.size);
    state.version++;
  }
  refreshPrefsUi();
  function setPrefs(patch){Object.assign(prefs,patch);savePrefs(prefs);refreshPrefsUi();lastMiniSig='';fullDirty=true;state.version++;}
  function viewportSize(){
    const vv=win.visualViewport;
    const vw=win.innerWidth||(vv&&vv.width)||844,vh=win.innerHeight||(vv&&vv.height)||390;
    return {vw,vh};
  }
  let clearance=Infinity,measured=''
  const stick=doc.getElementById('move')
  function invalidateSize(){measured=''}
  if(stick&&win.ResizeObserver)new win.ResizeObserver(invalidateSize).observe(stick)
  win.visualViewport?.addEventListener('resize',invalidateSize)
  function computeSize(){
    const {vw,vh}=viewportSize();
    const short=Math.min(vw,vh);
    const lo=Math.max(88,Math.round(short*.26)),hi=Math.min(196,Math.round(short*.46));
    const key=vw+'x'+vh+':'+minimap.style.display
    if(stick&&measured!==key){
      const y=stick.getBoundingClientRect().top
      const top=parseFloat(win.getComputedStyle?.(minimap)?.top)||8
      if(y>0){clearance=Math.max(44,Math.floor(y-top-24));measured=key}
    }
    const wanted=clamp(Math.sqrt(SIZE_RATIO[prefs.size]*vw*vh),lo,hi)
    return Math.min(clearance,Math.round(wanted*(vh < 500 ? .85 : 1)))
  }
  function safePos(el,extraTop,extraLeft){el.style.top='calc(env(safe-area-inset-top,0px) + '+extraTop+'px)';el.style.left='calc(env(safe-area-inset-left,0px) + '+extraLeft+'px)';}
  function setupCanvas(c,w,h){
    const cw=Math.max(1,Math.round(w*dpr)),ch=Math.max(1,Math.round(h*dpr));
    if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch;}
  }
  function layout(force){
    const key=[win.innerWidth,win.innerHeight,dpr,sizeCss,prefs.size,prefs.hideMinimap,state.fullOpen,minimap.style.display].join('|');
    if(!force&&key===lastLayoutKey)return;
    lastLayoutKey=key;fullDirty=true;lastMiniSig='';
  }
  // ---- rendering ----------------------------------------------------------
  function doorColor(status){return status==='unlocked'?COL.doorOpen:status==='locked'?COL.doorLocked:COL.doorUnknown;}
  function inCanvas(x,y,w,h,pad){return x>=-pad&&y>=-pad&&x<=w+pad&&y<=h+pad;}
  function drawGeometry(g,scale,fullMap){
    g.lineJoin='miter';g.lineCap='butt';
    const roomFill=fullMap?COL.fillRoomFull:COL.fillRoom,routeFill=fullMap?COL.fillRouteFull:COL.fillRoute;
    g.fillStyle=roomFill;
    for(const r of state.regions)if(r.revealed)g.fill(r.fillPath);
    if(state.explored.size){g.fillStyle=routeFill;g.fill(state.exploredFill);}
    // Dark halo keeps outlines readable over bright or busy gameplay frames.
    g.lineWidth=3.2/scale;g.strokeStyle=COL.lineHalo;
    for(const r of state.regions)if(r.revealed)g.stroke(r.strokePath);
    if(state.explored.size)g.stroke(state.exploredStroke);
    g.lineWidth=1.6/scale;g.strokeStyle=fullMap?COL.lineFull:COL.line;
    for(const r of state.regions)if(r.revealed)g.stroke(r.strokePath);
    if(state.explored.size)g.stroke(state.exploredStroke);
  }
  function drawLock(g,x,y,size,color){
    g.save();g.strokeStyle=color;g.fillStyle=color;g.lineWidth=Math.max(1,size*.16);g.lineCap='round';
    g.beginPath();g.arc(x,y-size*.22,size*.26,Math.PI,0);g.stroke();
    g.fillStyle='rgba(6,14,9,.88)';g.fillRect(x-size*.38,y-size*.12,size*.76,size*.58);
    g.strokeRect(x-size*.38,y-size*.12,size*.76,size*.58);
    g.beginPath();g.arc(x,y+size*.11,size*.09,0,Math.PI*2);g.fillStyle=color;g.fill();
    g.restore();
  }
  function drawDoors(g,toX,toY,scale,now,mini,w,h){
    const base=mini?2.4:2.1,tick=mini?2.8:3.6,pad=mini?8:12;
    for(const d of doors){
      const ds=state.doors.get(d.id);if(!ds||!ds.discovered)continue;
      const tx=-d.dz,tz=d.dx,half=d.width/2;
      let x1=toX(d.x-tx*half),y1=toY(d.z-tz*half),x2=toX(d.x+tx*half),y2=toY(d.z+tz*half);
      if(!inCanvas(x1,y1,w,h,pad)&&!inCanvas(x2,y2,w,h,pad))continue;
      const cx=(x1+x2)/2,cy=(y1+y2)/2,color=doorColor(ds.status),pa=pulseAlpha('door',d.id,now);
      let nx=(y2-y1),ny=-(x2-x1);const nl=Math.hypot(nx,ny)||1;nx/=nl;ny/=nl;
      g.save();g.lineCap='round';g.strokeStyle=color;
      if(pa>0){
        g.globalAlpha=pa*.32;g.lineWidth=base+4+pa*4;g.shadowColor=color;g.shadowBlur=mini?5:9;
        g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();
        const rad=(mini?5:9)+easeOut(1-pa)*(mini?10:22);
        g.globalAlpha=pa*.55;g.lineWidth=mini?1:1.3;g.beginPath();g.arc(cx,cy,rad,0,Math.PI*2);g.stroke();
        g.shadowBlur=0;
      }
      g.globalAlpha=ds.status==='unknown'?.92:1;g.lineWidth=base;
      if(ds.status==='unlocked'){g.shadowColor=color;g.shadowBlur=mini?4:6;}
      g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();
      g.shadowBlur=0;g.globalAlpha=ds.status==='unknown'?.62:.9;g.lineWidth=Math.max(1,base*.7);
      g.beginPath();
      g.moveTo(x1-nx*tick,y1-ny*tick);g.lineTo(x1+nx*tick,y1+ny*tick);
      g.moveTo(x2-nx*tick,y2-ny*tick);g.lineTo(x2+nx*tick,y2+ny*tick);g.stroke();
      if(ds.status==='locked')drawLock(g,cx,cy,mini?8.4:10,color);
      g.restore();
    }
  }
  function drawElevators(g,toX,toY,scale,now,mini,w,h){
    for(const p of state.pois.values()){
      if(p.type!=='elevator')continue;
      const x=toX(p.x),y=toY(p.z),pad=mini?10:18;if(!inCanvas(x,y,w,h,pad))continue;
      const s=mini?12:15,pa=pulseAlpha('poi',p.id,now),acc=elevatorAccess(p);
      g.save();
      if(pa>0){g.globalAlpha=pa*.55;g.strokeStyle=COL.amber;g.lineWidth=mini?1:1.3;g.beginPath();g.arc(x,y,(mini?6:10)+easeOut(1-pa)*(mini?9:20),0,Math.PI*2);g.stroke();}
      g.globalAlpha=.95;g.strokeStyle=COL.amber;g.fillStyle='rgba(30,24,10,.72)';g.lineWidth=mini?1.2:1.6;g.shadowColor=COL.amber;g.shadowBlur=mini?2.5:5;
      g.beginPath();g.rect(x-s/2,y-s/2,s,s);g.fill();g.stroke();g.shadowBlur=0;
      g.fillStyle=COL.amber;g.beginPath();
      g.moveTo(x,y-s*.29);g.lineTo(x+s*.20,y-s*.06);g.lineTo(x-s*.20,y-s*.06);g.closePath();g.fill();
      g.beginPath();g.moveTo(x,y+s*.29);g.lineTo(x+s*.20,y+s*.06);g.lineTo(x-s*.20,y+s*.06);g.closePath();g.fill();
      const dr=mini?2.2:3.3,dx=x+s*.56,dy=y+s*.56,dc=acc==='confirmed'?COL.doorOpen:acc==='locked'?COL.doorLocked:COL.doorUnknown;
      g.fillStyle=dc;g.strokeStyle='rgba(5,12,8,.95)';g.lineWidth=1;g.beginPath();g.arc(dx,dy,dr,0,Math.PI*2);g.fill();g.stroke();
      g.restore();
    }
  }
  function drawPois(g,toX,toY,scale,now,mini,w,h){
    for(const p of state.pois.values()){
      if(p.type==='elevator')continue;
      const x=toX(p.x),y=toY(p.z),pad=mini?9:16;if(!inCanvas(x,y,w,h,pad))continue;
      const completed=p.status==='completed',r=mini?5.6:7.2,pa=pulseAlpha('poi',p.id,now);
      g.save();
      if(pa>0){g.globalAlpha=pa*.55;g.strokeStyle=COL.amber;g.lineWidth=mini?1:1.3;g.beginPath();g.arc(x,y,r+2+easeOut(1-pa)*(mini?8:18),0,Math.PI*2);g.stroke();}
      g.translate(x,y);g.rotate(Math.PI/4);
      g.globalAlpha=completed?.58:1;g.strokeStyle=COL.amber;g.fillStyle=completed?'rgba(255,193,92,.07)':'rgba(255,193,92,.16)';g.lineWidth=mini?1.3:1.7;
      if(!completed){g.shadowColor=COL.amber;g.shadowBlur=mini?2.5:5;}
      g.beginPath();g.rect(-r*.68,-r*.68,r*1.36,r*1.36);g.fill();g.stroke();g.shadowBlur=0;
      if(!completed){g.fillStyle=COL.amber;g.beginPath();g.arc(0,0,mini?1.25:1.8,0,Math.PI*2);g.fill();}
      g.restore();
      if(completed){
        g.save();g.strokeStyle=COL.amber;g.globalAlpha=.72;g.lineWidth=mini?1.3:1.9;g.lineCap='round';g.lineJoin='round';
        g.beginPath();g.moveTo(x-r*.55,y-r*.02);g.lineTo(x-r*.12,y+r*.40);g.lineTo(x+r*.62,y-r*.42);g.stroke();g.restore();
      }
      if(!mini&&p.label){
        g.save();g.font='bold 9px monospace';g.textAlign='left';g.textBaseline='middle';
        g.fillStyle=completed?'rgba(255,205,130,.62)':'rgba(255,214,150,.94)';
        g.shadowColor='rgba(3,9,6,.95)';g.shadowBlur=4;
        g.fillText(p.label.toUpperCase(),x+r+4,y+.5);g.restore();
      }
    }
  }
  function drawArrow(g,x,y,angle,size,mini){
    const s=size;
    g.save();g.translate(x,y);g.rotate(angle+Math.PI/2);
    g.beginPath();g.moveTo(0,-s);g.lineTo(s*.64,s*.82);g.lineTo(0,s*.44);g.lineTo(-s*.64,s*.82);g.closePath();
    g.shadowColor='rgba(244,255,241,.85)';g.shadowBlur=mini?5:8;
    g.fillStyle=COL.white;g.fill();
    g.shadowBlur=0;g.lineWidth=mini?1:1.3;g.strokeStyle='rgba(16,35,22,.9)';g.stroke();
    g.restore();
  }
  function drawRoomLabels(g,toX,toY,scale,w,h){
    g.save();g.textAlign='center';g.textBaseline='middle';g.font='bold 9px monospace';
    for(const r of state.regions){
      if(!r.revealed||r.kind!=='room'||r.cells.length<4)continue;
      if(!r.label)continue;
      const cx=(r.x0+(r.x1-r.x0+1)/2)*CELL,cz=(r.z0+(r.z1-r.z0+1)/2)*CELL;
      const x=toX(cx),y=toY(cz);if(x<12||y<12||x>w-12||y>h-12)continue;
      const span=(r.x1-r.x0+1)*CELL*scale;
      let label=r.label;if(span<label.length*5.4){if(span<44)continue;}
      g.fillStyle='rgba(4,11,7,.72)';g.fillText(label,x+1,y+1);
      g.fillStyle=COL.text;g.fillText(label,x,y);
    }
    g.restore();
  }
  function getBounds(){
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    const add=(cx,cz)=>{x0=Math.min(x0,cx*CELL);z0=Math.min(z0,cz*CELL);x1=Math.max(x1,(cx+1)*CELL);z1=Math.max(z1,(cz+1)*CELL);};
    for(const r of state.regions)if(r.revealed)for(const k of r.cells){const cx=k%W,cz=(k-cx)/W;add(cx,cz);}
    for(const k of state.explored){const cx=k%W,cz=(k-cx)/W;add(cx,cz);}
    if(!isFinite(x0))return null;
    return {x0,z0,x1,z1};
  }
  function renderMinimap(now){
    if(prefs.hideMinimap)return;
    const css=sizeCss;setupCanvas(minimap,css,css);
    const g=miniCtx;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,minimap.width,minimap.height);
    const p=state.player;if(!p)return;
    const scale=css/MINIMAP_SPAN,cx=css/2,cy=css/2;
    g.save();g.setTransform(dpr*scale,0,0,dpr*scale,dpr*(cx-p.x*scale),dpr*(cy-p.z*scale));drawGeometry(g,scale,false);g.restore();
    g.setTransform(dpr,0,0,dpr,0,0);
    const toX=wx=>cx+(wx-p.x)*scale,toY=wz=>cy+(wz-p.z)*scale;
    drawDoors(g,toX,toY,scale,now,true,css,css);
    drawElevators(g,toX,toY,scale,now,true,css,css);
    drawPois(g,toX,toY,scale,now,true,css,css);
    g.globalCompositeOperation='destination-in';
    const grad=g.createRadialGradient(cx,cy,css*.22,cx,cy,css*.5);
    grad.addColorStop(0,'rgba(0,0,0,1)');grad.addColorStop(.66,'rgba(0,0,0,1)');grad.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=grad;g.fillRect(0,0,css,css);g.globalCompositeOperation='source-over';
    drawArrow(g,cx,cy,p.angle,Math.max(7.5,css*.092),true);
  }
  function renderFull(now){
    if(!state.fullOpen)return;
    const w=fullCanvas.clientWidth||fullCanvas.parentElement.clientWidth,h=fullCanvas.clientHeight||fullCanvas.parentElement.clientHeight;
    if(w<20||h<20)return;setupCanvas(fullCanvas,w,h);
    const g=fullCtx;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,fullCanvas.width,fullCanvas.height);
    g.setTransform(dpr,0,0,dpr,0,0);
    const bg=g.createRadialGradient(w*.5,h*.46,10,w*.5,h*.46,Math.max(w,h)*.72);
    bg.addColorStop(0,'rgba(14,32,21,.62)');bg.addColorStop(1,'rgba(4,10,7,.2)');g.fillStyle=bg;g.fillRect(0,0,w,h);
    g.strokeStyle=COL.grid;g.lineWidth=1;g.beginPath();
    for(let x=28;x<w;x+=28){g.moveTo(x+.5,0);g.lineTo(x+.5,h);}
    for(let y=28;y<h;y+=28){g.moveTo(0,y+.5);g.lineTo(w,y+.5);}
    g.stroke();
    const p=state.player;const bounds=getBounds();
    locEl.textContent='LOC // '+(state.location||'UNKNOWN');
    if(!p||!bounds){g.fillStyle=COL.text;g.font='bold 12px monospace';g.textAlign='center';g.fillText('NO SURVEY DATA',w/2,h/2);return;}
    const pad=Math.max(24,Math.min(w,h)*.085);
    const spanX=Math.max(2.8,bounds.x1-bounds.x0),spanZ=Math.max(2.8,bounds.z1-bounds.z0);
    let scale=Math.min((w-pad*2)/spanX,(h-pad*2)/spanZ);scale=Math.min(scale,58);scale=Math.max(scale,2.2);
    const mw=spanX*scale,mh=spanZ*scale,offX=(w-mw)/2-bounds.x0*scale,offY=(h-mh)/2-bounds.z0*scale;
    g.save();g.setTransform(dpr*scale,0,0,dpr*scale,dpr*offX,dpr*offY);drawGeometry(g,scale,true);g.restore();
    g.setTransform(dpr,0,0,dpr,0,0);
    const toX=wx=>offX+wx*scale,toY=wz=>offY+wz*scale;
    drawRoomLabels(g,toX,toY,scale,w,h);
    drawDoors(g,toX,toY,scale,now,false,w,h);
    drawElevators(g,toX,toY,scale,now,false,w,h);
    drawPois(g,toX,toY,scale,now,false,w,h);
    drawArrow(g,toX(p.x),toY(p.z),p.angle,Math.max(8,Math.min(12,Math.min(w,h)*.03)),false);
    // restrained corner brackets around the drawing field
    const bx=10.5,by=10.5,bw=w-21,bh=h-21,cl=Math.min(22,w*.06);g.save();g.strokeStyle='rgba(147,190,150,.34)';g.lineWidth=1;
    g.beginPath();g.moveTo(bx,by+cl);g.lineTo(bx,by);g.lineTo(bx+cl,by);g.moveTo(bx+bw-cl,by);g.lineTo(bx+bw,by);g.lineTo(bx+bw,by+cl);g.moveTo(bx+bw,by+bh-cl);g.lineTo(bx+bw,by+bh);g.lineTo(bx+bw-cl,by+bh);g.moveTo(bx+cl,by+bh);g.lineTo(bx,by+bh);g.lineTo(bx,by+bh-cl);g.stroke();g.restore();
  }
  // ---- frame / visibility ------------------------------------------------
  function syncVisibility(){
    const cutHidden=!!(cfg.isMapHidden&&cfg.isMapHidden());
    const allowed=!!(cfg.canInteract&&cfg.canInteract());
    const sig=[cutHidden,allowed,prefs.hideMinimap,state.fullOpen,sizeCss,dpr,win.innerWidth,win.innerHeight].join('|');
    if(sig!==lastVis){
      lastVis=sig;
      if(cutHidden||state.fullOpen){
        minimap.style.display='none';compact.style.display='none';
      }else if(prefs.hideMinimap){
        minimap.style.display='none';compact.style.display='inline-flex';
      }else{
        minimap.style.display='block';compact.style.display='none';
      }
      minimap.classList.toggle('fbmap-suppressed',!allowed);
      compact.classList.toggle('fbmap-suppressed',!allowed);
      // While suppressed, let touches pass to the scene's own UI (e.g. reading
      // screen close) instead of swallowing them; the map cannot open then.
      minimap.style.pointerEvents=allowed?'auto':'none';compact.style.pointerEvents=allowed?'auto':'none';
    }
    if(!cutHidden&&!state.fullOpen){
      if(prefs.hideMinimap)safePos(compact,8,5);
      else{
        safePos(minimap,8,5);
        minimap.style.width=sizeCss+'px';minimap.style.height=sizeCss+'px';
      }
    }
  }
  function openFull(){
    if(state.fullOpen)return false;
    if(!(cfg.canInteract&&cfg.canInteract()))return false;
    state.fullOpen=true;full.dataset.open='true';
    addFullCapture();
    state.pausedToken=cfg.onOpenFull?cfg.onOpenFull():true;
    fullDirty=true;lastLayoutKey='';lastVis='';
    layout(true);syncVisibility();
    requestRenderFull();
    return true;
  }
  function closeFull(force){
    if(!state.fullOpen)return false;
    state.fullOpen=false;full.dataset.open='false';
    removeFullCapture();
    const token=state.pausedToken;state.pausedToken=null;
    if(cfg.onCloseFull)cfg.onCloseFull(token);
    flushPulses(nowMs());lastVis='';lastMiniSig='';fullDirty=true;
    syncVisibility();
    return true;
  }
  function requestRenderFull(){fullDirty=true}
  function handleAction(el){
    if(!el)return;
    const a=el.dataset.fbmapAction;
    if(a==='open-full')openFull();
    else if(a==='close')closeFull();
    else if(a==='size'&&SIZE_RATIO[el.dataset.size]){setPrefs({size:el.dataset.size});layout(true);}
    else if(a==='toggle-hide'){setPrefs({hideMinimap:!prefs.hideMinimap});layout(true);}
  }
  // ---- input isolation ---------------------------------------------------
  // FB-006: the minimap and the compact MAP button handle their own taps
  // directly. Window-level capture blockers are added ONLY while the
  // full-screen map is open, so gameplay sticks and buttons always receive
  // their touches untouched.
  let lastActionAt=-1e9,lastActionKey='';
  function blockEvent(e){if(e.cancelable)e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}
  function actionElement(target){return target&&target.closest?target.closest('[data-fbmap-action]'):null;}
  function runAction(a){
    if(!a)return;
    const key=a.dataset.fbmapAction+'|'+(a.dataset.size||'')+'|'+(a.id||'');
    const t=nowMs();if(key===lastActionKey&&t-lastActionAt<450)return;
    lastActionAt=t;lastActionKey=key;handleAction(a);
  }
  function bindOpenTarget(el){
    let lastOpen=-1e9;
    const open=function(e){
      if(e.cancelable)e.preventDefault();e.stopPropagation();
      const t=nowMs();if(t-lastOpen<250)return;lastOpen=t;
      if(cfg.canInteract&&cfg.canInteract())openFull();
    };
    el.addEventListener('pointerdown',open,{passive:false});
    el.addEventListener('touchstart',open,{passive:false});
    el.addEventListener('click',e=>{if(e.cancelable)e.preventDefault();e.stopPropagation();},{passive:false});
  }
  function onFullCapture(e){
    if(!state.fullOpen)return;
    blockEvent(e);
    if(e.type==='keydown'&&e.key==='Escape'){closeFull();return;}
    if(e.type==='pointerdown'||e.type==='touchstart'||e.type==='mousedown'||e.type==='click'){
      let target=e.target;
      if(e.type==='touchstart'&&e.changedTouches&&e.changedTouches[0]){
        const t=e.changedTouches[0];target=doc.elementFromPoint(t.clientX,t.clientY)||target;
      }
      runAction(actionElement(target));
    }
  }
  const FULL_CAPTURE_EVENTS=['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel','mousedown','mouseup','click','dblclick','contextmenu','wheel','dragstart','keydown','keyup'];
  let fullCaptureOn=false;
  function addFullCapture(){
    if(fullCaptureOn)return;fullCaptureOn=true;
    for(const ev of FULL_CAPTURE_EVENTS)win.addEventListener(ev,onFullCapture,{capture:true,passive:false});
  }
  function removeFullCapture(){
    if(!fullCaptureOn)return;fullCaptureOn=false;
    for(const ev of FULL_CAPTURE_EVENTS)win.removeEventListener(ev,onFullCapture,{capture:true});
  }
  bindOpenTarget(minimap);bindOpenTarget(compact);
  win.addEventListener('resize',()=>layout(true));
  win.addEventListener('orientationchange',()=>{layout(true);setTimeout(()=>layout(true),120);setTimeout(()=>layout(true),400);});
  if(win.screen&&win.screen.orientation&&win.screen.orientation.addEventListener)
    win.screen.orientation.addEventListener('change',()=>{layout(true);setTimeout(()=>layout(true),120);});
  if(win.visualViewport&&win.visualViewport.addEventListener)
    win.visualViewport.addEventListener('resize',()=>layout(true));
  // ---- main loop (native rAF captured before any adapter frame gate) ------
  const nativeRAF=win.requestAnimationFrame.bind(win);
  let rafRunning=false,lastNow=0;
  function frame(now){
    if(!rafRunning)return;
    dpr=Math.min(win.devicePixelRatio||1,2);
    sizeCss=computeSize();
    if(state.fullOpen){
      flushPulses(now);
      if(fullDirty||pulsesActive(now)){renderFull(now);fullDirty=false;}
      prunePulses(now);
    }else{
      updateDiscovery(now,false);
      if(cfg.onFrame)cfg.onFrame(now,api);
      flushPulses(now);
      const p=state.player||{x:0,z:0,angle:0};
      const activePulse=pulsesActive(now);
      const sig=[state.version,Math.round(p.x*40),Math.round(p.z*40),Math.round(p.angle*180),sizeCss,dpr,prefs.hideMinimap,activePulse].join('|');
      if(sig!==lastMiniSig){renderMinimap(now);lastMiniSig=sig;}
      prunePulses(now);
    }
    syncVisibility();
    nativeRAF(frame);
  }
  // ---- public API --------------------------------------------------------
  const api={
    mode:'rookie',floorId:cfg.floorId||'B2',state,
    update(now){updateDiscovery(now||nowMs(),true)},
    reveal:()=>updateDiscovery(nowMs(),true),
    setDoorStatus(id,status,now){return setDoor(id,status,now||nowMs())},
    getDoorStatus(id){const ds=state.doors.get(id);return ds?ds.status:null},
    isDoorDiscovered(id){const ds=state.doors.get(id);return !!(ds&&ds.discovered)},
    witnessDoor(id,now){const ds=state.doors.get(id);if(!ds||ds.status==='locked')return false;return setDoor(id,'unlocked',now||nowMs())},
    setPoi(id,data,now){return setPoi(id,data,now||nowMs())},
    completePoi(id,now){return completePoi(id,now||nowMs())},
    getPoi,
    discoverElevator(id){
      const e=cfgElevators.find(v=>v.id===id);if(!e)return false;
      if(state.pois.has(id))return false;
      state.pois.set(id,{id:e.id,type:'elevator',x:e.x,z:e.z,label:e.label||'ELEVATOR',status:'active',doorId:e.doorId});
      addPulse('poi',id);touchVersion();return true;
    },
    openFull,closeFull,
    resetRun(){
      for(const r of state.regions)r.revealed=false;
      state.explored.clear();rebuildExploredPaths();
      for(const ds of state.doors.values()){ds.discovered=false;ds.status='unknown';}
      state.pois.clear();state.pulses=[];state.lastRoomZone=null;state.location='';state.moveDir=null;state.lastPlayerPos=null;state.version++;
      fullDirty=true;lastMiniSig='';
      updateDiscovery(nowMs(),true);state.pulses=[];
    },
    get prefs(){return prefs},
    status(){
      const p=state.player||{x:0,z:0,angle:0};
      return {
        mode:api.mode,floorId:api.floorId,fullOpen:state.fullOpen,
        prefs:{size:prefs.size,hideMinimap:prefs.hideMinimap},
        minimap:{visible:minimap.style.display!=='none',sizeCss,rect:minimap.getBoundingClientRect?{x:minimap.getBoundingClientRect().x,y:minimap.getBoundingClientRect().y,w:minimap.getBoundingClientRect().width,h:minimap.getBoundingClientRect().height}:null},
        compactVisible:compact.style.display!=='none',
        regions:state.regions.map(r=>({index:r.index,id:r.id,label:r.label,kind:r.kind,revealed:r.revealed,cells:r.cells.length})),
        explored:[...state.explored],
        doors:doors.map(d=>{const ds=state.doors.get(d.id);return {id:d.id,index:d.index,kind:d.kind,x:d.x,z:d.z,width:d.width,discovered:ds.discovered,status:ds.status,levelIndex:d.levelIndex};}),
        pois:[...state.pois.values()].map(p=>Object.assign({},p,{access:p.type==='elevator'?elevatorAccess(p):undefined})),
        player:{x:p.x,z:p.z,angle:p.angle},
        location:state.location,
        pulses:state.pulses.map(p=>({kind:p.kind,id:p.id,start:p.start}))
      };
    },
    _forceClose(){return closeFull(true)}
  };
  state.regionOfCell=regionOfCell;
  updateDiscovery(nowMs(),true);state.pulses=[];
  syncVisibility();
  rafRunning=true;nativeRAF(frame);
  readyStates.set(api,true);
  return api;
}
window.FreebuffMap={version:3,createEngine,SIZE_RATIO,MINIMAP_SPAN};
})();

;
/* FB-008 Freebuff map save extension v1 for the approved Rookie Agent map engine v3.
 * Load this AFTER freebuff_map_v3.js and BEFORE freebuff_b2_map_v3.js.
 * It does not change map behavior, rendering, input or UI. It wraps
 * FreebuffMap.createEngine() so the returned engine also offers:
 *   engine.exportState()          -> plain JSON snapshot of map knowledge
 *   engine.importState(snapshot)  -> {ok, restored, warnings, reason?}
 * The snapshot holds only stable, serializable discovery state: revealed room
 * regions (index + zone id + kind), explored cell keys (z * width + x), known
 * doors (discovered + status) and POIs. It never holds paths, pulses or timers.
 * freebuff_map_v3.js stays unchanged; FreebuffMap.version stays 3 and
 * FreebuffMap.saveExtension reports 1. */
(function(){
'use strict';
if(window.FreebuffMap&&window.FreebuffMap.saveExtension===1)return;
const FM=window.FreebuffMap;
if(!FM||typeof FM.createEngine!=='function'||!(FM.version>=3))throw Error('FB-008 map save extension needs FreebuffMap engine v3');
const SAVE_SCHEMA=1;
const origCreate=FM.createEngine;
function extend(engine,cfg){
  const state=engine.state;
  const W=cfg.width,H=cfg.height,CELL=cfg.cellSize,zoneAt=cfg.zoneAt;
  const isConnector=id=>id&&cfg.zoneKind(id)==='connector';
  const inBounds=(x,z)=>x>=0&&z>=0&&x<W&&z<H;
  // Same stroke rules as engine v3 rebuildExploredPaths(): draw an edge where
  // the neighbouring cell is empty, or differs and neither side is a connector.
  function lineEdge(path,x,z,dx,dz){
    const x0=x*CELL,z0=z*CELL,x1=x0+CELL,z1=z0+CELL;
    if(dx===1){path.moveTo(x1,z0);path.lineTo(x1,z1);}
    else if(dx===-1){path.moveTo(x0,z0);path.lineTo(x0,z1);}
    else if(dz===1){path.moveTo(x0,z1);path.lineTo(x1,z1);}
    else{path.moveTo(x0,z0);path.lineTo(x1,z0);}
  }
  function rebuildExploredPaths(){
    const fill=new Path2D(),stroke=new Path2D(),set=state.explored;
    for(const k of set){
      const x=k%W,z=(k-x)/W,id=zoneAt(x,z);fill.rect(x*CELL,z*CELL,CELL,CELL);
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,nz=z+dz,nk=inBounds(nx,nz)?nz*W+nx:-1;
        if(nk>=0&&set.has(nk))continue;
        const nid=inBounds(nx,nz)?zoneAt(nx,nz):0;
        let draw=false;
        if(!nid)draw=true;
        else if(isConnector(nid))draw=false;
        else if(nid===id)draw=false;
        else if(id&&isConnector(id))draw=false;
        else draw=true;
        if(draw)lineEdge(stroke,x,z,dx,dz);
      }
    }
    state.exploredFill=fill;state.exploredStroke=stroke;
  }
  engine.exportState=function(){
    return {
      schema:SAVE_SCHEMA,
      floorId:cfg.floorId||'B2',
      width:W,height:H,cellSize:CELL,
      regions:state.regions.filter(r=>r.revealed).map(r=>({index:r.index,id:r.id,kind:r.kind,label:r.label})),
      explored:[...state.explored].sort((a,b)=>a-b),
      doors:[...state.doors.entries()].map(([id,ds])=>({id,discovered:!!ds.discovered,status:ds.status})),
      pois:[...state.pois.values()].map(p=>Object.assign({},p))
    };
  };
  engine.importState=function(snap){
    const result={ok:false,restored:{regions:0,explored:0,doors:0,pois:0},warnings:[]};
    if(!snap||typeof snap!=='object'){result.reason='missing-state';return result;}
    if(snap.schema!==SAVE_SCHEMA){result.reason='unsupported-map-schema';return result;}
    if(snap.floorId!==(cfg.floorId||'B2')||snap.width!==W||snap.height!==H){result.reason='floor-mismatch';return result;}
    // Clear current knowledge, then apply the snapshot. The player cell is
    // refreshed by engine.reveal() below so it can never be missing.
    for(const r of state.regions)r.revealed=false;
    state.explored.clear();
    for(const ds of state.doors.values()){ds.discovered=false;ds.status='unknown';}
    state.pois.clear();state.pulses=[];state.moveDir=null;state.lastPlayerPos=null;
    // Rooms: only room regions can be revealed. Unknown or mismatched entries are skipped.
    if(Array.isArray(snap.regions))for(const rr of snap.regions){
      if(!rr||!Number.isInteger(rr.index))continue;
      const r=state.regions[rr.index];
      if(!r||r.kind!=='room'||r.id!==rr.id||r.kind!==rr.kind){result.warnings.push('skip-region');continue;}
      r.revealed=true;result.restored.regions++;
    }
    // Explored cells: valid keys of non-room regions only (rooms use region reveal).
    if(Array.isArray(snap.explored))for(const k of snap.explored){
      if(!Number.isInteger(k)||k<0||k>=W*H)continue;
      const x=k%W,z=(k-x)/W,id=zoneAt(x,z);
      if(!id||!inBounds(x,z))continue;
      if(cfg.zoneKind(id)==='room')continue;
      state.explored.add(k);
    }
    result.restored.explored=state.explored.size;
    rebuildExploredPaths();
    // Known doors: discovered flag and learned status only.
    if(Array.isArray(snap.doors))for(const sd of snap.doors){
      if(!sd||typeof sd.id!=='string'||!sd.discovered)continue;
      const ds=state.doors.get(sd.id);if(!ds)continue;
      ds.discovered=true;
      ds.status=(sd.status==='unlocked'||sd.status==='locked')?sd.status:'unknown';
      result.restored.doors++;
    }
    // POIs: copy plain data only, with finite coordinates.
    if(Array.isArray(snap.pois))for(const p of snap.pois){
      if(!p||typeof p.id!=='string'||!Number.isFinite(p.x)||!Number.isFinite(p.z))continue;
      state.pois.set(p.id,Object.assign({},p));result.restored.pois++;
    }
    state.lastRoomZone=null;state.location='';
    state.version++;
    // Refresh the player cell, location and corridor cross-section from the
    // current player position. This also rebuilds the drawn paths safely.
    engine.reveal();
    state.pulses=[];
    result.ok=true;return result;
  };
  return engine;
}
FM.createEngine=function(cfg){return extend(origCreate(cfg),cfg);};
FM.saveExtension=1;
FM.SAVE_SCHEMA=SAVE_SCHEMA;
})();

;
/* FB-007 B2 map adapter for the Rookie Agent map engine v3.
 * Builds on the FB-006 adapter (freebuff_b2_map_v2.js) without changing it.
 * FB-007 change: requires map engine v3, which adds corridor cross-section
 * discovery so both walls of a corridor are mapped while walking down its
 * centre. Door status, POI, difficulty gating, touch input, landscape/HUD and
 * pause/resume behavior are unchanged from FB-006.
 * No shared originals are modified. Future encounters use the documented
 * event hooks. */
(function(){
'use strict';
if(window.FREEBUFF_B2_MAP_READY)return;
const mode=(window.FREEBUFF_MAP_MODE||'rookie')==='veteran'?'veteran':'rookie';
if(mode==='veteran'){
  window.FreebuffB2Map={mode:'veteran',events:{},onPatientDoorPassage:()=>({accepted:false,reason:'veteran'}),status:()=>({mode:'veteran'})};
  window.FREEBUFF_B2_MAP_READY=true;return;
}
if(!window.FreebuffMap||window.FreebuffMap.version<3)throw Error('FB-007 map engine v3 is not loaded');
const win=window,doc=win.document,E=window.FreebuffMap;
const FW=W,FH=H,FC=CELL,FGRID=grid,FZONES=zones,FROOMS=rooms,FDOORS=levelDoors,FGROUPS=thresholdGroups;
const DOOR_ZONE=door,BIGDOOR_ZONE=bigDoor,MAIN_ZONE=main;
const nowMs=()=>win.performance?win.performance.now():Date.now();
const cellIn=(x,z)=>x>=0&&z>=0&&x<FW&&z<FH;
const zoneAt=(x,z)=>cellIn(x,z)?FGRID[z][x]:0;
const zoneKind=id=>id===MAIN_ZONE?'corridor':(id===DOOR_ZONE||id===BIGDOOR_ZONE)?'connector':'room';
const zoneLabel=id=>{
  if(id===MAIN_ZONE)return 'MAIN CIRCULATION';
  if(id===DOOR_ZONE)return 'DOORWAY';
  if(id===BIGDOOR_ZONE)return 'CARGO THRESHOLD';
  if(typeof labelNames!=='undefined'&&labelNames.has(id))return labelNames.get(id);
  const nm=(FZONES[id]&&FZONES[id].name)||'';
  return nm.replace(/^.*?•\s*/,'').replace(/^B2\s*•?\s*/,'').toUpperCase();
};
const doorList=FDOORS.map((D,i)=>({
  id:'d'+i,levelIndex:i,x:D.x,z:D.z,dx:D.dx,dz:D.dz,width:D.width,kind:D.kind,
  rooms:(FGROUPS&&FGROUPS[i]&&FGROUPS[i].adj)?FGROUPS[i].adj.slice():[]
}));
const chamberDoor=FDOORS.find(D=>Math.abs(D.z-65.8)<.15&&(Math.abs(D.x-37.8)<.15||Math.abs(D.x-39.2)<.15));
const mainExit=FDOORS.find(D=>Math.abs(D.x-35)<1.5&&(Math.abs(D.z-58.8)<.15||Math.abs(D.z-61.6)<.15));
const chamberIndex=FDOORS.indexOf(chamberDoor),mainExitIndex=FDOORS.indexOf(mainExit);
const storageRoom=FROOMS.find(r=>/Medical storage/i.test(r.name));
const storageRoomId=storageRoom?storageRoom.id:-1;
const scientistRoomId=(FROOMS.find(r=>/scientist chamber/i.test(r.name))||{}).id;
const storageDoorIndex=FDOORS.findIndex((D,i)=>doorList[i].rooms.includes(storageRoomId));
const liftDoorIndex=FDOORS.findIndex(D=>D.kind==='elevator');
const cargoDoorIndex=FDOORS.findIndex(D=>D.kind==='cargo');
const liftRoom=FROOMS.find(r=>/arrival elevator/i.test(r.name));
const cargoRoom=FROOMS.find(r=>/Cargo platform/i.test(r.name));
const roomCenterWorld=r=>({x:(r.x+r.w/(2*FC))*FC,z:(r.z+r.d/(2*FC))*FC});
const elevators=[];
if(liftRoom){const c=roomCenterWorld(liftRoom);elevators.push({id:'elevator-arrival',zoneId:liftRoom.id,x:c.x,z:c.z,label:'ELEVATOR',doorId:'d'+liftDoorIndex});}
if(cargoRoom){const c=roomCenterWorld(cargoRoom);elevators.push({id:'elevator-cargo',zoneId:cargoRoom.id,x:c.x,z:c.z,label:'CARGO ELEVATOR',doorId:'d'+cargoDoorIndex});}
const protectedForWitness=new Set();
FDOORS.forEach((D,i)=>{
  const roomsArr=doorList[i].rooms;
  if(D===chamberDoor)protectedForWitness.add(i);
  if(storageRoomId>=0&&roomsArr.includes(storageRoomId))protectedForWitness.add(i);
  if(scientistRoomId!==undefined&&roomsArr.includes(scientistRoomId))protectedForWitness.add(i);
});
// ---- current scene state --------------------------------------------------
function runtime(){return win.B2BriefingRuntime}
function isLocked(){try{const R=runtime();return !!(R&&typeof R.locked==='function'&&R.locked())}catch(e){return false}}
function isCut(){if(window.b2Locked?.())return true;try{const s=win.checkpointStatus&&win.checkpointStatus();if(s&&s.cinematic)return true;const v=win.FrankHUDCheckpointView&&win.FrankHUDCheckpointView();return !!(v&&v.cut)}catch(e){return false}}
function isReading(){return !!(signReading||activeTerminal!==null)}
function isBusy(){return !!pendingUse}
function isGameplayRunning(){const R=runtime();return !!(R&&R.ready&&!isLocked()&&!isCut()&&!isReading()&&!isBusy()&&!doc.hidden)}
function playerState(){return {x:px*FC,z:pz*FC,angle:ang,pitch:pitch}}
// ---- sight / view helpers using the gameplay camera and real walls --------
function cellNonSolid(wx,wz){return !!zoneAt(Math.floor(wx/FC),Math.floor(wz/FC))}
function nearClosedDoor(wx,wz,exclude){
  for(const D of FDOORS){
    if(D===exclude||(exclude&&Math.abs(D.x-exclude.x)<.01&&Math.abs(D.z-exclude.z)<.01&&D.kind===exclude.kind))continue;
    if(D.amount>.7)continue;
    const dx=wx-D.x,dz=wz-D.z;if(Math.abs(dx)>D.width+1.5||Math.abs(dz)>D.width+1.5)continue;
    const u=dx*(-D.dz)+dz*D.dx,v=dx*D.dx+dz*D.dz;
    if(Math.abs(v)<.30&&Math.abs(u)<D.width/2+.12)return true;
  }
  return false;
}
function sightClear(p,wx,wz,exclude){
  const dx=wx-p.x,dz=wz-p.z,dist=Math.hypot(dx,dz);if(dist<.05)return true;
  const steps=Math.max(2,Math.ceil(dist/.12));
  for(let i=1;i<steps;i++){
    const t=i/steps,d=dist*t;if(d<.18||d>dist-.10)continue;
    const x=p.x+dx*t,z=p.z+dz*t;
    if(!cellNonSolid(x,z))return false;
    if(nearClosedDoor(x,z,exclude))return false;
  }
  return true;
}
function viewPoint(p,wx,wz,y,margin){
  const dx=wx-p.x,dz=wz-p.z,dy=(y===undefined?1.05:y)-1.68;
  const ca=Math.cos(p.angle),sa=Math.sin(p.angle),cp=Math.cos(p.pitch||0),sp=Math.sin(p.pitch||0);
  const forward=dx*ca+dz*sa,right=-dx*sa+dz*ca;
  const zc=forward*cp+dy*sp;if(zc<=.08)return false;
  const sx=VW/2+right*proj/zc,sy=VH/2-(dy*cp-forward*sp)*VH/zc,m=margin===undefined?.95:margin;
  return sx>=VW*(1-m)/2&&sx<=VW*(1+m)/2&&sy>=VH*(1-m)/2&&sy<=VH*(1+m)/2;
}
function canDiscoverDoor(D,p){
  const dist=Math.hypot(D.x-p.x,D.z-p.z);
  if(dist>7.2)return false;
  if(!sightClear(p,D.x,D.z,D))return false;
  if(dist<=1.95)return true;
  return viewPoint(p,D.x,D.z,1.10,.94);
}
function visibleDoorway(D,p){
  const tx=-D.dz,tz=D.dx,half=D.width/2;
  const samples=[[0,1.05],[-half*.26,1.05],[half*.26,1.05],[-half*.42,.86],[half*.42,1.24]];
  let center=false,sides=0;
  for(let i=0;i<samples.length;i++){
    const [u,y]=samples[i],wx=D.x+tx*u,wz=D.z+tz*u;
    const ok=viewPoint(p,wx,wz,y,.96)&&sightClear(p,wx,wz,D);
    if(i===0)center=ok;else if(ok)sides++;
  }
  return center&&sides>=1;
}
// ---- door / event helpers -------------------------------------------------
const NO_ENGINE={getDoorStatus:()=>null,isDoorDiscovered:()=>false,setDoorStatus:()=>false,witnessDoor:()=>false,setPoi:()=>false,completePoi:()=>false,getPoi:()=>null,discoverElevator:()=>false,state:{fullOpen:false},_forceClose:()=>false,status:()=>({})};
let engine=NO_ENGINE;
const point=v=>{
  if(!v)return null;
  if(Array.isArray(v)&&v.length>=2)return {x:Number(v[0]),z:Number(v[1])};
  if(Number.isFinite(v.x)&&Number.isFinite(v.z))return {x:v.x,z:v.z};
  return null;
};
function resolveDoorRef(ref){
  if(ref==null)return null;
  if(typeof ref==='number'&&Number.isInteger(ref)&&FDOORS[ref])return {i:ref,D:FDOORS[ref]};
  if(typeof ref==='string'){const m=/^d(\d+)$/.exec(ref);if(m&&FDOORS[+m[1]])return {i:+m[1],D:FDOORS[+m[1]]};return null;}
  if(typeof ref==='object'&&FDOORS.includes(ref))return {i:FDOORS.indexOf(ref),D:ref};
  return null;
}
function isOrdinaryDoor(i){
  if(i<0||!FDOORS[i])return false;
  const D=FDOORS[i],kind=D.kind;
  if(kind==='elevator'||kind==='cargo')return false;
  if(protectedForWitness.has(i))return false;
  if(D===mainExit&&mainExitIndex>=0)return !!(runtimeAudit&&runtimeAudit.state&&runtimeAudit.state.completed);
  return true;
}
function crossesDoor(D,from,to){
  if(!from||!to)return false;
  const v0=(from.x-D.x)*D.dx+(from.z-D.z)*D.dz,v1=(to.x-D.x)*D.dx+(to.z-D.z)*D.dz;
  if(!(v0*v1<0))return false;
  const limit=Math.max(6,D.width*2);
  if(Math.abs(v0)>limit||Math.abs(v1)>limit)return false;
  const t=v0/(v0-v1),u0=(from.x-D.x)*(-D.dz)+(from.z-D.z)*D.dx,u1=(to.x-D.x)*(-D.dz)+(to.z-D.z)*D.dx;
  const uc=u0+(u1-u0)*t;
  if(Math.abs(uc)>D.width/2+.45)return false;
  if(!cellNonSolid(from.x,from.z)||!cellNonSolid(to.x,to.z))return false;
  return true;
}
function witnessState(){
  const R=runtime();
  if(!(R&&R.ready))return {ok:false,reason:'not-playing'};
  if(doc.hidden)return {ok:false,reason:'background'};
  if(isCut())return {ok:false,reason:'cutscene'};
  if(isReading())return {ok:false,reason:'reading-screen'};
  if(isBusy())return {ok:false,reason:'busy'};
  if(isLocked())return {ok:false,reason:'locked-sequence'};
  return {ok:true};
}
function patientDoorPassage(ev,now){
  if(mode!=='rookie')return {accepted:false,reason:'veteran'};
  now=now===undefined?nowMs():now;
  const ref=resolveDoorRef(ev&&(ev.door!==undefined?ev.door:ev.doorIndex!==undefined?ev.doorIndex:ev.doorId));
  if(!ref)return {accepted:false,reason:'unknown-door'};
  const i=ref.i,D=ref.D,id='d'+i;
  if(!isOrdinaryDoor(i))return {accepted:false,reason:'not-ordinary-door'};
  if(engine.getDoorStatus(id)==='locked')return {accepted:false,reason:'known-locked'};
  const from=point(ev&&ev.from),to=point(ev&&ev.to);
  if(!from||!to)return {accepted:false,reason:'missing-traversal'};
  if(!crossesDoor(D,from,to))return {accepted:false,reason:'not-crossing'};
  const ws=witnessState();if(!ws.ok)return {accepted:false,reason:ws.reason};
  const p=playerState();
  if(!visibleDoorway(D,p))return {accepted:false,reason:'not-visible'};
  const changed=engine.witnessDoor(id,now);
  return {accepted:true,changed,doorId:id,status:engine.getDoorStatus(id),discovered:engine.isDoorDiscovered(id)};
}
// ---- future encounter hooks ----------------------------------------------
const interlockState={};
function syncInterlock(id){
  const s=interlockState[id];if(!s||!s.encountered||!s.interacted||!s.pos)return false;
  const prev=engine.getPoi('interlock-'+id);
  const status=s.success?'completed':(prev&&prev.status==='completed'?'completed':'active');
  return engine.setPoi('interlock-'+id,{x:s.pos.x,z:s.pos.z,label:'INTERLOCK '+id,status});
}
const events={
  patientDoorPassage,
  scientistChamberUnlocked(now){
    now=now===undefined?nowMs():now;
    if(chamberIndex>=0)engine.setDoorStatus('d'+chamberIndex,'unlocked',now);
    engine.setPoi('scientist',{x:chamberDoor?chamberDoor.x:0,z:chamberDoor?chamberDoor.z:0,label:'SCIENTIST',status:'completed'},now);
    return {ok:true,doorId:chamberIndex>=0?'d'+chamberIndex:null,status:engine.getDoorStatus('d'+chamberIndex)};
  },
  interlockEncounter(id,opts){
    id=String(id);opts=opts||{};
    const s=interlockState[id]||(interlockState[id]={encountered:false,interacted:false,success:false,pos:null});
    s.encountered=true;
    if(Number.isFinite(opts.x)&&Number.isFinite(opts.z))s.pos={x:opts.x,z:opts.z};
    const changed=syncInterlock(id);
    return {ok:true,id,marked:!!engine.getPoi('interlock-'+id),changed};
  },
  interlockInteraction(id,opts){
    id=String(id);opts=opts||{};
    const s=interlockState[id]||(interlockState[id]={encountered:false,interacted:false,success:false,pos:null});
    s.interacted=true;s.success=!!opts.success;
    if(Number.isFinite(opts.x)&&Number.isFinite(opts.z))s.pos={x:opts.x,z:opts.z};
    const changed=syncInterlock(id);
    const p=engine.getPoi('interlock-'+id);
    return {ok:true,id,marked:!!p,status:p?p.status:null,changed};
  },
  nurseEncounter(opts){
    opts=opts||{};
    if(storageDoorIndex>=0){
      const id='d'+storageDoorIndex;
      if(!engine.isDoorDiscovered(id))engine.setDoorStatus(id,'unknown');
      const D=FDOORS[storageDoorIndex];
      engine.setPoi('nurse-hiding-spot',{x:Number.isFinite(opts.x)?opts.x:D.x,z:Number.isFinite(opts.z)?opts.z:D.z,label:'HIDING SPOT',status:'active'});
      return {ok:true,marked:true,doorId:id,doorStatus:engine.getDoorStatus(id)};
    }
    return {ok:false,reason:'missing-storage-door'};
  },
  medicalStorageLockedAttempt(now){
    if(storageDoorIndex<0)return {ok:false,reason:'missing-storage-door'};
    const id='d'+storageDoorIndex;engine.setDoorStatus(id,'locked',now===undefined?nowMs():now);
    return {ok:true,doorId:id,status:engine.getDoorStatus(id)};
  },
  nurseUnlock(now){
    if(storageDoorIndex<0)return {ok:false,reason:'missing-storage-door'};
    const id='d'+storageDoorIndex;engine.setDoorStatus(id,'unlocked',now===undefined?nowMs():now);
    return {ok:true,doorId:id,status:engine.getDoorStatus(id)};
  },
  discoverCargoElevator(){return {ok:engine.discoverElevator('elevator-cargo')};}
};
// ---- runtime observation (scientist encounter) ----------------------------
let runtimeAudit=null,lastAuditAt=-Infinity,lastLockedSeen=false;
const scientistLines=((win.B2InitialScientist&&win.B2InitialScientist.lines)||[]).filter(l=>l[2]==='Scientist');
const lockdownCue=scientistLines.find(l=>Math.abs(l[0]-8.556)<.02)||scientistLines[1]||null;
function pollRuntime(now){
  const R=runtime();if(!R||!R.ready)return;
  const locked=isLocked();
  if(now-lastAuditAt>=120||locked!==lastLockedSeen){
    lastAuditAt=now;lastLockedSeen=locked;
    try{runtimeAudit=R.audit();}catch(e){}
  }
  if(!runtimeAudit)return;
  const g=runtimeAudit.guide||{},a=runtimeAudit.state||{};
  if(g.stage==='dialogue'||g.stage==='complete'||a.state==='speaking'||a.state==='complete'||a.completed){
    const prev=engine.getPoi('scientist');
    engine.setPoi('scientist',{x:chamberDoor?chamberDoor.x:0,z:chamberDoor?chamberDoor.z:0,label:'SCIENTIST',status:prev&&prev.status==='completed'?'completed':'active'},now);
  }
  if(a.state==='speaking'&&lockdownCue&&typeof a.age==='number'&&a.age>=lockdownCue[0]-.10&&chamberIndex>=0){
    engine.setDoorStatus('d'+chamberIndex,'locked',now);
  }
}
// ---- pause integration ----------------------------------------------------
const nativeRAF=win.requestAnimationFrame.bind(win);
let frameGatePaused=false;const frameQueue=[];
const audioContexts=new Set();
for(const key of ['AudioContext','webkitAudioContext']){
  const Orig=win[key];if(typeof Orig!=='function')continue;
  const Wrapped=function(){const ctx=new Orig(...arguments);audioContexts.add(ctx);return ctx;};
  Wrapped.prototype=Orig.prototype;try{Object.setPrototypeOf(Wrapped,Orig);}catch(e){}
  win[key]=Wrapped;
}
let suspendedByMap=[],savedBreachClock=0,savedFlickerState=true;
function pauseFrames(){frameGatePaused=true;}
function resumeFrames(){
  if(!frameGatePaused)return;frameGatePaused=false;
  const q=frameQueue.splice(0);
  for(const cb of q)nativeRAF(cb);
}
function onOpenFull(){
  const wasRunning=isGameplayRunning();
  try{resetSticks();}catch(e){}
  savedBreachClock=breachClock;savedFlickerState=breachFlickerState;
  pauseFrames();
  suspendedByMap=[];
  for(const c of audioContexts){
    if(c.state==='running'){suspendedByMap.push(c);try{const pr=c.suspend();if(pr&&pr.catch)pr.catch(()=>{});}catch(e){}}
  }
  return {wasRunning};
}
function onCloseFull(token){
  breachClock=savedBreachClock;breachFlickerState=savedFlickerState;
  const ctxs=suspendedByMap;suspendedByMap=[];
  for(const c of ctxs){try{const pr=c.resume();if(pr&&pr.catch)pr.catch(()=>{});}catch(e){}}
  if(!token||token.wasRunning)resumeFrames();
}
// ---- FB-006 touch + pointer joystick input --------------------------------
// The scene binds its joysticks once at load. This layer binds the same two
// sticks again with one clean state machine per stick: touch events are the
// primary path on touch devices (iPhone Safari) and pointer events are the
// primary path elsewhere, with mouse fallback. Both layers write the same
// moveStick/lookStick state, so movement and look work on either path.
const inputStatus={mode:'none',bound:[],lastMove:0};
function bindSticks(){
  const hasTouch=('ontouchstart' in win)||!!(win.navigator&&win.navigator.maxTouchPoints>0);
  inputStatus.mode=hasTouch?'touch-primary':'pointer-primary';
  if(typeof doc==='undefined')return;
  const defs=[['move',typeof moveStick!=='undefined'?moveStick:null],['look',typeof lookStick!=='undefined'?lookStick:null]];
  for(const [id,state] of defs){
    const el=doc.getElementById(id);if(!el||!state||el.dataset.fb006Stick)continue;
    el.dataset.fb006Stick='1';
    const knob=el.querySelector('.knob');let active=null;
    function blocked(){try{return !!(signReading||activeTerminal!==null)}catch(e){return false}}
    function apply(cx,cy){
      const r=el.getBoundingClientRect();
      let x=cx-r.left-r.width/2,y=cy-r.top-r.height/2;
      const radius=Math.max(32,r.width*.31),len=Math.hypot(x,y);
      if(len>radius){x*=radius/len;y*=radius/len;}
      state.x=x/radius;state.y=y/radius;
      if(knob)knob.style.transform='translate(calc(-50% + '+x+'px), calc(-50% + '+y+'px))';
      inputStatus.lastMove=nowMs();
    }
    function reset(){active=null;state.x=0;state.y=0;if(knob)knob.style.transform='translate(-50%,-50%)';}
    function begin(kind,pid,cx,cy){
      if(active||blocked())return false;
      active={kind,id:pid};apply(cx,cy);return true;
    }
    if(hasTouch){
      el.addEventListener('touchstart',e=>{
        if(!e.changedTouches||!e.changedTouches.length)return;
        const t=e.changedTouches[0];
        if(begin('touch',t.identifier,t.clientX,t.clientY)){if(e.cancelable)e.preventDefault();}
      },{passive:false});
      win.addEventListener('touchmove',e=>{
        if(!active||active.kind!=='touch')return;
        const list=e.touches||[];let t=null;
        for(let i=0;i<list.length;i++)if(list[i].identifier===active.id){t=list[i];break;}
        if(!t){reset();return;}
        if(e.cancelable)e.preventDefault();apply(t.clientX,t.clientY);
      },{capture:true,passive:false});
      for(const ev of ['touchend','touchcancel']){
        win.addEventListener(ev,e=>{
          if(!active||active.kind!=='touch')return;
          const list=e.touches||[];
          for(let i=0;i<list.length;i++)if(list[i].identifier===active.id)return;
          reset();
        },{capture:true});
      }
    }
    el.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'&&hasTouch)return;
      if(begin('pointer',e.pointerId,e.clientX,e.clientY)){
        if(e.cancelable)e.preventDefault();
        try{el.setPointerCapture(e.pointerId);}catch(err){}
      }
    },{passive:false});
    win.addEventListener('pointermove',e=>{
      if(active&&active.kind==='pointer'&&active.id===e.pointerId){if(e.cancelable)e.preventDefault();apply(e.clientX,e.clientY);}
    },{capture:true,passive:false});
    for(const ev of ['pointerup','pointercancel','lostpointercapture']){
      win.addEventListener(ev,e=>{if(active&&active.kind==='pointer'&&active.id===e.pointerId)reset();},{capture:true});
    }
    if(!win.PointerEvent){
      el.addEventListener('mousedown',e=>{if(begin('mouse',1,e.clientX,e.clientY)&&e.cancelable)e.preventDefault();},{passive:false});
      win.addEventListener('mousemove',e=>{if(active&&active.kind==='mouse')apply(e.clientX,e.clientY);},{capture:true});
      win.addEventListener('mouseup',()=>{if(active&&active.kind==='mouse')reset();},{capture:true});
    }
    if(Array.isArray(stickResets))stickResets.push(reset);
    inputStatus.bound.push(id);
  }
}
bindSticks();
// FB-006 responsive HUD guards for small landscape screens and touch input.
(function(){
  try{
    const s=doc.createElement('style');s.id='fb006-hud-style';
    s.textContent='@media (orientation:landscape){#rotate{display:none!important}#move,#look{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}}#move .knob,#look .knob{pointer-events:none}#useButton,#move,#look{touch-action:none}@media (orientation:landscape) and (max-height:430px){:root{--hud-h:clamp(56px,19dvh,84px)}}';
    doc.head.append(s);
  }catch(e){}
})();
// Ask capable browsers for landscape on the first touch; iPhone Safari rotates
// through the system orientation setting and ignores this gracefully.
let landscapeAsked=false;
function preferLandscape(){
  if(landscapeAsked)return;landscapeAsked=true;
  try{
    const so=win.screen&&win.screen.orientation;
    if(so&&typeof so.lock==='function'){const p=so.lock('landscape');if(p&&p.catch)p.catch(()=>{});}
  }catch(e){}
}
for(const ev of ['pointerdown','touchstart','keydown'])win.addEventListener(ev,preferLandscape,{capture:true,passive:true,once:true});
// ---- create engine and bind the real scene --------------------------------
engine=E.createEngine({
  floorId:'B2',roleLabel:'ROOKIE AGENT',window:win,width:FW,height:FH,cellSize:FC,
  zoneAt,zoneKind,zoneLabel,doors:doorList,elevators,
  player:playerState,
  canDiscoverDoor,
  canInteract:isGameplayRunning,
  isMapHidden:isCut,
  isObscured:()=>isCut()||isLocked()||isReading()||doc.hidden,
  onOpenFull,onCloseFull,
  onFrame:now=>{pollRuntime(now);}
});
const origTick=win.tick,origStepDoors=win.stepDoors,origUpdateInteraction=win.updateInteraction;
const origUpdateHandMotion=win.updateHandMotion,origAdvanceUnstable=win.advanceUnstable,origRender=win.render;
if(typeof origTick==='function')win.tick=function(){if(engine.state.fullOpen)return;return origTick.apply(this,arguments);};
if(typeof origStepDoors==='function')win.stepDoors=function(){if(engine.state.fullOpen)return false;return origStepDoors.apply(this,arguments);};
if(typeof origUpdateInteraction==='function')win.updateInteraction=function(){if(engine.state.fullOpen)return;return origUpdateInteraction.apply(this,arguments);};
if(typeof origUpdateHandMotion==='function')win.updateHandMotion=function(){if(engine.state.fullOpen)return;return origUpdateHandMotion.apply(this,arguments);};
if(typeof origAdvanceUnstable==='function')win.advanceUnstable=function(){if(engine.state.fullOpen)return false;return origAdvanceUnstable.apply(this,arguments);};
if(typeof origRender==='function')win.render=function(){if(engine.state.fullOpen)return;return origRender.apply(this,arguments);};
if(typeof B2Acoustics==='object'&&B2Acoustics){
  for(const name of ['mix','advanceFeet']){
    const fn=B2Acoustics[name];if(typeof fn!=='function')continue;
    B2Acoustics[name]=function(){if(engine.state.fullOpen)return false;return fn.apply(this,arguments);};
  }
}
let deniedDoor=null;
const R=runtime();
if(R&&typeof R.denyDoor==='function'){
  const origDeny=R.denyDoor;R.denyDoor=function(D){const res=origDeny.apply(this,arguments);if(res)deniedDoor=D;return res;};
}
if(R&&typeof R.tick==='function'){
  const origRuntimeTick=R.tick;R.tick=function(){if(engine.state.fullOpen)return false;return origRuntimeTick.apply(this,arguments);};
}
const origUseDoor=win.useDoor;
if(typeof origUseDoor==='function')win.useDoor=function(D){
  if(engine.state.fullOpen)return false;
  deniedDoor=null;const res=origUseDoor.apply(this,arguments),i=D?FDOORS.indexOf(D):-1;
  if(res&&i>=0)engine.setDoorStatus('d'+i,'unlocked',nowMs());
  else if(!res&&D&&deniedDoor===D&&D===chamberDoor&&i>=0)engine.setDoorStatus('d'+i,'locked',nowMs());
  return res;
};
// Install the frame gate after the engine has captured the native rAF, so the
// map's own UI loop (pulses, redraws, resizing) keeps running while gameplay pauses.
win.requestAnimationFrame=function(cb){
  if(frameGatePaused){frameQueue.push(cb);return -100000-frameQueue.length;}
  return nativeRAF(cb);
};
const origCheckpointReset=win.checkpointReset||win.reset;
if(typeof origCheckpointReset==='function'){
  const wrappedReset=function(){
    if(engine.state.fullOpen)engine.closeFull();
    const wasLocked=isLocked();
    const res=origCheckpointReset.apply(this,arguments);
    if(!wasLocked)engine.resetRun();
    return res;
  };
  win.checkpointReset=wrappedReset;win.reset=wrappedReset;
}
const api={
  mode:'rookie',engine,events,onPatientDoorPassage:patientDoorPassage,
  getDoorStatus(id){return engine.getDoorStatus(id)},
  isDoorDiscovered(id){return engine.isDoorDiscovered(id)},
  getPoi(id){return engine.getPoi(id)},
  status(){
    const st=engine.status();
    return Object.assign(st,{
      runtime:{ready:!!(runtime()&&runtime().ready),locked:isLocked(),cut:isCut(),reading:isReading(),busy:isBusy(),audit:runtimeAudit?{stage:runtimeAudit.guide&&runtimeAudit.guide.stage,state:runtimeAudit.state&&runtimeAudit.state.state,age:runtimeAudit.state&&runtimeAudit.state.age,completed:runtimeAudit.state&&runtimeAudit.state.completed}:null},
      hiddenByCut:isCut(),gameplayRunning:isGameplayRunning(),frameGatePaused,
      audioSuspended:suspendedByMap.length,audioContexts:audioContexts.size,
      input:{mode:inputStatus.mode,bound:inputStatus.bound.slice(),lastMove:inputStatus.lastMove},engineVersion:window.FreebuffMap?window.FreebuffMap.version:null,
      protectedDoors:[...protectedForWitness],
      chamberDoor:chamberIndex>=0?'d'+chamberIndex:null,mainExit:mainExitIndex>=0?'d'+mainExitIndex:null,
      storageDoor:storageDoorIndex>=0?'d'+storageDoorIndex:null,
      lockdownCue:lockdownCue?lockdownCue[0]:null
    });
  }
};
window.FreebuffB2Map=api;
window.FREEBUFF_B2_MAP_READY=true;
})();

;}
/* FB-010 Freebuff reusable global objective engine v1.
 * Sublevel-independent objective tracking and progression. No B2 code, no DOM,
 * no storage: gameplay systems stay authoritative and call the documented
 * methods below (or a floor adapter does it for them).
 *
 * Concept
 *   An objective is registered once with a stable, namespaced id
 *   ("<sublevel>.<name>", for example "b2.investigate-facility").
 *   State per objective: discovered -> active -> completed.
 *     - discovered: Frank has learned about it. Undiscovered objectives are
 *       hidden from every player-facing query.
 *     - active: discovered, not completed and every prerequisite is completed.
 *       Only active objectives are listed in the PRIMARY / OPTIONAL sections.
 *     - completed: the objective's gameplay condition or every required
 *       sub-objective is satisfied. Completion is final until a checkpoint
 *       restore or reset() replaces the state.
 *   A discovered objective whose prerequisites are not yet complete stays
 *   pending (hidden, no notification) and activates automatically when its
 *   prerequisites complete.
 *
 * API (window.FreebuffObjectives):
 *   createObjectiveEngine(options) -> engine
 *     engine.registerObjective(def) / registerObjectives(defs)
 *     engine.setCondition(objectiveId, fn)      deterministic completion condition
 *     engine.evaluate(objectiveId, facts)        run the registered condition
 *     engine.discover(objectiveId)               safe to repeat
 *     engine.updateSubObjective(id, stepId, done=true)  safe to repeat
 *     engine.complete(objectiveId, meta)         safe to repeat
 *     engine.refreshAvailability()
 *     engine.isPrerequisitesSatisfied(objectiveId) -> {ok, satisfied, missing}
 *     engine.isDiscovered/isActive/isCompleted/has/getDefinition/getObjective/getState
 *     engine.list({sublevel, includeUndiscovered})
 *     engine.getVisible(sublevel) -> {primary, optional, completed}
 *     engine.exportState() / engine.importState(snapshot) / engine.reset()
 *     engine.on(type, fn) -> unsubscribe
 *         types: change, discovered, activated, step, completed, notification,
 *                restore, reset
 *     engine.onNotification(fn) -> unsubscribe   same as on('notification', fn)
 *     engine.setSoundHook(fn|null)               optional audio hook, default none
 *     engine.setMapPoiHook(fn|null)              optional map association hook
 *     engine.status()
 *
 * Objective definition
 *   { id:'b2.example', sublevel:'B2', kind:'primary'|'optional',
 *     title:'...', description:'...', prerequisites:['b2.other'],
 *     steps:[{id:'step-a', title:'...'}, {id:'step-b', title:'...', optional:true}],
 *     condition:function(facts){ return true|false } }
 *   Steps are required unless optional:true. The parent completes only when
 *   every required step is done; steps may complete in any order. An objective
 *   without steps completes through complete() or a registered condition.
 *   complete() from an explicit gameplay event does not require step flags.
 *
 * Notifications
 *   Emitted once per real state transition, never for repeated calls, never by
 *   query methods, importState() or restore:
 *     { kind:'new'|'optional'|'updated'|'complete',
 *       category:'NEW OBJECTIVE'|'OPTIONAL OBJECTIVE'|'OBJECTIVE UPDATED'|'OBJECTIVE COMPLETE',
 *       objectiveId, title, at }
 *   No sound is played here. setSoundHook(fn) receives the same event object.
 *
 * State document (schema DUMB-OBJECTIVES v1)
 *   { schema:'DUMB-OBJECTIVES', schemaVersion:1,
 *     objectives:{ "<id>":{discovered:true, active:bool, completed:bool,
 *                          steps:{"<stepId>":bool}} } }
 *   Only discovered objectives are stored. Entries for objective ids that are
 *   not registered in the current session are preserved and exported again
 *   (future sublevels / campaign history). importState() replaces the whole
 *   state from the snapshot, so objectives discovered or completed after the
 *   snapshot disappear when it is restored.
 */
(function(root){
'use strict';
if(root.FreebuffObjectives)return;
var ENGINE='FreebuffObjectives',ENGINE_VERSION=1,SCHEMA='DUMB-OBJECTIVES',SCHEMA_VERSION=1;
var KINDS=['primary','optional'];
var CATEGORY={new:'NEW OBJECTIVE',optional:'OPTIONAL OBJECTIVE',updated:'OBJECTIVE UPDATED',complete:'OBJECTIVE COMPLETE'};

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function clone(v){return v===undefined?undefined:JSON.parse(JSON.stringify(v));}
function unique(list){var out=[],seen={};for(var i=0;i<list.length;i++){var v=list[i];if(!seen[v]){seen[v]=1;out.push(v);}}return out;}

function normalizeDefinition(def){
  if(!isObj(def))throw Error('FB-010 objectives: definition must be an object');
  if(typeof def.id!=='string'||!def.id)throw Error('FB-010 objectives: definition needs a stable id');
  if(typeof def.sublevel!=='string'||!def.sublevel)throw Error('FB-010 objectives: '+def.id+' needs a sublevel');
  var prefix=def.sublevel.toLowerCase()+'.';
  if(def.id.indexOf(prefix)!==0)throw Error('FB-010 objectives: id "'+def.id+'" must start with "'+prefix+'" so sublevel ids cannot collide');
  if(typeof def.title!=='string'||!def.title)throw Error('FB-010 objectives: '+def.id+' needs a title');
  var kind=def.kind===undefined?'primary':def.kind;
  if(KINDS.indexOf(kind)<0)throw Error('FB-010 objectives: '+def.id+' kind must be primary or optional');
  var prerequisites=Array.isArray(def.prerequisites)?unique(def.prerequisites.map(String)):[];
  if(prerequisites.indexOf(def.id)>=0)throw Error('FB-010 objectives: '+def.id+' cannot require itself');
  var steps=[],stepIds={};
  if(def.steps!==undefined){
    if(!Array.isArray(def.steps))throw Error('FB-010 objectives: '+def.id+' steps must be a list');
    for(var i=0;i<def.steps.length;i++){
      var s=def.steps[i];
      if(typeof s==='string')s={id:s,title:s};
      if(!isObj(s)||typeof s.id!=='string'||!s.id)throw Error('FB-010 objectives: '+def.id+' has an invalid step');
      if(stepIds[s.id])throw Error('FB-010 objectives: '+def.id+' has duplicate step '+s.id);
      stepIds[s.id]=1;
      steps.push({id:s.id,title:typeof s.title==='string'&&s.title?s.title:s.id,optional:!!s.optional});
    }
  }
  return {
    id:def.id,sublevel:def.sublevel,kind:kind,title:def.title,
    description:typeof def.description==='string'?def.description:'',
    prerequisites:prerequisites,steps:steps,
    condition:typeof def.condition==='function'?def.condition:null,
    order:0
  };
}

function createObjectiveEngine(options){
  options=options||{};
  var defs={},order=[],state={},preserved={},conditions={},listeners={};
  var soundHook=null,mapPoiHook=null;
  var now=typeof options.now==='function'?options.now:function(){return Date.now();};
  var lastError=null;

  function emit(type,payload){
    var list=listeners[type];if(!list||!list.length)return;
    var copy=list.slice();
    for(var i=0;i<copy.length;i++){try{copy[i](payload);}catch(e){lastError='listener '+type+': '+e.message;}}
  }
  function changed(){emit('change',{type:'change'});}
  function notify(kind,def){
    var n={kind:kind,category:CATEGORY[kind],objectiveId:def.id,title:def.title,at:now()};
    emit('notification',n);
    if(soundHook){try{soundHook(n);}catch(e){lastError='sound hook: '+e.message;}}
    return n;
  }
  function ensure(id){
    if(!state[id])state[id]={discovered:false,active:false,completed:false,steps:{}};
    return state[id];
  }
  function defOrThrow(id){
    var d=defs[id];if(!d)throw Error('FB-010 objectives: unknown objective "'+id+'"');return d;
  }
  function missingPrerequisites(def){
    var missing=[];
    for(var i=0;i<def.prerequisites.length;i++){
      var p=def.prerequisites[i],ps=state[p];
      if(!ps||!ps.completed)missing.push(p);
    }
    return missing;
  }
  function requiredStepsDone(def,st){
    for(var i=0;i<def.steps.length;i++){
      var s=def.steps[i];
      if(s.optional)continue;
      if(!st.steps||!st.steps[s.id])return false;
    }
    return true;
  }
  function hasRequiredSteps(def){
    for(var i=0;i<def.steps.length;i++)if(!def.steps[i].optional)return true;
    return false;
  }

  // Activates discovered objectives whose prerequisites are now complete.
  // Notifications are emitted unless silent (restore).
  function refreshActive(silent){
    var activated=[];
    for(var i=0;i<order.length;i++){
      var def=defs[order[i]],st=state[def.id];
      if(!st||!st.discovered||st.completed)continue;
      var ready=missingPrerequisites(def).length===0;
      if(ready&&!st.active){
        st.active=true;activated.push(def.id);
        if(!silent){emit('activated',{objectiveId:def.id,title:def.title,kind:def.kind});notify(def.kind==='optional'?'optional':'new',def);}
      }else if(!ready&&st.active){st.active=false;}
    }
    return activated;
  }

  function registerObjective(def){
    var norm=normalizeDefinition(def);
    var existing=defs[norm.id];
    if(existing){
      // Identical re-registration is safe; a conflicting definition is an error.
      var a=JSON.stringify({s:existing.sublevel,k:existing.kind,t:existing.title,d:existing.description,p:existing.prerequisites,st:existing.steps});
      var b=JSON.stringify({s:norm.sublevel,k:norm.kind,t:norm.title,d:norm.description,p:norm.prerequisites,st:norm.steps});
      if(a!==b)throw Error('FB-010 objectives: objective "'+norm.id+'" is already registered with a different definition');
      return {ok:true,id:norm.id,already:true};
    }
    norm.order=order.length;
    defs[norm.id]=norm;order.push(norm.id);
    if(norm.condition)conditions[norm.id]=norm.condition;
    // A preserved entry from a saved campaign (future sublevel) is adopted silently.
    if(preserved[norm.id]){
      var rec=preserved[norm.id];delete preserved[norm.id];
      state[norm.id]=normalizeRecord(norm,rec);
      var st=state[norm.id];
      st.active=!!(st.discovered&&!st.completed&&missingPrerequisites(norm).length===0);
    }
    return {ok:true,id:norm.id,already:false};
  }
  function registerObjectives(defsList){
    if(!Array.isArray(defsList))return {ok:false,reason:'not-a-list'};
    var out=[];for(var i=0;i<defsList.length;i++)out.push(registerObjective(defsList[i]));
    return {ok:true,registered:out};
  }
  function normalizeRecord(def,rec){
    var st={discovered:!!(rec&&rec.discovered),active:false,completed:!!(rec&&rec.completed),steps:{}};
    if(st.completed)st.discovered=true;
    var srcSteps=rec&&isObj(rec.steps)?rec.steps:{};
    for(var i=0;i<def.steps.length;i++){
      var id=def.steps[i].id;st.steps[id]=!!srcSteps[id];
    }
    return st;
  }

  function setCondition(id,fn){
    defOrThrow(id);
    if(fn===null||fn===undefined){delete conditions[id];return {ok:true,id,cleared:true};}
    if(typeof fn!=='function')return {ok:false,reason:'not-a-function'};
    conditions[id]=fn;return {ok:true,id};
  }
  function evaluate(id,facts){
    var def=defOrThrow(id),st=state[id];
    if(st&&st.completed)return {ok:true,id,completed:true,changed:false};
    var fn=conditions[id];if(typeof fn!=='function')return {ok:true,id,completed:false,changed:false,reason:'no-condition'};
    var result=false;try{result=!!fn(facts||{});}catch(e){lastError='condition '+id+': '+e.message;return {ok:false,id,completed:false,changed:false,reason:'condition-error'};}
    if(!result)return {ok:true,id,completed:false,changed:false};
    var r=complete(id,{source:'condition'});return {ok:true,id,completed:true,changed:r.changed};
  }
  function evaluateAll(facts){
    var out=[];for(var i=0;i<order.length;i++)out.push(evaluate(order[i],facts));
    return out;
  }

  function discover(id){
    var def=defOrThrow(id),st=ensure(id);
    if(st.discovered){
      // Already known: still make sure availability is in sync (safe repeat).
      refreshActive(false);
      return {ok:true,id,changed:false,reason:'already-discovered',active:state[id].active,completed:state[id].completed};
    }
    st.discovered=true;
    var ready=missingPrerequisites(def).length===0;
    emit('discovered',{objectiveId:id,title:def.title,kind:def.kind});
    if(ready){
      st.active=true;
      emit('activated',{objectiveId:id,title:def.title,kind:def.kind});
      notify(def.kind==='optional'?'optional':'new',def);
    }
    changed();
    return {ok:true,id,changed:true,active:st.active,pendingPrerequisite:!ready,completed:false};
  }

  // Internal completion; caller has checked that the objective is not complete.
  function finish(def,meta){
    var st=ensure(def.id);
    st.discovered=true;st.completed=true;st.active=false;
    // Completion notification first, then dependent activation notifications.
    emit('completed',{objectiveId:def.id,title:def.title,kind:def.kind,meta:meta||null});
    notify('complete',def);
    var dependents=refreshActive(false);
    changed();
    return {ok:true,id:def.id,changed:true,completed:true,activatedDependents:dependents};
  }
  function complete(id,meta){
    var def=defOrThrow(id),st=ensure(id);
    if(st.completed)return {ok:true,id,changed:false,reason:'already-completed',completed:true};
    return finish(def,meta);
  }

  function updateSubObjective(id,stepId,done){
    var def=defOrThrow(id),st=ensure(id);
    if(done===undefined)done=true;else done=!!done;
    var step=null;for(var i=0;i<def.steps.length;i++)if(def.steps[i].id===stepId)step=def.steps[i];
    if(!step)return {ok:false,id,stepId,reason:'unknown-step'};
    if(!st.discovered)return {ok:false,id,stepId,reason:'not-discovered'};
    if(st.completed&&done)return {ok:true,id,stepId,changed:false,reason:'already-completed',completed:true};
    var prev=!!st.steps[stepId];
    if(prev===done)return {ok:true,id,stepId,changed:false,completed:st.completed,stepDone:done};
    st.steps[stepId]=done;
    if(done&&hasRequiredSteps(def)&&requiredStepsDone(def,st)){
      var fin=finish(def,{source:'steps'});
      return {ok:true,id,stepId,changed:true,stepDone:true,completed:true,objectiveChanged:fin.changed};
    }
    emit('step',{objectiveId:id,stepId:stepId,done:done,title:def.title});
    if(done)notify('updated',def);
    changed();
    return {ok:true,id,stepId,changed:true,stepDone:done,completed:false};
  }

  function isDiscovered(id){return !!(state[id]&&state[id].discovered);}
  function isActive(id){return !!(state[id]&&state[id].active);}
  function isCompleted(id){return !!(state[id]&&state[id].completed);}
  function isPrerequisitesSatisfied(id){
    var def=defs[id];if(!def)return {ok:false,reason:'unknown-objective',satisfied:false,missing:[]};
    var missing=missingPrerequisites(def);
    return {ok:true,id,satisfied:missing.length===0,missing};
  }

  function getObjective(id){
    var def=defs[id];if(!def)return null;
    var st=state[id]||{discovered:false,active:false,completed:false,steps:{}};
    return {
      id:def.id,sublevel:def.sublevel,kind:def.kind,title:def.title,description:def.description,
      prerequisites:def.prerequisites.slice(),
      steps:def.steps.map(function(s){return {id:s.id,title:s.title,optional:!!s.optional,done:!!(st.steps&&st.steps[s.id])};}),
      discovered:!!st.discovered,active:!!st.active,completed:!!st.completed
    };
  }
  function getState(id){
    var def=defs[id];if(!def)return null;
    var st=state[id];if(!st)return {discovered:false,active:false,completed:false,steps:{}};
    var steps={};for(var i=0;i<def.steps.length;i++)steps[def.steps[i].id]=!!(st.steps&&st.steps[def.steps[i].id]);
    return {discovered:!!st.discovered,active:!!st.active,completed:!!st.completed,steps:steps};
  }
  function list(filter){
    filter=filter||{};
    var out=[];
    for(var i=0;i<order.length;i++){
      var def=defs[order[i]];
      if(filter.sublevel&&def.sublevel!==filter.sublevel)continue;
      if(!filter.includeUndiscovered&&!isDiscovered(def.id))continue;
      out.push(getObjective(def.id));
    }
    return out;
  }
  function getVisible(sublevel){
    var out={primary:[],optional:[],completed:[]};
    for(var i=0;i<order.length;i++){
      var def=defs[order[i]],obj=getObjective(def.id);
      if(!obj.discovered)continue;
      if(sublevel&&def.sublevel!==sublevel)continue;
      if(obj.completed){out.completed.push(obj);continue;}
      if(!obj.active)continue;
      if(def.kind==='optional')out.optional.push(obj);else out.primary.push(obj);
    }
    return out;
  }

  function exportState(){
    var entries={};
    for(var i=0;i<order.length;i++){
      var id=order[i],st=state[id];
      if(!st||!st.discovered)continue;
      entries[id]=getState(id);
    }
    for(var pid in preserved)if(Object.prototype.hasOwnProperty.call(preserved,pid))entries[pid]=clone(preserved[pid]);
    return {schema:SCHEMA,schemaVersion:SCHEMA_VERSION,objectives:entries};
  }

  function importState(snapshot,opts){
    opts=opts||{};
    if(!isObj(snapshot))return {ok:false,reason:'missing-state'};
    if(snapshot.schema!==undefined&&snapshot.schema!==SCHEMA)return {ok:false,reason:'unknown-schema'};
    if(snapshot.schemaVersion!==undefined&&snapshot.schemaVersion!==SCHEMA_VERSION)return {ok:false,reason:'incompatible-version'};
    var entries=snapshot.objectives;
    if(!isObj(entries))return {ok:false,reason:'missing-objectives'};
    // Replace the whole state: anything discovered after the snapshot disappears.
    state={};preserved={};
    var warnings=[],restored=0,kept=0;
    for(var id in entries){
      if(!Object.prototype.hasOwnProperty.call(entries,id))continue;
      var rec=entries[id];
      if(!isObj(rec)){warnings.push('skip-entry:'+id);continue;}
      if(defs[id]){
        state[id]=normalizeRecord(defs[id],rec);
        restored++;
      }else{
        preserved[id]={discovered:!!rec.discovered,active:!!rec.active,completed:!!rec.completed,steps:isObj(rec.steps)?clone(rec.steps):{}};
        kept++;
      }
    }
    for(var i=0;i<order.length;i++){
      var d=defs[order[i]],st=state[d.id];
      if(!st||!st.discovered)continue;
      if(st.completed)st.active=false;
      else st.active=missingPrerequisites(d).length===0;
    }
    if(!opts.silent){emit('restore',{restored:restored,preserved:kept});changed();}
    return {ok:true,restored:restored,preserved:kept,warnings:warnings};
  }

  function reset(){
    state={};preserved={};
    emit('reset',{});
    changed();
    return {ok:true};
  }

  function on(type,fn){
    if(typeof fn!=='function')return function(){};
    if(!listeners[type])listeners[type]=[];
    listeners[type].push(fn);
    return function(){var l=listeners[type]||[],i=l.indexOf(fn);if(i>=0)l.splice(i,1);};
  }
  function status(){
    var discovered=0,active=0,completed=0,pending=0;
    for(var i=0;i<order.length;i++){
      var st=state[order[i]];if(!st||!st.discovered)continue;
      discovered++;if(st.completed)completed++;else if(st.active)active++;else pending++;
    }
    return {
      engine:ENGINE,version:ENGINE_VERSION,schema:SCHEMA,schemaVersion:SCHEMA_VERSION,
      registered:order.length,discovered:discovered,active:active,completed:completed,
      pendingPrerequisite:pending,preserved:Object.keys(preserved).length,
      registeredIds:order.slice(),lastError:lastError,
      soundHook:!!soundHook,mapPoiHook:!!mapPoiHook
    };
  }

  return {
    engine:ENGINE,version:ENGINE_VERSION,schema:SCHEMA,schemaVersion:SCHEMA_VERSION,
    registerObjective:registerObjective,registerObjectives:registerObjectives,
    setCondition:setCondition,evaluate:evaluate,evaluateAll:evaluateAll,
    discover:discover,updateSubObjective:updateSubObjective,complete:complete,
    refreshAvailability:function(){var a=refreshActive(false);if(a.length)changed();return {ok:true,activated:a};},
    isPrerequisitesSatisfied:isPrerequisitesSatisfied,
    isDiscovered:isDiscovered,isActive:isActive,isCompleted:isCompleted,
    has:function(id){return !!defs[id];},getDefinition:function(id){return defs[id]?clone({id:defs[id].id,sublevel:defs[id].sublevel,kind:defs[id].kind,title:defs[id].title,description:defs[id].description,prerequisites:defs[id].prerequisites,steps:defs[id].steps}):null;},
    getObjective:getObjective,getState:getState,list:list,getVisible:getVisible,
    exportState:exportState,importState:importState,reset:reset,on:on,onNotification:function(fn){return on('notification',fn);},
    setSoundHook:function(fn){if(fn!==null&&typeof fn!=='function')return {ok:false,reason:'not-a-function'};soundHook=fn;return {ok:true,enabled:!!fn};},
    setMapPoiHook:function(fn){if(fn!==null&&typeof fn!=='function')return {ok:false,reason:'not-a-function'};mapPoiHook=fn;return {ok:true,enabled:!!fn};},
    getMapPoiHook:function(){return mapPoiHook;},
    status:status
  };
}

root.FreebuffObjectives={
  ENGINE:ENGINE,ENGINE_VERSION:ENGINE_VERSION,SCHEMA:SCHEMA,SCHEMA_VERSION:SCHEMA_VERSION,
  CATEGORY:CATEGORY,KINDS:KINDS.slice(),createObjectiveEngine:createObjectiveEngine
};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffObjectives;
})(typeof window!=='undefined'?window:globalThis);

;
/* FB-011B global objective completion contract + validation v1.
 * Sublevel-independent, DOM-free, storage-free. Load BEFORE the objective
 * adapters (B1 objectives v3 / B2 objectives v4) in the gameplay window.
 *
 * Purpose (Ray's global requirement): every player-facing objective must have
 * an explicitly defined, achievable gameplay completion condition bound to an
 * authoritative event or state. Assignment alone is not a completion path.
 *
 * Contract shape registered per stable objective id:
 *   {
 *     completion:{ kind:'event'|'condition', event:'...' },      // plain objective
 *     completion:{ kind:'steps' },                               // multi-step parent
 *     steps:{ '<stepId>':{ kind:'event'|'condition', event:'...' } },
 *     future:true|false,   // true = documented hook for content not implemented yet
 *     notes:'...'
 *   }
 * A binding without a non-empty event/condition description is invalid, and
 * any registered objective without a contract is reported as missing.
 *
 * Validation:
 *   FreebuffObjectiveContract.validateEngine(engine,{warn:true,source:'...'})
 *     -> {ok, registered, missing:[ids], invalid:[details], futureHooks:[...],
 *         contracts, source, at}
 *   - Checks every registered objective definition in the engine (including
 *     required sub-objective step bindings).
 *   - Missing/invalid contracts are collected in the report. With warn:true a
 *     single console.warn is issued for developers. Nothing is shown to the
 *     player during gameplay (no DOM, no HUD, no player-facing text).
 *   - Future hooks are listed separately and do not mark the report failed:
 *     they document the required hook for unfinished content without
 *     fabricating completion events.
 *   report() -> last validation report, registry() -> contract snapshot.
 *
 * API: register(id,contract), registerMany(map), unregister(id), get(id),
 *      validateEngine(engine,opts), report(), registry(), version.
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffObjectiveContract&&win.FreebuffObjectiveContract.version>=1)return;
var VERSION=1;
var contracts={},lastReport=null;

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function nonEmpty(v){return typeof v==='string'&&v.replace(/\s+/g,' ').trim().length>0;}
function clone(v){return v===undefined?undefined:JSON.parse(JSON.stringify(v));}
function validBinding(b){
  if(!isObj(b))return false;
  if(b.kind==='event')return nonEmpty(b.event);
  if(b.kind==='condition')return nonEmpty(b.condition);
  return false;
}
function normalizeContract(c){
  if(!isObj(c))throw Error('FB-011B contract: contract must be an object');
  var out={future:!!c.future,notes:typeof c.notes==='string'?c.notes:'',completion:null,steps:{}};
  if(isObj(c.completion))out.completion={kind:c.completion.kind};
  if(out.completion){
    if(out.completion.kind==='event')out.completion.event=c.completion.event;
    else if(out.completion.kind==='condition')out.completion.condition=c.completion.condition;
    else if(out.completion.kind==='steps')out.completion.kind='steps';
  }
  if(isObj(c.steps)){
    for(var sid in c.steps){
      if(!Object.prototype.hasOwnProperty.call(c.steps,sid))continue;
      var b=c.steps[sid]||{};
      out.steps[sid]={kind:b.kind,future:!!b.future,event:b.event,condition:b.condition,notes:typeof b.notes==='string'?b.notes:''};
    }
  }
  return out;
}
function register(id,contract){
  if(!nonEmpty(id))return {ok:false,reason:'invalid-id'};
  contracts[id]=normalizeContract(contract);
  return {ok:true,id:id};
}
function registerMany(map){
  var out=[];
  if(!isObj(map))return {ok:false,reason:'not-a-map'};
  for(var id in map){if(Object.prototype.hasOwnProperty.call(map,id))out.push(register(id,map[id]));}
  return {ok:true,registered:out};
}
function unregister(id){if(contracts[id]){delete contracts[id];return {ok:true,id:id};}return {ok:false,reason:'unknown-contract'};}
function get(id){return contracts[id]?clone(contracts[id]):null;}
function registry(){return clone(contracts);}

function validateEngine(engine,opts){
  opts=opts||{};
  var at=Date.now(),source=typeof opts.source==='string'?opts.source:'objective-contract-v1';
  var ids=[],missing=[],invalid=[],futureHooks=[],missingSteps=[];
  try{
    var st=engine&&typeof engine.status==='function'?engine.status():null;
    if(st&&Array.isArray(st.registeredIds))ids=st.registeredIds.slice();
  }catch(e){invalid.push({id:'engine',reason:'status-error: '+String(e&&e.message||e)});}
  for(var i=0;i<ids.length;i++){
    var id=ids[i];
    var c=contracts[id];
    if(!c){missing.push(id);continue;}
    var def=null;try{def=engine.getDefinition(id);}catch(e){def=null;}
    var steps=def&&Array.isArray(def.steps)?def.steps:[];
    if(steps.length){
      if(!c.completion||c.completion.kind!=='steps'){
        invalid.push({id:id,reason:'multi-step objective needs completion.kind="steps"'});
      }
      for(var s=0;s<steps.length;s++){
        var step=steps[s];if(!step||step.optional)continue;
        var sb=c.steps&&c.steps[step.id];
        if(!sb){missingSteps.push(id+'.'+step.id);continue;}
        if(!validBinding(sb)){invalid.push({id:id+'.'+step.id,reason:'step lacks event/condition binding'});}
        if(sb.future||c.future)futureHooks.push({objectiveId:id,stepId:step.id,binding:sb.event||sb.condition||'',status:'documented-future-hook',notes:sb.notes||c.notes||''});
      }
      if(c.future&&!steps.length)futureHooks.push({objectiveId:id,binding:c.completion&&(c.completion.event||c.completion.condition)||'',status:'documented-future-hook',notes:c.notes||''});
    }else{
      if(!c.completion||!validBinding(c.completion)){
        invalid.push({id:id,reason:'objective lacks completion event/condition binding'});
      }else if(c.completion.future||c.future){
        futureHooks.push({objectiveId:id,binding:c.completion.event||c.completion.condition||'',status:'documented-future-hook',notes:c.notes||''});
      }
    }
  }
  var ok=missing.length===0&&missingSteps.length===0&&invalid.length===0;
  var report={ok:ok,registered:ids.length,missing:missing,missingSteps:missingSteps,invalid:invalid,futureHooks:futureHooks,
    contracts:Object.keys(contracts).length,source:source,at:at};
  lastReport=report;
  if(opts.warn!==false&&!ok){
    try{
      if(win.console&&typeof win.console.warn==='function'){
        win.console.warn('[FB-011B objective contract] validation failed ('+source+'): '+JSON.stringify({missing:report.missing,missingSteps:report.missingSteps,invalid:report.invalid}));
      }
    }catch(e){}
  }
  return report;
}
function report(){return lastReport?clone(lastReport):null;}

win.FreebuffObjectiveContract={
  version:VERSION,register:register,registerMany:registerMany,unregister:unregister,get:get,
  validateEngine:validateEngine,report:report,registry:registry,bindingValid:validBinding
};
})();

;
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
  ...[['research','Return to the scientist’s chamber'],['escort','Follow the scientist to the cargo lift'],['fight','Survive the descent'],['card','Recover the scientist’s keycard'],['exit','Unlock access to B3']].map(([key,title])=>({id:'b2.'+key,sublevel:SUBLEVEL,kind:'primary',title,description:title+'.'})),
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
    'b2.research':{completion:{kind:'event',event:'Scientist briefing complete'}},
    'b2.escort':{completion:{kind:'event',event:'Cargo descent begins'}},
    'b2.fight':{completion:{kind:'event',event:'Lift stopped after hybrid defeat'}},
    'b2.card':{completion:{kind:'event',event:'Scientist card recovered'}},
    'b2.exit':{completion:{kind:'event',event:'B3 access granted'}},

    'b1.access-b2':{completion:{kind:'steps'},steps:st,
      notes:'Historical B1 objective in B2. Completed only by the real B1->B2 transition; restored as completed history.'},
    'b2.investigate-facility':{completion:{kind:'event',event:'B2 runtime ready and Frank enters the security checkpoint zone (probe.inSecurityRoom: get(px,pz)===security)'},
      notes:'Assigned by syncFromProbe at runtimeReady; completed on entering the checkpoint room.'},
    'b2.locate-research-personnel':{completion:{kind:'event',event:'B2 runtime ready and actual scientist contact: B2BriefingRuntime.audit().guide.triggered===true or briefing state completed'},
      notes:'Assigned at B2 arrival; completed only by the approved scientist briefing contact.'},
    'b2.release-security-interlocks':{completion:{kind:'steps'},
      steps:{
        'interlock-01':{kind:'event',event:'on authoritative interlock completion call FreebuffB2Objectives.events.interlock("01",{completed:true})',notes:'Live B2 panel activation.'},
        'interlock-02':{kind:'event',event:'on authoritative interlock completion call FreebuffB2Objectives.events.interlock("02",{completed:true})',notes:'Live B2 panel activation.'}
      },
      notes:'Assigned by the approved scientist lockdown cue. Completed after both panels.'},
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

;
/* FB-009 Freebuff reusable pause controller v1.
 * Sublevel-independent gameplay pause and resume for the Agent Interface.
 *
 * What it does while paused:
 *  - Holds gameplay requestAnimationFrame callbacks in a queue (the
 *    approved scene's loop reschedules itself through requestAnimationFrame,
 *    so the whole gameplay loop stops). Any rAF wrapper installed earlier
 *    (for example the approved Rookie map frame gate) stays in the chain.
 *  - Freezes performance.now() inside the gameplay window: during the pause
 *    the clock returns the pause-start value, and after resume the paused
 *    duration is subtracted. Gameplay timers that use performance.now()
 *    (combat attack and reload timers, recoveries, animations) therefore do
 *    not advance during the pause and never fire immediately on resume.
 *  - Suspends and resumes the tracked audio contexts through the audio mixer
 *    (see freebuff_agent_audio_v1.js). Web Audio currentTime stops while a
 *    context is suspended, so dialogue and audio playback resume in place.
 *  - Optionally guards named gameplay functions so one pending frame that
 *    was already scheduled before the pause cannot advance gameplay.
 *
 * It does not create checkpoints, reload the page, restart encounters or
 * change gameplay values. Closing resumes the existing state.
 *
 * API: FreebuffAgentPause.create({win, audio, onPause, onResume}) -> controller
 *   controller.pause(reason) / resume() / isPaused() / status()
 *   controller.wrap(win, name, pausedReturnValue)   guard a window function
 *   controller.guard(fn, pausedReturnValue)         wrap any function
 *   controller.realNow()                            unfrozen clock (tests/UI)
 *   controller.clock()                              gameplay clock
 */
(function(root){
'use strict';
if(root.FreebuffAgentPause)return;

function createController(opts){
  opts=opts||{};
  var win=opts.win||root,audio=opts.audio||null,onPause=opts.onPause||null,onResume=opts.onResume||null;
  var perf=win.performance||null;
  var realNow=perf&&typeof perf.now==='function'?perf.now.bind(perf):function(){return Date.now();};
  var prevRAF=typeof win.requestAnimationFrame==='function'?win.requestAnimationFrame.bind(win):null;
  var paused=false,pauseStartReal=0,pausedTotal=0,queue=[],clockInstalled=false,reason=null,pauseCount=0,resumeCount=0;
  var lastPauseError=null;

  function clock(){var t=realNow();return paused?pauseStartReal-pausedTotal:t-pausedTotal;}
  if(perf&&!clockInstalled){
    clockInstalled=true;
    try{
      var desc=Object.getOwnPropertyDescriptor(perf,'now');
      if(!desc||desc.configurable!==false){
        perf.now=function(){return clock();};
        if(perf.now()!==clock())throw Error('assign failed');
      }else throw Error('now not writable');
    }catch(e){
      try{Object.defineProperty(perf,'now',{value:function(){return clock();},configurable:true,writable:true});}catch(e2){try{win.performance=Object.create(perf,{now:{value:function(){return clock();}}});}catch(e3){lastPauseError='clock: '+e.message;}}
    }
  }
  function gatedRAF(cb){
    if(paused){queue.push(cb);return -100000-queue.length;}
    return prevRAF?prevRAF(cb):(setTimeout(function(){cb(realNow());},16));
  }
  if(prevRAF){
    try{win.requestAnimationFrame=gatedRAF;}catch(e){lastPauseError='raf: '+e.message;}
  }

  function pause(r){
    if(paused)return false;
    reason=r||'interface';
    pauseStartReal=realNow();
    paused=true;pauseCount++;
    if(audio&&typeof audio.suspendAll==='function'){try{audio.suspendAll();}catch(e){lastPauseError='audio-suspend: '+e.message;}}
    if(typeof onPause==='function'){try{onPause(reason);}catch(e){lastPauseError='onPause: '+e.message;}}
    return true;
  }
  function resume(){
    if(!paused)return false;
    var held=realNow()-pauseStartReal;
    if(held<0)held=0;
    pausedTotal+=held;
    paused=false;reason=null;resumeCount++;
    if(audio&&typeof audio.resumeAll==='function'){try{audio.resumeAll();}catch(e){lastPauseError='audio-resume: '+e.message;}}
    if(typeof onResume==='function'){try{onResume();}catch(e){lastPauseError='onResume: '+e.message;}}
    var list=queue.splice(0);
    for(var i=0;i<list.length;i++){
      var cb=list[i];
      try{if(prevRAF)prevRAF(cb);else setTimeout(function(){cb(realNow());},0);}catch(e){}
    }
    return true;
  }
  function guard(fn,pausedReturn){
    if(typeof fn!=='function')return fn;
    return function(){
      if(paused)return pausedReturn===undefined?false:pausedReturn;
      return fn.apply(this,arguments);
    };
  }
  function wrap(target,name,pausedReturn){
    if(!target||typeof target[name]!=='function')return false;
    target[name]=guard(target[name],pausedReturn===undefined?false:pausedReturn);
    return true;
  }
  function status(){
    return {
      version:1,paused:paused,reason:reason,queued:queue.length,
      pausedTotal:Math.round(pausedTotal),pauseCount:pauseCount,resumeCount:resumeCount,
      clockInstalled:clockInstalled,lastError:lastPauseError,
      clockNow:Math.round(clock()*100)/100,realNow:Math.round(realNow()*100)/100
    };
  }
  return {version:1,pause:pause,resume:resume,isPaused:function(){return paused;},guard:guard,wrap:wrap,
    realNow:function(){return realNow();},clock:clock,status:status,
    get clockInstalled(){return clockInstalled;}};
}

root.FreebuffAgentPause={version:1,create:createController};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffAgentPause;
})(typeof window!=='undefined'?window:globalThis);

;
/* FB-009 B2 Agent Interface floor adapter v1.
 * Runs INSIDE the B2 gameplay window (added as a script by
 * freebuff_b2_agent_gate_v1.js) after the approved map / save scripts and
 * after freebuff_agent_settings_v1.js, freebuff_agent_audio_v1.js and
 * freebuff_agent_pause_v1.js.
 *
 * This file is the only FB-009 file that knows B2. It connects the reusable
 * Agent Interface core to the approved B2 scene:
 *   - settings -> audio mixer categories, look sensitivity (tick wrapper),
 *     joystick opacity (CSS), Classic 64 filter presentation (CSS);
 *   - pause controller -> rAF gate, frozen gameplay clock, audio suspend,
 *     input reset and guards on the approved scene functions;
 *   - Rookie -> adopts the approved map full-screen content into the unified
 *     interface and opens it through engine.state.fullOpen (no map logic is
 *     changed or copied); minimap prefs stay in freebuff_map_prefs_v1;
 *   - Veteran -> creates the compact PAUSE button at the same safe-area HUD
 *     anchor as the Rookie minimap; no map code, DOM or data is loaded;
 *   - checkpoint restart -> approved FreebuffB2Save.restartFromCheckpoint();
 *   - exit to main menu -> parent FreebuffB2SaveGate.exitToMainMenu().
 *
 * Sublevel hooks for future levels (see FB-009_AGENT_INTERFACE.md):
 *   window.FreebuffAgentHost = { sublevel, role, hasMap, settings, audio,
 *     pause, canPause, enterInterface, setView, leaveInterface,
 *     attachMapContent, getMapPrefs/setMapPrefs, canRestart,
 *     restartCheckpoint, exitToMainMenu, restoreDefaults }
 * A B3 adapter provides the same host object; the interface core never needs
 * to change. FreebuffAgentAudio.setCreationHint('dialogue'|'music') or
 * FreebuffAgentAudio.attach(ctx,'music') connects new audio buses.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffAgentHost)return;
var MODE=win.FREEBUFF_MAP_MODE==='veteran'?'veteran':'rookie';
var SUBLEVEL='B2';
function hasMap(){try{return MODE==='rookie'&&!!(win.FreebuffB2Map&&win.FreebuffB2Map.engine&&win.FreebuffB2Map.engine.state);}catch(e){return false;}}
function audio(){return win.FreebuffAgentAudio&&win.FreebuffAgentAudio.defaultMixer;}
function settingsApi(){return win.FreebuffAgentSettings;}
function pauseApi(){return win.FreebuffAgentPause;}
if(!settingsApi()||!audio()||!pauseApi())throw Error('FB-009 agent core scripts are not loaded');

// ---- input reset ------------------------------------------------------------
function clearInput(){
  try{if(typeof resetSticks==='function')resetSticks();}catch(e){}
  try{if(typeof pendingUse!=='undefined')pendingUse=null;}catch(e){}
  try{if(typeof setHandPose==='function')setHandPose(0);}catch(e){}
  try{if(typeof keys!=='undefined'&&keys&&typeof keys.clear==='function')keys.clear();}catch(e){}
  try{if(typeof moveStick==='object'&&moveStick){moveStick.x=0;moveStick.y=0;}}catch(e){}
  try{if(typeof lookStick==='object'&&lookStick){lookStick.x=0;lookStick.y=0;}}catch(e){}
}

// ---- settings ---------------------------------------------------------------
var settings=settingsApi().createSettingsEngine({});
var lookSensitivity=1;
var styleEl=null;
function ensureStyle(){
  if(styleEl&&styleEl.parentNode)return styleEl;
  styleEl=doc.getElementById('fbagent-b2-style');
  if(!styleEl){styleEl=doc.createElement('style');styleEl.id='fbagent-b2-style';doc.head.appendChild(styleEl);}
  return styleEl;
}
function applyStyle(s){
  var op=Math.max(.25,Math.min(1,Number(s.controls&&s.controls.joystickOpacity)||1));
  var c64=(s.display&&s.display.classic64===false)?'auto':'pixelated';
  ensureStyle().textContent=
    '#move,#look{opacity:'+op+'}'+
    '#screen,#rookieCue,#handLayer .fpHand{image-rendering:'+c64+'!important}';
}
function applySettings(s){
  lookSensitivity=Math.max(.5,Math.min(2,Number(s.controls&&s.controls.lookSensitivity)||1));
  try{audio().apply(s);}catch(e){}
  applyStyle(s);
}
settings.subscribe(function(s){applySettings(s);});

// Briefing voice context: the approved scene creates its AudioContext inside
// the #briefingEnter click handler. Mark that creation as the dialogue bus.
doc.addEventListener('click',function(e){
  var t=e.target;
  if(t&&t.closest&&t.closest('#briefingEnter')){try{audio().setCreationHint('dialogue',150);}catch(err){}}
},true);

// ---- pause controller and B2 guards ----------------------------------------
var pause=pauseApi().create({
  win:win,audio:audio(),
  onPause:function(){clearInput();},
  onResume:function(){clearInput();}
});
(function installGuards(){
  // tick gets look sensitivity on top of the pause guard.
  var prevTick=win.tick;
  if(typeof prevTick==='function'){
    win.tick=function(dt){
      if(pause.isPaused())return false;
      if(lookSensitivity===1||typeof lookStick==='undefined'||!lookStick)return prevTick.apply(this,arguments);
      var sx=lookStick.x,sy=lookStick.y;
      lookStick.x=sx*lookSensitivity;lookStick.y=sy*lookSensitivity;
      try{return prevTick.apply(this,arguments);}finally{lookStick.x=sx;lookStick.y=sy;}
    };
  }
  ['render','stepDoors','updateInteraction','updateHandMotion','advanceUnstable','useDoor','requestAction'].forEach(function(name){
    try{pause.wrap(win,name,false);}catch(e){}
  });
  try{
    if(typeof B2Acoustics==='object'&&B2Acoustics){
      ['mix','advanceFeet'].forEach(function(name){
        var fn=B2Acoustics[name];if(typeof fn!=='function')return;
        B2Acoustics[name]=function(){if(pause.isPaused())return false;return fn.apply(this,arguments);};
      });
    }
  }catch(e){}
  try{
    var R=win.B2BriefingRuntime;
    if(R&&typeof R.tick==='function'){
      var rt=R.tick;R.tick=function(){if(pause.isPaused())return false;return rt.apply(this,arguments);};
    }
  }catch(e){}
})();

// ---- pause permission (cinematics / reading / terminal / busy) -------------
function canPause(){
  try{
    if(doc.hidden||win.b2Locked?.())return false;
    var R=win.B2BriefingRuntime;
    if(!R||!R.ready)return false;
    if(typeof R.locked==='function'&&R.locked())return false;
    var v=win.FrankHUDCheckpointView?win.FrankHUDCheckpointView():null;
    if(v&&v.cut)return false;
    if(typeof signReading!=='undefined'&&signReading)return false;
    if(typeof activeTerminal!=='undefined'&&activeTerminal!==null)return false;
    if(typeof pendingUse!=='undefined'&&pendingUse)return false;
    if(hasMap()){
      var m=win.FreebuffB2Map&&win.FreebuffB2Map.status?win.FreebuffB2Map.status():null;
      if(m&&typeof m.gameplayRunning==='boolean'&&!m.gameplayRunning)return false;
    }
    return true;
  }catch(e){return false;}
}

// ---- Rookie map adoption ----------------------------------------------------
function openMapState(){
  if(!hasMap())return;
  try{
    win.FreebuffB2Map.engine.state.fullOpen=true;
    win.dispatchEvent(new Event('resize'));
  }catch(e){}
}
function closeMapState(){
  if(!hasMap())return;
  try{
    win.FreebuffB2Map.engine.state.fullOpen=false;
    win.dispatchEvent(new Event('resize'));
  }catch(e){}
}
function attachMapContent(mount){
  if(!hasMap()||!mount)return null;
  var full=doc.querySelector('.fbmap-full');
  if(!full)return null;
  var body=full.querySelector('.fbmap-body');
  var legend=full.querySelector('.fbmap-legend');
  var loc=full.querySelector('#fbmap-loc');
  if(body&&mount.body)mount.body.appendChild(body);
  if(legend&&mount.legend)mount.legend.appendChild(legend);
  if(loc&&mount.loc)mount.loc.appendChild(loc);
  // The approved map dialog shell stays in the document but is not shown:
  // its content now lives inside the unified Agent Interface.
  try{full.style.setProperty('display','none','important');}catch(e){}
  full.dataset.fbagentAdopted='true';
  return {full:full,body:body,legend:legend,loc:loc};
}
function getMapPrefs(){
  if(!hasMap())return null;
  try{var p=win.FreebuffB2Map.engine.prefs;return {size:p.size||'medium',hideMinimap:!!p.hideMinimap};}catch(e){return null;}
}
function setMapPrefs(patch){
  if(!hasMap()||!patch)return getMapPrefs();
  try{
    var engine=win.FreebuffB2Map.engine,p=engine.prefs;
    var ratios=win.FreebuffMap&&win.FreebuffMap.SIZE_RATIO;
    if(patch.size&&ratios&&ratios[patch.size])p.size=patch.size;
    if(typeof patch.hideMinimap==='boolean')p.hideMinimap=patch.hideMinimap;
    try{win.localStorage.setItem('freebuff_map_prefs_v1',JSON.stringify({size:p.size,hideMinimap:p.hideMinimap}));}catch(e){}
    win.dispatchEvent(new Event('resize'));
  }catch(e){}
  return getMapPrefs();
}

// ---- interface lifecycle host hooks ----------------------------------------
var uiOpen=false,enterCount=0,leaveCount=0;
function enterInterface(view){
  if(uiOpen)return true;
  if(!canPause())return false;
  enterCount++;
  pause.pause('agent-interface');
  if(hasMap())openMapState();
  uiOpen=true;syncPauseButton();
  return true;
}
function setView(view){
  if(!uiOpen)return;
  if(hasMap()&&view==='map'){
    // Settings hides the map view; returning to MAP requests a fresh draw.
    try{win.dispatchEvent(new Event('resize'));}catch(e){}
  }
}
function leaveInterface(){
  if(!uiOpen&&!pause.isPaused())return false;
  leaveCount++;
  if(hasMap())closeMapState();
  uiOpen=false;
  pause.resume();
  clearInput();
  syncPauseButton();
  return true;
}

// ---- checkpoint restart (approved FB-008 system) ---------------------------
function gateApi(){
  try{return win.parent&&win.parent.FreebuffB2SaveGate?win.parent.FreebuffB2SaveGate:null;}catch(e){return null;}
}
function canRestart(){
  try{
    var g=gateApi();
    if(!g||typeof g.peek!=='function')return false;
    var p=g.peek();
    return !!(p&&p.valid);
  }catch(e){return false;}
}
function restartCheckpoint(){
  var api=win.FreebuffB2Save;
  if(!api||typeof api.restartFromCheckpoint!=='function')return {ok:false,reason:'adapter-missing'};
  // Close the interface first: the approved restore path runs exactly as it
  // does for Continue / dev restart, in the same task before the next frame.
  if(win.FreebuffAgentInterface&&win.FreebuffAgentInterface.isOpen())win.FreebuffAgentInterface.close('restart');
  try{return api.restartFromCheckpoint();}catch(e){return {ok:false,reason:String(e&&e.message||e)};}
}
function exitToMainMenu(){
  var g=gateApi();
  if(!g||typeof g.exitToMainMenu!=='function')return {ok:false,reason:'gate-unavailable'};
  try{var r=g.exitToMainMenu();return r&&typeof r==='object'?r:{ok:true};}catch(e){return {ok:false,reason:String(e&&e.message||e)};}
}
function restoreDefaults(){
  var r=settings.reset();
  if(hasMap())setMapPrefs({size:'medium',hideMinimap:false});
  return r;
}

// ---- Veteran PAUSE button (same HUD anchor as the Rookie minimap) ----------
var pauseBtn=null;
function installPauseButton(){
  if(hasMap()||pauseBtn)return;
  var css='.fbagent-pause{position:fixed;z-index:8;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:0 10px;border:1px solid rgba(137,180,139,.55);border-radius:2px;background:rgba(7,17,12,.58);color:#b9d6b9;font:bold 10px/1 monospace;letter-spacing:.12em;text-shadow:0 0 4px rgba(157,255,138,.25);touch-action:none;cursor:pointer;-webkit-tap-highlight-color:transparent;pointer-events:auto;'
    +'top:calc(env(safe-area-inset-top,0px) + 30px);left:calc(env(safe-area-inset-left,0px) + 10px)}'
    +'.fbagent-pause .bars{display:inline-flex;gap:2px}.fbagent-pause .bars i{display:block;width:3px;height:10px;background:currentColor}'
    +'.fbagent-pause:active{background:#b9ffc0;color:#0a170e}'
    +'.fbagent-pause[data-suppressed="true"]{opacity:.42;pointer-events:none}'
    +'.fbagent-pause[hidden]{display:none!important}';
  var st=doc.createElement('style');st.id='fbagent-pause-style';st.textContent=css;doc.head.appendChild(st);
  pauseBtn=doc.createElement('button');
  pauseBtn.type='button';pauseBtn.id='fbagent-pause';pauseBtn.className='fbagent-pause';
  pauseBtn.setAttribute('role','button');pauseBtn.setAttribute('aria-label','Pause game and open Agent Interface');pauseBtn.title='PAUSE';
  pauseBtn.innerHTML='<span class="bars" aria-hidden="true"><i></i><i></i></span><span>PAUSE</span>';
  doc.body.appendChild(pauseBtn);
  var lastTap=0;
  function tap(e){
    if(e.cancelable)e.preventDefault();e.stopPropagation();
    var t=Date.now();if(t-lastTap<300)return;lastTap=t;
    if(win.FreebuffAgentInterface)win.FreebuffAgentInterface.open('settings');
  }
  pauseBtn.addEventListener('pointerdown',tap,{passive:false});
  pauseBtn.addEventListener('touchstart',tap,{passive:false});
  pauseBtn.addEventListener('click',function(e){if(e.cancelable)e.preventDefault();e.stopPropagation();},{passive:false});
}
function syncPauseButton(){
  if(!pauseBtn)return;
  var overlay=doc.getElementById('briefingLaunch');
  var overlayVisible=!!(overlay&&!overlay.hidden);
  var hide=uiOpen||overlayVisible;
  pauseBtn.hidden=hide;
  pauseBtn.dataset.suppressed=String(!canPause());
}
installPauseButton();
setInterval(syncPauseButton,150);

// ---- Rookie minimap / compact MAP access -----------------------------------
function blockEvt(e){if(e.cancelable)e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}
function mapAccessTarget(t){
  return !!(t&&t.closest&&(t.closest('[data-fbmap-ui="minimap"]')||t.closest('[data-fbmap-ui="compact"]')));
}
function onMapAccess(e){
  if(!hasMap())return;
  if(!mapAccessTarget(e.target))return;
  var iface=win.FreebuffAgentInterface;
  if(!iface)return;
  if(iface.isOpen()){blockEvt(e);return;}
  if(!canPause())return; // cutscene / reading / busy: approved map stays blocked
  blockEvt(e);
  iface.open('map');
}
win.addEventListener('pointerdown',onMapAccess,true);
win.addEventListener('touchstart',onMapAccess,true);
win.addEventListener('click',onMapAccess,true);

// ---- host object ------------------------------------------------------------
var host={
  version:1,
  sublevel:SUBLEVEL,sublevelLabel:SUBLEVEL,
  roleId:MODE,role:MODE==='veteran'?'VETERAN AGENT':'ROOKIE AGENT',
  hasMap:hasMap,
  settings:settings,audio:audio(),pause:pause,
  canPause:canPause,
  isUiOpen:function(){return uiOpen;},
  enterInterface:enterInterface,setView:setView,leaveInterface:leaveInterface,
  attachMapContent:attachMapContent,
  getMapPrefs:getMapPrefs,setMapPrefs:setMapPrefs,resetMapPrefs:function(){return setMapPrefs({size:'medium',hideMinimap:false});},
  canRestart:canRestart,restartCheckpoint:restartCheckpoint,exitToMainMenu:exitToMainMenu,
  restoreDefaults:restoreDefaults,applySettings:applySettings,clearInput:clearInput,
  refreshPauseButton:syncPauseButton,
  asyncStatus:function(){
    return {
      version:1,sublevel:SUBLEVEL,roleId:MODE,role:host.role,hasMap:hasMap(),
      uiOpen:uiOpen,canPause:canPause(),pause:pause.status(),audio:audio().status(),
      settings:settings.get(),mapPrefs:getMapPrefs(),canRestart:canRestart(),
      pauseButton:pauseBtn?{visible:!pauseBtn.hidden,suppressed:pauseBtn.dataset.suppressed==='true',rect:(function(){var r=pauseBtn.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};})()}:null,
      enterCount:enterCount,leaveCount:leaveCount
    };
  }
};
win.FreebuffAgentHost=host;
win.FreebuffB2Agent=host;
applySettings(settings.get());
})();

;
/* FB-010 Freebuff objective notification HUD v1 (core, sublevel-independent).
 * Shows brief, unobtrusive, non-interactive notifications for objective events:
 *   NEW OBJECTIVE / OPTIONAL OBJECTIVE / OBJECTIVE UPDATED / OBJECTIVE COMPLETE
 * with the objective title beneath the category.
 *
 * Behaviour
 *   - One toast at a time; close events wait in a short queue (no overlap/flood).
 *   - Visible for displayMs (default 3000 ms), then a short CSS opacity fade
 *     (fadeMs, default 350 ms) and automatic removal. Never pauses gameplay,
 *     never needs a tap, never leaves permanent text on the gameplay HUD.
 *   - Duplicate notifications (same kind + objective id within dedupeMs) are
 *     suppressed; the engine already emits once per real state transition.
 *   - opts.isSuppressed() true (cinematic, dialogue, reading, interface open):
 *     new toasts wait in the queue; a visible toast is removed at once. Queued
 *     toasts are shown in order when gameplay is visible again.
 *   - clear() drops the visible toast and the queue (checkpoint restore).
 *   - No sound is played. setAudioHook(fn) is the documented optional audio
 *     integration hook: fn({kind, category, objectiveId, title}) is called when
 *     a toast actually appears. Default: no hook, no sound.
 *
 * Placement: top centre, clear of the minimap / PAUSE anchor, crosshair,
 * status bar and touch sticks in landscape; below the minimap in portrait.
 *
 * API (window.FreebuffObjectiveHud):
 *   install(opts) -> controller, active() -> controller|null, clear(), status(),
 *   setAudioHook(fn|null)
 *   opts: {engine, win, isSuppressed, displayMs, fadeMs, dedupeMs, maxQueue, audioHook}
 *   controller: enqueue(notification), clear(), destroy(), status()
 */
(function(root){
'use strict';
if(root.FreebuffObjectiveHud)return;
var VERSION=1;
var CSS=[
'#fbobj-hud{position:fixed;z-index:9;top:calc(env(safe-area-inset-top,0px) + 38px);left:50%;transform:translateX(-50%);width:min(300px,calc(100vw - 150px));display:flex;flex-direction:column;align-items:stretch;gap:4px;pointer-events:none;font-family:monospace;-webkit-user-select:none;user-select:none}',
'#fbobj-hud .fbobj-toast{background:rgba(6,16,10,.84);border:1px solid rgba(137,180,139,.55);border-left:3px solid #9dff8a;border-radius:2px;padding:5px 9px 6px;box-shadow:0 0 8px rgba(0,0,0,.5);opacity:0;transition:opacity .35s ease;text-shadow:0 0 4px rgba(0,0,0,.6)}',
'#fbobj-hud .fbobj-toast.fbobj-on{opacity:1}',
'#fbobj-hud .fbobj-cat{font:bold 9px/1.2 monospace;letter-spacing:.14em;color:#9dff8a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
'#fbobj-hud .fbobj-title{margin-top:2px;font:bold 11px/1.25 monospace;letter-spacing:.03em;color:#d7e8d2;overflow-wrap:anywhere}',
'#fbobj-hud .fbobj-toast[data-kind="optional"]{border-left-color:#f0d79f}',
'#fbobj-hud .fbobj-toast[data-kind="optional"] .fbobj-cat{color:#f0d79f}',
'#fbobj-hud .fbobj-toast[data-kind="updated"]{border-left-color:#b7d3b7}',
'#fbobj-hud .fbobj-toast[data-kind="updated"] .fbobj-cat{color:#cfe2c8}',
'#fbobj-hud .fbobj-toast[data-kind="complete"]{border-left-color:#86c98c}',
'#fbobj-hud .fbobj-toast[data-kind="complete"] .fbobj-cat{color:#a9d6a6}',
'#fbobj-hud .fbobj-toast[data-kind="complete"] .fbobj-title{color:#a9d6a6}',
'#fbobj-hud .fbobj-toast[data-kind="complete"] .fbobj-title::before{content:"\\2713  ";color:#86c98c}',
'@media (orientation:portrait){#fbobj-hud{top:calc(env(safe-area-inset-top,0px) + 144px);width:calc(100vw - 24px)}}',
'@media (orientation:landscape) and (max-height:380px){#fbobj-hud{top:calc(env(safe-area-inset-top,0px) + 32px);width:min(280px,calc(100vw - 150px))}#fbobj-hud .fbobj-toast{padding:4px 8px 5px}#fbobj-hud .fbobj-title{font-size:10px}}'
].join('\n');
var moduleAudioHook=null,active=null;

function addStyle(doc,id,css){
  if(doc.getElementById(id))return;
  var s=doc.createElement('style');s.id=id;s.textContent=css;doc.head.appendChild(s);
}
function createHud(opts){
  opts=opts||{};
  var win=opts.win||root,doc=win.document;
  var engine=opts.engine;
  if(!engine||typeof engine.onNotification!=='function')throw Error('FB-010 objective HUD needs an objective engine');
  if(!doc||!doc.body)throw Error('FB-010 objective HUD needs a document body');
  var displayMs=Number.isFinite(opts.displayMs)?Math.max(500,opts.displayMs):3000;
  var fadeMs=Number.isFinite(opts.fadeMs)?Math.max(0,opts.fadeMs):350;
  var dedupeMs=Number.isFinite(opts.dedupeMs)?Math.max(0,opts.dedupeMs):4000;
  var maxQueue=Number.isFinite(opts.maxQueue)?Math.max(1,opts.maxQueue):8;
  var soundHook=typeof opts.audioHook==='function'?opts.audioHook:moduleAudioHook;
  var queue=[],current=null,timer=null,fadeTimer=null,recent={},shownCount=0,droppedCount=0,duplicateCount=0,lastError=null,destroyed=false;
  addStyle(doc,'fbobj-hud-style',CSS);
  var rootEl=doc.createElement('div');rootEl.id='fbobj-hud';rootEl.setAttribute('role','status');rootEl.setAttribute('aria-live','polite');doc.body.appendChild(rootEl);
  function now(){return Date.now();}
  function isSuppressed(){if(destroyed)return true;try{return !!(opts.isSuppressed&&opts.isSuppressed());}catch(e){lastError='suppress: '+e.message;return false;}}
  function keyOf(n){return String(n.kind)+'|'+String(n.objectiveId);}
  function clearTimers(){if(timer){clearTimeout(timer);timer=null;}if(fadeTimer){clearTimeout(fadeTimer);fadeTimer=null;}}
  function removeCurrent(){
    clearTimers();
    var el=rootEl.firstChild;while(el){var nx=el.nextSibling;rootEl.removeChild(el);el=nx;}
    current=null;
  }
  function scheduleRetry(){if(timer||destroyed)return;timer=setTimeout(function(){timer=null;pump();},250);}
  function pump(){
    if(destroyed||current||!queue.length)return;
    if(isSuppressed()){scheduleRetry();return;}
    var n=queue.shift();current=n;recent[keyOf(n)]=now();
    var el=doc.createElement('div');el.className='fbobj-toast';el.dataset.kind=n.kind;el.dataset.objectiveId=n.objectiveId;
    var cat=doc.createElement('div');cat.className='fbobj-cat';cat.textContent=n.category;
    var title=doc.createElement('div');title.className='fbobj-title';title.textContent=n.title;
    el.appendChild(cat);el.appendChild(title);rootEl.appendChild(el);
    // Start the opacity transition on the next tick; independent of the gameplay rAF gate.
    setTimeout(function(){if(!destroyed&&el.parentNode)el.classList.add('fbobj-on');},20);
    shownCount++;
    if(soundHook){try{soundHook({kind:n.kind,category:n.category,objectiveId:n.objectiveId,title:n.title});}catch(e){lastError='audio hook: '+e.message;}}
    timer=setTimeout(function(){
      timer=null;
      el.classList.remove('fbobj-on');
      fadeTimer=setTimeout(function(){
        fadeTimer=null;
        if(el.parentNode)el.parentNode.removeChild(el);
        if(current===n)current=null;
        pump();
      },fadeMs);
    },displayMs);
  }
  function enqueue(n){
    if(destroyed||!n||!n.objectiveId)return false;
    var key=keyOf(n),t=now();
    if(recent[key]&&t-recent[key]<dedupeMs){duplicateCount++;return false;}
    for(var i=0;i<queue.length;i++)if(keyOf(queue[i])===key){duplicateCount++;return false;}
    if(current&&keyOf(current)===key&&n.kind===current.kind&&t-recent[key]<dedupeMs){duplicateCount++;return false;}
    var item={kind:n.kind||'new',category:n.category||((engine.CATEGORY&&engine.CATEGORY[n.kind])||'NEW OBJECTIVE'),objectiveId:String(n.objectiveId),title:String(n.title||n.objectiveId)};
    if(queue.length>=maxQueue){queue.shift();droppedCount++;}
    queue.push(item);
    pump();
    return true;
  }
  function clear(){
    queue.length=0;recent={};removeCurrent();
  }
  var unsubscribe=engine.onNotification(enqueue);
  // If a cinematic / blocking UI starts while a toast is visible, hide it at
  // once (it is not requeued, so it never duplicates). Queued items wait.
  var watcher=setInterval(function(){
    if(destroyed)return;
    if(current&&isSuppressed()){removeCurrent();}
    if(!current&&queue.length)pump();
  },200);
  function destroy(){
    if(destroyed)return;destroyed=true;
    try{unsubscribe();}catch(e){}
    clearInterval(watcher);clear();recent={};
    if(rootEl.parentNode)rootEl.parentNode.removeChild(rootEl);
  }
  return {
    version:VERSION,enqueue:enqueue,clear:clear,destroy:destroy,
    setAudioHook:function(fn){if(fn!==null&&typeof fn!=='function')return {ok:false,reason:'not-a-function'};soundHook=fn;return {ok:true,enabled:!!fn};},
    status:function(){
      return {version:VERSION,installed:!destroyed,displayMs:displayMs,fadeMs:fadeMs,dedupeMs:dedupeMs,
        visible:!!current,current:current?{kind:current.kind,category:current.category,objectiveId:current.objectiveId,title:current.title}:null,
        queued:queue.length,shownCount:shownCount,droppedCount:droppedCount,duplicateCount:duplicateCount,
        audioHook:!!soundHook,lastError:lastError};
    }
  };
}
root.FreebuffObjectiveHud={
  version:VERSION,CSS:CSS,
  create:createHud,
  install:function(opts){if(active){try{active.destroy();}catch(e){}}active=createHud(opts);return active;},
  active:function(){return active;},
  clear:function(){if(active)active.clear();},
  setAudioHook:function(fn){if(fn!==null&&typeof fn!=='function')return {ok:false,reason:'not-a-function'};moduleAudioHook=fn;if(active)active.setAudioHook(fn);return {ok:true,enabled:!!fn};},
  status:function(){return active?active.status():{version:VERSION,installed:false,visible:false,queued:0,shownCount:0,audioHook:!!moduleAudioHook};}
};
 })(typeof window!=='undefined'?window:this);

;
/* FB-010 B2 Agent Interface host adapter extension v2.
 * Loaded INSIDE the B2 gameplay window after freebuff_b2_agent_v1.js (the
 * approved FB-009 host, unchanged) and freebuff_objective_hud_v1.js, before
 * freebuff_agent_interface_v2.js.
 *
 * Adds the objective host hooks to the existing window.FreebuffAgentHost
 * object (it does not replace or duplicate the approved FB-009 host):
 *   hasObjectives()          true when the FB-010 objective engine is present
 *   defaultView()            Rookie: 'map' (approved FB-009 default)
 *                            Veteran: 'objectives' (no map exists)
 *   getObjectiveView()       discovered objectives grouped into
 *                            PRIMARY / OPTIONAL / COMPLETED for the current sublevel
 *   subscribeObjectives(fn)  re-render when objective state changes
 *   objectives               the objective engine instance
 *   objectiveHud             notification HUD controller
 * It also installs the notification HUD (freebuff_objective_hud_v1.js) and
 * tells it when to hold toasts: while the Agent Interface is open, during the
 * briefing cinematic/dialogue, the pistol pickup cutscene, document/terminal
 * reading and hidden tabs. New toasts then wait in order and appear when
 * gameplay is visible again.
 *
 * Gameplay HUD layout, pause behavior, Rookie minimap/compact MAP access and
 * the Veteran PAUSE button are owned by freebuff_b2_agent_v1.js and unchanged.
 */
(function(){
'use strict';
var win=window,doc=win.document;
var host=win.FreebuffAgentHost;
if(!host||host.objectives)return;
var O=win.FreebuffB2Objectives;
if(!O||!O.engine)return;
var engine=O.engine,SUBLEVEL=O.sublevel||'B2';

function hasObjectives(){return !!engine;}
function defaultView(){return host.hasMap()?'map':'objectives';}
function getObjectiveView(){
  try{return O.viewModel(SUBLEVEL);}catch(e){return {sublevel:SUBLEVEL,sections:[],total:0};}
}
function subscribeObjectives(fn){
  if(typeof fn!=='function')return function(){};
  return engine.on('change',fn);
}
// Toasts wait while the player is in a cinematic, dialogue or blocking read,
// or while the Agent Interface itself covers the gameplay HUD.
function notificationSuppressed(){
  try{
    if(host.isUiOpen&&host.isUiOpen())return true;
    if(doc.hidden)return true;
    var v=win.FrankHUDCheckpointView?win.FrankHUDCheckpointView():null;
    if(v&&v.cut)return true;
    var R=win.B2BriefingRuntime;
    if(R&&R.ready&&typeof R.locked==='function'&&R.locked())return true;
    if(typeof signReading!=='undefined'&&signReading)return true;
    if(typeof activeTerminal!=='undefined'&&activeTerminal!==null)return true;
    return false;
  }catch(e){return false;}
}

var hud=null;
try{
  if(win.FreebuffObjectiveHud&&typeof win.FreebuffObjectiveHud.install==='function'){
    hud=win.FreebuffObjectiveHud.install({engine:engine,win:win,isSuppressed:notificationSuppressed,displayMs:3000,fadeMs:350});
  }
}catch(e){hud=null;}

host.hasObjectives=hasObjectives;
host.defaultView=defaultView;
host.getObjectiveView=getObjectiveView;
host.subscribeObjectives=subscribeObjectives;
host.objectives=engine;
host.objectiveHud=hud;
host.isObjectiveNotificationSuppressed=notificationSuppressed;

var prevAsync=host.asyncStatus;
host.asyncStatus=function(){
  var base;
  try{base=prevAsync?prevAsync():{};}catch(e){base={};}
  if(!base||typeof base!=='object')base={};
  base.objectives=typeof O.status==='function'?O.status():null;
  base.objectiveHud=hud&&hud.status?hud.status():(win.FreebuffObjectiveHud&&win.FreebuffObjectiveHud.status?win.FreebuffObjectiveHud.status():null);
  return base;
};
win.FreebuffB2AgentV2={version:2,objectives:engine,objectiveHud:hud,notificationSuppressed:notificationSuppressed};
})();

;
/* FB-010 Freebuff unified Agent Interface v2 (core, sublevel-independent).
 * Loaded inside the gameplay window AFTER the floor adapter
 * (freebuff_b2_agent_v1.js + freebuff_b2_agent_v2.js for B2) and after the
 * approved map engine when the role has a map.
 *
 * Extends the approved FB-009 interface v1 (unchanged) with the OBJECTIVES
 * view. Still ONE interface, one DOM node, one content area:
 *   heading  D.U.M.B. // <sublevel>   +   AGENT INTERFACE
 *   Rookie tabs:   MAP, OBJECTIVES, SETTINGS       (MAP is the default view)
 *   Veteran tabs:  OBJECTIVES, SETTINGS             (OBJECTIVES is the default)
 *   RESTART CHECKPOINT, EXIT TO MAIN MENU and RESUME GAME work as in FB-009.
 * OBJECTIVES replaces the content area (it is not an overlay on the map) and
 * scrolls with native touch scrolling inside the existing input isolation.
 * Section list and items come from the floor adapter through
 * host.getObjectiveView() and host.subscribeObjectives(fn); this file has no
 * B2 or objective-definition code.
 * The approved Veteran PAUSE button calls open('settings'); on first open the
 * Veteran default view is OBJECTIVES. Tab switches only exchange the visible
 * view and never call host.leaveInterface(), so gameplay never resumes.
 *
 * Host additions used when present (FB-009 host fields unchanged):
 *   hasObjectives(), getObjectiveView(), subscribeObjectives(fn)
 *
 * DOM: #fbagent (dialog). Public API: window.FreebuffAgentInterface
 *   open(view?, opts?) / close(reason?) / setView(view) / isOpen() / currentView()
 *   status()
 *   open('settings',{explicit:true}) opens SETTINGS directly on a closed interface.
 *
 * FB-014 guarded additive extension (inert unless the host exposes
 * host.hasAchievements() === true, set by
 * freebuff_agent_interface_achievements_v1.js): adds the ACHIEVEMENTS tab
 * (Rookie: MAP, OBJECTIVES, ACHIEVEMENTS, SETTINGS; Veteran: OBJECTIVES,
 * ACHIEVEMENTS, SETTINGS; default tab unchanged) and the achievements view
 * fed by host.getAchievementView() / host.subscribeAchievements(fn).
 * Public additions: enableAchievementsTab(), refreshAchievements(),
 * hasAchievementsTab(). Existing hosts and pages are unchanged.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffAgentInterface)return;
var host=win.FreebuffAgentHost;
if(!host||!host.settings)throw Error('FB-010 Agent Interface: host adapter is not loaded');


var RANGES=[
  {path:'audio.master',label:'MASTER VOLUME',section:'audio',min:0,max:100,step:5},
  {path:'audio.music',label:'MUSIC VOLUME',section:'audio',min:0,max:100,step:5},
  {path:'audio.sfx',label:'SOUND EFFECTS VOLUME',section:'audio',min:0,max:100,step:5},
  {path:'audio.dialogue',label:'DIALOGUE VOLUME',section:'audio',min:0,max:100,step:5},
  {path:'controls.lookSensitivity',label:'LOOK SENSITIVITY',section:'controls',min:50,max:200,step:10},
  {path:'controls.joystickOpacity',label:'TOUCH JOYSTICK OPACITY',section:'controls',min:25,max:100,step:5}
];
var CONFIRMS={
  restart:{title:'RESTART CHECKPOINT',text:'Progress since the last checkpoint will be lost. Restore the most recent valid checkpoint?',yes:'RESTART CHECKPOINT'},
  exit:{title:'EXIT TO MAIN MENU',text:'Unsaved progress will be lost. The most recent valid checkpoint is kept. Return to the main menu?',yes:'EXIT TO MAIN MENU'},
  defaults:{title:'RESTORE DEFAULTS',text:'Restore all settings to their approved defaults? Campaign progress is not changed.',yes:'RESTORE DEFAULTS'}
};
var CSS=[
'#fbagent.fbagent{position:fixed;inset:0;z-index:70;display:none;flex-direction:column;background:radial-gradient(ellipse at 50% 46%,#0b1b12 0%,#07110c 62%,#040906 100%);color:#bcd7bd;font-family:monospace;touch-action:none;-webkit-user-select:none;user-select:none;overflow:hidden}',
'#fbagent.fbagent[data-open="true"]{display:flex}',
'#fbagent.fbagent[hidden]{display:none!important}',
'#fbagent.fbagent::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.16;background:repeating-linear-gradient(0deg,rgba(170,220,176,.20) 0px,rgba(170,220,176,.20) 1px,transparent 1px,transparent 3px);mix-blend-mode:screen}',
'#fbagent .fbagent-top{position:relative;z-index:1;display:flex;align-items:center;gap:10px;padding:max(6px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) 6px max(10px,env(safe-area-inset-left,0px));border-bottom:1px solid rgba(137,180,139,.28);flex:none}',
'#fbagent .fbagent-title{display:flex;flex-direction:column;gap:2px;min-width:0}',
'#fbagent .fbagent-sig{font:bold 13px/1.1 monospace;letter-spacing:.14em;color:#b9ffc0;text-shadow:0 0 7px rgba(157,255,138,.28);white-space:nowrap}',
'#fbagent .fbagent-sub{font:9px/1.1 monospace;letter-spacing:.16em;color:rgba(154,190,156,.76);white-space:nowrap}',
'#fbagent .fbagent-loc{flex:1;min-width:0;text-align:center;font:bold 11px/1.2 monospace;letter-spacing:.08em;color:#d7e8d2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
'#fbagent .fbagent-resume{flex:none;min-height:36px;padding:0 12px;border:1px solid rgba(157,255,138,.55);border-radius:2px;background:rgba(22,44,29,.72);color:#d9ffd6;font:bold 11px/1 monospace;letter-spacing:.1em;touch-action:manipulation;cursor:pointer}',
'#fbagent .fbagent-resume:active{background:#b9ffc0;color:#0a170e}',
'#fbagent .fbagent-nav{position:relative;z-index:1;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px max(10px,env(safe-area-inset-right,0px)) 6px max(10px,env(safe-area-inset-left,0px));border-bottom:1px solid rgba(137,180,139,.22);background:rgba(4,10,7,.42);flex:none}',
'#fbagent .fbagent-navgap{flex:1 1 8px;min-width:0}',
'#fbagent .fbagent-tab,#fbagent .fbagent-act,#fbagent .fbagent-toggle,#fbagent .fbagent-seg button{min-height:34px;padding:0 11px;border:1px solid rgba(137,180,139,.34);border-radius:2px;background:rgba(10,24,16,.72);color:#b7d3b7;font:bold 10px/1 monospace;letter-spacing:.09em;touch-action:manipulation;cursor:pointer}',
'#fbagent .fbagent-tab[data-active="true"],#fbagent .fbagent-toggle[data-active="true"],#fbagent .fbagent-seg button[data-active="true"]{border-color:#9dff8a;color:#dcffd8;background:rgba(34,68,44,.8);box-shadow:0 0 6px rgba(157,255,138,.18)}',
'#fbagent .fbagent-act:active,#fbagent .fbagent-tab:active,#fbagent .fbagent-toggle:active,#fbagent .fbagent-seg button:active{background:#b9ffc0;color:#0a170e}',
'#fbagent .fbagent-act:disabled{opacity:.45;cursor:default}',
'#fbagent .fbagent-body{position:relative;z-index:1;flex:1;min-height:0;display:flex}',
'#fbagent .fbagent-view{flex:1;min-width:0;min-height:0}',
'#fbagent .fbagent-view[hidden]{display:none!important}',
'#fbagent .fbagent-view[data-fbagent-view="map"]{display:flex;flex-direction:column}',
'#fbagent .fbagent-mapbody{position:relative;flex:1;min-height:0;display:flex}',
'#fbagent .fbagent-mapbody>.fbmap-body{flex:1;min-height:0}',
'#fbagent .fbagent-mapbottom{flex:none;display:flex;align-items:center;padding:6px max(12px,env(safe-area-inset-right,0px)) max(7px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));border-top:1px solid rgba(137,180,139,.28);background:rgba(4,10,7,.55)}',
'#fbagent .fbagent-maplegend{display:flex;flex:1;min-width:0}',
'#fbagent .fbagent-scroll{overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:8px max(10px,env(safe-area-inset-right,0px)) max(10px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px))}',
'#fbagent [data-fbagent-scroll="true"] *{touch-action:pan-y!important}',
'#fbagent .fbagent-sec{margin:0 0 8px;padding:7px 9px;border:1px solid rgba(137,180,139,.24);border-radius:2px;background:rgba(8,20,13,.55)}',
'#fbagent .fbagent-sec h3{margin:0 0 6px;font:bold 10px/1 monospace;letter-spacing:.14em;color:#9dff8a}',
'#fbagent .fbagent-rows{display:grid;grid-template-columns:repeat(auto-fit,minmax(255px,1fr));gap:4px 18px}',
'#fbagent .fbagent-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:34px}',
'#fbagent .fbagent-label{flex:1 1 120px;font:bold 10px/1.2 monospace;letter-spacing:.07em;color:#cfe2c8}',
'#fbagent .fbagent-row output{flex:none;width:42px;text-align:right;font:bold 10px/1 monospace;color:#f0d79f}',
'#fbagent .fbagent-row input[type="range"]{flex:1 1 130px;min-width:110px;width:100%;height:30px;margin:0;accent-color:#9dff8a;background:transparent;font:11px monospace}',
'#fbagent .fbagent-seg{display:inline-flex;gap:4px;flex-wrap:wrap}',
'#fbagent .fbagent-note{margin:5px 0 0;font:9px/1.4 monospace;letter-spacing:.03em;color:rgba(185,214,186,.72)}',
'#fbagent .fbagent-defaultsrow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:2px 0 4px}',
'#fbagent #fbagent-msg{color:#f0d79f;min-height:12px;margin:4px 0 0;font:10px/1.35 monospace}',
'#fbagent .fbagent-confirm{position:absolute;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(2,7,4,.72)}',
'#fbagent .fbagent-confirm[hidden]{display:none!important}',
'#fbagent .fbagent-confirm-card{width:100%;max-width:420px;max-height:100%;overflow:auto;padding:12px 14px;border:1px solid #c9a25e;border-radius:2px;background:#1b2617;color:#f4e2b8;box-shadow:0 0 18px rgba(0,0,0,.55)}',
'#fbagent .fbagent-confirm-card h3{margin:0 0 6px;font:bold 11px/1.2 monospace;letter-spacing:.12em;color:#f0d79f}',
'#fbagent .fbagent-confirm-card p{margin:0 0 9px;font:11px/1.45 monospace;color:#f4e2b8}',
'#fbagent .fbagent-confirm-err{color:#ffb3a3!important}',
'#fbagent .fbagent-confirm-acts{display:flex;gap:8px;flex-wrap:wrap}',
'#fbagent .fbagent-confirm-acts button{flex:1 1 140px;min-height:36px;padding:0 10px;border-radius:2px;font:bold 10px/1 monospace;letter-spacing:.08em;touch-action:manipulation;cursor:pointer}',
'#fbagent #fbagent-confirm-yes{border:1px solid #f0d79f;background:#c9a25e;color:#241c08}',
'#fbagent #fbagent-confirm-no{border:1px solid #4f6c57;background:#16241b;color:#c7d8c3}',
'@media (orientation:portrait){#fbagent .fbagent-top{flex-wrap:wrap}#fbagent .fbagent-loc{order:3;flex-basis:100%;text-align:left;padding-top:2px}#fbagent .fbagent-sig{font-size:12px}#fbagent .fbagent-nav{gap:5px}#fbagent .fbagent-tab,#fbagent .fbagent-act{min-height:32px;padding:0 9px;font-size:9px}#fbagent .fbagent-resume{min-height:34px;padding:0 10px;font-size:10px}}',
'@media (orientation:landscape) and (max-height:460px){#fbagent .fbagent-top{padding-top:max(5px,env(safe-area-inset-top,0px));padding-bottom:5px}#fbagent .fbagent-nav{padding-top:4px;padding-bottom:4px}#fbagent .fbagent-tab,#fbagent .fbagent-act,#fbagent .fbagent-toggle,#fbagent .fbagent-seg button{min-height:32px;padding:0 9px}#fbagent .fbagent-resume{min-height:32px}#fbagent .fbagent-sec{padding:5px 8px;margin-bottom:6px}#fbagent .fbagent-row{min-height:30px}#fbagent .fbagent-row input[type="range"]{height:28px}#fbagent .fbagent-mapbottom{padding-top:4px;padding-bottom:max(5px,env(safe-area-inset-bottom,0px))}}',
'#fbagent .fbagent-objwrap{display:flex;flex-direction:column;gap:8px}',
'#fbagent .fbagent-objempty{margin:2px 0;padding:12px 10px;border:1px dashed rgba(137,180,139,.3);border-radius:2px;text-align:center;font:bold 10px/1.5 monospace;letter-spacing:.12em;color:rgba(185,214,186,.72)}',
'#fbagent .fbagent-objsec{margin:0;border:1px solid rgba(137,180,139,.24);border-radius:2px;background:rgba(8,20,13,.55)}',
'#fbagent .fbagent-objsec h3{margin:0;padding:6px 9px;border-bottom:1px solid rgba(137,180,139,.2);font:bold 10px/1.15 monospace;letter-spacing:.14em;color:#9dff8a;background:rgba(10,24,16,.5)}',
'#fbagent .fbagent-objsec[data-section="optional"] h3{color:#f0d79f;border-bottom-color:rgba(240,215,159,.28)}',
'#fbagent .fbagent-objsec[data-section="completed"] h3{color:#8fbf93}',
'#fbagent .fbagent-obj{padding:7px 9px 8px;border-top:1px solid rgba(137,180,139,.12)}',
'#fbagent .fbagent-obj:first-of-type{border-top:0}',
'#fbagent .fbagent-obj[data-kind="optional"]{border-left:3px solid rgba(240,215,159,.7);padding-left:8px}',
'#fbagent .fbagent-objrow{display:flex;align-items:flex-start;gap:8px}',
'#fbagent .fbagent-objmark{flex:none;min-width:20px;text-align:center;font:bold 12px/1.35 monospace;color:#9dff8a;text-shadow:0 0 5px rgba(157,255,138,.25)}',
'#fbagent .fbagent-obj[data-completed="true"] .fbagent-objmark{color:#86c98c;text-shadow:none}',
'#fbagent .fbagent-objmain{flex:1;min-width:0}',
'#fbagent .fbagent-objtitle{margin:0;font:bold 12px/1.3 monospace;letter-spacing:.04em;color:#d7e8d2;overflow-wrap:anywhere}',
'#fbagent .fbagent-obj[data-completed="true"] .fbagent-objtitle{color:#8fbf93;font-weight:normal}',
'#fbagent .fbagent-objtag{display:inline-block;margin-left:6px;padding:1px 4px;border:1px solid rgba(240,215,159,.55);border-radius:2px;color:#f0d79f;font:bold 8px/1.25 monospace;letter-spacing:.1em;vertical-align:2px}',
'#fbagent .fbagent-objdesc{margin:3px 0 0;font:10px/1.42 monospace;letter-spacing:.02em;color:rgba(190,214,190,.84);overflow-wrap:anywhere}',
'#fbagent .fbagent-obj[data-completed="true"] .fbagent-objdesc{color:rgba(150,186,153,.78)}',
'#fbagent .fbagent-objreq{margin:3px 0 0;font:9px/1.4 monospace;letter-spacing:.06em;color:rgba(185,214,186,.72)}',
'#fbagent .fbagent-obj[data-completed="true"] .fbagent-objreq{color:rgba(143,183,146,.6)}',
'#fbagent .fbagent-objsteps{list-style:none;margin:5px 0 0;padding:0;display:flex;flex-direction:column;gap:3px}',
'#fbagent .fbagent-objsteps li{display:flex;align-items:flex-start;gap:6px;min-height:16px;font:10px/1.4 monospace;color:#c9dcc6;overflow-wrap:anywhere}',
'#fbagent .fbagent-objsteps .fbagent-stepmark{flex:none;width:20px;text-align:center;color:#9dff8a;font-weight:bold}',
'#fbagent .fbagent-objsteps li[data-done="true"]{color:#8fbf93}',
'#fbagent .fbagent-objsteps li[data-done="true"] .fbagent-stepmark{color:#86c98c}',
'@media (orientation:landscape) and (max-height:460px){#fbagent .fbagent-objsec h3{padding:4px 8px}#fbagent .fbagent-obj{padding:5px 8px 6px}#fbagent .fbagent-objtitle{font-size:11px}#fbagent .fbagent-objdesc{font-size:9.5px}#fbagent .fbagent-objsteps li{font-size:9.5px}}'
].join('\n');

function addStyle(id,css){if(doc.getElementById(id))return;var s=doc.createElement('style');s.id=id;s.textContent=css;doc.head.appendChild(s);}
function esc(v){return String(v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}

function rangeRowsHtml(section){
  return RANGES.filter(function(r){return r.section===section;}).map(function(r){
    var id='fbagent-set-'+r.path.replace(/\./g,'-');
    return '<div class="fbagent-row"><label class="fbagent-label" for="'+id+'">'+esc(r.label)+'</label><output id="'+id+'-out" for="'+id+'">100%</output><input id="'+id+'" type="range" data-setting="'+r.path+'" min="'+r.min+'" max="'+r.max+'" step="'+r.step+'" value="100" aria-label="'+esc(r.label.toLowerCase())+'"></div>';
  }).join('');
}

var sublevel=host.sublevel||'B2';
var hasMap=!!host.hasMap();
var hasObjectives=!!(host.hasObjectives&&host.hasObjectives());
var root=doc.createElement('div');
root.id='fbagent';root.className='fbagent';root.dataset.open='false';root.dataset.view='settings';
root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','Agent Interface');root.hidden=true;
root.innerHTML=
 '<div class="fbagent-top">'
 +'<div class="fbagent-title"><span class="fbagent-sig" id="fbagent-sig"></span><span class="fbagent-sub" id="fbagent-sub">AGENT INTERFACE</span></div>'
 +'<div class="fbagent-loc" id="fbagent-loc"></div>'
 +'<button type="button" class="fbagent-resume" id="fbagent-resume" data-fbagent-action="resume" aria-label="Resume game">&#9654; RESUME GAME</button>'
 +'</div>'
 +'<div class="fbagent-nav" role="tablist" aria-label="Agent Interface controls">'
 +'<button type="button" class="fbagent-tab" id="fbagent-tab-map" data-fbagent-action="view" data-view="map" role="tab">MAP</button>'
 +'<button type="button" class="fbagent-tab" id="fbagent-tab-objectives" data-fbagent-action="view" data-view="objectives" role="tab">OBJECTIVES</button>'
 +'<button type="button" class="fbagent-tab" id="fbagent-tab-settings" data-fbagent-action="view" data-view="settings" role="tab">SETTINGS</button>'
 +'<span class="fbagent-navgap"></span>'
 +'<button type="button" class="fbagent-act" id="fbagent-restart" data-fbagent-action="restart">RESTART CHECKPOINT</button>'
 +'<button type="button" class="fbagent-act" id="fbagent-exit" data-fbagent-action="exit">EXIT TO MAIN MENU</button>'
 +'</div>'
 +'<div class="fbagent-body">'
 +'<div class="fbagent-view" data-fbagent-view="map" hidden>'
 +'<div class="fbagent-mapbody" id="fbagent-mapbody"></div>'
 +'<div class="fbagent-mapbottom"><div class="fbagent-maplegend" id="fbagent-maplegend"></div></div>'
 +'</div>'
 +'<div class="fbagent-view fbagent-scroll" data-fbagent-view="objectives" data-fbagent-scroll="true" hidden>'
 +'<div class="fbagent-objwrap" id="fbagent-objlist" aria-label="Objectives"></div>'
 +'<p class="fbagent-note" id="fbagent-objmsg" aria-live="polite"></p>'
 +'</div>'
 +'<div class="fbagent-view fbagent-scroll" data-fbagent-view="settings" data-fbagent-scroll="true" hidden>'
 +'<section class="fbagent-sec"><h3>AUDIO</h3><div class="fbagent-rows">'+rangeRowsHtml('audio')+'</div><p class="fbagent-note" id="fbagent-music-note">MUSIC: the approved B2 build has no music source. This setting is saved and controls any source registered through the music audio hook (Future levels).</p></section>'
 +'<section class="fbagent-sec"><h3>CONTROLS</h3><div class="fbagent-rows">'+rangeRowsHtml('controls')+'</div></section>'
 +'<section class="fbagent-sec" id="fbagent-display-sec"><h3>DISPLAY</h3><div class="fbagent-rows">'
 +'<div class="fbagent-row"><span class="fbagent-label">CLASSIC 64 FILTER</span><button type="button" class="fbagent-toggle" id="fbagent-classic64" data-fbagent-action="toggle-classic64" aria-label="Classic 64 filter">ON</button></div>'
 +'<div class="fbagent-row" data-fbagent-rookie-only="true"><span class="fbagent-label">MINIMAP SIZE</span><span class="fbagent-seg" role="group" aria-label="Minimap size"><button type="button" data-fbagent-action="minimap-size" data-size="small">SMALL</button><button type="button" data-fbagent-action="minimap-size" data-size="medium">MED-SMALL</button><button type="button" data-fbagent-action="minimap-size" data-size="large">LARGE</button></span></div>'
 +'<div class="fbagent-row" data-fbagent-rookie-only="true"><span class="fbagent-label">MINIMAP VISIBILITY</span><button type="button" class="fbagent-toggle" id="fbagent-hide-minimap" data-fbagent-action="toggle-minimap" aria-label="Minimap visibility">HIDE MINIMAP</button></div>'
 +'</div></section>'
 +'<div class="fbagent-defaultsrow"><button type="button" class="fbagent-act" id="fbagent-defaults" data-fbagent-action="defaults">RESTORE DEFAULTS</button><span class="fbagent-note" id="fbagent-storage-note"></span></div>'
 +'<p class="fbagent-note" id="fbagent-msg" aria-live="polite"></p>'
 +'</div>'
 +'</div>'
 +'<div class="fbagent-confirm" id="fbagent-confirm" hidden><div class="fbagent-confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="fbagent-confirm-title">'
 +'<h3 id="fbagent-confirm-title"></h3><p id="fbagent-confirm-text"></p>'
 +'<div class="fbagent-confirm-acts"><button type="button" id="fbagent-confirm-yes" data-fbagent-action="confirm-yes"></button><button type="button" id="fbagent-confirm-no" data-fbagent-action="confirm-no">CANCEL</button></div>'
 +'</div></div>';
addStyle('fbagent-style',CSS);
doc.body.appendChild(root);

// ---- element references -----------------------------------------------------
var sigEl=root.querySelector('#fbagent-sig'),locEl=root.querySelector('#fbagent-loc');
var mapViewEl=root.querySelector('[data-fbagent-view="map"]'),objectivesViewEl=root.querySelector('[data-fbagent-view="objectives"]'),settingsViewEl=root.querySelector('[data-fbagent-view="settings"]');
var objListEl=root.querySelector('#fbagent-objlist'),objMsgEl=root.querySelector('#fbagent-objmsg');
var mapBodyEl=root.querySelector('#fbagent-mapbody'),mapLegendEl=root.querySelector('#fbagent-maplegend');
var mapTabEl=root.querySelector('#fbagent-tab-map'),objectivesTabEl=root.querySelector('#fbagent-tab-objectives'),settingsTabEl=root.querySelector('#fbagent-tab-settings');
var restartBtn=root.querySelector('#fbagent-restart'),exitBtn=root.querySelector('#fbagent-exit'),resumeBtn=root.querySelector('#fbagent-resume');
var classicBtn=root.querySelector('#fbagent-classic64'),hideMinimapBtn=root.querySelector('#fbagent-hide-minimap');
var defaultsBtn=root.querySelector('#fbagent-defaults');
var storageNoteEl=root.querySelector('#fbagent-storage-note'),msgEl=root.querySelector('#fbagent-msg');
var confirmEl=root.querySelector('#fbagent-confirm'),confirmTitleEl=root.querySelector('#fbagent-confirm-title'),confirmTextEl=root.querySelector('#fbagent-confirm-text'),confirmYesBtn=root.querySelector('#fbagent-confirm-yes');
var rangeInputs=Array.prototype.slice.call(root.querySelectorAll('input[type="range"][data-setting]'));
var sizeBtns=Array.prototype.slice.call(root.querySelectorAll('[data-fbagent-action="minimap-size"]'));

sigEl.textContent='D.U.M.B. // '+sublevel;
if(!hasMap){
  // Veteran: no map tab, no map view, no map settings, no unused map panel.
  if(mapTabEl&&mapTabEl.parentNode)mapTabEl.parentNode.removeChild(mapTabEl);
  if(mapViewEl&&mapViewEl.parentNode)mapViewEl.parentNode.removeChild(mapViewEl);
  Array.prototype.slice.call(root.querySelectorAll('[data-fbagent-rookie-only="true"]')).forEach(function(el){
    if(el.parentNode)el.parentNode.removeChild(el);
  });
  locEl.textContent=(host.role||'VETERAN AGENT');
}else{
  locEl.textContent='';
  try{host.attachMapContent({body:mapBodyEl,legend:mapLegendEl,loc:locEl});}catch(e){}
}
if(!hasObjectives){
  if(objectivesTabEl&&objectivesTabEl.parentNode)objectivesTabEl.parentNode.removeChild(objectivesTabEl);
  if(objectivesViewEl&&objectivesViewEl.parentNode)objectivesViewEl.parentNode.removeChild(objectivesViewEl);
}

// ---- achievements view (FB-014 optional, guarded extension) -----------------
var achievementsEnabled=false,achTabEl=null,achViewEl=null,achListEl=null,achievementsDirty=true;
var ACH_CSS=[
'#fbagent .fbagent-achwrap{display:flex;flex-direction:column;gap:8px}',
'#fbagent .fbagent-achtotal{padding:6px 9px;border:1px solid rgba(137,180,139,.24);border-radius:2px;background:rgba(8,20,13,.55);font:bold 10px/1.2 monospace;letter-spacing:.14em;color:#9dff8a}',
'#fbagent .fbagent-achtotal b{color:#f0d79f}',
'#fbagent .fbagent-achsec{margin:0;border:1px solid rgba(137,180,139,.24);border-radius:2px;background:rgba(8,20,13,.55)}',
'#fbagent .fbagent-achsec h3{margin:0;padding:6px 9px;border-bottom:1px solid rgba(137,180,139,.2);font:bold 10px/1.15 monospace;letter-spacing:.14em;color:#9dff8a;background:rgba(10,24,16,.5)}',
'#fbagent .fbagent-achsec[data-section="pending"] h3{color:#f0d79f;border-bottom-color:rgba(240,215,159,.28)}',
'#fbagent .fbagent-ach{padding:7px 9px 8px;border-top:1px solid rgba(137,180,139,.12)}',
'#fbagent .fbagent-ach:first-of-type{border-top:0}',
'#fbagent .fbagent-achrow{display:flex;align-items:flex-start;gap:8px}',
'#fbagent .fbagent-achmark{flex:none;min-width:20px;text-align:center;font:bold 12px/1.35 monospace;color:#9dff8a}',
'#fbagent .fbagent-ach[data-state="locked"] .fbagent-achmark{color:rgba(185,214,186,.65)}',
'#fbagent .fbagent-ach[data-state="classified"] .fbagent-achmark{color:#f0d79f}',
'#fbagent .fbagent-achmain{flex:1;min-width:0}',
'#fbagent .fbagent-achtname{margin:0;font:bold 12px/1.3 monospace;letter-spacing:.06em;color:#d7e8d2;overflow-wrap:anywhere}',
'#fbagent .fbagent-ach[data-state="unlocked"] .fbagent-achtname{color:#f0eee2}',
'#fbagent .fbagent-ach[data-state="locked"] .fbagent-achtname{color:#a9bfa8;font-weight:normal}',
'#fbagent .fbagent-achdesc{margin:3px 0 0;font:10px/1.42 monospace;letter-spacing:.02em;color:rgba(190,214,190,.84);overflow-wrap:anywhere}',
'#fbagent .fbagent-achprog{margin:3px 0 0;font:9px/1.4 monospace;letter-spacing:.06em;color:#f0d79f}',
'#fbagent .fbagent-achmeta{margin:3px 0 0;font:9px/1.4 monospace;letter-spacing:.08em;color:rgba(154,190,156,.72)}',
'@media (orientation:landscape) and (max-height:460px){#fbagent .fbagent-ach{padding:5px 8px 6px}#fbagent .fbagent-achtname{font-size:11px}#fbagent .fbagent-achdesc{font-size:9.5px}}'
].join('\n');
function achievementsSupported(){try{return !!(host.hasAchievements&&host.hasAchievements());}catch(e){return false;}}
function enableAchievementsTab(){
  if(achievementsEnabled||!achievementsSupported())return false;
  var bodyEl=root.querySelector('.fbagent-body');
  if(!bodyEl||!settingsTabEl||!settingsViewEl||!settingsTabEl.parentNode||!settingsViewEl.parentNode)return false;
  achievementsEnabled=true;
  addStyle('fbagent-ach-style',ACH_CSS);
  achTabEl=doc.createElement('button');achTabEl.type='button';achTabEl.className='fbagent-tab';achTabEl.id='fbagent-tab-achievements';
  achTabEl.setAttribute('data-fbagent-action','view');achTabEl.dataset.view='achievements';achTabEl.setAttribute('role','tab');achTabEl.textContent='ACHIEVEMENTS';
  settingsTabEl.parentNode.insertBefore(achTabEl,settingsTabEl);
  achViewEl=doc.createElement('div');achViewEl.className='fbagent-view fbagent-scroll';achViewEl.setAttribute('data-fbagent-view','achievements');achViewEl.setAttribute('data-fbagent-scroll','true');achViewEl.hidden=true;
  achListEl=doc.createElement('div');achListEl.className='fbagent-achwrap';achListEl.id='fbagent-achlist';achListEl.setAttribute('aria-label','Achievements');
  achViewEl.appendChild(achListEl);
  settingsViewEl.parentNode.insertBefore(achViewEl,settingsViewEl);
  if(typeof host.subscribeAchievements==='function'){
    try{host.subscribeAchievements(function(){achievementsDirty=true;if(open&&view==='achievements')renderAchievements();});}catch(e){}
  }
  return true;
}
function achievementsHtml(vm){
  var total=vm&&isFinite(Number(vm.total))?Number(vm.total):0;
  var unlocked=vm&&isFinite(Number(vm.unlocked))?Number(vm.unlocked):0;
  var sections=vm&&Array.isArray(vm.sections)?vm.sections:[];
  var html='<div class="fbagent-achtotal" id="fbagent-achsummary">COMMENDATIONS RECORDED: <b>'+unlocked+'</b> / '+total+'</div>';
  var any=false;
  sections.forEach(function(sec){if(sec&&Array.isArray(sec.items)&&sec.items.length)any=true;});
  if(!any)return html+'<div class="fbagent-objempty">NO COMMENDATIONS RECORDED</div>';
  sections.forEach(function(sec){
    var items=sec&&Array.isArray(sec.items)?sec.items:[];
    if(!items.length)return;
    html+='<section class="fbagent-achsec" data-section="'+esc(sec.key)+'"><h3>'+esc(sec.title)+'</h3>';
    items.forEach(function(a){
      var st=a.state==='unlocked'?'unlocked':(a.state==='classified'?'classified':'locked');
      var mark=st==='unlocked'?'&#10003;':(st==='classified'?'[?]':'[ ]');
      html+='<article class="fbagent-ach" data-achievement-id="'+esc(a.id)+'" data-state="'+st+'">'
       +'<div class="fbagent-achrow"><span class="fbagent-achmark" aria-label="'+st+'">'+mark+'</span><div class="fbagent-achmain">'
       +'<p class="fbagent-achtname">'+esc(a.title)+'</p>';
      if(a.description)html+='<p class="fbagent-achdesc">'+esc(a.description)+'</p>';
      if(a.progress&&a.progress.text)html+='<p class="fbagent-achprog">PROGRESS: '+esc(a.progress.text)+'</p>';
      if(st==='unlocked'&&a.unlockedAtText)html+='<p class="fbagent-achmeta">RECORDED '+esc(a.unlockedAtText)+'</p>';
      html+='</div></div></article>';
    });
    html+='</section>';
  });
  return html;
}
function renderAchievements(){
  if(!achListEl||!achievementsEnabled)return;
  var vm=null;try{vm=host.getAchievementView?host.getAchievementView():null;}catch(e){vm=null;}
  achListEl.innerHTML=achievementsHtml(vm);
  achievementsDirty=false;
}

// ---- state ------------------------------------------------------------------
var open=false,view='settings',confirmKind=null;
var defaultView=hasMap?'map':(hasObjectives?'objectives':'settings');
var objectivesDirty=true,lastObjectiveSections=[];
var lastActionKey='',lastActionAt=0,lastPointerEl=null,suppressClickUntil=0;

function settingsValue(path){return host.settings.get(path);}
function refreshSettingsUi(){
  var s=host.settings.get();
  rangeInputs.forEach(function(input){
    var path=input.dataset.setting;
    var v=settingsValue(path);
    var pct=Math.round((typeof v==='number'?v:1)*100);
    input.value=String(pct);
    var out=root.querySelector('#'+input.id+'-out');
    if(out)out.textContent=pct+'%';
  });
  if(classicBtn){
    var on=!!(s.display&&s.display.classic64);
    classicBtn.textContent=on?'ON':'OFF';
    classicBtn.dataset.active=String(on);
    classicBtn.setAttribute('aria-pressed',String(on));
  }
  if(hasMap){
    var mp=host.getMapPrefs?host.getMapPrefs():null;
    sizeBtns.forEach(function(b){b.dataset.active=String(!!mp&&b.dataset.size===mp.size);b.setAttribute('aria-pressed',String(!!mp&&b.dataset.size===mp.size));});
    if(hideMinimapBtn){
      var hidden=!!(mp&&mp.hideMinimap);
      hideMinimapBtn.textContent=hidden?'SHOW MINIMAP':'HIDE MINIMAP';
      hideMinimapBtn.dataset.active=String(hidden);
      hideMinimapBtn.setAttribute('aria-pressed',String(hidden));
    }
  }
  var canR=!!(host.canRestart&&host.canRestart());
  restartBtn.disabled=!canR;
  restartBtn.title=canR?'Restore the most recent valid checkpoint':'No valid checkpoint is available';
  try{
    var st=host.settings.peek();
    storageNoteEl.textContent=st&&st.storage&&st.storage.persistent===false?'Settings storage is unavailable. Changes apply to this session only.':'';
  }catch(e){storageNoteEl.textContent='';}
}
function setMsg(text){msgEl.textContent=text||'';if(objMsgEl)objMsgEl.textContent=text||'';}

// ---- objectives view --------------------------------------------------------
function objectivesHtml(vm){
  var sections=vm&&Array.isArray(vm.sections)?vm.sections:[];
  lastObjectiveSections=sections.map(function(s){return {key:s.key,title:s.title,count:Array.isArray(s.items)?s.items.length:0};});
  objectivesDirty=false;
  if(!sections.length)return '<div class="fbagent-objempty">NO OBJECTIVES RECORDED</div>';
  return sections.map(function(sec){
    var items=Array.isArray(sec.items)?sec.items:[];
    var html='<section class="fbagent-objsec" data-section="'+esc(sec.key)+'"><h3>'+esc(sec.title)+'</h3>';
    items.forEach(function(o){
      var kind=o.kind==='optional'?'optional':'primary';
      html+='<article class="fbagent-obj" data-objective-id="'+esc(o.id)+'" data-kind="'+kind+'" data-completed="'+String(!!o.completed)+'">'
       +'<div class="fbagent-objrow"><span class="fbagent-objmark" aria-label="'+(o.completed?'completed':'incomplete')+'">'+(o.completed?'&#10003;':'[ ]')+'</span>'
       +'<div class="fbagent-objmain"><p class="fbagent-objtitle">'+esc(o.title)+(kind==='optional'?'<span class="fbagent-objtag">OPTIONAL</span>':'')+'</p>';
      if(o.description)html+='<p class="fbagent-objdesc">'+esc(o.description)+'</p>';
      var reqs=Array.isArray(o.requires)?o.requires:[];
      if(reqs.length)html+='<p class="fbagent-objreq">REQUIRES: '+reqs.map(function(r){return esc(r.title)+(r.completed?' &#10003;':' [ ]');}).join(' &middot; ')+'</p>';
      var steps=Array.isArray(o.steps)?o.steps:[];
      if(steps.length){
        html+='<ul class="fbagent-objsteps">';
        steps.forEach(function(st){
          html+='<li data-step-id="'+esc(st.id)+'" data-done="'+String(!!st.done)+'"><span class="fbagent-stepmark" aria-label="'+(st.done?'completed':'incomplete')+'">'+(st.done?'&#10003;':'[ ]')+'</span><span>'+esc(st.title)+'</span></li>';
        });
        html+='</ul>';
      }
      html+='</div></div></article>';
    });
    html+='</section>';
    return html;
  }).join('');
}
function renderObjectives(){
  if(!objListEl)return;
  var vm=null;try{vm=host.getObjectiveView?host.getObjectiveView():null;}catch(e){vm=null;}
  objListEl.innerHTML=objectivesHtml(vm);
}

function setView(next){
  if(!open)return false;
  if(next==='map'&&!hasMap)next=defaultView;
  if(next==='objectives'&&!hasObjectives)next=defaultView;
  if(next==='achievements'&&!achievementsEnabled)next=defaultView;
  if(next!=='map'&&next!=='objectives'&&next!=='settings'&&next!=='achievements')next=defaultView;
  view=next;
  root.dataset.view=view;
  if(mapViewEl)mapViewEl.hidden=view!=='map';
  if(objectivesViewEl)objectivesViewEl.hidden=view!=='objectives';
  if(achViewEl)achViewEl.hidden=view!=='achievements';
  settingsViewEl.hidden=view!=='settings';
  if(mapTabEl){mapTabEl.dataset.active=String(view==='map');mapTabEl.setAttribute('aria-selected',String(view==='map'));}
  if(objectivesTabEl){objectivesTabEl.dataset.active=String(view==='objectives');objectivesTabEl.setAttribute('aria-selected',String(view==='objectives'));}
  if(achTabEl){achTabEl.dataset.active=String(view==='achievements');achTabEl.setAttribute('aria-selected',String(view==='achievements'));}
  if(settingsTabEl){settingsTabEl.dataset.active=String(view==='settings');settingsTabEl.setAttribute('aria-selected',String(view==='settings'));}
  setMsg('');
  try{if(host.setView)host.setView(view);}catch(e){}
  if(view==='settings')refreshSettingsUi();
  if(view==='objectives'){renderObjectives();if(objectivesViewEl){try{objectivesViewEl.scrollTop=0;}catch(e){}}}
  if(view==='achievements'){renderAchievements();if(achViewEl){try{achViewEl.scrollTop=0;}catch(e){}}}
  return true;
}
function hideConfirm(){confirmKind=null;confirmEl.hidden=true;}
function showConfirm(kind){
  var c=CONFIRMS[kind];if(!c)return;
  confirmKind=kind;
  confirmTitleEl.textContent=c.title;confirmTextEl.textContent=c.text;confirmYesBtn.textContent=c.yes;
  confirmEl.hidden=false;
}
function openInterface(requestedView,opts){
  opts=opts||{};
  if(open){if(requestedView)setView(requestedView);return true;}
  // Default views: Rookie MAP, Veteran OBJECTIVES. The approved Veteran PAUSE
  // button calls open('settings'); the first open shows OBJECTIVES. A caller
  // that needs SETTINGS directly passes {explicit:true}.
  var wanted=defaultView;
  if(requestedView==='map'&&hasMap)wanted='map';
  else if(requestedView==='objectives'&&hasObjectives)wanted='objectives';
  else if(requestedView==='settings'&&opts.explicit===true)wanted='settings';
  var allowed=false;
  try{allowed=host.enterInterface(wanted);}catch(e){allowed=false;}
  if(!allowed)return false;
  open=true;root.hidden=false;root.dataset.open='true';
  hideConfirm();
  setView(wanted);
  refreshSettingsUi();
  if(opts.message)setMsg(opts.message);
  return true;
}
function closeInterface(reason){
  if(!open)return false;
  hideConfirm();
  open=false;root.dataset.open='false';root.hidden=true;
  setMsg('');
  try{host.leaveInterface(reason);}catch(e){}
  return true;
}

function handleAction(el){
  if(!el)return;
  var a=el.dataset.fbagentAction;
  if(confirmKind){
    if(a==='confirm-no'){hideConfirm();return;}
    if(a==='confirm-yes'){confirmYes();return;}
    return; // modal confirmation: other controls wait for Cancel/Confirm
  }
  if(a==='resume'){closeInterface('resume');return;}
  if(a==='view'){setView(el.dataset.view);return;}
  if(a==='restart'){
    if(!host.canRestart||!host.canRestart()){refreshSettingsUi();setMsg('No valid checkpoint is available.');return;}
    showConfirm('restart');return;
  }
  if(a==='exit'){showConfirm('exit');return;}
  if(a==='defaults'){showConfirm('defaults');return;}
  if(a==='toggle-classic64'){
    host.settings.set('display.classic64',!host.settings.get('display.classic64'));
    refreshSettingsUi();return;
  }
  if(a==='minimap-size'){
    if(hasMap&&host.setMapPrefs)host.setMapPrefs({size:el.dataset.size});
    refreshSettingsUi();return;
  }
  if(a==='toggle-minimap'){
    if(hasMap&&host.getMapPrefs&&host.setMapPrefs){
      var mp=host.getMapPrefs();
      host.setMapPrefs({hideMinimap:!(mp&&mp.hideMinimap)});
    }
    refreshSettingsUi();return;
  }
}
function confirmYes(){
  var kind=confirmKind;
  if(kind==='defaults'){
    hideConfirm();
    try{host.restoreDefaults();}catch(e){}
    refreshSettingsUi();setMsg('Settings restored to defaults.');return;
  }
  if(kind==='restart'){
    hideConfirm();
    if(!host.canRestart||!host.canRestart()){refreshSettingsUi();setMsg('No valid checkpoint is available.');return;}
    var r=null;
    try{r=host.restartCheckpoint();}catch(e){r={ok:false,reason:String(e&&e.message||e)};}
    if(!r||!r.ok){
      var reopened=openInterface(null,{message:'Checkpoint restore failed: '+((r&&r.reason)||'unknown')});
      if(!reopened)setMsg('Checkpoint restore failed.');
    }
    return;
  }
  if(kind==='exit'){
    hideConfirm();
    var x=null;
    try{x=host.exitToMainMenu();}catch(e){x={ok:false,reason:String(e&&e.message||e)};}
    if(x&&x.ok===false)setMsg('Could not return to the main menu: '+(x.reason||'unknown'));
    return;
  }
}

// ---- settings live updates --------------------------------------------------
rangeInputs.forEach(function(input){
  input.addEventListener('input',function(){
    var pct=Number(input.value);
    if(!isFinite(pct))return;
    var out=root.querySelector('#'+input.id+'-out');
    if(out)out.textContent=Math.round(pct)+'%';
    host.settings.set(input.dataset.setting,pct/100);
  });
});
host.settings.subscribe(function(){if(open)refreshSettingsUi();});
if(hasObjectives&&typeof host.subscribeObjectives==='function'){
  try{host.subscribeObjectives(function(){if(open&&view==='objectives')renderObjectives();else objectivesDirty=true;});}catch(e){}
}

// ---- input isolation --------------------------------------------------------
var CAPTURE_EVENTS=['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel','mousedown','mouseup','click','dblclick','contextmenu','wheel','dragstart','keydown','keyup'];
var SCROLL_EVENTS=['touchstart','touchmove','touchend','touchcancel','pointerdown','pointermove','pointerup','pointercancel','wheel'];
function eventTarget(e){
  if((e.type==='touchstart'||e.type==='touchend'||e.type==='touchmove')&&e.changedTouches&&e.changedTouches[0]){
    var t=e.changedTouches[0];var el=doc.elementFromPoint(t.clientX,t.clientY);if(el)return el;
  }
  return e.target;
}
function isRangeTarget(t){return !!(t&&t.closest&&t.closest('input[type="range"]'));}
function isScrollTarget(t){return !!(t&&t.closest&&t.closest('[data-fbagent-scroll="true"]'));}
function block(e){if(e.cancelable)e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}
function onCapture(e){
  if(!open)return;
  var t=eventTarget(e);
  var inside=!!(t&&t.contains&&root.contains(t));
  if(e.type==='keydown'){
    if(e.key==='Escape'){
      block(e);
      if(confirmKind)hideConfirm();else closeInterface('escape');
      return;
    }
    if(isRangeTarget(t))return;
    block(e);return;
  }
  if(isRangeTarget(t)){
    // Native sliders need their own input events. Game sticks were reset on
    // open and the audio resume guard stops unlock listeners resuming audio.
    return;
  }
  if(inside){
    var el=t.closest?t.closest('[data-fbagent-action]'):null;
    if((e.type==='pointerdown'||e.type==='touchstart'||e.type==='click')&&el){
      block(e);
      var now=Date.now();
      if(e.type==='click'){
        if(el===lastPointerEl&&now<suppressClickUntil)return;
        handleAction(el);return;
      }
      var key=(el.dataset.fbagentAction||'')+'|'+(el.dataset.view||'')+'|'+(el.dataset.size||'')+'|'+(el.id||'');
      if(key===lastActionKey&&now-lastActionAt<400)return;
      lastActionAt=now;lastActionKey=key;
      lastPointerEl=el;suppressClickUntil=now+900;
      handleAction(el);
      return;
    }
    if(isScrollTarget(t)&&SCROLL_EVENTS.indexOf(e.type)>=0){
      // Settings list scroll: keep native touch / wheel scrolling alive, but
      // stop the event before gameplay-level listeners can see it.
      if(e.type==='wheel'){if(e.cancelable)e.preventDefault();e.stopPropagation();return;}
      // touch: do not stop propagation so the browser keeps native momentum scroll
      e.stopPropagation();
      return;
    }
    block(e);return;
  }
  // Event outside the interface: never reaches gameplay controls.
  block(e);
}
CAPTURE_EVENTS.forEach(function(ev){win.addEventListener(ev,onCapture,{capture:true,passive:false});});

function status(){
  var confirmElVisible=!confirmEl.hidden;
  return {
    version:2,open:open,view:view,confirm:confirmKind,confirmVisible:confirmElVisible,
    hasMap:hasMap,hasObjectives:hasObjectives,sublevel:sublevel,sig:sigEl.textContent,role:host.role,
    defaultView:defaultView,objectivesDirty:objectivesDirty,objectiveSections:lastObjectiveSections.slice(),
    restartDisabled:restartBtn.disabled,
    tabs:Array.prototype.slice.call(root.querySelectorAll('.fbagent-tab')).map(function(b){return {view:b.dataset.view,active:b.dataset.active==='true'};}),
    mapViewPresent:!!(mapViewEl&&mapViewEl.isConnected),objectivesViewPresent:!!(objectivesViewEl&&objectivesViewEl.isConnected),mapSettingsPresent:sizeBtns.some(function(b){return b.isConnected;})||!!(hideMinimapBtn&&hideMinimapBtn.isConnected),
    hasAchievements:achievementsEnabled,achievementsViewPresent:!!(achViewEl&&achViewEl.isConnected),achievementsDirty:achievementsDirty,
    bounds:(function(){var r=root.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};})()
  };
}
enableAchievementsTab();
win.FreebuffAgentInterface={
  version:2,
  open:openInterface,close:closeInterface,setView:setView,isOpen:function(){return open;},currentView:function(){return view;},
  status:status,
  enableAchievementsTab:enableAchievementsTab,
  refreshAchievements:function(){achievementsDirty=true;if(open&&view==='achievements')renderAchievements();},
  hasAchievementsTab:function(){return achievementsEnabled;},
  // Test helpers (do not use in gameplay code).
  _root:root
};
})();

;
/* FB-011C B2 gameplay/render clock alignment v1.
 *
 * Runs INSIDE the B2 gameplay window after freebuff_b2_agent_v1.js (which
 * creates the approved FB-009 pause controller) and before the B2 objective
 * HUD / Agent Interface v2 extension.
 *
 * Root cause fixed here: the approved FB-009 pause controller freezes
 * performance.now() while the Agent Interface is open and subtracts paused
 * time after resume. The approved B2 V8 HUD (frank_hud_v81_shared.js) and the
 * reload animation (frank_hud_v81_checkpoint_bridge.js) advance events from
 * raw requestAnimationFrame timestamps, while firing/reload state is stamped
 * with performance.now(). After one pause of at least 290 ms, a new shot or
 * reload timestamp is behind the raw rAF timestamp by the paused duration:
 * the HUD immediately treats the fade/fire action as expired, so recoil,
 * muzzle flash and the reload animation do not draw, even though gunfire
 * audio, enemy damage and ammunition accounting still work.
 *
 * This applies the same clock alignment already used by the approved FB-011A
 * B1 agent v2 (freebuff_b1_agent_v2.js alignRafClock): every rAF callback gets
 * pause.clock(), the same clock performance.now() returns. The pause queue
 * still stops and resumes the gameplay loop; only the timestamp value changes.
 * No weapon art, animation data, audio, damage, ammo or reload rule is changed.
 *
 * API (window.FreebuffB2AgentClock): version, aligned, wrapperInstalled,
 *   gameplayNow(), realNow(), status().
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB2AgentClock&&win.FreebuffB2AgentClock.version>=1)return;
var host=win.FreebuffAgentHost;
var pause=host&&host.pause;
if(!pause||typeof pause.clock!=='function'||typeof pause.realNow!=='function'){
  throw Error('FB-011C B2 clock alignment: B2 Agent pause controller is unavailable');
}
var lastError=null,wrapperInstalled=false;
(function alignRafClock(){
  try{
    var raf=win.requestAnimationFrame;
    if(typeof raf!=='function')return;
    if(raf.__fb011cB2Clock){
      wrapperInstalled=true;
      return;
    }
    var wrapped=function(cb){
      if(typeof cb!=='function')return raf.call(win,cb);
      return raf.call(win,function(){return cb(pause.clock());});
    };
    wrapped.__fb011cB2Clock=true;
    win.requestAnimationFrame=wrapped;
    wrapperInstalled=true;
  }catch(e){lastError='raf-clock: '+String(e&&e.message||e);}
})();
win.FreebuffB2AgentClock={
  version:1,
  aligned:wrapperInstalled&&!lastError,
  wrapperInstalled:wrapperInstalled,
  gameplayNow:function(){return pause.clock();},
  realNow:function(){return pause.realNow();},
  lastError:function(){return lastError;},
  status:function(){
    return {version:1,aligned:wrapperInstalled&&!lastError,wrapperInstalled:wrapperInstalled,
      gameplayNow:Math.round(pause.clock()*100)/100,realNow:Math.round(pause.realNow()*100)/100,
      pause:pause.status?pause.status():null,lastError:lastError};
  }
};
})();

;
/* FB-011D B2 pistol firing consistency v1.
 *
 * Runs INSIDE the B2 gameplay window after the approved V8 HUD, the B2 Agent
 * host, and the FB-011C clock alignment are ready.
 *
 * Confirmed cause: a hit on the security patient calls the approved bridge's
 * synchronous render() inside shoot(). That world render blocks the main
 * thread for roughly 80-120 ms in software rendering and longer on a phone.
 * The approved V8 HUD uses elapsed wall-clock time from shotAt for its
 * muzzle-flash window (0-65 ms) and firing/recoil window (0-290 ms). When the
 * first HUD frame after a hit arrives after 65 ms, the approved flash is
 * skipped; if the frame delay reaches 290 ms, the recoil/firing action is
 * skipped completely even though audio, ammo and damage were applied. A wall
 * or empty-space miss does not call render() inside shoot(), so its first HUD
 * frame arrives promptly and the same approved presentation works.
 *
 * Correction: keep the approved assets, curves, timings, shot event, audio,
 * ammo, damage and reload logic unchanged. The approved HUD animation/recoil
 * and muzzle flash now start from the first rendered HUD frame that observes
 * a new shot, instead of being discarded because a slow render delayed that
 * frame past the wall-clock window. The approved V8 HUD sample curves and
 * 290 ms recoil / 65 ms flash / 900 ms reload durations remain exactly as
 * approved. No event is duplicated and no weapon rule is changed.
 *
 * API (window.FreebuffB2WeaponConsistency): version, ready, status().
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB2WeaponConsistency&&win.FreebuffB2WeaponConsistency.version>=1)return;
var origView=win.FrankHUDCheckpointView;
if(typeof origView!=='function')throw Error('FB-011D weapon consistency: HUD checkpoint view is unavailable');
if(typeof win.requestAnimationFrame!=='function')throw Error('FB-011D weapon consistency: requestAnimationFrame is unavailable');
var clock=win.FreebuffB2AgentClock||null;
var lastRawShotAt=null,presentShotAt=-Infinity,frameNow=null,seenShots=0,lastError=null;

// Track the aligned timestamp of the rAF callback currently being dispatched.
// The approved HUD's read() is called inside its rAF frame; using that exact
// frame timestamp guarantees now - shotAt is 0 on the first visible frame.
(function wrapFrameTimestamp(){
  try{
    var prevRaf=win.requestAnimationFrame;
    if(prevRaf&&prevRaf.__fb011dB2WeaponConsistency)return;
    var wrapped=function(cb){
      if(typeof cb!=='function')return prevRaf.call(win,cb);
      return prevRaf.call(win,function(t){
        var prev=frameNow;frameNow=t;
        try{return cb.apply(this,arguments);}finally{frameNow=prev;}
      });
    };
    wrapped.__fb011dB2WeaponConsistency=true;
    win.requestAnimationFrame=wrapped;
  }catch(e){lastError='raf: '+String(e&&e.message||e);}
})();

function view(){
  var s=origView();
  if(!s)return s;
  var raw=s.shotAt;
  if(Number.isFinite(raw)){
    if(raw!==lastRawShotAt){
      // Non-HUD callers outside an animation frame keep the raw timestamp so
      // they cannot consume the new shot before the HUD presents it.
      if(frameNow===null)return s;
      lastRawShotAt=raw;
      presentShotAt=frameNow;
      seenShots++;
    }
    if(lastRawShotAt===raw&&Number.isFinite(presentShotAt)){
      var out=Object.assign({},s);
      out.shotAt=presentShotAt;
      return out;
    }
  }
  return s;
}

win.FrankHUDCheckpointView=view;
win.FreebuffB2WeaponConsistency={
  version:1,
  ready:!lastError,
  status:function(){
    return {
      version:1,ready:!lastError,seenShots:seenShots,
      lastRawShotAt:lastRawShotAt,presentShotAt:Number.isFinite(presentShotAt)?presentShotAt:null,
      clockAligned:!!(clock&&clock.aligned),lastError:lastError
    };
  }
};
})();

;
/* FB-013 reusable developer performance core v1.
 * Loaded into a B1 or B2 gameplay window by freebuff_campaign_page_v6.js only
 * when a developer mode is selected (?fb013=diag, ?fb013=optimized, ...).
 * Normal gameplay loads nothing from FB-013.
 *
 * Measures only what the browser actually exposes:
 *  - frame pacing from requestAnimationFrame timestamps (dedicated probe)
 *  - per-frame main-thread animation callback work, split into render
 *    (wrapped render()) and other rAF work (update + UI callbacks)
 *  - canvas buffer / CSS / device pixel ratio, viewport, display mode
 *  - Web Audio contexts and buffer sources (tracked from attach)
 *  - JS heap only where the browser provides performance.memory (Chromium)
 *  - adapter-supplied render/entity counters (see freebuff_b2_perf_v1.js)
 * No network access. No gameplay logic. Idempotent. Reversible (restore()).
 */
(function () {
  'use strict';
  var win = window;
  if (win.FreebuffPerf && win.FreebuffPerf.version >= 1) return;
  var cfg = { mode: 'diag', overlay: false, optimize: false, bench: false, level: '?' };
  try { if (win.FREEBUFF_FB013) for (var k in win.FREEBUFF_FB013) cfg[k] = win.FREEBUFF_FB013[k]; } catch (e) {}
  var perfNow = (win.performance && win.performance.now) ? win.performance.now.bind(win.performance) : function () { return Date.now(); };
  var origRAF = win.requestAnimationFrame ? win.requestAnimationFrame.bind(win) : null;
  var origRender = win.render;
  var adapter = null;
  var restored = false, installed = false;
  var MAXS = 600;
  var ring = { dt: new Float32Array(MAXS), upd: new Float32Array(MAXS), ren: new Float32Array(MAXS), calls: new Uint8Array(MAXS), head: 0, count: 0 };
  var lastT = null, accWork = 0, accRender = 0, accCalls = 0, probeStarted = false;
  var frameCount = 0, renderCalls = 0, renderTotal = 0, workTotal = 0, gapCount = 0;
  var lifecycle = [], notes = [], benchmarks = [];
  var SPIKES_MS = 25;
  var audio = { contexts: [], started: 0, ended: 0, active: 0, peak: 0 };
  var hooks = [];
  var beforeRender = [], afterRender = [];

  function safe(fn, dflt) { try { var v = fn(); return v === undefined ? dflt : v; } catch (e) { return dflt; } }
  function round(v, n) { var m = Math.pow(10, n === undefined ? 2 : n); return Math.round(v * m) / m; }

  // ---- frame sampling -------------------------------------------------------
  function pushSample(dt, upd, ren, calls) {
    var i = ring.head;
    ring.dt[i] = dt; ring.upd[i] = upd; ring.ren[i] = ren; ring.calls[i] = calls;
    ring.head = (i + 1) % MAXS;
    if (ring.count < MAXS) ring.count++;
  }
  function forEachSample(fn) {
    var n = ring.count, start = (ring.head - n + MAXS) % MAXS;
    for (var i = 0; i < n; i++) { var j = (start + i) % MAXS; fn(ring.dt[j], ring.upd[j], ring.ren[j], ring.calls[j], i); }
  }
  function pct(sorted, p) {
    if (!sorted.length) return 0;
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  }
  function stats(limit) {
    var dts = [], rens = [], rendFrames = [], upds = [], cls = [], calls = 0, spikes = 0, n = 0;
    forEachSample(function (dt, upd, ren, cl) { dts.push(dt); rens.push(ren); if (ren > 0) rendFrames.push(ren); upds.push(upd); cls.push(cl); calls += cl; n++; });
    if (limit && dts.length > limit) {
      dts = dts.slice(-limit); rens = rens.slice(-limit); upds = upds.slice(-limit); cls = cls.slice(-limit);
      rendFrames = []; calls = 0;
      for (var q = 0; q < rens.length; q++) { if (rens[q] > 0) rendFrames.push(rens[q]); calls += cls[q]; }
      n = dts.length;
    }
    if (!dts.length) return { samples: 0 };
    var sumDt = 0, sumRen = 0, sumUpd = 0;
    for (var i = 0; i < n; i++) { sumDt += dts[i]; sumRen += rens[i]; sumUpd += upds[i]; if (dts[i] > SPIKES_MS) spikes++; }
    var sDt = dts.slice().sort(function (a, b) { return a - b; });
    var sRen = (rendFrames.length ? rendFrames : rens).slice().sort(function (a, b) { return a - b; });
    var avgDt = sumDt / n;
    return {
      samples: n,
      currentFps: round(1000 / dts[n - 1], 1),
      avgFps: round(1000 / avgDt, 1),
      frameAvgMs: round(avgDt, 2),
      frameP50Ms: round(pct(sDt, 0.5), 2),
      frameP95Ms: round(pct(sDt, 0.95), 2),
      frameMaxMs: round(sDt[n - 1], 2),
      spikes25: spikes,
      spikeRecentMs: spikes ? dts.filter(function (v) { return v > SPIKES_MS; }).slice(-5).map(function (v) { return round(v, 1); }) : [],
      recentFrameMs: dts.slice(-8).map(function (v) { return round(v, 1); }),
      updateAvgMs: round(sumUpd / n, 2),
      renderAvgMs: round(sumRen / n, 2),
      renderP95Ms: round(pct(sRen, 0.95), 2),
      renderMaxMs: round(sRen[sRen.length - 1], 2),
      renderFrames: rendFrames.length,
      renderCallsPerFrame: round(calls / n, 2),
      windowSpanMs: round(sumDt, 0)
    };
  }

  // ---- environment info -----------------------------------------------------
  function canvasInfo() {
    var c = safe(function () { return adapter && adapter.canvas ? adapter.canvas() : null; }, null) || win.document.getElementById('screen') || win.document.querySelector('canvas');
    var def = safe(function () { return adapter && adapter.canvasInfo ? adapter.canvasInfo() : null; }, null);
    if (!c) return def || null;
    var r = safe(function () { return c.getBoundingClientRect(); }, null) || { width: 0, height: 0 };
    var dpr = win.devicePixelRatio || 1;
    return {
      id: c.id || null,
      bufferWidth: c.width, bufferHeight: c.height,
      cssWidth: round(r.width, 1), cssHeight: round(r.height, 1),
      dpr: dpr,
      bufferPerCssPx: r.width ? round(c.width / r.width, 3) : null,
      bufferPerDevicePx: r.width ? round(c.width / (r.width * dpr), 3) : null,
      hudCanvases: safe(function () { return adapter && adapter.hudCanvasInfo ? adapter.hudCanvasInfo() : null; }, null),
      note: def && def.bufferNote ? def.bufferNote : null
    };
  }
  function viewportInfo() {
    var vv = win.visualViewport;
    return {
      innerWidth: win.innerWidth, innerHeight: win.innerHeight,
      visualWidth: vv ? round(vv.width, 1) : null, visualHeight: vv ? round(vv.height, 1) : null,
      screenWidth: win.screen ? win.screen.width : null, screenHeight: win.screen ? win.screen.height : null,
      orientation: safe(function () { return (win.screen && win.screen.orientation && win.screen.orientation.type) || (win.innerWidth > win.innerHeight ? 'landscape' : 'portrait'); }, null),
      touch: ('ontouchstart' in win) || (navigator.maxTouchPoints > 0)
    };
  }
  function displayMode() {
    if (navigator.standalone === true) return 'standalone (iOS)';
    try {
      if (win.matchMedia('(display-mode: standalone)').matches) return 'standalone';
      if (win.matchMedia('(display-mode: fullscreen)').matches) return 'fullscreen';
      if (win.matchMedia('(display-mode: minimal-ui)').matches) return 'minimal-ui';
    } catch (e) {}
    return 'browser';
  }
  function audioInfo() {
    var states = {};
    for (var i = 0; i < audio.contexts.length; i++) {
      var s = safe(function () { return audio.contexts[i].state; }, 'unknown');
      states[s] = (states[s] || 0) + 1;
    }
    return {
      contextsCreatedSinceAttach: audio.contexts.length,
      contextStates: states,
      oneShotSourcesStarted: audio.started,
      oneShotSourcesEnded: audio.ended,
      oneShotSourcesActive: audio.active,
      oneShotSourcesPeak: audio.peak,
      note: 'Active and started Web Audio buffer sources (looping sources stay active until stopped). Contexts created before this module attached are not counted; buffer sources are counted through the shared Web Audio prototype.'
    };
  }
  function heapInfo() {
    var m = safe(function () { return win.performance && win.performance.memory; }, null);
    if (!m || typeof m.usedJSHeapSize !== 'number') return { available: false, note: 'performance.memory is not available in this browser (Safari/Firefox).' };
    return { available: true, source: 'performance.memory (Chromium only)', usedMB: round(m.usedJSHeapSize / 1048576, 1), totalMB: round(m.totalJSHeapSize / 1048576, 1), limitMB: round(m.jsHeapSizeLimit / 1048576, 1) };
  }
  function deviceInfo() {
    return {
      userAgent: navigator.userAgent,
      platform: navigator.platform || null,
      hardwareConcurrency: navigator.hardwareConcurrency || null,
      deviceMemoryGB: typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null,
      pixelRatio: win.devicePixelRatio || 1,
      displayMode: displayMode(),
      standalone: navigator.standalone === true,
      maxTouchPoints: navigator.maxTouchPoints || 0
    };
  }

  // ---- lifecycle ------------------------------------------------------------
  function logLifecycle(type, extra) {
    var ev = { at: Date.now(), type: type };
    if (extra) for (var k in extra) ev[k] = extra[k];
    lifecycle.push(ev);
    if (lifecycle.length > 60) lifecycle.shift();
  }
  var hiddenAt = 0;
  function onVis() {
    if (win.document.hidden) { hiddenAt = Date.now(); lastT = null; logLifecycle('hidden'); }
    else { logLifecycle('visible', hiddenAt ? { backgroundMs: Date.now() - hiddenAt } : null); hiddenAt = 0; lastT = null; }
  }
  function onPageHide() { lastT = null; logLifecycle('pagehide'); }
  function onPageShow() { lastT = null; logLifecycle('pageshow'); }
  function onResize() { logLifecycle('resize', { w: win.innerWidth, h: win.innerHeight }); }
  function onOrientation() { logLifecycle('orientation', { orientation: viewportInfo().orientation }); }
  function bind(target, type, fn, opt) { try { target.addEventListener(type, fn, opt || false); hooks.push([target, type, fn, opt || false]); } catch (e) {} }

  // ---- hooks ----------------------------------------------------------------
  function hookRender() {
    if (typeof origRender !== 'function' || origRender.__fb013Wrapped) return;
    var wrapped = function () {
      var t0 = perfNow(), i;
      for (i = 0; i < beforeRender.length; i++) { try { beforeRender[i](); } catch (e) {} }
      try { return origRender.apply(this, arguments); }
      finally {
        var d = perfNow() - t0;
        renderCalls++; renderTotal += d; accRender += d; accCalls++;
        for (i = 0; i < afterRender.length; i++) { try { afterRender[i](d); } catch (e) {} }
      }
    };
    wrapped.__fb013Wrapped = true;
    win.render = wrapped;
  }
  function hookRAF() {
    if (!origRAF) return;
    // Time every rAF callback registered by the game window. This works
    // whatever other approved wrappers (pause clock, map gate, HUD) are layered
    // inside or outside this wrapper.
    win.requestAnimationFrame = function (cb) {
      if (typeof cb !== 'function') return origRAF(cb);
      return origRAF(function (t) {
        var s = perfNow();
        try { return cb(t); }
        finally { accWork += perfNow() - s; }
      });
    };
    // Dedicated probe measures real frame timestamps and closes each frame.
    function probe(t) {
      if (restored) return;
      var hidden = safe(function () { return !!win.document.hidden; }, false);
      if (!hidden && t >= 0) {
        if (lastT !== null) {
          var dt = t - lastT;
          if (dt > 500) { gapCount++; logLifecycle('long-gap', { gapMs: Math.round(dt) }); }
          else if (dt > 0) {
            var ren = accRender, work = accWork;
            var upd = work - ren; if (upd < 0) upd = 0;
            pushSample(dt, upd, ren, accCalls);
            frameCount++; workTotal += work;
          }
        }
        lastT = t;
      } else lastT = null;
      accWork = 0; accRender = 0; accCalls = 0;
      origRAF(probe);
    }
    if (!probeStarted) { probeStarted = true; origRAF(probe); }
  }
  function hookAudio() {
    try {
      var AC = win.AudioContext || win.webkitAudioContext;
      if (AC && !AC.__fb013Wrapped) {
        var WrappedAC = function (a, b, c) {
          var ctx = new AC(a, b, c);
          if (ctx && audio.contexts.length < 24) audio.contexts.push(ctx);
          return ctx;
        };
        WrappedAC.prototype = AC.prototype;
        try { Object.setPrototypeOf(WrappedAC, AC); } catch (e) {}
        WrappedAC.__fb013Wrapped = true;
        if (win.AudioContext) win.AudioContext = WrappedAC;
        if (win.webkitAudioContext && win.webkitAudioContext === AC) win.webkitAudioContext = WrappedAC;
      }
      var B = (win.BaseAudioContext && win.BaseAudioContext.prototype) || (AC && AC.prototype);
      if (B && !B.__fb013SrcHooked && typeof B.createBufferSource === 'function') {
        B.__fb013SrcHooked = true;
        var origCBS = B.createBufferSource;
        B.createBufferSource = function () {
          var node = origCBS.apply(this, arguments);
          try {
            if (node && !node.__fb013Hooked) {
              node.__fb013Hooked = true;
              var os = node.start;
              node.start = function () {
                if (!node.__fb013Counted) {
                  node.__fb013Counted = true;
                  audio.started++; audio.active++; if (audio.active > audio.peak) audio.peak = audio.active;
                }
                return os.apply(this, arguments);
              };
              node.addEventListener('ended', function () {
                if (node.__fb013Counted) { node.__fb013Counted = false; audio.ended++; audio.active = Math.max(0, audio.active - 1); }
              });
            }
          } catch (e) {}
          return node;
        };
      }
    } catch (e) {}
  }
  function hookKeys() {
    // Toggle with P from this window or any accessible ancestor document
    // (key events do not cross iframe documents).
    var seen = [];
    function addDoc(d) {
      if (!d || seen.indexOf(d) >= 0) return;
      seen.push(d);
      bind(d, 'keydown', function (e) {
        if (e.key !== 'p' && e.key !== 'P') return;
        var tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        setOverlay(!ui.on);
      });
    }
    addDoc(win.document);
    var w = win, depth = 0;
    while (depth < 4) {
      try { if (!w.parent || w.parent === w) break; w = w.parent; addDoc(w.document); } catch (e) { break; }
      depth++;
    }
    bind(win, 'keydown', function (e) {
      if (e.key !== 'p' && e.key !== 'P') return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.target === win.document || e.target === win.document.body) setOverlay(!ui.on);
    });
  }

  // ---- snapshot -------------------------------------------------------------
  function snapshot(limit) {
    var st = stats(limit);
    var a = adapter;
    return {
      at: Date.now(),
      level: cfg.level,
      zone: safe(function () { return a && a.zone ? a.zone() : null; }, null),
      frames: st,
      render: safe(function () { return a && a.work ? a.work() : null; }, null),
      entities: safe(function () { return a && a.entities ? a.entities() : null; }, null),
      optimizations: safe(function () { return a && a.optimizations ? a.optimizations() : null; }, null),
      counters: { framesClosed: frameCount, renderCalls: renderCalls, renderTotalMs: round(renderTotal, 1), workTotalMs: round(workTotal, 1), longGaps: gapCount },
      canvas: canvasInfo(),
      viewport: viewportInfo(),
      displayMode: displayMode(),
      audio: audioInfo(),
      heap: heapInfo(),
      lifecycleTail: lifecycle.slice(-4)
    };
  }
  function report() {
    return {
      app: 'D.U.M.B.', assignment: 'FB-013', module: 'freebuff_perf_core_v1', generatedAt: new Date().toISOString(),
      config: cfg, device: deviceInfo(), snapshot: snapshot(), benchmarks: benchmarks.slice(), notes: notes.slice()
    };
  }
  function jsonText() { return JSON.stringify(report(), null, 1); }
  function copyReport() {
    var text = jsonText();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
      }
    } catch (e) {}
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = win.document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      win.document.body.appendChild(ta); ta.select();
      if (ta.setSelectionRange) ta.setSelectionRange(0, text.length);
      var ok = win.document.execCommand && win.document.execCommand('copy');
      win.document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }
  function downloadReport() {
    try {
      var text = jsonText();
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = win.document.createElement('a');
      a.href = url; a.download = 'DUMB_FB013_' + String(cfg.level || 'game').replace(/[^A-Za-z0-9]+/g, '_') + '_diagnostics.json';
      win.document.body.appendChild(a); a.click();
      setTimeout(function () { try { win.document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 4000);
      return true;
    } catch (e) { return false; }
  }
  function measure(ms) {
    reset();
    return new Promise(function (resolve) {
      setTimeout(function () { resolve(snapshot()); }, Math.max(50, ms || 1000));
    });
  }
  function reset() { ring.head = 0; ring.count = 0; lastT = null; accWork = 0; accRender = 0; accCalls = 0; }

  // ---- overlay --------------------------------------------------------------
  var ui = { box: null, text: null, chip: null, timer: 0, on: false };
  function overlayLines(s) {
    var f = s.frames || {}, r = s.render || {}, e = s.entities || {}, c = s.canvas || {}, v = s.viewport || {}, a = s.audio || {}, h = s.heap || {};
    var o = s.optimizations || {};
    var L = [];
    L.push('FB-013 DIAG · ' + (cfg.level || '?') + (o.frustumCull !== undefined ? (o.frustumCull ? ' · OPT' : ' · BASE') : ''));
    if (f.samples) {
      L.push('FPS ' + f.currentFps + ' avg ' + f.avgFps + ' · frame ' + f.frameAvgMs + 'ms');
      L.push('P95 ' + f.frameP95Ms + ' max ' + f.frameMaxMs + ' · spikes ' + f.spikes25 + ' (' + SPIKES_MS + 'ms+)');
      L.push('upd ' + f.updateAvgMs + ' ren ' + f.renderAvgMs + 'ms · P95 ' + f.renderP95Ms);
    } else L.push('FPS — (waiting for frames)');
    if (r.facesSubmitted !== undefined && r.facesTotal !== null) L.push('faces ' + r.facesSubmitted + '/' + r.facesTotal + ' (' + r.cullPercent + '% culled)');
    if (e.doors !== undefined) L.push('doors ' + e.doors + ' (' + (e.doorsMoving || 0) + ' moving) · cues ' + (e.cuesVisible !== undefined ? e.cuesVisible + '/' + e.cuesRegistered : 'n/a'));
    if (c.bufferWidth) L.push('canvas ' + c.bufferWidth + 'x' + c.bufferHeight + ' ← ' + Math.round(c.cssWidth) + 'x' + Math.round(c.cssHeight) + ' · dpr ' + c.dpr);
    L.push('audio ' + (a.oneShotSourcesActive || 0) + ' active/' + (a.oneShotSourcesStarted || 0) + ' started · heap ' + (h.available ? h.usedMB + 'MB' : 'n/a'));
    L.push(Math.round(v.innerWidth) + 'x' + Math.round(v.innerHeight) + ' · ' + s.displayMode + (s.zone ? ' · ' + s.zone : ''));
    return L.join('\n');
  }
  function refreshOverlay() {
    if (!ui.on || !ui.text) return;
    try { ui.text.textContent = overlayLines(snapshot(240)); } catch (e) {}
  }
  function buildOverlay() {
    var d = win.document;
    if (ui.box) return;
    var css = 'position:fixed;top:max(4px,env(safe-area-inset-top,0px));right:max(4px,env(safe-area-inset-right,0px));z-index:2147483000;font:9px/1.3 ui-monospace,Menlo,Consolas,monospace;color:#d7f5d0;background:rgba(6,14,9,.74);border:1px solid rgba(150,200,150,.5);border-radius:4px;padding:3px 5px;max-width:196px;text-align:left;white-space:pre;text-shadow:0 1px 0 #000;pointer-events:none;';
    var chipCss = 'position:fixed;top:max(4px,env(safe-area-inset-top,0px));right:max(4px,env(safe-area-inset-right,0px));z-index:2147483000;font:bold 9px/1 ui-monospace,Menlo,Consolas,monospace;color:#0c160e;background:rgba(190,230,180,.88);border:1px solid #2c4a33;border-radius:3px;padding:4px 6px;pointer-events:auto;touch-action:manipulation;';
    var box = d.createElement('div'); box.id = 'fb013PerfOverlay'; box.setAttribute('aria-label', 'FB-013 performance diagnostics');
    box.style.cssText = css;
    var text = d.createElement('div'); text.id = 'fb013PerfText'; text.textContent = 'FB-013 DIAG';
    var btn = d.createElement('button'); btn.id = 'fb013PerfCopy'; btn.type = 'button'; btn.textContent = 'COPY REPORT';
    btn.style.cssText = 'display:block;margin-top:3px;padding:2px 4px;font:bold 8px ui-monospace,monospace;color:#0c160e;background:#b6d6a8;border:1px solid #41604a;border-radius:2px;pointer-events:auto;touch-action:manipulation;';
    btn.addEventListener('click', function (ev) { ev.stopPropagation(); copyReport(); });
    box.appendChild(text); box.appendChild(btn);
    var chip = d.createElement('div'); chip.id = 'fb013PerfChip'; chip.textContent = 'PERF'; chip.style.cssText = chipCss + 'display:none;';
    chip.addEventListener('click', function (ev) { ev.stopPropagation(); setOverlay(true); });
    (d.body || d.documentElement).appendChild(box);
    (d.body || d.documentElement).appendChild(chip);
    ui.box = box; ui.text = text; ui.chip = chip;
  }
  function setOverlay(on) {
    on = !!on;
    if (on) buildOverlay();
    ui.on = on;
    if (ui.box) ui.box.style.display = on ? 'block' : 'none';
    if (ui.chip) ui.chip.style.display = on ? 'none' : 'block';
    if (on) {
      refreshOverlay();
      if (!ui.timer) ui.timer = setInterval(refreshOverlay, 250);
    } else if (ui.timer) { clearInterval(ui.timer); ui.timer = 0; }
    return ui.on;
  }

  // ---- public API -----------------------------------------------------------
  var api = {
    version: 1, config: cfg,
    get ready() { return installed && !restored; },
    attach: function (a) { adapter = a; return api; },
    beforeRender: beforeRender, afterRender: afterRender,
    snapshot: snapshot, stats: stats, report: report, reportText: jsonText,
    copyReport: copyReport, downloadReport: downloadReport,
    measure: measure, reset: reset,
    addNote: function (t) { if (notes.length < 40) notes.push(String(t)); },
    addBenchmark: function (b) { benchmarks.push(b); if (benchmarks.length > 40) benchmarks.shift(); return b; },
    setOverlay: setOverlay, toggleOverlay: function () { return setOverlay(!ui.on); }, overlayVisible: function () { return ui.on; },
    lifecycle: function () { return lifecycle.slice(); },
    restore: function () {
      if (restored) return true;
      restored = true;
      setOverlay(false);
      if (origRAF) { win.requestAnimationFrame = origRAF; }
      if (typeof origRender === 'function') { win.render = origRender; }
      for (var i = 0; i < hooks.length; i++) {
        var h = hooks[i];
        if (h[0] && typeof h[0].removeEventListener === 'function') { try { h[0].removeEventListener(h[1], h[2], h[3]); } catch (e) {} }
      }
      hooks = [];
      return true;
    }
  };

  // ---- install --------------------------------------------------------------
  try {
    if (typeof win.render !== 'function') notes.push('render() was not a function when the performance core attached.');
    hookRender();
    hookRAF();
    hookAudio();
    hookKeys();
    bind(win.document, 'visibilitychange', onVis);
    bind(win, 'pagehide', onPageHide);
    bind(win, 'pageshow', onPageShow);
    bind(win, 'resize', onResize);
    bind(win, 'orientationchange', onOrientation);
    if (!heapInfo().available) notes.push('JS heap size is unavailable in this browser; resource counters and frame statistics are used instead.');
    installed = true;
    if (cfg.overlay) setOverlay(true);
  } catch (e) {
    notes.push('attach error: ' + String(e && e.message || e));
  }
  win.FreebuffPerf = api;
})();

;
/* FB-013 B2 performance adapter and optimizations v1.
 * Loaded into the B2 scene window after freebuff_perf_core_v1.js.
 * Reversible, data-level optimizations for the approved software renderer:
 *   1. frustumCull — the scene renderer asks its chunk map for faces in a
 *      13x13 chunk square around the player. This wrapper returns only the
 *      faces whose world-space bounds can intersect the camera frustum,
 *      using the exact approved projection constants (validated at attach).
 *      The renderer still clips, projects and rasterizes every returned face
 *      with the approved code, so the rendered pixels are unchanged.
 *   2. doorFaceCache — approved doorFaces() rebuilds and re-lights face
 *      objects every render. Repeated calls with unchanged door positions
 *      and unchanged dynamic light loss reuse the same baked faces.
 * Both can be switched off at any time with FreebuffPerfB2.setOptimization().
 * No gameplay values, inputs, AI, audio or approved assets are changed.
 */
(function () {
  'use strict';
  var win = window;
  if (win.FreebuffPerfB2 && win.FreebuffPerfB2.version >= 1) return;
  var perf = win.FreebuffPerf;
  if (!perf) { win.FreebuffPerfB2 = { version: 1, ready: false, error: 'freebuff_perf_core_v1.js is not loaded' }; return; }
  var cfg = perf.config || {};
  var hasScene = false, why = '';
  try {
    hasScene = (typeof chunks !== 'undefined') && (typeof faces !== 'undefined') && (typeof px !== 'undefined') &&
      (typeof pz !== 'undefined') && (typeof ang !== 'undefined') && (typeof pitch !== 'undefined') &&
      (typeof CELL !== 'undefined') && (typeof VW !== 'undefined') && (typeof VH !== 'undefined') &&
      chunks && typeof chunks.get === 'function' && typeof chunks.size === 'number';
  } catch (e) { hasScene = false; why = String(e && e.message || e); }
  if (!hasScene) { win.FreebuffPerfB2 = { version: 1, ready: false, error: 'B2 scene renderer globals not found' + (why ? ': ' + why : '') }; return; }

  // Approved renderer projection constants (playtest_b2_scientist_v81_scene.html):
  //   camera(): forward = x*ca + z*sa; right = -x*sa + z*ca; eye height 1.68
  //   screen(): x = VW/2 + cx*proj*iz, y = VH/2 - cy*VH*iz, proj = VW/(2*0.66)
  //   clip near plane z >= 0.055
  // Screen half-tangents: TX = 0.66 (horizontal), TY = 0.5 (vertical).
  var EYE = 1.68, NEAR = 0.055, FOV_TX = 0.66, FOV_TY = 0.5;
  var projOk = false;
  try { projOk = (typeof proj !== 'undefined') && Math.abs(proj - VW / (2 * FOV_TX)) < 1e-6 && VW === 320 && VH === 200; } catch (e) { projOk = false; }

  var cull = {
    mode: 'off', origGet: chunks.get, out: [], entries: new Map(),
    on: false, guardOk: false,
    lastPx: NaN, lastPz: NaN, lastAng: NaN, lastPitch: NaN,
    ca: 1, sa: 0, cp: 1, sp: 0, camX: 0, camZ: 0,
    curTotal: 0, curKept: 0, curCalls: 0, curChunks: 0,
    frameTotal: 0, frameKept: 0, frameCalls: 0, frameChunks: 0,
    totalExamined: 0, totalSubmitted: 0, totalCalls: 0
  };
  function makeItem(f) {
    var vs = f.verts, a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, g = -Infinity;
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i];
      if (v.x < a) a = v.x; if (v.y < b) b = v.y; if (v.z < c) c = v.z;
      if (v.x > d) d = v.x; if (v.y > e) e = v.y; if (v.z > g) g = v.z;
    }
    return { f: f, a: a, b: b, c: c, d: d, e: e, g: g };
  }
  function getEntry(key) {
    var e = cull.entries.get(key);
    if (e !== undefined) return e;
    var list = cull.origGet.call(chunks, key);
    if (!list || !list.length) { cull.entries.set(key, null); return null; }
    var items = [];
    for (var i = 0; i < list.length; i++) items.push(makeItem(list[i]));
    e = { items: items };
    cull.entries.set(key, e);
    return e;
  }
  function updateBasis() {
    var x = px, z = pz, a = ang, p = pitch;
    if (x === cull.lastPx && z === cull.lastPz && a === cull.lastAng && p === cull.lastPitch) return cull.guardOk;
    cull.lastPx = x; cull.lastPz = z; cull.lastAng = a; cull.lastPitch = p;
    if (!isFinite(x) || !isFinite(z) || !isFinite(a) || !isFinite(p)) { cull.guardOk = false; return false; }
    cull.ca = Math.cos(a); cull.sa = Math.sin(a); cull.cp = Math.cos(p); cull.sp = Math.sin(p);
    cull.camX = x * CELL; cull.camZ = z * CELL; cull.guardOk = true;
    return true;
  }
  function intersects(it) {
    // World-space AABB relative to the camera position, eye height 1.68.
    var x0 = it.a - cull.camX, x1 = it.d - cull.camX;
    var y0 = it.b - EYE, y1 = it.e - EYE;
    var z0 = it.c - cull.camZ, z1 = it.g - cull.camZ;
    var ca = cull.ca, sa = cull.sa, cp = cull.cp, sp = cull.sp;
    // forward = x*ca + z*sa
    var fx0 = ca >= 0 ? x0 * ca : x1 * ca, fx1 = ca >= 0 ? x1 * ca : x0 * ca;
    var fz0 = sa >= 0 ? z0 * sa : z1 * sa, fz1 = sa >= 0 ? z1 * sa : z0 * sa;
    var fMin = fx0 + fz0, fMax = fx1 + fz1;
    // right = -x*sa + z*ca
    var rx0 = sa >= 0 ? -x1 * sa : -x0 * sa, rx1 = sa >= 0 ? -x0 * sa : -x1 * sa;
    var zc0 = ca >= 0 ? z0 * ca : z1 * ca, zc1 = ca >= 0 ? z1 * ca : z0 * ca;
    var rMin = rx0 + zc0, rMax = rx1 + zc1;
    // camera y/z: cy = y*cp - f*sp, cz = f*cp + y*sp
    var ycp0 = cp >= 0 ? y0 * cp : y1 * cp, ycp1 = cp >= 0 ? y1 * cp : y0 * cp;
    var fsp0 = sp >= 0 ? fMin * sp : fMax * sp, fsp1 = sp >= 0 ? fMax * sp : fMin * sp;
    var fcp0 = cp >= 0 ? fMin * cp : fMax * cp, fcp1 = cp >= 0 ? fMax * cp : fMin * cp;
    var ysp0 = sp >= 0 ? y0 * sp : y1 * sp, ysp1 = sp >= 0 ? y1 * sp : y0 * sp;
    var cyMin = ycp0 - fsp1, cyMax = ycp1 - fsp0;
    var czMin = fcp0 + ysp0, czMax = fcp1 + ysp1;
    if (czMax < NEAR) return false;
    if (rMax + FOV_TX * czMax < 0) return false;
    if (-rMin + FOV_TX * czMax < 0) return false;
    if (-cyMin + FOV_TY * czMax < 0) return false;
    if (cyMax + FOV_TY * czMax < 0) return false;
    return true;
  }
  var cullGet = function (key) {
    var e = getEntry(key);
    if (!e) return undefined;
    cull.curCalls++; if (cull.curCalls === 1) cull.curChunks = 0;
    var items = e.items, n = items.length, out = cull.out;
    out.length = 0;
    cull.curTotal += n;
    if (n) cull.curChunks++;
    cull.totalCalls++; cull.totalExamined += n;
    if (!updateBasis()) { for (var j = 0; j < n; j++) out.push(items[j].f); cull.curKept += n; cull.totalSubmitted += n; return out; }
    for (var i = 0; i < n; i++) { if (intersects(items[i])) out.push(items[i].f); }
    cull.curKept += out.length; cull.totalSubmitted += out.length;
    return out;
  };
  var countGet = function (key) {
    var list = cull.origGet.call(chunks, key);
    if (!list) return list;
    cull.curCalls++; if (cull.curCalls === 1) cull.curChunks = 0;
    cull.curTotal += list.length; if (list.length) cull.curChunks++;
    cull.curKept += list.length;
    cull.totalCalls++; cull.totalExamined += list.length; cull.totalSubmitted += list.length;
    return list;
  };

  // ---- door face cache ------------------------------------------------------
  var doorCache = { on: false, sig: '', faces: null, origDoorFaces: null, origBake: null, bakeMap: null, hits: 0, misses: 0, bakeHits: 0 };
  function doorSignature() {
    try {
      if (typeof levelDoors === 'undefined' || !levelDoors) return null;
      var s = '';
      // Keep membership in sync with the renderer even if no door moves.
      for (const door of levelDoors) s += doorInRange(door) ? door.amount + ',' : '-,';
      return s;
    } catch (e) { return null; }
  }
  function lightSignature() {
    try {
      var s = (typeof breachFlickerState !== 'undefined' && breachFlickerState) ? '1' : '0';
      if (typeof unstableFixtures !== 'undefined' && unstableFixtures) {
        for (var i = 0; i < unstableFixtures.length; i++) s += ',' + Math.round((unstableFixtures[i].loss || 0) * 100);
      }
      return s;
    } catch (e) { return null; }
  }
  function installDoorCache() {
    if (doorCache.on) return true;
    try {
      if (typeof win.doorFaces !== 'function' || typeof win.bakeFaceLight !== 'function') return false;
      doorCache.origDoorFaces = win.doorFaces; doorCache.origBake = win.bakeFaceLight;
      doorCache.bakeMap = new WeakMap(); doorCache.sig = ''; doorCache.faces = null;
      win.doorFaces = function () {
        var sig = doorSignature();
        if (sig !== null && doorCache.faces && sig === doorCache.sig) { doorCache.hits++; return doorCache.faces; }
        var arr = doorCache.origDoorFaces.apply(this, arguments);
        if (sig !== null) { doorCache.sig = sig; doorCache.faces = arr; } else { doorCache.faces = null; }
        doorCache.misses++;
        return arr;
      };
      win.bakeFaceLight = function (f) {
        var ls = lightSignature();
        if (ls === null || !f || typeof f !== 'object') return doorCache.origBake.apply(this, arguments);
        var c = doorCache.bakeMap.get(f);
        if (c && c.ls === ls) { doorCache.bakeHits++; return c.out; }
        var out = doorCache.origBake.apply(this, arguments);
        doorCache.bakeMap.set(f, { ls: ls, out: out });
        return out;
      };
      doorCache.on = true;
      return true;
    } catch (e) { return false; }
  }
  function removeDoorCache() {
    if (!doorCache.on) return;
    try { win.doorFaces = doorCache.origDoorFaces; win.bakeFaceLight = doorCache.origBake; } catch (e) {}
    doorCache.on = false; doorCache.faces = null; doorCache.bakeMap = null;
  }

  // ---- optimization control -------------------------------------------------
  function setOptimization(name, on) {
    on = !!on;
    if (name === 'frustumCull') {
      if (on && !projOk) return false;
      cull.on = on;
      try { chunks.get = on ? cullGet : (cfg.mode === 'baseline' ? cull.origGet : countGet); } catch (e) { return false; }
      if (!on) { cull.out.length = 0; cull.lastPx = NaN; }
      return cull.on === on;
    }
    if (name === 'doorFaceCache') { if (on) return installDoorCache(); removeDoorCache(); return !doorCache.on; }
    return false;
  }
  function optimizations() { return { frustumCull: cull.on, doorFaceCache: doorCache.on, projectionValidated: projOk }; }

  // ---- metrics --------------------------------------------------------------
  perf.beforeRender[perf.beforeRender.length] = function () { cull.curTotal = 0; cull.curKept = 0; cull.curCalls = 0; cull.curChunks = 0; };
  perf.afterRender[perf.afterRender.length] = function () {
    cull.frameTotal = cull.curTotal; cull.frameKept = cull.curKept; cull.frameCalls = cull.curCalls; cull.frameChunks = cull.curChunks;
  };
  function work() {
    var total = cull.frameTotal, kept = cull.frameKept;
    return {
      facesTotal: total, facesSubmitted: kept,
      cullPercent: total > 0 ? Math.round(1000 * (1 - kept / total)) / 10 : 0,
      chunksVisited: cull.frameChunks, chunkRequests: cull.frameCalls,
      lastCandidateCount: (typeof lastCount !== 'undefined' ? lastCount : null),
      chunkFaceLists: cull.entries.size
    };
  }
  function entities() {
    var doors = 0, moving = 0;
    try { doors = levelDoors.length; for (var i = 0; i < doors; i++) { var D = levelDoors[i]; if (D.amount !== D.target) moving++; } } catch (e) {}
    var cuesReg = 0, cuesVis = 0;
    try {
      if (typeof rookieCue !== 'undefined' && rookieCue && rookieCue.objects) {
        cuesReg = Math.max(0, rookieCue.objects.length - 1);
        var seen = rookieCue.seen;
        if (seen) for (var j = 1; j < seen.length; j++) if (seen[j]) cuesVis++;
      }
    } catch (e) {}
    var narrative = 0; try { narrative = narrativeTargets.length; } catch (e) {}
    var ck = null;
    try {
      if (typeof win.checkpointStatus === 'function') {
        var st = win.checkpointStatus();
        ck = { patient: st.patient, patientHP: st.patientHP, picked: !!st.picked, armed: !!st.armed, cinematic: !!st.cinematic };
      }
    } catch (e) {}
    return { doors: doors, doorsMoving: moving, narrativeTargets: narrative, cuesRegistered: cuesReg, cuesVisible: cuesVis, checkpoint: ck };
  }
  function zone() {
    try { if (typeof get === 'function' && typeof zones !== 'undefined') { var z = zones[get(px, pz)]; return z ? z.name : null; } } catch (e) {}
    return null;
  }
  function canvasInfo() { return { bufferNote: 'Scene canvas is a fixed 320x200 Classic 64 buffer scaled by CSS.' }; }
  function hudCanvasInfo() {
    try {
      var c = win.document.querySelector('canvas[data-frank-hud-v8]');
      if (!c) return null;
      var r = c.getBoundingClientRect();
      return { id: 'frank-hud-v8', bufferWidth: c.width, bufferHeight: c.height, cssWidth: Math.round(r.width), cssHeight: Math.round(r.height) };
    } catch (e) { return null; }
  }

  var adapter = { zone: zone, work: work, entities: entities, optimizations: optimizations, canvasInfo: canvasInfo, hudCanvasInfo: hudCanvasInfo };
  perf.attach(adapter);

  // Baseline counting pass keeps candidate counts comparable in every mode.
  try {
    if (!projOk) perf.addNote('B2 frustum culling not installed: projection constants did not match the approved scene.');
    chunks.get = cfg.optimize ? cullGet : countGet;
    cull.mode = cfg.optimize ? 'cull' : 'count';
    if (cfg.optimize && projOk) cull.on = true;
  } catch (e) { perf.addNote('B2 culling install error: ' + String(e && e.message || e)); }
  if (cfg.optimize) { if (!installDoorCache()) perf.addNote('B2 door face cache not installed: helper functions not found.'); }

  win.FreebuffPerfB2 = {
    version: 1, ready: true,
    optimizerActive: cull.on || doorCache.on,
    setOptimization: setOptimization,
    optimizations: optimizations,
    cullStats: function () {
      return {
        enabled: cull.on, mode: cull.mode, projectionValidated: projOk,
        frame: { examined: cull.frameTotal, submitted: cull.frameKept, chunkRequests: cull.frameCalls, chunksWithFaces: cull.frameChunks },
        total: { examined: cull.totalExamined, submitted: cull.totalSubmitted, chunkRequests: cull.totalCalls },
        doorCache: { enabled: doorCache.on, hits: doorCache.hits, misses: doorCache.misses, bakeHits: doorCache.bakeHits }
      };
    },
    restore: function () {
      try { chunks.get = cull.origGet; } catch (e) {}
      cull.on = false; cull.out.length = 0;
      removeDoorCache();
      return true;
    },
    work: work, entities: entities
  };
})();

;}
