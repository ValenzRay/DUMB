# FB-016B · D.U.M.B. iOS Options Stability, Approved Title Typography and Options Redesign — delivery report

Status — Delivered for Ray's physical iPhone acceptance testing on isolated branch `fb-016b-playtest` (created from the FB-016A branch `fb-016a-playtest` tip `8cb35b9`; **not merged to main**; `main`, `fb-016-playtest`, `fb-016a-playtest` and all earlier playtest branches are unchanged). Release identifier: **`fb016.1.2`** (previous: `fb016.1.1`). Commit identifier: tip of `fb-016b-playtest` at delivery.

- Playtest page: `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb016b_v1.html`
- PWA installation URL (unchanged identity, unchanged scope `/DUMB/pwa/`): `https://valenzray.github.io/DUMB/pwa/`
- Historical entry points kept: `playtest_freebuff_campaign_fb016a_v1.html`, `playtest_freebuff_campaign_pwa_v1.html`, `playtest_b1_demo_v1.html`, `playtest_b1_demo_fb016a_v1.html` (no FB-016A file was modified; release `fb016.1.1` stays in `pwa/releases.json` with its original hashes).

**The redesigned Options interface remains subject to Ray and Echo's visual approval. The iOS stability correction remains subject to Ray's physical-device acceptance testing.** Nothing in this report is a claim of physical iPhone verification.

---

## 1. Summary of implemented corrections

1. **iOS Options idle crash — background work removed.** While OPTIONS was open, the approved title screen kept running a 60 fps canvas repaint loop behind the overlay, kept the hidden B1 scene frame (`dumb_b1_v81.html`) loaded and its game render loop + FB-015 audio tick/poll running, kept the title AudioContext running, and retained the startup `<video>` element. FB-016B makes the title renderer event-driven (no loop on the title, menu or difficulty screens; repaint only on a visible state change and on the PRESS START blink), pauses all title painting and suspends the title AudioContext while OPTIONS is open or the page is hidden, and loads the B1 scene frame on demand only after a difficulty is chosen. Options itself uses only static CSS (no animated background) and no timers.
2. **Approved title menu typography restored.** The FB-016A menu lettering cut its letter cells at mis-measured atlas offsets (clipping strokes and pulling in neighbour fragments) and mixed two different approved renderings (title/heading vs. the shorter, lighter option-button sprite). FB-016B builds the menu from the approved title lettering at its native 18 px height and exact cells, with G/N/O/M/W supplied as measured rasterised tiles drawn in the same cap rows, stroke geometry, palette and shadow.
3. **Options redesign.** The green administration-terminal presentation is replaced by a D.U.M.B.-period interface: gunmetal/charcoal panels with brushed-steel texture, red accents, condensed uppercase display type, metal buttons, recessed progress bars, large touch targets (≥ 44 px, ≥ 40 px on short landscape), landscape-first layout, safe-area padding and working scroll. All categories, submenus, actions and storage keys are unchanged.
4. **Player-facing developer diagnostics removed.** Release label/display mode/service-worker/manifest lines and the header release/INSTALLED APP banner are gone from the player UI; the release identifier appears only in ABOUT as `Release fb016.1.2`; developer diagnostics remain available only in the existing dev modes.
5. **Release `fb016.1.2`** published on the isolated branch; the installed `fb016.1.1` PWA can update through GAME UPDATES with saves, settings and achievements preserved.

Nothing in gameplay, levels, characters, cinematics, enemy behaviour, combat, narrative, HUD, campaign logic, checkpoints, backup format, update mechanism, service worker, PWA boot or manifest was changed. No new dependency, no new storage key, no architectural change.

---

## 2. Root-cause analysis — Options menu idle crash

### 2.1 Confirmed findings (measured)

Confirmed on the FB-016A baseline in the desktop cloud Chromium (runtime probe before the correction, `window.requestAnimationFrame` counter per second, `document.getAnimations`/DOM counts, heap sampling):

