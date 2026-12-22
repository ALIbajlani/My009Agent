# ROADMAP — revised V2 implementation roadmap (proposal only)

> **Status update (end of PHASE 01A, 2026-12-20):** PHASE 01A — Architecture Contracts is **COMPLETED**
> (contract modules, schemas, workflow profiles, CS-01..CS-21 rules, synthetic legacy fixtures, and
> contract tests under `.agent/core/contracts/` and `tests/contracts/`; pure modules, not wired to the
> runtime). PHASE 01B is **NOT started** — awaiting explicit `APPROVED: PHASE 01B`. The text below
> remains the PHASE 00 / 00.5 planning baseline.
>
> PHASE 00 artifact — **not implemented**. Updated at the end of PHASE 01A to record 01A completion; the
> PHASE 01 split into **01A–01F** was made at the end of PHASE 00.5 (detail:
> `PHASE-01-DETAILED-PLAN.md`; working plan: `V2-MASTER-PLAN-REVISED.md` 2.1-proposed, adopted as
> working plan by the owner for PHASE 01A on 2026-12-20 — see `DECISIONS.md` D-014; original
> `V2-MASTER-PLAN.md` preserved unchanged).
> For every phase/milestone it lists Objectives, Required tasks, Existing functionality to preserve,
> Files expected to change, New files expected to be created, Required dependencies, Acceptance
> criteria, Regression tests, Rollback strategy, and Estimated implementation complexity.
> Task detail (findings, proposed code-level changes per `RC-*`) is in `RECOMMENDED-CHANGES.md`; ordering
> rationale is in `IMPLEMENTATION-PRIORITIES.md`; phase/feature dependencies are in `DEPENDENCY-MAP.md`;
> F-MP-001..020 reconciliation in `MASTER-PLAN-RECONCILIATION.md`; findings/debt mapping in
> `TRACEABILITY-MATRIX.md`.
> Every phase/milestone starts only after explicit human `APPROVED` (master plan golden rule 10) and must
> not modify `CLAUDE.md`, hooks, or permission settings without separate itemized approval (golden rules
> 3–4; proposed approval protocol in `ARCHITECTURE-DECISIONS-V2.md` §0).

---

## PHASE 00 — Baseline and documentation (COMPLETED in this session)
- **Objectives:** measure real code/tests/runtime; validate master plan; produce decision-complete analysis.
- **Required tasks:** read plan + docs; inventory sources; run isolated baseline tests; write 11 required +
  6 requested documents + `ROADMAP.md` + `reports/PHASE-00-REPORT.md`.
- **Existing functionality to preserve:** all of it (no code touched).
- **Files expected to change:** none outside `development/`.
- **New files expected:** `development/**`, `development/reports/PHASE-00-REPORT.md`.
- **Required dependencies:** none.
- **Acceptance criteria:** all required docs exist; findings cite file/function/line; metrics measured or
  `NOT MEASURED`; baseline tests actually executed; `git status` shows no application changes.
- **Regression tests:** companion 69/0; root hardening PASS (3 checks); agent-UI 138/141 (3 settings-drift
  failures documented, root cause commit `467933f`).
- **Rollback strategy:** delete `development/` (untracked docs only); nothing else to revert.
- **Complexity:** S–M (analysis only).

---

## PHASE 00.5 — Architecture Decisions and Master Plan Reconciliation (COMPLETED, docs only)
- **Objectives:** record proposed architecture decisions OPEN-01..06; reconcile all 20 master-plan
  findings F-MP-001..020; split PHASE 01 into 01A–01F; reconcile persistence design; map the 50 findings
  + 50 debt items; document the stuck request read-only.
- **Required tasks:** create 10 documents (see `reports/PHASE-00.5-REPORT.md` §8); update `DECISIONS.md`,
  `CURRENT_STATUS.md`, `PROGRESS.md`, `ROADMAP.md`; preserve `V2-MASTER-PLAN.md` unchanged.
