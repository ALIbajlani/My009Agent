# EXECUTION-PARITY-SPEC — PHASE 00.5 design (PROPOSED)

> **STATUS: PROPOSED — pending human approval (ADR-OPEN-06). Not implemented.**
> Documentation/design only. No source, tests, prompts, hooks, settings, or live state changed.
> References: `ARCHITECTURE-DECISIONS-V2.md` (ADR-OPEN-05, ADR-OPEN-06), `STATE-MODEL-V2.md`,
> `DATABASE-DESIGN-V2.md`, `PHASE-01-DETAILED-PLAN.md` (01C/01D/01E), `V2-GAP-ANALYSIS.md` findings
> F-PAR-001..004, F-MEM-003, F-RV-001..004, F-QP-001..003, F-ST-003, `TECHNICAL_DEBT.md` TD-02, TD-03,
> TD-11..16, TD-30, TD-31.
>
> One sentence: **two execution strategies (serial, parallel), one lifecycle.**

---

## 1. Objective and scope

Make `runOnce` (serial) and `parallelBuild` + `staged-parallel-integration` (parallel) obey the same
lifecycle policies. The target is **behavioral equivalence of guarantees**, not identical internals:
- Both read the same approved plan version and memory rules.
- Both route models the same way and support the same failure escalation.
- Both report errors in the same contract.
- Both produce a normalized execution result with the same artifact identity semantics.
- Both run the same required quality checks (PHASE 01D baseline).
- Both enforce the same review/finish invariants (PHASE 01E).
- Both own and clean up their workspace.

**Non-goals for PHASE 01**
- No rewrite, rename, or relocation of the existing parallel modules (`task-planner.js`,
  `task-decomposer.js`, `safe-scheduler.js`, `staged-parallel-integration.js`,
  `isolated-worktree-manager.js`, `worktree-file-guard.js`, `async-claude-runner.js`).
- No new provider abstraction (PHASE 04), no full 9-stage quality engine or project profiles
  (PHASE 05), no budget manager/adaptive routing (PHASE 06), no checkpoint/recovery/pause/resume
  (PHASE 03), no database writes (PHASE 02).
- No new CLI commands or flag removals; existing commands and flags keep working.

---

## 2. Current behavior (PHASE 00 evidence, verified against `worker.js`)

| Policy | Serial (`runOnce`, `review`, `finish`) | Parallel (`parallelBuild`, shared `review`/`finish`) |
|---|---|---|
| Approved plan | runs when `status === 'approved'`; plan file is referenced in prompt (`PLAN.md` or `UPDATES/<id>.md`); no plan version/hash gate | requires `status === 'approved'` + `taskPlanFile` + `taskPlanHash`; verifies hash before start; prompt does not reference the plan file |
| Approved memory | `rulesFor()` max 5 rules appended to each step prompt | **none** |
| Routing | `ROUTE.route()` per step; one escalation retry on failure; repair retry on `taskCheck` failure | one `ROUTE.route()` per task; **no escalation retry** |
| Limits | 60-minute sync timeout; 10-minute `taskCheck` timeout; DAG sequential | async runner timeout; `maxParallel: 2`; requires Node ≥ 18 |
| Errors | `die()` text + exit codes 1/2/3; `result` string | thrown `Error` messages; `update(status:'failed')`; exit code 1 |
| Quality | optional `taskCheck` only when `steps && request.taskCheck && run.code === 0`; serial only | **none** |
| Output identity | review: `git add -A` + `write-tree` → `reviewedTree`; finish: same tree, then commit on `agent/<id>`, checkout base | build publishes `agent/<id>` at staging commit, stores `parallelCommit`/`parallelBaseCommit`; review verifies branch head == `parallelCommit`, stores `reviewedTree=''`; finish verifies head and marks done without commit/checkout |
| Review | first-line `VERDICT:` regex (`OK|BLOCKER`, else `NONE`); full text saved `.agent/state/reviews/<id>.md`; post-review file changes block finish via tree comparison | same parser/format; identity check only against branch head |
| Completion | `status='done'` → `result: 'committed on <branch>... merge it yourself'` | `status='done'` → `result: 'Reviewed commits on <branch>. Not merged...'` |
| Workspace | switches repo to `agent/<id>`, returns to base on finish | creates worktrees under `.agent/state/parallel-workspaces/<id>` + staging branch `agent009/stage-<runId>`; **never cleans up** (`isolated-worktree-manager.remove` unused) |
| Status report | n/a | `parallel-status`: `parallelExecutionEnabled:false`, `workerIntegrationComplete:true` (contradictory) |

