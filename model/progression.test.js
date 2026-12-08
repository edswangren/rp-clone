// Unit tests for model/progression.js. Run: npm test   (coverage: npm run test:coverage)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const M = require('./progression.js');

const set = (week, setPos, weight, reps, status = 'complete') => ({ week, setPos, weight, reps, status });

// ------------------------------------------------------------------ constants & rounding

test('constants match the fitted model', () => {
  assert.equal(M.REP_PCT, 0.025);
  assert.equal(M.DEFAULT_STEP_PCT, 0.025);
  assert.deepEqual(M.STEP_PCT_OVERRIDES, { 'Bench Press (Close Grip)': 0.019, 'JM Press': 0.019 });
  assert.equal(M.MIN_REPS, 5);
  assert.equal(M.LOW_REP_BACKOFF, 0.95);
  assert.equal(M.RANGE_MIN_FRAC, 0.875);
  assert.equal(M.RANGE_MAX_REPS, 5);
  assert.equal(M.RANGE_ROUNDING, 0.25);
  assert.equal(M.DELOAD_FIRST_HALF_FRAC, 0.9);
  assert.equal(M.DELOAD_SECOND_HALF_FRAC, 0.5);
  assert.equal(M.DEFAULT_SEED_OFFSET, 2);
  assert.equal(M.DEFAULT_DAYS_PER_WEEK, 4);
  assert.equal(M.DEFAULT_DAY_INDEX, 1);
});

test('mround: nearest multiple, halves up, float-safe', () => {
  assert.equal(M.mround(194.75, 5), 195);
  assert.equal(M.mround(202.5, 5), 205);        // exact half -> up (Sheets MROUND)
  assert.equal(M.mround(46.125, 5), 45);
  assert.equal(M.mround(148.625, 2.5), 147.5);
  assert.equal(M.mround(153.75, 2.5), 155);      // half -> up
  assert.equal(M.mround(0.1 + 0.2, 0.1), 0.3);  // no float noise in the result
  assert.equal(M.mround(0, 5), 0);
});

test('floorTo / ceilTo', () => {
  assert.equal(M.floorTo(353.625, 5), 350);
  assert.equal(M.floorTo(350, 5), 350);          // exact multiple stays
  assert.equal(M.floorTo(231.12499999999997, 0.25), 231);
  assert.equal(M.ceilTo(188.125, 0.25), 188.25);
  assert.equal(M.ceilTo(171.5, 0.25), 171.5);    // exact multiple stays
  assert.equal(M.ceilTo(0, 0.25), 0);
});

test('roundHalfUp', () => {
  assert.equal(M.roundHalfUp(7.5), 8);
  assert.equal(M.roundHalfUp(7.49), 7);
  assert.equal(M.roundHalfUp(9.86), 10);
  assert.equal(M.roundHalfUp(0), 0);
});

// ------------------------------------------------------------------ week info

test('weekInfo / targetRir from microRirs', () => {
  assert.deepEqual(M.weekInfo('32108', 1), { week: 1, rir: 3, isDeload: false, weeks: 5, accumulationWeeks: 4 });
  assert.deepEqual(M.weekInfo(32108, 4), { week: 4, rir: 0, isDeload: false, weeks: 5, accumulationWeeks: 4 });
  assert.deepEqual(M.weekInfo('32108', 5), { week: 5, rir: null, isDeload: true, weeks: 5, accumulationWeeks: 4 });
  assert.equal(M.weekInfo('33221108', 2).rir, 3);  // repeated RIR weeks
  assert.equal(M.weekInfo('33221108', 8).isDeload, true);
  assert.equal(M.weekInfo('3210', 4).accumulationWeeks, 4); // no deload digit
  assert.equal(M.weekInfo('32108', 6), null);        // past the end
  assert.equal(M.weekInfo('32108', 0), null);
  assert.equal(M.targetRir('32108', 2), 2);
  assert.equal(M.targetRir('32108', 5), null);
  assert.equal(M.targetRir('32108', 9), null);
});

// ------------------------------------------------------------------ equipment & increments

test('equipmentFromName', () => {
  const cases = {
    'Pullup (Normal Grip)': 'bodyweight', 'Pushup (Deficit)': 'bodyweight', 'Hanging Knee Raise': 'bodyweight',
    'Cable Triceps Pushdown (Bar)': 'cable', 'Pulldown (Wide Grip)': 'machine', 'Leg Press': 'machine',
    'Dumbbell Lateral Raise': 'dumbbell', 'Bulgarian Split Squat (Glute-Focused)': 'dumbbell',
    'Barbell Squat (High Bar)': 'barbell', 'Bench Press (Close Grip)': 'barbell', 'Deadlift': 'barbell',
    'JM Press': 'barbell', 'Thrusters': 'barbell', '': 'barbell',
  };
  for (const [name, eq] of Object.entries(cases)) assert.equal(M.equipmentFromName(name), eq, name);
});

test('defaultIncrement by equipment and weight, including band edges', () => {
  assert.equal(M.defaultIncrement('barbell', 45), 5);
  assert.equal(M.defaultIncrement('dumbbell', 25), 2.5);   // exactly 25 -> 2.5
  assert.equal(M.defaultIncrement('dumbbell', 27.5), 5);
  assert.equal(M.defaultIncrement('dumbbell', 10), 2.5);
  assert.equal(M.defaultIncrement('machine', 147.5), 2.5);
  assert.equal(M.defaultIncrement('machine', 150), 5);     // exactly 150 -> 5
  assert.equal(M.defaultIncrement('cable', 35), 5);
  assert.equal(M.defaultIncrement('bodyweight', 196), 0);
  assert.equal(M.defaultIncrement('kettlebell', 50), 5);   // unknown -> 5
});

test('stepPctFor: overrides, default, custom table', () => {
  assert.equal(M.stepPctFor('Bench Press (Close Grip)'), 0.019);
  assert.equal(M.stepPctFor('JM Press'), 0.019);
  assert.equal(M.stepPctFor('Deadlift'), 0.025);
  assert.equal(M.stepPctFor('Deadlift', { Deadlift: 0.03 }), 0.03);
  assert.equal(M.stepPctFor('JM Press', {}), 0.025);
  assert.equal(M.stepPctFor('toString'), 0.025);           // no prototype leakage
});

// ------------------------------------------------------------------ source selection

test('isCompletedSet: degenerate inputs', () => {
  assert.equal(M.isCompletedSet(set(1, 1, 100, 8)), true);
  assert.equal(M.isCompletedSet(set(1, 1, 100, 8, 'skipped')), false);
  assert.equal(M.isCompletedSet(set(1, 1, 100, 8, 'ready')), false);
  assert.equal(M.isCompletedSet(set(1, 1, 100, 0)), false);
  assert.equal(M.isCompletedSet(set(1, 1, 100, -1)), false);
  assert.equal(M.isCompletedSet(set(1, 1, 100, null)), false);
  assert.equal(M.isCompletedSet(set(1, 1, null, 8)), false);
  assert.equal(M.isCompletedSet(set(1, 1, 0, 8)), true);    // 0 lb is a weight (e.g. empty machine)
  assert.equal(M.isCompletedSet(null), false);
  assert.equal(M.isCompletedSet(undefined), false);
});

