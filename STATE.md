# STATE

**Updated:** 2026-12-06

## Where things stand

- **Model done.** `model/progression.js` + `model/SPEC.md`: 70 tests, 100% line/branch coverage. Replay against the RP export matches RP's stored targets exactly on the copy and Meso 3 (weight and reps); the 8-week meso is 99%+.
- **Data.** The RP export (2026-12-06) is in `data/raw/export/`, flattened to `data/raw/sets.csv` (1155 sets, 3 mesos). Local only.
- **No logging/UI layer exists yet.**

## Decisions

- Goal: a free, simple replacement for RP's weekly prescription. The native-iOS-clone plan is archived (`archive/ios-clone/`).
- The model copies RP faithfully. Weekly step = 1 rep ≈ 1 RIR ≈ 2.5% load. Load rises automatically when 2.5% rounds to a real increment, or when the user logs a heavier weight. A new meso = last hard week's weights, reps −2.
- Skipped sets never progress (carry forward), which matches RP.
- Program of record: "New workout plan (copy)" (Aug 27 – Oct 18) → **"Meso 3"** (Oct 19 – now, in week 4; deload remaining). Use Meso 3's exercise list. The 8-week "New workout plan" is valid evidence for the rules but is not the program.
- Exercise tiers: main compound first, then 1–2 near-compound lifts (always done), then accessories (often skipped). Workouts may split across dates; mid-meso swaps happen.
- Storage/UI (CSV, Google Sheets, a web front end over a Drive file or local storage) is undecided. Prefer the simplest option; no database unless sync is needed.

## Open questions

See `model/SPEC.md §13`. Main ones: why close-grip bench and JM Press step ~1.9%; whether the new-meso rep offset is 2 or 3; deload rules rest on small samples. Meso 3's deload week will test them.
