(function(){let reach=null,seq=0;window.FRANK_HUD_V8_READY=window.FrankHUDV8(now=>{
 const s=window.FrankHUDCheckpointView();let action=null;
 if(s.reloading)action={kind:'reload',at:s.releaseAt,token:'r'+s.releaseAt};
 else if(Number.isFinite(s.shotAt)&&now-s.shotAt<290)action={kind:'fire',at:s.shotAt,token:'f'+s.shotAt};
 else if(!s.armed&&Number.isFinite(s.punchAt)&&now-s.punchAt<550)action={kind:'punch',at:s.punchAt,side:s.punchSide,token:'p'+s.punchAt};
 else if(pendingUse){if(!reach)reach={kind:'interact',at:now,side:1,token:'i'+(++seq)};action=reach;}else reach=null;
 const cuff=window.B2V5?.piper?.reach;if(cuff)action=cuff;return {cinematic:s.cinematic,down:s.down,cuff,position:[px*CELL,pz*CELL,ang],armed:s.armed,run:true,action,dialogue:false,visible:window.B2BriefingRuntime.ready&&(!s.cut||!!cuff)&&s.health>0,flash:!s.reloading&&now-s.shotAt>=0&&now-s.shotAt<65};
 });})();