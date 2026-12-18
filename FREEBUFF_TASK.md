# FB-003 · B2 scientist wave and holster

On ValenzRay/DUMB verify freebuff-development is current and clean, and FB-003 in FREEBUFF_REPORT.md is Unstarted. Fast-forward only. Stop on conflicts, stale assignment or completed FB-003. Earlier reports are closed.

## Desired sequence

- At encounter lock leave the equipped presentation intact. Keep combat, reload, manual switching and interaction attacks blocked from lock through release.
- At the first actual scientist wave, smoothly lower the pistol completely out of frame before revealing the approved unarmed idle. No abrupt swap, punch, flash or lingering aim. Stay unarmed through walk, alignment and ALL speech. On unlock smoothly restore the prior presentation once. If initially unarmed, never draw a pistol.
- Prefer a visual override. Preserve inventory, ammunition, reload bookkeeping and selected weapon. Clear temporary state on reset, interruption and exit. Preserve scientist animation, dialogue, camera timing and normal gameplay.

## Implementation boundaries

Use playtest_freebuff_b2_flicker_v1.html as a reference for the V8.1B loader and retain approved freebuff_b2_flicker_v1.js. Create playtest_freebuff_b2_holster_v1.html with normal checkpoint entry, no corridor shortcut. This is a branch-only integration candidate for the next nurse pass.
Inspect relevant symbols only in playtest_b2_scientist_v81_scene.html (guideStage, wave, locked, dialoguePose, B2BriefingRuntime), frank_hud_v81_b2.js, frank_hud_v81_shared.js and frank_hud_v81_checkpoint_bridge.js. The old dialoguePose starts too late and only dips 12 units. A bare armed flag swap may switch sprites before lowering. Drive the transition from actual encounter state, not a guessed delay after trigger. Avoid editing shared originals or loading a second HUD loop.
Only change the new launcher, new freebuff_b2_holster_v1.js and if necessary new freebuff_b2_holster_hud_v1.js plus FREEBUFF_REPORT.md. No edits to B1, other playtests, lighting, assets, task or status. If blocked, document the minimal additional change needed and stop.

## Verify and deliver

Test armed and unarmed entry through unlock. Check before wave, transition, walk, speech, restoration, ammo and blocked inputs. Verify reset and normal post-dialogue controls. Inspect actual rendered frames where possible. Test landscape touch emulation if available. Report observed results separately from code review and untested cases. No physical iPhone claim without device testing.
Write a concise FB-003 report with changed paths, preview instructions, tests and limitations. Check diff, commit scoped changes and push only freebuff-development via the connected GitHub integration. Verify remote SHA and return it with preview path. No token requests, credential searches, force pushes, main edits, merges or deployments.