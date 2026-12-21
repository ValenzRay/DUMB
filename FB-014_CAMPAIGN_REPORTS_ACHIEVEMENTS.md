# FB-014 — Sublevel Completion Reports, Campaign Statistics & Achievement Infrastructure V1

**Project:** D.U.M.B. (Deep Underground Military Base) · Bean Boy Studios
**Assignment:** FB-014 · **Base:** `fb-012-studio` (`9a5cab058d07657c869b0664e574b146bb9ba480`) · **Branch:** `fb-014-reports` (not merged to `main`)
**Public playtest:** `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_reports_v1.html`
**Developer preview:** append `?fb014=dev` to the playtest URL.
**Demonstration:** approved B1 → B2 service-elevator transition (`dumb_b1_v81.html` → `playtest_b2_scientist_v81_scene.html`).

FB-014 adds a reusable campaign progression layer: a versioned statistics store and engine, an achievement engine + provisional registry, a classified DoD field operations report renderer, achievement notifications, an ACHIEVEMENTS tab in the Agent Interface, a campaign page extension (v7), and developer-only inspection tools. It does not modify the approved save engine, campaign manager, page v3/v4/v5, B1/B2 gameplay scenes, map, objectives or any FB-013 file. FB-014 loads none of FB-013's modules.

---

## 1. Architecture overview

```
playtest_freebuff_campaign_reports_v1.html
  ├─ approved chain (unchanged): freebuff_save_engine_v1.js, freebuff_campaign_manager_v1.js,
  │   freebuff_campaign_page_v3.js, _v4.js, _v5.js
  ├─ freebuff_stats_store_v1.js        DUMB-PROGRESS persistence adapter (key dumb_campaign_fb014_v1)
  ├─ freebuff_stats_engine_v1.js       FreebuffStats: DUMB-STATS run model, event reducer, aggregates
  ├─ freebuff_achievement_engine_v1.js FreebuffAchievements: registry evaluation, unlock, review view
  ├─ freebuff_achievement_registry_v1.js  provisional 4-achievement definitions
  ├─ freebuff_report_renderer_v1.js    FreebuffReportRenderer: classified DoD report overlay
  ├─ freebuff_campaign_page_v7.js      FreebuffFB014 orchestrator (transition hook, recovery, capture, dev API)
  └─ freebuff_fb014_devtools_v1.js     dev-only panel (initialises only when URL has ?fb014=dev)

Injected by v7 into the active gameplay window (B1 or B2 iframe), once approved scripts are ready:
  ├─ freebuff_achievement_notify_v1.js            FreebuffFB014Notify: queued toast renderer
  ├─ freebuff_agent_interface_achievements_v1.js  child adapter: sets host achievement hooks + enables tab
  ├─ freebuff_b1_reports_v1.js / freebuff_b2_reports_v1.js  gameplay event adapters + time accumulation
  └─ (listens for) freebuff_agent_interface_v2.js (approved, modified additively — see §2)
```

Design rules kept throughout:

* **Additive only.** Every existing approved file is untouched except `freebuff_agent_interface_v2.js` (guarded, inert on old pages). The FB-014 page loads its own extension chain; v1–v5 pages do not load FB-014.
* **Authoritative events only.** Counters change only from real gameplay events emitted by the adapters. Nothing is estimated, sampled or fabricated. Events rejected by the engine: hostile defeats without `source:'player-combat'` (or with `creditPlayer:false` / `scripted:true`), duplicate entity/terminal/document/objective/boss IDs, unknown event types, time for a non-active sublevel.
* **Two persistence layers.** Checkpoint-scoped gameplay statistics travel with approved save states (`state.fb014Stats`); campaign aggregates, achievements, pending notifications and the interrupted-transition record live in a separate store (`dumb_campaign_fb014_v1`).
* **No continuous work when idle.** The report overlay has no animation loop; only short CSS fades. Notifications use one timer while a toast is shown and none otherwise. No polling runs except the existing v4/v5-style child-injection watcher during stage `load`.
* **No new audio assets.** B1's approved agent suspends gameplay/ambient audio before calling `beginTransition`; the report is silent. Notifications are silent. No music/fanfare was added.

## 2. Files created and modified

### Created (all in repository root)

| File | Purpose |
|---|---|
| `freebuff_stats_store_v1.js` | Persistence adapter for `dumb_campaign_fb014_v1` (schema `DUMB-PROGRESS` v1): load/save/update/status/exportDoc/resetAll, corrupt backup, per-section sanitisation, newer-schema read-only guard, memory fallback when storage is unavailable. |
| `freebuff_stats_engine_v1.js` | `FreebuffStats`: run creation/commit/restore, `applyEvent` reducer with stable-ID dedupe, `aggregate()`, `recordCompletion()`, `recordCheckpointRestart()`, `resetCampaign()`, `statsForCapture()`, `normalizeRun()`, sublevel titles/next-sublevel map. |
| `freebuff_achievement_engine_v1.js` | `FreebuffAchievements.create({store})`: `register/registerMany`, `processEvent`, `unlock` (idempotent), `view(ctx)` (hidden masking, progress, sections), `status()`, unlock timestamps, `notify:false` report-only support. |
| `freebuff_achievement_registry_v1.js` | Provisional registry: `the-descent`, `field-research`, `eyes-open`, `first-contact`. |
| `freebuff_report_renderer_v1.js` | `FreebuffReportRenderer.create({mount})`: 1997 classified DoD report overlay, hidden by default, mobile-safe layout, synthetic banner, recovered banner, CONTINUE gating, idempotent `triggerContinue()`, exits an active fullscreen iframe before presentation. |
| `freebuff_achievement_notify_v1.js` | `FreebuffFB014Notify`: top-right "COMMENDATION RECORDED / TITLE" toast, 250 ms fade-in + 2600 ms hold + 300 ms fade-out, queue/defer, suppression provider hook, `clear/wake/status`, no sound, pointer-events none. |
| `freebuff_agent_interface_achievements_v1.js` | Child adapter that supplies `hasAchievements/getAchievementView/refreshAchievements` hooks to the Agent Interface host and calls `enableAchievementsTab()`. |
| `freebuff_b1_reports_v1.js` | B1 gameplay event adapter (time, terminals, clue, documents, damage, healing, optional objectives, save/restore/restart hooks) and `api.onWindowReady('B1', win)`. |
| `freebuff_b2_reports_v1.js` | B2 gameplay event adapter (time, pickup/combat, patient defeat, shots/hits, terminals 0–5, documents, damage/heal deltas, restart wrapper, save/restore hooks) and `api.onWindowReady('B2', win)`. |
| `freebuff_campaign_page_v7.js` | `FreebuffFB014` orchestrator: wraps `window.FreebuffCampaign.beginTransition`, `save.saveCheckpoint`, `page.restartCheckpoint`; intercepts B1 departure; persists pending record; report CONTINUE path; boot recovery; campaign events (`new-game`, `transition complete`); dev hooks (`previewReport`, `devReset`, `devSnapshot`); child injection watcher. |
| `freebuff_fb014_devtools_v1.js` | Dev-only panel; module body returns immediately unless `location.search` contains `fb014=dev`. |
| `playtest_freebuff_campaign_reports_v1.html` | Dedicated FB-014 public playtest page (gate, stage iframe, approved chain + FB-014 chain). |
| `FB-014_CAMPAIGN_REPORTS_ACHIEVEMENTS.md` | This document. |

