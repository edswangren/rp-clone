// App logic for the rp-clone PWA: state shape, day views, logging operations, new meso, import.
// Pure functions over a plain JSON state. No DOM, no storage. Defines one global, APP (browser),
// and exports the same object in Node. Uses the progression model (global RP / ../model/progression.js).
//
// State (schema 1):
// {
//   schema: 1,
//   currentMesoId: string,
//   bodyweight: number|null,                 last bodyweight entered (default for new days)
//   library: string[],                       exercise names, sorted
//   mesos: [{
//     id, name, microRirs: '32108', daysPerWeek, dayLabels: string[], createdAt,
//     sourceMesoId: string|null, seedWeek: number|null, seedOffset: number,
//     plan: [[{name, note}]],                week-1 exercise list per day (index = day - 1)
//     days: { 'week|day': Day },            only days the user has touched ("materialized")
//     endedAt: 'YYYY-MM-DD'|null,            set when the meso was ended early (or finished in RP)
//   }],
// }
// Day = { bodyweight: number|null, date: 'YYYY-MM-DD'|null, exercises: [{name, note, sets: [Set]}] }
// Set = { status: 'ready'|'complete'|'skipped', weight: number|null, reps: number|null }
//   ready: weight/reps are the user's edits (null = use the target); complete: what was done.
//
// A day the user has not touched is derived: its exercise list comes from the same day of the latest
// earlier touched week (else the meso's plan), and its sets from the model's defaults.
'use strict';
var APP = (function (RP) {
  var SCHEMA = 1;
  var DEFAULT_SETS = 3;       // week 1 and exercises without history (SPEC §13 decision 3)
  var DEFAULT_SEED_OFFSET = 2;

  // ------------------------------------------------------------------ small helpers

  function dayKey(week, day) { return week + '|' + day; }

  function num(x) {
    if (x === '' || x == null) return null;
    var n = Number(x);
    return isFinite(n) ? n : null;
  }

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function today(d) {
    d = d || new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function getMeso(state, id) {
    for (var i = 0; i < state.mesos.length; i++) if (state.mesos[i].id === id) return state.mesos[i];
    return null;
  }

  function weekCount(meso) { return String(meso.microRirs).length; }

  function isDeloadWeek(meso, week) { return String(meso.microRirs).charAt(week - 1) === '8'; }

  function rirDigit(meso, week) { return Number(String(meso.microRirs).charAt(week - 1)); }

  function newId() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function addToLibrary(state, name) {
    name = String(name || '').trim();
    if (!name) return state;
    if (state.library.indexOf(name) < 0) {
      state.library.push(name);
      state.library.sort(function (a, b) { return a.localeCompare(b); });
    }
    return state;
  }

  function emptyState() {
    return { schema: SCHEMA, currentMesoId: null, bodyweight: null, library: [], mesos: [] };
  }

  // ------------------------------------------------------------------ day structure

  /** Exercise list ({name, note}) for a day: touched day, else latest earlier touched week, else plan. */
  function exerciseList(meso, week, day) {
    for (var w = week; w >= 1; w--) {
      var d = meso.days[dayKey(w, day)];
      if (d) return d.exercises.map(function (e) { return { name: e.name, note: e.note || '' }; });
    }
    return (meso.plan[day - 1] || []).map(function (e) { return { name: e.name, note: e.note || '' }; });
  }

  /** Set records for one slot (day + exercise) across this meso's touched days, as the model wants them. */
  function slotHistory(meso, day, name) {
    var rows = [];
    for (var w = 1; w <= weekCount(meso); w++) {
      var d = meso.days[dayKey(w, day)];
      if (!d) continue;
      var pos = 0;
      d.exercises.forEach(function (e) {
        if (e.name !== name) return;
        e.sets.forEach(function (s) {
          pos++;
          rows.push({ week: w, setPos: pos, weight: s.status === 'ready' ? null : s.weight,
            reps: s.status === 'complete' ? s.reps : null, status: s.status });
        });
      });
    }
    return rows;
  }

  function hasCompleted(rows, week) {
    return rows.some(function (r) { return r.week === week && RP.isCompletedSet(r); });
  }

  /** Seed for week 1: the source meso's slot history and the latest completed week <= seedWeek (§13 decision 1). */
  function seedFor(state, meso, day, name) {
    if (!meso.sourceMesoId || !meso.seedWeek) return null;
    var src = getMeso(state, meso.sourceMesoId);
    if (!src) return null;
    var rows = slotHistory(src, day, name);
    for (var w = meso.seedWeek; w >= 1; w--) {
      if (hasCompleted(rows, w)) return { history: rows, week: w, offset: meso.seedOffset == null ? DEFAULT_SEED_OFFSET : meso.seedOffset };
    }
    return null;
  }

  function dayBodyweight(state, meso, week, day) {
    var d = meso.days[dayKey(week, day)];
    if (d && d.bodyweight != null) return d.bodyweight;
    return state.bodyweight;
  }

  /**
   * The model's prescription for one exercise of a day. setCount: the number of sets (touched day) or
   * null (model default; week 1 and no-history exercises default to DEFAULT_SETS).
   */
  function prescribe(state, meso, week, day, name, setCount) {
    var p = {
      history: slotHistory(meso, day, name), week: week, microRirs: meso.microRirs, exercise: name,
      dayIndex: day, daysPerWeek: meso.daysPerWeek, bodyweightNow: dayBodyweight(state, meso, week, day),
    };
    if (week === 1) {
      var seed = seedFor(state, meso, day, name);
      if (seed) p.seed = seed;
      p.setCount = setCount || DEFAULT_SETS;
    } else if (setCount) {
      p.setCount = setCount;
    }
    var out = RP.prescribeWeek(p);
    if (!out.sets.length && setCount == null) out = RP.prescribeWeek(Object.assign({}, p, { setCount: DEFAULT_SETS }));
    return out;
  }

  /** Create the stored day (all sets ready, no edits) if it does not exist yet. Returns it. */
  function ensureDay(state, mesoId, week, day) {
    var meso = getMeso(state, mesoId);
    var key = dayKey(week, day);
    if (meso.days[key]) return meso.days[key];
    var list = exerciseList(meso, week, day);
    var bw = state.bodyweight;
    var d = { bodyweight: bw, date: null, exercises: [] };
    list.forEach(function (e) {
      var n = prescribe(state, meso, week, day, e.name, null).sets.length;
      var sets = [];
      for (var i = 0; i < n; i++) sets.push({ status: 'ready', weight: null, reps: null });
      d.exercises.push({ name: e.name, note: e.note, sets: sets });
    });
    meso.days[key] = d;
    return d;
  }

  // ------------------------------------------------------------------ views

  /** Rep target after the user changes the weight (SPEC §4, deload §7). */
  function repsForWeight(mode, t, w) {
    if (t.weight == null || w == null || w === t.weight) return t.reps;
    if (mode === 'deload') {
      if (t.reps == null) return null;
      return RP.repsAtWeight({ w: w, w0: t.weight, r0: t.reps, bump: 0, min: t.min, max: t.max });
    }
    if (t.w0 == null) return null;
    return RP.repsAtWeight({ w: w, w0: t.w0, r0: t.r0, bump: t.bump, min: t.min, max: t.max, extra: t.extra });
  }

  function trendFor(mode, t, s) {
    if (s.status !== 'complete' || mode === 'deload' || !t) return null;
    if (mode === 'progress' || mode === 'repeat') {
      if (!t.extra && t.w0 != null) return RP.overloadLabel({ weight: s.weight, reps: s.reps, w0: t.w0, r0: t.r0 });
    }
    return RP.overloadLabel({ weight: s.weight, reps: s.reps, repsTarget: t.reps });
  }

  /**
   * Everything the day screen shows. Sets carry: status, entered weight/reps, target {weight, reps, min, max},
   * shown weight (entered or target), rep placeholder (target reps, or "N RIR" when there is no rep target),
   * and a trend label for completed sets.
   */
  function dayView(state, mesoId, week, day) {
    var meso = getMeso(state, mesoId);
    var stored = meso.days[dayKey(week, day)] || null;
    var deload = isDeloadWeek(meso, week);
    var rir = rirDigit(meso, week);
    var bw = dayBodyweight(state, meso, week, day);
    var list = stored ? stored.exercises : exerciseList(meso, week, day);
    var exercises = list.map(function (e, ei) {
      var count = stored ? e.sets.length : null;
      var out = count === 0 ? { mode: 'none', sets: [] } : prescribe(state, meso, week, day, e.name, count);
      var sets = stored ? e.sets : out.sets.map(function () { return { status: 'ready', weight: null, reps: null }; });
      var bodyweightEx = RP.equipmentFromName(e.name) === 'bodyweight';
      return {
        index: ei, name: e.name, note: e.note || '', mode: out.mode, bodyweight: bodyweightEx,
        sets: sets.map(function (s, si) {
          var t = out.sets[si] || null;
          var target = t ? { weight: t.weight, reps: t.reps, min: t.min, max: t.max } : { weight: null, reps: null, min: null, max: null };
          if (target.weight == null && bodyweightEx && bw != null) target.weight = bw;
          var shownWeight = s.weight != null ? s.weight : target.weight;
          var repsTarget = s.status === 'ready' ? (t ? repsForWeight(out.mode, t, shownWeight) : null) : target.reps;
          return {
            index: si, status: s.status, weight: s.weight, reps: s.reps, target: target,
            shownWeight: shownWeight, repsTarget: repsTarget,
            placeholder: repsTarget != null ? String(repsTarget) : rir + ' RIR',
            trend: trendFor(out.mode, t, s),
          };
        }),
      };
    });
    var all = [];
    exercises.forEach(function (e) { all = all.concat(e.sets); });
    return {
      mesoId: mesoId, mesoName: meso.name, week: week, day: day, label: meso.dayLabels[day - 1] || ('Day ' + day),
      rir: deload ? null : rir, isDeload: deload, touched: !!stored, date: stored ? stored.date : null,
      bodyweight: bw, finished: isDayFinished(meso, week, day), exercises: exercises,
      weeks: weekCount(meso), daysPerWeek: meso.daysPerWeek,
      accumulationDone: accumulationDone(meso),
      counts: {
        total: all.length,
        done: all.filter(function (s) { return s.status === 'complete'; }).length,
        skipped: all.filter(function (s) { return s.status === 'skipped'; }).length,
      },
    };
  }

  function isDayFinished(meso, week, day) {
    var d = meso.days[dayKey(week, day)];
    if (!d) return false;
    var n = 0;
    for (var i = 0; i < d.exercises.length; i++) {
      for (var j = 0; j < d.exercises[i].sets.length; j++) {
        if (d.exercises[i].sets[j].status === 'ready') return false;
        n++;
      }
    }
    return n > 0;
  }

  function isDayStarted(meso, week, day) {
    var d = meso.days[dayKey(week, day)];
    return !!d && d.exercises.some(function (e) { return e.sets.some(function (s) { return s.status !== 'ready'; }); });
  }

  function accumulationDone(meso) {
    for (var w = 1; w <= weekCount(meso); w++) {
      if (isDeloadWeek(meso, w)) continue;
      for (var d = 1; d <= meso.daysPerWeek; d++) if (!isDayFinished(meso, w, d)) return false;
    }
    return true;
  }

  /** First day (week order, then day order) that is not finished; null when the meso is done. */
  function currentDay(meso) {
    for (var w = 1; w <= weekCount(meso); w++) {
      for (var d = 1; d <= meso.daysPerWeek; d++) if (!isDayFinished(meso, w, d)) return { week: w, day: d };
    }
    return null;
  }

  /** Week × day grid: status per cell is done | started | current | todo. */
  function gridView(meso) {
    var cur = currentDay(meso);
    var weeks = [];
    for (var w = 1; w <= weekCount(meso); w++) {
      var days = [];
      for (var d = 1; d <= meso.daysPerWeek; d++) {
        var st = isDayFinished(meso, w, d) ? 'done' : isDayStarted(meso, w, d) ? 'started' : 'todo';
        if (cur && cur.week === w && cur.day === d) st = st === 'started' ? 'current started' : 'current';
        days.push({ day: d, label: meso.dayLabels[d - 1] || ('Day ' + d), status: st });
      }
      weeks.push({ week: w, rir: rirDigit(meso, w), isDeload: isDeloadWeek(meso, w), days: days });
    }
    return { mesoId: meso.id, name: meso.name, current: cur, weeks: weeks };
  }

  // ------------------------------------------------------------------ set operations
  // ref = { mesoId, week, day, ex, set } (ex, set: 0-based indexes into the day's lists)

  function storedExercise(state, ref) {
    var d = ensureDay(state, ref.mesoId, ref.week, ref.day);
    var e = d.exercises[ref.ex];
    if (!e) throw new Error('no exercise ' + ref.ex);
    return e;
  }

  function storedSet(state, ref) {
    var s = storedExercise(state, ref).sets[ref.set];
    if (!s) throw new Error('no set ' + ref.set);
    return s;
  }

  /**
   * Enter a weight on a ready set. Later ready sets of the exercise that showed the same weight follow it
   * (RP's "auto-fill matching weights").
   */
  function setWeight(state, ref, value) {
    var v = num(value);
    var view = dayView(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex];
    var before = view.sets[ref.set].shownWeight;
    var e = storedExercise(state, ref);
    var s = e.sets[ref.set];
    if (s.status !== 'ready') { s.weight = v; return state; }
    s.weight = v;
    for (var i = ref.set + 1; i < e.sets.length; i++) {
      if (e.sets[i].status === 'ready' && view.sets[i].shownWeight === before && before != null) e.sets[i].weight = v;
    }
    return state;
  }

  function setReps(state, ref, value) {
    storedSet(state, ref).reps = num(value);
    return state;
  }

  /** Log a set with the shown weight and reps (entered, else target). Returns an error string or null. */
  function logSet(state, ref) {
    var v = dayView(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex].sets[ref.set];
    var weight = v.weight != null ? v.weight : v.shownWeight;
    var reps = v.reps != null ? v.reps : v.repsTarget;
    if (weight == null) return 'Enter a weight first.';
    if (reps == null || reps <= 0) return 'Enter reps first.';
    var s = storedSet(state, ref);
    s.status = 'complete'; s.weight = weight; s.reps = reps;
    var d = getMeso(state, ref.mesoId).days[dayKey(ref.week, ref.day)];
    if (!d.date) d.date = today();
    return null;
  }

  /** Undo a log or skip: the set is ready again; logged values stay as edits. */
  function unlogSet(state, ref) {
    var s = storedSet(state, ref);
    if (s.status === 'skipped') { s.weight = null; s.reps = null; }
    s.status = 'ready';
    return state;
  }

  function skipSet(state, ref) {
    var s = storedSet(state, ref);
    s.status = 'skipped'; s.weight = null; s.reps = null;
    return state;
  }

  /** Skip every ready set of one exercise (ref.ex) or, with ex omitted, of the whole day. */
  function skipRest(state, ref) {
    var d = ensureDay(state, ref.mesoId, ref.week, ref.day);
    d.exercises.forEach(function (e, i) {
      if (ref.ex != null && i !== ref.ex) return;
      e.sets.forEach(function (s) { if (s.status === 'ready') { s.status = 'skipped'; s.weight = null; s.reps = null; } });
    });
    return state;
  }

  /** Add a ready set after ref.set (or at the end when ref.set is null). */
  function addSet(state, ref) {
    var e = storedExercise(state, ref);
    var at = ref.set == null ? e.sets.length : ref.set + 1;
    e.sets.splice(at, 0, { status: 'ready', weight: null, reps: null });
    return state;
  }

  function removeSet(state, ref) {
    storedExercise(state, ref).sets.splice(ref.set, 1);
    return state;
  }

  // ------------------------------------------------------------------ exercise operations

  function defaultSetCount(state, mesoId, week, day, name) {
    var meso = getMeso(state, mesoId);
    return prescribe(state, meso, week, day, name, null).sets.length;
  }

  function readySets(n) {
    var sets = [];
    for (var i = 0; i < n; i++) sets.push({ status: 'ready', weight: null, reps: null });
    return sets;
  }

  /** Add an exercise to a day (at the end, or at index `at`). Also adds it to the library. */
  function addExercise(state, mesoId, week, day, name, at) {
    name = String(name || '').trim();
    if (!name) return 'Pick an exercise.';
    var d = ensureDay(state, mesoId, week, day);
    var n = defaultSetCount(state, mesoId, week, day, name);
    var e = { name: name, note: '', sets: readySets(n) };
    d.exercises.splice(at == null ? d.exercises.length : at, 0, e);
    addToLibrary(state, name);
    return null;
  }

  /** Swap an exercise for another. Refused once a set of it has been logged. */
  function replaceExercise(state, ref, name) {
    name = String(name || '').trim();
    if (!name) return 'Pick an exercise.';
    var e = storedExercise(state, ref);
    if (e.sets.some(function (s) { return s.status === 'complete'; })) return 'Sets are already logged; add a new exercise instead.';
    e.name = name;
    e.sets = [];
    e.sets = readySets(defaultSetCount(state, ref.mesoId, ref.week, ref.day, name));
    addToLibrary(state, name);
    return null;
  }

  function removeExercise(state, ref) {
    ensureDay(state, ref.mesoId, ref.week, ref.day).exercises.splice(ref.ex, 1);
    return state;
  }

  function moveExercise(state, ref, dir) {
    var list = ensureDay(state, ref.mesoId, ref.week, ref.day).exercises;
    var to = ref.ex + dir;
    if (to < 0 || to >= list.length) return state;
    var e = list.splice(ref.ex, 1)[0];
    list.splice(to, 0, e);
    return state;
  }

  function setNote(state, ref, text) {
    storedExercise(state, ref).note = String(text || '').trim();
    return state;
  }

  function setBodyweight(state, mesoId, week, day, value) {
    var v = num(value);
    var d = ensureDay(state, mesoId, week, day);
    d.bodyweight = v;
    if (v != null) state.bodyweight = v;
    return state;
  }

  // ------------------------------------------------------------------ mesos

  /**
   * Default source week when starting a new meso from this one: the last accumulation week if every
   * day of it is finished, else the latest fully finished accumulation week (what RP recommends).
   */
  function recommendedSeedWeek(meso) {
    var last = RP.weekInfo(meso.microRirs, 1).accumulationWeeks;
    for (var w = last; w >= 1; w--) {
      var all = true;
      for (var d = 1; d <= meso.daysPerWeek; d++) if (!isDayFinished(meso, w, d)) all = false;
      if (all) return w;
    }
    return last;
  }

  /**
   * Start a new meso from an existing one: same days and exercises (as they stood in the source week),
   * week 1 seeded from that week (reps -offset), DEFAULT_SETS sets each. Becomes the current meso.
   * opts: { name, seedWeek, microRirs, seedOffset }
   */
  function newMesoFrom(state, sourceId, opts) {
    var src = getMeso(state, sourceId);
    opts = opts || {};
    var seedWeek = num(opts.seedWeek) || recommendedSeedWeek(src);
    var micro = String(opts.microRirs || src.microRirs);
    if (!/^[0-9]+$/.test(micro) || !RP.weekInfo(micro, 1)) throw new Error('bad RIR pattern ' + micro);
    var plan = [];
    for (var d = 1; d <= src.daysPerWeek; d++) plan.push(exerciseList(src, seedWeek, d));
    var meso = {
      id: newId(), name: String(opts.name || '').trim() || ('Meso ' + (state.mesos.length + 1)),
      microRirs: micro, daysPerWeek: src.daysPerWeek, dayLabels: src.dayLabels.slice(), createdAt: new Date().toISOString(),
      sourceMesoId: src.id, seedWeek: seedWeek, seedOffset: opts.seedOffset == null ? DEFAULT_SEED_OFFSET : num(opts.seedOffset),
      plan: plan, days: {},
    };
    state.mesos.push(meso);
    state.currentMesoId = meso.id;
    return meso;
  }

  /** End a meso early (days left undone stay undone) or reopen it (ended = false). */
  function setEnded(state, mesoId, ended) {
    getMeso(state, mesoId).endedAt = ended ? today() : null;
    return state;
  }

  /** A meso with no source: empty days the user fills with exercises. opts: { name, microRirs, dayLabels } */
  function newBlankMeso(state, opts) {
    opts = opts || {};
    var micro = String(opts.microRirs || '32108');
    if (!/^[0-9]+$/.test(micro) || !RP.weekInfo(micro, 1)) throw new Error('bad RIR pattern ' + micro);
    var labels = (opts.dayLabels || []).map(function (s) { return String(s).trim(); }).filter(Boolean);
    if (!labels.length) throw new Error('at least one day');
    var meso = {
      id: newId(), name: String(opts.name || '').trim() || ('Meso ' + (state.mesos.length + 1)),
      microRirs: micro, daysPerWeek: labels.length, dayLabels: labels, createdAt: new Date().toISOString(),
      sourceMesoId: null, seedWeek: null, seedOffset: DEFAULT_SEED_OFFSET,
      plan: labels.map(function () { return []; }), days: {},
    };
    state.mesos.push(meso);
    state.currentMesoId = meso.id;
    return meso;
  }

  /** Completed sets of one exercise across all mesos, newest first, grouped by day. */
  function exerciseHistory(state, name) {
    var out = [];
    state.mesos.slice().reverse().forEach(function (m) {
      var keys = Object.keys(m.days).map(function (k) { var p = k.split('|'); return { w: +p[0], d: +p[1], k: k }; });
      keys.sort(function (a, b) { return b.w - a.w || b.d - a.d; });
      keys.forEach(function (x) {
        var day = m.days[x.k];
        var sets = [];
        day.exercises.forEach(function (e) {
          if (e.name !== name) return;
          e.sets.forEach(function (s) { if (s.status === 'complete') sets.push({ weight: s.weight, reps: s.reps }); });
        });
        if (sets.length) {
          out.push({ mesoId: m.id, mesoName: m.name, week: x.w, day: x.d, label: m.dayLabels[x.d - 1] || '',
            date: day.date, deload: isDeloadWeek(m, x.w), sets: sets });
        }
      });
    });
    return out;
  }

  // ------------------------------------------------------------------ import / export

  /** ISO timestamp -> local 'YYYY-MM-DD' (null when blank or invalid). */
  function localDate(s) {
    if (!s) return null;
    var d = new Date(s);
    if (isNaN(d.getTime())) return null;
    return today(d);
  }

  /** Minimal CSV parser (quoted fields, "" escapes). Returns rows as objects keyed by the header. */
  function parseCsv(text) {
    var rows = [];
    var row = [];
    var field = '';
    var q = false;
    text = String(text).replace(/\r\n?/g, '\n');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') q = false;
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    rows = rows.filter(function (r) { return r.length > 1 || r[0] !== ''; });
    var head = rows.shift() || [];
    return rows.map(function (r) {
      var o = {};
      head.forEach(function (h, j) { o[h] = r[j] == null ? '' : r[j]; });
      return o;
    });
  }

  /**
   * Build app state from RP's export (parsed JSON array) plus optional manual-log rows
   * (meso, week, day, exercise, setPos, weight, reps, status; 1-based). Only days with at least one
   * completed or skipped set are imported; later days are derived by the model like any untouched day.
   */
  function fromRpExport(raw, manualRows) {
    var state = emptyState();
    var mesos = raw.slice().sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); });
    var idOf = {};
    mesos.forEach(function (m) { idOf[m.id] = m.key || String(m.id); });
    var lastBw = null;
    mesos.forEach(function (m) {
      var meso = {
        id: idOf[m.id], name: m.name, microRirs: String(m.microRirs), daysPerWeek: m.days, dayLabels: [],
        createdAt: m.createdAt, sourceMesoId: m.sourceMesoId != null && idOf[m.sourceMesoId] ? idOf[m.sourceMesoId] : null,
        seedWeek: null, seedOffset: DEFAULT_SEED_OFFSET, plan: [], days: {}, endedAt: localDate(m.finishedAt),
      };
      (m.weeks || []).forEach(function (wk) {
        (wk.days || []).forEach(function (d) {
          var week = d.week + 1;
          var day = d.position + 1;
          if (!meso.dayLabels[day - 1]) meso.dayLabels[day - 1] = d.label || ('Day ' + day);
          var exercises = (d.exercises || []).slice().sort(function (a, b) { return a.position - b.position; }).map(function (e) {
            return {
              name: e.name, note: '',
              sets: (e.sets || []).slice().sort(function (a, b) { return a.position - b.position; }).map(function (s) {
                if (s.status === 'complete') return { status: 'complete', weight: s.weight, reps: s.reps, at: s.finishedAt };
                if (s.status === 'skipped') return { status: 'skipped', weight: null, reps: null };
                return { status: 'ready', weight: null, reps: null };
              }),
            };
          });
          exercises.forEach(function (e) { addToLibrary(state, e.name); });
          if (week === 1) meso.plan[day - 1] = exercises.map(function (e) { return { name: e.name, note: '' }; });
          var touched = exercises.some(function (e) { return e.sets.some(function (s) { return s.status !== 'ready'; }); });
          if (!touched) return;
          var stamps = [];
          exercises.forEach(function (e) { e.sets.forEach(function (s) { if (s.at) stamps.push(s.at); delete s.at; }); });
          stamps.sort();
          meso.days[dayKey(week, day)] = {
            bodyweight: d.bodyweight == null ? null : d.bodyweight,
            date: localDate(stamps[0]) || localDate(d.finishedAt), exercises: exercises,
          };
          if (d.bodyweight != null) lastBw = d.bodyweight;
        });
      });
      for (var i = 0; i < meso.daysPerWeek; i++) {
        if (!meso.plan[i]) meso.plan[i] = [];
        if (!meso.dayLabels[i]) meso.dayLabels[i] = 'Day ' + (i + 1);
      }
      state.mesos.push(meso);
    });
    (manualRows || []).forEach(function (r) {
      var meso = state.mesos.filter(function (m) { return m.name === r.meso; })[0];
      if (!meso) throw new Error('manual log: unknown meso ' + r.meso);
      var d = meso.days[dayKey(+r.week, +r.day)];
      if (!d) throw new Error('manual log: day not in export ' + r.week + '|' + r.day);
      var e = d.exercises.filter(function (x) { return x.name === r.exercise; })[0];
      if (!e) throw new Error('manual log: exercise not on that day ' + r.exercise);
      var pos = +r.setPos - 1;
      while (e.sets.length <= pos) e.sets.push({ status: 'ready', weight: null, reps: null });
      var st = r.status || 'complete';
      e.sets[pos] = st === 'complete' ? { status: 'complete', weight: num(r.weight), reps: num(r.reps) } : { status: st, weight: null, reps: null };
      var m = /(\d{4}-\d{2}-\d{2})/.exec(r.source || '');
      if (m && !d.date) d.date = m[1];
    });
    state.mesos.forEach(function (meso) {
      var src = meso.sourceMesoId ? getMeso(state, meso.sourceMesoId) : null;
      if (src) meso.seedWeek = recommendedSeedWeek(src);
    });
    state.bodyweight = lastBw;
    state.currentMesoId = state.mesos.length ? state.mesos[state.mesos.length - 1].id : null;
    return state;
  }

  /** Validate and upgrade a parsed backup. Throws on anything that is not app state. */
  function loadState(obj) {
    if (!obj || typeof obj !== 'object' || obj.schema !== SCHEMA || !Array.isArray(obj.mesos)) {
      throw new Error('Not an rp-clone backup (schema ' + (obj && obj.schema) + ').');
    }
    var s = clone(obj);
    if (!Array.isArray(s.library)) s.library = [];
    s.mesos.forEach(function (m) {
      if (!m.days) m.days = {};
      if (!m.plan) m.plan = [];
      m.plan.forEach(function (list) { list.forEach(function (e) { addToLibrary(s, e.name); }); });
    });
    if (!getMeso(s, s.currentMesoId)) s.currentMesoId = s.mesos.length ? s.mesos[s.mesos.length - 1].id : null;
    return s;
  }

  return {
    SCHEMA: SCHEMA, DEFAULT_SETS: DEFAULT_SETS, DEFAULT_SEED_OFFSET: DEFAULT_SEED_OFFSET,
    dayKey: dayKey, num: num, clone: clone, today: today, getMeso: getMeso, weekCount: weekCount,
    isDeloadWeek: isDeloadWeek, emptyState: emptyState, addToLibrary: addToLibrary,
    exerciseList: exerciseList, slotHistory: slotHistory, seedFor: seedFor, prescribe: prescribe, ensureDay: ensureDay,
    repsForWeight: repsForWeight, dayView: dayView, isDayFinished: isDayFinished, isDayStarted: isDayStarted,
    accumulationDone: accumulationDone, currentDay: currentDay, gridView: gridView,
    setWeight: setWeight, setReps: setReps, logSet: logSet, unlogSet: unlogSet, skipSet: skipSet, skipRest: skipRest,
    addSet: addSet, removeSet: removeSet, addExercise: addExercise, replaceExercise: replaceExercise,
    removeExercise: removeExercise, moveExercise: moveExercise, setNote: setNote, setBodyweight: setBodyweight,
    recommendedSeedWeek: recommendedSeedWeek, newMesoFrom: newMesoFrom, newBlankMeso: newBlankMeso, setEnded: setEnded, exerciseHistory: exerciseHistory,
    parseCsv: parseCsv, fromRpExport: fromRpExport, loadState: loadState,
  };
})(typeof RP !== 'undefined' ? RP : require('../model/progression.js'));

if (typeof module !== 'undefined') module.exports = APP;
