# PHASE-01-DETAILED-PLAN — milestones 01A through 01F (PROPOSED)

> **STATUS: PROPOSED — planning artifact only. NOTHING APPROVED, NOTHING IMPLEMENTED.**
> PHASE 00.5 — documentation and design only. No source, tests, hooks, settings, runtime configuration,
> live state, or memory was modified.
>
> Replaces the single large PHASE 01 block of `development/ROADMAP.md` with six smaller milestones:
> **01A, 01B, 01C, 01D, 01E, 01F**. Each milestone requires **its own explicit human approval**
> (`APPROVED: PHASE 01x`) before implementation (golden rule 10;
> `ARCHITECTURE-DECISIONS-V2.md` §0 approval protocol, proposed).
>
> Design references (all PROPOSED):
> `V2-MASTER-PLAN-REVISED.md`, `ARCHITECTURE-DECISIONS-V2.md` (ADR-OPEN-01..06),
> `STATE-MODEL-V2.md`, `WORKFLOW-PROFILES.md`, `EXECUTION-PARITY-SPEC.md`, `DATABASE-DESIGN-V2.md`,
> `MASTER-PLAN-RECONCILIATION.md`, `TRACEABILITY-MATRIX.md`.
> Evidence base (PHASE 00, reused): `V2-GAP-ANALYSIS.md`, `TECHNICAL_DEBT.md`, `STATE_MODEL.md`,
> `RECOMMENDED-CHANGES.md`, `TEST_BASELINE.md`, `reports/PHASE-00-REPORT.md`.
> Findings/TD mapping per milestone: `TRACEABILITY-MATRIX.md`.
>
> **Global constraints for every milestone below**
> - No SQLite, no database, no dependency installation, no Node upgrade.
> - No changes to `.claude/settings.json`, `.agent/hooks/`, `CLAUDE.md`, or live `.agent/state/` /
>   `.agent/memory/` without a separate itemized human approval and backup (golden rules 3, 4, 6).
> - No real Claude/model calls in tests (existing `CLAUDE_BIN` / fake fixtures only).
> - No commit, merge, or push by the agent.
> - All new tests use temporary fixtures; live state is never written.
> - Every milestone ends with: updated `PROGRESS.md`, a report under `development/reports/`, full
>   regression run, `git status` review, and stop for human approval of the next milestone.
> - Existing CLI commands/flags/exports and existing agent-UI, companion, and root tests stay green per
>   the OPEN-01 resolution (3 baseline failures pre-exist; see 01F).

## Dependency and approval overview

```
01A Architecture Contracts
  └─> 01B State Machine
        └─> 01C Execution Parity
              ├─> 01D Quality Baseline
              └─> 01E Plans and Reviews   (01D + 01E both depend on 01C; 01E also uses 01B gates)
                    └─> 01F Doctor and Stabilization (needs 01A..01E; OPEN-01 for green baseline)
```

| Milestone | Depends on | Decisions required first | Complexity | Blocks |
|---|---|---|---|---|
| 01A Architecture Contracts | PHASE 00.5 docs | ADR-OPEN-03, ADR-OPEN-04, ADR-OPEN-05 | M | 01B, 01C, 01E |
| 01B State Machine | 01A | ADR-OPEN-03/04/05 | L | 01C, 01E, PHASE 02 |
| 01C Execution Parity | 01A, 01B | ADR-OPEN-06 (+ ADR-OPEN-05 semantics) | L | 01D, 01E |
| 01D Quality Baseline | 01C | ADR-OPEN-06 | M | 01F, PHASE 05 |
| 01E Plans and Reviews | 01A, 01B, 01C (+01D recommended) | ADR-OPEN-05, F-MP-019 policy | L | 01F, PHASE 02 |
| 01F Doctor and Stabilization | 01A–01E | ADR-OPEN-01 (baseline green) | M | PHASE 02 |

ADR-OPEN-02 (Node runtime/sqlite) is **not** required for 01A–01F; it is required before PHASE 02.
01F reports the effective runtime but does not upgrade it.

---

## PHASE 01A — Architecture Contracts

**Status:** PROPOSED — requires `APPROVED: PHASE 01A` (and ADR-OPEN-03/04/05).

- **Objective.** Define the versioned data contracts and the legacy compatibility design as pure,
  dependency-free schema modules with isolated contract tests, so later milestones share one definition
  of request, profile, execution result, review result, error, and event. No runtime behavior changes.
