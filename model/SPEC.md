# RP progression model — implementation spec

This spec is language-neutral. The reference implementation is `model/progression.js` (pure functions, no dependencies) and the tests are in `model/*.test.js`. Run them with `npm test` (coverage: `npm run test:coverage`).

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

**Completed set**
- `status = complete`, `reps > 0`, and `weight` is not null.
- Weight 0 counts as a weight.

**microRirs**
- One digit per week, each the target RIR. `8` = deload. Examples: `32108`, `33221108`.

**W0, R0**
- The weight and reps of the source set (§3).

**Constants**

| Name | Value | Meaning |
|---|---|---|
| `k` (REP_PCT) | 0.025 | Load fraction worth one rep. Also the default weekly load step. |
| `Step` | 0.025 | Weekly load step. Per-exercise override: **0.019** for `Bench Press (Close Grip)` and `JM Press`. |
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

**Missed target:** no special case.
- Example: a target of 80×11 and a logged 80×9 gives next week 80×10. The source is the logged performance.

**Weight override in the gym** (`repsAtWeight`)
- `R = ROUND_HALF_UP(R0 + bump + (1 − Wuser/W0)/k)`.
- Blank if `Wuser` is outside [Min, Max] (edges inclusive), if R < 5, for extra sets, or if R0 < 5 with bump 1.
- RP stores this recomputed value as its `repsTarget`, even on rows that were later skipped.

**Rounding**

| Name | Behaviour | Sheets equivalent |
|---|---|---|
| `MROUND` | Nearest multiple, half up | Sheets `MROUND` |
| `FLOOR` / `CEILING` | To a multiple | Sheets `FLOOR(x, s)` / `CEILING(x, s)` |
| `ROUND_HALF_UP` | Nearest integer, half up | Sheets `ROUND(x, 0)` (x > 0) |

Guard float noise with a 1e-9 epsilon. Example: 0.1 + 0.2 must MROUND to 0.3.

## 5. Increments (`defaultIncrement`, keyed on W0) and equipment

| Equipment | Inc |
|---|---|
| barbell (incl. bench variants, deadlift, JM press, thrusters) | 5 |
| dumbbell (incl. Bulgarian split squat) | 2.5 if W0 ≤ 25, else 5 |
| cable | 5 |
| machine (pulldown) | 2.5 if W0 < 150, else 5 |
| bodyweight (pull-up, push-up, hanging…) | — (weight = bodyweight) |
| unknown | 5 |

- `equipmentFromName` guesses equipment from the exercise name.
- **Expose both `Inc` and `Step` as per-exercise inputs**, because they are gym- and exercise-specific.

## 6. Week 1 of a new meso (`seedSetTarget`)

**Source**
- The previous meso, same slot, in one chosen week. The default is its **last accumulation week**.
- Sets are matched as in §3.

**Formula**
```
W   = W0                  (BW: bodyweight_today)
R   = ROUND_HALF_UP(R0 − offset + (1 − W/W0)/k)   → blank if < 5 or extra
Min = CEILING(W0*0.875, 0.25);  Max = FLOOR(W0*(1 + k*MIN(5, R0 − offset − 5)), 0.25)
```
- Max can fall below W0. Example: R0 = 5 with offset 2 gives Max = 0.95·W0.

**Source week not completed for this slot:** no targets.
- There is no fallback to earlier weeks of the old meso.

**Observed**
- Meso 3 ← copy week 4 (RIR 0) with offset 2.
- Copy ← 8-week meso week 6 (RIR 1) with offset 3. Week 6 was probably picked by the user when copying.

**Bent-over-row case**
- The copy's week 4 completed 180×9/8/7. Meso 3's week-1 targets read 180×10 / 180×9.
- This is **not** an exception. The user logged 165 lb, and RP stores repsTarget recomputed for the logged weight:
  - (9 − 2) + (1 − 165/180)/0.025 = 10.33 → 10
  - (8 − 2) + 3.33 → 9
- The replay test asserts this.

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
- This is an approximation. RP decides deload sets per muscle group.

**Labels:** none in the deload week.

## 8. Set count for a normal week (`prescribeWeek` default)

- The number of sets **completed** in the previous week.
- If that is 0 (all skipped), last week's prescribed count.
- If last week has no rows, the source set count.
- RP's feedback-driven ±sets were not identifiable from the data. Expose a manual override (`setCount`).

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

## 10. Week-level API (`prescribeWeek`)

**Input**
- `history`: this meso's set records for one slot.
- `week`, `microRirs`.
- Optional: `exercise`, `equipment`, `increment`, `stepPct`, `bodyweightNow`, `setCount`, `dayIndex`, `daysPerWeek`.
- `seed = {history, week, offset}`, week 1 only.

**Output:** `{week, rir, isDeload, mode, sourceWeek, skipped, sets[]}`.
- `mode` is one of `progress` | `repeat` (after a skip) | `deload` | `seed` | `none` (no targets).
- Each set is `{set, weight, reps, min, max, extra}`. `null` means blank.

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
