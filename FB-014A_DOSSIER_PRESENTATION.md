# FB-014A — Classified Dossier Presentation for the Sublevel Completion Report

**Project:** D.U.M.B. (Deep Underground Military Base) · Bean Boy Studios (Echo)
**Assignment:** FB-014A · **Base:** `fb-014-reports` (`26485ca51fa785b65499778e3e4b0ee8a261cabc`, FB-014 + merged FB-013 previews)
**Branch:** `fb-014a-dossier` (not merged to `main`)
**Public playtest:** `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_reports_v2.html`
**Developer preview:** append `?fb014=dev` to the playtest URL.
**Approved FB-014 playtest (unchanged):** `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_reports_v1.html`

FB-014A replaces only the **presentation** of the approved FB-014 sublevel completion report. The digital terminal-style overlay is replaced by a physical, animated classified government dossier: an overhead view of a dark wooden desk, a worn manila document envelope with a folding flap and two circular string fasteners, and an off-white typed Special Agent report. The report stays stationary until the player selects CONTINUE; CONTINUE then plays one continuous ~3.5 s filing sequence (paper pickup, insertion into the envelope, flap closure, figure-eight string fastening, distressed red CLASSIFIED stamp, short hold) and only then calls the approved campaign transition.

All approved FB-014 systems are reused unchanged: statistics engine and store, achievement engine and registry, achievement notifications, ACHIEVEMENTS tab, checkpoint-scoped statistics (`state.fb014Stats`), `dumb_campaign_fb014_v1` progress store, interrupted-transition recovery, New Game / Continue, B1 → B2 progression, Rookie and Veteran modes. No existing file was modified by FB-014A.

---

## 1. Files created and modified

### Created (all in repository root)

| File | Purpose |
|---|---|
| `freebuff_dossier_renderer_v1.js` | `FreebuffDossierRenderer` (also exposed as `window.FreebuffReportRenderer` when the FB-014 v1 renderer is not loaded). Same public contract as FB-014's report renderer v1 (`show/hide/isVisible/isSynthetic/state/element/triggerContinue/unmountNow/fmtElapsed/META`) so the approved `freebuff_campaign_page_v7.js` runs unchanged. Renders the desk, envelope, flap, eyelets, paper, string SVG and stamp; runs the single ~3.5 s closing timeline; forwards `onContinue` once at the end. |
| `freebuff_dossier_audio_v1.js` | `FreebuffDossierAudio`: procedural Web Audio sounds for the closing sequence (paper lift, flap open, paper slide, flap close/settle, string move/tighten, rubber-stamp impact). Reads volume from the approved `dumb_agent_settings_v1` key (`audio.master * audio.sfx`). No audio files added. |
| `playtest_freebuff_campaign_reports_v2.html` | Dedicated FB-014A public playtest page. Identical gate, stage iframe and approved script chain as the FB-014 v1 page, with `freebuff_dossier_audio_v1.js` + `freebuff_dossier_renderer_v1.js` in place of `freebuff_report_renderer_v1.js`. |
| `FB-014A_DOSSIER_PRESENTATION.md` | This document. |

### Modified (existing files)

**None.** `git status` on the FB-014A branch shows only the four new files above. The approved `freebuff_save_engine_v1.js`, `freebuff_campaign_manager_v1.js`, `freebuff_campaign_page_v3/v4/v5/v7.js`, `freebuff_stats_*`, `freebuff_achievement_*`, `freebuff_report_renderer_v1.js` (FB-014 v1), `freebuff_fb014_devtools_v1.js`, `freebuff_agent_interface_v2.js`, all B1/B2 scenes, FB-013 files, playtest v1–v5 pages, the FB-014 v1 page and the Dialogue Recording Studio are byte-identical to the base commit.

The FB-014 v1 page stays available at its existing URL and keeps the digital report. FB-014A is a separate branch and a separate playtest page; rolling back the Pages source branch restores the previous state without any file change.

## 2. Presentation structure

Single overlay `#fb014Report` (fixed, full viewport, `z-index:44`, same DOM hook names as FB-014 so `freebuff_campaign_page_v7.js` works unchanged). Layers, bottom to top inside `.fb014-env` (a CSS size container with `perspective:900px`):

