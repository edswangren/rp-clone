// One set of an exercise card: set menu, weight and reps fields, trend arrow, log box.
// Fields commit on change (blur or Enter); main.jsx blurs a focused field before any tap's handler runs,
// so tapping the log box right after typing logs the typed value.
import * as APP from '../core/index.js';
import { act, getMeta, getState } from '../lib/store.js';
import { fmt } from '../lib/format.js';
import { Icon, TREND_ICON } from '../ui/icons.jsx';
import { menu } from '../ui/sheets.jsx';
import { toast } from '../ui/toast.js';
import { confetti } from '../ui/confetti.js';
import './SetRow.css';

function setMenu(ref) {
  const s = APP.dayView(getState(), ref.mesoId, ref.week, ref.day).exercises[ref.ex].sets[ref.set];
  menu('Set ' + (ref.set + 1), [
    { label: 'Add set below', fn: () => act((st) => { APP.addSet(st, ref); }) },
    s.status === 'skipped'
      ? { label: 'Unskip set', fn: () => act((st) => { APP.unlogSet(st, ref); }) }
      : { label: 'Skip set', disabled: s.status !== 'ready', fn: () => act((st) => { APP.skipSet(st, ref); }) },
    { label: 'Delete set', danger: true, fn: () => act((st) => { APP.removeSet(st, ref); }, { undoToast: 'Set deleted.' }) },
  ]);
}

/** Commit a field: numbers (or empty) only; anything else is reverted with a toast. */
function commit(e, shown, apply) {
  const v = e.currentTarget.value.trim();
  if (v !== '' && APP.num(v) == null) {
    toast('Numbers only.');
    e.currentTarget.value = shown;
    return;
  }
  act((st) => { apply(st, v); });
}

function blurOnEnter(e) { if (e.key === 'Enter') e.currentTarget.blur(); }

/** Log or unlog a set; logging a weight far from the target says so, with Undo. */
function toggle(ref, e) {
  const ex = APP.dayView(getState(), ref.mesoId, ref.week, ref.day).exercises[ref.ex];
  const warn = APP.weightWarning(ex, ex.sets[ref.set]);
  const hit = APP.hitRepTarget(ex.sets[ref.set]);
  act((st) => APP.toggleSet(st, ref), warn ? { undoToast: warn } : {});
  // Confetti (Settings, off by default) when the set is now logged at or above its rep target.
  if (!getMeta().confetti || !hit) return;
  const now = APP.dayView(getState(), ref.mesoId, ref.week, ref.day).exercises[ref.ex].sets[ref.set];
  if (now && now.status === 'complete') {
    const box = e.currentTarget.querySelector('.box');
    const r = box.getBoundingClientRect();
    confetti(r.left + r.width / 2, r.top + r.height / 2);
    box.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.4)' }, { transform: 'scale(1)' }],
      { duration: 420, easing: 'cubic-bezier(.3, 1.6, .5, 1)' });
  }
}

/** setRef: {mesoId, week, day, ex, set}; s: the dayView set; isNext: the first set still to do. */
export function SetRow({ setRef, s, isNext }) {
  const skipped = s.status === 'skipped';
  const weight = fmt(s.status === 'ready' ? s.shownWeight : s.weight);
  const reps = fmt(s.reps);
  const t = s.target;
  const range = s.status === 'ready' && t.min != null && t.max != null && t.min !== t.max ? fmt(t.min) + '–' + fmt(t.max) : '';
  return (
    <div class={'row' + (skipped ? ' skipped' : s.status === 'complete' ? ' logged' : '')}>
      <button class="setmenu" aria-label="Set menu" onClick={() => setMenu(setRef)}><Icon name="kebab" /></button>
      <div class="cell">
        <input class="field" inputmode="decimal" autocomplete="off" value={weight} placeholder="lb" disabled={skipped}
          onChange={(e) => commit(e, weight, (st, v) => APP.setWeight(st, setRef, v))} onKeyDown={blurOnEnter} />
        {range && <span class="range">{range}</span>}
      </div>
      <div class="cell">
        <input class="field" inputmode="numeric" autocomplete="off" value={reps} placeholder={skipped ? 'skipped' : s.placeholder}
          disabled={skipped} onChange={(e) => commit(e, reps, (st, v) => APP.setReps(st, setRef, v))} onKeyDown={blurOnEnter} />
      </div>
      <span class="trend">{s.trend && <Icon name={TREND_ICON[s.trend]} />}</span>
      <button class={'log ' + s.status + (isNext ? ' next' : '')} aria-label="Log set"
        onClick={(e) => toggle(setRef, e)}>
        <span class="box">{s.status === 'complete' && <Icon name="check" />}</span>
      </button>
    </div>
  );
}
