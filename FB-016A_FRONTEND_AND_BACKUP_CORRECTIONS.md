# FB-016A · D.U.M.B. Backup Restoration Fix and Front-End Integration — delivery report

Status — Delivered for Ray's physical iPhone acceptance testing on isolated branch `fb-016a-playtest` (created from the completed FB-016 branch `fb-016-playtest`, tip `44f1258`; **not merged to main**). FB-016A is **awaiting Ray's physical acceptance testing**.

- **Branch:** `fb-016a-playtest` (from `fb-016-playtest` @ `44f1258`). This report is part of the FB-016A commit on that branch; the head commit SHA is reported in the delivery message. The branch is pushed through the connected GitHub app.
- **Public HTTPS playtest URL (browser):** `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb016a_v1.html`
- **Exact Safari installation URL (installed app):** `https://valenzray.github.io/DUMB/pwa/`
- **Preserved historical entry points (still in the release inventory, untouched):** `playtest_freebuff_campaign_pwa_v1.html` (FB-016 entry), `playtest_b1_demo_v1.html`, `dumb_b1_v81.html`, `playtest_b2_scientist_v81_scene.html` and every approved gameplay/campaign/map/objective/save/settings/dossier/audio/asset/Dialogue Studio file.
- **Release:** `fb016.1.1` — entry `run/playtest_freebuff_campaign_fb016a_v1.html`; 135 assets / 25,130,193 bytes (shell 34 assets / 764,213 bytes; campaign 101 assets / 24,365,980 bytes). Service worker `SW_VERSION` `fb016-sw-1.0.1`. `pwa/releases.json` keeps `fb016.1.0` (FB-016) unchanged.
- **Screenshots (5 comparisons, delivered with the hand-off in the chat workspace `fb016a_screenshots/`):** `01_original_approved_press_start.png`, `02_fb016a_press_start.png`, `03_fb016a_title_menu_continue_enabled.png`, `04_fb016a_title_menu_continue_disabled.png`, `05_fb016a_difficulty_screen.png` (all 844×390 landscape, same viewport). They are not in the git branch (see Known limitations).

## 1. FB-016 physical playtest recordings (Ray, iPhone)

Nine of the ten physical acceptance categories are approved and must be preserved: Home Screen installation; standalone presentation; normal gameplay and responsiveness; orientation changes; offline content downloading; airplane-mode gameplay; save persistence; backgrounding and device-lock recovery; extended gameplay stability. **The only failed category is backup export and import** (export succeeded; selecting the exported file for import led to a permanent loading-save-game state; gameplay never resumed).

## 2. Backup restoration defect

### 2.1 Observed behavior (physical iPhone)
1. Export succeeded, file saved. 2. File selected for import. 3. App stuck in a loading-save-game state. 4. Gameplay never resumed. The defect was not reproducible in desktop cloud Chromium: the FB-016 import path was re-run there with a real file input (export 3,722 bytes → import → confirm → reload → gate showed the restored checkpoint, no console errors). The iPhone standalone failure is therefore an environment-triggered code-path defect, located by lifecycle tracing.

### 2.2 Root cause (FB-016 code path)
The FB-016 import success path (`freebuff_fb016_ui_v1.js`, import handler) did not restore the running application in place:
- It closed the panel and called `setTimeout(location.reload, 900)`. The reload re-entered the boot gate (`pwa/` boot page → `run/playtest_freebuff_campaign_pwa_v1.html`), which showed the gate again ("Loading campaign save…") and required the gate's own detection to continue. **There was no completion detection, no error path, no retry and no way back to the title menu once the reload had started.** If the reload, the boot re-validation, the service-worker handshake or the campaign gate stalled, the user stayed on the loading gate forever.
- The Continue/initialization paths after the restore had **unbounded waits**: the launcher's `loadScript()` helper had no timeout; `await w.V61_READY`, the atlas promises (`B1_SURVIVOR_ATLAS_READY`, `B1_GUARD_TRUE3D_READY`) and `w.DUMB_GAME.prepare()` in the launcher had no deadline; `waitB2EntryReady(w, 180000)` in `launchB2Resume` returned a boolean that was ignored. Any slow or rejected promise in a physical iPhone standalone web process leaves the loading gate showing indefinitely.
- Stale state: the restored data (single campaign save + settings + progress) was only re-read by the reloaded document; the running title/gate did not refresh the in-memory FB-014 progress store or the title state, and the title front-end had no Continue path to a restored checkpoint.
- Reloads between title menus are also an explicit navigation violation (see §3), and the reload is what made restore depend on the boot chain completing.

This is the actual defect chain: **uncontrolled full-document reload as the restore mechanism, combined with unbounded initialization waits and no failure path**. It is not a loading-screen visual problem.

