# BASELINE_REPORT — PHASE 00 metrics

> PHASE 00 artifact. Every number below was measured or observed in this session.
> Unavailable metrics are marked `NOT MEASURED` — none are estimated.
> Counting convention: Node v20.18.0, `fs.readFileSync(...).split(/\r?\n/).length`, bytes via `statSync().size`.

## 1. Source size (CONFIRMED)

| Metric | Value |
|---|---:|
| Source files in scope (app + companion + tests + UI assets) | **79** |
| Total source lines | **10,398** |
| Total source bytes | **496,253** |
| Groups (files / lines / bytes) | see below |
| Application modules (non-test, non-asset files) | **42** (5,887 lines) |
| Test files | **33** (3,187 lines) |
| UI static assets | **4** (1,324 lines) |
| Root `package.json` | absent (no monorepo manifest) |

### 1.1 Per group

| Group | Files | Lines | Bytes |
|---|---:|---:|---:|
| `.agent/tools/` (14 JS + `run-worker.bat`) | 15 | 1,939 | 88,850 |
| `.agent/ui/*.js` (server.js, telemetry.js) | 2 | 1,135 | 49,441 |
| `.agent/ui/` assets (2 HTML, 2 CSS) | 4 | 1,324 | 99,975 |
| `.agent/hooks/` | 5 | 471 | 21,066 |
| `companion/src/` | 19 | 2,318 | 83,059 |
| `companion/scripts/` | 1 | 24 | 991 |
| `.agent/ui/test/` | 22 | 2,290 | 107,644 |
| `companion/test/` | 10 | 874 | 43,729 |
| `tests/` | 1 | 23 | 1,498 |
| **Total** | **79** | **10,398** | **496,253** |

Excluded: `graphify-out/` (generated), `companion/node_modules/`, `package-lock.json`,
`companion/assets/` (binary models), `.agent/state/` and `.agent/memory/` runtime data,
`.qoder/`, `.claude/settings.json`, `V2-MASTER-PLAN.md`, `development/`.

## 2. Functions (scripted count, approximate)

Method: regex count of named `function <name>(` declarations (any indentation) per JS file, plus
`var/let/const x = function/=>` assignments counted separately. Class methods and object-literal methods are
**NOT MEASURED** by this method (companion renderer/main use classes/functions mix).

| Group | JS files | Named function declarations | Assigned function/arrow expressions |
|---|---:|---:|---:|
| `.agent/tools/` | 14 | 110 | 0 |
| `.agent/ui/` JS | 2 | 77 | 0 |
| `.agent/hooks/` | 5 | 25 | 0 |
| `companion/src/` | 16 | 63 | 2 |
| `companion/scripts/` | 1 | 0 | 0 |
| `.agent/ui/test/` | 22 | 76 | 3 |
| `companion/test/` | 10 | 12 | 11 |
| `tests/` | 1 | 1 | 0 |
| **Total** | **71** | **364** | **16** |
| Application non-test subtotal | 38 | 275 | 2 |

Note: HTML/CSS files (4) and `run-worker.bat` contain no JS functions. Class/object methods:
NOT MEASURED. The earlier exploratory "206 top-level declarations" figure used a narrower top-level-only
pattern; the 364 figure uses the consistent any-indentation pattern and is the baseline number.

## 3. Largest source files (lines)

| Rank | File | Lines |
|---:|---|---:|
| 1 | `.agent/ui/server.js` | 994 |
| 2 | `.agent/ui/index.html` | 872 |
| 3 | `.agent/tools/worker.js` | 571 |
| 4 | `companion/src/main/main.js` | 490 |
| 5 | `.agent/ui/test/control-panel.test.js` | 396 |
| 6 | `.agent/ui/panel.css` | 371 |
| 7 | `.agent/ui/test/memory.test.js` | 304 |
| 8 | `.agent/ui/test/workflow.test.js` | 289 |
| 9 | `.agent/ui/test/routing.test.js` | 275 |
| 10 | `.agent/tools/install-agent.js` | 233 |
| 11 | `companion/src/main/state-controller.js` | 228 |
| 12 | `companion/src/renderer/app.js` | 190 |
| 13 | `companion/src/renderer/pose.js` | 189 |
| 14 | `.agent/tools/memory.js` | 187 |
| 15 | `companion/src/renderer/character.js` | 182 |

Concentration: `server.js` + `worker.js` + `index.html` + companion `main.js` = 2,927 lines (28% of all lines).

## 4. Largest functions (approximate spans, lines)