test('orderSourceSets: position order, reps sorted high->low within equal weights', () => {
  // pullups 8,9,6,8,7 (all bodyweight) -> 9,8,8,7,6
  const pu = [8, 9, 6, 8, 7].map((r, i) => set(1, i + 1, 195, r));
  assert.deepEqual(M.orderSourceSets(pu).map((s) => s.reps), [9, 8, 8, 7, 6]);
  // DB row 60,60,70,70,70: positions keep their weights
  const row = [set(1, 1, 60, 13), set(1, 2, 60, 13), set(1, 3, 70, 8), set(1, 4, 70, 9), set(1, 5, 70, 8)];
  assert.deepEqual(M.orderSourceSets(row).map((s) => `${s.weight}x${s.reps}`), ['60x13', '60x13', '70x9', '70x8', '70x8']);
  // unsorted input positions, skipped sets dropped, input not mutated
  const mixed = [set(1, 3, 210, 6), set(1, 1, 230, 6), set(1, 2, 210, 8), set(1, 4, 210, 7, 'skipped')];
  assert.deepEqual(M.orderSourceSets(mixed).map((s) => `${s.setPos}:${s.weight}x${s.reps}`), ['1:230x6', '2:210x8', '3:210x6']);
  assert.equal(mixed[0].reps, 6);
  assert.deepEqual(M.orderSourceSets([]), []);
  assert.deepEqual(M.orderSourceSets([set(1, 1, 50, 10, 'skipped')]), []);
});

test('findSource: previous week, skip fallback, none', () => {
  const h = [set(1, 1, 25, 14), set(1, 2, 25, 12), set(2, 1, 25, null, 'skipped'), set(2, 2, 25, -1, 'skipped')];
  assert.deepEqual(M.findSource(h, 2), { week: 1, skipped: false, sets: [{ setPos: 1, weight: 25, reps: 14 }, { setPos: 2, weight: 25, reps: 12 }] });
  const s3 = M.findSource(h, 3);
  assert.equal(s3.week, 1); assert.equal(s3.skipped, true);
  assert.equal(M.findSource(h, 5).skipped, true);           // several weeks back
  assert.equal(M.findSource(h, 1), null);                   // first week: nothing earlier
  assert.equal(M.findSource([], 3), null);                  // empty history
  assert.equal(M.findSource([set(1, 1, 25, 0, 'skipped')], 2), null); // only skipped sets
  // a week missing entirely from history also counts as a gap
  assert.equal(M.findSource([set(1, 1, 50, 10)], 3).skipped, true);
});

// ------------------------------------------------------------------ per-set rules

test('weightRange: inward rounding, cap, negative base, custom repPct', () => {
  assert.deepEqual(M.weightRange(215, 8), { min: 188.25, max: 231 });       // 188.125 up, 231.125 down
  assert.deepEqual(M.weightRange(225, 8), { min: 197, max: 241.75 });
  assert.deepEqual(M.weightRange(80, 13), { min: 70, max: 90 });            // capped at +12.5%
  assert.deepEqual(M.weightRange(355, 3), { min: 310.75, max: 337.25 });     // base < 5 -> below w0
  assert.deepEqual(M.weightRange(100, 5), { min: 87.5, max: 100 });
  assert.deepEqual(M.weightRange(100, 7, 0.05), { min: 87.5, max: 110 });
});

test('expectedReps', () => {
  assert.equal(M.expectedReps(100, 100, 8, 1), 9);
  assert.ok(Math.abs(M.expectedReps(102.5, 100, 8, 1) - 8) < 1e-9);
  assert.ok(Math.abs(M.expectedReps(165, 180, 9, -2) - 10.3333) < 1e-3);
  assert.equal(M.expectedReps(50, 50, 10, 0), 10);
});

test('nextSetTarget: +2.5% load keeps reps', () => {
  assert.deepEqual(M.nextSetTarget({ w0: 190, r0: 11, increment: 5 }), { weight: 195, reps: 11, min: 166.25, max: 213.75 });
});

test('nextSetTarget: weight rounds back to W0 -> +1 rep', () => {
  assert.deepEqual(M.nextSetTarget({ w0: 45, r0: 12, increment: 5 }), { weight: 45, reps: 13, min: 39.5, max: 50.5 });
  assert.equal(M.nextSetTarget({ w0: 80, r0: 13, increment: 5 }).reps, 14);
});

test('nextSetTarget: R0 = 5 rounds the load DOWN (never exceeds the 5-rep max)', () => {
  assert.equal(M.nextSetTarget({ w0: 345, r0: 5, increment: 5 }).weight, 350);   // MROUND would give 355
  assert.equal(M.nextSetTarget({ w0: 345, r0: 5, increment: 5 }).reps, 5);
  assert.equal(M.nextSetTarget({ w0: 185, r0: 5, increment: 5 }).weight, 185);   // 189.6 -> 185
  assert.equal(M.nextSetTarget({ w0: 346, r0: 6, increment: 5 }).weight, 355);   // R0=6 uses MROUND
});

test('nextSetTarget: R0 < 5 backs off ~5%, blank reps and window', () => {
  assert.deepEqual(M.nextSetTarget({ w0: 355, r0: 4, increment: 5 }), { weight: 335, reps: null, min: null, max: null });
  assert.equal(M.nextSetTarget({ w0: 60, r0: 3, increment: 5 }).weight, 55);
  assert.equal(M.nextSetTarget({ w0: 205, r0: 1, increment: 5 }).weight, 195);
});

test('nextSetTarget: skipped previous week repeats last performance', () => {
  assert.deepEqual(M.nextSetTarget({ w0: 45, r0: 12, skipped: true, increment: 5 }), { weight: 45, reps: 12, min: 39.5, max: 50.5 });
  // skip also bypasses the R0<5 back-off and keeps reps when >= 5
  assert.deepEqual(M.nextSetTarget({ w0: 200, r0: 4, skipped: true, increment: 5 }), { weight: 200, reps: null, min: 175, max: 195 });
  assert.equal(M.nextSetTarget({ w0: 200, r0: 5, skipped: true, increment: 5 }).reps, 5);
});

test('nextSetTarget: bodyweight', () => {
  assert.deepEqual(M.nextSetTarget({ w0: 196, r0: 7, bodyweight: true, bodyweightNow: 196 }), { weight: 196, reps: 8, min: 196, max: 196 });
  assert.equal(M.nextSetTarget({ w0: 196, r0: 7, bodyweight: true }).weight, 196);            // defaults to w0
  assert.equal(M.nextSetTarget({ w0: 195, r0: 11, bodyweight: true, bodyweightNow: 198 }).reps, 11); // 12 - 0.6
  assert.equal(M.nextSetTarget({ w0: 195, r0: 4, bodyweight: true }).reps, null);              // R0<5 -> blank
  assert.equal(M.nextSetTarget({ w0: 195, r0: 4, bodyweight: true }).weight, 195);
  assert.equal(M.nextSetTarget({ w0: 198, r0: 7, bodyweight: true, skipped: true }).reps, 7);
});

test('nextSetTarget: extra set (more prescribed than done) -> weight only', () => {
  assert.deepEqual(M.nextSetTarget({ w0: 145, r0: 10, increment: 2.5, extra: true }), { weight: 147.5, reps: null, min: 127, max: 163 });
  assert.equal(M.nextSetTarget({ w0: 198, r0: 7, bodyweight: true, extra: true }).reps, null);
});

