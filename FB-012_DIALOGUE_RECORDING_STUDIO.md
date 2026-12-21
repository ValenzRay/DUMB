# FB-012 — BEAN BOY STUDIOS — DIALOGUE RECORDING STUDIO V1

## Delivery summary

- **Public studio:** https://valenzray.github.io/DUMB/dialogue-studio/
- **Sample package:** https://valenzray.github.io/DUMB/dialogue-studio/samples/DUMB_B2_Recording_Package.zip
- **Documentation:** `FB-012_DIALOGUE_RECORDING_STUDIO.md` (repository root)
- **Deployment branch:** `fb-012-studio`, based on `fb-011d-playtest` tip `693c2cdac306aeaa8ba4879cb94524dd1e151e29`
- **Production folder:** `dialogue-studio/`
- **Pages source:** `fb-012-studio` (root `/`). The old v1–v5 playtest files are inherited from `fb-011d-playtest`, so previous playtest URLs stay available.
- **Sample asset note:** all cues in the sample ZIP are synthetic demonstration voices generated locally with meSpeak (3 kHz, 8-bit mono WAV, faster speed and trimmed silence to keep the sample archive small). They are **not** production D.U.M.B. NPC audio. Echo prepares production packages separately.

FB-011D was approved and was not modified. No game code, approved assets, workflows, or `main` were changed.

---

## 1. Application architecture

The studio is a standalone static browser application with no external dependencies, accounts, servers, telemetry, analytics, AI services, or network calls. All processing is local.

| File | Purpose |
|---|---|
| `index.html` | App shell, controls, test modal, script loading order |
| `studio.css` | Dark mobile-first layout, portrait/landscape, safe areas, touch targets |
| `zip.js` | Local ZIP reader/writer: store + deflate (`DecompressionStream('deflate-raw')`), CRC32, path safety, expansion limits, export writer (store) |
| `manifest.js` | Schema validation, ID/path/order checks, audio decode validation, summary counts |
| `db.js` | IndexedDB stores (`packages`, `cueAudio`, `recordings`, `incompatible`, `meta`) and a clearly-flagged in-memory fallback |
| `audio.js` | AudioContext unlock, microphone acquisition, PCM capture, cue playback, WAV encoding, mic test, tone test, release |
| `pcm-capture-worklet.js` | AudioWorklet processor posting Float32 chunks with absolute frame numbers |
| `app.js` | Shared state, helpers, messages/status, selection/navigation, package activation |
| `app-render.js` | DOM rendering of package, scenes, assignments, script/cues, review player, controls |
| `app-import.js` | ZIP import/validation/merge, Accept & Next persistence, export ZIP builder |
| `app-record.js` | Cue loading, mic/cue sequencing, automatic response recording, stop, cue-only, review, retake |
| `app-init.js` | Mic/playback test panel, event binding, startup, `window.BBStudio.status()` diagnostics |
| `samples/DUMB_B2_Recording_Package.zip` | Importable demonstration package |

No build step and no framework are required. Serve the folder over HTTPS.

---

## 2. Final package schema (schemaVersion 1)

A package is a standard ZIP with `manifest.json` at the archive root and referenced cue audio files at relative paths. Extra files (for example `README.txt`) are allowed. `manifest.json` is the sole authority for scene, assignment, and cue associations.

### Manifest fields

| Field | Required | Rules |
|---|---|---|
| `schemaVersion` | yes | Integer, must be `1` |
| `packageId` | yes | Stable ID, 1–96 chars `[A-Za-z0-9][A-Za-z0-9._-]*` |
| `revision` | yes | Positive integer, starts at 1, increases for new revisions |
| `project` | yes | Non-empty string, max 200 chars |
| `title` | yes | Non-empty string, max 200 chars |
| `description` | no | String, max 3000 chars |
| `scenes` | yes | Non-empty ordered array, max 200 scenes |
| `scenes[].id` | yes | Unique scene ID |
| `scenes[].title` | yes | Non-empty string, max 200 chars |
| `scenes[].description` | no | String, max 3000 chars |
| `scenes[].assignments` | yes | Non-empty ordered array; max 500 per scene, 1000 total |
| `assignments[].id` | yes | Stable ID, **unique across the whole package** |
| `assignments[].speaker` | yes | Character being recorded, max 200 chars |
| `assignments[].text` | conditionally | Exact dialogue, max 5000 chars. Required non-empty unless `nonverbal` is non-empty |
| `assignments[].nonverbal` | no | Nonverbal performance description, max 2000 chars. Required non-empty if `text` is empty |
| `assignments[].direction` | no | Performance directions, string max 3000 chars |
| `assignments[].context` | no | Scene/narrative context, string max 4000 chars |
| `assignments[].cues` | no | Ordered array of preceding NPC cues; `[]` or omitted = no-cue assignment; max 50 cues |
| `cues[].speaker` | yes | NPC speaker, max 200 chars |
| `cues[].text` | yes | Exact preceding NPC dialogue, max 5000 chars |
| `cues[].audio` | yes | Clean relative path to a file in the ZIP (no `..`, no leading `/`, no backslashes or `./`) |
| `cues[].pauseAfterMs` | no | Pause after this cue before the next cue, number 0–30000 ms. Ignored after the final cue |

