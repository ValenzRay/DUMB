# FB-017B / FB017.2.0 — Campaign Stabilization Playtest — investigation and test report

Status — Implemented on isolated branch **`fb-017b-playtest`** (from `fb-017-playtest` @ `e6a7e35`; `main` untouched; not merged). Release **FB017.2.0 — Campaign Stabilization Playtest**; entry **`playtest_freebuff_campaign_fb017_v2.html`**. Rollback releases `fb016.1.5` and `fb017.1.0` are preserved unchanged. All automated results below are **headless browser simulation**, not physical iPhone testing.

## 1. Release data

| Item | Value |
|---|---|
| Release | `fb017.2.0` — FB017.2.0 — Campaign Stabilization Playtest |
| Branch | `fb-017b-playtest` (created from `fb-017-playtest` @ `e6a7e35`, no merge to `main`) |
| Entry page | `playtest_freebuff_campaign_fb017_v2.html` |
| Playtest URL | `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb017_v2.html` |
| Rollback entries | `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb017_v1.html` (FB017.1.0) · `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb016e_v1.html` (FB016.1.5) |
| PWA gate / SW | `GATE_VERSION = 'fb017b-boot-1'`; `SW_VERSION = 'fb016-sw-1.0.6'` |
| Inventory | `fb017.2.0`: 166 assets / 26,551,586 B (shell 63 / 2,075,037 B; campaign 103 / 24,476,549 B); `fb016.1.0`–`fb017.1.0` retained; `--check` → `CHECK OK` |
| Diagnostics | opt-in only: append **`?fb017b=diag`** to the entry URL. No debug UI in normal play. |

## 2. Root-cause investigation and classification (against FB016.1.5)

Classification key: **A** confirmed FB-017 regression · **B** pre-existing defect in FB016.1.5 · **C** defect specific to the older B2 gameplay implementation · **D** shared campaign infrastructure defect · **E** unresolved defect requiring additional evidence.

### D01 — Post-import input restoration failure (CRITICAL)
- **Classification: E for the exact physical incident; B for the confirmed latent ordering defect.** Not an FB-017 regression (A ruled out: FB-017 changes are additive outside input logic; shell input code is identical to FB-016E).
- **Evidence:** 17+ real-UI backup import flows re-run on FB017.2.0 under Linux Playwright WebKit with real trusted taps and the iOS audio-gating model (B1 fb017/fb016e backups; B2 fb017/fb016e/later-checkpoint backups; 3 sequential imports in one browser context; repeated transitions). Every nominal flow: backup restored → Continue → entry ready on the first natural gesture → keyboard and synthetic touch joystick movement/camera work. The original physical failure did not reproduce in any automated run (also not on FB017.1.0).
- **Confirmed latent weakness (pre-existing in entry v3):** measured headless timeline: B2 frame appears ~3.8 s after Continue; approved `#briefingEnter` overlay enabled at ~5.9 s; entry v3 loaded at ~7.5 s (≈1.6 s later) and **hid `#briefingLaunch` at load**. A fresh scene tap at frame+1.5 s (before entry v3 loaded) leaves runtime `ready=false` and controls dead; v3 then hid the overlay and showed no prompt, so the scene looked normal with dead controls until another gesture. The approved ENTER tap in that window works only while the button is visible/enabled.
- **Correction:** entry v4 keeps the approved overlay (ENTER B2 button + approved status text) visible until gameplay is truly ready; every trusted touch/click/key/pointerup gesture retries the approved handler; resume guard bounded at 1200 ms; no duplicate listeners or input controllers. B1 entry gate bounds the approved `DUMB_GAME.start()` wait to 8 s and re-enables with visible `TAP TO RETRY` text. FB-016E gesture-gated first-tap entry remains intact.
- **Verified:** tap before entry v4 loads → overlay stays visible with enabled ENTER B2 → next tap starts in 390 ms; early approved ENTER tap before entry v4 loaded starts directly (entry attempts 0, ready); simulated pending resume → visible approved prompt `Audio still suspended — tap again`, ENTER enabled, retry succeeds; simulated hung B1 start → button re-enabled at 8.09 s with `TAP TO RETRY`, retry clears gate and movement works.

