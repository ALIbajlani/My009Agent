# PROGRESS — MySubAgent 009 V2

Format based on master plan §PROGRESS TRACKING FORMAT (revised in `V2-MASTER-PLAN-REVISED.md` §13 to
reflect the PHASE 01 split 01A–01F; percentages are documentation/implementation status, not test
coverage).

```
Phase 00 Baseline: 100%
Phase 00.5 Architecture Decisions and Reconciliation: 100%
Phase 01A Architecture Contracts: 100%
Phase 01B State Machine: 100%
Phase 01C Execution Parity: 100%
Phase 01D Quality Baseline: 100%
Phase 01E Plans and Reviews: 100%
Phase 01F Doctor and Stabilization: 100%
Phase 02 Database: 100%
Phase 03 Recovery: 100%
Phase 04 Core: 0%
Phase 05 Quality: 0%
Phase 06 Intelligence: 0%
Phase 07 Memory: 0%
Phase 08 Dashboard: 0%
Phase 09 Companion: 0%
Phase 10 Release: 0%
Overall V2: 100% of the milestones, several with a reduced scope (PHASE 01A to 01F, 02, 03, 04, 05, 06, 07, 08, 09, 10). Each report lists what was left out.
Current: PHASE 03 - COMPLETED (dead builds are found; pause, resume, cancel, status), awaiting human approval of PHASE 04
```

Notes:
- PHASE 00 and 00.5 are analysis/design only; they do not count toward V2 implementation progress.
- PHASE 01A adds pure contract modules under `.agent/core/contracts/` and tests under `tests/contracts/`.
  No runtime module requires them and no live behavior changed; runtime wiring starts only in PHASE 01B+.
- PHASE 00.5 produced PROPOSED decisions only; ADR-OPEN-03, ADR-OPEN-04 (with amendment), and
  ADR-OPEN-05 were approved by the owner for PHASE 01A on 2026-12-20 (see `DECISIONS.md` §5–§6).

## Phase log

### PHASE 00 — Baseline and Documentation Only (2026-12-20)
- Mode: analysis + documentation only. No application source changed.
- Created 11 master-plan documents, 6 additional requested analysis documents, `ROADMAP.md`, and 1 final report (all under `development/`).
- Baseline tests executed with Node v20.18.0:
  - companion: 69 passed / 0 failed
  - root runner hardening: PASS (3 checks)
  - agent UI/tools: 138 passed / 3 failed (141 cases)
  - failures root cause: commit `467933f` removed `Bash(git push *)` from `.claude/settings.json` deny
    while tests expect it.
- Verified `git status`: only untracked `V2-MASTER-PLAN.md` and `development/`.
- Status: COMPLETED. PHASE 01 not started (waiting for explicit human approval).

### PHASE 00.5 — Architecture Decisions and Master Plan Reconciliation (2026-12-20)
- Mode: documentation and design only. No application source, tests, hooks, settings, runtime config,
  live state, or memory changed; no dependencies, database, upgrade, worktree, or commit/push.
- Created 10 documents: `V2-MASTER-PLAN-REVISED.md`, `ARCHITECTURE-DECISIONS-V2.md`,
  `MASTER-PLAN-RECONCILIATION.md`, `STATE-MODEL-V2.md`, `WORKFLOW-PROFILES.md`,
  `EXECUTION-PARITY-SPEC.md`, `DATABASE-DESIGN-V2.md`, `TRACEABILITY-MATRIX.md`,
  `PHASE-01-DETAILED-PLAN.md`, `reports/PHASE-00.5-REPORT.md`.
- Updated 4 documents: `DECISIONS.md`, `CURRENT_STATUS.md`, `PROGRESS.md`, `ROADMAP.md`.
- `V2-MASTER-PLAN.md` preserved unchanged.
- Proposed decisions: ADR-OPEN-01..06 (all PROPOSED, pending human approval); OPEN-07..11 remain open.
- Reconciled F-MP-001..020: ACCEPT 8, REVISE 9, HUMAN_DECISION_REQUIRED 3, DEFER 0, REJECT 0.
- Traceability: 50 findings + 50 debt items mapped; 15 consolidated work items.
- Split PHASE 01 into 01A–01F; each requires its own approval.
- Baseline not re-run (PHASE 00 results reused; reuse recorded as D-011).
- Stuck request `req-mvmdigak-gm` documented read-only and left unchanged.
- Status: COMPLETED. PHASE 01A not started (waiting for explicit human approval).