| # | Confirmed background activity while OPTIONS was open on the title menu | Evidence |
|---|---|---|
| C1 | The title front-end canvas was repainted continuously at ~60 fps behind the OPTIONS overlay (`draw()` unconditionally re-queued `requestAnimationFrame` in every state, including `menu`) | rAF probe: +61 calls/s on the demo frame with Options open, heap flat 74.3 → 74.7 MB over 30 s |
| C2 | The hidden B1 scene frame (`<iframe id="game" src="dumb_b1_v81.html" hidden>`) was loaded eagerly at the title screen and kept rendering its own 60 fps loop | +61 rAF/s on the hidden game frame while Options was open |
| C3 | The same hidden B1 frame received the FB-015 audio manager injection at the title screen (`tick` 70 ms interval + `hookPoll` 180 ms interval retained on the hidden frame) | FB-015 manager object present on the hidden frame; interval callbacks observed |
| C4 | The title AudioContext (oscillators + looping noise buffer) kept running while OPTIONS was open | AudioContext state `running` while Options open |
| C5 | The approved startup `<video id="film">` element (MP4 in memory, blob URL kept in `clips`) stayed attached and retained after the startup film ended | element + `clips.startup` retained for the session lifetime |
| C6 | The Options panel itself was static (no timer while idle except the dev-only diagnostics panel which is created only in `?fb016=diag`/`?fb016=selftest`), and the FB-015 page scan (250 ms) / page-v7 scan (100 ms, up to 6 min) are parent-page timers that were already present before FB-016A | Source inspection + timer census |

The FB-016A panel contained no page reload, no auto-timeout and no accumulating event listeners on OPTIONS entry/exit (10-cycle test: DOM node count constant 212 → 212, one panel, one style element).

### 2.2 What was changed because of these findings

- **Title renderer is event-driven** (`playtest_b1_demo_fb016b_v1.html`): a single `paint(now)` draws the current still screen. The title only schedules a `setTimeout` for the next PRESS START blink toggle (0.7 s on / 0.5 s off, identical to the approved `t % 1.2 < 0.7` pattern). Menu and difficulty screens are drawn once on entry and once per selection/save-state change. `requestAnimationFrame` runs only during the approved 4.15 s elevator opening.
- **OPTIONS pauses the title front-end** (`freebuff_campaign_page_fb016b_v1.js` → `fb016a-pause` / `fb016a-resume` messages): no repaint, no blink timer, title AudioContext suspended (resumed on close). The front-end also self-pauses when the document becomes hidden (`visibilitychange`) and while Options is open.
- **B1 scene frame loaded on demand**: `#game` has no `src` at the title screen. It is set to `dumb_b1_v81.html` only when a difficulty is chosen (`choose()` → `fb016a-game-load`); the campaign launcher then attaches its `api.prepare` hook (re-armed by that message) before preparation, exactly as before. `dumb_b1_v81.html` and every gameplay script are byte-identical to the baseline.
- **No timers, loops, animated backgrounds or filters in the new OPTIONS UI**; the panel DOM is created once and reused; the panel has no intervals. The dev-only diagnostics panel refresh timer still exists only in dev modes while that panel is open.

### 2.3 Hypotheses and unresolved limitations (not proven)

- **H1 (hypothesis, not proven):** the reset to POWER ON on Ray's iPhone 15 was an iOS WebKit process termination (jetsam/memory pressure or a WebKit page failure) while the WebView of the standalone PWA was executing continuous rendering: two simultaneous 60 fps canvas painters (title canvas + hidden B1 canvas with its own rAF and a WebGL/canvas scene), the startup `<video>` retained in memory (the embedded startup MP4 + blob URL) and a running AudioContext, with OPTIONS static on top. The observed "reset to POWER ON" is exactly what a WebKit content-process reload of the installed PWA produces (the page restarts at the POWER ON gate) and matches Safari reporting a repeated page failure. The FB-016A code had **no** path that navigates or reloads on its own while OPTIONS is idle (`location.reload/replace` exist only in the explicit update/worker-update and keyboard-reload paths).
- **H2 (hypothesis):** the hidden B1 frame's retained GPU resources (canvas layers / textures) in the standalone WebView increased memory pressure further on iOS; these are no longer created at the title screen.
- **H3 (hypothesis):** iOS WebKit itself may throttle or suspend rAF in background tabs; this was not measured on a physical device.
- **Unresolved:** the exact crash trigger cannot be reproduced off the physical iPhone. Desktop Chromium does not reproduce the reset (heap stayed flat in the FB-016A probe even with the loops running). The correction removes all confirmed unnecessary background execution and retention at the title/OPTIONS screen, but **only Ray's physical iPhone retest can confirm that the crash is gone.**

---

## 3. Approved title menu typography

### 3.1 Baseline and cause

