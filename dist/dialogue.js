// Each encounter owns its speech and may expose an action only during dialogue.
window.CampaignDialogue=(()=>{
 const style=document.createElement('style')
 style.textContent=`
 #speechPanel,#skipDialogue{position:fixed;box-sizing:border-box;color:#fbf7eb;
   font:600 clamp(13px,3.65dvh,19px)/1.3 system-ui,sans-serif;
   text-align:center;letter-spacing:normal;text-transform:none;z-index:49}
 #speechPanel{pointer-events:none;left:50%;transform:translateX(-50%);width:max-content;
   max-width:min(69vw,760px);bottom:calc(var(--hud-h,64px) + var(--safe-bottom,0px) + 12px);
   padding:0;border:0;background:transparent;box-shadow:none;color:#fff;
   font-size:clamp(13px,3.4dvh,18px);line-height:1.22;text-wrap:balance;
   -webkit-text-stroke:2px #080a09;paint-order:stroke fill;
   text-shadow:0 1px 3px #000,0 0 2px #000}
 #speechPanel strong{display:block;color:#bedfbb;font:700 .86em/1.2 monospace;
   letter-spacing:.1em;text-transform:uppercase;margin-bottom:2px}
 body.film3 #speechPanel{bottom:max(4dvh,env(safe-area-inset-bottom));max-width:82vw}
 #skipDialogue{background:rgba(5,14,14,.94);border:1px solid #6d8981;border-radius:4px;
   top:calc(env(safe-area-inset-top,0px) + 8px);right:max(12px,env(safe-area-inset-right));
   padding:8px 13px;min-height:44px;touch-action:manipulation;cursor:pointer;font-size:clamp(13px,3dvh,16px)}
 #skipDialogue:active{background:#28413a}
 #skipDialogue[hidden],#speechPanel[hidden]{display:none!important}
 `
 document.head.append(style)
 const panel=document.createElement('div'),name=document.createElement('strong'),words=document.createElement('span')
 panel.id='speechPanel';panel.append(name,words)
 const button=document.createElement('button')
 button.id='skipDialogue';button.type='button';button.textContent='Skip Dialogue'
 panel.hidden=button.hidden=true
 document.body.append(panel,button)
 let owner,actionOwner,skip
 for(const type of ['pointerdown','pointerup','touchstart','touchend','mousedown','mouseup'])
  window.addEventListener(type,e=>{if(e.target===button)e.stopPropagation()},{capture:true,passive:true})
 button.onclick=e=>{
  e.stopPropagation()
  if(!button.hidden&&!window.FreebuffAgentHost?.pause?.isPaused?.())skip?.()
 }
 return {
  show(key,who,text){
   owner=key
   if(name.textContent!==who)name.textContent=who
   if(words.textContent!==text)words.textContent=text
   if(panel.hidden)panel.hidden=false
  },
  clear(key){if(owner===key){owner=null;panel.hidden=true}},
  allow(key,fn){
   if(fn){actionOwner=key;skip=fn;if(button.hidden)button.hidden=false}
   else if(actionOwner===key){actionOwner=skip=null;button.hidden=true}
  }
 }
})()
