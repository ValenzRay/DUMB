/* FB-010 isolated automated tests (development only; NOT part of the public playtest).
 * Run with:  node fb010_objective_engine_test.js
 *
 * Covers the reusable objective engine (freebuff_objective_engine_v1.js)
 * independent of B2, and the B2 objective adapter (freebuff_b2_objectives_v1.js)
 * in a sandboxed fake window (vm) with staged gameplay probes. No browser, no
 * network, no save files.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const FO = require('./freebuff_objective_engine_v1.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS  ' + name); }
  catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + (e && e.message ? e.message : e) + '\n      ' + String(e && e.stack || '').split('\n').filter(l => l.indexOf('fb010_objective_engine_test.js') >= 0).slice(0, 2).join('\n      ')); }
}
function fresh() { return FO.createObjectiveEngine({ now: () => 1000 }); }
function J(x) { return JSON.parse(JSON.stringify(x)); }
function defs() {
  return [
    { id: 't1.alpha', sublevel: 'T1', kind: 'primary', title: 'Alpha', description: 'First' },
    { id: 't1.steps', sublevel: 'T1', kind: 'primary', title: 'Two steps', steps: [{ id: 'a', title: 'Step A' }, { id: 'b', title: 'Step B' }] },
    { id: 't1.dependent', sublevel: 'T1', kind: 'primary', title: 'Dependent', prerequisites: ['t1.alpha'] },
    { id: 't1.opt', sublevel: 'T1', kind: 'optional', title: 'Optional thing' },
    { id: 't2.future', sublevel: 'T2', kind: 'primary', title: 'Future level thing' }
  ];
}

// ---------------------------------------------------------------------------
// 1. Reusable objective engine
// ---------------------------------------------------------------------------
test('engine: invalid definitions are rejected (id prefix, duplicate step, self prerequisite)', () => {
  const e = fresh();
  assert.throws(() => e.registerObjective({ id: 'other.id', sublevel: 'T1', title: 'x' }), /must start with/);
  assert.throws(() => e.registerObjective({ id: 't1.x', sublevel: 'T1', title: 'x', steps: [{ id: 's' }, { id: 's' }] }), /duplicate step/);
  assert.throws(() => e.registerObjective({ id: 't1.x', sublevel: 'T1', title: 'x', prerequisites: ['t1.x'] }), /cannot require itself/);
  assert.throws(() => e.registerObjective({ id: 't1.x', sublevel: 'T1', title: 'x', kind: 'bonus' }), /primary or optional/);
});

test('engine: registration is idempotent and conflicting re-registration throws', () => {
  const e = fresh();
  const r1 = e.registerObjective({ id: 't1.a', sublevel: 'T1', title: 'A' });
  const r2 = e.registerObjective({ id: 't1.a', sublevel: 'T1', title: 'A' });
  assert.ok(r1.ok && r2.already === true);
  assert.throws(() => e.registerObjective({ id: 't1.a', sublevel: 'T1', title: 'Changed' }), /different definition/);
});

test('engine: undiscovered objectives stay hidden; discover notifies once; repeat is safe', () => {
  const e = fresh(); e.registerObjectives(defs());
  const notes = []; e.onNotification(n => notes.push(n));
  assert.deepStrictEqual(e.getVisible('T1').primary, []);
  assert.strictEqual(e.isDiscovered('t1.alpha'), false);
  const d1 = e.discover('t1.alpha'), d2 = e.discover('t1.alpha');
  assert.strictEqual(d1.changed, true); assert.strictEqual(d1.active, true);
  assert.strictEqual(d2.changed, false); assert.strictEqual(d2.reason, 'already-discovered');
  assert.deepStrictEqual(notes.map(n => n.category + ':' + n.objectiveId), ['NEW OBJECTIVE:t1.alpha']);
  assert.strictEqual(e.getVisible('T1').primary.length, 1);
  assert.strictEqual(e.getVisible('T1').primary[0].description, 'First');
  assert.strictEqual(e.getVisible('T2').primary.length, 0);
});

test('engine: completing does not require the screen; repeat complete is silent and safe', () => {
  const e = fresh(); e.registerObjectives(defs());
  const notes = []; e.onNotification(n => notes.push(n));
  e.discover('t1.alpha');
  const c1 = e.complete('t1.alpha'), c2 = e.complete('t1.alpha');
  assert.strictEqual(c1.changed, true); assert.strictEqual(c2.changed, false);
  assert.strictEqual(notes.length, 2);
  assert.strictEqual(notes[1].category, 'OBJECTIVE COMPLETE');
  assert.strictEqual(e.getVisible('T1').completed.length, 1);
  assert.strictEqual(e.getVisible('T1').primary.length, 0);
  assert.strictEqual(e.complete('t1.alpha').reason, 'already-completed');
});

test('engine: prerequisite objective is hidden while pending, activates after prerequisite, completion toast comes first', () => {
  const e = fresh(); e.registerObjectives(defs());
  const notes = []; e.onNotification(n => notes.push(n.category + ':' + n.objectiveId));
  const dep = e.discover('t1.dependent');
  assert.strictEqual(dep.changed, true); assert.strictEqual(dep.pendingPrerequisite, true); assert.strictEqual(dep.active, false);
  assert.strictEqual(e.getVisible('T1').primary.length, 0); // pending is not displayed
  assert.deepStrictEqual(notes, []); // no NEW OBJECTIVE before the prerequisite
  assert.strictEqual(e.isPrerequisitesSatisfied('t1.dependent').satisfied, false);
  e.discover('t1.alpha'); notes.length = 0;
  const done = e.complete('t1.alpha');
  assert.deepStrictEqual(done.activatedDependents, ['t1.dependent']);
  assert.deepStrictEqual(notes, ['OBJECTIVE COMPLETE:t1.alpha', 'NEW OBJECTIVE:t1.dependent']);
  assert.strictEqual(e.isActive('t1.dependent'), true);
  assert.strictEqual(e.isPrerequisitesSatisfied('t1.dependent').satisfied, true);
  assert.strictEqual(e.getVisible('T1').primary.length, 1);
});

test('engine: multi-step objective tracks each step independently, in either order, parent only when all required done', () => {
  for (const order of [['a', 'b'], ['b', 'a']]) {
    const e = fresh(); e.registerObjectives(defs());
    const notes = []; e.onNotification(n => notes.push(n.category + ':' + n.objectiveId));
    e.discover('t1.steps'); notes.length = 0;
    const r1 = e.updateSubObjective('t1.steps', order[0], true);
    assert.strictEqual(r1.ok, true); assert.strictEqual(r1.changed, true); assert.strictEqual(r1.completed, false);
    assert.strictEqual(e.isCompleted('t1.steps'), false);
    assert.strictEqual(e.getObjective('t1.steps').steps.find(s => s.id === order[0]).done, true);
    assert.strictEqual(e.getObjective('t1.steps').steps.find(s => s.id === order[1]).done, false);
    const r1b = e.updateSubObjective('t1.steps', order[0], true);
    assert.strictEqual(r1b.changed, false); // repeated step event is safe
    const r2 = e.updateSubObjective('t1.steps', order[1], true);
    assert.strictEqual(r2.changed, true); assert.strictEqual(r2.completed, true);
    assert.strictEqual(e.isCompleted('t1.steps'), true);
    assert.deepStrictEqual(notes, ['OBJECTIVE UPDATED:t1.steps', 'OBJECTIVE COMPLETE:t1.steps']);
    assert.strictEqual(e.updateSubObjective('t1.steps', order[1], true).changed, false);
    assert.strictEqual(notes.length, 2);
  }
  const e2 = fresh(); e2.registerObjectives(defs());
  assert.strictEqual(e2.updateSubObjective('t1.steps', 'a', true).reason, 'not-discovered');
  e2.discover('t1.steps');
  assert.strictEqual(e2.updateSubObjective('t1.steps', 'nope', true).reason, 'unknown-step');
});

test('engine: optional objectives notify with OPTIONAL OBJECTIVE and never block primary progression', () => {
  const e = fresh(); e.registerObjectives(defs());
  const notes = []; e.onNotification(n => notes.push(n));
  e.discover('t1.alpha'); e.complete('t1.alpha');
  e.discover('t1.opt');
  assert.strictEqual(notes[notes.length - 1].category, 'OPTIONAL OBJECTIVE');
  assert.strictEqual(e.getVisible('T1').optional.length, 1);
  e.complete('t1.alpha');
  e.discover('t1.steps'); e.updateSubObjective('t1.steps', 'a', true); e.updateSubObjective('t1.steps', 'b', true);
  assert.strictEqual(e.isCompleted('t1.opt'), false); // ignoring it does not affect mandatory completion
  e.complete('t1.opt');
  assert.strictEqual(e.getVisible('T1').optional.length, 0);
  assert.strictEqual(e.getVisible('T1').completed.length, 3);
});

test('engine: deterministic completion conditions via setCondition/evaluate', () => {
  const e = fresh();
  e.registerObjective({ id: 't1.cond', sublevel: 'T1', title: 'Condition', condition: f => f.value >= 3 });
  e.discover('t1.cond');
  assert.strictEqual(e.evaluate('t1.cond', { value: 2 }).completed, false);
  assert.strictEqual(e.evaluate('t1.cond', { value: 3 }).completed, true);
  assert.strictEqual(e.isCompleted('t1.cond'), true);
});

test('engine: export/import replaces state exactly, is silent, and preserves unregistered future-sublevel entries', () => {
  const e = fresh(); e.registerObjectives(defs());
  const notes = []; e.onNotification(n => notes.push(n));
  e.discover('t1.alpha'); e.complete('t1.alpha');
  e.discover('t1.steps');
  const snap = e.exportState();
  assert.strictEqual(snap.schema, 'DUMB-OBJECTIVES'); assert.strictEqual(snap.schemaVersion, 1);
  e.discover('t1.opt'); e.updateSubObjective('t1.steps', 'a', true); e.discover('t1.dependent');
  assert.strictEqual(e.getVisible('T1').primary.length, 2);
  notes.length = 0;
  const imp = e.importState(snap, { silent: true });
  assert.ok(imp.ok);
  assert.deepStrictEqual(notes, []); // no notifications on restore
  assert.strictEqual(e.isDiscovered('t1.opt'), false); // discovered after the snapshot disappears
  assert.strictEqual(e.isDiscovered('t1.dependent'), false);
  assert.strictEqual(e.getObjective('t1.steps').steps.find(s => s.id === 'a').done, false); // step state reverts
  assert.strictEqual(e.isCompleted('t1.alpha'), true);
  // future sublevel entry survives import and is adopted when that level registers
  const withFuture = { schema: 'DUMB-OBJECTIVES', schemaVersion: 1, objectives: Object.assign({}, snap.objectives, { 't9.old': { discovered: true, active: false, completed: true, steps: { x: true } } }) };
  const e2 = fresh(); e2.registerObjectives(defs().slice(0, 4));
  const imp2 = e2.importState(withFuture, { silent: true });
  assert.strictEqual(imp2.preserved, 1);
  const exp = e2.exportState();
  assert.ok(exp.objectives['t9.old'] && exp.objectives['t9.old'].completed === true);
  e2.registerObjective({ id: 't9.old', sublevel: 'T9', title: 'Old thing', steps: [{ id: 'x', title: 'X' }] });
  assert.strictEqual(e2.isCompleted('t9.old'), true);
  assert.strictEqual(e2.getObjective('t9.old').steps[0].done, true);
  // invalid snapshots are rejected without changing state
  assert.strictEqual(e2.importState({ schema: 'OTHER', objectives: {} }).ok, false);
  assert.strictEqual(e2.importState(null).ok, false);
});

test('engine: reset clears state for a New Game; non-silent import notifies listeners; on() unsubscribe works', () => {
  const e = fresh(); e.registerObjectives(defs());
  let changes = 0; const off = e.on('change', () => changes++);
  e.discover('t1.alpha'); e.complete('t1.alpha');
  assert.ok(changes >= 2);
  off();
  const before = changes;
  e.reset();
  assert.strictEqual(e.isDiscovered('t1.alpha'), false);
  assert.deepStrictEqual(e.getVisible('T1').completed, []);
  assert.strictEqual(changes, before);
});

// ---------------------------------------------------------------------------
// 2. B2 adapter in a sandboxed fake window (staged gameplay probes)
// ---------------------------------------------------------------------------
function loadB2() {
  const src = fs.readFileSync(path.join(__dirname, 'freebuff_b2_objectives_v1.js'), 'utf8');
  let cleared = 0, now = 5000;
  const sandbox = {
    console,
    FreebuffObjectives: FO,
    FreebuffObjectiveHud: { clear: () => { cleared++; } },
    B2BriefingRuntime: { ready: true, audit: () => ({ state: { state: 'working', age: 0, completed: false }, guide: { triggered: false } }) },
    B2InitialScientist: { lines: [[0.2, 2.1, 'Scientist'], [8.556, 11.0, 'Scientist'], [12.0, 14.0, 'Scientist']] },
    B2TerminalRecords: [
      { location: 'Checkpoint', title: 'SECURITY OPERATIONS', x: 9.15, z: 67.03 },
      { location: 'Elsewhere', title: 'OTHER', x: 0, z: 0 }
    ],
    security: 17, brief: 18, px: 9, pz: 47,
    get: () => 15,
    checkpointStatus: () => ({ picked: false, patient: 'dormant' }),
    activeTerminal: null, terminalPage: -1
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext('Date.now = function(){ return 5000; };', sandbox);
  vm.runInContext(src, sandbox, { filename: 'freebuff_b2_objectives_v1.js' });
  const B = sandbox.FreebuffB2Objectives;
  const set = o => { Object.assign(sandbox, o); };
  B.install();
  return { B, engine: B.engine, sandbox, set, cleared: () => cleared };
}
const baseProbe = (over) => Object.assign({
  runtimeReady: true, guideTriggered: false, briefingSpeaking: false, briefingComplete: false, briefingAge: 0,
  inSecurityRoom: false, inBriefingPassage: false, pistolPicked: false, patientDefeated: false,
  terminalIndex: 0, activeTerminal: null, terminalPage: -1, lockdownCue: 8.556
}, over || {});

test('B2: definitions, sublevel prefix, steps and optional classification', () => {
  const { B } = loadB2();
  assert.strictEqual(B.sublevel, 'B2');
  assert.strictEqual(B.definitions.length, 6);
  B.definitions.forEach(d => assert.ok(d.id.startsWith('b2.'), d.id));
  const inter = B.definitions.find(d => d.id === 'b2.release-security-interlocks');
  assert.deepStrictEqual(J(inter.steps.map(s => s.id)), ['interlock-01', 'interlock-02']);
  assert.strictEqual(inter.title, 'Release the security interlocks.');
  assert.strictEqual(B.definitions.find(d => d.id === 'b2.optional-review-checkpoint-terminal').kind, 'optional');
  assert.deepStrictEqual(J(B.definitions.find(d => d.id === 'b2.speak-with-scientist').prerequisites), ['b2.locate-research-personnel']);
  assert.deepStrictEqual(B.engine.status().registeredIds.every(id => id.indexOf('b2.') === 0), true);
});

test('B2: real event sequence discovers/completes objectives exactly once each', () => {
  const { B, engine } = loadB2();
  const notes = []; engine.onNotification(n => notes.push(n.category + '|' + n.objectiveId));
  assert.strictEqual(B.syncFromProbe({ runtimeReady: false }).skipped, 'runtime-not-ready');
  B.syncFromProbe(baseProbe()); // gameplay starts: investigate discovered only
  assert.strictEqual(engine.isDiscovered('b2.investigate-facility'), true);
  assert.strictEqual(engine.getVisible('B2').primary.length, 1);
  assert.strictEqual(engine.status().discovered, 1); // nothing else revealed
  B.syncFromProbe(baseProbe()); B.syncFromProbe(baseProbe());
  assert.strictEqual(notes.length, 1); // no duplicate discovery notifications
  // enter security room: investigate completes, secure checkpoint discovered
  const r1 = B.syncFromProbe(baseProbe({ inSecurityRoom: true }));
  assert.strictEqual(engine.isCompleted('b2.investigate-facility'), true);
  assert.strictEqual(engine.isDiscovered('b2.secure-security-checkpoint'), true);
  assert.deepStrictEqual(J(engine.getObjective('b2.secure-security-checkpoint').steps.map(s => s.id + ':' + s.done)), ['pistol:false', 'patient:false']);
  assert.strictEqual(r1.changed.filter(c => c.action === 'complete').length, 1);
  // pistol pickup: step only, parent incomplete, repeat safe
  B.syncFromProbe(baseProbe({ inSecurityRoom: true, pistolPicked: true }));
  assert.strictEqual(engine.getObjective('b2.secure-security-checkpoint').steps.map(s => s.id + ':' + s.done).join(','), 'pistol:true,patient:false');
  assert.strictEqual(engine.isCompleted('b2.secure-security-checkpoint'), false);
  assert.strictEqual(B.syncFromProbe(baseProbe({ inSecurityRoom: true, pistolPicked: true })).changed.length, 0);
  assert.strictEqual(engine.isActive('b2.locate-research-personnel'), false); // not revealed yet
  assert.strictEqual(engine.isDiscovered('b2.optional-review-checkpoint-terminal'), false);
  // patient neutralized: parent completes
  B.syncFromProbe(baseProbe({ inSecurityRoom: true, pistolPicked: true, patientDefeated: true }));
  assert.strictEqual(engine.isCompleted('b2.secure-security-checkpoint'), true);
  B.syncFromProbe(baseProbe({ inSecurityRoom: true, pistolPicked: true, patientDefeated: true }));
  B.syncFromProbe(baseProbe({ inSecurityRoom: true, pistolPicked: true, patientDefeated: true }));
  const dup = notes.filter(n => n === 'OBJECTIVE COMPLETE|b2.secure-security-checkpoint');
  assert.strictEqual(dup.length, 1);
  // briefing passage: locate discovered; speak (prereq) pending and hidden
  B.syncFromProbe(baseProbe({ inSecurityRoom: true, pistolPicked: true, patientDefeated: true, inBriefingPassage: true }));
  assert.strictEqual(engine.isActive('b2.locate-research-personnel'), true);
  assert.strictEqual(engine.isDiscovered('b2.speak-with-scientist'), true);
  assert.strictEqual(engine.isActive('b2.speak-with-scientist'), false);
  assert.strictEqual(engine.getVisible('B2').primary.some(o => o.id === 'b2.speak-with-scientist'), false);
  assert.strictEqual(engine.isDiscovered('b2.release-security-interlocks'), false);
  // guide trigger: locate completes, speak activates (with prerequisite indicator in the view model)
  notes.length = 0;
  B.syncFromProbe(baseProbe({ inSecurityRoom: true, pistolPicked: true, patientDefeated: true, inBriefingPassage: true, guideTriggered: true }));
  assert.strictEqual(engine.isCompleted('b2.locate-research-personnel'), true);
  assert.strictEqual(engine.isActive('b2.speak-with-scientist'), true);
  assert.deepStrictEqual(notes, ['OBJECTIVE COMPLETE|b2.locate-research-personnel', 'NEW OBJECTIVE|b2.speak-with-scientist']);
  const vm1 = B.viewModel('B2');
  const sp = vm1.sections.find(s => s.key === 'primary').items.find(o => o.id === 'b2.speak-with-scientist');
  assert.deepStrictEqual(sp.requires.map(r => r.id + ':' + r.completed), ['b2.locate-research-personnel:true']);
  assert.strictEqual(vm1.sections.some(s => s.key === 'optional'), false); // empty sections are omitted
  // speaking before the lockdown line: interlocks still hidden
  B.syncFromProbe(baseProbe({ guideTriggered: true, briefingSpeaking: true, briefingAge: 8.0 }));
  assert.strictEqual(engine.isDiscovered('b2.release-security-interlocks'), false);
  // approved lockdown line (8.556 s): interlocks objective discovered, both steps incomplete
  notes.length = 0;
  B.syncFromProbe(baseProbe({ guideTriggered: true, briefingSpeaking: true, briefingAge: 8.556 }));
  assert.strictEqual(engine.isActive('b2.release-security-interlocks'), true);
  assert.deepStrictEqual(J(engine.getObjective('b2.release-security-interlocks').steps.map(s => s.done)), [false, false]);
  assert.strictEqual(engine.isCompleted('b2.release-security-interlocks'), false);
  assert.deepStrictEqual(notes, ['NEW OBJECTIVE|b2.release-security-interlocks']);
  // briefing complete: speak completes, interlocks stay incomplete
  B.syncFromProbe(baseProbe({ guideTriggered: true, briefingComplete: true }));
  assert.strictEqual(engine.isCompleted('b2.speak-with-scientist'), true);
  assert.strictEqual(engine.isCompleted('b2.release-security-interlocks'), false);
  assert.deepStrictEqual(J(engine.getObjective('b2.release-security-interlocks').steps.map(s => s.done)), [false, false]);
  assert.strictEqual(B.syncFromProbe(baseProbe({ guideTriggered: true, briefingComplete: true })).changed.length, 0);
});

test('B2: optional terminal objective is discovered on opening and completed on reading a file', () => {
  const { B, engine } = loadB2();
  const notes = []; engine.onNotification(n => notes.push(n.category + '|' + n.objectiveId));
  B.syncFromProbe(baseProbe());
  notes.length = 0;
  B.syncFromProbe(baseProbe({ activeTerminal: 1, terminalPage: 0 })); // other terminal: ignored
  assert.strictEqual(engine.isDiscovered('b2.optional-review-checkpoint-terminal'), false);
  B.syncFromProbe(baseProbe({ activeTerminal: 0, terminalPage: -1 }));
  assert.strictEqual(engine.isActive('b2.optional-review-checkpoint-terminal'), true);
  assert.deepStrictEqual(notes, ['OPTIONAL OBJECTIVE|b2.optional-review-checkpoint-terminal']);
  assert.strictEqual(B.syncFromProbe(baseProbe({ activeTerminal: 0, terminalPage: -1 })).changed.length, 0);
  B.syncFromProbe(baseProbe({ activeTerminal: 0, terminalPage: 0 }));
  assert.strictEqual(engine.isCompleted('b2.optional-review-checkpoint-terminal'), true);
  assert.strictEqual(engine.isCompleted('b2.investigate-facility'), false); // optional never affects mandatory objectives
  B.syncFromProbe(baseProbe());
  assert.strictEqual(engine.isCompleted('b2.optional-review-checkpoint-terminal'), true);
});

test('B2: interlock hook tracks each interlock independently in either order (future integration, not called in B2)', () => {
  for (const order of [['01', '02'], ['02', '01'], [1, 2], [2, 1]]) {
    const { B, engine } = loadB2();
    assert.strictEqual(B.events.interlock(order[0], { completed: true }).reason, 'objective-not-discovered');
    B.syncFromProbe(baseProbe({ guideTriggered: true, briefingSpeaking: true, briefingAge: 9 }));
    assert.strictEqual(B.events.interlock('03', { completed: true }).reason, 'unknown-interlock');
    assert.strictEqual(B.events.interlock(order[0], {}).reason, 'no-activation');
    assert.strictEqual(B.events.interlock(order[0], { completed: false }).reason, 'no-activation');
    const r1 = B.events.interlock(order[0], { completed: true });
    assert.strictEqual(r1.ok, true); assert.strictEqual(r1.changed, true); assert.strictEqual(r1.completed, false);
    assert.strictEqual(engine.isCompleted('b2.release-security-interlocks'), false);
    assert.strictEqual(B.events.interlock(order[0], { completed: true }).changed, false);
    const r2 = B.events.interlock(order[1], { completed: true });
    assert.strictEqual(r2.ok, true); assert.strictEqual(r2.completed, true);
    assert.strictEqual(engine.isCompleted('b2.release-security-interlocks'), true);
    assert.deepStrictEqual(J(engine.getObjective('b2.release-security-interlocks').steps.map(s => s.done)), [true, true]);
  }
  // the approved B2 flows never call the interlock hook: briefing completion leaves it incomplete
  const { B, engine } = loadB2();
  B.syncFromProbe(baseProbe({ guideTriggered: true, briefingComplete: true }));
  assert.strictEqual(engine.isCompleted('b2.release-security-interlocks'), false);
  assert.strictEqual(engine.isCompleted('b2.speak-with-scientist'), true);
});

test('B2: legacy save derivation uses only authoritative saved flags', () => {
  const { B } = loadB2();
  const empty = B.legacySnapshot({});
  assert.deepStrictEqual(J(empty.objectives), {});
  const armedOnly = B.legacySnapshot({ checkpointId: 'b2-entry', objectives: { completed: [] }, enemies: [{ id: 'b2-patient-01', state: 'hostile', defeated: false }], items: { collected: [] }, npcs: { 'b2-scientist-briefing': { completed: false } } });
  assert.deepStrictEqual(J(armedOnly.objectives), {});
  const checkpointRoom = B.legacySnapshot({ checkpointId: 'b2-checkpoint-room' });
  assert.deepStrictEqual(J(checkpointRoom.objectives['b2.investigate-facility']), { discovered: true, active: false, completed: true, steps: {} });
  assert.strictEqual(checkpointRoom.objectives['b2.secure-security-checkpoint'], undefined); // no completion history invented
  const pistolOnly = B.legacySnapshot({ objectives: { completed: ['pistol-acquired'] }, items: { collected: ['pistol-b2-security'] } });
  assert.deepStrictEqual(J(pistolOnly.objectives['b2.secure-security-checkpoint']), { discovered: true, active: true, completed: false, steps: { pistol: true, patient: false } });
  assert.strictEqual(pistolOnly.objectives['b2.investigate-facility'], undefined);
  const patientOnly = B.legacySnapshot({ objectives: { completed: [] }, enemies: [{ id: 'b2-patient-01', state: 'dead', defeated: true }] });
  assert.deepStrictEqual(J(patientOnly.objectives['b2.secure-security-checkpoint'].steps), { pistol: false, patient: true });
  assert.strictEqual(patientOnly.objectives['b2.secure-security-checkpoint'].completed, false);
  assert.strictEqual(patientOnly.objectives['b2.investigate-facility'].completed, true);
  const both = B.legacySnapshot({ items: { collected: ['pistol-b2-security'] }, enemies: [{ id: 'b2-patient-01', defeated: true }] });
  assert.strictEqual(both.objectives['b2.secure-security-checkpoint'].completed, true);
  const briefed = B.legacySnapshot({ npcs: { 'b2-scientist-briefing': { completed: true } } });
  assert.strictEqual(briefed.objectives['b2.investigate-facility'].completed, true);
  assert.strictEqual(briefed.objectives['b2.locate-research-personnel'].completed, true);
  assert.strictEqual(briefed.objectives['b2.speak-with-scientist'].completed, true);
  assert.deepStrictEqual(J(briefed.objectives['b2.release-security-interlocks']), { discovered: true, active: true, completed: false, steps: { 'interlock-01': false, 'interlock-02': false } });
  assert.strictEqual(briefed.objectives['b2.optional-review-checkpoint-terminal'], undefined); // optional reading is not derivable
});

test('B2: restore is exact, silent, clears HUD, falls back safely for legacy/invalid data', () => {
  const { B, engine, cleared, set } = loadB2();
  const notes = []; engine.onNotification(n => notes.push(n));
  // build a mid-game state with two steps and an optional, then snapshot
  B.syncFromProbe(baseProbe({ inSecurityRoom: true, pistolPicked: true }));
  B.syncFromProbe(baseProbe({ inBriefingPassage: true }));
  B.syncFromProbe(baseProbe({ activeTerminal: 0, terminalPage: -1 }));
  const snap = { objectives: { engine: engine.exportState() } };
  // later progress
  B.syncFromProbe(baseProbe({ inSecurityRoom: true, pistolPicked: true, patientDefeated: true, inBriefingPassage: true, guideTriggered: true, activeTerminal: 0, terminalPage: 0 }));
  assert.strictEqual(engine.isCompleted('b2.secure-security-checkpoint'), true);
  assert.strictEqual(engine.isCompleted('b2.optional-review-checkpoint-terminal'), true);
  assert.strictEqual(engine.isActive('b2.locate-research-personnel'), false);
  notes.length = 0; const clearBefore = cleared();
  const r = B.restoreFromSave(snap, { silent: true });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.mode, 'engine');
  assert.deepStrictEqual(notes, []); // no historical notification replay
  assert.ok(cleared() > clearBefore); // HUD cleared on restore
  assert.strictEqual(engine.isCompleted('b2.secure-security-checkpoint'), false);
  assert.strictEqual(engine.isDiscovered('b2.secure-security-checkpoint'), true);
  assert.deepStrictEqual(J(engine.getObjective('b2.secure-security-checkpoint').steps.map(s => s.id + ':' + s.done)), ['pistol:true', 'patient:false']);
  assert.strictEqual(engine.isCompleted('b2.optional-review-checkpoint-terminal'), false);
  assert.strictEqual(engine.isActive('b2.locate-research-personnel'), true); // objective discovered only later is gone
  assert.strictEqual(engine.isDiscovered('b2.locate-research-personnel'), true);
  assert.strictEqual(engine.isDiscovered('b2.speak-with-scientist'), true); // was discovered pending in the snapshot
  assert.strictEqual(engine.isActive('b2.speak-with-scientist'), false);
  assert.strictEqual(engine.isDiscovered('b2.release-security-interlocks'), false);
  // repeated restore is idempotent
  const r2 = B.restoreFromSave(snap, { silent: true });
  assert.strictEqual(r2.ok, true);
  assert.strictEqual(engine.status().discovered, 5);
  assert.strictEqual(engine.getVisible('B2').primary.length, 2);
  // legacy save without objectives.engine derives from gameplay flags
  const leg = B.restoreFromSave({ checkpointId: 'b2-scientist-complete', enemies: [{ id: 'b2-patient-01', state: 'dead', defeated: true }], items: { collected: ['pistol-b2-security'] }, npcs: { 'b2-scientist-briefing': { completed: true } }, objectives: { completed: ['pistol-acquired', 'patient-neutralized', 'scientist-briefing-complete'] } }, { silent: true });
  assert.strictEqual(leg.ok, true); assert.strictEqual(leg.mode, 'legacy-derived');
  assert.deepStrictEqual(leg.warnings.length, 0);
  assert.strictEqual(engine.isCompleted('b2.investigate-facility'), true);
  assert.strictEqual(engine.isCompleted('b2.secure-security-checkpoint'), true);
  assert.strictEqual(engine.isCompleted('b2.locate-research-personnel'), true);
  assert.strictEqual(engine.isCompleted('b2.speak-with-scientist'), true);
  assert.strictEqual(engine.isActive('b2.release-security-interlocks'), true);
  assert.strictEqual(engine.isCompleted('b2.release-security-interlocks'), false);
  // invalid objectives.engine falls back to legacy derivation with a warning
  const bad = B.restoreFromSave({ objectives: { engine: { schema: 'WRONG' }, completed: ['patient-neutralized'] }, enemies: [{ id: 'b2-patient-01', state: 'dead' }] }, { silent: true });
  assert.strictEqual(bad.ok, true); assert.strictEqual(bad.mode, 'legacy-fallback');
  assert.ok(bad.warnings.indexOf('engine-state-unknown-schema') >= 0);
  assert.strictEqual(engine.isCompleted('b2.secure-security-checkpoint'), false);
  assert.strictEqual(engine.getObjective('b2.secure-security-checkpoint').steps.find(s => s.id === 'patient').done, true);
  // legacy empty save: nothing invented
  const none = B.restoreFromSave({ objectives: { completed: [] } }, { silent: true });
  assert.strictEqual(none.mode, 'legacy-empty');
  assert.strictEqual(engine.status().discovered, 0);
  assert.deepStrictEqual(notes, []); // still no notifications from any restore path
  void set;
});

test('B2: optional map POI hook only completes an already-discovered POI and never creates one', () => {
  const { B, engine } = loadB2();
  const pois = { 'poi-a': { id: 'poi-a', status: 'active' } };
  let created = 0;
  const fakeMap = {
    getPoi: id => pois[id] || null,
    completePoi: id => { if (!pois[id]) created++; else { pois[id].status = 'completed'; return true; } return false; }
  };
  assert.strictEqual(B.hooks.mapPoi.link('b2.nope', 'poi-a', { map: fakeMap }).reason, 'unknown-objective');
  assert.strictEqual(B.hooks.mapPoi.link('b2.optional-review-checkpoint-terminal', 'poi-missing', { map: fakeMap }).reason, 'poi-not-discovered');
  B.syncFromProbe(baseProbe({ activeTerminal: 0, terminalPage: -1 }));
  const link = B.hooks.mapPoi.link('b2.optional-review-checkpoint-terminal', 'poi-a', { map: fakeMap });
  assert.strictEqual(link.ok, true); assert.strictEqual(link.waiting, true);
  assert.strictEqual(pois['poi-a'].status, 'active');
  B.syncFromProbe(baseProbe({ activeTerminal: 0, terminalPage: 0 }));
  assert.strictEqual(pois['poi-a'].status, 'completed');
  assert.strictEqual(created, 0);
  assert.strictEqual(engine.getVisible('B2').optional.length, 0); // optional moved to completed
  assert.strictEqual(B.hooks.audio.set(n => { throw Error('bad'); }).ok, true); // optional audio hook
  B.syncFromProbe(baseProbe({ inSecurityRoom: true }));
  assert.strictEqual(typeof engine.status().lastError === 'string' || engine.status().lastError === null, true);
});

test('B2: probeScene reads the live globals and install() wraps tick once', () => {
  const { B, sandbox, set, engine } = loadB2();
  assert.strictEqual(B.install().already, true); // install() is idempotent
  // simulate live gameplay values through the same globals probeScene reads
  set({ get: () => 17, checkpointStatus: () => ({ picked: true, patient: 'dead' }), activeTerminal: 0, terminalPage: 0 });
  const res = B.observeNow();
  assert.strictEqual(res.ok, true);
  assert.strictEqual(engine.isCompleted('b2.secure-security-checkpoint'), true);
  assert.strictEqual(engine.isCompleted('b2.optional-review-checkpoint-terminal'), true);
  assert.strictEqual(engine.isCompleted('b2.investigate-facility'), true);
  assert.strictEqual(engine.isDiscovered('b2.locate-research-personnel'), false); // brief zone not entered
  assert.ok(B.status().lastProbeAt > 0);
  // briefing globals drive locate/speak/interlocks
  set({ B2BriefingRuntime: { ready: true, audit: () => ({ state: { state: 'speaking', age: 9, completed: false }, guide: { triggered: true } }) } });
  B.observeNow();
  assert.strictEqual(engine.isCompleted('b2.locate-research-personnel'), true);
  assert.strictEqual(engine.isActive('b2.speak-with-scientist'), true);
  assert.strictEqual(engine.isActive('b2.release-security-interlocks'), true);
  assert.strictEqual(engine.isCompleted('b2.speak-with-scientist'), false);
  assert.strictEqual(engine.isCompleted('b2.release-security-interlocks'), false);
  void sandbox;
});

console.log('\nFB-010 isolated tests: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
