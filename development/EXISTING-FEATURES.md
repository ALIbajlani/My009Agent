# EXISTING-FEATURES — features to preserve and build upon

> PHASE 00 artifact. Everything listed here exists today and is CONFIRMED from source/tests.
> V2 must preserve these per master plan §1 and golden rules 1, 2, 12. "Must preserve" = behavior that
> later phases depend on or that tests currently cover.

## 1. Request management (dashboard + CLI)

| Feature | Where | Tests | Preserve notes |
|---|---|---|---|
| Create request (kinds: project, update, hook, mode, skill, other; text ≤4000; name regex) | `server.js createRequest` L241–268 | `control-panel.test.js`, `project-form.test.js` | Update targets only `done` project folders (`finishedProjects` L237–239). |
| Approve/reject only from `awaiting_approval`; sets `decidedAt` | `server.js decideRequest` L271–283 | `lifecycle-v14.test.js`, `control-panel.test.js` | Comment: only panel decides; agent cannot approve own plan. |
| Request plan writing (`setPlan`) and status changes (`setStatus`, `done`, `reject`) | `requests.js` L70–124 | `workflow.test.js` | `done` blocked for `kind === 'project'`. |
| Request delete | `server.js deleteRequest` L385–390 | `control-panel.test.js` (assumed) | No audit; documented as debt TD-21. |
| Read plan markdown | `server.js readPlan` L375–383 (`GET /api/requests/:id/plan`) | `control-panel.test.js` | — |
| Polling/watch CLI | `requests.js watch/poll` L27–50 | — | — |

## 2. Worker: serial build / review / finish

| Feature | Where | Tests | Preserve notes |
|---|---|---|---|
| Only `approved` project/update requests are built | `worker.js runOnce` L266–268 | `workflow.test.js` | — |
| Branch per request `agent/<id>` (reuse or create), never base branch | L279–285 | `workflow.test.js` | Parallel requires branch absent instead — document difference. |
| DAG task plan validation + hash check (≤50 tasks) | L294–314; `task-decomposer.js` | `workflow.test.js`, `routing.test.js` | Task plan file/status stored on request. |
| Prompt construction with fixed build rules in system prompt, plan/skills in task | `buildTask` L151–166; `prompts/build-rules.md` | `workflow.test.js` | Cached-prefix design comment L32–33. |
| Points routing per step | `route.js route` L79–88 | `routing.test.js` (23) | Plan/review always opus. |
| One retry with model escalation on failure | `worker.js` L339–346; `route.js escalate` L91–97 | `workflow.test.js` | Serial only; parallel lacks it (TD-02). |
| Optional quality gate `taskCheck` (`npm-test`, `node-test`) | L237–247, L347 | `workflow.test.js` | Only when DAG steps exist and `request.taskCheck` set; serial only. |
| Repair attempt after failed check with escalated model | L356–366; `memory-distiller.checkFailed` | `workflow.test.js` | — |
| Status `running` → `built` / `failed`; monitor events | L264–384; `monitorEvent` L44–52 | `workflow.test.js`, `live-monitor.test.js` | Event format not V2 contract. |
| Review requires `built`/`reviewed`; parallel branch check; serial `reviewedTree` | `review` L453–498 | `workflow.test.js`, `lifecycle-v14.test.js`, `staged-parallel-integration-v15.test.js` | Serial review stages files (`git add -A`) — side effect to keep or refactor carefully. |
| Verdict parser `VERDICT: OK|BLOCKER`; unparseable → `NONE` | `verdictOf` L198–202 | `workflow.test.js` | V2 must add structured JSON with fallback to this. |
| BLOCKER triggers memory distillation | `review` L496; `distill` L184–194 | `memory.test.js` (indirect), `workflow.test.js` | — |
| Finish requires `reviewed` + verdict `OK`; detects change after review | `finish` L500–533 | `workflow.test.js`, `lifecycle-v14.test.js` | Serial: `write-tree` equals `reviewedTree`; parallel: branch head equals `parallelCommit`. |
| Serial finish commits with fixed identity and returns to base branch | L514–530; `IDENTITY` L36 | `workflow.test.js` | Branch not merged; `afterFinish` distillation. |
| Parallel finish marks done without merging | L507–512 | `staged-parallel-integration-v15.test.js` (engine only) | No worker-level test. |

## 3. Parallel execution stack (v1.5, opt-in)