test('nextSetTarget: per-exercise step and default step', () => {
  assert.equal(M.nextSetTarget({ w0: 125, r0: 11, increment: 5 }).weight, 130);
  assert.deepEqual(M.nextSetTarget({ w0: 125, r0: 11, increment: 5, stepPct: 0.019 }), { weight: 125, reps: 12, min: 109.5, max: 140.5 });
  assert.equal(M.nextSetTarget({ w0: 135, r0: 9, increment: 5, stepPct: 0.019 }).weight, 140);
});

test('nextSetTarget: rep target below 5 becomes blank', () => {
  // 100x5 -> big custom jump: reps 5+1-4 = 2 -> blank
  assert.equal(M.nextSetTarget({ w0: 100, r0: 6, increment: 10, stepPct: 0.1 }).reps, null);
});

test('repsAtWeight: user overrides the weight', () => {
  // BOR target 200 from 195x7, user logged 175 -> 12
  const t = M.nextSetTarget({ w0: 195, r0: 7, increment: 5 });
  assert.equal(M.repsAtWeight({ w: 175, w0: 195, r0: 7, min: t.min, max: t.max }), 12);
  // squat target 205 from 200x7, logged 215 -> 5
  assert.equal(M.repsAtWeight({ w: 215, w0: 200, r0: 7, min: 175, max: 215 }), 5);
  // outside the window -> blank (JM press: logged 105, window 118.25..151.75)
  assert.equal(M.repsAtWeight({ w: 105, w0: 135, r0: 9, min: 118.25, max: 151.75 }), null);
  assert.equal(M.repsAtWeight({ w: 160, w0: 135, r0: 9, min: 118.25, max: 151.75 }), null);
  // window edges are inclusive
  assert.equal(M.repsAtWeight({ w: 151.75, w0: 135, r0: 9, min: 118.25, max: 151.75 }), 5);
  // no window given -> no range check
  assert.equal(M.repsAtWeight({ w: 105, w0: 135, r0: 9 }), 19);
  // after a skip: no +1
  assert.equal(M.repsAtWeight({ w: 25, w0: 25, r0: 12, skipped: true }), 12);
  // explicit bump (seeded week 1, offset 2): BOR 180x9 -> logged 165 -> 10
  assert.equal(M.repsAtWeight({ w: 165, w0: 180, r0: 9, bump: -2 }), 10);
  // R0 < 5 with progression -> blank; extra -> blank; result < 5 -> blank
  assert.equal(M.repsAtWeight({ w: 335, w0: 355, r0: 4 }), null);
  assert.equal(M.repsAtWeight({ w: 335, w0: 355, r0: 4, skipped: true }), 6);   // 4 + 2.25
  assert.equal(M.repsAtWeight({ w: 150, w0: 145, r0: 10, extra: true }), null);
  assert.equal(M.repsAtWeight({ w: 120, w0: 100, r0: 6 }), null);
});

// ------------------------------------------------------------------ deload

test('deloadHalf by day position', () => {
  assert.deepEqual([1, 2, 3, 4].map((d) => M.deloadHalf(d, 4)), ['first', 'first', 'second', 'second']);
  assert.deepEqual([1, 2, 3].map((d) => M.deloadHalf(d, 3)), ['first', 'first', 'second']);
  assert.equal(M.deloadHalf(1, 1), 'first');
});

test('deloadSetTarget: first half ~90% load, about half the reps', () => {
  assert.deepEqual(M.deloadSetTarget({ w0: 215, r0: 10, half: 'first', increment: 5 }), { weight: 195, reps: 7, min: 170.75, max: 204.75 });
  assert.deepEqual(M.deloadSetTarget({ w0: 240, r0: 8, half: 'first', increment: 5 }), { weight: 215, reps: 6, min: 188.25, max: 220.25 });
  assert.equal(M.deloadSetTarget({ w0: 20, r0: 10, half: 'first', increment: 2.5 }).weight, 17.5);
  assert.equal(M.deloadSetTarget({ w0: 25, r0: 10, half: 'first', increment: 2.5 }).weight, 22.5);
  assert.deepEqual(M.deloadSetTarget({ w0: 60, r0: 8, half: 'first', increment: 5 }), { weight: 55, reps: 5, min: 48.25, max: 55 });
});

test('deloadSetTarget: second half 50% load', () => {
  assert.deepEqual(M.deloadSetTarget({ w0: 80, r0: 14, half: 'second', increment: 5 }), { weight: 40, reps: 6, min: 35, max: 41 });
  assert.equal(M.deloadSetTarget({ w0: 355, r0: 5, half: 'second', increment: 5 }).weight, 180);
  assert.equal(M.deloadSetTarget({ w0: 25, r0: 17, half: 'second', increment: 2.5 }).reps, 7);
});

test('deloadSetTarget: bodyweight, extra, blank reps', () => {
  assert.deepEqual(M.deloadSetTarget({ w0: 195, r0: 12, half: 'first', bodyweight: true }), { weight: 195, reps: 6, min: 195, max: 195 });
  assert.equal(M.deloadSetTarget({ w0: 198, r0: 9, half: 'second', bodyweight: true, bodyweightNow: 198 }).reps, null); // 4.7 -> 4 -> blank
  const ex = M.deloadSetTarget({ w0: 215, r0: 10, half: 'first', increment: 5, extra: true });
  assert.deepEqual(ex, { weight: 195, reps: null, min: 170.75, max: 195 }); // blank reps -> window base 5
});

test('deloadSetCount', () => {
  assert.equal(M.deloadSetCount(5), 2);
  assert.equal(M.deloadSetCount(3), 2);
  assert.equal(M.deloadSetCount(2), 2);
  assert.equal(M.deloadSetCount(1), 1);
  assert.equal(M.deloadSetCount(0), 1);
});

// ------------------------------------------------------------------ seeding

test('seedSetTarget: same weight, reps minus offset', () => {
  assert.deepEqual(M.seedSetTarget({ w0: 215, r0: 10 }), { weight: 215, reps: 8, min: 188.25, max: 231 });
  assert.deepEqual(M.seedSetTarget({ w0: 200, r0: 11, offset: 3 }), { weight: 200, reps: 8, min: 175, max: 215 });
  assert.deepEqual(M.seedSetTarget({ w0: 355, r0: 5 }), { weight: 355, reps: null, min: 310.75, max: 337.25 }); // 3 < 5 -> blank
  assert.equal(M.seedSetTarget({ w0: 80, r0: 14, extra: true }).reps, null);
});

test('seedSetTarget: bodyweight adjusts reps for a bodyweight change', () => {
  assert.deepEqual(M.seedSetTarget({ w0: 195, r0: 11, offset: 3, bodyweight: true, bodyweightNow: 198 }), { weight: 198, reps: 7, min: 198, max: 198 });
  assert.equal(M.seedSetTarget({ w0: 195, r0: 8, offset: 3, bodyweight: true, bodyweightNow: 198 }).reps, null);
  assert.equal(M.seedSetTarget({ w0: 198, r0: 9, bodyweight: true }).weight, 198);
});

// ------------------------------------------------------------------ labels

