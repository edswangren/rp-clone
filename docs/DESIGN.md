# App design reference

The app's look follows RP Hypertrophy's mobile layout: the user knows it and asked for it. Copy **layout,
sizes and colors** (measured below). Never copy RP's logo, name, custom art or text.

- **Fonts:** the same open-source families RP uses, all SIL OFL, bundled in `app/src/fonts/` with their
  licenses, with system-font fallbacks:
  - TASA Orbiter for body text (`--font`).
  - Funnel Display (`--display`) for h1–h5, exercise names, meso names and sheet titles.
  - Martian Mono (`--mono`, 13px/300) for calendar cells and small numerals.
- **Icons:** Phosphor Icons (MIT, `app/src/ui/LICENSE-phosphor.txt`), fill weight, 256 viewBox, in
  `app/src/ui/icons.jsx`. RP's "maintained" trend icon is custom, so ours is our own composition.

## Reference screens (local only)

`research/sources/rp-screens/*.png` (gitignored: third-party UI). These are RP web app screens at
390pt width, captured 2026-12-08:

- `day-unlogged.png`
- `day-logged.png`
- `calendar-grid.png`
- `history-sheet.png`
- `meso-list.png`

The user cancelled RP, so access may lapse; if the folder is missing, use the measurements below.

**To capture more while access lasts** (read-only: open menus and dialogs, never log, edit or delete):
1. In Chrome, load `https://training.rpstrength.com/...`.
2. In the page, run JS that replaces `document.body` with a 390×844 same-origin `<iframe>` of the target URL. A phone-width iframe gets the mobile layout; resizing the window does not work.
3. Zoom-screenshot it with `save_to_disk`.
4. Read sizes with `getComputedStyle` inside the iframe. Output is truncated around 1 KB per call, so stash the result in `window._o` and read it in slices.

## Measured specs (RP, 390pt wide)

| Element | Spec | Our token / class |
|---|---|---|
| Page background | `#131416` | `--bg` |
| Cards, top bar, sheets | `#252627`, full-bleed (no side margin), ~12px gaps between | `--card`, `.ex` |
| Text / dim text | `#f3f5f7` / 55% alpha | `--text` / `--dim` |
| Accent (next set, done) | `#10b981`; filled log box darker green | `--accent`, `--accent-fill` |
| Top bar | "WEEK 4 **DAY 4**" 21/700 uppercase, day part dim; sub 14 dim "Friday • Meso 3"; 2px progress bar under it | `.top` |
| Exercise padding | 16 top, 8 bottom (+10 from the last row = 18) | `.ex` |
| Exercise name / equipment | 18/700 + dim 16px caret 6px after it / 14 dim | `.exname` / `.exsub` |
| Column heads | 14/500, centered over the inputs | `.colheads` |
| Set row | 10px vertical padding, 56px pitch, divider `rgba(244,246,248,.1)` inset 16 on the left | `.row` |
| Inputs | 32h, ~98w, bg `#131416`, 1px border at 10% alpha, radius 2, 16px text; target reps as a dim placeholder | `.field` |
| Log box | 27px, 3px border at 30% alpha, radius 3; next = green border; logged = green fill + check | `.log .box` |
| Columns | kebab 32 · weight · reps · trend 41 · log 41, right padding 16 | `.row` grid |
| Header icons | 24px glyphs in 32px targets, 16px apart | `.icon` |
| Exercise sheet (ours, from RP's caret sheet + history sheet) | opened by the caret after the exercise name (also the name, the history button, the library): name 28/700, muscle tag, "Last performed" row (date + "N days ago"), then HISTORY: groups "MESO 3 - 5 WEEKS"; rows "180 lb × 10, 9, 9" left, "WEEK 4 - DAY 3" + date right; deload rows dim with a DELOAD tag. No equipment, loading scheme or notes | `views/ExerciseSheet.jsx`, `.hrow` |
| Calendar | dropdown under the top bar: week columns (number + "N RIR", last "DL"), day cells in Martian Mono: the date the day was done ("Dec 4", "+" when it spans dates), "Day N" when untouched; done green, here outlined green, next-to-do dot | `views/Calendar.jsx`, `.cal` |
| Muscle groups | consecutive exercises with the same muscle share one card (split by a light 1px `--line`, as in RP), 24px above a tagged card; the tag ("GLUTES") floats half over the card's top edge at the left padding: 24h, 10px side padding (RP's room, without its bar glyph), bg ≈ `#284d43`, 1px border = accent at 45%, uppercase 13px; custom exercises get their own untagged card | `.mgroup`, `.muscletag`, `APP.muscleRuns` |
| Drawers | slide up over a 60% black backdrop; grab handle 36×5 at the top; swipe down (or tap the backdrop) to dismiss; no close/Cancel/"Got it" buttons | `ui/Sheet.jsx` |
| Reps info | info icon in the REPS column head opens a "Target reps" drawer; text depends on the week (normal / last hard week / deload), our own wording | `views/RepsInfoSheet.jsx` |
| Stopwatch (ours) | timer icon in the workout top bar (left of the calendar; green `on` while running) opens a tall drawer (85vh): "LAP 3" 13px dim label, lap clock Funnel Display 84/600 (accent while running), "Total" Martian Mono 17/300 dim; 84px round Reset (left) and Start/Lap (right, accent) buttons like the iOS Clock app; lap list below (current lap first, accent; times in Martian Mono). No bar on the workout screen: swipe the drawer down and the stopwatch keeps running | `views/Stopwatch.jsx`, `.sw` |
| Superset (ours) | linked cards get a 3px inset left bar `--ss` (`#8b93ff`), a connector across the gap between cards, and a SUPERSET tag after the name (11px uppercase, indigo at 18%) | `.ex.ss`, `.mgroup.ssjoin`, `.sstag` |
| Meso list | name 18/700, "5 WEEKS - 4 DAYS/WEEK" small caps dim, CURRENT badge (indigo) or done check, kebab | `views/Mesos.jsx` |

## Deliberate differences

- Bottom tab bar (Workout / Mesocycles / Settings): RP uses a side menu.
- Drawers have no close buttons at all (RP has an X on some and a "Got it" on info cards).
- The recommended weight range shows under the weight field only while it is focused.
- Week RIR is in the top bar's subtitle ("• 0 RIR" / "• Deload").
