# Research report: going from an existing app to a spec to a reimplementation with LLM agents (black-box), for an RP Hypertrophy to SwiftUI clone

Audience: the agent designing the overall strategy. Sources are inline. "→ Rec" marks a recommendation for this project.

---

## 1. Spec-driven development (SDD) frameworks and agent app-cloning reports

**What each framework prescribes:**
- **GitHub Spec Kit** ([repo](https://github.com/github/spec-kit), [MS blog](https://developer.microsoft.com/blog/spec-driven-development-spec-kit))
  - Main artifacts: `.specify/memory/constitution.md` (rules that never change), then `specs/NNN-feature/{spec.md, plan.md, tasks.md}`.
  - The flow it recommends is constitution → specify (what/why) → clarify → plan (how/stack) → tasks → analyze (checks spec, plan, tasks and constitution against each other) → implement.
  - spec.md stays technology-agnostic; plan.md is where the stack is chosen. This split fits "web original → SwiftUI target" well.
- **AWS Kiro** ([concepts](https://kiro.dev/docs/specs/concepts), [requirements-first](https://kiro.dev/docs/specs/feature-specs/requirements-first/))
  - Artifacts per feature: `requirements.md` (user stories plus acceptance criteria in **EARS**), `design.md` (architecture, sequence diagrams), `tasks.md` (discrete, trackable tasks).
  - Three variants: requirements-first, design-first, and Quick Spec (no approval gates).
- **EARS** ([Wikipedia](https://en.wikipedia.org/wiki/Easy_Approach_to_Requirements_Syntax), [RE'18 overview](https://sites.google.com/vierhauser.net/ears2018/overview-of-ears)) has five patterns:
  - Ubiquitous: "The system shall…"
  - Event-driven: "WHEN… the system shall…"
  - State-driven: "WHILE…"
  - Optional feature: "WHERE…"
  - Unwanted behaviour: "IF… THEN…"
  - → Rec: write every observed behavior as EARS with an evidence ID. Each WHEN/IF clause maps directly to a test.
- **OpenSpec (Fission AI)** ([overview](https://deepwiki.com/Fission-AI/OpenSpec))
  - Living specs in `openspec/specs/<capability>/spec.md`.
  - Changes go in `openspec/changes/<id>/{proposal.md, design.md?, tasks.md, specs/...}` as **delta specs** (ADDED/MODIFIED/REMOVED), merged into the living specs on archive.
  - → Rec: this is the best fit for incremental discovery across many sessions. Each exploration session produces a delta against a living spec instead of rewriting it.
- **BMAD** ([kb](https://app.unpkg.com/bmad-method@4.35.0/files/bmad-core/data/bmad-kb.md))
  - Persona agents in sequence: Analyst, PM (writes the PRD), Architect, PO (runs a checklist, then shards the PRD and architecture into `docs/prd/`, `docs/architecture/`), SM (drafts self-contained story files), Dev.
  - The idea worth taking is **sharding**: each implementer session loads only its story file plus the relevant shards. The project claims about 90% token savings.
- **Tessl** ([launch](https://tessl.io/blog/tessl-launches-spec-driven-framework-and-registry/)) aims for "spec-as-source." Its useful pattern (via the spec-as-source plugin) is `targets` (file ownership) plus `[@test]` links, so every spec clause names the test that proves it.
- **Independent critique:** Böckeler ([martinfowler.com](https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)) sorts tools into spec-first / spec-anchored / spec-as-source. Her findings:
  - Generated markdown is "very verbose and tedious to review."
  - Agents "frequently… not follow all the instructions," and sometimes duplicated existing classes despite research notes saying they existed.
  - Regenerating from the same spec is non-deterministic.
  - → Rec: keep specs terse and machine-checkable (JSON/YAML plus EARS lines), and enforce them with tests, not prose.

**App-cloning reports (anecdotal, 2026):**
- **REA plus Claude Code** ([MG-Cafe write-up](https://mg-cafe.github.io/blog/reverse-engineer-anything-claude-code/), [repo](https://github.com/morluto/rea)):
  - Claude Code alone (about $12) got card order wrong, duplicated a section, missed features, and left buttons that did nothing.
  - With structured feature discovery (about $40) it got order and features right but the visual polish was weaker.
  - Both runs missed an animated 3D element.
  - Lessons:
    - Inventory "every section, label, color and data item top-to-bottom" first.
    - Explicitly list animated or custom-drawn elements.
    - Require every control to respond.
    - Do a section-by-section visual diff against the live app.
    - Ask for evidence and a list of unknowns.
    - "The rebuild has a gap exactly where the original does something the spec never described."
  - → Rec: coverage of the spec is the bottleneck, not code generation.
- **Website-cloner skills** ([example](https://github.com/Mood-Global-Services/How-to-Clone-Website---Claude-Skills)): recon screenshots at 1440px and 390px, design tokens taken from `getComputedStyle()` rather than estimated, per-section spec files, parallel builder agents, and a QA loop. All of these cover visual fidelity only; none covers API or logic.
- **Greenfield plugin** ([repo](https://github.com/prime-radiant-inc/greenfield)):
  - Pipeline: evidence (`raw/`) → feature inventory → behavioral specs, user journeys and contracts → gap gate ("every user-facing surface captured") → test vectors and acceptance criteria → sanitization → fidelity check (did sanitization drop behavior?).
  - Outputs: `output/{specs,test-vectors,validation}` and `provenance/`.
  - → Rec: copy this layering directly.

## 2. Clean-room / black-box methodology

- **Classic model:** the Phoenix/Compaq BIOS work ([Wikipedia](https://en.wikipedia.org/wiki/Clean-room_design)). A "dirty" team observes and writes a spec; a lawyer-reviewed spec crosses the wall; a "clean" team implements; the interactions are kept as an audit trail.
- **Current status with agents:**
  - Willison on the chardet rewrite ([post](https://simonwillison.net/2026/Mar/5/chardet)): exposure to the original defeats the "clean room" claim.
  - Reed Smith ([blog](https://www.reedsmith.com/our-insights/blogs/technology-law-dispatch/102nbig/clean-room-coding-in-the-age-of-ai-who-owns-the-code/)): the law is unsettled, and trade-secret and patent claims apply independently of copyright.
  - Here the "source" is the running UI and its traffic, not code, so the realistic risks are copying copyrighted assets and content (exercise videos, descriptions, branding) and ToS violations, not code copying.
- **Enforced separation, not prompted:** clean-room-skill ([ARCHITECTURE.md](https://cdn.jsdelivr.net/npm/clean-room-skill@0.6.1/docs/ARCHITECTURE.md)) defines these roles:
  - Contaminated analyst.
  - Sanitizer (no source access).
  - Clean architect and implementer (source-denied).
  - Separate OS roots, and hooks that block cross-domain reads.
  - A leakage scanner (`check-artifact-leakage.py`), schema-validated handoff packages with SHA-256 checks, and "discovery leads" that block a coverage sign-off until resolved.
  - Its own docs say "prompt instructions alone do not form a boundary."
  - A Korean REA guide ([wikidocs](https://wikidocs.net/451185)) notes that when the same agent writes the spec and implements it, there is no separation. Fix: give an implementer subagent only the requirements file.
  - → Rec:
    - Observer sessions have browser MCP tools and write only to `observations/` and `spec/`.
    - Implementer sessions have no browser tools (enforce with a Claude Code settings deny-list or hooks) and read only `spec/` and `fixtures/`.
    - Questions travel back as "delta tickets."
- **Characterization / golden master** (Feathers; [Wikipedia](https://en.wikipedia.org/wiki/Characterization_test), [SO blog 2026](https://stackoverflow.blog/2026/10/22/the-regression-tests-nobody-writes-capturing-how-software-actually-behaves/)):
  - Record real input→output.
  - Normalize away volatile fields (timestamps, IDs), and only those.
  - Recorded bugs become the baseline, so mark known-weird behavior explicitly.
- **Differential testing** ([freeCodeCamp](https://www.freecodecamp.org/news/differential-testing-legacy-migration/)):
  - Run the same inputs through the original and the clone, normalize both, diff, and triage each difference as a bug, an intended change, or a representation difference.
  - Use tolerances rather than exact equality for floats and rounding.
  - Use AI only to classify divergences, never to decide which side is right.
  - → Rec: the oracle is the live web app. Store the captured request/response pairs as fixtures. Swift unit tests replay the inputs through the clone's domain layer and compare against the recorded outputs.

## 3. Automated GUI exploration and screen/state models

- **Crawljax** ([TWEB paper](https://people.ece.ubc.ca/amesbah/resources/papers/tweb-final.pdf)):
  - Builds a **state-flow graph**: nodes are runtime DOM states, edges are events (element plus action).
  - State equivalence is decided by DOM comparison, with "oracle comparators" stripping volatile parts first.
  - Pitfall: equivalence strictness controls graph size. Lists with different item counts become separate states unless normalized.
- **State-abstraction study (2026)** ([arXiv 2606.16650](https://arxiv.org/html/2606.16650v1)):
  - No single abstraction wins. Model-based crawlers want strict, fine-grained abstractions; coarse embedding-based ones stop exploration early.
  - Metrics used: state coverage, branch coverage, and unique console errors (the latter two correlate weakly).
  - For LLM explorers, a short **functionality-level history** (about 5 steps) worked best. Full state history hurt coverage and cost about 20× more.
- **LLM-Explorer** ([arXiv 2505.10593](https://arxiv.org/html/2505.10593)):
  - Builds an **Abstract Interaction Graph**. Abstract states group screens that serve the same set of functions; they are merged by a rule (same element set after removing text, selection and scroll), which beat LLM-based matching.
  - Abstract actions carry type, elements, a flag (unexplored/explored/ineffective) and an LLM-summarized function.
  - Key point: use the LLM to **maintain knowledge**, not to pick every action. Cost was $0.11 per app versus $16 for DroidAgent.
- **ActionEngine** ([arXiv 2602.20502](https://arxiv.org/html/2602.20502v1)):
  - Offline crawler produces a YAML **state machine** M=(S,O,T).
  - A state is identified by its signature of static and dynamic "atoms" (template, not data), so graph size grows with templates, not records. Reddit came out at about 20–30 states and 100–150 transitions.
  - Operations are validated by executing them and checking that the state ID changes as expected.
- **AutoDroid** ([arXiv 2308.15272](https://arxiv.org/html/2308.15272v4)): explores randomly, builds a UI transition graph, then has the LLM summarize what each element does into a memory. **AutoE2E** ([arXiv 2408.01894](https://arxiv.org/html/2408.01894v1)) infers *features* from action chains and reports 79% feature coverage versus Crawljax's 12%. Measure **feature coverage**, not only screen coverage.
- **Active automata learning:** LearnLib / [ALEX](https://github.com/LearnLib/alex) / AALpy ([paper](https://link.springer.com/article/10.1007/s11334-022-00449-3)) infer Mealy machines from web UIs or APIs. This fits small, well-bounded stateful flows, such as the workout-day lifecycle (planned → in-progress → set logged → feedback prompted → completed), not the whole app.
- **Tooling notes for the browser MCPs:**
  - Chrome DevTools MCP `take_snapshot` returns an accessibility-tree text with uids. Uids go stale after DOM changes, so re-snapshot before acting.
  - `list_network_requests` and `get_network_request` return bodies, and can save a body to a file ([tool reference](https://glama.ai/mcp/servers/@ChromeDevTools/chrome-devtools-mcp/blob/505089c2884428ef7d040a36dd0b50ee30f0e623/docs/tool-reference.md)).
  - Anthropic found that Puppeteer cannot see native `alert()` modals ([harness post](https://anthropic.com/engineering/effective-harnesses-for-long-running-agents)). Watch for `handle_dialog`.
- **→ Rec: maintain `model/screens.yaml`.** Each screen record holds:
  - id (template-level) and route pattern
  - signature (landmark roles plus key accessible names)
  - static and dynamic regions
  - actions: each with element, effect, target screen or modal, the API calls it triggers, and a status of unexplored, explored or ineffective
  - links to the screenshot and accessibility-snapshot paths
  - variants: empty, loading, error, and data-dependent states such as deload week or first week
- **→ Rec: coverage metrics.**
  - Count of actions still unexplored; done = 0.
  - Count of distinct API endpoints seen versus endpoints referenced in the JS-observable traffic.
  - The share of EARS requirements that have both evidence and a test.
  - Modals, menus, settings toggles, and responsive breakpoints listed explicitly. These are where crawlers and clones miss most.

## 4. Inferring the API and data model from traffic

- **mitmproxy2swagger** ([repo](https://github.com/alufers/mitmproxy2swagger)):
  - Takes HAR or mitmproxy flows → OpenAPI 3.0 in two passes:
    1. Generates a candidate list of paths prefixed `ignore:`.
    2. You curate paths and parameterize IDs, then rerun to get schemas.
  - Merges into an existing file, which suits incremental work.
  - The Rust rewrite [mitm2openapi](https://docs.rs/crate/mitm2openapi/0.5.1) has `discover` → curate → `generate`, `--param-regex`, and a heuristic for spotting path IDs from cross-request variability.
- **Other HAR→OpenAPI tools:**
  - [har-to-openapi](https://npmjs.com/package/har-to-openapi) (JS/CLI).
  - [traffic2openapi](https://pkg.go.dev/github.com/grokify/traffic2openapi) (HAR, Playwright or proxy input; infers path, query and schema).
  - Optic ([capture docs](https://useoptic.com/docs/capturing-traffic/har-postman)) can verify or update a spec against new traffic (`optic capture --update`). It is now part of Atlassian and its activity looks low.
  - Akita is now the Postman Insights agent ([Postman](https://blog.postman.com/postman-acquires-akita-for-automated-api-observability/)). It is eBPF-based and server-side, so it does not apply here.
- **JSON → types:** [quicktype](https://quicktype.io/swift) produces **Swift Codable** directly. It unifies types across many samples in a directory and marks fields missing from some samples as optional. Genson produces a JSON Schema from merged samples.
- **Pitfalls:**
  - A field can be optional only because your samples happened to lack it, and nullable is not the same as absent.
  - Enums are under-sampled (quicktype may give a string or an enum depending on how many samples it sees).
  - Number types: int versus double for weights such as 22.5.
  - Dates, and IDs as strings versus ints.
  - Polymorphic arrays.
  - Auth headers and tokens leaking into fixtures; scrub them.
  - SPAs batch or cache. Capture with the cache disabled and from a fresh login, and record the app version (bundle hash or `x-version` header) with each capture.
- **→ Rec: data pipeline.**
  1. Each exploration session exports bodies: `get_network_request` to files, or `evaluate_script` hooking `fetch`/XHR into an array dumped as HAR-like JSON.
  2. Store them as `captures/<date>/<flow>.json`.
  3. Run mitm2openapi or har-to-openapi to get `api/openapi.yaml`, with curated path params.
  4. Run quicktype `--lang swift` over all samples per endpoint to get the initial Codable models.
  5. A human or agent writes `domain-model.md` (entities, relationships, invariants, enum value tables with the observed values). The domain model for SwiftData/Core Data comes from this, not 1:1 from wire DTOs.

## 5. Inferring opaque business logic (RP's progression engine)

- **Prior knowledge is legitimately available:** RP's help center ([how the app determines weight/reps/sets](https://help.rpstrength.com/hc/en-us/articles/32600173777815-How-does-the-app-determine-when-to-add-weight-reps-and-sets); it returns 403 to automated fetch, so read it in the browser). From search snippets:
  - Pump, soreness and workload ratings drive **set volume**. Weak pump, low soreness and "easy" add sets; strong pump, soreness that stops recovery, and "barely manageable" cut them.
  - Feedback is recalculated after every session.
  - Load rises "a few percent" per week; if the next plate or dumbbell increment is too big, a rep is added per set instead.
  - The final week is a deload built from prior volumes.
  - Users report phase-dependent behavior (reps-first, then load-first).
  - → Rec: treat these as hypotheses, H1…Hn, in `logic/hypotheses.md`, each with planned experiments.
- **Method: designed experiments against the oracle.**
  - Use a throwaway test account. Create mesocycles and log controlled inputs: vary a single factor (pump/soreness/workload/joint pain, reps achieved versus target, RIR, equipment increment, exercise type, week index) and hold the rest constant.
  - Use [Microsoft PICT](https://github.com/microsoft/pict) for pairwise designs and boundary-value analysis on increments.
  - Record every trial as a row in `logic/experiments.csv`: inputs, prescribed sets/reps/load for the next session, raw response JSON path, app version.
  - Look for whether computation happens **client-side**, i.e. whether the next-week values appear in a POST response or only after a GET. If the server computes them, you can drive experiments through the API with the user's own session; if the client computes them, you must observe through the UI. Black-box rules exclude reading the bundle either way.
- **Fitting:**
  - Categorical rules: fit a decision tree (`sklearn` `DecisionTreeClassifier` plus `export_text`) to get a **decision table**, then hand-verify each leaf with fresh experiments.
  - Numeric load and rep progressions: use [PySR](https://arxiv.org/abs/2305.01582) symbolic regression; it works best with few features. Expect a percentage-plus-rounding-to-increment structure, so test rounding modes explicitly.
  - Daikon-style invariants: for example, sets never exceed X, and a deload is about 50% of volume.
- **Agent pitfall:** in FIND ([arXiv 2309.03886](https://arxiv.org/html/2309.03886v3)), LLM "scientist" agents that hypothesize, experiment and revise still mis-describe about half the functions, typically capturing global behavior but **missing local details**: edge cases, thresholds, rounding. → Rec: every inferred rule needs held-out confirmation trials plus explicit boundary probes. Unknown regions get logged as `UNRESOLVED`, not guessed.
- **Verification in Swift:**
  - Encode `experiments.csv` as parameterized Swift Testing cases (golden master).
  - Add property and metamorphic tests ([metamorphic testing overview](https://en.wikipedia.com/wiki/Metamorphic_testing)), e.g. worse recovery feedback never yields more sets, and load is monotone in weeks absent negative feedback.
  - Model-based stateful tests in the style of [Hypothesis RuleBasedStateMachine](https://hypothesis.readthedocs.io/en/latest/stateful.html) (SwiftCheck in Swift) run random event sequences against both the clone engine and a simple reference model derived from the decision table.
  - Never let the implementer edit expected values; only observers may.

## 6. Making context survive across sessions

- **Anthropic long-running harness** ([post](https://anthropic.com/engineering/effective-harnesses-for-long-running-agents)):
  - An initializer writes `init.sh`, `claude-progress.txt`, the first git commit, and a **JSON feature list** (200+ items: `category`, `description`, `steps[]`, `passes:false`).
  - Agents may only flip `passes`. JSON was chosen because models tamper with it less than with Markdown. The prompt says "unacceptable to remove or edit tests."
  - Each session: `pwd` → git log and progress file → pick the highest-priority failing item → smoke-test end to end → one feature → commit plus a progress update.
  - Failure modes it fixed: one-shotting, declaring the project done too early, marking features passing based only on unit tests or `curl` (fixed by testing through browser automation "as a human user").
- **Harness design follow-up** ([post](https://anthropic.com/engineering/harness-design-long-running-apps)):
  - Planner, generator and evaluator agents, with "sprint contracts" (done-criteria agreed before coding) and communication through files.
  - "Out of the box, Claude is a poor QA agent": it rationalizes approval, so tune the evaluator prompt against its logs.
  - Use context resets with structured handoffs, versus compaction, depending on the model.
- **BMAD sharding / OpenSpec deltas** (above): each session loads one story or shard, not the whole spec.
- **→ Rec: a concrete ledger set.**
  - `STATE.md`: phase, last session summary, next actions; overwritten each session and kept short.
  - `ledger/coverage.json`: screens, actions, endpoints and requirements, each with `status` (unexplored / observed / specified / implemented / verified) and evidence paths. Machine-checked by a script that prints the gaps.
  - `ledger/features.json`: Anthropic-style, with `passes` flags only.
  - `ledger/questions.json`: discovery leads or delta tickets, each with an owner role (observer or implementer).
  - `ledger/decisions.md`: append-only ADRs for intentional deviations from the original (iOS idioms, offline-first, no server).
  - Evidence store: `observations/<screen-id>/{snapshot.txt, screenshot.png, network/*.json}` with app version and date.
  - Spec: `spec/constitution.md`, `spec/capabilities/<cap>/spec.md` (EARS plus evidence IDs plus test IDs), `api/openapi.yaml`, `model/screens.yaml`, `logic/{hypotheses.md, experiments.csv, rules.md}`, `fixtures/`.
  - Session protocol:
    1. Read `STATE.md` and the coverage-script output.
    2. Claim one ledger item.
    3. Work.
    4. Update the ledger, then STATE.
    5. Commit.
  - Run spec sessions and build sessions in separate worktrees; implementers' tool permissions deny the browser MCPs.
  - Gate: an independent evaluator session compares the SwiftUI app (via the Xcode simulator MCP or XCUITest screenshots) against the stored screenshots and the EARS list, and must cite failing evidence. Self-grading is not accepted.

---

### Main pitfalls

1. Spec coverage gaps, not codegen, cause most clone defects. Use an explicit unexplored-action count, and inventory modals, settings, empty/error states and animations.
2. State explosion or merging from naive DOM equality. Use template-level signatures.
3. Field optionality and enums under-sampled in inferred types.
4. Agents misjudge rule boundaries and rounding (FIND) and grade their own work too generously. Use held-out trials and a separate evaluator.
5. Verbose spec markdown gets ignored. Keep specs terse, structured and test-linked.
6. Observer/implementer separation must be enforced by permissions, not prompts.
7. The app changes over time. Stamp every capture with a version and re-verify fixtures before trusting old ones.
8. Don't copy RP's proprietary content: exercise videos, descriptions, branding, premade program templates. Spec the behavior and structure, and author or replace the content.
