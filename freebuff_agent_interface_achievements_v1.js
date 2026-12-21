/* FB-014 Agent Interface achievements child adapter.
 *
 * Runs inside the B1/B2 gameplay window AFTER freebuff_agent_interface_v2.js.
 * It extends the floor host adapter with the optional FB-014 achievement hooks
 * (hasAchievements / getAchievementView / subscribeAchievements) and asks the
 * approved interface v2 (guarded optional extension) to add the ACHIEVEMENTS
 * tab. The viewed data comes from the parent page's registry and FB-014
 * progress store; hidden locked records are masked by the parent before they
 * reach this window. No gameplay state is changed here.
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffFB014Achievements&&win.FreebuffFB014Achievements.version>=1)return;
var VERSION=1;
var listeners=[];
function parentApi(){
  try{return win.top&&win.top.FreebuffFB014?win.top.FreebuffFB014:null;}catch(e){return null;}
}
function emptyView(){return {total:0,unlocked:0,sections:[]};}
function getView(){
  var p=parentApi();
  if(!p||typeof p.getAchievementView!=='function')return emptyView();
  try{var v=p.getAchievementView();return v&&typeof v==='object'?v:emptyView();}catch(e){return emptyView();}
}
function fire(){
  listeners.slice().forEach(function(fn){try{fn();}catch(e){}});
}
function enable(){
  try{
    if(win.FreebuffAgentInterface&&typeof win.FreebuffAgentInterface.enableAchievementsTab==='function'){
      return win.FreebuffAgentInterface.enableAchievementsTab();
    }
  }catch(e){}
  return false;
}
var host=win.FreebuffAgentHost;
if(host){
  if(typeof host.hasAchievements!=='function')host.hasAchievements=function(){return true;};
  if(typeof host.getAchievementView!=='function')host.getAchievementView=getView;
  if(typeof host.subscribeAchievements!=='function'){
    host.subscribeAchievements=function(fn){
      if(typeof fn!=='function')return function(){};
      listeners.push(fn);
      return function(){var i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);};
    };
  }
}
enable();

win.FreebuffFB014Achievements={version:VERSION,
  enable:enable,
  refresh:function(){
    enable();
    try{if(win.FreebuffAgentInterface&&typeof win.FreebuffAgentInterface.refreshAchievements==='function')win.FreebuffAgentInterface.refreshAchievements();}catch(e){}
    fire();
  },
  status:function(){
    var I=win.FreebuffAgentInterface;
    return {version:VERSION,hostHooked:!!(host&&typeof host.hasAchievements==='function'&&host.hasAchievements()),
      tabEnabled:!!(I&&typeof I.hasAchievementsTab==='function'&&I.hasAchievementsTab()),
      interfaceStatus:I&&typeof I.status==='function'?I.status():null};
  }};
})();