1. `.fb014-desk` — dark wood surface (CSS gradients + inline SVG fractal-noise grain, vignette). Two understated, slightly blurred props in the desk margins (a D.U.M.B. mug top-left, a photo corner bottom-right) that sit outside the envelope and never overlap the paper. Props are hidden in portrait and on narrow landscape viewports.
2. `.fb014-env-back` — envelope back, visible while the flap is open.
3. `.fb014-env-front` — manila front face: worn cardboard gradient, noise texture (multiply), pocket seam line, inset shadows, body eyelet.
4. `.fb014-flap` — the actual folding flap, hinged at the top edge (`transform-origin:50% 0`), `rotateX()` animated. Two faces: `.fb014-flap-outer` (closed side; printed `DEPARTMENT OF DEFENSE / RESEARCH ACTIVITIES DIVISION`, flap eyelet) and `.fb014-flap-inner` (plain side with the flap eyelet, shown while the flap is open). The faces swap at the edge-on frame (90°), so the print is never seen mirrored.
5. `.fb014-paperclip` > `.fb014-paper.fb014-doc` — off-white typed report on top of the envelope (z 5). `.fb014-paperclip` clips the paper to the envelope area so the paper visibly disappears into the pocket and can never hang below the envelope. The paper contains `.fb014-scroll` (document body) and `.fb014-foot` (NEXT ASSIGNMENT + CONTINUE, always pinned on the paper).
6. `.fb014-env-cover` — an identical copy of the front face above the paper (z 6). Its `clip-path: inset(T 0 0 0)` animates from `T=100%` (nothing) to `T=0` (full front face) between 0.60 s and 1.26 s, so the front face rises from the bottom over the sheet: the paper is swallowed into the pocket while it also settles down and scales slightly. This is real occlusion, not a fade.
7. `.fb014-flap` moves to z 7 during Stage C (`fb014-stage-c` class set at 1.29 s) so the closing flap lands over the front face.
8. `.fb014-string` — inline SVG (viewBox 0 0 100 100, square zone around both eyelets): loose string path attached to the lower body eyelet, two figure-eight tie paths (`pathLength="1"`, `stroke-dashoffset` reveal), slack path. Visible only once the flap opens.
9. `.fb014-stamp` — inline SVG `CLASSIFIED` stamp (double ruled box, Courier bold, SVG `feTurbulence` + `feDisplacementMap` warp and speckle mask, `mix-blend-mode:multiply`), red-brown ink on manila, rotated −7.4°.

Two brass eyelets: one on the flap tongue (`.fb014-eyelet-flap`, on both flap faces), one on the envelope body (`.fb014-eyelet-body`, on the front face and on its cover copy). Sizes and positions are expressed with CSS container units (`cqw` of the envelope) and orientation-specific custom properties so the string SVG coordinates align with the eyelets at every aspect ratio.

Textures are CSS gradients plus one small inline SVG noise data URI reused for desk, manila and paper; no image assets, no libraries, no video, no canvas loop. The report text is real DOM, generated from the report object.

## 3. Dynamic report content (preserved from FB-014)

The renderer receives the same report object from `freebuff_campaign_page_v7.js`; it computes nothing and writes no save. Rendered on the typed paper:

* Seal, `DEPARTMENT OF DEFENSE`, `RESEARCH ACTIVITIES DIVISION`
* `SPECIAL AGENT REPORT` / `(OPERATIONAL)` (visual reference title)
* `AGENT: FRANK IRONS` · `DATE: OCTOBER 17, 1997`
* `SUBLEVEL <id>` · room title · `STATUS: COMPLETE` (green typed highlight as in the reference)
* `OPERATIONAL SUMMARY`: `ELAPSED TIME`, `HOSTILE ENTITIES DEFEATED`, `SURVIVORS ASSISTED`, `TERMINALS ACCESSED` — the four approved visible counters, values exactly as recorded
* `PERSONNEL COMMENDATIONS`: earned commendations (report-only + deferred ones collected by the approved orchestrator), or `NO ENTRIES`
* `NEXT ASSIGNMENT` + destination (e.g. `B2 — MEDICAL INTAKE / TRIAGE`)
* `[ CONTINUE ]` control (brackets are CSS pseudo-elements; the button label stays `CONTINUE`, min-height 44 px, inside the paper)

