# IMPLEMENTATION-PRIORITIES — recommended order based on actual code

> PHASE 00 artifact. Proposed roadmap only — nothing here was implemented.
> Sources: `V2-GAP-ANALYSIS.md` (F-*), `TECHNICAL_DEBT.md` (TD-*), `MASTER-PLAN-VALIDATION.md` (F-MP-*),
> `DEPENDENCY-MAP.md`. Priority: P0 → P3. Complexity S/M/L. "Phase" refers to the recommended mapping
> to the master plan phases.

## 1. P0 — Must do first (block V2 correctness/reliability)

| Order | Item | Findings | Phase | Complexity | Why first | Blocking decisions |
|---:|---|---|---|---|---|---|
| 1 | Resolve permission drift (`Bash(git push *)`) so baseline is green/consistent | F-SEC-001, TD-20 | 01 prep | S | 3 failing tests + docs contradiction; security posture ambiguous | OPEN-01 |
| 2 | Decide SQLite runtime/engine | F-ST-002, TD-19 | before 02 | S | Blocks all Phase 02 design | OPEN-02 |
| 3 | State machine + legacy status compatibility + schema contract | F-SM-001, F-SM-002, F-MP-003, F-QP-003 | 01 | M–L | Every later phase writes transitions; legacy `done`/`reviewed`/`rejected` must remain loadable | OPEN-03, OPEN-04, OPEN-05 |
| 4 | Shared execution step contract: unify serial/parallel (memory injection, escalation, prompt build, minimal check pipeline skeleton) | F-PAR-001, F-MEM-003, F-MP-005 | 01 | L | DoD requires Parallel == Serial; plan Phase 01 requires it | OPEN-06 |
| 5 | Review/finish lifecycle refactor: structured review parser with legacy fallback, common reviewed-tree/commit model, non-mutating review | F-RV-001, F-RV-002, F-RV-003, F-RV-004 | 01 (parser + tree model) / 04 (engine) | L | Prevents data loss/incorrect finish; enables `verified/committed` semantics | OPEN-05 |
| 6 | Minimal quality gate parity (shared pre-review checks + result skeleton) | F-QP-001, F-MP-005 | 01 (skeleton) → 05 (full) | M→L | Parallel currently runs zero checks | OPEN-06 |
| 7 | Recovery foundations: journal/checkpoints, heartbeat/lease, interrupted detection, pause/resume/cancel/status | F-REC-001, F-REC-002, F-MP-008 | 03 (needs 02 storage) | L | Stuck `running` requests are unrecoverable today | — |
| 8 | Persistence layer: SQLite DB, migrations, repositories, JSON↔DB migration with backup | F-ST-001, F-ST-004, F-MP-004 | 02 | L | Enables recovery journal, event store, locks (F-ST-003) | OPEN-02 |

## 2. P1 — Core V2 goals

| Order | Item | Findings | Phase | Complexity | Depends on |
|---:|---|---|---|---|---|
| 9 | Doctor CLI + runtime documentation (agent vs target Node) | F-OPS-001, F-OPS-002, F-RT-004, F-MP-007 | 01 | M | 3 |
| 10 | Unified error format + failure classification (classes in Phase 03) | F-QP-002 | 01/03 | M | 3 |
| 11 | Event contract + event store + emit from worker/hooks (dual-write for companion compat) | F-EVT-001, F-EVT-002, F-MP-006, F-ST-005 | 04 (contract doc in 01) | L | 8 |
| 12 | Core refactor: thin worker CLI + ExecutionEngine/strategies/stages + GitService/WorkspaceManager + providers/mock + server services | F-MP-009, F-DUP-001, TD-37 | 04 | L | 4, 8 |
| 13 | Worktree/staging cleanup + `parallel-status` truth + parallel worker tests + docs | F-PAR-002, F-PAR-003, F-PAR-004, F-TEST-001 | 01/04 | M | 4 |
| 14 | Full quality engine (9 stages, structured JSON results, PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR) | F-QP-001 | 05 | L | 12 |
| 15 | Project profiles + move SPFx rules to `spfx` profile + installer auto-detect | F-HK-001, F-HK-003, F-MP-010 | 05 | L | 14; approval OPEN-08 |
| 16 | Adaptive router (history, reasons) + context builder + budget manager + usage tracking + plan impact analysis | F-RT-001..004, F-MP-011 | 06 | L | 8, 11, 12 |
| 17 | Memory extension: success memory, lifecycle states, stats, persisted ineffective, search/read APIs, memory.* events, migration | F-MEM-001, F-MEM-002 | 07 | L | 8, 11; OPEN-09 |
| 18 | Fix `DEFAULT_HOOKS` consistency (`notify-done`) | F-HK-002, TD-23 | 05 or 10 | S | approval OPEN-08 |
| 19 | Docs reconciliation (README, AGENT_GUIDE) | F-DOC-001, TD-38 | 10 | S | OPEN-01, OPEN-08 |
| 20 | Test pyramid + coverage tooling + unified root test command | F-TEST-002, F-OPS-004 | 05 | M | decision on coverage tool |

