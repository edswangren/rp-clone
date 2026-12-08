import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as APP from './index.js';

// ------------------------------------------------------------------ fixtures

/** A small RP-export-shaped meso. sets: per week (0-based) per day per exercise: [[weight, reps, status]]. */
function rpMeso({ id, key, name, micro = 32108, days = 2, labels = ['Monday', 'Thursday'], createdAt, sourceMesoId = null, finishedAt = null, weeks }) {
  return {
    id, key, name, days, microRirs: micro, createdAt, sourceMesoId, finishedAt,
    weeks: weeks.map((wk, w) => ({
      days: wk.map((exs, d) => ({
        week: w, position: d, label: labels[d], bodyweight: 180, finishedAt: null,
        exercises: exs.map((e, i) => ({
          name: e.name, position: i,
          sets: e.sets.map((s, j) => ({ position: j, weight: s[0], reps: s[1], status: s[2] || 'complete', finishedAt: '2026-01-0' + (w + 1) + 'T12:00:00Z' })),
        })),
      })),
    })),
  };
}

const ready = (n) => Array.from({ length: n }, () => [null, null, 'ready']);

function fixture() {
  const old = rpMeso({
    id: 1, key: 'old', name: 'Old', createdAt: '2026-01-01', finishedAt: '2026-02-01T00:00:00Z',
    weeks: [
      [[{ name: 'Bench Press', sets: [[200, 10], [200, 9]] }], [{ name: 'Deadlift', sets: [[300, 8]] }]],
      [[{ name: 'Bench Press', sets: [[205, 10], [205, 9]] }], [{ name: 'Deadlift', sets: [[305, 8]] }]],
      [[{ name: 'Bench Press', sets: [[210, 10], [210, 9]] }], [{ name: 'Deadlift', sets: [[310, 8]] }]],
      [[{ name: 'Bench Press', sets: [[215, 9], [215, 8]] }], [{ name: 'Deadlift', sets: [[0, -1, 'skipped']] }]],
      [[{ name: 'Bench Press', sets: [[190, 5]] }], [{ name: 'Deadlift', sets: [[160, 5]] }]],
    ],
  });
  const cur = rpMeso({
    id: 2, key: 'cur', name: 'Cur', createdAt: '2026-02-02', sourceMesoId: 1,
    weeks: [
      [[{ name: 'Bench Press', sets: [[215, 7], [215, 6]] }, { name: 'Pullup', sets: [[180, 10], [180, 9]] }], [{ name: 'Deadlift', sets: [[310, 6]] }]],
      [[{ name: 'Bench Press', sets: [[215, 8], [215, 7]] }, { name: 'Pullup', sets: [[180, 11], [180, 10]] }], [{ name: 'Deadlift', sets: ready(1) }]],
      [[{ name: 'Bench Press', sets: ready(2) }], [{ name: 'Deadlift', sets: ready(1) }]],
    ],
  });
  return [cur, old]; // unsorted on purpose
}

function state() { return APP.fromRpExport(fixture(), []); }

const ref = (week, day, ex, set) => ({ mesoId: 'cur', week, day, ex, set });

// ------------------------------------------------------------------ import

test('fromRpExport: mesos oldest first, ids from keys, source link, plan, labels, ended', () => {
  const s = state();
  assert.deepEqual(s.mesos.map((m) => m.id), ['old', 'cur']);
  assert.equal(s.currentMesoId, 'cur');
  const cur = APP.getMeso(s, 'cur');
  assert.equal(cur.sourceMesoId, 'old');
  assert.equal(cur.seedWeek, 4); // old meso's last accumulation week is finished
  assert.deepEqual(cur.dayLabels, ['Monday', 'Thursday']);
  assert.deepEqual(cur.plan[0].map((e) => e.name), ['Bench Press', 'Pullup']);
  assert.equal(APP.getMeso(s, 'old').endedAt, APP.today(new Date('2026-02-01T00:00:00Z')));
  assert.equal(cur.endedAt, null);
  assert.equal(s.bodyweight, 180);
  assert.deepEqual(s.library, []); // custom names only; used names join the library via libraryEntries
  const custom = APP.libraryEntries(s).filter((e) => e.custom).map((e) => e.name);
  assert.deepEqual(custom, ['Bench Press', 'Pullup']); // Deadlift is a catalog name
});

test('fromRpExport: only days with a logged or skipped set are stored', () => {
  const cur = APP.getMeso(state(), 'cur');
  assert.deepEqual(Object.keys(cur.days).sort(), ['1|1', '1|2', '2|1']);
  assert.equal(cur.days['1|1'].date, APP.today(new Date('2026-01-01T12:00:00Z')));
});

test('fromRpExport: no seed week without a source; missing days get placeholders', () => {
  const m = rpMeso({ id: 9, key: 'k', name: 'Solo', days: 3, createdAt: 'x', weeks: [[[{ name: 'A', sets: [[10, 10]] }]]] });
  m.weeks[0].days[0].label = undefined;
  const s = APP.fromRpExport([m]);
  const meso = s.mesos[0];
  assert.equal(meso.seedWeek, null);
  assert.deepEqual(meso.dayLabels, ['Day 1', 'Day 2', 'Day 3']);
  assert.deepEqual(meso.plan, [[{ name: 'A', note: '' }], [], []]);
});

test('fromRpExport: manual rows fill and extend sets, set a date, and validate', () => {
  const rows = APP.parseCsv('meso,week,day,exercise,setPos,weight,reps,status,source\n' +
    'Cur,2,2,Deadlift,1,315,6,complete,user-reported 2026-03-01\n' +
    'Cur,2,2,Deadlift,2,315,5,,\n' +
    'Cur,2,2,Deadlift,3,,,skipped,\n');
  const raw = fixture();
  raw[0].weeks[1].days[1].exercises[0].sets[0].status = 'skipped';
  const s = APP.fromRpExport(raw, rows);
  const d = APP.getMeso(s, 'cur').days['2|2'];
  assert.deepEqual(d.exercises[0].sets, [
    { status: 'complete', weight: 315, reps: 6 }, { status: 'complete', weight: 315, reps: 5 }, { status: 'skipped', weight: null, reps: null },
  ]);
  assert.equal(d.date, '2026-03-01');
  assert.throws(() => APP.fromRpExport(fixture(), [{ meso: 'Nope', week: 1, day: 1 }]), /unknown meso/);
  assert.throws(() => APP.fromRpExport(fixture(), [{ meso: 'Cur', week: 3, day: 1 }]), /day not in export/);
  assert.throws(() => APP.fromRpExport(fixture(), [{ meso: 'Cur', week: 1, day: 1, exercise: 'X' }]), /exercise not on that day/);
});

