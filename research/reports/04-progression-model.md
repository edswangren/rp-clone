# 04 — RP progression model (inferred from the user's export)

**Status:** fitted and validated. **Date:** 2026-12-06.
**Data:** `data/raw/sets.csv` and `data/raw/export/rp-training-data.json`. Local only.
**Scripts:** `tools/analysis/` (stdlib, run with `python3 -I`):
- `fit.py` — weekly rule and accuracy. Use `--show-miss` to list misses and `--slow 3:0.019` for the triceps step.
- `seed.py` — week-1 seeding.
- `deload.py` — deload weeks.
- `labels.py` — increase/maintain/decrease labels.
- `range.py` — the weightTargetMin/Max range.
- `sets.py` — set counts vs feedback.
- `dump.py` — per-exercise tables.

**Meso names:**
- **M1** = "New workout plan". 8 weeks, RIR 3,3,2,2,1,1,0 then deload. Extra evidence; its repeated-RIR weeks are a natural experiment.
- **M2** = "New workout plan (copy)". 5 weeks, RIR 3,2,1,0 then deload. Primary fit.
- **M3** = "Meso 3". Generated from M2. Holdout; in progress (weeks 1–4 partly logged, deload not started).

---

## 0. TL;DR for the spreadsheet builder

RP's weekly prescription is a deterministic function of **what you actually logged last time in the same day slot and exercise**, one set at a time.

- Feedback, RIR and labels do not affect load or reps.
- A single constant does all the work: **k = 2.5 %** of load ≈ 1 rep.
- The weekly goal is "+1 rep-equivalent", which RP turns into either +2.5 % load (rounded to the plate step) or +1 rep.

**Accuracy against every RP target with a usable prior set:**

| Meso | Sets | Weight exact | Weight ±1 step | Reps exact | Reps ±1 |
|---|---|---|---|---|---|
| M2 (fit) | 156 | 97.4 % (100 % with triceps tweak) | 100 % | **100 %** | 100 % |
| M3 (holdout) | 177 | 98.3 % (100 % with triceps tweak) | 100 % | **100 %** | 100 % |
| M1 (extra) | 456 | 98.2 % (99.6 % with tweak) | 100 % | 99.3 % | 99.3 % |

"Triceps tweak" means a 1.9 % load step for Close-Grip Bench and JM Press (see §1.4).
The reps check compares RP's stored repsTarget with the formula evaluated at the weight the user actually logged. RP recomputes repsTarget when you override the weight, and the export stores that recomputed value.

---

## 1. Weekly rule (accumulation weeks 2..last). Answers Q1 and Q2.

### 1.1 Source set (per-set, not per-exercise)

- **Key:** history is keyed by **(day slot, exercise name)**. The same exercise done on another day does not count (see §6c).
- **Source week:** the most recent earlier week of the same meso in which that slot has ≥1 **completed** set with reps > 0.
  - Skipped sets are ignored.
  - Sets the user added (no target) do count.
- **Ordering:** list the source week's completed sets in set-position order. Within sets of the **same weight**, sort reps from high to low. Target set *i* uses source set *i*. Examples:
  - Pull-ups 8,9,6,8,7 → targets 10,9,9.
  - DB row 60×13, 60×13, 70×8, 70×8, 70×8 keeps positions: 60, 60, 70, 70, 70.
- **Fewer prescribed sets than source sets:** the lowest-rep sets drop off.
- **More prescribed sets than source sets** (RP added a set, or you skipped some): extra sets get the last source set's progressed weight and **blank reps**. Observed 5/5.

### 1.2 Formulas

Let:
- `W0, R0` = the source set's logged weight and reps.
- `Inc` = load step for the exercise (§1.3).
- `k = 0.025`.
- `Skip` = TRUE if the immediately previous week had **zero** completed sets for this slot. The source then comes from an older week.
- `BW` = bodyweight exercise. Its weight is today's bodyweight.