IDs must be unique: scene IDs unique within the package; assignment IDs unique across all scenes. Ordering follows manifest array order. Extra unknown fields are ignored.

### Complete manifest example (matches the delivered sample)

```json
{
  "schemaVersion": 1,
  "packageId": "dumb_b2_dialogue",
  "revision": 1,
  "project": "D.U.M.B.",
  "title": "B2 Dialogue Recording — Sample Package (Demonstration)",
  "description": "Demonstration package with low-bandwidth synthetic speech cues generated locally. Not production D.U.M.B. audio.",
  "scenes": [
    {
      "id": "b2_nurse_farewell",
      "title": "Nurse — Medical Storage Farewell",
      "description": "Frank has escorted Sarah to Medical Storage. Demonstration scene with synthetic sample voices.",
      "assignments": [
        {
          "id": "b2_frank_nurse_farewell_01",
          "speaker": "Frank Irons",
          "text": "First person to think I'm a good guy for a long time.",
          "direction": "Quietly, to himself. Unexpectedly touched.",
          "context": "Sarah has thanked Frank and is walking away.",
          "cues": [
            { "speaker": "Sarah", "text": "For being one of the good guys.", "audio": "audio/sarah_farewell_03.wav" }
          ]
        },
        {
          "id": "b2_frank_nurse_farewell_02",
          "speaker": "Frank Irons",
          "text": "Yeah. Don't mention it. Just get some rest, Sarah.",
          "direction": "Gentle and a little awkward, then return to practical business.",
          "context": "Sarah pauses at the door and looks back.",
          "cues": [
            { "speaker": "Sarah", "text": "Thank you, Frank.", "audio": "audio/sarah_farewell_04.wav", "pauseAfterMs": 450 },
            { "speaker": "Sarah", "text": "I mean it.", "audio": "audio/sarah_farewell_05.wav" }
          ]
        }
      ]
    },
    {
      "id": "b2_frank_monologue",
      "title": "Frank — Internal Monologue (No Cue)",
      "description": "Frank alone in the corridor. No preceding NPC cue; start recording directly.",
      "assignments": [
        {
          "id": "b2_frank_monologue_01",
          "speaker": "Frank Irons",
          "text": "One door closes. Somewhere in this building, another one is already locked.",
          "direction": "Low and tired, almost whispered. Let the thought land before stopping.",
          "context": "Frank stands alone in the empty corridor after the infirmary lights dim.",
          "cues": []
        }
      ]
    },
    {
      "id": "b2_patient_vocalizations",
      "title": "Patient — Awareness and Pursuit",
      "description": "Nonverbal patient performances. Synthetic demonstration descriptions only.",
      "assignments": [
        {
          "id": "b2_patient_awareness_01",
          "speaker": "Patient 12",
          "text": "",
          "nonverbal": "A low, wet breathing sound that becomes a questioning throat rattle. No words.",
          "direction": "Slow and confused, close to the microphone. Keep breaths natural.",
          "context": "The patient turns its head toward a sound in the dark.",
          "cues": []
        },
        {
          "id": "b2_patient_pursuit_01",
          "speaker": "Patient 12",
          "text": "",
          "nonverbal": "Urgent pursuit vocalizations: sharp guttural grunts and ragged breathing in motion.",
          "direction": "Aggressive but not cartoonish. Two strong grunts, then quick breathing.",
          "context": "The patient spots movement at the end of the corridor and gives chase.",
          "cues": [
            { "speaker": "Nurse", "text": "Behind me!", "audio": "audio/nurse_warning_01.wav" }
          ]
        }
      ]
    }
  ]
}
```

---

## 3. Audio formats

### Cue audio (input)

Allowed extensions: `.mp3`, `.m4a`, `.aac`, `.wav`, `.ogg`, `.oga`, `.opus`, `.webm`, `.flac`. The browser must decode each referenced file during import. Recommended for iPhone Safari production packages: WAV (PCM), MP3, or M4A/AAC. Ogg/Opus/WebM/FLAC depend on the browser build and are rejected if `decodeAudioData` fails. Files are never guessed by name; only manifest `cues[].audio` paths are used.

### Response recording (output)

- Format: **WAV, PCM signed 16-bit little-endian, mono**, MIME `audio/wav`, extension `.wav`.
- Sample rate: native `AudioContext.sampleRate` of the device (44100 Hz on the test environment; iPhone typically 48000 Hz).
- No lossy transcoding, no normalization, no compression, no EQ, no pitch shift, no voice effects, no silence removal, no codec extension faking.
- Microphone constraints request `echoCancellation:false`, `noiseSuppression:false`, `autoGainControl:false`, mono; if the browser rejects those constraints, the studio retries with simpler `audio:true`. Safari may still apply device/OS processing that web pages cannot disable.
- Audio capture uses Web Audio (`AudioWorkletNode`, or `ScriptProcessorNode` fallback) into an in-page Float32 buffer, then encodes WAV locally. MediaRecorder formats are detected only for display in the test panel and are not used for responses, which avoids lossy compression and false extensions.

---

## 4. Stable identifier and filename conventions