test('parseCsv: quotes, escaped quotes, CRLF, blank lines', () => {
  const rows = APP.parseCsv('a,b\r\n"x, y","say ""hi"""\r\n\r\n1,\n2');
  assert.deepEqual(rows, [{ a: 'x, y', b: 'say "hi"' }, { a: '1', b: '' }, { a: '2', b: '' }]);
  assert.deepEqual(APP.parseCsv(''), []);
});

test('loadState: validates schema, fills defaults, repairs current meso', () => {
  assert.throws(() => APP.loadState(null), /Not an rp-clone backup/);
  assert.throws(() => APP.loadState({ schema: 2, mesos: [] }), /schema 2/);
  const s = state();
  const raw = JSON.parse(JSON.stringify(s));
  delete raw.library; raw.currentMesoId = 'gone';
  delete raw.mesos[0].days; delete raw.mesos[0].plan;
  const back = APP.loadState(raw);
  assert.equal(back.currentMesoId, 'cur');
  assert.deepEqual(back.mesos[0].days, {});
  assert.deepEqual(back.library, []);
  assert.notEqual(back, raw);
  const empty = APP.loadState({ schema: 1, mesos: [] });
  assert.equal(empty.currentMesoId, null);
});

// ------------------------------------------------------------------ views

test('dayView: progress targets from last week, RIR label, untouched day', () => {
  const v = APP.dayView(state(), 'cur', 3, 1);
  assert.equal(v.touched, false);
  assert.equal(v.rir, 1);
  assert.equal(v.label, 'Monday');
  const bench = v.exercises[0];
  assert.equal(bench.mode, 'progress');
  // 215 x 8 / 7, one step: 215 * 1.025 = 220.4 -> 220; reps = 8 + 1 - (220/215 - 1)/2.5% = 8.07 -> 8
  assert.deepEqual(bench.sets.map((s) => [s.shownWeight, s.placeholder]), [[220, '8'], [220, '7']]);
  assert.equal(v.exercises.length, 2); // Pullup carries from week 2's list
});

test('dayView: no rep target shows the week RIR; bodyweight exercises show bodyweight', () => {
  const s = state();
  APP.addExercise(s, 'cur', 3, 1, 'Cable Fly');
  const v = APP.dayView(s, 'cur', 3, 1);
  const fly = v.exercises.find((e) => e.name === 'Cable Fly');
  assert.equal(fly.mode, 'none');
  assert.equal(fly.sets.length, APP.DEFAULT_SETS);
  assert.equal(fly.sets[0].placeholder, '1 RIR');
  assert.equal(fly.sets[0].shownWeight, null);
  const pull = v.exercises.find((e) => e.name === 'Pullup');
  assert.equal(pull.bodyweight, true);
  assert.equal(pull.sets[0].shownWeight, 180);
});

test('dayView: repeat after a skipped week keeps the source targets', () => {
  const v = APP.dayView(state(), 'cur', 3, 2);
  // week 2 day 2 has only a ready row; source is week 1 (310 x 6) -> repeat
  assert.equal(v.exercises[0].mode, 'repeat');
  assert.equal(v.exercises[0].sets[0].shownWeight, 310);
  assert.equal(v.exercises[0].sets[0].placeholder, '6');
});

test('dayView: deload week, finished flags, counts, trend on logged sets', () => {
  const s = state();
  const v2 = APP.dayView(s, 'cur', 2, 1);
  assert.equal(v2.finished, true);
  assert.equal(v2.counts.done, 4);
  assert.deepEqual(v2.exercises[0].sets.map((x) => x.trend), ['increase', 'increase']);
  const v5 = APP.dayView(s, 'cur', 5, 1);
  assert.equal(v5.isDeload, true);
  assert.equal(v5.rir, null);
  assert.equal(v5.accumulationDone, false);
  assert.equal(v5.exercises[0].mode, 'deload');
  assert.equal(v5.exercises[0].sets[0].placeholder !== '', true);
});

test('dayView: trend uses the rep target in week 1 and none in a deload', () => {
  const s = state();
  const w1 = APP.dayView(s, 'cur', 1, 1).exercises[0];
  assert.equal(w1.mode, 'seed');
  assert.ok(['increase', 'maintain', 'decrease'].includes(w1.sets[0].trend));
  const old = APP.dayView(s, 'old', 5, 1).exercises[0];
  assert.equal(old.mode, 'deload');
  assert.equal(old.sets[0].trend, null);
  assert.equal(old.sets[0].status, 'complete');
});

test('dayView: a touched exercise with zero sets has mode none and no sets', () => {
  const s = state();
  APP.removeSet(s, ref(3, 2, 0, 0));
  const e = APP.dayView(s, 'cur', 3, 2).exercises[0];
  assert.equal(e.mode, 'none');
  assert.deepEqual(e.sets, []);
});

test('currentDay and gridView', () => {
  const s = state();
  const cur = APP.getMeso(s, 'cur');
  assert.deepEqual(APP.currentDay(cur), { week: 2, day: 2 });
  const g = APP.gridView(cur);
  assert.equal(g.weeks.length, 5);
  assert.equal(g.weeks[4].isDeload, true);
  assert.equal(g.weeks[0].days[0].status, 'done');
  assert.equal(g.weeks[1].days[1].status, 'current');
  APP.logSet(s, ref(3, 1, 0, 0));
  assert.equal(APP.gridView(cur).weeks[2].days[0].status, 'started');
  APP.skipRest(s, { mesoId: 'cur', week: 2, day: 2 });
  assert.deepEqual(APP.currentDay(cur), { week: 3, day: 1 });
  assert.equal(APP.gridView(cur).weeks[2].days[0].status, 'current started');
  const old = APP.getMeso(s, 'old');
  for (let w = 1; w <= 5; w++) for (let d = 1; d <= 2; d++) APP.skipRest(s, { mesoId: 'old', week: w, day: d });
  assert.equal(APP.currentDay(old), null);
  assert.equal(APP.gridView(old).current, null);
});

