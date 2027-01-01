/* FB-015 developer acoustic test mode v1 (runs INSIDE the B1 gameplay window).
 * Loaded ONLY by the FB-015 campaign page extension when the playtest URL asks
 * for acoustic test mode (?fb015=acoustic). Never loaded in normal gameplay.
 *
 * Uses the real B1 map, hinged doors, player pose and FB-015 audio manager.
 * Diagnostic sounds are generated procedurally in this file and are clearly
 * identified as diagnostic assets (owner 'FB015-DIAG', metadata.diagnostic).
 * No approved recording, enemy, NPC or level asset is added or changed.
 *
 * Public: window.FreebuffFB015Acoustic
 *   enable(), disable(), status(), results(), inspect(id),
 *   demoStationary(), demoMover(), demoDistance(), demoLeftRight(),
 *   demoDoor(action), demoWall(), demoMulti(count), demoDialogue(duck),
 *   demoCancelDialogue(), demoPause(), demoResume(), demoCleanup(),
 *   selfTest() -> Promise<{passed, failed, results}>
 */
(function(win){
'use strict';
var doc=win.document;
if(win.FreebuffFB015Acoustic&&win.FreebuffFB015Acoustic.version>=1)return;
var OWNER='FB015-DIAG';
var ST={version:1,enabled:false,moverTimer:null,moverPath:[],moverSeg:0,moverT:0,moverDir:1,diagDoor:null,diagDoorSaved:null,panel:null,readout:null,resultsEl:null,lastAction:'Ready.',savedPose:null,savedLimits:null,savedVolumes:null,lastResults:null,selfTestRunning:false};
var MGR=null;
function mgr(){if(MGR)return MGR;try{MGR=win.FreebuffAudioManager&&win.FreebuffAudioManager.getInstance?win.FreebuffAudioManager.getInstance(win):null;}catch(e){}return MGR;}
function MPU(){try{return (typeof M==='number'&&isFinite(M))?M:2.8;}catch(e){return 2.8;}}
function hasWorld(){try{return typeof tileAt==='function'&&typeof player==='object'&&player;}catch(e){return false;}}
function sleep(ms){return new Promise(function(r){win.setTimeout(r,ms);});}
function nowMs(){try{return win.performance.now();}catch(e){return Date.now();}}
function log(msg){ST.lastAction=String(msg);try{console.log('[FB-015 acoustic] '+msg);}catch(e){}updateReadout();}

// ---- clearly-labelled diagnostic buffers -----------------------------------
function makeDiagBuffers(){
  var m=mgr();if(!m)return null;
  var out={};
  out.loop=m.createProceduralAsset('fb015-diag:loop',function(c){
    var sr=24000,dur=4,n=sr*dur,b=c.createBuffer(1,n,sr),a=b.getChannelData(0);
    for(var i=0;i<n;i++){
      var t=i/sr;
      var trem=0.78+0.22*Math.sin(2*Math.PI*0.5*t);
      a[i]=0.30*trem*(Math.sin(2*Math.PI*220*t)+0.5*Math.sin(2*Math.PI*330*t)+0.25*Math.sin(2*Math.PI*440*t));
    }
    return b;
  },{owner:OWNER});
  out.mover=m.createProceduralAsset('fb015-diag:mover',function(c){
    var sr=24000,dur=3,n=sr*dur,b=c.createBuffer(1,n,sr),a=b.getChannelData(0);
    for(var p=0;p<3;p++){
      var at=(p*1.0)*sr;
      for(var j=0;j<sr*0.42&&at+j<n;j++){
        var t=j/sr,env=Math.min(1,t*140)*Math.exp(-t*7);
        a[at+j]+=env*(0.34*Math.sin(2*Math.PI*660*t)+0.12*Math.sin(2*Math.PI*1320*t));
      }
    }
    return b;
  },{owner:OWNER});
  out.voice=m.createProceduralAsset('fb015-diag:dialogue',function(c){
    var sr=24000,dur=2.4,n=sr*dur,b=c.createBuffer(1,n,sr),a=b.getChannelData(0);
    for(var i=0;i<n;i++){
      var t=i/sr;
      var seg=Math.floor(t*2.5)%4;
      var f=[330,392,440,294][seg];
      var env=Math.min(1,t*8,(dur-t)*8)*(0.55+0.45*Math.sin(2*Math.PI*5*t)*0.3+0.2*Math.sin(2*Math.PI*2*t));
      var gate=(t%0.4)<0.3?1:0.15;
      a[i]=0.20*env*gate*(Math.sin(2*Math.PI*f*t)+0.35*Math.sin(2*Math.PI*f*2*t)+0.15*Math.sin(2*Math.PI*f*3*t));
    }
    return b;
  },{owner:OWNER});
  out.groan=m.createProceduralAsset('fb015-diag:incidental',function(c){
    var sr=24000,dur=0.7,n=sr*dur,b=c.createBuffer(1,n,sr),a=b.getChannelData(0);var seed=12345,low=0;
    for(var i=0;i<n;i++){var t=i/sr;seed=(Math.imul(seed,1664525)+1013904223)>>>0;var w=seed/4294967296*2-1;low+=0.08*(w-low);
      var env=Math.min(1,t*30)*Math.exp(-t*3.2);a[i]=env*(0.22*low*6+0.16*Math.sin(2*Math.PI*(120-40*t)*t));}
    return b;
  },{owner:OWNER});
  out.ping=m.createProceduralAsset('fb015-diag:ping',function(c){
    var sr=24000,n=Math.floor(sr*0.18),b=c.createBuffer(1,n,sr),a=b.getChannelData(0);
    for(var i=0;i<n;i++){var t=i/sr;a[i]=Math.min(1,t*600)*Math.exp(-t*40)*0.3*Math.sin(2*Math.PI*880*t);}
    return b;
  },{owner:OWNER});
  return out;
}
var BUFFERS=null;
function buffers(){if(!BUFFERS)BUFFERS=makeDiagBuffers();return BUFFERS;}

// ---- real B1 geometry helpers ----------------------------------------------
function tileOpen(tx,ty){try{return tileAt(tx,ty)==='0';}catch(e){return false;}}
function playerTile(){return {x:Math.floor(player.x),y:Math.floor(player.y)};}
function bfsOpen(startTx,startTy,maxSteps,limit){
  var out=[],q=[{x:startTx,y:startTy,d:0}],seen={};seen[startTx+','+startTy]=true;
  var dirs=[[1,0],[-1,0],[0,1],[0,-1]];
  for(var i=0;i<q.length&&out.length<(limit||40);i++){
    var cur=q[i];out.push(cur);
    if(cur.d>=maxSteps)continue;
    for(var k=0;k<4;k++){
      var nx=cur.x+dirs[k][0],ny=cur.y+dirs[k][1],key=nx+','+ny;
      if(seen[key]||!tileOpen(nx,ny))continue;seen[key]=true;q.push({x:nx,y:ny,d:cur.d+1});
    }
  }
  return out;
}
function nearestOpenTile(){
  var p=playerTile();
  if(tileOpen(p.x,p.y))return p;
  var list=bfsOpen(p.x,p.y,6,1);return list.length?list[0]:p;
}
function straightRun(tx,ty,max){
  var dirs=[[1,0],[-1,0],[0,1],[0,-1]],best=[];
  for(var d=0;d<4;d++){
    var run=[{x:tx,y:ty}];
    for(var i=1;i<=max;i++){var nx=tx+dirs[d][0]*i,ny=ty+dirs[d][1]*i;if(!tileOpen(nx,ny))break;run.push({x:nx,y:ny});}
    if(run.length>best.length)best=run;
  }
  return best;
}
function wallRunsTiles(ax,ay,bx,by){
  var x=Math.floor(ax),y=Math.floor(ay),ex=Math.floor(bx),ey=Math.floor(by);
  if(x===ex&&y===ey)return 0;
  var dx=bx-ax,dy=by-ay,sx=Math.sign(dx),sy=Math.sign(dy);
  var tdx=dx===0?Infinity:Math.abs(1/dx),tdy=dy===0?Infinity:Math.abs(1/dy);
  var tmx=dx===0?Infinity:(dx<0?ax-x:x+1-ax)*tdx,tmy=dy===0?Infinity:(dy<0?ay-y:y+1-ay)*tdy;
  var inSolid=!tileOpen(x,y),runs=0,steps=0;
  while((x!==ex||y!==ey)&&steps++<128){
    if(Math.abs(tmx-tmy)<1e-9){x+=sx;y+=sy;tmx+=tdx;tmy+=tdy;}
    else if(tmx<tmy){x+=sx;tmx+=tdx;}else{y+=sy;tmy+=tdy;}
    if(x===ex&&y===ey)break;
    var solid=!tileOpen(x,y);if(solid&&!inSolid)runs++;inSolid=solid;
  }
  return runs;
}
function findWallPair(){
  var start=nearestOpenTile(),cands=bfsOpen(start.x,start.y,6,80),dirs=[[1,0],[-1,0],[0,1],[0,-1]];
  for(var c=0;c<cands.length;c++){
    var a=cands[c];
    for(var d=0;d<4;d++){
      var wx=a.x+dirs[d][0],wy=a.y+dirs[d][1],bx=a.x+dirs[d][0]*2,by=a.y+dirs[d][1]*2;
      if(!tileOpen(wx,wy)&&tileOpen(bx,by)&&wallRunsTiles(a.x+0.5,a.y+0.5,bx+0.5,by+0.5)===1){
        return {a:{x:a.x+0.5,y:a.y+0.5},b:{x:bx+0.5,y:by+0.5}};
      }
    }
  }
  return null;
}
function findDoorSetup(){
  try{
    if(typeof doors==='undefined'||!doors||!doors.length)return null;
    var pt=playerTile(),best=null,bestD=Infinity;
    for(var i=0;i<doors.length;i++){
      var d=doors[i];
      var s1,s2;
      if(d.axis==='x'){s1={x:d.x,y:d.y-1};s2={x:d.x,y:d.y+1};}
      else{s1={x:d.x-1,y:d.y};s2={x:d.x+1,y:d.y};}
      if(!tileOpen(s1.x,s1.y)||!tileOpen(s2.x,s2.y))continue;
      var dist=Math.hypot(d.x-pt.x,d.y-pt.y);
      if(dist<bestD){bestD=dist;best={door:d,near:s1,far:s2};}
    }
    if(!best)return null;
    var d2=best.door;
    var nA={x:best.near.x+0.5,y:best.near.y+0.5},nB={x:best.far.x+0.5,y:best.far.y+0.5};
    return {door:d2,near:nA,far:nB,angle:Math.atan2(nB.y-nA.y,nB.x-nA.x)};
  }catch(e){return null;}
}
function teleportPlayer(tx,ty,angle){
  try{
    if(!ST.savedPose)ST.savedPose={x:player.x,y:player.y,angle:player.angle,pitch:player.pitch||0};
    player.x=tx;player.y=ty;player.angle=angle;player.pitch=0;
    if(typeof resetSticks==='function')try{resetSticks();}catch(e){}
    var m=mgr();if(m)m.updateListener(tx*MPU(),ty*MPU(),angle);
    return true;
  }catch(e){return false;}
}
function restorePose(){
  try{if(ST.savedPose&&typeof player==='object'&&player){player.x=ST.savedPose.x;player.y=ST.savedPose.y;player.angle=ST.savedPose.angle;player.pitch=ST.savedPose.pitch||0;}}catch(e){}
}
function registerLoopEmitter(id,posTiles,opt){
  var m=mgr(),b=buffers();if(!m||!b)return null;
  opt=opt||{};
  var res=m.registerEmitter({
    id:id,owner:OWNER,category:'ambience',route:'ambience',priority:opt.priority||5,
    buffer:opt.buffer||b.loop,position:{x:posTiles.x*MPU(),y:posTiles.y*MPU()},
    baseGain:opt.baseGain===undefined?0.34:opt.baseGain,range:opt.range||16,refDistance:0.5,rolloff:opt.rolloff||'quadratic',minGain:0,maxGain:1,
    baseCutoff:opt.baseCutoff===undefined?4500:opt.baseCutoff,startOffset:0,fadeMs:160,hysteresis:0.10,smoothTau:0.10,
    occlusion:opt.occlusion!==false,metadata:{diagnostic:true,fb015:'acoustic-test',label:opt.label||id}
  });
  return res&&res.ok?m.inspectEmitter(id):null;
}

// ---- demo actions ----------------------------------------------------------
function demoStationary(){
  var m=mgr();if(!m||!hasWorld())return {ok:false,reason:'not-ready'};
  if(m.inspectEmitter('diag:loop'))return {ok:true,already:true,emitter:m.inspectEmitter('diag:loop')};
  var pt=nearestOpenTile(),run=straightRun(pt.x,pt.y,3);
  var target=run.length>2?run[Math.min(2,run.length-1)]:pt;
  var e=registerLoopEmitter('diag:loop',{x:target.x+0.5,y:target.y+0.5},{label:'Stationary diagnostic loop (diag asset)'});
  log('Stationary diagnostic loop at tile '+target.x+','+target.y+' — inspect diag:loop.');
  return {ok:true,emitter:e};
}
function demoMover(){
  var m=mgr();if(!m||!hasWorld())return {ok:false,reason:'not-ready'};
  if(ST.moverTimer){return {ok:true,already:true};}
  var pt=nearestOpenTile(),run=straightRun(pt.x,pt.y,5);
  if(run.length<2)return {ok:false,reason:'no-open-run'};
  var path=run.map(function(t){return {x:(t.x+0.5)*MPU(),y:(t.y+0.5)*MPU()};});
  // start the mover at the far end so it moves toward Frank
  path.reverse();
  ST.moverPath=path;ST.moverSeg=0;ST.moverT=0;ST.moverDir=1;
  var b=buffers();
  m.registerEmitter({id:'diag:mover',owner:OWNER,category:'ambience',route:'ambience',priority:5,buffer:b.mover,
    position:{x:path[0].x,y:path[0].y},baseGain:0.5,range:20,refDistance:0.5,rolloff:'quadratic',minGain:0,maxGain:1,baseCutoff:4500,
    fadeMs:140,hysteresis:0.1,occlusion:true,metadata:{diagnostic:true,label:'Moving diagnostic emitter (diag asset)'}});
  ST.moverTimer=win.setInterval(function(){
    try{
      if(!ST.moverPath.length)return;
      var a=ST.moverPath[ST.moverSeg],b2=ST.moverPath[ST.moverSeg+1];
      if(!b2){ST.moverSeg=0;return;}
      var len=Math.hypot(b2.x-a.x,b2.y-a.y)||1;
      ST.moverT+=0.35/len;
      if(ST.moverT>=1){ST.moverT=0;ST.moverSeg++;if(ST.moverSeg>=ST.moverPath.length-1){ST.moverPath.reverse();ST.moverSeg=0;}}
      var p0=ST.moverPath[ST.moverSeg],p1=ST.moverPath[ST.moverSeg+1]||p0;
      var x=p0.x+(p1.x-p0.x)*ST.moverT,y=p0.y+(p1.y-p0.y)*ST.moverT;
      var mm=mgr();if(mm)mm.updateEmitter('diag:mover',{position:{x:x,y:y}});
    }catch(e){}
  },100);
  log('Moving diagnostic emitter travelling a real B1 corridor path.');
  return {ok:true,path:path.length};
}
function stopMover(){
  if(ST.moverTimer){try{win.clearInterval(ST.moverTimer);}catch(e){}ST.moverTimer=null;}
  ST.moverPath=[];
}
function demoDistance(){
  var m=mgr();if(!m||!hasWorld())return {ok:false,reason:'not-ready'};
  var pt=nearestOpenTile(),run=straightRun(pt.x,pt.y,6);
  if(run.length<2)return {ok:false,reason:'no-open-run'};
  var far=run[run.length-1];
  registerLoopEmitter('diag:distance',{x:pt.x+0.5,y:pt.y+0.5},{label:'Distance attenuation diagnostic',occlusion:false,baseGain:0.5});
  m.updateEmitter('diag:distance',{position:{x:(far.x+0.5)*MPU(),y:(far.y+0.5)*MPU()}});
  var e=m.inspectEmitter('diag:distance');
  log('Distance emitter placed '+Math.round(run.length-1)+' tiles ('+Math.round((run.length-1)*MPU())+' m) away. Move to hear attenuation.');
  return {ok:true,tiles:run.length-1,meters:(run.length-1)*MPU(),emitter:e};
}
function demoLeftRight(side){
  var m=mgr();if(!m||!hasWorld())return {ok:false,reason:'not-ready'};
  var pt=nearestOpenTile();
  var dir=side==='left'?-1:1;
  // Frank faces +x (angle 0); right = +y, left = -y in the map plane.
  var tx=pt.x+2,ty=pt.y+dir*2;
  if(!tileOpen(tx,ty)){ // find any open tile in the right/left half-plane instead
    var list=bfsOpen(pt.x,pt.y,5,60).filter(function(t){var dy=t.y-pt.y;return dy*dir>0;});
    if(list.length){tx=list[0].x;ty=list[0].y;}else{tx=pt.x;ty=pt.y+dir;}
  }
  teleportPlayer(pt.x+0.5,pt.y+0.5,0);
  m.removeEmitter('diag:leftright');
  registerLoopEmitter('diag:leftright',{x:tx+0.5,y:ty+0.5},{label:'Left/right diagnostic ('+dir+')',occlusion:false,baseGain:0.4});
  var e=m.inspectEmitter('diag:leftright');
  log('Left/right diagnostic placed '+(dir>0?'RIGHT':'LEFT')+' of Frank. Turn to verify stereo.');
  return {ok:true,side:dir>0?'right':'left',emitter:e};
}
function demoDoor(action){
  var m=mgr();if(!m||!hasWorld())return {ok:false,reason:'not-ready'};
  var setup=ST.diagDoor||(ST.diagDoor=findDoorSetup());
  if(!setup)return {ok:false,reason:'no-door'};
  if(!ST.diagDoorSaved)ST.diagDoorSaved={door:setup.door,target:setup.door.target,amount:setup.door.amount};
  teleportPlayer(setup.near.x,setup.near.y,setup.angle);
  if(!m.inspectEmitter('diag:door')){
    registerLoopEmitter('diag:door',{x:setup.far.x,y:setup.far.y},{label:'Closed/open door occlusion diagnostic',baseGain:0.5,range:18});
  }
  var d=setup.door;
  if(action==='open'||action==='close'){
    var wantOpen=action==='open';
    if((d.target>0.5)!==wantOpen){
      try{if(typeof toggleDoor==='function')toggleDoor(d);else d.target=wantOpen?1:0;}catch(e){}
    }
  }
  log('Door test at real B1 door ('+d.x+','+d.y+'): '+(d.target>0.5?'OPENING':'CLOSING')+' — inspect diag:door.');
  return {ok:true,door:{x:d.x,y:d.y,amount:d.amount,target:d.target},emitter:m.inspectEmitter('diag:door')};
}
function demoWall(){
  var m=mgr();if(!m||!hasWorld())return {ok:false,reason:'not-ready'};
  var setup=findWallPair();
  if(!setup)return {ok:false,reason:'no-wall-pair'};
  var angle=Math.atan2(setup.b.y-setup.a.y,setup.b.x-setup.a.x);
  teleportPlayer(setup.a.x,setup.a.y,angle);
  m.removeEmitter('diag:wall');
  registerLoopEmitter('diag:wall',{x:setup.b.x,y:setup.b.y},{label:'Solid wall occlusion diagnostic',baseGain:0.5,range:18});
  var e=m.inspectEmitter('diag:wall');
  log('Wall occlusion diagnostic across a real B1 solid wall.');
  return {ok:true,emitter:e};
}
function demoMulti(count){
  var m=mgr(),b=buffers();if(!m||!b)return {ok:false,reason:'not-ready'};
  count=Math.max(1,Math.min(40,Number(count)||10));
  var mpu=MPU(),pt=nearestOpenTile(),list=[];
  var full=m.diagnostics({nearest:false});
  for(var i=0;i<count;i++){
    var ang=(i/count)*Math.PI*2,rad=(1.2+(i%4)*0.9)*mpu;
    var x=(pt.x+0.5)*mpu+Math.cos(ang)*rad,y=(pt.y+0.5)*mpu+Math.sin(ang)*rad;
    var pr=i%4===3?6:5;
    var h=m.playOneShot({owner:OWNER,buffer:(i%2?b.groan:b.ping),positional:false,gain:0.28+0.1*(i%3),rate:0.92+0.05*(i%5),
      priority:pr,subcategory:'enemyVoice',metadata:{diagnostic:true,label:'Incidental burst #'+i}});
    list.push(h&&h.ok?{ok:true,id:h.id}:h);
  }
  var after=m.diagnostics({nearest:false});
  log('Fired '+count+' simultaneous diagnostic incidental sounds (priority 5/6). Active one-shots='+after.voices.oneShots+' peak='+after.voices.peak.oneShots+'.');
  return {ok:true,requested:count,accepted:list.filter(function(x){return x&&x.ok;}).length,voiceLimitHits:list.filter(function(x){return x&&x.reason==='voice-limit';}).length,activeOneShots:after.voices.oneShots,peak:after.voices.peak.oneShots};
}
function demoDialogue(duck){
  var m=mgr(),b=buffers();if(!m||!b)return {ok:false,reason:'not-ready'};
  if(m.diagnostics({nearest:false}).voices.dialogue>0)return {ok:false,reason:'dialogue-busy'};
  var h=m.playDialogue({owner:OWNER,buffer:b.voice,priority:1,gain:0.8,metadata:{diagnostic:true,label:'Diagnostic dialogue clip'},
    duck:duck?{music:0.6,sfx:0.86,ambience:0.72,attackMs:260,releaseMs:600}:null,
    onEnded:function(){log('Diagnostic dialogue completed (natural ended event).');},
    onCanceled:function(){log('Diagnostic dialogue canceled (no completion event).');}});
  if(h&&h.ok){
    log('Diagnostic dialogue started (priority 1'+(duck?', ducking requested':'')+'). Incidental bursts must not interrupt it.');
    // fire incidental sounds while dialogue is active
    win.setTimeout(function(){try{demoMulti(8);}catch(e){}},220);
  }
  return h||{ok:false};
}
function demoCancelDialogue(){
  var m=mgr();if(!m)return {ok:false};
  var n=m.cancelDialogue({owner:OWNER});
  log('Canceled '+n+' diagnostic dialogue voice(s). No completion event fires.');
  return {ok:true,canceled:n};
}
function demoPause(){
  var m=mgr();if(!m)return {ok:false};
  var r=m.pause('fb015-acoustic-test');
  log('Manager paused. Context state: '+m.diagnostics({nearest:false}).context.state);
  return {ok:r!==false||m.isPaused(),paused:m.isPaused(),state:m.diagnostics({nearest:false}).context.state};
}
function demoResume(){
  var m=mgr();if(!m)return {ok:false};
  var r=m.resume();
  log('Manager resumed.');
  return {ok:true,resumed:r!==false||!m.isPaused(),paused:m.isPaused()};
}
function demoCleanup(){
  var m=mgr();if(!m)return {ok:false};
  stopMover();
  var res=m.disposeScene(OWNER);
  BUFFERS=null;
  if(ST.diagDoorSaved){
    try{var d=ST.diagDoorSaved.door;d.target=ST.diagDoorSaved.target;d.amount=ST.diagDoorSaved.amount;doorRevision=(typeof doorRevision==='number'?doorRevision+1:1);}catch(e){}
    ST.diagDoorSaved=null;ST.diagDoor=null;
  }
  restorePose();
  var d=m.diagnostics({nearest:false});
  log('Diagnostic resources disposed. Diag emitters/voices/assets removed. Voices='+d.voices.total+' emitters='+d.emitters.total+' cachedAssets='+d.assets.cached+'.');
  return {ok:true,disposed:res,diagnostics:{voices:d.voices,emitters:d.emitters.total,assets:d.assets.cached}};
}

// ---- diagnostics panel (dev-only, inside acoustic test mode) ----------------
function ensurePanel(){
  if(ST.panel||!doc||!doc.body)return ST.panel;
  var style=doc.createElement('style');
  style.id='fb015-acoustic-style';
  style.textContent='#fb015-acoustic-panel{position:fixed;top:calc(env(safe-area-inset-top,0px) + 42px);left:50%;transform:translateX(-50%);z-index:2550;width:min(540px,94vw);max-height:46vh;overflow:auto;-webkit-overflow-scrolling:touch;background:rgba(10,16,13,.94);color:#d7e8d2;border:1px solid #647a65;font:10px/1.35 monospace;padding:6px 8px;pointer-events:auto;box-sizing:border-box}'+
    '#fb015-acoustic-panel h4{margin:0 0 4px;font-size:10px;letter-spacing:.08em;color:#f0d79f}'+
    '#fb015-acoustic-panel .row{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}'+
    '#fb015-acoustic-panel button{min-height:26px;padding:3px 6px;font:bold 9px monospace;background:#16241b;color:#d7e8d2;border:1px solid #4f6c57;touch-action:manipulation;cursor:pointer}'+
    '#fb015-acoustic-panel button.on{background:#b5c9a0;color:#162218}'+
    '#fb015-acoustic-panel .out{white-space:pre-wrap;word-break:break-word;background:#0a100d;border:1px solid #2d4034;padding:4px;margin-top:4px;max-height:15vh;overflow:auto}'+
    '#fb015-acoustic-panel .small{color:#9fb39f}';
  (doc.head||doc.documentElement).appendChild(style);
  var p=doc.createElement('div');p.id='fb015-acoustic-panel';
  p.innerHTML='<h4>FB-015 ACOUSTIC TEST MODE <span class="small">(developer only · diagnostic sounds)</span></h4>'+
    '<div class="row">'+
    '<button type="button" data-a="loop">STATIONARY LOOP</button>'+
    '<button type="button" data-a="mover">MOVING EMITTER</button>'+
    '<button type="button" data-a="distance">DISTANCE</button>'+
    '<button type="button" data-a="left">LEFT TEST</button>'+
    '<button type="button" data-a="right">RIGHT TEST</button>'+
    '<button type="button" data-a="doorclose">DOOR CLOSE TEST</button>'+
    '<button type="button" data-a="dooropen">DOOR OPEN TEST</button>'+
    '<button type="button" data-a="wall">WALL TEST</button>'+
    '<button type="button" data-a="multi">MULTI INCIDENTAL</button>'+
    '<button type="button" data-a="dialogue">DIAG DIALOGUE + BURST</button>'+
    '<button type="button" data-a="duck">DUCKING DIALOGUE</button>'+
    '<button type="button" data-a="cancel">CANCEL DIALOGUE</button>'+
    '<button type="button" data-a="pause">PAUSE</button>'+
    '<button type="button" data-a="resume">RESUME</button>'+
    '<button type="button" data-a="cleanup">CLEANUP TEST RESOURCES</button>'+
    '<button type="button" data-a="selftest">RUN SELF-TEST</button>'+
    '<button type="button" data-a="hide">COLLAPSE</button>'+
    '</div><div class="out" id="fb015-acoustic-readout">Acoustic test ready.</div><pre class="out" id="fb015-acoustic-results"></pre>';
  doc.body.appendChild(p);
  ST.panel=p;ST.readout=p.querySelector('#fb015-acoustic-readout');ST.resultsEl=p.querySelector('#fb015-acoustic-results');
  p.addEventListener('click',function(ev){
    var b=ev.target&&ev.target.closest?ev.target.closest('button[data-a]'):null;if(!b)return;
    ev.preventDefault();ev.stopPropagation();
    var a=b.getAttribute('data-a');
    try{
      if(a==='loop')demoStationary();
      else if(a==='mover'){if(ST.moverTimer)stopMover();else demoMover();}
      else if(a==='distance')demoDistance();
      else if(a==='left')demoLeftRight('left');
      else if(a==='right')demoLeftRight('right');
      else if(a==='doorclose')demoDoor('close');
      else if(a==='dooropen')demoDoor('open');
      else if(a==='wall')demoWall();
      else if(a==='multi')demoMulti(10);
      else if(a==='dialogue')demoDialogue(false);
      else if(a==='duck')demoDialogue(true);
      else if(a==='cancel')demoCancelDialogue();
      else if(a==='pause')demoPause();
      else if(a==='resume')demoResume();
      else if(a==='cleanup')demoCleanup();
      else if(a==='selftest'){if(!ST.selfTestRunning)selfTest();}
      else if(a==='hide'){var out=p.querySelector('.out');var rows=p.querySelectorAll('.row');var hidden=out&&out.style.display==='none';if(out)out.style.display=hidden?'block':'none';if(ST.resultsEl)ST.resultsEl.style.display=hidden?'block':'none';for(var i=0;i<rows.length;i++)rows[i].style.display=hidden?'flex':'none';b.textContent=hidden?'COLLAPSE':'EXPAND TEST PANEL';}
    }catch(e){log('Action error: '+String(e&&e.message||e));}
  },true);
  return p;
}
function updateReadout(){
  try{
    var m=mgr();if(!m||!ST.readout)return;
    var d=m.diagnostics({emitters:true});
    var lines=[];
    lines.push('MODE FB-015 ACOUSTIC TEST · ctx '+d.context.state+' · paused='+d.paused+' · hidden='+d.lifecycle.hidden+' · needsGesture='+d.lifecycle.needsGesture);
    lines.push('EMITTERS total='+d.emitters.total+' audible='+d.emitters.audible+' virtualized='+d.emitters.virtualized+' occluded='+d.emitters.occluded+' · VOICES oneShot='+d.voices.oneShots+' loops='+d.voices.loops+' dialogue='+d.voices.dialogue+' music='+d.voices.music);
    lines.push('SOURCES active='+d.sources.active+' loopsActive='+d.sources.loopsActive+' peak='+d.sources.peak+' · CACHE '+d.assets.cached+'/'+d.assets.max+' · UPDATE avg='+d.update.avgMs+'ms max='+d.update.maxMs+'ms');
    lines.push('VOL master='+d.categories.master+' music='+d.categories.music+' dialogue='+d.categories.dialogue+' sfx='+d.categories.sfx+' ambience='+d.categories.subcategories.ambience+' · duck='+JSON.stringify(d.ducks.factors));
    var list=d.emitters.list||[];
    var diag=list.filter(function(e){return /^diag:/.test(e.id);});
    var show=diag.length?diag:list.slice(0,5);
    show.slice(0,8).forEach(function(e){
      lines.push('· '+e.id+' ['+e.state+'] d='+e.dist+'m gain='+e.gainCurrent+'→'+e.gainTarget+' pan='+e.pan+' occ='+(e.occlusion?e.occlusion.cls+' '+e.occlusion.gain+'/'+e.occlusion.cutoff+'Hz':'—')+' cutoff='+e.cutoff+' prio='+e.priority+(e.attenuated?' attenuated':'')+(e.suspended?' suspended':''));
    });
    if(!diag.length)lines.push('(diagnostic emitters inactive — press a test button; showing nearest real B1 emitters above)');
    lines.push('LAST: '+ST.lastAction);
    ST.readout.textContent=lines.join('\n');
  }catch(e){}
}
function startReadout(){if(ST.readoutTimer)return;ST.readoutTimer=win.setInterval(updateReadout,350);}
function stopReadout(){if(ST.readoutTimer){try{win.clearInterval(ST.readoutTimer);}catch(e){}ST.readoutTimer=null;}}

// ---- automated self-test (in-browser, real B1 geometry) ---------------------
function selfTest(){
  var m=mgr();
  if(!m||!hasWorld())return Promise.resolve({passed:0,failed:1,results:[{name:'environment',ok:false,detail:'manager or B1 world unavailable'}]});
    ST.selfTestRunning=true;
    if(ST.resultsEl)ST.resultsEl.textContent='Self-test running… (uses real B1 geometry; ~10 s)';
    var results=[];function ok(name,cond,detail){results.push({name:name,ok:!!cond,detail:detail===undefined?'':String(detail)});return !!cond;}
  var prevVol=m.getVolumes(),prevLimits=m.limits,prevInterval=70;
  var prevPose={x:player.x,y:player.y,angle:player.angle,pitch:player.pitch||0};
  function finish(){
    try{m.removeEmitter('diag:selftest');m.cancelDialogue({owner:OWNER});m.stopOwner(OWNER,{fadeMs:0.02});m.disposeScene(OWNER);}catch(e){}
    try{m.configure({limits:prevLimits,updateIntervalMs:prevInterval});}catch(e){}
    try{m.applySettings(prevVol,{tau:0.02});}catch(e){}
    try{player.x=prevPose.x;player.y=prevPose.y;player.angle=prevPose.angle;player.pitch=prevPose.pitch;}catch(e){}
    BUFFERS=null;
    var passed=results.filter(function(r){return r.ok;}).length,failed=results.length-passed;
    ST.lastResults={passed:passed,failed:failed,results:results};
    ST.selfTestRunning=false;
    if(ST.resultsEl)ST.resultsEl.textContent='SELF-TEST '+passed+' passed, '+failed+' failed\n'+results.map(function(r){return (r.ok?'PASS':'FAIL')+' · '+r.name+(r.detail?' — '+r.detail:'');}).join('\n');
    log('Self-test finished: '+passed+' passed, '+failed+' failed.');
    return ST.lastResults;
  }
  return (async function(){
    var b=null;
    try{
      m.setDiagnosticsEnabled(true);
      m.configure({updateIntervalMs:30,limits:{maxPositionalEmitters:40}});
      b=buffers();
      ok('audio context shared and running',!!m.getContext()&&m.getContext().state==='running',m.getContext()?m.getContext().state:'none');
      ok('manager singleton per window',win.FreebuffAudioManager.acquire(win)===m&&win.FreebuffAudioManager.getInstance(win)===m);
      ok('diagnostic assets generated',!!(b&&b.loop&&b.voice&&b.groan),b?('loop '+b.loop.duration.toFixed(1)+'s'):'none');

      // settings (apply + bus coupling, no storage write)
      var rawBefore=null;try{rawBefore=win.localStorage.getItem('dumb_agent_settings_v1');}catch(e){}
      m.applySettings({audio:{master:0.5,music:0.4,dialogue:0.3,sfx:0.2}},{tau:0.01});
      var v=m.getVolumes();
      ok('master/category volumes applied',Math.abs(v.effective.master-0.5)<0.001&&Math.abs(v.effective.music-0.4)<0.001&&Math.abs(v.effective.dialogue-0.3)<0.001&&Math.abs(v.effective.sfx-0.2)<0.001,JSON.stringify(v.effective));
      var rawAfter=null;try{rawAfter=win.localStorage.getItem('dumb_agent_settings_v1');}catch(e){}
      ok('settings storage not rewritten by manager',rawBefore===rawAfter);
      m.applySettings(prevVol,{tau:0.01});

      // positional attenuation + no restart on volume change (occlusion off)
      var pt=nearestOpenTile(),run=straightRun(pt.x,pt.y,8);
      var far=run[Math.min(run.length-1,6)]||pt;
      teleportPlayer(pt.x+0.5,pt.y+0.5,Math.atan2((far.y-pt.y),(far.x-pt.x)));
      m.registerEmitter({id:'diag:selftest',owner:OWNER,category:'ambience',route:'ambience',priority:5,buffer:b.loop,position:{x:(pt.x+0.5)*MPU(),y:(pt.y+0.5)*MPU()},baseGain:0.5,range:22,refDistance:0.5,rolloff:'quadratic',occlusion:false,fadeMs:80,metadata:{diagnostic:true}});
      await sleep(140);
      var eNear=m.inspectEmitter('diag:selftest');var act0=eNear.activateCount;
      ok('near emitter is active and audible gain > 0',eNear&&eNear.active&&eNear.gainTarget>0.2,'gain='+(eNear&&eNear.gainTarget));
      m.setCategoryVolume('sfx',0.2);await sleep(90);
      var eVol=m.inspectEmitter('diag:selftest');
      ok('volume change keeps active emitter voice',eVol&&eVol.active&&eVol.activateCount===act0,'activateCount '+act0+' -> '+(eVol&&eVol.activateCount));
      m.applySettings(prevVol,{tau:0.01});
      m.updateEmitter('diag:selftest',{position:{x:(far.x+0.5)*MPU(),y:(far.y+0.5)*MPU()}});await sleep(160);
      var eFar=m.inspectEmitter('diag:selftest');
      ok('distance attenuation: farther is quieter',eNear&&eFar&&eFar.active&&eFar.gainTarget<eNear.gainTarget,'near='+eNear.gainTarget+' far='+eFar.gainTarget+' dist='+eFar.dist+'m');
      // out of range -> virtualized; back in range -> reactivated without duplicates
      m.updateEmitter('diag:selftest',{position:{x:((pt.x+0.5)*MPU())+400,y:(pt.y+0.5)*MPU()}});await sleep(200);
      var eOut=m.inspectEmitter('diag:selftest');
      ok('out-of-range emitter is virtualized',eOut&&!eOut.active&&eOut.state==='virtualized','state='+(eOut&&eOut.state));
      var loopsBefore=m.diagnostics({nearest:false}).sources.loopsActive;
      m.updateEmitter('diag:selftest',{position:{x:(pt.x+0.5)*MPU(),y:(pt.y+0.5)*MPU()}});await sleep(200);
      var eBack=m.inspectEmitter('diag:selftest');var loopsAfter=m.diagnostics({nearest:false}).sources.loopsActive;
      ok('re-entering audible range creates no duplicate loop',eBack&&eBack.active&&eBack.activateCount===act0+1&&loopsAfter-loopsBefore<=1,'activateCount='+eBack.activateCount+' loops '+loopsBefore+' -> '+loopsAfter+' phase='+eBack.phase);
      m.removeEmitter('diag:selftest');

      // stereo pan and orientation (actual open tile, occlusion off)
      m.registerEmitter({id:'diag:pan',owner:OWNER,category:'ambience',route:'ambience',priority:5,buffer:b.loop,position:{x:(pt.x+0.5)*MPU()+3,y:(pt.y+0.5)*MPU()+3},baseGain:0.2,range:20,refDistance:0.5,rolloff:'linear',occlusion:false,fadeMs:60});
      teleportPlayer(pt.x+0.5,pt.y+0.5,0);await sleep(150);
      var pR=m.inspectEmitter('diag:pan');
      m.updateEmitter('diag:pan',{position:{x:(pt.x+0.5)*MPU()+3,y:(pt.y+0.5)*MPU()-3}});teleportPlayer(pt.x+0.5,pt.y+0.5,0);await sleep(150);
      var pL=m.inspectEmitter('diag:pan');
      m.updateEmitter('diag:pan',{position:{x:(pt.x+0.5)*MPU()+3,y:(pt.y+0.5)*MPU()+3}});teleportPlayer(pt.x+0.5,pt.y+0.5,Math.PI);await sleep(150);
      var pTurned=m.inspectEmitter('diag:pan');
      ok('stereo: emitter on Frank right pans right',pR&&pR.active&&pR.pan>0.2,'pan='+(pR&&pR.pan));
      ok('stereo: emitter on Frank left pans left',pL&&pL.active&&pL.pan<-0.2,'pan='+(pL&&pL.pan));
      ok('stereo: turning reverses left/right correctly',pTurned&&pTurned.pan< -0.2,'pan='+(pTurned&&pTurned.pan));
      m.removeEmitter('diag:pan');

      // closed door / open door / wall occlusion on real B1 geometry
      var ds=findDoorSetup();
      if(ok('real B1 door found for acoustic test',!!ds,ds?('door tile '+ds.door.x+','+ds.door.y):'none')){
        if(ST.diagDoorSaved==null)ST.diagDoorSaved={door:ds.door,target:ds.door.target,amount:ds.door.amount};
        teleportPlayer(ds.near.x,ds.near.y,ds.angle);
        m.registerEmitter({id:'diag:selftest-door',owner:OWNER,category:'ambience',route:'ambience',priority:5,buffer:b.loop,position:{x:ds.far.x*MPU(),y:ds.far.y*MPU()},baseGain:0.5,range:18,refDistance:0.5,rolloff:'linear',baseCutoff:4500,fadeMs:80});
        var d=ds.door;var wasOpen=d.target>0.5;
        if(wasOpen){try{toggleDoor(d);}catch(e){}await sleep(800);}
        await sleep(220);
        var closedE=m.inspectEmitter('diag:selftest-door');
        ok('closed door attenuates and muffles',closedE&&closedE.active&&closedE.occlusion&&closedE.occlusion.closedDoors>0.5&&closedE.gainTarget<0.25&&closedE.cutoff<2000,'occ='+(closedE&&closedE.occlusion&&closedE.occlusion.cls)+' gain='+(closedE&&closedE.gainTarget)+' cutoff='+(closedE&&closedE.cutoff));
        try{toggleDoor(d);}catch(e){}await sleep(850);
        var openE=m.inspectEmitter('diag:selftest-door');
        ok('open door restores acoustic clarity',openE&&openE.active&&openE.occlusion&&openE.occlusion.closedDoors<0.05&&openE.gainTarget>closedE.gainTarget*2&&openE.cutoff>closedE.cutoff*2,'occ='+(openE&&openE.occlusion&&openE.occlusion.cls)+' gain='+(openE&&openE.gainTarget)+' cutoff='+(openE&&openE.cutoff));
        try{toggleDoor(d);}catch(e){}await sleep(700);
        m.removeEmitter('diag:selftest-door');
      }
      var wp=findWallPair();
      if(ok('real B1 wall pair found for acoustic test',!!wp,wp?'open-wall-open':'none')){
        teleportPlayer(wp.a.x,wp.a.y,Math.atan2(wp.b.y-wp.a.y,wp.b.x-wp.a.x));
        m.registerEmitter({id:'diag:selftest-wall',owner:OWNER,category:'ambience',route:'ambience',priority:5,buffer:b.loop,position:{x:wp.b.x*MPU(),y:wp.b.y*MPU()},baseGain:0.5,range:18,refDistance:0.5,rolloff:'linear',baseCutoff:4500,fadeMs:80});
        await sleep(240);
        var wallE=m.inspectEmitter('diag:selftest-wall');
        ok('solid wall produces strong occlusion',wallE&&wallE.active&&wallE.occlusion&&wallE.occlusion.walls>=1&&wallE.gainTarget<0.12&&wallE.cutoff<800,'occ='+(wallE&&wallE.occlusion&&wallE.occlusion.cls)+' gain='+(wallE&&wallE.gainTarget)+' cutoff='+(wallE&&wallE.cutoff));
        m.removeEmitter('diag:selftest-wall');
      }

      // priority, voice limits and dialogue protection
      m.configure({limits:{maxOneShots:6,reserveForCritical:4}});
      var r1=[];for(var i=0;i<10;i++)r1.push(m.playOneShot({owner:OWNER,buffer:b.groan,gain:0.03,priority:6,subcategory:'enemyVoice'}));
      var acceptedLow=r1.filter(function(x){return x&&x.ok;}).length;
      ok('low-priority voices respect limit + critical reserve',acceptedLow<=2,'accepted='+acceptedLow+' (limit 6, reserved 4)');
      var crit=m.playOneShot({owner:OWNER,buffer:b.groan,gain:0.03,priority:2,subcategory:'weapon'});
      var dActiveBefore=m.diagnostics({nearest:false}).voices.oneShots;
      ok('critical gameplay feedback still accepted at limit',crit&&crit.ok===true,'active after='+dActiveBefore);
      var dlg=m.playDialogue({owner:OWNER,buffer:b.voice,priority:1,gain:0.01,onEnded:function(){},onCanceled:function(){}});
      var dlg2=m.playDialogue({owner:OWNER,buffer:b.groan,priority:4,gain:0.01});
      ok('essential dialogue starts and refuses overlap',dlg&&dlg.ok&&dlg2&&dlg2.ok===false&&dlg2.reason==='dialogue-busy','second='+(dlg2&&dlg2.reason));
      var more=[];for(var k=0;k<12;k++)more.push(m.playOneShot({owner:OWNER,buffer:b.groan,gain:0.02,priority:5,subcategory:'enemyVoice'}));
      await sleep(60);
      ok('incidental sounds do not interrupt dialogue',dlg.isActive()&&m.diagnostics({nearest:false}).voices.dialogue===1,'dialogueActive='+dlg.isActive());
      // cancel: no natural completion; no auto-next clip
      var ended=0,canceled=0;
      var dlgC=m.playDialogue({owner:OWNER,buffer:b.voice,priority:1,gain:0.01,onEnded:function(){ended++;},onCanceled:function(){canceled++;}});
      if(!dlgC.ok){ // still busy with dlg -> cancel dlg first
        m.cancelDialogue({owner:OWNER});await sleep(80);
        dlgC=m.playDialogue({owner:OWNER,buffer:b.voice,priority:1,gain:0.01,onEnded:function(){ended++;},onCanceled:function(){canceled++;}});
      }
      dlgC.cancel();await sleep(120);
      ok('canceled dialogue fires onCanceled, not completion',canceled===1&&ended===0,'ended='+ended+' canceled='+canceled);
      ok('no unintended clip plays after cancel',m.diagnostics({nearest:false}).voices.dialogue===0);
      // natural completion event
      var naturalEnded=0;
      var dlgN=m.playDialogue({owner:OWNER,buffer:b.ping,priority:1,gain:0.01,onEnded:function(){naturalEnded++;}});
      await sleep(320);
      ok('dialogue completion event fires on natural end',dlgN.ok&&naturalEnded===1&&m.diagnostics({nearest:false}).voices.dialogue===0,'ended='+naturalEnded);
      m.configure({limits:prevLimits});

      // ducking
      var duckReason='';
      var duck=await new Promise(function(resolve){
        var h=m.playDialogue({owner:OWNER,buffer:b.voice,priority:1,gain:0.01,duck:{music:0.5,sfx:0.8,ambience:0.7,attackMs:60,releaseMs:120},onCanceled:function(){}});
        if(!h||!h.ok){duckReason=(h&&h.reason)||'null';resolve(null);return;}
        win.setTimeout(function(){
          var mid=m.getVolumes();
          h.cancel();
          win.setTimeout(function(){resolve({mid:mid});},260);
        },90);
      });
      if(duck&&duck.mid){
        var afterDuck=m.getVolumes();
        ok('optional ducking reduces music/sfx smoothly',duck.mid.duck.factors.music===0.5&&duck.mid.duck.factors.sfx===0.8&&duck.mid.duck.factors.ambience===0.7,'factors='+JSON.stringify(duck.mid.duck.factors));
        ok('ducking restores previous levels after dialogue ends/cancels',afterDuck.duck.active===0&&Math.abs(afterDuck.effective.music-prevVol.effective.music)<0.001,'active='+afterDuck.duck.active);
      }else ok('optional ducking reduces music/sfx smoothly',false,'dialogue unavailable: '+duckReason);
      await sleep(80);

      // pause / resume integration (FB-009 host controller if present)
      var host=win.FreebuffAgentHost||null;
      var emBefore=m.diagnostics({nearest:false});
      if(host&&host.pause&&typeof host.pause.pause==='function'){
        host.pause.pause('fb015-selftest');await sleep(80);
        var pState=m.diagnostics({nearest:false});
        ok('interface pause suspends audio',pState.paused===true&&pState.context.state!=='running','paused='+pState.paused+' ctx='+pState.context.state);
        var rPaused=m.playOneShot({owner:OWNER,buffer:b.ping});ok('one-shots are refused while paused (no queued bursts)',rPaused&&rPaused.ok===false,'reason='+(rPaused&&rPaused.reason));
        host.pause.resume();await sleep(160);
        ok('interface resume restores audio',m.diagnostics({nearest:false}).paused===false&&m.isPaused()===false,'ctx='+m.diagnostics({nearest:false}).context.state);
      }else{ok('interface pause suspends audio',false,'FB-009 host pause unavailable');}
      for(var cyc=0;cyc<6;cyc++){m.pause('fb015-cycle');m.resume();}
      await sleep(160);
      var emAfter=m.diagnostics({nearest:false});
      ok('repeated pause/resume stays stable with no duplicate sources',m.isPaused()===false&&emAfter.emitters.total===emBefore.emitters.total&&emAfter.voices.loops<=emBefore.voices.loops+1&&emAfter.context.state==='running','emitters '+emBefore.emitters.total+' -> '+emAfter.emitters.total+' ctx='+emAfter.context.state);

      // voice bank (future enemy vocalizations)
      m.registerEmitter({id:'diag:bank-emitter',owner:OWNER,category:'ambience',route:'ambience',priority:5,buffer:b.loop,position:{x:(pt.x+0.5)*MPU()+1,y:(pt.y+0.5)*MPU()},baseGain:0.05,range:14,occlusion:false});
      var bank=m.createVoiceBank({id:'fb015-diag-bank',owner:OWNER,clips:{a:{buffer:b.groan},b:{buffer:b.ping}},cooldownMs:500,probability:1,maxConcurrent:2,pitchRange:[0.98,1.02],gainRange:[0.95,1.05],priority:4,positional:true,range:14});
      var v1=bank.vocalize({emitterId:'diag:bank-emitter',gain:0.02});
      var v2=bank.vocalize({emitterId:'diag:bank-emitter',gain:0.02});
      var v3=bank.vocalize({emitterId:'diag:bank-emitter',gain:0.02,force:true});
      ok('voice bank: cooldown suppresses immediate repeat',v1&&v1.ok&&v2===null,'first='+(v1&&v1.ok)+' second='+(v2===null?'skipped':JSON.stringify(v2)));
      ok('voice bank: forced vocalization bypasses cooldown',v3&&v3.ok===true);
      var bank2=m.createVoiceBank({id:'fb015-diag-bank2',owner:OWNER,clips:{a:{buffer:b.groan}},probability:0,positional:true});
      ok('voice bank: probability 0 skips',bank2.vocalize({emitterId:'diag:bank-emitter'})===null);
      m.removeVoiceBank('fb015-diag-bank');m.removeVoiceBank('fb015-diag-bank2');m.removeEmitter('diag:bank-emitter');

      // resource management / cleanup / graceful errors
      m.stopOwner(OWNER,{fadeMs:0.02});await sleep(150);
      var bad=m.playOneShot({owner:OWNER,assetKey:'fb015-diag:missing'});ok('missing asset fails gracefully',bad&&bad.ok===false&&bad.reason==='asset-not-loaded','reason='+(bad&&bad.reason));
      for(var q=0;q<8;q++)m.playOneShot({owner:OWNER,buffer:b.ping,gain:0.02,priority:5});
      await sleep(520);
      var afterOnes=m.diagnostics({nearest:false});
      ok('completed one-shots release playback resources',afterOnes.voices.oneShots===0,'active='+afterOnes.voices.oneShots);
      for(var reg=0;reg<10;reg++){
        m.registerEmitter({id:'diag:cycle',owner:OWNER,category:'ambience',route:'ambience',priority:6,buffer:b.groan,position:{x:(pt.x+0.5)*MPU(),y:(pt.y+0.5)*MPU()},baseGain:0.01,range:1,occlusion:false});
        m.removeEmitter('diag:cycle');
      }
      ok('repeated emitter init/remove does not accumulate',m.inspectEmitter('diag:cycle')===null,'emitters='+m.diagnostics({nearest:false}).emitters.total);
      m.disposeScene(OWNER);await sleep(120);
      var afterClean=m.diagnostics({nearest:false,emitters:true});
      var diagLeft=(afterClean.emitters.list||[]).filter(function(e){return e.owner==='FB015-DIAG';}).length;
      ok('scene cleanup removes diagnostic emitters, voices and assets',diagLeft===0&&afterClean.voices.oneShots===0&&afterClean.assets.cached===0,'diagEmitters='+diagLeft+' voices='+afterClean.voices.oneShots+' assets='+afterClean.assets.cached);
      // B1 approved ambient emitter set still registered and virtualized efficiently
      var diagAll=m.diagnostics({nearest:false,emitters:true});
      var b1Count=(diagAll.emitters.list||[]).filter(function(e){return e.owner==='B1';}).length;
      ok('B1 approved ambient emitters registered through manager',b1Count>=30&&b1Count<=38,'registered='+b1Count);
      ok('active B1 ambient voices remain bounded',diagAll.emitters.audible<=12,'audible='+diagAll.emitters.audible+' of '+diagAll.emitters.total);
      var b1Active=(diagAll.emitters.list||[]).filter(function(e){return e.owner==='B1'&&e.active;}).length;
      ok('distant B1 emitters are virtualized',diagAll.emitters.virtualized>=b1Count-12,'virtualized='+diagAll.emitters.virtualized);
    }catch(err){
      results.push({name:'self-test exception',ok:false,detail:String(err&&err.message||err)});
    }
    return finish();
  })();
}

// ---- enable / disable ------------------------------------------------------
function enable(){
  if(ST.enabled)return true;
  ensurePanel();startReadout();ST.enabled=true;
  try{mgr().setDiagnosticsEnabled(true);}catch(e){}
  updateReadout();
  return true;
}
function disable(){
  stopMover();stopReadout();
  try{demoCleanup();}catch(e){}
  if(ST.panel&&ST.panel.parentNode)ST.panel.parentNode.removeChild(ST.panel);
  ST.panel=null;ST.readout=null;ST.resultsEl=null;ST.enabled=false;
  return true;
}
win.FreebuffFB015Acoustic={version:1,enable:enable,disable:disable,
  status:function(){var d=null;try{d=mgr()?mgr().diagnostics({nearest:false,emitters:true}):null;}catch(e){}
    return {version:1,enabled:ST.enabled,mover:!!ST.moverTimer,lastAction:ST.lastAction,selfTestRunning:ST.selfTestRunning,lastResults:ST.lastResults,diagnostics:d};},
  results:function(){return ST.lastResults?JSON.parse(JSON.stringify(ST.lastResults)):null;},
  inspect:function(id){try{return mgr()?mgr().inspectEmitter(id):null;}catch(e){return null;}},
  demoStationary:demoStationary,demoMover:demoMover,demoDistance:demoDistance,demoLeftRight:demoLeftRight,demoDoor:demoDoor,demoWall:demoWall,
  demoMulti:demoMulti,demoDialogue:demoDialogue,demoCancelDialogue:demoCancelDialogue,demoPause:demoPause,demoResume:demoResume,demoCleanup:demoCleanup,
  selfTest:selfTest,OWNER:OWNER};
})(window);
