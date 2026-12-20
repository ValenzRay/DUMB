# FB-009 · Reusable unified Agent Interface (pause + settings) — B2 demonstration

Status — Delivered for iPhone playtest. Public URL: https://valenzray.github.io/DUMB/playtest_freebuff_b2_agent_interface_v1.html
GitHub Pages source: branch `fb-009-playtest` `/` (created from `fb-008-playtest` tip `088cd121`).

## Files

New files only (every approved FB-005, FB-006, FB-007, FB-008 and FB-008A file is unchanged):

| File | Role | B2-specific |
| --- | --- | --- |
| `freebuff_agent_settings_v1.js` | Settings model, validation/clamping, versioned storage, subscribe. | no |
| `freebuff_agent_audio_v1.js` | AudioContext tracking and master/category gain mixer, suspend/resume all, resume guard while paused. | no |
| `freebuff_agent_pause_v1.js` | Pause controller: rAF frame gate, frozen gameplay clock (`performance.now`), wrap helpers, audio suspend/resume, callbacks. | no |
| `freebuff_agent_interface_v1.js` | Unified interface DOM/CSS/behaviour: MAP/SETTINGS views, confirm dialogs, input isolation. | no |
| `freebuff_b2_agent_v1.js` | B2 host adapter: maps the core onto the approved B2 scene, map engine, save adapter and gate. | yes |
| `freebuff_b2_agent_gate_v1.js` | Launcher gate (based on the approved FB-008 gate) that loads the agent scripts and adds `exitToMainMenu()`. | yes |
| `playtest_freebuff_b2_agent_interface_v1.html` | FB-009 playtest launcher page. | yes |
| `FB-009_AGENT_INTERFACE.md`, `FB-009_PLAYTEST_NOTES.md` | Documentation. | — |

## Architecture

Core modules (`freebuff_agent_*_v1.js`) never mention B2. A floor adapter exports one object,
`window.FreebuffAgentHost`, and the interface core calls only that object:

```
enterInterface(view) -> boolean     canPause() -> boolean
setView(view)                       leaveInterface(reason)
attachMapContent({body,legend,loc}) getMapPrefs() / setMapPrefs(patch)
canRestart() / restartCheckpoint()  exitToMainMenu()
restoreDefaults()                   settings, audio, pause, sublevel, sublevelLabel, role, hasMap
```

Load order inside the gameplay window (set by the gate):
`freebuff_agent_settings_v1.js` → `freebuff_agent_audio_v1.js` → `freebuff_agent_pause_v1.js` →
`freebuff_b2_agent_v1.js` → `freebuff_agent_interface_v1.js`.
The audio mixer must load before the first gesture so every `AudioContext` is tracked.

### B2 host adapter

- Pause controller: gates `requestAnimationFrame`, freezes `performance.now()` by the paused duration,
  wraps `tick`, `render`, `stepDoors`, `updateInteraction`, `updateHandMotion`, `advanceUnstable`,
  `useDoor`, `requestAction`, `B2Acoustics.mix/advanceFeet` and `B2BriefingRuntime.tick`. The `tick`
  wrapper also scales `lookStick` by the look-sensitivity setting.
- Pause is allowed only when the approved conditions allow it: scene ready, briefing not locked,
  no cinematic/cut, not reading a sign, no terminal open, no pending use, map gameplay running.
  Otherwise the minimap tap keeps the approved map behaviour.
- Rookie map: the approved `.fbmap-body`, `.fbmap-legend` and `#fbmap-loc` DOM is moved into the
  interface MAP view. The approved `.fbmap-full` shell stays hidden. Open/close sets
  `FreebuffB2Map.engine.state.fullOpen` directly and dispatches `resize`, so the approved map draws
  as before but its own close handler does not run. Minimap size/visibility stay in the approved
  `freebuff_map_prefs_v1` key and mutate `engine.prefs`.
- Veteran: no map script, DOM or data is loaded. The adapter creates one translucent rectangular
  `PAUSE` button (pause bars + word PAUSE, min-height 34 px) at
  `top: calc(env(safe-area-inset-top,0px) + 30px); left: calc(env(safe-area-inset-left,0px) + 10px)`,
  the same anchor as the Rookie minimap. It is hidden while the interface or briefing overlay is
  open and dimmed/disabled when pause is not allowed.

### Audio

