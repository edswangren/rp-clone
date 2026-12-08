// Rest and exercise timers, derived from set log times (Set.at), so they survive relaunches and need no
// stored timer state. A superset chain counts as one exercise. Times are epoch milliseconds.
import { dayKey, getMeso } from './state.js';

/** The timer stops this long after the last logged set. */
export const TIMER_IDLE_MS = 30 * 60e3;

/** Superset unit of each exercise: the index of the first exercise in its chain. */
function units(exercises) {
  const out = [];
  exercises.forEach((e, i) => out.push(i > 0 && e.superset ? out[i - 1] : i));
  return out;
}

/** Logged sets with a time, oldest first: [{ex, t}]. */
function logs(d) {
  const out = [];
  d.exercises.forEach((e, ex) => e.sets.forEach((s) => {
    if (s.status === 'complete' && s.at) out.push({ ex, t: Date.parse(s.at) });
  }));
  return out.sort((a, b) => a.t - b.t);
}

/**
 * When a unit's exercise clock starts: at the end of the exercise before it (the latest log before the
 * unit's first set, within TIMER_IDLE_MS), like a stopwatch reset per exercise; else at its first set.
 */
function unitStart(L, unit, u) {
  const first = L.find((l) => unit[l.ex] === u);
  let prev = null;
  L.forEach((l) => { if (l.t < first.t && unit[l.ex] !== u) prev = l.t; });
  return prev != null && first.t - prev <= TIMER_IDLE_MS ? prev : first.t;
}

/**
 * The running timer of one day, or null when nothing is running: no set logged yet, the last log is more
 * than TIMER_IDLE_MS old, or no set is left to do. {restStart: the last log, exercise: name(s) of the
 * exercise holding the next set to do, exerciseStart: when that exercise's clock started}.
 */
export function timerView(meso, week, day, now = Date.now()) {
  const d = meso.days[dayKey(week, day)];
  if (!d) return null;
  const L = logs(d);
  if (!L.length) return null;
  const last = L[L.length - 1].t;
  if (now - last > TIMER_IDLE_MS) return null;
  const nextEx = d.exercises.findIndex((e) => e.sets.some((s) => s.status === 'ready'));
  if (nextEx < 0) return null;
  const unit = units(d.exercises);
  const u = unit[nextEx];
  const started = L.some((l) => unit[l.ex] === u);
  return {
    restStart: last,
    exercise: d.exercises.filter((e, i) => unit[i] === u).map((e) => e.name).join(' + '),
    exerciseStart: started ? unitStart(L, unit, u) : last,
  };
}

/**
 * Time spent on each finished exercise of a day (ms, from its clock start to its last set), on the first
 * exercise of a superset; null for the others, unfinished exercises and exercises without timed sets.
 */
export function exerciseDurations(d) {
  if (!d) return [];
  const L = logs(d);
  const unit = units(d.exercises);
  return d.exercises.map((e, i) => {
    if (unit[i] !== i) return null;
    const members = d.exercises.filter((x, j) => unit[j] === i);
    if (members.some((x) => x.sets.some((s) => s.status === 'ready'))) return null;
    const mine = L.filter((l) => unit[l.ex] === i);
    if (!mine.length) return null;
    const ms = mine[mine.length - 1].t - unitStart(L, unit, i);
    return ms > 0 ? ms : null;
  });
}

/** The current meso's running timer with its day ({week, day, ...timerView}), or null. */
export function activeTimer(state, now = Date.now()) {
  const m = state.currentMesoId ? getMeso(state, state.currentMesoId) : null;
  if (!m) return null;
  let best = null;
  Object.keys(m.days).forEach((k) => {
    const [week, day] = k.split('|').map(Number);
    const t = timerView(m, week, day, now);
    if (t && (!best || t.restStart > best.restStart)) best = { week, day, ...t };
  });
  return best;
}
