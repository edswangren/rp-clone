## Capture toolchain report: training.rpstrength.com to native iOS spec

**Recommendation:** one Playwright-launched Chrome that records a HAR the whole time, with chrome-devtools-mcp attached to it over CDP to drive pages and capture screens, a11y trees, tokens and bodies. Redact offline, then har-to-openapi for the API spec and quicktype for Swift models. Don't use claude-in-chrome for capture.

I tested this on the machine (Chrome 158, Playwright 1.59 from the npx cache):
- `launchPersistentContext` with `channel:'chrome'`, `...devices['iPhone 15 Pro']`, `recordHar` and `args:['--remote-debugging-port=…']` works.
- An external CDP client (which is what chrome-devtools-mcp is) attached to it, and a tab that client opened:
  - inherited the iPhone emulation (393 wide, DPR 3, iOS UA);
  - had its requests recorded in Playwright's HAR.
- The redaction and token-extraction scripts below also ran correctly on test input. Tested copies are in `/private/tmp/claude-501/-Users-edward-repos-rp-clone/dcf2f196-24b6-4ee0-bf66-0cc1d4c0041f/scratchpad/t/` (redact.py, tokens.js, b.mjs).

### 1. Which MCP for which job

**chrome-devtools-mcp (v1.14.0 is what `@latest` resolves to; the plugin runs `npx chrome-devtools-mcp@latest` with no flags).** This is the main capture tool.
- **Full bodies:** `get_network_request(reqid, requestFilePath, responseFilePath)` writes request/response bodies to disk instead of into the agent's context. Request and response headers are shown in full, including Cookie and Set-Cookie, unless `--redactNetworkHeaders` is set.
- **Files on disk:**
  - `take_screenshot(fullPage, filePath, format)`
  - `take_snapshot(filePath, verbose)`: a11y tree
  - `evaluate_script(sourcePath | function, filePath)`
- **Other useful tools:**
  - `get_css_styles(uid)`: matched rules plus resolved `var()` values
  - `emulate(viewport "393x852x3,mobile,touch", userAgent, colorScheme, networkConditions, prefersReducedMotion)`
  - `screencast_start/stop`: video of transitions
- **No HAR export.** There is no HAR tool in 1.14.0 (I checked the tool list), which is why Playwright records the HAR.
- **Flags that matter:**
  - `--browserUrl http://127.0.0.1:9222` or `--wsEndpoint`: attach to a running Chrome.
  - `--autoConnect`: attaches to your normal Chrome (144+) after you enable chrome://inspect/#remote-debugging.
  - `--isolated`: throwaway profile.
  - `--userDataDir`: default is `~/.cache/chrome-devtools-mcp/chrome-profile`, which already exists here and persists logins between sessions.
  - `--headless`, `--viewport 393x852`, `--channel`.
  - `--redactNetworkHeaders`.
  - `--maxNavigationSaved` (1–25, default 3): bodies from older navigations are dropped.
  - `--workspace <dir>`: by default file-writing tools may only write to the OS temp dir when the client doesn't negotiate MCP roots.
  - `--no-usage-statistics`, `--no-performance-crux`.
  - `--categoryNetworkMocks`: adds `mock_network`, useful for forcing error and empty states.
- Launch-only flags (`--viewport`, `--userDataDir`, `--isolated`) are ignored when using `--browserUrl`.

**claude-in-chrome.** Use it only for a quick look in the user's real Chrome.
- `read_network_requests` gives URL, method and status only. There are no bodies and auth values come back as REDACTED.
- `resize_window` resizes the real OS window. There is no DPR, mobile UA or touch emulation, and Chrome's minimum window width on macOS (about 500px) means it can't reach 393.
- Screenshots go into the agent's context; disk saving is only "save_to_disk" with no path control.
- It runs in the user's personal profile, so every other logged-in site is in reach, and each site needs permission.
- `javascript_tool` could monkey-patch fetch to capture bodies, but the bodies would land in context. Don't.

**Playwright** is the browser owner: persistent profile, HAR recording, device emulation. Optional: `@playwright/mcp` 0.0.83 is in the npx cache, but you don't need a third MCP.

### 2. Supplementary tools: minimal set

