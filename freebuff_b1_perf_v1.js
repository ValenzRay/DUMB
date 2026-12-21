/* FB-013 B1 performance adapter v1.
 * Loaded into the B1 gameplay window after freebuff_perf_core_v1.js.
 * Reports genuine engine counters for the approved B1 raycaster scene.
 * No B1 rendering optimization is applied in FB-013: profiling showed the
 * B1 raycast/render path is fixed per-pixel work with no safe, reversible,
 * visual-preserving culling lever available from outside the approved scene.
 */
(function () {
  'use strict';
  var win = window;
  if (win.FreebuffPerfB1 && win.FreebuffPerfB1.version >= 1) return;
  var perf = win.FreebuffPerf;
  if (!perf) { win.FreebuffPerfB1 = { version: 1, ready: false, error: 'freebuff_perf_core_v1.js is not loaded' }; return; }
  var hasScene = false;
  try { hasScene = (typeof player !== 'undefined') && (typeof renderWorld === 'function') && (typeof doors !== 'undefined'); } catch (e) { hasScene = false; }
  if (!hasScene) { win.FreebuffPerfB1 = { version: 1, ready: false, error: 'B1 scene globals not found' }; return; }

  function zone() {
    try {
      if (typeof b1Rooms !== 'undefined' && typeof currentLevel !== 'undefined') {
        var r = b1Rooms.find(function (q) { return player.x >= q[2] && player.x < q[4] + 1 && player.y >= q[3] && player.y < q[5] + 1; });
        if (r) return r[0] + ' ' + r[1];
      }
    } catch (e) {}
    return null;
  }
  function entities() {
    var dCount = 0, dMoving = 0;
    try {
      dCount = doors.length;
      for (var i = 0; i < dCount; i++) { var d = doors[i]; if (typeof d.amount === 'number' && typeof d.target === 'number' && d.amount !== d.target) dMoving++; }
    } catch (e) {}
    var furn = 0; try { furn = furniture.length; } catch (e) {}
    var picks = 0; try { picks = pickups.size; } catch (e) {}
    var cuesReg = 0, cuesVis = 0;
    try {
      if (typeof b1Cue !== 'undefined' && b1Cue && b1Cue.objects) {
        cuesReg = Math.max(0, b1Cue.objects.length - 1);
        var seen = b1Cue.seen;
        if (seen) for (var j = 1; j < seen.length; j++) if (seen[j]) cuesVis++;
      }
    } catch (e) {}
    var patient = null, difficulty = null, lvl = null;
    try { patient = (typeof PatientEncounter !== 'undefined' && PatientEncounter) ? (PatientEncounter.done ? 'resolved' : 'active') : null; } catch (e) {}
    try { difficulty = (typeof releaseDifficulty !== 'undefined') ? releaseDifficulty : null; } catch (e) {}
    try { lvl = (typeof currentLevel !== 'undefined') ? currentLevel : null; } catch (e) {}
    return { doors: dCount, doorsMoving: dMoving, furniture: furn, pickups: picks, cuesRegistered: cuesReg, cuesVisible: cuesVis, patient: patient, difficulty: difficulty, sublevel: lvl };
  }
  function work() {
    try { return { facesTotal: null, facesSubmitted: null, cullPercent: null, note: 'B1 uses per-pixel raycasting; no chunk face submission to count.', furnitureBoxes: furniture.length }; } catch (e) { return null; }
  }
  function canvasInfo() { return { bufferNote: 'Scene canvas is a fixed 320x200 raycast buffer scaled by CSS.' }; }
  function hudCanvasInfo() { return null; }

  perf.attach({ zone: zone, work: work, entities: entities, optimizations: function () { return {}; }, canvasInfo: canvasInfo, hudCanvasInfo: hudCanvasInfo });

  win.FreebuffPerfB1 = { version: 1, ready: true, entities: entities, zone: zone, work: work, optimizations: function () { return { b1Optimizations: 'none' }; } };
})();
