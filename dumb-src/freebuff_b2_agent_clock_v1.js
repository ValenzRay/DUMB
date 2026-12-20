/* FB-011C B2 gameplay/render clock alignment v1.
 *
 * Runs INSIDE the B2 gameplay window after freebuff_b2_agent_v1.js (which
 * creates the approved FB-009 pause controller) and before the B2 objective
 * HUD / Agent Interface v2 extension.
 *
 * Root cause fixed here: the approved FB-009 pause controller freezes
 * performance.now() while the Agent Interface is open and subtracts paused
 * time after resume. The approved B2 V8 HUD (frank_hud_v81_shared.js) and the
 * reload animation (frank_hud_v81_checkpoint_bridge.js) advance events from
 * raw requestAnimationFrame timestamps, while firing/reload state is stamped
 * with performance.now(). After one pause of at least 290 ms, a new shot or
 * reload timestamp is behind the raw rAF timestamp by the paused duration:
 * the HUD immediately treats the fade/fire action as expired, so recoil,
 * muzzle flash and the reload animation do not draw, even though gunfire
 * audio, enemy damage and ammunition accounting still work.
 *
 * This applies the same clock alignment already used by the approved FB-011A
 * B1 agent v2 (freebuff_b1_agent_v2.js alignRafClock): every rAF callback gets
 * pause.clock(), the same clock performance.now() returns. The pause queue
 * still stops and resumes the gameplay loop; only the timestamp value changes.
 * No weapon art, animation data, audio, damage, ammo or reload rule is changed.
 *
 * API (window.FreebuffB2AgentClock): version, aligned, wrapperInstalled,
 *   gameplayNow(), realNow(), status().
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB2AgentClock&&win.FreebuffB2AgentClock.version>=1)return;
var host=win.FreebuffAgentHost;
var pause=host&&host.pause;
if(!pause||typeof pause.clock!=='function'||typeof pause.realNow!=='function'){
  throw Error('FB-011C B2 clock alignment: B2 Agent pause controller is unavailable');
}
var lastError=null,wrapperInstalled=false;
(function alignRafClock(){
  try{
    var raf=win.requestAnimationFrame;
    if(typeof raf!=='function')return;
    if(raf.__fb011cB2Clock){
      wrapperInstalled=true;
      return;
    }
    var wrapped=function(cb){
      if(typeof cb!=='function')return raf.call(win,cb);
      return raf.call(win,function(){return cb(pause.clock());});
    };
    wrapped.__fb011cB2Clock=true;
    win.requestAnimationFrame=wrapped;
    wrapperInstalled=true;
  }catch(e){lastError='raf-clock: '+String(e&&e.message||e);}
})();
win.FreebuffB2AgentClock={
  version:1,
  aligned:wrapperInstalled&&!lastError,
  wrapperInstalled:wrapperInstalled,
  gameplayNow:function(){return pause.clock();},
  realNow:function(){return pause.realNow();},
  lastError:function(){return lastError;},
  status:function(){
    return {version:1,aligned:wrapperInstalled&&!lastError,wrapperInstalled:wrapperInstalled,
      gameplayNow:Math.round(pause.clock()*100)/100,realNow:Math.round(pause.realNow()*100)/100,
      pause:pause.status?pause.status():null,lastError:lastError};
  }
};
})();