### 2.3 Implemented correction (FB-016A)
- **In-place restoration, no reload.** `SAVE MANAGEMENT → IMPORT BACKUP…` reads the selected file first (FileReader with clear read-error / abort / timeout handling), then validates it with the unchanged FB-016 validator (`FreebuffFB016.validateBackupText`), shows the existing confirmation summary, and applies it through the unchanged transactional apply (`FreebuffFB016.applyValidatedBackup`: recovery copy → validated writes → rollback on failure; validation and safeguards are not weakened, no second save system). On success the UI refreshes the approved stores in place (`FreebuffFB014.store.load()`, settings engine re-read, `FreebuffCampaignPage.refreshSaveState()`), sends the new save state to the title front-end, shows `BACKUP RESTORED … Continue Game is now available on the D.U.M.B. title menu. Returning to the title menu…`, and closes the panel after 1.4 s **back to the existing title menu document**. No page reload, no startup replay, and gameplay is not launched automatically.
- **Continue after import.** The title menu's CONTINUE GAME is enabled as soon as a valid checkpoint exists (including immediately after an in-place import). Continue runs the approved campaign restore (`FreebuffCampaign.campaign.continueGame()` → single checkpoint → B1 inline resume in the stage or B2 scene resume), then enters playable gameplay.
- **Bounded initialization everywhere.** New launcher `freebuff_campaign_page_fb016a_v1.js`: script loads 12 s each (`SCRIPT_TIMEOUT`), B1/B2 scene preparation 25–45 s (`SCENE_TIMEOUT` / `PREP_TIMEOUT`), title presentation 25 s (`TITLE_TIMEOUT`), B2 entry readiness 120 s (`B2_READY_TIMEOUT`) with the result checked, B1 model/atlas promises bounded with `withTimeout`. A double-tap guard (`continuePending`) prevents concurrent Continue starts.
- **Explicit failure handling.** If Continue or the restore/initialization fails (timeout, rejected promise, missing asset, bad state), the launcher releases the stage, keeps the previous valid checkpoint, and shows a recovery overlay (`#recovery`, z-index 60, green terminal style): `RESTORE FAILED` + reason + `RETRY` / `OPEN OPTIONS` / `RETURN TO TITLE`. `RETURN TO TITLE` loads the title menu directly (`#title` quick mode, no intro replay). `OPEN OPTIONS` opens the management UI over the recovery state; closing OPTIONS re-shows the recovery overlay. Failed imports keep the previous data (rollback/recovery copy) and show a specific message; the "not at a safe point" refusal states that nothing was written.
- **Offline content preflight.** In the installed-app scope, Continue checks offline readiness when the browser reports offline and, if campaign content is missing, shows `OFFLINE CONTENT NOT AVAILABLE` with RETRY / OPEN OPTIONS (DOWNLOAD MANAGEMENT) / RETURN TO TITLE instead of loading forever.
- **Reloads between title menus removed.** Title ↔ OPTIONS ↔ gameplay-exit transitions swap documents only inside the launcher's `#stage`; returning to the title from OPTIONS is a panel close (same demo document); returning to the title from gameplay/failure loads the front-end with `#title` once (fresh document through `about:blank`, so the hash navigation always reloads; the first launch never uses `#title`).
- **Fullscreen.** The approved front-end requests best-effort fullscreen on its own document. Inside the stage iframe that would make the iframe the browser top-layer fullscreen element and paint it above the launcher overlays. The launcher forwards that request to its own `document.documentElement`, so fullscreen covers the whole shell and the OPTIONS / recovery / confirm overlays stay above the title.

## 3. Title-screen navigation changes

```
Launch (browser page or installed /pwa/)
  → television static → power-on sequence → Bean Boy Studios introduction → D.U.M.B. title (PRESS START, unchanged)
  → press PRESS START → NEW GAME · CONTINUE GAME · OPTIONS   (in the same 320×200 canvas, same music)
      NEW GAME     → overwrite confirmation if a checkpoint exists → existing difficulty screen
                   → existing opening cinematic → existing campaign (B1 arrival saved, kind 'demo-game')
      CONTINUE GAME→ disabled (dimmed) without a valid checkpoint; otherwise restore latest valid checkpoint
                   → B1 resume (TAP TO CONTINUE → gameplay) or B2 resume directly in the stage
      OPTIONS      → green management UI (GAME SETTINGS · SAVE MANAGEMENT · DOWNLOAD MANAGEMENT ·
                     GAME UPDATES · ABOUT · BACK) → BACK returns to the same title menu, no intro replay
Gameplay → EXIT TO MAIN MENU (existing Agent Interface confirmation) → title menu (#title, no intro replay)
```

- Launch is now `playtest_freebuff_campaign_fb016a_v1.html` (or `run/…` in the installed app). The first visible thing is the approved front-end; `pwa/index.html` is a silent black pass-through that shows small status text and action buttons only when boot takes longer than a moment or fails.
- NEW GAME keeps the existing overwrite confirmation (`#newGameConfirm`) and does not erase achievements/settings. CONTINUE GAME uses the single approved campaign save. OPTIONS is only openable from the title menu (and from the recovery overlay); it never appears before/during/between the startup.
- Infrastructure (manifest link, iOS meta, service-worker registration, update check, lifecycle hooks) is initialised by the unchanged `freebuff_fb016_pwa_v1.js` behind the presentation.

