# PHASE-00-REPORT — MySubAgent 009 Version 2

**Date:** 2026-12-20
**Project root:** `D:\Ai2026Lab\MySubAgent`
**Master plan:** `V2-MASTER-PLAN.md` (746 lines, **not modified**)
**Phase executed:** PHASE 00 — Baseline and Documentation Only (analysis only; no application source changed)
**Test runtime used:** Node v20.18.0 (`C:\Users\LAB\AppData\Local\nvm\v20.18.0\node.exe`)
**Status:** PHASE 00 COMPLETED; PHASE 01 READY (awaiting human approval and OPEN decisions)

---

## 1. Executive summary

- PHASE 00 was executed strictly as an analysis-and-documentation pass. **No application source, hook,
  permission setting, live state, memory, `CLAUDE.md`, or `V2-MASTER-PLAN.md` was modified.** No
  dependencies were installed, no files deleted, no commits made, and no real AI model calls executed.
  `git status --short` shows only pre-existing untracked `V2-MASTER-PLAN.md` and the new `development/`
  documentation tree.
- **19 documentation files** were created under `development/`: the 11 master-plan Phase 00 documents, the
  6 additionally requested analyses, `ROADMAP.md`, and this report.
- **Baseline is measured, not estimated:** 79 source files, 10,398 lines, 496,253 bytes, 42 application
  modules (5,887 lines), 33 test files (3,187 lines), 4 static UI assets (1,324 lines); 364 named function
  declarations across 71 JS files (275 in application non-test code); class/object methods and coverage
  are `NOT MEASURED`.
- **Tests were actually executed (isolated fixtures, fake Claude):** companion **69 passed / 0 failed**;
  root `runner-hardening` **PASS (3 checks)**; agent-UI/tools **138 passed / 3 failed** (141 cases).
  The 3 failures are one root cause: commit `467933f` removed `Bash(git push *)` from
  `.claude/settings.json` deny while tests and docs still expect it (OPEN-01).
- **Core V2 capabilities are absent:** there is no state machine, no SQLite/persistence schema, no
  recovery/pause/resume/cancel, no quality pipeline, no V2 event contract, no `core/` layer, no doctor,
  no request schema, no plan versioning, no adaptive routing/budget, no SSE dashboard.
- **Some V2 capabilities already exist and must not be rebuilt:** HMAC-signed memory with proposals,
  lessons, max-5 injection, 90-day expiry and ineffective calculation; points router with escalation;
  staged-parallel execution stack (DAG, scheduler preview, worktrees, file guard, bounded async runner,
  staging cherry-pick); serial review/finish with tree/hash verification; security session-key `?k=`
  model; companion FPS tiers (60/30/12 + hidden pause) and independent file-reading architecture;
  corrupt-JSON refusal; installer for other projects.
- **Critical divergence found:** parallel build (`worker.parallelBuild`) bypasses memory rules,
  escalation retry, and quality checks that serial `runOnce` performs; serial and parallel review/finish
  use incompatible semantics; parallel leaves worktrees/staging branches on disk.
- **Master plan validation:** every proposed improvement was classified against real code. The plan is
  directionally correct and mostly NOT_IMPLEMENTED today, but has **20 recorded findings (F-MP-001..020)**
  including: `.agent/` path prefix omissions; incomplete §4 lifecycle description; §7 state machine lacks
  legacy `done` compatibility, a producer for `merged`, explicit terminal states, crash transitions and a
  transition event type; §8 schema omits many live fields and has no concurrency/writer model; Phase 01
  demands parallel==serial quality parity before Phase 05's quality engine; `doctor.js` checks a DB that
  only exists in Phase 02; Phase 07 understates existing memory; approvals for hooks/permissions need an
  explicit protocol.
- **Gap analysis:** 50 findings `F-SM-*`..`F-DUP-001` and 50 debt items `TD-01..TD-50`, each with
  category, priority, file, function, line, current vs expected behavior, recommendation, complexity,
  dependencies, and evidence.
- **PHASE 01 is READY** conditionally: it can start once the human owner answers OPEN-01 (push-deny drift),
  OPEN-03 (legacy statuses), OPEN-04 (non-project fast-path), OPEN-05 (`merged`), and OPEN-06 (parallel
  unification). OPEN-02 (SQLite engine) is needed before PHASE 02, not before PHASE 01.

---

## 2. Current architecture

Detail: `CURRENT_ARCHITECTURE.md`, `PROJECT_CONTEXT.md`, `DEPENDENCY-MAP.md`.

