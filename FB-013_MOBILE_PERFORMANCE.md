# D.U.M.B. — FB-013 Mobile Performance Optimization & Diagnostics

Branch: `fb-013-playtest` (never merged into `main`)
Public playtest: `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_performance_v1.html`
Target device for the final check: Ray's iPhone 15 (Safari). All measurements here were made in desktop
Chromium with mobile emulation only. **No physical iPhone or Safari measurement was performed.**

## 1. Quick start for Ray

1. Open the playtest URL on the iPhone in landscape.
2. Gate shows **FB-013 PERFORMANCE MODE** with three buttons: **BASELINE** (approved campaign, no FB-013
   code injected; the default for every normal visit), **OPTIMIZED** (same visuals + reversible B2
   rendering optimizations, no overlay), **DIAGNOSTICS** (overlay + benchmark scenarios, optimizations
   off). **DIAGNOSTICS + OPT** (overlay + optimizations) is available with `?fb013=diag-opt`; use
   DIAGNOSTICS and DIAGNOSTICS + OPT for a side-by-side comparison on the same device.
3. In developer modes: press **P** or tap the **PERF** chip (top-right) to show/hide the overlay while
   playing; **COPY REPORT** copies a JSON report. Nothing is transmitted anywhere.
4. URL modes: `?fb013=baseline|optimized|diag|diag-opt` (aliases `base`, `opt`, `diagnostics`,
   `diag-base`, `diagopt`, `diag+opt`; unknown values fall back). Mode is remembered per tab
   (`sessionStorage` key `fb013_perf_mode_v1`) so the B1->B2 transition keeps it; a URL parameter wins.
   Modes can be switched live from the gate without restarting.

## 2. Files added (additive only; no approved file modified)

| File | Purpose |
|---|---|
| `playtest_freebuff_campaign_performance_v1.html` | Launcher: v5 page + FB-013 title/note + `freebuff_campaign_page_v6.js`. Loads approved v3/v4/v5 unchanged. |
| `freebuff_campaign_page_v6.js` | Mode controller, gate UI, injection into the active game window (B1 or B2 iframe), transition timing, `FreebuffCampaignPageV6`. |
| `freebuff_perf_core_v1.js` | Engine-agnostic instrumentation, overlay, report (`FreebuffPerf`). |
| `freebuff_b2_perf_v1.js` | B2 adapter + reversible optimizations `frustumCull`, `doorFaceCache`; render/entity counters. |
| `freebuff_b1_perf_v1.js` | B1 adapter (counters only; no B1 optimization was justified). |
| `freebuff_perf_bench_v1.js` | Scenarios A, B, C, D, G (B2) and A1, B1, G (B1); idle unless called. |
| `FB-013_MOBILE_PERFORMANCE.md`, `FB-013_STANDALONE_READINESS.md` | Documentation. |

Rollback: section 17. Integration notes: section 18.

## 3. Test environment (applies to every number below)

Cloud Linux VM (shared, CPU-only), headless Chromium from Playwright with mobile emulation
(`isMobile`, `hasTouch`), viewport 844x390 CSS px, DPR 2, landscape. Local `python3 -m http.server` on
`127.0.0.1:8139` serving the `fb013-wt` worktree. Campaign: FB-013 launcher -> New Game -> B1 (Rookie) ->
transition -> B2. B2 build = approved `playtest_b2_scientist_v81_scene.html` + checkpoint bridge + agent
clock (v4) + weapon consistency (v5); Echo's V5 systems are not present. Durations: A/A1 6 s, B/B1 8 s,
C 6 s, D ~3 s after pickup + 4 shots, G 24 frames per count, F 6 cycles (37 s).

Limitations: not Safari, not iOS, not Apple silicon. The shared VM is noisy (see 5.4). Absolute FPS here
is **not** a prediction for the iPhone; only baseline/optimized ratios and workload counts are meaningful.

## 4. Baseline architecture and bottlenecks

D.U.M.B. uses **no WebGL, Canvas2D draw calls, sprites, textures or GPU pipeline** for the world. Both
levels are pure-JavaScript software renderers writing a **320x200** buffer (Classic 64) upscaled by CSS.

**B1 (`dumb_b1_v81.html`)** — raycaster, one DDA ray per column; 3,209 furniture entries, 9 doors,
1 pickup. `render()` runs only when the player moves or turns (0 renders while stationary). Walking
render ~13-15 ms (emulation); idle frames at the 60 fps rAF limit.

**B2 (`playtest_b2_scientist_v81_scene.html`)** — software 3D polygon renderer. Level split into 169
chunks (13x13 chunk square queried through the `chunks` Map around the player); `faces` holds 53,512
records; one render submits 11k-38k candidate faces. Each face is transformed by `camera()` (per-vertex
objects), clipped, projected by `screen()` (`proj = VW/(2*0.66)`, `y = VH/2 - cy*VH/z`, near plane
0.055, eye height 1.68) and rasterized per pixel by `tri()` into an `ImageData` with a depth buffer,
with flat per-face lighting (`bakeFaceLight`, dynamic loss from `unstableFixtures`/`breachFlickerState`).
Doors are rebuilt every render by `doorFaces()`. Approved layers: checkpoint bridge
(`frank_hud_v81_checkpoint_bridge.js`) wraps `render/tick/requestAction/refreshAction` and adds an
**actor pipeline** inside its closure (patient, guards, HUD weapon) drawing into the scene canvas and the
HUD canvas `frank-hud-v8` (480x144). v4/v5 add clock and firing-consistency wrappers.

**CPU profile (Chromium, standalone B2, moving):** `tri` 35%, `camera` 22.7%, `render` 11.2%,
`lightAt` 7%, `draw` 4%, GC 1.9%. **Actor pipeline inside campaign B2:** ~45% of the moving frame
(`project` 19%, `actor` 18%, anon 6%, `triangle` 2.4%); patient mesh `B2ApprovedPatientV81` = 5,422
triangles.

**Bottlenecks found:**

