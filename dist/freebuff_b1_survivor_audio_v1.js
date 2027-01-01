/* FB-011A B1 survivor dialogue audio preload v1.
 * The approved B1 scene loads the six bundled survivor recordings only after
 * its development tape panel's "load clips" button is pressed. The approved
 * campaign front-end starts B1 directly (DUMB_GAME.start -> attachTape hides
 * the tape panel), so those recordings were never fetched/decoded and the
 * approved dialogue played without its original voice audio. This script
 * invokes the same approved preload handler (#npcAudioLoad click ->
 * SurvivorVoice's own preload -> audio/MNT_01.mp3 ... SEC_02.mp3 decode). It
 * waits for the approved tapeContext to exist so it never creates a second
 * audio context, and it only uses the approved assets and audio path.
 * No dialogue, recording, timing or narrative is changed.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FreebuffB1SurvivorAudio)return;
var attempts=0,loadedAt=0,lastError=null,timer=null;
function countReady(){
  try{var el=doc.getElementById('npcAudioStatus');var m=el&&/^(\d+)\s*\/\s*6\b/.exec(String(el.textContent||''));return m?Number(m[1]):0;}catch(e){return 0;}
}
function isReady(){return countReady()>=6;}
function attempt(){
  try{
    if(isReady()){loadedAt=loadedAt||Date.now();return true;}
    if(typeof tapeContext==='undefined'||!tapeContext)return false;
    var btn=doc.getElementById('npcAudioLoad');
    if(!btn)return false;
    if(attempts>=6)return false;
    attempts++;
    btn.click();
    return true;
  }catch(e){lastError=String(e&&e.message||e);return false;}
}
function tick(){
  if(isReady()){loadedAt=loadedAt||Date.now();if(timer){clearInterval(timer);timer=null;}return;}
  if(!attempt())return;
}
function start(){
  attempt();
  if(!timer)timer=setInterval(tick,600);
  var tries=0,fast=setInterval(function(){
    if(isReady()){loadedAt=loadedAt||Date.now();clearInterval(fast);if(timer){clearInterval(timer);timer=null;}return;}
    if(++tries>40)clearInterval(fast);
  },250);
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start);else start();
win.FreebuffB1SurvivorAudio={
  version:1,
  status:function(){return {version:1,decoded:countReady(),ready:isReady(),attempts:attempts,loadedAt:loadedAt,lastError:lastError};},
  trigger:attempt
};
})();
