# MASTER-PLAN-RECONCILIATION — PHASE 00.5

> **STATUS: PROPOSED — documentation/design only, pending human approval.**
> Every finding from `MASTER-PLAN-VALIDATION.md` (`F-MP-001` .. `F-MP-020`) is reconciled here against the
> PHASE 00 evidence (`V2-GAP-ANALYSIS.md`, `TECHNICAL_DEBT.md`, `STATE_MODEL.md`, `TEST_BASELINE.md`) and
> against the PHASE 00.5 proposed designs (`ARCHITECTURE-DECISIONS-V2.md`, `WORKFLOW-PROFILES.md`,
> `STATE-MODEL-V2.md`, `EXECUTION-PARITY-SPEC.md`, `DATABASE-DESIGN-V2.md`, `PHASE-01-DETAILED-PLAN.md`,
> `V2-MASTER-PLAN-REVISED.md`).
> No application code, tests, hooks, settings, runtime, live state, or `V2-MASTER-PLAN.md` was changed.

## 0. Method and dispositions

- Allowed resolution values: **ACCEPT** (finding accepted, resolution defined in this document),
  **REVISE** (finding accepted but the original plan text/design is replaced or restructured),
  **DEFER** (accepted, resolution postponed to a later explicit milestone), **REJECT** (finding not
  accepted, with reason), **HUMAN_DECISION_REQUIRED** (cannot be resolved without an owner decision).
- No finding is silently discarded. Every finding lists: ID, original requirement, actual implementation,
  conflict or missing requirement, proposed resolution, dependencies, target phase, acceptance criteria,
  human decision required, resolution status.
- "Target phase" refers to the revised roadmap: PHASE 00.5 (this documentation phase),
  PHASE 01A–01F (`PHASE-01-DETAILED-PLAN.md`), PHASE 02–10.

### Disposition summary

| Disposition | Count | Findings |
|---|---|---|
| ACCEPT | 8 | F-MP-001, 002, 006, 007, 008, 009, 018, 019 |
| REVISE | 9 | F-MP-003, 004, 005, 011, 012, 013, 014, 015, 017 |
| DEFER | 0 | — |
| REJECT | 0 | — |
| HUMAN_DECISION_REQUIRED | 3 | F-MP-010, 016, 020 |
| **Total** | **20** | all findings have an explicit disposition |

### Quick table

| ID | Title (short) | Disposition | Target phase | Human decision |
|---|---|---|---|---|
| F-MP-001 | Plan paths omit `.agent/` prefix | ACCEPT | 00.5 (done in docs) / all later | No |
| F-MP-002 | §4 lifecycle incomplete | ACCEPT | 00.5 design; 01A/01B | Indirect (OPEN-03/04/05) |
| F-MP-003 | §7 state machine gaps | REVISE | 00.5 design; 01A/01B | Yes — OPEN-03/04/05 |
| F-MP-004 | §8 schema incomplete; concurrency | REVISE | 00.5 design; PHASE 02 | Yes — OPEN-02 + retention defaults |
| F-MP-005 | Phase 01 quality before Phase 05 engine | REVISE | 01C/01D; PHASE 05 | Yes — OPEN-06 |
| F-MP-006 | Missing event types; companion migration | ACCEPT | 01A contract; 04 store; 09 companion | No |
| F-MP-007 | Doctor checks DB before Phase 02 | ACCEPT | 01F; PHASE 02 | No |
| F-MP-008 | Phase 03 recovery mechanisms undefined | ACCEPT | 00.5 edges; PHASE 03 design gate | No |
| F-MP-009 | Phase 04 ownership/refactor gaps | ACCEPT | PHASE 04 planning | Yes — OPEN-07 |
| F-MP-010 | Phase 05 approvals/tests/coverage | HUMAN_DECISION_REQUIRED | PHASE 05 / PHASE 10 | Yes — OPEN-08 + coverage tool |
| F-MP-011 | Phase 06 depends on unbuilt schema/definitions | REVISE | 00.5 schema; PHASE 02/06 | No (technical defaults) |
| F-MP-012 | Phase 07 understates existing memory | REVISE | PHASE 07 | Yes — OPEN-09 |
| F-MP-013 | Phase 08 dependencies undefined | REVISE | PHASE 08 planning | Yes — OPEN-11 + cost model |
| F-MP-014 | Phase 09 pre-implemented + unmeasurable resources | REVISE | PHASE 09 | Yes — GPU measurement policy |
| F-MP-015 | Phase 10 upgrade/benchmark/approval gaps | REVISE | PHASE 02 (version marker); PHASE 10 | Yes — OPEN-08 + real-model benchmark |
| F-MP-016 | Approval protocol missing | HUMAN_DECISION_REQUIRED | 00.5 proposal; all phases | Yes — adopt protocol |
| F-MP-017 | NFRs missing | REVISE | 00.5 (DATABASE-DESIGN-V2 §14); 01A/02/04 | Yes — retention/redaction defaults |
| F-MP-018 | DoD not measurable | ACCEPT | 00.5 revised plan DoD; every phase | No |
| F-MP-019 | Rejected plan / re-planning rule | ACCEPT | 01A/01B/01E; PHASE 02 | No |
| F-MP-020 | Live anomalies (stuck `reviewed`/BLOCKER) | HUMAN_DECISION_REQUIRED | 00.5 documented; future approved action | Yes — OPEN-03 + recovery |

---

## 1. Findings F-MP-001 .. F-MP-020

### F-MP-001 — Plan file paths omit the `.agent/` prefix
- **Original requirement:** master plan §4, Phase 01, 08, 10 refer to `ui/server.js`, `tools/worker.js`,
  `tools/requests.js`, `install-agent.js`, `install-agent.bat` without the `.agent/` prefix.
- **Actual implementation:** real paths are `.agent/ui/server.js`, `.agent/tools/worker.js`,
  `.agent/tools/requests.js`, `.agent/tools/install-agent.js`, `.agent/hooks/*`; `install-agent.bat` and
  `node-agent009.cmd` are at repository root (`SOURCE_INVENTORY.md`).
