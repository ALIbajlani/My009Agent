# ARCHITECTURE-DECISIONS-V2 — PHASE 00.5 proposed decisions

> **PHASE 00.5 — DOCUMENTATION AND DESIGN ONLY.**
> **STATUS: ALL DECISIONS BELOW ARE `PROPOSED` AND PENDING FINAL HUMAN APPROVAL.**
> They are not applied. No application code, tests, hooks, permissions, runtime config, live state,
> memory, launcher, or `CLAUDE.md` was modified. `V2-MASTER-PLAN.md` is unchanged.
>
> Inputs: `V2-MASTER-PLAN.md`, `development/reports/PHASE-00-REPORT.md`, `development/DECISIONS.md`,
> `development/MASTER-PLAN-VALIDATION.md`, `development/V2-GAP-ANALYSIS.md`, `development/STATE_MODEL.md`,
> `development/TECHNICAL_DEBT.md`. PHASE 00 evidence is reused, not re-measured.
>
> Related design documents: `STATE-MODEL-V2.md`, `WORKFLOW-PROFILES.md`, `EXECUTION-PARITY-SPEC.md`,
> `DATABASE-DESIGN-V2.md`, `MASTER-PLAN-RECONCILIATION.md`, `PHASE-01-DETAILED-PLAN.md`,
> `TRACEABILITY-MATRIX.md`, `V2-MASTER-PLAN-REVISED.md`.

---

## 0. Decision record format and approval protocol (resolves F-MP-016)

Each decision has: **ID**, **Status** (`PROPOSED` / `APPROVED` / `REJECTED` / `SUPERSEDED`), **Context**,
**Proposed decision**, **Rationale**, **Impact**, **Owner decision required**, **Evidence**.

