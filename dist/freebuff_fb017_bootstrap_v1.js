/* FB-017 early dossier hook v1 (D.U.M.B.).
 *
 * Loaded BEFORE the dossier renderer v3 and the campaign page v7 so that any
 * dossier rendered during page boot (for example the recovered report of an
 * interrupted completion) already shows the eight level achievements with
 * their permanent unlock state. It only reads the approved DUMB-PROGRESS
 * document (dumb_campaign_fb014_v1) and never unlocks or writes anything.
 * The full FB-017 page module replaces prepareReport with the live evaluator
 * as soon as it loads.
 */
(function(){
'use strict';
if(window.FreebuffFB017Hooks&&window.FreebuffFB017Hooks.version>=1)return;
var KEY='dumb_campaign_fb014_v1';
function storedUnlocked(){
  try{
    var raw=window.localStorage.getItem(KEY);
    if(!raw)return {};
    var d=JSON.parse(raw);
    return d&&d.achievements&&d.achievements.unlocked&&typeof d.achievements.unlocked==='object'?d.achievements.unlocked:{};
  }catch(e){return {};}
}
function entries(level,forceIds){
  var R=window.FreebuffFB017Registry;
  if(!R||!R.hasLevel(level))return null;
  var un=storedUnlocked(),forced=null;
  if(Array.isArray(forceIds)){forced={};forceIds.forEach(function(id){forced[id]=true;});}
  return R.layout(level).map(function(x){
    return {id:x.id,code:x.code,title:x.title,earned:forced?!!forced[x.id]:!!un[x.id]};
  });
}
window.FreebuffFB017Hooks={version:1,
  prepareReport:function(report){
    if(!report||typeof report!=='object')return report;
    if(report.achievements!==undefined)return report;
    var list=entries(report.sublevel,report.synthetic===true?(Array.isArray(report.previewEarned)?report.previewEarned:[]):null);
    if(list)report.achievements=list;
    return report;
  },
  entries:entries
};
})();