- **Conflict or missing requirement:** path ambiguity in implementation instructions; Phase 10 task
  "Upgrade `install-agent.js` + `install-agent.bat`" spans two real locations.
- **Proposed resolution:** all PHASE 00.5 and later documents use canonical `.agent/...` paths; a path
  glossary is added to `V2-MASTER-PLAN-REVISED.md` §4; phase reports must cite real paths. Original
  `V2-MASTER-PLAN.md` remains unchanged as required.
- **Dependencies:** none.
- **Target phase:** PHASE 00.5 (applied in docs); enforced in every later report.
- **Acceptance criteria:** revised plan and phase 01 documents contain no unprefixed runtime path; every
  new implementation document references the real file locations.
- **Human decision required:** No.
- **Resolution status:** `ACCEPT`

### F-MP-002 — §4 lifecycle description is incomplete (parallel, BLOCKER, non-project)
- **Original requirement:** master plan §4 describes only the serial happy path `pending → awaiting_approval
  → approved → running → built → reviewed → done`.
- **Actual implementation:** three distinct flows: serial `runOnce` (project/update), parallel
  `parallelBuild` (`approved → running → built` with `parallelStaged/parallelCommit → reviewed → done`
  without merge), non-project kinds `pending → done|rejected` (`requests.js setStatus`), failure path
  `running → failed`; BLOCKER leaves status `reviewed` with no exit (`STATE_MODEL.md`, live
  `req-mvmdigak-gm`).
- **Conflict or missing requirement:** the plan's lifecycle omits parallel semantics, non-project
  fast-path, blocked/rework, and failure paths; it also conflates execution, review, and git integration.
- **Proposed resolution:** replace the single-flow description with the four-axis domain model and three
  workflow profiles (`STATE-MODEL-V2.md`, `WORKFLOW-PROFILES.md`); keep a derived legacy compatibility
  view so existing API/UI/tests stay valid. This document is the implementation reference; the original
  plan is superseded for planning by `V2-MASTER-PLAN-REVISED.md`.
- **Dependencies:** F-SM-002; ADR-OPEN-03, ADR-OPEN-04, ADR-OPEN-05.
- **Target phase:** PHASE 00.5 (design complete); PHASE 01A/01B (implementation).
- **Acceptance criteria:** schema/state-machine tests cover every observed flow (serial, parallel,
  non-project, failure, blocked); no live status value is left without a defined interpretation; legacy
  compatibility view reproduces existing test expectations.
- **Human decision required:** Indirect — approval of OPEN-03/04/05 (domain model and profiles).
- **Resolution status:** `ACCEPT`

### F-MP-003 — §7 state machine lacks legacy compatibility and has producer/consumer gaps
- **Original requirement:** master plan §7 lists 22 states and a `TRANSITIONS` map for one `status` field.
- **Actual implementation:** no state machine; `status` is a free string written by `server.js`,
  `requests.js`, `worker.js`; live statuses `done` (7), `reviewed` (1 BLOCKER), `rejected` (1).
- **Conflict or missing requirement:** §7 (a) has no `done`; (b) `merged` has no producer; (c) serial vs
  parallel commit timing differs; (d) no rework/cancelled command; (e) rejected→planning conflicts with
  terminal non-project rejection; (f) terminal targets not explicit keys; (g) pause resumes only via
  `paused→queued→running`; (h) no crash transitions from `validating`/`reviewing`; (i) no generic
  transition event in §10.
- **Proposed resolution:** replace §7 with `STATE-MODEL-V2.md`: four authoritative axes
  (`workflowStatus`, `executionStatus`, `reviewStatus`, `integrationStatus`), explicit terminal states
  and imported-only states (`legacy_completed`, `unknown_legacy`), per-axis transition tables, profile
  restrictions, consistency constraints CS-01..CS-21 (incl. plan gate, artifact evidence, stale review,
  human-controlled merge evidence), `request.status.changed` event on every transition, CAS/rowVersion
  concurrency guard, and the read-only `LegacyStateAdapter` (`done → legacy_completed`,
  `reviewed+BLOCKER → blocked`, `reviewed+OK → reviewed` subject to evidence, `rejected → rejected`,
  unknown preserved without crash; `done` never means merged).
- **Dependencies:** OPEN-03, OPEN-04, OPEN-05; F-SM-001..006; F-EVT-001 contract.
- **Target phase:** PHASE 00.5 design (this doc set); PHASE 01A (schema/event contract); PHASE 01B
  (state machine + adapter); PHASE 03 (recovery mechanisms for pause/interrupt).
- **Acceptance criteria:** every allowed/disallowed transition tested; CS-01..CS-21 each has positive and
  negative tests; legacy adapter tests cover all live-shaped records and are immutable; no state write
  occurs without an event; `merged` can only be set with evidence.
- **Human decision required:** Yes — OPEN-03, OPEN-04, OPEN-05.
- **Resolution status:** `REVISE`

### F-MP-004 — §8 SQLite schema incomplete vs. real data and concurrency unspecified
- **Original requirement:** master plan §8 defines six SQLite tables (`requests`, `plans`, `tasks`,
  `executions`, `reviews`, `events`), migrations, repositories, migration and export; JSON kept as
  export/backup format.
- **Actual implementation:** JSON store only, three writer processes doing full-file read-modify-write
  (`server.js`, `requests.js`, `worker.js`); live request field union is much larger than §8
  (`kind, name, text, folder, result, usage[], verdict, reviewedTree, parallelStaged, parallelCommit,
  parallelBaseCommit, parallelWorkspace, taskPlanFile, taskPlanHash, taskPlanStatus, taskCount,
  completedTasks[], model, routing, taskCheck, affectedFiles, decidedAt, createdAt, updatedAt`).
- **Conflict or missing requirement:** §8 omits many fields, uses `tasks.id` as global PK instead of
  composite, has no tree/commit linkage in `reviews`, no `model_usage`/`approvals`/`integration_evidence`/
  typed review/quality/plan-version detail, no unknown-field fallback, no writer/concurrency model, no
  backup retention, no export path beyond `tools/export.js`.