**Already on the machine:**
- node 25.8.1, jq, uv, system python3 3.9.6
- Google Chrome 158.0.8127.88 at `/Applications/Google Chrome.app`
- Playwright 1.59.1 and 1.64-alpha in the npx cache only, not in a project
- Browsers in `~/Library/Caches/ms-playwright` (chromium-1187, chromium-1217; Chrome for Testing is not installed and isn't needed)

**Not installed:** mitmproxy, mitmproxy2swagger, quicktype, har-to-openapi, pipx, gitleaks.

**Installs to list for the user before running anything:**

| Tool | Command | Output / role |
|---|---|---|
| Playwright (required) | `cd capture && npm init -y && npm i -D playwright@1.65.1` | Launcher plus HAR recorder. `channel:'chrome'` uses the installed Chrome, so no browser download. |
| har-to-openapi 3.0.1 (required, runs via npx) | `npx -y har-to-openapi@3.0.1 …` | OpenAPI 3 from several HARs: merges observations, keeps multiple examples, reports field presence ratios. |
| quicktype 26.0.0 (required, runs via npx) | `npx -y quicktype@26.0.0 …` | Swift `Codable` structs from JSON samples or JSON Schema. |
| gitleaks (recommended) | `brew install gitleaks` | Secret scan before each commit. |
| mitmproxy 12.3.1 (fallback only) | `brew install --cask mitmproxy`, then `uv tool install mitmproxy2swagger` (0.15.0) | Only if you need WebSocket frames or traffic from outside the browser. |
| swift-openapi-generator (optional) | SwiftPM build plugin | Typed client generated from openapi.yaml. |

Not worth adding: Playwright codegen (it records clicks, not specs), `routeFromHAR` (only useful later, to replay a HAR as a mock backend for UI tests), and separate JSON Schema inference tools such as genson (quicktype `-l schema` and har-to-openapi already infer schemas).

**mitmproxy without changing system trust:** don't install its CA into the keychain, since that is a system security change. Instead launch Chrome with `--proxy-server=127.0.0.1:8080 --ignore-certificate-errors-spki-list=<mitm CA SPKI hash>`.

**mitmproxy2swagger runs in two passes:**
1. `mitmproxy2swagger -i flows -o spec.yml -p https://API_HOST -f flow` (or `-f har`).
2. In spec.yml, remove the `ignore:` prefix from the paths you want, then run it again.

### 3. Launcher: `capture/scripts/browser.mjs`

```js
import { chromium, devices } from 'playwright';
const HOME = process.env.HOME, ts = new Date().toISOString().replace(/[:.]/g, '-');
const { defaultBrowserType, ...iphone } = devices['iPhone 15 Pro']; // 393 wide, DPR 3, isMobile, hasTouch, iOS UA
const ctx = await chromium.launchPersistentContext(`${HOME}/.rp-capture/chrome-profile`, {
  channel: 'chrome', headless: false, ...iphone, viewport: { width: 393, height: 852 },
  serviceWorkers: 'block',                                  // force PWA/SW traffic onto the page so it is recorded
  recordHar: { path: `raw/har/${ts}.har`, content: 'embed', mode: 'full' },
  args: ['--remote-debugging-port=9222'],
});
const page = ctx.pages()[0] ?? await ctx.newPage();
await page.goto('https://training.rpstrength.com/');
const stop = async () => { await ctx.close(); process.exit(0); };   // the HAR is only written on close
process.on('SIGINT', stop); process.on('SIGTERM', stop); ctx.on('close', () => process.exit(0));
```

- Run it with `cd capture && node scripts/browser.mjs`. The agent can start it with Bash `run_in_background`.
- Once you know the API host, add `urlFilter: /api-host/` to keep the HAR small.

**MCP registration** (writes `.mcp.json` in the project, which is a config change, so the user decides):
```
claude mcp add --scope project rp-devtools -- npx -y chrome-devtools-mcp@1.14.0 \
  --browserUrl=http://127.0.0.1:9222 --redactNetworkHeaders --maxNavigationSaved=25 \
  --workspace=/Users/edward/repos/rp-clone/capture --no-usage-statistics --no-performance-crux
```
Consider disabling the plugin's own chrome-devtools server so the agent doesn't drive the wrong browser.

### 4. Viewport and design tokens

- Use 393x852 at DPR 3 (the full iPhone 15 Pro screen). Screenshots come out 1179x2556 px, the same size as `xcrun simctl io booted screenshot`, so you can compare them side by side.
- **Pitfall:** devtools `emulate` replaces all emulation settings on every call, and omitting `viewport` clears the override. Every call must pass the full set:

  `emulate({viewport:"393x852x3,mobile,touch", userAgent:"<iPhone UA>", colorScheme:"dark"})`

- Run the token script on each key screen, in light and dark:

  `evaluate_script({sourcePath:"…/capture/scripts/tokens.js", filePath:"…/capture/tokens/<screen>-<scheme>.json"})`

  It returns:
  - every `--custom-property` with its resolved `:root` value and every rule that defines it
  - the loaded font faces
  - per-property usage counts (color, background, border colour, font family/size/weight, line height, letter spacing, radius, shadow, padding, gap) over all visible elements
- Map the most frequent values to `Color` and `Font` and a spacing scale.
- For individual components, use `get_css_styles(uid)`.
- The script reads `cssRules`, which throws on cross-origin stylesheets; the script skips those. Vite assets served from the same CloudFront origin are readable.

```js
async () => {
  await document.fonts.ready;
  const root = getComputedStyle(document.documentElement), vars = {};
  for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; }
    const walk = rs => { for (const r of rs) { if (r.cssRules) walk(r.cssRules);
      if (r.style) for (const p of r.style) if (p.startsWith('--')) (vars[p] ??= new Set()).add(`${r.selectorText ?? r.conditionText ?? ''} => ${r.style.getPropertyValue(p).trim()}`); } };
    walk(rules); }
  const props = ['color','background-color','border-top-color','font-family','font-size','font-weight','line-height','letter-spacing','border-radius','box-shadow','padding','gap','text-transform'];
  const hist = Object.fromEntries(props.map(p => [p, {}]));
  for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el); for (const p of props) { const v = cs.getPropertyValue(p); hist[p][v] = (hist[p][v] ?? 0) + 1; } }
  const sort = o => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]));
  return { url: location.href, scheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    viewport: [innerWidth, innerHeight, devicePixelRatio],
    rootVars: Object.fromEntries(Object.keys(vars).map(k => [k, root.getPropertyValue(k).trim()])),
    varDefinitions: Object.fromEntries(Object.entries(vars).map(([k, s]) => [k, [...s]])),
    fonts: [...document.fonts].map(f => `${f.family} ${f.weight} ${f.style} ${f.status}`),
    usage: Object.fromEntries(props.map(p => [p, sort(hist[p])])) };
}
```

### 5. Systematic screen capture

**Naming:** `NNN-<area>-<screen>--<state>[--dark]`, for example `020-workout-day--set-logged`. Number in groups of ten so new states fit in between.

**For each state:**
1. Get to the state, then `wait_for` key text and wait for `document.fonts.ready`.
2. `take_screenshot({filePath:"screens/<id>/viewport.png"})`
3. `take_screenshot({fullPage:true, filePath:"screens/<id>/full.png"})`
4. `take_snapshot({verbose:true, filePath:"screens/<id>/a11y.txt"})`
5. `evaluate_script(() => document.documentElement.outerHTML, filePath "screens/<id>/dom.json")`
6. Write `meta.json` with `{url, pathname, title, isoTime, viewport, scheme, scrollHeight}`. `isoTime` lines the screen up with HAR `startedDateTime`.
7. Use `list_network_requests({resourceTypes:["xhr","fetch"]})` to note which endpoints the state uses.
8. Add a row to `capture/routes.json`: route, state, how to reach it, endpoints.

**States to cover:** populated, empty, loading (`networkConditions:"Slow 3G"`), offline/error (`"Offline"` or `mock_network`), modals and sheets, form validation, dark mode.

Set `prefersReducedMotion:"reduce"` for still screenshots, and use `screencast_start` for the transitions.

### 6. Credential safety

- The user logs in once, by hand, in the Playwright window. The profile lives at `~/.rp-capture/chrome-profile` (chmod 700, outside the repo).
- The agent must not use `fill`, `take_snapshot` or screenshots on the login form while the user is typing.
- **Optional backup:** `ctx.storageState({path:`${HOME}/.rp-capture/state.json`, indexedDB:true})`. It does not include sessionStorage.
- **Bodies:** `--redactNetworkHeaders` covers headers. Always use `responseFilePath` for bodies; never request login or refresh responses inline.
- **Raw captures** go only to `capture/raw/` (gitignored). Then:
  1. `head -c 32 /dev/urandom > ~/.rp-capture/redact-salt` (once)
  2. `python3 -I capture/scripts/redact.py raw/har/X.har redacted/har/X.har`
  3. `gitleaks dir capture/redacted capture/screens` before each commit
- **What redact.py does** (31 lines):
  - Redacts the Authorization, Cookie, Set-Cookie, x-api-key, CSRF and AWS token headers, keeping the `Bearer` prefix.
  - Empties the HAR cookie arrays.
  - Replaces secret-named JSON and query keys with a keyed HMAC tag (`REDACTED:<10 hex>`), so the same token keeps the same tag across files and you can still see that the login response's accessToken is the Bearer token. A plain hash of a short password could be reversed with a dictionary; the keyed tag can't.
  - Replaces JWTs found anywhere in text with the same tag.
  - Replaces emails with `user@example.com`.
  - Leaves value types alone, so schema inference still works.
- **Its key pattern:** `password|^pass$|token|secret|jwt|api[-_]?key|authorization|credential|^otp$|code_verifier`. I removed "session" because "session" is likely a training-domain word; check for other domain words before adding more.
- To document the auth scheme, read the token's *claim names* from a decoded raw JWT on disk, not in chat.
- Screenshots and a11y files contain the user's name and data. Fine for a private repo; scrub before anything goes public.

### 7. API to Swift pipeline

```
npx -y har-to-openapi@3.0.1 capture/redacted/har/*.har --include-domains <api-host> --reusable-schemas \
  --examples multiple --include-inference-evidence --report capture/api/report.json --output capture/api/openapi.yaml
npx -y quicktype@26.0.0 -s json -l swift --top-level Mesocycle capture/api/samples/get-mesocycle/*.json \
  --struct-or-class struct -o capture/models/Mesocycle.swift      # check `quicktype -l swift --help` for --sendable/--protocol/--just-types
```
- Extract the per-endpoint samples from the redacted HAR with jq.
- Pass several samples per type, so quicktype can tell which fields are optional.
- `presenceRatio` in the har-to-openapi report shows which fields are really optional.
- For hand fixes (operation names, corrected schemas), keep an overlay file and apply it on every run with `--overlay`.

### 8. Directory layout

```
capture/
  package.json, node_modules/            (gitignored)
  scripts/ browser.mjs tokens.js redact.py
  raw/        (gitignored) har/ bodies/
  redacted/   har/
  screens/    001-auth-login--empty/{viewport.png,full.png,a11y.txt,dom.json,meta.json}
  routes.json
  tokens/     <screen>-light.json, <screen>-dark.json
  api/        openapi.yaml report.json overlay.yaml samples/<op>/*.json
  models/     *.swift
~/.rp-capture/  chrome-profile/ state.json redact-salt   (never in repo)
```
`.gitignore`: `capture/raw/`, `capture/node_modules/`, `*.har`, `!capture/redacted/**/*.har`

### 9. Pitfalls

- **HAR is written only on `ctx.close()`.** A `kill -9` or crash loses the whole session. Stop with Ctrl-C or close the window, and keep sessions short (one per feature area).
- **Keychain mismatch.** Puppeteer and Playwright launch Chrome with `--use-mock-keychain`, so cookies saved by normal Chrome can't be read under Playwright and vice versa. Always open the profile through browser.mjs and log in there.
- **SSO login.** Google sign-in blocks automation-controlled browsers. If RP login uses it: log in once from Chrome started by hand with `--user-data-dir=<separate dir> --remote-debugging-port=9222`, attach chrome-devtools-mcp to it, and record traffic with a `connectOverCDP` + `page.on('response')` tap instead of `recordHar`.
- **Chrome 136+** ignores `--remote-debugging-port` on the default profile. Use a custom `--user-data-dir` (as above), or `--autoConnect`.
- **`fullPage` misses inner scroll areas.** SPAs often scroll an inner container (body set to 100vh), so the full-page screenshot shows only the viewport. Before capture, set that container's height to `auto` and its `overflow` to `visible`, or scroll it and stitch. Fixed tab bars and headers will repeat in the image.
- **WebSockets.** Playwright HAR doesn't record WebSocket frames. If `list_network_requests` shows a websocket, fall back to mitmproxy.
- **GraphQL.** If the API is GraphQL, har-to-openapi collapses everything into `POST /graphql`; group by `operationName` yourself.
- **Mobile UA side effects.** The iOS UA may trigger "get the app" banners or a different layout; record that.
- **Session expiry.** If the session expires mid-run, the agent should stop and ask the user to log in again. It must never type credentials.

### Sources
- https://github.com/ChromeDevTools/chrome-devtools-mcp (also checked with `--help` on the cached 1.14.0 package; tool schemas inspected live)
- https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/tool-reference.md
- https://developer.chrome.com/blog/remote-debugging-port
- https://code.claude.com/docs/en/chrome
- https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context
- https://playwright.dev/docs/mock#recording-a-har-file
- https://playwright.dev/docs/auth
- https://playwright.dev/docs/emulation
- https://github.com/jonluca/har-to-openapi
- https://github.com/glideapps/quicktype
- https://github.com/apple/swift-openapi-generator
- https://github.com/alufers/mitmproxy2swagger
- https://docs.mitmproxy.org/stable/
- https://github.com/gitleaks/gitleaks