# TEST_BASELINE — PHASE 00

> All tests below were ACTUALLY EXECUTED during PHASE 00 using Node **v20.18.0**
> (`C:\Users\LAB\AppData\Local\nvm\v20.18.0\node.exe`). Default `node` on PATH is v8.17.0 and cannot run
> these suites. Tests ran against temporary fixtures (`os.tmpdir()`); no live runtime state was modified.
> No real AI model calls were made: agent-UI tests that run the worker inject `CLAUDE_BIN` pointing to
> `.agent/ui/test/fake-claude.js` (or equivalent fixture); companion tests import source modules directly.

## 1. Environment facts (CONFIRMED)

| Item | Value |
|---|---|
| OS | Windows (PowerShell) |
| Default `node` | v8.17.0 (`C:\nvm4w\nodejs\node.exe`) — NOT used for tests |
| Test runtime | Node v20.18.0 — has `Object.fromEntries`, `fs.rmSync`, `node:test`; **no `node:sqlite`** |
| Alternative runtime | Node v24.18.0 installed — `node:sqlite` available |
| Root `package.json` | absent (no `npm test` script at root) |
| Companion `package.json` | scripts `start`, `test`, `demo`; devDeps: electron 45.0.0, three 0.186.1 |
| Coverage tooling | none (no c8/nyc/istanbul) → **coverage: NOT MEASURED** |
| Test isolation | tests create temp dirs; `memory.test.js` overrides `USERPROFILE`/`HOME` to a temp dir; `control-panel.test.js` binds port 4455 in its fixture |

## 2. Summary of executed results

| Suite | Command | Result | Status |
|---|---|---|---|
| Companion | `node companion/test/run-all.js` | **69 passed, 0 failed** | PASS |
| Root runner hardening | `node tests/runner-hardening.test.js` | exit 0, all assertions pass | PASS |
| Agent UI / tools | `node .agent/ui/test/<file>.test.js` × 21 | **138 passed, 3 failed** (141 cases) | FAIL (3) |
| **Total** | | **210 passed / 3 failed (213 cases)** (69 + 3 + 141 where root file reports 3 cases) | |

Note: `tests/runner-hardening.test.js` is a single script that prints one PASS line covering 3 checks
(normal output, bounded output, timeout). Counting its 3 checks gives 213 executed checks; counting the
script as 1 file-level PASS gives 211. Both readings: 69 + 141 + 3 = 213 (or +1 = 211) with the same
3 failures (all inside the 141 agent-UI cases).

## 3. Agent UI / tools suite — per-file results (EXECUTED, Node v20.18.0)

| Test file | Result |
|---|---|
| `caching.test.js` | 5/5 pass |
| `control-panel.test.js` | 26/26 pass |
| `dashboard.test.js` | 3 PASS (no summary line) |
| `dashboard-v13.test.js` | 5/5 pass |
| `execution-intelligence.test.js` | 5 PASS |
| `graph-card.test.js` | 8/8 pass |
| `installer.test.js` | **6 passed, 1 failed** |
| `lifecycle-v14.test.js` | 6 PASS |
| `live-monitor.test.js` | 3 PASS |
| `memory.test.js` | 14/14 pass |
| `notify.test.js` | 5/5 pass |
| `project-form.test.js` | 4/4 pass |
| `routing.test.js` | 23/23 pass |
| `staged-parallel-integration-v15.test.js` | 2/2 pass |
| `workflow.test.js` | **16 passed, 2 failed** |
| `worktree-file-guard-v15.test.js` | 2/2 pass |
| `worktree-identity-v15.test.js` | 1/1 pass |
| `worktree-manager-integration-v15.test.js` | 1/1 pass |
| `worktree-root-v15.test.js` | 1/1 pass |
| `worktree-symlink-guard-v15.test.js` | 1/1 pass |
| `worktree-symlink-v15.test.js` | 1/1 pass |

## 4. Companion and root suites (EXECUTED, Node v20.18.0)

- `node companion/test/run-all.js` → `69 passed, 0 failed`.
  Covers: agent-events, droid-rig, hook, movement, pose, settings, sounds, state-controller, trooper-rig.
- `node tests/runner-hardening.test.js` → PASS, exit code 0.
  Covers async runner hardening behavior (timeout/kill/output bounds) without real model calls.

