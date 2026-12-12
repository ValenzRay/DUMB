# D04.7 — Fatal Genetic Degeneration
Production specification v1 | December 12, 2026 | Creative direction: Ray | Status: proposed implementation, not yet built

## Objective and locked baseline
First overt graphic horror payoff in D.U.M.B. Following the three approved psychic projectiles, the patient's fourth attempted discharge fails catastrophically. Retain D04.6 v6 approved patient appearance, eye correction, music, movement, voice order, nonlethal 15/20/25 damage, melee contact/immunity and homing projectile. No fourth projectile or fourth damage event. Retain Classic 64 visual language. Frank's distinct psychic impact presentation is a separate outstanding polish task; do not silently mark it implemented.

## Canonical fluid material
Source: d046_v6.html lines 1314–1329, makeContaminatedVanity(). Use the existing mystery sink residue palette, not ordinary red or luminous alien green: base #4b3d59, mid #605067, dark #37323e, oily muted green #6d7963 and #8a9277, violet highlight #9a8ba1. Existing secondary accents #777c69, #80718b, #a5ac86 may be used sparingly. Nonemissive; apply B1 lighting and depth. Make the biological connection legible without explaining it in dialogue. Preserve the sink asset unchanged.

## Sequence and timing (provisional)
Time zero for this sequence is confirmed contact of projectile 3, not its release.
- 0–10 s: deteriorating recovery, weakened irregular shamble, head remains at stage 3. No fourth attack before recovery.
- 10–15 s: eligible fourth attempt, wait as long as necessary for real Frank within 1.30 world units (~3.64m), line of sight and patient visible in viewport. Seek a valid position if necessary. No timer-based offscreen death; cinematic camera does not qualify. Do not seize camera, teleport player or remove controls.
- Local fatal sequence time 0–1.4 s: renewed violet charge, skull clutch and loss of balance. Charge grows beyond stage 3, unstable crackle.
- 1.4–2.2 s: irregular convulsions, visible cranial expansion and increasing pressure, knees buckle. Preserve coherent single pair of eyes and attachment of hands.
- 2.2–2.7 s: brief seizure/anticipation, charge flickers; then sudden rupture. Final visual timings provisional. Recheck actual visibility before irreversible rupture; hold at a readable pre-rupture pose and resume when eligible. No forced camera. Player can still choose to turn away immediately afterward.
- 2.7–3.2 s: short graphic rupture with fragmented silhouette, nonemissive sink-colored fluid spray, electrical charge extinguishes; avoid clean circular explosion or comic effect.
- 3.2–4.5 s: weighty collapse into floor-contact corpse pose, splash settles into irregular surface stain/pool. Persistent body at actual collapse location, no despawn or teleport. Encounter resolves once settled.
All times are target values to be tuned in approval passes.

## Presentation
Use existing rig and mesh as source. Implement reversible animation stages before irreversible death. Separate skull/eye/hair visibility from body, keep body and mutant arm. Bounded world-space particles and ground decals, depth-tested and sampled with existing lighting; no particles through opaque surfaces where practical. Floor decals persist and use correct surface height. Evaluate front, side and rear; avoid clipping into walls/doorways, keep traversable route. Original audio: escalating psychic whine, electrical instability, abrupt rupture cue, body impact and brief silence/aftermath. Sync to state events, not wall-clock timers; music stops or fades at rupture (provisional); CRT ambience persists. No new dialogue or borrowed recordings. Any supplied/approved audio stored in repository and verified.

## Implementation and approval gates
D04.7A: silent fourth-attempt animation blocking and visibility eligibility; test recovery, severe swelling, convulsions and anticipation, no irreversible gore yet. Isolated viewer/playtest, retain actual rig.
D04.7B: rupture VFX, fluid palette, fragments and floor splatter, visual approval before audio.
D04.7C: collapse and persistent corpse/decal state, spatial and collision review; integrate visual sequence into real lobby.
D04.7D: original synchronized audio and encounter completion integration; confirm no fourth damage, no attack repeat, music transition, persistent state and readiness signal for D04.8.
Preserve a versioned v6 fallback and obtain approval at each gate. D04.8 owns final dual triggers, fly-through and elevator authorization/unlock; D04.9 full B1 regression; D04.10 front end. Do not bypass milestones.

## Acceptance tests
1. Exactly three nonlethal hits before fourth attempt; no fourth damage or projectile.
2. No fatal rupture behind wall/out of real Frank's view at event start; retreat and return resumes sequence once eligible.
3. Final growth, eyes, hands and anatomy readable at Classic 64 resolution; rupture distinct from earlier violet psychic effects; blood materially matches sink.
4. Body and stains stay at actual event location after looking away, circling and revisiting; no floating corpse, blocking elevator route or unintended traversal exploit.
5. Sound sync and mix intelligible on iPhone; stable frame pacing and input; no repeated death/audio on frame skips or reentry.
6. Original v6 baseline regression; automated source/logic/render tests are not a substitute for live device approval.

No gameplay code changed by this specification. Exact timings, corpse pose, rupture composition, music transition and collision policy require staged creative review.
