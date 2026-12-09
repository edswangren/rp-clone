// One exercise: its name, muscle group tag and the date it was last performed, then its history: every
// logged day across all mesos, newest first, grouped by meso; one row per run of sets at the same weight
// ("180 lb × 10, 9, 9"). Rows link to that day. showExercise(name) opens it as a tall sheet (swipe down to
// close); the exercise card's name, caret and history button and the library all open it.
import * as APP from '../core/index.js';
import { useAppState } from '../lib/store.js';
import { href } from '../lib/router.js';
import { ago, fmt, longDate } from '../lib/format.js';
import { closeSheet, openSheet } from '../ui/Sheet.jsx';
import './ExerciseSheet.css';

export function showExercise(name) {
  openSheet(<ExerciseSheet name={name} />, { tall: true });
}

/** Rows of exerciseHistory() split into consecutive runs of the same meso. */
function byMeso(rows) {
  const groups = [];
  rows.forEach((r) => {
    const g = groups[groups.length - 1];
    if (g && g.mesoId === r.mesoId) g.rows.push(r);
    else groups.push({ mesoId: r.mesoId, title: r.mesoName + ' - ' + r.weeks + ' weeks', rows: [r] });
  });
  return groups;
}

export function ExerciseSheet({ name }) {
  const state = useAppState();
  const rows = APP.exerciseHistory(state, name);
  const info = APP.exerciseInfo(name);
  const last = APP.lastPerformed(state, name);
  return (
    <div class="history">
      <div class="sheethead">
        <h1>{name}</h1>
        {info && <span class="mtag">{info.muscle}</span>}
      </div>
      <div class="facts">
        <div class="fact">
          <span>Last performed</span>
          {last
            ? <b>{longDate(last)} <small>{ago(APP.daysBetween(last, APP.today()))}</small></b>
            : <b class="never">Never</b>}
        </div>
      </div>
      <h2 class="hhead">History</h2>
      {!rows.length && <div class="empty">No logged sets yet.</div>}
      {byMeso(rows).map((g) => (
        <div class="hgroup">
          <h2>{g.title}</h2>
          {g.rows.flatMap((r) => APP.groupByWeight(r.sets).map((s) => (
            <a class={'hrow' + (r.deload ? ' deload' : '')} href={href.day(r.mesoId, r.week, r.day)} onClick={closeSheet}>
              <div class="sets">
                {fmt(s.weight)} <small>lb</small> × {s.reps.join(', ')}
                {r.deload && <span class="tag">DELOAD</span>}
              </div>
              <div class="when">
                Week <b>{r.week}</b> - Day <b>{r.day}</b>
                {r.date && <div class="date">{longDate(r.date)}</div>}
              </div>
            </a>
          )))}
        </div>
      ))}
    </div>
  );
}