test('overloadLabel', () => {
  assert.equal(M.overloadLabel({ weight: 225, reps: 7, w0: 220, r0: 8 }), 'decrease');  // 7.91 < 8
  assert.equal(M.overloadLabel({ weight: 230, reps: 8, w0: 225, r0: 7 }), 'increase');
  assert.equal(M.overloadLabel({ weight: 25, reps: 13, w0: 25, r0: 13 }), 'maintain');
  assert.equal(M.overloadLabel({ weight: 220, reps: 8, w0: 215, r0: 8 }), 'increase');  // hit target
  // week 1 of a seeded meso: compare with target - 1
  assert.equal(M.overloadLabel({ weight: 225, reps: 8, repsTarget: 9 }), 'maintain');
  assert.equal(M.overloadLabel({ weight: 145, reps: 8, repsTarget: 10 }), 'decrease');
  assert.equal(M.overloadLabel({ weight: 215, reps: 8, repsTarget: 8 }), 'increase');
  assert.equal(M.overloadLabel({ weight: 355, reps: 4, repsTarget: null }), 'increase');
  assert.equal(M.overloadLabel({ weight: 195, reps: 7, w0: 215, r0: 10, deload: true }), null);
});

// ------------------------------------------------------------------ table-driven real rows

// Real rows from the export (M2 = "New workout plan (copy)", M3 = "Meso 3"): last logged set -> RP's target.
const REAL = [
  { id: 'M3 DB press w1->w2 (80x12 -> 80x13)', w0: 80, r0: 12, eq: 'dumbbell', exp: [80, 13, 70, 90] },
  { id: 'M3 DB press w2->w3 (80x13 -> 80x14)', w0: 80, r0: 13, eq: 'dumbbell', exp: [80, 14, 70, 90] },
  { id: 'M3 DB press missed target: did 80x9 vs 11 -> 80x10', w0: 80, r0: 9, eq: 'dumbbell', exp: [80, 10, 70, 90] },
  { id: 'M3 BOR w2->w3 (170x10 -> 175x10)', w0: 170, r0: 10, eq: 'barbell', exp: [175, 10, 148.75, 191.25] },
  { id: 'M3 BOR w2->w3 s2 (170x9 -> 175x9)', w0: 170, r0: 9, eq: 'barbell', exp: [175, 9, 148.75, 191.25] },
  { id: 'M3 BOR w3->w4 (175x10 -> 180x10)', w0: 175, r0: 10, eq: 'barbell', exp: [180, 10, 153.25, 196.75] },
  { id: 'M3 bench w1->w2 (215x8 -> 220x8)', w0: 215, r0: 8, eq: 'barbell', exp: [220, 8, 188.25, 236.5] },
  { id: 'M3 bench w1->w2 s3 (215x6 -> 220x6)', w0: 215, r0: 6, eq: 'barbell', exp: [220, 6, 188.25, 225.75] },
  { id: 'M2 deadlift w1->w2 (325x7 -> 335x7, two plates)', w0: 325, r0: 7, eq: 'barbell', exp: [335, 7, 284.5, 349.25] },
  { id: 'M2 deadlift w3->w4 s3 (345x5 -> 350x5, floor)', w0: 345, r0: 5, eq: 'barbell', exp: [350, 5, 302, 353.5] },
  { id: 'M3 deadlift w1->w2 (355x4 -> 335, blank reps)', w0: 355, r0: 4, eq: 'barbell', exp: [335, null, null, null] },
  { id: 'M2 pulldown w1->w2 (145x9 -> 147.5x9)', w0: 145, r0: 9, eq: 'machine', exp: [147.5, 9, 127, 163] },
  { id: 'M2 pulldown w3->w4 (150x10 -> 155x10)', w0: 150, r0: 10, eq: 'machine', exp: [155, 10, 131.25, 168.75] },
  { id: 'M3 pullup w1->w2 (bw 196x7 -> 8)', w0: 196, r0: 7, eq: 'bodyweight', bwNow: 196, exp: [196, 8, 196, 196] },
  { id: 'M3 upright row w1->w2 (45x10 -> 45x11)', w0: 45, r0: 10, eq: 'barbell', exp: [45, 11, 39.5, 50.5] },
  { id: 'M3 lateral raise w1->w2 (15x9 -> 15x10)', w0: 15, r0: 9, eq: 'dumbbell', exp: [15, 10, 13.25, 16.75] },
  { id: 'M2 close-grip bench (1.9%) 125x11 -> 125x12', w0: 125, r0: 11, eq: 'barbell', step: 0.019, exp: [125, 12, 109.5, 140.5] },
  { id: 'M3 JM press (1.9%) 105x7 -> 105x8', w0: 105, r0: 7, eq: 'barbell', step: 0.019, exp: [105, 8, 92, 112.75] },
  { id: 'M3 curl skip carry-forward: last 25x14, wk2 skipped -> 25x14', w0: 25, r0: 14, eq: 'dumbbell', skipped: true, exp: [25, 14, 22, 28] },
  { id: 'M2 upright row skip carry-forward: 50x12 -> 50x12', w0: 50, r0: 12, eq: 'barbell', skipped: true, exp: [50, 12, 43.75, 56.25] },
  { id: 'M2 squat w2->w3 (215x5 -> 220x5)', w0: 215, r0: 5, eq: 'barbell', exp: [220, 5, 188.25, 220.25] },
];

for (const c of REAL) {
  test(`real row: ${c.id}`, () => {
    const t = M.nextSetTarget({ w0: c.w0, r0: c.r0, skipped: c.skipped, increment: M.defaultIncrement(c.eq, c.w0),
      stepPct: c.step, bodyweight: c.eq === 'bodyweight', bodyweightNow: c.bwNow });
    assert.deepEqual([t.weight, t.reps, t.min, t.max], c.exp);
  });
}

const REAL_DELOAD = [
  { id: 'M2 bench d1 215x10 -> 195x7', w0: 215, r0: 10, eq: 'barbell', day: 1, exp: [195, 7] },
  { id: 'M2 squat d2 225x11 -> 205x7', w0: 225, r0: 11, eq: 'barbell', day: 2, exp: [205, 7] },
  { id: 'M2 DB press d3 80x14 -> 40x6', w0: 80, r0: 14, eq: 'dumbbell', day: 3, exp: [40, 6] },
  { id: 'M2 lateral d4 20x9 -> 10x5', w0: 20, r0: 9, eq: 'dumbbell', day: 4, exp: [10, 5] },
  { id: 'M3 skullcrusher d1 25x10 -> 22.5x7', w0: 25, r0: 10, eq: 'dumbbell', day: 1, exp: [22.5, 7] },
];
for (const c of REAL_DELOAD) {
  test(`real deload row: ${c.id}`, () => {
    const t = M.deloadSetTarget({ w0: c.w0, r0: c.r0, half: M.deloadHalf(c.day, 4), increment: M.defaultIncrement(c.eq, c.w0) });
    assert.deepEqual([t.weight, t.reps], c.exp);
  });
}

// ------------------------------------------------------------------ prescribeWeek

const RIRS = '32108';
// Meso 3, day 3 DB press: 80x12/80x8(target) week1 ... built from real rows
const dbPress = [set(1, 1, 80, 12), set(1, 2, 80, 9), set(2, 1, 80, 13), set(2, 2, 80, 10), set(2, 3, 80, 10),
  set(3, 1, 80, 14), set(3, 2, 80, 9), set(3, 3, 80, 9)];

