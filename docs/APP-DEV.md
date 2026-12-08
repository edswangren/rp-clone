# Working on the app

How to take a request ("add X", "make Y look like RP") from idea to the user's phone without asking the
user to test anything. Read `CLAUDE.md` first; the design reference is `docs/DESIGN.md`.

## Layout

Preact 10 + JSX in `app/src/`, bundled by esbuild (`npm run build`) into one `app.js` + `app.css`: the iOS shell
loads `file://`, so there are no ES modules at runtime. Every layer has one job; follow the pattern of its neighbours.

| Path | Job | Rules |
|---|---|---|
| `app/src/core/` | All logic: pure functions over plain JSON state (`state.js` documents the shape). One namespace: `import * as APP from '../core/index.js'`. | No DOM, no imports from lib/ui/views. Every new function gets a test in `core.test.js`. `model.js` is the only import of `model/progression.js`. |
| `app/src/core/catalog.js` | The exercise catalog: `[name, muscle, equipment, load]`. | `modelEquipment()` maps it onto the model's `equipment`. |
| `app/src/core/timer.js` | Rest timer and exercise durations, derived from logged sets' `at` times (`timerView`, `activeTimer`, `exerciseDurations`). | Takes `now` as a parameter; the 1 s tick lives in `views/RestTimer.jsx` only. A superset counts as one exercise. |
| `app/src/lib/store.js` | The one app state, persisted and undoable. `useAppState()` to read, `act(fn)` to change. | Change state **only** inside `act(s => APP.something(s, …))`. Return a string from `fn` to refuse (rolled back, shown as a toast). UI-only state (open sheet, toggles, drafts) stays in components. |
| `app/src/lib/router.js` | Hash routes. | Build every link with `href.*`; add new routes there and in `views/App.jsx`. |
| `app/src/lib/` (other) | `storage.js` (native bridge or localStorage), `format.js` (display helpers). | |
| `app/src/ui/` | Reusable pieces: `Sheet.jsx` (bottom drawers), `sheets.jsx` (`menu`, `confirm`, `prompt`), `ExercisePicker.jsx`, `icons.jsx` (`<Icon name>`), `TopBar.jsx`, toasts. | No app logic. |
| `app/src/views/` | One component per screen or card; `App.jsx` switches routes and mounts `SheetHost` and `Toast`. | Read with `useAppState()`, change with `act()`. |
| `app/src/styles/base.css` + `*.css` next to each `.jsx` | Tokens (`:root`), font, reset and shared classes in base; component rules co-located and imported by the component. | Sizes come from `docs/DESIGN.md`. |
| `app/sw.js` | Offline cache for the web build. | The build stamps `VERSION` with a content hash: no manual bump. |
| `ios/Lift/LiftApp.swift` | Native shell: WKWebView + file storage bridge `window.LiftNative`. | Web files are bundled into the app: web changes reach the phone only by reinstalling. |

Patterns:
- **Drawers:** `openSheet(<Content />, { tall })`; the content calls `closeSheet()` when done. Sheets swipe down to
  dismiss (grab handle at the top) or close on a backdrop tap. **Never add X / Cancel / "Got it" buttons.**
- **Menus:** `menu(title, [{ label, fn, danger, disabled }])`; destructive one-offs use `confirm()`.
- **Fields:** inputs with class `field` commit on blur; `main.jsx` blurs a focused field before any tap's click
  handler runs (iOS keeps focus on button taps), so the commit lands first.

## The loop

1. **Logic first.** Put new behavior in `app/src/core/`, with a test in `core.test.js`. Run `npm test` (must pass;
   it also renders every route in `app/src/views.test.js`). Run `npm ci` once after cloning.
2. **UI.** Edit or add components in `app/src/views/` (or `ui/` if reusable) with co-located CSS.
3. **See it in the simulator**, the same WKWebView the phone uses:
   ```sh
   npm run sim -- --build --route '#/' --shot /path/out.png      # rebuild + reinstall + screenshot
   npm run sim -- --route '#/mesos' --js 'return box(".item")'      # no rebuild: run JS, print the result
   npm run sim -- --reset                                          # uninstall/reinstall: reseed from data/raw/app-import.json
   ```
   - `--js` is the body of an async function. Its return value is printed as JSON.
   - Helpers in scope:
     - `$` and `$$` select elements;
     - `wait(ms)`;
     - `tap(sel)` sends a real pointerdown/up and click;
     - `box(sel, [props])` returns the element's rect plus computed styles;
     - `text(sel)`.
   - Use `box` to **measure** against the specs in DESIGN.md rather than eyeballing. Use `tap` plus a relaunch to E2E-test persistence (state is written to `Documents/lift-data.json`).
   - Get the current meso id in JS with `JSON.parse(LiftNative.get("rpclone.state.v1")).currentMesoId`.
   - Screenshots are 1206×2622. Downscale them before reading (`python3 -c "from PIL import Image; ..."`).
4. **Compare** against `research/sources/rp-screens/` (side-by-side image grids help).
5. **Commit** (tests pass, no personal data) and push. Pages redeploys the web app.
6. **Phone:** `npm run phone`. It first copies the phone's `lift-data.json` to `data/raw/phone-backups/`, and refuses to install if that copy fails. The phone must be plugged in and **unlocked**; if it is locked, ask the user to unlock it (don't work around it).

## Data safety

- Reinstalling (`npm run phone`) keeps the app's Documents, and the seed is only used when there is no state. The 7-day free-signing expiry stops launches but keeps data, and a reinstall revives it.
- Data is lost only if the app is deleted, or if the bundle id or signing team changes. The pre-install backup covers that: to restore, import the JSON in Settings, or remove the app and reinstall with that file as `data/raw/app-import.json`.
- iCloud containers need a paid developer account. Not used.

## Gotchas

- `simctl` tap automation is unavailable; the Xcode MCP device tools refused every device. Use `npm run sim -- --js`.
- The E2E hook (`LIFT_E2E_JS`) and the result file exist in **Debug** builds only. The phone gets Release.
- The iOS shell rejects nothing: a JS error shows as `{"ok": false, "error": ...}` from `npm run sim`.
- Renders are async (Preact batches): after a `tap()`, `await wait(50)` before reading the DOM.
- Sheet swipes: synthesize touch events (`new Event('touchstart', {bubbles: true})` with `touches` set via
  `Object.defineProperty`) on `.sheet-grab`, then touchmove and touchend.
- The top bar is sticky with `padding-top: env(safe-area-inset-top)`. Test in the simulator, not only desktop Chrome.
