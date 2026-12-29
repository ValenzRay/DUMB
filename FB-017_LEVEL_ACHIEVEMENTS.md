# FB-017 · D.U.M.B. Level-Specific Achievement System (B1 + B2) — implementation & completion report

Status — Implemented and verified in desktop Chromium simulation on isolated branch **`fb-017-playtest`** (created from the approved FB-016E tip `98bb6bc`; `main` untouched; **not published, not merged into `main`**). Release id **`fb017.1.0`**; entry page `playtest_freebuff_campaign_fb017_v1.html`. Physical iPhone verification is outstanding (checklist in §9). FB-016E / fb016.1.5 rollback is preserved (§10).

## 1. Release information

| Item | Value |
|---|---|
| Release id | `fb017.1.0` — "FB-017 level-specific achievements (B1 + B2)" |
| Branch / baseline | `fb-017-playtest`, parent `98bb6bc` (FB-016E / fb016.1.5 approved baseline) |
| Playtest URL (once published) | `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb017_v1.html` |
| Self-test URL | `…/playtest_freebuff_campaign_fb017_v1.html?fb016=selftest` (existing T1–T19) |
| Rollback entry (kept) | `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb016e_v1.html` and release `fb016.1.5` |
| PWA gate | `pwa/index.html`: `GATE_VERSION = 'fb017-boot-1'` (no gate logic change) |
| Service worker | `pwa/sw.js`: `SW_VERSION = 'fb016-sw-1.0.5'` (FB-017 shell files added to the shell list) |
| Inventory (`pwa/releases.json`) | release `fb017.1.0`: **160 assets / 25,840,699 B**; shell 57 / 1,364,150 B; campaign 103 / 24,476,549 B; `fb016.1.0`–`fb016.1.5` retained; `--check` result: `CHECK OK`. |
| Publication state | **Not published.** This workspace holds an anonymous HTTPS clone without push credentials and no GitHub Pages switch mechanism; the commit exists only on the local branch. Publishing requires the owner's credentials (§8). |

### Files

New (9): `freebuff_campaign_page_fb017_v1.js` (shell copy of the FB-016E shell with the FB-017 page module wired in), `playtest_freebuff_campaign_fb017_v1.html` (entry), `freebuff_dossier_renderer_v3.js` (copy of the approved renderer v3 with the Personnel Commendations block), `freebuff_fb017_achievement_registry_v1.js`, `freebuff_fb017_achievement_tracker_v1.js`, `freebuff_fb017_b1_adapter_v1.js`, `freebuff_fb017_b2_adapter_v1.js`, `freebuff_fb017_bootstrap_v1.js`, `freebuff_fb017_page_v1.js`.

Modified (7): `freebuff_fb016_backup_v1.js` (achievement merge on import: device unlocks kept, backup-only unlocks added, counts returned as `achievementsMerge`), `freebuff_fb016c_ui_v1.js` (backup/restore wording says achievements are merged; restore message reports kept achievements), `freebuff_fb016c_test_v1.js` (T13 release-id regex accepts `fb\d{3}\.\d+\.\d+`), `pwa/index.html` (gate version only), `pwa/sw.js` (SW version + shell list), `pwa/releases.json` (regenerated), `tools/fb016_generate_inventory.js` (FB-017 entry, FB-017 shell files, FB-016E rollback kept).

Not changed: B1/B2 level layouts, enemy behaviour, cinematics, dialogue, movement, encounter durations, combat balance, and the dossier design outside the Personnel Commendations section. The approved `freebuff_fb016*` shells, renderer v3 original, B1/B2 save adapters and game scenes are untouched.

## 2. Achievement catalogue

All 16 definitions are registered; names are the exact display names. Order in the dossier: left column top-to-bottom = codes 1–4, right column = codes 5–8.