- Approved baseline: `playtest_b1_demo_v1.html` (glyph atlases `start`, `heading`, `rookie`, `veteran` at 18 px; no font file — the lettering is pixel art).
- FB-016A `GLYPHS` table cut each menu letter from the wrong atlas column: e.g. `A` at x=59 w=8 instead of 61..68, `T` at 52..59 instead of 53..59, `C` heading 33..39, `I` 62..68, `U` 96..103, `P` 3..9, `E` 17..23. The cut cells therefore included clipped stroke halves and fragments of neighbouring letters (the FB-016A "NEW GAME" visually rendered as "NEU GAME", "CONTINUE GAME" had broken stems).
- FB-016A also mixed two approved renderings: letters from the title/heading lettering (`start`/`heading`, pixel-identical shared glyphs) and G, N, O from the option-button sprite (`rookie`/`veteran`), which is a shorter, lighter 8-row rendering. M and W exist in no approved atlas and had been synthesised in the FB-016A build with a taller shape that did not match the cap rows.
- No CSS scaling, filter or device-pixel-ratio handling is involved: the canvas is a fixed 320×200 bitmap with `image-rendering: pixelated`.

### 3.2 Correction

- Canonical lettering = the approved title/heading rendering (`start` + `heading`), cut at exact cells, native 18 px, composed at integer pixel positions on the unchanged 320×200 canvas:
  `A` start 61 w8 · `C` heading 33 w7 · `E` start 17 w7 · `I` heading 62 w7 · `P` start 3 w7 · `S` start 45 w7 · `T` start 53 w7 · `U` heading 96 w8.
- `G`, `N`, `O` (absent from the title/heading rendering) and `M`, `W` (absent from every approved sprite) are pre-rasterised tiles (`glyphG/N/O/M/W`, 8/8/8/10/10 px wide, 18 px high) built by `.fb016b_work/build_glyphs.py` from 1-px skeletons in the measured cap rows 5..13 and given the approved title-glyph treatment: 2-px stem (light RGB 223,220,209 + mid RGB 84,82,79), 1-px bars, 1-px RGB 10,10,10 drop shadow. They are embedded as data URIs; no font, no font fallback, no runtime scaling.
- Menu layout is the approved spacing: PRESS START anchor y=153; menu rows 24 px apart at y=131, 155, 179, centred at x=160; selection underline uses the difficulty screen's `#bdbbb1` 50×1 px rule; CONTINUE GAME keeps the approved disabled treatment (40 % opacity, no underline, not clickable) when no valid save exists.
- PRESS START screen, logo, elevator artwork, startup sequence, difficulty screen and opening animation use the unchanged approved code and assets.

### 3.3 Evidence (workspace screenshots, 852×393 landscape @2x device pixels, 1704×786)

| Before (FB-016A) | After (FB-016B) |
|---|---|
| `fb016b_screenshots/06_fb016a_before_title_menu_852x393.png` — "NEU GAME", uneven CONTINUE GAME | `fb016b_screenshots/02_fb016b_title_menu_continue_enabled.png` |
| `fb016a_screenshots/03_fb016a_title_menu_continue_enabled.png` (624×390) | `fb016b_screenshots/03_fb016b_title_menu_continue_disabled.png` |
| `fb016a_screenshots/01_original_approved_press_start.png` | `fb016b_screenshots/01_fb016b_press_start.png` (PRESS START unchanged) |
| — | `fb016b_screenshots/05_fb016b_difficulty_screen.png` (unchanged difficulty screen) |

Automated check: selftest T5 verifies the 13 glyph sources, composite sizes (NEW GAME 63 px, CONTINUE GAME 98 px, OPTIONS 52 px, all 18 px high) and that the composites contain approved light pixels (RGB 223,220,209) with only a small antialias remainder (bright non-palette pixels ≤ 50 % of light pixels; measured 32/159, 67/229, 46/111).

---

## 4. Options redesign (`freebuff_fb016b_ui_v1.js`)

Kept: the approved hierarchy — **GAME SETTINGS · SAVE MANAGEMENT · DOWNLOAD MANAGEMENT · GAME UPDATES · ABOUT · BACK** (BACK TO TITLE) — every view, every action, the confirm dialog flow, every storage key (`dumb_agent_settings_v1`, `freebuff_map_prefs_v1`, backup/update stores) and the exported API shape (`FreebuffFB016BUI`: open, close, show, back, refresh, closeNow, `_render`, `_els`, `_diag`).

