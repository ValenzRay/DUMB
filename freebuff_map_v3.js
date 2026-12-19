/* FB-007 Freebuff reusable Rookie Agent map engine v3.
 * Builds on the FB-006 engine (freebuff_map_v2.js) without changing it.
 * FB-007 fix: corridor discovery. FB-006 only marked the single cell under the
 * player, so walking the centre of a 2-cell-wide corridor left the far wall
 * undiscovered. v3 also marks the corridor cross-section at the player's
 * position (perpendicular to travel, limited to the same corridor region),
 * so both walls of the explored portion appear. Rooms still reveal their full
 * perimeter on entry. Closed doors, connectors, rooms and other regions are
 * never sampled, and branch cells beyond the corridor cross-section stay
 * hidden. Rendering, input, pause and event bindings are unchanged from v2.
 * Floor geometry and story/event bindings are supplied by a floor adapter
 * (freebuff_b2_map_v3.js). */
(function(){
'use strict';
if(window.FreebuffMap)return;
const STYLE_ID='freebuff-map-style-v2',PREF_KEY='freebuff_map_prefs_v1';
// FB-006: medium-small stays the default, but every size is now large enough
// to read on a phone in landscape (about 128 px at 844 x 390 CSS pixels).
const SIZE_RATIO={small:.036,medium:.05,large:.07};
const MINIMAP_SPAN=18; // world metres shown across the minimap
// FB-007: how far each side of the travel line is sampled, in cells. A value
// just over 1 reaches the opposite cell of a 2-cell-wide corridor from any
// position inside the player's own cell, and never further.
const CORRIDOR_CROSS_REACH=1.08;
const COL={
  fillRoom:'rgba(128,186,138,.19)',fillRoute:'rgba(116,172,126,.16)',
  fillRoomFull:'rgba(124,178,134,.18)',fillRouteFull:'rgba(112,164,122,.14)',
  line:'rgba(168,226,172,.96)',lineFull:'rgba(158,212,162,.94)',
  lineHalo:'rgba(2,9,5,.62)',
  doorUnknown:'#b7c6b9',doorOpen:'#a6ff92',doorLocked:'#ff8070',
  amber:'#ffc967',amberDim:'rgba(255,201,103,.55)',white:'#ffffff',
  grid:'rgba(120,170,126,.055)',bg:'#07110c',text:'rgba(199,230,200,.86)'
};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const easeOut=x=>1-(1-x)*(1-x);
function loadPrefs(){
  try{const p=JSON.parse(localStorage.getItem(PREF_KEY)||'{}');
    return {size:SIZE_RATIO[p.size]?p.size:'medium',hideMinimap:!!p.hideMinimap};
  }catch(e){return {size:'medium',hideMinimap:false}}
}
function savePrefs(p){try{localStorage.setItem(PREF_KEY,JSON.stringify(p))}catch(e){}}
function addStyle(doc,id,css){
  if(doc.getElementById(id))return;
  const s=doc.createElement('style');s.id=id;s.textContent=css;doc.head.append(s);
}
const CSS=`
.fbmap-minimap{position:fixed;z-index:8;display:block;background:transparent;border:0;padding:0;margin:0;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent;pointer-events:auto}
.fbmap-compact{position:fixed;z-index:8;display:none;align-items:center;justify-content:center;gap:5px;min-width:46px;height:30px;padding:0 9px;border:1px solid rgba(137,180,139,.55);border-radius:2px;background:rgba(7,17,12,.52);color:#a9cca9;font:bold 10px/1 monospace;letter-spacing:.12em;text-shadow:0 0 4px rgba(157,255,138,.25);touch-action:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
.fbmap-compact::before{content:"";width:9px;height:9px;border:1px solid currentColor;transform:rotate(45deg);opacity:.9}
.fbmap-suppressed{opacity:.42}
.fbmap-full{position:fixed;inset:0;z-index:60;display:none;flex-direction:column;background:radial-gradient(ellipse at 50% 46%,#0b1b12 0%,#07110c 62%,#040906 100%);color:#bcd7bd;font-family:monospace;touch-action:none;-webkit-user-select:none;user-select:none}
.fbmap-full[data-open="true"]{display:flex}
.fbmap-full::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.16;background:repeating-linear-gradient(0deg,rgba(170,220,176,.20) 0px,rgba(170,220,176,.20) 1px,transparent 1px,transparent 3px);mix-blend-mode:screen}
.fbmap-top{position:relative;z-index:1;display:flex;align-items:center;gap:12px;padding:max(8px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) 6px max(12px,env(safe-area-inset-left,0px));border-bottom:1px solid rgba(137,180,139,.28);flex:none}
.fbmap-title{display:flex;flex-direction:column;gap:2px;min-width:0}
.fbmap-sig{font:bold 13px/1.1 monospace;letter-spacing:.14em;color:#b9ffc0;text-shadow:0 0 7px rgba(157,255,138,.28);white-space:nowrap}
.fbmap-sub{font:9px/1.1 monospace;letter-spacing:.16em;color:rgba(154,190,156,.76);white-space:nowrap}
.fbmap-loc{flex:1;min-width:0;text-align:center;font:bold 11px/1.2 monospace;letter-spacing:.08em;color:#d7e8d2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fbmap-close{flex:none;min-height:34px;padding:0 12px;border:1px solid rgba(157,255,138,.55);background:rgba(22,44,29,.72);color:#d9ffd6;font:bold 11px/1 monospace;letter-spacing:.1em;border-radius:2px;touch-action:none;cursor:pointer}
.fbmap-close:active{background:#b9ffc0;color:#0a170e}
.fbmap-body{position:relative;flex:1;min-height:0;z-index:1}
.fbmap-full-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.fbmap-bottom{position:relative;z-index:1;display:flex;align-items:center;gap:10px 18px;flex-wrap:wrap;padding:7px max(12px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));border-top:1px solid rgba(137,180,139,.28);background:rgba(4,10,7,.55);flex:none}
.fbmap-legend{display:flex;align-items:center;gap:6px 13px;flex-wrap:wrap;flex:1;min-width:220px;font:9px/1.35 monospace;letter-spacing:.04em;color:rgba(185,214,186,.86)}
.fbmap-leg{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.fbmap-sw{display:inline-block;width:10px;height:10px;flex:none}
.fbmap-sw.room{border:1px solid rgba(145,190,148,.9);background:rgba(116,162,124,.22)}
.fbmap-sw.door{height:3px;width:13px;background:#9ba99d}
.fbmap-sw.door.open{background:#9dff8a;box-shadow:0 0 4px rgba(157,255,138,.75)}
.fbmap-sw.door.locked{background:#ff7764}
.fbmap-sw.elev{border:1px solid #ffc15c;background:rgba(255,193,92,.12)}
.fbmap-sw.poi{width:8px;height:8px;border:1px solid #ffc15c;background:rgba(255,193,92,.16);transform:rotate(45deg);margin:0 3px}
.fbmap-sw.done{width:8px;height:8px;border:1px solid rgba(255,193,92,.55);background:rgba(255,193,92,.06);transform:rotate(45deg);margin:0 3px}
.fbmap-sw.you{width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-bottom:8px solid #f4fff1}
.fbmap-sw.dot{width:6px;height:6px;border-radius:50%;background:#9ba99d}
.fbmap-sw.dot.open{background:#9dff8a}
.fbmap-sw.dot.locked{background:#ff7764}
.fbmap-settings{display:flex;align-items:center;gap:4px;flex-wrap:wrap;font:9px/1 monospace;letter-spacing:.06em;color:rgba(170,201,172,.82)}
.fbmap-settings button{min-height:28px;padding:0 8px;border:1px solid rgba(137,180,139,.34);background:rgba(10,24,16,.72);color:#b7d3b7;font:bold 9px/1 monospace;letter-spacing:.07em;border-radius:2px;touch-action:none;cursor:pointer}
.fbmap-settings button[data-active="true"]{border-color:#9dff8a;color:#dcffd8;background:rgba(34,68,44,.8);box-shadow:0 0 6px rgba(157,255,138,.18)}
.fbmap-settings button:active{background:#b9ffc0;color:#0a170e}
.fbmap-legend,.fbmap-settings{pointer-events:none}
.fbmap-legend *,.fbmap-settings *{pointer-events:none}
.fbmap-settings button{pointer-events:auto}
@media(orientation:portrait),(max-width:540px){
 .fbmap-top{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"title close" "loc loc";gap:4px 8px;padding-top:max(7px,env(safe-area-inset-top,0px))}
 .fbmap-title{grid-area:title}
 .fbmap-sig{font-size:11px}
 .fbmap-sub{font-size:8px}
 .fbmap-loc{grid-area:loc;text-align:left;font-size:10px;padding-top:2px}
 .fbmap-close{grid-area:close;min-height:32px;padding:0 9px;font-size:10px}
 .fbmap-bottom{flex-direction:column;align-items:stretch;gap:7px;padding-top:6px}
 .fbmap-legend{flex:none;width:100%;font-size:8px;gap:4px 9px;min-width:0}
 .fbmap-settings{width:100%;font-size:8px;justify-content:flex-start}
 .fbmap-settings button{min-height:26px;padding:0 6px;font-size:8px}
}
`;
const readyStates=new WeakMap();
function createEngine(cfg){
  const win=cfg.window||window,doc=win.document;
  const W=cfg.width,H=cfg.height,CELL=cfg.cellSize;
  const zoneAt=cfg.zoneAt, zoneKind=cfg.zoneKind, zoneLabel=cfg.zoneLabel;
  const isConnector=id=>id&&zoneKind(id)==='connector';
  const inBounds=(x,z)=>x>=0&&z>=0&&x<W&&z<H;
  const cellsKey=(x,z)=>z*W+x;
  // ---- static floor geometry / connected regions -------------------------
  const regionOfCell=new Int16Array(W*H);regionOfCell.fill(-1);
  const regions=[];
  for(let z=0;z<H;z++)for(let x=0;x<W;x++){
    const id=zoneAt(x,z);if(!id||regionOfCell[cellsKey(x,z)]>=0)continue;
    const index=regions.length,queue=[[x,z]],cells=[];regionOfCell[cellsKey(x,z)]=index;
    for(let qi=0;qi<queue.length;qi++){
      const [cx,cz]=queue[qi];cells.push(cellsKey(cx,cz));
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=cx+dx,nz=cz+dz;if(!inBounds(nx,nz))continue;
        const k=cellsKey(nx,nz);if(regionOfCell[k]>=0||zoneAt(nx,nz)!==id)continue;
        regionOfCell[k]=index;queue.push([nx,nz]);
      }
    }
    let x0=W,z0=H,x1=0,z1=0;for(const k of cells){const cx=k%W,cz=(k-cx)/W;if(cx<x0)x0=cx;if(cz<z0)z0=cz;if(cx>x1)x1=cx;if(cz>z1)z1=cz;}
    const region={index,id,kind:zoneKind(id),label:zoneLabel(id),cells,x0,z0,x1,z1,revealed:false};
    region.fillPath=buildRegionPath(region,true);region.strokePath=buildRegionPath(region,false);
    regions.push(region);
  }
  function lineEdge(path,x,z,dx,dz){
    const x0=x*CELL,z0=z*CELL,x1=x0+CELL,z1=z0+CELL;
    if(dx===1){path.moveTo(x1,z0);path.lineTo(x1,z1);}
    else if(dx===-1){path.moveTo(x0,z0);path.lineTo(x0,z1);}
    else if(dz===1){path.moveTo(x0,z1);path.lineTo(x1,z1);}
    else{path.moveTo(x0,z0);path.lineTo(x1,z0);}
  }
  function buildRegionPath(region,fill){
    const path=new Path2D(),set=new Set(region.cells),id=region.id;
    for(const k of region.cells){
      const x=k%W,z=(k-x)/W;
      if(fill){path.rect(x*CELL,z*CELL,CELL,CELL);continue;}
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,nz=z+dz,nk=inBounds(nx,nz)?cellsKey(nx,nz):-1;
        if(nk>=0&&set.has(nk))continue;
        const nid=inBounds(nx,nz)?zoneAt(nx,nz):0;
        let draw=false;
        if(region.kind==='room'){if(!isConnector(nid))draw=true;}
        else if(region.kind==='corridor'){if(!nid||(!isConnector(nid)&&nid!==id))draw=true;}
        else{if(!nid)draw=true;}
        if(draw)lineEdge(path,x,z,dx,dz);
      }
    }
    return path;
  }
  // ---- doors --------------------------------------------------------------
  const doors=(cfg.doors||[]).map((d,i)=>Object.assign({index:i},d));
  const doorsById=new Map(doors.map(d=>[d.id,d]));
  function findDoorRegions(d){
    const found=new Set();let connector=null;
    const probes=[[-d.dx*.45,-d.dz*.45],[d.dx*.45,d.dz*.45],[-d.dz*.45,d.dx*.45],[d.dz*.45,-d.dx*.45]];
    for(const [ox,oz] of probes){
      const x=Math.floor((d.x+ox)/CELL),z=Math.floor((d.z+oz)/CELL);if(!inBounds(x,z))continue;
      const ri=regionOfCell[cellsKey(x,z)];if(ri>=0&&regions[ri].kind==='connector'){connector=ri;break;}
    }
    if(connector!==null){
      for(const k of regions[connector].cells){
        const cx=k%W,cz=(k-cx)/W;
        for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const nx=cx+dx,nz=cz+dz;if(!inBounds(nx,nz))continue;const ri=regionOfCell[cellsKey(nx,nz)];
          if(ri>=0&&regions[ri].kind!=='connector')found.add(ri);
        }
      }
    }
    if(!found.size&&Array.isArray(d.rooms)){
      for(const ri of regions)if(d.rooms.includes(ri.id)&&ri.kind!=='connector')found.add(ri.index);
    }
    d.connectorRegion=connector;d.regionIndexes=[...found];
    return d;
  }
  doors.forEach(findDoorRegions);
  // ---- discovery state ----------------------------------------------------
  const prefs=loadPrefs();
  const state={
    regions,doors:new Map(doors.map(d=>[d.id,{discovered:false,status:'unknown'}])),
    explored:new Set(),exploredFill:new Path2D(),exploredStroke:new Path2D(),
    pois:new Map(),pulses:[],version:0,player:null,playerCell:null,location:'',
    lastRoomZone:null,fullOpen:false,pausedToken:null,
    moveDir:null,lastPlayerPos:null
  };
  const cfgElevators=cfg.elevators||[];
  function elevatorAccess(e){
    const ds=state.doors.get(e.doorId);
    if(!ds||!ds.discovered)return 'unknown';
    return ds.status==='unlocked'?'confirmed':ds.status==='locked'?'locked':'unknown';
  }
  function rebuildExploredPaths(){
    const fill=new Path2D(),stroke=new Path2D(),set=state.explored;
    for(const k of set){
      const x=k%W,z=(k-x)/W,id=zoneAt(x,z);fill.rect(x*CELL,z*CELL,CELL,CELL);
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,nz=z+dz,nk=inBounds(nx,nz)?cellsKey(nx,nz):-1;
        if(nk>=0&&set.has(nk))continue;
        const nid=inBounds(nx,nz)?zoneAt(nx,nz):0;
        let draw=false;
        if(!nid)draw=true;
        else if(isConnector(nid))draw=false;
        else if(nid===id)draw=false;
        else if(id&&isConnector(id))draw=false;
        else draw=true;
        if(draw)lineEdge(stroke,x,z,dx,dz);
      }
    }
    state.exploredFill=fill;state.exploredStroke=stroke;
  }
  function nowMs(){return win.performance?win.performance.now():Date.now()}
  function pulseDeferred(){return state.fullOpen||!!(cfg.isObscured&&cfg.isObscured());}
  function addPulse(kind,id){
    const p={kind,id,start:pulseDeferred()?-1:nowMs()};state.pulses.push(p);
    if(state.pulses.length>24)state.pulses.shift();
    fullDirty=true;
  }
  function flushPulses(now){
    if(pulseDeferred())return;
    for(const p of state.pulses)if(p.start<0)p.start=now;
  }
  function pulseAlpha(kind,id,now){
    let best=0;
    for(const p of state.pulses){if(p.kind!==kind||p.id!==id||p.start<0)continue;const u=(now-p.start)/1000;if(u>=0&&u<1){const a=1-u;if(a>best)best=a;}}
    return best;
  }
  function pulsesActive(now){return state.pulses.some(p=>p.start>=0&&now-p.start<1050)}
  function prunePulses(now){state.pulses=state.pulses.filter(p=>p.start<0||now-p.start<1050)}
  function touchVersion(){state.version++;fullDirty=true}
  function setDoor(id,status,now,opts){
    const ds=state.doors.get(id);if(!ds)return false;
    const prevDisc=ds.discovered,prevStat=ds.status;
    ds.discovered=true;
    let changed=!prevDisc;
    if(status&&status!=='unknown'&&status!==prevStat){ds.status=status;changed=true;}
    if(changed){addPulse('door',id);touchVersion();if(cfg.onKnowledge)cfg.onKnowledge('door',id,ds);}
    return changed;
  }
  function setPoi(id,data,now){
    const prev=state.pois.get(id);
    const next=Object.assign({id,type:'poi',status:'active',label:''},prev||{},data||{});
    if(!prev||prev.status!==next.status||prev.label!==next.label||prev.x!==next.x||prev.z!==next.z){
      state.pois.set(id,next);addPulse('poi',id);touchVersion();if(cfg.onKnowledge)cfg.onKnowledge('poi',id,next);return true;
    }
    return false;
  }
  function completePoi(id,now){
    const prev=state.pois.get(id);if(!prev||prev.status==='completed')return false;
    return setPoi(id,{status:'completed'},now);
  }
  function getPoi(id){return state.pois.get(id)}
  function revealRegion(reg,now){
    if(reg.kind!=='room'||reg.revealed)return false;
    reg.revealed=true;
    for(const d of doors)if(d.regionIndexes.includes(reg.index))setDoor(d.id,'unknown',now);
    for(const e of cfgElevators)if(e.zoneId===reg.id){
      const existing=state.pois.get(e.id);
      const data={id:e.id,type:'elevator',x:e.x,z:e.z,label:e.label||'ELEVATOR',status:'active',doorId:e.doorId};
      if(!existing){state.pois.set(e.id,data);addPulse('poi',e.id);}
    }
    touchVersion();if(cfg.onKnowledge)cfg.onKnowledge('region',reg.index,reg);
    return true;
  }
  // FB-007: add the corridor cross-section under the player. Samples a short
  // line perpendicular to the travel direction (or facing when standing still)
  // and keeps only cells of the player's own corridor region. It stops at the
  // first cell of another region, so a closed doorway, a room or any other
  // zone can never be revealed by this. The line is capped just past one cell
  // so it reaches the opposite side of a 2-cell corridor. A sampled cell is
  // also dropped when the corridor continues past it in the same perpendicular
  // direction, because that cell is the mouth of a side branch, not a wall.
  function exploreCorridorCross(p,regIndex,cx,cz){
    let dir=state.moveDir;
    if(!dir){const a=p.angle||0;dir={x:Math.cos(a),z:Math.sin(a)};}
    const perpX=-dir.z,perpZ=dir.x,step=CELL*.05,maxD=CELL*CORRIDOR_CROSS_REACH;
    let added=false;
    for(const sign of [1,-1]){
      const sx=perpX*sign,sz=perpZ*sign;
      const ox=Math.abs(sz)>=Math.abs(sx)?0:(sx>0?1:-1),oz=Math.abs(sz)>=Math.abs(sx)?(sz>0?1:-1):0;
      for(let d=step;d<=maxD+1e-6;d+=step){
        const wx=p.x+sx*d,wz=p.z+sz*d;
        const tx=Math.floor(wx/CELL),tz=Math.floor(wz/CELL);
        if(!inBounds(tx,tz))break;
        const k=cellsKey(tx,tz);
        if(regionOfCell[k]!==regIndex)break;
        if(tx===cx&&tz===cz)continue;
        const bx=tx+ox,bz=tz+oz;
        if(inBounds(bx,bz)&&regionOfCell[cellsKey(bx,bz)]===regIndex)continue;
        if(!state.explored.has(k)){state.explored.add(k);added=true;}
      }
    }
    return added;
  }
  function updateDiscovery(now,force){
    if(!cfg.player)return;
    const p=cfg.player();state.player=p;
    const cx=Math.floor(p.x/CELL),cz=Math.floor(p.z/CELL);
    if(!inBounds(cx,cz))return;
    const key=cellsKey(cx,cz),regIndex=regionOfCell[key],reg=regions[regIndex];
    state.playerCell=key;
    // FB-007: remember the travel direction for cross-section discovery.
    const last=state.lastPlayerPos;
    if(last){const mdx=p.x-last.x,mdz=p.z-last.z,ml=Math.hypot(mdx,mdz);if(ml>CELL*.02)state.moveDir={x:mdx/ml,z:mdz/ml};}
    state.lastPlayerPos={x:p.x,z:p.z};
    if(reg){
      const label=reg.label||'';
      if(reg.kind==='room'){
        revealRegion(reg,now);state.lastRoomZone=reg.id;if(label)state.location=label;
      }else{
        let added=false;
        if(!state.explored.has(key)){state.explored.add(key);added=true;}
        if(reg.kind==='corridor'&&exploreCorridorCross(p,regIndex,cx,cz))added=true;
        if(added){rebuildExploredPaths();touchVersion();if(cfg.onKnowledge)cfg.onKnowledge('explore',key,reg);}
        if(reg.kind==='corridor'){state.lastRoomZone=null;if(label)state.location=label;}
        else if(label)state.location=label;
      }
    }
    for(const d of doors){
      const ds=state.doors.get(d.id);if(ds.discovered)continue;
      if(cfg.canDiscoverDoor&&cfg.canDiscoverDoor(d,p))setDoor(d.id,'unknown',now);
    }
  }
  // ---- DOM / UI -----------------------------------------------------------
  addStyle(doc,STYLE_ID,CSS);
  const minimap=doc.createElement('canvas');minimap.className='fbmap-minimap';minimap.dataset.fbmapUi='minimap';minimap.setAttribute('role','button');minimap.setAttribute('aria-label','Open facility map');minimap.title='Facility map';
  const compact=doc.createElement('button');compact.type='button';compact.className='fbmap-compact';compact.dataset.fbmapUi='compact';compact.dataset.fbmapAction='open-full';compact.setAttribute('aria-label','Open facility map');compact.textContent='MAP';
  const full=doc.createElement('div');full.className='fbmap-full';full.dataset.fbmapUi='full';full.dataset.open='false';full.setAttribute('role','dialog');full.setAttribute('aria-label','Facility schematic map');
  const floorTitle=cfg.floorId||'B2';
  full.innerHTML='<div class="fbmap-top"><div class="fbmap-title"><span class="fbmap-sig">D.U.M.B. // '+floorTitle+'</span><span class="fbmap-sub">FACILITY SCHEMATIC // '+(cfg.roleLabel||'ROOKIE AGENT')+'</span></div><div class="fbmap-loc" id="fbmap-loc">LOC // --</div><button type="button" class="fbmap-close" data-fbmap-action="close" aria-label="Close map and resume">✕ CLOSE MAP</button></div><div class="fbmap-body"><canvas class="fbmap-full-canvas"></canvas></div><div class="fbmap-bottom"><div class="fbmap-legend"><span class="fbmap-leg"><i class="fbmap-sw room"></i>ROOM / ROUTE</span><span class="fbmap-leg"><i class="fbmap-sw door"></i>UNKNOWN DOOR</span><span class="fbmap-leg"><i class="fbmap-sw door open"></i>UNLOCKED</span><span class="fbmap-leg"><i class="fbmap-sw door locked"></i>LOCKED</span><span class="fbmap-leg"><i class="fbmap-sw elev"></i>ELEVATOR <i class="fbmap-sw dot open"></i>ACCESS <i class="fbmap-sw dot"></i>UNKNOWN <i class="fbmap-sw dot locked"></i>LOCKED</span><span class="fbmap-leg"><i class="fbmap-sw poi"></i>POINT OF INTEREST</span><span class="fbmap-leg"><i class="fbmap-sw done"></i>COMPLETED</span><span class="fbmap-leg"><i class="fbmap-sw you"></i>YOU</span></div><div class="fbmap-settings"><span>MINIMAP</span><button type="button" data-fbmap-action="size" data-size="small">SMALL</button><button type="button" data-fbmap-action="size" data-size="medium">MED-SMALL</button><button type="button" data-fbmap-action="size" data-size="large">LARGE</button><button type="button" data-fbmap-action="toggle-hide" id="fbmap-hide-btn">HIDE MINIMAP</button></div></div>';
  doc.body.append(minimap,compact,full);
  const fullCanvas=full.querySelector('.fbmap-full-canvas'),fullCtx=fullCanvas.getContext('2d');
  const locEl=full.querySelector('#fbmap-loc'),hideBtn=full.querySelector('#fbmap-hide-btn');
  const sizeBtns=[...full.querySelectorAll('[data-fbmap-action="size"]')];
  const miniCtx=minimap.getContext('2d');
  let fullDirty=true,dpr=1,sizeCss=100,lastMiniSig='',lastVis='',lastLayoutKey='';
  function refreshPrefsUi(){
    hideBtn.textContent=prefs.hideMinimap?'SHOW MINIMAP':'HIDE MINIMAP';
    for(const b of sizeBtns)b.dataset.active=String(b.dataset.size===prefs.size);
    state.version++;
  }
  refreshPrefsUi();
  function setPrefs(patch){Object.assign(prefs,patch);savePrefs(prefs);refreshPrefsUi();lastMiniSig='';fullDirty=true;state.version++;}
  function viewportSize(){
    const vv=win.visualViewport;
    const vw=win.innerWidth||(vv&&vv.width)||844,vh=win.innerHeight||(vv&&vv.height)||390;
    return {vw,vh};
  }
  function computeSize(){
    const {vw,vh}=viewportSize();
    const short=Math.min(vw,vh);
    const lo=Math.max(88,Math.round(short*.26)),hi=Math.min(196,Math.round(short*.46));
    return Math.round(clamp(Math.sqrt(SIZE_RATIO[prefs.size]*vw*vh),lo,hi));
  }
  function safePos(el,extraTop,extraLeft){el.style.top='calc(env(safe-area-inset-top,0px) + '+extraTop+'px)';el.style.left='calc(env(safe-area-inset-left,0px) + '+extraLeft+'px)';}
  function setupCanvas(c,w,h){
    const cw=Math.max(1,Math.round(w*dpr)),ch=Math.max(1,Math.round(h*dpr));
    if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch;}
  }
  function layout(force){
    const key=[win.innerWidth,win.innerHeight,dpr,sizeCss,prefs.size,prefs.hideMinimap,state.fullOpen,minimap.style.display].join('|');
    if(!force&&key===lastLayoutKey)return;
    lastLayoutKey=key;fullDirty=true;lastMiniSig='';
  }
  // ---- rendering ----------------------------------------------------------
  function doorColor(status){return status==='unlocked'?COL.doorOpen:status==='locked'?COL.doorLocked:COL.doorUnknown;}
  function inCanvas(x,y,w,h,pad){return x>=-pad&&y>=-pad&&x<=w+pad&&y<=h+pad;}
  function drawGeometry(g,scale,fullMap){
    g.lineJoin='miter';g.lineCap='butt';
    const roomFill=fullMap?COL.fillRoomFull:COL.fillRoom,routeFill=fullMap?COL.fillRouteFull:COL.fillRoute;
    g.fillStyle=roomFill;
    for(const r of state.regions)if(r.revealed)g.fill(r.fillPath);
    if(state.explored.size){g.fillStyle=routeFill;g.fill(state.exploredFill);}
    // Dark halo keeps outlines readable over bright or busy gameplay frames.
    g.lineWidth=3.2/scale;g.strokeStyle=COL.lineHalo;
    for(const r of state.regions)if(r.revealed)g.stroke(r.strokePath);
    if(state.explored.size)g.stroke(state.exploredStroke);
    g.lineWidth=1.6/scale;g.strokeStyle=fullMap?COL.lineFull:COL.line;
    for(const r of state.regions)if(r.revealed)g.stroke(r.strokePath);
    if(state.explored.size)g.stroke(state.exploredStroke);
  }
  function drawLock(g,x,y,size,color){
    g.save();g.strokeStyle=color;g.fillStyle=color;g.lineWidth=Math.max(1,size*.16);g.lineCap='round';
    g.beginPath();g.arc(x,y-size*.22,size*.26,Math.PI,0);g.stroke();
    g.fillStyle='rgba(6,14,9,.88)';g.fillRect(x-size*.38,y-size*.12,size*.76,size*.58);
    g.strokeRect(x-size*.38,y-size*.12,size*.76,size*.58);
    g.beginPath();g.arc(x,y+size*.11,size*.09,0,Math.PI*2);g.fillStyle=color;g.fill();
    g.restore();
  }
  function drawDoors(g,toX,toY,scale,now,mini,w,h){
    const base=mini?2.4:2.1,tick=mini?2.8:3.6,pad=mini?8:12;
    for(const d of doors){
      const ds=state.doors.get(d.id);if(!ds||!ds.discovered)continue;
      const tx=-d.dz,tz=d.dx,half=d.width/2;
      let x1=toX(d.x-tx*half),y1=toY(d.z-tz*half),x2=toX(d.x+tx*half),y2=toY(d.z+tz*half);
      if(!inCanvas(x1,y1,w,h,pad)&&!inCanvas(x2,y2,w,h,pad))continue;
      const cx=(x1+x2)/2,cy=(y1+y2)/2,color=doorColor(ds.status),pa=pulseAlpha('door',d.id,now);
      let nx=(y2-y1),ny=-(x2-x1);const nl=Math.hypot(nx,ny)||1;nx/=nl;ny/=nl;
      g.save();g.lineCap='round';g.strokeStyle=color;
      if(pa>0){
        g.globalAlpha=pa*.32;g.lineWidth=base+4+pa*4;g.shadowColor=color;g.shadowBlur=mini?5:9;
        g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();
        const rad=(mini?5:9)+easeOut(1-pa)*(mini?10:22);
        g.globalAlpha=pa*.55;g.lineWidth=mini?1:1.3;g.beginPath();g.arc(cx,cy,rad,0,Math.PI*2);g.stroke();
        g.shadowBlur=0;
      }
      g.globalAlpha=ds.status==='unknown'?.92:1;g.lineWidth=base;
      if(ds.status==='unlocked'){g.shadowColor=color;g.shadowBlur=mini?4:6;}
      g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();
      g.shadowBlur=0;g.globalAlpha=ds.status==='unknown'?.62:.9;g.lineWidth=Math.max(1,base*.7);
      g.beginPath();
      g.moveTo(x1-nx*tick,y1-ny*tick);g.lineTo(x1+nx*tick,y1+ny*tick);
      g.moveTo(x2-nx*tick,y2-ny*tick);g.lineTo(x2+nx*tick,y2+ny*tick);g.stroke();
      if(ds.status==='locked')drawLock(g,cx,cy,mini?8.4:10,color);
      g.restore();
    }
  }
  function drawElevators(g,toX,toY,scale,now,mini,w,h){
    for(const p of state.pois.values()){
      if(p.type!=='elevator')continue;
      const x=toX(p.x),y=toY(p.z),pad=mini?10:18;if(!inCanvas(x,y,w,h,pad))continue;
      const s=mini?12:15,pa=pulseAlpha('poi',p.id,now),acc=elevatorAccess(p);
      g.save();
      if(pa>0){g.globalAlpha=pa*.55;g.strokeStyle=COL.amber;g.lineWidth=mini?1:1.3;g.beginPath();g.arc(x,y,(mini?6:10)+easeOut(1-pa)*(mini?9:20),0,Math.PI*2);g.stroke();}
      g.globalAlpha=.95;g.strokeStyle=COL.amber;g.fillStyle='rgba(30,24,10,.72)';g.lineWidth=mini?1.2:1.6;g.shadowColor=COL.amber;g.shadowBlur=mini?2.5:5;
      g.beginPath();g.rect(x-s/2,y-s/2,s,s);g.fill();g.stroke();g.shadowBlur=0;
      g.fillStyle=COL.amber;g.beginPath();
      g.moveTo(x,y-s*.29);g.lineTo(x+s*.20,y-s*.06);g.lineTo(x-s*.20,y-s*.06);g.closePath();g.fill();
      g.beginPath();g.moveTo(x,y+s*.29);g.lineTo(x+s*.20,y+s*.06);g.lineTo(x-s*.20,y+s*.06);g.closePath();g.fill();
      const dr=mini?2.2:3.3,dx=x+s*.56,dy=y+s*.56,dc=acc==='confirmed'?COL.doorOpen:acc==='locked'?COL.doorLocked:COL.doorUnknown;
      g.fillStyle=dc;g.strokeStyle='rgba(5,12,8,.95)';g.lineWidth=1;g.beginPath();g.arc(dx,dy,dr,0,Math.PI*2);g.fill();g.stroke();
      g.restore();
    }
  }
  function drawPois(g,toX,toY,scale,now,mini,w,h){
    for(const p of state.pois.values()){
      if(p.type==='elevator')continue;
      const x=toX(p.x),y=toY(p.z),pad=mini?9:16;if(!inCanvas(x,y,w,h,pad))continue;
      const completed=p.status==='completed',r=mini?5.6:7.2,pa=pulseAlpha('poi',p.id,now);
      g.save();
      if(pa>0){g.globalAlpha=pa*.55;g.strokeStyle=COL.amber;g.lineWidth=mini?1:1.3;g.beginPath();g.arc(x,y,r+2+easeOut(1-pa)*(mini?8:18),0,Math.PI*2);g.stroke();}
      g.translate(x,y);g.rotate(Math.PI/4);
      g.globalAlpha=completed?.58:1;g.strokeStyle=COL.amber;g.fillStyle=completed?'rgba(255,193,92,.07)':'rgba(255,193,92,.16)';g.lineWidth=mini?1.3:1.7;
      if(!completed){g.shadowColor=COL.amber;g.shadowBlur=mini?2.5:5;}
      g.beginPath();g.rect(-r*.68,-r*.68,r*1.36,r*1.36);g.fill();g.stroke();g.shadowBlur=0;
      if(!completed){g.fillStyle=COL.amber;g.beginPath();g.arc(0,0,mini?1.25:1.8,0,Math.PI*2);g.fill();}
      g.restore();
      if(completed){
        g.save();g.strokeStyle=COL.amber;g.globalAlpha=.72;g.lineWidth=mini?1.3:1.9;g.lineCap='round';g.lineJoin='round';
        g.beginPath();g.moveTo(x-r*.55,y-r*.02);g.lineTo(x-r*.12,y+r*.40);g.lineTo(x+r*.62,y-r*.42);g.stroke();g.restore();
      }
      if(!mini&&p.label){
        g.save();g.font='bold 9px monospace';g.textAlign='left';g.textBaseline='middle';
        g.fillStyle=completed?'rgba(255,205,130,.62)':'rgba(255,214,150,.94)';
        g.shadowColor='rgba(3,9,6,.95)';g.shadowBlur=4;
        g.fillText(p.label.toUpperCase(),x+r+4,y+.5);g.restore();
      }
    }
  }
  function drawArrow(g,x,y,angle,size,mini){
    const s=size;
    g.save();g.translate(x,y);g.rotate(angle+Math.PI/2);
    g.beginPath();g.moveTo(0,-s);g.lineTo(s*.64,s*.82);g.lineTo(0,s*.44);g.lineTo(-s*.64,s*.82);g.closePath();
    g.shadowColor='rgba(244,255,241,.85)';g.shadowBlur=mini?5:8;
    g.fillStyle=COL.white;g.fill();
    g.shadowBlur=0;g.lineWidth=mini?1:1.3;g.strokeStyle='rgba(16,35,22,.9)';g.stroke();
    g.restore();
  }
  function drawRoomLabels(g,toX,toY,scale,w,h){
    g.save();g.textAlign='center';g.textBaseline='middle';g.font='bold 9px monospace';
    for(const r of state.regions){
      if(!r.revealed||r.kind!=='room'||r.cells.length<4)continue;
      if(!r.label)continue;
      const cx=(r.x0+(r.x1-r.x0+1)/2)*CELL,cz=(r.z0+(r.z1-r.z0+1)/2)*CELL;
      const x=toX(cx),y=toY(cz);if(x<12||y<12||x>w-12||y>h-12)continue;
      const span=(r.x1-r.x0+1)*CELL*scale;
      let label=r.label;if(span<label.length*5.4){if(span<44)continue;}
      g.fillStyle='rgba(4,11,7,.72)';g.fillText(label,x+1,y+1);
      g.fillStyle=COL.text;g.fillText(label,x,y);
    }
    g.restore();
  }
  function getBounds(){
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    const add=(cx,cz)=>{x0=Math.min(x0,cx*CELL);z0=Math.min(z0,cz*CELL);x1=Math.max(x1,(cx+1)*CELL);z1=Math.max(z1,(cz+1)*CELL);};
    for(const r of state.regions)if(r.revealed)for(const k of r.cells){const cx=k%W,cz=(k-cx)/W;add(cx,cz);}
    for(const k of state.explored){const cx=k%W,cz=(k-cx)/W;add(cx,cz);}
    if(!isFinite(x0))return null;
    return {x0,z0,x1,z1};
  }
  function renderMinimap(now){
    if(prefs.hideMinimap)return;
    const css=sizeCss;setupCanvas(minimap,css,css);
    const g=miniCtx;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,minimap.width,minimap.height);
    const p=state.player;if(!p)return;
    const scale=css/MINIMAP_SPAN,cx=css/2,cy=css/2;
    g.save();g.setTransform(dpr*scale,0,0,dpr*scale,dpr*(cx-p.x*scale),dpr*(cy-p.z*scale));drawGeometry(g,scale,false);g.restore();
    g.setTransform(dpr,0,0,dpr,0,0);
    const toX=wx=>cx+(wx-p.x)*scale,toY=wz=>cy+(wz-p.z)*scale;
    drawDoors(g,toX,toY,scale,now,true,css,css);
    drawElevators(g,toX,toY,scale,now,true,css,css);
    drawPois(g,toX,toY,scale,now,true,css,css);
    g.globalCompositeOperation='destination-in';
    const grad=g.createRadialGradient(cx,cy,css*.22,cx,cy,css*.5);
    grad.addColorStop(0,'rgba(0,0,0,1)');grad.addColorStop(.66,'rgba(0,0,0,1)');grad.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=grad;g.fillRect(0,0,css,css);g.globalCompositeOperation='source-over';
    drawArrow(g,cx,cy,p.angle,Math.max(7.5,css*.092),true);
  }
  function renderFull(now){
    if(!state.fullOpen)return;
    const w=fullCanvas.clientWidth||fullCanvas.parentElement.clientWidth,h=fullCanvas.clientHeight||fullCanvas.parentElement.clientHeight;
    if(w<20||h<20)return;setupCanvas(fullCanvas,w,h);
    const g=fullCtx;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,fullCanvas.width,fullCanvas.height);
    g.setTransform(dpr,0,0,dpr,0,0);
    const bg=g.createRadialGradient(w*.5,h*.46,10,w*.5,h*.46,Math.max(w,h)*.72);
    bg.addColorStop(0,'rgba(14,32,21,.62)');bg.addColorStop(1,'rgba(4,10,7,.2)');g.fillStyle=bg;g.fillRect(0,0,w,h);
    g.strokeStyle=COL.grid;g.lineWidth=1;g.beginPath();
    for(let x=28;x<w;x+=28){g.moveTo(x+.5,0);g.lineTo(x+.5,h);}
    for(let y=28;y<h;y+=28){g.moveTo(0,y+.5);g.lineTo(w,y+.5);}
    g.stroke();
    const p=state.player;const bounds=getBounds();
    locEl.textContent='LOC // '+(state.location||'UNKNOWN');
    if(!p||!bounds){g.fillStyle=COL.text;g.font='bold 12px monospace';g.textAlign='center';g.fillText('NO SURVEY DATA',w/2,h/2);return;}
    const pad=Math.max(24,Math.min(w,h)*.085);
    const spanX=Math.max(2.8,bounds.x1-bounds.x0),spanZ=Math.max(2.8,bounds.z1-bounds.z0);
    let scale=Math.min((w-pad*2)/spanX,(h-pad*2)/spanZ);scale=Math.min(scale,58);scale=Math.max(scale,2.2);
    const mw=spanX*scale,mh=spanZ*scale,offX=(w-mw)/2-bounds.x0*scale,offY=(h-mh)/2-bounds.z0*scale;
    g.save();g.setTransform(dpr*scale,0,0,dpr*scale,dpr*offX,dpr*offY);drawGeometry(g,scale,true);g.restore();
    g.setTransform(dpr,0,0,dpr,0,0);
    const toX=wx=>offX+wx*scale,toY=wz=>offY+wz*scale;
    drawRoomLabels(g,toX,toY,scale,w,h);
    drawDoors(g,toX,toY,scale,now,false,w,h);
    drawElevators(g,toX,toY,scale,now,false,w,h);
    drawPois(g,toX,toY,scale,now,false,w,h);
    drawArrow(g,toX(p.x),toY(p.z),p.angle,Math.max(8,Math.min(12,Math.min(w,h)*.03)),false);
    // restrained corner brackets around the drawing field
    const bx=10.5,by=10.5,bw=w-21,bh=h-21,cl=Math.min(22,w*.06);g.save();g.strokeStyle='rgba(147,190,150,.34)';g.lineWidth=1;
    g.beginPath();g.moveTo(bx,by+cl);g.lineTo(bx,by);g.lineTo(bx+cl,by);g.moveTo(bx+bw-cl,by);g.lineTo(bx+bw,by);g.lineTo(bx+bw,by+cl);g.moveTo(bx+bw,by+bh-cl);g.lineTo(bx+bw,by+bh);g.lineTo(bx+bw-cl,by+bh);g.moveTo(bx+cl,by+bh);g.lineTo(bx,by+bh);g.lineTo(bx,by+bh-cl);g.stroke();g.restore();
  }
  // ---- frame / visibility ------------------------------------------------
  function syncVisibility(){
    const cutHidden=!!(cfg.isMapHidden&&cfg.isMapHidden());
    const allowed=!!(cfg.canInteract&&cfg.canInteract());
    const sig=[cutHidden,allowed,prefs.hideMinimap,state.fullOpen,sizeCss,dpr,win.innerWidth,win.innerHeight].join('|');
    if(sig!==lastVis){
      lastVis=sig;
      if(cutHidden||state.fullOpen){
        minimap.style.display='none';compact.style.display='none';
      }else if(prefs.hideMinimap){
        minimap.style.display='none';compact.style.display='inline-flex';
      }else{
        minimap.style.display='block';compact.style.display='none';
      }
      minimap.classList.toggle('fbmap-suppressed',!allowed);
      compact.classList.toggle('fbmap-suppressed',!allowed);
      // While suppressed, let touches pass to the scene's own UI (e.g. reading
      // screen close) instead of swallowing them; the map cannot open then.
      minimap.style.pointerEvents=allowed?'auto':'none';compact.style.pointerEvents=allowed?'auto':'none';
    }
    if(!cutHidden&&!state.fullOpen){
      if(prefs.hideMinimap)safePos(compact,30,10);
      else{
        safePos(minimap,30,10);
        minimap.style.width=sizeCss+'px';minimap.style.height=sizeCss+'px';
      }
    }
  }
  function openFull(){
    if(state.fullOpen)return false;
    if(!(cfg.canInteract&&cfg.canInteract()))return false;
    state.fullOpen=true;full.dataset.open='true';
    addFullCapture();
    state.pausedToken=cfg.onOpenFull?cfg.onOpenFull():true;
    fullDirty=true;lastLayoutKey='';lastVis='';
    layout(true);syncVisibility();
    requestRenderFull();
    return true;
  }
  function closeFull(force){
    if(!state.fullOpen)return false;
    state.fullOpen=false;full.dataset.open='false';
    removeFullCapture();
    const token=state.pausedToken;state.pausedToken=null;
    if(cfg.onCloseFull)cfg.onCloseFull(token);
    flushPulses(nowMs());lastVis='';lastMiniSig='';fullDirty=true;
    syncVisibility();
    return true;
  }
  function requestRenderFull(){fullDirty=true}
  function handleAction(el){
    if(!el)return;
    const a=el.dataset.fbmapAction;
    if(a==='open-full')openFull();
    else if(a==='close')closeFull();
    else if(a==='size'&&SIZE_RATIO[el.dataset.size]){setPrefs({size:el.dataset.size});layout(true);}
    else if(a==='toggle-hide'){setPrefs({hideMinimap:!prefs.hideMinimap});layout(true);}
  }
  // ---- input isolation ---------------------------------------------------
  // FB-006: the minimap and the compact MAP button handle their own taps
  // directly. Window-level capture blockers are added ONLY while the
  // full-screen map is open, so gameplay sticks and buttons always receive
  // their touches untouched.
  let lastActionAt=-1e9,lastActionKey='';
  function blockEvent(e){if(e.cancelable)e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}
  function actionElement(target){return target&&target.closest?target.closest('[data-fbmap-action]'):null;}
  function runAction(a){
    if(!a)return;
    const key=a.dataset.fbmapAction+'|'+(a.dataset.size||'')+'|'+(a.id||'');
    const t=nowMs();if(key===lastActionKey&&t-lastActionAt<450)return;
    lastActionAt=t;lastActionKey=key;handleAction(a);
  }
  function bindOpenTarget(el){
    let lastOpen=-1e9;
    const open=function(e){
      if(e.cancelable)e.preventDefault();e.stopPropagation();
      const t=nowMs();if(t-lastOpen<250)return;lastOpen=t;
      if(cfg.canInteract&&cfg.canInteract())openFull();
    };
    el.addEventListener('pointerdown',open,{passive:false});
    el.addEventListener('touchstart',open,{passive:false});
    el.addEventListener('click',e=>{if(e.cancelable)e.preventDefault();e.stopPropagation();},{passive:false});
  }
  function onFullCapture(e){
    if(!state.fullOpen)return;
    blockEvent(e);
    if(e.type==='keydown'&&e.key==='Escape'){closeFull();return;}
    if(e.type==='pointerdown'||e.type==='touchstart'||e.type==='mousedown'||e.type==='click'){
      let target=e.target;
      if(e.type==='touchstart'&&e.changedTouches&&e.changedTouches[0]){
        const t=e.changedTouches[0];target=doc.elementFromPoint(t.clientX,t.clientY)||target;
      }
      runAction(actionElement(target));
    }
  }
  const FULL_CAPTURE_EVENTS=['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel','mousedown','mouseup','click','dblclick','contextmenu','wheel','dragstart','keydown','keyup'];
  let fullCaptureOn=false;
  function addFullCapture(){
    if(fullCaptureOn)return;fullCaptureOn=true;
    for(const ev of FULL_CAPTURE_EVENTS)win.addEventListener(ev,onFullCapture,{capture:true,passive:false});
  }
  function removeFullCapture(){
    if(!fullCaptureOn)return;fullCaptureOn=false;
    for(const ev of FULL_CAPTURE_EVENTS)win.removeEventListener(ev,onFullCapture,{capture:true});
  }
  bindOpenTarget(minimap);bindOpenTarget(compact);
  win.addEventListener('resize',()=>layout(true));
  win.addEventListener('orientationchange',()=>{layout(true);setTimeout(()=>layout(true),120);setTimeout(()=>layout(true),400);});
  if(win.screen&&win.screen.orientation&&win.screen.orientation.addEventListener)
    win.screen.orientation.addEventListener('change',()=>{layout(true);setTimeout(()=>layout(true),120);});
  if(win.visualViewport&&win.visualViewport.addEventListener)
    win.visualViewport.addEventListener('resize',()=>layout(true));
  // ---- main loop (native rAF captured before any adapter frame gate) ------
  const nativeRAF=win.requestAnimationFrame.bind(win);
  let rafRunning=false,lastNow=0;
  function frame(now){
    if(!rafRunning)return;
    dpr=Math.min(win.devicePixelRatio||1,2);
    sizeCss=computeSize();
    if(state.fullOpen){
      flushPulses(now);
      if(fullDirty||pulsesActive(now)){renderFull(now);fullDirty=false;}
      prunePulses(now);
    }else{
      updateDiscovery(now,false);
      if(cfg.onFrame)cfg.onFrame(now,api);
      flushPulses(now);
      const p=state.player||{x:0,z:0,angle:0};
      const activePulse=pulsesActive(now);
      const sig=[state.version,Math.round(p.x*40),Math.round(p.z*40),Math.round(p.angle*180),sizeCss,dpr,prefs.hideMinimap,activePulse].join('|');
      if(sig!==lastMiniSig){renderMinimap(now);lastMiniSig=sig;}
      prunePulses(now);
    }
    syncVisibility();
    nativeRAF(frame);
  }
  // ---- public API --------------------------------------------------------
  const api={
    mode:'rookie',floorId:cfg.floorId||'B2',state,
    update(now){updateDiscovery(now||nowMs(),true)},
    reveal:()=>updateDiscovery(nowMs(),true),
    setDoorStatus(id,status,now){return setDoor(id,status,now||nowMs())},
    getDoorStatus(id){const ds=state.doors.get(id);return ds?ds.status:null},
    isDoorDiscovered(id){const ds=state.doors.get(id);return !!(ds&&ds.discovered)},
    witnessDoor(id,now){const ds=state.doors.get(id);if(!ds||ds.status==='locked')return false;return setDoor(id,'unlocked',now||nowMs())},
    setPoi(id,data,now){return setPoi(id,data,now||nowMs())},
    completePoi(id,now){return completePoi(id,now||nowMs())},
    getPoi,
    discoverElevator(id){
      const e=cfgElevators.find(v=>v.id===id);if(!e)return false;
      if(state.pois.has(id))return false;
      state.pois.set(id,{id:e.id,type:'elevator',x:e.x,z:e.z,label:e.label||'ELEVATOR',status:'active',doorId:e.doorId});
      addPulse('poi',id);touchVersion();return true;
    },
    openFull,closeFull,
    resetRun(){
      for(const r of state.regions)r.revealed=false;
      state.explored.clear();rebuildExploredPaths();
      for(const ds of state.doors.values()){ds.discovered=false;ds.status='unknown';}
      state.pois.clear();state.pulses=[];state.lastRoomZone=null;state.location='';state.moveDir=null;state.lastPlayerPos=null;state.version++;
      fullDirty=true;lastMiniSig='';
      updateDiscovery(nowMs(),true);state.pulses=[];
    },
    get prefs(){return prefs},
    status(){
      const p=state.player||{x:0,z:0,angle:0};
      return {
        mode:api.mode,floorId:api.floorId,fullOpen:state.fullOpen,
        prefs:{size:prefs.size,hideMinimap:prefs.hideMinimap},
        minimap:{visible:minimap.style.display!=='none',sizeCss,rect:minimap.getBoundingClientRect?{x:minimap.getBoundingClientRect().x,y:minimap.getBoundingClientRect().y,w:minimap.getBoundingClientRect().width,h:minimap.getBoundingClientRect().height}:null},
        compactVisible:compact.style.display!=='none',
        regions:state.regions.map(r=>({index:r.index,id:r.id,label:r.label,kind:r.kind,revealed:r.revealed,cells:r.cells.length})),
        explored:[...state.explored],
        doors:doors.map(d=>{const ds=state.doors.get(d.id);return {id:d.id,index:d.index,kind:d.kind,x:d.x,z:d.z,width:d.width,discovered:ds.discovered,status:ds.status,levelIndex:d.levelIndex};}),
        pois:[...state.pois.values()].map(p=>Object.assign({},p,{access:p.type==='elevator'?elevatorAccess(p):undefined})),
        player:{x:p.x,z:p.z,angle:p.angle},
        location:state.location,
        pulses:state.pulses.map(p=>({kind:p.kind,id:p.id,start:p.start}))
      };
    },
    _forceClose(){return closeFull(true)}
  };
  state.regionOfCell=regionOfCell;
  updateDiscovery(nowMs(),true);state.pulses=[];
  syncVisibility();
  rafRunning=true;nativeRAF(frame);
  readyStates.set(api,true);
  return api;
}
window.FreebuffMap={version:3,createEngine,SIZE_RATIO,MINIMAP_SPAN};
})();