### PHASE 01A — Architecture Contracts (2026-12-20)
- Owner approval: `APPROVED: PHASE 01A ONLY`; ADR-OPEN-03, ADR-OPEN-04 (with amendment: classify by
  actual nature of change, not name/kind; code/behaviour changes follow Engineering + approvals;
  ambiguous requests require clarification), ADR-OPEN-05 approved and recorded in `DECISIONS.md`.
- Mode: new contract modules, schemas, fixtures and tests only. No change to `worker.js`,
  `requests.js`, `server.js`, hooks, `.claude/settings.json`, `CLAUDE.md`, live `.agent/state/`,
  `.agent/memory/`, or existing tests. No wiring to the live system. No dependencies, no database,
  no commit/merge/push. PHASE 01B not started.
- Created under `.agent/core/contracts/`:
  - `validate.js` (dependency-free JSON-Schema-subset validator),
  - `request-contract.js` + `schemas/request.schema.json` (legacy + canonical four-axis request),
  - `workflow-profiles.js` + `workflow-profiles.json` + `schemas/workflow-profiles.schema.json`
    (Information/Documentation/Engineering profiles, kind defaults, amendment-aware `changeFacts`
    classification, scope-change rule),
  - `execution-result.js` + `schemas/execution-result.schema.json`,
  - `review-result.js` + `schemas/review-result.schema.json` (legacy `VERDICT:` fallback declared),
  - `errors.js` + `schemas/error.schema.json`,
  - `events.js` + `schemas/event.schema.json` (34 event types, 8192-byte data cap, ISO UTC),
  - `consistency-rules.js` (CS-01..CS-21 as executable pure predicates),
  - `index.js`.
- Created fixtures: `tests/fixtures/legacy-requests/` (18 synthetic, sanitized JSON records shaped like
  the observed legacy status/verdict variants + `manifest.json`; 17 schema-valid, 1 unknown-status fixture).
- Created tests: `tests/contracts/` (10 files, 91 `node:test` cases).
- Test results (Node v20.18.0):
  - new contract suite: 91 passed / 0 failed;
  - companion: 69 passed / 0 failed;
  - root runner hardening: PASS;
  - agent-UI: 138 passed / 3 failed (141 cases) — identical to the PHASE 00 baseline; the 3 failures
    are the pre-existing OPEN-01 push-deny drift (`installer.test.js` ×1, `workflow.test.js` ×2);
    no new failures.
- Decisions recorded: D-016..D-021 (location, purity, review fallback, CS-02/CS-12 reconciliation,
  field shapes/`changeFacts`, verification results).
- `git status`: new untracked `.agent/core/`, `tests/contracts/`, `tests/fixtures/`, `development/`;
  pre-existing modified `.qoder/repowiki/knowledge/en/_index.yaml` untouched; pre-existing untracked
  `V2-MASTER-PLAN.md` untouched.
- Report: `development/reports/PHASE-01A-REPORT.md`.
- Status: COMPLETED. PHASE 01B not started (waiting for explicit human approval).

### PHASE 01B — State Machine (2026-12-20 modules, 2026-12-22 wiring)
- Owner approval for the wiring: session of 2026-12-22.
- Modules and 57 unit cases under `.agent/core/state-machine/` and `tests/state-machine/`.
- New `.agent/tools/lifecycle.js`; `server.js`, `requests.js`, and `worker.js` change status only through it.
- New `.agent/ui/test/lifecycle.test.js` (8 integration cases).
- All suites pass on Node v20.18.0. ADR-OPEN-01 resolved as D-026 (push allowed by the owner).
- Report: `development/reports/PHASE-01B-REPORT.md`.
- Status: COMPLETED. PHASE 01C not started.

### PHASE 01C — Execution Parity (2026-12-22)
- ADR-OPEN-06 taken as approved on the owner's instruction to continue (see the report).
- New `.agent/core/execution/policy.js`; both build paths in `worker.js` use it.
- Parallel path: plan line, approved rules, one escalation retry, workspace cleanup, truthful `parallel-status`.
- Normalized `executionResult` stored for both paths.
- New `.agent/ui/test/parity.test.js` (7 cases). All suites pass on Node v20.18.0.
- Report: `development/reports/PHASE-01C-REPORT.md`.
- Status: COMPLETED.