Presentation changes:

- **Palette / surface:** dark charcoal → gunmetal gradient card with a thin steel frame and double shadow; static brushed-steel texture (two repeating CSS gradients); 2 px red divider under the header; header = red lamp + **D.U.M.B.** wordmark + amber breadcrumb (`OPTIONS › GAME SETTINGS`) + steel BACK button (`◂ BACK TO TITLE` on the main screen, `◂ BACK` in submenus). Background overlay is a static radial vignette. No animation, no filter, no canvas, no timer.
- **Typography:** condensed uppercase display face for headers, rows, buttons and category labels (`'Arial Narrow','Helvetica Neue',Impact,'Franklin Gothic Medium',Haettenschweiler,sans-serif` — Impact is present on iOS/macOS; fallbacks are system faces) and the existing monospace stack for values, descriptions and status lines. Labels are short; the long explanatory paragraphs of FB-016A were reduced to one-line notes.
- **Main screen:** full-width metal rows with a red arrow marker, large condensed label and a one-line muted caption; hover/focus highlights the row with a red left edge; pressed state inverts. BACK is a darker red-edged row captioned `RETURN TO TITLE MENU`.
- **Rows and controls:** label + amber value + 38 px-high custom slider (red fill in a recessed dark groove, gunmetal thumb; `--f` fill variable set from the value, `::-webkit-slider-runnable-track`/`-webkit-slider-thumb` plus `-moz-` fallbacks); toggles show ON as a lit red button and OFF as gunmetal; the minimap size segment and all buttons use 44 px minimum height (40 px on short landscape), 2 px radius, top highlight, bottom shadow, pressed inset and disabled dimmed with no pointer/tap action.
- **Section headers:** condensed uppercase with a red-to-transparent rule; rows separated by hairline dividers instead of boxed cards.
- **Messages:** slim status strip with a coloured left edge and small text (ok = pale olive, warn = amber, bad = red); concise wording (e.g. "Offline content is ready. All files were downloaded and verified.").
- **Progress bars:** recessed groove with a red striped fill (amber for partial/incomplete).
- **Confirm dialog:** same steel plate with a red top bar, condensed title, light red primary button.
- **Scrolling:** the body is the only scroll container (`overflow-y:auto; overscroll-behavior:contain; touch-action:pan-y`), max card width 860 px; GAME SETTINGS content (760 px) scrolls inside a 702 px-tall body at 1024×768 desktop and inside a 393 px-tall landscape phone; measured `scrollWidth === clientWidth` in every view (no horizontal overflow).
- **Landscape / safe areas:** overlay padding uses `env(safe-area-inset-*)`; a short-landscape media query compacts header, rows and buttons; the layout is landscape-first and remains usable in portrait (card centred, scrolls).
- **Screenshots (workspace, 852×393 @2x):** `10_fb016b_options_main.png`, `11/12_fb016b_options_game_settings_top|bottom.png`, `13_..._save.png`, `14_..._download.png`, `15_..._updates.png`, `16_..._about.png`, `17_..._confirm.png`; before: `07_fb016a_before_options_main_852x393.png`.

Deviations from the FB-016A UI (all presentational, none functional):

- DOM element ids are `fb016b*` (the FB-016A `fb016a*` ids remain in the untouched FB-016A module); the global is `window.FreebuffFB016BUI`.
- The header no longer shows the release/display-mode banner; the release identifier appears only in ABOUT and GAME UPDATES ("Installed release: fb016.1.2").
- The ABOUT credits line keeps only the recorded studio/product credit ("Credits: Bean Boy Studios — D.U.M.B. (Deep Underground Military Base)."); the "no further personnel credits" developer sentence was dropped because it is developer-facing text.
- The dev diagnostics button and note are only **created** in dev modes (`?fb016=diag` / `?fb016=selftest`).
- The installation guidance block is labelled INSTALL and its texts are shortened; the behaviour is unchanged.

---

## 5. Player-facing developer diagnostics

Removed from the player interface: the `RELEASE … · INSTALLED APP / PWA WINDOW / BROWSER` header tag, the `Installed release · Display mode · Service worker · Manifest current` line, the `OPEN DIAGNOSTICS` button and the developer-mode note in ABOUT, and the "deep hash check passed" developer wording. The storage line keeps the plain "(browser estimate)" qualifier; it is a player-facing estimate note, not a diagnostic.