- **Proposed resolution:** adopt `DATABASE-DESIGN-V2.md` (conceptual, not executed): normalized tables
  for requests (four axes + immutable legacy evidence), `legacy_records` raw archive, `plans`,
  `plan_acceptance_criteria`, `tasks` with composite PK `(request_id, task_id)`, `executions`,
  `execution_attempts`, `artifacts`, `quality_results`, `reviews`, `approvals`, `integration_evidence`,
  `events`, `model_usage`; reserved Phase 03 tables (`execution_leases`, `checkpoints`); WAL +
  `busy_timeout` + `BEGIN IMMEDIATE` short transactions + optimistic `row_version` CAS + no transaction
  held across model calls; timestamped backup before migration; JSON export preserves unknown fields.
- **Dependencies:** F-ST-004, F-ST-003, F-MP-017; ADR-OPEN-02 (runtime/engine), ADR-OPEN-03 (legacy).
- **Target phase:** PHASE 00.5 (conceptual design); PHASE 02 (implementation after OPEN-02 approval).
- **Acceptance criteria:** conceptual model covers every observed field/nested structure; migration
  field-diff test proves no loss including unknown fields; concurrent-writer test passes; export accepted
  by existing JSON readers; backup/restore procedure tested; no live data touched before approved
  migration.
- **Human decision required:** Yes — OPEN-02 (Node 24 LTS + `node:sqlite` preferred) and confirmation of
  proposed retention defaults (`DATABASE-DESIGN-V2.md` §12/§14).
- **Resolution status:** `REVISE`

### F-MP-005 — Phase 01 requires "parallel == serial quality" before quality engine (Phase 05) exists
- **Original requirement:** master plan Phase 01 acceptance requires parallel and serial both run quality
  checks; the 9-stage `quality-engine.js` is scheduled in Phase 05.
- **Actual implementation:** only an optional serial `taskCheck` (`npm-test` / `node-test`), executed only
  when a DAG task plan exists and `run.code === 0`; parallel build runs no quality check
  (`worker.js` L237–247, L347, L420–440).
- **Conflict or missing requirement:** Phase 01 cannot demand the full engine before Phase 05; the
  parity requirement must be scoped to a minimal, shared baseline that Phase 05 later expands.
- **Proposed resolution:** two tiers. PHASE 01C ensures shared execution policies; PHASE 01D introduces
  a shared quality adapter reusing the existing `taskCheck` detection/commands for both strategies with
  the result enum `PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR` (`SKIPPED !== PASS`); full 9-stage engine,
  project profiles, requirement evaluation stay in PHASE 05. See `EXECUTION-PARITY-SPEC.md` §7 and
  `PHASE-01-DETAILED-PLAN.md` 01C/01D.
- **Dependencies:** F-PAR-001, F-QP-001, ADR-OPEN-06.
- **Target phase:** PHASE 01C (parity) + PHASE 01D (baseline quality); PHASE 05 (full engine).
- **Acceptance criteria:** 01D parity tests show both strategies execute equivalent required checks and
  produce normalized results; `SKIPPED` is never counted as `PASS`; no Phase 05 stage is prematurely
  implemented; existing `taskCheck` semantics preserved.
- **Human decision required:** Yes — OPEN-06 (two strategies, one lifecycle).
- **Resolution status:** `REVISE`

### F-MP-006 — §10 event types missing transition and memory-lifecycle events; companion schema migration unaddressed
- **Original requirement:** master plan §10 defines an event envelope and 19 event types; §7 requires an
  event per transition.
- **Actual implementation:** two incompatible streams: `.agent/state/events.jsonl` (companion schema:
  `{type, timestamp(ms), source, taskId, state, activity}`, 3 types, 388 lines) and
  `.agent/state/worker-monitor.jsonl` (`{timestamp(ISO), requestId, taskId, model, phase, detail, runId}`,
  9 phases, 23 lines); no event IDs, schema version, sequence; memory writes emit no events; companion
  tests consume the legacy schema.
- **Conflict or missing requirement:** no `request.status.changed`/`request.updated` type; memory
  lifecycle events absent; no plan for companion compatibility during migration; timestamp formats differ
  (TD-49).
- **Proposed resolution:** PHASE 01A event contract defines the canonical envelope (adds
  `eventId`, `schemaVersion`, `sequence`, ISO-8601 UTC timestamp, unified `data`) and the expanded type
  catalog from `STATE-MODEL-V2.md` §8 (adds `request.status.changed`, `plan.version.created`,
  `plan.superseded`, `review.error`, `review.stale`, `execution.paused/resumed/cancelled/interrupted`,
  `integration.committed/ready_to_merge/merged`, `memory.rule.evaluated/renewed/retired`, plus existing
  §10 list); PHASE 01B emits transition events through a writer adapter; PHASE 04 adds canonical event
  bus/store while dual-writing legacy streams; PHASE 09 migrates companion to canonical stream; payload
  caps and redaction per `DATABASE-DESIGN-V2.md` §14.
- **Dependencies:** F-EVT-001, F-EVT-002, F-MP-017.
- **Target phase:** PHASE 01A (contract), PHASE 01B (transition emission), PHASE 04 (store/bus),
  PHASE 09 (companion).
- **Acceptance criteria:** contract tests enforce envelope fields/types; every state transition emits
  `request.status.changed`; companion 69 tests remain green throughout (dual-write until 09); payload
  size caps applied; single timestamp format ISO-8601 UTC in canonical events.
- **Human decision required:** No (technical contract; part of PHASE 01A approval).
- **Resolution status:** `ACCEPT`

### F-MP-007 — Phase 01 `doctor.js` checks DB which only exists in Phase 02
- **Original requirement:** master plan Phase 01 creates `doctor.js` checking "Node, Git, Claude, config,
  DB, tests"; Phase 02 introduces the database.
- **Actual implementation:** no `doctor.js` at all; JSON state store only.
- **Conflict or missing requirement:** sequencing conflict; doctor cannot check a database that does not
  exist yet.
- **Proposed resolution:** PHASE 01F doctor has modular checks (Node/effective agent runtime, Git, Claude
  CLI presence, config/hooks consistency, state JSON readability, legacy-adapter diagnostics, tests
  suite status); the DB check reports `SKIPPED (no DB yet)` until PHASE 02, then becomes an integrity
  check. Doctor is read-only and returns actionable exit codes.
