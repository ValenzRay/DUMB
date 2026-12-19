# FB-008 · Global Save and Checkpoint System (v1)

Scope: reusable, versioned, persistent save/checkpoint engine for D.U.M.B. plus a
B2 sublevel adapter, a New Game / Continue gate, dev-only controls and the
`playtest_freebuff_b2_save_v1.html` playtest. The approved B2 scene and map
files are loaded unchanged; everything new lives in separate versioned files.

Not in scope: cloud saves, multi-slot saves, manual save anywhere, changes to
`main`, the approved playtests or GitHub Pages settings, and any FB-007 map
change (the map engine is reused as-is through a small save extension).

## Files

| File | Role |
| --- | --- |
| `freebuff_save_engine_v1.js` | Sublevel-independent engine (`window.FreebuffSave`). Only this file knows the storage document. |
| `freebuff_map_save_v1.js` | Map save extension for `freebuff_map_v3.js`: wraps `FreebuffMap.createEngine` so every engine gets `exportState()` / `importState()`; reports `FreebuffMap.saveExtension === 1`. |
| `frank_hud_v81_checkpoint_bridge_v2.js` | Loads the approved `frank_hud_v81_checkpoint_bridge.js` unchanged and adds `window.FrankHUDB2State{capture(), restore(state)}` inside the same closure (health, ammo, reserve, weapon, patient hits, dead patient, HUD hooks). |
| `freebuff_b2_save_v1.js` | B2 floor adapter (`window.FreebuffB2Save`): capture / restore B2 state, auto events, developer events, hooks. |
| `freebuff_b2_save_gate_v1.js` | Gate logic (`window.FreebuffB2SaveGate`): prepare the approved scene, New Game, Continue, save / restore wiring. Separate from dev controls. |
| `freebuff_b2_save_dev_v1.js` | Dev-only bar (`#fb008-dev`): checkpoint trigger, restart from checkpoint, clear save, status. Loaded only when `window.FREEBUFF_FB008_DEV === true`. |
| `playtest_freebuff_b2_save_v1.html` | FB-008 playtest: gate markup, styles, script list, the dev flag. |

Approved files reused without edits: `playtest_b2_scientist_v81_scene.html`,
`freebuff_map_v3.js`, `freebuff_b2_map_v3.js`,
`frank_hud_v81_checkpoint_bridge.js`, `freebuff_b2_holster_v1.js`,
`freebuff_b2_flicker_v1.js`.

## Storage

- One campaign save in `localStorage` under key `dumb_campaign_save_v1`.
- Corrupt or incompatible documents are never overwritten silently: the gate
  shows the reason, hides Continue, and a new game replaces the document. When
  the engine writes a checkpoint over an unreadable document it first copies the
  raw text to `dumb_campaign_save_v1_corrupt`.
- If `localStorage` is unavailable (throws on access or write), the engine falls
  back to in-memory storage (`storageInfo().kind === 'memory'`,
  `persistent:false`) and the session still works without persistence.
- Map display preference stays in the approved key `freebuff_map_prefs_v1`; it
  is not part of the save.

### Document schema (`DUMB-SAVE`, version 1)

```json
{
  "schema": "DUMB-SAVE",
  "schemaVersion": 1,
  "campaignId": "dumb-main",
  "createdAt": 1797710000000,
  "updatedAt": 1797710000000,
  "activeCheckpointId": "b2-patient-neutralized",
  "checkpoints": [
    {
      "id": "b2-patient-neutralized",
      "sublevel": "B2",
      "label": "Patient neutralized",
      "seq": 3,
      "savedAt": 1797710000000,
      "state": { "schemaVersion": 1, "sublevel": "B2", "checkpointId": "b2-patient-neutralized", "difficulty": "rookie", "player": {}, "weapons": {}, "ammo": {}, "enemies": [], "items": {}, "doors": [], "objectives": {}, "interlocks": {}, "npcs": {}, "map": {} }
    }
  ]
}
```