Retained for developers: `?fb016=diag` / `?fb016=selftest` modes (`FB.dev`), the existing `freebuff_fb014_devtools_v1.js` / `FB.diagnostics` snapshot, and `FreebuffFB016BUI._diag.show()/hide()` with the same JSON snapshot panel (styled to match), and the `freebuff_fb016a_test_v1.js` module for the historical FB-016A entry. Technical failure reasons stay in error messages where they help (e.g. "Download failed (quota)…", "IMPORT FAILED: <reason>").

---

## 6. Files

Added (5 code + 1 document):
- `playtest_freebuff_campaign_fb016b_v1.html` — FB-016B entry (same script set as FB-016A with the FB-016B launcher/UI/test; overlay boxes restyled to the gunmetal/red direction; same overlay ids and wiring).
- `freebuff_campaign_page_fb016b_v1.js` — FB-016A launcher + Options pause/resume + on-demand B1 frame hook re-arming (`fb016a-game-load`).
- `freebuff_fb016b_ui_v1.js` — redesigned Options module.
- `playtest_b1_demo_fb016b_v1.html` — title front-end: approved typography, three-option menu, event-driven renderer, pause/resume, on-demand B1 frame, `#title` quick entry. Built from the approved `playtest_b1_demo_v1.html` by `.fb016b_work/build_demo.py`.
- `freebuff_fb016b_test_v1.js` — FB-016B self-test (15 tests, `?fb016=selftest`).
- `FB-016B_STABILITY_TYPOGRAPHY_OPTIONS.md` — this report.

Modified:
- `tools/fb016_generate_inventory.js` — entry → FB-016B, FB-016B shell extras + campaign seed (FB-016A entries kept).
- `pwa/releases.json` — release `fb016.1.2` added (139 assets: 37 shell / 102 campaign; 25,323,312 bytes), `current: fb016.1.2`; `fb016.1.0` and `fb016.1.1` preserved unchanged.
- `FREEBUFF_REPORT.md` — FB-016B section prepended.

Not modified: `pwa/index.html`, `pwa/sw.js` (`fb016-sw-1.0.1`, unchanged — `releases.json` is network-first so update detection works without a worker change), `pwa/manifest.webmanifest`, every FB-016A / FB-016 / FB-015 / FB-014 / FB-013 / FB-011 / B1 / B2 / asset file (byte-identical).

---

## 7. Verification performed

All checks were run in the desktop cloud Chromium against the local server (HTTP on 127.0.0.1:3002 through the signed-in preview host), with touch/mobile viewport emulation via CDP device metrics (852×393, DPR 2) for layout and screenshots. No physical iPhone was available; no real iOS Safari/WebKit engine was used; audio was not audible.

### 7.1 Automated self-test (`?fb016=selftest`, entry `playtest_freebuff_campaign_fb016b_v1.html`) — 15 / 15 PASS

| # | Test | Result |
|---|---|---|
| T1 | Entry launches the FB-016B title front-end first | PASS |
| T2 | No management panel / recovery / error overlay at launch | PASS |
| T3 | POWER ON gate first, then title | PASS |
| T4 | Menu markup hidden until PRESS START; B1 frame not preloaded (no `src`) | PASS |
| T5 | Menu lettering: 13 glyph sources (approved cells + 5 rasterised tiles), sizes 63/98/52 × 18, approved palette | PASS |
| T6 | Title is a safe point for the FB-016 controller | PASS |
| T7 | Backup export → validate → in-place restore, no reload, checkpoint consistent | PASS (3,712-byte backup, checkpoint restored) |
| T8 | Invalid backup rejected, progress untouched | PASS |
| T9 | OPTIONS opens, title front-end paused (no repaint/timer behind it), views switch, closes back to the same menu | PASS (paused at frame 2, resumed at frame 3) |
| T10 | 6 GAME SETTINGS range rows bound to the existing settings store | PASS |
| T11 | Rookie map preferences use `freebuff_map_prefs_v1` | PASS |
| T12 | Recovery overlay wiring for Continue failures | PASS |
| T13 | No player-facing diagnostics; release only in ABOUT; dev diagnostics only in dev modes | PASS |
| T14 | Idle: no loop or timer on the menu (frames stable over 1.1 s) | PASS |
| T15 | 10 consecutive OPTIONS open/close cycles, no reload, DOM nodes 212 → 212, one panel/style | PASS |