## 3. P2 — Improvements (after P0/P1)

| Item | Findings | Phase | Complexity |
|---|---|---|---|
| Dashboard command center: SSE, timeline, task graph, diff viewer, inspector, history comparison, quality/usage/memory dashboards | F-UI-001, F-MP-013 | 08 | L |
| Companion: canonical events, extended states, real-data overlay, restart restore, resource logging in demo | F-CMP-001..003, F-MP-014 | 09 | L |
| Installer: profiles, DB init, doctor, version marker, upgrade manager backup→migrate→verify→rollback, benchmark suite | F-OPS-003, F-MP-015 | 10 | L |
| Request deletion audit/state restrictions | F-SM-006 | 01/08 | S |
| Approval-gate placement for new mutating endpoints | F-SEC-002 | 08 | S |
| Plan versioning UI + acceptance checks | F-QP-003, F-MP-019 | 01 (data) / 08 (UI) | M |
| Log/backup retention + payload redaction policy | F-MP-017 | 02/04 | M |

## 4. P3 / accepted decisions

| Item | Note |
|---|---|
| Companion FPS tuning | F-CMP-002 — only tune constants after measuring; do not rebuild |
| `subagents: null` telemetry field | OPEN-11; keep until decided |
| Auto-merge | Not a feature: keep manual merge; add manual/detected `merged` marker (OPEN-05) |

## 5. Recommended critical path (decision → implementation)

```
OPEN-01 (push deny)  ──► fix tests/docs/settings ──► baseline green
OPEN-02 (SQLite engine) ──► Phase 02 storage + migrations + repositories
        │
        ▼
Phase 01: contract + state machine (+legacy map) + plan versions/acceptance + error format
          + shared step runner parity (memory, escalation, minimal quality skeleton) + doctor
          + parallel cleanup/status
        │
        ▼
Phase 02: SQLite + repositories + migrate/export + backup
        │
        ▼
Phase 03: journal/checkpoints + lease/heartbeat + recovery manager + pause/resume/cancel/status
          + failure classes + startup interrupted detection
        │
        ▼
Phase 04: core refactor (ExecutionEngine/strategies/stages/GitService/Workspace/Provider/mock)
          + Event store + event contract emission + server services split
        │
        ├──► Phase 05: full quality engine + profiles + test pyramid + coverage
        │        │
        │        ▼
        ├──► Phase 06: context + adaptive routing + budget + usage + impact analysis
        │        │
        │        ▼
        ├──► Phase 07: memory lifecycle/stats/success/search/events/migration
        │        │
        │        ▼
        ├──► Phase 08: dashboard SSE/timeline/graph/diff/inspector/history/quality/usage/memory
        │        │
        │        ▼
        └──► Phase 09: companion contract/states/overlay/restore/resource logging
                 │
                 ▼
             Phase 10: installer profiles/DB/doctor + upgrade manager + benchmarks + docs/release
```