// ------------------------------------------------------------------ set operations

test('setWeight: recomputes reps and auto-fills later sets that showed the same weight', () => {
  const s = state();
  APP.setWeight(s, ref(3, 1, 0, 0), '230');
  const sets = APP.dayView(s, 'cur', 3, 1).exercises[0].sets;
  assert.deepEqual(sets.map((x) => x.shownWeight), [230, 230]);
  assert.ok(sets[0].repsTarget < 8);
  // a later set with its own weight is not overwritten
  APP.setWeight(s, ref(3, 1, 0, 1), '200');
  APP.setWeight(s, ref(3, 1, 0, 0), '225');
  assert.deepEqual(APP.dayView(s, 'cur', 3, 1).exercises[0].sets.map((x) => x.shownWeight), [225, 200]);
  // clearing returns to the target
  APP.setWeight(s, ref(3, 1, 0, 0), '');
  assert.equal(APP.dayView(s, 'cur', 3, 1).exercises[0].sets[0].shownWeight, 220);
});

test('setWeight on a logged set edits it without auto-fill', () => {
  const s = state();
  APP.logSet(s, ref(3, 1, 0, 0));
  APP.setWeight(s, ref(3, 1, 0, 0), 222.5);
  const sets = APP.dayView(s, 'cur', 3, 1).exercises[0].sets;
  assert.equal(sets[0].weight, 222.5);
  assert.equal(sets[1].shownWeight, 220);
});

test('repsForWeight: deload rule, blank targets, no source', () => {
  const t = { weight: 100, reps: 10, min: 87.5, max: 112.5, w0: 110, r0: 12, bump: 0, extra: false };
  assert.equal(APP.repsForWeight('deload', t, 100), 10);
  assert.equal(APP.repsForWeight('deload', t, 105), 8);
  assert.equal(APP.repsForWeight('deload', t, 200), null);
  assert.equal(APP.repsForWeight('deload', { ...t, reps: null }, 105), null);
  assert.equal(APP.repsForWeight('progress', { ...t, w0: null }, 105), null);
  assert.equal(APP.repsForWeight('progress', { ...t, weight: null }, 105), 10); // no target weight: target reps as is
  assert.equal(APP.repsForWeight('progress', t, null), 10);
});

test('logSet: uses shown values, requires weight and reps, stamps the date; unlog keeps values', () => {
  const s = state();
  const now = new Date(2026, 2, 5, 18, 30);
  assert.equal(APP.logSet(s, ref(3, 1, 0, 0), now), null);
  let set = APP.getMeso(s, 'cur').days['3|1'].exercises[0].sets[0];
  assert.deepEqual(set, { status: 'complete', weight: 220, reps: 8, at: now.toISOString() });
  assert.equal(APP.getMeso(s, 'cur').days['3|1'].date, '2026-03-05');
  APP.setReps(s, ref(3, 1, 0, 1), '9');
  APP.logSet(s, ref(3, 1, 0, 1));
  assert.equal(APP.getMeso(s, 'cur').days['3|1'].exercises[0].sets[1].reps, 9);
  APP.unlogSet(s, ref(3, 1, 0, 1));
  set = APP.getMeso(s, 'cur').days['3|1'].exercises[0].sets[1];
  assert.deepEqual(set, { status: 'ready', weight: 220, reps: 9 });
  APP.addExercise(s, 'cur', 3, 1, 'Cable Fly');
  assert.equal(APP.logSet(s, ref(3, 1, 2, 0)), 'Enter a weight first.');
  APP.setWeight(s, ref(3, 1, 2, 0), 30);
  assert.equal(APP.logSet(s, ref(3, 1, 2, 0)), 'Enter reps first.');
  APP.setReps(s, ref(3, 1, 2, 0), 0);
  assert.equal(APP.logSet(s, ref(3, 1, 2, 0)), 'Enter reps first.');
});

test('skipSet / unskip / skipRest for one exercise or the whole day', () => {
  const s = state();
  APP.setReps(s, ref(3, 1, 0, 0), 5);
  APP.skipSet(s, ref(3, 1, 0, 0));
  const d = APP.getMeso(s, 'cur').days['3|1'];
  assert.deepEqual(d.exercises[0].sets[0], { status: 'skipped', weight: null, reps: null });
  APP.unlogSet(s, ref(3, 1, 0, 0));
  assert.deepEqual(d.exercises[0].sets[0], { status: 'ready', weight: null, reps: null });
  APP.logSet(s, ref(3, 1, 0, 0));
  APP.skipRest(s, { mesoId: 'cur', week: 3, day: 1, ex: 1 });
  assert.equal(d.exercises[0].sets[1].status, 'ready');
  assert.ok(d.exercises[1].sets.every((x) => x.status === 'skipped'));
  APP.skipRest(s, { mesoId: 'cur', week: 3, day: 1 });
  assert.equal(d.exercises[0].sets[0].status, 'complete');
  assert.equal(d.exercises[0].sets[1].status, 'skipped');
  assert.equal(APP.isDayFinished(APP.getMeso(s, 'cur'), 3, 1), true);
});

test('addSet / removeSet and errors on bad refs', () => {
  const s = state();
  APP.addSet(s, ref(3, 1, 0, 0));
  APP.addSet(s, ref(3, 1, 0, null));
  assert.equal(APP.getMeso(s, 'cur').days['3|1'].exercises[0].sets.length, 4);
  const v = APP.dayView(s, 'cur', 3, 1).exercises[0];
  assert.equal(v.sets[3].repsTarget, null); // extra set: weight of the last matched set, no reps
  assert.equal(v.sets[3].shownWeight, 220);
  APP.removeSet(s, ref(3, 1, 0, 3));
  assert.equal(APP.getMeso(s, 'cur').days['3|1'].exercises[0].sets.length, 3);
  assert.throws(() => APP.setReps(s, ref(3, 1, 9, 0), 1), /no exercise/);
  assert.throws(() => APP.setReps(s, ref(3, 1, 0, 9), 1), /no set/);
});