### 7.2 Idle monitoring (Options open, title front-end paused; `Performance.getMetrics` + front-end counters)

**Main Options screen — 305 s continuous idle**

| t | JS heap (MB) | DOM nodes | JS listeners | Documents | Layout / style recalcs | Title frames | Timer/rAF active | AudioContext |
|---|---|---|---|---|---|---|---|---|
| 0 s | 8.56 | 209 | 199 | 3 | 0 / 0 | 7 | none | suspended |
| 55 s | 9.67 | 209 | 199 | 3 | 0 / 0 | 7 | none | suspended |
| 110 s | 8.92 | 209 | 199 | 3 | 0 / 0 | 7 | none | suspended |
| 165 s | 9.61 | 209 | 199 | 3 | 0 / 0 | 7 | none | suspended |
| 220 s | 9.77 | 209 | 199 | 3 | 0 / 0 | 7 | none | suspended |
| 275 s | 9.81 | 209 | 199 | 3 | 0 / 0 | 7 | none | suspended |
| 305 s | 9.87 | 209 | 199 | 3 | 0 / 0 | 7 | none | suspended |

`#game` frame: no `src`, not loaded. No canvas repaint (frame counter constant 7), no layout or style recalculation at all during the idle window.

**GAME SETTINGS submenu — 300 s continuous idle** (same conditions; body scrollable 760 px content in 702 px viewport, no horizontal overflow)

| t | JS heap (MB) | DOM nodes | JS listeners | Layout / style recalcs | Title frames | Timer/rAF active | AudioContext |
|---|---|---|---|---|---|---|---|
| 0 s | 11.14 | 209 | 218 | 0 / 0 | 7 | none | suspended |
| 55 s | 11.75 | 209 | 218 | 0 / 0 | 7 | none | suspended |
| 110 s | 11.01 | 209 | 212 | 0 / 0 | 7 | none | suspended |
| 165 s | 11.61 | 209 | 212 | 0 / 0 | 7 | none | suspended |
| 220 s | 11.68 | 209 | 212 | 0 / 0 | 7 | none | suspended |
| 275 s | 11.93 | 209 | 212 | 0 / 0 | 7 | none | suspended |
| 300 s | 11.98 | 209 | 212 | 0 / 0 | 7 | none | suspended |

Heap varies by ±1 MB (normal GC/allocation noise, no trend); node, listener and document counts are constant; no frames are produced. Raw samples: `.fb016b_work/idle_main.jsonl`, `.fb016b_work/idle_sub.jsonl` (workspace).

### 7.3 Background / resume logic (simulated with `visibilitychange`)

- Menu → hidden: front-end paused, AudioContext suspended, no frames. Hidden → visible: resumed, menu repainted, AudioContext running.
- Options open → hidden → visible: front-end remains paused (overlay still open). Options closed: resumed, menu repainted (frame 10 → 11), save still valid.
- This exercises the app's own visibility handling; real OS backgrounding/locking was **not** testable here.

### 7.4 Interaction / regression checks (normal mode, no query string)

- Startup: POWER ON gate → approved startup film → title; PRESS START blink; PRESS START click → menu with NEW GAME / CONTINUE GAME / OPTIONS; CONTINUE GAME disabled state (40 % alpha) when no valid save.
- NEW GAME with an existing save → overwrite confirm overlay (restyled) → READY/confirm → difficulty screen → ROOKIE AGENT → elevator opening animation → intro film (SKIP INTRO) → **B1 live** (mode `b1`, HUD, Agent Interface, objectives v3, save adapter, `b1-arrival` checkpoint; 16 s after choosing the difficulty, B1 frame loaded on demand, campaign hook attached at 2 s).
- `returnToMainMenu()` → quick title (`#title`): menu shown directly with no startup replay, CONTINUE enabled, B1 frame not loaded; CONTINUE GAME → B1 restored (`D.U.M.B. // B1 — TAP TO CONTINUE` → live gameplay with the restored checkpoint and approved dialogue).
- OPTIONS via the real menu button: opens, pauses the title front-end; breadcrumb (`OPTIONS › …`) and back labels change per view; BACK in a submenu returns to the main list; BACK TO TITLE closes the panel, resumes the front-end, title menu still in the same document.
- Slider: MASTER VOLUME 65 → settings store `audio.master = 0.65`, readout `65%`, fill `--f: 65%`, message "Setting saved: MASTER VOLUME."; restored to 100 %.
- Confirm dialog: RESTORE DEFAULTS → dialog → CANCEL → message "Restore defaults cancelled — settings are unchanged."
- FB-016A before-capture run: the historical `playtest_freebuff_campaign_fb016a_v1.html` entry still starts, reaches the title, opens its green OPTIONS panel and shows the diagnostic line (historical entry preserved).
- Layout at 852×393 (mobile emulation, DPR 2): all Options views, confirm dialog and overlays; 1024×768 desktop: same.

