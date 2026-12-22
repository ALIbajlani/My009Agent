# DATABASE-DESIGN-V2 — PHASE 00.5 conceptual persistence design

> **STATUS: PROPOSED — conceptual design only. NOT implemented.**
> **No database was created. No SQLite dependency was installed. No DDL was executed. No live data was
> migrated or modified.** Engine choice is pending owner approval of ADR-OPEN-02 (Node 24 LTS preferred,
> native `node:sqlite`; agent runtime independent from target project runtime).
>
> Inputs: `V2-MASTER-PLAN.md` §8 (preliminary schema), `STATE_MODEL.md`, `V2-GAP-ANALYSIS.md`
> (F-ST-001..005, F-MP-004, F-MP-017), `TECHNICAL_DEBT.md` (TD-06, TD-07, TD-08, TD-09, TD-49,
> TD-31, TD-26), `STATE-MODEL-V2.md`, `ARCHITECTURE-DECISIONS-V2.md` (ADR-OPEN-02/03/05),
> `WORKFLOW-PROFILES.md`.
> This document replaces master plan §8 for implementation planning; `V2-MASTER-PLAN.md` is unchanged.

---

## 1. Purpose, scope, and non-goals

**Purpose** — define a complete conceptual persistence model for the agent's own state data
(requests, plans, tasks, executions, reviews, quality results, events, usage, approvals, integration
evidence) that:
- covers every field and nested structure observed in code and live state (PHASE 00 evidence);
- preserves legacy records and unknown fields non-destructively (ADR-OPEN-03);
- supports the four-axis domain model (`STATE-MODEL-V2.md`) without a second source of truth;
- defines concurrency, transaction, backup, retention, and export rules before PHASE 02 coding.

**Non-goals (PHASE 00.5)** — no schema file, no migration script, no repository code, no dependency
installation, no live-data migration, no memory-table implementation (memory stays file-based with an
external HMAC key; see §11), no recovery tables built now (reserved, §5.16–§5.17).

**Engine assumptions (pending ADR-OPEN-02 approval)** — a single SQLite database file at
`.agent/state/agent009.db` accessed through a repository layer; WAL journal mode; `busy_timeout`;
short `BEGIN IMMEDIATE` write transactions; optimistic `row_version` compare-and-set. If Node 24 +
`node:sqlite` is not approved, the logical model here is engine-neutral (standard SQL); the physical
choice is recorded before PHASE 02.

---

## 2. Design principles

1. **One source of truth.** The four status axes (`workflowStatus`, `executionStatus`, `reviewStatus`,
   `integrationStatus`) are authoritative. No legacy `status` column is maintained as a second truth;
   legacy status is immutable imported evidence and a derived compatibility view (§10).
2. **Non-destructive.** Existing `requests.json` is never rewritten in place. The first migration copies
   into the database after writing a timestamped backup; the original file remains as fallback/export
   until the owner confirms retirement (never automatic).
3. **Preserve the unknown.** Every unknown/extra field from legacy records is kept verbatim (raw archive
   + `legacy_extra_json`) and restored on export.
4. **Evidence over inference.** `merged` is never inferred from legacy `done`; it requires an integration
   evidence record. Reviews bind to an artifact identity (commit/tree SHA).
5. **History is append-only.** State transitions and domain events are recorded in `events`; current
   status lives only on the owning row (requests/executions/plans/reviews). No duplicated status history
   tables.
6. **Write through one boundary.** UI server, CLI, and worker all write through storage repositories;
   direct JSON writes end in PHASE 02 for tables that live in the DB.
7. **Privacy by design.** No secrets in the database or exports; request `text`, diffs, and prompts stay
   local and are excluded from generated documentation/reports.
8. **Small transactions.** No database transaction is held across a model call, a git operation, or
   process spawn.

---

## 3. Inventory of existing data that must be represented

### 3.1 Live request fields (PHASE 00 observation; 9 records)

| Field | Type / shape | Notes |
|---|---|---|
| `id` | string | `req-<stamp>-<rand>`; primary identity |
| `kind` | enum string | `project`, `update`, `hook`, `mode`, `skill`, `other` |
| `name` | string (optional) | user title; may be empty |
| `text` | string | request brief (private; local only) |
| `folder` | string (optional) | absolute target project path |
| `status` | enum string (legacy) | `pending, awaiting_approval, approved, rejected, running, built, reviewed, done, failed` |
| `result` | string | human-readable summary / error / verdict text |
| `createdAt`, `updatedAt`, `decidedAt` | ISO string | timestamps (`decidedAt` only after approval/rejection) |
| `branch`, `baseBranch` | string | `agent/<id>` and base branch |
| `model` | string | last/effective model id |
| `routing` | string | last routing reason (e.g. points text) |
| `verdict` | `OK` / `BLOCKER` / `NONE` (or absent) | legacy review verdict |
| `taskPlanFile` | relative path string | `.agent/plans/<id>.json` |
| `taskPlanFile` hash fields | `taskPlanHash` string | sha256 of task plan |
| `taskPlanStatus` | string | e.g. `draft` |
| `taskCount` | number | number of tasks in task plan |
| `completedTasks` | array of task ids | string[] |
| `usage` | array of objects | `{phase, model, input, output, cacheRead, cacheWrite, costUsd, at}` |
| `reviewedTree` | hex string (code-only/live if reviewed) | serial git tree hash; `''` for parallel |
| `parallelStaged`, `parallelCommit`, `parallelBaseCommit`, `parallelWorkspace` | code-only fields | parallel strategy evidence |
| `taskCheck` | `npm-test` / `node-test` / absent | operator-selected quality check |
| `affectedFiles` | string[] (code-only) | optional file scope |

