// Exercise metadata: the built-in catalog (catalog.js) plus the user's own names (state.library).
import { CATALOG } from './catalog.js';
import RP from './model.js';

export const MUSCLES = ['chest', 'back', 'triceps', 'biceps', 'shoulders', 'traps', 'forearms', 'quads', 'glutes',
  'hamstrings', 'calves', 'abs'];

const BY_NAME = new Map(CATALOG.map(([name, muscle, equipment, load]) => [name.toLowerCase(), { name, muscle, equipment, load }]));

/** Catalog entry {name, muscle, equipment, load} for a name (case-insensitive), or null for a custom name. */
export function exerciseInfo(name) {
  return BY_NAME.get(String(name || '').trim().toLowerCase()) || null;
}

const MODEL_EQUIPMENT = { barbell: 'barbell', dumbbell: 'dumbbell', cable: 'cable', machine: 'machine', smith: 'machine', freemotion: 'cable' };

/**
 * Equipment as the progression model knows it (barbell | dumbbell | cable | machine | bodyweight): it picks
 * load increments and whether the weight is bodyweight. Catalog exercises use their catalog type; pulldowns
 * stay 'machine' (RP's observed increments, see model SPEC §5). Custom names fall back to the model's guess.
 */
export function modelEquipment(name) {
  const info = exerciseInfo(name);
  if (!info) return RP.equipmentFromName(name);
  if (info.load !== 'load') return 'bodyweight';
  if (/pulldown/i.test(info.name)) return 'machine';
  return MODEL_EQUIPMENT[info.equipment] || 'barbell';
}

const EQUIPMENT_LABEL = { smith: 'Smith machine', freemotion: 'Freemotion', none: 'Bodyweight', other: 'Bodyweight' };

/** What the exercise card shows under the name: "Barbell", "Cable", "Smith machine", "Bodyweight"... */
export function equipmentLabel(name) {
  const info = exerciseInfo(name);
  if (info && info.load === 'assisted') return 'Assisted machine';
  const e = info ? (info.load === 'load' ? info.equipment : 'none') : modelEquipment(name);
  return EQUIPMENT_LABEL[e] || e.charAt(0).toUpperCase() + e.slice(1);
}

/** Every name in a state's mesos (plans and logged days). */
function usedNames(state) {
  const out = new Set();
  state.mesos.forEach((m) => {
    m.plan.forEach((list) => list.forEach((e) => out.add(e.name)));
    Object.values(m.days).forEach((d) => d.exercises.forEach((e) => out.add(e.name)));
  });
  return out;
}

/**
 * The exercise library: catalog + custom names + any name used in a meso, sorted, deduplicated
 * case-insensitively. Each entry: {name, muscle (null when unknown), equipment label, custom, removable
 * (a custom name the user added that no meso uses)}.
 */
export function libraryEntries(state) {
  const seen = new Map();
  CATALOG.forEach(([name]) => seen.set(name.toLowerCase(), name));
  const used = new Set(Array.from(usedNames(state)).map((n) => n.toLowerCase()));
  const own = new Set(state.library.map((n) => n.toLowerCase()));
  state.library.concat(Array.from(usedNames(state))).forEach((n) => {
    const k = String(n).trim().toLowerCase();
    if (k && !seen.has(k)) seen.set(k, n);
  });
  return Array.from(seen.entries())
    .map(([k, name]) => {
      const info = BY_NAME.get(k);
      return { name, muscle: info ? info.muscle : null, equipment: equipmentLabel(name), custom: !info,
        removable: !info && own.has(k) && !used.has(k) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Library entries whose name contains every word of the query (case-insensitive). */
export function searchLibrary(state, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  return libraryEntries(state).filter((e) => {
    const hay = (e.name + ' ' + (e.muscle || '') + ' ' + e.equipment).toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Add a custom name to the library (no-op for catalog names and duplicates). */
export function addToLibrary(state, name) {
  name = String(name || '').trim();
  if (!name || exerciseInfo(name)) return state;
  if (!state.library.some((n) => n.toLowerCase() === name.toLowerCase())) {
    state.library.push(name);
    state.library.sort((a, b) => a.localeCompare(b));
  }
  return state;
}

export function removeFromLibrary(state, name) {
  state.library = state.library.filter((n) => n !== name);
  return state;
}