| Feature | Where | Tests | Preserve notes |
|---|---|---|---|
| Task planner (LLM produces task plan JSON) | `task-planner.js`; `worker.js planTasks` L206–234 | `workflow.test.js` (assumed) | `plan-tasks` CLI. |
| DAG validation + topological sort | `task-decomposer.js` | `routing.test.js`, workflow | ≤50 tasks. |
| Safe scheduler wave preview (`maxParallel` 1–4, conflict avoidance) | `safe-scheduler.js preview` L11–46; `previewSchedule` L251–262 | `routing.test.js`, workflow | CLI `preview-schedule`. |
| Isolated worktrees per task | `isolated-worktree-manager.js` | `worktree-manager-integration-v15`, `worktree-identity-v15`, `worktree-root-v15` | `remove` exists but unused in prod. |
| File guard: declared files only, symlink rejection | `worktree-file-guard.js check` L8–145 | `worktree-file-guard-v15`, `worktree-symlink-guard-v15`, `worktree-symlink-v15` | Security-critical. |
| Bounded async runner (timeout, output cap, Windows tree kill) | `async-claude-runner.js run` L7–88 | `tests/runner-hardening.test.js` | Used by parallel; keep for recovery/quality too. |
| Staging branch + cherry-pick per wave + conflict reset | `staged-parallel-integration.js run` L24–101 | `staged-parallel-integration-v15` | Returns `mergedToProject:false`; staging/worktrees left on disk. |
| Publish `agent/<id>` at staging commit; store parallel metadata | `worker.js` L441–445 | engine test only | Review uses `base..commit` diff. |
| `parallel-status` command | L544–558 | — | Keep flags compatible or fix contradictory values. |

## 4. Model routing

| Feature | Where | Tests | Preserve notes |
|---|---|---|---|
| Default tiers haiku/sonnet/opus/fable | `route.js DEFAULTS` L18–23 | `routing.test.js` | `models.json` override support L39. |
| Points scoring by task description/files/etc. | `score` L58–77 | `routing.test.js` (23) | V2 adaptive router must keep this as fallback (plan Phase 06). |
| Route and escalate (haiku→sonnet→opus) | `route` L79–88; `escalate` L91–97 | `routing.test.js` | — |
| CLI scoring helper | L101–111 | `routing.test.js` | — |

## 5. Memory (signed approval model)

| Feature | Where | Tests | Preserve notes |
|---|---|---|---|
| Lessons/proposals/decisions files under `.agent/memory/` | `memory.js` L27–35 | `memory.test.js` (14) | Runtime, gitignored. |
| HMAC-SHA256 signed decisions; key at `~/.agent009/memory.key`; unsigned lines rejected | `memory.js` L34–45, `decisions` L95–113; `server.js memoryKey` L292–298 | `memory.test.js` | Safety property: lessons only via signed approved decisions (golden). |
| Scope matching (project/kind/files) | `memory.js` L115–133 | `memory.test.js` | — |
| Active rules selection (env/expiry/status), max 5 injected | `activeRules` L138–145, `rulesBlock` L148–156, `MAX_RULES` 5, `RULE_MAX` 240, `MAX_BLOCK` 1200 | `memory.test.js` | — |
| Forbidden-rule filter (push/merge/reset, bypass, auto-approve, etc.) | `FORBIDDEN` L25 | `memory.test.js` | Security-critical. |
| `repeatedLessonFor` detects repeated lessons | L177–179 | `memory.test.js` | Basis for `ineffective`. |
| Proposals raised at 2 occurrences, 3 per run, 10 categories, max 200 lessons | `memory-distiller.js` L46–91 | `memory.test.js` | — |
| Distillation hooks: afterReview (BLOCKER), checkFailed, afterFinish | L95–125 | `workflow.test.js`/`memory.test.js` | — |
| Dashboard decision APIs: add (default 90 days, max 3650), revoke, decide proposal | `server.js` L289–353 | `memory.test.js`, `control-panel.test.js` | Approval cookie gate. |
| `memoryState()` aggregated view incl. computed `ineffective` | `server.js` L355–372 | `memory.test.js` | — |
| Prompt/session injection via hook | `hooks/requests-inbox.js` L55–79 | `notify.test.js`/`memory.test.js` | — |
| Worker rules injection | `worker.js rulesFor` L170–176 | `workflow.test.js` | Serial only. |

## 6. Hooks (5 scripts, 9 registrations)

| Feature | Script | Tests | Preserve notes |
|---|---|---|---|
| Graph refresh on Edit/Write/MultiEdit (structural changes only) | `post-file-edit.js` | `notify.test.js`/`live-monitor.test.js` (partial) | Calls Graphify; skip logic. |
| Pre-commit check on Bash/PowerShell (SPFx/ES5 rules; skips `.agent/`, `companion/`) | `pre-commit-check.js` | not directly tested? (workflow partial) | Phase 05 moves rules to profile; **needs approval**. |
| Pending requests + mode + approved rules injection | `requests-inbox.js` | `notify.test.js` (partial) | UserPromptSubmit + SessionStart. |
| Stop notification | `notify-done.js` | `notify.test.js` (5) | Not in DEFAULT_HOOKS; live `builtin:false`. |
| Companion event stream `events.jsonl` (4 registrations, rotate 512K→128K) | `companion-events.js` | `live-monitor.test.js` (3) | Companion depends on schema; migrate carefully in Phase 09. |
| Sync hooks into `.claude/settings.json` from `hooks.json` | `server.js syncSettings` L445–456 | `control-panel.test.js` | Only panel writes. |

