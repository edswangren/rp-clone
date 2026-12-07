// Replay the model over the user's RP export and compare with RP's stored targets.
// Skips cleanly when data/raw/export/rp-training-data.json (gitignored, personal data) is absent.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('./progression.js');

const FILE = process.env.RP_EXPORT || path.join(__dirname, '..', 'data', 'raw', 'export', 'rp-training-data.json');
const HAVE = fs.existsSync(FILE);

// Week-1 seeding config, by meso name: source meso, source week, rep offset (see SPEC §6).
const SEED = {
  'New workout plan (copy)': { from: 'New workout plan', week: 6, offset: 3 },
  'Meso 3': { from: 'New workout plan (copy)', week: 4, offset: 2 },
};
const SHORT = { 'New workout plan': 'M1 (8wk 33221108)', 'New workout plan (copy)': 'M2 (copy, fit)', 'Meso 3': 'M3 (holdout)' };

// Minimum exact-match rates (%) measured when the model was built (research/reports/04-progression-model.md).
// M1 range is low because that older meso rounded the window to the nearest 0.25 (413/416 within 0.25);
// M2/M3 round it inward (min up, max down), which is what the model does.
const FLOOR = {
  'New workout plan': { weight: 99.5, reps: 99.3, range: 72.8, label: 99.8, deloadWeight: 100, deloadReps: 100 },
  'New workout plan (copy)': { weight: 100, reps: 100, range: 100, label: 100, seedWeight: 100, seedReps: 100, deloadWeight: 100, deloadReps: 100 },
  'Meso 3': { weight: 100, reps: 100, range: 100, label: 100, seedWeight: 95.1, seedReps: 100, deloadWeight: 100, deloadReps: 100 },
};