### D02 — Intermittent complete loss of B2 audio (HIGH)
- **Classification: E for the intermittent physical incident; D for the confirmed shared campaign audio-init weakness.** FB-017 did not modify audio code; FB-016E and FB-017 share the same ordering.
- **Evidence:** measured old flow: manager injected into B2 ~2.1 s after the frame; entry v3 loaded ~3.7 s after the frame and hid the overlay. Any audio gesture before FB-015 manager injection (or a gesture lost in the pre-entry window) could create/resume raw contexts outside the managed shared context; an interrupted/suspended context had no prompt unless a later pointerdown resumed it. On the physical phone the B1→B2 first playthrough had no sound; a later New Game worked, consistent with context/gesture-order session state.
- **Correction:** `earlyB2Stabilize()` injects the stability helper and the FB-015 shared manager into the B2 window immediately after the scene document completes and **before** B2 campaign boot scripts, so every B2 AudioContext shares the managed context from the start. Entry v4 keeps the approved overlay/prompt visible until audio is running. The stability helper records every constructed context and resumes a suspended shared context on any trusted gesture through the manager unlock path, never against `paused` or `hidden` manager state. No silent failure: a pending resume shows the approved status text and retry works.
- **Verified (automated):** 10/10 fresh B2 entries (5 WebKit-gated + 5 Chromium) show `fb015=optimized-B2`, `contextsCreated=1`, `audioStats.contexts=1`, manager `running`, zero audio errors. Idle context suspension → trusted tap → `running` (resumesAllowed increases, resumeFail 0). Visibility hidden → context suspended; visible → resume blocked outside gesture (expected in iOS model); trusted tap → `running`, entry ready, touch joystick movement works. Repeated manager unlock attempts never create duplicate contexts.
- **Uncertainty:** the phone-only intermittent event itself was not reproduced; physical retest across first-playthrough/no-audio/new-game conditions is required before claiming resolution.

### D03 — Intermittent scientist encounter progression freeze (CRITICAL)
- **Classification: C (old B2 gameplay implementation) for the confirmed lock mechanism; E for the exact physical trigger.**
- **Evidence (source + fault injection):** the old B2 encounter state machine has no timeout/recovery. Waiting→intercom needs `audioReady` (triggered ∧ arrived ∧ buffer ∧ `ac.state==='running'`); intercom→speaking needs `audioStarted`; speaking→complete needs `src.onended`. `locked()` = triggered ∧ ¬completed gates movement, tick, actions and closes `mainExit`. If the shared context is suspended/interrupted at arrival or mid-speech, the encounter stays locked forever with no recovery. Fault injection reproduces the mechanism: suspending the context during the walk leaves state `waiting`, locked=true; suspending mid-speaking leaves state `speaking`, locked=true, `onended` never fires.
- **Correction (FB-017B copy of old B2 scene only; no model/route/map/entity/HUD redesign):** bounded recovery inside the encounter runtime:
  1. Window audio outage (`waiting`/`intercom`, `arrived`, `audioStarted=false`): after 1 s show `TAP TO ENABLE SOUND — BRIEFING CONTINUES WITHOUT AUDIO IN Ns`; after 15 s of game-time stall enter silent-caption playback using the approved 39.63 s dialogue timeline (full line durations, no skipped dialogue), then complete normally.
  2. Speaking audio suspended/interrupted or `onended` never fires: after 15 s suspended game-time (or duration+15 s wall), switch to caption playback from the current line position and finish.
  3. Guided walk/route stall: retry `planPath` at 1.5 s; if still blocked or any non-dialogue guide stage stalls ≥25 s, reset the encounter to retryable (player keeps control, can walk closer and retry). No bypass of completion requirements.
  4. Normal audio path unchanged: real audio plays, `audioFallback=false`, `recoveries=0`.
- **Verified:** normal run completed in 58 s (notice→approaching→waiting→wave→walk→dialogue→intercom→speaking→complete), locked=false, main exit gates open, 0 recoveries. Walk-suspend fault: completed with 1 recovery, fallback→complete = 39.75 s (full briefing length), exit unlocked, locked=false, post-completion tap resumed context. Speak-suspend fault (at ~5 s speech): fallback after 15 game-seconds stalled (≈31 s wall at slow headless frame rate), remaining fallback→complete 34.64 s (≈39.6 s total dialogue), completed, exit unlocked, post-completion tap resumed context (`resumeFail=0`). Headless frame-time capping makes game-time thresholds longer in wall time; on a 60 fps phone the bounds are 15 s / 15 s / 25 s.

### D04 — Missing B2 enemies and NPCs (CRITICAL)
- **Classification: C — specific to the older B2 gameplay implementation, not an infrastructure defect and not an FB-017 regression.**
- **Authoritative source inventory (old B2 scene/bridge used by FB017.1.0):**

