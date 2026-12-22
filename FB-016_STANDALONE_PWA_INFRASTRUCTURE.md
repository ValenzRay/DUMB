# FB-016 · D.U.M.B. Standalone PWA Infrastructure — implementation and acceptance record

**Assignment:** FB-016 · **Studio:** Bean Boy Studios · **Repository:** ValenzRay/DUMB
**Branch:** `fb-016-playtest` (created from approved baseline `fb-015-audio-v1` tip `1eb42f58482fbebefd033219af7c80e77fb87153`; **not merged to main**)
**Status:** Delivered for Ray's physical iPhone acceptance testing. Desktop/cloud-Chromium verification is complete; physical iPhone items are listed in §15 and are **not** claimed as passed.
**Release:** `fb016.1.0` (130 assets, 24,943,198 bytes; application shell 30 assets / 643,032 bytes; campaign content 100 assets / 24,300,166 bytes; service worker `fb016-sw-1.0.0`)

Public URLs (GitHub Pages source branch `fb-016-playtest`, path `/`):

| Purpose | URL |
| --- | --- |
| Open this in Safari on iPhone, then Share → Add to Home Screen | `https://valenzray.github.io/DUMB/pwa/` |
| Installable application shell (manifest start URL / service-worker scope) | `https://valenzray.github.io/DUMB/pwa/` (scope `/DUMB/pwa/`) |
| Browser playtest entry point (ordinary browser gameplay, no service worker) | `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_pwa_v1.html` |
| Release inventory (machine readable) | `https://valenzray.github.io/DUMB/pwa/releases.json` |
| Documentation | `https://valenzray.github.io/DUMB/FB-016_STANDALONE_PWA_INFRASTRUCTURE.md` |

> Data warning for players: removing the installed app, clearing Safari website data, or iOS storage eviction can remove local progress. Export a backup from APP on the title screen before changing or removing the app.

---

## 1. Architecture overview

FB-016 is additive. Every approved gameplay, campaign, map, objective, save, settings, dossier, audio and dialogue-studio file is byte-identical to the approved baseline. The only existing file modified is the documentation file `FREEBUFF_REPORT.md` (see §3).

```
/DUMB/                                   (GitHub Pages repo root)
├── pwa/                                 STABLE installed-app shell (never replaced by a release)
│   ├── index.html                       boot page: register/activate SW, verify shell, open run/<entry>
│   ├── manifest.webmanifest             web app manifest (relative URLs, id/start_url/scope "./")
│   ├── sw.js                            dedicated service worker, versioned, scope /DUMB/pwa/ only
│   ├── releases.json                    generated release + asset inventory (integrity metadata)
│   └── icons/                           icon-192, icon-512, icon-maskable-512, apple-touch-icon-180
├── freebuff_fb016_release_v1.js         shared helpers: URLs, state/meta, SHA-256, response verification
├── freebuff_fb016_boot_v1.js            boot controller used by pwa/index.html
├── freebuff_fb016_backup_v1.js          portable backup export / validation / transactional import
├── freebuff_fb016_update_v1.js          offline content, readiness, staged updates, cleanup, storage
├── freebuff_fb016_pwa_v1.js             campaign-shell controller (registration, install, updates, backups, lifecycle)
├── freebuff_fb016_ui_v1.js              APP panel, install hint, confirm dialogs, dev diagnostics overlay
├── freebuff_fb016_test_v1.js            41 automated self-tests (?fb016=selftest)
├── freebuff_fb016_preload_v1.js         sessionStorage preload bridge for approved synchronous XHR reads
├── playtest_freebuff_campaign_pwa_v1.html   browser playtest + campaign shell entry (loaded via /pwa/run/ in the app)
├── tools/fb016_generate_inventory.js    no-dependency release inventory generator / --check
├── FB-016_STANDALONE_PWA_INFRASTRUCTURE.md   this document
└── (all approved files unchanged)
```

### Path design

- The service worker lives at `pwa/sw.js`, so its maximum scope is `/DUMB/pwa/`. It registers `./sw.js` with scope `./`. It can never control `/DUMB/index.html`, historical root playtests (`playtest_freebuff_campaign_*.html`, `b1_*.html`, …) or `/DUMB/dialogue-studio/`.
- The application shell opens the campaign entry through a **virtual in-scope path**: `/DUMB/pwa/run/playtest_freebuff_campaign_pwa_v1.html`. The worker maps `/pwa/run/<path>` to the asset `<path>` of the active release for that client, so every subresource loaded relative to that page stays on a controlled URL.
- Approved code that requests root-relative `/DUMB/<path>` URLs is also handled for controlled clients and mapped to the same release for that client. Other requests pass through untouched.
- Network-only operations use an explicit bypass URL `/pwa/__net__/<path>` (for example `releases.json` refresh and asset downloads during preparation). Cache keys never collide with navigable URLs: `/pwa/__asset__/<releaseId>/<path>`.

### Cache layout (all names start with `dumb-pwa-`)

| Cache | Contents |
| --- | --- |
| `dumb-pwa-shell-v1` | Stable shell files only: `index.html`, `manifest.webmanifest`, 4 icons, `releases.json` (7 entries). |
| `dumb-pwa-meta-v1` | One meta record (`activeRelease`, `previousRelease`, `staged[]`, timestamps). |
| `dumb-pwa-asset-fb016.1.0` | Release content. Shell group (30 assets) after boot; campaign group (100 assets) after offline preparation. |
| `dumb-pwa-asset-<newId>` | A staged/updating release, created only when the user asks to download an update. |

The worker only deletes caches whose names start with `dumb-pwa-`. Unrelated caches (other apps, playtests, probes) are never touched (verified: `some-other-app-cache-v1` with a probe entry survived staging, failed updates, rollback, content removal and every cleanup).

### Key design decisions

1. **Release-stable shell, per-release content.** `pwa/` never changes between releases except when the worker itself is versioned. Release content (HTML/JS/models/audio/video) is grouped per release id and served only from that release's cache.
2. **Client pinning.** The worker remembers which release each client first loaded (`clientReleases` map, keyed by client id, refreshed on navigation). A running page keeps receiving its release's assets even if another release is staged or activated elsewhere; a partially downloaded update can never mix into a running game.
3. **Explicit first-install activation only.** No automatic `skipWaiting()` or `clients.claim()` exists. The boot page sends `FB016_SKIP_WAITING` with `reason:'first-install-no-game'` only when there is no controller and no active worker; the worker calls `clients.claim()` only for that reason. A newer worker waits until the app confirms a safe restart at the title gate (`reason:'confirmed-safe-restart'`).
4. **No approved file edits.** FB-016 wraps the approved chain from a new entry page. The only runtime patch is a narrow synchronous-XHR preload bridge (§10).
5. **Offline readiness is verified, never assumed.** An asset is accepted only after HTTP status, content type, byte size and SHA-256 match the release inventory. Readiness is computed from the cache + inventory.

---

## 2. Branch ancestry and isolation

Lineage of the base commit (`git log --first-parent 1eb42f5`):

`main` (untouched) … `fb-011d-playtest` (`693c2cd`) → `fb-012-studio` (`9a5cab0`) → `fb-013-playtest` (`4848193`) → `fb-014-reports` (`26485ca`) → `fb-014a-dossier` (`d599086`) → `fb-014b-dossier` (`fc8597a`) → `fb-015-audio-v1` (`1eb42f58482fbebefd033219af7c80e77fb87153`) → **`fb-016-playtest`**.

- FB-013 and FB-015 are present in the base and are recorded in the report as physically approved by Ray per this assignment.
- Echo's independent B2 patient / NPC / boss branches were not read, merged or modified.
- `main`, `.github` (after temporary assembly cleanup), the dialogue studio and all historical playtest files are unchanged.

---

## 3. Files modified or added

**Modified existing files (1):**

| File | Why |
| --- | --- |
| `FREEBUFF_REPORT.md` | Prepend the FB-016 completion section, record FB-013/FB-015 as physically approved by Ray, and restore the two historical FB-009 lines (`Known limitations`, `Report note`) missing after the FB-009 `Verified on the public URL` bullet. No other line of the report is changed; Echo records are untouched. |

**New files (19):**

| File | Bytes | SHA-256 (first 16) |
| --- | ---: | --- |
| `playtest_freebuff_campaign_pwa_v1.html` | 8,942 | `c971da4d99038193` |
| `pwa/index.html` | 3,805 | `ba4a582b4f5352d4` |
| `pwa/sw.js` | 15,834 | `0996af73b418d1a5` |
| `pwa/manifest.webmanifest` | 916 | `db2be2ddcecae49e` |
| `pwa/releases.json` | 36,694 | `dfc848e6eb4a8ab2` |
| `pwa/icons/icon-192.png` (192×192) | 1,073 | `5f2ef2531175a4ea` |
| `pwa/icons/icon-512.png` (512×512) | 3,774 | `13987352c97611fa` |
| `pwa/icons/icon-maskable-512.png` (512×512) | 3,684 | `217d328cb41c3e28` |
| `pwa/icons/apple-touch-icon-180.png` (180×180) | 1,043 | `23c5736d8e3e761f` |
| `tools/fb016_generate_inventory.js` | 13,653 | `d5f7dd9c35312eb7` |
| `freebuff_fb016_release_v1.js` | 15,519 | `003b115ed06c4f9f` |
| `freebuff_fb016_boot_v1.js` | 16,418 | `f07f98bdcc0f1762` |
| `freebuff_fb016_backup_v1.js` | 25,571 | `bb73f045ffa84a61` |
| `freebuff_fb016_update_v1.js` | 29,484 | `cde45a40e95654cb` |
| `freebuff_fb016_pwa_v1.js` | 28,384 | `085889c95be9148c` |
| `freebuff_fb016_ui_v1.js` | 48,603 | `c8aff2c8456e9525` |
| `freebuff_fb016_test_v1.js` | 28,631 | `b4902c0a7231a965` |
| `freebuff_fb016_preload_v1.js` | 4,840 | `ff7825fcd5e440a9` |
| `FB-016_STANDALONE_PWA_INFRASTRUCTURE.md` | this file | — |

No files are removed. The full SHA-256 of every release asset is inside `pwa/releases.json` and in `tools/fb016_generate_inventory.js --check` output.

