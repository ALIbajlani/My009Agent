# PHASE 00.5 REPORT — Architecture Decisions and Master Plan Reconciliation

**Date:** 2026-12-20
**Phase:** PHASE 00.5 (intermediate phase after PHASE 00)
**Mode:** DOCUMENTATION AND DESIGN ONLY — no application source, tests, hooks, settings, runtime
configuration, live state, memory, dependencies, database, worktrees, branches, commits, merges, or
pushes were changed.
**Status:** COMPLETED — all outputs are **PROPOSED** pending final human approval.
**PHASE 01 implementation:** NOT STARTED (01A–01F await separate approvals).
**Original plan of record:** `V2-MASTER-PLAN.md` — preserved unchanged.
**Working revision (PROPOSED):** `V2-MASTER-PLAN-REVISED.md` (2.1-proposed).

---

## 1. Summary of architecture decisions (all PROPOSED)

Full ADR records (context, rationale, impact, acceptance criteria, owner question):
`ARCHITECTURE-DECISIONS-V2.md`. None is approved or applied.

| ID | Proposed decision | Design documents |
|---|---|---|
| ADR-OPEN-01 | **Human-controlled publication.** Automatic publication to remote repositories (push, PR, remote merge) is not part of the target agent workflow. Execution ends at a verified local artifact; publication and merge are human actions. Resolves the push-deny drift: recommend Option A (restore `Bash(git push *)` to `.claude/settings.json` deny, with separate itemized approval), or Option B (keep settings, update 3 test assertions and README/AGENT_GUIDE). No settings/tests changed now. | `ARCHITECTURE-DECISIONS-V2.md`; `V2-MASTER-PLAN-REVISED.md` §3; `PHASE-01-DETAILED-PLAN.md` 01F |
| ADR-OPEN-02 | **Supported Node.js LTS agent runtime (Node 24 preferred) with native `node:sqlite`.** Agent runtime independent from target project runtime, especially legacy SPFx projects (target projects keep their own toolchains). Hooks/tests compatibility verified before any launcher change; runtime/launcher upgrade deferred to PHASE 02 after approval. No upgrade or install now. | `ARCHITECTURE-DECISIONS-V2.md`; `DATABASE-DESIGN-V2.md` §1; `PHASE-01-DETAILED-PLAN.md` 01F |
| ADR-OPEN-03 | **Non-destructive backward compatibility via `LegacyStateAdapter`** (pure, read-only): `done → legacy_completed` (never merged/committed), `reviewed + BLOCKER → blocked`, `reviewed + OK → reviewed` (subject to existing evidence), `reviewed + NONE/missing → reviewed` unverified (`reviewStatus=error`), `rejected → rejected`, other statuses 1:1, unknown preserved with warnings. Live data untouched. | `STATE-MODEL-V2.md` §6; `ARCHITECTURE-DECISIONS-V2.md`; `PHASE-01-DETAILED-PLAN.md` 01B |
| ADR-OPEN-04 | **Workflow profiles** instead of one forced engineering lifecycle: Information (read-only), Documentation (artifacts/config; keeps existing non-project fast-path), Engineering (`project`/`update`; mandatory plan approval, execution/review/integration). Mapping: `project`/`update` → Engineering; `skill`/`mode`/`hook` → Documentation; `other` → Information by default. Scope change requiring target-project modifications must return to the Engineering approval workflow. Preserves existing user-approved behavior. | `WORKFLOW-PROFILES.md`; `ARCHITECTURE-DECISIONS-V2.md` |
| ADR-OPEN-05 | **Human-controlled merge; execution completion separated from Git integration.** Four authoritative axes: `workflowStatus`, `executionStatus`, `reviewStatus`, `integrationStatus` with consistency constraints CS-01..CS-21; no redundant source of truth (derived `legacyStatusView` compatibility view only); `merged` requires integration evidence (method, commit SHA, actor, time, note/ref) or documented human confirmation; no automatic producer. | `STATE-MODEL-V2.md` §2–§7; `ARCHITECTURE-DECISIONS-V2.md`; `DATABASE-DESIGN-V2.md` |
| ADR-OPEN-06 | **Two execution strategies (serial, parallel), one lifecycle.** Keep existing serial and parallel implementation components; do not rewrite `task-planner`, `task-decomposer`, `safe-scheduler`, `staged-parallel-integration`, `isolated-worktree-manager`, `worktree-file-guard`, `async-claude-runner`. Shared policies: approved plan, applicable memory, model routing, execution limits, error reporting, final output identity, quality results, final review, completion, workspace lifecycle. Implemented incrementally in 01C/01D/01E; extraction stays PHASE 04. | `EXECUTION-PARITY-SPEC.md`; `ARCHITECTURE-DECISIONS-V2.md` |

