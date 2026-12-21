/* Bean Boy Studios — Dialogue Recording Studio
 * app-record.js: cue loading, microphone/cue coordination, automatic
 * cue-to-recording transition, manual stop, cue-only, review and retake.
 */
(function (H) {
  'use strict';
  var state = H.state, $ = H.$;
  var takeUid = 0;
  var findRef = H.findRef, getPending = H.getPending, clearPending = H.clearPending, pendingKey = H.pendingKey;
  var clearTimers = H.clearTimers, canStartTake = H.canStartTake, updateElapsed = H.updateElapsed;
  var showMessage = H.showMessage, clearMessage = H.clearMessage, renderStatus = H.renderStatus, syncControlStates = H.syncControlStates, renderAll = H.renderAll, refreshTakePlayer = H.refreshTakePlayer;

  // ---------- Cue loading and recording ----------
  async function loadCueBuffers(cues) {
    var map = new Map();
    for (var i = 0; i < cues.length; i++) {
      var cue = cues[i];
      if (map.has(cue.audio)) continue;
      var rec = state.cueAudioMap.get(cue.audio);
      if (!rec) throw new Error('Imported cue audio "' + cue.audio + '" is missing from browser storage. Re-import the package.');
      var data = rec.data instanceof ArrayBuffer ? rec.data : await rec.data.arrayBuffer();
      var buffer = await BBAudio.getCueBuffer(state.pkg.packageId, cue.audio, data);
      map.set(cue.audio, buffer);
    }
    return map;
  }

  function beginResponsePhase(capture, token) {
    if (!state.currentCapture || state.currentCapture !== capture) return;
    if (state.phase === 'recording') return;
    if (state.phase !== 'preparing' && state.phase !== 'playing') return;
    if (state.responseTimer) { clearTimeout(state.responseTimer); state.responseTimer = null; }
    state.phase = 'recording';
    state.responseStartedAt = performance.now();
    state.cueStatusText = '';
    if (state.tickHandle) clearInterval(state.tickHandle);
    state.tickHandle = setInterval(updateElapsed, 100);
    renderStatus();
    syncControlStates();
    updateElapsed();
  }

  function abortActiveFlow(message, kind) {
    state.flowId++;
    clearTimers();
    try { BBAudio.stopCuePlayback(); } catch (e) {}
    try { BBAudio.cancelCapture(); } catch (e) {}
    try { BBAudio.releaseMicrophone(); } catch (e) {}
    state.currentCapture = null;
    state.busy = false; state.busyLabel = '';
    state.phase = 'error';
    state.cueStatusText = '';
    showMessage(message, kind || 'error');
    renderAll();
  }

  async function startTakeFlow() {
    if (!canStartTake()) return;
    var ref = findRef(state.assignmentId);
    if (!ref) return;
    var assignment = ref.assignment;
    var cues = Array.isArray(assignment.cues) ? assignment.cues.slice() : [];
    var flowId = ++state.flowId;
    clearTimers();
    state.busy = false; state.busyLabel = '';
    state.cueOnly = false; state.cueStatusText = '';
    state.message = null;
    clearPending(assignment.id);
    state.playerKey = null;
    refreshTakePlayer();
    clearMessage();
    // Unlock audio inside the user gesture before awaiting permission.
    try { BBAudio.unlockSync(); } catch (e) {}
    state.phase = 'preparing';
    var scrollBox = $('recordingScroll'); if (scrollBox) scrollBox.scrollTop = 0;
    renderStatus();
    syncControlStates();
    try {
      await BBAudio.acquireMicrophone();
      if (flowId !== state.flowId) { BBAudio.releaseMicrophone(); return; }
      var capture = await BBAudio.startCapture(function () { onCaptureInterrupted(); });
      if (flowId !== state.flowId) { try { await BBAudio.cancelCapture(); } catch (e) {} return; }
      state.currentCapture = capture;
      var gotFirst = await BBAudio.waitForFirstChunk(capture, 1800);
      if (flowId !== state.flowId) { return; }
      if (!gotFirst) throw new Error('No audio frames arrived from the microphone. Check microphone permission and close other apps using the microphone, then try again.');
      if (cues.length) {
        var buffers = await loadCueBuffers(cues);
        if (flowId !== state.flowId) return;
        var ctx = BBAudio.getAudioContext();
        var token = await BBAudio.playCueSequence(cues, buffers, {
          onCue: function (idx, cue) {
            if (flowId !== state.flowId) return;
            state.cueStatusText = 'PLAYING CUE ' + (idx + 1) + '/' + cues.length + ' — ' + cue.speaker.toUpperCase();
            if (state.phase === 'playing') renderStatus();
          },
          onEnd: function () {
            if (flowId !== state.flowId) return;
            if (state.phase === 'playing') beginResponsePhase(capture, token);
          }
        });
        if (flowId !== state.flowId) { try { BBAudio.stopCuePlayback(); } catch (e) {} return; }
        // Exact sample frame where the final NPC cue ends.
        capture.responseStartFrame = Math.round(token.endTime * capture.sampleRate);
        state.phase = 'playing';
        state.cueStatusText = 'PLAYING CUE 1/' + cues.length + ' — ' + cues[0].speaker.toUpperCase();
        renderStatus();
        syncControlStates();
        var delayMs = Math.max(0, (token.endTime - ctx.currentTime) * 1000);
        state.responseTimer = setTimeout(function () {
          state.responseTimer = null;
          if (flowId !== state.flowId) return;
          beginResponsePhase(capture, token);
        }, delayMs);
      } else {
        // No preceding cue: warm capture, then start recording immediately.
        capture.responseStartFrame = capture.latestFrame;
        state.phase = 'playing'; // allow beginResponsePhase to move to recording
        beginResponsePhase(capture, null);
      }
    } catch (e) {
      if (flowId !== state.flowId) return;
      state.flowId++;
      cleanupAfterFailedStart(e && e.message || String(e));
    }
  }

  function cleanupAfterFailedStart(message) {
    clearTimers();
    try { BBAudio.stopCuePlayback(); } catch (e) {}
    try { BBAudio.cancelCapture(); } catch (e) {}
    try { BBAudio.releaseMicrophone(); } catch (e) {}
    state.currentCapture = null;
    state.busy = false; state.busyLabel = '';
    state.phase = 'error';
    showMessage('Recording could not start. ' + message + ' No take was created.', 'error');
    renderAll();
  }

  function onCaptureInterrupted() {
    if (state.busy) return;
    if (state.phase === 'recording') {
      stopRecordingFlow('interrupted');
      return;
    }
    if (state.phase === 'preparing' || state.phase === 'playing') {
      state.flowId++;
      cleanupAfterFailedStart('The microphone disconnected or was interrupted before recording began. Tap Play Cue & Record to try again.');
    }
  }

  async function stopRecordingFlow(reason) {
    if (state.phase !== 'recording' || state.busy) return;
    var capture = state.currentCapture;
    if (!capture) { abortActiveFlow('Recording state was lost. Tap Play Cue & Record to try again.', 'error'); return; }
    var flowId = state.flowId;
    clearTimers();
    state.busy = true; state.busyLabel = 'SAVING TAKE…';
    renderStatus();
    syncControlStates();
    try {
      var pcm = await BBAudio.stopCapture(capture);
      if (state.currentCapture === capture) state.currentCapture = null;
      try { BBAudio.stopCuePlayback(); } catch (e) {}
      BBAudio.releaseMicrophone();
      if (flowId !== state.flowId) return;
      if (!pcm || !pcm.samples || pcm.samples.length < Math.max(1, Math.round(pcm.sampleRate * 0.05))) {
        throw new Error('The recording was too short or no audio was captured.');
      }
      var wav = BBAudio.encodeWav(pcm.samples, pcm.sampleRate);
      var ref = findRef(state.assignmentId);
      var take = {
        uid: ++takeUid, assignmentId: state.assignmentId, packageId: state.pkg.packageId,
        blob: wav.blob, mime: wav.mime, ext: wav.ext, durationSeconds: wav.durationSeconds,
        sampleRate: wav.sampleRate, channels: wav.channels, bitsPerSample: wav.bitsPerSample,
        source: 'pcm-wav', createdAt: new Date().toISOString(), interrupted: reason === 'interrupted'
      };
      state.pendingTakes.set(pendingKey(state.assignmentId), take);
      state.phase = 'review';
      state.busy = false; state.busyLabel = '';
      state.playerKey = null;
      if (reason === 'interrupted') showMessage('Recording was interrupted (for example, the app moved to the background or the microphone disconnected). Review the captured take or retake it. The accepted take, if any, was preserved.', 'warning');
      else clearMessage();
      renderAll();
    } catch (e) {
      if (flowId !== state.flowId) return;
      state.currentCapture = null;
      state.busy = false; state.busyLabel = '';
      state.flowId++;
      clearTimers();
      try { BBAudio.cancelCapture(); } catch (e1) {}
      try { BBAudio.stopCuePlayback(); } catch (e2) {}
      try { BBAudio.releaseMicrophone(); } catch (e3) {}
      state.phase = 'error';
      showMessage('Recording failed. ' + (e && e.message || e) + ' No take was accepted. Your existing accepted take, if any, was preserved.', 'error');
      renderAll();
    }
  }

  // ---------- Cue only / review / retake ----------
  async function playCueOnlyFlow() {
    if (state.busy || state.testing || state.cueOnly || !findRef(state.assignmentId) || state.phase === 'preparing' || state.phase === 'playing' || state.phase === 'recording') return;
    var ref = findRef(state.assignmentId);
    var cues = Array.isArray(ref.assignment.cues) ? ref.assignment.cues.slice() : [];
    if (!cues.length) return;
    try { BBAudio.unlockSync(); } catch (e) {}
    clearMessage();
    state.cueOnly = true;
    state.cueStatusText = 'PLAYING CUE 1/' + cues.length + ' — ' + cues[0].speaker.toUpperCase();
    renderStatus();
    syncControlStates();
    try {
      var buffers = await loadCueBuffers(cues);
      await BBAudio.playCueSequence(cues, buffers, {
        onCue: function (idx, cue) {
          if (!state.cueOnly) return;
          state.cueStatusText = 'PLAYING CUE ' + (idx + 1) + '/' + cues.length + ' — ' + cue.speaker.toUpperCase();
          renderStatus();
        },
        onEnd: function () {
          if (!state.cueOnly) return;
          state.cueOnly = false; state.cueStatusText = '';
          renderStatus();
          syncControlStates();
        }
      });
    } catch (e) {
      state.cueOnly = false; state.cueStatusText = '';
      try { BBAudio.stopCuePlayback(); } catch (e1) {}
      showMessage('Cue playback failed: ' + (e && e.message || e), 'error');
      renderStatus();
      syncControlStates();
    }
  }

  function reviewTake() {
    var audio = $('takePlayer');
    if (!audio || audio.hidden || !audio.src) return;
    try {
      audio.pause();
      try { audio.currentTime = 0; } catch (e) {}
      var p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(function (e) { showMessage('Could not play the take: ' + (e && e.message || e), 'error'); });
    } catch (e) { showMessage('Could not play the take: ' + (e && e.message || e), 'error'); }
  }
  function retakeFlow() {
    if (!canStartTake()) return;
    var ref = findRef(state.assignmentId);
    if (!ref) return;
    if (!(getPending(ref.assignment.id) || state.accepted.has(ref.assignment.id))) return;
    startTakeFlow();
  }

  // ---------- Accept and next ----------

  H.loadCueBuffers = loadCueBuffers;
  H.beginResponsePhase = beginResponsePhase;
  H.abortActiveFlow = abortActiveFlow;
  H.startTakeFlow = startTakeFlow;
  H.cleanupAfterFailedStart = cleanupAfterFailedStart;
  H.onCaptureInterrupted = onCaptureInterrupted;
  H.stopRecordingFlow = stopRecordingFlow;
  H.playCueOnlyFlow = playCueOnlyFlow;
  H.reviewTake = reviewTake;
  H.retakeFlow = retakeFlow;
})(window.BBApp = window.BBApp || {});