- IDs are ASCII `[A-Za-z0-9][A-Za-z0-9._-]{0,95}`. Recommended: lowercase snake_case, for example `b2_frank_nurse_farewell_01`.
- Scene IDs identify scenes; assignment IDs identify recording targets across the whole package and persist across revisions.
- Never reuse an assignment ID for different dialogue. Create a new ID (for example `_02`) for a new performance target. Keeping the same ID with the same `speaker`, `text`, and `nonverbal` lets the studio preserve an accepted recording across revisions.
- Exported audio files use `<assignmentId>.<actualExt>` (for example `b2_frank_nurse_farewell_01.wav`). Preserved incompatible takes use `preserved_incompatible/<assignmentId>__rev<revision>.<actualExt>`.

---

## 5. Import and validation behavior

Import accepts one ZIP from the file picker (iPhone Files app). Steps:

1. Read ZIP locally. Reject malformed ZIP, missing end record, multi-disk, encrypted entries, ZIP64, unsupported compression methods (only store and deflate), symlinks, duplicate entries, unsafe paths (absolute, drive letters, URL schemes, `..`, `.`, backslashes, null bytes), and expansion beyond limits: max 2000 entries, 100 MB per file, 250 MB total uncompressed, 300 MB input file guard, and suspicious compression ratios (>200x on entries over 5 MB). Deflate requires Safari 16.4+ (or Chromium/Firefox with `DecompressionStream('deflate-raw')`); store-only ZIPs work without it.
2. Require `manifest.json` at the ZIP root and parse UTF-8 JSON (BOM accepted).
3. Validate all schema fields, counts, ID formats, uniqueness, ordered arrays, cue paths, and presence of every referenced audio file.
4. Decode every referenced cue file with `decodeAudioData` to prove playability. Each cue audio file is decoded once even if referenced multiple times.
5. Collect all errors and reject the package if any exist. Error text names the exact missing file, invalid field, or conflicting ID. No unrelated audio is substituted and no invalid assignment is skipped.
6. Only after full validation and pre-build of package/cue records, write atomically via one IndexedDB transaction (`BBDB.saveImport`). A failed import never changes the existing active package, scenes, accepted takes, or cue audio. The UI states this and shows the error list.

The studio does not use speech recognition, AI transcription, filename guessing, or external services.

Limits enforced: 200 scenes, 500 assignments per scene, 1000 assignments total, 50 cues per assignment, pause 0–30000 ms, field length caps above. The manifest and cue audio are loaded into memory during import/validation; very large packages increase RAM use.

---

## 6. Package activation, scenes, progress, and revision behavior

The package selector switches between imported packages. Each package has isolated `packages`, `cueAudio`, `recordings`, and `incompatible` records keyed by `packageId`, so assignments and recordings never mix. Storage persists the active package, current scene/assignment, accepted recordings, cue audio, and package manifests. On open, the studio resumes the saved scene/assignment (falling back to the next unfinished assignment).

After import the UI shows project, package title, package ID/revision, scene list with per-scene progress bars and counts, total/completed/remaining counts, overall progress, and assignment badges (`PENDING`, `ACCEPTED`, `TAKE READY`, `NEW TAKE`). Ray can choose any scene, any assignment, use scene dropdown, Previous/Next, Resume Next Unfinished, or revisit accepted assignments. Navigation does not force linear order. Navigation is blocked while an operation is active.

### Revision rules

- Older revision than the stored revision for the same `packageId`: rejected with a clear error; the existing session is unchanged.
- Same or newer revision: validated fully first, then merged atomically with `BBDB.saveImport`.
- Accepted recordings are indexed by assignment ID. A recording is **compatible** only when the new manifest has the same assignment ID **and** the same `speaker`, `text`, and `nonverbal` values. Compatible accepted recordings are preserved unchanged. Cue, direction, and context changes do not invalidate a take.
- Accepted recordings that are missing from the new revision or whose speaker, `text`, or `nonverbal` changed are removed from active recordings and moved atomically into `incompatible` with a reason, original revision, and timestamp. They are never silently overwritten or deleted. The UI shows a warning listing each preserved incompatible assignment and reason. Export includes them under `preserved_incompatible/` and `preservedIncompatibleRecordings`.
- Pending, unaccepted takes are in memory only and are cleared when that package is imported again (revision or same revision) or the page reloads. Accepted takes are durable in IndexedDB.
- The studio does not delete previously preserved incompatible records when later revisions are imported; they remain flagged/exportable.

---

## 7. Recording workflow, timing, microphone readiness, and pre-roll

### Main flow

`PLAY CUE & RECORD` (or `START RECORDING` for no-cue assignments):

