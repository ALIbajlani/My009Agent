# MASTER-PLAN-VALIDATION — MySubAgent 009 V2 plan vs. actual source

> PHASE 00 artifact. The master plan (`V2-MASTER-PLAN.md`) was **not modified**.
> Purpose: verify §4 expected context, classify every proposed improvement against real code, and record
> contradictions, missing requirements, and incorrect assumptions. Evidence: `CURRENT_ARCHITECTURE.md`,
> `STATE_MODEL.md`, `FEATURE_MATRIX.md`, `V2-GAP-ANALYSIS.md`, `TEST_BASELINE.md`.

## 1. Verification of §4 "Project context to verify"

| Plan expectation | Reality | Verdict |
|---|---|---|
| `ui/server.js` dashboard on 127.0.0.1:4317 | `.agent/ui/server.js`, `PORT = process.env.AGENT_UI_PORT || 4317`, host checks in `handleRequest` | CONFIRMED (path is `.agent/ui/server.js`) |
| `.agent/state/requests.json` current store | Present; 9 live records; JSON array | CONFIRMED |
| `.agent/state/events.jsonl` current event log | Present; 388 lines; companion-schema events only | CONFIRMED (but worker uses separate `worker-monitor.jsonl`) |
| `tools/requests.js` | `.agent/tools/requests.js` (125 lines) | CONFIRMED |
| `tools/worker.js` build/review/finish | `.agent/tools/worker.js` (571 lines) | CONFIRMED |
| `tools/route.js` model selection by points | `.agent/tools/route.js` (112 lines) | CONFIRMED |
| `task-planner.js`, `task-decomposer.js`, `safe-scheduler.js` | All present | CONFIRMED |
| `staged-parallel-integration.js`, `isolated-worktree-manager.js`, `worktree-file-guard.js` | All present | CONFIRMED |
| `async-claude-runner.js`, `graph-deps.js` | Both present | CONFIRMED (`graph-deps.js` not wired into worker) |
| `.agent/hooks/` — 5 hooks | 5 scripts, 9 registrations in `.claude/settings.json` | CONFIRMED (9 registrations, not 2/5 as some docs imply) |
| `.agent/memory/` — lessons, proposals, decisions | Implemented in code; live dir has only README (runtime data gitignored) | CONFIRMED (files absent until first run) |
| `companion/` — Electron + Three.js | Electron 45.0.0, three 0.186.1 | CONFIRMED |
| Lifecycle `pending → awaiting_approval → approved → running → built → reviewed → done` | Matches serial project/update happy path; misses parallel semantics, non-project fast-path, BLOCKER stuck state, failure/retry branches | PARTIAL — see F-MP-002 |
| Paths in plan text (e.g. `tools/worker.js`) | Real paths are `.agent/tools/worker.js` (and `.agent/ui/server.js`, `.agent/hooks/...`) | Path assumptions need prefix correction (F-MP-001) |
| Companion app version | `companion/package.json` version `0.1.0`; no root package/version; plan version 2.0.0 | CONFIRMED |

## 2. Classification summary of every proposed improvement

