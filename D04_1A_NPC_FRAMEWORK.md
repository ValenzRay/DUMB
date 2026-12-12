# D04.1A — B1 survivor character framework
Status: proposed production specification for Ray's approval. Baseline d038.html is approved by Ray on Dec 12, 2026; unchanged by this document.

## Scope and visual language
Three non-hostile survivors, with distinct silhouettes, faces and work clothing appropriate to 1997. Match Frank's textured low-poly 3D aesthetic and existing 320x200 render, not billboard cutouts or modern glossy character art. Build independent reusable humanoid rigs; retain Frank's approved assets unmodified. Concept art and pose previews require approval before placement. All new creative details below are proposed, not approved.
 
| ID | Character | Proposed appearance | Rest pose and animation |
|---|---|---|---|
| b1_maintenance | Male maintenance technician | 40s–50s, ordinary build, short untidy brown hair, faded blue-gray work coveralls, boots, utility pockets | Low crouch beside shelving, forearm braced on knee; shallow breathing, quick glance toward doorway, brief startle then head turns to Frank |
| b1_research | Female research assistant | 30s, practical tied-back hair, pale lab coat over muted office clothes, flat shoes, staff ID without legible personal data | Crouched low beneath conference table near open end, arms close to torso, subtle tremor, turns head toward Frank; head below tabletop |
| b1_security | Black male injured security officer | 30s–40s, short cropped hair, dark navy security uniform and duty belt, restrained clothing damage, no usable weapon visible | Seated against wall, legs forward/bent, one hand bracing injury at side, slow labored breathing, small head lift to acknowledge Frank |

## Verified room anchors, not finalized spawn points
D03.8 source defines B1-170 Maintenance (tiles x5–8 y1–2), shelving at (5.8,2.1), workbenches (5.8,1.12)/(7.2,1.12), storage (8.5,1.12), filing (8.5,2.1); candidate concealment beside shelf, face aisle. B1-130 Conference Room A (x7–8 y6–8), meetingTable(7.95,7.45), actual tabletop 0.71–0.76 m, six chairs; use low seated/crouched pose at accessible end, not inside table/legs; if needed modest chair displacement only after visual review. B1-200 Security Office (x1–3 y9–10), desks (1.75,9.15)/(3.0,9.15), filing (1.48,10.83); candidate against unobstructed wall beside filing. Keep doors, terminals, access paths, documents and code note reachable. Exact xyz/facing and support contacts chosen by collision/visibility checks and approved preview; no arbitrary coordinates asserted.

## Runtime contract
One shared NPC manager, separate character asset data. Actor record: id, level, role, mesh/texture/rig references, world position (x,y,z), base yaw, pose, collider/hit volumes, state, state start time, phase seed, look target, interact range, dialogue key, spoken count, visible/alive, flags. Ground world units follow existing 2.8 m/unit. Separate pose skeleton transforms from render mesh and colliders; head yaw limited to natural range. Actor locations stationary for first release. States: hidden_idle/idle, aware, speaking, return_to_idle; injured/fear are per-actor pose profiles; optional startled transient with cooldown. No walking or enemy AI yet. Animation clocks freeze while page hidden. No global animation test controls. State reset only on new session; do not reset spoken flag on B2 travel.

Rendering: reuse depth-buffer rasterization principles and world lighting from Frank, not the existing Frank-only texture/material closure as a generic character implementation. Separate NPC renderer/asset registry with per-actor skin and pose; write correct perspective depth after furniture and before mirror compositing; ensure occlusion by wall, shelving, table and doors, near-plane clipping and floor contact. Reflected NPC support via same mirror mask if physically visible; Frank's existing reflection remains untouched. Frustum/distance cull, precompute skin weights, low poly meshes, update visible idle at bounded cadence (initial target 12–15 Hz, benchmark on iPhone 15); render invalidation includes NPC animation revision even while player stands still; no claim of frame-rate performance before test. Use actual pose bounds/hit volumes, not inflated invisible interaction boxes.

Interaction: integrate with existing traceInteraction and circular interact button; compare NPC ray hit against nearest world/furniture hit, accept only visible unobstructed actual actor, range 1.2 world units max (~3.36 m), nearer targets win. Tap and E retain behavior. No reach animation when talking, no forced camera or frozen movement. Head acknowledges player only when nearby and visible. One conversation at a time, ignore repeat taps while active, subtitles and optional later spatial audio; no double trigger. Moving away may dismiss subtitle, but no hard cut to playing voice unless leaving level/app; exact conversation lifecycle finalized D04.2. NPC collision must prevent walking through exposed bodies while not blocking passages; do not turn entire hiding furniture into extra collision. No required NPC interaction or code bypass; clue remains discoverable independently.

## Dialogue hooks (approved initial lines, actual audio D04.2)
- Maintenance: "Something came up from downstairs. That wasn't a person anymore."
- Research: "They were never supposed to accelerate the process that quickly."
- Security: "Check administration. They write their damn access codes on sticky notes."
- Frank voiced by Ray; NPC voices synthesized, audition/usage rights before approval. Dry mastered audio, spatial source at NPC mouth, room profiles, wall attenuation, one-shot buffer playback without overlaps. No assumption that text-to-speech voice matches demographic identity. No generated voice assets yet.

## Production sequence
D04.1B.1: visual concepts for 3 distinct characters and resting poses (approval).
D04.1B.2: reusable rig, first character pose/animation and isolated render tests (approval).
D04.1B.3: remaining two characters, placement/collision/lighting, idle motion, subtitle-only interaction (approval).
D04.2: final lines, repeat behavior, voice auditions, integration and spatial audio.
D04.1 acceptance: all three are clearly different, occupy actual space, hide plausibly and animate at rest; no clipping into walls/furniture or player; no interaction through occlusion, no duplicated speech, no regression to doors/terminal/elevator/pickups/mirror/HUD; test normal traversal and leave/reenter B1, actual mobile performance. No hybrid, combat, forced timer or damage in this milestone.