1. **B2 transforms/projects faces that cannot be visible.** Across 77 camera poses the baseline
   submitted **2,366,649** candidate faces; only **414,271 (17.5%)** intersect the view frustum. In the
   corridor benchmark 65.6% of submitted faces are outside the frustum; at the checkpoint view 94.4%.
   Largest removable waste.
2. **Actor pipeline (~45% of moving checkpoint frame)** is closure-private in the approved bridge
   (cannot be wrapped externally without editing an approved file). It is the dominant remaining cost
   and the reason combat shows no measured gain (9.1).
3. **Per-frame rebuild of door faces and their baked lighting** even when doors and lights are static.
4. **Per-vertex/per-triangle allocations** in the approved renderer and actor projection; GC ~2%.
5. **B1 raycaster** fixed per-column cost, event-driven; no safe external lever -> B1 not optimized.
6. **Resource observations** (section 10): B1 holds ~39 looping Web Audio sources for the level
   lifetime; no growth in the measured session; Chromium heap flat ~141 MB.

Not bottlenecks: canvas size (320x200 = 0.19 buffer px per device px at DPR 2), DPR, texture decoding
(all procedural), DOM (246-250 nodes, 7 canvases, constant).

## 5. Optimizations implemented

Both are data-level, reversible at runtime, and do not change inputs, simulation, AI, audio, assets or
the approved renderer code. Pixel output is proven identical (5.4).

### 5.1 `frustumCull` (B2) — main improvement

Wraps the scene's global `chunks.get(key)` Map method. Each face's world AABB is computed once and
cached (WeakMap); on each query the AABB is tested against the **exact approved camera frustum** (eye
1.68 m, near plane 0.055 m, horizontal half-tangent 0.66, vertical 0.5, derived from the approved
projection). At attach the adapter validates `VW===320`, `VH===200` and `proj===VW/(2*0.66)`; if any
constant differs (future build) the cull fails open (returns all faces). Non-finite camera state also
fails open. The same face objects are returned; the approved renderer still clips/projects/lights/
rasterizes them, so pixels are identical. Open doors, doorways and mirrors need no special case: the
test is exact geometry (a closed door face in front of the opening, or an open door leaf, is kept when
its bounds intersect the frustum). Stats: `FreebuffPerfB2.cullStats()`, overlay line
`faces X/Y (Z% culled)`.

### 5.2 `doorFaceCache` (B2)

Wraps `doorFaces` (cached per door `amount` signature over `levelDoors`) and `bakeFaceLight` (memoized
in a WeakMap per face keyed by a light signature: `breachFlickerState` plus `unstableFixtures[i].loss`).
Rebuilt when doors move or light changes. Small effect alone; kept because it is simple, reversible and
pixel-verified together with the cull.

### 5.3 Instrumentation (all modes except baseline)

- rAF wrapper times **all** game rAF callbacks each frame (`accWork`); `render()` wrapper times raster +
  actor work (`accRender`); a dedicated probe rAF measures the true frame interval (`dt`).
  `update = accWork - accRender`. Gaps > 500 ms (backgrounding) are counted separately and not recorded
  as frame times; hidden pages reset the probe.
- Ring buffer of 600 samples in typed arrays; `stats(n)` / `snapshot(n)` give avg, p50, p95, max, 25 ms
  spike count, last 5 spikes, last 8 frame times over the most recent n samples.
- Adapters: B2 reports faces total/submitted/cull %, chunk visits, door counts, narrative cues,
  checkpoint state; B1 reports doors, furniture, pickups, cues, patient, difficulty; canvas/HUD size.
- Audio: wraps `AudioContext` and `AudioBufferSourceNode.start/stop` — counts contexts created after
  attach and one-shot sources started/ended/active/peak. Loops/sounds created before attach are not
  counted (stated in the report).
- Heap only where `performance.memory` exists (Chromium); otherwise `available:false` and the overlay
  shows `n/a`. Display mode via `navigator.standalone` / `matchMedia(display-mode)`, else `browser`.
- Lifecycle log: `visibilitychange`, `pagehide`, `pageshow`, `resize`, `orientationchange`.
- No network code in any FB-013 file.

### 5.4 Visual preservation proof and noise control

`fb013_pixels.js`: B2 rendered from **77 camera states** (arrival lift, checkpoint, corridor, rooms,
doorways, several angles/pitches) in four configurations (baseline, cull, door cache, both) with doors
moved/opened: raw 320x200 buffers byte-identical, **77/77 states, 0 mismatches**; candidate faces
2,366,649 -> 414,271 (-82.5%). `fb013_b1pixels.js`: B1 15 poses baseline vs optimized **15/15 identical**
(6 restroom/vanity/mirror poses); baseline-vs-baseline differed at 4 poses from animation phase.

Noise control: B1 has **no optimization in either mode**, yet between runs its frame avg moved 4-12%
and p95 14-15%. Single-run differences below ~15% on frame/avg metrics are noise on this VM.

## 6. Benchmark scenarios

Run in developer modes (`?fb013=diag` = instrumented baseline; `?fb013=diag-opt` = optimized); identical
code, positions, durations in both. Console: `FreebuffCampaignPageV6.runBenchmark('C')`,
`runAllBenchmarks()` (B1 ids A1, B1, G; B2 ids A, B, C, D, G).

| ID | Scenario | Content |
|---|---|---|
| A / A1 | Stationary | Stand still 6 s in B2 arrival lift (A) or B1 spawn (A1); confirms on-demand rendering. |
| B / B1 | Corridor traversal | B2 main corridor from (1.6, 8): forward + turns 8 s; B1: walk 3.8 s, turn 0.7 s, walk 3.5 s. |
| C | Complex environment | B2 security checkpoint pose (9.0, 46.5, facing +z): doors, lights, actors, props; slow turn 6 s. |
| D | Combat | Existing checkpoint encounter: collect pistol, wait for pickup cutscene (4.1-4.3 s), aim at patient and request 4 shots via approved `requestAction()` (~3 s measure). No V5 systems used. |
| G | Synthetic workload | **Synthetic, developer-only**: 480-triangle software-raster characters at 1/2/4/8 simultaneous counts, 24 frames each, 320x200 CPU raster. Not game rendering, not proof of V5/final B2 performance. |
| E | Level transition | Real B1->B2 transition timings (7.1). |
| F | Extended session | 6 cycles walk/turn + pause/resume via `FreebuffAgentHost.pause` + checkpoint resets (8.1). |