- `checkpoints` keeps the newest 8 entries (`MAX_CHECKPOINTS`). The newest entry
  with a valid state (`seq`, then `savedAt`) is the active one.
- `state.schemaVersion` must equal the engine version. `schemaVersion` greater or
  lower than 1 is reported as `incompatible-version` (a `migrate` hook can be
  passed to `createSaveEngine` for future versions).
- Only plain data is stored: no DOM nodes, audio objects, render objects,
  closures, or runtime references. IDs are stable strings (`b2-entry`,
  `b2-patient-01`, `pistol-b2-security`, `pistol-acquired`, `d20`, ...). Map
  state stores cell indices and region/POI/door ids, not objects.

### Checkpoint state (B2 adapter, `state`)

| Field | Content |
| --- | --- |
| `sublevel` | `"B2"` |
| `checkpointId`, `difficulty` | Event id; `"rookie"` or `"veteran"` (chosen at New Game, kept by Continue) |
| `player` | `{x, z, angle, pitch, health, armor}` in world units (metres, radians) |
| `weapons` | `{equipped, owned}` (`equipped` is `"unarmed"` or `"pistol"`; `owned` is a list of ids) |
| `ammo` | `{loaded, reserve, capacity}` |
| `enemies` | `[{id, defeated, hp, hits, x, z, yaw, tilt, state}]` (`b2-patient-01`) |
| `items` | `{collected: ["pistol-b2-security"]}` |
| `doors` | `[{id, kind, open, amount, target}]` for every scene door (`d0`..`d24`) |
| `objectives` | `{completed: ["pistol-acquired", "patient-neutralized", ...]}` |
| `interlocks` | `{completed: [...]}` (event ids; empty on B2 today, hook present) |
| `npcs` | `{"b2-scientist-briefing": {completed: true/false}}` |
| `map` | `null` on Veteran; on Rookie the map extension export: `{floorId, width, height, regions:[{id,label}], explored:[cellKeys], doors:[{id,discovered,status}], pois:[{id,status}]}` |

## Engine API (`FreebuffSave.createSaveEngine(opts)`)

`opts`: `{key, storage, migrate, isDead, now, maxCheckpoints, campaignId}` — all
optional. Returns:

- `peek()` → `{exists, valid, reason, storage}` or `{exists, valid, reason:null, checkpoint:{id, sublevel, label, savedAt, seq, difficulty, health, checkpointId}, checkpointCount, storage}`
- `hasValidSave()` → boolean
- `validate(raw)` → `{ok, reason?, save?, warnings?}`
- `saveCheckpoint(sublevel, checkpointId, state, meta)` → `{ok, checkpoint?, save?, reason?}`; refuses a dead player state (`reason: 'dead-state'`), a non-serializable state, or a malformed id
- `load()` / `getMostRecent()` → `{ok, checkpoint?, state?, save?, reason?}` (newest valid checkpoint)
- `listCheckpoints()` → newest-first summaries
- `deleteSave()` → removes the save document and the `_corrupt` backup
- `storageInfo()` → `{kind: 'localStorage' | 'custom' | 'memory', persistent, errors}`

Failure reasons: `no-save`, `corrupt-json`, `not-an-object`, `unknown-schema`,
`missing-version`, `incompatible-version`, `no-checkpoints`,
`no-valid-checkpoint`, `dead-state`, `invalid-state`, `storage-write-failed`,
`migration-failed`.

## Map extension (`freebuff_map_save_v1.js`)

Load order: `freebuff_map_v3.js` → `freebuff_map_save_v1.js` → `freebuff_b2_map_v3.js`.
The extension wraps `FreebuffMap.createEngine(cfg)`; no extra global is defined.
Every engine gets `engine.exportState()` and `engine.importState(snapshot)` →
`{ok, restored, warnings, reason?}`. `exportState()` returns the `map` field above. `importState` validates
`floorId`, `width`, `height`, region ids, cell keys and bounds; it rejects
unknown regions/cells instead of inventing them, then re-reveals rooms with
`engine.reveal(...)` and restores the explored fill/stroke sets, discovered
doors and their status, and POI status. `FreebuffMap.version` stays 3; the
extension sets `FreebuffMap.saveExtension = 1`.

