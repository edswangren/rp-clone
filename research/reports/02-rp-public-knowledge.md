# RP Hypertrophy: public research for the black-box clone spec (as of 2026-11-29)

**Main finding:** two public sources are far better than marketing pages or Reddit.
- **RP's help center** is on Zendesk and exposes a public JSON API (no login). Full article list with bodies: `https://help.rpstrength.com/api/v2/help_center/en-us/articles.json?per_page=100&page=1` (116 articles over 2 pages). The HTML pages return 403 to fetchers.
- **The web app's full changelog** at https://releases.rpstrength.com/hypertrophy (paged with `?page=2…13`). It covers v0.1 (Jan 31 2023) to v1.3.48 (Nov 9 2026) and records many behaviors directly.

I read both and quote from them below. Reddit's JSON was blocked and search engines returned almost no Reddit threads, so community input comes from GitHub, Trustpilot and review sites.

Confidence: **[H]** = official source. **[M]** = consistent third-party or partial inference. **[L]** = single unverified claim.

---

## 1. Feature inventory

### Platforms and accounts
- **Web app:** training.rpstrength.com; earlier PWA at hypertrophy.rpstrength.com. **[H]** (help "Sign In and Download the App"; release note May 5 2023)
- **Native apps:** iOS (id1555614554) and Android (`com.rp.hypertrophy`).
  - The iOS version line restarted at 1.0.0 on Dec 21 2025.
  - The binary is 4.7 MB and needs iOS 17.6+.
  - iOS release notes mention "logout cookie issue", universal links and camera access for profile photos. **[H]** (App Store: https://apps.apple.com/us/app/rp-hypertrophy/id1555614554)
  - Web release 1.0.24 (Dec 27 2025): "under-the-hood fixes to support native iOS and Android apps". **[H]**
  - Inference: the native app is a thin WebView/Capacitor-style shell around the web app. **[M]**
- **Sign-in:** Apple, Google, or email+password. Each method creates a separate account. Facebook login was removed. **[H]**
- **Pricing (US):** about $34.99/mo or $299.99/yr list; $24.99/mo or $199.99/yr on sale. There is also an RP Apps Bundle with Diet Coach. The two apps do not share data. **[H]**

### Mesocycle creation **[H]** (help "Building a Mesocycle", "Template Selection", "Mesocycle Length", "Training Day Order and Labels", "Adding, Removing, and Skipping Training Days")
- Start from the Mesocycles tab, then **+**. There are four ways in:
  1. **Prebuilt template.** The App Store says 45+; the marketing page says 100+.
  2. **Copy a previous meso.** You can pick the preferred source week. Set types are kept and weights/reps are recommended. Units can't change on copy.
  3. **From scratch.** Default is 2 days, maximum 6 days/week.
  4. **Meso Builder.** You choose days/week and assign muscle groups to **Emphasize / Grow / Maintain**. Emphasize has limited slots. The app then builds the structure.
- Template filters: number of days, gender, author, emphasis, plus search.
  - Templates are labelled RP-official vs community-created (v1.3.37, Oct 2026).
  - Users can create their own templates from scratch, from templates or from past mesos (v0.21.0).
- **Planning board:** each day has muscle-group slots, and each slot has an exercise dropdown.
  - The ⚡ "Recommend exercises" button picks **at random** from exercises matching the filters.
  - It has a toggle "Use preferred exercise types" and equipment checkboxes.
  - A muscle group can appear multiple times in a day.
  - Priorities can be set per muscle group on the board.
- **Naming and length:**
  - The meso is named at creation.
  - Length includes a final deload week; 7- and 8-week options were added Jan 2025.
  - **Maximum 8 weeks (7 accumulation + deload).**
  - Length can be changed mid-meso via the calendar icon (+/−).
- **Units (lb/kg)** are chosen per meso and **locked** for its whole life.
- **Days:**
  - Labelled by weekday by default, or relabelled "Day 1/2/3".
  - Must be done in order.
  - Can be reordered only before the meso is created.
  - After creation the number of days is fixed; days can be skipped but not added or deleted.

### Muscle groups and exercises
- **Muscle groups** in the API (from the public exporter): 1 Chest, 2 Back, 3 Triceps, 4 Biceps, 5 Shoulders, 6 Quads, 7 Glutes, 8 Hamstrings, 9 Calves, 10 Traps, 11 Forearms, 12 Abs. **[M]** (https://github.com/ehog/rp-export/blob/main/cli/export.py)
  - The help center's "Hypertrophy Hub" splits delts into Front/Side/Rear, so check whether the app now does too.
- **Exercise types/equipment** seen in release notes: barbell, dumbbell, machine, smith machine, cable, bodyweight-only, **bodyweight-loadable** (bodyweight + added load), **machine assistance** (assisted). **[H]**
- **Library:** 250+ technique videos (new player in 2026).
  - Exercise picker filters: muscle group, equipment, "done before" (v1.3).
  - "Last performed" indicator (v0.28).
  - **Custom exercises:** create, edit, delete, with a YouTube video ID.
  - Unified "Exercises" page (v1.0.27).
  - User settings hold "preferred exercise types". **[H]**

### Workout logging flow **[H]** (help "Logging Weights, Reps, Sets", "Changing Set Number", "Add, Remove, or Skip Exercises", "Replace an Exercise", "Resetting a Workout", "Missing A Day of Training")
- Exercises are grouped by muscle group. Each set row has a **weight** box, a **reps** box and a **Log** checkbox.
- **Week 1 / new exercise / added set:**
  - No weight is suggested. The reps field shows a **target RIR** instead of target reps.
  - The weight entered on the first set auto-fills the later sets.
- **Week 2+:** target weight and target reps are shown.
  - If you override the weight, the app recomputes the rep target. v0.24.0: "recommended weight ranges that guarantee specific rep targets" (exact behavior inferred **[M]**).
- **Set types:**
  - **Regular** (straight, down and ascending sets; each set has its own weight).
  - **M = Myorep:** 5–15 s pauses; log total reps.
  - **MM = Myorep Match:** match the first set's reps.
  - Intensity techniques are **disabled in deload**.
  - No superset feature.
  - Warm-ups should not be logged.
- **Per-set menu (⋮ on the left):** Add set below, Delete set, Skip set (can be un-skipped), change set type.
- **Per-exercise menu (⋮ on the right):** Replace (filter; "Repeat" checkbox to apply to future weeks), Remove exercise (Repeat option), Skip sets, Move.
  - Reorder is now drag-and-drop from the workout menu (v1.3.21).
  - "Apply to all remaining weeks" is offered for reorders.
- **Workout menu (⋮ top-right):** Add exercise (Repeat default on), Reorder exercises, Relabel, Reset (only while active), Skip workout (can't be undone), progression rates (muscle priority).
  - Meso menu: End meso (type "end my meso"), delete (type "Delete my meso"), rename.
- **Other details:**
  - "Finish workout" button; summary dialogs after a workout and after a meso.
  - A low-rep confirmation dialog.
  - 0 reps can be logged (failed attempt).
  - Commas accepted as decimal separators.
- **Bodyweight** is entered per workout or day. It is used for bodyweight-loadable and assisted exercises. **[H]**
- **Dumbbells:** enter the weight of one dumbbell. For unilateral work, enter the per-side reps (6, not 12). **[H]**
- **No rest timer** (help "Rest Times"). There are warm-up and rest tip dialogs with "don't show again". **[H]**

### Feedback prompts **[H]** on when and what; **[M]** on exact labels
- **Joint pain:** per **exercise**, after its last set. Re-prompted if a set is added later. The previous rating shows when the dialog is reopened (v1.3.6).
- **Pump** and **Workload** (renamed **"Volume"** in v1.1.10, Feb 2026): per **muscle group**, after that group's last set in the session.
- **Soreness:** per muscle group, asked at the **start of the next session that trains it**.
  - Only asked if the group was trained since the same day last week (v0.3).
  - Rates recovery from the previous exposure.
- **Likely option labels [M].** Help-article wording ("low pumps", "good pumps", "amazing pumps", "easy", "pushing your limits", "too much volume", "soreness just healing on time") plus independent clones support these. Verify on screen:
  - Soreness: *Never got sore / Healed a while ago / Healed just on time / I'm still sore*. Corroborated by https://github.com/fabioriverac/The-Long-Run/pull/3 and https://github.com/juanex321/workout_progression_app/pull/33.
  - Pump: *Low / Moderate / Amazing*.
  - Workload/Volume: *Easy / Pretty good / Pushed my limits / Too much*.
  - Joint pain: *None / Low / Moderate / A lot*. The 3- vs 4-level count is unverified.
- **Prompt logic visible in the changelog:**
  - Pump and workload ratings reset (re-prompt) if reps of a completed set are edited or a set is added.
  - Skipping the last set of a muscle group triggers its prompt.
  - Editing completed workouts does not prompt.

### History, notes, stats, settings
- **Notes:** exercise notes can be **pinned** (pinned notes carry across mesos; unpinned ones show in exercise history). Day/workout notes and meso notes also exist. Removing an exercise deletes its unpinned notes. **[H]**
- **Exercise history** (v0.26; deload weeks marked). **Meso summary statistics** (v0.22; "Summary" on the meso list). Workout progress bar. **[H]**
- **Progress icons:**
  - Since v1.3 (Jul 2026) they compare this week's performance with **last week's**, or with the expected minimum in week 1, not with the target.
  - An ascending arrow shows any progress. **[H]**
- **Settings:** light/dark theme, profile photo, name/password, preferred exercise types, and **data export** (More → Profile and Settings → Your Data → Export). No import. **[H]**
  - A March 2026 third-party exporter claims there was no native export, so export is likely recent.
- **Not in the app [H]:** cardio (explicitly not programmed or tracked), AI features (the AI meal scanner is in Diet Coach only), rest timer, supersets, import, and any Diet Coach integration.

---

## 2. Progression algorithm

### Official statements **[H]** (help "Hypertrophy App Progressions", "'Grow,' 'Maintain,' and 'Emphasize' Progressions", "Deload Week", "Changing Set Number", "Missed RIR Target")
- **Load:** goes up "a few percentage points each week". If the next available increment would exceed that range (e.g. 10 → 15 lb dumbbells), the app **adds a rep to each set instead**.
- **Sets:** driven by pump, soreness and workload.
  - Low pump + barely sore + easy → **more sets**.
  - Good pump + soreness healed just on time + pushed limits → **no change**.
  - Amazing pump + still sore + too much → **fewer sets**.
  - This is recalculated continuously.
- **Manual edits count.** A set you delete no longer counts toward the total, and a set you add becomes part of it. Future weeks build from what you actually did and logged.
- **Muscle priority tiers:**
  - **Emphasize (3 bars):** adds volume whenever recovering well, moving from MEV toward MRV.
  - **Grow (2 bars):** adds volume only when needed, staying near MEV.
  - **Maintain (1 bar):** holds at MV.
  - These replaced the earlier "Primary/Secondary Focus" (Nov 2023 → Sep 2025).
  - The help center contradicts itself on which tier is "top priority", so confirm in the UI.
- **Volume is set at muscle-group level, then spread over that group's exercises.**
  - An exercise can get 0 programmed sets when the group has more exercises than target sets (v0.20.0).
  - Since v1.3.1 (Jul 2026), the next week **keeps the previous week's set split across exercises** before adding or removing sets. Before that, sets were spread evenly.
- **RIR:**
  - The target falls week by week, with 0 RIR in the final accumulation week.
  - The RIR is shown per week in the workout navigator.
  - Users can't change the RIR. If you train to a different RIR, the app plans from the logged weight and reps.
- **Week 1:**
  - Pick a weight for about **3 RIR** within the chosen rep range. The app doesn't need your 1RM.
  - Sets start "lower by 1" (v0.3), i.e. low, near MEV.
- **Deload:**
  - Always the last week.
  - Fewer sets, with the count reduced further in v0.25.6.
  - Weights roughly at **week-1 levels**.
  - No myoreps.
  - Can be skipped only by ending the meso.
- **Skipped exercises:** the app does not progress after an exercise was skipped (v0.24.0 fix).
- **New or replaced exercise:** no weight suggestion until the first logged session.

### RIR schedule detail **[M]**
- The common understanding for a 5-week meso is 3-2-1-0 RIR, then deload.
  - Third-party toolkits encode [3,2,1,0].
  - RP's article https://rpstrength.com/expert-advice/progressing-for-hypertrophy gives an example of 4→3→2→1.
  - The app's help center confirms only "week 1 ≈ 3 RIR" and "closer to failure each week".
- **Observe** the schedule for 4-, 6-, 7- and 8-week mesos (which RIR repeats?), and the deload RIR/rep target.

### RP's published decision table, the likely basis of the app **[M]**
From https://rpstrength.com/training-volume-landmarks-muscle-growth/:
- **Soreness score 1–4:** none / healed well before / healed just in time / still sore.
- **Performance score 1–4:** beat targets easily / hit targets / struggled / couldn't match last week.
- **Rules:**
  - Both 1 → +2–3 sets.
  - 2s, or a mix of 1 and 2 → +1 set.
  - Any 3 with soreness 3–4 → hold.
  - Performance 4 → recovery session or deload.
- **Landmarks:** MV ≈ 6 sets/muscle/week. MEV is the starting point. Volume rises toward MRV (example: 12/14/16/18/20, then deload at about 6).
- **Session MEV check:** pump, challenge and soreness, each 0–2.

The app's inputs differ from this table: pump and workload replace "performance", and logged reps add a performance signal. So the app's actual mapping is unpublished. Expect roughly −1 to +2 or +3 sets per muscle group per week, and **measure it**.

### Community observations
- A Trustpilot reviewer claims to have reverse-engineered it as "a simple calculation" and says **joint pain does not affect volume**. **[L]** (https://www.trustpilot.com/review/renaissanceperiodization.com)
  - A Google Play review says the app "notes" rising joint pain. Its effect is unknown, so test it.
- RP's own June 29 2023 changelog apology admits recommendation bugs: too few sets when a muscle group has multiple exercises, and too little overload. The logic has changed over time.

### Black-box tests to run
1. All-"easy" vs all-"too much" feedback: set delta per muscle group per week.
2. Effect of the soreness option alone.
3. Effect of joint pain on load or sets.
4. Weight increment % for barbell vs dumbbell vs machine, and rounding in kg vs lb.
5. Rep target when the user overrides the weight.
6. Effect of missing the rep target on next week's load.
7. Deload set fraction.
8. Differences between priority tiers.
9. Week-1 to week-2 target derivation from multiple sets with falling reps.
10. Myorep / myorep-match targets.

---

## 3. Open-source RP-style projects
- **WhyAsh5114/MyFit:** https://github.com/WhyAsh5114/MyFit. ★142, active Nov 2026, AGPL-3.0, SvelteKit/tRPC/Prisma.
  - Explicitly "inspired by the RP Hypertrophy App".
  - Mesocycles store an `RIRProgression` array and per-muscle "cyclic set changes" (`setIncreaseAmount`, `maxVolume`).
  - Overload uses a Berger/Brzycki-style formula (`src/lib/utils/workoutUtils.ts`).
  - The legacy V2 types include pump (0–2), soreness (none / little / recovered on time / interfered), workload and joint pain (`src/lib/V2/types.ts`).
- **rskerlak/hypertrophy-app ("MyoNoesis"):** https://github.com/rskerlak/hypertrophy-app. Pure-TypeScript deterministic engine with 225 tests.
  - All constants (MEV/MAV/MRV, RIR schedules, increments, deload triggers) live in `rules.config.json`, with `SCIENCE.md` explaining them.
  - Its "add reps if the minimum jump exceeds the target %" rule matches RP. A good reference for engine design.
- **wulfland/Repstack:** https://github.com/wulfland/Repstack. MIT, React 19 PWA, Dexie. 4–6 week mesos, deload, pump/soreness ratings.
- **garrettcurtis92/LiftOS:** https://github.com/garrettcurtis92/LiftOS. Native SwiftUI/CloudKit/HealthKit "inspired by RP"; mostly a roadmap.
- **GitMazzone/workout-tracker:** "near 1:1 replacement" for RP, React Native/Expo, incomplete (2024).
- **Liftosaur community script "RP Hypertrophy v4":** https://www.liftosaur.com/p/8aa556e5. A full approximation:
  - RPE 7 → 10 ramp.
  - Weight or +1 rep with a rounding guard.
  - −2 to +2 set modifier from ratings, with new sets AMRAP.
  - Deload at 50% weight.
- **Smaller repos:** juanex321/workout_progression_app (soreness → set-delta rules with tests), fabioriverac/The-Long-Run PR #3, schieltz/ironengine.
- **Data/API tools:**
  - ehog/rp-export (https://github.com/ehog/rp-export) exports your own data via the app's API.
  - ehog/rp-lift-stats is a dashboard.

---

## 4. Terms of Service and automation
- **RP ToS** (https://rpstrength.com/policies/terms-of-service) is the only terms document the App Store listing links. It covers the **website**: "These Terms relate to the use of our website www.rpstrength.com".
  - It has **no clause on scraping, bots, automated access or reverse engineering**.
  - Its §2 even says site content is usable "under the Creative Commons License".
  - I found no separate app terms of use. The privacy policy (updated Nov 11 2026) doesn't address automation either.
- **iOS:** the listing has no custom EULA, so **Apple's Standard EULA** applies (https://www.apple.com/legal/internet-services/itunes/dev/stdeula/): "You may not copy…, reverse-engineer, disassemble, attempt to derive the source code of, modify, or create derivative works of the Licensed Application…"
  - So don't decompile or inspect the iOS binary.
  - Watching the running UI as a user isn't reverse engineering under that clause.
- **training.rpstrength.com/robots.txt** returns an S3 AccessDenied error, so there is no robots policy.
- **Practical guidance:** use your own account only, at human-like pace, no load testing, and don't redistribute RP content (videos, template text).
- **Copyright:** cloning functionality is fine, but RP's exercise videos, template contents and branding are protected.

---

## 5. Public tech signals
- **Web front end:** a static SPA served from **AWS S3 + CloudFront** (response headers `server: AmazonS3`, `x-cache: Hit from cloudfront`, 959-byte index.html). Earlier versions installed as a **PWA**. **[H]**
- **API:** JSON over HTTPS at `https://training.rpstrength.com/api`, with an `Authorization: Bearer <token>`. **[M]** (from the public exporter source)
  - Token source: the `token=` query parameter on the `<link rel="manifest">` href. It expires each session.
  - Endpoints: `GET /training/bootstrap` (returns `exercises[]` and `mesocycles[]`) and `GET /training/mesocycles/{key}`.
  - Mesocycle fields: `name, key, createdAt, finishedAt, unit, weeks, days, weeks[].days[]`.
  - Day fields: `position, label, week, status, finishedAt, bodyweight, unit, exercises[]`.
  - Exercise fields: `exerciseId, muscleGroupId, sets[]`.
  - Set fields: `position, weight, reps, unit, setType (regular/myorep/myorep-match), status (complete/skipped…), finishedAt`. Exercise objects also carry `exerciseType`.
  - Mesos use an opaque `key`, not database IDs (v0.5). The internal word for a week is "micro" ("invalid sourceMesoMicroIndex" error, v0.31.6).
- **Support and payments:** Zendesk (help center), Stripe, Apple and Google billing; the store runs on Shopify. Multi-device sync "to avoid conflicts" (v0.18). There is an offline banner but no offline logging. **[H]**
- **No RP job postings found.** RocketReach lists a "Staff Software Engineer at Renaissance Periodization", which is unverified.

Downloaded source material is in `/private/tmp/claude-501/-Users-edward-repos-rp-clone/dcf2f196-24b6-4ee0-bf66-0cc1d4c0041f/scratchpad/`:
- `hc/hyp.txt`: all hypertrophy help articles as plain text.
- `hc/a1.json`, `hc/a2.json`: raw help-center API output.
- `rel/p*.txt`: the full changelog, pages 2–13.
- `rel/h.txt`: changelog page 1.

These are reusable for the observation phase.