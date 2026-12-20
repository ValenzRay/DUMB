/* FB-011 B1 save adapter v1 — connects the B1 baseline to the approved FB-008
 * save engine (through the campaign manager) and the FB-010 objective engine.
 * Runs INSIDE the B1 gameplay window after freebuff_b1_objectives_v1.js and
 * freebuff_b1_map_v1.js (Rookie only). Same DUMB-SAVE v1 document and key
 * (dumb_campaign_save_v1); no separate B1 save key exists.
 *
 * B1 checkpoint support: the B1 baseline has no campaign checkpoints of its
 * own, so FB-011 provides the minimal valid B1 arrival checkpoint
 * (id 'b1-arrival', captured once at New Game when B1 is prepared). No
 * arbitrary automatic checkpoints are added during B1 gameplay. Restoring the
 * B1 checkpoint restores the arrival pose, transferred health/armor (0),
 * difficulty, objectives (silent) and Rookie map discovery. Mid-B1 progression
 * checkpoints are documented as a future integration requirement.
 *
 * API (window.FreebuffB1Save):
 *   install({difficulty,restored}), capture(id,label), saveCheckpoint(id,label),
 *   restore(state), markTransitioning(), isTransitioning(), status()
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB1Save)return;
var ADAPTER_VERSION=1,STATE_VERSION=1,SUBLEVEL='B1';
var installed=null,restoring=false,transitioning=false,lastSave=null,lastRestore=null,lastError=null;

function clamp(n,a,b){n=Number(n);if(!isFinite(n))return a;return Math.max(a,Math.min(b,n));}
function campaign(){try{return win.top&&win.top.FreebuffCampaign?win.top.FreebuffCampaign:null;}catch(e){return null;}}
function page(){try{return win.top&&win.top.FreebuffCampaignPage?win.top.FreebuffCampaignPage:null;}catch(e){return null;}}
function mapApi(){try{var M=win.FreebuffB1Map;return (M&&M.engine&&typeof M.engine.exportState==='function')?M:null;}catch(e){return null;}}
function mapOpen(){try{var M=win.FreebuffB1Map;return !!(M&&M.engine&&M.engine.state&&M.engine.state.fullOpen);}catch(e){return false;}}
function diff(){try{if(typeof releaseDifficulty!=='undefined'&&releaseDifficulty)return releaseDifficulty==='veteran'?'veteran':'rookie';}catch(e){}
  return installed&&installed.difficulty==='veteran'?'veteran':'rookie';}
function objectivesApi(){try{return win.FreebuffB1Objectives||null;}catch(e){return null;}}
function objectivesSnap(){
  try{
    var O=objectivesApi();
    if(O&&O.engine){
      if(typeof O.observeNow==='function')O.observeNow();
      return O.engine.exportState();
    }
  }catch(e){lastError='objective-export: '+e.message;}
  return {schema:'DUMB-OBJECTIVES',schemaVersion:1,objectives:{}};
}

function capture(checkpointId,label){
  var O=objectivesApi();
  var diffNow=diff();
  var health=100,armor=0,x=0,y=0,angle=0,pitch=0,doorsNow=[],flags=[];
  try{health=clamp(playerStatus.health,0,100);armor=clamp(playerStatus.armor||0,0,100);}catch(e){lastError='capture health: '+e.message;}
  try{x=player.x;y=player.y;angle=player.angle;pitch=player.pitch||0;}catch(e){lastError='capture pose: '+e.message;}
  try{if(typeof doors!=='undefined'&&doors)doorsNow=doors.map(function(d,i){return {id:'d'+i,open:d.amount>=.5,amount:Math.round(d.amount*100)/100,target:d.target?1:0};});}catch(e){}
  var prog={count:0,route:null,resolved:false,kit:false},authorized=false;
  try{prog={count:progression.count,route:progression.route,resolved:!!progression.resolved,kit:!!progression.kit};}catch(e){}
  try{authorized=typeof isAuthorized==='function'&&!!isAuthorized('b2-elevator');}catch(e){}
  if(prog.count>=3)flags.push('b1-survivors-complete');
  if(prog.resolved)flags.push('b1-patient-encounter-resolved');
  if(transitioning)flags.push('b1-service-elevator-activated');
  var M=mapApi();
  var objectives={completed:flags};
  var os=objectivesSnap();
  if(os)objectives.engine=os;
  return {
    stateVersion:STATE_VERSION,sublevel:SUBLEVEL,checkpointId:checkpointId||'b1-arrival',label:label||'B1 arrival',
    difficulty:diffNow,
    player:{x:x,z:y,angle:angle,pitch:pitch,health:health,armor:armor},
    weapons:{equipped:'unarmed',owned:[]},
    ammo:{loaded:0,reserve:0,capacity:{loaded:0,reserve:0}},
    enemies:[],items:{collected:[]},doors:doorsNow,objectives:objectives,interlocks:{},npcs:{},
    map:M?M.engine.exportState():null,
    b1:{progression:prog,b2AccessAuthorized:authorized}
  };
}

function saveCheckpoint(id,label){
  var C=campaign();
  if(!C||!C.save)return {ok:false,reason:'campaign-missing'};
  if(restoring)return {ok:false,reason:'restoring'};
  var state=capture(id,label);
  state.persistent=C.persistentFromState(state);
  var res=C.save.saveCheckpoint(SUBLEVEL,id,state,{label:label||id});
  if(res.ok){lastSave={at:Date.now(),id:id,label:label||id,checkpoint:res.checkpoint};lastError=null;}
  else lastError='save-failed: '+res.reason;
  return res;
}

function restore(state){
  if(!state||typeof state!=='object')return {ok:false,reason:'missing-state',warnings:[]};
  if(state.sublevel&&state.sublevel!==SUBLEVEL)return {ok:false,reason:'sublevel-mismatch',warnings:[]};
  var P=state.player;
  if(!P||!isFinite(P.x)||!isFinite(P.z)||!isFinite(P.angle))return {ok:false,reason:'invalid-player',warnings:[]};
  var warnings=[];restoring=true;
  try{
    if(mapOpen()){try{win.FreebuffB1Map.engine.closeFull();}catch(e){warnings.push('map-close-failed');}}
    try{if(typeof resetSticks==='function')resetSticks();}catch(e){}
    try{if(typeof keys!=='undefined'&&keys)for(var k in keys)keys[k]=false;}catch(e){}
    try{if(typeof move!=='undefined'&&move){move.x=0;move.y=0;}}catch(e){}
    try{if(typeof look!=='undefined'&&look){look.x=0;look.y=0;}}catch(e){}
    try{if(typeof pendingUse!=='undefined'&&pendingUse&&typeof resetInteraction==='function')resetInteraction();}catch(e){}
    if(state.difficulty&&installed&&state.difficulty!==installed.difficulty)warnings.push('difficulty-mismatch');
    player.x=P.x;player.y=P.z;player.angle=P.angle;player.pitch=isFinite(P.pitch)?P.pitch:0;
    playerStatus.health=clamp(P.health,0,100);
    playerStatus.armor=clamp(P.armor||0,0,100);
    // Doors (arrival checkpoint: all closed).
    try{
      if(typeof doors!=='undefined'&&doors&&Array.isArray(state.doors)){
        var saved={};(state.doors||[]).forEach(function(d){if(d&&typeof d.id==='string')saved[d.id]=d;});
        doors.forEach(function(d,i){var s=saved['d'+i];var open=!!(s&&s.open);d.amount=open?1:0;d.target=open?1:0;if(typeof poseDoor==='function')poseDoor(d);});
        if(typeof doorRevision==='number')doorRevision++;
      }
    }catch(e){warnings.push('doors-restore-failed');}
    // Objectives: exact silent restore (no notifications, no replay).
    try{
      var O=objectivesApi();
      if(O&&typeof O.restoreFromSave==='function'){
        var or=O.restoreFromSave(state,{silent:true});
        if(!or||!or.ok)warnings.push('objectives-restore:'+((or&&or.reason)||'failed'));
        else if(or.mode&&or.mode.indexOf('legacy')===0)warnings.push('objectives-'+or.mode);
      }
    }catch(e){warnings.push('objectives-restore-failed');}
    // Rookie map discovery belongs to B1 only; Veteran has no map engine.
    try{
      var M=mapApi();
      if(M&&state.map){var mr=M.engine.importState(state.map);if(!mr.ok)warnings.push('map-import:'+mr.reason);}
      else if(M&&!state.map)warnings.push('map-state-missing');
    }catch(e){warnings.push('map-restore-failed');}
    try{if(typeof updateHUD==='function')updateHUD();}catch(e){}
    try{if(typeof renderWorld==='function')renderWorld();}catch(e){}
    // B1 baseline only supplies an arrival checkpoint. If a future save has
    // mid-B1 progression, report it instead of pretending it was restored.
    try{
      var pr=state.b1&&state.b1.progression;
      if(pr&&((Number(pr.count)||0)>0||pr.resolved||pr.route)&&state.checkpointId!=='b1-arrival')warnings.push('b1-progression-restore-limited');
    }catch(e){}
    lastRestore={at:Date.now(),checkpointId:state.checkpointId||null,warnings:warnings.slice()};
    return {ok:true,warnings:warnings,restored:{player:true,objectives:true,map:!!(mapApi()&&state.map),doors:true}};
  }catch(e){
    lastError='restore-failed: '+e.message;
    return {ok:false,reason:lastError,warnings:warnings};
  }finally{restoring=false;}
}

function install(opts){
  opts=opts||{};
  if(installed)return {adapterVersion:ADAPTER_VERSION,difficulty:installed.difficulty,already:true};
  installed={difficulty:opts.difficulty==='veteran'?'veteran':'rookie',restored:!!opts.restored};
  return {adapterVersion:ADAPTER_VERSION,difficulty:installed.difficulty};
}
function markTransitioning(){transitioning=true;return true;}
function isTransitioning(){return transitioning;}
function restartFromCheckpoint(){
  var pg=page();
  if(!pg||typeof pg.restartCheckpoint!=='function')return {ok:false,reason:'campaign-page-unavailable'};
  try{return pg.restartCheckpoint();}catch(e){return {ok:false,reason:String(e&&e.message||e)};}
}
function status(){
  var b={health:null,armor:null,unarmed:true};
  try{b.health=playerStatus.health;b.armor=playerStatus.armor||0;b.unarmed=true;}catch(e){}
  var M=mapApi();
  return {adapterVersion:ADAPTER_VERSION,stateVersion:STATE_VERSION,sublevel:SUBLEVEL,
    installed:!!installed,difficulty:installed?installed.difficulty:null,transitioning:transitioning,
    health:b.health,armor:b.armor,weapon:{owned:[],equipped:'unarmed'},unarmed:b.unarmed,
    mapAvailable:!!M,mapOpen:mapOpen(),
    objectives:(function(){try{var O=objectivesApi();return O&&typeof O.status==='function'?O.status():null;}catch(e){return null;}})(),
    lastSave:lastSave,lastRestore:lastRestore,lastError:lastError};
}
win.FreebuffB1Save={adapterVersion:ADAPTER_VERSION,stateVersion:STATE_VERSION,sublevel:SUBLEVEL,
  install:install,capture:capture,saveCheckpoint:saveCheckpoint,restore:restore,
  markTransitioning:markTransitioning,isTransitioning:isTransitioning,
  restartFromCheckpoint:restartFromCheckpoint,status:status};
})();
