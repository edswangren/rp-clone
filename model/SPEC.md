# RP progression model — implementation spec

This spec is language-neutral. The reference implementation is `model/progression.js` (pure functions, no dependencies, one global `RP`) and the tests are in `model/*.test.js`. `model/rp-export.js` is a Node-only adapter from RP's export JSON to model inputs (§1). Run the tests with `npm test`; `npm run test:coverage` also enforces 100 % line, branch and function coverage (Node ≥ 22.8).

Evidence and per-rule hit counts are in `research/reports/04-progression-model.md`; this document does not repeat them.

**Goal:** copy RP Hypertrophy's prescription faithfully.
- Load and reps depend only on logged history.
- RIR is built in as a fixed weekly step, not computed per week: each accumulation week asks for 1 more rep-equivalent (1 rep ≈ 2.5% load ≈ 1 RIR) than the last completed performance. On a 3-2-1-0 block that is exactly one RIR per week. The week's target RIR is shown to the user, who logs what they actually did; misses feed straight into next week's target, which keeps it autoregulated.
- Feedback (pump, soreness, workload, joint pain) does not affect load or reps.

---

## 1. Terms and inputs

**Slot**
- One (meso, day position, exercise name).
- All history is per slot. The same exercise on another day is a different slot.

**Set record**
- Fields: `week` (1-based), `setPos` (1-based), `weight`, `reps`, `status` (`complete` | `skipped` | `ready`).
- For bodyweight exercises, `weight` is the bodyweight that day.
- Numeric fields may be strings (CSV or sheet cells). `prescribeWeek` coerces them with `Number()`; blank → null (`toNum`, `normalizeHistory`).

**What a slot's history must contain**
- **Every row RP shows for the slot, including `skipped` and `ready` rows.** Completed rows drive the targets; the others are needed for the set count (§8) and the deload count (§7).
- **Week N must be logged before week N+1 is prescribed.** If week N has no completed sets yet (not trained, or still `ready`), the source falls back to an earlier week and the mode is `repeat` (§3), which is what RP does after a skipped week. Prescribe a week only after the previous one is done.
- **`status` is authoritative, not dates.** In the export the set's and the day's `finishedAt` disagree: 405 of 940 completed sets carry a different date from their day, 6 completed sets sit on days with no `finishedAt`, and all 186 skipped sets have a `finishedAt` too. Decide completed / skipped from `status` (plus reps > 0 and a weight), never from timestamps.
- Units are lb throughout (§5).

**Completed set**
- `status = complete`, `reps > 0`, and `weight` is not null.
- Weight 0 counts as a weight (load-less: see §4).

**RP export mapping** (`model/rp-export.js`, Node only; `progression.js` does not depend on it)
- Slot key = meso + day position + exercise name. `mapMeso` returns `slots`: a Map `"day|exercise"` → `{key, day, exercise, muscleGroupId, history, setCounts}`.
- RP's 0-based week, day and set positions become 1-based.
- `microRirs` is kept as a string; digit 8 = deload.
- `status` is copied as is. Skipped rows have `reps = -1` and keep whatever weight the user typed.
- The day's bodyweight is copied to every row; pass it as `bodyweightNow` (`bodyweightOn(meso, week, day)`).
- `daysPerWeek = meso.days` (falls back to the highest day position seen).
- **Zero-set exercises are kept.** RP can list an exercise with 0 sets (often in a deload). The slot still exists, with `setCounts[week] = 0` and no history rows for that week.
- RP's stored targets are kept on each row for comparison: `weightTarget`, `weightTargetMin`, `weightTargetMax`, `repsTarget`, `label` (`progressiveOverload`).

**Flattened CSV** (`tools/flatten.py` → `data/raw/sets.csv`)
- One row per set.
- A zero-set exercise gets **one row with `status = nosets`** and blank set fields (`setPos` through `setFinished`). Drop these rows when reading sets; `tools/analysis/common.py` `load()` does so unless asked not to.