- **Dependencies:** F-OPS-002, F-ST-001.
- **Target phase:** PHASE 01F (doctor); PHASE 02 (enable DB check).
- **Acceptance criteria:** doctor reports READY or actionable issues without writing state; DB check
  visibly `SKIPPED` in 01F; after PHASE 02 it runs `integrity_check` and reports result.
- **Human decision required:** No.
- **Resolution status:** `ACCEPT`

### F-MP-008 — Phase 03 recovery has undefined mechanisms
- **Original requirement:** master plan Phase 03: checkpoint manager, execution journal, heartbeat/lease,
  startup interrupted detection, pause/resume/cancel, failure classes, bounded retry policy.
- **Actual implementation:** none of these exist; `worker.js` CLI has no recovery commands; `telemetry.js`
  only displays "unconfirmed after 90s"; async runner timeout/kill exists and is tested.
- **Conflict or missing requirement:** no single startup locus (server, worker CLI, requests CLI); lease
  interval/TTL unspecified; checkpoint granularity for serial steps vs parallel tasks undefined;
  `paused → queued` implies resume must enqueue; crash transitions from `validating`/`reviewing`/`built`
  missing; restart-safety of destructive git operations (cherry-pick integration) unspecified.
- **Proposed resolution:** PHASE 00.5 defines the state edges now (`interrupted` only from active states
  `queued/running/validating/paused`; resume via `paused → queued`; cancellation ordering) in
  `STATE-MODEL-V2.md`. A mandatory **PHASE 03 design gate** (written before any PHASE 03 code) must
  specify: startup scan locus (server start + every worker/requests CLI start), lease fields/TTL/heartbeat
  interval, checkpoint content per step/task (git SHAs, task ids, model usage cursor), recovery policy
  for cherry-pick integration, failure classes, and retry bounds. Reserved DB tables are documented as
  conceptual only in `DATABASE-DESIGN-V2.md`.
- **Dependencies:** F-REC-001, F-REC-002, F-SM-001, PHASE 02 storage, OPEN-05.
- **Target phase:** PHASE 00.5 (state edges); PHASE 03 design gate + implementation.
- **Acceptance criteria:** PHASE 03 design doc approved before coding lists every mechanism with values;
  fault-injection tests prove crash→interrupted→resume works without repeating completed tasks.
- **Human decision required:** No (technical design; part of PHASE 03 approval).
- **Resolution status:** `ACCEPT`

### F-MP-009 — Phase 04 refactor scope/ownership gaps
- **Original requirement:** master plan Phase 04 moves worker/server into `core/`, introduces
  ExecutionEngine, strategies, stages, GitService, WorkspaceManager, provider interface, mock provider,
  event bus/store, server services.
- **Actual implementation:** `worker.js` requires `../ui/server.js` (L23); git calls scattered across
  `worker.js`, `staged-parallel-integration.js`, `worktree-file-guard.js`, `pre-commit-check.js`,
  `install-agent.js`; `route.js`, memory modules, `graph-deps.js`, telemetry, hooks have no stated
  destination in the plan; tests inject `CLAUDE_BIN` and import `worker.js` exports (`buildTask`,
  `parseResult`, `distill`, `STATE`, rules file paths).
- **Conflict or missing requirement:** no module ownership table; no compatibility contract for CLI,
  `CLAUDE_BIN`, or exported helpers; scope of "no direct git commands scattered" unclear (hooks are
  governed separately).
- **Proposed resolution:** PHASE 04 planning must publish an ownership map (module → new location →
  owner phase), retain compatibility wrappers/re-exports at old paths, preserve `CLAUDE_BIN` injection
  and CLI commands/flags/exit codes, and document hooks as exempt from GitService replacement. Refactor
  is move-first, behavior-neutral, separate commits from behavior changes. OPEN-07 wrapper policy decides.
- **Dependencies:** F-DUP-001, F-OPS-001, OPEN-07.
- **Target phase:** PHASE 04 planning gate + implementation.
- **Acceptance criteria:** ownership map approved; `worker.js` no longer requires `server.js`; all
  existing tests pass with wrappers; CLI/export compatibility tests exist; no behavior change in move
  commits.
- **Human decision required:** Yes — OPEN-07 (wrapper policy).
- **Resolution status:** `ACCEPT`

### F-MP-010 — Phase 05 profile move of SPFx rules conflicts with golden rule 4; test pyramid path vs existing tests; coverage tool unspecified
- **Original requirement:** master plan Phase 05 moves SPFx rules out of `pre-commit-check.js` into a
  profile, moves/creates test pyramid at `tests/unit|integration|e2e|recovery`, requires a coverage
  report; Phase 10 touches installer permissions.
- **Actual implementation:** `pre-commit-check.js` hardcodes SPFx/ES5 rules and skips `.agent/` and
  `companion/`; tests live in `.agent/ui/test/` (21 files), `companion/test/`, `tests/` (1 file);
  no coverage tool; no SPFx fixture project in repository.
- **Conflict or missing requirement:** golden rule 4 forbids hook changes without explicit approval, yet
  Phase 05 requires them; the proposed test directory layout conflicts with existing suites; "coverage
  report generated" does not name a tool/runtime (Node 20 built-in vs `c8` dependency, golden rule 5);
  "SPFx project still passes its checks" is untestable without a fixture.
- **Proposed resolution:** this finding cannot be fully resolved in PHASE 00.5 because it requires owner
  choices. The revised plan adds: (a) explicit approval checkpoint OPEN-08 before any hook/permission
  edit (itemized diff); (b) keep existing test directories intact, add new engine tests under
  `tests/{unit,integration,contracts,mocks,recovery}` (01A–01F already use this layout for new tests);
  (c) coverage tool choice deferred to a written decision in `DECISIONS.md` before PHASE 05 (prefer Node
  built-in coverage if available on the approved runtime; otherwise justify a dependency); (d) create a
  minimal SPFx fixture under `tests/fixtures/spfx-project` in PHASE 05.
