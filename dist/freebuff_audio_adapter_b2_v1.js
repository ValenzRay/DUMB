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