```
NewW = IF(BW,   Bodyweight_today,
       IF(Skip, W0,                                   // no progression after a skipped week
       IF(R0<5, MROUND(W0*0.95, Inc),                 // too few reps: back off ~5%, reps blank
       IF(R0=5, FLOOR(W0*(1+k), Inc),                 // at rep floor: never round up
                MROUND(W0*(1+k), Inc)))))             // normal: +2.5%, nearest step

NewR = IF(AND(NOT(BW), NOT(Skip), R0<5), "",
          ROUND(R0 + IF(Skip,0,1) + (1 - NewW/W0)/k, 0))   // same formula for BW (W = bodyweight)
       → blank if result < 5, or if this is an "extra" set (§1.1)
```

Excel/Sheets `MROUND` and `ROUND` round half away from zero, which matches RP.

**Consequences:**
- When the load step rounds back to `W0`, you get **+1 rep**. This is the "few percent, else add a rep" behaviour. Examples:
  - 45 lb bar (46.1 → 45)
  - 25–80 lb dumbbells (80×1.025 = 82 → 80 with a 5 lb step)
  - 60 lb thrusters
- When the load goes up by about 2.5 %, **reps stay the same**. 190×11 → 195×11. 2.6 % ≈ 1.05 reps, so it rounds to +0.
- When the jump is bigger, reps fall by the conversion. 325×7 → 335 (+3.1 %) gives 7 + 1 − 1.23 = 6.8 → 7.
- An e1RM-style trade-off exists: **1 rep ≡ 2.5 % load, linear**. No Epley or Brzycki curve is needed; the linear form hits 100 % on M2 and M3.
- **Fixed weekly step of one RIR-equivalent.** Every week is +1 rep-equivalent whether the target RIR drops or stays the same (on a 3-2-1-0 block, that is exactly one RIR per week). In M1's repeated-RIR weeks (3→3, 2→2, 1→1) there were 208 sets and 0 misses.
- **Bodyweight exercises** use the same formula with weight = bodyweight. When bodyweight changes between sessions, reps shift slightly (seen in seeding: 195 → 198 lb gave −0.6 reps). Within a meso, bodyweight was constant, so this is +1 rep per week.

**User overrides the weight in the gym:** RP recomputes `NewR` for the logged weight W with the same formula. It shows blank reps if W is outside [Min, Max] (§7). Observed on all override rows.

### 1.3 Increments (`Inc`), observed

- Barbell (bench variants, squat, deadlift, rows, JM press, thrusters): **5 lb**.
- Dumbbell / Bulgarian split squat: **5 lb** above 25 lb, **2.5 lb at 25 lb and below**. The 2.5 lb step shows in deloads: 17.5, 22.5 and 12.5 lb.
- Cable pushdown: **5 lb** (55 and 50 were held).
- Pulldown machine: **2.5 lb** below 150 lb (145 → 147.5 → 150), **5 lb** at 150 lb and above (150 → 155, 198 → 205).
- Bodyweight: none.

**Make `Inc` a per-exercise input column.** It is gym-specific.

### 1.4 Exceptions (all misses on M2/M3)

**Close-Grip Bench and JM Press (triceps) did not take the +5 at 125 and 105 lb.** 2.5 % would round up there.
- Miss counts: 4 M2 sets, 3 M3 sets, 6 M1 sets.
- Both did progress 135 → 140.
- A per-exercise **load step of ~1.9 %** (anything in the 1.85–2.0 % window) explains every case.
- 2.5 % is still needed for deadlift (325 → 335), so this is not universal.
- Cause unknown, possibly an exercise-level setting.
- **Spreadsheet:** add a `Step%` column (default 2.5 %, 1.9 % for those two). Keep k = 2.5 % for the reps conversion.

**M1 only, ignorable:**
- One incline-curl week where weights varied across sets.
- One pull-up set at 4 reps where RP left reps blank. Resolved in `model/`: bodyweight sets with R0 < 5 (not after a skip) get blank reps.