```
Dashboard HTTP server (.agent/ui/server.js, 994 lines, 127.0.0.1:4317)
  ├─ state: .agent/state/requests.json (JSON array) + hooks.json + agent.json
  ├─ requires .agent/tools/memory.js, .agent/ui/telemetry.js
  ├─ serves .agent/ui/index.html (872) + panel.css (371) + dashboard assets
  └─ spawns hooks/tools via child_process; session-key gate ?k=

Worker CLI (.agent/tools/worker.js, 571 lines)
  ├─ commands: preview-schedule, plan-tasks, parallel-status, parallel-build, run-once, review, finish
  ├─ requires ../ui/server.js (coupling hotspot)
  ├─ route.js (points router), task-planner/task-decomposer/safe-scheduler
  ├─ memory.js + memory-distiller.js
  ├─ staged-parallel-integration.js → isolated-worktree-manager.js + worktree-file-guard.js
  └─ async-claude-runner.js (bounded subprocess, timeout/tree-kill)

Request CLI (.agent/tools/requests.js, 125 lines) — independent status/plan CLI

Hooks (.agent/hooks/, 5 scripts, 9 registrations in .claude/settings.json via .agent/state/hooks.json)
  ├─ requests-inbox.js (writes prompt/session context; requires memory.js)
  ├─ pre-commit-check.js (hardcoded SPFx/ES5 rules; skips .agent/ and companion/)
  ├─ post-file-edit.js (graph refresh)
  ├─ notify-done.js (stop notification)
  └─ companion-events.js (writes state/events.jsonl; ms timestamps; rotation 512KB→128KB)

Memory (.agent/tools/memory.js 187 + memory-distiller.js 144)
  ├─ decisions.jsonl HMAC-SHA256 signed, key ~/.agent009/memory.key
  ├─ proposals.json, lessons.jsonl
  └─ FORBIDDEN filter; activeRules → max 5 injected; 90-day default expiry

Companion (Electron 45 + three 0.186.1; src 19 files, 2,318 lines)
  ├─ reads state/events.jsonl + requests.json independently; state-controller mapping
  ├─ renderer app.js targetFps: hidden→0 pause, SLEEPING 12, IDLE/WAITING 30, else 60
  └─ 69 headless tests

Installer (.agent/tools/install-agent.js 233 + install-agent.bat + node-agent009.cmd)
```

Key data/state facts (observed, read-only):
- Live `requests.json`: **9 records** — `done` 7 (4 non-project: 3 skill + 1 hook; 3 project/update),
  `reviewed` 1 (project `req-mvmdigak-gm`, verdict `BLOCKER`), `rejected` 1 (hook).
- Live `events.jsonl`: 388 lines (companion event schema, ms timestamps).
- Live `worker-monitor.jsonl`: 23 lines (ISO timestamps, worker phases) — **second incompatible stream**.
- Live `hooks.json`: 9 entries; `server.js DEFAULT_HOOKS` has only 8 (missing `notify-done`).
- `.agent/memory/`: only README live; runtime memory files gitignored.

Runtime facts: default `node` on PATH is **v8.17.0**; launcher `node-agent009.cmd` pins **v20.18.0**
(no `node:sqlite`); **v24.18.0** is installed and has `node:sqlite`. README says Node 20+.

---

## 3. Existing features

Full detail: `EXISTING-FEATURES.md`. Confirmed from source and tests:

1. **Request intake/approval:** create request kinds `project/update/hook/mode/skill/other` (text ≤4000,
   name regex); approve/reject only from `awaiting_approval` with `decidedAt`; update targets only
   `done` project folders (`finishedProjects`); plan read API; request delete (no audit).
2. **Request CLI:** `setPlan`, `setStatus` (blocks manual `done` for project kind), reject/done, watch/poll.
3. **Serial worker:** builds only `approved`; branch `agent/<id>` (never base); DAG task plan validation +
   hash (≤50 tasks); prompt with fixed build rules; points routing; one retry with escalation;
   optional `taskCheck` (`npm-test`/`node-test`) + repair attempt; statuses `running→built|failed`;
   monitor events; review `built|reviewed` with `VERDICT: OK|BLOCKER` first-line parser (`NONE` if
   unparseable), serial `reviewedTree` via `write-tree`; BLOCKER triggers memory distillation; finish
   requires `reviewed`+`OK`, detects change after review (tree equals `reviewedTree`), commits with fixed
   identity and returns to base branch; never merges or pushes.
4. **Parallel stack (v1.5 opt-in):** `plan-tasks`, `preview-schedule` (maxParallel 1–4 conflict avoiding),
   `parallel-build` with task worktrees, file guard (declared files only, symlink rejection), bounded
   async runner, staging branch + cherry-pick per wave + conflict reset, publishes `agent/<id>` at
   staging commit, stores `parallelStaged/parallelCommit/parallelBaseCommit`; review uses `base..commit`;
   parallel finish verifies branch head equals `parallelCommit` and marks done without merging;
   `parallel-status` command.
5. **Router:** `route.js` DEFAULTS `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`,
   `claude-fable-5-1`; points scoring; escalate haiku→sonnet→opus; plan/review always opus; optional
   `models.json` override; CLI scoring helper (23 tests).
6. **Memory:** HMAC-SHA256 signed decisions; FORBIDDEN filter; active rules; max-5 injection block;
   90-day default expiry; proposals at 2 occurrences (3 proposals/run); lessons cap 200; rule max 240
   chars; block max 1200; computed `ineffective`; distiller hooks `afterReview`, `checkFailed`,
   `afterFinish`; dashboard write APIs; 14 memory tests.
7. **Hooks:** 5 scripts / 9 registrations — graph refresh, pre-commit checks, inbox prompt/start,
   notify-done, companion prompt/tool/notify/stop.
8. **Dashboard/security:** session-key `?k=` gate + approval cookie on mutating paths; host checks;
   telemetry (`build`, `intelligence`, 90s heuristic); project form, graph card, live monitor.
9. **Companion:** Electron 45 + three 0.186.1; reads state files independently of dashboard; 10 states;
   FPS tiers; drag/menu/sounds; model loading; demo/log-state; success-only-after-working rule; 69 tests.
10. **Installer:** copies `.agent/**` to target project, merges permissions/hooks; root `.bat` + `.cmd`.
11. **Knowledge graph:** `graphify-out/` generated output (excluded from metrics).

---

## 4. Confirmed technical findings (highest signal)

