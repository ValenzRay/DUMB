/* FB-011D B2 pistol firing consistency v1.
 *
 * Runs INSIDE the B2 gameplay window after the approved V8 HUD, the B2 Agent
 * host, and the FB-011C clock alignment are ready.
 *
 * Confirmed cause: a hit on the security patient calls the approved bridge's
 * synchronous render() inside shoot(). That world render blocks the main
 * thread for roughly 80-120 ms in software rendering and longer on a phone.
 * The approved V8 HUD uses elapsed wall-clock time from shotAt for its
 * muzzle-flash window (0-65 ms) and firing/recoil window (0-290 ms). When the
 * first HUD frame after a hit arrives after 65 ms, the approved flash is
 * skipped; if the frame delay reaches 290 ms, the recoil/firing action is
 * skipped completely even though audio, ammo and damage were applied. A wall
 * or empty-space miss does not call render() inside shoot(), so its first HUD
 * frame arrives promptly and the same approved presentation works.
 *
 * Correction: keep the approved assets, curves, timings, shot event, audio,
 * ammo, damage and reload logic unchanged. The approved HUD animation/recoil
 * and muzzle flash now start from the first rendered HUD frame that observes
 * a new shot, instead of being discarded because a slow render delayed that
 * frame past the wall-clock window. The approved V8 HUD sample curves and
 * 290 ms recoil / 65 ms flash / 900 ms reload durations remain exactly as
 * approved. No event is duplicated and no weapon rule is changed.
 *
 * API (window.FreebuffB2WeaponConsistency): version, ready, status().
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB2WeaponConsistency&&win.FreebuffB2WeaponConsistency.version>=1)return;
var origView=win.FrankHUDCheckpointView;
if(typeof origView!=='function')throw Error('FB-011D weapon consistency: HUD checkpoint view is unavailable');
if(typeof win.requestAnimationFrame!=='function')throw Error('FB-011D weapon consistency: requestAnimationFrame is unavailable');
var clock=win.FreebuffB2AgentClock||null;
var lastRawShotAt=null,presentShotAt=-Infinity,frameNow=null,seenShots=0,lastError=null;

// Track the aligned timestamp of the rAF callback currently being dispatched.
// The approved HUD's read() is called inside its rAF frame; using that exact
// frame timestamp guarantees now - shotAt is 0 on the first visible frame.
(function wrapFrameTimestamp(){
  try{
    var prevRaf=win.requestAnimationFrame;
    if(prevRaf&&prevRaf.__fb011dB2WeaponConsistency)return;
    var wrapped=function(cb){
      if(typeof cb!=='function')return prevRaf.call(win,cb);
      return prevRaf.call(win,function(t){
        var prev=frameNow;frameNow=t;
        try{return cb.apply(this,arguments);}finally{frameNow=prev;}
      });
    };
    wrapped.__fb011dB2WeaponConsistency=true;
    win.requestAnimationFrame=wrapped;
  }catch(e){lastError='raf: '+String(e&&e.message||e);}
})();

function view(){
  var s=origView();
  if(!s)return s;
  var raw=s.shotAt;
  if(Number.isFinite(raw)){
    if(raw!==lastRawShotAt){
      // Non-HUD callers outside an animation frame keep the raw timestamp so
      // they cannot consume the new shot before the HUD presents it.
      if(frameNow===null)return s;
      lastRawShotAt=raw;
      presentShotAt=frameNow;
      seenShots++;
    }
    if(lastRawShotAt===raw&&Number.isFinite(presentShotAt)){
      var out=Object.assign({},s);
      out.shotAt=presentShotAt;
      return out;
    }
  }
  return s;
}

win.FrankHUDCheckpointView=view;
win.FreebuffB2WeaponConsistency={
  version:1,
  ready:!lastError,
  status:function(){
    return {
      version:1,ready:!lastError,seenShots:seenShots,
      lastRawShotAt:lastRawShotAt,presentShotAt:Number.isFinite(presentShotAt)?presentShotAt:null,
      clockAligned:!!(clock&&clock.aligned),lastError:lastError
    };
  }
};
})();
