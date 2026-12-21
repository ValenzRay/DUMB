# FB-015 · Global Audio Management & Acoustic Infrastructure V1

Branch: `fb-015-audio-v1` (created from approved foundation `fb-014b-dossier`, tip `fc8597a`; not merged to `main`).
Playtest: https://valenzray.github.io/DUMB/playtest_freebuff_campaign_audio_v1.html
Isolation: every approved gameplay, campaign, interface, dossier, save, achievement, dialogue-studio and asset file is unchanged. FB-015 is additive (6 scripts, 1 playtest page, this document, and an FB-015 section prepended to `FREEBUFF_REPORT.md`).

## 1. Playtest access modes

| Mode | URL | What runs |
| --- | --- | --- |
| Normal campaign (optimized) | `playtest_freebuff_campaign_audio_v1.html` | Approved campaign + FB-015 manager and B1/B2 adapters. No diagnostic DOM, no diagnostic timers. |
| Developer audio diagnostics | `...?fb015=diag` | Normal + a small top-right `FB-015 AUDIO` chip. Tap it for live diagnostics, emitter inspector, COPY REPORT and EXPORT .TXT. Diagnostics are off when the panel is closed. |
| Acoustic test mode | `...?fb015=acoustic` | Normal + dev-only in-game panel in B1 (real map, doors, walls, player pose; diagnostic sounds generated in code, owner `FB015-DIAG`). Includes RUN SELF-TEST. |
| Baseline audio | `...?fb015=baseline` | Approved audio only (no manager, no adapters) + `freebuff_audio_probe_v1.js` counters, for baseline/optimized comparison. |

Combining `?fb014=dev` still enables the approved FB-014 developer tools. All earlier playtest URLs are untouched.

## 2. Existing audio architecture findings (audit before changes)

| System | Context | Playback / routing | Findings |
| --- | --- | --- | --- |
| B1 approved scene (`dumb_b1_v81.html`) | One `AudioContext` (`tapeContext`, created during media load) | `startAmbience()` builds `ambientBus` (gain 0.80) → limiter(-12 dB, 3:1) → `destination` and starts 38 looping ambient voices (`source → lowpass → gain → stereo panner → ambientBus`), each with its own filter and panner, all processed continuously. `updateAmbience()` runs every frame/100 ms for all 38. TV tape loop, footsteps (`footBus`), doors, pickups, terminals, elevator and survivor/Frank dialogue connect to `ambientBus`; `patientLine`, `finalPatientVoiceTick`, `fatalSound` and patient music connect directly to `destination`. `SurvivorVoice.start` (approved `b1_dialogue_d042d2.js`) connects its dry/wet bus to `ambientBus`. | ~39 always-active looping sources (38 ambient + TV tape), 39 panners and 40 filters regardless of Frank's position. No virtualization. Measured baseline below. |
| B1 FB-009/011 mixer (`freebuff_agent_audio_v2.js`) | Wraps `AudioContext` and `AudioNode.prototype.connect` | Redirects `connect(destination)` through category gains (master/music/dialogue/sfx) → master → destination. B1 host calls `apply(settings)` and `track(tapeContext,'sfx')` every 400 ms. | A second gain stage and connect wrapper on top of the approved chain. Without care, layering a manager would double-attenuate. |
| B1 pause (`freebuff_agent_pause_v1.js`) | – | Calls mixer `suspendAll()`/`resumeAll()`; wraps rAF, `performance.now()` and B1 loop. | Good integration point for manager pause. |
| B2 scene (`playtest_b2_scientist_v81_scene.html`) | One `AudioContext` per subsystem: `B2Acoustics`, scientist briefing runtime, HUD checkpoint bridge (`frank_hud_v81_checkpoint_bridge.js`) | `B2Acoustics` closure: master 0.62 → limiter(-15,4) → destination, ~25–29 defined sources (lamps, CRT/oscillators, medical, metal, shaft), distance-gated lazy voices (cap 10 nearest), grid wall occlusion (0.19^walls, cutoff 4500·0.30^walls) and plane-door occlusion (0.34^(1−amount), cutoff 0.33^), own `visibilitychange` suspend/resume and gesture unlock. Briefing decodes `B2_SCIENTIST_BRIEFING_MP3` (634,505 bytes, 39.63 s) and chains voice to `destination`. | **Three independent AudioContexts in one gameplay window** (measured with the probe on baseline: 3 created after injection). B2Acoustics already solves virtualization/occlusion for B2 and is kept as the B2 compatibility consumer. |
| Dossier audio (`freebuff_dossier_audio_v2.js`) | Own parent-page AudioContext | Procedural closing/insertion sounds, reads FB-009 settings at play. | Out of scope; untouched. |
| B1 title front-end (`playtest_b1_demo_v1.html`) | Own AudioContext for title menu tones | Approved front-end only. | Untouched; separate document from the B1 gameplay window. |
| FB-009 settings (`freebuff_agent_settings_v1.js`) | – | `dumb_agent_settings_v1`, schema `DUMB-AGENT-SETTINGS` v1, `audio.{master,music,sfx,dialogue}` default 1, restore defaults, separate from campaign save. | Preserved. No ambience slider existed → ambience routes under SFX. |
| Dialogue studio / clips | – | Approved recordings (`audio/MNT_01..06.mp3`, briefing MP3, patient/Frank voices). | Never modified, trimmed, normalised or replaced. |

Problems identified: (a) 39 always-processing loops in B1; (b) no shared routing/limits/categories for legacy B1 chains; (c) duplicate gains/contexts between independently developed audio systems (B2 = 3 contexts); (d) no common emitter/dialogue/ducking/voice-bank interface for future encounters; (e) FB-009 `connect` wrapper created recursion risk when another wrapper loads after it.

## 3. New architecture overview

| File | Role |
| --- | --- |
| `freebuff_audio_manager_v1.js` | B1/B2-agnostic manager. Singleton per window (`acquire(win,opts)`), shared `AudioContext` wrapper, routing, settings mirror, positional emitters, virtualization, occlusion, priorities/limits, one-shots, loops, music, dialogue (explicit completion/cancel), opt-in ducking, voice banks, pause/resume, lifecycle, transitions/cleanup, asset cache, diagnostics. No campaign/DOM-HUD dependencies. |
| `freebuff_audio_adapter_b1_v1.js` | Runs inside B1. Adopts `tapeContext`, configures B1 occlusion queries (read-only `tileAt` + hinged `doors`/`doorPose`), replaces `startAmbience`/`updateAmbience` with 38 virtualized emitters, wraps legacy entry points with route hints, points `ambientBus` at the manager legacy marker, neutralizes FB-009 mixer gains, migrates late injection. Falls back to the original `startAmbience` on failure. |
| `freebuff_audio_adapter_b2_v1.js` | Runs inside B2 at iframe load. Configures B2 `CELL=1.4`, `get()` walls and `levelDoors` plane queries for manager emitters; makes B2Acoustics/briefing/HUD share one context; neutralizes mixer gains; exposes B2 legacy counts. Keeps approved `B2Acoustics` unchanged. |
| `freebuff_audio_probe_v1.js` | Dev/measurement counter (contexts, started/ended/active/peak sources, loops, oscillators, created nodes). Injected in all modes; no playback effect. |
| `freebuff_fb015_acoustic_test_v1.js` | Dev-only acoustic test controller loaded inside B1 only for `?fb015=acoustic`. Diagnostic buffers generated procedurally (`fb015-diag:*`), real geometry demos, emitter inspector, 41-check self-test. |
| `freebuff_fb015_page_extension_v1.js` | Page-level mode handling, synchronous per-window injection via preloaded sources, persistent lightweight scan (covers B1→B2, restarts, menu), diagnostics overlay, copy/export report, benchmark helper. |
| `playtest_freebuff_campaign_audio_v1.html` | Identical shell to `playtest_freebuff_campaign_reports_v3.html` (same approved script chain) + FB-015 title/notes/links + page extension script. |

