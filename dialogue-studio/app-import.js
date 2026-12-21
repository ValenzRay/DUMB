/* Bean Boy Studios — Dialogue Recording Studio
 * app-import.js: ZIP package import/validation/merge, Accept & Next
 * persistence and accepted-recordings ZIP export.
 */
(function (H) {
  'use strict';
  var state = H.state, $ = H.$;
  var flatten = H.flatten, findRef = H.findRef, getPending = H.getPending;
  var pendingKey = H.pendingKey, clearPending = H.clearPending, clearPendingForPackage = H.clearPendingForPackage;
  var mimeForExt = H.mimeForExt, storageErrorText = H.storageErrorText, updatePackagesCache = H.updatePackagesCache, clonePkgForSave = H.clonePkgForSave;
  var isOperationLocked = H.isOperationLocked, canStartTake = H.canStartTake;
  var showMessage = H.showMessage, clearMessage = H.clearMessage, renderStatus = H.renderStatus, renderMessage = H.renderMessage, renderHeader = H.renderHeader;
  var syncControlStates = H.syncControlStates, renderAll = H.renderAll, refreshTakePlayer = H.refreshTakePlayer, reloadPackages = H.reloadPackages;

  // ---------- Import ----------
  function indexAssignments(manifest) {
    var map = {};
    (manifest.scenes || []).forEach(function (scene) {
      (scene.assignments || []).forEach(function (a) { map[a.id] = { scene: scene, assignment: a }; });
    });
    return map;
  }
  function samePerformance(rec, a) {
    return rec.speaker === a.speaker && String(rec.text || '') === String(a.text || '') && String(rec.nonverbal || '') === String(a.nonverbal || '');
  }
  async function importFile(file) {
    if (!file || state.busy || state.testing || state.cueOnly || state.phase === 'preparing' || state.phase === 'playing' || state.phase === 'recording') return;
    state.busy = true; state.busyLabel = 'IMPORTING PACKAGE…'; state.message = null;
    renderStatus(); syncControlStates(); renderMessage();
    try {
      if (file.size && file.size > 300 * 1024 * 1024) throw new Error('The ZIP file is too large. The safe package limit is 250 MB uncompressed.');
      var buf = await file.arrayBuffer();
      var zip = await BBZip.readZip(buf);
      if (!zip.files['manifest.json']) throw new Error('ZIP package is missing "manifest.json" at the archive root.');
      var text = new TextDecoder('utf-8').decode(zip.files['manifest.json']).replace(/^\uFEFF/, '');
      var manifest;
      try { manifest = JSON.parse(text); } catch (err) { throw new Error('manifest.json is not valid JSON: ' + err.message); }
      var val = await BBManifest.validatePackage(manifest, zip.files, BBAudio.decodeAudioBuffer);
      if (!val.ok) { var ve = new Error('Package validation failed.'); ve.validationErrors = val.errors; throw ve; }

      var existing = await BBDB.getPackage(manifest.packageId);
      var newById = indexAssignments(manifest);
      var removalKeys = [], incompatRecords = [], carriedCount = 0, conflictIds = [];
      var revisionNotice = '';
      if (existing) {
        if (manifest.revision < existing.revision) {
          throw new Error('Package revision ' + manifest.revision + ' is older than the already imported revision ' + existing.revision + ' for "' + manifest.packageId + '". Import a newer revision or keep the existing package.');
        }
        var oldAccepted = await BBDB.getRecordings(manifest.packageId);
        oldAccepted.forEach(function (rec) {
          var next = newById[rec.assignmentId];
          var compatible = !!next && samePerformance(rec, next.assignment);
          if (compatible) carriedCount++;
          else {
            removalKeys.push(rec.key || (manifest.packageId + '::' + rec.assignmentId));
            var reason = !next ? 'The assignment no longer exists in this revision.' :
              (rec.speaker !== next.assignment.speaker ? 'The speaker changed in this revision.' :
                'The dialogue or nonverbal text changed in this revision.');
            incompatRecords.push(Object.assign({}, rec, {
              key: manifest.packageId + '::' + rec.assignmentId + '::' + Date.now() + '_' + incompatRecords.length,
              reason: reason,
              preservedAt: new Date().toISOString(),
              preservedFromRevision: rec.recordedRevision || rec.packageRevision || existing.revision
            }));
            conflictIds.push(rec.assignmentId);
          }
        });
        revisionNotice = 'Revision ' + manifest.revision + ' imported.';
        if (carriedCount) revisionNotice += ' Preserved ' + carriedCount + ' compatible accepted recording(s) by stable ID.';
        if (conflictIds.length) revisionNotice += ' ' + conflictIds.length + ' earlier accepted recording(s) did not match this revision and are preserved separately below.';
      }

      var cueRecords = [], audioFiles = [], seenPath = {};
      manifest.scenes.forEach(function (scene) {
        scene.assignments.forEach(function (a) {
          (a.cues || []).forEach(function (cue) {
            if (seenPath[cue.audio]) return;
            seenPath[cue.audio] = true;
            var ext = (/\.([A-Za-z0-9]+)$/.exec(cue.audio) || [])[1].toLowerCase();
            var bytes = zip.files[cue.audio];
            var copy = new Uint8Array(bytes).buffer;
            var meta = val.audioMeta[cue.audio] || { duration: 0, size: bytes.length };
            cueRecords.push({
              key: manifest.packageId + '::' + cue.audio, packageId: manifest.packageId, path: cue.audio,
              mime: mimeForExt(ext), ext: ext, size: bytes.length, duration: meta.duration, data: copy
            });
            audioFiles.push({ path: cue.audio, ext: ext, mime: mimeForExt(ext), size: bytes.length, duration: meta.duration });
          });
        });
      });

      var currentSceneId = manifest.scenes[0].id, currentAssignmentId = manifest.scenes[0].assignments[0].id;
      if (existing && existing.currentAssignmentId && newById[existing.currentAssignmentId]) {
        currentAssignmentId = existing.currentAssignmentId;
        currentSceneId = newById[currentAssignmentId].scene.id;
      }
      var pkgRecord = {
        packageId: manifest.packageId, revision: manifest.revision, project: manifest.project, title: manifest.title,
        description: manifest.description || '', manifest: manifest, summary: val.summary, audioFiles: audioFiles,
        importedAt: new Date().toISOString(), sourceFileName: file.name || 'package.zip',
        currentSceneId: currentSceneId, currentAssignmentId: currentAssignmentId,
        revisionNotice: revisionNotice, carriedAcceptedCount: carriedCount, incompatibleAddedCount: conflictIds.length
      };
      await BBDB.saveImport(pkgRecord, cueRecords, removalKeys, incompatRecords);
      clearPendingForPackage(manifest.packageId);
      try { await BBDB.setMeta('activePackageId', manifest.packageId); } catch (e) {}
      state.busy = false; state.busyLabel = '';
      await reloadPackages(manifest.packageId);
      renderAll();
      showMessage('Imported "' + manifest.title + '" (revision ' + manifest.revision + '). ' + val.summary.sceneCount + ' scenes, ' + val.summary.assignmentCount + ' assignments, ' + val.summary.audioFileCount + ' audio files validated.' + (revisionNotice ? ' ' + revisionNotice : ''), 'ok');
    } catch (err) {
      var lines = err && err.validationErrors ? err.validationErrors : [String(err && err.message || err)];
      showMessage('Import failed. Existing packages and recordings were not changed.\n' + lines.map(function (l) { return '• ' + l; }).join('\n'), 'error');
    } finally {
      state.busy = false; state.busyLabel = '';
      $('zipInput').value = '';
      renderHeader(); renderStatus(); syncControlStates(); renderMessage();
    }
  }


  // ---------- Accept and next ----------
  async function acceptNextFlow() {
    if (state.busy || !canStartTake()) return;
    var ref = findRef(state.assignmentId);
    if (!ref) return;
    var take = getPending(ref.assignment.id);
    if (!take) return;
    var a = ref.assignment;
    var flat = flatten();
    var idx = flat.findIndex(function (x) { return x.assignment.id === a.id; });
    var next = flat[idx + 1] || null;
    state.busy = true; state.busyLabel = 'SAVING ACCEPTED TAKE…';
    clearMessage();
    renderStatus(); syncControlStates();
    var rec = {
      key: state.pkg.packageId + '::' + a.id,
      packageId: state.pkg.packageId, assignmentId: a.id,
      sceneId: ref.scene.id, sceneTitle: ref.scene.title,
      speaker: a.speaker, text: typeof a.text === 'string' ? a.text : '',
      nonverbal: typeof a.nonverbal === 'string' ? a.nonverbal : '',
      direction: typeof a.direction === 'string' ? a.direction : '',
      context: typeof a.context === 'string' ? a.context : '',
      blob: take.blob, mime: take.mime, ext: take.ext,
      durationSeconds: take.durationSeconds, sampleRate: take.sampleRate, channels: take.channels,
      bitsPerSample: take.bitsPerSample, source: take.source,
      acceptedAt: new Date().toISOString(), recordedRevision: state.pkg.revision,
      packageRevision: state.pkg.revision, interrupted: !!take.interrupted
    };
    var newPkg = clonePkgForSave(state.pkg);
    if (next) {
      newPkg.currentSceneId = next.scene.id;
      newPkg.currentAssignmentId = next.assignment.id;
    } else {
      newPkg.currentSceneId = ref.scene.id;
      newPkg.currentAssignmentId = a.id;
    }
    try {
      await BBDB.acceptRecording(rec, newPkg);
      state.pkg = newPkg;
      updatePackagesCache(newPkg);
      state.accepted.set(a.id, rec);
      state.pendingTakes.delete(pendingKey(a.id));
      state.busy = false; state.busyLabel = '';
      if (next) {
        state.sceneId = next.scene.id;
        state.assignmentId = next.assignment.id;
        state.phase = getPending(next.assignment.id) ? 'review' : 'idle';
      } else {
        state.sceneId = ref.scene.id;
        state.assignmentId = a.id;
        state.phase = 'idle';
      }
      state.playerKey = null;
      clearMessage();
      renderAll();
      if (next) showMessage('Accepted "' + a.id + '". Saved locally. Next assignment loaded: "' + next.assignment.id + '".', 'ok');
      else showMessage('Accepted "' + a.id + '". Saved locally. All assignments in this package are complete; export your accepted recordings when ready.', 'ok');
    } catch (e) {
      state.busy = false; state.busyLabel = '';
      showMessage('Could not save the accepted take: ' + storageErrorText(e) + ' The new take is still open for review, was not accepted, and did not replace any earlier accepted take.', 'error');
      renderStatus();
      syncControlStates();
      renderMessage();
      refreshTakePlayer();
    }
  }

  // ---------- Export ----------
  function sanitizeExportName(s) {
    return String(s || 'package').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'package';
  }
  async function exportAccepted() {
    if (state.busy || state.testing || state.cueOnly || state.phase === 'preparing' || state.phase === 'playing' || state.phase === 'recording' || !state.pkg) return;
    if (!state.accepted.size) { showMessage('No accepted recordings to export yet. Record and accept at least one assignment first.', 'info'); return; }
    state.busy = true; state.busyLabel = 'BUILDING EXPORT ZIP…';
    clearMessage(); renderStatus(); syncControlStates();
    try {
      var pkg = state.pkg;
      var flat = flatten();
      var entries = [];
      var manifestRecordings = [];
      var acceptedCount = 0;
      for (var i = 0; i < flat.length; i++) {
        var a = flat[i].assignment;
        var rec = state.accepted.get(a.id);
        if (!rec) continue;
        var ext = rec.ext || 'wav';
        var audioFile = a.id + '.' + ext;
        var blob = rec.blob;
        if (!blob) throw new Error('Accepted audio for "' + a.id + '" is missing from browser storage.');
        var ab = await blob.arrayBuffer();
        entries.push({ path: audioFile, data: new Uint8Array(ab) });
        manifestRecordings.push({
          assignmentId: a.id, sceneId: flat[i].scene.id, sceneTitle: flat[i].scene.title,
          speaker: rec.speaker || a.speaker, text: rec.text !== undefined ? rec.text : (a.text || ''),
          nonverbal: rec.nonverbal !== undefined ? rec.nonverbal : (a.nonverbal || ''),
          direction: rec.direction !== undefined ? rec.direction : (a.direction || ''),
          context: rec.context !== undefined ? rec.context : (a.context || ''),
          audioFile: audioFile, mimeType: rec.mime || 'audio/wav', extension: '.' + ext,
          durationSeconds: Number((rec.durationSeconds || 0).toFixed(4)),
          sampleRate: rec.sampleRate || null, channels: rec.channels || 1,
          acceptedAt: rec.acceptedAt || null, recordedRevision: rec.recordedRevision || pkg.revision,
          packageRevision: pkg.revision, completionStatus: 'accepted'
        });
        acceptedCount++;
      }
      var preservedIncompatible = [];
      var incompat = state.incompatible || [];
      for (var j = 0; j < incompat.length; j++) {
        var old = incompat[j];
        if (!old.blob) continue;
        var oext = old.ext || 'wav';
        var oldFile = 'preserved_incompatible/' + old.assignmentId + '__rev' + (old.recordedRevision || old.preservedFromRevision || 0) + '.' + oext;
        var oab = await old.blob.arrayBuffer();
        entries.push({ path: oldFile, data: new Uint8Array(oab) });
        preservedIncompatible.push({
          assignmentId: old.assignmentId, sceneId: old.sceneId || null, speaker: old.speaker || '',
          text: old.text || '', nonverbal: old.nonverbal || '', audioFile: oldFile,
          mimeType: old.mime || 'audio/wav', extension: '.' + oext,
          durationSeconds: Number((old.durationSeconds || 0).toFixed(4)),
          acceptedAt: old.acceptedAt || null, preservedAt: old.preservedAt || null,
          recordedRevision: old.recordedRevision || old.preservedFromRevision || null,
          reason: old.reason || 'Incompatible with a later package revision.'
        });
      }
      var total = flat.length;
      var exportManifest = {
        schemaVersion: 1, exportKind: 'beanboy_dialogue_studio_export',
        exportedAt: new Date().toISOString(), packageId: pkg.packageId, packageRevision: pkg.revision,
        project: pkg.project, title: pkg.title,
        completion: { totalAssignments: total, acceptedRecordings: acceptedCount, remainingAssignments: total - acceptedCount, complete: acceptedCount === total },
        recordings: manifestRecordings,
        preservedIncompatibleRecordings: preservedIncompatible
      };
      entries.push({ path: 'export_manifest.json', data: JSON.stringify(exportManifest, null, 2) });
      var zipBytes = BBZip.createZip(entries);
      var zipBlob = new Blob([zipBytes], { type: 'application/zip' });
      var filename = sanitizeExportName(pkg.project) + '_' + sanitizeExportName(pkg.packageId) + '_rev' + pkg.revision + '_accepted_recordings.zip';
      var url = URL.createObjectURL(zipBlob);
      var link = document.createElement('a');
      link.href = url; link.download = filename; link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      setTimeout(function () { try { link.remove(); } catch (e) {} URL.revokeObjectURL(url); }, 60000);
      state.busy = false; state.busyLabel = '';
      showMessage('Exported ' + acceptedCount + ' accepted recording(s) (and ' + preservedIncompatible.length + ' preserved incompatible take(s)) as ' + filename + ' (' + (zipBlob.size / 1024).toFixed(1) + ' KB). Your local session and progress were not changed.', 'ok');
      renderStatus(); syncControlStates(); renderMessage();
    } catch (e) {
      state.busy = false; state.busyLabel = '';
      showMessage('Export failed: ' + (e && e.message || e) + ' Nothing was deleted from your local session.', 'error');
      renderStatus(); syncControlStates(); renderMessage();
    }
  }


  H.indexAssignments = indexAssignments;
  H.samePerformance = samePerformance;
  H.importFile = importFile;
  H.acceptNextFlow = acceptNextFlow;
  H.sanitizeExportName = sanitizeExportName;
  H.exportAccepted = exportAccepted;
})(window.BBApp = window.BBApp || {});