## 7. Measurements (Chromium emulation, shared VM)

`diag` = instrumented baseline, `diag-opt` = optimized. Render/frame = render() ms averaged over all
frames; per rendered frame = average over frames where `render()` ran (count shown). Spikes = frames
> 25 ms. Faces = last-frame submitted/total (culled).

| Lvl | Scenario | Mode | Avg FPS | Frame avg | Frame p95 | Max | Spikes | Upd avg | Render/frame | Per rendered frame | Render p95 | Faces |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| B1 | A1 | diag | 57.4 | 17.42 | 41.5 | 63.2 | 44 | 1.20 | 3.23 | 25.7 (43/342) | 38.6 | - |
| B1 | A1 | diag-opt | 59.8 | 16.71 | 35.3 | 40.4 | 43 | 0.89 | 2.29 | 18.2 (45/358) | 22.3 | - |
| B1 | B1 | diag | 45.7 | 21.89 | 37.4 | 62.4 | 102 | 0.97 | 14.09 | 21.0 (245/365) | 32.1 | - |
| B1 | B1 | diag-opt | 51.9 | 19.27 | 32.1 | 50.2 | 48 | 0.82 | 12.56 | 17.7 (295/415) | 26.2 | - |
| B2 | A | diag | 60.0 | 16.67 | 17.4 | 21.4 | 0 | 1.32 | 0 | 0 renders | 0 | 11,260/11,260 (0%) |
| B2 | A | diag-opt | 60.0 | 16.66 | 17.9 | 20.6 | 0 | 1.33 | 0 | 0 renders | 0 | 6,881/11,260 (38.9%)* |
| B2 | B | diag | 54.9 | 18.22 | 41.4 | 64.3 | 45 | 1.14 | 4.87 | 23.6 (90/436) | 36.4 | 26,202/26,202 (0%) |
| B2 | B | diag-opt | 59.5 | 16.81 | 27.4 | 72.3 | 25 | 1.14 | 2.39 | 9.6 (118/475) | 20.4 | 9,011/26,202 (65.6%) |
| B2 | C | diag | 17.2 | 58.27 | 77.6 | 91.3 | 104 | 1.23 | 54.53 | 54.5 (104/104) | 73.5 | 24,527/24,527 (0%) |
| B2 | C | diag-opt | 22.0 | 45.46 | 62.9 | 85.2 | 132 | 1.25 | 41.73 | 41.7 (132/132) | 59.6 | 1,383/24,527 (94.4%) |
| B2 | D | diag | 16.0 | 62.42 | 157.4 | 180.3 | 27 | 1.53 | 55.37 | 102.5 (27/50) | 156.1 | 24,527/24,527 (0%) |
| B2 | D | diag-opt | 17.2 | 58.24 | 167.1 | 210.3 | 27 | 1.44 | 50.49 | 101.0 (27/54) | 160.2 | 11,382/24,527 (53.6%) |

* A is stationary with 0 renders; its faces line is the last rendered frame before A started.

Change (baseline -> optimized):

| Scenario | Per rendered frame | Frame avg | Frame p95 | Avg FPS |
|---|---|---|---|---|
| B1 A1 / B1 (no optimization applied — noise) | - | -4.1% / -12.0% | -14.9% / -14.2% | +4.2% / +13.6% |
| B2 B corridor | 23.6 -> 9.6 ms (**-59%**) | -7.7% | **-33.8%** | **+8.4%** |
| B2 C checkpoint | 54.5 -> 41.7 ms (**-23.5%**) | **-22.0%** | **-18.9%** | **+27.9%** |
| B2 D combat | 102.5 -> 101.0 ms (-1.5%, noise) | -6.7% (noise) | +6.2% (noise) | +7.5% |

D combat detail (both modes, identical outcome): 4 shots requested, patient HP 100 -> 40, state
dormant -> hostile, ammo [11, 30], armed, pickup 4.3 s (base) / 4.1 s (opt).

Isolated `render()` A/B (same view, `setOptimization()` toggled base->opt->base->opt, 6 renders each):

| Pose | View | Base ms | Opt ms | Change |
|---|---|---|---|---|
| (9.0, 57.0, -pi/2) | arrival looking at checkpoint, actors visible | 104.07 | 102.57 | -1.4% |
| (9.0, 46.5, 0) | checkpoint interior | 70.56 | 53.78 | -23.8% |
| (1.6, 12.0, +pi/2) | corridor | 31.99 | 17.77 | -44.5% |
| (4.5, 20.0, 0) | room | 57.98 | 38.44 | -33.7% |

Drift check at (9.0, 46.5, 0), six blocks of 10 renders: baseline 77.9/60.9/74.0/73.7/70.6/70.1 ms;
optimized 53.3/49.5/51.0/53.2/54.4/45.3 ms; no upward drift, consistent ratio.

Honest reading: C shows a clear, consistent gain (-23.5% render per frame, -22% frame avg, -19% p95,
17.2 -> 22.0 avg FPS). B drops render per frame -59% and p95 -34%, but only ~20-25% of frames render,
so frame average gain is smaller. **D combat shows no reliable gain** (actor pipeline dominates;
per-frame render -1.5% inside noise, p95 slightly worse). First A/B pose shows the limit: actor-dominated
view gains ~1%. Stationary A: 0 renders, both modes at the 60 fps rAF limit.

### 7.1 Scenario E — transition

