# TRACEABILITY-MATRIX — PHASE 00.5 (PROPOSED)

> **STATUS: PROPOSED — planning artifact only; nothing implemented or approved.**
> Maps the PHASE 00 findings (`V2-GAP-ANALYSIS.md`: **50** findings) and technical debt entries
> (`TECHNICAL_DEBT.md`: **TD-01 .. TD-50**) to development milestones of the revised roadmap
> (`V2-MASTER-PLAN-REVISED.md`, `PHASE-01-DETAILED-PLAN.md`).
>
> **Note on F-QP-004:** it appears only as an inline reference inside F-RV-004 and has no standalone
> section in `V2-GAP-ANALYSIS.md`; it is listed as a sub-row for completeness but is **not** counted
> in the 50 findings and is **not** a separate implementation task.
>
> **Rules applied**
> - Overlapping finding/TD pairs are consolidated into work items (§3) and are never counted as
>   independent implementation tasks unless the expected outcome differs.
> - `V2-MASTER-PLAN.md` reconciliation findings `F-MP-001..020` are tracked in
>   `MASTER-PLAN-RECONCILIATION.md` and cross-referenced, not re-counted here.
> - Existing functionality that already works (memory subsystem, companion FPS tiers, parallel engine
>   modules, installer copy/merge, `readRequests` refusal semantics) is reused, not rebuilt.
> - Debt accepted as intentional (`TECHNICAL_DEBT.md` §3) is excluded from work items.
>
> **Status vocabulary:** `PLANNED` (mapped, not started) · `DESIGN COMPLETE` (PHASE 00.5 design done,
> implementation pending) · `BLOCKED (OPEN-xx)` (needs human decision first) · `DOCUMENTED — NO DATA
> CHANGE` (analysis/record only) · `ACCEPTED — REUSE` (no rebuild).
> All milestones require their own human approval before implementation.

---

## 1. Findings traceability (50 findings; F-QP-004 inline)

