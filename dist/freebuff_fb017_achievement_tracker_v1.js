/* FB-017 achievement run tracker v1 (D.U.M.B.).
 *
 * Level-agnostic current-playthrough state and unlock evaluation. It is
 * created once by the campaign page module (freebuff_fb017_page_v1.js) and
 * receives persistent unlocks exclusively through the approved
 * FreebuffAchievements engine (ach.unlock), so permanent unlock records,
 * storage, backup export and import keep using the existing DUMB-PROGRESS v1
 * document (dumb_campaign_fb014_v1).
 *
 * Separation of concerns:
 *   - definitions + inventories + thresholds: freebuff_fb017_achievement_registry_v1.js
 *   - current-run progress + eligibility + evaluation: this module
 *   - permanent unlocks: FreebuffAchievements (freebuff_achievement_engine_v1.js)
 *   - gameplay observation: freebuff_fb017_b1_adapter_v1.js / _b2_adapter_v1.js
 *   - presentation: freebuff_dossier_renderer_v3.js / page module
 *
 * Run state (serializable, stored as the additive checkpoint block
 * `state.fb017Run`, never in a separate key):
 *   {v, level, runId, verified, legacy, createdAt, elapsedMs, timerStarted,
 *    npcs[], terminals[], documents[], rooms[], damaged, mirror,
 *    tv (96-char hex bitmap: 381 slices of 250 ms = 95.04 s),
 *    enemies{id:{unarmed,other,defeated}}, hostileDefeated[], kitUsed,
 *    rescue{freed,completed}, boss{started,damaged,defeated}}
 * `verified:false` marks a legacy mid-level checkpoint without FB-017 run
 * data: no run-wide achievement is awarded for it. Run-wide achievements are
 * evaluated only when `verified:true`.
 *
 * Unlocking is idempotent (FreebuffAchievements.unlock returns newly:false for
 * an existing id). No polling: adapters call the record* methods from
 * authoritative gameplay events; the only per-frame calls are addTime(ms) and
 * tvMark() (rate-limited in the B1 adapter).
 */
