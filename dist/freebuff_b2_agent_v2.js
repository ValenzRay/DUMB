/* FB-010 B2 Agent Interface host adapter extension v2.
 * Loaded INSIDE the B2 gameplay window after freebuff_b2_agent_v1.js (the
 * approved FB-009 host, unchanged) and freebuff_objective_hud_v1.js, before
 * freebuff_agent_interface_v2.js.
 *
 * Adds the objective host hooks to the existing window.FreebuffAgentHost
 * object (it does not replace or duplicate the approved FB-009 host):
 *   hasObjectives()          true when the FB-010 objective engine is present
 *   defaultView()            Rookie: 'map' (approved FB-009 default)
 *                            Veteran: 'objectives' (no map exists)
 *   getObjectiveView()       discovered objectives grouped into
 *                            PRIMARY / OPTIONAL / COMPLETED for the current sublevel
 *   subscribeObjectives(fn)  re-render when objective state changes
 *   objectives               the objective engine instance
 *   objectiveHud             notification HUD controller
 * It also installs the notification HUD (freebuff_objective_hud_v1.js) and
 * tells it when to hold toasts: while the Agent Interface is open, during the
 * briefing cinematic/dialogue, the pistol pickup cutscene, document/terminal
 * reading and hidden tabs. New toasts then wait in order and appear when
 * gameplay is visible again.
 *
 * Gameplay HUD layout, pause behavior, Rookie minimap/compact MAP access and
 * the Veteran PAUSE button are owned by freebuff_b2_agent_v1.js and unchanged.
 */
(function(){
'use strict';
var win=window,doc=win.document;
var host=win.FreebuffAgentHost;
if(!host||host.objectives)return;
var O=win.FreebuffB2Objectives;
if(!O||!O.engine)return;
var engine=O.engine,SUBLEVEL=O.sublevel||'B2';

function hasObjectives(){return !!engine;}
function defaultView(){return host.hasMap()?'map':'objectives';}
function getObjectiveView(){
  try{return O.viewModel(SUBLEVEL);}catch(e){return {sublevel:SUBLEVEL,sections:[],total:0};}
}
function subscribeObjectives(fn){
  if(typeof fn!=='function')return function(){};
  return engine.on('change',fn);
}
// Toasts wait while the player is in a cinematic, dialogue or blocking read,
// or while the Agent Interface itself covers the gameplay HUD.
function notificationSuppressed(){
  try{
    if(host.isUiOpen&&host.isUiOpen())return true;
    if(doc.hidden)return true;
    var v=win.FrankHUDCheckpointView?win.FrankHUDCheckpointView():null;
    if(v&&v.cut)return true;
    var R=win.B2BriefingRuntime;
    if(R&&R.ready&&typeof R.locked==='function'&&R.locked())return true;
    if(typeof signReading!=='undefined'&&signReading)return true;
    if(typeof activeTerminal!=='undefined'&&activeTerminal!==null)return true;
    return false;
  }catch(e){return false;}
}

var hud=null;
try{
  if(win.FreebuffObjectiveHud&&typeof win.FreebuffObjectiveHud.install==='function'){
    hud=win.FreebuffObjectiveHud.install({engine:engine,win:win,isSuppressed:notificationSuppressed,displayMs:3000,fadeMs:350});
  }
}catch(e){hud=null;}

host.hasObjectives=hasObjectives;
host.defaultView=defaultView;
host.getObjectiveView=getObjectiveView;
host.subscribeObjectives=subscribeObjectives;
host.objectives=engine;
host.objectiveHud=hud;
host.isObjectiveNotificationSuppressed=notificationSuppressed;

var prevAsync=host.asyncStatus;
host.asyncStatus=function(){
  var base;
  try{base=prevAsync?prevAsync():{};}catch(e){base={};}
  if(!base||typeof base!=='object')base={};
  base.objectives=typeof O.status==='function'?O.status():null;
  base.objectiveHud=hud&&hud.status?hud.status():(win.FreebuffObjectiveHud&&win.FreebuffObjectiveHud.status?win.FreebuffObjectiveHud.status():null);
  return base;
};
win.FreebuffB2AgentV2={version:2,objectives:engine,objectiveHud:hud,notificationSuppressed:notificationSuppressed};
})();
