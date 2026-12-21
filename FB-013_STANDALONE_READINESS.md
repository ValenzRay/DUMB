# D.U.M.B. — FB-013 Standalone Application Readiness Assessment

Assignment: FB-013 (Mobile Performance Optimization, Diagnostics & Standalone Application Readiness V1)
Branch: `fb-013-playtest`
Target device: Ray's iPhone 15 (iOS Safari, landscape)
Status: assessment only. No PWA manifest, service worker, offline cache, orientation lock or native wrapper was added in FB-013.

This document records what already supports a future standalone D.U.M.B. application (Stage A: Home
Screen PWA; Stage B: native wrapper such as Capacitor) and what does not. Everything below was checked
by reading the approved source files and by testing in desktop Chromium with mobile emulation
(844x390, DPR 2, touch). **Nothing in this document was verified on a physical iPhone.** Items that need
Ray's device are listed in section 13.

---

## 1. Current viewport architecture

### 1.1 Launcher pages (Gate + stage + game frame)

| Aspect | Current implementation |
|---|---|
| Viewport meta | `width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover` |
| Launcher height | `#gate { position:fixed; inset:0; height:100dvh; ... }` in `playtest_freebuff_campaign_v3.html` and the FB-013 copy |
| Safe areas | `env(safe-area-inset-top/right/bottom/left, 0px)` used in the gate, error panel and stage CSS; `max(48px, env(safe-area-inset-top))` style paddings |
| Game window | The active level runs inside an `<iframe>` in the stage layer; the B1 level itself embeds `dumb_b1_v81.html` in a further iframe (`playtest_b1_demo_v1.html`) |
| Sizing of game canvas | Both game pages compute layout from live `window.innerWidth` / `window.innerHeight` and their own `resize` / orientation handlers; no Safari toolbar height is hardcoded |
| Dynamic toolbar | `100dvh` follows the browser toolbar; the game canvas is a fixed 320x200 software buffer that is CSS-scaled and centred, so it re-fits when the visual viewport changes (verified by resizing the viewport in tests: canvas and controls refit in portrait and back in landscape) |
| FB-013 overlay | `position:fixed; top:max(4px, env(safe-area-inset-top)); right:max(4px, env(safe-area-inset-right)); pointer-events:none` (the COPY button and the PERF chip re-enable pointer events only on their own boxes) |

The viewport architecture is already compatible with a standalone display mode: nothing depends on the
presence or the size of Safari chrome. The only browser-toolbar-sensitive rule is `100dvh` in the
launcher (which is the intended, portable behaviour).

### 1.2 Rendering resolution and DPR

- Scene canvas `#screen` is **320x200** (Classic 64 buffer, `imageSmoothingEnabled` upscaled by CSS).
- At 844x390 CSS and DPR 2 the canvas buffer occupies 0.379 buffer px per CSS px and 0.19 buffer px per
  device px. The game therefore renders *far* below device pixel resolution; DPR changes do not change
  the render workload.
- HUD canvas `frank-hud-v8` is 480x144 buffer rendered at 709x265 CSS px.
- Consequence: the frame cost is **JavaScript CPU** (software rasterization into a 320x200 buffer),
  not GPU fill rate. Higher DPR, larger viewports or standalone mode do not increase the raster work.

---

## 2. Browser-specific dependencies

| Dependency | Where | Standalone impact |
|---|---|---|
| `navigator.standalone` / `matchMedia('(display-mode: ...)')` | Only `freebuff_perf_core_v1.js` (diagnostics display-mode line) | None; guarded with try/catch, reports `browser` when unknown |
| `performance.memory` | Only diagnostics; guarded; reports "unavailable" in Safari | None |
| `navigator.clipboard.writeText` | Diagnostics COPY REPORT; falls back to `execCommand('copy')` and the report is always available through `FreebuffPerf.reportText()` / `downloadReport()` | None; both need a user gesture, which the COPY button provides |
| `sessionStorage` | FB-013 mode key `fb013_perf_mode_v1` only | Diagnostics only; never in normal play |
| `localStorage` | Approved game save (`dumb_campaign_save_v1`) and settings (`dumb_agent_settings_v1`) | See section 8 |
| IndexedDB | Bean Boy Studios Dialogue Recording Studio (`beanboy_dialogue_studio_v1`) | Not used by gameplay; untouched |
| Web Audio API | All game audio | See section 5 and 12 (interruptions) |
| `visualViewport` | Not used by the game; read by diagnostics only | None |
| Fullscreen API | Not used | See section 4 |
| Screen Orientation API | Not used to lock orientation; B1 reads orientation for layout | See section 4 |

