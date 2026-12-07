/*
 * RP Hypertrophy progression model — a faithful copy of RP's observed prescription logic.
 * Dependency-free, no module syntax: paste into Google Apps Script / a browser, or require() from Node.
 * Spec: model/SPEC.md. Evidence: research/reports/04-progression-model.md.
 *
 * Units are whatever the user logs in (data was lb); increments default to lb plates/dumbbells.
 * A "set record" is { week, setPos, weight, reps, status } where status is 'complete' | 'skipped' | 'ready'.
 */

/** Load change (fraction) treated as one rep. Fixed: also the default weekly load step. */
var REP_PCT = 0.025;
/** Default weekly load step (fraction of last weight). */
var DEFAULT_STEP_PCT = 0.025;
/** Per-exercise step overrides observed in the data (triceps barbell lifts progress slower). */
var STEP_PCT_OVERRIDES = { 'Bench Press (Close Grip)': 0.019, 'JM Press': 0.019 };
/** Rep floor: below this RP shows no rep target. */
var MIN_REPS = 5;
/** Weight multiplier when the last set had fewer than MIN_REPS reps. */
var LOW_REP_BACKOFF = 0.95;
/** Lower edge of the accepted weight window, as a fraction of the source weight. */
var RANGE_MIN_FRAC = 0.875;
/** Upper edge cap of the accepted weight window, in reps (5 reps x 2.5% = +12.5%). */
var RANGE_MAX_REPS = 5;
/** Deload weight multipliers for the first / second half of the week's training days. */
var DELOAD_FIRST_HALF_FRAC = 0.9;
var DELOAD_SECOND_HALF_FRAC = 0.5;
/** Rounding grain of the weight window. */
var RANGE_ROUNDING = 0.25;
/** Default rep offset when seeding week 1 of a new meso from the previous meso's last accumulation week. */
var DEFAULT_SEED_OFFSET = 2;
/** microRirs digit meaning "deload week". */
var DELOAD_DIGIT = '8';

var EPS = 1e-9;

// ---------------------------------------------------------------- rounding helpers

/**
 * Round to the nearest multiple of `step`, halves away from zero (Sheets/Excel MROUND for positive x).
 * @param {number} x
 * @param {number} step  > 0
 * @returns {number}
 */
function mround(x, step) {
  return cleanNum(Math.floor(x / step + 0.5 + EPS) * step);
}

/**
 * Round down to a multiple of `step` (Sheets FLOOR(x, step)).
 * @param {number} x
 * @param {number} step  > 0
 * @returns {number}
 */
function floorTo(x, step) {
  return cleanNum(Math.floor(x / step + EPS) * step);
}

/**
 * Round to the nearest integer, halves up (Sheets ROUND(x, 0) for positive x).
 * @param {number} x
 * @returns {number}
 */
function roundHalfUp(x) {
  return Math.floor(x + 0.5 + EPS);
}

/**
 * Round up to a multiple of `step` (Sheets CEILING(x, step)).
 * @param {number} x
 * @param {number} step  > 0
 * @returns {number}
 */
function ceilTo(x, step) {
  return cleanNum(Math.ceil(x / step - EPS) * step);
}

/** @private strip float noise such as 147.50000000000003 (and -0) */
function cleanNum(x) {
  return Math.round(x * 1e6) / 1e6 + 0;
}

// ---------------------------------------------------------------- meso / week info

/**
 * Target RIR and deload flag for a 1-based week from RP's microRirs string (one digit per week, 8 = deload).
 * @param {string|number} microRirs  e.g. "32108"
 * @param {number} week  1-based
 * @returns {{week:number, rir:(number|null), isDeload:boolean, weeks:number, accumulationWeeks:number}|null}
 *   null when the week is outside the meso. rir is null on the deload week.
 */
function weekInfo(microRirs, week) {
  var s = String(microRirs);
  if (week < 1 || week > s.length) return null;
  var d = s.charAt(week - 1);
  var isDeload = d === DELOAD_DIGIT;
  var acc = s.indexOf(DELOAD_DIGIT) === -1 ? s.length : s.indexOf(DELOAD_DIGIT);
  return { week: week, rir: isDeload ? null : Number(d), isDeload: isDeload, weeks: s.length, accumulationWeeks: acc };
}

