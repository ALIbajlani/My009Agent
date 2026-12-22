# V2-MASTER-PLAN-REVISED — MySubAgent 009 V2 (working revision 2.1-proposed)

> **STATUS: PROPOSED — pending human approval. NOT the approved plan.**
> This is the PHASE 00.5 reconciliation of `V2-MASTER-PLAN.md` (v2.0.0). The original file
> `V2-MASTER-PLAN.md` is **preserved unchanged** and remains the historical plan of record until the
> owner explicitly adopts this revision. No application source, tests, hooks, settings, runtime
> configuration, live state, or memory was modified in PHASE 00.5.
>
> Companion design documents (all PROPOSED):
> `ARCHITECTURE-DECISIONS-V2.md` (OPEN-01..06, approval protocol),
> `WORKFLOW-PROFILES.md`, `STATE-MODEL-V2.md`, `EXECUTION-PARITY-SPEC.md`,
> `DATABASE-DESIGN-V2.md`, `MASTER-PLAN-RECONCILIATION.md` (F-MP-001..020),
> `TRACEABILITY-MATRIX.md` (50 findings + 50 debt items), `PHASE-01-DETAILED-PLAN.md` (01A–01F),
> `reports/PHASE-00.5-REPORT.md`.
>
> Evidence base (PHASE 00, reused not re-measured): `PROJECT_CONTEXT.md`, `CURRENT_ARCHITECTURE.md`,
> `SOURCE_INVENTORY.md`, `STATE_MODEL.md`, `TEST_BASELINE.md`, `TECHNICAL_DEBT.md`, `FEATURE_MATRIX.md`,
> `V2-GAP-ANALYSIS.md`, `MASTER-PLAN-VALIDATION.md`, `BASELINE_REPORT.md`, `RECOMMENDED-CHANGES.md`.

---

## 1. Mission (unchanged from original plan)

Turn MySubAgent 009 from a working prototype (control panel + worker + hooks + memory + companion)
into a reliable, recoverable, controlled development agent with:
- one controlled request lifecycle with explicit states and transitions;
- workflow profiles for information, documentation, and engineering work;
- one lifecycle shared by serial and parallel execution strategies;
- versioned plans with acceptance criteria and structured reviews;
- measurable quality gates (baseline in PHASE 01, full engine in PHASE 05);
- persistent, transactional state with migration and export (PHASE 02);
- recovery, pause/resume/cancel (PHASE 03);
- modular core with providers and mock execution (PHASE 04);
- adaptive routing, budget control, and context (PHASE 06);
- extended memory (PHASE 07), command-center dashboard (PHASE 08), companion upgrade (PHASE 09);
- installable, upgradeable, documented release (PHASE 10).

Delivered incrementally, preserving all existing functionality unless a change is explicitly approved.

---

## 2. Golden rules (retained) and approval protocol (new — F-MP-016)

Original golden rules 1–15 remain in force (incremental; preserve existing behavior; `CLAUDE.md` requires
explicit approval; hooks/permissions require explicit approval; no new dependency without justification in
`DECISIONS.md`; no live state/memory change without task requirement and backup; no secrets in reports;
no real model calls in tests unless explicitly approved; phases start only after explicit human approval;
preserve CLI and existing tests; etc. — see `V2-MASTER-PLAN.md` §2).

**Proposed approval protocol** (pending adoption; full text in `ARCHITECTURE-DECISIONS-V2.md` §0):
1. An approval names what it approves: decision IDs (e.g. `APPROVED: ADR-OPEN-01..06`) and/or milestone
   (`APPROVED: PHASE 01A`) and/or exact files + diff intent.
2. Any edit to hooks (`.agent/hooks/`), permission settings (`.claude/settings.json`), or `CLAUDE.md`
   requires a separate, itemized, explicit approval naming the file and the change intent.
3. Outcomes are recorded in `development/DECISIONS.md` with date and ID.
4. No milestone or phase starts without approval (golden rule 10).
5. New dependencies are justified in `DECISIONS.md` before installation (golden rule 5).
6. Docs/design phases cannot grant application changes.

---

## 3. Proposed architecture decisions (all PROPOSED; see `ARCHITECTURE-DECISIONS-V2.md`)

