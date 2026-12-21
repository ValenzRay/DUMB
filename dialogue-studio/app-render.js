/* Bean Boy Studios — Dialogue Recording Studio
 * app-render.js: DOM rendering for header, package summary, scenes,
 * assignments, script/cue cards, take review player, status and control states.
 */
(function (H) {
  'use strict';
  var state = H.state, $ = H.$;
  var flatten = H.flatten, findRef = H.findRef, sceneById = H.sceneById, getPending = H.getPending;
  var formatDuration = H.formatDuration, formatDate = H.formatDate, revokePlayerUrl = H.revokePlayerUrl;
  var isOperationLocked = H.isOperationLocked, canNavigate = H.canNavigate, canStartTake = H.canStartTake;
  var renderStatus = H.renderStatus, renderMessage = H.renderMessage;

  // ---------- Rendering ----------
  function renderHeader() {
    var sel = $('packageSelect');
    sel.textContent = '';
    if (!state.packages.length) {
      var o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'No packages imported'; sel.appendChild(o0); sel.disabled = true;
    } else {
      state.packages.forEach(function (p) {
        var o = document.createElement('option');
        o.value = p.packageId;
        o.textContent = (p.project || 'Project') + ' — ' + (p.title || p.packageId) + ' (rev ' + p.revision + ')';
        sel.appendChild(o);
      });
      sel.value = state.pkg ? state.pkg.packageId : state.packages[0].packageId;
      sel.disabled = state.packages.length < 2 || isOperationLocked();
    }
    $('importBtn').disabled = isOperationLocked();
    $('emptyImportBtn').disabled = state.busy;
    $('testBtn').disabled = state.busy || state.cueOnly || state.phase === 'preparing' || state.phase === 'playing' || state.phase === 'recording';
    var exp = $('exportBtn');
    exp.disabled = isOperationLocked() || !state.pkg || state.accepted.size === 0;
    exp.title = state.pkg && state.accepted.size ? 'Export ' + state.accepted.size + ' accepted recording(s) as one ZIP' : 'Accept at least one recording first';
    $('globalNotice').hidden = !!state.storagePersistent;
    if (!state.storagePersistent) {
      $('globalNotice').textContent = 'Browser storage is unavailable or blocked. This session is temporary: imported packages and accepted takes may disappear when you close or reload Safari. Export accepted takes as a ZIP to keep them.';
    }
  }

  function renderPackageSummary() {
    var pkg = state.pkg;
    var flat = flatten();
    var total = flat.length;
    var done = flat.filter(function (x) { return state.accepted.has(x.assignment.id); }).length;
    $('pkgTitle').textContent = pkg.title || pkg.packageId;
    $('pkgProject').textContent = pkg.project || '';
    $('pkgMeta').textContent = 'Package ID ' + pkg.packageId + ' · Revision ' + pkg.revision + ' · ' + (pkg.summary ? pkg.summary.sceneCount : 0) + ' scenes · ' + (pkg.summary ? pkg.summary.audioFileCount : 0) + ' cue files';
    $('totalCount').textContent = String(total);
    $('completedCount').textContent = String(done);
    $('remainingCount').textContent = String(total - done);
    var prog = $('overallProgress');
    prog.max = Math.max(1, total); prog.value = done;
    var warn = $('revisionWarning');
    var lines = [];
    if (pkg.revisionNotice) lines.push(pkg.revisionNotice);
    if (state.incompatible && state.incompatible.length) {
      lines.push('Preserved incompatible recordings from earlier revisions (' + state.incompatible.length + '): ' + state.incompatible.map(function (r) { return r.assignmentId + ' — ' + (r.reason || 'incompatible'); }).join('; '));
    }
    if (state.missingCueAudio && state.missingCueAudio.length) {
      lines.push('Missing imported cue audio in browser storage: ' + state.missingCueAudio.join(', ') + '. Re-import the package to restore it.');
    }
    if (lines.length) { warn.hidden = false; warn.textContent = lines.join('\n\n'); } else { warn.hidden = true; warn.textContent = ''; }
    $('resumeNextBtn').disabled = !canNavigate() || done >= total;
  }

  function statusBadgeText(assignmentId) {
    var accepted = state.accepted.has(assignmentId);
    var pending = !!getPending(assignmentId);
    if (pending && accepted) return 'NEW TAKE';
    if (pending) return 'TAKE READY';
    if (accepted) return 'ACCEPTED';
    return 'PENDING';
  }
  function badgeClass(assignmentId) {
    if (getPending(assignmentId)) return 'pending';
    if (state.accepted.has(assignmentId)) return 'accepted';
    return '';
  }

  function renderScenes() {
    var scenes = state.pkg && state.pkg.manifest.scenes || [];
    var wrap = $('scenesList'); wrap.textContent = '';
    scenes.forEach(function (scene, si) {
      var done = scene.assignments.filter(function (a) { return state.accepted.has(a.id); }).length;
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'scene-btn' + (scene.id === state.sceneId ? ' current' : ''); btn.setAttribute('data-scene-id', scene.id);
      btn.disabled = !canNavigate();
      var top = document.createElement('div'); top.className = 'scene-btn-top';
      var title = document.createElement('span'); title.className = 'scene-btn-title'; title.textContent = (si + 1) + '. ' + scene.title;
      var count = document.createElement('span'); count.className = 'scene-btn-count'; count.textContent = done + ' / ' + scene.assignments.length + ' DONE';
      top.appendChild(title); top.appendChild(count); btn.appendChild(top);
      if (scene.description) { var desc = document.createElement('span'); desc.className = 'scene-btn-desc'; desc.textContent = scene.description; btn.appendChild(desc); }
      var pr = document.createElement('progress'); pr.max = scene.assignments.length; pr.value = done; pr.setAttribute('aria-label', scene.title + ' completion'); btn.appendChild(pr);
      btn.addEventListener('click', function () { H.selectScene(scene.id); });
      wrap.appendChild(btn);
    });

    var scene = sceneById(state.sceneId) || scenes[0];
    var list = $('assignmentsList'); list.textContent = '';
    $('assignmentsHeading').textContent = scene ? 'ASSIGNMENTS — ' + scene.title.toUpperCase() : 'ASSIGNMENTS';
    if (!scene) return;
    scene.assignments.forEach(function (a, ai) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'assignment-btn' + (a.id === state.assignmentId ? ' current' : '');
      b.setAttribute('data-assignment-id', a.id);
      b.disabled = !canNavigate();
      var main = document.createElement('span'); main.className = 'assignment-main';
      var id = document.createElement('span'); id.className = 'assignment-id'; id.textContent = (ai + 1) + '. ' + a.id;
      var sub = document.createElement('span'); sub.className = 'assignment-sub'; sub.textContent = a.speaker + ' — ' + (a.text && a.text.trim() ? a.text : (a.nonverbal || 'Nonverbal'));
      main.appendChild(id); main.appendChild(sub);
      var badge = document.createElement('span'); badge.className = 'badge ' + badgeClass(a.id); badge.textContent = statusBadgeText(a.id);
      b.appendChild(main); b.appendChild(badge);
      b.addEventListener('click', function () { H.selectAssignment(a.id); });
      list.appendChild(b);
    });
  }

  function renderSceneSelect() {
    var scenes = state.pkg.manifest.scenes;
    var sel = $('sceneSelect');
    sel.textContent = '';
    scenes.forEach(function (s, i) {
      var o = document.createElement('option'); o.value = s.id; o.textContent = (i + 1) + '. ' + s.title; sel.appendChild(o);
    });
    sel.value = state.sceneId || scenes[0].id;
    sel.disabled = !canNavigate();
  }

  function renderCues(ref) {
    var wrap = $('cueList'); wrap.textContent = '';
    var cues = Array.isArray(ref.assignment.cues) ? ref.assignment.cues : [];
    if (!cues.length) {
      var empty = document.createElement('div'); empty.className = 'cue-empty';
      empty.textContent = 'No preceding NPC audio cue. This assignment has no prerecorded dialogue. Tap START RECORDING when you are ready to perform.';
      wrap.appendChild(empty);
      return;
    }
    cues.forEach(function (cue, i) {
      var card = document.createElement('div'); card.className = 'cue-card';
      var top = document.createElement('div'); top.className = 'cue-card-top';
      var sp = document.createElement('div'); sp.className = 'cue-speaker'; sp.textContent = cue.speaker;
      var idx = document.createElement('div'); idx.className = 'cue-index'; idx.textContent = 'CUE ' + (i + 1) + ' OF ' + cues.length;
      top.appendChild(sp); top.appendChild(idx); card.appendChild(top);
      var tx = document.createElement('div'); tx.className = 'cue-text'; tx.textContent = cue.text; card.appendChild(tx);
      wrap.appendChild(card);
      if (i < cues.length - 1 && cue.pauseAfterMs > 0) {
        var p = document.createElement('div'); p.className = 'cue-pause'; p.textContent = 'PAUSE BETWEEN CUES: ' + (cue.pauseAfterMs / 1000).toFixed(2) + ' s';
        wrap.appendChild(p);
      }
    });
  }

  function renderScript(ref) {
    var a = ref.assignment;
    $('recordSpeaker').textContent = a.speaker;
    var text = typeof a.text === 'string' ? a.text : '';
    var nonverbal = typeof a.nonverbal === 'string' ? a.nonverbal : '';
    var hasText = text.trim().length > 0;
    var hasNonverbal = nonverbal.trim().length > 0;
    if (hasText) {
      $('nonverbalLabel').hidden = true;
      $('scriptText').textContent = text;
      $('nonverbalBlock').hidden = !hasNonverbal;
      $('nonverbalText').textContent = hasNonverbal ? nonverbal : '';
    } else {
      $('nonverbalLabel').hidden = false;
      $('nonverbalLabel').textContent = 'NONVERBAL PERFORMANCE';
      $('scriptText').textContent = nonverbal;
      $('nonverbalBlock').hidden = true;
      $('nonverbalText').textContent = '';
    }
    var direction = typeof a.direction === 'string' ? a.direction : '';
    $('directionBlock').hidden = direction.trim().length === 0;
    $('directionText').textContent = direction;
    var context = typeof a.context === 'string' ? a.context : '';
    $('contextBlock').hidden = context.trim().length === 0;
    $('contextText').textContent = context;
  }

  function renderAssignmentHeader(ref) {
    var flat = flatten();
    var scene = ref.scene;
    var sceneTotal = flat.filter(function (x) { return x.scene.id === scene.id; }).length;
    var sceneDone = flat.filter(function (x) { return x.scene.id === scene.id && state.accepted.has(x.assignment.id); }).length;
    $('sceneLabel').textContent = 'SCENE ' + (ref.sceneIndex + 1) + ' OF ' + state.pkg.manifest.scenes.length + ' · ' + scene.title;
    $('assignmentCounter').textContent = 'ASSIGNMENT ' + (ref.globalIndex + 1) + ' OF ' + flat.length + ' · ' + sceneDone + '/' + sceneTotal + ' ACCEPTED IN THIS SCENE';
    $('currentProjectLine').textContent = (state.pkg.project || '') + ' · ' + (state.pkg.title || '') + ' · rev ' + state.pkg.revision;
  }

  function refreshTakePlayer() {
    if (!state.pkg || !state.assignmentId) return;
    var pending = getPending(state.assignmentId);
    var accepted = state.accepted.get(state.assignmentId);
    var active = pending || accepted;
    var key = pending ? 'p:' + pending.uid : (accepted ? 'a:' + accepted.assignmentId + ':' + accepted.acceptedAt : '');
    var audio = $('takePlayer');
    if (state.playerKey !== key) {
      state.playerKey = key;
      try { audio.pause(); } catch (e) {}
      revokePlayerUrl();
      if (active && active.blob) {
        state.playerUrl = URL.createObjectURL(active.blob);
        audio.src = state.playerUrl;
        audio.hidden = false;
        try { audio.load(); } catch (e) {}
      } else {
        audio.removeAttribute('src');
        audio.hidden = true;
        try { audio.load(); } catch (e) {}
      }
    }
    $('takePlayerEmpty').hidden = !!active;
    var info = $('takeInfo');
    if (pending && accepted) {
      info.textContent = 'New take ready for review · ' + formatDuration(pending.durationSeconds) + ' · ' + pending.mime + ' (.' + pending.ext + ') · ' + pending.sampleRate + ' Hz · Accepted take is preserved until you accept the new one.';
    } else if (pending) {
      info.textContent = 'New take ready for review · ' + formatDuration(pending.durationSeconds) + ' · ' + pending.mime + ' (.' + pending.ext + ') · ' + pending.sampleRate + ' Hz' + (pending.interrupted ? ' · interrupted' : '');
    } else if (accepted) {
      info.textContent = 'Accepted take · ' + formatDuration(accepted.durationSeconds) + ' · ' + accepted.mime + ' (.' + accepted.ext + ') · accepted ' + formatDate(accepted.acceptedAt) + ' · revision ' + accepted.recordedRevision;
    } else {
      info.textContent = 'No take recorded for this assignment yet.';
    }
    var note = $('acceptedNote');
    if (pending && accepted) {
      note.hidden = false; note.textContent = 'Accepted take preserved. It will be replaced only if you accept the new take.';
    } else if (accepted && !pending) {
      note.hidden = false; note.textContent = 'Accepted and saved locally. Use RETAKE to record a replacement; the accepted take stays until you accept the replacement.';
    } else {
      note.hidden = true; note.textContent = '';
    }
  }

  function syncControlStates() {
    if (!$('playCueRecordBtn')) return;
    var ref = findRef(state.assignmentId);
    var hasAssignment = !!ref;
    var hasCues = !!(ref && Array.isArray(ref.assignment.cues) && ref.assignment.cues.length);
    var pending = hasAssignment ? getPending(state.assignmentId) : null;
    var accepted = hasAssignment ? state.accepted.get(state.assignmentId) : null;
    var locked = isOperationLocked();
    var recordingActive = state.phase === 'recording' && !state.busy;

    $('playCueRecordBtn').textContent = hasCues ? 'PLAY CUE & RECORD' : 'START RECORDING';
    $('playCueRecordBtn').disabled = !canStartTake();
    $('stopRecordBtn').disabled = !recordingActive;
    $('playCueOnlyBtn').hidden = !hasCues;
    $('playCueOnlyBtn').disabled = !hasAssignment || !hasCues || locked;
    $('reviewTakeBtn').disabled = !hasAssignment || !(pending || accepted) || locked;
    $('retakeBtn').disabled = !hasAssignment || !(pending || accepted) || locked;
    $('acceptNextBtn').disabled = !hasAssignment || !pending || locked;

    var flat = flatten();
    var idx = flat.findIndex(function (x) { return x.assignment.id === state.assignmentId; });
    $('prevBtn').disabled = locked || idx <= 0;
    $('nextBtn').disabled = locked || idx < 0 || idx >= flat.length - 1;
    $('sceneSelectBtn').disabled = locked;
    $('resumeNextBtn').disabled = !canNavigate() || flat.every(function (x) { return state.accepted.has(x.assignment.id); });
    $('sceneSelect').disabled = !canNavigate();
    Array.prototype.forEach.call(document.querySelectorAll('.scene-btn, .assignment-btn'), function (b) { b.disabled = !canNavigate(); });
    $('importBtn').disabled = locked;
    $('testBtn').disabled = state.busy || state.cueOnly || state.phase === 'preparing' || state.phase === 'playing' || state.phase === 'recording';
    var sel = $('packageSelect');
    if (state.packages.length < 2) sel.disabled = true; else sel.disabled = locked;
    $('exportBtn').disabled = locked || !state.pkg || state.accepted.size === 0;
  }

  function renderAll() {
    renderHeader();
    if (!state.pkg) {
      $('emptyState').hidden = false;
      $('workspace').hidden = true;
      return;
    }
    $('emptyState').hidden = true;
    $('workspace').hidden = false;
    var ref = findRef(state.assignmentId);
    if (!ref) {
      var flat = flatten();
      if (flat.length) { state.sceneId = flat[0].scene.id; state.assignmentId = flat[0].assignment.id; ref = flat[0]; }
    }
    renderPackageSummary();
    renderScenes();
    if (!ref) return;
    renderSceneSelect();
    renderAssignmentHeader(ref);
    renderCues(ref);
    renderScript(ref);
    refreshTakePlayer();
    renderStatus();
    renderMessage();
    syncControlStates();
    if (state.lastRenderedAssignment !== state.assignmentId) {
      state.lastRenderedAssignment = state.assignmentId;
      var rs = $('recordingScroll'); if (rs) rs.scrollTop = 0;
    }
  }


  H.renderHeader = renderHeader;
  H.renderPackageSummary = renderPackageSummary;
  H.statusBadgeText = statusBadgeText;
  H.badgeClass = badgeClass;
  H.renderScenes = renderScenes;
  H.renderSceneSelect = renderSceneSelect;
  H.renderCues = renderCues;
  H.renderScript = renderScript;
  H.renderAssignmentHeader = renderAssignmentHeader;
  H.refreshTakePlayer = refreshTakePlayer;
  H.syncControlStates = syncControlStates;
  H.renderAll = renderAll;
})(window.BBApp = window.BBApp || {});