Also proposed: an **approval protocol** (`ARCHITECTURE-DECISIONS-V2.md` §0, resolves F-MP-016) — approvals
name decision IDs / milestone / files; hooks, `.claude/settings.json`, and `CLAUDE.md` edits require
separate itemized approval; outcomes recorded in `DECISIONS.md` (recorded as D-009, PROPOSED).

Other design outputs: `MASTER-PLAN-RECONCILIATION.md` (F-MP-001..020), `DATABASE-DESIGN-V2.md`
(persistence), `TRACEABILITY-MATRIX.md` (findings/debt), `PHASE-01-DETAILED-PLAN.md` (01A–01F),
`V2-MASTER-PLAN-REVISED.md` (roadmap revision).

---

## 2. Status of OPEN-01 through OPEN-06 (all PROPOSED — not approved, not applied)

| ID | Status | Required owner decision (exact question) | Recommendation | Needed by | Effect if unapproved |
|---|---|---|---|---|---|
| OPEN-01 / ADR-OPEN-01 | **PROPOSED** | Accept human-controlled publication; choose Option A (restore `Bash(git push *)` deny via separate itemized settings approval) or Option B (keep settings, update 3 test assertions + README/AGENT_GUIDE)? | Option A (matches worker comment and docs); Option B acceptable if tests/docs updated in one approved change set | Before PHASE 01F green baseline (ideally before 01A) | 3 agent-UI tests remain failing (138/141); docs contradict settings |
| OPEN-02 / ADR-OPEN-02 | **PROPOSED** | Approve Node 24 LTS preferred agent runtime with native `node:sqlite`, agent runtime independent from target project runtime; schedule runtime/launcher change in PHASE 02 after compatibility check? | Approve as proposed; run compatibility verification (hooks/tests/companion on v24.18.0) before changing `node-agent009.cmd` | Before PHASE 02 | Storage engine/runtime undecided; PHASE 02 blocked |
| OPEN-03 / ADR-OPEN-03 | **PROPOSED** | Approve read-only `LegacyStateAdapter` and interpretation table (`done → legacy_completed` never merged; `reviewed+BLOCKER → blocked`; `reviewed+OK → reviewed` subject to evidence; `rejected → rejected`; live data untouched)? | Approve as proposed | Before PHASE 01B implementation | State machine cannot safely accept legacy records |
| OPEN-04 / ADR-OPEN-04 | **PROPOSED** | Approve Information / Documentation / Engineering profiles, kind→profile mapping, scope-change rule, preservation of non-project fast-path? | Approve as proposed; `other` defaults to Information (open sub-question in §10) | Before PHASE 01A/01B | Request schema/profile rules undecided |
| OPEN-05 / ADR-OPEN-05 | **PROPOSED** | Approve human-controlled merge, four-axis domain model with constraints, derived legacy compatibility view, and evidence requirement for `merged`? | Approve as proposed | Before PHASE 01A/01B | Domain model and state persistence undecided |
| OPEN-06 / ADR-OPEN-06 | **PROPOSED** | Approve "two strategies, one lifecycle" with shared parity policies in 01C/01D/01E, preserving existing parallel modules and CLI flags? | Approve as proposed | Before PHASE 01C | Execution parity scope undecided |

Other open questions carried forward unchanged: OPEN-07 (PHASE 04 wrapper policy), OPEN-08 (PHASE 05/10
hook and permission approvals), OPEN-09 (PHASE 07 memory key policy), OPEN-10 (model ID verification),
OPEN-11 (PHASE 08 `subagents` field). New PHASE 00.5 questions are in §10 below.

**No decision was applied.** No permissions, hooks, settings, tests, or docs outside `development/`
were modified.

---

## 3. Resolution coverage of all 20 master plan findings (F-MP-001 .. F-MP-020)

Every finding has an explicit disposition and the full 10-field record (Finding ID, Original
requirement, Actual implementation, Conflict or missing requirement, Proposed resolution, Dependencies,
Target phase, Acceptance criteria, Human decision required, Resolution status) in
`MASTER-PLAN-RECONCILIATION.md`. No finding was silently discarded; nothing is DEFER or REJECT.

