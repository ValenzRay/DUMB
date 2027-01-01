/* FB-008 B2 combat bridge v2 — load-time integration for the save system.
 * Runs the approved file frank_hud_v81_checkpoint_bridge.js unchanged and
 * appends one documented hook (window.FrankHUDB2State) inside the same
 * closure. Nothing else is edited. Load this file INSTEAD of
 * frank_hud_v81_checkpoint_bridge.js in the FB-008 playtest launcher, in the
 * same position of the prepare list.
 * Same-realm synchronous XHR to the local approved file; if the file cannot be
 * read the loader throws so the launcher reports a load error.
 * Hook API:
 *   FrankHUDB2State.version            -> 1
 *   FrankHUDB2State.capture()          -> serializable combat/inventory state
 *   FrankHUDB2State.restore(state)     -> applies state, redraws HUD; true/false
 * See FB-008_SAVE_SYSTEM.md. */
(function(){
'use strict';
if(window.FrankHUDB2State)return;
const SRC='frank_hud_v81_checkpoint_bridge.js';
let xhr;
try{xhr=new XMLHttpRequest();xhr.open('GET',SRC,false);xhr.send(null);}catch(e){throw Error('FB-008 bridge v2: cannot read '+SRC+': '+e.message);}
if(xhr.status!==200&&xhr.status!==0)throw Error('FB-008 bridge v2: '+SRC+' returned HTTP '+xhr.status);
const code=xhr.responseText;
const end=code.lastIndexOf('})();');
if(end<0)throw Error('FB-008 bridge v2: unexpected bridge source');
const hook=`
// FB-008 save hook (added by frank_hud_v81_checkpoint_bridge_v2.js).
// Reads and writes only persistent combat/inventory state. Transient values
// (reload animation, shot/punch timers, cutscene, hit marks) are cleared or
// reset, never saved. Armor is not implemented in B2 (see the B2 save adapter).
window.FrankHUDB2State={
  version:1,
  capture:function(){
    return {
      health:health,loaded:rounds,reserve:reserve,patientHits:patientHits,
      weapon:{owned:picked?['pistol']:[],equipped:(picked&&armed)?'pistol':'unarmed'},
      patient:{x:patient.x,z:patient.z,yaw:patient.yaw,tilt:patient.tilt,hp:patient.hp,state:patient.state}
    };
  },
  restore:function(s){
    if(!s||typeof s!=='object')return false;
    cut=null;cutVisibility(false);riseSerial++;if(riseNode){try{riseNode.stop()}catch(e){}}
    cancelReloadAudio();reloading=releaseOn=magAnimating=emptySelected=false;
    reloadAt=0;shotAt=-Infinity;punchAt=-Infinity;punchSide=0;fxActive=true;drawShot(-1);
    hitMarks.clear();
    picked=!!(s.weapon&&Array.isArray(s.weapon.owned)&&s.weapon.owned.indexOf('pistol')>=0);
    armed=picked&&!!(s.weapon&&s.weapon.equipped==='pistol');
    rounds=clamp(Math.round(Number(s.loaded)||0),0,15);
    reserve=clamp(Math.round(Number(s.reserve)||0),0,30);
    health=clamp(Number.isFinite(Number(s.health))?Math.round(Number(s.health)):100,0,100);
    patientHits=Math.max(0,Math.round(Number(s.patientHits)||0));
    var p=s.patient;
    if(p&&['dormant','hostile','dead'].indexOf(p.state)>=0){
      var hp=clamp(Number(p.hp)||0,0,100),st=p.state;
      if(st!=='dead'&&hp<=0)st='dead';
      if(st==='dead')hp=0;
      patient.x=Number.isFinite(Number(p.x))?Number(p.x):patient.x;
      patient.z=Number.isFinite(Number(p.z))?Number(p.z):patient.z;
      patient.yaw=Number.isFinite(Number(p.yaw))?Number(p.yaw):patient.yaw;
      patient.tilt=Number.isFinite(Number(p.tilt))?Number(p.tilt):patient.tilt;
      patient.hp=hp;patient.state=st;patient.at=0;patient.lastAttack=0;patient.hitAt=0;patient.fromTilt=0;
    }
    noticeAt=0;if(notice)notice.style.display='none';
    hud();render();return true;
  }
};
`;
(0,eval)(code.slice(0,end)+hook+code.slice(end));
if(!window.FrankHUDB2State)throw Error('FB-008 bridge v2: state hook missing after load');
})();
