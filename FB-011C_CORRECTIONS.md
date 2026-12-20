# FB-011C — B2 Weapon Functionality Restoration

Public playtest (FB-011C): **https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v4.html**

Baseline: `fb-011b-playtest` at `8436da64f3ed489c8f6f09b9d4984ed9adf08b64` (FB-011B campaign demonstration v3).
Development branch: `freebuff-development`. Playtest branch: `fb-011c-playtest`.
All FB-011C runtime changes are additive versioned files. Approved FB-007–FB-011B files, `main` and GitHub Actions workflows were not modified. Previously published `playtest_freebuff_campaign_v1.html`, `v2.html` and `v3.html` and their dependencies remain in place.

## 1. Root cause of the missing B2 weapon presentation and reload

The approved B2 pistol logic was still running. A touch produced a valid shot, gunfire audio, ammunition consumption, patient damage and death, and reload accounting. The missing presentation and reload animation came from a clock mismatch between the approved FB-009 pause controller and the approved B2 V8 HUD.

- `freebuff_b2_agent_v1.js` creates the approved FB-009 pause controller. `freebuff_agent_pause_v1.js` replaces `window.performance.now()` with a gameplay clock that freezes while the Agent Interface is open and subtracts the paused duration after resume (`pause.clock()`).
- The approved weapon bridge (`frank_hud_v81_checkpoint_bridge.js`) stamps `shotAt` and `releaseAt` with `performance.now()`, so those timestamps use the paused gameplay clock.
- The approved V8 HUD (`frank_hud_v81_shared.js`, `frank_hud_v81_b2.js`) is driven by raw `requestAnimationFrame` timestamps. It decides that a fire action is active when `now - shotAt < 290`, draws the muzzle flash when `0 <= now - shotAt < 65`, and animates reload from `releaseAt` against the same raw `now`.
- Before any pause both clocks are equal, so firing and reload presentation work. After a B2 Agent Interface pause of at least 290 ms, the raw rAF timestamp is ahead of the paused timestamps by the paused duration. New shots are immediately treated as expired (no recoil, no muzzle flash) and new reload actions expire before drawing. Gunfire audio, enemy damage and ammunition accounting use the paused clock and keep working, which matches Ray's physical playtest report.
- Reloading itself was also affected in presentation: the reload action was discarded by the HUD clock test, and the reload animation did not play. The same mismatch also affects reload event timing when the HUD's raw callback timestamp is ahead.

Reproduced on the public FB-011B v3 build with `test-tools/probe011c_pause_diag.js`: after one 1.64 s Agent Interface pause, pre-fix fire and reload canvas hashes stayed at the armed idle hash (`1960288870`) while ammo accounting still changed. With the correction, the same probe changes the firing canvas and the reload frames and completes the reload.

This is a targeted clock-alignment correction. No Beretta art, animation atlas, muzzle flash shape, recoil curve, audio bank, damage value, cadence, ammunition capacity, reload rule, enemy or checkpoint was changed.

## 2. Original approved weapon implementation sources

- B2 scene: `dumb-src/playtest_b2_scientist_v81_scene.html`
- Approved pistol/ammo/reload/pickup bridge: `dumb-src/frank_hud_v81_checkpoint_bridge.js` (`shoot`, `reload`, `beginReload`, `finishReload`, `requestAction`, pickup `acquire`, patient encounter).
- Approved V8 HUD renderer: `dumb-src/frank_hud_v81_shared.js` (armed atlas, recoil, flash, reload sample), `dumb-src/frank_hud_v81_b2.js` (B2 bindings), approved `frank_hud_v5_armed_atlas.json` / `frank_hud_v7_pose_atlas.json` and existing Beretta two-hand art.
- Approved FB-009 Agent controls: `dumb-src/freebuff_agent_pause_v1.js`, `dumb-src/freebuff_b2_agent_v1.js`, `dumb-src/freebuff_objective_hud_v1.js`, `dumb-src/freebuff_b2_agent_v2.js`, `dumb-src/freebuff_agent_interface_v2.js`.
- Approved B1 clock-alignment pattern: `dumb-src/freebuff_b1_agent_v2.js` (`alignRafClock`).
- FB-011B campaign baseline: `dumb-src/freebuff_campaign_page_v3.js`, `dumb-src/playtest_freebuff_campaign_v3.html`, `freebuff_campaign_b2_entry_v2.js`, B1/B2 objective and save adapters. These remain unchanged.

