# STATE-MODEL-V2 — PHASE 00.5 proposed domain and transition model

> **STATUS: PROPOSED — pending human approval (ADR-OPEN-03, ADR-OPEN-04, ADR-OPEN-05). Not implemented.**
> Documentation/design only. No source, tests, config, or live state changed.
> Reuses PHASE 00 evidence (`STATE_MODEL.md`, `V2-GAP-ANALYSIS.md` F-SM-001..006, `MASTER-PLAN-VALIDATION.md`
> F-MP-003, `DECISIONS.md` OPEN-03/04/05). Supersedes master plan §7 for implementation planning;
> `V2-MASTER-PLAN.md` itself is unchanged.

---

## 1. Goals and non-goals

**Goals**
- One controlled lifecycle for all requests, with explicit terminal states and guarded transitions.
- Separate governance (approval), execution, review, and git integration concerns (ADR-OPEN-05).
- Workflow profiles so Information/Documentation requests do not fake an Engineering lifecycle
  (ADR-OPEN-04, `WORKFLOW-PROFILES.md`).
- Non-destructive compatibility with existing legacy statuses and records (ADR-OPEN-03).
- Every transition emits an event; no silent status writes; invalid transitions are rejected.
- No second source of truth: the four axes are authoritative; legacy `status` is a derived view.

**Non-goals (this phase)**
- No state machine code, no schema file, no live-data migration, no UI changes.
- No pause/resume/cancel commands or recovery mechanisms (PHASE 03); only the states/edges are defined.
- No automatic merge/push. No `merged` producer command yet (human-controlled, scheduled later).

---

## 2. Four-axis domain model (authoritative fields)

A request record persists four status axes plus immutable legacy evidence. Each axis has an explicit
value set; transitions are validated per axis and against cross-axis invariants (§5).

### 2.1 `workflowStatus` (governance / plan lifecycle)
```
pending, planning, awaiting_approval, approved, rejected, rework, completed, cancelled,
legacy_completed (imported-only, read-only terminal)
```
- `legacy_completed` is reserved exclusively for imported historical `done` records; new transitions
  never produce it. It does **not** mean merged or committed.

### 2.2 `executionStatus` (execution, quality, run control)
```
not_applicable, not_started, queued, running, validating, paused, interrupted, waiting_for_user,
built, failed, timed_out, budget_exceeded, cancelled
```
- `validating` is the quality-check stage (shared quality adapter in PHASE 01D; full engine in 05).
- `built` means the artifact exists and validation completed without a blocking check (`PASS`/`SKIPPED`/
  `NOT_APPLICABLE` only — `SKIPPED` is not `PASS`; recorded honestly in quality results).

### 2.3 `reviewStatus` (review outcome bound to an artifact identity)
```
not_applicable, not_reviewed, reviewing, passed, blocked, error, stale
```
- `passed` = verdict OK with valid review output referencing `reviewedArtifact`.
- `blocked` = verdict BLOCKER (or valid structured review rejecting the change).
- `error` = invalid/unparseable review output, provider error during review, or missing verdict
  evidence; **never** treated as `passed`.
- `stale` = current artifact identity differs from the reviewed identity (files changed after review).

### 2.4 `integrationStatus` (git acceptance / human merge)
```
not_applicable, not_integrated, committed, ready_to_merge, merged, unknown_legacy
```
- `committed` means a verified commit/tree exists on the request branch and matches the reviewed
  identity (not necessarily merged).
- `ready_to_merge` means the system has finished its work; human merge pending.
- `merged` requires **integration evidence** (see CS-11) or documented human confirmation.
- `unknown_legacy` is imported-only for historical records; never produced by new transitions.

### 2.5 Initial axis values per workflow profile
| Profile | workflowStatus | executionStatus | reviewStatus | integrationStatus |
|---|---|---|---|---|
| Engineering | `pending` | `not_started` | `not_reviewed` | `not_integrated` |
| Documentation | `pending` | `not_applicable` | `not_applicable` | `not_applicable` |
| Information | `pending` | `not_applicable` | `not_applicable` | `not_applicable` |

---