| ID | Decision | Status | Needed by |
|---|---|---|---|
| OPEN-01 / ADR-OPEN-01 | Human-controlled publication: no automatic push/PR/merge. Resolve push-deny drift: recommend Option A (restore `Bash(git push *)` to deny with itemized approval) or Option B (keep settings, update tests/docs). No settings/tests modified now. | PROPOSED | PHASE 01F baseline (ideally before 01A) |
| OPEN-02 / ADR-OPEN-02 | Agent runtime targets supported Node.js LTS, **Node 24 preferred**, with native `node:sqlite`; **agent runtime independent from target project runtime** (legacy SPFx projects keep their own toolchains). Runtime/launcher change happens in PHASE 02 after approval + compatibility verification. | PROPOSED | PHASE 02 |
| OPEN-03 / ADR-OPEN-03 | Non-destructive backward compatibility via `LegacyStateAdapter`: `done → legacy_completed` (never `merged`), `reviewed + BLOCKER → blocked`, `reviewed + OK → reviewed` (subject to existing evidence), `rejected → rejected`, other statuses 1:1, unknown preserved. Live data untouched. | PROPOSED | PHASE 01B |
| OPEN-04 / ADR-OPEN-04 | Workflow profiles (Information, Documentation, Engineering) instead of one forced lifecycle; mapped to existing kinds; existing non-project fast-path preserved; scope change into project code returns to Engineering approval. | PROPOSED | PHASE 01A/01B |
| OPEN-05 / ADR-OPEN-05 | Human-controlled merge; separate execution completion from git integration; four-axis domain model (`workflowStatus`, `executionStatus`, `reviewStatus`, `integrationStatus`); consistency constraints; `merged` requires integration evidence; derived legacy compatibility view (no duplicate source of truth). | PROPOSED | PHASE 01A/01B |
| OPEN-06 / ADR-OPEN-06 | Two execution strategies (serial, parallel), one lifecycle; shared policies; no rewrite of existing parallel modules; guaranteed incrementally in 01C/01D/01E; module extraction stays PHASE 04. | PROPOSED | PHASE 01C |

Other open questions from PHASE 00 remain: OPEN-07 (Phase 04 wrapper policy), OPEN-08 (Phase 05/10 hook
and permission approvals), OPEN-09 (Phase 07 memory key policy), OPEN-10 (model ID verification),
OPEN-11 (companion `subagents` field). New questions raised in PHASE 00.5 (workflow-profile defaults,
backup retention, GPU `NOT MEASURED`, 01D single-build check scope) are listed in
`reports/PHASE-00.5-REPORT.md` §10.

---

## 4. Verified context and canonical paths (F-MP-001)

All paths in this revision and future reports are canonical:

| Concept | Canonical path |
|---|---|
| Control panel server | `.agent/ui/server.js` (127.0.0.1:4317; `AGENT_UI_PORT`) |
| Worker CLI | `.agent/tools/worker.js` |
| Request CLI / library | `.agent/tools/requests.js` |
| Router | `.agent/tools/route.js` |
| Parallel stack | `.agent/tools/task-planner.js`, `task-decomposer.js`, `safe-scheduler.js`, `staged-parallel-integration.js`, `isolated-worktree-manager.js`, `worktree-file-guard.js`, `async-claude-runner.js`, `graph-deps.js` |
| Memory | `.agent/tools/memory.js`, `memory-distiller.js`; runtime files `.agent/memory/` |
| Hooks | `.agent/hooks/*` (5 scripts, 9 registrations in `.claude/settings.json`) |
| Prompts | `.agent/prompts/build-rules.md`, `review-rules.md` |
| Installer | `.agent/tools/install-agent.js` + root `install-agent.bat` |
| Runtime launcher | root `node-agent009.cmd` |
| Live state | `.agent/state/` (`requests.json`, `events.jsonl`, `worker-monitor.jsonl`, `hooks.json`, `reviews/`, `runs/`, ...) |
| Companion | `companion/` (Electron 45.0.0, three 0.186.1, 69 tests) |
| Tests | `.agent/ui/test/` (21 files, 141 cases), `companion/test/run-all.js`, `tests/runner-hardening.test.js`; new tests in `tests/` |
| New core modules | `.agent/core/...` (introduced from PHASE 01A onward) |
| Contracts | `.agent/contracts/...` |

Baseline (PHASE 00, Node v20.18.0): companion 69/0; root hardening PASS (3 checks); agent-UI 138/141
(3 failures = OPEN-01 settings drift); coverage NOT MEASURED; 79 source files / 10,398 lines; 9 live
requests (`done` ×7, `reviewed`+BLOCKER ×1, `rejected` ×1). Runtime: PATH `node` v8.17.0, launcher
v20.18.0, v24.18.0 installed (has `node:sqlite`).

---

## 5. Domain model: four axes + workflow profiles + legacy adapter (replaces master plan §7)

Full definitions: `STATE-MODEL-V2.md`, `WORKFLOW-PROFILES.md`.

**Four authoritative status axes** (legacy `status` is a derived compatibility view, never persisted as a
second source of truth):