No external network dependency, CDN, font, analytics or absolute URL is introduced by FB-013. The FB-013
modules are loaded from the same relative directory as the launcher (`new URL(file, location.href)`).

---

## 3. Fullscreen and landscape considerations

- The game is designed for landscape and currently relies on the user holding the phone in landscape
  and on Safari's normal chrome reduction (the page already uses safe-area insets and `viewport-fit=cover`).
- No forced orientation lock and no `requestFullscreen()` workaround was added (out of scope and
  unreliable on iPhone).
- On iPhone, **Stage A (PWA)**: a Home Screen web app launched from the icon opens without Safari
  chrome. On iOS 15+ a manifest with `"display": "standalone"` (and legacy `apple-mobile-web-app-capable`)
  gives a full-screen window. iOS does not honour `orientation: "landscape"` locking for web apps in
  all versions; the system rotates unless the user has rotation lock. A landscape-first layout in
  portrait (or a "rotate your device" overlay) must be designed in FB-014/PWA work.
- On iPhone, **Stage B (native wrapper)**: Capacitor gives control of orientation
  (`@capacitor/screen-orientation`), the status bar (`@capacitor/status-bar`) and fullscreen without
  browser chrome.
- iOS cannot remove the Home indicator or system gesture region; `env(safe-area-inset-*)` is the only
  supported way to keep UI clear of them. Gesture regions stay system-controlled in both stages.

---

## 4. Safe-area and touch control considerations

Observed in the approved pages:

- Launcher/gate/error panel: safe-area padding on all four sides.
- B2 scene page: safe-area insets in device CSS; `touch-action:none` for the joysticks and
  `touch-action:manipulation` for buttons; no browser-gesture dependency; controls are DOM elements
  inside the game viewport.
- B1 page: same pattern (`touch-action:none` sticks, `manipulation` buttons, safe-area insets).
- FB-013 overlay: anchored to the top-right safe area, `pointer-events:none` on the readout. The COPY
  button and the small PERF chip are the only interactive overlay parts and sit inside the safe area.
  Overlay does not cover the joystick areas (bottom left/right), the minimap (top left in Rookie) or
  the objective strip.
- Tested in emulation (see `FB-013_MOBILE_PERFORMANCE.md`, regression section): with the overlay
  visible, both touch sticks still move/turn Frank in B1 and B2, and the B1 use/attack button stays
  reachable. Portrait/landscape viewport changes re-fit the canvas and keep controls usable.
- **Not verified on device:** notch / Dynamic Island overlap in landscape, rounded corners, Home
  indicator proximity of the B2 reload/inventory buttons, and iOS system swipe gestures near the screen
  edges while dragging the look stick. These are physical iPhone checklist items (section 13).

Design guidance for future work (not done in FB-013):

- Keep the full-bleed canvas behind safe areas, but keep interactive HUD inside
  `env(safe-area-inset-*)`. The B2 HUD is a canvas (`frank-hud-v8`) drawn inside the page; its drawn
  indicators already avoid the top strip, but its button row should be checked against the Home
  indicator on device.
- Future overlays and menus should use the same `env()` anchors as the FB-013 overlay, never fixed
  pixel offsets.

---

## 5. Application lifecycle compatibility

### 5.1 What exists today

- Each level runs its own `requestAnimationFrame` loop inside its own iframe. Approved layers
  (`freebuff_b2_agent_clock_v1.js`, `freebuff_b2_weapon_consistency_v1.js`, the checkpoint bridge) wrap
  these loops.
- Existing lifecycle handling:
  - Audio contexts are created on user gesture (New Game / tap), which satisfies iOS autoplay rules.
  - Backgrounding/foregrounding: the approved agent clock layer and the B2 loop guard against large
    elapsed time; FB-013 measured no catch-up spike in emulation but could not exercise a real iOS
    suspend/resume (see limits below).
  - Pause is owned by the approved Agent host (`FreebuffAgentHost.pause.pause()/resume()`).
  - Checkpoint save/restore is owned by the approved checkpoint bridge (`checkpointStatus`,
    `checkpointReset`, `checkpointJump`), and campaign saves use `localStorage`
    (`dumb_campaign_save_v1`).