### Modified (one existing file)

| File | Change | Why |
|---|---|---|
| `freebuff_agent_interface_v2.js` | +96 / −1 lines. Guarded additive ACHIEVEMENTS view: CSS block, `renderAchievementsView()` + `refreshAchievements()`, `setView`/tab-strip switch support, tab insertion (Rookie: MAP, OBJECTIVES, ACHIEVEMENTS, SETTINGS; Veteran: OBJECTIVES, ACHIEVEMENTS, SETTINGS), status fields `hasAchievements/achievementsViewPresent/achievementsDirty`, public API `enableAchievementsTab()/refreshAchievements()/hasAchievementsTab()`. | The Agent Interface is an approved shared module; the ACHIEVEMENTS tab belongs inside it. All additions are inert unless the host sets `hasAchievements()` to true, which only `freebuff_agent_interface_achievements_v1.js` (loaded by the FB-014 page only) does. v1–v5 pages keep MAP, OBJECTIVES, SETTINGS, their default tab and veteran map-free behaviour (verified, see §11 G2–G5). Default view logic and map code were not changed. |

No other existing file was modified: `freebuff_save_engine_v1.js`, `freebuff_campaign_manager_v1.js`, `freebuff_campaign_page_v3/v4/v5.js`, `dumb_b1_v81.html`, `playtest_b2_scientist_v81_scene.html`, `frank_hud_v81_*`, map/objective scripts, dialogue studio files, FB-013 files and B2 patient/combat/dialogue code are byte-identical to their approved sources.

## 3. Event integration points

All events go through `FreebuffFB014.recordEvent(type, payload, meta)` → stats engine reducer (and, for unlockable events, the achievement engine). Internal-only counters are never displayed in the V1 report.