## 3. Exact corrections implemented

### New `dumb-src/freebuff_b2_agent_clock_v1.js`
- Loaded inside the B2 gameplay window after `freebuff_b2_agent_v1.js` has created the approved FB-009 pause controller.
- Wraps the current `window.requestAnimationFrame` once (idempotence flag `__fb011cB2Clock`) so every gameplay/HUD rAF callback receives `pause.clock()` instead of the raw browser timestamp. The pause controller's own queued-frame gate remains in the chain; pause still stops gameplay and no gameplay timer advances while paused.
- Exposes `window.FreebuffB2AgentClock` with `version: 1`, `aligned`, `wrapperInstalled`, `gameplayNow()`, `realNow()`, `status()`. It does not alter weapon state, listeners, audio, damage, ammo or reload code.

### New `dumb-src/freebuff_campaign_page_v4.js`
- Loaded immediately after the unchanged approved `freebuff_campaign_page_v3.js`.
- On B2 stage-iframe load, waits until the approved `FreebuffAgentHost.pause` exists, then injects `freebuff_b2_agent_clock_v1.js` into that B2 window and waits for `aligned === true`. The same injection runs again for a fresh B2 iframe created by Continue or a new campaign.
- Keeps all approved FB-011B transition, readiness, checkpoint, objective, pause, Rookie/Veteran and settings behavior from page v3. Sets `FreebuffCampaignPage.version = 4` and exposes `FreebuffCampaignPageV4.status()`.

### New `dumb-src/playtest_freebuff_campaign_v4.html`
- Direct copy of the approved v3 page shell with FB-011C title/subtitle and the v4 script tags (`freebuff_campaign_page_v3.js`, then `freebuff_campaign_page_v4.js`).
- Direct public URL: `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v4.html`.

### Weapon initialization and event binding
- No missing dependency, missing initialization or missing event binding was found in the approved B2 pistol system. The approved pistol pickup (`acquire`), attack control (`requestAction` -> `shoot`), reload control (`#inv0` `touchstart`/`click` plus existing `R` key) and audio/damage paths remain unchanged and are not duplicated.
- The only initialization correction is script injection order at campaign level: the clock alignment script is loaded after the B2 Agent host creates its pause controller (in the local phase tests `FreebuffB2AgentClock.aligned === true` before gameplay ready), and no additional user interaction is required.
- Existing protections remain: no firing/reload during the pickup cutscene, briefing lock, menu/reading overlays or pause queue; no duplicate shot/reload event is introduced by the alignment wrapper.

## 4. Checkpoint and campaign compatibility

- Save key and representation are unchanged (`dumb_campaign_save_v1`; existing `b2-entry`, `b2-checkpoint-room`, `b2-patient-neutralized`, `b2-scientist-complete` checkpoints). No new checkpoint or weapon-persistence system was created.
- `FrankHUDB2State.capture/restore` and `FreebuffB2Save` continue to restore `loaded`, `reserve`, `weapons.owned` and `weapons.equipped` as before. The clock script is reinstalled for each B2 iframe (Restart Checkpoint keeps the iframe; Continue creates a fresh one and the stage-load hook injects it before gameplay).
- B1 remains unarmed with approved punching/interaction animations; B1->B2 automatic transition, B2 arrival elevator, movement/camera, security checkpoint encounter, patient death and scientist briefing are preserved. No V5 roaming patient, new enemy, new objective or B3 content was added.

## 5. Commit SHAs and deployment

- FB-011B baseline: `fb-011b-playtest` tip `8436da64f3ed489c8f6f09b9d4984ed9adf08b64`; previous Pages build `1486374512`.
- FB-011C runtime/deployment commit on `fb-011c-playtest`: `dff606ce2aa330008b12541e0085be4877231456` (three additive files above; documentation commit follows on the same branch).
- FB-011C development code commit on `freebuff-development`: `ec0b5ef119484261a2c1b3e9403b2dcc709abfbd` (documentation commit follows on the same branch).
- GitHub Pages was temporarily switched to source `fb-011c-playtest`, folder `/`. The actual Pages build commit/status and public probes are verified for delivery; rollback is in section 9.