- **Dependencies:** OPEN-08, F-HK-001, F-TEST-002.
- **Target phase:** PHASE 05 (with PHASE 10 installer permission changes separately approved).
- **Acceptance criteria:** owner approves itemized hook/permission diff and coverage method; SPFx fixture
  verifies profile rules only on SPFx; existing test suites remain green.
- **Human decision required:** Yes — OPEN-08 (hook/permission change approval), coverage tool choice,
  acceptance of the new test layout (additive, existing dirs preserved).
- **Resolution status:** `HUMAN_DECISION_REQUIRED`

### F-MP-011 — Phase 06 budget/impact/usage depend on unbuilt schema and behavior definitions
- **Original requirement:** master plan Phase 06 adds context builder, adaptive router, escalation chain,
  budget manager, usage tracking, plan impact analysis.
- **Actual implementation:** `route.js` points-only deterministic router, no persisted per-step reasons
  beyond last `routing` string; `graph-deps.js` exists but unused; `recordUsage` writes the `usage[]`
  array; no budget counters; no task-type taxonomy; `notify-done` hook is Stop-event only; no cost model.
- **Conflict or missing requirement:** `model_usage` was "later" in §8 but Phase 06 depends on it; budget
  units (tokens/cost/calls/time) undefined; "notifies user" channel undefined; history "success rate per
  model per task type" needs a task-type taxonomy; impact analysis needs the plan format from Phase 01.
- **Proposed resolution:** `DATABASE-DESIGN-V2.md` defines `model_usage` (request/execution/task/attempt,
  phase, model, token counts, nullable cost, duration, timestamp) and `plan_impact` lives in the plan
  format (01E) as a structured section; PHASE 06 planning gate must define proposed defaults: task-type
  taxonomy (`generate`, `modify`, `fix`, `test`, `refactor`, `docs` — finalized in 06 design), budget
  units (maxAttempts, maxDuration, maxModelCalls, maxParallel; cost optional as informational only),
  notification channel (new canonical event `budget.warning`/`budget.exceeded` + existing panel state;
  no new hook without approval). `route.js` API and `routing.test.js` (23 tests) preserved; adaptive
  logic uses history when present, falls back to points.
- **Dependencies:** F-ST-001, F-RT-001, F-RT-003, F-REC-002; PHASE 02 schema; PHASE 03 pause.
- **Target phase:** PHASE 00.5 (usage schema concept); PHASE 02 (`model_usage` table); PHASE 06
  (implementation + definitions).
- **Acceptance criteria:** `model_usage` populated by both strategies from 01C/01D normalized results;
  PHASE 06 design defines taxonomy/units/channel before code; budget-exceeded pauses via PHASE 03
  mechanism and emits events.
- **Human decision required:** No (technical; part of PHASE 06 approval).
- **Resolution status:** `REVISE`

### F-MP-012 — Phase 07 understates existing memory; migration of signed memory/key policy unspecified
- **Original requirement:** master plan Phase 07 tasks: success memory, memory lifecycle
  (evaluated/renew/revise/retire), per-rule stats, persisted ineffective, expiry 90 days unless renewed,
  top-5 scope injection, search engine, dashboard API, migrate old memory files, ignore + count unsigned
  decisions.
- **Actual implementation:** already implemented and tested (14 memory tests): HMAC-signed decisions,
  scope matching, active rules incl. expiry, max 5 rules, FORBIDDEN filter, proposal threshold 2, 3
  proposals/run, 10 categories, 200 lessons cap, 90-day default expiry, revoke, decide proposal,
  distiller hooks, computed `ineffective`. Missing: success memory, lifecycle transitions, renewal,
  per-rule stats, persisted ineffective, search/read APIs, `memory.*` events, counting of ignored
  unsigned lines. `memory.key` is external (`~/.agent009/memory.key`).
- **Conflict or missing requirement:** the plan implies rebuilding; migration/key handling is unstated;
  signed records would fail verification if moved without key policy.
- **Proposed resolution:** PHASE 07 baseline = existing `memory.js` + `memory-distiller.js` + tests;
  only additive features are implemented. Key stays external per proposed OPEN-09 (Option a); migration
  preserves files/records and verifies signatures; memory metadata may move to DB only if OPEN-09/PHASE 02
  decides so. Events added per 01A contract. No rewrite of existing memory logic.
- **Dependencies:** F-MEM-001..003, OPEN-09, PHASE 04 events, PHASE 02 (if metadata in DB).
- **Target phase:** PHASE 07 (with PHASE 01C for parallel memory injection parity).
- **Acceptance criteria:** existing `memory.test.js` (14) stays green unchanged; new lifecycle/stats/
  success/search tests pass; old memory files migrate and verify; unsigned decisions ignored and counted;
  `CLAUDE.md` unchanged.
- **Human decision required:** Yes — OPEN-09 (keep HMAC key external vs OS-protected storage).
- **Resolution status:** `REVISE`

### F-MP-013 — Phase 08 dependencies/definitions missing
- **Original requirement:** master plan Phase 08 adds SSE, timeline, task graph, diff viewer, agent
  inspector, run history comparison, quality/usage/memory dashboards, plan-version approval UI,
  pause/resume/cancel buttons.
- **Actual implementation:** basic control panel on 127.0.0.1:4317 with polling (`/api/state` etc.),
  `?k=` session cookie gate only for `/api/memory/*` and `/api/requests/:id/decision`, `X-Agent-UI`
  header for other non-GET; `telemetry.js` computes live view incl. `subagents: null`; no SSE, no diff
  viewer, no inspector/history, no pause/resume/cancel endpoints.
- **Conflict or missing requirement:** cost dashboard has no pricing/cost model; history/inspector need
  execution/attempt/reason/files data that must exist before PHASE 08; SSE auth must fit existing model.
- **Proposed resolution:** `DATABASE-DESIGN-V2.md` provides `model_usage` with nullable cost; default
  dashboard is **usage-only** (tokens/counts/time) unless the owner defines a pricing model; inspector
  fields come from `executions`, `execution_attempts`, `reviews`, `quality_results`, routing reasons from
  PHASE 06; SSE is a read-only GET endpoint authenticated by existing host check + `?k=` session cookie;
  new mutating endpoints (pause/cancel/merge marker) must sit under the approval gate (F-SEC-002).
  Keep the existing panel working; new views are additive routes.
