// Exercise history across all mesos (the history sheet).
import { isDeloadWeek, weekCount } from './state.js';

/** Completed sets of one exercise across all mesos, newest first, one entry per logged day. */
export function exerciseHistory(state, name) {
  const out = [];
  state.mesos.slice().reverse().forEach((m) => {
    const keys = Object.keys(m.days).map((k) => { const p = k.split('|'); return { w: +p[0], d: +p[1], k }; });
    keys.sort((a, b) => b.w - a.w || b.d - a.d);
    keys.forEach((x) => {
      const day = m.days[x.k];
      const sets = [];
      day.exercises.forEach((e) => {
        if (e.name !== name) return;
        e.sets.forEach((s) => { if (s.status === 'complete') sets.push({ weight: s.weight, reps: s.reps }); });
      });
      if (sets.length) {
        out.push({ mesoId: m.id, mesoName: m.name, weeks: weekCount(m), week: x.w, day: x.d, label: m.dayLabels[x.d - 1] || '',
          date: day.date, deload: isDeloadWeek(m, x.w), sets });
      }
    });
  });
  return out;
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
