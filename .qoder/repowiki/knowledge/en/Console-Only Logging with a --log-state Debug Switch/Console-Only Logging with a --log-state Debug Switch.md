---
kind: logging_system
name: Console-Only Logging with a --log-state Debug Switch
category: logging_system
scope:
    - '**'
source_files:
    - companion/src/main/main.js
    - companion/package.json
    - .agent/hooks/pre-commit-check.js
    - .agent/tools/install-agent.js
    - .agent/tools/graph-deps.js
---

## What system/approach is used

The repository has **no logging framework**. There are no dependencies such as `winston`, `pino`, `bunyan`, `log4js`, `morgan`, or `electron-log` in any `package.json`. The only logging mechanism is the Node.js built-in `console` object (`console.log`, `console.error`) plus Electron's `webContents.on('console-message')` bridge.

There is no structured logger, no log-level configuration file, no log rotation, and no centralized sink. Log output goes directly to the process stdout/stderr of the Electron main process.

## Key files and packages

- `companion/src/main/main.js` — the single place where all companion logging happens. It uses `console.log` / `console.error` for startup, state transitions, pointer-interaction changes, model errors, and page console messages forwarded from the renderer.
- `companion/package.json` — declares only `three` (runtime) and `electron` (devDependency). No logging library is listed.
- `.agent/hooks/*.js` and `.agent/tools/*.js` — CLI scripts that use bare `console.log` / `console.error` for user-facing diagnostics (e.g. `pre-commit-check.js`, `install-agent.js`, `graph-deps.js`, `memory-distiller.js`).

## Architecture and conventions

**1. All companion logs originate in `companion/src/main/main.js`.** Every `console.*` call in the codebase lives there:

- `[page] ...` — forwards renderer-side `console` output via `win.webContents.on('console-message', ...)`, line 163–165.
- `[pointer] ...` — printed when click-through mode toggles, guarded by the `DEBUG` flag (line 182).
- `[state] ...` — prints the full current view on every state change, guarded by `DEBUG` (line 376–378).
- `[model] ...` — emitted when the renderer reports a model-load error (line 454).
- Unprefixed startup line: `Agent 009 companion started...` (line 477).

**2. A single `--log-state` CLI switch gates verbose logging.** At module load time (line 23):

```js
const DEBUG = process.argv.indexOf('--log-state') !== -1;
```

All high-volume debug lines check `if (DEBUG)` before printing. This is the only level-like control in the repo; it is a boolean toggle rather than a severity hierarchy.

**3. Renderer and preload do not log at all.** Searches under `companion/src/renderer/` and `companion/src/preload/` return zero matches for `console.` or any logger import. The renderer communicates exclusively through IPC (`companion:interactive`, `companion:drag`, `companion:menu`, `companion:ready`, `companion:model-error`), so its diagnostics reach the console only via the `console-message` bridge.

**4. Hooks and tools use plain `console.log` / `console.error`.** Scripts under `.agent/hooks/` and `.agent/tools/` emit human-readable text or JSON objects on stdout/stderr. For example, `pre-commit-check.js` writes either raw text or `JSON.stringify({ systemMessage: ... })` depending on whether it runs in hook mode. These are invoked by Claude Code hooks and consumed by the agent tooling, not by the companion.

**5. No log levels, no sinks, no formatting layer.** There is no abstraction around `console`; each call site formats its own strings inline. There is no shared logger module, no config file controlling verbosity, and no way to route logs to a file or external service.

## Conventions and constraints observed

- **Convention:** Companion log lines use a bracketed prefix tag (`[page]`, `[pointer]`, `[state]`, `[model]`) to make them distinguishable in stdout. This is an informal convention, not enforced by code.
- **Convention:** High-frequency debug output is wrapped in `if (DEBUG)` and requires the `--log-state` argument to appear on the command line. Without it, those lines are never produced.
- **Constraint (enforced):** The renderer is sandboxed (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` in `BrowserWindow` webPreferences, line 146–152), so renderer-side `console` calls cannot bypass the `console-message` bridge — they are funneled into the `[page]` log line unconditionally.
- **Constraint (enforced):** Only one instance may run. `app.requestSingleInstanceLock()` causes a second launch to `app.quit()` immediately (line 49–51), so there is exactly one console stream per machine.
- **Constraint (enforced):** IPC handlers validate both sender and payload type before acting (`fromOurWindow(event)` + `typeof` checks), which also means malformed messages silently drop instead of being logged as errors.
- **No rule documented or enforced** about log levels beyond the `DEBUG` boolean; no lint rule, test, or schema enforces the bracket-prefix convention.

In short: logging in this repo is ad-hoc `console` output gated by a single `--log-state` flag, with no framework, no levels, and no routing.