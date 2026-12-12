# D04.3.2 — Final Vitals and Pickup Polish

Approved revision scope: December 12, 2026.
Baseline: d0431.html (D04.3.1 mechanics approved by Ray). Preserve that build as a fallback.

## 1. Pickup model depth and silhouette

### First aid packet
- Retain the compact white packet and prominent red cross.
- Increase actual model thickness; use a soft, slightly puffed body, tapered or beveled perimeter, visible sealed seams and sidewall depth.
- Make the cross conform to the upper surface. It must remain recognizable from normal first-person viewing distances.
- Keep the floor contact believable; no floating, spinning, or billboard substitution.

### Ballistic vest
- Retain the dark, period-appropriate body armor concept.
- Increase padded torso depth and distinguish front/back panels, neck opening, shoulder straps and side wrap panels through real geometry.
- Maintain a recognizable vest silhouette from oblique and overhead views. Avoid a flat rectangular slab, excessive modern tactical accessories, or exaggerated proportions.

### Shared visual requirements
- Preserve Classic 64 rendering, existing lighting and perspective behavior, physical world scale and pickup targeting.
- Review both objects in the actual game from multiple angles, not just isolated artwork.
- Temporary test placement remains unchanged; final B1 placement and balance are outside this revision.

## 2. Universal damage vignette
- Reuse the red screen-edge vignette approved during the psychic damage test as the common hit-feedback effect for all damaging attacks.
- Physical hits, gunfire, melee, creature strikes and psychic hits use the same red effect. Trigger on actual health or armor loss, including armor-protected hits; no blue replacement for armor hits.
- Use one short, smoothly fading transient per hit; successive damaging hits may retrigger it. No persistent red tint during normal movement or recovery.
- Do not flash for zero damage, pickup collection, healing, armor replenishment or reset.
- Reserve psychic-specific distortion, cranial pulses, camera effects and other supernatural effects for D04.6. Do not add them here.

## 3. Preserve approved functionality
- First aid packet: +25 health; ballistic vest: +50 armor; cap both at 100.
- Immediate application on collection; remove collected model; no inventory slot consumed; leave item available at full corresponding stat.
- Preserve current 60% physical damage absorption (subject to available armor), psychic armor bypass, nonlethal scripted psychic sequence (100 -> 85 -> 65 -> 40 from reset), HUD portrait progression and death/reset behavior.
- Keep temporary VITALS TEST controls. Preserve all approved B1 environment, survivors, dialogue, audio, interaction and media systems.
- No hostile actor, new combat mechanic, final item placement or rebalance in this pass.

## 4. Acceptance checklist
- [ ] Both pickups visibly more substantial in the game; red cross and vest silhouette clear at native Classic 64 resolution.
- [ ] Inspect from front, side and above; no clipping, floating, malformed geometry or target mismatch.
- [ ] Collect both pickups and verify values, caps, disappearance and no inventory consumption.
- [ ] Physical hit unarmored and armored, psychic hit and fatal hit all show the same red edge vignette.
- [ ] Zero-damage and recovery do not flash; effect fades and retriggers cleanly; reset clears it.
- [ ] Existing portrait stages, psychic sequence, death/reset and baseline interaction/audio still function.
- [ ] Ray approves the in-game visual and functional pass.

On approval: lock D04.3 and proceed to D04.4 — Unarmed Combat. This document records the specification only; implementation and verification remain pending.