| Finding ID | Related TD | Priority | Target milestone (primary; contract/earlier phase in brackets) | Dependencies | Expected outcome | Verification method | Status |
|---|---|---|---|---|---|---|---|
| F-SM-001 | TD-01 | P0 | 01B (contract 01A) | 01A schema/event contract; OPEN-03/04/05 | All status writes go through validated 4-axis transitions; invalid transitions rejected; events emitted | Unit tests all allowed/disallowed transitions; grep/no direct status writes; integration tests via server/requests/worker | PLANNED |
| F-SM-002 | TD-01, TD-07 | P0 | 01B (design 00.5) | OPEN-03; F-SM-001 | Read-only `LegacyStateAdapter` interprets live-shaped records; compat view keeps API/tests; live data untouched | Adapter tests on synthetic fixtures (9 statuses + verdict variants); immutability deep-equal; compat view tests | DESIGN COMPLETE |
| F-SM-003 | TD-46 | P1 | 01B (contract 01A) | OPEN-04; F-SM-001 | Workflow-profile rules: non-engineering fast-path preserved; project/update cannot bypass approval | Profile contract tests per kind; forbidden-combination tests; existing non-project tests green | PLANNED |
| F-SM-004 | TD-04, TD-47 | P1 | 01B (commands in PHASE 03) | OPEN-03/05; F-RV-001 (01E) | BLOCKER → `blocked` + rework path; stuck live record mapped `blocked` read-only, never modified | Transition tests blocked→rework→approved; synthetic stuck fixture maps blocked; live checksum unchanged | DESIGN COMPLETE |
| F-SM-005 | TD-01 | P1 | 01B (marker in PHASE 08) | OPEN-05 | `merged` requires integration evidence; no automatic producer; human marker scheduled PHASE 08 | State tests: merged without evidence rejected, with evidence accepted; `done` never merged | PLANNED |
| F-SM-006 | TD-21 | P2 | 01B | F-SM-001; F-EVT-001 | Deletion restricted to non-active states with audit event (or routed through cancel) | Tests: active delete rejected; terminal delete emits event | PLANNED |
| F-PAR-001 | TD-02 | P0 | 01C (quality part 01D) | OPEN-06; 01B | Parallel uses shared plan reference, memory injection, escalation retry, limits, error contract, result normalization | Parity integration tests with fake `CLAUDE_BIN` comparing captured prompts, attempts and results | PLANNED |
| F-PAR-002 | TD-14 | P1 | 01C | OPEN-06 | Task worktrees and staging ref cleaned in `finally`; `agent/<id>` preserved; cleanup logged | Temp-repo integration tests (success + failure): `git worktree list` clean; only `agent/<id>` branch remains | PLANNED |
| F-PAR-003 | TD-16 | P2 | 01C | F-PAR-001 | `parallel-status` reports truthful capability/parity flags | CLI output test | PLANNED |
| F-PAR-004 | TD-15, TD-35 | P1 | 01C (docs in PHASE 10) | Fake Claude fixture | Worker-level parallel tests (happy/conflict/preconditions); preconditions documented | New integration tests pass in `tests/integration`; docs updated in PHASE 10 | PLANNED |
| F-RV-001 | TD-12 | P1 | 01E (contract 01A) | F-SM-004; 01A review contract | Structured JSON review with strict validation; legacy `VERDICT:` fallback; invalid → `ERROR` (never passed) | Parser unit tests (valid/fenced/invalid/legacy/invalid→ERROR); finish blocked on ERROR | PLANNED |
| F-RV-002 | TD-03 | P0 | 01C (identity/finish) + 01E (review binding) | OPEN-05/06; 01B | One artifact-identity and finish model for both strategies; stale review blocks finish | Integration tests both strategies: stale blocks finish; finish invariants; review bound to artifact | PLANNED |
| F-RV-003 | TD-13 | P2 | 01E | F-RV-002 | Serial review uses temp git index; real index/worktree untouched | Test index snapshot before/after review identical; untracked changes still detected | PLANNED |
| F-RV-004 | TD-12 | P1 | 01E | F-RV-001; F-QP-003 | Structured review artifact persisted with summary/issues/requirements + reviewed identity; markdown retained | Unit/integration tests: JSON artifact written, fields validated, identity recorded | PLANNED |
| F-QP-001 | TD-11 | P0 | 01D (baseline); PHASE 05 (full engine) | OPEN-06; F-PAR-001 | Shared quality adapter runs existing checks in both strategies with enum results; full 9-stage engine later | Adapter unit tests + quality parity integration tests (01D); stage tests (PHASE 05) | PLANNED |
| F-QP-002 | TD-30 | P1 | 01A (contract) + 01C (wiring) | 01A error schema | Standard error object `{code,message,phase,category,recoverable,details}`; existing console/exit/HTTP compatible | Contract tests + integration assertions on error paths; existing CLI/HTTP tests green | PLANNED |
| F-QP-003 | TD-31 | P1 | 01E (gate 01B; DB PHASE 02) | F-MP-019; OPEN-05 | Plan versions + acceptance criteria; only latest approved version with matching hash executes; rejected immutable; re-plan needs new version | Plan-gate tests: rejected cannot execute, hash mismatch blocks, new version needs approval; legacy plan as v1 | PLANNED |
| F-QP-004 *(inline in F-RV-004; not a standalone finding)* | TD-31 | P1 | 01E | F-QP-003 | Acceptance criteria parsed and tracked; review `requirements` maps to them | Criteria parser tests; review requirements JSON test | PLANNED — tracked inside F-QP-003/F-RV-004 (not double-counted) |
| F-ST-001 | TD-07 | P0 | PHASE 02 | OPEN-02; 01A/01B; `DATABASE-DESIGN-V2.md` | SQLite schema, migrations, repositories, migration + export | Fixture migration/field-diff tests; repository tests; existing suites green | BLOCKED (OPEN-02) |
| F-ST-002 | TD-18, TD-19 | P0 | PHASE 02 (reporting in 01F) | OPEN-02 | Runtime target documented; compatibility verified before launcher change | Runtime probe + suites on Node 24; doctor reports runtime | BLOCKED (OPEN-02) |
| F-ST-003 | TD-06 | P1 | 01B (interim guard) + PHASE 02 (transactions) | F-SM-001 | No lost updates between panel/CLI/worker | 01B guarded-transition write path test; PHASE 02 concurrent-writer test (`row_version`, `BEGIN IMMEDIATE`) | PLANNED |
| F-ST-004 | TD-07 | P1 | 00.5 design complete; PHASE 02 implementation | F-MP-004; OPEN-02 | Schema covers all observed fields/nested structures (composite tasks PK, review identity, artifacts, usage, approvals) | Field-diff fixture migration test; round-trip export/import | DESIGN COMPLETE |
| F-ST-005 | TD-09 | P2 | PHASE 04 | F-EVT-001 | Bounded monitor log (rotation or event store retention) | Rotation/retention test; log size cap verified | PLANNED |
| F-EVT-001 | TD-08, TD-49 | P1 | 01A (contract) + 01B (emission); PHASE 04 (store) | 01A event schema; F-MP-006 | Canonical envelope + type catalog; transitions emit `request.status.changed`; legacy streams dual-written | Contract tests (fields/types/caps/ISO); transition emission integration; companion 69 tests green | PLANNED |
| F-EVT-002 | TD-08 | P1 | PHASE 04 (store) + PHASE 08 (SSE) | F-EVT-001; PHASE 02 | Persisted queryable events, replay; read-only SSE with existing auth | Replay tests; SSE auth tests; UI tests | PLANNED |
| F-REC-001 | TD-10, TD-43 | P0 | PHASE 03 | PHASE 02; 01B edges; PHASE 03 design gate | Journal/checkpoints/leases; startup crash → `interrupted`; resume without repeating tasks | Fault-injection suite under `tests/recovery/` | PLANNED — BLOCKED by 02 / 03 design gate |
| F-REC-002 | TD-10 | P1 | PHASE 03 | F-REC-001 | `pause`, `resume` (via `queued`), `cancel`, `status` commands with transitions | Command tests with checkpoint fixtures | PLANNED — BLOCKED by 02 / 03 design gate |
| F-MEM-001 | TD-26, TD-27 | P1 | PHASE 07 | OPEN-09; PHASE 04 events; PHASE 02 if metadata moves | Additive lifecycle/stats/success memory/search APIs/events + count ignored unsigned lines; existing memory reused | Existing `memory.test.js` (14) green + new lifecycle/stats/search/migration tests | PLANNED (extend, not rebuild) |
| F-MEM-002 | TD-26 | P2 | PHASE 07 | F-MEM-001 | `ineffective` persisted with counters, dashboard-visible | Persisted-flag/stat unit tests | PLANNED |
| F-MEM-003 | TD-02 | P1 | 01C | F-PAR-001; OPEN-06 | Parallel injects the same approved memory block (max 5) per task as serial | Parity integration test comparing captured prompts | PLANNED |
| F-RT-001 | TD-50 | P1 | PHASE 06 (shared routing use 01C) | PHASE 02 usage; `routing.test.js` | Adaptive router using history with points fallback; decision reasons logged | `routing.test.js` (23) green + history/reason tests | PLANNED |
| F-RT-002 | TD-48 | P2 | PHASE 06 | F-ST-001; shared prompt builder 01C | Context builder using `graph-deps` + metadata with file/token caps | Fixture test: selected context smaller than repo; cap enforced | PLANNED |
| F-RT-003 | TD-10, TD-50 | P2 | PHASE 06 (pause via PHASE 03) | F-REC-002; `model_usage` in PHASE 02 | Budget counters, events, pause on exceed | Budget unit tests + budget-exceeded integration test | PLANNED |
| F-RT-004 | TD-17 | P1 | 01F (doctor check) + PHASE 06 | OPEN-10 | Model IDs verified via approved harmless check or config confirmation | Doctor check output/mocked test; OPEN-10 recorded in `DECISIONS.md` | BLOCKED (OPEN-10) |
| F-UI-001 | TD-24 | P2 | PHASE 08 | PHASE 02/03/04/05/06/07 data; OPEN-11 | SSE, timeline, task graph, diff, inspector, history, dashboards, plan-version UI, pause/cancel controls | Endpoint tests + UI tests; SSE auth tests; existing panel tests green | PLANNED |
| F-CMP-001 | TD-41, TD-40 | P2 | PHASE 09 | F-EVT-001/002 | Canonical event adapter; new states mapped to existing anims; real-data overlay | Companion adapter/overlay tests; 69 existing tests green | PLANNED |
| F-CMP-002 | TD-42 | P3 | PHASE 09 | None | Reuse existing FPS scheduler; tune constants only after measurement; add `targetFps` tests | Renderer unit tests + demo measurement script | PLANNED (reuse — do not rebuild) |
| F-CMP-003 | TD-40 | P2 | PHASE 09 | F-EVT-002 | Restore last known state after restart from event store | Headless restore test | PLANNED |
| F-HK-001 | TD-22 | P1 | PHASE 05 | F-QP-001; OPEN-08 | Project profiles; SPFx/ES5 rules moved from hook to `spfx` profile; hook becomes thin executor | SPFx fixture tests; non-SPFx projects skip SPFx rules; itemized hook approval recorded | BLOCKED (OPEN-08) |
| F-HK-002 | TD-23 | P2 | PHASE 05 | OPEN-08 | `DEFAULT_HOOKS` consistent with shipped hook set (or documented reason) | Installer/fresh-default test | BLOCKED (OPEN-08) |
| F-HK-003 | TD-39 | P2 | PHASE 05 | F-HK-001; OPEN-08 | Agent repo coverage policy documented and applied via profiles | Fixture tests; documented intent | BLOCKED (OPEN-08) |
| F-OPS-001 | TD-18 | P0 | 01F (doctor/docs) + PHASE 02 (runtime change) | OPEN-02 | Runtime matrix documented (agent vs target project); doctor detects wrong runtime; launcher change approved in PHASE 02 | Doctor runtime check tests; suites run on chosen runtime | PLANNED |
| F-OPS-002 | TD-32 | P1 | 01F | F-MP-007 | Read-only `doctor.js`: Node/Git/Claude/config/state/legacy diagnostics, exit codes; DB check `SKIPPED` until PHASE 02 | Doctor unit tests + temp-copy integration; state hash/mtime unchanged | PLANNED |
| F-OPS-003 | TD-44 | P1 | PHASE 10 | PHASE 02/05; OPEN-08 | Installer profiles/DB init/doctor, upgrade manager, multi-project confirmation | Fresh-install and V1→V2 upgrade tests in temp dirs | PLANNED |
| F-OPS-004 | TD-33 | P2 | 01F (optional root runner) / PHASE 05 | Approval for root files | Unified test command (scripts only, no deps) if approved; otherwise documented commands | Root test command runs suites or documented commands verified | PLANNED (optional in 01F) |
| F-SEC-001 | TD-20 | P0 | 01F (per OPEN-01) | OPEN-01; itemized settings approval | Push policy consistent; baseline 141/141 (or updated tests per approved option) | Tests rerun; `DECISIONS.md` + approval entry present | BLOCKED (OPEN-01) |
| F-SEC-002 | TD-24 | P3 | PHASE 08 | F-UI-001 | New mutating endpoints under approval gate/cookie; existing auth unchanged | Auth tests for new endpoints; control-panel tests green | PLANNED |
| F-TEST-001 | TD-35, TD-36 | P1 | 01B–01E feature tests; 01F regression/integration completion; PHASE 03 recovery | Fake Claude fixtures per milestone | Tests for transitions, parallel worker, quality, review, recovery, mock provider | Test inventory + all new suites pass | PLANNED |
| F-TEST-002 | TD-33, TD-34 | P2 | PHASE 05 (coverage decision); 01F documented baseline | Coverage method decision (golden rule 5) | Coverage measured with chosen method or explicitly `NOT MEASURED` | Coverage command output documented; `DECISIONS.md` entry | PLANNED |
| F-DOC-001 | TD-38 | P2 | 01F (`development/` docs) / PHASE 10 (README, AGENT_GUIDE; `CLAUDE.md` approval) | OPEN-01; approval for `CLAUDE.md` | README/AGENT_GUIDE match commands, hooks, paths, runtime, push policy | Docs review checklist in PHASE 10 report; `CLAUDE.md` untouched without approval | PLANNED |
| F-DUP-001 | TD-28, TD-29 | P2 | PHASE 04 | F-MP-009; OPEN-07 | Shared helpers in `core/` with wrappers preserved at old paths | Shared-helper tests; existing imports/suites green | PLANNED |

