// Day structure and the view models the screens render: what a day contains, the model's targets for
// it, progress through a meso.
import RP from './model.js';
import { DEFAULT_SETS, DEFAULT_SEED_OFFSET, REP_CAP, DUMBBELL_STEP, dayKey, getMeso, localDate, weekCount, isDeloadWeek, rirDigit } from './state.js';
import { exerciseInfo, modelEquipment, equipmentLabel } from './exercises.js';
import { exerciseDurations } from './timer.js';

/** {name, note, superset?} of an exercise: what carries from one week (or meso) to the next. */
export function slotOf(e) {
  const o = { name: e.name, note: e.note || '' };
  if (e.superset) o.superset = true;
  return o;
}

/** Exercise list ({name, note, superset?}) for a day: touched day, else latest earlier touched week, else plan. */
export function exerciseList(meso, week, day) {
  for (let w = week; w >= 1; w--) {
    const d = meso.days[dayKey(w, day)];
    if (d) return d.exercises.map(slotOf);
  }
  return (meso.plan[day - 1] || []).map(slotOf);
}

/** Set records for one slot (day + exercise) across this meso's touched days, as the model wants them. */
export function slotHistory(meso, day, name) {
  const rows = [];
  for (let w = 1; w <= weekCount(meso); w++) {
    const d = meso.days[dayKey(w, day)];
    if (!d) continue;
    let pos = 0;
    d.exercises.forEach((e) => {
      if (e.name !== name) return;
      e.sets.forEach((s) => {
        pos++;
        rows.push({ week: w, setPos: pos, weight: s.status === 'ready' ? null : s.weight,
          reps: s.status === 'complete' ? s.reps : null, status: s.status });
      });
    });
  }
  return rows;
}

function hasCompleted(rows, week) {
  return rows.some((r) => r.week === week && RP.isCompletedSet(r));
}

/** Seed for week 1: the source meso's slot history and the latest completed week <= seedWeek (§13 decision 1). */
export function seedFor(state, meso, day, name) {
  if (!meso.sourceMesoId || !meso.seedWeek) return null;
  const src = getMeso(state, meso.sourceMesoId);
  if (!src) return null;
  const rows = slotHistory(src, day, name);
  for (let w = meso.seedWeek; w >= 1; w--) {
    if (hasCompleted(rows, w)) return { history: rows, week: w, offset: meso.seedOffset == null ? DEFAULT_SEED_OFFSET : meso.seedOffset };
  }
  return null;
}

/** Load increment passed to the model: dumbbells step by DUMBBELL_STEP (when the weight is on that grid);
 * anything else falls through to the model's default (SPEC §5). */
export function appIncrement(equipment, w0) {
  return equipment === 'dumbbell' && w0 % DUMBBELL_STEP === 0 ? DUMBBELL_STEP : null;
}

function dayBodyweight(state, meso, week, day) {
  const d = meso.days[dayKey(week, day)];
  if (d && d.bodyweight != null) return d.bodyweight;
  return state.bodyweight;
}

/**
 * The model's prescription for one exercise of a day. setCount: the number of sets (touched day) or
 * null (model default; week 1 and no-history exercises default to DEFAULT_SETS).
 */
export function prescribe(state, meso, week, day, name, setCount) {
  const p = {
    history: slotHistory(meso, day, name), week, microRirs: meso.microRirs, exercise: name,
    equipment: modelEquipment(name), dayIndex: day, daysPerWeek: meso.daysPerWeek,
    bodyweightNow: dayBodyweight(state, meso, week, day), increment: appIncrement, repCap: REP_CAP,
  };
  if (week === 1) {
    const seed = seedFor(state, meso, day, name);
    if (seed) p.seed = seed;
    p.setCount = setCount || DEFAULT_SETS;
  } else if (setCount) {
    p.setCount = setCount;
  }
  let out = RP.prescribeWeek(p);
  if (!out.sets.length && setCount == null) out = RP.prescribeWeek({ ...p, setCount: DEFAULT_SETS });
  return out;
}

export function readySets(n) {
  return Array.from({ length: n }, () => ({ status: 'ready', weight: null, reps: null }));
}