## 3. Per-axis transition tables (proposed)

Transitions not listed are invalid and rejected with a standardized error (PHASE 01A error contract).
All transitions run through the state machine and emit an event (§8).

### 3.1 `workflowStatus`
```
pending           -> planning | completed* | rejected* | cancelled
planning          -> awaiting_approval | cancelled
awaiting_approval -> approved | rejected | planning (plan revision) | cancelled
approved          -> rework | cancelled | completed** (via completion command only)
rejected          -> planning (only with a new plan version) | cancelled
rework            -> accepted via work start (guard: approved plan version) -> approved | planning (new plan version) | cancelled
completed         -> (terminal)
cancelled         -> (terminal)
legacy_completed  -> (terminal, imported-only; no transitions)
```
- `*` only for Documentation/Information profiles (fast-path preservation, ADR-OPEN-04).
- `**` only when completion invariants hold (CS-12). In practice engineering completion occurs at
  `finish` (after review passed and integration set by strategy rules).
- `approved → rework` is triggered by explicit rework command or policy after `blocked` review /
  `failed` execution / `stale` review. Starting a new attempt from `rework` first re-enters `approved`
  atomically (guard: valid approved plan version) so CS-02 holds.
- `rejected → planning` requires `plans.newVersionCreated = true` and an explicit replan action;
  rejected plan versions can never execute (CS-13).

### 3.2 `executionStatus`
```
not_applicable -> (fixed for Info/Doc; no transitions)
not_started    -> queued | cancelled
queued         -> running | paused | interrupted | cancelled
running        -> validating | paused | interrupted | waiting_for_user | timed_out | budget_exceeded | failed | cancelled
validating     -> built | failed | interrupted | cancelled
built          -> queued (new attempt after approved rework) | cancelled
paused         -> queued (resume) | interrupted | cancelled
interrupted    -> queued (resume; PHASE 03 checkpoint) | cancelled
waiting_for_user -> queued (resume/answer) | interrupted | cancelled
failed         -> queued (new attempt after approved rework) | cancelled
timed_out      -> queued (retry policy / approved rework) | cancelled
budget_exceeded-> queued (after budget raised/resume) | cancelled
cancelled      -> (terminal)
```
Guard: `queued` requires a new `executionId`/attempt unless resuming `paused`/`interrupted`/
`waiting_for_user` (same execution resumes). Retry limits and failure classes arrive in PHASE 03.

### 3.3 `reviewStatus`
```
not_applicable -> (fixed for Info/Doc)
not_reviewed   -> reviewing (guard: executionStatus=built + artifact identity recorded)
reviewing      -> passed | blocked | error
passed         -> stale (identity mismatch detected) | not_reviewed (new attempt) | reviewing (explicit re-review request)
blocked        -> reviewing (re-review same artifact) | not_reviewed (new attempt)
error          -> reviewing (retry review same artifact) | not_reviewed (new attempt)
stale          -> reviewing (review current artifact) | not_reviewed (new attempt)
```

### 3.4 `integrationStatus`
```
not_applicable    -> (fixed for Info/Doc)
not_integrated    -> committed (guard: reviewStatus=passed and reviewed identity matches commit/tree)
committed         -> ready_to_merge (system marks after verification) | not_integrated (approved rework)
ready_to_merge    -> merged (human-controlled, evidence required) | not_integrated (approved rework)
merged            -> (terminal)
unknown_legacy    -> (terminal, imported-only; never produced by new transitions)
```

---

## 4. Profile-restricted transitions (summary)

| Rule | Engineering | Documentation | Information |
|---|---|---|---|
| `pending → completed/rejected` fast-path | forbidden | allowed (default) | allowed (default) |
| `pending → planning → awaiting_approval → approved` | required before execution | optional gate | optional gate |
| execution/review/integration axes | full machine | fixed `not_applicable` | fixed `not_applicable` |
| `completed` requires | exec `built` + review `passed` + integration `committed`/`ready_to_merge`/`merged` | deliverable recorded | answer recorded |
| `merged` | human-controlled evidence only | n/a | n/a |
| Scope change to project code | already Engineering | must stop and return to Engineering approval (`WORKFLOW-PROFILES.md` §5) | same |