## 4. OPTIONS management UI (`freebuff_fb016a_ui_v1.js`)

Green military-terminal panel (`#fb016aPanel`, z-index 70; confirm dialog z-index 90; all controls ≥34–44 px, landscape-optimised, safe-area padding, scrolling body). Stores used are the existing ones only (`dumb_agent_settings_v1`, `freebuff_map_prefs_v1`, `dumb_campaign_save_v1`, `dumb_campaign_fb014_v1`, `dumb_pwa_state_v1`).

- **GAME SETTINGS** — Master / Music / SFX / Dialogue volume, Look sensitivity, Touch joystick opacity, Classic 64 filter, Rookie Agent minimap size (SMALL / MED-SMALL / LARGE) and visibility (existing `freebuff_map_prefs_v1`, marked Rookie-only), RESTORE DEFAULTS (settings + Rookie map prefs, with confirmation; campaign progress/achievements untouched). Music note: the approved B2 build has no music source; the value is stored and drives the music audio hook.
- **SAVE MANAGEMENT** — EXPORT BACKUP (.json via the unchanged `FreebuffFB016.exportBackup`), IMPORT BACKUP (see §2.3). Text states that the backup includes campaign checkpoints, statistics, achievements and settings, excludes the Dialogue Studio/other site data, and that Safari ↔ installed-app migration is manual (export → install → import).
- **DOWNLOAD MANAGEMENT** — shell/campaign offline status, DOWNLOAD / REPAIR MISSING ASSETS with progress bar and asset counts, CANCEL DOWNLOAD, VERIFY OFFLINE CONTENT (deep hash), REMOVE OFFLINE CONTENT (confirm; removes campaign content, staged updates and rollback copy; keeps saves/settings/achievements), storage estimate and persistent-storage state; installation guidance and INSTALL APP / OPEN INSTALLABLE APP only here and hidden when already running standalone; in the plain browser page it states that offline content lives in the installed app.
- **GAME UPDATES** — current installed release, latest checked availability, staged list, CHECK FOR UPDATES, DOWNLOAD UPDATE (staged separate cache + verification, progress), INSTALL VERIFIED UPDATE (confirm, safe-point check, rollback copy), RESTART TO APPLY WORKER UPDATE. Updates are never forced or installed during gameplay (only here at the title screen).
- **ABOUT** — D.U.M.B. — Deep Underground Military Base; A Bean Boy Studios production; installed release version + label; credits: only the recorded studio/product credit, no invented personnel; developer diagnostics only in dev modes (`?fb016=diag` / `?fb016=selftest`).
- **BACK** — view back to the category list; main BACK returns to the title menu (panel close, no reload, no intro replay).

## 5. Original font and styling verification report

### 5.1 Source files inspected (approved, untouched)
`playtest_b1_demo_v1.html` (approved front-end: canvas 320×200 `#screen`, `urls` sprite data-URIs `base`, `start`, `heading`, `rookie`, `veteran`, `inside`; `text()` pixel-art renderer; `draw()`; `show()`; difficulty handlers; startup/intro code) and `playtest_b1_demo_fb016a_v1.html` (its FB-016A copy) plus `freebuff_campaign_page_v3.js` / `_v7.js` (foundation for the new launcher).

### 5.2 Rendering method reused
The title front end is not DOM text: all lettering is **pre-rendered bitmap sprite text drawn on the 320×200 canvas**. `text(key,x,y)` draws the centre of a sprite image at (x,y) with `imageSmoothingEnabled=false`. PRESS START is `text('start',160,153)` blinking (`t%1.2<0.7`). ROOKIE AGENT / VETERAN AGENT are the `rookie` / `veteran` sprites on the difficulty screen. FB-016A therefore does **not** use browser fonts or CSS text for the menu. `buildMenuLettering()` composes the three menu words at runtime into three 18 px-high canvas bitmaps (`imgs.menuNew`, `imgs.menuContinue`, `imgs.menuOptions`) from individual **glyph cells of those same approved sprites** and draws them with the same `text()` call. Canvas `image-rendering` / fit rules, the 320×200 coordinate space and the existing `draw()` loop are unchanged.

### 5.3 Glyph table (cells cut from the approved sprite atlases, all 18 px high)
| Letter | Sprite cell (x, width) | Source atlas | | Letter | Sprite cell (x, width) | Source atlas |
|---|---|---|---|---|---|---|
| A | 59, 8 | `start` | | N | 67, 8 | `rookie` |
| C | 90, 7 | `heading` | | O | 8, 7 | `rookie` |
| E | 16, 8 | `start` | | P | 2, 7 | `start` |
| G | 54, 8 | `rookie` | | R | 9, 7 | `start` |
| I | 61, 7 | `heading` | | S | 24, 7 | `start` |
| K | 21, 8 | `rookie` | | T | 73, 9 | `start` |
| L | 17, 8 | `heading` | | U | 97, 7 | `heading` |
| M | synthesized 8×18 tile (`glyphM`) | — | | W | synthesized 9×18 tile (`glyphW`) | — |

