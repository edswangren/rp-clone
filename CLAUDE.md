# rp-clone

Free reimplementation of RP Hypertrophy's weekly weight/rep prescription. Overview: @README.md. Current status and decisions: @STATE.md.

## Commands

- `npm test`: all model tests (Node ≥ 22, no deps). Must pass before any commit.
- `npm run test:coverage`: keep `model/progression.js` at 100% line and branch coverage.
- `npm run flatten`: `data/raw/export/rp-training-data.json` → `data/raw/sets.csv`.
- Analysis scripts: `python3 -I tools/analysis/<script>.py` (stdlib only; read `data/raw/sets.csv`).

## Rules

- `model/SPEC.md` is the contract and `model/progression.js` is the reference. Change them together. A rule change must keep `model/replay.test.js` at or above its asserted accuracy.
- `progression.js` stays dependency-free, with no `import`/`export` (it must paste into Google Apps Script). Keep the `module.exports` guard at the end.
- Describe progression in RIR terms: each week is one step harder (+1 rep ≈ −1 RIR ≈ +2.5% load). Never call RIR "ignored"; the user rejects that framing.
- Stay faithful to RP's observed behavior. Skipped sets never progress; they carry the last completed performance forward.
- Never commit `data/raw/` (personal training data) or `research/sources/` (third-party text). Both are gitignored; keep them that way.
- RP web app (training.rpstrength.com) is read-only. The user logs in themselves; never touch credentials or change data in the app. To refresh data, use `/refresh-rp-export`.
- `archive/` is history only; don't build on it.
