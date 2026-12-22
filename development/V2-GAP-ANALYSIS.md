# V2-GAP-ANALYSIS — MySubAgent 009 vs. V2 Master Plan

> PHASE 00 artifact. Source of truth: actual source code and executed tests. No application files changed.
> Classification: `ALREADY_IMPLEMENTED` / `PARTIALLY_IMPLEMENTED` / `NOT_IMPLEMENTED` / `NEEDS_REFACTORING` /
> `NOT_APPLICABLE` / `REQUIRES_HUMAN_DECISION`. Priority: P0 (blocks V2 correctness), P1 (V2 core goal),
> P2 (improvement), P3 (minor). Complexity: S (≤1 day), M (1–3 days), L (>3 days).
> Each finding lists: Category, Priority, File path, Function name, Line number, Current behavior,
> Expected behavior, Recommended improvement, Estimated complexity, Dependencies, Supporting evidence.
> Master-plan contradictions are in `MASTER-PLAN-VALIDATION.md` (F-MP-*). Debt cross-ref: `TECHNICAL_DEBT.md`.

---

## A. State machine

### F-SM-001 — No controlled state machine; statuses written freely
- Category: State machine | Priority: P0 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/ui/server.js`, `.agent/tools/requests.js`, `.agent/tools/worker.js`
- Function name: `createRequest`, `decideRequest`, `setPlan`, `setStatus`, `update`
- Line number: `server.js` 241–283; `requests.js` 70–105; `worker.js` 76–85
- Current behavior: `status` is an unvalidated string written by three modules. Only `decideRequest` checks `awaiting_approval`; `setStatus` blocks `done` for project kind. No `canTransition`/`transition`, no transition events.
- Expected behavior: All transitions go through `RequestStateMachine.canTransition(from,to)` and `transition()`; invalid transitions error out; every transition emits an event (master plan §7).
- Recommended improvement: Add `.agent/core/state-machine/request-state-machine.js` with the §7 map + legacy mapping. Replace direct `status` writes in `worker.js update`, `requests.js setStatus/setPlan`, `server.js createRequest/decideRequest` with transition calls behind backward-compatible helpers.
- Dependencies: legacy status mapping (F-SM-002), event mechanism (F-EVT-001) for transition events.
- Supporting evidence: `STATE_MODEL.md` §1–2; `server.js` L224–283; `requests.js` L88–105; `worker.js` L76–85.

### F-SM-002 — Legacy request statuses not compatible with V2 state set
- Category: State machine / compatibility | Priority: P0 | Classification: NEEDS_REFACTORING | Complexity: M
- File path: `.agent/state/requests.json` (live data shape), `.agent/ui/server.js`, `.agent/tools/worker.js`
- Function name: `readRequests`, `finishedProjects`, `finish`; live records
- Line number: `server.js` 224–239; `worker.js` 500–533
- Current behavior: Live data has `done` (7), `reviewed`+`verdict BLOCKER` (1), `rejected` (1). V2 §7 has no `done`; `reviewed` is transient. `finishedProjects` requires `status === 'done'` for update targets.
- Expected behavior: V2 loads legacy data without error, defines semantics for `done`/`reviewed`/`rejected`, and keeps `finishedProjects` working.
- Recommended improvement: Document a read-only compatibility map (`STATE_MODEL.md` §6): `done` → terminal alias (`ready_to_merge`/`committed` depending on `parallelStaged`+`verdict`), `reviewed`+OK → `verified`, `reviewed`+BLOCKER → `blocked`, `reviewed`+NONE → `failed` or `blocked`; normalizer runs on read only. Do not rewrite live JSON without backup (golden rule 6).
- Dependencies: F-SM-001; human decision OPEN-03.
- Supporting evidence: live `requests.json` statuses; `server.js finishedProjects` L237–239; `STATE_MODEL.md` §6.

### F-SM-003 — Non-project request kinds bypass approval and state machine assumptions
- Category: State machine / governance | Priority: P1 | Classification: REQUIRES_HUMAN_DECISION | Complexity: S
- File path: `.agent/tools/requests.js`, `.agent/ui/server.js`
- Function name: `setStatus`, `createRequest`
- Line number: `requests.js` 88–105, 119–121; `server.js` 241–268
- Current behavior: `hook`, `mode`, `skill`, `other` requests go `pending → done|rejected` directly; only `project` is blocked from manual `done`. V2 §7 assumes every request passes `planning → awaiting_approval → approved`.
- Expected behavior: Explicit documented flow per kind (fast-path or full approval), enforceable by the state machine.
- Recommended improvement: Add `kind` to the state machine policy (e.g. fast-path transitions for non-project kinds) or require plan approval for all kinds — decide with owner (OPEN-04).
- Dependencies: F-SM-001; OPEN-04.
- Supporting evidence: `requests.js` L95–98; live requests (skill/hook `done`/`rejected` without `decidedAt`).

### F-SM-004 — BLOCKER leaves status `reviewed`; no blocked/rework path; live request stuck
- Category: State machine / review lifecycle | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/worker.js`, `.agent/state/requests.json`
- Function name: `review`
- Line number: `worker.js` 495–497; live record `req-mvmdigak-gm`
- Current behavior: Review writes `status: 'reviewed'`, `verdict: 'BLOCKER'`; no `blocked`, `rework`, or `cancelled` state; only re-review or manual action.
- Expected behavior: `reviewing → blocked → rework → running/planning` per §7; BLOCKER clearly blocks finish and exposes a rework path.
- Recommended improvement: Map BLOCKER to `blocked`, add a rework command/transition that allows re-running the request (same request or new plan version), and document how the stuck live record should be handled by the owner (not auto-modified in PHASE 00).
- Dependencies: F-SM-001; F-RV-001; OPEN-03.
- Supporting evidence: `worker.js` L495–497; `STATE_MODEL.md` §1, §7 item 3; live `requests.json`.

### F-SM-005 — `merged` state has no producer
- Category: State machine / git lifecycle | Priority: P1 | Classification: REQUIRES_HUMAN_DECISION | Complexity: S
- File path: `.agent/tools/worker.js`
- Function name: `finish`
- Line number: 500–533
- Current behavior: Both serial and parallel `finish` explicitly do not merge; serial commits on `agent/<id>` and checks out base; parallel only verifies the branch head. Final message: "Branch not merged".
- Expected behavior: §7 has `ready_to_merge → merged`, `verified → committed → ready_to_merge`; no $7 rule defines who marks `merged`.
- Recommended improvement: Add an explicit human-triggered marker (CLI/panel) for `merged`, or detect merge via git when requested; keep no-auto-merge policy (OPEN-05).
- Dependencies: F-SM-001; F-RV-002; OPEN-05.
- Supporting evidence: `worker.js` L507–512, L527–532.

