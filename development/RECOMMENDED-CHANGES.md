# RECOMMENDED-CHANGES — proposed future tasks (no implementation in PHASE 00)

> PHASE 00 artifact. These are **proposals only**. No application file was changed.
> Each item maps to findings in `V2-GAP-ANALYSIS.md` (F-*), master-plan validation (`F-MP-*`), debt
> (`TD-*`), and decisions (`OPEN-*` in `DECISIONS.md`). Complexity: S/M/L.

## 0. How to use this document

- Items are ordered by recommended execution phase.
- "Files expected to change" lists the intended touch points; "New files" lists planned additions.
- Every phase must stop for human `APPROVED` before starting and must not modify hooks, permissions,
  `CLAUDE.md`, live state, or memory without explicit approval and backup.

---

## PHASE 01 — Stability and single source of truth

### RC-01 — Resolve permission drift before Phase 01 baseline
- Phase: 01 prep | Priority: P0 | Complexity: S | Decision: OPEN-01
- Finding: F-SEC-001, TD-20
- Files expected to change (only after approval): `.claude/settings.json` and/or
  `.agent/ui/test/installer.test.js`, `.agent/ui/test/workflow.test.js`, `README.md`, `AGENT_GUIDE.md`
- Current: 3 tests fail because `Bash(git push *)` was removed from deny in commit `467933f`.
- Proposed: If restore: add deny entry (requires approval), keep tests/docs. If keep: update tests/docs
  to state push is human-only. Either way run full agent-UI suite (expect 141/141 pass).
- Acceptance: 141 passed / 0 failed in `.agent/ui/test`; `git status` reviewed; no live state touched.

### RC-02 — Request contract schema + validation
- Phase: 01 | Priority: P0 | Complexity: M
- Findings: F-SM-001, F-SM-002, F-MP-003
- New files: `.agent/contracts/request.schema.json`, `.agent/core/state-machine/request-state-machine.js`
- Files expected to change: `.agent/ui/server.js` (`createRequest`, `decideRequest`, `deleteRequest`),
  `.agent/tools/requests.js` (`setPlan`, `setStatus`), `.agent/tools/worker.js` (`update`, `runOnce`,
  `parallelBuild`, `review`, `finish`, `planTasks`)
- Proposed:
  - Define JSON schema covering all observed fields (from `BASELINE_REPORT.md` / live data) with
    `status` enum + legacy aliases (`done`) documented as read-only aliases.
  - Implement `canTransition(from,to)` / `transition(request, to, context)` enforcing §7 + decisions from
    OPEN-03/04/05; invalid transition throws standardized error.
  - Legacy loader normalizes read-only (`done`→terminal alias, `reviewed`+verdict→`verified`/`blocked`).
  - Ensure `finishedProjects()` still supports update targets for legacy `done` and new terminal states.
  - Centralize status writes; keep thin compatibility functions for existing call sites.
- Acceptance: unit tests for every allowed transition, invalid transitions rejected, legacy live records
  parse without mutation, 141 existing agent-UI tests pass (after RC-01), no direct `status` writes
  remain outside state-machine module.

### RC-03 — Plan versioning, acceptance criteria, reject-cannot-execute
- Phase: 01 | Priority: P1 | Complexity: M
- Findings: F-QP-003, F-MP-019
- New files: plan version storage helper (files: `state/plans/<id>.v<N>.md` or current plan file +
  metadata fields); update `.agent/contracts/request.schema.json`
- Files expected to change: `.agent/tools/requests.js` (`setPlan`, new `approve`? — approval stays in
  `server.js decideRequest`), `.agent/ui/server.js` (`decideRequest`, `readPlan`), `.agent/tools/worker.js`
  (`buildTask`, `runOnce`, `parallelBuild`, `review`)
- Proposed:
  - `planVersion`, `approvedPlanVersion`, `planHash` fields; `setPlan` increments version and sets
    `awaiting_approval` only from allowed states.
  - `decideRequest` records approved version + hash; worker only executes if approved version/hash matches
    current plan; rejected version cannot execute.
  - Acceptance criteria format in plan (e.g. section `## Acceptance Criteria` with `- [ ] AC-1: ...`)
    parsed into `{id, description, status}` with statuses pending/passed/failed.
- Acceptance: regression tests: rejected plan cannot execute; editing plan after approval requires new
  approval; old records without version still work (assume version 1).

