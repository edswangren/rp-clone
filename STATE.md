# STATE

**Updated:** 2026-12-08 (rep cap, real dates, supersets, rest timer, weight warning, fonts and icons)

## Where things stand

- **Model done.** `model/progression.js` + `model/SPEC.md`, fully tested (`npm run test:coverage` enforces 100%); `model/rp-export.js` adapts the RP export to model input. Replay against RP's stored targets on the copy and Meso 3 matches exactly for weeks 2+ and deload; new-meso seeding is 39/41 on weight (incline bench: 150 vs RP's 145). The 8-week meso is 99%+.
- **Data.** The final RP export (2026-12-06 ~17:50; RP since cancelled) is in `data/raw/export/`, flattened to `data/raw/sets.csv`. Later sets are in `data/raw/manual-log.csv`. Local only.
- **In use (2026-12-08):** the user is now training with the iPhone app; its data (not the RP export) is the live log. Each `npm run phone` backs it up to `data/raw/phone-backups/`. Next: feature requests as they come up from use.
- **iPhone app** (`ios/`, 2026-12-08): the user wants apps installed over the cable, not manual phone steps. A native WKWebView shell runs the same web app with data in Documents/lift-data.json; `npm run phone` builds and installs it (phone must be unlocked). Free Personal Team signing: the install expires every 7 days; rerun `npm run phone` (data is kept).
- **App built** (`app/`): phone-first PWA, live at https://edswangren.github.io/rp-clone/ (GitHub Pages, deployed by `.github/workflows/pages.yml` on push to main). Data lives in the phone's browser storage; backup = Settings → Export (JSON). History is loaded once from `data/raw/app-import.json` (`npm run backup` builds it from the export + manual log). Observed RP app behavior and the MVP requirement list: `research/reports/05-rp-app-behavior.md`.

Personal program notes (exercise list, lineage) live locally in `data/raw/PROGRAM.md` (gitignored).

## Decisions

- Goal: a free, simple replacement for RP's weekly prescription. The native-iOS-clone plan is archived (`archive/ios-clone/`).
- The model copies RP faithfully. Weekly step = 1 rep ≈ 1 RIR ≈ 2.5% load. Load rises automatically when 2.5% rounds to a real increment, or when the user logs a heavier weight. A new meso = last hard week's weights, reps −2.
- Skipped sets never progress (carry forward), which matches RP.
- **App (user, 2026-12-06):** phone PWA on GitHub Pages (repo made public; `data/raw/` stays gitignored), on-device storage + JSON export/import, no accounts or sync. MVP = report 05's "must" list plus exercise history, trend icons, swap/add/reorder exercises, exercise notes and a simple exercise library (names only, user can add). Skipped: feedback prompts, custom increments, templates, myoreps.
- **App look (user, 2026-12-08):** match RP's mobile layout (measured specs in `docs/DESIGN.md`), "nice but not too much". Polish pass done: full-bleed cards, 32px fields, 27px log boxes, RP-style top bar with progress bar, calendar dropdown (replaces prev/next arrows and the Plan grid), history button on every exercise opening a history sheet, Mesocycles list as the second tab. No paid developer account: reinstall weekly with `npm run phone`; it backs up the phone's data first.
- **App behavior choices (made while building; revisit if they feel wrong):** a day is stored only once touched; untouched days are derived (exercise list from the latest earlier touched week of that day, sets from the model). Deload is not blocked when accumulation days are unfinished (a banner warns). Replace is refused once a set of that exercise is logged. Weight edits auto-fill later sets that showed the same weight (RP's default setting). Imported RP days with no logged/skipped set are not imported (RP's stored future rows were stale). New meso: source week defaults to the last fully finished hard week (what RP's copy screen recommends), per-slot fallback to the latest completed week, 3 sets each.

- **App refactor + features (user, 2026-12-08):** UI rewritten in Preact + JSX, bundled by esbuild (layout and patterns in `docs/APP-DEV.md`). All bottom sheets swipe down to dismiss (grab handle; no X / Cancel / "Got it"). The exercise library is pre-filled with a 300-exercise catalog (RP's names, muscle group, equipment; `app/src/core/catalog.js`); `state.library` now holds only custom names. Catalog equipment feeds the model's increments (changes vs. the old name guess: Thrusters → dumbbell, V-Up (Weighted) → bodyweight). Known limitation: assisted-machine exercises are treated as bodyweight (reps only). Consecutive exercises with the same muscle share one card under a muscle tag, as in RP; muscles match what RP recorded for the user's exercises (Deadlift = glutes). Info icon on REPS opens a "Target reps" drawer that varies by week (normal / last hard week / deload). Fonts (OFL, bundled): TASA Orbiter body, Funnel Display headings and exercise names, Martian Mono calendar numerals. Icons: Phosphor (MIT, fill weight); the "maintained" trend icon is our own.

- **Rep cap (user, 2026-12-08):** no loaded lift is prescribed more than 15 reps. When a week's reps would pass 15, the weight rises one increment at a time until reps ≤ 15 (reps blank, so the week's RIR shows, if they fall under 5). Opt-in model param `repCap` (SPEC §4/§6), never applied in the deload; bodyweight lifts are exempt. Dumbbells step by 5 lb when the weight is a multiple of 5. Replay accuracy is unchanged (the model default is no cap).
- **Real dates (user, 2026-12-08):** each logged set stores its time (`at`). The calendar shows the date each day was done ("+" when it spans dates); the top bar shows the day's date(s), or "last done N days ago" for an untouched day. An exercise logged across dates stays one exercise.
- **Supersets (user, 2026-12-08):** exercise menu "Superset with next" links two cards (`superset: true` = linked to the exercise above; chains allowed). Linked cards share a colored bar and a SUPERSET tag. Links carry into later weeks and new mesos; moving or removing an exercise drops its links.
- **Rest timer (user delegated the UX, 2026-12-08):** a pill above the tab bar shows time since the last logged set and time on the current exercise (a superset counts as one). Derived from set times, so it survives relaunches; it hides 30 min after the last log or when the day is done. Finished exercises show their total minutes. Native shell: Live Activity with the same count-ups, screen kept awake while it runs.
- **Weight warning (2026-12-08):** logging a set more than 15% from its target weight still logs, with an Undo toast ("Logged X lb; target was Y lb."). Not for bodyweight lifts or sets without a target.

## Open questions

`model/SPEC.md §13`, plus app-layer decisions already made (fallback source week, show target RIR when there is no rep target, default 3 sets in week 1).