Spans are approximate (start line verified; end line from source structure / next declaration). Where
an end line was not verified by reading the closing brace, it is marked `~`.

| Rank | File | Function | Approx. span | Lines |
|---:|---|---|---|---:|
| 1 | `.agent/tools/worktree-file-guard.js` | `check` | L8–145 | ~138 |
| 2 | `.agent/tools/worker.js` | `runOnce` | L264–~385 | ~122 |
| 3 | `.agent/ui/server.js` | `dispatch` | L803–~897 | ~95 |
| 4 | `.agent/tools/async-claude-runner.js` | `run` | L7–88 | ~82 |
| 5 | `.agent/tools/staged-parallel-integration.js` | `run` | L24–101 | ~78 |
| 6 | `.agent/ui/telemetry.js` | `build` | L76–~141 | ~66 |
| 7 | `.agent/tools/worker.js` | `parallelBuild` | L387–~451 | ~65 |
| 8 | `.agent/ui/server.js` | `handleRequest` | L908–~957 | ~50 |
| 9 | `.agent/tools/worker.js` | `review` | L453–498 | ~46 |
| 10 | `.agent/tools/requests.js` | `setStatus` | L88–~105 | ~18 |
| 11 | `.agent/tools/worker.js` | `finish` | L500–533 | 34 |
| 12 | `.agent/tools/install-agent.js` | `importProjectHooks` | L102–~138 | ~37 |
| 13 | `.agent/ui/telemetry.js` | `intelligence` | L39–~75 | ~37 |
| 14 | `.agent/ui/server.js` | `runHook` | L535–~574 | ~40 |
| 15 | `.agent/tools/safe-scheduler.js` | `preview` | L11–46 | ~36 |

Large function count (raw function spans): **NOT MEASURED** for class methods.

## 5. Internal & external dependencies

### 5.1 Internal (CONFIRMED require graph)

- `worker.js` → `server.js`, `route.js`, `task-decomposer.js`, `task-planner.js`, `safe-scheduler.js`,
  `memory.js`, `memory-distiller.js`, `staged-parallel-integration.js`, `async-claude-runner.js`,
  `worktree-file-guard.js`, `isolated-worktree-manager.js`.
- `server.js` → `memory.js`, `telemetry.js`.
- `staged-parallel-integration.js` → `isolated-worktree-manager.js`, `worktree-file-guard.js`.
- `hooks/requests-inbox.js` → `memory.js`.
- `companion/src/main/main.js` → `state-controller.js`, `agent-events.js`, `settings.js`, `movement.js`, `icon.js`;
  main modules → `shared/events.js`.
- `install-agent.js` → filesystem copy of `.agent/**` (no runtime require of other tools, ASSUMPTION: it may
  read hook ids from `server.js`; not verified in PHASE 00).

### 5.2 External

| Side | Dependencies | Notes |
|---|---|---|
| Agent (tools/ui/hooks) | **None declared** | Node builtins only (`fs`, `path`, `os`, `http`, `crypto`, `child_process`, `url`, `assert`, `vm`). |
| Companion runtime | `electron` 45.0.0, `three` 0.186.1 | In `companion/package.json` devDependencies (electron) / dependencies per file. |
| Test runner | Node builtin `assert`, `node:test` | No test framework package. |
| System tools invoked | `git`, `claude` (Claude Code CLI), `taskkill` (Windows), `node` | `CLAUDE_BIN` env override for tests. |

### 5.3 Runtime dependencies observed

- Node on PATH: v8.17.0 (too old for modern tools/tests; no `node:sqlite`).
- Pinned launcher runtime: v20.18.0 (no `node:sqlite`).
- Available: v24.18.0 (has `node:sqlite`).
- Git available (used by tests and worker; version NOT MEASURED).
- Claude CLI binary: NOT EXECUTED in PHASE 00 (real model calls prohibited); presence/version NOT VERIFIED.

## 6. Duplicate implementation patterns (CONFIRMED)