**Findings counted: 50** (F-QP-004 is inline only). Every finding has a target milestone and at least one
dependent milestone for full completion where split (noted in the table).

### Findings by primary milestone

| Milestone | Findings (primary) | Count |
|---|---|---|
| 01A Architecture Contracts | F-QP-002, F-EVT-001 | 2 |
| 01B State Machine | F-SM-001, F-SM-002, F-SM-003, F-SM-004, F-SM-005, F-SM-006, F-ST-003 | 7 |
| 01C Execution Parity | F-PAR-001, F-PAR-002, F-PAR-003, F-PAR-004, F-MEM-003, F-RV-002 | 6 |
| 01D Quality Baseline | F-QP-001 | 1 |
| 01E Plans and Reviews | F-RV-001, F-RV-003, F-RV-004, F-QP-003 | 4 |
| 01F Doctor and Stabilization | F-OPS-001, F-OPS-002, F-OPS-004, F-RT-004, F-SEC-001, F-TEST-001, F-TEST-002, F-DOC-001 | 8 |
| PHASE 02 Database | F-ST-001, F-ST-002, F-ST-004 | 3 |
| PHASE 03 Recovery | F-REC-001, F-REC-002 | 2 |
| PHASE 04 Core | F-EVT-002, F-ST-005, F-DUP-001 | 3 |
| PHASE 05 Quality/Profiles | F-HK-001, F-HK-002, F-HK-003 | 3 |
| PHASE 06 Intelligence | F-RT-001, F-RT-002, F-RT-003 | 3 |
| PHASE 07 Memory | F-MEM-001, F-MEM-002 | 2 |
| PHASE 08 Dashboard | F-UI-001, F-SEC-002 | 2 |
| PHASE 09 Companion | F-CMP-001, F-CMP-002, F-CMP-003 | 3 |
| PHASE 10 Release | F-OPS-003 | 1 |
| **Total** | | **50** |

