// Keeps the native shell's lock-screen timer (Live Activity) and keep-awake in step with the current
// meso's running timer (core/timer.js): sends LiftNative.timer(t | null) whenever it changes. No-op on the web.
import * as APP from '../core/index.js';
import { getState, subscribe } from './store.js';
import { native } from './storage.js';

export function startNativeTimerSync() {
  if (!native || typeof native.timer !== 'function') return () => {};
  let last;
  const sync = () => {
    const t = APP.activeTimer(getState());
    const v = t && { restStart: t.restStart, exercise: t.exercise, exerciseStart: t.exerciseStart };
    const k = JSON.stringify(v);
    if (k !== last) { last = k; native.timer(v); }
  };
  sync();
  const unsub = subscribe(sync);
  const id = setInterval(sync, 30e3); // notices the 30-minute idle stop
  return () => { unsub(); clearInterval(id); };
}
