# FB-014B — Classified Dossier Paper Insertion Correction

Narrow correction of the FB-014A closing animation: the report paper is now lifted off the envelope, aligned over the open mouth and slid down *inside* the manila envelope behind its front cardboard. Everything else from FB-014 / FB-014A is unchanged. No merge to `main`.

- Branch: `fb-014b-dossier` (cut from `fb-014a-dossier` at `d5990866643e5cb0bee9cc72653bd4cae44c33ec`, nothing committed to `main`)
- Public playtest: `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_reports_v3.html` (FB-014A public URL `..._v2.html` and all earlier playtests untouched)
- Dev preview: `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_reports_v3.html?fb014=dev` (opens the closing animation directly on a synthetic report; no campaign progress or saves are touched)

## 1. Files (additive only)

| File | Status | Purpose |
|---|---|---|
| `freebuff_dossier_renderer_v2.js` | new (41.7 KB) | FB-014B renderer: new stage layering, paper geometry, keyframes. Exports `fb014a: 2, fb014b: 1`. |
| `freebuff_dossier_audio_v2.js` | new (7.7 KB) | Same procedural sounds and synth code, cues re-timed. `version: 2`, `DURATION_MS: 3500`, `SOUND_END_MS: 2970`. |
| `playtest_freebuff_campaign_reports_v3.html` | new (7.1 KB) | Copy of the v2 playtest page loading the v2 renderer/audio. |
| `FB-014B_PAPER_INSERTION.md` | new | This document. |
| `playtest_freebuff_campaign_reports_v2.html`, `freebuff_dossier_renderer_v1.js`, `freebuff_dossier_audio_v1.js` | unchanged | FB-014A files stay byte-identical on the branch; the FB-014A page still runs FB-014A. |

No existing file, shared engine file, save format, stats routine or page template was modified. No new library or asset was added.

## 2. The original insertion problem (FB-014A)

In FB-014A the paper was a full-sheet layer inside a clip box whose top edge (`overflow: hidden`, sheet box) was animated upward during the closing. The visible effect was the report staying in place while a moving rectangular cut swept up across it: it shrank in visible height through cropping without any separation from the envelope, with no exposed opening, and it looked like it dissolved behind the sheet rather than being put into the envelope.

## 3. Corrected movement and layering

### Layers (back → front)

1. Desk (unchanged)
2. Envelope rear surface + open flap (`z-index` 1 / 4, flap on its 3D hinge)
3. Envelope interior (new dark cavity `.fb014-interior`, `z-index` 3, 0 … mouth line, fades in as the flap opens and out as it closes)
4. Report paper (`.fb014-paper` inside `.fb014-paperclip`, `z-index` 5, 3D perspective wrapper)
5. Envelope front cardboard – a full front-face copy `.fb014-env-cover` (`z-index` 6) shown only from Stage C on, statically clipped with `clip-path: inset(var(--mouth-y) 0 0 0)`, plus a `.fb014-mouth` lip highlight

- `--mouth-y: var(--flap-h)` = 25 % of the envelope in landscape, 17.5 % in portrait; the cover clip and the interior share that one value, so the occlusion boundary is exactly the envelope mouth, never an animated crop.
- The paper wrapper is an oversized clip box (clips only at the bottom edge of the envelope, far below the mouth) so the paper is never cut at the top/sides during lift or alignment.
- Pickup: the paper is lifted *above* the envelope (z 5 > front face z 2): `translateZ(72px)`, `rotateX(6deg)`, `rotateZ(-1.6deg)`, separate soft drop shadow and a small paper flex; camera pulls back slightly so the whole sheet stays on screen. The cover layer is still hidden, so no part of the paper is concealed.
- Insertion: at 800 ms the paper is already aligned above the mouth (its bottom edge ~3.5 px above the mouth line over the dark interior), then `.fb014-stage-insert` turns the front cover + mouth lip on; the paper translates down and rotates flat toward the envelope (`rotateX(30deg)` → 0, `translateY` down by ~99.5cqh) and passes **behind** the z 6 cover. The visible part shrinks continuously because the cover paints over it below the mouth line, while the paper's own geometry keeps moving down behind the cardboard. At 1500 ms the entire sheet is below the mouth (top of paper ~11 px below the mouth line) and invisible.
- Closing: `.fb014-stage-c` raises the flap to z 7 over the front panel; flap, loose string swing, figure-eight tie, slack retract, CLASSIFIED stamp with envelope thud, hold and fade are the unchanged FB-014A animations.

### Timeline (ms from the single CONTINUE tap, total 3500 ms)