---

## 2. Q3 — increase / maintain / decrease labels

The label is RP's after-the-fact grade of a **completed** set. It does **not** feed the next prescription.

**Weeks ≥ 2:** compare with last performance (the §1.1 source set), in rep-equivalents.
```
d = R + (W/W0 - 1)/k - R0        →  d>0 increase, d=0 maintain, d<0 decrease
```
Hit rate: M1 389/390, M2 114/114, M3 118/118. Meeting the target (+1 rep-equivalent) gives "increase", as does any improvement at all.

**Week 1 of a seeded meso:** compare with the target minus one rep.
```
d = R - repsTarget + 1
```
Hit rate: M2 39/39, M3 39/39. Sets with blank reps targets are labelled "increase" (9/9).

**No label:** deload sets and sets without targets (user-added, or first appearance).

---

## 3. Q4 — deload week (last week)

**Source:** the last completed accumulation performance for the slot. It falls back past skipped weeks; for example, M2 lateral raises used week 1.

**Weight:** depends on which half of the week the day falls in (4-day program).
- **Days 1–2:** `MROUND(W0*0.90, Inc)`.
- **Days 3–4:** `MROUND(W0*0.50, Inc)`.
- Accuracy: **56/56** across M1, M2 and M3.
- Not observed: how an odd number of days is split.

**Reps** are fitted on small n, so treat them as approximate. Let `X = R0 + (1 - Wd/W0)/k`, the reps at the deload weight at last week's effort.

| Days | Formula | Exact | Within 1 |
|---|---|---|---|
| 1–2 | `FLOOR(X/2 + 0.2)` | 32/32 | — |
| 1–2 | simpler `ROUND(X/2)` | 23/32 | 32/32 |
| 3–4 | `ROUND(3.6 + 0.2*R0)` (lands at 5–7) | 12/12 | — |
| 3–4 | simpler `MAX(5, ROUND(R0/2))` | 5/12 | 11/12 |
| Bodyweight | `R0/2`, blank if < 5 | — | — |

