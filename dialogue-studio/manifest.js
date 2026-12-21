/* Bean Boy Studios — Dialogue Recording Studio
 * manifest.js: validates dialogue package manifests and referenced cue audio.
 * The manifest is the sole authority for scene, assignment and cue associations.
 */
(function (global) {
  'use strict';

  var SCHEMA_VERSION = 1;
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/;
  var AUDIO_EXTS = ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'webm', 'flac'];
  var MAX_SCENES = 200;
  var MAX_ASSIGNMENTS_PER_SCENE = 500;
  var MAX_ASSIGNMENTS_TOTAL = 1000;
  var MAX_CUES = 50;
  var MAX_PAUSE_MS = 30000;

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isStr(v) { return typeof v === 'string'; }
  function nonEmpty(v) { return isStr(v) && v.trim().length > 0; }
  function listNames(arr, limit) {
    var out = arr.slice(0, limit).join('; ');
    if (arr.length > limit) out += '; and ' + (arr.length - limit) + ' more';
    return out;
  }

  function validateStructure(manifest, zipFiles) {
    var errors = [];
    var audioRefs = [];
    function err(msg) { errors.push(msg); }
    if (!isObj(manifest)) {
      return { errors: ['manifest.json must contain a JSON object.'], audioRefs: [] };
    }
    if (manifest.schemaVersion !== SCHEMA_VERSION) {
      if (manifest.schemaVersion === undefined) err('manifest.json: "schemaVersion" is required and must be 1.');
      else err('manifest.json: unsupported "schemaVersion" ' + JSON.stringify(manifest.schemaVersion) + '. This studio supports schemaVersion 1.');
    }
    function checkId(value, field) {
      if (!nonEmpty(value)) { err(field + ' is required and must be a non-empty string.'); return false; }
      if (!ID_RE.test(value)) { err(field + ' "' + value + '" is invalid. Use 1-96 letters, numbers, dots, underscores or hyphens, starting with a letter or number.'); return false; }
      return true;
    }
    if (!nonEmpty(manifest.packageId)) err('manifest.json: "packageId" is required.');
    else if (!ID_RE.test(manifest.packageId)) err('manifest.json: "packageId" "' + manifest.packageId + '" is invalid. Use 1-96 letters, numbers, dots, underscores or hyphens, starting with a letter or number.');
    if (!Number.isInteger(manifest.revision) || manifest.revision < 1) err('manifest.json: "revision" is required and must be a positive integer (for example 1).');
    if (!nonEmpty(manifest.project)) err('manifest.json: "project" is required and must be a non-empty string.');
    else if (manifest.project.length > 200) err('manifest.json: "project" is too long (maximum 200 characters).');
    if (!nonEmpty(manifest.title)) err('manifest.json: "title" is required and must be a non-empty string.');
    else if (manifest.title.length > 200) err('manifest.json: "title" is too long (maximum 200 characters).');
    if (manifest.description !== undefined && !isStr(manifest.description)) err('manifest.json: "description" must be a string when present.');
    if (isStr(manifest.description) && manifest.description.length > 3000) err('manifest.json: "description" is too long (maximum 3000 characters).');
    if (!Array.isArray(manifest.scenes) || manifest.scenes.length === 0) {
      err('manifest.json: "scenes" must be a non-empty array of scenes.');
      return { errors: errors, audioRefs: audioRefs };
    }
    if (manifest.scenes.length > MAX_SCENES) err('manifest.json: too many scenes (' + manifest.scenes.length + '; maximum ' + MAX_SCENES + ').');
    var sceneIds = {};
    var assignmentIds = {};
    var assignmentTotal = 0;
    for (var si = 0; si < manifest.scenes.length; si++) {
      var scene = manifest.scenes[si];
      var sf = 'manifest.json: scenes[' + si + ']';
      if (!isObj(scene)) { err(sf + ' must be an object.'); continue; }
      if (checkId(scene.id, sf + '.id')) {
        if (sceneIds[scene.id]) err(sf + '.id "' + scene.id + '" conflicts with scenes[' + sceneIds[scene.id].index + '].id. Scene ids must be unique.');
        else sceneIds[scene.id] = { index: si };
      }
      if (!nonEmpty(scene.title)) err(sf + '.title is required and must be a non-empty string.');
      else if (scene.title.length > 200) err(sf + '.title is too long (maximum 200 characters).');
      if (scene.description !== undefined && !isStr(scene.description)) err(sf + '.description must be a string when present.');
      if (isStr(scene.description) && scene.description.length > 3000) err(sf + '.description is too long (maximum 3000 characters).');
      if (!Array.isArray(scene.assignments) || scene.assignments.length === 0) {
        err(sf + '.assignments must be a non-empty array of recording assignments.');
        continue;
      }
      if (scene.assignments.length > MAX_ASSIGNMENTS_PER_SCENE) err(sf + ': too many assignments in one scene (maximum ' + MAX_ASSIGNMENTS_PER_SCENE + ').');
      var aidSeen = {};
      for (var ai = 0; ai < scene.assignments.length; ai++) {
        var a = scene.assignments[ai];
        assignmentTotal++;
        var af = sf + '.assignments[' + ai + ']';
        if (!isObj(a)) { err(af + ' must be an object.'); continue; }
        var label = nonEmpty(a.id) ? 'assignment "' + a.id + '"' : af;
        var afLabel = sf + '.assignments[' + ai + ']' + (nonEmpty(a.id) ? ' (assignment "' + a.id + '")' : '');
        if (checkId(a.id, af + '.id')) {
          if (assignmentIds[a.id]) err(af + '.id "' + a.id + '" conflicts with ' + assignmentIds[a.id].field + '. Assignment ids must be unique across the package.');
          else if (aidSeen[a.id]) err(af + '.id "' + a.id + '" conflicts with another assignment in this scene.');
          else assignmentIds[a.id] = { field: afLabel, sceneIndex: si, assignmentIndex: ai };
          aidSeen[a.id] = true;
        }
        if (!nonEmpty(a.speaker)) err(af + '.speaker ("character being recorded") is required and must be a non-empty string.');
        else if (a.speaker.length > 200) err(af + '.speaker is too long (maximum 200 characters).');
        var hasText = false, hasNonverbal = false;
        if (a.text !== undefined) {
          if (!isStr(a.text)) err(af + '.text must be a string.');
          else {
            if (a.text.length > 5000) err(af + '.text is too long (maximum 5000 characters).');
            hasText = a.text.trim().length > 0;
          }
        }
        if (a.nonverbal !== undefined) {
          if (!isStr(a.nonverbal)) err(af + '.nonverbal must be a string when present.');
          else {
            if (a.nonverbal.length > 2000) err(af + '.nonverbal is too long (maximum 2000 characters).');
            hasNonverbal = a.nonverbal.trim().length > 0;
          }
        }
        if (!hasText && !hasNonverbal) err(afLabel + ' must include non-empty "text" (dialogue) or "nonverbal" (performance description).');
        if (a.direction !== undefined) {
          if (!isStr(a.direction)) err(af + '.direction (performance directions) must be a string when present.');
          else if (a.direction.length > 3000) err(af + '.direction is too long (maximum 3000 characters).');
        }
        if (a.context !== undefined) {
          if (!isStr(a.context)) err(af + '.context must be a string when present.');
          else if (a.context.length > 4000) err(af + '.context is too long (maximum 4000 characters).');
        }
        var cues = a.cues;
        if (cues !== undefined && !Array.isArray(cues)) { err(af + '.cues must be an array when present. Use [] for an assignment without preceding audio.'); continue; }
        cues = Array.isArray(cues) ? cues : [];
        if (cues.length > MAX_CUES) err(af + ': too many preceding cues (' + cues.length + '; maximum ' + MAX_CUES + ').');
        for (var ci = 0; ci < cues.length; ci++) {
          var cue = cues[ci];
          var cf = af + '.cues[' + ci + ']';
          if (!isObj(cue)) { err(cf + ' must be an object.'); continue; }
          if (!nonEmpty(cue.speaker)) err(cf + '.speaker is required and must be a non-empty string.');
          else if (cue.speaker.length > 200) err(cf + '.speaker is too long (maximum 200 characters).');
          if (!nonEmpty(cue.text)) err(cf + '.text is required and must be a non-empty string.');
          else if (cue.text.length > 5000) err(cf + '.text is too long (maximum 5000 characters).');
          if (cue.pauseAfterMs !== undefined) {
            if (typeof cue.pauseAfterMs !== 'number' || !isFinite(cue.pauseAfterMs) || cue.pauseAfterMs < 0 || cue.pauseAfterMs > MAX_PAUSE_MS) {
              err(cf + '.pauseAfterMs must be a number from 0 to ' + MAX_PAUSE_MS + ' milliseconds.');
            }
          }
          if (!nonEmpty(cue.audio)) { err(cf + '.audio is required and must be a relative audio path.'); continue; }
          var normPath;
          try {
            normPath = global.BBZip.normalizePath(cue.audio, false).path;
            if (normPath !== cue.audio) throw new Error('Use a clean relative path without backslashes, "./" or extra slashes.');
          } catch (e) {
            err(cf + '.audio "' + cue.audio + '" is invalid: ' + e.message);
            continue;
          }
          var extMatch = /\.([A-Za-z0-9]+)$/.exec(normPath);
          var ext = extMatch ? extMatch[1].toLowerCase() : '';
          if (AUDIO_EXTS.indexOf(ext) === -1) {
            err(cf + '.audio "' + normPath + '" has an unsupported extension. Supported cue audio types are MP3, M4A/AAC, WAV, and browser-supported Ogg/Opus/WebM/FLAC.');
            continue;
          }
          if (!zipFiles || !Object.prototype.hasOwnProperty.call(zipFiles, normPath)) {
            err('ZIP package is missing audio file "' + normPath + '" (required by ' + afLabel + ', cue ' + (ci + 1) + ').');
            continue;
          }
          var data = zipFiles[normPath];
          if (!data || !data.length) { err('Audio file "' + normPath + '" is empty.'); continue; }
          audioRefs.push({ path: normPath, ext: ext, label: afLabel, cue: ci + 1 });
        }
      }
    }
    if (assignmentTotal > MAX_ASSIGNMENTS_TOTAL) err('manifest.json: too many total assignments (' + assignmentTotal + '; maximum ' + MAX_ASSIGNMENTS_TOTAL + ').');
    return { errors: errors, audioRefs: audioRefs };
  }

  // Full validation: structure + presence + actual browser decoding.
  // decodeFn(arrayBuffer) must resolve to an AudioBuffer-like object with duration.
  async function validatePackage(manifest, zipFiles, decodeFn) {
    var base = validateStructure(manifest, zipFiles);
    var errors = base.errors.slice();
    var audioMeta = {};
    var audioPaths = [];
    var seen = {};
    for (var i = 0; i < base.audioRefs.length; i++) {
      var ref = base.audioRefs[i];
      if (seen[ref.path]) continue;
      seen[ref.path] = true;
      audioPaths.push(ref.path);
    }
    if (!errors.length || audioPaths.length) {
      for (var j = 0; j < audioPaths.length; j++) {
        var p = audioPaths[j];
        var bytes = zipFiles[p];
        if (!bytes || !bytes.length) continue; // missing files already reported
        try {
          var copy = new Uint8Array(bytes).buffer;
          var buf = await decodeFn(copy);
          if (!buf || !isFinite(buf.duration) || buf.duration <= 0.02) throw new Error('decoded audio has no playable duration');
          audioMeta[p] = { duration: buf.duration, size: bytes.length };
        } catch (e) {
          errors.push('Audio file "' + p + '" could not be decoded by this browser. Use MP3, M4A/AAC or WAV. (' + String(e && e.message || e) + ')');
        }
      }
    }
    var audioFileCount = 0, cueCount = 0, noCueAssignments = 0, nonverbalAssignments = 0, assignmentCount = 0, sceneCount = 0;
    if (isObj(manifest) && Array.isArray(manifest.scenes)) {
      sceneCount = manifest.scenes.length;
      for (var s = 0; s < manifest.scenes.length; s++) {
        var sc = manifest.scenes[s];
        if (!isObj(sc) || !Array.isArray(sc.assignments)) continue;
        for (var a = 0; a < sc.assignments.length; a++) {
          var as = sc.assignments[a];
          if (!isObj(as)) continue;
          assignmentCount++;
          var cc = Array.isArray(as.cues) ? as.cues.length : 0;
          cueCount += cc;
          if (!cc) noCueAssignments++;
          if (nonEmpty(as.nonverbal) && !nonEmpty(as.text)) nonverbalAssignments++;
        }
      }
    }
    audioFileCount = Object.keys(audioMeta).length;
    return {
      ok: errors.length === 0,
      errors: errors,
      audioMeta: audioMeta,
      summary: { sceneCount: sceneCount, assignmentCount: assignmentCount, audioFileCount: audioFileCount, cueCount: cueCount, noCueAssignments: noCueAssignments, nonverbalAssignments: nonverbalAssignments }
    };
  }

  var api = { SCHEMA_VERSION: SCHEMA_VERSION, AUDIO_EXTS: AUDIO_EXTS, validateStructure: validateStructure, validatePackage: validatePackage };
  global.BBManifest = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
