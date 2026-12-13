# D06.2B — B2 room functions and furnishings v1 (APPROVED)
Status: approved Dec 13, 2026 with cargo elevator finale revision. D06.2A v2 remains the approved schematic except for the finale annex; no gameplay changes.
B1 source dumb_b1_c5_v1.html uses a 21x21 grid, 243 open cells, 2.8m/unit (1905.12 m² nominal open-cell area, before furnishings); B2 target 1.5–2x this (2857.68–3810.24 m²), to verify from actual geometry. Dimensions below are approximate, not a final tile map.
 
| Zone / room | Proposed dimensions (m) | Furnishings and function |
|---|---|---|
| Arrival lift | Existing lift footprint | Reuse B1 elevator look and controls; continuity |
| Security checkpoint | 11.2 x 8.4 | Security counter, reinforced glazing, CRT monitors displaying security footage, lockers, weapons cabinet with spare magazines (difficulty-dependent quantities), several dead guards, inspect fallen guard and collect pistol beside body |
| Briefing passage | 5.6 x 8.4 | Reinforced observation window/intercom, chamber status panel and two lock indicators; mandatory early briefing |
| NW triage/reception | 14 x 11.2 | Counter, chairs, wheelchairs, CRT, intake paperwork |
| NW supply closet | 5.6 x 8.4 | Metal shelving, linens, boxes, supplies; approved nurse hiding place |
| NW examination room | 8.4 x 8.4 | Exam table, stool, sink, cabinets, diagnostic equipment |
| NE patient holding ward | 19.6 x 16.8 | Proposed ten restraint beds in two rows, wide central walkway, curtains, IV stands, bedside tables, restraints in varying states of breakage, purple iridescent alien ooze traces, fallen charts, ripped curtains, overturned beds, one surviving restrained patient; two doors |
| SW staff offices/records | 16.8 x 11.2 | Desks, CRTs, filing cabinets, patient folders and transfer records |
| SW lockers/restrooms | 11.2 x 8.4 | Metal lockers, benches, sinks, stalls, abandoned uniforms |
| SW provisional safe room | 5.6 x 8.4 | Quiet staff refuge, chairs, supplies, secure door; possible destination for freed patient |
| SE patient prep | 8.4 x 11.2 | Gurneys, trays, exam lamps, cabinets, prep paperwork |
| SE medical storage | 8.4 x 11.2 | Shelving, boxes, locked cabinets, medical supplies |
| SE observation/treatment | 16.8 x 11.2 | Monitoring equipment, examination couches, modest observation glass, records; no advanced genetic machinery |
| Sealed scientist chamber | 8.4 x 8.4 | Reinforced glass, heavy locked door, workstation, CRT, files, intercom; adjacent to cargo elevator access; independent red/green lock indicators |
| Patient-transfer cargo elevator / moving boss arena | 25.2 x 22.4 provisional | Giant patient transport platform, larger than holding ward (~564 vs 329 m²), sparse edge furnishings and clearance for hybrid combat during descent; replaces static transfer bay and separate B3 lift |
 
Corridors: central cross and perimeter loop, typical clear width 2.8–4.2 m; widen at gurney turns and junctions. One or two entrances for most rooms, no door on every wall. Check roaming enemy navigation and player clearance.
Design: maintain believable military-medical look, restrained environmental storytelling, no elaborate genetic machinery. Preserve optional rescue with first-person hands opening restraints and patient retreat to safe area. Exact pickup/lock placement, NPC locations and safe-room mechanics pending D06.2C. Cover behavior, movable props, collision, dimensions and final arena entrance remain to be tested; do not imply approved combat mechanics. Reuse B1 desks, CRTs, cabinets, doors, elevator parts, restroom fittings and lockers where appropriate; create medical beds/restraints, curtains, gurneys, medical carts and cabinets, military security props, reinforced chamber glazing and transfer doors. Distinguish ordinary furnishings from usable objects with existing interaction system; keep clutter outside traversable routes.

## Approval refinements
- Retain all approved room functions, including safe refuge for rescued patient. Restraint and privacy-curtain asset families need varied intact/damaged/displaced states. Alien blood/ooze is purple and iridescent, used as selected traces of transformation.
- Restrained patient is genuinely innocent and distressed, pleading that they are not sick or mutating. Delivery should create uncertainty, but freeing them is the right compassionate choice, not a trap. Optional rescue and first-person restraint release remain locked.
- Scientist identifies his access to the patient-transfer cargo elevator as a way out during the early briefing. Once the two locks are triggered, Frank enters chamber, scientist gives further exposition and escorts him onto the giant elevator. During descent the muscular Gray jumps down and kills scientist, triggering the playable boss fight on the moving platform. Continue downward to B3 after victory. Earlier static boss room and separate B3 elevator/keycard are superseded.
- Exact ammunition counts, dialogue, enemy placements, shaft design and attack/arrival timing remain pending. Candidate implementation of apparent vertical motion and arrival on fight completion is a technical proposal only.