| Axis | Values |
|---|---|
| `workflowStatus` | `pending, planning, awaiting_approval, approved, rejected, rework, completed, cancelled, legacy_completed` (imported-only terminal) |
| `executionStatus` | `not_applicable, not_started, queued, running, validating, paused, interrupted, waiting_for_user, built, failed, timed_out, budget_exceeded, cancelled` |
| `reviewStatus` | `not_applicable, not_reviewed, reviewing, passed, blocked, error, stale` |
| `integrationStatus` | `not_applicable, not_integrated, committed, ready_to_merge, merged, unknown_legacy` |

**Workflow profiles** (kind→profile):

| Kind | Default profile | Notes |
|---|---|---|
| `project`, `update` | Engineering (fixed) | mandatory plan approval; execution/review/integration axes active; `merged` human/evidence only |
| `skill`, `mode`, `hook` | Documentation | fast-path preserved; hook/permission edits still need itemized approval; optional plan gate |
| `other` | Information (default) | read-only; can choose Documentation or Engineering explicitly at creation |

Scope-change rule: any request that turns out to require target-project code changes must stop and return
to Engineering approval (new Engineering request or explicit upward reclassification with plan +
approval).

**Consistency constraints CS-01..CS-21** (summary; exact list in `STATE-MODEL-V2.md` §5): profile/axis
compatibility; execution requires approval; approved plan version gate; built requires artifact evidence;
review bound to artifact identity; blocked/error/stale rules; committed requires verified review;
ready-to-merge requires passed review; `merged` requires integration evidence (method, commit SHA,
actor, timestamp, note/ref); completion invariants; rejection forbids execution; legacy read-only;
cancellation order; pause/resume via `queued`; interruption only from active states with evidence; failure
evidence; transition events; optimistic concurrency (`rowVersion`); no silent legacy rewrite.

**`LegacyStateAdapter`** (read-only, pure): `done → legacy_completed` (never merged, never committed);
`reviewed+BLOCKER → blocked`; `reviewed+OK → reviewed` subject to existing evidence;
`reviewed+NONE → reviewed` unverified (`reviewStatus=error`); `rejected → rejected`; remaining live
statuses 1:1; unknown status → `unknown` with warnings and blocked transitions. Compatibility view
(`legacyStatusView`) keeps existing API/UI/tests working; `finishedProjects()` accepts
`legacy_completed` or `workflowStatus=completed` with a folder.

---

## 6. Execution model: two strategies, one lifecycle (ADR-OPEN-06)

Full specification: `EXECUTION-PARITY-SPEC.md`. Both serial (`runOnce`) and parallel (`parallelBuild` +
staged integration) must satisfy the same shared policies, without rewriting the existing parallel
modules:

1. **Approved plan** — one plan-gate helper; approved version + matching content hash (CS-03); parallel
   keeps its required hashed task plan; serial keeps optional DAG/single-build.
2. **Applicable memory** — same `rulesFor`/`rulesBlock` max-5 injection per task/step in both.
3. **Model routing** — same `ROUTE.route` inputs and one-step escalation retry in both; adaptive
   routing/history in PHASE 06.
4. **Execution limits** — one shared source of timeout/retry/concurrency/diff-limit values; budget
   manager in PHASE 06.
5. **Error reporting** — one error contract `{code, message, phase, category?, recoverable, details}`;
   existing console messages and exit codes preserved; failure classification in PHASE 03.
6. **Final output identity** — canonical artifact identity (`commit` or `tree` SHA + branch/base
   metadata); review binds to identity; finish verifies identity in both strategies.
7. **Quality results** — shared adapter in PHASE 01D reusing existing `taskCheck` checks for both
   strategies with enum `PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR` (`SKIPPED !== PASS`); full engine in
   PHASE 05.
8. **Final review** — structured JSON review with validated schema, legacy first-line `VERDICT:` fallback,
   invalid → review `error` (never passed); non-mutating serial review via temp git index; artifacts
   stored beside markdown.
9. **Completion** — finish invariants identical: passed review + matching identity + commit on
   `agent/<id>`; `integrationStatus=committed`, `workflowStatus=completed`; serial returns to base
   branch; no merge/push; `merged` is human-controlled with evidence.
10. **Workspace lifecycle** — the strategy owns cleanup in `finally`: parallel removes task worktrees and
    `agent009/stage-<runId>` staging branch while preserving `agent/<id>`; serial review temp index is
    always removed; cleanup failures are reported, not hidden.

Normalized execution result contract (defined in 01A, produced in 01C) carries execution id, strategy,
plan id, status, identity, tasks, quality, error, timestamps, and workspace cleanup info.

---

## 7. Quality model: two tiers (resolves F-MP-005)

