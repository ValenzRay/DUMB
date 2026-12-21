/* Bean Boy Studios — Dialogue Recording Studio
 * app.js: shared state, utilities, messages/status, navigation and package
 * activation. Rendering, import/export, recording and startup are in
 * app-render.js, app-import.js, app-record.js and app-init.js.
 */
(function (H) {
  'use strict';


  var $ = function (id) { return document.getElementById(id); };
  var takeUid = 0;
  var state = {
    packages: [],
    pkg: null,
    cueAudioMap: new Map(),
    accepted: new Map(),
    incompatible: [],
    pendingTakes: new Map(),
    sceneId: null,
    assignmentId: null,
    phase: 'idle', // idle | preparing | playing | recording | review | error
    busy: false,
    busyLabel: '',
    cueOnly: false,
    cueStatusText: '',
    testing: false,
    storagePersistent: true,
    message: null,
    currentCapture: null,
    responseTimer: null,
    tickHandle: null,
    responseStartedAt: 0,
    flowId: 0,
    playerKey: null,
    playerUrl: null,
    missingCueAudio: [],
    micTestState: null,
    lastRenderedAssignment: null
  };

  // ---------- Small utilities ----------
  function flattenOf(pkg) {
    var out = [];
    if (!pkg || !pkg.manifest || !Array.isArray(pkg.manifest.scenes)) return out;
    pkg.manifest.scenes.forEach(function (scene, si) {
      (scene.assignments || []).forEach(function (assignment, ai) {
        out.push({ scene: scene, sceneIndex: si, assignment: assignment, index: ai, globalIndex: out.length });
      });
    });
    return out;
  }
  function flatten() { return flattenOf(state.pkg); }
  function findRef(id) { return flatten().find(function (x) { return x.assignment.id === id; }) || null; }
  function sceneById(id) { return state.pkg && state.pkg.manifest.scenes.find(function (s) { return s.id === id; }) || null; }
  function pendingKey(id) { return (state.pkg ? state.pkg.packageId : '') + '::' + id; }
  function getPending(id) { return state.pendingTakes.get(pendingKey(id)) || null; }
  function clearPending(id) { state.pendingTakes.delete(pendingKey(id)); }
  function clearPendingForPackage(packageId) {
    Array.from(state.pendingTakes.keys()).forEach(function (k) { if (k.indexOf(packageId + '::') === 0) state.pendingTakes.delete(k); });
  }
  function formatDuration(sec) { return (Number(sec) || 0).toFixed(2) + ' s'; }
  function formatElapsed(sec) {
    var s = Math.max(0, Number(sec) || 0);
    var m = Math.floor(s / 60);
    var r = s - m * 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r.toFixed(1);
  }
  function formatDate(iso) {
    if (!iso) return 'unknown time';
    try { return new Date(iso).toLocaleString(); } catch (e) { return String(iso); }
  }
  function mimeForExt(ext) {
    var map = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm', flac: 'audio/flac' };
    return map[ext] || 'application/octet-stream';
  }
  function storageErrorText(e) {
    var name = e && e.name || '';
    var msg = String(e && e.message || e || 'unknown error');
    if (name === 'QuotaExceededError' || /quota/i.test(msg)) {
      return 'Browser storage is full. Export accepted recordings or free website storage in Safari, then try again.';
    }
    return 'Browser storage error: ' + msg + '.';
  }
  function updatePackagesCache(pkg) {
    if (!pkg) return;
    var i = state.packages.findIndex(function (p) { return p.packageId === pkg.packageId; });
    if (i >= 0) state.packages[i] = pkg; else state.packages.push(pkg);
  }
  function clonePkgForSave(pkg) {
    return Object.assign({}, pkg, {
      currentSceneId: pkg.currentSceneId,
      currentAssignmentId: pkg.currentAssignmentId
    });
  }
  function revokePlayerUrl() {
    if (state.playerUrl) { try { URL.revokeObjectURL(state.playerUrl); } catch (e) {} state.playerUrl = null; }
  }
  function clearTimers() {
    if (state.responseTimer) { clearTimeout(state.responseTimer); state.responseTimer = null; }
    if (state.tickHandle) { clearInterval(state.tickHandle); state.tickHandle = null; }
  }
  function isOperationLocked() {
    return state.busy || state.testing || state.cueOnly || state.phase === 'preparing' || state.phase === 'playing' || state.phase === 'recording';
  }
  function canNavigate() { return !isOperationLocked(); }
  function canStartTake() {
    return !!findRef(state.assignmentId) && !state.busy && !state.testing && !state.cueOnly &&
      state.phase !== 'preparing' && state.phase !== 'playing' && state.phase !== 'recording';
  }

  // ---------- Messages / status ----------
  function showMessage(text, kind) { state.message = { text: String(text), kind: kind || 'error' }; renderMessage(); }
  function clearMessage() { state.message = null; renderMessage(); }
  function renderMessage() {
    var box = $('messageBox');
    if (!state.message) { box.hidden = true; box.textContent = ''; box.className = 'message-box'; return; }
    box.hidden = false;
    box.className = 'message-box ' + (state.message.kind || 'error');
    box.textContent = state.message.text;
  }
  function setStatusChip(kind, text) {
    $('statusChip').className = 'status-chip status-' + kind;
    $('statusText').textContent = text;
  }
  function renderStatus() {
    var chip = $('statusChip'), st = $('statusText'), tm = $('statusTime');
    var kind = 'idle', text = 'READY';
    if (state.busy) {
      kind = 'busy';
      text = state.busyLabel || 'WORKING…';
    } else if (state.phase === 'preparing') {
      kind = 'preparing'; text = 'PREPARING MICROPHONE…';
    } else if (state.phase === 'playing') {
      kind = 'cue'; text = state.cueStatusText || 'PLAYING CUE…';
    } else if (state.phase === 'recording') {
      kind = 'recording'; text = 'RECORDING';
    } else if (state.cueOnly) {
      kind = 'cue'; text = state.cueStatusText || 'PLAYING CUE…';
    } else if (state.phase === 'review') {
      kind = 'review'; text = 'TAKE READY — REVIEW';
    } else if (state.phase === 'error') {
      kind = 'error'; text = 'ERROR — SEE MESSAGE';
    } else if (state.assignmentId && state.accepted.has(state.assignmentId)) {
      kind = 'accepted'; text = 'ACCEPTED';
    } else {
      kind = 'idle'; text = 'READY';
    }
    chip.className = 'status-chip status-' + kind;
    st.textContent = text;
    if (!state.busy && state.phase === 'recording' && state.responseStartedAt) {
      tm.textContent = ' · ' + formatElapsed((performance.now() - state.responseStartedAt) / 1000);
    } else {
      tm.textContent = '';
    }
  }
  function updateElapsed() {
    if (state.phase === 'recording' && !state.busy && state.responseStartedAt) {
      $('statusTime').textContent = ' · ' + formatElapsed((performance.now() - state.responseStartedAt) / 1000);
    }
  }


  // ---------- Selection / navigation ----------
  function persistSelection() {
    if (!state.pkg) return;
    state.pkg.currentSceneId = state.sceneId;
    state.pkg.currentAssignmentId = state.assignmentId;
    updatePackagesCache(state.pkg);
    BBDB.savePackage(state.pkg).catch(function (e) {
      showMessage('Could not save your place: ' + storageErrorText(e), 'warning');
    });
  }
  function activateSelection(sceneId, assignmentId, opts) {
    opts = opts || {};
    if (!opts.force && !canNavigate()) return;
    var ref = findRef(assignmentId);
    if (!ref) return;
    state.sceneId = sceneId || ref.scene.id;
    state.assignmentId = assignmentId;
    state.phase = getPending(assignmentId) ? 'review' : 'idle';
    if (!opts.keepMessage) state.message = null;
    if (opts.persist !== false) persistSelection();
    H.renderAll();
  }
  function selectScene(sceneId) {
    if (!canNavigate()) return;
    var scene = sceneById(sceneId);
    if (!scene) return;
    var first = scene.assignments.find(function (a) { return !state.accepted.has(a.id); }) || scene.assignments[0];
    activateSelection(scene.id, first.id);
  }
  function selectAssignment(id) {
    if (!canNavigate()) return;
    var ref = findRef(id);
    if (!ref) return;
    activateSelection(ref.scene.id, id);
  }
  function resumeNextUnfinished() {
    if (!canNavigate()) return;
    var next = flatten().find(function (x) { return !state.accepted.has(x.assignment.id); });
    if (!next) { showMessage('All assignments are accepted. You can revisit any assignment or export your accepted recordings.', 'info'); return; }
    activateSelection(next.scene.id, next.assignment.id, { keepMessage: true });
    showMessage('Resumed next unfinished assignment: ' + next.assignment.id + '.', 'info');
  }
  function navigateRelative(delta) {
    if (!canNavigate()) return;
    var flat = flatten();
    var idx = flat.findIndex(function (x) { return x.assignment.id === state.assignmentId; });
    var target = flat[idx + delta];
    if (!target) return;
    activateSelection(target.scene.id, target.assignment.id);
  }

  // ---------- Package activation / loading ----------
  async function activatePackage(packageId, opts) {
    opts = opts || {};
    var pkg = state.packages.find(function (p) { return p.packageId === packageId; }) || await BBDB.getPackage(packageId);
    if (!pkg) return false;
    state.pkg = pkg;
    if (opts.persist !== false) {
      try { await BBDB.setMeta('activePackageId', packageId); } catch (e) {}
    }
    var cueRows = await BBDB.getAllCueAudio(packageId);
    state.cueAudioMap = new Map((cueRows || []).filter(function (r) { return r.packageId === packageId; }).map(function (r) { return [r.path, r]; }));
    var recs = await BBDB.getRecordings(packageId);
    state.accepted = new Map((recs || []).filter(function (r) { return r.packageId === packageId; }).map(function (r) { return [r.assignmentId, r]; }));
    state.incompatible = (await BBDB.getIncompatible(packageId)) || [];
    BBAudio.stopCuePlayback();
    BBAudio.clearDecodedCache();
    state.currentCapture = null;
    state.busy = false; state.busyLabel = '';
    state.cueOnly = false; state.cueStatusText = '';
    state.phase = 'idle'; state.playerKey = null; revokePlayerUrl();
    clearTimers();
    var flat = flatten();
    var chosen = null;
    if (pkg.currentAssignmentId) chosen = flat.find(function (x) { return x.assignment.id === pkg.currentAssignmentId; }) || null;
    if (!chosen) chosen = flat.find(function (x) { return !state.accepted.has(x.assignment.id); }) || flat[0] || null;
    if (chosen) {
      state.sceneId = chosen.scene.id;
      state.assignmentId = chosen.assignment.id;
    } else {
      state.sceneId = null; state.assignmentId = null;
    }
    state.phase = state.assignmentId && getPending(state.assignmentId) ? 'review' : 'idle';
    if (pkg.currentSceneId !== state.sceneId || pkg.currentAssignmentId !== state.assignmentId) {
      pkg.currentSceneId = state.sceneId; pkg.currentAssignmentId = state.assignmentId;
      updatePackagesCache(pkg);
      try { await BBDB.savePackage(pkg); } catch (e) {}
    }
    var missing = {};
    flat.forEach(function (x) { (x.assignment.cues || []).forEach(function (cue) { if (!state.cueAudioMap.has(cue.audio)) missing[cue.audio] = true; }); });
    state.missingCueAudio = Object.keys(missing);
    if (!opts.keepMessage) state.message = null;
    return true;
  }

  async function reloadPackages(preferredId) {
    state.packages = (await BBDB.getAllPackages()) || [];
    state.packages.sort(function (a, b) { return String(a.importedAt || '').localeCompare(String(b.importedAt || '')) || String(a.packageId).localeCompare(String(b.packageId)); });
    var activeId = preferredId || await BBDB.getMeta('activePackageId');
    var target = state.packages.find(function (p) { return p.packageId === activeId; }) || state.packages[0] || null;
    if (target) {
      await activatePackage(target.packageId, { persist: false, keepMessage: true });
    } else {
      state.pkg = null; state.sceneId = null; state.assignmentId = null; state.accepted = new Map(); state.incompatible = []; state.cueAudioMap = new Map();
      state.phase = 'idle'; state.assignmentId = null;
    }
  }

  async function switchPackage(packageId) {
    if (!canNavigate() || !packageId) return;
    state.busy = true; state.busyLabel = 'LOADING PACKAGE…'; renderStatus(); H.syncControlStates();
    try {
      await activatePackage(packageId, { persist: true });
      H.renderAll();
    } catch (e) {
      state.busy = false;
      showMessage('Could not load package: ' + storageErrorText(e), 'error');
      H.renderAll();
    } finally {
      state.busy = false; state.busyLabel = '';
      H.renderHeader(); renderStatus(); H.syncControlStates(); renderMessage();
    }
  }


  H.state = state;
  H.$ = $;
  H.flattenOf = flattenOf;
  H.flatten = flatten;
  H.findRef = findRef;
  H.sceneById = sceneById;
  H.pendingKey = pendingKey;
  H.getPending = getPending;
  H.clearPending = clearPending;
  H.clearPendingForPackage = clearPendingForPackage;
  H.formatDuration = formatDuration;
  H.formatElapsed = formatElapsed;
  H.formatDate = formatDate;
  H.mimeForExt = mimeForExt;
  H.storageErrorText = storageErrorText;
  H.updatePackagesCache = updatePackagesCache;
  H.clonePkgForSave = clonePkgForSave;
  H.revokePlayerUrl = revokePlayerUrl;
  H.clearTimers = clearTimers;
  H.isOperationLocked = isOperationLocked;
  H.canNavigate = canNavigate;
  H.canStartTake = canStartTake;
  H.showMessage = showMessage;
  H.clearMessage = clearMessage;
  H.renderMessage = renderMessage;
  H.setStatusChip = setStatusChip;
  H.renderStatus = renderStatus;
  H.updateElapsed = updateElapsed;
  H.activateSelection = activateSelection;
  H.selectScene = selectScene;
  H.selectAssignment = selectAssignment;
  H.resumeNextUnfinished = resumeNextUnfinished;
  H.navigateRelative = navigateRelative;
  H.activatePackage = activatePackage;
  H.reloadPackages = reloadPackages;
  H.switchPackage = switchPackage;
})(window.BBApp = window.BBApp || {});
