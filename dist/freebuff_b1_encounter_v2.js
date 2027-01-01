/* FB-011A B1 scripted patient encounter v2.
 * Applies the approved FB-004 encounter behavior (see FREEBUFF_REPORT.md
 * "FB-004 · B1 patient encounter" and the "Pending feedback" entry in
 * DEVELOPMENT_STATUS.md) at campaign runtime. The shared approved source
 * patient_b1_retrofit_v81_encounter.js and dumb_b1_v81.html stay unchanged.
 *
 * What this file changes (and nothing else):
 *  1. Initial activation latches once when Frank is very close (1.30 world
 *     units, the established close threshold) with a clear path: the same
 *     line-of-sight and sampled solid-world check as FB-004 blocks walls,
 *     closed doors and furniture. The patient exits the elevator and shambles
 *     autonomously; before activation the scripted clock holds at t = 2.6, so
 *     no dialogue, charge, projectile or damage occurs.
 *  2. After activation the original timeline runs on gameplay time alone.
 *  3. The fatal phase starts at t >= 38.1 after the third discharge instead of
 *     waiting for a third hit, and recovery, head enlargement, rupture and
 *     collapse advance on gameplay dt with no proximity, gaze, witness,
 *     viewport or line-of-sight gate. The established safe-facing check is
 *     kept with a fallback toward Frank.
 *  4. Psychic projectiles sweep their whole travel in 0.02-unit samples and
 *     test solid walls and closed/partly open doors before any hit; an
 *     obstruction removes the projectile with no damage and no later hit.
 * The approved patient model, locomotion, dialogue recordings, visual effects,
 * damage values and amounts, rupture presentation, collapse, corpse, elevator
 * unlock and health pickup stay as they are. Pause/resume and hidden-tab paths
 * are unchanged (the encounter only advances inside the approved game loop).
 *
 * API (window.FreebuffB1Encounter): version, activationRange, status().
 * PatientEncounter / PatientProjectile keep their approved names and getters.
 */
