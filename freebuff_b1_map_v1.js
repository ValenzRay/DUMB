/* FB-011 B1 map adapter for the approved FB-007/FB-008 Rookie map engine v3.
 * Runs INSIDE the B1 gameplay window after freebuff_map_v3.js and
 * freebuff_map_save_v1.js (Rookie Agent only). Veteran Agent loads none of
 * these scripts and gets no map DOM, data or discovery engine.
 *
 * The floor data is derived from the actual approved B1 environment:
 *   - b1Rooms / b1Doors / tileAt from dumb_b1_v81.html (21 x 21 tiles);
 *   - the nine hinged doors in the B1 doors[] array;
 *   - B1-210 "B2 Access" and the existing service elevator landing.
 * Discovery follows the approved FB-007 rules via the shared map engine:
 * rooms reveal their perimeter on entry, corridors explore progressively with
 * the FB-007 cross-section rule, doors are unknown (gray) until learned,
 * unlocked (green) when the approved B1 door opens, and the service elevator
 * POI is revealed only when its room is entered. No B2 geometry is reused and
 * no B1 geometry is revealed by a B2 checkpoint (map snapshots carry
 * floorId:'B1' and are rejected by any other floor).
 *
 * API (window.FreebuffB1Map):
 *   mode, engine, events:{elevatorDiscovered(), refreshDoors()}, status()
 */
