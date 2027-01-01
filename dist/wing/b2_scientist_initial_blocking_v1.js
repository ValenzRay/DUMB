/* D06.2G.2 — initial scientist encounter blocking.
 * State only; scene integration supplies actual rig poses, path, visibility,
 * audio and input locks. No changes to the approved B1 or B2 environment.
 */
(function(root){
 "use strict";
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
 const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
 function create(options={}){
   const noticeRange=options.noticeRange??5.5,intercomRange=options.intercomRange??1.65;
   const turnTime=options.turnTime??.55,walkSpeed=options.walkSpeed??1.15;
   const start=options.workstation??{x:41.05,z:63.0,yaw:-Math.PI/2},window=options.window??{x:39.75,z:63.0,yaw:Math.PI};
   const route=options.route??[{x:40.45,z:63.0},{x:window.x,z:window.z}];
   if(!route.length||Math.hypot(route.at(-1).x-window.x,route.at(-1).z-window.z)>.001)throw Error("Route must end at the window");
   let state='working',x=start.x,z=start.z,yaw=start.yaw,age=0,walked=0,next=0,completed=false;
   function change(s){state=s;age=0;}
   function tick(dt,player,events={}){
     dt=clamp(dt,0,.1);age+=dt;
     const near=player.inBriefing&&player.windowDistance<=intercomRange&&player.visible;
     if(state==='working'&&player.inBriefing&&player.visible&&player.windowDistance<=noticeRange){change('noticing');}
     else if(state==='noticing'){
       const goal=Math.atan2(route[0].z-z,route[0].x-x);yaw=start.yaw+delta(start.yaw,goal)*smooth(age/turnTime);
       if(age>=turnTime)change('approaching');
     }else if(state==='approaching'){
       let budget=walkSpeed*dt;
       while(budget>0&&next<route.length){
         const p=route[next],dx=p.x-x,dz=p.z-z,d=Math.hypot(dx,dz);
         if(d<=.0001){next++;continue;}
         const goal=Math.atan2(dz,dx);yaw+=clamp(delta(yaw,goal),-dt*4,dt*4);
         const step=Math.min(budget,d);x+=dx/d*step;z+=dz/d*step;walked+=step;budget-=step;
         if(step>=d-.0001)next++;
       }
       if(next===route.length){x=window.x;z=window.z;change('waiting');}
     }else if(state==='waiting'){
       yaw+=clamp(delta(yaw,window.yaw),-dt*4,dt*4);
       if(near&&events.audioReady&&Math.abs(delta(yaw,window.yaw))<.08)change('intercom');
     }else if(state==='intercom'){
       if(!near&&!events.audioStarted){change('waiting');}
       else if(events.audioStarted)change('speaking');
     }else if(state==='speaking'&&events.audioEnded){completed=true;change('complete');}
     return status();
   }
   function status(){return {state,x,z,yaw,age,walked,completed,requestAudio:state==='intercom',lockMovement:state==='speaking',lockView:false,pose:state==='working'?'workstation':state==='approaching'?'walk':'standing'};}
   return {tick,status};
 }
 root.B2ScientistBlocking={create};
})(typeof window!=='undefined'?window:globalThis);
