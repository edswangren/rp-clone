#!/usr/bin/env node
// Drive the iOS shell in a booted simulator: optionally rebuild, open a route, run JS in the real
// WKWebView, print what the JS returns, and take a screenshot. The tool for UI work: see docs/APP-DEV.md.
//
//   npm run sim -- [--build] [--reset] [--route '#/d/<meso>/4/4'] [--js 'return box(".ex")'] [--js-file f.js]
//                  [--shot out.png] [--udid <sim>] [--timeout 20]
//
// --build   rebuild the web bundle + app and reinstall (needed after any change in app/ or ios/)
// --reset   uninstall first, so the app reseeds from data/raw/app-import.json (a clean, known state)
// --js      the body of an async function; its return value is printed as JSON. Helpers in scope:
//           $(sel), $$(sel), wait(ms), tap(selOrEl) (real pointer + click sequence), box(selOrEl[, props])
//           (rect + key computed styles), text(sel).
// --shot    PNG path (default: none). Taken after the JS finishes.
// Debug builds only: the hook is compiled out of the Release build installed on the phone.
'use strict';
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BUNDLE = 'io.github.edswangren.lift';
const APP = path.join(ROOT, 'build/ios/Build/Products/Debug-iphonesimulator/Lift.app');

function parseArgs(argv) {
  const o = { build: false, reset: false, route: null, js: null, shot: null, udid: null, timeout: 20 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { if (i + 1 >= argv.length) throw new Error(a + ' needs a value'); return argv[++i]; };
    if (a === '--build') o.build = true;
    else if (a === '--reset') o.reset = true;
    else if (a === '--route') o.route = val();
    else if (a === '--js') o.js = val();
    else if (a === '--js-file') o.js = fs.readFileSync(val(), 'utf8');
    else if (a === '--shot') o.shot = path.resolve(val());
    else if (a === '--udid') o.udid = val();
    else if (a === '--timeout') o.timeout = +val();
    else throw new Error('unknown argument ' + a);
  }
  return o;
}

const run = (cmd, args, opts) => execFileSync(cmd, args, Object.assign({ encoding: 'utf8', cwd: ROOT }, opts));

function bootedSim() {
  const list = JSON.parse(run('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'])).devices;
  for (const rt of Object.keys(list)) for (const d of list[rt]) if (/iPhone/.test(d.name)) return d.udid;
  throw new Error('no booted iPhone simulator: xcrun simctl boot <udid> (xcrun simctl list devices)');
}

// Runs inside the page. USER_JS is the body of an async function.
function wrapper(route, userJs) {
  return `(async () => {
  const post = (v) => window.webkit.messageHandlers.lift.postMessage({ op: 'e2e', value: JSON.stringify(v) });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const el = (x) => (typeof x === 'string' ? $(x) : x);
  const text = (s) => (el(s) || {}).innerText;
  const tap = async (x) => { const e = el(x); if (!e) throw new Error('tap: no element ' + x);
    const o = { bubbles: true, cancelable: true, pointerType: 'touch' };
    e.dispatchEvent(new PointerEvent('pointerdown', o)); e.dispatchEvent(new PointerEvent('pointerup', o)); e.click(); await wait(150); };
  const box = (x, props) => { const e = el(x); if (!e) return null; const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    const out = { x: Math.round(r.x), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) };
    (props || ['fontSize', 'fontWeight', 'color', 'backgroundColor', 'padding', 'borderRadius']).forEach((p) => { out[p] = s[p]; });
    return out; };
  try {
    ${route ? `location.hash = ${JSON.stringify(route)}; await wait(400);` : ''}
    const result = await (async () => { ${userJs || 'return null;'} })();
    await wait(250);
    post({ ok: true, result: result === undefined ? null : result });
  } catch (e) { post({ ok: false, error: String(e && e.stack || e) }); }
})();`;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const udid = o.udid || bootedSim();
  if (o.build) {
    const r = spawnSync(path.join(ROOT, 'tools/ios-install.sh'), ['--simulator', udid, '--no-launch'], { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) process.exit(r.status || 1);
  }
  if (o.reset) {
    spawnSync('xcrun', ['simctl', 'terminate', udid, BUNDLE]);
    run('xcrun', ['simctl', 'uninstall', udid, BUNDLE]);
    if (!fs.existsSync(APP)) throw new Error('no simulator build yet: run with --build');
    run('xcrun', ['simctl', 'install', udid, APP]);
  }
  spawnSync('xcrun', ['simctl', 'status_bar', udid, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100']);
  // The data container exists once the app is installed; clear the previous result there.
  let docs;
  try { docs = path.join(run('xcrun', ['simctl', 'get_app_container', udid, BUNDLE, 'data']).trim(), 'Documents'); }
  catch (e) { throw new Error('Lift is not installed on ' + udid + ': run with --build'); }
  const outFile = path.join(docs, 'e2e-out.json');
  fs.rmSync(outFile, { force: true });
  run('xcrun', ['simctl', 'launch', '--terminate-running-process', udid, BUNDLE],
    { env: Object.assign({}, process.env, { SIMCTL_CHILD_LIFT_E2E_JS: wrapper(o.route, o.js) }) });
  const until = Date.now() + o.timeout * 1000;
  while (!fs.existsSync(outFile) && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  let res = { ok: false, error: 'timed out after ' + o.timeout + 's waiting for the page (is it a Debug build? try --build)' };
  if (fs.existsSync(outFile)) res = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  if (o.shot) {
    fs.mkdirSync(path.dirname(o.shot), { recursive: true });
    run('xcrun', ['simctl', 'io', udid, 'screenshot', o.shot], { stdio: 'pipe' });
    res.shot = o.shot;
  }
  console.log(JSON.stringify(res, null, 1));
  process.exit(res.ok ? 0 : 1);
}

try { main(); } catch (e) { console.error(e.message); process.exit(1); }