function loadMesos() {
  const mesos = JSON.parse(fs.readFileSync(FILE, 'utf8')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return mesos.map((m) => {
    const slots = new Map(); // "day|exercise" -> rows
    let days = 0;
    for (const wk of m.weeks) for (const d of wk.days) {
      days = Math.max(days, d.position + 1);
      for (const e of d.exercises) {
        const key = `${d.position + 1}|${e.name}`;
        if (!slots.has(key)) slots.set(key, []);
        for (const s of e.sets) slots.get(key).push({
          week: d.week + 1, day: d.position + 1, exercise: e.name, bodyweight: d.bodyweight,
          setPos: s.position + 1, weight: s.weight, reps: s.reps, status: s.status,
          wT: s.weightTarget, wMin: s.weightTargetMin, wMax: s.weightTargetMax, rT: s.repsTarget,
          label: s.progressiveOverload || null,
        });
      }
    }
    for (const rows of slots.values()) rows.sort((a, b) => a.week - b.week || a.setPos - b.setPos);
    return { name: m.name, microRirs: String(m.microRirs), days, slots };
  });
}

function counter() { return { n: 0, ok: 0, near: 0 }; }
function tally(c, ok, near) { c.n++; if (ok) c.ok++; else if (near) c.near++; }
const pct = (c) => (c.n ? (100 * c.ok) / c.n : 100);

function replay(mesos) {
  const byName = Object.fromEntries(mesos.map((m) => [m.name, m]));
  const results = {};
  const notes = [];
  for (const meso of mesos) {
    const R = { weight: counter(), reps: counter(), range: counter(), label: counter(), seedWeight: counter(), seedReps: counter(), deloadWeight: counter(), deloadReps: counter() };
    results[meso.name] = R;
    const nWeeks = meso.microRirs.length;
    for (const [key, rows] of meso.slots) {
      const exercise = rows[0].exercise;
      const day = rows[0].day;
      const equip = M.equipmentFromName(exercise);
      const bw = equip === 'bodyweight';
      for (let week = 1; week <= nWeeks; week++) {
        const all = rows.filter((r) => r.week === week);
        if (!all.length) continue;
        const targeted = all.filter((r) => r.wT != null);
        const info = M.weekInfo(meso.microRirs, week);
        const bwNow = all[0].bodyweight;
        let seed;
        if (week === 1 && SEED[meso.name]) {
          const cfg = SEED[meso.name];
          const src = byName[cfg.from].slots.get(key) || [];
          seed = { history: src, week: cfg.week, offset: cfg.offset };
        }
        const rx = M.prescribeWeek({ history: rows, week, microRirs: meso.microRirs, exercise, bodyweightNow: bwNow,
          setCount: targeted.length || undefined, dayIndex: day, daysPerWeek: meso.days, seed });
        // ---- labels (every completed set that RP graded or left blank)
        const src = week > 1 ? M.findSource(rows, week) : null;
        all.forEach((r, i) => {
          if (r.status !== 'complete' || !(r.reps > 0)) return;
          let pred = null;
          if (r.wT != null && !info.isDeload) {
            const s = src && i < src.sets.length ? src.sets[i] : null;
            pred = M.overloadLabel({ weight: r.weight, reps: r.reps, w0: s ? s.weight : undefined, r0: s ? s.reps : undefined, repsTarget: r.rT });
          }
          tally(R.label, pred === r.label);
        });
        if (!targeted.length) continue;
        targeted.forEach((r, i) => {
          const t = rx.sets[i];
          const inc = M.defaultIncrement(equip, t.weight || r.wT) || 1;
          const logged = r.weight != null ? r.weight : r.wT; // skipped rows keep any weight the user typed
          // RP stores repsTarget recomputed for the weight the user logged; mirror that.
          let predReps = t.reps;
          if (logged !== t.weight) {
            if (rx.mode === 'deload') {
              predReps = t.reps == null ? null : M.repsAtWeight({ w: logged, w0: t.weight, r0: t.reps, bump: 0, min: t.min, max: t.max });
            } else if (rx.mode === 'seed') {
              const s = M.orderSourceSets(seed.history.filter((x) => x.week === seed.week));
              const ss = s[Math.min(i, s.length - 1)];
              predReps = M.repsAtWeight({ w: logged, w0: ss.weight, r0: ss.reps, bump: -seed.offset, min: t.min, max: t.max, extra: t.extra });
            } else {
              const ss = src.sets[Math.min(i, src.sets.length - 1)];
              predReps = M.repsAtWeight({ w: logged, w0: ss.weight, r0: ss.reps, skipped: src.skipped, min: t.min, max: t.max, extra: t.extra });
            }
          }
          const wOk = t.weight === r.wT;
          const wNear = t.weight != null && Math.abs(t.weight - r.wT) <= inc + 1e-9;
          const rOk = predReps === r.rT;
          const rNear = predReps != null && r.rT != null && Math.abs(predReps - r.rT) <= 1;
          if (rx.mode === 'seed') { tally(R.seedWeight, wOk, wNear); tally(R.seedReps, rOk, rNear); }
          else if (rx.mode === 'deload') { tally(R.deloadWeight, wOk, wNear); tally(R.deloadReps, rOk, rNear); }
          else if (rx.mode === 'progress' || rx.mode === 'repeat') {
            tally(R.weight, wOk, wNear); tally(R.reps, rOk, rNear);
            if (!bw && r.wMin != null) tally(R.range, t.min === r.wMin && t.max === r.wMax, Math.abs(t.min - r.wMin) <= 0.25 && Math.abs(t.max - r.wMax) <= 0.25);
          }
          if ((!wOk || !rOk) && (rx.mode !== 'none')) {
            notes.push(`${SHORT[meso.name].slice(0, 2)} w${week} d${day} ${exercise} s${r.setPos} [${rx.mode}] model ${t.weight}x${predReps} vs RP ${r.wT}x${r.rT} (logged ${logged})`);
          }
        });
      }
    }
  }
  return { results, notes, byName };
}

test('replay against the RP export', { skip: HAVE ? false : 'export not present (data/raw is gitignored)' }, () => {
  const mesos = loadMesos();
  const { results, notes, byName } = replay(mesos);
  const cols = ['weight', 'reps', 'range', 'label', 'seedWeight', 'seedReps', 'deloadWeight', 'deloadReps'];
  const lines = ['', 'Replay accuracy: exact % (exact/n; +near = within one increment or one rep)',
    'meso               ' + cols.map((c) => c.padStart(16)).join('')];
  for (const [name, R] of Object.entries(results)) {
    lines.push(SHORT[name].padEnd(19) + cols.map((c) => {
      const x = R[c];
      return (x.n ? `${pct(x).toFixed(1)}% ${x.ok}/${x.n}${x.near ? '+' + x.near : ''}` : '-').padStart(16);
    }).join(''));
  }
  lines.push('', 'Mismatches (weight or reps):', ...notes.map((n) => '  ' + n));

  // Seeding case: copy week 4 Barbell Bent Over Row 180x9/8/7, Meso 3 week-1 targets 180x10 / 180x9.
  const srcRows = byName['New workout plan (copy)'].slots.get('3|Barbell Bent Over Row');
  const dstRows = byName['Meso 3'].slots.get('3|Barbell Bent Over Row');
  const s = M.orderSourceSets(srcRows.filter((r) => r.week === 4));
  const w1 = dstRows.filter((r) => r.week === 1);
  const recomputed = w1.map((r, i) => M.repsAtWeight({ w: r.weight, w0: s[i].weight, r0: s[i].reps, bump: -2 }));
  lines.push('', 'Seeding case (Meso 3 week 1 Bent Over Row):',
    `  copy week 4 completed: ${s.map((x) => x.weight + 'x' + x.reps).join(', ')} -> seed rule gives 180x7 / 180x6`,
    `  RP stored: ${w1.map((r) => r.wT + 'x' + r.rT).join(', ')} but the user logged ${w1.map((r) => r.weight).join('/')} lb,`,
    `  and RP stores repsTarget re-computed for the LOGGED weight: (9-2) + (1-165/180)/2.5% = 10.33 -> 10, (8-2)+3.33 -> 9.`,
    `  model repsAtWeight at 165: ${recomputed.join(', ')}  => consistent with "same weight, reps-2" (not an exception).`);
  console.log(lines.join('\n'));
  assert.deepEqual(recomputed, w1.map((r) => r.rT));
  assert.deepEqual(w1.map((r) => r.wT), [180, 180]);

  for (const [name, floor] of Object.entries(FLOOR)) {
    for (const [k, min] of Object.entries(floor)) {
      const got = pct(results[name][k]);
      assert.ok(got + 1e-9 >= min, `${SHORT[name]} ${k}: ${got.toFixed(1)}% < floor ${min}%`);
    }
  }
});