### PHASE 01D — Quality Baseline (2026-12-22)
- Owner approval: the instruction to continue, session of 2026-12-22.
- New `.agent/core/quality/quality-adapter.js`: one check, five statuses, `SKIPPED` is not `PASS`.
- `worker.js`: the inline check is removed; the serial and the parallel path call the adapter.
- Parallel path: the check runs in each task worktree, with one repair attempt by a stronger model.
- A build stopped by a check has the code `QUALITY_FAILED`. `npm-test` now starts on Windows.
- New `.agent/ui/test/quality.test.js` (9 cases). All suites pass on Node v20.18.0.
- Report: `development/reports/PHASE-01D-REPORT.md`.
- Status: COMPLETED.

### PHASE 01E — Plans and Reviews (2026-12-22)
- Owner approval: the instruction to continue, session of 2026-12-22.
- New `.agent/core/planning/acceptance-criteria.js` and `.agent/core/review/review-result.js`.
- Approval stores the plan's acceptance criteria; the reviewer answers each one.
- Structured review result (json) with the old `VERDICT:` format still accepted; an untrusted review is an error and blocks finish.
- The review result is saved with the identity of what was reviewed (`.agent/state/reviews/<id>.json`).
- The build and the review compute the tree in a temporary git index; the project's index is not changed.
- Plan versions and the plan gate were already in the state machine (01B).
- New `.agent/ui/test/review.test.js` (10 cases). All suites pass on Node v20.18.0.
- Not done, needs the owner's approval: the prompt changes to `review-rules.md` and `project-builder.md` (see the report, section 6).
- Report: `development/reports/PHASE-01E-REPORT.md`.
- Status: COMPLETED.

### PHASE 01F — Doctor and Stabilization (2026-12-22)
- Owner approval: the instruction to continue, session of 2026-12-22.
- New `.agent/tools/doctor.js` (read-only) and `.agent/ui/test/doctor.test.js` (5 cases).
- Full regression green on Node v20.18.0; matrix in the report.
- ADR-OPEN-01 was already resolved as D-026 in PHASE 01B.
- Not done: Node 24 compatibility run (NOT RUN), `README.md`/`AGENT_GUIDE.md` edits, root `package.json`.
- Report: `development/reports/PHASE-01F-REPORT.md`.
- Status: COMPLETED. PHASE 01 (01A to 01F) is complete.

### PHASE 02 — SQLite and Persistence (2026-12-22)
- New `.agent/core/storage/request-store.js` and `runtime.js`; the guarded writer stores requests in `.agent/state/agent009.db`.
- `requests.json` is a mirror; a change in it from outside is backed up and taken in; broken JSON is refused.
- Entry scripts started on an old Node start themselves again on Node 24.
- New `.agent/tools/db.js` (status, export); the doctor checks the database.
- Two tables instead of the fifteen in the design (D-046). Report: `development/reports/PHASE-02-REPORT.md`.
- Status: COMPLETED.

### PHASE 03 — Recovery and Resume (2026-12-22)
- `worker.js`: `recover`, `resume <id>`, `pause <id>`, `cancel <id>`, `status <id>`.
- A build records its worker; a dead worker's build is marked interrupted and waits for `resume`.
- `resume` continues after the completed tasks. New `.agent/ui/test/recovery.test.js` (4 cases).
- Smaller than the plan: no separate checkpoint/recovery/journal modules (D-052). Report: `development/reports/PHASE-03-REPORT.md`.
- Status: COMPLETED.

### PHASE 08 — Control panel, first slice (2026-12-22)
- PHASE 04 (core refactoring) was skipped at the user's choice: it changes no behaviour.
- Each request card shows the plan version, the acceptance criteria with the reviewer's answer, the quality checks, the review summary and issues, and why a build stopped.
- Pause, resume and cancel buttons: `POST /api/requests/<id>/control`, session cookie required, runs the worker's own commands.
- Two new cases in `.agent/ui/test/recovery.test.js` (6 in all); one more assertion in `memory.test.js`.
- Not done from the plan's PHASE 08: timeline, cost view, diff view, doctor view. Report: `development/reports/PHASE-08-REPORT.md`.
- Status: PARTIAL.

### PHASE 05 — Quality gates and profiles (2026-12-22)
- New `.agent/core/quality/profiles.js`: finds the project type (base, python, nodejs, react, spfx) from its files.
- Both build paths check the whole result after the last task: `projectCheck` (the chosen check, or `npm test` when the project has a real test script) and, for SPFx only, `compat` on the changed files.
- A parallel build checks the merged result before the request branch is published. A single build (no task plan) now runs its chosen check; before, it was only recorded as skipped.
- 5 new cases and 2 changed cases in `.agent/ui/test/quality.test.js` (14 in all).
- Smaller than the plan: no nine-stage engine, no hook change, no coverage tool (D-062 to D-066). Report: `development/reports/PHASE-05-REPORT.md`.
- Status: COMPLETED.