## 6. Acceptance-test results (1–53)

Legend: **A** = automated gameplay test in mobile Chromium emulation (touch events where relevant); **S** = staged setup using existing approved APIs/teleports to reach a legitimate test state; **W** = simulated WebKit/iOS audio-gesture model; **NOT TESTED** = not executed. Physical iPhone/Safari was NOT tested. "PASS" below does not claim physical-device verification.

| # | Acceptance item | Result | Evidence / type |
|---:|---|---|---|
| 1 | Start New Game through actual launcher | PASS | A: `probe011b_obj.js` 56/56, `probe011b_rookie.js` 40/40, `probe011c_weapon.js` 46/46 |
| 2 | B1 unarmed punching remains functional | PASS | A: `probe011a_b1.js` 23/23 on v4 |
| 3 | B1 right-hand interaction animation functional | PASS | A: `probe011a_b1.js` 23/23 |
| 4 | Progressive access-code objective functional | PASS | A: `probe011b_obj.js` 56/56 (keypad, Post-it, steps) |
| 5 | Complete established B1 progression | PASS | A/S: full real interaction checks in `probe011b_obj.js`; transition path staged in `probe011c_weapon.js` |
| 6 | Enter B1 service elevator | PASS | A/S: `probe011b_obj.js`, `probe011c_weapon.js` staged B1 elevator departure |
| 7 | Transition automatically into B2 | PASS | A/W: `probe011c_weapon.js`, `probe011c_ios.js` 15/15; no intermediate screen |
| 8 | B2 arrival elevator opens | PASS | A/W: actual `#useButton` touch opens arrival elevator in `probe011c_ios.js` |
| 9 | B2 movement and camera controls function | PASS | A/W: `probe011c_weapon.js`, `probe011c_ios.js`, `probe011a_misc.js` 10/10 |
| 10 | Frank arrives in B2 unarmed | PASS | A: `probe011c_weapon.js` (owned=[], equipped=unarmed) |
| 11 | Acquire pistol through existing security checkpoint interaction | PASS | A/S: existing pickup trigger and 4 s cutscene at checkpoint; no direct grant (`probe011c_weapon.js`) |
| 12 | Correct pistol model appears | PASS | A: approved V8 armed atlas rendered; saved canvas PNG inspected (`shot011c_armed_idle_canvas.png`) |
| 13 | Approved armed hand pose appears | PASS | A: same two-hand approved armed art and HUD canvas check; PNG inspected |
| 14 | Armed idle animation/presentation functional | PASS | A: idle canvas hash and ready state match approved armed art; PNG inspected |
| 15 | Armed movement animation functional | PASS | A: touch move joystick changes position and HUD canvas frames (`probe011c_weapon.js`) |
| 16 | Existing attack control initiates firing | PASS | A: actual `#useButton` touch (`probe011c_weapon.js`, `probe011c_ios.js`) |
| 17 | Approved firing animation plays | PASS | A: firing canvas frames differ from idle before pause and after pause/restore |
| 18 | Visible recoil occurs | PASS | A: sampled recoil canvas hashes change during firing; returns to idle afterwards |
| 19 | Approved muzzle flash appears | PASS | A: exact approved colors `#eaa14c`/`#fff0bd` detected during touch firing; PNG inspected (`shot011c_muzzle_canvas.png`) |
| 20 | Gunfire audio plays | PASS | A/W: Web Audio `BufferSource.start` count rises on touch shot; no speaker test |
| 21 | Ammunition consumption | PASS | A: one round consumed per valid touch shot, reserve unchanged |
| 22 | Existing enemy damage registration | PASS | A: patient HP -20 and hit count +1 on security-room touch shot |
| 23 | Weapon returns to ready position | PASS | A: post-shot canvas hash returns to idle hash, flash 0 |
| 24 | Repeated firing creates no duplicate combat events | PASS | A: one tap = one shot, one hit, one round; play counter increments once |
| 25 | Existing mobile reload control functions | PASS | A: actual touch on `#inv0` reserve slot starts reload; W under iOS model |
| 26 | Approved reload animation plays | PASS | A: reload frames differ from idle and reload mid-canvas PNG inspected (`shot011c_reload_canvas.png`) |
| 27 | Existing reload audio cues play | PASS | A: reload audio cue start count increases (5 cues on approved path) |
| 28 | Partially depleted magazine reload | PASS | A/S: 13/15 -> 15/15 with reserve 30 -> 28 |
| 29 | Empty magazine reload | PASS | A/S: 0/15 with reserve 5 -> 5/15, reserve 0, animates |
| 30 | Correct loaded and reserve accounting | PASS | A/S: loaded/reserve formulas match across partial, empty, reload-after-restore and Continue |
| 31 | Insufficient reserve behavior | PASS | A/S: 10/15 with reserve 3 -> 13/15, reserve 0, no negative/duplication |
| 32 | Exhausted reserve behavior | PASS | A/S: 1/15 reserve 0 fires once then refuses; reload/empty input leaves 0/0 valid |
| 33 | Full magazine behavior | PASS | A/S: 15/15 reload is refused; no ammo/animation/audio change |
| 34 | Repeated reload input does not corrupt state | PASS | A/S: repeated `#inv0` touches perform one reload, valid 15/15 and reserve 10 |
| 35 | Normal firing resumes after reload | PASS | A: touch shot consumes one round and shows firing frames/flash after reload |
| 36 | Checkpoint restoration preserves weapon state | PASS | A: Restart Checkpoint via Agent Interface restores picked/armed pistol and saved ammo |
| 37 | Loaded/reserve ammo restore correctly | PASS | A: restored counts equal `b2-patient-neutralized` checkpoint (6/20 in run) |
| 38 | Firing animation/muzzle flash after restoration | PASS | A: touch shot after Restart Checkpoint produces flash + changed canvas |
| 39 | Reloading functions after restoration | PASS | A: touch reload after restore updates loaded/reserve by expected amount |
| 40 | Continue restores playable B2 gameplay | PASS | A/W: fresh top page Continue restores armed B2; clock aligned; B2 iOS flow 15/15 |
| 41 | Pausing during weapon animation does not corrupt state | PASS | A: pause during firing/recoil freezes single-shot state; resume keeps 9/20, no duplicate |
| 42 | Pausing during reload does not corrupt ammo state | PASS | A: reload freezes during pause; resume completes 6/20 -> 15/11 once |
| 43 | Normal gameplay resumes after pause | PASS | A: touch shot after pausing during fire/reload works with visuals; ammo valid |
| 44 | Rookie and Veteran Agent functionality | PASS | A: `probe011b_rookie.js` 40/40, `probe011b_vet.js` 20/20; weapon/clock tested on Rookie |
| 45 | Existing settings remain functional | PASS | A: `probe011b_rookie.js`, `probe011b_vet.js`, `probe011b_legacy.js` 11/11 (independent settings persisted) |
| 46 | Existing security checkpoint encounter can be completed | PASS | A: patient neutralized through existing touch combat/kill flow; checkpoint `b2-patient-neutralized` |
| 47 | Existing enemy damage/death behavior intact | PASS | A: HP hits, damage reactions, falling->dead state and neutralized checkpoint verified |
| 48 | Frank can proceed to scientist | PASS | A: `probe011b_b2.js` 30/30 existing B2 route/progression |
| 49 | Existing scientist briefing functional | PASS | A: `probe011b_b2.js` 30/30; briefing runtime/overlay checks |
| 50 | B1 objective completion remains correct | PASS | A: `probe011b_obj.js` 56/56; B1 Access B2 completed history, no stale active B1 objective |
| 51 | No intermediate B2 development screen returned | PASS | A/W: overlay hidden, no ENTER B2/dev launcher text in `probe011c_weapon.js`/`probe011c_ios.js` |
| 52 | Both landscape orientations remain functional | PASS | A: 844x390 primary and 667x375 alternate landscape touch firing/flash/reload verified; 667x375 controls `probe011a_misc.js`; portrait rotation handled in `probe011b_vet.js` |
| 53 | Previously published playtest URLs remain accessible | PASS | Public v1/v2/v3 old URLs served from preserved files on `fb-011c-playtest`; verified after Pages build (see delivery report) |

