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
      }).join('') + '<button class="opt" data-i="cancel" style="color:var(--dim)">Cancel</button></div>';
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
      '<div class="picklist list" id="pickList"></div><div class="actions"><button class="btn" data-a="cancel">Cancel</button></div></div>';
    sheetEl.hidden = false;
    var input = document.getElementById('pickIn');
    var list = document.getElementById('pickList');
    var draw = function () {
      var q = input.value.trim().toLowerCase();
      var names = state.library.filter(function (n) { return !q || n.toLowerCase().indexOf(q) >= 0; });
      var exact = state.library.some(function (n) { return n.toLowerCase() === q; });
      list.innerHTML = (q && !exact ? '<button class="opt item" data-name="' + esc(input.value.trim()) + '">+ Add “' + esc(input.value.trim()) + '”</button>' : '') +
        names.map(function (n) { return '<button class="opt item" data-name="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') ||
        '<div class="item muted">No exercises yet. Type a name.</div>';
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
        a.classList.toggle('on', a.dataset.tab === (r.name === 'd' ? 'today' : r.name === 'h' || r.name === 'new' ? 'plan' : r.name));
      });
      var html;
      if (r.name === 'today' || r.name === '') html = renderToday();
      else if (r.name === 'd') html = renderDay(r.args[0], +r.args[1], +r.args[2]);
      else if (r.name === 'plan') html = renderPlan(r.args[0]);
      else if (r.name === 'h') html = renderHistory(r.args[0]);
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

  var TREND = { increase: '↑', maintain: '→', decrease: '↓' };

  function renderDay(mesoId, week, day) {
    var m = APP.getMeso(state, mesoId);
    if (!m || !(week >= 1 && week <= APP.weekCount(m) && day >= 1 && day <= m.daysPerWeek)) return '<div class="empty">Day not found.</div>';
    var v = APP.dayView(state, mesoId, week, day);
    var prev = day > 1 ? [week, day - 1] : week > 1 ? [week - 1, m.daysPerWeek] : null;
    var next = day < m.daysPerWeek ? [week, day + 1] : week < v.weeks ? [week + 1, 1] : null;
    var link = function (p) { return p ? '#/d/' + encodeURIComponent(mesoId) + '/' + p[0] + '/' + p[1] : ''; };
    var nextSet = null;
    v.exercises.forEach(function (e) { e.sets.forEach(function (s) { if (!nextSet && s.status === 'ready') nextSet = e.index + ':' + s.index; }); });
    var h = '<div class="head" data-meso="' + esc(mesoId) + '" data-week="' + week + '" data-day="' + day + '">' +
      '<a class="iconbtn" ' + (prev ? 'href="' + link(prev) + '"' : 'disabled') + ' aria-label="Previous day">‹</a>' +
      '<div class="grow"><h1>Week ' + week + ' · Day ' + day + '</h1><div class="sub">' + esc(v.label) + ' · ' + esc(v.mesoName) + ' · ' +
      (v.isDeload ? '<span class="chip deload">Deload</span>' : '<span class="chip">RIR ' + v.rir + '</span>') +
      (v.finished ? ' <span class="chip ok">Done' + (v.date ? ' ' + esc(v.date) : '') + '</span>' : '') + '</div></div>' +
      '<a class="iconbtn" ' + (next ? 'href="' + link(next) + '"' : 'disabled') + ' aria-label="Next day">›</a>' +
      '<button class="iconbtn" data-act="daymenu" aria-label="Day menu">⋯</button></div>';
    if (v.isDeload && !v.accumulationDone) h += '<div class="banner">Some accumulation days are not finished yet. Finish or skip them before the deload.</div>';
    h += '<div class="bwline">Bodyweight: <button data-act="bodyweight">' + (v.bodyweight != null ? fmt(v.bodyweight) + ' lb' : 'set') + '</button>' +
      ' · ' + v.counts.done + '/' + v.counts.total + ' sets done</div>';
    v.exercises.forEach(function (e) {
      h += '<section class="ex" data-ex="' + e.index + '"><div class="exhead"><button class="exname" data-act="history">' + esc(e.name) +
        '<span class="eq">' + esc(e.bodyweight ? 'Bodyweight' : equipLabel(e.name)) + (e.mode === 'none' && e.sets.length ? ' · no target yet: pick a weight' : '') + '</span></button>' +
        '<button class="iconbtn" data-act="exmenu" aria-label="Exercise menu">⋮</button></div>';
      if (e.note) h += '<div class="note">' + esc(e.note) + '</div>';
      if (!e.sets.length) {
        h += '<div class="nosets">No sets. <button data-act="addset" style="text-decoration:underline">Add a set</button></div></section>';
        return;
      }
      h += '<div class="rows"><span></span><span class="colhead">WEIGHT</span><span class="colhead">REPS</span><span></span><span class="colhead">LOG</span>';
      e.sets.forEach(function (s) {
        var key = e.index + ':' + s.index;
        var skipped = s.status === 'skipped';
        var wVal = s.status === 'ready' ? (s.weight != null ? s.weight : s.target.weight) : s.weight;
        var rVal = s.status === 'ready' ? s.reps : s.reps;
        var range = s.status === 'ready' && s.target.min != null && s.target.max != null && s.target.min !== s.target.max ? fmt(s.target.min) + '–' + fmt(s.target.max) : '';
        h += '<button class="setmenu' + (skipped ? ' row-skipped' : '') + '" data-act="setmenu" data-set="' + s.index + '" aria-label="Set menu">⋮</button>' +
          '<div class="wcell' + (skipped ? ' row-skipped' : '') + '"><input class="field" data-key="w' + key + '" data-field="weight" data-set="' + s.index + '" inputmode="decimal" autocomplete="off" value="' + esc(fmt(wVal)) + '" placeholder="lb"' + (skipped ? ' disabled' : '') + '>' +
          (range ? '<span class="range">' + range + '</span>' : '') + '</div>' +
          '<div class="' + (skipped ? 'row-skipped' : '') + '"><input class="field" data-key="r' + key + '" data-field="reps" data-set="' + s.index + '" inputmode="numeric" autocomplete="off" value="' + esc(fmt(rVal)) + '" placeholder="' + esc(skipped ? 'skipped' : s.placeholder) + '"' + (skipped ? ' disabled' : '') + '></div>' +
          '<span class="trend ' + (s.trend || '') + '">' + (s.trend ? TREND[s.trend] : '') + '</span>' +
          '<button class="log ' + s.status + (key === nextSet ? ' next' : '') + '" data-act="log" data-set="' + s.index + '" aria-label="Log set">' +
          (s.status === 'complete' ? '✓' : skipped ? 'skip' : '') + '</button>';
      });
      h += '</div></section>';
    });
    h += '<button class="addex" data-act="addex">+ Add exercise</button>';
    return h;
  }

  function equipLabel(name) {
    var e = RP.equipmentFromName(name);
    return e.charAt(0).toUpperCase() + e.slice(1);
  }

  function renderPlan(mesoId) {
    var m = mesoId ? APP.getMeso(state, mesoId) : currentMeso();
    if (!m) return renderToday();
    var g = APP.gridView(m);
    var h = '<div class="head"><div class="grow"><h1>' + esc(m.name) + '</h1><div class="sub">' + APP.weekCount(m) + ' weeks · ' + m.daysPerWeek +
      ' days/week · RIR ' + esc(m.microRirs) + (m.id === state.currentMesoId ? ' · <span class="chip">current</span>' : '') + '</div></div></div>';
    h += '<table class="grid"><tr><th></th>' + g.weeks.map(function (w) {
      return '<th><b>' + (w.isDeload ? 'DL' : w.week) + '</b>' + (w.isDeload ? 'deload' : w.rir + ' RIR') + '</th>';
    }).join('') + '</tr>';
    for (var d = 0; d < m.daysPerWeek; d++) {
      h += '<tr><th>' + esc((m.dayLabels[d] || 'Day ' + (d + 1)).slice(0, 3)) + '</th>' + g.weeks.map(function (w) {
        var c = w.days[d];
        return '<td class="' + c.status + '"><a href="#/d/' + encodeURIComponent(m.id) + '/' + w.week + '/' + c.day + '">' +
          (c.status.indexOf('done') >= 0 ? '✓' : c.status.indexOf('started') >= 0 ? '½' : c.status === 'current' ? '•' : '') + '</a></td>';
      }).join('') + '</tr>';
    }
    h += '</table>';
    h += '<a class="btn block" href="#/new/' + encodeURIComponent(m.id) + '">New meso from ' + esc(m.name) + '</a>';
    h += '<h2>Mesocycles</h2><div class="list">' + state.mesos.slice().reverse().map(function (x) {
      var cur = APP.currentDay(x);
      return '<div class="item"><a class="grow" href="#/plan/' + encodeURIComponent(x.id) + '" style="text-decoration:none"><div>' + esc(x.name) +
        (x.id === state.currentMesoId ? ' <span class="chip">current</span>' : '') + '</div><div class="sub">' + APP.weekCount(x) + ' weeks · ' + x.daysPerWeek + ' days · ' +
        (x.endedAt ? 'ended ' + esc(x.endedAt) : cur ? 'next: week ' + cur.week + ' day ' + cur.day : 'complete') + '</div></a>' +
        '<button class="iconbtn" data-act="mesomenu" data-meso="' + esc(x.id) + '">⋮</button></div>';
    }).join('') + '</div><a class="btn block" href="#/new/">New blank meso</a>';
    return h;
  }

  function renderHistory(name) {
    var rows = APP.exerciseHistory(state, name);
    var h = '<div class="head"><button class="iconbtn" data-act="back">‹</button><div class="grow"><h1>' + esc(name) + '</h1><div class="sub">History</div></div></div>';
    if (!rows.length) return h + '<div class="empty">No logged sets yet.</div>';
    var last = null;
    h += '<div class="hist">';
    rows.forEach(function (r) {
      if (r.mesoId !== last) { if (last) h += '</div>'; h += '<h2>' + esc(r.mesoName) + '</h2><div class="list">'; last = r.mesoId; }
      var byWeight = [];
      r.sets.forEach(function (s) {
        var g = byWeight[byWeight.length - 1];
        if (g && g.w === s.weight) g.reps.push(s.reps); else byWeight.push({ w: s.weight, reps: [s.reps] });
      });
      h += '<a class="item" style="text-decoration:none" href="#/d/' + encodeURIComponent(r.mesoId) + '/' + r.week + '/' + r.day + '"><div class="grow"><div class="sets">' +
        byWeight.map(function (g) { return fmt(g.w) + ' lb × ' + g.reps.join(', '); }).join(' · ') + '</div><div class="sub">Week ' + r.week + ' · ' + esc(r.label) +
        (r.deload ? ' · deload' : '') + (r.date ? ' · ' + esc(r.date) : '') + '</div></div></a>';
    });
    return h + '</div></div>';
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
    var h = '<div class="head"><button class="iconbtn" data-act="back">‹</button><div class="grow"><h1>New meso</h1><div class="sub">' +
      (src ? 'From ' + esc(src.name) : 'Blank') + '</div></div></div><div class="form">';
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
        h += '<div class="list"><div class="item"><div class="grow"><b>' + esc(src.dayLabels[d - 1]) + '</b><div class="sub">' +
          APP.exerciseList(src, f.seedWeek, d).map(function (e) { return esc(e.name); }).join(' · ') + '</div></div></div></div>';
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
    var h = '<div class="head"><div class="grow"><h1>Settings</h1></div></div>';
    h += '<h2>Backup</h2><div class="list"><div class="item"><div class="grow">Export backup<div class="sub">' +
      (md.lastExport ? 'Last export ' + esc(md.lastExport) : 'Never exported') + '. ' +
      (NATIVE ? 'Saved continuously to ' + esc(NATIVE.where) + '.' : 'Data lives only on this device.') + '</div></div>' +
      '<button class="btn" data-act="export">Export</button></div>' +
      '<div class="item"><div class="grow">Import backup<div class="sub">Replaces everything on this device.</div></div>' +
      '<label class="btn">Import<input type="file" accept=".json,application/json" data-act="import" hidden></label></div></div>';
    h += '<h2>Exercise library</h2><div class="list">' +
      '<div class="item"><input id="libIn" class="grow" placeholder="New exercise name" style="height:40px;background:var(--field);border:1px solid var(--line);border-radius:8px;padding:0 10px">' +
      '<button class="btn" data-act="libadd">Add</button></div>' +
      state.library.map(function (n) {
        return '<div class="item"><a class="grow" href="#/h/' + encodeURIComponent(n) + '" style="text-decoration:none">' + esc(n) + '</a>' +
          '<button class="iconbtn" data-act="librm" data-name="' + esc(n) + '" aria-label="Remove">×</button></div>';
      }).join('') + '</div>';
    h += '<p class="muted">Targets follow the progression model in this repo (one step harder per week ≈ +1 rep ≈ −1 RIR ≈ +2.5% load). ' +
      'Undo: the day menu (⋯) or the toast after a change.</p>';
    return h;
  }

  // ------------------------------------------------------------------ events

  function dayRef(el) {
    var head = view.querySelector('.head[data-meso]');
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
    var ref = view.querySelector('.head[data-meso]') ? dayRef(b) : null;
    switch (a) {
      case 'log': return onLog(ref);
      case 'setmenu': return setMenu(ref);
      case 'exmenu': return exMenu(ref);
      case 'daymenu': return dayMenu(ref);
      case 'addset': return act(function () { APP.addSet(state, ref); });
      case 'addex': return pickExercise('Add exercise', function (n) { act(function () { return APP.addExercise(state, ref.mesoId, ref.week, ref.day, n); }); });
      case 'history': {
        var name = APP.dayView(state, ref.mesoId, ref.week, ref.day).exercises[ref.ex].name;
        return go('#/h/' + encodeURIComponent(name));
      }
      case 'bodyweight': return prompt('Bodyweight (lb)', fmt(APP.dayView(state, ref.mesoId, ref.week, ref.day).bodyweight), function (v) {
        if (v.trim() !== '' && APP.num(v) == null) return toast('Numbers only.');
        act(function () { APP.setBodyweight(state, ref.mesoId, ref.week, ref.day, v); });
      }, { numeric: true });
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
      { label: 'History', fn: function () { go('#/h/' + encodeURIComponent(e.name)); } },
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
      { label: 'Week / day grid', fn: function () { go('#/plan/' + encodeURIComponent(ref.mesoId)); } },
      { label: 'Bodyweight', fn: function () { view.querySelector('[data-act="bodyweight"]').click(); } },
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

  window.addEventListener('hashchange', function () { closeSheet(); window.scrollTo(0, 0); render(); });
  render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