/**
 * Target RIR for a week (null on deload or out of range). Convenience wrapper over weekInfo.
 * @param {string|number} microRirs
 * @param {number} week  1-based
 * @returns {number|null}
 */
function targetRir(microRirs, week) {
  var w = weekInfo(microRirs, week);
  return w ? w.rir : null;
}

// ---------------------------------------------------------------- equipment & increments

/**
 * Guess equipment from an RP exercise name. Override per exercise when the guess is wrong.
 * @param {string} name
 * @returns {'barbell'|'dumbbell'|'cable'|'machine'|'bodyweight'}
 */
function equipmentFromName(name) {
  var n = String(name).toLowerCase();
  if (/pullup|pull-up|chinup|chin-up|pushup|push-up|hanging|dip\b/.test(n)) return 'bodyweight';
  if (/cable/.test(n)) return 'cable';
  if (/pulldown|machine|leg press|smith/.test(n)) return 'machine';
  if (/dumbbell|bulgarian/.test(n)) return 'dumbbell';
  return 'barbell';
}

/**
 * Default load increment observed in RP's targets, by equipment and current (source) weight.
 * barbell 5; dumbbell 2.5 up to 25 then 5; cable 5; machine 2.5 below 150 then 5; bodyweight 0.
 * @param {string} equipment
 * @param {number} weight  the source (last logged) weight
 * @returns {number}
 */
function defaultIncrement(equipment, weight) {
  switch (equipment) {
    case 'bodyweight': return 0;
    case 'dumbbell': return weight <= 25 ? 2.5 : 5;
    case 'machine': return weight < 150 ? 2.5 : 5;
    case 'cable': return 5;
    default: return 5;
  }
}

/**
 * Weekly load step for an exercise: per-exercise override, else 2.5%.
 * @param {string} name
 * @param {Object<string,number>=} overrides  defaults to STEP_PCT_OVERRIDES
 * @returns {number}
 */
function stepPctFor(name, overrides) {
  var o = overrides || STEP_PCT_OVERRIDES;
  return Object.prototype.hasOwnProperty.call(o, name) ? o[name] : DEFAULT_STEP_PCT;
}

// ---------------------------------------------------------------- source selection

/**
 * True if a set counts as performed: complete with reps > 0 and a weight.
 * @param {{status:string, reps:(number|null), weight:(number|null)}} s
 * @returns {boolean}
 */
function isCompletedSet(s) {
  return !!s && s.status === 'complete' && s.reps != null && s.reps > 0 && s.weight != null;
}

/**
 * RP's per-set matching order: completed sets in set-position order, but within sets of the same
 * weight the reps are re-sorted high -> low (each position keeps its weight). Target set i uses item i.
 * @param {Array<{setPos:number, weight:number, reps:number, status:string}>} sets  one week's sets
 * @returns {Array<{setPos:number, weight:number, reps:number}>}  new objects
 */
function orderSourceSets(sets) {
  var done = sets.filter(isCompletedSet).slice().sort(function (a, b) { return a.setPos - b.setPos; });
  var out = done.map(function (s) { return { setPos: s.setPos, weight: s.weight, reps: s.reps }; });
  var groups = {};
  done.forEach(function (s, i) { (groups[s.weight] = groups[s.weight] || []).push(i); });
  Object.keys(groups).forEach(function (w) {
    var idx = groups[w];
    var reps = idx.map(function (i) { return done[i].reps; }).sort(function (a, b) { return b - a; });
    idx.forEach(function (i, j) { out[i].reps = reps[j]; });
  });
  return out;
}

/**
 * Pick the source for `week`: the most recent earlier week (same meso, same day slot + exercise)
 * with at least one completed set. `skipped` is true when that is not the immediately previous week
 * (RP then repeats the last performance without progressing).
 * @param {Array<{week:number, setPos:number, weight:number, reps:number, status:string}>} history
 *        all set records for ONE day slot + exercise in ONE meso
 * @param {number} week  1-based week being prescribed
 * @returns {{week:number, skipped:boolean, sets:Array<{setPos:number, weight:number, reps:number}>}|null}
 */
function findSource(history, week) {
  for (var w = week - 1; w >= 1; w--) {
    var wk = history.filter(function (s) { return s.week === w; });
    var ordered = orderSourceSets(wk);
    if (ordered.length) return { week: w, skipped: w < week - 1, sets: ordered };
  }
  return null;
}