- **Scope.**
  - `request.schema.json`: four status axes (value sets from `STATE-MODEL-V2.md`), `workflowProfile`
    (derived default from `kind` for legacy records, validated for new ones; `WORKFLOW-PROFILES.md`),
    legacy optional fields (plan/task/parallel/review/usage fields), plan and artifact references.
  - Workflow-profile contract module: kind→profile mapping, profile applicability of the axes,
    forbidden combinations (e.g. non-engineering with execution/committed states).
  - Execution result contract (`EXECUTION-PARITY-SPEC.md` §13 normalized shape).
  - Review result contract: structured JSON `{verdict, summary, issues[], requirements[],
    reviewedIdentity}` plus legacy `VERDICT:` fallback declaration (parsing implemented in 01E).
  - Error contract `{code, message, phase, category, recoverable, details, requestId?, executionId?}`.
  - Event contract: canonical envelope, event type catalog (existing §10 + additions in
    `STATE-MODEL-V2.md` §8, incl. `request.status.changed`), ISO-8601 UTC timestamps, payload cap
    (proposed 8 KB), legacy stream compatibility note.
  - Legacy compatibility design fixtures: synthetic, sanitized records shaped like the 9 live records
    (statuses and verdict variants; no real request text or private data).
  - Dependency-free validator helper + contract tests under the new `tests/` layout.
- **Out-of-scope.** State-machine enforcement or transition tables in code; edits to `worker.js`,
  `server.js`, `requests.js`; plan-version implementation; review parsing; quality adapter; database;
  parallel modules; any hook/settings/prompt change; rollout/migration of live data.
- **Prerequisites.** PHASE 00 and 00.5 docs accepted; ADR-OPEN-03, ADR-OPEN-04, ADR-OPEN-05 approved
  (they fix the value sets and profile mapping). Node v20.18.0 (launcher runtime) for tests.
- **Files expected to be created.**
  - `.agent/contracts/request.schema.json`
  - `.agent/contracts/execution-result.schema.json`
  - `.agent/contracts/review-result.schema.json`
  - `.agent/contracts/error.schema.json`
  - `.agent/contracts/event.schema.json`
  - `.agent/contracts/workflow-profiles.json` (or embedded in request schema — final choice at start)
  - `.agent/core/contracts/validate.js` (dependency-free validator helper)
  - `.agent/core/contracts/errors.js` (error factory producing the error contract)
  - `.agent/core/contracts/events.js` (event envelope factory + type catalog constants)
  - `tests/contracts/*.test.js` (schema + validator + factory tests)
  - `tests/fixtures/legacy-requests/*.json` (synthetic sanitized legacy fixtures)
- **Files expected to be modified.** None in application runtime. Only `development/` status docs and
  new milestone report. (If a test index is introduced, it is created inside `tests/`.)
- **Existing behavior to preserve.** All existing CLI commands/flags/exports; non-project fast-path;
  existing status strings (contracts include the legacy compatibility view, not a replacement);
  companion event format; existing test suites untouched and green.
- **Implementation tasks.**
  1. Write the five schemas + workflow-profile contract with `schemaVersion` fields.
  2. Implement the dependency-free validator helper (structural checks, enums, required fields).
  3. Implement the error factory and event envelope/catalog factories.
  4. Encode normalization rules for execution/review results (enum + SKIPPED≠PASS note).
  5. Build synthetic legacy fixtures (9 live statuses + verdict variants + unknown status).
  6. Add contract tests: valid/invalid per schema, profile mapping per kind, forbidden combinations,
     factory outputs, fixture validation, envelope required fields/caps/ISO timestamps.
  7. Record in `DECISIONS.md` any field-name choices that deviate from the design docs.
- **Unit tests.** `tests/contracts/*.test.js`: request axis enums; profile derivation and validation;
  forbidden profile/axis combinations; execution-result required fields; review-result valid/invalid;
  error contract required fields; event envelope fields/types/catalog/timestamp/cap; error/event
  factories; validator helper positive/negative cases.
- **Integration tests.** None required in 01A (contracts are pure). One smoke test proves the schemas
  load with the project launcher runtime and do not require any package.
- **Regression tests.** Existing suites must remain unchanged: `.agent/ui/test/*` (21 files),
  `companion/test/run-all.js`, `tests/runner-hardening.test.js` — no new failures introduced
  (pre-existing 3 via OPEN-01 documented).
- **Acceptance criteria.** All schemas/validators exist and are dependency-free; contract tests pass;
  every value set matches `STATE-MODEL-V2.md` / `WORKFLOW-PROFILES.md`; synthetic legacy fixtures
  validate; no application source file changed; no dependencies installed; baseline suites show no new
  failures.
- **Rollback strategy.** Delete the new `.agent/contracts/`, `.agent/core/contracts/`, and
  `tests/contracts/` + fixtures; no runtime call sites exist to revert. Code-only, no data touched.
- **Estimated complexity.** M.
- **Human approval requirements.** Explicit `APPROVED: PHASE 01A`; ADR-OPEN-03/04/05 recorded as
  APPROVED in `DECISIONS.md`; no hooks/settings/`CLAUDE.md` involved (any need found during design must
  stop and request separate itemized approval).

---

## PHASE 01B — State Machine

**Status:** PROPOSED — requires `APPROVED: PHASE 01B`.