1. The handler runs synchronously inside the tap gesture: `AudioContext` is created/resumed (`BBAudio.unlockSync`) to satisfy browser autoplay rules.
2. Request microphone (`getUserMedia`) with processing disabled, then build the capture graph from a **microphone-only** `MediaStreamAudioSourceNode`. The capture source is **not** connected to the NPC playback path; cue playback is a separate `AudioBufferSourceNode → GainNode → destination` path. Thus digital cue audio is not captured into the microphone recording.
3. Start PCM capture and wait for the first audio chunk (up to 1.8 s). If nothing arrives, fail with a clear error and no take.
4. Decode/load cue buffers (cached per package/path), then play cues in manifest order on the AudioContext with a short scheduling lead (~60 ms). Between cues, `pauseAfterMs` is applied; the final cue has no trailing pause. There is no countdown, beep, or extra press.
5. `token.endTime` is the exact AudioContext time when the final cue ends. `responseStartFrame = Math.round(token.endTime * capture.sampleRate)`.
6. At `token.endTime`, the studio switches to recording state (visual indicator + elapsed timer) using both the final source `onended` and a scheduled timer at `endTime` as the automatic trigger. The worklet/ScriptProcessor has already been capturing pre-roll frames before the cue ends, so microphone init and pipeline warmup do not lose the first response syllable.
7. On manual `STOP RECORDING`, capture stops, pending chunks are flushed, and the response is extracted starting exactly at `responseStartFrame` through the latest captured frame. Only this trimmed response is encoded to WAV. Frames before the cue end frame (including the pre-roll) are discarded, so NPC cue audio never appears in the exported response. Opening consonants, breaths, and immediate responses after the cue are retained. For no-cue assignments, a short capture warmup is used and `responseStartFrame` is set to the latest captured frame at start, then recording begins immediately.
8. A pending take appears in Review. Nothing is written to accepted recordings until `ACCEPT & NEXT`.

`PLAY CUE ONLY` uses only the cue playback path; it never calls `getUserMedia`, never creates a capture, and never creates a take. `REVIEW TAKE` plays the pending or accepted blob in the HTML audio player. `RETAKE` starts the full cue/recording flow; if an accepted take exists, it remains in IndexedDB and is still the exported/current accepted take until a replacement is accepted. Starting a retake discards only an unaccepted pending take. `ACCEPT & NEXT` saves the new take and advances the pointer in one IndexedDB transaction (`BBDB.acceptRecording(rec,newPkg)`); if persistence fails, the assignment is not marked complete, the old accepted take stays, the pending take remains for review, and a clear storage error is shown. At the final assignment it stays on that assignment and reports completion.

### Interruptions and guards

- Buttons disable according to state; conflicting/overlapping operations are blocked. While preparing/playing/recording, navigation, package switching, import, export, test panel, and conflicting controls are disabled.
- Permission denial (`NotAllowedError` etc.), missing microphone, device busy, or no incoming audio frames produce a clear error; no take is marked complete. After a denial Ray can grant permission and tap again (recoverable).
- Microphone tracks are released after stop/cancel/error and after the mic test. If a track ends during recording (device disconnect), the studio stops, saves the captured audio as a pending take marked `interrupted`, and preserves any accepted take. If it ends before recording, the flow aborts cleanly.
- On page hidden/backgrounding, the studio attempts to stop and save an interrupted take if currently recording, aborts preparing/playing flows, stops cue playback, and stops mic tests. iOS may suspend JavaScript when backgrounded; the result is saved only if the browser lets the handler finish. Treat backgrounding as an interruption and retake if needed.
- Layout rotation does not reset state; recording continues.

---

## 8. Local persistence

IndexedDB database: `beanboy_dialogue_studio_v1` (version 1).

| Store | Key | Contents |
|---|---|---|
| `packages` | `packageId` | manifest, summary, revision, imported timestamp, selection, revision notice |
| `cueAudio` | `packageId + "::" + path` (index `packageId`) | ArrayBuffer bytes, MIME, extension, size, duration |
| `recordings` | `packageId + "::" + assignmentId` (index `packageId`) | accepted WAV Blob + speaker/text/nonverbal/direction/context, MIME, ext, duration, sample rate, channels, bits, source, acceptedAt, recordedRevision |
| `incompatible` | unique key (index `packageId`) | preserved incompatible takes with original metadata, reason, preservedAt |
| `meta` | key | `activePackageId` |

Large audio is stored as ArrayBuffer/Blob in IndexedDB, never in localStorage. Quota errors on accept are caught and shown clearly; nothing is marked complete. If IndexedDB is unavailable/blocked, a memory fallback keeps the app usable for the current page and a prominent notice says the session is temporary and to export a ZIP; on reload that temporary session is gone. Browser storage can be evicted or cleared by Safari (especially private browsing, clearing website data, low disk). **Exported ZIP archives are the durable backup.**

---

## 9. Export archive structure

`EXPORT ACCEPTED (.ZIP)` is enabled when at least one assignment is accepted. It exports only accepted takes for the active package (partial exports allowed; pending/unaccepted retakes excluded). Export does not delete or modify local state.

```text
<project>_<packageId>_rev<revision>_accepted_recordings.zip
  export_manifest.json
  <assignmentId>.<actualExt>          (for example b2_frank_nurse_farewell_01.wav)
  preserved_incompatible/<assignmentId>__rev<rev>.<actualExt>   (only if flagged records exist)
```

ZIP is standard store-only with CRC32 and UTF-8 names (no ZIP64). WAV files have MIME `audio/wav`, extension `.wav`, matching the real encoding. Filenames are sanitized project/package names plus stable assignment IDs.

`export_manifest.json` fields:

```json
{
  "schemaVersion": 1,
  "exportKind": "beanboy_dialogue_studio_export",
  "exportedAt": "2026-12-21T00:00:00.000Z",
  "packageId": "dumb_b2_dialogue",
  "packageRevision": 1,
  "project": "D.U.M.B.",
  "title": "B2 Dialogue Recording — Sample Package (Demonstration)",
  "completion": { "totalAssignments": 5, "acceptedRecordings": 2, "remainingAssignments": 3, "complete": false },
  "recordings": [
    {
      "assignmentId": "b2_frank_nurse_farewell_01",
      "sceneId": "b2_nurse_farewell",
      "sceneTitle": "Nurse — Medical Storage Farewell",
      "speaker": "Frank Irons",
      "text": "First person to think I'm a good guy for a long time.",
      "nonverbal": "",
      "direction": "Quietly, to himself. Unexpectedly touched.",
      "context": "Sarah has thanked Frank and is walking away.",
      "audioFile": "b2_frank_nurse_farewell_01.wav",
      "mimeType": "audio/wav",
      "extension": ".wav",
      "durationSeconds": 0.7000,
      "sampleRate": 44100,
      "channels": 1,
      "acceptedAt": "2026-12-21T00:00:00.000Z",
      "recordedRevision": 1,
      "packageRevision": 1,
      "completionStatus": "accepted"
    }
  ],
  "preservedIncompatibleRecordings": []
}
```

Preserved incompatible entries include `assignmentId`, `audioFile`, `mimeType`, `extension`, `durationSeconds`, `acceptedAt`, `preservedAt`, `recordedRevision`, and `reason`. On iPhone, the browser triggers a normal download; save to Files/On My iPhone. Safari may ask where to save. Export names can repeat across revisions; Files handles duplicates.

---

## 10. Echo instructions: generating compatible D.U.M.B. packages

Echo needs no Freebuff assistance if these rules are followed.

1. Create one folder per package with `audio/` inside. Put `manifest.json` at the archive root. Optionally add `README.txt`.
2. Choose a stable lowercase `packageId` (letters/numbers/underscore/dot/hyphen, max 96) and keep it identical for all revisions of that package. Use `schemaVersion: 1`. Start `revision` at 1 and increment it for every rebuilt package.
3. Keep scene order and assignment order as the intended performance order. Scene titles/descriptions and assignment `speaker`, `text`, `direction`, `context`, `nonverbal` are shown verbatim; preserve punctuation and line breaks in `text`.
4. Use stable assignment IDs unique across the package. Never reuse an ID for a changed line: use a new ID or accept that the old recording becomes incompatible. If a line is unchanged and you want Ray's accepted take carried into a new revision, keep the same assignment ID, `speaker`, exact `text`, and exact `nonverbal` (even whitespace changes invalidate compatibility).
5. For each preceding NPC performance, add one or more cue objects in order: `speaker`, exact `text`, and `audio` (relative path inside the ZIP, e.g. `audio/sarah_farewell_03.m4a`). Use clean forward-slash relative paths; do not use spaces, backslashes, leading `/`, `./`, or `..`. Different cues may reference the same audio file; it is stored once per package and validated once.
6. Convert NPC cue recordings to final playable delivery files (prefer WAV PCM, MP3, or M4A/AAC for iPhone Safari). The extension must match the actual encoding. Put optional pauses between cues as `pauseAfterMs` (0–30000) on the cue that comes before the pause. A pause on the final cue is ignored. Cues are played at unity gain; no processing is applied by the studio.
7. For an assignment with no preceding NPC audio, use `"cues": []` (or omit `cues`). Do not add a dummy cue. For nonverbal performances, set `text` to `""` (or omit it) and put the description in `nonverbal`; optionally add `direction` and `context`.
8. Keep within limits: 200 scenes, 500 assignments per scene, 1000 total, 50 cues per assignment, field lengths listed in section 2, ZIP limits in section 5. Use standard Deflate or store compression. Do not encrypt, use ZIP64, or include symlinks.
9. Zip the folder so `manifest.json` is at the root of the ZIP, not inside an extra parent folder. Name it descriptively (for example `DUMB_B2_Recording_Package.zip`).
10. Validate by importing the ZIP into a browser test session of the studio; fix any listed error before distributing. If changing an existing package, increment `revision` and preserve stable IDs for lines that should keep accepted recordings.
11. Do not run Echo's final voice treatment inside the studio. Ray records raw native performances; Echo performs final processing later using the exported WAVs and `export_manifest.json`. Production packages must not rely on the synthetic sample cues.

---

## 11. Ray workflow (iPhone 15 Safari)