### 3.2 Existing nested structures

| Structure | Current location | Normalized representation |
|---|---|---|
| `usage[]` (append-only per model call) | request object | `model_usage` rows (one per entry; `import_origin='legacy'` for migrated rows) |
| `completedTasks[]` | request object | `tasks` rows with `status='completed'`, `source='legacy'` |
| Structured plan (markdown file) | target project `PLAN.md` / `UPDATES/<id>.md` | `plans` row (version 1) + file path/hash + acceptance criteria rows; the markdown file stays the content artifact |
| Task plan DAG (JSON) | target project `.agent/plans/<id>.json` + request metadata | `tasks` rows + `plans` linkage via task plan hash |
| Review markdown | `.agent/state/reviews/<id>.md` | `reviews` row + artifact reference; markdown remains on disk |
| Telemetry / events | `.agent/state/events.jsonl`, `worker-monitor.jsonl` | legacy files kept readable; canonical `events` rows from PHASE 04 onward |
| Memory files | `.agent/memory/*` (gitignored runtime) | **stays file-based** (HMAC-signed, external key); optional metadata rows only after OPEN-09 |

### 3.3 Legacy records

- Raw legacy request objects are archived verbatim in `legacy_records.raw_json` (JSON text) at import.
- `legacy_records` is immutable (no UPDATE/DELETE by application code; administrative archive only with
  explicit approval).

---

## 4. Conceptual table catalogue

17 tables: 15 active in the first schema (PHASE 02) + 2 reserved for PHASE 03. Column lists below are
logical/conceptual, not executable DDL.

| Table | Purpose |
|---|---|
| `schema_migrations` | applied migration ids and timestamps |
| `requests` | current request state: identity, kind/profile, four axes, metadata, version |
| `legacy_records` | immutable archive of imported legacy records + interpretation |
| `plans` | versioned plans per request, status + hash + approval info |
| `plan_acceptance_criteria` | acceptance criteria of a plan version with status/evidence |
| `tasks` | DAG tasks per request/plan with composite key and execution evidence |
| `executions` | one build execution attempt-series per request/strategy with artifact identity |
| `execution_attempts` | individual attempts/steps (model calls, retries, repairs) |
| `artifacts` | git artifact references (branch, commit, tree, staging) with identity |
| `quality_results` | normalized quality check results per execution/attempt/task |
| `reviews` | structured review results bound to an artifact identity |
| `approvals` | human approval/rejection decisions with plan version and channel |
| `integration_evidence` | human-controlled merge/commit evidence |
| `events` | canonical append-only event log |
| `model_usage` | token/cost/duration usage rows per phase/model/attempt |
| `execution_leases` (reserved, PHASE 03) | heartbeat/lease ownership of running execution |
| `checkpoints` (reserved, PHASE 03) | recovery checkpoints per step/task |

---

## 5. Table definitions (conceptual)

Notation: **PK** primary key; **FK** foreign key; **UQ** unique; **IDX** index; `?` nullable;
enumerations are enforced with CHECK constraints and validated by the state machine.

### 5.1 `schema_migrations`
| Column | Type | Constraints |
|---|---|---|
| `id` | INTEGER | PK |
| `migration` | TEXT | NOT NULL, UQ (e.g. `001_init`) |
| `applied_at` | TEXT ISO-8601 UTC | NOT NULL |
| `checksum` | TEXT | NOT NULL (migration source hash) |