test('ensureDay: freezes the exercise list and set counts; untouched later weeks follow it', () => {
  const s = state();
  const d = APP.ensureDay(s, 'cur', 3, 1);
  assert.equal(APP.ensureDay(s, 'cur', 3, 1), d);
  assert.deepEqual(d.exercises.map((e) => [e.name, e.sets.length]), [['Bench Press', 2], ['Pullup', 2]]);
  assert.equal(d.bodyweight, 180);
  APP.removeExercise(s, ref(3, 1, 1));
  APP.setNote(s, ref(3, 1, 0), '  pause reps ');
  assert.deepEqual(APP.exerciseList(APP.getMeso(s, 'cur'), 4, 1), [{ name: 'Bench Press', note: 'pause reps' }]);
  APP.setNote(s, ref(3, 1, 0), null);
  assert.equal(APP.getMeso(s, 'cur').days['3|1'].exercises[0].note, '');
});

test('addExercise / replaceExercise / moveExercise', () => {
  const s = state();
  assert.equal(APP.addExercise(s, 'cur', 3, 1, '  '), 'Pick an exercise.');
  assert.equal(APP.addExercise(s, 'cur', 3, 1, ' Dip ', 0), null);
  let names = APP.getMeso(s, 'cur').days['3|1'].exercises.map((e) => e.name);
  assert.deepEqual(names, ['Dip', 'Bench Press', 'Pullup']);
  assert.ok(s.library.includes('Dip'));
  APP.moveExercise(s, ref(3, 1, 0), 1);
  APP.moveExercise(s, ref(3, 1, 0), -1); // already first: no-op
  APP.moveExercise(s, ref(3, 1, 2), 1); // already last: no-op
  names = APP.getMeso(s, 'cur').days['3|1'].exercises.map((e) => e.name);
  assert.deepEqual(names, ['Bench Press', 'Dip', 'Pullup']);
  assert.equal(APP.replaceExercise(s, ref(3, 1, 1), ''), 'Pick an exercise.');
  assert.equal(APP.replaceExercise(s, ref(3, 1, 1), 'Ring Dip'), null);
  const e = APP.getMeso(s, 'cur').days['3|1'].exercises[1];
  assert.equal(e.name, 'Ring Dip');
  assert.equal(e.sets.length, APP.DEFAULT_SETS);
  APP.logSet(s, ref(3, 1, 0, 0));
  assert.match(APP.replaceExercise(s, ref(3, 1, 0), 'Other'), /already logged/);
  APP.addToLibrary(s, '');
  APP.addToLibrary(s, 'Dip');
  assert.equal(s.library.filter((n) => n === 'Dip').length, 1);
});

test('replaceExercise with history keeps the model default set count', () => {
  const s = state();
  APP.replaceExercise(s, ref(3, 1, 1), 'Bench Press');
  // the day now has Bench Press twice; its default count comes from last week
  assert.equal(APP.getMeso(s, 'cur').days['3|1'].exercises[1].sets.length, 2);
});

test('setBodyweight: per day, becomes the default; bodyweight exercises follow it', () => {
  const s = state();
  APP.setBodyweight(s, 'cur', 3, 1, '182');
  assert.equal(s.bodyweight, 182);
  assert.equal(APP.dayView(s, 'cur', 3, 1).bodyweight, 182);
  assert.equal(APP.dayView(s, 'cur', 3, 2).bodyweight, 182);
  APP.setBodyweight(s, 'cur', 3, 1, '');
  assert.equal(s.bodyweight, 182);
  assert.equal(APP.dayView(s, 'cur', 3, 1).bodyweight, 182);
});

// ------------------------------------------------------------------ mesos

test('recommendedSeedWeek: last accumulation week when done, else latest done week', () => {
  const s = state();
  assert.equal(APP.recommendedSeedWeek(APP.getMeso(s, 'old')), 4);
  assert.equal(APP.recommendedSeedWeek(APP.getMeso(s, 'cur')), 1);
  const blank = APP.newBlankMeso(s, { dayLabels: ['A'] });
  assert.equal(APP.recommendedSeedWeek(blank), 4);
});

test('newMesoFrom: copies days and exercises, seeds week 1 with fallback, 3 sets each', () => {
  const s = state();
  const m = APP.newMesoFrom(s, 'old', { name: ' Next ' });
  assert.equal(m.name, 'Next');
  assert.equal(s.currentMesoId, m.id);
  assert.equal(m.seedWeek, 4);
  assert.equal(m.microRirs, '32108');
  const v1 = APP.dayView(s, m.id, 1, 1).exercises[0];
  assert.equal(v1.mode, 'seed');
  assert.equal(v1.sets.length, 3);
  assert.equal(v1.sets[0].shownWeight, 215);
  assert.equal(v1.sets[0].placeholder, '7'); // 9 - 2
  // Deadlift was skipped in week 4: seed falls back to week 3 (310 x 8 -> 6)
  const dl = APP.dayView(s, m.id, 1, 2).exercises[0];
  assert.equal(dl.mode, 'seed');
  assert.deepEqual([dl.sets[0].shownWeight, dl.sets[0].placeholder], [310, '6']);
  assert.equal(APP.seedFor(s, m, 2, 'Nothing'), null);
  const m2 = APP.newMesoFrom(s, 'cur', { seedWeek: 2, microRirs: '3218' });
  assert.equal(m2.name, 'Meso 4');
  assert.equal(m2.seedWeek, 2);
  assert.equal(APP.weekCount(m2), 4);
  assert.deepEqual(m2.plan[0].map((e) => e.name), ['Bench Press', 'Pullup']);
  assert.throws(() => APP.newMesoFrom(s, 'old', { microRirs: 'abc' }), /bad RIR pattern/);
  const m3 = APP.newMesoFrom(s, 'old', { seedOffset: 3 });
  assert.equal(APP.dayView(s, m3.id, 1, 1).exercises[0].sets[0].placeholder, '6');
});