| Area | Entity | Expected | Observed in FB017.2.0 |
|---|---|---|---|
| `main` (Main circulation perimeter corridors) | none by design in this old B2 build | 0 | 0 — empty area is the old build's content gap |
| `security` | hostile patient `b2-patient-01` @ (16.5, 64.6) | dormant, hp 100 (rising only on existing encounter trigger) | dormant hp 100, (16.5, 64.6) in 10/10 runs and after security/b2 backups restore |
| `security` | static guard models (2) @ (11.25, 64.75), (17.42, 67.65) | present, source `drawActors()` | present in source; no public state getter; drawn by bridge |
| `security` | pistol pickup @ (11.40, 66.05) | present, `picked=false` | present in source; `weapon.owned=[] equipped=unarmed` in 10/10 runs |
| chamber | scientist NPC (encounter trigger) | present, 5,036-triangle approved mesh, dialogue 39.63 s | ready, mesh 5036 triangles, route clear in 10/10 runs; normal encounter completes |

- **Isolation checks:** no stale entity state from achievements or previous campaigns: 5 WebKit-gated + 5 Chromium repeated transitions all start with fresh patient dormant hp100, route clear, weapon unarmed; scientist-completed backup restores `completed=true, locked=false`; security backup restores player at security with patient/weapon state intact; no replacement enemies/NPCs added; no B2 map/floor-plan change.
- **Disposition:** the empty main circulation area is obsolete B2 scope, deferred to B2 Final Integration V1.1 (not reconstructed here; B2 speedrun benchmark not finalized).

## 3. Files

New (6 + folder): `freebuff_campaign_page_fb017b_v1.js` (FB-017B launcher copy: new scene path, early B2 manager injection, entry v4, bounded B1 start, diagnostics bridge); `freebuff_campaign_b2_entry_v4.js` (entry overlay/gesture/prompt hardening + 1200 ms guard); `freebuff_fb017b_b2_stability_v1.js` (B2 context tracking, bounded gesture resume, diagnostics fields); `freebuff_fb017b_page_v1.js` (opt-in `?fb017b=diag` panel + status bridge); `fb017b/playtest_b2_scientist_v81_scene.html` (old B2 scene copy, only bounded encounter recovery + `<base href="../">`); `playtest_freebuff_campaign_fb017_v2.html` (FB017.2.0 entry).

Modified: `tools/fb016_generate_inventory.js` (ENTRY fb017.2.0, FB-017B files and FB-017.1.0 rollback entry retained); `pwa/releases.json` (generated release fb017.2.0, prior releases kept); `pwa/sw.js` (1.0.6); `pwa/index.html` (gate version); `DEVELOPMENT_STATUS.md`; `FREEBUFF_REPORT.md`; this report. **Unchanged (verified by git diff):** all FB-016/FB-017 achievement registry/tracker/page/adapter/backup/UI files, dossier renderer v3, original old B2 scene, FB-016E shell/entry, FB-017.1.0 shell/entry, shared audio manager/mixer (FB-015), and `main`.

## 4. Automated test results (headless; NOT physical iPhone)

Environment labels: **WK-gated** = Playwright WebKit (Linux, headless) with real trusted touch taps and iOS AudioContext gesture-gating model; **CR** = Chromium desktop headless (no iOS gate); all viewport 844×390, DPR 2, touch enabled.