### RC-04 — Structured review parser with legacy fallback + non-mutating review
- Phase: 01 (parser + tree model) / 04 (full extraction) | Priority: P0 | Complexity: L
- Findings: F-RV-001, F-RV-002, F-RV-003, F-RV-004, F-QP-002
- Files expected to change: `.agent/tools/worker.js` (`verdictOf`, `review`, `finish`),
  `.agent/prompts/review-rules.md` (prompt asks for JSON verdict block; prompt file change is not a
  hook/permission; still coordinate with owner)
- Proposed:
  - Parse structured JSON review `{verdict, summary, issues[], requirements[]}` from fenced/plain block;
    validate verdict ∈ {OK, BLOCKER}; invalid/unparseable → review stage `ERROR` state (not verified);
    fallback to legacy `VERDICT:` first-line parse for old prompt outputs.
  - Persist review JSON + markdown linked to reviewed git object.
  - Serial review must not mutate index: use temporary `GIT_INDEX_FILE` for `git add -A && write-tree`,
    or review an explicit commit range; store the same reviewed object (tree/commit) for both serial and
    parallel.
  - Align finish checks: verify branch/tree equals reviewed object in both modes; keep serial commit at
    finish and parallel existing commit, mapping both to the same V2 states.
- Acceptance: tests: valid JSON OK/BLOCKER; invalid JSON → ERROR; legacy text still parsed; change after
  review blocks finish serial+parallel; working tree/index unchanged by review (serial test).

### RC-05 — Shared step runner parity (serial ↔ parallel)
- Phase: 01 (shared helpers) / 04 (engine ownership) | Priority: P0 | Complexity: L
- Findings: F-PAR-001, F-MEM-003, F-MP-005, F-QP-001 (skeleton part), TD-02
- Files expected to change: `.agent/tools/worker.js` (`runOnce`, `parallelBuild`, `buildTask`,
  `rulesFor`, `taskCheck`), `.agent/tools/route.js` (no behavior change), `.agent/tools/memory.js`
- New files: shared helper module (e.g. `.agent/tools/step-runner.js` or `.agent/core/execution/…`
  introduced early, path decided in implementation) — final location in Phase 04.
- Proposed:
  - One function builds the step prompt (same plan/skill/rules content), selects model, runs Claude
    (serial sync or parallel async transport), handles failure retry + escalation, runs minimal checks,
    records usage/monitor events.
  - Parallel build injects `rulesFor` (max 5), uses escalation retry, runs the same minimal check gate,
    and uses the same prompt content as serial.
  - Generalize `taskCheck` to a check list (`npm-test`, `node-test`, optional declared commands) and
    produce result object with `PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR`; full 9-stage engine stays 05.
  - Keep `taskCheck` request flag semantics backward compatible.
- Acceptance: parity test with fake Claude: parallel and serial receive same rules/plan content and both
  run configured checks; failure triggers same retry policy; existing workflow tests pass.

### RC-06 — Parallel cleanup, truthful status, worker-level parallel tests
- Phase: 01 | Priority: P1 | Complexity: M
- Findings: F-PAR-002, F-PAR-003, F-PAR-004, F-TEST-001
- Files expected to change: `.agent/tools/worker.js` (`parallelBuild`, CLI `parallel-status`),
  `.agent/tools/isolated-worktree-manager.js` (ensure `remove` robust), `.agent/tools/staged-parallel-integration.js`
- Proposed:
  - Cleanup in `finally`: remove task worktrees and staging refs after success/failure; keep published
    `agent/<id>` branch and record cleanup in monitor events.
  - `parallel-status` flags: `parallelExecutionEnabled` should reflect actual availability; add explicit
    `serialParallelParity` flag instead of contradictory `workerIntegrationComplete`.
  - Add worker-level test using fake Claude for `parallelBuild` happy path (small 2-task plan, temp git
    repo) and failure/conflict cases; verify cleanup.
- Acceptance: tests pass; no leftover worktrees/staging refs in test temp repo; status output truthful.

### RC-07 — Unified error format
- Phase: 01 | Priority: P1 | Complexity: M
- Findings: F-QP-002, TD-30
- New files: error helper (e.g. `.agent/tools/errors.js` or `.agent/core/contracts/errors.js` per final
  layout) exporting `makeError(code, message, phase, recoverable, details)` + `fromError`.
- Files expected to change: `worker.js` (`die`, failure paths), `server.js` (`httpError` responses keep
  HTTP status but include structured body `{error, code, phase, recoverable, details}` with backward
  compatible `error` string field for UI/tests), `requests.js`.
