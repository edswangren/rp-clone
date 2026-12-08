// Manual lap stopwatch, like the iOS Clock app's: Start, Lap, Reset. Nothing starts, laps or stops it
// automatically. Its state is device-local UI state, not training data: {start, laps: [time of each Lap
// tap]} or null when reset. Times are epoch milliseconds.

/** A new running stopwatch. */
export function startStopwatch(now = Date.now()) { return { start: now, laps: [] }; }

/** The same stopwatch with a lap ended at `now`. */
export function lapStopwatch(sw, now = Date.now()) { return { start: sw.start, laps: [...sw.laps, now] }; }

/**
 * What to show, or null when not running: {start, lapStart, lap (current lap number, from 1), lapMs, totalMs,
 * laps: [{n, ms}] (finished laps, oldest first)}.
 */
export function stopwatchView(sw, now = Date.now()) {
  if (!sw || typeof sw.start !== 'number' || !Array.isArray(sw.laps)) return null;
  const marks = [sw.start, ...sw.laps];
  const lapStart = marks[marks.length - 1];
  return {
    start: sw.start, lapStart, lap: marks.length,
    lapMs: now - lapStart, totalMs: now - sw.start,
    laps: sw.laps.map((t, i) => ({ n: i + 1, ms: t - marks[i] })),
  };
}
