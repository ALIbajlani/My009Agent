# MySubAgent 009 — V2 Master Implementation Plan
Version: 2.0.0
Date: 2026-12-20
Mode: Incremental Upgrade - No Full Rewrite
Executor: Claude Code
Supervisor: Human Owner + ChatGPT Architect

---

## 1. MISSION

Upgrade MySubAgent 009 from a working personal automation system into a reliable, measurable, recoverable AI Development Orchestration Platform.

Claude Code is the brain.
MySubAgent is the system that manages the brain.

Core principle:
```
AI proposes.
System validates.
Human approves.
Worker executes.
System verifies.
```

Do NOT remove existing features. Improve reliability first, intelligence second.

---

## 2. GOLDEN RULES - MUST FOLLOW

1. NO full rewrite. Refactor incrementally.
2. DO NOT delete any existing feature without explicit human approval.
3. DO NOT modify `CLAUDE.md` without explicit approval.
4. DO NOT change hooks or permission settings without explicit approval.
5. DO NOT install new dependencies without justification in DECISIONS.md.
6. DO NOT modify live runtime data in `.agent/state/` or `.agent/memory/` unless task requires it and backup exists.
7. DO NOT commit, merge or push without explicit human command.
8. DO NOT include secrets, API keys, tokens, passwords, private conversations in any report or new file.
9. NEVER mark a task DONE without evidence: test output, file reference, or verifiable behavior.
10. NEVER proceed to next PHASE without human saying `APPROVED`.
11. ALWAYS preserve Windows compatibility.
12. ALWAYS preserve existing CLI commands if possible. If breaking change is needed, keep backward-compatible wrapper.
13. ALWAYS distinguish CONFIRMED FACT (from code) vs ASSUMPTION.
14. ALWAYS update `development/CURRENT_STATUS.md` and `development/PROGRESS.md` at end of each phase.
15. If a requirement conflicts with existing stable behavior, STOP and ask human.

---

## 3. HOW CLAUDE CODE MUST WORK

For every PHASE:

1. Read the PHASE section completely.
2. Analyze actual code in the repo. Do not assume file contents.
3. Create/update documentation in `development/`.
4. Implement changes in small steps.
5. Run relevant tests.
6. Record results in `development/reports/PHASE-XX-REPORT.md`.
7. Update:
   - `development/CURRENT_STATUS.md`
   - `development/PROGRESS.md`
   - `development/DECISIONS.md`
   - `development/TECHNICAL_DEBT.md`
8. Stop and output:
   - What was done
   - Files created/modified
   - Tests executed + actual output
   - Tests NOT executed + reason
   - Remaining risks
   - Questions for human
9. Wait for `APPROVED`.

Test isolation rule:
- Use temporary fixtures for tests that modify state.
- If a test would modify live project state and cannot be isolated, DO NOT run it. Document as NOT EXECUTED.

---

## 4. PROJECT CONTEXT TO VERIFY IN PHASE 00

Expected components from user description:

- `ui/server.js` - Dashboard on 127.0.0.1:4317
- `.agent/state/requests.json` - Current request store
- `.agent/state/events.jsonl` - Current event log
- `tools/requests.js` - Request management
- `tools/worker.js` - Build / Review / Finish
- `tools/route.js` - Model selection by points
- `tools/task-planner.js`, `task-decomposer.js`, `safe-scheduler.js`
- `tools/staged-parallel-integration.js`, `isolated-worktree-manager.js`, `worktree-file-guard.js`
- `tools/async-claude-runner.js`, `graph-deps.js`
- `.agent/hooks/` - 5 hooks
- `.agent/memory/` - lessons, proposals, decisions
- `companion/` - Electron + Three.js desktop companion

Lifecycle described:
```
pending -> awaiting_approval -> approved -> running -> built -> reviewed -> done
```

Verify all above against real code in PHASE 00. The real code is source of truth.

---

## 5. TARGET ARCHITECTURE V2