- **Existing functionality to preserve:** all of it (no application change).
- **Files expected to change:** none outside `development/`.
- **New files expected:** `V2-MASTER-PLAN-REVISED.md`, `ARCHITECTURE-DECISIONS-V2.md`,
  `MASTER-PLAN-RECONCILIATION.md`, `STATE-MODEL-V2.md`, `WORKFLOW-PROFILES.md`,
  `EXECUTION-PARITY-SPEC.md`, `DATABASE-DESIGN-V2.md`, `TRACEABILITY-MATRIX.md`,
  `PHASE-01-DETAILED-PLAN.md`, `reports/PHASE-00.5-REPORT.md`.
- **Required dependencies:** PHASE 00 findings; no human decision required to write PROPOSED docs.
- **Acceptance criteria:** all 10 documents exist; nothing approved; every F-MP finding has a
  disposition; no source/test/config/live-state change (`git status`).
- **Regression tests:** not re-run (PHASE 00 baseline reused; D-011).
- **Rollback strategy:** revert/delete PHASE 00.5 docs; no runtime effect.
- **Complexity:** M (design only).
- **Output:** all architecture decisions are **PROPOSED**; human approval of ADR-OPEN-01..06 is required
  before the affected milestones.

---

## PHASE 01 — Stability and single source of truth (split into 01A–01F)

> PHASE 01 is split into six independently approvable milestones. **Full specification of every
> milestone (all 15 fields, files, tasks, tests, acceptance, rollback, complexity, approvals) is in
> `PHASE-01-DETAILED-PLAN.md`.** Each milestone requires its own `APPROVED: PHASE 01x`.
> Blocking decisions: ADR-OPEN-03/04/05 (01A/01B), ADR-OPEN-06 (01C/01D/01E), ADR-OPEN-01 (01F baseline).
> No SQLite, no core extraction, no dependencies, no Node upgrade, no hook/settings/`CLAUDE.md` change
> in any PHASE 01 milestone.

| Milestone | Focus | Primary findings / TD | Decisions required | Depends on | Complexity |
|---|---|---|---|---|---|
| **01A — Architecture Contracts** (COMPLETED 2026-12-20) | Request domain model (four axes), workflow profiles, execution result, review result, error, event contracts, legacy compatibility design, isolated contract tests. No runtime change. | F-QP-002, F-EVT-001; TD-08, TD-30, TD-49 | ADR-OPEN-03/04/05 | 00.5 docs | M |
| **01B — State Machine** | Controlled transitions, terminal states, failure/interruption edges, `LegacyStateAdapter`, transition validation, guarded writes + events, regression tests. Live data untouched. | F-SM-001..006, F-ST-003; TD-01, TD-04, TD-06, TD-21, TD-36, TD-46 | ADR-OPEN-03/04/05 | 01A | L |
| **01C — Execution Parity** | Shared execution guarantees for serial + parallel: plan gate, memory block, routing/escalation, limits, error reporting, artifact identity/result normalization, workspace cleanup in `finally`, truthful `parallel-status`. No parallel module rewrite. | F-PAR-001..004, F-RV-002, F-MEM-003; TD-02, TD-03, TD-14, TD-15, TD-16, TD-35 | ADR-OPEN-06 (+05) | 01A, 01B | L |
| **01D — Quality Baseline** | Reuse existing check logic via a shared quality adapter; equivalent required checks for both strategies; normalized `PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR` (`SKIPPED ≠ PASS`). Not the PHASE 05 engine. | F-QP-001; TD-11 | ADR-OPEN-06 | 01C | M |
| **01E — Plans and Reviews** | Plan versioning + acceptance criteria + approved-version gate; structured review result/artifacts with legacy fallback and invalid→`ERROR`; non-mutating serial review (temp index); finish identity verification. | F-RV-001, F-RV-003, F-RV-004, F-QP-003; TD-12, TD-13, TD-31 | ADR-OPEN-05, F-MP-019; itemized prompt approval | 01A, 01B, 01C (+01D) | L |
| **01F — Doctor and Stabilization** | Read-only project doctor, runtime compatibility reporting, regression/integration tests, docs, baseline green per OPEN-01. DB checks `SKIPPED` until PHASE 02; no runtime upgrade. | F-OPS-001, F-OPS-002, F-OPS-004, F-RT-004, F-SEC-001, F-TEST-001, F-TEST-002, F-DOC-001; TD-17, TD-18, TD-20, TD-32, TD-33 | ADR-OPEN-01 (+ itemized for settings/tests/docs) | 01A–01E | M |