| Pattern | Locations | Count |
|---|---|---:|
| `ensureDir(dir)` (recursive mkdir) | `server.js` L71, `memory.js` L69, `memory-distiller.js` (via memory?), `install-agent.js` L52, `worker.js` L38 | ≥4 |
| `readJson(file, fallback)` | `server.js` L81, `hooks/requests-inbox.js` L20, `memory.js` readJsonl variant, `install-agent.js` (assumed) | ≥3 |
| Atomic write (tmp + rename) | `server.js writeText` L86–91, `memory.js writeAtomic` L85–92, companion `settings.js` (atomic save) | ≥3 |
| Git command wrapper (`spawnSync('git', ...)`) | `worker.js git` L56, `staged-parallel-integration.js`, `worktree-file-guard.js` (`git` helper), `install-agent.js`/`isolated-worktree-manager.js` | ≥3 |
| Fenced-JSON extraction from Claude output | `memory-distiller.js parse` L26–38; `task-planner.js`; `worker.js parseResult` variant | ≥2 |
| Status mutation of `requests.json` | `server.js` L241–283, `requests.js` L70–105, `worker.js update` L76–85 | 3 modules |
| Event append logic | `worker.js monitorEvent` L44–52; `hooks/companion-events.js` (different schema) | 2 separate event formats |
| SPFx/lint rules | `hooks/pre-commit-check.js` RULES L17–57 only today (no duplication yet, but hardcoded) | 1 |

## 7. Existing test files and executed results

See `TEST_BASELINE.md` for full per-file output. Summary:
- Test files: **33** (21 agent-UI tests + 1 fixture, 9 companion suites + runner, 1 root test).
- Executed with Node v20.18.0:
  - Companion: **69 passed / 0 failed**.
  - Root hardening: **PASS** (3 checks: normal output, bounded output, timeout).
  - Agent UI/tools: **138 passed / 3 failed** (141 cases).
- Coverage: **NOT MEASURED** (no coverage tool in repo; installing dependencies forbidden in PHASE 00).
- Tests not executed and why: real-model paths, live-state tests, Node v24 run, Electron GUI, coverage.

## 8. Existing project features (summary; detail in `EXISTING-FEATURES.md`)

- Request intake + approval flow through dashboard HTTP API (`server.js`).
- Request CLI (`requests.js`) with plan writing and status changes.
- Serial worker build (`run-once`), review, finish with branch-per-request isolation.
- Opt-in staged-parallel build with DAG planning, safe scheduling preview, worktree guard, async runner.
- Points-based model router with escalation (`route.js`).
- Memory: HMAC-signed decisions, proposals, lessons, max-5 injection, 90-day expiry, ineffective flag,
  distillation hooks (afterReview/checkFailed/afterFinish).
- Dashboard UI + telemetry + execution intelligence (unconfirmed heuristic).
- 5 hooks (9 registrations): graph refresh on edits, pre-commit checks, request inbox injection, stop
  notification, companion events.
- Electron + Three.js companion with 10 states, FPS tiers, drag/menu, sounds, model loading, demo mode.
- Installer for other projects (file copy + hook/permission merging).
- Knowledge graph (`graphify-out/`, Graphify) maintained via hook.

## 9. Existing V2 features already implemented

| V2 concept | Status | Note |
|---|---|---|
| Points-based router | Implemented (`route.js`) | Adaptive features absent |
| Async bounded process runner | Implemented + tested (`async-claude-runner.js`) | Reused in parallel path |
| Parallel scheduling / worktrees / staging | Implemented at engine level | Not equivalent to serial in worker |
| Review tied to tree/hash | Implemented partially (serial `reviewedTree`, parallel commit hash) | Different mechanisms |
| Change-after-review blocks finish | Implemented (serial L519–521; parallel L508) | Yes, both modes |
| Memory signing + approval + expiry + injection + ineffective flag | Implemented | Phase 07 adds lifecycle/stats/search/success memory |
| Session-key `?k=` security model | Implemented | Approval cookie gate on specific paths |
| Companion FPS tiers + hidden pause | Implemented partially (12/30/60) | Phase 09 targets differ slightly |
| Companion survives dashboard restart | Implemented by architecture | Explicit test pending |
| Corrupt JSON protection | Implemented (`readRequests` throws) | — |
| Branch-per-request isolation | Implemented | `agent/<id>` |
| No auto push/merge | Implemented behaviorally in worker | Permission deny drift separate |

## 10. Unavailable metrics (NOT MEASURED)

- Line/branch test coverage — NOT MEASURED (no tooling).
- Class/object method counts — NOT MEASURED (script only counts `function` declarations).
- Cyclomatic complexity — NOT MEASURED.
- Memory/CPU/GPU usage of companion — NOT MEASURED (would require running Electron).
- Real model latency/cost — NOT MEASURED (real calls prohibited in PHASE 00).
- Claude CLI version and model-id validity — NOT MEASURED / NOT VERIFIED.
- Graph rebuild duration — NOT MEASURED.