| Time | Stage | Motion |
|---|---|---|
| 0 – 400 | A lift | `fbPaperA` (lift, scale, flex), `fbPaperShadow`, camera zoom-out starts at 0, peak at 450 |
| 400 – 700 | B flap open | `fbFlapOpen` 0→112°, interior fades in 400–520 |
| 420 – 800 | B align | `fbPaperAlign` carries the bottom edge to ~3.5 px above the mouth, paper flattens to face the slot (`align-rx 30deg`) |
| 800 – 1500 | C insert | cover + mouth lip on (`STAGE_INSERT_MS = 800`), `fbPaperInsert` 700 ms downward; camera returns 800–1500; paper fully hidden by ~1450 |
| 1500 – 1900 | D flap close | `STAGE_C_MS = 1500` (flap z 7), `fbFlapClose` 112°→0 with slight over-press, interior fades out 1750–1900 |
| 1900 – 2600 | string | loose swing 1901–2170, tie 1 / tie 2 draw 2070–2530 / 2160–2580, slack retract 2170–2570 |
| 2610 – 2970 | stamp | `fbEnvThud` 2610–2910, stamp 2610–2910 |
| 2900 – 3500 | hold / fade | hold on the completed envelope, fade into the existing next-sublevel transition at 3500 (`ANIM_MS`) |

Camera: `fbEnvCam` 1.5 s, scale 1 → 0.60 (0.80 in portrait) at 30 %, back to 1 at 100 %.

### Paper geometry (CSS variables on `.fb014-env`)

`--cam-s:.60` (portrait `.80`), `--lift-y:-5cqh`, `--lift-z:72px`, `--lift-rz:-1.6deg`, `--lift-rx:6deg`, `--align-rx:30deg`, `--paper-align-ty:calc(var(--mouth-c) - 99.5cqh)`, `--paper-inside-ty:calc(var(--mouth-c) + .5cqh)`.

Measured (844×390, DPR2 scrub): alignment frame T790 paper bottom 156.3 vs mouth 159.9 (gap 3.6 px; visible height 128 px); T930 paper bottom 161.0 vs mouth ~156 (≈5 px already behind the cover, visible height 135 px); T1180 visible 88 px; T1320 visible 28 px; T1400 2.5 px; T1500 fully hidden. Paper top minimum 18 px at T950 (always on screen). Same checks pass at 667×375 and 390×844 portrait (portrait T790 gap 3.4 px).

## 4. Sound (same synth sounds, re-timed)

`freebuff_dossier_audio_v2.js` keeps every FB-014A sound and only moves the cue times (ms / duration): paper-lift 10/420, flap-open 400/300, paper-slide 800/680, flap-close 1500/360, flap-tap 1780/160, string-move 1920/300, string-tighten 2260/300, stamp-thump/body/click 2630/340, 100, 25. All sound ends at 2970 ms, before the 3500 ms transition. Volume/mute logic, unlock and `lastPlay` diagnostics are unchanged; guard `version >= 2` keeps the two modules from double-installing. Renderer guard accepts `fb014a >= 2`.

## 5. Preserved (verified by tests, see § 7)

Wooden desk, manila envelope shape/position, report typography and all dynamic report values (agent, sublevel, status, elapsed, defeated, survivors, terminals, commendations, next assignment, CONTINUE), flap design/eyelets/string/stamp, FB-014A closing visuals, CONTINUE single activation, hold/fade into the next sublevel, B1→B2 progression, campaign stats/achievements, save persistence and interrupted-transition recovery (classes `fb014-stage-insert` / `fb014-stage-c` are removed on restore/hide, so a recover mid-closing never keeps a stale cover or flap layer), portrait and small-landscape layout. Old v1/v2 pages and assets are unchanged and still load.

## 6. Layout and mobile

`cqw/cqh` container units scale with the sheet as before; the cover clip and interior use the same `--mouth-y`, which switches from 25 % to 17.5 % in the portrait media query. Checked at 844×390, 667×375 (iPhone SE landscape) and 390×844 (portrait) with Chromium emulation. No horizontal overflow, all stage frames inside the viewport, no console errors.

## 7. Test results

All logs in `test-tools/logs/`. Run with Chromium (Playwright, mobile landscape 844×390 emulation) against a local server of `fb014b-wt`.

### FB-014B acceptance (new page `..._v3.html`)

- `fb014b_accept_1_report.js`: **36 / 36 pass** — real B1 completion → report → CONTINUE; A20–A29 probe every stage live (lift transform + shadow, flap 3D + interior, alignment gap, cover layer z 5/6 with clip at the mouth, monotonic visible height, full containment before flap close, flap z 7 close, string swing/tie/tighten, stamp + envelope thud, hold); A30 duration measured **3504–3514 ms** across runs; A31–A35 fade, B2 arrival, stats/achievements preserved, no console errors.
- `fb014b_accept_2_visual.js`: **21 / 21 pass** — dev preview synthetic frames, dynamic 0/3/6-commendation and veteran dossiers at 844×390, 667×375, 390×844, recovery path, final hold frame (`coverVisible`, `stage-insert`, `stage-c`), no console errors, screenshots refreshed.
- `fb014b_accept_3_audio_guards.js`: **13 / 13 pass** — version 2, 3500 / 2970, cue list and new offsets, muted/refused/background/return-from-hidden behavior, single activation, restore on refusal removes all closing/insert/stage classes, double-include guards.