- **Existing functionality to preserve (all milestones):** non-project fast-path; every worker CLI
  command/flag/exit code/export (`run-once`, `review`, `finish`, `parallel-build`, `plan-tasks`,
  `preview-schedule`, `parallel-status`); `CLAUDE_BIN` test injection; branch-per-request isolation
  `agent/<id>`; no auto-push/merge; `finishedProjects()` update targeting; corrupt-state refusal;
  legacy records readable without mutation; existing `?k=` auth; memory and parallel engine behavior;
  companion 69 tests; routing 23 tests; agent-UI 141 cases (green after OPEN-01 resolution).
- **Required dependencies:** ADR-OPEN-01, ADR-OPEN-03, ADR-OPEN-04, ADR-OPEN-05, ADR-OPEN-06 approvals;
  Node v20.18.0 for tests (runtime upgrade deferred to PHASE 02 per ADR-OPEN-02). No DB dependency.
- **Regression tests:** `.agent/ui/test/*` 21 files, `companion/test/run-all.js`, `tests/runner-hardening.test.js`,
  plus new unit/integration/contract tests under `tests/` (layout in `MASTER-PLAN-RECONCILIATION.md`
  F-MP-010). `development/TEST_MATRIX-V2.md` assembled in 01F.
- **Rollback strategy:** each milestone is additive helpers + call-site swaps in separate commits,
  revertible per milestone; no data migration in PHASE 01; backup of state before any manual
  verification against a copy.
- **Complexity:** L across six milestones (each M or L).

---

## PHASE 02 — SQLite and persistence (blocked by ADR-OPEN-02)
- **Objectives:** authoritative SQLite store with migrations, repositories, backup/export; JSON becomes
  export/backup format; crash-safe single-writer semantics. Design basis:
  `DATABASE-DESIGN-V2.md` (15 active + 2 reserved tables, constraints C-01..C-14, 12 transaction
  boundaries, concurrency/backup/import rules) — supersedes the preliminary schema in master plan §8.
- **Required tasks (RC-10, RC-11; F-MP-004/011/012; F-ST-001/002/004; TD-07/19):** apply ADR-OPEN-02
  (Node 24 LTS preferred, native `node:sqlite`, verify compatibility on the launcher/hooks/tests before
  changing `node-agent009.cmd`); add `.agent/VERSION` marker; database at `.agent/state/agent009.db`
  with `schema_migrations`; tables and constraints per `DATABASE-DESIGN-V2.md` §4–§7; migration
  `001_init`; repositories (request/plan/task/execution/attempt/artifact/quality/review/approval/
  integration-evidence/event/usage/legacy archive); `migrate.js` (backup, dry-run, idempotent,
  row-count + hash verify); `export.js` (deterministic legacy-compatible JSON, idempotent import);
  route state reads/writes in `server.js`, `requests.js`, `worker.js` through repositories; WAL +
  `busy_timeout` + `BEGIN IMMEDIATE` + optimistic `row_version`; preserve corrupt-JSON refusal.
- **Existing functionality to preserve:** all current request fields/behaviors, `?k=` session-key
  security, status semantics via state machine, `finishedProjects()`, all PHASE 01 tests, companion
  event files untouched, file-based memory + external key (OPEN-09).
- **Files expected to change:** `.agent/ui/server.js`, `.agent/tools/requests.js`, `.agent/tools/worker.js`,
  `node-agent009.cmd` (approved runtime change only); `.agent/tools/memory.js` only if memory metadata
  moves (OPEN-09).
- **New files expected:** `.agent/core/storage/database.js`, `.agent/core/storage/migrations/001_init.js`,
  repositories under `.agent/core/storage/repositories/`, `.agent/tools/migrate.js`,
  `.agent/tools/export.js`, `.agent/VERSION`, storage/migration tests under `tests/`.
