// One exercise on the day screen, inside its muscle group's card (Day.jsx): name with a caret (opens the exercise sheet), equipment or bodyweight, note, the set table and the exercise menu.
// Exercises in a superset carry a colored bar on the left; the first one is tagged SUPERSET.
// The REPS column head has an info button that explains this week's rep targets.
import * as APP from '../core/index.js';
import { act, getState } from '../lib/store.js';
import { fmt, nobreak } from '../lib/format.js';
import { Icon } from '../ui/icons.jsx';
import { menu, prompt } from '../ui/sheets.jsx';
import { pickExercise } from '../ui/ExercisePicker.jsx';
import { toast } from '../ui/toast.js';
import { showExercise } from './ExerciseSheet.jsx';
import { showRepsInfo } from './RepsInfoSheet.jsx';
import { SetRow } from './SetRow.jsx';
import './ExerciseCard.css';

/** Ask for the day's bodyweight. */
export function editBodyweight(at) {
  const v = APP.dayView(getState(), at.mesoId, at.week, at.day);
  prompt('Bodyweight (lb)', fmt(v.bodyweight), (val) => {
    if (val.trim() !== '' && APP.num(val) == null) { toast('Numbers only.'); return; }
    act((st) => { APP.setBodyweight(st, at.mesoId, at.week, at.day, val); });
  }, { numeric: true });
}

function exerciseMenu(ref, count) {
  const e = APP.dayView(getState(), ref.mesoId, ref.week, ref.day).exercises[ref.ex];
  const logged = e.sets.some((s) => s.status === 'complete');
  menu(e.name, [
    { label: e.note ? 'Edit note' : 'Add note',
      fn: () => prompt('Note (shows on this exercise from now on)', e.note, (v) => act((st) => { APP.setNote(st, ref, v); })) },
    { label: 'History', fn: () => showExercise(e.name) },
    { label: 'Add set', fn: () => act((st) => { APP.addSet(st, { ...ref, set: null }); }) },
    ref.ex < count - 1 && (e.supersetNext
      ? { label: 'Unlink superset with next', fn: () => act((st) => APP.setSuperset(st, ref, false)) }
      : { label: 'Superset with next', fn: () => act((st) => APP.setSuperset(st, ref, true)) }),
    { label: 'Skip remaining sets', fn: () => act((st) => { APP.skipRest(st, ref); }) },
    { label: 'Replace exercise', disabled: logged,
      fn: () => pickExercise('Replace ' + e.name, (n) => act((st) => APP.replaceExercise(st, ref, n))) },
    { label: 'Move up', disabled: ref.ex === 0, fn: () => act((st) => { APP.moveExercise(st, ref, -1); }) },
    { label: 'Move down', disabled: ref.ex === count - 1, fn: () => act((st) => { APP.moveExercise(st, ref, 1); }) },
    { label: 'Remove exercise', danger: true,
      fn: () => act((st) => { APP.removeExercise(st, ref); }, { undoToast: 'Exercise removed.' }) },
  ].filter(Boolean));
}

/** at: {mesoId, week, day}; view: the dayView; ex: one of its exercises; next: 'ex:set' of the next set. */
export function ExerciseCard({ at, view, ex, next }) {
  const ref = { ...at, ex: ex.index };
  return (
    <div class={'ex' + (ex.superset || ex.supersetNext ? ' ss' : '')}>
      <div class="exhead">
        <button class="exname" onClick={() => showExercise(ex.name)}>
          {nobreak(ex.name)}<span class="caret"><Icon name="chevron" /></span>
        </button>
        <button class="icon" aria-label="History" onClick={() => showExercise(ex.name)}><Icon name="history" /></button>
        <button class="icon" aria-label="Exercise menu" onClick={() => exerciseMenu(ref, view.exercises.length)}>
          <Icon name="kebab" />
        </button>
      </div>
      <div class="exsub">
        {ex.bodyweight
          ? <>Bodyweight @ <button onClick={() => editBodyweight(at)}>{view.bodyweight != null ? fmt(view.bodyweight) + ' lb' : 'set'}</button></>
          : ex.equipment}
        {ex.supersetNext && !ex.superset && <span class="sstag">Superset</span>}
        {ex.mode === 'none' && ex.sets.length ? ' • no target yet: pick a weight' : ''}
      </div>
      {ex.note && <div class="note">{ex.note}</div>}
      {ex.sets.length ? (
        <>
          <div class="colheads">
            <span />
            <span>WEIGHT</span>
            <span><span class="repshead">REPS
              <button class="info" aria-label="About target reps" onClick={() => showRepsInfo(view.phase, view.rir)}>
                <Icon name="info" />
              </button>
            </span></span>
            <span />
            <span>LOG</span>
          </div>
          {ex.sets.map((s) => (
            <SetRow key={s.index} setRef={{ ...ref, set: s.index }} s={s} isNext={next === ex.index + ':' + s.index} />
          ))}
        </>
      ) : (
        <div class="nosets">No sets. <button onClick={() => act((st) => { APP.addSet(st, { ...ref, set: null }); })}>Add a set</button></div>
      )}
    </div>
  );
}
