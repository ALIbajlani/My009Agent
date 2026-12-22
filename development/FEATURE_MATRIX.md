# FEATURE_MATRIX — current features vs. V2 master plan

> PHASE 00 artifact. Classification per master plan item:
> `ALREADY_IMPLEMENTED` / `PARTIALLY_IMPLEMENTED` / `NOT_IMPLEMENTED` / `NEEDS_REFACTORING` /
> `NOT_APPLICABLE` / `REQUIRES_HUMAN_DECISION`.
> Evidence column cites file + function/line. Full details: `V2-GAP-ANALYSIS.md`.

## 1. Master plan §7 — State machine

| # | Plan requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 1.1 | Controlled status values (22 states) | NOT_IMPLEMENTED | 9 free-form statuses | `STATE_MODEL.md` |
| 1.2 | `RequestStateMachine.canTransition` + `transition()` | NOT_IMPLEMENTED | Direct status writes | `server.js` L241–283, `requests.js` L70–105, `worker.js` L76–85 |
| 1.3 | Invalid transition rejected | NOT_IMPLEMENTED | Only `decideRequest` checks `awaiting_approval` | `server.js` L276–278 |
| 1.4 | Every transition writes an event | NOT_IMPLEMENTED | Only some phases logged | `worker.js monitorEvent`; master plan §10 |
| 1.5 | Legacy status compatibility (`done`, `reviewed`, `rejected`, etc.) | NEEDS_REFACTORING | Concept absent; live data uses legacy values | `STATE_MODEL.md` §6–7 |
| 1.6 | Non-project request kinds in lifecycle | REQUIRES_HUMAN_DECISION | Bypass approval entirely | `requests.js` L88–105, L119–121 |

## 2. Master plan §8 — SQLite / persistence

| # | Plan requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 2.1 | `.agent/state/agent009.db` as primary store | NOT_IMPLEMENTED | JSON only | `server.js` FILES; `requests.js`; `worker.js` |
| 2.2 | Tables requests/plans/tasks/executions/reviews/events | NOT_IMPLEMENTED | No SQL, no schema | repo walk |
| 2.3 | Migrations folder + numbered migrations | NOT_IMPLEMENTED | Absent | `.agent/core/` absent |
| 2.4 | Repository layer, no raw SQL in UI/worker | NOT_IMPLEMENTED | Direct JSON writes | `server.js` L224–234, `worker.js` L76–85, `requests.js` L70–105 |
| 2.5 | Migration script with backup + rollback/export to JSON | NOT_IMPLEMENTED | Absent | no `tools/migrate.js`/`export.js` |
| 2.6 | Corrupted JSON does not delete data | ALREADY_IMPLEMENTED | `readRequests` throws; `writeText` tmp+rename | `server.js` L224–230, L86–91 |
| 2.7 | Runtime support for SQLite | REQUIRES_HUMAN_DECISION | `node:sqlite` only on v24; pinned runtime v20 | runtime probe |
| 2.8 | Schema completeness for existing fields | NEEDS_REFACTORING | Plan §8 schema omits many real fields (kind, text, result, usage, verdict, reviewedTree, parallel*, taskPlan*, etc.) | live `requests.json`; master plan §8 |

## 3. Master plan §9 — Quality pipeline

| # | Plan requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 3.1 | 9-stage pipeline with PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR | NOT_IMPLEMENTED | Single optional `taskCheck` | `worker.js taskCheck` L237–247 |
| 3.2 | Same pipeline serial + parallel | NOT_IMPLEMENTED | Parallel runs none | `worker.js parallelBuild` L420–440 |
| 3.3 | Structured JSON result | NOT_IMPLEMENTED | No result object | — |
| 3.4 | Structured JSON AI review (`verdict, summary, issues, requirements`) | NOT_IMPLEMENTED (legacy text parser exists) | First-line `VERDICT:` parser | `worker.js verdictOf` L198–202 |
| 3.5 | Unparseable review → ERROR, not verified | PARTIALLY_IMPLEMENTED | `NONE` verdict blocks finish (verdict must be `OK`) | `worker.js finish` L503; `verdictOf` |
| 3.6 | Review tied to git tree/hash; changes after review need new review | PARTIALLY_IMPLEMENTED | Serial: `reviewedTree` compared at finish; parallel: branch==parallelCommit; both detected, different mechanisms; `review` itself stages changes | `worker.js review` L459–463; `finish` L507–521 |
| 3.7 | Acceptance criteria in plan (`id, description, status`) | NOT_IMPLEMENTED | Plan markdown only | `requests.js setPlan`; live requests |
| 3.8 | Plan versioning (only approved version executes) | NOT_IMPLEMENTED | One plan per request | `server.js readPlan` L375–383 |
| 3.9 | Project profiles (SPFx moved out of core) | NOT_IMPLEMENTED | SPFx/ES5 rules hardcoded in hook | `pre-commit-check.js` L17–57 |

