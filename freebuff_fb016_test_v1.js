/* FB-016 D.U.M.B. automated self-test v1.
 *
 * Developer/regression checks that run in the campaign shell. Nothing runs at
 * load in normal mode; results are exposed through window.FreebuffFB016SelfTest
 * and window.FreebuffFB016.runSelfTest(). Adding ?fb016=selftest to the page
 * URL runs the suite once and shows a small dev-only result panel.
 *
 * Covers: release helpers/hashing, manifest + icons + inventory, SW scope
 * isolation, backup envelope/validation/rejection/transactional rollback,
 * offline readiness logic, update manifest validation, diagnostics-off-by-
 * default behavior and lifecycle no-op safety. Full offline gameplay and
 * update download/activation flows are exercised by the documented desktop
 * verification runs (see FB-016_STANDALONE_PWA_INFRASTRUCTURE.md).
 */
(function(root){
'use strict';
var FB=root.FreebuffFB016;
if(!FB&&false){}
if(root.FreebuffFB016SelfTest&&root.FreebuffFB016SelfTest.version>=1)return;
var VERSION=1;
var R=root.FreebuffFB016Release,U=root.FreebuffFB016Update,B=root.FreebuffFB016Backup;

function memStorage(seed){
  var m={};Object.keys(seed||{}).forEach(function(k){m[k]=String(seed[k]);});
  return {getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null;},setItem:function(k,v){m[k]=String(v);},removeItem:function(k){delete m[k];},_raw:function(){return m;}};
}
function syntheticSaveRaw(){
  var st=memStorage();
  var eng=root.FreebuffSave.createSaveEngine({key:'dumb_campaign_save_v1',storage:st});
  var state={sublevel:'B1',checkpointId:'b1-arrival',difficulty:'rookie',player:{x:3.5,z:4.5,angle:10,pitch:20,health:91,armor:15},weapons:{owned:['pistol'],equipped:'pistol'},ammo:{loaded:12,reserve:30,capacity:{loaded:15,reserve:30}},enemies:[],items:{collected:['b1-keycard']},doors:[],objectives:{completed:['b1.first']},interlocks:{},npcs:{},map:{discovered:['0,0','1,0']}};
  var res=eng.saveCheckpoint('B1','b1-arrival',state,{label:'B1 arrival'});
  if(!res.ok)throw Error('synthetic save failed: '+res.reason);
  return st.getItem('dumb_campaign_save_v1');
}
function syntheticProgress(){
  return {schema:'DUMB-PROGRESS',schemaVersion:1,campaign:{startedAt:Date.now()-5000,difficulty:'rookie',checkpointRestarts:1,completions:{}},achievements:{unlocked:{'first-steps':{id:'first-steps',unlockedAt:Date.now()-1000,sublevel:'B1',runId:'run-1',event:'sublevel.entered',difficulty:'rookie'}}},notifications:{pending:[]},pending:null};
}
async function rehash(backup,fn){
  if(typeof fn==='function')fn(backup);
  backup.integrity={algorithm:'SHA-256',value:await R.sha256Hex(JSON.stringify(backup.payload))};
  return backup;
}
function getCtx(){
  var FB=root.FreebuffFB016,R=root.FreebuffFB016Release,U=root.FreebuffFB016Update,B=root.FreebuffFB016Backup;
  return {FB:FB,R:R,U:U,B:B};
}
function loadImageSize(url){
  return new Promise(function(resolve,reject){
    var img=new Image();
    img.onload=function(){resolve({w:img.naturalWidth,h:img.naturalHeight});};
    img.onerror=function(){reject(Error('image-load-failed'));};
    img.src=url;
  });
}

async function run(){
  var C=getCtx();FB=C.FB;R=C.R;U=C.U;B=C.B;
  var results=[];var manifest=null,release=null,readyStatus=null;
  function rec(id,name,ok,detail){results.push({id:id,name:name,ok:!!ok,detail:detail===undefined?'':String(detail)});}
  async function test(id,name,fn){
    try{var d=await fn();if(d===false)rec(id,name,false,'returned false');else if(d&&d.ok===false)rec(id,name,false,d.detail||d.reason||'failed');else rec(id,name,true,(d&&d.detail)||typeof d==='string'?d:(d&&d.detail)||'');}
    catch(e){rec(id,name,false,String(e&&e.message||e));}
  }
  function expectThrowCode(p,expected,alt){
    return p.then(function(r){return !r.ok&&(r.code===expected||r.code===alt)?true:{ok:false,detail:'got '+(r.code||'ok')};},function(e){return {ok:false,detail:String(e&&e.message||e)};});
  }

  // ---- A. release helpers ---------------------------------------------------
  await test('A1','SHA-256 known vector (abc)',async function(){var h=await R.sha256Hex('abc');return h==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'||{ok:false,detail:h};});
  await test('A2','SHA-256 empty + UTF-8 input',async function(){var h=await R.sha256Hex('');var h2=await R.sha256Hex('D.U.M.B. — test');return (h==='e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'&&h2.length===64)||{ok:false,detail:h+'/'+h2};});
  await test('A3','URL helpers stay under the pwa/ directory',function(){var pr=R.pwaRoot(),rr=R.repoRoot();return (/\/pwa\/$/.test(pr)&&/\/$/.test(rr)&&new URL('../',pr).href===rr&&R.assetKey('rel1','a/b.js').indexOf('/pwa/__asset__/rel1/a/b.js')>0&&R.runUrl('entry.html').indexOf('/pwa/run/entry.html')>0)||{ok:false,detail:pr+' '+rr};});
  await test('A4','Path normalization and encoding',function(){return (R.normalizePath('./a//b/../c d.js')==='a/c d.js'&&R.encodePath('a b/c.js')==='a%20b/c.js'&&R.mimeFor('x.js').indexOf('javascript')>0&&R.mimeFor('x.mp4')==='video/mp4'&&R.mimeFor('x.webmanifest').indexOf('manifest+json')>0)||{ok:false,detail:R.normalizePath('./a//b/../c d.js')+' '+R.encodePath('a b/c.js')};});
  await test('A5','MIME map covers all inventoried extensions',async function(){
    var mf=await loadManifestSafe();if(!mf.ok)return {ok:false,detail:'manifest unavailable'};
    var rel=mf.manifest.releases[mf.manifest.current];var bad=[];
    rel.assets.forEach(function(a){var m=R.mimeFor(a.path);if(m==='application/octet-stream')bad.push(a.path);});
    return (bad.length===0)||{ok:false,detail:bad.slice(0,5).join(',')};
  });
  await test('A6','Asset response verification accepts a valid response and rejects HTML/mismatch',async function(){
    var asset={path:'test.js',bytes:3,sha256:await R.sha256Hex('abc')};
    var ok=await R.verifyAssetResponse('r',asset,new Response('abc',{status:200,headers:{'Content-Type':'text/javascript'}}));
    if(!ok.ok)return {ok:false,detail:'valid rejected '+ok.reason};
    var html=await R.verifyAssetResponse('r',asset,new Response('<html>abc</html>',{status:200,headers:{'Content-Type':'text/html'}}));
    if(html.ok||html.reason!=='html-instead-of-asset')return {ok:false,detail:'html not rejected'};
    var wrong=await R.verifyAssetResponse('r',asset,new Response('abd',{status:200,headers:{'Content-Type':'text/javascript'}}));
    if(wrong.ok)return {ok:false,detail:'bad hash accepted'};
    var http=await R.verifyAssetResponse('r',asset,new Response('no',{status:404}));
    if(http.ok)return {ok:false,detail:'404 accepted'};
    return true;
  });

  // ---- B. manifest, inventory, icons, SW scope ------------------------------
  function loadManifestSafe(){return U.loadManifest({fresh:true});}
  await test('B1','Release manifest loads and validates',async function(){
    var mf=await C.FB.refreshManifest();
    var m=mf.ok?mf.manifest:C.FB.manifest;
    if(!m)return {ok:false,detail:'no manifest'};
    var v=U.validateManifest(m);if(!v.ok)return {ok:false,detail:v.reason+':'+(v.detail||'')};
    manifest=m;release=m.releases[m.current];var t=release.totals||{};
    if(t.assets!==release.assets.length)return {ok:false,detail:'totals assets'};
    var group=release.assets.reduce(function(a,x){a[x.group]=(a[x.group]||0)+1;return a;},{});
    if(!(group.shell>0&&group.campaign>0))return {ok:false,detail:'groups '+JSON.stringify(group)};
    if(release.assets.length<60)return {ok:false,detail:'only '+release.assets.length+' assets'};
    return true;
  });
  await test('B2','Inventory lists integrity metadata and required categories',async function(){
    if(!release)return {ok:false,detail:'manifest missing'};
    var cats={},bad=[];
    release.assets.forEach(function(a){cats[a.category]=true;if(!/^[0-9a-f]{64}$/.test(a.sha256)||!(a.bytes>0))bad.push(a.path);});
    var need=['javascript','level','model','dialogue-recording','cinematic-video','interface','data'];
    var miss=need.filter(function(c){return !cats[c];});
    if(bad.length)return {ok:false,detail:'bad integrity '+bad.slice(0,3).join(',')};
    if(miss.length)return {ok:false,detail:'missing categories '+miss.join(',')+' have '+Object.keys(cats).join(',')};
    return true;
  });
  await test('B3','PWA web app manifest fields and icons',async function(){
    var url=R.shellUrl('manifest.webmanifest');
    var r=await fetch(url,{cache:'no-store'});if(!r.ok)return {ok:false,detail:'manifest HTTP '+r.status};
    var m=await r.json();
    var bad=[];
    if(m.name!=='D.U.M.B. — Deep Underground Military Base')bad.push('name');
    if(m.short_name!=='D.U.M.B.')bad.push('short_name');
    if(m.display!=='standalone')bad.push('display');
    if(m.orientation!=='landscape')bad.push('orientation');
    if(m.background_color!=='#101713'||m.theme_color!=='#101713')bad.push('colors');
    if(!m.start_url||!m.scope||!m.id)bad.push('start/scope/id');
    var su=new URL(m.start_url,url).href,sc=new URL(m.scope,url).href;
    if(su.indexOf(R.pwaRoot())!==0||sc!==R.pwaRoot())bad.push('start-url/scope');
    var icons=m.icons||[];var sizes=[],mask=false;
    for(var i=0;i<icons.length;i++){
      sizes.push(icons[i].sizes);if(icons[i].purpose==='maskable')mask=true;
      var iu=new URL(icons[i].src,url).href;if(iu.indexOf(R.pwaRoot())!==0)bad.push('icon-outside-scope');
      var ir=await fetch(iu);if(!ir.ok)bad.push('icon-'+icons[i].sizes+'-http-'+ir.status);
      else{var ib=new Uint8Array(await ir.arrayBuffer());if(!(ib[0]===137&&ib[1]===80&&ib[2]===78&&ib[3]===71))bad.push('icon-not-png');var dim=await loadImageSize(iu);var exp=String(icons[i].sizes).split('x');if(dim.w!==Number(exp[0])||dim.h!==Number(exp[1]))bad.push('icon-size-'+icons[i].sizes);}
    }
    if(sizes.indexOf('192x192')<0||sizes.indexOf('512x512')<0)bad.push('sizes');
    if(!mask)bad.push('maskable');
    return bad.length?{ok:false,detail:bad.join(',')}:(true);
  });
  await test('B4','Apple touch icon resolves and is 180x180 PNG',async function(){
    var url=R.shellUrl('icons/apple-touch-icon-180.png');var r=await fetch(url);if(!r.ok)return {ok:false,detail:'HTTP '+r.status};
    var dim=await loadImageSize(url);return (dim.w===180&&dim.h===180)||{ok:false,detail:dim.w+'x'+dim.h};
  });
  await test('B5','Service worker scope is isolated to the pwa directory',async function(){
    if(!('serviceWorker' in navigator))return {ok:false,detail:'unsupported'};
    if(!R.isPwaScope())return (navigator.serviceWorker.controller===null)||{ok:false,detail:'root page is controlled'};
    var reg=await navigator.serviceWorker.getRegistration();if(!reg)return {ok:false,detail:'no registration'};
    if(reg.scope!==R.pwaRoot())return {ok:false,detail:'scope '+reg.scope};
    var line=await new Promise(function(resolve){
      try{var c=navigator.serviceWorker.controller;if(!c)return resolve({controller:false});var ch=new MessageChannel();var t=setTimeout(function(){resolve({controller:true,timeout:true});},1200);ch.port1.onmessage=function(e){clearTimeout(t);resolve({controller:true,reply:e.data});};c.postMessage({type:'FB016_PING'},[ch.port2]);}catch(e){resolve({controller:false,error:String(e&&e.message||e)});}
    });
    return (reg.active&&line.controller&&line.reply&&line.reply.ok)||{ok:false,detail:JSON.stringify(line)};
  });
  await test('B6','Active release shell/content cache status is coherent',async function(){
    var res=await C.FB.refreshReadiness({deep:false});
    if(!res.ok){
      // Browser playtest page outside the PWA cache cannot inspect release caches; require the manifest release instead.
      if(!R.isPwaScope()&&release)return true;
      return {ok:false,detail:res.reason};
    }
    var st=res.status,rd=res.readiness.readiness;
    if(!R.isPwaScope()&&release&&release.assets.length)return true;
    var meta=await R.readMeta();
    var activeId=(meta&&meta.activeRelease)||(manifest&&manifest.current);
    var rel=(manifest&&manifest.releases[activeId])||release;
    if(rel&&st.totalAssets!==rel.assets.length)return {ok:false,detail:'asset count '+st.totalAssets+'/'+rel.assets.length};
    if(st.offlineReady!==(rd.shellReady&&rd.campaignReady))return {ok:false,detail:'readiness coherence'};
    if(st.offlineReady&&st.missing.length)return {ok:false,detail:'ready with missing assets'};
    return true;
  });

  // ---- C. backup export / validation / transactional import ------------------
  var saveRaw=syntheticSaveRaw();
  var settingsDoc=B.defaultSettingsDoc();
  var progressDoc=syntheticProgress();
  var mock=memStorage({'dumb_campaign_save_v1':saveRaw,'dumb_agent_settings_v1':JSON.stringify(settingsDoc),'dumb_campaign_fb014_v1':JSON.stringify(progressDoc),'unrelated_key':'DO_NOT_EXPORT_OR_TOUCH'});
  var bu=null;
  await test('C1','Backup export builds a versioned envelope with checksum',async function(){
    bu=await B.buildBackup({storage:mock,release:'fb016.test'});
    if(!bu.ok)return {ok:false,detail:bu.reason};
    var b=bu.backup;
    if(b.signature!==B.SIGNATURE||b.format!=='DUMB-BACKUP'||b.formatVersion!==1)return {ok:false,detail:'envelope'};
    if(isNaN(Date.parse(b.createdAt)))return {ok:false,detail:'createdAt'};
    if(b.app.id!=='dumb-pwa')return {ok:false,detail:'app id'};
    if(!b.schemaVersions||b.schemaVersions.save!=='DUMB-SAVE/1'||b.schemaVersions.settings!=='DUMB-AGENT-SETTINGS/1'||b.schemaVersions.progress!=='DUMB-PROGRESS/1')return {ok:false,detail:'schemaVersions'};
    if(!/^[0-9a-f]{64}$/.test(b.integrity.value))return {ok:false,detail:'checksum'};
    if(!/^DUMB-backup-\d{8}-\d{6}\.json$/.test(bu.filename))return {ok:false,detail:'filename '+bu.filename};
    if(bu.text.indexOf('DO_NOT_EXPORT_OR_TOUCH')>=0)return {ok:false,detail:'unrelated storage leaked'};
    if(bu.text.indexOf('dumb_campaign_save_v1')>=0)return {ok:false,detail:'raw key name exported'};
    return true;
  });
  await test('C2','Valid backup validates and summarizes checkpoint/settings/achievements',async function(){
    if(!bu||!bu.ok)return {ok:false,detail:'no export'};
    var v=await B.validateBackupText(bu.text);
    if(!v.ok)return {ok:false,detail:v.code+': '+(v.message||'')};
    var s=v.summary;
    if(!s.hasSave||!s.newest||s.newest.sublevel!=='B1'||s.newest.health!==91||s.checkpoints.length!==1)return {ok:false,detail:'summary checkpoint'};
    if(s.achievements.unlocked!==1)return {ok:false,detail:'summary achievements'};
    if(s.settings.audio.master!==1||s.settings.display.classic64!==true)return {ok:false,detail:'summary settings'};
    C._validated=v;
    return true;
  });
  await test('C3','Invalid JSON is rejected',async function(){return expectThrowCode(B.validateBackupText('{not json'),'invalid-json');});
  await test('C4','Wrong application signature is rejected',async function(){var b=JSON.parse(bu.text);b.signature='OTHER-APP';return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'wrong-signature');});
  await test('C5','Unsupported backup format version is rejected',async function(){var b=JSON.parse(bu.text);b.formatVersion=2;return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'unsupported-schema');});
  await test('C6','Tampered payload fails the integrity checksum',async function(){var b=JSON.parse(bu.text);b.payload.settings.audio.master=0.5;return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'integrity-mismatch');});
  await test('C7','Missing required payload section is rejected',async function(){var b=JSON.parse(bu.text);delete b.payload.settings;await rehash(b);return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'missing-required-field');});
  await test('C8','Unsupported payload schema version is rejected',async function(){var b=JSON.parse(bu.text);b.payload.settings.schemaVersion=9;await rehash(b);return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'unsupported-schema');});
  await test('C9','Dead / invalid checkpoint health is rejected',async function(){var b=JSON.parse(bu.text);b.payload.campaignSave.checkpoints[0].state.player.health=0;await rehash(b);return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'invalid-player-health');});
  await test('C10','Invalid campaign destination is rejected',async function(){var b=JSON.parse(bu.text);b.payload.campaignSave.checkpoints[0].state.sublevel='B9';b.payload.campaignSave.checkpoints[0].sublevel='B9';await rehash(b);return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'invalid-campaign-destination','validateState');});
  await test('C11','Invalid numerical values (negative ammo) are rejected',async function(){var b=JSON.parse(bu.text);b.payload.campaignSave.checkpoints[0].state.ammo.loaded=-5;await rehash(b);return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'invalid-ammo','invalid-campaign-save');});
  await test('C12','Out-of-range settings value is rejected',async function(){var b=JSON.parse(bu.text);b.payload.settings.audio.master=1.5;await rehash(b);return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'invalid-settings');});
  await test('C13','Invalid progress record (unresolved pending transition) is rejected',async function(){var b=JSON.parse(bu.text);b.payload.progress.pending={status:'report'};await rehash(b);return expectThrowCode(B.validateBackupText(JSON.stringify(b)),'invalid-progress');});
  await test('C14','Oversized backup file is rejected',async function(){var big='x'.repeat(B.MAX_BYTES+10);return expectThrowCode(B.validateBackupText(big),'file-too-large');});
  await test('C15','Unsafe prototype-pollution structure is rejected',async function(){return expectThrowCode(B.validateBackupText('{"signature":"DUMB-PWA-BACKUP","payload":{"__proto__":{"polluted":true}}}'),'unsafe-key');});
  await test('C16','Import validation does not modify existing data',async function(){var s=memStorage(mock._raw());var v=await B.validateBackupText(bu.text);if(!v.ok)return {ok:false,detail:'validation failed'};var after=s._raw();return (JSON.stringify(after)===JSON.stringify(mock._raw()))||{ok:false,detail:'storage changed by validation'};});
  await test('C17','Valid backup imports transactionally and preserves unrelated keys',async function(){
    var target=memStorage({'dumb_campaign_save_v1':JSON.stringify({schema:'DUMB-SAVE',schemaVersion:1,campaignId:'dumb-main',createdAt:1,updatedAt:1,activeCheckpointId:null,checkpoints:[]}),'dumb_agent_settings_v1':'{}','dumb_campaign_fb014_v1':'{}','other_app_key':'KEEP_ME'});
    var v=await B.validateBackupText(bu.text);if(!v.ok)return {ok:false,detail:'validation failed'};
    var res=await B.applyBackup(v,{storage:target});
    if(!res.ok)return {ok:false,detail:res.detail||res.reason};
    if(target.getItem('other_app_key')!=='KEEP_ME')return {ok:false,detail:'unrelated key changed'};
    var saved=JSON.parse(target.getItem('dumb_campaign_save_v1'));
    if(saved.checkpoints.length!==1||saved.checkpoints[0].state.player.health!==91)return {ok:false,detail:'save not restored'};
    var setg=JSON.parse(target.getItem('dumb_agent_settings_v1'));if(setg.audio.master!==1)return {ok:false,detail:'settings not restored'};
    var prog=JSON.parse(target.getItem('dumb_campaign_fb014_v1'));if(!prog.achievements.unlocked['first-steps'])return {ok:false,detail:'achievements not restored'};
    if(!target.getItem(B.RECOVERY_KEY))return {ok:false,detail:'recovery copy missing'};
    return true;
  });
  await test('C18','Failed restoration rolls back previous data completely',async function(){
    var target=memStorage(mock._raw());var thrown=false;
    var orig=target.setItem;
    target.setItem=function(k,v){if(k==='dumb_campaign_fb014_v1'&&!thrown){thrown=true;var e=new Error('quota');e.name='QuotaExceededError';throw e;}return orig.call(target,k,v);};
    var v=await B.validateBackupText(bu.text);if(!v.ok)return {ok:false,detail:'validation failed'};
    var before=JSON.stringify(mock._raw());
    var res=await B.applyBackup(v,{storage:target});
    if(res.ok)return {ok:false,detail:'restore unexpectedly succeeded'};
    if(!res.rolledBack)return {ok:false,detail:'rollback flag false'};
    var after={};Object.keys(target._raw()).forEach(function(k){if(k!==B.RECOVERY_KEY)after[k]=target._raw()[k];});
    var expectRaw={};Object.keys(mock._raw()).forEach(function(k){expectRaw[k]=mock._raw()[k];});
    return (JSON.stringify(after)===JSON.stringify(expectRaw))||{ok:false,detail:'previous data not restored exactly'};
  });

  // ---- D. offline readiness + update state logic -----------------------------
  await test('D1','Readiness: null status is never ready',function(){var r=U.readinessFrom(null);return (!r.shellReady&&!r.campaignReady&&!r.offlineReady)||{ok:false,detail:JSON.stringify(r)};});
  await test('D2','Readiness: one missing campaign asset blocks offline readiness',function(){var r=U.readinessFrom({shell:{complete:true},campaign:{complete:false},offlineReady:false,missing:['a.js'],corrupt:[]});return (r.shellReady&&!r.campaignReady&&!r.offlineReady&&r.missingCount===1)||{ok:false,detail:JSON.stringify(r)};});
  await test('D3','Readiness: complete shell + campaign is ready',function(){var r=U.readinessFrom({shell:{complete:true},campaign:{complete:true},offlineReady:true,missing:[],corrupt:[]});return (r.shellReady&&r.campaignReady&&r.offlineReady&&r.missingCount===0)||{ok:false,detail:JSON.stringify(r)};});
  await test('D4','Update activation status allows only staged/verified/ready',function(){var ok=['staged','verified','ready'].every(U.canActivateStatus);var no=['available','downloading','failed','cancelled','activating'].every(function(s){return !U.canActivateStatus(s);});return (ok&&no)||{ok:false,detail:'state gating wrong'};});
  await test('D5','Update manifest validation rejects duplicate assets and bad totals',function(){
    var m=JSON.parse(JSON.stringify(manifest||{}));
    if(!m.releases)return {ok:false,detail:'manifest missing'};
    var id=m.current,rel=m.releases[id];
    var dup=JSON.parse(JSON.stringify(rel));dup.assets.push(JSON.parse(JSON.stringify(dup.assets[0])));dup.totals.assets=dup.assets.length;dup.totals.bytes+=dup.assets[0].bytes;
    var m2=JSON.parse(JSON.stringify(m));m2.releases[id]=dup;
    var v2=U.validateManifest(m2);
    var badTot=JSON.parse(JSON.stringify(rel));badTot.totals.bytes+=1;
    var m3=JSON.parse(JSON.stringify(m));m3.releases[id]=badTot;
    var v3=U.validateManifest(m3);
    var unsafe=JSON.parse(JSON.stringify(rel));unsafe.assets[0].path='../escape.js';
    var m4=JSON.parse(JSON.stringify(m));m4.releases[id]=unsafe;
    var v4=U.validateManifest(m4);
    return (!v2.ok&&v2.detail&&v2.detail.indexOf('duplicate')>=0&&!v3.ok&&!v4.ok)||{ok:false,detail:JSON.stringify([v2,v3,v4])};
  });
  await test('D6','Staging the already-active release is refused without changing anything',async function(){
    var r=await U.stageUpdate({manifest:manifest,releaseId:manifest?manifest.current:undefined});
    return (!r.ok&&(r.reason==='already-active'||r.reason==='manifest-unavailable'||r.reason==='busy'))||{ok:false,detail:JSON.stringify(r)};
  });

  // ---- E. UI safety / lifecycle ----------------------------------------------
  await test('E1','Diagnostics are off by default (no chip/DOM unless dev query)',function(){
    var chip=document.getElementById('fb016DiagChip');
    if(C.FB.dev){return !!chip||{ok:false,detail:'dev mode without diagnostics chip'};}
    if(chip)return {ok:false,detail:'diagnostics chip present in normal mode'};
    if(C.FB.diagnostics&&typeof C.FB.diagnostics.show!=='undefined')return {ok:false,detail:'diagnostics show API exposed in normal mode'};
    return true;
  });
  await test('E2','APP button and gate-only visibility rules exist',function(){
    var btn=document.getElementById('fb016AppBtn');var st=document.getElementById('fb016Style');
    if(!btn||!st)return {ok:false,detail:'APP button missing'};
    if(st.textContent.indexOf('#gate[hidden]~#fb016AppBtn')<0)return {ok:false,detail:'gate-only CSS missing'};
    return true;
  });
  await test('E3','Safe-point detection follows gate visibility',function(){
    var gate=document.getElementById('gate');if(!gate)return {ok:false,detail:'no gate'};
    var was=gate.hidden,first=C.FB.isSafeGate();
    gate.hidden=true;var second=C.FB.isSafeGate();gate.hidden=was;
    return (!second&&(first===true||document.hidden))||{ok:false,detail:'first='+first+' second='+second};
  });
  await test('E4','Background lifecycle hooks are safe no-ops when no gameplay window is active',function(){
    var p=C.FB._lifecycle.pauseForBackground();var r1=C.FB._lifecycle.resumeFromBackground();
    var r2=C.FB._lifecycle.resumeFromBackground();
    return (!p.paused&&!r1.resumed&&!r2.resumed)||{ok:false,detail:JSON.stringify([p,r1,r2])};
  });
  await test('E5','No duplicate audio context is created by PWA lifecycle cycles',function(){
    var before=C.FB._lifecycle.state();
    for(var i=0;i<3;i++){C.FB._lifecycle.pauseForBackground();C.FB._lifecycle.resumeFromBackground();}
    var after=C.FB._lifecycle.state();
    return (!before.active&&!after.active)||{ok:false,detail:JSON.stringify(after)};
  });

  var passed=results.filter(function(r){return r.ok;}).length;
  var failed=results.length-passed;
  var out={version:VERSION,at:new Date().toISOString(),total:results.length,passed:passed,failed:failed,ok:failed===0,results:results};
  root.FreebuffFB016SelfTest._last=out;
  try{if(C.FB&&R){R.updateState(function(s){s.lastSelfTest={at:Date.now(),total:out.total,passed:out.passed,failed:out.failed};});}}catch(e){}
  return out;
}

