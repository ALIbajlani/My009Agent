# PHASE 01A — Architecture Contracts — Report

**Date:** 2026-12-20
**Phase:** PHASE 01A — Architecture Contracts (approved separately: `APPROVED: PHASE 01A ONLY`)
**Working plan:** `development/V2-MASTER-PLAN-REVISED.md` (adopted by owner; original
`V2-MASTER-PLAN.md` preserved unchanged)
**Milestone spec:** `development/PHASE-01-DETAILED-PLAN.md` → PHASE 01A
**Mode:** new pure contract modules, schemas, workflow profiles, CS-01..CS-21 rules, synthetic legacy
fixtures, and isolated contract tests only. No runtime code, hooks, settings, `CLAUDE.md`, live state,
memory, or existing tests modified; new modules are not wired to the live system.

---

## 1. Owner approvals and scope

Owner message (recorded in `development/DECISIONS.md` §6 as D-013..D-021):

- `APPROVED: PHASE 01A ONLY.` PHASE 00 and PHASE 00.5 results adopted.
- `development/V2-MASTER-PLAN-REVISED.md` adopted as the working plan (D-014).
- Decisions adopted for this phase (D-015):
  - **ADR-OPEN-03** — four-axis request domain model; legacy records stay readable without mutation.
  - **ADR-OPEN-04 with amendment** — classify requests by the **actual nature of the change**, not
    only by request kind/name; any software change or change that affects agent behaviour follows the
    Engineering path and its approvals; ambiguous requests require clarification.
  - **ADR-OPEN-05** — structured review result with declared legacy first-line `VERDICT:` fallback;
    invalid/ambiguous review output never counts as `passed`.
- Scope executed: the 9 items requested (Request Contract, Workflow Profiles, Execution Result
Contract, Review Result Contract, Error Contract, Event Contract, CS-01..CS-21, Legacy Compatibility
Fixtures, Automated Contract Tests), under `.agent/core/contracts/` and `tests/contracts/`.
- Out of scope and **not started**: state machine, transition tables, `LegacyStateAdapter`, review
parser, quality adapter, wiring into `worker.js` / `requests.js` / `server.js`, database, PHASE 01B.

## 2. What was actually implemented

Contract version: `CONTRACT_VERSION = '1.0'` (`contractVersion` / `schemaVersion` fields in schemas and
envelope objects). All modules are CommonJS, dependency-free, pure (no filesystem, network, clock, or
state writes), Node 20 compatible (D-017).

### 2.1 Validator helper — `.agent/core/contracts/validate.js`
Dependency-free JSON-Schema draft-07 **subset** validator used by every contract module and schema:
types, enums, `required`, `properties`, `additionalProperties`, `items`, `minLength`/`maxLength`,
`minItems`/`maxItems`, `minimum`/`maximum`, `uniqueItems`, `pattern`, strict ISO-8601 UTC `date-time`,
`allOf`/`anyOf`/`oneOf`/`not`, and local `$ref` (e.g. error contract inside execution result). Returns
`{ valid, errors: [{ path, keyword, message }] }`.

### 2.2 Request Contract — `request-contract.js` + `schemas/request.schema.json`
- Legacy view: the existing 9-value `status` enum (`pending`, `awaiting_approval`, `approved`,
  `rejected`, `running`, `built`, `reviewed`, `failed`, `done`) plus existing optional fields
  (plan/task/parallel/review/usage etc.) and `legacy_extra` for unmodeled fields. Legacy records do
  **not** require the four axes.
- Canonical view: four axes (`workflowStatus`, `executionStatus`, `reviewStatus`,
  `integrationStatus`) with value sets from `STATE-MODEL-V2.md`, plus `workflowProfile`.
- `validateRequest(record, { mode: 'auto' | 'legacy' | 'canonical' })`; canonical mode requires all
  four axes and, when schema errors are empty, runs CS-01..CS-21 (`checkConsistency`).
