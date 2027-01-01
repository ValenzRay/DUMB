/* FB-009 Freebuff reusable pause controller v1.
 * Sublevel-independent gameplay pause and resume for the Agent Interface.
 *
 * What it does while paused:
 *  - Holds gameplay requestAnimationFrame callbacks in a queue (the
 *    approved scene's loop reschedules itself through requestAnimationFrame,
 *    so the whole gameplay loop stops). Any rAF wrapper installed earlier
 *    (for example the approved Rookie map frame gate) stays in the chain.
 *  - Freezes performance.now() inside the gameplay window: during the pause
 *    the clock returns the pause-start value, and after resume the paused
 *    duration is subtracted. Gameplay timers that use performance.now()
 *    (combat attack and reload timers, recoveries, animations) therefore do
 *    not advance during the pause and never fire immediately on resume.
 *  - Suspends and resumes the tracked audio contexts through the audio mixer
 *    (see freebuff_agent_audio_v1.js). Web Audio currentTime stops while a
 *    context is suspended, so dialogue and audio playback resume in place.
 *  - Optionally guards named gameplay functions so one pending frame that
 *    was already scheduled before the pause cannot advance gameplay.
 *
 * It does not create checkpoints, reload the page, restart encounters or
 * change gameplay values. Closing resumes the existing state.
 *
 * API: FreebuffAgentPause.create({win, audio, onPause, onResume}) -> controller
 *   controller.pause(reason) / resume() / isPaused() / status()
 *   controller.wrap(win, name, pausedReturnValue)   guard a window function
 *   controller.guard(fn, pausedReturnValue)         wrap any function
 *   controller.realNow()                            unfrozen clock (tests/UI)
 *   controller.clock()                              gameplay clock
 */
(function(root){
'use strict';
if(root.FreebuffAgentPause)return;

function createController(opts){
  opts=opts||{};
  var win=opts.win||root,audio=opts.audio||null,onPause=opts.onPause||null,onResume=opts.onResume||null;
  var perf=win.performance||null;
  var realNow=perf&&typeof perf.now==='function'?perf.now.bind(perf):function(){return Date.now();};
  var prevRAF=typeof win.requestAnimationFrame==='function'?win.requestAnimationFrame.bind(win):null;
  var paused=false,pauseStartReal=0,pausedTotal=0,queue=[],clockInstalled=false,reason=null,pauseCount=0,resumeCount=0;
  var lastPauseError=null;

  function clock(){var t=realNow();return paused?pauseStartReal-pausedTotal:t-pausedTotal;}
  if(perf&&!clockInstalled){
    clockInstalled=true;
    try{
      var desc=Object.getOwnPropertyDescriptor(perf,'now');
      if(!desc||desc.configurable!==false){
        perf.now=function(){return clock();};
        if(perf.now()!==clock())throw Error('assign failed');
      }else throw Error('now not writable');
    }catch(e){
      try{Object.defineProperty(perf,'now',{value:function(){return clock();},configurable:true,writable:true});}catch(e2){try{win.performance=Object.create(perf,{now:{value:function(){return clock();}}});}catch(e3){lastPauseError='clock: '+e.message;}}
    }
  }
  function gatedRAF(cb){
    if(paused){queue.push(cb);return -100000-queue.length;}
    return prevRAF?prevRAF(cb):(setTimeout(function(){cb(realNow());},16));
  }
  if(prevRAF){
    try{win.requestAnimationFrame=gatedRAF;}catch(e){lastPauseError='raf: '+e.message;}
  }

  function pause(r){
    if(paused)return false;
    reason=r||'interface';
    pauseStartReal=realNow();
    paused=true;pauseCount++;
    if(audio&&typeof audio.suspendAll==='function'){try{audio.suspendAll();}catch(e){lastPauseError='audio-suspend: '+e.message;}}
    if(typeof onPause==='function'){try{onPause(reason);}catch(e){lastPauseError='onPause: '+e.message;}}
    return true;
  }
  function resume(){
    if(!paused)return false;
    var held=realNow()-pauseStartReal;
    if(held<0)held=0;
    pausedTotal+=held;
    paused=false;reason=null;resumeCount++;
    if(audio&&typeof audio.resumeAll==='function'){try{audio.resumeAll();}catch(e){lastPauseError='audio-resume: '+e.message;}}
    if(typeof onResume==='function'){try{onResume();}catch(e){lastPauseError='onResume: '+e.message;}}
    var list=queue.splice(0);
    for(var i=0;i<list.length;i++){
      var cb=list[i];
      try{if(prevRAF)prevRAF(cb);else setTimeout(function(){cb(realNow());},0);}catch(e){}
    }
    return true;
  }
  function guard(fn,pausedReturn){
    if(typeof fn!=='function')return fn;
    return function(){
      if(paused)return pausedReturn===undefined?false:pausedReturn;
      return fn.apply(this,arguments);
    };
  }
  function wrap(target,name,pausedReturn){
    if(!target||typeof target[name]!=='function')return false;
    target[name]=guard(target[name],pausedReturn===undefined?false:pausedReturn);
    return true;
  }
  function status(){
    return {
      version:1,paused:paused,reason:reason,queued:queue.length,
      pausedTotal:Math.round(pausedTotal),pauseCount:pauseCount,resumeCount:resumeCount,
      clockInstalled:clockInstalled,lastError:lastPauseError,
      clockNow:Math.round(clock()*100)/100,realNow:Math.round(realNow()*100)/100
    };
  }
  return {version:1,pause:pause,resume:resume,isPaused:function(){return paused;},guard:guard,wrap:wrap,
    realNow:function(){return realNow();},clock:clock,status:status,
    get clockInstalled(){return clockInstalled;}};
}

root.FreebuffAgentPause={version:1,create:createController};
if(typeof module!=='undefined'&&module.exports)module.exports=root.FreebuffAgentPause;
})(typeof window!=='undefined'?window:globalThis);