/** Create the stored day (all sets ready, no edits) if it does not exist yet. Returns it. */
export function ensureDay(state, mesoId, week, day) {
  const meso = getMeso(state, mesoId);
  const key = dayKey(week, day);
  if (meso.days[key]) return meso.days[key];
  const d = { bodyweight: state.bodyweight, date: null, exercises: [] };
  exerciseList(meso, week, day).forEach((e) => {
    const n = prescribe(state, meso, week, day, e.name, null).sets.length;
    d.exercises.push({ ...e, sets: readySets(n) });
  });
  meso.days[key] = d;
  return d;
}

/** Rep target after the user changes the weight (SPEC §4, deload §7). */
export function repsForWeight(mode, t, w) {
  if (t.weight == null || w == null || w === t.weight) return t.reps;
  if (mode === 'deload') {
    if (t.reps == null) return null;
    return RP.repsAtWeight({ w, w0: t.weight, r0: t.reps, bump: 0, min: t.min, max: t.max });
  }
  if (t.w0 == null) return null;
  return RP.repsAtWeight({ w, w0: t.w0, r0: t.r0, bump: t.bump, min: t.min, max: t.max, extra: t.extra });
}

function trendFor(mode, t, s) {
  if (s.status !== 'complete' || mode === 'deload' || !t) return null;
  if (mode === 'progress' || mode === 'repeat') {
    if (!t.extra && t.w0 != null) return RP.overloadLabel({ weight: s.weight, reps: s.reps, w0: t.w0, r0: t.r0 });
  }
  return RP.overloadLabel({ weight: s.weight, reps: s.reps, repsTarget: t.reps });
}

/**
 * Which "target reps" guidance applies to a week: 'deload', 'final' (the last accumulation week) or
 * 'normal'. The text lives with the info sheet (views/RepsInfoSheet.jsx).
 */
export function weekPhase(meso, week) {
  if (isDeloadWeek(meso, week)) return 'deload';
  for (let w = week + 1; w <= weekCount(meso); w++) if (!isDeloadWeek(meso, w)) return 'normal';
  return 'final';
}

/**
 * Everything the day screen shows. Exercises carry name, note, muscle (catalog muscle group or null),
 * equipment label, bodyweight flag and sets. Sets carry: status, entered weight/reps, target
 * {weight, reps, min, max}, shown weight (entered or target), rep placeholder (target reps, or "N RIR"
 * when there is no rep target), and a trend label for completed sets.
 */
/**
 * A day's exercises as muscle groups: consecutive exercises with the same muscle form one group (one card
 * under one tag on the day screen). Exercises without a muscle (custom names) each stand alone.
 */
export function muscleRuns(exercises) {
  const out = [];
  exercises.forEach((e) => {
    const last = out[out.length - 1];
    if (last && e.muscle && last.muscle === e.muscle) last.exercises.push(e);
    else out.push({ muscle: e.muscle || null, exercises: [e] });
  });
  return out;
}