| Plan area / task | Classification | Notes |
|---|---|---|
| §7 state machine (all states/transitions) | NOT_IMPLEMENTED | 9 free-form statuses; no transition guard |
| Legacy status compatibility | REQUIRES_HUMAN_DECISION + NEEDS_REFACTORING | OPEN-03 |
| §8 SQLite, migrations, repositories, migration & export | NOT_IMPLEMENTED | JSON store only |
| SQLite runtime (`node:sqlite`) | REQUIRES_HUMAN_DECISION | Pinned Node v20 lacks it; v24 has it; `better-sqlite3` needs justification |
| §9 quality pipeline (9 stages) | NOT_IMPLEMENTED | Only optional `taskCheck` (npm-test/node-test) in serial+DAG case |
| §9 structured review JSON + invalid=ERROR | NOT_IMPLEMENTED (legacy first-line parser exists) | F-RV-001 |
| §9 review tied to tree/hash; changes after review | PARTIALLY_IMPLEMENTED | Serial `reviewedTree`; parallel commit head check; review stages files in serial |
| §9 same pipeline serial/parallel | NOT_IMPLEMENTED | Parallel has none + missing memory/escalation/prompt parity |
| §10 event envelope + required types | NOT_IMPLEMENTED | Two legacy streams with different schemas |
| Event store/replay/SSE | NOT_IMPLEMENTED | File logs only |
| Phase 01 `request.schema.json` | NOT_IMPLEMENTED | Only ad-hoc validation in `createRequest` |
| Phase 01 unify error format | NOT_IMPLEMENTED | `die()` text + `{error}` strings |
| Phase 01 acceptance criteria in plan | NOT_IMPLEMENTED | Plan is free markdown |
| Phase 01 plan versioning | NOT_IMPLEMENTED | Single plan per request; `setPlan` overwrites from any status |
| Phase 01 parallel build → reviewable tree/commit | ALREADY_IMPLEMENTED (partial) | Commit exists on `agent/<id>` (staging commit); worker-level test missing |
| Phase 01 `doctor.js` | NOT_IMPLEMENTED | No file |
| Phase 01 Node runtime documentation | PARTIALLY_IMPLEMENTED | `.cmd` pins v20; README says Node 20+; no agent-vs-target doc |
| Phase 02 persistence, migration, export | NOT_IMPLEMENTED | — |
| Phase 02 "corrupted JSON does not delete data" | ALREADY_IMPLEMENTED (JSON path) | `readRequests` throws; keep semantics in DB path |
| Phase 03 checkpoints, journal, heartbeat/lease, recovery, pause/resume/cancel/status, retry policy, failure classes, interrupted detection | NOT_IMPLEMENTED | Async runner timeout/kill already exists & tested |
| Phase 04 thin CLI + ExecutionEngine + strategies + stages + GitService/WorkspaceManager + providers + mock + event bus/store + server services | NOT_IMPLEMENTED | Parallel primitives exist and should be moved, not rewritten |
| Phase 04 "no direct git commands scattered" | NEEDS_REFACTORING | Git calls in worker, staged integration, worktree guard, hook, installer |
| Phase 05 quality engine + profiles + move SPFx rules + test pyramid + optional coverage | NOT_IMPLEMENTED | Hook change requires approval |
| Phase 06 context builder + adaptive router + escalation chain + budget manager + usage tracking + impact analysis | NOT_IMPLEMENTED (points router PARTIALLY matches) | `route.js` exists; `graph-deps.js` unused by worker |
| Phase 07 success memory, lifecycle, stats, ineffective persisted, expiry, top-5, search, dashboard API | PARTIALLY_IMPLEMENTED | Signed decisions, expiry (90d), top-5 injection, ineffective computed, distiller, proposal flow, revoke, prompt injection exist and are tested. Missing: success memory, evaluated/renew/revise/retire, per-rule stats, persisted ineffective, search API, dedicated read API, memory.* events, migration |
| Phase 08 SSE, timeline, task graph, diff viewer, inspector, history comparison, quality/usage/memory dashboards | NOT_IMPLEMENTED / PARTIALLY | Basic panel + telemetry + memory write APIs exist; no SSE/diff/pause-cancel endpoints |
| Phase 09 event contract, 10 new states, real data overlay, FPS modes, resource logging, restart restore | PARTIALLY_IMPLEMENTED | FPS tiers (12/30/60 + hidden pause) already partly done; companion independent of dashboard; demo/log-state exist; success rule preserved; new states/overlay/restore/resource metrics absent |
| Phase 10 installer profiles/DB/doctor, upgrade manager, multi-project, benchmark suite, docs, release notes, E2E | NOT_IMPLEMENTED / PARTIALLY | Installer copies + merges permissions; per-project copies give basic multi-project isolation; `AGENT_ROOT` in memory.js; docs drift |
| Definition of Done: all reports, no P0, parallel==serial, recovery tested, SQLite migration tested, mock E2E, doctor READY, docs, approval | NOT_IMPLEMENTED (target) | Baseline has 3 failing tests + open P0s |

## 3. Master-plan findings (contradictions, gaps, wrong assumptions)

### F-MP-001 — Plan file paths omit the `.agent/` prefix
- Category: Plan accuracy | Priority: P2 | Classification: NEEDS_REFACTORING | Complexity: S
- File path: `V2-MASTER-PLAN.md` §4, Phase 01, 08, 10 references; real paths `.agent/ui/server.js`, `.agent/tools/worker.js`, `.agent/hooks/...`, `install-agent.bat` at root and `.agent/tools/install-agent.js`
- Function name: n/a | Line number: plan L84–93, L441, L689
- Current behavior: Plan text writes `ui/server.js`, `tools/requests.js`, `tools/worker.js`, `install-agent.js`+`install-agent.bat` without prefix.
- Expected behavior: All paths in implementation docs/reports use actual `.agent/...` paths; Phase 10 task "Upgrade `install-agent.js` + `install-agent.bat`" should reference both real locations.
- Recommended improvement: Maintain a path glossary in `development/` (this file + `SOURCE_INVENTORY.md`) and use real paths in all phase reports.
- Dependencies: none.
- Supporting evidence: `SOURCE_INVENTORY.md`; repo listing.