`campaignMs` (approved manager timestamps): 3,526 ms (diag) / 3,557 ms (diag-opt); attempt 1, complete.
FB-013 instrumentation boot after B2 is ready (`bootMs` = injectedAt -> first sampled frame): 14 ms /
18 ms. Post-transition scenario A: 60.0 fps, 0 renders in both modes.

### 7.2 Scenario G — synthetic workload (not game performance)

ms per synthetic frame, 480 triangles/character, 320x200 CPU raster:

| Characters | B1 diag | B1 diag-opt | B2 diag | B2 diag-opt |
|---|---|---|---|---|
| 1 | 1.31 | 0.97 | 1.18 | 1.23 |
| 2 | 2.71 | 2.08 | 1.06 | 1.17 |
| 4 | 2.57 | 1.88 | 1.88 | 1.90 |
| 8 | 3.33 | 2.82 | 2.72 | 2.75 |

Read as: ~2.5-3.5 ms per frame for 8 extra simple animated software characters on this VM (order of
magnitude only; non-monotonic 2-vs-4 in B2 shows short-run noise). Labeled `synthetic: true` everywhere.

## 8. Resource lifecycle findings

### 8.1 Scenario F (short automated extended session)

`?fb013=diag-opt`, B2 after the real transition, 6 cycles (37.1 s): forward+strafe 2.5 s, turn+forward
2 s, pause/resume 1.2 s, `checkpointReset()` on odd cycles, 0.4 s settle, snapshot.

| Cycle | Time | DOM nodes | Canvases | Heap (Chromium) | Audio active/started | Overlays/chips | Errors |
|---|---|---|---|---|---|---|---|
| 1 | 6.1 s | 250 | 7 | 141.1 MB | 0/0 | 1/1 | 0 |
| 2 | 12.4 s | 246 | 7 | 141.1 MB | 0/0 | 1/1 | 0 |
| 3 | 18.5 s | 247 | 7 | 141.1 MB | 0/0 | 1/1 | 0 |
| 4 | 24.8 s | 246 | 7 | 141.1 MB | 0/0 | 1/1 | 0 |
| 5 | 30.9 s | 247 | 7 | 141.1 MB | 0/0 | 1/1 | 0 |
| 6 | 37.1 s | 246 | 7 | 141.1 MB | 0/0 | 1/1 | 0 |

No heap growth, no DOM/canvas accumulation, one overlay/chip, no errors. 37 s is short: the 10-minute
session belongs to the iPhone checklist.

### 8.2 Audio and lifecycle observations

- B1 (instrumented from New Game): one-shot sources started 53, ended 14, **active 39**, peak 41 —
  looping ambience/fixture sources that stay active for the whole level (approved behaviour). The B1
  window is destroyed at the B1->B2 transition, so nothing accumulates across levels. Recommendation only
  (audio is out of scope): stop loops when the level window unloads.
- B2: 1 `AudioContext` created after attach (running); one-shot sources started 8, ended 8, active 0,
  peak 2 during the D shots — gunfire/door sources open and close correctly. Dialogue clips started
  before attach are not counted.
- Loops/listeners: instrumentation is idempotent per window; after transition one overlay and one PERF
  chip exist; `renderCallsPerFrame` = 1.00 in scenario C in both modes (<=0.25 in corridor where render
  is on-demand) -> no duplicate loop; `checkpointReset()` keeps one instance. P-key listener attached
  once per window + accessible ancestors, never by the gate.
- `localStorage` after a full session: only `dumb_campaign_save_v1`, `dumb_agent_settings_v1`; FB-013
  writes only `sessionStorage` `fb013_perf_mode_v1`. Dialogue Studio IndexedDB
  (`beanboy_dialogue_studio_v1`) is never touched.

## 9. Techniques investigated and not implemented

| Idea | Decision | Reason |
|---|---|---|
| Replacing/throttling the B2 actor pipeline | Not done — integration recommendation | Closure-private in approved checkpoint bridge; cannot be wrapped without editing/duplicating approved code; V5 patient systems must not be touched. |
| Distance/off-screen animation throttling for characters | Deferred to V5 integration | Cannot separate visual animation from authoritative simulation from outside; risk to AI/attack timing. |
| Rewriting `camera()`/`screen()` for scratch objects/trig caching | Not implemented | Inside the approved scene script; no speculative rewrites of approved renderer. |
| Patching `Math` trig functions to cache | Rejected | Earlier isolated experiment: no measurable gain, global side effects. |
| Resolution scaling / dynamic resolution | Not implemented | Renderer is CPU-bound JS, not fill-rate-bound; buffer already 320x200 (0.19 buffer px/device px). Changing it would alter Classic 64 without evidence; measure on iPhone first if ever considered; never automatic. |
| Disabling lighting/shadows/blood/psychic FX; lowering mesh detail or animation rate | Rejected | Visual/gameplay compromise; forbidden. |
| Audio buffer cache-eviction changes | Not implemented | No reload/decode hotspot measured; assets procedural. |
| Service worker / manifest / native wrapper | Not implemented | Out of scope. |

## 10. Developer overlay, reports, configuration

**Overlay** (developer modes only; never loaded in baseline/optimized):

```
FB-013 DIAG · B2 · OPT              level and OPT/BASE flag
FPS 22.0 avg 22.0 · frame 45.46ms   last frame and rolling average
P95 62.9 max 85.2 · spikes 132 (25ms+)
upd 1.25 ren 41.73ms · P95 59.6     update = rAF work - render
faces 1383/24527 (94.4% culled)     B2 only
doors 25 (0 moving) · cues 0/0
canvas 320x200 <- 844x316 · dpr 2
audio 0 active/8 started · heap n/a heap shows n/a where performance.memory is unavailable (Safari)
844x390 · browser · B1 arrival elevator   viewport, display mode, zone
```

Top-right, safe-area anchored, max-width 196 px, 9 px monospace, semi-transparent, `pointer-events:none`
(never blocks sticks/taps; COPY button and PERF chip re-enable pointer events on their own boxes).
Refresh 4 Hz (250 ms). Hide/show: **P** key or the **PERF** chip; works mid-level in B1/B2 without
restart. Cost: one `performance.now()` pair per rAF callback and per render call; instrumented update
avg 0.8-1.5 ms including all game rAF work.