Full evidence in `V2-GAP-ANALYSIS.md` (50 findings). Confirmed highlights:

| ID | Finding | File / function / lines | Classification |
|---|---|---|---|
| F-SM-001 | No state machine; `status` free string written by 3 modules; only `decideRequest` checks `awaiting_approval` and `setStatus` blocks project `done` | `server.js` 241–283; `requests.js` 70–105; `worker.js` 76–85 | NOT_IMPLEMENTED |
| F-SM-002 | Legacy statuses `done`/`reviewed`/`rejected` incompatible with V2 §7 set; `finishedProjects` requires `done` | `server.js` 224–239; live state | NEEDS_REFACTORING |
| F-SM-004 | BLOCKER leaves status `reviewed`; no blocked/rework path; live `req-mvmdigak-gm` stuck | `worker.js` 495–497 | NOT_IMPLEMENTED |
| F-SM-005 | `merged` state has no producer (worker deliberately never merges) | `worker.js` 500–533 | REQUIRES_HUMAN_DECISION |
| F-PAR-001 | Parallel build bypasses memory rules, escalation retry, prompt parity, quality check | `worker.js` `parallelBuild` 387–451 vs `runOnce` 264–384 | PARTIALLY_IMPLEMENTED |
| F-PAR-002 | Task worktrees/staging refs not cleaned up (remove() unused in prod) | `isolated-worktree-manager.js`; `worker.js` | NOT_IMPLEMENTED |
| F-PAR-003 | `parallel-status` flags contradictory (`workerIntegrationComplete` vs missing checks) | `worker.js` 544–558 | NEEDS_REFACTORING |
| F-PAR-004 | Parallel build requires pre-made `taskPlanFile`+hash, CLI-only; no worker-level tests | `worker.js` 397–405 | PARTIALLY_IMPLEMENTED |
| F-RV-001 | Review verdict parsed only from first line; unparseable→`NONE`; no structured JSON | `worker.js verdictOf` 198–202, `review` 483–493 | NOT_IMPLEMENTED |
| F-RV-002 | Serial vs parallel review/finish semantics diverge | `worker.js` 453–533 | NEEDS_REFACTORING |
| F-RV-003 | Serial review mutates git index (`git add -A`) | `worker.js` review L461 | NEEDS_REFACTORING |
| F-RV-004 | Review output has no requirements/issues structure or stored reason | `worker.js` review | NOT_IMPLEMENTED |
| F-QP-001 | Quality gate is one optional npm/node test check, serial + DAG only | `worker.js taskCheck` 237–247, 347 | NOT_IMPLEMENTED |
| F-QP-002 | No unified error format (`die()` text, HTTP `{error}` strings) | `worker.js`, `server.js` | NOT_IMPLEMENTED |
| F-QP-003 | No plan versioning/acceptance criteria; `setPlan` overwrites from any status | `requests.js` 70–86 | NOT_IMPLEMENTED |
| F-ST-001/004 | No SQLite, schema, repositories, migration/export; many live fields not in §8 schema | `.agent/state/requests.json`; plan §8 | NOT_IMPLEMENTED |
| F-ST-002 | SQLite engine blocked: `node:sqlite` absent in pinned v20.18.0, present in v24.18.0; PATH node v8.17.0 | `node-agent009.cmd`; runtime | REQUIRES_HUMAN_DECISION |
| F-ST-003 | JSON read-modify-write races across panel/CLI/worker | 3 modules | NEEDS_REFACTORING |
| F-EVT-001/002 | Two incompatible event streams, no envelope/IDs/replay/store/SSE | `worker.js monitorEvent` 44–52; `companion-events.js` | NOT_IMPLEMENTED |
| F-REC-001/002 | No journal/checkpoints/lease/heartbeat/interrupted detection/pause/resume/cancel/status; stuck `running` unrecoverable | `worker.js` CLI 539–569; `telemetry.js` 90s heuristic | NOT_IMPLEMENTED |
| F-MEM-001/002/003 | Memory lacks success memory, lifecycle states, per-rule stats, persisted ineffective, search/read APIs, `memory.*` events; parallel lacks memory injection | `memory.js`, `memory-distiller.js`, `worker.js` | PARTIALLY_IMPLEMENTED |
| F-RT-001..004 | Router static points only, no adaptive history/reasons, no context builder/budget/usage/impact; `graph-deps.js` unused | `route.js`; `graph-deps.js` | PARTIALLY_IMPLEMENTED |
| F-UI-001 | No SSE, timeline, task graph, diff/inspector/history, quality/usage/memory dashboards, pause/cancel endpoints | `server.js`, `index.html` | NOT_IMPLEMENTED |
| F-CMP-001..003 | Companion lacks canonical events, 10 new states, real overlay, restart restore; FPS tiers already exist | `companion/src` | PARTIALLY_IMPLEMENTED |
| F-HK-001..003 | SPFx/ES5 rules hardcoded in hook; `DEFAULT_HOOKS` (8) missing `notify-done` (9 live); no profiles | `pre-commit-check.js` 17–69; `server.js` 43–61 | NEEDS_REFACTORING |
| F-OPS-001..004 | No doctor/version marker/profiles/upgrade manager/benchmark/test pyramid/root test command | `install-agent.js`; repo root | NOT_IMPLEMENTED |
| F-SEC-001 | 3 tests fail because `Bash(git push *)` removed from deny in `467933f` while tests/docs expect it | `.claude/settings.json` | REQUIRES_HUMAN_DECISION |
| F-SEC-002 | New mutating endpoints (pause/cancel/approve) must reuse `?k=` approval gate | `server.js handleRequest` 908–957 | NOT_IMPLEMENTED |
| F-TEST-001/002 | No worker-level parallel tests; no coverage/root runner; test locations fragmented | test dirs | PARTIALLY_IMPLEMENTED |
| F-DOC-001 | README/AGENT_GUIDE drift (push policy, hook counts, path prefixes, Node runtime) | `README.md`, `AGENT_GUIDE.md` | NEEDS_REFACTORING |
| F-DUP-001 | Duplicated helpers: `ensureDir` ≥4, `readJson` ≥3, atomic write ≥3, git wrapper ≥3, fenced-JSON parse ≥2 | multiple files | NEEDS_REFACTORING |