---

## 3. Shared policy 1 — Approved plan

**Rule.** Engineering execution may start only when an `approved` plan version exists for the request and
its stored content hash matches the current plan content (CS-03; `STATE-MODEL-V2.md`). The serial
single-plan flow remains valid: a legacy/current plan without explicit version metadata is treated as
version 1.

**Target behavior**
- Both strategies call one plan-gate helper (`planGate(request)`) before changing state or touching git.
- Gate result: `{planId, version, contentPath, contentHash, taskPlanFile?, taskPlanHash?}`.
- Serial: task DAG remains optional (existing single-build flow with no DAG is preserved); when a task
  plan exists, its hash is verified as today.
- Parallel: task plan remains required (existing precondition preserved).
- Prompt parity (PHASE 01C): parallel task prompts include the same approved-plan reference line that
  serial DAG prompts use (`Follow the approved project plan: <PLAN.md|UPDATES/<id>.md>`), while keeping
  the parallel-specific constraints (`affectedFiles`, worktree isolation, no commit/merge/push).

**Milestones:** gate helper interface + both call sites in 01C; versioning/approval statuses and hash
gate tests in 01E. In 01C the gate reads existing request fields (`status`, `taskPlanFile`,
`taskPlanHash`) and adds plan-file hash verification where missing.

---

## 4. Shared policy 2 — Applicable memory

**Rule.** Both strategies inject the same approved memory rules for each unit of work (task/step),
using existing `MEMORY.activeRules({kinds, projects, files, filesUnknown})` and
`MEMORY.rulesBlock(...)`, max 5 rules, `FORBIDDEN` filter, 90-day expiry — unchanged
(`memory.js` stays the source of truth; PHASE 07 extends, never rebuilds).

**Target behavior**
- One helper `memoryBlockFor(request, folder, step)` used by serial prompt building and by parallel
  `execute(task, dir)`.
- Parallel passes `task.affectedFiles` so file scoping works like serial DAG steps.
- Injection is appended to the task message (not the cached rules file) exactly like serial
  (`prompt += rulesFor(...)`), preserving the prompt-cache layout.
- If memory fails to load, both strategies degrade identically (empty block, no failure).

**Milestones:** 01C. Verified by a parity test that runs serial and parallel with the same memory
fixture and asserts the same rules block text appears in both captured prompts.

---

## 5. Shared policy 3 — Model routing

**Rule.** Both strategies obtain model choices from `ROUTE.route(...)` with the same inputs and follow
the same escalation rules. `route.js` API and defaults stay unchanged in PHASE 01; adaptive routing and
persisted histories are PHASE 06.

**Target behavior**
- Shared `routeForBuild(step)` → `ROUTE.route({kind:'build', text: step.text, affectedFiles: step.affectedFiles})`.
- Shared escalation helper: on failed attempt, if `ROUTE.escalate(model) !== model`, retry once with the
  escalated model (same rules as serial today), recording both attempts and `model_usage` entries.
- Parallel tasks gain the same escalation retry through its `execute` callback (no change to
  `staged-parallel-integration` or `safe-scheduler`).
- Review always uses `ROUTE.route({kind:'review'}).model` (opus) in both strategies; distillation uses
  the haiku model as today.
- Routing reason: request-level `routing` field continues to hold the last reason (existing behavior);
  structured per-attempt routing reasons are a PHASE 06 addition (see `DATABASE-DESIGN-V2.md` §5.8).
- Existing `routing.test.js` (23 tests) must remain green.

**Milestones:** 01C (shared helpers, parallel retry). Persistent history/reasons: PHASE 06.

---

## 6. Shared policy 4 — Execution limits