---

## 2. Technical debt traceability (TD-01 .. TD-50)

| TD ID | Related finding(s) | Priority | Target milestone | Dependencies | Expected outcome | Verification method | Status |
|---|---|---|---|---|---|---|---|
| TD-01 | F-SM-001, F-SM-002, F-SM-005 | P0 | 01B | 01A; OPEN-03/04/05 | Controlled four-axis state machine + legacy adapter + transition events | Transition/adapter unit + integration tests | PLANNED |
| TD-02 | F-PAR-001, F-MEM-003 | P0 | 01C + 01D | OPEN-06 | Parallel obeys memory, escalation, quality, shared prompts | Parity integration tests | PLANNED |
| TD-03 | F-RV-002 | P0 | 01C (identity/finish) + 01E (review) | OPEN-05/06 | Unified review/finish/artifact-identity semantics | Both-strategy integration tests | PLANNED |
| TD-04 | F-SM-004, F-SM-005 | P1 | 01B | OPEN-03/05 | `blocked`/`rework` exit path; no stuck BLOCKER state | Transition tests; stuck fixture read-only | PLANNED |
| TD-05 | F-MP-009 | P1 | PHASE 04 | OPEN-07 | `worker.js` no longer requires `server.js`; wrappers preserved | Ownership map + import/compat tests | PLANNED |
| TD-06 | F-ST-003 | P1 | 01B (interim) + PHASE 02 | F-SM-001 | No lost updates between panel/CLI/worker | Guarded-write test; concurrent-writer DB test | PLANNED |
| TD-07 | F-ST-001, F-ST-004 | P1 | 00.5 design / PHASE 02 | OPEN-02 | Versioned schema + migrations covering all observed fields | Field-diff migration test | DESIGN COMPLETE |
| TD-08 | F-EVT-001, F-EVT-002 | P1 | 01A (contract) + 04 (store) | 01A event schema | Canonical envelope, catalog, dual-write, replayable store | Contract/replay tests; companion green | PLANNED |
| TD-09 | F-ST-005 | P2 | PHASE 04 | F-EVT-001 | `worker-monitor.jsonl` bounded via rotation/retention | Rotation/retention test | PLANNED |
| TD-10 | F-REC-001, F-REC-002 | P0 | PHASE 03 | 01B; PHASE 02; design gate | Durable journal/leases/checkpoints; pause/resume/cancel/status | Fault-injection recovery tests | PLANNED |
| TD-11 | F-QP-001 | P0 | 01D baseline / PHASE 05 full | OPEN-06 | Shared quality adapter; later 9-stage engine | Adapter/parity + stage tests | PLANNED |
| TD-12 | F-RV-001, F-RV-004 | P1 | 01E | 01A review contract | Structured JSON review + legacy fallback + artifacts | Parser/artifact tests | PLANNED |
| TD-13 | F-RV-003 | P2 | 01E | F-RV-002 | Serial review does not mutate real git index | Index snapshot test | PLANNED |
| TD-14 | F-PAR-002 | P1 | 01C | OPEN-06 | Worktrees/staging refs cleaned in `finally` | Temp-repo cleanup tests | PLANNED |
| TD-15 | F-PAR-004 | P2 | 01C (tests) / PHASE 10 (docs) | Fake Claude fixture | Parallel preconditions documented + tested | Tests + docs checklist | PLANNED |
| TD-16 | F-PAR-003 | P2 | 01C | F-PAR-001 | Truthful `parallel-status` | CLI output test | PLANNED |
| TD-17 | F-RT-004 | P1 | 01F (doctor) / PHASE 06 | OPEN-10 | Verified model IDs | Doctor/check evidence; DECISIONS entry | BLOCKED (OPEN-10) |
| TD-18 | F-OPS-001, F-ST-002 | P0 | 01F (report) + PHASE 02 (change) | OPEN-02 | Documented runtime matrix; consistent launcher | Probe + doctor tests + suite run | BLOCKED (OPEN-02 for change) |
| TD-19 | F-ST-002 | P0 | PHASE 02 | OPEN-02 | Runtime supporting chosen engine (`node:sqlite` on Node 24 preferred) | Compatibility evidence recorded | BLOCKED (OPEN-02) |
| TD-20 | F-SEC-001 | P0 | 01F (per OPEN-01) | OPEN-01; itemized approval | Push policy consistent with settings/tests/docs | 141/141 rerun; DECISIONS + approval entry | BLOCKED (OPEN-01) |
| TD-21 | F-SM-006 | P2 | 01B | F-SM-001; F-EVT-001 | Delete restricted to non-active + audit event | Audit tests | PLANNED |
| TD-22 | F-HK-001 | P1 | PHASE 05 | OPEN-08 | Project profiles; SPFx rules in profile, hook thin | SPFx fixture tests | BLOCKED (OPEN-08) |
| TD-23 | F-HK-002 | P2 | PHASE 05 | OPEN-08 | Default hooks consistent with shipped set | Fresh-defaults test | BLOCKED (OPEN-08) |
| TD-24 | F-SEC-002 | P2 | PHASE 08 | F-UI-001 | New mutating endpoints under approval gate | Auth tests | PLANNED |
| TD-25 | (F-UI-001, F-SEC-002 related) | P3 | PHASE 08 | — | Assumption verified; defensive copies/read model decided | Review + tests in PHASE 08 | OPEN — ASSUMPTION |
| TD-26 | F-MEM-001, F-MEM-002 | P1 | PHASE 07 | OPEN-09 | Additive lifecycle/stats/success memory; existing preserved | Memory test suite (existing + new) | PLANNED |
| TD-27 | F-MEM-001 (sub-item) | P3 | PHASE 07 | F-MEM-001 | Ignored unsigned decision lines counted/reported | Unit test | PLANNED (not a separate task) |
| TD-28 | F-DUP-001 | P2 | PHASE 04 | F-MP-009 | Shared fenced-JSON parser | Shared-helper tests | PLANNED |
| TD-29 | F-DUP-001 | P2 | PHASE 04 | F-MP-009; OPEN-07 | Shared `ensureDir`/`readJson`/atomic write/git wrappers with old paths preserved | Helper tests + existing suites | PLANNED |
| TD-30 | F-QP-002 | P1 | 01A + 01C (classification PHASE 03) | 01A error schema | Standard error contract; failure classes later | Contract/integration tests | PLANNED |
| TD-31 | F-QP-003, F-QP-004 | P1 | 01E | OPEN-05 | Plan versions + acceptance criteria + approved-version gate | Plan-gate tests | PLANNED |
| TD-32 | F-OPS-002 | P1 | 01F | F-MP-007 | Read-only `doctor.js` with modular checks | Doctor tests | PLANNED |
| TD-33 | F-OPS-004, F-TEST-002 | P2 | 01F (optional) / PHASE 05 | Approval for root files | Unified test command or documented commands | Command verification | PLANNED |
| TD-34 | F-TEST-002 | P2 | PHASE 05 (decision) | Golden rule 5 if dependency | Coverage measured or explicitly NOT MEASURED | Coverage output + DECISIONS | PLANNED |
| TD-35 | F-PAR-004, F-TEST-001 | P1 | 01C | Fake Claude fixture | Worker-level parallel tests | New integration tests pass | PLANNED |
| TD-36 | F-TEST-001 | P1 | 01B–01E tests; 03/04 suites | Per-milestone fixtures | State/machine/recovery/mock-provider tests | Test inventory + suites pass | PLANNED |
| TD-37 | F-MP-009, F-DUP-001 | P1 | PHASE 04 | OPEN-07 | Ownership map + incremental extraction of God modules | Behavior-neutral move tests; ownership map | PLANNED |
| TD-38 | F-DOC-001, F-MP-001 | P2 | 01F (development docs) / PHASE 10 (README, AGENT_GUIDE) | OPEN-01; CLAUDE.md approval | Docs match commands/hooks/paths/runtime | Docs checklist | PLANNED |
| TD-39 | F-HK-003 | P2 | PHASE 05 | OPEN-08 | Agent repo coverage policy documented/applied | Fixture tests + docs | BLOCKED (OPEN-08) |
| TD-40 | F-CMP-003 | P2 | PHASE 09 | F-EVT-002 | Restore last state after restart | Headless restore test | PLANNED |
| TD-41 | F-CMP-001 | P2 | PHASE 09 | F-EVT-001/002 | Real-data overlay + new states mapped to existing anims | Companion tests | PLANNED |
| TD-42 | F-CMP-002 | P3 | PHASE 09 | None | FPS scheduler reused; tune constants + tests; no rebuild | `targetFps` tests + measurement | ACCEPTED — REUSE |
| TD-43 | F-REC-001 | P2 | PHASE 03 | PHASE 02; design gate | Real heartbeat/lease replaces 90s display heuristic | Recovery tests | PLANNED |
| TD-44 | F-OPS-003 | P1 | PHASE 10 | PHASE 02/05; OPEN-08 | Installer profiles/DB init/doctor/upgrade | Fresh/upgrade tests | PLANNED |
| TD-45 | F-OPS-003 (compat in 01B) | P2 | 01B (finishedProjects compat) / PHASE 10 (multi-project) | OPEN-03 | Update targeting works via adapter; multi-project behavior documented/tested | Compat tests 01B; PHASE 10 tests | PLANNED |
| TD-46 | F-SM-003 | P1 | 01B (contract 01A) | OPEN-04 | Explicit profile rules instead of silent bypass | Profile/transition tests | PLANNED |
| TD-47 | F-SM-004, F-MP-020 | P1 | 00.5 documented; recovery human-approved | OPEN-03; OPEN-05 | Record unchanged; mapped `blocked` read-only; options documented | Checksum unchanged; fixture test; report §7 | DOCUMENTED — NO DATA CHANGE |
| TD-48 | F-RT-002 | P2 | PHASE 06 | F-ST-001; shared prompt builder | `graph-deps` integrated into context building | Fixture test | PLANNED |
| TD-49 | F-EVT-001, F-MP-017 | P2 | 01A (contract) + 04 (emission) | 01A event schema | ISO-8601 UTC everywhere in canonical data; legacy files unchanged | Contract tests | PLANNED |
| TD-50 | F-RT-001 | P2 | PHASE 06 (request-level reason exists today) | PHASE 02 usage | Per-step routing reasons persisted (`model_usage`/events) | Routing/usage tests | PLANNED |