**Local test-only files (not uploaded, not part of the deliverable):** `.fb016dev/` (local dev server with Range + fault injection, icon generator), `.fb016_lines187_188.txt` (saved FB-009 lines).

---

## 4. Manifest configuration

`pwa/manifest.webmanifest` (served as `application/manifest+json` by GitHub Pages):

- `id`: `./` → resolves to `/DUMB/pwa/` (stable identity; unchanged by future releases)
- `name`: `D.U.M.B. — Deep Underground Military Base`; `short_name`: `D.U.M.B.`
- `description`: installable standalone build of the B1 + B2 campaign playtest with offline content, safe staged updates and portable backups
- `start_url`: `./`, `scope`: `./` (both `/DUMB/pwa/` under GitHub Pages; never the domain root)
- `display`: `standalone`; `display_override`: `["standalone","minimal-ui"]`
- `orientation`: `landscape` (preference only; no orientation lock is requested at runtime)
- `background_color` / `theme_color`: `#101713` (matches the approved dark military terminal background; boot page and gate use the same colour, so there is no white flash)
- `categories`: `["games"]`
- `icons`: `icons/icon-192.png` (any), `icons/icon-512.png` (any), `icons/icon-maskable-512.png` (maskable)

The campaign page also adds manifest + Apple metadata relative to itself so the browser playtest page is installable metadata-complete, but the installable start URL and SW scope remain `/DUMB/pwa/` only.

All paths are relative, so they resolve under `/DUMB/pwa/` on GitHub Pages without assuming a domain root.

---

## 5. Icons and launch presentation

- Four PNG icons are provided, generated from the established dark terminal look (dark `#101713` field, olive/green frame and D.U.M.B. title typography, amber accent bar): `icon-192.png` (192×192), `icon-512.png` (512×512), `icon-maskable-512.png` (512×512 with safe-zone padding, maskable purpose), `apple-touch-icon-180.png` (180×180, opaque background for iOS).
- Icons are provisional. Replacing the PNG files with the same names/sizes needs no code or inventory change in the shell (they are stable shell files, not part of per-release hashes).
- `pwa/index.html` and the campaign entry both use `theme-color #101713`, dark background, `viewport-fit=cover`, and the boot card is styled to match the game. The boot page uses `100dvh` with an `env(safe-area-inset-*)` padded fixed layout, so launch and rotation do not show white gaps.

---

## 6. Installation experience

- **iOS Safari:** a dismissible hint appears at the campaign title gate only on iPhone/iPad Safari and only when not running standalone: `INSTALL ON IPHONE: SHARE → ADD TO HOME SCREEN → ADD`, with a `HIDE INSTALL HINT` button. The APP panel shows iOS-specific steps and the installable `/DUMB/pwa/` link. Dismissal is stored in `dumb_pwa_state_v1` (`ui.installHintDismissed`) and survives reloads. Verified with an iPhone Safari user-agent in desktop Chromium: hint visible, 40 px high, no horizontal overflow, dismiss hides it, reload keeps it hidden, NEW GAME stays enabled throughout.
- **Browsers with native install prompts:** `beforeinstallprompt` is captured; the APP panel offers `INSTALL APP` and calls the deferred prompt. If the browser does not offer it, the panel says so and gives the menu path. Installation success is never claimed unless the platform fires `appinstalled`; the panel reports installed status only from that event/standalone display mode.
- **Installed mode:** when `navigator.standalone === true` or `display-mode: standalone/fullscreen` matches, both the hint and install controls are hidden; installation guidance is not shown inside the installed app.
- **No blocking:** declining or ignoring installation never blocks browser gameplay. No prompt is shown repeatedly; the hint is only at the gate, not during gameplay.
- **Android/desktop Chromium:** `This browser can install D.U.M.B. as a standalone app.` status line in the APP panel (observed in-cloud), native prompt when offered by the browser.

---

## 7. Standalone gameplay presentation

- The installed app opens `/DUMB/pwa/` → boot page → `/DUMB/pwa/run/playtest_freebuff_campaign_pwa_v1.html`. The campaign shell, approved B1/B2 scenes, Classic 64 rendering, HUD, touch joysticks, attack/interaction controls, Rookie/Veteran differences, title screen, opening cinematic, pause and settings are the approved code, unchanged.
- The campaign page uses the approved layout and adds safe-area padding (`env(safe-area-inset-*)`), `viewport-fit=cover`, `overscroll-behavior:none`, no document scrolling (`overflow:hidden` on the shell) and `user-select:none` only on gameplay surfaces; the APP panel and diagnostics overlays keep their own scrollable bodies with selectable text where appropriate.
- The page does not request the Fullscreen API and does not call `screen.orientation.lock()`. The manifest `orientation: landscape` is a preference; iPhone Safari ignores it. The approved rotate guidance remains, and gameplay recovers after viewport changes (tested: B1 active, landscape 844×390 → portrait 390×844 → landscape 844×390; canvas rescaled to 844×316 / 390×768 / 844×316, no horizontal or vertical overflow, no errors, 60.11 fps post-rotation sample in desktop Chromium with iPhone Safari user-agent).
- Safe-area insets and cutouts cannot be physically evaluated on desktop (`env()` values are 0). See §15 checklist.

---

## 8. Service-worker scope and architecture

`pwa/sw.js`, `SW_VERSION = 'fb016-sw-1.0.0'`. Registered by the boot page with `scope: './'` and `updateViaCache: 'none'`.

**Lifecycle**

- `install`: precaches the 7 stable shell files into `dumb-pwa-shell-v1` (network, cache reload), then `self.skipWaiting()` is **not** called. The worker waits.
- First install only: when the boot page has no controller, it posts `{type:'FB016_SKIP_WAITING', safe:true, reason:'first-install-no-game'}`. For that reason only, the worker calls `skipWaiting()` and `clients.claim()`. If the boot page is still uncontrolled after reload-once, it shows `STARTUP BLOCKED` with retry / browser-playtest actions instead of pretending to work.
- Updates: a new worker (changed `sw.js`) installs and stays in `waiting`. The controller detects it, shows `RESTART TO APPLY WORKER UPDATE` in the APP panel (gate only). Clicking it posts `FB016_SKIP_WAITING` with `reason:'confirmed-safe-restart'` (no `clients.claim()`), the page reloads on `controllerchange`. Verified: bumping `SW_VERSION` to a test value installed a waiting worker, the panel offered the restart, clicking it reloaded the page into the new worker; active release, 130 cached assets and saves were unchanged; `sw.js` reverted to `fb016-sw-1.0.0` for the release.

**Fetch routing** (same-origin only):

| Request | Handling |
| --- | --- |
| `/pwa/` or `/pwa/index.html` navigation | Cached shell `index.html`; falls back to network; friendly offline HTML if neither exists. |
| `/pwa/manifest.webmanifest`, icons, `releases.json` | Shell cache first, network fallback. |
| `/pwa/__net__/<path>` | Network only (`cache:'no-store'`), returns a clean 503/offline error when unreachable. Never cached. |
| `/pwa/__asset__/<release>/<path>` | Internal cache key form only: served from that release's cache (with Range support); 404 if not cached. |
| `/pwa/run/<path>` | Normalized path; navigation or subresource for the client's pinned release; if the file is cached it is served from that release cache (Range-aware); otherwise a clean error (never mixed from another release). |
| `/DUMB/<path>` from a controlled client in `/pwa/` | Mapped to the client's pinned release cache (the approved chain uses root-relative script/asset paths); not found → network passthrough, then optional offline response. |
| `/pwa/sw.js` | Network only. |
| Anything outside `/pwa/` from uncontrolled pages, or other origins | Not intercepted. |
| Unrelated requests from controlled pages (e.g. `/pwa/…` unknown infra) | Network fallback; navigation errors get a readable offline page. |

**Range requests for cached media:** `rangeResponse()` implements single `bytes=` ranges (start-end, start-, -suffix), returns `206 Partial Content` with `Content-Range`, `Content-Length`, `Accept-Ranges: bytes`, and `416` for unsatisfiable ranges. This lets `<video>`/`<audio>` seek in cached media. Verified offline: the opening cinematic (`POWER ON` → 4.0 s video blob) played end-to-end from cache with the server stopped. Explicit mid-video scrubbing was not separately measured; the physical checklist includes seeking the cinematic and checking B1/B2 audio loops.

**Cache ownership:** only `dumb-pwa-` caches are created or deleted. No `caches.keys()` wipe of foreign caches exists anywhere; `cleanupOwnCaches`/`cleanupObsoleteCaches` filter by prefix and keep active, previous and staged releases.

**Client-release pinning:** `clientReleases` maps client ids to the release they loaded; navigation updates the pin for that client; asset requests for a pinned client use that release's cache. No `clients.claim()` on updates, so existing windows keep their release.

---

## 9. Release versioning strategy

- Release id format `fbNNN.M.m` — currently `fb016.1.0`. Asset content is versioned by release: `dumb-pwa-asset-fb016.1.0`.
- `pwa/releases.json` schema `DUMB-PWA-RELEASES` v1: `schemaVersion`, `appId: 'dumb-pwa'`, `current`, `baseline`, `releases { <id>: { id, label, createdAt, baseline, entry, assets[], totals } }`.
- Each asset entry: `path`, `bytes`, `sha256`, `group` (`shell` or `campaign`), `category` (one of `javascript`, `level`, `model`, `dialogue-recording`, `dialogue-data`, `cinematic-video`, `audio-infrastructure`, `interface`, `data`, `pwa-infrastructure`), `level` (`shared`, `B1`, `B2`, `demo`).
- `current` is the newest available release; the installed app's **active** release is recorded separately in the meta cache. Staged releases are listed in `meta.staged[]` with `verifiedAt`, `assets`, `bytes`.
- The meta record (`DUMB-PWA-META` v1) and state record (`DUMB-PWA-STATE` v1, localStorage `dumb_pwa_state_v1`) are separate from save/settings/progress.
- To publish a new release: edit/add files, then run `node tools/fb016_generate_inventory.js --release fb016.1.1 --label "…"`. The generator preserves existing release entries and sets `current` to the new id. Commit `pwa/releases.json` with the changed assets. Never reuse a release id for changed bytes. Rollback of a bad release is a pointer change to the kept previous release or republishing `current` with the last good release.

