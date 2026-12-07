> **Superseded (2026-12-06).** This native-iOS-clone plan was dropped in favor of a minimal reimplementation of RP's progression model (see `/model`). Kept for history only.

# Strategy: RP Hypertrophy → native iOS clone (black-box)

Status: **DRAFT — pending user decisions (§9)**. Audience: the user + every future agent session.
Evidence for every claim here: `research/reports/01..03-*.md`.

## 0. Goal & constraints

- **Goal:** an implementation-ready spec package for a slimmed-down native SwiftUI clone of RP Hypertrophy's *functionality*. Implementation is a later phase that consumes only the spec package.
- **Oracle:** the live web app at `training.rpstrength.com`. RP says it is the same product as the iOS app; the native app appears to be a thin shell (research/02 §1).
- **Black-box only:** we observe the rendered UI, the DOM/a11y tree, and network JSON from our own logged-in session.
  - We never read, deobfuscate, or decompile the JS bundle or the iOS binary. Apple's EULA forbids reverse-engineering the iOS app.
  - RP's ToS has no automation clause. Pace stays human-like, on the user's own account.
- **Content:** we clone behavior and structure only. RP's videos, exercise descriptions, template contents, branding, and help text are not copied into the product. The clone ships its own content.
  - `research/sources/` (RP's help center and changelog text) stays gitignored and is used for reference only.

## 1. Core insight from prior art

Codegen is not the bottleneck; **spec coverage is**. "The rebuild has a gap exactly where the original does something the spec never described" (research/01 §1). Everything below exists to:

1. make coverage measurable,
2. make every spec line traceable to evidence,
3. make every inferred rule falsifiable,
4. keep context alive across many sessions.

## 2. What we already know (head start)

- **Public docs are rich:**
  - 116 help-center articles, pulled via Zendesk's public JSON API.
  - The full release changelog, v0.1 (Jan 2023) → v1.3.48 (Nov 2026).
  - Both are in `research/sources/`.
  - research/02 distills them into a feature inventory, the feedback-prompt rules, and a qualitative description of the progression logic.
- **API shape is partly public**, through a third-party exporter:
  - Bearer token, `GET /api/training/bootstrap`, `GET /api/training/mesocycles/{key}`.
  - Meso → weeks → days → exercises → sets; "micro" is the internal word for a week.
  - Unverified until we capture.
- **The progression algorithm is the crux:**
  - Qualitative rules are published.
  - Exact mappings are not: feedback → set delta, load % and rounding, rep targets on weight override, deload fractions, RIR schedule for N-week mesos, and tier differences.
  - These come only from designed experiments (§5, phase P5).
- **Prior-art engines worth studying (design reference only):**
  - `rskerlak/hypertrophy-app`: rule config plus 225 tests.
  - `WhyAsh5114/MyFit`: AGPL. Don't copy code.
  - Liftosaur's "RP Hypertrophy v4" script.

## 3. Roles (separated by tool permissions, not by prompts)

| Role | Tools | Reads | Writes |
|---|---|---|---|
| **Observer** | browser (chrome-devtools-mcp), capture scripts | STATE, ledger, screens.yaml | `capture/**`, `observations/**`, ledger status |
| **Analyst** (spec writer) | no browser | `capture/redacted`, `observations`, research | `spec/**`, `api/**`, `domain/**`, `design/**`, ledger |
| **Experimenter** | browser | `logic/hypotheses.md`, experiment plan | `logic/experiments.csv`, `logic/runs/**` |
| **Auditor** (cold reader) | read-only, no browser | `spec/**` only | `ledger/questions.json` (gaps) |
| **Implementer** (later) | Xcode, no browser | `spec/**`, `fixtures/**` only | `app/**` |

- **Why bother for a personal clone:** the point is not legal cover. An implementer or auditor that *cannot peek* at the app surfaces every gap in the spec as a question, which forces completeness.
- **Enforcement:** use a `.claude/settings` deny-list for browser MCP tools in Analyst, Auditor, and Implementer sessions, or run those sessions in a worktree without the MCP.
- Strictness is a user decision (§9 Q3).
- **Parallelism:** the browser is a single shared resource, so capture is serial. Analysis, spec writing, and auditing parallelize across subagents, one capability per agent.

## 4. Repo layout (the spec package = everything except `capture/raw`, `research/sources`)

```
STATE.md                    # ≤40 lines: current phase, last session, next 3 actions. Overwritten each session.
docs/STRATEGY.md            # this file
research/reports/           # desk research (done)
research/sources/           # gitignored RP text (help center, changelog, ToS)
capture/                    # Observer workspace (see research/03 §8)
  scripts/ browser.mjs redact.py tokens.js  (+ coverage.py, extract-samples.sh — to write)
  raw/        (gitignored)  har/ bodies/
  redacted/har/
  screens/<NNN-area-screen--state>/{viewport.png,full.png,a11y.txt,dom.html,meta.json}
  tokens/<screen>-{light,dark}.json
  routes.json
model/screens.yaml          # state-flow graph: screens(template-level) × actions → effects/targets/endpoints
api/openapi.yaml            # inferred (har-to-openapi) + overlay.yaml hand fixes; samples/<op>/*.json
domain/model.md             # entities, relations, invariants, enum tables w/ observed values
domain/models/*.swift       # quicktype output (starting point, not final)
logic/
  hypotheses.md             # H-001… each: claim, source, confidence, planned experiments, status
  experiments.csv           # one row per trial: inputs, outputs, app version, run path
  runs/<exp-id>/            # raw evidence per trial (redacted)
  rules.md                  # final decision tables + formulas, each linked to experiment IDs
fixtures/golden/*.json      # input→expected-output cases → become Swift Testing parameterized tests
design/
  tokens.json               # colors/type/spacing/radii (light+dark), from getComputedStyle histograms
  components.md             # component inventory w/ screenshot refs
spec/
  constitution.md           # platform, principles, intentional deviations (iOS idioms, offline-first, …)
  capabilities/<cap>/spec.md  # EARS requirements, each w/ evidence IDs + planned test IDs
ledger/
  coverage.json             # every screen/action/endpoint/requirement: status + evidence paths
  features.json             # Anthropic-harness style: {id, category, description, steps[], passes:false}
  questions.json            # open gaps/discovery leads: {id, raised_by, blocking, owner_role, status}
  decisions.md              # append-only ADRs
```

- **Status lifecycle** in `coverage.json`: `unexplored → observed → specified → verified-by-audit`. Implementation later adds `implemented → passing`.
- **Machine checks:** `capture/scripts/coverage.py` prints gap counts per status. "Done" is defined by these numbers, never by an agent's opinion.
- **JSON vs Markdown:** ledgers are JSON on purpose, because models tamper with JSON less (research/01 §6). Agents may only flip status fields and append evidence. They never delete rows.

## 5. Phases

Each phase has exit criteria. A phase spans one or more sessions; a session claims **one ledger item / area** and ends with ledger + STATE update + commit.

### P0. Bootstrap (1 session, mostly done)
- Done:
  - Repo, `.gitignore`, research reports, and sources.
  - Capture scripts drafted: launcher, redactor, token extractor.
- To do, after user approval (§9 Q4):
  - Install Playwright in `capture/`.
  - Register a project-scoped chrome-devtools-mcp attached to `:9222`.
  - `brew install gitleaks`.
  - Write `coverage.py`, the ledger skeletons, and `STATE.md`.
- The user logs in once, by hand, in the capture browser. The agent never touches credentials.
- **Smoke test:**
  1. Capture one screen end to end: screenshot, a11y tree, tokens, HAR.
  2. Redact it.
  3. Run gitleaks clean.
  4. Generate the OpenAPI stub.
- **Exit:** smoke test passes; user confirms the agent can see the logged-in home screen.

### P1. Seed inventory from desk research (1 session, Analyst)
- Convert research/02 into:
  - `ledger/features.json`: candidate features with an `in_scope: null` flag.
  - `logic/hypotheses.md`: H-001…, covering every progression claim and its confidence.
  - A first draft of `model/screens.yaml` listing *expected* screens, marked `unexplored`.
- **Exit:** user skims the features list. It is the menu for scoping.

### P2. Breadth crawl (2–4 sessions, Observer)
- **Goal:** every reachable screen and every action at template level, captured shallowly. No deep state permutations yet.
- **Per screen:** viewport + full screenshot, a11y tree, a `meta.json`, the endpoints it hit, and its actions (`unexplored|explored|ineffective`).
- **Rules:**
  - State identity is a template signature, i.e. landmarks + key labels with data stripped. Lists of different length are the same state.
  - Re-snapshot before every action, because uids go stale.
  - Use a short functionality-level history (~5 steps), not the full log.
- **Destructive actions** (end/delete meso, skip workout, reset) are inventoried but not executed until the experiment sandbox exists (Q2).
- **Exit:** the unexplored-action count is 0 for non-destructive actions, the endpoint list is stable across two consecutive sessions, and the screens and endpoints have been reconciled against the feature inventory.

### P3. Scope cut (1 short session, user)
- The user marks `in_scope` per feature using the P2 evidence (screenshots make this easy).
- Record platform decisions as ADRs:
  - offline/local-first vs backend vs iCloud sync
  - pixel-faithful vs iOS-native look
  - which content we author (exercise library!)
- **Exit:** `features.json` fully scoped, ADRs written.

### P4. Deep capture + spec per capability (≈1–2 sessions per capability; Observer then Analyst)
- **Candidate capabilities:**
  - meso creation (template/copy/scratch/builder)
  - planning board
  - workout logging
  - set types
  - feedback prompts
  - exercise management (replace/add/remove/reorder/custom)
  - notes
  - history/progress
  - settings
  - deload
- **Observer** walks each flow through every variant: populated, empty, first-week, deload, validation errors, modals/sheets/confirmations, dark mode, and loading/offline via `emulate` network conditions. Transitions are recorded with screencasts.
- **Analyst**, from that evidence:
  - writes `spec/capabilities/<cap>/spec.md` in **EARS**, every line carrying `[ev: screen-id | har#entry | exp-id]` and a planned test ID;
  - updates `screens.yaml`;
  - extracts API samples, then runs `har-to-openapi`, then `quicktype`;
  - writes `domain/model.md` entries, with enum tables built only from observed values. Fields that were never observed are marked `UNKNOWN`, not guessed.
- **Exit per capability:** all its coverage items are `specified`. An Auditor cold-read produces zero blocking questions, or the open ones are routed back to the Observer.

### P5. Progression-algorithm inference (longest; Experimenter + Analyst, iterative)
- **First, locate where computation happens.** Do the next-week targets appear in the response to the POST that logs feedback or finishes a workout, or only in a later GET?
  - Server-side means we observe outputs directly in JSON.
  - Either way we observe; we never read code.
- **Sandbox:** throwaway mesocycles, compressed time (log weeks back to back), deleted after harvesting (Q2).
- **Experiment design:**
  - one factor at a time, then pairwise (Microsoft PICT) across:
    - pump/soreness/volume/joint-pain
    - reps vs target
    - equipment increment
    - unit (lb/kg)
    - priority tier
    - meso length
    - set type
    - week index
  - **boundary probes** on every increment and threshold
  - the 10 starter tests are listed in research/02 §2
- **Record:** each trial is a row in `experiments.csv` plus redacted raw evidence in `logic/runs/`.
- **Fit:**
  - categorical rules → decision tree → a hand-verified decision table;
  - numeric progressions → candidate formulas with explicit rounding modes;
  - invariants → Daikon-style lists.
- **Guard against FIND-style errors** (agents get global behavior right and thresholds/rounding wrong):
  - every rule must pass **held-out confirmation trials** designed after the rule was written;
  - unresolved regions stay `UNRESOLVED` in `rules.md`.
- **Output:**
  - `logic/rules.md`;
  - `fixtures/golden/*.json`;
  - metamorphic properties, e.g. worse recovery feedback never yields more sets.
- **Exit:**
  - every in-scope hypothesis is `confirmed | refuted | unresolved-accepted-by-user`;
  - the golden fixtures cover every decision-table leaf;
  - the held-out accuracy is reported.

### P6. Design system (1–2 sessions)
- Run `tokens.js` on the key screens, light and dark. From that, write `design/tokens.json` and `design/components.md`, the latter mapping each web component to a SwiftUI analogue.
- How faithful to be follows the P3 ADR.
- **Exit:** every component seen in `screens.yaml` maps to a token-based spec.

### P7. Spec consolidation & gap gate (1–2 sessions)
- `coverage.py` reports zero gaps in scope.
- A fresh Auditor, with no browser and no prior context, cold-reads the whole `spec/` and drafts an implementation plan. Every question it raises is either answered in the spec or logged as a decision.
- Final artifacts:
  - `spec/constitution.md`
  - per-capability `tasks.md`, i.e. Implementer-ready story shards (BMAD-style), each self-contained
  - test plan mapping EARS → XCTest/Swift Testing → golden fixtures
- **Exit:** user accepts the spec package. This is the handoff to implementation.

### Implementation (sketch, out of scope here)
- Implementer sessions, without browser access, work through `features.json` one item at a time: test-first from the golden fixtures and EARS, then commit.
- A separate Evaluator session compares simulator screenshots (1179×2556, matching capture size) against `capture/screens/` and checks the EARS list. Self-grading isn't accepted.
- **Differential tests:** recorded API scenarios are replayed through the clone's domain layer and compared against the oracle's outputs, with tolerances.

## 6. Session protocol (every session, every role)

1. Read `STATE.md`, run `coverage.py`, then read `ledger/questions.json` for blockers.
2. Claim one item and say so in STATE.
3. Work. Observer sessions start `browser.mjs` with a session label. A session is one feature area, kept short, because the HAR is only written on clean close.
4. Redact, then gitleaks, then update the ledger (status + evidence), then STATE, then commit.
5. If the RP session has expired, **stop and ask the user to log in.** Never type credentials.
6. Stamp the app version (release-notes version, or the bundle hash from index.html) on every capture. RP ships often, so fixtures older than the current version get re-verified before anyone trusts them.

## 7. Toolchain (from research/03; tested on this machine)

- **Browser:** Playwright `launchPersistentContext` with:
  - `channel: 'chrome'` (the installed Chrome 158)
  - iPhone 15 Pro emulation
  - `recordHar`
  - `--remote-debugging-port=9222`
  - profile at `~/.rp-capture/chrome-profile`, outside the repo
- **Driver:** chrome-devtools-mcp with `--browserUrl=http://127.0.0.1:9222 --redactNetworkHeaders --maxNavigationSaved=25 --workspace=<repo>/capture`.
  - It writes bodies, screenshots, and snapshots to disk, so they stay out of context.
  - Its `emulate` call replaces *all* emulation; always pass the full viewport + UA.
- **Not used for capture:** claude-in-chrome (no bodies, can't emulate mobile, runs in the user's personal profile).
- **Post-processing:**
  - `redact.py`: keyed HMAC tags for secrets, JWTs, and emails.
  - `har-to-openapi@3.0.1`, then `quicktype@26.0.0 -l swift`.
  - `gitleaks` before each commit.
- **Fallbacks:**
  - mitmproxy, for WebSocket traffic, without touching keychain trust (`--ignore-certificate-errors-spki-list`).
  - For SSO: hand-launched Chrome plus a `connectOverCDP` response tap.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Google/Apple SSO blocks automated browsers | Use email login if available (Q1). Fallback: hand-launched Chrome + CDP |
| Experiments pollute the user's real training data | Separate account, or tagged throwaway mesos + cleanup (Q2) |
| App changes mid-project | Version stamps; re-verify fixtures; changelog watch |
| Spec gaps (animations, modals, empty/error states) | Explicit inventory rows; Auditor cold-read; unexplored-action count |
| Under-sampled enums and optional fields | Multiple samples per op; `presenceRatio`; mark `UNKNOWN` |
| Agent rationalizes "done" | Machine-checked ledgers; separate Auditor/Evaluator; JSON status flips only |
| Algorithm thresholds and rounding wrong | Boundary probes + held-out trials; `UNRESOLVED` allowed |
| Token or PII leakage into git | raw/ gitignored, redact.py, gitleaks, private repo |

## 9. Open decisions (user)

1. **Sign-in method** on your RP account: email/password, Apple, or Google? This decides the login setup.
2. **Experiment sandbox:** your real account with tagged throwaway mesos that get deleted afterwards, or a separate subscribed account?
   - Does the app allow a throwaway meso to coexist with your current one without disrupting it? To be verified in P2.
3. **Role separation strictness:**
   - (a) enforced by tool deny-lists, as recommended;
   - (b) prompt-only;
   - (c) none.
4. **Installs/config:**
   - Playwright in `capture/`
   - `npx` har-to-openapi/quicktype
   - `brew install gitleaks`
   - project `.mcp.json` entry for chrome-devtools-mcp attached to `:9222`
   - disable the plugin's default chrome-devtools server in this project
5. **Remote:** a private GitHub repo for this project, or local only?
6. **Deferred to P3, with evidence in hand:** feature scope, offline vs sync, visual fidelity, and content sourcing for the exercise library.