**TD entries counted: 50.** `TD-37`, `TD-45` have secondary milestones noted; none dropped.

### Debt by primary milestone

| Milestone | TD IDs | Count |
|---|---|---|
| 00.5 (documented only) | TD-47 | 1 |
| 01A | TD-08, TD-30, TD-49 | 3 |
| 01B | TD-01, TD-04, TD-06, TD-21, TD-36, TD-46 | 6 |
| 01C | TD-02, TD-03, TD-14, TD-15, TD-16, TD-35 | 6 |
| 01D | TD-11 | 1 |
| 01E | TD-12, TD-13, TD-31 | 3 |
| 01F | TD-17, TD-18, TD-20, TD-32, TD-33 | 5 |
| PHASE 02 | TD-07, TD-19 | 2 |
| PHASE 03 | TD-10, TD-43 | 2 |
| PHASE 04 | TD-05, TD-09, TD-28, TD-29, TD-37 | 5 |
| PHASE 05 | TD-22, TD-23, TD-34, TD-39 | 4 |
| PHASE 06 | TD-48, TD-50 | 2 |
| PHASE 07 | TD-26, TD-27 | 2 |
| PHASE 08 | TD-24, TD-25 | 2 |
| PHASE 09 | TD-40, TD-41, TD-42 | 3 |
| PHASE 10 | TD-38, TD-44, TD-45 | 3 |
| **Total** | | **50** |