| Tier | Phase | Scope |
|---|---|---|
| Baseline | PHASE 01D | Shared quality adapter reusing existing operator-selected checks (`npm-test`, `node-test`) for both strategies; normalized results `PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR`; repair/escalation parity; no new stages, no profiles, no hook changes |
| Full engine | PHASE 05 (after PHASE 04) | 9 stages (syntax, typecheck, lint, unit, integration, build, requirements/acceptance, AI review, final verdict); project quality profiles (`base`, `spfx`, `nodejs`, `react`, `python`) — distinct from workflow profiles; SPFx rules extracted from `pre-commit-check.js` only with itemized approval (OPEN-08); test pyramid additions under `tests/{unit,integration,e2e,mocks,recovery}` while keeping existing test directories; coverage tool decided in writing (prefer built-in runtime coverage); SPFx fixture project in `tests/fixtures/` |

`SKIPPED` is never treated as `PASS`; requirement/criteria evaluation is recorded honestly.

---

## 8. Persistence model and NFRs (replaces master plan §8)

Full conceptual design: `DATABASE-DESIGN-V2.md`. **No database, DDL, dependency, or migration exists.**

- **Tables (15 active + 2 reserved):** `schema_migrations`, `requests` (four axes + legacy evidence +
  `row_version` + `extra_json`/`legacy_extra_json`), `legacy_records` (immutable raw archive + original
  status + interpretation), `plans` (version, status, content hash, task plan hash, approval info;
  one approved version per request), `plan_acceptance_criteria`, `tasks` (composite PK
  `(request_id, task_id)`), `executions` (strategy, status, artifact identity, error, timestamps),
  `execution_attempts` (phase/model/status/error), `artifacts` (branch/commit/tree/staging/workspace
  references), `quality_results`, `reviews` (artifact_id + verdict + structured JSON + markdown path +
  format), `approvals`, `integration_evidence`, `events` (append-only canonical log), `model_usage`
  (request/execution/attempt/task, phase, model, tokens, nullable cost, duration, origin), reserved
  `execution_leases` and `checkpoints` (PHASE 03).
- **Engine:** pending OPEN-02 — Node 24 LTS preferred with `node:sqlite`; single DB file
  `.agent/state/agent009.db`; logical model is engine-neutral.
- **Legacy compatibility:** existing `requests.json` never rewritten in place; pre-migration backup with
  hashes; immutable `legacy_records.raw_json`; unknown fields preserved verbatim and restored on export;
  adapter mapping as §5; `done` never becomes `merged`/`committed`.
- **Transactions:** short `BEGIN IMMEDIATE` transactions per logical operation (create, transition, plan
  version/approval, execution start, attempt start/finish, task+quality, review record, finish,
  integration evidence, cancellation, legacy import batch); **no transaction across model calls, git
  commands, or process spawns**.
- **Concurrency:** single write boundary via repositories; WAL + `busy_timeout` 5000 ms; optimistic
  `row_version` CAS; one active execution per request (partial unique index); lease ownership reserved
  for PHASE 03; JSON export snapshots are read transactions.
- **Backup/restore/export:** timestamped backups under `.agent/state/backup/`; pre-migration backup kept
  until verification + owner confirmation; rolling snapshots last 10 (proposed); restore procedure;
  deterministic legacy-compatible JSON export; idempotent import with dry-run/field-diff/row-count
  verification; round-trip test required.
- **Privacy/retention/timestamps:** ISO-8601 UTC everywhere in canonical data; event payload cap (proposed
  8 KB, long text via path reference); no secrets in DB/events/exports/docs; request text/diffs/prompts
  local-only and excluded from shared exports/reports; Windows path length warning in doctor; DB
  `integrity_check` in doctor from PHASE 02.
- **Memory boundary:** memory files stay file-based and HMAC-signed with external key (OPEN-09); DB does
  not duplicate them.
- **Version marker:** `.agent/VERSION` added in PHASE 02 (used by PHASE 10 upgrade manager).

---

## 9. Event contract (extends master plan §10)

Full list: `STATE-MODEL-V2.md` §8. Envelope:
`{eventId, schemaVersion, type, requestId, executionId, taskId, timestamp (ISO-8601 UTC), source,
sequence, data}`.

- **Retained §10 types:** `request.created`, `plan.created`, `plan.approved`, `plan.rejected`,
  `execution.started`, `execution.completed`, `execution.failed`, `task.started`, `task.completed`,
  `task.failed`, `review.started`, `review.passed`, `review.blocked`, `memory.lesson.created`,
  `memory.proposal.created`, `memory.decision.approved`, `worker.interrupted`, `budget.warning`,
  `budget.exceeded`.
- **Added:** `request.status.changed` (generic transition event with `{axis, from, to, reason?, actor?,
  source}` — required on every transition), `plan.version.created`, `plan.superseded`, `review.error`,
  `review.stale`, `execution.paused`, `execution.resumed`, `execution.cancelled`,
  `execution.interrupted`, `integration.committed`, `integration.ready_to_merge`, `integration.merged`,
  `memory.rule.evaluated`, `memory.rule.renewed`, `memory.rule.retired`.