---

## 10. Asset inventory generation procedure

`tools/fb016_generate_inventory.js` (Node, no dependencies, deterministic; ~44 s full run):

```
node tools/fb016_generate_inventory.js --release fb016.1.0 --label "…" --baseline fb-015-audio-v1
node tools/fb016_generate_inventory.js --check        # verifies pwa/releases.json is current
```

1. **Seeds:** campaign entry `playtest_freebuff_campaign_pwa_v1.html`; all FB-016 modules; direct `<script src>`/`<link href>` of the entry; the six files read by approved code via synchronous XHR (`freebuff_audio_manager_v1.js`, `freebuff_audio_probe_v1.js`, `freebuff_audio_adapter_b1_v1.js`, `freebuff_audio_adapter_b2_v1.js`, `freebuff_fb015_acoustic_test_v1.js`, `frank_hud_v81_checkpoint_bridge.js`); campaign seeds `dumb_b1_v81.html`, `playtest_b1_demo_v1.html`, `playtest_b2_scientist_v81_scene.html`, `dumb_release_media.js`.
2. **Recursive discovery:** follows file-name references in HTML/JS/JSON/CSS (script/link/fetch/string paths and runtime-generated relative paths ending in a known runtime extension) while the referenced file exists and is not excluded.
3. **Dynamic extras (string concatenation):** `audio/MNT_01.mp3`, `MNT_02`, `RES_01`, `RES_02`, `SEC_01`, `SEC_02`, `media/patient_line1_v2.wav`, `patient_line2_v2.wav`, `patient_line3_v2.wav`, `media/orientation.m4a`, `media/frank_mirror.m4a`.
4. **Classification:** files reachable from the entry without gameplay-only seeds form the `shell` group (30 assets, 643,032 B); the rest form `campaign` (100 assets, 24,300,166 B). Totals are computed from the actual list.
5. **Exclusions:** documentation, reports, archives, `tools/`, `pwa/` infrastructure (stable shell files), `dialogue-studio/`, `grey1/`, `.github/`, hidden/dev folders, and three known unreferenced legacy files (`grey1/plasma.js`, `media/opening.mp4`, `media/opening_v4_demo.mp4`, `b1_security_officer_true3d_v3_viewer.html`).

Current inventory (`fb016.1.0`): **130 assets / 24,943,198 bytes**; shell 30 / 643,032 B; campaign 100 / 24,300,166 B. Categories: javascript 82, dialogue-recording 11, audio-infrastructure 11, pwa-infrastructure 8, model 5, dialogue-data 5, level 3, data 2, cinematic-video 2, interface 1. `--check` result: `CHECK OK: fb016.1.0 · 130 assets · 24943198 bytes · shell 30/643032 · campaign 100/24300166`.

**Future sublevels:** add the new scene HTML to `CAMPAIGN_SEEDS` (and any concatenated media to `DYNAMIC_EXTRAS`), run the generator with a new release id. No manual per-file editing is needed for referenced assets. Levels/assets get `level` metadata from the path/metadata table.

---

## 11. Offline download behavior

- **Shell vs campaign:** boot downloads only the 30 shell assets (concurrency 2) from the network bypass URL, verifies each and opens the title screen. Campaign assets are downloaded only when the user chooses `DOWNLOAD OFFLINE CONTENT` in APP. Online play works before the campaign download.
- **Bounded concurrency:** 2 parallel requests for shell and content (worker pool, never loads the whole collection into memory; each asset is fetched, verified, stored as a `Response` with integrity headers (`x-dumb-sha256`, `x-dumb-bytes`, stored content type) and released).
- **Verification before caching:** HTTP 200, not HTML for non-HTML assets (`html-instead-of-asset`), exact byte length, exact SHA-256. Any mismatch fails the job and nothing invalid is cached as verified.
- **Progress:** live text `DOWNLOADING <n> / <total> assets · <bytes> / <total bytes> (<pct>%) · <current path>` plus a progress bar; stalled/failed/interrupted states are explicit. Bytes are actual verified asset sizes from the inventory; percentages use verified bytes. Example observed: `DOWNLOADING UPDATE 4 / 130 assets · 330.0 KB / 23.8 MB (1%) · audio/RES_02.mp3`, and `DOWNLOADING 34 / 130 assets · 982.8 KB / 23.8 MB (4%) · audio/SEC_01.mp3`.
- **Resume / repair:** `cancelDownload()` marks the job `interrupted`; verified assets stay in the release cache; the next download only fetches missing/invalid assets. `verify` performs deep SHA-256 re-hash of every cached asset. Repair after one evicted asset fetched only that asset (1.26 s). Interrupted full download resumed and completed 130/130 in 8.1 s.
- **Failure handling:** messages distinguish `quota` (“not enough storage… progress and saves untouched”), HTTP 404, hash mismatch, size/HTML mismatch, offline/network errors. Offline readiness is never advertised after a failure. Observed with fault injection: `Update failed (hash-mismatch)`, `Update failed (http-404)`, `Download failed (size-mismatch:76/1101424)`, and a simulated `QuotaExceededError` → `Download failed: not enough storage. Remove offline content or free device storage, then retry. Current progress and saves are untouched.`
- **Readiness rules:** `shellReady` = all shell assets present with matching stored sha/bytes; `campaignReady` = all campaign assets present and matching; `offlineReady = shellReady && campaignReady`. Shallow readiness checks stored integrity headers for speed; deep checks re-hash content. UI lines: `Application shell: READY (30 assets · 628.0 KB verified)`, `Campaign content: NOT DOWNLOADED — 0 / 100 assets (23.2 MB)`, `Campaign content: INCOMPLETE — 1 of 100 assets missing or invalid (22.1 MB / 23.2 MB)`, `Campaign content: READY (100 assets · 23.2 MB verified)`.

---

## 12. Update lifecycle and activation rules

States: **active** release (meta `activeRelease`) → **available** newer release (`manifest.current != active`) → **downloading** (job with progress, active cache untouched) → **failed** (retry available; cannot activate) → **verified staged** (`meta.staged[]`, separate cache complete: all assets present + integrity headers match; `stageUpdate` re-checks completeness and totals) → **ready for activation** (`activationInfo()`: `safe`, `staged`, `safePoint`, `saveInProgress`, `transitionInProgress`, `checkpointValid`, `stagedCacheComplete`) → **activated** (meta rewritten, boot page starts the new release, campaign shell confirms initialization → `confirmBoot` records `lastActivation.status='booted'`, `lastUpdate.result='activated'` and runs obsolete-cache cleanup).

Rules implemented and verified:

- Update checks run only at the title gate (automatic check 1.5 s after gate init, plus manual `CHECK FOR UPDATES`), never during gameplay. Staging downloads only on explicit user action. No forced reload exists; no `skipWaiting()`/`clients.claim()` for updates. The APP panel is reachable only at the gate (`#gate[hidden]~#fb016AppBtn` hides the APP button during gameplay).
- Activation requires: gate visible (`isSafeGate()`), no campaign transition running, no save operation in progress, valid staged cache, and a valid saved checkpoint if one exists. No checkpoint is ever created for an update.
- Confirmation dialog (`INSTALL UPDATE — RESTART`) names the new release, says the previous release is kept as a rollback copy, shows the kept checkpoint (`B1 · Imported arrival · ROOKIE`) or states none exists, says settings/achievements are preserved, and warns that unsaved progress since the last checkpoint is lost. Cancel leaves everything unchanged (`Update installation cancelled — the active release is unchanged.`).
- During an active game, the active release cache is never modified or deleted; a staged release lives in its own cache. Existing clients are pinned to their release by the worker, so a running game cannot receive staged-release files.
- Verified lifecycle with a test release `fb016.1.1` (same assets, new id): detected → staged 130 assets into `dumb-pwa-asset-fb016.1.1` in ~11 s while `fb016.1.0` cache stayed at 130 → activated at gate → `active fb016.1.1`, `previous fb016.1.0`, `lastUpdate.result='activated'`, `lastActivation.status='booted'`; both caches kept (130 each); settings (master 0.55, Classic 64 off), achievements (`first-steps`, `second-step`) and checkpoint (`Imported arrival`, health 42, rookie, loaded 7) survived; readiness 130/130; selftest 41/41 passed; FB-015 errors `[]`.
- **Failed update test** `fb016.1.2` (same as 1.1 plus one missing asset): with a corrupt-response fault, staging failed after 86 assets (`hash-mismatch`, `failedPath freebuff_dossier_audio_v2.js`); retry with fault removed failed at the missing asset (`http-404`, `fb016_never_exists_v1.js`); `activationInfo().staged=false`; direct `activateUpdate({releaseId:'fb016.1.2'})` returned `{ok:false, reason:'staged-incomplete'}`; activation button stayed hidden; active `fb016.1.1` and its cache were untouched; offline readiness stayed true for 1.1.
- **Obsolete cache cleanup:** `cleanupObsoleteCaches()` deleted only `dumb-pwa-asset-fb016.1.2` and kept active 1.1, previous 1.0, shell, meta and the foreign `some-other-app-cache-v1` probe.

---

## 13. Recovery and rollback limitations