- Helpers: `hasAxes`, `createInitialAxes`, `getAxes`, `AXES`, request kinds and status arrays.

### 2.3 Workflow Profiles — `workflow-profiles.js` + `workflow-profiles.json` +
`schemas/workflow-profiles.schema.json`
- Profiles: **Information**, **Documentation**, **Engineering** (per `WORKFLOW-PROFILES.md`).
- Kind defaults: `project` / `update` → Engineering; `hook` / `mode` / `skill` → Documentation;
  `other` → Information; hard-engineering kinds cannot be assigned a weaker profile.
- Per-profile specification (`PROFILE_SPECS`), allowed axes/values, initial axes, axis applicability.
- **ADR-OPEN-04 amendment implemented as structured `changeFacts`:** `modifiesProjectCode`,
  `modifiesAgentCode`, `affectsAgentBehavior`, `modifiesAgentConfig`, `readOnly`, `deliverableType`
  (`code | documentation | config | answer`), `ambiguous`, `certainty`, `summary`.
  `classifyRequest(request)` returns `{ status, profile, reasons, ... }`:
  - code / agent-code / agent-behaviour / agent-config changes (or a code/config deliverable) →
    Engineering regardless of the request name/kind;
  - ambiguous, conflicting, missing, or certainty-too-low facts, or a hard-engineering kind given a
    non-engineering fact set → `status: 'clarification_required'`, `profile: null`.
  - No free-text or name heuristics; callers must supply `changeFacts`.
- `classifyScopeChange(changeFacts)` → `continue | return_to_engineering_approval |
  clarification_required`.
- `validateProfileConfig(doc)` validates `workflow-profiles.json` against its schema **and**
  cross-checks: every kind default must be a declared profile **and** allowed for that kind; declared
  `allowedProfiles` entries must be declared profiles.
- `deriveProfile`, `allowedProfiles`, `validateProfileAssignment`, `isHardEngineeringKind`,
  `profileSpec`, `initialAxes`, `axisApplicability`.

### 2.4 Execution Result Contract — `execution-result.js` +
`schemas/execution-result.schema.json`
Shape per `EXECUTION-PARITY-SPEC.md` §13:
- `status`: `built | failed | timed_out | budget_exceeded | cancelled | interrupted`;
- `artifactIdentity` (nullable): `{ branch, baseBranch, baseCommit, identity, commitSha, treeSha }`;
- `quality`: rows `{ check, status, detail? }` with `status ∈ PASS | FAIL | SKIPPED | NOT_APPLICABLE |
  ERROR` — **`SKIPPED` is not `PASS`**;
- `error`: error contract or `null`; `planId` (nullable), timing/usage fields.
- Enforced invariants in the factory/validator: `built` requires artifact identity, `error === null`
  and no `FAIL`/`ERROR` quality rows; `failed` / `timed_out` / `budget_exceeded` require a valid error
  contract.

### 2.5 Review Result Contract — `review-result.js` + `schemas/review-result.schema.json`
- Structured shape: `{ verdict: 'OK' | 'BLOCKER', summary, issues[], requirements[],
  reviewedIdentity, schemaVersion?, format? }`
  - issue: `{ severity: 'blocker' | 'major' | 'minor', file?, line?, message }`
  - requirement: `{ criterion, status: 'met' | 'not_met' | 'unclear', note? }`
- `reviewedIdentity` binds the review to artifact identity (CS-05/CS-08).
- Legacy fallback **declared only** (`LEGACY_VERDICT_FORMAT`, first-line `VERDICT: OK|BLOCKER`);
  parsing stays in PHASE 01E (D-018). Missing/invalid review → `reviewStatus = error` by CS-07.