`AudioNode.prototype.connect` reroutes any connection to `ctx.destination` through
`category gain → master gain → destination` for every tracked context. New contexts default to
`sfx`; the `#briefingEnter` click marks its context as `dialogue`. While paused, `ctx.resume()` from
gameplay gesture listeners is held until resume. Contexts that were running are suspended and
resumed with their previous state.

## Settings

Storage key: `dumb_agent_settings_v1` (separate from `dumb_campaign_save_v1`), schema
`DUMB-AGENT-SETTINGS` v1.

| Path | Default | Range | Effect in B2 |
| --- | --- | --- | --- |
| `audio.master` | 1 | 0–1, step 0.05 | Master gain of every tracked context. |
| `audio.music` | 1 | 0–1 | Saved and routed through the music hook. **Limitation:** the approved B2 build has no music source, so nothing audible changes in B2. A future level creates its music context under the `music` hint or calls `FreebuffAgentAudio.attach(ctx,'music')`. |
| `audio.sfx` | 1 | 0–1 | Gain of `sfx` contexts (B2 acoustics, HUD bridge sounds). |
| `audio.dialogue` | 1 | 0–1 | Gain of the briefing voice context. |
| `controls.lookSensitivity` | 1 | 0.5–2, step 0.1 | Scales `lookStick` during the scene `tick`. |
| `controls.joystickOpacity` | 1 | 0.25–1 | `opacity` of `#move` and `#look`. |
| `display.classic64` | `true` | bool | `image-rendering: pixelated|auto` on the scene canvas, cue canvas and hand layer. |
| minimap size / visibility | medium / shown | approved options | Rookie only; stored in `freebuff_map_prefs_v1`. |

At defaults every audio gain is 1 and the CSS reproduces the approved appearance.

Persistence: validated on load, invalid values clamp to range, corrupted or unreadable storage and
wrong schema fall back to defaults and are rewritten. If storage is unavailable, settings live in
memory for the session and the interface shows a note. Settings load automatically with the agent
scripts, so they apply on New Game, Continue, page reload and checkpoint restart. Campaign restore
never writes the settings key; RESTORE DEFAULTS never writes the campaign key and (Rookie) resets
minimap preferences to their defaults. Veteran never reads Rookie map preferences and never loads map
code.

## Checkpoint and main menu

- RESTART CHECKPOINT calls the approved `FreebuffB2Save.restartFromCheckpoint()`. It asks for
  confirmation, is refused with a message if no valid checkpoint exists (`FreebuffB2SaveGate.peek()`),
  and Cancel returns to the paused interface.
- EXIT TO MAIN MENU asks for confirmation, never saves, then calls
  `FreebuffB2SaveGate.exitToMainMenu()`: the gate reappears and the scene iframe reloads. Continue
  restores the newest valid checkpoint; New Game keeps the overwrite confirmation. The save is not
  written during exit.

## Reuse in future sublevels

1. Add `freebuff_agent_*_v1.js` and `freebuff_agent_interface_v1.js` unchanged.
2. Write a new host adapter that exports `window.FreebuffAgentHost` with the fields listed above,
   sets `sublevel` / `sublevelLabel` (the heading becomes `D.U.M.B. // <sublevel>`) and `role`, and
   decides `hasMap()` from its own role rules.
3. The adapter registers pause guards, audio hints (`setCreationHint('music'|'dialogue')` or
   `attach`), setting effects and checkpoint/menu calls. Map views are supplied through
   `attachMapContent({body,legend,loc})` so the core needs no map engine code.

## Known limitations

- Music volume has a working hook but no B2 source (see above).
- `classic64` changes the canvas pixel scaling of the approved scene; the approved Classic 64
  material look itself is unchanged, so OFF only removes nearest-neighbour scaling of the output.
- While the interface is open the paused state blocks touch input; the settings list scrolls with
  native touch scrolling.
- No physical iPhone or Safari test was done; all mobile results come from Chromium emulation.
- RESTART CHECKPOINT disabled state refreshes when the interface opens or the view changes and again
  when RESTART is pressed; a save removed externally while the interface is already open is caught
  on the press.
- Only B2 is integrated. B1 and campaign transitions are out of scope.

## GitHub Pages rollback

Set the Pages source back to branch `fb-008-playtest`, path `/`, then request a Pages build. The
FB-009 files exist only on `fb-009-playtest` (plus copies on `freebuff-development`), so the
approved FB-007 and FB-008A playtest URLs are unchanged.
