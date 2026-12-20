# FB-011D — Pistol Firing Consistency Correction

Public playtest (FB-011D): **https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v5.html**

Baseline: `fb-011c-playtest` at `20c21388f49554db683c3ab7769392ba2ed86540` (FB-011C campaign demonstration v4).
Development branch: `freebuff-development`. Playtest branch: `fb-011d-playtest`.
All FB-011D runtime changes are additive versioned files. Approved FB-007–FB-011C files, patient AI, attack animations, approved weapon assets, `main` and GitHub Actions workflows were not modified. Previously published `playtest_freebuff_campaign_v1.html`, `v2.html`, `v3.html` and `v4.html` and their dependencies remain in place.

## 1. Confirmed root cause

The approved pistol logic, audio, ammunition, damage and reload were not skipping on every shot. The missing presentation came from a timing interaction between the approved shot code and the approved V8 HUD.

- The approved B2 bridge (`frank_hud_v81_checkpoint_bridge.js`) handles a shot in `shoot()`. It spends one round, stamps `shotAt`, plays the approved gunfire audio, and draws the shot state. On a patient hit it then calls the approved world `render()` synchronously inside `shoot()`. Wall and empty-space shots do not call `render()` in `shoot()`.
- The approved V8 HUD (`frank_hud_v81_b2.js`, `frank_hud_v81_shared.js`) uses elapsed time from `shotAt` on each animation frame: the muzzle flash draws only while `0 <= now - shotAt < 65` ms, and the firing/recoil action is active only while `now - shotAt < 290` ms.
- The synchronous patient-hit world render blocks the main thread before the next HUD frame. In the local diagnostic (`test-tools/probe011d_diag.js`, log `test-tools/probe011d_diag.log`) hit renders took about 83–116 ms and the first HUD frame arrived about 88–118 ms after the shot. Every patient-hit shot therefore missed the 65 ms flash window, and the kill shot (render 115.9 ms, first frame +117.5 ms) also showed no recoil pose change. Wall and miss shots called no render inside `shoot()`, their first HUD frame arrived in about 11–13 ms, and both flash and recoil drew normally.
- On a slower phone the same block can push the first HUD frame past 290 ms, so recoil/firing can also be skipped even though the round, audio and damage were applied. This matches the physical iPhone report: effects are restored, but not consistent, especially on patient shots.
- No hit-branch early return was found: `shoot()` returns `true` for hit, wall and miss shots after the state/audio/ammo update. No duplicate shot, extra audio, wrong ammo rule or animation-state conflict was found.

## 2. Correction implemented

### New `freebuff_b2_weapon_consistency_v1.js`

- Runs inside the B2 gameplay window after the approved HUD, the B2 Agent host and the FB-011C clock alignment are ready.
- Wraps `window.FrankHUDCheckpointView` and `window.requestAnimationFrame` once. It records the aligned rAF timestamp of the frame in which the approved HUD reads the weapon view.
- When the view reports a **new** shot timestamp, the wrapper presents that shot to the HUD with `shotAt` set to the timestamp of the first HUD frame that observes it. `now - shotAt` is therefore 0 on that frame, so the approved HUD draws the approved flash immediately and runs the approved recoil curve for its full 290 ms. The 65 ms flash and 900 ms reload timings and all approved sample curves, art, audio, damage and ammo rules stay unchanged.
- Non-HUD callers outside an animation frame keep the raw timestamp. Old shot timestamps are not replayed; suppressed views during briefing holster lock, reload or reset still pass through unchanged. No shot, audio or ammo event is added or duplicated.
- Exposes `window.FreebuffB2WeaponConsistency` (`version: 1`, `ready`, `status()`).

### New `freebuff_campaign_page_v5.js`

- Loaded by the v5 page after the unchanged `freebuff_campaign_page_v3.js` and `freebuff_campaign_page_v4.js`.
- On each B2 stage-iframe load (New Game, automatic B1→B2 transition, or Continue), waits for the FB-011C `FreebuffB2AgentClock.aligned === true`, then injects `freebuff_b2_weapon_consistency_v1.js` into that B2 window. It keeps all approved FB-011B and FB-011C behavior, sets `FreebuffCampaignPage.version = 5` and exposes `FreebuffCampaignPageV5.status()`.

### New `playtest_freebuff_campaign_v5.html`

- Direct copy of the approved v4 page shell with FB-011D title/subtitle and the v5 script tag added after v3 and v4.
- Direct public playtest URL: **https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v5.html**.

No approved weapon bridge, V8 HUD file, atlas, Beretta art, muzzle flash art, audio bank, patient AI or attack animation file was edited.

## 3. Verification results

All automated tests ran on both the local v5 build and the public v5 URL in mobile Chromium emulation (touch input). Physical iPhone/Safari was NOT tested.

### FB-011D focused firing test (`test-tools/probe011d_shots.js`)