- **Dependencies:** F-UI-001, F-ST-001, F-EVT-002, PHASE 03/04/05/06/07 data.
- **Target phase:** PHASE 08 planning gate + implementation.
- **Acceptance criteria:** PHASE 08 design maps each widget to a data source/table; SSE auth tests pass;
  existing endpoints/panel tests remain green; cost shown only from `model_usage.cost_usd` or labeled
  unavailable (never fabricated).
- **Human decision required:** Yes — OPEN-11 (`subagents` field) and cost-model choice (usage-only
  proposed) before PHASE 08.
- **Resolution status:** `REVISE`

### F-MP-014 — Phase 09 partially pre-implemented items and unmeasurable resource requirement
- **Original requirement:** master plan Phase 09: canonical events, 10 new states, real-data overlay,
  FPS targets (Active 30–60, Working 24–30, Idle 10–15, Sleeping 1–5, hidden pauses), resource logging
  for RAM/CPU/GPU in demo mode, restore after restart, companion independent of dashboard.
- **Actual implementation:** FPS tiers 12/30/60 and hidden rAF pause already exist
  (`renderer/app.js` L63–87); companion reads files directly and survives dashboard restart by design;
  no new states, no real overlay, no restart restore (`startAtEnd`), no resource logging tooling.
- **Conflict or missing requirement:** GPU metrics are not reliably available in Electron without native
  dependencies; "measure and log RAM/CPU/GPU" is not measurable as stated; FPS work would be rebuilding
  existing behavior if treated as greenfield.
- **Proposed resolution:** PHASE 09 reuses the existing FPS scheduler and only tunes constants after
  measurement; adds renderer-level tests for `targetFps`; real overlay shows only real data (task x/y,
  model, tests status, elapsed) and maps the 10 new states onto existing animations/rigs; restart restore
  reads the PHASE 04 event store while keeping live tailing; RAM/CPU measured via Electron
  `app.getAppMetrics()` in a documented demo-mode script; GPU reported as `NOT MEASURED` (optional flag
  only with approved dependency). Existing 69 companion tests remain green.
- **Dependencies:** F-CMP-001..003, F-EVT-001/002, TD-42.
- **Target phase:** PHASE 09.
- **Acceptance criteria:** restart restore test passes headlessly; overlay shows no fabricated
  percentages; FPS tuning proven by documented measurement; resource log contains RAM/CPU values and
  explicit GPU status; existing tests + new tests pass.
- **Human decision required:** Yes — accept "GPU NOT MEASURED unless an optional dependency is explicitly
  approved".
- **Resolution status:** `REVISE`

### F-MP-015 — Phase 10 upgrade/multi-project/benchmark gaps and golden-rule approvals
- **Original requirement:** master plan Phase 10: installer profiles/DB init/doctor, upgrade manager
  (`backup → migrate → verify → rollback`), multi-project support, benchmark suite (10 tasks × 6
  categories), documentation, release notes, E2E, V2 tag.
- **Actual implementation:** installer copies files and merges permissions; no profile detection, no DB
  init, no doctor call, no version marker, no upgrade manager; multi-project is per-project copy with
  `AGENT_ROOT`; docs drift (push claim, hook table); `CLAUDE.md` and installer permission merge require
  approval under golden rules 3–4.
- **Conflict or missing requirement:** upgrade detection needs a version marker (none exists); benchmark
  categories/fixtures undefined; real-model benchmarks conflict with "no real calls in tests"; installer
  permission changes require explicit approval; docs edits to `CLAUDE.md` cannot be assumed.
- **Proposed resolution:** add `.agent/VERSION` (or manifest) in PHASE 02; PHASE 10 defines benchmark
  categories (`routing`, `memory`, `quality`, `recovery`, `parallel`, `dashboard`) with mock fixtures for
  CI; real-model benchmark runs require separate explicit approval; installer/anchor changes itemized
  under OPEN-08; docs reconciliation updates `README.md`/`AGENT_GUIDE.md` per OPEN-01/paths/runtime;
  `CLAUDE.md` unchanged without explicit approval; upgrade manager tests use temp directories with
  backup → migrate → verify → rollback.
- **Dependencies:** F-OPS-003, OPEN-08, OPEN-01, PHASE 02 version marker.
- **Target phase:** PHASE 02 (version marker); PHASE 10 (upgrade, benchmarks, docs).
- **Acceptance criteria:** upgrade test preserves data and rolls back on failure; fresh-install test
  passes; benchmark fixtures run without real model calls; approvals recorded before hook/permission/
  `CLAUDE.md` edits.
- **Human decision required:** Yes — OPEN-08 (installer/hook permission edits), real-model benchmark
  policy, `CLAUDE.md` edit approval if any change is desired.
- **Resolution status:** `REVISE`

### F-MP-016 — Golden rules vs. required changes need an explicit approval protocol
- **Original requirement:** master plan golden rules 3–4 forbid changes to `CLAUDE.md`, hooks, and
  permissions without explicit approval; rule 10 requires `APPROVED` per phase; Phase 05/10 require such
  changes; no protocol defines how approval is requested, named, and recorded.
- **Actual implementation:** approvals are procedural only; `DECISIONS.md` lists open questions; no
  standard format for itemized change approval; settings drift (F-SEC-001) happened without a recorded
  protocol.
- **Conflict or missing requirement:** ambiguity between phase-level approval and file-level approval;
  risk of treating a general phase approval as covering restricted files.
- **Proposed resolution:** adopt the approval protocol in `ARCHITECTURE-DECISIONS-V2.md` §0: approvals
  list decision IDs and/or exact files/diff intent; any hook/settings/`CLAUDE.md` edit needs separate
  itemized approval; outcomes recorded in `DECISIONS.md` with date; docs-only phases cannot approve
  application changes; golden rule 5 dependency justification recorded before installation.
- **Dependencies:** OPEN-01, OPEN-08; human owner adoption.
- **Target phase:** PHASE 00.5 (proposal); applies to all phases from PHASE 01A onward.
- **Acceptance criteria:** owner records adoption in `DECISIONS.md`; every later phase report uses the
  protocol; no restricted file changes without an itemized approval entry.
