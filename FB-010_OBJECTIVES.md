# FB-010 — Global Objective Tracking and Progression System

Status: implemented and published for physical iPhone playtest (awaiting Ray's approval).
Baseline: approved FB-009 public playtest (`fb-009-playtest`, commit `3f47e8c`), on top of FB-008 save/checkpoint and FB-007 map systems. No previously approved file was modified.

- Development branch: `freebuff-development`
- Public playtest branch: `fb-010-playtest` (created from `fb-009-playtest`, all FB-009 files kept)
- Public playtest URL: `https://valenzray.github.io/DUMB/playtest_freebuff_b2_objectives_v1.html`
- GitHub Pages source: temporarily `fb-010-playtest` / `/` (legacy build). Rollback: set source back to `fb-009-playtest` / `/`.

## 1. New files

| File | Role |
| --- | --- |
| `freebuff_objective_engine_v1.js` | Reusable, sublevel-independent objective engine (`window.FreebuffObjectives`, schema `DUMB-OBJECTIVES` v1). |
| `freebuff_objective_hud_v1.js` | Reusable notification HUD (`window.FreebuffObjectiveHud`): category + title toasts, queue, dedupe, fade, suppression, optional audio hook. |
| `freebuff_b2_objectives_v1.js` | The only B2-aware objective file (`window.FreebuffB2Objectives`): definitions, live gameplay observer, view model, legacy save derivation, future hooks. |
| `freebuff_b2_save_v2.js` | FB-008 save adapter v2 (`window.FreebuffB2Save`, adapterVersion 2, stateVersion 1). Same save key/document as v1; adds `objectives.engine` capture/restore and legacy handling. |
| `freebuff_b2_agent_v2.js` | Extends the FB-009 host (`window.FreebuffAgentHost`) in place: `hasObjectives()`, `defaultView()`, `getObjectiveView()`, `subscribeObjectives(fn)`, `notificationSuppressed()`, installs the HUD. No FB-009 host code is duplicated or changed. |
| `freebuff_agent_interface_v2.js` | Unified Agent Interface v2 (`window.FreebuffAgentInterface`, version 2). One DOM node, one content area; adds the OBJECTIVES view/tab to the approved FB-009 interface. |
| `freebuff_b2_agent_gate_v2.js` | Launcher gate v2 (`window.FreebuffB2SaveGate`): same gate DOM/behavior as FB-009 v1; loads the objective scripts, save adapter v2, host v2, HUD and interface v2. |
| `playtest_freebuff_b2_objectives_v1.html` | FB-010 playtest page (copy of the FB-009 launcher with gate v2). Keeps the approved FB-008/FB-009 dev save bar (`freebuff_b2_save_dev_v1.js` + `FREEBUFF_FB008_DEV=true`). No FB-010 dev objective controls. |
| `fb010_objective_engine_test.js` | Isolated Node automated tests (18 tests: engine + B2 adapter in a sandboxed fake window). Development branch only; not loaded by any playtest. |
| `FB-010_OBJECTIVES.md` | This document. |
| `FREEBUFF_REPORT.md` | FB-010 section appended at the end only; earlier entries untouched. |

Unchanged dependencies reused as-is: approved B2 scene (`playtest_b2_scientist_v81_scene.html`), `freebuff_save_engine_v1.js`, `freebuff_b2_save_v1.js`, `freebuff_b2_agent_v1.js`, `freebuff_b2_agent_gate_v1.js`, `freebuff_agent_interface_v1.js`, `freebuff_agent_settings_v1.js`, `freebuff_agent_audio_v1.js`, `freebuff_agent_pause_v1.js`, `freebuff_fb008_viewport_v1.js`, Rookie map files (`freebuff_map_v3.js`, `freebuff_b2_map_v3.js`, `freebuff_map_save_v1.js`), `frank_hud_v81_checkpoint_bridge_v2.js`, and all previous playtest pages.

## 2. Architecture

```
B2 gameplay (authoritative)                     Generic layers
  checkpointStatus(), B2BriefingRuntime.audit(),   FreebuffObjectives (engine)
  get(px,pz), activeTerminal, terminalPage                 ^
            |                                              | register/discover/steps/complete
            v                                              |
  FreebuffB2Objectives (B2 adapter) ----------> FreebuffObjectiveHud (toasts)
            |                                              ^
            | viewModel / restoreFromSave                  | notification events
            v                                              |
  FreebuffB2Save v2 (FB-008 document)          FreebuffAgentHost (v1 + v2 hooks)
            |                                              ^
            v                                              |
  FreebuffB2SaveGate (launcher)                FreebuffAgentInterface v2 (MAP / OBJECTIVES / SETTINGS)
```

- Gameplay remains authoritative. The objective layer only reads existing state and reports transitions. It does not open doors, change locks, damage enemies, drive the briefing or complete interlocks.
- The engine has no B2 knowledge. B2 definitions, probes and mappings live only in `freebuff_b2_objectives_v1.js`.

### 2.1 Objective definition format

```js
{
  id: 'b2.example',            // required, must start with "<sublevel lowercased>." (collision guard)
  sublevel: 'B2',              // required
  kind: 'primary' | 'optional',// default 'primary'
  title: 'Short label',        // required
  description: 'Optional one-line explanation.',
  prerequisites: ['b2.other'], // optional; objective stays hidden/pending until all are completed
  steps: [                     // optional; independently tracked sub-objectives
    { id: 'step-a', title: 'Step A' },
    { id: 'step-b', title: 'Step B', optional: true } // optional steps never block the parent
  ],
  condition: function (facts) { return facts.value >= 3; } // optional deterministic completion condition
}
```

- Steps complete in any order. The parent completes automatically only when every required step is done; repeated step calls are safe and do not emit duplicate events.
- Prerequisites are checked on every change. Discovering an objective whose prerequisite is not complete stores it internally as discovered/pending (no notification, not displayed). When the prerequisite completes, the engine activates the dependent and emits its NEW OBJECTIVE notification after the prerequisite's OBJECTIVE COMPLETE notification.
- `complete(id)` from an explicit gameplay event is sufficient for objectives without steps; `evaluate(id, facts)` / `evaluateAll(facts)` use registered conditions.

### 2.2 Engine API (`window.FreebuffObjectives`)

- Factory: `FreebuffObjectives.createObjectiveEngine({now})`
- Register: `registerObjective(def)`, `registerObjectives(list)` (identical re-registration is a safe no-op; conflicting definitions throw).
- Progress: `discover(id)` (idempotent), `updateSubObjective(id, stepId, done)` (idempotent), `complete(id, meta)` (idempotent), `setCondition(id, fn)`, `evaluate(id, facts)`, `evaluateAll(facts)`, `refreshAvailability()`.
- Query: `has(id)`, `getDefinition(id)`, `getObjective(id)`, `getState(id)`, `list(filter)`, `getVisible(sublevel)` (only discovered; active non-completed split primary/optional; completed), `isDiscovered`, `isActive`, `isCompleted`, `isPrerequisitesSatisfied(id)`, `status()`.
- Persistence: `exportState()` / `importState(snapshot, {silent})` (replaces the entire state, so anything discovered or completed after the snapshot disappears; unregistered future-sublevel entries are preserved and re-exported; silent import emits no notifications), `reset()`.
- Events: `on('change'|'discovered'|'activated'|'step'|'completed'|'notification'|'restore'|'reset', fn)` and `onNotification(fn)`; both return unsubscribe functions.
- Hooks: `setSoundHook(fn)` (notification event object; no sound is played by default), `setMapPoiHook(fn)` (optional association hook; unused by default).

State document (`DUMB-OBJECTIVES` v1):

```json
{ "schema": "DUMB-OBJECTIVES", "schemaVersion": 1,
  "objectives": { "b2.secure-security-checkpoint":
    { "discovered": true, "active": true, "completed": false,
      "steps": { "pistol": true, "patient": false } } } }
```

### 2.3 Notification HUD API (`window.FreebuffObjectiveHud`)

- `install({engine, win, isSuppressed, displayMs, fadeMs, dedupeMs, maxQueue, audioHook})` -> controller (`enqueue`, `clear`, `destroy`, `setAudioHook`, `status`); module helpers `clear()`, `setAudioHook(fn)`, `status()`.
- Behavior: category text (`NEW OBJECTIVE`, `OBJECTIVE UPDATED`, `OBJECTIVE COMPLETE`, `OPTIONAL OBJECTIVE`) above the objective title; one toast at a time; 3000 ms readable time then a 350 ms fade; queue up to 8; identical notifications deduped for 4000 ms; no interaction, no pause, no permanent HUD text, no sound.
- Placement: fixed top-center (`top: safe-top + 38px`, width `min(300px, 100vw - 150px)`; portrait: below the top HUD at `safe-top + 144px`). It stays clear of the crosshair, minimap, pause button, status bar and touch controls.
- Suppression (`host.notificationSuppressed()`): Agent Interface open, hidden tab, pistol-pickup cutscene, scientist briefing locked/dialogue, document reading or terminal open. New notifications wait in the queue and show in order when gameplay is visible again.
- Restore/Continue: `restoreFromSave()` clears the HUD and imports silently, so historical notifications never replay.

## 3. Agent Interface integration (v2)

- The approved FB-009 interface DOM is reused: header (title, location, RESUME GAME), nav tabs, RESTART CHECKPOINT, EXIT TO MAIN MENU, one content area, confirm dialogs. The OBJECTIVES view replaces the content area; it is not an overlay on the map.
- Rookie Agent: tabs MAP, OBJECTIVES, SETTINGS; MAP is the default view; opening from the minimap or the compact MAP button keeps the approved access point. Location line and map content come from the approved FB-007 map.
- Veteran Agent: tabs OBJECTIVES, SETTINGS; OBJECTIVES is the default view. The approved PAUSE button (same HUD anchor, position and behavior as FB-009) calls `open('settings')`; on first open the Veteran default view is OBJECTIVES. No map DOM, map tab, map view or map settings exist for Veteran (the Rookie-only minimap rows are removed when there is no map).
- Tab switches only exchange the visible view; `host.leaveInterface()` is not called, so gameplay stays paused. RESUME GAME is the only close control (plus exit).
- View content: sections `PRIMARY OBJECTIVES`, `OPTIONAL OBJECTIVES`, `COMPLETED OBJECTIVES`, each shown only when it has entries. Each item has a checkbox-style marker (`[ ]` / green `✓`), title, optional description, OPTIONAL amber tag, REQUIRES line for prerequisite objectives (with completion marker), and independently marked sub-objective lines. Completed items use subdued green; optional items use the existing amber accent. The list scrolls with touch input inside the existing interface scroll area (`touch-action: pan-y`, event capture isolation), so scrolling never moves the camera or triggers gameplay controls.
- No extra gameplay HUD button was added: Rookie keeps the approved minimap / compact MAP access, Veteran keeps the approved PAUSE button.

## 4. B2 objectives and connected gameplay events

All labels use the actual approved B2 flow; no new story content, dialogue, NPCs or rooms were added.

| Objective id | Kind | Discovered by | Completed / steps by |
| --- | --- | --- | --- |
| `b2.investigate-facility` | primary | B2 gameplay runtime ready (arrival elevator start) | Frank enters the security checkpoint room (`get(px,pz) === security`) |
| `b2.secure-security-checkpoint` | primary | Entering the security checkpoint room; steps update from existing combat state | Steps: `pistol` = `checkpointStatus().picked` (real pistol pickup / cutscene), `patient` = `checkpointStatus().patient === 'dead'` (real combat). Parent completes when both steps are done, in either order |
| `b2.locate-research-personnel` | primary | Entering the briefing passage (`get(px,pz) === brief`) | Approved scientist encounter triggers (`B2BriefingRuntime.audit().guide.triggered`) |
| `b2.speak-with-scientist` | primary, prerequisite: locate-research-personnel | Entering the briefing passage (stored pending, hidden, no notification) | Activates when locating completes; completes when the approved briefing reaches `complete` |
| `b2.release-security-interlocks` | primary, steps `interlock-01` / `interlock-02` | Approved lockdown dialogue cue at 8.556 s while speaking (also ensured at briefing complete) | **Never completed in normal B2.** Both steps stay incomplete; the existing scientist-chamber two-green cutaway does not complete them. Future hooks: `FreebuffB2Objectives.events.interlock('01'|'02'|1|2, {completed:true})` (requires the objective to be discovered; each step independent; parent completes only when both are true) |
| `b2.optional-review-checkpoint-terminal` | optional | SECURITY OPERATIONS checkpoint terminal opened (`activeTerminal === terminalIndex 0`) | A terminal file is opened (`terminalPage >= 0`). Ignoring it does not affect mandatory progression |

- Observation: `FreebuffB2Objectives.install()` wraps the existing `tick` once; every frame calls `observeNow()` which builds a probe from existing global state and calls `syncFromProbe(probe)`. `FreebuffB2Save.saveCheckpoint()` also calls `observeNow()` before capture. `syncFromProbe` is deterministic and idempotent (unit-tested with staged probes).
- `viewModel('B2')` filters displayed entries to the current sublevel and appends prerequisite indicators (`requires`). Completed objective history stays in the engine state and exported document.
- Optional hooks:
  - `FreebuffB2Objectives.hooks.mapPoi.link(objectiveId, poiId, {map})`: only completes a POI that the approved Rookie map has **already discovered** when the objective completes; it never creates or reveals rooms/doors/POIs. Not wired to any objective by default; existing map marker behavior is unchanged.
  - `FreebuffB2Objectives.hooks.audio.set(fn)` / `FreebuffObjectives.setSoundHook(fn)` / `FreebuffObjectiveHud.setAudioHook(fn)`: optional notification sound hook, disabled by default. No sound was added.
- No objective direction arrows, distance indicators, waypoints, routes or Veteran map functionality exist.

## 5. Save and checkpoint integration

- Same save key `dumb_campaign_save_v1`, same FB-008 document (`DUMB-SAVE` v1, `stateVersion` 1), same save engine and checkpoint timing. New optional block: `state.objectives.engine = FreebuffObjectives.exportState()`.
- Checkpoints capture discovered/active/completed objectives, optional progress, individual step flags and prerequisite state through the engine snapshot. The saved gameplay flags (`objectives.completed`, `items`, `enemies`, `npcs`, `checkpointId`) are unchanged.
- Restore (`FreebuffB2Save.restore`, used by RESTART CHECKPOINT, Continue and the FB-008 dev restart) at step 6b calls `FreebuffB2Objectives.restoreFromSave(state, {silent:true})`:
  - If `objectives.engine` is valid: `importState` replaces the whole objective state, so objectives discovered or completed after the checkpoint disappear/revert, step flags restore exactly, and nothing is notified. The HUD is cleared. Repeated restores are idempotent.
  - If the block is absent (valid FB-008/FB-009 save): `legacySnapshot(state)` derives only what the authoritative saved flags prove, and warns `objectives-legacy` in `lastRestore.warnings`:
    - `pistol-acquired` / `items.collected` contains `pistol-b2-security` -> secure step `pistol`.
    - `patient-neutralized` / enemy `b2-patient-01` defeated -> secure step `patient`; both steps -> secure completed.
    - `scientist-briefing-complete` / `npcs['b2-scientist-briefing'].completed` -> investigate, locate, speak completed; secure discovered with its steps; interlocks discovered/active/incomplete.
    - `checkpointId` in `b2-checkpoint-room`, `b2-patient-neutralized`, `b2-scientist-complete` -> investigate completed.
    - Optional terminal objective is not derivable and is not invented; no other history is created.
  - If `objectives.engine` is invalid: safe fallback to the same legacy derivation with warnings (`objectives-legacy`, `objectives:engine-state-<reason>`).
- Continue: gate restores the full state before the runtime becomes ready; briefing completion override still prevents the scientist encounter from replaying; restored objectives match gameplay; no historical toasts replay.
- New Game: new campaign state and fresh objective engine (`objectives.engine` starts with only the entry objective); the FB-009 settings document is separate and preserved; the existing overwrite confirmation is unchanged.
- Objective changes never trigger automatic checkpoints. Automatic checkpoint ids/timing are unchanged (`b2-entry`, `b2-checkpoint-room`, `b2-patient-neutralized`, `b2-scientist-complete`).

## 6. Verification performed (2026-12-20)

Environment: headless Chromium (Playwright 1.66.1) with mobile viewport emulation, local static server. This is browser emulation, **not** physical iPhone or Safari testing.

- Automated engine tests: `node fb010_objective_engine_test.js` -> **18 passed, 0 failed** (engine features: id rules, idempotent register/discover/complete, pending prerequisites and activation order, independent multi-step in either order, optional objectives, conditions, export/import exact replace + future sublevel preservation, reset; B2 adapter via sandboxed vm with staged probes: real event mapping, repeat safety, optional terminal, interlock hooks in either order with parent completion only when both done, legacy derivation cases, silent exact restore, legacy/invalid fallbacks, mapPoi hook, live-global probe).
- Real/staged browser tests on the FB-010 page (local):
  - Rookie: minimap tap opens Agent Interface with MAP selected; tabs MAP/OBJECTIVES/SETTINGS; OBJECTIVES view shows only discovered objectives in the correct sections; tab switching keeps gameplay paused; RESUME closes and resumes; hidden minimap shows compact MAP button which opens the interface (MAP); no extra HUD button exists.
  - Veteran: PAUSE opens OBJECTIVES by default; tabs only OBJECTIVES/SETTINGS; no map DOM/API/settings; tab switches keep pause; RESUME works; EXIT TO MAIN MENU and confirm dialog work; new objective toast appears.
  - Real gameplay events (with staged player positions/aim; existing scene logic executed): pistol pickup cutscene, hostile patient neutralized with real pistol fire (`requestAction`), optional terminal open/read, scientist briefing triggered and completed through its full approved runtime (~46-50 s), objective notifications observed and auto-faded.
  - Notifications: single toast, ~3 s + fade, queue order preserved across suppressed scenes (cutscene, terminal, briefing lock), no duplicate toasts on repeated events, HUD cleared on restore/Continue, zero toasts replayed after restore/Continue/legacy-continue.
  - Checkpoint/Restart via Agent Interface: manual checkpoint saved with pistol step only; later-discovered objectives (optional terminal, locate) and completed optional terminal reverted/disappeared after RESTART CHECKPOINT; secure checkpoint kept `pistol:true, patient:false`; repeated restart produced the same state with no duplicates or toasts.
  - Continue: restored all six objectives, step flags, settings (`display.classic64=false`) and map state; briefing completed state was not replayed and stayed unlocked; interlocks stayed incomplete with both steps false.
  - Legacy save (saved document with `objectives.engine` removed and only FB-008 flags): Continue derived investigate/secure/locate/speak completed and interlocks active/incomplete; optional not invented; warning `objectives-legacy`; no toasts.
  - New Game: overwrite confirm shown with legacy save; after confirm, only `b2.investigate-facility` discovered, new `b2-entry` checkpoint; settings preserved.
  - Rookie map fog-of-war: objective discovery did not add rooms/POIs early (only the existing elevator POI at start; scientist POI appeared from the map's own approval logic).
- Mobile browser emulation (390x844 portrait and 844x390 landscape, touch events via CDP):
  - Portrait rotation warning visible; hidden in landscape; both directions of rotation repeated with the interface open (portrait -> landscape -> portrait -> landscape) kept the interface functional.
  - Long staged objective list (10 extra UI-only objectives, not saved): touch swipe scrolled the list (scrollTop 0 -> 475 in portrait, 471 -> 306 in landscape); camera/player position, look angle, sticks and terminal state did not change.
  - Layout: root/view fit the viewport; tabs inside viewport in portrait; no horizontal document overflow; text wraps without clipping in landscape.
  - After RESUME in landscape, joystick touch moved the player (`pz` 59.30 -> 58.08) and returned to zero on release; use button visible.
  - All interface surfaces use `env(safe-area-inset-*)` via the approved FB-009 interface and viewport code; notch/cutout positions themselves cannot be emulated in headless Chromium.
- Public GitHub Pages URL verified (headless Chromium, mobile emulation, HTTPS): gate loads from `https://valenzray.github.io/DUMB/playtest_freebuff_b2_objectives_v1.html`, Rookie New Game enters B2 and shows the NEW OBJECTIVE toast, minimap opens MAP default, OBJECTIVES view lists "Investigate the facility", tab switches keep the interface open/paused, RESUME works, toast fades; Veteran New Game has no map, PAUSE opens OBJECTIVES with only OBJECTIVES/SETTINGS, tab switching stays paused, briefing-passage entry discovers "Locate surviving research personnel" (3 discovered, 2 active, 1 pending prerequisite), EXIT TO MAIN MENU confirm returns to gate with a saved `b2-entry` checkpoint. Earlier playtest URLs (`playtest_freebuff_b2_agent_interface_v1.html`, `playtest_freebuff_b2_map_v2.html`) still return HTTP 200.

## 7. Known limitations

- Physical iPhone/Safari behavior (real safe areas, iOS touch scrolling momentum, audio unlock, device rotation) is verified by Ray's checklist below, not by automated tests.
- The interlock objective is data/engine-ready but its encounters are intentionally not implemented; no B2 gameplay completes it.
- Legacy saves cannot recover the optional terminal objective (not derivable from stored flags); it simply appears when the terminal is visited again.
- Objective notifications are intentionally deferred while the briefing/dialogue is locked; several queued notifications can therefore play in sequence after the briefing (one at a time, ~3.35 s each).
- Multi-step/optional/prerequisite behavior is demonstrated in the isolated Node tests, plus the optional terminal objective and the real two-step checkpoint objective in B2 gameplay; no development-only objective controls exist in the public playtest.
- The approved FB-009 dev save bar remains in the page (as approved baseline); its buttons overlap the top mission text exactly as in FB-009 and are not part of normal gameplay.

## 8. Future integration (sublevels and events)

1. Add `freebuff_<sublevel>_objectives_v1.js` loaded after the engine and before the save adapter (or extend the gate script list). Register definitions with ids prefixed by the sublevel (for example `B1.example` -> `b1.example`).
2. Inside that adapter, read authoritative gameplay state and call `engine.discover`, `engine.updateSubObjective`, `engine.complete`, or `engine.setCondition/evaluate`. Wrap the gameplay tick (or call `observeNow` from the save adapter) in the same way as B2. Do not put level logic in the engine or interface.
3. For multi-step encounters, call `updateSubObjective` per event; the engine completes the parent when all required steps are true. For prerequisite objectives, discover them when Frank learns of them (pending is hidden and silent until the prerequisite completes).
4. To carry campaign state across sublevels, pass the same engine (or `exportState()`/`importState(silent)`) through the FB-008 save document. `importState` preserves entries for objectives not yet registered (future sublevels); `viewModel(sublevel)` filters display to the current sublevel. Campaign transitions are not implemented in FB-010.
5. Optional: associate an objective with an already-discovered Rookie POI via a `mapPoi.link`-style call; never create or reveal POIs from an objective. Optional notification audio: `engine.setSoundHook` or `FreebuffObjectiveHud.setAudioHook`.
6. Add a save adapter v3 only if the FB-008 document itself changes; keep the same key and keep legacy derivation for old saves.

## 9. GitHub Pages rollback

To restore the approved FB-009 public baseline, set Pages source back to branch `fb-009-playtest`, folder `/` (legacy build) in repository Settings -> Pages (or `PUT /repos/ValenzRay/DUMB/pages` with `source.branch=fb-009-playtest`, `source.path=/`), then request a Pages build. The FB-010 playtest files remain on `fb-010-playtest` and do not affect any earlier playtest URL.

## 10. Physical iPhone acceptance checklist (public playtest)

URL: `https://valenzray.github.io/DUMB/playtest_freebuff_b2_objectives_v1.html` (open directly in Safari, no login or token; landscape, sound on).

Rookie:
1. Select ROOKIE AGENT, tap NEW GAME. A NEW OBJECTIVE toast for "Investigate the facility" appears briefly near the top, then fades without any tap.
2. Tap the minimap: the Agent Interface opens on MAP. Tap OBJECTIVES: only "Investigate the facility" is listed; MAP and SETTINGS still work; RESUME GAME returns to play. Check that switching tabs never lets the game move behind the interface.
3. Walk into the security checkpoint office: an OBJECTIVE COMPLETE toast for "Investigate the facility" and a NEW OBJECTIVE toast for "Secure the security checkpoint" appear in order one at a time.
4. Pick up the pistol on the floor by walking over it (the cutscene plays). After the cutscene, an OBJECTIVE UPDATED toast for "Secure the security checkpoint" appears, and the OBJECTIVES screen shows "Collect the pistol" ticked and "Stop the hostile patient" unticked. Checkpoint save indicates the pistol step.
5. Neutralize the patient with the pistol: an OBJECTIVE COMPLETE toast appears; both steps are ticked in COMPLETED OBJECTIVES.
6. Open the checkpoint terminal (SECURITY OPERATIONS), read a file, close it: OPTIONAL OBJECTIVE "Review the checkpoint terminal" and then OBJECTIVE COMPLETE, with an amber OPTIONAL tag in the list. Skip it on another run and check the mandatory objectives are unaffected.
7. Enter the passage toward the scientist: NEW OBJECTIVE "Locate surviving research personnel". Trigger the scientist encounter (walk to the main exit sign in that passage): after the briefing, check the queued toasts appear in order, "Speak with the scientist" moved to COMPLETED, and "Release the security interlocks." is in PRIMARY with both "Release Interlock 01" and "Release Interlock 02" unticked.
8. Open OBJECTIVES after the briefing: confirm both interlocks remain unticked (the two-green cutscene must not complete them).
9. Settings: change CLASSIC 64 FILTER and HIDE MINIMAP; confirm the small MAP button replaces the minimap and opens the interface. RESUME and confirm normal touch controls (move/look/use).
10. RESTART CHECKPOINT: confirm the warning inside the interface, then verify objective progress reverts to the last checkpoint, objectives found later are gone, and no old toasts replay. Repeat once to confirm no duplicates.
11. Reload the page and tap CONTINUE GAME: progress returns once, no toasts replay, the scientist encounter does not replay, and the interlocks are still unticked.
12. Tap NEW GAME and confirm overwrite: objectives restart with only "Investigate the facility"; your settings remain.
13. Rotate the phone between portrait and landscape at any time: the rotate prompt disappears in landscape; the interface stays usable; the objectives list scrolls with a finger without moving the game.

Veteran:
14. On the main menu select VETERAN AGENT and NEW GAME: no minimap; the compact PAUSE button sits in the minimap's HUD spot.
15. Tap PAUSE: the Agent Interface opens directly on OBJECTIVES with tabs OBJECTIVES and SETTINGS only; no map appears anywhere. Switch tabs (gameplay stays paused), RESUME, and confirm touch controls work.
16. Walk the same route: the same notifications and objective updates appear, with no arrows, distances or waypoints.
17. Use RESTART CHECKPOINT and EXIT TO MAIN MENU from the interface; both still work.

Also confirm earlier public playtests still open: `playtest_freebuff_b2_agent_interface_v1.html`, `playtest_freebuff_b2_map_v2.html`, and earlier approved playtests on this Pages site.