Manager shape: one instance per gameplay window, installed before other audio systems load. `installConstructors` wraps `AudioContext`/`webkitAudioContext` so later `new AudioContext()` calls return the single shared context (B2: 3 → 1). `installConnect` wraps `AudioNode.prototype.connect`; the original native `connect` is captured once at creation so internal wiring and routed legacy connections never recurse through nested wrappers. A 180 ms poll re-installs the manager wrapper outermost and neutralizes the FB-009 mixer if it loads later (it is neutralised with its **original** `apply({audio:{1,1,1,1}})` and the manager re-reads stored settings). Routed connections use the native connect.

## 4. Audio routing

```
                                   ┌─ music ────────────────────────────────┐
                                   ├─ dialogue ─────────────────────────────┤
AudioContext.destination ◄─ master ◄┤                                        │
                                   └─ sfx ◄─ subs: player, weapon, enemyVoice, enemyAttack,
                                              npc, doors, ui, cinematic, ambience, default
   B1 legacy non-hinted nodes ─► legacyInput(0.80) ─► limiter(-12 dB, 3:1) ─► sfx
   B1 legacy ambience/hint 'legacyAmbience' ─► ambienceInput(0.80) ─► limiter ─► sfx
   Hint 'dialogue' (Frank/Survivor/patient lines) ─► dialogue
   Hint 'music' (patient score) ─► music
   Manager emitters/one-shots/music/dialogue ─► their category/subcategory bus
```

* Master = `master` bus; effect: `settings.master × duckFactor('master')`. Music, dialogue and sfx each have their own bus; `sfx` includes the `ambience` subcategory (there is no player-facing ambience slider). Subcategories are internal and do not change the approved settings UI.
* Legacy B1 graphs connect to the `ambientBus` binding, which the adapter points to a marker node. The connect wrapper sees the marker and redirects to the active route hint's bus (dialogue/music) or `legacyInput` (default) → 0.80 trim → limiter → sfx, matching the approved sound balance. Connections to `AudioContext.destination` are redirected to sfx unless a hint is active. TV tape keeps its direct path (now via sfx). `patientScore` gain ducking during `patientLine` stays in the approved graph.
* All gain changes use `setTargetAtTime` (no abrupt jumps): category changes 40 ms, settings apply 60 ms, emitter fade 140–180 ms, pan 80 ms, cutoff 120 ms, duck attack/release configurable (defaults 260/600 ms; legacy B1/B2 dialogue is **not** ducked unless requested).

## 5. Public API (`window.FreebuffAudioManager`)

`acquire(win,{metersPerUnit,context,recoveryUi,limits,occlusion,maxCachedAssets})` → instance (singleton per window). `getInstance(win)`. `createManager(win,opts)` for isolated instances. `PRIORITY` = `{ESSENTIAL_DIALOGUE:1, CRITICAL_FEEDBACK:2, ENEMY_ATTACK:3, VOCALIZATION:4, ENVIRONMENT:5, DISTANT_INCIDENTAL:6}`. `CATEGORIES`, `SUBCATEGORIES`, `DEFAULT_LIMITS`, `DEFAULT_OCCLUSION`, `DEFAULT_DUCK`, `SETTINGS_KEY='dumb_agent_settings_v1'`.

Instance methods (all return plain results/objects, errors are recorded and never thrown into gameplay):

