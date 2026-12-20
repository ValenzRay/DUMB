/* FB-011D campaign launcher extension v5.
 * Loaded by playtest_freebuff_campaign_v5.html after the approved FB-011B
 * launcher (freebuff_campaign_page_v3.js) and the FB-011C clock extension
 * (freebuff_campaign_page_v4.js). FB-011B arrival/objective behavior and the
 * FB-011C pause-clock correction remain unchanged.
 *
 * FB-011D adds one targeted correction: after the FB-011C clock alignment is
 * ready inside each B2 stage iframe, load freebuff_b2_weapon_consistency_v1.js
 * into that window. It makes the approved V8 firing animation, recoil and
 * muzzle flash start at the first rendered HUD frame of each shot, so a
 * synchronous patient-hit world render cannot skip the approved presentation.
 * No weapon art, animation data, audio, damage, ammo, reload or checkpoint
 * logic is changed here.
 */
(function(){
'use strict';
if(window.FreebuffCampaignPageV5&&window.FreebuffCampaignPageV5.version>=5)return;
var stage=document.getElementById('stage');
var bootCount=0,lastError=null;

function isB2Window(w){
  try{return !!(w&&/playtest_b2_scientist_v81_scene\.html/.test(w.location.pathname||''));}catch(e){return false;}
}

function bootConsistency(w){
  if(!w||w.__fb011dConsistencyBoot)return;
  w.__fb011dConsistencyBoot=true;
  bootCount++;
  var loading=false,ticks=0;
  var timer=w.setInterval(function(){
    try{
      if(w.FreebuffB2WeaponConsistency&&w.FreebuffB2WeaponConsistency.ready){w.clearInterval(timer);timer=0;return;}
      if(++ticks>6000){w.clearInterval(timer);timer=0;lastError='B2 weapon consistency wait timed out';return;}
      if(loading)return;
      if(!(w.FreebuffB2AgentClock&&w.FreebuffB2AgentClock.aligned))return;
      loading=true;
      var d=w.document;
      var s=d.createElement('script');
      s.src=new URL('freebuff_b2_weapon_consistency_v1.js',location.href).href;
      s.onload=function(){
        loading=false;
        if(w.FreebuffB2WeaponConsistency&&w.FreebuffB2WeaponConsistency.ready){if(timer){w.clearInterval(timer);timer=0;}}
      };
      s.onerror=function(){loading=false;lastError='Unable to load freebuff_b2_weapon_consistency_v1.js';};
      (d.head||d.body||d.documentElement).appendChild(s);
    }catch(e){loading=false;lastError=String(e&&e.message||e);}
  },5);
}

if(stage){
  stage.addEventListener('load',function(){
    try{var w=stage.contentWindow;if(isB2Window(w))bootConsistency(w);}catch(e){lastError=String(e&&e.message||e);}
  });
}

if(window.FreebuffCampaignPage){
  window.FreebuffCampaignPage.version=5;
}
window.FreebuffCampaignPageV5={
  version:5,
  status:function(){return {version:5,bootCount:bootCount,lastError:lastError,page:window.FreebuffCampaignPage?window.FreebuffCampaignPage.status():null};},
  bootConsistency:bootConsistency
};
})();