- **Objective.** Implement the four-axis state machine, terminal/failure/interruption transitions, the
  read-only `LegacyStateAdapter`, transition validation, guarded status writes, and transition events —
  preserving legacy data and the existing API/UI compatibility view without rewriting live data.
- **Scope.**
  - Request state machine module: allowed transitions per axis (`STATE-MODEL-V2.md` §3), profile
    restrictions (§4), consistency constraints CS-01..CS-21 (§5), terminal states, failure and
    interruption edges (`failed`, `timed_out`, `budget_exceeded`, `interrupted`, `cancelled`,
    `paused`/`queued`).
  - `LegacyStateAdapter` (pure, read-only): interpretation table (`done → legacy_completed`;
    `reviewed+BLOCKER → blocked`; `reviewed+OK → reviewed` subject to evidence; `reviewed+NONE →
    reviewed` unverified/error; `rejected → rejected`; 1:1 others; unknown preserved) and conservative
    axis projection; `done` never `merged`/`committed`.
  - Derived `legacyStatusView` compatibility view (never persisted); `finishedProjects()` compatibility
    via adapter (`legacy_completed` or `workflowStatus=completed` with folder).
  - Guarded transition write path (single module) with compare-and-set / interim lock (CS-20, TD-06)
    and atomic write for the JSON store.
  - Replace direct status writes in `server.js`, `requests.js`, `worker.js` with transition calls.
  - Emit `request.status.changed` (+ domain events) through the event writer; legacy streams continue
    unchanged during transition.
  - Restrict deletion to non-active states with an audit event (F-SM-006).
- **Out-of-scope.** Recovery commands (`pause`/`resume`/`cancel`/`status` CLI) and crash detection
  (PHASE 03); human `merged` marker/flow (PHASE 08/later); plan versioning (01E); database and
  transactions (PHASE 02); UI redesign; live data migration; changing hooks/settings/`CLAUDE.md`.
- **Prerequisites.** PHASE 01A contracts; ADR-OPEN-03, ADR-OPEN-04, ADR-OPEN-05 approved.
- **Files expected to be created.**
  - `.agent/core/state-machine/request-state-machine.js`
  - `.agent/core/state-machine/legacy-state-adapter.js`
  - `.agent/core/state-machine/transition-writer.js` (guarded CAS write + event emission adapter)
  - `tests/unit/state-machine.test.js`, `legacy-state-adapter.test.js`, `state-transitions-edges.test.js`
  - `tests/integration/transition-writes.test.js`
- **Files expected to be modified.**
  - `.agent/tools/worker.js` (status writes → transition API; behavior preserved)
  - `.agent/tools/requests.js` (create/decide/setPlan/setStatus/delete via transition API;
    `finishedProjects()` compatibility)
  - `.agent/ui/server.js` (create/decide/set-status/delete handlers via transition API; response shape
    keeps legacy compatibility view)
- **Existing behavior to preserve.** Every CLI command/flag/exit code and export; non-project fast-path
  (`pending → completed/done`); `project` manual `done` stays blocked; `?k=` auth and endpoints;
  corrupt `requests.json` refusal to overwrite; finite set of legacy statuses in existing tests;
  `finishedProjects()` targeting; companion readers; all existing agent-UI tests (except approved
  OPEN-01 change set); no live state touched.
- **Implementation tasks.**
  1. Implement axis tables, profile restrictions, guards CS-01..CS-21, terminal states.
  2. Implement failure/interruption edges and `paused → queued` resume edge (edges only; producers in
     PHASE 03 / later).
  3. Implement `LegacyStateAdapter` + `legacyStatusView`.
  4. Implement guarded transition writer: load → validate → CAS on `rowVersion` (additive field; legacy
     records default 0/absent) → emit event → persist atomically; lock for JSON period.
  5. Replace direct status writes in `server.js`, `requests.js`, `worker.js`; block invalid transitions
     with the error contract while preserving CLI exit codes.
  6. Restrict delete to non-active states + audit event.
  7. Add tests (see below) and record any resolved edge choices in `DECISIONS.md`.
- **Unit tests.** Every allowed transition per axis; representative disallowed transitions; profile
  restrictions; positive and negative test per CS-01..CS-21; terminal states; failure/interruption
  edges; adapter table including all live-shape statuses, verdict variants, unknown status, input
  immutability (deep-equal), `done` never `merged`/`committed`; `legacyStatusView` mapping table.
- **Integration tests.** Full lifecycle through `server.js`/`requests.js` (create → approve → built →
  reviewed → finish/completed); non-project fast-path; rejected-plan execution refusal; manual `done`
  blocked for `project`; delete active rejected/terminal allowed with event; `finishedProjects()`
  recognizes legacy `done` and new `completed`; events emitted to the legacy-compatible stream;
  concurrent transition simulation rejects the stale write.
- **Regression tests.** Existing `.agent/ui/test/*` (21 files) — unchanged expectations (pre-existing
  OPEN-01 failures excepted); `companion/test/run-all.js` (69); `tests/runner-hardening.test.js`; new
  state/adapter tests run on temp fixtures only and assert live `.agent/state/` hash unchanged.