### F-SM-006 — Request deletion skips audit/lifecycle
- Category: State/Audit | Priority: P2 | Classification: NEEDS_REFACTORING | Complexity: S
- File path: `.agent/ui/server.js`
- Function name: `deleteRequest`
- Line number: 385–390
- Current behavior: Removes any request in any status directly from `requests.json`, no event/audit trail.
- Expected behavior: Deletion either respects lifecycle (e.g. only terminal states or explicit cancel) and emits an event, or is documented as administrative reset.
- Recommended improvement: Restrict deletion to non-active states, emit `request.deleted`-style event, or route through `cancelled` transition.
- Dependencies: F-SM-001, F-EVT-001.
- Supporting evidence: `server.js` L385–390.

---

## B. Parallel vs. serial execution

### F-PAR-001 — Parallel build is not equivalent to serial (no quality gate, escalation, memory rules)
- Category: Parallel execution | Priority: P0 | Classification: PARTIALLY_IMPLEMENTED | Complexity: L
- File path: `.agent/tools/worker.js`
- Function name: `parallelBuild`, `runOnce`, `rulesFor`, `taskCheck`
- Line number: `parallelBuild` 420–440; serial equivalents 323–366; `rulesFor` 170–176; `taskCheck` 237–247
- Current behavior: Parallel `execute` callback calls `ROUTE.route` once, runs `ASYNC.run`, parses result. It does not inject `rulesFor`, does not retry/escalate, does not run `taskCheck`, and its prompt differs from serial `buildTask` (no plan/skill reference).
- Expected behavior: Master plan §9: "Both serial and parallel builds MUST use the same validation pipeline." Phase 01 task: parallel build must go through the same pipeline.
- Recommended improvement: Extract shared step-execution (prompt build + routing + memory injection + retry/escalation + quality gate) into a single engine function used by both paths. First iteration (Phase 01) can call the same helpers from both callbacks before full Phase 04 extraction.
- Dependencies: F-SM-001 (status), F-QP-001 (quality engine), F-RV-002; OPEN-06.
- Supporting evidence: `worker.js` L420–440 vs L323–366; README statement "المسار المتوازي للبناء لا يشغّل فحص الجودة" (parallel path does not run quality check).

### F-PAR-002 — Worktrees and staging branches left on disk after parallel build
- Category: Parallel execution / cleanup | Priority: P1 | Classification: PARTIALLY_IMPLEMENTED | Complexity: S
- File path: `.agent/tools/worker.js`, `.agent/tools/isolated-worktree-manager.js`, `.agent/tools/staged-parallel-integration.js`
- Function name: `parallelBuild`, `isolated-worktree-manager.remove`, `staged-parallel-integration.run`
- Line number: `worker.js` 387–451; `isolated-worktree-manager.js` (module 42 lines)
- Current behavior: Worktrees `task-<id>` and staging branch `agent009/stage-<runId>` are created; production code never calls `remove`; no cleanup on success or failure.
- Expected behavior: Worktrees and staging refs cleaned up after integration/abort (while preserving the published `agent/<id>` branch/commit).
- Recommended improvement: Add `finally`-style cleanup of task worktrees and staging branch in `parallelBuild`; expose `parallel-cleanup` or automatic cleanup with logging; add tests.
- Dependencies: F-PAR-001; worktree manager tests (existing).
- Supporting evidence: `worker.js parallelBuild`; `isolated-worktree-manager.js` exports; `staged-parallel-integration.js` L24–101.

### F-PAR-003 — `parallel-status` reports contradictory capability flags
- Category: Parallel execution / truthfulness | Priority: P2 | Classification: NEEDS_REFACTORING | Complexity: S
- File path: `.agent/tools/worker.js`
- Function name: CLI `parallel-status`
- Line number: 544–558
- Current behavior: Outputs `parallelExecutionEnabled: false` and `workerIntegrationComplete: true` while `parallel-build` exists and works when preconditions are met.
- Expected behavior: Accurate capability reporting (e.g. `parallelExecutionEnabled: true` and `workerParityWithSerial: false`).
- Recommended improvement: Redefine flags truthfully; keep old keys for compatibility if anything reads them (none found in repo besides CLI).
- Dependencies: F-PAR-001.
- Supporting evidence: `worker.js` L549–557.

### F-PAR-004 — Parallel build preconditions/CLI undocumented; no worker-level tests
- Category: Parallel execution / UX + tests | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/worker.js`, `CLAUDE.md`, `AGENT_GUIDE.md`, `.agent/ui/test/`
- Function name: `parallelBuild`; test suite absence
- Line number: `worker.js` 387–415; README/CLAUDE mention absent (per docs read)
- Current behavior: Requires Node ≥18, `taskPlanFile`+`taskPlanHash`, existing `agent/<id>` branch must not exist, clean repo, workspace `.agent/state/parallel-workspaces/<id>`, `maxParallel: 2`. No test invokes `worker.parallelBuild`; only `staged-parallel-integration-v15.test.js` exercises the engine.
- Expected behavior: Documented CLI workflow and worker-level tests (happy path + conflict + precondition failures, mock provider/no real model).
- Recommended improvement: Add `parallel-build` test with fake `CLAUDE_BIN`; document in `CLAUDE.md`/`AGENT_GUIDE.md` only after approval of doc changes (golden rule 3 is about CLAUDE.md; AGENT_GUIDE is free but keep coordinated).
- Dependencies: F-TEST-001; fake Claude fixture.
- Supporting evidence: Test file inventory; `worker.js` L389–415.

---

## C. Review and finish

### F-RV-001 — Review verdict is first-line text only; unparseable becomes `NONE`
- Category: Review | Priority: P1 | Classification: PARTIALLY_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/worker.js`
- Function name: `verdictOf`, `review`
- Line number: `verdictOf` 198–202; `review` 483–496
- Current behavior: Regex `/^\s*VERDICT:\s*(OK|BLOCKER)\b/` on first line; anything else yields `'NONE'`. `finish` only accepts `verdict === 'OK'`, so `NONE` blocks finish (good) but there is no explicit `ERROR` review status, no issue list, no requirement traceability.
- Expected behavior: §9 structured JSON review `{verdict, summary, issues, requirements}`; invalid/unparseable → review stage `ERROR`, not verified; backward-compatible fallback to `VERDICT:` for old prompts.
- Recommended improvement: Add structured parser (fenced/plain JSON) with strict validation; fallback parser keeps legacy behavior; store structured review record (file and later DB `reviews` table); mark invalid as `ERROR`/`failed` review stage.
- Dependencies: F-QP-001; F-SM-004; event `review.passed|review.blocked`.
- Supporting evidence: `worker.js` L198–202, L483–496; `prompts/review-rules.md`.