### 5.2 `requests`
| Column | Type | Constraints / notes |
|---|---|---|
| `id` | TEXT | PK, matches `req-...` format |
| `kind` | TEXT | NOT NULL, CHECK in (`project`,`update`,`hook`,`mode`,`skill`,`other`) |
| `workflow_profile` | TEXT? | CHECK in (`engineering`,`documentation`,`information`); NULL only for legacy rows → derived by adapter |
| `name` | TEXT? | — |
| `text` | TEXT? | NOT NULL for new records; private local data |
| `folder` | TEXT? | absolute path; required by execution guard for engineering |
| `workflow_status` | TEXT | NOT NULL, CHECK in `STATE-MODEL-V2` §2.1 values |
| `execution_status` | TEXT | NOT NULL, CHECK in §2.2 values |
| `review_status` | TEXT | NOT NULL, CHECK in §2.3 values |
| `integration_status` | TEXT | NOT NULL, CHECK in §2.4 values |
| `legacy_status` | TEXT? | original stored status (immutable once imported); NULL for native V2 records |
| `legacy_interpretation` | TEXT? | `LegacyStateAdapter` interpretation (`legacy_completed`,`blocked`,…) |
| `read_only` | INTEGER (0/1) | NOT NULL default 0; 1 for imported legacy records (no outbound transitions) |
| `result_summary` | TEXT? | replaces legacy `result` text summary |
| `model` | TEXT? | last/effective model |
| `routing_reason` | TEXT? | last routing reason (human-readable); structured reasons in events/model_usage |
| `task_check` | TEXT? | legacy operator check selector (`npm-test`,`node-test`) |
| `affected_files_json` | TEXT? | JSON array of file paths |
| `parallel_workspace` | TEXT? | workspace path (legacy/parallel evidence) |
| `row_version` | INTEGER | NOT NULL default 1; optimistic CAS |
| `created_at` | TEXT ISO-8601 UTC | NOT NULL |
| `updated_at` | TEXT ISO-8601 UTC | NOT NULL |
| `decided_at` | TEXT? | last decision time |
| `extra_json` | TEXT? | forward-compatible native extras |
| `legacy_extra_json` | TEXT? | preserved unknown/extra legacy fields (verbatim) |
| `legacy_raw_ref` | TEXT? | FK → `legacy_records.request_id` when imported |

Indexes: `IDX(workflow_status)`, `IDX(execution_status)`, `IDX(integration_status)`,
`IDX(kind, created_at)`, `IDX(folder)`.
Constraint: `CHECK (workflow_profile IS NULL OR workflow_profile IN (...))`; consistency invariants
CS-01..CS-21 are validated by the state machine in the same transaction (DB CHECKs cover enum domains).

### 5.3 `legacy_records`
| Column | Type | Constraints |
|---|---|---|
| `request_id` | TEXT | PK |
| `original_status` | TEXT | NOT NULL |
| `interpretation` | TEXT | NOT NULL (`pending`…`legacy_completed`, `blocked`, `reviewed`, `unknown`) |
| `raw_json` | TEXT | NOT NULL (verbatim original record) |
| `source_file` | TEXT? | e.g. `requests.json` |
| `imported_at` | TEXT ISO-8601 UTC | NOT NULL |
| `import_note` | TEXT? | migration batch id/notes |

No application UPDATE/DELETE. All other legacy fields (known or unknown) are recoverable from
`raw_json`.

### 5.4 `plans`
| Column | Type | Constraints |
|---|---|---|
| `id` | TEXT | PK (e.g. `plan-<requestId>-v<n>`) |
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `version` | INTEGER | NOT NULL, >= 1; UQ(`request_id`,`version`) |
| `status` | TEXT | NOT NULL, CHECK in (`draft`,`awaiting_approval`,`approved`,`rejected`,`superseded`) |
| `content_path` | TEXT | NOT NULL (project-relative plan file path) |
| `content_hash` | TEXT | NOT NULL (sha256 of plan content) |
| `task_plan_file` | TEXT? | task DAG path in project |
| `task_plan_hash` | TEXT? | sha256 of task plan |
| `task_count` | INTEGER? | — |
| `approved_at` | TEXT? | set when status=approved |
| `approved_by` | TEXT? | approval actor/channel reference |
| `created_at` | TEXT | NOT NULL |
| `notes` | TEXT? | rework/replan reason |

Constraint: at most one `approved` plan per request — partial unique index
`UNIQUE(request_id) WHERE status='approved'`. A superseded/rejected plan can never be approved again
(status remains immutable; a new version is required).

### 5.5 `plan_acceptance_criteria`
| Column | Type | Constraints |
|---|---|---|
| `id` | INTEGER | PK |
| `plan_id` | TEXT | NOT NULL, FK → `plans(id)` ON DELETE RESTRICT |
| `criterion_key` | TEXT | NOT NULL (e.g. `AC-1`); UQ(`plan_id`,`criterion_key`) |
| `description` | TEXT | NOT NULL |
| `status` | TEXT | NOT NULL, CHECK in (`pending`,`passed`,`failed`,`not_applicable`) default `pending` |
| `evidence_ref` | TEXT? | path/event/review id |
| `updated_at` | TEXT ISO-8601 UTC | NOT NULL |

### 5.6 `tasks`
| Column | Type | Constraints |
|---|---|---|
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `task_id` | TEXT | NOT NULL; **PK (`request_id`, `task_id`)** — fixes global PK flaw (F-MP-004) |
| `plan_id` | TEXT? | FK → `plans(id)` (version that introduced the task) |
| `title` | TEXT? | task text/summary |
| `status` | TEXT | NOT NULL, CHECK in (`pending`,`running`,`completed`,`failed`,`skipped`) |
| `depends_on_json` | TEXT? | JSON array of task ids |
| `affected_files_json` | TEXT? | JSON array |
| `attempt_no` | INTEGER | NOT NULL default 0 |
| `execution_id` | TEXT? | FK → `executions(id)` |
| `source` | TEXT | NOT NULL default `native`; `legacy` for imported `completedTasks` |
| `updated_at` | TEXT ISO-8601 UTC | NOT NULL |

