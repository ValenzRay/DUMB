# FB-016E · D.U.M.B. Post-Import Gameplay Input Restoration — delivery report

Status — Implemented and published for Ray's physical iPhone acceptance testing on isolated branch **`fb-016e-playtest`** (from FB-016D baseline `fb-016d-playtest` @ `e916379fe34baa1ca03439544ddc175dfa63ebca`; **not merged to main**; `main`, `fb-016d-playtest`, `fb-016c-playtest` and all earlier branches, Echo's branches and the Dialogue Recording Studio are unchanged). Target release **`fb016.1.5`**. FB-016D remains available as the rollback release (`fb016.1.4`). FB-016E is **not approved** until Ray confirms immediate post-import gameplay on his physical iPhone (§8).

## 1. Public URLs

| Purpose | URL |
|---|---|
| Safari playtest (new FB-016E entry) | `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb016e_v1.html` |
| Existing PWA installation entry (unchanged Home Screen start URL) | `https://valenzray.github.io/DUMB/pwa/` |
| Recovery deep link | `https://valenzray.github.io/DUMB/pwa/?recover=1#recover` |
| Self-test (19 checks T1–T19) | `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb016e_v1.html?fb016=selftest` |
| Developer diagnostics (outside player UI) | append `?fb016=diag` to the playtest URL |
| Historical entries (kept, all HTTP 200) | `…/DUMB/playtest_freebuff_campaign_fb016d_v1.html` (fb016.1.4 rollback shell), `…/fb016c_v1.html`, `…/fb016b_v1.html`, `…/fb016a_v1.html`, `…/playtest_freebuff_campaign_pwa_v1.html` |

## 2. Root cause (confirmed, reproduced in a gesture-gated WebKit model)

The failure was in **the B2 entry path's audio-start handshake**, not in backup validation, checkpoint restoration, overlays, pointer routing, the joystick, focus, the pause/cinematic flags or the simulation loop.

**What gates B2 input.** In `playtest_b2_scientist_v81_scene.html`, movement (`move()`), the action control (`requestAction()`) and every HUD control are gated by `B2BriefingRuntime.ready` (and `B2BriefingRuntime.locked()`). `ready` becomes true only in the approved `#briefingEnter` click handler:

```
if(gateBusy||!model)return;
gateBusy=true; launchButton.disabled=true; ... ac=new AC(); await ac.resume(); ... ready=true; ...
catch(e){ loadStatus.textContent='B2 audio unlock: '+e; launchButton.disabled=false; }
finally{ gateBusy=false; }
```

Ambient audio is independent of this handshake: `B2Acoustics.unlock()` (registered on `touchstart`) and `FreebuffAudioManager.unlock()` (gesture listeners) start the shared audio context on their own. Ambient sound therefore proves only that a context was resumed by a gesture listener, not that `B2BriefingRuntime.ready` became true. That is why Ray heard B2 ambient audio while every gameplay control was dead.

**Entry path v2 (FB-016D, `freebuff_campaign_b2_entry_v2.js`)** tried to start that handler once from its 100 ms poll timer (`startOnce()` → `launchButton.click()` → `attempts++`), relying on a resume guard to reject a pending resume if the automatic attempt was not allowed. On iOS, `AudioContext.resume()` called outside a user gesture stays pending; the approved handler's private `gateBusy` therefore stays `true` and `launchButton.disabled` stays `true`. `startOnce()` refuses to click while `launchButton.disabled` is true, so **no later touch can retry**: the scene stays interactive-looking (ambient audio, HUD, joysticks drawn) with all controls dead. A relaunch creates a new window and a new context, so Continue works after relaunch (Ray's Phase 3/4 approvals).

**Why v2's guard did not prevent it (two holes).**