```
Dashboard + Companion + CLI
            |
      CONTROL PLANE
 Request / Approval / Config
            |
   ORCHESTRATION CORE
 State Machine / Planner / Scheduler /
 Execution Engine / Recovery / Budget / Events
            |
   +----------------------+
   |                      |
INTELLIGENCE LAYER   EXECUTION LAYER
Context / Router /   Serial / Parallel /
Memory / Providers   Worktree / Git
   |                      |
   +----------+-----------+
              |
        QUALITY LAYER
 Lint / Types / Tests / Build / AI Review / Acceptance
              |
          DATA LAYER
 SQLite / Events / Artifacts / Checkpoints / Telemetry
```

Architecture style: Modular Monolith in Node.js. No microservices. No Kafka. No Redis. No PostgreSQL for V2.

---

## 6. TARGET FOLDER STRUCTURE (Create gradually, only when needed)

```
.agent/core/state-machine/
.agent/core/storage/
.agent/core/storage/migrations/
.agent/core/execution/
.agent/core/execution/strategies/
.agent/core/execution/stages/
.agent/core/recovery/
.agent/core/routing/
.agent/core/context/
.agent/core/memory/
.agent/core/quality/
.agent/core/budget/
.agent/core/events/
.agent/core/providers/
.agent/core/workspace/
.agent/core/git/
.agent/core/telemetry/
.agent/contracts/
.agent/profiles/
development/
development/phases/
development/reports/
tests/unit/
tests/integration/
tests/e2e/
tests/recovery/
tests/mocks/
```

Do NOT create empty folders for future use. Create when implementing.

---

## 7. STATE MACHINE SPEC

Replace free text status with controlled transitions.

Required states:
```
pending, planning, awaiting_approval, approved, queued,
running, paused, built, validating, reviewing,
blocked, rework, verified, committed, ready_to_merge,
merged, failed, interrupted, cancelled,
waiting_for_user, timed_out, budget_exceeded, rejected
```

Allowed transitions (implement and enforce):
```js
const TRANSITIONS = {
  pending: ['planning','cancelled'],
  planning: ['awaiting_approval','failed','cancelled'],
  awaiting_approval: ['approved','rejected','planning'],
  approved: ['queued','cancelled'],
  queued: ['running','paused','cancelled'],
  running: ['built','failed','interrupted','paused','waiting_for_user','timed_out'],
  paused: ['queued','cancelled'],
  built: ['validating','failed'],
  validating: ['reviewing','failed'],
  reviewing: ['verified','blocked','failed'],
  blocked: ['rework','cancelled'],
  rework: ['running','planning'],
  verified: ['committed'],
  committed: ['ready_to_merge'],
  ready_to_merge: ['merged'],
  failed: ['rework','cancelled'],
  interrupted: ['queued','cancelled'],
  waiting_for_user: ['running','cancelled'],
  rejected: ['planning','cancelled']
};
```

Rules:
- All status changes go through `RequestStateMachine.canTransition(from,to)` and `transition()`.
- Invalid transition = error, no silent update.
- Every transition writes an event.
- Claude output alone NEVER marks request DONE. System decides based on checks.

---

## 8. DATABASE SPEC - SQLite

Use SQLite, file:
```
.agent/state/agent009.db
```

Keep JSON as export/backup format, not as primary store after migration.

Phase 2 minimum tables:
```sql
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  title TEXT,
  status TEXT NOT NULL,
  project_path TEXT,
  branch TEXT,
  plan_version INTEGER DEFAULT 1,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  content_path TEXT,
  status TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  title TEXT,
  status TEXT,
  files TEXT,
  attempt INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS executions (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  strategy TEXT,
  status TEXT,
  started_at TEXT,
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  execution_id TEXT,
  verdict TEXT,
  reviewer TEXT,
  reviewed_tree TEXT,
  details TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT UNIQUE,
  type TEXT,
  request_id TEXT,
  execution_id TEXT,
  source TEXT,
  timestamp TEXT,
  data TEXT
);
```

Later add: checkpoints, model_usage, lessons, proposals, decisions, artifacts, approvals.