### 7.5 Release / update path

- `pwa/releases.json`: `current: fb016.1.2`, entry `playtest_freebuff_campaign_fb016b_v1.html`, 139 assets, hashes verified with `--check` (`CHECK OK`); `fb016.1.1` entry and assets unchanged.
- The update mechanism is unchanged: the installed `fb016.1.1` PWA compares its active release with the network-first manifest (`fb016.1.1` → `fb016.1.2`), GAME UPDATES → CHECK FOR UPDATES → DOWNLOAD UPDATE (stages into a separate cache, verified) → INSTALL VERIFIED UPDATE (restart into `fb016.1.2`, previous release kept as rollback, saves/settings/achievements preserved).
- Not executed here: a real installed-PWA update cycle (`/pwa/` scope needs the installed app; service worker behaviour was verified for FB-016/FB-016A and its code is unchanged).

---

## 8. Acceptance criteria

| Criterion | Result | Evidence |
|---|---|---|
| Root cause investigated (loops, memory, listeners, timers, DOM, canvas, SW, WebKit, retained resources) | PASS (analysis) | §2.1 confirmed findings C1–C6 |
| Options leaves no background rendering/processing active | PASS (desktop) | §7.2: 0 frames, 0 layouts, paused, audio suspended |
| Idle ≥ 5 min on main Options screen | PASS (desktop) | 305 s, §7.2 |
| Idle ≥ 5 min within a representative submenu | PASS (desktop) | 300 s GAME SETTINGS, §7.2 |
| ≥ 10 consecutive Options entry/exit cycles | PASS | T15 (plus T9) |
| No unexpected reloads / return to POWER ON | PASS (desktop) | no reload in T15; T9/T15 same document |
| No progressive resource accumulation (available tools) | PASS (desktop) | heap flat ±1 MB, nodes/listeners constant |
| Correct behaviour after backgrounding and resuming | PARTIAL | `visibilitychange` simulation PASS (§7.3); real iOS backgrounding untested |
| No loss of save data / settings | PASS (desktop) | save valid after cycles/import/slider; §7.4 |
| Physical iPhone 15 crash resolved | **REQUIRES PHYSICAL DEVICE TEST** | cannot be tested here |
| Title typography restored to approved baseline (appearance, glyphs, alignment, spacing, stroke, position) | PASS (visual comparison + T5) | §3; screenshots 06 vs 02/03; PRESS START/difficulty unchanged |
| CONTINUE GAME enabled/disabled states preserved | PASS | screenshots 02/03; T9/T13 supply path |
| Options categories / BACK TO TITLE / functions preserved | PASS | T9, T10, T7/T8, §7.4 |
| Redesign consistent across main and submenus; controls not clipped; scrolling works | PASS (desktop + emulated mobile viewport) | screenshots 10–17; scroll metrics §4, §7.2 |
| Player-facing diagnostics removed; dev diagnostics kept; clean release id in ABOUT | PASS | T13; dev button present only in dev mode |
| Backup export/import round trip through the UI | PASS (controller + UI path; file-dialog automation not exercised here) | T7/T8; QA path identical to FB-016A §8 |
| Offline download/repair, update detection/installation | NOT RE-RUN here (unchanged code); release manifest verified | §7.5; FB-016/FB-016A reports |
| Deployed files match the committed release | pending publish verification | §10 |
| Historical entry points remain available | PASS (live check after publish) | §10 |

---

## 9. Known limitations

