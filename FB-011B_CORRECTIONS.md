# FB-011B — B2 Arrival Initialization and Objective Completion Corrections

Public playtest (FB-011B): **https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v3.html**

Baseline: `fb-011a-playtest` at `d0d203351ab7fa555eb37f0ef8fefc1748a18d14`.
Development branch: `freebuff-development`. Playtest branch: `fb-011b-playtest`.
All FB-011B runtime changes are additive versioned files. Approved FB-007–FB-011A files, `main` and GitHub Actions workflows were not modified. Previously published playtests (`playtest_freebuff_campaign_v1.html`, `playtest_freebuff_campaign_v2.html`) and their dependencies remain in place.

## 1. Root cause of the B2 arrival initialization failure

FB-011A `freebuff_campaign_b2_entry_v1.js` called `document.getElementById('briefingEnter').click()` from a timer, outside any user gesture. The approved B2 standalone handler creates an `AudioContext`, awaits `ac.resume()`, decodes the briefing audio, and only then sets `B2BriefingRuntime.ready = true`.

On iOS Safari, `AudioContext.resume()` called outside a trusted user gesture stays pending. The approved handler's private `gateBusy` flag remained `true`, and `launchButton.disabled` stayed `true`. Therefore the first real touch could not retry, and the gameplay `tick()` (gated by `ready`) never ran. The B2 elevator interior rendered, but movement, camera, interaction, door state and the arrival sequence were not operational.

This was reproduced in an automated WebKit-like audio model: a Playwright Chromium page with an injected `AudioContext` whose `resume()` remains pending outside a trusted gesture (`test-tools/probe011b_ios.js MODE=v2`, 2/2 reproduction checks PASS). This is browser emulation, not physical iPhone Safari testing.

## 2. Root cause of the missing access-code objective completion

The FB-011A Post-it interaction opened the readable `codeNote` overlay, but it was visual only. The FB-011A objective observer completed the code objective only from `authorizeDevice`/`isAuthorized('b2-elevator')` or encounter progression. Opening the Post-it never set an access-code discovery event, so `Find the elevator access code` remained active until code entry.

FB-011A also used two separate objectives (`b1.find-elevator-code` then `b1.gain-access-to-b2`) instead of one progressive primary objective with steps.

## 3. Exact corrections implemented

### Correction A — B2 arrival initialization and readiness
New `freebuff_campaign_b2_entry_v2.js`:
- Hides the standalone development launcher immediately. No intermediate ENTER B2, difficulty or confirmation screen is shown.
- Installs an `AudioContext.prototype.resume` guard. Outside a trusted gesture, a prompt rejection is raced after 350 ms instead of leaving a never-settling promise. On browsers that allow audio automatically, the approved handler initializes normally. On gesture-gated browsers, the approved handler's own catch re-enables `#briefingEnter` and releases its busy gate.
- Never clicks `#briefingEnter` from a timer on a gesture-gated browser. On the first natural trusted `touchend`/`click`/`keydown`, it invokes the existing approved handler synchronously inside the gesture. Synthetic (`isTrusted === false`) clicks from the automatic attempt are ignored. No new user interaction or button was added.
- `isReady()` means operational gameplay: approved runtime `ready`, not locked, finite player pose (`px`, `pz`, `ang`, `pitch`), `tick` present, and `FreebuffB2Save.isGameplaySafe()` true. Rendering the interior is not enough.
- Hard model/audio load errors are exposed so the campaign page keeps the previous valid checkpoint.

New `freebuff_campaign_page_v3.js` transition/Continue path:
- Waits for B2 entry readiness. While gesture-gated, the previous valid B1 checkpoint remains active and the B1 objective stays active until B2 is operational.
- Only after readiness does it complete `Access the B2 elevator` in the live B2 objective engine, verify B2 gameplay is still safe, and commit the `b2-entry` / `Entered B2` checkpoint.
- Continue restores B1/B2 state and uses the same readiness path. It never treats rendering alone as success.
- Transferred persistent health, armor, difficulty, settings and progression are preserved. Frank remains unarmed with no pistol auto-grant; the pistol is still acquired through the existing B2 security checkpoint.
- Existing failure/retry/recovery behavior is preserved. Old FB-011A B2 saves recover safely: the B2 scene is only reachable through a successful B1→B2 transition, so legacy B1 access evidence maps to completed history and unrelated B2 progress is preserved.

