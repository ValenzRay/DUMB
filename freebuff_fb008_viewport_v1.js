/* FB-008A viewport and rotation compatibility helper (playtest launcher).
 * Loaded only by playtest_freebuff_b2_save_v1.html, after the gate script.
 * Keeps the game iframe at the exact size of the visible page and makes the
 * landscape layout apply after a physical rotation. This handles iOS Safari,
 * where orientation events, iframe media queries and dynamic toolbars can
 * update late. It never locks or changes the device orientation.
 * Exposes window.FreebuffFb008Viewport for checks. */
(function(){
'use strict';
if(window.FreebuffFb008Viewport)return;
const f=document.getElementById('game');
if(!f)return;
let lastW=0,lastH=0,lastLandscape=null,promptStyle=null;

function pageSize(){
  const vv=window.visualViewport;
  let w=window.innerWidth||0,h=window.innerHeight||0;
  // Use the visible (visual) viewport when it is not zoomed, so browser bars
  // cannot cover the HUD or the touch controls.
  if(vv&&vv.width&&vv.height&&Math.abs((vv.scale||1)-1)<0.02){
    w=Math.min(w||vv.width,vv.width);h=Math.min(h||vv.height,vv.height);
  }
  return {w:Math.max(0,Math.floor(w)),h:Math.max(0,Math.floor(h))};
}
function isLandscape(size){return size.w>size.h;}

// The scene shows #rotate with @media(orientation:portrait). If the child
// viewport did not refresh after rotation, hide the prompt explicitly while
// the launcher itself is in landscape. Remove the override in portrait.
function applyPrompt(landscape){
  let d=null;try{d=f.contentDocument;}catch(e){}
  if(!d||!d.head)return;
  if(landscape){
    if(!promptStyle||promptStyle.ownerDocument!==d){
      promptStyle=d.createElement('style');
      promptStyle.id='fb008-viewport-style';
      promptStyle.textContent='#rotate{display:none!important}';
    }
    if(!promptStyle.parentNode)d.head.append(promptStyle);
  }else if(promptStyle&&promptStyle.parentNode){
    promptStyle.parentNode.removeChild(promptStyle);
  }
}

function nudgeChild(turned){
  let w=null;try{w=f.contentWindow;}catch(e){}
  if(!w||!w.dispatchEvent)return;
  try{w.dispatchEvent(new Event('resize'));}catch(e){}
  if(turned){try{w.dispatchEvent(new Event('orientationchange'));}catch(e){}}
}

function refit(force){
  const size=pageSize();
  if(!size.w||!size.h)return false;
  const landscape=isLandscape(size);
  const resized=size.w!==lastW||size.h!==lastH;
  const turned=landscape!==lastLandscape;
  if(resized||turned){
    lastW=size.w;lastH=size.h;
    // Pin the iframe to the measured page size. A percentage-sized iframe can
    // keep its old layout viewport after rotation in iOS Safari.
    f.style.left='0px';f.style.top='0px';f.style.right='auto';f.style.bottom='auto';
    f.style.width=size.w+'px';f.style.height=size.h+'px';
  }
  if(resized||turned||force)applyPrompt(landscape);
  lastLandscape=landscape;
  if(resized||turned||force)nudgeChild(turned);
  return resized||turned||!!force;
}

// iOS Safari can fire these events late or not at all. Repeat the refit after
// each one and poll the page size as a final guard.
function soon(){refit(false);setTimeout(()=>refit(false),60);setTimeout(()=>refit(false),180);setTimeout(()=>refit(false),400);setTimeout(()=>refit(false),800);setTimeout(()=>refit(false),1400);}
window.addEventListener('orientationchange',soon);
window.addEventListener('resize',soon);
window.addEventListener('pageshow',()=>refit(true));
if(window.visualViewport&&window.visualViewport.addEventListener)window.visualViewport.addEventListener('resize',soon);
try{const so=window.screen&&window.screen.orientation;if(so&&so.addEventListener)so.addEventListener('change',soon);}catch(e){}
try{const mq=window.matchMedia('(orientation: portrait)');const onMq=()=>soon();if(mq.addEventListener)mq.addEventListener('change',onMq);else if(mq.addListener)mq.addListener(onMq);}catch(e){}
f.addEventListener('load',()=>refit(true));
setInterval(()=>refit(false),250);
refit(true);

window.FreebuffFb008Viewport={
  version:1,
  refit:refit,
  size:pageSize,
  isLandscape:()=>isLandscape(pageSize()),
  // Test helpers.
  childSize(){try{const w=f.contentWindow;return {w:w.innerWidth,h:w.innerHeight};}catch(e){return null;}},
  promptVisible(){try{const d=f.contentDocument,el=d&&d.getElementById('rotate');if(!el)return null;const s=d.defaultView.getComputedStyle(el);return s.display!=='none';}catch(e){return null;}}
};
})();