No letter grades, scores, ranks, percentages or fabricated statistics. Internal-only counters (damage, healing, shots, hits, documents, optional objectives, restarts, bosses, difficulty) never enter the report DOM. The synthetic preview banner (`SYNTHETIC PREVIEW — NOT GAMEPLAY DATA`) and the recovered note (`.fb014-recovered`, `RECOVERED REPORT — …`) are preserved; the approved v7 failure path can still rewrite the recovered note text.

## 4. Closing animation sequence (single CONTINUE activation)

All motion is one CSS timeline started by the class `fb014-closing` on `.fb014-sheet`; each part uses its own animation with an explicit delay, so the stages are fixed offsets from the CONTINUE tap. A single JS completion timer (3500 ms, pause-aware when the document is hidden) calls `onContinue` once at the end. Stage C also adds `fb014-stage-c` (flap z-order) at 1290 ms.

| Stage | Target | Timing in this build | What happens |
|---|---|---|---|
| A — Paper pickup | ~0.4–0.5 s | 0 – 0.50 s (`fbPaperA`) | Paper lifts ~15 px, shifts, rotates −1.7°, grows slightly; its box shadow deepens and shifts; `.fb014-scroll` gets a small skew (`fbPaperFlex`) for paper flex. |
| B — Report insertion | ~0.8 s | 0.50 – 1.28 s | Flap opens (`fbFlap` 0.50–0.79 s, `rotateX` 0→112° with perspective; faces swap at edge-on; inner side visible); paper aligns and settles (0.60–1.28 s, `fbPaperB`); pocket cover rises from bottom to full (`fbCover` 0.60–1.26 s) hiding the sheet inside the envelope; loose string becomes visible from 1.02 s. |
| C — Envelope closure | ~0.4 s | 1.27 – 1.70 s | Flap closes (112° → 0° with a −2.5° settle, `fbFlap` 1.27–1.70 s; faces swap at edge-on); flap z-index switches at 1.29 s so it lands over the front; two eyelets align vertically. |
| D — String fastening | ~0.7 s | 1.70 – 2.40 s | Loose string swings up around the lower eyelet toward the opposite fastener (1.70–1.96 s, `fbStrLoose`); figure-eight tie path 1 draws (`fbTie1` 1.86–2.32 s, stroke reveal), tie path 2 draws (`fbTie2` 1.95–2.37 s); slack arc draws and retracts into the knot (`fbSlack` 1.96–2.36 s). |
| E — Classification stamp | ~0.3 s | 2.40 – 2.70 s | Stamp appears (opacity 0→0.96) snapping from scale 1.55 to 0.955→1.018→1.0, rotated −7.4° (`fbStamp`); the envelope compresses slightly (scale 0.995/0.988, 1.5 px down) at impact (`fbEnvThud`). |
| F — Final hold | ~0.8 s | 2.70 – 3.50 s | Closed, string-secured, stamped envelope holds; at 3.50 s `onContinue` runs the approved transition and the overlay fades out (0.24 s) into the existing next-sublevel arrival. |

**Measured closing duration (Chromium touch/mobile emulation, 844×390):** tap → approved campaign transition start = **3504–3507 ms** in the final acceptance runs (`lastClosingMs` internal measurement 3500–3580 ms across runs; test range asserted 3.3–3.9 s). The sequence is one continuous animation; there are no idle animations while the report is stationary or hidden (`document.getAnimations()` inside the report = 0 in `shown`, `closing` after the timeline, and `hidden` states).

## 5. Sound design (procedural, no new assets)

`freebuff_dossier_audio_v1.js` synthesises everything with the Web Audio API on the user's CONTINUE tap (required for iOS audio unlock). Noise/sine buffers are built once per page. The whole set is scheduled at fixed offsets from the tap so it stays synchronised with the CSS timeline:

| Sound | Offset | Length | Synthesis |
|---|---|---|---|
| `paper-lift` | 0.01 s | 0.47 s | band-passed noise swell (paper rustle) + high-passed paper crackle |
| `flap-open` | 0.50 s | 0.30 s | low-passed noise sweeping 420→170 Hz (cardboard) |
| `paper-slide` | 0.62 s | 0.64 s | band-passed friction noise sweeping 900→520 Hz + second layer |
| `flap-close` | 1.28 s | 0.36 s | low-passed noise sweeping 720→220 Hz |
| `flap-tap` | 1.56 s | 0.16 s | sine 150→82 Hz + short low noise (flap settles) |
| `string-move` | 1.72 s | 0.30 s | narrow band-passed noise 2400→3000 Hz (rope friction) |
| `string-tighten` | 2.04 s | 0.30 s | band-passed noise sweeping 1700→3800 Hz |
| `stamp-thump` | 2.41 s | 0.34 s | sine 62→36 Hz (main thump) + sine 110→58 Hz + low-passed noise body (0.10 s) + short click |
| `stamp-body` | 2.41 s | 0.10 s | low-passed noise burst 260 Hz |
| `stamp-click` | 2.41 s | 0.025 s | paper/ink click |

* Last sound ends at **2.75 s**; the campaign transition starts at **3.50 s** → the dossier sounds never overlap the elevator transition or the B2 arrival audio. No music, no fanfare.
* Volume: `audio.master * audio.sfx` read from the approved `dumb_agent_settings_v1` key (default 1 × 1 when absent/corrupt). The module never writes storage. A zero master/sfx schedules nothing.
* One CONTINUE activation starts exactly one sound set; duplicate taps/API calls are ignored.
* If a report is dismissed mid-sequence (`hide(true)`), `stop()` ramps the master gain down.

## 6. Guards, integrity and recovery

* **One activation:** `triggerContinue()`/tap/Enter are accepted only while `phase==='shown'`. During `closing` the button is `disabled`, `state.busy` is true, the overlay keeps intercepting pointer/wheel/key events (no touch-through), and the sequence cannot start again.
* **Animation is not authoritative:** `onContinue` (the approved v7 `onReportContinue`, which marks the pending record `continuing` and calls the original `FreebuffCampaign.beginTransition('B2', sourceState)`) runs **once, only after the 3.5 s sequence**. The pending record stays `status:'report'` during the animation, so a refresh, suspension or close at any point during the animation leaves the campaign between sublevels exactly as FB-014 does for an open report: on reload `bootRecovery()` shows the same dossier with the recovered note, no transition started, no B2 checkpoint, no double count, no duplicate achievement. The player can never be trapped by a failed animation.
* **Failures restore the report:** if `onContinue` returns `false` or throws, the renderer returns to the stationary review state (closing class removed → CSS animations reverted, button re-enabled, `onContinue` kept for a retry). Verified in `fb014a_accept_3` S11–S12.
* **Background pause:** the completion timer pauses while `document.hidden` and resumes with the remaining time when visible again; the transition cannot start while backgrounded (S9–S10).
* **No duplicate recording:** statistics/achievements/persistence are untouched by FB-014A; `completePending()` in v7 still runs on the approved `transition complete` event. Verified: B1 counted once, unlocks unchanged, aggregates = B1 + active B2 run, `b2-entry` created once.
* **Reusability:** the renderer is sublevel-agnostic — it renders whatever `{sublevel, sublevelTitle, stats, commendations, next}` the approved orchestrator passes. Future B2+ reports use the same envelope, string and stamp sequence with no layout or animation changes per level. Commendation counts: 0 (`NO ENTRIES`), 1 and 3 fit without scrolling at 844×390 and 667×375 (3 is the maximum a B1 run can currently earn: `eyes-open`, `field-research`, `the-descent`); recovered note + 3 commendations also fits at 844×390 and 667×375. From 4+ commendations the document body scrolls inside the paper (touch scroll) while the footer with NEXT ASSIGNMENT and CONTINUE stays pinned on the paper — verified at 6 entries.

## 7. Layout, mobile and future standalone display

