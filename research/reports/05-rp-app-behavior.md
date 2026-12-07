# 05: RP web app behavior (observed) and app requirements

Observed 2026-12-06 on the RP web app (v1.4.1), logged in, read-only: no sets logged, nothing edited, skipped, created or deleted. Menus were opened to list their options; no menu item that changes data was used. Feedback prompts appear only after logging, so they were not observed; see `02-rp-public-knowledge.md` §Feedback prompts.

## Observations

### Current-workout screen
- **Header:** "Week N Day M", weekday and meso name. A calendar button opens the week/day grid; a kebab opens meso and workout actions. A finished day shows its completion date as a green chip.
- **Exercise cards** in program order. Each shows a muscle-group tag (above the first exercise of each group), name, equipment line, an optional pinned note (e.g. "Circuit", "Superset with pull-ups"), and icons for video, history and a kebab.
- **Set rows:** kebab · weight box · reps box · log checkbox. Columns are WEIGHT / REPS / LOG.
  - Unlogged: the weight box is prefilled with the target weight; the reps box shows the target reps as a greyed placeholder. Hidden helper text per set gives a recommended weight range ("x – y lbs", the model's `min`/`max`) and "N reps or R RIR".
  - Only the first unlogged set's checkbox is highlighted (the next set to log).
  - No rep target (bodyweight exercise with no history, deload pull-ups): the weight box shows bodyweight and the reps box shows "8 RIR" (the week's target RIR). Matches SPEC §13 decision 2.
  - Exercise with no sets: card shows "no sets programmed" (deload after a fully skipped week).
  - Per-set weights can differ inside one exercise (lateral raise set 3 is a lighter drop).
- **Logged sets:** both boxes show the logged values in full brightness, the checkbox is a filled green check, and a small trend icon sits beside the reps (up / flat / down = the overload label vs last week, SPEC §9).
- **Reps "i" tooltip:** explains the week's goal (e.g. final accumulation week: hit at least the target; more is fine if form holds).
- **Bodyweight:** bodyweight exercises show "Bodyweight @ 196 lbs" with the number as a link (edit point). The workout menu also has a Bodyweight item.

### Menus (controls only)
- **Workout header kebab:** Meso section: view notes, rename, muscle priorities, summary, end meso. Workout section: new note, relabel, add exercise, reorder exercises, bodyweight, reset, skip workout.
- **Exercise kebab:** new note, move exercise, replace, joint pain (disabled until logged), add set, skip sets, remove exercise.
- **Set kebab:** add set below, skip set, delete set; set type: regular / myorep / myorep-match.
- **Settings:** dark mode; "auto-fill matching weights" (changing a set's weight applies it to later sets that had the same original weight); preferred equipment types; **custom weight increments per equipment type** (per-exercise overrides via the exercise menu); export data; delete account.

### Week/day navigation
- Calendar button opens a grid: columns = weeks (labelled with their RIR, last column "DL"), rows = days (by weekday). Done days are green, the current day is outlined with a dot, future days are grey. Any cell is a link to that day (URL `/mesocycles/<id>/weeks/<w>/days/<d>`). "+ / −" buttons add or remove weeks.
- "Current workout" in the nav always goes to the first not-done day.

### Deload week
- Same layout. 1–2 sets per exercise; targets shown with RIR 8. Opening it before all accumulation days are done shows a blocking notice ("finish or end every accumulation workout first") and a banner on each card. Days 1–2 heavier (~90%), days 3–4 lighter (50%), as in SPEC §7.

### Meso list and new meso from an old one
- Meso list: name, "N weeks · D days/week", a CURRENT badge or a completion-date chip. Per meso: new note, rename, copy, summary, save as template, delete. "+" starts a new meso from scratch or a template.
- **Copy flow:** pick the source week (tabs Wk 1…Wk N), preview each day's exercise list (tabs per day), then one button "Copy week N". The **recommended source week is the last accumulation week (RIR 0) if done, else the latest completed one**: Meso 3 → wk 3 (wk 4 unfinished); 5-week copy → wk 4; 8-week plan → wk 7. Confirms SPEC §13 decision 1 and answers open question 2 on the default week.
- If the source's last accumulation workout is over 21 days old, RP refuses to prescribe weights/reps for the new meso (warning banner).

### History
- Per-exercise history dialog: grouped by meso (newest first); each row "weight × reps, reps, reps" with week/day and date; deload rows marked.

### Exercise library
- Searchable list with filters; each exercise has muscle group, equipment and load type (external, bodyweight-only, bodyweight + added load, assisted).

## Requirements for our app

**Must**
1. **Today screen**: the next not-done day of the current meso, exercises in program order, sets with prefilled target weight and greyed target reps (or "R RIR" when no rep target). One tap logs a set as done with the shown values.
2. **Edit before logging**: change weight or reps per set. Changing the weight recomputes that set's rep target (`repsAtWeight`) and auto-fills later sets that shared the old weight.
3. **Skip set / skip rest of exercise**: marks sets skipped (they carry forward, per model).
4. **Add / remove a set** for an exercise in this workout.
5. **Week/day grid**: weeks × days with done/current/future states; jump to any day; view and edit logged days.
6. **Deload week** shown like any week (1–2 sets, RIR 8 label); allowed even if some accumulation days were skipped (we don't block, we just warn).
7. **Bodyweight** per day (default: last entered) for bodyweight exercises.
8. **Import history**: RP export + `manual-log.csv`, so Meso 3 continues at week 4 day 4.
9. **New meso from the current one**: copy structure; source week defaults to the last completed hard week (user can change); week 1 = 3 sets per exercise (adjustable).
10. **Data export/backup** (file download), since storage is local.

**Nice**
1. Per-exercise history (weight × reps per week, grouped by meso).
2. Overload trend icon per logged set (up/flat/down).
3. Recommended weight range hint per set.
4. Replace / add / reorder exercises mid-meso (a swapped-in exercise starts without targets).
5. Exercise notes (e.g. "superset with pull-ups"), shown pinned on the card.
6. Custom weight increments per equipment type and per exercise.
7. Split a day across dates (just log a day over two sessions; we track status, not dates).

**Skip**
- Feedback prompts (pump, soreness, joint pain, volume): they only drive set-count changes, which the model doesn't do (SPEC §13 q4).
- Muscle priorities, templates, exercise videos, myorep set types, dark-mode toggle (pick one theme), accounts, 21-day staleness lock.