- **Required dependencies:** PHASE 01 (all milestones); **ADR-OPEN-02 approval**; runtime that provides
  the chosen engine; backup retention defaults confirmed (PHASE 00.5 open question).
- **Acceptance criteria:** fresh install creates DB; migration from live-shaped fixture JSON preserves
  all fields incl. unknown legacy fields (`legacy_extra_json` archive) and original status; backup
  written before migration; export reproduces JSON accepted by existing readers; corrupt input refuses
  overwrite; all agent-UI tests pass against repositories; no direct JSON writes remain outside storage
  module; concurrent-writer test proves no lost update.
- **Regression tests:** full existing agent-UI + companion + root + PHASE 01 suites; migration
  round-trip fixture tests including legacy `done`/`reviewed`+BLOCKER; concurrent-writer test
  (panel + worker simulation); backup/restore test.
- **Rollback strategy:** keep original `requests.json` untouched at migration; switch back via
  config/flag to JSON store; restore from timestamped backup; `export.js` produces compatible JSON for
  downgrade; pre-migration backup retained until owner confirms.
- **Complexity:** L.

---

## PHASE 03 — Recovery and resume (needs 01 + 02)
- **Objectives:** durable execution journal/checkpoints, leases/heartbeat, startup interrupted detection,
  pause/resume/cancel/status, failure classes, bounded retry policy.
- **Required tasks (RC-12):** checkpoint manager + execution journal repository; lease heartbeat + TTL;
  recovery manager scanning stale `running` on server/worker start → `interrupted`; `worker.js` commands
  `pause`, `resume` (routes `paused → queued → running`), `cancel`, `status`; checkpoints per completed
  step/task with git SHAs; failure classes (ENV/DEPENDENCY/TEST/IMPLEMENTATION/CONTEXT/REQUIREMENTS/
  TIMEOUT); maxAttempts policy; never auto-retry destructive git steps without policy.
- **Existing functionality to preserve:** `async-claude-runner` timeout/kill behavior (root hardening
  test), worker CLI/exit codes, event/monitor records, memory recovery hooks.
- **Files expected to change:** shared step runner (record stages/checkpoints), `.agent/tools/worker.js`
  (new CLI commands), `.agent/ui/server.js` (startup scan + new endpoints only if approved later),
  `async-claude-runner.js` (reuse, no behavior removal).
- **New files expected:** `.agent/core/recovery/checkpoint-manager.js`,
  `.agent/core/recovery/recovery-manager.js`, journal repository, `tests/recovery/*`.
- **Required dependencies:** PHASE 01 state machine (01B edges: `queued/paused/cancelled/interrupted`),
  PHASE 02 SQLite journal/lease tables (reserved tables in `DATABASE-DESIGN-V2.md` §5.16–§5.17),
  ADR-OPEN-03/05 for state semantics, PHASE 03 design gate (`MASTER-PLAN-RECONCILIATION.md` F-MP-008).
- **Acceptance criteria:** simulated crash (kill worker) leaves checkpointed state; next start marks
  `interrupted`; resume continues after last checkpoint without repeating completed tasks; cancel is clean
  and logged; pause stops before next step and resume works; failure classes recorded; retry bounded.
- **Regression tests:** `tests/recovery/*` (fault injection, no real model calls), full existing suites,
  state-machine transition tests extended for recovery states.
- **Rollback strategy:** journal/lease tables additive; commands additive; feature flag to disable
  recovery scan; DB backup before migration; revert code commits if needed.
- **Complexity:** L.

---

## PHASE 04 — Core refactoring (needs 01–03)
- **Objectives:** separate execution engine from CLI/HTTP; move existing parallel primitives into `core/`
  without rewrite; GitService/WorkspaceManager; provider interface with mock; event bus + event store with
  canonical envelope (dual-write legacy until companion migration); split `server.js` into services.