Requirements:
- Migrations folder with numbered SQL/JS files.
- Repository layer, no raw SQL in UI/Worker.
- Migration script from `requests.json` to SQLite with backup.
- Rollback/export script to JSON.

---

## 9. QUALITY PIPELINE SPEC

Both serial and parallel builds MUST use the same validation pipeline.

Order:
```
1. Syntax
2. Typecheck (if available)
3. Lint (if available)
4. Unit Tests
5. Integration Tests (if available)
6. Build
7. Requirements / Acceptance Criteria check
8. AI Review
9. Final Verdict
```

Result format:
```json
{
  "syntax": "PASS",
  "types": "PASS",
  "lint": "PASS",
  "unitTests": "PASS",
  "integrationTests": "SKIPPED",
  "build": "PASS",
  "requirements": "PASS",
  "aiReview": "OK"
}
```

Allowed values: `PASS, FAIL, SKIPPED, NOT_APPLICABLE, ERROR`
`SKIPPED` is NOT `PASS`.

AI Review must output structured JSON, not just text:
```json
{
  "verdict": "OK",
  "summary": "...",
  "issues": [],
  "requirements": []
}
```
Allowed verdict: `OK, BLOCKER`
If review output is invalid/unparseable: mark review stage as `ERROR`, do NOT mark as verified.

Review must reference actual git tree/hash being reviewed. Files changed after review require new review.

---

## 10. EVENT CONTRACT

Every event:
```json
{
  "eventId": "EVT-00001",
  "schemaVersion": 1,
  "type": "task.completed",
  "requestId": "REQ-0091",
  "executionId": "RUN-003",
  "timestamp": "2026-12-20T11:15:00Z",
  "source": "worker",
  "sequence": 1,
  "data": {}
}
```

Required event types:
```
request.created, plan.created, plan.approved, plan.rejected,
execution.started, execution.completed, execution.failed,
task.started, task.completed, task.failed,
review.started, review.passed, review.blocked,
memory.lesson.created, memory.proposal.created, memory.decision.approved,
worker.interrupted, budget.warning, budget.exceeded
```

---

## PHASE 00 — BASELINE AND DOCUMENTATION ONLY

Objective: Understand real system before changing anything.

DO NOT modify application source code in this phase.

Tasks:
- [ ] List all source files, sizes, LOC, responsibilities.
- [ ] Map dependencies between modules.
- [ ] Document real request lifecycle from code.
- [ ] Document real execution flow serial vs parallel.
- [ ] Document real review logic in `worker.js`.
- [ ] Document real routing logic in `route.js`.
- [ ] Document real memory flow.
- [ ] Document real hooks behavior.
- [ ] Document real dashboard API endpoints.
- [ ] Document real companion event flow.
- [ ] Run safe read-only tests. Record actual output.
- [ ] Identify technical debt.
- [ ] Identify features to preserve.

Create:
```
development/PROJECT_CONTEXT.md
development/CURRENT_ARCHITECTURE.md
development/SOURCE_INVENTORY.md
development/STATE_MODEL.md
development/TEST_BASELINE.md
development/TECHNICAL_DEBT.md
development/FEATURE_MATRIX.md
development/CURRENT_STATUS.md
development/BASELINE_REPORT.md
development/PROGRESS.md
development/DECISIONS.md
```

Acceptance:
- All files above exist.
- Every conclusion has file path + function name.
- Tests marked as EXECUTED only if actually run.
- No app source files modified. Verify with `git status`.

Report: `development/reports/PHASE-00-REPORT.md`
Stop and wait for APPROVED.

---

## PHASE 01 — STABILITY AND SINGLE SOURCE OF TRUTH

Objective: Fix lifecycle, unify validation, stop parallel/serial divergence.