**Reports (nothing transmitted):** overlay **COPY REPORT** (Clipboard API, fallback textarea copy);
`FreebuffPerf.reportText()` (JSON), `FreebuffPerf.report()` (object), `FreebuffPerf.downloadReport()`
(Blob download `DUMB_FB013_<level>_diagnostics.json`, URL revoked after 4 s); campaign-level
`FreebuffCampaignPageV6.report()` (transitions, per-window boot times). Report contains `app,
assignment, generatedAt, config, device, snapshot{frames, render, entities, optimizations, canvas,
viewport, displayMode, audio, heap, counters, lifecycleTail}, benchmarks, notes, lifecycle`; frame stats
over the last 600 samples.

**Configuration / flags:** `window.FREEBUFF_FB013 = {mode, optimize, overlay, bench, level}` (also
`FreebuffPerf.config`); URL `?fb013=...`; gate buttons; runtime
`FreebuffPerfB2.setOptimization('frustumCull'|'doorFaceCache', bool)`, `FreebuffPerf.setOverlay(bool)`,
`FreebuffPerf.toggleOverlay()`, `FreebuffCampaignPageV6.setMode(name)` (applies live),
`FreebuffPerf.restore()`, `FreebuffPerfB2.restore()`.

**API for Echo integration:**
- `FreebuffPerf.attach(adapter)` — adapter hooks (all optional except `entities`): `zone(), work(),
  entities(), optimizations(), canvas(), canvasInfo(), hudCanvasInfo(), restore()`.
- `snapshot(limit)`, `stats(limit)`, `measure(ms)`, `reset()`, `beforeRender`/`afterRender` hook arrays,
  `report()`, `reportText()`, `copyReport()`, `downloadReport()`, `addNote()`, `addBenchmark()`,
  `lifecycle()`, `setOverlay()`, `overlayVisible()`, `restore()`, `config`, `ready`.
- `FreebuffPerfB2`: `ready, optimizations(), setOptimization(name,on), cullStats(), restore(), work(),
  entities()`. `FreebuffPerfBench`: `ready, level, scenarios, run(id), runAll(), results`.
- `FreebuffCampaignPageV6`: `mode(), setMode(), status(), active(), report(), runBenchmark(id),
  runAllBenchmarks(), setOverlay()`; `FreebuffCampaignPageV5` aliased to it for approved tooling.
- Load order in a game window: core -> level adapter -> bench (v6 does this automatically by polling
  `FreebuffCampaignPage.gameWindow()` and detecting level via `DUMB_GAME` / B2 path /
  `B2BriefingRuntime`). Baseline mode injects nothing.

## 11. Future V5 patient and Echo integration considerations

The approved campaign branch lacks Echo's V5 systems (autonomous patient AI/combat, advanced animation
and psychic effects, nurse escort, restrained rescue, scientist conversation/escort, hybrid boss, final
quest). FB-013 is safe around them and measured only without them:

1. **Never cull/throttle inside simulation.** `frustumCull` is a per-query render-list filter using the
   current camera; it cannot affect AI, timing, hit detection or state. When Echo's renderer replaces or
   extends the B2 scene, apply filtering at that render-list boundary — never in update/AI code.
2. **Expose the visual actor list.** The closure-private actor pipeline is now the dominant cost (~45%
   of moving checkpoint frame). Echo should expose visual actor state (position, radius, pose/mesh) so
   an adapter can skip projection for off-screen actors and skip visual animation evaluation for
   off-screen characters while the authoritative simulation continues.
3. **Reduce per-actor allocations** (per-triangle arrays in `project`/`actor`/`triangle`); measure with
   `FreebuffPerf.measure()`.
4. **Single render entry / adapter reporting**: attach extra canvases through `hudCanvasInfo`/`work` so
   the overlay and benchmarks stay meaningful.
5. **Chunk data**: geometry added to the same `chunks` map gets culling free; dynamic mesh lists should
   call the adapter's visibility test or register with the adapter.
6. **Re-baseline with V5 workloads** (many simultaneous animated patients, nurse escort cinematic,
   boss); current numbers do not cover them.
7. **Audio**: positional patient vocalizations and independently sequenced NPC dialogue fit the
   existing one-shot Web Audio pattern (counted after attach). Avoid holding unnecessary loops (B1
   already keeps 39).

## 12. Cinematic compatibility

FB-013 does not throttle, freeze or hide any animation, actor, dialogue or camera and adds no cinematic
state, because it performs no animation-level optimization. The only rendering change is exact-frustum
culling of static face data and a door/light-keyed face cache. Scripted cinematics, camera cuts,
dialogue clips and gestures run through approved code unchanged; the cull uses the same projection
constants/clip plane as the renderer and fails open when constants or camera state are invalid, so cuts
cannot expose missing geometry. Any future optimization that changes **when** characters/animations are
evaluated (throttling, LOD, off-screen skipping) must be gated by an explicit cinematic/performance
state (e.g. `FreebuffPerf.cinematic`) so scripted performances stay full quality and off-screen scripted
actions continue. Existing cinematic direction and dialogue content were not modified.

## 13. Browser limitations and known issues

| Topic | Chromium (tested) | Safari / iOS (not tested) |
|---|---|---|
| Heap | `performance.memory` available | Not exposed -> overlay/report `heap n/a` with note; use resource counters |
| Display mode | matchMedia may not match in headless -> `browser` | `navigator.standalone`/display-mode queries; verify in Home Screen mode |
| Clipboard | secure context + gesture; fallback | needs gesture + secure context; Blob download may prompt/share |
| Audio | counts sources created after attach | may suspend/interrupt on calls/background; pre-attach sounds uncounted |
| Backgrounding | headless ignores tab switches; verified with synthetic `visibilitychange` | real background/screen lock pending on device |
| Input/timing | CDP touch drags; shared VM noise | real touch latency/edge gestures/Apple CPU must be verified on device |
| Silent switch | n/a | Web Audio obeys ring/silent switch unless session configured; verify |