## Bridge v2 (`FrankHUDB2State`)

The approved v81 bridge is fetched and evaluated unchanged inside the scene
frame; the v2 loader then exposes `FrankHUDB2State.capture()` and
`FrankHUDB2State.restore(state)` from the same closure. Restore puts back
health, loaded rounds, reserve, patient hits, the weapon picked/armed state and
the patient pose/state, and clears cut, hit marks and reload timers. It does not
replay audio, pickups or cutscenes.

## B2 adapter API (`FreebuffB2Save`)

- `install(win)` — attaches to the running scene frame; wraps the scene `tick`
  once (auto events, scientist completion guard) and the map adapter's runtime
  poll (hidden map state).
- `capture(checkpointId, label)` → B2 state object (pure data).
- `restore(state)` → restores the scene lexicals (`px, pz, ang, pitch`, doors,
  weapon, patient, HUD via bridge, scientist briefing), the map (Rookie) and
  returns `{ok, warnings}`.
- `saveCheckpoint(id, label)` → capture + `engine.saveCheckpoint`. Refuses when
  the player is dead or gameplay is not safe (`reason: 'not-saveable'`).
- `restartFromCheckpoint()` → loads the newest valid checkpoint and restores it.
- `isGameplaySafe()` → `false` while the player is dead, the scene is not ready
  or the briefing is in a transient stage.
- `status()` → `{installed, ready, dead, gameplaySafe, lastSave, lastRestore, fired, hooks...}`.
- `hooks.armor.get()/set(v)` → B2 has no armor source today; the hook stores
  armor value in `state.player.armor` so future armor systems persist without
  changing the schema.

### Automatic checkpoints (developer-defined events, not continuous)

| Id | Label | Fires when |
| --- | --- | --- |
| `b2-entry` | Entered B2 | Scene ready at the arrival lift (first entry of a New Game) |
| `b2-checkpoint-room` | Reached Military Security | Player zone is the military security checkpoint room |
| `b2-scientist-complete` | Scientist encounter complete | The briefing machine reaches `complete` |
| `b2-patient-neutralized` | Patient neutralized | The patient is dead |

Each event fires once per session and is skipped while `isGameplaySafe()` is
false. Death never saves: a dead state is refused by both the adapter and the
engine. Checkpoints are written only at these events and at the developer
trigger (`b2-dev-manual`, "Developer checkpoint").

## Restore order (Continue Game and restart from checkpoint)

1. Gate `prepare(difficulty)`: load the approved scene, then the saved
   difficulty's own scripts (Rookie: map v3, map save extension, B2 map v3;
   Veteran: no map files and no map DOM).
2. Bridge v2 → adapter v3 (Rookie) → B2 adapter install (tick wrappers).
3. `engine.load()` → newest valid checkpoint (`reason` shown if none).
4. `map.importState` (Rookie) then adapter `restore(state)`:
   - player pose/angle/pitch, health, armor, weapons, ammo (bridge),
   - patient state/pose/hp/hits, weapon pickup, cut/hit marks cleared,
   - doors (`amount`, `target`, open), map doors/regions/POIs/explored cells,
   - scientist briefing: `npcs['b2-scientist-briefing'].completed` wraps
     `B2BriefingRuntime.{denyDoor, denyAt, locked, audit, tick}` so a completed
     briefing stays complete, the main exit stays released, the sealed chamber
     stays denied, and the encounter cannot auto-trigger or replay. A not yet
     completed briefing keeps the original runtime behaviour.
5. Gate clicks `#briefingEnter` once (starting audio and the scene loop) — no
   cutscene, pickup, guidance walk or dialogue replay. No new save is written.