| Disposition | Count | Findings |
|---|---|---|
| ACCEPT | 8 | F-MP-001, 002, 006, 007, 008, 009, 018, 019 |
| REVISE | 9 | F-MP-003, 004, 005, 011, 012, 013, 014, 015, 017 |
| DEFER | 0 | — |
| REJECT | 0 | — |
| HUMAN_DECISION_REQUIRED | 3 | F-MP-010, 016, 020 |
| **Total** | **20 / 20** | 100% have a disposition |

| ID | Short title | Disposition | Target phase | Human decision |
|---|---|---|---|---|
| F-MP-001 | Plan paths omit `.agent/` prefix | ACCEPT | 00.5 (corrected in docs) / all later | No (canonical path glossary in revised plan §4) |
| F-MP-002 | Master plan §4 lifecycle incomplete | ACCEPT | 00.5 design; 01A/01B | Indirect (OPEN-03/04/05) |
| F-MP-003 | §7 state machine gaps | REVISE | 00.5 design; 01A/01B | Yes — OPEN-03/04/05 |
| F-MP-004 | §8 schema incomplete; concurrency | REVISE | 00.5 design; PHASE 02 | Yes — OPEN-02 + backup retention defaults |
| F-MP-005 | Phase 01 quality before Phase 05 engine | REVISE | 01C/01D baseline; PHASE 05 full engine | Yes — OPEN-06 |
| F-MP-006 | Missing event types; companion migration | ACCEPT | 01A contract; PHASE 04 store; PHASE 09 companion | No |
| F-MP-007 | Doctor checks DB before Phase 02 | ACCEPT | 01F (DB check `SKIPPED` until PHASE 02) | No |
| F-MP-008 | Phase 03 recovery mechanisms undefined | ACCEPT | 00.5 state edges; PHASE 03 design gate | No |
| F-MP-009 | Phase 04 ownership/refactor gaps | ACCEPT | PHASE 04 planning | Yes — OPEN-07 |
| F-MP-010 | Phase 05 approvals/tests/coverage | HUMAN_DECISION_REQUIRED | PHASE 05 / PHASE 10 | Yes — OPEN-08 + coverage method |
| F-MP-011 | Phase 06 depends on unbuilt schema/definitions | REVISE | 00.5 schema; PHASE 02/06 | No (technical defaults proposed) |
| F-MP-012 | Phase 07 understates existing memory | REVISE | PHASE 07 (extend, not rebuild) | Yes — OPEN-09 |
| F-MP-013 | Phase 08 dependencies undefined | REVISE | PHASE 08 planning | Yes — OPEN-11 + cost model (usage-only default proposed) |
| F-MP-014 | Phase 09 pre-implemented + unmeasurable resources | REVISE | PHASE 09 (reuse FPS scheduler; GPU `NOT MEASURED` proposed) | Yes — GPU measurement policy |
| F-MP-015 | Phase 10 upgrade/benchmark/approval gaps | REVISE | PHASE 02 (`.agent/VERSION` marker); PHASE 10 | Yes — OPEN-08 + real-model benchmark approval |
| F-MP-016 | Approval protocol missing | HUMAN_DECISION_REQUIRED | 00.5 proposal; all phases | Yes — adopt proposed protocol |
| F-MP-017 | NFRs missing | REVISE | 00.5 (`DATABASE-DESIGN-V2.md` §14); 01A/02/04 | Yes — retention/redaction defaults |
| F-MP-018 | DoD not measurable | ACCEPT | 00.5 revised plan §12 DoD table; every phase | No |
| F-MP-019 | Rejected plan / re-planning rule | ACCEPT | 01A/01B/01E; PHASE 02 | No (policy aligned with master plan; approval part of 01E) |
| F-MP-020 | Live anomalies (stuck `reviewed`/BLOCKER) | HUMAN_DECISION_REQUIRED | 00.5 documented; future human-approved action (§7) | Yes — OPEN-03 + recovery decision |

Full per-finding text, acceptance criteria, dependencies, and proposed resolutions:
`MASTER-PLAN-RECONCILIATION.md` §1; cross-reference to PHASE 00 findings/TD: §2; summary of changes:
§3.

---

## 4. Technical debt traceability results

Source: `TRACEABILITY-MATRIX.md`.

- **Coverage:** 50/50 PHASE 00 findings (`V2-GAP-ANALYSIS.md`) and 50/50 technical debt entries
  (`TECHNICAL-DEBT.md`, TD-01..TD-50) have a row with Finding ID, related TD ID, priority, target
  milestone, dependencies, expected outcome, verification method, and status.