### F-MP-002 — §4 lifecycle description is incomplete (parallel, BLOCKER, non-project)
- Category: Plan accuracy | Priority: P0 | Classification: NEEDS_REFACTORING | Complexity: S
- File path: `V2-MASTER-PLAN.md` L97–102; `.agent/tools/worker.js`, `.agent/tools/requests.js`
- Function name: n/a | Line number: plan L97–102
- Current behavior: Plan describes only serial happy path `pending → awaiting_approval → approved → running → built → reviewed → done`.
- Expected behavior: Plan should acknowledge (docs, not rewriting the plan): parallel path (`parallel-build` → `built` with `parallelStaged/parallelCommit` → `reviewed` → `done` without merge), BLOCKER stuck at `reviewed`, non-project kinds `pending → done|rejected`, failure path `→ failed`.
- Recommended improvement: Use `STATE_MODEL.md` as implementation reference for Phase 01; confirm coverage of all observed flows.
- Dependencies: F-SM-002.
- Supporting evidence: `STATE_MODEL.md` §3–5.

### F-MP-003 — §7 state machine lacks legacy compatibility and has producer/consumer gaps
- Category: State machine spec | Priority: P0 | Classification: NEEDS_REFACTORING | Complexity: M
- File path: `V2-MASTER-PLAN.md` §7 L173–216; `.agent/tools/worker.js`, `.agent/tools/requests.js`, `.agent/ui/server.js`
- Function name: n/a | Line number: plan L188–208; code as §STATE_MODEL
- Current behavior: Spec lists 22 states and a `TRANSITIONS` map that (a) has no `done` state although live data has 7 `done` records; (b) `merged` has no producer (worker never merges); (c) `verified→committed` timing differs serial vs parallel; (d) no `rework`/`cancelled` command exists; (e) `rejected→planning|cancelled` conflicts with terminal non-project rejection; (f) `cancelled`, `merged`, `timed_out`, `budget_exceeded` appear as targets but not keys (implicitly terminal — should be explicit); (g) `paused` resumes only via `paused→queued→running` (resume command must route via `queued`); (h) no transitions for crash during `validating`/`reviewing` (only `running→interrupted`); (i) §7 says every transition writes an event, but §10 has no generic state-transition event type.
- Expected behavior: A decision-complete state machine + legacy mapping + event types for transitions.
- Recommended improvement: Before implementing, get owner decisions on OPEN-03/04/05; extend `TRANSITIONS` with explicit terminal set and transition event type (e.g. `request.status.changed`); add unit tests per transition.
- Dependencies: OPEN-03, OPEN-04, OPEN-05.
- Supporting evidence: `STATE_MODEL.md` §7; `V2-MASTER-PLAN.md` L188–208, L368–376.

### F-MP-004 — §8 SQLite schema incomplete vs. real data and concurrency unspecified
- Category: Database spec | Priority: P1 | Classification: NEEDS_REFACTORING | Complexity: M
- File path: `V2-MASTER-PLAN.md` L219–298; `.agent/state/requests.json`; `.agent/ui/server.js`, `.agent/tools/worker.js`
- Function name: n/a | Line number: plan L230–288
- Current behavior: Schema omits fields listed in F-ST-004 (`kind, text, folder, result, verdict, reviewedTree, parallelStaged, parallelCommit, parallelBaseCommit, taskPlanFile, taskPlanHash, taskPlanStatus, completedTasks, usage, model, routing, taskCheck, decidedAt, name`), `tasks.id` global PK instead of `(request_id,id)`, `reviews` lacks tree/commit linkage, `plans` table has no `approved` tracking details, no `model_usage`/`checkpoints`/`approvals` tables (deferred "later"), and no writer/concurrency model (server process + worker process both write). Plan also says "Keep JSON as export/backup format" with no export path/retention spec beyond `tools/export.js`.
- Expected behavior: Migration maps all fields without loss; single-writer or WAL+busy_timeout policy; indexes for status/time; `model_usage` available by Phase 06 (before usage dashboard).
- Recommended improvement: Add a pre-Phase-02 schema gap task; choose WAL + busy_timeout or serialize writes through server/service; define `extra_json` fallback for unknown fields; include `model_usage`, `checkpoints`, `approvals` earlier if Phase 03/06 need them; specify backup retention.
- Dependencies: F-ST-004, OPEN-02.
- Supporting evidence: `V2-MASTER-PLAN.md` L230–298; live field inventory.

