// "Target reps": what the REPS targets mean this week. The text depends on the week's phase
// (APP.weekPhase: 'normal' | 'final' | 'deload'); written in our own words. showRepsInfo(phase, rir)
// opens it as a sheet (swipe down to close).
import { openSheet } from '../ui/Sheet.jsx';
import './RepsInfoSheet.css';

export function showRepsInfo(phase, rir) {
  openSheet(<RepsInfoSheet phase={phase} rir={rir} />);
}

const SUB = { normal: 'This week', final: 'Last hard week', deload: 'Deload week' };

const TEXT = {
  normal: [
    'Each target is what to aim for on that set to keep progressing from last week.',
    'If your last reps felt much easier than planned, one or two extra reps are fine: log what you actually did. When in doubt, stay conservative.',
    'A set with no target: use clean form and stop at this week’s RIR.',
  ],
  final: [
    'This is the hardest week before the deload. Reach at least the target on every set.',
    'Going past it is fine, as long as your form holds up.',
  ],
  deload: [
    'This week is for shedding the fatigue you built up, not for pushing.',
    'Don’t chase an exact RIR. Every set should feel very easy, never a grind.',
    'Use the light work to practise technique. Easy training clears fatigue better than complete rest.',
  ],
};

function rirLine(rir) {
  return rir === 0
    ? 'This week’s RIR is 0: take sets about as close to failure as you safely can.'
    : 'This week’s RIR is ' + rir + ': end each set with about ' + rir + ' good ' + (rir === 1 ? 'rep' : 'reps') + ' still in reserve.';
}

/** phase: 'normal' | 'final' | 'deload'; rir: the week's RIR (null on a deload). */
export function RepsInfoSheet({ phase, rir }) {
  const lines = TEXT[phase] || TEXT.normal;
  return (
    <div class="repsinfo">
      <div class="sheethead">
        <h1>Target reps</h1>
        <div class="sub">{SUB[phase] || SUB.normal}</div>
      </div>
      {lines.map((t) => <p>{t}</p>)}
      {phase !== 'deload' && rir != null && (
        <p class="dim">
          {rirLine(rir)} Targets ask for about one more rep, or one more load step, than the week before.
        </p>
      )}
    </div>
  );
}
