// RP export + manual log -> an app backup file to import on the phone (Settings > Import).
// Usage: node tools/make-backup.js [export.json] [manual-log.csv] [out.json]
'use strict';
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const APP = await import('../app/src/core/index.js');
  const raw = path.join(__dirname, '..', 'data', 'raw');
  const exp = process.argv[2] || path.join(raw, 'export', 'rp-training-data.json');
  const man = process.argv[3] || path.join(raw, 'manual-log.csv');
  const out = process.argv[4] || path.join(raw, 'app-import.json');
  const rows = fs.existsSync(man) ? APP.parseCsv(fs.readFileSync(man, 'utf8')) : [];
  const state = APP.fromRpExport(JSON.parse(fs.readFileSync(exp, 'utf8')), rows);
  fs.writeFileSync(out, JSON.stringify(state));
  const m = APP.getMeso(state, state.currentMesoId);
  const cur = APP.currentDay(m);
  console.log(`wrote ${out}: ${state.mesos.length} mesos, ${rows.length} manual sets; next: ${m.name} week ${cur.week} day ${cur.day}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
