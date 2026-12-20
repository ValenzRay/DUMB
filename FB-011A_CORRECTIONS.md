# FB-011A — Campaign Integration Corrections and B1 Gameplay Restoration

Date: 2026-12-20  
Status: implementation, local verification and public playtest deployed. Physical iPhone playtest and Ray's approval are pending. FB-012 was not started.

Public playtest (new): https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v2.html  
Previous playtest preserved: https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v1.html

## 1. Summary

FB-011A is a targeted corrective revision of FB-011. The FB-011 campaign architecture (campaign manager, sublevel registration, single `#stage` iframe, save engine, Agent Interface, objective engine + HUD, transition controller) is preserved. No approved HTML, approved JavaScript, approved animation or audio asset, workflow, `main`, or previous playtest page was modified. All changes are new versioned files loaded by the new v2 campaign page; the original v1 page and its dependencies are unchanged.

New runtime files (all on `fb-011a-playtest`):

| File | Bytes | Purpose |
| --- | ---: | --- |
| `playtest_freebuff_campaign_v2.html` | 5,577 | FB-011A campaign gate/page; loads campaign v2 launcher |
| `freebuff_campaign_page_v2.js` | 25,145 | Campaign launcher v2: corrected B1 script wiring, B2 campaign entry, transition objective completion |
| `freebuff_b1_agent_v2.js` | 20,083 | B1 Agent Interface host v2 + rAF/gameplay clock alignment |
| `freebuff_b1_encounter_v2.js` | 16,854 | B1 scripted patient encounter v2 (close activation, autonomous fatal phase, wall/door projectile collision) |
| `freebuff_b1_objectives_v2.js` | 10,745 | B1 objective definitions/observer v2 + save sanitization |
| `freebuff_b1_ui_v2.js` | 1,457 | B1 empty-objectives message `No active objectives.` |
| `freebuff_b1_survivor_audio_v1.js` | 2,268 | Triggers approved survivor recording preload in campaign-started B1 |
| `freebuff_b2_objectives_v3.js` | 17,587 | B2 objectives v3 with FB-011A B1 history and obsolete-B1 sanitization/migration |
| `freebuff_campaign_b2_entry_v1.js` | 4,107 | Campaign-specific B2 entry path: hides dev launcher, auto-runs approved init |
| `FB-011A_CORRECTIONS.md` | this file | FB-011A report |

Documentation handling: `FREEBUFF_REPORT.md`, `FB-011_REPORT_SECTION.md` and `FB-011_CAMPAIGN.md` are preserved unchanged (the separate-report arrangement from FB-011 is retained).

## 2. Root causes and corrections

### Correction A — B1 unarmed punching and Correction B — right-hand interaction animation

**Actual cause (A/B/C shared):** a gameplay-clock mismatch introduced by the FB-011 campaign host. The approved FB-009 pause controller (`freebuff_agent_pause_v1.js`) freezes `performance.now()` and subtracts paused time after resume. Approved B1 starts touch input events with `performance.now()` (`requestAction`, `requestInteraction`, `SurvivorVoice.begin`), but its rAF loop advances those events using the raw requestAnimationFrame timestamp. After the Agent Interface had been opened once, the rAF timestamp remained ahead of the paused `performance.now()` clock, so new touch-started actions expired immediately. This broke punching and right-hand interaction reach (and could corrupt dialogue start timing). It was not an outdated B1 baseline, a missing animation, or an input-binding conflict.

**Fix:** `freebuff_b1_agent_v2.js` wraps `window.requestAnimationFrame` after the approved pause controller is created, so B1 loop callbacks receive `pause.clock()` — the same clock B1 uses to start touch events. The approved pause queue, approved Frank model, HUD arms, punching/interaction animation assets, attack restrictions and restroom guard are unchanged.

**Verified:** after an Agent Interface pause/resume, the mobile `#useButton` attack initiates the approved punch (`punchEvent {side:'right',count:1}`, hand `combat`, strike `right`), returns to idle/`relaxed`; the interaction control plays the open-hand interact pose/reaching/atlas row, opens the door, and returns the hand to relaxed; restroom punching stays blocked and pause blocks attacks.