* Lifecycle/context: `init(opts)`, `attachContext(ctx)`, `getContext()`, `ensureContext()`, `getLegacyAmbientTarget()`, `getBuses()`, `configure(patch)` (`metersPerUnit`, `defaultCategory`, `updateIntervalMs`, `limits`, `occlusion`, `occlusionFns`, `recoveryUi`, `maxCachedAssets`, `smoothTau`), `unlock()` → Promise, `start()`, `state()`, `isReady()`, `pause(reason)`, `resume()`, `isPaused()`, `lockScene(owner)`, `currentScene()`, `dispose(opt)`.
* Assets: `loadAsset({key,url,decode,buffer,owner,keep,pinned})` → Promise\<AudioBuffer\>, `createProceduralAsset(key, fn(ctx,mgr), {owner})`, `hasAsset(key)`, `getAsset(key)`, `releaseAsset(key)`, `cacheStatus()`.
* Playback: `playOneShot({buffer|assetKey, owner, category, subcategory, priority, gain, rate, pan, positional, position|emitterId, range, refDistance, rolloff, rolloffFactor, minGain, maxGain, baseCutoff, occlusion, fadeInMs, metadata, onEnded, onCanceled})` → handle `{ok,id,stop(fadeMs),cancel(),setGain,setPosition,isActive(),onEnded(fn),onCanceled(fn),info()}` or `{ok:false,reason}` (`paused`, `hidden`, `suspended`, `voice-limit`, `asset-not-loaded`, `no-audio-context`, `disposed`).
* Loops/music: `createLoop(opt)`, `startMusic({buffer,owner,gain,fadeInMs,cutoff,offset,loop,metadata})`, `stopMusic({fadeMs})`.
* Dialogue: `playDialogue({buffer, owner, priority=1, gain, rate, positional, position|emitterId, route, duck, interrupt, exclusive, allowOverlap, interruptFadeMs, metadata, onEnded(event), onCanceled(event)})`; `cancelDialogue({owner?,id?,fadeMs?})`. `onEnded` fires once when the source naturally finishes; `onCanceled` fires on `handle.cancel()`, `cancelDialogue`, priority eviction or `stopOwner` — never both. The manager never queues or auto-plays a following clip; the cinematic controller decides when to request the next clip. Priority-1 dialogue cannot be displaced by lower-priority one-shots; a higher-priority dialogue (lower number) may replace a lower one unless `allowOverlap`; `interrupt`/`exclusive` request replacement only when the incoming dialogue is more important.
* Ducking: `duck(id,{music,sfx,ambience,dialogue,master,attackMs,releaseMs})`, `unduck(id)`. Multiple ducks combine by minimum factor. `playDialogue({duck})` registers a unique duck id per voice and removes it on completion/cancel/stop.
* Emitters: `registerEmitter(def)`, `registerEmitters(list)`, `updateEmitter(id, patch)`, `setEmitterPosition(id,x,y)`, `removeEmitter(id)`, `removeOwnerEmitters(owner)`. Definition: `{id, owner, category, subcategory, route, priority, buffer|assetKey|procedural, position:{x,y} (metres), baseGain, range, refDistance=0.5, rolloff:'quadratic'|'linear'|'inverse', rolloffFactor, minGain, maxGain, baseCutoff, startOffset, fadeMs=160, hysteresis=0.10, smoothTau, gainMod(nowMs,e), occlusion=true, occlusionProfile, follow(e,listener), metadata}`.
* Listener: `setListener({x,y,angle})`, `updateListener(x,y,angle)` — metres, map plane.
* Settings: `applySettings(settingsOrAudio,{tau})` (accepts `{audio:{...}}` or `{master,music,sfx,dialogue}`; never writes storage), `refreshSettings()` (re-reads persisted FB-009 doc), `setCategoryVolume(name,value)`, `setSubcategoryVolume(name,value)`, `getVolumes()` → `{master,music,dialogue,sfx,effective,subcategories,duck:{active,ids,factors}}`.
* Stopping/cleanup: `stopVoice(handle|id,fadeMs)`, `stopOwner(owner,{fadeMs,kind})`, `stopAll({fadeMs})`, `disposeScene(owner)` → `{voices,assets}` (owner voices/emitters stopped, owner assets with no refs removed, owner banks removed), `cancelDialogue`.
* Voice banks (enemy vocalizations): `createVoiceBank(def)` → `{id,names,vocalize(opt),stop(),status()}`; `removeVoiceBank(id)`. `def`: `{id,owner,name,clips:{name:{buffer|key,url}},cooldownMs=1200,probability=1,maxConcurrent=2,gainRange=[.94,1.06],pitchRange=[.97,1.03],priority=4,positional=true,category='sfx',subcategory='enemyVoice',range=14,refDistance=1,rolloff,occlusion,occlusionProfile,random}`. `vocalize({emitterId, target|position, clip, force, cooldownMs, probability, gain, rate, priority, owner, baseCutoff})` → one-shot handle or `null` (cooldown / probability / maxConcurrent / no asset / positional without target). Avoids repeating the same clip for the same emitter when alternatives exist.
* Hints: `pushHint(cat)`, `popHint()`, `withHint(cat, fn)`, `setCreationHint(cat, holdMs)`.
* Diagnostics: `setDiagnosticsEnabled(bool)`, `diagnostics({emitters,assets,nearest,emitter})`, `inspectEmitter(id)`, `diagnosticReport()`, `errors()`. `diagnostics()` returns context, lifecycle, listeners, emitters `{total, audible, virtualized, occluded, list?}`, voices `{oneShots, loops, dialogue, music, peak}`, dialogue list, priorities, sources (real active/peak/loops via context wrappers + prototype `start` tracking), nodes (active filters/panners + created counters), assets, categories, ducks, limits, occlusion `{profile,queries,doorRevision,hasWallQuery,hasDoorQuery}`, update `{lastMs,avgMs,maxMs,ticks,intervalMs}`, banks, hints, errors, compat `{mixerHooked,connectReinstalls,ctorReinstalls}`.

## 6. Positional audio

Coordinate system: B1 map tiles × `M` = 2.8 m per unit; B2 `CELL` = 1.4 m; both use the map plane `+x` right/east and `+y` (B1 row-down; B2 `z`) as the second axis. Listener pose = Frank's `(x, y)` in metres and facing `angle`. Forward `(cos a, sin a)`, right `(-sin a, cos a)`. Stereo pan = `clamp((-sin(a)·dx + cos(a)·dy) / d, -1, 1)`; an emitter on Frank's right yields positive pan and turning Frank 180° reverses it (verified by self-test with real open tiles, including a right/left/turn sequence).

Attenuation: `dist >= range → 0`; `dist < refDistance → 1`; `quadratic` (default) `(1 − d/range)²`, `linear` `1 − d/range`, `inverse` `(ref/(ref + k(d−ref))) · clamp((range−d)/(0.25·range),0,1)`. Configurable `range`, `refDistance`, `minGain`, `maxGain`, `rolloffFactor`. Pan/cutoff/gain smoothing as above. Moving emitters: `updateEmitter(id,{position})` or `follow(e,listener,def)`; `attachTape`/TV etc. unaffected. B1 ambient emitters use the approved `range`, `baseGain`, quadratic rolloff and 0.5 m reference approximation of the original `1/(1+(d/3.5)²)`–style curves (the approved per-spec ranges/base gains from `ambientSpecs` are used unchanged).

## 7. Acoustic occlusion

Lightweight, read-only queries, never touching gameplay collision, navigation or line of sight:

* Walls: 2D grid DDA between listener and emitter in tile space; counts solid runs (`B1 tileAt(tx,ty)!=='0'`, B2 `get(tx,ty)===0`), excluding the endpoint cells; capped at `maxWalls=4`.
* Doors: B1 tests the static opening segment of each hinged door (`doorPose(d,0)`, width) against the listener→emitter segment; crossing contributes `closed += 1−amount` or `open += 1`. B2 tests each `levelDoors` plane crossing within `width/2 + 0.12 m`. Open leaves never use the closed profile.
* Gains/cutoffs: `gain *= wallGain^walls · doorGain^closedWeight · doorwayGain (if open>0 and closed≤0.001)`; `cutoff = max(minCutoff, baseCutoff · wallCutoffFactor^walls · doorCutoffFactor^closedWeight · doorwayCutoffFactor)`. Classification: `clear`, `wall`, `multi-wall`, `door`, `doorway`, `wall+door`.
* Defaults: wallGain 0.18, wallCutoffFactor 0.22, doorGain 0.34, doorCutoffFactor 0.30, doorwayGain 0.94, doorwayCutoffFactor 0.90, minCutoff 220 Hz, baseCutoff 6000 Hz. B1 profile (in adapter): wallGain 0.13, wallCutoffFactor 0.0905 (4200→380 Hz, archive 2600→380 Hz), door 0.34/0.30 (4500→1350 Hz; archive→780 Hz), doorway 0.94/0.92, `updateIntervalMs` 160. B2 profile: wall 0.19/0.30, door 0.34/0.33, doorway 0.94/0.92, baseCutoff 4500 (matches the approved B2Acoustics behaviour).
* Never fully silent: `minGain` and a 220 Hz cutoff floor keep distant/multi-wall sounds present as muffled cues (wall gain 0.13 for one wall, 0.0169 for two). Occlusion is only applied to emitters with `occlusion !== false`; door open/close changes invalidate the cache key immediately (`doorSignature` = `doorRevision` or B2 door amounts), and periodic recompute is staggered per emitter (`nextOccAt = now + 160 ms`), cached between ticks, and only runs for emitters that currently have a voice (max 12).
* Verified (in-browser self-test, real B1 geometry): closed door → `closedDoors=1`, `cls='door'`, gain ×0.34, cutoff 1350 Hz; open door → `cls='doorway'`, `openDoors=1`, gain ×0.94, cutoff 4140 Hz; solid wall → `cls='wall'`, walls=1, gain <0.12, cutoff <800 Hz. Door opening/closing uses the approved `toggleDoor` (read-only acoustics; the test only toggles a real door in acoustic test mode and restores it).