// ---------------------------------------------------------------- core per-set rules

/**
 * Accepted weight window [min, max] RP shows around a source weight. Max is the weight at which the
 * expected reps fall to 5 (capped at +12.5%); min is -12.5%. The window is rounded inward to 0.25
 * (min up, max down). Display/validation only.
 * @param {number} w0  source weight
 * @param {number} baseReps  reps RP expects at w0 (r0+1 normally; r0 after a skip; r0-offset when seeding)
 * @param {number=} repPct  default REP_PCT
 * @returns {{min:number, max:number}}
 */
function weightRange(w0, baseReps, repPct) {
  var k = repPct == null ? REP_PCT : repPct;
  return {
    min: ceilTo(w0 * RANGE_MIN_FRAC, RANGE_ROUNDING),
    max: floorTo(w0 * (1 + k * Math.min(RANGE_MAX_REPS, baseReps - MIN_REPS)), RANGE_ROUNDING)
  };
}

/**
 * Reps RP expects at weight `w` given last performance w0 x r0 and a rep bump
 * (unrounded): r0 + bump + (1 - w/w0)/2.5%.
 * @param {number} w
 * @param {number} w0
 * @param {number} r0
 * @param {number} bump  1 for a normal week, 0 after a skip, -offset when seeding
 * @returns {number}
 */
function expectedReps(w, w0, r0, bump) {
  return r0 + bump + (1 - w / w0) / REP_PCT;
}

/**
 * Next week's target for one set.
 * @param {Object} p
 * @param {number} p.w0            source set weight (for bodyweight exercises: bodyweight then)
 * @param {number} p.r0            source set reps
 * @param {boolean=} p.skipped     previous week had no completed sets -> repeat last performance
 * @param {number=} p.increment    load step in weight units (ignored for bodyweight)
 * @param {number=} p.stepPct      weekly load step, default 2.5%
 * @param {boolean=} p.bodyweight  bodyweight exercise (weight = p.bodyweightNow)
 * @param {number=} p.bodyweightNow  today's bodyweight (bodyweight exercises; defaults to w0)
 * @param {boolean=} p.extra       this target set has no matching source set (more sets than done) -> reps blank
 * @returns {{weight:number, reps:(number|null), min:(number|null), max:(number|null)}}
 */
function nextSetTarget(p) {
  var w0 = p.w0, r0 = p.r0, skipped = !!p.skipped;
  var step = p.stepPct == null ? DEFAULT_STEP_PCT : p.stepPct;
  var bump = skipped ? 0 : 1;
  var weight;
  if (p.bodyweight) {
    weight = p.bodyweightNow == null ? w0 : p.bodyweightNow;
  } else {
    var inc = p.increment;
    if (skipped) weight = w0;
    else if (r0 < MIN_REPS) {
      return { weight: mround(w0 * LOW_REP_BACKOFF, inc), reps: null, min: null, max: null };
    } else if (r0 === MIN_REPS) weight = floorTo(w0 * (1 + step), inc);
    else weight = mround(w0 * (1 + step), inc);
  }
  var range = p.bodyweight ? { min: weight, max: weight } : weightRange(w0, r0 + bump);
  var reps = null;
  if (!p.extra && !(r0 < MIN_REPS && !skipped)) {
    reps = roundHalfUp(expectedReps(weight, w0, r0, bump));
    if (reps < MIN_REPS) reps = null;
  }
  return { weight: weight, reps: reps, min: range.min, max: range.max };
}

/**
 * Rep target RP shows after the user overrides the weight to `w`. Blank (null) if `w` is outside
 * [min, max], if the source had fewer than 5 reps (non-skip), for extra sets, or if the result is < 5.
 * @param {Object} p
 * @param {number} p.w        the weight the user entered
 * @param {number} p.w0
 * @param {number} p.r0
 * @param {boolean=} p.skipped
 * @param {number=} p.bump    override the rep bump (default 1, or 0 when skipped); use -offset for seeded week 1
 * @param {number|null=} p.min  window from the prescription (skip the check when null/undefined)
 * @param {number|null=} p.max
 * @param {boolean=} p.extra
 * @returns {number|null}
 */