Tasks:
- [ ] Implement `.agent/core/state-machine/request-state-machine.js` per Section 7.
- [ ] Implement `.agent/contracts/request.schema.json` and validation.
- [ ] Audit `worker.js` review/finish logic. Document parallelStaged behavior.
- [ ] Fix: parallel build MUST go through same Quality Pipeline as serial.
- [ ] Fix: parallel build MUST produce reviewable tree/commit for final review.
- [ ] Unify error format: `{code, message, phase, recoverable, details}`.
- [ ] Add Acceptance Criteria to plan: `id, description, status`.
- [ ] Add Plan Versioning: V1, V2... Only approved version can execute.
- [ ] Add Structured Review parser with fallback to legacy `VERDICT:` for compatibility.
- [ ] Create `tools/doctor.js` to check Node, Git, Claude, config, DB, tests.
- [ ] Document Node runtime: Agent runtime vs Target project runtime.

Acceptance:
- Invalid state transition is rejected.
- Rejected plan cannot execute.
- Parallel and serial both run quality checks.
- File changed after review blocks finish.
- `node .agent/tools/doctor.js` runs and reports READY / issues.
- Existing commands still work or have wrappers.

Report: `development/reports/PHASE-01-REPORT.md`
Wait for APPROVED.

---

## PHASE 02 — SQLITE AND PERSISTENCE

Objective: Replace JSON as primary store with SQLite safely.

Tasks:
- [ ] Add SQLite dependency (prefer `node:sqlite` if runtime supports, else `better-sqlite3` with justification).
- [ ] Create `.agent/core/storage/database.js`.
- [ ] Create `.agent/core/storage/migrations/001_init.js` per Section 8.
- [ ] Create repositories: request, plan, task, execution, review, event.
- [ ] Create migration tool: `tools/migrate.js` JSON -> SQLite with backup.
- [ ] Backup original `requests.json` to `.agent/state/backup/` with timestamp.
- [ ] Update `requests.js` and `server.js` to use repository layer.
- [ ] Keep JSON export for debugging: `tools/export.js`.
- [ ] Add DB integrity check to doctor.

Acceptance:
- Fresh install creates DB automatically.
- Old `requests.json` migrates without data loss.
- Restart preserves state.
- Corrupted JSON does not delete data.
- All writes go through repository, no direct file writes from multiple places.

Report: `development/reports/PHASE-02-REPORT.md`
Wait for APPROVED.

---

## PHASE 03 — RECOVERY AND RESUME

Objective: Survive crashes, power loss, timeouts.

Tasks:
- [ ] Create `.agent/core/recovery/checkpoint-manager.js`.
- [ ] Create `.agent/core/recovery/recovery-manager.js`.
- [ ] Create execution journal: every stage start/finish persisted.
- [ ] Add worker heartbeat / lease to detect dead worker.
- [ ] Implement commands:
  - `worker.js pause <id>`
  - `worker.js resume <id>`
  - `worker.js cancel <id>`
  - `worker.js status <id>`
- [ ] Implement retry policy with max attempts, no infinite loops.
- [ ] Classify failures: ENV, DEPENDENCY, TEST, IMPLEMENTATION, CONTEXT, REQUIREMENTS, TIMEOUT.
- [ ] On startup, detect `running` executions with dead worker and mark `interrupted`.

Acceptance:
- Kill worker mid-task -> system detects interrupted.
- Resume continues from last checkpoint, not from zero.
- Cancel is clean and logged.
- No automatic retry of destructive steps without policy.
- Recovery test suite passes.

Report: `development/reports/PHASE-03-REPORT.md`
Wait for APPROVED.

---

## PHASE 04 — CORE REFACTORING

Objective: Break God modules into testable engine. No behavior loss.

Tasks:
- [ ] Refactor `worker.js` into thin CLI + `ExecutionEngine`.
- [ ] Create:
  - `.agent/core/execution/execution-engine.js`
  - `.agent/core/execution/strategies/serial-strategy.js`
  - `.agent/core/execution/strategies/parallel-strategy.js`
  - `.agent/core/execution/stages/*.js`
  - `.agent/core/git/git-service.js`
  - `.agent/core/workspace/workspace-manager.js`
- [ ] Create Provider Interface:
  - `.agent/core/providers/provider-interface.js`
  - `.agent/core/providers/claude-provider.js`
  - `.agent/core/providers/mock-provider.js`