(function(){
'use strict';
if(window.FreebuffFB017Tracker&&window.FreebuffFB017Tracker.version>=1)return;
var VERSION=1;
function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function clone(v){try{return JSON.parse(JSON.stringify(v));}catch(e){return null;}}
function isInt(v){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v;}
function strList(v,max){
  var out=[],seen={};
  if(!Array.isArray(v))return out;
  for(var i=0;i<v.length&&out.length<max;i++){
    var s=v[i];
    if(typeof s==='string'&&s&&s.length<=96&&!seen[s]){seen[s]=true;out.push(s);}
  }
  return out;
}

function create(deps){
  deps=deps||{};
  var ach=deps.ach,registry=deps.registry;
  if(!ach||!registry)throw Error('FB-017 tracker needs ach and registry');
  var now=typeof deps.now==='function'?deps.now:function(){return Date.now();};
  var onUnlock=typeof deps.onUnlock==='function'?deps.onUnlock:null;
  var TV=registry.TV;
  var active=null,lastEval=null;

  function zeroTv(){var s='';for(var i=0;i<TV.bytes*2;i++)s+='0';return s;}
  function sanitizeTv(v){
    if(typeof v!=='string')return zeroTv();
    v=v.toLowerCase().replace(/[^0-9a-f]/g,'').slice(0,TV.bytes*2);
    while(v.length<TV.bytes*2)v+='0';
    return v;
  }
  function genRunId(){return 'fb017-'+now().toString(36)+'-'+Math.random().toString(36).slice(2,7);}

  function freshRun(level,opts){
    opts=opts||{};
    return {v:1,level:level,runId:typeof opts.runId==='string'&&opts.runId?opts.runId:genRunId(),
      verified:opts.verified!==false,legacy:opts.legacy===true,createdAt:now(),
      elapsedMs:0,timerStarted:false,timerStopped:false,frozen:false,
      npcs:[],terminals:[],documents:[],rooms:[],damaged:false,mirror:false,tv:zeroTv(),
      enemies:{},hostileDefeated:[],kitUsed:false,rescue:{freed:false,completed:false},
      boss:{started:false,damaged:false,defeated:false}};
  }

  function normalizeRun(level,raw){
    if(!isObj(raw)||raw.level!==level)return null;
    if(raw.v!==undefined&&raw.v!==1)return null;
    var r=freshRun(level,{runId:typeof raw.runId==='string'?raw.runId:'',verified:raw.verified!==false,legacy:raw.legacy===true});
    r.createdAt=isFinite(raw.createdAt)?Number(raw.createdAt):now();
    r.elapsedMs=isFinite(raw.elapsedMs)&&raw.elapsedMs>=0?Math.min(Number(raw.elapsedMs),86400000):0;
    r.timerStarted=raw.timerStarted===true;
    r.npcs=strList(raw.npcs,16);
    r.terminals=strList(raw.terminals,16);
    r.documents=strList(raw.documents,32);
    r.rooms=strList(raw.rooms,32);
    r.damaged=raw.damaged===true;
    r.mirror=raw.mirror===true;
    r.tv=sanitizeTv(raw.tv);
    if(isObj(raw.enemies)){
      var keys=Object.keys(raw.enemies).slice(0,32);
      for(var i=0;i<keys.length;i++){
        var k=keys[i],e=raw.enemies[k];
        if(!k||k.length>64||!isObj(e))continue;
        r.enemies[k]={unarmed:e.unarmed===true,other:e.other===true,defeated:e.defeated===true};
      }
    }
    r.hostileDefeated=strList(raw.hostileDefeated,64);
    r.kitUsed=raw.kitUsed===true;
    if(isObj(raw.rescue))r.rescue={freed:raw.rescue.freed===true,completed:raw.rescue.completed===true};
    if(isObj(raw.boss))r.boss={started:raw.boss.started===true,damaged:raw.boss.damaged===true,defeated:raw.boss.defeated===true};
    return r;
  }

  function snapshotOf(run){
    if(!run)return null;
    var e={};
    Object.keys(run.enemies).forEach(function(k){e[k]={unarmed:run.enemies[k].unarmed===true,other:run.enemies[k].other===true,defeated:run.enemies[k].defeated===true};});
    return {v:1,level:run.level,runId:run.runId,verified:run.verified===true,legacy:run.legacy===true,createdAt:run.createdAt,
      elapsedMs:Math.round(run.elapsedMs*1000)/1000,timerStarted:run.timerStarted===true,
      npcs:run.npcs.slice(),terminals:run.terminals.slice(),documents:run.documents.slice(),rooms:run.rooms.slice(),
      damaged:run.damaged===true,mirror:run.mirror===true,tv:run.tv,
      enemies:e,hostileDefeated:run.hostileDefeated.slice(),kitUsed:run.kitUsed===true,
      rescue:{freed:run.rescue.freed===true,completed:run.rescue.completed===true},
      boss:{started:run.boss.started===true,damaged:run.boss.damaged===true,defeated:run.boss.defeated===true}};
  }

  // ---- TV unique-timeline coverage (381 slices / 48-byte hex bitmap) ------
  function tvCoverage(run){
    var r=run||active;
    var covered=0;
    if(r&&typeof r.tv==='string'){
      for(var i=0;i<TV.slices;i++){
        var hex=r.tv.substr((i>>3)*2,2);
        var b=parseInt(hex,16)||0;
        if(b&(1<<(i&7)))covered++;
      }
    }
    return {covered:covered,total:TV.slices,required:TV.requiredSlices,fraction:covered/TV.slices,reached:covered>=TV.requiredSlices};
  }
  function tvMark(indices){
    if(!active||active.frozen||active.level!=='B1')return null;
    var list=Array.isArray(indices)?indices:[indices];
    var chars=active.tv.split(''),changed=false;
    for(var i=0;i<list.length;i++){
      var idx=list[i];
      if(!isInt(idx)||idx<0||idx>=TV.slices)continue;
      var at=(idx>>3)*2,b=parseInt(chars[at]+chars[at+1],16)||0,mask=1<<(idx&7);
      if(!(b&mask)){
        b|=mask;var h=('0'+b.toString(16)).slice(-2);chars[at]=h.charAt(0);chars[at+1]=h.charAt(1);changed=true;
      }
    }
    if(changed)active.tv=chars.join('');
    var cov=tvCoverage(active);
    if(cov.reached)checkImmediate({kind:'tv'},'B1');
    return cov;
  }

  // ---- context + unlock helpers -------------------------------------------
  function makeCtx(level,opts){
    opts=opts||{};
    var L=registry.level(level);
    var inv=L?L.inventory:{};
    return {level:level,inventory:inv,thresholdMs:registry.thresholdInfo(level).thresholdMs,
      difficulty:opts.difficulty||null,at:now()};
  }
  function unlockDef(def,level,run,eventName,ctx){
    var r=ach.unlock(def.id,{sublevel:level,runId:run?run.runId:null,event:eventName,difficulty:ctx&&ctx.difficulty||null});
    if(r&&r.ok&&r.newly){
      var rec={id:def.id,title:def.title,code:def.code,unlockedAt:r.record.unlockedAt};
      if(onUnlock){try{onUnlock(rec);}catch(e){}}
      return rec;
    }
    return null;
  }
  function checkImmediate(trigger,level){
    var out=[];
    if(!active||active.frozen)return out;
    level=level||active.level;
    if(active.level!==level)return out;
    var L=registry.level(level);if(!L)return out;
    if(active.verified!==true)return out;
    var ctx=makeCtx(level);
    for(var i=0;i<L.achievements.length;i++){
      var def=L.achievements[i];
      if(def.evaluation!=='immediate')continue;
      if(ach.isUnlocked(def.id))continue;
      var ok=false;
      try{ok=def.check(active,trigger||{kind:'event'},ctx,api)===true;}catch(e){ok=false;}
      if(ok){var rec=unlockDef(def,level,active,'fb017.'+def.code,ctx);if(rec)out.push(rec);}
    }
    return out;
  }

  // ---- run lifecycle --------------------------------------------------------
  function beginRun(level,opts){
    if(!registry.hasLevel(level))return null;
    active=freshRun(level,opts);
    return active;
  }
  function restoreRun(level,snap,opts){
    opts=opts||{};
    if(!registry.hasLevel(level))return {ok:false,reason:'unknown-level'};
    if(snap){
      var r=normalizeRun(level,snap);
      if(r){active=r;return {ok:true,restored:true,fresh:false,verified:r.verified,legacy:r.legacy,level:level};}
    }
    // No usable FB-017 block in this checkpoint. The level entry checkpoint is
    // the start of the run, so a verified empty run is exact. Any other
    // checkpoint is a legacy mid-level save: its history cannot be verified.
    if(opts.freshOnMissing===true){
      active=freshRun(level,{verified:true});
      return {ok:true,restored:false,fresh:true,verified:true,legacy:false,level:level,reason:'entry-checkpoint'};
    }
    active=freshRun(level,{verified:false,legacy:true});
    return {ok:true,restored:false,fresh:false,verified:false,legacy:true,level:level,reason:'legacy-checkpoint-unverified'};
  }
  function clear(){active=null;lastEval=null;}
  function freeze(){
    if(!active)return false;
    active.frozen=true;active.timerStopped=true;
    return true;
  }
  function addTime(ms){
    if(!active||active.frozen)return false;
    if(typeof ms!=='number'||!isFinite(ms)||ms<=0||ms>1000)return false;
    active.elapsedMs+=ms;
    if(!active.timerStarted)active.timerStarted=true;
    return true;
  }

  // ---- authoritative progress records (all idempotent) --------------------
  function addUnique(field,value){
    if(!active||active.frozen)return false;
    if(typeof value!=='string'||!value||value.length>96)return false;
    if(active[field].indexOf(value)>=0)return false;
    active[field].push(value);
    return true;
  }
  function recordNpc(value){return addUnique('npcs',value);}
  function recordTerminal(value){return addUnique('terminals',value);}
  function recordDocument(value){return addUnique('documents',value);}
  function recordRoom(value){return addUnique('rooms',value);}
  function recordDamage(amount){
    if(!active||active.frozen)return false;
    if(!(typeof amount==='number'&&isFinite(amount)&&amount>0))return false;
    var first=!active.damaged;active.damaged=true;return first;
  }
  function recordMirror(){
    if(!active||active.frozen||active.level!=='B1')return [];
    if(active.mirror!==true){active.mirror=true;}
    return checkImmediate({kind:'mirror'},'B1');
  }
  function recordEnemyDamage(level,enemyId,kind){
    if(!active||active.frozen||active.level!==level)return false;
    if(typeof enemyId!=='string'||!enemyId||enemyId.length>64)return false;
    if(!isObj(active.enemies[enemyId])){
      if(Object.keys(active.enemies).length>=32)return false;
      active.enemies[enemyId]={unarmed:false,other:false,defeated:false};
    }
    var e=active.enemies[enemyId];
    if(kind==='unarmed')e.unarmed=true;else e.other=true;
    return true;
  }
  function recordHostileDefeated(level,enemyId){
    if(!active||active.frozen||active.level!==level)return [];
    if(typeof enemyId!=='string'||!enemyId||enemyId.length>64)return [];
    if(active.hostileDefeated.indexOf(enemyId)<0)active.hostileDefeated.push(enemyId);
    if(!isObj(active.enemies[enemyId]))active.enemies[enemyId]={unarmed:false,other:false,defeated:false};
    active.enemies[enemyId].defeated=true;
    return checkImmediate({kind:'defeat',enemyId:enemyId},level);
  }
  function recordKitUsed(level){
    if(!active||active.frozen||active.level!==level)return false;
    var first=!active.kitUsed;active.kitUsed=true;return first;
  }
  function recordRescue(level,state){
    if(!active||active.frozen||active.level!==level||!isObj(state))return false;
    if(state.freed===true)active.rescue.freed=true;
    if(state.completed===true)active.rescue.completed=true;
    return true;
  }
  function recordBoss(level,state){
    if(!active||active.frozen||active.level!==level||!isObj(state))return [];
    if(state.started===true)active.boss.started=true;
    if(state.damaged===true)active.boss.damaged=true;
    if(state.defeated===true)active.boss.defeated=true;
    return checkImmediate({kind:'boss'},level);
  }

  // ---- completion evaluation -------------------------------------------------
  function evaluateCompletion(level,opts){
    opts=opts||{};
    var L=registry.level(level);
    if(!L)return {ok:false,reason:'unknown-level',unlocked:[],skipped:[]};
    var unlocked=[],skipped=[];
    if(!active||active.level!==level){
      L.achievements.forEach(function(a){if(!ach.isUnlocked(a.id))skipped.push({id:a.id,reason:'no-active-run'});});
      lastEval={level:level,at:now(),ok:false,reason:'no-active-run',unlocked:[],skipped:skipped};
      return lastEval;
    }
    if(active.frozen!==true){active.frozen=true;active.timerStopped=true;}
    if(active.verified!==true){
      L.achievements.forEach(function(a){if(!ach.isUnlocked(a.id))skipped.push({id:a.id,reason:'unverified-legacy-run'});});
      lastEval={level:level,at:now(),ok:true,verified:false,reason:'unverified-legacy-run',elapsedMs:Math.round(active.elapsedMs),unlocked:unlocked,skipped:skipped};
      return lastEval;
    }
    var ctx=makeCtx(level,opts);
    L.achievements.forEach(function(def){
      if(ach.isUnlocked(def.id)){skipped.push({id:def.id,reason:'already-unlocked'});return;}
      var ok=false;
      try{
        ok=def.evaluation==='completion'?def.evaluate(active,ctx)===true:def.check(active,{kind:'completion'},ctx,api)===true;
      }catch(e){ok=false;}
      if(ok){
        var rec=unlockDef(def,level,active,'fb017.'+def.code,ctx);
        if(rec)unlocked.push(rec);else skipped.push({id:def.id,reason:'already-unlocked'});
      }else skipped.push({id:def.id,reason:'condition-not-met'});
    });
    lastEval={level:level,at:now(),ok:true,verified:true,elapsedMs:Math.round(active.elapsedMs),thresholdMs:ctx.thresholdMs,unlocked:unlocked,skipped:skipped};
    return lastEval;
  }

  function status(){
    var run=active?snapshotOf(active):null;
    if(run){run.frozen=!!(active&&active.frozen);run.timerStopped=!!(active&&active.timerStopped);run.tvCoverage=tvCoverage(active);}
    return {version:VERSION,activeRun:run,lastEvaluation:clone(lastEval),
      thresholds:{B1:registry.thresholdInfo('B1'),B2:registry.thresholdInfo('B2')}};
  }

  var api={version:VERSION,TV:TV,
    beginRun:beginRun,restoreRun:restoreRun,clear:clear,freeze:freeze,addTime:addTime,
    current:function(){return active;},snapshot:function(){return snapshotOf(active);},isFrozen:function(){return !!(active&&active.frozen);},
    recordNpc:recordNpc,recordTerminal:recordTerminal,recordDocument:recordDocument,recordRoom:recordRoom,
    recordDamage:recordDamage,recordMirror:recordMirror,recordEnemyDamage:recordEnemyDamage,
    recordHostileDefeated:recordHostileDefeated,recordKitUsed:recordKitUsed,recordRescue:recordRescue,recordBoss:recordBoss,
    tvMark:tvMark,tvCoverage:tvCoverage,checkImmediate:checkImmediate,
    evaluateCompletion:evaluateCompletion,status:status,
    // diagnostics/tests only: adopt an explicit run snapshot for unit tests
    _restore:function(level,snap){return restoreRun(level,snap,{});}};
  return api;
}

window.FreebuffFB017Tracker={version:VERSION,create:create};
})();