- **F-QP-004** appears only inline in F-RV-004; listed for completeness, **not** counted and **not** a
  separate task.
- **Consolidation:** overlapping finding/TD pairs are merged into **15 work items (WI-01..WI-15)** and
  counted once; overlaps are listed explicitly (e.g., F-MEM-003 ↔ TD-02, F-RV-001+F-RV-004 ↔ TD-12,
  F-ST-002 ↔ TD-18/TD-19 ↔ F-OPS-001, F-TEST-001 ↔ TD-35/TD-36).
- **Avoid rebuilding:** existing working subsystems (memory, companion FPS tiers, parallel engine
  modules, installer copy/merge, corrupt-JSON refusal) are marked reuse/extend, not rebuild; accepted
  intentional debt (`TECHNICAL_DEBT.md` §3) is excluded.
- **F-MP-001..020** are tracked separately in `MASTER-PLAN-RECONCILIATION.md` and not re-counted.

### Findings by primary milestone (50)

| Milestone | Count | Findings |
|---|---|---|
| 01A | 2 | F-QP-002, F-EVT-001 |
| 01B | 7 | F-SM-001..F-SM-006, F-ST-003 |
| 01C | 6 | F-PAR-001..F-PAR-004, F-RV-002, F-MEM-003 |
| 01D | 1 | F-QP-001 |
| 01E | 4 | F-RV-001, F-RV-003, F-RV-004, F-QP-003 |
| 01F | 8 | F-OPS-001, F-OPS-002, F-OPS-004, F-RT-004, F-SEC-001, F-TEST-001, F-TEST-002, F-DOC-001 |
| PHASE 02 | 3 | F-ST-001, F-ST-002, F-ST-004 |
| PHASE 03 | 2 | F-REC-001, F-REC-002 |
| PHASE 04 | 3 | F-EVT-002, F-ST-005, F-DUP-001 |
| PHASE 05 | 3 | F-HK-001..F-HK-003 |
| PHASE 06 | 3 | F-RT-001..F-RT-003 |
| PHASE 07 | 2 | F-MEM-001, F-MEM-002 |
| PHASE 08 | 2 | F-UI-001, F-SEC-002 |
| PHASE 09 | 3 | F-CMP-001..F-CMP-003 |
| PHASE 10 | 1 | F-OPS-003 |
| **Total** | **50** | |

### Technical debt by primary milestone (50)

| Milestone | Count | TD IDs |
|---|---|---|
| 00.5 (documented only) | 1 | TD-47 |
| 01A | 3 | TD-08, TD-30, TD-49 |
| 01B | 6 | TD-01, TD-04, TD-06, TD-21, TD-36, TD-46 |
| 01C | 6 | TD-02, TD-03, TD-14, TD-15, TD-16, TD-35 |
| 01D | 1 | TD-11 |
| 01E | 3 | TD-12, TD-13, TD-31 |
| 01F | 5 | TD-17, TD-18, TD-20, TD-32, TD-33 |
| PHASE 02 | 2 | TD-07, TD-19 |
| PHASE 03 | 2 | TD-10, TD-43 |
| PHASE 04 | 5 | TD-05, TD-09, TD-28, TD-29, TD-37 |
| PHASE 05 | 4 | TD-22, TD-23, TD-34, TD-39 |
| PHASE 06 | 2 | TD-48, TD-50 |
| PHASE 07 | 2 | TD-26, TD-27 |
| PHASE 08 | 2 | TD-24, TD-25 |
| PHASE 09 | 3 | TD-40, TD-41, TD-42 |
| PHASE 10 | 3 | TD-38, TD-44, TD-45 |
| **Total** | **50** | |

### PHASE 01 (01A–01F) load

- 28 findings + 24 TD entries primary (14 of 15 work items; only release/WI-15 is outside PHASE 01).
- 14 rows are marked `BLOCKED`: 7 findings (F-ST-001, F-ST-002, F-RT-004, F-HK-001..003, F-SEC-001) and
  7 TD entries (TD-17, TD-18, TD-19, TD-20, TD-22, TD-23, TD-39), waiting on OPEN-01/02/08/10 human
  decisions. The rest are `PLANNED`, `DESIGN COMPLETE`, `DOCUMENTED — NO DATA CHANGE`, or
  `ACCEPTED — REUSE`; status vocabulary and per-item status are in `TRACEABILITY-MATRIX.md`.