| Matrix / scenario | Result | Notes |
|---|---|---|
| **A. Fresh campaign** — New Game from title confirm | PASS (automated) | Shell confirm → B1 starting, no error; preserved 10 unlocked achievements |
| A — full legitimate B1 completion + B1 dossier in FB017.2.0 | NOT RUN | B1/scene/dossier code unchanged; FB-017A/iPhone verified B1. Automated flow used the real recovered B1 report fixture (dossier rendered, Continue→B2) |
| A — recovered report/dossier → Continue → B2 | PASS | Report phase shown, Continue click → B2 frame in ~4.0 s WK |
| A — B2 audio initialization | PASS | `optimized-B2`, manager running, contextsCreated=1, audioStats contexts=1 |
| A — initial scientist encounter normal | PASS | 58 s, 5,036-triangle mesh, full audio path, fallback=false, recoveries=0, locked=false, exit gates open |
| A — enter main circulation / walk-through | NOT RUN (walk) | Main exit gates verified unblocked (`exitBlocked=false`, `mainBlocked=false`) after completion; scripted walk through door not performed |
| A — entity population | PASS (old-B2 inventory) | 10/10 repeated runs: patient dormant hp100, scientist ready 5036 tris, route clear; guards/pickup verified by source + bridge draw path (no inspectable public state) |
| A — movement / camera | PASS | B2 touch joystick move + look and keyboard turn; B1 keyboard move/turn; B1 touch joystick move/look |
| A — interaction | NOT RUN (separate) | Covered by earlier physically verified FB-017A; not separately automated in FB017.2.0 |
| **B. Repeated campaign** | PASS (5 WK-gated + 5 CR B2 transitions) | Seeded recovered B1 report → Continue → fresh B2 each time; entry ready attempts=1 on first gesture, 1 context, 0 errors, patient dormant, progress 10 unlocked with 0 missing; 5 full New Game+B1 completions NOT RUN |
| **C. Achievement persistence** | PASS (preservation) | 10 preset unlocks (incl. 8 FB-017 ids + base) preserved across 5 WK + 5 CR loops and across New Game confirm, 0 missing; separate-run Anti-Social/People Person earning re-test NOT RUN here (logic untouched; physical FB-017A verified); keyed storage prevents duplicates |
| **D. Backup import** | PASS | 6 distinct fixtures + 3 sequential imports in one WK-gated browser context: FB-017 B1, FB-017 B2, FB-016E B1, FB-016E B2, security checkpoint, scientist-completed checkpoint. All restored, Continue worked, entry ready attempts=1 / B1 gate cleared, keys/touch move+look worked, 1 audio context, no errors (only unrelated TLS character texture warnings in B1 vendor art) |
| **D. Achievement merge on import** | PASS (message + prior shared logic) | Sequential imports reported 10 then 8 device-only achievements kept (the 2 base ids present in the FB-016E backup stayed merged); merge logic file unchanged |
| **E. Session lifecycle** — reload / Continue | PASS | Page reload with active campaign → title menu Continue valid; backup import after existing campaign activity (same context) PASS |
| E — idle audio interruption → recovery | PASS | suspend shared ctx → trusted tap → running; entry ready=true |
| E — background/foreground (synthetic visibility) | PASS | hidden → ctx suspended; visible → resume attempted outside gesture (blocked in iOS model, expected); trusted tap → running, entry ready, joystick movement works |
| E — manager pause + suspend | OBSERVED | Stability helper skips resume while paused; a pre-existing approved B2 listener still resumed the context on tap while pause flag stayed true (not changed by this release); real pause UI path NOT RUN |
| E — B1 entry start hang | PASS | simulated hanging start → `TAP TO RETRY — B1 entry start timed out` at 8.09 s → retry succeeded, movement works |
| **F. Audio / cinematic fault injection** | PASS | (1) pre-entry scene tap at frame+1.4 s → overlay remains visible, audio context running (1 ctx), next tap starts; (2) early ENTER button before entry v4 load → ready; (3) pending resume → visible approved prompt, enabled button, retry succeeds; (4) walk-suspend → prompt/countdown then fallback completes with 39.75 s full timeline; (5) speak-suspend → fallback completes remaining timeline; (6) post-completion gesture resumes audio |
| **G. Dossier regression** | PASS (unchanged files) | `freebuff_dossier_renderer_v3.js`, achievement registry/tracker/page/backup/UI unchanged vs `fb-017-playtest` (git diff empty; registry 16 FB-017 ids; B1 Speed Runner thresholdInfo 106000 ms measured); recovered B1 report rendered 681 chars with SPEED RUNNER, PAPER TRAIL, PEOPLE PERSON, ANTI-SOCIAL present; full self-test T1–T19 NOT RE-RUN in FB017.2.0 |
| G — legitimate B2 completion / B2 dossier | BLOCKED (old B2) | Old B2 has no legitimate completion/report route (obsolete gameplay); no fabricated result; scientist-completed checkpoint restore verified state-only |
| Rollback entries (FB-017.1.0 / FB-016E) | PASS (WK-gated import smoke) | Old entry loads old scene URL, entry v3, FB-017.0 backup imports and gameplay works |
| PWA installed update path | NOT RUN | Inventory/gate/SW updated and `--check` OK; no installed-PWA/device update test performed |
| Physical iPhone Safari | NOT RUN | Requires user acceptance testing |

