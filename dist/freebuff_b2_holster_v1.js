(function(){
  if(window.FREEBUFF_B2_HOLSTER_READY)return;
  /* FB-003: visual-only holster for the B2 scientist encounter.
     The real weapon state stays in the checkpoint bridge. This patch only
     changes the V8 hand presentation and blocks reload input during lock. */
  const B=window.B2BriefingRuntime,origView=window.FrankHUDCheckpointView;
  if(!B||typeof origView!=='function')throw Error('FB-003 holster: missing runtime or HUD view');
  const LOWER_MS=420,RESTORE_MS=300;
  let phase='idle',priorArmed=false,lowerStart=0,restoreStart=0,holstered=false,lockedPrev=false,canvas=null,slide=0,lastStage='',lastAuditAt=-Infinity;
  const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
  function getCanvas(){if(!canvas||!canvas.isConnected)canvas=document.querySelector('canvas[data-frank-hud-v8]');return canvas}
  function setSlide(p){slide=p;const c=getCanvas();if(c)c.style.transform=p>.0001?'translateY('+(p*100).toFixed(2)+'%)':''}
  function clearState(){phase='idle';priorArmed=false;holstered=false;lockedPrev=false;lowerStart=0;restoreStart=0;lastStage='';lastAuditAt=-Infinity;setSlide(0)}
  function startHolster(now,armed){priorArmed=!!armed;holstered=true;if(priorArmed){phase='lowering';lowerStart=now;setSlide(0)}else{phase='hidden';setSlide(0)}}
  function onUnlock(now){if(holstered){if(priorArmed){phase='restoring';restoreStart=now}else phase='idle';holstered=false}else phase='idle';setSlide(0)}
  function view(){
    const s=origView(),now=performance.now(),locked=!!(B&&typeof B.locked==='function'&&B.locked());
    let visualArmed=s.armed,suppressAction=false;
    if(locked){
      if(!lockedPrev){lockedPrev=true;if(phase!=='idle'){phase='idle';holstered=false;setSlide(0)}}
      if(!holstered){
        if(now-lastAuditAt>=50){
          lastAuditAt=now;let stage='';
          try{const a=B.audit&&B.audit();stage=a&&a.guide?a.guide.stage:''}catch(e){}
          lastStage=stage;
        }
        if(lastStage==='wave')startHolster(now,s.armed);
      }
      if(phase==='lowering'){
        const u=Math.min(1,(now-lowerStart)/LOWER_MS);
        setSlide(ease(u));visualArmed=true;suppressAction=true;
        if(u>=1){phase='hidden';setSlide(0);visualArmed=false}
      }else if(phase==='hidden'){
        setSlide(0);visualArmed=false;suppressAction=true;
      }else{
        setSlide(0);visualArmed=s.armed;
      }
    }else{
      if(lockedPrev){lockedPrev=false;onUnlock(now)}
      if(phase==='restoring'){
        visualArmed=priorArmed&&s.armed;
        if(now-restoreStart>=RESTORE_MS){phase='idle';priorArmed=false}
      }else{
        visualArmed=s.armed;
      }
    }
    const v=Object.assign({},s,{armed:visualArmed});
    if(suppressAction){v.shotAt=-Infinity;v.punchAt=-Infinity;v.reloading=false;v.releaseAt=-Infinity}
    return v;
  }
  window.FrankHUDCheckpointView=view;
  /* Block reload input from lock through release. The bridge already blocks
     combat, switching and interaction attacks while locked. */
  function isReloadTarget(t){return !!(t&&(t.id==='inv0'||(t.closest&&t.closest('#inv0'))))}
  function blockReload(e){
    if(!B||typeof B.locked!=='function'||!B.locked())return;
    if(e.type==='keydown'){
      if(e.key.toLowerCase()==='r'||(isReloadTarget(e.target)&&(e.key==='Enter'||e.key===' '))){e.preventDefault();e.stopImmediatePropagation()}
      return;
    }
    if(isReloadTarget(e.target)){e.preventDefault();e.stopImmediatePropagation()}
  }
  for(const ev of ['keydown','pointerdown','touchstart','click'])window.addEventListener(ev,blockReload,true);
  const origReset=window.checkpointReset;
  if(typeof origReset==='function')window.checkpointReset=function(){clearState();return origReset.apply(this,arguments)};
  window.addEventListener('pagehide',clearState);
  window.freebuffHolsterStatus=()=>({phase,priorArmed,holstered,lockedPrev,slide,lastStage,locked:!!(B&&B.locked&&B.locked()),visualArmed:phase==='lowering'?true:phase==='hidden'?false:phase==='restoring'?priorArmed:undefined,canvasTransform:getCanvas()?.style.transform||''});
  window.FREEBUFF_B2_HOLSTER_READY=true;
})();