- **Human decision required:** Yes — adopt the approval protocol (and reference it in future approvals).
- **Resolution status:** `HUMAN_DECISION_REQUIRED`

### F-MP-017 — Missing non-functional requirements
- **Original requirement:** master plan §8–§10 omit locking/concurrency, backup retention, privacy of
  event payloads, Windows path limits, and clock/time format.
- **Actual implementation:** no lock between three writer processes; backup only via manual copy; events
  may contain diffs/prompts/outputs (`worker-monitor` slices detail to 500 chars, `events.jsonl`
  rotates 512KB→128KB, `worker-monitor.jsonl` unbounded); Windows MAX_PATH risk for worktree paths;
  two timestamp formats (ms epoch vs ISO).
- **Conflict or missing requirement:** NFRs are absent from the plan and must be defined before PHASE 02
  schema/05/08 features rely on them.
- **Proposed resolution:** `DATABASE-DESIGN-V2.md` §9–§14 defines: single-writer through repositories
  with WAL + `busy_timeout`, `BEGIN IMMEDIATE` short transactions, optimistic `row_version` CAS, no
  transaction around model calls, lease ownership reserved for PHASE 03; backup retention proposal
  (pre-migration backup kept until post-migration verification; rolling snapshots last 10; manual
  retention configurable — pending owner confirmation); privacy/redaction (no secrets; event payload
  caps; request `text`/diffs stored locally only and excluded from generated docs/exports by default);
  ISO-8601 UTC timestamps everywhere in canonical data; Windows path-length checks (workspace paths kept
  short, doctor warns when path exceeds safe threshold); `worker-monitor.jsonl` rotation in PHASE 04.
- **Dependencies:** F-ST-001, F-EVT-001, F-MP-004.
- **Target phase:** PHASE 00.5 (design); PHASE 01A (event caps/timestamp contract); PHASE 02/04
  (implementation).
- **Acceptance criteria:** NFR section present in revised plan and DB design; contract tests enforce
  ISO timestamps and payload caps; backup/restore and concurrency tests pass in PHASE 02; no secret or
  private runtime content in generated reports.
- **Human decision required:** Yes — confirm proposed backup retention and redaction defaults.
- **Resolution status:** `REVISE`

### F-MP-018 — Definition of Done items lack measurable baselines/tooling
- **Original requirement:** master plan §DoD: all reports complete, no P0 findings, parallel == serial in
  quality gates, recovery tested, SQLite migration tested, mock E2E passes, doctor READY, docs updated,
  final human approval.
- **Actual implementation:** no commands/thresholds defined per item; baseline tests are 69 companion,
  1 root file (3 checks), 141 agent-UI cases (138 pass / 3 fail from settings drift); coverage NOT
  MEASURED; no unified runner.
- **Conflict or missing requirement:** DoD items are not verifiable without a command/metric for each.
- **Proposed resolution:** `V2-MASTER-PLAN-REVISED.md` §12 maps every DoD item to a command, metric, or
  explicit artifact; each milestone report must include the exact commands run and results; items that
  cannot be measured (coverage, GPU) are explicitly marked `NOT MEASURED` with the decision needed.
- **Dependencies:** F-TEST-001, F-TEST-002, F-MP-010.
- **Target phase:** PHASE 00.5 (revised plan DoD); applied in every phase.
- **Acceptance criteria:** DoD table exists; each milestone report cites the commands from the table;
  no DoD item is declared satisfied without evidence.
- **Human decision required:** No (coverage tool choice is inside F-MP-010).
- **Resolution status:** `ACCEPT`

### F-MP-019 — Rejected plan cannot execute / re-planning rule unspecified
- **Original requirement:** master plan Phase 01 acceptance requires "reject plan cannot execute" and
  plan versioning.
- **Actual implementation:** `runOnce` and `parallelBuild` select only `approved` requests (good), but
  `setPlan` overwrites the plan and moves a request to `awaiting_approval` from any status
  (`requests.js` L70–86); no plan versions, no `approvedPlanVersion`, no content-hash gate beyond the
  task-plan hash; rejected requests can be re-planned implicitly.
- **Conflict or missing requirement:** with plan versions, rule needed for: which version executes, what
  happens to a rejected version, and how re-planning after rejection works.
- **Proposed resolution:** PHASE 01E implements versioned plans (files + metadata, `version`, `status`,
  `contentHash`, `approvedAt`); only the latest `approved` version whose hash matches stored metadata may
  execute; rejected versions are immutable and can never execute; re-planning creates a new version and
  requires the explicit transition `rejected → planning` (per `STATE-MODEL-V2.md` §3.1) and fresh human
  approval; execution refuses mismatched hashes with a standardized error; legacy single plan file is
  interpreted as version 1 for compatibility. Tests included.
- **Dependencies:** F-QP-003, F-SM-001, OPEN-05.
- **Target phase:** PHASE 00.5 (rule in `STATE-MODEL-V2.md`); PHASE 01A/01B (gate constraints);
  PHASE 01E (versioning + tests); PHASE 02 (DB schema).
- **Acceptance criteria:** unit tests prove rejected/superseded/unapproved versions cannot execute;
  hash mismatch blocks execution; re-planning after rejection creates a new version and requires
  approval; legacy plan flow still works.
- **Human decision required:** No (policy aligns with master plan; approval is included in PHASE 01E).
- **Resolution status:** `ACCEPT`

### F-MP-020 — Existing live anomalies not addressed by plan
- **Original requirement:** master plan migration/compatibility should state what happens to existing
  records, including stuck records and stale queue entries.
- **Actual implementation:** live `requests.json` has `req-mvmdigak-gm` (`project`, folder
  `D:\Ai2026Lab\small-calculator`, status `reviewed`, verdict `BLOCKER`, branch `agent/req-mvmdigak-gm`,
  base `master`, created 2026-10-24, updated 2026-10-24T12:59:10.068Z); 7 `done`, 1 `rejected`.
  No cleanup/migration rule exists; no rework path.