- Acceptance: existing HTTP/tests pass (additive fields only); new code paths return the unified shape;
  unit test for shape.

### RC-08 — Doctor CLI + runtime documentation
- Phase: 01 | Priority: P1 | Complexity: M
- Findings: F-OPS-001, F-OPS-002, F-MP-007, F-RT-004, OPEN-10
- New files: `.agent/tools/doctor.js`; docs section in `development/` and later README (approval for README
  not required by rule, but defer user-facing docs to Phase 10; CLAUDE.md untouched).
- Proposed checks: Node version (report actual path/version vs required minimum; DB check SKIPPED until
  Phase 02), Git availability, Claude CLI presence/version (no model call by default), config files
  (`agent.json`, `hooks.json`, settings), requests store parseability (no writes), test command hints.
  Optionally `--check-models` only with explicit user flag (do not auto-call models).
- Acceptance: `node .agent/tools/doctor.js` exits 0 with READY on this machine or lists actionable issues;
  no state writes.

### RC-09 — State machine/contract/error tests + plan-version tests
- Phase: 01 | Priority: P1 | Complexity: M
- Findings: F-TEST-001
- Files: new tests under `tests/unit/` (per plan) or `.agent/ui/test/` (choose consistent dir; see
  F-MP-010); existing suites remain.
- Acceptance: new tests pass with Node v20.18.0; no real model calls.

---

## PHASE 02 — SQLite and persistence (after OPEN-02)

### RC-10 — Database module, migrations, repositories
- Phase: 02 | Priority: P0 | Complexity: L
- Findings: F-ST-001, F-ST-004, F-MP-004, F-ST-003
- New files: `.agent/core/storage/database.js`, `.agent/core/storage/migrations/001_init.js`,
  repositories `request-repository.js`, `plan-repository.js`, `task-repository.js`,
  `execution-repository.js`, `review-repository.js`, `event-repository.js`
- Files expected to change: `.agent/tools/requests.js`, `.agent/ui/server.js` (state reads/writes via
  repositories), `.agent/tools/worker.js` (`update` via repository)
- Proposed schema additions beyond plan §8: all fields in F-ST-004; `tasks` PK `(request_id,id)`;
  `reviews.reviewed_commit/tree`; `model_usage` table; `checkpoints` table (or create in 03);
  `extra_json` for forward compatibility; indexes on `status`, `request_id`, timestamps; WAL +
  busy_timeout or single-writer design.
- Acceptance: fresh install creates DB; migration from `requests.json` preserves all fields (compare
  counts + field diff); backup file timestamped in `.agent/state/backup/`; export reproduces JSON;
  corrupt JSON still refuses to overwrite; all agent-UI tests pass against repositories.

### RC-11 — Migration + export scripts
- Phase: 02 | Priority: P0 | Complexity: M
- Findings: F-ST-001, F-MP-004
- New files: `.agent/tools/migrate.js`, `.agent/tools/export.js`
- Proposed: migrate with backup, idempotent re-run, verify row counts, dry-run option; export JSON
  compatible with companion/current readers during transition.
- Acceptance: tests with fixture JSON (including legacy `done`/`reviewed`+BLOCKER) round-trip.

---

## PHASE 03 — Recovery and resume

### RC-12 — Journal, checkpoints, lease/heartbeat, recovery manager
- Phase: 03 | Priority: P0 | Complexity: L
- Findings: F-REC-001, F-MP-008
- New files: `.agent/core/recovery/checkpoint-manager.js`,
  `.agent/core/recovery/recovery-manager.js`, execution journal repository
- Files expected to change: shared step runner (record stage start/finish + checkpoint after each step),
  `worker.js` CLI (new commands), `server.js` startup hook (scan dead `running`).
- Proposed:
  - `worker.js pause <id>`, `resume <id>`, `cancel <id>`, `status <id>` (resume routes `paused → queued →
    running` per §7).
  - Lease heartbeat file/row updated each step/interval; TTL defined in design; stale lease + `running` →
    `interrupted` on server/worker start.
  - Checkpoint granularity: per completed step/task + worktree/branch SHAs so resume continues without
    redoing completed tasks; never auto-retry destructive steps (e.g., cherry-pick) without policy.
  - Retry policy: maxAttempts, no infinite loops; failure classes ENV/DEPENDENCY/TEST/IMPLEMENTATION/
    CONTEXT/REQUIREMENTS/TIMEOUT.