Index: `IDX(execution_id)`.

### 5.7 `executions`
| Column | Type | Constraints |
|---|---|---|
| `id` | TEXT | PK |
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `plan_id` | TEXT? | FK → `plans(id)` (approved plan version used) |
| `strategy` | TEXT | NOT NULL, CHECK in (`serial`,`parallel`) |
| `status` | TEXT | NOT NULL, CHECK in (`queued`,`running`,`validating`,`paused`,`interrupted`,`waiting_for_user`,`built`,`failed`,`timed_out`,`budget_exceeded`,`cancelled`) |
| `branch` | TEXT? | `agent/<requestId>` |
| `base_branch` | TEXT? | — |
| `base_commit` | TEXT? | sha at execution start |
| `result_artifact_id` | TEXT? | FK → `artifacts(id)` (final identity of this execution) |
| `workspace_ref` | TEXT? | workspace root path/ref |
| `error_code` | TEXT? | error contract code |
| `error_json` | TEXT? | standardized error object |
| `started_at` | TEXT? | — |
| `finished_at` | TEXT? | — |
| `created_at` | TEXT | NOT NULL |

Index: `IDX(request_id, created_at)`, `IDX(status)`.
Constraint: only one active execution per request —
partial unique index `UNIQUE(request_id) WHERE status IN ('queued','running','validating','paused','interrupted','waiting_for_user')`
(queued/paused semantics to be confirmed by PHASE 03; the constraint is documented now, enforced when
execution creation lands).

### 5.8 `execution_attempts`
| Column | Type | Constraints |
|---|---|---|
| `id` | TEXT | PK |
| `execution_id` | TEXT | NOT NULL, FK → `executions(id)` ON DELETE RESTRICT |
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `task_id` | TEXT? | task scope (NULL for request-level phase) |
| `phase` | TEXT | NOT NULL, CHECK in (`build`,`retry`,`repair`,`review`,`distill`,`task-plan`,`validate`) |
| `attempt_no` | INTEGER | NOT NULL, >= 1; UQ(`execution_id`,`task_id`,`phase`,`attempt_no`) |
| `model` | TEXT? | model used |
| `status` | TEXT | NOT NULL, CHECK in (`started`,`succeeded`,`failed`,`error`) |
| `error_code` | TEXT? | error contract code |
| `error_json` | TEXT? | standardized error |
| `started_at` | TEXT | NOT NULL |
| `finished_at` | TEXT? | — |

### 5.9 `artifacts`
| Column | Type | Constraints |
|---|---|---|
| `id` | TEXT | PK |
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `execution_id` | TEXT? | FK → `executions(id)` |
| `kind` | TEXT | NOT NULL, CHECK in (`branch`,`commit`,`tree`,`staging_branch`,`workspace`) |
| `ref_name` | TEXT? | branch/workspace name |
| `sha` | TEXT? | commit/tree SHA |
| `base_branch` | TEXT? | — |
| `base_commit` | TEXT? | — |
| `created_at` | TEXT | NOT NULL |

A review references an `artifact_id`; the canonical identity is the commit/tree SHA recorded here.
(Serial strategy may record a `tree` artifact at review time, then a `commit` artifact at finish that
must match the reviewed tree; parallel records the build `commit` artifact.)

### 5.10 `quality_results`
| Column | Type | Constraints |
|---|---|---|
| `id` | INTEGER | PK |
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `execution_id` | TEXT? | FK → `executions(id)` |
| `attempt_id` | TEXT? | FK → `execution_attempts(id)` |
| `task_id` | TEXT? | — |
| `check_name` | TEXT | NOT NULL (e.g. `taskCheck:npm-test`) |
| `command` | TEXT? | executed command text (no secrets) |
| `status` | TEXT | NOT NULL, CHECK in (`PASS`,`FAIL`,`SKIPPED`,`NOT_APPLICABLE`,`ERROR`) |
| `exit_code` | INTEGER? | — |
| `log_path` | TEXT? | file path |
| `detail_json` | TEXT? | normalized detail (capped) |
| `started_at` | TEXT? | — |
| `finished_at` | TEXT? | — |

Constraint: `SKIPPED` is a distinct value; it is never stored as `PASS`.

### 5.11 `reviews`
| Column | Type | Constraints |
|---|---|---|
| `id` | TEXT | PK |
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `execution_id` | TEXT? | FK → `executions(id)` |
| `artifact_id` | TEXT | NOT NULL, FK → `artifacts(id)` (reviewed identity; fixes §8 gap) |
| `attempt_no` | INTEGER | NOT NULL |
| `verdict` | TEXT | NOT NULL, CHECK in (`OK`,`BLOCKER`,`ERROR`) |
| `summary` | TEXT? | review summary |
| `issues_json` | TEXT? | structured issues array |
| `requirements_json` | TEXT? | structured requirement/acceptance findings |
| `markdown_path` | TEXT? | `.agent/state/reviews/<id>*.md` |
| `structured_json` | TEXT? | full structured review payload |
| `format` | TEXT | NOT NULL, CHECK in (`structured`,`legacy_first_line`) |
| `model` | TEXT? | review model |
| `error_code` | TEXT? | set when verdict=ERROR (invalid/unparseable output) |
| `created_at` | TEXT | NOT NULL |