### Regression on the same `fb014b-wt` tree

- FB-014A v2 page (`playtest_freebuff_campaign_reports_v2.html`, byte-identical): accept_1 **32 / 32**, accept_2 **21 / 21**, accept_3 **13 / 13**.
- FB-014 v1 page (`playtest_freebuff_campaign_reports_v1.html`, byte-identical): accept_1 report **55 / 55**, accept_2 B2 **31 / 31**, accept_3 veteran **17 / 17**, accept_4 compat **20 / 20**, accept_5 fail **8 / 8**, accept_6 lifecycle **15 / 15**.

### Frame inspection (scrub, 844×390 DPR2 unless noted)

Reviewed at normal stage times and at a 20 ms grid over the insertion (T780–1500, slowed-playback equivalent): T0 rest identical to FB-014A; T200 lift; T560 flap opening with interior appearing; T700 flap fully open, whole paper visible; T790 alignment just above the mouth (continuity: CONTINUE and footer visible, dark gap below); T860–930 bottom enters behind the front surface; T1050–1400 continuous occlusion (footer → STATUS → summary rows disappear top-down at the mouth line, never cut at the top); T1500 clean open envelope with no paper; T1700 flap closing; T1970 loose string; T2250–2560 tie tightening; T2720 stamp; T3100 final hold identical to FB-014A; portrait 390×844 and 667×375 equivalents checked. Console errors: none.

Screenshots (`test-tools/shots/`): `fb014b_land_t*.png` (844×390 stage frames T0–3100), `fb014b_fine_t*.png` (844×390 T780–1500 fine grid), `fb014b_port_t*.png` (390×844), `fb014b_s667_t*.png` (667×375), real-flow frames from accept_1 (`fb014b_report_rookie_844x390.png` etc.), accept_2 set (`fb014b_dossier_*_844x390.png`, `..._667x375.png`, `..._portrait_390x844.png`, `fb014b_dev_preview_synthetic.png`).

## 8. Known limitations

- Physical iPhone 15 Safari was **not** tested here; verification is Chromium emulation (mobile viewport, touch, DPR2). The animation uses only `transform`, `opacity`, `clip-path: inset(...)` on a static layer and CSS container units, all already supported by iOS Safari 16+ (same feature set as FB-014A, plus a static `clip-path`).
- The insertion is a layered 2D/3D illusion, not a physics simulation (per brief: a convincing illusion is sufficient).
- The cover boundary is a straight horizontal line at the mouth; it does not model paper bending at the lip.

## 9. Concise acceptance checklist

1. Entire paper visibly lifts off the envelope — A20, T200/T250 frames.
2. Paper intact and visible during pickup — A20, T400/T560/T700 frames.
3. Envelope opening visibly exposed (dark interior, flap open) — A21, T700 frame.
4. Paper aligns with the actual opening (bottom edge just above the mouth over the dark gap) — A21b, T790 frame.
5. Bottom edge enters first — A22, T860–930 frames.
6. Front cardboard conceals the inserted portion progressively — A22/A23 (`clip-path: inset(mouth)` on z 6 cover over z 5 paper), T930–1400 frames.
7. Entire paper enters before the flap closes — A24, T1500 frame.
8. No arbitrary crop, premature disappearance or layering error — z-order and clip checks in A22–A25, fine-grid frames.
9. String fastening and CLASSIFIED stamp intact — A25–A28.
10. Total ~3–4 s — measured 3504–3514 ms.
11. Next sublevel initializes — A32.
12. Campaign functionality unchanged — A33/A34, FB-014 (55/31/17/20/8/15) and FB-014A (32/21/13) regressions.

## 10. Rollback

Nothing was merged or deleted. To roll back the public page, point GitHub Pages back to `fb-014a-dossier` (or `main`); the v2 page and all older files are untouched on `fb-014b-dossier` too. To drop the branch: delete `fb-014b-dossier` (remote and local worktree `fb014b-wt`).

## 11. Physical iPhone 15 Safari checklist (not yet performed)

1. Open the FB-014B URL in Safari, landscape; play to a sublevel completion.
2. Report appears on the envelope; tap CONTINUE once.
3. Confirm: whole paper lifts with shadow; flap opens showing dark inside; paper moves over the gap; bottom edge slides behind the front panel; visible paper shrinks continuously to nothing before the flap closes; string swing/tie; stamp; short hold; fade to next sublevel.
4. Repeat with slow-motion screen recording to check the mouth line at half speed.
5. Confirm the sounds line up with lift/open/slide/close/string/stamp and no sound is cut off or overlaps the next sublevel.
6. Background the app mid-closing and return: the closing should finish or the report should return to the stationary review state, never a stuck cover/flap layer.
