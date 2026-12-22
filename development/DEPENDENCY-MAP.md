# DEPENDENCY-MAP — modules, features, and phases

> PHASE 00 artifact. Based on actual `require(...)` graph, file usage, and test coverage.
> Two maps: (1) current software dependencies, (2) V2 phase/feature dependencies and critical path.

## 1. Current module dependency graph (CONFIRMED)

```
                         ┌──────────────────────────────┐
                         │  .agent/ui/server.js (994)   │
                         │  http + state + memory API   │
                         └───────┬──────────────┬───────┘
                 require         │              │ require
          ┌──────────────────────┘              └──────────────────┐
          ▼                                                        ▼
   .agent/tools/memory.js (187)                         .agent/ui/telemetry.js (141)
   ├─ HMAC sign/verify (key ~/.agent009/memory.key)
   ├─ activeRules / rulesBlock / matches
   └─ FORBIDDEN filter
          ▲
          │ require
   .agent/hooks/requests-inbox.js (87)   ← registered in .claude/settings.json

   .agent/tools/worker.js (571) ── require ──► server.js (syncAll)  ⚠ coupling
     ├─ route.js (112)
     ├─ task-decomposer.js (44)
     ├─ task-planner.js (20)
     ├─ safe-scheduler.js (46)
     ├─ memory.js (187)
     ├─ memory-distiller.js (144)
     ├─ staged-parallel-integration.js (101)
     │     ├─ isolated-worktree-manager.js (42)
     │     └─ worktree-file-guard.js (145)
     ├─ async-claude-runner.js (88)
     └─ worktree-file-guard.js (145)

   .agent/tools/requests.js (125)  ── independent CLI (reads/writes requests.json + plan files)

   .agent/tools/install-agent.js (233) ── copies files, writes target settings/hooks

   .agent/hooks/
     ├─ pre-commit-check.js (154)   ── standalone (git helper internal)
     ├─ post-file-edit.js (86)      ── spawns graph rebuild/tool
     ├─ notify-done.js (78)         ── standalone
     └─ companion-events.js (66)    ── writes state/events.jsonl

   companion/
     src/main/main.js (490)
       ├─ state-controller.js (228)
       ├─ agent-events.js (158)  ── reads .agent/state/events.jsonl + requests.json
       ├─ settings.js (78)
       ├─ movement.js (80)
       ├─ icon.js (71)
       └─ shared/events.js (56)
     src/preload/bridge.js (30) ── IPC bridge
     src/renderer/*
       app.js (190) ── scene.js, character.js, animator.js, sounds.js
       character.js ── pose.js, droid-rig.js, trooper-rig.js, three (external)
```

### 1.1 Module → data files touched

| Module | Reads | Writes |
|---|---|---|
| `server.js` | `requests.json`, `hooks.json`, `agent.json`, `.agent/skills/**`, `.agent/modes/**`, plans, `memory/*` | `requests.json`, `hooks.json`, `agent.json`, `.claude/settings.json`, `CLAUDE.md` (synced section), `memory/decisions.jsonl`, `memory/proposals.json` |
| `requests.js` | `requests.json` | `requests.json`, plan markdown |
| `worker.js` | `requests.json`, task plans, plans, `.agent/prompts/*`, `.agent/skills/*`, memory via `rulesFor` | `requests.json`, `worker-monitor.jsonl`, `reviews/*.md`, `runs/*`, git repo branches/commits/worktrees, memory proposals/lessons via distiller |
| `route.js` | optional `.agent/state/models.json` | — |
| `memory.js` | `memory/*` | `memory/*` (via `writeAtomic` for some operations) |
| `memory-distiller.js` | `requests.json` (via caller data), `memory/*` | `memory/proposals.json`, `memory/lessons.jsonl` |
| `staged-parallel-integration.js` | git repo, worktrees | git branches/commits/staging, worktree dirs |
| `hooks/companion-events.js` | hook stdin payload | `state/events.jsonl` (rotate) |
| `hooks/requests-inbox.js` | `requests.json`, `memory/*` | stdout prompt/session context |
| `hooks/pre-commit-check.js` | git staged/diff, files | none (blocking output) |
| `hooks/notify-done.js` | hook stdin | (notification side effect; exact mechanism not re-read — see uncertainty) |
| `install-agent.js` | source `.agent/**`, target project | target `.agent/**`, target `.claude/settings.json`, hooks |
| `companion` | `state/events.jsonl`, `requests.json`, settings file, assets | settings file |

### 1.2 Coupling / hotspots