| Code | Display name | Id | Evaluation | Requirement | State in fb017.1.0 |
|---|---|---|---|---|---|
| B1-01 | ANTI-SOCIAL | `fb017-b1-anti-social` | completion | Complete B1 without speaking to any of the three NPCs | Verified real (bench runs) |
| B1-02 | PEOPLE PERSON | `fb017-b1-people-person` | completion | Speak to File Clerk, Research Assistant, Injured Security Officer in one run | Verified real |
| B1-03 | PAPER TRAIL | `fb017-b1-paper-trail` | completion | Read all 3 B1 terminals | Verified real |
| B1-04 | SPEED RUNNER | `fb017-b1-speed-runner` | completion | Complete B1 ≤ measured threshold (106,000 ms) | Verified real |
| B1-05 | NOT A SCRATCH | `fb017-b1-not-a-scratch` | completion | Complete B1 with no actual damage | Verified real |
| B1-06 | EMPLOYEE ORIENTATION | `fb017-b1-employee-orientation` | immediate | ≥95 % of the unique 381-slice orientation-video timeline while eligible | Verified real (363/381) |
| B1-07 | YOU’RE SO VAIN | `fb017-b1-youre-so-vain` | immediate | Use the restroom mirror and trigger Frank’s mirror line | Verified real |
| B1-08 | LEAVE NO STONE UNTURNED | `fb017-b1-leave-no-stone-unturned` | completion | All 3 terminals + 7 documents + 14 accessible rooms in one run | Verified real |
| B2-01 | MY HERO! | `fb017-b2-my-hero` | completion | Free the restrained patient and complete her rescue sequence | **Blocked** — no rescue sequence in baseline |
| B2-02 | SUSPICIOUS | `fb017-b2-suspicious` | completion | Complete B2 without freeing the patient | **Blocked** — no B2 completion/report in baseline |
| B2-03 | AGAINST ALL ODDS | `fb017-b2-against-all-odds` | immediate | Beat the cargo-elevator boss without damage | **Blocked** — no boss in baseline; hook reports unavailable |
| B2-04 | HOUSEKEEPING | `fb017-b2-housekeeping` | completion | Eliminate every hostile in B2 including the boss | **Blocked** (boss missing); hostile ids are stable (`b2-patient-01`) |
| B2-05 | OLD SCHOOL | `fb017-b2-old-school` | immediate | Defeat a hostile using only unarmed attacks (mixed damage rejected) | **Verified real in live B2 gameplay** (§6.5) |
| B2-06 | MEDICAL RECORDS | `fb017-b2-medical-records` | completion | All 5 B2 terminals + all 19 B2 documents | **Blocked** — no B2 completion evaluation in baseline |
| B2-07 | CODE BLUE | `fb017-b2-code-blue` | completion | Complete B2 without using a health kit | **Blocked** — no health-kit hooks; no B2 completion |
| B2-08 | DISCHARGED | `fb017-b2-discharged` | completion | Complete B2 ≤ measured threshold (fastest verified + 60 s, margin provisional) | **Blocked** — no B2 completion; threshold unavailable |

Mutual exclusion: B1-01/B1-02 and B2-01/B2-02 are mutually exclusive *per run*; once unlocked, both are permanent and can coexist in the permanent collection from different runs. B1-01 is evaluated only when the run recorded zero NPC conversations (any conversation makes both ineligible for that run).

## 3. Architecture