Constraint: a review with `format='legacy_first_line'` and unparseable output is stored with
`verdict='ERROR'`, never `OK`.

### 5.12 `approvals`
| Column | Type | Constraints |
|---|---|---|
| `id` | TEXT | PK |
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `plan_id` | TEXT? | FK → `plans(id)` (version decided; NULL for non-plan approval actions) |
| `decision` | TEXT | NOT NULL, CHECK in (`approved`,`rejected`) |
| `actor` | TEXT? | channel/actor label (no secret material) |
| `note` | TEXT? | human note |
| `decided_at` | TEXT | NOT NULL |

### 5.13 `integration_evidence`
| Column | Type | Constraints |
|---|---|---|
| `id` | TEXT | PK |
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `branch` | TEXT? | — |
| `commit_sha` | TEXT | NOT NULL (merged artifact SHA) |
| `method` | TEXT | NOT NULL, CHECK in (`manual_merge`,`detected_merge`) |
| `confirmed_by` | TEXT | NOT NULL (human actor/channel) |
| `confirmed_at` | TEXT | NOT NULL |
| `note` | TEXT? | — |
| `evidence_ref` | TEXT? | external ref (PR/commit URL/path) |

Constraint: required before `requests.integration_status='merged'` (CS-11); never auto-derived from
legacy `done`.

### 5.14 `events`
| Column | Type | Constraints |
|---|---|---|
| `id` | INTEGER | PK AUTOINCREMENT (storage sequence) |
| `event_id` | TEXT | NOT NULL, UQ (UUID/ULID) |
| `schema_version` | INTEGER | NOT NULL (e.g. 1) |
| `sequence` | INTEGER | NOT NULL (monotonic within store) |
| `type` | TEXT | NOT NULL (contract catalog from `STATE-MODEL-V2` §8; validated in code) |
| `request_id` | TEXT? | FK → `requests(id)` ON DELETE RESTRICT; indexed |
| `execution_id` | TEXT? | indexed |
| `task_id` | TEXT? | — |
| `source` | TEXT | NOT NULL (`worker`,`server`,`requests-cli`,`memory`,`doctor`,`companion`) |
| `timestamp` | TEXT ISO-8601 UTC | NOT NULL |
| `data_json` | TEXT | NOT NULL default `{}` (payload capped per §14) |

Indexes: `IDX(request_id, sequence)`, `IDX(type, timestamp)`, `IDX(execution_id)`.
Append-only: no UPDATE/DELETE by application code.

### 5.15 `model_usage`
| Column | Type | Constraints |
|---|---|---|
| `id` | INTEGER | PK |
| `request_id` | TEXT | NOT NULL, FK → `requests(id)` ON DELETE RESTRICT |
| `execution_id` | TEXT? | FK → `executions(id)` |
| `attempt_id` | TEXT? | FK → `execution_attempts(id)` |
| `task_id` | TEXT? | — |
| `phase` | TEXT | NOT NULL (e.g. `build`,`task:<id>`,`task-retry:<id>`,`repair`,`parallel:<id>`,`review`,`distill`,`task-plan`) |
| `model` | TEXT? | — |
| `input_tokens` | INTEGER | NOT NULL default 0 |
| `output_tokens` | INTEGER | NOT NULL default 0 |
| `cache_read_tokens` | INTEGER | NOT NULL default 0 |
| `cache_write_tokens` | INTEGER | NOT NULL default 0 |
| `cost_usd` | REAL? | nullable; informational from CLI if reported, never fabricated |
| `duration_ms` | INTEGER? | — |
| `occurred_at` | TEXT ISO-8601 UTC | NOT NULL |
| `import_origin` | TEXT | NOT NULL default `native`; `legacy` for rows migrated from `usage[]` |

Indexes: `IDX(request_id, occurred_at)`, `IDX(model, phase)`.

### 5.16 `execution_leases` — RESERVED (PHASE 03, conceptual only)
| Column | Type | Notes |
|---|---|---|
| `execution_id` | TEXT | PK, FK → `executions(id)` |
| `owner_pid` | INTEGER | — |
| `owner_host` | TEXT? | — |
| `lease_expires_at` | TEXT ISO-8601 UTC | TTL defined in PHASE 03 design gate |
| `heartbeat_at` | TEXT ISO-8601 UTC | — |

Not created in PHASE 02 unless the PHASE 03 design gate pulls it forward.

### 5.17 `checkpoints` — RESERVED (PHASE 03, conceptual only)
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT | PK |
| `execution_id` | TEXT | FK → `executions(id)` |
| `task_id` | TEXT? | — |
| `sequence` | INTEGER | order within execution |
| `state_json` | TEXT | checkpoint content defined in PHASE 03 design gate |
| `created_at` | TEXT ISO-8601 UTC | — |