### F-RV-002 — Serial and parallel review/finish semantics diverge
- Category: Review/Finish lifecycle | Priority: P0 | Classification: NEEDS_REFACTORING | Complexity: L
- File path: `.agent/tools/worker.js`
- Function name: `review`, `finish`
- Line number: `review` 453–479; `finish` 500–533
- Current behavior:
  - Serial review: `git add -A` then `write-tree` stored in `reviewedTree`; finish checks `write-tree == reviewedTree`, commits, checks out base branch.
  - Parallel review: verifies branch head == `parallelCommit`, uses `base..commit` diff, stores `reviewedTree = ''`.
  - Parallel finish: only verifies branch head == `parallelCommit`, marks done, creates no commit, does not return to base branch or clean up.
- Expected behavior: One semantic model: after build there is a reviewable tree/commit; review references that git object; changes after review block finish in both modes; commit/tree state transitions (`verified → committed → ready_to_merge`) consistent; final merge remains human.
- Recommended improvement: Define commit timing explicitly per strategy (serial: commit at finish; parallel: commits already exist) and map both to a common `verified`/`committed`/`ready_to_merge` model; make review non-mutating (avoid `git add -A` during review or create commit/tree explicitly); store reviewed commit SHA for both modes; add tests for both.
- Dependencies: F-SM-001, F-RV-003, F-PAR-001, OPEN-05.
- Supporting evidence: `worker.js` L455–479, L500–533; `STATE_MODEL.md` §4.

### F-RV-003 — Serial review mutates git index (`git add -A`)
- Category: Git hygiene | Priority: P2 | Classification: NEEDS_REFACTORING | Complexity: S
- File path: `.agent/tools/worker.js`
- Function name: `review`
- Line number: 461
- Current behavior: Review stages all working tree changes to compute `reviewedTree`, changing repository index state as a side effect.
- Expected behavior: Review should be read-only with respect to the index/worktree.
- Recommended improvement: Prefer reviewing `base..HEAD` commit diff after an explicit commit step, or create a temporary index (`GIT_INDEX_FILE`) for `git add -A && write-tree` without touching real index.
- Dependencies: F-RV-002.
- Supporting evidence: `worker.js` L461–463.

### F-RV-004 — Review output lacks requirements/issue structure and stored verdict reason
- Category: Review | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/worker.js`, `.agent/state/reviews/`
- Function name: `review`, `verdictOf`
- Line number: 483–496
- Current behavior: Full review text saved to markdown under `reviews/` and `result: 'review verdict: ' + verdict`; no parsed issues, no requirement acceptance mapping.
- Expected behavior: Structured review persisted with summary/issues/requirements and linked to reviewed tree/commit.
- Recommended improvement: Extend structured parser (F-RV-001) to persist JSON alongside markdown; surface in dashboard later (Phase 08 quality dashboard).
- Dependencies: F-RV-001; F-QP-004 (plan acceptance criteria).
- Supporting evidence: `worker.js` L483–496; `state/reviews/` 2 files.

---

## D. Quality pipeline

### F-QP-001 — No quality pipeline; only optional `taskCheck` (serial, DAG-only)
- Category: Quality | Priority: P0 | Classification: NOT_IMPLEMENTED | Complexity: L
- File path: `.agent/tools/worker.js`
- Function name: `taskCheck`, `runOnce`
- Line number: `taskCheck` 237–247; call site 347
- Current behavior: Only `npm-test`/`node-test` checks, only when `run.code === 0 && steps && request.taskCheck`; returns skipped otherwise. No syntax, typecheck, lint, integration, build, or requirements stages; no result object; no PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR enum.
- Expected behavior: §9 nine-stage pipeline with structured result, used by both serial and parallel; `SKIPPED` ≠ `PASS`.
- Recommended improvement: Add `.agent/core/quality/quality-engine.js` implementing stages with command detection and result schema; wire into execution engine; keep `taskCheck` flags compatible as an alias/profile subset.
- Dependencies: F-PAR-001; profiles (Phase 05) for per-project commands; F-RV-001; status `validating` (F-SM-001).
- Supporting evidence: `worker.js` L237–247, L347; README known limitation.

### F-QP-002 — No unified error format or failure classification
- Category: Quality/Errors | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/worker.js`, `.agent/ui/server.js`
- Function name: `die`, `httpError`, `update`
- Line number: `worker.js` 54; `server.js` 65
- Current behavior: Worker errors are console text + exit code 1/2/3; HTTP errors are `{error: "..."}` strings; no `{code, message, phase, recoverable, details}`; no ENV/DEPENDENCY/TEST/IMPLEMENTATION/CONTEXT/REQUIREMENTS/TIMEOUT classification.
- Expected behavior: §Phase 01 unified error object; §Phase 03 failure classes.
- Recommended improvement: Add error helper module producing the standard object; persist failure classification on request/execution; keep human-readable console messages.
- Dependencies: F-SM-001; F-REC-001 (Phase 03 classification).
- Supporting evidence: `worker.js` L54; `server.js` L65; `STATE_MODEL.md` §2.