- **Acceptance criteria.** No direct status writes remain outside the state module; invalid transitions
  rejected with error contract; all allowed transitions and CS-01..CS-21 covered by tests; legacy
  records load/interpret read-only and live `requests.json` is byte-identical before/after the suite;
  events emitted for every transition; existing behavior preserved through the compatibility view.
- **Rollback strategy.** All helpers additive; keep transition calls behind a small switch or land as
  separate commits per file so call sites can be reverted independently; no data migration or schema
  change in the JSON store beyond additive `rowVersion`/axis fields (written only on real transitions);
  backup of `.agent/state/` before any manual verification against a copy.
- **Estimated complexity.** L.
- **Human approval requirements.** `APPROVED: PHASE 01B`; ADR-OPEN-03/04/05 APPROVED; no settings/hooks
  changes (would need separate itemized approval).

---

## PHASE 01C — Execution Parity

**Status:** PROPOSED — requires `APPROVED: PHASE 01C`.

- **Objective.** Make serial (`runOnce`) and parallel (`parallelBuild` + staged integration) execution
  obey the same lifecycle policies, with normalized execution results and guaranteed workspace cleanup —
  without rewriting the existing parallel modules.
- **Scope.**
  - Shared execution helpers (policy adapter layer): `planGate` (existing fields + plan-file hash
    verification), `memoryBlockFor` (reuse `memory.js` `activeRules`/`rulesBlock`, max 5, file scoping
    via `affectedFiles`), `routeForBuild` + shared escalation retry (1 retry, `ROUTE.escalate`),
    shared limits constants (timeouts, retry counts, `maxParallel`, `REVIEW_LIMIT`), error contract
    wiring, artifact identity `{kind: 'commit'|'tree', sha}` + finish verification, normalized
    execution result, truthful `parallel-status` flags.
  - Parallel prompt parity: include the approved-plan reference line used by serial DAG prompts;
    inject the same memory block per task; parallel routing gets the same escalation retry.
  - Workspace lifecycle ownership: clean task worktrees and staging ref `agent009/stage-<runId>` in
    `finally` using existing `isolated-worktree-manager.remove`; preserve branch `agent/<id>`; log
    cleanup.
  - Worker-level parallel tests using fake `CLAUDE_BIN` fixtures (no real model calls).
- **Out-of-scope.** Full quality engine / project profiles / new check stages (01D baseline only, 01D
  owns checks); `core/execution` engine extraction and provider abstraction (PHASE 04); adaptive
  routing/history/persistent reasons (PHASE 06); budget manager (PHASE 06); database (PHASE 02);
  recovery/pause (PHASE 03); rewriting or moving parallel modules; changing model IDs (OPEN-10);
  auto-merge/push.
- **Prerequisites.** 01A contracts, 01B state machine; ADR-OPEN-06 approved (and ADR-OPEN-05 for
  completion/artifact semantics).
- **Files expected to be created.**
  - `.agent/core/execution/plan-gate.js`
  - `.agent/core/execution/memory-policy.js`
  - `.agent/core/execution/routing-policy.js`
  - `.agent/core/execution/limits.js`
  - `.agent/core/execution/artifact-identity.js`
  - `.agent/core/execution/result-normalizer.js`
  - `.agent/core/execution/error-policy.js` (uses `.agent/core/contracts/errors.js`)
  - `tests/integration/worker-parallel.test.js`
  - `tests/integration/execution-parity.test.js`
  - `tests/fixtures/fake-claude/*` (fixture scripts used through `CLAUDE_BIN`)
  - `tests/unit/execution-policy.test.js`
- **Files expected to be modified.**
  - `.agent/tools/worker.js` (both strategies call shared helpers; memory injection and escalation
    retry in parallel; prompt plan reference; cleanup in `finally`; artifact identity in `review` and
    `finish`; truthful `parallel-status`; normalized result assembly).
  - No edits to `task-planner.js`, `task-decomposer.js`, `safe-scheduler.js`,
    `staged-parallel-integration.js`, `isolated-worktree-manager.js`, `worktree-file-guard.js`,
    `async-claude-runner.js` (reuse only; existing `remove` used for cleanup).
- **Existing behavior to preserve.** Existing parallel engine APIs and tests (e.g.
  `staged-parallel-integration-v15.test.js` and related); serial CLI (`run-once`, `review`, `finish`,
  `parallel-build`, `plan-tasks`, `preview-schedule`, `parallel-status`); branch isolation
  `agent/<id>`; no auto-push/merge; `CLAUDE_BIN` injection; `taskCheck` triggering semantics unchanged
  until 01D; memory sub-system behavior and max-5 rules; routing defaults/scoring and
  `routing.test.js` (23 tests); prompt-cache layout (rules appended to task message, not rules file).
