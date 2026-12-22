# PHASE 01F REPORT — Doctor and Stabilization

**Date:** 2026-12-22
**Status:** COMPLETED. This closes PHASE 01 (01A to 01F).
**Approval:** the owner said to continue ("اكمل") when asked whether to start PHASE 01F, in the session of 2026-12-22.

## 1. What was done

- New `.agent/tools/doctor.js`: a read-only health check. It writes nothing and repairs nothing.

| Check | Result |
|---|---|
| `node` | The Node version. A warning below Node 18, which `parallel-build` and the `node:test` suites need. It also says whether `node:sqlite` is available, as information for PHASE 02. |
| `git` | Fails when git is not on the path. |
| `claude` | Looks for the `claude` command, or `CLAUDE_BIN`. It does not start it. |
| `hooks` | Every `node <script>` hook in `.claude/settings.json` must point to a file that exists. |
| `state` | `requests.json` must be readable JSON. Records the state machine does not understand are listed as a warning. |
| `stuck` | A request that has been `running` for more than two hours is listed as a warning. |
| `database` | `SKIPPED` until PHASE 02. |

- Exit code 0 when ready (warnings allowed), 1 when a check failed. `--json` prints the report as JSON.
- New `.agent/ui/test/doctor.test.js`: 5 cases on temporary folders.

## 2. Decisions

- **D-042 One test file.** The plan listed a unit and an integration test file under `tests/`. There is one file in `.agent/ui/test/`, as in 01B to 01E.
- **D-043 No separate matrix and milestone documents.** The regression matrix is section 3 of this report.
- **D-044 ADR-OPEN-01 was already closed.** The owner allowed pushing and the three tests were changed in PHASE 01B (D-026). Nothing was left to apply here.
- **D-045 A stuck request is a warning, not a failure.** The doctor reports it. Recovery is PHASE 03.

## 3. Regression matrix (Node v20.18.0, 2026-12-22)

| Suite | Result |
|---|---|
| `.agent/ui/test/*.test.js` (26 files) | all pass |
| of which `lifecycle` (01B) | 8 passed |
| of which `parity` (01C) | 7 passed |
| of which `quality` (01D) | 9 passed |
| of which `review` (01E) | 10 passed |
| of which `doctor` (01F) | 5 passed |
| `tests/contracts` and `tests/state-machine` (01A, 01B) | 148 passed, 0 failed |
| `tests/runner-hardening.test.js` | pass |
| `companion/test/run-all.js` | 69 passed, 0 failed |

Node v8.17.0: `doctor.test.js` passes (5). The suites that need `node:test` or Node 18 do not run there, as before.

The live `.agent/state/requests.json` has the same hash before and after the suites and after a run of the doctor on the real agent. The doctor reports the real agent as READY.

Correction: the reports of 01C, 01D, and 01E counted one test file too many (24, 25, 26). The right counts were 23, 24, 25. They are corrected.

## 4. Runtime compatibility (ADR-OPEN-02)

- Node v20.18.0 (the `node-agent009.cmd` runtime): everything passes. `node:sqlite` is not available.
- Node v8.17.0 (the system `node`, which runs the hooks): the hooks, `requests.js`, the serial worker, and the doctor work. The parallel build does not.
- Node v24.18.0: correction, it was already installed by nvm. After the owner's approval (2026-12-22) all suites were run on it and pass, `node:sqlite` works (SQLite 3.53.1), and `node-agent009.cmd` now points to it. The system `node` is unchanged.

## 5. Not done

- `README.md` and `AGENT_GUIDE.md` do not mention the doctor. The plan asks for a separate approval for these files.
- No root `package.json`.
- The two prompt changes left from PHASE 01E (`review-rules.md`, `project-builder.md`) are still waiting for the owner.

## 6. Next

PHASE 02 — Database. Before it starts, the owner must decide ADR-OPEN-02: which Node runtime gives SQLite. `node:sqlite` needs Node 22.5 or newer; the other option is an added dependency.