Additional regression runs on local v4: `probe011b_b2.js` 30/30, `probe011b_enc.js` 7/7, `probe011b_legacy.js` 11/11, `probe011a_misc.js` 10/10. All local probes passed. Test artifacts/logs are under `test-tools/`.

## 7. Known limitations and test boundaries

- No physical iPhone or Safari test was performed. WebKit/iOS audio-gate behavior was simulated (`probe011c_ios.js`), not run on real WebKit; real audio unlock, speaker output, touch feel, safe-area insets and physical rotation remain for Ray's acceptance.
- Mobile controls were tested with Playwright mobile Chromium emulation using trusted touch input (`page.touchscreen.tap`, CDP touch drag); this is browser emulation, not a physical touch device.
- Headless software rendering can drop rAF frames; the automated flash check polls the HUD canvas at 10 ms and allows up to three valid shots for the pre-pause baseline, while exact-color flash frames were confirmed on gameplay shots and visually inspected. A real 60 fps device should display the approved flash duration normally.
- B1 progression path was exercised in real interaction probes and staged through the existing debug/save path only for the long end-to-end weapon probe; no new gameplay shortcut or objective was added.
- Visual review was performed on saved canvas/page PNG artifacts, not a live iPhone visual review.

## 8. Recommended physical iPhone acceptance checklist