---

## 3. Consolidation into work items (deduplication)

Findings and TD entries that describe the same underlying change are consolidated into one work item and
counted once. Overlaps are listed explicitly.

| Work item | Milestone | Findings consolidated | TD consolidated | Deduplication notes |
|---|---|---|---|---|
| WI-01 Contracts: request/profile/result/review/error/event | 01A | F-QP-002, F-EVT-001 (+ contract halves of others) | TD-30, TD-08, TD-49 | One schema/contract change set; transition emission implemented in WI-02 |
| WI-02 State machine + LegacyStateAdapter + guarded writes | 01B | F-SM-001, F-SM-002, F-SM-003, F-SM-004, F-SM-005, F-SM-006, F-ST-003 | TD-01, TD-04, TD-06, TD-21, TD-46, TD-36 (state tests) | F-SM-003/TD-46 same change; F-SM-004/TD-04/TD-47 same change (record untouched); TD-06 interim guard only here (final in PHASE 02) |
| WI-03 Execution parity + workspace lifecycle | 01C | F-PAR-001, F-PAR-002, F-PAR-003, F-PAR-004, F-MEM-003, F-RV-002 (identity/finish part), shared routing use | TD-02, TD-03, TD-14, TD-15, TD-16, TD-35 | F-MEM-003 is part of the F-PAR-001/TD-02 memory-parity change (not separate); TD-35/F-PAR-004 same tests; F-RV-002 split: identity/finish here, review binding in WI-05, still one work item pair |
| WI-04 Quality baseline adapter | 01D | F-QP-001 (baseline tier) | TD-11 | Completes the quality half of TD-02; no separate TD entry (avoid double count) |
| WI-05 Plans + reviews | 01E | F-RV-001, F-RV-003, F-RV-004, F-QP-003, F-QP-004 (inline) | TD-12, TD-13, TD-31 | F-RV-001+F-RV-004 both TD-12 → one parser/artifact task; F-QP-004 folded into F-QP-003/F-RV-004; F-RV-003 separate small change |
| WI-06 Doctor + stabilization | 01F | F-OPS-001, F-OPS-002, F-OPS-004, F-RT-004, F-SEC-001, F-TEST-001, F-TEST-002, F-DOC-001 | TD-17, TD-18, TD-20, TD-32, TD-33 | F-TEST-001 overlaps TD-35/TD-36: 01F only *verifies/consolidates* the suites created in 01B–01E (no duplicate tests); F-TEST-002/TD-34 covered here only as documented baseline; F-OPS-001/TD-18 report + F-ST-002 runtime change (PHASE 02) are one root issue split by phase |
| WI-07 Persistence | PHASE 02 | F-ST-001, F-ST-002, F-ST-004 | TD-07, TD-19 (+ TD-06 final) | F-ST-002/TD-18/TD-19 one runtime/engine decision (OPEN-02); TD-06 final resolved by transactions, not a second task |
| WI-08 Recovery | PHASE 03 | F-REC-001, F-REC-002 | TD-10, TD-43 | TD-43 heartbeat replaces telemetry heuristic inside the same recovery design |
| WI-09 Core refactor | PHASE 04 | F-EVT-002, F-ST-005, F-DUP-001 | TD-05, TD-09, TD-28, TD-29, TD-37 | TD-28/29 both F-DUP-001 → one helper-consolidation task; TD-37 split follows ownership map (no parallel rewrite) |
| WI-10 Quality engine + profiles | PHASE 05 | F-HK-001, F-HK-002, F-HK-003 | TD-22, TD-23, TD-34, TD-39 | All hook-related changes share one approval request (OPEN-08) but remain distinct edits; TD-34 coverage decision precedes coding |
| WI-11 Intelligence | PHASE 06 | F-RT-001, F-RT-002, F-RT-003 | TD-48, TD-50 | Routing reasons (TD-50) emitted through `model_usage`/events created in PHASE 02/04 |
| WI-12 Memory phase 2 | PHASE 07 | F-MEM-001, F-MEM-002 | TD-26, TD-27 | TD-27 (unsigned counting) folded into F-MEM-001; existing memory reused |
| WI-13 Dashboard | PHASE 08 | F-UI-001, F-SEC-002 | TD-24, TD-25 | TD-25 is an assumption to verify, not a feature |
| WI-14 Companion | PHASE 09 | F-CMP-001, F-CMP-002, F-CMP-003 | TD-40, TD-41, TD-42 | TD-42 explicitly "tune only, no rebuild" |
| WI-15 Release | PHASE 10 | F-OPS-003 | TD-38, TD-44, TD-45 | Docs edits split: development docs in 01F, README/AGENT_GUIDE in 10, `CLAUDE.md` only with approval |

