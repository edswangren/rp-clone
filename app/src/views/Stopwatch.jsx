// The lap stopwatch (core/stopwatch.js), fully manual like the iOS Clock app's. The top bar's timer icon
// (green while running) opens it in a tall drawer: the current lap big, the total under it, Reset and
// Start/Lap buttons, and the lap list. Swipe the drawer down to get back to the workout; the stopwatch
// keeps running. Logging sets never touches it.
import { useEffect, useState } from 'preact/hooks';
import * as APP from '../core/index.js';
import { useAppState } from '../lib/store.js';
import { getStopwatch, lapStopwatch, resetStopwatch, startStopwatch } from '../lib/stopwatch.js';
import { clock } from '../lib/format.js';
import { openSheet } from '../ui/Sheet.jsx';
import './Stopwatch.css';

/** Opens the stopwatch drawer (the top bar icon's action). */
export function openStopwatch() { openSheet(<StopwatchSheet />, { tall: true }); }

function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function StopwatchSheet() {
  useAppState();
  const now = useNow();
  const v = APP.stopwatchView(getStopwatch(), now);
  return (
    <div class="sw">
      <div class="swclock" role="timer">
        <div class="swlabel">{v ? 'Lap ' + v.lap : 'Stopwatch'}</div>
        <div class={'swbig' + (v ? ' on' : '')}>{clock(v ? v.lapMs : 0)}</div>
        <div class="swtotal">Total {clock(v ? v.totalMs : 0)}</div>
      </div>
      <div class="swbtns">
        <button class="swbtn" disabled={!v} onClick={resetStopwatch}>Reset</button>
        {v
          ? <button class="swbtn go" onClick={lapStopwatch}>Lap</button>
          : <button class="swbtn go" onClick={startStopwatch}>Start</button>}
      </div>
      {v && (
        <ol class="swlaps">
          <li class="cur"><span>Lap {v.lap}</span><span>{clock(v.lapMs)}</span></li>
          {v.laps.slice().reverse().map((l) => <li key={l.n}><span>Lap {l.n}</span><span>{clock(l.ms)}</span></li>)}
        </ol>
      )}
    </div>
  );
}