**Sets:** mostly 1–2 per exercise. Common changes were 3 → 2 (15 cases), 3 → 1 (7) and 5 → 2 (4).
- "2 sets, or 1 if fewer were prescribed" gets 21/37 exact and 37/37 within 1.
- RP probably sets deload volume per muscle group (about 40–80 % of last week's sets per muscle). No clean rule was found.

---

## 4. Q5 — day-level feedback (pump, soreness, workload, jointPain)

**Load and reps: no effect.** The §1 rules reach ~100 % with no feedback input, including weeks right after joint pain = 1 (for example, M2 deadlift and BOR).

**Set count:** next week's prescribed sets for a (day, muscle group) **equal the number of sets completed this week** in 132/163 cases (81 %).
- When every set was skipped, the prescribed count carries over unchanged (21/26).
- Feedback-driven changes are rare and noisy. Pump 0 with workload 0 occasionally gave +1 to +3. The −3 to −5 drops are mostly early M1 weeks or removed exercises.
- `recommendedSets` in the export matches next week's count only 68/163 times, so don't use it.
- **Spreadsheet:** sets = last completed count, with an optional manual ±1.

---

## 5. Q6 — week 1 of a new meso, seeded from the previous meso

- **Source:** one week of the previous meso, matched by day slot and exercise name, with the same set matching as §1.1.
- **M3 ← M2 week 4** (RIR 0, the last accumulation week; this is the user's normal flow):
  - `W = W0`.
  - `R = R0 − 2`, adjusted by the k-formula if W differs, for example a bodyweight change.
  - Blank if R < 5.
  - Weights 39/41, reps 41/41. The two weight misses are incline bench: 150 → 145 with reps 10/7, which is equivalent load; cause unknown.
- **M2 ← M1 week 6** (RIR 1, not M1's last week 7): `W = W0`, `R = R0 − 3`. Weights 46/46, reps 46/46. Pull-up reps include a bodyweight adjustment (195 → 198 lb); reps are blank when the logged weight falls outside the range.
  - Week 6 was most likely the source week picked when copying (RP lets you choose).
  - With only two copies, it is unclear whether the −2 vs −3 depends on the source week's RIR.
  - **Use R0 − 2 from the final accumulation week** for this program.
- **If the slot was not completed in the source week** (skipped, or a new exercise): no targets at all, and the user picks the load as in week 1. Observed 7/7 blank where no source existed. Exercises done only in earlier weeks of the old meso are **not** used.

---

## 6. Skips, partial sets and swaps (user questions)

**(a) Sets skipped last week.** The week after a fully skipped slot targets the **last completed performance unchanged**: same weight, same reps, no +1, no load step.
- Accuracy: 89/89 sets (M1 35, M2 30, M3 24).
- This holds across several consecutive skipped weeks. Example: upright row M2, week 1 done at 45×12; week 2 targeted 13 (skipped); week 3 targeted 12 (skipped); week 4 targeted 12.
- The skipped week's own targets were normal progressions. They are discarded once skipped.
- Progression resumes from the next completed session.

**(b) Fewer sets done than prescribed.**
- Skipped sets are ignored. Progression comes from the completed sets only and is normal (21/21 sets after partial weeks, all in M1).
- Next week's set count usually falls to the number completed (§4).
- If RP still prescribes more sets than you completed, the extra sets get the progressed weight and **blank reps**.

**(c) Exercise swapped in mid-meso.**
- The first week has **no targets**. Observed 18/18 first appearances (JM Press, DB Skullcrusher, DB OHE, DB Press, BSS, …).
- This holds even when the same exercise was logged on a different day: DB OHE on M2 day 1 got no targets although it was done on day 2 the week before.
- From the next week, §1 applies to that first logged performance.

**Split workouts across two days:** irrelevant. RP keys by day slot, not calendar date.

---

## 7. Q7 — weightTargetMin / Max

These give the weight window within which RP will still compute a rep target. Outside the window it shows blank reps.

Let `B = R0 + IF(Skip,0,1)`, the reps RP would expect at `W0`.
```
Min = W0 * 0.875                         // = weight where reps would be B+5
Max = W0 * (1 + k * MIN(5, B - 5))       // = weight where reps fall to 5, capped at +12.5%
```
Both are rounded **inward** to 0.25 lb: Min with CEILING, Max with FLOOR. This is exact on M2 and M3. The older M1 rounded to the nearest 0.25 instead (exact 303/416, 413/416 within 0.25). Revised during packaging; see `model/SPEC.md`.
- Accuracy: M2 141/141, M3 149/149, M1 412/416.
- Bodyweight: Min = Max = bodyweight.
- Deload ranges use the deload weight as the base.
- In the seeding case, R0−2 = 3 gives Max = 0.95·W0. Example: deadlift 355 gives 337.25.

This is display or validation only. A spreadsheet can skip it, or use it to blank reps when the user enters an out-of-range weight.

---

## 8. Open questions / limits

1. **Triceps 1.9 % step.** It rests on 13 hold events in 2 exercises. Is it a per-exercise RP setting? Check the app's exercise settings or progression-rate menu.
2. **Seeding.** Was M2's source week (M1 week 6) user-chosen? Does the rep offset (−2 vs −3) depend on the source week's RIR? Only 2 copies exist. For this program, use week 4 with −2.
3. **Deload.** The rep formulas and the set count are approximations on n = 44 and n = 37. M3's deload is still upcoming and will be a free test.
4. **Set-count response to feedback** can't be identified from this user's mostly-neutral feedback.
5. **Machine increments:** whether the pulldown's 2.5 / 5 lb switch at 150 lb holds generally rests on one point (198 → 205).
6. **All data is lb.** kg rounding is untested.