* Sizes derive from the viewport: landscape envelope `height:min(80dvh, 50vw)`, `aspect-ratio:1.58`, centred with a small downward offset to leave room for the opened flap; portrait envelope `width:92vw`, `aspect-ratio:0.783`. Font size `clamp(8.8px, 2.78dvh, 11.8px)` (landscape) / `clamp(9.5px, 1.4dvh, 11.5px)` (portrait) → 10.8 px at 844×390, 10.4 px at 667×375, 11.5 px in portrait (never below 9 px).
* The 844×390 and 667×375 checks confirm the DoD heading, seal, title, all statistics, commendations, NEXT ASSIGNMENT and the 44 px CONTINUE control are inside the paper and the viewport — the upper heading clipping of the old FB-014 screenshot is fixed (paper top is inside the envelope with a comfortable margin; the heading block is asserted fully inside the paper and viewport at all three tested viewports).
* No page scroll: `html,body{overflow:hidden}`, overlay `overflow:hidden`, `touch-action:none`; the paper body alone can scroll when a very long commendation list needs it.
* Safe areas: the overlay content is inset by `env(safe-area-inset-top/right/bottom/left)`; the desk bleeds to the physical screen edges. `100dvh`-based sizing follows Safari's dynamic toolbar. Rotation/resizing reflows live (tests resize 844×390 → 667×375 → 390×844 → 844×390 with the report open).
* Container query units (`cqw`) and `container-type:size` need Safari 16+ / iOS 16+ (iPhone 15 ships iOS 17+). `clip-path: inset()` and CSS 3D `rotateX()` with `perspective` are used, both supported since iOS 13/14. SVG `pathLength` + `stroke-dashoffset` are standard Safari features.
* Future standalone/app display modes (viewport-fit cover, no browser chrome) need no change: the layout is driven by the actual viewport and safe-area insets.

## 8. Developer-only animation preview

Unchanged `freebuff_fb014_devtools_v1.js` (enabled only with `?fb014=dev`). `FB-014 DEV` → `PREVIEW REPORT (SYNTHETIC)` renders the dossier with the permanent `SYNTHETIC PREVIEW — NOT GAMEPLAY DATA` banner and sample data (`08:42`, 3, 2, 4, `SAMPLE COMMENDATION`) through the normal renderer. Tapping CONTINUE plays the full closing animation and then closes only the preview, so Ray can review the presentation and the closing sequence repeatedly without replaying B1. The preview never writes the store, the campaign save or achievements (storage keys byte-identical before/after, verified in `fb014a_accept_2` E3–E6).

## 9. Test results (automated + Chromium emulation)

Environment: Playwright Chromium (headless), context 844×390, DPR 2, `isMobile`, `hasTouch`; resize checks at 667×375 and portrait 390×844. This is **browser emulation, not physical device verification**. Scripts: `test-tools/fb014a_accept_*.js`; logs: `test-tools/logs/fb014a_accept_*.log`.

### FB-014A acceptance

| Script | Coverage | Result |
|---|---|---|
| `fb014a_accept_1_report.js` | Real Rookie B1: real terminal + clue inspection recorded, elevator departure → dossier report only after departure, content and real statistics, physical layer DOM, fit 844/667, stationary state with zero report animations, 2.6 s idle review (no auto-close, elapsed frozen), touch-through blocked, refresh during report → recovered dossier (same paper/report, no duplicates, checkpoints kept), CONTINUE → closing only (transition held, one activation, one sound set), refresh mid-animation → recovered dossier again with no progression, duplicate taps/API ignored, stage probes A–F (lift matrix, flap `matrix3d` + inner face, cover clip, loose swing, tie stroke offsets, slack retract, stamp opacity + envelope compression, final hold), measured duration 3504–3507 ms (3.3–3.9 s window), B2 arrives operational with `b2-entry` once, statistics/achievements accurate, no console errors | **32 pass / 0 fail** |
| `fb014a_accept_2_visual.js` | Dev tools only with `?fb014=dev`; synthetic preview labelled, isolated, repeatable; preview CONTINUE plays the closing sequence and closes only the preview; final hold frame (closed outer flap, tie drawn, stamp visible); layouts 844×390 / 667×375 / 390×844 with 3 commendations; 0 commendations; 6 commendations scroll inside the paper with pinned CONTINUE; recovered + 3 commendations at 844 and 667; Veteran journey: map-free interface, ACHIEVEMENTS view 0/4, dossier report with veteran difficulty and real stats, fits 844/667/portrait, CONTINUE reaches B2 once, B2 map-free with ACHIEVEMENTS, no duplicates, no console errors | **21 pass / 0 fail** |
| `fb014a_accept_3_audio_guards.js` | Audio module contract (3500 ms, sound end 2750 ms, default volume); volume from `dumb_agent_settings_v1` (0.5×0.4=0.2), muted schedules nothing, settings key untouched; sound names/offsets ordered, stamp thump at 2410 ms, nothing past 2750 ms; no animations while hidden; stationary report zero animations; duplicate taps + API calls (one activation, one sound set); preview closes, no campaign transition, no animations left; Enter key activation once; background pause during closing (no transition while hidden, completes with remaining time after resume, measured 2856 ms resume-to-close after 1.8 s hidden); onContinue false restores stationary report and allows retry; onContinue throw restores report; valid onContinue called once; no console errors | **13 pass / 0 fail** |

