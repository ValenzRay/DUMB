# D.U.M.B. B1–B2 Campaign RC2.1

This public playtest combines the B1 campaign from ValenzRay/DUMB at 1eaaadd820ee5f818296610d164acb6d2ad94099 and B2 Final Integration V1.1 at e3f41755875c15171a38d796baa0678b80b3e1f9. The GitHub Pages builds remain separate.

The elevator, Continue and restart load the same medical wing. The loader checks the cast before opening the elevator automatically. The wing adapter writes campaign checkpoints using world coordinates and restores legacy FB017 checkpoints that have only one patient record. The cargo lift checkpoint restarts the fight at full boss health. Defeating the boss records the result immediately. Retrieving Clive's card and unlocking the lift finish the level.

The B2 achievement inventory includes six terminals, twenty documents, nine patients and the hybrid. Discharged is awaiting a verified timed route. The registry retains the existing margin pending review.

For maintenance, edit the campaign in dist and run python inventory.py before packaging. The root serves the browser build. The pwa directory supplies the installable version and its offline download. The two share origin storage. Import a backup through Options to move progress from a different origin.

## RC2.1 subtitles

B1 and B2 share transparent subtitles with muted green speaker names and slightly smaller white dialogue. A dark outline and shadow keep text legible on light surfaces. Skip controls, timing, audio and gameplay are unchanged.

## RC2 changes

The full intro and Skip Intro use the same B1 start. A suspended audio context can resume on input without holding up the game. The transfer stays black until the wing and checkpoint are ready. Continue and checkpoint restart use the same B2 startup.

The shared dialogue overlay follows recorded lines, including the initial scientist briefing. Each interaction enables Skip Dialogue only for speech. The patient decision, rescue, storage controls, escort, lift and boss arrival retain their original progression. The three lift gurneys are drawn from the open doorway onward. The opening roar uses a single lower, longer cue with no separate inhale. Death audio is unchanged.

## Acceptance checks

- Start in B1, finish the service elevator sequence and continue from the dossier. Check difficulty, health and achievements.
- In B2, complete the checkpoint and observation window briefing. Check four roamers, three ward patients, the storage patient, Sarah and Piper.
- Release both interlocks. Rejoin Clive and follow him to the lift. Restart once to check inventory and encounter state.
- Defeat the hybrid, recover the card, use the door and inspect the B2 dossier.
- Test both difficulties and a backup round trip. Check audio recovery and sustained performance on a physical iPhone.