1. Open https://valenzray.github.io/DUMB/dialogue-studio/ in Safari (HTTPS required for microphone).
2. Optional first test: open the sample package or download it from https://valenzray.github.io/DUMB/dialogue-studio/samples/DUMB_B2_Recording_Package.zip, then tap **IMPORT PACKAGE** (or **IMPORT DIALOGUE PACKAGE**) and choose the ZIP from Files.
3. Tap **MIC & PLAYBACK TEST**. Allow microphone access. Use headphones for production. Speak to check the level meter, play the test tone to check the output, then stop/close. Use wired or Bluetooth headphones; the website cannot control every iOS/Bluetooth route setting.
4. Choose a scene/assignment from the lists or scene dropdown. Read the NPC cue, Ray's script (largest text), direction, and context. Scroll the recording area if the script or notes are long; playback buttons stay fixed below.
5. Press **PLAY CUE & RECORD** (or **START RECORDING** when there is no NPC cue). The NPC cue plays; recording starts automatically at the end with a red RECORDING indicator and elapsed time. Perform the displayed line; do not wait for a beep (there is none). Press **STOP RECORDING** yourself when finished.
6. Tap **REVIEW TAKE** to hear the captured response. Tap **ACCEPT & NEXT** to save and advance, or **RETAKE** to replay the cue and perform again. An accepted take is kept until a replacement is accepted.
7. **PLAY CUE ONLY** plays the guide audio without recording. **PREVIOUS ASSIGNMENT**, **NEXT ASSIGNMENT**, scene buttons, assignment buttons, and **SCENE SELECTION** / scene dropdown let Ray jump around; **RESUME NEXT UNFINISHED** returns to the first unfinished assignment.
8. Close/reopen Safari later: imported package, cue audio, accepted takes, progress, and current selection persist locally. Do not clear Safari website data before exporting.
9. Tap **EXPORT ACCEPTED (.ZIP)** any time (even before all lines are done). The ZIP contains accepted WAVs plus `export_manifest.json`; save it to Files/On My iPhone. Repeat after more sessions. Export never deletes local work.
10. If a new package revision arrives, import it. Compatible accepted takes are kept; incompatible takes are flagged and preserved rather than overwritten. Re-record flagged assignments as needed.

---

## 12. Acceptance test results

**Test environment:** Node Playwright automated run against local static server, headless Chromium with mobile emulation (viewport 393×852 portrait and 852×393 landscape, `isMobile`, `hasTouch`, device scale 2) and Chromium fake audio capture (`--use-fake-device-for-media-stream`). Fake microphone audio is independent of output playback; response review/playback was verified through the audio element, source graph timing, and WAV/ZIP inspection. This is desktop/mobile-emulation testing, **not** physical iPhone Safari testing.

**Final result: 130 checks passed, 0 failed** (`test-tools/fb012_accept.js`, evidence `test-tools/out012/results.json`, logs `test-tools/out012-run.log`, exported ZIPs in `test-tools/out012/`). A separate issue found during testing (multi-argument IndexedDB wrapper truncating removal keys during revision merge) was fixed and the full suite re-run green. The full suite was re-run green after the sample archive was resized to its final small demonstration build (3 kHz trimmed synthetic cues).

Coverage of assignment acceptance tests 1–45:

| # | Test | Result / evidence |
|---|---|---|
| 1 | Public HTTPS URL without auth | Verified after deployment (HTTP + functional page probe); local server used for pre-deploy tests |
| 2 | Sample ZIP imports | Pass: `dumb_b2_dialogue` rev 1, 3 scenes, 5 assignments, 4 cue files |
| 3 | Scenes/assignments populate automatically | Pass: 3 scene buttons, 2 assignments in scene 1, stats 5/0/5 |
| 4 | Correct NPC audio per assignment | Pass: decoded buffer durations match each cue WAV; all sample cues validated by actual browser decode and playback hook |
| 5 | Correct NPC dialogue text | Pass: cue cards/speakers show manifest text for single, double, and nonverbal-with-cue assignments |
| 6 | Correct response text | Pass: exact script for all 5 assignments checked across selections |
| 7 | Performance directions appear | Pass |
| 8 | Response text remains visible throughout recording | Pass: bounding box in viewport and computed visible during active recording, portrait and landscape |
| 9 | Microphone permission handled | Pass: `getUserMedia` requested once per take, friendly denial message, retry succeeds |
| 10 | Play Cue Only without recording | Pass: one cue source started, `getUserMedia` count unchanged, no pending/accepted take |
| 11 | Play Cue & Record plays correct NPC cue | Pass: source start hook matches single cue duration (0.73 s first cue); multi-cue and pursuit cases match |
| 12 | Multiple cues in order | Pass: 2 sources, increasing start times, gap equals cue1 duration + 0.45 s; status shows cue progress |
| 13 | Recording starts automatically after final cue | Pass: phase changes to `recording` with no second press; start delta 0.90 s for the 0.73 s final sample cue under emulation (includes timer/polling granularity); no beep/delay |
| 14 | Immediate responses / opening words preserved | Pass by design + frame-trim probe: capture starts before cue ends, response starts at exact final-cue end frame (`extractPcm` unit probe keeps first response frame and rejects pre-response frames). Acoustic opening-consonant quality requires physical iPhone listening test |
| 15 | Exported responses exclude NPC cue | Pass: response duration is the performance length only (0.74 s for a 0.70 s stop delay, versus ~1.43 s if the 0.73 s cue were included), multi-cue take excluded both cues (0.65 s), WAV header valid, frame-exact trim probe; capture graph records mic only |
| 16 | Manual stop | Pass: `STOP RECORDING` enabled only while recording, moves to review |
| 17 | Review plays captured response | Pass: review player loaded Blob and `currentTime` advanced while `paused=false` |
| 18 | Retake works | Pass: retake records replacement, preserves accepted, accepting replacement updates accepted timestamp |
| 19 | Retake preserves accepted until replacement | Pass: DB acceptedAt/blob unchanged while pending; accepted note shown; replacement only after Accept |
| 20 | Accept & Next saves and advances | Pass: accepted persisted in IndexedDB, pointer advanced across scene boundary |
| 21 | Scene selection | Pass via scene button and scene dropdown |
| 22 | Arbitrary assignment selection | Pass via assignment button |
| 23 | No-cue assignments record | Pass: START RECORDING path, no dummy cue, no cue source, starts quickly under emulation |
| 24 | Nonverbal assignments record | Pass for no-cue and cued nonverbal; nonverbal label and description shown |
| 25 | Progress survives reload | Pass: package, accepted count, current scene/assignment restored |
| 26 | Accepted audio survives reload | Pass: review player metadata duration matched after reload |
| 27 | Imported cue audio survives reload | Pass: cue-only after reload played correct duration |
| 28 | Multiple packages isolated | Pass: package B separate counts/takes; switching and reload preserve each package |
| 29 | Missing audio validation error | Pass: error names `audio/sarah_farewell_03.wav` |
| 30 | Invalid manifests rejected safely | Pass: bad schema, duplicate IDs, bad/undecodable audio, unsafe paths, duplicate entries, malformed ZIP |
| 31 | Failed import preserves existing session | Pass: older revision and missing-audio import leave rev 2 active, 3 accepted, 2 incompatible unchanged |
| 32 | Failed recording not marked complete | Pass: simulated capture failure and quota failure leave accepted state unchanged, no pending, not advanced |
| 33 | Partial ZIP export | Pass: 2 accepted recordings + manifest, completion false, remaining 3 |
| 34 | Complete ZIP export | Pass: 5 WAVs + manifest, completion true, remaining 0 |
| 35 | Correctly named playable recordings | Pass: `<assignmentId>.wav`, RIFF/WAVE PCM 16-bit mono 44.1 kHz, durations match manifest |
| 36 | Export manifest identifies every accepted recording | Pass: all required fields present; pending retakes excluded |
| 37 | Discarded retakes excluded | Pass: pending retake duration differs from exported accepted duration; pending after rotation also excluded |
| 38 | Export does not erase progress | Pass: accepted count, pending take, selection unchanged |
| 39 | Portrait layout usable | Pass: no horizontal overflow, script visible, primary controls in viewport, script largest text |
| 40 | Landscape layout usable | Pass: 852×393 no overflow, script visible in viewport, primary controls visible |
| 41 | Rotation during recording | Pass: landscape and back to portrait while recording; session intact, take captured and reviewed |
| 42 | Permission denial recoverable | Pass: denial error shown, no take, clearing denial allows recording |
| 43 | Storage failure communicated | Pass: quota rejection shows clear message, accept not marked complete; unavailable IndexedDB shows persistent warning and memory fallback works |
| 44 | No mic audio to external services | Pass: request log contains only same-origin local studio assets; no telemetry/AI/upload endpoints |
| 45 | Existing playtest URLs accessible | Verified after Pages switch (v1–v5 URLs HTTP 200) |