**Rule.** One source of limit values shared by both strategies (constants/config helper), so a limit
cannot silently differ between them. PHASE 01 does not add a budget manager.

| Limit | Current value | Target in PHASE 01 |
|---|---|---|
| Model call timeout (sync) | 60 min (`worker.js` L126) | unchanged |
| Async model call timeout | handled by `async-claude-runner` | unchanged (reused) |
| Quality check timeout | 10 min (`taskCheck`) | unchanged, shared adapter |
| Build retry/escalation | 1 escalation retry in serial | same rule in serial + parallel |
| Repair retry after check failure | 1 repair attempt in serial DAG flow | same rule in serial + parallel (01D) |
| Parallel concurrency | `maxParallel: 2` | unchanged |
| Diff review limit | 60,000 chars (`REVIEW_LIMIT`) | unchanged, shared |

Budget counters (`maxAttempts`, `maxDuration`, `maxModelCalls`, `maxParallel` enforcement + events)
are PHASE 06 and will consume the same shared helper.

---

## 7. Shared policy 5 — Quality results (baseline; detailed in 01D)

**Rule.** Both strategies run the same required checks through one **quality adapter** that reuses the
existing operator-selected check logic, and both store normalized results:
`PASS | FAIL | SKIPPED | NOT_APPLICABLE | ERROR` with the rule **`SKIPPED` is not `PASS`**.

**Baseline behavior to reuse (from `worker.js taskCheck`, L237–247)**
- `request.taskCheck` values: `npm-test` → `npm test`; `node-test` → `node --test` (using the runtime
  that runs the agent; target project runtime independence note in `ARCHITECTURE-DECISIONS-V2.md`
  ADR-OPEN-02). Unsupported value → `ERROR` (currently `code:2` + message).
- Not requested → `SKIPPED` (current behavior when no `taskCheck`); not applicable to non-engineering
  profile → `NOT_APPLICABLE`.
- Timeout 10 minutes, output capped/logged to `.agent/state/runs/<id>-<task>-check.log`.

**Target behavior**
- Serial: same triggering condition as today for DAG steps (`steps && request.taskCheck && run.code===0`);
  additionally record the normalized result even when the request has no DAG (single-build task) — record
  `SKIPPED` (check not requested) without changing behavior. (Exact trigger expansion for single-build
  is a design point listed as an open question in §12.)
- Parallel: when `request.taskCheck` is set, run the adapter after each task's worktree build (in the
  task worktree, since changes are isolated there); failures feed the same repair/escalation path as
  serial (01D).
- Failing check still fails the step (current serial behavior: `run.code = check.code`), emits a quality
  event, and preserves the distillation hook for learning (`DISTILL.checkFailed` kept as today).
- Results appear in the normalized execution result and — from PHASE 02 — in `quality_results`.

**Explicitly not in 01D:** syntax/typecheck/lint/integration/build stages, acceptance-criteria
evaluation, project profiles, hook changes. Those are PHASE 05.

---

## 8. Shared policy 6 — Error reporting

**Contract (defined in 01A, implemented in 01C):**
```js
{
  code: "STRING_CODE",          // e.g. ACK_PLAN_REQUIRED, PLAN_HASH_MISMATCH, REVIEW_INVALID,
                                // QUALITY_FAILED, GIT_ERROR, WORKSPACE_ERROR, MODEL_ERROR, CONFLICT
  message: "human readable text",
  phase: "plan" | "build" | "quality" | "review" | "finish" | "state" | "workspace" | "cli",
  category: "ENV" | "DEPENDENCY" | "TEST" | "IMPLEMENTATION" | "CONTEXT" | "REQUIREMENTS" | "TIMEOUT" | null,
  recoverable: true | false,
  details: { ... },             // structured extras (no secrets; capped)
  requestId: "req-...",
  executionId: "exec-..." | null
}
```
- `category` is reserved/null in PHASE 01; failure classification values are populated in PHASE 03.
- Worker CLI keeps human-readable console output and existing exit codes (`die(msg, code)` behavior is
  preserved); the structured error is recorded on the execution/request result (`error_json` later) and
  emitted with the failure event.