- **Automatic rollback:** before navigating to a release, boot writes `lastBootAttempt = {release, previous, at, confirmed:false}`. The campaign shell confirms via `confirmBoot` when initialization succeeds. If the next boot finds an unconfirmed attempt for the current target and the previous release's shell is cached, boot rewrites meta to the previous release, clears staged/pending state, records `lastRecovery = {type:'auto-rollback', from, to, reason:'previous boot was not confirmed'}` and starts the previous release. Verified by simulating an unconfirmed boot of 1.1 with previous 1.0: boot showed `PREVIOUS RELEASE RESTORED` (“Release fb016.1.1 did not confirm startup. Previous verified release fb016.1.0 is starting.”), active returned to 1.0, 1.1 cache removed by cleanup, 1.0 cache 130 intact, settings/achievements/checkpoint preserved, offline readiness true.
- **Manual rollback:** if preparing the shell for the target release fails and the previous release's shell is still cached, the error screen offers `START PREVIOUS RELEASE`, which switches meta back and records `lastRecovery.type='manual-rollback'`.
- **Previous release retention:** activation keeps `previousRelease` and both caches (subject to storage). Cleanup keeps active, previous and staged caches; only unkept `dumb-pwa-asset-*` caches are deleted.
- **Storage limits:** if storage cannot hold the staged release, staging fails with `quota` before the active release is affected. The app never deletes the active cache to make room for an unverified update. If the system evicts cached content (iOS storage pressure), readiness drops to not-ready/missing and `REPAIR MISSING ASSETS` re-downloads only missing assets when online.
- **Practical limits (must be documented honestly):**
  - Automatic rollback depends on the previous release's cache still being present and on the boot page + service worker still being functional. If iOS evicts the previous cache, boot cannot auto-roll back; the error screen offers retry, and the online network path remains available.
  - If a new release's *shell* loads but crashes before the campaign shell controller runs `confirmBoot`, rollback happens on the next boot of `/pwa/`. If the campaign page never loads at all, the user can close and reopen the app (or Safari reload `/pwa/`) to trigger rollback.
  - Service-worker code itself is not rolled back by this mechanism: only a worker update (changed `sw.js`) uses wait-then-confirm; fixing a broken worker requires publishing a corrected `sw.js` (browsers check `sw.js` on navigation).
  - iOS can evict caches/localStorage for unused sites; no client API can guarantee persistence on iOS even when `navigator.storage.persist()` resolves true (observed `persisted: true` in desktop Chromium only).
  - Removing the installed app or clearing Safari website data removes local progress; portable backups are the only durable copy.

---

## 14. Backup format and validation

Module `freebuff_fb016_backup_v1.js`. It reuses the approved authoritative stores and schemas and never creates a competing save:

| Key | Schema | Contents |
| --- | --- | --- |
| `dumb_campaign_save_v1` | `DUMB-SAVE` v1 | Campaign checkpoints (difficulty, player health/armor/position, weapons, ammo, inventory/items, enemies, doors, objectives/map state as saved by FB-008/B1/B2) |
| `dumb_agent_settings_v1` | `DUMB-AGENT-SETTINGS` v1 | Master/music/sfx/dialogue volume, look sensitivity, joystick opacity, Classic 64 |
| `dumb_campaign_fb014_v1` | `DUMB-PROGRESS` v1 | Campaign statistics, completion records, persistent achievements |

Only these three allowlisted keys are read. Dialogue studio recordings/IndexedDB, unrelated storage keys and diagnostics are never included (verified: probe key `dialogue_studio_unrelated_probe` was absent from the export and untouched by import/removal).

**Envelope** (`DUMB-backup-YYYYMMDD-HHMMSS.json`, ~1.8 KB observed for one checkpoint):

```json
{
  "signature": "DUMB-PWA-BACKUP",
  "format": "DUMB-BACKUP",
  "formatVersion": 1,
  "app": { "id": "dumb-pwa", "name": "D.U.M.B. — Deep Underground Military Base", "release": "fb016.1.0" },
  "createdAt": "2026-12-21T19:24:22.130Z",
  "schemaVersions": { "save": "DUMB-SAVE/1", "settings": "DUMB-AGENT-SETTINGS/1", "progress": "DUMB-PROGRESS/1" },
  "payload": { "campaignSave": { }, "settings": { }, "progress": { } },
  "integrity": { "algorithm": "SHA-256", "value": "<hex sha256 of JSON.stringify(payload)>" }
}
```

**Export:** `EXPORT BACKUP (.json)` in APP builds the envelope from current valid data, downloads it through a Blob + `<a download>` link (iOS Files-compatible; tested via download interception: filename `DUMB-backup-20261221-192422.json`, `application/json`, 1,785 B, envelope verified, one checkpoint + settings + one achievement, no studio data). `state.lastBackup` records filename/time.

**Import (untrusted input, manual only — nothing is auto-imported at launch):**

1. `IMPORT BACKUP…` uses a file input (`accept=".json,application/json"`, iOS Files picker) and reads the file with `FileReader`.
2. `validateBackupText()` rejects: invalid JSON; non-object; size > 2 MiB (`MAX_BYTES`); depth > 40; nodes > 200,000; arrays > 4,096; strings > 262,144; wrong/missing signature; wrong `format`/`formatVersion`; missing/unsupported payload schema versions; missing payload sections; integrity checksum mismatch; unsafe prototype keys (`__proto__`, `constructor`, `prototype`); checkpoints > 8 or dead/invalid states (health 0/out of range, invalid sublevel destination, invalid difficulty, negative/out-of-range ammo, weapons, items, enemies, doors, objectives, map); out-of-range settings; invalid progress records (unresolved pending transition, invalid achievements/completions).
3. A valid file produces a **confirmation summary** (creation time, newest checkpoint · sublevel · label · difficulty · health, checkpoint count, achievements unlocked, settings summary: master volume, Classic 64) and `REPLACE CURRENT PROGRESS`. `CANCEL` does nothing and reports `Import cancelled — existing progress is unchanged.`
4. `applyBackup()` snapshots the current raw values of the three keys (including absence) into `dumb_pwa_recovery_v1` (`schema:'DUMB-PWA-RECOVERY'`, `reason:'pre-import'`, `previous:{…}`) and reads it back. It writes the three keys, reads each back and re-validates. On any failure it restores the snapshot (or removes keys that were absent) and returns `rolledBack:true`. Restoration never executes imported content as code; it stores only validated JSON documents that the approved save/settings/progress code already reads and validates.
5. After success the page reloads (~0.9 s) so the approved systems load the restored data; `state.lastImport` records time, backup createdAt, checkpoint presence, achievement count and recovery-copy flag.

**Verified with the real UI (PWA mode):**
- Invalid JSON → `IMPORT REJECTED: The selected file is not valid JSON. Existing progress is unchanged.` (confirm hidden, data unchanged).
- Invalid checkpoint (health 0, valid checksum) → `IMPORT REJECTED: Checkpoint state is invalid or out of range (invalid-player-health). Existing progress is unchanged.`
- Unsupported save schema version (9, valid checksum) → `IMPORT REJECTED: Unsupported campaign save schema version. Existing progress is unchanged.`
- Wrong application signature → `IMPORT REJECTED: This file is not a D.U.M.B. PWA backup (application signature is missing or wrong). Existing progress is unchanged.`
- Valid modified backup (master 0.55, Classic 64 off, achievement `second-step` added, checkpoint label `Imported arrival`, health 42, rookie, loaded 7) → summary shown → cancel kept storage identical → confirm restored everything after reload; gate showed the imported checkpoint; recovery copy held the previous data (previous master 0.8); studio probe key untouched; no errors.
- Automated selftest C1–C18 covers envelope, checksum tamper, signature, format/schema versions, invalid checkpoint destination/health, negative ammo, out-of-range settings, invalid pending transition, oversized file, prototype-pollution keys, non-mutation during validation, transactional success preserving unrelated keys, and rollback after a simulated write failure.

---

## 15. Save migration instructions (Safari ↔ installed app)

Safari and the home-screen web app can have separate storage on iOS. Migration is manual and uses only the backup file (no accounts, no cloud, no backend).

**Safari → standalone app**
1. Open `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_pwa_v1.html` in Safari (landscape). At the title screen tap `APP` → `EXPORT BACKUP (.json)` → save to Files (or AirDrop/share).
2. In Safari open `https://valenzray.github.io/DUMB/pwa/`. Tap Share → `Add to Home Screen` → `Add`.
3. Open **D.U.M.B.** from the Home Screen (landscape). At the title screen tap `APP` → `DOWNLOAD OFFLINE CONTENT` (optional for online play).
4. Tap `IMPORT BACKUP…` → choose the saved JSON → check the summary → `REPLACE CURRENT PROGRESS`.
5. The app reloads and the gate shows the restored checkpoint (`CONTINUE GAME`). Verify settings (APP / Agent Interface → SETTINGS) and achievements.

**Standalone app → Safari**
1. In the installed app title screen tap `APP` → `EXPORT BACKUP (.json)` and save the file.
2. Open the browser playtest URL in Safari, tap `APP` → `IMPORT BACKUP…` → select the file → confirm → reload if required.

Reminders shown in the UI: removing the installed app or clearing website data may remove local progress; export regular backups.

---

## 16. Storage management

- `navigator.storage.estimate()` is shown only when supported: `Storage estimate: 94.8 MB used of 10.09 GB available (browser estimate) · Persistent storage: granted` (observed in desktop Chromium; labels say "browser estimate").
- `navigator.storage.persist()` is requested once (at boot when supported) and the result is reported; the app does not assume it succeeds or that iOS honours it.
- `REMOVE OFFLINE CONTENT` (APP panel, gate only): confirmation dialog states exactly what is removed (downloaded campaign content, staged updates, rollback copy) and what is kept (application shell, campaign checkpoints, achievements, statistics, settings). On confirm it removes campaign assets from the active release cache, deletes unkept `dumb-pwa-asset-*` caches, clears download/update state, keeps shell assets and the 7-entry shell cache, never touches save/settings/progress keys or foreign caches. Verified: 100 campaign assets removed, 30 shell assets kept, save/achievements/settings intact, foreign cache probe intact, message `Offline content removed (100 campaign assets, 0 extra cache(s)). Campaign saves, settings and achievements are preserved.`, cancel message `Offline content removal cancelled — nothing was changed.`
- Destructive save deletion is not part of FB-016 and remains separate from cache management. There is no broad `localStorage.clear()`, no IndexedDB deletion, no origin-wide storage reset in FB-016.
- Eviction detection: opening the panel or `VERIFY OFFLINE CONTENT` recomputes readiness; missing assets set `offlineReady:false`, show `INCOMPLETE — n of 100 assets missing or invalid`, and turn the button into `REPAIR MISSING ASSETS`.

---

## 17. Audio and application lifecycle integration