**FB-014A total: 66 pass / 0 fail.**

### FB-014 regression (unchanged v1 page, same branch tree)

| Script | Result |
|---|---|
| `fb014_accept_1_report.js` | 55 pass / 0 fail |
| `fb014_accept_2_b2.js` | 31 pass / 0 fail |
| `fb014_accept_3_veteran.js` | 17 pass / 0 fail |
| `fb014_accept_4_compat.js` | 20 pass / 0 fail |
| `fb014_accept_5_fail.js` | 8 pass / 0 fail |
| `fb014_accept_6_lifecycle.js` | 15 pass / 0 fail |

**FB-014 regression total: 146 pass / 0 fail.** The approved FB-014 page, engines, recovery, achievements UI and the older playtest pages are unaffected.

### §14 acceptance checklist — evidence status

Legend: **A+E** = automated check passed in Chromium touch/mobile emulation; **PHYS** = physical iPhone 15 Safari test pending (not performed).

| # | Item | Status / evidence |
|---|---|---|
| 1 | Physical dossier presentation replaces the digital report | A+E — desktop/envelope/flap/eyelets/typed paper/string/stamp DOM; no digital scanline overlay on the FB-014A page (A5, A9, E2) |
| 2 | Actual gameplay statistics appear on the paper | A+E — real B1 terminal/clue run: elapsed, hostiles 0, survivors 0, terminals 1 (A7, A8; Veteran V3) |
| 3 | Entire report readable in landscape | A+E — heading, seal, title, stats, commendations, next assignment, CONTINUE inside paper/viewport at 844×390 and 667×375 (A9, A15, L1–L2) |
| 4 | Player can review indefinitely | A+E — 2.6 s idle, no auto-close, zero running animations, elapsed frozen (A10–A11) |
| 5 | CONTINUE initiates the closing sequence exactly once | A+E — tap, Enter, API: one activation, one sound set; duplicate taps ignored (A16, A19, S6, S8) |
| 6 | Paper visibly lifts and flexes | A+E — Stage A: paper transform (translateY −12.7 px, rotation), box-shadow change, flex skew animation; A20 |
| 7 | Paper visibly slides inside the envelope | A+E — Stage B/C: paper moves/scales, pocket cover clip rises 100%→0% over the sheet, loose string revealed, paper clipped to envelope (A21–A22) |
| 8 | Envelope flap visibly closes | A+E — `rotateX` 0→112° open (inner face visible, 3D matrix) then 112°→0° with −2.5° settle (outer face), z-order switched for closing (A21–A22) |
| 9 | String visibly winds around the circular fasteners | A+E — loose string swings from lower eyelet toward the upper; two figure-eight tie paths draw via stroke reveal (offsets 0.75→0.37→0.01 px measured), slack arc draws (A23–A24) |
| 10 | String visibly tightens and secures the envelope | A+E — tie offsets reach 0, slack arc retracts (opacity 0.75→0.24), final hold shows both eyelets tied (A24, A26, E7) |
| 11 | Red CLASSIFIED stamp appears with synchronized impact audio | A+E — stamp opacity 0→0.91 at 2.50 s with scale snap, envelope scale 0.996/0.990 at impact, `stamp-thump` scheduled at 2410 ms; distressed SVG ink with multiply blend (A25, S3) |
| 12 | Complete closing sequence lasts approximately 3–4 seconds | A+E — measured 3504–3507 ms tap → transition start; internal 3500–3580 ms (A27, E4) |
| 13 | Next sublevel initializes correctly | A+E — B2 operational after the sequence, `b2-entry` checkpoint once, B2 memory/timer free of report work (A29, A31, V5) |
| 14 | Existing statistics and achievements remain accurate | A+E — B1 once, unlocks unchanged, aggregates = B1 + active B2 run (A2, A30, V3, V5) |
| 15 | Existing save and transition recovery behavior remains intact | A+E — refresh during report and during the animation: recovered dossier, pending kept, no B2 checkpoint, same stats/unlocks/saves; FB-014 regression 146/146 incl. recovery/failure/lifecycle suites |
| 16 | Repeated CONTINUE input cannot duplicate transitions | A+E — button disabled, activations 1, plays 1, transition attempt 1 (A16, A19, S6) |
| 17 | Backgrounding or refreshing does not corrupt campaign progression | A+E emulation — refresh mid-animation (A17–A18), background pause during closing (S9–S10), FB-014 lifecycle regression |
| 18 | Rookie and Veteran modes remain functional | A+E — real Rookie B1→B2 (accept_1), Veteran map-free B1→B2 + achievements (V1–V5), FB-014 regression Veteran suite |
| 19 | Existing achievement review remains functional | A+E — Veteran ACHIEVEMENTS 0/4 (V2), B2 ACHIEVEMENTS present (V5), FB-014 achievement suites pass |
| 20 | Previously approved public playtests remain accessible | Verified on the live GitHub Pages deployment (public smoke: FB-014 v1 page, FB-013 page, campaign v1–v5 pages, Dialogue Recording Studio, FB-014A page, docs, scripts) |

