// UI for the rp-clone PWA. All logic lives in core.js (global APP); this file renders views, wires
// events and persists state (localStorage in a browser, files via the native bridge in the iOS shell).
'use strict';
(function () {
  var KEY = 'rpclone.state.v1';
  var META = 'rpclone.meta.v1';
  // Inside the iOS shell (ios/), storage and export go through the native bridge; in a browser, localStorage.
  var NATIVE = window.LiftNative || null;
  var store = NATIVE
    ? { get: function (k) { return NATIVE.get(k); }, set: function (k, v) { NATIVE.set(k, v); } }
    : { get: function (k) { return localStorage.getItem(k); }, set: function (k, v) { localStorage.setItem(k, v); } };
  var state = load();
  var undoStack = [];
  var view = document.getElementById('view');
  var sheetEl = document.getElementById('sheet');
  var toastEl = document.getElementById('toast');
  var toastTimer = null;

  // ------------------------------------------------------------------ storage

  function load() {
    try {
      var raw = store.get(KEY);
      return raw ? APP.loadState(JSON.parse(raw)) : APP.emptyState();
    } catch (e) {
      console.error(e);
      return APP.emptyState();
    }
  }

  function meta() {
    try { return JSON.parse(store.get(META)) || {}; } catch (e) { return {}; }
  }

  function setMeta(k, v) { var m = meta(); m[k] = v; store.set(META, JSON.stringify(m)); }

  function save() { store.set(KEY, JSON.stringify(state)); }

  /** Run a state change with undo, save and re-render. fn returns an error string to abort. */
  function act(fn, opts) {
    var before = JSON.stringify(state);
    var err;
    try { err = fn(); } catch (e) { err = e.message; }
    if (typeof err === 'string') {
      state = APP.loadState(JSON.parse(before));
      toast(err);
      return false;
    }
    if (JSON.stringify(state) !== before) {
      undoStack.push(before);
      if (undoStack.length > 30) undoStack.shift();
      save();
    }
    if (opts && opts.undoToast) toast(opts.undoToast, true);
    render();
    return true;
  }

  function undo() {
    if (!undoStack.length) return toast('Nothing to undo.');
    state = APP.loadState(JSON.parse(undoStack.pop()));
    save();
    render();
    toast('Undone.');
  }

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  // ------------------------------------------------------------------ helpers

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmt(n) { return n == null ? '' : String(Math.round(n * 100) / 100); }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /** 'YYYY-MM-DD' -> 'Dec 5, 2026' */
  function longDate(s) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return p ? MONTHS[+p[2] - 1] + ' ' + +p[3] + ', ' + p[1] : '';
  }

  // Line icons (24x24, stroke = currentColor).
  function svg(body, extra) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"' +
      (extra || '') + ' aria-hidden="true">' + body + '</svg>';
  }
  var DOTS = '<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>' +
    '<circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>';
  var ICON = {
    kebab: svg(DOTS),
    history: svg('<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4.5h4.5"/><path d="M12 7.5V12l3 2"/>'),
    calendar: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M8.5 13h2M13.5 13h2M8.5 16.5h2" stroke-width="1.8"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', ' stroke-width="3"'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    back: svg('<path d="M15 5l-7 7 7 7"/>'),
    up: svg('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>', ' stroke-width="1.6"'),
    flat: svg('<path d="M3 12h16"/><path d="M15 8l4 4-4 4"/>', ' stroke-width="1.6"'),
    down: svg('<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>', ' stroke-width="1.6"'),
  };
  var TREND_ICON = { increase: ICON.up, maintain: ICON.flat, decrease: ICON.down };

  function toast(msg, withUndo) {
    toastEl.innerHTML = '<span>' + esc(msg) + '</span>' + (withUndo ? '<button data-act="undo">Undo</button>' : '');
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, withUndo ? 5000 : 2500);
  }

  toastEl.addEventListener('click', function (e) {
    if (e.target.closest('[data-act="undo"]')) { toastEl.hidden = true; undo(); }
  });

  function currentMeso() { return state.currentMesoId ? APP.getMeso(state, state.currentMesoId) : null; }

  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    var p = h.split('/').map(decodeURIComponent);
    return { name: p[0] || 'today', args: p.slice(1) };
  }

  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  // ------------------------------------------------------------------ sheet (menus, prompts, pickers)

  function closeSheet() { sheetEl.hidden = true; sheetEl.innerHTML = ''; }

  sheetEl.addEventListener('click', function (e) { if (e.target === sheetEl) closeSheet(); });

  /** items: [{label, fn, danger, disabled}] */
  function menu(title, items) {
    sheetEl.innerHTML = '<div class="sheet">' + (title ? '<h3>' + esc(title) + '</h3>' : '') +
      items.map(function (it, i) {
        return '<button class="opt' + (it.danger ? ' danger' : '') + '" data-i="' + i + '"' + (it.disabled ? ' disabled' : '') + '>' + esc(it.label) + '</button>';
      }).join('') + '<button class="opt cancel" data-i="cancel">Cancel</button></div>';
    sheetEl.hidden = false;
    sheetEl.querySelector('.sheet').onclick = function (e) {
      var b = e.target.closest('.opt');
      if (!b) return;
      closeSheet();
      if (b.dataset.i !== 'cancel') items[+b.dataset.i].fn();
    };
  }

  function confirmSheet(title, label, fn) {
    menu(title, [{ label: label, danger: true, fn: fn }]);
  }

  function prompt(title, value, fn, opts) {
    opts = opts || {};
    sheetEl.innerHTML = '<div class="sheet"><h3>' + esc(title) + '</h3><input id="sheetIn" value="' + esc(value) + '"' +
      (opts.numeric ? ' inputmode="decimal"' : '') + ' placeholder="' + esc(opts.placeholder || '') + '">' +
      '<div class="actions"><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="ok">Save</button></div></div>';
    sheetEl.hidden = false;
    var input = document.getElementById('sheetIn');
    input.focus();
    input.select();
    var done = function (ok) { var v = input.value; closeSheet(); if (ok) fn(v); };
    input.onkeydown = function (e) { if (e.key === 'Enter') done(true); };
    sheetEl.querySelector('.actions').onclick = function (e) {
      var b = e.target.closest('[data-a]');
      if (b) done(b.dataset.a === 'ok');
    };
  }

  /** Exercise picker: search the library, or add a new name. */
  function pickExercise(title, fn) {
    sheetEl.innerHTML = '<div class="sheet"><h3>' + esc(title) + '</h3><input id="pickIn" placeholder="Search or type a new exercise" autocomplete="off">' +
      '<div class="picklist" id="pickList"></div><div class="actions"><button class="btn" data-a="cancel">Cancel</button></div></div>';
    sheetEl.hidden = false;
    var input = document.getElementById('pickIn');
    var list = document.getElementById('pickList');
    var draw = function () {
      var q = input.value.trim().toLowerCase();
      var names = state.library.filter(function (n) { return !q || n.toLowerCase().indexOf(q) >= 0; });
      var exact = state.library.some(function (n) { return n.toLowerCase() === q; });
      list.innerHTML = (q && !exact ? '<button class="opt" data-name="' + esc(input.value.trim()) + '">+ Add “' + esc(input.value.trim()) + '”</button>' : '') +
        names.map(function (n) { return '<button class="opt" data-name="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') ||
        '<div class="opt muted">No exercises yet. Type a name.</div>';
    };
    input.oninput = draw;
    draw();
    input.focus();
    sheetEl.querySelector('.sheet').onclick = function (e) {
      var b = e.target.closest('[data-name]');
      if (b) { closeSheet(); fn(b.dataset.name); return; }
      if (e.target.closest('[data-a="cancel"]')) closeSheet();
    };
  }

  /** Exercise history: every logged day, newest first, grouped by meso; one row per weight within a day. */
  function showHistory(name) {
    var rows = APP.exerciseHistory(state, name);
    var h = '<div class="sheet tall"><div class="sheethead"><div class="grow"><h1>Exercise history</h1><div class="sub">' + esc(name) + '</div></div>' +
      '<button class="icon" data-a="close" aria-label="Close">' + ICON.close + '</button></div>';
    if (!rows.length) h += '<div class="empty">No logged sets yet.</div>';
    var last = null;
    rows.forEach(function (r) {
      if (r.mesoId !== last) {
        if (last) h += '</div>';
        var m = APP.getMeso(state, r.mesoId);
        h += '<div class="hgroup"><h2>' + esc(r.mesoName) + ' - ' + APP.weekCount(m) + ' weeks</h2>';
        last = r.mesoId;
      }
      var groups = [];
      r.sets.forEach(function (s) {
        var g = groups[groups.length - 1];
        if (g && g.w === s.weight) g.reps.push(s.reps); else groups.push({ w: s.weight, reps: [s.reps] });
      });
      groups.forEach(function (g) {
        h += '<a class="hrow' + (r.deload ? ' deload' : '') + '" href="#/d/' + encodeURIComponent(r.mesoId) + '/' + r.week + '/' + r.day + '">' +
          '<div class="sets">' + fmt(g.w) + ' <small>lb</small> × ' + g.reps.join(', ') + (r.deload ? '<span class="tag">DELOAD</span>' : '') + '</div>' +
          '<div class="when">Week <b>' + r.week + '</b> - Day <b>' + r.day + '</b>' + (r.date ? '<div class="date">' + longDate(r.date) + '</div>' : '') + '</div></a>';
      });
    });
    if (last) h += '</div>';
    sheetEl.innerHTML = h + '</div>';
    sheetEl.hidden = false;
    sheetEl.querySelector('.sheet').onclick = function (e) {
      if (e.target.closest('[data-a="close"]')) closeSheet();
      else if (e.target.closest('.hrow')) closeSheet(); // the link navigates to that day
    };
  }

  // ------------------------------------------------------------------ rendering

  // Rendering is deferred until no pointer is down, so a tap that blurs a field (firing its change and a
  // re-render) still lands on the element it started on. Focus is restored by data-key.
  var renderQueued = false;
  var pointerDown = false;
  document.addEventListener('pointerdown', function () { pointerDown = true; }, true);
  var pointerUp = function () {
    pointerDown = false;
    if (renderQueued) setTimeout(doRender, 60);
  };
  document.addEventListener('pointerup', pointerUp, true);
  document.addEventListener('pointercancel', pointerUp, true);

  function render() {
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(doRender, 0);
  }

  function doRender() {
    if (!renderQueued || pointerDown) return;
    {
      renderQueued = false;
      var active = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
      var scroll = window.scrollY;
      var r = route();
      document.querySelectorAll('#tabs a').forEach(function (a) {
        a.classList.toggle('on', a.dataset.tab === (r.name === 'd' ? 'today' : r.name === 'new' ? 'plan' : r.name));
      });
      var html;
      if (r.name === 'today' || r.name === '') html = renderToday();
      else if (r.name === 'd') html = renderDay(r.args[0], +r.args[1], +r.args[2]);
      else if (r.name === 'plan') html = renderPlan();
      else if (r.name === 'new') html = renderNew(r.args[0]);
      else if (r.name === 'settings') html = renderSettings();
      else html = renderToday();
      view.innerHTML = html;
      window.scrollTo(0, scroll);
      if (active) {
        var el = view.querySelector('[data-key="' + active + '"]');
        if (el) { el.focus(); if (el.select) el.select(); }
      }
    }
  }

  function renderToday() {
    var m = currentMeso();
    if (!m) {
      return '<div class="empty"><h1>No training data yet</h1><p>Import a backup in Settings, or start a new meso.</p>' +
        '<a class="btn primary" href="#/settings">Import backup</a> <a class="btn" href="#/new/">New meso</a></div>';
    }
    var cur = APP.currentDay(m);
    if (!cur) {
      return '<div class="empty"><h1>' + esc(m.name) + ' is complete</h1><p>Start the next meso from it.</p>' +
        '<a class="btn primary" href="#/new/' + encodeURIComponent(m.id) + '">New meso from ' + esc(m.name) + '</a></div>';
    }
    return renderDay(m.id, cur.week, cur.day);
  }

  var calOpen = false; // the week/day dropdown on the day screen (UI state only)

  function topBar(inner) { return '<div class="top"><div class="bar">' + inner + '</div></div>'; }

  function renderDay(mesoId, week, day) {
    var m = APP.getMeso(state, mesoId);
    if (!m || !(week >= 1 && week <= APP.weekCount(m) && day >= 1 && day <= m.daysPerWeek)) return '<div class="empty">Day not found.</div>';
    var v = APP.dayView(state, mesoId, week, day);
    var nextSet = null;
    v.exercises.forEach(function (e) { e.sets.forEach(function (s) { if (!nextSet && s.status === 'ready') nextSet = e.index + ':' + s.index; }); });
    var pct = v.counts.total ? Math.round(100 * v.counts.done / v.counts.total) : 0;
    var h = '<div class="top" data-meso="' + esc(mesoId) + '" data-week="' + week + '" data-day="' + day + '"><div class="bar">' +
      '<div class="grow"><h1>Week ' + week + ' <span class="dimpart">Day ' + day + '</span></h1><div class="sub">' + esc(v.label) + ' • ' + esc(v.mesoName) +
      ' • ' + (v.isDeload ? 'Deload' : v.rir + ' RIR') + '</div></div>' +
      (v.finished ? '<span class="donemark" title="' + esc(v.date ? 'Done ' + longDate(v.date) : 'Done') + '">' + ICON.check + '</span>' : '') +
      '<button class="icon' + (calOpen ? ' on' : '') + '" data-act="cal" aria-label="Weeks and days">' + ICON.calendar + '</button>' +
      '<button class="icon" data-act="daymenu" aria-label="Workout menu">' + ICON.kebab + '</button></div>' +
      '<div class="progress"><div style="width:' + pct + '%"></div></div></div>';
    if (calOpen) h += renderCal(m, week, day);
    if (v.isDeload && !v.accumulationDone) h += '<div class="banner">Some accumulation days are not finished yet. Finish or skip them before the deload.</div>';
    v.exercises.forEach(function (e) {
      h += '<section class="ex" data-ex="' + e.index + '"><div class="exhead"><button class="exname" data-act="history">' + esc(e.name).replace(/-/g, '\u2011') + '</button>' +
        '<button class="icon" data-act="history" aria-label="History">' + ICON.history + '</button>' +
        '<button class="icon" data-act="exmenu" aria-label="Exercise menu">' + ICON.kebab + '</button></div>';
      h += '<div class="exsub">' + (e.bodyweight
        ? 'Bodyweight @ <button data-act="bodyweight">' + (v.bodyweight != null ? fmt(v.bodyweight) + ' lb' : 'set') + '</button>'
        : esc(equipLabel(e.name))) + (e.mode === 'none' && e.sets.length ? ' • no target yet: pick a weight' : '') + '</div>';
      if (e.note) h += '<div class="note">' + esc(e.note) + '</div>';
      if (!e.sets.length) {
        h += '<div class="nosets">No sets. <button data-act="addset">Add a set</button></div></section>';
        return;
      }
      h += '<div class="colheads"><span></span><span>WEIGHT</span><span>REPS</span><span></span><span>LOG</span></div>';
      e.sets.forEach(function (s) {
        var key = e.index + ':' + s.index;
        var skipped = s.status === 'skipped';
        var wVal = s.status === 'ready' ? (s.weight != null ? s.weight : s.target.weight) : s.weight;
        var range = s.status === 'ready' && s.target.min != null && s.target.max != null && s.target.min !== s.target.max ? fmt(s.target.min) + '–' + fmt(s.target.max) : '';
        h += '<div class="row' + (skipped ? ' skipped' : s.status === 'complete' ? ' logged' : '') + '">' +
          '<button class="setmenu" data-act="setmenu" data-set="' + s.index + '" aria-label="Set menu">' + ICON.kebab + '</button>' +
          '<div class="cell"><input class="field" data-key="w' + key + '" data-field="weight" data-set="' + s.index + '" inputmode="decimal" autocomplete="off" value="' +
          esc(fmt(wVal)) + '" placeholder="lb"' + (skipped ? ' disabled' : '') + '>' + (range ? '<span class="range">' + range + '</span>' : '') + '</div>' +
          '<div class="cell"><input class="field" data-key="r' + key + '" data-field="reps" data-set="' + s.index + '" inputmode="numeric" autocomplete="off" value="' +
          esc(fmt(s.reps)) + '" placeholder="' + esc(skipped ? 'skipped' : s.placeholder) + '"' + (skipped ? ' disabled' : '') + '></div>' +
          '<span class="trend">' + (s.trend ? TREND_ICON[s.trend] : '') + '</span>' +
          '<button class="log ' + s.status + (key === nextSet ? ' next' : '') + '" data-act="log" data-set="' + s.index + '" aria-label="Log set"><span class="box">' +
          (s.status === 'complete' ? ICON.check : '') + '</span></button></div>';
      });
      h += '</section>';
    });
    h += '<button class="addex" data-act="addex">+ Add exercise</button>';
    return h;
  }

  /** Weeks x days dropdown: done / started / current (next to do) / here (this screen). */
  function renderCal(m, week, day) {
    var g = APP.gridView(m);
    var cols = 'style="grid-template-columns:repeat(' + g.weeks.length + ',1fr)"';
    var h = '<div class="cal"><h2>Weeks</h2><div class="cols" ' + cols + '>' + g.weeks.map(function (w) {
      return '<div class="wk">' + (w.isDeload ? 'DL' : w.week) + '<small>' + (w.isDeload ? 'deload' : w.rir + ' RIR') + '</small></div>';
    }).join('') + '</div><div class="cols days" ' + cols + '>';
    for (var d = 0; d < m.daysPerWeek; d++) {
      g.weeks.forEach(function (w) {
        var c = w.days[d];
        var cls = c.status.split(' ').concat(w.week === week && c.day === day ? ['here'] : []).join(' ');
        h += '<a class="' + cls + '" style="grid-row:' + (d + 1) + '" href="#/d/' + encodeURIComponent(m.id) + '/' + w.week + '/' + c.day + '">' +
          esc((m.dayLabels[d] || 'D' + (d + 1)).slice(0, 3)) + '</a>';
      });
    }
    return h + '</div></div>';
  }

  // Label only: the model files pulldowns under 'machine' for load increments; they are cable exercises.
  function equipLabel(name) {
    var e = /pulldown/i.test(name) ? 'cable' : RP.equipmentFromName(name);
    return e.charAt(0).toUpperCase() + e.slice(1);
  }

  function renderPlan() {
    var h = topBar('<div class="grow"><h1 style="text-transform:none;font-size:26px">Mesocycles</h1></div>' +
      '<button class="icon" data-act="newmenu" aria-label="New meso">' + ICON.plus + '</button>');
    if (!state.mesos.length) return h + '<div class="empty">No mesocycles yet.<br><br><a class="btn primary" href="#/new/">New meso</a></div>';
    h += '<div class="list" style="margin-top:8px">' + state.mesos.slice().reverse().map(function (x) {
      var cur = APP.currentDay(x);
      var to = cur || { week: APP.weekCount(x), day: x.daysPerWeek };
      var status = x.id === state.currentMesoId ? '<span class="badge">Current</span>'
        : (x.endedAt || !cur) ? '<span class="donemark" title="' + esc(x.endedAt ? 'Ended ' + longDate(x.endedAt) : 'Complete') + '">' + ICON.check + '</span>' : '';
      return '<div class="item"><a class="grow" href="#/d/' + encodeURIComponent(x.id) + '/' + to.week + '/' + to.day + '"><div class="title">' + esc(x.name) + '</div>' +
        '<div class="sub caps"><b>' + APP.weekCount(x) + '</b> weeks - <b>' + x.daysPerWeek + '</b> days/week</div></a>' + status +
        '<button class="icon" data-act="mesomenu" data-meso="' + esc(x.id) + '" aria-label="Meso menu">' + ICON.kebab + '</button></div>';
    }).join('') + '</div>';
    return h;
  }

  var newForm = null; // { source, seedWeek, name, microRirs, days }

  function renderNew(sourceId) {
    var src = sourceId ? APP.getMeso(state, sourceId) : null;
    if (!newForm || newForm.source !== (src ? src.id : null)) {
      newForm = src
        ? { source: src.id, seedWeek: APP.recommendedSeedWeek(src), name: 'Meso ' + (state.mesos.length + 1), microRirs: src.microRirs }
        : { source: null, name: 'Meso ' + (state.mesos.length + 1), microRirs: '32108', days: 'Monday, Tuesday, Thursday, Friday' };
    }
    var f = newForm;
    var h = topBar('<button class="icon back" data-act="back" aria-label="Back">' + ICON.back + '</button><div class="grow"><h1>New meso</h1><div class="sub">' +
      (src ? 'From ' + esc(src.name) : 'Blank') + '</div></div>') + '<div class="form">';
    h += '<label>Name</label><input data-nf="name" value="' + esc(f.name) + '">';
    h += '<label>RIR per week (8 = deload)</label><input data-nf="microRirs" inputmode="numeric" value="' + esc(f.microRirs) + '">';
    if (src) {
      var rec = APP.recommendedSeedWeek(src);
      h += '<label>Source week (weights carry over, reps −' + APP.DEFAULT_SEED_OFFSET + ')</label><div class="seg">';
      for (var w = 1; w <= APP.weekCount(src); w++) {
        if (APP.isDeloadWeek(src, w)) continue;
        h += '<button data-act="seedweek" data-w="' + w + '" class="' + (w === f.seedWeek ? 'on' : '') + '">Wk ' + w + (w === rec ? ' ★' : '') + '</button>';
      }
      h += '</div><div class="muted" style="margin:6px 2px">★ last finished hard week. Exercises not done that week fall back to the latest week they were. Week 1 gets ' + APP.DEFAULT_SETS + ' sets each.</div>';
      h += '<h2>Exercises</h2>';
      for (var d = 1; d <= src.daysPerWeek; d++) {
        h += '<div class="list" style="margin:0 calc(-1 * var(--pad)) 8px"><div class="item"><div class="grow"><b>' + esc(src.dayLabels[d - 1]) + '</b><div class="sub">' +
          APP.exerciseList(src, f.seedWeek, d).map(function (e) { return esc(e.name); }).join(' • ') + '</div></div></div></div>';
      }
    } else {
      h += '<label>Days (comma-separated)</label><input data-nf="days" value="' + esc(f.days) + '">';
      h += '<div class="muted" style="margin:6px 2px">Add exercises on each day of week 1; later weeks copy them.</div>';
    }
    h += '<button class="btn primary block" data-act="createmeso">Create</button></div>';
    return h;
  }

  function renderSettings() {
    var md = meta();
    var h = topBar('<div class="grow"><h1 style="text-transform:none;font-size:26px">Settings</h1></div>');
    h += '<h2>Backup</h2><div class="list"><div class="item"><div class="grow">Export backup<div class="sub">' +
      (md.lastExport ? 'Last export ' + esc(md.lastExport) : 'Never exported') + '. ' +
      (NATIVE ? 'Saved continuously to ' + esc(NATIVE.where) + '.' : 'Data lives only on this device.') + '</div></div>' +
      '<button class="btn" data-act="export">Export</button></div>' +
      '<div class="item"><div class="grow">Import backup<div class="sub">Replaces everything on this device.</div></div>' +
      '<label class="btn">Import<input type="file" accept=".json,application/json" data-act="import" hidden></label></div></div>';
    h += '<h2>Exercise library</h2><div class="list">' +
      '<div class="item"><input id="libIn" class="textin" placeholder="New exercise name" style="flex:1">' +
      '<button class="btn" data-act="libadd">Add</button></div>' +
      state.library.map(function (n) {
        return '<div class="item"><button class="grow" style="text-align:left" data-act="libhist" data-name="' + esc(n) + '">' + esc(n) + '</button>' +
          '<button class="icon" style="color:var(--dim)" data-act="librm" data-name="' + esc(n) + '" aria-label="Remove">' + ICON.close + '</button></div>';
      }).join('') + '</div>';
    h += '<p class="muted page">Targets follow the progression model in this repo (one step harder per week ≈ +1 rep ≈ −1 RIR ≈ +2.5% load). ' +
      'Undo: the workout menu or the toast after a change.</p>';
    return h;
  }

  // ------------------------------------------------------------------ events

  function dayRef(el) {
    var head = view.querySelector('.top[data-meso]');
    var ex = el.closest('[data-ex]');
    return {
      mesoId: head.dataset.meso, week: +head.dataset.week, day: +head.dataset.day,
      ex: ex ? +ex.dataset.ex : null, set: el.dataset.set != null ? +el.dataset.set : null,
    };
  }

  view.addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset.field) {
      var ref = dayRef(t);
      var v = t.value.trim();
      if (v !== '' && APP.num(v) == null) { toast('Numbers only.'); render(); return; }
      act(function () {
        if (t.dataset.field === 'weight') APP.setWeight(state, ref, v);
        else APP.setReps(state, ref, v);
      });
    } else if (t.dataset.nf) {
      newForm[t.dataset.nf] = t.value;
    } else if (t.dataset.act === 'import') {
      var file = t.files && t.files[0];
      if (!file) return;
      file.text().then(function (text) {
        var next;
        try { next = APP.loadState(JSON.parse(text)); } catch (err) { toast(err.message || 'Could not read that file.'); return; }
        confirmSheet('Replace all data on this device with ' + next.mesos.length + ' mesos from ' + file.name + '?', 'Replace', function () {
          act(function () { state = next; }, { undoToast: 'Imported.' });
          go('#/');
        });
      });
    }
  });

  view.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.classList.contains('field')) e.target.blur();
  });

  view.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b || b.tagName === 'INPUT') return;
    // Commit a field still being edited (iOS keeps focus in the input when a button is tapped).
    var f = document.activeElement;
    if (f && f.classList && f.classList.contains('field') && view.contains(f)) f.blur();
    var a = b.dataset.act;
    var ref = view.querySelector('.top[data-meso]') ? dayRef(b) : null;
    switch (a) {
      case 'log': return onLog(ref);
      case 'setmenu': return setMenu(ref);
      case 'exmenu': return exMenu(ref);
      case 'daymenu': return dayMenu(ref);
      case 'addset': return act(function () { APP.addSet(state, ref); });
      case 'addex': return pickExercise('Add exercise', function (n) { act(function () { return APP.addExercise(state, ref.mesoId, ref.week, ref.day, n); }); });
      case 'history': return showHistory(APP.dayView(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex].name);
      case 'libhist': return showHistory(b.dataset.name);
      case 'cal': calOpen = !calOpen; return render();
      case 'newmenu': return menu('New meso', [
        { label: 'From ' + (currentMeso() ? currentMeso().name : 'current meso'), disabled: !currentMeso(), fn: function () { go('#/new/' + encodeURIComponent(state.currentMesoId)); } },
        { label: 'Blank', fn: function () { go('#/new/'); } },
      ]);
      case 'bodyweight': return editBodyweight(ref);
      case 'back': return history.length > 1 ? history.back() : go('#/plan');
      case 'mesomenu': return mesoMenu(b.dataset.meso);
      case 'seedweek': newForm.seedWeek = +b.dataset.w; return render();
      case 'createmeso': return createMeso();
      case 'export': return exportBackup();
      case 'libadd': {
        var input = document.getElementById('libIn');
        var n = input.value.trim();
        if (!n) return toast('Type a name first.');
        return act(function () { APP.addToLibrary(state, n); });
      }
      case 'librm': return confirmSheet('Remove “' + b.dataset.name + '” from the library? History is kept.', 'Remove', function () {
        act(function () { state.library = state.library.filter(function (x) { return x !== b.dataset.name; }); });
      });
    }
  });

  function editBodyweight(ref) {
    prompt('Bodyweight (lb)', fmt(APP.dayView(state, ref.mesoId, ref.week, ref.day).bodyweight), function (v) {
      if (v.trim() !== '' && APP.num(v) == null) return toast('Numbers only.');
      act(function () { APP.setBodyweight(state, ref.mesoId, ref.week, ref.day, v); });
    }, { numeric: true });
  }

  function onLog(ref) {
    var s = APP.dayView(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex].sets[ref.set];
    if (s.status === 'ready') act(function () { return APP.logSet(state, ref); });
    else act(function () { APP.unlogSet(state, ref); });
  }

  function setMenu(ref) {
    var s = APP.dayView(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex].sets[ref.set];
    menu('Set ' + (ref.set + 1), [
      { label: 'Add set below', fn: function () { act(function () { APP.addSet(state, ref); }); } },
      s.status === 'skipped'
        ? { label: 'Unskip set', fn: function () { act(function () { APP.unlogSet(state, ref); }); } }
        : { label: 'Skip set', disabled: s.status !== 'ready', fn: function () { act(function () { APP.skipSet(state, ref); }); } },
      { label: 'Delete set', danger: true, fn: function () { act(function () { APP.removeSet(state, ref); }, { undoToast: 'Set deleted.' }); } },
    ]);
  }

  function exMenu(ref) {
    var e = APP.dayView(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex];
    var logged = e.sets.some(function (s) { return s.status === 'complete'; });
    menu(e.name, [
      { label: e.note ? 'Edit note' : 'Add note', fn: function () { prompt('Note (shows on this exercise from now on)', e.note, function (v) { act(function () { APP.setNote(state, ref, v); }); }); } },
      { label: 'History', fn: function () { showHistory(e.name); } },
      { label: 'Add set', fn: function () { act(function () { APP.addSet(state, { mesoId: ref.mesoId, week: ref.week, day: ref.day, ex: ref.ex, set: null }); }); } },
      { label: 'Skip remaining sets', fn: function () { act(function () { APP.skipRest(state, ref); }); } },
      { label: 'Replace exercise', disabled: logged, fn: function () { pickExercise('Replace ' + e.name, function (n) { act(function () { return APP.replaceExercise(state, ref, n); }); }); } },
      { label: 'Move up', disabled: ref.ex === 0, fn: function () { act(function () { APP.moveExercise(state, ref, -1); }); } },
      { label: 'Move down', fn: function () { act(function () { APP.moveExercise(state, ref, 1); }); } },
      { label: 'Remove exercise', danger: true, fn: function () { act(function () { APP.removeExercise(state, ref); }, { undoToast: 'Exercise removed.' }); } },
    ]);
  }

  function dayMenu(ref) {
    menu('Week ' + ref.week + ' · Day ' + ref.day, [
      { label: 'Undo last change', disabled: !undoStack.length, fn: undo },
      { label: calOpen ? 'Hide weeks' : 'Show weeks', fn: function () { calOpen = !calOpen; render(); } },
      { label: 'Bodyweight', fn: function () { editBodyweight(ref); } },
      { label: 'Add exercise', fn: function () { view.querySelector('[data-act="addex"]').click(); } },
      { label: 'Finish day (skip remaining sets)', fn: function () { act(function () { APP.skipRest(state, { mesoId: ref.mesoId, week: ref.week, day: ref.day }); }, { undoToast: 'Day finished.' }); } },
    ]);
  }

  function mesoMenu(id) {
    var m = APP.getMeso(state, id);
    menu(m.name, [
      { label: 'Make current', disabled: id === state.currentMesoId, fn: function () { act(function () { state.currentMesoId = id; }); } },
      { label: 'Rename', fn: function () { prompt('Name', m.name, function (v) { if (v.trim()) act(function () { m.name = v.trim(); }); }); } },
      { label: 'New meso from this', fn: function () { go('#/new/' + encodeURIComponent(id)); } },
      m.endedAt
        ? { label: 'Reopen meso', fn: function () { act(function () { APP.setEnded(state, id, false); }); } }
        : { label: 'End meso', fn: function () { act(function () { APP.setEnded(state, id, true); }); } },
      { label: 'Delete meso', danger: true, fn: function () {
        confirmSheet('Delete ' + m.name + ' and all its logged sets?', 'Delete', function () {
          act(function () {
            state.mesos = state.mesos.filter(function (x) { return x.id !== id; });
            if (state.currentMesoId === id) state.currentMesoId = state.mesos.length ? state.mesos[state.mesos.length - 1].id : null;
          }, { undoToast: 'Meso deleted.' });
          go('#/plan');
        });
      } },
    ]);
  }

  function createMeso() {
    var f = newForm;
    var ok = act(function () {
      if (f.source) APP.newMesoFrom(state, f.source, { name: f.name, seedWeek: f.seedWeek, microRirs: f.microRirs });
      else APP.newBlankMeso(state, { name: f.name, microRirs: f.microRirs, dayLabels: String(f.days).split(',') });
    });
    if (ok) { newForm = null; go('#/'); }
  }

  function exportBackup() {
    var json = JSON.stringify(state, null, 1);
    var name = 'rp-clone-backup-' + APP.today() + '.json';
    var file = typeof File !== 'undefined' ? new File([json], name, { type: 'application/json' }) : null;
    var mark = function () { setMeta('lastExport', APP.today()); render(); };
    if (NATIVE) { NATIVE.exportFile(name, json); mark(); return; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).then(mark).catch(function () {});
      return;
    }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    mark();
  }

  window.addEventListener('hashchange', function () { closeSheet(); calOpen = false; window.scrollTo(0, 0); render(); });
  render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