function repsAtWeight(p) {
  var bump = p.bump != null ? p.bump : (p.skipped ? 0 : 1);
  if (p.extra) return null;
  if (bump === 1 && p.r0 < MIN_REPS) return null;
  if (p.min != null && p.max != null && (p.w < p.min - 1e-6 || p.w > p.max + 1e-6)) return null;
  var r = roundHalfUp(expectedReps(p.w, p.w0, p.r0, bump));
  return r < MIN_REPS ? null : r;
}

/**
 * Which half of the deload week a training day falls in (first half: ~90% load, second: 50%).
 * Observed only for 4-day weeks (days 1-2 first, 3-4 second); odd day counts put the middle day first.
 * @param {number} dayIndex  1-based day position in the week
 * @param {number} daysPerWeek
 * @returns {'first'|'second'}
 */
function deloadHalf(dayIndex, daysPerWeek) {
  return dayIndex <= Math.ceil(daysPerWeek / 2) ? 'first' : 'second';
}

/**
 * Deload target for one set.
 * First half: weight = MROUND(0.9*w0), reps = FLOOR(X/2 + 0.2) with X = reps expected at that weight.
 * Second half: weight = MROUND(0.5*w0), reps = ROUND(3.6 + 0.2*r0). Bodyweight: weight = bodyweight,
 * reps = FLOOR(X/2 + 0.2). Reps < 5 -> null. Rep formulas are fitted on small n (see SPEC).
 * @param {Object} p
 * @param {number} p.w0
 * @param {number} p.r0
 * @param {'first'|'second'} p.half
 * @param {number=} p.increment
 * @param {boolean=} p.bodyweight
 * @param {number=} p.bodyweightNow
 * @param {boolean=} p.extra   no matching source set -> reps null
 * @returns {{weight:number, reps:(number|null), min:(number|null), max:(number|null)}}
 */
function deloadSetTarget(p) {
  var weight, reps;
  if (p.bodyweight) {
    weight = p.bodyweightNow == null ? p.w0 : p.bodyweightNow;
    reps = Math.floor(expectedReps(weight, p.w0, p.r0, 0) / 2 + 0.2 + EPS);
  } else if (p.half === 'second') {
    weight = mround(p.w0 * DELOAD_SECOND_HALF_FRAC, p.increment);
    reps = roundHalfUp(3.6 + 0.2 * p.r0);
  } else {
    weight = mround(p.w0 * DELOAD_FIRST_HALF_FRAC, p.increment);
    reps = Math.floor(expectedReps(weight, p.w0, p.r0, 0) / 2 + 0.2 + EPS);
  }
  if (p.extra || reps < MIN_REPS) reps = null;
  if (p.bodyweight) return { weight: weight, reps: reps, min: weight, max: weight };
  // window is based on the deload weight with the deload reps as base reps (blank reps -> base 5)
  var r = weightRange(weight, reps == null ? MIN_REPS : reps);
  return { weight: weight, reps: reps, min: r.min, max: r.max };
}

/**
 * Default deload set count for an exercise: 2, or 1 if only 1 was prescribed last week.
 * (Approximation: RP decides per muscle group; exact 21/37, always within 1.)
 * @param {number} lastWeekSets
 * @returns {number}
 */
function deloadSetCount(lastWeekSets) {
  return Math.max(1, Math.min(2, lastWeekSets));
}

/**
 * Week-1 target of a new meso seeded from one set of the previous meso's source week
 * (normally its last accumulation week): same weight, reps = r0 - offset (adjusted by the 2.5%/rep
 * rule if bodyweight changed), blank if < 5. The window uses r0 - offset as base reps.
 * @param {Object} p
 * @param {number} p.w0
 * @param {number} p.r0
 * @param {number=} p.offset      default 2 (observed 2 from an RIR-0 week, 3 from an RIR-1 week)
 * @param {boolean=} p.bodyweight
 * @param {number=} p.bodyweightNow
 * @param {boolean=} p.extra
 * @returns {{weight:number, reps:(number|null), min:(number|null), max:(number|null)}}
 */
