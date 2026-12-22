> **Update 2026-12-22:** PHASE 01B is complete. The state machine is wired into `server.js`, `requests.js`,
> and `worker.js` through `.agent/tools/lifecycle.js`. See `reports/PHASE-01B-REPORT.md`. PHASE 01C (shared
> build policies), PHASE 01D (one quality check for both build paths), and PHASE 01E (acceptance criteria and
> structured reviews) are complete too; see their reports. The text below
> describes the end of PHASE 01A and is kept for the record.

# CURRENT_STATUS — end of PHASE 01A

**Date:** 2026-12-20
**Phase:** PHASE 01A — Architecture Contracts
**Mode:** NEW CONTRACT MODULES AND TESTS ONLY (no runtime source, hooks, settings, `CLAUDE.md`,
live state, memory, or existing tests modified; new modules are not wired to the live system)

## 1. Phase status

| Item | Status |
|---|---|
| PHASE 00 / 00.5 documents | PRESENT — preserved |
| PHASE 01A owner approvals | RECORDED — ADR-OPEN-03, ADR-OPEN-04 (with amendment), ADR-OPEN-05 APPROVED in `DECISIONS.md` §5–§6; D-013..D-021 |
| PHASE 01A contract modules | CREATED under `.agent/core/contracts/` (10 JS/JSON modules + 6 schemas) |
| PHASE 01A legacy fixtures | CREATED under `tests/fixtures/legacy-requests/` (18 synthetic records + manifest) |
| PHASE 01A contract tests | CREATED under `tests/contracts/` (10 files, 91 `node:test` cases) — all pass |
| Operational code (`worker.js`, `requests.js`, `server.js`) / hooks / settings / `CLAUDE.md` | UNCHANGED |
| Live state `.agent/state/` / `.agent/memory/` / worktrees / branches | UNCHANGED |
| Existing tests | UNCHANGED |
| Dependencies / database / Node runtime | NONE / NONE / Node v20.18.0 unchanged |
| Commits / merges / pushes | NONE |
| PHASE 01B | NOT STARTED — awaiting explicit `APPROVED: PHASE 01B` |

## 2. PHASE 01A deliverables

Under `.agent/core/contracts/`:

- `validate.js` — dependency-free JSON-Schema-subset validator (types, enums, required, properties,
  additionalProperties, items, min/max, uniqueItems, pattern, strict ISO-8601 UTC `date-time`,
  allOf/anyOf/oneOf/not, local `$ref`).
- `request-contract.js` + `schemas/request.schema.json` — legacy records (9-value `status`, optional
  fields) and canonical records (four axes + `workflowProfile`); mode `auto|legacy|canonical`;
  canonical mode requires all four axes and runs CS-01..CS-21.
- `workflow-profiles.js` + `workflow-profiles.json` + `schemas/workflow-profiles.schema.json` —
  Information / Documentation / Engineering profiles, kind defaults (`project`/`update` →
  Engineering; `hook`/`mode`/`skill` → Documentation; `other` → Information), per-profile specs and
  initial axes, amendment-aware classification through structured `changeFacts`, scope-change rule.
- `execution-result.js` + `schemas/execution-result.schema.json` — normalized shape per
  `EXECUTION-PARITY-SPEC.md` §13; quality statuses `PASS|FAIL|SKIPPED|NOT_APPLICABLE|ERROR`
  (`SKIPPED` is not `PASS`); `built` requires artifact identity, `error=null` and no FAIL/ERROR rows;
  `failed`/`timed_out`/`budget_exceeded` require a valid error contract.
- `review-result.js` + `schemas/review-result.schema.json` — structured review result bound to
  `reviewedIdentity`; legacy first-line `VERDICT:` fallback declared only (parsing stays in 01E);
  missing/invalid maps to `reviewStatus=error` by rule CS-07.
- `errors.js` + `schemas/error.schema.json` — standard error object factory/validator
  (`code`, `message`, `phase`, `category` nullable, `recoverable`, `details` ≤ 8192 bytes JSON,
  optional `requestId`/`executionId`), 20 standard codes, `fromThrown` boundary helper.
- `events.js` + `schemas/event.schema.json` — canonical envelope (`schemaVersion: '1.0'`, ISO UTC
  timestamp, `sequence`, `source`), catalog of 34 types (19 legacy + 15 added including
  `request.status.changed`), transition-event factory, 8192-byte data cap, legacy stream descriptors
  (`events.jsonl`, `worker-monitor.jsonl`) unchanged.