### Correction C — B1 NPC dialogue and voice audio

**Causes:**
1. The A/B clock mismatch above affected touch-started dialogue interaction and timers after pause.
2. The approved B1 scene only preloads the six survivor recordings when the development tape panel's `#npcAudioLoad` button is clicked. The FB-011 campaign front-end starts B1 directly through the approved `DUMB_GAME.start()` path, which hides the development tape panel. The recordings were therefore never fetched or decoded, so dialogue text could run without the approved voice audio. Initialization order (loading survivor audio before the approved `tapeContext` exists) also had to be respected.

**Fixes:** `freebuff_b1_agent_v2.js` clock alignment; `freebuff_b1_survivor_audio_v1.js` waits for the approved `tapeContext`, then invokes the approved `#npcAudioLoad` handler (click) so the scene's own preload fetches/decodes the bundled `audio/MNT_01.mp3` … `SEC_02.mp3` recordings. It never creates a second audio context and adds no recordings, dialogue or narrative changes.

**Verified:** 6/6 recordings decoded; file clerk (`MNT_01`, then repeat `MNT_02`), research assistant (`RES_01`, with its 1.25 s rise before speech) and injured security officer (`SEC_01`) all start a buffer source through the running approved audio graph while their subtitle is shown and after pausing earlier; pause during dialogue suspends timers/audio without corrupting the active line; each completes, returns gameplay control and records the existing progression flags (`count 1→2→3`, `nextIndex` unchanged on repeat after both clips exhausted). Audio was verified by decoded buffer + running AudioContext + matching buffer-source start through the scene audio graph in browser emulation; physical iPhone speaker audibility is NOT TESTED.

### Correction D — B1 objective discovery and narrative knowledge

**Cause:** FB-011 used B1 objectives v1, which discovered `b1.investigate-facility` and an NPC-location checklist (file clerk in Maintenance, research assistant in Conference Room A, security officer in Security Office) at B1 arrival. That exposed developer knowledge and undiscovered rooms/NPC locations.

**Fix:** new `freebuff_b1_objectives_v2.js`, `freebuff_b2_objectives_v3.js`, `freebuff_b1_ui_v2.js`, and campaign page v2 wiring:
- B1 arrival discovers no objective, emits no notification, and discloses no NPC/staff/room list. The OBJECTIVES tab remains available and shows `No active objectives.` (approved interface appearance otherwise unchanged).
- Routine exploration/NPC conversations create no player-facing objective. Existing internal NPC progression flags are untouched.
- The locked B2 elevator keypad observation is latched when the existing `openSecurity('b2-elevator')` runs while unauthorized. Observations are deferred while the keypad modal is open; after the keypad closes, `b1.find-elevator-code` (`Find the B2 elevator access code`, description `The B2 service elevator keypad requires an access code.`) is assigned. The description does not reveal code, room, location or clue.
- The approved sticky-note clue is purely visual; no new mandatory interaction was invented. Entering the correct code (existing authorization state) completes `b1.find-elevator-code`.
- When access is granted (code accepted or existing encounter unlock), `b1.gain-access-to-b2` (`Gain access to B2`, `Use the service elevator to descend to B2.`) is assigned. It is not completed by proximity or in B1; the campaign page completes it in B2 only after B1 progression is satisfied and the B2 transition initialization succeeds, and the saved arrival state agrees.
- Alternative order: if access is already authorized before the code objective was discovered, no already-satisfied `Find the code` objective is created; repeated keypad use after authorization creates no redundant notifications.
- Existing FB-011 saves: B1 restore strips obsolete `b1.investigate-facility`/`b1.reach-service-elevator` definitions while keeping unrelated progress; B2 restore strips the obsolete definitions, migrates a completed old elevator objective / persistent access flag to completed `b1.gain-access-to-b2` history, and keeps B2 objectives. New saves never register the obsolete definitions.

### Correction E — B1 scripted patient encounter timing

**Causes (approved v81 encounter behavior in the campaign context):** the initial encounter activation was not latched to the established close-proximity + clear-path condition; the fatal phase could depend on proximity/hit/proximity-obstruction gates (including a late gate that left the enlarged head frozen until Frank returned close); and psychic projectiles did not sweep solid walls/closed doors along their whole travel.