- **No physical iPhone:** the crash correction, tactile sizing and iOS Safari rendering (including the condensed font stack and custom range sliders on WebKit) are unverified on hardware. Impact is present on iOS; where it is missing the fallback faces are used.
- The crash root cause is evidence-based but not reproduced: the exact iOS trigger remains a hypothesis (§2.3).
- Background/resume was exercised with a simulated `visibilitychange`, not a real OS background.
- B2 gameplay/transition was not re-run in FB-016B (no B2-related code changed); FB-016A's B2 results stand.
- The installed-PWA update from `fb016.1.1` to `fb016.1.2` and offline downloads inside `/pwa/` scope were not executed in this environment (unchanged infrastructure; the manifest was validated).
- Screenshots are delivered in the chat workspace (`fb016b_screenshots/`), not committed to the branch (the connected GitHub app file API in the sandbox is text-only), as in FB-016A.
- The main-scene timers of the untouched approved scripts (FB-015 250 ms page scan, page-v7 100 ms scan up to 6 min) still exist in the launcher page; they are unrelated to the Options screen and were intentionally not modified.

---

## 10. Publishing and update instructions

- Branch: `fb-016b-playtest` (from `fb-016a-playtest` @ `8cb35b9`). Release: `fb016.1.2`. `main` untouched; no merge to main; no force-push.
- GitHub Pages source switched to `fb-016b-playtest` (as for FB-016A); verify `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb016b_v1.html`, `.../fb016a...` and `.../pwa/` after the build.

**Updating the installed PWA (keeps saves, settings and achievements):**
1. Open the installed **D.U.M.B.** app from the Home Screen (online).
2. Title menu → **OPTIONS** → **GAME UPDATES** → **CHECK FOR UPDATES** — `Update fb016.1.2 is available` (or already `DOWNLOAD UPDATE`).
3. **DOWNLOAD UPDATE** — downloads and verifies the 139 files of `fb016.1.2` into a separate cache; `fb016.1.1` stays active.
4. **INSTALL VERIFIED UPDATE** → confirm **INSTALL VERIFIED UPDATE** — the app restarts into `fb016.1.2`; the previous release is kept as a rollback copy.
5. Verify ABOUT shows `Release fb016.1.2`, and that CONTINUE GAME and settings are intact.
- Offline content note: `fb016.1.2` adds 4 shell files and 1 campaign file (the FB-016B front-end); DOWNLOAD MANAGEMENT may offer **REPAIR MISSING FILES** after the update — run it once for offline use.

---

## 11. Physical iPhone retest checklist (Ray)

1. **Options idle crash (primary):** open the updated installed app (`fb016.1.2`), enter OPTIONS, leave the main screen untouched for **10 minutes** — it must stay on OPTIONS (no reset to POWER ON, no Safari page-failure). Repeat with **GAME SETTINGS** open for 10 minutes. Repeat 10 quick open/close cycles (BACK TO TITLE → OPTIONS). Repeat after locking the phone for 5 minutes and resuming, and after switching apps and returning.
2. **Idle with audio:** enter OPTIONS from the title menu (audio on) and confirm the title ambience stops while OPTIONS is open and resumes on close.
3. **Title typography:** title menu NEW GAME / CONTINUE GAME / OPTIONS are evenly rasterised, evenly stroked, centred on the elevator doors, with no clipped or missing strokes; CONTINUE GAME dims when there is no save and is not tappable; disabled state clears after finishing NEW GAME or importing a backup.
4. **Unchanged approved screens:** startup sequence, PRESS START blink, elevator opening, intro film/SKIP INTRO, difficulty screen, B1 HUD/gameplay, dialogue, touch controls.
5. **Options presentation:** both Ray and Echo review main + every submenu, confirm dialog, on-screen messages, progress bars, enabled/pressed/disabled states at iPhone landscape and portrait; legibility, spacing, no clipped or overlapping controls; scroll with a finger through GAME SETTINGS, SAVE MANAGEMENT, DOWNLOAD MANAGEMENT; safe areas clear of the notch/Dynamic Island and home indicator.
6. **Function preservation:** change a setting and reopen OPTIONS (value kept); NEW GAME → ROOKIE/VETERAN → B1 live; CONTINUE GAME → B1 restored; pause/exit to main menu → quick title (no startup replay).
7. **Save / backup:** export backup (Files), change progress, import that backup → confirm → panel returns to the title menu and CONTINUE works; invalid file rejected with a clear message; NO diagnostics text (display mode, service worker, manifest) anywhere in Options; ABOUT shows only `Release fb016.1.2`.
8. **Downloads / updates:** DOWNLOAD MANAGEMENT status and REPAIR MISSING FILES; GAME UPDATES → update path as in §10; airplane-mode launch after repair; saves intact after update.
