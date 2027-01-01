/* FB-016C D.U.M.B. front-end integration, reliability and stability self-test (developer mode only).
 *
 * FB-016C copy of freebuff_fb016b_test_v1.js (front-end checks T1-T15 kept to
 * confirm the approved FB-016B behaviour is unchanged) plus reliability checks
 * T16-T19: incremental SHA-256 vectors, manifest validation, bounded journal
 * and the copyable diagnostic report.
 *
 * Runs ONLY when the URL contains ?fb016=selftest. Normal launches never load
 * or show anything from this file.
 *
 * API: window.FreebuffFB016BTest { version, run, results }
 */
(function(root){
'use strict';
if(root.FreebuffFB016CTest&&root.FreebuffFB016CTest.version>=1)return;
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
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function demoReady(){return waitFor(function(){var w=demoWin();return !!(w&&root.FreebuffCampaignPage.status().title.ready);},20000,'title front-end').then(function(){var w=demoWin();if(!w)throw Error('title front-end unavailable');return w;});}
function dbg(w){return JSON.parse(w.eval('JSON.stringify({state:state,paused:__fb016b.paused,overlayPaused:__fb016b.overlayPaused,frames:__fb016b.frames,frameReq:__fb016b.frameReq,blinkTimer:__fb016b.blinkTimer,audioState:__fb016b.audioState,continueValid:__fb016b.continueValid,gameLoaded:__fb016b.gameLoaded})'));}
function ensureMenu(w){
  return (async function(){
    var s=w.eval('state');
    if(s==='loading'||s==='poweron'){
      // The approved startup needs a real tap on POWER ON; the self-test waits for it.
      await waitFor(function(){var x=w.eval('state');return x==='title'||x==='menu';},120000,'title screen (tap POWER ON to let the self-test continue)');
    }
    if(w.eval('state')==='title'){w.document.getElementById('start').click();await waitFor(function(){return w.eval('state')==='menu';},3000,'PRESS START -> menu');}
    if(w.eval('state')!=='menu')throw Error('front-end is in state '+w.eval('state'));
  })();
}
function panelText(){var p=doc.getElementById('fb016bPanel');return p?(p.textContent||''):'';}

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
  var P=root.FreebuffCampaignPage,FB=root.FreebuffFB016,UI=root.FreebuffFB016CUI;
  var stage=doc.getElementById('stage');

  await add('T1 entry launched the D.U.M.B. title front-end first',async function(){
    await demoReady();
    var src=String(stage.getAttribute('src')||'');
    if(src.indexOf('playtest_b1_demo_fb016b_v1.html')!==0)throw Error('stage src is '+src);
    if(P.status().title.kind!=='demo')throw Error('title kind '+P.status().title.kind);
    return src;
  });
  await add('T2 no management dashboard, recovery or error overlay at launch',function(){
    var panel=doc.getElementById('fb016bPanel');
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
  await add('T4 title menu markup exists, hidden until PRESS START, B1 frame not preloaded',async function(){
    var w=await demoReady();
    ['menuNew','menuContinue','menuOptions','start','screen','game'].forEach(function(id){if(!w.document.getElementById(id))throw Error('missing #'+id);});
    var state=w.eval('state');
    if(state==='title'||state==='loading'){
      ['menuNew','menuContinue','menuOptions'].forEach(function(id){if(!w.document.getElementById(id).hidden)throw Error('#'+id+' visible before PRESS START');});
    }
    var d=dbg(w);
    if(d.gameLoaded)throw Error('B1 game frame was loaded before a difficulty was chosen');
    var g=w.document.getElementById('game');
    if(g.getAttribute('src'))throw Error('B1 game frame has src '+g.getAttribute('src'));
    return 'menu buttons present; B1 frame not loaded';
  });
  await add('T5 menu lettering uses the approved title lettering (canonical cells + measured tiles)',async function(){
    var w=await demoReady();
    var g=w.eval("typeof GLYPHS!=='undefined'?JSON.stringify(GLYPHS):''");
    if(!g)throw Error('GLYPHS not found');
    var glyphs=JSON.parse(g),allowed={start:1,heading:1,glyphG:1,glyphN:1,glyphO:1,glyphM:1,glyphW:1};
    Object.keys(glyphs).forEach(function(ch){if(!allowed[glyphs[ch][0]])throw Error('glyph '+ch+' uses '+glyphs[ch][0]);});
    if(Object.keys(glyphs).length!==13)throw Error('expected 13 glyphs, found '+Object.keys(glyphs).length);
    var info=JSON.parse(w.eval('JSON.stringify({n:imgs.menuNew.width,c:imgs.menuContinue.width,o:imgs.menuOptions.width,h:imgs.menuNew.height,ch:imgs.menuContinue.height})'));
    if(!(info.n>40&&info.c>60&&info.o>40&&info.h===18&&info.ch===18))throw Error('unexpected composite sizes '+JSON.stringify(info));
    var px=JSON.parse(w.eval('(function(){function stat(c){var d=c.getContext("2d").getImageData(0,0,c.width,18).data,light=0,dark=0,other=0;for(var i=0;i<d.length;i+=4){if(d[i+3]>0){var m=Math.max(d[i],d[i+1],d[i+2]);if(d[i]===223&&d[i+1]===220&&d[i+2]===209)light++;else if(m<40)dark++;else if(m>=110)other++;}}return light+"/"+dark+"/"+other;}return JSON.stringify({n:stat(imgs.menuNew),c:stat(imgs.menuContinue),o:stat(imgs.menuOptions)});})()'));
    ['n','c','o'].forEach(function(k){
      var parts=px[k].split('/').map(Number);
      if(!(parts[0]>30))throw Error('word '+k+' has too few approved light pixels '+px[k]);
      if(parts[2]>parts[0]*0.5)throw Error('word '+k+' has unapproved colours '+px[k]);
    });
    return 'sizes '+JSON.stringify(info)+' light/shadow/other '+JSON.stringify(px);
  });
  await add('T6 title is a safe point for the existing FB-016 controller',function(){
    if(!FB.isSafeGate())throw Error('isSafeGate() is false at the title');
    if(doc.getElementById('gate').hidden)throw Error('#gate marker is hidden at the title');
    return 'safe';
  });
  await add('T7 portable backup validates and restores in place without a page reload',async function(){
    var token=Date.now()+'';
    root.__fb016bReloadToken=token;
    if(!FB.isSafeGate())throw Error('not at a safe point');
    var exp=await FB.exportBackup();
    if(!exp||!exp.ok)throw Error('export failed '+String(exp&&exp.reason));
    var val=await FB.validateBackupText(exp.text);
    if(!val||!val.ok)throw Error('validate failed '+String(val&&(val.message||val.code)));
    var res=await FB.applyValidatedBackup(val);
    if(!res||!res.ok)throw Error('restore failed '+String(res&&(res.detail||res.reason)));
    P.refreshSaveState();
    if(root.__fb016bReloadToken!==token)throw Error('page reloaded');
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
  await add('T9 OPTIONS opens the redesigned UI, pauses the title front-end and closes back to the menu',async function(){
    var w=await demoReady();
    await ensureMenu(w);
    var mark='fb016b-'+Math.random().toString(36).slice(2);w.__mark=mark;
    var info=await UI.refresh();
    if(!info)throw Error('status unavailable');
    if(!P.openOptions())throw Error('openOptions returned false');
    if(!UI.isOpen())throw Error('panel not open');
    var need=['fb016bPanel','fb016bStyle','fb016bMain','fb016bViewGameSettings','fb016bViewSave','fb016bViewDownload','fb016bViewUpdates','fb016bViewAbout','fb016bCatGameSettings','fb016bCatSave','fb016bCatDownload','fb016bCatUpdates','fb016bCatAbout','fb016bCatBack','fb016bBack','fb016bImportFile','fb016bExport','fb016bDl','fb016bRemove','fb016bCrumb'];
    need.forEach(function(id){if(!doc.getElementById(id))throw Error('missing #'+id);});
    await waitFor(function(){return dbg(w).paused;},2000,'title front-end pause');
    var d0=dbg(w);
    if(!d0.paused||!d0.overlayPaused)throw Error('title front-end not paused while OPTIONS is open: '+JSON.stringify(d0));
    if(d0.frameReq||d0.blinkTimer)throw Error('timers still active behind OPTIONS: '+JSON.stringify(d0));
    var f0=d0.frames;
    await sleep(700);
    var d1=dbg(w);
    if(d1.frames!==f0)throw Error('title canvas repainted while OPTIONS is open ('+f0+' -> '+d1.frames+')');
    ['save','download','updates','about','game-settings','main'].forEach(function(v){UI.show(v);});
    UI.close('test');
    await waitFor(function(){return !UI.isOpen();},3000,'panel close');
    await sleep(120);
    if(w!==demoWin()||w.__mark!==mark)throw Error('title front-end was replaced');
    await waitFor(function(){return !dbg(w).paused;},2000,'title front-end resume');
    await sleep(60);
    var d2=dbg(w);
    if(d2.state!=='menu')throw Error('front-end state changed to '+d2.state);
    if(d2.paused)throw Error('title front-end still paused after OPTIONS closed');
    if(!(d2.frames>f0))throw Error('menu was not repainted after OPTIONS closed');
    return 'open paused at frame '+f0+', closed resumed at frame '+d2.frames;
  });
  await add('T10 GAME SETTINGS rows bind to the existing settings store',function(){
    if(!P.openOptions())throw Error('panel did not open');
    UI.show('game-settings');
    var rows=doc.querySelectorAll('#fb016bViewGameSettings input[type=range]');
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
  await add('T13 player-facing diagnostics removed; release shown only in ABOUT; dev diagnostics stay dev-only',async function(){
    var w=await demoReady();
    await ensureMenu(w);
    if(!P.openOptions())throw Error('panel did not open');
    var txt=(panelText()||'');
    var banned=['Display mode','Service worker','Manifest current','PWA WINDOW','INSTALLED APP','in-scope window','FB-016B'];
    if(!FB.dev)banned=banned.concat(['Developer mode','DEV DIAGNOSTICS']);
    banned.forEach(function(s){
      if(txt.indexOf(s)>=0)throw Error('player-facing panel still shows "'+s+'"');
    });
    var head=(doc.querySelector('#fb016bPanel .fb016b-head')||{}).textContent||'';
    if(head.indexOf('fb016.')>=0||/RELEASE/i.test(head))throw Error('header shows release/diagnostic text: '+head);
    if(!FB.dev&&doc.getElementById('fb016bDiag'))throw Error('developer diagnostics button exists in normal mode');
    if(!FB.dev&&doc.getElementById('fb016bDiagPanel'))throw Error('dev diagnostics panel exists in normal mode');
    if(FB.dev&&!doc.getElementById('fb016bDiag'))throw Error('dev diagnostics entry missing in dev mode');
    ['main','game-settings','save'].forEach(function(v){
      UI.show(v);
      var t=doc.getElementById(v==='main'?'fb016bMain':'fb016bView'+(v==='save'?'Save':'GameSettings')).textContent;
      if(/fb016\.|Display mode|Service worker|Manifest current/i.test(t))throw Error(v+' view shows release/diagnostic text');
    });
    UI.show('about');
    var about=doc.getElementById('fb016bViewAbout').textContent;
    if(!/Release\s+fb\d{3}\.\d+\.\d+/.test(about))throw Error('ABOUT does not show a clean release identifier: '+about);
    if((about.match(/fb\d{3}\./g)||[]).length!==1)throw Error('ABOUT shows more than one release identifier: '+about);
    if(about.indexOf('Bean Boy Studios')<0)throw Error('Bean Boy Studios credit missing from ABOUT');
    if(/Display mode|Service worker|Manifest current|FB-016B/i.test(about))throw Error('ABOUT shows developer diagnostics: '+about);
    UI.close('test');
    await sleep(80);
    return 'clean; about shows '+about.replace(/\s+/g,' ').slice(0,140);
  });
  await add('T14 idle renderer: no animation loop or timer on menu / difficulty',async function(){
    var w=await demoReady();
    await ensureMenu(w);
    await sleep(150);
    var a=dbg(w);
    if(a.frameReq||a.blinkTimer)throw Error('loop active on menu: '+JSON.stringify(a));
    await sleep(1100);
    var b=dbg(w);
    if(b.frames!==a.frames)throw Error('menu repainted while idle ('+a.frames+' -> '+b.frames+')');
    return 'frames stable at '+b.frames+' over 1.1 s';
  });
  await add('T15 ten consecutive OPTIONS entry/exit cycles without page reload or DOM accumulation',async function(){
    var w=await demoReady();
    await ensureMenu(w);
    var token=Date.now()+'x';
    root.__fb016bReloadToken=token;
    var nodes0=doc.getElementsByTagName('*').length;
    for(var i=0;i<10;i++){
      if(!P.openOptions())throw Error('open failed on cycle '+i);
      await waitFor(function(){return dbg(w).paused;},1500,'pause cycle '+i);
      var d=dbg(w);
      if(!d.paused||d.frameReq||d.blinkTimer)throw Error('not paused on cycle '+i+': '+JSON.stringify(d));
      UI.show(i%2?'save':'main');
      UI.close('cycle');
      await waitFor(function(){return !UI.isOpen()&&!dbg(w).paused;},1500,'resume cycle '+i);
    }
    await sleep(150);
    var e=dbg(w);
    if(e.paused)throw Error('still paused after cycles');
    if(w!==demoWin())throw Error('title front-end replaced during cycles');
    if(root.__fb016bReloadToken!==token)throw Error('page reloaded during cycles');
    var nodes1=doc.getElementsByTagName('*').length;
    if(nodes1!==nodes0)throw Error('launcher DOM nodes changed ('+nodes0+' -> '+nodes1+')');
    if(doc.querySelectorAll('#fb016bPanel').length!==1||doc.querySelectorAll('#fb016bStyle').length!==1)throw Error('duplicate OPTIONS panel/style elements');
    return '10 cycles; DOM nodes '+nodes0+' -> '+nodes1;
  });
  await add('T16 incremental SHA-256 matches standard vectors across chunk sizes',async function(){
    var Sha=FB.update.Sha256,enc=new TextEncoder();
    var vectors=[['','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],['abc','ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq','248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1']];
    for(var v=0;v<vectors.length;v++){
      var bytes=enc.encode(vectors[v][0]);
      var h1=new Sha();h1.update(bytes);if(h1.hex()!==vectors[v][1])throw Error('vector '+v+' full failed');
      for(var cs=1;cs<=70;cs+=7){var h=new Sha();for(var p=0;p<bytes.length;p+=cs)h.update(bytes.subarray(p,Math.min(bytes.length,p+cs)));if(h.hex()!==vectors[v][1])throw Error('vector '+v+' chunk '+cs+' failed');}
    }
    var big=new Uint8Array(200000);for(var i=0;i<big.length;i++)big[i]=(i*31+7)&255;
    var hb=new Sha();for(var q=0;q<big.length;q+=7777)hb.update(big.subarray(q,Math.min(big.length,q+7777)));
    if(root.crypto&&root.crypto.subtle&&root.crypto.subtle.digest){
      var web=await root.crypto.subtle.digest('SHA-256',big);
      var hex='';new Uint8Array(web).forEach(function(b){hex+=(b<16?'0':'')+b.toString(16);});
      if(hb.hex()!==hex)throw Error('200 KB chunked hash differs from WebCrypto');
    }
    return '3 vectors x chunk sizes + 200 KB chunked';
  });
  await add('T17 release manifest validation rejects malformed manifests and tampered releases',async function(){
    var U=FB.update,mf=await U.loadManifest();
    if(!mf.ok)throw Error('manifest unavailable: '+mf.reason);
    var v=U.validateManifest(mf.manifest);if(!v.ok)throw Error('current manifest rejected: '+v.reason);
    var bad=JSON.parse(JSON.stringify(mf.manifest));bad.current='fb000.0.0';if(U.validateManifest(bad).ok)throw Error('missing current release accepted');
    bad=JSON.parse(JSON.stringify(mf.manifest));bad.releases[bad.current].assets[0].sha256='zz';if(U.validateManifest(bad).ok)throw Error('bad sha accepted');
    bad=JSON.parse(JSON.stringify(mf.manifest));bad.releases[bad.current].assets[0].path='../escape.js';if(U.validateManifest(bad).ok)throw Error('unsafe path accepted');
    bad=JSON.parse(JSON.stringify(mf.manifest));bad.releases[bad.current].totals.bytes+=1;if(U.validateManifest(bad).ok)throw Error('tampered totals accepted');
    var d1=await U.releaseDigest(mf.manifest.releases[mf.manifest.current]);
    var rel2=JSON.parse(JSON.stringify(mf.manifest.releases[mf.manifest.current]));rel2.assets[0].bytes+=1;
    var d2=await U.releaseDigest(rel2);if(!d1||d1===d2)throw Error('release digest did not change');
    return 'current ok; 4 invalid manifests rejected; digest '+d1.slice(0,12)+'\u2026';
  });
  await add('T18 diagnostic journal is bounded and keeps lastCompleted / lastError',async function(){
    var J=FB.update.journal,key=J.KEY;
    var saved=null;try{saved=root.localStorage.getItem(key);}catch(e){}
    try{
      for(var i=0;i<120;i++)J.event(i%20===0?'journal-error':'journal-test',{i:i,detail:'entry '+i},i%20===0?'error':undefined);
      var j=J.read();
      if(j.entries.length>50)throw Error('journal entries '+j.entries.length);
      if(JSON.stringify(j).length>12000)throw Error('journal size '+JSON.stringify(j).length);
      if(!j.lastError||j.lastError.where!=='journal-error')throw Error('lastError not recorded');
      J.event('journal-complete',{detail:'ok'},'complete');
      j=J.read();if(!j.lastCompleted||j.lastCompleted.op!=='journal-complete')throw Error('lastCompleted not recorded');
      return j.entries.length+' entries, '+JSON.stringify(j).length+' chars';
    }finally{
      try{if(saved===null)root.localStorage.removeItem(key);else root.localStorage.setItem(key,saved);}catch(e){}
    }
  });
  await add('T19 diagnostic report is compact text and dev diagnostics stay dev-only',async function(){
    if(!FB.dev)throw Error('selftest mode should enable dev diagnostics');
    if(root.FreebuffFB016CUI&&!UI.isOpen()&&!doc.getElementById('fb016bDiag')&&doc.querySelector('#fb016bPanel'))throw Error('dev diagnostics entry missing');
    var rep=await FB.diagnostics.report();
    ['D.U.M.B. PWA DIAGNOSTIC REPORT','serviceWorker:','releases:','journal:','lastCompleted:','lastError:'].forEach(function(s){if(rep.indexOf(s)<0)throw Error('report missing "'+s+'"');});
    if(rep.length>14000)throw Error('report too large: '+rep.length);
    return rep.split('\n').length+' lines, '+rep.length+' chars';
  });
  running=false;
  render();
  return results.slice();
}
function render(){
  var box=doc.getElementById('fb016cTestPanel');
  if(!box){
    box=doc.createElement('div');box.id='fb016cTestPanel';
    box.style.cssText='position:fixed;inset:0;z-index:95;display:flex;align-items:stretch;justify-content:center;padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));background:rgba(3,4,5,.94);box-sizing:border-box';
    var card=doc.createElement('div');
    card.style.cssText='display:flex;flex-direction:column;width:100%;max-width:760px;min-height:0;border:1px solid #5b6266;border-top:3px solid #a8321f;background:#14171a;color:#e3ded0;font-family:ui-monospace,Menlo,Consolas,monospace';
    var head=doc.createElement('div');
    head.style.cssText='flex:none;display:flex;align-items:center;gap:8px;padding:7px 9px;border-bottom:1px solid #3c4246;background:#1d2124;font:bold 11px ui-monospace,monospace;letter-spacing:.1em;color:#f0ead9';
    var t=doc.createElement('b');t.textContent='FB-016C SELF-TEST';t.style.marginRight='auto';head.appendChild(t);
    var close=doc.createElement('button');close.type='button';close.textContent='CLOSE';
    close.style.cssText='min-height:36px;padding:0 10px;border:1px solid #8a2a1e;border-radius:2px;background:#231614;color:#f2d896;font:bold 10px ui-monospace,monospace';
    close.onclick=function(){box.remove();};
    head.appendChild(close);card.appendChild(head);
    var pre=doc.createElement('pre');pre.id='fb016cTestOut';
    pre.style.cssText='flex:1;min-height:0;overflow:auto;margin:0;padding:9px 10px;font:11px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:#e3ded0';
    pre.textContent='Running\u2026';card.appendChild(pre);box.appendChild(card);doc.body.appendChild(box);
  }
  var out=doc.getElementById('fb016cTestOut');
  if(out){
    var pass=results.filter(function(r){return r.ok;}).length;
    out.textContent=results.map(function(r){return (r.ok?'PASS':'FAIL')+'  '+r.name+(r.detail?'\n      '+r.detail:'');}).join('\n')+'\n\n'+pass+' / '+results.length+' passed';
  }
}
var mode=/[?&]fb016=selftest\b/.test(String(root.location.search||''));
function boot(){
  if(mode){
    var go=function(){
      if(!root.FreebuffCampaignPage||!root.FreebuffFB016||!root.FreebuffFB016CUI){setTimeout(go,200);return;}
      run().catch(function(e){results.push({name:'runner',ok:false,detail:String(e&&e.message||e)});render();});
    };
    if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',go);else go();
  }
}
boot();
root.FreebuffFB016CTest={version:VERSION,run:run,results:function(){return results.slice();}};
})(typeof window!=='undefined'?window:globalThis);