test('seedFor: none without a source meso', () => {
  const s = state();
  const m = APP.newMesoFrom(s, 'old', {});
  s.mesos = s.mesos.filter((x) => x.id !== 'old');
  assert.equal(APP.seedFor(s, m, 1, 'Bench Press'), null);
  m.seedOffset = null;
  s.mesos.unshift(APP.getMeso(state(), 'old'));
  assert.equal(APP.seedFor(s, m, 1, 'Bench Press').offset, APP.DEFAULT_SEED_OFFSET);
});

test('newBlankMeso: empty days to fill; validation', () => {
  const s = APP.emptyState();
  const m = APP.newBlankMeso(s, { name: '', microRirs: '3218', dayLabels: ['Mon', ' ', 'Wed'] });
  assert.equal(m.name, 'Meso 1');
  assert.equal(m.daysPerWeek, 2);
  assert.deepEqual(APP.dayView(s, m.id, 1, 1).exercises, []);
  APP.addExercise(s, m.id, 1, 1, 'Squat');
  const sq = APP.dayView(s, m.id, 1, 1).exercises[0];
  assert.equal(sq.mode, 'none');
  assert.equal(sq.sets.length, 3);
  APP.setWeight(s, { mesoId: m.id, week: 1, day: 1, ex: 0, set: 0 }, 100);
  APP.setReps(s, { mesoId: m.id, week: 1, day: 1, ex: 0, set: 0 }, 10);
  APP.logSet(s, { mesoId: m.id, week: 1, day: 1, ex: 0, set: 0 });
  assert.equal(APP.dayView(s, m.id, 1, 1).exercises[0].sets[0].trend, 'increase');
  const w2 = APP.dayView(s, m.id, 2, 1).exercises[0];
  assert.equal(w2.mode, 'progress');
  assert.equal(w2.sets.length, 1);
  assert.equal(APP.dayView(s, m.id, 1, 2).label, 'Wed');
  assert.throws(() => APP.newBlankMeso(s, { dayLabels: [] }), /at least one day/);
  assert.throws(() => APP.newBlankMeso(s, { microRirs: 'x', dayLabels: ['a'] }), /bad RIR/);
  assert.throws(() => APP.newBlankMeso(APP.emptyState()), /at least one day/);
  assert.equal(APP.newBlankMeso(s, { microRirs: '', dayLabels: ['a'] }).microRirs, '32108');
});

test('setEnded and exerciseHistory', () => {
  const s = state();
  APP.setEnded(s, 'cur', true);
  assert.equal(APP.getMeso(s, 'cur').endedAt, APP.today());
  APP.setEnded(s, 'cur', false);
  assert.equal(APP.getMeso(s, 'cur').endedAt, null);
  const h = APP.exerciseHistory(s, 'Bench Press');
  assert.deepEqual(h.map((r) => [r.mesoId, r.week]), [['cur', 2], ['cur', 1], ['old', 5], ['old', 4], ['old', 3], ['old', 2], ['old', 1]]);
  assert.equal(h[2].deload, true);
  assert.deepEqual(h[0].sets, [{ weight: 215, reps: 8 }, { weight: 215, reps: 7 }]);
  assert.equal(h[0].label, 'Monday');
  assert.deepEqual(APP.exerciseHistory(s, 'Nope'), []);
});

