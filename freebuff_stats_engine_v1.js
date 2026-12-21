/* FB-014 statistics engine v1 (D.U.M.B. campaign statistics).
 *
 * Reusable, versioned statistics module:
 *   - one checkpoint-scoped run object per active sublevel (schema DUMB-STATS v1)
 *   - campaign-wide aggregates = sum(completions ledger) + active uncommitted run
 *   - stable sublevel ids and stable event ids
 *   - unique-entity counters deduplicated by stable ids
 *
 * The active run is embedded in approved save states as the optional additive
 * field `fb014Stats` (the approved save engine ignores unknown fields). The
 * completions ledger, restarts counter and pending report live in the FB-014
 * progress store (freebuff_stats_store_v1.js).
 *
 * Event types (applyEvent):
 *   hostile.defeated            {entityId, source:'player-combat'}  unique per run
 *   survivor.assisted           {npcId}                             unique per run
 *   terminal.accessed           {terminalId, title, category}       unique per run
 *   document.accessed           {documentId}                        unique per run
 *   objective.optional.completed{objectiveId}                       unique per run
 *   boss.completed              {bossId}                            unique per run
 *   damage.received             {amount}
 *   health.restored             {amount}
 *   shots.fired                 {count?}
 *   shots.hit                   {count?}
 *   b1.clue.code-found          (no numeric statistic; achievement event)
 *   checkpoint.restart          handled by recordCheckpointRestart()
 *   sublevel.completed          handled by recordCompletion()
 *
 * Non-authoritative or scripted events MUST NOT be emitted by adapters.
 * The engine ignores hostile.defeated unless source === 'player-combat' and
 * payload.creditPlayer !== false and payload.scripted !== true.
 */
