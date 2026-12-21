/* FB-013 B2 performance adapter and optimizations v1.
 * Loaded into the B2 scene window after freebuff_perf_core_v1.js.
 * Reversible, data-level optimizations for the approved software renderer:
 *   1. frustumCull — the scene renderer asks its chunk map for faces in a
 *      13x13 chunk square around the player. This wrapper returns only the
 *      faces whose world-space bounds can intersect the camera frustum,
 *      using the exact approved projection constants (validated at attach).
 *      The renderer still clips, projects and rasterizes every returned face
 *      with the approved code, so the rendered pixels are unchanged.
 *   2. doorFaceCache — approved doorFaces() rebuilds and re-lights face
 *      objects every render. Repeated calls with unchanged door positions
 *      and unchanged dynamic light loss reuse the same baked faces.
 * Both can be switched off at any time with FreebuffPerfB2.setOptimization().
 * No gameplay values, inputs, AI, audio or approved assets are changed.
 */
(function () {
  'use strict';
  var win = window;
  if (win.FreebuffPerfB2 && win.FreebuffPerfB2.version >= 1) return;
  var perf = win.FreebuffPerf;
  if (!perf) { win.FreebuffPerfB2 = { version: 1, ready: false, error: 'freebuff_perf_core_v1.js is not loaded' }; return; }
  var cfg = perf.config || {};
  var hasScene = false, why = '';
  try {
    hasScene = (typeof chunks !== 'undefined') && (typeof faces !== 'undefined') && (typeof px !== 'undefined') &&
      (typeof pz !== 'undefined') && (typeof ang !== 'undefined') && (typeof pitch !== 'undefined') &&
      (typeof CELL !== 'undefined') && (typeof VW !== 'undefined') && (typeof VH !== 'undefined') &&
      chunks && typeof chunks.get === 'function' && typeof chunks.size === 'number';
  } catch (e) { hasScene = false; why = String(e && e.message || e); }
  if (!hasScene) { win.FreebuffPerfB2 = { version: 1, ready: false, error: 'B2 scene renderer globals not found' + (why ? ': ' + why : '') }; return; }

  // Approved renderer projection constants (playtest_b2_scientist_v81_scene.html):
  //   camera(): forward = x*ca + z*sa; right = -x*sa + z*ca; eye height 1.68
  //   screen(): x = VW/2 + cx*proj*iz, y = VH/2 - cy*VH*iz, proj = VW/(2*0.66)
  //   clip near plane z >= 0.055
  // Screen half-tangents: TX = 0.66 (horizontal), TY = 0.5 (vertical).
  var EYE = 1.68, NEAR = 0.055, FOV_TX = 0.66, FOV_TY = 0.5;
  var projOk = false;
  try { projOk = (typeof proj !== 'undefined') && Math.abs(proj - VW / (2 * FOV_TX)) < 1e-6 && VW === 320 && VH === 200; } catch (e) { projOk = false; }

  var cull = {
    mode: 'off', origGet: chunks.get, out: [], entries: new Map(),
    on: false, guardOk: false,
    lastPx: NaN, lastPz: NaN, lastAng: NaN, lastPitch: NaN,
    ca: 1, sa: 0, cp: 1, sp: 0, camX: 0, camZ: 0,
    curTotal: 0, curKept: 0, curCalls: 0, curChunks: 0,
    frameTotal: 0, frameKept: 0, frameCalls: 0, frameChunks: 0,
    totalExamined: 0, totalSubmitted: 0, totalCalls: 0
  };
  function makeItem(f) {
    var vs = f.verts, a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, g = -Infinity;
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i];
      if (v.x < a) a = v.x; if (v.y < b) b = v.y; if (v.z < c) c = v.z;
      if (v.x > d) d = v.x; if (v.y > e) e = v.y; if (v.z > g) g = v.z;
    }
    return { f: f, a: a, b: b, c: c, d: d, e: e, g: g };
  }
  function getEntry(key) {
    var e = cull.entries.get(key);
    if (e !== undefined) return e;
    var list = cull.origGet.call(chunks, key);
    if (!list || !list.length) { cull.entries.set(key, null); return null; }
    var items = [];
    for (var i = 0; i < list.length; i++) items.push(makeItem(list[i]));
    e = { items: items };
    cull.entries.set(key, e);
    return e;
  }
  function updateBasis() {
    var x = px, z = pz, a = ang, p = pitch;
    if (x === cull.lastPx && z === cull.lastPz && a === cull.lastAng && p === cull.lastPitch) return cull.guardOk;
    cull.lastPx = x; cull.lastPz = z; cull.lastAng = a; cull.lastPitch = p;
    if (!isFinite(x) || !isFinite(z) || !isFinite(a) || !isFinite(p)) { cull.guardOk = false; return false; }
    cull.ca = Math.cos(a); cull.sa = Math.sin(a); cull.cp = Math.cos(p); cull.sp = Math.sin(p);
    cull.camX = x * CELL; cull.camZ = z * CELL; cull.guardOk = true;
    return true;
  }
  function intersects(it) {
    // World-space AABB relative to the camera position, eye height 1.68.
    var x0 = it.a - cull.camX, x1 = it.d - cull.camX;
    var y0 = it.b - EYE, y1 = it.e - EYE;
    var z0 = it.c - cull.camZ, z1 = it.g - cull.camZ;
    var ca = cull.ca, sa = cull.sa, cp = cull.cp, sp = cull.sp;
    // forward = x*ca + z*sa
    var fx0 = ca >= 0 ? x0 * ca : x1 * ca, fx1 = ca >= 0 ? x1 * ca : x0 * ca;
    var fz0 = sa >= 0 ? z0 * sa : z1 * sa, fz1 = sa >= 0 ? z1 * sa : z0 * sa;
    var fMin = fx0 + fz0, fMax = fx1 + fz1;
    // right = -x*sa + z*ca
    var rx0 = sa >= 0 ? -x1 * sa : -x0 * sa, rx1 = sa >= 0 ? -x0 * sa : -x1 * sa;
    var zc0 = ca >= 0 ? z0 * ca : z1 * ca, zc1 = ca >= 0 ? z1 * ca : z0 * ca;
    var rMin = rx0 + zc0, rMax = rx1 + zc1;
    // camera y/z: cy = y*cp - f*sp, cz = f*cp + y*sp
    var ycp0 = cp >= 0 ? y0 * cp : y1 * cp, ycp1 = cp >= 0 ? y1 * cp : y0 * cp;
    var fsp0 = sp >= 0 ? fMin * sp : fMax * sp, fsp1 = sp >= 0 ? fMax * sp : fMin * sp;
    var fcp0 = cp >= 0 ? fMin * cp : fMax * cp, fcp1 = cp >= 0 ? fMax * cp : fMin * cp;
    var ysp0 = sp >= 0 ? y0 * sp : y1 * sp, ysp1 = sp >= 0 ? y1 * sp : y0 * sp;
    var cyMin = ycp0 - fsp1, cyMax = ycp1 - fsp0;
    var czMin = fcp0 + ysp0, czMax = fcp1 + ysp1;
    if (czMax < NEAR) return false;
    if (rMax + FOV_TX * czMax < 0) return false;
    if (-rMin + FOV_TX * czMax < 0) return false;
    if (-cyMin + FOV_TY * czMax < 0) return false;
    if (cyMax + FOV_TY * czMax < 0) return false;
    return true;
  }
  var cullGet = function (key) {
    var e = getEntry(key);
    if (!e) return undefined;
    cull.curCalls++; if (cull.curCalls === 1) cull.curChunks = 0;
    var items = e.items, n = items.length, out = cull.out;
    out.length = 0;
    cull.curTotal += n;
    if (n) cull.curChunks++;
    cull.totalCalls++; cull.totalExamined += n;
    if (!updateBasis()) { for (var j = 0; j < n; j++) out.push(items[j].f); cull.curKept += n; cull.totalSubmitted += n; return out; }
    for (var i = 0; i < n; i++) { if (intersects(items[i])) out.push(items[i].f); }
    cull.curKept += out.length; cull.totalSubmitted += out.length;
    return out;
  };
  var countGet = function (key) {
    var list = cull.origGet.call(chunks, key);
    if (!list) return list;
    cull.curCalls++; if (cull.curCalls === 1) cull.curChunks = 0;
    cull.curTotal += list.length; if (list.length) cull.curChunks++;
    cull.curKept += list.length;
    cull.totalCalls++; cull.totalExamined += list.length; cull.totalSubmitted += list.length;
    return list;
  };

  // ---- door face cache ------------------------------------------------------
  var doorCache = { on: false, sig: '', faces: null, origDoorFaces: null, origBake: null, bakeMap: null, hits: 0, misses: 0, bakeHits: 0 };
  function doorSignature() {
    try {
      if (typeof levelDoors === 'undefined' || !levelDoors) return null;
      var s = '';
      for (var i = 0; i < levelDoors.length; i++) s += (levelDoors[i].amount || 0).toFixed(4) + ',';
      return s;
    } catch (e) { return null; }
  }
  function lightSignature() {
    try {
      var s = (typeof breachFlickerState !== 'undefined' && breachFlickerState) ? '1' : '0';
      if (typeof unstableFixtures !== 'undefined' && unstableFixtures) {
        for (var i = 0; i < unstableFixtures.length; i++) s += ',' + Math.round((unstableFixtures[i].loss || 0) * 100);
      }
      return s;
    } catch (e) { return null; }
  }
  function installDoorCache() {
    if (doorCache.on) return true;
    try {
      if (typeof win.doorFaces !== 'function' || typeof win.bakeFaceLight !== 'function') return false;
      doorCache.origDoorFaces = win.doorFaces; doorCache.origBake = win.bakeFaceLight;
      doorCache.bakeMap = new WeakMap(); doorCache.sig = ''; doorCache.faces = null;
      win.doorFaces = function () {
        var sig = doorSignature();
        if (sig !== null && doorCache.faces && sig === doorCache.sig) { doorCache.hits++; return doorCache.faces; }
        var arr = doorCache.origDoorFaces.apply(this, arguments);
        if (sig !== null) { doorCache.sig = sig; doorCache.faces = arr; } else { doorCache.faces = null; }
        doorCache.misses++;
        return arr;
      };
      win.bakeFaceLight = function (f) {
        var ls = lightSignature();
        if (ls === null || !f || typeof f !== 'object') return doorCache.origBake.apply(this, arguments);
        var c = doorCache.bakeMap.get(f);
        if (c && c.ls === ls) { doorCache.bakeHits++; return c.out; }
        var out = doorCache.origBake.apply(this, arguments);
        doorCache.bakeMap.set(f, { ls: ls, out: out });
        return out;
      };
      doorCache.on = true;
      return true;
    } catch (e) { return false; }
  }
  function removeDoorCache() {
    if (!doorCache.on) return;
    try { win.doorFaces = doorCache.origDoorFaces; win.bakeFaceLight = doorCache.origBake; } catch (e) {}
    doorCache.on = false; doorCache.faces = null; doorCache.bakeMap = null;
  }

  // ---- optimization control -------------------------------------------------
  function setOptimization(name, on) {
    on = !!on;
    if (name === 'frustumCull') {
      if (on && !projOk) return false;
      cull.on = on;
      try { chunks.get = on ? cullGet : (cfg.mode === 'baseline' ? cull.origGet : countGet); } catch (e) { return false; }
      if (!on) { cull.out.length = 0; cull.lastPx = NaN; }
      return cull.on === on;
    }
    if (name === 'doorFaceCache') { if (on) return installDoorCache(); removeDoorCache(); return !doorCache.on; }
    return false;
  }
  function optimizations() { return { frustumCull: cull.on, doorFaceCache: doorCache.on, projectionValidated: projOk }; }

  // ---- metrics --------------------------------------------------------------
  perf.beforeRender[perf.beforeRender.length] = function () { cull.curTotal = 0; cull.curKept = 0; cull.curCalls = 0; cull.curChunks = 0; };
  perf.afterRender[perf.afterRender.length] = function () {
    cull.frameTotal = cull.curTotal; cull.frameKept = cull.curKept; cull.frameCalls = cull.curCalls; cull.frameChunks = cull.curChunks;
  };
  function work() {
    var total = cull.frameTotal, kept = cull.frameKept;
    return {
      facesTotal: total, facesSubmitted: kept,
      cullPercent: total > 0 ? Math.round(1000 * (1 - kept / total)) / 10 : 0,
      chunksVisited: cull.frameChunks, chunkRequests: cull.frameCalls,
      lastCandidateCount: (typeof lastCount !== 'undefined' ? lastCount : null),
      chunkFaceLists: cull.entries.size
    };
  }
  function entities() {
    var doors = 0, moving = 0;
    try { doors = levelDoors.length; for (var i = 0; i < doors; i++) { var D = levelDoors[i]; if (D.amount !== D.target) moving++; } } catch (e) {}
    var cuesReg = 0, cuesVis = 0;
    try {
      if (typeof rookieCue !== 'undefined' && rookieCue && rookieCue.objects) {
        cuesReg = Math.max(0, rookieCue.objects.length - 1);
        var seen = rookieCue.seen;
        if (seen) for (var j = 1; j < seen.length; j++) if (seen[j]) cuesVis++;
      }
    } catch (e) {}
    var narrative = 0; try { narrative = narrativeTargets.length; } catch (e) {}
    var ck = null;
    try {
      if (typeof win.checkpointStatus === 'function') {
        var st = win.checkpointStatus();
        ck = { patient: st.patient, patientHP: st.patientHP, picked: !!st.picked, armed: !!st.armed, cinematic: !!st.cinematic };
      }
    } catch (e) {}
    return { doors: doors, doorsMoving: moving, narrativeTargets: narrative, cuesRegistered: cuesReg, cuesVisible: cuesVis, checkpoint: ck };
  }
  function zone() {
    try { if (typeof get === 'function' && typeof zones !== 'undefined') { var z = zones[get(px, pz)]; return z ? z.name : null; } } catch (e) {}
    return null;
  }
  function canvasInfo() { return { bufferNote: 'Scene canvas is a fixed 320x200 Classic 64 buffer scaled by CSS.' }; }
  function hudCanvasInfo() {
    try {
      var c = win.document.querySelector('canvas[data-frank-hud-v8]');
      if (!c) return null;
      var r = c.getBoundingClientRect();
      return { id: 'frank-hud-v8', bufferWidth: c.width, bufferHeight: c.height, cssWidth: Math.round(r.width), cssHeight: Math.round(r.height) };
    } catch (e) { return null; }
  }

  var adapter = { zone: zone, work: work, entities: entities, optimizations: optimizations, canvasInfo: canvasInfo, hudCanvasInfo: hudCanvasInfo };
  perf.attach(adapter);

  // Baseline counting pass keeps candidate counts comparable in every mode.
  try {
    if (!projOk) perf.addNote('B2 frustum culling not installed: projection constants did not match the approved scene.');
    chunks.get = cfg.optimize ? cullGet : countGet;
    cull.mode = cfg.optimize ? 'cull' : 'count';
    if (cfg.optimize && projOk) cull.on = true;
  } catch (e) { perf.addNote('B2 culling install error: ' + String(e && e.message || e)); }
  if (cfg.optimize) { if (!installDoorCache()) perf.addNote('B2 door face cache not installed: helper functions not found.'); }

  win.FreebuffPerfB2 = {
    version: 1, ready: true,
    optimizerActive: cull.on || doorCache.on,
    setOptimization: setOptimization,
    optimizations: optimizations,
    cullStats: function () {
      return {
        enabled: cull.on, mode: cull.mode, projectionValidated: projOk,
        frame: { examined: cull.frameTotal, submitted: cull.frameKept, chunkRequests: cull.frameCalls, chunksWithFaces: cull.frameChunks },
        total: { examined: cull.totalExamined, submitted: cull.totalSubmitted, chunkRequests: cull.totalCalls },
        doorCache: { enabled: doorCache.on, hits: doorCache.hits, misses: doorCache.misses, bakeHits: doorCache.bakeHits }
      };
    },
    restore: function () {
      try { chunks.get = cull.origGet; } catch (e) {}
      cull.on = false; cull.out.length = 0;
      removeDoorCache();
      return true;
    },
    work: work, entities: entities
  };
})();