Diagnostic evidence files are in `/workspace/chats/e4aa7e73c3b3418da7baf877/scratch/testenv/results/` (`fb017b_smoke.json`, `fb017b_d01.json`, `fb017b_d03_normal.json`, `fb017b_d03_walk_suspend.json`, `fb017b_d03_speak_suspend.json`, `fb017b_repeat_webkit.json`, `fb017b_repeat_chromium.json`, `fb017b_lifecycle2.json`, `fb017b_resumefail.json`, `fb017b_b1retry.json`, `fb017b_import_*.json`, `fb017b_import_repeat.json`, `fb017b_newgame.json`, `fb017b_rollback_*.json`).

## 5. Achievement and dossier preservation
- All 16 FB-017 achievement definitions and IDs remain in the untouched registry (`fb017-b1-*` ×8, `fb017-b2-*` ×8); conditions/evaluation, permanent unlocks, idempotent unlocks, backup merge, legacy safeguards, run isolation and B1 Speed Runner threshold **106,000 ms (01:46)** are unchanged files.
- Dossier renderer v3, FB-014 report page, achievement engine, backup module and OPTIONS UI are byte-identical to FB-017.1.0 (empty diff); no visual changes were made. The new page only adds an opt-in `#fb017bDiag` chip when `?fb017b=diag` is present (verified absent without flag, present with flag).

## 6. Diagnostic instrumentation (opt-in)
`?fb017b=diag` shows a small read-only chip: release, mode/level, save checkpoint, entry version/ready/attempts/overlay/gesture/error, audio ctx state/paused/hidden/context count/error count, stability tracked context states/gestures/resume failures, FB-015 injection status, scientist state/guide/locked/fallback/recoveries, patient state, init error count. Default play shows no debug UI. `window.FreebuffFB017B.status()` / `window.FreebuffFB017BShell.diagnostics()` expose the same data without UI.

## 7. Remaining defects, limitations, deferred items
- The physical iPhone intermittent incidents (D01 exact cause, D02 no-audio first playthrough, D03 freeze trigger) were not reproduced in headless WebKit/Chromium; corrections close confirmed ordering/locking mechanisms, but physical verification is required.
- Old B2 content gaps are deliberate scope: empty main circulation, one hostile patient, static guard models, no rescue/boss/health kit/B2 completion report; B2 dossier completion and B2 speedrun benchmark remain BLOCKED/deferred to B2 Final Integration V1.1.
- FB-016E/FB-017 entry behavior remains available through rollback entries; both load shared unchanged files.
- Headless WebKit timing is slower than a phone (game time is dt-capped; fallback bounds are game-time 15 s / 15 s / 25 s).
- Synthetic visibility override and manager pause/suspend are simulation, not iOS system interruptions.

## 8. Rollback
- Open `playtest_freebuff_campaign_fb017_v1.html` (FB017.1.0) or `playtest_freebuff_campaign_fb016e_v1.html` (FB016.1.5) directly; both remain served from the repository.
- To switch the public Pages root back: set Pages source to branch `fb-017-playtest` (FB017.1.0) or `fb-016e-playtest` (FB016.1.5); no files were deleted and `main` is untouched.
- Compatible backups remain readable in both directions (FB-016E backups imported into FB017.2.0 and FB-017 backups imported into rollback entries tested in headless WebKit).

## 9. Physical iPhone acceptance checklist (concise)
1. Open the FB017.2.0 playtest URL in Safari; confirm Options → ABOUT shows Release `fb017.2.0`.
2. Import an FB-017/FB-016E backup via OPTIONS → SAVE MANAGEMENT; Continue; confirm first tap starts B2/B1, movement/camera/action work without reload/relaunch.
3. Tap the scene immediately while B2 is still loading; confirm the approved ENTER B2 overlay/prompt stays visible and works.
4. Start a clean campaign (New Game) through B1 → dossier → Continue into B2; confirm B2 ambience/audio is audible on the first playthrough; repeat once after closing/reopening or switching apps.
5. Trigger the scientist encounter; confirm normal cinematic plays with audio and returns control; then test a phone call/background interruption during the walk or dialogue and confirm the countdown prompt/silent-caption fallback completes and unlocks the exit (≤~15 s stall + briefing time).
6. Background/foreground in B2; confirm audio resumes on the next tap and controls respond.
7. After completing the briefing, check the main B2 circulation area: the old B2 build has no entities there by design; confirm patient/guards/pickup in Security and presence of scientist mesh.
8. Import backups repeatedly in one session; confirm achievements remain merged/permanent and controls work each time.
9. Use `?fb017b=diag` only if reporting an issue; include the chip text/screenshot.
