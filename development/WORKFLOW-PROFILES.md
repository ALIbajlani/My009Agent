# WORKFLOW-PROFILES — PHASE 00.5 design (PROPOSED)

> **STATUS: PROPOSED — pending human approval (ADR-OPEN-04). Not implemented.**
> Documentation/design only. No source, tests, settings, hooks, or live data changed.
> References: `ARCHITECTURE-DECISIONS-V2.md` (ADR-OPEN-04/05), `STATE-MODEL-V2.md`,
> `PHASE-01-DETAILED-PLAN.md` (01A, 01B), `V2-GAP-ANALYSIS.md` (F-SM-002, F-SM-003, F-SM-005,
> F-SM-006, F-SM-002, TD-46).

## 1. Why workflow profiles

Actual request kinds in code (`server.js REQUEST_KINDS`, `createRequest` L241–268):
`project`, `update`, `hook`, `mode`, `skill`, `other`.

Actual behavior (PHASE 00 CONFIRMED):
- Only `project`/`update` requests are executed by `worker.js` (`runOnce` selects `approved`
  project/update; `parallelBuild` requires `approved` + task plan).
- Non-project kinds never pass through plan approval in practice: `requests.js setStatus` L88–105
  blocks manual `done` only for `kind === 'project'`; live `skill`/`hook` records are `done`/`rejected`
  without `awaiting_approval`/`decidedAt`.
- Master plan §7 forced all requests through `planning → awaiting_approval → … → verified → committed
  → ready_to_merge → merged`, which is wrong for information/config/documentation requests and is the
  root cause of F-MP-002, F-SM-003 and TD-46.

Workflow profiles solve this by defining **process/governance lifecycles per kind of work**, while
keeping one shared domain model (four status axes, see `STATE-MODEL-V2.md`).

## 2. Terminology: two different "profile" concepts

| Term | Meaning | Where defined | Introduced |
|---|---|---|---|
| **Workflow profile** | Process/governance lifecycle shape for a request (what approvals, execution, review and integration are required) | This document | PHASE 00.5 (proposed) |
| **Project (quality) profile** | Tooling/language profile of a target project (`base`, `spfx`, `nodejs`, `react`, `python`), used by quality checks/hooks | Master plan PHASE 05 / F-HK-001 | PHASE 05 |

They are orthogonal: an Engineering request targeting an SPFx project uses workflow profile
`engineering` and project profile `spfx`. A Documentation request has a workflow profile only (no
project quality profile).

## 3. The three proposed workflow profiles

### 3.1 Information workflow

- **Purpose:** questions, analysis, exploration, status inquiries, read-only research.
- **Artifacts:** none persisted to target projects; response only (may be recorded on the request as
  `result` text).
- **Modifies project code:** never.
- **Approval:** none required (read-only).
- **Git integration:** none (`integrationStatus = not_applicable`).
- **Quality pipeline:** not applicable.
- **Lifecycle:** `pending → completed | rejected | cancelled` (workflowStatus); optional `planning`
  only if the user explicitly wants a recorded plan, which then requires `awaiting_approval → approved`
  (default off).
- **Memory/routing:** memory injection/routing not applicable (no model execution through the worker;
  work is done in normal agent conversation, unchanged from today).
- **Legacy kinds:** `other` (default). Historical `other` records in `done`/`rejected` map through the
  legacy adapter (see `STATE-MODEL-V2.md` §6).

### 3.2 Documentation workflow

- **Purpose:** produce or change non-project artifacts: documentation/reports/plans, agent
  configuration artifacts such as skills, modes, hook definitions.
- **Artifacts:** files under `.agent/` (skills, modes, prompts, etc.), docs/reports; no target project
  source modifications.
- **Modifies project code:** never (target project code). Changes to hooks or permission settings
  still require explicit itemized approval under golden rules 3/4 even though the workflow profile is
  Documentation.
- **Approval:** preserves today's fast-path by default: `pending → completed | rejected` (no plan
  required). Optional review/plan gate can be requested for larger changes; then
  `pending → planning → awaiting_approval → approved → completed`. A human or policy may require the
  gate for a specific request; default remains fast-path to preserve existing behavior.
- **Execution/review/integration axes:** `not_applicable` by default. Documentation can optionally use
  the shared quality adapter's "document checks" (e.g. lint of JSON/Markdown) only if explicitly
  enabled; not required by V2 baseline.
- **Git integration:** no branch/commit/merge lifecycle in V2; artifacts live in the workspace/agent
  directory and are committed by the human or normal development workflow.
- **Legacy kinds:** `skill`, `mode`, `hook`. Historical `done`/`rejected` records map to
  `legacy_completed`/`rejected`.
- **Risk guard:** a Documentation request that turns out to require target-project code changes must
  stop and follow the scope-change rule (§5).

### 3.3 Engineering workflow

- **Purpose:** change target project code (`project` = new project build; `update` = change to a
  finished project).
- **Artifacts:** branch `agent/<requestId>` in the target project, verified commit/tree; optional
  review markdown/JSON; quality results.
- **Approval:** mandatory plan approval: `pending → planning → awaiting_approval → approved`
  (`decideRequest` in control panel only; agent cannot self-approve). Only an approved plan version
  (matching hash) may execute.
- **Execution:** serial or parallel strategy — one lifecycle, shared policies
  (`EXECUTION-PARITY-SPEC.md`).
- **Review:** required; structured review result referencing the reviewed artifact identity; invalid
  review = `error`, not verified; changes after review make review `stale` and block finish.
- **Integration:** human-controlled merge. `uncommitted/not_integrated → committed → ready_to_merge →
  merged`; `merged` requires integration evidence or documented human confirmation. No auto-merge, no
  auto-push.
