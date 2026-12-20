# FB-011 · Global campaign manager and sublevel transitions (B1 → B2) — playtest candidate

Status — Delivered for physical iPhone playtest. Public URL: https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v1.html

- **Development branch:** `freebuff-development`. Implementation commit `6b57379865b8c6fb31dcf5c9895891e532310ffa` (this document is in the following docs-only commit on that branch). Parent baseline `0b545c8c1e6a87f5882dfea65a767ed5fb2306d4`.
- **Deployment branch:** `fb-011-playtest` at `338657d4f4cd8dc97f53c278ea5bd2ec222f812d`. Parent baseline: approved `fb-010-playtest` tip `d37db4b747f213445e689a106b245e778517dd02`.
- **GitHub Pages:** source temporarily `fb-011-playtest` `/`, legacy build `1485498457` from deployment commit `338657d4f4cd8dc97f53c278ea5bd2ec222f812d`. `main`, GitHub Actions workflows, and all previously approved files and playtest URLs are untouched. The `fb-010-playtest` → `fb-011-playtest` diff is 8 added files, 0 modified files.

## Selected baselines

| Role | File | Last-touch commit |
| --- | --- | --- |
| B1 gameplay baseline | `dumb_b1_v81.html` | `11ae6a3` |
| B1 approved front-end (title, difficulty, cinematic) | `playtest_b1_demo_v1.html` | `846e024` |
| B2 gameplay baseline | `playtest_b2_scientist_v81_scene.html` | `2b34196` |
| FB-008 save engine | `freebuff_save_engine_v1.js` (`6505ae9`) | key `dumb_campaign_save_v1`, `DUMB-SAVE` v1 |
| FB-007 map engine v3 + B2 map | `freebuff_map_v3.js`, `freebuff_b2_map_v3.js` (`04f56ca`) | Rookie only |
| FB-009 Agent Interface v2 | `freebuff_agent_interface_v2.js` (`b2245a9`), settings/pause (`5c784b4`) | reused unchanged |
| FB-010 objective engine + HUD + B2 save/agent | `freebuff_objective_engine_v1.js` (`a78c7c4`), `freebuff_objective_hud_v1.js`, `freebuff_b2_save_v2.js` (`7f4c87f`), `freebuff_b2_agent_v1/v2.js` | reused unchanged |

## New files (versioned; no approved file modified)

Runtime on `fb-011-playtest` and `freebuff-development`:

- `freebuff_campaign_manager_v1.js` — reusable campaign manager: B1–B9 registry, persistent state, items registry, transition state machine, checkpoint coordination. No DOM, no gameplay.
- `freebuff_b1_map_v1.js` — Rookie B1 map adapter for the FB-007 engine; floor data derived from the real B1 `b1Rooms` / `b1Doors` / `tileAt` / hinged `doors[]` / service elevator landing.
- `freebuff_b1_objectives_v1.js` — B1 objective definitions and read-only observer on the FB-010 engine/HUD.
- `freebuff_b1_save_v1.js` — B1 save adapter on the FB-008 engine (arrival checkpoint only).
- `freebuff_b1_agent_v1.js` — B1 Agent Interface host adapter v2 and service-elevator transition wrapper.
- `freebuff_agent_audio_v2.js` — FB-009 mixer plus `track(ctx, category)` for the B1 audio context created before the mixer loads.
- `freebuff_b2_objectives_v2.js` — B2 objectives v2 with FB-010 carry-forward corrections A and B.
- `playtest_freebuff_campaign_v1.html` — campaign gate, stage launcher, transition controller, error/recovery UI.

Development only: `fb011_campaign_test.js`, `FB-011_CAMPAIGN.md`, and the FB-011 section in `FREEBUFF_REPORT.md`. Test probes (`probe011b..f.js`, `fb011lib.js`) live outside the repository.

## Architecture

`playtest_freebuff_campaign_v1.html` is a multi-page launcher. The top page owns the gate (New Game / Continue / overwrite confirmation / error panel), the single `#stage` iframe, the black fade overlay and the transition state. Gameplay always stays inside the iframe, so approved B1 and B2 files run unmodified and "unloading" a sublevel means navigating the iframe to `about:blank`, which destroys its loop, timers, AI, listeners, audio contexts and DOM.

