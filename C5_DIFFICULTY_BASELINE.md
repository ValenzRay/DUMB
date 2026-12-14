# C.5 — Difficulty design baseline (approved foundation)
 
B1 is identical in Rookie Agent and Veteran Agent: same scripted damage, pickups, assistance, encounters, and recovery. The selected mode is carried forward to B2, where armed gameplay begins.

| Mechanic (B2 onward) | Rookie Agent | Veteran Agent |
| --- | --- | --- |
| Ammunition availability | More generous | Scarcer |
| Armor pickup availability | More generous | Harder to find |
| Weapon aim assistance | Slight assistance on deliberate fire | None; exact targeting |
| Small-item discovery | More noticeable glints on hard-to-see items | Subtle or absent glints |

Do not change B1 or inflate enemy health to create difficulty. Keep pickup placement, ammunition budgets, armor availability, aim assistance, and glint parameters configurable by mode. Exact counts, placement, assistance strengths, and glint parameters are deferred until armed combat and B2 content can be tested. No B2 gameplay implementation is implied by this design baseline.

## Approved future amendment — exploration minimap (Dec 13, 2026)
Ray approves a difficulty-specific minimap for eventual integration across levels, including a later B1 retrofit. Rookie Agent: corner minimap begins unrevealed except the player's discovered area, progressively fills only as the player visits areas, and retains explored geometry so it remains visible when revisiting or leaving the area. Veteran Agent: no minimap. Do not expose undiscovered rooms or full layout at level start. B1 example: preserve the existing three-NPC-trigger patient-reveal flythrough on both modes; on Rookie, also highlight the revealed hostile event at the previously discovered service elevator with a suitable enemy/event indicator. Marker appearance, undiscovered destination behavior, precise reveal rules and save persistence remain open for design/testing. Do not interpret this as general enemy radar. This is a deferred design requirement, not a gameplay change. It supersedes the original B1-identical rule only for the future map/navigation assistance exception; all other existing B1 difficulty equivalence remains unchanged. Do not retrofit B1 now or modify the current B2 blockout's full inspection map. Implement and verify during a later dedicated map/difficulty pass.

## Approved global environmental readability amendment (Dec 14, 2026)
Rookie only on all floors: passive discovery cues on readable documents and usable CRT terminals in clear view, 4.5m and 6m horizontal range respectively in v2 review; stronger contextual cue and small action prompt only within real interaction range. Paper outline steady warm color, no glint/shimmer/sparkle/pulse. Active CRT brighter green. Doors/control panels eligible for focused cue; ordinary signs/photos excluded from default cue pending future review. Veteran receives no new environmental highlights or prompts; preserve normal interaction and other existing difficulty behavior. Supersedes B1-identical policy for this additional exploration assistance only. Separate B1/B2 Rookie movement review builds produced; visual approval and final integrated difficulty wiring pending.

## Readability v2 visual approval (Dec 14, 2026)
Ray approves the stronger steady document and active CRT cues after movement playtests. Only genuine readable narrative/clue paperwork qualifies; generic schedule/calendar grids or placeholder papers remain decoration, with no highlight or inspection in either difficulty. No separate review required for this correction. Veteran no added cues. Carry approved behavior into subsequent integrated builds; production wiring still pending.

## Confirmed armed combat amendment (Dec 14, 2026)
Both difficulties use five confirmed ordinary Beretta hits to defeat a standard patient (100 HP / 20 damage per hit in approved C.4A review). No enemy health inflation by difficulty. Rookie alone gets slight fire-time assistance against visible enemies; Veteran gets none. Neither mode auto-aims the camera, fires automatically or displays a hostile-target HIT prompt. Shared patient attacks and approved hit/death sounds apply in both modes. Implement during global combat integration, including the checkpoint retrofit; current v10 checkpoint damage and assistance are provisional. See B2_DESIGN_BASELINE.md section 73.