- **Migration:** during transition, legacy streams (`events.jsonl` companion schema,
  `worker-monitor.jsonl`) keep being written through adapters so the 69 companion tests pass; canonical
  emission starts in PHASE 04 (dual-write) and companion switches in PHASE 09.
- **Contract tests** in 01A; payload caps/redaction per §8.

---

## 10. Error contract and failure classes

- Standard error object (01A contract, 01C wiring): `{code, message, phase, category, recoverable,
  details}`; `category` reserved in PHASE 01, populated with failure classes (`ENV`, `DEPENDENCY`,
  `TEST`, `IMPLEMENTATION`, `CONTEXT`, `REQUIREMENTS`, `TIMEOUT`) in PHASE 03.
- Existing console output, exit codes 1/2/3, and HTTP `{error}` strings stay compatible; new fields are
  additive.
- Persisted in `executions.error_json`/`request` failure evidence (PHASE 02) and emitted with failure
  events.

---

## 11. Revised roadmap

Each milestone/phase requires its own explicit human approval before implementation. Full milestone
specifications for 01A–01F are in `PHASE-01-DETAILED-PLAN.md`; original phase objectives remain valid
unless amended below.

### PHASE 00 — Baseline and documentation — COMPLETED (2026-12-20)
PHASE 00 report accepted for planning purposes. 19 documents in `development/`, baseline tests executed
(69 companion, root hardening PASS, 138/141 agent-UI), no application changes.

### PHASE 00.5 — Architecture decisions and master plan reconciliation — COMPLETED (this phase, docs only)
Created `ARCHITECTURE-DECISIONS-V2.md`, `WORKFLOW-PROFILES.md`, `STATE-MODEL-V2.md`,
`MASTER-PLAN-RECONCILIATION.md`, `DATABASE-DESIGN-V2.md`, `EXECUTION-PARITY-SPEC.md`,
`TRACEABILITY-MATRIX.md`, `PHASE-01-DETAILED-PLAN.md`, this revised plan, and
`reports/PHASE-00.5-REPORT.md`; updated `DECISIONS.md`, `CURRENT_STATUS.md`, `PROGRESS.md`, `ROADMAP.md`.
No code, tests, hooks, settings, runtime config, live state, memory, dependencies, database, commits,
or worktrees were touched. OPEN-01..06 remain PROPOSED.

### PHASE 01 — Stability and single source of truth — SPLIT into 01A–01F
The former single large PHASE 01 is replaced by six independently approved milestones
(details and acceptance criteria in `PHASE-01-DETAILED-PLAN.md`):

| Milestone | Focus | Key deliverables |
|---|---|---|
| **01A** Architecture Contracts | contracts only, isolated tests | `request.schema.json`, workflow-profile contract, execution-result contract, review-result contract, error contract, event contract, legacy compatibility design, dependency-free contract tests |
| **01B** State Machine | four-axis machine + legacy adapter | transitions, terminal states, failure/interruption edges, `LegacyStateAdapter`, transition validation, consistency constraints CS-01..CS-21, transition events, regression tests |
| **01C** Execution Parity | shared execution guarantees | plan gate (existing fields), memory injection in parallel, routing/escalation parity, limits, error contract wiring, normalized result, artifact identity, finish identity verification, workspace cleanup in `finally`, truthful `parallel-status`, worker-level parallel tests |
| **01D** Quality Baseline | shared quality adapter | reuse existing `taskCheck` checks for both strategies, normalized enum results, `SKIPPED !== PASS`, repair/escalation parity; no full PHASE 05 engine |
| **01E** Plans and Reviews | versioned plans + structured review | plan versions, acceptance criteria, approved-version/hash gate, rejected-plan rules, structured review JSON + legacy fallback, review artifacts + identity binding, review error handling, non-mutating serial review |
| **01F** Doctor and Stabilization | doctor + baseline green | `doctor.js` (runtime/Git/Claude/config/state/legacy diagnostics; DB check `SKIPPED` until PHASE 02), runtime compatibility documentation, regression/integration test completion, docs, zero application-feature scope creep |

Dependencies inside PHASE 01: 01A → 01B → 01C → (01D, 01E in parallel after 01C) → 01F. 01A requires
approval of ADR-OPEN-03/04/05; 01C requires ADR-OPEN-06; 01F requires OPEN-01 resolution for a green
baseline. No SQLite, no core relocation, no new dependencies.

