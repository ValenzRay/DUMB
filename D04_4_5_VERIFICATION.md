# D04.4.5 — Combined combat verification

Date: 2026-12-12.
Approved playtest baseline: d0444.html, blob 04fb43307253c59874b8abde9e9d3c8199b5120e.
Ray accepted D04.4.4 following device playtest. Short melee reach is accepted by design: unarmed combat is a last resort, not intended as the solution to the B1 encounter.

## Regression results
25 automated source/module/mocked integration assertions passed; inline JavaScript syntax passed.
- Timing agrees across controller and animation; recovery returns to neutral.
- Direct hostile priority, empty attack, direct/assisted interactions, bounded aim assistance, friendly exclusion, occlusion, reach.
- Ten alternating punches defeat 100 HP dummy, one 10 HP application per strike, cooldown, defeated target excluded, cancellation.
- Physical armor absorption, healing cap, 100/85/65/40 psychic progression, nonlethal floor, fatal/reset.
- Six approved sound waveforms unchanged; miss swing only; hit adds confirmed impact at strike time.
- Movement not gated by attack; independent second-finger input and synthetic click suppression.
- Actual reset/strike integration tested with mocked renderer and audio: defeat clears actor and combat target; reset respawns 100 HP dummy.
- Approved survivor and local orientation/mirror media references retained.

## Boundaries
No new gameplay build or balance changes. Tests are not an end-to-end browser/device run; latest user playtest is the visual/feel evidence. D04.4.2 sleeve polish was carried into D04.4.3; no additional art changes here. Practice Frank, diagnostic controls and dummy reset remain in the QA build; remove dummy actor and combat target when integrating actual patient; preserve player mirror actor. Final removal of testing controls in D04.9. Enemy-specific hit reactions remain future work.

## Lock and handoff
D04.4 complete. Next D04.5 — genetic acceleration patient design/model/rig/animation. Preserve approved B1 roadmap: recognizable human transitioning into Grey, uneven proportions, darkened eyes, almost entirely lost hair, slightly enlarged head, abnormal motion/twitches. Concept approval before production. Psychic attacks, progressive swelling and fatal degeneration are D04.6/D04.7; no lethal damage to Frank in this scripted encounter. Timed/authorized elevator triggers remain D04.8.