- **Required tasks (RC-13..RC-15):** ExecutionEngine + serial/parallel strategies + stages;
  GitService consolidating git calls; WorkspaceManager wrapping
  `isolated-worktree-manager`/`worktree-file-guard`/`staged-parallel-integration`; provider interface,
  Claude provider (preserve `CLAUDE_BIN`), mock provider (success/failure/timeout/invalid review/BLOCKER);
  event bus/store (eventId, schemaVersion, sequence, ISO time, requestId, executionId, type, source, data);
  thin `worker.js` CLI keeping commands/exports; server service split keeping endpoints/auth identical;
  break `worker.js → server.js` require.
- **Existing functionality to preserve:** every worker CLI command and exit behavior; all 141 agent-UI
  tests; companion 69 tests and legacy `events.jsonl`/`requests.json` readers; `?k=` auth; branch
  isolation; memory behavior; parallel engine test expectations (imports via wrappers if moved).
- **Files expected to change:** `.agent/tools/worker.js` (thin CLI), `.agent/ui/server.js` (HTTP layer),
  `.agent/tools/staged-parallel-integration.js`, `isolated-worktree-manager.js`,
  `worktree-file-guard.js`, `async-claude-runner.js` (moved or re-exported).
- **New files expected:** `.agent/core/execution/execution-engine.js`, `strategies/*`, `stages/*`,
  `.agent/core/git/git-service.js`, `.agent/core/workspace/workspace-manager.js`,
  `.agent/core/providers/{provider-interface,claude-provider,mock-provider}.js`,
  `.agent/core/events/{event-bus,event-store}.js`, server service modules.
- **Required dependencies:** Phases 01–03; OPEN-07 (wrapper policy); hook edits (if any) need OPEN-08.
- **Acceptance criteria:** move-first refactor is behavior-neutral (existing tests green before new
  behavior); no git commands outside GitService in new code (hooks documented as exempt); worker no longer
  requires `server.js`; canonical events persisted and replayable; legacy event files still produced for
  companion; mock provider drives serial + parallel E2E without real model calls.
- **Regression tests:** full existing suites; new event-envelope/replay tests; mock-provider E2E tests;
  wrapper import tests for moved modules.
- **Rollback strategy:** compatibility wrappers keep old module paths; land moves in separate commits from
  behavior changes; feature-flag canonical event emission (legacy-only fallback); revert per commit.
- **Complexity:** L.

---

## PHASE 05 — Quality gates and profiles (needs 04; approval OPEN-08)
- **Objectives:** full quality pipeline (9 stages, structured results), project profiles, SPFx rule
  extraction from hook to `spfx` profile, test pyramid and coverage decision.
- **Required tasks (RC-16..RC-18):** quality engine stages (syntax, typecheck, lint, unit, integration,
  build, requirements/acceptance, AI review JSON, final verdict) with
  `PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR` (`SKIPPED` ≠ `PASS`); wire both strategies; profiles
  `base/spfx/nodejs/react/python`; `pre-commit-check.js` becomes thin profile executor (approval);
  installer profile detection (phase 10 wiring); test dirs `tests/{unit,integration,e2e,mocks}` + coverage
  method decision; regression tests for reject-plan, change-after-review, invalid review, parallel
  integration.
- **Existing functionality to preserve:** 141 agent-UI tests (hook tests updated only per approval),
  companion 69, `pre-commit-check` blocking behavior on SPFx projects, existing `taskCheck` request flags
  semantics, memory distillation on BLOCKER/finish.
- **Files expected to change:** execution engine integration, `.agent/hooks/pre-commit-check.js` (approval),
  `.agent/tools/install-agent.js`, review prompt, `worker.js` taskCheck mapping, test suites.
- **New files expected:** `.agent/core/quality/quality-engine.js`, stage modules,
  `.agent/profiles/**`, new test directories.
- **Required dependencies:** Phase 04 engine; OPEN-08 hook approval; coverage tool decision (golden rule 5).
- **Acceptance criteria:** serial and parallel invoke the same pipeline; invalid/unparseable review →
  `ERROR`; acceptance criteria evaluated; SPFx fixture enforced only on SPFx profile; coverage report
  produced with chosen method; existing suites green.
