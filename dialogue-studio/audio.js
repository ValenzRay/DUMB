/* Bean Boy Studios — Dialogue Recording Studio
 * audio.js: microphone capture (AudioWorklet PCM), cue playback, lossless WAV
 * encoding, mic/playback test. Cue playback is connected only to the device
 * output. The mic capture graph records the microphone only; response audio is
 * trimmed from the exact end frame of the last cue, so the digitally played
 * NPC cue is never part of the response recording.
 */
(function (global) {
  'use strict';

  var ctx = null;
  var micStream = null;
  var activeCapture = null;
  var workletLoaded = false;
  var decodedCache = new Map();
  var cueToken = null;
  var testTone = null;
  var micTest = null;
  var MIME_CANDIDATES = [
    { mime: 'audio/mp4;codecs=mp4a.40.2', ext: 'm4a' },
    { mime: 'audio/mp4', ext: 'm4a' },
    { mime: 'audio/webm;codecs=opus', ext: 'webm' },
    { mime: 'audio/webm', ext: 'webm' },
    { mime: 'audio/ogg;codecs=opus', ext: 'ogg' }
  ];

  function getAudioContext() {
    if (!ctx) {
      var C = global.AudioContext || global.webkitAudioContext;
      if (!C) throw new Error('This browser does not support Web Audio recording.');
      ctx = new C();
    }
    return ctx;
  }

  function resumeContext() {
    var c = getAudioContext();
    if (c.state !== 'running') {
      return c.resume().then(function () { return c; }).catch(function () { return c; });
    }
    return Promise.resolve(c);
  }

  // Call synchronously inside a user gesture on iPhone Safari.
  function unlockSync() {
    var c = getAudioContext();
    if (c.state !== 'running') { try { c.resume().catch(function () {}); } catch (e) {} }
    return c;
  }

  function detectMediaRecorderTypes() {
    var out = [];
    if (typeof global.MediaRecorder === 'undefined') return out;
    for (var i = 0; i < MIME_CANDIDATES.length; i++) {
      try { if (global.MediaRecorder.isTypeSupported(MIME_CANDIDATES[i].mime)) out.push(MIME_CANDIDATES[i]); } catch (e) {}
    }
    return out;
  }

  function formatInfo() {
    return {
      recordingMime: 'audio/wav',
      recordingExt: 'wav',
      recordingDescription: 'Lossless PCM WAV (16-bit mono) at the browser native microphone sample rate',
      audioWorklet: typeof global.AudioWorkletNode !== 'undefined' && !!(global.AudioContext || global.webkitAudioContext),
      mediaRecorderSupported: detectMediaRecorderTypes(),
      echoCancellation: 'Disabled when the browser honors the request; Safari may apply its own processing.'
    };
  }

  function friendlyMicError(e) {
    var name = e && e.name || '';
    var msg;
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      msg = 'Microphone access was denied or is blocked. In Safari, tap the website settings (aA) and allow Microphone, or change Settings > Safari > Microphone, then tap the button again.';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      msg = 'No microphone was found. Connect a microphone or check that the iPhone microphone is available, then try again.';
    } else if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
      msg = 'The microphone could not be started. Another app may be using it. Close other audio apps and try again.';
    } else if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      msg = 'The microphone does not support the requested audio settings. Tap the button again to retry with simpler settings.';
    } else if (!global.navigator || !global.navigator.mediaDevices || !global.navigator.mediaDevices.getUserMedia) {
      msg = 'Microphone capture is not available here. Open this page over HTTPS in Safari.';
    } else {
      msg = 'Microphone error: ' + String(e && e.message || e || 'unknown error') + '. Check microphone permission and try again.';
    }
    var out = new Error(msg);
    out.name = name || 'MicrophoneError';
    out.cause = e;
    return out;
  }

  async function acquireMicrophone() {
    if (!global.navigator || !global.navigator.mediaDevices || !global.navigator.mediaDevices.getUserMedia) {
      throw friendlyMicError({ name: 'NotSupportedError', message: 'getUserMedia is unavailable' });
    }
    releaseMicrophone();
    var desired = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }, video: false };
    var stream;
    try {
      stream = await global.navigator.mediaDevices.getUserMedia(desired);
    } catch (e) {
      if (e && (e.name === 'OverconstrainedError' || e.name === 'ConstraintNotSatisfiedError' || e.name === 'TypeError')) {
        try { stream = await global.navigator.mediaDevices.getUserMedia({ audio: true, video: false }); }
        catch (e2) { throw friendlyMicError(e2); }
      } else {
        throw friendlyMicError(e);
      }
    }
    micStream = stream;
    return stream;
  }

  function releaseMicrophone() {
    if (micStream) {
      try { micStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e) {}
      micStream = null;
    }
  }

  async function ensureWorklet(c) {
    if (workletLoaded) return true;
    if (!c.audioWorklet || typeof global.AudioWorkletNode === 'undefined') return false;
    var url = new URL('pcm-capture-worklet.js', global.location.href).href;
    await c.audioWorklet.addModule(url);
    workletLoaded = true;
    return true;
  }

  async function startCapture(onInterrupted) {
    if (!micStream) throw new Error('Microphone is not ready.');
    var c = await resumeContext();
    if (activeCapture) await stopCapture(activeCapture);
    var track = micStream.getAudioTracks()[0];
    if (!track) throw new Error('No active microphone track is available.');
    var source = c.createMediaStreamSource(micStream);
    var zero = c.createGain();
    zero.gain.value = 0;
    zero.connect(c.destination);
    var cap = {
      sampleRate: c.sampleRate, chunks: [], latestFrame: 0, firstFrame: null,
      responseStartFrame: null, active: true, stopping: false, mode: 'worklet',
      node: null, source: source, zero: zero, track: track, trackHandler: null,
      onInterrupted: typeof onInterrupted === 'function' ? onInterrupted : null, stream: micStream
    };
    function addChunk(frame, samples) {
      if (!samples || !samples.length) return;
      var copy = samples instanceof Float32Array ? samples : new Float32Array(samples);
      cap.chunks.push({ frame: frame, samples: copy });
      if (cap.firstFrame === null) cap.firstFrame = frame;
      cap.latestFrame = Math.max(cap.latestFrame, frame + copy.length);
    }
    try {
      var usedWorklet = await ensureWorklet(c);
      if (usedWorklet) {
        var node = new global.AudioWorkletNode(c, 'bb-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
        node.port.onmessage = function (ev) {
          if (ev.data && ev.data.type === 'pcm') addChunk(ev.data.frame, ev.data.samples);
        };
        source.connect(node);
        node.connect(zero);
        cap.node = node;
      } else {
        cap.mode = 'script';
        var sp = c.createScriptProcessor(4096, 1, 1);
        cap.nextFrame = Math.round(c.currentTime * c.sampleRate);
        sp.onaudioprocess = function (ev) {
          if (!cap.active) return;
          var input = ev.inputBuffer.getChannelData(0);
          var copy = new Float32Array(input.length);
          copy.set(input);
          addChunk(cap.nextFrame, copy);
          cap.nextFrame += copy.length;
        };
        source.connect(sp);
        sp.connect(zero);
        cap.node = sp;
      }
      cap.trackHandler = function () {
        if (cap.active && typeof cap.onInterrupted === 'function') cap.onInterrupted();
      };
      track.addEventListener('ended', cap.trackHandler);
      activeCapture = cap;
      return cap;
    } catch (e) {
      try { source.disconnect(); } catch (e1) {}
      try { zero.disconnect(); } catch (e2) {}
      if (cap.node) { try { cap.node.disconnect(); } catch (e3) {} }
      releaseMicrophone();
      throw e;
    }
  }

  function waitForFirstChunk(cap, timeoutMs) {
    var start = Date.now();
    var limit = timeoutMs === undefined ? 1200 : timeoutMs;
    return new Promise(function (resolve) {
      function check() {
        if (!cap || !cap.active) { resolve(false); return; }
        if (cap.chunks.length > 0) { resolve(true); return; }
        if (Date.now() - start >= limit) { resolve(false); return; }
        setTimeout(check, 12);
      }
      check();
    });
  }

  function extractPcm(cap) {
    if (!cap || cap.responseStartFrame === null || cap.responseStartFrame === undefined) return null;
    var start = cap.responseStartFrame;
    var end = cap.latestFrame;
    if (!(end > start)) return null;
    var total = end - start;
    var out = new Float32Array(total);
    var filled = 0;
    for (var i = 0; i < cap.chunks.length; i++) {
      var ch = cap.chunks[i];
      var chStart = ch.frame, chEnd = ch.frame + ch.samples.length;
      var from = Math.max(chStart, start), to = Math.min(chEnd, end);
      if (to <= from) continue;
      out.set(ch.samples.subarray(from - chStart, to - chStart), from - start);
      filled += to - from;
    }
    if (filled < total) out = out.subarray(0, filled);
    if (!out.length) return null;
    return { samples: out, sampleRate: cap.sampleRate, durationSeconds: out.length / cap.sampleRate };
  }

  async function stopCapture(cap) {
    if (!cap) return null;
    if (cap._stopped) return cap._extracted || null;
    cap._stopped = true;
    cap.stopping = true;
    var interrupted = cap.onInterrupted;
    cap.onInterrupted = null;
    cap.active = false;
    try {
      if (cap.mode === 'worklet' && cap.node && cap.node.port) {
        try { cap.node.port.postMessage({ type: 'stop' }); } catch (e) {}
        await new Promise(function (r) { setTimeout(r, 45); });
      } else {
        await new Promise(function (r) { setTimeout(r, 25); });
      }
      var extracted = extractPcm(cap);
      cap._extracted = extracted;
      try { if (cap.source) cap.source.disconnect(); } catch (e1) {}
      try { if (cap.node) { if (cap.node.port) cap.node.port.onmessage = null; cap.node.disconnect(); } } catch (e2) {}
      try { if (cap.zero) cap.zero.disconnect(); } catch (e3) {}
      try { if (cap.track && cap.trackHandler) cap.track.removeEventListener('ended', cap.trackHandler); } catch (e4) {}
      if (cap.stream) { try { cap.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e5) {} }
      if (micStream === cap.stream) micStream = null;
      if (activeCapture === cap) activeCapture = null;
      return extracted;
    } catch (e) {
      releaseMicrophone();
      activeCapture = null;
      throw e;
    }
  }

  async function cancelCapture() {
    if (!activeCapture) { releaseMicrophone(); return; }
    var cap = activeCapture;
    cap.onInterrupted = null;
    cap.responseStartFrame = null;
    try { await stopCapture(cap); } catch (e) {}
    releaseMicrophone();
  }

  function encodeWav(samples, sampleRate) {
    var len = samples.length;
    var buffer = new ArrayBuffer(44 + len * 2);
    var view = new DataView(buffer);
    function writeStr(off, s) { for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + len * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);          // PCM
    view.setUint16(22, 1, true);          // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, len * 2, true);
    var off = 44;
    for (var i = 0; i < len; i++) {
      var s = samples[i];
      if (!isFinite(s)) s = 0;
      if (s > 1) s = 1; else if (s < -1) s = -1;
      var v = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
      if (v < -32768) v = -32768; else if (v > 32767) v = 32767;
      view.setInt16(off, v, true);
      off += 2;
    }
    return {
      blob: new Blob([buffer], { type: 'audio/wav' }),
      buffer: buffer,
      mime: 'audio/wav', ext: 'wav', channels: 1, bitsPerSample: 16,
      sampleRate: sampleRate, durationSeconds: len / sampleRate
    };
  }

  function decodeWithOffline(arrayBuffer) {
    return new Promise(function (resolve, reject) {
      var copy = arrayBuffer.slice(0);
      var c;
      try {
        var OC = global.OfflineAudioContext || global.webkitOfflineAudioContext;
        if (OC) c = new OC(1, 1, 44100);
        else c = getAudioContext();
      } catch (e) { reject(e); return; }
      var settled = false;
      function ok(buf) { if (!settled) { settled = true; resolve(buf); } }
      function bad(e) { if (!settled) { settled = true; reject(e || new Error('Audio decode failed.')); } }
      try {
        var p = c.decodeAudioData(copy, ok, bad);
        if (p && typeof p.then === 'function') p.then(ok).catch(bad);
      } catch (e) { bad(e); }
    });
  }

  function getCueBuffer(packageId, path, arrayBuffer) {
    var key = packageId + '::' + path;
    if (decodedCache.has(key)) return Promise.resolve(decodedCache.get(key));
    return decodeWithOffline(arrayBuffer).then(function (buf) {
      decodedCache.set(key, buf);
      return buf;
    }).catch(function () {
      // Retry on the active AudioContext (some Safari versions differ here).
      var c = getAudioContext();
      return new Promise(function (resolve, reject) {
        var copy = arrayBuffer.slice(0);
        var settled = false;
        function ok(b) { if (!settled) { settled = true; decodedCache.set(key, b); resolve(b); } }
        function bad(e) { if (!settled) { settled = true; reject(e || new Error('Audio decode failed.')); } }
        try {
          var p = c.decodeAudioData(copy, ok, bad);
          if (p && typeof p.then === 'function') p.then(ok).catch(bad);
        } catch (e) { bad(e); }
      });
    });
  }

  function stopCuePlayback() {
    if (!cueToken) return;
    var t = cueToken;
    cueToken = null;
    t.stopped = true;
    if (t.timers) { t.timers.forEach(function (id) { clearTimeout(id); }); t.timers = []; }
    if (t.endTimer) { clearTimeout(t.endTimer); t.endTimer = null; }
    if (t.sources) {
      t.sources.forEach(function (s) {
        try { s.src.onended = null; } catch (e) {}
        try { s.src.stop(); } catch (e) {}
        try { s.src.disconnect(); } catch (e) {}
        try { s.gain.disconnect(); } catch (e) {}
      });
    }
  }

  async function playCueSequence(cues, buffersByPath, opts) {
    opts = opts || {};
    if (!Array.isArray(cues) || !cues.length) throw new Error('No cue audio is assigned.');
    var c = await resumeContext();
    stopCuePlayback();
    var token = { sources: [], timers: [], endTimer: null, stopped: false, startTime: 0, endTime: 0, finish: null };
    var lead = 0.06;
    var startTime = c.currentTime + lead;
    var t = startTime;
    var finished = false;
    function finish() {
      if (finished || token.stopped) return;
      finished = true;
      if (cueToken === token) cueToken = null;
      if (opts.onEnd) opts.onEnd();
    }
    try {
      for (var i = 0; i < cues.length; i++) {
        var cue = cues[i];
        var buf = buffersByPath.get(cue.audio);
        if (!buf) throw new Error('Audio for cue "' + cue.audio + '" is not available.');
        var src = c.createBufferSource();
        var gain = c.createGain();
        src.buffer = buf;
        gain.gain.value = 1;
        src.connect(gain);
        gain.connect(c.destination);
        var at = t;
        src.start(at);
        token.sources.push({ src: src, gain: gain, cue: cue, at: at, index: i });
        if (opts.onCue) {
          (function (idx, cueItem, when) {
            var delay = Math.max(0, (when - c.currentTime) * 1000);
            token.timers.push(setTimeout(function () {
              if (cueToken === token && !token.stopped) opts.onCue(idx, cueItem);
            }, delay));
          })(i, cue, at);
        }
        t += buf.duration;
        if (i < cues.length - 1 && cue.pauseAfterMs && cue.pauseAfterMs > 0) t += cue.pauseAfterMs / 1000;
      }
    } catch (e) {
      token.stopped = true;
      token.sources.forEach(function (s) { try { s.src.stop(); } catch (e1) {} try { s.src.disconnect(); } catch (e2) {} try { s.gain.disconnect(); } catch (e3) {} });
      throw e;
    }
    token.startTime = startTime;
    token.endTime = t; // exact end of the final cue; no trailing pause
    token.finish = finish;
    cueToken = token;
    var last = token.sources[token.sources.length - 1].src;
    last.onended = finish;
    // Safety: if onended is delayed or missing, finish shortly after the cue ends.
    token.endTimer = setTimeout(finish, Math.max(0, (t - c.currentTime) * 1000) + 350);
    return token;
  }

  async function playCueOnly(cues, buffersByPath, opts) {
    var token = await playCueSequence(cues, buffersByPath, opts);
    return token;
  }

  function stopTestTone() {
    if (!testTone) return;
    try { testTone.osc.stop(); } catch (e) {}
    try { testTone.osc.disconnect(); } catch (e) {}
    try { testTone.gain.disconnect(); } catch (e) {}
    testTone = null;
  }

  async function playTestTone() {
    var c = await resumeContext();
    stopTestTone();
    return new Promise(function (resolve, reject) {
      try {
        var osc = c.createOscillator();
        var gain = c.createGain();
        var now = c.currentTime;
        osc.type = 'sine';
        osc.frequency.value = 440;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.12, now + 0.03);
        gain.gain.setValueAtTime(0.12, now + 0.35);
        gain.gain.linearRampToValueAtTime(0.0001, now + 0.45);
        osc.connect(gain);
        gain.connect(c.destination);
        var entry = { osc: osc, gain: gain };
        testTone = entry;
        osc.onended = function () {
          if (testTone === entry) testTone = null;
          try { osc.disconnect(); } catch (e) {}
          try { gain.disconnect(); } catch (e) {}
          resolve();
        };
        osc.start(now);
        osc.stop(now + 0.5);
      } catch (e) { reject(e); }
    });
  }

  async function startMicTest(onLevel, onError) {
    var c = await resumeContext();
    stopMicTest();
    await acquireMicrophone();
    var source = c.createMediaStreamSource(micStream);
    var analyser = c.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    var data = new Uint8Array(analyser.fftSize);
    var running = true;
    var state = { stop: null };
    var track = micStream.getAudioTracks()[0];
    if (track) {
      track.addEventListener('ended', function () {
        if (running) { try { state.stop(); } catch (e) {} if (onError) onError('Microphone disconnected during the test.'); }
      });
    }
    function tick() {
      if (!running) return;
      try {
        analyser.getByteTimeDomainData(data);
        var sum = 0, peak = 0;
        for (var i = 0; i < data.length; i++) {
          var v = (data[i] - 128) / 128;
          sum += v * v;
          if (Math.abs(v) > peak) peak = Math.abs(v);
        }
        var rms = Math.sqrt(sum / data.length);
        if (onLevel) onLevel(rms, peak);
      } catch (e) {}
      global.requestAnimationFrame(tick);
    }
    state.stop = function () {
      if (!running) return;
      running = false;
      try { source.disconnect(); } catch (e) {}
      try { analyser.disconnect(); } catch (e) {}
      releaseMicrophone();
      if (micTest === state) micTest = null;
    };
    micTest = state;
    tick();
    return state;
  }

  function stopMicTest() {
    if (micTest) { try { micTest.stop(); } catch (e) {} micTest = null; }
    releaseMicrophone();
  }

  function releaseAll() {
    stopCuePlayback();
    stopTestTone();
    stopMicTest();
    if (activeCapture) { try { stopCapture(activeCapture); } catch (e) {} }
    releaseMicrophone();
  }

  function clearDecodedCache() { decodedCache = new Map(); }

  var api = {
    getAudioContext: getAudioContext,
    resumeContext: resumeContext,
    unlockSync: unlockSync,
    formatInfo: formatInfo,
    friendlyMicError: friendlyMicError,
    acquireMicrophone: acquireMicrophone,
    releaseMicrophone: releaseMicrophone,
    startCapture: startCapture,
    waitForFirstChunk: waitForFirstChunk,
    stopCapture: stopCapture,
    cancelCapture: cancelCapture,
    extractPcm: extractPcm,
    encodeWav: encodeWav,
    decodeAudioBuffer: decodeWithOffline,
    getCueBuffer: getCueBuffer,
    stopCuePlayback: stopCuePlayback,
    playCueSequence: playCueSequence,
    playCueOnly: playCueOnly,
    playTestTone: playTestTone,
    stopTestTone: stopTestTone,
    startMicTest: startMicTest,
    stopMicTest: stopMicTest,
    releaseAll: releaseAll,
    clearDecodedCache: clearDecodedCache,
    activeCapture: function () { return activeCapture; },
    getCueToken: function () { return cueToken; }
  };
  global.BBAudio = api;
})(window);