### Work-item summary counts

| Milestone | Work items | Distinct findings (primary) | Distinct TD (primary) |
|---|---|---|---|
| 01A | WI-01 | 2 | 3 |
| 01B | WI-02 | 7 | 6 |
| 01C | WI-03 | 6 | 6 |
| 01D | WI-04 | 1 | 1 |
| 01E | WI-05 | 4 | 3 |
| 01F | WI-06 | 8 | 5 |
| PHASE 02 | WI-07 | 3 | 2 |
| PHASE 03 | WI-08 | 2 | 2 |
| PHASE 04 | WI-09 | 3 | 5 |
| PHASE 05 | WI-10 | 3 | 4 |
| PHASE 06 | WI-11 | 3 | 2 |
| PHASE 07 | WI-12 | 2 | 2 |
| PHASE 08 | WI-13 | 2 | 2 |
| PHASE 09 | WI-14 | 3 | 3 |
| PHASE 10 | WI-15 | 1 | 3 |
| 00.5 | documentation only | — | 1 |

**Coverage check:** 50/50 findings and 50/50 TD entries have a milestone, dependencies, expected outcome,
verification method, and status. All 15 work items map to exactly one milestone; PHASE 01A–01F carry 14
of the 15 work items (all except release), with 01A–01F = 28 findings + 24 TD entries primary.

