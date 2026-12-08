# STATE

**Updated:** 2026-12-08 (Preact refactor, swipe drawers, exercise catalog, muscle groups, reps info, font)

## Where things stand

- **Model done.** `model/progression.js` + `model/SPEC.md`, fully tested (`npm run test:coverage` enforces 100%); `model/rp-export.js` adapts the RP export to model input. Replay against RP's stored targets on the copy and Meso 3 matches exactly for weeks 2+ and deload; new-meso seeding is 39/41 on weight (incline bench: 150 vs RP's 145). The 8-week meso is 99%+.
- **Data.** The final RP export (2026-12-06 ~17:50; RP since cancelled) is in `data/raw/export/`, flattened to `data/raw/sets.csv`. Later sets are in `data/raw/manual-log.csv`. Local only.
- **In use (2026-12-08):** the user is now training with the iPhone app; its data (not the RP export) is the live log. Each `npm run phone` backs it up to `data/raw/phone-backups/`. Next: feature requests as they come up from use.
- **iPhone app** (`ios/`, 2026-12-08): the user wants apps installed over the cable, not manual phone steps. A native WKWebView shell runs the same web app with data in Documents/lift-data.json; `npm run phone` builds and installs it (phone must be unlocked). Free Personal Team signing: the install expires every 7 days; rerun `npm run phone` (data is kept).
- **App built** (`app/`): phone-first PWA, live at https://edswangren.github.io/rp-clone/ (GitHub Pages, deployed by `.github/workflows/pages.yml` on push to main). Data lives in the phone's browser storage; backup = Settings → Export (JSON). History is loaded once from `data/raw/app-import.json` (`npm run backup` builds it from the export + manual log). Observed RP app behavior and the MVP requirement list: `research/reports/05-rp-app-behavior.md`.

## Program of record

Meso 3: 5 weeks, microRirs `32108`, 4 days, bodyweight 196 lb (latest logged). Current exercise list (week 4, including mid-meso swaps), main lifts first:

| Day | Exercises (in order) |
|---|---|
| 1 Mon | Bench Press (Medium Grip); Bench Press (Incline, Medium Grip); Pushup (Deficit); JM Press; Dumbbell Skullcrusher; Pullup (Normal Grip); Barbell Upright Row |
| 2 Tue | Barbell Squat (High Bar); Thrusters; Bulgarian Split Squat (Glute-Focused); Cable Triceps Pushdown (Bar); Dumbbell Lateral Raise |
| 3 Thu | Barbell Bent Over Row; Dumbbell Row (Single-Arm, Supported); Pullup (Wide Grip); Dumbbell Press (Flat); Dumbbell Curl (Incline); Barbell Upright Row |
| 4 Fri | Deadlift; Bulgarian Split Squat (Glute-Focused); Pulldown (Wide Grip); Dumbbell Lateral Raise; Dumbbell Curl (Incline) |

Progress as of the RP export: weeks 1–3 done. Week 4: days 1–3 done (day 3's second half is in `data/raw/manual-log.csv`, user-reported; the RP export is final), day 4 not started. Deload (week 5) not started. Check `status` per set (`complete` / `skipped` / `ready`) rather than dates.

Assume the next meso repeats this structure (`32108`, 4 days, same list) unless the user says otherwise.

## Decisions

- Goal: a free, simple replacement for RP's weekly prescription. The native-iOS-clone plan is archived (`archive/ios-clone/`).
- The model copies RP faithfully. Weekly step = 1 rep ≈ 1 RIR ≈ 2.5% load. Load rises automatically when 2.5% rounds to a real increment, or when the user logs a heavier weight. A new meso = last hard week's weights, reps −2.
- Skipped sets never progress (carry forward), which matches RP.
- Program lineage: "New workout plan (copy)" (Aug 27 – Oct 18) → "Meso 3" (Oct 19 – now). The 8-week "New workout plan" is valid evidence for the rules but is not the program.
- Exercise tiers: main compound first, then 1–2 near-compound lifts (always done), then accessories (lateral raises, curls, triceps, upright rows: often skipped). Workouts may split across dates; mid-meso swaps happen.
- **App (user, 2026-12-06):** phone PWA on GitHub Pages (repo made public; `data/raw/` stays gitignored), on-device storage + JSON export/import, no accounts or sync. MVP = report 05's "must" list plus exercise history, trend icons, swap/add/reorder exercises, exercise notes and a simple exercise library (names only, user can add). Skipped: feedback prompts, custom increments, templates, myoreps.
- **App look (user, 2026-12-08):** match RP's mobile layout (measured specs in `docs/DESIGN.md`), "nice but not too much". Polish pass done: full-bleed cards, 32px fields, 27px log boxes, RP-style top bar with progress bar, calendar dropdown (replaces prev/next arrows and the Plan grid), history button on every exercise opening a history sheet, Mesocycles list as the second tab. No paid developer account: reinstall weekly with `npm run phone`; it backs up the phone's data first.
- **App behavior choices (made while building; revisit if they feel wrong):** a day is stored only once touched; untouched days are derived (exercise list from the latest earlier touched week of that day, sets from the model). Deload is not blocked when accumulation days are unfinished (a banner warns). Replace is refused once a set of that exercise is logged. Weight edits auto-fill later sets that showed the same weight (RP's default setting). Imported RP days with no logged/skipped set are not imported (RP's stored future rows were stale). New meso: source week defaults to the last fully finished hard week (what RP's copy screen recommends), per-slot fallback to the latest completed week, 3 sets each.

- **App refactor + features (user, 2026-12-08):** UI rewritten in Preact + JSX, bundled by esbuild (layout and patterns in `docs/APP-DEV.md`). All bottom sheets swipe down to dismiss (grab handle; no X / Cancel / "Got it"). The exercise library is pre-filled with a 300-exercise catalog (RP's names, muscle group, equipment; `app/src/core/catalog.js`); `state.library` now holds only custom names. Catalog equipment feeds the model's increments (changes vs. the old name guess: Thrusters → dumbbell, V-Up (Weighted) → bodyweight). Known limitation: assisted-machine exercises are treated as bodyweight (reps only). Consecutive exercises with the same muscle share one card under a muscle tag, as in RP; muscles match what RP recorded for the user's exercises (Deadlift = glutes). Info icon on REPS opens a "Target reps" drawer that varies by week (normal / last hard week / deload). Font: TASA Orbiter (OFL), bundled.

## Open questions

`model/SPEC.md §13`, plus app-layer decisions already made (fallback source week, show target RIR when there is no rep target, default 3 sets in week 1).