## 6. Recommended Phase 01 scope (concrete, minimal, no plan divergence)

PHASE 01 deliverables, ordered for implementation once approved:

1. **Decisions first**: OPEN-01 (push deny), OPEN-03/04/05 (legacy states, non-project kinds, merged) —
   record answers in `DECISIONS.md` before coding.
2. **Contracts & errors**: `.agent/contracts/request.schema.json` (+ validation helpers) and unified
   error format helper; error format also used by new endpoints.
3. **State machine**: `.agent/core/state-machine/request-state-machine.js` with §7 map + legacy mapping +
   transition events (event type agreed in contract). Replace direct status writes in
   `server.js`, `requests.js`, `worker.js` via thin wrappers. No changes to hooks/permissions.
4. **Plan versioning + acceptance criteria**: `setPlan` creates version; `decideRequest` approves a
   specific version/hash; `runOnce`/`parallelBuild` verify the approved version; rejected version cannot
   execute. Keep backward compatibility for existing single-plan records.
5. **Shared step runner parity** (pre-Phase 04 extraction): one helper used by `runOnce` and
   `parallelBuild` for prompt construction (including approved memory rules), routing, retry/escalation,
   and minimal check stage (`taskCheck` generalized to declared commands) with result object
   (`PASS/FAIL/SKIPPED/NOT_APPLICABLE/ERROR`).
6. **Review/finish alignment**: structured review JSON parser with legacy `VERDICT:` fallback;
   invalid → review ERROR (not verified); non-mutating serial review (temp index or explicit commit
   approach); consistent reviewed git object per strategy; finish verifies it in both modes.
7. **Parallel cleanup/status**: automatic cleanup of task worktrees/staging refs; truthful
   `parallel-status`; worker-level parallel test with fake Claude.
8. **Doctor**: `.agent/tools/doctor.js` (Node/Git/Claude/config/tests; DB check reports SKIPPED until
   Phase 02); document agent runtime vs target project runtime.
9. **Tests**: state-machine transition tests, legacy mapping tests, reject-plan-cannot-execute,
   change-after-review blocks finish, invalid review error, parallel parity + cleanup. Update the 3
   settings-drift tests only per OPEN-01 decision.

Explicitly NOT in Phase 01: SQLite, recovery journal/lease, core engine extraction, full quality
profiles, adaptive routing, memory lifecycle, dashboard SSE, companion state changes, installer changes.

## 7. Mapping to master plan phases (with recommended adjustments)

| Master phase | Status vs baseline | Adjustment recommended |
|---|---|---|
| 00 Baseline | DONE (this phase) | — |
| 01 Stability | Ready to start after OPEN-01/03/04/05/06 answers | Add "shared step runner + pipeline result skeleton"; defer full 9-stage engine to 05; doctor DB check optional until 02 |
| 02 SQLite | Blocked by OPEN-02 | Extend §8 schema per F-ST-004; define single-writer/accepted locking; add `model_usage` and checkpoint tables if needed by 03/06 |
| 03 Recovery | Not started | Define scan locus, lease TTL, checkpoint granularity, resume via queued, crash-state transitions |
| 04 Core | Not started | Ownership map; preserve CLI + `CLAUDE_BIN` test injection; event store + dual-write compat for companion |
| 05 Quality | Not started | Approval for hook changes (OPEN-08); test location plan; coverage tool decision; SPFx fixture |
| 06 Intelligence | Not started | Define task-type taxonomy, budget units, notification channel, usage schema |
| 07 Memory | Substantially pre-existing | Baseline existing features/tests; focus on missing lifecycle/stats/search/success/events/migration; keep key external |
| 08 Dashboard | Basic panel exists | Define cost model, inspector fields, SSE auth; ensure dependencies 02/04/05/06/07 outputs exist |
| 09 Companion | Partially pre-implemented (FPS, independence) | Extend rather than rebuild; define RAM/CPU/GPU measurement method |
| 10 Release | Installer basic | Version marker, upgrade procedure, benchmark fixtures, approval checkpoints, docs reconciliation |