### 2.6 Error Contract — `errors.js` + `schemas/error.schema.json`
- Shape: `{ code, message, phase, category, recoverable, details, requestId?, executionId? }`.
- 8 phases (`plan`, `build`, `quality`, `review`, `finish`, `state`, `workspace`, `cli`), 7 categories
  (`ENV`, `DEPENDENCY`, `TEST`, `IMPLEMENTATION`, `CONTEXT`, `REQUIREMENTS`, `TIMEOUT`), 20 standard
  codes (e.g. `ACK_PLAN_REQUIRED`, `PLAN_HASH_MISMATCH`, `REVIEW_INVALID`, `REVIEW_BLOCKED`,
  `REVIEW_STALE`, `QUALITY_FAILED`, `GIT_ERROR`, `REJECTED_PLAN_EXECUTION`,
  `ARTIFACT_EVIDENCE_MISSING`, `LEGACY_RECORD_READ_ONLY`, `CONCURRENCY_CONFLICT`, …).
- `createError` (`TypeError` on invalid input, enforces `details` JSON ≤ 8192 UTF-8 bytes),
  `validateError`, `isErrorContract`, `fromThrown(thrown, { phase, ... })` boundary helper.

### 2.7 Event Contract — `events.js` + `schemas/event.schema.json`
- Canonical envelope: `{ eventId, schemaVersion: '1.0', type, requestId, executionId, taskId,
  timestamp, source, sequence, data }`.
- Catalog of **34 event types** = 19 legacy + 15 added (incl. `request.status.changed`,
  `plan.version.created`, `plan.superseded`, `review.error`, `review.stale`, `execution.paused`,
  `execution.resumed`, `execution.cancelled`, `execution.interrupted`, `integration.committed`,
  `integration.ready_to_merge`, `integration.merged`, `memory.rule.evaluated`,
  `memory.rule.renewed`, `memory.rule.retired`).
- Strict ISO-8601 UTC timestamps; `data` payload cap **8192 bytes**; `sequence`; `source` enum.
- `createEvent`, `createTransitionEvent`, `validateEvent`, `validateTransitionData`,
  `isKnownEventType`, `isIsoUtcTimestamp`, `generateEventId`.
- Legacy stream descriptors (`events.jsonl`, `worker-monitor.jsonl`) declared **unchanged**.

### 2.8 State Consistency Rules CS-01..CS-21 — `consistency-rules.js`
21 executable pure predicates, each `(state, ctx) → { ok, rule, errors[] }`, plus `checkRule`,
`checkConsistency(state, ctx)`, `RULES`, `RULES_BY_ID`, `RULE_IDS`:

| ID | Rule | ID | Rule |
|---|---|---|---|
| CS-01 | Profile/axis compatibility | CS-12 | Completion |
| CS-02 | Execution requires approval | CS-13 | Rejection |
| CS-03 | Plan gate | CS-14 | Legacy read-only |
| CS-04 | Artifact evidence | CS-15 | Cancellation order |
| CS-05 | Review bound to identity | CS-16 | Pause/resume |
| CS-06 | Blocked review | CS-17 | Interruption |
| CS-07 | Invalid review | CS-18 | Failure evidence |
| CS-08 | Stale review | CS-19 | Transition events |
| CS-09 | Committed requires verified review | CS-20 | Concurrency control |
| CS-10 | Ready to merge | CS-21 | No silent legacy rewrite |
| CS-11 | Human-controlled merge | | |

Context object supplies facts the record cannot carry: `transition(s)`, `events`,
`expectedRowVersion` / `nextRowVersion`, `interruptionEvidence`, `adapterOutput` / `adapterWrote` /
`wroteLegacyData` / `inputMutated`, `imported`, `currentPlanHash`, `executionAttemptOnRejectedPlan`.
Imported read-only legacy records are exempt from CS-02..CS-13 (except CS-14) and CS-15..CS-18.
Reconciliation: CS-02 allows `executionStatus = built` with `workflowStatus = approved` **or**
`completed` (so CS-12 can hold) — D-019.

### 2.9 Aggregator — `index.js`
`CONTRACT_VERSION: '1.0'`, exports `validate`, `errors`, `events`, `profiles`, `request`,
`executionResult`, `reviewResult`, `consistency`, `schemas`. No runtime module requires it.

