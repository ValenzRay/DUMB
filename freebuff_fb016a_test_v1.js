/* FB-016A D.U.M.B. front-end integration self-test (developer mode only).
 *
 * Runs ONLY when the URL contains ?fb016=selftest (or ?fb016=diag adds a small
 * "RUN SELF-TEST" button to the diagnostics overlay). Normal launches never
 * load or show anything from this file.
 *
 * API: window.FreebuffFB016ATest { version, run, results }
 */
(function(root){
'use strict';
if(root.FreebuffFB016ATest&&root.FreebuffFB016ATest.version>=1)return;
var VERSION=1;
var doc=root.document;
var results=[],running=false;

function demoWin(){
  try{
    var p=root.FreebuffCampaignPage;if(!p||p.status().title.kind!=='demo')return null;
    var w=p.stageWindow();
    if(!w||typeof w.eval!=='function'||!w.__fb016aReady)return null;
    return w;
  }catch(e){return null;}
}
function waitFor(fn,ms,label){
  return new Promise(function(resolve,reject){
    var t0=Date.now();
    (function tick(){
      var v=false;try{v=fn();}catch(e){}
      if(v)return resolve(v);
      if(Date.now()-t0>ms)return reject(Error('timeout: '+label));
      setTimeout(tick,60);
    })();
  });
}
function demoReady(){return waitFor(function(){var w=demoWin();return !!(w&&root.FreebuffCampaignPage.status().title.ready);},20000,'title front-end').then(function(){var w=demoWin();if(!w)throw Error('title front-end unavailable');return w;});}

async function run(){
  if(running)return results.slice();
  running=true;results=[];
  var add=function(name,fn){
    return Promise.resolve().then(fn).then(function(v){
      results.push({name:name,ok:true,detail:v===undefined||v===null?'':String(v)});
    },function(e){
      results.push({name:name,ok:false,detail:String(e&&e.message||e)});
    });
  };
  var P=root.FreebuffCampaignPage,FB=root.FreebuffFB016,UI=root.FreebuffFB016AUI;
  var stage=doc.getElementById('stage');

  await add('T1 entry launched the D.U.M.B. title front-end first',async function(){
    await demoReady();
    var src=String(stage.getAttribute('src')||'');
    if(src.indexOf('playtest_b1_demo_fb016a_v1.html')!==0)throw Error('stage src is '+src);
    if(P.status().title.kind!=='demo')throw Error('title kind '+P.status().title.kind);
    return src;
  });
  await add('T2 no management dashboard, recovery or error overlay at launch',function(){
    var panel=doc.getElementById('fb016aPanel');
    if(panel&&!panel.hidden)throw Error('OPTIONS panel is visible at launch');
    if(!doc.getElementById('recovery').hidden)throw Error('recovery overlay is visible');
    if(!doc.getElementById('errorPanel').hidden)throw Error('error panel is visible');
    return 'hidden';
  });
  await add('T3 approved startup gate is shown first (POWER ON), then title',async function(){
    var w=await demoReady();
    var state=w.eval('state');
    if(state!=='loading'&&state!=='poweron'&&state!=='title'&&state!=='menu')throw Error('unexpected state '+state);
    if(state==='loading'){var power=w.document.getElementById('power');if(!power||power.hidden||power.textContent!=='POWER ON')throw Error('POWER ON gate missing');}
    return 'state '+state;
  });
  await add('T4 title menu markup exists and is hidden until PRESS START',async function(){
    var w=await demoReady();
    var ids=['menuNew','menuContinue','menuOptions','start','screen'];
    ids.forEach(function(id){if(!w.document.getElementById(id))throw Error('missing #'+id);});
    var state=w.eval('state');
    if(state==='title'||state==='loading'){
      ['menuNew','menuContinue','menuOptions'].forEach(function(id){if(!w.document.getElementById(id).hidden)throw Error('#'+id+' visible before PRESS START');});
    }
    return 'ok';
  });
  await add('T5 menu lettering is composed from approved glyph sprites only',async function(){
    var w=await demoReady();
    var g=w.eval('typeof GLYPHS!==\'undefined\'?JSON.stringify(GLYPHS):\'\'');
    if(!g)throw Error('GLYPHS not found');
    var glyphs=JSON.parse(g),allowed={start:1,heading:1,rookie:1,glyphM:1,glyphW:1};
    Object.keys(glyphs).forEach(function(ch){if(!allowed[glyphs[ch][0]])throw Error('glyph '+ch+' uses '+glyphs[ch][0]);});
    var info=w.eval('JSON.stringify({n:imgs.menuNew.width,c:imgs.menuContinue.width,o:imgs.menuOptions.width,h:imgs.menuNew.height})');
    var sizes=JSON.parse(info);
    if(!(sizes.n>40&&sizes.c>60&&sizes.o>40&&sizes.h===18))throw Error('unexpected composite sizes '+info);
    var px=w.eval('(function(){var d=imgs.menuNew.getContext("2d").getImageData(0,0,imgs.menuNew.width,18).data,light=0,dark=0;for(var i=0;i<d.length;i+=4){if(d[i+3]>0&&d[i]===223&&d[i+1]===220&&d[i+2]===209)light++;if(d[i+3]>0&&d[i]<40)dark++;}return light+"/"+dark;})()');
    if(!/^[1-9]/.test(px))throw Error('no approved light colour pixels found');
    return 'sizes '+info+' light/shadow '+px;
  });
  await add('T6 title is a safe point for the existing FB-016 controller',function(){
    if(!FB.isSafeGate())throw Error('isSafeGate() is false at the title');
    if(doc.getElementById('gate').hidden)throw Error('#gate marker is hidden at the title');
    return 'safe';
  });
  await add('T7 portable backup validates and restores in place without a page reload',async function(){
    var token=Date.now()+'';
    root.__fb016aReloadToken=token;
    if(!FB.isSafeGate())throw Error('not at a safe point');
    var exp=await FB.exportBackup();
    if(!exp||!exp.ok)throw Error('export failed '+String(exp&&exp.reason));
    var val=await FB.validateBackupText(exp.text);
    if(!val||!val.ok)throw Error('validate failed '+String(val&&(val.message||val.code)));
    var res=await FB.applyValidatedBackup(val);
    if(!res||!res.ok)throw Error('restore failed '+String(res&&(res.detail||res.reason)));
    P.refreshSaveState();
    if(root.__fb016aReloadToken!==token)throw Error('page reloaded');
    var hasSave=!!(exp.summary&&exp.summary.hasSave);
    if(!!(val.summary&&val.summary.hasSave)!==hasSave)throw Error('validated summary differs from export');
    if(hasSave&&!P.status().peek.valid)throw Error('checkpoint not valid after restore');
    if(!hasSave&&P.status().peek.exists)throw Error('unexpected checkpoint created by restore');
    return String(exp.filename)+' '+exp.text.length+' bytes, checkpoint: '+(hasSave?'restored':'none in backup');
  });
  await add('T8 invalid backup text is rejected without touching progress',async function(){
    var before=P.status().peek.checkpoint&&P.status().peek.checkpoint.id;
    var val=await FB.validateBackupText('{"hello":"world"}');
    if(val&&val.ok)throw Error('invalid text was accepted');
    var after=P.status().peek.checkpoint&&P.status().peek.checkpoint.id;
    if(before!==after)throw Error('checkpoint changed');
    return 'rejected';
  });
  await add('T9 OPTIONS opens the green management UI at the title and closes back to the menu',async function(){
    var w=await demoReady();
    if(w.eval('state')==='loading'||w.eval('state')==='poweron'){
      // The approved startup needs a real tap on POWER ON; the self-test waits for it.
      await waitFor(function(){var s=w.eval('state');return s==='title'||s==='menu';},90000,'title screen (tap POWER ON to let the self-test continue)');
    }
    if(w.eval('state')==='title'){w.document.getElementById('start').click();await waitFor(function(){return w.eval('state')==='menu';},3000,'PRESS START -> menu');}
    if(w.eval('state')!=='menu')throw Error('front-end is in state '+w.eval('state'));
    var mark='fb016a-'+Math.random().toString(36).slice(2);w.__mark=mark;
    if(!P.openOptions())throw Error('openOptions returned false');
    if(!UI.isOpen())throw Error('panel not open');
    var need=['fb016aMain','fb016aViewGameSettings','fb016aViewSave','fb016aViewDownload','fb016aViewUpdates','fb016aViewAbout','fb016aCatGameSettings','fb016aCatSave','fb016aCatDownload','fb016aCatUpdates','fb016aCatAbout','fb016aBack','fb016aImportFile','fb016aExport','fb016aDl','fb016aRemove'];
    need.forEach(function(id){if(!doc.getElementById(id))throw Error('missing #'+id);});
    UI.show('save');UI.show('download');UI.show('updates');UI.show('about');UI.show('main');
    UI.close('test');
    await waitFor(function(){return !UI.isOpen();},3000,'panel close');
    if(w!==demoWin()||w.__mark!==mark)throw Error('title front-end was replaced');
    if(w.eval('state')!=='menu')throw Error('front-end state changed to '+w.eval('state'));
    return 'ok';
  });
  await add('T10 GAME SETTINGS rows bind to the existing settings store',function(){
    if(!P.openOptions())throw Error('panel did not open');
    UI.show('game-settings');
    var rows=doc.querySelectorAll('#fb016aViewGameSettings input[type=range]');
    if(rows.length!==6)throw Error('expected 6 range rows, found '+rows.length);
    var eng=root.FreebuffAgentSettings.createSettingsEngine();
    var old=eng.get('audio.master');
    var r=eng.set('audio.master',0.55);
    if(!r||!r.ok)throw Error('settings write failed');
    var back=root.FreebuffAgentSettings.createSettingsEngine().get('audio.master');
    eng.set('audio.master',old);
    UI.close('test');
    if(back!==0.55)throw Error('settings read back '+back);
    return '6 rows';
  });
  await add('T11 Rookie map preferences use the existing key',function(){
    var raw=root.localStorage.getItem('freebuff_map_prefs_v1');
    if(raw===null)return 'defaults (no stored preference yet)';
    JSON.parse(raw);return raw;
  });
  await add('T12 recovery overlay wiring exists for Continue failures',function(){
    ['recovery','recoveryTitle','recoveryText','recoveryRetry','recoveryTitleMenu','recoveryOptions','newGameConfirm','newGameConfirmYes','newGameConfirmNo'].forEach(function(id){
      if(!doc.getElementById(id))throw Error('missing #'+id);
    });
    return 'ok';
  });
  running=false;
  render();
  return results.slice();
}
function render(){
  var box=doc.getElementById('fb016aTestPanel');
  if(!box){
    box=doc.createElement('div');box.id='fb016aTestPanel';
    box.style.cssText='position:fixed;inset:0;z-index:95;display:flex;align-items:stretch;justify-content:center;padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));background:rgba(2,4,5,.94);box-sizing:border-box';
    var card=doc.createElement('div');
    card.style.cssText='display:flex;flex-direction:column;width:100%;max-width:720px;min-height:0;border:1px solid #647a65;background:#101713;color:#d6e0d3;font-family:ui-monospace,Menlo,Consolas,monospace';
    var head=doc.createElement('div');
    head.style.cssText='flex:none;display:flex;align-items:center;gap:8px;padding:7px 9px;border-bottom:1px solid #3d5545;background:#16241b;font:bold 11px ui-monospace,monospace;letter-spacing:.1em;color:#d7e8d2';
    var t=doc.createElement('b');t.textContent='FB-016A SELF-TEST';t.style.marginRight='auto';head.appendChild(t);
    var close=doc.createElement('button');close.type='button';close.textContent='CLOSE';
    close.style.cssText='min-height:36px;padding:0 10px;border:1px solid #8f8a5c;border-radius:2px;background:#0f1a13;color:#f0d79f;font:bold 10px ui-monospace,monospace';
    close.onclick=function(){box.remove();};
    head.appendChild(close);card.appendChild(head);
    var pre=doc.createElement('pre');pre.id='fb016aTestOut';
    pre.style.cssText='flex:1;min-height:0;overflow:auto;margin:0;padding:9px 10px;font:11px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:#d6e0d3';
    pre.textContent='Running\u2026';card.appendChild(pre);box.appendChild(card);doc.body.appendChild(box);
  }
  var out=doc.getElementById('fb016aTestOut');
  if(out){
    var pass=results.filter(function(r){return r.ok;}).length;
    out.textContent=results.map(function(r){return (r.ok?'PASS':'FAIL')+'  '+r.name+(r.detail?'\n      '+r.detail:'');}).join('\n')+'\n\n'+pass+' / '+results.length+' passed';
  }
}
var mode=/[?&]fb016=selftest\b/.test(String(root.location.search||''));
function boot(){
  if(mode){
    var go=function(){
      if(!root.FreebuffCampaignPage||!root.FreebuffFB016||!root.FreebuffFB016AUI){setTimeout(go,200);return;}
      run().catch(function(e){results.push({name:'runner',ok:false,detail:String(e&&e.message||e)});render();});
    };
    if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',go);else go();
  }
}
boot();
root.FreebuffFB016ATest={version:VERSION,run:run,results:function(){return results.slice();}};
})(typeof window!=='undefined'?window:globalThis);