### Correction B — global objective completion contract
New `freebuff_objective_contract_v1.js` (DOM-free, storage-free):
- Every registered player-facing objective has a stable ID, discovery/assignment event, explicit completion binding (`event` or `condition`), authoritative gameplay event/state, persistent completion state and checkpoint restore behavior.
- Multi-step objectives require `completion.kind = 'steps'` and a valid binding for each required step. The approved FB-010 engine completes the parent when all required steps are done.
- `validateEngine(engine, {warn, source})` checks every registered objective and required step. Missing or invalid bindings are reported in the validation report; a single dev `console.warn` is issued. Nothing is shown to the player during gameplay.
- Future/unfinished content uses `future: true` hooks. These are documented separately in the report and are never completed by the preview.
- Existing internal gameplay flags remain independent of player-facing objective visibility.

### Correction C — progressive B1 `Access B2` objective
New `freebuff_b1_objectives_v3.js`, B1 save adapter v2 and B2 objectives v4:
- Primary objective `b1.access-b2`, title `Access B2`, sublevel B1.
  - Step `find-elevator-code`: `Find the elevator access code`.
  - Step `access-b2-elevator`: `Access the B2 elevator`.
- Stage 0: no active objectives; OBJECTIVES shows “No active objectives.”
- Stage 1: existing `openSecurity('b2-elevator')` actually opens the locked keypad panel → `panelSeen` latch. When the keypad closes, the approved engine assigns `Access B2` with step 1 visible and step 2 progressively hidden.
- Stage 2: existing `openInspect('codeNote', ...)` actually opens the readable Post-it (`inspecting === true`) → `codeSeen` latch. Step 1 completes immediately in the engine; the existing approved HUD queues the `OBJECTIVE UPDATED` notification while the readable overlay is open and shows it after it closes. Step 2 is revealed; the parent stays active. No reopen of the Agent Interface or second Post-it interaction is needed. Walking near or looking toward the note does not register discovery.
- Repeated Post-it/keypad interactions are idempotent: no duplicate objective entries, no repeated completion notifications, no reset of completed steps.
- Alternative order: reading the Post-it before the keypad latches `codeSeen` internally with no objective assignment and no notification. Later keypad discovery assigns `Access B2` with step 1 already satisfied silently and step 2 active; no revisit or redundant NEW+UPDATED sequence.
- Code-entry fallback: existing `authorizeDevice`/`isAuthorized('b2-elevator')` (or the encounter's access grant) satisfies code discovery without reading the Post-it.
- Stage 3: entering the code keeps the parent and `Access the B2 elevator` active; the existing patient encounter and elevator access conditions are not bypassed.
- Stage 4: only after real B1 elevator departure, successful B2 initialization and live B2 objective update `FreebuffB2Objectives.engine.updateSubObjective('b1.access-b2','access-b2-elevator',true)`, the approved engine completes step 2 and parent `Access B2`. The completed objective appears in `COMPLETED OBJECTIVES`, is removed from active objectives and is included in the valid B2 arrival checkpoint. It is never completed if B2 initialization fails.
- The Post-it location, appearance, text (`B2 / 3148`), code and readable presentation were not changed. No new mandatory interaction was added.

## 4. Revised B1 objective definitions and gameplay event bindings

| Objective / step | Stable ID | Assignment / discovery | Authoritative completion event |
|---|---|---|---|
| `Access B2` (primary) | `b1.access-b2` | Existing keypad interaction (`openSecurity('b2-elevator')`) or existing access grant | Parent completes in FB-010 engine when both required steps are complete |
| `Find the elevator access code` | `find-elevator-code` | Keypad discovery / parent assignment | Readable Post-it opened (`openInspect('codeNote')` sets `inspecting`), or code-entry fallback: `authorizeDevice`/`isAuthorized('b2-elevator')` accepted / B1 encounter access grant |
| `Access the B2 elevator` | `access-b2-elevator` | Progressive disclosure after step 1 completes | Campaign page after real B1 departure + B2 gameplay entry ready: `FreebuffB2Objectives.engine.updateSubObjective('b1.access-b2','access-b2-elevator',true)` before the B2 arrival checkpoint |

B2 objectives (unchanged behavior, v4): `b2.investigate-facility` completes on entering the security checkpoint zone; `b2.locate-research-personnel` is assigned at arrival and completes on actual scientist contact/briefing; `b2.release-security-interlocks` has documented future hooks (`FreebuffB2Objectives.events.interlock('01'|'02',{completed:true})`) and is never completed in this preview; `b2.optional-review-checkpoint-terminal` completes when the checkpoint terminal page opens. Routine actions (pistol, ammo, health, ordinary doors, routine enemies) have no player-facing objectives.

## 5. Save compatibility and restoration

- B1 save adapter v2 (`freebuff_b1_save_v2.js`, adapterVersion 2) uses the existing `DUMB-SAVE` v1 document/key and stores `objectives.discovery = {panelSeen, codeSeen}` alongside the approved engine snapshot.
- B1 restore clears the HUD silently, imports the exact snapshot plus latches, strips obsolete `b1.investigate-facility` / `b1.reach-service-elevator`, migrates `b1.find-elevator-code` / `b1.gain-access-to-b2` to `b1.access-b2`, and never replays historical notifications.
- Restoring an earlier checkpoint restores the earlier objective state. Continuing a completed B2 arrival checkpoint restores completed `b1.access-b2` history silently and does not reactivate it. New Game resets campaign objectives while preserving independent settings.
- B2 legacy saves (FB-008/FB-010/FB-011/FB-011A) are recognized and migrated in place without deleting unrelated progress. A legacy B2 save derives completed `b1.access-b2` history because the B2 scene is only reachable after the B1→B2 transition. Existing independent settings remain preserved.
- Invalid/future-sublevel saves (for example B3) are never interpreted as B1/B2 and are not silently deleted.

## 6. New and modified files

New files only on `fb-011b-playtest` (added to `freebuff-development`):
- `freebuff_objective_contract_v1.js` — objective contract registry and validation v1.
- `freebuff_b1_objectives_v3.js` — progressive B1 objective definitions, observer, migration and contract.
- `freebuff_b1_save_v2.js` — B1 save adapter v2 with discovery latches.
- `freebuff_b2_objectives_v4.js` — B2 objectives v4, B1 migration, contracts and future interlock hooks.
- `freebuff_campaign_b2_entry_v2.js` — gesture-safe B2 entry, resume guard and operational readiness.
- `freebuff_campaign_page_v3.js` — campaign page v3 with contract loading, B2 readiness gate and stage-4 completion.
- `playtest_freebuff_campaign_v3.html` — public FB-011B playtest page.
- `FB-011B_CORRECTIONS.md` — this report.

Approved baseline files were not modified. Previously published v1/v2 HTML pages and their dependencies remain unchanged.

## 7. Commit SHAs and deployment

- FB-011A baseline: `fb-011a-playtest` tip `d0d203351ab7fa555eb37f0ef8fefc1748a18d14`.
- FB-011B runtime/deployment commit on `fb-011b-playtest`: `c7e7e8e3dba42e7f7e35a5d8e3786c0ce3263a73` (seven runtime/page files above; documentation commit follows it on the same branch).
- Development code commit on `freebuff-development`: `4609a82fdf50887d0d5daf41526a9102d32cdf94` (parent `e7f2b5423109478a6115d3b966859c7137e70478`; documentation commit follows it on the same branch).
- GitHub Pages source: `fb-011b-playtest`, path `/`, `legacy` build. Public page: `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v3.html`.

## 8. Acceptance-test results (items 1–64)

Method key: **A** = automated Playwright Chromium mobile emulation against the campaign page; **S** = staged setup using the existing campaign test/staging hooks, with real keypad/Post-it/UI interactions where applicable; **W** = automated WebKit-like gesture-gated `AudioContext` simulation; **M** = static/code inspection. Physical iPhone/Safari testing was **NOT TESTED**; no physical-device claim is made.

| # | Check | Result | Method / evidence |
|---:|---|---|---|
| 1 | New Game through actual launcher | PASS | A: gate → New Game → difficulty → Skip Intro; `probe011b_obj.js`, `probe011b_rookie.js`, `probe011b_ev2.js` |
| 2 | Complete required B1 progression through actual gameplay | PARTIAL | A/S: keypad, Post-it, code entry and encounter probes pass; full natural B1 start-to-finish run used staged progression (`fb011lib.stageB1`), not an unassisted playthrough |
| 3 | Enter B1 service elevator | PASS | A/S: real elevator trip/transition trigger; `probe011b_obj.js`, `probe011b_ios.js` |
| 4 | Established departure presentation | PASS | A/S: approved transition code unchanged and observed; no new screen added |
| 5 | Automatic transition into B2 | PASS | A/W: `probe011b_obj.js`, `probe011b_ios.js` (v3 12/12); physical Safari NOT TESTED |
| 6 | No intermediate development screen | PASS | A: overlay hidden, no ENTER B2/difficulty/confirmation; `probe011b_ios.js` |
| 7 | B2 arrival sequence begins | PASS | A/W: simulated iOS pending-audio path and Chromium auto-init; physical NOT TESTED |
| 8 | B2 elevator doors open | PASS | A/W: after operational entry, `#useButton` opens arrival door; `probe011b_ios.js` |
| 9 | Movement joystick functions | PASS | A: touch/pointer emulation after arrival and Continue; `probe011b_ios.js`, `probe011b_b2.js`; physical touch NOT TESTED |
| 10 | Camera joystick functions | PASS | A: look input changes view; `probe011b_ios.js`; physical touch NOT TESTED |
| 11 | Frank exits elevator | PASS | A: movement from arrival elevator to corridor after door opens; `probe011b_ios.js` |
| 12 | Normal interaction functionality | PASS | A: use/interaction after arrival; `probe011b_ios.js`, `probe011b_b2.js` |
| 13 | Unarmed before pistol | PASS | A: no auto-grant; `weapons.owned=[]`, `equipped='unarmed'`; `probe011b_b2.js`, `probe011b_obj.js` |
| 14 | Acquire pistol through security checkpoint | PASS | A: existing pickup path; `probe011b_b2.js` (30/30) |
| 15 | Complete security checkpoint encounter | PASS | A: existing encounter; `probe011b_b2.js`, `probe011b_enc.js` |
| 16 | Proceed to scientist | PASS | A: existing route; `probe011b_b2.js` |
| 17 | Scientist briefing functions | PASS | A: approved briefing/runtime; `probe011b_b2.js`, `probe011b_enc.js` |
| 18 | Agent Interface after transition | PASS | A: B2 Agent Interface opens and updates; `probe011b_b2.js`, `probe011b_vet.js` |
| 19 | Transferred health, armor, difficulty, settings | PASS | A: arrival persistent state and independent settings verified; `probe011b_obj.js`, `probe011b_legacy.js`, `probe011b_rookie.js`, `probe011b_vet.js` |
| 20 | Valid B2 arrival checkpoint created | PASS | A/W: checkpoint written only after operational readiness; simulated gesture-gated path passes |
| 21 | Reload public playtest and Continue | PASS | A: local and public URL reload/Continue probes; see public verification section below |
| 22 | B2 initializes correctly after Continue | PASS | A/W: `probe011b_obj.js`, `probe011b_ios.js`, `probe011b_b2.js` |
| 23 | Movement/camera remain functional after Continue | PASS | A: `probe011b_ios.js`, `probe011b_b2.js`; physical NOT TESTED |
| 24 | Restart Checkpoint restores playable B2 | PASS | A: `probe011b_obj.js`, `probe011b_b2.js` |
| 25 | Begin B1 with no active objectives | PASS | A: `probe011b_obj.js` (OBJECTIVES shows no active objectives) |
| 26 | Discover access keypad | PASS | A: real keypad interaction; `probe011b_obj.js` |
| 27 | `Access B2` assigned | PASS | A: keypad close assigns primary; `probe011b_obj.js` |
| 28 | Code-discovery step active | PASS | A: step 1 visible, step 2 hidden; `probe011b_obj.js` |
| 29 | Interact with existing Post-it | PASS | A: real `codeNote` interaction; `probe011b_obj.js` |
| 30 | Readable Post-it opens | PASS | A: existing readable overlay opens; `probe011b_obj.js` |
| 31 | Code-discovery step completes immediately | PASS | A: step 1 checked immediately; `probe011b_obj.js` |
| 32 | Elevator-access step becomes active | PASS | A: step 2 revealed and active; `probe011b_obj.js` |
| 33 | Parent objective remains active | PASS | A: `b1.access-b2` still primary; `probe011b_obj.js` |
| 34 | Repeated Post-it/keypad interactions do not duplicate notifications/steps | PASS | A: repeat-interaction checks in `probe011b_obj.js` |
| 35 | Enter correct code | PASS | A: existing keypad code entry; `probe011b_obj.js`, `probe011b_enc.js` |
| 36 | Existing B1 progression intact | PASS | A: encounter/patient timing + keypad/authorization checks; `probe011b_enc.js`, `probe011b_obj.js` |
| 37 | Successful transition into playable B2 | PASS | A/W: operational readiness verified before checkpoint; `probe011b_ios.js` |
| 38 | Elevator-access step completes | PASS | A: live step update after transition; `probe011b_obj.js` |
| 39 | `Access B2` parent completes | PASS | A: approved engine completes parent; `probe011b_obj.js` |
| 40 | Completed objective preserved in history | PASS | A: B2 COMPLETED OBJECTIVES shows `Access B2` with both steps; `probe011b_b2.js`, `probe011b_obj.js` |
| 41 | No stale B1 objective active in B2 | PASS | A: primary active list contains no `b1.*`; obsolete IDs absent; `probe011b_b2.js` |
| 42 | Post-it discovered before keypad | PASS | A: alternative-order test; `probe011b_obj.js` |
| 43 | No premature objective assignment | PASS | A: no objective or notification before keypad; `probe011b_obj.js` |
| 44 | Keypad discovered afterward | PASS | A: later keypad assignment; `probe011b_obj.js` |
| 45 | Code-discovery step already satisfied | PASS | A: step 1 pre-satisfied silently; `probe011b_obj.js` |
| 46 | No Post-it revisit required | PASS | A: no revisit; `probe011b_obj.js` |
| 47 | Correct code entered without Post-it (separate test) | PASS | A: code-entry fallback; `probe011b_obj.js` |
| 48 | Code entry satisfies code discovery | PASS | A: `isAuthorized`/grant fallback; `probe011b_obj.js` |
| 49 | Checkpoint restore restores objective states | PASS | A: exact snapshot + discovery latch restore and earlier-state restore; `probe011b_obj.js` |
| 50 | Continue does not reactivate completed B1 objectives | PASS | A: completed history restored silently; `probe011b_obj.js`, `probe011b_b2.js`, `probe011b_legacy.js` |
| 51 | New Game resets objective progression | PASS | A: New Game reset while settings persist; `probe011b_ev2.js`, `probe011b_rookie.js` |
| 52 | Obsolete FB-011A entries do not persist incorrectly | PASS | A: migration/strip checks; `probe011b_obj.js`, `probe011b_b2.js`, `probe011b_legacy.js` |
| 53 | B1 punching remains functional | PASS | A: `probe011a_b1.js` 23/23 on v3 |
| 54 | B1 interaction animation remains functional | PASS | A: `probe011a_b1.js` 23/23 |
| 55 | B1 NPC dialogue remains functional | PASS | A: `probe011a_b1.js` 23/23 |
| 56 | B1 patient encounter timing remains corrected | PASS | A: `probe011b_enc.js` 7/7 |
| 57 | Rookie map functionality | PASS | A: `probe011b_rookie.js` 40/40 |
| 58 | Veteran map restrictions | PASS | A: `probe011b_vet.js` 20/20 |
| 59 | Pause and resume functionality | PASS | A: `probe011a_b1.js`, `probe011b_vet.js`, `probe011b_rookie.js` |
| 60 | Settings persistence | PASS | A: `probe011b_rookie.js`, `probe011b_vet.js`, `probe011b_legacy.js`, `probe011b_ev2.js` |
| 61 | Both landscape orientations | PASS | A: viewport emulation at 844×390 and 667×375; physical device rotation/safe-area NOT TESTED |
| 62 | Actual touch-control event handling | PARTIAL | A: Playwright touch/pointer emulation only; physical iPhone multi-touch/Safari gestures NOT TESTED |
| 63 | Previously published playtest URLs remain accessible | PASS | Public HTTP verification: v1 and v2 pages return 200 with preserved content |
| 64 | Scope restrictions respected (no new FB-012 content) | PASS | M: additive files only; no V5 patients, nurse escort, rescue, miniboss, interlock encounter, boss, B3, engine optimization or new narrative |

### Automated evidence logs
Local probes all passed: `probe011b_obj.js` 56/0; `probe011b_ios.js` reproduction 2/2 and v3 12/12; `probe011b_b2.js` 30/30; `probe011b_enc.js` 7/7; `probe011a_b1.js` 23/23; `probe011a_misc.js` 10/10; `probe011b_vet.js` 20/20; `probe011b_rookie.js` 40/40; `probe011b_ev2.js` 14/14; `probe011b_legacy.js` 11/11. Logs are under `test-tools/probe011b_*.log` and `probe011a_b1.log`/`probe011a_misc.log`.

### Public deployment verification
The public URL is verified against the actual GitHub Pages build (not just HTTP 200): page title/version, `freebuff_campaign_page_v3.js` reference, new runtime files, and public Playwright probes. Details are recorded in the delivery report.

## 9. Known limitations

- No physical iPhone/Safari test was performed in this environment. WebKit audio gesture behavior was simulated; actual iOS audio unlock, safe-area layout, touch feel and device orientation remain for Ray's physical acceptance.
- Acceptance item 2 used staged B1 progression for the full transition path; individual keypad, Post-it, elevator, encounter and B2 systems were exercised by automated gameplay probes.
- `b2.release-security-interlocks` remains an active documented future objective. Its two interlock encounters are not implemented and are not completed. The B2 research/personnel and checkpoint terminal objectives follow the existing approved B2 content.
- The existing FB-011A defective B2 save has no separate arrival-sequence replay evidence; recovery treats the B2 scene state as reachable only after B1 transition and restores a playable B2 arrival with completed B1 history. Unrelated campaign progress is preserved.

## 10. GitHub Pages rollback instructions

To roll back the public playtest URL:

1. In GitHub: **ValenzRay/DUMB → Settings → Pages → Build and deployment**. Set **Source** to **Deploy from a branch**, branch **`fb-011a-playtest`**, folder **`/`** (previous FB-011A source, build `1486032952`, commit `d0d203351ab7fa555eb37f0ef8fefc1748a18d14`).
2. Or for the earlier FB-011 baseline: branch **`fb-011-playtest`**, folder **`/`** (tip `338657d4f4cd8dc97f53c278ea5bd2ec222f812d`, build `1485498457`).
3. Wait for the Pages build to finish, then reload `playtest_freebuff_campaign_v3.html` (it will no longer exist on that source) or use the v2 URL: `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v2.html`.
4. No runtime file deletion is needed: all FB-011B files are additive and safe to leave on their branches.

## 11. Short physical iPhone acceptance checklist

1. Open the public FB-011B URL in Safari, start New Game, choose difficulty and skip/play the intro.
2. Confirm B1 starts with no active objectives.
3. Find and touch the B2 elevator keypad; confirm `Access B2` and `Find the elevator access code` appear.
4. Find and touch the Post-it (`B2 / 3148`); confirm the readable note opens, the code step checks off, `Access the B2 elevator` appears and the parent stays active.
5. Close/reopen the Agent Interface and repeat the Post-it touch; confirm no duplicate entries or notifications.
6. Enter `3148` at the keypad, complete the existing B1 patient encounter/progression and enter the service elevator.
7. Confirm the approved fade/departure presentation and automatic B2 arrival with no ENTER B2/development screen.
8. Touch the screen once if needed for audio unlock; confirm the arrival doors open, the movement and look sticks work, and the use/interact control works.
9. Exit the arrival elevator, move and look around B2, and confirm the Agent Interface opens. Confirm `Access B2` is in completed history and no B1 objective is active.
10. Confirm Frank is unarmed until the existing security checkpoint pistol pickup; acquire the pistol, complete the checkpoint encounter and reach the scientist briefing.
11. Reload the page and choose **Continue Game**; confirm B2 initializes with working movement, look and interaction.
12. Use **Restart Checkpoint**; confirm it restores a playable B2 state.
