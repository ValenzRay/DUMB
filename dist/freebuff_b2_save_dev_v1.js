/* FB-008 DEVELOPMENT-ONLY controls — NOT part of the production interface.
 * Loaded only by the FB-008 demonstration playtest, after the gate script,
 * and only when the page sets window.FREEBUFF_FB008_DEV = true. A production
 * launcher must not include this file and must not set the flag.
 * Provides three labeled developer controls:
 *   SAVE CHECKPOINT (DEV)            -> adapter.saveCheckpoint('b2-dev-manual', ...)
 *   RESTART FROM CHECKPOINT (DEV)    -> restores the newest valid checkpoint
 *   CLEAR SAVE (DEV)                 -> deletes the campaign save
 * and a small status line. The bar hides while the full-screen map is open. */
(function(){
'use strict';
if(window.FREEBUFF_FB008_DEV!==true||window.FreebuffB2SaveDev)return;
const gateApi=window.FreebuffB2SaveGate;
if(!gateApi){console.warn('FB-008 dev controls: gate API missing');return;}

const css='#fb008-dev{position:fixed;z-index:40;top:max(4px,env(safe-area-inset-top,0px));left:calc(max(6px,env(safe-area-inset-left,0px)) + 146px);right:max(6px,env(safe-area-inset-right,0px));display:flex;align-items:center;gap:4px;flex-wrap:wrap;font:9px/1.15 monospace;color:#f2d89a;pointer-events:none}'
 +'#fb008-dev>*{pointer-events:auto}'
 +'#fb008-dev .tag{color:#ffb3a3;border:1px solid #b06a5a;background:rgba(44,18,13,.82);padding:4px 5px;font-weight:bold;letter-spacing:.06em}'
 +'#fb008-dev button{min-height:28px;padding:0 6px;background:rgba(42,38,24,.92);color:#f2d89a;border:1px solid #8d7f52;font:bold 9px monospace;letter-spacing:.03em;border-radius:2px;touch-action:manipulation;cursor:pointer}'
 +'#fb008-dev button:disabled{opacity:.45;cursor:default}'
 +'#fb008-dev button:active{background:#f2d89a;color:#241f10}'
 +'#fb008-dev #fb008-dev-status{flex:1 1 160px;min-width:120px;color:#f6e6bd;text-shadow:0 0 3px #000,0 0 3px #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
 +'@media (orientation:landscape) and (max-height:460px){#fb008-dev{font-size:8px;gap:3px;left:calc(max(6px,env(safe-area-inset-left,0px)) + 126px)}#fb008-dev button{min-height:26px;padding:0 5px;font-size:8px}#fb008-dev #fb008-dev-status{min-width:96px;flex-basis:110px}}';
const style=document.createElement('style');style.id='fb008-dev-style';style.textContent=css;document.head.append(style);

const bar=document.createElement('div');
bar.id='fb008-dev';bar.dataset.fb008Dev='true';bar.setAttribute('role','group');bar.setAttribute('aria-label','Development-only save controls');
bar.innerHTML='<span class="tag" title="Development-only controls, not part of the production interface">DEV ONLY</span>'
 +'<button type="button" id="fb008-dev-save" title="Write a developer checkpoint now">SAVE CHECKPOINT (DEV)</button>'
 +'<button type="button" id="fb008-dev-restart" title="Restore the newest valid checkpoint">RESTART FROM CHECKPOINT (DEV)</button>'
 +'<button type="button" id="fb008-dev-clear" title="Delete the campaign save">CLEAR SAVE (DEV)</button>'
 +'<span id="fb008-dev-status" aria-live="polite"></span>';
document.body.append(bar);
const saveBtn=bar.querySelector('#fb008-dev-save'),restartBtn=bar.querySelector('#fb008-dev-restart'),clearBtn=bar.querySelector('#fb008-dev-clear'),statusEl=bar.querySelector('#fb008-dev-status');
let message='',messageUntil=0;

function saveSummary(p){
  if(!p.exists)return 'no save';
  if(!p.valid)return 'save unreadable ('+p.reason+')';
  return p.checkpoint.id+' · '+p.checkpoint.difficulty.toUpperCase()+' · health '+Math.round(p.checkpoint.health)+'% · '+new Date(p.checkpoint.savedAt).toLocaleTimeString();
}
function say(text,ms){message=text;messageUntil=Date.now()+(ms||2600);refresh();}
function refresh(){
  let st=null;try{st=gateApi.status();}catch(e){}
  const inGame=!!(st&&st.started);
  saveBtn.disabled=!inGame||!st.adapter||!st.adapter.gameplaySafe;
  restartBtn.disabled=!inGame;
  bar.style.visibility=st&&st.mapOpen?'hidden':'';
  const p=st?st.peek:null;
  if(message&&Date.now()<messageUntil)statusEl.textContent=message;
  else if(!inGame)statusEl.textContent='at gate · '+(p?saveSummary(p):'no save');
  else{
    const a=st.adapter||{};
    statusEl.textContent='in game · '+(p?saveSummary(p):'no save')+(a.dead?' · AGENT DOWN':(a.health<=0?' · health 0':''));
  }
}
saveBtn.addEventListener('click',()=>{
  const r=gateApi.devSave();
  if(r.ok)say('SAVED: '+(r.checkpoint?r.checkpoint.label:'checkpoint')+' · '+new Date(r.checkpoint.savedAt).toLocaleTimeString());
  else say('SAVE REFUSED: '+r.reason);
});
restartBtn.addEventListener('click',()=>{
  const r=gateApi.devRestart();
  if(r.ok)say('RESTORED: '+r.checkpoint.label+' ('+new Date(r.checkpoint.savedAt).toLocaleTimeString()+')');
  else say('RESTART FAILED: '+r.reason);
});
clearBtn.addEventListener('click',()=>{
  const r=gateApi.devClear();
  say(r.removed?'SAVE CLEARED':'NO SAVE TO CLEAR');
});
setInterval(refresh,250);
refresh();

window.FreebuffB2SaveDev={version:1,refresh:refresh,bar:bar};
})();