**Fix:** `freebuff_b1_encounter_v2.js` reimplements the approved encounter object behavior (same approved model, geometry, movement/planning, recordings, lines, charge/hit times, damage 15/20/25, growth/eyes/glow/burst, rupture, collapse, corpse, elevator unlock and cabin health pickup) with the approved FB-004 rules:
- initial activation latches once at 1.30 world units, requiring `pathClear` (existing `lightLine` + sampled `patientWorldClear` blocking walls, closed doors, furniture); no gaze check;
- before activation the patient exits the elevator and shambles autonomously while the scripted clock holds at `t=2.6` and no dialogue/attack/damage runs;
- after activation the original timeline runs on gameplay dt only; fatal phase starts at `t>=38.1` after the third discharge and recovery/head enlargement/rupture/collapse advance on gameplay time with no proximity, gaze, witness, viewport or line-of-sight gate (existing safe-facing check retained with fallback);
- psychic projectiles sweep travel in 0.02-unit samples and are removed with no damage at solid walls or non-open doors (`wall(x,y)||!doorClear(x,y,.02)`);
- encounter advances only inside the approved loop, so Agent Interface pause freezes timers/audio/animations and resume continues without skipping.

**Verified:** all eight required scenarios were exercised in browser emulation with the real encounter loop (not QA shortcut): remain close (health drops, completion, unlock, health pickup restores to 100); move away immediately; move away during second buildup (t≈23.93); move away during final enlargement (`fatalState=attempt`, `fatalTime≈0.97`); look away during final buildup (facing dot < −0.9); behind intervening wall (blocked line of sight, health 100, all stages/rupture/collapse complete); pause/resume during final buildup (`fatalTime` frozen for 2.4 s while audio context suspended, resumes from same state and completes); Restart Checkpoint then repeat encounter (reset state, one patient/timer set, repeat completes once, zero duplicate HUD events). Projectile collision was additionally tested staged across a closed door and across a wall using the live projectile object (no hit, blocked/reset at door/wall).

### Correction F — remove the intermediate B2 development screen

**Cause:** the approved standalone B2 scene initializes its approved runtime (`B2BriefingRuntime`) only through the `#briefingEnter` handler, and its markup shows the development overlay `#briefingLaunch` (review text, asset-recovery status, ENTER B2 button) until that handler runs. The FB-011 campaign loaded the approved scene and waited for the player to press that development button.

**Fix:** `freebuff_campaign_page_v2.js` loads new `freebuff_campaign_b2_entry_v1.js` only in campaign-entered B2 windows (standalone `playtest_b2_scientist_v81_scene.html` is unchanged). The entry script hides `#briefingLaunch` immediately (hidden + `display:none!important` + style rule) and invokes the approved `#briefingEnter` initialization automatically once the approved model/button is ready, polling until ready. If the browser needs a user gesture for audio (iOS Safari), the same approved initialization handler runs automatically on the first natural touch/pointer/key inside B2; no confirmation screen, button or extra step is added. `loadB2ForTransition` keeps the black elevator fade while B2 initializes, waits for real runtime readiness, observes objectives, completes `b1.gain-access-to-b2` in the live engine, then writes the B2 arrival checkpoint. The previous valid checkpoint is not overwritten until B2 initializes; existing transition failure protection is unchanged. The approved B2 scene still performs its own geometry, camera/player position, audio, touch controls, HUD, unarmed state, difficulty, objectives, map (Rookie), Agent Interface and checkpoint initialization through the approved path.

**Verified:** overlay is hidden (`display:none`), no review/ENTER B2 text is visible, runtime ready and unlocked automatically, and transition/Continue flows initialize B2 without any dev launcher; Retry after simulated failure also bypasses the launcher.

## 3. Source baselines and commit SHAs

Baselines used/inspected:

| Reference | SHA |
| --- | --- |
| FB-011 demonstration branch base (`fb-011-playtest`, also `fb-011a-playtest` base) | `338657d4f4cd8dc97f53c278ea5bd2ec222f812d` |
| Development branch baseline (`freebuff-development`) | `08822d246d5c4ddfd9dfea0369a4bc7254ab8336` |
| FB-010 baseline (documented) | `d37db4b747f213445e689a106b245e778517dd02` |
| Approved B1 `dumb_b1_v81.html` baseline (documented) | `11ae6a37d304054e9b8efc2208cca343e880e13b` |
| Approved B1 front-end baseline (documented) | `846e024294dacc3b10da96da7d982ae540f7d488` |
| Approved B2 scene baseline (documented) | `2b34196202b282de03fe1089b1cc1de9c302a6c2` |

FB-011A commits on `fb-011a-playtest`:

| Commit | Content |
| --- | --- |
| `6edd2d4287f7d30dce5c397884b14e8c1db47c05` | v2 HTML, B1 UI v2, survivor audio preload, B2 campaign entry |
| `5b015f12908a1018f6353d61342ac3e9708e3a0f` | B1 objectives v2 |
| `8a16791d95b252a098023cc9e6ae329a7a74628e` | B1 encounter v2 |
| `aaad13374f7ee5d8290ae793469fd8f3e502ce4f` | B2 objectives v3 |
| `9edcaf3037b9e63c0baff1423e353d711b199189` | B1 Agent Interface host v2 (rAF clock) |
| `7eec66aec9664304528ea22c2a20411f64b54467` | Campaign page v2 (runtime tip at first public verification) |

GitHub Pages: source changed from `fb-011-playtest` (build `1485498457`) to `fb-011a-playtest` (`/`). Verified build: `1486016040` (`built`, commit `7eec66aec9664304528ea22c2a20411f64b54467`). A documentation-only commit follows; the public runtime files are unchanged. Development-branch commit with the same additive files is recorded in the delivery message.

Public delivery verification (2026-12-20, Playwright mobile Chromium 844×390 DPR2 touch):
- HTTP 200 and matching byte sizes/SHA-256 for all nine v2 files, plus `playtest_freebuff_campaign_v1.html` (28,804 B), `playtest_b2_scientist_v81_scene.html`, and `dumb_b1_v81.html`.
- Public v2 probes: B1 punch/door/dialogue/restriction probe 23/23 PASS; campaign/objectives/transition/Continue probe 40/40 PASS; objectives/keypad/transition/overlay probe 26/26 PASS; Veteran/no-map probe 20/20 PASS; public encounter `move_immediate` probe 5/5 PASS. No console errors or page errors were recorded in the public probe logs.
- Public v1 smoke: page loaded, gate ready, New Game reached B1 level 1 started (old FB-011 behavior preserved on the v1 URL).

## 4. Local verification summary (before public deployment)

All tests were run against the local v2 page (`http://127.0.0.1:8137/playtest_freebuff_campaign_v2.html`) with the build's real runtime, in headless mobile Chromium browser emulation (Playwright; viewport 844×390 or stated alternate, DPR2, `isMobile`, `hasTouch`).