---

## 5. Revised PHASE 01 structure (01A–01F — each needs its own human approval)

Full 15-field specification per milestone (Objective, Scope, Out-of-scope, Prerequisites, Files expected
created, Files expected modified, Existing behavior to preserve, Implementation tasks, Unit tests,
Integration tests, Regression tests, Acceptance criteria, Rollback strategy, Estimated complexity,
Human approval requirements): `PHASE-01-DETAILED-PLAN.md`.

| Milestone | Objective (short) | Depends on | Decisions required | Complexity |
|---|---|---|---|---|
| **01A — Architecture Contracts** | Request domain model (four axes), workflow profiles, execution result, review result, error, event contracts, legacy compatibility design, isolated contract tests. No runtime change. | PHASE 00.5 docs | ADR-OPEN-03/04/05 | M |
| **01B — State Machine** | Controlled transitions, terminal states, failure/interruption edges, `LegacyStateAdapter`, transition validation, guarded writes + events, regression tests. Live data untouched. | 01A | ADR-OPEN-03/04/05 | L |
| **01C — Execution Parity** | Shared guarantees serial + parallel: plan gate, memory block, routing/escalation, limits, error reporting, artifact identity, result normalization, workspace cleanup in `finally`, truthful `parallel-status`. No parallel module rewrite. | 01A, 01B | ADR-OPEN-06 (+05) | L |
| **01D — Quality Baseline** | Shared quality adapter reusing existing check logic; equivalent required checks both strategies; `PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR` (`SKIPPED ≠ PASS`). Not the PHASE 05 engine. | 01C | ADR-OPEN-06 | M |
| **01E — Plans and Reviews** | Plan versioning + acceptance criteria + approved-version gate; structured review result/artifacts with legacy fallback and invalid→`ERROR`; non-mutating serial review (temp index); finish identity verification. | 01A, 01B, 01C (+01D) | ADR-OPEN-05, F-MP-019; itemized prompt approval | L |
| **01F — Doctor and Stabilization** | Read-only project doctor, runtime compatibility reporting, regression/integration tests, docs, baseline green per OPEN-01. DB checks `SKIPPED` until PHASE 02; no runtime upgrade. | 01A–01E | ADR-OPEN-01 (+ itemized for settings/tests/docs) | M |

- Each milestone ends with updated `PROGRESS.md`, milestone report, full regression run, `git status`
  review, and stops for human approval of the next milestone.
- None of 01A–01F creates a database, installs dependencies, upgrades Node, rewrites parallel modules,
  or changes hooks/settings/`CLAUDE.md` without separate itemized approval.
- The original single PHASE 01 block in `ROADMAP.md` was replaced by this six-milestone summary.

---

## 6. Database design reconciliation (conceptual — NO database created)

Source: `DATABASE-DESIGN-V2.md`. Supersedes the preliminary schema in master plan §8 (F-MP-004).
No database was created, no SQLite dependency installed, no migration performed, no live data touched.

- **Engine assumption (PROPOSED):** Node 24 LTS + native `node:sqlite`, `.agent/state/agent009.db`,
  WAL mode, `busy_timeout` 5000 ms, `BEGIN IMMEDIATE` write transactions, optimistic `row_version` CAS.
- **Tables:** 15 active — `schema_migrations`, `requests`, `legacy_records` (immutable raw archive),
  `plans`, `plan_acceptance_criteria`, `tasks` (composite PK `(request_id, task_id)`), `executions`,
  `execution_attempts`, `artifacts`, `quality_results`, `reviews` (bound to artifact identity; commit and
  tree SHAs separate), `approvals`, `integration_evidence`, `events` (append-only), `model_usage`; plus
  2 reserved for PHASE 03 (`execution_leases`, `checkpoints`).
- **Request fields:** preserves all existing observed fields (union of live/code fields) and unknown
  legacy fields (`extra_json` / `legacy_extra_json`), original legacy `status` as immutable evidence;
  four axes authoritative; derived legacy view never stored.
- **Relationships & constraints:** 14 constraints C-01..C-14 (one approved plan per request, one active
  execution per request, composite task key, review identity binding, `merged` requires integration
  evidence, append-only events, foreign keys/cleanup rules, etc.).
- **Transactions & concurrency:** 12 explicit transaction boundaries; no transaction held across model
  calls; single-writer coordination via WAL + `BEGIN IMMEDIATE` + `row_version`; JSON transition period
  uses guarded write (01B).