function seedSetTarget(p) {
  var off = p.offset == null ? DEFAULT_SEED_OFFSET : p.offset;
  var weight = p.bodyweight ? (p.bodyweightNow == null ? p.w0 : p.bodyweightNow) : p.w0;
  var reps = p.extra ? null : roundHalfUp(expectedReps(weight, p.w0, p.r0, -off));
  if (reps != null && reps < MIN_REPS) reps = null;
  var range = p.bodyweight ? { min: weight, max: weight } : weightRange(p.w0, p.r0 - off);
  return { weight: weight, reps: reps, min: range.min, max: range.max };
}

/**
 * RP's per-set grade of a completed set (does not affect future targets).
 * With a source set (weeks >= 2): d = reps + (weight/w0 - 1)/2.5% - r0.
 * Without one (week 1 of a seeded meso): d = reps - repsTarget + 1; blank target -> 'increase'.
 * d > 0 'increase', d == 0 'maintain', d < 0 'decrease'. Deload sets and untargeted sets get no label
 * (caller passes deload: true / returns null itself).
 * @param {Object} p
 * @param {number} p.weight  logged
 * @param {number} p.reps    logged
 * @param {number=} p.w0     source set (omit in week 1)
 * @param {number=} p.r0
 * @param {number|null=} p.repsTarget  used when no source set
 * @param {boolean=} p.deload
 * @returns {'increase'|'maintain'|'decrease'|null}
 */
function overloadLabel(p) {
  if (p.deload) return null;
  var d;
  if (p.w0 != null && p.r0 != null) d = p.reps + (p.weight / p.w0 - 1) / REP_PCT - p.r0;
  else if (p.repsTarget != null) d = p.reps - p.repsTarget + 1;
  else return 'increase';
  if (Math.abs(d) <= 1e-9) return 'maintain';
  return d > 0 ? 'increase' : 'decrease';
}

// ---------------------------------------------------------------- week-level prescription

/**
 * Prescribe one week for ONE day slot + exercise.
 *
 * @param {Object} p
 * @param {Array<{week:number,setPos:number,weight:number,reps:number,status:string}>} p.history
 *        this meso's logged sets for this day slot + exercise (any weeks; later weeks are ignored)
 * @param {number} p.week                 1-based week to prescribe
 * @param {string|number} p.microRirs     e.g. "32108"
 * @param {string=} p.exercise            name (for equipment / step defaults)
 * @param {string=} p.equipment           overrides equipmentFromName(exercise)
 * @param {number=} p.increment           overrides defaultIncrement(equipment, w0) for every set
 * @param {number=} p.stepPct             overrides stepPctFor(exercise)
 * @param {number=} p.bodyweightNow       today's bodyweight (bodyweight exercises)
 * @param {number=} p.setCount            number of sets to prescribe; default: sets completed in the
 *                                        previous week, or last week's set count if none were completed,
 *                                        or the source set count; deload: deloadSetCount(last week's count)
 * @param {number=} p.dayIndex            1-based day position (deload half); default 1
 * @param {number=} p.daysPerWeek         default 4
 * @param {Object=} p.seed                week 1 only: { history, week, offset } from the previous meso
 *                                        (same day slot + exercise); omit for a brand-new meso
 * @returns {{week:number, rir:(number|null), isDeload:boolean, mode:string, sourceWeek:(number|null),
 *            skipped:boolean, sets:Array<{set:number, weight:(number|null), reps:(number|null),
 *            min:(number|null), max:(number|null), extra:boolean}>}}
 *   mode: 'progress' | 'repeat' (after skip) | 'deload' | 'seed' | 'none' (no targets; user picks)
 */
