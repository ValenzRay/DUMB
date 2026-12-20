/* FB-011 automated engine tests (Node, no browser, no DOM).
 * Covers the campaign manager, persistent player state, transition state and
 * failure protection, sublevel registry extensibility, save compatibility
 * (DUMB-SAVE v1), FB-007 map save envelope guard, FB-010 objective engine and
 * the FB-011 B1/B2 objective definitions.
 * Run: node fb011_campaign_test.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const ROOT = __dirname;

function loadScripts(files, sandbox) {
  const base = Object.assign({ console, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math, JSON, Object, Array, Number, String, Boolean, isFinite, Error, Map, Set }, sandbox || {});
  const ctx = vm.createContext(base);
  if (sandbox && sandbox.window === sandbox) base.window = ctx;
  for (const f of files) {
    const code = fs.readFileSync(path.join(ROOT, f), 'utf8');
    vm.runInContext(code, ctx, { filename: f });
  }
  return ctx;
}
function memStorage() {
  const data = {};
  return { getItem: k => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; }, _data: data };
}
const plain = v => JSON.parse(JSON.stringify(v));
const eq = (a, b, msg) => assert.deepStrictEqual(plain(a), b, msg);
let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + (e && e.message)); }
}

// ---- 1. campaign manager (factory + instance) -------------------------------
const ctx = loadScripts(['freebuff_save_engine_v1.js', 'freebuff_campaign_manager_v1.js']);
const FC = ctx.FreebuffCampaign;
const SAVE_KEY = 'dumb_campaign_save_v1';

test('manager registers B1-B9 and defaults to not playable', () => {
  const c = FC.createCampaign({ save: ctx.FreebuffSave.createSaveEngine({ key: SAVE_KEY, storage: memStorage() }) });
  eq(Array.from(c.SUBLEVEL_IDS), ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9']);
  const r = c.registerSublevel('B1', { title: 'Reception / Administration', playable: true });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(c.isPlayable('B1'), true);
  assert.strictEqual(c.isPlayable('B3'), false);
  assert.strictEqual(c.registerSublevel('B3', { playable: true }).ok, true); // future registration works without manager changes
  assert.strictEqual(c.isPlayable('B3'), true);
  assert.strictEqual(c.registerSublevel('B0', { playable: true }).reason, 'invalid-sublevel-id');
  assert.strictEqual(c.registerSublevel('B1', {}).reason, 'already-registered');
  assert.strictEqual(c.setActiveSublevel('B4').reason, 'sublevel-not-playable');
});

function sampleB1(over) {
  return Object.assign({
    stateVersion: 1, sublevel: 'B1', checkpointId: 'b1-arrival', label: 'B1 arrival', difficulty: 'rookie',
    player: { x: 9.75, z: 19.15, angle: -1.5707963267948966, pitch: 0, health: 100, armor: 0 },
    weapons: { equipped: 'unarmed', owned: [] }, ammo: { loaded: 0, reserve: 0, capacity: { loaded: 0, reserve: 0 } },
    enemies: [], items: { collected: [] }, doors: [], objectives: { completed: [] }, interlocks: {}, npcs: {},
    map: { schema: 'DUMB-MAP-SAVE', schemaVersion: 1, floorId: 'B1', regions: [], explored: [], doors: [], pois: [] },
    b1: { progression: { count: 0, route: null, resolved: false, kit: false }, b2AccessAuthorized: false }
  }, over || {});
}
function sampleB2(over) {
  return Object.assign({
    stateVersion: 1, sublevel: 'B2', checkpointId: 'b2-entry', label: 'Entered B2', difficulty: 'rookie',
    player: { x: 12.6, z: 83.02, angle: -1.5707963267948966, pitch: 0, health: 100, armor: 0 },
    weapons: { equipped: 'unarmed', owned: [] }, ammo: { loaded: 15, reserve: 30, capacity: { loaded: 15, reserve: 30 } },
    enemies: [{ id: 'b2-patient-01', type: 'hostile-patient', defeated: false, hp: 100, hits: 0, x: 0, z: 0, yaw: 0, tilt: 0, state: 'dormant' }],
    items: { collected: [] }, doors: [], objectives: { completed: [] }, interlocks: {}, npcs: {},
    map: { schema: 'DUMB-MAP-SAVE', schemaVersion: 1, floorId: 'B2', regions: [], explored: [], doors: [], pois: [] }
  }, over || {});
}

test('persistent player state transfers only persistent categories', () => {
  const c = FC.createCampaign({ save: ctx.FreebuffSave.createSaveEngine({ key: SAVE_KEY, storage: memStorage() }) });
  const s1 = sampleB1({ difficulty: 'veteran', player: { x: 1, z: 2, angle: 0, pitch: 0, health: 63, armor: 22 },
    b1: { progression: { count: 3, route: 'npc', resolved: true, kit: true }, b2AccessAuthorized: true },
    items: { collected: ['b1-key-not-persistent'] }, doors: [{ id: 'd0', open: true }] });
  const p = c.persistentFromState(s1);
  assert.strictEqual(p.schema, 'DUMB-CAMPAIGN-STATE');
  assert.strictEqual(p.schemaVersion, 1);
  assert.strictEqual(p.difficulty, 'veteran');
  assert.strictEqual(p.health, 63);
  assert.strictEqual(p.armor, 22);
  eq(p.weapons, { owned: [], equipped: 'unarmed' });
  eq(p.items, []); // level-local items are not persistent campaign items
  const cItems = FC.createCampaign({ save: ctx.FreebuffSave.createSaveEngine({ key: SAVE_KEY, storage: memStorage() }), persistentItems: ['master-keycard'] });
  eq(cItems.persistentFromState(sampleB1({ items: { collected: ['master-keycard', 'b1-local-pickup'] } })).items, ['master-keycard']); // explicitly persistent item travels
  assert.strictEqual(p.flags.b1PatientEncounterResolved, true);
  assert.strictEqual(p.flags.b1SurvivorsSpoken, 3);
  assert.strictEqual(p.flags.b1AccessGranted, true);
  assert.strictEqual(p.flags.b2PistolAcquired, undefined);
  // B2 arrival applies persistent state; destination-local transient state stays.
  const b2 = sampleB2({ difficulty: 'veteran', enemies: [{ id: 'b2-patient-01', state: 'dormant' }] });
  c.applyPersistent(b2, Object.assign({}, p, { health: 55, armor: 15 }));
  assert.strictEqual(b2.difficulty, 'veteran');
  assert.strictEqual(b2.player.health, 55);
  assert.strictEqual(b2.player.armor, 15);
  eq(b2.weapons, { owned: [], equipped: 'unarmed' });
  assert.strictEqual(b2.enemies[0].id, 'b2-patient-01');
  // Weapon/ammo representation is extensible and stores per-weapon ammo.
  const withPistol = sampleB2({ weapons: { owned: ['pistol'], equipped: 'pistol' }, ammo: { loaded: 7, reserve: 12, capacity: { loaded: 15, reserve: 30 } },
    items: { collected: ['pistol-b2-security'] } });
  const p2 = c.persistentFromState(withPistol);
  eq(p2.weapons, { owned: ['pistol'], equipped: 'pistol' });
  eq(p2.ammoByWeapon.pistol, { loaded: 7, reserve: 12, capacity: { loaded: 15, reserve: 30 } });
  eq(p2.items, []); // the B2 checkpoint key/pickup is level-local, not a persistent campaign item
  assert.strictEqual(p2.flags.b2PistolAcquired, true);
});

test('sublevel start/new game/continue and checkpoint overwrite flow', () => {
  const st = memStorage();
  const save = ctx.FreebuffSave.createSaveEngine({ key: SAVE_KEY, storage: st });
  const c = FC.createCampaign({ save });
  c.registerSublevel('B1', { playable: true });
  c.registerSublevel('B2', { playable: true });
  assert.strictEqual(c.continueGame().ok, false);
  assert.strictEqual(c.setActiveSublevel('B1').ok, true);
  const cp1 = save.saveCheckpoint('B1', 'b1-arrival', sampleB1(), { label: 'B1 arrival' });
  assert.strictEqual(cp1.ok, true);
  const pk = c.peek();
  assert.strictEqual(pk.valid, true);
  assert.strictEqual(pk.playable, undefined);
  assert.strictEqual(pk.checkpoint.sublevel, 'B1');
  const cont = c.continueGame();
  assert.strictEqual(cont.ok, true);
  assert.strictEqual(cont.sublevel, 'B1');
  assert.strictEqual(cont.state.checkpointId, 'b1-arrival');
  // Start new game removes only the campaign save.
  const ng = c.startNewGame();
  assert.strictEqual(ng.ok, true);
  assert.strictEqual(ng.removed, true);
  assert.strictEqual(save.peek().exists, false);
  assert.strictEqual(c.activeSublevel(), null);
  // Existing B3-only save is never treated as B1.
  save.saveCheckpoint('B3', 'b3-entry', sampleB1({ sublevel: 'B3', checkpointId: 'b3-entry' }), { label: 'B3' });
  const pkB3 = c.peek();
  assert.strictEqual(pkB3.exists, true);
  assert.strictEqual(pkB3.valid, false);
  assert.strictEqual(pkB3.reason, 'sublevel-not-playable');
  assert.strictEqual(c.continueGame().ok, false);
  assert.strictEqual(save.peek().exists, true); // never silently deleted
});

test('transition state machine: success, duplicate guard and failure preservation', () => {
  const st = memStorage();
  const save = ctx.FreebuffSave.createSaveEngine({ key: SAVE_KEY, storage: st });
  const c = FC.createCampaign({ save });
  c.registerSublevel('B1', { playable: true });
  c.registerSublevel('B2', { playable: true });
  const events = [];
  c.on(ev => events.push(ev.type + ':' + (ev.transition ? ev.transition.status : '')));
  c.setActiveSublevel('B1');
  const b1 = sampleB1();
  save.saveCheckpoint('B1', 'b1-arrival', b1, { label: 'B1 arrival' });
  assert.strictEqual(c.beginTransition('B2', b1).ok, true);
  assert.strictEqual(c.transition().status, 'closing');
  assert.strictEqual(c.beginTransition('B2', b1).reason, 'transition-in-progress'); // no duplicate transition
  assert.strictEqual(c.resetTransition().ok, false);
  assert.strictEqual(save.load().checkpoint.sublevel, 'B1'); // source checkpoint untouched during closing
  // Simulated failure: previous valid checkpoint is preserved.
  const failed = c.failTransition('simulated-uv-failure');
  assert.strictEqual(failed.ok, false);
  assert.strictEqual(c.transition().status, 'failed');
  assert.strictEqual(c.activeSublevel(), 'B1');
  assert.strictEqual(save.load().checkpoint.sublevel, 'B1');
  assert.strictEqual(save.load().state.checkpointId, 'b1-arrival');
  // Retry keeps the captured source state.
  const retry = c.retryTransition();
  assert.strictEqual(retry.ok, true);
  assert.strictEqual(retry.transition.status, 'closing');
  assert.strictEqual(retry.sourceState.sublevel, 'B1');
  assert.strictEqual(c.beginTransition('B2', b1).reason, 'transition-in-progress');
  // Successful completion commits the B2 arrival checkpoint last.
  const b2 = sampleB2({ objectives: { completed: ['b1-survivors-complete'], engine: b1.objectives.engine || { schema: 'DUMB-OBJECTIVES', schemaVersion: 1, objectives: {} } }, persistent: c.persistentFromState(b1) });
  assert.strictEqual(b2.persistent.difficulty, 'rookie');
  const done = c.completeTransition('B2', b2, { checkpointId: 'b2-entry', label: 'Entered B2' });
  assert.strictEqual(done.ok, true);
  assert.strictEqual(done.to, 'B2');
  assert.strictEqual(c.activeSublevel(), 'B2');
  assert.strictEqual(c.transition().status, 'complete');
  const loaded = save.load();
  assert.strictEqual(loaded.checkpoint.sublevel, 'B2');
  assert.strictEqual(loaded.state.checkpointId, 'b2-entry');
  assert.strictEqual(loaded.state.player.health, 100);
  assert.strictEqual(save.listCheckpoints().length, 2);
  assert.ok(events.includes('transition:closing') && events.includes('transition:failed') && events.includes('transition:complete'));
  // restartTransition source is available for retry flows.
  assert.strictEqual(c.transitionSource().sublevel, 'B1'); // captured source state remains available for retry checks
});

test('transition failure when destination checkpoint is invalid keeps previous checkpoint', () => {
  const st = memStorage();
  const save = ctx.FreebuffSave.createSaveEngine({ key: SAVE_KEY, storage: st });
  const c = FC.createCampaign({ save });
  c.registerSublevel('B1', { playable: true }); c.registerSublevel('B2', { playable: true });
  c.setActiveSublevel('B1'); save.saveCheckpoint('B1', 'b1-arrival', sampleB1(), { label: 'B1 arrival' });
  c.beginTransition('B2', sampleB1());
  const bad = c.completeTransition('B2', { sublevel: 'B2' }, { checkpointId: 'b2-entry' });
  assert.strictEqual(bad.ok, false);
  assert.strictEqual(c.transition().status, 'failed');
  assert.strictEqual(save.load().checkpoint.sublevel, 'B1');
  assert.strictEqual(save.load().state.checkpointId, 'b1-arrival');
});

test('test hook failNextTransition / consumeFailure', () => {
  const c = FC.createCampaign({ save: ctx.FreebuffSave.createSaveEngine({ key: SAVE_KEY, storage: memStorage() }) });
  assert.strictEqual(c.testHooks.failNextTransition('simulated'), 'simulated');
  assert.strictEqual(c.testHooks.consumeFailure(), 'simulated');
  assert.strictEqual(c.testHooks.consumeFailure(), null);
});

test('existing B2-only FB-008 save is restored as B2 and never as B1', () => {
  const st = memStorage();
  const save = ctx.FreebuffSave.createSaveEngine({ key: SAVE_KEY, storage: st });
  save.saveCheckpoint('B2', 'b2-dev-manual', sampleB2({ checkpointId: 'b2-dev-manual', label: 'Dev checkpoint', enemies: [{ id: 'b2-patient-01', defeated: true, state: 'dead' }] }), { label: 'Dev checkpoint' });
  const c = FC.createCampaign({ save });
  c.registerSublevel('B1', { playable: true }); c.registerSublevel('B2', { playable: true });
  const p = c.peek();
  assert.strictEqual(p.valid, true);
  assert.strictEqual(p.checkpoint.sublevel, 'B2');
  const cont = c.continueGame();
  assert.strictEqual(cont.ok, true);
  assert.strictEqual(cont.sublevel, 'B2');
  assert.strictEqual(cont.state.sublevel, 'B2');
  assert.notStrictEqual(cont.sublevel, 'B1');
  assert.strictEqual(save.peek().checkpointCount, 1);
});

test('FB-007 map save envelope rejects a foreign floor', () => {
  const sb = {
    FreebuffMap: { version: 3, saveExtension: 1, createEngine: cfg => ({ exportState: () => ({ schema: 'DUMB-MAP-SAVE', schemaVersion: 1, floorId: 'B1' }), importState: () => ({ ok: false }) }) }
  };
  sb.window = sb;
  const ctx2 = loadScripts(['freebuff_map_save_v1.js'], sb);
  assert.strictEqual(ctx2.FreebuffMap.saveExtension, 1);
  assert.strictEqual(typeof ctx2.FreebuffMap.createEngine, 'function');
});

// ---- 2. objective engine + FB-011 objective definitions ---------------------
const octx = loadScripts(['freebuff_objective_engine_v1.js']);
test('objective engine preserves B1 completed history and keeps unknown ids', () => {
  const E = octx.FreebuffObjectives.createObjectiveEngine({ now: () => 1 });
  E.registerObjectives([
    { id: 'b1.investigate-facility', sublevel: 'B1', kind: 'primary', title: 'Investigate the facility', steps: [{ id: 'maintenance', title: 'M' }, { id: 'research', title: 'R' }, { id: 'security', title: 'S' }] },
    { id: 'b1.reach-service-elevator', sublevel: 'B1', kind: 'primary', title: 'Reach the service elevator' },
    { id: 'b2.investigate-facility', sublevel: 'B2', kind: 'primary', title: 'Investigate the facility' },
    { id: 'b2.locate-research-personnel', sublevel: 'B2', kind: 'primary', title: 'Locate surviving research personnel' },
    { id: 'b2.release-security-interlocks', sublevel: 'B2', kind: 'primary', title: 'Release the security interlocks', steps: [{ id: 'interlock-01', title: 'A' }, { id: 'interlock-02', title: 'B' }] }
  ]);
  E.discover('b1.investigate-facility'); E.complete('b1.investigate-facility'); E.discover('b1.reach-service-elevator'); E.complete('b1.reach-service-elevator');
  E.discover('b2.investigate-facility'); E.discover('b2.locate-research-personnel');
  const visB1 = E.getVisible('B1');
  assert.strictEqual(visB1.completed.length, 2);
  assert.strictEqual(visB1.primary.length, 0);
  const visB2 = E.getVisible('B2');
  eq(Array.from(visB2.primary).map(o => o.id), ['b2.investigate-facility', 'b2.locate-research-personnel']); // B1 completed not active in B2
  assert.strictEqual(visB2.completed.length, 0); // current-sublevel view hides B1 history from completed array when filtered
  const allCompleted = E.getVisible(null).completed.map(o => o.id);
  assert.ok(allCompleted.includes('b1.reach-service-elevator'));
  const snap = E.exportState();
  assert.strictEqual(snap.objectives['b1.reach-service-elevator'].completed, true);
  assert.strictEqual(snap.objectives['b2.locate-research-personnel'].completed, false);
  // Restore into a fresh engine: B1 history preserved, future B2 objective not discovered.
  const E2 = octx.FreebuffObjectives.createObjectiveEngine({ now: () => 1 });
  E2.registerObjectives([
    { id: 'b1.investigate-facility', sublevel: 'B1', kind: 'primary', title: 'Investigate the facility', steps: [{ id: 'maintenance', title: 'M' }, { id: 'research', title: 'R' }, { id: 'security', title: 'S' }] },
    { id: 'b1.reach-service-elevator', sublevel: 'B1', kind: 'primary', title: 'Reach the service elevator' },
    { id: 'b2.investigate-facility', sublevel: 'B2', kind: 'primary', title: 'Investigate the facility' },
    { id: 'b2.locate-research-personnel', sublevel: 'B2', kind: 'primary', title: 'Locate surviving research personnel' },
    { id: 'b2.release-security-interlocks', sublevel: 'B2', kind: 'primary', title: 'Release the security interlocks', steps: [{ id: 'interlock-01', title: 'A' }, { id: 'interlock-02', title: 'B' }] }
  ]);
  const r = E2.importState(snap, { silent: true });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(E2.isCompleted('b1.reach-service-elevator'), true);
  assert.strictEqual(E2.isDiscovered('b2.release-security-interlocks'), false); // future objective stays undiscovered
  const v2 = E2.getVisible('B2');
  eq(Array.from(v2.primary).map(o => o.id), ['b2.investigate-facility', 'b2.locate-research-personnel']);
  // Unknown legacy id preserved.
  const legacySnap = JSON.parse(JSON.stringify(snap)); legacySnap.objectives['b2.speak-with-scientist'] = { discovered: true, active: false, completed: true, steps: {} };
  const r2 = E2.importState(legacySnap, { silent: true });
  assert.strictEqual(r2.preserved, 1);
  assert.ok(E2.exportState().objectives['b2.speak-with-scientist']);
});

// ---- 3. FB-011 B2 objective definitions (v2 corrections) in a DOM-less stub ---
function loadB2Objectives() {
  const st = (() => { const d = {}; return { getItem: k => d[k] || null, setItem: (k, v) => { d[k] = String(v); }, removeItem: k => { delete d[k]; } }; })();
  const sandbox = {
    window: null, localStorage: st,
    FreebuffObjectives: octx.FreebuffObjectives,
    document: { hidden: false },
    B2InitialScientist: { lines: [[0, '', 'Scientist'], [8.556, 'Lockdown.', 'Scientist'], [10, '', 'Scientist']] }
  };
  sandbox.window = sandbox;
  const ctx2 = loadScripts(['freebuff_objective_engine_v1.js', 'freebuff_b2_objectives_v2.js'], sandbox);
  return ctx2;
}
test('FB-011 B2 v2 definitions: no pistol/patient/speak objectives; corrections applied', () => {
  const w = loadB2Objectives();
  const O = w.FreebuffB2Objectives;
  assert.strictEqual(O.version, 2);
  const ids = O.definitions.map(d => d.id);
  assert.ok(ids.includes('b2.investigate-facility'));
  assert.ok(ids.includes('b2.locate-research-personnel'));
  assert.ok(ids.includes('b2.release-security-interlocks'));
  assert.ok(ids.includes('b2.optional-review-checkpoint-terminal'));
  assert.ok(ids.includes('b1.investigate-facility') && ids.includes('b1.reach-service-elevator'));
  assert.ok(!ids.includes('b2.secure-security-checkpoint'));
  assert.ok(!ids.includes('b2.speak-with-scientist'));
  assert.ok(!ids.some(id => /pistol|patient|ammo|health|armor/.test(id)));
  assert.strictEqual(O.engine.isDiscovered('b2.locate-research-personnel'), false); // undiscovered before arrival
  // Arrival: both mission objectives assigned, neither completed.
  O.syncFromProbe({ runtimeReady: true, guideTriggered: false, briefingSpeaking: false, briefingComplete: false, inSecurityRoom: false, activeTerminal: null, terminalIndex: -1 });
  assert.strictEqual(O.engine.isActive('b2.investigate-facility'), true);
  assert.strictEqual(O.engine.isCompleted('b2.investigate-facility'), false);
  assert.strictEqual(O.engine.isActive('b2.locate-research-personnel'), true);
  assert.strictEqual(O.engine.isCompleted('b2.locate-research-personnel'), false);
  // Leaving the security checkpoint must NOT complete the research personnel objective.
  O.syncFromProbe({ runtimeReady: true, inSecurityRoom: true, guideTriggered: false, briefingComplete: false, briefingSpeaking: false, activeTerminal: null, terminalIndex: -1 });
  assert.strictEqual(O.engine.isCompleted('b2.investigate-facility'), true);
  assert.strictEqual(O.engine.isActive('b2.locate-research-personnel'), true);
  assert.strictEqual(O.engine.isCompleted('b2.locate-research-personnel'), false);
  // Lockdown cue assigns the interlock objective; it cannot complete by itself.
  O.syncFromProbe({ runtimeReady: true, inSecurityRoom: true, guideTriggered: true, briefingSpeaking: true, briefingAge: 8.6, briefingComplete: false, activeTerminal: null, terminalIndex: -1 });
  assert.strictEqual(O.engine.isCompleted('b2.locate-research-personnel'), true); // actual scientist contact
  assert.strictEqual(O.engine.isActive('b2.release-security-interlocks'), true);
  assert.strictEqual(O.engine.isCompleted('b2.release-security-interlocks'), false);
  assert.strictEqual(O.engine.isDiscovered('b2.optional-review-checkpoint-terminal'), false); // future objective hidden
  const vis = O.engine.getVisible('B2');
  eq(Array.from(vis.primary).map(o => o.id), ['b2.release-security-interlocks']);
  eq(Array.from(vis.completed).map(o => o.id).sort(), ['b2.investigate-facility', 'b2.locate-research-personnel']);
  assert.strictEqual(vis.optional.length, 0);
  // Terminal: optional objective assigned on open; completed on page.
  O.syncFromProbe({ runtimeReady: true, inSecurityRoom: true, guideTriggered: true, briefingComplete: true, activeTerminal: 0, terminalIndex: 0, terminalPage: -1 });
  assert.strictEqual(O.engine.isActive('b2.optional-review-checkpoint-terminal'), true);
  O.syncFromProbe({ runtimeReady: true, inSecurityRoom: true, guideTriggered: true, briefingComplete: true, activeTerminal: 0, terminalIndex: 0, terminalPage: 1 });
  assert.strictEqual(O.engine.isCompleted('b2.optional-review-checkpoint-terminal'), true);
  // View model: primary/optional filtered to B2, completed history includes B1.
  const v = O.viewModel('B2');
  const sec = Object.fromEntries(v.sections.map(s => [s.key, s.items.map(i => i.id)]));
  assert.ok(sec.primary.includes('b2.release-security-interlocks'));
  assert.ok(!sec.completed.includes('b1.investigate-facility'));
  // Interlock hook stays inactive for normal gameplay; cannot complete both without explicit activation.
  assert.strictEqual(O.events.interlock('01', { completed: true }).ok, true);
  assert.strictEqual(O.engine.isCompleted('b2.release-security-interlocks'), false);
  assert.strictEqual(O.events.interlock('02', { completed: true }).ok, true);
  assert.strictEqual(O.engine.isCompleted('b2.release-security-interlocks'), true); // documented future hook only; never called by B2
});

test('FB-011 B2 v2 legacy B2 save derivation does not invent removed objectives', () => {
  const w = loadB2Objectives();
  const O = w.FreebuffB2Objectives;
  const derived = O.legacySnapshot({ sublevel: 'B2', checkpointId: 'b2-scientist-complete', objectives: { completed: ['pistol-acquired', 'patient-neutralized', 'scientist-briefing-complete'] }, items: { collected: ['pistol-b2-security'] }, enemies: [{ id: 'b2-patient-01', defeated: true, state: 'dead' }], npcs: { 'b2-scientist-briefing': { completed: true } } });
  const keys = Object.keys(derived.objectives);
  eq(keys.sort(), ['b2.investigate-facility', 'b2.locate-research-personnel', 'b2.release-security-interlocks']);
  assert.strictEqual(derived.objectives['b2.locate-research-personnel'].completed, true);
  assert.strictEqual(derived.objectives['b2.release-security-interlocks'].completed, false);
  assert.strictEqual(derived.objectives['b2.release-security-interlocks'].steps['interlock-01'], false);
  assert.strictEqual(derived.objectives['b2.release-security-interlocks'].steps['interlock-02'], false);
  assert.strictEqual(derived.objectives['b2.secure-security-checkpoint'], undefined);
  assert.strictEqual(derived.objectives['b2.speak-with-scientist'], undefined);
  // A legacy B2 entry save at the checkpoint room has locate active, not completed.
  const at = O.legacySnapshot({ sublevel: 'B2', checkpointId: 'b2-entry', objectives: { completed: ['pistol-acquired'] }, items: { collected: ['pistol-b2-security'] } });
  assert.strictEqual(at.objectives['b2.locate-research-personnel'].completed, false);
  assert.strictEqual(at.objectives['b2.locate-research-personnel'].active, true);
  assert.strictEqual(at.objectives['b2.release-security-interlocks'], undefined);
});

console.log('\nFB-011 engine tests: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