- FB-013 adds a single diagnostics lifecycle log (`FreebuffPerf.lifecycle()`) that records
  `visibilitychange`, `pagehide`, `pageshow`, `resize`, `orientationchange` in each game window. It
  does not implement gameplay lifecycle logic.

### 5.2 Gaps for standalone

| Event | Current behaviour | Recommended for PWA / Capacitor |
|---|---|---|
| App launch from Home Screen icon | No manifest yet → Safari opens the URL with chrome | Add manifest (`display: standalone`, `start_url`, `orientation: landscape`, icons). Decide whether the icon launches the gate page or directly the latest campaign page |
| Backgrounding / screen lock | Browser suspends rAF; audio may be interrupted; existing clock wrappers ride over pauses | Add one central lifecycle module that pauses the active loop, suspends the AudioContext, and on resume re-arms with a clamped delta. Capacitor: subscribe to `App.appStateChange` (`@capacitor/app`) and forward the same events |
| Audio interruption (call, Siri, other app) | Safari pauses/suspends the context; game does not explicitly resume on `statechange` | Add a context resume handler on user gesture / `interruptionend` (iOS 17 exposes `AudioContext` interruption events in some versions; verify on device) |
| Unexpected termination | Autosave exists at checkpoints via `localStorage`; relaunch shows Continue | Same storage in PWA. In Capacitor, WebView `localStorage` normally persists, but an app reinstall wipes it — see section 7 |
| App update | GitHub Pages serves new files; browser cache may hold old JS | Versioned script URLs or a small cache-busting query; Capacitor bundles assets locally and updates via app releases |

Centralising these in one "app lifecycle" module is recommended for the standalone assignment. FB-013
did not implement it (explicitly excluded).

---

## 6. Asset-loading portability

Current state (reviewed, not modified):

- All game visuals are **generated procedurally in JavaScript** (faces, textures, lighting, actors,
  audio synthesis / generated buffers). There are no external image, model or audio file URLs to
  rewrite for offline use.
- Scripts are loaded by relative path from the same directory:
  `freebuff_campaign_page_v3.js`, `freebuff_b2_agent_clock_v1.js`,
  `freebuff_b2_weapon_consistency_v1.js`, `freebuff_campaign_page_v6.js`, the level pages, the HUD
  scripts and the FB-013 modules. `loadScriptInto()` in v6 uses `new URL(file, location.href)`, which
  is origin-relative and works unchanged when the whole folder is bundled in a Capacitor `www/` folder
  or served from a PWA cache.
- The B2 dialogue recordings from FB-012 are embedded/decoded as generated Web Audio buffers in the
  approved build (no absolute URLs found in the campaign pages).
- No `fetch()` calls to external origins exist in the campaign chain.

Portability notes:

- Keep loading everything by **relative path**; do not introduce absolute `https://valenzray.github.io/...`
  URLs in future modules.
- A future PWA needs a service worker precache list of the launcher, the level pages, the approved
  scripts and the FB-013 modules. Because everything is static and relative, this is a plain list.
- Versioned asset packages: add a build step that stamps the precache cache name with a version
  (e.g. `dumb-v1-<date>`) so updates replace old caches atomically.
- Shared resource caching: audio buffers and level data are regenerated per level today; a future
  shared asset cache should live outside the level closures so it survives transitions (FB-013 did not
  change this; the lifecycle counters in FB-013 can measure any future cache through `FreebuffPerf`).

---

## 7. Save and settings portability

Current storage:

| Data | Store | Key |
|---|---|---|
| Campaign save / checkpoint / Continue | `localStorage` | `dumb_campaign_save_v1` |
| Agent settings (difficulty, settings) | `localStorage` | `dumb_agent_settings_v1` |
| Dialogue Recording Studio projects | IndexedDB | `beanboy_dialogue_studio_v1` (studio only) |
| FB-013 diagnostics mode | `sessionStorage` | `fb013_perf_mode_v1` (diagnostics only, never written in baseline) |

FB-013 did **not** migrate, reset, modify or add any persistent storage. Regression test confirmed that
after a full B1 -> B2 session the only `localStorage` keys are the two approved `dumb_*` namespaces,
and that FB-013's only client-side key is the session-scoped mode.

Known portability limitations (documented, not solved):

- **PWA (Stage A):** a Home Screen web app on iOS has historically had a separate storage partition
  from Safari. Saves made in Safari may not appear in the Home Screen app and vice versa; Apple's
  behaviour has changed across iOS versions (iOS 11.3+ isolated web app storage; later versions changed
  for some cases). Treat existing Safari saves as **not automatically transferable** to the PWA. A
  future assignment should provide an explicit export/import (JSON text) if players must move saves.