- **Backup/restore, export/import, retention:** backup manifest + hashes under
  `.agent/state/backup/<UTC>` before migration; deterministic legacy-compatible JSON export; idempotent
  import with dry-run; round-trip field-diff; retention and payload redaction proposals await owner
  defaults; privacy rules, ISO-8601 UTC timestamps, proposed 8 KB event payload cap, Windows path
  length note (240 chars), memory remains file-based with external key (OPEN-09).
- **PHASE 02 acceptance criteria** are listed in `DATABASE-DESIGN-V2.md` §16.

---

## 7. Existing stuck request `req-mvmdigak-gm` (UNCHANGED)

**Record not modified, not resumed, not cancelled, not deleted. No worktree, branch, or staging ref
removed.** Condition documented from PHASE 00 observations only; request text is not quoted (privacy).

Known condition (metadata):

| Field | Observed value |
|---|---|
| ID | `req-mvmdigak-gm` |
| Kind / profile | `project` → Engineering |
| Name | empty string |
| Folder | `D:\Ai2026Lab\small-calculator` |
| Text length | 413 characters (content not reproduced) |
| Stored status | `reviewed` |
| Verdict / result | `BLOCKER` / `"review verdict: BLOCKER"` |
| Branch / base | `agent/req-mvmdigak-gm` / `master` |
| Model / routing | `claude-opus-5-5` / `"difficulty 4 points, so opus"` |
| Created | `2026-10-24T12:26:54.332Z` |
| Decided | `2026-10-24T12:33:08.326Z` |
| Updated | `2026-10-24T12:59:10.068Z` |
| Usage | 2 entries: build (~$7.3299, `2026-10-24T12:54:46.238Z`), review (~$1.2249, `2026-10-24T12:59:10.064Z`) |

Read-only interpretation under the proposed adapter (`STATE-MODEL-V2.md` §6, §9): original `reviewed`
preserved → interpretation `blocked`; axes `workflowStatus=approved`, `executionStatus=built`,
`reviewStatus=blocked`, `integrationStatus=not_integrated`; `readOnly=true`, `transitionsAllowed=false`.
No rework flow existed when it was reviewed; the branch was never merged or finished.

**Recovery options for a future human-approved operation (none performed now):**

1. **Leave as historical read-only record (default).** Keep stored as-is; the adapter exposes it as
   `blocked` read-only; doctor reports it. No data change.
2. **Human-approved rework / re-review.** After PHASE 01B transition support exists, and with a
   timestamped backup and explicit approval: inspect the branch diff against base, run a new review
   cycle (structured review in 01E), or create a new plan version and continue. Requires confirming the
   branch commit state.
3. **Human-approved close/cancel.** After PHASE 01B, apply an explicit `cancelled` transition (with
   approval + backup) while preserving the original workload evidence; or archive via migration in
   PHASE 02 with `legacy_records` archive.
4. **New request replacing it.** Create a new Engineering request referencing the same project folder
   after manually deciding the fate of branch `agent/req-mvmdigak-gm`; original record stays historical.

**Additional information required before any recovery:**
- Current state of `D:\Ai2026Lab\small-calculator`: current branch, whether `agent/req-mvmdigak-gm`
  exists and at which commit, diff of `master..agent/req-mvmdigak-gm`, uncommitted changes/untracked
  files, and any leftover worktrees (`git worktree list`) — not inspected in PHASE 00.5.
- Content/summary of `.agent/state/reviews/req-mvmdigak-gm.md` and any build/staging artifacts
  (whether `.agent/state/parallel-workspaces/` or staging branch exist) — not read in PHASE 00.5.
- Owner intent: rework, abandon/close, or re-review; whether the review BLOCKER issues are still valid.
- Confirmation that a backup of `.agent/state/` will be taken immediately before the approved action.
- Target milestone for the operation (earliest after 01B transitions exist; not part of PHASE 01 scope).

Prohibited in PHASE 00.5 and PHASE 01: modifying, resuming, cancelling, deleting, or migrating this
record; removing any worktree, staging branch, or `agent/req-mvmdigak-gm` branch.

---

## 8. Files created and updated

### Created (10, all under `development/`)

