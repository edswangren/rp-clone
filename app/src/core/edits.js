// Edits to a day: sets, exercises, notes, bodyweight. Each takes a ref and mutates state in place.
// ref = { mesoId, week, day, ex, set } (ex, set: 0-based indexes into the day's lists).
// Functions that can be refused return an error string for the user (null when done).
import { dayKey, getMeso, num, today } from './state.js';
import { addToLibrary } from './exercises.js';
import { dayView, ensureDay, prescribe, readySets } from './days.js';

function storedExercise(state, ref) {
  const d = ensureDay(state, ref.mesoId, ref.week, ref.day);
  const e = d.exercises[ref.ex];
  if (!e) throw new Error('no exercise ' + ref.ex);
  return e;
}

function storedSet(state, ref) {
  const s = storedExercise(state, ref).sets[ref.set];
  if (!s) throw new Error('no set ' + ref.set);
  return s;
}

/**
 * Enter a weight on a set. On a ready set, later ready sets of the exercise that showed the same weight
 * follow it (RP's "auto-fill matching weights").
 */
export function setWeight(state, ref, value) {
  const v = num(value);
  const view = dayView(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex];
  const before = view.sets[ref.set].shownWeight;
  const e = storedExercise(state, ref);
  const s = e.sets[ref.set];
  s.weight = v;
  if (s.status !== 'ready') return state;
  for (let i = ref.set + 1; i < e.sets.length; i++) {
    if (e.sets[i].status === 'ready' && view.sets[i].shownWeight === before && before != null) e.sets[i].weight = v;
  }
  return state;
}

export function setReps(state, ref, value) {
  storedSet(state, ref).reps = num(value);
  return state;
}

/** Log a set with the shown weight and reps (entered, else target), stamped with the time. Returns an error
 * string or null. */
export function logSet(state, ref, now = new Date()) {
  const v = dayView(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex].sets[ref.set];
  const weight = v.weight != null ? v.weight : v.shownWeight;
  const reps = v.reps != null ? v.reps : v.repsTarget;
  if (weight == null) return 'Enter a weight first.';
  if (reps == null || reps <= 0) return 'Enter reps first.';
  const s = storedSet(state, ref);
  s.status = 'complete'; s.weight = weight; s.reps = reps; s.at = now.toISOString();
  const d = getMeso(state, ref.mesoId).days[dayKey(ref.week, ref.day)];
  if (!d.date) d.date = today(now);
  return null;
}

/** How far (fraction) a logged weight may be from the target before logging warns. */
export const WEIGHT_WARN_FRAC = 0.15;

/**
 * A warning when logging this set would record a weight far from its target (likely a typo), else null.
 * ex, set: from dayView. Bodyweight exercises and sets without a target weight never warn.
 */
export function weightWarning(ex, set) {
  const target = set.target.weight;
  const w = set.weight != null ? set.weight : set.shownWeight;
  if (ex.bodyweight || set.status !== 'ready' || !target || w == null) return null;
  if (Math.abs(w - target) / target <= WEIGHT_WARN_FRAC) return null;
  return 'Logged ' + w + ' lb; target was ' + target + ' lb.';
}

/**
 * Whether logging this ready set meets its rep target: the reps it would log (entered, else the target)
 * are at least the target for its weight. A set without a rep target (RIR only) never hits one.
 * set: from dayView.
 */
export function hitRepTarget(set) {
  const target = set.repsTarget;
  const reps = set.reps != null ? set.reps : target;
  return set.status === 'ready' && target != null && reps != null && reps >= target;
}

/** Undo a log or skip: the set is ready again; logged values stay as edits. */
export function unlogSet(state, ref) {
  const s = storedSet(state, ref);
  if (s.status === 'skipped') { s.weight = null; s.reps = null; }
  s.status = 'ready';
  delete s.at;
  return state;
}

/** Log a ready set, or undo a logged/skipped one. Returns an error string or null. */
export function toggleSet(state, ref, now) {
  const s = storedSet(state, ref);
  if (s.status === 'ready') return logSet(state, ref, now);
  unlogSet(state, ref);
  return null;
}

