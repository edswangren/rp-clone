# Working on the app

How to take a request ("add X", "make Y look like RP") from idea to the user's phone without asking the
user to test anything. Read `CLAUDE.md` first; the design reference is `docs/DESIGN.md`.

## Layout

- `app/core.js`: all logic. It is pure: state in, state or view-model out, with no DOM. Tested in `app/core.test.js`.
- `app/app.js`: rendering (HTML strings), sheets/menus, events, storage. No training logic here.
- `app/app.css`: one stylesheet. Tokens are in `:root`; sizes come from `docs/DESIGN.md`.
- `app/sw.js`: offline cache for the web build. **Bump `VERSION`** whenever you change any file in `app/`.
- `ios/Lift/LiftApp.swift`: the native shell (WKWebView + file storage bridge `window.LiftNative`). The web files are bundled into the app, so web changes reach the phone only by reinstalling.

## The loop

1. **Logic first.** Put new behavior in `core.js`, with a test in `core.test.js`. Run `npm test` (must pass).
2. **UI.** Edit `app.js` / `app.css`.
3. **See it in the simulator**, the same WKWebView the phone uses:
   ```sh
   npm run sim -- --build --route '#/' --shot /path/out.png      # rebuild + reinstall + screenshot
   npm run sim -- --route '#/plan' --js 'return box(".item")'      # no rebuild: run JS, print the result
   npm run sim -- --reset                                          # uninstall/reinstall: reseed from data/raw/app-import.json
   ```
   - `--js` is the body of an async function. Its return value is printed as JSON.
   - Helpers in scope:
     - `$` and `$$` select elements;
     - `wait(ms)`;
     - `tap(sel)` sends a real pointerdown/up and click, which the deferred renderer needs;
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
- `doRender` is deferred while a pointer is down (so taps that blur a field still land). In scripts, use `tap()`, not bare `.click()`, when a field is focused.
- The top bar is sticky with `padding-top: env(safe-area-inset-top)`. Test in the simulator, not only desktop Chrome.