| Hotspot | Why it matters for V2 |
|---|---|
| `worker.js → server.js` | Worker load pulls HTTP server module and `ROOT`/`syncAll`; Phase 04 thin CLI must break this. |
| Status writers (3 modules) | No single source of truth; Phase 01 state machine must centralize. |
| JSON read-modify-write | Panel and CLI can race; Phase 02 DB migrations must define single writer. |
| `events.jsonl` schema consumed by companion (`agent-events.js`, `state-controller.js`, `shared/events.js`) | Phase 04 canonical events + Phase 09 companion must dual-write or migrate behind tests. |
| `memory.js` root uses `process.env.AGENT_ROOT` (L27–29); `server.js`/`worker.js` use `__dirname`-derived root | Multi-project/installed layouts must stay consistent. |
| `route.js` model defaults only; no DB/history | Phase 06 adaptive layer adds new dependencies; points router remains fallback. |
| Parallel engine modules consumed only by `worker.js parallelBuild` and tests | Phase 04 moves them into `core/`; tests import paths currently via relative requires (compat wrappers or test path updates needed). |

## 2. Feature dependency map (what needs what to deliver V2)

```
State machine (F-SM-001) ──┬──► legacy mapping (F-SM-002) + OPEN-03/04/05
                           ├──► request.schema.json (Phase 01)
                           ├──► transition events ──► Event contract (F-EVT-001)
                           ├──► plan versioning (F-QP-003)
                           ├──► pause/resume/cancel (F-REC-002) depends on states paused/cancelled
                           ├──► recovery interrupted/queued (F-REC-001)
                           └──► rework flow (F-SM-004)

Shared step runner (F-PAR-001)
   ├── serial runOnce parity
   ├── parallelBuild parity
   ├── memory injection parity (F-MEM-003)
   ├── quality pipeline hook point (F-QP-001)
   ├── escalation/retry policy (F-REC-001 policy)
   └── routing/context/budget integration point (F-RT-001..003)

SQLite storage (F-ST-001, F-ST-004; OPEN-02)
   ├── repositories for requests/plans/tasks/executions/reviews/events
   ├── migration + backup + export
   ├── recovery journal/checkpoints/leases (F-REC-001)
   ├── event store + replay + SSE (F-EVT-002)
   ├── usage/model stats for Phase 06 (F-MP-011)
   ├── memory metadata lifecycle/stats (F-MEM-001) [data may remain files + metadata in DB — decide]
   └── concurrency/single-writer (F-ST-003)

Event contract/store (F-EVT-001/002)
   ├── transition events (F-SM-001)
   ├── dashboard SSE/timeline (F-UI-001)
   ├── companion canonical stream/restore (F-CMP-001, F-CMP-003)
   ├── memory/budget events (F-MEM-001, F-RT-003)
   └── dual-write legacy companion schema until Phase 09

Quality engine + profiles (F-QP-001, F-HK-001)
   ├── serial/parallel quality parity (F-MP-005)
   ├── structured review (F-RV-001) + requirements checks (F-QP-003 acceptance criteria)
   ├── quality dashboard data (F-UI-001)
   └── hook changes require approval (OPEN-08)

Review parser + lifecycle (F-RV-001..004)
   ├── finish semantics verified/committed (F-RV-002)
   ├── blocked/rework (F-SM-004)
   └── merged marker decision (OPEN-05)

Recovery (F-REC-001/002) ── depends on SQLite + state machine + shared step runner checkpoints
   └── dashboard pause/resume/cancel buttons (F-UI-001)

Memory phase 2 (F-MEM-001/002) ── depends on storage/event contract; preserves HMAC model; OPEN-09

Companion phase 2 (F-CMP-001..003) ── depends on event contract/store; preserves state controller tests

Installer/productization (F-OPS-003) ── depends on doctor, DB, profiles, version marker
```

## 3. Phase dependency graph (master plan phases + recommended adjustments)

