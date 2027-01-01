(function(){
'use strict';
var SAVE_KEY='dumb_campaign_save_v1';
var DEMO='playtest_b1_demo_fb016b_v1.html';
var B1_SCENE='dumb_b1_v81.html';
var B2_SCENE='wing/playtest_b2_security_v1_scene.html';
var SCRIPT_TIMEOUT=12000, SCENE_TIMEOUT=25000, PREP_TIMEOUT=45000, TITLE_TIMEOUT=25000, B2_READY_TIMEOUT=120000;
var stage=document.getElementById('stage'),fade=document.getElementById('fade'),gate=document.getElementById('gate');
var recovery=document.getElementById('recovery'),recoveryTitle=document.getElementById('recoveryTitle'),recoveryText=document.getElementById('recoveryText');
var recoveryRetry=document.getElementById('recoveryRetry'),recoveryTitleMenu=document.getElementById('recoveryTitleMenu'),recoveryOptions=document.getElementById('recoveryOptions');
var newGameConfirm=document.getElementById('newGameConfirm'),newGameConfirmText=document.getElementById('newGameConfirmText');
var newGameConfirmYes=document.getElementById('newGameConfirmYes'),newGameConfirmNo=document.getElementById('newGameConfirmNo');
var errorPanel=document.getElementById('errorPanel'),errorText=document.getElementById('errorText'),retryBtn=document.getElementById('retryTransition'),recoverBtn=document.getElementById('recoverCheckpoint');
var saveInfo=document.getElementById('saveInfo');

var save=FreebuffSave.createSaveEngine({key:SAVE_KEY});
var campaign=FreebuffCampaign.createCampaign({save:save});
campaign.registerSublevel('B1',{title:'Reception / Administration',playable:true,scene:B1_SCENE,checkpointId:'b1-arrival'});
campaign.registerSublevel('B2',{title:'Medical Intake / Triage',playable:true,scene:B2_SCENE,checkpointId:'b2-entry'});

var starting=false,pageMode='gate',activeGameWindow=null,transitionRunning=false,lastError='';
var titleReady=false,frontendState='',stageKind='none',demoToken=0,titleQuick=false,continueValid=false;
var pendingRecoveryRetry=null,recoveryOpen=false,continuePending=false;
var lastRecovery=null,pendingAfterOptions=null;
var listeners=[];

function emit(ev){listeners.slice().forEach(function(fn){try{fn(ev);}catch(e){}});}
function on(fn){if(typeof fn==='function')listeners.push(fn);return function(){var i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);};}
function msg(e){return String(e&&e.message||e||'unknown error');}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function waitFor(fn,ms,label){
  return new Promise(function(resolve,reject){
    var t0=Date.now();
    (function tick(){
      var v=false;try{v=fn();}catch(e){}
      if(v){resolve(v);return;}
      if(Date.now()-t0>ms){reject(Error((label||'wait')+' timed out'));return;}
      setTimeout(tick,50);
    })();
  });
}
function withTimeout(p,ms,label){
  return new Promise(function(resolve,reject){
    var done=false;
    var t=setTimeout(function(){if(done)return;done=true;reject(Error((label||'operation')+' timed out'));},ms);
    Promise.resolve(p).then(function(v){if(done)return;done=true;clearTimeout(t);resolve(v);},function(e){if(done)return;done=true;clearTimeout(t);reject(e);});
  });
}
function loadScript(d,src){
  return new Promise(function(ok,no){
    var done=false,s=d.createElement('script');
    var t=setTimeout(function(){if(done)return;done=true;try{s.remove();}catch(e){}no(Error('timed out loading '+src));},SCRIPT_TIMEOUT);
    s.src=new URL(src,location.href).href;
    s.onload=function(){if(done)return;done=true;clearTimeout(t);ok();};
    s.onerror=function(){if(done)return;done=true;clearTimeout(t);no(Error('Unable to load '+src));};
    (d.head||d.body||d.documentElement).appendChild(s);
  });
}
function sublevelLabel(id){
  if(id==='B1')return 'B1 RECEPTION / ADMINISTRATION';
  if(id==='B2')return 'B2 MEDICAL INTAKE / TRIAGE';
  return String(id||'\u2014');
}
function setFade(on){fade.style.opacity=on?'1':'0';}
function unloadStage(){try{stage.src='about:blank';}catch(e){}}

// ---- title presentation + safe-point marker --------------------------------
function sendToDemo(data){
  try{
    if(stageKind!=='demo')return;
    var w=stage.contentWindow;
    if(w&&w!==window)w.postMessage(data,location.origin);
  }catch(e){}
}
// FB-016B: pause the title front-end while OPTIONS covers it (no background rendering / title audio).
var demoPaused=false;
function pauseTitleFrontEnd(){if(demoPaused)return;if(stageKind==='demo'){sendToDemo({type:'fb016a-pause'});demoPaused=true;}}
function resumeTitleFrontEnd(){if(!demoPaused)return;demoPaused=false;sendToDemo({type:'fb016a-resume'});}
function refreshSaveState(){
  var p=null;try{p=campaign.peek();}catch(e){p=null;}
  continueValid=!!(p&&p.valid);
  if(saveInfo){
    if(p&&p.valid){var c=p.checkpoint;saveInfo.textContent='Saved progress: '+c.difficulty.toUpperCase()+' \u00b7 '+sublevelLabel(c.sublevel)+' \u00b7 '+c.label+' \u00b7 health '+Math.round(c.health)+'%';}
    else saveInfo.textContent=p&&p.exists?'Saved data is unreadable or from an unsupported version ('+p.reason+').':'No saved progress.';
  }
  sendToDemo({type:'fb016a-save-state',valid:continueValid,save:(p&&p.valid&&p.checkpoint)?{sublevel:p.checkpoint.sublevel,checkpointId:p.checkpoint.checkpointId,label:p.checkpoint.label,difficulty:p.checkpoint.difficulty,health:p.checkpoint.health,savedAt:p.checkpoint.savedAt}:null});
  emit({type:'save-state',valid:continueValid,checkpoint:(p&&p.valid)?p.checkpoint:null});
  return p;
}
function hideRecovery(){recoveryOpen=false;pendingRecoveryRetry=null;if(recovery)recovery.hidden=true;}
function showRecovery(opts){
  opts=opts||{};
  recoveryOpen=true;lastRecovery=opts;
  pendingRecoveryRetry=typeof opts.retry==='function'?opts.retry:null;
  if(recoveryTitle)recoveryTitle.textContent=opts.title||'RECOVERY';
  if(recoveryText)recoveryText.textContent=opts.text||'';
  if(recoveryRetry){recoveryRetry.textContent=opts.retryLabel||'RETRY';recoveryRetry.hidden=!pendingRecoveryRetry;}
  if(recoveryTitleMenu)recoveryTitleMenu.hidden=!opts.titleMenu;
  if(recoveryOptions)recoveryOptions.hidden=!opts.options;
  if(recovery)recovery.hidden=false;
  emit({type:'recovery',title:opts.title||'',text:opts.text||''});
}
function hideNewGameConfirm(){if(newGameConfirm)newGameConfirm.hidden=true;}

function canManage(){return pageMode==='gate'&&!starting&&!transitionRunning;}
function openOptions(){
  if(!canManage())return false;
  if(!window.FreebuffFB016CUI||typeof window.FreebuffFB016CUI.open!=='function')return false;
  var opened=window.FreebuffFB016CUI.open();
  if(opened)pauseTitleFrontEnd();
  return opened;
}

// ---- title front-end launch / return ---------------------------------------
function openTitle(opts){
  opts=opts||{};
  var quick=!!opts.quick;
  var token=++demoToken;
  titleQuick=quick;titleReady=false;frontendState='';stageKind='demo';
  pageMode='gate';starting=false;transitionRunning=false;activeGameWindow=null;lastError='';
  lastRecovery=null;pendingAfterOptions=null;demoPaused=false;
  hideRecovery();hideNewGameConfirm();if(errorPanel)errorPanel.hidden=true;
  try{campaign.resetTransition();}catch(e){}
  try{campaign.setActiveSublevel(null);}catch(e){}
  if(gate)gate.hidden=false;          // invisible safe-point marker (isSafeGate)
  setFade(true);
  // Always load a fresh front-end document. Assigning only a different hash (#title) to the same demo URL
  // would be a same-document navigation and would leave the previous demo state (menu, game, ...) in place.
  function navigate(){
    if(token===demoToken)stage.src=DEMO+(quick?'#title':'');
  }
  // Wait for the shell's own scripts before starting the first WebKit frame.
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',navigate,{once:true});
  else if(stage.getAttribute('src')?.startsWith(DEMO)){
    stage.src='about:blank';setTimeout(navigate,40);
  }else navigate();
  refreshSaveState();
  waitFor(function(){return titleReady&&token===demoToken;},TITLE_TIMEOUT,'title presentation').then(function(){
    if(token!==demoToken)return;
    setFade(false);
    refreshSaveState();
    emit({type:'title',quick:quick,state:frontendState});
  }).catch(function(e){
    if(token!==demoToken)return;
    titleReady=false;stageKind='none';setFade(false);
    showRecovery({title:'TITLE PRESENTATION UNAVAILABLE',
      text:'The D.U.M.B. title presentation could not be loaded ('+msg(e)+'). The saved campaign data is not affected.',
      retry:function(){openTitle({quick:quick});},titleMenu:false,options:false});
    emit({type:'error',message:msg(e)});
  });
}

function onStageMessage(ev){
  if(!ev||ev.origin!==location.origin)return;
  var w=null;try{w=stage.contentWindow;}catch(e){}
  if(!w||ev.source!==w)return;
  var d=ev.data||{};
  if(!d||typeof d.type!=='string'||d.type.indexOf('fb016a-')!==0)return;
  if(d.type==='fb016a-demo-ready'){
    if(stageKind!=='demo')return;
    redirectDemoFullscreen();
    titleReady=true;frontendState=d.quick?'menu':'startup';
    refreshSaveState();
    emit({type:'title-ready',quick:!!d.quick,state:frontendState});
    return;
  }
  if(d.type==='fb016a-state'){
    if(stageKind!=='demo')return;
    frontendState=String(d.state||'');
    if(typeof d.continueValid==='boolean')continueValid=d.continueValid;
    // A reloaded or restarted front-end (POWER ON / title / menu) is a safe point again.
    if((frontendState==='poweron'||frontendState==='title'||frontendState==='menu'||frontendState==='boot')&&!activeGameWindow){
      starting=false;
      if(pageMode!=='gate'){pageMode='gate';if(gate)gate.hidden=false;}
    }
    if(frontendState==='title'||frontendState==='menu')refreshSaveState();
    emit({type:'frontend-state',state:frontendState});
    return;
  }
  if(d.type==='fb016a-options'){
    if(stageKind==='demo'&&frontendState==='menu'&&canManage())openOptions();
    return;
  }
  if(d.type==='fb016a-continue'){
    if(stageKind==='demo'&&frontendState==='menu'&&canManage())continueGame();
    return;
  }
  if(d.type==='fb016a-new-game'){
    if(stageKind==='demo'&&frontendState==='menu'&&canManage())requestNewGame();
    return;
  }
  if(d.type==='fb016a-game-load'){
    // The title front-end just started loading the B1 scene frame for the chosen difficulty: attach the campaign hook.
    if(stageKind==='demo'){var t=demoToken;setTimeout(function(){if(stageKind==='demo'&&t===demoToken)hookDemoGame(t);},0);}
    return;
  }
}

// ---- new game (overwrite safeguard kept) ------------------------------------
function requestNewGame(){
  if(starting||transitionRunning)return false;
  var p=campaign.peek();
  if(p.valid){
    if(newGameConfirmText)newGameConfirmText.textContent='Saved progress exists ('+p.checkpoint.difficulty.toUpperCase()+' \u00b7 '+sublevelLabel(p.checkpoint.sublevel)+' \u00b7 '+p.checkpoint.label+' \u00b7 health '+Math.round(p.checkpoint.health)+'%). Starting a new game overwrites the saved checkpoint. Unlocked achievements and settings are kept.';
    if(newGameConfirm)newGameConfirm.hidden=false;
    return true;
  }
  if(p.exists){
    if(newGameConfirmText)newGameConfirmText.textContent='Saved progress exists for a checkpoint that cannot be continued ('+String(p.reason||'unreadable')+'). Starting a new game overwrites it. Unlocked achievements and settings are kept.';
    if(newGameConfirm)newGameConfirm.hidden=false;
    return true;
  }
  confirmNewGame();
  return true;
}
function confirmNewGame(){
  hideNewGameConfirm();
  try{campaign.startNewGame();}catch(e){}
  starting=true;lastError='';
  sendToDemo({type:'fb016a-new-game-ok'});
  emit({type:'new-game'});
}
function cancelNewGame(){hideNewGameConfirm();sendToDemo({type:'fb016a-new-game-cancel'});}

// ---- approved B1 scripts + campaign v2 scripts (FB-011B, bounded loads) -----
var APPROVED_B1=[
  'v62_frank_geometry_atlas.js','v61_hud_review_data.js','b1_completed_frank_v1.js','v64_restroom_action_guard.js',
  'b1_completed_atlas_loader_v2.js','b1_guard_true3d_v1.js','frank_hud_v8_shared.js','frank_hud_v8_b1.js'
];
async function injectApprovedB1Scripts(w,d){
  for(var i=0;i<APPROVED_B1.length;i++){
    var src=APPROVED_B1[i];
    await loadScript(d,src);
    if(src==='b1_completed_frank_v1.js'){
      var ok=await withTimeout(w.V61_READY,PREP_TIMEOUT,'Frank B1 model');
      if(!ok)throw Error('Frank B1 model did not initialize');
    }
  }
  await withTimeout(Promise.all([w.B1_SURVIVOR_ATLAS_READY,w.B1_GUARD_TRUE3D_READY]),PREP_TIMEOUT,'B1 character and environment assets');
}
async function bootB1CampaignScripts(w,difficulty){
  w.FREEBUFF_MAP_MODE=difficulty;
  var d=w.document,scripts=[];
  if(difficulty==='rookie')scripts.push('freebuff_map_v3.js','freebuff_map_save_v1.js','freebuff_b1_map_v1.js');
  scripts.push('freebuff_b1_encounter_v2.js','freebuff_agent_settings_v1.js','freebuff_agent_audio_v2.js','freebuff_agent_pause_v1.js',
    'freebuff_objective_engine_v1.js','freebuff_objective_contract_v1.js','freebuff_b1_objectives_v3.js','freebuff_objective_hud_v1.js',
    'freebuff_b1_save_v2.js','freebuff_b1_agent_v2.js','freebuff_agent_interface_v2.js','freebuff_b1_ui_v2.js',
    'freebuff_b1_survivor_audio_v1.js');
  for(var i=0;i<scripts.length;i++)await loadScript(d,scripts[i]);
  if(difficulty==='rookie'&&!w.FREEBUFF_B1_MAP_READY)throw Error('B1 Rookie map did not initialize');
  if(!w.FreebuffAgentHost||!w.FreebuffAgentInterface)throw Error('B1 Agent Interface did not initialize');
  if(!w.FreebuffB1Objectives||w.FreebuffB1Objectives.version<3)throw Error('B1 objectives v3 did not initialize');
  if(!w.FreebuffB1Save||w.FreebuffB1Save.adapterVersion<2)throw Error('B1 save adapter v2 did not initialize');
  if(!w.FreebuffObjectiveContract||w.FreebuffObjectiveContract.version<1)throw Error('Objective contract v1 did not initialize');
  if(!w.FREEBUFF_B1_ENCOUNTER_V2_READY)throw Error('B1 patient encounter v2 did not initialize');
  if(!w.FreebuffB1SurvivorAudio)throw Error('B1 survivor audio preload did not initialize');
}
function installB1EnterTap(w){
  var d=w.document;
  var btn=d.getElementById('fb011-b1-enter');
  if(!btn){
    btn=d.createElement('button');btn.id='fb011-b1-enter';btn.type='button';
    btn.textContent='D.U.M.B. // B1 \u2014 TAP TO CONTINUE';
    btn.style.cssText='position:fixed;inset:0;z-index:3000;width:100%;height:100%;border:0;background:#101713;color:#d7e8d2;font:bold 16px monospace;letter-spacing:.08em;touch-action:manipulation;';
    d.body.appendChild(btn);
  }
  if(btn.__fb016aTap)return;
  btn.__fb016aTap=true;
  btn.addEventListener('click',async function(){
    if(btn.disabled)return;btn.disabled=true;btn.textContent='ENTERING B1\u2026';
    try{
      w.DUMB_GAME.unlock();
      await withTimeout(w.DUMB_GAME.start(),8000,'B1 entry start');
      try{btn.remove();}catch(e){}
      pageMode='b1';activeGameWindow=w;starting=false;campaign.setActiveSublevel('B1');
      emit({type:'game-live',sublevel:'B1'});
    }catch(e){
      try{if(w&&w.FreebuffFB017BStability&&typeof w.FreebuffFB017BStability.resume==='function')w.FreebuffFB017BStability.resume('b1-entry-retry');}catch(x){}
      btn.disabled=false;btn.textContent='TAP TO RETRY \u2014 '+msg(e);
    }
  });
}

// ---- title front-end hook for New Game (FB-011B launchB1FrontEnd logic) ----
function demoGameFrameLoaded(){
  try{var dw=stage.contentWindow,d=dw&&dw.document,g=d&&d.getElementById('game');return !!(g&&g.getAttribute('src')&&g.contentWindow&&g.contentWindow.DUMB_GAME&&typeof g.contentWindow.DUMB_GAME.prepare==='function');}catch(e){return false;}
}
function hookDemoGame(token){
  // FB-016B: the B1 frame is loaded on demand; only wait for it once the title front-end has requested it.
  if(!demoGameFrameLoaded()){try{var dw=stage.contentWindow,d=dw&&dw.document,g=d&&d.getElementById('game');if(!g||!g.getAttribute('src'))return;}catch(e){return;}}
  waitFor(demoGameFrameLoaded,30000,'B1 game frame').then(function(){
    if(token!==demoToken||stageKind!=='demo')return;
    var demoWin=null;try{demoWin=stage.contentWindow;}catch(e){}
    if(!demoWin)return;
    var frame=demoWin.document.getElementById('game'),w=frame&&frame.contentWindow;if(!w)return;
    var api=w.DUMB_GAME;
    if(!api||api.__fb016aHooked)return;
    api.__fb016aHooked=true;
    var origPrepare=api.prepare.bind(api);
    api.prepare=async function(dry,mode){
      var difficulty=mode==='veteran'?'veteran':'rookie';
      starting=true;lastError='';hideRecovery();
      var r=await withTimeout(origPrepare(dry,mode),PREP_TIMEOUT,'B1 preparation');
      await bootB1CampaignScripts(w,difficulty);
      w.FreebuffB1Objectives.install();
      w.FreebuffB1Save.install({difficulty:difficulty,restored:false});
      var saved=w.FreebuffB1Save.saveCheckpoint('b1-arrival','B1 arrival');
      if(!saved||!saved.ok)throw Error('could not write the B1 arrival checkpoint: '+((saved&&saved.reason)||'unknown'));
      campaign.setActiveSublevel('B1');
      activeGameWindow=w;pageMode='b1';starting=false;stageKind='demo-game';
      if(gate)gate.hidden=true;
      refreshSaveState();
      emit({type:'game-started',sublevel:'B1'});
      return r;
    };
  }).catch(function(e){emit({type:'error',message:msg(e)});});
}
// The approved front-end asks its own document for best-effort fullscreen. Inside the stage iframe that would
// make the iframe the top-layer fullscreen element and paint it above the OPTIONS / recovery / confirm overlays
// in this launcher document. Forward the request to the launcher document instead, so fullscreen covers the
// whole shell and the overlays stay above the title.
function redirectDemoFullscreen(){
  try{
    var dw=stage.contentWindow;
    var rootEl=dw&&dw.document&&dw.document.documentElement;
    if(!rootEl||rootEl.__fb016aFs)return;
    rootEl.__fb016aFs=true;
    var topReq=function(){
      try{
        if(document.fullscreenElement)return Promise.resolve();
        var request=document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen;
        if(typeof request!=='function')return;
        var r=request.call(document.documentElement);
        if(r&&typeof r.catch==='function')r.catch(function(){});
        return r;
      }catch(e){}
    };
    var names=['requestFullscreen','webkitRequestFullscreen','webkitRequestFullScreen'];
    for(var i=0;i<names.length;i++){
      try{Object.defineProperty(rootEl,names[i],{value:topReq,configurable:true,writable:true});}
      catch(e){try{rootEl[names[i]]=topReq;}catch(e2){}}
    }
  }catch(e){}
}
function onStageLoad(){
  if(stageKind==='demo'){
    redirectDemoFullscreen();
    // A fresh/reloaded title front-end document is always a safe point. The load event can arrive after the
    // document already announced fb016a-demo-ready, so keep the ready flag when this document did announce it.
    var already=false;try{var dw=stage.contentWindow;already=!!(dw&&dw.__fb016aReady);}catch(e){}
    if(!already){starting=false;pageMode='gate';titleReady=false;activeGameWindow=null;if(gate)gate.hidden=false;}
    var token=demoToken;
    setTimeout(function(){
      if(stageKind!=='demo'||token!==demoToken)return;
      try{var w=stage.contentWindow;if(w&&w.postMessage){refreshSaveState();}}catch(e){}
      hookDemoGame(token);
    },0);
  }
}

// ---- B1: Continue / Restart (bounded) ---------------------------------------
async function launchB1Resume(state){
  pageMode='b1';starting=true;activeGameWindow=null;stageKind='b1';titleReady=false;if(gate)gate.hidden=true;
  setFade(true);
  stage.src=B1_SCENE;
  await waitFor(function(){try{return stage.contentDocument&&stage.contentDocument.readyState==='complete'&&stage.contentWindow.DUMB_GAME&&typeof stage.contentWindow.DUMB_GAME.prepare==='function';}catch(e){return false;}},SCENE_TIMEOUT,'B1 scene');
  var w=stage.contentWindow;
  var difficulty=state.difficulty==='veteran'?'veteran':'rookie';
  await bootB1CampaignScripts(w,difficulty);
  await withTimeout(w.DUMB_GAME.prepare(null,difficulty),PREP_TIMEOUT,'B1 preparation');
  await injectApprovedB1Scripts(w,w.document);
  w.FreebuffB1Objectives.install();
  w.FreebuffB1Save.install({difficulty:difficulty,restored:true});
  var rr=w.FreebuffB1Save.restore(state);
  if(!rr||!rr.ok)throw Error('could not restore the B1 checkpoint: '+((rr&&rr.reason)||'unknown'));
  activeGameWindow=w;stageKind='b1';pageMode='b1';starting=false;
  installB1EnterTap(w);
  setFade(false);
  refreshSaveState();
  emit({type:'game-ready',sublevel:'B1'});
}

// One scene for elevator, Continue, imported backups and checkpoint restarts.
async function openWing(options){
  var paths=['systems.js','frank_mh2a_data.js','patient_mesh_d0452.js','patient_rig_d0453.js','b2_patient_variants_v1.js','patient_combat_voices_c4a_v2.js','beretta_two_hand_art_v2.js','combat_feedback_v1.js','b2_reanimation_voice_v1.js','b2_patient_approved_geometry_v81.js','b2_military_security_v1_data.js','nurse_v4_mesh.js','nurse_v4_motion.js','b2_sarah_checkpoint.js','frank_hud_v81_shared.js','frank_hud_v82_b2.js','freebuff_b2_flicker_v1.js'];
  fade.textContent='';
  fade.style.pointerEvents='auto';
  try{
  var previous=stage.contentDocument;stage.src=B2_SCENE;
  var w=await waitFor(function(){
    var child=stage.contentWindow;
    return child&&child.document!==previous&&child.B2BriefingRuntime&&child.document.readyState==='complete'&&child;
  },SCENE_TIMEOUT,'Medical Intake scene');
  var doc=w.document;
  for(var name of paths){
    var hint=doc.createElement('link');
    hint.rel='preload';hint.as='script';hint.href=name;doc.head.appendChild(hint);
  }
  for(var name of paths){
    await loadScript(doc,'wing/'+name);
    if(name==='b2_military_security_v1_data.js')await withTimeout(w.B2MilitarySecurityReady,PREP_TIMEOUT,'Security');
    if(name==='frank_hud_v82_b2.js')await withTimeout(w.FRANK_HUD_V8_READY,PREP_TIMEOUT,'HUD');
  }
  w.wingOptions=options;
  await loadScript(doc,'wing/boot.js');
  await withTimeout(w.wingCast,PREP_TIMEOUT,'Medical Intake cast');
  await waitFor(function(){return !doc.getElementById('briefingEnter').disabled;},PREP_TIMEOUT,'Briefing');
  await loadScript(doc,'wing/integration.js');
  if(!w.WingCampaign)throw Error('Medical Intake failed to initialize');
  await withTimeout(Promise.all([w.startMedicalWing(),w.WingCampaign.ready]),B2_READY_TIMEOUT,'Medical Intake entry');
  }finally{fade.style.pointerEvents='';}
  w.focus();
  return w;
}
async function launchB2Resume(state){
  pageMode='b2';starting=true;activeGameWindow=null;stageKind='b2';titleReady=false;if(gate)gate.hidden=true;
  setFade(true);
  var w=await openWing({difficulty:state.difficulty,restore:state});
  campaign.setActiveSublevel('B2');activeGameWindow=w;starting=false;
  w.WingCampaign.activate();setFade(false);
  refreshSaveState();emit({type:'game-ready',sublevel:'B2'});
}
// ---- B1 -> B2 campaign transition (FB-011B + FB-014, unchanged behaviour) ---
function suspendSourceAudio(){
  var w=activeGameWindow;
  if(!w)return;
  try{if(w.FreebuffAgentAudio&&w.FreebuffAgentAudio.defaultMixer)w.FreebuffAgentAudio.defaultMixer.suspendAll();}catch(e){}
  try{if(w.tapeContext&&typeof w.tapeContext.suspend==='function')w.tapeContext.suspend();}catch(e){}
}
function completeB1AccessObjective(w){
  var O=w&&w.FreebuffB2Objectives,E=O&&O.engine;
  if(!E||typeof E.updateSubObjective!=='function')throw Error('B2 objective engine is unavailable');
  if(!E.isDiscovered('b1.access-b2')){
    var snap=E.exportState();
    if(!snap.objectives)snap.objectives={};
    snap.objectives['b1.access-b2']={discovered:true,active:true,completed:false,steps:{'find-elevator-code':true,'access-b2-elevator':false}};
    E.importState(snap,{silent:true});
  }
  var r=E.updateSubObjective('b1.access-b2','access-b2-elevator',true);
  if(!E.isCompleted('b1.access-b2'))throw Error('B1 access objective did not complete: '+((r&&r.reason)||'unknown'));
  return r;
}
async function loadB2ForTransition(b1State){
  var P=campaign.persistentFromState(b1State);
  if(!P)throw Error('transferred persistent player state is unavailable');
  var difficulty=P.difficulty==='veteran'?'veteran':'rookie';
  var w=await openWing({difficulty:difficulty,transfer:P,objectives:b1State.objectives});
  completeB1AccessObjective(w);
  var finalState=w.WingCampaign.capture('b2-entry');
  var done=campaign.completeTransition('B2',finalState,{checkpointId:'b2-entry',label:'Entered B2'});
  if(!done||!done.ok)throw Error('could not create the B2 arrival checkpoint: '+((done&&done.reason)||'unknown'));
  w.WingCampaign.activate();
  activeGameWindow=w;pageMode='b2';transitionRunning=false;starting=false;stageKind='b2';
  setFade(false);
  refreshSaveState();
  return done;
}
async function runTransition(){
  transitionRunning=true;lastError='';
  try{
    var failReason=campaign.testHooks.consumeFailure();
    setFade(true);
    await sleep(260);
    suspendSourceAudio();
    unloadStage();
    activeGameWindow=null;stageKind='none';
    var b1State=campaign.transitionSource();
    if(!b1State)throw Error('source checkpoint state is unavailable');
    if(failReason)throw Error(failReason);
    await loadB2ForTransition(b1State);
    transitionRunning=false;
  }catch(e){
    transitionRunning=false;lastError=msg(e);
    try{campaign.failTransition(lastError);}catch(e2){}
    unloadStage();activeGameWindow=null;stageKind='none';
    setFade(true);
    showError(lastError);
  }
}
campaign.on(function(ev){
  if(ev.type==='transition'&&ev.transition&&ev.transition.status==='closing'){
    if(transitionRunning)return;
    runTransition();
  }
});

// ---- recovery / error helpers ------------------------------------------------
function showError(message){
  errorText.textContent=String(message||'Unknown transition failure')+' The previous valid checkpoint was kept. Retry the transition or continue from the saved checkpoint.';
  errorPanel.hidden=false;
  if(gate)gate.hidden=true;
}
function failToTitle(message,retryFn){
  starting=false;transitionRunning=false;pageMode='gate';lastError=String(message||'');
  unloadStage();activeGameWindow=null;stageKind='none';titleReady=false;
  try{campaign.setActiveSublevel(null);}catch(e){}
  try{campaign.resetTransition();}catch(e){}
  setFade(false);if(gate)gate.hidden=false;
  refreshSaveState();
  showRecovery({title:'RESTORE FAILED',
    text:lastError+' The previous valid checkpoint is preserved.',
    retry:retryFn||null,retryLabel:'RETRY',titleMenu:true,options:true});
  emit({type:'error',message:lastError});
}

// ---- preflight for offline campaign content (PWA scope only) ----------------
function preflightContent(){
  return new Promise(function(resolve){
    try{
      var FB=window.FreebuffFB016;
      if(!FB||typeof FB.isPwaScope!=='function'||!FB.isPwaScope())return resolve({ok:true});
      if(navigator.onLine!==false)return resolve({ok:true});
      FB.refreshReadiness({deep:false}).then(function(r){
        var rd=r&&r.ok&&r.readiness&&r.readiness.readiness;
        if(r&&r.ok&&rd&&!rd.offlineReady&&(rd.missingCount||0)>0)return resolve({ok:false,missing:rd.missingCount});
        resolve({ok:true});
      },function(){resolve({ok:true});});
    }catch(e){resolve({ok:true});}
  });
}

// ---- continue ---------------------------------------------------------------
function continueGame(){
  if(starting||transitionRunning||continuePending)return false;
  if(errorPanel&&!errorPanel.hidden)return false;
  continuePending=true;
  var late=function(loaded){
    continuePending=false;
    if(!loaded||!loaded.ok){
      refreshSaveState();
      showRecovery({title:'NO SAVED PROGRESS',text:'No valid saved checkpoint is available to continue ('+String((loaded&&loaded.reason)||'unknown')+'). New Game is still available from the title menu.',retry:null,titleMenu:stageKind==='demo',options:stageKind==='demo'});
      return;
    }
    hideRecovery();hideNewGameConfirm();if(errorPanel)errorPanel.hidden=true;
    lastError='';starting=true;
    pageMode=loaded.sublevel==='B1'?'b1':'b2';
    if(gate)gate.hidden=true;titleReady=false;
    emit({type:'continue-start',sublevel:loaded.sublevel});
    if(loaded.sublevel==='B1'){
      launchB1Resume(loaded.state).catch(function(e){failToTitle('Continue could not restore B1: '+msg(e),function(){continueGame();});});
    }else if(loaded.sublevel==='B2'){
      launchB2Resume(loaded.state).catch(function(e){failToTitle('Continue could not restore B2: '+msg(e),function(){continueGame();});});
    }else{
      failToTitle('Saved sublevel '+String(loaded.sublevel)+' is not installed.',null);
    }
  };
  preflightContent().then(function(pf){
    if(pf&&pf.ok===false){
      continuePending=false;
      showRecovery({title:'OFFLINE CONTENT NOT AVAILABLE',
        text:'The campaign content needed to continue is not downloaded for offline use ('+pf.missing+' asset(s) missing). Connect to the internet and download or repair offline content in OPTIONS \u2192 DOWNLOAD MANAGEMENT, then retry.',
        retry:function(){continueGame();},retryLabel:'RETRY',titleMenu:stageKind==='demo',options:true});
      emit({type:'error',message:'offline-campaign-content-missing'});
      return;
    }
    var loaded=null;try{loaded=campaign.continueGame();}catch(e){loaded={ok:false,reason:msg(e)};}
    late(loaded);
  },function(){late(campaign.continueGame());});
  return true;
}

// ---- recovery overlay / overwrite dialog wiring ------------------------------
if(recoveryRetry)recoveryRetry.addEventListener('click',function(){
  var fn=pendingRecoveryRetry;hideRecovery();
  if(typeof fn==='function'){try{fn();}catch(e){showRecovery({title:'RECOVERY FAILED',text:msg(e),retry:null,titleMenu:true,options:true});}}
});
if(recoveryTitleMenu)recoveryTitleMenu.addEventListener('click',function(){hideRecovery();openTitle({quick:true});});
if(recoveryOptions)recoveryOptions.addEventListener('click',function(){
  var spec=lastRecovery;hideRecovery();pendingAfterOptions=spec||{};
  if(!openOptions())pendingAfterOptions=null;
});
if(newGameConfirmYes)newGameConfirmYes.addEventListener('click',confirmNewGame);
if(newGameConfirmNo)newGameConfirmNo.addEventListener('click',cancelNewGame);
if(retryBtn)retryBtn.addEventListener('click',function(){
  if(transitionRunning)return;
  errorPanel.hidden=true;lastError='';
  var r=campaign.retryTransition();
  if(!r.ok){failToTitle('Transition could not be retried: '+r.reason,function(){openTitle({quick:true});});}
});
if(recoverBtn)recoverBtn.addEventListener('click',function(){
  if(transitionRunning)return;
  errorPanel.hidden=true;lastError='';starting=false;
  var src=campaign.transitionSource();
  try{campaign.resetTransition();}catch(e){}
  var pk=campaign.peek();
  if(src&&src.sublevel==='B1'&&pk.valid&&pk.checkpoint.sublevel==='B1'){
    pageMode='gate';stageKind='none';unloadStage();activeGameWindow=null;if(gate)gate.hidden=false;
    continueGame();
  }else{
    openTitle({quick:true});
  }
});
stage.addEventListener('load',onStageLoad);
window.addEventListener('message',onStageMessage);

// OPTIONS closed by the user: if it was opened from a recovery overlay (no title front-end underneath),
// show that recovery overlay again so the screen never returns to an empty stage.
function optionsClosed(){
  resumeTitleFrontEnd();
  if(!pendingAfterOptions)return;
  var spec=pendingAfterOptions;pendingAfterOptions=null;
  if(stageKind==='none'&&!activeGameWindow&&!recoveryOpen&&pageMode==='gate')showRecovery(spec);
}

// ---- host callbacks used by the B1/B2 Agent Interface adapters --------------
function returnToMainMenu(){
  if(transitionRunning)return {ok:false,reason:'transition-in-progress'};
  suspendSourceAudio();
  pageMode='gate';starting=false;stageKind='none';activeGameWindow=null;
  if(errorPanel)errorPanel.hidden=true;
  openTitle({quick:true});
  return {ok:true};
}
function restartCheckpoint(){
  if(pageMode!=='b1')return {ok:false,reason:'not-in-b1'};
  var loaded=campaign.continueGame();
  if(!loaded.ok)return {ok:false,reason:loaded.reason};
  if(loaded.sublevel!=='B1')return {ok:false,reason:'checkpoint-sublevel-mismatch'};
  setTimeout(function(){
    pageMode='gate';starting=true;unloadStage();activeGameWindow=null;
    try{campaign.setActiveSublevel(null);}catch(e){}
    launchB1Resume(loaded.state).catch(function(e){failToTitle('Restart Checkpoint failed: '+msg(e),function(){continueGame();});});
  },0);
  return {ok:true,checkpoint:loaded.checkpoint};
}

window.FreebuffB2SaveGate={
  peek:function(){return campaign.peek();},
  exitToMainMenu:function(){return returnToMainMenu();}
};
window.FreebuffCampaignPage={
  campaign:campaign,save:save,key:SAVE_KEY,demo:DEMO,
  status:function(){return {mode:pageMode,starting:starting,transitionRunning:transitionRunning,activeSublevel:campaign.activeSublevel(),
    transition:campaign.transition(),peek:campaign.peek(),lastError:lastError,
    title:{ready:titleReady,state:frontendState,kind:stageKind,quick:titleQuick,continueValid:continueValid},
    optionsOpen:!!(window.FreebuffFB016CUI&&window.FreebuffFB016CUI.isOpen&&window.FreebuffFB016CUI.isOpen()),
    recoveryVisible:!!(recovery&&!recovery.hidden)};},
  gameWindow:function(){return activeGameWindow;},
  stageWindow:function(){try{return stage.contentWindow;}catch(e){return null;}},
  startNewGame:requestNewGame,continueGame:continueGame,restartCheckpoint:restartCheckpoint,returnToMainMenu:returnToMainMenu,
  returnToTitle:function(){return returnToMainMenu();},
  openOptions:openOptions,refreshSaveState:refreshSaveState,optionsClosed:optionsClosed,
  requestNewGame:requestNewGame,confirmNewGame:confirmNewGame,cancelNewGame:cancelNewGame,
  on:on,
  objectiveIds:{b1Access:'b1.access-b2',b1Code:'find-elevator-code',b1Elevator:'access-b2-elevator'}
};
window.FreebuffCampaign=Object.assign({},window.FreebuffCampaign,campaign);

function refit(){
  try{var w=activeGameWindow;if(w&&w.dispatchEvent)w.dispatchEvent(new Event('resize'));}catch(e){}
}
window.addEventListener('orientationchange',function(){setTimeout(refit,120);setTimeout(refit,450);});
window.addEventListener('resize',function(){setTimeout(refit,500);});

// FB-017B diagnostics bridge (read only; no UI unless ?fb017b=diag is set by the page helper).
function fb017bDiagnostics(){
  var out={release:'campaign-rc2-1',shell:'freebuff_campaign_page_fb017b_v1.js',mode:pageMode,stageKind:stageKind,starting:starting,transitionRunning:transitionRunning,activeSublevel:campaign.activeSublevel(),lastError:lastError};
  try{var peek=campaign.peek&&campaign.peek();if(peek)out.save=peek;}catch(e){}
  var w=activeGameWindow||null;
  if(w){
    try{out.fb015={injected:String(w.__fb015Injected||'')};}catch(e){}
    try{if(w.FreebuffFB017BStability&&typeof w.FreebuffFB017BStability.status==='function')out.stability=w.FreebuffFB017BStability.status();}catch(e){}
    try{if(w.FreebuffCampaignB2Entry&&typeof w.FreebuffCampaignB2Entry.status==='function')out.entry=w.FreebuffCampaignB2Entry.status();}catch(e){}
    try{
      var mgr=w.FreebuffAudioManager&&w.FreebuffAudioManager.getInstance?w.FreebuffAudioManager.getInstance(w):(w.__fbAudioManagerInstance||null);
      if(mgr){
        var ac=mgr.getContext?mgr.getContext():null,dg=null;
        try{if(mgr.diagnostics)dg=mgr.diagnostics({emitters:false,assets:false});}catch(x){}
        out.audio={ctx:ac?ac.state:'none',paused:!!(mgr.lifecycle&&mgr.lifecycle.paused),hidden:!!(mgr.lifecycle&&mgr.lifecycle.hidden),unlocked:!!(mgr.lifecycle&&mgr.lifecycle.unlocked),contextsCreated:dg&&dg.context?dg.context.contextsCreated:null,errors:mgr.errors?mgr.errors().length:null};
      }
    }catch(e){}
    try{
      var audit=w.B2BriefingRuntime&&w.B2BriefingRuntime.audit?w.B2BriefingRuntime.audit():null;
      if(audit)out.scientist={state:audit.state&&audit.state.state,completed:!!(audit.state&&audit.state.completed),guide:audit.guide&&audit.guide.stage,locked:!!(audit.guide&&audit.guide.locked),audioDuration:audit.audioDuration,recovery:audit.recovery};
    }catch(e){}
    try{
      if(w.B2V5){
        var v=w.B2V5;
        out.entities={patient:v.api.captureGuard(),wing:v.state.all.length,remaining:v.state.all.filter(a=>a.hp>0).length,sarah:v.sarah.phase,piper:v.piper.phase,clive:v.clive.phase,boss:v.clive.battle.b.hp};
      }else if(w.FrankHUDB2State&&typeof w.FrankHUDB2State.capture==='function'){
        var cap=w.FrankHUDB2State.capture();
        out.entities={patient:cap&&cap.patient?{x:cap.patient.x,z:cap.patient.z,hp:cap.patient.hp,state:cap.patient.state}:null};
      }
    }catch(e){}
  }
  var errs=[];try{if(window.FreebuffFB015&&window.FreebuffFB015.errors)errs=window.FreebuffFB015.errors()||[];}catch(e){}
  try{if(window.FreebuffFB017BStability&&activeGameWindow&&activeGameWindow.FreebuffFB017BStability){var se=activeGameWindow.FreebuffFB017BStability.status().errors||[];if(se.length)errs=errs.concat(se);}}catch(e){}
  out.errors=errs;
  return out;
}
window.FreebuffFB017BShell={version:1,release:'campaign-rc2-1',diagnostics:fb017bDiagnostics};

// Launch the approved D.U.M.B. startup presentation as the first visible experience.
openTitle({quick:false});
})();