- [ ] Mock provider simulates: success, failure, timeout, invalid review, blocker.
- [ ] Create Event Bus + Event Store on SQLite.
- [ ] Separate `server.js` routes from business logic into services.
- [ ] Keep old CLI working via wrappers.

Acceptance:
- `worker.js run-once`, `review`, `finish` still work.
- Unit tests can run with mock provider, no real Claude calls.
- No direct git commands scattered; all via GitService.
- Events persisted and replayable.

Report: `development/reports/PHASE-04-REPORT.md`
Wait for APPROVED.

---

## PHASE 05 — QUALITY GATES AND PROJECT PROFILES

Objective: Make quality automatic and project-independent.

Tasks:
- [ ] Implement `.agent/core/quality/quality-engine.js` per Section 9.
- [ ] Integrate quality engine into ExecutionEngine.
- [ ] Create `.agent/profiles/` system:
  - `base/`, `spfx/`, `nodejs/`, `react/`, `python/` etc.
- [ ] Profile contains: language, package manager, check commands, source dirs.
- [ ] Auto-detect profile on `install-agent`.
- [ ] Move SPFx-specific rules from core checker into `spfx` profile.
- [ ] Add test pyramid:
  - `tests/unit/`
  - `tests/integration/`
  - `tests/e2e/`
  - `tests/recovery/`
- [ ] Add regression test for: reject plan, change after review, invalid review, parallel integration.

Acceptance:
- New project gets correct profile suggestion.
- SPFx project still passes its checks.
- Non-SPFx project does not run SPFx rules.
- E2E happy path passes on mock provider.
- Coverage report generated.

Report: `development/reports/PHASE-05-REPORT.md`
Wait for APPROVED.

---

## PHASE 06 — CONTEXT, ROUTING, BUDGET

Objective: Smarter, cheaper execution.

Tasks:
- [ ] Create `.agent/core/context/context-builder.js`.
- [ ] Use `graph-deps.js` + file metadata + recent executions to rank files.
- [ ] Implement context budget: max files, max tokens estimate.
- [ ] Upgrade `route.js` to Adaptive Router:
  - Keep current points logic as fallback.
  - Add history: success rate per model per task type.
  - Add escalation: retry -> escalate -> replan -> ask user.
- [ ] Add `.agent/core/budget/budget-manager.js`:
  - maxAttempts, maxDuration, maxModelCalls, maxParallel.
- [ ] Track model usage per request/execution/task.
- [ ] Add Impact Analysis to plan: affected files/modules/tests estimate.

Acceptance:
- Simple task does not load entire repo context.
- Router decision is logged with reasons.
- Budget exceeded pauses execution and notifies user.
- Usage stats available per request.

Report: `development/reports/PHASE-06-REPORT.md`
Wait for APPROVED.

---

## PHASE 07 — MEMORY PHASE 2

Objective: Learn from success, measure rule value, prevent memory bloat.

Keep existing safety: lessons never sent directly, only signed approved decisions.

Tasks:
- [ ] Add Success Memory: store successful strategies per task type.
- [ ] Add memory lifecycle: proposed -> approved -> active -> evaluated -> renewed/revised/retired.
- [ ] Track per rule: used, applicableTasks, successfulTasks, repeatedFailures, lastUsed.
- [ ] Flag rule as `ineffective` if error repeats after approval.
- [ ] Expire rules after 90 days unless renewed.
- [ ] Limit injected rules to top 5 matching scope.
- [ ] Add memory search by scope + task type.
- [ ] Add memory dashboard API.

Acceptance:
- Old memory files migrate.
- Unsigned decision is ignored and counted.
- Expired rule is excluded automatically.
- Repeated error after rule approval is visible in dashboard.
- `CLAUDE.md` remains stable (no auto rewrite).

Report: `development/reports/PHASE-07-REPORT.md`
Wait for APPROVED.

---

## PHASE 08 — DASHBOARD COMMAND CENTER

Objective: From request list to control center.