| Probe | Result | Coverage |
| --- | --- | --- |
| `probe011a_b1.js` | 23 PASS / 0 FAIL | New Game B1, unarmed, punch via touch after pause, return idle, pause blocks attack, restroom guard, door right-hand open-hand animation + door toggle + return pose, file clerk/research/security dialogue audio start + pause/resume + completion + progression flags, repeat recording |
| `probe011a_obj.js` | 26 PASS / 0 FAIL | empty objectives/no notifications/no leaks, keypad assignment timing/description, wrong/correct code, gain objective not completed in B1, transition completes gain in B2 live engine, overlay hidden/auto B2, health/armor/difficulty transfer, Continue B2 |
| `probe011a_obj2.js` | 15 PASS / 0 FAIL | Veteran empty objectives/no map, code-before-panel no redundant objective, repeated keypad no redundant notifications, legacy FB-011 B1/B2 save sanitization/migration, restore with active code objective, B2 history/objectives preserved |
| `probe011a_enc.js` scenarios: `close` 7, `move_immediate` 5, `move_second` 5, `move_final` 5, `look_away_final` 4, `behind_geometry` 9, `pause_final` 5, `checkpoint_repeat` 7 | 47 PASS / 0 FAIL | All required encounter conditions 26–39 (see table) |
| `probe011bv2.js` | 40 PASS / 0 FAIL | Rookie map B1/B2, Agent Interface, settings transfer, B1 empty objectives, transition hidden overlay, B2 initialization/state transfer/arrival checkpoint, Continue, compact MAP, minimap restore |
| `probe011cv2.js` | 30 PASS / 0 FAIL | B2 security checkpoint/pistol/patient/scientist briefing, B2 objective corrections, B2 Restart Checkpoint, Continue, headings/overlay |
| `probe011dv2.js` | 20 PASS / 0 FAIL | Veteran B1/B2 no map, PAUSE access, interface headings/tabs/settings, transition/transfer, rotation warning portrait↔landscape, B2 controls, Veteran Continue |
| `probe011ev2.js` | 14 PASS / 0 FAIL | Simulated transition failure/error/checkpoint preservation, recovery Continue, Retry transition, B2 Exit to Main Menu, overwrite confirmation, Cancel, New Game overwrite preserving independent settings |
| `probe011fv2.js` | 11 PASS / 0 FAIL | Legacy FB-008 B2-only save, old FB-010 objective snapshot, uninstalled B3 save, portrait gate/confirmation layout |
| `probe011a_misc.js` | 10 PASS / 0 FAIL | Real CDP touch drags on B1/B2 MOVE and LOOK joysticks (including after B1 checkpoint restore and B2 transition), B1 Exit to Main Menu + Continue, B2 audio contexts running, alternate landscape 667×375 |

The stale non-functional/overlay expectations inherited from FB-011 probes were updated only in the new `*v2.js` test copies; the FB-011 probes and logs were left untouched.

## 5. Mandatory acceptance tests

Method key: **BE** = automated browser emulation with actual gameplay state/real loop (Playwright mobile Chromium, touch events via `touchscreen.tap` or CDP touch drag); **STG** = staged state/geometry within the live runtime; **SRC** = source inspection only. Physical iPhone testing was not performed.

