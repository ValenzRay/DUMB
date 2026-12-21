/* FB-013 benchmark scenarios v1 (developer-only; idle until invoked).
 * Loaded into a B1 or B2 gameplay window after the performance adapter.
 * Scenarios use the existing approved game: no gameplay, assets or AI are
 * changed. Some scenarios stage the player/camera position to reach the
 * scenario start (documented in FB-013_MOBILE_PERFORMANCE.md).
 * Scenario G is an explicitly synthetic software-raster workload and is not
 * a prediction of final B2 or V5 performance.
 * API: FreebuffPerfBench.run(id) / runAll() / results
 */
(function () {
  'use strict';
  var win = window;
  if (win.FreebuffPerfBench && win.FreebuffPerfBench.version >= 1) return;
  var perf = win.FreebuffPerf;
  if (!perf) { win.FreebuffPerfBench = { version: 1, ready: false, error: 'freebuff_perf_core_v1.js is not loaded' }; return; }
  var isB2 = false;
  try { isB2 = !!(win.FreebuffPerfB2 && win.FreebuffPerfB2.ready); } catch (e) {}
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  function conditions() {
    var s = perf.snapshot();
    return {
      level: perf.config.level, mode: perf.config.mode,
      userAgent: navigator.userAgent, viewport: s.viewport.innerWidth + 'x' + s.viewport.innerHeight,
      visualViewport: s.viewport.visualWidth + 'x' + s.viewport.visualHeight,
      dpr: s.viewport && win.devicePixelRatio, displayMode: s.displayMode,
      canvas: s.canvas ? s.canvas.bufferWidth + 'x' + s.canvas.bufferHeight : null,
      optimizations: s.optimizations, timestamp: new Date().toISOString()
    };
  }

  // ---- shared result wrapper ------------------------------------------------
  function record(id, label, snap, extra) {
    var out = { id: id, label: label, synthetic: false, at: Date.now(), conditions: conditions(), frames: snap.frames, render: snap.render, entities: snap.entities, extra: extra || {} };
    perf.addBenchmark(out);
    return out;
  }

  // ---- B2 scenarios ---------------------------------------------------------
  function placeB2(x, z, a, p) { px = x; pz = z; ang = a; pitch = p || 0; }

  function scenarioA() {
    // Stationary observation: arrival approach facing the security checkpoint.
    placeB2(9.0, 57.0, -Math.PI / 2, 0);
    return perf.measure(6000).then(function (snap) { return record('A', 'Stationary observation (B2 arrival approach)', snap, { durationMs: 6000 }); });
  }
  function scenarioB() {
    // Corridor traversal with movement and turning (main B2 corridor, north end).
    placeB2(1.6, 8.0, Math.PI / 2, 0);
    var p = perf.measure(8000);
    keys.add('w');
    return sleep(3600).then(function () { keys.add('e'); return sleep(800); })
      .then(function () { keys.delete('e'); keys.add('q'); return sleep(800); })
      .then(function () { keys.delete('q'); return sleep(2800); })
      .then(function () { keys.delete('w'); return p; })
      .then(function (snap) { return record('B', 'Corridor traversal (B2 main corridor, walk + turns)', snap, { durationMs: 8000, endPosition: [Math.round(px * 100) / 100, Math.round(pz * 100) / 100] }); });
  }
  function scenarioC() {
    // Complex environment: security checkpoint room with props, lighting and checkpoint actors.
    placeB2(9.0, 46.5, 0, 0);
    var p = perf.measure(6000);
    keys.add('e');
    return sleep(6000).then(function () { keys.delete('e'); return p; })
      .then(function (snap) { return record('C', 'Complex environment (B2 security checkpoint, slow turn)', snap, { durationMs: 6000 }); });
  }
  function scenarioD() {
    // Existing B2 security checkpoint encounter: pickup, pistol firing at the patient, brief movement.
    var extra = { shots: 0, pickupMs: null, patientBefore: null, patientAfter: null, ok: false };
    var t0 = performance.now();
    return new Promise(function (resolve) {
      var stage = 0, waited = 0;
      function pollPickup() {
        var st = null; try { st = win.checkpointStatus(); } catch (e) {}
        if (st && st.picked && !st.cinematic) { extra.pickupMs = Math.round(performance.now() - t0); extra.ok = true; stage = 1; resolve(); return; }
        waited += 150;
        if (waited > 30000) { extra.pickupError = 'pickup cinematic did not complete in 30 s'; resolve(); return; }
        setTimeout(pollPickup, 150);
      }
      try {
        placeB2(11.40 / 1.4, 66.05 / 1.4, -Math.PI / 2, 0);
        try { var c0 = win.FrankHUDB2State.capture().patient; extra.patientBefore = { hp: c0.hp, state: c0.state }; } catch (e) {}
        pollPickup();
      } catch (e) { extra.pickupError = String(e && e.message || e); resolve(); }
    }).then(function () {
      var p = perf.measure(3000);
      var chain = Promise.resolve();
      for (var i = 0; i < 4; i++) {
        chain = chain.then(function () {
          try {
            var c = win.FrankHUDB2State.capture();
            var pat = c.patient, dx = pat.x - px * CELL, dz = pat.z - pz * CELL, dist = Math.hypot(dx, dz);
            if (pat.hp > 0) { ang = Math.atan2(dz, dx); pitch = Math.atan2(1.05 - 1.68, Math.max(0.2, dist)); }
            if (win.requestAction(performance.now(), VW / 2, VH / 2)) extra.shots++;
          } catch (e) { extra.combatError = String(e && e.message || e); }
          return sleep(480);
        });
      }
      return chain.then(function () { keys.add('w'); return sleep(650); }).then(function () { keys.delete('w'); return p; });
    }).then(function (snap) {
      try { var c1 = win.FrankHUDB2State.capture().patient; extra.patientAfter = { hp: c1.hp, state: c1.state }; } catch (e) {}
      try { var cs = win.checkpointStatus(); extra.ammo = [cs.rounds, cs.reserve]; extra.armed = cs.armed; } catch (e) {}
      return record('D', 'Combat (B2 security checkpoint, pistol firing at patient)', snap, extra);
    });
  }

  // ---- B1 scenarios ---------------------------------------------------------
  function scenarioA1() {
    return perf.measure(6000).then(function (snap) { return record('A1', 'Stationary observation (B1 arrival)', snap, { durationMs: 6000 }); });
  }
  function scenarioB1() {
    var p = perf.measure(8000);
    keys.KeyW = true;
    return sleep(3800).then(function () { keys.ArrowRight = true; return sleep(700); })
      .then(function () { keys.ArrowRight = false; return sleep(3500); })
      .then(function () { keys.KeyW = false; return p; })
      .then(function (snap) { return record('B1', 'Corridor traversal (B1 walk + turn)', snap, { durationMs: 8000, endPosition: [Math.round(player.x * 100) / 100, Math.round(player.y * 100) / 100] }); });
  }

  // ---- Scenario G: synthetic future workload (not game rendering) -----------
  function syntheticG(chars, frames) {
    var W = 320, H = 200, buf = new Uint8ClampedArray(W * H * 4), depth = new Float32Array(W * H);
    var SEG = 24, RINGS = 10, tris = [];
    for (var r = 0; r < RINGS; r++) {
      for (var s = 0; s < SEG; s++) {
        var a0 = s / SEG * Math.PI * 2, a1 = (s + 1) / SEG * Math.PI * 2;
        var y0 = (r / RINGS - 0.5) * 1.8, y1 = ((r + 1) / RINGS - 0.5) * 1.8;
        var r0 = 0.26 * Math.sin(Math.PI * (r + 0.5) / RINGS) + 0.05, r1 = 0.26 * Math.sin(Math.PI * (r + 1.5) / RINGS) + 0.05;
        tris.push([a0, y0, r0, a1, y0, r0, a1, y1, r1, 0], [a0, y0, r0, a1, y1, r1, a0, y1, r1, 1]);
      }
    }
    var trisN = tris.length, fz = 1.6 / 0.83, proj = W / (2 * 0.66);
    var t0 = performance.now();
    for (var f = 0; f < frames; f++) {
      for (var i = 0, p = 0; i < W * H; i++, p += 4) { buf[p] = 17; buf[p + 1] = 24; buf[p + 2] = 19; buf[p + 3] = 255; }
      depth.fill(Infinity);
      for (var c = 0; c < chars; c++) {
        var cx = (c - (chars - 1) / 2) * 0.95, cz = 3.2 + (c % 3) * 1.1, phase = f * 0.13 + c, yaw = f * 0.05 + c * 0.7;
        var cy = Math.cos(yaw), sy = Math.sin(yaw), colR = 120 + (c * 17) % 80, colG = 140 + (c * 11) % 60, colB = 150;
        for (var ti = 0; ti < trisN; ti++) {
          var t = tris[ti], pts = [], ok = true;
          for (var v = 0; v < 3; v++) {
            var a = t[v * 3] + phase * 0.15, y = t[v * 3 + 1], rad = t[v * 3 + 2] * (1 + 0.08 * Math.sin(phase + y * 3));
            var lx = Math.cos(a) * rad + 0.35 * Math.sin(phase + y * 1.5), lz = Math.sin(a) * rad;
            // Camera convention matches the game: origin at the player eye (1.68 m), facing +z.
            var wx = cx + lx * cy + lz * sy, wz = cz - lx * sy + lz * cy, wy = y + 0.95 - 1.68;
            var dx = wx, dy = wy, depthZ = wz;
            if (depthZ < 0.06) { ok = false; break; }
            pts.push([W / 2 + dx * proj / depthZ, H / 2 - dy * H / depthZ, 1 / depthZ]);
          }
          if (!ok) continue;
          var A = pts[0], B = pts[1], C = pts[2];
          var det = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
          if (det > -0.0001 && det < 0.0001) continue;
          var x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
          var yy0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), yy1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
          var shade = t[9] ? 0.82 : 1.0, cr = colR * shade, cg = colG * shade, cb = colB * shade;
          for (var py = yy0; py <= yy1; py++) {
            for (var px = x0; px <= x1; px++) {
              var u = ((px + 0.5 - A[0]) * (C[1] - A[1]) - (py + 0.5 - A[1]) * (C[0] - A[0])) / det;
              var w = ((B[0] - A[0]) * (py + 0.5 - A[1]) - (B[1] - A[1]) * (px + 0.5 - A[0])) / det;
              var q = 1 - u - w;
              if (q < 0 || u < 0 || w < 0) continue;
              var d = 1 / (q * A[2] + u * B[2] + w * C[2]);
              var idx = py * W + px;
              if (d >= depth[idx]) continue;
              depth[idx] = d;
              var j = idx * 4; buf[j] = cr; buf[j + 1] = cg; buf[j + 2] = cb;
            }
          }
        }
      }
    }
    return (performance.now() - t0) / frames;
  }
  function scenarioG() {
    // Developer-only synthetic scaling test: 1, 2, 4 and 8 animated software characters.
    var frames = 24, out = {};
    syntheticG(1, 4); // warm-up
    var ns = [1, 2, 4, 8];
    for (var i = 0; i < ns.length; i++) out['chars' + ns[i]] = Math.round(syntheticG(ns[i], frames) * 100) / 100;
    var res = {
      id: 'G', label: 'Synthetic future workload (software raster characters, not game rendering)', synthetic: true, at: Date.now(),
      conditions: conditions(), msPerFrameByCharacterCount: out,
      note: 'Isolated synthetic CPU software-raster test with the same 320x200 buffer size. Not a prediction of V5 or final B2 performance; it only measures available CPU headroom for extra animated characters.',
      trianglesPerCharacter: 480
    };
    perf.addBenchmark(res);
    return Promise.resolve(res);
  }

  // ---- runner ---------------------------------------------------------------
  var runners = isB2 ? { A: scenarioA, B: scenarioB, C: scenarioC, D: scenarioD, G: scenarioG } : { A1: scenarioA1, B1: scenarioB1, G: scenarioG };
  var order = isB2 ? ['A', 'B', 'C', 'G', 'D'] : ['A1', 'B1', 'G'];
  var results = [];
  function run(id) {
    var fn = runners[id];
    if (!fn) return Promise.resolve({ id: id, error: 'unknown scenario for this window' });
    return Promise.resolve().then(fn).then(function (r) { if (r && r.id && !r.error) results.push(r); return r; }, function (e) { return { id: id, error: String(e && e.message || e) }; });
  }
  function runAll() {
    var out = [], chain = Promise.resolve();
    order.forEach(function (id) { chain = chain.then(function () { return run(id).then(function (r) { out.push(r); }); }); });
    return chain.then(function () { return out; });
  }
  win.FreebuffPerfBench = {
    version: 1, ready: true, level: isB2 ? 'B2' : 'B1',
    scenarios: order, run: run, runAll: runAll, results: results
  };
})();
