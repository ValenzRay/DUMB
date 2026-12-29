/* FB-017 B1 gameplay adapter v1 (runs INSIDE the B1 gameplay window).
 *
 * Injected by the FB-017 campaign page module AFTER the approved B1 campaign
 * scripts and the FB-014 B1 adapter. Additive wrappers only; no B1 gameplay
 * value, layout, dialogue, timing or save document is changed:
 *
 *   - active play time (B1-04): frame accumulation through the pause clock
 *     from the first frame after releaseStarted (normal movement control)
 *     until the run is frozen at the B1->B2 transition. Pauses, backgrounded
 *     time and the post-completion dossier are never counted. Mandatory
 *     in-level scripted sequences, terminals, documents and the patient
 *     encounter are counted.
 *   - NPC conversations (B1-01/B1-02): SurvivorVoice.begin(actor) === true
 *     (the authoritative player-initiated conversation; stable actor ids
 *     maintenance/research/security).
 *   - terminals (B1-03/B1-08): openTerminal(id) === true, stable ids
 *     b1.terminal.admin / b1.terminal.research / b1.terminal.security.
 *   - documents (B1-08): openInspect('doc_*') success, stable ids
 *     b1.doc.<key> (7 documents).
 *   - rooms (B1-08): physical zoneAt(player.x,player.y) changes while Frank is
 *     in control; the 14 designated B1 rooms (corridors are not rooms).
 *   - damage (B1-05): applyFrankDamage() actual healthLost+armorLost > 0;
 *     irrevocable for the run (healing never clears it).
 *   - orientation video (B1-06): unique-timeline sampling of tapeTime(now)
 *     while Frank is inside B1-102 (orientation room), the TV screen centre
 *     is inside the view frustum, line of sight is unobstructed, the tape is
 *     actually playing (Web Audio context running), the tab is visible, the
 *     game is not paused and no overlay covers the world. Samples are limited
 *     to 5 per second; only changed 250 ms timeline slices are reported.
 *   - mirror (B1-07): sayMirrorLine() === true (the existing mirror voice
 *     line actually triggered).
 *   - checkpoint progress: FreebuffB1Save.capture() attaches state.fb017Run;
 *     restore() restores it (or marks a legacy mid-level run unverified).
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffFB017B1&&win.FreebuffFB017B1.version>=1)return;
var VERSION=1;
var api=null;
try{api=win.top&&win.top.FreebuffFB017?win.top.FreebuffFB017:null;}catch(e){api=null;}
if(!api)return;

var NPC_IDS={maintenance:'maintenance',research:'research',security:'security'};
var TERMINALS={admin:'b1.terminal.admin',research:'b1.terminal.research',security:'b1.terminal.security'};
var ROOM_RE=/^B1-(100|101|102|110|120|130|140|150|160|170|180|190|200|210)$/;

function pauseApi(){try{return win.FreebuffAgentHost&&win.FreebuffAgentHost.pause?win.FreebuffAgentHost.pause:null;}catch(e){return null;}}
function rawNow(){var p=pauseApi();if(p&&typeof p.clock==='function'){try{var t=p.clock();if(isFinite(t))return t;}catch(e){}}return performance.now();}
function isPaused(){var p=pauseApi();try{return !!(p&&typeof p.isPaused==='function'&&p.isPaused());}catch(e){return false;}}
function inControl(){
  try{
    if(doc.hidden)return false;
    if(!(typeof releaseStarted!=='undefined'&&releaseStarted===true))return false;
    if(!(typeof baselineStarted!=='undefined'&&baselineStarted===true))return false;
    if(typeof playerStatus!=='undefined'&&playerStatus&&!(Number(playerStatus.health)>0))return false;
    if(typeof currentLevel!=='undefined'&&currentLevel!==1)return false;
    return true;
  }catch(e){return false;}
}

// ---- active play time + room entry + orientation video sampling -----------
var timerArmed=false,lastNow=null;
var TV_SAMPLE_MS=200,TV_GAP_MAX_MS=800,tvLastAt=-Infinity,tvPrevPos=-1,tvPrevAt=0,tvBox=null;
var lastTile='';

function onVisibility(){lastNow=null;tvPrevPos=-1;tvPrevAt=0;tvLastAt=-Infinity;}
doc.addEventListener('visibilitychange',onVisibility,false);

function findTvBox(){
  if(tvBox)return tvBox;
  try{
    for(var i=0;i<furniture.length;i++){
      var f=furniture[i];if(!f||!f.faces)continue;
      for(var k in f.faces){if(f.faces[k]==='orientationTV'){tvBox=f;return f;}}
    }
  }catch(e){}
  return null;
}
function isTvPart(b){
  try{
    // Every piece of the approved television unit sits inside this small box;
    // the screen box itself carries the orientationTV face.
    return b.lo[0]>=17.30&&b.hi[0]<=17.70&&b.lo[1]>=16.50&&b.hi[1]<=16.85&&b.lo[2]>=-0.05&&b.hi[2]<=0.90;
  }catch(e){return false;}
}
function tvEligible(){
  try{
    if(doc.hidden||isPaused()||!inControl())return false;
    if(typeof inspecting!=='undefined'&&inspecting)return false;
    if(typeof pendingUse!=='undefined'&&pendingUse)return false;
    if(typeof liftPanelOpen!=='undefined'&&liftPanelOpen)return false;
    if(typeof activeTerminal!=='undefined'&&activeTerminal!==null)return false;
    if(typeof activeSecurity!=='undefined'&&activeSecurity)return false;
    if(win.FreebuffAgentInterface&&win.FreebuffAgentInterface.isOpen&&win.FreebuffAgentInterface.isOpen())return false;
    if(zoneAt(player.x,player.y)!=='B1-102')return false;
    if(!(typeof tapeSource!=='undefined'&&tapeSource&&typeof tapeContext!=='undefined'&&tapeContext&&tapeContext.state==='running'))return false;
    var box=findTvBox();if(!box)return false;
    var target=[(box.lo[0]+box.hi[0])/2,(box.lo[1]+box.hi[1])/2,(box.lo[2]+box.hi[2])/2];
    var eye=[player.x,player.y,EYE_Z];
    var dx=target[0]-eye[0],dy=target[1]-eye[1],dz=target[2]-eye[2];
    var dist=Math.hypot(dx,dy,dz);if(dist<0.02)return false;
    var q=projectPoint(cameraBasis(player.angle,player.pitch||0),dx,dy,dz);
    if(q.d<=0.015||q.x<0||q.x>=W||q.y<0||q.y>=H)return false;
    var ray=[dx/dist,dy/dist,dz/dist];
    var room=roomHit(eye[0],eye[1],ray[0],ray[1],ray[2],eye[2]);
    if(room&&room.t<dist-0.002)return false;
    for(var i=0;i<furniture.length;i++){
      var b=furniture[i];
      if(!b||!worldObjectVisible(b)||isTvPart(b))continue;
      var h=hitBox(eye,ray,b);
      if(h&&h.t<dist-0.002)return false;
    }
    return true;
  }catch(e){return false;}
}
function tvSlices(){
  try{return (typeof FreebuffFB017Registry!=='undefined'&&FreebuffFB017Registry.TV)?FreebuffFB017Registry.TV:(win.top.FreebuffFB017Registry&&win.top.FreebuffFB017Registry.TV);}catch(e){return null;}
}
var TVID={slices:381,sliceSec:0.25,bytes:48};
function sampleTv(now){
  if(typeof W==='undefined'||typeof tapeTime!=='function')return;
  if(now-tvLastAt<TV_SAMPLE_MS)return;
  tvLastAt=now;
  if(!tvEligible()){tvPrevPos=-1;tvPrevAt=0;return;}
  var dur=95.04;
  try{if(typeof tapeBuffer!=='undefined'&&tapeBuffer&&tapeBuffer.duration>1)dur=tapeBuffer.duration;}catch(e){}
  var pos=tapeTime(now);
  if(!(pos>=0))pos=0;
  pos=pos%dur;if(pos<0)pos+=dur;
  var marks=[Math.max(0,Math.min(TVID.slices-1,Math.floor(pos/TVID.sliceSec)))];
  if(tvPrevPos>=0&&now-tvPrevAt<=TV_GAP_MAX_MS){
    var gap=(pos-tvPrevPos+dur)%dur;
    var maxGap=(now-tvPrevAt)/1000*1.25+0.35;
    if(gap>0&&gap<=maxGap){
      for(var t=tvPrevPos+TVID.sliceSec;t<tvPrevPos+gap-0.02;t+=TVID.sliceSec){
        marks.push(Math.max(0,Math.min(TVID.slices-1,Math.floor((t%dur)/TVID.sliceSec))));
      }
    }
  }
  tvPrevPos=pos;tvPrevAt=now;
  try{api.tvSample('B1',marks);}catch(e){}
}

function trackRoom(){
  try{
    var tile=Math.floor(player.x)+','+Math.floor(player.y);
    if(tile===lastTile)return;
    lastTile=tile;
    var z=zoneAt(player.x,player.y);
    if(ROOM_RE.test(z))api.b1Room(z);
  }catch(e){}
}

var prevUpdate=win.update;
if(typeof prevUpdate==='function'){
  win.update=function(){
    var now=rawNow();
    try{
      if(!inControl()||isPaused()){
        // A pause holds the rAF queue; nothing to count. Background/hidden or
        // pre-control frames disarm the timer so no outside time is added.
        if(!inControl()){timerArmed=false;lastNow=null;}
      }else{
        var delta=lastNow===null?0:now-lastNow;
        lastNow=now;
        if(!timerArmed)timerArmed=true;
        else if(delta>0&&delta<=1000)api.trackTime('B1',delta);
        trackRoom();
      }
      sampleTv(now);
      if(!(survivorVoiceObj()&&survivorVoiceObj().__fb017Wrapped))hookSurvivorVoice();
    }catch(e){}
    return prevUpdate.apply(this,arguments);
  };
}

// ---- NPC conversations: authoritative SurvivorVoice.begin success ----------
// freebuff_b1_survivor_audio_v1.js is preloaded into the B1 window by the
// approved campaign shell, possibly AFTER this adapter attaches. Hook it
// lazily here and on every frame until it exists, so the first successful
// SurvivorVoice.begin(actor) is recorded exactly once.
function survivorVoiceObj(){
  // freebuff_b1_survivor_audio_v1.js declares `const SurvivorVoice = ...` in
  // the B1 window's global lexical scope, so it is reachable by identifier but
  // is NOT a property of window. Try the lexical binding first.
  try{if(typeof SurvivorVoice!=='undefined'&&SurvivorVoice)return SurvivorVoice;}catch(e){}
  try{if(win.SurvivorVoice)return win.SurvivorVoice;}catch(e){}
  return null;
}
function hookSurvivorVoice(){
  try{
    var SV=survivorVoiceObj();
    if(SV&&typeof SV.begin==='function'&&!SV.__fb017Wrapped){
      var prevBegin=SV.begin;
      SV.begin=function(actor){
        var r=prevBegin.apply(this,arguments);
        try{
          if(r===true&&actor&&typeof actor.id==='string'&&NPC_IDS[actor.id])api.b1Npc(NPC_IDS[actor.id]);
        }catch(e){}
        return r;
      };
      SV.__fb017Wrapped=true;
    }
  }catch(e){}
}
hookSurvivorVoice();

// ---- mirror voice line: sayMirrorLine() === true ---------------------------
try{
  if(typeof win.sayMirrorLine==='function'&&!win.sayMirrorLine.__fb017Wrapped){
    var prevSay=win.sayMirrorLine;
    var wrappedSay=function(){
      var r=prevSay.apply(this,arguments);
      try{if(r===true)api.b1Mirror();}catch(e){}
      return r;
    };
    wrappedSay.__fb017Wrapped=true;
    win.sayMirrorLine=wrappedSay;
  }
}catch(e){}

// ---- terminals: openTerminal(id) === true ----------------------------------
try{
  if(typeof win.openTerminal==='function'&&!win.openTerminal.__fb017Wrapped){
    var prevTerm=win.openTerminal;
    var wrappedTerm=function(id){
      var r=prevTerm.apply(this,arguments);
      try{if(r===true&&typeof id==='string'&&TERMINALS[id])api.b1Terminal(TERMINALS[id]);}catch(e){}
      return r;
    };
    wrappedTerm.__fb017Wrapped=true;
    win.openTerminal=wrappedTerm;
  }
}catch(e){}

// ---- documents: openInspect('doc_*') success -------------------------------
try{
  if(typeof win.openInspect==='function'&&!win.openInspect.__fb017Wrapped){
    var prevInspect=win.openInspect;
    var wrappedInspect=function(key,b,face){
      var r=prevInspect.apply(this,arguments);
      try{
        var nowInspecting=false;try{nowInspecting=(inspecting===true);}catch(e){}
        if(nowInspecting&&typeof key==='string'&&key.indexOf('doc_')===0)api.b1Document('b1.doc.'+key.slice(4));
      }catch(e){}
      return r;
    };
    wrappedInspect.__fb017Wrapped=true;
    win.openInspect=wrappedInspect;
  }
}catch(e){}

// ---- damage: applyFrankDamage() actual healthLost + armorLost --------------
try{
  if(typeof win.applyFrankDamage==='function'&&!win.applyFrankDamage.__fb017Wrapped){
    var prevDamage=win.applyFrankDamage;
    var wrappedDamage=function(){
      var hit=prevDamage.apply(this,arguments);
      try{
        var hl=Number(hit&&hit.healthLost)||0,al=Number(hit&&hit.armorLost)||0;
        if(hl+al>0)api.b1Damage(hl+al);
      }catch(e){}
      return hit;
    };
    wrappedDamage.__fb017Wrapped=true;
    win.applyFrankDamage=wrappedDamage;
  }
}catch(e){}

// ---- checkpoint progress in the approved B1 save states --------------------
var S=win.FreebuffB1Save;
var restoredSeen=false;
function currentDifficulty(){try{var st=S&&S.status?S.status():null;return st&&st.difficulty==='veteran'?'veteran':'rookie';}catch(e){return 'rookie';}}
if(S){
  var prevCapture=S.capture,prevRestore=S.restore;
  if(typeof prevCapture==='function'&&!prevCapture.__fb017Wrapped){
    var wrappedCapture=function(){
      var st=prevCapture.apply(this,arguments);
      try{
        if(st&&typeof st==='object'&&st.fb017Run===undefined){
          var snap=api.snapshotRun('B1');
          if(snap)st.fb017Run=snap;
        }
      }catch(e){}
      return st;
    };
    wrappedCapture.__fb017Wrapped=true;
    S.capture=wrappedCapture;
  }
  if(typeof prevRestore==='function'&&!prevRestore.__fb017Wrapped){
    var wrappedRestore=function(state){
      var r=prevRestore.apply(this,arguments);
      try{
        if(r&&r.ok){
          restoredSeen=true;
          api.restoreFromCheckpoint('B1',(state&&state.fb017Run)||null,{checkpointId:(state&&state.checkpointId)||null,difficulty:(state&&state.difficulty)||currentDifficulty()});
          lastNow=null;timerArmed=false;lastTile='';tvPrevPos=-1;tvPrevAt=0;tvLastAt=-Infinity;
        }
      }catch(e){}
      return r;
    };
    wrappedRestore.__fb017Wrapped=true;
    S.restore=wrappedRestore;
  }
}

// ---- attach handshake -------------------------------------------------------
function fallbackRestore(){
  if(restoredSeen)return;
  try{
    var lr=S&&S.status?S.status().lastRestore:null;
    if(lr&&lr.checkpointId){
      var pg=win.top&&win.top.FreebuffCampaignPage;
      var ld=pg&&pg.save&&pg.save.load?pg.save.load():null;
      if(ld&&ld.ok&&ld.state&&ld.state.sublevel==='B1'&&ld.state.checkpointId===lr.checkpointId){
        restoredSeen=true;
        api.restoreFromCheckpoint('B1',ld.state.fb017Run||null,{checkpointId:ld.state.checkpointId,difficulty:ld.state.difficulty||currentDifficulty()});
        return;
      }
    }
  }catch(e){}
}
try{fallbackRestore();}catch(e){}
try{api.adapterReady('B1',win,{restoredSeen:restoredSeen});}catch(e){}

win.FreebuffFB017B1={version:VERSION,sublevel:'B1',
  status:function(){
    var tvc=null;try{tvc=api.tvStatus?api.tvStatus('B1'):null;}catch(e){}
    return {version:VERSION,attached:true,restoredSeen:restoredSeen,armed:timerArmed,
      inControl:inControl(),paused:isPaused(),zone:(function(){try{return zoneAt(player.x,player.y);}catch(e){return null;}})(),
      tv:tvEligible(),tvCoverage:tvc,
      svHooked:!!(survivorVoiceObj()&&survivorVoiceObj().__fb017Wrapped)};
  }};
})();