Known issues:
1. Actor pipeline not optimized (needs Echo integration, section 11).
2. Combat: no measured gain on this VM.
3. No Safari/physical iPhone measurement; absolute values differ on iPhone 15.
4. Timer noise: single-run changes under ~15% are noise (B1 rows and short G runs show this).
5. G is synthetic (simple generator), not V5 content.
6. Audio counters miss pre-attach sounds; Safari exposes no global active-node count.
7. B1 keeps ~39 looping audio sources (approved behaviour, recommendation only).
8. Overlay 9 px readability on iPhone unverified.
9. `?overlay=0` is parsed but only the mode's overlay flag is applied at attach (use
   `?fb013=optimized` for no overlay).
10. F evidence is 37 s automated; 10-minute physical session pending.
11. Real iOS backgrounding/audio interruption unverified.
12. `doorFaceCache` keys on door amounts, `breachFlickerState` and `unstableFixtures[i].loss`; extend or
    disable it if a future build adds other dynamic lighting inputs.

## 14. Regression and acceptance verification (Chromium mobile emulation)

All probes are in `test-tools/` (not part of the repository). Optimized = `?fb013=optimized`;
FB-013 probes = `?fb013=diag-opt` unless noted.

| Probe | Result |
|---|---|
| `fb013_verify1.js` — gate UI, baseline injects nothing, diag-opt attach B1+B2, overlay lines, P toggle, approved clock/consistency intact, 7-state pixel identity | **14/14 pass** |
| `fb013_pixels.js` — 77 B2 camera states, baseline vs cull vs door cache vs both, byte-for-byte | **77 states, 0 mismatches** |
| `fb013_b1pixels.js` — 15 B1 poses baseline vs optimized (incl. 6 restroom/mirror poses) | **15/15 identical** (baseline-vs-baseline differed at 4 poses from animation phase) |
| `fb013_shots.js` (adapted FB-011D shots probe, optimized) — pickup, 10 shots wall/empty/patient, muzzle flash + recoil + audio each shot, single-round accounting, 5 hits defeat patient, reload presentation/audio, firing after reload | **64/64 pass** |
| `fb013_weapon.js` (adapted FB-011D weapon probe, optimized) — launcher, transition, unarmed arrival, pickup, armed HUD, touch firing audio/muzzle/recoil, pause/resume firing, movement+look touch, reload, post-reload firing | **48/48 pass** |
| `probe011a_b1.js` (optimized) — B1 start unarmed, file clerk/research assistant/security officer dialogues (audio + subtitles), pause during dialogue, attack blocked during pause, door interaction animation, punch after pause, restroom restriction | **23/23 pass** |
| `probe011b_enc.js` (optimized, `close`) — patient exits elevator autonomously, proximity activation, stay-close discharges, rupture/collapse/corpse, damage values, encounter unlocks elevator progression, health pickup | **7/7 pass** |
| `probe011b_enc.js` (optimized, `SCENARIO=look_away_final`) — looking away during final buildup (facing dot < -0.9) does not suspend encounter; rupture/collapse complete | **4/4 pass** |
| `probe011b_obj.js` (optimized) — keypad discovery -> Access B2, Post-it code step completion, notifications, repeated interactions, B1->B2 transition, objective save/restore | **56/56 pass** |
| `probe011b_b2.js` (optimized) — B2 entry, checkpoint/soldier flow, scientist briefing runs to completion, objective updates, checkpoints and Continue | **30/30 pass** |
| `probe011b_rookie.js` (optimized) — minimap/fog-of-war/discovery, settings in B1 + transfer/persistence, elevator gating, single transition, B1 window unloaded, B2 arrival, stat transfer, Continue restores B2, map discovery restores, Agent interface | **40/40 pass** |
| `probe011b_vet.js` (optimized) — Veteran selection, no map DOM/engine/data, PAUSE button, objectives, rotation warning, controls after transition, Veteran save/Continue | **20/20 pass** |
| `fb013_regress.js` (diag-opt, local) | **27/27 pass** |
| `fb013_regress.js` (live public URL) | **27/27 pass** |
| `fb013_extended.js` (diag-opt) — Scenario F | 6 cycles, 0 errors (8.1) |

`fb013_regress.js` checks: B1/B2 touch move+look sticks work with the overlay attached; overlay
readout is click-through; B1 attack button reachable; portrait and back refits canvas/HUD in B1 and B2;
live switch to baseline hides overlay/shows chip and disables optimizations; switch back restores;
B2 transition recorded with `campaignMs`; active B2 window tracked with boot time; single overlay/chip
and both optimizations active; lifecycle handler logs hidden/visible (synthetic events) and frames
resume with no catch-up spike (frame max < 400 ms); pause freezes position and resume restores it;
approved checkpoint bridge/FB-011D view intact; runtime disable/re-enable of both optimizations;
`checkpointReset` keeps one instrumentation instance; report export parses with genuine snapshot and
benchmark list; `downloadReport()` triggers; localStorage only approved `dumb_*` keys; only FB-013
sessionStorage key; live baseline switch; no page errors.

### 14.1 Public deployment verification (after Pages switch to `fb-013-playtest` `/`)

- `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_performance_v1.html` -> 200.
- `freebuff_perf_core_v1.js`, `freebuff_b2_perf_v1.js`, `freebuff_b1_perf_v1.js`,
  `freebuff_perf_bench_v1.js`, `freebuff_campaign_page_v6.js`, `FB-013_STANDALONE_READINESS.md` -> 200;
  public core byte-identical to the tested local file.
- Existing public playtests `playtest_freebuff_campaign_v1..v5.html` -> 200; `/DUMB/dialogue-studio/` ->
  200. GitHub tree comparison against `fb-012-studio`: 669 files identical, 0 changed, 0 removed; only
  FB-013 additive files are new (studio and all approved pages byte-identical).