- HTTP errors keep `{error: "..."}` and add optional additive fields (`code`, `phase`, `recoverable`)
  only — existing clients/tests unaffected.
- Parallel's thrown `Error`s are converted at the boundary (worker CLI catch) into the same contract;
  messages stay meaningful.

---

## 9. Shared policy 7 — Final output identity

**Canonical identity object (artifact reference):**
```js
{
  executionId: "exec-...",
  strategy: "serial" | "parallel",
  branch: "agent/<requestId>",
  baseBranch: "master" | "...",
  baseCommit: "<sha>",
  identity: { kind: "commit" | "tree", sha: "<hex>" } | null,   // reviewed/final object
  commitSha: "<sha>" | null,     // when a commit exists
  treeSha: "<hex>" | null        // when a tree is recorded
}
```
**Rules**
- **Serial:** review computes the candidate tree **without mutating the real index** (temp index via
  `GIT_INDEX_FILE`, PHASE 01E) and records identity `{kind:'tree', sha}`. Finish verifies the working
  tree still produces the same tree hash, then commits and records `commitSha` + its `treeSha`; the
  finish guard requires `commit.treeSha === reviewed.tree.sha`.
- **Parallel:** build publishes `agent/<id>` at the staging commit and records identity
  `{kind:'commit', sha: parallelCommit}`; review binds to that commit; finish verifies branch head is
  still `parallelCommit` and records `commitSha = parallelCommit`.
- **Common invariants:** (1) review always references one identity; (2) any change after review makes
  the review stale (`reviewStatus=stale`) and blocks finish in both strategies; (3) finish records
  `integrationStatus=committed` (verified commit on request branch) and `workflowStatus=completed`;
  never sets `merged` (human-controlled, ADR-OPEN-05).
- **PHASE 01C** implements the identity helper, recording on both paths, and the finish verification
  rules using existing request fields (`reviewedTree`, `parallelCommit`, `branch`, `baseBranch`);
  **PHASE 01E** adds review-artifact binding and structured review storage.
- **PHASE 02** stores the same fields in `artifacts`/`executions`/`reviews` (`DATABASE-DESIGN-V2.md`
  §5.7–§5.11).

---

## 10. Shared policy 8 — Final review

- One review step for both strategies: same prompt rules file (`.agent/prompts/review-rules.md`), same
  review model (`route({kind:'review'})`), same diff limit (60,000 chars).
- **Structured review result** (PHASE 01E, contract in 01A):
  ```json
  {
    "verdict": "OK" | "BLOCKER",
    "summary": "string",
    "issues": [{ "severity": "blocker" | "major" | "minor", "file": "string?", "line": 0, "message": "string" }],
    "requirements": [{ "criterion": "AC-1", "status": "met" | "not_met" | "unclear", "note": "string?" }],
    "reviewedIdentity": { "kind": "commit" | "tree", "sha": "..." }
  }
  ```
- **Legacy compatibility:** parser first tries strict structured JSON (fenced or raw, validated against
  the contract); if absent/invalid, falls back to the existing first-line `VERDICT: OK|BLOCKER` rule
  (stored as `format: legacy_first_line`). If neither yields a valid verdict → review status `error`
  (never `passed`), finish forbidden (CS-07).
- **Artifacts:** review markdown keeps being written to `.agent/state/reviews/<id>.md` (compatibility);
  structured result is saved alongside (e.g. `.agent/state/reviews/<id>.json` — final path decided in
  01E) and linked to the reviewed identity.
- **Non-mutating serial review:** replace `git add -A` in `review` with a temporary index flow
  (`GIT_INDEX_FILE` in a temp dir: `git read-tree HEAD`/`add -A`/`write-tree`) so the user's index is
  never modified; parallel review stays read-only (diff `base..commit`).
- **Review errors:** provider failure or invalid output → `reviewStatus=error`, error contract recorded,
  no `review.passed` event; `finish` refuses unless a later valid review passes.
- Review prompt update (`.agent/prompts/review-rules.md`) is a prompt change, not a hook/settings change;
  it still requires the 01E approval and must keep the legacy `VERDICT:` line requirement fallback.

