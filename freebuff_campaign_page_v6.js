/* FB-013 campaign launcher extension v6 (performance framework + modes).
 * Loaded by playtest_freebuff_campaign_performance_v1.html after the approved
 * FB-011B launcher (freebuff_campaign_page_v3.js), the FB-011C clock extension
 * (v4) and the FB-011D firing-consistency extension (v5). All approved files
 * and behavior are unchanged.
 *
 * Modes (gate selector or URL parameter ?fb013=...):
 *   baseline  (default) Approved campaign runtime. No FB-013 code is injected.
 *   optimized           Instrumentation + reversible rendering optimizations. No overlay.
 *   diag                Instrumentation + developer overlay. No optimizations.
 *   diag-opt            Instrumentation + overlay + optimizations.
 * Optional: &bench=1 preloads the benchmark module (already loaded in developer
 * modes; it stays idle until FreebuffPerfBench.run is called).
 * Nothing is transmitted anywhere; diagnostics stay in the page.
 */
(function () {
  'use strict';
  if (window.FreebuffCampaignPageV6 && window.FreebuffCampaignPageV6.version >= 6) return;
  var MODES = {
    baseline: { inject: false, optimize: false, overlay: false, label: 'BASELINE' },
    optimized: { inject: true, optimize: true, overlay: false, label: 'OPTIMIZED' },
    diag: { inject: true, optimize: false, overlay: true, label: 'DIAGNOSTICS' },
    'diag-opt': { inject: true, optimize: true, overlay: true, label: 'DIAGNOSTICS + OPT' }
  };
  var ALIAS = { base: 'baseline', opt: 'optimized', diagnostics: 'diag', 'diag-base': 'diag', diagopt: 'diag-opt', 'diag+opt': 'diag-opt' };
  var STORE = 'fb013_perf_mode_v1';
  function normalize(v) {
    v = String(v || '').toLowerCase();
    if (ALIAS[v]) v = ALIAS[v];
    return MODES[v] ? v : null;
  }
  var params = null;
  try { params = new URLSearchParams(location.search); } catch (e) {}
  var urlMode = params ? normalize(params.get('fb013')) : null;
  var urlOverlay = params && params.get('overlay') !== null ? params.get('overlay') !== '0' : null;
  var storedMode = null;
  try { storedMode = normalize(sessionStorage.getItem(STORE)); } catch (e) {}
  var initialMode = urlMode || storedMode || 'baseline';
  var modeName = initialMode;
  var lastError = null, errorAt = 0;
  var records = [], transitionHistory = [], maxTransitionMs = 0;
  var pollTimer = 0, ui = { buttons: {}, info: null };

  function mode() { return Object.assign({ name: modeName }, MODES[modeName]); }
  function setError(msg) { lastError = String(msg || ''); errorAt = Date.now(); refreshInfo(); }
  function cfgFor(level) {
    var m = mode();
    return { mode: m.name, optimize: !!m.optimize, overlay: m.overlay, bench: true, level: level, fb013: true };
  }

  // ---- injection into the active game window --------------------------------
  function loadScriptInto(w, file) {
    return new Promise(function (ok, no) {
      try {
        var d = w.document;
        var s = d.createElement('script');
        s.src = new URL(file, location.href).href;
        s.async = false;
        s.onload = function () { ok(); };
        s.onerror = function () { no(Error('Unable to load ' + file + ' into the game window')); };
        (d.head || d.body || d.documentElement).appendChild(s);
      } catch (e) { no(e); }
    });
  }
  function detectLevel(w) {
    try { if (w.DUMB_GAME) return 'B1'; } catch (e) {}
    try { if (/playtest_b2_scientist_v81_scene\.html/.test(w.location.pathname || '')) return 'B2'; } catch (e) {}
    try { if (w.B2BriefingRuntime) return 'B2'; } catch (e) {}
    return null;
  }
  function findRecord(w) {
    for (var i = 0; i < records.length; i++) if (records[i].win === w) return records[i];
    return null;
  }
  function inject(w, level) {
    var m = mode();
    if (!m.inject) return;
    var rec = findRecord(w);
    if (!rec) {
      rec = { win: w, level: level, state: 'loading', injectedAt: 0, firstFrameAt: 0, error: null, mode: m.name };
      records.push(rec); if (records.length > 24) records.shift();
    }
    rec.mode = m.name; rec.error = null;
    try { w.FREEBUFF_FB013 = cfgFor(level); } catch (e) {}
    var files = ['freebuff_perf_core_v1.js', (level === 'B2' ? 'freebuff_b2_perf_v1.js' : 'freebuff_b1_perf_v1.js'), 'freebuff_perf_bench_v1.js'];
    var chain = Promise.resolve();
    files.forEach(function (f) { chain = chain.then(function () { return loadScriptInto(w, f); }); });
    chain.then(function () {
      var ok = false;
      try { ok = !!(w.FreebuffPerf && w.FreebuffPerf.ready && ((level === 'B2' && w.FreebuffPerfB2 && w.FreebuffPerfB2.ready) || (level === 'B1' && w.FreebuffPerfB1 && w.FreebuffPerfB1.ready))); } catch (e) {}
      if (!ok) {
        try { ok = !!(w.FreebuffPerf && w.FreebuffPerf.ready); } catch (e) {}
        if (!ok) throw Error('performance adapters did not report ready');
        rec.error = 'adapter not ready: ' + level;
      }
      rec.state = 'ready'; rec.injectedAt = Date.now();
      applyModeToWindow(w, rec, true);
      refreshInfo();
    }).catch(function (e) {
      rec.state = 'failed'; rec.error = String(e && e.message || e);
      setError(rec.error);
    });
  }
  function applyModeToWindow(w, rec, initial) {
    var m = mode();
    try {
      if (w.FREEBUFF_FB013) { w.FREEBUFF_FB013.optimize = !!m.optimize; w.FREEBUFF_FB013.overlay = m.overlay; w.FREEBUFF_FB013.mode = m.name; }
      if (w.FreebuffPerf) {
        w.FreebuffPerf.config.optimize = !!m.optimize; w.FreebuffPerf.config.overlay = m.overlay; w.FreebuffPerf.config.mode = m.name;
        if (!initial) w.FreebuffPerf.setOverlay(m.overlay);
      }
      if (w.FreebuffPerfB2 && w.FreebuffPerfB2.ready) {
        w.FreebuffPerfB2.setOptimization('frustumCull', !!m.optimize);
        w.FreebuffPerfB2.setOptimization('doorFaceCache', !!m.optimize);
      }
    } catch (e) { setError(String(e && e.message || e)); }
  }
  function activeWindow() {
    try { if (window.FreebuffCampaignPage && typeof window.FreebuffCampaignPage.gameWindow === 'function') return window.FreebuffCampaignPage.gameWindow(); } catch (e) {}
    return null;
  }
  function poll() {
    try {
      var w = activeWindow();
      if (w && mode().inject) {
        var rec = findRecord(w);
        if (!rec) {
          var lvl = detectLevel(w);
          if (lvl) inject(w, lvl);
        } else if (rec.state === 'ready' && !rec.firstFrameAt) {
          try { if (w.FreebuffPerf && w.FreebuffPerf.stats().samples > 0) { rec.firstFrameAt = Date.now(); refreshInfo(); } } catch (e) {}
        }
      }
    } catch (e) { setError(String(e && e.message || e)); }
    pollTimer = setTimeout(poll, 60);
  }

  // ---- gate UI --------------------------------------------------------------
  function injectCss() {
    if (document.getElementById('fb013GateStyle')) return;
    var st = document.createElement('style'); st.id = 'fb013GateStyle';
    st.textContent = '#fb013Mode{margin:8px 0;padding:7px 8px;border:1px solid #3f5a48;background:#16241b44;text-align:left}' +
      '#fb013ModeTitle{font-size:10px;letter-spacing:.08em;color:#f0d79f;margin:0 0 5px}' +
      '#fb013ModeBtns{display:flex;gap:6px;flex-wrap:wrap}' +
      '#fb013ModeBtns button{flex:1 1 96px;min-height:34px;padding:4px 6px;background:#16241b;color:#c7d8c3;border:1px solid #4f6c57;font:bold 10px monospace;letter-spacing:.04em;touch-action:manipulation;cursor:pointer}' +
      '#fb013ModeBtns button.on{background:#b5c9a0;color:#162218;border-color:#d9efd0}' +
      '#fb013ModeInfo{margin-top:5px;font-size:10px;line-height:1.35;color:#9fb39f}' +
      '#fb013ModeInfo b{color:#d7e8d2}' +
      '@media (orientation:landscape) and (max-height:460px){#fb013Mode{margin:4px 0;padding:4px 6px}#fb013ModeTitle{font-size:9px;margin-bottom:3px}#fb013ModeBtns button{min-height:28px;padding:2px 5px;font-size:9px}#fb013ModeInfo{font-size:9px;margin-top:3px;line-height:1.25}}';
    document.head.appendChild(st);
  }
  var MODE_INFO = {
    baseline: 'Approved campaign runtime only. No performance code, overlay or controls are loaded during gameplay.',
    optimized: 'Same approved visuals; adds reversible B2 rendering optimizations (frustum face culling, door face cache). No overlay.',
    diag: 'Adds the developer performance overlay (toggle with P or the PERF chip) and benchmark scenarios. Rendering optimizations off.',
    'diag-opt': 'Developer overlay plus the B2 rendering optimizations, for side-by-side comparison.'
  };
  function buildUi() {
    var box = document.getElementById('gateBox'); if (!box || document.getElementById('fb013Mode')) return;
    injectCss();
    var wrap = document.createElement('div'); wrap.id = 'fb013Mode';
    var title = document.createElement('p'); title.id = 'fb013ModeTitle'; title.textContent = 'FB-013 PERFORMANCE MODE';
    var btns = document.createElement('div'); btns.id = 'fb013ModeBtns';
    ['baseline', 'optimized', 'diag'].forEach(function (name) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = MODES[name].label;
      b.setAttribute('data-fb013-mode', name);
      b.addEventListener('click', function (ev) { ev.stopPropagation(); setMode(name); });
      btns.appendChild(b); ui.buttons[name] = b;
    });
    var info = document.createElement('p'); info.id = 'fb013ModeInfo';
    wrap.appendChild(title); wrap.appendChild(btns); wrap.appendChild(info);
    var acts = box.querySelector('.acts');
    if (acts && acts.parentNode === box) box.insertBefore(wrap, acts); else box.appendChild(wrap);
    ui.info = info;
    refreshInfo();
  }
  function refreshInfo() {
    if (!ui.info) return;
    var m = mode();
    for (var k in ui.buttons) ui.buttons[k].className = (k === modeName || (k === 'diag' && modeName === 'diag-opt')) ? 'on' : '';
    var extra = '';
    var w = activeWindow(); var rec = w ? findRecord(w) : null;
    if (rec && rec.state === 'ready') extra = ' · active: ' + rec.level + (rec.error ? ' (' + rec.error + ')' : '');
    else if (rec && rec.state === 'loading') extra = ' · attaching to ' + rec.level + '…';
    else if (rec && rec.state === 'failed') extra = ' · attach failed';
    if (lastError && Date.now() - errorAt < 15000) extra += ' · ERROR: ' + lastError;
    ui.info.innerHTML = '<b>' + m.label + '</b> — ' + MODE_INFO[modeName] + '<br>URL: <b>?fb013=' + modeName + '</b> · diag-opt: <b>?fb013=diag-opt</b>' + extra;
  }

  // ---- mode control ---------------------------------------------------------
  function setMode(name) {
    var n = normalize(name);
    if (!n) return false;
    modeName = n;
    try { sessionStorage.setItem(STORE, n); } catch (e) {}
    var w = activeWindow();
    if (w) {
      var rec = findRecord(w);
      if (!rec && mode().inject) inject(w, detectLevel(w) || '?');
      else if (rec && rec.state === 'ready') applyModeToWindow(w, rec, false);
    }
    refreshInfo();
    return true;
  }

  // ---- transition / lifecycle timing ----------------------------------------
  function bindCampaign() {
    try {
      var c = window.FreebuffCampaignPage && window.FreebuffCampaignPage.campaign;
      if (!c || typeof c.on !== 'function') return;
      c.on(function (ev) {
        try {
          if (ev && ev.type === 'transition' && ev.transition) {
            var t = ev.transition;
            if (t.status === 'complete') {
              var item = { at: Date.now(), from: t.from, to: t.to, status: 'complete', startedAt: t.startedAt, completedAt: t.completedAt, campaignMs: t.completedAt - t.startedAt, attempt: t.attempt };
              try { item.browserMs = item.completedAt ? Math.round(item.completedAt) : null; } catch (e) {}
              transitionHistory.push(item); if (transitionHistory.length > 20) transitionHistory.shift();
              if ((item.campaignMs || 0) > maxTransitionMs) maxTransitionMs = item.campaignMs || 0;
            } else if (t.status === 'failed') {
              transitionHistory.push({ at: Date.now(), from: t.from, to: t.to, status: 'failed', error: t.error, attempt: t.attempt });
              if (transitionHistory.length > 20) transitionHistory.shift();
            }
          }
        } catch (e) {}
      });
    } catch (e) {}
  }

  // ---- public API -----------------------------------------------------------
  function activeRecord() {
    var w = activeWindow(); var rec = w ? findRecord(w) : null;
    if (!rec) return null;
    return { level: rec.level, state: rec.state, error: rec.error, mode: rec.mode, injectedAt: rec.injectedAt, firstFrameAt: rec.firstFrameAt, bootMs: rec.firstFrameAt && rec.injectedAt ? rec.firstFrameAt - rec.injectedAt : null };
  }
  function report() {
    var wins = records.map(function (r) {
      var perfRep = null;
      try { perfRep = r.win.FreebuffPerf ? r.win.FreebuffPerf.report() : null; } catch (e) {}
      return { level: r.level, state: r.state, mode: r.mode, error: r.error, injectedAt: r.injectedAt, firstFrameAt: r.firstFrameAt, bootMs: r.firstFrameAt && r.injectedAt ? r.firstFrameAt - r.injectedAt : null, report: perfRep };
    });
    return { app: 'D.U.M.B.', assignment: 'FB-013', module: 'freebuff_campaign_page_v6', generatedAt: new Date().toISOString(), mode: mode(), transitions: transitionHistory.slice(), windows: wins };
  }
  var api = {
    version: 6,
    modes: Object.keys(MODES),
    mode: function () { return modeName; },
    setMode: setMode,
    status: function () {
      var rec = activeRecord();
      return {
        version: 6, mode: modeName, optimize: !!mode().optimize, overlay: !!mode().overlay, inject: !!mode().inject,
        active: rec, transitionHistory: transitionHistory.slice(), lastError: lastError,
        page: window.FreebuffCampaignPage && window.FreebuffCampaignPage.status ? window.FreebuffCampaignPage.status() : null
      };
    },
    active: activeRecord,
    report: report,
    runBenchmark: function (id) {
      var w = activeWindow();
      if (!w || !w.FreebuffPerfBench || !w.FreebuffPerfBench.ready) return Promise.resolve({ error: 'benchmark module is not attached to the active game window' });
      return w.FreebuffPerfBench.run(id);
    },
    runAllBenchmarks: function () {
      var w = activeWindow();
      if (!w || !w.FreebuffPerfBench || !w.FreebuffPerfBench.ready) return Promise.resolve({ error: 'benchmark module is not attached to the active game window' });
      return w.FreebuffPerfBench.runAll();
    },
    setOverlay: function (on) {
      var w = activeWindow();
      if (!w || !w.FreebuffPerf) return false;
      var v = w.FreebuffPerf.setOverlay(!!on);
      if (w.FREEBUFF_FB013) w.FREEBUFF_FB013.overlay = v;
      return v;
    },
    refreshUi: refreshInfo
  };

  // The P-key overlay toggle is installed by freebuff_perf_core_v1.js in the
  // game window and its accessible ancestor documents (B2 top page, B1 demo frame).

  // ---- start ------------------------------------------------------------------
  bindCampaign();
  buildUi();
  if (urlOverlay !== null && mode().inject) { /* runtime overlay override is applied after attach */ }
  poll();
  if (window.FreebuffCampaignPage) window.FreebuffCampaignPage.version = 6;
  window.FreebuffCampaignPageV6 = api;
  // Read-only compatibility alias so approved FB-011D tooling that inspects V5 can read V6.
  if (!window.FreebuffCampaignPageV5) window.FreebuffCampaignPageV5 = api;
  window.addEventListener('load', function () { buildUi(); refreshInfo(); });
})();