### F-QP-003 — No plan versioning or acceptance criteria
- Category: Planning | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/requests.js`, `.agent/ui/server.js`, `.agent/state/`
- Function name: `setPlan`, `readPlan`, `decideRequest`
- Line number: `requests.js` 70–86; `server.js` 271–283, 375–383
- Current behavior: One plan per request; `setPlan` overwrites plan and sets `awaiting_approval` from any status; no version numbers, no accepted version tracking, no acceptance criteria objects.
- Expected behavior: Phase 01: plans versioned V1, V2…; only approved version executes; acceptance criteria `id, description, status`; rejected plan cannot execute.
- Recommended improvement: Store plan versions (files `plan.v1.md` or DB table in Phase 02); add `planVersion`, `approvedPlanVersion` fields; `runOnce`/`parallelBuild` verify `approvedPlanVersion` matches current plan hash; extend plan format.
- Dependencies: F-SM-001; F-QP-004 (error format optional); F-ST-001 later.
- Supporting evidence: `requests.js` L70–86; `server.js` L375–383; live request `taskPlanStatus: draft`.

---

## E. Storage / SQLite

### F-ST-001 — No SQLite, schema, migrations, or repository layer
- Category: Storage | Priority: P0 | Classification: NOT_IMPLEMENTED | Complexity: L
- File path: `.agent/` (absent `.agent/core/storage/`), `.agent/ui/server.js`, `.agent/tools/requests.js`, `.agent/tools/worker.js`
- Function name: `readRequests`, `writeRequests`, `setStatus`, `update`
- Line number: `server.js` 224–234; `requests.js` 70–105; `worker.js` 76–85
- Current behavior: `requests.json` is the primary store, written by three modules with full-file read-modify-write.
- Expected behavior: `.agent/state/agent009.db` with 6 tables, numbered migrations, repository layer, migration with backup, export to JSON.
- Recommended improvement: Implement per Phase 02 after OPEN-02 resolves engine; put all writes behind repositories; keep JSON export.
- Dependencies: OPEN-02 runtime decision; F-ST-002; F-SM-001.
- Supporting evidence: repo walk (no `.agent/core/`); `SOURCE_INVENTORY.md` §9.

### F-ST-002 — SQLite runtime incompatibility (`node:sqlite` absent on pinned Node 20)
- Category: Storage / Runtime | Priority: P0 | Classification: REQUIRES_HUMAN_DECISION | Complexity: S (decision) / M (if upgrade)
- File path: `node-agent009.cmd`, `.agent/tools/*`, `README.md`
- Function name: n/a (runtime)
- Line number: n/a
- Current behavior: `node-agent009.cmd` pins Node v20.18.0; `require('node:sqlite')` fails on v20 (`ERR_UNKNOWN_BUILTIN_MODULE`) and on PATH v8.17.0; only v24.18.0 on this machine supports it.
- Expected behavior: Determined runtime supporting chosen SQLite engine, documented (agent runtime vs target project runtime).
- Recommended improvement: Decide OPEN-02; if upgrading agent runtime to v24, verify hooks/tests/companion entry; update `node-agent009.cmd` and README as part of approved Phase 02/10 changes (not PHASE 00).
- Dependencies: OPEN-02.
- Supporting evidence: runtime probe output; `node-agent009.cmd`.

### F-ST-003 — Concurrent read-modify-write races on `requests.json`
- Category: Storage / concurrency | Priority: P1 | Classification: NEEDS_REFACTORING | Complexity: M
- File path: `.agent/ui/server.js`, `.agent/tools/requests.js`, `.agent/tools/worker.js`
- Function name: `writeRequests`, `setStatus`, `update`
- Line number: `server.js` 232–234; `requests.js` 70–105; `worker.js` 76–85
- Current behavior: Each writer reads the entire array, modifies, writes; no lock; `writeText` atomic rename only prevents torn file, not lost updates between processes (panel + CLI/worker).
- Expected behavior: All writes serialized through repository/transaction; no lost updates.
- Recommended improvement: Phase 01 interim: add a lock file or single write-path service; Phase 02: SQLite transactions as single writer. Long term: worker process communicates through repository/service.
- Dependencies: F-ST-001.
- Supporting evidence: `server.js` L86–91, L224–234; `worker.js` L76–85; `requests.js` L70–105.

### F-ST-004 — Master plan §8 schema does not cover existing request fields
- Category: Storage / schema completeness | Priority: P1 | Classification: NEEDS_REFACTORING | Complexity: M
- File path: `V2-MASTER-PLAN.md` §8; `.agent/state/requests.json` shape
- Function name: n/a (schema)
- Line number: plan L230–288
- Current behavior: Live/code request fields include `kind, name, folder, text, result, usage, verdict, reviewedTree, branch, baseBranch, model, routing, completedTasks, taskPlanFile, taskPlanHash, taskPlanStatus, parallelStaged, parallelCommit, parallelBaseCommit, taskCheck, decidedAt, createdAt` (varies). §8 `requests` table has only `id,title,status,project_path,branch,plan_version,created_at,updated_at`. `tasks.id` is PRIMARY KEY not composite `(request_id,id)`; `plans` table vs current single plan file; `reviews` lacks referenced tree/hash fields vs `reviewedTree`; `status` values in DB not tied to state machine.
- Expected behavior: Migration without data loss (Phase 02 acceptance); schema covers all used fields or a documented JSON `extra` column.
- Recommended improvement: Before Phase 02, enumerate exact field set from code + live data and amend migration schema (with `kind`, `text`, `folder`, `result`, `verdict`, `reviewed_tree`, `parallel_staged`, `parallel_commit`, `parallel_base_commit`, `task_plan_file`, `task_plan_hash`, `task_plan_status`, `decided_at`, `usage_json`, etc.); make `tasks` PK `(request_id, id)`; align reviews with tree/commit.
- Dependencies: F-ST-001.
- Supporting evidence: `V2-MASTER-PLAN.md` L230–288; live `requests.json`; `worker.js` update patches.

### F-ST-005 — Worker monitor log grows without bound
- Category: Events/Ops | Priority: P2 | Classification: NEEDS_REFACTORING | Complexity: S
- File path: `.agent/tools/worker.js`
- Function name: `monitorEvent`
- Line number: 44–52
- Current behavior: Appends JSON lines to `.agent/state/worker-monitor.jsonl`; no rotation/size cap (companion `events.jsonl` rotates 512KB→128KB).
- Expected behavior: Bounded logs or DB event store with retention (Phase 04).
- Recommended improvement: Add rotation similar to `companion-events.rotate` or migrate events to event store and keep file as export.
- Dependencies: F-EVT-001.
- Supporting evidence: `worker.js` L44–52; `companion-events.js` L39–47.

---

## F. Events

### F-EVT-001 — Two incompatible event streams; V2 event envelope not implemented
- Category: Events | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/worker.js`, `.agent/hooks/companion-events.js`, `.agent/state/events.jsonl`, `.agent/state/worker-monitor.jsonl`
- Function name: `monitorEvent`, `eventFor`, `rotate`
- Line number: `worker.js` 44–52; `companion-events.js` 19–37; live files
- Current behavior: `events.jsonl`: `{type, timestamp(ms), source, taskId, state, activity}` (types `agent.status`, `task.started`, `task.ended`). `worker-monitor.jsonl`: `{timestamp(ISO), requestId, taskId, model, phase, detail, runId}` with phases like `request.started`, `execution.completed`. No `eventId`, `schemaVersion`, `sequence`, unified `data`.
- Expected behavior: §10 envelope `{eventId, schemaVersion, type, requestId, executionId, timestamp, source, sequence, data}` and required event-type list.
- Recommended improvement: Introduce `.agent/core/events/` emitter writing the canonical envelope to DB (Phase 04) and optionally JSONL; adapt companion hook and worker monitor to emit canonical events; keep legacy files readable during transition; companion Phase 09 consumes canonical stream.
- Dependencies: F-ST-001 (event store), F-CMP-001.
- Supporting evidence: live `events.jsonl` (388 lines, 3 types) and `worker-monitor.jsonl` (23 lines, 9 phases).

### F-EVT-002 — No event store, replay, or SSE
- Category: Events/Dashboard | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: L
- File path: `.agent/ui/server.js`, `.agent/ui/telemetry.js`
- Function name: `dispatch`, `build`, `intelligence`
- Line number: `server.js` 803–897; `telemetry.js` 76–141
- Current behavior: Dashboard polls JSON endpoints; no persisted queryable event store; no replay; no SSE.
- Expected behavior: Phase 04 event bus/store; Phase 08 SSE from SQLite event store; Phase 09 companion restore from event store.
- Recommended improvement: Build event store in Phase 04; add SSE endpoint reading store; keep polling fallback for compatibility.
- Dependencies: F-ST-001, F-EVT-001.
- Supporting evidence: `server.js` endpoint inventory (no SSE); `telemetry.js`.

---

## G. Recovery

### F-REC-001 — No recovery, checkpoints, heartbeat/lease, or interrupted detection
- Category: Recovery | Priority: P0 | Classification: NOT_IMPLEMENTED | Complexity: L
- File path: `.agent/tools/worker.js`, `.agent/ui/telemetry.js`
- Function name: CLI entry; `build`
- Line number: `worker.js` 539–569; `telemetry.js` 76–139
- Current behavior: If worker crashes or machine loses power, request stays `running` forever; no journal; telemetry only labels tasks "unconfirmed" after 90 s for display.
- Expected behavior: Phase 03 checkpoint manager, recovery manager, execution journal per stage, heartbeat/lease, startup detects dead worker and marks `interrupted`, resume from last checkpoint, failure classification, bounded retry policy.
- Recommended improvement: Implement journal/checkpoint in storage layer and recovery manager; add lease heartbeat written by worker during steps; on CLI/dashboard startup scan running executions with stale lease → `interrupted`; add recovery tests.
- Dependencies: F-ST-001 (persistence), F-SM-001 (interrupted/queued states), F-REC-002.
- Supporting evidence: `worker.js` CLI L539–569 (no recovery commands); `telemetry.js` heuristic; `STATE_MODEL.md` §3.

### F-REC-002 — No pause/resume/cancel/status commands
- Category: Recovery / Control | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/worker.js`
- Function name: CLI entry
- Line number: 539–569
- Current behavior: Commands limited to `preview-schedule`, `plan-tasks`, `parallel-status`, `parallel-build`, `run-once`, `review`, `finish`.
- Expected behavior: Phase 03 commands `worker.js pause <id>`, `resume <id>`, `cancel <id>`, `status <id>`; §7 paused/interrupted/cancelled transitions.
- Recommended improvement: Implement after state machine + journal; serialize control intents so a long-running worker can observe pause/cancel between steps.
- Dependencies: F-SM-001, F-REC-001.
- Supporting evidence: `worker.js` L539–569; `STATE_MODEL.md` §7 item 6.

---

## H. Memory (existing + gaps)

### F-MEM-001 — Memory lifecycle/statistics/success-memory missing (Phase 07 items)
- Category: Memory | Priority: P1 | Classification: PARTIALLY_IMPLEMENTED | Complexity: L
- File path: `.agent/tools/memory.js`, `.agent/tools/memory-distiller.js`, `.agent/ui/server.js`
- Function name: `activeRules`, `rulesBlock`, `propose`, `record`, `memoryState`, `decideProposal`
- Line number: `memory.js` 138–156; `memory-distiller.js` 46–91; `server.js` 340–372
- Current behavior: Already implemented: HMAC-signed decisions (`decisions` L95–113), scope match (L115–133), active rules incl. expiry/status (L138–145), max 5 rules and block size cap, FORBIDDEN filter (L25), proposal at 2 occurrences, 3 proposals/run, 10 categories, 200 lessons cap, 90-day default expiry (server L289), revoke, decide proposal, distiller hooks, computed `ineffective`. Missing: Success Memory (strategies per task type), lifecycle `evaluated → renewed/revised/retired`, per-rule stats (`used, applicableTasks, successfulTasks, repeatedFailures, lastUsed`), persisted ineffective flag, search API by scope+task type, dedicated memory dashboard API, memory migration to schema/DB, memory.* events.
- Expected behavior: Phase 07 tasks complete while preserving signed-only safety model and max-5 injection.
- Recommended improvement: Extend memory store schema to carry `status`, `stats`, `lastUsed`, `effective` fields; add `evaluate` step hooked to worker outcomes; add `renew` endpoint/CLI; add `GET /api/memory/rules|proposals|lessons` endpoints; keep HMAC key external.
- Dependencies: F-ST-001 (if migrating memory to DB), F-EVT-001 (memory events), OPEN-09.
- Supporting evidence: `memory.js`; `memory-distiller.js`; `server.js` L289–372; `memory.test.js` (14 pass).

### F-MEM-002 — `ineffective` computed only on read, not persisted/counted
- Category: Memory | Priority: P2 | Classification: PARTIALLY_IMPLEMENTED | Complexity: S
- File path: `.agent/ui/server.js`, `.agent/tools/memory.js`
- Function name: `memoryState`, `repeatedLessonFor`
- Line number: `server.js` 355–372; `memory.js` 177–179
- Current behavior: `ineffective` is derived on each `/api/state` call; not stored on rule, no history/stats.
- Expected behavior: Dashboard-visible persistent flag and stats (Phase 07 acceptance: "Repeated error after rule approval is visible in dashboard" — already partially true through computed flag, verify visual exposure).
- Recommended improvement: Persist evaluation results during distillation/afterFinish and include counters.
- Dependencies: F-MEM-001.
- Supporting evidence: `server.js memoryState`; `memory.js repeatedLessonFor`.

### F-MEM-003 — Parallel build does not inject approved memory rules
- Category: Memory / parallel parity | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: S
- File path: `.agent/tools/worker.js`
- Function name: `parallelBuild`, `rulesFor`
- Line number: `parallelBuild` 420–440; `rulesFor` 170–176
- Current behavior: `rulesFor` called only in serial `runOnce`; parallel `execute` uses no rules.
- Expected behavior: Both execution modes inject the same approved memory block (max 5).
- Recommended improvement: Move rules injection into shared step prompt builder (see F-PAR-001).
- Dependencies: F-PAR-001.
- Supporting evidence: `worker.js` require and call sites; `parallelBuild` callback.

---

## I. Routing / context / budget

### F-RT-001 — Router is points-only; no adaptive history/reasons
- Category: Routing | Priority: P1 | Classification: PARTIALLY_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/route.js`
- Function name: `route`, `score`, `escalate`
- Line number: 58–97
- Current behavior: Deterministic scoring selects tier; plan/review always opus; fixed escalation ladder; `models.json` override support; CLI falls back to file count. No success-rate history, no per-model-per-task-type stats, no logged reasons on request/execution.
- Expected behavior: Phase 06 Adaptive Router with current points logic as fallback; decision logged with reasons; usage per request/execution/task.
- Recommended improvement: Wrap `route.js` in `core/routing`; add history store in SQLite; persist reason object on request (`routing` field exists partially); keep `route.js` API stable.
- Dependencies: F-ST-001, F-EVT-001.
- Supporting evidence: `route.js`; `routing.test.js` (23 pass).

### F-RT-002 — No context builder / graph-deps integration
- Category: Context | Priority: P2 | Classification: NOT_IMPLEMENTED | Complexity: L
- File path: `.agent/tools/graph-deps.js`, `.agent/tools/worker.js`
- Function name: `buildTask` (current prompt builder); `graph-deps.matchesTarget`
- Line number: `graph-deps.js` 45–77; `worker.js` 151–166
- Current behavior: `graph-deps.js` exists but is not required by `worker.js` (requires L23–29 list does not include it); prompts include plan/skills but no ranked file context or token budget.
- Expected behavior: Phase 06 context builder using graph + file metadata + recent executions; max files/tokens budget.
- Recommended improvement: Implement `core/context/context-builder.js`; wire into shared prompt builder; measure context size.
- Dependencies: F-ST-001, F-PAR-001 (shared prompt builder).
- Supporting evidence: `worker.js` requires L23–29; `graph-deps.js` file.

### F-RT-003 — No budget manager; only fixed CLI timeout
- Category: Budget | Priority: P2 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/worker.js`, `.agent/tools/async-claude-runner.js`
- Function name: `runClaude`, `async-claude-runner.run`
- Line number: `worker.js` 116–136; `async-claude-runner.js` 7–88
- Current behavior: 60-minute timeout on `spawnSync`, bounded output/timeout on async runner; no maxAttempts/maxDuration/maxModelCalls/maxParallel budgets; no budget events; no cost model.
- Expected behavior: Phase 06 budget manager (`maxAttempts, maxDuration, maxModelCalls, maxParallel`), pause + notify on exceed, usage stats per request.
- Recommended improvement: Add `core/budget/budget-manager.js`; track counters per execution; emit `budget.warning|budget.exceeded`; block new calls when exceeded.
- Dependencies: F-ST-001, F-EVT-001, F-REC-002 (pause).
- Supporting evidence: `worker.js` L116–136; `async-claude-runner.js`.

### F-RT-004 — Model IDs unverified against installed Claude CLI
- Category: Routing / Runtime | Priority: P1 | Classification: REQUIRES_HUMAN_DECISION | Complexity: S
- File path: `.agent/tools/route.js`
- Function name: `DEFAULTS`
- Line number: 18–23
- Current behavior: Defaults `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5-1`; real calls not executed in PHASE 00 so validity is NOT VERIFIED. Live request shows `model: claude-opus-5-5` and `claude-haiku-5-5` recorded from a previous real run (suggests they were used successfully before, but not re-verified here).
- Expected behavior: Verified model identifiers documented; `doctor` checks CLI and models.
- Recommended improvement: Add model validation in `doctor.js` (Phase 01) using a harmless metadata/version call if approved; record result.
- Dependencies: F-OPS-002 (doctor).
- Supporting evidence: `route.js` L18–23; live `requests.json` model fields.

---

## J. Dashboard / companion / hooks / runtime / security

### F-UI-001 — Dashboard lacks Phase 08 control-center APIs (SSE, timeline, task graph, diff, pause/cancel, quality, memory read APIs)
- Category: Dashboard | Priority: P2 | Classification: NOT_IMPLEMENTED | Complexity: L
- File path: `.agent/ui/server.js`, `.agent/ui/index.html`, `.agent/ui/dashboard.html`
- Function name: `dispatch`, `handleRequest`, `buildState`
- Line number: `server.js` 803–957; `buildState` 637–658
- Current behavior: Endpoints listed in `CURRENT_ARCHITECTURE.md` §2.1; no SSE; no pause/resume/cancel; no merge; no plan-version; no git diff; no dedicated memory GET/search; no quality/usage dashboards with structured data.
- Expected behavior: Phase 08 tasks; keep `?k=` session key on actions.
- Recommended improvement: Build after Phase 01/02/04 data exists; add SSE from event store; add REST endpoints backed by repositories; preserve auth model.
- Dependencies: F-ST-001, F-EVT-002, F-REC-002, F-QP-001.
- Supporting evidence: `server.js` dispatch; `FEATURE_MATRIX.md` §9.

### F-CMP-001 — Companion uses legacy events; V2 states/real-data overlay missing
- Category: Companion | Priority: P2 | Classification: NOT_IMPLEMENTED | Complexity: L
- File path: `companion/src/main/state-controller.js`, `companion/src/main/agent-events.js`, `companion/src/renderer/app.js`
- Function name: state mapping; `updateOverlay`; `targetFps`
- Line number: `app.js` 63–68, 93–104; `agent-events.js` (158 lines)
- Current behavior: States `IDLE, WALK, THINKING, WORKING, TYPING, WAITING, SUCCESS, ERROR, NEEDS_INPUT, SLEEPING`; tooltip shows label/activity/message; reads `events.jsonl` + diffs `requests.json`; no task x/y, model, tests, elapsed; no restore from event store (`startAtEnd`).
- Expected behavior: Phase 09: canonical event contract, 10 new states, real data overlay, no fake progress, resource logging in demo, restore from event store; preserve SUCCESS-only-after-working rule and FPS tiers.
- Recommended improvement: Add mapping layer from canonical events to existing anims (avoid breaking existing animation assets/tests); extend overlay; add restart restore using event store; add resource logging in demo.
- Dependencies: F-EVT-001, F-EVT-002; FPS work partly done (F-CMP-002).
- Supporting evidence: `companion/src/main/state-controller.js`; `companion/test` 69 pass.

### F-CMP-002 — Companion FPS tiers and hidden-pause behavior already partially implemented
- Category: Companion | Priority: P3 | Classification: PARTIALLY_IMPLEMENTED | Complexity: S
- File path: `companion/src/renderer/app.js`
- Function name: `targetFps`, `draw`
- Line number: 63–87
- Current behavior: FPS 12 for SLEEPING, 30 for IDLE/WAITING, 60 otherwise; hidden window cancels rAF; amplitude 0 draws one frame. Plan Phase 09 asks: Active 30–60, Working 24–30, Idle 10–15, Sleeping 1–5, hidden pauses render.
- Expected behavior: Align ranges/targets; measure idle vs active usage.
- Recommended improvement: Only tune constants per state after measuring; do not rewrite scheduler. Tests for renderer `targetFps` to be added (no current renderer unit test observed).
- Dependencies: none (Phase 09).
- Supporting evidence: `renderer/app.js` L63–87.

### F-CMP-003 — Companion cannot restore last state after restart
- Category: Companion | Priority: P2 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `companion/src/main/agent-events.js`
- Function name: `startAtEnd`/reader logic
- Line number: file 158 lines (exact function lines not re-read in PHASE 00 — see evidence note)
- Current behavior: Event reader starts at end of `events.jsonl`, so historical state is skipped; only live files diffed. Survives dashboard restart because it reads files directly (by architecture).
- Expected behavior: Phase 09 restore last known state from Event Store.
- Recommended improvement: After event store exists, load last snapshot/events for active request on startup; keep startAtEnd for live tailing.
- Dependencies: F-EVT-002.
- Supporting evidence: `agent-events.js` (read during PHASE 00); companion README; `FEATURE_MATRIX.md` §10.

### F-HK-001 — SPFx/ES5 rules hardcoded in core pre-commit hook; no profiles
- Category: Hooks/Quality | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/hooks/pre-commit-check.js`
- Function name: `checkFile`, `runHook`
- Line number: rules L17–57; skip L69; `checkFile` 64–81; `runHook` 128–154
- Current behavior: Rules embedded in hook; hook skips `.agent/` and `companion/`; no project profiles, no auto-detection on install.
- Expected behavior: Phase 05 `.agent/profiles/` base/spfx/nodejs/react/python etc.; SPFx rules moved to `spfx` profile; installer auto-detects; non-SPFx projects do not run SPFx rules.
- Recommended improvement: Create profile schema (language, package manager, check commands, source dirs) and loader; keep hook code as thin executor; requires explicit hook-change approval (golden rule 4).
- Dependencies: F-QP-001; OPEN-08.
- Supporting evidence: `pre-commit-check.js`; `install-agent.js` (no profile logic).

### F-HK-002 — `DEFAULT_HOOKS` omits `notify-done`
- Category: Hooks/Installer | Priority: P2 | Classification: NEEDS_REFACTORING | Complexity: S
- File path: `.agent/ui/server.js`, `.agent/state/hooks.json`
- Function name: `DEFAULT_HOOKS`
- Line number: `server.js` 43–61
- Current behavior: In-code defaults contain 8 hooks; live `hooks.json` has 9 including `notify-done` with `builtin: false`. A fresh install seeding defaults would omit it.
- Expected behavior: Defaults consistent with shipped hook set or explicit reason why `notify-done` is user-installed.
- Recommended improvement: Decide whether `notify-done` is builtin; update DEFAULT_HOOKS accordingly (requires approval under hook rules), add installer test for fresh project hooks.
- Dependencies: OPEN-08; `installer.test.js`.
- Supporting evidence: `hooks.json` (9 entries, verified via Node read); `server.js` L43–61.

### F-HK-003 — Pre-commit hook ignores the agent's own repo paths
- Category: Hooks/Quality | Priority: P2 | Classification: PARTIALLY_IMPLEMENTED | Complexity: S
- File path: `.agent/hooks/pre-commit-check.js`
- Function name: `checkFile`/`runHook`
- Line number: 69
- Current behavior: Skips `.agent/` and `companion/`, so the agent's own code is not checked by its hook.
- Expected behavior: Either intentional (documented) or profiles apply to all source with appropriate language rules.
- Recommended improvement: Document intent; in Phase 05 profiles decide applicable rules per project including agent repo itself.
- Dependencies: F-HK-001.
- Supporting evidence: `pre-commit-check.js` L69.

### F-OPS-001 — Node runtime inconsistency (PATH v8.17.0 vs launcher v20.18.0 vs README Node 20+)
- Category: Runtime/Ops | Priority: P0 | Classification: NEEDS_REFACTORING | Complexity: S
- File path: `node-agent009.cmd`, `.agent/tools/*`, `.agent/hooks/*`, `README.md`
- Function name: n/a
- Line number: `node-agent009.cmd` line 1 (pins v20.18.0); README Node 20+ statement
- Current behavior: Typing `node` uses v8.17.0 (breaks tests/modern syntax); launcher pins v20.18.0; v24.18.0 also installed; hooks written ES5 for old node; parallel toolchain uses modern syntax; README requires Node 20+; no doctor command.
- Expected behavior: Documented agent runtime vs target project runtime (Phase 01 task); `doctor.js` checks Node, Git, Claude, config, DB, tests; launcher consistent.
- Recommended improvement: Define supported agent runtime matrix; add `doctor.js` that detects wrong Node; update README/launcher only with approval (not PHASE 00).
- Dependencies: F-OPS-002; OPEN-02.
- Supporting evidence: runtime probes PHASE 00; `node-agent009.cmd`.

### F-OPS-002 — No `doctor` command
- Category: Ops | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/tools/` (absent `doctor.js`)
- Function name: n/a
- Line number: n/a
- Current behavior: No self-check.
- Expected behavior: Phase 01 `node .agent/tools/doctor.js` reports READY / issues for Node, Git, Claude, config, DB, tests.
- Recommended improvement: Implement doctor after state machine + config schema exist; read-only checks; exit code.
- Dependencies: F-ST-001 (DB check in Phase 02), F-RT-004.
- Supporting evidence: tools directory listing (15 files, none named doctor).

### F-OPS-003 — Installer lacks profiles, DB init, doctor, upgrade/rollback, multi-project registry
- Category: Installer/Ops | Priority: P1 | Classification: PARTIALLY_IMPLEMENTED | Complexity: L
- File path: `.agent/tools/install-agent.js`, `install-agent.bat`
- Function name: `importProjectHooks`, `mergePermissions`, `main`
- Line number: `importProjectHooks` 102–138; `mergePermissions` 139–166; `main` 198–232
- Current behavior: Copies agent files (skip list L22), imports project hooks, merges permissions. No profile detection, no DB init, no doctor, no upgrade manager/rollback, no central multi-project registry (per-project copy; `AGENT_ROOT` env in memory.js L27–29).
- Expected behavior: Phase 10 tasks.
- Recommended improvement: Defer to Phase 10 after DB/doctor exist; keep backward compatibility with existing target projects.
- Dependencies: F-ST-001, F-OPS-002, F-HK-001.
- Supporting evidence: `install-agent.js`; `installer.test.js` (6 pass / 1 fail due settings drift).

### F-OPS-004 — No root package manifest/version and no unified test runner
- Category: Build/Test infra | Priority: P2 | Classification: NOT_IMPLEMENTED | Complexity: S
- File path: repo root (no `package.json`), test directories
- Function name: n/a
- Line number: n/a
- Current behavior: Only `companion/package.json` (v0.1.0). Tests are run file-by-file with three output formats; no `npm test` at root; no coverage tooling.
- Expected behavior: Phase 05 test pyramid + coverage report; versioning for release.
- Recommended improvement: Add root `package.json` with test script orchestrating Node v20+ suites (no new runtime deps required) — only when approved (not PHASE 00).
- Dependencies: F-TEST-002.
- Supporting evidence: `SOURCE_INVENTORY.md`; `TEST_BASELINE.md`.

### F-SEC-001 — `Bash(git push *)` missing from deny; 3 tests fail; docs contradict settings
- Category: Security/Permissions | Priority: P0 | Classification: REQUIRES_HUMAN_DECISION | Complexity: S
- File path: `.claude/settings.json`; tests `.agent/ui/test/installer.test.js`, `.agent/ui/test/workflow.test.js`; docs README/AGENT_GUIDE; `worker.js` comment L12
- Function name: `mergePermissions` (installer), test assertions
- Line number: `installer.test.js` L107; `workflow.test.js` L192, L203; git diff commit `467933f`
- Current behavior: Deny list lacks `Bash(git push *)` (removed by commit `467933f "chore: allow git push for the agent"`); tests expect it; docs claim push denied; worker itself never runs push (comment L12) but Claude could via Bash tool.
- Expected behavior: Consistent, explicit policy: either deny push (align with docs/tests) or allow and update docs/tests accordingly.
- Recommended improvement: Human owner decides OPEN-01; if restoring, change settings + keep installer/tests; if keeping, update tests + docs. Do not touch in PHASE 00/without approval (golden rule 4).
- Dependencies: OPEN-01.
- Supporting evidence: `git show 467933f`; executed test output (3 failures).

### F-SEC-002 — Approval cookie gate covers only specific paths
- Category: Security | Priority: P3 | Classification: PARTIALLY_IMPLEMENTED | Complexity: S
- File path: `.agent/ui/server.js`
- Function name: `handleRequest`
- Line number: 908–957 (SESSION_TOKEN/APPROVAL_PATH L894–896)
- Current behavior: `?k=` sets session cookie for `/api/memory/*` and `/api/requests/:id/decision`; other non-GET requests require `X-Agent-UI: 1` header + host check. Local-only server.
- Expected behavior: Keep existing documented model; Phase 08 must preserve `?k=` on actions (plan acceptance).
- Recommended improvement: When adding new mutating endpoints (pause/cancel/merge), place them under the approval gate or document risk; add tests.
- Dependencies: F-UI-001.
- Supporting evidence: `server.js` handleRequest; `control-panel.test.js` (26 pass).

### F-TEST-001 — Test gaps for worker parallel path, recovery, quality, state transitions
- Category: Tests | Priority: P1 | Classification: NOT_IMPLEMENTED | Complexity: M
- File path: `.agent/ui/test/`, `tests/`, `companion/test/`
- Function name: n/a
- Line number: n/a
- Current behavior: 213 executed checks; engine-level parallel tests exist; no `worker.parallelBuild` integration test, no parallel review/finish worker test, no state machine tests (feature absent), no recovery/fault-injection tests, no quality engine tests.
- Expected behavior: Phase 05 regression tests: reject plan, change after review, invalid review, parallel integration; recovery suite; mock provider tests.
- Recommended improvement: Add tests alongside each feature; use existing `fake-claude.js` fixture / mock provider (Phase 04).
- Dependencies: F-PAR-004, F-ST-001, F-QP-001.
- Supporting evidence: `TEST_BASELINE.md` §7.

### F-TEST-002 — Coverage NOT MEASURED; no unified runner
- Category: Tests | Priority: P2 | Classification: NOT_IMPLEMENTED | Complexity: S
- File path: repo
- Function name: n/a
- Line number: n/a
- Current behavior: No c8/nyc/istanbul; three different test invocation/output conventions.
- Expected behavior: Phase 05 coverage report generated; unified test command.
- Recommended improvement: Add root test script + Node built-in coverage (`NODE_V8_COVERAGE` or `node --test --experimental-test-coverage` on Node 20+ if supported) without new dependencies if possible; else justify dependency in DECISIONS.
- Dependencies: F-OPS-004.
- Supporting evidence: `TEST_BASELINE.md` §1, §6.

### F-DOC-001 — Documentation drift (push denial, hook table, paths)
- Category: Docs | Priority: P2 | Classification: NEEDS_REFACTORING | Complexity: S
- File path: `README.md`, `AGENT_GUIDE.md`, `CLAUDE.md` (do not edit without approval)
- Function name: n/a
- Line number: README (Node 20+, push claim); AGENT_GUIDE section 6 (only 2 hooks), section 13; plan path prefixes
- Current behavior: AGENT_GUIDE hook table lists only `post-file-edit` and `pre-commit-check` (2 of 5 scripts / 9 registrations); README/AGENT_GUIDE claim push denied while settings allow; many plan path mentions omit `.agent/` prefix.
- Expected behavior: Phase 10 docs match actual commands/hooks/permissions.
- Recommended improvement: Update README/AGENT_GUIDE in Phase 10 (or earlier only with approval); `CLAUDE.md` requires explicit approval (golden rule 3).
- Dependencies: F-SEC-001; OPEN-08.
- Supporting evidence: `PROJECT_CONTEXT.md` §4.

### F-DUP-001 — Duplicated helper implementations across modules
- Category: Maintainability | Priority: P2 | Classification: NEEDS_REFACTORING | Complexity: M
- File path: `.agent/tools/worker.js` (L38 ensureDir, L56 git), `.agent/tools/staged-parallel-integration.js`, `.agent/tools/worktree-file-guard.js`, `.agent/tools/memory.js` (L69 ensureDir, L85 writeAtomic), `.agent/tools/install-agent.js` (L52 ensureDir), `.agent/ui/server.js` (L71 ensureDir, L81 readJson, L86 writeText), `.agent/hooks/requests-inbox.js` (L20 readJson), companion `settings.js`
- Function name: `ensureDir`, `readJson`, `git`, `writeText`/`writeAtomic`, fenced JSON parsing (`memory-distiller.parse` L26–38, `task-planner`)
- Line number: as listed
- Current behavior: Multiple independent implementations of the same helpers; git wrappers differ slightly; two event writers with different formats.
- Expected behavior: Shared utilities in `core/` with tests; consistent git service (Phase 04).
- Recommended improvement: Consolidate during Phase 04 refactor (`core/git/git-service.js`, `core/workspace/workspace-manager.js`, shared JSON/fs utils); do not churn in Phase 01 beyond what state machine needs.
- Dependencies: F-PAR-001, F-EVT-001.
- Supporting evidence: `BASELINE_REPORT.md` §6.
