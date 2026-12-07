# rp-clone

Free reimplementation of RP Hypertrophy's weekly weight/rep prescription. Start with README.md (overview, API usage, data layout). Current status, program and decisions: @STATE.md.

## Commands

- `npm test`: all tests (Node ≥ 22.8, no deps). Must pass before any commit.
- `npm run test:coverage`: fails below 100% line/branch/function coverage of `model/`.
- `npm run flatten`: `data/raw/export/rp-training-data.json` → `data/raw/sets.csv`.
- `python3 -I tools/analysis/<script>.py`: inference scripts (stdlib only; read `data/raw/`).
- `/refresh-rp-export`: re-download the RP export through Chrome (RP allows one new export per 24 h).

## Rules

- `model/SPEC.md` is the contract and `model/progression.js` is the reference. Change them together. A rule change must keep `model/replay.test.js` at or above its asserted accuracy.
- `progression.js` stays dependency-free: one global `RP`, no `import`/`export` (it must paste into Google Apps Script). Export-format parsing belongs in `model/rp-export.js`, not in `progression.js`.
- Describe progression in RIR terms: each week is one step harder (+1 rep ≈ −1 RIR ≈ +2.5% load). Never call RIR "ignored"; the user rejects that framing.
- Stay faithful to RP's observed behavior. Skipped sets never progress. Product choices listed under "Undecided" in SPEC §13 belong to the user: ask, don't decide.
- Never commit `data/raw/` (personal training data) or `research/sources/` (third-party text). Both are gitignored.
- RP web app (training.rpstrength.com) is read-only. The user logs in themselves; never touch credentials or change data in the app.
- `archive/` is history only; don't build on it.