Additional tested behavior: revision 2 preserves 3 compatible accepted takes by ID and moves 2 incompatible takes (changed dialogue, removed assignment) to preserved storage with reasons; revision 2 export includes `preserved_incompatible/` WAVs; older revision rejected; package B accepts its own take and keeps its own progress after reload; device track `ended` during recording saves an `interrupted` pending take while preserving accepted; unavailable IndexedDB fallback warns and still imports.

Known verification gaps: no physical iPhone 15/Safari execution; no acoustic listening test of recorded fidelity/headphone bleed; real iOS backgrounding/suspension timing; real Safari permission prompt UI; real Files app picker/download behavior; Bluetooth route switching; iOS storage eviction. These are listed below for Ray's physical test.

---

## 13. Browser compatibility and known limitations

- **Intended primary target:** iPhone 15 Safari over HTTPS. The app relies on modern Web Audio, `AudioWorkletNode`, `Blob`, `IndexedDB`, `Promise`, async/await, optional chaining-free ES2017 syntax, and `DecompressionStream('deflate-raw')` for deflated ZIPs (Safari 16.4+). iPhone 15 ships Safari 16.4 or newer; older browsers may need store-only ZIPs or fail. `AudioWorklet` fallback is ScriptProcessor where unavailable.
- **Verified in this environment:** Playwright Chromium mobile emulation only. Safari-specific behavior and iOS audio routing were not executed here.
- **Memory:** Entire ZIP is read and validated in memory; cue audio is stored in IndexedDB and decoded buffers are cached per active package. Very large packages or very long cue lists may exceed iPhone Safari memory.
- **Capture format:** WAV 16-bit mono at native sample rate (typically 48 kHz on iPhone) is uncompressed and large (~96 KB/s at 48 kHz); IndexedDB quota can fill with long sessions. Export and archive regularly. Export ZIP is store-only, so WAVs are not compressed.
- **Safari microphone processing:** echoCancellation/noiseSuppression/autoGainControl are requested off; Safari/OS may override constraints. Use headphones to avoid speaker bleed; the mic test checks level and output. Web Audio cannot switch Bluetooth/wired routes or guarantee hardware processing state.
- **iPhone audio session:** Web Audio playback and recording share the iOS audio session; output may route to the receiver/earpiece or change with silent switch/headphones. The test tone verifies output; physical-device checks are required.
- **Backgrounding:** iOS may suspend scripts; visibility handling stops/aborts and saves an interrupted pending take when the browser permits, but suspension can interrupt before save. Review the `interrupted` warning and retake when needed.
- **Autoplay:** AudioContext is unlocked synchronously in the Play Cue & Record / test button gestures; first use must follow a user tap. `PLAY CUE ONLY` also unlocks synchronously.
- **Cue decoding:** Files that the browser cannot decode are rejected at import. Ogg/Opus/WebM/FLAC support varies; use WAV/MP3/M4A for production iPhone packages. Format detection uses extension list plus actual decode validation; the studio never fakes extensions.
- **ZIP:** Only standard single-disk store/deflate ZIPs, max 2000 entries, 100 MB/file, 250 MB total, no ZIP64/encryption/symlinks. Export is store-only and limited to <4 GB practical standard ZIP sizes.
- **Sample audio:** Low-bandwidth 3 kHz/8-bit synthetic speech demonstration voices, sped up and trimmed to keep the example ZIP small; not production quality and not D.U.M.B. NPC performances.
- **Revision preservation:** Compatibility is strict exact match of assignment ID + speaker + `text` + `nonverbal`. Changes to those fields flag the take as incompatible (preserved separately), even if a human might consider the line equivalent.
- **No cloud backup/sync:** Browser storage may be cleared/evicted; the exported ZIP is the only durable backup. There is no multitrack editing, waveform editing, mixing, effects, AI voice generation, speech recognition, or game-engine integration.

