// Exercise picker sheet: search the library (catalog + custom + used names), grouped by muscle, or add a
// custom name. pickExercise(title, fn): fn(name) runs with the chosen name; the caller's core function
// (addExercise / replaceExercise) adds custom names to the library.
import { useEffect, useRef, useState } from 'preact/hooks';
import * as APP from '../core/index.js';
import { getState } from '../lib/store.js';
import { capitalize } from '../lib/format.js';
import { closeSheet, openSheet } from './Sheet.jsx';
import './ExercisePicker.css';

export function pickExercise(title, fn) {
  openSheet(<ExercisePicker title={title} onPick={fn} />, { tall: true });
}

/** Entries grouped by muscle in MUSCLES order; custom names (no muscle) last. */
export function groupByMuscle(entries) {
  const groups = new Map();
  APP.MUSCLES.concat([null]).forEach((m) => groups.set(m, []));
  entries.forEach((e) => {
    if (!groups.has(e.muscle)) groups.set(e.muscle, []);
    groups.get(e.muscle).push(e);
  });
  return Array.from(groups.entries()).filter(([, list]) => list.length)
    .map(([muscle, list]) => ({ label: muscle ? capitalize(muscle) : 'Custom', list }));
}

function ExercisePicker({ title, onPick }) {
  const [q, setQ] = useState('');
  const input = useRef(null);
  useEffect(() => { input.current.focus(); }, []);
  const entries = APP.searchLibrary(getState(), q);
  const typed = q.trim();
  const exact = typed && APP.libraryEntries(getState()).some((e) => e.name.toLowerCase() === typed.toLowerCase());
  const pick = (name) => { closeSheet(); onPick(name); };
  return (
    <div class="picker">
      <h3>{title}</h3>
      <input ref={input} type="search" value={q} placeholder="Search or type a new exercise" autocomplete="off"
        onInput={(e) => setQ(e.currentTarget.value)} />
      <div class="picklist">
        {typed && !exact && <button class="opt add" onClick={() => pick(typed)}>+ Add “{typed}”</button>}
        {groupByMuscle(entries).map((g) => (
          <div class="pickgroup">
            <h4>{g.label}</h4>
            {g.list.map((e) => (
              <button class="opt" onClick={() => pick(e.name)}>
                {e.name}<small>{e.equipment}</small>
              </button>
            ))}
          </div>
        ))}
        {!entries.length && !typed && <div class="opt muted">No exercises. Type a name.</div>}
      </div>
    </div>
  );
}