(function(){
'use strict';
var win=window;
if(win.FreebuffB1Encounter&&win.FreebuffB1Encounter.version>=2)return;
try{
if(typeof PatientProjectile==='undefined'||typeof PatientEncounter==='undefined'||typeof PatientScene==='undefined'||typeof PatientFatalBlocking==='undefined'||typeof PatientRupture==='undefined'||typeof PatientCollapse==='undefined')throw Error('approved B1 patient encounter is not loaded');
if(typeof wall!=='function'||typeof doorClear!=='function')throw Error('B1 world collision is not loaded');

// ---- 1. collision-safe psychic projectile ----------------------------------
var blockedProjectile=function(x,y){return wall(x,y)||!doorClear(x,y,.02);};
var origLaunch=PatientProjectile.launch,origTick=PatientProjectile.tick,origReset=PatientProjectile.reset;
var shotAge=0,blockedAt=null;
PatientProjectile.launch=function(origin,index,amount){blockedAt=null;shotAge=0;return origLaunch.apply(PatientProjectile,arguments);};
PatientProjectile.reset=function(){blockedAt=null;shotAge=0;return origReset.apply(PatientProjectile,arguments);};
PatientProjectile.tick=function(dt,player,hit){
  if(!PatientProjectile.active){shotAge=0;return;}
  var pos=PatientProjectile.position;
  if(!pos)return;
  shotAge+=dt;
  var target=[player.x,player.y,.60],delta=target.map(function(v,k){return v-pos[k];}),d=Math.hypot.apply(null,delta);
  var speed=Math.min(6.2,2.1+shotAge*9.0),travel=speed*dt,reach=d<=travel+.105;
  var goal=reach?target:pos.map(function(v,k){return v+(target[k]-v)*(travel/d);});
  var dist=Math.hypot(goal[0]-pos[0],goal[1]-pos[1]),n=Math.max(1,Math.ceil(dist/.02));
  for(var i=1;i<=n;i++){
    var u=i/n,x=pos[0]+(goal[0]-pos[0])*u,y=pos[1]+(goal[1]-pos[1])*u;
    if(blockedProjectile(x,y)){blockedAt=[x,y];origReset.call(PatientProjectile);shotAge=0;return;}
  }
  return origTick(dt,player,hit);
};
try{Object.defineProperty(PatientProjectile,'blockedAt',{configurable:true,get:function(){return blockedAt?blockedAt.slice():null;}});}catch(e){}

// ---- 2. approved encounter timeline + FB-004 activation and fatal rules -----
var encounter=(function(){
  const a=PatientScene.actor,charges=[11.4,23.4,36.4],hits=[12.6,24.6,37.6],damage=[15,20,25],lines=['I can\u2019t control it!','What did they do to me?!','Make it stop! Please!'],voiceOrder=[2,0,1],lineTimes=[9.9,22.35,34.9];
  const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
  const activationRange=1.30;
  let started=false,activated=false,done=false,t=0,step=0,spoken=0,wait=0,lastGlow=0,exited=false,goal=null,route=[],age=0,seed=1,travel=0,animT=0,gait=0,held=false,lastSeek=false,thirdContact=false,fatalRecovery=0,fatalTime=0,post=0,fatalState='none',fatalFX=null;
  function reset(){thirdContact=false;activated=false;fatalRecovery=fatalTime=post=0;fatalState='none';fatalFX=null;PatientProjectile.reset();started=done=false;t=step=spoken=wait=lastGlow=travel=animT=gait=age=0;exited=held=lastSeek=false;goal=null;route=[];seed=1;Object.assign(a,{x:17.5,y:20.48,angle:-Math.PI/2});PatientScene.setEncounter({active:false,visible:false,t:0,motionT:0,animT:0,growth:0,eyes:0,glow:0,burst:0,walking:false});}
  function start(open){if(started)return false;started=true;seed=(Date.now()>>>0)||1;PatientScene.setEncounter({active:true,visible:true,t:0,motionT:0,animT:0,growth:0,eyes:0,glow:0,burst:0,walking:false,charging:false});open();return true;}
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  function pathClear(api,x0,y0,x1,y1){const dx=x1-x0,dy=y1-y0,dist=Math.hypot(dx,dy),n=Math.max(1,Math.ceil(dist/.075));if(!api.lineOfSight(x0,y0,x1,y1))return false;for(let i=0;i<=n;i++){const u=i/n;if(!api.clear(x0+dx*u,y0+dy*u))return false;}return true;}
  function plan(api,seek){
    const p=api.player,valid=(x,y)=>api.clear(x,y)&&(Math.hypot(x-p.x,y-p.y)>=.31||Math.hypot(x-p.x,y-p.y)>Math.hypot(a.x-p.x,a.y-p.y)+.0001),grid=.25,ix=x=>Math.round(x/grid),pos=i=>i*grid,key=(x,y)=>x+','+y;
    const sx=ix(a.x),sy=ix(a.y),q=[[sx,sy]],seen=new Map([[key(sx,sy),null]]);let best=null,score=-Infinity;
    const segment=(x,y,X,Y)=>{const n=Math.max(1,Math.ceil(Math.hypot(X-x,Y-y)/.075));for(let i=1;i<=n;i++){const u=i/n;if(!valid(x+(X-x)*u,y+(Y-y)*u))return false;}return true;};
    for(let head=0;head<q.length&&head<4400;head++){
      const [x,y]=q[head],X=pos(x),Y=pos(y),d=Math.hypot(X-a.x,Y-a.y),pd=Math.hypot(X-p.x,Y-p.y);
      if(head>0){const scoreHere=seek? -Math.abs(pd-.65)*3-d*.06+(api.lineOfSight(X,Y,p.x,p.y)?4:0): (X>=17.18&&X<=19.8&&Y>=18.18&&Y<=19.8&&d>.65? d+.32*rand()-.06*pd:-Infinity);
        if(scoreHere>score){score=scoreHere;best=[x,y];}}
      if(!seek&&(d>3||head>240))continue;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const nx=x+dx,ny=y+dy,k=key(nx,ny),XX=pos(nx),YY=pos(ny);if(seen.has(k)||XX<1.1||XX>19.9||YY<1.1||YY>19.9)continue;
        if(!segment(head===0?a.x:X,head===0?a.y:Y,XX,YY))continue;seen.set(k,[x,y]);q.push([nx,ny]);}
    }
    if(!best)return [];const path=[];let k=best;while(k&&seen.get(key(...k))!==null){path.push(k.map(pos));k=seen.get(key(...k));}path.reverse();
    for(let i=path.length-1;i>0;i--)if(segment(a.x,a.y,...path[i]))return path.slice(i);
    return path;
  }
  function move(dt,api,seek){
    const p=api.player,valid=(x,y)=>api.clear(x,y)&&(Math.hypot(x-p.x,y-p.y)>=.31||Math.hypot(x-p.x,y-p.y)>Math.hypot(a.x-p.x,a.y-p.y)+.0001);
    if(!exited){route=[[17.5,19.32]];}
    else{age+=dt;if(seek!==lastSeek||!route.length||age>(seek?1.1:4.0)){route=plan(api,seek);age=0;lastSeek=seek;}}
    if(!route.length&&exited){const away=Math.atan2(a.y-p.y,a.x-p.x);for(const off of [0,.8,-.8,1.6,-1.6,2.4,-2.4]){const h=away+off,x=a.x+Math.cos(h)*.22,y=a.y+Math.sin(h)*.22;if(valid(x,y)){route=[[x,y]];break;}}}if(!route.length)return false;const [tx,ty]=route[0],dx=tx-a.x,dy=ty-a.y,d=Math.hypot(dx,dy);
    if(d<.012){route.shift();return false;}
    const speed=exited?([.52,.50,.46,.42][step])*(.82+.18*Math.sin(animT*4.2)**2+.20*Math.pow(Math.max(0,Math.sin(animT*2.1)),8)):.48;
    const angle=Math.atan2(dy,dx),wobble=exited?.12*Math.sin(animT*5.7):0;
    for(const off of [wobble,0,.45,-.45,.85,-.85,1.4,-1.4]){let q=angle+off,ds=Math.min(d,speed*dt),x=a.x+Math.cos(q)*ds,y=a.y+Math.sin(q)*ds;if(!valid(x,y))continue;a.x=x;a.y=y;travel+=ds;gait+=ds*2.8/.55;const delta=Math.atan2(Math.sin(q-a.angle),Math.cos(q-a.angle));a.angle+=clamp(delta,-dt*3.5,dt*3.5);return true;}
    if(exited){route=[];age=5;}return false;
  }
  function tick(dt,api){PatientProjectile.tick(dt,api.player,(amount,i,pos)=>{api.hit(amount,i,pos);if(i===2)thirdContact=true;});if(done)return;if(step===3&&t>=38.1){tickFatal(dt,api);return;}if(!started){wait+=dt;if(wait>=1.1)start(api.open);else return;}if(!api.isOpen())return;
    animT+=dt;if(!exited&&a.y<=19.37){exited=true;route=[];age=5;t=2.6;}
    const p=api.player,near=()=>Math.hypot(p.x-a.x,p.y-a.y)<=1.30&&api.lineOfSight(a.x,a.y,p.x,p.y);
    // FB-011A / FB-004: latch once when Frank comes close with a clear path; no gaze check.
    if(!activated&&exited&&Math.hypot(p.x-a.x,p.y-a.y)<=activationRange&&pathClear(api,a.x,a.y,p.x,p.y))activated=true;
    const before=t;held=false;
    if(exited){if(activated)t+=dt;}else {t=Math.min(2.59,t+dt);if(animT>=5.0){exited=true;route=[];age=5;t=2.6;}}
    let charging=charges.findIndex((c,i)=>t>=c&&t<hits[i]+.5);
    const seek=activated&&exited&&step<3&&(held||t>=lineTimes[step]-3&&!near());
    const walking=(!exited||held||charging<0&&t<38.1)&&move(dt,api,seek);
    if(charging>=0&&!walking){const q=Math.atan2(p.y-a.y,p.x-a.x),d=Math.atan2(Math.sin(q-a.angle),Math.cos(q-a.angle));a.angle+=clamp(d,-dt*2,dt*2);}
    if(exited&&!held&&spoken<3&&t>=lineTimes[spoken]){api.line(lines[spoken],voiceOrder[spoken]);spoken++;}
    let glow=0,burst=0,growth=step/3,eyes=Math.max(0,(step-1)/2);
    if(charging>=0&&t<hits[charging]){let u=smooth((t-charges[charging])/(hits[charging]-charges[charging]));growth=(charging+u)/3;eyes=Math.max(0,(charging+u-1)/2);glow=u*(.42+charging*.27);if(lastGlow===0)api.charge(charging);}
    if(step<3&&t>=hits[step]&&spoken>step&&!PatientProjectile.active){PatientProjectile.launch(PatientScene.launchOrigin(),step,damage[step]);api.release?.(step);step++;route=[];age=5;}
    // V8.1: no rewind while previous psychic effect resolves.
    if(step&&t-hits[step-1]<.55){burst=Math.max(.001,(t-hits[step-1])/.55);glow=Math.max(glow,(1-burst)*(.65+step*.12));}
    lastGlow=charging>=0&&t<hits[charging]?Math.max(.001,glow):0;
    if(step===3&&t>=40.5)t=40.5;
    const anchors=[[0,0],[2.6,2.6],[5.1,5.1],[11.4,8],[12.6,9],[13.1,9.5],[23.4,13.2],[24.6,14.2],[25.1,14.7],[36.4,20.1],[37.6,21.1],[38.1,21.6],[40.5,24]];let motionT=24;for(let i=1;i<anchors.length;i++){if(t<=anchors[i][0]){const [A,B]=anchors[i-1],[C,D]=anchors[i];motionT=B+(D-B)*(t-A)/(C-A);break;}}
    PatientScene.setEncounter({active:true,visible:true,t,motionT,animT,gait,growth:Math.max(growth,step/3),eyes:Math.max(eyes,Math.max(0,(step-1)/2)),glow,burst,walking,charging:charging>=0&&!walking});
  }
  // FB-011A / FB-004: fatal phase runs on gameplay time after the third discharge,
  // with no witness, proximity, gaze, viewport or hit gate.
  function tickFatal(dt,api){
    animT+=dt;fatalRecovery+=dt;t=40.5;held=false;
    const p=api.player;
    const floorOK=api.floorOK||api.clear;
    function safeFacing(){
      const toward=Math.atan2(p.y-a.y,p.x-a.x);for(const off of [0,.40,-.40,.8,-.8,1.3,-1.3,Math.PI]){const q=toward+off;let ok=true;for(let d=-.12;d<=.65;d+=.075)for(const side of [-.17,0,.17])if(!floorOK(a.x+Math.cos(q)*d-Math.sin(q)*side,a.y+Math.sin(q)*d+Math.cos(q)*side))ok=false;if(ok)return q;}return null;
    }
    function scene(f,ruptured=false,glow=0){PatientScene.setEncounter({active:true,visible:true,t,motionT:24,animT,walking:false,charging:false,growth:f.growth,eyes:f.eyes,glow,burst:0,fatalPose:f.pose,fatalFrame:Math.round(animT*60),ruptured,collapse:f.collapse||0,gownOpen:f.gownOpen||0});}
    if(fatalState==='none')fatalState='recovery';
    if(fatalState==='recovery'){
      const seeking=fatalRecovery>=9;move(dt,api,seeking);scene(PatientFatalBlocking.recovery(animT,gait));
      if(fatalRecovery>=12){const q=safeFacing();a.angle=q!==null?q:Math.atan2(p.y-a.y,p.x-a.x);fatalState='attempt';fatalTime=0;api.fatalCharge?.();}
      return;
    }
    if(fatalState==='attempt'){
      const old=fatalTime;fatalTime=Math.min(2.7,fatalTime+dt);
      let f=PatientFatalBlocking.sample(fatalTime);
      const glow=fatalTime<2.2?Math.min(1.25,fatalTime*.65):.70+.45*Math.sin(fatalTime*48);
      scene(f,false,glow);
      if(old<1.4&&fatalTime>=1.4)api.fatalStrain?.();
      if(fatalTime>=2.7){
        const n=PatientScene.ruptureOrigin();fatalFX=PatientRupture.create(n.origin,n.neck,4702,q=>PatientCollapse.neckAt(q,a),floorOK);fatalState='collapse';post=0;scene(PatientCollapse.sample(0),true);api.rupture?.();
      }return;
    }
    if(fatalState==='collapse'){const old=post;post=Math.min(4,post+dt);scene(PatientCollapse.sample(post),true);if(old<.94&&post>=.94)api.land?.();if(post>=4){fatalState='resolved';done=true;api.finish?.();}}
  }
  // Test-only shortcut, never called by normal gameplay.
  function qaFinish(x,y,angle,api){
    if(started)return false;
    started=exited=thirdContact=activated=true;step=3;spoken=3;t=40.5;fatalTime=2.7;
    Object.assign(a,{x,y,angle});
    const f=PatientFatalBlocking.sample(2.7);
    PatientScene.setEncounter({active:true,visible:true,t,motionT:24,animT:0,walking:false,charging:false,growth:f.growth,eyes:f.eyes,glow:0,burst:0,fatalPose:f.pose,fatalFrame:0,ruptured:false,collapse:0,gownOpen:0});
    const n=PatientScene.ruptureOrigin();fatalFX=PatientRupture.create(n.origin,n.neck,4702,q=>PatientCollapse.neckAt(q,a),api.floorOK);
    const last=PatientCollapse.sample(4);
    PatientScene.setEncounter({active:true,visible:true,t,motionT:24,animT:4,walking:false,charging:false,growth:last.growth,eyes:last.eyes,glow:0,burst:0,fatalPose:last.pose,fatalFrame:240,ruptured:true,collapse:last.collapse,gownOpen:last.gownOpen});
    post=4;fatalState='resolved';done=true;api.finish?.();return true;
  }
  reset();
  return {reset,start,tick,qaFinish,activationRange,
    get started(){return started},get activated(){return activated},get done(){return done},get step(){return step},get t(){return t},
    get exited(){return exited},get travel(){return travel},get held(){return held},get fatalState(){return fatalState},
    get fatalTime(){return fatalTime},get fatalFX(){return fatalFX},get post(){return post},get spoken(){return spoken},get animT(){return animT}};
})();

// Replace the approved object's behavior while keeping the same global object
// name used by the approved B1 loop and rendering code.
Object.defineProperties(PatientEncounter,{
  reset:{configurable:true,writable:true,value:encounter.reset},
  start:{configurable:true,writable:true,value:encounter.start},
  tick:{configurable:true,writable:true,value:encounter.tick},
  qaFinish:{configurable:true,writable:true,value:encounter.qaFinish},
  activationRange:{configurable:true,get:function(){return encounter.activationRange;}},
  started:{configurable:true,get:function(){return encounter.started;}},
  activated:{configurable:true,get:function(){return encounter.activated;}},
  done:{configurable:true,get:function(){return encounter.done;}},
  step:{configurable:true,get:function(){return encounter.step;}},
  t:{configurable:true,get:function(){return encounter.t;}},
  exited:{configurable:true,get:function(){return encounter.exited;}},
  travel:{configurable:true,get:function(){return encounter.travel;}},
  held:{configurable:true,get:function(){return encounter.held;}},
  fatalState:{configurable:true,get:function(){return encounter.fatalState;}},
  fatalTime:{configurable:true,get:function(){return encounter.fatalTime;}},
  fatalFX:{configurable:true,get:function(){return encounter.fatalFX;}},
  post:{configurable:true,get:function(){return encounter.post;}},
  spoken:{configurable:true,get:function(){return encounter.spoken;}},
  animT:{configurable:true,get:function(){return encounter.animT;}}
});

win.FreebuffB1Encounter={
  version:2,activationRange:encounter.activationRange,
  status:function(){
    return {version:2,activationRange:encounter.activationRange,started:encounter.started,activated:encounter.activated,
      done:encounter.done,step:encounter.step,t:encounter.t,exited:encounter.exited,held:encounter.held,
      fatalState:encounter.fatalState,fatalTime:encounter.fatalTime,post:encounter.post,spoken:encounter.spoken,
      projectileActive:PatientProjectile.active,projectileBlockedAt:PatientProjectile.blockedAt||null};
  }
};
win.FREEBUFF_B1_ENCOUNTER_V2_READY=true;
}catch(e){
  win.FREEBUFF_B1_ENCOUNTER_V2_ERROR=String(e&&e.message||e);
  throw e;
}
})();