## 8. Environmental virtualization (B1)

38 approved `ambientSpecs` become manager emitters with ids `b1:amb:<index>:<kind>`, `owner:'B1'`, category/route `legacyAmbience`/`ambience` (→ `ambience` subcategory → sfx), approved `baseGain`/`range`, shared per-kind 12 s procedural buffers (`makeAmbientBuffer`, called once per kind and reused by all emitters of that kind), approved start offsets `(sx·1.71 + sy·0.93) % duration`, approved modulation (`archivePulse` archive behaviour, compressor/cooler 0.70–1.00, generic 0.86–1.00, TV-tape proximity duck 0.62–1.00) via `gainMod`, `baseCutoff` 2600 (archive) / 4200, fade 180 ms, hysteresis 0.10.

Each tick (70 ms internal interval, independent of render frames), candidates within `range` (or within `range·(1+hysteresis)` when already active) are sorted by distance (active emitters keep a 1 m ranking bonus). At most `maxPositionalEmitters` (12) voices exist; up to `emitterHysteresisSlots` (2) already-active emitters may stay beyond the cap to prevent boundary thrash. Non-selected emitters are released with a fade; their phase is recorded (`(startOffset + elapsed) % duration`) and used as the start offset when they become audible again, so loops resume in place without restarts or pops. Distant emitters keep zero Web Audio nodes. Audible B1 voices in the arrival room: 3 (35 virtualized); active loops 4 (3 emitters + TV tape) versus 39 baseline. All 38 approved sounds are still registered with the approved levels (the facility is not made quieter; the same emitters and gains are used when Frank is within range).

## 9. Resource management

* Two-layer assets: `assetCache` keyed by string with `{buffer,duration,owner,refs,pinned,lastUsed,createdAt}`, LRU eviction beyond `maxCachedAssets` (default 32, B1 40) skipping in-use/pinned entries; in-flight decodes deduplicated (`assetLoading`). Emitters normally receive buffers directly (shared per kind; not duplicated in the cache). `disposeScene(owner)` deletes owner assets with `refs<=0` and owner banks.
* Active voices: one-shot/loop/dialogue/music voices disconnect all nodes and clear `onended` in cleanup triggered by `source.onended` (or after stop fade). Emitter voices are not separate `Voice` records; they create `source → filter → gain → stereoPanner → bus` on activation and disconnect on `onended`; filter/panner counters are decremented. Finished one-shots leave the `voices` list.
* Bounded structures: emitters list, voices list, bank map, error ring (24 entries), hints stack, asset cache max, per-window singletons. `disposeScene`/`stopOwner`/`removeEmitter` are O(n) over small arrays. No per-frame allocation of audio nodes; updates are staggered (tick 70 ms, occlusion 160 ms per emitter, cache key invalidation on change). `tick()` returns early when paused/hidden; `updateEmitterSpatial` only touches AudioParams when targets change beyond epsilon.
* Listeners/timers: per manager: 5 capture gesture listeners, visibilitychange, pagehide, pageshow, one 70 ms tick timer, one 180 ms hook-poll timer; all removed/cleared on `dispose()` (called by `pagehide`, closing the context). Injection is once per window (`window.__fb015Injected`). Restarting a B1 checkpoint creates a fresh window/manager (verified: 38 emitters again, old window disposed); returning to the main menu removes the gameplay window and its manager.

## 10. Priorities and voice limits

| Limit | Default | Why |
| --- | --- | --- |
| `maxOneShots` | 24 (20 available to priority ≥4) | Plenty for combat/incidental bursts while reserving 4 slots for priority 1–3 cues (dialogue is separate, critical feedback/attacks never blocked by incidental spam). |
| `reserveForCritical` | 4 | Guarantees critical feedback/attack slots at saturation. |
| `maxPerOwner` | 10 | Stops one encounter/system from monopolising one-shot slots. |
| `maxPositionalEmitters` | 12 (+2 hysteresis slots) | Keeps B1's 38 ambient loops at ~3–8 audible voices (12 cap) across the whole level; enough density for a room and adjacent corridor. |
| `maxLoops` | 36 | Separate cap for manager `createLoop` voices (emitters are bounded separately). |
| `maxDialogue` / `maxDialogueTotal` | 1 / 2 | One active dialogue by default; `allowOverlap` optional up to 2. |
| `maxMusic` | 1 | Single music voice; `startMusic` crossfades/replaces. |
| `maxVocalizationsPerBank` | 2 | Default bank concurrency; cooldown/probability per emitter. |

Priorities 1–6 as listed in §5. One-shot preemption: only when full (or owner limit hit), only one-shot victims with `priority >= 3` and strictly lower importance than the incoming sound are replaced; dialogue/music/priority-2 feedback are never evicted. Lower-priority requests at saturation return `{ok:false,reason:'voice-limit'}`. Dialogue overlap: non-more-important dialogue is refused with `dialogue-busy` unless `allowOverlap`; a more important dialogue replaces the least important active one. All values are configurable via `configure({limits})`/`acquire` opts and reported in diagnostics.

## 11. Dialogue management and ducking

* Approved clips are played untouched (no trimming, normalising, compression or pitch shift; gain/rate default 1). Manager dialogue sources connect to the dialogue bus.
* Completion: natural `ended` → `onEnded(event)` once; cancellation (`handle.cancel()`, `cancelDialogue`, priority replacement, `stopOwner`) → `onCanceled(event)` once and never `onEnded`. No queue, no auto-advance, no automatic gap removal; the cinematic controller owns pauses and timing. Pause pauses the context so dialogue cannot progress while gameplay is paused; resume continues from the same playback position (no restart).
* Legacy B1 dialogue is routed with synchronous hint wrappers (`startFrankVoice`, `patientLine`, `finalPatientVoiceTick`, `SurvivorVoice.start` → dialogue; `patientMusicStart` → music); the wrapper only pushes/pops a hint around the original call, so approved timing/callbacks are unchanged. Legacy B1/B2 audio keeps its approved balance (no ducking).
* Optional ducking: `playDialogue({duck:{music,sfx,ambience,attackMs,releaseMs}})` or manual `duck(id,levels)`/`unduck(id)`; smooth `setTargetAtTime` transitions, typical gentle values (e.g. music 0.5–0.6, sfx 0.8–0.86, ambience 0.7–0.72, attack 200–300 ms, release 500–700 ms). Ducking never touches priority 1–3 one-shots and restores the previous bus targets on completion, cancel or stop (verified: factors 0.6/0.86/0.72 mid-dialogue → 1/1/1 after cancel).

