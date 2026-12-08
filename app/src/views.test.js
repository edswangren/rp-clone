// Smoke test for the views: bundle views/App.jsx with esbuild (as the build does, but ESM for Node), load it
// with a fixture state in a localStorage stub (lib/store.js reads the state at import), and render every
// route to a string with preact-render-to-string. Catches crashes and blank routes, not layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import * as APP from './core/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const KEY = 'rpclone.state.v1';

// ------------------------------------------------------------------ fixture (RP-export shaped, as in core.test.js)

function rpMeso({ id, key, name, createdAt, sourceMesoId = null, finishedAt = null, weeks }) {
  return {
    id, key, name, days: 2, microRirs: 32108, createdAt, sourceMesoId, finishedAt,
    weeks: weeks.map((wk, w) => ({
      days: wk.map((exs, d) => ({
        week: w, position: d, label: ['Monday', 'Thursday'][d], bodyweight: 180, finishedAt: null,
        exercises: exs.map((e, i) => ({
          name: e.name, position: i,
          sets: e.sets.map((s, j) => ({ position: j, weight: s[0], reps: s[1], status: s[2] || 'complete', finishedAt: '2026-01-0' + (w + 1) + 'T12:00:00Z' })),
        })),
      })),
    })),
  };
}

const ready = (n) => Array.from({ length: n }, () => [null, null, 'ready']);
const CUSTOM = 'Smoke Test Custom Lift';

function fixtureState() {
  const alpha = rpMeso({
    id: 1, key: 'alpha', name: 'Alpha Block', createdAt: '2026-01-01', finishedAt: '2026-02-01T00:00:00Z',
    weeks: [1, 2, 3, 4, 5].map((w) => [
      [{ name: 'Bench Press', sets: [[195 + 5 * w, 10], [195 + 5 * w, 9]] }],
      [{ name: 'Deadlift', sets: [[295 + 5 * w, 8]] }],
    ]),
  });
  const beta = rpMeso({
    id: 2, key: 'beta', name: 'Beta Block', createdAt: '2026-02-02', sourceMesoId: 1,
    weeks: [
      [[{ name: 'Bench Press', sets: [[215, 7], [215, 6]] }, { name: 'Cable Curl', sets: [[40, 12], [40, 11]] }], [{ name: 'Deadlift', sets: [[310, 6]] }]],
      [[{ name: 'Bench Press', sets: [[215, 8], [215, 7]] }, { name: 'Cable Curl', sets: [[40, 13], [40, 12]] }], [{ name: 'Deadlift', sets: ready(1) }]],
    ],
  });
  const s = APP.fromRpExport([alpha, beta], []);
  APP.addToLibrary(s, CUSTOM);
  return s;
}

// ------------------------------------------------------------------ browser stubs + bundle

const store = new Map();
function installBrowserStubs() {
  const noop = () => {};
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define('localStorage', {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  });
  define('window', globalThis);
  define('location', { hash: '#/' });
  define('history', { length: 1, back: noop });
  define('addEventListener', noop);
  define('removeEventListener', noop);
  define('document', {
    addEventListener: noop, removeEventListener: noop, activeElement: null,
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  });
}

let bundleFile;
async function bundle() {
  if (bundleFile) return bundleFile;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lift-views-'));
  bundleFile = path.join(dir, 'views.mjs');
  await esbuild.build({
    stdin: {
      contents: `
        import { h } from 'preact';
        import { renderToString } from 'preact-render-to-string';
        import * as mod from './App.jsx';
        const App = mod.App || mod.default;
        export function render() { return renderToString(h(App, null)); }`,
      resolveDir: path.join(here, 'views'),
      sourcefile: 'views-entry.js',
      loader: 'js',
    },
    outfile: bundleFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    loader: { '.css': 'empty', '.ttf': 'empty' },
    logLevel: 'silent',
  });
  return bundleFile;
}

/** A fresh copy of the app (its own store, loaded from the stubbed storage); `tag` keeps imports apart. */
async function loadApp(state, tag) {
  installBrowserStubs();
  if (state) store.set(KEY, JSON.stringify(state)); else store.delete(KEY);
  return import(pathToFileURL(await bundle()).href + '?' + tag);
}

/** Render a route; returns the visible text (tags dropped, entities decoded) and the raw HTML. */
function renderRoute(app, hash) {
  globalThis.location.hash = hash;
  const html = app.render();
  const text = html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
  return { html, text };
}

// ------------------------------------------------------------------ tests

test('every route renders with a fixture state', async () => {
  const state = fixtureState();
  const beta = APP.getMeso(state, 'beta');
  const cur = APP.currentDay(beta);
  const todayEx = APP.dayView(state, 'beta', cur.week, cur.day).exercises[0].name;
  assert.equal(todayEx, 'Deadlift'); // fixture sanity: today is a Deadlift day, week 1 day 1 is not
  const app = await loadApp(state, 'fixture');

  const routes = [
    ['#/', todayEx],
    ['#/d/beta/1/1', 'Cable Curl'],
    ['#/mesos', 'Alpha Block'],
    ['#/new/', /new meso/i],
    ['#/new/alpha', 'Alpha Block'],
    ['#/settings', /export/i],
    ['#/library', CUSTOM],
  ];
  for (const [hash, marker] of routes) {
    const { html, text } = renderRoute(app, hash);
    assert.ok(html.length > 0, hash + ': empty render');
    if (typeof marker === 'string') assert.ok(text.includes(marker), `${hash}: no "${marker}" in: ${text.slice(0, 400)}`);
    else assert.match(text, marker, hash);
  }
  // Route-specific: the day page shows that day, not today's.
  assert.ok(!renderRoute(app, '#/d/beta/1/1').text.includes('Deadlift'));
  assert.ok(!renderRoute(app, '#/').text.includes('Cable Curl'));
});

test('Today with no mesos renders an empty state', async () => {
  const app = await loadApp(null, 'empty');
  const { html, text } = renderRoute(app, '#/');
  assert.ok(html.length > 0);
  assert.ok(!text.includes('Deadlift'));
  assert.match(html + text, /#\/new\/|new meso/i);
});