test('helpers: num, dayKey, getMeso, clone, today', () => {
  assert.equal(APP.num(''), null);
  assert.equal(APP.num(null), null);
  assert.equal(APP.num('x'), null);
  assert.equal(APP.num('12.5'), 12.5);
  assert.equal(APP.dayKey(2, 3), '2|3');
  assert.equal(APP.getMeso(APP.emptyState(), 'x'), null);
  assert.match(APP.today(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(APP.today(new Date(2026, 0, 5)), '2026-01-05');
});

// ------------------------------------------------------------------ real data (skips without the export)

const EXPORT = path.join(import.meta.dirname, '..', '..', '..', 'data', 'raw', 'export', 'rp-training-data.json');
const MANUAL = path.join(import.meta.dirname, '..', '..', '..', 'data', 'raw', 'manual-log.csv');

test('real export: Meso 3 continues at week 4 day 4 with the targets RP showed', { skip: !fs.existsSync(EXPORT) && 'no export' }, () => {
  const rows = fs.existsSync(MANUAL) ? APP.parseCsv(fs.readFileSync(MANUAL, 'utf8')) : [];
  const s = APP.fromRpExport(JSON.parse(fs.readFileSync(EXPORT, 'utf8')), rows);
  const m = APP.getMeso(s, s.currentMesoId);
  assert.equal(m.name, 'Meso 3');
  assert.deepEqual(APP.currentDay(m), { week: 4, day: 4 });
  // Observed on RP's current-workout screen, 2026-12-06 (research/reports/05-rp-app-behavior.md).
  const rp = {
    'Deadlift': [[350, 5, 302, 353.5], [350, 5], [350, 5]],
    'Bulgarian Split Squat (Glute-Focused)': [[50, 13, 43.75, 56.25], [50, 13], [50, 11]],
    'Pulldown (Wide Grip)': [[165, 10, 140, 180], [165, 9], [165, 9]],
    'Dumbbell Lateral Raise': [[15, 10, 13.25, 16.75], [15, 10], [10, 8, 8.75, 10.75]],
    'Dumbbell Curl (Incline)': [[25, 13, 22, 28], [25, 13], [25, 12]],
  };
  const v = APP.dayView(s, m.id, 4, 4);
  assert.deepEqual(v.exercises.map((e) => e.name), Object.keys(rp));
  v.exercises.forEach((e) => {
    rp[e.name].forEach((want, i) => {
      const got = e.sets[i];
      assert.deepEqual([got.shownWeight, got.repsTarget], want.slice(0, 2), e.name + ' set ' + (i + 1));
      if (want.length > 2) assert.deepEqual([got.target.min, got.target.max], want.slice(2), e.name + ' range');
    });
  });
  // Deload week 5 day 1: first-set targets RP showed (set counts are the model default, not RP's).
  const d = APP.dayView(s, m.id, 5, 1);
  const first = Object.fromEntries(d.exercises.map((e) => [e.name, e.sets[0] && [e.sets[0].shownWeight, e.sets[0].placeholder]]));
  assert.deepEqual(first['Bench Press (Medium Grip)'], [205, '6']);
  assert.deepEqual(first['Bench Press (Incline, Medium Grip)'], [145, '5']);
  assert.deepEqual(first['JM Press'], [95, '6']);
  // RP showed 22.5 × 7; the app's dumbbells step by 5 lb (APP.appIncrement), so 0.9 × 25 rounds to 25.
  assert.deepEqual(first['Dumbbell Skullcrusher'], [25, '5']);
  assert.deepEqual(first['Pullup (Normal Grip)'], [196, '8 RIR']);
  assert.deepEqual(first['Barbell Upright Row'], [40, '10']);
  assert.equal(APP.recommendedSeedWeek(m), 3); // RP's copy screen recommended week 3
});

// ------------------------------------------------------------------ exercise catalog and library

test('exerciseInfo / modelEquipment / equipmentLabel', () => {
  assert.deepEqual(APP.exerciseInfo('deadlift'), { name: 'Deadlift', muscle: 'glutes', equipment: 'barbell', load: 'load' });
  assert.equal(APP.exerciseInfo('My Thing'), null);
  assert.equal(APP.exerciseInfo(null), null);
  // catalog types drive the model; pulldowns keep the model's 'machine'; unknown names use the model's guess
  assert.equal(APP.modelEquipment('V-Up (Weighted)'), 'bodyweight');
  assert.equal(APP.modelEquipment('Ab Wheel'), 'bodyweight');
  assert.equal(APP.modelEquipment('Dip Machine'), 'machine');
  assert.equal(APP.modelEquipment('Pulldown (Wide Grip)'), 'machine');
  assert.equal(APP.modelEquipment('Hack Squat'), 'machine');
  assert.equal(APP.modelEquipment('Smith Machine Row'), 'machine');
  assert.equal(APP.modelEquipment('Freemotion Y-Raises'), 'cable');
  assert.equal(APP.modelEquipment('Thrusters'), 'dumbbell');
  assert.equal(APP.modelEquipment('Ring Pushup'), 'bodyweight');
  assert.equal(APP.equipmentLabel('Pulldown (Wide Grip)'), 'Cable');
  assert.equal(APP.equipmentLabel('Smith Machine Row'), 'Smith machine');
  assert.equal(APP.equipmentLabel('Freemotion Y-Raises'), 'Freemotion');
  assert.equal(APP.equipmentLabel('Pullup (Wide Grip)'), 'Bodyweight');
  assert.equal(APP.equipmentLabel('Assisted Dip'), 'Assisted machine');
  assert.equal(APP.equipmentLabel('Ring Pushup'), 'Bodyweight');
  assert.equal(APP.equipmentLabel('Zercher Squat'), 'Barbell');
});

test('the catalog has unique names and known muscles', () => {
  const s = APP.emptyState();
  const all = APP.libraryEntries(s);
  assert.ok(all.length >= 300);
  assert.equal(new Set(all.map((e) => e.name.toLowerCase())).size, all.length);
  all.forEach((e) => assert.ok(APP.MUSCLES.includes(e.muscle), e.name));
});

test('libraryEntries / searchLibrary / addToLibrary / removeFromLibrary', () => {
  const s = state();
  APP.addToLibrary(s, '  Ring Pushup ');
  APP.addToLibrary(s, 'ring pushup'); // duplicate, other case
  APP.addToLibrary(s, 'deadlift'); // catalog name: not custom
  APP.addToLibrary(s, 'Ab Curl');
  assert.deepEqual(s.library, ['Ab Curl', 'Ring Pushup']);
  const custom = APP.libraryEntries(s).filter((e) => e.custom);
  assert.deepEqual(custom.map((e) => [e.name, e.removable, e.muscle]), [
    ['Ab Curl', true, null], ['Bench Press', false, null], ['Pullup', false, null], ['Ring Pushup', true, null]]);
  assert.deepEqual(APP.searchLibrary(s, 'pulldown wide').map((e) => e.name), ['Pulldown (Wide Grip)']);
  assert.ok(APP.searchLibrary(s, 'calves').every((e) => e.muscle === 'calves' || /calves/i.test(e.name)));
  assert.equal(APP.searchLibrary(s, '').length, APP.libraryEntries(s).length);
  APP.removeFromLibrary(s, 'Ab Curl');
  assert.deepEqual(s.library, ['Ring Pushup']);
  s.library.push('Deadlift'); // old states stored catalog names: never removable
  assert.equal(APP.libraryEntries(s).find((e) => e.name === 'Deadlift').removable, false);
});

test('dayView: catalog muscle and equipment label; catalog bodyweight exercises use bodyweight', () => {
  const s = state();
  APP.addExercise(s, 'cur', 3, 1, 'Ab Wheel');
  const v = APP.dayView(s, 'cur', 3, 1);
  const ab = v.exercises[2];
  assert.equal(ab.muscle, 'abs');
  assert.equal(ab.equipment, 'Bodyweight');
  assert.equal(ab.bodyweight, true);
  assert.equal(ab.sets[0].shownWeight, 180);
  assert.equal(v.exercises[0].muscle, null); // 'Bench Press' is not a catalog name
});

// ------------------------------------------------------------------ week phase, toggle, mesos, history groups

test('weekPhase: normal, final accumulation week, deload', () => {
  const m = APP.getMeso(state(), 'cur'); // 32108
  assert.deepEqual([1, 2, 3, 4, 5].map((w) => APP.weekPhase(m, w)), ['normal', 'normal', 'normal', 'final', 'deload']);
  assert.equal(APP.weekPhase({ microRirs: '3210' }, 4), 'final');
  assert.equal(APP.dayView(state(), 'cur', 4, 1).phase, 'final');
});

test('toggleSet logs a ready set and undoes a logged one', () => {
  const s = state();
  assert.equal(APP.toggleSet(s, ref(3, 1, 0, 0)), null);
  assert.equal(APP.getMeso(s, 'cur').days['3|1'].exercises[0].sets[0].status, 'complete');
  assert.equal(APP.toggleSet(s, ref(3, 1, 0, 0)), null);
  assert.equal(APP.getMeso(s, 'cur').days['3|1'].exercises[0].sets[0].status, 'ready');
});

test('renameMeso / makeCurrent / deleteMeso', () => {
  const s = state();
  assert.equal(APP.renameMeso(s, 'old', '  '), 'Enter a name.');
  assert.equal(APP.renameMeso(s, 'old', ' Winter '), null);
  assert.equal(APP.getMeso(s, 'old').name, 'Winter');
  APP.makeCurrent(s, 'old');
  assert.equal(s.currentMesoId, 'old');
  APP.makeCurrent(s, 'nope');
  assert.equal(s.currentMesoId, 'old');
  APP.deleteMeso(s, 'cur');
  assert.equal(s.currentMesoId, 'old');
  APP.deleteMeso(s, 'old');
  assert.equal(s.currentMesoId, null);
  assert.deepEqual(s.mesos, []);
});

test('groupByWeight merges consecutive sets at one weight', () => {
  assert.deepEqual(APP.groupByWeight([{ weight: 180, reps: 10 }, { weight: 180, reps: 9 }, { weight: 170, reps: 12 }, { weight: 180, reps: 8 }]),
    [{ weight: 180, reps: [10, 9] }, { weight: 170, reps: [12] }, { weight: 180, reps: [8] }]);
  assert.deepEqual(APP.groupByWeight([]), []);
});

test('muscleRuns: consecutive same-muscle exercises share a group; custom names stand alone', () => {
  const ex = (name, muscle) => ({ name, muscle });
  const runs = APP.muscleRuns([ex('A', 'back'), ex('B', 'back'), ex('C', null), ex('D', null), ex('E', 'biceps'), ex('F', 'back')]);
  assert.deepEqual(runs.map((g) => [g.muscle, g.exercises.map((e) => e.name).join('')]),
    [['back', 'AB'], [null, 'C'], [null, 'D'], ['biceps', 'E'], ['back', 'F']]);
  assert.deepEqual(APP.muscleRuns([]), []);
  // RP filed Deadlift under glutes; Barbell Curl (Narrow Grip) is a catalog biceps exercise
  assert.equal(APP.exerciseInfo('Deadlift').muscle, 'glutes');
  assert.equal(APP.exerciseInfo('barbell curl (narrow grip)').muscle, 'biceps');
});

test('appIncrement and the rep cap: loaded lifts move up a weight instead of passing REP_CAP reps', () => {
  assert.equal(APP.appIncrement('dumbbell', 20), 5);
  assert.equal(APP.appIncrement('dumbbell', 22.5), null);
  assert.equal(APP.appIncrement('barbell', 45), null);
  const s = APP.emptyState();
  const m = APP.newBlankMeso(s, { name: 'Cap', microRirs: '328', dayLabels: ['A'] });
  ['Dumbbell Lateral Raise', 'Dumbbell Curl (Incline)', 'Barbell Upright Row'].forEach((n) => APP.addExercise(s, m.id, 1, 1, n));
  [[15, 15], [20, 15], [45, 15]].forEach(([w, r], ex) => {
    for (let set = 0; set < 3; set++) {
      const ref = { mesoId: m.id, week: 1, day: 1, ex, set };
      APP.setWeight(s, ref, w); APP.setReps(s, ref, r); APP.logSet(s, ref);
    }
  });
  const v = APP.dayView(s, m.id, 2, 1);
  assert.deepEqual(v.exercises.map((e) => [e.sets[0].shownWeight, e.sets[0].placeholder]),
    [[20, '2 RIR'], [25, '6'], [50, '12']]);
});

test('dayDates / lastDone: real dates from set times, spanning days, fallback to the day date', () => {
  const s = state();
  const m = APP.getMeso(s, 'cur');
  assert.deepEqual(APP.dayDates(m, 1, 1), [APP.localDate('2026-01-01T12:00:00Z')]);
  assert.deepEqual(APP.dayDates(m, 3, 1), []);
  assert.equal(APP.lastDone(m, 1, 1), null);
  assert.deepEqual(APP.lastDone(m, 3, 1), { week: 2, date: APP.localDate('2026-01-02T12:00:00Z') });
  APP.logSet(s, ref(3, 1, 0, 0), new Date(2026, 2, 5, 23, 0));
  APP.logSet(s, ref(3, 1, 0, 1), new Date(2026, 2, 6, 9, 0));
  assert.deepEqual(APP.dayDates(m, 3, 1), ['2026-03-05', '2026-03-06']);
  assert.deepEqual(APP.gridView(m).weeks[2].days[0].dates, ['2026-03-05', '2026-03-06']);
  const v = APP.dayView(s, 'cur', 3, 1);
  assert.deepEqual([v.dates.length, v.lastDone.week], [2, 2]);
  // older data without set times: the day's date
  m.days['3|1'].exercises[0].sets.forEach((x) => { delete x.at; });
  assert.deepEqual(APP.dayDates(m, 3, 1), ['2026-03-05']);
  // unlog and skip clear the time
  APP.logSet(s, ref(3, 1, 0, 0), new Date(2026, 2, 7));
  APP.unlogSet(s, ref(3, 1, 0, 0));
  assert.equal('at' in m.days['3|1'].exercises[0].sets[0], false);
  assert.equal(APP.daysBetween('2026-03-05', '2026-03-14'), 9);
});

test('supersets: link with next, carry to later weeks and new mesos, unlink on move/remove/insert', () => {
  const s = APP.emptyState();
  const m = APP.newBlankMeso(s, { name: 'SS', microRirs: '328', dayLabels: ['A'] });
  ['Barbell Upright Row', 'Pullup (Normal Grip)', 'Dumbbell Curl (Incline)', 'Bench Press (Medium Grip)'].forEach((n) => APP.addExercise(s, m.id, 1, 1, n));
  const r = (ex) => ({ mesoId: m.id, week: 1, day: 1, ex });
  const flags = (w = 1) => APP.dayView(s, m.id, w, 1).exercises.map((e) => (e.superset ? 'S' : '-') + (e.supersetNext ? 'n' : '-'));
  assert.equal(APP.setSuperset(s, r(3), true), 'No exercise below to superset with.');
  APP.setSuperset(s, r(0), true);
  APP.setSuperset(s, r(1), true);
  assert.deepEqual(flags(), ['-n', 'Sn', 'S-', '--']);
  // later (untouched) weeks and a new meso keep the chain
  assert.deepEqual(flags(2), ['-n', 'Sn', 'S-', '--']);
  const m2 = APP.newMesoFrom(s, m.id, { seedWeek: 1 });
  assert.deepEqual(APP.dayView(s, m2.id, 1, 1).exercises.map((e) => e.superset), [false, true, true, false]);
  // removing the middle closes the chain; removing the first frees its partner
  const c = APP.clone(s);
  APP.removeExercise(c, r(1));
  assert.deepEqual(APP.dayView(c, m.id, 1, 1).exercises.map((e) => e.superset), [false, true, false]);
  APP.removeExercise(c, r(0));
  assert.deepEqual(APP.dayView(c, m.id, 1, 1).exercises.map((e) => e.superset), [false, false]);
  // moving an exercise takes it out of its superset
  APP.moveExercise(s, r(1), 1);
  assert.deepEqual(flags(), ['--', '--', '--', '--']);
  APP.setSuperset(s, r(0), true);
  APP.addExercise(s, m.id, 1, 1, 'Dumbbell Lateral Raise', 1);
  assert.deepEqual(flags(), ['--', '--', '--', '--', '--']);
  APP.setSuperset(s, r(0), true);
  APP.setSuperset(s, r(0), false);
  assert.deepEqual(flags()[0], '--');
});

test('timer: rest since the last set, exercise clock from the previous exercise, supersets as one, idle stop', () => {
  const s = APP.emptyState();
  const m = APP.newBlankMeso(s, { name: 'T', microRirs: '328', dayLabels: ['A'] });
  ['Bench Press (Medium Grip)', 'Barbell Upright Row', 'Pullup (Normal Grip)'].forEach((n) => APP.addExercise(s, m.id, 1, 1, n));
  APP.setSuperset(s, { mesoId: m.id, week: 1, day: 1, ex: 1 }, true);
  const t0 = Date.UTC(2026, 2, 5, 18, 0);
  const min = 60e3;
  const log = (ex, set, at) => {
    const ref = { mesoId: m.id, week: 1, day: 1, ex, set };
    APP.setWeight(s, ref, 100); APP.setReps(s, ref, 8);
    assert.equal(APP.logSet(s, ref, new Date(at)), null);
  };
  assert.equal(APP.timerView(m, 1, 1, t0), null);
  assert.equal(APP.timerView(m, 2, 1, t0), null);
  log(0, 0, t0);
  assert.deepEqual(APP.timerView(m, 1, 1, t0 + min), { restStart: t0, exercise: 'Bench Press (Medium Grip)', exerciseStart: t0 });
  log(0, 1, t0 + 3 * min);
  log(0, 2, t0 + 6 * min);
  // bench done: the next exercise (a superset) starts its clock at the end of bench
  const next = APP.timerView(m, 1, 1, t0 + 7 * min);
  assert.deepEqual(next, { restStart: t0 + 6 * min, exercise: 'Barbell Upright Row + Pullup (Normal Grip)', exerciseStart: t0 + 6 * min });
  log(1, 0, t0 + 8 * min);
  log(2, 0, t0 + 9 * min);
  assert.equal(APP.timerView(m, 1, 1, t0 + 10 * min).exerciseStart, t0 + 6 * min);
  assert.deepEqual(APP.activeTimer(s, t0 + 10 * min), { week: 1, day: 1, ...APP.timerView(m, 1, 1, t0 + 10 * min) });
  // idle for 30 min: stopped
  assert.equal(APP.timerView(m, 1, 1, t0 + 40 * min), null);
  assert.equal(APP.activeTimer(s, t0 + 40 * min), null);
  // durations: bench 6 min (first set has no earlier log); superset unfinished
  let v = APP.dayView(s, m.id, 1, 1);
  assert.deepEqual(v.exercises.map((e) => e.duration), [6 * min, null, null]);
  ['1|1', '1|2', '2|1', '2|2'].forEach((k) => { const [ex, set] = k.split('|').map(Number); log(ex, set, t0 + (10 + ex + set) * min); });
  v = APP.dayView(s, m.id, 1, 1);
  assert.deepEqual(v.exercises.map((e) => e.duration), [6 * min, 8 * min, null]);
  // finished day: no timer; a day split across dates restarts the clock at its own first set
  assert.equal(APP.timerView(m, 1, 1, t0 + 15 * min), null);
  assert.deepEqual(APP.exerciseDurations(null), []);
  assert.equal(APP.activeTimer(APP.emptyState()), null);
});

test('exerciseDurations: a long break restarts the clock; untimed or single instant sets give none', () => {
  const ex = (name, sets, superset) => ({ name, note: '', ...(superset ? { superset } : {}), sets });
  const c = (at) => ({ status: 'complete', weight: 1, reps: 1, at: new Date(at).toISOString() });
  const t0 = Date.UTC(2026, 2, 5);
  const d = { exercises: [ex('A', [c(t0)]), ex('B', [c(t0 + 3600e3), c(t0 + 3720e3)]), ex('C', [{ status: 'complete', weight: 1, reps: 1 }])] };
  assert.deepEqual(APP.exerciseDurations(d), [null, 120e3, null]);
});

test('weightWarning: only a weight more than 15% from the target, on ready loaded sets', () => {
  const set = (weight, target, status = 'ready') => ({ status, weight, shownWeight: weight == null ? target : weight, target: { weight: target } });
  const loaded = { bodyweight: false };
  assert.equal(APP.weightWarning(loaded, set(185, 165)), null);
  assert.equal(APP.weightWarning(loaded, set(198, 165)), 'Logged 198 lb; target was 165 lb.');
  assert.equal(APP.weightWarning(loaded, set(100, 165)), 'Logged 100 lb; target was 165 lb.');
  assert.equal(APP.weightWarning(loaded, set(null, 165)), null);
  assert.equal(APP.weightWarning(loaded, set(300, null)), null);
  assert.equal(APP.weightWarning(loaded, set(300, 165, 'complete')), null);
  assert.equal(APP.weightWarning({ bodyweight: true }, set(300, 165)), null);
});