**microRirs**
- One digit per week, each the target RIR. `8` = deload. Examples: `32108`, `33221108`.

**W0, R0**
- The weight and reps of the source set (§3).

**Constants**

| Name | Value | Meaning |
|---|---|---|
| `k` (REP_PCT) | 0.025 | Load fraction worth one rep. Also the default weekly load step. |
| `Step` | 0.025 | Weekly load step. Per-exercise overrides (`STEP_PCT_OVERRIDES`): **0.019** for `Bench Press (Close Grip)` and `JM Press`. These are **this user's observed values**, not RP constants; pass `stepOverrides` (a name → step map) to replace the table, or `stepPct` for one call. |
| MIN_REPS | 5 | Below this, the rep target is blank. |
| LOW_REP_BACKOFF | 0.95 | Load multiplier when R0 < 5. |
| RANGE_MIN_FRAC | 0.875 | Bottom of the weight window. |
| RANGE_MAX_REPS | 5 | Caps the top of the weight window at +12.5 %. |
| RANGE_ROUNDING | 0.25 | Weight window rounded inward to this grain. |
| Deload load | 0.90 / 0.50 | First / second half of the week's training days. |
| Seed offset | 2 | Week-1 reps = R0 − offset. A parameter. |

## 2. Week info

- `rir(week) = digit(week)`.
- Deload when the digit is `8`, in which case `rir = null`.
- A week outside `1..len(microRirs)` is invalid: the reference throws in `prescribeWeek` and returns null in `weekInfo`.
- **The weekly step does not scale with the size of the RIR drop.** In the 33221108 meso, weeks where RIR repeated (3→3, 2→2, 1→1) still stepped +1 rep-equivalent, exactly like weeks where RIR dropped by 1. On the user's 32108 program every week drops by exactly 1, so the two views coincide.

## 3. Source week and set matching

**Source week**
- The latest week `< target week`, in the same meso and slot, with at least 1 completed set.
- `Skip = (source week < target week − 1)`. This includes the case where the previous week has no rows at all.

**Matching** (`orderSourceSets`)
- Take the completed sets of the source week in `setPos` order.
- Within sets that share the same weight, re-sort reps high → low. Each position keeps its weight.
- Target set *i* uses matched set *i*.
- Examples:
  - Reps 8, 9, 6, 8, 7 → 9, 8, 8, 7, 6.
  - 60×13, 60×13, 70×8, 70×9, 70×8 → 60×13, 60×13, 70×9, 70×8, 70×8.

**Extra sets** (target index ≥ number of matched sets)
- Use the last matched set for weight and window.
- Reps are blank.

**Skipped sets** are ignored. Sets the user added without a target do count.

**Week not logged yet** counts as a gap: prescribing week N+1 before week N has completed sets gives `Skip` and mode `repeat` (§1).

**No source** (exercise first appears, or nothing completed earlier in this meso)
- No targets. The user picks, as in week 1.
- This happens even if the exercise was logged on another day.

## 4. Per-set rule, accumulation weeks ≥ 2 (`nextSetTarget`)

```
if BW:            W = bodyweight_today
elif Skip:        W = W0                               # repeat last performance
elif R0 < 5:      W = MROUND(W0 * 0.95, Inc); R = blank; Min = Max = blank   (stop)
elif R0 == 5:     W = FLOOR(W0 * (1 + Step), Inc)      # never round up past the 5-rep max
else:             W = MROUND(W0 * (1 + Step), Inc)

bump = Skip ? 0 : 1
R    = ROUND_HALF_UP(R0 + bump + (1 − W/W0) / k)
R    = blank if R < 5, or if this is an extra set, or if (BW and R0 < 5 and not Skip)

Min  = CEILING(W0 * 0.875, 0.25)
Max  = FLOOR(W0 * (1 + k * MIN(5, R0 + bump − 5)), 0.25)
BW:    Min = Max = bodyweight_today
```