- **Implementation tasks.**
  1. Implement shared helpers (plan gate, memory block, routing/escalation, limits, error policy,
     artifact identity, result normalizer).
  2. Wire serial `runOnce` to helpers without changing observable single-build/DAG behavior.
  3. Wire parallel `parallelBuild` to helpers: plan gate, memory injection, escalation retry, prompt
     plan reference.
  4. Implement workspace cleanup in `finally` for parallel (worktrees + staging ref; preserve
     `agent/<id>`), logging cleanup outcome.
  5. Wire artifact identity + finish verification for both strategies (serial reviewed tree via
     existing flow until 01E temp-index change; parallel branch head check).
  6. Compute normalized execution result in both strategies; update `parallel-status` to truthful
     values.
  7. Add unit + integration parity tests with fake Claude.
- **Unit tests.** Plan gate accepts/rejects existing-field states and hash mismatch; memory block
  helper returns identical block for identical inputs and degrades empty on load error; routing helper
  and escalation retry selection; limits constants single source; artifact identity equality/inequality;
  result normalizer shape; error policy output.
- **Integration tests.** Temp git repos with fake `CLAUDE_BIN`: serial vs parallel captured prompts
  contain the same plan reference and memory rules block; escalation retry occurs in both on first
  failure; parallel success and failure both leave `git worktree list` clean and no staging ref while
  `agent/<id>` remains; `parallel-status` truthful; stale artifact identity blocks finish; normalized
  results comparable between strategies; parallel preconditions preserved.
- **Regression tests.** Existing parallel engine tests, `routing.test.js`, worker/agent-UI suites,
  companion suite, root hardening; all run with no real model calls.
- **Acceptance criteria.** Parity integration tests pass; both strategies share plan/memory/routing
  inputs and escalation behavior; no worktree or staging ref leftovers after success or failure;
  `agent/<id>` preserved; finish rejects stale identity; `parallel-status` reports real capability;
  existing parallel engine modules unchanged and their tests green.
- **Rollback strategy.** Helpers are additive; wire call sites per commit so each can be reverted;
  cleanup runs only via existing manager API; no schema/data change; temp-repo tests never touch live
  state. Revert commits restores prior serial/parallel behavior.
- **Estimated complexity.** L.
- **Human approval requirements.** `APPROVED: PHASE 01C`; ADR-OPEN-06 APPROVED (ADR-005 semantics
  confirmed); no hook/settings/`CLAUDE.md` changes.

---

## PHASE 01D — Quality Baseline

**Status:** PROPOSED — requires `APPROVED: PHASE 01D`.

- **Objective.** Apply equivalent required quality checks to both execution strategies through one
  shared quality adapter that reuses existing check logic and returns normalized results
  (`PASS | FAIL | SKIPPED | NOT_APPLICABLE | ERROR`, `SKIPPED` is not `PASS`). Baseline only — not the
  PHASE 05 quality engine.
- **Scope.**
  - `.agent/core/quality/quality-adapter.js` reusing existing `taskCheck` semantics: `npm-test` →
    `npm test`; `node-test` → `node --test` (agent runtime; target project environment respected);
    unsupported value → `ERROR`; 10-minute timeout; output logged to
    `.agent/state/runs/<id>-<task>-check.log` (path preserved).
  - Serial: preserve current trigger (`steps && request.taskCheck && run.code === 0`), repair retry
    and escalation once on failure (`run.code = check.code`, `DISTILL.checkFailed` kept); record
    normalized result also for single-build/no-DAG (`SKIPPED` when not requested — no behavior change).
  - Parallel: when `request.taskCheck` is set, run the adapter after each task's worktree build inside
    the task worktree; failure feeds the same repair/escalation path as serial.
  - Normalized quality result recorded in the execution result; enum rules enforced.
  - Not requested → `SKIPPED`; non-engineering profile → `NOT_APPLICABLE`.
- **Out-of-scope.** PHASE 05 quality engine (syntax/typecheck/lint/integration/build stages, 9-stage
  pipeline); project quality profiles; acceptance-criteria evaluation (01E records criteria; PHASE 05
  evaluates); hook changes; coverage tooling; database persistence (`quality_results` in PHASE 02).
- **Prerequisites.** 01C helpers/wiring; ADR-OPEN-06 approved.
- **Files expected to be created.**
  - `.agent/core/quality/quality-adapter.js`
  - `tests/unit/quality-adapter.test.js`
  - `tests/integration/quality-parity.test.js`
  - `tests/fixtures/quality-projects/*` (tiny temp project fixtures with passing/failing scripts)
- **Files expected to be modified.**
  - `.agent/tools/worker.js` (replace inline `taskCheck` with adapter calls in serial and parallel;
    keep `taskCheck` request field and CLI behavior).
- **Existing behavior to preserve.** `taskCheck` request flag and values; serial check trigger,
  repair/escalation once, failure code propagation, distillation call on check failure; existing check
  log location/format; no external dependencies; target project runtime/toolchain independence; no
  real model calls; existing tests for task check and worker behavior.