- `consistency-rules.js` — CS-01..CS-21 as executable pure predicates with a context object for
  transition/operation rules (CS-19 events, CS-20 `rowVersion` CAS, CS-21 adapter write guards);
  imported read-only legacy records guarded by CS-01/CS-14/CS-21 and exempt from transition rules.
- `index.js` — aggregates all modules and schemas (`CONTRACT_VERSION: '1.0'`).

Fixtures: `tests/fixtures/legacy-requests/` — 18 synthetic records shaped like observed legacy
status/verdict variants (`pending`, `awaiting_approval`, `approved`, `rejected`, `running`, `built`,
`reviewed` + `OK`/`BLOCKER`/`NONE`/missing verdict, `failed`, `done` project/skill/hook/update,
unknown status) plus `manifest.json` with `expectedProfile`, `interpretation`, `schemaValid`.
17 records validate in legacy mode; the unknown-status record is intentionally schema-invalid
(PHASE 01B adapter must tolerate it read-only with warnings).

## 3. Approved / still-open decisions

- **APPROVED (2026-12-20, for PHASE 01A+):** ADR-OPEN-03, ADR-OPEN-04 (with amendment: classify by
  actual nature of change, not only kind/name; software or agent-behaviour changes follow Engineering
  and its approvals; ambiguous requests require clarification), ADR-OPEN-05.
- **Still PROPOSED:** ADR-OPEN-01 (push-deny drift; 3 pre-existing failures remain), ADR-OPEN-02 (Node 24 /
  sqlite runtime, before PHASE 02), ADR-OPEN-06 (execution strategies, before PHASE 01C).
- **Still OPEN from PHASE 00:** OPEN-07, OPEN-08, OPEN-09, OPEN-10, OPEN-11.
- 01A decisions: D-016..D-021 (location under `.agent/core/contracts/`, purity/no wiring, review
  fallback, CS-02/CS-12 reconciliation, field shapes/`changeFacts`, verification results).

## 4. Test results (Node v20.18.0)

| Suite | Result |
|---|---|
| New contract tests `tests/contracts/*.test.js` (10 files) | **91 passed / 0 failed** |
| `companion/test/run-all.js` | 69 passed / 0 failed |
| `tests/runner-hardening.test.js` | PASS (normal output, bounded output, timeout) |
| `.agent/ui/test/*.test.js` (21 files) | 138 passed / 3 failed (141 cases) — same as PHASE 00 baseline |
| Coverage | NOT MEASURED |

The 3 agent-UI failures are the pre-existing OPEN-01 configuration drift, unchanged by 01A:
`installer.test.js` — "existing project settings and hooks are kept, and their hooks become managed"
(1); `workflow.test.js` — "the project settings deny pushing, merging, hard resets, and reading
secrets" and "the installer gives a new project the same permissions" (2). No new failures.

Contract test files: `validator`, `request-contract`, `workflow-profiles`, `execution-result`,
`review-result`, `error-contract`, `event-contract`, `consistency-rules`, `legacy-fixtures`,
`node20-smoke`.

## 5. Remaining limits / issues

- Contracts are not wired to any runtime module; no live behavior uses them yet (by design).
- The state machine, transition tables, guarded writer and `LegacyStateAdapter` do not exist yet
  (PHASE 01B). Unknown legacy status tolerance is specified in the fixture manifest only.
- Review parsing (structured JSON + legacy first-line fallback) is declared, not implemented
  (PHASE 01E). Execution result production is PHASE 01C.
- Classification by actual nature of change relies on callers supplying structured `changeFacts`
  (no NLP heuristics on free text or names); missing/conflicting/ambiguous facts require clarification.
- The error contract `details` 8192-byte cap is enforced by the factory; the schema validates object
  shape only (size must be checked at the boundary).
- The custom validator covers the JSON-Schema draft-07 subset used by these schemas, not the full spec.
- ADR-OPEN-01 unresolved: 3 pre-existing agent-UI failures remain until PHASE 01F.
- Stuck request `req-mvmdigak-gm` remains untouched/read-only.

## 6. PHASE 01B readiness

**READY FOR APPROVAL.** PHASE 01B can start after explicit `APPROVED: PHASE 01B`. It will consume:
`request-contract.js`, `workflow-profiles.js`, `consistency-rules.js`, `errors.js`, `events.js`, and
the fixtures/manifest. PHASE 01B is expected to modify `.agent/tools/worker.js`,
`.agent/tools/requests.js`, and `.agent/ui/server.js` per `PHASE-01-DETAILED-PLAN.md`; that requires
its own approval. No PHASE 01B work has started.