- Live `fb013_regress.js` against the public URL (`?fb013=diag-opt`, real transition, waits, reports)
  -> 27/27 pass.

### 14.2 Acceptance list (assignment section 20)

Status: **Verified** = executed and passed in Chromium mobile emulation during FB-013; **Partly** =
partly verified, remainder needs the iPhone; **Not performed** = needs device work (section 15).

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | Baseline launches | Verified | `fb013_verify1` (baseline injects nothing, no errors) |
| 2 | Optimized launches | Verified | `fb013_verify1` (diag-opt), `fb013_shots`, `fb013_weapon` on `?fb013=optimized` |
| 3 | Equivalent baseline/optimized scenarios | Verified | `fb013_bench_diag.json` / `fb013_bench_diagopt.json`, same scenario code |
| 4 | Metrics genuinely measured | Verified | measured sources; heap `n/a` when unavailable; report/overlay checks |
| 5 | Overlay works | Verified | `fb013_verify1` (visible, measured lines); `fb013_regress` (report/copy/download) |
| 6 | Overlay disabled in normal gameplay | Verified | baseline injects no FB-013 code; optimized has no overlay |
| 7 | Overlay does not interfere with touch controls | Verified (emu) | `fb013_regress` sticks with overlay; `pointer-events:none`; device pending |
| 8 | B1 movement and look | Verified | `fb013_regress` (touch sticks), `probe011a_b1` |
| 9 | B1 NPC interactions | Verified | `probe011a_b1` (3 NPC dialogues) |
| 10 | B1 punch and interaction animations | Verified | `probe011a_b1` |
| 11 | Bathroom mirror correct | Verified | `fb013_b1pixels` 6 restroom/vanity/mirror poses identical; B1 unoptimized |
| 12 | Keypad/Post-it progression | Verified | `probe011b_obj` |
| 13 | B1 patient encounter timing | Verified | `probe011b_enc` close 7/7 |
| 14 | Encounter works when Frank looks away | Verified | `probe011b_enc` look_away_final 4/4 |
| 15 | B1 elevator transition | Verified | `fb013_verify1`, bench runs, `fb013_weapon`, public regress |
| 16 | B2 initializes | Verified | all B2 probes; boot 14-18 ms |
| 17 | B2 movement and look | Verified | `fb013_regress`, `fb013_weapon` |
| 18 | Pistol pickup | Verified | `fb013_shots`, `fb013_weapon` |
| 19 | Every successful discharge shows approved firing effects | Verified | `fb013_shots` 10/10 flash+recoil+audio |
| 20 | Firing effects when hitting or missing | Verified | `fb013_shots` wall/empty/patient shots |
| 21 | Reload animation | Verified | `fb013_shots`, `fb013_weapon` |
| 22 | Existing combat behaviour preserved | Verified | `fb013_shots` (20 HP/hit, 5 hits defeat, ammo), `fb013_weapon` |
| 23 | Scientist briefing functional | Verified | `probe011b_b2` (completion, objective updates, no replay) |
| 24 | Rookie minimap functional | Verified | `probe011b_rookie` 40/40 |
| 25 | Veteran free of minimap features | Verified | `probe011b_vet` 20/20 |
| 26 | Door discovery correct | Verified | `probe011b_rookie` (B1 rooms discovered, B2 discovery restored) |
| 27 | Objective progression correct | Verified | `probe011b_obj` 56/56, `probe011b_b2` |
| 28 | Pause freezes gameplay | Verified | `fb013_regress`, `probe011a_b1`, `fb013_weapon` |
| 29 | Resume restores gameplay | Verified | same |
| 30 | Settings persistent | Verified | `probe011b_rookie`, `probe011b_vet`; `dumb_agent_settings_v1` untouched |
| 31 | Checkpoint saving | Verified | `probe011b_rookie`, `fb013_shots`, `fb013_weapon` |
| 32 | Checkpoint restoration | Verified | `probe011b_obj`, `probe011b_rookie`/`vet`, `fb013_regress` (`checkpointReset`), F cycles |
| 33 | Repeated transitions no duplicate loops | Verified | single instrumentation/overlay/chip; `renderCallsPerFrame` 1.00 in C; F stable |
| 34 | Extended sessions no unexplained accumulation | Partly | 37 s F flat heap/nodes/canvases; 10-min physical pending |
| 35 | Backgrounding and recovery | Partly | lifecycle handler + no catch-up spike with synthetic visibility; real iOS pending |
| 36 | Rotation does not break controls | Verified (emu) | `fb013_regress` portrait/back B1+B2; `probe011b_vet` rotation warning; device pending |
| 37 | No visible geometry disappears | Verified | 77-state byte-identical B2 pixels; exact frustum |
| 38 | No approved visual effects lost | Verified | pixel tests; `fb013_shots` flash/recoil; blood/psychic FX not in approved B2 build (V5 absent) |
| 39 | Audio playback correct | Verified (emu) | dialogue audio `probe011a_b1`; gunfire/reload `fb013_shots`/`fb013_weapon`; iOS interruption pending |
| 40 | Existing public playtests accessible | Verified | v1-v5 HTTP 200 (14.1) |
| 41 | Dialogue Recording Studio accessible | Verified | `/DUMB/dialogue-studio/` 200, byte-identical to fb-012-studio |
| 42 | Studio storage namespaces untouched | Verified | tree comparison (0 changed); no FB-013 access to studio IndexedDB |
| 43 | Optimizations can be disabled/rolled back | Verified | `fb013_regress` (live disable/re-enable, baseline switch); rollback section 17 |
| 44 | Benchmark results documented with conditions | Verified | sections 3, 6, 7 |
| 45 | Physical-device requirements identified | Verified | section 15 |
| 46 | Rendering/HUD respond to viewport changes | Verified (emu) | `fb013_regress` B1+B2 portrait/landscape; device pending |
| 47 | No hardcoded browser toolbar dependencies | Verified | `100dvh`, `env(safe-area-inset-*)`, live innerWidth/innerHeight (readiness doc section 1) |
| 48 | Safe-area handling investigated | Verified | `FB-013_STANDALONE_READINESS.md` section 4; overlay anchored |
| 49 | Future standalone compatibility assessed | Verified | `FB-013_STANDALONE_READINESS.md` |
| 50 | PWA and native wrapper limitations documented | Verified | `FB-013_STANDALONE_READINESS.md` sections 9-11 |