1. *Recency bypass.* "waiting for a gesture" mode only blocked when the last trusted gesture was older than 600 ms (`Date.now()-lastTrustedGestureAt < 600` returned the raw native promise without the 350 ms timeout race). A resume issued shortly after a touch was handed back unbounded.
2. *Prototype-only patch versus an own bound wrapper.* The FB-009 mixer (`freebuff_agent_audio_v1.js`) sets an **own** `ctx.resume = ctx.resume.bind(ctx)` (`wrapResume(ctx)`, called from `register(ctx)` on the first construction through its `AudioContext` wrapper). `bind` captures whatever `resume` is at that moment. If the FB-015 extension injects the audio manager **after** the mixer script and **before** the entry guard loads, the shared context is first constructed through the mixer wrapper, the bound own resume captures the **native unguarded** `resume`, and the entry guard's patch of `AudioContext.prototype.resume` is bypassed for every later call. (If the manager is injected first, the same own binding captures the guarded prototype function, which is why the same build usually worked on desktop and in earlier tests.)

**Reproduction (fb016.1.4 baseline, Playwright WebKit with the iOS audio rule modelled).** An init script makes every `AudioContext` start `suspended` and makes `resume()` resolve only when called synchronously inside a trusted gesture dispatch; otherwise it returns a promise that never settles (`'GestureEvent' in window` is true there, as on iOS Safari). With that model, `playtest_freebuff_campaign_fb016d_v1.html`: genuine fb016.1.4 B2 backup → OPTIONS → SAVE MANAGEMENT → import → CONTINUE GAME without relaunch produced Ray's exact state:

- after the automatic attempt + 2.5 s: `ready:false, btnDisabled:true, attempts:1, autoTried:true, waiting:false, hardError:null, loadStatus:"", ownResumeWrapped:true, protoGuarded:true, guardInstalled:true, ctxState:"suspended"`;
- three further real taps: `btnDisabled:true` unchanged, `ready:false`, while `ctxState:"running"` (the manager's gesture unlock had resumed the context → ambient audio);
- joystick and look input: `moved:0, turned:0`.

Timeline (fb016.1.4, same model): B2 frame load t+2,079 ms; audio manager injected t+2,146 (shared context constructed native, suspended); mixer script t+4,261; entry v2 t+4,290; automatic `#briefingEnter` click t+4,398 (`own resume true, suspended`); guard reject t+4,747 (`waiting:true`); fade reveal t+5,561–5,780. The guard-bypass ordering (manager after mixer, before entry guard) was obtained deterministically by holding `freebuff_fb015_page_extension_v1.js` and `freebuff_agent_pause_v1.js` with request routes and releasing them in that order. This ordering on Ray's device is inferred from the code and reproduced by timing perturbation; it was not observed on his phone.

**Ruled out by the same instrumentation** (all healthy in the dead state): pause/cinematic/suspension flags (`locked():false`, pause controller not paused, save `gameplaySafe:true`, document not hidden), lingering Options/Save Management/confirm overlays (launcher overlay hidden, `#fb016bPanel` hidden, Options closed, recovery hidden), invisible elements intercepting touches (a real trusted tap on the B2 screen reached the scene; `#briefingLaunch` is `display:none !important`), joystick registration (sticks accepted touches, `move()` returned early only because of `ready`), shell↔B2 routing (the gesture reached both the manager unlock and the entry guard), focus/active scene (B2 was the active stage), stale transition flags (`transition idle`, `starting:false`) and the loop (running; `tick(dt)` gated by `ready`). The single failing condition was `B2BriefingRuntime.ready === false` with `launchButton.disabled === true`.

## 3. Correction implemented

No timeout was increased, nothing was reloaded or restarted automatically, no error was suppressed, gameplay was not made interactive early, and the approved `#briefingEnter` handler, `B2BriefingRuntime`, the B2 scene, audio scripts and save bridge were not modified. Entry v2 and every fb016.1.4 file stay byte-identical.

1. **`freebuff_campaign_b2_entry_v3.js` (new; entry path v3, 255 lines).**
   - *Gesture-gated engines start on the first real gesture.* `GESTURE_GATED = ('GestureEvent' in window)` (iOS Safari, every iOS browser, desktop Safari; false on Chromium/Firefox). On those engines the poll never clicks `#briefingEnter`; it only hides the development launcher, surfaces hard model errors and reports `waitingForGesture:true` once the approved button is enabled. The first natural trusted `touchend` / `click` / `keydown` (`isTrusted !== false`) on the B2 window calls the existing approved handler synchronously inside the gesture (`launchButton.click()`), so its `ac.resume()` runs in-gesture and resolves. The synthetic click dispatched by `click()` is ignored by the gesture listener, and `startOnce()` refuses to click while `launchButton.disabled`. On engines that allow audio after page activation the single automatic attempt is kept.
   - *Every guarded resume is bounded.* `race(prev, ctx, args)` races any underlying resume against `GUARD_MS = 500`; a pending resume rejects with the approved handler's own prompt `Error('Audio still suspended — tap again')`, so the handler's existing `catch` re-enables `#briefingEnter`, releases `gateBusy` and a later gesture retries. The recency bypass is removed.
   - *Own resume wrappers are guarded too.* `guardSharedContext()` takes the shared context from `FreebuffAudioManager.getInstance(win).getContext()`; if it has an own `resume` that is not bounded, it is wrapped with the bounded race while keeping the previous wrapper in the chain (the mixer's pause `holdResume` still works). Run at load, on every poll tick and immediately before each approved click. `guardPrototype()` keeps the bounded prototype patch.
   - The shared context keeps the guard before the mixer's `register(ctx)` can bind it in either ordering: when the mixer binds an already-guarded `ctx.resume`, the bound function is the guarded one; when it bound the native one earlier, the own wrapper is re-wrapped.
   - Status API: `window.FreebuffCampaignB2Entry.guardStatus()` → `{engine:'webkit-gesture'|'auto', guardMs, protoGuarded, ownGuarded, ctxState, hits, timeouts, ownWraps}`; `status()` adds `gestureGated`, `waitingForGesture`, `autoTried`, `guard`, `attempts`, `gestureSeen`, `hardError`.
2. **`freebuff_campaign_page_fb016e_v1.js` (new FB-016E shell, 43,078 B)** and **`playtest_freebuff_campaign_fb016e_v1.html` (new entry, 7,049 B)** — copies of the FB-016D shell/entry with the FB-016E header note; `bootB2CampaignScripts()` loads `freebuff_campaign_b2_entry_v3.js` and rejects entry versions `< 3` (`'B2 campaign entry path v3 did not initialize'`). B1 boot (`bootB1CampaignScripts`) is untouched and never loads an entry script.
3. **`pwa/index.html`** — `GATE_VERSION = 'fb016e-boot-1'` (comment updated). No gate logic changed.
4. **`pwa/sw.js`** — `SW_VERSION = 'fb016-sw-1.0.4'` (shell list now includes the two new shell files).
5. **`tools/fb016_generate_inventory.js`** — `ENTRY = 'playtest_freebuff_campaign_fb016e_v1.html'`; `SHELL_EXTRA` adds `freebuff_campaign_page_fb016e_v1.js`, `freebuff_campaign_b2_entry_v3.js` and `playtest_freebuff_campaign_fb016d_v1.html` (the fb016.1.4 entry stays inside the current release).
6. **`pwa/releases.json`** — regenerated compact: `current: fb016.1.5`, 151 assets / 25,662,811 B (shell 49 / 1,227,939 B; campaign 102 / 24,434,872 B), `virtualEntry: run/playtest_freebuff_campaign_fb016e_v1.html`; `fb016.1.0`–`fb016.1.4` deep-equal to the fb016.1.4 baseline manifest. `node tools/fb016_generate_inventory.js --release fb016.1.5 --check` → `CHECK OK: fb016.1.5 · 151 assets · 25662811 bytes · shell 49/1227939 · campaign 102/24434872`.

## 4. Changed file inventory

Code (implementation commit `bb78fcda339099af440b6d6e99335ec24f082696`, tree `7339382994ce6f970a58dcae3716497647efc9d0`, parent `e916379fe34baa1ca03439544ddc175dfa63ebca`):

| File | Change | Bytes | SHA-256 |
|---|---|---|---|
| `freebuff_campaign_b2_entry_v3.js` | new — B2 entry path v3 (first-gesture start on gesture-gated WebKit; bounded resume guard; own-resume wrapping) | 12,631 | `160e4837a9d407fcf021d2517a52f9b07eaf446c4a76fc99e02e9c36e7ed24d7` |
| `freebuff_campaign_page_fb016e_v1.js` | new — FB-016E shell (loads entry v3; requires version ≥ 3) | 43,078 | `9c0e5119b55ba855790bb10b17f02f780528cd058abd973d4ae745f6e7116d76` |
| `playtest_freebuff_campaign_fb016e_v1.html` | new — FB-016E entry page | 7,049 | `4aba72d3ab90cbb24790dca4cb61157797466741849d3f2c3c2aa4ff33df6d5e` |
| `pwa/index.html` | modified — gate `fb016e-boot-1` (version string + comment only) | 61,767 | `bb7c8b3c70429fafddc518115dc0ede26f6233f45811ba6baaab5826fd93043d` |
| `pwa/sw.js` | modified — `fb016-sw-1.0.4` | 18,100 | `fb8c9d034576203cbbea342daf4b5c5da00ab0104f5003f5d14181d810e77779` |
| `pwa/releases.json` | modified — regenerated manifest; release `fb016.1.5` added; 1.0–1.4 preserved | 161,602 | `2ef14d9db13d298e6bddbb5390c102d8417012b57326deea44e98d9623632606` |
| `tools/fb016_generate_inventory.js` | modified — ENTRY + SHELL_EXTRA + header | 16,656 | `86c160d06ddc02fbff9083e3a0e74dbe3ee19e9b767e2d822d2b8ac94ff7796b` |

Documentation (next commit on the branch): `FB-016E_POST_IMPORT_INPUT_RESTORATION.md` (new) and `FREEBUFF_REPORT.md` (FB-016E section prepended; all earlier sections kept).

Not changed (byte-identical to `e916379`): `freebuff_campaign_b2_entry_v2.js`, `freebuff_campaign_page_fb016d_v1.js`, `playtest_freebuff_campaign_fb016d_v1.html`, `freebuff_fb016d_preload_v2.js`, the B2 scene `playtest_b2_scientist_v81_scene.html`, `frank_hud_v81_checkpoint_bridge*.js`, `freebuff_fb015_page_extension_v1.js`, `freebuff_agent_audio_v1.js`, `freebuff_audio_manager_v1.js`, `freebuff_b2_*.js`, `freebuff_fb016_*.js`, `freebuff_fb016c_*.js`, `freebuff_save_engine_v1.js`, `freebuff_fb016_backup_v1.js`, all B1/campaign/map/objective/enemy/NPC/audio/asset files, `pwa/manifest.webmanifest`, `pwa/icons/`, every earlier playtest entry, Echo's branches and `dialogue-studio/`. No files removed; no dependencies added.

## 5. How the existing installed application updates to fb016.1.5

Identical mechanism to FB-016D, with a new gate id and release id. The installed app keeps the same start URL, scope and identity (`/DUMB/pwa/`, `pwa/manifest.webmanifest`, same `./sw.js` path, same `dumb-pwa-*` caches and storage keys). No reinstall, no Safari data clearing, no progress reset.

1. **Keep the existing Home Screen app.** Online, open D.U.M.B. from its icon.
2. **First launch after the server change:** the cached old gate/shell can still run `fb016.1.4` once while the new start page and `fb016-sw-1.0.4` are picked up. If you still see the old title, close the app from the app switcher and open it again. On the next launch the new gate (`fb016e-boot-1`) starts.
3. **Gate:** it detects active `fb016.1.4` < `fb016.1.5` and opens the recovery panel: `Update fb016.1.5 is available. Release fb016.1.4 was not changed. Tap INSTALL UPDATE to download, verify and start it, or tap CONTINUE fb016.1.4 to use the installed release without updating.` Tap **`INSTALL UPDATE fb016.1.5`** once and keep the app in the foreground. 151 files, about 25.7 MB; valid cached files are kept. If the panel is not shown automatically, tap **`RECOVERY`** at the bottom-right (or press and hold about 0.6 s).
4. **Start and verify:** when verification finishes the gate keeps `fb016.1.4` as the rollback release and starts `fb016.1.5` by itself. `OPTIONS → ABOUT` must show `Release fb016.1.5`; `GAME UPDATES` shows the installed release.
5. **Then follow §8 (physical iPhone checklist).**
6. **If the update fails:** reopen the app; the gate returns to the recovery panel with the failure message and keeps verified files (resumable). `COPY DIAGNOSTICS` gives a bounded journal report. `START LAST WORKING RELEASE fb016.1.4` and `CONTINUE fb016.1.4 WITHOUT UPDATING` remain available. Do not delete the app or clear Safari website data; those delete that install's saves.

## 6. Acceptance test results

**Environments.** (a) **Gesture-gated WebKit:** Playwright WebKit (Linux, headless, 844×390, touch enabled) with an init script that models the iOS audio rule — every `AudioContext` starts `suspended`; `resume()` resolves only when called synchronously inside a trusted gesture dispatch and otherwise returns a promise that never settles; `'GestureEvent' in window` is true. Taps on the page are real trusted touch events (`page.touchscreen.tap`); joystick drags are synthetic `touchstart`/`touchmove`/`touchend` events dispatched on the scene's own stick elements (the scene reads `changedTouches`, so no `Touch` constructor is needed). This is a **simulation of iOS audio gating in WebKit on Linux**, not an iPhone. (b) **Desktop Chromium:** Playwright Chromium headless shell (touch enabled, 844×390), no audio gate — the auto-start path. All PASS below are desktop simulation results, not physical iPhone results.

### A. Immediate post-import restoration

| ID | Test | Result | Evidence |
|---|---|---|---|
| A1 | Ray's sequence — genuine fb016.1.4 B2 backup → OPTIONS → SAVE MANAGEMENT → import → return to title → CONTINUE GAME without relaunch (gesture-gated WebKit, full startup/title flow) | PASS | Before any touch: `ready:false, attempts:0, autoTried:false, waiting:true, gestureGated:true, btnDisabled:false, ctxState:"suspended"`, guard hits 0, overlay hidden, Agent Interface closed; pre-touch joystick drag moved 0. First real tap on the B2 screen → `ready:true, attempts:1, gestureSeen:true, ctxState:"running"`, guard hits 22 / timeouts 2 / ownWraps 1. Movement 1.66 m (and 1.97 m after map), camera turn 0.968 rad. |
| A2 | Action / fire control (`#useButton`, real trusted tap at its centre) | PASS | `pendingUse:true` 120 ms after the tap (none before); door #25 opened 0 → 0.4 and still animating at +820 ms. The B2 scientist build has no firearm at `b2-entry` (weapon HUD `UNARMED`, ammo hidden); `#useButton`, canvas tap and key F/Space are the action control for use/fire. |
| A3 | Pause / map (Rookie map control) | PASS | Real tap on the minimap → Agent Interface opens (`view:"map"`, `fullOpen:true`, `agent.uiOpen:true`, `agent.paused:true`); movement while open 0; real tap on `#fbagent-resume` → closed (`uiOpen:false, paused:false, fullOpen:false`); `#fbagent` roots 1 and canvases 7 before and after; movement 1.97 m after resume. |
| A4 | Genuine fb016.1.5 backup (exported by the fb016.1.5 build after Continue in Chromium: `DUMB-backup-20261226-014702.json`, 6,204 B, format `DUMB-BACKUP`, top checkpoint `b2-entry#1`) → import → Continue without relaunch (gesture-gated WebKit, full startup/title flow) | PASS | Before touch: `ready:false, attempts:0, autoTried:false, waiting:true, ctxState:"suspended"`; first tap → `ready:true, attempts:1, ctxState:"running"`; moved 1.39 m, turned 1.226 rad; map/pause/resume; post-resume move 0.97 m. |
| A5 | Checkpoint state matches the imported data | PASS | Chromium: live `FreebuffB2Save.capture()` vs the backup's `b2-entry` state — diff `{}` on checkpoint `b2-entry`, health 100, armor 0, difficulty rookie, weapon unarmed, ammo 15/30, hostile patient hp 100 / hits 0, pose 12.6 / 83.02. Gesture-gated WebKit repeated-import run: same fields equal each time; the only pose difference (z 81.63 vs 83.02) equals the 1.39 m of test movement done before probing. `lastRestore.warnings: []`. |
| A6 | No premature interactivity before the gesture | PASS | Five gesture-gated runs: before the first touch `ready:false`, movement 0 / 0 / 0. |
| A7 | The same steps on Ray's physical iPhone with the original backup | REQUIRES PHYSICAL DEVICE | Deciding check (§8). |

### B. Repeated restoration

| ID | Test | Result | Evidence |
|---|---|---|---|
| B1 | Three consecutive import → Continue cycles in one session (gesture-gated WebKit) | PASS | Every cycle: before tap `ready:false, waiting:true, attempts:0, autoTried:false, ctxState:"suspended"`, guard hits 0; after the first tap `ready:true, attempts:1, ctxState:"running"`, guard hits 12 / timeouts 0 / ownWraps 1; moved 1.39 / 1.40 / 1.39 m. Save document `[b2-entry#1]` each time; one `#fbagent` root, 7 canvases, 45 scripts each time; `lastRestore.warnings: []`. |
| B2 | Repeated import → Continue in Chromium (after the invalid-import test) | PASS | Cycles 2 and 3: auto-start `ready:true, attempts:1, autoTried:true`, guard hits 1; moved 1.43 / 1.39 m; save document `[b2-entry#1]`; one root, 7 canvases; `lastRestore.warnings: []`. |

### C. Regression protection

| ID | Test | Result | Evidence |
|---|---|---|---|
| C1 | B2 restoration after a complete relaunch (gesture-gated WebKit: import → page reload → startup/title → CONTINUE) | PASS | After reload: menu `continueValid:true`; before touch `ready:false, attempts:0, waiting:true`; first tap → `ready:true, attempts:1, ctxState:"running"`; moved 1.39 m, turned 1.73 rad; map open/pause/resume; post-resume move 1.32 m. |
| C2 | Native B1 checkpoint → CONTINUE (Chromium; B1 checkpoint `b1-arrival` written through the approved save engine: rookie, health 100, pose 40/60) | PASS (restore, gate and input) | CONTINUE → `dumb_b1_v81.html`; the approved B1 gate `#fb011-b1-enter` shown at the restored pose (40, 60), health 100; real tap on the gate cleared it and B1 went live; KeyW + ArrowRight for 1 s changed `player.angle` 0 → 2.30 rad. Entry v3 is never loaded for B1 (`bootB2CampaignScripts` only); FB-016D's played-through native B1 evidence stands. Forward displacement in this crafted-pose run was 0 (player x/y unchanged while turning) — this was not a played-through B1. |
| C3 | Invalid import → checkpoint preserved → Continue still works (Chromium) | PASS | `not a backup`: panel shows `IMPORT REJECTED: The selected file is not valid JSON. Existing progress is unchanged.`; raw save document still `[b2-entry#1]`; after closing Options, CONTINUE → B2 `ready:true`, attempts 1, autoTried true, ctx running. |
| C4 | Recovery and rollback availability | PASS (manifest and unchanged code) | `fb016.1.4` release entry deep-equal to baseline (148 assets / 25,600,053 B); the fb016.1.4 shell (`playtest_freebuff_campaign_fb016d_v1.html`, 7,049 B), page and entry v2 remain in the fb016.1.5 inventory and on the live host (HTTP 200). Gate/recovery code is unchanged from FB-016D apart from the `GATE_VERSION` string; live `/DUMB/pwa/` serves gate `fb016e-boot-1` and the recovery deep link is the same unchanged gate route. The recovery panel flow itself was not re-driven in a browser this pass (FB-016D D4 covered the mechanism). |
| C5 | FB-016D save bridge correction retained | PASS (unchanged files) | `freebuff_fb016d_preload_v2.js`, `frank_hud_v81_checkpoint_bridge*.js` and `playtest_b2_scientist_v81_scene.html` byte-identical to `e916379`; the FB-016E shell is a copy of the FB-016D shell including `FreebuffFB016Preload.ensure(w)` before B2 dependencies. |
| C6 | Self-test `?fb016=selftest` on the FB-016E entry (Chromium; POWER ON tapped as the test requires) | PASS | 19/19 PASS (T1–T19), 11 s, no page errors. |
| C7 | Offline B2 restoration, installed-app update, Options stability, audio systems | NOT RE-RUN | No files of these systems changed (only the gate/SW version strings, manifest, and the B2 entry path/shell wiring differ from fb016.1.4). Ray's approved FB-016D results (update, offline, Options) stand; §8 asks him to reconfirm relaunch persistence and offline briefly on fb016.1.5. Physical airplane-mode cold launch: REQUIRES PHYSICAL DEVICE. |

**Totals (15 rows):** 13 PASS (desktop simulation) · 1 NOT RE-RUN (C7) · 1 REQUIRES PHYSICAL DEVICE (A7; C7's physical part) · 0 FAIL. No test failed. PASS rows are desktop results (gesture-gated WebKit model or Chromium) and are **not** physical iPhone results.

## 7. Remaining limitations

1. **No physical iPhone, real iOS Safari or standalone iOS PWA access.** The iOS audio rule was modelled in Playwright WebKit on Linux; real device behaviour (and the exact FB-015 injection ordering on Ray's phone) is inferred from code and reproduced by timing perturbation, not observed there. A7 is the deciding check.
2. **B2 test data.** The fb016.1.4 backup fixture (6,204 B) is a genuine FB-016D backup exported after a campaign-transition-API B2 entry (`b2-entry`, rookie, health 100, unarmed, ammo 15/30, pose 12.6/83.02); the fb016.1.5 fixture was exported by the fb016.1.5 build itself. Neither is Ray's original backup, which was not available here.
3. **Firing.** The B2 scientist scene has no firearm at `b2-entry`; the action control was verified through its real effect (door opened). A firearm shot was not measured.
4. **Synthetic joystick input.** Taps on page controls are trusted touch events; joystick drags are synthetic touch events dispatched on the scene's stick elements.
5. **Not re-run this pass:** full played-through native B1 (crafted native checkpoint used), offline/airplane-mode, installed-app update and rollback panel drive, Options stability cycles (T15 in the self-test covers 10 Options cycles), Download Management.
6. **Chromium self-test panel.** The self-test overlay covers the demo iframe; the POWER ON tap was made after removing the overlay element (the test itself expects a real POWER ON tap).

## 8. Physical iPhone checklist (Ray)

Do these on the existing Home Screen installation. **Do not delete the app, clear Safari website data or reinstall.** Existing saves, settings and achievements stay in place.

1. **Update the installed PWA to fb016.1.5.** Online, open D.U.M.B. from its Home Screen icon. If the old 1.4 title still runs on this first launch, close the app from the app switcher and reopen it. In the recovery panel tap **`INSTALL UPDATE fb016.1.5`** once (or `RECOVERY` / hold ~0.6 s if the panel does not open by itself). Keep the app in the foreground until it starts by itself (151 files, about 25.7 MB).
2. **Confirm the release:** `OPTIONS → ABOUT` shows `Release fb016.1.5`.
3. **Import the original B2 backup:** `OPTIONS → SAVE MANAGEMENT` → import → confirm. The panel reports restoration and returns to the title menu with CONTINUE GAME enabled.
4. **Select `CONTINUE GAME` without closing or relaunching the application.** B2 must load without `RESTORE FAILED`.
5. **Confirm immediate gameplay:** move with the joystick, look around, fire/use (`USE` button), interact (doors, items, documents), and open and close the map/pause view (minimap → map → RESUME). All must respond on the first touch; no dead controls, no repeated errors, no restart.
6. **Briefly reconfirm:** close the app from the app switcher and reopen → `CONTINUE GAME` restores B2; optionally with campaign files downloaded, airplane mode → relaunch → `CONTINUE GAME` → B2 plays; turn airplane mode off.
7. **If anything fails:** on the recovery panel tap `COPY DIAGNOSTICS` and send the text. RETRY performs a clean attempt; `RETURN TO TITLE` and OPEN OPTIONS remain available. From the gate you can also use `START LAST WORKING RELEASE fb016.1.4` or `CONTINUE fb016.1.4 WITHOUT UPDATING` to return to the previous release with your data intact.

**FB-016E is not approved until steps 1–5 succeed on the physical iPhone with the original backup.**

## 9. Protected functionality confirmation

- **Approved presentation untouched:** startup, POWER ON / PRESS START, title screen and typography, NEW GAME / CONTINUE GAME / OPTIONS, Options look and navigation, difficulty screen, opening, intro — none of these files were edited; `pwa/index.html` changed only in the gate version string and a comment.
- **Options, Save Management, Download Management, updates and rollback:** files unchanged; the backup format, validation and FB-016D save bridge are untouched.
- **B2 entry design intent kept:** the approved `#briefingEnter` handler, `B2BriefingRuntime`, the B2 scene, B2 audio (`B2Acoustics`), the audio manager, the agent audio mixer, the FB-015 page extension and all gameplay/map/objective/achievement content are byte-identical to fb016.1.4.
- **No arbitrary delays, reloads, auto restarts or suppressed errors:** the gesture path has no timer before the click; the guard converts a stuck resume into the approved handler's own prompt so its existing catch re-enables the button.
- **Historical availability:** `fb016.1.0`–`fb016.1.4` in `pwa/releases.json` deep-equal to baseline; the fb016.1.4 entry, fb016c, fb016b, fb016a and pwa_v1 entries return HTTP 200 on the live host.
- **Scope:** no gameplay changes, no visual refinements, no new dependencies; `main`, Echo's branches and the Dialogue Recording Studio untouched; no merge to main.

## 10. Publication verification

- **Branch:** `fb-016e-playtest` created from `fb-016d-playtest` @ `e916379fe34baa1ca03439544ddc175dfa63ebca`.
- **Implementation commit:** `bb78fcda339099af440b6d6e99335ec24f082696` on `fb-016e-playtest`; tree `7339382994ce6f970a58dcae3716497647efc9d0`; single parent `e916379fe34baa1ca03439544ddc175dfa63ebca`. The remote branch was updated to this exact commit through a temporary workflow committed to the branch (delivered the commit bundle, verified SHA-256 and tree, then force-pushed); the temporary workflow file is not in the branch tree, and the remote tip equals the local commit (identical tree).
- **GitHub Pages:** source switched from `fb-016d-playtest` to **`fb-016e-playtest`** `/` (legacy build, HTTPS enforced, same site URL `https://valenzray.github.io/DUMB/`); build `1505344694` for commit `bb78fcda`, status `built`, 2026-12-26T02:11:50Z → 2026-12-26T02:13:02Z (72,301 ms).
- **Live host check (after the rebuild):** all seven changed files on `https://valenzray.github.io/DUMB/` are byte-identical SHA-256 to the committed files (table in §4); live `pwa/releases.json` reports `current fb016.1.5` with `fb016.1.0`–`fb016.1.5` and equals the local manifest; **151/151 assets** of `fb016.1.5` downloaded from the live host match the manifest's byte size and SHA-256; live `pwa/sw.js` contains `fb016-sw-1.0.4`, live `pwa/index.html` contains `fb016e-boot-1` (and no longer `fb016d-boot-1`); live URLs `/DUMB/pwa/`, `/DUMB/pwa/sw.js`, `/DUMB/pwa/manifest.webmanifest`, `/DUMB/pwa/icons/icon-192.png`, the FB-016E entry and the historical entries fb016d/fb016c/fb016b/fb016a/pwa_v1 all return HTTP 200.
- **This report and `FREEBUFF_REPORT.md`** are added by the next commit on the branch (docs workflow pattern of FB-016D: files delivered and SHA-256-verified in the workflow, committed with the fixed author, force-pushed, temporary workflow removed); their live copies are checked against the committed SHA-256 after the Pages rebuild and recorded in the delivery hand-off.