export function skipSet(state, ref) {
  const s = storedSet(state, ref);
  s.status = 'skipped'; s.weight = null; s.reps = null;
  delete s.at;
  return state;
}

/** Skip every ready set of one exercise (ref.ex) or, with ex omitted, of the whole day. */
export function skipRest(state, ref) {
  const d = ensureDay(state, ref.mesoId, ref.week, ref.day);
  d.exercises.forEach((e, i) => {
    if (ref.ex != null && i !== ref.ex) return;
    e.sets.forEach((s) => { if (s.status === 'ready') { s.status = 'skipped'; s.weight = null; s.reps = null; } });
  });
  return state;
}

/** Add a ready set after ref.set (or at the end when ref.set is null). */
export function addSet(state, ref) {
  const e = storedExercise(state, ref);
  const at = ref.set == null ? e.sets.length : ref.set + 1;
  e.sets.splice(at, 0, { status: 'ready', weight: null, reps: null });
  return state;
}

export function removeSet(state, ref) {
  storedExercise(state, ref).sets.splice(ref.set, 1);
  return state;
}

function defaultSetCount(state, mesoId, week, day, name) {
  return prescribe(state, getMeso(state, mesoId), week, day, name, null).sets.length;
}

/** Add an exercise to a day (at the end, or at index `at`). Custom names join the library. */
export function addExercise(state, mesoId, week, day, name, at) {
  name = String(name || '').trim();
  if (!name) return 'Pick an exercise.';
  const d = ensureDay(state, mesoId, week, day);
  const e = { name, note: '', sets: readySets(defaultSetCount(state, mesoId, week, day, name)) };
  const i = at == null ? d.exercises.length : at;
  d.exercises.splice(i, 0, e);
  unlink(d.exercises[i + 1]);
  addToLibrary(state, name);
  return null;
}

/** Swap an exercise for another. Refused once a set of it has been logged. */
export function replaceExercise(state, ref, name) {
  name = String(name || '').trim();
  if (!name) return 'Pick an exercise.';
  const e = storedExercise(state, ref);
  if (e.sets.some((s) => s.status === 'complete')) return 'Sets are already logged; add a new exercise instead.';
  e.name = name;
  e.sets = [];
  e.sets = readySets(defaultSetCount(state, ref.mesoId, ref.week, ref.day, name));
  addToLibrary(state, name);
  return null;
}

/** Remove an exercise. The middle of a superset chain closes up; the first one's partner stands alone. */
export function removeExercise(state, ref) {
  const list = ensureDay(state, ref.mesoId, ref.week, ref.day).exercises;
  const [e] = list.splice(ref.ex, 1);
  unlink(list[ref.ex], !e.superset);
  return state;
}

function unlink(e, yes = true) { if (e && yes) delete e.superset; }

/** Move an exercise up (dir -1) or down (+1). A moved exercise leaves its superset. */
export function moveExercise(state, ref, dir) {
  const list = ensureDay(state, ref.mesoId, ref.week, ref.day).exercises;
  const to = ref.ex + dir;
  if (to < 0 || to >= list.length) return state;
  unlink(list[ref.ex]); unlink(list[ref.ex + 1]);
  const [e] = list.splice(ref.ex, 1);
  list.splice(to, 0, e);
  unlink(list[to + 1]);
  return state;
}

/** Link exercise ref.ex with the next one as a superset (on), or unlink them. */
export function setSuperset(state, ref, on) {
  const next = ensureDay(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex + 1];
  if (!next) return 'No exercise below to superset with.';
  if (on) next.superset = true; else unlink(next);
  return null;
}

export function setNote(state, ref, text) {
  storedExercise(state, ref).note = String(text || '').trim();
  return state;
}

export function setBodyweight(state, mesoId, week, day, value) {
  const v = num(value);
  ensureDay(state, mesoId, week, day).bodyweight = v;
  if (v != null) state.bodyweight = v;
  return state;
}