function prescribeWeek(p) {
  var info = weekInfo(p.microRirs, p.week);
  if (!info) throw new Error('week ' + p.week + ' outside microRirs ' + p.microRirs);
  var name = p.exercise || '';
  var equip = p.equipment || equipmentFromName(name);
  var bw = equip === 'bodyweight';
  var step = p.stepPct != null ? p.stepPct : stepPctFor(name);
  var history = p.history || [];
  var out = { week: p.week, rir: info.rir, isDeload: info.isDeload, mode: 'none', sourceWeek: null, skipped: false, sets: [] };
  var incFor = function (w0) { return p.increment != null ? p.increment : defaultIncrement(equip, w0); };
  var blank = function (n) {
    for (var i = 0; i < n; i++) out.sets.push({ set: i + 1, weight: null, reps: null, min: null, max: null, extra: false });
    return out;
  };

  if (p.week === 1) {
    var sd = p.seed;
    var seedSrc = sd ? orderSourceSets((sd.history || []).filter(function (s) { return s.week === sd.week; })) : [];
    if (!seedSrc.length) return blank(p.setCount || 0);
    out.mode = 'seed'; out.sourceWeek = sd.week;
    var nSeed = p.setCount || seedSrc.length;
    for (var a = 0; a < nSeed; a++) {
      var ss = seedSrc[Math.min(a, seedSrc.length - 1)];
      var t0 = seedSetTarget({ w0: ss.weight, r0: ss.reps, offset: sd.offset, bodyweight: bw, bodyweightNow: p.bodyweightNow, extra: a >= seedSrc.length });
      out.sets.push({ set: a + 1, weight: t0.weight, reps: t0.reps, min: t0.min, max: t0.max, extra: a >= seedSrc.length });
    }
    return out;
  }

  var src = findSource(history, p.week);
  var prevWeek = history.filter(function (s) { return s.week === p.week - 1; });
  if (!src) return blank(p.setCount || 0);
  out.sourceWeek = src.week; out.skipped = src.skipped;

  if (info.isDeload) {
    out.mode = 'deload';
    var half = deloadHalf(p.dayIndex || 1, p.daysPerWeek || 4);
    var nD = p.setCount || deloadSetCount(prevWeek.length || src.sets.length);
    for (var b = 0; b < nD; b++) {
      var sdl = src.sets[Math.min(b, src.sets.length - 1)];
      var td = deloadSetTarget({ w0: sdl.weight, r0: sdl.reps, half: half, increment: incFor(sdl.weight), bodyweight: bw, bodyweightNow: p.bodyweightNow, extra: b >= src.sets.length });
      out.sets.push({ set: b + 1, weight: td.weight, reps: td.reps, min: td.min, max: td.max, extra: b >= src.sets.length });
    }
    return out;
  }

  out.mode = src.skipped ? 'repeat' : 'progress';
  var prevDone = prevWeek.filter(isCompletedSet).length;
  var n = p.setCount || (prevDone || prevWeek.length || src.sets.length);
  for (var i = 0; i < n; i++) {
    var s = src.sets[Math.min(i, src.sets.length - 1)];
    var extra = i >= src.sets.length;
    var t = nextSetTarget({ w0: s.weight, r0: s.reps, skipped: src.skipped, increment: incFor(s.weight), stepPct: step, bodyweight: bw, bodyweightNow: p.bodyweightNow, extra: extra });
    out.sets.push({ set: i + 1, weight: t.weight, reps: t.reps, min: t.min, max: t.max, extra: extra });
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = {
  REP_PCT: REP_PCT, DEFAULT_STEP_PCT: DEFAULT_STEP_PCT, STEP_PCT_OVERRIDES: STEP_PCT_OVERRIDES, MIN_REPS: MIN_REPS,
  LOW_REP_BACKOFF: LOW_REP_BACKOFF, RANGE_MIN_FRAC: RANGE_MIN_FRAC, RANGE_MAX_REPS: RANGE_MAX_REPS,
  DELOAD_FIRST_HALF_FRAC: DELOAD_FIRST_HALF_FRAC, DELOAD_SECOND_HALF_FRAC: DELOAD_SECOND_HALF_FRAC,
  DEFAULT_SEED_OFFSET: DEFAULT_SEED_OFFSET, RANGE_ROUNDING: RANGE_ROUNDING,
  mround: mround, floorTo: floorTo, ceilTo: ceilTo, roundHalfUp: roundHalfUp,
  weekInfo: weekInfo, targetRir: targetRir,
  equipmentFromName: equipmentFromName, defaultIncrement: defaultIncrement, stepPctFor: stepPctFor,
  isCompletedSet: isCompletedSet, orderSourceSets: orderSourceSets, findSource: findSource,
  weightRange: weightRange, expectedReps: expectedReps, nextSetTarget: nextSetTarget, repsAtWeight: repsAtWeight,
  deloadHalf: deloadHalf, deloadSetTarget: deloadSetTarget, deloadSetCount: deloadSetCount,
  seedSetTarget: seedSetTarget, overloadLabel: overloadLabel, prescribeWeek: prescribeWeek
};