---

## 14. Tests still required on Ray's physical iPhone 15

1. Open the public studio URL in iPhone Safari over HTTPS; import the public sample ZIP through the Files picker (single-file workflow).
2. First-run microphone permission prompt: allow, test meter/tone, then deny in Settings/website settings and confirm the error message and recovery after re-allowing.
3. Listen with wired/Bluetooth headphones (and device speakers) for cue playback routing, volume, and bleed; confirm `PLAY CUE ONLY` and `PLAY CUE & RECORD` audio output.
4. Perform real lines with immediate opening consonants after the NPC cue; confirm no lost first syllable, no countdown/beep, and natural transition into recording. Confirm no NPC cue audio is audible when reviewing the recorded response (headphone bleed may occur acoustically if using speakers; use headphones).
5. Stop manually, Review Take, Retake, Accept & Next, Previous/Scene Selection, and resume after closing/reopening Safari (including lock/unlock and backgrounding mid-take to check interrupted-take warning).
6. Rotate portrait ↔ landscape during cue/recording and confirm script remains readable, controls stay reachable, no horizontal scrolling, and the take is intact.
7. Export partial and complete ZIPs from Safari; confirm download/save to Files works and the ZIP opens/plays on iPhone or Mac, including exported manifest.
8. Import a second package and a newer revision package to confirm isolation and compatible/incompatible handling in real Safari IndexedDB.
9. Check storage pressure/quota behavior and verify exported ZIP backup before clearing Safari data.

---

## 15. Deployment, report, and rollback

### Branch and Pages

- Branch `fb-012-studio` created from `fb-011d-playtest` (`693c2cdac306aeaa8ba4879cb94524dd1e151e29`). All prior playtest files remain in this branch tree.
- Studio files are added under `dialogue-studio/`. No other repo files were changed.
- GitHub Pages source is switched from `fb-011d-playtest` to `fb-012-studio` with path `/` using the established legacy Pages update (no `https_enforced` flag, since custom certificate state causes update failure; HTTPS stays enabled on the site).
- After the Pages build completes, public URLs checked: studio page and sample ZIP load, sample imports in a browser probe, and previous `playtest_freebuff_campaign_v1..v5` URLs return 200.

### FB-012 delivery report (dedicated section)

- **What was built:** Complete standalone browser recording studio in `dialogue-studio/` with local ZIP import/validation, ordered cue playback, automatic mic-ready cue-to-recording transition, pre-roll trim, review/retake/accept, IndexedDB persistence, package isolation, revision merge/preservation, ZIP export with manifest, mic/tone test, mobile layouts, and sample package.
- **Tests:** Automated mobile-emulation acceptance suite: 130/130 checks passed. Local static test; public functional probe performed after Pages deploy. Physical iPhone tests remain (section 14).
- **No changes outside `dialogue-studio/` and documentation:** `main`, game code, workflows, approved assets, and FB-011D files were not modified. Existing public playtest URLs remain functional because the Pages branch is a descendant of `fb-011d-playtest`.
- **Existing report:** `dumb-src/FREEBUFF_REPORT.md` is large and was not replaced; this dedicated section is the FB-012 report record.

### Rollback

If Ray finds a blocker in production, roll back publishing without touching `main`:

1. In repository Settings → Pages, set source branch back to `fb-011d-playtest`, folder `/` (or call the Pages update tool with `source_branch: "fb-011d-playtest"`, `source_path: "/"`, `build_type: "legacy"`).
2. Optionally trigger a Pages build and confirm build status is `built`.
3. Verify `https://valenzray.github.io/DUMB/playtest_freebuff_campaign_v5.html` and v1–v4 URLs return 200, and that the studio URL is no longer the published site (or returns 404).
4. No data on Ray's phone needs deletion; local IndexedDB is per origin and unaffected by branch rollback. Exported ZIPs remain valid. To fully remove the branch later, delete `fb-012-studio` only after approval; do not modify `main` or `fb-011d-playtest`.

**Status:** Delivered for Ray's physical iPhone 15 Safari test and approval. Stop here pending that approval.
