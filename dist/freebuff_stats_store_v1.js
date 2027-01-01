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