### Screenshots (in `test-tools/shots/`)

Initial dossier and final envelope: `fb014a_report_rookie_844x390.png` (real Rookie report, 844×390), `fb014a_final_envelope_844x390.png` (final classified envelope). Closing sequence frames (developer preview): `fb014a_closing_flap_open_844x390.png`, `fb014a_seq_a1_lift.png`, `fb014a_seq_a3_slide.png`, `fb014a_seq_a4_slid.png`, `fb014a_seq_a5_flapclose.png`, `fb014a_seq_a6_loose.png`, `fb014a_seq_a7_swing.png`, `fb014a_seq_a8_lower.png`, `fb014a_seq_a9_wind.png`, `fb014a_seq_a10_tight.png`, `fb014a_seq_a11_stamp.png`, `fb014a_seq_a12_stamped.png`, `fb014a_seq_a13_final.png`, `fb014a_closing_string_wind_844x390.png`. Layouts and states: `fb014a_report_recovered_667x375.png`, `fb014a_dossier_initial_844x390.png`, `fb014a_dossier_initial_667x375.png`, `fb014a_dossier_3comm_844x390.png`, `fb014a_dossier_3comm_667x375.png`, `fb014a_dossier_3comm_portrait_390x844.png`, `fb014a_dossier_0comm_844x390.png`, `fb014a_dossier_6comm_844x390.png`, `fb014a_dossier_recovered_3comm_844x390.png`, `fb014a_dossier_recovered_3comm_667x375.png`, `fb014a_report_veteran_844x390.png`, `fb014a_report_veteran_667x375.png`, `fb014a_report_veteran_portrait_390x844.png`, `fb014a_dev_preview_synthetic.png`. Key frames were reviewed visually.

## 10. Known limitations

