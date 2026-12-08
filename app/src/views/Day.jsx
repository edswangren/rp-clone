// The workout screens. <Today/> (#/) shows the current meso's next unfinished day, or an empty state;
// <Day/> (#/d/meso/week/day) shows one day: top bar with progress, the weeks calendar (toggle), the
// deload banner, one card per exercise and "+ Add exercise".
import { useState } from 'preact/hooks';
import * as APP from '../core/index.js';
import { act, canUndo, getState, undo } from '../lib/store.js';
import { href } from '../lib/router.js';
import { ago, longDate, shortDate } from '../lib/format.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar } from '../ui/TopBar.jsx';
import { menu } from '../ui/sheets.jsx';
import { pickExercise } from '../ui/ExercisePicker.jsx';
import { Calendar } from './Calendar.jsx';
import { StopwatchBar, stopwatchIcon } from './Stopwatch.jsx';
import { getStopwatch } from '../lib/stopwatch.js';
import { ExerciseCard, editBodyweight } from './ExerciseCard.jsx';
import './Day.css';

export function Today() {
  const state = getState();
  const m = state.currentMesoId ? APP.getMeso(state, state.currentMesoId) : null;
  if (!m) {
    return (
      <div class="empty">
        <h1>No training data yet</h1>
        <p>Import a backup in Settings, or start a new meso.</p>
        <a class="btn primary" href={href.settings()}>Import backup</a> <a class="btn" href={href.newMeso()}>New meso</a>
      </div>
    );
  }
  const cur = APP.currentDay(m);
  if (!cur) {
    return (
      <div class="empty">
        <h1>{m.name} is complete</h1>
        <p>Start the next meso from it.</p>
        <a class="btn primary" href={href.newMeso(m.id)}>New meso from {m.name}</a>
      </div>
    );
  }
  return <Day mesoId={m.id} week={cur.week} day={cur.day} />;
}

function addExercise(at) {
  pickExercise('Add exercise', (name) => act((st) => APP.addExercise(st, at.mesoId, at.week, at.day, name)));
}

export function Day({ mesoId, week, day }) {
  const [calOpen, setCalOpen] = useState(false);
  const state = getState();
  const m = APP.getMeso(state, mesoId);
  if (!m || !(week >= 1 && week <= APP.weekCount(m) && day >= 1 && day <= m.daysPerWeek)) {
    return <div class="empty">Day not found.</div>;
  }
  const v = APP.dayView(state, mesoId, week, day);
  const at = { mesoId, week, day };
  let next = null; // the first set still to do: its log box is outlined green
  v.exercises.forEach((e) => e.sets.forEach((s) => { if (!next && s.status === 'ready') next = e.index + ':' + s.index; }));
  const pct = v.counts.total ? Math.round(100 * v.counts.done / v.counts.total) : 0;
  const now = APP.today();
  const when = (date) => { const n = APP.daysBetween(date, now); return n <= 1 ? ago(n) : shortDate(date); };
  // Real dates, not the plan's weekdays: the date(s) this day was done, else how long since it was last done.
  const dateLine = v.dates.length
    ? when(v.dates[0]) + (v.dates.length > 1 ? ' – ' + when(v.dates[v.dates.length - 1]) : '')
    : v.lastDone ? 'last done ' + ago(APP.daysBetween(v.lastDone.date, now)) : null;

  const dayMenu = () => menu('Week ' + week + ' · Day ' + day, [
    { label: 'Undo last change', disabled: !canUndo(), fn: undo },
    { label: calOpen ? 'Hide weeks' : 'Show weeks', fn: () => setCalOpen((o) => !o) },
    { label: 'Bodyweight', fn: () => editBodyweight(at) },
    { label: 'Add exercise', fn: () => addExercise(at) },
    { label: 'Finish day (skip remaining sets)',
      fn: () => act((st) => { APP.skipRest(st, at); }, { undoToast: 'Day finished.' }) },
  ]);

  return (
    <>
      <TopBar
        title={<>Week {week} <span class="dimpart">Day {day}</span></>}
        sub={(dateLine ? dateLine + ' • ' : '') + v.mesoName + ' • ' + (v.isDeload ? 'Deload' : v.rir + ' RIR')}
        below={<div class="progress"><div style={{ width: pct + '%' }} /></div>}>
        {v.finished && (
          <span class="donemark" title={v.date ? 'Done ' + longDate(v.date) : 'Done'}><Icon name="check" /></span>
        )}
        <button class={'icon' + (getStopwatch() ? ' on' : '')} aria-label="Stopwatch" onClick={stopwatchIcon}>
          <Icon name="timer" />
        </button>
        <button class={'icon' + (calOpen ? ' on' : '')} aria-label="Weeks and days" onClick={() => setCalOpen((o) => !o)}>
          <Icon name="calendar" />
        </button>
        <button class="icon" aria-label="Workout menu" onClick={dayMenu}><Icon name="kebab" /></button>
      </TopBar>
      {calOpen && <Calendar meso={m} week={week} day={day} />}
      {v.isDeload && !v.accumulationDone && (
        <div class="banner">Some accumulation days are not finished yet. Finish or skip them before the deload.</div>
      )}
      {APP.muscleRuns(v.exercises).map((g) => (
        <section class={'mgroup' + (g.muscle ? ' tagged' : '') + (g.exercises[0].superset ? ' ssjoin' : '')} key={g.exercises[0].index}>
          {g.muscle && <div class="muscletag">{g.muscle}</div>}
          {g.exercises.map((e) => <ExerciseCard key={e.index} at={at} view={v} ex={e} next={next} />)}
        </section>
      ))}
      <button class="addex" onClick={() => addExercise(at)}>+ Add exercise</button>
      <StopwatchBar />
    </>
  );
}