- **Definitions — `freebuff_fb017_achievement_registry_v1.js`.** Single source of truth: level metadata, ordered achievement definitions (`code`, `title`, `description`, `id`, `evaluation: 'completion'|'immediate'`, `check(run, trigger, ctx, api)`), inventories (terminals, documents, rooms, NPCs, hostiles), layout order and speed thresholds. `registerLevel(def)` validates the whole definition before mutating state (a bad level cannot leave partial entries). Levels B1 and B2 are registered by this file; `registerLevel` accepts further levels unchanged (unit test registers a synthetic `B3`). IDs are stable, prefixed `fb017-<level>-<slug>`.
- **Tracking — `freebuff_fb017_achievement_tracker_v1.js`.** In-memory current run (`beginRun`, `restoreRun`, `freeze`, `clear`, `snapshot`, timer `addTime`, idempotent `recordNpc/Terminal/Document/Room/Damage/Mirror/EnemyDamage/HostileDefeated/KitUsed/Rescue/Boss`, 96-hex-char TV coverage bitmap with 381 slices / required 362 = 95 % rounded up, `evaluateCompletion`, immediate checks on defeat/boss events). Unlock calls go through the approved FB-014 achievement engine (`ach.unlock`), which is idempotent and persists in the existing `dumb_campaign_fb014_v1` store (`achievements.unlocked`); unlock status only changes presentation — no toast is queued for FB-017 unlocks (`notify:false` on definitions; verified in import merge test).
- **Timer rules.** A run starts when the level window is live and in normal control (B1 adapter attach / B2 adapter `inControl`) and accumulates per tick only while the run is not frozen, paused, in a cinematic/cutscene, hidden/backgrounded, or before first movement control; the B1 completion instant is the start of the B1→B2 completion transition (transition closing), when the run is frozen. Intro cinematics, title/loading and background time are excluded. Mandatory scripted gameplay (B1 patient encounter, B2 recovery cutscene before hostile state) is part of the run.
- **Adapters — `freebuff_fb017_b1_adapter_v1.js`, `freebuff_fb017_b2_adapter_v1.js`.** Injected into the real level windows. B1: NPC dialogue completion (resolves the lexical `SurvivorVoice` binding used by `freebuff_b1_survivor_audio_v1.js`, lazily re-checked every frame), terminal/document use, room enter, actual damage, mirror line, TV eligibility (in orientation room, TV in FOV, unobstructed, playing, control not paused/hidden), checkpoint `capture`/`restore` integration via `state.fb017Run`. B2: observes `FrankHUDB2State.capture()` per tick (patient hits and HP drop classify unarmed vs other: punch 10 HP = unarmed, pistol 20 HP = other), `hostile → falling/dead` after player damage = defeat of the stable id `b2-patient-01`; hooks rescue/boss/health-kit remain unattached and report `hooks:{rescue:false,boss:false,healthKit:false}`.
- **Page module — `freebuff_fb017_page_v1.js`.** Owns the live tracker, level readiness, run lifecycle, completion freeze, `prepareReport` hook for the renderer (evaluates completion and appends `report.achievements`), dossier entry lookup, synthetic preview API (`previewDossier`) for development only, and `status()`.
- **Presentation — `freebuff_dossier_renderer_v3.js` (copy).** `#fb014Commendations`: 2 columns × 4 rows, `grid-auto-flow: column`, all 8 names always rendered. Earned = dark ink `rgb(33,27,19)` (square marker `#1a140d`); unearned = faded `rgba(43,37,28,.42)`. No glow, cards, neon or toasts. A permanent `SYNTHETIC PREVIEW — NOT GAMEPLAY DATA` banner marks preview reports; its only layout rule is a taller sheet for the synthetic banner so all 8 names fit without scrolling.
- **Save / import.** Run progress lives inside the checkpoint state (`state.fb017Run`) captured by the existing B1/B2 save bridges; permanent unlocks live in the existing progress doc. Legacy saves without `fb017Run` restore playable but **unverified** (`legacy:true`): no NPC/terminal/document/room/TV history is fabricated and the run can never unlock anything; the level-entry checkpoint (`b1-arrival` / `b2-entry`) restores a verified empty run. Import merges achievements: the device record is kept, backup-only unlocks are added, counts are reported, no duplicates are created and re-importing the same backup adds nothing; old backups without achievements apply without losing device unlocks.

## 4. Benchmarks and thresholds

Method: real gameplay through the real entry page with real input events (touch/keyboard through Playwright Chromium, 844×390 landscape, 2× DPR, persistent profile). The B1 minimal legitimate route: keypad PIN 3148 → call lift → lift patient encounter survived (dodge, health 100) → lift to B2. Timer = first normal movement control → level-completion transition start.

| Run | Elapsed (ms) | Notes |
|---|---|---|
| bench_r1 | 76,362 | 3/8 earned at completion (B1-01, B1-04, B1-05 under the then 150 s provisional threshold) |
| bench_r2 | 76,102 | — |
| bench_r3 | 75,792 | **fastest verified** |
| **Threshold** | **106,000 ms** | `ceil((75,792 + 30,000) / 1000) × 1000` = 106 s, rounded up to the next whole second |

- Registry `SPEED.B1 = {fastestVerifiedMs: 75,792, marginMs: 30,000}`; `thresholdInfo('B1')` → `{thresholdMs: 106,000, source:'measured', fastestVerifiedMs: 75,792}`.
- Post-change live check (`bench_main8`, new run with 8 unlocks already stored): `lastEval {ok:true, verified:true, elapsedMs:77,150, thresholdMs:106,000, unlocked:[]}` — 77.150 s did not re-unlock SPEED RUNNER and the measured threshold is the one applied.
- **B2 threshold: unavailable.** No B2 completion path exists in the approved baseline, so no legitimate B2 completion can be timed. `thresholdInfo('B2')` → `{thresholdMs:null, source:'unavailable'}`; DISCHARGED cannot be earned. Margin rule (fastest verified + 60 s, provisional pending owner approval) is implemented and unit-tested (unit test configures a threshold and re-evaluates).

