/* Bean Boy Studios — Dialogue Recording Studio
 * app-init.js: microphone/playback test panel, event binding, startup and
 * read-only diagnostics hook.
 */
(function (H) {
  'use strict';
  var state = H.state, $ = H.$;
  var flatten = H.flatten, getPending = H.getPending, canNavigate = H.canNavigate, canStartTake = H.canStartTake;
  var storageErrorText = H.storageErrorText, revokePlayerUrl = H.revokePlayerUrl;
  var syncControlStates = H.syncControlStates, renderAll = H.renderAll, renderStatus = H.renderStatus, showMessage = H.showMessage;
  var switchPackage = H.switchPackage, selectScene = H.selectScene, resumeNextUnfinished = H.resumeNextUnfinished, navigateRelative = H.navigateRelative, reloadPackages = H.reloadPackages;
  var importFile = H.importFile, exportAccepted = H.exportAccepted, acceptNextFlow = H.acceptNextFlow;
  var startTakeFlow = H.startTakeFlow, stopRecordingFlow = H.stopRecordingFlow, cleanupAfterFailedStart = H.cleanupAfterFailedStart, playCueOnlyFlow = H.playCueOnlyFlow, reviewTake = H.reviewTake, retakeFlow = H.retakeFlow;

  // ---------- Mic & playback test ----------
  function setTestMessage(text, kind) {
    var el = $('testMessage');
    if (!text) { el.hidden = true; el.textContent = ''; el.className = 'message-box'; return; }
    el.hidden = false; el.className = 'message-box ' + (kind || 'error'); el.textContent = text;
  }
  function renderFormatInfo() {
    var info = BBAudio.formatInfo();
    var lines = [];
    lines.push('Studio recording format: ' + info.recordingDescription + ' — ' + info.recordingMime + ' (.' + info.recordingExt + '). No lossy transcoding, normalization, compression or voice effects.');
    lines.push('Browser MediaRecorder formats detected: ' + (info.mediaRecorderSupported.length ? info.mediaRecorderSupported.map(function (m) { return m.mime + ' (.' + m.ext + ')'; }).join(', ') : 'none detected'));
    lines.push('PCM capture: ' + (info.audioWorklet ? 'AudioWorklet available' : 'AudioWorklet unavailable; ScriptProcessor fallback'));
    lines.push('Microphone processing: echo cancellation, noise suppression and automatic gain control are requested off. Safari may still apply its own processing.');
    $('formatInfo').textContent = lines.join('\n');
  }
  function openTestPanel() {
    if (state.busy || state.cueOnly || state.phase === 'preparing' || state.phase === 'playing' || state.phase === 'recording') return;
    state.testing = true;
    $('testPanel').hidden = false;
    renderFormatInfo();
    setTestMessage('', 'info');
    $('testStatus').textContent = 'Microphone is off.';
    $('micLevel').value = 0; $('micLevelText').textContent = '—';
    $('startMicTestBtn').disabled = false;
    $('stopMicTestBtn').disabled = true;
    $('playToneBtn').disabled = false;
    syncControlStates();
    try { $('startMicTestBtn').focus(); } catch (e) {}
  }
  function stopMicTestUi() {
    if (state.micTestState) { try { state.micTestState.stop(); } catch (e) {} state.micTestState = null; }
    BBAudio.stopMicTest();
    $('micLevel').value = 0; $('micLevelText').textContent = '—';
    $('stopMicTestBtn').disabled = true;
    $('startMicTestBtn').disabled = false;
  }
  function closeTestPanel() {
    stopMicTestUi();
    BBAudio.stopTestTone();
    $('testPanel').hidden = true;
    state.testing = false;
    setTestMessage('', 'info');
    syncControlStates();
  }
  async function startTestMic() {
    try { BBAudio.unlockSync(); } catch (e) {}
    setTestMessage('', 'info');
    $('startMicTestBtn').disabled = true; $('stopMicTestBtn').disabled = true;
    $('testStatus').textContent = 'Requesting microphone permission…';
    try {
      var t = await BBAudio.startMicTest(function (rms) {
        $('micLevel').value = Math.min(1, Math.max(0, rms * 4));
        $('micLevelText').textContent = Math.round(Math.min(1, rms * 4) * 100) + '%';
      }, function (msg) {
        stopMicTestUi();
        $('testStatus').textContent = 'Microphone test stopped.';
        setTestMessage(msg, 'warning');
      });
      state.micTestState = t;
      $('testStatus').textContent = 'Microphone test running. Speak normally. Stop the test to release the microphone.';
      $('stopMicTestBtn').disabled = false;
      $('startMicTestBtn').disabled = true;
    } catch (e) {
      $('testStatus').textContent = 'Microphone is off.';
      $('startMicTestBtn').disabled = false; $('stopMicTestBtn').disabled = true;
      setTestMessage(e && e.message || String(e), 'error');
    }
  }
  async function playToneTest() {
    try { BBAudio.unlockSync(); } catch (e) {}
    setTestMessage('', 'info');
    $('playToneBtn').disabled = true;
    $('testStatus').textContent = 'Playing a 440 Hz test tone through your output device…';
    try {
      await BBAudio.playTestTone();
      if (!$('testPanel').hidden) $('testStatus').textContent = 'Test tone finished. If you did not hear it, check volume, headphones and Safari mute.';
    } catch (e) {
      setTestMessage('Test tone failed: ' + (e && e.message || e), 'error');
      $('testStatus').textContent = 'Test tone failed.';
    } finally {
      $('playToneBtn').disabled = false;
    }
  }

  // ---------- Event binding / startup ----------
  function bindEvents() {
    $('importBtn').addEventListener('click', function () { $('zipInput').click(); });
    $('emptyImportBtn').addEventListener('click', function () { $('zipInput').click(); });
    $('zipInput').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (file) importFile(file);
    });
    $('exportBtn').addEventListener('click', exportAccepted);
    $('testBtn').addEventListener('click', openTestPanel);
    $('closeTestBtn').addEventListener('click', closeTestPanel);
    $('startMicTestBtn').addEventListener('click', startTestMic);
    $('stopMicTestBtn').addEventListener('click', function () {
      stopMicTestUi();
      $('testStatus').textContent = 'Microphone test stopped. Microphone released.';
    });
    $('playToneBtn').addEventListener('click', playToneTest);
    $('packageSelect').addEventListener('change', function (ev) { switchPackage(ev.target.value); });
    $('sceneSelect').addEventListener('change', function (ev) { selectScene(ev.target.value); });
    $('resumeNextBtn').addEventListener('click', resumeNextUnfinished);
    $('prevBtn').addEventListener('click', function () { navigateRelative(-1); });
    $('nextBtn').addEventListener('click', function () { navigateRelative(1); });
    $('sceneSelectBtn').addEventListener('click', function () {
      if (!canNavigate()) return;
      var sidebar = $('sidebar');
      try { sidebar.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { sidebar.scrollTop = 0; }
      var current = $('recordingPanel');
      var sel = document.querySelector('.scene-btn.current') || document.querySelector('.scene-btn');
      if (sel) { try { sel.focus({ preventScroll: false }); } catch (e) { sel.focus(); } }
      if (window.matchMedia && window.matchMedia('(orientation: portrait)').matches) {
        try { sidebar.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) {}
      }
    });
    $('playCueRecordBtn').addEventListener('click', function () { if (canStartTake()) startTakeFlow(); });
    $('stopRecordBtn').addEventListener('click', function () { stopRecordingFlow('manual'); });
    $('playCueOnlyBtn').addEventListener('click', playCueOnlyFlow);
    $('reviewTakeBtn').addEventListener('click', reviewTake);
    $('retakeBtn').addEventListener('click', retakeFlow);
    $('acceptNextBtn').addEventListener('click', acceptNextFlow);

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) return;
      if (state.phase === 'recording' && !state.busy) {
        stopRecordingFlow('interrupted');
      } else if ((state.phase === 'preparing' || state.phase === 'playing') && !state.busy) {
        state.flowId++;
        cleanupAfterFailedStart('The app moved to the background before recording started. Tap Play Cue & Record to try again.');
      } else if (state.cueOnly) {
        state.cueOnly = false; state.cueStatusText = '';
        try { BBAudio.stopCuePlayback(); } catch (e) {}
        renderStatus(); syncControlStates();
      }
      if (state.testing && !$('testPanel').hidden) {
        stopMicTestUi();
        $('testStatus').textContent = 'Microphone test stopped because the app moved to the background.';
      }
    });
    window.addEventListener('pagehide', function () {
      try { BBAudio.releaseAll(); } catch (e) {}
      revokePlayerUrl();
    });
    window.addEventListener('resize', function () {
      // Layout is responsive CSS; nothing in the recording state depends on size.
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !$('testPanel').hidden) closeTestPanel();
    });
  }

  async function init() {
    bindEvents();
    var persistent = await BBDB.open();
    state.storagePersistent = persistent;
    try {
      await reloadPackages();
    } catch (e) {
      showMessage('Could not load saved packages: ' + storageErrorText(e), 'error');
    }
    renderAll();
    if (!state.storagePersistent) {
      $('globalNotice').hidden = false;
      $('globalNotice').textContent = 'Browser storage is unavailable or blocked. This session is temporary: imported packages and accepted takes may disappear when you close or reload Safari. Export accepted takes as a ZIP to keep them.';
    }
  }

  // Read-only status for diagnostics and automated tests.
  window.BBStudio = {
    version: 1,
    status: function () {
      var flat = flatten();
      var pending = state.assignmentId ? getPending(state.assignmentId) : null;
      return {
        ready: true,
        phase: state.phase,
        busy: state.busy,
        cueOnly: state.cueOnly,
        testing: state.testing,
        storagePersistent: state.storagePersistent,
        activePackageId: state.pkg ? state.pkg.packageId : null,
        packageRevision: state.pkg ? state.pkg.revision : null,
        packageCount: state.packages.length,
        sceneId: state.sceneId,
        assignmentId: state.assignmentId,
        totalAssignments: flat.length,
        acceptedCount: state.accepted.size,
        pendingTake: pending ? { durationSeconds: pending.durationSeconds, mime: pending.mime, ext: pending.ext, sampleRate: pending.sampleRate, interrupted: !!pending.interrupted } : null,
        accepted: Array.from(state.accepted.keys()),
        incompatibleCount: state.incompatible.length,
        recording: state.phase === 'recording' ? { startedAt: state.responseStartedAt, elapsedSeconds: state.responseStartedAt ? (performance.now() - state.responseStartedAt) / 1000 : 0 } : null,
        format: BBAudio.formatInfo()
      };
    }
  };


  H.setTestMessage = setTestMessage;
  H.renderFormatInfo = renderFormatInfo;
  H.openTestPanel = openTestPanel;
  H.stopMicTestUi = stopMicTestUi;
  H.closeTestPanel = closeTestPanel;
  H.startTestMic = startTestMic;
  H.playToneTest = playToneTest;
  H.bindEvents = bindEvents;
  H.init = init;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.BBApp = window.BBApp || {});
