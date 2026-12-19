# FB-008A · B2 save-system demonstration — public playtest

Playtest URL: https://valenzray.github.io/DUMB/playtest_freebuff_b2_save_v1.html

This branch (`fb-008-playtest`) is the GitHub Pages source for the FB-008A
candidate. It is built from the approved `fb-007-playtest` tip
(`7bfbcb222c3a88678fdd0418f9ee494766e4b3f0`) and only adds new FB-008 files.
Every FB-005, FB-006 and FB-007 file is byte-identical to the approved
`fb-007-playtest` branch, so the approved playtest URLs stay unchanged. `main`
and the GitHub Actions workflows are untouched.

## What this playtest is

A B2 save-system demonstration only. It does not add B1 and does not connect to
a campaign.

- New Game starts at the B2 arrival elevator with the selected difficulty.
- Continue Game restores the most recent valid checkpoint with its saved
  difficulty.
- Rookie Agent and Veteran Agent are the same B2 gameplay as FB-007.
- Development-only controls sit in the top bar and are not the production
  interface.

## Files added on this branch

- `freebuff_save_engine_v1.js` — save engine (`DUMB-SAVE` v1).
- `freebuff_map_save_v1.js` — map state extension for `freebuff_map_v3.js`.
- `frank_hud_v81_checkpoint_bridge_v2.js` — FB-008 HUD / weapon / patient
  state bridge; loads the approved bridge unchanged.
- `freebuff_b2_save_v1.js` — B2 save adapter.
- `freebuff_b2_save_gate_v1.js` — New Game / Continue gate.
- `freebuff_b2_save_dev_v1.js` — development-only controls.
- `freebuff_fb008_viewport_v1.js` — viewport and rotation helper for the
  launcher (iPhone Safari safe; no orientation lock).
- `playtest_freebuff_b2_save_v1.html` — launcher page.
- `FB-008A_PLAYTEST_NOTES.md` — this file.

## Rotation and mobile compatibility

- The launcher sets the game frame to the measured visible page size and
  repeats the refit on `orientationchange`, `resize`, `visualViewport`,
  `screen.orientation` and a short timer after each event.
- In landscape the launcher hides the scene rotate prompt directly, so the
  prompt does not depend only on the frame media query.
- The approved FB-007 HUD, minimap, full map and touch controls are unchanged.
- No programmatic orientation lock is added. The approved FB-007 map adapter
  still makes one best-effort `screen.orientation.lock('landscape')` call on
  the first game gesture; it is guarded and is not required. iPhone Safari
  ignores it.

## Rollback

Set the GitHub Pages source back to branch `fb-007-playtest`, path `/`.
Branch `fb-007-playtest` and its files are unchanged. To remove the candidate
branch as well, delete `fb-008-playtest`.
