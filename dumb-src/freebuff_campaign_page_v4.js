/* FB-011C campaign launcher extension v4.
 * Loaded by playtest_freebuff_campaign_v4.html immediately after the approved
 * FB-011B launcher logic (freebuff_campaign_page_v3.js). The FB-011B launcher
 * and all approved FB-011B arrival/objective behavior remain unchanged.
 *
 * FB-011C adds one targeted correction: when the B2 stage iframe is created,
 * load freebuff_b2_agent_clock_v1.js into it as soon as the approved B2 Agent
 * host exists. That script aligns B2 requestAnimationFrame timestamps with the
 * FB-009 pause controller's gameplay clock, restoring the approved V8 firing
 * animation, recoil, muzzle flash and reload animation after the Agent
 * Interface has been opened. No weapon art, animation, audio, damage, ammo,
 * reload or checkpoint rule is changed here.
 */
(function(){
'use strict';
if(window.FreebuffCampaignPageV4&&window.FreebuffCampaignPageV4.version>=4)return;
var stage=document.getElementById('stage');
var bootCount=0,lastError=null;

function isB2Window(w){
  try{return !!(w&&/playtest_b2_scientist_v81_scene\.html/.test(w.location.pathname||''));}catch(e){return false;}
}

function bootClock(w){
  if(!w||w.__fb011cClockBoot)return;
  w.__fb011cClockBoot=true;
  bootCount++;
  var loading=false,ticks=0;
  var timer=w.setInterval(function(){
    try{
      if(w.FreebuffB2AgentClock&&w.FreebuffB2AgentClock.aligned){w.clearInterval(timer);timer=0;return;}
      if(++ticks>6000){w.clearInterval(timer);timer=0;lastError='B2 clock alignment wait timed out';return;}
      if(loading)return;
      if(!w.FreebuffAgentHost||!w.FreebuffAgentHost.pause)return;
      loading=true;
      var d=w.document;
      var s=d.createElement('script');
      s.src=new URL('freebuff_b2_agent_clock_v1.js',location.href).href;
      s.onload=function(){
        loading=false;
        if(w.FreebuffB2AgentClock&&w.FreebuffB2AgentClock.aligned){if(timer){w.clearInterval(timer);timer=0;}}
      };
      s.onerror=function(){loading=false;lastError='Unable to load freebuff_b2_agent_clock_v1.js';};
      (d.head||d.body||d.documentElement).appendChild(s);
    }catch(e){loading=false;lastError=String(e&&e.message||e);}
  },5);
}

if(stage){
  stage.addEventListener('load',function(){
    try{var w=stage.contentWindow;if(isB2Window(w))bootClock(w);}catch(e){lastError=String(e&&e.message||e);}
  });
}

if(window.FreebuffCampaignPage){
  window.FreebuffCampaignPage.version=4;
}
window.FreebuffCampaignPageV4={
  version:4,
  status:function(){return {version:4,bootCount:bootCount,lastError:lastError,page:window.FreebuffCampaignPage?window.FreebuffCampaignPage.status():null};},
  bootClock:bootClock
};
})();
