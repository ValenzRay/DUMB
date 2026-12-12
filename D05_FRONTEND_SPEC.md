# D.U.M.B. — D05 front-end creative lock

2026-12-12. B1 approved at D04.9; gameplay baseline d048_v5.html. Minor medkit stutter non-blocking. No B1 changes during front-end design.

## D05.1A — Startup and studio splash
- TV static, then console power-on transition, collapsing horizontal CRT line, black pause.
- Use the approved BEAN BOY / GAME STUDIOS stacked metallic lettering with orange-red ellipse and NO mascot. A moving gleam traces the orbit and rests at its original upper-right position.
- Use Ray's recorded vocal sting, New Recording 9.m4a; subtle robotic/harmonizer treatment, not modern exaggerated autotune. Vocal ends at exact gleam landing. First timing pass: 0.75 s static, 0.65 s collapse, 0.20 s black, 1.44 s processed vocal and orbit, 0.58 s hold, 0.35 s transition. Audiovisual proof v1 fully approved by Ray on December 12, 2026. Preserve exact approved MP4 and WAV; not yet integrated into game.

## D05.1B/C — Title screen
- Huge service elevator / heavy industrial access point, underground military bunker entrance. Cold ominous secret-government mood, late-1990s console horror/action mystery, subtle lighting, machinery and atmospheric depth.
- D.U.M.B. acronym with Deep Underground Military Base subtitle directly below. This is title branding only, not in-world facility branding. Facility remains unnamed.
- Classic flashing PRESS START persists indefinitely until the player taps it (or equivalent input). No auto-advance. Press Start leads to difficulty selection per latest creative direction; any future main-menu expansion requires approval.
- Low industrial hum, very faint ventilation, distant machinery and subtle ominous drone. Distinct musical identity after Start.

- After difficulty confirmation, remove menu text, open the same visible title-screen elevator doors, gradually fade the screen and all music/ambient sound to black, hold black for 1–2 seconds (initial test 1.5 s), then begin the approved cinematic intro. No cut to a different elevator or automatic advance before confirmation.

## Difficulty concepts (provisional tuning)
- Rookie Agent: stronger aim assist, more visually obvious gleams on important items.
- Veteran Agent: reduced aim assist, less conspicuous item cues.
- Two modes only for now. No unapproved changes to damage, enemy health, dialogue, plot or progression.

## Sequence
D05.1A splash audiovisual approval → D05.1B title visual → D05.1C Press Start and ambience → difficulty/menu and settings → cinematic intro integration → full front-end verification → B2 development.

## Approved title and B1 arrival carry-forward — December 12
- D05.1B v2 approved visually and interactively: original concrete bunker title artwork, distressed title and subtitle, 320x200 raster, side-by-side typewriter-style difficulty labels without descriptions or panels.
- D05.1B v2.1 adds a restrained dissonant rising suspense tone during elevator opening, fading with the master audio; no dedicated playtest requested. Title transition proof remains separate from the cinematic.
- B1 final integration had retained the B2 access-area QA spawn. Correct production spawn to B1-100 Arrival Lobby at (9.75,19.15), looking north toward reception, rather than the B2 access elevator. Corrected in d049_arrival_v1.html; previous d048_v5.html remains archived and unchanged.
- Frank Irons one-shot arrival observation: 'What the hell? Where is everyone?' Proposed exact wording; trigger after a brief look around the arrival lobby or upon entering reception, once only, no loss of player control. Subtitle and trigger implemented in arrival correction; authentic Ray voice recording still required and must be reviewed before final audio integration. No synthetic substitute. Dedicated full B1 replay not requested; verify arrival on combined front-end playtest.

## Arrival recording and full startup handoff
- Ray provided New Recording 10.m4a. Processed dry master frank_arrival_v1.wav, 48 kHz mono PCM, 2.76 s, measured -17.0 LUFS and -3.8 dB true peak, using noise reduction, high pass, gentle EQ/compression/de-essing. No pitch shift or baked reverb. Audio proof ready for review; actual audio asset has not yet been transferred to GitHub. Existing arrival trigger in d049_arrival_v1.html remains subtitle-only pending audio asset integration.
- Required uninterrupted production sequence: approved Bean Boy startup v1 → approved D.U.M.B. title screen (PRESS START persists until player input) → Rookie Agent / Veteran Agent selection → same title elevator doors open with tension cue → synchronized audiovisual fade to black → 1.5-second black hold → approved 46.5-second opening cinematic Audio Sync v3 (DUMB_Opening_Cinematic_Audio_v3.mp4) plays in full → B1 gameplay starts at corrected arrival lobby spawn (9.75,19.15), facing reception, not B2 access elevator → one-shot Frank observation. No temporary test endpoint, extra menu, separate manual start or automatic skip of cinematic in final integration. Do not regenerate approved opening cinematic. Recover original approved asset before integration.