export function dayView(state, mesoId, week, day) {
  const meso = getMeso(state, mesoId);
  const stored = meso.days[dayKey(week, day)] || null;
  const deload = isDeloadWeek(meso, week);
  const rir = rirDigit(meso, week);
  const bw = dayBodyweight(state, meso, week, day);
  const list = stored ? stored.exercises : exerciseList(meso, week, day);
  const durations = exerciseDurations(stored);
  const exercises = list.map((e, ei) => {
    const count = stored ? e.sets.length : null;
    const out = count === 0 ? { mode: 'none', sets: [] } : prescribe(state, meso, week, day, e.name, count);
    const sets = stored ? e.sets : readySets(out.sets.length);
    const bodyweightEx = modelEquipment(e.name) === 'bodyweight';
    const info = exerciseInfo(e.name);
    const next = list[ei + 1];
    return {
      index: ei, name: e.name, note: e.note || '', mode: out.mode, bodyweight: bodyweightEx,
      superset: ei > 0 && !!e.superset, supersetNext: !!(next && next.superset), duration: durations[ei] || null,
      muscle: info ? info.muscle : null, equipment: equipmentLabel(e.name),
      sets: sets.map((s, si) => {
        const t = out.sets[si] || null;
        const target = t ? { weight: t.weight, reps: t.reps, min: t.min, max: t.max } : { weight: null, reps: null, min: null, max: null };
        if (target.weight == null && bodyweightEx && bw != null) target.weight = bw;
        const shownWeight = s.weight != null ? s.weight : target.weight;
        const repsTarget = s.status === 'ready' ? (t ? repsForWeight(out.mode, t, shownWeight) : null) : target.reps;
        return {
          index: si, status: s.status, weight: s.weight, reps: s.reps, target,
          shownWeight, repsTarget,
          placeholder: repsTarget != null ? String(repsTarget) : rir + ' RIR',
          trend: trendFor(out.mode, t, s),
        };
      }),
    };
  });
  const all = exercises.flatMap((e) => e.sets);
  return {
    mesoId, mesoName: meso.name, week, day, label: meso.dayLabels[day - 1] || ('Day ' + day),
    rir: deload ? null : rir, isDeload: deload, phase: weekPhase(meso, week), touched: !!stored,
    date: stored ? stored.date : null, dates: dayDates(meso, week, day), lastDone: lastDone(meso, week, day), bodyweight: bw, finished: isDayFinished(meso, week, day), exercises,
    weeks: weekCount(meso), daysPerWeek: meso.daysPerWeek,
    accumulationDone: accumulationDone(meso),
    counts: {
      total: all.length,
      done: all.filter((s) => s.status === 'complete').length,
      skipped: all.filter((s) => s.status === 'skipped').length,
    },
  };
}

/** Distinct local dates (ascending) on which a day's sets were logged; day.date when no set has a time. */
export function dayDates(meso, week, day) {
  const d = meso.days[dayKey(week, day)];
  if (!d) return [];
  const out = new Set();
  d.exercises.forEach((e) => e.sets.forEach((s) => { if (s.status === 'complete' && s.at) out.add(localDate(s.at)); }));
  if (!out.size && d.date) out.add(d.date);
  return Array.from(out).sort();
}

/** When this day number was last done in an earlier week of the meso: {week, date} (its last date), or null. */
export function lastDone(meso, week, day) {
  for (let w = week - 1; w >= 1; w--) {
    const ds = dayDates(meso, w, day);
    if (ds.length) return { week: w, date: ds[ds.length - 1] };
  }
  return null;
}

export function isDayFinished(meso, week, day) {
  const d = meso.days[dayKey(week, day)];
  if (!d) return false;
  let n = 0;
  for (const e of d.exercises) {
    for (const s of e.sets) {
      if (s.status === 'ready') return false;
      n++;
    }
  }
  return n > 0;
}

export function isDayStarted(meso, week, day) {
  const d = meso.days[dayKey(week, day)];
  return !!d && d.exercises.some((e) => e.sets.some((s) => s.status !== 'ready'));
}

export function accumulationDone(meso) {
  for (let w = 1; w <= weekCount(meso); w++) {
    if (isDeloadWeek(meso, w)) continue;
    for (let d = 1; d <= meso.daysPerWeek; d++) if (!isDayFinished(meso, w, d)) return false;
  }
  return true;
}

/** First day (week order, then day order) that is not finished; null when the meso is done. */
export function currentDay(meso) {
  for (let w = 1; w <= weekCount(meso); w++) {
    for (let d = 1; d <= meso.daysPerWeek; d++) if (!isDayFinished(meso, w, d)) return { week: w, day: d };
  }
  return null;
}

/** Week × day grid: status per cell is done | started | current | todo. */
export function gridView(meso) {
  const cur = currentDay(meso);
  const weeks = [];
  for (let w = 1; w <= weekCount(meso); w++) {
    const days = [];
    for (let d = 1; d <= meso.daysPerWeek; d++) {
      let st = isDayFinished(meso, w, d) ? 'done' : isDayStarted(meso, w, d) ? 'started' : 'todo';
      if (cur && cur.week === w && cur.day === d) st = st === 'started' ? 'current started' : 'current';
      days.push({ day: d, label: meso.dayLabels[d - 1] || ('Day ' + d), status: st, dates: dayDates(meso, w, d) });
    }
    weeks.push({ week: w, rir: rirDigit(meso, w), isDeload: isDeloadWeek(meso, w), days });
  }
  return { mesoId: meso.id, name: meso.name, current: cur, weeks };
}