- **Implementation tasks.**
  1. Extract existing check logic into `quality-adapter.js` unchanged in semantics.
  2. Add normalized result shape and enum, with `SKIPPED ≠ PASS` rule documented in code.
  3. Call adapter from serial path (preserve trigger/repair/escalation).
  4. Call adapter from parallel path per task worktree; feed failures into repair/escalation.
  5. Record normalized results in both execution results.
  6. Add unit and parity tests; update docs in `development/` and report.
- **Unit tests.** Value detection (`npm-test`, `node-test`, unsupported → `ERROR`); not requested →
  `SKIPPED`; non-engineering → `NOT_APPLICABLE`; timeout path (shortened test timeout via injection)
  → `ERROR`/`FAIL` per contract; pass/fail return codes; log path convention; enum invariant
  `SKIPPED !== PASS`.
- **Integration tests.** Temp fixture: same `taskCheck` yields the same normalized result in serial and
  parallel; failing check fails the step in both and triggers the same repair/escalation; parallel
  check runs inside task worktree; no check when not requested; single-build records `SKIPPED`.
- **Regression tests.** Existing worker/UI/companion/root suites; existing task-check tests unchanged;
  routing and parallel-engine tests unchanged.
- **Acceptance criteria.** Equivalent required checks run in both strategies through one adapter;
  normalized enum stored; `SKIPPED` never treated as `PASS`; existing serial check behavior preserved;
  no PHASE 05 features introduced; no new dependencies; tests use fixtures only.
- **Rollback strategy.** Adapter additive; serial and parallel call-site changes in separate commits;
  revert restores inline serial logic and removes parallel checks; no data/schema change.
- **Estimated complexity.** M.
- **Human approval requirements.** `APPROVED: PHASE 01D`; ADR-OPEN-06 approved; no hook/settings change.

---

## PHASE 01E — Plans and Reviews

**Status:** PROPOSED — requires `APPROVED: PHASE 01E`.

- **Objective.** Add plan versioning with acceptance criteria and structured review results/artifacts
  (legacy-compatible, with review error handling), make serial review non-mutating, and enforce
  consistent review/finish identity rules in both strategies.
- **Scope.**
  - Plan versioning: versions with metadata (`version`, `status`: `draft`/`awaiting_approval`/
    `approved`/`rejected`/`superseded`, `contentHash`, task-plan hash, approval info); one approved
    version per request; rejected/old versions immutable; re-planning from `rejected` is a new version
    requiring approval; legacy/current plan without metadata = version 1. Scope limited to existing
    plan files and `setPlan`/`readPlan` plus `tasks` plan hash.
  - Acceptance criteria: `## Acceptance Criteria` checkbox list parsed tolerantly (included in the
    approved plan content hash; absent criteria allowed for legacy plans, recorded as empty).
  - Plan gate wired to state machine: only `approved` latest version with matching hash executes;
    `setPlan`/`decideRequest`/`runOnce`/`parallelBuild` respect version state.
  - Structured review result: JSON review artifact with strict validation + legacy `VERDICT:` fallback;
    invalid/unparseable review → `reviewStatus=error`, finish/integration blocked (never "passed").
  - Review artifacts persisted under `.agent/state/reviews/<id>.md` (retained) plus structured JSON
    artifact bound to the reviewed artifact identity (commit/tree).
  - Serial review non-mutating: use a temporary git index (`GIT_INDEX_FILE` with `read-tree`/`add -A`/
    `write-tree`) so the real index/worktree are untouched; untracked changes still detected.
  - Finish verification in both strategies: reviewed identity must equal current artifact identity;
    mismatch/`error`/`stale` blocks finish.
  - `.agent/prompts/review-rules.md` updated to request structured JSON + legacy `VERDICT:` line
    (prompt change; requires its own itemized approval in this milestone).
- **Out-of-scope.** Database tables (PHASE 02); full requirement/acceptance evaluation engine (PHASE
  05); plan-version approval UI (PHASE 08); auto-merge; multi-plan branching beyond versioning;
  changing review model selection; hooks/settings/`CLAUDE.md`.
- **Prerequisites.** 01A contracts (review/plan shapes), 01B state machine, 01C execution parity,
  01D recommended; ADR-OPEN-05 approved; F-MP-019 version policy accepted (`MASTER-PLAN-RECONCILIATION.md`).
- **Files expected to be created.**
  - `.agent/core/planning/plan-versions.js`
  - `.agent/core/planning/acceptance-criteria.js`
  - `.agent/core/review/review-result.js` (parser/validator + artifact writer)
  - `tests/unit/plan-versions.test.js`, `review-parser.test.js`, `acceptance-criteria.test.js`
  - `tests/integration/plan-gate.test.js`, `review-finish.test.js`