### F-MP-005 — Phase 01 requires "parallel == serial quality" before quality engine (Phase 05) exists
- Category: Phase sequencing | Priority: P0 | Classification: NEEDS_REFACTORING | Complexity: M
- File path: `V2-MASTER-PLAN.md` Phase 01 L435–436 vs Phase 05 L552–557
- Function name: n/a | Line number: plan L435–436, L552–557
- Current behavior: Phase 01 acceptance requires "Parallel and serial both run quality checks"; the 9-stage `quality-engine.js` is scheduled in Phase 05 (after core refactor Phase 04). Today serial only has optional `taskCheck` and parallel has none.
- Expected behavior: Clear minimal quality contract in Phase 01 (shared pre-review checks) that Phase 05 expands into the full 9-stage engine via profiles.
- Recommended improvement: Split: Phase 01 = shared step runner + parity (memory, escalation, `taskCheck`, same prompt) + pipeline result skeleton (`PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR`) recording available checks; Phase 05 = profiles + all nine stages + requirement acceptance. Document this split in Phase 01 plan/report. Alternatively move quality skeleton earlier (Phase 04).
- Dependencies: F-PAR-001, F-QP-001.
- Supporting evidence: `V2-MASTER-PLAN.md` L435–436, L552–563; `worker.js` L237–247, L347, L420–440.

### F-MP-006 — §10 event types missing transition and memory-lifecycle events; companion schema migration unaddressed
- Category: Event contract | Priority: P1 | Classification: NEEDS_REFACTORING | Complexity: S (spec) / M (impl)
- File path: `V2-MASTER-PLAN.md` L351–377; `.agent/hooks/companion-events.js`; `.agent/tools/worker.js`
- Function name: `eventFor`, `monitorEvent` | Line number: plan L368–376
- Current behavior: §10 lists 19 event types; §7 requires an event per transition but no `request.status.changed`/`request.updated` type exists; `memory.lesson.created` etc. exist but current memory has no events; companion tests consume the legacy `agent.status`/`task.started`/`task.ended` schema — no dual-write/compat plan in Phase 04/09.
- Expected behavior: Event catalog covering transitions, approval actions, pause/resume/cancel, quality stage results; compatibility strategy for companion.
- Recommended improvement: Define extended event type list in Phase 01 contract doc; Phase 04 emits canonical events and can keep legacy projection for companion until Phase 09; add contract tests.
- Dependencies: F-EVT-001, F-EVT-002.
- Supporting evidence: `V2-MASTER-PLAN.md` L368–376; live `events.jsonl`; `companion/test`.

### F-MP-007 — Phase 01 `doctor.js` checks DB which only exists in Phase 02
- Category: Phase sequencing | Priority: P2 | Classification: NOT_APPLICABLE (conflict) | Complexity: S
- File path: `V2-MASTER-PLAN.md` L441, L470
- Function name: n/a | Line number: plan L441, L470
- Current behavior: Phase 01 creates doctor checking "Node, Git, Claude, config, DB, tests"; DB arrives Phase 02 (and later "Add DB integrity check to doctor").
- Expected behavior: Doctor reports DB check as `SKIPPED (no DB yet)` in Phase 01 and validates once DB exists.
- Recommended improvement: Doctor modular checks; DB check optional until Phase 02.
- Dependencies: F-OPS-002, F-ST-001.
- Supporting evidence: plan L441 vs L462–470.

### F-MP-008 — Phase 03 recovery has undefined mechanisms (startup scanner, lease parameters, checkpoint granularity, pause routing)
- Category: Recovery spec | Priority: P1 | Classification: NOT_IMPLEMENTED (spec gap) | Complexity: M
- File path: `V2-MASTER-PLAN.md` L484–507; `.agent/tools/worker.js`
- Function name: n/a | Line number: plan L489–500
- Current behavior: Plan requires detecting dead worker "on startup" but there is no single startup locus (server, worker CLI, requests CLI); lease interval/timeout unspecified; checkpoints not defined for serial steps vs parallel tasks; `paused → queued` requirement means `resume` must enqueue; crash during `built`/`validating`/`reviewing` has no `interrupted` transition.
- Expected behavior: Decision-complete recovery: where the scan runs, lease file/DB field, TTL, checkpoint content per step, state transitions for crash at any state, no automatic retry of destructive steps (worktree cherry-pick is restart-safe? need policy).
- Recommended improvement: Design checkpoint schema in Phase 03 docs before coding; hook scan into server start and worker CLI start; add `interrupted` transitions from any non-terminal active state or document scope.
- Dependencies: F-REC-001, F-REC-002, F-SM-001.
- Supporting evidence: `worker.js` CLI; `V2-MASTER-PLAN.md` L489–507; `STATE_MODEL.md` §7.