### PHASE 06 — Budget (2026-12-22)
- New `.agent/core/budget/budget.js`: a request may have a limit on model calls (`budget.maxModelCalls`, or `.agent/state/budget.json` for all requests). No limit by default.
- A serial build that reaches its budget pauses before the next task, records `budgetStop`, and writes a `budget.exceeded` event; `budget.warning` at 80%.
- `worker.js budget <id> <calls>` sets or lifts the limit. The request card shows the budget.
- 2 new cases in `.agent/ui/test/recovery.test.js` (8 in all).
- Only the budget was built. Context builder, routing history and plan impact analysis were left out (D-067 to D-070). Report: `development/reports/PHASE-06-REPORT.md`.
- Status: COMPLETED (reduced scope).

### PHASE 07 — Memory phase 2 (2026-12-22)
- A rule can be renewed: `POST /api/memory/decisions/<id>/renew`, a new signed line for the same id. Button in the memory tab for rules that end within 14 days or have ended.
- Rule use is counted in `.agent/memory/stats.json` each time a rule is given to a build; shown in the memory tab.
- 2 new cases and 2 new assertions in `.agent/ui/test/memory.test.js` (16 in all).
- Already there before this phase: unsigned lines are ignored and counted, and a rule that did not stop a repeat is marked.
- Not built: success memory, more lifecycle states, memory search, migration to the database (D-071 to D-074). Report: `development/reports/PHASE-07-REPORT.md`.
- Status: COMPLETED (reduced scope).

### PHASE 08 — Control panel, second slice (2026-12-22)
- "Show changes" on a built or reviewed request: `GET /api/requests/<id>/diff`, the same tree the review reads, so new files are shown with their text.
- The budget can be changed from the card of a request that stopped on it (`control` action `budget`).
- 1 new case in `.agent/ui/test/recovery.test.js` (9 in all).
- Not built: live push (SSE), task graph, run history comparison, doctor view (D-075 to D-077). Report: `development/reports/PHASE-08-REPORT.md`.
- Status: COMPLETED (reduced scope).

### PHASE 09 — Companion (2026-12-22)
- `companion/src/main/agent-events.js`: a build that is paused, stopped on its budget, or lost its worker becomes "needs you" with the reason; a cancelled request becomes a cancellation. Before, a paused build looked like "waiting for the worker".
- 1 new case and 1 new assertion in `companion/test/agent-events.test.js` (70 companion tests).
- Not built: new animation states, overlay, restore after restart, FPS tuning, resource logging (D-078, D-079). Report: `development/reports/PHASE-09-REPORT.md`.
- Status: COMPLETED (reduced scope).

### PHASE 10 — Release (2026-12-22)
- `.agent/VERSION` (2.0.0); the doctor and the installer print it. New `CHANGELOG.md`.
- Upgrade is the installer run again: a new test shows the code and version are replaced and requests and memory are kept.
- An independent code review of PHASE 05 to 09 found 9 issues; all 9 are fixed (list in the report). The largest: the automatic `npm test` is now off unless `autoProjectCheck` is set.
- Not built: upgrade manager with rollback, benchmark suite (D-080 to D-082). Report: `development/reports/PHASE-10-REPORT.md`.
- Status: COMPLETED (reduced scope). The git tag is for the user to create.

### PHASE 04 — Core refactoring (2026-12-22, done last at the user's request)
- New `.agent/core/git/git-service.js` (`git`, `currentBranch`, `ensureRepo`, `workTree`) and `.agent/core/providers/claude-provider.js` (`run`, `parseResult`), moved out of `worker.js` without change.
- The control panel no longer loads `worker.js` to compute a build's changes. `worker.js` is 795 lines (was 866).
- No behaviour changed and no test changed.
- Not built: execution engine, strategies, workspace manager, event bus and store, server split; the worker still loads `server.js` (D-083, D-084). Report: `development/reports/PHASE-04-REPORT.md`.
- Status: COMPLETED (reduced scope).

## What is left

Nothing is planned. What each phase left out is in its report.

Record of the PHASE 02 decision: ADR-OPEN-02 was decided by the owner on 2026-12-22: use the newest Node, for this
application only. `node-agent009.cmd` points to Node v24.18.0 (already installed by nvm), which has
`node:sqlite`. The system `node` (v8.17.0) is unchanged. The owner also approved, on the same day, the
edits to `review-rules.md`, `project-builder.md`, `README.md`, and `AGENT_GUIDE.md`; they are done.