1. Open the public FB-011C URL in Safari (landscape), start **New Game**, choose a difficulty, skip/play the intro, and confirm B1 starts unarmed with no active objectives.
2. Complete the keypad/Post-it/elevator progression into B2; confirm automatic arrival with no development screen, exit the arrival elevator, and confirm Frank is unarmed.
3. Open the Rookie minimap/Agent Interface or Veteran PAUSE once, resume, then acquire the pistol at the security checkpoint. Confirm the approved pistol and two-hand pose appear.
4. Without opening any menu, touch the attack control several times: confirm visible firing/recoil animation, brief muzzle flash aligned with the gun, gunfire audio, ammo count decrement and patient damage.
5. Open the Agent Interface, leave it open for about 2 seconds, resume, and fire again: confirm firing animation, recoil and muzzle flash still appear and only one round is consumed per touch.
6. Deplete the magazine partially and touch the reserve-ammo slot (`AMMO` / `#inv0`): confirm reload animation and audio, correct loaded/reserve counts, and firing resumes afterward.
7. Test reload with an empty magazine, with insufficient reserve and with a full magazine (and try repeated touches): confirm no negative/duplicated ammo and no invalid state.
8. Open the Agent Interface while firing and while reloading; resume and confirm no extra shot, no ammo corruption, and reload either completes normally or stays valid. Tap **Restart Checkpoint** and confirm the armed pistol and saved loaded/reserve ammo return; fire/reload again.
9. Reload the page and choose **Continue Game**; confirm playable B2 with armed pistol, saved ammo, working firing presentation and reloading.
10. Rotate the iPhone to the other landscape orientation and confirm controls, firing and reload remain usable; finish the security patient, proceed to the scientist and confirm the existing briefing.

## 9. GitHub Pages rollback instructions

1. In GitHub: **ValenzRay/DUMB → Settings → Pages → Build and deployment**. Set **Source** to **Deploy from a branch**, branch **`fb-011b-playtest`**, folder **`/`** (FB-011B baseline, tip `8436da64f3ed489c8f6f09b9d4984ed9adf08b64`, previous build `1486374512`).
2. Wait for the Pages build to finish, then use the FB-011B URL `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v3.html`; the v4 file will disappear from that source (all FB-011C files are additive and safe to leave on `fb-011c-playtest`).
3. Earlier fallback sources remain available: `fb-011a-playtest` `/` (tip `d0d203351ab7fa555eb37f0ef8fefc1748a18d14`, build `1486032952`) or `fb-011-playtest` `/` (tip `338657d4f4cd8dc97f53c278ea5bd2ec222f812d`, build `1485498457`).

Stop after FB-011C; do not proceed to FB-012.