- FB-015 is used unchanged. The preload bridge (§10/§18) supplies the files FB-015 and the B2 save bridge request by synchronous XHR inside the installed app; the FB-015 audio manager, probe, adapters and acoustic test are part of the shell group so they are always available offline.
- First user gesture: the approved title/cinematic power button performs the real gesture. Verified offline: `AudioContext` `running`/unlocked, `FB-015 optimized-B1` / `optimized-B2`, `FreebuffAudioManager` present, FB-015 errors `[]`. In the spoofed-iOS-Safari PWA test, B1 displayed the approved `TAP TO CONTINUE` gate (`#fb011-b1-enter`); tapping it unlocked and continued.
- Background/foreground: on `visibilitychange`/`pagehide`/`blur` while in gameplay, the controller calls the approved FB-009 pause path (`pauseForBackground`) on the current gameplay window; on return it uses `resumeFromBackground` only to refresh state (the game stays paused at the approved pause/Agent Interface; combat does not auto-resume). On the title gate and outside gameplay the hooks are no-ops. No new AudioContext is created by FB-016 (selftest E5).
- Lifecycle checks observed in desktop Chromium: repeated relaunch (cold /pwa/ launches and reloads), offline relaunch, update activation, service-worker restart, rotation cycles — FB-015 errors `[]`, active release stable, no duplicated audio errors, saves intact.
- Device lock/unlock, real iOS interruption behaviour and audio route changes require physical device testing.

---

## 18. Synchronous-XHR preload bridge (critical offline fix)

The approved FB-015 page extension and the approved B2 checkpoint bridge (`frank_hud_v81_checkpoint_bridge_v2.js`) read a few local source files with **synchronous** `XMLHttpRequest`. Chromium does not pass synchronous XHR through service workers, so inside `/pwa/run/` those reads would hit the static host and 404 online and offline.

Fix (no approved file edits): `freebuff_fb016_preload_v1.js` is loaded before the FB-015 extension on the PWA campaign page. It patches `XMLHttpRequest` only for synchronous `GET` requests to the six preloaded files under `/pwa/run/`, answering them from `sessionStorage.__fb016_preload_v1`. The boot page fills that bundle from the verified active-release cache (`preparePreload`) before navigating. The controller also installs the bridge into the `#stage` iframe window via a capture `load` listener (needed for `frank_hud_v81_checkpoint_bridge_v2.js` in B2). Nothing else is intercepted; outside `/pwa/run/` (browser playtest page) native XHR is untouched. The six files are in the shell group so they are always cached.

---

## 19. Application management interface and diagnostics

**APP button** (`#fb016AppBtn`) is visible only at the campaign title gate (CSS `#gate[hidden]~#fb016AppBtn{display:none}`), styled like the approved dark terminal interface. The panel (`#fb016Panel`) is a scrollable card with sections: Installation guidance, Offline content, Updates, Backup, Storage/Diagnostics. Controls (all ≥40 px high): `INSTALL APP` (when available), `DOWNLOAD OFFLINE CONTENT` / `REPAIR MISSING ASSETS` / `CANCEL DOWNLOAD`, `VERIFY OFFLINE CONTENT`, `REMOVE OFFLINE CONTENT`, `CHECK FOR UPDATES`, `DOWNLOAD UPDATE` / `RETRY UPDATE DOWNLOAD`, `INSTALL UPDATE — RESTART`, `RESTART TO APPLY WORKER UPDATE`, `EXPORT BACKUP (.json)`, `IMPORT BACKUP…`. Confirm dialogs use `#fb016Confirm` with explicit `CANCEL` and destructive-action buttons. Layout at 844×390 landscape: card fills available height with `env(safe-area-inset-*)` padding, body scrolls (820 px content in 592 px body), no horizontal overflow, buttons ~40 px. No gameplay HUD element was added and the approved Agent Interface was not redesigned.

**Diagnostics (developer only, disabled by default):** activate with `?fb016=diag` (also accepts `dev`/`diagnostics`); tests with `?fb016=selftest` (`test`). Without the query parameter `FB.dev` is false and no diagnostics chip, panel or timer is created (verified: `#fb016DiagChip` absent, `dev:false`, `mode:'normal'`). In diag mode a small `FB-016 PWA` chip opens a JSON snapshot with 21 groups: app/controller version, display mode (`standalone`, `ios`, `safari`, `pwaScope`, `runScope`, `controlled`), service-worker state, releases (active/previous/staged/manifest current), readiness, download job, update state, last update/check/activation/recovery/backup/import, cache inventory, storage estimate/persistence, save/settings/progress schema versions and checkpoint count only, audio/lifecycle status, recent errors. It does not include save contents or private data (snapshot verified: no checkpoint labels, secret probe, or achievements). The chip/panel are only created in dev modes; the panel auto-refresh interval (1.5 s) runs only while the panel is open in dev mode.

**`?fb016=selftest`:** overlay `FB-016 AUTOMATED SELF-TEST — DEV ONLY · 41/41 PASSED` with PASS/FAIL lines and CLOSE; runs on load when the mode is `selftest`. Groups: A1–A6 helpers/crypto/response verification; B1–B6 manifest/inventory/icons/scope/cache coherence; C1–C18 backup export/validation/transaction/rollback; D1–D6 readiness/update rules; E1–E5 diagnostics off by default, APP gate-only rules, safe point, lifecycle no-ops, no duplicate audio context. Observed 41/41 both in browser and PWA scopes.

---

## 20. Regression protection

- Approved code/assets: no existing gameplay, campaign, map, objective, save, settings, audio, dossier or studio file was edited (all tracked files are unchanged except `FREEBUFF_REPORT.md`). FB-016 runs the approved scripts in the original order (preload bridge inserted before the FB-015 extension) from the new entry page.
- Verified in this pass:
  - Browser playtest page loads; gate, APP panel, selftests 41/41; browser page is outside SW scope (`controlled:false`).
  - PWA first boot → shell cached (30) → gate; B1 New Game flow: demo/title `POWER ON` (4.0 s video) → `PRESS START` → `ROOKIE` → B1 arrival, checkpoint `b1-arrival` saved, `FB-015 optimized-B1`, AudioContext running.
  - B1→B2 transition: `beginTransition('B2')` → FB-014 classified report + `#fb014Continue` → B2 loaded, `b2-entry` checkpoint “Entered B2”, count 2, `optimized-B2`, `FrankHUDB2State`, `B2Entry.isReady()`, no hard errors.
  - Offline (server stopped): cold `/pwa/` launch → gate → New Game → POWER ON cinematic → ROOKIE → B1 arrival; transition to B2 with FB-014 report; relaunch `/pwa/` offline → gate shows `Saved progress: ROOKIE · B2 MEDICAL INTAKE / TRIAGE · Entered B2 · health 100%` → CONTINUE → B2 resumed in 3.7 s.
  - CONTINUE GAME on B1 in PWA (iOS Safari UA, desktop Chromium): B1 frame showed `TAP TO CONTINUE` gate, tap continued to active B1; rotation cycles; 2.5 s sample 60.11 fps.
  - Backup export/import invalid cases, cancel, confirm; update detection/staging/activation/failure/rollback; content removal/repair/interruption/quota; worker update restart.
- Inherited approved-baseline limitations (documented, not redesigned): B1 `TAP TO CONTINUE` gesture gate; B1 uses legacy ambient audio through the FB-015 adapter; B2 keeps approved B2Acoustics as a compatibility consumer; boss/B3+ content does not exist yet; touch/joystick/haptics behaviour is the approved implementation.

---

## 21. Performance measurements

Environment: same cloud session, desktop Chromium via HTTPS preview proxy, viewport 1024×659, desktop user-agent, no touch emulation, no device audio output captured. Scenario: B1 arrival, stationary Frank, fresh NEW GAME, 3 s settle, 8 s continuous `requestAnimationFrame` sampling via the approved `FreebuffFB015Benchmark` on the gameplay page. Both pages load identical approved campaign code and assets; the PWA page is controlled by `fb016-sw-1.0.0` (release `fb016.1.0`, 130/130 assets verified). Numbers are single-session observations from this environment, **not** mobile-device claims and **not** a claim of speedup.

| Metric (B1 arrival, stationary) | Baseline page `playtest_freebuff_campaign_audio_v1.html` | PWA page `/pwa/run/playtest_freebuff_campaign_pwa_v1.html` |
| --- | --- | --- |
| Service worker controlling page | no | yes (`fb016-sw-1.0.0`) |
| Frames / duration | 481 / 8009 ms | 479 / 8009 ms |
| Average FPS / average frame | 60.06 / 16.65 ms | 59.81 / 16.72 ms |
| p50 / p95 / p99 / max frame | 16.7 / 17.1 / 17.4 / 42.4 ms | 16.7 / 18.9 / 19.3 / 74.1 ms |
| Frames >33 ms / >50 ms / >100 ms | 1 / 0 / 0 | 1 / 1 / 0 |
| FB-016 job during gameplay | n/a | none (`busy:false`, `job:null`) |
| FB-015 errors / FB-016 errors | `[]` / n/a | `[]` / `[]` |
| JS heap (top window, `performance.memory`) before → after sample | 189.4 → 192.6 MB | 140.0 → 165.9 MB |

Notes and limits:
- The average-frame difference is 0.07 ms (0.25 fps), in the range of run-to-run variance; one 74 ms outlier frame appeared in the PWA sample. No speedup is claimed.
- Heap snapshots were not taken after forced GC and came from different page lifetimes; they are shown for transparency, not as a memory comparison. No unbounded growth was observed across the repeated launches, relaunches, rotation cycles and cleanup steps in this session, but no long soak test was done.
- FB-016 does no network polling, no per-frame storage or cache inspection, and no service-worker messaging during gameplay. Expensive work (manifest/update checks, state validation, cleanup) runs at the title gate or on explicit user action. Content download uses concurrency 2 and only runs when requested from the gate; gameplay was not benchmarked while a download is running (downloads require the gate panel to be open; an interrupted job does not continue in the background).
- Post-rotation sample (iOS Safari UA, PWA B1, 2.5 s): 151 frames, 60.11 fps, 16.64 ms average, p95 28.5 ms, max 35.7 ms, FB-015 errors `[]`.
- Physical iPhone performance is on Ray's checklist (FB-013 approved optimizations remain active; FB-016 adds no rendering code).

---

## 22. Acceptance-test results (75 items)

Legend: **PASS** = executed and observed in desktop cloud Chromium (local server over HTTPS preview, or local preview) unless noted; **PARTIAL** = part verified on desktop, remaining part needs a physical device; **REQUIRES PHYSICAL DEVICE TEST** = cannot be verified without Ray's iPhone; **FAIL** = none. Production (GitHub Pages `/DUMB/`) HTTP verification of entry points, manifest, service worker and icons was repeated after deployment (§23).

