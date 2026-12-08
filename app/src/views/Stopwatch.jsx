// The lap stopwatch (core/stopwatch.js), fully manual like the iOS Clock app's. The top bar's timer icon
// starts it (or, while it runs, shows the laps). While it runs, a bar above the tab bar shows the current
// lap big, the total small, and Lap / Reset buttons; tapping the times opens the lap list. Logging sets
// never touches it.
import { useEffect, useState } from 'preact/hooks';
import * as APP from '../core/index.js';
import { useAppState } from '../lib/store.js';
import { getStopwatch, lapStopwatch, resetStopwatch, startStopwatch } from '../lib/stopwatch.js';
import { clock } from '../lib/format.js';
import { openSheet } from '../ui/Sheet.jsx';
import './Stopwatch.css';

function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** The top bar icon's action: start when idle, else show the laps. */
export function stopwatchIcon() {
  if (getStopwatch()) openSheet(<LapsSheet />);
  else startStopwatch();
}

export function StopwatchBar() {
  useAppState();
  const now = useNow();
  const v = APP.stopwatchView(getStopwatch(), now);
  if (!v) return null;
  return (
    <>
      <div class="swspace" />
      <div class="swbar" role="timer">
        <button class="swtimes" aria-label="Show laps" onClick={() => openSheet(<LapsSheet />)}>
          <span class="swlap"><small>Lap {v.lap}</small>{clock(v.lapMs)}</span>
          <span class="swtotal">{clock(v.totalMs)}</span>
        </button>
        <button class="btn" onClick={resetStopwatch}>Reset</button>
        <button class="btn primary" onClick={lapStopwatch}>Lap</button>
      </div>
    </>
  );
}

function LapsSheet() {
  useAppState();
  const now = useNow();
  const v = APP.stopwatchView(getStopwatch(), now);
  return (
    <div class="swsheet">
      <div class="sheethead">
        <h1>Laps</h1>
        <div class="sub">{v ? 'Total ' + clock(v.totalMs) : 'Stopwatch reset'}</div>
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