**Consequences**
- If `W` rounds back to `W0`, the target is +1 rep. Examples: 45 lb bar, 80 lb dumbbells.
- If the load rises about 2.5 %, reps stay the same: 190×11 → 195×11.
- A two-increment jump costs about one rep: 325×7 → 335×7, because 6.77 rounds to 7.

**Load-less source (W0 = 0)**, e.g. an empty machine: the load term `(1 − W/W0)/k` is taken as 0, so `W = 0`, `R = R0 + bump`, `Min = Max = 0`. Same as a bodyweight exercise whose bodyweight did not change. The R0 < 5 rule still applies (W = 0, reps blank). Labels use the same guard.

**Missed target:** no special case.
- Example: a target of 80×11 and a logged 80×9 gives next week 80×10. The source is the logged performance.

**Weight override in the gym** (`repsAtWeight`)
- `R = ROUND_HALF_UP(R0 + bump + (1 − Wuser/W0)/k)`.
- Blank if `Wuser` is outside [Min, Max] (edges inclusive), if R < 5, for extra sets, or if R0 < 5 with bump 1.
- RP stores this recomputed value as its `repsTarget`, even on rows that were later skipped.

**Optional rep cap** (`repCap`, `capReps`; **not RP behavior**, off unless passed)
- RP never raises a load that 2.5% cannot round up (a light dumbbell, an empty-ish bar, a cable stack); reps climb week after week instead.
- With `repCap` set (the app passes 15): if a loaded lift's target reps exceed the cap, add one increment at a time until `R = ROUND_HALF_UP(R0 + bump + (1 − W/W0)/k) ≤ repCap`. Blank if R < 5 (a big relative jump, e.g. 15 → 20 lb).
- `Max` widens to the new weight, so `repsAtWeight` still works at it.
- Examples (increment 5): 25×15 → 30×8; 45×15 barbell → 50×12; 15×15 → 20×blank.
- Skipped for bodyweight lifts, load-less sources (W0 = 0), blank reps and the deload. Also applied to the seeded week 1 (§6).
- The replay (§12) runs without it.

**Rounding**

| Name | Behaviour | Sheets equivalent |
|---|---|---|
| `MROUND` | Nearest multiple, half up | Sheets `MROUND` |
| `FLOOR` / `CEILING` | To a multiple | Sheets `FLOOR(x, s)` / `CEILING(x, s)` |
| `ROUND_HALF_UP` | Nearest integer, half up | Sheets `ROUND(x, 0)` (x > 0) |

Guard float noise with a 1e-9 epsilon. Example: 0.1 + 0.2 must MROUND to 0.3.

## 5. Units, increments (`defaultIncrement`, keyed on W0) and equipment

**Units are lb.** All observed data, the constants that are weights (25, 150) and the default increments are lb. The percentage rules are unit-free, but **kg users must pass `increment`** (a number, or a function `(equipment, w0) => number`), otherwise loads round to lb plates.

| Equipment | Inc (lb) |
|---|---|
| barbell (incl. bench variants, deadlift, JM press, thrusters) | 5 |
| dumbbell (incl. Bulgarian split squat) | 2.5 if W0 ≤ 25, else 5 |
| cable | 5 |
| machine (pulldown, leg press, smith) | 2.5 if W0 < 150, else 5 |
| bodyweight (pull-up, push-up, hanging…) | — (weight = bodyweight) |
| any other equipment string passed explicitly | 5 |

**Equipment from the name** (`equipmentFromName`), first match wins:
1. `pullup|pull-up|chinup|chin-up|pushup|push-up|hanging|dip` → bodyweight
2. `cable` → cable
3. `pulldown|machine|leg press|smith` → machine
4. `dumbbell|bulgarian` → dumbbell
5. anything else (including thrusters and unknown names) → **barbell**, so an unknown exercise gets increment 5 through the barbell row, not through an "unknown" case.

