# D.U.M.B. — development checkpoint
Updated 2026-12-15. Owner: Ray. This is a living handoff, not a complete design archive.

## Workflow (read first)
- Start each development chat by reading this file; use the current user request and relevant source files only. Do not reconstruct the entire chat history or load the entire repository.
- Fetch targeted line ranges, filenames and commit summaries. Keep binary/model data and long logs out of chat context whenever possible. Never paste large base64 assets or full generated source into chat unnecessarily.
- Preserve approved assets and stable gameplay. Use isolated playtest launchers for risky changes; do not promote unapproved revisions.
- After each substantive revision or approval, update this file with the actual commit, playtest link/path, test results, current blocker and next step. Distinguish verified repository state from user feedback and plans. Keep this file short (target under 100 lines); use Git history for older checkpoints.
- Assistant handles code, repository edits and handoff. User reviews playtests and makes creative decisions. Keep replies focused on the change, link, and what to test. Never claim a build is tested if not verified.
- If a new chat is needed, resume from this file rather than asking Ray to repeat prior details. This workflow reduces context overhead but cannot change ChatGPT's platform limits.

## Current checkpoint — Frank Irons B1 integration
Repository: ValenzRay/DUMB, main. Latest gameplay-related commit observed: f79ea1f5677f147cf7f9f46a02e5647f56e2b9f0 (isolated V6.1C launcher); implementation 4b4996935f40244e3f0262e0a3bb60adf2099515. Prior V6.1B launcher 99c36383d653f0b1694dff4fdc3c400fc760b30f.
User review: V6.1C still has unstable, nebulous silhouette in lobby/mirror, and visual fidelity below the scientist. Prior V6.1B feedback: HUD arm positioning and punch acceptable; floating black marks in full-body preview/reflection. V6.1C not approved. Do not alter accepted HUD unnecessarily.
Next: inspect actual V6.1C integration and approved V3/V4 source mesh; diagnose material/alpha, frame generation and compositing rather than layering more silhouette patches. Compare against scientist rendering. Prefer a stable opaque full-body representation preserving approved appearance and animation; isolate mirror vs lobby issues, verify before new playtest. Retrieve any additional latest mirror feedback only if necessary.
Reported approved baseline: original hair/face, charcoal suit, white cuffs, matching warm skin on hands; V4 original 74-joint rig, 40,258 triangles, normalized weights and Classic 64 treatment (reported in prior development, verify assets when needed). V5.5 animation review approved, V5.6 two additional animations approved. Arms/palms oriented inward, natural assertive locomotion, slightly action-hero style.

## Game baseline and design decisions
Retro first-person raycasting game, JS/Canvas, 1997 secret underground facility. GitHub Pages / iPhone Safari playtests. Frank Irons, charcoal suit. Rookie Agent has accessibility aids/map; Veteran Agent removes aids. Dual joysticks, single interact/action control, automatic pickups. Classic 64 visual style.
B1 reception/admin: three survivors, readable memos only highlighted, B2 code clue, scripted patient encounter and elevator full-health pickup. B1/B2 same elevator interior. Existing approved content should be preserved.
B2 medical intake/triage: checkpoint, scientist chamber and two interlocks, staff offices/records, medical reception/exams, holding ward, storage/prep, cargo descent. Prior work includes scientist briefing, pistol and HUD, room labels, fixtures and lighting, environmental sound. Reported outstanding: nurse encounter, optional restrained patient release, roaming enemy placement, storage patient, cargo boss integration, corridor flicker, Rookie fog-of-war map, six accessible terminals. Verify current implementation before changing.