| # | Test | Result | Method / evidence |
| ---: | --- | --- | --- |
| 1 | New Game begins in actual B1 gameplay | PASS | BE actual gameplay, local + public: B1 status started, level 1, world true |
| 2 | Frank begins unarmed | PASS | BE: `weapon UNARMED`, `ammo null`, save weapon `unarmed`, no owned weapons |
| 3 | Mobile attack control initiates approved punch | PASS | BE actual touch tap on `#useButton` after pause: `punchEvent {side:'right',count:1}`, hand combat, strike right; local + public |
| 4 | Punch returns to idle/movement pose | PASS | BE: hand pose returns `relaxed`; local + public |
| 5 | Existing punching restrictions remain | PASS | BE: restroom guard blocks attack (`data-v64-punch-blocked=true`, no punch), pause blocks attack; friendly-NPC and scripted-patient protection remain the unchanged approved guard code (not modified) |
| 6 | Door interaction initiates approved right-hand animation | PASS | BE actual touch `#useButton`: pose `interact`, `reaching=true`, interact atlas row, open-hand; local + public |
| 7 | Door functionality remains intact | PASS | BE: target door opens (amount > 0.5) |
| 8 | Interaction animation returns to correct pose | PASS | BE: hand returns relaxed/idle, no reaching left |
| 9 | File clerk dialogue plays correctly | PASS | BE: interaction target, `MNT_01` decoded + buffer source started + subtitle shown; repeat uses `MNT_02` |
| 10 | Research assistant dialogue plays correctly | PASS | BE: `RES_01` after approved rise, decoded + source started + subtitle, pause/resume during line completes |
| 11 | Injured security officer dialogue plays correctly | PASS | BE: `SEC_01` decoded + source started + subtitle, completes, reveal begins |
| 12 | Existing dialogue audio is audible | PARTIAL | BE: all 6 recordings decoded, running AudioContext, buffer sources started through approved graph, subtitles shown; physical iPhone speaker audibility NOT TESTED |
| 13 | Dialogue completion restores normal gameplay | PASS | BE: control returns, pause/canPause available, dialogue sequence clean |
| 14 | Existing NPC progression flags remain functional | PASS | BE: progression count 1→2→3, repeat does not advance count, nextIndex correct, reveal starts at 3 |
| 15 | No objectives appear upon initial B1 arrival | PASS | BE actual gameplay, local + public: engine primary/optional/completed empty |
| 16 | No introductory objective notification appears | PASS | BE: no objective/HUD notification at arrival (Rookie + Veteran) |
| 17 | No NPC locations disclosed | PASS | BE: objective view/DOM has no file clerk/Conference Room A/Security Office/staff list |
| 18 | Empty OBJECTIVES screen shows approved message | PASS | BE: OBJECTIVES tab shows `No active objectives.` (Rookie + Veteran), interface otherwise unchanged |
| 19 | Locked access panel assigns access-code objective at right moment | PASS | BE actual keypad UI: not before; assigned only after locked keypad interaction and keypad close |
| 20 | Objective does not reveal code location | PASS | BE view/DOM inspection: title/description only say keypad requires an access code; no room/clue/code |
| 21 | Discovering/using code completes objective appropriately | PASS | BE: wrong code denied; correct code completes code objective; visual clue alone does not auto-complete |
| 22 | Discovering code before panel creates no redundant objectives | PASS | BE STG/actual order: authorized before keypad discovery; no code objective or NEW+COMPLETE pair created; gain objective assigned |
| 23 | Progression into B2 completes transition objective | PASS | BE: gain active in B1; completed in B2 live engine and saved history only after B1→B2 success; local + public |
| 24 | Objective state survives checkpoint restoration | PASS | BE: B1 active code objective restored via save/Continue; B2 arrival objectives restore via Continue |
| 25 | Obsolete FB-011 NPC-location objectives do not reappear | PASS | BE: new games never register them; migrated FB-011 B1/B2 saves strip them while keeping unrelated progress and B2 objectives |
| 26 | Patient exits elevator autonomously | PASS | BE real loop: exit true while Frank stays at spawn; no dialogue/attack before activation; local + public |
| 27 | Initial activation requires close proximity | PASS | BE real loop: far Frank does not activate; clear close position activates once; local + public |
| 28 | Initial activation does not occur through solid geometry | PASS | STG + live tick: patient/Frank within 1.30 across solid wall, no activation (`playerMoved < 0.05`, `los=false`, `t=2.6`); separate closed-door/wall projectile collision staged checks |
| 29 | All three psychic attack stages progress | PASS | BE real loop: three discharges at real timing in close, moved, and behind-wall runs |
| 30 | Moving away does not suspend encounter | PASS | BE: moved immediately after activation and during second buildup (t≈23.93); all stages and completion still occurred; local + public |
| 31 | Looking away does not suspend encounter | PASS | BE: facing away (dot < −0.9) during final buildup; completion still occurred |
| 32 | Final head enlargement does not freeze indefinitely | PASS | BE: moved away during `attempt` (fatalTime≈0.97) and paused/resumed; enlargement advanced to rupture |
| 33 | Final rupture occurs without renewed proximity | PASS | BE: complete while Frank stayed >8 units behind wall / far away; local + public |
| 34 | Collapse and corpse persistence function | PASS | BE: `fatalState resolved`, `post 4`, fatalFX active; corpse remained after completion; cabin health pickup restored health to 100 |
| 35 | Psychic attacks respect solid walls and closed doors | PASS | BE real loop: behind-wall run health 100 and projectile blocked; close run takes damage; STG live projectile across closed door and wall resets with no hit |
| 36 | Pausing suspends encounter progression | PASS | BE: pause during final attempt for 2.4 s — fatalTime delta < 0.08, state attempt, audio context suspended |
| 37 | Resuming continues encounter progression | PASS | BE: after Resume fatalTime continued from paused value (no skip) and completed |
| 38 | Encounter completion unlocks established elevator progression | PASS | BE: `isAuthorized('b2-elevator')`, `progression.resolved`, B2 ACCESS GRANTED notice, gain objective discovered; B2 transition works |
| 39 | Checkpoint restoration does not duplicate encounter | PASS | BE actual Agent Interface Restart Checkpoint: single B1 frame, state reset (started/activated/done false, step/spoken 0, patient at elevator), then repeat encounter completed once with zero duplicate HUD events |
| 40 | Existing B1 progression initiates B2 transition | PASS | BE actual elevator trip/transition: local + public probes |
| 41 | No intermediate B2 development instructions appear | PASS | BE DOM/body text: overlay display none, no review/asset-recovery text; local + public |
| 42 | No ENTER B2 button appears | PASS | BE: `#briefingLaunch` hidden `display:none`, no ENTER B2 visible; local + public |
| 43 | B2 initializes automatically | PASS | BE: runtime ready, locked false without dev button; local + public |
| 44 | Frank appears at correct B2 arrival location | PASS | BE: world position ≈ (12.6, 83.02) |
| 45 | Health and armor transfer correctly | PASS | BE Rookie (64/17, 72/9, 73/11) and Veteran (55/12, 58/12) local + public |
| 46 | Difficulty transfers correctly | PASS | BE: Rookie/Veteran B1→B2 and Continue; role/headings/difficulty agree |
| 47 | Frank remains unarmed until existing B2 pistol pickup | PASS | BE: B2 arrival weapon `unarmed`, owned empty; checkpoint pistol pickup flow still grants pistol 15/30 |
| 48 | B1 audio and gameplay loops stop | PASS | BE: B1 iframe unloaded/absent, B1 frames 0, B1 audio suspended before unload, only B2 scene frame remains |
| 49 | B2 audio and controls initialize correctly | PASS | BE: runtime ready, mixer contexts running after natural touch, pause/move/look/use controls present and real CDP touch drags move Frank; local |
| 50 | Valid B2 arrival checkpoint created | PASS | BE saveDoc: active `b2-entry`, persistent state/map/objectives stored, B1 arrival preserved |
| 51 | Continue restores correct B2 checkpoint | PASS | BE refresh/Continue: B2 state, health/armor/difficulty/weapon/objectives/map restored; local + public |
| 52 | Transition failure protection remains functional | PASS | BE simulated failure: clear error, previous B1 checkpoint preserved, B2 not partially saved, Continue recovery and Retry transition succeed |
| 53 | Rookie map functions in both sublevels | PASS | BE: B1 geometry discovery/room reveal; B2 floor B2 map restores on Continue; local + public |
| 54 | Veteran has no map functionality | PASS | BE: no map DOM/API/engine in B1/B2, no map checkpoint block, PAUSE access only; local + public |
| 55 | Agent Interface functions in both sublevels | PASS | BE: Rookie MAP/OBJECTIVES/SETTINGS, Veteran PAUSE/OBJECTIVES/SETTINGS; open/resume/restart/exit in B1/B2 |
| 56 | Settings persist across transitions | PASS | BE: classic64 off, minimap size/hide prefs transferred B1→B2 and Continue |
| 57 | Pause and Resume remain functional | PASS | BE: B1 interface pause/resume; B2 pause/resume; encounter timers suspended/resumed |
| 58 | Restart Checkpoint remains functional | PASS | BE: B1 capture/restore via Agent Interface; B2 newest checkpoint restart tested in `probe011cv2` |
| 59 | Exit to Main Menu remains functional | PASS | BE: B1 and B2 Exit confirmations return to gate, B1/B2 unloaded, save preserved and Continue-able |
| 60 | B2 security checkpoint gameplay remains functional | PASS | BE: zone + existing encounter + pistol pickup + checkpoint `b2-checkpoint-room` |
| 61 | B2 scientist briefing remains functional | PASS | BE: briefing runs to completion, guide trigger/lockdown cue; checkpoint `b2-scientist-complete` |
| 62 | Previously requested B2 objective corrections remain intact | PASS | BE: selective objectives, locate completes only on scientist contact, interlock active/incomplete, no speak/pistol/patient/removed objectives, zero duplicate HUD |
| 63 | Both landscape orientations remain functional | PARTIAL | BE: landscape 844×390 and alternate 667×375 functional (touch move, no overflow); portrait warning/restore; physical left/right landscape rotation and safe-area insets NOT TESTED on iPhone |
| 64 | Previously approved public playtest URLs remain accessible | PASS | HTTP 200 public v1 campaign page + v1 smoke gameplay; 200 for approved B1 and B2 pages/assets |