- **Capacitor (Stage B):** the app uses a WKWebView with its own storage, separate from Safari.
  `localStorage` inside the wrapper persists across launches and updates but is deleted on app
  uninstall. For durable progress, migrate `dumb_campaign_save_v1` / `dumb_agent_settings_v1` to a
  Capacitor storage plugin (e.g. `@capacitor/preferences`) behind the same key names, or provide
  export/import.
- **Do not** rely on `localStorage` surviving iOS storage pressure; a future change can move saves to
  IndexedDB plus export.
- The Dialogue Studio IndexedDB namespace must stay in ordinary Safari (it is a production tool, not
  part of the game app). Do not bundle or migrate it with the standalone game.

---

## 8. Future offline gameplay considerations

- All game content is procedural JS, so an offline PWA needs only static file caching. Estimated
  precache is the campaign directory's HTML/JS (no external media files were added in FB-013).
- `localStorage` saves work offline unchanged.
- Audio: all audio is synthesized at runtime; offline needs no media cache beyond the JS.
- Service worker lifecycle on iOS: registration requires a secure origin (GitHub Pages provides HTTPS);
  the worker may be evicted by iOS after weeks of non-use, so the app must work from network when the
  cache is gone.
- Offline update strategy: precache-first for versioned assets, network-first for the HTML entry points
  (or prompt-to-refresh), so Ray's playtests get fixes without clearing site data.
- FB-013 did not add a service worker, manifest or offline cache (explicit scope exclusion).

---

## 9. PWA implementation recommendations (Stage A, future assignment)

1. **Manifest** in the campaign directory (served from the performance/campaign page directory):
   `name: "D.U.M.B."`, `short_name: "D.U.M.B."`, `display: "standalone"`, `orientation: "landscape"`,
   `start_url: "./playtest_freebuff_campaign_v5.html"` (or the final campaign entry), `scope: "./"`,
   `background_color`/`theme_color` matching the Classic 64 palette, and 192/512 px icons plus a
   180 px `apple-touch-icon` (opaque, not transparent, on iOS).
2. **iOS meta tags** in the entry HTML: `apple-mobile-web-app-capable=yes`,
   `apple-mobile-web-app-status-bar-style=black-translucent` (so the game draws behind the status bar
   area with `viewport-fit=cover` and safe-area padding), `apple-mobile-web-app-title`.
3. **Service worker** with precache list of the static files; cache version stamped per deployment;
   `skipWaiting` + reload prompt; no runtime fetch from third parties.
4. **Orientation strategy**: iOS does not reliably lock orientation for standalone web apps. Either
   design a portrait-compatible rotate prompt or accept rotation; do not use unsupported fullscreen or
   orientation hacks.
5. **Storage notice**: if saves must move from Safari to the Home Screen app, add export/import.
6. **Diagnostics**: keep FB-013's modes available through the URL (`?fb013=diag`) for playtests; ensure
   the overlay remains off in normal installs.
7. **Acceptance**: complete section 13 on a physical iPhone in standalone mode before approval.

---

## 10. Native wrapper recommendations (Stage B, future assignment — Capacitor)

1. Wrap the existing static campaign directory as the Capacitor `www` folder; no code rewrite is
   required for the script chain (all relative URLs).
2. Plugins: `@capacitor/app` (lifecycle/back button events), `@capacitor/screen-orientation`
   (landscape lock), `@capacitor/status-bar` (immersive), `@capacitor/preferences` (durable saves),
   optionally `@capacitor/haptics` later.
3. Feed wrapper lifecycle events into one lifecycle module shared with the PWA path (section 5.2).
4. Safe areas: WKWebView in Capacitor still reports `env(safe-area-inset-*)`; keep the same CSS.
5. Audio: same Web Audio code; add resume-on-interruption handling because WKWebView follows iOS audio
   session rules.
6. App Store distribution requires the usual Apple review; procedural content and no external network
   calls make offline review straightforward. This is out of FB-013 scope.
7. Keep the web build and wrapper build on the same commit so Ray's iPhone Safari playtest and the
   wrapped app cannot diverge.

---

## 11. Known iOS restrictions (to plan around)

