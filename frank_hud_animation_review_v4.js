/* Isolated first-person animation review, no encounters or damage. */
(function(){
const layer=document.getElementById('handLayer'),left=document.getElementById('leftHand'),right=document.getElementById('rightHand');
const c=document.createElement('canvas');c.width=480;c.height=144;c.style.cssText='position:absolute;left:8%;bottom:0;width:84%;height:84%;image-rendering:pixelated;pointer-events:none;z-index:4';layer.append(c);
const g=c.getContext('2d');g.imageSmoothingEnabled=false;
const oldAction=requestAction,oldRefresh=refreshAction,oldMove=move;
let unarmed=null,armedArt=null,ready=false,armed=false,run=false,action=null,switching=null,nextSide=0,gait=0,weight=0,turn=0,last=performance.now(),lastPos=[px,pz,ang],error='';
const cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=x=>{x=cl(x);return x*x*(3-2*x)};
function load(path,expect,count){return fetch(path).then(r=>{if(!r.ok)throw Error(path+' HTTP '+r.status);return r.json()}).then(p=>new Promise((ok,no)=>{if(p.schema!==expect||p.width!==480||p.height!==144||p.count!==count)return no(Error('Invalid atlas'));let i=new Image();i.onload=()=>i.width===480&&i.height===144*count?ok(i):no(Error('Atlas dimensions'));i.onerror=()=>no(Error('Atlas image decode'));i.src=p.data}));}
function hud(){document.getElementById('weaponName').textContent=armed?'PISTOL':'UNARMED';document.getElementById('ammoValue').style.display='none';document.getElementById('inv0').textContent=armed?'REVIEW':'';}
function switchTo(to){if(!ready||switching||action||pendingUse||signReading||activeTerminal!==null||armed===to)return false;switching={to,at:performance.now(),swapped:false};return true}
function start(kind){if(!ready||switching||action||pendingUse||signReading||activeTerminal!==null)return false;action={kind,at:performance.now(),side:kind==='interact'?1:nextSide};if(kind==='punch')nextSide=1-nextSide;return true}
function sample(a,t){if(!a)return {active:false,frame:0,extension:0};let ms=t-a.at;if(a.kind==='punch'){if(ms>=550)return {active:false,frame:0,extension:0};let close=Math.min(ease(ms/75),1-ease((ms-185)/280)),ext=ms<75?0:ms<155?ease((ms-75)/80):ms<185?1:1-ease((ms-185)/280);return {active:true,frame:Math.round(close*4),extension:ext};}
if(a.kind==='interact'){if(ms>=360)return {active:false,frame:0,extension:0};let u=Math.min(ease(ms/100),1-ease((ms-170)/190));return {active:true,frame:u<.10?0:4+Math.max(1,Math.round(u*4)),extension:u*.65};}
if(a.kind==='reload'){if(ms>=900)return {active:false,frame:0,extension:0};return {active:true,frame:1+Math.min(19,Math.floor(ms/900*20)),extension:0};}
if(ms>=290)return {active:false,frame:0,extension:0};return {active:true,frame:0,extension:Math.sin(Math.PI*cl(ms/290))*.5};}
move=function(dx,dz){const speed=run?1:.48;return oldMove(dx*speed,dz*speed)};
requestAction=function(now=performance.now(),sx=VW/2,sy=VH/2){if(!ready||switching||action)return false;if(signReading||activeTerminal!==null||pendingUse)return oldAction(now,sx,sy);if(traceTarget(sx,sy)){const result=oldAction(now,sx,sy);if(result&&!armed&&pendingUse)action={kind:'interact',at:now,side:1};return result;}return start(armed?'fire':'punch')};
refreshAction=function(){oldRefresh();if(armed&&!traceTarget()&&activeTerminal===null&&!signReading){if(displayedAction!=='armedReview'){displayedAction='armedReview';useButton.title='Preview firing animation';useButton.setAttribute('aria-label',useButton.title);}useButton.setAttribute('data-ready',String(!action&&!switching));}};
function frame(now){requestAnimationFrame(frame);if(!ready)return;let dt=cl((now-last)/1000,0,.05);last=now;const distance=Math.hypot(px-lastPos[0],pz-lastPos[1])*CELL,speed=dt?distance/dt:0,da=Math.atan2(Math.sin(ang-lastPos[2]),Math.cos(ang-lastPos[2]));lastPos=[px,pz,ang];let b=1-Math.exp(-dt*8);weight+=(cl(speed/3)-weight)*b;turn+=(cl(-da/Math.max(.01,dt),-1,1)-turn)*b;gait=(gait+distance*3.3)%(Math.PI*2);
let lower=0;if(switching){let u=cl((now-switching.at)/520);if(u>=.5&&!switching.swapped){armed=switching.to;switching.swapped=true;hud();}lower=144*ease(u<.5?u*2:(1-u)*2);if(u===1)switching=null;}
let a=sample(action,now);if(action&&!a.active)action=null;
g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,480,144);
if(armed){let j=action?.kind==='reload'?a.frame:0;let recoil=action?.kind==='fire'?a.extension:0;const rise=Math.max(0,recoil*3.2+Math.sin(gait*2)*weight*.65);g.drawImage(armedArt,0,j*144,480,144,turn*3+Math.sin(gait)*weight*1.5,lower-rise,480,144+rise);}
else{for(let i=0;i<2;i++){let sign=i===0?1:-1,active=a.active&&action?.side===i,ext=active?a.extension:0,j=active?a.frame:0,step=Math.sin(gait)*sign,amp=weight*(run?1:.58)*(1-ext),shear=sign*(step*amp*.033-ext*.32),sy=1+step*amp*.042+ext*.38,dx=turn*3+step*amp*1.8+sign*ext*14;g.save();g.setTransform(1,0,shear,sy,-shear*144+dx,144*(1-sy)+lower);g.drawImage(unarmed,i*240,j*144,240,144,i*240,0,240,144);g.restore();}}
}
window.FrankHUDReview={equip:()=>switchTo(true),holster:()=>switchTo(false),reload:()=>armed&&start('reload'),interact:()=>!armed&&start('interact'),action:()=>start(armed?'fire':'punch'),run:()=>{run=!run;return run;},status:()=>({ready,error,armed,run,action:action?.kind??null,transition:!!switching})};
Promise.all([load('frank_hud_v3_pose_atlas.json','DUMB-HUD-V3',9),load('frank_hud_v4_armed_atlas.json','DUMB-HUD-ARMED-REVIEW-1',21)]).then(([u,a])=>{unarmed=u;armedArt=a;left.style.visibility=right.style.visibility='hidden';ready=true;hud();if(pass(32/CELL,64/CELL)){px=32/CELL;pz=64/CELL;ang=0;pitch=0;}lastPos=[px,pz,ang];render();requestAnimationFrame(frame)}).catch(e=>error=e.message);
})();