```
Phase 00 (done)
   │
   ▼
[OPEN-01 fix] ──► Phase 01 (contracts, state machine, legacy map, plan versions, error format,
                            shared step runner parity, review parser + tree model, doctor,
                            parallel cleanup/status, tests)
   │                         │
   │                         ├──────────────┐
   ▼                         ▼              ▼
[OPEN-02] ──► Phase 02 (SQLite, migrations, repositories, migrate/export, backup)
   │
   ▼
Phase 03 (journal/checkpoints, lease/heartbeat, recovery manager, pause/resume/cancel/status,
          failure classes, startup interrupted detection)  ◄── needs 01 states + 02 DB
   │
   ▼
Phase 04 (core refactor: ExecutionEngine/strategies/stages, GitService, WorkspaceManager,
          providers/mock, event bus + event store, server services)  ◄── needs 01/02/03
   │
   ├──► Phase 05 (quality engine, profiles, test pyramid, coverage)  ◄── needs 04 engine; approval OPEN-08
   ├──► Phase 06 (context, adaptive routing, budget, usage, impact analysis)  ◄── needs 02 schema, 04, 05? (impact needs plan format from 01), 03 (budget pause)
   ├──► Phase 07 (memory lifecycle/stats/success/search/migration)  ◄── needs 02 storage (or file+DB), 04 events; partially independent
   ├──► Phase 08 (dashboard SSE/timeline/graph/diff/inspector/history/quality/usage/memory)
   │        needs 02 (data), 03 (pause/cancel), 04 (event store/services), 05 (quality data),
   │        06 (usage/reasons), 07 (memory APIs)
   ├──► Phase 09 (companion) ◄── needs 04 event store/contract; keep legacy compat until now
   └──► Phase 10 (release/productization) ◄── needs all previous + approvals

Note: Phase 08 and 09 are numbered after 05–07 because they consume their outputs; if an earlier phase
slips, 08/09 can only partially proceed. Phase 06 and 07 share Phase 04/02 prerequisites and can be
ordered flexibly.
```

### 3.1 Cross-phase risks/ordering notes

| Dependency | Risk if ignored | Mitigation |
|---|---|---|
| Phase 01 quality parity vs Phase 05 full engine | Phase 01 acceptance cannot be fully met (F-MP-005) | Implement minimal shared pipeline skeleton in 01; expand in 05 |
| Phase 02 DB vs Phase 03 recovery | Recovery journal needs storage; doing 03 on JSON adds rework | Follow plan order; design journal schema together with DB schema |
| Phase 04 event taxonomy vs existing companion tests | Changing `events.jsonl` schema breaks 69 companion tests | Dual-write canonical + legacy during transition; add contract tests |
| Phase 01 state machine vs live records | Live `done`/`reviewed`+BLOCKER rejected by strict machine | Read-compat mapping + OPEN-03 |
| Phase 05 hook changes | Golden rule 4 violated if changed unilaterally | Approval checkpoint OPEN-08 |
| Phase 07 memory migration | Signed decisions invalidated if key not handled | Keep key external; verify signatures in migration tests (OPEN-09) |
| Phase 08 cost dashboard | No cost model defined | Decide usage-only vs pricing model (F-MP-013) |
| Phase 09 FPS already partly done | Wasted rebuild / test breakage | Tune existing constants; add renderer-level tests |
| Phase 10 upgrade manager | No version marker exists | Add version marker earlier (Phase 01/02) |

## 4. CLI/interface compatibility surfaces (must not break)

| Surface | Consumers | Notes |
|---|---|---|
| `worker.js` CLI commands + exit codes (1,2,3 used today) | humans, scripts, tests | Thin wrappers in Phase 04; add new commands without removing |
| `worker.js` exports `{buildTask, parseResult, distill, STATE, BUILD_RULES_FILE, REVIEW_RULES_FILE}` (L537) | tests import these | Keep exports or update tests in same phase with justification |
| `requests.js` CLI | humans, agent | Keep `done` guard for project kind unless state machine supersedes via approval |
| `route.js` exports + CLI | tests (`routing.test.js`) | Adaptive router must keep `route/escalate/score/models` |
| `server.js` HTTP endpoints & auth (`?k=`, `X-Agent-UI`, host check) | panel HTML/JS, tests, companion? (companion reads files, not HTTP) | Keep existing endpoints/status codes |
| `requests.json` shape for reads | tests, companion (diffs), dashboard | During DB migration keep export file compatible (companion currently reads it) |
| `events.jsonl` schema | companion `agent-events.js` + tests | Dual-write/migrate in Phase 09, not earlier |
| `hooks.json` / `.claude/settings.json` hook entries | Claude Code runtime, tests | Approval required to change |
| `AGENT_ROOT` env (memory.js) and companion `--root=` arg | multi-project use | Keep supported in core refactor |
| `CLAUDE_BIN` env (tests use fake Claude) | test fixtures | Provider/mock must honor or test harness must be updated deliberately |

## 5. Critical path summary

```
OPEN-01 → Phase 01 (state machine + contract + parity skeleton + review parser + doctor + tests)
   → OPEN-02 → Phase 02 (SQLite + repos + migrate)
   → Phase 03 (recovery)
   → Phase 04 (core engine + events)
   → Phase 05 (quality+profiles) → Phase 06 (intelligence) → Phase 07 (memory) → Phase 08 (dashboard) → Phase 09 (companion) → Phase 10 (release)
```

Longest pole: Phase 01 (multiple P0 items) and Phase 04 (large refactor). Decision OPEN-02 can be made
in parallel with Phase 01 to avoid blocking Phase 02.