---

## 5. Technical debt

Full table: `TECHNICAL_DEBT.md` (TD-01..TD-50, 50 items). Summary by priority:

- **P0 (blocking V2 correctness):**
  - TD-01 no state machine (3 writers); TD-02 parallel bypasses memory/escalation/quality;
    TD-03 serial/parallel review/finish divergence; TD-10 no recovery/pause/resume/cancel;
    TD-11 minimal quality gate.
- **P1 (core V2 goals):** TD-04 stuck BLOCKER record; TD-05 `worker→server` coupling; TD-06 JSON races;
  TD-07 no schema/versioning; TD-08 two event streams; TD-12 free-text review; TD-14 worktree leak;
  cross-cutting items for routing/budget/memory lifecycle/dashboard/companion/installer drift.
- **P2/P3 (improvements/minor):** TD-09 unbounded `worker-monitor.jsonl`; TD-13 index mutation;
  TD-15 parallel CLI conditions; documentation drift; duplicated helpers; telemetry `subagents: null`.
- **Accepted / not-to-fix now:** manual merge policy (no auto-merge), intentional `subagents: null`,
  existing companion FPS behavior, existing memory model (extend only).

---

## 6. Master plan validation

Detail: `MASTER-PLAN-VALIDATION.md`. Plan **not modified**.

**§4 context verification:** all expected files/features confirmed; corrections: real paths need `.agent/`
prefix (`ui/server.js` → `.agent/ui/server.js`, etc.); hooks = 5 scripts / 9 registrations; live
`events.jsonl` is companion-only while worker uses a separate `worker-monitor.jsonl`; lifecycle
description matches serial happy path only; companion version 0.1.0.

**Classification of every proposed improvement:**

| Area | Classification |
|---|---|
| §7 state machine (all states/transitions) | NOT_IMPLEMENTED |
| Legacy status compatibility | REQUIRES_HUMAN_DECISION + NEEDS_REFACTORING |
| §8 SQLite/migrations/repositories/migrate/export | NOT_IMPLEMENTED |
| SQLite runtime engine | REQUIRES_HUMAN_DECISION |
| §9 9-stage quality pipeline | NOT_IMPLEMENTED |
| Structured review JSON + invalid=ERROR | NOT_IMPLEMENTED (legacy parser exists) |
| Review tied to tree/hash; change-after-review blocks | PARTIALLY_IMPLEMENTED (two mechanisms) |
| Same pipeline serial/parallel | NOT_IMPLEMENTED |
| §10 event envelope + event store/replay/SSE | NOT_IMPLEMENTED |
| Phase 01 schema, error format, acceptance criteria, plan versioning, doctor | NOT_IMPLEMENTED |
| Phase 01 parallel build → reviewable commit | ALREADY_IMPLEMENTED (partial; no worker test) |
| Phase 02 corrupt JSON protection | ALREADY_IMPLEMENTED (JSON path; keep in DB path) |
| Phase 03 recovery suite | NOT_IMPLEMENTED (async runner timeout/kill exists & tested) |
| Phase 04 core refactor / thin CLI / engine / git service / providers / events | NOT_IMPLEMENTED; "no scattered git commands" = NEEDS_REFACTORING |
| Phase 05 quality engine + profiles + hook SPFx move | NOT_IMPLEMENTED (hook change requires approval) |
| Phase 06 context/router/budget/usage/impact | NOT_IMPLEMENTED (points router partial match; `graph-deps.js` unused) |
| Phase 07 memory phase 2 | PARTIALLY_IMPLEMENTED (much already exists; see §8) |
| Phase 08 dashboard command center | NOT_IMPLEMENTED / PARTIALLY (basic panel + telemetry + memory write APIs) |
| Phase 09 companion upgrade | PARTIALLY_IMPLEMENTED (FPS tiers, independence, demo/log-state exist) |
| Phase 10 installer/productization | NOT_IMPLEMENTED / PARTIALLY (basic installer + multi-project by copy) |
| Definition of Done | Target only; 3 failed baseline tests + open P0s |

**Master-plan findings (20, F-MP-001..020):**
1. F-MP-001 plan paths omit `.agent/` prefix.
2. F-MP-002 §4 lifecycle incomplete (parallel, BLOCKER, non-project, failure).
3. F-MP-003 §7 state machine lacks legacy compatibility; no `done`; `merged` has no producer;
   serial vs parallel timing differs; no rework/cancel command; terminal states not explicit as keys;
   pause resume must route via `queued`; no crash transitions from `validating`/`reviewing`; no generic
   transition event type in §10.