### Installation and presentation

| # | Test | Result | Evidence |
| ---: | --- | --- | --- |
| 1 | Manifest loads without errors | PASS | Fetch 200 `application/manifest+json`; selftest B1/B3 validate schema, fields, icons; live URL checked. |
| 2 | Manifest paths resolve under /DUMB/ | PASS | All manifest URLs relative (`./`, `icons/…`), id/start_url/scope `./`; live `/DUMB/pwa/manifest.webmanifest` and `/DUMB/pwa/icons/…` 200. |
| 3 | Application icons load correctly | PASS | 4 PNGs 200 `image/png`; PNG headers 192×192, 512×512, 512×512, 180×180; selftest B3/B4; panel/apple-touch links resolve; live check. |
| 4 | Application identity remains stable | PASS | `id:"./"` resolves to `/DUMB/pwa/` on every release; release changes keep the same manifest/id/start_url. |
| 5 | Start URL resolves correctly | PASS | `/pwa/` boot page loads, registers SW scope `/pwa/`, opens run entry; live `/DUMB/pwa/` 200. |
| 6 | Service-worker scope is isolated | PASS | Scope `/pwa/`; root browser page `controlled:false`, no registration; SW max scope is `/DUMB/pwa/`. |
| 7 | Browser gameplay remains functional | PASS | Browser playtest page loads at root, selftest 41/41, APP panel and gate work; approved chain byte-identical; B1/B2 gameplay exercised on the PWA entry that loads the same chain. |
| 8 | Standalone presentation removes browser chrome | REQUIRES PHYSICAL DEVICE TEST | Manifest `display:standalone` + Apple meta verified; chrome removal only visible in installed iOS home-screen mode. |
| 9 | Installation guidance appears appropriately | PASS | iPhone Safari UA (desktop Chromium): hint `INSTALL ON IPHONE: SHARE → ADD TO HOME SCREEN → ADD` at gate; APP panel iOS steps + install link; native prompt capture implemented; hidden in standalone/installed logic. |
| 10 | Installation guidance can be dismissed | PASS | `HIDE INSTALL HINT` hides hint, writes `ui.installHintDismissed`, reload keeps it hidden, NEW GAME remains enabled; panel shows install guidance only. |
| 11 | Safe-area handling is correct | PARTIAL | `viewport-fit=cover`, `env(safe-area-inset-*)` on boot, gate, panel, hint, overlays; no overflow at 844×390, 390×844, 1024×659; real notch/home-indicator needs device. |
| 12 | Portrait-to-landscape recovery works | PARTIAL | Desktop PWA B1: 390×844 → 844×390 keeps mode B1 active, canvas 390×768 → 844×316, no overflow/errors, 60.11 fps after rotation; physical rotation on checklist. |
| 13 | Landscape-to-portrait recovery works | PARTIAL | Same cycle: 844×390 → 390×844 → 844×390, B1 active, no errors; physical rotation on checklist. |
| 14 | Touch controls remain functional after resizing | REQUIRES PHYSICAL DEVICE TEST | Approved touch controls unchanged; pointer/touch after rotation must be checked on the iPhone. |

### Offline content

| # | Test | Result | Evidence |
| ---: | --- | --- | --- |
| 15 | Application shell downloads successfully | PASS | Boot cached and verified 30 shell assets (643,032 B; shell cache 7 entries); boot proceeded to gate. |
| 16 | Required campaign asset inventory is generated | PASS | Generator `--release fb016.1.0`; `--check` → `CHECK OK: fb016.1.0 · 130 assets · 24943198 bytes · shell 30/643032 · campaign 100/24300166`; categories complete. |
| 17 | Required asset paths resolve | PASS | Download fetched and verified all 130 assets (HTTP 200, size, SHA-256) from the repo/public paths; live URL paths checked. |
| 18 | Download progress reflects actual activity | PASS | Live progress text: `DOWNLOADING 34 / 130 assets · 982.8 KB / 23.8 MB (4%) · audio/SEC_01.mp3`; update sample `DOWNLOADING UPDATE 4 / 130 assets · 330.0 KB / 23.8 MB (1%) · audio/RES_02.mp3`; bar and counters advance with real verified assets/bytes. |
| 19 | Interrupted download can recover | PASS | Cancel at 30/130 → `interrupted`, `cancelled`, 30 verified kept, `offlineReady:false`, button `REPAIR MISSING ASSETS`; resume completed 130/130 in 8,088 ms. |
| 20 | Failed asset download does not produce false readiness | PASS | 404, hash-mismatch, size-mismatch and quota faults → job failed, readiness NOT ready, clear message, active release preserved. |
| 21 | Corrupted or invalid asset response is rejected | PASS | Fault `corrupt` on `freebuff_dossier_audio_v2.js` → `hash-mismatch` at asset 86/131; fault `html` on `dumb_b1_v81.html` → `size-mismatch:76/1101424` rejected; selftest A6 rejects HTML content type (`html-instead-of-asset`) and bad hash. |
| 22 | Offline readiness is correctly reported | PASS | Observed states: shell READY/campaign NOT DOWNLOADED 0/100; 129/130 verified (96%), campaign INCOMPLETE 1 of 100, missing `dumb_b1_v81.html`; 130/130 READY; after removal 30/130 shell READY campaign NOT DOWNLOADED. |
| 23 | Cold launch works without network access | PASS | Local server stopped (network probe 502): cold launch `/pwa/` served from cache to gate; offline B1/B2 play; offline relaunch `/pwa/` restored gate and B2 continue in 3.7 s. |
| 24 | Opening cinematic plays offline | PASS | Offline: NEW GAME → demo/title `POWER ON` played the 4.0 s video from cache (blob), `PRESS START` → `ROOKIE` → B1. SW Range support (206/416) present for media. Mid-video scrubbing not separately measured (checklist). |
| 25 | New Game works offline | PASS | Offline NEW GAME → title/intro → ROOKIE → B1 arrival; `b1-arrival` checkpoint saved (health 100). |
| 26 | Continue works offline | PASS | Offline relaunch `/pwa/` gate showed `Saved progress: ROOKIE · B2 MEDICAL INTAKE / TRIAGE · Entered B2 · health 100%`; CONTINUE resumed B2 offline (~3.7 s). |
| 27 | Required models and textures load offline | PASS | Offline B1 and B2 loaded and rendered (canvas 320×200, game loop running, FB-015 errors `[]`); all model/data assets verified in cache; no failed requests/errors. |
| 28 | Required dialogue and audio play offline | PASS | Offline B1/B2: `FreebuffAudioManager` present, AudioContext `running`/unlocked, `FB-015 optimized-B1/optimized-B2`, errors `[]`; audio assets verified in cache. Cloud browser has no device audio capture; ear check on checklist. |
| 29 | Campaign transition works offline | PASS | Offline `beginTransition('B2')` → FB-014 report → CONTINUE → B2 loaded offline; `mode b2`, transition complete, `b2-entry` checkpoint “Entered B2”, checkpoint count 2, `FrankHUDB2State`, `B2Entry.isReady()`, `hardError:null`. |
| 30 | Completion reports work offline | PASS | Offline B1→B2 showed the classified FB-014 report and `#fb014Continue`; dossier continuation ran and B2 started; achievements/progress recorded. |
| 31 | Checkpoint saves work offline | PASS | Offline `b1-arrival` saved; transition created `b2-entry`; offline relaunch restored the checkpoint and gate summary. |

### Updates and recovery

| # | Test | Result | Evidence |
| ---: | --- | --- | --- |
| 32 | New release is detected | PASS | Test manifest `current fb016.1.1`: check at gate → `Update fb016.1.1 is available…`, `lastUpdateCheckResult {ok:true, active:'fb016.1.0', current:'fb016.1.1', available:true}`, button `DOWNLOAD UPDATE`. |
| 33 | New release is staged separately | PASS | Download update wrote 130 verified assets into `dumb-pwa-asset-fb016.1.1` (~10.9 s) while `dumb-pwa-asset-fb016.1.0` stayed at 130 and active stayed 1.0; `meta.staged:[{id:'fb016.1.1', assets:130, bytes:24942955}]`. |
| 34 | Active gameplay continues during update availability | PASS | Active release and its cache are never modified by availability/staging; no reload or activation occurs without explicit confirmation at the gate; worker pins clients to their release. |
| 35 | No forced reload occurs during gameplay | PASS | APP/update controls exist only at the gate; worker has no automatic skipWaiting/claim; confirm dialog required; observed reloads only after confirmed activation/import/worker restart. |
| 36 | Incomplete updates cannot activate | PASS | Failed 1.2: `update.status='failed'`, `staged:[]`, `activationInfo().staged=false`, `activateUpdate({releaseId:'fb016.1.2'}) → {ok:false, reason:'staged-incomplete'}`, install button hidden, active 1.1 unchanged. |
| 37 | Verified updates can activate at a safe point | PASS | Confirm `INSTALL UPDATE — RESTART` → page returned to boot, loaded 1.1; `active fb016.1.1`, `previous fb016.1.0`, `lastUpdate.result:'activated'`, `lastActivation {from:'fb016.1.0', to:'fb016.1.1', status:'booted'}`. |
| 38 | Campaign progress survives activation | PASS | Checkpoint `Imported arrival` · B1 · ROOKIE · health 42% · ammo loaded 7 preserved after activation; gate peek matched; readiness 130/130. |
| 39 | Settings survive activation | PASS | Settings master 0.55, classic64 false preserved after activation. |
| 40 | Achievements survive activation | PASS | `first-steps`, `second-step` preserved after activation; selftest 41/41. |
| 41 | Failed update preserves the working release where storage permits | PASS | Failed 1.2 left active 1.1 (130) and previous 1.0 (130) intact; auto-rollback simulation (unconfirmed 1.1 → previous 1.0) restored 1.0 with `lastRecovery {type:'auto-rollback', from:'fb016.1.1', to:'fb016.1.0'}`; 1.1 cache cleaned, 1.0 working, save/settings/achievements preserved. |
| 42 | Interrupted update can recover | PASS | After hash-mismatch at 86/131, `RETRY UPDATE DOWNLOAD` resumed from the cached verified assets, reached 130/131 and then failed only on the missing bogus asset with `http-404`; partial content kept, no false staging. |
| 43 | Incompatible release assets are not mixed | PASS | Per-release caches (`__asset__/<id>/<path>`), client release pinning, boot checks only target release cache; test caches 1.0 and 1.1 each 130 assets, active loads only its own release; selftest B6 compares active release assets. |
| 44 | Obsolete application caches are cleaned safely | PASS | `cleanupObsoleteCaches()` → `deleted:['dumb-pwa-asset-fb016.1.2']`, `kept:['dumb-pwa-shell-v1','dumb-pwa-meta-v1','dumb-pwa-asset-fb016.1.1','dumb-pwa-asset-fb016.1.0']`; rollback cleanup removed 1.1; only `dumb-pwa-` prefix considered. |
| 45 | Unrelated caches remain untouched | PASS | `some-other-app-cache-v1` probe `keep-me` survived staging, failed updates, cleanup, rollback, content removal and worker update. |