| File | Purpose |
|---|---|
| `development/V2-MASTER-PLAN-REVISED.md` | Working revision 2.1-proposed (PROPOSED); original plan preserved |
| `development/ARCHITECTURE-DECISIONS-V2.md` | ADR-OPEN-01..06 (PROPOSED) + approval protocol |
| `development/MASTER-PLAN-RECONCILIATION.md` | F-MP-001..020 with all 10 fields each |
| `development/STATE-MODEL-V2.md` | Four-axis domain model, transitions, CS-01..CS-21, adapter, compat view |
| `development/WORKFLOW-PROFILES.md` | Information / Documentation / Engineering profiles |
| `development/EXECUTION-PARITY-SPEC.md` | Shared serial/parallel policies and parity test plan |
| `development/DATABASE-DESIGN-V2.md` | Conceptual persistence design (no DB created) |
| `development/TRACEABILITY-MATRIX.md` | 50 findings + 50 TD mapped; 15 work items |
| `development/PHASE-01-DETAILED-PLAN.md` | Milestones 01A–01F, 15 fields each |
| `development/reports/PHASE-00.5-REPORT.md` | This report |

### Updated (4, all under `development/`)

| File | Change |
|---|---|
| `development/DECISIONS.md` | Preserved PHASE 00 §1–§3; added D-007..D-012 and §5 PROPOSED ADR-OPEN-01..06 table; OPEN-07..11 remain open |
| `development/CURRENT_STATUS.md` | Rewritten for end of PHASE 00.5 (deliverables, PROPOSED decisions, readiness) |
| `development/PROGRESS.md` | Progress block updated (Phase 00.5 100%, 01A–01F 0%), PHASE 00.5 log entry, next phase |
| `development/ROADMAP.md` | Added PHASE 00.5 section; replaced single PHASE 01 with 01A–01F summary; updated PHASE 02, PHASE 03 dependencies, cross-phase critical path |

### Preserved / not touched

- `V2-MASTER-PLAN.md` — unchanged (plan of record).
- All PHASE 00 documents — unchanged (except the 4 status docs above).
- No file outside `development/` was modified by PHASE 00.5.

---

## 9. Verification and constraints compliance

| Constraint (PHASE 00.5 §10) | Result |
|---|---|
| Modify application source code | NOT DONE |
| Modify existing tests | NOT DONE |
| Modify `CLAUDE.md` | NOT DONE (SHA-256 `09816AF2...C6F753F`, mtime 2026-12-20T15:02:52 predates phase) |
| Modify `V2-MASTER-PLAN.md` | NOT DONE (SHA-256 `E962DC2F...9E9A4A`, 23,125 bytes) |
| Modify hooks | NOT DONE |
| Modify permission settings | NOT DONE (`.claude/settings.json` SHA-256 `54A35B3E...D61774F8`) |
| Modify runtime configuration | NOT DONE (`node-agent009.cmd` SHA-256 `898B3DF4...9B54D833`) |
| Modify live state or memory | NOT DONE (`.agent/state/requests.json` 10,863 bytes, mtime 2026-10-25T01:34:22, SHA-256 `0C7EAB67...FA2FA46F`) |
| Install dependencies | NOT DONE |
| Upgrade Node.js | NOT DONE |
| Create a database | NOT DONE |
| Delete files or worktrees | NOT DONE |
| Commit, merge, or push | NOT DONE |
| Start PHASE 01A | NOT DONE |
| Repeat expensive baseline unnecessarily | NOT DONE — PHASE 00 baseline reused; suites not re-run |
| Secrets/private runtime data in docs | NOT INCLUDED — stuck request documented by metadata only; no request text, keys, or tokens |

**`git status --short` at report time:**

```
 M .qoder/repowiki/knowledge/en/_index.yaml
?? V2-MASTER-PLAN.md
?? development/
```

- `V2-MASTER-PLAN.md` is the pre-existing untracked plan (same as end of PHASE 00); `development/` is
  the untracked docs folder.
- `.qoder/repowiki/knowledge/en/_index.yaml` shows a one-line `exported_at` timestamp change generated
  by the IDE repository-wiki tooling, not by an edit in this phase (no PHASE 00.5 tool call wrote to
  `.qoder/`). It is reported for transparency and left untouched.
- `git diff --stat` shows only that one file; no tracked application, test, hook, or config file has
  changes.

**Baseline tests:** NOT re-run in PHASE 00.5 (D-011). PHASE 00 results remain the reference:
companion 69/0; root hardening PASS; agent-UI 138/141 (3 pre-existing failures, OPEN-01); coverage
`NOT MEASURED`. Node 24 compatibility verification: `NOT RUN` (requires separate approval; PHASE 02).

---

## 10. Risks, assumptions and open questions