---

## 5. Consistency constraints (cross-axis invariants)

Validated before every state write and in test fixtures; violations are rejected, never auto-fixed.

- **CS-01 Profile/axis compatibility:** non-engineering → `executionStatus=not_applicable`,
  `reviewStatus=not_applicable`, `integrationStatus=not_applicable`. Engineering → none of the three is
  `not_applicable`.
- **CS-02 Execution requires approval:** `executionStatus ∈ {queued, running, validating, paused,
  interrupted, waiting_for_user, built}` ⇒ `workflowStatus=approved`.
- **CS-03 Plan gate:** entering `executionStatus=queued` for Engineering requires an `approved` plan
  version whose stored hash equals the current plan hash; rejected/other versions cannot execute.
- **CS-04 Artifact evidence:** `executionStatus=built` requires a recorded artifact identity
  (`executionId`, `branch`, `baseBranch`, `baseCommit`, and `commit` or `tree` per
  `EXECUTION-PARITY-SPEC.md`).
- **CS-05 Review bound to identity:** `reviewStatus=passed` requires `executionStatus=built`, valid
  review verdict `OK`, and `review.reviewedArtifactId == current artifactId`.
- **CS-06 Blocked review:** `reviewStatus=blocked` requires `executionStatus=built` and a recorded
  `BLOCKER` review result referencing the current artifact.
- **CS-07 Invalid review:** `reviewStatus=error` requires a review attempt with parse/validation error;
  finish and integration are forbidden.
- **CS-08 Stale review:** `reviewStatus=stale` whenever current artifact identity ≠ reviewed identity;
  finish and integration are forbidden until re-review passes.
- **CS-09 Committed requires verified review:** `integrationStatus=committed` requires
  `reviewStatus=passed` and a commit/tree SHA equal to the reviewed identity.
- **CS-10 Ready:** `integrationStatus=ready_to_merge` requires `committed` and `reviewStatus` still
  `passed` (not `stale`).
- **CS-11 Human-controlled merge:** `integrationStatus=merged` requires prior `ready_to_merge` plus an
  integration evidence record: `{method: "manual_merge" | "detected_merge", commitSha, actor/confirmedBy,
  confirmedAt, note/evidenceRef}`. Never inferred from legacy `done` or automatic git state alone.
- **CS-12 Completion:** Engineering `workflowStatus=completed` requires `executionStatus=built`,
  `reviewStatus=passed`, `integrationStatus ∈ {committed, ready_to_merge, merged}`. Documentation/
  Information `completed` requires deliverable/answer recorded.
- **CS-13 Rejection:** `workflowStatus=rejected` ⇒ `executionStatus ∈ {not_started, not_applicable}` and
  no execution attempt may run on a rejected plan version.
- **CS-14 Legacy read-only:** `workflowStatus=legacy_completed` and `integrationStatus=unknown_legacy`
  are imported-only; no outbound transitions; never imply `merged`/`committed`.
- **CS-15 Cancellation order:** `workflowStatus=cancelled` requires `executionStatus ∈ {cancelled,
  not_started, not_applicable}`; an active execution must transition to `cancelled` first.
- **CS-16 Pause/resume:** `paused` can resume only via `paused → queued` (matches master plan §7);
  `workflowStatus` remains `approved`.
- **CS-17 Interruption:** `interrupted` only from active states (`queued`, `running`, `validating`,
  `paused`) on stale-lease/dead-worker evidence (producer in PHASE 03; state/edge defined here).
- **CS-18 Failure evidence:** `failed`, `timed_out`, `budget_exceeded` require an error record
  (standard error contract + classification when PHASE 03 adds failure classes). Retry is a new attempt
  under `workflowStatus=approved` after `rework`.
- **CS-19 Transition events:** every accepted transition emits `request.status.changed` with
  `{axis, from, to, requestId, executionId?, attemptId?, actor/source, reason?}` in the same logical
  operation. No state change without an event.
