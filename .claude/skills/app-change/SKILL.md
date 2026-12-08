---
name: app-change
description: Use for any change to the Lift app in this repo (new feature, UI/design polish, bug fix) that should end up on the user's iPhone. Covers the logic→test→simulator→measure→commit→phone loop, the sim tool, the RP design reference and data-safety rules.
---

1. Read `docs/APP-DEV.md` (the loop, `npm run sim`, gotchas) and, for anything visual, `docs/DESIGN.md` (measured RP specs; references in `research/sources/rp-screens/`).
2. Logic in `app/src/core/` with tests; UI in `app/src/views/` (reusable pieces in `ui/`) with co-located CSS. Follow the patterns in `docs/APP-DEV.md` (store `act()`, `href.*`, `openSheet`).
3. Verify yourself in the simulator (`npm run sim -- --build ...`): screenshot, measure with `box()`, and E2E with `tap()` + relaunch. Never ask the user to test.
4. `npm test`, commit (no personal data: the repo is public), push.
5. `npm run phone` (backs up the phone's data first). If the phone is locked or untrusted, ask the user for that one step.
6. Record new product decisions in `STATE.md`; ask the user before making ones that change behavior.