---

## 11. Shared policy 9 — Completion (finish invariants)

`finish` (or its refactored equivalent) enforces the same guard set in both strategies:
1. Request is in a reviewed state with `reviewStatus=passed` (verdict `OK`, structured or legacy).
2. Review identity matches the current artifact (serial: tree equality incl. untracked files via temp
   index; parallel: branch head == reviewed commit; otherwise stale → refuse with standard error).
3. Final commit exists on `agent/<id>` (serial creates it; parallel already has it).
4. `integrationStatus=committed`; `workflowStatus=completed`; `result` text states the branch and that
   it is **not merged**.
5. No merge, no push, no reset (golden rules and worker comments preserved).
6. Serial returns the project folder to `baseBranch` (existing behavior). Parallel does not need to
   switch branches; the folder stays on the base branch, which is existing behavior.
7. Memory learning hooks (`DISTILL.afterFinish`) run as today; failures never block completion.

**Human integration:** `ready_to_merge` may be derived/marked after completion; `merged` requires
`integration_evidence` (PHASE 02 table; marker command/UI scheduled later, not in PHASE 01). The
compat view still shows `done` for completed engineering requests (`STATE-MODEL-V2.md` §7).

---

## 12. Shared policy 10 — Workspace lifecycle ownership

**Rule.** The strategy that creates a workspace owns its cleanup, executed in a `finally` path after
success or failure.

| Resource | Owner | Cleanup |
|---|---|---|
| Serial branch switch `agent/<id>` | serial `runOnce` / `finish` | returns to `baseBranch` at finish (existing); on build failure stays on branch (existing behavior preserved; PHASE 03 recovery handles crash) |
| Temp git index for review | review step | always removed after review (temp dir under OS temp, unique per run) |
| Parallel task worktrees `task-<id>` under `.agent/state/parallel-workspaces/<id>` | `parallelBuild` | remove via existing `isolated-worktree-manager.remove` in `finally`; remove workspace dir when empty |
| Staging branch `agent009/stage-<runId>` | `parallelBuild` | delete after `agent/<id>` is published (or on failure) — **preserving `agent/<id>` safely** (it points at the published commit; deleting the staging ref does not remove the commit) |
| Request branch `agent/<id>` | request lifecycle | **never deleted by cleanup**; it is the deliverable |
| Logs under `.agent/state/runs/` | worker | retained (not workspace); retention policy later |

- Cleanup must be idempotent and must not mask the original error: cleanup failure is reported as a
  warning event and in the result text; the primary status remains `failed`/`built`.
- Cleanup is skipped only when a future recovery system owns the workspace (PHASE 03 defines
  resume/abort cleanup; not in PHASE 01).
- `parallel-status` output is corrected to be truthful: `parallelExecutionEnabled: true`,
  `workerIntegrationComplete: false` (until 01C parity is done) / `true` after 01C with a new
  `workerParityWithSerial: true`, keeping existing keys where harmless (F-PAR-003). Final flag wording
  decided in 01C tests.

---

## 13. Normalized execution result (contract, defined in 01A, produced in 01C)

```js
{
  executionId: "exec-...",
  requestId: "req-...",
  strategy: "serial" | "parallel",
  planId: "plan-...-v1" | "legacy-v1" | null,
  status: "built" | "failed" | "timed_out" | "cancelled" | "budget_exceeded",
  identity: { branch, baseBranch, baseCommit, identity: {kind, sha}, commitSha, treeSha },
  tasks: [{ taskId, status, attempts, model, usageRefs }],
  quality: [{ name, status, exitCode, logPath }],   // enum PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR
  error: { code, message, phase, category, recoverable, details } | null,
  startedAt, finishedAt,
  workspace: { ref, cleaned: true|false, cleanupWarning?: "..." }
}
```
- Serial and parallel populate every field; missing values are `null` or explicit `SKIPPED` — no
  silent omission.
- Persisted to `requests` fields during PHASE 01 (mapped onto existing names) and to normalized tables
  from PHASE 02 (`executions`, `execution_attempts`, `artifacts`, `quality_results`, `model_usage`).