### 2.10 Legacy Compatibility Fixtures — `tests/fixtures/legacy-requests/`
18 synthetic, sanitized JSON records shaped like the observed legacy status/verdict variants (no real
request text or private data) + `manifest.json` (157 lines; per-record `expectedProfile`,
`interpretation`, `schemaValid`):

- `pending`, `awaiting_approval`, `approved`, `rejected` (hook, skill), `running`, `built`, `failed`;
- `reviewed` × OK / BLOCKER / NONE / missing verdict;
- `done` × project / project without evidence / skill / hook / update;
- unknown legacy status.

17 records validate in legacy mode. `legacy-unknown-status.json` is intentionally schema-invalid
(`schemaValid: false`); the manifest records that the PHASE 01B adapter must tolerate it read-only
with warnings and preserve the unknown value. `done` records are interpreted as `legacy_completed`
(never `merged` / `committed`).

### 2.11 Automated Contract Tests — `tests/contracts/` (10 files, 91 `node:test` cases)

| File | Cases | Covers |
|---|---|---|
| `validator.test.js` | 6 | positive/negative validator cases, `$ref`, `anyOf`, date-time, patterns |
| `request-contract.test.js` | 10 | legacy + canonical validation, axis enums, profile field, CS via canonical mode |
| `workflow-profiles.test.js` | 11 | config validity, kind defaults, `changeFacts` classification, ambiguity → clarification, hard-kind conflict, scope-change, profile assignment |
| `execution-result.test.js` | 7 | required fields, quality statuses (`SKIPPED ≠ PASS`), built/failed invariants, malformed error |
| `review-result.test.js` | 5 | valid/invalid structured results, extra fields rejected by validator, legacy fallback declaration |
| `error-contract.test.js` | 7 | factory output, invalid inputs, 8192-byte details cap, `fromThrown` |
| `event-contract.test.js` | 8 | envelope fields, catalog, ISO UTC, payload cap, transition events, legacy streams |
| `consistency-rules.test.js` | 26 | every CS-01..CS-21 positive/negative paths, imported-legacy exemptions, CS-02/CS-12 together, CS-19/20/21 context |
| `legacy-fixtures.test.js` | 5 | manifest integrity, 17/18 validation, sanitization, unknown-status expectation |
| `node20-smoke.test.js` | 6 | schemas/modules load with Node 20 without any package; no `node_modules`/dependency required; pure modules expose no fs/network usage |

## 3. Files created and modified

### Created (new, untracked)
`.agent/core/contracts/` — 16 files:

| File | Lines |
|---|---|
| `validate.js` | 250 |
| `errors.js` | 163 |
| `events.js` | 216 |
| `workflow-profiles.js` | 295 |
| `workflow-profiles.json` | 100 |
| `request-contract.js` | 114 |
| `execution-result.js` | 90 |
| `review-result.js` | 65 |
| `consistency-rules.js` | 646 |
| `index.js` | 38 |
| `schemas/request.schema.json` | 230 |
| `schemas/execution-result.schema.json` | 149 |
| `schemas/review-result.schema.json` | 57 |
| `schemas/error.schema.json` | 45 |
| `schemas/event.schema.json` | 74 |
| `schemas/workflow-profiles.schema.json` | 117 |

`tests/contracts/` — 10 files: `validator.test.js` (85), `request-contract.test.js` (138),
`workflow-profiles.test.js` (184), `execution-result.test.js` (144), `review-result.test.js` (93),
`error-contract.test.js` (104), `event-contract.test.js` (136), `consistency-rules.test.js` (541),
`legacy-fixtures.test.js` (88), `node20-smoke.test.js` (82).

`tests/fixtures/legacy-requests/` — 18 fixture JSON files + `manifest.json`.

`development/reports/PHASE-01A-REPORT.md` — this report.

