/* FB-008 Freebuff map save extension v1 for the approved Rookie Agent map engine v3.
 * Load this AFTER freebuff_map_v3.js and BEFORE freebuff_b2_map_v3.js.
 * It does not change map behavior, rendering, input or UI. It wraps
 * FreebuffMap.createEngine() so the returned engine also offers:
 *   engine.exportState()          -> plain JSON snapshot of map knowledge
 *   engine.importState(snapshot)  -> {ok, restored, warnings, reason?}
 * The snapshot holds only stable, serializable discovery state: revealed room
 * regions (index + zone id + kind), explored cell keys (z * width + x), known
 * doors (discovered + status) and POIs. It never holds paths, pulses or timers.
 * freebuff_map_v3.js stays unchanged; FreebuffMap.version stays 3 and
 * FreebuffMap.saveExtension reports 1. */
(function(){
'use strict';
if(window.FreebuffMap&&window.FreebuffMap.saveExtension===1)return;
const FM=window.FreebuffMap;
if(!FM||typeof FM.createEngine!=='function'||!(FM.version>=3))throw Error('FB-008 map save extension needs FreebuffMap engine v3');
const SAVE_SCHEMA=1;
const origCreate=FM.createEngine;
function extend(engine,cfg){
  const state=engine.state;
  const W=cfg.width,H=cfg.height,CELL=cfg.cellSize,zoneAt=cfg.zoneAt;
  const isConnector=id=>id&&cfg.zoneKind(id)==='connector';
  const inBounds=(x,z)=>x>=0&&z>=0&&x<W&&z<H;
  // Same stroke rules as engine v3 rebuildExploredPaths(): draw an edge where
  // the neighbouring cell is empty, or differs and neither side is a connector.
  function lineEdge(path,x,z,dx,dz){
    const x0=x*CELL,z0=z*CELL,x1=x0+CELL,z1=z0+CELL;
    if(dx===1){path.moveTo(x1,z0);path.lineTo(x1,z1);}
    else if(dx===-1){path.moveTo(x0,z0);path.lineTo(x0,z1);}
    else if(dz===1){path.moveTo(x0,z1);path.lineTo(x1,z1);}
    else{path.moveTo(x0,z0);path.lineTo(x1,z0);}
  }
  function rebuildExploredPaths(){
    const fill=new Path2D(),stroke=new Path2D(),set=state.explored;
    for(const k of set){
      const x=k%W,z=(k-x)/W,id=zoneAt(x,z);fill.rect(x*CELL,z*CELL,CELL,CELL);
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,nz=z+dz,nk=inBounds(nx,nz)?nz*W+nx:-1;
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
  engine.exportState=function(){
    return {
      schema:SAVE_SCHEMA,
      floorId:cfg.floorId||'B2',
      width:W,height:H,cellSize:CELL,
      regions:state.regions.filter(r=>r.revealed).map(r=>({index:r.index,id:r.id,kind:r.kind,label:r.label})),
      explored:[...state.explored].sort((a,b)=>a-b),
      doors:[...state.doors.entries()].map(([id,ds])=>({id,discovered:!!ds.discovered,status:ds.status})),
      pois:[...state.pois.values()].map(p=>Object.assign({},p))
    };
  };
  engine.importState=function(snap){
    const result={ok:false,restored:{regions:0,explored:0,doors:0,pois:0},warnings:[]};
    if(!snap||typeof snap!=='object'){result.reason='missing-state';return result;}
    if(snap.schema!==SAVE_SCHEMA){result.reason='unsupported-map-schema';return result;}
    if(snap.floorId!==(cfg.floorId||'B2')||snap.width!==W||snap.height!==H){result.reason='floor-mismatch';return result;}
    // Clear current knowledge, then apply the snapshot. The player cell is
    // refreshed by engine.reveal() below so it can never be missing.
    for(const r of state.regions)r.revealed=false;
    state.explored.clear();
    for(const ds of state.doors.values()){ds.discovered=false;ds.status='unknown';}
    state.pois.clear();state.pulses=[];state.moveDir=null;state.lastPlayerPos=null;
    // Rooms: only room regions can be revealed. Unknown or mismatched entries are skipped.
    if(Array.isArray(snap.regions))for(const rr of snap.regions){
      if(!rr||!Number.isInteger(rr.index))continue;
      const r=state.regions[rr.index];
      if(!r||r.kind!=='room'||r.id!==rr.id||r.kind!==rr.kind){result.warnings.push('skip-region');continue;}
      r.revealed=true;result.restored.regions++;
    }
    // Explored cells: valid keys of non-room regions only (rooms use region reveal).
    if(Array.isArray(snap.explored))for(const k of snap.explored){
      if(!Number.isInteger(k)||k<0||k>=W*H)continue;
      const x=k%W,z=(k-x)/W,id=zoneAt(x,z);
      if(!id||!inBounds(x,z))continue;
      if(cfg.zoneKind(id)==='room')continue;
      state.explored.add(k);
    }
    result.restored.explored=state.explored.size;
    rebuildExploredPaths();
    // Known doors: discovered flag and learned status only.
    if(Array.isArray(snap.doors))for(const sd of snap.doors){
      if(!sd||typeof sd.id!=='string'||!sd.discovered)continue;
      const ds=state.doors.get(sd.id);if(!ds)continue;
      ds.discovered=true;
      ds.status=(sd.status==='unlocked'||sd.status==='locked')?sd.status:'unknown';
      result.restored.doors++;
    }
    // POIs: copy plain data only, with finite coordinates.
    if(Array.isArray(snap.pois))for(const p of snap.pois){
      if(!p||typeof p.id!=='string'||!Number.isFinite(p.x)||!Number.isFinite(p.z))continue;
      state.pois.set(p.id,Object.assign({},p));result.restored.pois++;
    }
    state.lastRoomZone=null;state.location='';
    state.version++;
    // Refresh the player cell, location and corridor cross-section from the
    // current player position. This also rebuilds the drawn paths safely.
    engine.reveal();
    state.pulses=[];
    result.ok=true;return result;
  };
  return engine;
}
FM.createEngine=function(cfg){return extend(origCreate(cfg),cfg);};
FM.saveExtension=1;
FM.SAVE_SCHEMA=SAVE_SCHEMA;
})();
