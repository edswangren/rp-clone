// The weeks × days dropdown under the day screen's top bar. Week columns (number + RIR, "DL" for the
// deload), one link per day: done / started / current (the next day to do, dotted) / here (this screen).
import * as APP from '../core/index.js';
import { href } from '../lib/router.js';
import './Calendar.css';

export function Calendar({ meso, week, day }) {
  const g = APP.gridView(meso);
  const cols = { gridTemplateColumns: 'repeat(' + g.weeks.length + ', 1fr)' };
  const rows = [];
  for (let d = 0; d < meso.daysPerWeek; d++) {
    g.weeks.forEach((w) => {
      const c = w.days[d];
      const cls = c.status + (w.week === week && c.day === day ? ' here' : '');
      rows.push(
        <a class={cls} style={{ gridRow: d + 1 }} href={href.day(meso.id, w.week, c.day)}>
          {(meso.dayLabels[d] || 'D' + (d + 1)).slice(0, 3)}
        </a>,
      );
    });
  }
  return (
    <div class="cal">
      <h2>Weeks</h2>
      <div class="cols" style={cols}>
        {g.weeks.map((w) => (
          <div class="wk">{w.isDeload ? 'DL' : w.week}<small>{w.isDeload ? 'deload' : w.rir + ' RIR'}</small></div>
        ))}
      </div>
      <div class="cols days" style={cols}>{rows}</div>
    </div>
  );
}
