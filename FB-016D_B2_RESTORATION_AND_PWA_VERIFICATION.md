# FB-016D · D.U.M.B. B2 Checkpoint Restoration Fix and Final PWA Reliability Verification — delivery report

Status — Implemented and published on isolated branch **`fb-016d-playtest`** (from FB-016C baseline `fb-016c-playtest` @ `e74bcdf6a029d6b94e95965bad9d9c5aedf911ab`; **not merged to main**; `main`, `fb-016c-playtest`, `fb-016b-playtest`, `fb-016a-playtest`, `fb-016-playtest`, Echo's branches and the Dialogue Recording Studio are untouched). Implementation commit **`b5b1025379cad289bd5e909f484acc8248a1eead`** (tree `cbc8696f4b7a07b9bff7da06d0651dd1af836eec`, single parent `e74bcdf6`). Release identifier **`fb016.1.4`** (previous `fb016.1.3`; `fb016.1.0`–`fb016.1.3` preserved deep-equal in `pwa/releases.json`). **FB-016D is not approved. Final acceptance requires Ray to restore his original exported B2 backup and resume playable gameplay on his physical iPhone running fb016.1.4.** Every result in this report was obtained in a cloud desktop Chromium browser against the preview/dev server or the live GitHub Pages host; **no physical iPhone, Safari WebKit, standalone iOS PWA, touch input or device airplane-mode test was run.** Desktop PASS results are not physical iPhone results.

## 1. Public URLs

| Purpose | URL |
|---|---|
| Safari playtest (new FB-016D entry) | `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb016d_v1.html` |
| Existing PWA installation entry (unchanged Home Screen start URL) | `https://valenzray.github.io/DUMB/pwa/` |
| Recovery deep link | `https://valenzray.github.io/DUMB/pwa/?recover=1#recover` |
| Self-test (19 checks T1–T19) | `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_fb016d_v1.html?fb016=selftest` |
| Developer diagnostics (outside player UI) | append `?fb016=diag` to the playtest URL |
| Historical entries (kept, all 200) | `…/DUMB/playtest_freebuff_campaign_fb016c_v1.html`, `…/fb016b_v1.html`, `…/fb016a_v1.html`, `…/playtest_freebuff_campaign_pwa_v1.html` |

## 2. Root cause (confirmed, reproduced in desktop Chromium)

The failure was in **how the installed app started the shell after an update**, not in the backup schema, backup validation, checkpoint storage, destination resolution or missing B2 files. The FB-016C update pipeline delivered a verified release whose shell then could not initialize the B2 save bridge.

**B2 restoration path.** Backup import validates and applies the backup (unchanged FB-016 transaction), enables CONTINUE, and on CONTINUE the campaign page calls `prepareB2Scene(w)`. That loads `frank_hud_v81_checkpoint_bridge_v2.js` (approved wrapper), which reads `frank_hud_v81_checkpoint_bridge.js` with a **same-realm synchronous `XMLHttpRequest`** and then defines `FrankHUDB2State`. Inside the installed PWA the shell runs at the virtual path `/DUMB/pwa/run/<entry>`. Service workers do not intercept synchronous XHR in Chromium, so without help that request goes to the static host; GitHub Pages returns 404 for `/DUMB/pwa/run/...` (online and offline). FB-016 solved this with the preload bridge (`freebuff_fb016_preload_v1.js`): the boot page fills `sessionStorage.__fb016_preload_v1` with the six sync-XHR source files from the verified release cache (`preparePreload(release)`) before opening the shell, and v1 answers those synchronous reads from that bundle. If the bundle is absent, v1 leaves XHR untouched, `FrankHUDB2State` stays undefined, and the campaign page throws the exact error Ray saw: `B2 save bridge did not initialize`.

**Defect (FB-016C gate `fb016c-boot-1`).** `preparePreload()` was called only on the normal silent-boot path (`startBoot()`). The recovery-panel paths that open the shell did **not** prepare the bundle:

- `installTarget()` — both the "content already intact → clear failed-boot marker and start it" shortcut and the post-install success path set the active release in meta and navigated to the shell;
- `startRelease(id)` — used by `START LAST WORKING RELEASE`, `CONTINUE <active> WITHOUT UPDATING` and `INSTALL UPDATE` after staging.

So when Ray updated the installed application from the recovery/update panel (`INSTALL UPDATE`) and the new release started, `sessionStorage.__fb016_preload_v1` was never written. Every later B2 CONTINUE in that session (including RETRY, which re-enters `prepareB2Scene`) failed identically with `RESTORE FAILED — Continue could not restore B2: B2 save bridge did not initialize. The previous valid checkpoint is preserved.` A normal in-app boot (`startBoot`) did prepare the bundle, which is why the failure depended on the start path rather than on the backup. B1 was unaffected because the B1 scene does not load the B2 checkpoint bridge. All B2 dependency files were present in the release inventories and caches.

**Reproduction.** With the FB-016C gate still cached (old `fb016c-boot-1`, active fb016.1.3), tapping `INSTALL UPDATE fb016.1.4` opened the 1.4 shell with no preload bundle; before the correction the same path (`installTarget`/`startRelease` navigating without `preparePreload`) produced the 404 on `frank_hud_v81_checkpoint_bridge.js` and the identical `B2 save bridge did not initialize` error. Ray's exact exported backup was not received; the failure mechanism was reproduced from the gate path, and Ray's file is still required for final physical acceptance (B7).

## 3. Correction implemented

No timeout was increased, no error was suppressed, checkpoint restoration was not bypassed, and the bridge is not marked ready early. The B2 restore sequence, readiness signal (`FrankHUDB2State` registration), save system, backup format and validation are unchanged from FB-016C. The approved bridge/wrapper/extension files were not edited.

1. **`pwa/index.html` — gate `fb016d-boot-1`.** `preparePreload(release)` is now awaited and must succeed on **every** path that opens the shell: normal `startBoot()`, the `installTarget()` verify-intact shortcut, the `installTarget()` post-install path, and `startRelease(id)`. If the bundle cannot be prepared from the verified cache, the gate shows an explicit failure message and does **not** start the release or change the active release. `startRelease(id)` additionally checks `checkShell(rel)` and refuses to start a release whose verified cache is incomplete. A `sessionStorage` quota/write failure is non-fatal for fb016.1.4+ because the shell-side `ensure()` rebuilds the same bundle from the verified cache (if even that is impossible the release is not started).
2. **`freebuff_fb016d_preload_v2.js` (new; v1 stays byte-identical for earlier entries).** Adds `ensure(win)`: it reads `activeRelease` from `dumb-pwa-meta-v1`, rebuilds the six-file bundle from the verified cache `dumb-pwa-asset-<id>` (`__asset__/` keys) or, as a last resort, from the `/run/` fetch URLs, stores it in `__fb016_preload_v1`, and patches the shell window and the requested window (the B2 gameplay frame). Single-flight, one bounded read, no polling, no timers. When loaded with no bundle on a `/pwa/run/` page it starts `ensure(null)` once, so a shell opened by an **old** gate (1.2/1.3, which cannot prepare 1.4's bundle) self-heals from the verified cache. No-op outside `/pwa/run/`; the public browser playtest keeps native XHR.
3. **`freebuff_campaign_page_fb016d_v1.js` + `playtest_freebuff_campaign_fb016d_v1.html` (new FB-016D shell).** `prepareB2Scene(w)` first awaits `FreebuffFB016Preload.ensure(w)` before any B2 dependency runs. If the checkpoint bridge wrapper still does not register `FrankHUDB2State`, the script error event detail is appended to `B2 save bridge did not initialize (<detail>)` for diagnostics. Everything else is the FB-016C shell (same recovery overlay, validation, timeouts, Options, Download Management and self-test T1–T19).
4. **`pwa/sw.js`** — `SW_VERSION = 'fb016-sw-1.0.3'` (one line; the shell list now includes the two new shell files).
5. **`tools/fb016_generate_inventory.js`** — `ENTRY = 'playtest_freebuff_campaign_fb016d_v1.html'`; `SHELL_EXTRA` adds `freebuff_campaign_page_fb016d_v1.js`, `freebuff_fb016d_preload_v2.js` and `playtest_freebuff_campaign_fb016c_v1.html` (the historical 1.3 entry stays available inside the current release).
6. **`pwa/releases.json`** — regenerated compact: `current: fb016.1.4`, 148 assets / 25,600,053 B (shell 46 / 1,165,181 B; campaign 102 / 24,434,872 B), `virtualEntry: run/playtest_freebuff_campaign_fb016d_v1.html`; `fb016.1.0`–`fb016.1.3` deep-equal to the baseline manifest. `node tools/fb016_generate_inventory.js --check` → `CHECK OK: fb016.1.4 · 148 assets · 25600053 bytes · shell 46/1165181 · campaign 102/24434872`.

## 4. Changed file inventory

Code (implementation commit `b5b1025379cad289bd5e909f484acc8248a1eead`):

| File | Change | Bytes | SHA-256 |
|---|---|---|---|
| `freebuff_fb016d_preload_v2.js` | new — preload bridge v2 with `ensure()` | 8,839 | `d675dda83659a7892024677de2c4cdc045f8af8ca7f9e28331ab764ec73a03a6` |
| `freebuff_campaign_page_fb016d_v1.js` | new — FB-016D shell (awaits `ensure(w)` before B2 deps; bridge error detail) | 42,226 | `075e22452b94b9e4f7147f410cb41763ff504e428d9cabb4afa037d081aab646` |
| `playtest_freebuff_campaign_fb016d_v1.html` | new — FB-016D entry page | 7,049 | `fd168b11680fff270fc13279748b947ed2d76b4c65cc6e205c896d7099738e2e` |
| `pwa/index.html` | modified — gate `fb016d-boot-1`; preload prepared on all shell-start paths; shell/cache check in `startRelease` | 61,757 | `da749e9398408176d832fe39f2d98846d71e9598ab92f6d79e1cd225803549ce` |
| `pwa/sw.js` | modified — `fb016-sw-1.0.3` | 18,100 | `af660cf9ceae38b6a578d2f862ae6d6d136da41401b90a0c1931dd79102fd67a` |
| `pwa/releases.json` | modified — regenerated manifest, release `fb016.1.4` added, 1.0–1.3 preserved | 132,868 | `18380ea5b273d6e9aa179f144888e6988df7d8c52d56aca8bbc87d2f15e2566c` |
| `tools/fb016_generate_inventory.js` | modified — ENTRY + SHELL_EXTRA | 16,342 | `9f7908e7e75f16abfb5b60e958f09b4d087eb7dcf279fcc167e070394e0688c9` |

Documentation (next commit on the branch): `FB-016D_B2_RESTORATION_AND_PWA_VERIFICATION.md` (new) and `FREEBUFF_REPORT.md` (FB-016D section prepended; all earlier sections kept).

Not changed (byte-identical to `e74bcdf`): `freebuff_fb016_preload_v1.js`, `freebuff_campaign_page_fb016c_v1.js`, `playtest_freebuff_campaign_fb016c_v1.html`, `freebuff_fb016c_*.js`, `freebuff_fb016_*.js`, `freebuff_fb015_page_extension_v1.js`, `frank_hud_v81_checkpoint_bridge*.js`, `freebuff_b2_*.js`, `freebuff_save_engine_v1.js`, `freebuff_fb016_backup_v1.js`, all B1/B2/campaign/map/objective/enemy/NPC/audio/asset files, `pwa/manifest.webmanifest`, `pwa/icons/`, every earlier playtest entry, Echo's branches and `dialogue-studio/`. No files removed; no dependencies added.

## 5. How the existing installed application updates to fb016.1.4

The installed app keeps the same start URL, scope and identity (`/DUMB/pwa/`, `pwa/manifest.webmanifest`, same `./sw.js` path, same `dumb-pwa-*` caches and storage keys). No reinstall, no Safari data clearing, no progress reset.

1. **Keep the existing Home Screen app.** Make sure the iPhone is online and open D.U.M.B. from its icon.
2. **First launch after the server change:** as in FB-016C, the very first launch can still run the cached fb016.1.3 shell while the new start page and `fb016-sw-1.0.3` are picked up. If you still see the old title, close the app from the app switcher and open it again. On the next launch the new gate (`fb016d-boot-1`) starts.
3. **Gate:** it detects active `fb016.1.3` < `fb016.1.4` and opens the recovery panel: `Update fb016.1.4 is available. Release fb016.1.3 was not changed. Tap INSTALL UPDATE to download, verify and start it, or tap CONTINUE fb016.1.3 to use the installed release without updating.` Tap **`INSTALL UPDATE fb016.1.4`** once and keep the app in the foreground. 148 files, about 25.6 MB; valid cached files are kept. If the panel is not shown automatically, tap **`RECOVERY`** at the bottom-right (or press and hold about 0.6 s).
4. **Start and verify:** when verification finishes the gate prepares the preload bundle, keeps `fb016.1.3` as the rollback release and starts `fb016.1.4` by itself. `OPTIONS → ABOUT` must show `Release fb016.1.4`; `GAME UPDATES` shows the installed release.
5. **Then follow §8 (physical iPhone retest checklist).**
6. **If the update fails:** reopen the app; the gate returns to the recovery panel with the failure message and keeps verified files (resumable). `COPY DIAGNOSTICS` gives a bounded journal report. `START LAST WORKING RELEASE fb016.1.3` and `CONTINUE fb016.1.3 WITHOUT UPDATING` remain available. Do not delete the app or clear Safari website data; those delete that install's saves.

`INSTALL UPDATE`, `REPAIR`, cache repair and `CONTINUE / START LAST WORKING RELEASE` only read and write app files and Cache Storage; they never clear localStorage/IndexedDB or player saves.

## 6. Acceptance test results

**Environment:** cloud desktop Chromium (Playwright/CDP, 844×390 landscape) against a local preview/dev server of the repository plus the live GitHub Pages host for integrity checks. Representative input is synthetic mouse clicks on real buttons and keyboard events; no touch, no WebKit, no physical device. All PASS below are **desktop Chromium PASS**.

### A. Native checkpoint restoration

| ID | Test | Result | Evidence (desktop Chromium) |
|---|---|---|---|
| A1 | Native B1 checkpoint → CONTINUE → playable B1 | PASS | Startup → NEW GAME → ROOKIE → opening/intro → B1 live; movement (KeyW+ArrowRight 1 s: moved 2.14, turned +2.30) then saved `b1-arrival`; return to title → CONTINUE → TAP TO CONTINUE → B1 live; fidelity pose/health/map/objectives/enemies/items/doors exact; warnings `[]`; KeyD moved 1.89 after restore. |
| A2 | Native B2 checkpoint → CONTINUE → playable B2 | PASS | Live B2 state saved as `b2-entry` (seq 4) → return to title → CONTINUE → B2 ready in 2.6 s; entry ready, `gameplaySafe`, warnings `[]`; fidelity pose, health 63, armor 25, difficulty rookie, weapons (pistol), ammo 9/21, items, hostile patient, doors, objectives engine, map, NPCs, interlocks all exact. |
| A3 | Normal B1→B2 campaign transition, then B2 checkpoint restoration | PASS (desktop, transition invoked through the campaign transition API from live B1 with the captured departure state) | Transition completed in 5.6 s; B2 entry ready, bridge true, `b2-entry` saved (seq 3/4); Continue restored B2 as in A2. |
| A3b | B1→B2 transition by normal play (elevator/trigger reached on foot) | REQUIRES PHYSICAL DEVICE | Not walked here; transition code is unchanged from approved releases. |
| A4 | Correct restoration of supported checkpoint state | PASS | Health 63, armor 25, difficulty rookie, pistol owned+equipped, loaded 9 / reserve 21, inventory `pistol-b2-security`, patient hostile hp 45 / hits 2, map B2 with explored tiles, objectives engine with `b1.access-b2` completed, doors/interlocks/NPCs — compared field by field against the saved checkpoint (deep equality for weapons, ammo, items, enemies, doors, objectives, map, NPCs, interlocks). |
| A5 | Functional player controls and interactions after restoration | PASS (desktop keyboard events) | B1: KeyD moved 1.89 after restore. B2: keys E+W 0.9 s moved 2.76, turned 2.33, `gameplaySafe` true, no errors. |
| A5b | Touch controls / on-device input after B2 restore | REQUIRES PHYSICAL DEVICE | Desktop has no touch input. |

### B. Backup restoration

| ID | Test | Result | Evidence (desktop Chromium) |
|---|---|---|---|
| B1 | Exported B1 backup → Import → CONTINUE → playable B1 | PASS | fb016.1.4 B1 backup (3,751 chars) → validate ok → apply ok (`restored`, recovery copy kept) → Continue enabled → CONTINUE → B1 live; fidelity exact vs backup checkpoint. |
| B2 | Exported B2 backup → Import → CONTINUE → playable B2 | PASS | fb016.1.4 B2 backup (9,055 chars) → validate ok → apply ok → peek `b2-entry` health 63 → CONTINUE → B2 ready, warnings `[]`; health 63, armor 25, pistol, ammo 9/21, items, hostile patient, doors, objectives, map, NPCs, interlocks all exact. |
| B3 | Valid earlier-release B1 and B2 backups → Import → CONTINUE | PARTIAL (fb016.1.3 PASS; 1.2-and-earlier not run) | Genuine fb016.1.3 backups: the actual 1.3 shell (from the 1.3 cache, launched via `CONTINUE fb016.1.3 WITHOUT UPDATING`) continued from the live checkpoint and exported backups with its own 1.3 adapters and backup builder (`app.release fb016.1.3`: B1 3,751 chars, B2 9,057 chars). Imported in fb016.1.4: B1 playable, B2 ready, fidelity exact. No 1.2-or-earlier backup fixture was generated (the legacy 1.2 gate required a fresh browser context that the preview host rejected); the backup format and validation code are unchanged since 1.0. |
| B4 | B2 restoration following an application update | PASS | Seeded installed release 1.3 → gate `Update fb016.1.4 is available` → `INSTALL UPDATE fb016.1.4` → 1.4 shell active, previous 1.3 → return to quick title → import B2 backup → real click CONTINUE GAME → B2 ready in 3.1 s, fidelity all exact, warnings `[]`. Repeated after a rollback to 1.3, a full re-download/update and a fresh re-import of the B2 backup: B2 ready in 3.0 s, fidelity all exact. |
| B5 | B2 restoration with a fully downloaded offline release | PASS (desktop cache-only simulation) | Separate tab, CDP Network offline + `navigator.onLine=false` shim; fresh network fetch fails; gate offers `START CURRENT RELEASE` → 1.4 shell from cache → startup → CONTINUE GAME → B2 ready, warnings `[]`, fidelity all exact vs backup, controls moved ~2.8 / turned ~2.0, active release 1.4. |
| B5b | B2 restoration in real airplane mode / OS network loss | REQUIRES PHYSICAL DEVICE | Not testable here. |
| B6 | Repeated import and restoration without unintended state changes | PASS | Two further B2 import → CONTINUE cycles: each identical to the backup state; checkpoint list `[b2-entry seq 4, b1-arrival seq 2]`, no duplicates or drift. |
| B7 | Ray's original exported B2 backup → Import → CONTINUE on fb016.1.4 | REQUIRES PHYSICAL DEVICE | File not received; not tested. This is the primary acceptance step. |

### C. Failure handling

| ID | Test | Result | Evidence (desktop Chromium) |
|---|---|---|---|
| C1 | Invalid backup rejection without checkpoint loss | PASS | `not a backup`, `{}`, tampered B1 backup, tampered B2 backup (health 63→99): `validate` false, `applyValidatedBackup` → `{ok:false, reason:'not-validated'}`; raw save document unchanged; checkpoint `b2-entry` seq 5 health 63 unchanged. |
| C2 | Failed restoration followed by a clean retry | PASS | Removed `frank_hud_v81_checkpoint_bridge_v2.js` from the 1.4 cache and set a dev-server 503 for it; CONTINUE → `RESTORE FAILED — Continue could not restore B2: Unable to load frank_hud_v81_checkpoint_bridge_v2.js The previous valid checkpoint is preserved.` with RETRY / OPEN OPTIONS / RETURN TO TITLE; no game window, stage reset, audio inactive, save raw unchanged. Fault cleared, repair 147→148, RETRY → clean initialization, B2 ready in 3.4 s, entry attempts 1, warnings `[]`, `gameplaySafe`, fidelity all exact, controls work, checkpoint still seq 5. |
| C3 | Repeated restoration attempts without resource accumulation | PASS (observable signals) | Two failed attempts in a row: iframes 1, no game window, audio not active, starting/transition/busy false, raw save identical. Clean retry: iframes 1, one B2 window/frame, one running audio context, entry initialization attempts 1, caches normal (1.4: 148), errors `[]`. Direct timer/heap accounting is not observable in the desktop browser. |
| C4 | Return to title following a failed restoration | PASS | RETURN TO TITLE → quick title menu (state menu, `continueValid` true, START visible, recovery closed, checkpoint seq 5). CONTINUE again with the fault still blocked → identical `RESTORE FAILED`, save unchanged, one iframe. |
| C5 | Open Options following a failed restoration | PASS | OPEN OPTIONS from the recovery overlay → Options panel opens (6 categories), recovery hidden; 4 s idle stays open, no new errors; BACK closes Options and shows the same `RESTORE FAILED` recovery with the same buttons. |
| C6 | Interrupted initialization and subsequent recovery | PASS | CONTINUE B2, then navigate to `/DUMB/pwa/` while the B2 scene was still loading (bridge not yet present) → gate auto-starts 1.4 shell → title ready, `continueValid` true; save document byte-identical (active `b2-entry`, seq 5, same `updatedAt`); CONTINUE → B2 ready in 2.9 s, fidelity all exact, warnings `[]`. |
| C7 | Preservation of the previous valid checkpoint throughout failure handling | PASS | In C1, C2, C4, C5, C6 and failed RETRY attempts the raw `dumb_campaign_save_v1` document was unchanged and the checkpoint remained `b2-entry` seq 5, health 63 / armor 25 / pistol 9/21. |

### D. Regression testing

| ID | Test | Result | Evidence (desktop Chromium) |
|---|---|---|---|
| D1 | Download Management verification and repair | PASS | Deep readiness 148/148 (25,600,053 B). Deleted `freebuff_b2_save_v2.js` → `offlineReady` false, 147/148, missing listed; `startOfflineDownload` repair → 148/148. Corrupted `maintenance_mh_v1_data.js` (wrong bytes) → 147/148, missing+corrupt listed; repair → 148/148, cached bytes 577,977 and SHA-256 equal to the manifest. Deleted 10 assets (138/148) → start then cancel → `{ok:false, reason:'cancelled', done:138}`, not ready; resume → 148/148 `offlineReady`. Checkpoint preserved in every case. Download Management UI, ids and behaviour not redesigned. |
| D2 | Options idle stability and repeated navigation | PASS | Options opened from the title by real click: Game Settings, Save Management, Download Management, Updates and About views open; Download Management shows `OFFLINE READY · 148 / 148 files verified`, stable after 2.5 s idle, not busy; About shows `Release fb016.1.4`. Eight repeated open → navigate → back → close cycles all clean; DOM nodes 208→208; one Options panel; demo resumed at the menu. Self-test T15 (10 consecutive cycles) passes. |
| D3 | Background and foreground recovery simulation | PASS (desktop simulation) | B2 live: `_lifecycle.pauseForBackground()` → paused, pause controller paused, audio context suspended, 500 ms movement keys produce zero pose change; `resumeFromBackground()` → `{resumed:false, pausedUi:true}`, Agent Interface shows RESUME GAME; tapping `#fbagent-resume` closes it, audio running, controls E+W 0.7 s moved 0.57 / turned 1.57, no recovery overlay. Real device locking/app switching remains covered by Ray's FB-016C PASS and the physical checklist. |
| D4 | Existing recovery and update mechanism regression | PASS | New gate `CONTINUE fb016.1.3 WITHOUT UPDATING` → 1.3 shell with preload bundle releaseId fb016.1.3. Old FB-016C gate → `INSTALL UPDATE fb016.1.4` → 1.4 shell, preload self-healed (`hasPreload` true, v2, releaseId fb016.1.4, 6 files). New gate `INSTALL UPDATE fb016.1.4` → `__fb016_preload_v1` written on the gate page (releaseId 1.4) before navigation. `?recover=1#recover`: recovery panel lists active 1.4 (46/46), last working 1.3 (43/43), latest 1.4; `COPY DIAGNOSTICS` copies the report; `START LAST WORKING RELEASE fb016.1.3` starts the 1.3 shell with preload bundle 1.3 and the checkpoint intact; returning to `/DUMB/pwa/` and `INSTALL UPDATE fb016.1.4` re-downloads after rollback cache cleanup (27.7 s) and restores active 1.4 with previous 1.3, preload v2, 148/148 readiness, checkpoint, settings and achievement preserved. |
| D5 | Preservation of settings and permanent achievements | PASS | Classic 64 toggled ON → OFF in Options; permanent achievement `the-descent` unlocked through the approved achievement engine API (synthetic trigger, not earned by gameplay). After 8 Options cycles, a B2 CONTINUE (ready 3.9 s) and return to title: raw settings identical, achievement count 1; after rollback to 1.3 and re-update to 1.4: settings and achievement preserved; after self-test: settings and save identical, achievement preserved. |
| D6 | Normal New Game and campaign progression | PASS | Full approved startup (POWER ON → startup film → title → PRESS START → NEW GAME → ROOKIE AGENT → opening → intro → SKIP INTRO) → B1 live; movement; native B1 save/continue; B1→B2 transition; NEW GAME with a save present shows the overwrite confirmation (`Saved progress exists (ROOKIE · B2 MEDICAL INTAKE / TRIAGE · Entered B2 · health 63%)…`); CANCEL keeps the checkpoint (seq 5). |
| D7 | Offline readiness and gameplay | PASS (desktop cache-only) | 148/148 verified, `offlineReady` true; offline gate → 1.4 shell → startup → CONTINUE → B2 live with controls (B5). No network request succeeds while offline. |
| D7b | Physical airplane-mode cold launch and gameplay | REQUIRES PHYSICAL DEVICE | Not testable here. |
| D8 | Self-test `?fb016=selftest` | PASS | 19/19 PASS (T1–T19: startup/title/lettering/safe point/backup validate+restore/invalid backup/Options/settings/map prefs/recovery wiring/dev-only diagnostics/idle renderer/10 Options cycles/SHA-256 vectors/manifest tampering/journal bounds/diagnostic report); report 63 lines. The self-test re-serializes the progress store (377→351 chars); the achievement remains unlocked and the save and settings documents are unchanged. |

**Totals (31 rows):** 25 PASS (desktop Chromium) · 1 PARTIAL (B3) · 5 REQUIRES PHYSICAL DEVICE (A3b, A5b, B5b, B7, D7b) · 0 FAIL. No test failed. PASS rows are desktop results and are not physical iPhone results; D3 is a desktop lifecycle simulation of the background/foreground recovery path, and the physical locking/app-switching behaviour remains covered by Ray's FB-016C PASS.

## 7. Remaining limitations

1. **No physical iPhone, Safari WebKit, standalone iOS PWA, touch or airplane-mode testing.** Ray's original backup was not received; the mechanism was reproduced from the FB-016C gate update path, not from that file. B7 remains the deciding check.
2. **B2 test state.** The rich B2 checkpoint (health 63, armor 25, pistol 9/21, hostile patient hp 45 / hits 2) was produced in a live B2 scene using the approved save-bridge and armor hooks, then captured and saved by `FreebuffB2Save.saveCheckpoint('b2-entry')`. It was reached through the campaign transition API from live B1 with the captured departure state, not by walking to the elevator.
3. **Earlier-release fixtures.** Genuine fb016.1.3 backups were produced by the real 1.3 shell/adapters from the 1.3 cache; earlier than 1.3 was not generated here (legacy gate needed a fresh browser context the preview host rejected). The backup envelope, schema versions and validation are unchanged since 1.0.
4. **Offline simulation.** CDP Network offline plus a `navigator.onLine=false` shim; not OS-level airplane mode.
5. **C2 fault injection.** Cached assets bypass dev-server faults, so the failure was injected by deleting `frank_hud_v81_checkpoint_bridge_v2.js` from the 1.4 cache and returning 503 for it. This tests the failure/retry path with a missing wrapper; the original sync-XHR 404 (`frank_hud_v81_checkpoint_bridge.js`) was reproduced separately on the FB-016C gate path.
6. **Resource checks.** Iframes, frames, audio contexts, initialization attempts, DOM nodes and raw save were measured; timers and heap were not directly instrumented.
7. **Transitional old-gate session.** If the first 1.4 launch is driven by the old cached `fb016c-boot-1` gate, that gate cannot write a preload bundle; the 1.4 shell rebuilds it with `ensure(null)` from the verified cache (verified on desktop). The FB-015 page extension's six-file preload in that single transitional session was not separately verified; every gate-driven start path prepares the bundle explicitly and was verified.
8. **Gate limits (unchanged from FB-016C).** The gate cannot repair an install that cannot complete a launch; on iOS a Safari tab generally has separate storage from a Home Screen app, so a Safari visit is not a repair of the installed copy.
9. **Long-duration idle and visual review.** FB-016C measured 10-minute idle behaviour and Ray physically approved the Options/title presentation; this round did not repeat the long idle run or a visual review because no visual, Options or Download Management files changed.

## 8. Physical iPhone retest checklist (Ray — primary procedure)

Do these in order on the existing Home Screen installation. **Do not delete the app, clear Safari website data or reinstall.** Existing saves, settings and achievements stay in place.

1. **Update the installed app.** Online, open D.U.M.B. from its Home Screen icon. If the old 1.3 title still runs on this first launch, close the app from the app switcher and reopen it. In the recovery panel tap **`INSTALL UPDATE fb016.1.4`** once (or `RECOVERY` / hold ~0.6 s if the panel does not open by itself). Keep the app in the foreground until it starts by itself (148 files, about 25.6 MB; verified files are kept).
2. **Confirm the new release is active.** `OPTIONS → ABOUT` shows `Release fb016.1.4` (`GAME UPDATES` shows the installed release).
3. **Import the original backup** that previously produced the B2 save bridge initialization error: `OPTIONS → SAVE MANAGEMENT` → import → confirm the summary. The panel should report `BACKUP RESTORED … Continue Game is now available` and return to the title menu.
4. **Select `CONTINUE GAME`.** B2 must load without `RESTORE FAILED`. The title should show the saved checkpoint (ROOKIE · B2 MEDICAL INTAKE / TRIAGE · Entered B2 · health …%).
5. **Confirm the expected checkpoint state:** B2 location, health, armor, equipped weapon and ammo, inventory, current objective and map discovery match what you had when the backup was exported.
6. **Confirm gameplay is functional:** move, turn, fire, interact with touch controls; no repeated errors, no pause/restart.
7. **Exit and relaunch:** close the app from the app switcher and open it again; `CONTINUE GAME` again must restore B2. (Also check `OPTIONS → SAVE MANAGEMENT` export once to confirm the updated app still exports.)
8. **Offline check (brief, only if campaign assets are already downloaded):** `OPTIONS → DOWNLOAD MANAGEMENT` shows `OFFLINE READY · 148 / 148 files verified`; enable airplane mode, relaunch, `CONTINUE GAME` → B2 loads; turn airplane mode off.
9. **If anything fails:** on the recovery panel tap `COPY DIAGNOSTICS` and send the text. RETRY performs a clean attempt; `RETURN TO TITLE` and OPEN OPTIONS remain available. From the gate you can also use `START LAST WORKING RELEASE fb016.1.3` or `CONTINUE fb016.1.3 WITHOUT UPDATING` to return to the previous release with your data intact.
10. **Visual confirmation:** startup, title lettering, Options style and Download Management should look the same as the approved FB-016C build (no visual files were changed).

FB-016D is **not approved** until steps 1–7 succeed on the physical iPhone with the original backup, and FB-016D is not declared complete while a remaining defect is open.

## 9. Protected functionality confirmation

- **Approved presentation untouched:** startup, POWER ON / PRESS START, title menu typography, NEW GAME / CONTINUE GAME / OPTIONS, gunmetal/red Options, Options hierarchy and settings, difficulty screen, opening cinematic, intro film — none of these files were edited; `pwa/index.html` changes are limited to the gate's release-start logic, and the new shell/entry are copies of FB-016C with the B2 preload wait and error detail added.
- **FB-016C corrections retained:** self-contained gate, recovery entry point (`?recover=1#recover`, RECOVERY button, 0.6 s hold), event-driven readiness, streaming verified installs, resumable update, bounded diagnostic journal, idle-stable Options, single-flight update/controller APIs.
- **Download Management:** not redesigned or refactored; files unchanged; regression-tested (D1).
- **Save architecture:** one save system, same keys (`dumb_campaign_save_v1`, `dumb_agent_settings_v1`, `dumb_campaign_fb014_v1`), same backup envelope and validation; no second save system, no format change.
- **Historical availability:** releases `fb016.1.0`–`fb016.1.3` in `pwa/releases.json` deep-equal to baseline; `playtest_freebuff_campaign_fb016c_v1.html`, `fb016b`, `fb016a`, `playtest_freebuff_campaign_pwa_v1.html` entries all return 200 on the live host and 1.3 remains startable from the recovery panel.
- **Scope:** no gameplay changes, no aesthetic refinements, no new dependencies, Echo's development branches and `main` untouched, no merge to main.

## 10. Publication verification

- **Commit:** `b5b1025379cad289bd5e909f484acc8248a1eead` on `fb-016d-playtest`; tree `cbc8696f4b7a07b9bff7da06d0651dd1af836eec`; single parent `e74bcdf6a029d6b94e95965bad9d9c5aedf911ab`. The public branch tree contains no temporary workflow or helper file (verified against the local commit: identical tree, `git diff` empty).
- **GitHub Pages:** source switched from `fb-016c-playtest` to **`fb-016d-playtest`** `/` (legacy build, HTTPS enforced, same site URL `https://valenzray.github.io/DUMB/`); build `1498169949` for commit `b5b10253`, status `built`, 2026-12-24T00:39:54Z → 2026-12-24T00:40:42Z (48,132 ms).
- **Live host check (after the rebuild):** all seven changed files on `https://valenzray.github.io/DUMB/` are byte-identical SHA-256 to the committed files (table in §4); live `pwa/releases.json` reports `current fb016.1.4` with `fb016.1.0`–`fb016.1.4`; **148/148 assets** of `fb016.1.4` downloaded from the live host match the manifest's byte size and SHA-256; B2 dependency files are present in the live manifest as `campaign` or `shell` assets (`frank_hud_v81_checkpoint_bridge_v2.js` 3,601 B, `frank_hud_v81_checkpoint_bridge.js` 57,320 B, `freebuff_b2_save_v2.js` 19,865 B, `frank_hud_v81_b2.js`, `frank_hud_v81_shared.js`, `freebuff_b2_holster_v1.js`, `freebuff_b2_flicker_v1.js`, `playtest_b2_scientist_v81_scene.html` 630,066 B) together with the new shell files (`freebuff_fb016d_preload_v2.js`, `freebuff_campaign_page_fb016d_v1.js`, `playtest_freebuff_campaign_fb016d_v1.html` 7,049 B) and FB-016C shell files; live URLs `/DUMB/pwa/`, `/DUMB/pwa/sw.js`, `/DUMB/pwa/manifest.webmanifest`, `/DUMB/pwa/icons/icon-192.png`, the FB-016D playtest entry and the historical entries fb016c/fb016b/fb016a/pwa_v1 all return HTTP 200.
- **This report and `FREEBUFF_REPORT.md`** are added by the next commit on the branch; their live copies are checked against the committed SHA-256 after the Pages rebuild and recorded in the delivery hand-off.