Pass `equipment` (or `bodyweight: true/false`) when the guess is wrong.

**Increment resolution** (`resolveIncrement`), used by every loaded per-set rule:
- `increment` given as a number → used.
- `increment` given as a function → called with `(equipment, W0)`; returning null/undefined falls through to the default.
- omitted → `defaultIncrement(equipment, W0)`.
- The result must be > 0, else a `RangeError` (e.g. a loaded set on `bodyweight` equipment, whose default is 0).

**`tools/analysis/common.py` `equip()` differs.** It is an older heuristic used during the analysis: it calls pulldowns `cable`, thrusters `dumbbell`, Bulgarian split squats `barbell`, and unknowns `other`. The model (`equipmentFromName`) is the source of truth.

**Expose both `Inc` and `Step` as per-exercise inputs**, because they are gym- and exercise-specific.

## 6. Week 1 of a new meso (`seedSetTarget`)

**Source**
- The previous meso, same slot, in one chosen week: **`seed.week` is required** (`prescribeWeek` throws without it; there is no default). How RP picks it is unknown (§13); the observed picks are below. A caller without a better choice can pass the previous meso's last accumulation week (`weekInfo(microRirs, 1).accumulationWeeks`).
- `seed.offset` defaults to 2 (a blank cell counts as omitted; 0 is a valid offset).
- Sets are matched as in §3.

**Formula**
```
W   = W0                  (BW: bodyweight_today)
R   = ROUND_HALF_UP(R0 − offset + (1 − W/W0)/k)   → blank if < 5 or extra
Min = CEILING(W0*0.875, 0.25);  Max = FLOOR(W0*(1 + k*MIN(5, R0 − offset − 5)), 0.25)
```
- Max can fall below W0. Example: R0 = 5 with offset 2 gives Max = 0.95·W0.

**Source week not completed for this slot:** no targets.
- There is no fallback to earlier weeks of the old meso. Fallback to an earlier completed week is the caller's choice (§13).

**Week-1 set count.** RP does **not** carry the source week's count over.
- Every seeded week-1 slot (44 across the copy and Meso 3) got 2 or 3 sets, whatever the source had (3, 4 or 5 sets in the copy's source week; 2 or 3 in Meso 3's).
- "2 for compounds, 3 for isolation accessories" fits **40/44**. Exceptions: copy Dumbbell Flye 2 (accessory), copy Dumbbell Press (Flat) 3, Meso 3 Bench Press (Medium Grip) 3, Meso 3 Pullup (Normal Grip) 3. The real rule is probably per muscle group (volume landmarks), which the export does not expose.
- `prescribeWeek`'s default for a seeded week 1 (the source week's completed count) is **not RP behavior**; it matched 4/20 (copy) and 11/17 (Meso 3) slots in the replay. **Callers should pass `setCount`.** The policy for choosing it is undecided (§13).

**Observed**
- Meso 3 ← copy week 4 (RIR 0) with offset 2.
- Copy ← 8-week meso week 6 (RIR 1) with offset 3. Week 6 was probably picked by the user when copying.

**Bent-over-row case**
- The copy's week 4 completed 180×9/8/7. Meso 3's week-1 targets read 180×10 / 180×9.
- This is **not** an exception. The user logged 165 lb, and RP stores repsTarget recomputed for the logged weight:
  - (9 − 2) + (1 − 165/180)/0.025 = 10.33 → 10
  - (8 − 2) + 3.33 → 9
- The replay test asserts this.

**Rep cap:** with `repCap`, a seeded target over the cap moves up by the resolved increment, as in §4 (bump = −offset).

## 7. Deload week (`deloadSetTarget`, `deloadHalf`, `deloadSetCount`)

**Source:** the last completed week before the deload (falls back past skips, as in §3).

**Half of the week**
- `first` if `day ≤ CEIL(daysPerWeek/2)`, else `second`.
- Only 4-day weeks were observed (days 1–2 first, 3–4 second).

