// Replay the model over the user's RP export and compare with RP's stored targets.
// Skips cleanly when the export (gitignored, personal data) is absent. Override the path with RP_EXPORT.
// Mesos it does not know (new or renamed) are measured and printed but not asserted.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const RP = require('./progression.js');
const X = require('./rp-export.js');

const FILE = process.env.RP_EXPORT || path.join(__dirname, '..', 'data', 'raw', 'export', 'rp-training-data.json');
const HAVE = fs.existsSync(FILE);

// Known mesos (by name). SEED overrides the default seed source week/offset for a meso; the source meso
// itself comes from sourceMesoId. Default: the source meso's last accumulation week, offset 2.
const SEED = { 'New workout plan (copy)': { week: 6, offset: 3 } }; // copy was made from week 6 (SPEC §6)
const SHORT = { 'New workout plan': 'M1 (8wk 33221108)', 'New workout plan (copy)': 'M2 (copy, fit)', 'Meso 3': 'M3 (holdout)' };
const label = (name) => SHORT[name] || name;

// Minimum exact-match rates (%) measured when the model was built (research/reports/04-progression-model.md).
// M1 range is low because that older meso rounded the window to the nearest 0.25 (413/416 within 0.25).
const FLOOR = {
  'New workout plan': { weight: 99.5, reps: 99.3, range: 72.8, label: 99.8, deloadWeight: 100, deloadReps: 100 },
  'New workout plan (copy)': { weight: 100, reps: 100, range: 100, label: 100, seedWeight: 100, seedReps: 100, deloadWeight: 100, deloadReps: 100 },
  'Meso 3': { weight: 100, reps: 100, range: 100, label: 100, seedWeight: 95.1, seedReps: 100, deloadWeight: 100, deloadReps: 100 },
};
const COLS = ['weight', 'reps', 'range', 'label', 'seedWeight', 'seedReps', 'deloadWeight', 'deloadReps', 'setsW1', 'setsWeek', 'setsDeload'];
const MEASURED_ONLY = ['setsW1', 'setsWeek', 'setsDeload'];

const counter = () => ({ n: 0, ok: 0, near: 0 });
function tally(c, ok, near) { c.n++; if (ok) c.ok++; else if (near) c.near++; }
const pct = (c) => (c.n ? (100 * c.ok) / c.n : 100);

function seedFor(mesos, meso, key) {
  const from = X.sourceMesoOf(mesos, meso);
  if (!from) return undefined;
  const cfg = SEED[meso.name] || { week: RP.weekInfo(from.microRirs, 1).accumulationWeeks, offset: 2 };
  const slot = from.slots.get(key);
  return { history: slot ? slot.history : [], week: cfg.week, offset: cfg.offset };
}

function replay(mesos) {
  const results = {};
  const notes = [];
  for (const meso of mesos) {
    const R = Object.fromEntries(COLS.map((c) => [c, counter()]));
    results[meso.name] = R;
    const nWeeks = meso.microRirs.length;
    for (const [key, slot] of meso.slots) {
      const rows = slot.history;
      const { exercise, day } = slot;
      const equip = RP.equipmentFromName(exercise);
      const bw = equip === 'bodyweight';
      for (let week = 1; week <= nWeeks; week++) {
        if (slot.setCounts[week] == null) continue; // slot not in this week's plan
        const all = rows.filter((r) => r.week === week);
        const targeted = all.filter((r) => r.weightTarget != null);
        const info = RP.weekInfo(meso.microRirs, week);
        const bwNow = X.bodyweightOn(meso, week, day);
        const seed = week === 1 ? seedFor(mesos, meso, key) : undefined;
        const common = { history: rows, week, microRirs: meso.microRirs, exercise, bodyweightNow: bwNow, dayIndex: day, daysPerWeek: meso.daysPerWeek, seed };
        const rx = RP.prescribeWeek({ ...common, setCount: targeted.length || undefined });
        // ---- set counts (measured only): model default vs RP's targeted rows
        const dflt = RP.prescribeWeek(common);
        if (dflt.mode !== 'none') {
          const col = dflt.mode === 'seed' ? 'setsW1' : dflt.mode === 'deload' ? 'setsDeload' : 'setsWeek';
          tally(R[col], dflt.sets.length === targeted.length, Math.abs(dflt.sets.length - targeted.length) <= 1);
        }
        // ---- labels (every completed set that RP graded or left blank)
        const src = week > 1 ? RP.findSource(rows, week) : null;
        all.forEach((r, i) => {
          if (r.status !== 'complete' || !(r.reps > 0)) return;
          let pred = null;
          if (r.weightTarget != null && !info.isDeload) {
            const s = src && i < src.sets.length ? src.sets[i] : null;
            pred = RP.overloadLabel({ weight: r.weight, reps: r.reps, w0: s ? s.weight : undefined, r0: s ? s.reps : undefined, repsTarget: r.repsTarget });
          }
          tally(R.label, pred === r.label);
        });
        targeted.forEach((r, i) => {
          const t = rx.sets[i];
          if (rx.mode === 'none') return;
          const inc = bw ? 1 : RP.defaultIncrement(equip, t.w0);
          const logged = r.weight != null ? r.weight : r.weightTarget; // skipped rows keep any weight the user typed
          // RP stores repsTarget recomputed for the weight the user logged; mirror that (SPEC §4, §7).
          let predReps = t.reps;
          if (logged !== t.weight) {
            predReps = rx.mode === 'deload'
              ? (t.reps == null ? null : RP.repsAtWeight({ w: logged, w0: t.weight, r0: t.reps, bump: 0, min: t.min, max: t.max }))
              : RP.repsAtWeight({ w: logged, w0: t.w0, r0: t.r0, bump: t.bump, min: t.min, max: t.max, extra: t.extra });
          }
          const wOk = t.weight === r.weightTarget;
          const wNear = Math.abs(t.weight - r.weightTarget) <= inc + 1e-9;
          const rOk = predReps === r.repsTarget;
          const rNear = predReps != null && r.repsTarget != null && Math.abs(predReps - r.repsTarget) <= 1;
          if (rx.mode === 'seed') { tally(R.seedWeight, wOk, wNear); tally(R.seedReps, rOk, rNear); }
          else if (rx.mode === 'deload') { tally(R.deloadWeight, wOk, wNear); tally(R.deloadReps, rOk, rNear); }
          else {
            tally(R.weight, wOk, wNear); tally(R.reps, rOk, rNear);
            if (!bw && r.weightTargetMin != null) {
              tally(R.range, t.min === r.weightTargetMin && t.max === r.weightTargetMax,
                Math.abs(t.min - r.weightTargetMin) <= 0.25 && Math.abs(t.max - r.weightTargetMax) <= 0.25);
            }
          }
          if (!wOk || !rOk) {
            notes.push(`${label(meso.name)} w${week} d${day} ${exercise} s${r.setPos} [${rx.mode}] model ${t.weight}x${predReps} vs RP ${r.weightTarget}x${r.repsTarget} (logged ${logged})`);
          }
        });
      }
    }
  }
  return { results, notes };
}