---

## 6. Relationships

```
requests 1───0..1 legacy_records        (immutable archive)
requests 1───0..n plans 1───0..n plan_acceptance_criteria
requests 1───0..n tasks
requests 1───0..n executions 1───0..n execution_attempts
executions 1───0..n artifacts
requests 1───0..n artifacts
requests 1───0..n quality_results (execution/attempt scoped)
requests 1───0..n reviews ──1 artifact
requests 1───0..n approvals ──0..1 plan
requests 1───0..1 integration_evidence (0..1 active merged evidence; history in events)
requests 1───0..n events
requests 1───0..n model_usage (execution/attempt scoped)
executions 1───0..1 execution_leases (PHASE 03)
executions 1───0..n checkpoints (PHASE 03)
```

- All child rows use `ON DELETE RESTRICT`. Requests are not hard-deleted; cancellation/archive is
  represented by status (`cancelled`) and events. Administrative deletion requires an explicit,
  approved maintenance procedure with backup.
- `tasks.request_id` + `task_id` composite identity scopes tasks to their request.
- `reviews.artifact_id` and `executions.result_artifact_id` make the reviewed artifact and the final
  artifact explicitly comparable in the same database.

---

## 7. Required constraints summary

| # | Constraint | Enforcement |
|---|---|---|
| C-01 | Enum domains for all status/verdict/strategy fields | SQL CHECK + state machine validation |
| C-02 | Four-axis invariants CS-01..CS-21 (`STATE-MODEL-V2` §5) | State machine inside transaction; never auto-fixed |
| C-03 | `plans`: one approved version per request; rejected/superseded immutable | partial UQ index + state machine |
| C-04 | `plans.content_hash` must match file content at execution start (plan gate CS-03) | application check before `executions` row/transition |
| C-05 | `reviews.artifact_id` must equal the execution's current artifact (CS-05/06) | application check in same transaction as review status update |
| C-06 | `integration_evidence` required for `merged` (CS-11) | state machine transaction |
| C-07 | One active execution per request | partial UQ index on `executions` |
| C-08 | `events.event_id` unique; `events` append-only | UQ + repository API without update/delete |
| C-09 | `tasks` composite PK `(request_id, task_id)` | SQL PK |
| C-10 | `model_usage` non-negative counts; nullable cost | CHECK + app validation |
| C-11 | Legacy rows read-only: `read_only=1` blocks outbound state transitions | state machine guard + adapter output |
| C-12 | Unknown legacy values never break load | adapter warnings; no DB CHECK failure on import (import goes through archive + safe defaults) |
| C-13 | Timestamps ISO-8601 UTC strings | application; contract tests |
| C-14 | `SKIPPED` ≠ `PASS` in `quality_results` | enum CHECK + aggregation logic |

---

## 8. Transaction boundaries

Each bullet is one logical transaction (single `BEGIN IMMEDIATE … COMMIT`), short and without external
process/network/model calls inside.

1. **Create request** — insert `requests` (+ `events` row `request.created` / `request.status.changed`).
2. **Request transition** — read axes + `row_version`; validate state machine + CS; update axes,
   `row_version=row_version+1`, `updated_at`; insert `request.status.changed` event (+ domain event if
   applicable). Compare-and-set: `UPDATE … WHERE id=? AND row_version=?`; 0 rows → conflict error, no
   partial write.
3. **Plan version creation / submission** — insert `plans` + criteria; mark previous awaiting plan
   `superseded` if applicable; update request workflow axis; insert events (`plan.version.created`,
   `request.status.changed`). Approval/rejection: update `plans.status` + `requests.decided_at`/axis;
   insert `approvals` + events (`plan.approved`/`plan.rejected`/`request.status.changed`) atomically.
4. **Execution start** — verify approved plan gate; insert `executions` (+ `execution_attempts` rows as
   steps begin in separate small transactions); transition `execution_status`; insert `execution.started`
   + transition event. Lease insert (PHASE 03) joins this transaction.
5. **Attempt start / finish** — insert `execution_attempts` row before the model call (short
   transaction), then a second short transaction updates status/ends + inserts `model_usage` row(s)
   + emits events. The model call itself runs **outside** any transaction.
6. **Task completion / quality result** — update `tasks` row, insert `quality_results` rows, insert
   events; single transaction per task.
7. **Review recording** — insert `artifacts` (reviewed identity), insert `reviews`, update
   `review_status` + `row_version`, insert `review.*` + `request.status.changed` events — one
   transaction; failure to validate review output stores `verdict='ERROR'` in the same pattern.
8. **Finish / completion** — verify review identity = final artifact; insert final `artifacts` row if
   needed (serial commit), update `integration_status` to `committed`, `workflow_status` to `completed`,
   update `executions` finished fields, insert event(s) — one transaction. External git commit happens
   before this transaction; the transaction records the verified result.
