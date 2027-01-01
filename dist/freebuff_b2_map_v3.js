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
function isCut(){try{const s=win.checkpointStatus&&win.checkpointStatus();if(s&&s.cinematic)return true;const v=win.FrankHUDCheckpointView&&win.FrankHUDCheckpointView();return !!(v&&v.cut)}catch(e){return false}}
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