(function(){
'use strict';
if(window.FreebuffStats&&window.FreebuffStats.version>=1)return;
var VERSION=1;
var RUN_SCHEMA='DUMB-STATS';
var RUN_SCHEMA_VERSION=1;
var SUBLEVEL_ORDER=['B1','B2'];
var SUBLEVEL_TITLES={B1:'Reception / Administration',B2:'Medical Intake / Triage'};
var RUN_NUMBER_FIELDS=['elapsedMs','hostilesDefeated','survivorsAssisted','terminalsAccessed','damageReceived','healthRestored','shotsFired','shotsHit','optionalObjectivesCompleted','documentsAccessed','bossEncountersCompleted'];
var RUN_ID_FIELDS={
  hostilesDefeated:'hostilesDefeatedIds',
  survivorsAssisted:'survivorsAssistedIds',
  terminalsAccessed:'terminalsAccessedIds',
  optionalObjectivesCompleted:'optionalObjectivesCompletedIds',
  documentsAccessed:'documentsAccessedIds',
  bossEncountersCompleted:'bossEncounterIds'
};
var PLAYER_DEFEAT_SOURCES=['player-combat'];
var KNOWN_EVENTS=['hostile.defeated','survivor.assisted','terminal.accessed','document.accessed','objective.optional.completed','boss.completed','damage.received','health.restored','shots.fired','shots.hit','b1.clue.code-found','checkpoint.restart','sublevel.completed'];

function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function normDiff(d){return d==='veteran'?'veteran':'rookie';}
function nonneg(v){v=Number(v);return isFinite(v)&&v>0?v:0;}
function intNonneg(v){v=Number(v);return isFinite(v)&&v>0?Math.floor(v):0;}
function cleanIds(arr){
  var out=[],seen={};
  if(!Array.isArray(arr))return out;
  arr.forEach(function(id){if(typeof id==='string'&&id&&id.length<=160&&!seen[id]){seen[id]=true;out.push(id);}});
  return out;
}
function newRunId(now){return 'run-'+now.toString(36)+'-'+Math.random().toString(36).slice(2,8);}

function createRun(sublevel,difficulty,now){
  now=isFinite(Number(now))?Number(now):Date.now();
  var run={schema:RUN_SCHEMA,schemaVersion:RUN_SCHEMA_VERSION,sublevel:String(sublevel||'B1'),difficulty:normDiff(difficulty),
    runId:newRunId(now),startedAt:now,updatedAt:now,completed:false,completedAt:null};
  RUN_NUMBER_FIELDS.forEach(function(f){run[f]=0;});
  Object.keys(RUN_ID_FIELDS).forEach(function(f){run[RUN_ID_FIELDS[f]]=[];});
  return run;
}
function normalizeRun(src,sublevel,difficulty,now){
  if(!isObj(src))return null;
  now=isFinite(Number(now))?Number(now):Date.now();
  var sub=typeof sublevel==='string'?sublevel:(typeof src.sublevel==='string'?src.sublevel:null);
  if(!sub)return null;
  if(typeof sublevel==='string'&&typeof src.sublevel==='string'&&src.sublevel!==sublevel)return null;
  var run={schema:RUN_SCHEMA,schemaVersion:RUN_SCHEMA_VERSION,sublevel:sub,difficulty:normDiff(difficulty||src.difficulty),
    runId:typeof src.runId==='string'&&src.runId?src.runId:newRunId(now),
    startedAt:isFinite(Number(src.startedAt))?Number(src.startedAt):now,
    updatedAt:isFinite(Number(src.updatedAt))?Number(src.updatedAt):now,
    completed:false,completedAt:null};
  Object.keys(RUN_ID_FIELDS).forEach(function(field){
    var idsField=RUN_ID_FIELDS[field];
    if(Array.isArray(src[idsField])){
      var ids=cleanIds(src[idsField]);
      run[idsField]=ids;
      run[field]=ids.length;
    }else{
      run[idsField]=[];
      run[field]=intNonneg(src[field]);
    }
  });
  RUN_NUMBER_FIELDS.forEach(function(f){
    if(run[f]!==undefined)return;
    run[f]=Math.round(nonneg(src[f])*10)/10;
  });
  run.elapsedMs=Math.round(nonneg(run.elapsedMs)*10)/10;
  ['damageReceived','healthRestored'].forEach(function(f){run[f]=Math.round(nonneg(run[f])*10)/10;});
  ['shotsFired','shotsHit'].forEach(function(f){run[f]=intNonneg(run[f]);});
  return run;
}
function snapshotOf(run){
  var out={schema:RUN_SCHEMA,schemaVersion:RUN_SCHEMA_VERSION,sublevel:run.sublevel,difficulty:run.difficulty,runId:run.runId,
    startedAt:run.startedAt,updatedAt:run.updatedAt,elapsedMs:run.elapsedMs,completed:!!run.completed,completedAt:run.completedAt||null};
  RUN_NUMBER_FIELDS.forEach(function(f){out[f]=run[f];});
  Object.keys(RUN_ID_FIELDS).forEach(function(f){out[RUN_ID_FIELDS[f]]=run[RUN_ID_FIELDS[f]].slice();});
  return out;
}

function bumpUnique(run,countField,idsField,id){
  if(typeof id!=='string'||!id||id.length>160)return false;
  if(run[idsField].indexOf(id)>=0)return false;
  run[idsField].push(id);
  run[countField]=run[idsField].length;
  return true;
}
function applyEvent(run,type,payload){
  if(!run||typeof type!=='string')return false;
  payload=isObj(payload)?payload:{};
  switch(type){
    case 'hostile.defeated':
      if(payload.scripted===true||payload.creditPlayer===false)return false;
      if(PLAYER_DEFEAT_SOURCES.indexOf(payload.source)<0)return false;
      return bumpUnique(run,'hostilesDefeated','hostilesDefeatedIds',payload.entityId);
    case 'survivor.assisted':
      return bumpUnique(run,'survivorsAssisted','survivorsAssistedIds',payload.npcId);
    case 'terminal.accessed':
      return bumpUnique(run,'terminalsAccessed','terminalsAccessedIds',payload.terminalId);
    case 'document.accessed':
      return bumpUnique(run,'documentsAccessed','documentsAccessedIds',payload.documentId);
    case 'objective.optional.completed':
      return bumpUnique(run,'optionalObjectivesCompleted','optionalObjectivesCompletedIds',payload.objectiveId);
    case 'boss.completed':
      return bumpUnique(run,'bossEncountersCompleted','bossEncounterIds',payload.bossId);
    case 'damage.received':{
      var dmg=nonneg(payload.amount);if(dmg<=0)return false;
      run.damageReceived=Math.round((run.damageReceived+dmg)*100)/100;return true;
    }
    case 'health.restored':{
      var heal=nonneg(payload.amount);if(heal<=0)return false;
      run.healthRestored=Math.round((run.healthRestored+heal)*100)/100;return true;
    }
    case 'shots.fired':{
      var n=intNonneg(payload.count)||1;run.shotsFired+=n;return true;
    }
    case 'shots.hit':{
      var h=intNonneg(payload.count)||1;run.shotsHit+=h;return true;
    }
    case 'b1.clue.code-found':
      return false;
    default:
      return false;
  }
}

function createEngine(opts){
  opts=opts||{};
  var store=opts.store||null;
  var now=typeof opts.now==='function'?opts.now:function(){return Date.now();};
  var activeRun=null,committed=false;

  function current(){return activeRun;}
  function isCommitted(){return committed;}
  function snapshot(){return activeRun?snapshotOf(activeRun):null;}

  function beginRun(sublevel,difficulty,restored){
    var r=null;
    if(restored)r=normalizeRun(restored,sublevel,difficulty,now());
    if(!r)r=createRun(sublevel,difficulty,now());
    r.completed=false;r.completedAt=null;
    activeRun=r;committed=false;
    return activeRun;
  }
  function restoreRun(sublevel,restored,difficulty){
    if(!restored)return {ok:true,restored:false,reason:'no-stats',run:beginRun(sublevel,difficulty,null)};
    var norm=normalizeRun(restored,sublevel,difficulty,now());
    if(!norm){
      return {ok:true,restored:false,reason:'invalid-or-mismatch',run:beginRun(sublevel,difficulty,null)};
    }
    if(norm.completed){return {ok:true,restored:false,reason:'completed-run',run:beginRun(sublevel,difficulty,null)};}
    norm.completed=false;norm.completedAt=null;
    activeRun=norm;committed=false;
    return {ok:true,restored:true,run:activeRun};
  }
  function clear(){activeRun=null;committed=false;}
  function stamp(){if(activeRun)activeRun.updatedAt=now();}

  function addTime(ms,sublevel){
    if(!activeRun||committed)return {ok:false,changed:false,reason:committed?'run-completed':'no-active-run'};
    if(sublevel&&sublevel!==activeRun.sublevel)return {ok:false,changed:false,reason:'sublevel-mismatch'};
    ms=Number(ms);
    if(!isFinite(ms)||ms<=0)return {ok:true,changed:false};
    activeRun.elapsedMs=Math.round((activeRun.elapsedMs+Math.min(ms,5000))*10)/10;
    stamp();
    return {ok:true,changed:true};
  }
  function recordEvent(type,payload){
    if(!activeRun)return {ok:false,changed:false,reason:'no-active-run'};
    if(committed)return {ok:false,changed:false,reason:'run-completed'};
    payload=isObj(payload)?payload:{};
    var sub=payload.sublevel;
    if(sub&&sub!==activeRun.sublevel)return {ok:false,changed:false,reason:'sublevel-mismatch'};
    if(KNOWN_EVENTS.indexOf(type)<0)return {ok:false,changed:false,reason:'unknown-event'};
    var changed=applyEvent(activeRun,type,payload);
    if(changed)stamp();
    return {ok:true,changed:changed,type:type};
  }
  function commit(){
    if(!activeRun)return null;
    activeRun.completed=true;activeRun.completedAt=now();activeRun.updatedAt=now();
    committed=true;
    return snapshotOf(activeRun);
  }
  function statsForCapture(sublevel,difficulty){
    if(activeRun&&!committed&&activeRun.sublevel===sublevel)return snapshotOf(activeRun);
    return snapshotOf(createRun(sublevel,difficulty,now()));
  }

  // ---- campaign aggregate + completions ledger (store-backed) --------------
  function aggregate(){
    var totals={};
    RUN_NUMBER_FIELDS.forEach(function(f){totals[f]=0;});
    var completed=[];
    var doc=store?store.get():null;
    var comps=doc&&doc.campaign&&isObj(doc.campaign.completions)?doc.campaign.completions:{};
    Object.keys(comps).sort().forEach(function(sub){
      var c=comps[sub];
      if(!c||!isObj(c.stats))return;
      completed.push(sub);
      RUN_NUMBER_FIELDS.forEach(function(f){totals[f]+=nonneg(c.stats[f]);});
    });
    if(activeRun&&!committed){
      RUN_NUMBER_FIELDS.forEach(function(f){totals[f]+=nonneg(activeRun[f]);});
    }
    totals.elapsedMs=Math.round(totals.elapsedMs*10)/10;
    totals.sublevelsCompleted=completed.length;
    totals.completedSublevels=completed;
    totals.checkpointRestarts=doc?intNonneg(doc.campaign&&doc.campaign.checkpointRestarts):0;
    totals.difficulty=activeRun?activeRun.difficulty:(doc&&doc.campaign&&doc.campaign.difficulty)||null;
    return totals;
  }
  function recordCompletion(sublevel,stats,report,commendationIds){
    var t=now();
    var rec={completionId:(report&&report.reportId)||('c-'+sublevel+'-'+t),sublevel:sublevel,recordedAt:t,
      stats:snapshotOf(createRun(sublevel,stats&&stats.difficulty,t)),report:report||null,
      commendationIds:Array.isArray(commendationIds)?commendationIds.slice():[]};
    // Keep the exact run snapshot (validated) rather than an empty run.
    var norm=normalizeRun(stats,sublevel,stats&&stats.difficulty,t);
    if(norm)rec.stats=snapshotOf(norm);
    var replaced=false;
    if(store){
      store.update(function(doc){
        if(!isObj(doc.campaign.completions))doc.campaign.completions={};
        replaced=!!doc.campaign.completions[sublevel];
        doc.campaign.completions[sublevel]=rec;
        if(!doc.campaign.startedAt)doc.campaign.startedAt=t;
        if(rec.stats&&rec.stats.difficulty)doc.campaign.difficulty=rec.stats.difficulty;
      });
    }
    return {ok:true,replaced:replaced,completion:rec};
  }
  function recordCheckpointRestart(){
    var count=0;
    if(store){
      store.update(function(doc){
        doc.campaign.checkpointRestarts=intNonneg(doc.campaign.checkpointRestarts)+1;
        count=doc.campaign.checkpointRestarts;
      });
    }
    return count;
  }
  function resetCampaign(){
    if(!store)return;
    store.update(function(doc){
      doc.campaign={startedAt:null,difficulty:null,checkpointRestarts:0,completions:{}};
      doc.notifications={pending:[]};
      doc.pending=null;
    });
  }

  return {version:VERSION,
    current:current,isCommitted:isCommitted,snapshot:snapshot,beginRun:beginRun,restoreRun:restoreRun,clear:clear,
    addTime:addTime,recordEvent:recordEvent,commit:commit,statsForCapture:statsForCapture,
    aggregate:aggregate,recordCompletion:recordCompletion,recordCheckpointRestart:recordCheckpointRestart,resetCampaign:resetCampaign};
}

function nextSublevel(id){
  var i=SUBLEVEL_ORDER.indexOf(id);
  if(i<0||i+1>=SUBLEVEL_ORDER.length)return null;
  return SUBLEVEL_ORDER[i+1];
}
function sublevelTitle(id){return SUBLEVEL_TITLES[id]||String(id||'');}

window.FreebuffStats={version:VERSION,RUN_SCHEMA:RUN_SCHEMA,RUN_SCHEMA_VERSION:RUN_SCHEMA_VERSION,
  SUBLEVEL_ORDER:SUBLEVEL_ORDER,SUBLEVEL_TITLES:SUBLEVEL_TITLES,RUN_NUMBER_FIELDS:RUN_NUMBER_FIELDS,RUN_ID_FIELDS:RUN_ID_FIELDS,
  EVENTS:KNOWN_EVENTS,PLAYER_DEFEAT_SOURCES:PLAYER_DEFEAT_SOURCES,
  createRun:createRun,normalizeRun:normalizeRun,snapshotOf:snapshotOf,applyEvent:applyEvent,
  createEngine:createEngine,nextSublevel:nextSublevel,sublevelTitle:sublevelTitle};
})();