4. F-MP-004 §8 schema omits many live fields (`kind,text,folder,result,verdict,reviewedTree,parallelStaged,
   parallelCommit,parallelBaseCommit,taskPlanFile,taskPlanHash,taskPlanStatus,completedTasks,usage,model,
   routing,taskCheck,decidedAt,name`); `tasks.id` PK should be `(request_id,id)`; no review tree/commit
   link; no `model_usage`/`checkpoints`/`approvals`; no concurrency/writer model; export spec thin.
5. F-MP-005 Phase 01 requires parallel==serial quality before Phase 05 engine exists.
6. F-MP-006 §10 missing transition and memory-lifecycle event types; companion schema migration unaddressed.
7. F-MP-007 Phase 01 `doctor.js` checks DB that only exists in Phase 02.
8. F-MP-008 Phase 03 recovery mechanisms undefined (scan locus, lease TTL, checkpoint granularity,
   resume routing, crash transitions).
9. F-MP-009 Phase 04 refactor ownership/scope gaps (moving modules, CLI/exports, `CLAUDE_BIN`, tests).
10. F-MP-010 Phase 05 hook SPFx move requires approval; test pyramid path vs existing tests; coverage tool
    unspecified.
11. F-MP-011 Phase 06 budget/impact/usage depend on unbuilt schema and undefined units/taxonomy/channel.
12. F-MP-012 Phase 07 understates existing memory; migration/key policy unspecified.
13. F-MP-013 Phase 08 cost model, inspector/history data, SSE auth undefined.
14. F-MP-014 Phase 09 partially pre-implemented (FPS) and RAM/CPU/GPU unmeasurable with current plan.
15. F-MP-015 Phase 10 version marker/upgrade/benchmark gaps and approvals.
16. F-MP-016 golden-rule approval protocol for hooks/permissions/CLAUDE.md needed.
17. F-MP-017 missing non-functional requirements (locking, backup retention, payload privacy, Windows
    path limits, clock/time format).
18. F-MP-018 DoD items lack measurable commands/tooling.
19. F-MP-019 "reject plan cannot execute" good today, but re-planning/version rule unspecified.
20. F-MP-020 live anomalies (stuck `reviewed` BLOCKER) not addressed.

**What the plan gets right:** incremental modular-monolith approach; golden rules align with current
safety design; target `.agent/core/...` layout compatible; phase order sound if caveats applied; existing
tests provide usable baseline.

**12 recommended documentation-level adjustments:** see `MASTER-PLAN-VALIDATION.md` §5 (paths, legacy map
before state machine, phase 01 scope split, DB schema/OPEN-02, recovery specifics, ownership map, approval
checkpoints, taxonomy/budget units, memory baseline + key migration, dashboard data sources, companion
measurement, release version marker/benchmark policy).

---

## 7. V2 gap analysis

Detail: `V2-GAP-ANALYSIS.md` — **50 findings**, each with Finding ID, Category, Priority, File path,
Function name, Line number, Current behavior, Expected behavior, Recommended improvement, Estimated
complexity, Dependencies, Supporting evidence.

| Prefix | Area | Count | Highest priority |
|---|---|---:|---|
| F-SM | State machine & lifecycle | 6 | P0 (001, 002); P1 (003–005); P2 (006) |
| F-PAR | Parallel parity/cleanup/status | 4 | P0 (001); P1 (002–004) |
| F-RV | Review parser/lifecycle/git | 4 | P0 (001, 002); P2 (003, 004) |
| F-QP | Quality pipeline/errors/plan versions | 3 | P0 (001); P1 (002, 003) |
| F-ST | SQLite/storage/concurrency/events data | 5 | P0/P1 |
| F-EVT | Event contract/store | 2 | P1 |
| F-REC | Recovery/pause/resume/cancel | 2 | P0/P1 |
| F-MEM | Memory phase 2 | 3 | P1 |
| F-RT | Routing/context/budget/usage | 4 | P1 |
| F-UI | Dashboard command center | 1 | P2 |
| F-CMP | Companion upgrade | 3 | P2 |
| F-HK | Hooks/policies/profiles | 3 | P1/P2 |
| F-OPS | Doctor/version/installer/test ops | 4 | P1/P2 |
| F-SEC | Permission drift/approval gate | 2 | P0 (001); P2 (002) |
| F-TEST | Test gaps | 2 | P1 |
| F-DOC | Documentation drift | 1 | P2 |
| F-DUP | Duplicated helpers | 1 | P2 |

---

## 8. Existing versus proposed functionality