## 4. Master plan §10 — Event contract

| # | Plan requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 4.1 | Envelope `{eventId, schemaVersion, type, requestId, executionId, timestamp, source, sequence, data}` | NOT_IMPLEMENTED | Two ad-hoc schemas | `worker.js monitorEvent` L44–52; `companion-events.js` `eventFor` |
| 4.2 | Required event types list | PARTIALLY_IMPLEMENTED | Some analogous phases exist (`request.started`, `review.started`, etc.) but names/format differ and memory/budget events absent | `worker.js` phases; live `worker-monitor.jsonl` |
| 4.3 | Event store + replay + SSE | NOT_IMPLEMENTED | Append-only files; no replay API | `server.js` endpoints |
| 4.4 | Rotation / retention | PARTIALLY_IMPLEMENTED | `events.jsonl` rotates 512KB→128KB; `worker-monitor.jsonl` unbounded | `companion-events.js rotate` L39–47; `worker.js monitorEvent` |

## 5. Phase 01 requirements

| # | Requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 5.1 | `request-state-machine.js` per §7 | NOT_IMPLEMENTED | — | — |
| 5.2 | `request.schema.json` + validation | NOT_IMPLEMENTED | `createRequest` validates only kind/text/name | `server.js` L241–268 |
| 5.3 | Parallel build uses same quality pipeline as serial | NOT_IMPLEMENTED | Parallel has none | `worker.js` L420–440 |
| 5.4 | Parallel build produces reviewable commit/tree | ALREADY_IMPLEMENTED (for review) | Publishes `agent/<id>` at staging commit; review uses diff base..commit | `worker.js parallelBuild` L441–445; `review` L459–479 |
| 5.5 | Unified error format `{code, message, phase, recoverable, details}` | NOT_IMPLEMENTED | `die()` text + HTTP `{error}` | `worker.js`; `server.js httpError` L65 |
| 5.6 | Structured review parser with fallback to `VERDICT:` | NOT_IMPLEMENTED | Legacy parser only | `verdictOf` L198–202 |
| 5.7 | `tools/doctor.js` | NOT_IMPLEMENTED | — | — |
| 5.8 | Document Node runtime (agent vs target project) | PARTIALLY_IMPLEMENTED | `.cmd` pins v20; README says Node 20+; no agent/target split doc | `node-agent009.cmd`; `README.md` |

## 6. Recovery / Phase 03

| # | Requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 6.1 | Checkpoint manager + recovery manager | NOT_IMPLEMENTED | — | — |
| 6.2 | Execution journal persisted per stage | NOT_IMPLEMENTED | Only monitor events | `worker.js monitorEvent` |
| 6.3 | Heartbeat / lease; detect dead worker | NOT_IMPLEMENTED | Telemetry marks "unconfirmed" after 90s (display heuristic only) | `telemetry.js build` |
| 6.4 | `worker pause/resume/cancel/status` | NOT_IMPLEMENTED | Not in CLI | `worker.js` L539–569 |
| 6.5 | Retry policy with max attempts | PARTIALLY_IMPLEMENTED | One retry with model escalation (serial only) | `worker.js runOnce` L339–346 |
| 6.6 | Failure classification (ENV, DEPENDENCY, TEST, ...) | NOT_IMPLEMENTED | `failed` status only | `worker.js` L370–375 |
| 6.7 | Startup marks dead `running` as `interrupted` | NOT_IMPLEMENTED | — | — |
| 6.8 | Bounded async runner (timeout/kill) | ALREADY_IMPLEMENTED | `async-claude-runner.run`; tested by root test | `async-claude-runner.js` L7–88 |

## 7. Routing / Context / Budget (Phase 06)

| # | Requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 7.1 | Points-based router | ALREADY_IMPLEMENTED | Tiers + scoring + escalate | `route.js` L58–97 |
| 7.2 | Adaptive router (history per model/task type) | NOT_IMPLEMENTED | — | — |
| 7.3 | Escalation chain retry→escalate→replan→ask user | PARTIALLY_IMPLEMENTED | retry→escalate only (serial) | `runOnce` L339–346 |
| 7.4 | Context builder + file ranking via graph | NOT_IMPLEMENTED | `graph-deps.js` not wired into worker | `worker.js` requires |
| 7.5 | Budget manager (attempts, duration, calls, parallel) | NOT_IMPLEMENTED | Fixed 60-min CLI timeout; no counters | `runClaude` L116–136 |
| 7.6 | Usage per request/execution/task | PARTIALLY_IMPLEMENTED | `recordUsage` on request | `worker.js` L139–148 |
| 7.7 | Impact analysis in plan | NOT_IMPLEMENTED | — | — |

