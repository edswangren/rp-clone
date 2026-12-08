// State shape, small helpers and backup validation. Everything in core/ is pure: plain JSON state in,
// state (mutated in place) or a view model out. No DOM, no storage.
//
// State (schema 1):
// {
//   schema: 1,
//   currentMesoId: string,
//   changedAt: ISO string,                  set on every saved change (absent in the seed); the iOS shell keeps the newer of phone and folder copies
//   bodyweight: number|null,                 last bodyweight entered (default for new days)
//   library: string[],                       custom exercise names (the built-in catalog is in catalog.js)
//   mesos: [{
//     id, name, microRirs: '32108', daysPerWeek, dayLabels: string[], createdAt,
//     sourceMesoId: string|null, seedWeek: number|null, seedOffset: number,
//     plan: [[{name, note, superset?}]],     week-1 exercise list per day (index = day - 1)
//     days: { 'week|day': Day },            only days the user has touched ("materialized")
//     endedAt: 'YYYY-MM-DD'|null,            set when the meso was ended early (or finished in RP)
//   }],
// }
// Day = { bodyweight: number|null, date: 'YYYY-MM-DD'|null, exercises: [{name, note, superset?, sets: [Set]}] }
//   superset: true = done as a superset with the exercise above it (chains of 3+ allowed).
// Set = { status: 'ready'|'complete'|'skipped', weight: number|null, reps: number|null, at?: ISO time }
//   ready: weight/reps are the user's edits (null = use the target); complete: what was done, `at` when
//   it was logged (older data may lack it: fall back to day.date). A day may span several dates.
//
// A day the user has not touched is derived: its exercise list comes from the same day of the latest
// earlier touched week (else the meso's plan), and its sets from the model's defaults (days.js).

export const SCHEMA = 1;
export const DEFAULT_SETS = 3;       // week 1 and exercises without history (SPEC §13 decision 3)
export const DEFAULT_SEED_OFFSET = 2;
export const REP_CAP = 15;           // loaded lifts move up a weight instead of passing this (model SPEC §4)
export const DUMBBELL_STEP = 5;      // dumbbells come in 5 lb steps (model default: 2.5 up to 25 lb)

export function dayKey(week, day) { return week + '|' + day; }

/** '' / null / undefined -> null; numeric strings -> number; anything else -> null. */
export function num(x) {
  if (x === '' || x == null) return null;
  const n = Number(x);
  return isFinite(n) ? n : null;
}

export function clone(x) { return JSON.parse(JSON.stringify(x)); }

/** Local date as 'YYYY-MM-DD'. */
export function today(d = new Date()) {
  const p = (n) => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

/** Local date ('YYYY-MM-DD') of an ISO time. */
export function localDate(iso) { return today(new Date(iso)); }

/** Whole days from date a to date b ('YYYY-MM-DD'). */
export function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }

export function getMeso(state, id) {
  return state.mesos.find((m) => m.id === id) || null;
}

export function weekCount(meso) { return String(meso.microRirs).length; }

export function isDeloadWeek(meso, week) { return String(meso.microRirs).charAt(week - 1) === '8'; }

export function rirDigit(meso, week) { return Number(String(meso.microRirs).charAt(week - 1)); }

export function newId() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

export function emptyState() {
  return { schema: SCHEMA, currentMesoId: null, bodyweight: null, library: [], mesos: [] };
}

/** Validate and upgrade a parsed backup. Throws on anything that is not app state. */
export function loadState(obj) {
  if (!obj || typeof obj !== 'object' || obj.schema !== SCHEMA || !Array.isArray(obj.mesos)) {
    throw new Error('Not an rp-clone backup (schema ' + (obj && obj.schema) + ').');
  }
  const s = clone(obj);
  if (!Array.isArray(s.library)) s.library = [];
  s.mesos.forEach((m) => {
    if (!m.days) m.days = {};
    if (!m.plan) m.plan = [];
  });
  if (!getMeso(s, s.currentMesoId)) s.currentMesoId = s.mesos.length ? s.mesos[s.mesos.length - 1].id : null;
  return s;
}
