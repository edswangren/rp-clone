# rp-clone

A free, minimal reimplementation of the one feature of **RP Hypertrophy** I actually use: the weekly weight/rep prescription for a hypertrophy mesocycle that runs RIR 3 → 2 → 1 → 0 → deload.

The progression rules were inferred from my own RP data export (observed behavior only, no app code) and packaged as a small, dependency-free, fully tested model. Any front end (CSV, spreadsheet, web app) can be built on it.

## Status

| Piece | State |
|---|---|
| Data export + flattening | Done (`tools/flatten.py`) |
| Progression model | Done: `model/`. Matches RP's stored targets exactly for weeks 2+ and deload on the current program; new-meso seed weight 39/41 |
| App (phone PWA) | MVP: `app/`, live at https://edswangren.github.io/rp-clone/ |

Live status and decisions: [`STATE.md`](STATE.md).

## The model in one paragraph

Each set's target comes from the **last completed performance** of the same exercise in the same day slot. Every accumulation week is one step harder. One step = **+1 rep ≈ −1 RIR ≈ +2.5% load**. The load goes up when 2.5% rounds to a real increment (5 lb barbell, 2.5/5 lb dumbbells); otherwise reps go up. A missed target lowers next week's target automatically, because the target is built from what was actually done. Skipped sets carry their last performance forward unchanged. Deload: days 1–2 at 90% load, days 3–4 at 50%, 1–2 sets. A new meso keeps the last hard week's weights with 2 fewer reps. Full rules, Google Sheets formulas and open questions: [`model/SPEC.md`](model/SPEC.md).

## Quick start

Requires Node ≥ 22.8 (no npm dependencies) and Python 3 (stdlib only, for the data tools).

```sh
npm test                 # unit + replay tests
npm run test:coverage    # same, and fails below 100% line/branch/function coverage
```

Using the model:

```js
const m = require('./model');

// history = this meso's logged sets for ONE day slot + exercise
const week = m.prescribeWeek({
  history: [
    { week: 1, setPos: 1, weight: 80, reps: 12, status: 'complete' },
    { week: 1, setPos: 2, weight: 80, reps: 9,  status: 'complete' },
  ],
  week: 2,
  microRirs: '32108',              // one digit per week; 8 = deload
  exercise: 'Dumbbell Press (Flat)',
  dayIndex: 3,                     // day position in the week (used for deload)
});
// → { week: 2, rir: 2, isDeload: false, mode: 'progress', sourceWeek: 1, skipped: false,
//     sets: [ { set: 1, weight: 80, reps: 13, min: 70, max: 90, w0: 80, r0: 12, bump: 1, ... }, { set: 2, weight: 80, reps: 10, ... } ] }
```

History must include skipped and `ready` rows; `status` is authoritative, not dates. Numeric strings (e.g. from a CSV) are accepted.

From the RP export, `model/rp-export.js` (Node only) builds slot histories: `loadExport(path)` → mesos → `slotHistory(meso, day, exercise)`.

`progression.js` defines one global, `RP`, with no `import`/`export` syntax, so it also runs pasted into Google Apps Script or a browser `<script>` tag. Full API and defaults: `SPEC.md §10`.

## My data

Personal data lives only in `data/raw/` (gitignored):

| File | What |
|---|---|
| `data/raw/export/rp-training-data.json` | RP's own export (all mesocycles) |
| `data/raw/sets.csv` | One row per set: RP's targets (`weightTarget`, `repsTarget`, …) beside what I logged (`weight`, `reps`). Exercises with zero sets get one `status=nosets` row |
| `data/raw/manual-log.csv` | Sets logged after the final RP export |

The RP export is final (RP subscription cancelled 2026-12-06). Sets logged after it live in `data/raw/manual-log.csv`. `npm run flatten` rebuilds `sets.csv` from the export.

The replay test (`model/replay.test.js`) uses the export when present and skips cleanly without it.

## My program

Current block: **Meso 3**, 5 weeks, RIR `32108`, 4 days (Mon / Tue / Thu / Fri). Each day opens with a main compound lift, followed by one or two near-compound lifts. These always get done. The rest is accessory work (lateral raises, curls, triceps, upright rows) that gets skipped when time is short. Workouts are sometimes split across two days, and exercises are sometimes swapped mid-block. The model handles all of this (skips carry forward, history is keyed by day slot, a swapped-in exercise starts without targets).

## The app

`app/` is a static PWA over the model, built from `app/src/` (Preact + JSX, bundled by esbuild): `core/` (all app logic, pure and tested), `lib/` (store, router), `ui/` and `views/` (components), `sw.js` (offline cache). See `docs/APP-DEV.md`. Data stays in the browser's storage on the device; Settings → Export/Import moves it as one JSON file.

```sh
npm start          # build to _site/ and serve http://127.0.0.1:8080/  (node tools/serve.js 8080 0.0.0.0 for a phone on the LAN)
npm run backup     # data/raw export + manual log -> data/raw/app-import.json, to import in the app
```

Pushing to `main` runs the tests and deploys `_site/` (app + `model/progression.js`) to GitHub Pages.

**iPhone app.** `ios/` is a minimal native shell (one Swift file) around the same web app: a WKWebView over the bundled site, with state saved to `lift-data.json` in the app's Documents (Files › On My iPhone › Lift) and Export via the share sheet. `npm run phone` builds it, bundles `data/raw/app-import.json` as the first-launch seed (local only, gitignored), and installs it on the connected iPhone (unlocked). Reinstalling keeps the data on the phone. Signed with a free Personal Team, the install expires after 7 days; rerun `npm run phone` to renew. `tools/ios-install.sh --simulator <udid>` does the same on a simulator.

## Layout

```
model/                 progression model: progression.js, SPEC.md, tests
app/                   the PWA (src/ = Preact sources: core logic + tests, views; sw.js, manifest, icons)
ios/                   iOS shell for the web app (Lift.xcodeproj, LiftApp.swift)
tools/*.js, *.sh       build-site, serve, make-backup, ios-install
tools/flatten.py       RP export JSON → per-set CSV
tools/analysis/        scripts used to infer the rules (read data/raw/sets.csv or the export JSON)
research/reports/      04 = progression-model evidence; 05 = RP app behavior + app requirements; 01–03 = early research
archive/ios-clone/     superseded first plan (native iOS clone), kept for history
data/raw/              personal data, gitignored
research/sources/      third-party reference text, gitignored
```
