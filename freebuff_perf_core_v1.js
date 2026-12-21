/* FB-013 reusable developer performance core v1.
 * Loaded into a B1 or B2 gameplay window by freebuff_campaign_page_v6.js only
 * when a developer mode is selected (?fb013=diag, ?fb013=optimized, ...).
 * Normal gameplay loads nothing from FB-013.
 *
 * Measures only what the browser actually exposes:
 *  - frame pacing from requestAnimationFrame timestamps (dedicated probe)
 *  - per-frame main-thread animation callback work, split into render
 *    (wrapped render()) and other rAF work (update + UI callbacks)
 *  - canvas buffer / CSS / device pixel ratio, viewport, display mode
 *  - Web Audio contexts and buffer sources (tracked from attach)
 *  - JS heap only where the browser provides performance.memory (Chromium)
 *  - adapter-supplied render/entity counters (see freebuff_b2_perf_v1.js)
 * No network access. No gameplay logic. Idempotent. Reversible (restore()).
 */
(function () {
  'use strict';
  var win = window;
  if (win.FreebuffPerf && win.FreebuffPerf.version >= 1) return;
  var cfg = { mode: 'diag', overlay: false, optimize: false, bench: false, level: '?' };
  try { if (win.FREEBUFF_FB013) for (var k in win.FREEBUFF_FB013) cfg[k] = win.FREEBUFF_FB013[k]; } catch (e) {}
  var perfNow = (win.performance && win.performance.now) ? win.performance.now.bind(win.performance) : function () { return Date.now(); };
  var origRAF = win.requestAnimationFrame ? win.requestAnimationFrame.bind(win) : null;
  var origRender = win.render;
  var adapter = null;
  var restored = false, installed = false;
  var MAXS = 600;
  var ring = { dt: new Float32Array(MAXS), upd: new Float32Array(MAXS), ren: new Float32Array(MAXS), calls: new Uint8Array(MAXS), head: 0, count: 0 };
  var lastT = null, accWork = 0, accRender = 0, accCalls = 0, probeStarted = false;
  var frameCount = 0, renderCalls = 0, renderTotal = 0, workTotal = 0, gapCount = 0;
  var lifecycle = [], notes = [], benchmarks = [];
  var SPIKES_MS = 25;
  var audio = { contexts: [], started: 0, ended: 0, active: 0, peak: 0 };
  var hooks = [];
  var beforeRender = [], afterRender = [];

  function safe(fn, dflt) { try { var v = fn(); return v === undefined ? dflt : v; } catch (e) { return dflt; } }
  function round(v, n) { var m = Math.pow(10, n === undefined ? 2 : n); return Math.round(v * m) / m; }

  // ---- frame sampling -------------------------------------------------------
  function pushSample(dt, upd, ren, calls) {
    var i = ring.head;
    ring.dt[i] = dt; ring.upd[i] = upd; ring.ren[i] = ren; ring.calls[i] = calls;
    ring.head = (i + 1) % MAXS;
    if (ring.count < MAXS) ring.count++;
  }
  function forEachSample(fn) {
    var n = ring.count, start = (ring.head - n + MAXS) % MAXS;
    for (var i = 0; i < n; i++) { var j = (start + i) % MAXS; fn(ring.dt[j], ring.upd[j], ring.ren[j], ring.calls[j], i); }
  }
  function pct(sorted, p) {
    if (!sorted.length) return 0;
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  }
  function stats(limit) {
    var dts = [], rens = [], rendFrames = [], upds = [], cls = [], calls = 0, spikes = 0, n = 0;
    forEachSample(function (dt, upd, ren, cl) { dts.push(dt); rens.push(ren); if (ren > 0) rendFrames.push(ren); upds.push(upd); cls.push(cl); calls += cl; n++; });
    if (limit && dts.length > limit) {
      dts = dts.slice(-limit); rens = rens.slice(-limit); upds = upds.slice(-limit); cls = cls.slice(-limit);
      rendFrames = []; calls = 0;
      for (var q = 0; q < rens.length; q++) { if (rens[q] > 0) rendFrames.push(rens[q]); calls += cls[q]; }
      n = dts.length;
    }
    if (!dts.length) return { samples: 0 };
    var sumDt = 0, sumRen = 0, sumUpd = 0;
    for (var i = 0; i < n; i++) { sumDt += dts[i]; sumRen += rens[i]; sumUpd += upds[i]; if (dts[i] > SPIKES_MS) spikes++; }
    var sDt = dts.slice().sort(function (a, b) { return a - b; });
    var sRen = (rendFrames.length ? rendFrames : rens).slice().sort(function (a, b) { return a - b; });
    var avgDt = sumDt / n;
    return {
      samples: n,
      currentFps: round(1000 / dts[n - 1], 1),
      avgFps: round(1000 / avgDt, 1),
      frameAvgMs: round(avgDt, 2),
      frameP50Ms: round(pct(sDt, 0.5), 2),
      frameP95Ms: round(pct(sDt, 0.95), 2),
      frameMaxMs: round(sDt[n - 1], 2),
      spikes25: spikes,
      spikeRecentMs: spikes ? dts.filter(function (v) { return v > SPIKES_MS; }).slice(-5).map(function (v) { return round(v, 1); }) : [],
      recentFrameMs: dts.slice(-8).map(function (v) { return round(v, 1); }),
      updateAvgMs: round(sumUpd / n, 2),
      renderAvgMs: round(sumRen / n, 2),
      renderP95Ms: round(pct(sRen, 0.95), 2),
      renderMaxMs: round(sRen[sRen.length - 1], 2),
      renderFrames: rendFrames.length,
      renderCallsPerFrame: round(calls / n, 2),
      windowSpanMs: round(sumDt, 0)
    };
  }

  // ---- environment info -----------------------------------------------------
  function canvasInfo() {
    var c = safe(function () { return adapter && adapter.canvas ? adapter.canvas() : null; }, null) || win.document.getElementById('screen') || win.document.querySelector('canvas');
    var def = safe(function () { return adapter && adapter.canvasInfo ? adapter.canvasInfo() : null; }, null);
    if (!c) return def || null;
    var r = safe(function () { return c.getBoundingClientRect(); }, null) || { width: 0, height: 0 };
    var dpr = win.devicePixelRatio || 1;
    return {
      id: c.id || null,
      bufferWidth: c.width, bufferHeight: c.height,
      cssWidth: round(r.width, 1), cssHeight: round(r.height, 1),
      dpr: dpr,
      bufferPerCssPx: r.width ? round(c.width / r.width, 3) : null,
      bufferPerDevicePx: r.width ? round(c.width / (r.width * dpr), 3) : null,
      hudCanvases: safe(function () { return adapter && adapter.hudCanvasInfo ? adapter.hudCanvasInfo() : null; }, null),
      note: def && def.bufferNote ? def.bufferNote : null
    };
  }
  function viewportInfo() {
    var vv = win.visualViewport;
    return {
      innerWidth: win.innerWidth, innerHeight: win.innerHeight,
      visualWidth: vv ? round(vv.width, 1) : null, visualHeight: vv ? round(vv.height, 1) : null,
      screenWidth: win.screen ? win.screen.width : null, screenHeight: win.screen ? win.screen.height : null,
      orientation: safe(function () { return (win.screen && win.screen.orientation && win.screen.orientation.type) || (win.innerWidth > win.innerHeight ? 'landscape' : 'portrait'); }, null),
      touch: ('ontouchstart' in win) || (navigator.maxTouchPoints > 0)
    };
  }
  function displayMode() {
    if (navigator.standalone === true) return 'standalone (iOS)';
    try {
      if (win.matchMedia('(display-mode: standalone)').matches) return 'standalone';
      if (win.matchMedia('(display-mode: fullscreen)').matches) return 'fullscreen';
      if (win.matchMedia('(display-mode: minimal-ui)').matches) return 'minimal-ui';
    } catch (e) {}
    return 'browser';
  }
  function audioInfo() {
    var states = {};
    for (var i = 0; i < audio.contexts.length; i++) {
      var s = safe(function () { return audio.contexts[i].state; }, 'unknown');
      states[s] = (states[s] || 0) + 1;
    }
    return {
      contextsCreatedSinceAttach: audio.contexts.length,
      contextStates: states,
      oneShotSourcesStarted: audio.started,
      oneShotSourcesEnded: audio.ended,
      oneShotSourcesActive: audio.active,
      oneShotSourcesPeak: audio.peak,
      note: 'Active and started Web Audio buffer sources (looping sources stay active until stopped). Contexts created before this module attached are not counted; buffer sources are counted through the shared Web Audio prototype.'
    };
  }
  function heapInfo() {
    var m = safe(function () { return win.performance && win.performance.memory; }, null);
    if (!m || typeof m.usedJSHeapSize !== 'number') return { available: false, note: 'performance.memory is not available in this browser (Safari/Firefox).' };
    return { available: true, source: 'performance.memory (Chromium only)', usedMB: round(m.usedJSHeapSize / 1048576, 1), totalMB: round(m.totalJSHeapSize / 1048576, 1), limitMB: round(m.jsHeapSizeLimit / 1048576, 1) };
  }
  function deviceInfo() {
    return {
      userAgent: navigator.userAgent,
      platform: navigator.platform || null,
      hardwareConcurrency: navigator.hardwareConcurrency || null,
      deviceMemoryGB: typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null,
      pixelRatio: win.devicePixelRatio || 1,
      displayMode: displayMode(),
      standalone: navigator.standalone === true,
      maxTouchPoints: navigator.maxTouchPoints || 0
    };
  }

  // ---- lifecycle ------------------------------------------------------------
  function logLifecycle(type, extra) {
    var ev = { at: Date.now(), type: type };
    if (extra) for (var k in extra) ev[k] = extra[k];
    lifecycle.push(ev);
    if (lifecycle.length > 60) lifecycle.shift();
  }
  var hiddenAt = 0;
  function onVis() {
    if (win.document.hidden) { hiddenAt = Date.now(); lastT = null; logLifecycle('hidden'); }
    else { logLifecycle('visible', hiddenAt ? { backgroundMs: Date.now() - hiddenAt } : null); hiddenAt = 0; lastT = null; }
  }
  function onPageHide() { lastT = null; logLifecycle('pagehide'); }
  function onPageShow() { lastT = null; logLifecycle('pageshow'); }
  function onResize() { logLifecycle('resize', { w: win.innerWidth, h: win.innerHeight }); }
  function onOrientation() { logLifecycle('orientation', { orientation: viewportInfo().orientation }); }
  function bind(target, type, fn, opt) { try { target.addEventListener(type, fn, opt || false); hooks.push([target, type, fn, opt || false]); } catch (e) {} }

  // ---- hooks ----------------------------------------------------------------
  function hookRender() {
    if (typeof origRender !== 'function' || origRender.__fb013Wrapped) return;
    var wrapped = function () {
      var t0 = perfNow(), i;
      for (i = 0; i < beforeRender.length; i++) { try { beforeRender[i](); } catch (e) {} }
      try { return origRender.apply(this, arguments); }
      finally {
        var d = perfNow() - t0;
        renderCalls++; renderTotal += d; accRender += d; accCalls++;
        for (i = 0; i < afterRender.length; i++) { try { afterRender[i](d); } catch (e) {} }
      }
    };
    wrapped.__fb013Wrapped = true;
    win.render = wrapped;
  }
  function hookRAF() {
    if (!origRAF) return;
    // Time every rAF callback registered by the game window. This works
    // whatever other approved wrappers (pause clock, map gate, HUD) are layered
    // inside or outside this wrapper.
    win.requestAnimationFrame = function (cb) {
      if (typeof cb !== 'function') return origRAF(cb);
      return origRAF(function (t) {
        var s = perfNow();
        try { return cb(t); }
        finally { accWork += perfNow() - s; }
      });
    };
    // Dedicated probe measures real frame timestamps and closes each frame.
    function probe(t) {
      if (restored) return;
      var hidden = safe(function () { return !!win.document.hidden; }, false);
      if (!hidden && t >= 0) {
        if (lastT !== null) {
          var dt = t - lastT;
          if (dt > 500) { gapCount++; logLifecycle('long-gap', { gapMs: Math.round(dt) }); }
          else if (dt > 0) {
            var ren = accRender, work = accWork;
            var upd = work - ren; if (upd < 0) upd = 0;
            pushSample(dt, upd, ren, accCalls);
            frameCount++; workTotal += work;
          }
        }
        lastT = t;
      } else lastT = null;
      accWork = 0; accRender = 0; accCalls = 0;
      origRAF(probe);
    }
    if (!probeStarted) { probeStarted = true; origRAF(probe); }
  }
  function hookAudio() {
    try {
      var AC = win.AudioContext || win.webkitAudioContext;
      if (AC && !AC.__fb013Wrapped) {
        var WrappedAC = function (a, b, c) {
          var ctx = new AC(a, b, c);
          if (ctx && audio.contexts.length < 24) audio.contexts.push(ctx);
          return ctx;
        };
        WrappedAC.prototype = AC.prototype;
        try { Object.setPrototypeOf(WrappedAC, AC); } catch (e) {}
        WrappedAC.__fb013Wrapped = true;
        if (win.AudioContext) win.AudioContext = WrappedAC;
        if (win.webkitAudioContext && win.webkitAudioContext === AC) win.webkitAudioContext = WrappedAC;
      }
      var B = (win.BaseAudioContext && win.BaseAudioContext.prototype) || (AC && AC.prototype);
      if (B && !B.__fb013SrcHooked && typeof B.createBufferSource === 'function') {
        B.__fb013SrcHooked = true;
        var origCBS = B.createBufferSource;
        B.createBufferSource = function () {
          var node = origCBS.apply(this, arguments);
          try {
            if (node && !node.__fb013Hooked) {
              node.__fb013Hooked = true;
              var os = node.start;
              node.start = function () {
                if (!node.__fb013Counted) {
                  node.__fb013Counted = true;
                  audio.started++; audio.active++; if (audio.active > audio.peak) audio.peak = audio.active;
                }
                return os.apply(this, arguments);
              };
              node.addEventListener('ended', function () {
                if (node.__fb013Counted) { node.__fb013Counted = false; audio.ended++; audio.active = Math.max(0, audio.active - 1); }
              });
            }
          } catch (e) {}
          return node;
        };
      }
    } catch (e) {}
  }
  function hookKeys() {
    // Toggle with P from this window or any accessible ancestor document
    // (key events do not cross iframe documents).
    var seen = [];
    function addDoc(d) {
      if (!d || seen.indexOf(d) >= 0) return;
      seen.push(d);
      bind(d, 'keydown', function (e) {
        if (e.key !== 'p' && e.key !== 'P') return;
        var tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        setOverlay(!ui.on);
      });
    }
    addDoc(win.document);
    var w = win, depth = 0;
    while (depth < 4) {
      try { if (!w.parent || w.parent === w) break; w = w.parent; addDoc(w.document); } catch (e) { break; }
      depth++;
    }
    bind(win, 'keydown', function (e) {
      if (e.key !== 'p' && e.key !== 'P') return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.target === win.document || e.target === win.document.body) setOverlay(!ui.on);
    });
  }

  // ---- snapshot -------------------------------------------------------------
  function snapshot(limit) {
    var st = stats(limit);
    var a = adapter;
    return {
      at: Date.now(),
      level: cfg.level,
      zone: safe(function () { return a && a.zone ? a.zone() : null; }, null),
      frames: st,
      render: safe(function () { return a && a.work ? a.work() : null; }, null),
      entities: safe(function () { return a && a.entities ? a.entities() : null; }, null),
      optimizations: safe(function () { return a && a.optimizations ? a.optimizations() : null; }, null),
      counters: { framesClosed: frameCount, renderCalls: renderCalls, renderTotalMs: round(renderTotal, 1), workTotalMs: round(workTotal, 1), longGaps: gapCount },
      canvas: canvasInfo(),
      viewport: viewportInfo(),
      displayMode: displayMode(),
      audio: audioInfo(),
      heap: heapInfo(),
      lifecycleTail: lifecycle.slice(-4)
    };
  }
  function report() {
    return {
      app: 'D.U.M.B.', assignment: 'FB-013', module: 'freebuff_perf_core_v1', generatedAt: new Date().toISOString(),
      config: cfg, device: deviceInfo(), snapshot: snapshot(), benchmarks: benchmarks.slice(), notes: notes.slice()
    };
  }
  function jsonText() { return JSON.stringify(report(), null, 1); }
  function copyReport() {
    var text = jsonText();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
      }
    } catch (e) {}
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = win.document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      win.document.body.appendChild(ta); ta.select();
      if (ta.setSelectionRange) ta.setSelectionRange(0, text.length);
      var ok = win.document.execCommand && win.document.execCommand('copy');
      win.document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }
  function downloadReport() {
    try {
      var text = jsonText();
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = win.document.createElement('a');
      a.href = url; a.download = 'DUMB_FB013_' + String(cfg.level || 'game').replace(/[^A-Za-z0-9]+/g, '_') + '_diagnostics.json';
      win.document.body.appendChild(a); a.click();
      setTimeout(function () { try { win.document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 4000);
      return true;
    } catch (e) { return false; }
  }
  function measure(ms) {
    reset();
    return new Promise(function (resolve) {
      setTimeout(function () { resolve(snapshot()); }, Math.max(50, ms || 1000));
    });
  }
  function reset() { ring.head = 0; ring.count = 0; lastT = null; accWork = 0; accRender = 0; accCalls = 0; }

  // ---- overlay --------------------------------------------------------------
  var ui = { box: null, text: null, chip: null, timer: 0, on: false };
  function overlayLines(s) {
    var f = s.frames || {}, r = s.render || {}, e = s.entities || {}, c = s.canvas || {}, v = s.viewport || {}, a = s.audio || {}, h = s.heap || {};
    var o = s.optimizations || {};
    var L = [];
    L.push('FB-013 DIAG · ' + (cfg.level || '?') + (o.frustumCull !== undefined ? (o.frustumCull ? ' · OPT' : ' · BASE') : ''));
    if (f.samples) {
      L.push('FPS ' + f.currentFps + ' avg ' + f.avgFps + ' · frame ' + f.frameAvgMs + 'ms');
      L.push('P95 ' + f.frameP95Ms + ' max ' + f.frameMaxMs + ' · spikes ' + f.spikes25 + ' (' + SPIKES_MS + 'ms+)');
      L.push('upd ' + f.updateAvgMs + ' ren ' + f.renderAvgMs + 'ms · P95 ' + f.renderP95Ms);
    } else L.push('FPS — (waiting for frames)');
    if (r.facesSubmitted !== undefined && r.facesTotal !== null) L.push('faces ' + r.facesSubmitted + '/' + r.facesTotal + ' (' + r.cullPercent + '% culled)');
    if (e.doors !== undefined) L.push('doors ' + e.doors + ' (' + (e.doorsMoving || 0) + ' moving) · cues ' + (e.cuesVisible !== undefined ? e.cuesVisible + '/' + e.cuesRegistered : 'n/a'));
    if (c.bufferWidth) L.push('canvas ' + c.bufferWidth + 'x' + c.bufferHeight + ' ← ' + Math.round(c.cssWidth) + 'x' + Math.round(c.cssHeight) + ' · dpr ' + c.dpr);
    L.push('audio ' + (a.oneShotSourcesActive || 0) + ' active/' + (a.oneShotSourcesStarted || 0) + ' started · heap ' + (h.available ? h.usedMB + 'MB' : 'n/a'));
    L.push(Math.round(v.innerWidth) + 'x' + Math.round(v.innerHeight) + ' · ' + s.displayMode + (s.zone ? ' · ' + s.zone : ''));
    return L.join('\n');
  }
  function refreshOverlay() {
    if (!ui.on || !ui.text) return;
    try { ui.text.textContent = overlayLines(snapshot(240)); } catch (e) {}
  }
  function buildOverlay() {
    var d = win.document;
    if (ui.box) return;
    var css = 'position:fixed;top:max(4px,env(safe-area-inset-top,0px));right:max(4px,env(safe-area-inset-right,0px));z-index:2147483000;font:9px/1.3 ui-monospace,Menlo,Consolas,monospace;color:#d7f5d0;background:rgba(6,14,9,.74);border:1px solid rgba(150,200,150,.5);border-radius:4px;padding:3px 5px;max-width:196px;text-align:left;white-space:pre;text-shadow:0 1px 0 #000;pointer-events:none;';
    var chipCss = 'position:fixed;top:max(4px,env(safe-area-inset-top,0px));right:max(4px,env(safe-area-inset-right,0px));z-index:2147483000;font:bold 9px/1 ui-monospace,Menlo,Consolas,monospace;color:#0c160e;background:rgba(190,230,180,.88);border:1px solid #2c4a33;border-radius:3px;padding:4px 6px;pointer-events:auto;touch-action:manipulation;';
    var box = d.createElement('div'); box.id = 'fb013PerfOverlay'; box.setAttribute('aria-label', 'FB-013 performance diagnostics');
    box.style.cssText = css;
    var text = d.createElement('div'); text.id = 'fb013PerfText'; text.textContent = 'FB-013 DIAG';
    var btn = d.createElement('button'); btn.id = 'fb013PerfCopy'; btn.type = 'button'; btn.textContent = 'COPY REPORT';
    btn.style.cssText = 'display:block;margin-top:3px;padding:2px 4px;font:bold 8px ui-monospace,monospace;color:#0c160e;background:#b6d6a8;border:1px solid #41604a;border-radius:2px;pointer-events:auto;touch-action:manipulation;';
    btn.addEventListener('click', function (ev) { ev.stopPropagation(); copyReport(); });
    box.appendChild(text); box.appendChild(btn);
    var chip = d.createElement('div'); chip.id = 'fb013PerfChip'; chip.textContent = 'PERF'; chip.style.cssText = chipCss + 'display:none;';
    chip.addEventListener('click', function (ev) { ev.stopPropagation(); setOverlay(true); });
    (d.body || d.documentElement).appendChild(box);
    (d.body || d.documentElement).appendChild(chip);
    ui.box = box; ui.text = text; ui.chip = chip;
  }
  function setOverlay(on) {
    on = !!on;
    if (on) buildOverlay();
    ui.on = on;
    if (ui.box) ui.box.style.display = on ? 'block' : 'none';
    if (ui.chip) ui.chip.style.display = on ? 'none' : 'block';
    if (on) {
      refreshOverlay();
      if (!ui.timer) ui.timer = setInterval(refreshOverlay, 250);
    } else if (ui.timer) { clearInterval(ui.timer); ui.timer = 0; }
    return ui.on;
  }

  // ---- public API -----------------------------------------------------------
  var api = {
    version: 1, config: cfg,
    get ready() { return installed && !restored; },
    attach: function (a) { adapter = a; return api; },
    beforeRender: beforeRender, afterRender: afterRender,
    snapshot: snapshot, stats: stats, report: report, reportText: jsonText,
    copyReport: copyReport, downloadReport: downloadReport,
    measure: measure, reset: reset,
    addNote: function (t) { if (notes.length < 40) notes.push(String(t)); },
    addBenchmark: function (b) { benchmarks.push(b); if (benchmarks.length > 40) benchmarks.shift(); return b; },
    setOverlay: setOverlay, toggleOverlay: function () { return setOverlay(!ui.on); }, overlayVisible: function () { return ui.on; },
    lifecycle: function () { return lifecycle.slice(); },
    restore: function () {
      if (restored) return true;
      restored = true;
      setOverlay(false);
      if (origRAF) { win.requestAnimationFrame = origRAF; }
      if (typeof origRender === 'function') { win.render = origRender; }
      for (var i = 0; i < hooks.length; i++) {
        var h = hooks[i];
        if (h[0] && typeof h[0].removeEventListener === 'function') { try { h[0].removeEventListener(h[1], h[2], h[3]); } catch (e) {} }
      }
      hooks = [];
      return true;
    }
  };

  // ---- install --------------------------------------------------------------
  try {
    if (typeof win.render !== 'function') notes.push('render() was not a function when the performance core attached.');
    hookRender();
    hookRAF();
    hookAudio();
    hookKeys();
    bind(win.document, 'visibilitychange', onVis);
    bind(win, 'pagehide', onPageHide);
    bind(win, 'pageshow', onPageShow);
    bind(win, 'resize', onResize);
    bind(win, 'orientationchange', onOrientation);
    if (!heapInfo().available) notes.push('JS heap size is unavailable in this browser; resource counters and frame statistics are used instead.');
    installed = true;
    if (cfg.overlay) setOverlay(true);
  } catch (e) {
    notes.push('attach error: ' + String(e && e.message || e));
  }
  win.FreebuffPerf = api;
})();
