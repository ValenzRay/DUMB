# FB-009 · B2 Agent Interface playtest notes

Playtest URL: https://valenzray.github.io/DUMB/playtest_freebuff_b2_agent_interface_v1.html

Branch `fb-009-playtest` is the GitHub Pages source for this playtest. It is built from the approved
`fb-008-playtest` tip (`088cd12198f048602b445ec0bc2d71fe4e4fd191`) and only adds new FB-009 files.
The `fb-008-playtest` → `fb-009-playtest` diff is added files only. `main`, `.github` and all
approved playtest files are untouched.

## How to use it

1. Open the URL in Safari (no sign-in). Choose ROOKIE AGENT or VETERAN AGENT, then NEW GAME
   (the first New Game on a clean browser has nothing to overwrite; later New Games ask).
2. B2 starts at the arrival elevator and enters gameplay after the briefing voice unlocks.
3. Rookie: tap the minimap (or the compact MAP button when the minimap is hidden) to open the
   Agent Interface. MAP is the default view. There is no separate pause button.
4. Veteran: tap the PAUSE button at the top-left HUD position to open the interface. SETTINGS is
   the only view; no map exists.
5. The header has D.U.M.B. // B2, AGENT INTERFACE, the location (Rookie) or role (Veteran) and
   RESUME GAME. The tab row has MAP (Rookie only), SETTINGS, RESTART CHECKPOINT, EXIT TO MAIN MENU.
6. Settings changes apply immediately. RESTORE DEFAULTS, RESTART CHECKPOINT and EXIT TO MAIN MENU
   each ask for confirmation; CANCEL returns to the paused interface.
7. The development bar at the top (save checkpoint, restart, clear save, status) is a test helper
   only. It is not part of the interface.

## What to look for on the phone

- Landscape rotation keeps HUD, minimap/PAUSE, interface and safe areas correct; the rotate
  prompt is hidden in landscape. Portrait shows the same interface in one column with scrolling.
- While the interface is open, gameplay is frozen and touch input does not reach the game.
- Veteran PAUSE sits where the Rookie minimap sits and never overlaps the HUD or dev bar.
- Continue after Exit to Main Menu, and after closing and reopening Safari, restores the newest
  valid checkpoint with the saved difficulty. Settings stay as chosen across reload, New Game,
  Continue and checkpoint restart, and are stored in `dumb_agent_settings_v1`, separate from the
  campaign save `dumb_campaign_save_v1`.

## Verification summary (cloud Chromium, mobile emulation, touch input)

All checks were run on the public GitHub Pages URL over HTTPS with a mobile viewport
(844×390, 667×375, 390×844), DPR 2, touch emulation and CDP touch events. No physical iPhone or
Safari was available; mobile results are emulation only.

- Load: page HTTP 200 without auth; all six JS files and the launcher load; no console errors.
- Rookie New Game: enters B2, briefing voice context tracked as `dialogue`, B2 acoustics as `sfx`.
- Minimap tap: opens interface in MAP view, paused, map canvas fills the view (844×284 at 844×390),
  location line and legend come from the approved map DOM.
- Settings view: MAP content hidden; sliders change master/sfx/look sensitivity live; joystick
  opacity and Classic 64 apply through CSS; minimap size/visibility change `freebuff_map_prefs_v1`
  and the HUD; Restore Defaults confirms, resets both keys and leaves the save unchanged.
- Compact MAP: after hiding the minimap the compact button appears at (10,30); it opens the
  interface in MAP view.
- Pause: `performance.now` clock froze while real time ran (no pause accumulation), player
  position/angle and breach clock stayed constant, audio contexts suspended, sliders kept them
  suspended; Resume restored gameplay without reload, audio running again.
- Input isolation: touch drags and taps over joystick areas while open left sticks at 0 and player
  unchanged.
- Settings persistence: reload, New Game and Continue restored stored values and applied them at
  boot; corrupt stored JSON fell back to defaults and was rewritten; save key untouched by
  settings actions.
- Checkpoint: RESTART CHECKPOINT confirm → approved restore (`lastRestore.checkpointId=b2-entry`),
  interface closed, gameplay resumed; Cancel left state paused and unchanged.
- Exit: confirm → gate returns, scene iframe reloads clean, save keeps the same `savedAt`/`seq`;
  Continue restored it; with save cleared via the dev bar, exit left "No saved progress" and the
  current state was not saved.
- Veteran: no map scripts loaded, no map DOM, SETTINGS is the only tab, no map settings; PAUSE at
  (10,30) 69.5×34 at 844×390 and 667×375; tapping PAUSE opens the interface in SETTINGS view.
- Rotation: 844×390 → 390×844 → 844×390 resized the interface (390×844) with all controls inside
  the viewport; landscape canvas redrew at 844×284.
- Map guards: with a sign reading or pending use forced in the scene, `canPause()` and
  `interface.open('map')` returned false; restored afterwards.
- Previously approved URLs return 200 with FB-007/FB-008A hashes.

## Rollback

Set the GitHub Pages source back to `fb-008-playtest` `/` and request a build. `main` and the
GitHub Actions workflows were not changed.