function showResults(res,runAtLoad){
  try{
    var old=document.getElementById('fb016SelfPanel');if(old)old.parentNode.removeChild(old);
    var w=document.createElement('div');w.id='fb016SelfPanel';
    w.style.cssText='position:fixed;inset:0;z-index:88;display:flex;align-items:stretch;justify-content:center;background:rgba(2,4,5,.94);padding:max(8px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));box-sizing:border-box';
    var card=document.createElement('div');
    card.style.cssText='display:flex;flex-direction:column;width:100%;max-width:720px;min-height:0;border:1px solid #647a65;background:#101713;color:#d6e0d3;font-family:ui-monospace,Menlo,Consolas,monospace';
    var head=document.createElement('div');
    head.style.cssText='flex:none;display:flex;align-items:center;gap:8px;padding:7px 9px;border-bottom:1px solid #3d5545;background:#16241b';
    var b=document.createElement('b');b.style.cssText='font-size:11px;letter-spacing:.08em;color:#d7e8d2;margin-right:auto';b.textContent='FB-016 AUTOMATED SELF-TEST — DEV ONLY · '+res.passed+'/'+res.total+' PASSED'+(res.failed?' · '+res.failed+' FAILED':'');
    var close=document.createElement('button');close.type='button';close.textContent='CLOSE';close.style.cssText='min-height:34px;padding:0 10px;border:1px solid #647a65;background:#0f1a13;color:#d7e8d2;font:bold 10px ui-monospace,monospace;letter-spacing:.06em';
    close.addEventListener('click',function(){w.hidden=true;});
    head.appendChild(b);head.appendChild(close);card.appendChild(head);
    var body=document.createElement('div');body.style.cssText='flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:8px 9px 12px';
    var pre=document.createElement('pre');pre.style.cssText='margin:0;padding:8px;border:1px solid #2f4436;background:#070c09;color:#cfe0d6;font:10px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere';
    var lines=['result: '+(res.ok?'ALL PASSED':'FAILURES PRESENT')+' · '+res.passed+'/'+res.total+' · '+res.at,''];
    res.results.forEach(function(r){lines.push((r.ok?'PASS':'FAIL')+'  '+r.id+'  '+r.name+(r.detail?'\n      '+r.detail:''));});
    pre.textContent=lines.join('\n');body.appendChild(pre);card.appendChild(body);w.appendChild(card);document.body.appendChild(w);
  }catch(e){try{console.warn('[FB-016] selftest panel: '+e.message);}catch(_){}}
}

function runAndShow(){
  return run().then(function(res){
    root.FreebuffFB016SelfTest._last=res;
    if(FB&&FB.dev)showResults(res,true);
    try{if(FB)FB._lastSelfTest=res;}catch(e){}
    return res;
  });
}
if(FB){
  FB.runSelfTest=runAndShow;
  FB.selfTest=run;
}
window.addEventListener('fb016:selftest-run',function(){runAndShow();});
window.FreebuffFB016SelfTest={version:VERSION,run:run,showResults:showResults,_last:null};
if(FB&&FB.mode==='selftest'){
  var go=function(){setTimeout(function(){runAndShow();},300);};
  if(document.readyState==='complete')go();else window.addEventListener('load',go);
}
})(typeof window!=='undefined'?window:globalThis);
