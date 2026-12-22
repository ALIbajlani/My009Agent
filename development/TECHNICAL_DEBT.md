# TECHNICAL_DEBT — MySubAgent 009 (PHASE 00 baseline)

> PHASE 00 analysis artifact. Source of truth: source code. Each item links to a finding ID used in
> `V2-GAP-ANALYSIS.md` / `RECOMMENDED-CHANGES.md`. Priority: P0 = blocks correctness/reliability now,
> P1 = important for V2 goals, P2 = improvement, P3 = nice-to-have.

## 1. Summary table

| ID | Debt item | Area | Priority | Evidence |
|---|---|---|---|---|
| TD-01 | No state machine; statuses written ad hoc by 3 modules | State | P0 | `STATE_MODEL.md` §2 |
| TD-02 | Parallel build bypasses memory injection, escalation retry, quality check | Execution | P0 | `worker.js` L420–440 vs L323–366 |
| TD-03 | Serial and parallel review/finish have incompatible semantics | Review/Finish | P0 | `worker.js` L453–533 |
| TD-04 | `reviewed` + BLOCKER has no exit path; live request stuck | State/UX | P1 | live `requests.json`; `worker.js` L495–497 |
| TD-05 | `worker.js` couples to UI server via `require('../ui/server.js')` | Coupling | P1 | `worker.js update()` L76–85 |
| TD-06 | JSON read-modify-write races across panel/CLI/worker | Storage | P1 | `server.js` L224–234; `requests.js` L70–105; `worker.js` L76–85 |
| TD-07 | No persistence schema/versioning; fields added ad hoc | Storage | P1 | live `requests.json` field variability |
| TD-08 | Two incompatible event streams, no envelope/IDs/replay | Events | P1 | `worker.js` L44–52; `companion-events.js`; master plan §10 |
| TD-09 | `worker-monitor.jsonl` unbounded growth | Events/Ops | P2 | `worker.js monitorEvent` (no rotation) vs `events.jsonl` rotate |
| TD-10 | No recovery: stuck `running` after crash; no pause/resume/cancel | Recovery | P0 | no commands in `worker.js` CLI L539–569; `telemetry.js` 90s heuristic |
| TD-11 | Quality "pipeline" is one optional npm/node test check (serial only, with task plan only) | Quality | P0 | `worker.js taskCheck` L237–247; `runOnce` L347 |
| TD-12 | Review is free-text first-line parsing; no structured JSON; no per-requirement checks | Review | P1 | `worker.js verdictOf` L198–202; `review` L483–493 |
| TD-13 | Serial review mutates git index (`git add -A`) as a side effect | Git | P2 | `worker.js review` L461 |
| TD-14 | Parallel worktrees/staging branches never cleaned up in production | Git/Ops | P1 | `isolated-worktree-manager.remove` unused; `worker.js parallelBuild` |
| TD-15 | Parallel requires pre-existing `taskPlanFile`+hash; CLI-only, undocumented | UX/Docs | P2 | `worker.js parallelBuild` L397–405; `parallel-status` |
| TD-16 | `parallel-status` reports contradictory flags (`parallelExecutionEnabled:false`, `workerIntegrationComplete:true`) | UX/Truth | P2 | `worker.js` L549–557 |
| TD-17 | Model IDs are placeholders not verified against installed Claude CLI | Routing/Runtime | P1 | `route.js DEFAULTS` L18–23; no real call run in PHASE 00 |
| TD-18 | Node runtime inconsistency: PATH v8.17.0, launcher v20.18.0, v24.18.0 installed, README says Node 20+ | Runtime | P0 | runtime probe; `node-agent009.cmd` |
| TD-19 | `node:sqlite` unavailable on Node 20 → Phase 02 needs Node upgrade or native dependency decision | Storage/Runtime | P0 (decision) | probe: v20 throws `ERR_UNKNOWN_BUILTIN_MODULE`, v24 OK |
| TD-20 | `.claude/settings.json` deny lacks `Bash(git push *)`; tests/docs still expect it | Security/Config | P0 (decision) | commit `467933f`; 3 failing tests |
| TD-21 | `deleteRequest` removes any request in any status without audit event | State/Audit | P2 | `server.js` L385–390 |
| TD-22 | Hooks hardcode SPFx/ES5 rules in core checker; no project profiles | Hooks/Quality | P1 | `pre-commit-check.js` rules L17–57, skip L69 |
| TD-23 | `DEFAULT_HOOKS` seeds 8 hooks, missing `notify-done` (present in live `hooks.json`) | Hooks/Installer | P2 | `server.js` L43–61 vs `.agent/state/hooks.json` |
| TD-24 | Approval session cookie gate only on `/api/memory/*` and `/api/requests/:id/decision`; non-GET needs `X-Agent-UI` only | Security | P2 | `server.js handleRequest` L908–957 |
| TD-25 | No `structuredClone`-like defensive copies; `buildState` exposes full state to localhost page | Security/ASSUMPTION | P3 | `server.js buildState` L637–658 |
| TD-26 | Memory lifecycle is single-stage; no per-rule usage stats, persisted ineffective flag, renew/retire, success memory | Memory | P1 | `memory.js activeRules` L138–145; `server.js memoryState` L355–372 |
| TD-27 | Unsigned memory lines ignored (good) but not counted/reported | Memory | P3 | `memory.js decisions` L95–113 |
| TD-28 | `memory-distiller` parsing depends on fenced JSON extraction; duplicated parser logic with `task-planner` | Duplication | P2 | `memory-distiller.js parse` L26–38; `task-planner.js` |
| TD-29 | Duplicated small helpers (`ensureDir`, `readJson`, atomic write, git wrappers) across modules | Duplication | P2 | `worker.js`, `server.js`, `memory.js`, `memory-distiller.js`, `install-agent.js`, `staged-parallel-integration.js`, companion `settings.js` |
| TD-30 | No error taxonomy; `die()` exits with codes 1/3; HTTP errors `{error}` strings | Errors | P1 | `worker.js die`; `server.js httpError` L65 |
| TD-31 | No plan versioning / acceptance criteria in plan format | Planning | P1 | no plan fields in live requests; `requests.js setPlan` L70–86 |
| TD-32 | No `doctor` command; no way to self-check Node/Git/Claude/config | Ops | P1 | no such file under `.agent/tools/` |
| TD-33 | No root `package.json`; test running is manual per file; 3 different output conventions | Test infra | P2 | `TEST_BASELINE.md` |
| TD-34 | No coverage tooling; coverage NOT MEASURED | Test infra | P2 | repo has no c8/nyc |
| TD-35 | No worker-level tests for `parallelBuild`, parallel `review`/`finish`, worktree cleanup | Test gaps | P1 | test inventory |
| TD-36 | No recovery/state-machine/mock-provider tests | Test gaps | P1 | feature absent |
| TD-37 | Large "God" modules: `worker.js` 571, `server.js` 994, companion `main.js` 490 | Maintainability | P1 | inventory |
| TD-38 | Docs drift: README push claim, AGENT_GUIDE hook table (2 of 5 scripts), plan path prefixes | Docs | P2 | PROJECT_CONTEXT §4 |
| TD-39 | `pre-commit-check.js` skips `.agent/` and `companion/` entirely — agent's own repo not checked by its hook | Hooks/Quality | P2 | `pre-commit-check.js` L69 |
| TD-40 | Companion restore-after-restart: `startAtEnd` skips history; no event store to restore last state | Companion | P2 | `companion/src/main/agent-events.js`; companion README |
| TD-41 | Companion has no real-data overlay (task x/y, model, tests, elapsed) and no new V2 states | Companion | P2 | state-controller states; `renderer/app.js updateOverlay` L93–104 |
| TD-42 | FPS tiers already partly implemented (12/30/60, hidden pauses) — Phase 09 plan should not rebuild | Companion | P3 | `renderer/app.js targetFps` L63–68 |
| TD-43 | `telemetry.js` "unconfirmed after 90s" heuristic exists instead of real heartbeat/lease | Recovery/Telemetry | P2 | `telemetry.js build` L76–139 |
| TD-44 | Installer copies files + merges permissions but has no profiles, DB step, doctor, upgrade/rollback | Ops | P1 | `install-agent.js main` L198–232 |
| TD-45 | No multi-project registry; update targets are only `project` requests with `status === 'done'` | Ops | P2 | `server.js finishedProjects` L237–239 |
| TD-46 | Non-project request kinds bypass approval gating | State/Governance | P1 | `requests.js setStatus` L88–105 |
| TD-47 | Live request `req-mvmdigak-gm` stuck at `reviewed`/BLOCKER (no rework flow) | Data/UX | P1 | live `requests.json` |
| TD-48 | `graph-deps.js` is not integrated into any context selection; graph-driven context absent | Routing/Context | P2 | no `require('./graph-deps')` in worker execution path (CONFIRMED from worker requires) |
| TD-49 | Time/format inconsistency: ISO strings in worker monitor vs ms epoch in events.jsonl | Events | P2 | `worker.js monitorEvent`; `companion-events.js` |
| TD-50 | `route.js` has no overrides persisted/logged with reasons; routing reasons not stored per step | Routing | P2 | `route.js`; `worker.js recordUsage` |

## 2. Highest-impact debt (what to fix first)

P0 items that directly block the V2 mission:
1. **TD-01 / TD-10** — no controlled lifecycle and no recovery; a crashed worker leaves a `running` request forever.
2. **TD-02 / TD-03 / TD-11** — parallel execution is not equivalent to serial (no quality gate, no memory, no
   escalation, different review/finish semantics). The plan's DoD requires "Parallel == Serial in quality gates".
3. **TD-18 / TD-19** — runtime baseline ambiguity blocks Phase 02 SQLite choice.
4. **TD-20** — permission drift causes 3 failing tests and contradicts docs.

## 3. Debt accepted as intentional (do not "fix" without decision)

- Branches are never merged automatically (`finish` deliberately leaves merging to the human). This is a
  **feature**, not debt — V2's `merged` state must be marked by human/external action.
- Memory is machine-local and signed with a key outside the repo (`.gitignore`), by design.
- Companion is independent of the dashboard process, by design.
- `readRequests` throwing on corrupt `requests.json` is a safety feature (prevents data loss).