| V2 proposal | Existing state | Verdict |
|---|---|---|
| Request state machine + transitions + events | Free-string statuses in 3 modules | Build new + legacy read map |
| Request JSON schema/contract | Ad-hoc validation in `createRequest` | Build new |
| Plan versioning + acceptance criteria | Single overwritable plan file | Build new |
| Unified error format | Text `die()` + `{error}` strings | Build new (additive) |
| Parallel == serial quality/memory/escalation | Serial has memory+routing+retry+taskCheck; parallel has none | Unify via shared step runner |
| Structured review + invalid=ERROR | First-line `VERDICT:` parser | Build new with legacy fallback |
| Review tied to git tree/commit; change blocks finish | Serial `reviewedTree`, parallel `parallelCommit`; serial stages files | Refactor to common non-mutating model |
| 9-stage quality pipeline + profiles | Optional `npm-test`/`node-test` check only | Build new; move SPFx rules with approval |
| SQLite + migrations + repositories + export | JSON array + JSONL logs | Build new; keep JSON export |
| Crash recovery / pause / resume / cancel | None (async runner timeout kill only) | Build new |
| Canonical event envelope + store + SSE | Two incompatible JSONL streams | Build new + dual-write legacy for companion |
| Adaptive routing / context / budget / usage / impact | Points router + unused `graph-deps.js` | Extend router; build new parts |
| Memory phase 2 (success memory, lifecycle, stats, search, events) | Signed decisions, proposals, lessons, max-5, expiry, ineffective, distiller | Extend; do not rebuild |
| Dashboard command center | Basic panel, telemetry, memory write APIs, `?k=` security | Build new views/SSE on existing base |
| Companion canonical events, 10 states, overlay, restore, FPS tuning | 10 existing states, FPS tiers 60/30/12 + hidden pause, independent reader, 69 tests | Extend; do not rebuild |
| Installer profiles/DB/doctor/upgrade manager/benchmarks | Installer copies files + merges permissions/hooks | Extend |
| Doctor CLI | None | Build new |
| Corrupt JSON must not delete data | `readRequests` throws | Already implemented; preserve in DB path |
| No auto-push/merge | Worker never pushes/merges | Preserve behavior; resolve deny drift OPEN-01 |

---

## 9. Baseline metrics

Detail: `BASELINE_REPORT.md`, `SOURCE_INVENTORY.md`. Excluded: generated `graphify-out/`,
`companion/node_modules/`, `package-lock.json`, binary assets, `.agent/state/` and `.agent/memory/`
runtime data, `.claude/settings.json`, `V2-MASTER-PLAN.md`, `development/`.

| Metric | Value |
|---|---:|
| Total source files | **79** |
| Total source lines | **10,398** |
| Total source bytes | **496,253** |
| Application modules (non-test, non-asset) | **42** files / 5,887 lines |
| Test files | **33** files / 3,187 lines |
| UI static assets | **4** files / 1,324 lines |
| JS files | 71 |
| Named function declarations (all) | **364** (+16 assigned fn/arrow) |
| Named function declarations (app non-test) | **275** (+2) |
| Class/object methods | NOT MEASURED |

Per group: `.agent/tools/` 15 files/1,939 lines/88,850 B; `.agent/ui/*.js` 2/1,135/49,441;
`.agent/ui/` assets 4/1,324/99,975; `.agent/hooks/` 5/471/21,066; `companion/src/` 19/2,318/83,059;
`companion/scripts/` 1/24/991; `.agent/ui/test/` 22/2,290/107,644; `companion/test/` 10/874/43,729;
`tests/` 1/23/1,498.

**Largest files:** `server.js` 994; `index.html` 872; `worker.js` 571; `companion main.js` 490;
`control-panel.test.js` 396; `panel.css` 371; `memory.test.js` 304; `workflow.test.js` 289;
`routing.test.js` 275; `install-agent.js` 233; `state-controller.js` 228; `renderer/app.js` 190;
`pose.js` 189; `memory.js` 187; `character.js` 182.

**Largest functions (approx. spans):** `worktree-file-guard.check` ~138; `worker.runOnce` ~122;
`server.dispatch` ~95; `async-claude-runner.run` ~82; `staged-parallel-integration.run` ~78;
`telemetry.build` ~66; `worker.parallelBuild` ~65; `server.handleRequest` ~50; `worker.review` ~46;
`worker.finish` 34; `install-agent.importProjectHooks` ~37; `telemetry.intelligence` ~37;
`server.runHook` ~40; `safe-scheduler.preview` ~36.

**Internal dependencies (require graph):** `worker.js` → `server.js` (coupling), `route`, `task-decomposer`,
`task-planner`, `safe-scheduler`, `memory`, `memory-distiller`, `staged-parallel-integration`,
`async-claude-runner`, `worktree-file-guard`, `isolated-worktree-manager`; `server.js` → `memory`,
`telemetry`; `staged-parallel-integration` → `isolated-worktree-manager`, `worktree-file-guard`;
`requests-inbox.js` → `memory`; companion main → state-controller, agent-events, settings, movement,
icon, shared/events; renderer → scene, character, animator, sounds.

**External dependencies:** agent tools/UI/hooks — **none declared**, Node builtins only; companion —
`electron` 45.0.0, `three` 0.186.1; tests — Node `assert`/`node:test`; system tools — `git`, `claude`,
`taskkill`, `node`.

**Duplicate patterns:** `ensureDir` ≥4; `readJson` ≥3; atomic write ≥3; git wrapper ≥3; fenced-JSON
extraction ≥2; status mutation 3 modules; event append 2 incompatible formats.

**Runtime:** PATH node v8.17.0; pinned v20.18.0 (no `node:sqlite`); v24.18.0 available with `node:sqlite`;
Git available (version NOT MEASURED); Claude CLI not invoked (version NOT VERIFIED).

**NOT MEASURED:** test coverage; class/object method counts; cyclomatic complexity; companion
RAM/CPU/GPU; real model latency/cost; Claude CLI/model-id validity; graph rebuild duration.

---

## 10. Actual test results

Detail: `TEST_BASELINE.md`. Executed with Node v20.18.0 against temp fixtures and fake Claude; no live
state modified; no real model calls.

| Suite | Command | Result |
|---|---|---|
| Companion | `node companion/test/run-all.js` | **69 passed / 0 failed** |
| Root hardening | `node tests/runner-hardening.test.js` | **PASS** (3 checks: normal output, bounded output, timeout) |
| Agent UI/tools | `node .agent/ui/test/<file>.test.js` × 21 | **138 passed / 3 failed** (141 cases) |