### Modified (documentation only, all under `development/`)
- `development/DECISIONS.md` — §6 approvals recorded: D-013 (PHASE 01A approved only), D-014
  (working plan adopted), D-015 (ADR-OPEN-03/04-amended/05), D-016 (location `.agent/core/contracts/`),
  D-017 (pure dependency-free modules, no wiring), D-018 (review legacy fallback declared, parsing in
  01E), D-019 (CS-02/CS-12 reconciliation), D-020 (field shapes, `changeFacts`, event catalog,
  review/execution shapes, error cap, CS context, `validateProfileConfig` cross-check), D-021
  (verification results).
- `development/PROGRESS.md` — PHASE 01A 100%, Overall V2 7% (1 of 15 implementation milestones,
  contracts only, not wired), PHASE 01A phase-log entry, next phase PHASE 01B.
- `development/CURRENT_STATUS.md` — rewritten for end of PHASE 01A (status, deliverables, decisions,
  test results, remaining limits, 01B readiness).
- `development/ROADMAP.md` — header status update and 01A table row marked COMPLETED (contracts only);
  PHASE 00/00.5 planning text otherwise preserved.

### Not modified (verified)
- `.agent/tools/worker.js`, `.agent/tools/requests.js`, `.agent/ui/server.js`, all other runtime code.
- `.agent/hooks/`, `.claude/settings.json`, `CLAUDE.md`.
- `.agent/state/`, `.agent/memory/` (live state and memory), worktrees, branches.
- All existing tests (`companion/test/`, `.agent/ui/test/`, `tests/runner-hardening.test.js`).
- `V2-MASTER-PLAN.md` (pre-existing untracked) and `.qoder/repowiki/knowledge/en/_index.yaml`
  (pre-existing modified, not touched by this phase).

## 4. Test results (actually executed with Node v20.18.0)

Node binary used: `C:\Users\LAB\AppData\Local\nvm\v20.18.0\node.exe` (`v20.18.0`). The PATH `node`
is an old v8 and the `.cmd` launcher is blocked by the sandbox shell guard, so the Node 20 binary was
invoked directly.

| Suite | Command | Result |
|---|---|---|
| New contract tests | `node --test tests/contracts/` | **91 passed / 0 failed** (10 files, exit 0, ~105 ms) |
| Companion | `node companion/test/run-all.js` | **69 passed / 0 failed** (exit 0) |
| Root runner hardening | `node tests/runner-hardening.test.js` | **PASS** — "async runner normal output, bounded output, timeout" (exit 0) |
| Agent-UI / tools | `.agent/ui/test/*` (21 files: 14 standalone scripts + 7 `node:test` files) | **138 passed / 3 failed** (141 cases) — identical to PHASE 00 baseline |

Per-file new contract counts: `consistency-rules` 26, `workflow-profiles` 11, `request-contract` 10,
`event-contract` 8, `error-contract` 7, `execution-result` 7, `node20-smoke` 6,
`validator` 6, `legacy-fixtures` 5, `review-result` 5 — total 91, all pass.

### Pre-existing failures (NOT caused by PHASE 01A)
The 3 agent-UI failures are the same OPEN-01 configuration-drift failures recorded in the PHASE 00
baseline (root cause commit `467933f` removed `Bash(git push *)` from `.claude/settings.json` deny
while tests still expect it):

1. `installer.test.js` — "existing project settings and hooks are kept, and their hooks become managed" (1)
2. `workflow.test.js` — "the project settings deny pushing, merging, hard resets, and reading secrets" (1)
3. `workflow.test.js` — "the installer gives a new project the same permissions" (1)

**New failures introduced by PHASE 01A: 0.** ADR-OPEN-01 remains PROPOSED; resolution is planned for
PHASE 01F with itemized approval.

### Issues encountered and fixed during 01A test authoring
- Execution-result test asserted the error path as `$.error.code`; the validator reports the `anyOf`
  wrapper at `$.error`. Test corrected to accept `$.error` or `$.error.*`.