| Area | Restriction | Consequence |
|---|---|---|
| Home Screen web app | No Safari chrome, but iOS controls status bar style and may rotate | Landscape lock needs Stage B or a UI prompt in Stage A |
| Storage | Home Screen web app and Capacitor have storage separate from Safari | Saves are not automatically shared; export/import or wrapper storage plugin needed |
| Fullscreen API | iOS Safari does not support element fullscreen on iPhone | Do not rely on `requestFullscreen()`; standalone display mode is the supported route |
| Audio | AudioContext needs a user gesture; calls/Siri/background can interrupt; silent switch behaviour for Web Audio depends on audio session | Add interruption/resume handling in the standalone assignment; verify volume/silent-switch behaviour on device |
| Background | rAF stops when hidden; timers throttled; audio may stop | Lifecycle module must clamp deltas (existing clock wrappers already protect gameplay; verify on device) |
| Memory | No `performance.memory`; WKWebView kills pages under memory pressure; canvas total limits exist | FB-013 uses resource counters and extended-session tests instead of heap numbers on Safari; keep canvases small (already 320x200 + 480x144 HUD) |
| Dynamic Island / safe areas | System-controlled, not removable | Use `env(safe-area-inset-*)`; verify controls in landscape on device |
| `100dvh` | Supported in iOS 15.4+ | Used in launcher; fallback `inset:0` present |
| Service worker | Supported in Home Screen web apps; may be evicted | App must tolerate missing cache |
| Clipboard | Requires user gesture and secure context | COPY button provides the gesture; download fallback exists |

---

## 12. Summary: compatible systems vs obstacles

| System | State | Note |
|---|---|---|
| Relative script loading / static assets | Compatible | No external URLs or file assets |
| Viewport meta + safe-area CSS | Compatible | Launcher, B2, B1 already use `viewport-fit=cover` and `env()` |
| Touch controls (DOM joysticks/buttons) | Compatible | Verified in emulation; device check pending |
| Audio via Web Audio after gesture | Compatible | Add interruption/resume in standalone assignment |
| Save/settings via localStorage | Works in each environment | Not shared across Safari / PWA / wrapper — needs export or plugin |
| FB-013 diagnostics/overlay | Compatible | Safe-area anchored, pointer-events none on readout, no browser-specific requirement |
| Manifest / service worker / offline cache | Not present | Intentionally deferred to Stage A |
| Orientation lock | Not implemented | Needs Stage A UI strategy or Stage B plugin |
| Central lifecycle bridge | Not present | Existing clock/pause layers work; unify for standalone |
| Dialogue studio | Untouched | Stays in Safari; do not bundle into the game app |
| Forced fullscreen / browser chrome removal | Not attempted | Home Screen web app or native wrapper is the only supported route |

---

## 13. Recommended future standalone acceptance tests (physical iPhone)

**Stage A (PWA) — run on Ray's iPhone 15:**
1. Add to Home Screen from the campaign URL; icon, name and splash colour are correct.
2. Launch from the icon: no Safari chrome, landscape layout fills the display, safe areas respected
   (no control under the Dynamic Island, rounded corners or Home indicator).
3. Opening cinematic, gate, New Game, B1 and B2 play; performance overlay (`?fb013=diag`) is off by
   default and readable when opened.
4. Save in the app, close it from the app switcher, relaunch: Continue restores the checkpoint.
5. Compare a save made in ordinary Safari: confirm whether it appears in the Home Screen app (expected:
   no) and record the result for the save-portability decision.
6. Background during B2 (Home button / another app), wait 30 s, return: no time jump, audio recovers,
   controls work.
7. Lock the screen mid-level, unlock: same.
8. Rotate the phone to portrait: record behaviour (expected: iOS rotates; decide prompt vs layout).
9. Turn on Airplane Mode after first load: relaunch and play offline; record whether the service worker
   cache served the app.
10. Extended 10-minute session: no crash, no Safari "reload" banner, memory counters from the
    overlay stable, frame pacing stable.
11. Audio: check in-call/Siri interruption recovery; check silent switch behaviour.
12. Update: deploy a new build, relaunch, confirm the new version is served and saves are intact.

**Stage B (Capacitor wrapper) — when available:**
1. Cold launch to gate in landscape without status-bar overlap.
2. Same save/Continue, background/foreground, screen-lock and audio-interruption tests as Stage A.
3. App update (reinstall over existing install): saves and settings survive.
4. Back button / home gesture behaviour while paused.
5. Offline launch (airplane mode): fully playable.
