# FB-003 · Scientist encounter

Status — Unstarted. Replace only this section with the FB-003 report. Preserve previous reports below.

---

# FB-002 · Corridor lighting

Status — Closed. Ray accepted fixture flicker as-is on iPhone. Hall dimming was not perceptible. No further tuning requested. Branch `freebuff-development`, baseline `1ab1c444f97caa995a70d92ba5456e933b435dba`.

- **Changed paths:** New `playtest_freebuff_b2_flicker_v1.html` and `freebuff_b2_flicker_v1.js` (injected patch). Original scene and files unchanged.
- **Change:** Main corridor fixtures only: first dip 1–5.2 s; gap 2.2–6.2 s; duration 0.95–1.65 s; dim depth 0.70–0.90 (was gap 3.5–13.5 s, duration 0.8–1.55 s, depth 0.56–0.80). Ward and checkpoint timing unchanged; per-fixture seeds stay independent.
- **Timing at (11.5, 28.1) facing +x, fixture (14, 28):** Baseline dips began 6.5, 20.8, 30.1 s (gaps 14.3, 9.3 s); peak loss 0.67; mean frame luminance fell 5.0. Candidate dips began 1.7, 9.0, 14.4, 20.0, 26.9 s (gaps 7.3, 5.4, 5.6, 6.9 s); peak loss 0.83; luminance fell 6.2, with nearby pixels dimming by up to 15.4.
- **Directions:** From spawn, click briefing entry and finish the scientist sequence to unlock main circulation. Walk to the B2 corridor at (11.5, 28.1) and face +x. Preview shortcut: click `FB-002 PREVIEW VIEW` and look ahead at the ceiling fixture. Normal entry stays available.
- **Checks:** Cloud Chromium via Playwright, 31 s baseline and candidate. Normal entry loaded; keyboard and emulated touch movement worked; dips stayed visible while walking; ward flicker, failed lamps, checkpoint warning light and checkpoint flicker remained; no console errors on fresh load. Performance not benchmarked.
- **Limitations:** Physical iPhone and other devices untested. A test-only override let the player walk in the gated corridor.
- **Preview:** `/playtest_freebuff_b2_flicker_v1.html`. No live Pages URL is claimed; Echo reviews and publishes.

---

# FB-001 · B1 restroom notice

Status — Complete. Ray approved the iPhone playtest on 2026-12-18. Baseline main `652e7f9b26d2497ebf5398d4b0437a3039473ba1`; branch `freebuff-development` at `df65b59fa2c02cba2a67f5cc7cadb4538e720a74`.

- **Reproduction and cause:** In `playtest_freebuff_b1_sign_v1.html`, standing at (2.3, 14.5) facing the notice found `sign_noPunching` with the `sign` rule at 1.285 m, but `openInspect` threw `IndexSizeError`. The V8 HUD draws a 64×64 `furnitureTex` entry; `inspectionArt['sign_noPunching']` was absent, so `openInspect` tried to build 128×128 image data from 64×64 pixels. No inspection view opened.
- **Changed paths:** `playtest_freebuff_b1_sign_v1.html` injects the new script after `FRANK_HUD_V8_READY` and changes the label to CANDIDATE. New `freebuff_b1_sign_v1.js` scales the approved V8 notice to the shared 128×128 size in `inspectionArt`. Shared files are unchanged.
- **Preview:** `/playtest_freebuff_b1_sign_v1.html` on the branch. Enter B1, go to restroom B1-190, face the notice at (1.006, 14.5), use Interact.
- **Results:** Close Interact opened the undistorted 128×128 V8 notice. Tap/dismiss, controls recovery and reopen passed. Facing away, 1.99 m distance and through-wall sight gave no sign target. Door (4, 14) still opened; `sign_identity` still inspected. Punch stayed blocked and none fired.
- **Environment:** Cloud Chromium via Playwright, desktop mouse and emulated touch events. Physical iPhone, real landscape touch and other devices untested.
- Reviewed and published as isolated preview 843c6bf after connected GitHub push f65bfc5. Demo integration queued.
