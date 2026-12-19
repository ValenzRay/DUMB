# FB-007 · Rookie map discovery refinement (candidate)

Playtest URL: https://valenzray.github.io/DUMB/playtest_freebuff_b2_map_v3.html

This branch (`fb-007-playtest`) is the GitHub Pages source for the FB-007 candidate. It is built from `fb-006-playtest` and adds three files. The FB-005 and FB-006 files are unchanged, and `main` is untouched.

## Files

- `freebuff_map_v3.js` — map engine v3. Builds on FB-006 engine v2. Adds corridor cross-section discovery.
- `freebuff_b2_map_v3.js` — B2 adapter for engine v3. Same behavior as FB-006 adapter v2. It only requires engine version 3.
- `playtest_freebuff_b2_map_v3.html` — launcher. Same approved FB-006 layout, HUD and full map. Only the version labels say FB-007.
- This notes file.

## Cause of the FB-006 issue

Engine v2 marked only the single map cell under the player center as explored while in a corridor. B2 corridors are two cells wide. A normal center-line walk visits one cell column only, so the far column and its wall line stayed hidden. A live check on the FB-006 build walked the top corridor center line (z = 2.0 cells, x = 4..34 cells) and explored 30 cells in one row and 0 cells in the other row.

## Change in engine v3

- In a corridor, engine v3 also marks the corridor cross-section at the player position. It samples a short line perpendicular to the travel direction (facing is used when the player stands still) and stops at the first cell of another region.
- The sample reach is 1.08 cells per side. This reaches the opposite side of a two-cell corridor from any point inside the player cell and does not run down a side branch.
- A sampled cell is dropped when the corridor continues past it in the same perpendicular direction. That cell is a branch mouth, not a wall.
- Only cells of the player's own corridor region can be added. Doorways (connector zones), rooms and other zones are never sampled. Closed doors still block discovery.
- Room discovery is unchanged: entering a room reveals its full perimeter.
- The explored set still only grows until a checkpoint reset. Previously discovered geometry stays visible.
- Rendering, minimap and full map layout, door status, POI discovery, difficulty gating, touch input, landscape/HUD style and pause/resume are unchanged from FB-006.

## Rollback

Set the GitHub Pages source back to branch `fb-006-playtest`, path `/`. Branch `fb-006-playtest` and its files are unchanged.