- **Regression tests:** all prior suites; quality stage unit tests with mock commands; profile tests with
  fixtures; installer profile tests; coverage run documented.
- **Rollback strategy:** pipeline stage config can disable individual stages (`SKIPPED`); hook change is a
  separate approved commit with original hook retained in git history; profile dirs additive.
- **Complexity:** L.

---

## PHASE 06 — Context, routing, budget (needs 02/04/05 outputs as applicable)
- **Objectives:** context builder, adaptive router with logged reasons, escalation chain, budget manager +
  usage tracking, plan impact analysis.
- **Required tasks (RC-19):** context builder ranking via `graph-deps.js` + metadata + recent executions
  with file/token caps; routing history per model/task-type with points router as fallback; log decision
  reasons; budget counters (`maxAttempts`, `maxDuration`, `maxModelCalls`, `maxParallel`) with
  `budget.warning|budget.exceeded` + pause/notify; usage table per request/execution/task; plan impact
  analysis section; validate real model IDs (OPEN-10).
- **Existing functionality to preserve:** `route.js` defaults/scoring/escalation API and `routing.test.js`
  (23 tests), `route.js` CLI, `graph-deps.js` (currently unused) semantics, worker prompt content.
- **Files expected to change:** execution engine, `.agent/tools/route.js` (wrap, not break),
  `.agent/tools/worker.js` plan/tasks commands, storage usage repository.
- **New files expected:** `.agent/core/context/context-builder.js`,
  `.agent/core/budget/budget-manager.js`, routing-history module, usage repository if not created in 02.
- **Required dependencies:** Phase 02 (`model_usage`), Phase 01 plan format (impact section), Phase 04
  engine/provider, Phase 03 pause for budget pause; OPEN-10 model-ID verification.
- **Acceptance criteria:** simple task context smaller than whole repo in fixture test; router reasons
  persisted; budget exceeded pauses + notifies; usage visible per request; no real-model calls in CI
  (mock).
- **Regression tests:** `routing.test.js` unchanged; context/budget unit tests; budget-exceeded recovery
  test; usage aggregation test.
- **Rollback strategy:** router falls back to points-only when history absent/flag off; budget defaults
  unlimited; usage tables additive; revert commits independently.
- **Complexity:** L.

---

## PHASE 07 — Memory phase 2 (needs 02/04; OPEN-09)
- **Objectives:** extend (not rebuild) existing memory: success memory, lifecycle states
  (proposed→approved→active→evaluated→renewed/revised/retired), per-rule stats, persisted ineffective,
  search/read APIs, `memory.*` events, migration preserving HMAC verification.
- **Required tasks (RC-20):** keep HMAC model + external key `~/.agent009/memory.key`; add lifecycle and
  renew/revise/retire APIs; compute stats (used, applicableTasks, successfulTasks, repeatedFailures,
  lastUsed); persist `ineffective` from outcomes; success memory store per task type; memory search by
  scope/task type; dashboard read API; `memory.*` events; surface unsigned/rejected lines; migrate
  existing files with signature verification.
- **Existing functionality to preserve:** HMAC-signed decisions, FORBIDDEN filter, max-5 injection,
  90-day default expiry, proposal threshold 2, 3 proposals/run, lessons caps, `memoryState` computation,
  `memory-distiller` hooks (`afterReview`, `checkFailed`, `afterFinish`), write APIs, `memory.test.js`
  (14 tests), `AGENT_ROOT` override.
- **Files expected to change:** `.agent/tools/memory.js`, `.agent/tools/memory-distiller.js`,
  `.agent/ui/server.js` (read API), execution engine (event emission), `.agent/hooks/requests-inbox.js`
  only if injection output changes (approval if hook).
- **New files expected:** memory lifecycle/stats modules (or extension helpers), memory read/search API
  handlers, migration script, memory tests.
- **Required dependencies:** Phase 02 storage decision for memory metadata (files + DB metadata vs DB
  only), Phase 04 events, OPEN-09 key policy.
- **Acceptance criteria:** old memory files migrate and still verify; unsigned decision ignored AND counted;
  expired rule excluded automatically; repeated error after approval visible; `CLAUDE.md` unchanged.