- **Legacy kinds:** `project`, `update` (fixed; cannot be reclassified to a lighter profile to bypass
  approval).

## 4. Profile selection and validation

| Request kind | Allowed workflow profile | Default | Can it be changed? |
|---|---|---|---|
| `project` | `engineering` only | `engineering` | No (hard rule; bypass attempts rejected) |
| `update` | `engineering` only | `engineering` | No |
| `skill` | `documentation` (or `information` if read-only query) | `documentation` | Yes at creation only by human, validated |
| `mode` | `documentation` (or `information`) | `documentation` | Yes at creation only |
| `hook` | `documentation` (or `information`) | `documentation` | Yes at creation only |
| `other` | `information`, `documentation`, `engineering` | `information` | Yes, explicit at creation; if `engineering`, full approval lifecycle applies and code-change execution requires a folder/scope consistent with `update`/`project` rules |

Additional rules:
- New field `workflowProfile` is stored on the request (optional in schema for legacy records; derived
  by `kind` when absent: `project|update → engineering`, `skill|mode|hook → documentation`,
  `other → information`).
- For `other` classified as `engineering`: plan approval and branch rules apply exactly as for
  `project`/`update`; the request must carry the target folder before execution.
- Profile is immutable after `approved` except by explicit human reclassification recorded with an
  event; downgrading an Engineering request to a lighter profile is never allowed.
- Backward compatibility: existing records without `workflowProfile` derive it from `kind`; no live
  record is rewritten (ADR-OPEN-03).

## 5. Scope-change rule (mandatory)

Any work discovered to require target-project modifications outside the request's approved scope must
return to the Engineering approval workflow:

1. Stop the current (Information/Documentation) work before modifying project files.
2. Create a new Engineering request (`update`/`project`) or explicitly reclassify (only upward,
   `information/documentation → engineering`) with a plan and human approval recorded.
3. Existing non-engineering request may be closed as `completed` (deliverable produced) or `cancelled`
   with a link/reference to the new Engineering request.
4. Hook/permission/`CLAUDE.md` edits remain separately gated by golden rules 3/4 regardless of profile.

## 6. Status-axis applicability per profile

Legend: ✓ used, — always `not_applicable`, ○ optional/limited.

| Axis | Information | Documentation | Engineering |
|---|---|---|---|
| `workflowStatus` | `pending → completed/rejected/cancelled` (optional planning/approval) | same fast-path; optional plan approval gate | full lifecycle (`pending → planning → awaiting_approval → approved/rejected → … → completed/cancelled`, `rework`) |
| `executionStatus` | — | — (○ if a gated change uses execution later; not in V2 baseline) | full (`not_started/queued/running/validating/built/paused/interrupted/waiting_for_user/failed/timed_out/budget_exceeded/cancelled`) |
| `reviewStatus` | — | — | full (`not_reviewed/reviewing/passed/blocked/error/stale`) |
| `integrationStatus` | — | — | full (`not_integrated/committed/ready_to_merge/merged`; `unknown_legacy` for imported history) |

`completed` means:
- Engineering: execution built + review `passed` + integration `committed`/`ready_to_merge`/`merged`
  (finish semantics preserved; exact parity spec in `EXECUTION-PARITY-SPEC.md`).
- Documentation/Information: deliverable/answer recorded; no execution/review/integration axes.

## 7. Preservation of existing behavior (user-approved)

- Fast-path for `skill`, `mode`, `hook`, `other` remains valid (no forced approval).
- `project` manual `done` stays blocked (only system completion after review/finish).
- `finishedProjects()` update targeting continues to recognize legacy `done` projects through the
  legacy adapter and new Engineering completed state (see `STATE-MODEL-V2.md` §7).
- Existing API responses/UI keep working through the derived compatibility view (ADR-OPEN-05).
- Existing tests `lifecycle-v14.test.js`, `workflow.test.js`, `control-panel.test.js` must remain
  green; no test rewriting in PHASE 00.5/01A unless tied to approved OPEN-01 decision.

## 8. Mapping legacy kinds/records to profiles (examples)

| Live record kind / legacy status | Derived workflow profile | Legacy interpretation |
|---|---|---|
| `project` / `done` | engineering | `legacy_completed` (not merged) |
| `project` / `reviewed` + `BLOCKER` (`req-mvmdigak-gm`) | engineering | `blocked` |
| `update` / `done` | engineering | `legacy_completed` |
| `skill` / `done` (×3) | documentation | `legacy_completed` |
| `hook` / `done` (×1) | documentation | `legacy_completed` |
| `hook` / `rejected` (×1) | documentation | `rejected` |

(Counts from PHASE 00 live observation; no live data changed.)

## 9. Acceptance criteria for implementation (later milestones)

- PHASE 01A: `request.schema.json` includes `workflowProfile` with validation rules and legacy default
  derivation; contract tests cover each kind/profile pair and forbidden combinations.
- PHASE 01B: state machine validates transitions per profile; Engineering requires approved plan;
  non-engineering cannot execute/commit; scope-change path enforced; legacy records adapt correctly.
- PHASE 01F: doctor reports profile distribution and any record with invalid/unknown profile.
- No change to existing non-project behavior; existing suites green per OPEN-01.

## 10. Open questions for the human owner (beyond ADR-OPEN-04 approval)

1. Should `other` default to `information` (proposed) or require explicit profile on creation? (Proposed
   default keeps existing creation flow simple and backward compatible.)
2. Should Documentation requests ever require plan approval by default (proposed: no — optional gate
   only, preserving current fast-path)?