## 5. The 3 failures — confirmed root cause (NOT a code regression)

All three assert that the project's `.claude/settings.json` deny list contains `Bash(git push *)`:

| File | Test name (approx.) | Assertion line |
|---|---|---|
| `.agent/ui/test/installer.test.js` | "existing project settings and hooks are kept..." | L107 `assert.ok(settings.permissions.deny.indexOf('Bash(git push *)') !== -1, 'agent deny rule added')` |
| `.agent/ui/test/workflow.test.js` | "the project settings deny pushing, merging, hard resets, and reading secrets" | L192 |
| `.agent/ui/test/workflow.test.js` | "the installer gives a new project the same permissions" | L203 |

Evidence: `git show 467933f --stat` / diff shows commit `467933f "chore: allow git push for the agent"`
removed the single entry `"Bash(git push *)"` from `.claude/settings.json` `permissions.deny`.
The tests and docs still expect it (README/AGENT_GUIDE also claim push is denied).

Classification: `REQUIRES_HUMAN_DECISION` (restore the deny rule → all 3 tests pass; or update tests/docs
to match the intentional change — golden rule 4 forbids changing permission settings without approval).

## 6. Not executed (with reasons)

| Test / check | Reason not executed |
|---|---|
| Real Claude CLI calls (any suite that would call the real binary) | Prohibited by PHASE 00 rules ("DO NOT execute real AI model calls for testing"). |
| `worker.js parallel-build` end-to-end with real model | Requires real model calls; only engine-level tests (`staged-parallel-integration-v15`) exist and passed. |
| Live-state tests against `.agent/state/requests.json` | Modifies live state; rule forbids. |
| Node v24.18.0 run of suites | Not required for baseline; tests were pinned to the project's documented Node 20 runtime. (ASSUMPTION: results would match; not verified.) |
| Coverage measurement | No coverage tool installed; installing dependencies is forbidden in PHASE 00. |
| `companion` Electron GUI launch | Requires display/Electron process; not part of headless baseline. |

## 7. What test coverage exists conceptually (not line coverage)

| Area | Existing tests | Gaps observed |
|---|---|---|
| Memory (signing, rules, repeated lessons, proposals) | `memory.test.js` (14), companion `state-controller`/`agent-events` indirectly | No tests for `memory-distiller.afterReview/afterFinish` end-to-end with fake Claude? (partial via lifecycle) |
| Routing | `routing.test.js` (23) | No adaptive/budget tests (feature absent) |
| Lifecycle/state | `lifecycle-v14.test.js` (6), `workflow.test.js` (18) | No invalid-transition tests (no state machine); no pause/resume/cancel |
| Worker serial | `workflow.test.js`, fake-claude fixtures | No tests for `runOnce` escalation/quality-repair details? (some via workflow) |
| Worker parallel | `staged-parallel-integration-v15` (engine only) + worktree guard/manager tests | **No worker-level `parallel-build` test**; no parallel review/finish tests; no worktree cleanup test |
| Dashboard API | `control-panel.test.js` (26), `dashboard*` tests | No SSE (feature absent), no pause/cancel/merge endpoints |
| Hooks | `notify.test.js` (5), `live-monitor.test.js` (3), root `runner-hardening` | No direct tests for `pre-commit-check.js` rule content or `requests-inbox.js` injection output? (partial) |
| Companion | `companion/test` (69) | No FPS-tier assertion at renderer level? (renderer `app.js targetFps` not imported by tests — ASSUMPTION); no restore-after-restart test |
| Installer | `installer.test.js` (7) | Failing due to settings drift; no profile detection tests (feature absent) |
| Recovery | none | No fault-injection tests (feature absent) |
| SQLite/storage | none | Feature absent |
| Quality pipeline | none | Feature absent |

## 8. Baseline verdict

- The codebase has a meaningful, passing test baseline **for the features that exist**: 69/69 companion,
  root hardening PASS, 138/141 agent-UI.
- The only failing assertions are caused by intentional commit `467933f` (removed `Bash(git push *)` from
  `.claude/settings.json`) outrunning the tests and docs. This must be resolved by human decision before
  Phase 01 introduces a regression suite.
- Coverage cannot be claimed: **NOT MEASURED**.