test('prescribeWeek: normal progression from the previous week', () => {
  const r = M.prescribeWeek({ history: dbPress, week: 4, microRirs: RIRS, exercise: 'Dumbbell Press (Flat)' });
  assert.equal(r.mode, 'progress'); assert.equal(r.rir, 0); assert.equal(r.isDeload, false);
  assert.equal(r.sourceWeek, 3); assert.equal(r.skipped, false);
  assert.deepEqual(r.sets.map((s) => [s.weight, s.reps]), [[80, 15], [80, 10], [80, 10]]);
  // later weeks in history are ignored
  const r2 = M.prescribeWeek({ history: dbPress, week: 2, microRirs: RIRS, exercise: 'Dumbbell Press (Flat)' });
  assert.deepEqual(r2.sets.map((s) => s.reps), [13, 10]);
});

test('prescribeWeek: default set count = sets completed last week; extra sets get weight only', () => {
  const h = [set(1, 1, 145, 12), set(1, 2, 145, 11), set(1, 3, 145, 10), set(1, 4, 145, null, 'skipped')];
  const r = M.prescribeWeek({ history: h, week: 2, microRirs: RIRS, exercise: 'Pulldown (Wide Grip)' });
  assert.equal(r.sets.length, 3);
  const r4 = M.prescribeWeek({ history: h, week: 2, microRirs: RIRS, exercise: 'Pulldown (Wide Grip)', setCount: 4 });
  assert.deepEqual(r4.sets.map((s) => [s.weight, s.reps, s.extra]), [[147.5, 12, false], [147.5, 11, false], [147.5, 10, false], [147.5, null, true]]);
});

test('prescribeWeek: all sets skipped -> repeat last completed week, keep set count', () => {
  const h = [set(1, 1, 25, 14), set(1, 2, 25, 12), set(1, 3, 25, 12),
    set(2, 1, 25, -1, 'skipped'), set(2, 2, 25, -1, 'skipped'), set(2, 3, 25, -1, 'skipped')];
  const r = M.prescribeWeek({ history: h, week: 3, microRirs: RIRS, exercise: 'Dumbbell Curl (Incline)' });
  assert.equal(r.mode, 'repeat'); assert.equal(r.skipped, true); assert.equal(r.sourceWeek, 1);
  assert.deepEqual(r.sets.map((s) => [s.weight, s.reps]), [[25, 14], [25, 12], [25, 12]]);
  // previous week absent entirely -> falls back to source set count
  const r2 = M.prescribeWeek({ history: h.slice(0, 2), week: 3, microRirs: RIRS, exercise: 'Dumbbell Curl (Incline)' });
  assert.equal(r2.sets.length, 2);
});

test('prescribeWeek: bodyweight, overrides (equipment, increment, step)', () => {
  const pu = [set(1, 1, 196, 7), set(1, 2, 196, 6)];
  const r = M.prescribeWeek({ history: pu, week: 2, microRirs: RIRS, exercise: 'Pullup (Wide Grip)', bodyweightNow: 196 });
  assert.deepEqual(r.sets.map((s) => [s.weight, s.reps, s.min]), [[196, 8, 196], [196, 7, 196]]);
  const h = [set(1, 1, 125, 11)];
  assert.equal(M.prescribeWeek({ history: h, week: 2, microRirs: RIRS, exercise: 'Bench Press (Close Grip)' }).sets[0].weight, 125);
  assert.equal(M.prescribeWeek({ history: h, week: 2, microRirs: RIRS, exercise: 'Bench Press (Close Grip)', stepPct: 0.025 }).sets[0].weight, 130);
  assert.equal(M.prescribeWeek({ history: h, week: 2, microRirs: RIRS, exercise: 'X', increment: 2.5 }).sets[0].weight, 127.5);
  assert.equal(M.prescribeWeek({ history: h, week: 2, microRirs: RIRS, equipment: 'bodyweight', bodyweightNow: 130 }).sets[0].weight, 130);
});

test('prescribeWeek: no history -> no targets (first appearance / new exercise)', () => {
  const r = M.prescribeWeek({ history: [], week: 3, microRirs: RIRS, exercise: 'JM Press', setCount: 3 });
  assert.equal(r.mode, 'none'); assert.equal(r.sourceWeek, null);
  assert.deepEqual(r.sets.map((s) => [s.weight, s.reps]), [[null, null], [null, null], [null, null]]);
  assert.equal(M.prescribeWeek({ week: 2, microRirs: RIRS }).sets.length, 0);   // history and setCount omitted
});

test('prescribeWeek: week 1 without a seed -> user picks', () => {
  const r = M.prescribeWeek({ history: [], week: 1, microRirs: RIRS, exercise: 'Deadlift', setCount: 2 });
  assert.equal(r.mode, 'none'); assert.equal(r.rir, 3); assert.equal(r.sets.length, 2);
  assert.equal(M.prescribeWeek({ week: 1, microRirs: RIRS }).sets.length, 0);
});

test('prescribeWeek: week 1 seeded from the previous meso', () => {
  const prev = [set(4, 1, 215, 10), set(4, 2, 215, 9), set(4, 3, 215, 7), set(3, 1, 210, 10)];
  const r = M.prescribeWeek({ history: [], week: 1, microRirs: RIRS, exercise: 'Bench Press (Medium Grip)', seed: { history: prev, week: 4 } });
  assert.equal(r.mode, 'seed'); assert.equal(r.sourceWeek, 4);
  assert.deepEqual(r.sets.map((s) => [s.weight, s.reps, s.max]), [[215, 8, 231], [215, 7, 225.75], [215, 5, 215]]);
  const r2 = M.prescribeWeek({ history: [], week: 1, microRirs: RIRS, exercise: 'Bench Press (Medium Grip)', seed: { history: prev, week: 4, offset: 3 }, setCount: 4 });
  assert.deepEqual(r2.sets.map((s) => [s.reps, s.extra]), [[7, false], [6, false], [null, false], [null, true]]);
  // slot not completed in the source week -> blank (no fallback to earlier weeks)
  const r3 = M.prescribeWeek({ history: [], week: 1, microRirs: RIRS, exercise: 'Bench Press (Medium Grip)', seed: { history: prev, week: 5 }, setCount: 2 });
  assert.equal(r3.mode, 'none'); assert.equal(r3.sets.length, 2);
  // seed object without history
  assert.equal(M.prescribeWeek({ week: 1, microRirs: RIRS, seed: { week: 4 } }).mode, 'none');
  // bodyweight seed
  const pu = [set(4, 1, 198, 9), set(4, 2, 198, 8)];
  const r4 = M.prescribeWeek({ week: 1, microRirs: RIRS, exercise: 'Pullup (Normal Grip)', bodyweightNow: 196, seed: { history: pu, week: 4 } });
  assert.deepEqual(r4.sets.map((s) => [s.weight, s.reps]), [[196, 7], [196, 6]]);
});

