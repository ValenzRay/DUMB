# D.U.M.B. — development checkpoint
Updated 2026-12-15. Owner: Ray. This is a living handoff, not a complete design archive.

## Workflow (read first)
- Start each development chat by reading this file; use the current user request and relevant source files only. Do not reconstruct the entire chat history or load the entire repository.
- Fetch targeted line ranges, filenames and commit summaries. Keep binary/model data and long logs out of chat context whenever possible. Never paste large base64 assets or full generated source into chat unnecessarily.
- Preserve approved assets and stable gameplay. Use isolated playtest launchers for risky changes; do not promote unapproved revisions.
- After each substantive revision or approval, update this file with the actual commit, playtest link/path, test results, current blocker and next step. Distinguish verified repository state from user feedback and plans. Keep this file short (target under 100 lines); use Git history for older checkpoints.
- Assistant handles code, repository edits and handoff. User reviews playtests and makes creative decisions. Keep replies focused on the change, link, and what to test. Never claim a build is tested if not verified.
- If a new chat is needed, resume from this file rather than asking Ray to repeat prior details. This workflow reduces context overhead but cannot change ChatGPT's platform limits.

## Current checkpoint — Frank Irons V6.2 B1 geometry integration
V6.2 committed; awaiting user playtest. Launcher: https://valenzray.github.io/DUMB/playtest_b1_v62_character_integration.html
Commits: atlas cd982dd3c82522b205f0a17eebbaecc2e41cdbdb; integration c11a1b17c0a6e0d88d64b6832cba4c41964764e3; launcher da0c528b710730c8e11e0d61d2d38b4371633a64.
Verified underlying V6.1C defect: RGB WebP frames were color-keyed separately and bounding boxes rescaled per frame; scientist instead has geometry-based alpha. V6.2 removes Frank color-key path entirely.
Recovered actual `Frank_V5_3_Quaternius.glb` from prior files, 74-joint rig and source idle/formal walk/jog clips. Rendered geometry with depth buffer, original textured mesh, subtle charcoal lift, true alpha, fixed 128 px/m and foot anchor. 256 frames (8 angles; idle 10, walk 12, jog 10). Crop offsets retained without rescaling. Same Frank body bank in lobby and unarmed mirror; prior scientist and HUD code preserved. Not real-time mesh rendering: pre-baked geometry sprites suited to raycasting engine. Exact later V5.5 pose/transition edits were not recovered as skeletal source; V5.3 clips are used, while accepted HUD remains unchanged. Armed mirror and full-body action poses outside scope.
QA: all 256 frames nonempty and unclipped; decoded WebP alpha identical to original raster alpha; committed atlas data verified against source; JS and launcher syntax parsed; standalone geometry viewer successfully decoded and animated in Chromium. Full B1 integration and GitHub Pages deployment not runtime-verified in this environment.
Next: Ray checks stable silhouette, appearance next to scientist, restroom reflection during idle/walk/jog, and unchanged HUD punch. If successful, approve and proceed to remaining B2 tasks. If not, isolate rendering vs animation defects without modifying approved artwork.
Previous V6.1C was rejected; previous approved look original hair/face, charcoal suit, white cuffs, warm hand skin. V5.5 and V5.6 previews accepted. Avoid dumping binary/mesh lines into context.

## Game baseline and design decisions
Retro first-person raycasting game, JS/Canvas, 1997 secret underground facility. GitHub Pages / iPhone Safari playtests. Frank Irons, charcoal suit. Rookie Agent has accessibility aids/map; Veteran Agent removes aids. Dual joysticks, single interact/action control, automatic pickups. Classic 64 visual style.
B1 reception/admin: three survivors, readable memos only highlighted, B2 code clue, scripted patient encounter and elevator full-health pickup. B1/B2 same elevator interior. Existing approved content should be preserved.
B2 medical intake/triage: checkpoint, scientist chamber and two interlocks, staff offices/records, medical reception/exams, holding ward, storage/prep, cargo descent. Prior work includes scientist briefing, pistol and HUD, room labels, fixtures and lighting, environmental sound. Reported outstanding: nurse encounter, optional restrained patient release, roaming enemy placement, storage patient, cargo boss integration, corridor flicker, Rookie fog-of-war map, six accessible terminals. Verify current implementation before changing.