**New questions raised in PHASE 00.5 (for the owner):**
1. Workflow profile defaults: should `other` default to Information (proposed) or require explicit
   profile selection at creation? Should Documentation requests ever require plan approval by default
   (proposed: no, optional gate only)?
2. Backup retention defaults: pre-migration backup retained until owner confirms; rolling last 10
   backups proposed — confirm or adjust. Event payload cap 8 KB proposed.
3. Payload redaction defaults: which fields are always redacted in events/export (proposed: request
   text not exported to event payloads; tokens/keys never)?
4. GPU measurement in PHASE 09: GPU usage proposed `NOT MEASURED` unless a dependency is approved.
5. 01D single-build check scope: should `taskCheck` also run for single-build requests without a task
   DAG (proposed: keep current trigger, record `SKIPPED`; decide later), or run in worktree per task
   only?
6. Parallel prompt parity: include the serial approved-plan reference line in parallel prompts
   (proposed: yes) while keeping parallel-specific constraints?
7. Cleanup confirmation: parallel cleanup deletes temporary task worktrees and staging ref
   `agent009/stage-<runId>` in `finally` (proposed: yes, preserving `agent/<id>`) — confirm.
8. Approval protocol adoption (F-MP-016) — confirm required granularity.
9. Recovery policy for `req-mvmdigak-gm` (§7) — choose option and provide missing repository evidence.

**Risks / caveats:**
- All six ADRs are PROPOSED; implementing any milestone before approval would violate golden rule 10.
- OPEN-01 remains unresolved, so the baseline stays 138/141 until a decision plus approved change.
- OPEN-02 (runtime) blocks PHASE 02; Node 24 compatibility with hooks/tests/companion is unverified
  (`NOT RUN`).
- 01E includes a prompt change (`.agent/prompts/review-rules.md`) requiring itemized approval.
- The `.qoder/repowiki` file change (§9) is outside this phase's control; if strict cleanliness is
  required, the owner may revert it (not done here).
- PHASE 00 findings are reused without re-measurement; any drift since PHASE 00 would need a targeted
  re-check before the affected milestone.

---

## 11. PHASE 01A readiness assessment and recommendation

**Readiness: READY FOR APPROVAL (conditional).** Nothing has been implemented.

`PHASE 01A — Architecture Contracts` prerequisites:
- ADR-OPEN-03 (legacy mapping), ADR-OPEN-04 (workflow profiles), ADR-OPEN-05 (four-axis model) approved
  and recorded in `DECISIONS.md`.
- ADR-OPEN-01 decided ideally before 01A (baseline cleanliness), mandatory before 01F.
- Explicit `APPROVED: PHASE 01A` (each milestone 01A–01F needs its own approval).
- ADR-OPEN-02 and ADR-OPEN-06 are **not** required to start 01A.

**Recommendation:**
1. Owner reviews and records decisions on ADR-OPEN-01..06 (at minimum 03/04/05) and the new questions
   in §10, updating `DECISIONS.md` statuses from PROPOSED to APPROVED.
2. If adopting the revised plan, record adoption in `DECISIONS.md` (original `V2-MASTER-PLAN.md` stays
   unchanged).
3. If ready, issue `APPROVED: PHASE 01A` and implement only 01A per `PHASE-01-DETAILED-PLAN.md`.
4. Keep `req-mvmdigak-gm` and all worktrees/branches unchanged until a separate approved recovery
   operation.

---

## Final status block

```
PHASE 00.5 STATUS: COMPLETED (documentation and design only)
ARCHITECTURE DECISIONS: ADR-OPEN-01..06 PROPOSED — pending human approval
MASTER PLAN FINDINGS: F-MP-001..020 reconciled (ACCEPT 8, REVISE 9, HUMAN_DECISION_REQUIRED 3, DEFER 0, REJECT 0)
TRACEABILITY: 50 findings + 50 debt items mapped; 15 work items
PHASE 01 STRUCTURE: 01A..01F defined, each requires separate approval
DATABASE: conceptual design only — not created
STUCK REQUEST req-mvmdigak-gm: UNCHANGED (documented read-only)
APPLICATION CODE / TESTS / HOOKS / SETTINGS / RUNTIME / LIVE STATE / MEMORY: UNCHANGED
PHASE 01A READINESS: READY (conditional on ADR-OPEN-03/04/05 approval + APPROVED: PHASE 01A)
STATUS: WAITING FOR HUMAN APPROVAL
```
