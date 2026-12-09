// #/library: every exercise the app knows (catalog, custom names, names used in mesos), searchable and
// grouped by muscle. Tap a name for its history. Type a new name to add it as a custom exercise; custom
// names no meso uses can be removed from their menu.
import { useState } from 'preact/hooks';
import * as APP from '../core/index.js';
import { act, getState } from '../lib/store.js';
import { back, href } from '../lib/router.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar } from '../ui/TopBar.jsx';
import { confirm } from '../ui/sheets.jsx';
import { groupByMuscle } from '../ui/ExercisePicker.jsx';
import { showExercise } from './ExerciseSheet.jsx';
import './Library.css';

function removeEntry(name) {
  confirm('Remove “' + name + '” from the library? History is kept.', 'Remove',
    () => act((st) => { APP.removeFromLibrary(st, name); }));
}

export function Library() {
  const [q, setQ] = useState('');
  const state = getState();
  const entries = APP.searchLibrary(state, q);
  const typed = q.trim();
  const exact = typed && APP.libraryEntries(state).some((e) => e.name.toLowerCase() === typed.toLowerCase());
  const add = () => { act((st) => { APP.addToLibrary(st, typed); }); setQ(''); };
  return (
    <>
      <TopBar title="Exercise library" plain onBack={() => back(href.settings())} />
      <div class="libsearch">
        <input class="textin" type="search" value={q} placeholder="Search or add an exercise" autocomplete="off"
          onInput={(e) => setQ(e.currentTarget.value)} />
      </div>
      {typed && !exact && (
        <div class="list"><button class="item libadd" onClick={add}>+ Add “{typed}”</button></div>
      )}
      {groupByMuscle(entries).map((g) => (
        <>
          <h2>{g.label}</h2>
          <div class="list">
            {g.list.map((e) => (
              <div class="item">
                <button class="grow libname" onClick={() => showExercise(e.name)}>
                  {e.name}<div class="sub">{e.equipment}</div>
                </button>
                {e.removable && (
                  <button class="icon" aria-label={'Remove ' + e.name} onClick={() => removeEntry(e.name)}><Icon name="kebab" /></button>
                )}
              </div>
            ))}
          </div>
        </>
      ))}
      {!entries.length && !typed && <div class="empty">No exercises.</div>}
    </>
  );
}