test('prescribeWeek: deload week by day position', () => {
  const bench = [set(4, 1, 215, 10), set(4, 2, 215, 9), set(4, 3, 215, 7)];
  const r1 = M.prescribeWeek({ history: bench, week: 5, microRirs: RIRS, exercise: 'Bench Press (Medium Grip)', dayIndex: 1, daysPerWeek: 4 });
  assert.equal(r1.mode, 'deload'); assert.equal(r1.isDeload, true); assert.equal(r1.rir, null);
  assert.deepEqual(r1.sets.map((s) => [s.weight, s.reps]), [[195, 7], [195, 6]]);   // default 2 sets
  const r3 = M.prescribeWeek({ history: bench, week: 5, microRirs: RIRS, exercise: 'Bench Press (Medium Grip)', dayIndex: 3, setCount: 1 });
  assert.deepEqual(r3.sets.map((s) => [s.weight, s.reps]), [[110, 6]]);
  // defaults: dayIndex 1, daysPerWeek 4; deload after a skipped week falls back; extra deload set
  const lat = [set(1, 1, 20, 10), set(1, 2, 20, 9), set(2, 1, 20, -1, 'skipped')];
  const r4 = M.prescribeWeek({ history: lat, week: 5, microRirs: RIRS, exercise: 'Dumbbell Lateral Raise', setCount: 3 });
  assert.deepEqual(r4.sets.map((s) => [s.weight, s.reps, s.extra]), [[17.5, 7, false], [17.5, 7, false], [17.5, null, true]]);
  // no week-4 rows at all -> set count from source sets
  assert.equal(M.prescribeWeek({ history: lat.slice(0, 1), week: 5, microRirs: RIRS, exercise: 'Dumbbell Lateral Raise' }).sets.length, 1);
  // bodyweight deload
  const pu = [set(4, 1, 198, 12)];
  assert.deepEqual(M.prescribeWeek({ history: pu, week: 5, microRirs: RIRS, exercise: 'Pullup (Normal Grip)', bodyweightNow: 198 }).sets.map((s) => s.reps), [6]);
});

test('prescribeWeek: week outside the meso throws', () => {
  assert.throws(() => M.prescribeWeek({ history: [], week: 6, microRirs: RIRS }), /outside microRirs/);
  assert.throws(() => M.prescribeWeek({ history: [], week: 0, microRirs: RIRS }), /outside microRirs/);
});

test('prescribeWeek: repeated-RIR weeks still step +1 rep-equivalent (fixed weekly step)', () => {
  const h = [set(1, 1, 190, 10)];
  const a = M.prescribeWeek({ history: h, week: 2, microRirs: '33221108', exercise: 'Barbell Squat (High Bar)' });
  const b = M.prescribeWeek({ history: h, week: 2, microRirs: '32108', exercise: 'Barbell Squat (High Bar)' });
  assert.deepEqual(a.sets, b.sets);
  assert.equal(a.rir, 3); assert.equal(b.rir, 2);
});

// ------------------------------------------------------------------ coercion, increments, load-less, overrides

test('toNum: CSV / sheet cells', () => {
  assert.equal(M.toNum('80'), 80);
  assert.equal(M.toNum(' 82.5 '), 82.5);
  assert.equal(M.toNum(12), 12);
  assert.equal(M.toNum('0'), 0);
  assert.equal(M.toNum(''), null);
  assert.equal(M.toNum(null), null);
  assert.equal(M.toNum(undefined), null);
  assert.equal(M.toNum('abc'), null);
  assert.equal(M.toNum(NaN), null);
});

test('normalizeHistory: coerces numeric fields, keeps others, does not mutate', () => {
  assert.deepEqual(M.normalizeHistory(), []);
  assert.deepEqual(M.normalizeHistory(null), []);
  const raw = [{ week: '2', setPos: '1', weight: '80', reps: '12', status: 'complete', note: 'x' },
    { week: '2', setPos: '2', weight: '', reps: '-1', status: 'skipped' }];
  const out = M.normalizeHistory(raw);
  assert.deepEqual(out, [{ week: 2, setPos: 1, weight: 80, reps: 12, status: 'complete', note: 'x' },
    { week: 2, setPos: 2, weight: null, reps: -1, status: 'skipped' }]);
  assert.equal(raw[0].week, '2');
  assert.notEqual(out[0], raw[0]);
});

test('resolveIncrement: number, function, default, invalid', () => {
  assert.equal(M.resolveIncrement(2.5, 'barbell', 100), 2.5);
  assert.equal(M.resolveIncrement(undefined, 'dumbbell', 20), 2.5);
  assert.equal(M.resolveIncrement(null, 'machine', 200), 5);
  const f = (eq, w0) => (eq === 'dumbbell' ? 1 : w0 >= 100 ? 10 : 2);
  assert.equal(M.resolveIncrement(f, 'dumbbell', 40), 1);
  assert.equal(M.resolveIncrement(f, 'barbell', 135), 10);
  assert.equal(M.resolveIncrement(f, 'barbell', 45), 2);
  assert.equal(M.resolveIncrement(() => undefined, 'cable', 30), 5);   // function may defer to the default
  assert.throws(() => M.resolveIncrement(undefined, 'bodyweight', 196), RangeError);
  assert.throws(() => M.resolveIncrement(0, 'barbell', 100), /positive/);
  assert.throws(() => M.resolveIncrement(-5, 'barbell', 100), RangeError);
  assert.throws(() => M.resolveIncrement(() => NaN, 'barbell', 100), RangeError);
});

test('omitted increment defaults by equipment (named or guessed) instead of NaN', () => {
  assert.deepEqual(M.nextSetTarget({ w0: 190, r0: 11 }), M.nextSetTarget({ w0: 190, r0: 11, increment: 5 }));  // no name -> barbell
  assert.equal(M.nextSetTarget({ w0: 190, r0: 11, exercise: 'Barbell Squat (High Bar)' }).weight, 195);
  assert.equal(M.nextSetTarget({ w0: 25, r0: 12, exercise: 'Dumbbell Lateral Raise' }).weight, 25);   // 25.6 on a 2.5 grid
  assert.equal(M.nextSetTarget({ w0: 20, r0: 12, exercise: 'Dumbbell Lateral Raise' }).weight, 20);   // 20.5 -> 20
  assert.equal(M.nextSetTarget({ w0: 145, r0: 10, exercise: 'Leg Press' }).weight, 147.5);
  assert.equal(M.nextSetTarget({ w0: 145, r0: 10, equipment: 'barbell', exercise: 'Leg Press' }).weight, 150);
  assert.equal(M.nextSetTarget({ w0: 355, r0: 4, exercise: 'Deadlift' }).weight, 335);
  assert.equal(M.nextSetTarget({ w0: 40, r0: 10, exercise: 'Dumbbell Curl', increment: (eq) => (eq === 'dumbbell' ? 1 : 5) }).weight, 41);
  assert.deepEqual(M.deloadSetTarget({ w0: 215, r0: 10, half: 'first', exercise: 'Bench Press (Medium Grip)' }), { weight: 195, reps: 7, min: 170.75, max: 204.75 });
  assert.equal(M.deloadSetTarget({ w0: 25, r0: 10, half: 'first', exercise: 'Dumbbell Curl' }).weight, 22.5);
  assert.equal(M.deloadSetTarget({ w0: 80, r0: 14, half: 'second' }).weight, 40);
  assert.equal(M.deloadSetTarget({ w0: 41, r0: 10, half: 'second', increment: () => 0.5 }).weight, 20.5);
  // a loaded set on 'bodyweight' equipment has no default increment
  assert.throws(() => M.nextSetTarget({ w0: 100, r0: 8, equipment: 'bodyweight', bodyweight: false }), RangeError);
  // name-guessed bodyweight works without bodyweight: true
  assert.deepEqual(M.nextSetTarget({ w0: 196, r0: 7, exercise: 'Pullup (Wide Grip)' }), { weight: 196, reps: 8, min: 196, max: 196 });
  assert.equal(M.deloadSetTarget({ w0: 195, r0: 12, half: 'second', exercise: 'Pullup (Normal Grip)' }).weight, 195);
  assert.equal(M.seedSetTarget({ w0: 195, r0: 11, exercise: 'Pullup (Normal Grip)', bodyweightNow: 200 }).weight, 200);
  // bodyweight: false overrides a bodyweight-looking name
  assert.equal(M.nextSetTarget({ w0: 45, r0: 10, exercise: 'Weighted Dip', bodyweight: false, increment: 2.5 }).weight, 45);
});

