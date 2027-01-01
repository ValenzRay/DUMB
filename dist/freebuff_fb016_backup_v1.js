/* FB-016 D.U.M.B. portable backup export / validation / transactional import v1.
 *
 * Reuses the approved authoritative documents and schemas; it never creates a
 * competing campaign save:
 *   dumb_campaign_save_v1    DUMB-SAVE v1        (FB-008/FB-011 checkpoints)
 *   dumb_agent_settings_v1   DUMB-AGENT-SETTINGS v1 (FB-009 settings)
 *   dumb_campaign_fb014_v1   DUMB-PROGRESS v1    (FB-014 statistics + achievements)
 * Only these three allowlisted keys are exported. Dialogue studio recordings,
 * other browser storage and diagnostic data are never read or included.
 *
 * Envelope: { signature:'DUMB-PWA-BACKUP', format:'DUMB-BACKUP', formatVersion:1,
 *   app:{id:'dumb-pwa',name,release}, createdAt:ISO8601,
 *   schemaVersions:{save,settings,progress}, payload:{campaignSave,settings,progress},
 *   integrity:{algorithm:'SHA-256',value:hex(sha256(JSON.stringify(payload)))} }
 *
 * Import treats the file as untrusted: size/depth/node limits, strict
 * envelope and schema checks, checkpoint destination and numeric bounds,
 * checksum check, then a confirmation summary. apply() snapshots current raw
 * data into a recovery key and rolls back completely if any write or
 * read-back verification fails.
 *
 * API: window.FreebuffFB016Backup { version, KEYS, MAX_BYTES,
 *   buildBackup(opts), validateBackupText(text,opts), applyBackup(validation,opts),
 *   filenameFor(date), summarize(backup), getRecoveryCopy(), defaultSettingsDoc(),
 *   defaultProgressDoc() }
 *
 * FB-017 import merge: applyBackup() merges permanent achievement unlock
 * records instead of replacing them. Unlocks already present on the device are
 * kept (device record wins on a duplicate id), unlocks that exist only in the
 * imported backup are added, and no duplicate record is created. Achievements
 * are merged by stable achievement id in the existing DUMB-PROGRESS v1
 * document; the save and settings documents keep their approved replace
 * behaviour. Legacy progress documents without an achievement block are
 * accepted with an empty unlock set.
 */