- Acceptance: kill-worker test → interrupted; resume continues after last checkpoint; cancel clean +
  logged; recovery test suite passes (new `tests/recovery/`).

---

## PHASE 04 — Core refactoring

### RC-13 — ExecutionEngine, strategies, stages, GitService, WorkspaceManager, providers/mock
- Phase: 04 | Priority: P0 | Complexity: L
- Findings: F-MP-009, F-DUP-001, TD-37, F-PAR-001, F-RV-002
- New files: `.agent/core/execution/execution-engine.js`,
  `strategies/serial-strategy.js`, `strategies/parallel-strategy.js`, `stages/*.js`,
  `.agent/core/git/git-service.js`, `.agent/core/workspace/workspace-manager.js`,
  `.agent/core/providers/provider-interface.js`, `claude-provider.js`, `mock-provider.js`
- Files expected to change: `worker.js` becomes thin CLI (keep commands + exports/exit codes; preserve
  `CLAUDE_BIN` behavior in Claude provider or inject via env for tests), parallel tool modules moved or
  wrapped into `core/`, `staged-parallel-integration.js`, `isolated-worktree-manager.js`,
  `worktree-file-guard.js`, `async-claude-runner.js` (re-export or move with wrappers).
- Mock provider simulates: success, failure, timeout, invalid review, blocker.
- Do NOT change behavior in the same step; move + tests green first.
- Acceptance: `run-once`, `review`, `finish`, `parallel-build`, `plan-tasks`, `preview-schedule`,
  `parallel-status` work via wrappers; tests pass with mock; no git commands outside GitService (define
  scope incl. hooks); worker no longer requires `server.js`.

### RC-14 — Event bus + event store + canonical events (dual-write legacy)
- Phase: 04 | Priority: P1 | Complexity: L
- Findings: F-EVT-001, F-EVT-002, F-MP-006, F-ST-005
- New files: `.agent/core/events/event-bus.js`, `event-store.js`, contract doc/types
- Files expected to change: worker engine emission (replace/augment `monitorEvent`), `server.js`
  (optional event query API later in 08), companion hook stays legacy until 09 (or emits both via a
  small adapter if approved under hook rules — hook edits need approval).
- Acceptance: events persisted with `eventId`, `schemaVersion`, `sequence`, ISO timestamp, `requestId`,
  `executionId`, `type`, `source`, `data`; replay returns timeline; legacy files still produced or
  companion tests still pass.

### RC-15 — Server service split
- Phase: 04 | Priority: P1 | Complexity: M
- Findings: TD-37, F-UI-001 (prerequisite)
- Proposed: Extract route handlers/business logic from `server.js` into services (request, memory, hooks,
  skills, graph) leaving `server.js` as HTTP layer; keep endpoints/auth identical.
- Acceptance: all 141 agent-UI tests pass; no direct file writes outside repositories/services.

---

## PHASE 05 — Quality gates and profiles

### RC-16 — Full quality engine (9 stages, structured result)
- Phase: 05 | Priority: P0 | Complexity: L
- Findings: F-QP-001, F-RV-001, F-MP-005
- New files: `.agent/core/quality/quality-engine.js`, stage modules
- Files expected to change: ExecutionEngine integration; review prompt uses structured JSON; results
  persisted on execution/review (DB).
- Stages: syntax, typecheck, lint, unit, integration, build, requirements/acceptance, AI review, final
  verdict; values PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR; `SKIPPED` ≠ `PASS`.
- Acceptance: serial and parallel both invoke pipeline (unit with mock provider); invalid review →
  ERROR; acceptance criteria checked; old `taskCheck` flags mapped.

### RC-17 — Profiles + SPFx extraction + installer auto-detect
- Phase: 05 (profiles) / 10 (installer) | Priority: P1 | Complexity: L | Approval: OPEN-08 (hook change)
- Findings: F-HK-001, F-HK-003, F-MP-010
- New files: `.agent/profiles/base/…`, `spfx/…`, `nodejs/…`, `react/…`, `python/…`
- Files expected to change (approval required): `.agent/hooks/pre-commit-check.js` becomes thin executor
  of profile rules; `.agent/tools/install-agent.js` detects profile.
- Acceptance: SPFx fixture passes SPFx rules; non-SPFx project does not run SPFx rules; profile
  suggestion works on fixtures; hook tests updated.

