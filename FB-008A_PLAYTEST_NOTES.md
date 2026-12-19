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

## Files added on the `fb-008-playtest` branch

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

## Deployment

- Branch: `fb-008-playtest` (created from `fb-007-playtest` tip
  `7bfbcb222c3a88678fdd0418f9ee494766e4b3f0`).
- Deployment commit: `088cd12198f048602b445ec0bc2d71fe4e4fd191`.
- GitHub Pages source: branch `fb-008-playtest`, path `/`, legacy build, HTTPS.
- Pages build `1483417395`: status `built`.
- Public URL: https://valenzray.github.io/DUMB/playtest_freebuff_b2_save_v1.html
  (HTTP 200 over HTTPS, no sign-in).

## Verified on the public URL (cloud Chromium, mobile metrics, touch emulation)

- New Game starts at the B2 arrival elevator with a fresh Rookie state and the
  `b2-entry` save; overwrite confirm shows, Cancel keeps the save, Confirm
  replaces it.
- 844×390 landscape: frame and child viewport 844×390, `#rotate` hidden, HUD
  316–390, move/look sticks inside the screen, minimap 128 px at (10,30), dev
  bar one row. Touch move, look and USE work; walk-over pistol pickup worked;
  the auto `b2-checkpoint-room` save was written; dev SAVE wrote
  `b2-dev-manual`; the full map opened by minimap tap and closed by
  `✕ CLOSE MAP`.
- Reload + Continue restored `b2-dev-manual` and `b2-checkpoint-room` with
  exact pose, health, weapons and patient state, no new save and no difficulty
  reselect.
- Rotation without reload (844×390 to 390×844 and back) refits the frame,
  child viewport, HUD, sticks and minimap; the prompt shows in portrait and
  hides in landscape; the full map opened and closed in portrait.
- 667×375: gate, confirm box and dev bar fit; minimap 112 px at (10,30).
- Approved playtest URLs (`playtest_freebuff_b2_map_v3.html`,
  `playtest_freebuff_b2_map_v2.html`, `playtest_freebuff_b2_flicker_v1.html`,
  `playtest_freebuff_b1_sign_v1.html`) return 200 with FB-007 hashes.
- Not tested: physical iPhone/Safari. A full 5-hit combat kill and the
  scientist briefing were verified in FB-008 on the same gameplay files and
  were not repeated on the Pages build.

## Rollback

Set the GitHub Pages source back to branch `fb-007-playtest`, path `/`.
Branch `fb-007-playtest` and its files are unchanged. To remove the candidate
branch as well, delete `fb-008-playtest`.