- **CS-20 Concurrency control:** transitions use compare-and-set on a record `rowVersion` (or equivalent
  lock in the JSON transition period) to prevent lost updates (TD-06; DB transactions in PHASE 02).
- **CS-21 No silent legacy rewrite:** the adapter never writes; any future live-data normalization
  requires explicit human approval + backup (golden rule 6).

---

## 6. `LegacyStateAdapter` (read-only compatibility design)

**Input:** a stored request object (any shape from live/legacy store).
**Output:**
```js
{
  profile: "engineering" | "documentation" | "information",   // derived from workflowProfile or kind
  legacy: {
    originalStatus: "done",            // untouched stored value
    interpretation: "legacy_completed", // table below
    preservedFields: { ...original immutable fields... },
    warnings: []
  },
  axes: { workflowStatus, executionStatus, reviewStatus, integrationStatus } | null,
  readOnly: true,
  transitionsAllowed: false              // imported records are not transitioned by the machine
}
```
**Map (live union: `pending, awaiting_approval, approved, rejected, running, built, reviewed, done, failed`):**

| Stored legacy status | Interpretation | workflowStatus | executionStatus | reviewStatus | integrationStatus |
|---|---|---|---|---|---|
| `pending` | `pending` | pending | not_started (eng) / not_applicable | not_reviewed (eng) / not_applicable | not_integrated (eng) / not_applicable |
| `awaiting_approval` | `awaiting_approval` | awaiting_approval | not_started / not_applicable | not_reviewed / not_applicable | not_integrated / not_applicable |
| `approved` | `approved` | approved | not_started / not_applicable | not_reviewed / not_applicable | not_integrated / not_applicable |
| `rejected` | `rejected` | rejected | not_started / not_applicable | not_reviewed / not_applicable | not_integrated / not_applicable |
| `running` | `running` | approved | running | not_reviewed / not_applicable | not_integrated / not_applicable |
| `built` | `built` | approved | built | not_reviewed / not_applicable | not_integrated / not_applicable |
| `reviewed` + verdict `BLOCKER` | **`blocked`** | approved | built | blocked | not_integrated |
| `reviewed` + verdict `OK` | **`reviewed`** (subject to existing evidence: `verdict`, `reviewedTree`, `parallelCommit`/`parallelStaged`, branch fields) | approved | built | passed | not_integrated (evidence recorded; never merged) |
| `reviewed` + verdict `NONE`/missing | `reviewed` (unverified) | approved | built | error | not_integrated |
| `failed` | `failed` | approved | failed | not_reviewed / not_applicable | not_integrated / not_applicable |
| `done` | **`legacy_completed`** | legacy_completed | `built` if evidence exists (branch, usage, verdict, reviewedTree, parallelCommit) else `not_started` (eng); not_applicable (doc/info) | `passed` only if verdict `OK` evidence exists, else `not_reviewed`; not_applicable (doc/info) | `unknown_legacy` (eng); not_applicable (doc/info). **Never `merged`.** |
| any unknown value | `unknown` | (axes: null) | — | — | — |

Additional adapter rules:
- Pure function: never mutates input; output deep-equal input check in tests.
- Unknown status or malformed verdict → `axes: null`, warnings recorded, record loadable, transitions
  blocked, doctor reports it (no crash, no rewrite).
- `done` is never upgraded to `merged` or `committed`; `unknown_legacy` conveys insufficient evidence.
- The adapter is used for: reads/reporting, `finishedProjects()` compatibility (§7), migration input
  (PHASE 02), and contract tests (PHASE 01B).
- Historical evidence fields are preserved verbatim; migration must keep unknown fields (`legacy_extra`).

---

## 7. Compatibility view for API/UI/tests (derived, never persisted)

To avoid breaking existing endpoints/UI during transition, the state module derives a compatibility
view `legacyStatusView` from axes/legacy data. It is not a source of truth.

