// Mesocycles: create (from a previous meso or blank), end/reopen, rename, delete, make current.
import RP from './model.js';
import { DEFAULT_SEED_OFFSET, getMeso, newId, num, today } from './state.js';
import { exerciseList, isDayFinished } from './days.js';

/**
 * Default source week when starting a new meso from this one: the last accumulation week if every
 * day of it is finished, else the latest fully finished accumulation week (what RP recommends).
 */
export function recommendedSeedWeek(meso) {
  const last = RP.weekInfo(meso.microRirs, 1).accumulationWeeks;
  for (let w = last; w >= 1; w--) {
    let all = true;
    for (let d = 1; d <= meso.daysPerWeek; d++) if (!isDayFinished(meso, w, d)) all = false;
    if (all) return w;
  }
  return last;
}

function checkMicro(micro) {
  if (!/^[0-9]+$/.test(micro) || !RP.weekInfo(micro, 1)) throw new Error('bad RIR pattern ' + micro);
  return micro;
}

function defaultName(state) { return 'Meso ' + (state.mesos.length + 1); }

/**
 * Start a new meso from an existing one: same days and exercises (as they stood in the source week),
 * week 1 seeded from that week (reps -offset), DEFAULT_SETS sets each. Becomes the current meso.
 * opts: { name, seedWeek, microRirs, seedOffset }
 */
export function newMesoFrom(state, sourceId, opts = {}) {
  const src = getMeso(state, sourceId);
  const seedWeek = num(opts.seedWeek) || recommendedSeedWeek(src);
  const micro = checkMicro(String(opts.microRirs || src.microRirs));
  const plan = [];
  for (let d = 1; d <= src.daysPerWeek; d++) plan.push(exerciseList(src, seedWeek, d));
  const meso = {
    id: newId(), name: String(opts.name || '').trim() || defaultName(state),
    microRirs: micro, daysPerWeek: src.daysPerWeek, dayLabels: src.dayLabels.slice(), createdAt: new Date().toISOString(),
    sourceMesoId: src.id, seedWeek, seedOffset: opts.seedOffset == null ? DEFAULT_SEED_OFFSET : num(opts.seedOffset),
    plan, days: {},
  };
  state.mesos.push(meso);
  state.currentMesoId = meso.id;
  return meso;
}

/** A meso with no source: empty days the user fills with exercises. opts: { name, microRirs, dayLabels } */
export function newBlankMeso(state, opts = {}) {
  const micro = checkMicro(String(opts.microRirs || '32108'));
  const labels = (opts.dayLabels || []).map((s) => String(s).trim()).filter(Boolean);
  if (!labels.length) throw new Error('at least one day');
  const meso = {
    id: newId(), name: String(opts.name || '').trim() || defaultName(state),
    microRirs: micro, daysPerWeek: labels.length, dayLabels: labels, createdAt: new Date().toISOString(),
    sourceMesoId: null, seedWeek: null, seedOffset: DEFAULT_SEED_OFFSET,
    plan: labels.map(() => []), days: {},
  };
  state.mesos.push(meso);
  state.currentMesoId = meso.id;
  return meso;
}

/** End a meso early (days left undone stay undone) or reopen it (ended = false). */
export function setEnded(state, mesoId, ended) {
  getMeso(state, mesoId).endedAt = ended ? today() : null;
  return state;
}

export function renameMeso(state, mesoId, name) {
  name = String(name || '').trim();
  if (!name) return 'Enter a name.';
  getMeso(state, mesoId).name = name;
  return null;
}

export function makeCurrent(state, mesoId) {
  if (getMeso(state, mesoId)) state.currentMesoId = mesoId;
  return state;
}

/** Delete a meso and its logged sets. If it was current, the newest remaining meso becomes current. */
export function deleteMeso(state, mesoId) {
  state.mesos = state.mesos.filter((m) => m.id !== mesoId);
  if (state.currentMesoId === mesoId) state.currentMesoId = state.mesos.length ? state.mesos[state.mesos.length - 1].id : null;
  return state;
}