## 6. Known limitations

- All verification was automated or staged in headless mobile Chromium (browser emulation). No physical iPhone/Safari interaction was performed. Items 12 and 63 are intentionally PARTIAL; physical audio audibility, actual touch feel, left/right landscape notch/safe-area behavior, animation appearance on device and performance are NOT TESTED.
- The encounter activation-through-wall check (28) and projectile closed-door/wall checks (35) use staged geometry/state inside the live runtime; the remaining encounter scenarios run the full natural timeline. This is reported as staged testing, not as a physical player run.
- iOS Safari audio gesture behavior is handled by invoking the approved B2 initialization handler automatically on the first natural touch/pointer/key if initial auto-start is blocked; this fallback could not be exercised on physical iOS in this environment (headless Chromium initialized automatically).
- `FREEBUFF_REPORT.md` was intentionally left unchanged; the report is this separate file, matching the FB-011 documentation arrangement.

## 7. Rollback

- **Public playtest rollback (recommended):** in GitHub repository Settings → Pages, change Source branch back to `fb-011-playtest` (path `/`). That branch is unchanged at `338657d4f4cd8dc97f53c278ea5bd2ec222f812d` (Pages build `1485498457`). The v1 campaign URL and all previous playtest files remain valid. The `fb-011a-playtest` branch can stay for inspection; it is additive only.
- **Development rollback:** revert the FB-011A additive commit on `freebuff-development` (or delete the new versioned files listed in Section 1). No approved file or `main` was changed.
- **Runtime files:** all FB-011A behavior is contained in the new v2 files. Removing `playtest_freebuff_campaign_v2.html` and the new v2 scripts restores the prior state without touching `playtest_freebuff_campaign_v1.html` or approved sources.

