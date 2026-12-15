/* Preserve native B1 interaction, combat, mirror and cutscene logic. */
(function(){
 faceArt('sign_noPunching',g=>{
 g.fillStyle='#dedfd7';g.fillRect(0,0,64,64);g.strokeStyle='#394a50';g.lineWidth=2;g.strokeRect(1,1,62,62);
 g.fillStyle='#344c59';g.fillRect(3,3,58,15);g.fillStyle='#f1f2e8';g.font='bold 11px monospace';g.textAlign='center';g.textBaseline='middle';g.fillText('NOTICE',32,11);
 g.fillStyle='#27383d';g.font='bold 10px monospace';g.fillText('NO',32,28);g.font='bold 9px monospace';g.fillText('PUNCHING',32,40);
 g.fillRect(7,48,50,1);g.font='6px monospace';g.fillText('FACILITY',32,54);g.fillText('REGULATIONS',32,60);
 });
 let reach=null,seq=0;
 window.FRANK_HUD_V8_READY=window.FrankHUDV8(now=>{
  let action=null;if(punchEvent)action={kind:'punch',at:punchEvent.now,side:punchEvent.side==='right'?1:0,token:'p'+punchEvent.now};
  else if(pendingUse){if(!reach)reach={kind:'interact',at:now,side:1,token:'i'+(++seq)};action=reach;}else reach=null;
  const restricted=document.getElementById('useButton').hasAttribute('data-v64-punch-blocked');
  return {position:[player.x*2.8,player.y*2.8,player.angle],armed:playerStatus.weapon!=='UNARMED',run:true,action,visible:baselineStarted&&!reveal&&!inspecting&&playerStatus.health>0,cancel:restricted&&action?.kind==='punch'};
 });
})();