Approval protocol (proposed):
1. A human `APPROVED` for a phase/milestone must list the decision IDs it approves (e.g. "APPROVED:
   ADR-OPEN-01..06" or "APPROVED: PHASE 01A only").
2. Any change touching hooks, permission settings (`.claude/settings.json`), or `CLAUDE.md` requires a
   separate, explicit, itemized approval naming the file and the diff intent (golden rules 3 and 4).
3. Approval outcomes are recorded in `development/DECISIONS.md` with date and decision ID; the decision
   status here changes from `PROPOSED` to `APPROVED` only when the owner explicitly confirms it.
4. No phase or milestone starts without explicit approval (golden rule 10).
5. Golden rule 5: any new dependency must be justified in `DECISIONS.md` before installation.

---

## ADR-OPEN-01 — Human-controlled publication

**Status:** PROPOSED (owner decision required)
**Replaces open question:** `OPEN-01` in `development/DECISIONS.md`

### Context
- Live `.claude/settings.json` `permissions.deny` no longer contains `Bash(git push *)`; commit
  `467933f` ("chore: allow git push for the agent") removed it.
- Tests still assert the deny entry: `.agent/ui/test/installer.test.js` L107 and
  `.agent/ui/test/workflow.test.js` L192, L203 → **3 failing baseline tests**.
- `README.md` / `AGENT_GUIDE.md` still claim push is denied; `worker.js` L12 comment states the worker
  never pushes, merges, or resets.
- Baseline (Node v20.18.0, PHASE 00): companion 69/0; root hardening PASS; agent-UI 138 passed / 3 failed.

### Proposed decision
- **The target agent workflow is human-controlled publication.** Automatic publication to remote
  repositories (push, PR creation, remote merge) is **not** part of the target agent workflow.
- Execution ends at a verified local artifact (branch/commit ready for human review). Publication and
  merge remain human actions (see ADR-OPEN-05).
- **Required owner decision (exact question):**
  > OPEN-01: Should the agent be prevented from running `git push` by restoring `Bash(git push *)` to
  > `.claude/settings.json` `permissions.deny` (option A), or should the current settings be kept and the
  > tests/docs updated to state push is human-only by convention (option B)?
- **Recommendation (proposed):** Option A — restore the deny entry when the owner approves a settings
  change (golden rule 4), because it matches the documented workflow, the worker comment, and the
  existing assertions. If the owner prefers Option B, the 3 test assertions and the README/AGENT_GUIDE
  claims must be updated in the same approved change set.

### Impact documented (not applied in this phase)
| Area | Option A (restore deny) | Option B (keep settings) |
|---|---|---|
| `.claude/settings.json` | add `Bash(git push *)` to deny (requires explicit approval) | unchanged |
| Existing tests | 3 tests pass unchanged | 3 tests must be updated to new policy (requires approval in phase 01A/01F) |
| Docs `README.md` / `AGENT_GUIDE.md` | align after approval (phase 10 or approved earlier) | update push policy wording (phase 10 or approved earlier) |
| `install-agent.js` | existing `mergePermissions` behavior unchanged | unchanged |
| Worker behavior | unchanged (worker already never pushes) | unchanged |
| Baseline expectation | agent-UI 141/141 pass | agent-UI 141/141 pass only after approved test updates |

### Explicitly not done in PHASE 00.5
- No permission, hook, settings, test, launcher, or documentation-outside-`development/` change.
- No change to `.claude/settings.json`.

### Dependencies
Blocks a clean green baseline for PHASE 01A/01F. Does not block writing contracts (01A design) but
blocks asserting "existing tests green" until resolved.

### Acceptance criteria for the decision
Owner records `APPROVED: ADR-OPEN-01 option A|B` in `development/DECISIONS.md`; the corresponding
change is scheduled in a milestone with explicit approval; the agent-UI suite is rerun and produces
141 passed / 0 failed, or a documented updated expectation.

---

## ADR-OPEN-02 — Supported Node.js LTS agent runtime (Node 24 preferred) with `node:sqlite`

**Status:** PROPOSED (owner decision required before PHASE 02; not required for PHASE 01A–01F contracts)
**Replaces open question:** `OPEN-02` in `development/DECISIONS.md`

### Context (PHASE 00 measured facts)
- PATH `node` = **v8.17.0** (cannot run current tests/tools).
- `node-agent009.cmd` pins **v20.18.0** (launcher runtime; README says Node 20+). v20.18.0 has **no**
  `node:sqlite` (`ERR_UNKNOWN_BUILTIN_MODULE`).
- **v24.18.0** is installed on this machine and provides `node:sqlite`.
- The agent tools/UI/hooks declare **no external dependencies** (Node builtins only).
- Target projects may be legacy SPFx projects with their own much older Node toolchains.

### Proposed decision
1. The **agent runtime** targets a supported Node.js LTS line, with **Node 24 LTS as the preferred
   candidate**, and evaluates/uses native `node:sqlite` (no native third-party module if possible).
2. **Agent runtime is independent from target project runtime.** The agent may run on Node 24 while a
   target project builds/tests on its own Node version; all project commands run with the project's
   environment; no assumption that target projects share the agent's Node.
3. Hooks and scripts must be validated on the chosen runtime before any launcher change. Any Node
   upgrade, launcher change (`node-agent009.cmd`), or dependency addition requires a separate explicit
   approval and occurs in the storage/ops phase (PHASE 02 or later), **not** in PHASE 00.5 or 01A–01F.
4. If Node 24 causes any compatibility problem in hooks/tests/companion, fall back to evaluating a
   justified native SQLite module (golden rule 5) or adapt; decision recorded before PHASE 02 starts.

### Required owner decision
> OPEN-02: Approve Node 24 LTS as the supported agent runtime candidate with native `node:sqlite`,
> keeping target-project runtime separate; schedule the actual runtime/launcher change for PHASE 02
> after a compatibility check.

### Impact documented (not applied)
- `node-agent009.cmd`, README runtime documentation, doctor runtime checks (PHASE 01F reports runtime,
  does not upgrade it).
- Tests currently run on v20.18.0; verification on v24.18.0 is **NOT RUN** in PHASE 00/00.5 and must be
  performed as an approved check in PHASE 02 (or earlier approved compatibility check).
- No dependency installed; no Node upgrade; no launcher edit in this phase.

### Dependencies
PHASE 02 database implementation, database design finalization, installer/runtime docs (PHASE 10).

### Acceptance criteria
Owner approves runtime target; compatibility verification evidence recorded; PHASE 02 uses the agreed
engine without adding unjustified dependencies; doctor reports the effective agent runtime.

---

## ADR-OPEN-03 — Non-destructive backward compatibility via `LegacyStateAdapter`

**Status:** APPROVED by owner 2026-12-20 for PHASE 01A and later (see `DECISIONS.md` §5–§6)
**Replaces open question:** `OPEN-03` in `development/DECISIONS.md`

### Context
- Live `.agent/state/requests.json` (9 records): `done` ×7 (4 non-project: 3 `skill` + 1 `hook`;
  3 `project`/`update`), `reviewed` ×1 (`project`, verdict `BLOCKER`, request `req-mvmdigak-gm`),
  `rejected` ×1 (`hook`).
- Live records have heterogeneous fields (union observed: `id, kind, name, text, status, createdAt,
  updatedAt, result, folder, decidedAt, branch, baseBranch, usage, model, routing, verdict,
  taskPlanFile, taskPlanStatus, taskCount, taskPlanHash, completedTasks`; code-only fields include
  `reviewedTree, parallelStaged, parallelCommit, parallelBaseCommit, parallelWorkspace, taskCheck,
  affectedFiles`).
- Historical `done` conflates serial committed output and parallel staged output; it never proves
  merging. The merge is manual by design.

### Proposed decision
1. **Non-destructive, read-only compatibility**: V2 loads and interprets legacy records without
   rewriting, deleting, or normalizing stored data in place. Original stored status and historical
   fields remain preserved (in the JSON store during transition, and as immutable legacy evidence in
   the future database).
2. **Design a `LegacyStateAdapter`** that maps a stored record to a logical interpretation plus a
   conservative projection onto the new status axes (`STATE-MODEL-V2.md`). It never mutates input.
3. **Proposed logical interpretation (explicit):**
   | Stored legacy status | Logical interpretation | Notes |
   |---|---|---|
   | `done` | `legacy_completed` | Imported-only terminal interpretation. **Never interpreted as `merged`.** |
   | `reviewed` + verdict `BLOCKER` | `blocked` | Review blocked; no rework flow existed historically. |
   | `reviewed` + verdict `OK` | `reviewed` | Subject to existing evidence (`reviewedTree`, branch/commit fields, `verdict` string); not assumed committed or merged. |
   | `reviewed` + missing/other verdict (`NONE`) | `reviewed` (unverified) | No valid verdict evidence; finish must remain blocked. |
   | `rejected` | `rejected` | Preserved as stored. |
   | `pending`, `awaiting_approval`, `approved`, `running`, `built`, `failed` | same name | 1:1 interpretation. |
   | Any unrecognized value | `unknown` | Preserved, transitions rejected, reported in doctor diagnostics; never throws on load. |
4. Live data is **not** modified in PHASE 00.5, PHASE 01, or later without an explicit human-approved
   operation and a backup (golden rule 6).
5. When the database migration is implemented (PHASE 02+), unknown/extra legacy fields are preserved
   verbatim (e.g. `legacy_extra_json`), and original `status` is kept as immutable imported evidence.

### Required owner decision
> OPEN-03: Approve the non-destructive `LegacyStateAdapter` approach and the interpretation table above
> (especially `done → legacy_completed`, never `merged`; `reviewed+BLOCKER → blocked`;
> `reviewed+OK → reviewed` subject to evidence; live data untouched).

### Impact documented
- No change to `.agent/state/requests.json`; no change to UI/CLI behavior yet.
- `finishedProjects()` compatibility: engineering `update` targets must continue to recognize legacy
  `done` projects through the adapter (see `STATE-MODEL-V2.md` §7).
- Existing tests expecting literal status strings must remain green; API compatibility view is derived.
- PHASE 01B implements the adapter + tests; PHASE 02 migration consumes it.

### Dependencies
`STATE-MODEL-V2.md`; PHASE 01B state machine; PHASE 02 migration.

### Acceptance criteria
Adapter unit tests cover every legacy status combination in the live union, unknown values, and
read-only guarantee (input object deep-equal after adapt); live-shaped fixture loads without mutation;
no `merged` inferred from `done`; existing suites unchanged.

---

## ADR-OPEN-04 — Workflow profiles instead of one forced engineering lifecycle

**Status:** APPROVED WITH AMENDMENT by owner 2026-12-20 for PHASE 01A and later (see `DECISIONS.md` §6)
**Replaces open question:** `OPEN-04` in `development/DECISIONS.md`

**Owner amendment (2026-12-20):** requests are classified by the **actual nature of the change**, not
only by the request name/kind. Any software change or change affecting agent behaviour follows the
Engineering path and its approvals. Ambiguous requests require clarification before classification
(see `.agent/core/contracts/workflow-profiles.js`: `classifyRequest`).

### Context
- Existing request kinds: `project`, `update`, `hook`, `mode`, `skill`, `other` (`server.js`
  `REQUEST_KINDS`; `createRequest` L241–268).
- Non-project kinds bypass approval today: `requests.js setStatus` L88–105 blocks manual `done` only
  for `kind === 'project'`; live evidence shows `skill`/`hook` records in `done`/`rejected` with no
  `awaiting_approval` or `decidedAt`.
- Master plan §7 assumed every request passed planning → approval → execution; this does not match
  real usage. Live `other` may mean anything; engineering code changes must never bypass approval.

### Proposed decision
1. Introduce **workflow profiles** (process/governance profiles), separate from PHASE 05 **project
   quality profiles** (language/tooling profiles):
   - **Information workflow** — read-only questions/analysis/status; no artifact, no code.
   - **Documentation workflow** — produces document/configuration artifacts (skills, modes, hooks
     definitions, reports) without modifying target project code; preserves existing fast-path.
   - **Engineering workflow** — modifies project code (`project`, `update`), full approval + execution
     + quality + review + integration lifecycle; human-controlled merge.
2. **Mapping to actual request kinds (proposed):**
   | Kind | Default workflow profile | Notes |
   |---|---|---|
   | `project` | Engineering | Fixed; cannot use fast-path. |
   | `update` | Engineering | Fixed; target must be a finished project (`finishedProjects` compatibility via adapter). |
   | `skill` | Documentation | Existing fast-path `pending → completed/done` preserved. |
   | `mode` | Documentation | Existing fast-path preserved. |
   | `hook` | Documentation | Existing fast-path preserved; any hook/permission file change still needs explicit approval per golden rule 4. |
   | `other` | Information (default) | If it requires producing a persistent artifact → Documentation; if it requires project code modification → must be reclassified/created as Engineering with approval. |
3. **Scope-change rule:** any work discovered to require target-project modifications cannot continue
   under Information/Documentation; it must return to the Engineering approval workflow (new plan
   version + human approval as `project`/`update`, or a new Engineering request). No implicit profile
   escalation.
4. **Preserve existing user-approved behavior:** current non-project fast-path behavior remains valid;
   existing statuses map to `completed`/`legacy_completed` per profile without forcing retroactive plans
   or approvals.

### Required owner decision
> OPEN-04: Approve the three workflow profiles, the kind→profile mapping, the scope-change rule, and
> preservation of the existing non-project fast path (no forced retrofit of historical records).

### Impact documented
- `request.schema.json` (PHASE 01A) gains `workflowProfile` (derived default from `kind` for legacy
  records; explicit or validated for new ones).
- State machine permits profile-specific transitions (`STATE-MODEL-V2.md`); non-engineering profiles do
  not use execution/review/integration axes.
- No UI/CLI change in PHASE 00.5.

### Dependencies
`WORKFLOW-PROFILES.md`, `STATE-MODEL-V2.md`, PHASE 01A/01B.

### Acceptance criteria
Schema validates profiles; state machine rejects Engineering bypass attempts; legacy non-project
records interpret correctly; scope-change path requires Engineering approval; unit tests per profile.

---

## ADR-OPEN-05 — Human-controlled merge and a four-axis domain model

**Status:** APPROVED by owner 2026-12-20 for PHASE 01A and later (see `DECISIONS.md` §5–§6)
**Replaces open question:** `OPEN-05` in `development/DECISIONS.md`

### Context
- `worker.finish` (serial and parallel) deliberately never merges; final message "Branch not merged".
- Master plan §7 has a single `status` enum mixing approval, execution, review, and git integration,
  with `merged` having no producer and serial/parallel `committed` timing differing.
- Live `done` conflates serial committed/ready and parallel staged states.

### Proposed decision
1. **Human-controlled merge:** execution completion and Git integration are separated. The system
   never merges or pushes automatically. A `merged` integration state requires **integration evidence**
   or a **documented human confirmation** (e.g. merged commit SHA + method `manual`/`detected` +
   actor/note recorded as evidence).
2. **Domain model with four authoritative status axes** (single source of truth, no duplicated
   `status` column):
   - `workflowStatus` — governance/plan lifecycle.
   - `executionStatus` — execution/quality/run control.
   - `reviewStatus` — review outcome against a specific artifact identity.
   - `integrationStatus` — git acceptance/merge state.
   Exact value sets, transitions, consistency constraints and legacy mapping are defined in
   `STATE-MODEL-V2.md`.
3. **Consistency constraints** enforce ordering (e.g. `reviewStatus=passed` requires a built artifact
   and matching reviewed identity; `integrationStatus=committed` requires `reviewStatus=passed` with
   matching tree/commit; `merged` requires evidence plus `ready_to_merge`). Invalid combinations are
   rejected by the state machine.
4. **No redundant source of truth:** the legacy single `status` string is not maintained as a second
   authoritative field. During transition, a **derived compatibility view** (`legacyStatusView`) is
   computed for existing API/UI/tests from the axes and preserved legacy data; imported legacy status
   is retained only as immutable evidence.

### Required owner decision
> OPEN-05: Approve human-controlled merge with explicit evidence/confirmation, and approve the
> four-axis domain model (workflow/execution/review/integration) with derived legacy compatibility view.

### Impact documented
- State machine (PHASE 01B) validates axes + cross-axis guards; UI/CLI responses keep legacy-compatible
  fields during transition.
- `merged` is only set through an explicit human-triggered marker/confirmation flow (scheduled later;
  no producer exists today and none is added in PHASE 00.5/01).
- No change to live data or worker merge policy.

### Dependencies
`STATE-MODEL-V2.md`, PHASE 01B, dashboard/integration marker (PHASE 08), database evidence tables.

### Acceptance criteria
Unit tests prove invalid axis combinations are rejected; `merged` cannot be set without evidence;
`done` never maps to `merged`; legacy API compatibility view matches existing tests; finish checks
align with artifact/review identity in `EXECUTION-PARITY-SPEC.md`.

---

## ADR-OPEN-06 — Two execution strategies, one lifecycle

**Status:** PROPOSED (owner decision required)
**Replaces open question:** `OPEN-06` in `development/DECISIONS.md`

### Context
- Serial execution (`runOnce`) and parallel execution (`parallelBuild` + staged parallel engine)
  currently differ: parallel lacks memory rules injection, escalation retry, prompt parity, and quality
  checks; serial review stages the index; parallel review uses `parallelCommit`; worktrees/staging
  branches are not cleaned up; `parallel-build` is opt-in CLI with preconditions and no worker-level
  tests.
- Existing parallel modules are real, tested at engine level, and must be preserved.

### Proposed decision
1. **Two execution strategies (serial, parallel), one lifecycle** — both produce the same normalized
   execution result, follow the same state transitions, and satisfy shared policies.
2. **Keep existing serial and parallel implementation components**; do not rewrite
   `task-planner`, `task-decomposer`, `safe-scheduler`, `staged-parallel-integration`,
   `isolated-worktree-manager`, `worktree-file-guard`, `async-claude-runner`. In PHASE 01C they are
   reused behind shared helpers; full ownership extraction stays PHASE 04.
3. **Shared policies** (detailed in `EXECUTION-PARITY-SPEC.md`):
   Approved plan, applicable memory, model routing, execution limits, error reporting, final output
   identity, quality results, final review, completion, workspace lifecycle.
4. **PHASE 01C** implements guarantees by making both strategies call shared helpers (policy adapter
   layer) without relocating modules; **PHASE 04** owns the final `core/execution` extraction.

### Required owner decision
> OPEN-06: Approve "two strategies, one lifecycle" with shared parity policies implemented incrementally
> in PHASE 01C/01D/01E, preserving existing parallel engine modules and CLI flags.

### Impact documented
- `worker.js` call sites change in 01C/01D/01E to use shared helpers; parallel CLI preconditions and
  flags preserved.
- Parallel path gains memory injection, escalation retry, shared prompt content, minimal quality
  checks, normalized results and workspace cleanup at 01C/01D.
- No module moves or rewrites in PHASE 01; no new dependencies.

### Dependencies
`EXECUTION-PARITY-SPEC.md`; PHASE 01C/01D/01E; PHASE 04 engine extraction.

### Acceptance criteria
Parity tests with fake Claude/mock commands show serial and parallel receive equivalent plan/memory/
routing inputs, produce normalized results, run equivalent required checks, clean up worktrees/staging
refs, and enforce the same review/finish identity rules; existing parallel engine tests remain green.

---

## Summary status of OPEN-01..OPEN-06 (all PROPOSED)

| ID | Proposed decision (short) | Status | Owner approval needed by | Blocking effect if unapproved |
|---|---|---|---|---|
| OPEN-01 | Human-controlled publication; resolve push-deny drift (recommend Option A restore deny) | PROPOSED | Before PHASE 01F regression baseline (ideally before 01A) | 3 tests remain failing; docs contradicted |
| OPEN-02 | Node 24 LTS preferred agent runtime + `node:sqlite`; agent runtime independent from target projects | PROPOSED | Before PHASE 02 | PHASE 02 storage engine undecided |
| OPEN-03 | Non-destructive `LegacyStateAdapter`; mapping table; never infer merged from `done` | PROPOSED | Before PHASE 01B implementation | Legacy-compatible state machine cannot be finalized |
| OPEN-04 | Workflow profiles (Information/Documentation/Engineering) mapped to actual kinds; preserve fast-path | PROPOSED | Before PHASE 01A/01B | Schema/state machine profile rules undecided |
| OPEN-05 | Human-controlled merge + four-axis model; evidence required for `merged`; derived legacy view | PROPOSED | Before PHASE 01A/01B | Domain model/state persistence undecided |
| OPEN-06 | Two strategies, one lifecycle; shared policies; no parallel module rewrite | PROPOSED | Before PHASE 01C | Execution parity scope undecided |

**No decision in this document is approved. No application change has been made.**