function table(results) {
  const cell = (x) => (x.n ? `${pct(x).toFixed(1)}% ${x.ok}/${x.n}${x.near ? '+' + x.near : ''}` : '-');
  const rows = Object.entries(results).map(([name, R]) => [label(name), ...COLS.map((c) => cell(R[c]))]);
  const head = ['meso', ...COLS];
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)) + 2);
  const fmt = (r) => r.map((v, i) => (i === 0 ? v.padEnd(width[i]) : v.padStart(width[i]))).join('');
  return [fmt(head), ...rows.map(fmt)];
}

test('replay against the RP export', { skip: HAVE ? false : 'export not present (data/raw is gitignored)' }, () => {
  const mesos = X.loadExport(FILE);
  const { results, notes } = replay(mesos);
  const lines = ['', 'Replay accuracy: exact % (exact/n; +near = within one increment or one rep).',
    `Set-count columns (${MEASURED_ONLY.join(', ')}) compare prescribeWeek's default count with RP's; measured, not asserted.`,
    ...table(results), '', 'Mismatches (weight or reps):', ...notes.map((n) => '  ' + n)];

  // Seeding case: copy week 4 Barbell Bent Over Row 180x9/8/7, Meso 3 week-1 targets 180x10 / 180x9.
  const byName = Object.fromEntries(mesos.map((m) => [m.name, m]));
  const srcRows = byName['New workout plan (copy)'] && X.slotHistory(byName['New workout plan (copy)'], 3, 'Barbell Bent Over Row');
  const dstRows = byName['Meso 3'] && X.slotHistory(byName['Meso 3'], 3, 'Barbell Bent Over Row');
  let bor = null;
  if (srcRows && srcRows.length && dstRows && dstRows.length) {
    const s = RP.orderSourceSets(srcRows.filter((r) => r.week === 4));
    const w1 = dstRows.filter((r) => r.week === 1);
    const recomputed = w1.map((r, i) => RP.repsAtWeight({ w: r.weight, w0: s[i].weight, r0: s[i].reps, bump: -2 }));
    bor = { w1, recomputed };
    lines.push('', 'Seeding case (Meso 3 week 1 Bent Over Row):',
      `  copy week 4 completed: ${s.map((x) => x.weight + 'x' + x.reps).join(', ')} -> seed rule gives 180x7 / 180x6`,
      `  RP stored: ${w1.map((r) => r.weightTarget + 'x' + r.repsTarget).join(', ')} but the user logged ${w1.map((r) => r.weight).join('/')} lb,`,
      '  and RP stores repsTarget re-computed for the LOGGED weight: (9-2) + (1-165/180)/2.5% = 10.33 -> 10, (8-2)+3.33 -> 9.',
      `  model repsAtWeight at 165: ${recomputed.join(', ')}  => consistent with "same weight, reps-2" (not an exception).`);
  }
  const unknown = mesos.filter((m) => !FLOOR[m.name]).map((m) => m.name);
  if (unknown.length) lines.push('', `Not asserted (unknown mesos): ${unknown.join(', ')}`);
  console.log(lines.join('\n'));

  if (bor) {
    assert.deepEqual(bor.recomputed, bor.w1.map((r) => r.repsTarget));
    assert.deepEqual(bor.w1.map((r) => r.weightTarget), [180, 180]);
  }
  for (const [name, floor] of Object.entries(FLOOR)) {
    if (!results[name]) continue;
    for (const [k, min] of Object.entries(floor)) {
      const got = pct(results[name][k]);
      assert.ok(got + 1e-9 >= min, `${label(name)} ${k}: ${got.toFixed(1)}% < floor ${min}%`);
    }
  }
});
