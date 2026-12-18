# FB-001 · Make the B1 restroom notice readable

Work only in ValenzRay/DUMB on `freebuff-development`. Baseline main commit `652e7f9b26d2497ebf5398d4b0437a3039473ba1`. Verify the active branch and the presence of this task before editing. If the branch is unavailable, the workspace has unrelated edits, or the report already records completion, stop and explain. Never push to main, merge, force-push, change settings or workflows, or deploy.

## Goal

When Frank faces the No Punching notice at normal reading distance, Interact opens the approved V8 artwork in the standard enlarged inspection view. A tap closes it. Keep the in-world art, bathroom punch restriction, controls and all unrelated interactions unchanged.

## Narrow investigation

1. Start at `playtest_freebuff_b1_sign_v1.html`. This is a copy of the V8.1A Rookie launcher with new labels only. Serve the repository root over HTTP for testing. The iframe loads `dumb_b1_v81.html`. Room B1-190 has its entrance at (4,14) and notice at (1.006,14.5) facing into the room.
2. Search that HTML by symbol for `sign_noPunching`, `signPanel`, `resolveAction`, the sign rule near line 2090 and `openInspect`. The shared rule already accepts sign_ keys at range 1.4. Check targeting, artwork and input before deciding what is broken. Inspect `v64_restroom_action_guard.js` and `frank_hud_v8_b1.js` as needed. Avoid bulk reads, asset scans and B2. If two consecutive searches make no progress, report the blocker.
3. Reproduce first where possible. If already working, record evidence and leave gameplay alone. If testing is unavailable, change code only for a concrete defect you can identify. Do not invent a second viewer, bypass walls, widen global targeting or enable punches.
4. Edit only this task's launcher, an optional new `freebuff_b1_sign_v1.js` and `FREEBUFF_REPORT.md`. Use the launcher's existing iframe inject helper if needed, after relevant scripts load and before entry. Change BASELINE to CANDIDATE only for an implemented fix. If shared files must change, describe the minimal proposed diff in the report and stop. Leave original launchers, shared files, main status, B2 and patient logic untouched.

## Test and hand off

- Check close range, facing away, beyond range and through a wall. Only a valid target opens the correct, undistorted notice.
- Confirm a tap dismisses it, controls recover, reopening works and no punch fires. Check a door and a different readable item. Try landscape touch input where available. Report actual browser/device used and any untested cases.
- Complete `FREEBUFF_REPORT.md`, review the diff, commit only scoped files and push only to `freebuff-development`. If push is unavailable, report that explicitly and retain the diff. Return the commit SHA and preview path, then stop.

## Preview and review

The launcher runs alongside existing files at the repository root. A branch push alone does not establish a live Pages URL. Echo reviews the diff and test evidence before publishing only the reviewed preview files to a separate Pages path for Ray. Never publish reports, replace the live entry point or merge the branch wholesale. Ray approves gameplay before integration.