Enemy vocalization support (future hostile patient/Grey controllers): `createVoiceBank` + registered emitter ids per enemy; `bank.vocalize({emitterId, force})` handles random clip selection without immediate repeats, probability, per-emitter cooldown, bank concurrency, gain/pitch variation, positional playback, occlusion, priorities and graceful `null` skips. No enemy behaviour, recordings or creative direction are added or changed.

## 12. Lifecycle, pause and transitions

* Unlock: gesture listeners (`pointerdown`, `touchstart`, `touchend`, `click`, `keydown`, capture/passive, trusted only) call `unlock()` → `ctx.resume()`. B1/B2 continue to use their approved unlock paths (`DUMB_GAME.unlock()`, `#briefingEnter` click) on the same shared context.
* Visibility: `visibilitychange` (hidden) suspends the context, sets `lifecycle.hidden` (tick stops, play methods refuse with `hidden`, no queued sounds), and on return resumes only if it was running and not paused; if resume fails (e.g. iOS interruption), `needsGesture` is set and a minimal `TAP FOR SOUND` button (`#fb015-audio-recovery`, top-centre, auto-hides on success) calls `unlock()`. `pagehide` disposes (closes context) unless persisted; `pageshow` restores. No new contexts are created for a suspended context. Errors are recorded; gameplay continues.
* Pause/resume: FB-009 `defaultMixer.suspendAll()/resumeAll()` are wrapped to `manager.pause('interface')/resume()`, keeping the approved interface authoritative. Emitters keep their voices; the context suspends; no emitter reselection or restart occurs while paused; rapid pause/resume leaves counts unchanged (self-test: 6 cycles, no duplicates). One-shots requested while paused are refused (no burst).
* Sublevel transitions: B1 adapter exposes `FreebuffAudioAdapterB1.refresh()`; B2 uses its own window. On B1→B2, the B1 window unloads → `pagehide` → manager disposes voices/emitters/assets/timers/listeners and closes the context (unless the page is persisted); the new B2 window gets a fresh manager/adapter at load and reads the persisted FB-009 settings. The approved dossier report/audio and transition controllers are unchanged. `disposeScene(owner)` gives future sublevels per-scene cleanup; `lockScene('B1')` marks the scene owner but B1 ambient emitters are tagged `owner:'B1'`.
* iOS Safari limitations outside JavaScript control: hardware/silent switch and ringer volume, call/Siri interruptions (WebKit may report `interrupted`/`suspended`; recovery requires a gesture — provided), OS killing background tabs (state is not persisted by audio), audio output route changes (Bluetooth/headphones) and lock-screen behaviour, and exact resume timing after interruption. These require physical-device verification and cannot be proven in desktop Chromium. Standalone packaging should supply its own unlock/gesture layer; the manager only needs a window-like global and a Web Audio implementation.

## 13. Settings integration (FB-009)

* Storage key/schema/defaults untouched (`dumb_agent_settings_v1`, `DUMB-AGENT-SETTINGS` v1, `audio.{master,music,sfx,dialogue}` default 1, separate from `dumb_campaign_save_v1`). The manager never writes storage; it reads at `init()`/`refreshSettings()` and mirrors FB-009 `mixer.apply(settings)` calls into its own buses while the FB-009 mixer's own gains are forced to unity with its original `apply`.
* Bus targets verified with stored values (master 0.62, music 0.48, dialogue 0.75, sfx 0.55): fresh window read them and set bus gains (0.62 / 0.48 / 0.75 / 0.55); a simulated FB-009 apply (0.4 / 0.3 / 0.6 / 0.2) moved the buses with smoothing (0.403 / 0.302 / 0.602 / 0.205 after 250 ms) without rewriting storage. Setting changes never restart emitters (activateCount unchanged) or alter dialogue. Restore Defaults stays the approved interface button and flows through `mixer.apply` → manager.
* Approvals preserved: interface rows, defaults, persistence, RESTORE DEFAULTS button and layout are unchanged code.

## 14. Developer diagnostics and acoustic test mode

Diagnostics are disabled by default: normal mode has no chip/panel/timers and `FreebuffFB015.diagnostics.status().enabled === false`; `manager.setDiagnosticsEnabled(true)` is only called in acoustic mode (`?fb015=acoustic`). `?fb015=diag` adds the chip; the panel lists context/lifecycle, emitter/voice/source counts, node counts, assets, per-category volumes, ducks, update cost, priorities, banks, compat, sound-source probe counts, nearest emitters, error log; emitter inspection by id; COPY REPORT (clipboard with textarea fallback) and EXPORT .TXT; export uses `manager.diagnosticReport()` and includes the full emitter list and asset keys. The panel is an overlay toggled by the chip, so it does not cover the gate or gameplay unless open; the acoustic panel is top-centre, collapsible, and lives only inside B1 in acoustic mode.

Acoustic test mode (`?fb015=acoustic`, B1): real B1 map/doors/walls/Frank pose; procedural diagnostic assets only (`fb015-diag:loop|mover|dialogue|incidental|ping`, owner `FB015-DIAG`, metadata `diagnostic:true`), never loaded in normal campaign. Buttons: stationary loop, moving emitter (real corridor path, 100 ms position updates), distance attenuation, left/right placement, closed-door test, open-door recovery (toggles the real hinged B1 door via approved `toggleDoor`, restores it on cleanup), solid-wall test, 10 simultaneous incidental sounds, diagnostic dialogue + incidental burst, ducking dialogue, cancel dialogue, pause, resume, cleanup test resources, RUN SELF-TEST, collapse. Live readout shows active/virtualized/occluded counts, gains, pan, occlusion class/gain/cutoff, per-emitter rows and last action.

## 15. Performance measurements (baseline vs optimized)

Environment: Freebuff cloud browser, desktop Chromium via preview proxy, 1024×659 viewport, desktop UA, no touch emulation, no device audio output captured. Page served over HTTPS from the preview hostname. Scenario B1: fresh NEW GAME → B1 arrival, stationary Frank, 2.5 s settle, 6 s continuous `requestAnimationFrame` sampling via `FreebuffFB015Benchmark`; audio counts from the probe/manager diagnostics. Scenario B2: synthetic valid `b2-entry` checkpoint → approved CONTINUE path → B2 arrival/briefing operational, 2× taps, settle, 5 s + 2×8 s samples. All numbers below are single-session observations from this environment, not mobile-device claims.