- **Manager:** `FreebuffCampaign.createCampaign({save})` wraps the FB-008 save engine with the same key. The page merges the factory and the instance (`Object.assign`) so `FreebuffCampaign` exposes both `createCampaign` and the active campaign instance. The page registers B1 and B2 as playable.
- **B1:** New Game loads the approved front-end `playtest_b1_demo_v1.html` (nested `dumb_b1_v81.html`); its `DUMB_GAME.prepare` is wrapped to inject the campaign scripts after world preparation, install the objective observer, write the `b1-arrival` checkpoint and set B1 active. Continue/Restart loads `dumb_b1_v81.html` directly, injects the approved Frank/survivor scripts and restores the checkpoint, then shows an in-frame full-screen `#fb011-b1-enter` tap that unlocks audio and starts the existing game loop. Veteran loads no map scripts, DOM or data.
- **B2:** Loads `playtest_b2_scientist_v81_scene.html` and injects the approved dependency list (17 data/integration scripts + flicker patch), then campaign scripts (Rookie: map v3, map save extension, B2 map; all: objective engine, B2 objectives v2, B2 save v2 with an engine proxy that adds `persistent`, B2 agent v1/v2, HUD, interface v2). `entrySaveOnEnter:false` prevents the B2 adapter from writing before the campaign manager commits the arrival checkpoint.
- **Interface:** approved FB-009/FB-010 `freebuff_agent_interface_v2.js` is reused unchanged. Host adapters supply `sublevel:'B1'|'B2'`, map access, objective view, settings and page callbacks.

## Sublevel registration interface

```js
campaign.registerSublevel('B3', {
  title: 'Sublevel title',
  playable: true,           // only playable sublevels can load or save
  launcher: 'playtest_...'  // page-specific hint; loader lives on the launcher page
});
campaign.setActiveSublevel('B3');
campaign.beginTransition('B4', sourceState);
campaign.completeTransition('B4', destinationState, {checkpointId:'b4-entry', label:'Entered B4'});
```

Stable IDs are `B1`–`B9`. Any other ID returns `invalid-sublevel-id`; duplicate registration returns `already-registered`. B3–B9 default to not playable and are not registered by FB-011. A save whose newest checkpoint belongs to an uninstalled sublevel returns `valid:false, exists:true, reason:'sublevel-not-playable'`; Continue is disabled, the save is never deleted silently, and New Game asks for overwrite confirmation.

Adding B3–B9 later requires: register the sublevel with `{playable:true, launcher}`, add a loader branch in the launcher page, and provide a sublevel adapter that (a) initializes/cleans up its runtime, (b) reports checkpoints through the manager, and (c) maps its state to/from the persistent schema. The manager and transition state machine do not change.

## Persistent player state representation

`state.persistent` in the save, schema `DUMB-CAMPAIGN-STATE` v1:

```js
{
  schema: 'DUMB-CAMPAIGN-STATE', schemaVersion: 1,
  difficulty: 'rookie' | 'veteran',
  health: 0..100, armor: 0..100,
  weapons: { owned: ['pistol', ...], equipped: 'pistol' | 'unarmed' },
  ammoByWeapon: { pistol: { loaded, reserve, capacity: { loaded, reserve } } },
  items: ['explicit persistent campaign item ids'],
  flags: { b1SurvivorsSpoken, b1PatientEncounterResolved, b1AccessGranted,
           b2PistolAcquired, b2PatientNeutralized, b2ScientistBriefingComplete }
}
```

`persistentFromState(state)` extracts only these categories. `applyPersistent(state, persistent)` applies only these categories to a destination state; destination-local transient state (enemies, encounter timers, local pickups, doors, interlocks, map discovery, pose) stays in the destination block.