- **Regression tests:** existing `memory.test.js` (14) plus new lifecycle/stats/search/migration tests;
  full suites.
- **Rollback strategy:** keep file-based stores as source of truth until migration verified; backups
  before migration; feature flag for new lifecycle (default legacy behavior); external key untouched.
- **Complexity:** L (existing partial implementation lowers risk).

---

## PHASE 08 — Dashboard command center (needs 02/03/04 + 05/06/07 data)
- **Objectives:** SSE live updates, execution timeline, task graph, diff viewer, inspector, run history
  comparison, quality/usage/memory dashboards, plan-version approval UI, pause/resume/cancel buttons.
- **Required tasks (RC-21):** read-only SSE from event store with existing host check + `?k=` session
  cookie; timeline/task graph/diff/inspector/history views; quality and usage dashboards; memory dashboard
  from Phase 07 APIs; plan-version approve/reject UI; pause/resume/cancel wired to Phase 03 commands;
  approval gate for any new mutating endpoint (F-SEC-002); decide `subagents` field (OPEN-11) and cost
  model (usage-only if no cost model).
- **Existing functionality to preserve:** `?k=` session-key gate, approval cookie behavior, host validation,
  existing endpoints/HTML (`index.html`, `panel.css`, `dashboard.html`), telemetry behavior, 141 agent-UI
  tests, security model (no secrets in responses).
- **Files expected to change:** `.agent/ui/server.js`, `.agent/ui/telemetry.js`, `.agent/ui/index.html`,
  `.agent/ui/panel.css`, `.agent/ui/dashboard.html`, `.agent/ui/dashboard.css`, dashboard scripts.
- **New files expected:** SSE endpoint, dashboard view scripts/styles, dashboard tests.
- **Required dependencies:** Phase 02 data, Phase 03 commands, Phase 04 event store/services, Phase 05
  quality results, Phase 06 usage/reasons, Phase 07 memory APIs.
- **Acceptance criteria:** user sees current activity without reading logs; approve/reject plan version
  from UI; pause/resume/cancel works; all mutating endpoints require `?k=`; existing tests green.
- **Regression tests:** existing dashboard/control-panel tests; new SSE auth test, command endpoint tests,
  UI behavior tests with isolated fixtures.
- **Rollback strategy:** serve new views behind separate routes/static files; SSE additive endpoint; keep
  old panel functional; revert per view.
- **Complexity:** L.

---

## PHASE 09 — Companion upgrade (needs 04 event store/contract)
- **Objectives:** canonical event consumption with legacy compatibility, extended visual states, real-data
  overlay, restart restore, FPS tuning by existing scheduler, demo-mode resource logging.
- **Required tasks (RC-22):** adapter reading canonical event store (or canonical JSONL transition) while
  keeping legacy `.agent/state/events.jsonl` + `requests.json` readers; map new states (Planning, Reading,
  Coding, Testing, Reviewing, Debugging, WaitingApproval, ParallelWorking, Learning, Recovering) to
  existing animations/rigs; real overlay (task x/y, model, tests passed, elapsed; no fake percentages);
  restore last known state after restart (keep live tailing `startAtEnd`); tune FPS ranges using existing
  `targetFps` logic; renderer-level tests for `targetFps`; demo-mode RAM/CPU via
  `app.getAppMetrics()` (GPU optional / `NOT MEASURED` unless dependency approved).
- **Existing functionality to preserve:** 69 companion tests, SUCCESS-only-after-working rule, state
  controller mapping, independent file-reading architecture (companion works with dashboard down),
  FPS tiers 60/30/12 + hidden pause, demo/log-state modes, drag/menu/sounds, model loading.
- **Files expected to change:** `companion/src/main/agent-events.js`, `state-controller.js`, `main.js`,
  `renderer/app.js`, `character.js`, `scene.js`, `shared/events.js`, companion tests.
- **New files expected:** canonical event adapter module, overlay module, resource logging module, new
  companion tests.
- **Required dependencies:** Phase 04 event store/contract (dual-write still active), measurement method
  approved for RAM/CPU/GPU.
