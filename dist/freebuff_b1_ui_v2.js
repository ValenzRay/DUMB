/* FB-011A B1 Agent Interface empty-objectives message.
 * Loads INSIDE the B1 gameplay window AFTER freebuff_agent_interface_v2.js.
 * The approved FB-010 interface keeps its own empty placeholder text; FB-011A
 * B1 requires the approved empty-state message "No active objectives." while
 * no objective has been discovered. Nothing else in the interface changes.
 */
(function(){
'use strict';
var win=window,doc=win.document;
if(win.FREEBUFF_B1_UI_V2_READY)return;
var EMPTY='No active objectives.';
function fix(){
  try{
    var list=doc.getElementById('fbagent-objlist');
    if(!list)return;
    var placeholders=list.querySelectorAll('.fbagent-objempty');
    for(var i=0;i<placeholders.length;i++){
      if(placeholders[i].textContent!==EMPTY)placeholders[i].textContent=EMPTY;
    }
  }catch(e){}
}
function install(){
  fix();
  try{
    var list=doc.getElementById('fbagent-objlist');
    if(list&&win.MutationObserver){
      new win.MutationObserver(fix).observe(list,{childList:true,subtree:true,characterData:true});
    }
  }catch(e){}
  try{
    if(win.FreebuffAgentHost&&win.FreebuffAgentHost.objectives&&typeof win.FreebuffAgentHost.objectives.on==='function'){
      win.FreebuffAgentHost.objectives.on('change',fix);
    }
  }catch(e){}
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',install);else install();
win.FREEBUFF_B1_UI_V2_READY=true;
win.FreebuffB1UiV2={version:2,emptyMessage:EMPTY,fix:fix};
})();
