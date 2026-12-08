// Import: RP Hypertrophy's data export (+ an optional manual-log CSV) -> app state.
import { DEFAULT_SEED_OFFSET, dayKey, emptyState, getMeso, num, today } from './state.js';
import { recommendedSeedWeek } from './mesos.js';

/** ISO timestamp -> local 'YYYY-MM-DD' (null when blank or invalid). */
function localDate(s) {
  if (!s) return null;
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return today(d);
}

/** Minimal CSV parser (quoted fields, "" escapes). Returns rows as objects keyed by the header. */
export function parseCsv(text) {
  let rows = [];
  let row = [];
  let field = '';
  let q = false;
  text = String(text).replace(/\r\n?/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  rows = rows.filter((r) => r.length > 1 || r[0] !== '');
  const head = rows.shift() || [];
  return rows.map((r) => {
    const o = {};
    head.forEach((h, j) => { o[h] = r[j] == null ? '' : r[j]; });
    return o;
  });
}

function importSet(s) {
  if (s.status === 'complete') return { status: 'complete', weight: s.weight, reps: s.reps, at: s.finishedAt };
  if (s.status === 'skipped') return { status: 'skipped', weight: null, reps: null };
  return { status: 'ready', weight: null, reps: null };
}

const byPosition = (a, b) => a.position - b.position;

/**
 * Build app state from RP's export (parsed JSON array) plus optional manual-log rows
 * (meso, week, day, exercise, setPos, weight, reps, status; 1-based). Only days with at least one
 * completed or skipped set are imported; later days are derived by the model like any untouched day.
 */
export function fromRpExport(raw, manualRows = []) {
  const state = emptyState();
  const mesos = raw.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const idOf = {};
  mesos.forEach((m) => { idOf[m.id] = m.key || String(m.id); });
  let lastBw = null;
  mesos.forEach((m) => {
    const meso = {
      id: idOf[m.id], name: m.name, microRirs: String(m.microRirs), daysPerWeek: m.days, dayLabels: [],
      createdAt: m.createdAt, sourceMesoId: m.sourceMesoId != null && idOf[m.sourceMesoId] ? idOf[m.sourceMesoId] : null,
      seedWeek: null, seedOffset: DEFAULT_SEED_OFFSET, plan: [], days: {}, endedAt: localDate(m.finishedAt),
    };
    (m.weeks || []).forEach((wk) => {
      (wk.days || []).forEach((d) => {
        const week = d.week + 1;
        const day = d.position + 1;
        if (!meso.dayLabels[day - 1]) meso.dayLabels[day - 1] = d.label || ('Day ' + day);
        const exercises = (d.exercises || []).slice().sort(byPosition).map((e) => ({
          name: e.name, note: '', sets: (e.sets || []).slice().sort(byPosition).map(importSet),
        }));
        if (week === 1) meso.plan[day - 1] = exercises.map((e) => ({ name: e.name, note: '' }));
        const touched = exercises.some((e) => e.sets.some((s) => s.status !== 'ready'));
        if (!touched) return;
        const stamps = [];
        exercises.forEach((e) => e.sets.forEach((s) => { if (s.at) stamps.push(s.at); delete s.at; }));
        stamps.sort();
        meso.days[dayKey(week, day)] = {
          bodyweight: d.bodyweight == null ? null : d.bodyweight,
          date: localDate(stamps[0]) || localDate(d.finishedAt), exercises,
        };
        if (d.bodyweight != null) lastBw = d.bodyweight;
      });
    });
    for (let i = 0; i < meso.daysPerWeek; i++) {
      if (!meso.plan[i]) meso.plan[i] = [];
      if (!meso.dayLabels[i]) meso.dayLabels[i] = 'Day ' + (i + 1);
    }
    state.mesos.push(meso);
  });
  manualRows.forEach((r) => {
    const meso = state.mesos.find((m) => m.name === r.meso);
    if (!meso) throw new Error('manual log: unknown meso ' + r.meso);
    const d = meso.days[dayKey(+r.week, +r.day)];
    if (!d) throw new Error('manual log: day not in export ' + r.week + '|' + r.day);
    const e = d.exercises.find((x) => x.name === r.exercise);
    if (!e) throw new Error('manual log: exercise not on that day ' + r.exercise);
    const pos = +r.setPos - 1;
    while (e.sets.length <= pos) e.sets.push({ status: 'ready', weight: null, reps: null });
    const st = r.status || 'complete';
    e.sets[pos] = st === 'complete' ? { status: 'complete', weight: num(r.weight), reps: num(r.reps) } : { status: st, weight: null, reps: null };
    const m = /(\d{4}-\d{2}-\d{2})/.exec(r.source || '');
    if (m && !d.date) d.date = m[1];
  });
  state.mesos.forEach((meso) => {
    const src = meso.sourceMesoId ? getMeso(state, meso.sourceMesoId) : null;
    if (src) meso.seedWeek = recommendedSeedWeek(src);
  });
  state.bodyweight = lastBw;
  state.currentMesoId = state.mesos.length ? state.mesos[state.mesos.length - 1].id : null;
  return state;
}