### Backup and storage

| # | Test | Result | Evidence |
| ---: | --- | --- | --- |
| 46 | Valid backup exports successfully | PASS | UI export → `DUMB-backup-20261221-192422.json` (1,785 B, `application/json`), envelope signature/format/formatVersion/app/schemaVersions/payload/integrity verified; checkpoint + settings + achievement included; unrelated studio probe and raw keys absent; `state.lastBackup` recorded. |
| 47 | Backup imports successfully | PASS | Valid modified backup → summary → confirm → reload → data restored; `lastImport {hasSave:true, achievements:2, recoverySaved:true}`; reloaded page gate showed imported checkpoint; errors none. |
| 48 | Imported checkpoint restores correctly | PASS | Restored checkpoint: sublevel B1, label `Imported arrival`, health 42, difficulty rookie, ammo loaded 7; gate peek `B1 · Imported arrival · health 42 · rookie`; validated by approved save schema. |
| 49 | Imported settings restore correctly | PASS | `audio.master 0.55`, `display.classic64 false` restored. |
| 50 | Imported achievements restore correctly | PASS | Unlocked achievements `first-steps`, `second-step` restored. |
| 51 | Invalid backup is rejected | PASS | UI: invalid JSON → `IMPORT REJECTED: The selected file is not valid JSON. Existing progress is unchanged.` (confirm hidden, storage unchanged); selftest C3–C7, C11–C15 (incl. oversized, prototype pollution). |
| 52 | Unsupported schema is rejected | PASS | UI: save schemaVersion 9 (valid checksum) → `IMPORT REJECTED: Unsupported campaign save schema version…`; selftest C5 (format version), C8 (payload schema version). |
| 53 | Invalid checkpoint is rejected | PASS | UI: health 0 (valid checksum) → `IMPORT REJECTED: Checkpoint state is invalid or out of range (invalid-player-health)…`; selftest C9 dead/invalid health, C10 invalid destination, C13 invalid progress record. |
| 54 | Import cancellation preserves existing data | PASS | Valid backup summary → `CANCEL` → save text identical, studio probe intact, confirm hidden, message `Import cancelled — existing progress is unchanged.` |
| 55 | Failed restoration preserves previous valid data | PASS | Selftest C18: simulated write failure during apply → `rolledBack:true`, previous keys restored exactly, recovery copy present; selftest C16 validation never mutates data. |
| 56 | Removing offline content preserves saves | PASS | UI confirm: 100 campaign assets removed, shell 30 kept, save checkpoint/settings/achievements unchanged, foreign cache intact; message states preservation; cancel message and no-op verified. |
| 57 | Missing or evicted content is detected | PASS | Deleted `dumb_b1_v81.html` key → verify → `offlineReady:false`, `missingCount:1`, `missing:['dumb_b1_v81.html']`, `INCOMPLETE — 1 of 100 assets missing or invalid`, button `REPAIR MISSING ASSETS`. |
| 58 | Storage quota failure is handled gracefully | PASS | Simulated `QuotaExceededError` on `Cache.put` → `Download failed: not enough storage. Remove offline content or free device storage, then retry. Current progress and saves are untouched.`; `dl.error:'quota'`, `offlineReady:false`, save/settings/achievements intact; repair after restoring put completed 130/130. |
| 59 | Safari-to-standalone migration is supported | PARTIAL | Manual export → install → import workflow implemented, documented and verified through the real export/import UI in PWA mode; separation of Safari vs home-screen storage and actual Files-app picker require physical iPhone. |
| 60 | Standalone-to-Safari migration is supported | PARTIAL | Reverse export/import workflow works through the same verified UI; physical Safari ↔ standalone transfer on iPhone pending. |

### Lifecycle and regression

| # | Test | Result | Evidence |
| ---: | --- | --- | --- |
| 61 | Backgrounding and resuming works | PARTIAL | Lifecycle hooks call the approved FB-009 pause on background and do not auto-resume; safe no-ops when no gameplay window (selftest E4); real iOS background/foreground pending device check. |
| 62 | Device locking and unlocking works | REQUIRES PHYSICAL DEVICE TEST | Requires iPhone lock/unlock during gameplay and audio check. |
| 63 | Application termination and relaunch works | PASS | Desktop: server-off cold launches of `/pwa/` and multiple relaunches restored gate, saved progress and offline play; relaunch after update booted 1.1; iOS app kill/relaunch on checklist. |
| 64 | Audio unlock and recovery works | PASS | Real gesture on `POWER ON` unlocked AudioContext (`running`); B2 offline showed `unlocked:true`; B1 in iOS Safari UA spoof required and passed approved `TAP TO CONTINUE`; FB-015 errors `[]` after relaunch, update and rotation. |
| 65 | No duplicate audio resources appear after repeated lifecycle changes | PARTIAL | Selftest E5: PWA lifecycle cycles create no new AudioContext; repeated relaunch/rotation/worker reload runs showed zero FB-015 errors and stable manager state; real iOS background/lock cycles pending device. |
| 66 | Existing map functionality remains intact | PASS | All map files untouched; B1/B2 loaded with map modules (FreebuffMap/B1Map/B2 map scripts in loaded chains); no errors; no map regression observed. |
| 67 | Existing objectives remain intact | PASS | Objective modules loaded and active in B1 (`FreebuffObjectives`, `FreebuffObjectiveHud`, B1 objectives v3); approved files unchanged; saves/imports preserve objective state. |
| 68 | Existing achievement functionality remains intact | PASS | `dumb_campaign_fb014_v1` progress and achievements survive update, import, content removal; export/import validates and restores achievement records; FB-014 notification/registry code unchanged. |
| 69 | Existing dossier presentation remains intact | PASS | Offline B1→B2 showed FB-014 report and dossier CONTINUE flow; transition completed to B2; approved FB-014 files unchanged. |
| 70 | Existing campaign transitions remain intact | PASS | B1→B2 transition verified offline and online: FB-014 report, CONTINUE, B2 operational, `b2-entry` checkpoint created after B2 ready. |
| 71 | FB-013 optimizations remain active | PASS | FB-013 files unchanged; B1/B2 render at ~60 fps in desktop Chromium; FB-015 reports `optimized-B1`/`optimized-B2`; FB-016 adds no rendering layer. |
| 72 | FB-015 audio management remains active | PASS | `FreebuffAudioManager` present, FB-015 report active, errors `[]`, shared AudioContext running, preload bridge supplies sync-XHR files in `/pwa/run/`. |
| 73 | Historical playtest entry points remain intact | PASS | No existing playtest or asset file changed; live check of representative historical URLs after Pages switch. |
| 74 | Dialogue studio remains unaffected | PASS | Studio files byte-identical; SW scope excludes `/DUMB/dialogue-studio/`; FB-016 reads/writes no studio IndexedDB and only 3 allowlisted localStorage keys; unrelated probe key untouched. |
| 75 | Repeated launches and lifecycle changes do not produce unbounded resource growth | PARTIAL | Cache counts stayed bounded (shell 7, meta 1, asset 130; obsolete caches deleted; foreign untouched) across launches, staging, failures, rollback, removal/repair and worker restart; no long-duration memory soak or physical-device session performed. |

**Totals: 64 PASS · 8 PARTIAL · 0 FAIL · 3 REQUIRES PHYSICAL DEVICE TEST** (75 items).
PARTIAL: 11, 12, 13, 59, 60, 61, 65, 75. REQUIRES PHYSICAL DEVICE TEST: 8, 14, 62.

---

## 23. Deployment and production verification

- Branch `fb-016-playtest` created from `fb-015-audio-v1` tip `1eb42f58482fbebefd033219af7c80e77fb87153`; `main` untouched; not merged.
- GitHub Pages source switched from the previous approved branch to `fb-016-playtest` (path `/`, legacy build) and a build requested. Rollback in seconds: set Pages source back to `fb-015-audio-v1` `/` and request a build; FB-016 files remain only on `fb-016-playtest`.
- Production checks (recorded in the FB-016 report section in `FREEBUFF_REPORT.md`): `/DUMB/pwa/` boot page 200; `pwa/manifest.webmanifest` 200 `application/manifest+json`; `pwa/sw.js` 200 JavaScript and its scope `/DUMB/pwa/`; icons 200 `image/png`; `pwa/releases.json` 200 and identical to the generated inventory; `/DUMB/playtest_freebuff_campaign_pwa_v1.html` 200; historical entry points (`playtest_freebuff_campaign_audio_v1.html`, `playtest_freebuff_campaign_reports_v2.html`, `..._v3.html`, `..._v5.html`, `playtest_freebuff_campaign_pwa_v1.html`, `b1_sign_v1.html`, `b2_patients_v5.html`, `/DUMB/dialogue-studio/`) 200. Source files for approved assets are byte-identical to the base commit.

---

## 24. Physical iPhone testing checklist for Ray

**A. Install (Safari, iPhone, landscape)**
1. Open `https://valenzray.github.io/DUMB/pwa/` in **Safari** (not Chrome). Confirm the dark D.U.M.B. start page appears with no white flash, then the title screen loads.
2. Tap the Share button → **Add to Home Screen** → name `D.U.M.B.` → **Add**. (The hint at the gate and the APP panel repeat these steps.)
3. Return to the Home Screen; confirm the D.U.M.B. icon (dark terminal icon) is present and opens without Safari address bars (standalone).
4. Confirm the title screen is readable in landscape, nothing is clipped by the notch/Dynamic Island or home indicator, and rotating the phone shows the rotate guidance; rotate back and confirm the gate returns correctly.

