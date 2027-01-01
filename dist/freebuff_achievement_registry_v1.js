/* FB-014 provisional achievement registry v1 (D.U.M.B.).
 *
 * PROVISIONAL SET ONLY - titles, descriptions and unlock conditions are
 * subject to Ray's creative approval. Every condition uses an authoritative
 * gameplay event emitted by the FB-014 adapters; none unlocks from room load,
 * elapsed time or synthetic data.
 *
 *   the-descent     sublevel.completed (B1 -> B2)   report-only commendation
 *   field-research  terminal.accessed (research)     notification
 *   eyes-open       b1.clue.code-found (B1)          notification
 *   first-contact   hostile.defeated (player-combat) notification
 *
 * Future definitions may add hidden, sublevels, difficulties, progress and
 * notify:false (see freebuff_achievement_engine_v1.js header).
 */
(function(){
'use strict';
if(window.FreebuffAchievementRegistry&&window.FreebuffAchievementRegistry.version>=1)return;
window.FreebuffAchievementRegistry={
  version:1,
  fb:'FB-014',
  provisional:true,
  definitions:[
    {id:'the-descent',title:'THE DESCENT',category:'campaign-progression',hidden:false,notify:false,provisional:true,
      description:'Successfully complete B1 and begin the descent toward B2.',
      condition:function(ev){return ev.type==='sublevel.completed'&&ev.sublevel==='B1'&&ev.to==='B2';}},
    {id:'field-research',title:'FIELD RESEARCH',category:'exploration',hidden:false,notify:true,provisional:true,
      description:'Access an actual research terminal.',
      condition:function(ev){return ev.type==='terminal.accessed'&&ev.category==='research'&&typeof ev.terminalId==='string'&&ev.terminalId.length>0;}},
    {id:'eyes-open',title:'EYES OPEN',category:'exploration',hidden:false,notify:true,provisional:true,
      description:'Discover the B1 elevator access code through its intended environmental clue.',
      condition:function(ev){return ev.type==='b1.clue.code-found'&&ev.sublevel==='B1';}},
    {id:'first-contact',title:'FIRST CONTACT',category:'combat',hidden:false,notify:true,provisional:true,
      description:'Defeat the first hostile entity through ordinary player-controlled combat.',
      condition:function(ev){return ev.type==='hostile.defeated'&&ev.source==='player-combat'&&ev.creditPlayer!==false&&ev.scripted!==true&&typeof ev.entityId==='string'&&ev.entityId.length>0;}}
  ]
};
})();