**Formulas**
```
first half:  W = MROUND(W0*0.90, Inc);  R = FLOOR((R0 + (1 − W/W0)/k)/2 + 0.2)
second half: W = MROUND(W0*0.50, Inc);  R = ROUND_HALF_UP(3.6 + 0.2*R0)
BW (either): W = bodyweight_today;      R = FLOOR((R0 + (1 − W/W0)/k)/2 + 0.2)
R blank if < 5 or extra set
Min = CEILING(W*0.875, 0.25);  Max = FLOOR(W*(1 + k*MIN(5, R − 5)), 0.25)   (R blank → use 5)
```
- The rep formulas are fits on small samples. The simpler `ROUND(X/2)` is always within 1.

**Sets:** `deloadSetCount(n) = MAX(1, MIN(2, n))`, where n = sets prescribed last week.
- This is an approximation. RP decides deload sets per muscle group, and **can give an exercise 0 sets**: per-slot deload counts were 0/1/2 sets = 9/6/7 slots (8-week), 2/7/12 (+1 slot with 3) (copy), 19/2/2 (Meso 3). The default matched 7/22, 12/22 and 2/23. Pass `setCount` (0 is not a valid `setCount`; skip the slot instead).

**Weight override in a deload** (the replay's rule, exact on all 60 deload sets): RP recomputes the rep target from the **deload** prescription, not the source set:
```
R = repsAtWeight(w = Wuser, w0 = W_deload, r0 = R_deload, bump = 0, min = Min_deload, max = Max_deload)
  = ROUND_HALF_UP(R_deload + (1 − Wuser/W_deload)/k), blank outside [Min, Max] or < 5
```
If the deload rep target is blank, it stays blank.

**Labels:** none in the deload week.

## 8. Set count for a normal week (`prescribeWeek` default)

- The number of sets **completed** in the previous week.
- If that is 0 (all skipped), last week's prescribed count.
- If last week has no rows, the source set count.
- RP's feedback-driven ±sets were not identifiable from the data. Expose a manual override (`setCount`). The replay measured this default against RP at 81–97 % exact per meso (§12).
- `setCount` larger than the matched sets adds extra sets (§3). `0` / blank means "use the default".

## 9. Overload label (`overloadLabel`)

The label is display only. It never feeds the next prescription.

**With a matched source set (weeks ≥ 2):**
```
d = R + (W/W0 − 1)/k − R0
```
**Week 1 of a seeded meso, or no matched set:**
```
d = R − repsTarget + 1
```
If repsTarget is blank, the label is `increase`.

**Mapping:** `d > 0` → increase, `d = 0` (|d| ≤ 1e-9) → maintain, `d < 0` → decrease.

**No label:** deload sets and sets without a target.

## 10. Public API

### `progression.js` (global `RP`; `require('./model')` returns the same object)

Pasting the file into Apps Script or a browser defines exactly one global, `RP`. Every per-set function takes one options object; `exercise` / `equipment` / `bodyweight` resolve the equipment as in §5 (`bodyweight` defaults to `equipment === 'bodyweight'`). `null` in outputs means blank.

**`prescribeWeek(p)`** — one week for one slot.

| Param | Default | Notes |
|---|---|---|
| `history` | `[]` | This meso's set records for the slot, incl. skipped / ready rows (§1). Later weeks ignored. Strings coerced. |
| `week` | required | 1-based. Outside `1..len(microRirs)` throws. |
| `microRirs` | required | String or number, e.g. `"32108"`. |
| `exercise` | `''` | Equipment guess and step-override lookup. |
| `equipment` | `equipmentFromName(exercise)` | `barbell` / `dumbbell` / `cable` / `machine` / `bodyweight` (or any string → increment 5). |
| `increment` | `defaultIncrement(equipment, W0)` | Number or `(equipment, W0) => number` (§5). Required for kg. |
| `stepPct` | `stepPctFor(exercise, stepOverrides)` | One weekly step for this call; blank → default. |
| `stepOverrides` | `STEP_PCT_OVERRIDES` | Name → step map; replaces the default table (this user's observed values). |
| `bodyweightNow` | W0 | Today's bodyweight (bodyweight exercises). |
| `setCount` | §8 / §7 / §6 defaults; `0` for mode `none` | `0` / blank = default. Pass it for seeded week 1 and deloads. |
| `dayIndex` | `1` (`DEFAULT_DAY_INDEX`) | 1-based day position; picks the deload half. |
| `daysPerWeek` | `4` (`DEFAULT_DAYS_PER_WEEK`) | For the deload half. |
| `repCap` | none | Optional rep cap for loaded lifts (§4); never in the deload. Not RP behavior. |
| `seed` | none | Week 1 only: `{history, week, offset}`. `seed.week` **required** (throws); `offset` default 2. Omit for a brand-new meso. |

Returns `{week, rir, isDeload, mode, sourceWeek, skipped, sets[]}`.
- `mode`: `progress` | `repeat` (after a skip) | `deload` | `seed` | `none` (no targets; the user picks).
- Each set: `{set, weight, reps, min, max, extra, w0, r0, bump}`. `w0`/`r0` are the matched source set (the last one for extra sets); `bump` is 1 (progress), 0 (repeat, deload), −offset (seed), null (none). Feed `w0`, `r0`, `bump`, `min`, `max`, `extra` to `repsAtWeight` when the user changes the weight (for a deload, see §7).

**Per-set rules**

| Function | Params (defaults) | Returns |
|---|---|---|
| `nextSetTarget(p)` | `w0`, `r0`, `skipped` (false), `increment` (default §5), `exercise`, `equipment`, `stepPct` (0.025), `bodyweight`, `bodyweightNow` (w0), `extra` (false), `repCap` (none) | `{weight, reps, min, max}` (§4) |
| `repsAtWeight(p)` | `w`, `w0`, `r0`, `bump` (1, or 0 if `skipped`), `skipped`, `min`/`max` (no check if null), `extra` | reps or null (§4) |
| `deloadSetTarget(p)` | `w0`, `r0`, `half` (`'first'` unless `'second'`), `increment`, `exercise`, `equipment`, `bodyweight`, `bodyweightNow` (w0), `extra` | `{weight, reps, min, max}` (§7) |
| `seedSetTarget(p)` | `w0`, `r0`, `offset` (2), `exercise`, `equipment`, `bodyweight`, `bodyweightNow` (w0), `extra`, `repCap` (none), `increment` (only with `repCap`) | `{weight, reps, min, max}` (§6); no rounding; increment only for the rep cap |
| `overloadLabel(p)` | `weight`, `reps`, `w0`, `r0`, `repsTarget`, `deload` | `'increase'` / `'maintain'` / `'decrease'` / null (§9) |
| `weightRange(w0, baseReps, repPct = 0.025)` | | `{min, max}` |
| `expectedReps(w, w0, r0, bump)` | | unrounded reps; load term 0 when w0 = 0 |
| `capReps(t, repCap, inc, w0, r0, bump)` | | `t` moved up past the rep cap (§4), or `t` unchanged |
| `deloadHalf(dayIndex, daysPerWeek)` | | `'first'` / `'second'` |
| `deloadSetCount(lastWeekSets)` | | `MAX(1, MIN(2, n))` |

**Source selection**

| Function | Returns |
|---|---|
| `isCompletedSet(s)` | `status = complete`, reps > 0, weight not null |
| `orderSourceSets(sets)` | One week's completed sets in RP's matching order (§3); new objects |
| `findSource(history, week)` | `{week, skipped, sets}` or null |

**Equipment, steps, week info**

| Function | Returns |
|---|---|
| `equipmentFromName(name)` | Equipment guess, fallback `barbell` (§5) |
| `defaultIncrement(equipment, weight)` | lb increment (§5); bodyweight 0 |
| `resolveIncrement(increment, equipment, w0)` | Number / function / default; throws `RangeError` unless > 0 |
| `stepPctFor(name, overrides = STEP_PCT_OVERRIDES)` | Weekly step |
| `weekInfo(microRirs, week)` | `{week, rir, isDeload, weeks, accumulationWeeks}` or null |
| `targetRir(microRirs, week)` | RIR or null |

**Rounding and coercion:** `mround(x, step)`, `floorTo(x, step)`, `ceilTo(x, step)`, `roundHalfUp(x)` (§4 table); `toNum(x)` (`''`/null/non-numeric → null); `normalizeHistory(history)` (copies with `week`, `setPos`, `weight`, `reps` coerced).

**Constants:** `REP_PCT` 0.025, `DEFAULT_STEP_PCT` 0.025, `STEP_PCT_OVERRIDES`, `MIN_REPS` 5, `LOW_REP_BACKOFF` 0.95, `RANGE_MIN_FRAC` 0.875, `RANGE_MAX_REPS` 5, `RANGE_ROUNDING` 0.25, `DELOAD_FIRST_HALF_FRAC` 0.9, `DELOAD_SECOND_HALF_FRAC` 0.5, `DEFAULT_SEED_OFFSET` 2, `DEFAULT_DAYS_PER_WEEK` 4, `DEFAULT_DAY_INDEX` 1.

### `rp-export.js` (Node only; mapping in §1)

| Function | Returns |
|---|---|
| `loadExport(file)` | Mapped mesos from `rp-training-data.json`, oldest first |
| `parseExport(jsonTextOrArray)` | Same, from JSON text or a parsed array (input not mutated) |
| `mapMeso(rawMeso)` | `{id, name, sourceMesoId, createdAt, microRirs, daysPerWeek, slots, bodyweights}` |
| `mapSet(rawSet, {week, day, exercise, bodyweight})` | Set record plus RP's stored targets and `label` |
| `slotKey(day, exercise)` | `"day\|exercise"` |
| `slotHistory(meso, day, exercise)` | The slot's set records (`[]` if absent) — pass as `history` |
| `sourceMesoOf(mesos, meso)` | The meso it was copied from (`sourceMesoId`), or null — its slot history is `seed.history` |
| `bodyweightOn(meso, week, day)` | That day's bodyweight or null — pass as `bodyweightNow` |

## 11. Google Sheets equivalents

The layout is one row per target set. Columns:

| Column | Contents |
|---|---|
| A | `W0` |
| B | `R0` |
| C | `Skip` (TRUE/FALSE) |
| D | `BW` (TRUE/FALSE) |
| E | `Inc` |
| F | `Step` |
| G | bodyweight today |
| H | `Extra` (TRUE/FALSE) |
| I | `W` |
| J | `R` |
| K | `Min` |
| L | `Max` |
| M | user weight |
| N | reps at the user weight |

```
I  W    =IF(D2,G2,IF(C2,A2,IF(B2<5,MROUND(A2*0.95,E2),IF(B2=5,FLOOR(A2*(1+F2),E2),MROUND(A2*(1+F2),E2)))))
J  R    =IF(OR(H2,AND(NOT(C2),B2<5)),"",LET(r,ROUND(B2+IF(C2,0,1)+(1-I2/A2)/0.025,0),IF(r<5,"",r)))
K  Min  =IF(D2,G2,IF(AND(NOT(C2),B2<5),"",CEILING(A2*0.875,0.25)))
L  Max  =IF(D2,G2,IF(AND(NOT(C2),B2<5),"",FLOOR(A2*(1+0.025*MIN(5,B2+IF(C2,0,1)-5)),0.25)))
N  Reps at user weight M2
        =IF(OR(H2,M2<K2,M2>L2,AND(NOT(C2),B2<5)),"",LET(r,ROUND(B2+IF(C2,0,1)+(1-M2/A2)/0.025,0),IF(r<5,"",r)))
Seed W  =A2            Seed R =LET(r,ROUND(B2-Offset+(1-W/A2)/0.025,0),IF(r<5,"",r))
Deload  W1 =MROUND(A2*0.9,E2)  R1 =FLOOR((B2+(1-W1/A2)/0.025)/2+0.2,1)
        W2 =MROUND(A2*0.5,E2)  R2 =ROUND(3.6+0.2*B2,0)
Label   =LET(d,Rlog+(Wlog/A2-1)/0.025-B2,IF(ABS(d)<1E-9,"maintain",IF(d>0,"increase","decrease")))
```

**Sheets notes**
- `FLOOR` and `CEILING` with a fractional step work in Sheets.
- If you don't want `LET`, inline the expression.
- Source selection (§3) and `Skip` are easiest as helper columns. Example: last completed weight and reps for this slot via `XLOOKUP` from the bottom of a log tab, and `Skip = source week < this week − 1`.

## 12. Measured accuracy (replay test, exact match vs RP's stored targets)

| Meso | Weight | Reps | Min/Max | Label | Seed W / R | Deload W / R |
|---|---|---|---|---|---|---|
| Copy (5 wk, fit) | 156/156 | 156/156 | 141/141 | 217/217 | 46/46 / 46/46 | 34/34 / 34/34 |
| Meso 3 (holdout) | 177/177 | 177/177 | 149/149 | 188/188 | 39/41 / 41/41 | 6/6 / 6/6 |
| 8-week (extra) | 454/456 | 453/456 | 303/416 (413 within 0.25) | 534/535 | — | 20/20 / 20/20 |

**Set counts** (measured, not asserted): `prescribeWeek`'s default count vs RP's prescribed count, per slot-week.

| Meso | Week 1 (seeded) | Normal weeks | Deload |
|---|---|---|---|
| Copy | 4/20 | 51/63 | 12/22 |
| Meso 3 | 11/17 | 64/66 | 2/23 |
| 8-week | — | 103/117 | 7/22 |

**How reps are scored:** reps are compared at the weight the user logged, which is how RP stores them (§4).

**Known misses**
- **Meso 3 seeded incline bench:** RP set 145 instead of 150, with equivalent reps 10/7. Cause unknown.
- **8-week meso:** one incline-curl week where weights varied across sets (3 sets).
- **8-week meso window:** rounded to the nearest 0.25 instead of inward. This is an older app version.

## 13. Open questions

1. **Close-grip bench and JM press step.** Why does a 1.9 % step fit them? It is a per-exercise setting with an unknown source. The window that fits all observations is 1.85–2.0 %.
2. **Seed offset.** Does it depend on the source week's RIR (2 from RIR 0, 3 from RIR 1)? Which week does RP pick by default when copying? There are only two observations.
3. **Deload reps and deload set counts** are approximate fits (n ≈ 44 and 37). How are the halves split on odd day counts?
4. **Set-count changes driven by feedback.** Not identifiable from this data.
5. **Machine increment switch at 150 lb.** Rests on one data point (198 → 205).
6. **kg units.** Untested; all data is lb.
7. **Week-1 and deload set counts.** RP's per-muscle-group logic is not identifiable (§6, §7); the defaults are placeholders.

### Decided: app layer, not the model (user, 2026-12-06)

The model stays as is; it takes these as inputs. They are app decisions:

1. **Unfinished or skipped source week.** Skipping is normal. The app picks the latest week in which the slot was completed and passes that as the source (`seed.week`, or history for normal weeks, where `findSource` already falls back).
2. **A weight with no rep target.** The app shows the weight with the week's target RIR in place of reps, as RP does.
3. **Week-1 set count.** The app defaults to 3 sets per exercise and the user adjusts it; it is passed as `setCount`.