9. **Integration evidence / merged** — insert `integration_evidence`, update `integration_status='merged'`
   + `row_version`, insert events — one transaction; human-confirmed only.
10. **Cancellation** — transition execution axis then workflow axis in one transaction with events
    (order per CS-15).
11. **Delete request (if ever allowed)** — PHASE 01B restricts deletion to non-active states with an
    audit event; in DB, administrative deletion is a documented maintenance transaction with backup, not
    a normal API transaction.
12. **Legacy import** — batch transaction per migration chunk: insert `legacy_records`, `requests`,
    normalized `plans`/`tasks`/`reviews`/`model_usage` rows + `events` (`request.created` with
    `source='migration'`); verify counts before commit; rollback entire batch on mismatch.

---

## 9. Concurrent writer coordination

- **Writers today:** control-panel server process, `worker.js` process, `requests.js` CLI (all JSON
  read-modify-write today → lost-update risk, TD-06).
- **Proposed DB policy:**
  - All state writes go through the repository layer; no module opens the DB file directly.
  - WAL mode + `busy_timeout` (proposed 5000 ms); every write transaction begins with
    `BEGIN IMMEDIATE` so writers serialize at the database without long blocking.
  - Optimistic concurrency: every mutating write includes `row_version` in its WHERE clause; conflicts
    return a standard `CONFLICT` error and the caller re-reads and retries only idempotent operations.
  - Never hold a transaction open across model calls, git subprocesses, file checks, or HTTP requests.
  - Long-running work (worker) claims ownership via `execution_leases` (PHASE 03) and its updates check
    lease ownership; readers (UI, CLI status, companion legacy files) are read-only queries.
  - JSON export is a point-in-time snapshot read; it never races with writes inside a read transaction.
  - Interim (PHASE 01B, before SQLite): transition helpers write `requests.json` through a single
    guarded path with a lock file and atomic rename; the derived views keep API behavior unchanged.

---

## 10. Legacy data compatibility

- **Import rule:** run `LegacyStateAdapter` (`STATE-MODEL-V2.md` §6) per record. Never mutate the input.
  - `done` → `workflow_status='legacy_completed'`, `integration_status='unknown_legacy'`,
    `read_only=1`, `legacy_status='done'`; `execution/review` axes derived from available evidence
    (branch/usage/verdict/`reviewedTree`/`parallelCommit`) or `not_started`/`not_reviewed`.
    **Never `merged` or `committed`.**
  - `reviewed` + verdict `BLOCKER` → `workflow_status='approved'`, `execution_status='built'`,
    `review_status='blocked'`, `integration_status='not_integrated'`; interpretation `blocked`.
  - `reviewed` + verdict `OK` → `review_status='passed'`, interpretation `reviewed`, evidence fields
    preserved (`reviewedTree`/`parallelCommit` recorded as artifact rows where valid).
  - `reviewed` + verdict `NONE`/missing → `review_status='error'`, interpretation `reviewed`
    (unverified).
  - `rejected` → `workflow_status='rejected'`, interpretation `rejected`.
  - `pending`, `awaiting_approval`, `approved`, `running`, `built`, `failed` → same names per adapter
    table; `read_only=1` for all imported records (no outbound transitions without explicit human
    re-opening procedure).
  - Unknown status → `legacy_interpretation='unknown'`, safe axes defaults, warning + doctor diagnostic;
    never crash import.
- **Original stored status** is always preserved in `requests.legacy_status` and
  `legacy_records.original_status`/`raw_json`.
- **Original `requests.json`** stays untouched on disk; migration writes a backup copy first and never
  overwrites the source in place.
- **Compatibility view:** API/UI responses expose the derived legacy-compatible `status`
  (`STATE-MODEL-V2.md` §7) so existing clients/tests do not break; the view is computed, not stored.
- **`finishedProjects()`** recognizes `legacy_completed` or `workflow_status='completed'` with a folder.

---

## 11. Memory data (boundary decision)

- Memory files (`.agent/memory/*`, HMAC-signed, key at `~/.agent009/memory.key`) **remain the source of
  truth** for rules/lessons/decisions in V2 baseline. The database does not duplicate them.
- OPEN-09 (pending) decides whether per-rule stats/lifecycle metadata move into the DB in PHASE 07;
  if so, memory records keep HMAC signatures and the key stays external to the repository and database.
- No memory data is written or migrated in PHASE 00.5/01/02 unless explicitly approved.

---

## 12. Backup and restoration requirements

- **Before migration:** copy `.agent/state/requests.json` and existing `events.jsonl` /
  `worker-monitor.jsonl` / `reviews/` / `runs/` to `.agent/state/backup/<UTC-timestamp>/`; record
  file sizes and SHA-256 hashes in a manifest; verify copy matches source before starting migration.
- **When DB exists:** use SQLite online backup/`VACUUM INTO` for consistent snapshots (safe with WAL);
  never copy the DB file alone while writers are active without checkpointing.