### Overlaps explicitly NOT counted twice

1. F-MEM-003 ↔ TD-02/F-PAR-001 (parallel memory injection is part of execution parity).
2. F-RV-001 + F-RV-004 ↔ TD-12 (one structured-review implementation).
3. F-TEST-001 ↔ TD-35/TD-36 (test debt belongs to the features tested; 01F only consolidates).
4. F-TEST-002 ↔ TD-33/TD-34 ↔ F-OPS-004 (runner + coverage are one infrastructure decision area).
5. F-DUP-001 ↔ TD-28/TD-29 (one helper consolidation).
6. F-ST-002 ↔ TD-18/TD-19 ↔ F-OPS-001 (one runtime root cause, reported in 01F, changed in PHASE 02).
7. F-HK-001 ↔ TD-22, F-HK-002 ↔ TD-23, F-HK-003 ↔ TD-39 (each one edit, one approval request).
8. F-MP-001..020 ↔ documented findings in `MASTER-PLAN-RECONCILIATION.md` (plan corrections, not
   additional runtime tasks).
9. F-QP-004 (inline) ↔ F-QP-003/F-RV-004 (not a standalone task).
10. TD-27 folded into F-MEM-001; TD-43 folded into recovery; TD-45 adapter compatibility folded into
    F-SM-002/F-SM-004 work, multi-project in PHASE 10.
11. Accepted intentional items (`TECHNICAL_DEBT.md` §3) are not tasks.

---

## 4. How this matrix is used

- Each milestone report lists the rows it claims and updates **Status** only with evidence (tests run,
  docs updated, decision recorded).
- A finding/TD entry is closed only when its *expected outcome* is verified by the stated *verification
  method*; partial delivery stays `PLANNED`.
- Status changes for blocked items follow `DECISIONS.md` entries (e.g. OPEN-02 approval unblocks
  F-ST-001/F-ST-002/F-ST-004/TD-07/TD-19).
- The matrix is a planning document (PROPOSED) and does not itself authorize any implementation.
