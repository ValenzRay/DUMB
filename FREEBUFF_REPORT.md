# FB-004 · B1 patient encounter

Status — Unstarted. Replace only this section with results. Preserve earlier reports.

---

# FB-003 · Scientist encounter

Status — Candidate ready for review. Branch `freebuff-development`, baseline `d12371c9fc0040c5cf74a49b05a8dd629aa7faf4`. Branch-only integration candidate for the next nurse pass.

- **Changed paths:** New `playtest_freebuff_b2_holster_v1.html` and `freebuff_b2_holster_v1.js` (visual-only patch). `FREEBUFF_REPORT.md` updated. Approved `freebuff_b2_flicker_v1.js` is retained unchanged. No shared originals, B1, other playtests, lighting, assets, task or status files changed.
- **Change:** The launcher uses normal checkpoint entry with no corridor shortcut, loads the holster patch before `frank_hud_v81_b2.js`, then loads the approved flicker patch once and waits for `FRANK_HUD_V8_READY`. The patch wraps the existing `FrankHUDCheckpointView` (no second HUD loop, shared originals untouched). The real bridge `armed` state never changes; only the view's `armed` value changes. When `B2BriefingRuntime.locked()` is true and `audit().guide.stage === 'wave'`, the existing V8 hand canvas is smoothly slid out of frame with `translateY` over 420 ms; after it is fully hidden the view reports unarmed so the shared renderer raises the approved unarmed idle. The view stays unarmed through the walk, alignment and all speech. On unlock the view reports the prior armed state again and the shared renderer restores the prior presentation once. If the player entered unarmed, the phase goes directly to hidden on the wave and no pistol is ever drawn. During lock, reload input is blocked at window capture (`r` key, `#inv0` pointer/touch/click, Enter/Space on `#inv0`); combat, switching and interaction attacks stay blocked by the existing locked checks. Temporary state clears on `checkpointReset`, `pagehide` and unlock.
- **Preview:** `/playtest_freebuff_b2_holster_v1.html`. Click ENTER B2, walk to the main circulation exit to trigger the encounter, and watch the wave, walk, speech and unlock. To test armed entry, pick up the pistol near the start before triggering the encounter. To test unarmed entry, trigger the encounter without picking it up.
- **Observed results (cloud Chromium via Playwright, candidate loaded on the signed preview):**
  - Candidate loaded without script errors; gate hid; holster and flicker readiness flags true.
  - Armed entry, full encounter through unlock (final script): before wave, view armed true with pistol visible; at wave (`notice` → `wave`), lowering began at about 2.21 s, slide reached 2% at 2.24 s, hidden at 2.64 s, view armed false during walk/dialogue/speech until unlock; on unlock `restoring` at 45.94 s and `idle` at 46.25 s, view armed true restored, weapon PISTOL, rounds 15, reserve 30. `r` key and Enter on `#inv0` during lock did not queue a reload (`reloading` false).
  - Earlier armed run (before the final 50 ms audit throttle and keydown refinement) also confirmed continuous rAF slide values (2.6% → 11.35% → 22.2% → 34.69% → 49.89% → 68.19% → 81.41% → 92.39% → 98.29% → hidden, about 420 ms), screencast frames showing pistol before lowering, no hands while lowering/hidden, then unarmed idle, and blocked `h`, `f`, `r`, `#inv0` click and `#weaponName` input during lock with inventory, ammo and selected weapon preserved.
  - Unarmed entry, full encounter through unlock (final script): view armed never true (`armedTrueSeen` false), weapon UNARMED throughout, phase idle → hidden at wave → idle at unlock, no pistol drawn; `r` key during lock ignored.
  - Reset during lock (earlier run): after `checkpointReset()` during hidden wave, `priorArmed` false and reload state cleared; view armed never became true after reset; final unarmed idle.
  - Normal post-dialogue controls (earlier run, unarmed page after picking up a pistol): keyboard movement moved 2.7 grid units; fire reduced rounds 15 → 14; `h` toggled PISTOL/UNARMED; reload restored 14 → 15 and reserve 30 → 29; `checkpointReset()` restored armed false, rounds 15, reserve 30, start position `[9, 59.3, -1.5707963]` and empty canvas transform.
  - Landscape touch emulation, 844×390 with `hasTouch` and `isMobile` (earlier run): touch joystick movement before lock and after unlock moved the player; `#useButton` tap fired one shot; during lock, touch movement, `#inv0` tap and `#weaponName` tap had no effect; after unlock weapon was PISTOL with rounds 14, reserve 30, not reloading.
- **Code review (not directly observed as a separate run):** the patch changes only view presentation and reload input blocking; it does not modify scientist animation, dialogue, camera timing, movement, firing or weapon bookkeeping, and it does not start another HUD loop.
- **Untested cases:** physical iPhone and other real devices, real touch hardware, and the live published site. The 50 ms audit throttle could delay wave detection by up to 50 ms; the final run observed lowering at about 2.21 s, before the walk stage. Screenshots could not capture the middle of the 420 ms slide (capture latency); the continuous slide was observed through rAF transform values and screencast frames in the earlier run.
- **Preview path:** `/playtest_freebuff_b2_holster_v1.html`. No live Pages URL is claimed; Echo reviews and publishes.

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