- **Acceptance criteria:** `node companion/test/run-all.js` passes (69+); companion survives dashboard
  restart; idle CPU measurably lower than active in documented measurement; success rule preserved;
  overlay shows only real data.
- **Regression tests:** existing companion suite + new adapter/overlay/fps/restore tests run headlessly
  (no Electron required where possible; GUI check manual).
- **Rollback strategy:** adapter feature flag to read legacy events only; keep old state mapping;
  companion remains independently runnable; revert commits per module.
- **Complexity:** L.

---

## PHASE 10 — Release and productization (needs all prior; approvals OPEN-08)
- **Objectives:** installer profiles/DB init/doctor/version marker; upgrade manager
  backup→migrate→verify→rollback; multi-project confirmation; benchmark suite; docs reconciliation;
  release notes; full mock E2E.
- **Required tasks (RC-23, RC-24, RC-25):** `.agent/VERSION` or manifest; upgrade manager; installer
  updates (permissions/hooks only with approval); fresh-install and V1→V2 upgrade tests in temp dirs;
  multi-project per-project state confirmation (keep `AGENT_ROOT`); benchmark suite 10 tasks × 6
  categories (mock for CI; real models only with explicit approval); docs updates (README, AGENT_GUIDE —
  reconcile push policy per OPEN-01, hook table 5 scripts/9 registrations, `.agent/` path prefixes, Node
  runtime matrix); CHANGELOG/RELEASE_NOTES_V2; `CLAUDE.md` unchanged without explicit approval; log/backup
  retention + payload redaction policy.
- **Existing functionality to preserve:** installer copy+merge behavior, `.claude/settings.json` hook
  registrations, `CLAUDE.md` sync logic, `install-agent.bat` entry points, all suites including
  `installer.test.js` expectations (per OPEN-01).
- **Files expected to change:** `.agent/tools/install-agent.js`, `install-agent.bat`, `README.md`,
  `AGENT_GUIDE.md`, `.agent/ui/test/installer.test.js` (per OPEN-01 only).
- **New files expected:** upgrade manager, version marker, benchmark fixtures, `CHANGELOG.md`,
  `RELEASE_NOTES_V2.md`, E2E/upgrade tests.
- **Required dependencies:** all phases 01–09; OPEN-01, OPEN-08 approvals; Node runtime decision applied.
- **Acceptance criteria:** fresh install works; upgrade preserves data and rolls back on failure;
  benchmark documented; docs match real commands/paths; mock E2E request→plan→approve→build→review→finish
  (→ human merge marker) passes; V2 tag prepared (human creates).
- **Regression tests:** full suite across agent-UI, companion, root, `tests/`; fresh-install and upgrade
  tests; benchmark smoke with mock provider.
- **Rollback strategy:** upgrade manager verified backup + automatic rollback on verify failure; version
  marker enables downgrade path; installer changes gated by approval; docs commits revertible.
- **Complexity:** L.

---

## Cross-phase notes
- **Critical path (updated PHASE 00.5):** ADR-OPEN approvals → PHASE 01A → 01B → 01C → (01D, 01E) → 01F
  → PHASE 02 (ADR-OPEN-02: Node 24 LTS + `node:sqlite`) → PHASE 03 (design gate for recovery) → PHASE 04
  → (05, 06, 07) → 08, 09 → 10. See `DEPENDENCY-MAP.md` §3 and `V2-MASTER-PLAN-REVISED.md` §11.
- **Approval protocol (proposed, `ARCHITECTURE-DECISIONS-V2.md` §0):** approvals name decision IDs,
  milestone, and/or files; hooks/settings/`CLAUDE.md` require separate itemized approval; outcomes are
  recorded in `DECISIONS.md`.
- **Every phase/milestone** ends with: updated `PROGRESS.md`, report under `development/reports/`, full
  regression run, `git status` review, and explicit human approval before the next phase/milestone.
- **No phase** may modify hooks, permission settings, `CLAUDE.md`, live `.agent/state/`, or
  `.agent/memory/` without a specific recorded approval and backup.