- **Items:** level-local pickups never travel by default. Persistent campaign items are opt-in through `opts.persistentItems` or `campaign.registerPersistentItem(id)`.
- **Weapons:** extensible by weapon ID. Ammo is stored per weapon; the B2 `pistol` field is populated from the approved B2 `ammo` block when owned. B1 leaves the player unarmed (`owned:[]`, `equipped:'unarmed'`).
- **B2 arrival:** health and armor come from B1 (no automatic full heal; the existing B1 emergency medkit event stays B1's approved behavior), difficulty follows B1, weapons are empty/unarmed, B2 defaults ammo to 15/30 capacity 15/30, the B2 map starts at its arrival state, and B1 completed objective history is imported into the B2 objective engine while B2 arrival objectives are recorded.

## Sublevel initialization and cleanup lifecycle

1. **Initialize:** page loads the sublevel scene; waits for the approved runtime to be ready; injects approved dependencies and campaign scripts; installs the objective observer and save adapter; restores or captures arrival state; sets the manager active sublevel.
2. **Active:** gameplay runs inside the iframe. The Agent Interface pauses the gameplay clock, freezes the rAF loop, suspends tracked audio and clears input.
3. **Leave (transition):** fade to black; suspend source audio; navigate the stage iframe to `about:blank`, destroying the source window, rAF loop, enemy AI, projectiles, timers, encounter timers, audio contexts, event listeners and DOM; clear the page's game-window reference. Destination initialization then creates a fresh window.
4. **Leave (Exit to Main Menu):** same audio suspend and full iframe unload, then return to the gate.
5. **Restart Checkpoint:** unloads the current iframe and relaunches the saved sublevel at its checkpoint.

## Transition sequence and failure recovery

B1 only: the adapter wraps `updateElevator`. The approved service-elevator trip runs unchanged. When `lift.state === 'travel'`, `destination === 2`, `lift.elapsed + dt >= 3.2`, `progression.resolved === true` and `currentLevel === 1`, the wrapper holds the travel presentation (never enters the B1 placeholder level 2), clears input, marks the B1 objective complete, captures `b1-departure` state, suspends B1 audio and calls `FreebuffCampaign.beginTransition('B2', state)`. The campaign manager rejects duplicate begins (`transition-in-progress`), wrong source sublevel, non-playable destinations and invalid state. The gate cannot bypass B1 locks because the elevator itself remains locked until the approved progression resolves.

Top page on `closing`: records whether a test failure is pending; fades to black (~260 ms); suspends source audio; unloads the B1 iframe; loads and initializes B2; restores arrival persistent/objective/map state; programmatically clicks the approved `#briefingEnter`; waits for `B2BriefingRuntime.ready`. On iOS audio restrictions the approved in-scene overlay stays visible for a real tap (fade is cleared after 3.5 s and readiness is awaited up to 30 s). Only after B2 is initialized does the page call `completeTransition('B2', finalState, {checkpointId:'b2-entry', label:'Entered B2'})`. `completeTransition` validates the destination state, saves the checkpoint, reloads it to verify it, sets B2 active and only then returns success. Until that moment the previous checkpoint stays in storage.

**Failure:** any thrown load/init/save/verify error calls `failTransition(reason)`. The failed state is shown in `#errorPanel` with a clear message and two actions: **RETRY TRANSITION** (reuses the captured B1 source state, attempt count +1) and **CONTINUE FROM SAVED CHECKPOINT** (returns to the previous valid B1 checkpoint; gate remains available if the save is not B1). The failed transition never writes a partial B2 save. `campaign.testHooks.failNextTransition(reason)` simulates a failure after unload and before the destination checkpoint; it is used only by automated probes.

## Save compatibility and migration strategy

- One save key: `dumb_campaign_save_v1`, schema `DUMB-SAVE` v1, through the unchanged FB-008 save engine. No B1-specific key exists.
- **B1 checkpoint:** only `b1-arrival`, written when New Game prepares B1. No arbitrary B1 autosaves are added; mid-B1 progression restore is a documented limitation.
- **B2 checkpoints:** `b2-entry` from the campaign transition, plus the existing FB-008/FB-010 B2 checkpoints (`b2-checkpoint-room`, patient, scientist) written through the engine proxy that adds `persistent`. Newest valid checkpoint wins.
- **Restore:** `FreebuffB2Save.restore` / `FreebuffB1Save.restore` restore player, weapons, ammo, enemies, items, doors, objectives (silent, no notifications) and map discovery. Restore replaces state; repeated restores do not duplicate DOM or replay events.
- **Legacy saves:** existing B2-only FB-008/FB-009 saves restore in B2, never as B1. FB-010 saves with `objectives.engine` import their snapshot; removed/renamed objective IDs (for example `b2.speak-with-scientist`, `b2.secure-security-checkpoint`) are preserved in the snapshot but not shown as active. Saves without `objectives.engine` derive objectives only from authoritative gameplay flags and never invent pistol/patient/speak objectives. Saves for uninstalled sublevels are reported and never silently deleted. New Game deletes only campaign progress; FB-009 settings (`dumb_agent_settings_v1`) and map preferences (`freebuff_map_prefs_v1`) are independent and preserved.

## Map integration

- **Rookie B1:** `freebuff_b1_map_v1.js` builds a 21×21 floor from the actual B1 room rectangles, tile walls, nine real hinged doors (`d0`–`d8`) and the `B1-210` service-elevator landing. Discovery uses the FB-007 engine v3 rules on the existing shared code: room perimeters reveal on entry, corridors explore progressively, doors start unknown/gray and become unlocked/green when the real B1 doors open, and the service-elevator POI is revealed only when its room is entered. No B2 geometry or discovery is reused. The map snapshot carries `floorId:'B1'`; B2 floor data is separate (`freebuff_b2_map_v3.js`) and the save envelope rejects a foreign floor.
- **Rookie B2:** approved B2 map initializes in `b2-entry` arrival state; opening the minimap/compact MAP opens the Agent Interface with MAP selected. `freebuff_b2_map_v3.js` is loaded unchanged.
- **Veteran:** neither B1 nor B2 loads map scripts, DOM, data or map settings; Veteran gets the PAUSE button instead.
- **Map + interface:** opening the interface sets the map engine `fullOpen` state so B1 update functions freeze; input is cleared on open/resume. Minimap size and hide-minimap prefs persist across sublevels.

## Agent Interface integration

The approved FB-009/FB-010 interface and HUD are reused unchanged. Heading follows the active sublevel (`D.U.M.B. // B1`, `D.U.M.B. // B2`). Rookie tabs: MAP / OBJECTIVES / SETTINGS, MAP default, opened from the minimap or compact MAP; Veteran tabs: OBJECTIVES / SETTINGS, OBJECTIVES default, opened from PAUSE at `top: safe-area + 30px; left: safe-area + 10px`. Tabs never resume. Pause freezes the B1 gameplay clock/rAF via the shared pause controller, suspends tracked audio (B1's pre-existing shared `AudioContext` is registered with `mixer.track`) and clears sticks/keys/look/pending interaction on pause and resume. Settings (master/music/sfx/dialogue, look sensitivity, joystick opacity, Classic 64, map prefs) transfer to B2 through the shared settings store independent of saves. Restart Checkpoint uses the approved confirmation and restores the saved active sublevel; Exit to Main Menu uses the approved confirmation and returns to the gate.

## Objectives and FB-010 carry-forward corrections

B1 objectives (new, observed read-only): `b1.investigate-facility` (steps: three existing survivor encounters; completed when all three are done) and `b1.reach-service-elevator` (assigned when the approved patient encounter resolves/B2 access is granted; completed at transition start). Routine B1 interactions create no objectives.

B2 objectives v2 (`freebuff_b2_objectives_v2.js`, v1 unchanged for FB-010):

- **Correction A — selective objectives:** `b2.secure-security-checkpoint`, the pistol step, the patient step and `b2.speak-with-scientist` are removed. Pistol pickup, ammunition, health/armor pickups, ordinary doors, routine enemies and ordinary interactions create no player-facing objective. Their gameplay flags remain internal for save data only.
- **Correction B — timing:** `b2.locate-research-personnel` ("Locate surviving research personnel") is assigned at B2 arrival and stays active. Leaving or entering the security checkpoint does not complete it. Actual scientist contact (approved briefing trigger/dialogue) completes it; there is no redundant speak-with-scientist objective. `b2.release-security-interlocks` (steps `interlock-01`, `interlock-02`) is assigned by the existing scientist briefing lockdown cue (~8.556 s) and stays active and incomplete; `events.interlock()` exists only as a documented future hook and is never called in B2. `b2.optional-review-checkpoint-terminal` remains undiscovered until the checkpoint terminal opens and completes only when a terminal page is opened. Notifications keep the approved FB-010 appearance, 3000 ms + 350 ms fade, dedupe and suppression behavior; restores and transitions are silent.
- **History:** B1 definitions are registered in the B2 engine so completed B1 objectives remain in completed history and never appear as active B2 objectives.

## Acceptance testing (1–62)

Method labels: **E** = automated Node engine test (`fb011_campaign_test.js`, 11 passed); **B** = headless Chromium via Playwright, mobile viewport 844×390, DPR 2, touch emulation against the running page; **ST** = staged B1 progression using the real B1 progression/elevator state machine (survivors/encounter not replayed end-to-end); **H** = integration hook / direct approved state call; **F** = simulated transition failure (`failNextTransition`); **EM** = mobile browser emulation, not physical hardware. Every browser check ran on both the local server and the public GitHub Pages URL.

| # | Result | How it was checked |
| --- | --- | --- |
| 1 | Pass | B: New Game from gate starts approved B1 front-end and actual B1 (Rookie). |
| 2 | Pass | B: Rookie selection runs the approved front-end flow into Rookie B1. |
| 3 | Pass | B: Veteran selection runs the approved front-end flow into Veteran B1. |
| 4 | Pass | B: approved title/difficulty/cinematic/skip path and in-scene settings controls work (EM). |
| 5 | Pass | B: New Game deletes only campaign progress; settings and map prefs preserved. |
| 6 | Pass | B: overwrite confirmation shown; Cancel keeps save; Confirm overwrites. |
| 7 | Pass | B: actual B1 scene, HUD and assets load; real geometry used for map. |
| 8 | Pass | B: B1 baseline NPC/dialogue and interaction code loaded unchanged; staged progression driven through the real progression API (ST). |
| 9 | Pass | B: Frank unarmed in B1; no pistol/ammo state introduced (also E). |
| 10 | Pass | B: existing scripted patient encounter remains in the unchanged baseline; resolved via approved progression state in staged test (ST). |
| 11 | Pass | B: service elevator locked before approved progression; panel refuses; trip only after resolution (ST). |
| 12 | Pass | B: B1 Rookie interface (MAP/OBJECTIVES/SETTINGS, default MAP, heading B1); Veteran PAUSE/OBJECTIVES; pause/resume verified. |
| 13 | Pass | B: Rookie B1 map built from real B1 rooms/doors; rooms reveal from real position; no B2 geometry. |
| 14 | Pass | B: Veteran B1 has no map DOM, engine, data or map settings; PAUSE at (10,30). |
| 15 | Pass | B: real B1 elevator travel triggers B1→B2 transition once; B1 cannot enter placeholder level 2 (ST). |
| 16 | Pass | B: single top URL throughout; stage iframe changes from B1 to B2 scene. |
| 17 | Pass | B: repeated elevator interaction/state changes do not start a second transition. |
| 18 | Pass | B: input cleared and gameplay suspended during fade/transition; no unintended action in B2. |
| 19 | Pass | B: actual B2 scene and dependencies load. |
| 20 | Pass | B: Frank at established B2 arrival elevator position. |
| 21 | Pass | B: health transfers (64 → 64, no full heal), also E. |
| 22 | Pass | B: armor transfers (17), also E. |
| 23 | Pass | B: Rookie and Veteran difficulty transfer; checkpoint stores matching difficulty. |
| 24 | Pass | B: B2 arrival has no owned weapon, equipped unarmed; E covers pistol ownership transfer representation. |
| 25 | Pass | B: settings (audio, display, map prefs) transfer to B2 in both difficulties. |
| 26 | Pass | B: B1 audio mixer/context suspended before unload; B1 window destroyed. |
| 27 | Pass | B: B1 iframe unloaded; no B1 window/timers/listeners remain; only B2 window exists. |
| 28 | Pass | B: approved B2 movement input moves Frank after transition (EM). |
| 29 | Pass | B: B2 HUD and Agent Interface heading `D.U.M.B. // B2` in Rookie and Veteran. |
| 30 | Pass | B: Rookie B2 map starts at B2 arrival state, floor B2 only. |
| 31 | Pass | B: approved B2 runtime ready; `#briefingEnter` path and reveal run. |
| 32 | Pass | B: security checkpoint zone and pickup flow run in actual B2 (B). |
| 33 | Pass | B: existing pistol pickup works, grants pistol with its approved loaded/reserve ammo. |
| 34 | Pass | B: scientist briefing runs to completion (real audio timing ~40 s) (B). |
| 35 | Pass | B: no new enemies/encounters/objectives; existing patient flow only (H/B). |
| 36 | Pass | B: pistol pickup creates no player-facing objective. |
| 37 | Pass | B: pistol pickup and progression flags still work without the objective. |
| 38 | Pass | B: `b2.locate-research-personnel` active from arrival, before contact. |
| 39 | Pass | B: entering/leaving security checkpoint does not complete locate objective. |
| 40 | Pass | B: scientist contact (guide trigger/briefing) completes locate objective at that point. |
| 41 | Pass | B: interlock objective undiscovered until briefing lockdown cue (~8.556 s); terminal objective undiscovered until terminal opened. |
| 42 | Pass | B: completed B1 objective history preserved in B2 snapshot and OBJECTIVES completed section. |
| 43 | Pass | B: B1 objectives never active in B2 view; E verifies engine filtering. |
| 44 | Pass | B: no duplicate objective notifications during transition/briefing/restore; HUD dedupe and silent restore. |
| 45 | Pass | B: valid B1 arrival checkpoint written and restored (Rookie and Veteran). |
| 46 | Pass | B: `b2-entry` checkpoint committed only after B2 initialization verified (ST). |
| 47 | Pass | B: refresh on gate offers Continue with B2; Continue restores B2, not B1 (both difficulties). |
| 48 | Pass | B: Restart Checkpoint (approved confirm) restores the newest valid checkpoint in B2. |
| 49 | Pass | B: health, armor, difficulty, weapon/ammo and persistent state restore; E covers weapon/ammo schema. |
| 50 | Pass | B: objective state restores silently and consistently; no replay after restart/Continue. |
| 51 | Pass | B: map discovery restores (B1 arrival/B2 arrival; floor B2 only). |
| 52 | Pass | B: independent settings unchanged by checkpoint restoration/recovery. |
| 53 | Pass | B: legacy FB-008/FB-009 B2-only save restores in B2; FB-010 old-engine save restores; B3 save reported unplayable, never deleted (E/B). |
| 54 | Pass | B+F: simulated transition failure shows clear error, preserves valid B1 checkpoint, no partial B2 save; recovery loads B1; retry succeeds once. |
| 55 | Pass | B: repeated Restore/Continue/Restart produce single interface/map DOM and no duplicate state. |
| 56 | Pass | B: portrait ↔ both landscape orientations; rotation warning per approved baseline; HUD/controls refit (EM). |
| 57 | Pass | B: rotation during B2 operation handled without errors; no programmatic orientation lock (EM). |
| 58 | Pass | B: touch/movement controls respond after transition; joystick input cleared (EM). |
| 59 | Pass | B: Agent Interface opens/closes in B1 and B2 for Rookie (map/compact MAP) and Veteran (PAUSE). |
| 60 | Pass | B: pause freezes gameplay, audio suspension and settings controls work in both sublevels. |
| 61 | Pass | B+E: single audio mixer per window, single HUD/interface instance, no duplicate listeners after reload/restore. |
| 62 | Pass | B/HTTP: previously approved URLs return HTTP 200 on the `fb-011-playtest` Pages deployment; probe loads FB-010 B2 playtest and B1 demo assets. |

## Known limitations and untested items

- **Not tested on a physical iPhone or real iOS Safari.** All browser results are headless Chromium with mobile viewport and touch emulation (EM). Real Safari audio-unlock behavior is handled defensively (B1 in-frame tap; B2 approved `#briefingEnter` overlay stays visible if runtime is not ready within 3.5 s), but it is unverified on hardware.
- **B1 progression in automated tests is staged** via the real progression API/elevator state machine; the full survivor dialogue and patient encounter were not replayed end-to-end in the probe suite. The B1 baseline files are unchanged and were verified by the earlier approved B1 playtests.
- **No mid-B1 checkpoints:** B1 only writes `b1-arrival`; B1 progression is not saved mid-level, so Restart Checkpoint in B1 returns to arrival. B1 progression checkpoints are a future integration requirement.
- **B1 audio:** the B1 baseline creates a shared `AudioContext` before the mixer loads; v2 mixer tracks it for category gains and pause suspension. B1's front-end/demo audio is not routed through the mixer.
- **B2 interlocks/patient/unfinished encounters remain unimplemented** as in FB-010; the interlock objective intentionally stays incomplete, and the optional terminal objective is not derivable from legacy saves. No B3–B9 content exists or is registered as playable.
- **No physical device, performance benchmark or battery test.** No new weapons, narrative, models or encounters were added.

## Future B3–B9 requirements

1. Register each sublevel (`registerSublevel(id,{playable:true,title,launcher})`).
2. Add its launcher loader branch and approved asset list on the campaign page; keep each sublevel in its own iframe for clean unload.
3. Provide `freebuff_bN_map_v1.js` (Rookie only, floor-specific `floorId`) and `freebuff_bN_objectives_v1.js` on the shared objective engine; keep IDs namespaced.
4. Provide a save adapter with arrival/departure capture and restore on the shared FB-008 engine; add any durable items via the persistent items registry and any new weapons via the per-weapon ammo schema.
5. Implement the real interlock encounters (calling `events.interlock` only when actually completed), B3+boss transitions, and B1 mid-level checkpointing if required.
6. Extend the transition destination branch in the launcher page and keep the same failure/recovery contract.

## Rollback

Set GitHub Pages source back to `fb-010-playtest` `/` (legacy) and request a Pages build. The approved `fb-010-playtest` files are unchanged; FB-011 files remain only on `fb-011-playtest` and `freebuff-development`.

## Physical iPhone checklist

1. Open https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v1.html in Safari (no login, no tokens). Rotate to landscape.
2. Gate shows **NEW GAME** (and **CONTINUE GAME** if a save exists) with no clipped buttons or horizontal scroll. Also confirm the portrait view is usable.
3. Tap **NEW GAME** with an existing save: overwrite confirmation appears; **CANCEL** keeps the save, then confirm overwrite and check settings remain unchanged.
4. Approved title screen appears; select **ROOKIE**; watch/skip the opening cinematic; confirm B1 loads with sound and touch controls.
5. In B1: move, look, interact; tap the minimap (or compact MAP after hiding it) → Agent Interface heading **D.U.M.B. // B1**, tabs MAP / OBJECTIVES / SETTINGS (MAP default). Change a setting (for example Classic 64 or music volume). Confirm tabs never resume gameplay and **RESUME** does; joystick does not stick.
6. Confirm the service elevator is locked before completing B1; complete the three survivor encounters and the patient encounter; confirm health/armor may be below 100 (existing B1 rules apply).
7. Use the service elevator; confirm fade to black, no manual URL change, no duplicate transition on repeat taps.
8. B2 loads at the arrival elevator with the approved `#briefingEnter` overlay. If tapping is needed for audio, tap **ENTER B2**; confirm sound plays and B2 HUD/controls work.
9. Open Agent Interface in B2: heading **D.U.M.B. // B2**, Rookie tabs MAP / OBJECTIVES / SETTINGS, B2 map at arrival; settings carried over. Check OBJECTIVES shows investigate + locate active and completed B1 history.
10. Proceed to the security checkpoint: no pistol/patient objective appears; locate remains active; OBJECTIVES shows investigate complete after entering security.
11. Pick up the pistol (15/30 ammo); no objective popup; shoot controls work.
12. Reach the scientist and let the briefing play: locate completes on contact; **Release the security interlocks** appears at the lockdown cue and remains incomplete; no speak-with-scientist objective; optional terminal remains hidden until used.
13. Refresh Safari and tap **CONTINUE GAME**: B2 restores (not B1) with health, armor, difficulty, weapons/ammo, objective state and map discovery; briefing does not replay and no duplicate notifications appear.
14. Open Agent Interface → **RESTART CHECKPOINT** → confirm: B2 restores at the newest checkpoint with no duplicate UI/map and working touch controls.
15. Rotate between landscape orientations: viewport/HUD refit; controls and Agent Interface remain usable.
16. Exit to Main Menu (approved confirm) → gate shows saved B2 progress; **CONTINUE GAME** restores B2 again.
17. New Game → **VETERAN**: confirm no map/minimap anywhere in B1/B2, PAUSE button at top-left (10,30CSS anchor), OBJECTIVES default, only OBJECTIVES / SETTINGS tabs, no map settings; settings transfer across B1→B2.
