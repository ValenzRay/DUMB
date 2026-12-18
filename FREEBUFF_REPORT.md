# FB-001 · B1 restroom notice

Status — Candidate fix implemented. Baseline main `652e7f9b26d2497ebf5398d4b0437a3039473ba1`; branch `freebuff-development` at `df65b59fa2c02cba2a67f5cc7cadb4538e720a74`.

- **Reproduction and cause:** In `playtest_freebuff_b1_sign_v1.html`, standing at (2.3, 14.5) facing the notice found `sign_noPunching` with the `sign` rule at 1.285 m, but `openInspect` threw `IndexSizeError`. The V8 HUD draws a 64×64 `furnitureTex` entry; `inspectionArt['sign_noPunching']` was absent, so `openInspect` tried to build 128×128 image data from 64×64 pixels. No inspection view opened.
- **Changed paths:** `playtest_freebuff_b1_sign_v1.html` injects the new script after `FRANK_HUD_V8_READY` and changes the label to CANDIDATE. New `freebuff_b1_sign_v1.js` scales the approved V8 notice to the shared 128×128 size in `inspectionArt`. Shared files are unchanged.
- **Preview:** `/playtest_freebuff_b1_sign_v1.html` on the branch. Enter B1, go to restroom B1-190, face the notice at (1.006, 14.5), use Interact.
- **Results:** Close Interact opened the undistorted 128×128 V8 notice. Tap/dismiss, controls recovery and reopen passed. Facing away, 1.99 m distance and through-wall sight gave no sign target. Door (4, 14) still opened; `sign_identity` still inspected. Punch stayed blocked and none fired.
- **Environment:** Cloud Chromium via Playwright, desktop mouse and emulated touch events. Physical iPhone, real landscape touch and other devices untested.
- **Risks/review:** Pending Ray gameplay review and Echo preview publication. No live Pages URL is claimed. Push is unavailable in this workspace (no GitHub credentials); the commit is retained locally on `freebuff-development`.