## 8. Physical iPhone acceptance checklist (for Ray)

Use Safari on the physical iPhone in landscape, sound on, fresh tab (or Continue where noted):

**A — Punch**
1. New Game → B1. Open the Agent Interface once (Rookie minimap / Veteran PAUSE), Resume, then tap the attack control during movement: approved unarmed punch plays with the correct HUD arms and returns to idle/movement.
2. Try punching inside the restroom/entrance zone: punch remains blocked. Confirm pause still blocks attack.

**B — Right-hand interaction**
3. Approach a door and tap interaction: the approved open-hand right-hand motion plays, the door opens/closes, and the hand returns to idle. Try a second interaction; no stuck hand or camera/movement conflict.

**C — NPC dialogue**
4. Find and talk to the file clerk, research assistant and injured security officer: each approved voice recording is clearly audible, subtitle matches, and the game returns to normal control afterward. Repeat one NPC to hear the alternate approved line.
5. Open the Agent Interface during a line, wait, Resume (and adjust a Settings slider): the same line/timing continues correctly with sound.

**D — Objectives**
6. New Game → B1: no objective notification; open OBJECTIVES: it shows `No active objectives.` and no NPC names or rooms.
7. Find the locked B2 elevator keypad: NEW OBJECTIVE `Find the B2 elevator access code` appears with no location clue; enter the correct code: objective completes and `Gain access to B2` appears.
8. (Optional alternative order) Enter the code before ever opening the keypad; no redundant code objective appears. Restart/Continue a save to confirm objective state persists.

**E — Patient encounter**
9. Trigger the scripted patient after all three NPCs. Let the patient exit, stay far at first (no activation), then approach close once to start it. Walk far away and look away during the charge/build-up: the three discharges, final head enlargement, rupture and collapse must finish on their own with no need to return close.
10. Open the Agent Interface during the final enlargement, wait, Resume: the sequence continues rather than skipping; check elevator access unlock and cabin health pickup. Confirm a wall/closed door between you and the patient prevents damage.

**F — Transition**
11. Complete the B2 elevator trip: no development/review screen and no ENTER B2 button; the game goes straight into B2 gameplay. Check health/armor/difficulty transferred, Frank unarmed, B2 controls/audio working, and touch controls after reaching B2 and after Restart/Continue.
12. Rotate portrait↔landscape and check both landscape orientations; then Continue from the main gate and verify the B2 checkpoint restores.