### PHASE 02 — SQLite and persistence (needs 01A–01F; blocked by OPEN-02)
- Engine/runtime decided (OPEN-02: Node 24 LTS preferred + `node:sqlite`); compatibility check of hooks
  and suites on the chosen runtime recorded before launcher change; launcher/README updates approved.
- Schema per `DATABASE-DESIGN-V2.md` (15 tables + 2 reserved); numbered migrations with checksums;
  repositories; migration tool (backup, dry-run, idempotent, row-count verification, immutable
  `legacy_records`, unknown fields preserved); export/import with round-trip tests; WAL +
  `busy_timeout` + `BEGIN IMMEDIATE` + `row_version` CAS; one active execution constraint.
- `.agent/VERSION` marker added; DB integrity check enabled in doctor; JSON store remains as fallback
  until migration verification is signed off; corrupt-JSON refusal semantics preserved.
- Model usage normalized into `model_usage` (ready for PHASE 06/08); `approvals`,
  `integration_evidence`, `artifacts`, `quality_results` populated.
- Acceptance: field-diff fixture preserves every observed field including unknown ones; `done` never
  `merged`; concurrent-writer test; backup/restore test; existing suites green.

### PHASE 03 — Recovery and resume (needs 01 + 02)
- **Mandatory design gate before coding** (resolves F-MP-008): startup scan locus (server start + every
  worker/requests CLI start), lease file/DB fields, heartbeat interval, lease TTL, checkpoint content
  per serial step and per parallel task (git SHAs, completed tasks, usage cursor), recovery policy for
  worktree integration/cherry-pick, failure classes, retry bounds, cancellation semantics, crash
  transitions from `queued/running/validating/paused` to `interrupted`.
- Implements: execution journal/checkpoint manager, lease heartbeat, startup interrupted detection,
  `worker.js` commands `pause`, `resume` (routes `paused → queued → running`), `cancel`, `status`,
  failure classification, bounded retry policy; never auto-retry destructive git steps without policy;
  `execution_leases`/`checkpoints` tables from `DATABASE-DESIGN-V2.md`.
- Preserves `async-claude-runner` timeout/kill behavior (root hardening test) and CLI/exit codes.

### PHASE 04 — Core refactoring (needs 01–03)
- **Mandatory planning gate** (resolves F-MP-009): publish module ownership map (worker, server,
  route, memory, graph-deps, telemetry, hooks, installer → destination/owner phase) + compatibility
  contract (CLI commands/flags/exit codes, `CLAUDE_BIN`, exported helpers, wrappers at old paths).
- Move-first, behavior-neutral refactor: ExecutionEngine + serial/parallel strategies + stages;
  GitService consolidating git calls (hooks documented as exempt); WorkspaceManager wrapping existing
  `isolated-worktree-manager`/`worktree-file-guard`/`staged-parallel-integration`; provider interface,
  Claude provider (preserve `CLAUDE_BIN`), mock provider; event bus/store with canonical envelope and
  dual-write legacy streams; break `worker.js → server.js` require; split server into services keeping
  endpoints/auth identical; consolidated helpers (`ensureDir`, `readJson`, atomic write, fenced-JSON
  parser); `worker-monitor.jsonl` rotation/retention.

### PHASE 05 — Quality gates and profiles (needs 04; OPEN-08 approvals)
- Full 9-stage quality engine with `PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR`; both strategies use it;
  project quality profiles `base/spfx/nodejs/react/python`; SPFx/ES5 rules moved from
  `pre-commit-check.js` to `spfx` profile **only with itemized hook approval**; non-SPFx projects do not
  run SPFx rules; installer profile detection wiring; minimal SPFx fixture in `tests/fixtures/`;
  acceptance criteria evaluation; new engine tests under `tests/{unit,integration,e2e,mocks,recovery}`
  (existing test directories stay); coverage method recorded in `DECISIONS.md` before coding (prefer
  runtime built-in coverage; otherwise justify dependency); regression tests for reject-plan,
  change-after-review, invalid review, parallel integration.

### PHASE 06 — Context, routing, budget (needs 02/04/05 outputs)
- **Definitions required at PHASE 06 planning gate** (resolves F-MP-011): task-type taxonomy, budget
  units (`maxAttempts`, `maxDuration`, `maxModelCalls`, `maxParallel`; cost informational only),
  notification channel (canonical `budget.warning|budget.exceeded` events + panel state; no new hook
  without approval), history retention.
- Implements: context builder using `graph-deps.js` + metadata + recent executions with file/token caps;
  adaptive router wrapper keeping `route.js` API/defaults and `routing.test.js` (23) green; routing
  decision reasons logged (per-step via `model_usage`/events); escalation chain; budget manager; usage
  aggregation from `model_usage`; plan impact analysis section (plan format from 01E); model IDs verified
  in an approved check (OPEN-10).

