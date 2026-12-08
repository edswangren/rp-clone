// The lap stopwatch's state (core/stopwatch.js) lives in the device-local meta store, not in the training
// data: it survives relaunches, is not undoable and is not synced to the data folder. In the iOS shell,
// LiftNative.timer({start, lapStart, lap} | null) mirrors it on the lock screen (Live Activity) and keeps
// the screen awake while it runs.
import * as APP from '../core/index.js';
import { getMeta, setMeta, subscribe } from './store.js';
import { native } from './storage.js';

export function getStopwatch() { return getMeta().stopwatch || null; }

export function startStopwatch() { setMeta('stopwatch', APP.startStopwatch()); }

export function lapStopwatch() {
  const sw = getStopwatch();
  if (sw) setMeta('stopwatch', APP.lapStopwatch(sw));
}

export function resetStopwatch() { setMeta('stopwatch', null); }

/** Sends LiftNative.timer whenever the stopwatch starts, laps or resets. No-op on the web. */
export function startNativeTimerSync() {
  if (!native || typeof native.timer !== 'function') return () => {};
  let last;
  const sync = () => {
    const v = APP.stopwatchView(getStopwatch());
    const t = v && { start: v.start, lapStart: v.lapStart, lap: v.lap };
    const k = JSON.stringify(t);
    if (k !== last) { last = k; native.timer(t); }
  };
  sync();
  return subscribe(sync);
}