## Gate and dev controls

- Gate states: no save → "No saved progress." and Continue hidden; valid save →
  `Saved progress: <DIFFICULTY> · <label> · health N% · <time>`, Continue
  enabled; unreadable/incompatible → reason text, Continue hidden, New Game
  allowed without confirmation.
- Difficulty: Rookie selected by default; Veteran is a separate button. Continue
  never asks for a difficulty; it replays the saved one.
- New Game with a valid save shows a confirmation box (overwrite warning);
  Cancel keeps the save. New Game with no/invalid save starts directly. New Game
  deletes the old save first, then writes `b2-entry`.
- Dev controls are in `freebuff_b2_save_dev_v1.js` only, loaded only with
  `window.FREEBUFF_FB008_DEV === true`, shown in a bar marked
  "DEV ONLY – NOT PRODUCTION": `SAVE CHECKPOINT (DEV)` (`b2-dev-manual`),
  `RESTART FROM CHECKPOINT (DEV)`, `CLEAR SAVE (DEV)`, plus a status line. The
  bar hides while the full map is open. The production game interface is not
  changed; removing the flag and file removes the controls.
- Public API for tests and future floors: `FreebuffB2SaveGate.{save, peek,
  devSave, devRestart, devClear, status, startNewGame, continueGame}`; the gate
  logic never touches the dev DOM.

## Adding another sublevel (integration guide)

1. Load `freebuff_save_engine_v1.js` once in the page (launcher).
2. Keep the gate (`freebuff_*_save_gate_v1.js` pattern): peek → show state →
   `prepare(difficulty)` → load scene scripts for that difficulty.
3. Write a floor adapter (copy the `freebuff_b2_save_v1.js` pattern) with the
   same contract: `install(win)`, `capture(checkpointId, label)`,
   `restore(state)`, `saveCheckpoint(id, label)`, `restartFromCheckpoint()`,
   `isGameplaySafe()`, `status()`, `autoEvents`, `hooks`. Give it `sublevel`
   id `"B3"` etc., keep stable ids for entities, items, doors, objectives.
   Capture plain values only; snapshot doors as `id/kind/open/amount/target`
   and enemies as `id/defeated/hp/...`.
4. If the floor uses the shared map: call `engine.exportState()` in
   capture and `engine.importState(saved)` in restore (Rookie only). Veteran
   gets `map: null` and no map files.
5. Register the floor's auto events in `AUTO_EVENTS` (developer-defined points
   only) and call `saveCheckpoint(id,label)` when the state is gameplay-safe.
   The engine already rejects a dead state.
6. Checkpoints saved by another sublevel remain in the same campaign document;
   `load()` returns the newest valid one, whatever its sublevel. A new floor
   adapter restores its own ids; ignore unknown ids gracefully (warn, do not
   fail).
7. Dev controls stay in their own file behind a dev flag. Keep the gate file
   free of dev UI.
8. Bump `SCHEMA_VERSION` or add a `migrate` hook when the state shape changes;
   never reuse a version number with a different shape.

## Limitations

- B2 only. Armor, interlock encounters, NPC cutaways and extra interactables
  have hooks/fields in the schema (`player.armor`, `interlocks`,
  `objectives`, `hooks`) but no gameplay source in the approved B2 build;
  armor was exercised through `hooks.armor.set()` and interlocks through the
  engine/map/interlock fields only.
- Gameplay tested in cloud Chromium with touch emulation at 844×390; no physical
  iPhone or Safari run.
- The scientist briefing restore relies on the approved runtime's public
  functions; it is verified against the current
  `playtest_b2_scientist_v81_scene.html`. A future scene change must re-run the
  briefing restore test.
- Storage-unavailable fallback is covered by the engine Node test (memory
  storage), not by a browser run.
- No FB-008 GitHub Pages publication: the Pages source branch is `fb-007-playtest`
  and was not touched. Preview is served by the Freebuff dev server only.