- Review-result test expected the factory to throw on an extra field; factories copy only known
  fields by design. Test changed to assert `validateReviewResult(rawWithExtra).valid === false`.
- Workflow-profiles test exposed a genuine gap: `validateProfileConfig` accepted a kind default that
  is not allowed for that kind. The module was fixed to cross-check `kindDefaults` against
  `allowedProfiles` (D-020), and the test passes.
- After fixes, all 91 contract tests pass. No source file outside the new contract module was touched.

## 5. Constraints: how they were enforced and verified

| Constraint | Enforcement | Verification |
|---|---|---|
| No change to existing operational code | No edits to existing files outside `development/` | `git status --short` shows only untracked `.agent/core/`, `tests/contracts/`, `tests/fixtures/`, `development/`; no tracked runtime file modified |
| New components not wired to live system | No existing file requires `.agent/core/contracts/*`; modules are exported only via `index.js` | grep/require audit; `node20-smoke.test.js` loads them standalone |
| No edits to `worker.js`, `requests.js`, `server.js` | Untouched | `git status`; regression run of agent-UI suite unchanged |
| No edits to hooks, permissions, `CLAUDE.md` | Untouched | `git status`; the 3 settings-drift failures are identical pre-existing failures |
| No edits to live state or memory | Untouched; all tests use in-memory objects/temp fixtures only | `git status`; contract modules are pure (no fs/network in source) |
| No edits to old tests | Untouched | `git status`; companion 69/0 and root hardening PASS |
| No new libraries | Zero `require` of external packages; built-ins only where needed | `node20-smoke.test.js`; `package.json` unchanged |
| Node 20 compatibility | CommonJS ES5-style `var`/functions, no Node 22+ APIs | All suites run on Node v20.18.0 |
| No database | No DB/SQLite code or files | `git status`; no new binary/data files |
| No commit / merge / push | Not performed | `git log`/status unchanged; only working tree changes |
| PHASE 01B not started | No state-machine/adapter/transition code exists | `.agent/core/` contains only `contracts/` |
| Tests actually run, regressions isolated, old 3 failures distinguished | §4 above | Captured outputs with exit codes |

## 6. Deviations and decisions recorded (01A task 7)

- **D-016** — Owner-instructed location `.agent/core/contracts/` (schemas in `schemas/`) instead of
  `.agent/contracts/` in `PHASE-01-DETAILED-PLAN.md`; tests in `tests/contracts/`; fixtures in
  `tests/fixtures/legacy-requests/`.
- **D-017** — Modules are CommonJS, dependency-free, pure; not wired in 01A.
- **D-018** — Review contract supports structured JSON and declares the legacy `VERDICT:` fallback;
  parsing stays in 01E; invalid review → `error`, never `passed`.
- **D-019** — CS-02 allows `built` under `workflowStatus` `approved` or `completed` to reconcile with
  CS-12; other active execution states still require `approved`.
- **D-020** — Field/shape choices:
  - legacy `status` 9-value enum retained as compatibility view; canonical records use four axes;
  - `workflowProfile` optional on legacy (derived from kind), validated on canonical;
  - `schemaVersion: '1.0'` optional; `legacy_extra` reserved for unmodeled fields;
  - ADR-OPEN-04 amendment realized as structured `changeFacts`; ambiguous/conflicting/missing facts →
    `clarification_required`, `profile: null`; no text heuristics;
  - 34 event types (19 legacy + 15 added), `schemaVersion: '1.0'`, 8192-byte data cap; legacy streams
    unchanged;
  - review result optional `schemaVersion`/`format`; issue/requirement shapes as in §2.5;
  - execution result per `EXECUTION-PARITY-SPEC.md` §13 (`planId` nullable; identity wrapper);
  - error factory enforces `details` ≤ 8192 bytes (schema checks object shape only);
  - CS-19/20/21 use an explicit context object; imported read-only legacy records exempt from
    CS-02..CS-13 (except CS-14) and CS-15..CS-18;
  - `validateProfileConfig` rejects a kind default not allowed for that kind.
