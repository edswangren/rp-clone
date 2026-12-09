# rp-clone

Free reimplementation of RP Hypertrophy's weekly weight/rep prescription. Start with README.md (overview, API usage, data layout). Current status and decisions: @STATE.md. The user's personal program notes are local only, in `data/raw/PROGRAM.md` (gitignored).

## Commands

- `npm ci` once after cloning (Preact, esbuild). `npm test`: all tests, model + app (Node ≥ 22.8). Must pass before any commit.
- `npm run phone`: build the iOS shell and install it on the unlocked iPhone, plugged in or over Wi-Fi (backs up the phone's data to `data/raw/phone-backups/` first).
- `npm run sim -- [--build] [--reset] [--route '#/…'] [--js '…'] [--shot out.png]`: run the iOS shell in the booted simulator, drive it with JS, screenshot. App workflow: `docs/APP-DEV.md` (skill `app-change`); design specs: `docs/DESIGN.md`.
- `npm start`: build and serve the app locally; `npm run backup`: build `data/raw/app-import.json` for the app's Import.
- `npm run test:coverage`: fails below 100% line/branch/function coverage of `model/`; `npm run test:coverage:app`: the same for `app/src/core/` (branches ≥ 95%).
- `npm run flatten`: `data/raw/export/rp-training-data.json` → `data/raw/sets.csv`.
- `python3 -I tools/analysis/<script>.py`: inference scripts (stdlib only; read `data/raw/`).

## Shell commands: no approval prompts

The user does not want to approve commands. Complex shell lines trigger the safety check; simple ones don't. Every Bash call:

- **One plain command per call.** No `&&`, `;`, pipes or `cd`: the shell already starts in the repo root, so use paths relative to it, or absolute ones. Several independent commands = several Bash calls, in parallel.
- **No inline scripts.** No `python3 -c`, heredocs (`<<EOF`), `node -e`, `sed -i`, `awk` or `$VAR` expansion. Change files with Edit/Write. For a one-off script, Write it to the scratchpad, then run `python3 -I /abs/path/script.py` or `node /abs/path/script.mjs`.
- **Read with tools, not shell.** Read for files, Grep/Glob for searches (not `cat`, `grep`, `find`, `sed -n`).
- **Simulator JS:** anything beyond a short `--js 'return text(".x")'` goes in a scratchpad file (Write), run with `npm run sim -- --js-file /abs/path/check.js`.
- Screenshots: shrink with `sips -Z 900 in.png --out out.png` (no PIL), then Read.
- If a command still needs approval, split it further or use a dedicated tool instead of retrying it.

## Rules

- `model/SPEC.md` is the contract and `model/progression.js` is the reference. Change them together. A rule change must keep `model/replay.test.js` at or above its asserted accuracy.
- `progression.js` stays dependency-free: one global `RP`, no `import`/`export` (it must paste into Google Apps Script). Export-format parsing belongs in `model/rp-export.js`, not in `progression.js`.
- Describe progression in RIR terms: each week is one step harder (+1 rep ≈ −1 RIR ≈ +2.5% load). Never call RIR "ignored"; the user rejects that framing.
- Stay faithful to RP's observed behavior. Skipped sets never progress. Keep app logic (source-week choice, display, set counts) out of the model; see SPEC §13. Ask the user before making new product decisions.
- Never commit `data/raw/` (personal training data) or `research/sources/` (third-party text). Both are gitignored.
- The user has cancelled RP. The export in `data/raw/export/` is final; there is no RP app to query.
- `archive/` is history only; don't build on it.
- App logic goes in `app/src/core/` (pure, tested); views only render and call `act()`. Follow the patterns in `docs/APP-DEV.md`. The repo is public: never commit personal data.
