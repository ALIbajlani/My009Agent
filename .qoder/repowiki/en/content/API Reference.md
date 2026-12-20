# API Reference

<cite>
**Referenced Files in This Document**
- [server.js](file://.agent/ui/server.js)
- [main.js](file://companion/src/main/main.js)
- [bridge.js](file://companion/src/preload/bridge.js)
- [agent-events.js](file://companion/src/main/agent-events.js)
- [events.js](file://companion/src/shared/events.js)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Control Panel HTTP API](#control-panel-http-api)
6. [Desktop Companion IPC API](#desktop-companion-ipc-api)
7. [Dependency Analysis](#dependency-analysis)
8. [Performance Considerations](#performance-considerations)
9. [Troubleshooting Guide](#troubleshooting-guide)
10. [Conclusion](#conclusion)

## Introduction
This document describes MySubAgent’s public integration surfaces:
- Control Panel HTTP API: a local-only REST interface for request management, configuration access, and system status.
- Desktop Companion IPC API: an Electron-based message protocol that synchronizes agent state to a desktop companion window.

The Control Panel binds to `127.0.0.1` by default and requires a session cookie for approval endpoints. The Desktop Companion reads local event files and exposes a small validated IPC surface to its renderer process.

[No sources needed since this section summarizes without analyzing specific files]

## Project Structure
The relevant implementation is split between:
- `.agent/ui/server.js`: the Control Panel HTTP server, file-backed state, and sync logic.
- `companion/src/main/main.js`: the Electron main process hosting the companion window, tray, and IPC handlers.
- `companion/src/preload/bridge.js`: the secure bridge exposing a minimal API to the renderer.
- `companion/src/main/agent-events.js`: polling of agent event files and request snapshots.
- `companion/src/shared/events.js`: shared event contract and normalization.

```mermaid
graph TB
subgraph "Control Panel"
UI["Browser UI"]
Server[".agent/ui/server.js"]
StateFiles[".agent/state/*.json"]
ClaudeSettings[".claude/settings.json"]
ClaudeMd["CLAUDE.md"]
end
subgraph "Desktop Companion"
Main["companion/src/main/main.js"]
Bridge["companion/src/preload/bridge.js"]
Events["companion/src/main/agent-events.js"]
Contract["companion/src/shared/events.js"]
AgentState[".agent/state/events.jsonl<br/>.agent/state/requests.json"]
end
UI --> Server
Server --> StateFiles
Server --> ClaudeSettings
Server --> ClaudeMd
Main --> Bridge
Main --> Events
Events --> AgentState
Events --> Contract
```

**Diagram sources**
- [server.js:17-39](file://.agent/ui/server.js#L17-L39)
- [server.js:908-957](file://.agent/ui/server.js#L908-L957)
- [main.js:11-24](file://companion/src/main/main.js#L11-L24)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [server.js:1-39](file://.agent/ui/server.js#L1-L39)
- [main.js:1-24](file://companion/src/main/main.js#L1-L24)

## Core Components
- Control Panel HTTP server:
  - Binds to `127.0.0.1`, port from environment or default `4317`.
  - Serves HTML/CSS and JSON APIs under `/api/*`.
  - Persists state to `.agent/state/*.json` and updates `.claude/settings.json` and `CLAUDE.md`.
  - Requires a session cookie for approval endpoints and a custom header for non-GET mutations.
- Desktop Companion:
  - Electron main process manages window, tray, settings, and animation loop.
  - Polls `.agent/state/events.jsonl` and `.agent/state/requests.json` for live state.
  - Exposes a narrow IPC bridge to the renderer with strict validation.

**Section sources**
- [server.js:17-25](file://.agent/ui/server.js#L17-L25)
- [server.js:908-957](file://.agent/ui/server.js#L908-L957)
- [main.js:11-24](file://companion/src/main/main.js#L11-L24)
- [agent-events.js:101-158](file://companion/src/main/agent-events.js#L101-L158)

## Architecture Overview
```mermaid
sequenceDiagram
participant Browser as "Browser"
participant Panel as "Control Panel Server"
participant FS as "Local Files"
participant Claude as "Claude Code Settings"
Browser->>Panel : GET /?k=<token>
Panel-->>Browser : 302 + Set-Cookie
Browser->>Panel : GET /api/state
Panel->>FS : Read .agent/state/*.json
Panel->>Claude : Sync hooks/model
Panel-->>Browser : { ok : true, state }
Browser->>Panel : POST /api/requests (with X-Agent-UI)
Panel->>FS : Write requests.json
Panel->>Claude : Update settings and CLAUDE.md
Panel-->>Browser : { ok : true, state }
```

**Diagram sources**
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)
- [server.js:945-957](file://.agent/ui/server.js#L945-L957)
- [server.js:444-518](file://.agent/ui/server.js#L444-L518)

## Control Panel HTTP API
Base URL: `http://127.0.0.1:4317`

### Authentication and Security
- Host restriction: only `127.0.0.1:<PORT>` or `localhost:<PORT>` are accepted.
- Session cookie: approval endpoints require a cookie set via the link printed by the server (`/?k=<token>`).
- Mutation header: all non-GET requests must include `X-Agent-UI: 1`.
- Body size limit: 256 KB per request; invalid JSON returns 400.

| Aspect | Value |
|---|---|
| Bind address | `127.0.0.1` |
| Default port | `4317` (override via `AGENT_UI_PORT`) |
| Root project | `AGENT_ROOT` or parent of `.agent/ui` |
| Cookie name | `agent009_session` |
| Required header for writes | `X-Agent-UI: 1` |
| Max body size | 256 KB |

**Section sources**
- [server.js:17-25](file://.agent/ui/server.js#L17-L25)
- [server.js:755-767](file://.agent/ui/server.js#L755-L767)
- [server.js:773-791](file://.agent/ui/server.js#L773-L791)
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)

### Common Response Format
- Success responses for mutation endpoints return `{ ok: true, state: ... }`.
- Error responses return `{ error: "..." }` with appropriate HTTP status codes.
- GET endpoints return resource-specific JSON objects.

**Section sources**
- [server.js:760-771](file://.agent/ui/server.js#L760-L771)
- [server.js:793-801](file://.agent/ui/server.js#L793-L801)

### Endpoints

#### System Status
- `GET /api/state`
  - Returns current panel state including agent config, modes, skills, hooks, events, models, graph status, requests, projects, memory, and launch command.
  - No authentication required beyond host check.

- `GET /api/telemetry`
  - Returns telemetry data built from the project root.

**Section sources**
- [server.js:933-947](file://.agent/ui/server.js#L933-L947)
- [server.js:637-658](file://.agent/ui/server.js#L637-L658)

#### Requests
- `POST /api/requests`
  - Creates a new request.
  - Request body fields:
    - `kind`: one of `project`, `update`, `hook`, `mode`, `skill`, `other`.
    - `text`: description (required, trimmed, max 4000 characters).
    - `name`: optional skill name (lowercase alphanumeric and hyphens).
    - `folder`: required when `kind` is `update`; must match a finished project folder.
  - Response: `{ ok: true, state }`.

- `DELETE /api/requests/:id`
  - Deletes a request by id.
  - Response: `{ ok: true, state }`.

- `POST /api/requests/:id/decision`
  - Approve or reject a plan awaiting approval.
  - Request body: `{ decision: "approve" | "reject" }`.
  - Requires session cookie.
  - Response: `{ ok: true, state }`.

- `GET /api/requests/:id/plan`
  - Reads the plan markdown for a request.
  - Returns `{ id, content }`.

**Section sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [server.js:374-390](file://.agent/ui/server.js#L374-L390)
- [server.js:830-850](file://.agent/ui/server.js#L830-L850)
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)

#### Skills
- `POST /api/skills`
  - Creates a skill markdown file.
  - Request body fields:
    - `name`: lowercase alphanumeric and hyphens.
    - `title`: displayed title.
    - `description`: usage guidance.
    - `content`: optional full markdown content (max 256 KB).
  - Response: `{ ok: true, state }`.

- `GET /api/skills/:name`
  - Returns `{ name, content }`.

- `PUT /api/skills/:name`
  - Replaces skill content.
  - Request body: `{ content }` (required, trimmed, max 256 KB).
  - Response: `{ ok: true, state }`.

- `DELETE /api/skills/:name`
  - Deletes a skill file.
  - Response: `{ ok: true, state }`.

**Section sources**
- [server.js:683-702](file://.agent/ui/server.js#L683-L702)
- [server.js:810-823](file://.agent/ui/server.js#L810-L823)

#### Modes
- `GET /api/modes/:name`
  - Returns mode metadata and content.
  - Mode changes are managed through requests rather than direct write.

**Section sources**
- [server.js:184-193](file://.agent/ui/server.js#L184-L193)
- [server.js:704-708](file://.agent/ui/server.js#L704-L708)
- [server.js:825-828](file://.agent/ui/server.js#L825-L828)

#### Hooks
- `POST /api/hooks`
  - Creates a hook entry.
  - Request body fields:
    - `event`: one of `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `Stop`, `SessionStart`, `UserPromptSubmit`, `Notification`.
    - `matcher`: tool matcher pattern (optional, max 200 chars, no line breaks).
    - `condition`: condition expression (optional, max 200 chars, no line breaks).
    - `command`: single-line command (required, max 500 chars, no line breaks).
    - `timeout`: seconds (1–600).
    - `statusMessage`: short status text (max 120 chars).
    - `enabled`: boolean (default true).
  - Response: `{ ok: true, state }`.

- `PUT /api/hooks/:id`
  - Updates an existing hook.
  - Same schema as create; preserves builtin flag.
  - Response: `{ ok: true, state }`.

- `DELETE /api/hooks/:id`
  - Removes a user-created hook. Built-in hooks cannot be deleted; disable them instead.
  - Response: `{ ok: true, state }`.

- `POST /api/hooks/:id/test`
  - Executes a hook with a payload and returns execution result.
  - Request body: `{ payload: object }`.
  - Response: `{ exitCode, stdout, stderr }`.

**Section sources**
- [server.js:43-61](file://.agent/ui/server.js#L43-L61)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [server.js:717-751](file://.agent/ui/server.js#L717-L751)
- [server.js:852-862](file://.agent/ui/server.js#L852-L862)

#### Memory Decisions and Proposals
- `POST /api/memory/decisions`
  - Adds a signed decision record.
  - Request body fields:
    - `scope`: cleaned scope string.
    - `rule`: cleaned rule string.
    - `rationale`: short rationale (max 500 chars).
    - `days`: retention days (1–3650; defaults applied if omitted).
  - Response: `{ ok: true, state }`.

- `POST /api/memory/decisions/:id/revoke`
  - Revokes an active decision by id.
  - Requires session cookie.
  - Response: `{ ok: true, state }`.

- `POST /api/memory/proposals/:id/decision`
  - Approves or rejects a pending proposal.
  - Request body:
    - `decision`: `approve` or `reject`.
    - Optional overrides: `rule`, `scope`, `days`.
  - Response: `{ ok: true, state }`.

**Section sources**
- [server.js:285-372](file://.agent/ui/server.js#L285-L372)
- [server.js:839-847](file://.agent/ui/server.js#L839-L847)
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)

#### Agent Configuration
- `POST /api/agent`
  - Saves agent configuration.
  - Request body fields:
    - `name`: agent name (required, max 40 chars, no line breaks).
    - `mode`: must exist in `.agent/modes`.
    - `model`: one of supported choices.
  - Response: `{ ok: true, state }`.

**Section sources**
- [server.js:417-425](file://.agent/ui/server.js#L417-L425)
- [server.js:806-808](file://.agent/ui/server.js#L806-L808)

#### Graph and Checks
- `POST /api/graph/rebuild`
  - Runs the graph rebuild tool and returns result plus updated graph status.
  - Response: `{ exitCode, output, graph: {...} }`.

- `POST /api/check`
  - Validates provided files against the project checker script.
  - Request body: `{ files: string[] }` (paths inside project root).
  - Response: `{ exitCode, output }`.

**Section sources**
- [server.js:864-884](file://.agent/ui/server.js#L864-L884)

### Error Handling Strategy
- Input validation errors return 400 with a human-readable message.
- Missing resources return 404.
- Conflicting states (e.g., approving a non-pending item) return 409.
- Over-sized bodies return 413.
- Unauthorized approvals return 403.
- All errors use `{ error: "..." }`.

**Section sources**
- [server.js:65-69](file://.agent/ui/server.js#L65-L69)
- [server.js:769-771](file://.agent/ui/server.js#L769-L771)
- [server.js:793-801](file://.agent/ui/server.js#L793-L801)

### Rate Limiting and Versioning
- No explicit rate limiting is implemented.
- No versioned URL prefix is used; endpoints are stable under `/api/*`.

[No sources needed since this section provides general guidance]

### Client Implementation Guidelines
- Always send `X-Agent-UI: 1` on non-GET requests.
- Use the session cookie obtained from the server’s printed link for approval endpoints.
- Handle pagination-like behavior by re-fetching `/api/state` after mutations.
- Respect body size limits and validate input before sending.

**Section sources**
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)
- [server.js:773-791](file://.agent/ui/server.js#L773-L791)

## Desktop Companion IPC API
The Desktop Companion is an Electron application. The renderer receives state updates and can send a small set of validated messages back to the main process.

### Renderer-to-Main IPC Messages
All messages originate from the renderer through the `companion` bridge.

| Message | Direction | Payload | Behavior |
|---|---|---|---|
| `companion:interactive` | Renderer → Main | `boolean` | Enables or disables click-through while pointer is over the character. |
| `companion:drag` | Renderer → Main | `"start"` or `"end"` | Starts or ends dragging the window. |
| `companion:menu` | Renderer → Main | none | Opens the context menu. |
| `companion:ready` | Renderer → Main | none | Triggers initial state push. |
| `companion:model-error` | Renderer → Main | `string` (max 300 chars) | Reports model loading error. |

Validation rules:
- Sender must be the companion’s own window.
- Types are strictly checked; invalid payloads are ignored.

**Section sources**
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

### Main-to-Renderer Event
- Channel: `companion:update`
- Payload includes view, walking state, direction, visibility, pause state, motion amplitude, size, model URL, sound, and volume.

**Section sources**
- [bridge.js:8-12](file://companion/src/preload/bridge.js#L8-L12)
- [main.js:82-96](file://companion/src/main/main.js#L82-L96)

### Agent Event Protocol
Events are produced by the agent and consumed by the companion through local files.

Event shape:
- `type`: one of `task.started`, `task.progress`, `task.waiting`, `task.completed`, `task.failed`, `task.cancelled`, `task.ended`, `agent.status`, `agent.needs_input`.
- `taskId`: string identifier (session id or `req:<requestId>`).
- `timestamp`: milliseconds since epoch.
- `state`: for `agent.status`, one of `idle`, `thinking`, `working`, `waiting`, `success`, `error`, `needs_input`.
- `activity`: short running activity name.
- `message`: short human text.
- `source`: short producer label.

Normalization:
- Unknown types or invalid fields are dropped.
- Text fields are truncated to safe lengths.

```mermaid
flowchart TD
Start(["Poll"]) --> CheckConn{"State dir exists?"}
CheckConn --> |No| Wait["Wait next interval"]
CheckConn --> |Yes| ReadEvents["Read new lines from events.jsonl"]
ReadEvents --> Normalize["Normalize each event"]
Normalize --> Valid{"Valid event?"}
Valid --> |No| Skip["Skip line"]
Valid --> |Yes| Emit["Emit normalized event"]
Emit --> DiffRequests["Diff requests.json snapshot"]
DiffRequests --> MapStatus["Map status changes to lifecycle events"]
MapStatus --> Wait
```

**Diagram sources**
- [agent-events.js:10-46](file://companion/src/main/agent-events.js#L10-L46)
- [agent-events.js:48-90](file://companion/src/main/agent-events.js#L48-L90)
- [agent-events.js:117-150](file://companion/src/main/agent-events.js#L117-L150)
- [events.js:16-56](file://companion/src/shared/events.js#L16-L56)

**Section sources**
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

### Process Synchronization Mechanisms
- File-based polling:
  - `events.jsonl` is read incrementally using offsets; rotation resets offset safely.
  - `requests.json` is polled less frequently and diffed to derive lifecycle events.
- Connection health:
  - Presence of `.agent/state` directory determines connection status.
- Animation and UI updates:
  - Main process pushes view updates to the renderer via `companion:update`.
  - Window movement, drag, and interactivity are synchronized through validated IPC.

**Section sources**
- [agent-events.js:10-46](file://companion/src/main/agent-events.js#L10-L46)
- [agent-events.js:101-158](file://companion/src/main/agent-events.js#L101-L158)
- [main.js:82-96](file://companion/src/main/main.js#L82-L96)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)

### Security Considerations
- Control Panel:
  - Localhost binding prevents remote exposure.
  - Session cookie restricts approval actions to the browser session opened via the server’s link.
  - Custom header blocks cross-site writes.
- Desktop Companion:
  - Preload bridge exposes only a narrow, validated API.
  - IPC handlers verify sender identity and value types.
  - Renderer cannot read files or run commands directly.

**Section sources**
- [server.js:755-767](file://.agent/ui/server.js#L755-L767)
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

## Dependency Analysis
```mermaid
graph LR
Server[".agent/ui/server.js"] --> State[".agent/state/*.json"]
Server --> Settings[".claude/settings.json"]
Server --> ClaudeMd["CLAUDE.md"]
Main["companion/src/main/main.js"] --> Bridge["companion/src/preload/bridge.js"]
Main --> AgentEvents["companion/src/main/agent-events.js"]
AgentEvents --> SharedEvents["companion/src/shared/events.js"]
AgentEvents --> EventsFile[".agent/state/events.jsonl"]
AgentEvents --> RequestsFile[".agent/state/requests.json"]
```

**Diagram sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [main.js:11-24](file://companion/src/main/main.js#L11-L24)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [main.js:11-24](file://companion/src/main/main.js#L11-L24)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)

## Performance Considerations
- Control Panel:
  - File writes use atomic rename to avoid partial state.
  - Large bodies are rejected early to reduce processing overhead.
  - Graph rebuild and checks spawn external processes with timeouts.
- Desktop Companion:
  - Event polling uses efficient file offset tracking.
  - Request diffs avoid unnecessary state churn.
  - Animation loop throttles updates based on visibility and idle state.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Control Panel:
  - If approval endpoints return 403, open the link printed by the server to obtain the session cookie.
  - If non-GET requests return 403, add `X-Agent-UI: 1`.
  - For 413 errors, reduce request body size below 256 KB.
  - Use `/api/state` to inspect current configuration and graph freshness.
- Desktop Companion:
  - If the window does not show updates, ensure the renderer calls `ready()` and the main process sends `companion:update`.
  - If dragging or interactivity fails, verify IPC sender validation and payload types.
  - Use demo mode to preview state transitions without real agent data.

**Section sources**
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)
- [server.js:773-791](file://.agent/ui/server.js#L773-L791)
- [main.js:405-425](file://companion/src/main/main.js#L405-L425)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

## Conclusion
MySubAgent exposes two focused integration points:
- A secure, file-backed Control Panel HTTP API for managing requests, skills, modes, hooks, memory decisions, and agent configuration.
- A lightweight Desktop Companion IPC protocol that synchronizes agent state through validated messages and local event files.

Follow the authentication rules, respect input constraints, and use the provided endpoints and channels to integrate reliably.

[No sources needed since this section summarizes without analyzing specific files]