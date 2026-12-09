// Exercise history across all mesos (the exercise sheet).
import { isDeloadWeek, localDate, weekCount } from './state.js';

/**
 * Completed sets of one exercise across all mesos, newest first, one entry per logged day. `date` is the
 * last local date a set of it was logged (set times; day.date for sets without one).
 */
export function exerciseHistory(state, name) {
  const out = [];
  state.mesos.slice().reverse().forEach((m) => {
    const keys = Object.keys(m.days).map((k) => { const p = k.split('|'); return { w: +p[0], d: +p[1], k }; });
    keys.sort((a, b) => b.w - a.w || b.d - a.d);
    keys.forEach((x) => {
      const day = m.days[x.k];
      const sets = [];
      let date = null;
      day.exercises.forEach((e) => {
        if (e.name !== name) return;
        e.sets.forEach((s) => {
          if (s.status !== 'complete') return;
          sets.push({ weight: s.weight, reps: s.reps });
          const d = s.at ? localDate(s.at) : day.date;
          if (d && (!date || d > date)) date = d;
        });
      });
      if (sets.length) {
        out.push({ mesoId: m.id, mesoName: m.name, weeks: weekCount(m), week: x.w, day: x.d, label: m.dayLabels[x.d - 1] || '',
          date, deload: isDeloadWeek(m, x.w), sets });
      }
    });
  });
  return out;
}

/** The last date ('YYYY-MM-DD') a set of this exercise was logged, in any meso, or null. */
export function lastPerformed(state, name) {
  let last = null;
  exerciseHistory(state, name).forEach((r) => { if (r.date && (!last || r.date > last)) last = r.date; });
  return last;
}

/** Consecutive sets at the same weight, merged: [{weight, reps: [..]}] ("180 lb × 10, 9, 9"). */
export function groupByWeight(sets) {
  const groups = [];
  sets.forEach((s) => {
    const g = groups[groups.length - 1];
    if (g && g.weight === s.weight) g.reps.push(s.reps); else groups.push({ weight: s.weight, reps: [s.reps] });
  });
  return groups;
}
