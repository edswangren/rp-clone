// The rest timer pill above the tab bar on the day screen: time since the last logged set, and time on the
// current exercise (a superset counts as one). Derived from set log times (core/timer.js), so it keeps
// running across relaunches; it disappears 30 minutes after the last set or when the day is done.
import { useEffect, useState } from 'preact/hooks';
import * as APP from '../core/index.js';
import { getState } from '../lib/store.js';
import { clock } from '../lib/format.js';
import './RestTimer.css';

export function RestTimer({ mesoId, week, day }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const t = APP.timerView(APP.getMeso(getState(), mesoId), week, day, now);
  if (!t) return null;
  return (
    <>
      <div class="timerspace" />
      <div class="resttimer" role="timer">
        <span class="rest"><small>Rest</small>{clock(now - t.restStart)}</span>
        <span class="exclock"><span class="exn">{t.exercise}</span>{clock(now - t.exerciseStart)}</span>
      </div>
    </>
  );
}