| Metric (B1 arrival, stationary) | Baseline (`?fb015=baseline`) | Optimized (normal) |
| --- | --- | --- |
| AudioContexts in gameplay window | 1 approved (probe after-injection creations 0) | 1 shared (adopted `tapeContext`) |
| Registered positional emitters | 38 approved specs (not virtualized) | 38 |
| Audible emitters / virtualized | 38 active loops (+TV) | 3 / 35 |
| Active looping sources | 39 (38 ambient + TV tape), peak 39 | 4 (3 emitters + TV tape), peak 4 |
| Buffer sources started / active after 6 s / peak | 40 / 39 / 40 | 5 / 4 / 5 |
| Gain nodes created (post-injection) | 49 | 30 |
| Lowpass filters created / active | 42 / 38 ambient | 7 / 3 |
| Stereo panners created / active | 39 | 4 / 3 |
| Compressors created | 2 | 2 (manager limiter + FB-009 neutralized mixer chain) |
| Probe | – | – |
| Manager audio update cost | not instrumented (approved code untouched) | avg 0.069–0.104 ms, max 1.6 ms per 70 ms tick (182–261 ticks; 45 occlusion queries in ~15 s) |
| rAF frames / duration | 361 / 6007 ms | 361 / 6002 ms |
| Average FPS / frame | 60.10 / 16.64 ms | 60.15 / 16.63 ms |
| p50 / p95 / p99 / max frame | 16.7 / 28.6 / 32.2 / 35.7 ms | 16.7 / 29.1 / 32.5 / 36.0 ms |
| Frames >33 ms / >50 ms / >100 ms | 3 / 0 / 0 | 2 / 0 / 0 |
| Emitter/voice/asset cleanup errors | n/a | 0 |

