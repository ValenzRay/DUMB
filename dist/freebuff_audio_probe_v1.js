/* FB-015 developer audio probe v1 (dev/diagnostics only).
 * Lightweight, idempotent per-window counter used for baseline vs optimized
 * comparisons and diagnostics. It never creates audio or changes playback:
 *  - counts AudioContext constructions after injection;
 *  - counts AudioBufferSourceNode / OscillatorNode starts and natural ends
 *    (active / peak / looping active / peak).
 * Limitations: sources created and started before injection are not counted;
 * Safari exposes no global active-node count.
 * Public: window.FreebuffAudioProbe = {version, status(), reset()}
 */
(function(root){
'use strict';
if(root.FreebuffAudioProbe&&root.FreebuffAudioProbe.version>=1)return;
var win=root;
var stats={contextsCreated:0,sourcesStarted:0,sourcesEnded:0,sourcesPeak:0,loopsStarted:0,loopsActive:0,loopsPeak:0,oscStarted:0,oscPeak:0};
var active={buffer:new Set(),osc:new Set()};
var totals={started:0,ended:0,peak:0};
var nodeCounts={gain:0,filter:0,panner:0,compressor:0,oscillator:0,bufferSource:0};
function wrapCreate(proto,method,key){
  try{
    if(!proto||typeof proto[method]!=='function'||proto[method].__fbAudioProbe)return;
    var orig=proto[method];
    var wrapped=function(){nodeCounts[key]++;return orig.apply(this,arguments);};
    wrapped.__fbAudioProbe=true;
    proto[method]=wrapped;
  }catch(e){}
}
(function(){
  var p=win.AudioContext&&win.AudioContext.prototype;
  if(!p)p=win.webkitAudioContext&&win.webkitAudioContext.prototype;
  if(p){
    wrapCreate(p,'createGain','gain');
    wrapCreate(p,'createBiquadFilter','filter');
    wrapCreate(p,'createStereoPanner','panner');
    wrapCreate(p,'createDynamicsCompressor','compressor');
    wrapCreate(p,'createOscillator','oscillator');
    wrapCreate(p,'createBufferSource','bufferSource');
  }
})();

function wrapCtor(key){
  try{
    var Orig=win[key];
    if(typeof Orig!=='function')return;
    if(Orig.__fbAudioProbeCtor)return;
    var W=function(){
      var c=Reflect.construct(Orig,arguments,Orig);
      stats.contextsCreated++;
      return c;
    };
    W.prototype=Orig.prototype;
    try{Object.setPrototypeOf(W,Orig);}catch(e){}
    W.__fbAudioProbeCtor=true;
    win[key]=W;
  }catch(e){}
}
wrapCtor('AudioContext');
wrapCtor('webkitAudioContext');

function wrapStart(proto,kind){
  try{
    if(!proto||typeof proto.start!=='function'||proto.start.__fbAudioProbe)return;
    var orig=proto.start;
    var wrapped=function(){
      var node=this;
      var counted=false;
      function count(){
        if(counted)return;counted=true;
        node.__fbProbeCounted=true;
        active[kind].add(node);
        stats.sourcesStarted++;
        if(kind==='osc')stats.oscStarted++;
        if(kind==='buffer'&&node.loop===true){
          node.__fbProbeLoop=true;stats.loopsStarted++;stats.loopsActive++;stats.loopsPeak=Math.max(stats.loopsPeak,stats.loopsActive);
        }
        var total=active.buffer.size+active.osc.size;
        stats.sourcesPeak=Math.max(stats.sourcesPeak,total);
        if(kind==='osc')stats.oscPeak=Math.max(stats.oscPeak,active.osc.size);
        try{
          node.addEventListener('ended',function onEnd(){
            try{node.removeEventListener('ended',onEnd);}catch(e){}
            if(!active[kind].has(node))return;
            active[kind].delete(node);stats.sourcesEnded++;
            if(node.__fbProbeLoop){node.__fbProbeLoop=false;stats.loopsActive=Math.max(0,stats.loopsActive-1);}
          });
        }catch(e){}
        totals.started++;totals.peak=Math.max(totals.peak,active.buffer.size+active.osc.size);
      }
      if(node.__fbProbeCounted)count();
      else{try{orig.apply(node,arguments);}catch(e){throw e;}count();return undefined;}
      return orig.apply(node,arguments);
    };
    wrapped.__fbAudioProbe=true;
    proto.start=wrapped;
  }catch(e){}
}
wrapStart(win.AudioBufferSourceNode&&win.AudioBufferSourceNode.prototype,'buffer');
wrapStart(win.OscillatorNode&&win.OscillatorNode.prototype,'osc');

function status(){
  return {version:1,contextsCreated:stats.contextsCreated,
    sourcesStarted:stats.sourcesStarted,sourcesEnded:stats.sourcesEnded,sourcesActive:active.buffer.size+active.osc.size,sourcesPeak:stats.sourcesPeak,
    bufferActive:active.buffer.size,bufferStarted:stats.sourcesStarted,loopsStarted:stats.loopsStarted,loopsActive:stats.loopsActive,loopsPeak:stats.loopsPeak,
    oscActive:active.osc.size,oscStarted:stats.oscStarted,oscPeak:stats.oscPeak,
    nodesCreated:{gain:nodeCounts.gain,filter:nodeCounts.filter,panner:nodeCounts.panner,compressor:nodeCounts.compressor,oscillator:nodeCounts.oscillator,bufferSource:nodeCounts.bufferSource}};
}
function reset(){
  stats.contextsCreated=0;stats.sourcesStarted=0;stats.sourcesEnded=0;stats.sourcesPeak=0;
  stats.loopsStarted=0;stats.loopsActive=0;stats.loopsPeak=0;stats.oscStarted=0;stats.oscPeak=0;
  active.buffer.clear();active.osc.clear();totals={started:0,ended:0,peak:0};
  Object.keys(nodeCounts).forEach(function(k){nodeCounts[k]=0;});
  return status();
}
root.FreebuffAudioProbe={version:1,status:status,reset:reset};
})(typeof window!=='undefined'?window:globalThis);
