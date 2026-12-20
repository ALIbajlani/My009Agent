---
kind: error_handling
name: 'Error Handling in Agent 009: Process-Exit, Try/Catch, and State-Driven Error Events'
category: error_handling
scope:
    - '**'
source_files:
    - .agent/tools/worker.js
    - .agent/tools/install-agent.js
    - .agent/tools/async-claude-runner.js
    - .agent/tools/memory.js
    - .agent/tools/memory-distiller.js
    - .agent/tools/requests.js
    - .agent/tools/route.js
    - .agent/tools/task-decomposer.js
    - .agent/hooks/companion-events.js
    - .agent/hooks/post-file-edit.js
    - .agent/hooks/pre-commit-check.js
    - .agent/hooks/requests-inbox.js
    - companion/src/main/state-controller.js
    - companion/src/preload/bridge.js
    - companion/src/renderer/app.js
---

## What system/approach is used

The repository does not define a shared error type hierarchy or a centralized error middleware. Instead, error handling is split across three independent patterns depending on the process boundary:

1. **CLI/worker processes** (`.agent/tools/worker.js`, `.agent/tools/install-agent.js`) — errors are reported by printing to `stderr` and terminating the process with an explicit exit code via local helper functions (`die(message, code)` in `worker.js`, `fail(message)` in `install-agent.js`). There is no exception propagation; callers validate inputs and call `die` directly.
2. **Electron companion** (`companion/src/main/state-controller.js`, `companion/src/preload/bridge.js`, `companion/src/renderer/app.js`) — errors from the agent arrive as structured events carrying `{ state: 'error', message }`. The renderer catches model-loading failures and reports them through a single bridge method `reportModelError(message)`, which forwards a truncated string to the main process.
3. **Hooks and tools** (`.agent/hooks/*`, `.agent/tools/*`) — errors are swallowed with bare `try { ... } catch (err) { /* silent */ }` blocks so that a failing hook never blocks the agent workflow.

## Key files and packages

- `.agent/tools/worker.js` — defines `die(message, code)` (line 54) and uses it throughout for validation failures, missing files, invalid plans, branch-switch failures, and build-step failures. Exit codes carry meaning: `1` = generic failure, `2` = bad input / malformed data, `3` = policy violation (e.g. plan outside project, plan changed after approval).
- `.agent/tools/install-agent.js` — defines `fail(message)` (line 47) and calls it for invalid settings, non-folder targets, and self-targeting.
- `.agent/tools/async-claude-runner.js` — wraps child-process lifecycle in `try/catch` around `child.kill()` and `process.kill(-pid, 'SIGKILL')` to avoid throwing when killing already-exited processes; watchdog termination is itself wrapped so a kill failure cannot mask the original rejection.
- `.agent/tools/memory.js`, `.agent/tools/memory-distiller.js`, `.agent/tools/requests.js`, `.agent/tools/route.js`, `.agent/tools/task-decomposer.js` — defensive `try/catch` around `JSON.parse` / `fs.readFileSync` returning fallbacks (`null`, `[]`, `0`) rather than propagating.
- `.agent/hooks/companion-events.js`, `.agent/hooks/post-file-edit.js`, `.agent/hooks/pre-commit-check.js`, `.agent/hooks/requests-inbox.js` — all wrap JSON parsing and file reads in `try/catch` with empty bodies, explicitly designed so hook failures do not block the agent.
- `companion/src/main/state-controller.js` — `handle(e)` dispatches event types; `state === 'error'` and `task.failed` both route to `this.fail(e)` (lines 82, 99), which sets a transient `{ anim: 'ERROR', message }` shown for `errorMs` milliseconds before expiring.
- `companion/src/preload/bridge.js` — exposes exactly one error-reporting entry point `reportModelError(message)` (line 26) that truncates to 300 chars and sends `'companion:model-error'` over IPC.
- `companion/src/renderer/app.js` — `syncModel(url)` (line 43) catches load failures, calls `bridge.reportModelError(...)`, resets `loadedModel` to `''`, and falls back to `createDefaultCharacter()`.

## Architecture and conventions

- **No custom error classes.** Errors are plain strings passed to `die`/`fail`, or plain objects/events with a `message` field. There is no `class *Error extends Error` anywhere in the codebase.
- **Process boundaries use exit codes, not exceptions.** `worker.js` treats its own process as a command-line tool: every fatal condition calls `die(..., code)` and exits immediately. Callers of `runClaude` check `run.code !== 0` and then call `die` again with a context-specific message, so the exit code bubbles up conceptually but is re-emitted at each stage.
- **Errors flow into the UI as events, not exceptions.** The companion's state machine accepts `{ state: 'error' }` events and converts them into a transient animation/message pair. This means the agent can signal "I failed" without crashing the Electron process.
- **Silent degradation is the default for non-fatal I/O.** Every `JSON.parse` / `readFileSync` in hooks and tools is wrapped in `try/catch` returning a safe default. The comment in `memory-distiller.js` and `worker.js` (`learn` function, line 178) states this intent explicitly: learning/memory updates never block the workflow.
- **Child-process cleanup is defensively wrapped.** `async-claude-runner.js` guards `child.kill()` and `process.kill(-pid, 'SIGKILL')` in separate try/catch blocks, and wraps `terminateTree()` so a kill failure cannot suppress the original promise rejection.
- **Renderer-side errors are funneled through a single bridge API.** The renderer has no direct access to the main process except through `contextBridge.exposeInMainWorld('companion', {...})`; `reportModelError` is the only way to surface a renderer error upward.

## Conventions and constraints observed

- Fatal CLI/tool errors go through `die(message, code)` in `worker.js` and `fail(message)` in `install-agent.js`; there is no other exit mechanism used for user-facing failures.
- Exit codes in `worker.js` follow a de-facto convention: `1` for external command/tool failure, `2` for malformed input/data, `3` for policy/validation violations (plan path safety, hash mismatch, missing folder). These are documented implicitly by their repeated usage.
- Non-fatal I/O and parsing failures are caught and return fallback values (`null`, `[]`, `0`, `{}`) rather than being rethrown.
- Hook callbacks are always wrapped in `try/catch` with empty bodies, documented by comments such as `/* never block the agent */` in `companion-events.js`.
- Agent-to-companion error signaling uses `{ state: 'error', message }` events consumed by `CompanionStateController.handle` and rendered as a transient `ERROR` animation.
- Renderer model-load failures call `bridge.reportModelError(message)` and fall back to a default character instead of crashing the page.
- No `panic`/`recover` equivalent exists (not applicable to JS); unhandled rejections are not globally caught anywhere in the visible code.