### PHASE 07 — Memory phase 2 (needs 02/04; OPEN-09)
- **Baseline = existing memory** (`memory.js`, `memory-distiller.js`, 14 tests): HMAC-signed decisions,
  scope match, max-5 injection, FORBIDDEN, 90-day expiry, proposal threshold/limits, computed
  ineffective, revoke/decide, distiller hooks — all preserved, **not rebuilt**.
- Additive only: success memory, lifecycle states (evaluated/renewed/revised/retired), per-rule stats,
  persisted ineffective, search/read APIs, `memory.*` events, counting of ignored unsigned lines,
  migration with signature verification; HMAC key stays external (OPEN-09 option a proposed); DB memory
  metadata only if approved.

### PHASE 08 — Dashboard command center (needs 02/03/04 + 05/06/07 data)
- **Definitions at PHASE 08 planning gate** (resolves F-MP-013): data source per widget; usage dashboard
  with **usage-only default** (tokens/counts/time; cost shown only from `model_usage.cost_usd` or marked
  unavailable — no pricing model unless owner defines one); inspector fields (routing reasons, attempts,
  files); run history comparison; SSE read-only GET authenticated by existing host check + `?k=` session
  cookie; new mutating endpoints under the approval gate; `subagents` decision (OPEN-11).
- Implements: SSE live updates, execution timeline, task graph, diff viewer, agent inspector, run history
  comparison, quality/usage/memory dashboards, plan-version approve/reject UI, pause/resume/cancel
  buttons wired to PHASE 03 commands; existing endpoints/panel/telemetry preserved.

### PHASE 09 — Companion upgrade (needs 04 event store/contract)
- Reuse existing FPS scheduler (12/30/60 + hidden pause): tune constants only after measurement; add
  renderer-level `targetFps` tests — **do not rebuild**.
- Canonical event adapter while keeping legacy readers (`.agent/state/events.jsonl`, `requests.json`);
  map new states (Planning, Reading, Coding, Testing, Reviewing, Debugging, WaitingApproval,
  ParallelWorking, Learning, Recovering) to existing animations/rigs; real-data overlay (task x/y, model,
  tests status, elapsed; no fake percentages); restart restore from event store while keeping live
  tailing; demo-mode resource logging via Electron `app.getAppMetrics()` for RAM/CPU; GPU recorded as
  `NOT MEASURED` unless an optional dependency is explicitly approved; 69 existing tests stay green.

### PHASE 10 — Release and productization (needs all prior; OPEN-08 approvals)
- Upgrade manager `backup → migrate → verify → rollback` using `.agent/VERSION`; installer updates
  (profiles, DB init, doctor, permissions/hooks only with itemized approval); multi-project confirmation
  (per-project state; `AGENT_ROOT` preserved); benchmark suite: categories `routing`, `memory`, `quality`,
  `recovery`, `parallel`, `dashboard` with mock fixtures for CI — **real-model benchmark runs require
  separate explicit approval**; docs reconciliation (`README.md`, `AGENT_GUIDE.md`: push policy per
  OPEN-01, hook table 5 scripts/9 registrations, `.agent/` paths, runtime matrix, doctor); `CLAUDE.md`
  unchanged without explicit approval; `CHANGELOG.md`, `RELEASE_NOTES_V2.md`; retention/redaction policy;
  fresh-install and V1→V2 upgrade tests; mock E2E request→plan→approve→build→review→finish (→ human
  merge marker); V2 tag prepared by human.

### Cross-phase notes
- **Critical path:** OPEN-01/03/04/05 → 01A → 01B → 01C → 01D/01E → 01F → PHASE 02 (OPEN-02) → 03 →
  04 → (05, 06, 07) → 08, 09 → 10.
- Every milestone/phase ends with updated `PROGRESS.md`, report under `development/reports/`, full
  regression run, `git status` review, and explicit human approval for the next step.
- No phase may modify hooks, permission settings, `CLAUDE.md`, live `.agent/state/`, or `.agent/memory/`
  without specific recorded approval and backup.

---

## 12. Definition of Done (measurable — resolves F-MP-018)