* **Physical iPhone 15 Safari verification was not performed** (no device in this environment). All checks are Chromium touch/mobile emulation. The procedural Web Audio sounds, the 3D flap `rotateX` + perspective rendering, `container-type`/`cqw` layout and `clip-path` animation should be confirmed on the real device with the checklist in §11.
* Sound is procedural (synthesised noise/sine bursts), not recorded assets; it is restrained and silent when `audio.master * audio.sfx` is 0, but cannot be judged by ear in headless tests. Audio unlock happens on the CONTINUE tap; if the browser blocks audio (e.g. hardware mute switch on iOS), the animation still runs normally.
* Desktop browsers with the Fullscreen API: unchanged from FB-014 — the renderer exits an active stage fullscreen before presenting; irrelevant on iPhone Safari (no element fullscreen on iPhone).
* Only the B1 → B2 edge is implemented in the campaign orchestrator (as in FB-014); the dossier itself is sublevel-agnostic and needs no change when later edges exist.
* From 4+ commendations the document body scrolls inside the paper while the footer/CONTINUE stay pinned; a B1 run can currently earn at most 3.
* The `CLASSIFIED` stamp uses an SVG displacement/speckle filter; on very old browsers without SVG filters it degrades to a clean red stamped box (still on-paper, not glowing).
* `cqw`/container query units require iOS 16+; iPhone 15 ships newer. A browser without them would misplace the eyelets relative to the string SVG.
* Background tab emulation (`document.hidden` override) is not identical to real iOS Safari suspension; real suspend/resume is on the physical checklist.
* Campaign data stays browser-local (`localStorage`), as in FB-014.
* The achievement review interface and notifications are intentionally unchanged in FB-014A.

## 11. Concise physical iPhone 15 Safari acceptance checklist

1. Open `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_reports_v2.html` in **Safari on the iPhone 15**, landscape. Gate is readable; NEW GAME and CONTINUE GAME reachable; older URLs (`playtest_freebuff_campaign_reports_v1.html`, `playtest_freebuff_campaign_performance_v1.html`, campaign v1–v5, `dialogue-studio/index.html`) still open.
2. NEW GAME → B1. Complete B1, enter the service elevator. After the departure presentation, the **dossier** fades in: dark desk, manila envelope, typed SPECIAL AGENT REPORT, seal, DoD heading fully visible (not clipped), SUBLEVEL B1, RECEPTION / ADMINISTRATION, STATUS: COMPLETE, the four statistics matching your run, PERSONNEL COMMENDATIONS, NEXT ASSIGNMENT, boxed `[ CONTINUE ]`.
3. Leave it untouched for 10 s: nothing moves, nothing closes. Check safe areas: heading clear of the Dynamic Island, CONTINUE clear of the Home indicator, no page bounce or scroll.
4. Rotate to portrait and back: contents stay inside the envelope, no horizontal scroll, CONTINUE reachable.
5. With volume up (and the ring/silent switch on ring), tap **CONTINUE** twice quickly: only one sequence plays. Watch: paper lifts and flexes → flap opens → paper slides into the envelope and is visibly swallowed → flap folds down → loose string swings up and winds in a figure-eight around both fasteners and tightens → red CLASSIFIED stamp slams down with a low thump → short hold → the existing B2 arrival begins. Check the sounds: paper rustle/slide, cardboard flap, string, stamp thump; no sound continues into the elevator/B2 audio; silent mode shows the animation without sound.
6. Confirm the sequence is about 3.5 s, B2 arrives operational, movement/look work, and no duplicate transition occurs.
7. Reload while the dossier is open, and again about 1 s after tapping CONTINUE: the same dossier returns with the RECOVERED REPORT note and identical numbers; CONTINUE completes B2 arrival exactly once.
8. Background Safari for ~5 s during the closing sequence, then return: the sequence completes and B2 arrival starts normally.
9. Open the Agent Interface (Rookie minimap / Veteran PAUSE): ACHIEVEMENTS tab and records still work; Veteran stays map-free.
10. Optional: open the URL with `?fb014=dev`, tap **FB-014 DEV → PREVIEW REPORT (SYNTHETIC)**: banner `SYNTHETIC PREVIEW — NOT GAMEPLAY DATA`; CONTINUE plays the closing animation and closes only the preview; repeat as often as you like; campaign save/achievements unchanged.

## 12. Rollback procedure

* **Playtest rollback (seconds):** in GitHub Pages settings set the source branch back to `fb-014-reports` (path `/`). The FB-014A page disappears; the FB-014 v1 page, FB-013 page, campaign v1–v5 pages and studio are unchanged.
* **Page-level rollback:** FB-014A adds only new files. Deleting `playtest_freebuff_campaign_reports_v2.html`, `freebuff_dossier_renderer_v1.js`, `freebuff_dossier_audio_v1.js` and this document leaves the FB-014 implementation exactly as approved (no shared file was modified).