- **Retention (proposed, pending owner confirmation):**
  - pre-migration backup: kept until post-migration verification passes and the owner confirms deletion
    (never auto-deleted);
  - rolling operational snapshots: keep the last 10 (configurable), taken before migrations and before
    any approved bulk/live operation;
  - backup location: `.agent/state/backup/` (gitignored);
  - events retention: kept in DB; long-term pruning policy defined after PHASE 04 (not auto-deleted
    without an approved retention setting).
- **Restore procedure:** stop writers → restore DB snapshot (or restore `requests.json` and run with a
  JSON fallback flag) → verify `PRAGMA integrity_check` and row counts → restart. Doctor must report
  backup age and last restore availability (read-only checks).
- **Rollback from PHASE 02:** JSON remains exportable; a feature flag keeps JSON as the active store
  until migration verification is signed off.

---

## 13. Import and export requirements

- **Export (JSON):**
  - deterministic ordering (requests by `created_at`, stable key order);
  - legacy-compatible request objects with derived `status` plus optional `axes` object; arrays
    (`usage`, `completedTasks`) reconstructed from `model_usage`/`tasks`;
  - unknown legacy fields restored from `legacy_extra_json`/`legacy_records.raw_json`;
  - no secrets or signing keys; request `text` included only in full local backup export (default
    exports for reports omit private fields);
  - export never mutates the DB.
- **Import:**
  - accepts legacy `requests.json` arrays (with or without axes/profile) and V2 exports;
  - dry-run mode validates and reports field diffs, unknown fields, unreadable records, and counts;
  - idempotent by `request.id` (existing id + different content → conflict report, requires explicit
    `--replace` approval; default skip);
  - wrapping batch transaction with row-count verification; abort on mismatch;
  - unknown fields always preserved into `legacy_extra_json`/`legacy_records`.
- **Round-trip requirement:** export → fresh import → export must be structurally identical for known
  and unknown fields (fixture test in PHASE 02).

---

## 14. Non-functional requirements (resolves F-MP-017 partly)

| Area | Proposed rule |
|---|---|
| Concurrency | Single writer via `BEGIN IMMEDIATE`; WAL + `busy_timeout` 5000 ms; optimistic `row_version` CAS; no transaction across model calls/git/spawn. |
| Timestamps | ISO-8601 UTC (`new Date().toISOString()`) in DB, canonical events, exports. Legacy ms-epoch events stay readable; conversion happens only at event-adapter read (`events.jsonl` untouched). |
| Privacy / redaction | No secrets, tokens, cookies, keys in DB/events/exports/docs. Event `data_json` payload capped (proposed 8 KB per event, long text referenced by `log_path`/`artifact_path`), matching the existing 500-char monitor detail cap for summaries. Request `text`, diffs, and model stdout are private local data — never quoted in generated docs/reports; exports for sharing exclude them by default. |
| Paths (Windows) | Store repository-relative paths where possible; workspace/worktree roots kept short under `.agent/state/parallel-workspaces/<id>`; doctor warns when a computed path exceeds 240 characters; path validation (existing realpath containment pattern) retained. |
| Backup retention | Proposed in §12; needs owner confirmation. |
| Logs / event growth | `worker-monitor.jsonl` gains rotation policy (PHASE 04) or is replaced by append-only `events` with a retention setting; `events.jsonl` keeps its existing 512KB→128KB rotation until PHASE 09. |
| Integrity | Doctor runs read-only checks: JSON parse, schema version, `PRAGMA integrity_check`, legacy adapter warnings (PHASE 02+). |
| Database size | Text payloads capped; large outputs stay on disk under `.agent/state/runs/` and are referenced by path. |

---

## 15. What PHASE 00.5 explicitly did NOT do

- Did not create `.agent/state/agent009.db` or any SQLite file.
- Did not install `node:sqlite` wrappers, `better-sqlite3`, or any dependency; did not change
  `node-agent009.cmd` or runtime configuration.
- Did not write migration/DDL code or repositories.
- Did not migrate, rewrite, or back up live `.agent/state/requests.json` (read-only inspection only).
- Did not modify the stuck request `req-mvmdigak-gm`, worktrees, or branches.

## 16. Acceptance criteria for PHASE 02 (later, not started)

1. Owner approves ADR-OPEN-02 (runtime/engine) and ADR-OPEN-03 (legacy mapping).
2. Fresh install creates the schema via numbered migrations; `schema_migrations` records checksums.
3. Fixture migration from sanitized live-shaped JSON (all 9 status cases, unknown fields, nested `usage`)
   preserves every field; field-diff test passes; unknown fields round-trip through export/import.
4. `done` never becomes `merged` or `committed`; `reviewed+BLOCKER` becomes `blocked`; stuck-record
   fixture maps read-only.
5. Concurrency test (simulated panel + worker writers) shows no lost updates.
6. Backup written before migration (manifest + hashes); restore test passes; export accepted by
   existing JSON readers.
7. Corrupt input still refuses overwrite (preserve `readRequests` throwing semantics).
8. Existing suites (after OPEN-01 resolution) stay green; `worker-monitor`/companion files untouched.
9. Doctor reports DB check enabled + `integrity_check` result.