(function(root){
'use strict';
if(root.FreebuffFB016Backup&&root.FreebuffFB016Backup.version>=1)return;
var VERSION=1;
var SIGNATURE='DUMB-PWA-BACKUP',FORMAT='DUMB-BACKUP',FORMAT_VERSION=1;
var KEYS={save:'dumb_campaign_save_v1',settings:'dumb_agent_settings_v1',progress:'dumb_campaign_fb014_v1'};
var SCHEMA_VERSIONS={save:'DUMB-SAVE/1',settings:'DUMB-AGENT-SETTINGS/1',progress:'DUMB-PROGRESS/1'};
var RECOVERY_KEY=(root.FreebuffFB016Release&&root.FreebuffFB016Release.KEYS.recovery)||'dumb_pwa_recovery_v1';
var MAX_BYTES=2*1024*1024;
var LIMITS={depth:40,nodes:200000,array:4096,string:262144,checkpoints:8,achievements:600,completions:16,enemies:1024,doors:4096,items:2048,objectives:2048,weapons:32};
function isBadKey(k){return k==='__proto__'||k==='constructor'||k==='prototype';}

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function has(o,k){return Object.prototype.hasOwnProperty.call(o,k);}
function fin(v){return typeof v==='number'&&isFinite(v);}
function int(v,a,b){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v&&v>=a&&v<=b;}
function arr(v,max){return Array.isArray(v)&&v.length<=max;}
function str(v,max){return typeof v==='string'&&v.length<=max;}
function clone(v){return JSON.parse(JSON.stringify(v));}
function fail(code,message){return {ok:false,code:code,reason:code,message:message||code};}

function scanStructure(v){
  var nodes=0,stack=[{v:v,d:0}];
  while(stack.length){
    var it=stack.pop(),x=it.v,d=it.d;
    if(d>LIMITS.depth)return 'structure-too-deep';
    if(x===null)continue;
    var t=typeof x;
    if(t==='string'){if(x.length>LIMITS.string)return 'field-too-long';continue;}
    if(t==='number'){if(!isFinite(x))return 'invalid-number';continue;}
    if(t==='boolean')continue;
    if(t!=='object')return 'invalid-type';
    if(++nodes>LIMITS.nodes)return 'structure-too-large';
    if(Array.isArray(x)){
      if(x.length>LIMITS.array)return 'array-too-large';
      for(var i=0;i<x.length;i++)stack.push({v:x[i],d:d+1});
    }else{
      var ks=Object.keys(x);
      if(ks.length>LIMITS.array)return 'object-too-large';
      for(var j=0;j<ks.length;j++){
        var k=ks[j];
        if(isBadKey(k))return 'unsafe-key';
        if(k.length>256)return 'key-too-long';
        stack.push({v:x[k],d:d+1});
      }
    }
  }
  return null;
}
function tryParse(text){try{return {ok:true,value:JSON.parse(text)};}catch(e){return {ok:false};}}
function readRaw(storage,key){try{return storage.getItem(key);}catch(e){return null;}}

// ---- approved document defaults --------------------------------------------
function defaultSettingsDoc(){
  var S=root.FreebuffAgentSettings;
  var d=S?S.cloneDefaults():{audio:{master:1,music:1,sfx:1,dialogue:1},controls:{lookSensitivity:1,joystickOpacity:1},display:{classic64:true}};
  d.schema=S?S.SCHEMA:'DUMB-AGENT-SETTINGS';d.schemaVersion=S?S.SCHEMA_VERSION:1;
  return d;
}
function defaultProgressDoc(){
  var S=root.FreebuffStatsStore;
  var d=S?S.defaults():{campaign:{startedAt:null,difficulty:null,checkpointRestarts:0,completions:{}},achievements:{unlocked:{}},notifications:{pending:[]},pending:null};
  d.schema=S?S.SCHEMA:'DUMB-PROGRESS';d.schemaVersion=S?S.SCHEMA_VERSION:1;
  d.pending=null;d.notifications={pending:[]};
  return d;
}

// ---- campaign save validation (FB-008 authority + bounds) ------------------
function validateStateBounds(st,cp){
  if(!isObj(st))return 'invalid-checkpoint-state';
  if(st.sublevel!==cp.sublevel)return 'invalid-checkpoint-state';
  if(!str(st.checkpointId,80))return 'invalid-checkpoint-state';
  if(!str(cp.id,80))return 'invalid-checkpoint';
  if(cp.label!==undefined&&!str(cp.label,160))return 'invalid-checkpoint-label';
  var p=st.player;
  if(!isObj(p))return 'invalid-checkpoint-state';
  if(!fin(p.x)||!fin(p.z)||Math.abs(p.x)>100000||Math.abs(p.z)>100000)return 'invalid-player-position';
  if(!fin(p.angle)||!fin(p.pitch)||Math.abs(p.angle)>100000||Math.abs(p.pitch)>1000)return 'invalid-player-pose';
  if(!fin(p.health)||p.health<=0||p.health>100)return 'invalid-player-health';
  if(!fin(p.armor)||p.armor<0||p.armor>100)return 'invalid-player-armor';
  if(!isObj(st.weapons)||!arr(st.weapons.owned,LIMITS.weapons)||!st.weapons.owned.every(function(w){return str(w,64);})||!str(st.weapons.equipped,64))return 'invalid-weapons';
  if(!isObj(st.ammo)||!int(st.ammo.loaded,0,9999)||!int(st.ammo.reserve,0,9999))return 'invalid-ammo';
  if(st.ammo.capacity!==undefined){
    if(!isObj(st.ammo.capacity)||!int(st.ammo.capacity.loaded,0,9999)||!int(st.ammo.capacity.reserve,0,9999))return 'invalid-ammo-capacity';
  }
  if(!arr(st.enemies,LIMITS.enemies))return 'invalid-enemies';
  if(!isObj(st.items)||!arr(st.items.collected,LIMITS.items)||!st.items.collected.every(function(x){return str(x,128);}))return 'invalid-items';
  if(!arr(st.doors,LIMITS.doors))return 'invalid-doors';
  if(!isObj(st.objectives)||!arr(st.objectives.completed,LIMITS.objectives)||!st.objectives.completed.every(function(x){return str(x,128);}))return 'invalid-objectives';
  if(!isObj(st.interlocks)||Object.keys(st.interlocks).length>512)return 'invalid-interlocks';
  if(!isObj(st.npcs)||Object.keys(st.npcs).length>256)return 'invalid-npcs';
  if(!(st.map===null||isObj(st.map)))return 'invalid-map';
  if(st.b1!==undefined&&!isObj(st.b1))return 'invalid-b1-block';
  if(st.fb014Stats!==undefined&&st.fb014Stats!==null&&!isObj(st.fb014Stats))return 'invalid-progress-block';
  if(st.persistent!==undefined&&st.persistent!==null&&!isObj(st.persistent))return 'invalid-persistent-block';
  return null;
}
function validateCampaignSave(doc){
  if(doc===null||doc===undefined)return {ok:true,doc:null};
  if(!isObj(doc))return fail('invalid-campaign-save','Campaign save is not an object.');
  var FS=root.FreebuffSave;
  if(!FS||typeof FS.validateSave!=='function'||typeof FS.validateState!=='function')return fail('save-validator-missing','The approved save validator is not loaded.');
  if(doc.schemaVersion!==FS.SCHEMA_VERSION)return fail('unsupported-schema','Unsupported campaign save schema version.');
  var v=FS.validateSave(doc);
  if(!v.ok)return fail('invalid-campaign-save','Campaign save failed validation ('+v.reason+').');
  if(v.warnings&&v.warnings.length)return fail('invalid-checkpoint','Campaign save contains invalid checkpoint records.');
  var save=clone(doc);
  if(!arr(save.checkpoints,LIMITS.checkpoints)||!save.checkpoints.length)return fail('invalid-checkpoint','Campaign save has no valid checkpoints.');
  var ids={},newest=null;
  for(var i=0;i<save.checkpoints.length;i++){
    var cp=save.checkpoints[i];
    if(!isObj(cp))return fail('invalid-checkpoint','Checkpoint record is not an object.');
    if(cp.sublevel!=='B1'&&cp.sublevel!=='B2')return fail('invalid-campaign-destination','Checkpoint targets an unsupported campaign destination ('+String(cp.sublevel)+').');
    if(ids[cp.id])return fail('invalid-checkpoint','Duplicate checkpoint id.');
    ids[cp.id]=true;
    if(!fin(cp.savedAt)||cp.savedAt<=0)return fail('invalid-checkpoint','Invalid checkpoint timestamp.');
    var bad=validateStateBounds(cp.state,cp);
    if(bad)return fail(bad,'Checkpoint state is invalid or out of range ('+bad+').');
    if(!newest||cp.savedAt>newest.savedAt||(cp.savedAt===newest.savedAt&&(cp.seq||0)>=(newest.seq||0)))newest=cp;
  }
  if(save.activeCheckpointId!==null&&save.activeCheckpointId!==undefined&&!ids[save.activeCheckpointId])return fail('invalid-checkpoint','Active checkpoint reference is invalid.');
  return {ok:true,doc:save,newest:newest};
}

// ---- settings validation (FB-009 schema, strict) ---------------------------
function validateSettingsDoc(doc){
  if(!isObj(doc))return fail('invalid-settings','Settings record is not an object.');
  var S=root.FreebuffAgentSettings;
  if(!S||!S.DEFAULTS||!S.RANGES)return fail('settings-validator-missing','The approved settings model is not loaded.');
  if(doc.schema!==S.SCHEMA||doc.schemaVersion!==S.SCHEMA_VERSION)return fail('unsupported-schema','Unsupported settings schema version.');
  var out={schema:S.SCHEMA,schemaVersion:S.SCHEMA_VERSION};
  var sections=['audio','controls','display'];
  for(var s=0;s<sections.length;s++){
    var sec=sections[s],src=doc[sec];
    if(!isObj(src))return fail('invalid-settings','Settings section "'+sec+'" is missing.');
    out[sec]={};
    var names=Object.keys(S.DEFAULTS[sec]);
    for(var i=0;i<names.length;i++){
      var name=names[i],path=sec+'.'+name;
      if(!has(src,name))return fail('invalid-settings','Required setting "'+path+'" is missing.');
      var val=src[name];
      if(has(S.RANGES,path)){
        var r=S.RANGES[path];
        if(!fin(val)||val<r[0]||val>r[1])return fail('invalid-settings','Setting "'+path+'" is out of range.');
        out[sec][name]=val;
      }else{
        if(typeof val!=='boolean')return fail('invalid-settings','Setting "'+path+'" must be true or false.');
        out[sec][name]=val;
      }
    }
  }
  return {ok:true,doc:out};
}

// ---- statistics + achievements (FB-014 DUMB-PROGRESS v1, strict) -----------
function validateProgressDoc(doc){
  if(!isObj(doc))return fail('invalid-progress','Progress record is not an object.');
  var S=root.FreebuffStatsStore;
  if(!S)return fail('progress-validator-missing','The approved progress store is not loaded.');
  if(doc.schema!==S.SCHEMA||doc.schemaVersion!==S.SCHEMA_VERSION)return fail('unsupported-schema','Unsupported progress schema version.');
  if(doc.pending!==null&&doc.pending!==undefined)return fail('invalid-progress','Progress record contains an unresolved transition.');
  if(!isObj(doc.campaign))return fail('invalid-progress','Campaign statistics are missing.');
  var c=doc.campaign,out={schema:S.SCHEMA,schemaVersion:S.SCHEMA_VERSION,campaign:{startedAt:null,difficulty:null,checkpointRestarts:0,completions:{}},achievements:{unlocked:{}},notifications:{pending:[]},pending:null};
  if(c.startedAt!==null&&c.startedAt!==undefined){if(!fin(c.startedAt)||c.startedAt<=0)return fail('invalid-progress','Invalid campaign start time.');out.campaign.startedAt=c.startedAt;}
  if(c.difficulty!==null&&c.difficulty!==undefined){if(c.difficulty!=='rookie'&&c.difficulty!=='veteran')return fail('invalid-progress','Invalid campaign difficulty.');out.campaign.difficulty=c.difficulty;}
  if(!int(c.checkpointRestarts===undefined?0:c.checkpointRestarts,0,1000000))return fail('invalid-progress','Invalid checkpoint restart count.');
  out.campaign.checkpointRestarts=c.checkpointRestarts===undefined?0:c.checkpointRestarts;
  if(!isObj(c.completions))return fail('invalid-progress','Campaign completion records are missing.');
  var subs=Object.keys(c.completions);
  if(subs.length>LIMITS.completions)return fail('invalid-progress','Too many completion records.');
  for(var i=0;i<subs.length;i++){
    var sub=subs[i],rec=c.completions[sub];
    if(!/^[A-Z][A-Z0-9]{1,4}$/.test(sub))return fail('invalid-progress','Invalid completion sublevel.');
    if(!isObj(rec)||!isObj(rec.stats)||!isObj(rec.report))return fail('invalid-progress','Completion record is invalid.');
    if(!fin(rec.recordedAt)||rec.recordedAt<0)return fail('invalid-progress','Invalid completion timestamp.');
    if(rec.commendationIds!==undefined&&(!arr(rec.commendationIds,64)||!rec.commendationIds.every(function(x){return str(x,128);})))return fail('invalid-progress','Invalid commendation list.');
    out.campaign.completions[sub]={completionId:str(rec.completionId,128)?rec.completionId:('c-'+sub),sublevel:sub,recordedAt:rec.recordedAt,stats:clone(rec.stats),report:clone(rec.report),commendationIds:rec.commendationIds?rec.commendationIds.slice():[]};
  }
  // FB-017: older progress documents without an achievement block stay
  // loadable. Missing achievement data becomes an empty unlock set; it never
  // rejects the save and never fabricates an unlock.
  var unlockedSrc=null;
  if(doc.achievements===undefined||doc.achievements===null)unlockedSrc={};
  else if(isObj(doc.achievements)&&isObj(doc.achievements.unlocked))unlockedSrc=doc.achievements.unlocked;
  if(unlockedSrc===null)return fail('invalid-progress','Achievement records are missing.');
  var ids=Object.keys(unlockedSrc);
  if(ids.length>LIMITS.achievements)return fail('invalid-progress','Too many achievement records.');
  for(i=0;i<ids.length;i++){
    var id=ids[i],r=unlockedSrc[id];
    if(!/^[a-z0-9][a-z0-9-]{1,47}$/.test(id))return fail('invalid-progress','Invalid achievement id.');
    if(!isObj(r)||!fin(r.unlockedAt)||r.unlockedAt<=0)return fail('invalid-progress','Invalid achievement record.');
    var e={id:id,unlockedAt:r.unlockedAt,sublevel:null,runId:null,event:null,difficulty:null};
    ['sublevel','runId','event','difficulty'].forEach(function(k){if(r[k]!==null&&r[k]!==undefined){if(typeof r[k]!=='string')throw Error('bad');e[k]=r[k].slice(0,128);}});
    out.achievements.unlocked[id]=e;
  }
  if(doc.notifications!==undefined&&doc.notifications!==null){
    if(!isObj(doc.notifications)||!arr(doc.notifications.pending,100))return fail('invalid-progress','Notification queue is invalid.');
    doc.notifications.pending.forEach(function(n){
      if(!isObj(n)||!str(n.achievementId,64)||!str(n.title,160))throw Error('bad');
      out.notifications.pending.push({id:str(n.id,128)?n.id:('ntf-'+n.achievementId),achievementId:n.achievementId,title:n.title,at:fin(n.at)?n.at:0});
    });
  }
  return {ok:true,doc:out};
}
function safeProgressValidate(doc){
  try{return validateProgressDoc(doc);}catch(e){return fail('invalid-progress','Progress record contains an invalid achievement field.');}
}

// ---- summary, filename -----------------------------------------------------
function summarize(backup){
  var out={createdAt:backup&&backup.createdAt||null,appRelease:backup&&backup.app&&backup.app.release||null,hasSave:false,newest:null,checkpoints:[],achievements:{unlocked:0,ids:[]},completions:[],settings:null};
  try{
    var p=backup.payload||{};
    if(p.campaignSave&&Array.isArray(p.campaignSave.checkpoints)){
      var list=p.campaignSave.checkpoints.slice().sort(function(a,b){return (b.savedAt||0)-(a.savedAt||0)||((b.seq||0)-(a.seq||0));});
      out.hasSave=list.length>0;
      out.checkpoints=list.map(function(cp){return {id:cp.id,sublevel:cp.sublevel,label:cp.label||cp.id,difficulty:cp.state&&cp.state.difficulty,health:cp.state&&cp.state.player&&Math.round(cp.state.player.health),savedAt:cp.savedAt};});
      out.newest=out.checkpoints[0]||null;
    }
    if(p.progress){
      var un=p.progress.achievements&&p.progress.achievements.unlocked||{};
      out.achievements={unlocked:Object.keys(un).length,ids:Object.keys(un).slice(0,64)};
      out.completions=Object.keys(p.progress.campaign&&p.progress.campaign.completions||{});
    }
    if(p.settings)out.settings={audio:clone(p.settings.audio),controls:clone(p.settings.controls),display:clone(p.settings.display)};
  }catch(e){}
  return out;
}
function pad(n){return (n<10?'0':'')+n;}
function filenameFor(d){
  d=d||new Date();
  return 'DUMB-backup-'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'-'+pad(d.getHours())+pad(d.getMinutes())+pad(d.getSeconds())+'.json';
}

// ---- export ----------------------------------------------------------------
async function buildBackup(opts){
  opts=opts||{};
  var storage=opts.storage||root.localStorage;
  var warnings=[];
  function warn(key,problem){warnings.push({key:key,problem:problem});}
  var saveDoc=null,settingsDoc=defaultSettingsDoc(),progressDoc=defaultProgressDoc();
  var rawSave=readRaw(storage,KEYS.save);
  if(rawSave!==null&&rawSave!==undefined&&rawSave!==''){
    var ps=tryParse(rawSave);
    if(!ps.ok)warn(KEYS.save,'corrupt-json');
    else{var vs=validateCampaignSave(ps.value);if(vs.ok)saveDoc=vs.doc;else warn(KEYS.save,vs.reason);}
  }
  var rawSet=readRaw(storage,KEYS.settings);
  if(rawSet!==null&&rawSet!==undefined&&rawSet!==''){
    var pt=tryParse(rawSet);
    if(!pt.ok)warn(KEYS.settings,'corrupt-json');
    else{var vt=validateSettingsDoc(pt.value);if(vt.ok)settingsDoc=vt.doc;else warn(KEYS.settings,vt.reason);}
  }
  var rawProg=readRaw(storage,KEYS.progress);
  if(rawProg!==null&&rawProg!==undefined&&rawProg!==''){
    var pp=tryParse(rawProg);
    if(!pp.ok)warn(KEYS.progress,'corrupt-json');
    else{var vp=safeProgressValidate(pp.value);if(vp.ok)progressDoc=vp.doc;else warn(KEYS.progress,vp.reason);}
  }
  progressDoc.pending=null;progressDoc.notifications={pending:[]};
  var payload={campaignSave:saveDoc,settings:settingsDoc,progress:progressDoc};
  var R=root.FreebuffFB016Release;
  var value=R?await R.sha256Hex(JSON.stringify(payload)):null;
  var backup={
    signature:SIGNATURE,format:FORMAT,formatVersion:FORMAT_VERSION,
    app:{id:'dumb-pwa',name:'D.U.M.B. — Deep Underground Military Base',release:opts.release||(R&&root.FreebuffFB016&&root.FreebuffFB016.activeRelease)||null},
    createdAt:new Date().toISOString(),
    schemaVersions:{save:saveDoc?SCHEMA_VERSIONS.save:null,settings:SCHEMA_VERSIONS.settings,progress:SCHEMA_VERSIONS.progress},
    payload:payload,
    integrity:{algorithm:'SHA-256',value:value}
  };
  return {ok:true,backup:backup,text:JSON.stringify(backup),filename:filenameFor(new Date()),summary:summarize(backup),warnings:warnings};
}

// ---- import validation -----------------------------------------------------
function withIntegrityError(code,message){return fail(code,message);}
async function validateBackupText(text,opts){
  opts=opts||{};
  if(typeof text!=='string')return fail('invalid-input','Backup file content is not text.');
  if(!text.length)return fail('empty-file','The selected file is empty.');
  if(text.length>MAX_BYTES)return fail('file-too-large','The selected file is larger than '+Math.round(MAX_BYTES/1048576)+' MB and was rejected.');
  var parsed;
  try{parsed=JSON.parse(text);}catch(e){return fail('invalid-json','The selected file is not valid JSON.');}
  var st=scanStructure(parsed);
  if(st)return fail(st,'The backup structure is unreasonable or unsafe ('+st+').');
  if(!isObj(parsed))return fail('invalid-envelope','The backup envelope is not an object.');
  if(parsed.signature!==SIGNATURE)return fail('wrong-signature','This file is not a D.U.M.B. PWA backup (application signature is missing or wrong).');
  if(parsed.format!==FORMAT)return fail('wrong-format','Unsupported backup format.');
  if(parsed.formatVersion!==FORMAT_VERSION)return fail('unsupported-schema','Backup format version '+String(parsed.formatVersion)+' is not supported by this release.');
  if(!isObj(parsed.app)||parsed.app.id!=='dumb-pwa')return fail('invalid-app','Backup application identity is missing or wrong.');
  if(typeof parsed.createdAt!=='string'||isNaN(Date.parse(parsed.createdAt)))return fail('invalid-timestamp','Backup creation timestamp is missing or invalid.');
  if(!isObj(parsed.schemaVersions))return fail('missing-required-field','Backup schema version record is missing.');
  if(!isObj(parsed.payload))return fail('missing-required-field','Backup payload is missing.');
  if(!has(parsed.payload,'campaignSave')||!has(parsed.payload,'settings')||!has(parsed.payload,'progress'))return fail('missing-required-field','Backup payload is missing a required section.');
  if(!isObj(parsed.integrity)||parsed.integrity.algorithm!=='SHA-256'||typeof parsed.integrity.value!=='string'||!/^[0-9a-f]{64}$/.test(parsed.integrity.value))return fail('missing-integrity','Backup integrity record is missing or invalid.');
  var R=root.FreebuffFB016Release;
  if(!R||typeof R.sha256Hex!=='function')return fail('crypto-unavailable','Checksum verification is unavailable.');
  var expected=await R.sha256Hex(JSON.stringify(parsed.payload));
  if(expected!==parsed.integrity.value)return fail('integrity-mismatch','Backup contents do not match the recorded checksum (corrupted or modified file).');
  var sv=parsed.schemaVersions;
  if(parsed.payload.campaignSave===null){if(sv.save!==null&&sv.save!==undefined)return fail('invalid-schema-versions','Campaign save schema marker does not match the payload.');}
  else if(sv.save!==SCHEMA_VERSIONS.save)return fail('unsupported-schema','Unsupported campaign save schema version.');
  if(sv.settings!==SCHEMA_VERSIONS.settings)return fail('unsupported-schema','Unsupported settings schema version.');
  if(sv.progress!==SCHEMA_VERSIONS.progress)return fail('unsupported-schema','Unsupported progress schema version.');
  var saveV=validateCampaignSave(parsed.payload.campaignSave);
  if(!saveV.ok)return saveV;
  var setV=validateSettingsDoc(parsed.payload.settings);
  if(!setV.ok)return setV;
  var progV=safeProgressValidate(parsed.payload.progress);
  if(!progV.ok)return progV;
  var docs={campaignSave:saveV.doc,settings:setV.doc,progress:progV.doc};
  return {ok:true,backup:parsed,summary:summarize(parsed),docs:docs};
}

// ---- transactional apply ---------------------------------------------------
async function applyBackup(validation,opts){
  opts=opts||{};
  if(!validation||validation.ok!==true||!validation.docs)return fail('not-validated','The backup must pass validation and confirmation before restoration.');
  var storage=opts.storage||root.localStorage;
  // Work on private copies; validation.docs stays the validated backup.
  var docs={campaignSave:validation.docs.campaignSave?clone(validation.docs.campaignSave):null,
    settings:clone(validation.docs.settings),progress:clone(validation.docs.progress)};
  var prev={};
  [KEYS.save,KEYS.save+'_corrupt',KEYS.settings,KEYS.progress].forEach(function(k){prev[k]=readRaw(storage,k);});
  // Recovery copy of the current valid data (our own key; never touches other apps).
  var recoverySaved=false;
  try{
    var recovery={schema:'DUMB-PWA-RECOVERY',schemaVersion:1,createdAt:new Date().toISOString(),reason:'pre-import',imported:{createdAt:validation.summary&&validation.summary.createdAt||null},previous:prev};
    storage.setItem(RECOVERY_KEY,JSON.stringify(recovery));
    var back=readRaw(storage,RECOVERY_KEY);
    recoverySaved=!!back&&JSON.parse(back).previous&&JSON.parse(back).previous[KEYS.save]===prev[KEYS.save];
  }catch(e){recoverySaved=false;}
  function restorePrev(){
    var ok=true;
    [KEYS.save,KEYS.save+'_corrupt',KEYS.settings,KEYS.progress].forEach(function(k){
      try{if(prev[k]===null||prev[k]===undefined)storage.removeItem(k);else storage.setItem(k,prev[k]);}catch(e){ok=false;}
    });
    return ok;
  }
  // FB-017: merge permanent achievement unlocks (device unlocks always win).
  var merge={addedFromBackup:0,keptDeviceOnly:0,alsoInBackup:0,mergedTotal:Object.keys(docs.progress.achievements.unlocked).length};
  try{
    var devParsed=tryParse(prev[KEYS.progress]);
    if(devParsed.ok){
      var devDoc=safeProgressValidate(devParsed.value);
      if(devDoc.ok&&isObj(devDoc.doc.achievements)&&isObj(devDoc.doc.achievements.unlocked)){
        var devUn=devDoc.doc.achievements.unlocked,bakUn=docs.progress.achievements.unlocked,merged={};
        merge={addedFromBackup:0,keptDeviceOnly:0,alsoInBackup:0,mergedTotal:0};
        Object.keys(devUn).forEach(function(id){merged[id]=devUn[id];if(bakUn[id])merge.alsoInBackup++;else merge.keptDeviceOnly++;});
        Object.keys(bakUn).forEach(function(id){if(!merged[id]){merged[id]=bakUn[id];merge.addedFromBackup++;}});
        docs.progress.achievements.unlocked=merged;
        merge.mergedTotal=Object.keys(merged).length;
      }
    }
  }catch(e){}
  try{
    // 1. Replace the three allowlisted documents only.
    if(docs.campaignSave===null){storage.removeItem(KEYS.save);storage.removeItem(KEYS.save+'_corrupt');}
    else storage.setItem(KEYS.save,JSON.stringify(docs.campaignSave));
    storage.setItem(KEYS.settings,JSON.stringify(docs.settings));
    storage.setItem(KEYS.progress,JSON.stringify(docs.progress));
    // 2. Verify every written document by reading it back and revalidating.
    var vSave=validateCampaignSave(tryParse(readRaw(storage,KEYS.save)).value);
    var vSet=validateSettingsDoc(tryParse(readRaw(storage,KEYS.settings)).value);
    var vProg=safeProgressValidate(tryParse(readRaw(storage,KEYS.progress)).value);
    if(!vSet.ok||!vProg.ok||!vSave.ok||(docs.campaignSave===null&&vSave.doc!==null))throw Error('verification-failed');
    if(JSON.stringify(vSave.doc)!==JSON.stringify(docs.campaignSave))throw Error('verification-failed');
    if(JSON.stringify(vProg.doc)!==JSON.stringify(docs.progress))throw Error('verification-failed');
    return {ok:true,restored:true,recoverySaved:recoverySaved,recoveryKey:RECOVERY_KEY,summary:validation.summary,achievementsMerge:merge};
  }catch(e){
    var rolled=restorePrev();
    return {ok:false,code:'restore-failed',reason:'restore-failed',message:'Restoration failed; the previous data was restored.',detail:String(e&&e.name==='QuotaExceededError'?'quota':(e&&e.message||e)),rolledBack:rolled};
  }
}
function getRecoveryCopy(){
  try{var raw=readRaw(root.localStorage,RECOVERY_KEY);if(!raw)return null;var d=JSON.parse(raw);return isObj(d)&&d.schema==='DUMB-PWA-RECOVERY'?d:null;}catch(e){return null;}
}

root.FreebuffFB016Backup={
  version:VERSION,SIGNATURE:SIGNATURE,FORMAT:FORMAT,FORMAT_VERSION:FORMAT_VERSION,KEYS:KEYS,RECOVERY_KEY:RECOVERY_KEY,MAX_BYTES:MAX_BYTES,SCHEMA_VERSIONS:SCHEMA_VERSIONS,
  buildBackup:buildBackup,validateBackupText:validateBackupText,applyBackup:applyBackup,
  filenameFor:filenameFor,summarize:summarize,getRecoveryCopy:getRecoveryCopy,
  defaultSettingsDoc:defaultSettingsDoc,defaultProgressDoc:defaultProgressDoc,
  validateCampaignSave:validateCampaignSave,validateSettingsDoc:validateSettingsDoc,validateProgressDoc:safeProgressValidate
};
})(typeof window!=='undefined'?window:globalThis);