- **3 failures:** `.agent/ui/test/installer.test.js` 1 ("agent deny rule added", L107) and
  `.agent/ui/test/workflow.test.js` 2 (push/merge/reset/secrets deny assertions L192, installer
  permissions L203). Root cause confirmed via `git show 467933f`: commit "chore: allow git push for the
  agent" removed `Bash(git push *)` from `.claude/settings.json` deny. Classification:
  REQUIRES_HUMAN_DECISION (OPEN-01); not a code regression.
- **Not executed:** real Claude CLI calls (prohibited), live-state tests (would mutate state), Electron
  GUI launch, Node v24 suite run, coverage (no tooling; installing dependencies prohibited).
- **Coverage:** NOT MEASURED.

---

## 11. Recommended implementation order

Full revised roadmap with all required per-phase fields (objectives, tasks, preservation, files, new
files, dependencies, acceptance, regression tests, rollback, complexity): **`ROADMAP.md`**.
Ordering rationale and Phase 01 concrete scope: `IMPLEMENTATION-PRIORITIES.md`; task detail:
`RECOMMENDED-CHANGES.md` (RC-01..RC-25). Nothing was implemented.

**Decision → implementation critical path:**
```
OPEN-01 (push deny) ─► baseline green
OPEN-03/04/05/06 ─► Phase 01
OPEN-02 (SQLite engine) ─► Phase 02
00 ─► 01 ─► 02 ─► 03 ─► 04 ─┬─► 05 ─┐
                           ├─► 06 ─┤
                           ├─► 07 ─┼─► 08 & 09 ─► 10
```
(05/06/07 can be ordered flexibly after 04; 08 and 09 consume their outputs.)

| Phase | Objective (short) | Complexity | Key dependency / blocker |
|---|---|---|---|
| 00 | Baseline & analysis | S–M | DONE |
| 01 | State machine, contracts, plan versions, serial/parallel parity, review parser, doctor | L | OPEN-01/03/04/05/06 |
| 02 | SQLite, schema/migrations, repositories, migrate/export/backup | L | OPEN-02; Phase 01 |
| 03 | Journal/checkpoints, lease/heartbeat, recovery, pause/resume/cancel/status | L | Phases 01–02 |
| 04 | Core engine/strategies/stages, GitService, workspace, providers/mock, event store, server services | L | Phases 01–03; OPEN-07 |
| 05 | 9-stage quality engine, profiles, SPFx move, test pyramid/coverage | L | Phase 04; OPEN-08 |
| 06 | Context builder, adaptive router, budget, usage, impact analysis | L | 02, 04; OPEN-10 |
| 07 | Memory phase 2 extension (success memory, lifecycle, stats, search, events) | L | 02/04; OPEN-09 |
| 08 | Dashboard SSE/timeline/graph/diff/inspector/history/quality/usage/memory | L | 02–07 outputs; F-SEC-002 |
| 09 | Companion canonical events, states, overlay, restore, resource logging | L | Phase 04 events; keep 69 tests |
| 10 | Installer profiles/DB/doctor, upgrade manager, benchmarks, docs, release | L | All phases; OPEN-01/08 |

**Phase 01 concrete scope (9 items, from `IMPLEMENTATION-PRIORITIES.md` §6):** decisions first →
contracts & error helper → state machine with legacy mapping → plan versioning/acceptance → shared step
runner parity (memory, routing, retry/escalation, minimal check result skeleton) → review/finish
alignment (JSON parser with fallback, non-mutating review, common git object) → parallel cleanup/status +
worker-level test → doctor (DB check `SKIPPED` until Phase 02) → tests. Explicitly excluded from Phase
01: SQLite, recovery, core extraction, full quality engine/profiles, adaptive routing, memory lifecycle,
dashboard SSE, companion changes, installer changes.

---

## 12. Decisions required from the human owner

Full table: `DECISIONS.md` §2. Summary:

| ID | Question | Needed by | Impact if undecided |
|---|---|---|---|
| OPEN-01 | Restore `Bash(git push *)` deny (matches tests/docs/worker comment) or keep settings and update tests/docs? | Before Phase 01 baseline | 3 failing tests; docs/security ambiguity; golden rule 4 approval needed |
| OPEN-02 | SQLite engine: upgrade agent runtime to Node v24 + `node:sqlite`, or add `better-sqlite3` (needs golden-rule-5 justification)? | Before Phase 02 | Blocks Phase 02 design |
| OPEN-03 | Legacy status handling: read-compat mapping (recommended), one-time migration with backup, or `done` alias? Legacy: `done` 7, `reviewed`+BLOCKER 1, `rejected` 1 | Phase 01 | Strict state machine would reject live data |
| OPEN-04 | Keep non-project kind fast-path (`pending → done|rejected`) or require approval for all kinds? | Phase 01 | State machine coverage gap |
| OPEN-05 | Who marks `merged`: human CLI/UI marker, git detection on demand, or drop state? | Phase 01/03 | `ready_to_merge → merged` has no producer |
| OPEN-06 | Unify `parallel-build` with serial parity and add worker-level tests, or disable until Phase 04? | Phase 01 | Phase 01 acceptance "parallel == serial" |
| OPEN-07 | Worker→server decoupling strategy (wrappers vs move+update in one step) | Phase 04 | Refactor risk |
| OPEN-08 | Pre-approve defined hook/permission changes for Phases 05 and 10? (golden rule 4) | Phase 05/10 | Phases blocked |
| OPEN-09 | Memory migration key policy: keep machine-local key external (recommended) or move to OS storage? | Phase 07 | HMAC verification risk |
| OPEN-10 | Validate model IDs in `route.js` defaults against installed Claude CLI (real call needs approval) | Phase 01/06 | Real runs may fail |
| OPEN-11 | Keep `telemetry.subagents = null` or implement? | Phase 08 | Inspector completeness only |

