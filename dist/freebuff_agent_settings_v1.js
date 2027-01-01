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