### RC-18 — Test pyramid, coverage, regression suite
- Phase: 05 | Priority: P1 | Complexity: M
- Findings: F-TEST-001, F-TEST-002, F-OPS-004, F-MP-010
- Proposed: Add `tests/unit`, `tests/integration`, `tests/e2e`, `tests/recovery`, `tests/mocks` (per
  plan) while keeping existing suites; decide coverage method (Node built-in coverage vs new devDependency
  per rule 5 — record in DECISIONS); regression tests: reject plan, change after review, invalid review,
  parallel integration.
- Acceptance: `node --test` or documented command runs all; coverage report generated (if tool chosen).

---

## PHASE 06 — Context, routing, budget

### RC-19 — Context builder + adaptive router + budget manager + usage tracking + impact analysis
- Phase: 06 | Priority: P1 | Complexity: L
- Findings: F-RT-001..004, F-MP-011
- New files: `.agent/core/context/context-builder.js`, `.agent/core/budget/budget-manager.js`,
  routing history module (wrap `route.js`)
- Proposed: rank files via `graph-deps.js` + metadata + recent executions with file/token caps; history
  per model per task type (define task-type taxonomy) with points router as fallback; log routing
  decisions with reasons; budget counters (`maxAttempts, maxDuration, maxModelCalls, maxParallel`) with
  `budget.warning|budget.exceeded` + pause/notify; usage per request/execution/task stored; impact
  analysis section added to plan.
- Acceptance: simple task context smaller than whole repo; router reasons logged; budget exceeded pauses
  and notifies; usage stats per request visible; real model IDs validated (OPEN-10).

---

## PHASE 07 — Memory phase 2

### RC-20 — Extend existing memory (no rebuild)
- Phase: 07 | Priority: P1 | Complexity: L | Decision: OPEN-09
- Findings: F-MEM-001, F-MEM-002, F-MP-012
- Existing to preserve: HMAC-signed decisions, key at `~/.agent009/memory.key`, FORBIDDEN filter,
  max-5 injection, 90-day default expiry, proposal threshold 2, 3 proposals/run, categories/lessons caps,
  `memoryState` computed `ineffective`, distiller hooks, write APIs, `memory.test.js` (14).
- Proposed additions:
  - Success memory store per task type (approved? auto? define policy with owner).
  - Lifecycle: proposed → approved → active → evaluated → renewed/revised/retired; renewal API/CLI;
    migration of existing files (keep key external, verify signatures).
  - Per-rule stats: used, applicableTasks, successfulTasks, repeatedFailures, lastUsed; persisted
    `ineffective` flag tied to outcomes (afterFinish/evaluation).
  - Memory search by scope + task type; memory read dashboard API (GET rules/proposals/lessons/history);
    memory.* events in event contract.
  - Count unsigned/rejected lines surfaced in state.
- Acceptance: old memory files migrate and still verify; unsigned decision ignored AND counted; expired
  rule excluded automatically; repeated error after approval visible in dashboard; `CLAUDE.md` unchanged.

---

## PHASE 08 — Dashboard command center

### RC-21 — Dashboard features
- Phase: 08 | Priority: P2 | Complexity: L
- Findings: F-UI-001, F-MP-013, F-SEC-002
- Proposed: SSE live updates from event store (auth: host check + session cookie; read-only stream); live
  execution timeline; visual task graph; git diff viewer before merge; agent inspector (model, task,
  reason, attempts, time, files); run history + comparison; quality dashboard; usage dashboard (cost
  only if cost model approved — else mark "usage only"); memory dashboard (using 07 APIs); plan-version
  approval UI (from 01); pause/resume/cancel buttons (from 03 commands).
- Acceptance: user sees current activity without reading logs; approve/reject plan version from UI;
  pause/resume/cancel works; all actions keep `?k=` session-key requirement.

---

## PHASE 09 — Companion upgrade

### RC-22 — Companion canonical events, extended states, real overlay, restore, resource logging
- Phase: 09 | Priority: P2 | Complexity: L
- Findings: F-CMP-001..003, F-MP-014, TD-40, TD-41, TD-42
- Existing to preserve: 69 companion tests, SUCCESS-only-after-working rule, state controller mapping,
  independent file-reading architecture, FPS tiers (60/30/12) and hidden pause behavior, demo/log-state.
