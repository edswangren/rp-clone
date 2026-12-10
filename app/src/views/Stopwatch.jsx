// The lap stopwatch (core/stopwatch.js), fully manual like the iOS Clock app's. The workout top bar's timer
// icon (green while running, with the current lap time beside it) opens it in a tall drawer, as does a swipe
// up on the tab bar: the current lap big, the total under it, Reset and Start/Lap buttons, and the lap list.
// Swipe the drawer down to get back to the workout; the stopwatch keeps running. Logging sets never touches it.
import { useEffect, useState } from 'preact/hooks';
import * as APP from '../core/index.js';
import { useAppState } from '../lib/store.js';
import { getStopwatch, lapStopwatch, resetStopwatch, startStopwatch } from '../lib/stopwatch.js';
import { clock, clockCs } from '../lib/format.js';
import { openSheet } from '../ui/Sheet.jsx';
import { Icon } from '../ui/icons.jsx';
import './Stopwatch.css';

/** The stopwatch drawer, for openSheet / pullSheet. */
export function stopwatchSheet() { return { content: <StopwatchSheet />, opts: { tall: true } }; }

/** Opens the stopwatch drawer (the top bar icon's action). */
export function openStopwatch() { const s = stopwatchSheet(); openSheet(s.content, s.opts); }

// The current time, redrawn every frame (hundredths of a second) or every `every` ms, while `on`.
function useNow(on = true, every = 0) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return undefined;
    setNow(Date.now());
    if (every) {
      const id = setInterval(() => setNow(Date.now()), every);
      return () => clearInterval(id);
    }
    let id;
    const tick = () => { setNow(Date.now()); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [on]);
  return now;
}

/**
 * The top bar's stopwatch button: the timer icon, and while the stopwatch runs the current lap time in green
 * to its left, sliding out of the gap beside the title. Only this button redraws as the time ticks.
 */
export function StopwatchButton() {
  useAppState();
  const sw = getStopwatch();
  const now = useNow(!!sw, 250); // whole seconds: four redraws a second is plenty
  const v = APP.stopwatchView(sw, now);
  return (
    <button class={'icon swbutton' + (v ? ' on' : '')} aria-label="Stopwatch" onClick={openStopwatch}>
      <span class="swmini" aria-hidden={!v}><span>{clock(v ? v.lapMs : 0)}</span></span>
      <Icon name="timer" />
    </button>
  );
}

export function StopwatchSheet() {
  useAppState();
  const now = useNow();
  const v = APP.stopwatchView(getStopwatch(), now);
  return (
    <div class="sw">
      <div class="swclock" role="timer">
        <div class="swlabel">{v ? 'Lap ' + v.lap : ''}</div>
        <div class={'swbig' + (v ? ' on' : '') + (v && v.lapMs >= 3600e3 ? ' long' : '')}>{clockCs(v ? v.lapMs : 0)}</div>
        <div class="swtotal">Total {clockCs(v ? v.totalMs : 0)}</div>
      </div>
      <div class="swbtns">
        <button class="swbtn" disabled={!v} onClick={resetStopwatch}>Reset</button>
        {v
          ? <button class="swbtn go" onClick={lapStopwatch}>Lap</button>
          : <button class="swbtn go" onClick={startStopwatch}>Start</button>}
      </div>
      {v && (
        <ol class="swlaps">
          <li class="cur"><span>Lap {v.lap}</span><span>{clockCs(v.lapMs)}</span></li>
          {v.laps.slice().reverse().map((l) => <li key={l.n}><span>Lap {l.n}</span><span>{clockCs(l.ms)}</span></li>)}
        </ol>
      )}
    </div>
  );
}
