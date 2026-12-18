# FB-002 · B2 corridor lighting

Ray wants more noticeable fluorescent flicker in B2 corridors. Keep it irregular and localized. A light should briefly dim and recover, with the nearby surfaces following it. Preserve visibility, steady stretches and the stronger ward atmosphere. No rapid strobe, synchronized blackouts, screen overlays or new audio.

## Scope and baseline

- Work only in ValenzRay/DUMB on freebuff-development. Verify branch, clean workspace and FB-002 Unstarted report first. If stale, refresh by fast-forward only. Stop on conflicts or completed FB-002. FB-001 is approved and closed.
- Start with playtest_frank_hud_v81b.html and its iframe playtest_b2_scientist_v81_scene.html. Inspect targeted ranges around installUnstableFixture, advanceUnstable (about lines 1298–1310), lightingSources and the render loop. Verify these run in the launched scene. Avoid repository scans and binary assets.
- Tune existing main corridor fixtures only. Keep independent timing. Try shortening the long quiet gaps first, aiming for a noticeable dip within about 5–10 seconds at a selected fixture. Retain smooth transitions and existing local shading. Preserve the ward, failed lamps, security checkpoint, scientist, HUD, controls, encounters and audio behavior. Avoid new render loops and per-frame allocations.
- Create playtest_freebuff_b2_flicker_v1.html from the launcher with a clear FB-002 label. Use an isolated copy freebuff_b2_flicker_scene_v1.html of the scene for minimal targeted edits if needed. Optional freebuff_b2_flicker_v1.js only if needed. Only these new files and FREEBUFF_REPORT.md may change. Preserve original files and all B1 work. If corridor access is restricted, provide a preview-only shortcut to a verified walkable viewpoint using existing camera mechanisms. Keep normal entry available.

## Verification and delivery

- Compare baseline and candidate from the same corridor viewpoint for at least 30 seconds each if possible. Check fixture and local surface response, differing timing, visibility while walking, unaffected ward and checkpoint, touch movement and console errors. Compare performance if measurable. Separate observed results from untested cases. Never claim physical iPhone testing without it.
- In FREEBUFF_REPORT.md replace only the FB-002 section. Preserve FB-001. In 250 words or fewer give changed paths, timing before/after, exact directions from spawn or shortcut, test results, limitations and preview path. Stop and document blockers after two unproductive attempts.
- Check diff, commit scoped changes only, then use Freebuff's connected GitHub integration to push only freebuff-development. Verify remote SHA and return it with the preview path. No personal tokens, credential searches, force pushes, main edits, merge, deployment or workflow changes. Echo reviews and publishes the isolated preview for Ray.