### F-MP-009 — Phase 04 refactor scope/ownership gaps
- Category: Core refactor | Priority: P1 | Classification: NOT_IMPLEMENTED (spec gap) | Complexity: L
- File path: `V2-MASTER-PLAN.md` L514–540; `.agent/tools/worker.js`, `.agent/tools/route.js`, `.agent/tools/memory*.js`, `.agent/hooks/pre-commit-check.js`
- Function name: n/a | Line number: plan L519–534
- Current behavior: Plan moves worker/server into core, but does not say where `route.js` (Phase 06), memory modules (Phase 07), `graph-deps.js` (Phase 06), telemetry (Phase 08), hooks (Phase 05/10) live after refactor; `worker.js` currently `require`s `server.js` (L23) — must be broken; "No direct git commands scattered" scope (does it include `pre-commit-check.js` git helper?) undefined; provider interface must remain compatible with existing tests that inject `CLAUDE_BIN` (fake-claude).
- Expected behavior: Module ownership table and compatibility contract (CLI + `CLAUDE_BIN` + exported helpers like `buildTask`, `parseResult`, `distill` used by tests).
- Recommended improvement: Add ownership mapping in Phase 04 report; keep thin compatibility wrappers/exports; move code without behavior change; ensure all existing tests pass unchanged except planned updates.
- Dependencies: F-DUP-001, F-OPS-001.
- Supporting evidence: `worker.js` L23–29, L537; plan L519–534.

### F-MP-010 — Phase 05 profile move of SPFx rules conflicts with golden rule 4; test pyramid path vs existing tests; coverage tool unspecified
- Category: Quality/Governance | Priority: P1 | Classification: REQUIRES_HUMAN_DECISION | Complexity: M
- File path: `V2-MASTER-PLAN.md` L554–571, L35; `.agent/hooks/pre-commit-check.js`; `.agent/ui/test/`, `companion/test/`, `tests/`
- Function name: n/a | Line number: plan L35, L558–565
- Current behavior: Golden rule 4 forbids hook changes without explicit approval; Phase 05 moves SPFx rules out of the hook and Phase 10 touches installer permissions. Plan does not mention approval gate at those tasks. Test pyramid path `tests/unit|integration|e2e|recovery` conflicts with existing test locations (`.agent/ui/test`, `companion/test`, `tests/`); acceptance "coverage report generated" doesn't specify tool/runtime (Node 20 built-in coverage vs c8 requiring new dependency). No SPFx fixture project exists in repo to prove "SPFx project still passes its checks".
- Expected behavior: Explicit approval step for hook/permission changes; test migration or alias plan; coverage tool decision (dependency rule 5); SPFx fixture strategy.
- Recommended improvement: Add approval checklist at Phase 05/10 start (OPEN-08); decide test locations (keep existing dirs, add new pyramid dirs for engine tests only); pick coverage tool via DECISIONS; create minimal SPFx fixture.
- Dependencies: OPEN-08, F-HK-001, F-TEST-002.
- Supporting evidence: plan L35, L552–571; repo test directories.

### F-MP-011 — Phase 06 budget/impact/usage depend on unbuilt schema and behavior definitions
- Category: Budget/Routing | Priority: P2 | Classification: NOT_IMPLEMENTED (spec gap) | Complexity: M
- File path: `V2-MASTER-PLAN.md` L578–602; `.agent/tools/route.js`, `.agent/tools/graph-deps.js`
- Function name: n/a | Line number: plan L586–599
- Current behavior: Plan adds `model_usage` tables "later" (§8) but Phase 06 requires usage per request/execution/task; "Budget exceeded pauses execution and notifies user" relies on Phase 03 pause + a notification channel not specified (existing `notify-done` hook is Stop-event only); "Impact Analysis to plan" needs plan format from Phase 01; history "success rate per model per task type" needs task-type taxonomy not defined.
- Expected behavior: Define task types, usage table schema before Phase 06, notification mechanism, budget units (tokens/cost/calls/time), history retention.
- Recommended improvement: Add these definitions to Phase 06 planning doc; reuse `recordUsage`/`telemetry` fields; budget events already in §10.
- Dependencies: F-ST-001, F-RT-001, F-RT-003, F-REC-002.
- Supporting evidence: plan L578–602, L291; `worker.js recordUsage` L139–148; `telemetry.js`.