Tasks:
- [ ] Add Live Execution Timeline from events.
- [ ] Add Visual Task Graph (dependencies, status).
- [ ] Add Git Diff Viewer before merge.
- [ ] Add Agent Inspector: model, task, reason, attempts, time, files.
- [ ] Add Run History with comparison.
- [ ] Add Quality Dashboard.
- [ ] Add Usage/Cost Dashboard.
- [ ] Add Memory Dashboard.
- [ ] Use SSE for live updates, SQLite Event Store as source.

Acceptance:
- User can see what agent is doing now without reading logs.
- User can approve/reject plan version from UI.
- User can pause/resume/cancel from UI.
- All actions require session key `?k=` as before.

Report: `development/reports/PHASE-08-REPORT.md`
Wait for APPROVED.

---

## PHASE 09 — COMPANION UPGRADE

Objective: Real status, lower resource usage.

Tasks:
- [ ] Unify companion to use same Event Contract from Section 10.
- [ ] Add states: Planning, Reading, Coding, Testing, Reviewing, Debugging, WaitingApproval, ParallelWorking, Learning, Recovering.
- [ ] Show real data: Task x/y, model, tests passed, elapsed time.
- [ ] No fake progress. If unknown, show `working` without percentage.
- [ ] Add FPS modes: Active 30-60, Working 24-30, Idle 10-15, Sleeping 1-5, Hidden pauses render.
- [ ] Measure and log RAM/CPU/GPU in demo mode.
- [ ] Handle restart: restore last known state from Event Store.

Acceptance:
- `node companion/test/run-all.js` passes.
- Companion survives dashboard restart.
- Idle resource usage drops vs active.
- Success shown only for task seen working then completed (preserve current rule).

Report: `development/reports/PHASE-09-REPORT.md`
Wait for APPROVED.

---

## PHASE 10 — RELEASE AND PRODUCTIZATION

Objective: Stable installable V2.

Tasks:
- [ ] Upgrade `install-agent.js` + `install-agent.bat` for profiles + DB + doctor.
- [ ] Add Upgrade Manager: backup -> migrate -> verify -> rollback on fail.
- [ ] Test fresh install on empty folder.
- [ ] Test upgrade from V1 data.
- [ ] Add Multi-Project support (separate DB/state per project).
- [ ] Create Benchmark Suite: 10 tasks x 6 categories, run on mock + real.
- [ ] Update `README.md`, `AGENT_GUIDE.md`, `CHANGELOG.md`.
- [ ] Create `RELEASE_NOTES_V2.md`.
- [ ] Full E2E: request -> plan -> approve -> build -> review -> finish -> merge.

Acceptance:
- Fresh install works.
- Upgrade preserves data.
- Benchmark results documented.
- Docs match actual commands.
- V2 Stable tag ready (human creates tag).

Final Report: `development/reports/PHASE-10-REPORT.md` + `RELEASE_NOTES_V2.md`

---

## DEFINITION OF DONE FOR WHOLE V2

- [ ] All PHASE 00-10 reports exist.
- [ ] No P0 open issues.
- [ ] Parallel == Serial in quality gates.
- [ ] Recovery tested.
- [ ] SQLite migration tested.
- [ ] Mock E2E passes.
- [ ] Doctor reports READY.
- [ ] Docs updated.
- [ ] Human final approval.

---

## PROGRESS TRACKING FORMAT

Update `development/PROGRESS.md` after each phase:

```
Phase 00 Baseline: 0-100%
Phase 01 Stability: 0-100%
Phase 02 Database: 0-100%
Phase 03 Recovery: 0-100%
Phase 04 Core: 0-100%
Phase 05 Quality: 0-100%
Phase 06 Intelligence: 0-100%
Phase 07 Memory: 0-100%
Phase 08 Dashboard: 0-100%
Phase 09 Companion: 0-100%
Phase 10 Release: 0-100%
Overall V2: 0-100%
Current: PHASE XX - description
```

END OF MASTER PLAN.
Wait for human APPROVED before starting next phase.
```