## 5. Test results

All tests run against the real FB-017 entry page served locally from `dumb/`.

| Suite | Result | Scope |
|---|---|---|
| `tracker_unit.js` | **78 / 78 pass** | Registry/layout/inventories; positive and negative path for all 16 definitions; mutual exclusivity and permanence; TV slices, duplicate frames, required 362; idempotent unlocks; `notify:false` (0 queued); legacy/unverified runs yield no unlocks; snapshot/restore round-trip and sanitising; timer rules; extensibility (`B3`); B2 threshold unavailable → configured. |
| `live_test.js` | **14 / 14 pass** | Backup build with FB-017 unlocks, tamper rejection (integrity), merge counts, union without duplicates, device record kept, re-import idempotent, old progress doc and old backup without achievements, reload → recovered report with 8/8 earned, exact display names, dark/faded styling, not synthetic. |
| `legacy_live.js` | **12 / 12 pass** | 8 seeded permanent unlocks survive New Game; TV live eligibility, coverage growth, suspension on look-away, pause suspends sampling **and** timer, resume continues both; checkpoint `state.fb017Run` capture; legacy mid-level restore playable but unverified with zero fabricated history; verified restore returns the exact run (runId, rooms, TV coverage, elapsed) and the timer continues. |
| FB-016C self-test (`?fb016=selftest`, T1–T19) on the FB-017 entry | **19 / 19 pass** | Existing shell/PWA/UI regression checks on the FB-017 entry (§5.4). |
| Real B1 runs (`run_b1.js`) | 6 runs | §5.1 |
| Live B2 Old School run | pass | §5.2 |

### 5.1 Real B1 gameplay runs

| Run | Route | Elapsed | Result |
|---|---|---|---|
| bench r1–r3 | minimal legitimate completion | 76.362 / 76.102 / 75.792 s | benchmark (§4) |
| full_r1 | all 14 rooms, 3 terminals, 7 documents, 3 NPCs dialogue, mirror, orientation TV | 336,603 ms | TV 363/381 (≥362); unlocked B1-03 and B1-08 on top of earlier unlocks; 7 B1 codes stored |
| people (probe10) | 3 NPC dialogues + reveal + encounter survived + lift | 156,766 ms | 3 NPCs recorded (`maintenance`, `research`, `security`); **B1-02 PEOPLE PERSON unlocked** (8/8 stored) |
| zero_0 (fresh profile) | idle at spawn 70 s, 1 NPC dialogue, no terminals/docs/TV/mirror, took all 3 encounter hits (health 40), slow | 187,569 ms | unlocked **none**; npcs `["research"]`, damaged true; report shows 0/8 (artifact `B1_dossier_0of8_real.png`) |
| zero_1 (seeded 1 unlock) | same zero route | 193,997 ms | unlocked none; report 1/8 (`B1_dossier_1of8_real.png`) |
| zero_4 (seeded 4 unlocks) | same zero route | 179,152 ms | unlocked none; report 4/8 (`B1_dossier_4of8_real.png`) |
| bench_main8 (8 unlocks stored) | minimal completion | 77,150 ms | unlocked none; report 8/8 (`B1_dossier_8of8_real.png`) |

### 5.2 Real B2 gameplay run (OLD SCHOOL)

From the recovered report → Continue → real B2 scientist scene (adapter `attached:true, inControl:true`, `verified:true` run, `legacy:false`). All actions were real key events (no dev teleport; `checkpointJump` was not used): walked from the start cell through the corridor to the pistol using `w/a/s/d/q/e` (opened the doorway with `f` when the door was the centre target), picked the pistol up with `f` aimed at it, waited through the 4 s recovery cutscene (patient hostile, pistol equipped), stowed the pistol with `h` (`armed:false`, `equipped:'unarmed'`), then kept the patient on the reticle and punched with `f` (10 unarmed hits of 10 HP; patient neutralised; health 28 %, no pistol round fired, `rounds:15`).