- **A C E G I K L N O P R S T U** exist in the approved atlases and are cut as exact pixel cells (per-cell light-pixel window mask removes only neighbouring glyph remnants; dark shadow pixels are kept).
- **M and W do not exist** in PRESS START / HEADING / ROOKIE AGENT (or the other approved sprites). They are the only two synthesized glyphs: 8×18 and 9×18 pixel tiles drawn in the same pixel-grid style with the same two colours and 1 px dark shadow offset (embedded as data-URI PNGs `glyphM`, `glyphW` in the demo page). **Technical reason documented as required:** no approved sprite contains M or W, so exact reuse was impossible for those two letters; everything else is the original pixels.
- **Space:** 5 px advance. Total composite widths: NEW GAME 62 px, CONTINUE GAME 98 px, OPTIONS 52 px; heights 18 px (self-test T5: `sizes {"n":62,"c":98,"o":52,"h":18}`, composed NEW GAME contains 92 light pixels and 150 shadow pixels).

### 5.4 Exact colours (from the approved sprite pixels; not estimated from screenshots)
- **Enabled text light colour: RGB(223, 220, 209)** (`#dfdcd1`) — sampled directly from the approved `start`/`heading`/`rookie` glyph cells and used unchanged in the composed menu.
- **Shadow pixels: RGB(10, 10, 10)** (`#0a0a0a`), offset 1 px right/down, as in the original sprites.
- **Selection underline: `#bdbbb1`**, 50×1 px at `y+8`, copied from the approved difficulty-selection draw code.
- **Disabled CONTINUE GAME:** the same text colour at **0.4 alpha** (`MENU_DISABLED_ALPHA=0.4`) — a reduced-opacity version of the original colour, no other colour or label.
- No new colours, gradients, panels, button backgrounds, borders, icons or animations were added; `aria-disabled` is set on the invisible CONTINUE target.

### 5.5 Sizes, weights, letter spacing, interaction
- All three items use the same 18 px-cap-height sprite lettering (weight = the sprite pixels), uniform pixel scale (canvas 320×200 fitted to the viewport; at 844×390 the canvas is 624×390, 1 canvas px ≈ 1.95 screen px → letters ≈ 35 px tall on screen). Uniform for enabled items; no size reduction was needed.
- Menu text "letter spacing" is the original glyph advance: each cell's width (7/8/9 px) with the original internal bearings; word spaces 5 px.
- Interaction effects reused from the approved front end: `onpointerenter`/`onpointerleave`/`onfocus`/`onblur` set the selection that draws the `#bdbbb1` underline (suppressed on a disabled CONTINUE), exactly like the difficulty screen; `:focus-visible` dotted outline on the invisible buttons only for keyboard; existing `audioOn()`/menu music/hover-free audio is untouched (no new sounds).

### 5.6 Menu positioning and spacing rules
- All three words are centred horizontally at canvas **x = 160** (the PRESS START centreline).
- Vertical centres: **NEW GAME y=131, CONTINUE GAME y=155, OPTIONS y=179** in the 320×200 canvas — 24 canvas-px (12 %) spacing; the middle item sits at PRESS START's anchor (153); the group stays in the lower title-screen text region, below the D.U.M.B. logo and subtitle, over the door area; logo, subtitle, background, vignette and composition are untouched.
- At 844×390 the group's text spans ≈ y 239–357 screen px: clearance from the logo/subtitle (bottom ≈ 140 px) and from the bottom edge ≈ 33 px.
- **Invisible touch targets** (absolute, inside `<main>`, same 320×200-relative composition): `#menuNew` top 59.5 %, `#menuContinue` top 71.5 %, `#menuOptions` top 83.5 %, each **height 12 %**, left 24 %, width 52 % of the front-end frame. Measured at 844×390: **324×47 px each**, stacked 232–279–326 with **no overlap** and centred on the text (ratio-based, so they scale with the composition rather than fixed viewport pixels). The buttons are transparent (`background:transparent;border:0;color:transparent`).

### 5.7 Responsive / safe-area notes
- The canvas and buttons are positioned relative to the front-end composition (`<main>` with the canvas fitted by the approved CSS), not by fixed viewport coordinates. Portrait/landscape and orientation changes re-run the same fit; the menu, buttons and canvas rescale together.
- The launcher uses `viewport-fit=cover` and `env(safe-area-inset-*)` padding on all overlays; OPTIONS/recovery/confirm panels have landscape low-height media queries. The title composition itself is the approved full-frame canvas; it is not shifted for safe areas (unchanged from the approved front end). Real notch / Dynamic Island / home-indicator clearance on the physical iPhone has **not** been verified here.

## 6. Files added, modified, removed