| New axes / legacy | Derived compatibility `status` (proposed) |
|---|---|
| legacy record (any) | original stored status preserved in API output; existing tests unchanged |
| workflow `pending`/`planning` | `pending` |
| workflow `awaiting_approval` | `awaiting_approval` |
| workflow `rejected` | `rejected` |
| workflow `approved` + exec `not_started`/`queued`/`paused`/`interrupted`/`waiting_for_user` | `approved` (with axis details added in response) |
| exec `running`/`validating` | `running` |
| exec `built` + review `not_reviewed`/`reviewing` | `built` |
| review `passed` | `reviewed` |
| review `blocked` | `reviewed` (verdict `BLOCKER` supplied from review record) |
| review `error` | `reviewed` (verdict `NONE`) during transition only; finish/integration blocked internally |
| review `stale` | `built` (requires re-review) |
| workflow `completed` + integration `committed`/`ready_to_merge`/`merged` | `done` |
| workflow `legacy_completed` | `done` |
| exec `failed` / `timed_out` / `budget_exceeded` | `failed` |
| workflow `cancelled` / exec `cancelled` | `cancelled` (new value; UI update in later phase) |

`finishedProjects()` compatibility: an Engineering `project` counts as finished when the adapter
yields `legacy_completed` **or** axes show `workflowStatus=completed` with a folder. Update requests
keep targeting only finished projects (existing rule preserved).

---

## 8. Events for transitions (extends master plan §10)

Every accepted state change emits one canonical event (contract defined in PHASE 01A):

- **Generic transition event (new):** `request.status.changed`
  `data: { axis: "workflow"|"execution"|"review"|"integration", from, to, reason?, actor?, source }`.
- **Domain events** (from §10 plus additions):
  - Existing §10 list retained: `request.created, plan.created, plan.approved, plan.rejected,
    execution.started, execution.completed, execution.failed, task.started, task.completed,
    task.failed, review.started, review.passed, review.blocked, memory.lesson.created,
    memory.proposal.created, memory.decision.approved, worker.interrupted, budget.warning,
    budget.exceeded`.
  - Additions proposed: `request.status.changed`, `plan.version.created`, `plan.superseded`,
    `review.error`, `review.stale`, `execution.paused`, `execution.resumed`, `execution.cancelled`,
    `execution.interrupted`, `integration.committed`, `integration.ready_to_merge`, `integration.merged`,
    `memory.rule.evaluated`, `memory.rule.renewed`, `memory.rule.retired`.
- During transition, legacy streams (`events.jsonl` companion schema, `worker-monitor.jsonl`) keep
  being written via adapters until PHASE 09 consumes the canonical stream (no schema break to 69
  companion tests).

---

## 9. Stuck request mapping (read-only, unchanged)

`req-mvmdigak-gm` (Engineering, `project`, folder `D:\Ai2026Lab\small-calculator`, branch
`agent/req-mvmdigak-gm`, base `master`, verdict `BLOCKER`, model `claude-opus-5-5`, created
`2026-10-24T12:26:54.332Z`, updated `2026-10-24T12:59:10.068Z`) maps under the adapter to:

| Field | Value |
|---|---|
| `legacy.originalStatus` | `reviewed` (preserved) |
| `legacy.interpretation` | `blocked` |
| axes.workflowStatus | `approved` |
| axes.executionStatus | `built` |
| axes.reviewStatus | `blocked` |
| axes.integrationStatus | `not_integrated` |
| readOnly / transitionsAllowed | `true` / `false` |

The adapter does not modify it. Recovery options are documented in
`development/reports/PHASE-00.5-REPORT.md` §7; no recovery is performed in this phase.

---

## 10. Acceptance criteria for PHASE 01B implementation (later)

- Unit tests cover every transition in §3 (allowed) and representative disallowed transitions.
- Every consistency constraint CS-01..CS-21 has at least one positive and one negative test.
- `LegacyStateAdapter` tests: all live-shaped legacy records, verdict variants (`OK`, `BLOCKER`,
  `NONE`, missing), `done` never `merged`/`committed`, unknown status, input immutability.
- Existing agent-UI tests pass through the compatibility view (after OPEN-01 resolution); no existing
  test expectation changed for non-project fast-path.
- Every transition emits an event with the required fields; no direct status writes remain outside the
  state module.
- No files under `.agent/state/` or `.agent/memory/` are modified by tests (fixtures only).