- **Conflict or missing requirement:** owner must decide what happens to the stuck record; automated
  modification of live state is forbidden without approval and backup (golden rule 6).
- **Proposed resolution:** leave `req-mvmdigak-gm` unchanged in PHASE 00.5 and PHASE 01; under
  `LegacyStateAdapter` it reads as `legacy.originalStatus=reviewed`, `interpretation=blocked`,
  axes `{workflow: approved, execution: built, review: blocked, integration: not_integrated}`,
  `readOnly=true`. Recovery options (leave as historical read-only; human-approved rework/new plan
  version/re-review; human-approved cancel/close) and the information needed before any recovery are
  documented in `reports/PHASE-00.5-REPORT.md` §7. No worktree, staging branch, or state file is
  touched.
- **Dependencies:** OPEN-03 (legacy mapping), OPEN-05 (rework/cancel transitions).
- **Target phase:** PHASE 00.5 (documented, unchanged); future human-approved operation (earliest after
  PHASE 01B transitions exist and the owner supplies missing evidence; not part of PHASE 01 scope).
- **Acceptance criteria:** record is unchanged after this phase (verified by checksum/mtime comparison
  at report time); adapter mapping tested on a synthetic fixture identical in shape; recovery procedure
  documented with required inputs and backup/rollback steps.
- **Human decision required:** Yes — confirm mapping (`reviewed+BLOCKER → blocked`, read-only) and decide
  whether/when to recover or close the request.
- **Resolution status:** `HUMAN_DECISION_REQUIRED`

---

## 2. Cross-reference: F-MP findings → PHASE 00 gap findings and debt

| F-MP | Related PHASE 00 findings | Related TD | Design document resolving |
|---|---|---|---|
| F-MP-001 | F-DOC-001 | TD-38 | `V2-MASTER-PLAN-REVISED.md` §4 |
| F-MP-002 | F-SM-002, F-SM-003, F-SM-004 | TD-01, TD-46 | `STATE-MODEL-V2.md`, `WORKFLOW-PROFILES.md` |
| F-MP-003 | F-SM-001..006, F-EVT-001 | TD-01, TD-04, TD-08, TD-21, TD-47 | `STATE-MODEL-V2.md` |
| F-MP-004 | F-ST-001, F-ST-003, F-ST-004 | TD-06, TD-07 | `DATABASE-DESIGN-V2.md` |
| F-MP-005 | F-PAR-001, F-QP-001 | TD-02, TD-11 | `EXECUTION-PARITY-SPEC.md` §7 |
| F-MP-006 | F-EVT-001, F-EVT-002 | TD-08, TD-49 | `STATE-MODEL-V2.md` §8, `EXECUTION-PARITY-SPEC.md` |
| F-MP-007 | F-OPS-002 | TD-32 | `PHASE-01-DETAILED-PLAN.md` 01F |
| F-MP-008 | F-REC-001, F-REC-002 | TD-10, TD-43 | `STATE-MODEL-V2.md` §3, `V2-MASTER-PLAN-REVISED.md` Phase 03 |
| F-MP-009 | F-DUP-001 | TD-05, TD-37 | `V2-MASTER-PLAN-REVISED.md` Phase 04 |
| F-MP-010 | F-HK-001, F-TEST-002 | TD-22, TD-34 | `V2-MASTER-PLAN-REVISED.md` Phase 05 |
| F-MP-011 | F-RT-001, F-RT-003, F-RT-004 | TD-48, TD-50 | `DATABASE-DESIGN-V2.md` §6, `V2-MASTER-PLAN-REVISED.md` Phase 06 |
| F-MP-012 | F-MEM-001..003 | TD-26, TD-27 | `V2-MASTER-PLAN-REVISED.md` Phase 07 |
| F-MP-013 | F-UI-001, F-SEC-002 | — | `DATABASE-DESIGN-V2.md`, `V2-MASTER-PLAN-REVISED.md` Phase 08 |
| F-MP-014 | F-CMP-001..003 | TD-40, TD-41, TD-42 | `V2-MASTER-PLAN-REVISED.md` Phase 09 |
| F-MP-015 | F-OPS-003, F-DOC-001 | TD-44, TD-45 | `V2-MASTER-PLAN-REVISED.md` Phase 10 |
| F-MP-016 | F-SEC-001 | TD-20 | `ARCHITECTURE-DECISIONS-V2.md` §0 |
| F-MP-017 | F-EVT-001 | TD-08, TD-09, TD-49 | `DATABASE-DESIGN-V2.md` §9–§14 |
| F-MP-018 | F-TEST-001, F-TEST-002 | TD-33, TD-34 | `V2-MASTER-PLAN-REVISED.md` §12 |
| F-MP-019 | F-QP-003, F-SM-001 | TD-31 | `STATE-MODEL-V2.md`, `PHASE-01-DETAILED-PLAN.md` 01E |
| F-MP-020 | F-SM-004 | TD-04, TD-47 | `STATE-MODEL-V2.md` §9, `reports/PHASE-00.5-REPORT.md` §7 |

## 3. Summary of what changes in the revised plan

- Path convention fixed (F-MP-001); lifecycle replaced by four-axis model + profiles (F-MP-002/003).
- Persistence redesigned conceptually with explicit concurrency, backup, privacy, and retention rules
  (F-MP-004/017).
- PHASE 01 split into 01A–01F so quality parity (01C/01D/01E) is separated from the full PHASE 05
  engine (F-MP-005) and doctor can omit DB checks (F-MP-007).
- Later phases gain explicit prerequisites: PHASE 03 design gate (F-MP-008), PHASE 04 ownership map
  (F-MP-009), PHASE 05 approvals/test layout/coverage (F-MP-010), PHASE 06 definitions (F-MP-011),
  PHASE 07 extend-don't-rebuild (F-MP-012), PHASE 08 data sources/usage-only default (F-MP-013),
  PHASE 09 reuse/metering policy (F-MP-014), PHASE 10 version marker/benchmark policy (F-MP-015).
- Governance protocol, measurable DoD, rejected-plan rule, and stuck-request handling are explicit
  (F-MP-016/018/019/020).

**No finding was rejected or dropped; 3 require explicit owner decisions before their target phases.**