Plus F-MP-020: owner decision on the stuck live request `req-mvmdigak-gm` (kept as legacy blocked until
manual action; no auto-modification).

---

## 13. Files created and modified

**Application source modified:** NONE.
**Pre-existing repo files modified:** NONE (`CLAUDE.md`, `V2-MASTER-PLAN.md`, hooks, `.claude/settings.json`,
`.agent/state/*`, `.agent/memory/*`, `README.md`, `AGENT_GUIDE.md` all untouched).
**Dependencies installed / deleted files / commits / pushes:** NONE. `git status --short`:
`?? V2-MASTER-PLAN.md` (pre-existing untracked), `?? development/`.

**Created under `development/` (19 files):**
1. `development/PROJECT_CONTEXT.md`
2. `development/CURRENT_ARCHITECTURE.md`
3. `development/SOURCE_INVENTORY.md`
4. `development/STATE_MODEL.md`
5. `development/TEST_BASELINE.md`
6. `development/TECHNICAL_DEBT.md`
7. `development/FEATURE_MATRIX.md`
8. `development/CURRENT_STATUS.md`
9. `development/BASELINE_REPORT.md`
10. `development/PROGRESS.md`
11. `development/DECISIONS.md`
12. `development/V2-GAP-ANALYSIS.md` (requested additional)
13. `development/MASTER-PLAN-VALIDATION.md` (requested additional)
14. `development/IMPLEMENTATION-PRIORITIES.md` (requested additional)
15. `development/DEPENDENCY-MAP.md` (requested additional)
16. `development/EXISTING-FEATURES.md` (requested additional)
17. `development/RECOMMENDED-CHANGES.md` (requested additional)
18. `development/ROADMAP.md` (supporting document for STEP 5)
19. `development/reports/PHASE-00-REPORT.md` (this report)

All files above are documentation only. No generated/graph/state/memory content was modified.

---

## 14. Remaining uncertainties

- **Test coverage and method counts:** `NOT MEASURED` (no coverage tooling; installing prohibited;
  function counter does not count class/object methods).
- **Function span endpoints:** largest-function spans marked `~` where the closing brace was not read;
  values are conservative approximations from verified start lines.
- **Model IDs:** `claude-haiku-5-5` / `sonnet-5-5` / `opus-5-5` / `fable-5-1` in `route.js` were not
  verified against the installed Claude CLI (real calls prohibited).
- **Claude CLI presence/version:** not executed/verified.
- **Node v24 compatibility:** suites were not run on v24.18.0; assumption that v24 runs them is unverified
  (matters for OPEN-02 `node:sqlite` choice). Hooks may assume ES5 compatibility (documented as
  `pre-commit-check` concern) — verify before runtime upgrade.
- **`install-agent.js` internal requires:** assumption that it reads hook ids from `server.js` was not
  fully verified; external behavior confirmed by tests.
- **`notify-done.js` side-effect mechanism:** not re-read in detail; only registration and filename confirmed.
- **Companion Electron GUI behavior/resource usage:** headless tests pass, GUI and RAM/CPU/GPU not measured.
- **Graph rebuild duration:** not measured.
- **Writers/races under real concurrent use:** code inspection identified JSON read-modify-write risk
  (TD-06) but no live concurrency test was run (would touch live state).
- **Benchmark / real-model policies:** open for Phase 06/10.

---

## 15. PHASE 01 readiness assessment

**Assessment: READY** — with these conditions:

1. **Analysis prerequisite:** complete. Real architecture, state model, dependencies, baseline tests, and
   master-plan classification are documented and evidence-backed.
2. **Decision prerequisite:** human answers to OPEN-01, OPEN-03, OPEN-04, OPEN-05, OPEN-06 (and F-MP-020
   handling of the stuck record) should be recorded in `DECISIONS.md` before coding starts; the state
   machine and tests depend on them. OPEN-02 is not required until PHASE 02.
3. **Environment prerequisite:** use Node v20.18.0 (`node-agent009.cmd` runtime) for all suites; no real
   model calls; tests against temp fixtures and fake Claude.
4. **Scope guardrails:** Phase 01 must remain additive and incremental; it must not modify hooks,
   permission settings, `CLAUDE.md`, live `.agent/state/`, or `.agent/memory/` (except the OPEN-01
   resolution if the owner explicitly approves a `.claude/settings.json` edit); must preserve all worker
   CLI commands/exports and the 69 companion / 141 agent-UI test baseline.
5. **Known risks for Phase 01:** legacy live records (`done`/`reviewed`+BLOCKER/rejected) and
   `finishedProjects()` compatibility; serial review staging side effect; parallel memory/escalation
   parity without breaking `staged-parallel-integration-v15` tests; 3 currently failing tests must be
   resolved per OPEN-01 before a green regression baseline can be asserted.

**No PHASE 01 implementation has started. Awaiting explicit human approval.**

---

## PHASE 00 STATUS:
- COMPLETED

## PHASE 01 READINESS:
- READY

**WAITING FOR HUMAN APPROVAL.**