### F-MP-012 — Phase 07 understates existing memory; migration of signed memory/key policy unspecified
- Category: Memory | Priority: P1 | Classification: PARTIALLY_IMPLEMENTED | Complexity: M
- File path: `V2-MASTER-PLAN.md` L606–630; `.agent/tools/memory.js`, `.agent/tools/memory-distiller.js`, `.agent/ui/server.js`
- Function name: n/a | Line number: plan L612–627
- Current behavior: Plan tasks that already exist: "Expire rules after 90 days unless renewed" (expiry exists, renewal doesn't), "Limit injected rules to top 5 matching scope" (exists), "Add Success Memory" (not exists), "Add memory lifecycle..." (expiry exists, renewal/retire missing), "Add memory search..." (missing), "Add memory dashboard API" (write/decide APIs + state expose exist; GET/search missing). "Old memory files migrate" — memory files are machine-local, `decisions.jsonl` lines are HMAC-signed with a key stored at `~/.agent009/memory.key`; plan doesn't address key handling or verification after migration; "Unsigned decision ignored and counted" — ignored today, counting not done.
- Expected behavior: Extend existing memory rather than rebuild; migrate signed records preserving verification; count rejected/unsigned entries.
- Recommended improvement: Phase 07 baseline = current `memory.js` + tests; add lifecycle states (evaluated/renewed/retired), stats, success memory, APIs, events; keep key external (OPEN-09).
- Dependencies: F-MEM-001..003, OPEN-09.
- Supporting evidence: `memory.test.js` (14 pass); `memory.js`; `server.js` L289–372.

### F-MP-013 — Phase 08 dependencies/definitions missing (cost model, history comparison, inspector data, SSE auth)
- Category: Dashboard | Priority: P2 | Classification: NOT_IMPLEMENTED (spec gap) | Complexity: L
- File path: `V2-MASTER-PLAN.md` L634–656; `.agent/ui/server.js`, `.agent/ui/telemetry.js`
- Function name: n/a | Line number: plan L638–653
- Current behavior: Plan requires Usage/Cost Dashboard with no pricing/cost model defined anywhere; Run History with comparison needs a stored run/execution model (only `runs/` logs and telemetry exist, Phase 02 schema has `executions` minimal + `model_usage` later); Agent Inspector wants "reason" (Phase 06 routing reasons), "attempts" (not tracked as structured field), "files" (only completedTasks/plan); SSE endpoint auth model must fit `?k=`/cookie/`X-Agent-UI` rules.
- Expected behavior: Define data sources for each widget before Phase 08; ensure Phase 02/04/05/06/07 provide them in order (they do sequentially, but usage/cost needs schema/decision).
- Recommended improvement: Add cost model decision (optional), define inspection fields, SSE auth via session cookie (read-only GET events); map each dashboard feature to a required data table.
- Dependencies: F-UI-001, F-ST-001, F-EVT-002.
- Supporting evidence: plan L634–656; `telemetry.js`; `worker.js recordUsage`.

### F-MP-014 — Phase 09 partially pre-implemented items and unmeasurable resource requirement
- Category: Companion | Priority: P2 | Classification: PARTIALLY_IMPLEMENTED / REQUIRES_HUMAN_DECISION | Complexity: M
- File path: `V2-MASTER-PLAN.md` L660–680; `companion/src/renderer/app.js`, `companion/src/main/*`
- Function name: `targetFps`, `draw`, state controller | Line number: `app.js` L63–87
- Current behavior: FPS tiers 12/30/60 + hidden cancels rAF + amplitude-0 single draw already exist vs plan targets "Active 30-60, Working 24-30, Idle 10-15, Sleeping 1-5, hidden pauses render" (partially already satisfied; targets need tuning). "Companion survives dashboard restart" is already true by design (file-reading process). "Measure and log RAM/CPU/GPU in demo mode": no tooling chosen; Electron `app.getAppMetrics()` gives CPU/RAM per process on Windows; GPU metrics are not reliably available without native deps.
- Expected behavior: Explicit acceptance measurement method and thresholds; clarify GPU metric option.
- Recommended improvement: Phase 09 plan: add measurement script using Electron metrics for RAM/CPU, mark GPU `NOT MEASURED` or via optional flag; keep success rule and existing tests passing.
- Dependencies: F-CMP-001..003.
- Supporting evidence: `renderer/app.js` L63–87; `companion/test` 69 pass; plan L669–677.

### F-MP-015 — Phase 10 upgrade/multi-project/benchmark gaps and golden-rule approvals
- Category: Release | Priority: P2 | Classification: NOT_IMPLEMENTED (spec gap) | Complexity: L
- File path: `V2-MASTER-PLAN.md` L684–706; `.agent/tools/install-agent.js`, `install-agent.bat`, `node-agent009.cmd`
- Function name: n/a | Line number: plan L689–706
- Current behavior: "Upgrade Manager: backup -> migrate -> verify -> rollback" needs version marker (none exists); "Multi-Project support (separate DB/state per project)" is already partially the installer model (copies `.agent` into target; `AGENT_ROOT` env). Plan does not mention updating installer permissions will require approval (golden rule 4). Benchmark suite "10 tasks x 6 categories" doesn't define categories or task fixtures; running on real models contradicts "no real calls for testing" unless explicitly approved as benchmark (separate from tests). Docs updates must not touch `CLAUDE.md` without approval.
- Expected behavior: Clear definition of upgrade detection (e.g. `.agent/VERSION`), benchmark fixture definitions, approval checkpoints, and whether real-model benchmark runs are allowed.
- Recommended improvement: Add `.agent/VERSION` or manifest in Phase 02/10; define benchmark categories (e.g. routing, memory, quality, recovery, parallel, dashboard) with mock fixtures; ask approval for real runs.
- Dependencies: F-OPS-003, OPEN-08.
- Supporting evidence: plan L684–706; `install-agent.js`.

### F-MP-016 — Golden rules vs. required changes (hooks, permissions, CLAUDE.md) need an explicit approval protocol
- Category: Governance | Priority: P1 | Classification: REQUIRES_HUMAN_DECISION | Complexity: S
- File path: `V2-MASTER-PLAN.md` §2 L30–46; Phase 05/10 tasks; `CLAUDE.md`, `.claude/settings.json`
- Function name: n/a | Line number: plan L34–35; L558; L689
- Current behavior: Rules 3 and 4 forbid changing `CLAUDE.md`/hooks/permissions without explicit approval; Phases 05 and 10 require such changes; current settings already drifted from tests/docs (F-SEC-001); rule 10 requires `APPROVED` per phase. No protocol for how approval is requested/recorded per individual change.
- Expected behavior: Each phase report lists exact planned hook/permission/CLAUDE.md edits and waits for explicit approval naming them.
- Recommended improvement: Add "requires approval" flags in phase checklists and record approvals in `DECISIONS.md`.
- Dependencies: OPEN-01, OPEN-08.
- Supporting evidence: plan L34–35; `git show 467933f`; `DECISIONS.md` OPEN-01/08.

### F-MP-017 — Missing non-functional requirements (locking, backup retention, privacy of event payloads, Windows path limits, clock/time format)
- Category: Non-functional | Priority: P2 | Classification: NOT_IMPLEMENTED (spec gap) | Complexity: M
- File path: `V2-MASTER-PLAN.md` §8–§10; `.agent/tools/worker.js`, `.agent/hooks/companion-events.js`
- Function name: n/a | Line number: plan L226, L293–297, L351–376
- Current behavior: No locking/concurrency spec; backup retention unspecified; events `data` may contain prompts/outputs → could leak secrets/private data if DB/log shared; no redaction rule (golden rule 8 says no secrets in reports, not in event data); Windows MAX_PATH issues for worktrees noted in code tests; two timestamp formats coexist (ms vs ISO).
- Expected behavior: Define single timestamp format (ISO from §10), data redaction/size caps (worker monitor already slices detail to 500 chars), retention policies, backup retention, and single-writer concurrency.
- Recommended improvement: Add a data/privacy section to Phase 01/02 design docs; enforce timestamp ISO in canonical events; cap payloads; retention job.
- Dependencies: F-ST-001, F-EVT-001.
- Supporting evidence: `worker.js` L48–50; `worker-monitor.jsonl` vs `events.jsonl`; master plan §10.

### F-MP-018 — Definition of Done items lack measurable baselines/tooling
- Category: Acceptance | Priority: P2 | Classification: NOT_IMPLEMENTED (spec gap) | Complexity: S
- File path: `V2-MASTER-PLAN.md` L710–720
- Function name: n/a | Line number: plan L710–720
- Current behavior: DoD requires "Parallel == Serial in quality gates", "Recovery tested", "SQLite migration tested", "Mock E2E passes", "Doctor reports READY" without specifying test commands/thresholds; companion FPS "Idle resource usage drops vs active" has no metric method; coverage target unspecified.
- Expected behavior: Each DoD item maps to a named test command or measurable metric.
- Recommended improvement: Define command list in `TEST_BASELINE.md` successors per phase (e.g. `node tests/recovery/*.test.js`), add metric script for companion demo mode.
- Dependencies: F-TEST-001, F-TEST-002.
- Supporting evidence: plan L710–720; `TEST_BASELINE.md`.

### F-MP-019 — Master plan assumes "reject plan cannot execute" but existing rejected requests / re-planning flow unspecified
- Category: Governance/workflow | Priority: P1 | Classification: PARTIALLY_IMPLEMENTED | Complexity: M
- File path: `.agent/ui/server.js decideRequest` L271–283; `.agent/tools/requests.js setPlan` L70–86; `.agent/tools/worker.js runOnce` L266–268
- Function name: `decideRequest`, `setPlan`, `runOnce`
- Line number: as listed
- Current behavior: `runOnce`/`parallelBuild` only pick `approved` requests, so a rejected request cannot execute today (good). But `setPlan` can move a rejected/running/built request back to `awaiting_approval` from any status; with plan versions, need rule that only the approved version executes and what happens to a rejected version.
- Expected behavior: Plan version state per request; execution checks `approvedPlanVersion` and plan content hash; re-planning after rejection creates new version with explicit transition.
- Recommended improvement: Encode in Phase 01 state machine + schema; add regression tests ("reject plan cannot execute", "new plan version requires approval").
- Dependencies: F-QP-003, F-SM-001.
- Supporting evidence: `server.js` L271–283; `requests.js` L70–86; plan Phase 01 acceptance L446.

### F-MP-020 — Existing live anomalies not addressed by plan (stuck `reviewed` request, stale queue entries)
- Category: Data hygiene | Priority: P2 | Classification: REQUIRES_HUMAN_DECISION | Complexity: S
- File path: `.agent/state/requests.json` (live)
- Function name: n/a | Line number: n/a
- Current behavior: Live `req-mvmdigak-gm` (project) is `reviewed` with verdict `BLOCKER`; other historical records in `done`/`rejected`. No cleanup/migration rule exists for stuck records.
- Expected behavior: Plan migration/compat should state what happens to such records after V2 upgrade (kept as legacy terminal/blocked; optional manual close).
- Recommended improvement: Human decides; document as legacy mapping case (do not auto-modify live state).
- Dependencies: OPEN-03.
- Supporting evidence: live `requests.json`; `STATE_MODEL.md` §1.

## 4. What the plan gets right (no change needed)

- Incremental, modular-monolith approach matches the codebase (no microservices needed).
- Golden rules align with existing safety design (signed memory, human approval, no auto-merge).
- Target folder structure is compatible with adding `.agent/core/...` without breaking existing scripts (paths computed from `__dirname`, so moving files must preserve CLI entrypoints).
- Phase order (stability → persistence → recovery → refactor → quality → intelligence → memory → UI → companion → release) is sound provided the sequencing caveats above (F-MP-005, F-MP-007, F-MP-008, F-MP-010, F-MP-011, F-MP-013) are applied.
- Existing tests (69 companion, 141 agent-UI, 1 root hardening) give a usable baseline; the plan's "tests must pass" expectation is achievable after OPEN-01.

## 5. Recommended adjustments to the plan (documentation-level, no plan edit)

1. Treat `.agent/` prefix as canonical everywhere.
2. In Phase 01, define legacy status mapping and get OPEN-03/04/05 decisions before coding the state machine.
3. Split Phase 01 quality parity into "shared step runner + parity + pipeline result skeleton"; leave full 9-stage engine/profiles to Phase 05 (or pull skeleton earlier).
4. Amend Phase 02 schema per F-ST-004/F-MP-004 and resolve OPEN-02 before implementing.
5. In Phase 03, specify the dead-worker scan locus, lease TTL, checkpoint granularity, `resume` via `paused → queued → running`, and crash transitions.
6. In Phase 04, publish module ownership map + keep `CLAUDE_BIN` fake test path and CLI/export wrappers.
7. Add explicit approval checkpoints for hook/permission/CLAUDE.md edits in Phases 05 and 10.
8. In Phase 06, define task-type taxonomy, budget units, usage schema, notification channel.
9. In Phase 07, baseline = existing memory features; define key-preserving migration; add missing lifecycle/stats/APIs/events only.
10. In Phase 08, define cost model (or mark cost dashboard as usage-only), data sources for inspector/history, SSE auth.
11. In Phase 09, reuse existing FPS tiers and companion architecture; define RAM/CPU (Electron metrics) and GPU measurement policy.
12. In Phase 10, add version marker + real upgrade procedure + benchmark fixtures; confirm real-model benchmark policy.