---

## 14. Mapping to milestones

| Milestone | Parity work | Findings addressed |
|---|---|---|
| 01A | Contracts: execution result, review result, error, event; artifact identity shape | F-QP-002 (contract), F-EVT-001 (contract) |
| 01B | State transitions for execution/review/integration axes used by both strategies | F-SM-001..006 |
| 01C | Shared plan gate (existing fields), memory, routing/escalation, limits, errors, identity recording, result normalization, workspace cleanup, truthful `parallel-status`, worker-level parallel tests | F-PAR-001..004, F-MEM-003, F-RV-002 (identity/finish part), F-RT-001 (shared routing use) |
| 01D | Shared quality adapter + parity of required checks + repair/escalation parity | F-QP-001 (baseline), TD-11 |
| 01E | Structured review, legacy review fallback, non-mutating serial review, review artifacts, plan versioning/hash gate, finish invariants | F-RV-001, F-RV-003, F-RV-004, F-QP-003, F-MP-019 |
| PHASE 04 | Module moves into `core/execution`, provider/mock, event bus/store; behavior unchanged | F-DUP-001, F-MP-009 |
| PHASE 05 | Full quality engine + profiles; adapter becomes its stage runner | F-QP-001 full, F-HK-001 |

---

## 15. Parity test plan (all isolated, no real model calls; fake `CLAUDE_BIN` + temp git repos)

**Unit**
- Memory block helper returns identical text for equivalent serial step and parallel task.
- Route/escalation helper returns the same ladder; retry happens exactly once when model escalates.
- Error factory shape for every phase/code; human text preserved.
- Identity compare: tree vs commit, mismatch, missing, stale.
- Quality adapter enum mapping (`PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR`); `SKIPPED !== PASS`.
- Structured review parser: valid JSON, fenced JSON, invalid JSON, legacy `VERDICT:` fallback, invalid
  both → ERROR.
- Plan gate: approved+hash match, hash mismatch, unapproved, rejected/superseded.

**Integration (temp git repository + fake Claude script)**
- Serial happy path: approve → run-once → review → finish; branch `agent/<id>` committed; base branch
  restored; working tree clean; no index leakage.
- Parallel happy path: approve + hashed task plan → parallel-build → review → finish; `agent/<id>` at
  the staging commit; worktrees and staging ref removed; `git worktree list` clean; `git branch` has
  `agent/<id>` and no `agent009/stage-*`.
- Parity: same memory fixture appears in both captured prompts; both create `model_usage` entries per
  attempt; both produce normalized results with all fields.
- Failure paths: model failure triggers one escalation try in both; failing `taskCheck` fails both and
  records `FAIL`; review BLOCKER blocks finish in both; change-after-review blocks finish in both;
  invalid review output blocks finish in both.
- Cleanup-on-failure: parallel failure leaves no worktrees/staging refs; serial failure reports error
  with contract.
- `parallel-status` truthfulness test.

**Regression**
- All existing suites run unchanged: `.agent/ui/test/*` (21 files), `companion/test/run-all.js`,
  `tests/runner-hardening.test.js`, and existing parallel engine tests
  (`staged-parallel-integration-v15.test.js`, worktree/scheduler suites) — must stay green (except the
  3 known OPEN-01 settings-drift tests until resolved by the owner).

---

## 16. Open questions for the owner (beyond ADR-OPEN-06)

1. Should the baseline quality adapter in 01D also run `taskCheck` for serial single-build requests
   without a task DAG (currently skipped because `steps` is required), or only mirror existing DAG and
   parallel behavior? Proposed: mirror existing DAG behavior first; adding single-build checks is a
   separately testable change.
2. Should parallel task prompts include the full plan content or only the plan file reference (as serial
   DAG steps do)? Proposed: same reference line as serial; the plan file lives in the repository and the
   agent can read it.
3. Confirm that cleanup may delete worktrees/staging refs automatically after success/failure (deliverable
   branch is preserved) — proposed: yes, with warning events on cleanup failure.

**No implementation has been performed in PHASE 00.5.**