test('w0 = 0 is load-less: reps +1, no load term', () => {
  assert.deepEqual(M.nextSetTarget({ w0: 0, r0: 10, exercise: 'Cable Fly' }), { weight: 0, reps: 11, min: 0, max: 0 });
  assert.deepEqual(M.nextSetTarget({ w0: 0, r0: 10, skipped: true }), { weight: 0, reps: 10, min: 0, max: 0 });
  assert.deepEqual(M.nextSetTarget({ w0: 0, r0: 4 }), { weight: 0, reps: null, min: null, max: null });
  assert.equal(M.expectedReps(0, 0, 10, 1), 11);
  assert.equal(M.expectedReps(5, 0, 10, 1), 11);
  assert.equal(M.repsAtWeight({ w: 0, w0: 0, r0: 10 }), 11);
  assert.equal(M.overloadLabel({ weight: 0, reps: 11, w0: 0, r0: 10 }), 'increase');
  assert.equal(M.overloadLabel({ weight: 0, reps: 10, w0: 0, r0: 10 }), 'maintain');
  assert.equal(M.overloadLabel({ weight: 0, reps: 9, w0: 0, r0: 10 }), 'decrease');
  assert.deepEqual(M.deloadSetTarget({ w0: 0, r0: 10, half: 'first' }), { weight: 0, reps: 5, min: 0, max: 0 });
  assert.deepEqual(M.seedSetTarget({ w0: 0, r0: 10 }), { weight: 0, reps: 8, min: 0, max: 0 });
  const r = M.prescribeWeek({ history: [set(1, 1, 0, 12), set(1, 2, 0, 10)], week: 2, microRirs: '32108', exercise: 'Leg Press' });
  assert.deepEqual(r.sets.map((s) => [s.weight, s.reps]), [[0, 13], [0, 11]]);
});

test('prescribeWeek: stepOverrides table (F) and blank stepPct', () => {
  const h = [set(1, 1, 125, 11)];
  const base = { history: h, week: 2, microRirs: '32108', exercise: 'Bench Press (Close Grip)' };
  assert.equal(M.prescribeWeek(base).sets[0].weight, 125);                              // 1.9% default table
  assert.equal(M.prescribeWeek({ ...base, stepOverrides: {} }).sets[0].weight, 130);   // no overrides -> 2.5%
  assert.equal(M.prescribeWeek({ ...base, stepPct: '' }).sets[0].weight, 125);         // blank cell -> table
  assert.equal(M.prescribeWeek({ ...base, stepPct: '0.025' }).sets[0].weight, 130);
  const dl = { history: [set(1, 1, 200, 8)], week: 2, microRirs: '32108', exercise: 'Deadlift' };
  assert.equal(M.prescribeWeek({ ...dl, stepOverrides: { Deadlift: 0.05 } }).sets[0].weight, 210);
  assert.equal(M.prescribeWeek({ ...dl, stepOverrides: { Deadlift: 0.05 }, stepPct: 0.025 }).sets[0].weight, 205); // stepPct wins
});

test('prescribeWeek: increment as a function (G)', () => {
  const h = [set(1, 1, 40, 10), set(1, 2, 40, 9)];
  const r = M.prescribeWeek({ history: h, week: 2, microRirs: '32108', exercise: 'Dumbbell Curl', increment: (eq, w0) => (eq === 'dumbbell' && w0 < 50 ? 1 : 5) });
  assert.deepEqual(r.sets.map((s) => [s.weight, s.reps]), [[41, 10], [41, 9]]);
});

test('prescribeWeek: numeric strings are coerced (C)', () => {
  const h = [{ week: '1', setPos: '1', weight: '80', reps: '12', status: 'complete' },
    { week: '1', setPos: '2', weight: '80', reps: '9', status: 'complete' },
    { week: '1', setPos: '3', weight: '', reps: '', status: 'ready' }];
  const r = M.prescribeWeek({ history: h, week: '2', microRirs: 32108, exercise: 'Dumbbell Press (Flat)', setCount: '3' });
  assert.equal(r.week, 2); assert.equal(r.mode, 'progress'); assert.equal(r.sourceWeek, 1);
  assert.deepEqual(r.sets.map((s) => [s.weight, s.reps, s.extra]), [[80, 13, false], [80, 10, false], [80, null, true]]);
  // equal to the numeric call
  const num = M.prescribeWeek({ history: M.normalizeHistory(h), week: 2, microRirs: '32108', exercise: 'Dumbbell Press (Flat)', setCount: 3 });
  assert.deepEqual(r, num);
  // deload with string day fields; bodyweight with a string bodyweight
  const d = M.prescribeWeek({ history: h, week: '5', microRirs: '32108', exercise: 'Dumbbell Press (Flat)', dayIndex: '3', daysPerWeek: '4' });
  assert.deepEqual(d.sets.map((s) => s.weight), [40, 40]);
  const pu = [{ week: '1', setPos: '1', weight: '196', reps: '7', status: 'complete' }];
  assert.equal(M.prescribeWeek({ history: pu, week: '2', microRirs: '32108', exercise: 'Pullup (Wide Grip)', bodyweightNow: '199' }).sets[0].weight, 199);
  // blank setCount cell -> default
  assert.equal(M.prescribeWeek({ history: h, week: 2, microRirs: '32108', exercise: 'Dumbbell Press (Flat)', setCount: '' }).sets.length, 2);
  assert.throws(() => M.prescribeWeek({ history: h, week: 'x', microRirs: '32108' }), /outside microRirs/);
});

test('prescribeWeek: seed.week is required; string seed fields; blank offset -> default', () => {
  const prev = [set(4, 1, 215, 10), set(4, 2, 215, 9)];
  const p = { history: [], week: 1, microRirs: '32108', exercise: 'Bench Press (Medium Grip)' };
  assert.throws(() => M.prescribeWeek({ ...p, seed: { history: prev } }), /seed\.week is required/);
  assert.throws(() => M.prescribeWeek({ ...p, seed: { history: prev, week: '' } }), /seed\.week is required/);
  const r = M.prescribeWeek({ ...p, seed: { history: prev, week: '4', offset: '' } });
  assert.equal(r.sourceWeek, 4);
  assert.deepEqual(r.sets.map((s) => s.reps), [8, 7]);
  const r3 = M.prescribeWeek({ ...p, seed: { history: prev, week: 4, offset: '3' } });
  assert.deepEqual(r3.sets.map((s) => s.reps), [7, 6]);
  const r0 = M.prescribeWeek({ ...p, seed: { history: prev, week: 4, offset: 0 } });   // 0 is a valid offset
  assert.deepEqual(r0.sets.map((s) => s.reps), [10, 9]);
});

