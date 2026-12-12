# D04.10 — Front-end and uninterrupted B1 integration (planned)
Ray's direction: after D04.9 complete B1 verification, tie the game together into a continuous startup-to-gameplay experience before moving into B2 development.

Required startup flow:
1. Original Beanboy Studios production card, displayed before the game title screen. Its visual identity and audio will receive separate creative approval.
2. D.U.M.B. title screen with PRESS START prompt.
3. Start menu offering NEW GAME and CONTINUE.
4. NEW GAME plays the already-approved intro cinematic, including its synchronized audio, then transitions directly into B1 gameplay without a separate test/asset setup screen.
5. CONTINUE resumes saved progress without replaying the intro. Proposed: disable Continue until a valid save exists; first implementation can use versioned local browser saves, with explicit checkpoint policy and device/browser persistence limitations to be decided. Do not overwrite a saved game silently when selecting New Game.

Proposed staging: D04.10A Beanboy Studios production card; D04.10B title screen and start menu; D04.10C intro-to-gameplay handoff; D04.10D save/continue and full startup regression. Preserve approved B1, existing intro, and Classic 64 art direction. No in-world D.U.M.B. branding. No implementation at this stage. Continue current D04.6 approval, D04.7, D04.8, and D04.9 first.