(function(){
'use strict';
if(window.FREEBUFF_B1_MAP_READY)return;
var mode=(window.FREEBUFF_MAP_MODE||'rookie')==='veteran'?'veteran':'rookie';
if(mode==='veteran'){
  window.FreebuffB1Map={mode:'veteran',events:{elevatorDiscovered:function(){return {ok:false,reason:'veteran'};},refreshDoors:function(){return false;}},status:function(){return {mode:'veteran'};}};
  window.FREEBUFF_B1_MAP_READY=true;return;
}
if(!window.FreebuffMap||window.FreebuffMap.version<3)throw Error('FB-011 B1 map: FB-007 map engine v3 is not loaded');
var win=window,doc=win.document,E=window.FreebuffMap;
var FW=MAP_W,FH=MAP_H,FC=1;

// ---- floor data from the approved B1 environment ---------------------------
var ROOMS=b1Rooms.map(function(r){return {id:r[0],name:r[1],x0:r[2],z0:r[3],x1:r[4],z1:r[5]};});
var ROOM_BY_ID={};ROOMS.forEach(function(r){ROOM_BY_ID[r.id]=r;});
var ARCH=new Set();
try{(b1Doors||[]).forEach(function(d){ARCH.add(d[0]+','+d[1]);});}catch(e){}
function roomAt(x,z){
  for(var i=0;i<ROOMS.length;i++){var r=ROOMS[i];if(x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1)return r;}
  return null;
}
// Build the immutable tile -> zone grid once (B1 level 1).
var ZONES=[];
for(var z=0;z<FH;z++){
  ZONES.push([]);
  for(var x=0;x<FW;x++){
    var id=0;
    try{
      if(x===17&&z===20)id='B1-210'; // existing service elevator landing / cabin threshold
      else if(tileAt(x,z)!=='0')id=0;
      else if(ARCH.has(x+','+z))id='ARCH:'+x+','+z;
      else{var r=roomAt(x,z);id=r?r.id:'B1-CORRIDOR';}
    }catch(e){id=0;}
    ZONES[z].push(id);
  }
}
function zoneAt(x,z){
  if(x<0||z<0||x>=FW||z>=FH)return 0;
  return ZONES[z][x];
}
function zoneKind(id){
  if(!id)return 'wall';
  if(id==='B1-CORRIDOR')return 'corridor';
  if(String(id).indexOf('ARCH:')===0)return 'connector';
  return 'room';
}
function zoneLabel(id){
  if(id==='B1-CORRIDOR')return 'MAIN CIRCULATION';
  if(String(id).indexOf('ARCH:')===0)return 'DOORWAY';
  var r=ROOM_BY_ID[id];return r?r.name.toUpperCase():String(id);
}

// ---- doors: the nine real hinged doors of the B1 baseline ------------------
var HINGE=[];
try{
  for(var di=0;di<doors.length;di++){
    var d=doors[di];
    HINGE.push({cellX:d.x,cellY:d.y,axis:d.axis});
  }
}catch(e){HINGE=[];}
var FDOORS=HINGE.map(function(h,i){
  var alongX=h.axis==='x'; // hinged leaf spans along x, passenger passes along z
  return {id:'d'+i,levelIndex:i,x:h.cellX+.5,z:h.cellY+.5,dx:alongX?0:1,dz:alongX?1:0,width:.86,kind:'office',rooms:[]};
});
var elevators=[{id:'elevator-b2',zoneId:'B1-210',x:17.5,z:20.5,label:'SERVICE ELEVATOR'}];

function playerState(){return {x:player.x,z:player.y,angle:player.angle};}
function canDiscoverDoor(D,p){
  var dx=D.x-p.x,dz=D.z-p.z,dist=Math.hypot(dx,dz);
  if(dist>6.2)return false;
  if(dist>.9){
    var a=Math.atan2(dz,dx),da=Math.atan2(Math.sin(a-p.angle),Math.cos(a-p.angle));
    if(Math.abs(da)>1.0)return false;
  }
  try{return lightLine(p.x,p.y,D.x,D.z);}catch(e){return false;}
}

function transitioningNow(){
  try{return !!(window.FreebuffB1Save&&window.FreebuffB1Save.isTransitioning&&window.FreebuffB1Save.isTransitioning());}catch(e){return false;}
}
function mapUiOpen(){try{return !!(window.FreebuffAgentInterface&&window.FreebuffAgentInterface.isOpen());}catch(e){return false;}}
function canMapInteract(){
  try{
    if(!baselineStarted||!releaseStarted||!playerStatus.health||currentLevel!==1)return false;
    if(inspecting||pendingUse||elevatorBusy()||liftPanelOpen||activeTerminal||activeSecurity||reveal)return false;
    if(transitioningNow()||mapUiOpen())return false;
    return true;
  }catch(e){return false;}
}
function mapHidden(){
  try{return !baselineStarted||!releaseStarted||transitioningNow();}catch(e){return false;}
}
function mapObscured(){
  try{
    if(doc.hidden||mapUiOpen()||transitioningNow())return true;
    return !!(inspecting||pendingUse||elevatorBusy()||liftPanelOpen||activeTerminal||activeSecurity||reveal);
  }catch(e){return false;}
}
var engine=E.createEngine({
  floorId:'B1',roleLabel:'ROOKIE AGENT',window:win,width:FW,height:FH,cellSize:FC,
  zoneAt:zoneAt,zoneKind:zoneKind,zoneLabel:zoneLabel,doors:FDOORS,elevators:elevators,
  player:playerState,canDiscoverDoor:canDiscoverDoor,
  canInteract:canMapInteract,isMapHidden:mapHidden,isObscured:mapObscured
});

// ---- keep learned door status in sync with real B1 door movement -----------
function syncDoors(){
  for(var i=0;i<HINGE.length;i++){
    var d=doors[i];if(!d)continue;
    if(d.amount>.5&&engine.getDoorStatus('d'+i)!=='unlocked')engine.setDoorStatus('d'+i,'unlocked');
  }
}
var origAdvance=win.advanceDoors;
if(typeof origAdvance==='function'){
  win.advanceDoors=function(){var r=origAdvance.apply(this,arguments);syncDoors();return r;};
}
// The Agent Interface owns pause; engine full-map state also freezes B1
// gameplay functions so a pending frame cannot act while the map is open.
['update','renderWorld','requestAction','toggleDoor','updateElevator','updateInteraction','updateCombat','updatePatient','updateReveal'].forEach(function(name){
  var fn=win[name];if(typeof fn!=='function')return;
  win[name]=function(){if(engine.state.fullOpen)return false;return fn.apply(this,arguments);};
});
var events={
  elevatorDiscovered:function(){return {ok:engine.discoverElevator('elevator-b2')};},
  refreshDoors:function(){syncDoors();return true;}
};
var api={
  mode:'rookie',engine:engine,events:events,
  getDoorStatus:function(id){return engine.getDoorStatus(id);},
  isDoorDiscovered:function(id){return engine.isDoorDiscovered(id);},
  getPoi:function(id){return engine.getPoi(id);},
  status:function(){
    var st=engine.status();
    return Object.assign(st,{floor:'B1',mapAvailable:true,engineVersion:window.FreebuffMap?window.FreebuffMap.version:null});
  }
};
win.FreebuffB1Map=api;
win.FREEBUFF_B1_MAP_READY=true;
})();