| Metric (B2 arrival, briefing operational) | Baseline | Optimized |
| --- | --- | --- |
| AudioContexts created after injection | **3** (B2Acoustics, briefing, HUD bridge) | **1 shared** (probe 1, manager 1) |
| Active sources (loops / oscillators) | 4 (2 loops + 2 osc) | 4 (2 loops + 2 osc, approved B2Acoustics unchanged) |
| Nodes created: gain / filter / panner / compressor / osc / buffer | 21 / 3 / 0 / 2 / 2 / 2 | 38 / 3 / 0 / 3 / 2 / 2 (extra 17 = manager buses/mixer chain) |
| B2Acoustics defined sources / room profiles | 29 / 18 | 29 / 18 |
| rAF sample 5 s | 284 frames, 56.69 fps, p50 16.6, p95 17.6, p99 69.6, max 77.4, >33 ms 10, >50 ms 10 | 269 frames, 53.68 fps, p50 16.7, p95 66.2, p99 71.0, max 76.2, >33 ms 16, >50 ms 16 |
| rAF sample 8 s (#1) | 462 frames, 57.66 fps, p50 16.7, p95 17.9, p99 63.5, max 68.5, >33 ms 16, >50 ms 16 | 444 frames, 55.44 fps, p50 16.6, p95 18.3, p99 71.8, max 85.8, >33 ms 18, >50 ms 18 |
| rAF sample 8 s (#2) | 437 frames, 54.55 fps, p50 16.7, p95 61.9, p99 71.9, max 81.1, >33 ms 24, >50 ms 24 | 432 frames, 53.96 fps, p50 16.7, p95 65.7, p99 70.6, max 80.4, >33 ms 24, >50 ms 24 |

Observations: B1 reduces active looping sources 39 → 4, filters 42 → 7, panners 39 → 4 and buffer sources 40 → 5 with identical ~60 fps results (differences 0.05 fps / 0.01 ms are inside noise; p95 differs by 0.5 ms). B2 keeps approved B2Acoustics playback identical while collapsing 3 AudioContexts to 1; both B2 series show the same recurring ~65–85 ms stalls (same 16 and 24 counts per 8 s sample in both modes; this is a property of the scene/environment, not FB-015). B2 manager tick is trivial (0 emitters, listener unset). No performance speedup is claimed beyond the measured resource reduction; no regression is claimed to be absent on physical devices.

## 16. Acceptance test results (54 items)

Legend: **ST** = automated in-browser self-test in B1 with real geometry (41 checks passed, 0 failed; desktop cloud Chromium); **D** = scripted desktop cloud Chromium verification on the playtest page; **S** = structural/approved-path check (files unchanged + modules initialized without errors); **M** = manual/audible or physical-device check not performed here.

| # | Result | Evidence |
| --- | --- | --- |
| 1 | Pass (ST, D) | Context running after gesture; B1/B2 entry unlocks; ST "audio context shared and running". |
| 2 | Pass (ST, D) | Singleton per window; restart/reload produced a fresh manager with 38 emitters, never two in a window; self-test "manager singleton per window". |
| 3 | Pass (ST, D) | `applySettings` moves master bus/effective values; bus topology verified via diagnostics/volume readout (3–6 bus gains). |
| 4 | Pass (ST, S) | Music bus/effective gain follows `music`; approved patient music hint wrapper routes to music bus (not auditioned end-to-end without the full encounter). |
| 5 | Pass (ST, S) | Dialogue bus follows `dialogue`; dialogue playback verified; legacy dialogue hint wrappers untriggered in scripted run (approved encounter not played). |
| 6 | Pass (ST, D) | SFX bus and internal ambience subcategory follow `sfx`; B1 emitters routed via `legacyAmbience`→ambience→sfx; TV tape via sfx. |
| 7 | Pass (D) | Stored FB-009 settings (0.62/0.48/0.75/0.55) read by a fresh window and applied to buses. |
| 8 | Partial (D, S) | Same persisted doc is read by every new gameplay window (B2 resumed window verified); full B1→B2 transition not completed in scripted test. |
| 9 | Partial (S, D) | FB-009 restore-defaults path unchanged; manager receives any `mixer.apply` (verified with simulated apply, buses moved to new targets); UI button not clicked in scripted run. |
| 10 | Pass (ST) | `setCategoryVolume` did not change emitter `activateCount` (no restart). |
| 11 | Pass (ST, D) | Near gain > far gain; demo loop at 5 m active gain 0.161. |
| 12 | Pass (ST) | Far gain < near gain on a straight open B1 run. |
| 13 | Pass (ST) | Right pan >0.2, left pan <−0.2, 180° turn reverses sign. |
| 14 | Pass (ST) | Position updates changed distance/pan without reactivation; mover uses `updateEmitter` at 100 ms (demo API tested in self-test path). |
| 15 | Pass (ST, D) | Closed real B1 door: `cls='door'`, closedDoors 1, gain ×0.34, cutoff 1350 Hz. |
| 16 | Pass (ST, D) | Opened real door: `cls='doorway'`, openDoors 1, gain ×0.94, cutoff 4140 Hz; gain/cutoff >2× closed. |
| 17 | Pass (ST) | Real B1 wall pair: `cls='wall'`, walls 1, gain <0.12, cutoff <800 Hz. |
| 18 | Partial (ST, S) | All transitions use `setTargetAtTime`; target values checked; no audible listening test (no audio capture in headless environment). |
| 19 | Pass (ST, D) | 35 of 38 B1 emitters virtualized (no Web Audio nodes); active loops 4 vs 39 baseline. |
| 20 | Pass (ST) | Out-of-range → virtualized → back in range: active again, loops delta ≤1, activateCount +1 only, phase preserved. |
| 21 | Pass (S) | No audio recordings/assets modified; `git status` shows only new FB-015 files + report. |
| 22 | Pass (S) | Approved dialogue functions/controllers untouched; hint wrappers are synchronous push/pop around original calls. |
| 23 | Pass (ST) | Natural short dialogue completion fired `onEnded` once and removed the voice. |
| 24 | Pass (ST, S) | Manager never auto-plays a following clip (none after cancel/completion; no queue in API); pauses are controller-owned. |
| 25 | Pass (ST) | 12 priority-5 incidental requests during priority-1 dialogue did not interrupt it. |
| 26 | Pass (ST) | At the one-shot limit with 4 reserved slots, priority-2 feedback was still accepted. |
| 27 | Pass (ST, D) | Duck factors 0.6/0.86/0.72 mid-dialogue → 1/1/1 after cancel; bus effective values restored. |
| 28 | Pass (ST) | Cancel fired `onCanceled` (1), not `onEnded` (0); no subsequent clip started. |
| 29 | Pass (ST) | FB-009 host pause → manager paused, context non-running, one-shots refused. |
| 30 | Pass (ST) | Resume restored running state with unchanged emitter/voice counts. |
| 31 | Pass (ST) | 6 rapid pause/resume cycles stable, no duplicate sources. |
| 32 | Partial (ST, S) | While paused/hidden play methods refuse new sounds (no queued bursts); actual OS backgrounding not triggered in this environment. |
| 33 | Partial (S) | Resume-on-visible + `TAP FOR SOUND` recovery + pageshow handlers implemented; real background return not exercised in headless run. |
| 34 | Partial (S) | Pan math uses listener angle/axes independent of viewport; device rotation and stereo output not observed here. |
| 35 | Pass (ST) | 8 pings finished → active one-shots 0; nodes disconnected in cleanup. |
| 36 | Pass (D) | `restartCheckpoint()` → new B1 window with 38 emitters (3 audible/35 virtualized), 4 loops, 0 errors. |
| 37 | Partial (D, S) | Return-to-menu removed the gameplay window and its manager (fresh window per scene); full B1→B2 transition not played end-to-end. |
| 38 | Pass (D) | `returnToMainMenu()` → stage `about:blank`, gameplay windows list empty, old manager disposed via pagehide. |
| 39 | Pass (ST partial, D) | Injection once per window; listener/timer cleanup on dispose; repeated init/remove cycles did not accumulate emitters or voices. |
| 40 | Pass (ST, D) | Missing asset returned `asset-not-loaded` without throwing; injection/eval errors are caught and recorded; gameplay continued. |
| 41 | Partial (S, D) | B1 initialized, ran with 38 virtualized emitters and 0 errors; full scripted patient encounter not played to completion in this session. |
| 42 | Partial (S, D) | Previewed B2 arrival via approved CONTINUE path (operational, audio active); full B1→B2 elevator transition/dossier not played here. |
| 43 | Partial (S, D) | B2 scene + HUD bridge initialized with one shared context and zero errors; approved B2Acoustics active (2 buffer loops + 2 oscillators); pistol/reload combat not fired in scripted test. |
| 44 | Partial (S, D) | B2 entry ready after auto-entry (`FreebuffCampaignB2Entry.isReady()`, briefing operational); briefing audio not auditioned. |
| 45 | Pass (D partial) | Synthetic valid B2 checkpoint → CONTINUE restored and loaded B2 gameplay ready; NEW GAME created an arrival checkpoint usable by Restart. Organic full playthrough not run. |
| 46 | Partial (S, D) | Interface/settings code unchanged; settings propagation verified; map/objective tabs not clicked through in scripted test. |
| 47 | Partial (S) | FB-014B dossier scripts (v2 audio/renderer) and page chain are identical and loaded on the FB-015 page; dossier sequence not played (needs full B1 completion). |
| 48 | Partial (S) | FB-014 achievement modules/registry loaded unchanged; notifications not triggered in scripted run. |
| 49 | Pass (D) | Normal mode: no chip/panel, `diagnostics.status().enabled=false`, acoustic `null`, no `fb015-acoustic-panel` in B1. |
| 50 | Partial (D, S) | Normal gameplay adds no DOM (controls unobstructed by construction); acoustic/diag overlays are dev-only, top-centre/top-right, collapsible; not touch-tested on a phone. |
| 51 | Pass (D) | Earlier approved playtest URLs verified 200 after Pages switch (see report). |
| 52 | Pass | §15 tables. |
| 53 | Pass (measured, desktop only) | B1 60.10 vs 60.15 fps, p95 28.6 vs 29.1 ms; B2 equivalent within noise with identical recurring stalls; no unexplained regression observed; physical-device regression not measured. |
| 54 | Partial (ST, D) | Repeated cleanup/restart/return tests show bounded resources (38 emitters, active ≤12, assets removed, errors 0); multi-minute extended play not run in this session. |

## 17. Known limitations

* Physical iPhone/Safari was **not** tested (no device in this environment); all UI/lifecycle/orientation claims are desktop Chromium + code review only.
* B1 approved encounter, B1→B2 transition, dossier closing sequence, achievements and full briefing were not played end-to-end in this session; they remain protected by unchanged files and the identical page chain, but need a human playtest.
* B2 keeps the approved `B2Acoustics` engine as its runtime (it already virtualizes/occludes); manager emitters/voice banks are not used by B2 runtime audio. B2 wall/door query functions in the adapter are provided for future manager emitters and were not exercised by B2 runtime.
* B1 positional curves for the 38 ambient emitters use the approved `range`/`baseGain` with quadratic rolloff rather than the original per-emitter inverse-square-like formula; the on-screen balance should be spot-checked by ear on a phone.
* Baseline audio update time is not separately instrumented (approved code untouched); only optimized manager tick time is reported.
* Probe counts only nodes/sources created after injection; B1's single `tapeContext` existed before injection and is adopted (so `contextsCreated=0` for B1, while B2 baseline shows 3 and optimized 1 after injection). Safari exposes no global active-source count.
* Legacy `ambientBus` routing depends on the FB-009/other wrappers staying beneath the manager wrapper (poll re-installs outermost every 180 ms); a future script that bypasses `AudioNode.prototype.connect` (e.g., `AudioNode.connect` own-property or AudioWorklet-only graph) would not be intercepted. B1 front-end title menu keeps its own AudioContext outside the gameplay window.
* Occlusion is a 2D tile/segment model (no vertical acoustics, no ray tracing, furniture ignored); multi-wall cap 4; open-door classification is opening-based, not swung-leaf based.
* iOS silent switch/ringer, call interruptions, background suspension, audio route changes and lock-screen behaviour cannot be controlled or fully verified from JavaScript.
* Error ring keeps the last 24 errors; diagnostics report includes full emitter/asset lists (larger text on very long sessions).

## 18. Physical iPhone verification requirements (to run before production)

1. Open the public URL on iPhone Safari (iOS 16+ and current iOS), landscape, silent switch both on and off: confirm title, B1 entry, ambience, TAP FOR SOUND recovery (if shown) and volume/mute expectations.
2. Confirm B1 ambience: 3 nearby emitters audible, virtualized emitters fade in/out smoothly when walking rooms, TV tape balance, no restart clicks at range boundaries, door open/close smoothness and muffled-but-audible sounds behind walls/doors.
3. Verify dialogue: survivor/patient lines, footsteps/doors/terminal, patient music and final voice routing (dialogue/music categories), no overlap, no auto-advance, pause menu freezes dialogue, resume continues.
4. Lifecycle: lock/unlock screen, switch apps, notification/call interruption, rotate portrait/landscape, reload, Continue; no permanent audio loss, no queued bursts, no duplicate loops; recovery chip appears only when needed and works.
5. B1→B2 transition + B2 arrival, briefing, checkpoint combat, scientist briefing timing, dossier animation/audio sync, achievements, map/objectives/settings, Restore Defaults.
6. Performance sanity on device: no frame drops/audio crackles while moving through dense rooms; long session memory check.
7. `?fb015=acoustic` RUN SELF-TEST on the phone and capture pass/fail; `?fb015=diag` COPY/EXPORT report and confirm diagnostics are absent in the normal URL.

## 19. Future integration procedure (examples)

```js
// 1) New encounter/level controller (inside a gameplay window that already
//    loaded the manager through the page extension, or load manager first).
const A = window.FreebuffAudioManager;
const audio = A.acquire(window, { metersPerUnit: 2.8 });   // singleton; reads FB-009 settings
audio.configure({ limits:{ maxPositionalEmitters: 12 } });  // optional tuning

// 2) Register a moving NPC/emitter (metres; real level coordinates)
audio.registerEmitter({ id:'sarah:voice', owner:'B3_SARAH', category:'ambience', route:'npc',
  buffer: voiceBuffer, position:{x:12.4,y:31.0}, baseGain:0.8, range:16, refDistance:1.5,
  rolloff:'inverse', rolloffFactor:1.2, occlusion:true, priority:A.PRIORITY.ENVIRONMENT,
  metadata:{ diagnostic:false } });
// each update/frame (or ~10 Hz): audio.updateEmitter('sarah:voice',{position:{x,y}});
// listener: audio.updateListener(frank.x*M, frank.y*M, frank.angle);

// 3) One-shot gameplay feedback / enemy attack (priority 3) with occlusion
audio.playOneShot({ owner:'B3_SARAH', assetKey:'enemy:attack', position:{x,y}, positional:true,
  range:18, refDistance:1.5, priority:A.PRIORITY.ENEMY_ATTACK, subcategory:'enemyAttack', gain:0.9 });

// 4) Cinematic dialogue with explicit completion + optional ducking; the
//    cinematic controller keeps ownership of pauses and camera/animation.
let nextTimer = setTimeout(playNextLine, 1200);           // scripted pause
const h = audio.playDialogue({ owner:'CINE_GREY_01', buffer:lineBuffers[0], priority:1, gain:1,
  duck:{ music:0.6, sfx:0.86, ambience:0.72, attackMs:260, releaseMs:600 },
  metadata:{ line:0, diagnostic:false },
  onEnded: () => { /* schedule the controller's next step; never auto-advance here */ } });
function skipEncounter(){ clearTimeout(nextTimer); audio.cancelDialogue({ owner:'CINE_GREY_01' }); }

// 5) Enemy vocalization banks (random clips, probability, cooldown, variation)
audio.registerEmitter({ id:'grey:3', owner:'B6_GREY', buffer: idleHumBuffer, position:{x,y},
  baseGain:0.05, range:10, priority:A.PRIORITY.ENVIRONMENT });
const bank = audio.createVoiceBank({ id:'grey', owner:'B6_GREY', clips:{ alert:{ buffer:clipA }, hiss:{ buffer:clipB } },
  cooldownMs:1400, probability:0.7, maxConcurrent:2, pitchRange:[0.96,1.04], gainRange:[0.94,1.06],
  priority:A.PRIORITY.VOCALIZATION, positional:true, category:'sfx', subcategory:'enemyVoice' });
// enemy AI decides when: bank.vocalize({ emitterId:'grey:3' });

// 6) Music/ambient bed with crossfade
audio.startMusic({ owner:'B3', buffer:musicBuffer, gain:0.5, fadeInMs:900, crossfadeMs:700 });

// 7) Scene/sublevel cleanup (transition, return to menu, encounter skipped)
audio.cancelDialogue({ owner:'CINE_GREY_01' });
audio.disposeScene('CINE_GREY_01');
audio.removeVoiceBank('grey'); audio.removeOwnerEmitters('B6_GREY'); audio.stopOwner('B6_GREY');
// On leaving a sublevel, the whole window's manager disposes on pagehide.

// 8) Pause/resume hooks for new controllers
audio.pause('pause-menu'); audio.resume();
```

Integration recipe for a new sublevel: add a `freebuff_audio_adapter_<level>_v1.js` that calls `acquire(win,{metersPerUnit})`, `configure({occlusionFns:{isSolidTile,doorQuery,doorRevision}, occlusion:{...}})`, `init()`, then either register emitters through the manager (preferred for new content) or wrap legacy entry points with `withHint(category, fn)` for dialogue/music routing. Add the script to the page extension's role detection/injection and to the sublevel bootstrap; do not edit approved audio code. For Sarah (escort), Piper (restrained patient), Grey groups and the muscular hybrid boss, register per-NPC emitters, reuse a shared vocalization bank per enemy type with `maxConcurrent` and cooldowns, request attack/damage one-shots at priority 2–3, and keep cinematic speech in a controller-owned dialogue sequence with `playDialogue`/`onEnded`/`cancelDialogue`. B3 psychic memory sequences and opening/closing cinematics can use `playDialogue` + `duck` + `startMusic` crossfades with explicit cleanup. The manager does not depend on page DOM except the optional recovery chip, and accepts any window-like global, so a standalone WebView/package can load `freebuff_audio_manager_v1.js` and supply its own unlock/HUD layer.

Do not merge `fb-015-audio-v1` into `main` until the iPhone checklist (§18) and a full campaign playthrough have passed. Preserve separate B2 NPC integration branches; integrate by adding adapters/emitters as above rather than combining branch trees.

## 20. Rollback

1. GitHub Pages: set Pages source back to branch `fb-014b-dossier`, path `/`, build type `legacy` (the approved FB-014B playtest and earlier URLs remain served). No workflow changes were made.
2. Branch `fb-015-audio-v1` stays isolated; approved files were not modified. To remove FB-015 from a future branch, delete the new FB-015 files (`freebuff_audio_manager_v1.js`, `freebuff_audio_adapter_b1_v1.js`, `freebuff_audio_adapter_b2_v1.js`, `freebuff_audio_probe_v1.js`, `freebuff_fb015_acoustic_test_v1.js`, `freebuff_fb015_page_extension_v1.js`, `playtest_freebuff_campaign_audio_v1.html`, this document) and revert the FB-015 section of `FREEBUFF_REPORT.md`.
3. At runtime, the B1 adapter falls back to the original approved `startAmbience()` if manager setup fails; baseline mode (`?fb015=baseline`) runs the approved audio unchanged.