- Local v5: **64/64 PASS**. Public v5: **64/64 PASS** (`test-tools/probe011d_shots_public.log`).
- Consecutive shots verified: 3 at a wall, 2 at empty space, 5 at the security checkpoint patient, then reload and 1 shot after reload.
- All 10 pre-reload shots (including all 5 patient hits) showed approved flash colors `#eaa14c`/`#fff0bd` on the rendered HUD canvas, a changed firing/recoil frame after flash, first flash at 0–2.2 ms after the shot's presentation frame, and returned to the approved idle hash.
- Every shot spent exactly one loaded round, kept reserve unchanged, played gunfire audio (`AudioBufferSource.start` rose) and incremented the single shot/audio count once.
- Wall and empty-space shots left patient HP and hit count unchanged. All 5 patient hits registered 20 HP damage each and 5 hits total, defeating the patient (HP 0).
- Reload after 10 shots changed 5/30 to 15/20, played reload presentation and audio cues, did not consume or duplicate rounds, and the next wall shot worked (14/20) with flash and recoil.

### FB-011C weapon/campaign regression adapted to v5 (`test-tools/probe011d_weapon.js`)

- Local v5: **48/48 PASS**. Public v5: **48/48 PASS** (`test-tools/probe011d_weapon_public.log`).
- Passed: launcher/game flow, B1→B2 automatic transition, clock + consistency installation, approved pistol pickup, armed HUD, patient hit flash/visuals, wall firing, pause/resume, firing after pause, movement/look controls, partial/empty/insufficient/full/repeated reload accounting, pause during firing/reload, checkpoint Restart restore, Continue restore in a fresh B2 window, and firing/reload after restore.

### Simulated iOS audio-gate regression (`test-tools/probe011d_ios.js`, MODE=v5)

- Local v5: **15/15 PASS**. Public v5: **15/15 PASS** (`test-tools/probe011d_ios_public.log`).
- Passed: simulated suspended AudioContext unlock by natural touch, automatic B1→B2 arrival without intermediate screen, B2 elevator/movement/look, pistol pickup, touch firing with visuals and gunfire audio, and mobile reload.

### Existing campaign regression probes on local v5

All passed: `probe011a_b1.js` 23/23, `probe011b_b2.js` 30/30, `probe011b_enc.js` 7/7, `probe011b_legacy.js` 11/11, `probe011a_misc.js` 10/10, `probe011b_obj.js` 56/56, `probe011b_rookie.js` 40/40, `probe011b_vet.js` 20/20.

### Previously published URLs

After switching Pages to `fb-011d-playtest` `/`, public `v1`, `v2`, `v3`, `v4` and `v5` HTML files all returned HTTP 200 with their original titles.

## 4. Commit SHAs and deployment

- FB-011C baseline: `fb-011c-playtest` tip `20c21388f49554db683c3ab7769392ba2ed86540`; previous Pages build `1486741944`.
- FB-011D runtime commit on `fb-011d-playtest`: `cb7e98734b901096cb64787cfd7d2a30922be476` (the three additive root files above).
- FB-011D runtime commit on `freebuff-development`: `df239f57388ff3d38cfb1cc53f29e2e2847145bf`.
- GitHub Pages source: `fb-011d-playtest`, folder `/`. Pages build `1486841904` for commit `cb7e98734b901096cb64787cfd7d2a30922be476` completed with status `built`; public probes above ran against that build.
- Documentation/SHA-update commit follows on the same branches.

## 5. Known limitations

- No physical iPhone or Safari test was performed. WebKit/iOS audio-gate behavior was simulated, not run on real WebKit. Real speaker output, touch feel, safe-area insets and rotation remain for Ray's physical acceptance.
- Headless software rendering can drop animation frames. The focused probe samples the HUD canvas after the HUD draws each frame; patient-hit frames in headless can be sparse, so flash was confirmed on at least one rendered frame per hit. The approved 65 ms flash and 290 ms recoil durations are unchanged, and a normal 60 fps device should display them across multiple frames.
- B1 progression path was exercised by the existing regression probes and staged through the existing test path for the long end-to-end weapon probe; no gameplay shortcut or objective was added.

## 6. GitHub Pages rollback

1. In GitHub: **ValenzRay/DUMB → Settings → Pages → Build and deployment**. Set **Source** to **Deploy from a branch**, branch **`fb-011c-playtest`**, folder **`/`** (FB-011C baseline, tip `20c21388f49554db683c3ab7769392ba2ed86540`, build `1486741944`).
2. Wait for the Pages build, then use `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v4.html`. The v5 file will disappear from that source; all FB-011D files are additive and safe to leave on `fb-011d-playtest`.
3. Earlier fallback sources remain: `fb-011b-playtest` `/` (`8436da64f3ed489c8f6f09b9d4984ed9adf08b64`), `fb-011a-playtest` `/` (`d0d203351ab7fa555eb37f0ef8fefc1748a18d14`) or `fb-011-playtest` `/` (`338657d4f4cd8dc97f53c278ea5bd2ec222f812d`).