The approved FB-011D/FB-012 evidence is preserved; the probes above were re-run in optimized mode for
FB-013.

## 15. Physical iPhone playtest checklist (Ray's iPhone 15) — not yet performed

**A. Launch and modes**
1. Open the playtest URL in Safari (landscape); confirm the gate shows FB-013 PERFORMANCE MODE with
   BASELINE / OPTIMIZED / DIAGNOSTICS and no errors.
2. Default (no parameter): start New Game. Confirm no overlay, no PERF chip, no benchmark UI in play.
3. Back on the gate select OPTIMIZED; New Game or Continue; play B1 and B2: same visuals as baseline
   (compare doorways, doors, mirrors, checkpoint, actors).

**B. Overlay and diagnostics (`?fb013=diag-opt` or DIAGNOSTICS + OPT)**
4. Overlay readable at arm's length; does not cover sticks, use/attack buttons, minimap (Rookie), pause
   button or objective text.
5. Tap PERF chip to hide/show; toggles without restart; sticks/buttons still respond with overlay shown.
6. Lines show real values: FPS, P95, faces culled, canvas 320x200, dpr 3, viewport, display mode, heap
   `n/a`, audio counters.
7. Tap COPY REPORT and paste into Notes to confirm JSON; optionally `FreebuffPerf.downloadReport()` via
   a Mac.
8. Run `FreebuffCampaignPageV6.runAllBenchmarks()` in DIAGNOSTICS and again in DIAGNOSTICS + OPT
   (`?fb013=diag-opt`), send both reports; or play B/C/D 1-2 min in both modes and note overlay values.

**C. Performance comparison (same route, both modes)**
9. Arrival lift + checkpoint view (looking at checkpoint from corridor): note FPS/frame avg in
   OPTIMIZED vs BASELINE (DIAGNOSTICS vs DIAGNOSTICS + OPT).
10. Corridor (B2 corridor, B1 halls) 30 s each.
11. Combat at checkpoint: pickup, fire at patient, reload; compare.
12. B1->B2 transition: time it; no error panel; B2 runs at normal frame rate.

**D. Gameplay regression (BASELINE and OPTIMIZED)**
13. Touch move/look, punch, interactions; file clerk / research assistant / security officer dialogue
    and subtitles; punch and use animations.
14. Bathroom mirror; keypad and Post-it progression.
15. B1 patient encounter timing and behaviour when looking away.
16. Elevator -> B2: arrival, checkpoint, pistol pickup, shots (muzzle flash, recoil, audio), reload,
    patient damage/defeat, scientist briefing, environmental effects.
17. Rookie minimap/fog-of-war; Veteran mode (no minimap); Agent interface pause; settings persist after
    reload; save/Continue; checkpoint restore.
18. Audio: dialogue, gunfire, reload, ambience; voice/music unchanged.

**E. Device conditions**
19. Rotate to portrait mid-level and back: controls and canvas re-fit; no stuck sticks.
20. Background (Home/another app) 30 s and return: no time jump, audio recovers, controls work; repeat
    with screen lock/unlock.
21. Call/Siri interruption: audio recovers after.
22. One continuous 10+ minute session with pauses, resumes, checkpoints: heap n/a, overlay/DOM stable,
    frame pacing stable, no Safari reload/memory warning.
23. Safe areas in landscape: no critical control under Dynamic Island, rounded corners, Home indicator;
    no accidental system gesture dragging the look stick near edges.
24. Optional: previous playtests (`/DUMB/playtest_freebuff_campaign_v5.html`) and `/DUMB/dialogue-studio/`
    still open.

## 16. Deployment

Branch `fb-013-playtest` created from `fb-012-studio`. GitHub Pages source switched to
`fb-013-playtest` `/` (legacy) after the branch contained all previously required public files; see the
delivery report for SHAs and checks.

## 17. Rollback

1. **No-deployment:** use the launcher without parameters (default BASELINE) or select BASELINE; the v5
   URL does not reference FB-013; with `?fb013=baseline` no FB-013 module is injected into any game
   window.
2. **Runtime:** `FreebuffCampaignPageV6.setMode('baseline')`, or
   `FreebuffPerfB2.setOptimization('frustumCull'|'doorFaceCache', false)`;
   `FreebuffPerf.restore()` / `FreebuffPerfB2.restore()` remove hooks, overlay and listeners.
3. **Deployment:** set GitHub Pages source back to `fb-012-studio` `/` in repository Settings -> Pages.
4. **Git:** delete `fb-013-playtest` (never merged into `main`); no approved file needs reverting.

## 18. Handover summary for Echo

- Copy `freebuff_perf_core_v1.js`, `freebuff_b2_perf_v1.js`, `freebuff_b1_perf_v1.js`,
  `freebuff_perf_bench_v1.js`, `freebuff_campaign_page_v6.js`,
  `playtest_freebuff_campaign_performance_v1.html`; no approved file edits.
- After merging V5 systems: confirm `FreebuffPerfB2.ready`, `optimizations()` both true, culling counts
  in `cullStats()`, bench D (checkpoint unchanged) plus a new V5 scenario; run byte comparisons on
  several poses including cinematics.
- If the B2 scene constants change, `projOk` fails open (no culling) — check
  `FreebuffPerfB2.optimizations()` / `cullStats()` after any renderer change.
- Keep `frustumCull` at the render-list boundary; add actor-level visual optimization only with
  explicit cinematic/simulation separation (sections 11-12).

*End of FB-013_MOBILE_PERFORMANCE.md*
