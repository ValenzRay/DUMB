/* FB-004 candidate loader. Keeps the shared encounter source unchanged; applies the FB-004 timing, activation and swept-collision changes in memory before the scene runs. */
(function(){
  var x=new XMLHttpRequest();
  x.open('GET','patient_b1_retrofit_v81_encounter.js',false);
  try{x.send(null);}catch(e){throw Error('FB-004 unable to load the original patient encounter: '+e.message);}
  if((x.status!==200&&x.status!==0)||!x.responseText)throw Error('FB-004 original patient encounter unavailable');
  var src=x.responseText,reps=[
    [
      " let shot=null,revision=0;",
      " let shot=null,blockedAt=null,revision=0;"
    ],
    [
      " function reset(){shot=null;revision++;}\n function launch(origin,index,amount){if(shot)return false;shot={pos:origin.slice(),trail:[origin.slice()],age:0,index,amount};revision++;return true;}\n function tick(dt,player,hit){if(!shot)return;const s=shot,target=[player.x,player.y,.60],delta=target.map((v,k)=>v-s.pos[k]),d=Math.hypot(...delta);s.age+=dt;const speed=Math.min(6.2,2.1+s.age*9.0),travel=speed*dt;\n  if(d<=travel+.105){shot=null;revision++;hit(s.amount,s.index,{x:target[0],y:target[1]});return;}\n  s.pos=mix(s.pos,target,travel/d);s.trail.push(s.pos.slice());if(s.trail.length>12)s.trail.shift();revision++;",
      " function reset(){shot=null,blockedAt=null,revision++;}\n function launch(origin,index,amount){if(shot)return false;blockedAt=null;shot={pos:origin.slice(),trail:[origin.slice()],age:0,index,amount};revision++;return true;}\n function tick(dt,player,hit,blocked){if(!shot)return;const s=shot,target=[player.x,player.y,.60],delta=target.map((v,k)=>v-s.pos[k]),d=Math.hypot(...delta);s.age+=dt;const speed=Math.min(6.2,2.1+s.age*9.0),travel=speed*dt;\n  // FB-004: check the full swept path, including large frame steps, before any hit.\n  const reach=d<=travel+.105,goal=reach?target:mix(s.pos,target,travel/d);\n  if(blocked){const dist=Math.hypot(goal[0]-s.pos[0],goal[1]-s.pos[1]),n=Math.max(1,Math.ceil(dist/.02));for(let i=1;i<=n;i++){const u=i/n,x=s.pos[0]+(goal[0]-s.pos[0])*u,y=s.pos[1]+(goal[1]-s.pos[1])*u;if(blocked(x,y)){blockedAt=[x,y];shot=null;revision++;return;}}}\n  if(reach){shot=null;revision++;hit(s.amount,s.index,{x:target[0],y:target[1]});return;}\n  s.pos=goal;s.trail.push(s.pos.slice());if(s.trail.length>12)s.trail.shift();revision++;"
    ],
    [
      " return {reset,launch,tick,draw,get active(){return !!shot},get revision(){return revision},get position(){return shot?.pos.slice()||null}};",
      " return {reset,launch,tick,draw,get active(){return !!shot},get revision(){return revision},get position(){return shot?.pos.slice()||null},get blockedAt(){return blockedAt?blockedAt.slice():null}};"
    ],
    [
      " let started=false,done=false,t=0,step=0,spoken=0,wait=0,lastGlow=0,exited=false,goal=null,route=[],age=0,seed=1,travel=0,animT=0,gait=0,held=false,lastSeek=false,thirdContact=false,fatalRecovery=0,fatalTime=0,post=0,fatalState='none',fatalFX=null;\n function reset(){thirdContact=false;fatalRecovery=fatalTime=post=0;fatalState='none';fatalFX=null;PatientProjectile.reset();started=done=false;t=step=spoken=wait=lastGlow=travel=animT=gait=age=0;exited=held=lastSeek=false;goal=null;route=[];seed=1;Object.assign(a,{x:17.5,y:20.48,angle:-Math.PI/2});PatientScene.setEncounter({active:false,visible:false,t:0,motionT:0,animT:0,growth:0,eyes:0,glow:0,burst:0,walking:false});}",
      " const activationRange=1.30;\n let started=false,activated=false,done=false,t=0,step=0,spoken=0,wait=0,lastGlow=0,exited=false,goal=null,route=[],age=0,seed=1,travel=0,animT=0,gait=0,held=false,lastSeek=false,thirdContact=false,fatalRecovery=0,fatalTime=0,post=0,fatalState='none',fatalFX=null;\n function reset(){thirdContact=false;activated=false;fatalRecovery=fatalTime=post=0;fatalState='none';fatalFX=null;PatientProjectile.reset();started=done=false;t=step=spoken=wait=lastGlow=travel=animT=gait=age=0;exited=held=lastSeek=false;goal=null;route=[];seed=1;Object.assign(a,{x:17.5,y:20.48,angle:-Math.PI/2});PatientScene.setEncounter({active:false,visible:false,t:0,motionT:0,animT:0,growth:0,eyes:0,glow:0,burst:0,walking:false});}\n function pathClear(api,x0,y0,x1,y1){const dx=x1-x0,dy=y1-y0,dist=Math.hypot(dx,dy),n=Math.max(1,Math.ceil(dist/.075));if(!api.lineOfSight(x0,y0,x1,y1))return false;for(let i=0;i<=n;i++){const u=i/n;if(!api.clear(x0+dx*u,y0+dy*u))return false;}return true;}"
    ],
    [
      " function tick(dt,api){PatientProjectile.tick(dt,api.player,(amount,i,pos)=>{api.hit(amount,i,pos);if(i===2)thirdContact=true;});if(done)return;if(thirdContact&&t>=38.1){tickFatal(dt,api);return;}if(!started){wait+=dt;if(wait>=1.1)start(api.open);else return;}if(!api.isOpen())return;",
      " function tick(dt,api){PatientProjectile.tick(dt,api.player,(amount,i,pos)=>{api.hit(amount,i,pos);if(i===2)thirdContact=true;},api.blocked);if(done)return;if(step===3&&t>=38.1){tickFatal(dt,api);return;}if(!started){wait+=dt;if(wait>=1.1)start(api.open);else return;}if(!api.isOpen())return;"
    ],
    [
      "  const p=api.player,near=()=>Math.hypot(p.x-a.x,p.y-a.y)<=1.30&&api.lineOfSight(a.x,a.y,p.x,p.y);",
      "  const p=api.player,near=()=>Math.hypot(p.x-a.x,p.y-a.y)<=1.30&&api.lineOfSight(a.x,a.y,p.x,p.y);\n  // FB-004: latch once when Frank comes close with a clear path; no gaze check.\n  if(!activated&&exited&&Math.hypot(p.x-a.x,p.y-a.y)<=activationRange&&pathClear(api,a.x,a.y,p.x,p.y))activated=true;"
    ],
    [
      "  if(exited)t+=dt;else {t=Math.min(2.59,t+dt);if(animT>=5.0){exited=true;route=[];age=5;t=2.6;}}",
      "  if(exited){if(activated)t+=dt;}else {t=Math.min(2.59,t+dt);if(animT>=5.0){exited=true;route=[];age=5;t=2.6;}}"
    ],
    [
      "  const seek=exited&&step<3&&(held||t>=lineTimes[step]-3&&!near());",
      "  const seek=activated&&exited&&step<3&&(held||t>=lineTimes[step]-3&&!near());"
    ],
    [
      " // Fatal phase follows the third confirmed impact; real player position and viewport determine eligibility.",
      " // FB-004: fatal phase runs on gameplay time after the third discharge, with no witness, proximity, gaze or hit gate."
    ],
    [
      "  const p=api.player,view=()=>PatientFatalBlocking.eligible(p,a,api.lineOfSight,api.eye??.6)&&(api.witness?.(a)??true);",
      "  const p=api.player;"
    ],
    [
      "   const seeking=fatalRecovery>=9&&!view(),walking=move(dt,api,seeking);scene(PatientFatalBlocking.recovery(animT,gait));\n   if(fatalRecovery>=12&&view()){const q=safeFacing();if(q!==null){a.angle=q;fatalState='attempt';fatalTime=0;api.fatalCharge?.();}else{route=[];age=5;held=true;}}\n   else if(fatalRecovery>=12)held=true;",
      "   const seeking=fatalRecovery>=9;move(dt,api,seeking);scene(PatientFatalBlocking.recovery(animT,gait));\n   if(fatalRecovery>=12){const q=safeFacing();a.angle=q!==null?q:Math.atan2(p.y-a.y,p.x-a.x);fatalState='attempt';fatalTime=0;api.fatalCharge?.();}"
    ],
    [
      "   const old=fatalTime;let next=Math.min(2.7,fatalTime+dt);\n   if(!view()&&next>=2.2){next=Math.max(old,Math.min(next,2.2));held=true;}\n   fatalTime=next;let f=PatientFatalBlocking.sample(fatalTime);",
      "   const old=fatalTime;fatalTime=Math.min(2.7,fatalTime+dt);\n   let f=PatientFatalBlocking.sample(fatalTime);"
    ],
    [
      "   if(fatalTime>=2.7&&view()){",
      "   if(fatalTime>=2.7){"
    ],
    [
      " reset();return {reset,start,tick,qaFinish,get started(){return started},get done(){return done},get step(){return step},get t(){return t},get exited(){return exited},get travel(){return travel},get held(){return held},get fatalState(){return fatalState},get fatalTime(){return fatalTime},get fatalFX(){return fatalFX},get post(){return post}};",
      " reset();return {reset,start,tick,qaFinish,activationRange,get started(){return started},get activated(){return activated},get done(){return done},get step(){return step},get t(){return t},get exited(){return exited},get travel(){return travel},get held(){return held},get fatalState(){return fatalState},get fatalTime(){return fatalTime},get fatalFX(){return fatalFX},get post(){return post}};"
    ]
  ];;
  for(var i=0;i<reps.length;i++){
    var o=reps[i][0],n=reps[i][1],at=src.indexOf(o);
    if(at<0||src.indexOf(o,at+1)!==-1)throw Error('FB-004 encounter patch anchor missing or repeated: '+i);
    src=src.slice(0,at)+n+src.slice(at+o.length);
  }
  var s=document.createElement('script');
  s.textContent=src;
  var cur=document.currentScript;
  if(!cur||!cur.parentNode)throw Error('FB-004 encounter patch could not attach');
  cur.parentNode.insertBefore(s,cur.nextSibling);
})();