- **Files expected to be modified.**
  - `.agent/tools/requests.js` (`setPlan`/`readPlan` version handling; decide wiring)
  - `.agent/ui/server.js` (plan endpoints return version metadata; approval acts on the version)
  - `.agent/tools/worker.js` (plan gate, review parsing/artifact, temp-index review, finish identity
    verification in both strategies)
  - `.agent/prompts/review-rules.md` (structured review output instructions; itemized approval)
- **Existing behavior to preserve.** `setPlan` CLI usage and existing plan file conventions
  (`PLAN.md`, `UPDATES/<id>.md`); `decideRequest` approve/reject; review markdown artifact and legacy
  `VERDICT:` fallback; existing lifecycle/workflow/approval tests; non-project fast-path; no live state
  change; target-project git state never mutated by review.
- **Implementation tasks.**
  1. Implement plan version store/read with metadata and content hash; legacy plan as v1.
  2. Implement acceptance-criteria parser.
  3. Implement plan gate: approved-only, hash match, rejected immutable, replanning creates new
     version; wire into `setPlan`/`decideRequest`/worker start.
  4. Implement review result parser/validator (structured JSON + legacy fallback + invalid→`ERROR`)
     and structured artifact writer with identity.
  5. Implement temp-index serial review; update parallel review identity handling.
  6. Update finish verification for both strategies (identity match; blocked on error/stale).
  7. Update `review-rules.md` per itemized approval.
  8. Add tests; record decisions (e.g. criteria syntax tolerance) in `DECISIONS.md`.
- **Unit tests.** Version increment/hash change; approved-only gate; rejected version cannot execute;
  replanning creates new version needing approval; legacy plan treated as v1; criteria parse
  (checkbox forms, missing section, malformed); review parser: valid JSON, fenced JSON, legacy
  `VERDICT:` line, invalid/missing → `ERROR`; artifact writer fields/identity.
- **Integration tests.** Full serial and parallel happy path with fake Claude (plan → approve → build →
  structured review OK → finish); reject-plan cannot execute; plan content changed after approval
  blocks execution; change after review blocks finish; invalid review sets `error` and blocks finish;
  serial review leaves real index/worktree byte-identical (untracked change still detected);
  structured JSON artifact written with reviewed identity.
- **Regression tests.** Existing agent-UI lifecycle/workflow/approval tests (21 files), companion (69),
  root hardening, parallel engine tests, routing tests; all existing plan/task-plan flows unaffected.
- **Acceptance criteria.** Only an approved version with matching hash executes; rejected and stale
  versions cannot execute; review is non-mutating in serial (index identical); invalid review never
  passes; review artifact bound to identity; finish enforces identity in both strategies; legacy plan
  and legacy review formats still work.
- **Rollback strategy.** Legacy plan accepted as v1 and legacy review fallback retained by default;
  strict structured review can be toggled by a feature flag to legacy-only if needed; temp-index
  change isolated to the review function; revert commits per component; no DB migration; backup before
  any manual verification against a copy of state.
- **Estimated complexity.** L.
- **Human approval requirements.** `APPROVED: PHASE 01E`; ADR-OPEN-05 approved; F-MP-019 policy
  confirmed; **itemized approval for `.agent/prompts/review-rules.md`** (prompt change). No hooks or
  settings changes.

---

## PHASE 01F — Doctor and Stabilization

**Status:** PROPOSED — requires `APPROVED: PHASE 01F`.

- **Objective.** Provide a read-only project doctor, runtime compatibility reporting, completed
  regression/integration test coverage, baseline green per the OPEN-01 decision, and updated docs —
  without database checks (deferred to PHASE 02) and without upgrading the runtime.
- **Scope.**
  - `.agent/tools/doctor.js`: read-only checks — effective Node runtime vs launcher-pinned runtime and
    target-project independence note (does not run target project commands), Git availability/repo
    state, Claude CLI presence (no model calls by default), config/hooks consistency (read-only
    diagnostics; never edits), state JSON readability + `LegacyStateAdapter` diagnostics (unknown
    statuses/profiles, counts), stuck request reported read-only, test runner presence/documentation,
    DB check present as `SKIPPED` (until PHASE 02), runtime probe of `node:sqlite` availability
    reported as informational. Exit codes: 0 READY / non-zero with actionable issues; never writes
    state.
  - Runtime compatibility report for the agent runtime target (ADR-OPEN-02 evaluation) prepared as a
    documented checklist; verification on Node 24 is `NOT RUN` unless separately approved.
  - Regression/integration test completion and a documented regression matrix.
  - OPEN-01 resolution applied only as approved: Option A restores deny with separate itemized
    approval for `.claude/settings.json`; Option B updates the 3 tests and docs (test edits require
    approval).
  - Development docs updates; root `package.json` scripts-only (no dependencies) only if explicitly
    approved; README/AGENT_GUIDE updates only if explicitly approved (otherwise PHASE 10).