| Event | Emitted from (actual gameplay trigger) | Key payload | Notes |
|---|---|---|---|
| `terminal.accessed` | B1: wrapped `openTerminal(id)` when it returns true, ids `b1.terminal.admin`, `b1.terminal.research` (category `research`), `b1.terminal.security`. B2: wrapped `openTerminal(A)` when active, index map 0–5 → `b2.terminal.security-operations`, `medical-intake`, `departmental-correspondence`, `subject-records`, `clinical-review`, `restricted-research` (category `research`). | `terminalId, title, category` | Unique per sublevel (stable ID set). Post-its, documents, signs are separate systems and never emit this. Terminal interaction code is untouched — only observed after success. |
| `b1.clue.code-found` | B1 wrapped `openInspect(id)` when `id === 'codeNote'` and inspection opens (intended environmental clue). | `sublevel:'B1'` | Unlocks EYES OPEN. |
| `document.accessed` | B1 wrapped `openInspect('doc_*')` (`b1.doc.<suffix>`); B2 wrapped `readDocument(A)` (`b2.doc.<meta id>`). | `documentId` | Internal only. |
| `damage.received` | B1 wrapped `applyFrankDamage` using its returned `healthLost + armorLost`. B2 health decrease measured between ticks with a post-restore baseline. | `amount` | Internal only. |
| `health.restored` | B1 wrapped `recoverInCabin` (delta applied to health). B2 health increase measured between ticks (baselined after restores). | `amount` | Internal only. |
| `objective.optional.completed` | B1 `FreebuffB1Objectives.engine.on('completed')` for optional-kind objectives (unique objective id). | `objectiveId` | Internal only. B2 optional objectives are not implemented in the approved B2 build. |
| `shots.fired` / `shots.hit` | B2: `FrankHUDCheckpointView().shotAt` changes (finite new timestamp, count 1); `patientHits` increases. | `count` | Internal only. |
| `hostile.defeated` | B2: patient state transitions `hostile` → `falling`/`dead` via player combat. Only this authoritative source is wired; `entityId:'b2-patient-01'`, `source:'player-combat'`, `creditPlayer:true`. | `entityId, source` | Engine rejects other sources/duplicates. B1 emits no hostile events (the B1 patient's fatal transformation is scripted and is **not** counted). |
| `survivor.assisted` | **No B1 or B2 event wired.** B1 NPCs only have dialogue (no explicit assistance-completion event exists in the approved build); B2 Sarah escort / restrained-patient rescue are not implemented. Count stays 0. | `npcId` | Engine + store support it; future hooks in §9. |
| `sublevel.completed` | v7 intercepts B1 departure after the approved elevator departure presentation; called once when the run snapshot is committed. | `sublevel, to, difficulty, runId` | Unlocks THE DESCENT (report-only, `notify:false`). |

Not wired because the approved build has no authoritative source: B1 shots/hits (Frank is unarmed in B1 → 0), B1 hostile defeats (→ 0), B2 health restoration (no healing source exercised → 0 unless a future heal event occurs), B2 optional objectives, boss encounters (→ 0), survivor assistance (→ 0). Engine fields exist and are unit-tested; nothing is estimated.

## 4. Statistics definitions

### Run / snapshot schema — `DUMB-STATS` v1 (checkpoint-scoped)

```json
{
  "schema": "DUMB-STATS", "schemaVersion": 1, "sublevel": "B1", "difficulty": "rookie",
  "runId": "B1-…", "startedAt": 0,
  "elapsedMs": 0,
  "hostilesDefeated": 0, "hostilesDefeatedIds": [],
  "survivorsAssisted": 0, "survivorsAssistedIds": [],
  "terminalsAccessed": 0, "terminalsAccessedIds": [],
  "damageReceived": 0, "healthRestored": 0, "shotsFired": 0, "shotsHit": 0,
  "optionalObjectivesCompleted": 0, "optionalObjectivesCompletedIds": [],
  "documentsAccessed": 0, "documentsAccessedIds": [],
  "bossEncountersCompleted": 0, "bossEncountersCompletedIds": []
}
```

* **Visible in the V1 report:** `elapsedMs` (as `mm:ss`), `hostilesDefeated`, `survivorsAssisted`, `terminalsAccessed`. Nothing else.
* **Internal only:** damage received, health restored, shots fired, successful hits, optional objectives completed, unique documents accessed, boss encounters completed, checkpoint restarts, difficulty, sublevels completed. The report renderer only receives the four visible fields + commendations + destination; internal fields never enter report DOM.
* `normalizeRun(run, sublevel, difficulty, now)` coerces every field to a safe non-negative number, dedupes ID arrays, and returns `null` for a sublevel mismatch. `statsForCapture(sublevel)` returns the current run when it matches, otherwise a fresh zero snapshot for that sublevel with the session difficulty — so every saved checkpoint carries a coherent `fb014Stats`.
* **Aggregates** (`engine.aggregate()`) = sum of committed `campaign.completions[*].stats` + the active uncommitted run (elapsed and counters), plus `checkpointRestarts` (campaign-level) and `difficulty`. `recordCompletion(sublevel, snapshot, report, commendationIds)` replaces the single entry keyed by sublevel — B1 can never be counted twice.

### Elapsed time rules (chosen behaviour)

* **B1:** the approved `update` is wrapped. A frame delta is accumulated only when `releaseStarted && baselineStarted`, the player is alive, `reveal` is null, `document.hidden` is false and the Agent Interface pause clock is not paused. Menus, pause, Agent Interface (MAP/OBJECTIVES/SETTINGS/ACHIEVEMENTS), settings, loaded/suspended states, the report and the B1 departure-to-report interval after the report opens add no time. Ordinary interaction (terminals, inspection, map-open? map is the Agent Interface pause) counts while the player still controls the world.
* **B2:** the approved `tick` is wrapped with the same rule: active when `B2BriefingRuntime.ready`, gameplay is not locked, no cutscene/cinematic flag (`view.cut`), player health > 0, not paused and not hidden.
* **Gap/suspension protection:** frames are the only clock. Delta is taken from the pause clock (or `performance.now()`), a frame with `delta > 1000 ms` contributes zero (so a stalled/suspended page cannot inject wall-clock time), and `visibilitychange` resets the delta base. Backgrounded tabs (`document.hidden`) add nothing; a 2.6 s frame gap added only the post-resume active frames in tests (§11, L2–L4, L11a/b).
* **Checkpoint restoration:** saved `state.fb014Stats` restores the exact run snapshot (elapsed + all counters + ID sets) with the checkpoint; Restart Checkpoint therefore restores checkpoint-scoped elapsed time and statistics consistently. Old saves without `fb014Stats` start from zeros.

## 5. Achievement registry definitions (provisional — subject to Ray's approval)

| ID (stable) | Title | Description | Unlock condition (authoritative event) | Flags |
|---|---|---|---|---|
| `the-descent` | THE DESCENT | Successfully complete B1 and begin the descent toward B2. | `sublevel.completed` with `sublevel:'B1'`, `to:'B2'` (B1 departure completed and report presented). | `notify:false` → shown in report commendations only (never as toast, never repeated). |
| `field-research` | FIELD RESEARCH | Access an actual research terminal. | `terminal.accessed` with `category:'research'` and non-empty `terminalId` (B1 research terminal or B2 restricted-research terminal). | notification. |
| `eyes-open` | EYES OPEN | Discover the B1 elevator access code through its intended environmental clue. | `b1.clue.code-found` (B1 `codeNote` inspection actually opened). | notification. |
| `first-contact` | FIRST CONTACT | Defeat the first hostile entity through ordinary player-controlled combat. | `hostile.defeated` with `source:'player-combat'`, `creditPlayer!==false`, `scripted!==true`, non-empty `entityId`. | notification. |

Engine definition fields supported for future use: `id` (stable slug), `title`, `description`, `condition(event, ctx)`, optional `hidden`, optional `sublevels:[…]`, optional `difficulties:[…]`, optional `progress(ctx) → {current,target}`, optional `category`, `notify` (default true). Persistence records `{unlockedAt, sublevel, difficulty, event, runId}` per ID; duplicate unlocks are rejected (`unlock()` returns `newly:false`, no second timestamp, no second notification). Hidden definitions are masked in `view()` as `{id:'classified-N', title:'CLASSIFIED', description:'Record sealed pending discovery.', state:'classified'}` until unlocked; once unlocked the real title/description appear in the unlocked section. No placeholder definitions exist for future sublevels or unimplemented narrative.

## 6. Persistence schemas, keys and migration

| Key | Owner | Contents |
|---|---|---|
| `dumb_campaign_save_v1` | approved save engine (unchanged schema) | Existing checkpoints/active checkpoint. FB-014 only adds `state.fb014Stats` (DUMB-STATS v1 object) to checkpoint states when missing, via a wrapped `save.saveCheckpoint`. Existing checkpoints without it stay valid. |
| `dumb_campaign_fb014_v1` | FB-014 store | `DUMB-PROGRESS` v1 (below). Corrupt raw value backed up to `dumb_campaign_fb014_v1_corrupt`. |
| `dumb_agent_settings_v1`, `freebuff_map_prefs_v1`, studio IndexedDB `beanboy_dialogue_studio_v1` | untouched | Not read or written by FB-014. |

### `DUMB-PROGRESS` v1 document

```json
{
  "schema": "DUMB-PROGRESS", "schemaVersion": 1,
  "campaign": {
    "startedAt": 0, "difficulty": "rookie", "checkpointRestarts": 0,
    "completions": {
      "B1": {
        "completionId": "…", "sublevel": "B1", "recordedAt": 0,
        "stats": { "…DUMB-STATS v1…" },
        "report": { "reportId": "…", "sublevel": "B1", "status": "COMPLETE", "stats": { "elapsedMs": 0, "hostilesDefeated": 0, "survivorsAssisted": 0, "terminalsAccessed": 0 }, "commendations": [ { "id": "the-descent", "title": "THE DESCENT" } ], "next": { "id": "B2", "title": "MEDICAL INTAKE / TRIAGE" } },
        "commendationIds": ["the-descent"]
      }
    }
  },
  "achievements": { "unlocked": { "the-descent": { "unlockedAt": 0, "sublevel": "B1", "difficulty": "rookie", "event": "sublevel.completed", "runId": "…" } } },
  "notifications": { "pending": [ { "id": "…", "achievementId": "…", "title": "…", "at": 0, "sublevel": "…" } ] },
  "pending": null
}
```

### `pending` (interrupted-transition record)

`{id, from:'B1', to:'B2', status:'report'|'continuing', createdAt, updatedAt, sourceState, run, report, commendationIds}`. `sourceState` is the exact state emitted by the approved B1 agent for the transition (`checkpointId:'b1-departure'`), kept so CONTINUE can call the original `beginTransition('B2', sourceState)`.

### Loading, defaults and corruption handling

* Missing key or empty value → fresh defaults, no warning.
* Invalid JSON → raw value copied verbatim to `dumb_campaign_fb014_v1_corrupt` (with timestamp in status), defaults used, warning `corrupt-json`. The approved campaign save is never touched or validated against this store.
* Wrong schema tag → defaults, warning `schema-mismatch`. Wrong/partial sections are sanitised per section: `campaign-default`, `achievements-default`, `notifications-default`, `pending-dropped` (valid sections such as campaign completions are preserved). Individual invalid unlocked records / completion entries are dropped or normalised; non-finite numbers become 0; unknown achievement IDs in the unlocked map are kept but ignored by the current registry view/total.
* `schemaVersion > 1` → store enters `readOnly` mode (`reason:'newer-schema'`): nothing is overwritten, `save()` returns `{ok:false}`; the running session keeps values in memory. A future schema migration should migrate v1 → vN in `load()` before bumping `SCHEMA_VERSION`.
* Storage unavailable (private mode/quota) → in-memory fallback (`persistent:false`), gameplay continues without throwing.
* **Achievements are separate from checkpoint statistics:** New Game clears `campaign`, `notifications` and `pending` (and the active run) but keeps `achievements.unlocked`; Continue restores campaign aggregate from store + checkpoint stats from the save; Restart Checkpoint restores checkpoint-scoped stats only.

## 7. Checkpoint restoration behaviour

* **Capture:** the wrapped `save.saveCheckpoint` attaches `state.fb014Stats = statsForCapture(sublevel||state.sublevel, state.difficulty)` when absent. This covers approved B1/B2 saves, including B2 auto-saves (`b2-entry`, `b2-patient-neutralized`, …). The stored snapshot keeps the exact in-memory elapsed and counters.
* **B1 Continue / Restart Checkpoint / recovery tap:** B1's adapter initialises the run from the newest save's `state.fb014Stats` (when the save is B1 and not the departure-only state), restoring elapsed, counters and stable-ID sets. Wrapped B1 `page.restartCheckpoint` increments `campaign.checkpointRestarts` and the approved restart flow reloads the newest B1 checkpoint. Restarting into an earlier checkpoint therefore restores its elapsed time and statistics (e.g. terminals not yet opened in that checkpoint are absent).
* **B2 Continue:** `onWindowReady('B2')` during an idle start (Continue from gate) reads `save.load()`; if the newest save is B2, its `fb014Stats` restores the run exactly (verified in D27). During the B1→B2 transition (`phase==='continuing'`) arrival restore is skipped so the transition completion path (`completePending`) starts B2 with the destination save's snapshot (or zeros).
* **B2 Restart Checkpoint:** the B2 adapter wraps the approved `restartFromCheckpoint`; the approved flow reloads the checkpoint state (including dead/neutralised patient state), the adapter increments `checkpointRestarts`, resets its tick baselines and restores the run from the newest saved `fb014Stats`. Achievements remain unlocked; re-entering a state with an already-defeated entity does not re-emit `hostile.defeated` (baselines reset + entity declared dead in restored state + unique-ID dedupe in any case).
* **Old saves** without `fb014Stats` load unchanged; missing statistics become zero defaults and the run starts clean (F1–F2).
* **Duplicate prevention:** completed-sublevel ledger keyed by sublevel; unique ID lists for entities/terminals/documents/objectives/bosses; unlock map keyed by achievement ID; pending notification removed at toast start.

## 8. Transition and interrupted-report recovery (exact behaviour)

Three distinct states are tracked separately:

1. **Report presentation** — `pending.status==='report'`. B1 departure finished; the final run was committed and written to `campaign.completions.B1` (replace-on-write), `sublevel.completed` was processed (THE DESCENT unlocked once), deferred pending notifications + `notify:false` commendations were collected into the report (already-shown toasts are never repeated), the notification queue was cleared for this window, the pending record was persisted **before** the report is shown, B1 was paused (`FreebuffAgentHost.pause.pause('fb014-report')`, frames/input frozen; audio was already suspended by the B1 agent), then the report fades in (~240 ms). CONTINUE is interactive immediately and the report never auto-dismisses.
2. **Transition completion** — CONTINUE (`triggerContinue` is idempotent; double taps ignored/disabled): `pending.status='continuing'` saved; `campaign.setActiveSublevel('B1')` if needed; original `beginTransition('B2', sourceState)` called (attempt 1); report fades out (~240 ms) while the approved v3 fade/elevator/load transition runs. On campaign `transition` event `status:'complete'` with `to:'B2'`: `completePending()` clears `pending`, reads the newest B2 save if present, begins the B2 run, delivers any deferred notifications, refreshes the interface.
3. **Destination checkpoint** — still created only by the approved v3 `completeTransition` after B2 is operational (`b2-entry`). FB-014 never creates it early.

**Refresh / close / background while the report is open or during interruption:**

* The pending record is already in localStorage; completion ledger and achievement unlock timestamps are stable and idempotent.
* On next page load `bootRecover()` runs before gameplay:
  1. No pending → normal gate.
  2. Newest valid save is the destination (`B2`) and `campaign.peek()` is valid with a B2 checkpoint → the transition already finished: clear pending, normal gate (L12).
  3. Newest save is not the source (`B1`) or no valid peek → clear pending, normal gate.
  4. `pending.sourceState` fails `FreebuffSave.validateState`, or report/run shapes are missing → clear pending, normal gate.
  5. Otherwise: restore the committed run view without re-recording or re-unlocking, set `pending.status='report'`, hide the gate, present the **same** report with a `RECOVERED REPORT — THE PREVIOUS TRANSITION WAS INTERRUPTED. SELECT CONTINUE TO RESUME THE DESCENT.` banner (verified: same elapsed/counters, same completion entry, same unlock timestamp, saves byte-identical; second refresh identical).
* CONTINUE from a recovered report takes the same path as above; repeated refreshes cannot double-count B1, duplicate achievements/statistics, skip B2 init or trap the player (L5–L11).
* Backgrounding/freezing while the report is visible changes nothing (B1 paused; report state is in JS + localStorage; time does not advance).
* A stale pending record that is still in storage when a gameplay window attaches while the controller is idle is cleared (`stale-pending-<level>`).
* **Failure after CONTINUE:** the approved v3 error panel appears; pending remains `'continuing'`, report is hidden. `RETRY TRANSITION` uses the approved retry. `CONTINUE FROM SAVED CHECKPOINT` (`#recoverCheckpoint`) is observed by a capture-phase listener in v7: it clears the pending record and hides the report immediately; the approved v3 handler then resets the transition and resumes the newest valid B1 checkpoint behind the approved `D.U.M.B. // B1 — TAP TO CONTINUE` barrier. B1 is fully playable again; a later departure produces the report again and **overwrites** the single B1 completion entry (no doubling; THE DESCENT is not re-unlocked or re-notified) (R1–R8).

## 9. Future B1/B2–B9 integration instructions

1. **Register the sublevel** in the campaign manager (`campaign.registerSublevel('B3', {title, scene, checkpointId})`) and add its title/next mapping in `freebuff_stats_engine_v1.js` (`SUBLEVEL_TITLES`, `nextSublevel`) and the `beginTransition` wrapper in page v7 (generalise the `to==='B2' && sourceState.sublevel==='B1'` check per edge; the stats store/schema need no change).
2. **Track elapsed time** exactly like the B2 adapter: wrap the scene's frame/tick with an active predicate, accumulate through `FreebuffFB014.addTime(delta, sublevel)`, reject frames with delta > 1000 ms and reset on `visibilitychange`.
3. **Emit events** with `FreebuffFB014.recordEvent(type, payload, {source})` at the authoritative gameplay point — never on room load or timer:
   * Terminals: `terminal.accessed {terminalId:'b3.terminal.<stable>', title, category:'research'|'operations'}` once after the terminal actually opens (unique per sublevel). Add entries to a table like B2's `TERMINALS`; docs/Post-its/signs must not emit it.
   * Survivors: `survivor.assisted {npcId:'b3.sarah', source:'escort-complete'|'rescue-complete'}` only on an explicit completion event (e.g. escort reaches destination, restraint released). B2 hooks: wrap the future Sarah escort completion and restrained-patient rescue completion; do not count seeing/talking to an NPC. B1 has no such authoritative event → 0.
   * Hostiles: `hostile.defeated {entityId:'b3.<variant>-<n>', source:'player-combat', creditPlayer:true}` on the authoritative death state caused by player damage. Do not emit for pre-existing corpses, friendlies, re-hits, environmental/scripted deaths, or the B1 patient's scripted transformation. The engine rejects anything without `player-combat` and dedupes by `entityId`.
   * Optional objectives: `objective.optional.completed {objectiveId}` from the objective engine's completion event (unique id). Bosses: `boss.completed {bossId}` only on the authoritative boss-defeated event (unique id).
   * Shots/hits/damage/healing: same delta/timestamp observation pattern as B2 (or emit directly from a future combat event); internal only.
   * Documents: `document.accessed {documentId:'b3.doc.<stable>'}`.
4. **Achievements:** add definitions to `freebuff_achievement_registry_v1.js` (or a later registry file) using `hidden`, `sublevels`, `difficulties`, `progress`, `notify:false` as needed; call `FreebuffFB014.achievements.processEvent(event, ctx)` for any new event type from the adapter (the B1/B2 adapters already forward their events through the orchestrator; extend the event map in page v7's `recordEvent` for new types). B3–B9 achievements must not be added to the registry before their gameplay exists.
5. **Checkpoint capture** needs no new code: any approved `save.saveCheckpoint` call is wrapped and receives `fb014Stats` automatically; adapter `onWindowReady('<level>')` should restore `state.fb014Stats` on Continue like B2 does.
6. **Report:** call the same `buildReport`/`interceptDeparture` path for the new edge; the renderer accepts `{sublevel, sublevelTitle, stats, commendations, next}` — no renderer change is required until V2 report content is authorized.

## 10. Development tools, UI decisions, limitations

### Developer-only tools (`?fb014=dev`)

Disabled by default: without the query parameter `FreebuffFB014Dev` is not created and no chip/panel exists (verified G2). With it, an `FB-014 DEV` chip opens a panel showing: report state, transition state, pending interrupted report, current sublevel statistics (live run + committed state), campaign aggregates, achievement registry, unlock history, pending notifications, persistence schema (store status + raw document + raw run JSON).

* `REFRESH` re-renders.
* `PREVIEW REPORT (SYNTHETIC)` renders the report with a bold `SYNTHETIC PREVIEW — NOT GAMEPLAY DATA` banner and clearly sample content (`08:42`, 3, 2, 4, `SAMPLE COMMENDATION`) using a `synthetic:true` report ID. It pauses gameplay if possible, never writes the store/save (storage keys byte-identical before/after), its CONTINUE only closes the preview and resumes gameplay. It is refused while a real report/transition is active.
* `RESET FB-014 TEST DATA` (confirm dialog) clears/reset only `dumb_campaign_fb014_v1` (campaign stats, achievements, pending, notifications) and reloads; the approved `dumb_campaign_save_v1` is untouched (E6).

### Agent Interface ACHIEVEMENTS layout decision

The existing Agent Interface tab strip already carries RESUME GAME and action buttons (RESTART CHECKPOINT, EXIT TO MAIN MENU) in one row. Adding a fourth tab to Rookie (third to Veteran) still fits at 844×390 and 667×375 without clipping, so the chosen compact solution is: insert `ACHIEVEMENTS` before `SETTINGS` in the existing strip (no new sub-navigation, no second row, labels unchanged in style, tab min-height preserved), keep the default tab behaviour, and let only the list body scroll if needed. Measured at 667×375: Rookie `MAP | OBJECTIVES | ACHIEVEMENTS | SETTINGS` and Veteran `OBJECTIVES | ACHIEVEMENTS | SETTINGS`, all tabs and action buttons fully inside the viewport, no horizontal overflow (V5, D4, screenshots `fb014_ach_veteran_b1_667x375.png`, `fb014_ach_rookie_b2.png`). Veteran remains map-free: no MAP tab, no map view, no map modules loaded.

Achievements view content: header `COMMENDATIONS RECORDED: n / total` (total from current registry = 4); `COMMENDATIONS RECORDED` section listing unlocked records in unlock order with `RECORDED YYYY-MM-DD HH:MMZ` timestamps; `RECORDS PENDING` section listing visible locked records with title, description and optional `cur / target` progress; hidden locked records appear as `CLASSIFIED / Record sealed pending discovery.` with no name, description, ID or condition exposed.

### Report visual direction

Near-black `#050806` background, muted military green text/borders, subdued off-white body, restrained amber accents (`CLASSIFIED // RESTRICTED ACCESS`, CONTINUE outline, commendation diamonds), monospaced font stack, subtle repeating scanlines, thin double-rule sheet, no gradients/gloss/confetti/animations beyond a ~240 ms fade in/out. Fixed content: `DEPARTMENT OF DEFENSE / RESEARCH ACTIVITIES DIVISION / CLASSIFIED // RESTRICTED ACCESS / FIELD OPERATIONS REPORT / AGENT: FRANK IRONS / DATE: OCTOBER 17, 1997 / SUBLEVEL … / STATUS: COMPLETE / OPERATIONAL SUMMARY` (only the four visible statistics) `/ PERSONNEL COMMENDATIONS` (earned commendations actually present) `/ NEXT ASSIGNMENT / B2 — MEDICAL INTAKE / TRIAGE` with a pinned footer so CONTINUE stays visible while the document body scrolls only if a future longer report needs it. Safe-area padding is applied to the overlay. Report is hidden with `display:none` between uses (zero rendering cost) and uses no rAF/timer while hidden.

### Known limitations / provisional items

* **Physical iPhone 15 Safari verification was not performed** (no device available in this environment). All verification below is automated Chromium emulation (touch + mobile viewport + DPR 2). See §12 for the physical checklist.
* Audio during the report: no new assets were added; B1 gameplay audio is suspended by the B1 agent before the report, so the report is silent. A subdued continuation of existing elevator ambience was optional and was not implemented.
* Fullscreen: on desktop Chromium the B1 scene's best-effort fullscreen request would place the stage iframe above the parent overlay, so the renderer calls `document.exitFullscreen()` before presenting. On iPhone Safari the Fullscreen API is not available for iPhone, so this is a no-op; a desktop-only behaviour note.
* Authoritative events unavailable in the approved build: B1 survivor assistance (0), B1 hostile defeats/patient transformation (0), B1 shots/hits (0), B2 survivor assistance (0 — Sarah escort / restrained patient not implemented), B2 optional objectives, boss encounters, B2 health restoration sources. The engine fields and hooks exist and are tested synthetically; real counts stay 0 until wired by future gameplay.
* The transition wrapper and pending record are implemented for the B1→B2 edge (the only implemented transition). §9 explains the generalisation for B3–B9.
* Achievement timestamps and the saved-run metadata use the device clock in UTC (`YYYY-MM-DD HH:MMZ`); the report itself keeps the in-universe date OCTOBER 17, 1997. Test screenshots show the VM clock date.
* Campaign and achievement data are browser-local (`localStorage`); nothing is claimed about transfer to a future standalone/native app. Multi-tab concurrent play is not coordinated (last write wins, approved save behaviour).
* If `localStorage` is unavailable the store falls back to memory for the session (no persistence), consistent with the approved save engine's behaviour.
* `THE DESCENT` is intentionally report-only; it appears under ACHIEVEMENTS after unlock and in the report's PERSONNEL COMMENDATIONS, never as a toast.

## 11. Test results (automated + Chromium emulation)

Environment: Playwright Chromium (headless), context `844×390`, DPR 2, `isMobile`, `hasTouch`; resize checks at `667×375` and portrait `390×844`; later iPhone 15 Safari physical testing is still required. Logs: `test-tools/logs/fb014_accept_*.log`; scripts: `test-tools/fb014_accept_*.js`; screenshots: `test-tools/shots/fb014_*.png`. No console errors were recorded in any run (only filtered pre-existing `WillReadFrequently` canvas warnings, if any).

| Script | Checks | Result |
|---|---|---|
| `fb014_accept_1_report.js` — Rookie B1: real terminal/clue/doc interactions, repeat opens, damage/heal, departure timing, report content/style, CONTINUE, B2 arrival, no replay on Continue | 55 | **55 pass / 0 fail** |
| `fb014_accept_2_b2.js` — Rookie B2: pause exclusion, ACHIEVEMENTS view, terminals/docs, pickup + real combat (5 shots → patient neutralised), toast timing/overlap, checkpoint snapshot, aggregates, Restart Checkpoint, reload+Continue restore, New Game reset keeping achievements | 31 | **31 pass / 0 fail** |
| `fb014_accept_3_veteran.js` — Veteran: map-free UI/tabs, PAUSE flow, 667×375 interface, movement, FIELD RESEARCH toast, report (veteran difficulty, stats), layouts 844/667/portrait, B2 map-free + 2/4 achievements, rotation controls | 17 | **17 pass / 0 fail** |
| `fb014_accept_4_compat.js` — Dev tools + synthetic isolation (E1–E6, E9), stats engine units (E7: 15 assertions), achievement engine units (E8: 12 assertions incl. hidden masking, progress, sublevel/difficulty restrictions, notify:false, section sanitisation, newer-schema read-only), old save/corrupt store/corrupt sections (F1–F6), unaffected pages + inert v2 hook on v5 (G1–G5) | 20 | **20 pass / 0 fail** |
| `fb014_accept_5_fail.js` — Forced transition failure → approved error panel → CONTINUE FROM SAVED CHECKPOINT: pending cleared, B1 relaunched via approved TAP TO CONTINUE, second departure overwrites single completion entry, THE DESCENT not re-unlocked, CONTINUE to B2 completes cleanly | 8 | **8 pass / 0 fail** |
| `fb014_accept_6_lifecycle.js` — Active time, hidden/background exclusion, 2.6 s frame-gap robustness, refresh during report ×2 (RECOVERED banner, byte-identical saves/stats/unlock timestamp), suspend during report, report layouts 667/portrait, CONTINUE after recovery → B2 + destination checkpoint, stale pending cleared when B2 save already newest | 15 | **15 pass / 0 fail** |

Notable observed values: departure-to-report fade delay ≈ 4.26 s (B1 lift closing 1.05 s + travel 3.2 s); toast lifetime ≈ 3.1 s; B2 combat: 5 taps → 5 shots / 5 hits / patient HP 0 / `hostilesDefeated:1` id `b2-patient-01` / damage 36 vs starting health 70 → 34; recovered report identical stats/saves/timestamp across two refreshes; hidden-tab delta 0 ms, 2.6 s frame-gap delta ≈ 0.68 s (only post-gap active frames); Restart Checkpoint discarded 1 extra shot and restored 5 shots / 1 hostile / 2 terminals while keeping 3 achievements.

### §22 acceptance checklist — evidence status

Legend: **A+E** = automated check passed in Chromium touch/mobile emulation; **A+E (spot)** = main path exercised in emulation, deep sub-features of unchanged approved code not re-tested individually; **SYN** = engine logic verified by automated unit test with synthetic definitions; **PHYS** = physical iPhone 15 Safari test pending (not performed).

| # | Item | Status / evidence |
|---|---|---|
| 1 | B1 remains fully playable | A+E (movement, terminal, inspection, heal, lift, departure in accept_1) |
| 2 | Existing B1 NPC interactions remain functional | A+E (spot) — approved scripts untouched; NPC flow not modified |
| 3 | Punch/interact animations remain functional | A+E (spot) — interaction animation path exercised via inspect/terminal/lift; punch in B1 unchanged |
| 4 | Scripted B1 patient encounter remains functional | A+E (spot) — approved B1 code untouched; departure test resolves progression via approved objects |
| 5 | Patient encounter completes when Frank looks away | A+E (spot) — unchanged approved B1 behaviour (not modified) |
| 6 | Elevator code discovery remains functional | A+E — `codeNote` clue inspection unlocks EYES OPEN; keypad/PIN unchanged |
| 7 | B1 progression requirements unchanged | A+E — no progression script modified |
| 8 | Report appears only after successful B1 departure | A+E — departure lift + travel observed before report; no report on Continue/load |
| 9 | Displayed statistics reflect actual gameplay | A+E — report values compared to engine run (elapsed, 3 unique terminals, 0 hostiles, 0 survivors) |
| 10 | Report remains visible until CONTINUE selected | A+E — 800 ms+ waits, no auto-dismiss, refresh re-presents recovered report |
| 11 | CONTINUE launches existing B2 arrival | A+E — `transition complete`, B2 scene ready |
| 12 | B2 elevator doors open correctly | A+E (spot) — approved B2 arrival ran to playable state; door visual unchanged |
| 13 | B2 movement/look immediately when intended | A+E — touch drags move; look control drag exercised in earlier smoke |
| 14 | No developer-only ENTER B2 screen | A+E — transition uses approved v3 path; B2 reached directly after CONTINUE |
| 15 | Health/armor/inventory/difficulty transfer correctly | A+E — Veteran health 85 saved to B2; difficulty veteran; Rookie 70→B2; inventory bridge ready |
| 16 | Active gameplay time increments correctly | A+E — B1 & B2 deltas measured |
| 17 | Pause time excluded | A+E — Agent Interface pause delta < 30 ms |
| 18 | Backgrounded time excluded | A+E emulation — hidden simulation delta 0 ms (B1 & B2) |
| 19 | Noninteractive cinematic time excluded | A+E (logic) — B2 `view.cut`/pause gate; B1 reveal/pre-start excluded; not separately timed with a full cutscene |
| 20 | Repeated terminal interactions do not inflate counts | A+E — re-open same terminal keeps count; B1 3 terminals, B2 unique IDs |
| 21 | Scripted B1 patient death not counted as player kill | A+E — report hostiles 0 after departure; no B1 hostile emitter exists |
| 22 | Ordinary B2 hostile defeat counted once | A+E — real taps kill patient, hostiles 1, stable id, no recount |
| 23 | Checkpoint restoration does not duplicate statistics | A+E — restart restores snapshot; no duplicate defeat after restore |
| 24 | Campaign aggregates remain consistent | A+E — aggregate = completions + active run (exact, single evaluate) |
| 25 | Existing saves without new statistics fields load safely | A+E — stripped save loaded, Continue works, zeros |
| 26 | Achievements unlock only through valid conditions | A+E + SYN — engine rejects room load/time/unknown events |
| 27 | Duplicate unlocks prevented | A+E + SYN — repeat events/taps/restarts do not duplicate |
| 28 | Notifications do not obstruct touch controls | A+E — rectangle overlap 0 with useButton/look/move/objective HUD; pointer-events none |
| 29 | Notifications do not interrupt important dialogue | A+E — suppressed during terminal/doc reading and deferred until close; report collects deferred ones |
| 30 | Hidden achievements do not reveal spoilers | SYN — view masks title/description/id; UI renders CLASSIFIED only |
| 31 | Unlocked achievements survive reload | A+E — unlocked map + timestamps identical after reload |
| 32 | Unlocked achievements survive checkpoint restart | A+E — 3 achievements kept after B2 restart |
| 33 | New Game resets campaign statistics without erasing achievements | A+E — completions/aggregates/restarts 0, unlocked IDs+timestamps unchanged |
| 34 | Achievement review works in both difficulty modes | A+E — Rookie 4 tabs, Veteran 3 tabs, both views render & fit |
| 35 | Synthetic developer data remains isolated | A+E — storage keys byte-identical, no state/save writes, synthetic flag |
| 36 | Rookie minimap and fog-of-war remain functional | A+E (spot) — map tab/view present; map modules loaded via approved chain; fog logic untouched |
| 37 | Veteran mode remains map-free | A+E — no MAP tab/view, no map modules, PAUSE opens OBJECTIVES |
| 38 | Objective progression remains functional | A+E (spot) — approved objective engine loaded (B2 v4 ready), B1 optional completion event observed |
| 39 | Pause and settings remain functional | A+E — pause/resume via Rookie interface API and Veteran PAUSE/RESUME buttons; settings untouched |
| 40 | Existing save and Continue behaviour remains functional | A+E — gate Continue restores B1/B2; old saves load |
| 41 | Pistol firing animation consistent on discharges | A+E (spot) — five real touch shots through approved bridge; animation code untouched |
| 42 | Muzzle flash, recoil, audio, reload remain functional | A+E (spot) / not fully re-verified — approved combat code untouched; shooting happened (ammo 15→10); audio/flash visuals not inspected on device |
| 43 | No duplicate input handlers or gameplay loops | A+E — single transition attempt 1, double-tap CONTINUE ignored, no extra loops (one wrapped tick/update each) |
| 44 | Dialogue Recording Studio accessible and unchanged | A+E — local `dialogue-studio/index.html` HTTP 200; files untouched; public URL verified post-deploy |
| 45 | FB-013 previews accessible and unchanged | A+E — merged without file changes; public URL/module check after Pages switch (see final delivery report) |
| 46 | Completion report fits landscape mobile viewport | A+E — 844×390, 667×375 pinned CONTINUE, no clip/overflow; PHYS pending |
| 47 | Achievement interface fits landscape mobile viewport | A+E — 844×390 & 667×375 tabs/actions in view, no horizontal scroll; PHYS pending |
| 48 | Rotation does not break controls | A+E — portrait 390×844 → landscape: B2 canvas refits, movement works both orientations; PHYS pending |
| 49 | Backgrounding/resuming does not corrupt transition state | A+E emulation — hidden/suspend during report keeps pending/report; time frozen; PHYS pending |
| 50 | Refreshing during completion report has safe recovery path | A+E — two refreshes + recovered banner + CONTINUE to B2 + destination checkpoint |
| 51 | Repeated CONTINUE input cannot launch multiple transitions | A+E — disabled/idempotent; transition attempt stays 1 |
| 52 | No new recurring browser console errors | A+E — zero console errors across all six scripts |
| 53 | No obvious additional sustained rendering workload | A+E (design + inspection) — report hidden via `display:none`, no rAF/timers when hidden, single toast timer only while visible; per-frame work limited to existing wrapped update/tick when a level is active |

Screenshots (in `test-tools/shots/`): `fb014_report_rookie_844x390.png`, `fb014_report_rookie_667x375.png`, `fb014_report_rookie_portrait_390x844.png`, `fb014_report_recovered_rookie_844x390.png`, `fb014_report_veteran_844x390.png`, `fb014_report_veteran_667x375.png`, `fb014_report_veteran_portrait_390x844.png`, `fb014_ach_rookie_b1_locked.png`, `fb014_ach_rookie_b2.png`, `fb014_ach_veteran_b1_667x375.png`, `fb014_ach_veteran_b2_844x390.png`, `fb014_toast_eyes_open_b1.png`, `fb014_toast_first_contact_b2.png`, `fb014_dev_preview_synthetic.png`. All were visually reviewed during this work.

## 12. Concise physical iPhone 15 Safari acceptance checklist

1. Open the playtest URL in **Safari on the iPhone 15**, rotate to landscape. Gate is readable, no clipped text, NEW GAME/CONTINUE GAME reachable.
2. NEW GAME → title/intro/Rookie → confirm B1 playable with touch controls and the Rookie minimap.
3. Open the research terminal; **FIELD RESEARCH** appears only after closing the terminal, top-right, for ~3 s, without blocking touch controls or objective HUD; no duplicate on reopening.
4. Inspect the elevator code clue; **EYES OPEN** toast appears after closing the inspection. Enter the code and depart via the service elevator.
5. After the elevator departure presentation, the **FIELD OPERATIONS REPORT** fades in (~0.5–1 s; actual departure animation ≈ 4.3 s). Verify it is readable, safe-area clear of the Dynamic Island and Home indicator, no browser scroll/bounce/touch-through, elapsed time matches real play (not wall-clock including pause), hostiles 0, survivors 0, terminals = unique count, commendation THE DESCENT, CONTINUE ≥ 44 px.
6. Leave the report untouched 10 s: it stays. Tap **CONTINUE** rapidly twice: only one B2 transition; no duplicate elevator audio; B2 arrival plays and movement/look work.
7. Open Agent Interface (Rookie minimap / Veteran PAUSE): **ACHIEVEMENTS** tab shows unlocked records, timestamps, visible locked records, `n / 4`; Veteran has no MAP tab and no map in game.
8. Reload the page while the report is visible: the report returns with the **RECOVERED REPORT** banner and identical numbers; CONTINUE completes B2 arrival exactly once.
9. In B2, pick up the pistol and neutralise the patient with ordinary touch combat: **FIRST CONTACT** toast appears once ~3 s, session continues; Hostile Entities Defeated applies to the active B2 run and checkpoints.
10. Pause via Agent Interface (or background Safari for ~10 s) and resume: elapsed time must not increase while paused/backgrounded.
11. Open Agent Interface → RESTART CHECKPOINT (or B2 restart path): checkpoint-scoped stats/time restore; achievements remain unlocked; no duplicate hostile count.
12. New Game: campaign statistics reset to 0; previously unlocked achievements remain in ACHIEVEMENTS.
13. Optional: append `?fb014=dev`, open the FB-014 DEV chip, run PREVIEW REPORT (SYNTHETIC): banner `SYNTHETIC PREVIEW — NOT GAMEPLAY DATA` visible; CONTINUE closes preview; real save/achievements unchanged; RESET FB-014 TEST DATA clears only FB-014 data.
14. Confirm the older previews (v1–v5, FB-013 performance page, Dialogue Recording Studio) still open in the same Safari session.

## 13. Rollback procedure

* **Playtest rollback (seconds):** in GitHub Pages settings set the source branch back to `fb-013-playtest` (path `/`). The FB-014 page disappears; v1–v5, FB-013 and studio URLs are unchanged. No existing URL or file was modified by FB-014 (FB-013 files were merged into `fb-014-reports` byte-identical).
* **Page-level rollback:** point the FB-014 playtest page back to the approved chain without script tags for `freebuff_stats_store_v1.js` … `freebuff_fb014_devtools_v1.js` and without `#fb014Report`; the shared `freebuff_agent_interface_v2.js` change is inert unless `host.hasAchievements()` is true (no FB-014 adapter loaded → behaves exactly like the approved v2). Verified on v5 (G2–G5).
* **Data:** FB-014 writes only `dumb_campaign_fb014_v1` (+ `_corrupt` backup) and the additive `state.fb014Stats` field inside existing save states. The approved save engine ignores unknown state fields, so old pages continue to load saves created on the FB-014 page. To clear FB-014 data manually: remove `dumb_campaign_fb014_v1` and `dumb_campaign_fb014_v1_corrupt` from localStorage (approved saves are untouched); or use `RESET FB-014 TEST DATA` in `?fb014=dev`.
* **Code:** the work lives on branch `fb-014-reports` (with `fb-013-playtest` merged in); `main` and `fb-012-studio` are untouched. Reverting the FB-014 commit(s) on `fb-014-reports` or deleting the branch removes the feature without affecting `fb-013-playtest`.

---

*FB-014 stops here. FB-015 and later assignments are not started. Provisional achievement titles/descriptions, the fixed report date line, the silent report (no elevator ambience continuation) and the ACHIEVEMENTS tab placement await Ray's review.*