- Proposed:
  - Adapter reading canonical Event Store (or canonical JSONL in transition) while keeping legacy
    compatibility; extend visual states mapping (Planning, Reading, Coding, Testing, Reviewing,
    Debugging, WaitingApproval, ParallelWorking, Learning, Recovering) to existing anims/assets without
    breaking rigs.
  - Real data overlay: task x/y, model, tests passed, elapsed; no fake percentages.
  - Restore last known state after restart from event store (keep `startAtEnd` live tailing).
  - Tune FPS ranges per plan (Active 30–60, Working 24–30, Idle 10–15, Sleeping 1–5, hidden pauses) using
    existing scheduler; add renderer-level tests for `targetFps`.
  - Demo-mode resource logging: RAM/CPU via Electron `app.getAppMetrics()`; GPU metric optional or
    `NOT MEASURED` unless a dependency is approved.
- Acceptance: `node companion/test/run-all.js` passes (69+); survives dashboard restart; idle CPU
  measurably lower than active (document measurement method); success rule preserved.

---

## PHASE 10 — Release and productization

### RC-23 — Installer upgrade, version marker, upgrade manager, benchmarks, docs
- Phase: 10 | Priority: P2 | Complexity: L | Approvals: OPEN-08
- Findings: F-OPS-003, F-MP-015, F-DOC-001, F-TEST-002
- Proposed:
  - Version marker (`.agent/VERSION` or manifest) + Upgrade Manager backup → migrate → verify →
    rollback on fail.
  - Installer: profiles + DB init + doctor + updated hooks/permissions (approval required).
  - Fresh-install and V1→V2 upgrade tests (isolated temp dirs).
  - Multi-project: confirm per-project state DB/state; optional registry; keep `AGENT_ROOT`.
  - Benchmark suite: define 10 tasks × 6 categories (mock provider for CI; real-model runs only with
    explicit approval).
  - Docs: update `README.md`, `AGENT_GUIDE.md`, add `CHANGELOG.md`, `RELEASE_NOTES_V2.md`; do not modify
    `CLAUDE.md` without explicit approval; reconcile hook table and push policy.
  - Full mock E2E: request → plan → approve → build → review → finish (→ human merge marker).
- Acceptance: fresh install works; upgrade preserves data; benchmark documented; docs match commands;
  V2 tag ready (human creates tag).

---

## Cross-cutting proposed tasks

### RC-24 — Log/backup retention and payload privacy policy
- Phase: 02/04 | Priority: P2 | Complexity: M
- Findings: F-MP-017, F-ST-005
- Proposed: ISO timestamps in canonical events; rotate/cap JSONL logs; retention for backups; cap/redact
  event `data` (no secrets/keys/tokens; respect golden rule 8); document policy.

### RC-25 — Documentation reconciliation (no CLAUDE.md without approval)
- Phase: 10 (or earlier per approval) | Priority: P2 | Complexity: S
- Findings: F-DOC-001, F-MP-001, TD-38
- Proposed: Fix README push claim per OPEN-01, AGENT_GUIDE hook table (5 scripts, 9 registrations),
  `.agent/` path prefixes, mention `parallel-build` opt-in status, Node runtime matrix.

---

## Summary of proposed new files by phase

| Phase | New files |
|---|---|
| 01 | `.agent/contracts/request.schema.json`, `.agent/core/state-machine/request-state-machine.js`, `.agent/tools/doctor.js`, shared step-runner helper (final home in 04), error helper, plan-version helpers, new tests |
| 02 | `.agent/core/storage/database.js`, `.agent/core/storage/migrations/001_init.js`, repositories (request/plan/task/execution/review/event + usage), `.agent/tools/migrate.js`, `.agent/tools/export.js` |
| 03 | `.agent/core/recovery/checkpoint-manager.js`, `.agent/core/recovery/recovery-manager.js`, journal repository, `tests/recovery/*` |
| 04 | `.agent/core/execution/execution-engine.js`, strategies, stages, `.agent/core/git/git-service.js`, `.agent/core/workspace/workspace-manager.js`, providers (interface/claude/mock), `.agent/core/events/event-bus.js`, `event-store.js` |
| 05 | `.agent/core/quality/quality-engine.js`, `.agent/profiles/**`, pyramid test dirs |
| 06 | `.agent/core/context/context-builder.js`, `.agent/core/budget/budget-manager.js`, routing history module |
| 07 | memory lifecycle/stats modules or extension of `memory.js`/`memory-distiller.js`, memory read/search APIs |
| 08 | SSE endpoint + dashboard scripts/styles/views |
| 09 | companion event adapter, overlay, resource logging module |
| 10 | upgrade manager, version marker, benchmark fixtures, CHANGELOG, RELEASE_NOTES_V2 |

Every proposed file creation starts only after human `APPROVED` for its phase.
