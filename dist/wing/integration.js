;(()=>{
'use strict'
const $=id=>document.getElementById(id)
const V=B2V5,{api,state,clive:c,sarah:s,piper:p}=V,{battle}=c
const {restore,transfer,difficulty,objectives}=window.wingOptions
const page=parent.FreebuffCampaignPage,save=page.save,F=parent.FreebuffFB014,A=parent.FreebuffFB017
const inventory=A.registry.level('B2').inventory
const style=document.createElement('style')
style.textContent=`
#v5menu,#jump4,#lab .v5pair>*:not(#v5restart,#retryB2,small){display:none!important}
#lab{z-index:2147483646}#briefingMission{right:10px}
`
document.head.append(style)
V.choose(difficulty==='veteran')
const restart=()=>{
 if(page.save.load().state?.sublevel!=='B2')return {ok:false,reason:'no-checkpoint'}
 F.recordCheckpointRestart('B2')
 return {ok:page.continueGame()}
}
window.FreebuffB2Save={restartFromCheckpoint:restart,status:()=>({difficulty})}
const retry=document.createElement('button')
retry.id='retryB2';retry.textContent='Restart checkpoint';retry.onclick=restart
$('v5restart').before(retry);$('v5restart').onclick=()=>page.returnToMainMenu()
$('lab').querySelector('.v5eyebrow').textContent='B2  /  MEDICAL INTAKE'
let live=false,briefed=false,stamp='',finished=false,events,engine,bossSaved=false
let persistent=transfer||restore?.persistent
let resolveEntry,rejectEntry
const ready=new Promise((yes,no)=>{resolveEntry=yes;rejectEntry=no})
window.b2Locked=()=>!live||state.paused||s.busy||p.busy||c.busy||!!window.reportOpen||!api.health()
window.wingEnter=()=>{
 try{
  state.started=true
  api.unlock?.()
  startAgentSystems(state.veteran)
  FreebuffAgentHost.hasAchievements=()=>true
  FreebuffAgentHost.getAchievementView=()=>F.getAchievementView()
  FreebuffAgentInterface.enableAchievementsTab()
  FreebuffB2Objectives.install()
  engine=FreebuffB2Objectives.engine;events=window.FreebuffB2Map?.events
  A.restoreFromCheckpoint('B2',restore?.fb017Run,{difficulty,checkpointId:restore?.checkpointId||'b2-entry'})
  F.engine.beginRun('B2',difficulty,restore?.fb014Stats)
  if(restore)load(restore)
  else{
   api.loadStock({...api.stock(),health:Math.max(1,Math.min(100,transfer.health))})
   if(objectives?.engine)engine.importState(objectives.engine,{silent:true})
  }
  FreebuffB2Objectives.observeNow()
  objective();resetSticks();window.focus();render();resolveEntry()
 }catch(error){rejectEntry(error);throw error}
}
function load(q){
 const full=q.wingVersion===1
 const g=q.player
 px=g.x/CELL;pz=g.z/CELL;ang=g.angle;pitch=g.pitch
 briefed=full?q.briefed:!!q.npcs['b2-scientist-briefing']?.completed
 if(briefed){V.bypass();B2BriefingRuntime.audit=()=>({state:{completed:true,state:'complete'},guide:{triggered:true,stage:'complete'}})}
 api.loadStock({health:g.health,picked:q.weapons.owned.includes('pistol'),armed:q.weapons.equipped==='pistol',rounds:q.ammo.loaded,reserve:q.ammo.reserve})
 const guard=q.enemies.find(e=>e.id==='b2-patient-01')
 if(guard)api.restoreGuard({...guard,lastAttack:performance.now(),swing:0})
 if(q.map)window.FreebuffB2Map?.engine.importState(q.map)
 if(q.objectives.engine)engine.importState(q.objectives.engine,{silent:true})
 if(!full){
  for(const door of q.doors){
   const i=Number(String(door.id).replace(/^d/,''))
   if(levelDoors[i]&&Number.isFinite(door.amount))Object.assign(levelDoors[i],{amount:door.amount,target:door.target?1:0})
  }
  return
 } // legacy FB017 saves have no wing slots or interlock history
 q.doors.forEach((d,i)=>{levelDoors[i].amount=d.amount;levelDoors[i].target=d.target})
 state.all.forEach((a,i)=>{
  const slot=q.enemies[i+1]
  if(slot?.id!==enemyId(i+2))throw Error('Patient record unavailable')
  const {hp,x,z,yaw}=slot
  Object.assign(a,{hp,x,z,yaw})
  if(!a.hp)Object.assign(a,{mode:'dead',age:9,attack:5})
 })
 state.wardClear=state.all.every(a=>a.g!==2||!a.hp)
 battle.officers.forEach((o,i)=>o.ammo=q.items.officers[i])
 if(q.npcs.sarah)s.restore4()
 else if(q.npcs.lead)s.resumeLead(q.npcs.lead)
 p.restoreHistory(q.npcs.history)
 if(q.npcs.piper)p.restore4()
 c.locks.splice(0,2,...q.interlocks.panels);c.restoreWing()
 if(q.boss){c.begin('boss');bossSaved=true}
 stamp=q.signature
}
const enemyId=n=>'b2-patient-0'+n
function checkpointSignature(boss){
 const run=A.tracker.current()
 return [checkpointStatus().patient,briefed,s.unlocked,s.phase,p.phase,mask,run.hostileDefeated.length,run.terminals.length,run.documents.length,battle.officers.map(o=>+o.ammo).join(''),boss].join('/')
}
function capture(checkpointId,signature=''){
 if(checkpointId==='b2-entry')signature=stamp=checkpointSignature(false)
 const stock=api.stock(),guard=api.captureGuard()
 const q={wingVersion:1,sublevel:'B2',checkpointId,signature,briefed,boss:c.phase==='fight',difficulty,persistent,
 player:{x:px*CELL,z:pz*CELL,angle:ang,pitch,health:stock.health,armor:persistent?.armor||0},
 weapons:{equipped:stock.armed?'pistol':'unarmed',owned:stock.picked?['pistol']:[]},ammo:{loaded:stock.rounds,reserve:stock.reserve},
 enemies:[{...guard,id:enemyId(1)},...state.all.map(({hp,x,z,yaw},i)=>({id:enemyId(i+2),hp,x,z,yaw}))],
 items:{collected:[],officers:battle.officers.map(o=>o.ammo)},
 doors:levelDoors.map(({amount,target})=>({amount,target})),objectives:{completed:engine.getVisible(null).completed.map(x=>x.id),engine:engine.exportState()},
 interlocks:{panels:c.locks.slice()},npcs:{'b2-scientist-briefing':{completed:briefed},sarah:s.unlocked,lead:s.phase==='lead'?{x:s.actor.x,z:s.actor.z,yaw:s.actor.yaw}:null,piper:p.phase==='safe',history:p.history()},
 fb017Run:A.snapshotRun('B2'),fb014Stats:F.statsForCapture('B2',difficulty),
 map:window.FreebuffB2Map?.engine.exportState()||null}
 q.persistent=page.campaign.persistentFromState(q)
 return q
}
function checkpoint(label,signature,boss){
 const id=boss?'b2-lift':'b2-wing'
 const result=save.saveCheckpoint('B2',id,capture(id,signature),{label})
 if(result.ok){stamp=signature;bossSaved=boss}
 else {console.warn(result.reason);api.notice('CHECKPOINT UNAVAILABLE')}
}
const tasks=['research','escort','fight','card','exit']
let stage=-1,mask=-1,nurse=false
function objective(){
 const locks=+c.locks[0]+2*c.locks[1]
 if(locks!==mask){
  mask=locks
  if(mask){
   engine.discover('b2.release-security-interlocks')
   c.locks.forEach((yes,i)=>{
    if(!yes)return
    FreebuffB2Objectives.events.interlock(i+1,{completed:true})
    const xy=i?{x:5.7,z:39.1}:{x:42.05,z:41.83}
    events?.interlockEncounter('0'+(i+1),xy)
    events?.interlockInteraction('0'+(i+1),{...xy,success:true})
   })
   if(mask===3){engine.complete('b2.release-security-interlocks');events?.scientistChamberUnlocked()}
  }
 }
 if(s.unlocked&&!nurse){events?.nurseUnlock();nurse=true}
 let next=battle.b.done?5:c.phase==='landed'?(battle.b.card?4:3):c.riding?2:c.phase==='escort'?1:mask===3?0:-1
 if(stage!==next){
  for(let i=0;i<=Math.min(next,4);i++){let id='b2.'+tasks[i];engine.discover(id);if(i<next)engine.complete(id)}
  stage=next
 }
}
const record=(type,data)=>F.recordEvent(type,{...data,sublevel:'B2'})
function defeat(id){
 A.b2EnemyDefeated(id)
 record('hostile.defeated',{source:'player-combat',entityId:id})
}
window.wingHit=(index,damage,hp)=>{
 const id=enemyId(index)
 A.b2EnemyDamage(id,damage===10?'unarmed':'other')
 if(hp===0)defeat(id)
}
window.wingBossStart=()=>A.b2Boss({started:true})
window.wingBossDefeat=()=>{
 if(c.phase!=='fight'||battle.b.hp!==0)return
 A.b2Boss({defeated:true})
 defeat('b2-hybrid');record('boss.completed',{bossId:'b2-hybrid'})
}
window.wingDamage=amount=>{
 if(c.phase==='fight'&&battle.b.hp>0)A.b2Boss({damaged:true})
 record('damage.received',{amount})
}
window.wingKit=amount=>{A.b2KitUsed();record('health.restored',{amount})}
window.wingTerminal=index=>{
 const terminalId=inventory.terminals.find(x=>x.index===index)?.id
 if(terminalId){A.b2Terminal(terminalId);record('terminal.accessed',{terminalId,category:'research'})}
}
window.wingDocument=id=>{
 const documentId='b2.doc.'+id
 A.b2Document(documentId);record('document.accessed',{documentId})
}
let timer=0,sarahSaved=false,piperSaved=false
window.trackB2=dt=>{
 if(!live||state.paused||finished||!api.health())return
 const guard=checkpointStatus()
 if(!b2Locked()&&!guard.cinematic&&!B2BriefingRuntime.locked()){
  A.trackTime('B2',dt*1000);F.addTime(dt*1000,'B2')
 }
 timer-=dt
 if(timer>0&&(c.phase!=='fight'||bossSaved)&&!battle.b.done)return
 timer=.16
 FreebuffAudioAdapterB2.manager()?.updateListener(px,pz,ang)
 if(!sarahSaved&&s.unlocked){sarahSaved=true;record('survivor.assisted',{npcId:'sarah'})}
 if(!piperSaved&&p.phase==='safe'){
  piperSaved=true;A.b2Rescue({freed:true,completed:true});record('survivor.assisted',{npcId:'piper'})
 }
 if(!briefed&&B2BriefingRuntime.audit?.().state?.completed)briefed=true
 objective()
 if(battle.b.done&&battle.b.card&&battle.b.landed&&battle.b.hp===0){
  finished=true;window.reportOpen=true;resetSticks();A.freezeRun('B2');setTimeout(report,450);return
 }
 if(b2Locked()||guard.cinematic||B2BriefingRuntime.locked()||signReading||activeTerminal!==null||pendingUse||guard.reloading)return
 const boss=c.phase==='fight'
 if(boss&&(bossSaved||battle.b.hp!==800))return
 if(!boss&&!['sealed','waiting'].includes(c.phase))return
 if(!boss&&state.all.some(a=>a.hp&&Math.hypot(a.x-px*CELL,a.z-pz*CELL)<3.5))return
 if(['rising','falling'].includes(guard.patient)||!['safe','bound'].includes(p.phase))return
 if(guard.patient==='hostile'&&Math.hypot(api.captureGuard().x-px*CELL,api.captureGuard().z-pz*CELL)<6)return
 const sig=checkpointSignature(boss)
 if(sig===stamp)return
 const label=boss?'Cargo lift':mask===3?'Research chamber':mask?'Interlock released':briefed?'Medical wing':guard.picked?'Security checkpoint':'Arrival'
 checkpoint(label,sig,boss)
}
function report(){
 const stats=F.engine.commit()
 const result={kind:'completion',reportId:'B2-'+stats.runId,sublevel:'B2',status:'COMPLETE',sublevelTitle:'Medical Intake / Triage',next:{id:'B3',title:'Access granted'},actionLabel:'Return to title',stats,commendations:[]}
 A.prepareReport(result)
 F.engine.recordCompletion('B2',stats,result,result.achievements.filter(a=>a.earned).map(a=>a.id))
 F.report.show(result,{onContinue(){F.report.hide(true);page.returnToMainMenu()}})
}
window.WingCampaign={ready,capture,activate(){
 if(live)return
 live=true;resetSticks();window.focus()
 if(!restore||restore.checkpointId==='b2-entry'){
  const doors=levelDoors.find(d=>d.kind==='elevator')
  if(doors)setTimeout(()=>{doors.target=1},180)
 }
}}
})()