## 7. Dashboard, telemetry, security

| Feature | Where | Tests | Preserve notes |
|---|---|---|---|
| Local-only host check, `?k=` session token → cookie, approval cookie gate, `X-Agent-UI` header for non-GET | `server.js handleRequest` L894–957 | `control-panel.test.js` (26), `caching.test.js` (5) | Phase 08 must keep `?k=` rule (plan acceptance §8). |
| Static panel, dashboard, CSS; `/api/state` aggregate | `server.js` | `dashboard*`, `control-panel`, `project-form` | — |
| Telemetry + execution intelligence, "unconfirmed after 90s", `subagents: null` | `telemetry.js` | `execution-intelligence.test.js` (5) | Honest-unknown principle; Phase 08 extends. |
| Graph card / graph rebuild endpoint / status | `server.js graphStatus` L610–635; `POST /api/graph/rebuild` | `graph-card.test.js` (8) | — |
| Hooks management API + hook test | `server.js dispatch`; `runHook` L535–562 | `control-panel.test.js` | — |
| Modes/skills read/write APIs | `server.js` | `control-panel.test.js` | — |
| Agent config sync (`agent.json` → CLAUDE.md / settings) | `syncClaudeMd` L484–510, `syncAll` L512–518 | `control-panel.test.js` | CLAUDE.md not rewritten automatically except synced fields. |

## 8. Companion

| Feature | Where | Tests | Preserve notes |
|---|---|---|---|
| 10 visual states incl. SUCCESS rule (only after seen working) | `state-controller.js` | `state-controller.test.js` (69 total companion) | Phase 09 acceptance: preserve success rule. |
| Event tailing + requests diffing | `agent-events.js` | `agent-events.test.js` | `startAtEnd` behavior. |
| FPS tiers (60/30/12), hidden pauses, static draw at amplitude 0 | `renderer/app.js targetFps` L63–68, `draw` L70–87 | not directly tested? (renderer not unit-tested — ASSUMPTION) | Phase 09 only needs to tune/extend. |
| Drag, hover, menu, sounds, GLB model load with error fallback | `renderer/app.js`, `main/movement.js`, `renderer/scene.js`, `character.js`, `sounds.js` | `movement.test.js`, `pose.test.js`, `sounds.test.js`, rig tests | — |
| Demo mode, state logging | `main/main.js` (`--demo`, `--log-state`), companion README | — | — |

## 9. Installer and packaging

| Feature | Where | Tests | Preserve notes |
|---|---|---|---|
| Copy agent into target project (skip list), import project hooks, merge permissions | `install-agent.js` | `installer.test.js` (7; 1 fails due to settings drift) | Phase 10 extends with profiles/DB/doctor. |
| Windows launcher and install bat | `install-agent.bat`, `node-agent009.cmd`, `companion/start-companion.bat` | — | `node-agent009.cmd` pins Node v20.18.0. |
| Companion scripts (`start`, `test`, `demo`) | `companion/package.json`, `companion/scripts/start.js` | — | — |

## 10. What must NOT be rebuilt in V2

- The signed memory safety model (extend it).
- Points router core (wrap with adaptive layer).
- Parallel engine primitives (DAG, scheduler, worktree guard/manager, async runner, staging integration) —
  refactor into `core/` in Phase 04, do not reimplement.
- Companion state controller/success rule and FPS tiers — extend.
- Dashboard session-key security model — extend.
- Corrupt-JSON protection and atomic write pattern — keep and reuse in SQLite migration/export.
- Existing CLI commands: `worker.js run-once|review|finish|plan-tasks|preview-schedule|parallel-build|parallel-status`,
  `requests.js list|all|watch|done|reject`, `route.js` CLI, `install-agent.js`.

## 11. Existing features known to be incomplete (fix, not rebuild)

- Parallel build parity with serial (memory, escalation, quality, prompt context).
- Non-project request governance.
- `reviewed`+BLOCKER exit path (rework) and stuck live record `req-mvmdigak-gm`.
- Worktree cleanup after parallel builds.
- `parallel-status` contradictory flags.
- `DEFAULT_HOOKS` missing `notify-done`.
- Docs drift (push denial claim, hook table, path prefixes).