**Added**
- `playtest_freebuff_campaign_fb016a_v1.html` — FB-016A entry shell (stage, invisible `#gate` safe-point marker, `#recovery`, `#newGameConfirm`, `#errorPanel`, script list).
- `playtest_b1_demo_fb016a_v1.html` — the approved title front-end copy with the three-option menu (`#title` quick-title mode, `fb016a-*` postMessage protocol, glyph composition, invisible buttons). Startup, intro, difficulty, cinematic and gameplay code unchanged.
- `freebuff_campaign_page_fb016a_v1.js` — title orchestrator (same public `FreebuffCampaignPage` API plus `openOptions`, `on`, `optionsClosed`, `returnToTitle`), bounded loads, continue/new-game/difficulty flow, B1/B2 resume, transition (unchanged FB-011B/FB-014 logic with bounded waits), recovery/error UI, fullscreen forwarding, offline preflight.
- `freebuff_fb016a_ui_v1.js` — OPTIONS management UI (`FreebuffFB016AUI`).
- `freebuff_fb016a_test_v1.js` — developer self-test, runs only with `?fb016=selftest` (`FreebuffFB016ATest`, 12 checks).
- `FB-016A_FRONTEND_AND_BACKUP_CORRECTIONS.md` — this report.

**Modified**
- `pwa/index.html` — silent black pass-through (no green boot card/dashboard; small status text + action buttons only when startup is slow or fails).
- `pwa/sw.js` — `SW_VERSION` `fb016-sw-1.0.0` → `fb016-sw-1.0.1` (one line; scope, caches, update logic unchanged).
- `pwa/releases.json` — added release `fb016.1.1` (entry `playtest_freebuff_campaign_fb016a_v1.html`); `fb016.1.0` retained unchanged; `current` = `fb016.1.1`.
- `tools/fb016_generate_inventory.js` — `ENTRY` → FB-016A entry; new FB-016A launcher/UI/test and the new demo seed added; approved FB-016 entry `playtest_freebuff_campaign_pwa_v1.html` and its `freebuff_campaign_page_v3.js` / `freebuff_fb016_ui_v1.js` / `freebuff_fb016_test_v1.js` kept in the shell seeds; FB-016 module list retained.
- `FREEBUFF_REPORT.md` — new FB-016A section (Ray's nine approved FB-016 categories, outstanding backup defect, FB-016A awaiting physical testing).

**Hand-off files (not in the git branch):** `fb016a_screenshots/01_original_approved_press_start.png`, `02_fb016a_press_start.png`, `03_fb016a_title_menu_continue_enabled.png`, `04_fb016a_title_menu_continue_disabled.png`, `05_fb016a_difficulty_screen.png`.

**Removed:** none. **Byte-identical to `fb-016-playtest`:** `playtest_b1_demo_v1.html`, `playtest_freebuff_campaign_pwa_v1.html`, `freebuff_campaign_page_v3.js` / `_v4` / `_v5` / `_v7.js`, `freebuff_fb016_ui_v1.js`, `freebuff_fb016_pwa_v1.js`, `freebuff_fb016_release_v1.js`, `freebuff_fb016_backup_v1.js`, `freebuff_fb016_update_v1.js`, `freebuff_fb016_boot_v1.js`, `freebuff_fb016_preload_v1.js`, `freebuff_agent_settings_v1.js`, all B1/B2/campaign/map/objective/save/audio/FB-013/FB-015 assets and code, `dialogue-studio/`.

## 7. Verification performed (desktop cloud Chromium against the local server; 844×390 unless stated)

- Startup: launch → POWER ON gate → startup clip → D.U.M.B. title (PRESS START) → PRESS START → three-option menu; no dashboard/panel/recovery at launch; no page errors.
- Menu: Continue enabled with a save / dimmed and inert without one (canvas captured in both states); invisible targets 324×47 px, non-overlapping.
- NEW GAME: overwrite confirmation (existing checkpoint kept on cancel); confirm → difficulty screen; ROOKIE AGENT → opening cinematic → Skip Intro (visible from 12 s) → B1 gameplay live (`mode b1`, `kind demo-game`).
- CONTINUE GAME: save cleared → disabled; after import (and with an existing save) → B1 restored in the stage → `TAP TO CONTINUE` → live gameplay; gameplay → Agent Interface → EXIT TO MAIN MENU → confirmation → title menu directly (`#title`, menu state, Continue enabled, no intro replay).
- OPTIONS: opens over the title (fullscreen forwarded to the top document so the panel is above the title); all categories/views reachable; GAME SETTINGS writes/reads the approved settings store and map prefs; Classic 64 toggle; RESTORE DEFAULTS (confirm → defaults: audio 1.0, Rookie map prefs medium/visible, Classic 64 ON per engine default); BACK returns to the same title document (state `menu`, no reload); no console errors.
- SAVE MANAGEMENT: EXPORT BACKUP produced `DUMB-backup-20261222-170036.json` (3,721 bytes; UI download captured); IMPORT with an invalid file → `IMPORT REJECTED: This file is not a D.U.M.B. PWA backup (application signature is missing or wrong). Existing progress is unchanged.`; IMPORT cancel → `Import cancelled — existing progress is unchanged.` (settings kept at 0.55, no checkpoint); IMPORT confirm → `BACKUP RESTORED (recovery copy saved) — Continue Game is now available…` → panel auto-closes after 1.4 s → same title document (marker intact, no reload), Continue enabled, checkpoint `B1 arrival`; settings restored to the backup's value (master 1.0); one save key/one checkpoint after repeated imports; another import while the browser context was offline (client-side) also restored.
- Recovery: with `frank_hud_v8_b1.js` blocked, CONTINUE → `RESTORE FAILED — Continue could not restore B1: Unable to load frank_hud_v8_b1.js The previous valid checkpoint is preserved.` with RETRY / OPEN OPTIONS / RETURN TO TITLE; OPEN OPTIONS works at the safe gate; BACK re-shows the recovery overlay; RETURN TO TITLE → title menu with Continue; after unblocking, Continue restored B1.
- Self-test (`?fb016=selftest`): 12/12 PASS (launch front-end, no dashboard, startup gate, menu markup hidden until PRESS START, glyph composition from approved sprites, safe gate, in-place backup restore without reload, invalid backup rejection, OPTIONS open/close without replacing the title document, 6 settings rows bound to the settings store, map-prefs key, recovery wiring).
- Inventory: `node tools/fb016_generate_inventory.js --release fb016.1.1 --check` → `CHECK OK`.

## 8. Acceptance tests (52) — results

Legend: **PASS** = verified in desktop cloud Chromium here; **PARTIAL** = part verified here, the rest is physically/iOS-dependent or was not exercised in full; **REQUIRES PHYSICAL DEVICE TEST** = cannot be established on desktop; **FAIL** = failed here.

| # | Test | Result | Evidence / note |
|---|---|---|---|
| 1 | Import backup: export a valid campaign backup | PASS | UI export: 3,721-byte `.json`; self-test T7 |
| 2 | Import the exported backup | PASS | Real file input with the exported file; confirm; restored |
| 3 | Successful restoration without indefinite loading | PARTIAL | Desktop: restore finishes, message, panel closes in 1.4 s, no reload, no hang. The failing environment (iPhone standalone) is not available here |
| 4 | Return to the title menu after import | PASS | Same title document (marker kept), menu state, `BACKUP RESTORED … Returning to the title menu…` |
| 5 | Continue Game becomes available | PASS | Title front-end `continueValid` true, canvas enabled after import |
| 6 | Continue Game restores the correct playable checkpoint | PASS | B1 `b1-arrival` restored, `TAP TO CONTINUE`, live gameplay (desktop) |
| 7 | Restored health, armor, weapons, ammunition, progression | PARTIAL | Checkpoint restored via the approved single-save store with its metadata (rookie, B1 arrival, health 100 %); a checkpoint with changed weapons/armor/progression was not crafted for this round |
| 8 | Restored settings and achievements | PARTIAL | Settings verified (0.55 → backup value 1.0); achievements: backup contained 0 unlocked — the validated progress block was written, a non-empty achievement restore was not exercised here |
| 9 | Backup restoration for both B1 and B2 checkpoints | PARTIAL | B1 verified end-to-end; B2 Continue shares the bounded restore pipeline (`launchB2Resume`, 120 s bound) but was not executed here (no physical B2 save/playthrough) |
| 10 | Invalid backups rejected safely | PASS | Real file input with `{"not":"a backup"}` → rejected, progress unchanged; self-test T8 |
| 11 | Canceled imports preserve existing data | PASS | Confirm → CANCEL: message `Import cancelled — existing progress is unchanged.`; settings 0.55 and save state unchanged |
| 12 | Failed restoration preserves/recovers previous valid save | PARTIAL | Transactional apply unchanged from FB-016 (recovery copy + rollback, recovery key present); a mid-write failure was not simulated in this round. Continue failure with a blocked script preserved the checkpoint and offered RETRY |
| 13 | Repeated imports create no duplicate campaign instances | PASS | Three imports in a row: one save key, one checkpoint (`checkpointCount` 1), same store keys |
| 14 | Offline backup import and checkpoint restoration | PARTIAL | Import is fully client-side and restored while the browser context was offline (desktop `navigator.onLine` stayed true); real airplane-mode import + Continue in the installed app needs the physical device |
| 15 | Television static remains unchanged | PASS | Startup code and media are the approved ones (identical blob from the unchanged release media bundle); not frame-compared at the static itself |
| 16 | Power-on sequence remains unchanged | PASS | Observed POWER ON gate → startup clip → title; same code/assets as `playtest_b1_demo_v1.html` |
| 17 | Bean Boy Studios introduction remains unchanged | PASS | Same startup clip (`DUMB_RELEASE_MEDIA.startup`), byte-identical asset |
| 18 | D.U.M.B. title presentation intact | PASS | Screenshots 01 vs 02; logo/subtitle/background/door |
| 19 | PRESS START reveals the three approved menu options | PASS | NEW GAME / CONTINUE GAME / OPTIONS, screenshot 03 |
| 20 | Green management interface is not the default launch screen | PASS | `#fb016aPanel` not created/visible at launch; self-test T2 |
| 21 | New Game opens the existing difficulty selection | PASS | ROOKIE AGENT / VETERAN AGENT, screenshot 05 |
| 22 | Continue Game restores the latest valid checkpoint | PASS | B1 desktop run (see 6) |
| 23 | Continue Game disabled without a valid checkpoint | PASS | Save cleared → dimmed (alpha 0.4), click/press does nothing; screenshot 04 |
| 24 | Options opens the approved secondary menu | PASS | Green terminal panel from the title menu |
| 25 | Every management category is accessible | PASS | GAME SETTINGS, SAVE MANAGEMENT, DOWNLOAD MANAGEMENT, GAME UPDATES, ABOUT, BACK created and reachable (download/updates/about content rendered in browser scope; their PWA-only actions disabled outside the installed app) |
| 26 | Back returns to the title menu without replaying the introduction | PASS | Panel closes; same demo document; state `menu` |
| 27 | Title-screen audio and transitions remain correct | PARTIAL | Same approved audio/transition code (startup clip, menu music); audio is not audible in the headless desktop run |
| 28 | Exact reuse of the original font asset/rendering method | PASS | 14 of 16 glyphs cut from approved sprite cells; M and W synthesized (absent in approved atlases, documented); same `text()` canvas renderer; self-test T5 |
| 29 | Exact reuse of the original enabled text colour | PASS | RGB(223,220,209) light + RGB(10,10,10) shadow from the approved sprite pixels; self-test counts 92 light / 150 shadow pixels |
| 30 | Consistent size, weight, letter spacing, treatment across options | PASS | Same 18 px sprite lettering, same colours, original glyph advances, 5 px space |
| 31 | Existing PRESS START screen remains visually unchanged | PASS | Screenshots 01 and 02 at 844×390 (only the blink phase could differ) |
| 32 | Horizontal centering and consistent vertical spacing | PASS | x=160; y=131/155/179 (12 % spacing); screenshot 03 |
| 33 | Menu does not overlap title artwork or subtitle | PASS | Screenshot 03/04: group sits below the subtitle over the door area |
| 34 | Original logo, background and composition unchanged | PASS | Base artwork and draw order unchanged |
| 35 | Menu legibility and safe-area clearance at iPhone landscape dims | PARTIAL | Legible at 844×390 desktop landscape; real notch/Dynamic Island/home-indicator safe areas need the device |
| 36 | Invisible touch targets sufficiently large and non-overlapping | PASS | 324×47 px each at 844×390, stacked without overlap (ratio-based) |
| 37 | Disabled Continue treatment visually consistent | PASS | Same lettering at 0.4 alpha; screenshot 04 |
| 38 | Existing difficulty-selection presentation unchanged | PASS | Screenshot 05 and original difficulty draw code untouched |
| 39 | All five required comparison screenshots | PASS | `fb016a_screenshots/01…05*.png` (hand-off workspace; see Known limitations) |
| 40 | Normal browser gameplay remains functional | PASS | Plain browser page: New Game → B1 gameplay; Continue → B1 gameplay (desktop) |
| 41 | Standalone gameplay remains functional | REQUIRES PHYSICAL DEVICE TEST | Not available here; installed-app stage flow is the same launcher and entry (`run/playtest_freebuff_campaign_fb016a_v1.html`) |
| 42 | Offline cold launch preserves the approved startup sequence | REQUIRES PHYSICAL DEVICE TEST | Needs the installed PWA + service worker + real offline; `pwa/index.html` is a silent pass-through and `run/` entry is the same front-end |
| 43 | Offline gameplay remains functional | REQUIRES PHYSICAL DEVICE TEST | Needs the installed app offline; offline preflight + DOWNLOAD MANAGEMENT paths are in place |
| 44 | Update management remains functional | PARTIAL | GAME UPDATES view works and reports release state in browser scope; staging/installing is PWA-scope only (unchanged FB-016 controller, `fb016.1.1` inventory generated/checked); not exercised in an installed app here |
| 45 | Removing offline content preserves saves | REQUIRES PHYSICAL DEVICE TEST | The action is PWA-scope only (disabled in the browser scope); the REMOVE confirmation and FB-016 controller behaviour are unchanged (FB-016 removed campaign content only, keeping saves/settings/achievements) |
| 46 | Orientation changes preserve menu usability | PARTIAL | Ratio-based layout and resize handlers verified in code at 844×390; portrait/landscape switching on device not exercised |
| 47 | Touch controls remain functional | PARTIAL | B1 live with the approved touch HUD present in desktop Chromium; real touch input needs the device |
| 48 | Background and device-lock recovery | REQUIRES PHYSICAL DEVICE TEST | Unchanged FB-016 lifecycle code; needs device |
| 49 | FB-013 performance optimizations remain active | REQUIRES PHYSICAL DEVICE TEST | FB-013 files unchanged; on-device performance measurement needed |
| 50 | FB-015 audio infrastructure remains active | REQUIRES PHYSICAL DEVICE TEST | FB-015 files unchanged and loaded; audible mix needs the device |
| 51 | Historical playtest entry points remain available | PASS | `playtest_freebuff_campaign_pwa_v1.html` and its modules untouched and still in release `fb016.1.1` (shell) and `fb016.1.0`; all earlier entry pages untouched |
| 52 | Dialogue Recording Studio remains unaffected | PASS | `dialogue-studio/` untouched (not part of the inventory, no file changed) |

Summary: **PASS 34 · PARTIAL 11 · REQUIRES PHYSICAL DEVICE TEST 7 · FAIL 0** (52 tests). No test is reported as physical-iPhone verified.

## 9. Physical iPhone retesting checklist (Ray)

1. Open `https://valenzray.github.io/DUMB/pwa/` in Safari → check the start page is briefly black (no green dashboard) → Add to Home Screen → open the installed app → confirm the approved startup: static → power-on → Bean Boy Studios → D.U.M.B. title (PRESS START).
2. Press PRESS START: NEW GAME / CONTINUE GAME / OPTIONS; with no save, CONTINUE GAME is dimmed and does nothing; tap NEW GAME quickly and OPTIONS — targets respond, no accidental neighbour selection.
3. Title → OPTIONS → BACK: returns to the same title menu, no intro replay. Check orientation rotation at the title menu and inside OPTIONS (safe areas, nothing clipped by the notch/home bar).
4. NEW GAME with an existing checkpoint → confirmation → Cancel keeps the save; confirm → difficulty → Rookie → opening cinematic → B1 gameplay.
5. Play to a checkpoint (or the existing B1 arrival), then Agent Interface → EXIT TO MAIN MENU → confirm → title menu (Continue GAME enabled).
6. OPTIONS → SAVE MANAGEMENT → EXPORT BACKUP → save the file (Files). Then change a setting (e.g. Master volume) and CONTINUE / start something so progress differs.
7. IMPORT BACKUP → select the exported file → confirm → expect `BACKUP RESTORED …` → panel closes to the title menu within ~2 s, **no stuck loading screen, no full app reload**. Check CONTINUE GAME is enabled, the changed setting is restored, and the title menu stays usable.
8. Tap CONTINUE GAME → expect the restored checkpoint (B1 → TAP TO CONTINUE → gameplay; later also test with a B2 save) → confirm health/armor/weapons/ammo and progression.
9. Error paths: import an unrelated file (must be rejected, progress unchanged); cancel an import; with Airplane Mode on, import the same file (must restore, then Continue must work from downloaded content); remove offline content from DOWNLOAD MANAGEMENT and confirm saves/settings/achievements remain.
10. Repeat the import twice in a row; confirm there is still one campaign save slot and Continue works afterwards.
11. Check GAME UPDATES (installed release `fb016.1.1`, up to date), ABOUT content, and that installation guidance is hidden in the installed app. Re-check the nine approved FB-016 categories (installation, standalone, gameplay/responsiveness, rotation, offline download, airplane-mode play, save persistence, background/lock recovery, extended stability).

## 10. Known limitations

- **No physical iPhone verification was performed for FB-016A.** All PASS results are from desktop cloud Chromium (local server over HTTPS preview, 844×390 landscape, headless audio). The iOS standalone backup hang could not be reproduced on desktop, so tests 3, 7, 8, 9, 12, 14, 27, 35, 41–44, 46, 48–50 need Ray's device pass.
- **B2 Continue and B2 backup restore** were not executed in this round (no physical B2 checkpoint / no B1→B2 playthrough here). The B2 path uses the approved FB-016 restore pipeline with bounded waits; B1 was verified end-to-end.
- **M and W are synthesized** (8×18 and 9×18 pixel tiles) because the approved atlases do not contain them; all other menu glyphs are the original pixels. Colours, shadow and spacing match the measured source values.
- **The five comparison screenshots are delivered in the chat workspace (`fb016a_screenshots/`), not inside the git branch.** This sandbox has no Git credential (anonymous HTTPS push is rejected), so the branch was pushed through the connected GitHub app, whose file API accepts text files only and cannot upload the PNG binaries. `FB-016A_FRONTEND_AND_BACKUP_CORRECTIONS.md` lists them as hand-off files.
- **`.fb016a_work/`** is local scratch (glyph analysis, intermediate captures, a local backup file) and is not committed or delivered.
- **`pwa/` scope could not be served through the desktop preview proxy** (403 on `/pwa/…` in the preview host), so the installed-app boot page / service-worker flow (`pwa/index.html`, `sw.js` `fb016-sw-1.0.1`, `fb016.1.1` staging/activate, offline cold launch) was validated by code review, the unchanged FB-016 controller and the inventory `--check`; it must be confirmed on the live Pages URL / device. GitHub Pages must serve the `fb-016a-playtest` branch for the URLs above to show FB-016A.
- **Update staging/install, offline download/remove/verify** are visible but disabled outside the PWA scope (unchanged FB-016 behaviour); they were not re-run inside an installed app here.
- **Existing FB-016 gate/APP-button chrome** (`freebuff_fb016_ui_v1.js` APP button etc.) is no longer shown: the FB-016A entry uses the new OPTIONS UI; the old UI module is still loaded by the historical FB-016 entry only.
