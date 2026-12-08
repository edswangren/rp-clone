// #/new/<source?>: start a meso. From a source meso: name, RIR pattern and the source week whose weights
// carry over (its exercises are listed per day). Blank: name, RIR pattern and day names. The form is
// local state; it resets when the route (source) changes.
import { useState } from 'preact/hooks';
import * as APP from '../core/index.js';
import { act, getState } from '../lib/store.js';
import { back, go, href } from '../lib/router.js';
import { TopBar } from '../ui/TopBar.jsx';

function initialForm(state, src) {
  const name = 'Meso ' + (state.mesos.length + 1);
  return src
    ? { name, microRirs: src.microRirs, seedWeek: APP.recommendedSeedWeek(src) }
    : { name, microRirs: '32108', days: 'Monday, Tuesday, Thursday, Friday' };
}

export function NewMeso({ sourceId }) {
  const state = getState();
  const src = sourceId ? APP.getMeso(state, sourceId) : null;
  const [f, setF] = useState(() => initialForm(state, src));
  const set = (k) => (e) => { const v = e.currentTarget.value; setF((o) => ({ ...o, [k]: v })); };

  const create = () => {
    const ok = act((st) => {
      if (src) APP.newMesoFrom(st, src.id, { name: f.name, seedWeek: f.seedWeek, microRirs: f.microRirs });
      else APP.newBlankMeso(st, { name: f.name, microRirs: f.microRirs, dayLabels: String(f.days).split(',') });
    });
    if (ok) go(href.today());
  };

  const rec = src ? APP.recommendedSeedWeek(src) : null;
  const weeks = [];
  if (src) for (let w = 1; w <= APP.weekCount(src); w++) if (!APP.isDeloadWeek(src, w)) weeks.push(w);
  const days = [];
  if (src) for (let d = 1; d <= src.daysPerWeek; d++) days.push(d);

  return (
    <>
      <TopBar title="New meso" sub={src ? 'From ' + src.name : 'Blank'} onBack={() => back(href.mesos())} />
      <div class="form">
        <label>Name</label>
        <input value={f.name} onInput={set('name')} />
        <label>RIR per week (8 = deload)</label>
        <input inputmode="numeric" value={f.microRirs} onInput={set('microRirs')} />
        {src ? (
          <>
            <label>Source week (weights carry over, reps −{APP.DEFAULT_SEED_OFFSET})</label>
            <div class="seg">
              {weeks.map((w) => (
                <button class={w === f.seedWeek ? 'on' : undefined} onClick={() => setF((o) => ({ ...o, seedWeek: w }))}>
                  Wk {w}{w === rec ? ' ★' : ''}
                </button>
              ))}
            </div>
            <div class="muted hint">
              ★ last finished hard week. Exercises not done that week fall back to the latest week they were.
              Week 1 gets {APP.DEFAULT_SETS} sets each.
            </div>
            <h2>Exercises</h2>
            {days.map((d) => (
              <div class="list bleed">
                <div class="item">
                  <div class="grow">
                    <b>{src.dayLabels[d - 1]}</b>
                    <div class="sub">{APP.exerciseList(src, f.seedWeek, d).map((e) => e.name).join(' • ')}</div>
                  </div>
                </div>
              </div>
            ))}
          </>
        ) : (
          <>
            <label>Days (comma-separated)</label>
            <input value={f.days} onInput={set('days')} />
            <div class="muted hint">Add exercises on each day of week 1; later weeks copy them.</div>
          </>
        )}
        <button class="btn primary block" onClick={create}>Create</button>
      </div>
    </>
  );
}