Evidence: `FreebuffFB017B2.status()` → `observed {hits:10, hp:0, state:'dead'}`; run `enemies {"b2-patient-01":{"unarmed":true,"other":false,"defeated":true}}`, `hostileDefeated ["b2-patient-01"]`; `lastUnlock` = `{id:'fb017-b2-old-school', code:'B2-05', title:'OLD SCHOOL'}`; store `achievements.unlocked` gains only `fb017-b2-old-school`; B2 dossier entries earned = OLD SCHOOL only. HOUSEKEEPING is correctly **not** unlocked (boss absent). Screenshot: `FB-017_artifacts/B2_live_old_school_unlocked.png` (the top-right "COMMENDATION RECORDED — FIRST CONTACT" toast is the baseline B2 HUD's own existing commendation, not an FB-017 unlock notification).

### 5.3 Bug found and fixed during verification

- People Person initially failed in a real 3-NPC run with `no-active-run` even though all dialogues and the lift completed: the B1 adapter had been unable to read the lexical `const SurvivorVoice` binding of `freebuff_b1_survivor_audio_v1.js` (NPC completions were not observed), and one real-profile run lost its active run (`lastEval.reason:'no-active-run'`) — exact cause of that single occurrence was not reproduced. Fixes: `survivorVoiceObj()` resolves the lexical binding and `hookSurvivorVoice()` attaches the dialogue-complete hook at load and lazily every frame (`status().svHooked`); `adapterReady('B1')` now starts a fresh verified run whenever no live/frozen B1 run exists (regardless of the restore hint); the `new-game` campaign event never clears a live, unfrozen run. After the fixes, the 3-NPC run unlocked B1-02, and all subsequent runs recorded NPCs correctly.

### 5.4 Self-test (T1–T19) on the FB-017 entry

**19 / 19 pass** (T1–T19, no page errors). The self-test is designed to be driven by an operator: after the backup-restore checks it restarts the title front-end and waits for a real tap on the approved POWER ON gate (its own message: "tap POWER ON to let the self-test continue"). The runner supplies exactly that one real click on the demo gate; without it T9, T13, T14 and T15 sit in their 120 s wait and time out, which is what happened in two earlier headless attempts (recorded in `scratch/testenv/results/selftest_run1_concurrent.json` and `selftest_run2_no_operator.json`). With the operator tap the suite passes in 9 s; T13 confirms ABOUT shows exactly one release id (`Release fb017.1.0`), T17 validates the regenerated manifest/digest, T18/T19 pass unchanged. No FB-016E behaviour regressed.

## 6. Dossier presentation and visual deliverables

Measured in the live 844×390 landscape viewport (2× DPR): `#fb014Commendations` 2 columns × 4 rows, grid 408×60 px at (218, 235), columns `198.172px 198.172px`, rows `13px` × 4, footer at y 304, CONTINUE 102×44 at y 307, scroll area 237 px with no overflow in the normal completion report. 667×375 and 852×393 viewports were measured in the recovered-report state (grid x 137 w 393 / x 220 w 411; no horizontal overflow).

Artifacts in `FB-017_artifacts/` (real completion reports unless noted):

| File | State |
|---|---|
| `B1_dossier_0of8_real.png` | Real B1 report, 0/8 earned — all 8 names faded |
| `B1_dossier_1of8_real.png` | Real B1 report, 1/8 (ANTI-SOCIAL dark) |
| `B1_dossier_4of8_real.png` | Real B1 report, 4/8 (ANTI-SOCIAL, PAPER TRAIL, SPEED RUNNER, NOT A SCRATCH dark) |
| `B1_dossier_8of8_real.png` | Real B1 report, 8/8 dark ink, all four rows visible, no overflow |
| `B2_dossier_0of8_synthetic.png`, `…_1of8_synthetic.png`, `…_4of8_synthetic.png`, `…_8of8_synthetic.png` | **Synthetic previews** via `FreebuffFB017.previewDossier('B2', ids)` with the permanent "SYNTHETIC PREVIEW — NOT GAMEPLAY DATA" banner (B2 has no real completion report in the baseline) |
| `B2_live_old_school_unlocked.png` | Real B2 gameplay: "PATIENT NEUTRALIZED", UNARMED, health 28 % |

Notes: (1) In the recovered-report state (page reloaded while the report was pending) the baseline red RECOVERED REPORT note sits inside the existing scroll container, which then overflows by 20 px at 390 px height — the fourth row requires a short scroll; the normal completion report does not overflow. (2) The synthetic preview sheet is 14 px taller than the in-game sheet so that the preview banner does not push the fourth row out of view. In-game reports are unchanged.

## 7. Deviations, blockers and limitations

1. **B2 content gaps (baseline fb016.1.5, not built here by design):** no patient-rescue sequence, no cargo-elevator boss, a single hostile patient (`b2-patient-01`), no health-kit hooks, and no B2 completion/report path. Therefore B2-01, B2-02, B2-03, B2-04 (boss requirement), B2-06, B2-07 and B2-08 cannot be earned or verified in real B2 play; their definitions, evaluation logic (unit-tested) and dossier presentation are in place, and the adapters report missing hooks honestly. B2 dossier screenshots are synthetic previews and labelled as such. Only B2-05 OLD SCHOOL is earnable in the current B2 and it was verified in real gameplay.
2. **B2 threshold unavailable:** benchmark rule cannot run without a B2 completion; `thresholdInfo('B2').thresholdMs = null`. B2-08 margin remains provisional pending owner approval.
3. **Not published:** local commit only (no push credentials / Pages switch in this environment). The FB-017 URLs above are the prepared Pages paths.
4. **Physical iPhone not tested:** all verification is desktop Chromium simulation (844×390, 2× DPR, touch + keyboard). iOS Safari, real touch, installed-PWA update and performance need Ray's device pass (§9).
5. **Recovered-report layout note** and synthetic sheet height (§6).
6. **One unreproduced run-tracking loss** on the shared persistent profile (people run, before hardening) — see §5.3; hardening added, all later runs clean.
7. `freebuff_fb016c_test_v1.js` T13 now accepts any `fb\d{3}\.\d+\.\d+` release id (needed for `fb017.1.0` in ABOUT); backup/restore UI copy now states that achievements are merged.

## 8. Owner actions to publish

1. From a clone with write access: `git push origin fb-017-playtest` (the branch and commit are ready; nothing else needs editing).
2. Enable GitHub Pages for the branch (or merge/deploy per the existing Pages workflow) so `playtest_freebuff_campaign_fb017_v1.html` and the new `freebuff_*_v1.js` files are served, then verify `pwa/releases.json` is served with `current: "fb017.1.0"` and that `playtest_freebuff_campaign_fb016e_v1.html` still returns 200 (rollback).

## 9. Physical iPhone checklist (Ray)

1. Open the FB-017 entry URL in Safari; confirm title, NEW GAME/CONTINUE and OPTIONS work; confirm the FB-016E post-import input behaviour is unchanged.
2. With existing progress: start NEW GAME; confirm previously earned commendations remain dark on the next B1 report and no toast/glow/card appears.
3. Complete B1 without talking to any employee → ANTI-SOCIAL dark; in another run talk to all three → PEOPLE PERSON dark and ANTI-SOCIAL stays faded for that run; both remain earned afterwards.
4. Orientation room: watch the video to the end → EMPLOYEE ORIENTATION; look away, leave the room, pause/lock the phone and return → watching must not accumulate while ineligible and must resume afterwards.
5. Read all terminals, all 7 documents and enter all rooms (LEAVE NO STONE UNTURNED, PAPER TRAIL); take damage in one run and none in another (NOT A SCRATCH); use the restroom mirror → YOU’RE SO VAIN; complete B1 under 1:46 (SPEED RUNNER).
6. Reload the page while a report is transitioning → recovered report appears; scroll if needed to see the fourth commendation row.
7. B2: pick up and stow the pistol (`H`), defeat the patient with punches only → OLD SCHOOL (no FB-017 notification); confirm the baseline FIRST CONTACT commendation still behaves as before.
8. Import an FB-016E backup on a device that already holds FB-017 unlocks: device unlocks are kept, backup-only unlocks are added, wording reports the merge; import the same backup again → no duplicates.
9. Continue an old (pre-FB-017) mid-level save: the level loads normally, no achievement unlocks unexpectedly from that save.
10. Install/update the PWA and confirm rotation, safe areas and CONTINUE button on the dossier at your device sizes.

## 10. Rollback and preservation

- `main` is untouched; the work is isolated on branch `fb-017-playtest`.
- FB016.1.5 baseline (commit `98bb6bc`, release `fb016.1.5`, entry `playtest_freebuff_campaign_fb016e_v1.html`) is preserved in Git and in `pwa/releases.json` (`fb016.1.0`–`fb016.1.5` unchanged); the FB-016E rollback entry is kept by the inventory generator.
- Rollback procedure: switch Pages/URL back to `playtest_freebuff_campaign_fb016e_v1.html` (release `fb016.1.5`) or redeploy the pre-FB-017 tree. Player progress is backward compatible: the FB-017 code only adds `fb017Run` inside checkpoints and `fb017-*` entries in `achievements.unlocked`; the FB-016E code ignores both.
