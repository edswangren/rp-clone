# STATE

**Updated:** 2026-12-06

## Where things stand

- **Model done.** `model/progression.js` + `model/SPEC.md`, fully tested (`npm run test:coverage` enforces 100%); `model/rp-export.js` adapts the RP export to model input. Replay against RP's stored targets on the copy and Meso 3 matches exactly for weeks 2+ and deload; new-meso seeding is 39/41 on weight (incline bench: 150 vs RP's 145). The 8-week meso is 99%+.
- **Data.** The RP export in `data/raw/export/` is dated 2026-12-06 ~17:50, flattened to `data/raw/sets.csv`. Local only. Anything logged in RP after that time is not in it. RP refreshes exports at most once per 24 h.
- **No logging/UI layer exists yet.**

## Program of record

Meso 3: 5 weeks, microRirs `32108`, 4 days, bodyweight 196 lb (latest logged). Current exercise list (week 4, including mid-meso swaps), main lifts first:

| Day | Exercises (in order) |
|---|---|
| 1 Mon | Bench Press (Medium Grip); Bench Press (Incline, Medium Grip); Pushup (Deficit); JM Press; Dumbbell Skullcrusher; Pullup (Normal Grip); Barbell Upright Row |
| 2 Tue | Barbell Squat (High Bar); Thrusters; Bulgarian Split Squat (Glute-Focused); Cable Triceps Pushdown (Bar); Dumbbell Lateral Raise |
| 3 Thu | Barbell Bent Over Row; Dumbbell Row (Single-Arm, Supported); Pullup (Wide Grip); Dumbbell Press (Flat); Dumbbell Curl (Incline); Barbell Upright Row |
| 4 Fri | Deadlift; Bulgarian Split Squat (Glute-Focused); Pulldown (Wide Grip); Dumbbell Lateral Raise; Dumbbell Curl (Incline) |

Progress: weeks 1–3 done. Week 4: days 1–3 done (day 3's second half is in `data/raw/manual-log.csv`, user-reported, not yet in the RP export), day 4 not started. Deload (week 5) not started. Check `status` per set (`complete` / `skipped` / `ready`) rather than dates.

Assume the next meso repeats this structure (`32108`, 4 days, same list) unless the user says otherwise.

## Decisions

- Goal: a free, simple replacement for RP's weekly prescription. The native-iOS-clone plan is archived (`archive/ios-clone/`).
- The model copies RP faithfully. Weekly step = 1 rep ≈ 1 RIR ≈ 2.5% load. Load rises automatically when 2.5% rounds to a real increment, or when the user logs a heavier weight. A new meso = last hard week's weights, reps −2.
- Skipped sets never progress (carry forward), which matches RP.
- Program lineage: "New workout plan (copy)" (Aug 27 – Oct 18) → "Meso 3" (Oct 19 – now). The 8-week "New workout plan" is valid evidence for the rules but is not the program.
- Exercise tiers: main compound first, then 1–2 near-compound lifts (always done), then accessories (lateral raises, curls, triceps, upright rows: often skipped). Workouts may split across dates; mid-meso swaps happen.
- Storage/UI (CSV, Google Sheets, a web front end over a Drive file or local storage) is undecided. Prefer the simplest option; no database unless sync is needed.

## Open questions

`model/SPEC.md §13`, including product decisions that need the user (unfinished source weeks, presenting a weight with no rep target, week-1 set counts).