## 8. Memory (existing + Phase 07)

| # | Requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 8.1 | Lessons never sent directly; only signed approved decisions | ALREADY_IMPLEMENTED | HMAC-SHA256 signature; unsigned ignored | `memory.js` calls verification L95–113; `server.js` L286–298 |
| 8.2 | Approved rules injected, max 5 | ALREADY_IMPLEMENTED | `rulesFor`, MAX_RULES 5 | `worker.js` L170–176; `memory.js activeRules` L138–145 |
| 8.3 | Distill lessons from BLOCKER/failed checks/finish | ALREADY_IMPLEMENTED | `afterReview`, `checkFailed`, `afterFinish` | `memory-distiller.js` L95–125 |
| 8.4 | Proposals approved/revoked via dashboard | ALREADY_IMPLEMENTED | API + panel | `server.js` L301–353 |
| 8.5 | Expire rules after 90 days | ALREADY_IMPLEMENTED | Default 90 days (DEFAULT_DAYS), configurable | `server.js` L289; `memory.js decisions` |
| 8.6 | Flag rule `ineffective` if error repeats after approval | PARTIALLY_IMPLEMENTED | Computed on the fly in `memoryState`, not persisted; no dashboard-specific field guarantee | `server.js memoryState` L355–372; `memory.js repeatedLessonFor` L177–179 |
| 8.7 | Success Memory (successful strategies per task type) | NOT_IMPLEMENTED | — | — |
| 8.8 | Full lifecycle proposed→approved→active→evaluated→renewed/revised/retired | PARTIALLY_IMPLEMENTED | proposed→approved/rejected→active/expired/revoked; no evaluated/renew/revise | `memory.js`; `server.js` memory endpoints |
| 8.9 | Per-rule stats (used, applicableTasks, successfulTasks, repeatedFailures, lastUsed) | NOT_IMPLEMENTED | — | — |
| 8.10 | Memory search by scope + task type API | NOT_IMPLEMENTED | Only aggregated `/api/state` memory block | `server.js buildState` L655 |
| 8.11 | Memory dashboard API | PARTIALLY_IMPLEMENTED | Write/revoke/decide endpoints; read via `/api/state` | `server.js` dispatch |
| 8.12 | Memory migration to DB / new format | NOT_IMPLEMENTED | JSONL/JSON files | `memory.js` |
| 8.13 | Memory.* events in event contract | NOT_IMPLEMENTED | — | — |

## 9. Dashboard (Phase 08)

| # | Requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 9.1 | Request list, create, approve/reject, plan view | ALREADY_IMPLEMENTED | Panel + API | `server.js` L241–283, L375–383 |
| 9.2 | Live timeline / SSE updates | NOT_IMPLEMENTED | Polling endpoints only | `server.js dispatch` |
| 9.3 | Visual task graph | NOT_IMPLEMENTED | No endpoint; task plan JSON exists on disk | `worker.js planTasks` |
| 9.4 | Git diff viewer before merge | NOT_IMPLEMENTED | Review markdown in `reviews/`, no API | `worker.js review` |
| 9.5 | Agent inspector (model, task, reason, attempts, time, files) | PARTIALLY_IMPLEMENTED | Telemetry provides some execution data; approval-level detail limited | `telemetry.js` |
| 9.6 | Run history / comparison | PARTIALLY_IMPLEMENTED | `runs/` logs + telemetry history | `worker.js` logs; `telemetry.js` |
| 9.7 | Quality dashboard | NOT_IMPLEMENTED | No structured quality data | — |
| 9.8 | Usage/cost dashboard | PARTIALLY_IMPLEMENTED | `recordUsage` + telemetry; no cost model | `worker.js` L139–148 |
| 9.9 | Memory dashboard | PARTIALLY_IMPLEMENTED | Memory section in state; write APIs | `server.js` |
| 9.10 | Session key `?k=` for actions | ALREADY_IMPLEMENTED | Cookie gate on approval + memory paths; `X-Agent-UI` header for non-GET | `server.js handleRequest` L908–957 |
| 9.11 | Pause/resume/cancel from UI | NOT_IMPLEMENTED | No endpoints/commands | — |
| 9.12 | Approve/reject plan version from UI | PARTIALLY_IMPLEMENTED | Approve/reject exists without versioning | `server.js decideRequest` |

## 10. Companion (Phase 09)

| # | Requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 10.1 | Same Event Contract as Section 10 | NOT_IMPLEMENTED | Reads legacy `events.jsonl` + diffs requests | `companion/src/main/agent-events.js` |
| 10.2 | New states Planning/Reading/Coding/Testing/Reviewing/Debugging/WaitingApproval/ParallelWorking/Learning/Recovering | NOT_IMPLEMENTED | 10 different states (IDLE, WALK, THINKING, WORKING, TYPING, WAITING, SUCCESS, ERROR, NEEDS_INPUT, SLEEPING) | `state-controller.js` |
| 10.3 | Real data overlay (task x/y, model, tests passed, elapsed) | NOT_IMPLEMENTED | Tooltip shows label/activity/message only | `renderer/app.js updateOverlay` L93–104 |
| 10.4 | No fake progress | ALREADY_IMPLEMENTED (principle held) | No percentage shown | `renderer/app.js` |
| 10.5 | FPS modes (active 30–60, working 24–30, idle 10–15, sleeping 1–5, hidden pauses) | PARTIALLY_IMPLEMENTED | 60 / 30 / 12; hidden cancels rAF; amplitude 0 draws once | `renderer/app.js targetFps` L63–68, `draw` L70–87 |
| 10.6 | Measure RAM/CPU/GPU in demo mode | NOT_IMPLEMENTED | `--demo` and `--log-state` exist, no resource metrics | companion README/tests |
| 10.7 | Restore last state after restart from Event Store | NOT_IMPLEMENTED | `startAtEnd` skips history; no event store | `agent-events.js` |
| 10.8 | Survives dashboard restart | ALREADY_IMPLEMENTED (by architecture) | Companion reads files directly; independent process | `agent-events.js` |
| 10.9 | SUCCESS only after seen working | ALREADY_IMPLEMENTED | Covered by `state-controller` tests (69 pass) | `companion/test/*` |
| 10.10 | `node companion/test/run-all.js` passes | ALREADY_IMPLEMENTED | 69 passed, 0 failed | executed PHASE 00 |

## 11. CLI / Installer / Ops (Phase 10)

| # | Requirement | Classification | Current state | Evidence |
|---|---|---|---|---|
| 11.1 | Existing worker CLI preserved | ALREADY_IMPLEMENTED | 7 commands | `worker.js` L539–569 |
| 11.2 | Installer for other projects | ALREADY_IMPLEMENTED | Copies files, merges permissions, imports project hooks | `install-agent.js` |
| 11.3 | Installer with profiles + DB + doctor | NOT_IMPLEMENTED | Plain copy workflow | `install-agent.js main` L198–232 |
| 11.4 | Upgrade Manager backup→migrate→verify→rollback | NOT_IMPLEMENTED | — | — |
| 11.5 | Multi-project support (separate state per project) | PARTIALLY_IMPLEMENTED | Per-project copy by installer; `AGENT_ROOT` env supported by `memory.js root()` (L27–29) and companion `--root=` arg (`main.js` L21); no central registry | `install-agent.js`; `memory.js` L27–29; `companion/src/main/main.js` L21 |
| 11.6 | Benchmark suite (10 tasks × 6 categories) | NOT_IMPLEMENTED | — | — |
| 11.7 | Docs match actual commands | NEEDS_REFACTORING | Drift: push claim, hook table, root paths | `PROJECT_CONTEXT.md` §4 |
| 11.8 | `CHANGELOG.md`, `RELEASE_NOTES_V2.md` | NOT_IMPLEMENTED | Absent | glob |

## 12. Master plan golden-rule conflicts

| # | Plan statement | Conflict | Classification |
|---|---|---|---|
| 12.1 | Golden rule 4: hook/permission changes need approval; Phase 05 moves SPFx rules out of `pre-commit-check.js`; Phase 10 changes installer permissions | Must obtain explicit approval per change | REQUIRES_HUMAN_DECISION |
| 12.2 | Golden rule 6: do not modify live `.agent/state` without backup; Phase 02 migrates `requests.json` to SQLite | Migration must back up first (plan already says backup) | REQUIRES_HUMAN_DECISION (procedure approval) |
| 12.3 | Golden rule 12: preserve CLI commands; `worker.js` thin CLI refactor in Phase 04 | Feasible via wrappers; must keep `parallel-status` etc. | NEEDS_REFACTORING |
| 12.4 | Section 7 `merged` state and "no auto merge" policy | Need explicit decision on who marks `merged` | REQUIRES_HUMAN_DECISION |
| 12.5 | Phase 07 "Old memory files migrate" vs HMAC signing key in `~/.agent009/memory.key` | Migration must preserve verification; key handling policy needed | REQUIRES_HUMAN_DECISION |
| 12.6 | Phase 02 SQLite "prefer `node:sqlite` if runtime supports" | Pinned runtime v20 does NOT support it; either upgrade runtime (affects hooks/launcher) or add `better-sqlite3` (native dep + justification) | REQUIRES_HUMAN_DECISION |