- **Out-of-scope.** Database/doctor DB checks (SKIPPED until PHASE 02); Node runtime upgrade or
  launcher edit (PHASE 02 per ADR-OPEN-02); hook/profile changes (PHASE 05); recovery tests (PHASE 03);
  coverage tooling decision; real model calls; any auto-publish.
- **Prerequisites.** 01A–01E complete; ADR-OPEN-01 decided for a green baseline.
- **Files expected to be created.**
  - `.agent/tools/doctor.js`
  - `tests/unit/doctor.test.js`
  - `tests/integration/doctor.test.js`
  - `development/TEST_MATRIX-V2.md` (regression/integration coverage map; optional name at start)
  - `development/reports/PHASE-01-REPORT.md` (milestone report)
  - Optional (approval required): root `package.json` (scripts only, no dependencies)
- **Files expected to be modified.**
  - `development/` status and roadmap docs only.
  - Only if approved: `.claude/settings.json` (OPEN-01 Option A, itemized), the 3 test assertions
    (`installer.test.js`, `workflow.test.js` — OPEN-01 Option B), `README.md`/`AGENT_GUIDE.md`.
- **Existing behavior to preserve.** All application behavior (doctor is read-only); every existing
  command/flag/export; all test suites; companion independence; no state or memory writes; hooks and
  settings unchanged unless separately approved.
- **Implementation tasks.**
  1. Implement read-only check functions + CLI entry with exit codes.
  2. Add state diagnostics using `LegacyStateAdapter` (read-only) and runtime reporting.
  3. Write unit tests with temp fixtures and integration test on a temp copy of state.
  4. Assemble regression matrix and run full suites on the launcher runtime.
  5. Apply OPEN-01 decision per approval (settings or tests+docs).
  6. Update docs and write milestone report.
- **Unit tests.** Each check function (runtime, git, Claude presence detection with stub, config
  read-only, state readability, legacy diagnostics counts/unknown, DB check `SKIPPED`); corrupt state
  copy reported without deletion; exit code mapping.
- **Integration tests.** Doctor on a temporary project/state copy returns READY with structured output;
  state file hash/mtime unchanged after run; corrupt `requests.json` yields actionable message and no
  overwrite; unknown legacy status reported; DB check `SKIPPED`.
- **Regression tests.** Full matrix: `.agent/ui/test/*` (expected 141/141 after OPEN-01 resolution),
  `companion/test/run-all.js` (69), `tests/runner-hardening.test.js`, and all new `tests/` suites from
  01A–01E.
- **Acceptance criteria.** Doctor produces READY/actionable output and exit codes; no state write;
  baseline green per OPEN-01; regression matrix documented; runtime compatibility reported; DB check
  `SKIPPED` until PHASE 02; no new dependencies; no runtime change.
- **Rollback strategy.** Remove `doctor.js` and its tests; revert doc commits; OPEN-01 change is a
  separate approved commit revertible on its own; no data changes.
- **Estimated complexity.** M.
- **Human approval requirements.** `APPROVED: PHASE 01F`; **ADR-OPEN-01 decision** (Option A needs
  itemized `.claude/settings.json` approval; Option B needs approval for test/docs edits); itemized
  approval for `README.md`/`AGENT_GUIDE.md`/root `package.json` if included; Node 24 compatibility run
  requires separate approval (otherwise reported `NOT RUN`).

---

## Cross-milestone verification summary

| Check | 01A | 01B | 01C | 01D | 01E | 01F |
|---|---|---|---|---|---|---|
| New contract tests | ✓ | | | | | |
| State machine + adapter tests | | ✓ | | | | |
| Parity + cleanup tests (fake Claude) | | | ✓ | ✓ | ✓ | |
| Quality adapter tests | | | | ✓ | | |
| Plan version + review parser tests | | | | | ✓ | |
| Doctor tests | | | | | | ✓ |
| Existing agent-UI suite | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (green per OPEN-01) |
| Companion 69 / root hardening | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| No live state/memory writes | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| No new dependencies / no DB | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

## Explicitly NOT part of PHASE 01A–01F

- Database creation, SQLite dependency, migration, storage repositories (PHASE 02 / `DATABASE-DESIGN-V2.md`).
- Recovery commands, crash detection, leases/checkpoints (PHASE 03).
- Module extraction, provider abstraction, event store, service split (PHASE 04).
- Full quality engine, project profiles, hook changes (PHASE 05).
- Adaptive routing/history, budget manager, context builder (PHASE 06).
- Memory lifecycle/stats/search extension (PHASE 07).
- Dashboard views, SSE, human merge marker UI (PHASE 08).
- Companion adapter/overlay/FPS tuning (PHASE 09).
- Installer/upgrade manager/benchmark/version marker/README rewrite (PHASE 10).
- Any change to `V2-MASTER-PLAN.md`, `CLAUDE.md`, hooks, settings, live state, or worktrees.

**No milestone above is approved or started. PHASE 00.5 ends here, awaiting human decisions.**