test('prescribeWeek: every set carries w0, r0 and bump', () => {
  const RIRS5 = '32108';
  const keys = (r) => r.sets.map((s) => [s.w0, s.r0, s.bump]);
  const h = [set(1, 1, 100, 10), set(1, 2, 100, 8)];
  assert.deepEqual(keys(M.prescribeWeek({ history: h, week: 2, microRirs: RIRS5, setCount: 3 })), [[100, 10, 1], [100, 8, 1], [100, 8, 1]]);
  assert.deepEqual(keys(M.prescribeWeek({ history: h, week: 3, microRirs: RIRS5 })), [[100, 10, 0], [100, 8, 0]]);   // repeat
  assert.deepEqual(keys(M.prescribeWeek({ history: h, week: 5, microRirs: RIRS5 })), [[100, 10, 0], [100, 8, 0]]);   // deload
  assert.deepEqual(keys(M.prescribeWeek({ week: 1, microRirs: RIRS5, seed: { history: h, week: 1, offset: 3 } })), [[100, 10, -3], [100, 8, -3]]);
  assert.deepEqual(keys(M.prescribeWeek({ week: 2, microRirs: RIRS5, setCount: 1 })), [[null, null, null]]);       // none
  // the replay's skipped-row rule: reps at the logged weight from the set's own w0/r0/bump
  const t = M.prescribeWeek({ history: h, week: 2, microRirs: RIRS5 }).sets[0];
  assert.equal(M.repsAtWeight({ w: 95, w0: t.w0, r0: t.r0, bump: t.bump, min: t.min, max: t.max }), 13);
});

// ------------------------------------------------------------------ packaging

test('loads without module syntax (Apps Script / browser paste): one global, RP', () => {
  const file = path.join(__dirname, 'progression.js');
  const src = fs.readFileSync(file, 'utf8');
  assert.ok(!/^\s*(import|export)\s/m.test(src), 'no import/export statements');
  const ctx = {};
  vm.runInNewContext(src, ctx, { filename: file });
  assert.deepEqual(Object.keys(ctx), ['RP']);
  assert.equal(typeof ctx.RP.prescribeWeek, 'function');
  assert.deepEqual(Object.keys(ctx.RP), Object.keys(M));
  assert.equal(ctx.RP.nextSetTarget({ w0: 190, r0: 11, increment: 5 }).weight, 195);
});

test('model/index.js re-exports the API', () => {
  assert.equal(require('./index.js'), M);
});

// ------------------------------------------------------------------ optional rep cap (not RP behavior)

test('repCap: a loaded lift past the cap moves up an increment; reps follow the 2.5%/rep rule', () => {
  const db = { equipment: 'dumbbell', increment: 5, repCap: 15 };
  assert.deepEqual(M.nextSetTarget({ ...db, w0: 25, r0: 15 }), { weight: 30, reps: 8, min: 22, max: 30 });
  // a big relative jump predicts < 5 reps: blank (the app shows the week's RIR)
  assert.deepEqual(M.nextSetTarget({ ...db, w0: 15, r0: 15 }), { weight: 20, reps: null, min: 13.25, max: 20 });
  // barbell and cable too (default increment 5)
  assert.deepEqual(M.nextSetTarget({ equipment: 'barbell', w0: 45, r0: 15, repCap: 15 }), { weight: 50, reps: 12, min: 39.5, max: 50.5 });
  assert.equal(M.nextSetTarget({ equipment: 'cable', w0: 50, r0: 20, repCap: 15 }).weight, 60);
  // at or under the cap: unchanged
  assert.deepEqual(M.nextSetTarget({ ...db, w0: 25, r0: 14 }), M.nextSetTarget({ equipment: 'dumbbell', increment: 5, w0: 25, r0: 14 }));
  // no cap: RP behavior
  assert.deepEqual(M.nextSetTarget({ equipment: 'dumbbell', increment: 5, w0: 25, r0: 15 }), { weight: 25, reps: 16, min: 22, max: 28 });
});

test('repCap: bodyweight, load-less and blank-rep targets are untouched', () => {
  assert.equal(M.nextSetTarget({ equipment: 'bodyweight', w0: 196, r0: 15, repCap: 15 }).reps, 16);
  assert.deepEqual(M.nextSetTarget({ equipment: 'machine', w0: 0, r0: 15, repCap: 15 }), { weight: 0, reps: 16, min: 0, max: 0 });
  assert.deepEqual(M.nextSetTarget({ equipment: 'dumbbell', w0: 25, r0: 15, extra: true, repCap: 15 }).weight, 25);
  const t = { weight: 25, reps: null, min: 22, max: 28 };
  assert.equal(M.capReps(t, 15, 5, 25, 15, 1), t);
  assert.equal(M.capReps(t, null, 5, 25, 15, 1), t);
});

test('repCap: seeded week 1 moves up too (increment resolved from equipment)', () => {
  assert.deepEqual(M.seedSetTarget({ equipment: 'dumbbell', increment: 5, w0: 25, r0: 19, repCap: 15 }), { weight: 30, reps: 9, min: 22, max: 30 });
  assert.deepEqual(M.seedSetTarget({ equipment: 'dumbbell', w0: 25, r0: 19, repCap: 15 }).weight, 27.5);
  assert.equal(M.seedSetTarget({ equipment: 'dumbbell', w0: 25, r0: 19 }).reps, 17);
  assert.equal(M.seedSetTarget({ equipment: 'bodyweight', w0: 196, r0: 19, repCap: 15 }).reps, 17);
});

test('prescribeWeek: repCap applies to progress and seed weeks, never the deload', () => {
  const h = [set(1, 1, 25, 15), set(1, 2, 25, 15)];
  const p = { history: h, microRirs: '328', equipment: 'dumbbell', increment: 5, repCap: '15' };
  const w2 = M.prescribeWeek({ ...p, week: 2 });
  assert.deepEqual(w2.sets.map((s) => [s.weight, s.reps]), [[30, 8], [30, 8]]);
  assert.deepEqual(M.repsAtWeight({ w: 30, w0: w2.sets[0].w0, r0: w2.sets[0].r0, bump: 1, min: w2.sets[0].min, max: w2.sets[0].max }), 8);
  const dl = [set(1, 1, 25, 20), set(2, 1, 25, 20)];
  const deload = M.prescribeWeek({ ...p, history: dl, week: 3 });
  assert.deepEqual(deload.sets, M.prescribeWeek({ ...p, history: dl, week: 3, repCap: undefined }).sets);
  const seeded = M.prescribeWeek({ microRirs: '328', week: 1, equipment: 'dumbbell', increment: 5, repCap: 15,
    seed: { history: [set(3, 1, 25, 19)], week: 3 } });
  assert.deepEqual([seeded.sets[0].weight, seeded.sets[0].reps], [30, 9]);
});