| DoD item | Verification command / metric | Target |
|---|---|---|
| Companion suite green | `node companion/test/run-all.js` (Node v20.18.0 or approved runtime) | 69+ passed / 0 failed |
| Agent-UI suite green | run all `.agent/ui/test/*.test.js` via documented loop | 141/141 after OPEN-01 resolution (projected from 138/141 baseline + 3 drift failures) |
| Root hardening | `node tests/runner-hardening.test.js` | PASS |
| Phase 01 contract/state/parity tests | `node tests/contracts/*.test.js`, `tests/unit/*.test.js`, `tests/integration/*.test.js` (or root runner once approved) | all pass; each milestone's acceptance list covered |
| Parallel == serial guarantees | parity integration tests with fake `CLAUDE_BIN` + mock check command | memory, routing/escalation, quality checks, identity/finish invariants, cleanup all asserted |
| Recovery tested (PHASE 03) | fault-injection suite under `tests/recovery/` | crash → interrupted → resume without repeating completed tasks |
| SQLite migration tested (PHASE 02) | fixture migration + field-diff + round-trip export/import tests | zero field loss incl. unknown fields; `done` never `merged` |
| Mock E2E (PHASE 04/10) | mock-provider request→plan→approve→build→review→finish (→ human merge marker) | passes without real model calls |
| Doctor READY (PHASE 01F/02) | `node .agent/tools/doctor.js` | exit 0 READY or actionable list; DB check `SKIPPED` in 01F, enabled in 02 |
| Coverage | decided in PHASE 05; until then `NOT MEASURED` | report produced with chosen method or explicitly not measured |
| Companion FPS idle < active | demo-mode measurement script using Electron `app.getAppMetrics()` | documented measured result; GPU `NOT MEASURED` unless approved |
| Docs match commands/paths | review checklist in PHASE 10 report | README/AGENT_GUIDE consistent with OPEN-01, paths, runtime |
| No secrets/private runtime data in reports | review checklist every report | zero secrets/tokens/keys; no live request text quoted |
| Approvals recorded | `development/DECISIONS.md` entries matching protocol | each phase/milestone and each restricted-file edit approved |

Coverage is not claimed until measured; unmeasurable items are marked `NOT MEASURED` with the reason.

---

## 13. Progress tracking format (updated)

```
Phase 00 Baseline: 100%
Phase 00.5 Architecture Decisions: 100%
Phase 01A Architecture Contracts: 0%
Phase 01B State Machine: 0%
Phase 01C Execution Parity: 0%
Phase 01D Quality Baseline: 0%
Phase 01E Plans and Reviews: 0%
Phase 01F Doctor and Stabilization: 0%
Phase 02 Database: 0%
Phase 03 Recovery: 0%
Phase 04 Core: 0%
Phase 05 Quality: 0%
Phase 06 Intelligence: 0%
Phase 07 Memory: 0%
Phase 08 Dashboard: 0%
Phase 09 Companion: 0%
Phase 10 Release: 0%
Overall V2: 0%
Current: PHASE 00.5 - COMPLETED, awaiting human approval for OPEN decisions and PHASE 01A
```

`PHASE-00-REPORT.md` §14 and `PROGRESS.md` use this format from now on. Overall V2 progress is counted in
unsplit phases 02–10 plus completed milestones 00, 00.5; PHASE 01 contributes six milestone units.

---

## 14. Relationship to the original plan and change log

**Preserved from `V2-MASTER-PLAN.md` unchanged:** mission, golden rules 1–15 (with the new approval
protocol added as an interpretation, not a relaxation), module-based incremental approach, target folder
compatibility (`.agent/core/...` added alongside existing paths), phase order after PHASE 01, existing
feature-preservation principle, §10 envelope shape (extended with concrete fields), §9 result enum, the
Definition of Done intent (made measurable), and all original open questions OPEN-01..11 (OPEN-01..06
now have PROPOSED answers in `ARCHITECTURE-DECISIONS-V2.md`).

**Revised vs original (see `MASTER-PLAN-RECONCILIATION.md` for all 20 dispositions):**
1. Canonical `.agent/` paths (§4) — F-MP-001.
2. §4 lifecycle replaced by four-axis model + workflow profiles + legacy adapter (§5) — F-MP-002/003.
3. §8 replaced by `DATABASE-DESIGN-V2.md` with concurrency, backup, NFRs, unknown-field preservation
   (§8) — F-MP-004/017.
4. PHASE 01 split into 01A–01F; quality baseline vs full engine split (§7, §11) — F-MP-005.
5. §10 event list extended + dual-write migration (§9) — F-MP-006.
6. Doctor DB check deferred to PHASE 02 (§11 01F/02) — F-MP-007.
7. PHASE 03 design gate; PHASE 04 ownership map; PHASE 05 approvals/test layout/coverage; PHASE 06
   definitions; PHASE 07 extend-don't-rebuild; PHASE 08 data sources/usage-only default; PHASE 09
   reuse/metering policy; PHASE 10 version marker/benchmark policy — F-MP-008..015.
8. Approval protocol (§2) — F-MP-016.
9. Measurable DoD (§12) — F-MP-018.
10. Rejected-plan/re-planning rule (§5, 01E) — F-MP-019.
11. Stuck request handling documented separately (report §7) — F-MP-020.

**Version:** 2.1-proposed · **Date:** 2026-12-20 · **Status:** PROPOSED — pending human approval.