- **D-021** — Verification results summarized in §4.

## 7. Remaining issues and limits

- Contracts are **not wired** to runtime; nothing in the live system uses them yet (by design).
- No state machine, transition table, guarded writer, or `LegacyStateAdapter` exists yet (PHASE 01B).
  Unknown-status legacy tolerance is specified in the fixture manifest only.
- Review parsing (structured JSON + legacy first-line fallback) is declared, not implemented
  (PHASE 01E). Execution-result production is PHASE 01C. Quality adapter is PHASE 01D.
- Classification by actual nature of change depends on callers supplying structured `changeFacts`;
  there is deliberately no NLP/free-text heuristic. Missing or ambiguous facts yield
  `clarification_required`.
- Error `details` 8192-byte cap is enforced by the factory; direct schema validation checks shape
  only. Boundaries must use the factory.
- The custom validator implements the JSON-Schema draft-07 subset used by these schemas, not the full
  specification.
- ADR-OPEN-01 unresolved: the 3 pre-existing agent-UI failures remain until PHASE 01F.
- ADR-OPEN-02 (Node 24 / sqlite) and ADR-OPEN-06 (execution strategies) remain PROPOSED; not needed
  for 01B, ADR-OPEN-06 needed before 01C.
- OPEN-07..OPEN-11 from PHASE 00 remain open.
- Stuck request `req-mvmdigak-gm` remains untouched / read-only.
- No test-coverage measurement was taken (`NOT MEASURED`).

## 8. Readiness for PHASE 01B

**READY FOR APPROVAL.** PHASE 01B (State Machine) can start after explicit `APPROVED: PHASE 01B`.
01A supplies every contract 01B consumes:

- `request-contract.js` — four axes, validation entry (`mode: 'canonical' | 'legacy' | 'auto'`);
- `workflow-profiles.js` — profile specs, initial axes, `classifyRequest`, `classifyScopeChange`;
- `consistency-rules.js` — CS-01..CS-21 predicates + `checkConsistency(state, ctx)`;
- `errors.js` — error objects incl. `INVALID_TRANSITION`, `LEGACY_RECORD_READ_ONLY`,
  `CONCURRENCY_CONFLICT`, `PROFILE_FORBIDDEN`;
- `events.js` — envelope factory, `request.status.changed` and transition-event helpers;
- `tests/fixtures/legacy-requests/` + manifest — legacy shapes the adapter must interpret read-only.

PHASE 01B is expected to modify `.agent/tools/worker.js`, `.agent/tools/requests.js`, and
`.agent/ui/server.js` per `PHASE-01-DETAILED-PLAN.md`; that requires its own approval and itemized
review. **No PHASE 01B work has started.**

## 9. Rollback strategy

All 01A code is additive and unreferenced by runtime:

1. Delete `.agent/core/contracts/` (new; nothing requires it).
2. Delete `tests/contracts/` and `tests/fixtures/legacy-requests/`.
3. Revert the PHASE 01A doc updates (`DECISIONS.md` §6, `PROGRESS.md`, `CURRENT_STATUS.md`,
   `ROADMAP.md` status lines) and delete `development/reports/PHASE-01A-REPORT.md`.

No runtime call sites, data, hooks, settings, memory, or old tests exist to revert.

## 10. Change snapshot (`git status --short`)

```
 M .qoder/repowiki/knowledge/en/_index.yaml   (pre-existing, not touched by 01A)
?? .agent/core/                               (new: contracts only)
?? V2-MASTER-PLAN.md                          (pre-existing, not touched by 01A)
?? development/                               (PHASE 00/00.5 docs + 01A doc updates + this report)
?? tests/contracts/                           (new: 10 test files)
?? tests/fixtures/                            (new: legacy-requests fixtures + manifest)
```

No commit, merge, or push was performed.