**B. Installation guidance**
5. In Safari (not installed), open the browser playtest URL `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_pwa_v1.html`; confirm the install hint appears at the gate; tap `HIDE INSTALL HINT`; confirm it disappears, NEW GAME still works, and it does not return after reload.
6. In the installed app, confirm no install hint appears.

**C. Offline content**
7. In the installed app at the title screen tap `APP`. Confirm sections: Installation, Offline content, Updates, Backup, Diagnostics (Diagnostics section is hidden in normal mode). Check storage estimate line if shown.
8. Tap `DOWNLOAD OFFLINE CONTENT`. Keep the app in the foreground; confirm progress counts 130 assets and reaches `Campaign content: READY (100 assets · 23.2 MB verified)`. Do not lock the screen during the first download.
9. Enable Airplane Mode (and turn Wi-Fi off). Close the app fully (swipe it away) and launch it again from the Home Screen.
10. Confirm the gate shows `Saved progress` if one exists and the APP panel still shows shell READY and campaign READY.
11. Offline: start `NEW GAME` → confirm `POWER ON` plays the cinematic with sound (try dragging the seek bar / waiting), `PRESS START`, choose `ROOKIE` (and a second run with `VETERAN`). Confirm B1 loads, Frank moves with the left joystick, look works with the right side, pause/Agent Interface opens (Rookie minimap / Veteran PAUSE), audio plays.
12. Offline: play to the B1 exit / service elevator (or use a backed-up checkpoint near B2 if available) → confirm the FB-014 report appears, tap CONTINUE → dossier transition → B2 loads and `b2-entry` is saved. Confirm dialogue/music/SFX play in B2.
13. Offline: fully close and relaunch → `CONTINUE GAME` → confirm it resumes the newest checkpoint.
14. Offline: `APP` → `VERIFY OFFLINE CONTENT` → confirm deep verification passes; then `REMOVE OFFLINE CONTENT` (confirm) → confirm saves/settings/achievements remain, campaign shows NOT DOWNLOADED, then reconnect and `REPAIR MISSING ASSETS` / download again.

**D. Backup and migration**
15. In Safari (browser playtest page) create or continue a game, tap `APP` → `EXPORT BACKUP (.json)` → save to Files. Confirm the filename starts `DUMB-backup-`.
16. In the installed app tap `APP` → `IMPORT BACKUP…` → pick the file from Files → check the summary → `REPLACE CURRENT PROGRESS` → confirm the gate shows the imported checkpoint and the Agent Interface shows the imported settings. (This is also the Safari → standalone migration test.)
17. Export from the installed app, then import in Safari (standalone → Safari) and confirm.
18. Try an invalid/other JSON file (e.g. a text file renamed `.json`) → confirm it is rejected with a clear message and progress is unchanged; cancel a valid import and confirm nothing changes.

**E. Lifecycle and audio**
19. In B1 gameplay: background the app (Home or app switcher) for ~20 s, return → confirm the game paused, no combat continued, audio resumes without doubled ambience. Repeat twice.
20. Lock the phone during gameplay, wait, unlock and return → confirm pause, no duplicate AudioContext/ambience, controls respond.
21. Rotate portrait ↔ landscape during gameplay and after resuming → confirm gameplay recovers, controls still work, no clipping.
22. Terminate the app (swipe away) and relaunch from the Home Screen → confirm cold start, gate, CONTINUE works.
23. Check that dialogue, music, SFX and positional audio play in B1 and B2 (FB-015 audio), and that the B2 save/load and dossier steps work as approved in FB-013/FB-014/FB-015.

**F. Updates (optional; requires a test release)**
24. When a newer release is published: at the title screen open `APP` → `CHECK FOR UPDATES` → confirm `DOWNLOAD UPDATE` stages it in the background while 1.0 stays active; confirm nothing interrupts gameplay while an update is available; at the gate confirm `INSTALL UPDATE — RESTART` shows the kept checkpoint, then confirm it restarts into the new release with progress/settings/achievements intact.

**G. Report back to Freebuff**
- Device model, iOS version, Safari/standalone mode.
- PASS/FAIL for each checklist item above, with a short note and screenshot where useful.
- Any audio issue, clipping, rotation issue, download interruption, install/storage prompt, or crash.

---

## 25. Known limitations

- **Physical iPhone verification is outstanding.** All PASS results are from desktop cloud Chromium (plus iPhone Safari user-agent spoofing for install-hint/detection checks). No physical iPhone, no real touch, no real notch/home-indicator, no device audio capture, no real airplane-mode radio-off test, no genuine iOS storage eviction, no installed standalone chrome removal were verified here.
- **Offline test method:** the local dev server was stopped (network probe 502) to remove network access; `context.setOffline`/CDP throttling did not cut network in the cloud browser. It is equivalent for the app but is not physical airplane mode.
- **Rollback limits:** see §13 (evicted previous cache, broken worker, iOS eviction, no guaranteed persistence).
- **iOS orientation:** manifest `orientation: landscape` is a preference and is commonly ignored by iOS Safari/standalone; no orientation lock or Fullscreen API is used. Rotate guidance and recovery are preserved.
- **Storage persistence:** `navigator.storage.persist()` result is browser-dependent; iOS may evict caches/localStorage for unused apps. Backups are the durable path.
- **Media seeking:** the worker implements Range responses for cached media and the opening cinematic played offline; explicit scrubbing of long media and B2 audio seek were not separately measured. If a future media element requires multi-range or streaming behaviour beyond single-range responses, add it in a new release.
- **Single-window installs:** concurrent install/download in multiple tabs is not coordinated beyond per-client release pinning and cache keys; downloads are expected from the gate panel in one tab.
- **Benchmark scope:** single-session desktop numbers; no mobile-device FPS claim; no soak test; no gameplay benchmark while a download is running (downloads require the gate panel to be open and do not continue in the background after interruption).
- **Inherited approved-baseline limitations (not redesigned):** B1 `TAP TO CONTINUE` gesture gate after CONTINUE/new load; B1 ambient audio routed through the FB-015 adapter over approved legacy audio; B2Acoustics compatibility consumer; no B3–B9 content; no Echo B2 patient/NPC/boss branch integration; existing touch/joystick layout unchanged.
- **Diagnostics** are dev-only (`?fb016=diag`, `?fb016=selftest`); the diagnostics refresh timer runs only while its dev panel is open.
- **GitHub Pages subdirectory:** production paths are verified under `/DUMB/`; the local dev server serves the repository root, so local URLs lack the `/DUMB/` prefix (all app URLs are computed relative to the script/page location, so both work).

---

## 26. Future B3–B9 content integration

1. Place new sublevel scene HTML/JS/assets in the repository following the approved B1/B2 pattern; reference assets through normal script/link/fetch/string paths so the generator discovers them, or add concatenated media names to `DYNAMIC_EXTRAS` in `tools/fb016_generate_inventory.js`.
2. Add the new scene entry file(s) to `CAMPAIGN_SEEDS` in the generator and extend the category/level classifier for the new level tag. Add any new media category if needed.
3. If new approved code reads local files with synchronous XHR inside the app, add those file names to both `SHELL_EXTRA` (generator) and `PRELOAD_FILES` (boot page), and bump the controller/boot/preload versions. Async fetches need no bridge.
4. Run `node tools/fb016_generate_inventory.js --release fb016.<next> --label "…"` and `--check`; verify the group split (shell should stay small; new levels/assets normally land in `campaign`).
5. Publish to the branch and Pages. Installed clients at the gate detect `current != active`, stage the new release into `dumb-pwa-asset-fb016.<next>`, and activate only on confirmation; previous release stays cached for rollback.
6. Keep `release.entry` as the campaign shell entry unless the entry page itself changes; the shell group always contains the entry and all FB-016 modules.
7. Never edit assets in place under an existing release id; bump the release id for any byte change (the generator re-hashes and the manifest totals must match).
8. Add new save destinations/achievements only through approved save/progress schema versions; FB-016 backup validation must then be updated to accept the new schema versions in a new module version (keep old versions readable).

---

## 27. Future native packaging considerations

- The app is already a static, dependency-free PWA with a stable `pwa/` shell, versioned content caches, manifest/id/scope, icons and a release inventory. A future Capacitor/native wrapper can load the same `pwa/` shell from bundled local files, map the virtual `run/` paths to the local release cache, and reuse `releases.json`, the update lifecycle and backup modules.
- Native packaging is out of scope for FB-016 (no Capacitor, no App Store / Play Store submission, no native code, no push, no analytics, no accounts/cloud saves).
- For a native shell: keep service-worker semantics or replace the fetch layer with a native asset resolver that preserves per-release caches and Range support; keep backup export/import through the Files/document picker; keep the safe-point update activation rules; keep the dialogue studio separate.
- Store-review needs (privacy policy, content, age rating, offline data disclosure) are future separate work.

---

## 28. Excluded scope (not implemented)

No native iOS/Android app, no Capacitor packaging, no App Store/Play submission, no cloud saves, no user accounts, no multiplayer, no online leaderboards, no push notifications, no monetization, no analytics/tracking, no new sublevels, no new models, no new boss or NPC encounters, no narrative changes and no rendering-engine replacement. No Echo B2 patient/NPC/boss branch was integrated.

---

## 29. Recommendations

1. Ray completes §24 on the physical iPhone; record results in `FREEBUFF_REPORT.md` / the FB-016 section. Do not mark FB-016 fully approved until then.
2. Keep physical checks focused on install, notch/home-indicator layout, real airplane-mode launch + cinematic/audio, rotation, background/lock audio, and Files-app backup round trip.
3. Before Act I demo distribution, publish a fresh release id whenever any approved asset changes and test one real staged update from the installed app (stage → activate → rollback copy kept).
4. Add a short in-game reminder (already present in the panel) for players to export backups; avoid prompting during gameplay.
5. When B3–B9 content arrives, follow §26 (seeds, dynamic extras, new release id) and re-check shell size stays small so first launch stays fast on mobile networks.
6. Do not merge `fb-016-playtest` into `main` until Ray accepts; rollback of the public Pages source is a one-step branch switch back to `fb-015-audio-v1`.
