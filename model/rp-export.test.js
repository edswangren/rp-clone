// Unit tests for model/rp-export.js (RP export JSON -> model inputs), on a synthetic fixture.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const X = require('./rp-export.js');
const RP = require('./progression.js');

const rawSet = (position, weight, reps, status, extra = {}) => ({ position, weight, reps, status, ...extra });

// Two mesos (given newest first, to check sorting): B was copied from A.
const MESO_A = {
  id: 1, name: 'A', sourceMesoId: null, createdAt: '2026-01-01T00:00:00Z', microRirs: '3208', days: 2,
  weeks: [
    { days: [
      { week: 0, position: 0, bodyweight: 196, exercises: [
        { name: 'Bench Press (Medium Grip)', muscleGroupId: 1, sets: [
          rawSet(1, 200, 8, 'complete', { weightTarget: 200, weightTargetMin: 175, weightTargetMax: 215, repsTarget: 9, progressiveOverload: 'decrease' }),
          rawSet(0, 200, 10, 'complete', { weightTarget: 200, repsTarget: 10, progressiveOverload: 'increase' }),
        ] },
        { name: 'Cable Fly', muscleGroupId: 1, sets: [] },          // zero-set appearance
      ] },
      { week: 0, position: 1, exercises: [                           // bodyweight missing
        { name: 'Pullup (Normal Grip)', muscleGroupId: 2, sets: [rawSet(0, 196, 9, 'complete')] },
      ] },
    ] },
    { days: [
      { week: 1, position: 0, bodyweight: null, exercises: [
        { name: 'Bench Press (Medium Grip)', muscleGroupId: 1, sets: [rawSet(0, 205, -1, 'skipped'), rawSet(1, null, null, 'ready')] },
        { name: 'Cable Fly', muscleGroupId: 1 },                      // sets missing
      ] },
      { week: 1, position: 1 },                                      // exercises missing
    ] },
    {},                                                              // days missing
  ],
};
const MESO_B = { id: 2, name: 'B', sourceMesoId: 1, createdAt: '2026-03-01T00:00:00Z', microRirs: 21 };   // weeks missing

test('slotKey', () => {
  assert.equal(X.slotKey(3, 'Deadlift'), '3|Deadlift');
});

test('mapSet: 1-based position, nulls for missing fields, label', () => {
  const ctx = { week: 2, day: 1, exercise: 'Deadlift', bodyweight: 190 };
  assert.deepEqual(X.mapSet(rawSet(0, 300, 5, 'complete', { weightTarget: 295, weightTargetMin: 258.25, weightTargetMax: 331.75, repsTarget: 6, progressiveOverload: 'maintain' }), ctx), {
    week: 2, day: 1, exercise: 'Deadlift', setPos: 1, weight: 300, reps: 5, status: 'complete', bodyweight: 190,
    weightTarget: 295, weightTargetMin: 258.25, weightTargetMax: 331.75, repsTarget: 6, label: 'maintain' });
  assert.deepEqual(X.mapSet({ position: 2, status: 'ready' }, { week: 1, day: 1, exercise: 'X' }), {
    week: 1, day: 1, exercise: 'X', setPos: 3, weight: null, reps: null, status: 'ready', bodyweight: null,
    weightTarget: null, weightTargetMin: null, weightTargetMax: null, repsTarget: null, label: null });
});

test('mapMeso: slots, sorted history, set counts incl. zero-set exercises, bodyweights', () => {
  const m = X.mapMeso(MESO_A);
  assert.equal(m.id, 1); assert.equal(m.name, 'A'); assert.equal(m.sourceMesoId, null);
  assert.equal(m.microRirs, '3208'); assert.equal(m.daysPerWeek, 2);
  assert.deepEqual([...m.slots.keys()], ['1|Bench Press (Medium Grip)', '1|Cable Fly', '2|Pullup (Normal Grip)']);
  const bench = m.slots.get('1|Bench Press (Medium Grip)');
  assert.equal(bench.day, 1); assert.equal(bench.muscleGroupId, 1);
  assert.deepEqual(bench.history.map((r) => [r.week, r.setPos, r.weight, r.reps, r.status]),
    [[1, 1, 200, 10, 'complete'], [1, 2, 200, 8, 'complete'], [2, 1, 205, -1, 'skipped'], [2, 2, null, null, 'ready']]);
  assert.deepEqual(bench.setCounts, { 1: 2, 2: 2 });
  const fly = m.slots.get('1|Cable Fly');
  assert.deepEqual(fly.history, []);
  assert.deepEqual(fly.setCounts, { 1: 0, 2: 0 });
  assert.deepEqual(m.bodyweights, { '1|1': 196, '1|2': null, '2|1': null, '2|2': null });
  // history feeds the model directly
  const rx = RP.prescribeWeek({ history: bench.history, week: 3, microRirs: m.microRirs, exercise: bench.exercise });
  assert.equal(rx.mode, 'repeat');
});

test('mapMeso: missing weeks / days fall back; daysPerWeek from the highest day seen', () => {
  const b = X.mapMeso(MESO_B);
  assert.equal(b.microRirs, '21'); assert.equal(b.daysPerWeek, 0); assert.equal(b.slots.size, 0);
  const a = X.mapMeso({ ...MESO_A, days: undefined, sourceMesoId: undefined });
  assert.equal(a.daysPerWeek, 2); assert.equal(a.sourceMesoId, null);
});

test('parseExport: JSON text or array, oldest first, input not mutated', () => {
  const arr = [MESO_B, MESO_A];
  const fromArr = X.parseExport(arr);
  assert.deepEqual(fromArr.map((m) => m.name), ['A', 'B']);
  assert.deepEqual(arr.map((m) => m.name), ['B', 'A']);
  const fromText = X.parseExport(JSON.stringify(arr));
  assert.deepEqual(fromText.map((m) => m.name), ['A', 'B']);
  assert.deepEqual([...fromText[0].slots.keys()], [...fromArr[0].slots.keys()]);
});

test('loadExport reads a file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-export-test-'));
  const file = path.join(dir, 'rp-training-data.json');
  try {
    fs.writeFileSync(file, JSON.stringify([MESO_A, MESO_B]));
    const mesos = X.loadExport(file);
    assert.equal(mesos.length, 2);
    assert.equal(mesos[0].slots.get('2|Pullup (Normal Grip)').history[0].weight, 196);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('slotHistory, sourceMesoOf, bodyweightOn', () => {
  const [a, b] = X.parseExport([MESO_A, MESO_B]);
  assert.equal(X.slotHistory(a, 1, 'Bench Press (Medium Grip)').length, 4);
  assert.deepEqual(X.slotHistory(a, 9, 'Nope'), []);
  assert.equal(X.sourceMesoOf([a, b], b), a);
  assert.equal(X.sourceMesoOf([a, b], a), null);
  assert.equal(X.sourceMesoOf([b], b), null);                     // source meso not in the export
  assert.equal(X.bodyweightOn(a, 1, 1), 196);
  assert.equal(X.bodyweightOn(a, 1, 2), null);
  assert.equal(X.bodyweightOn(a, 7, 7), null);
});
