# Server Architecture

<cite>
**Referenced Files in This Document**
- [server.js](file://.agent/ui/server.js)
- [telemetry.js](file://.agent/ui/telemetry.js)
- [memory.js](file://.agent/tools/memory.js)
- [index.html](file://.agent/ui/index.html)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Troubleshooting Guide](#troubleshooting-guide)
9. [Conclusion](#conclusion)

## Introduction
This document explains the Control Panel Server Architecture for the HTTP server that powers the agent’s control panel. It covers server setup, routing configuration, request handling, security measures (local-only binding and session-based approvals), file system access controls, data validation, middleware-like processing, error handling, logging, and how the server integrates with the file-based state management system. Practical guidance is included for adding endpoints, implementing authentication, and extending functionality. Performance considerations, connection pooling, and resource management are also addressed.

## Project Structure
The server is implemented as a single Node.js module that:
- Binds to 127.0.0.1 on port 4317 by default
- Serves static HTML/CSS for the control panel UI
- Exposes a REST-like API under /api/*
- Persists state to JSON files under .agent/state
- Syncs managed blocks into .claude/settings.json and CLAUDE.md
- Integrates with telemetry and memory modules for observability and policy decisions

```mermaid
graph TB
Client["Browser"] --> Server["HTTP Server<br/>.agent/ui/server.js"]
Server --> FS["File System<br/>.agent/state/*.json,<br/>.claude/settings.json,<br/>CLAUDE.md"]
Server --> Telemetry["Telemetry<br/>.agent/ui/telemetry.js"]
Server --> Memory["Memory & Policy<br/>.agent/tools/memory.js"]
Server --> Hooks["External Hooks<br/>child_process.exec/spawn"]
```

**Diagram sources**
- [server.js:1-994](file://.agent/ui/server.js#L1-L994)
- [telemetry.js:1-141](file://.agent/ui/telemetry.js#L1-L141)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)

**Section sources**
- [server.js:1-994](file://.agent/ui/server.js#L1-L994)

## Core Components
- HTTP server and request handler: local-only binding, host header checks, session cookie flow, body parsing, dispatching to route handlers, and unified error responses.
- Routing and dispatch: centralized function mapping methods and paths to handlers for agents, skills, modes, hooks, requests, memory decisions/proposals, graph rebuild, and check operations.
- State persistence: read/write helpers for JSON files with atomic writes and defaults; ensures state files exist.
- File system access controls: path validation to ensure writes stay inside the project root; strict input validation and size limits.
- Security: local-only binding, Host header allowlist, X-Agent-UI header requirement, session cookie for approval endpoints, HMAC-signed decisions, forbidden rule patterns.
- Telemetry and memory: build aggregated status from JSONL logs and signed decisions; enforce policy rules and scope matching.

**Section sources**
- [server.js:65-111](file://.agent/ui/server.js#L65-L111)
- [server.js:202-283](file://.agent/ui/server.js#L202-L283)
- [server.js:285-372](file://.agent/ui/server.js#L285-L372)
- [server.js:753-957](file://.agent/ui/server.js#L753-L957)
- [telemetry.js:1-141](file://.agent/ui/telemetry.js#L1-L141)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)

## Architecture Overview
The server follows a simple but robust architecture:
- Entry point binds an HTTP server to 127.0.0.1:4317
- Request pipeline enforces host, headers, and session requirements before parsing the body
- A central dispatcher routes requests to specific handlers
- Handlers validate inputs, mutate state via safe file writes, and return consistent JSON responses
- Mutations trigger synchronization of managed settings and CLAUDE.md blocks
- Telemetry aggregates recent events and requests; memory provides signed, scoped rules

```mermaid
sequenceDiagram
participant C as "Client"
participant S as "Server (handleRequest)"
participant D as "Dispatcher (dispatch)"
participant H as "Handler"
participant F as "File System"
participant T as "Telemetry"
participant M as "Memory"
C->>S : GET / or /dashboard or /api/*
S->>S : hostAllowed() + header checks
alt Approval endpoints
S->>S : hasSession(req)?
S-->>C : 403 if missing
end
S->>S : readBody()
S->>D : dispatch(method, pathname, body)
D->>H : call specific handler
H->>F : read/write JSON files (atomic)
H->>T : buildState()/build()
H->>M : decisions/rules
H-->>D : result
D-->>S : send(res, status, body)
S-->>C : JSON response
```

**Diagram sources**
- [server.js:753-957](file://.agent/ui/server.js#L753-L957)
- [telemetry.js:76-141](file://.agent/ui/telemetry.js#L76-L141)
- [memory.js:94-145](file://.agent/tools/memory.js#L94-L145)

## Detailed Component Analysis

### HTTP Server Setup and Binding
- The server binds to HOST = '127.0.0.1' and PORT derived from AGENT_UI_PORT or default 4317.
- On startup, it ensures state files exist, syncs managed blocks, then listens and prints the approval link including a per-session token.

Key behaviors:
- Local-only binding prevents external network exposure.
- The console prints a unique URL containing a session token used to set a secure cookie for approval flows.

**Section sources**
- [server.js:17-25](file://.agent/ui/server.js#L17-L25)
- [server.js:979-994](file://.agent/ui/server.js#L979-L994)

### Routing Configuration and Dispatch
- All API routes are handled by a central dispatch function that inspects method and pathname.
- Supported endpoints include:
  - Agent settings: POST /api/agent
  - Skills: POST /api/skills, GET/PUT/DELETE /api/skills/:name
  - Modes: GET /api/modes/:name
  - Requests: POST /api/requests, DELETE /api/requests/:id, POST /api/requests/:id/decision, GET /api/requests/:id/plan
  - Memory decisions/proposals: POST /api/memory/decisions, POST /api/memory/decisions/:id/revoke, POST /api/memory/proposals/:id/decision
  - Hooks: POST /api/hooks, PUT/DELETE /api/hooks/:id, POST /api/hooks/:id/test
  - Graph rebuild: POST /api/graph/rebuild
  - Check: POST /api/check
  - State: GET /api/state
  - Static assets: GET /, /dashboard, CSS files, telemetry

Request lifecycle:
- Host header allowed check
- Session cookie required for approval endpoints
- Body parsed with size limit and JSON validation
- Dispatcher routes to handlers
- Handlers perform validation and mutation
- After mutations, managed settings and CLAUDE.md are synchronized

```mermaid
flowchart TD
Start(["Incoming Request"]) --> HostCheck["hostAllowed(req)"]
HostCheck --> |Fail| Fail403["send 403"]
HostCheck --> |Pass| MethodPath{"Method + Path"}
MethodPath --> |GET / or /dashboard| ServeStatic["Serve HTML/CSS"]
MethodPath --> |GET /api/state| BuildState["buildState()"]
MethodPath --> |API routes| ReadBody["readBody()"]
ReadBody --> ParseOK{"JSON valid?"}
ParseOK --> |No| Fail400["send 400"]
ParseOK --> |Yes| Dispatch["dispatch(method, path, body)"]
Dispatch --> Handler["Specific handler"]
Handler --> Validate["Input validation"]
Validate --> |Invalid| Fail4xx["send 4xx"]
Validate --> |Valid| Mutate["Mutate state + syncAll()"]
Mutate --> SendOK["send 200 { ok:true, state }"]
```

**Diagram sources**
- [server.js:753-957](file://.agent/ui/server.js#L753-L957)

**Section sources**
- [server.js:803-887](file://.agent/ui/server.js#L803-L887)
- [server.js:908-957](file://.agent/ui/server.js#L908-L957)

### Request Handling Mechanisms
- Body reading enforces MAX_BODY size and parses JSON safely.
- Error responses are standardized with { error: message }.
- Mutations wrap handler logic and always call syncAll() to keep settings and CLAUDE.md up to date.
- Telemetry endpoint builds aggregated status from JSONL logs and request state.

Practical examples:
- Adding a new endpoint: extend dispatch with a new method/path pair and implement a handler that validates input, mutates state, and returns a consistent response.
- Implementing authentication: use the existing session cookie pattern for sensitive endpoints; require the cookie and reject without it.

**Section sources**
- [server.js:773-800](file://.agent/ui/server.js#L773-L800)
- [server.js:933-947](file://.agent/ui/server.js#L933-L947)

### Security Measures
- Local-only binding: HOST = '127.0.0.1', preventing external access.
- Host header allowlist: only accept localhost:<PORT> or 127.0.0.1:<PORT>.
- Required header: non-GET requests must include X-Agent-UI: 1.
- Session-based approvals: approval endpoints require a secure cookie set via the printed link; uses timing-safe comparison.
- Input validation: names, commands, timeouts, sizes, and content are validated; errors return 4xx with descriptive messages.
- File system access controls: path.relative checks ensure writes remain within ROOT; custom hook deletion only removes scripts created by the panel.
- Signed decisions: decisions are HMAC-signed using a key stored outside the project; invalid signatures are ignored.
- Forbidden rule patterns: rules cannot bypass reviews, approvals, or modify critical settings.

**Section sources**
- [server.js:17-25](file://.agent/ui/server.js#L17-L25)
- [server.js:97-107](file://.agent/ui/server.js#L97-L107)
- [server.js:392-425](file://.agent/ui/server.js#L392-L425)
- [server.js:755-758](file://.agent/ui/server.js#L755-L758)
- [server.js:889-906](file://.agent/ui/server.js#L889-L906)
- [memory.js:22-26](file://.agent/tools/memory.js#L22-L26)
- [memory.js:94-145](file://.agent/tools/memory.js#L94-L145)

### Middleware Stack and Error Handling
While not using a framework, the server implements a middleware-like pipeline:
- Host and header checks
- Session validation for approvals
- Body parsing with size limits and JSON validation
- Centralized error handling returning consistent JSON errors
- Post-mutation synchronization ensures consistency across files

Error strategies:
- httpError helper sets status codes for client errors
- fail helper sends standardized error payloads
- try/catch around handlers converts exceptions to appropriate HTTP statuses

**Section sources**
- [server.js:65-69](file://.agent/ui/server.js#L65-L69)
- [server.js:769-771](file://.agent/ui/server.js#L769-L771)
- [server.js:793-800](file://.agent/ui/server.js#L793-L800)

### Logging Capabilities
- Console output on startup includes the approval link and project root.
- Telemetry builds aggregated summaries from JSONL event logs and worker monitoring logs.
- Errors during telemetry building are caught and returned as 500 responses.

**Section sources**
- [server.js:979-994](file://.agent/ui/server.js#L979-L994)
- [telemetry.js:76-141](file://.agent/ui/telemetry.js#L76-L141)

### Relationship with File-Based State Management
- State files: agent.json, hooks.json, requests.json under .agent/state
- Settings and CLAUDE.md managed blocks are updated atomically when mutated
- Graphify integration tracks code freshness and rebuilds the graph on demand
- Memory module manages signed decisions, lessons, and proposals with scope matching and rule enforcement

```mermaid
erDiagram
AGENT_JSON {
string name
string mode
string model
}
HOOKS_JSON {
array hooks
}
REQUESTS_JSON {
array requests
}
SETTINGS_JSON {
object hooks
string model
}
CLAUDE_MD {
text content
}
DECISIONS_JSONL {
string id
string sig
string scope_kind
string scope_project
string scope_files
string rule
string rationale
string source
datetime approved_at
datetime expires_at
string status
}
LESSONS_JSONL {
string signature
string files_pattern
int occurrences
datetime last_seen
}
PROPOSALS_JSON {
array proposals
}
AGENT_JSON ||--|| SETTINGS_JSON : "model field"
HOOKS_JSON ||--|| SETTINGS_JSON : "hooks section"
REQUESTS_JSON ||--o{ DECISIONS_JSONL : "request decisions"
DECISIONS_JSONL ||--o{ LESSONS_JSONL : "ineffective lessons"
LESSONS_JSONL ||--o{ PROPOSALS_JSON : "propose rules"
```

**Diagram sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [server.js:202-283](file://.agent/ui/server.js#L202-L283)
- [server.js:429-518](file://.agent/ui/server.js#L429-L518)
- [memory.js:94-187](file://.agent/tools/memory.js#L94-L187)

**Section sources**
- [server.js:202-283](file://.agent/ui/server.js#L202-L283)
- [server.js:429-518](file://.agent/ui/server.js#L429-L518)
- [memory.js:94-187](file://.agent/tools/memory.js#L94-L187)

### Practical Examples

#### Adding a New Endpoint
Steps:
1. Extend the dispatch function with a new method/path condition.
2. Implement a handler that validates input, performs mutation, and returns a consistent response.
3. If the endpoint mutates state, wrap it with mutate() to trigger syncAll().
4. Update the UI to call the new endpoint and handle the response.

Reference locations:
- Dispatch extension: [server.js:803-887](file://.agent/ui/server.js#L803-L887)
- Mutation wrapper: [server.js:793-800](file://.agent/ui/server.js#L793-L800)
- UI fetch helper: [index.html:83-94](file://.agent/ui/index.html#L83-L94)

#### Implementing Authentication
Use the existing session cookie pattern:
- Require a secure cookie for sensitive endpoints
- Reject requests without the cookie with 403
- Set the cookie via the printed approval link

Reference locations:
- Session token and cookie: [server.js:889-906](file://.agent/ui/server.js#L889-L906)
- Approval path guard: [server.js:920-922](file://.agent/ui/server.js#L920-L922)

#### Extending Server Functionality
- Add new state files by updating FILES and ensuring defaults in ensureState()
- Integrate with telemetry by appending structured events to JSONL logs
- Enforce policy rules via memory module’s activeRules and matches

Reference locations:
- Files map: [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- Ensure state: [server.js:218-221](file://.agent/ui/server.js#L218-L221)
- Telemetry build: [telemetry.js:76-141](file://.agent/ui/telemetry.js#L76-L141)
- Memory active rules: [memory.js:137-145](file://.agent/tools/memory.js#L137-L145)

## Dependency Analysis
The server depends on:
- Node.js built-ins: fs, path, http, child_process, crypto
- Internal modules: telemetry and memory
- External processes: graphify and pre-commit-check scripts

Coupling:
- High cohesion within server.js for request handling and state management
- Clear separation between server logic and telemetry/memory concerns
- Minimal coupling to external processes through execFile/spawn with timeouts and buffers

Potential circular dependencies:
- None detected; server imports telemetry and memory, which do not import server

```mermaid
graph LR
Server[".agent/ui/server.js"] --> Telemetry[".agent/ui/telemetry.js"]
Server --> Memory[".agent/tools/memory.js"]
Server --> FS["File System"]
Server --> Child["child_process"]
```

**Diagram sources**
- [server.js:1-15](file://.agent/ui/server.js#L1-L15)
- [telemetry.js:1-141](file://.agent/ui/telemetry.js#L1-L141)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)

**Section sources**
- [server.js:1-15](file://.agent/ui/server.js#L1-L15)

## Performance Considerations
- Connection pooling: Uses Node’s default HTTP server; no explicit connection pool configuration. For high concurrency, consider tuning maxConnections and using a reverse proxy.
- Resource management:
  - Body size limited to MAX_BODY to prevent large payloads
  - Child process execution uses timeouts and bounded buffers
  - Atomic file writes reduce risk of partial writes
- I/O patterns:
  - Synchronous reads/writes for small JSON files are acceptable for a local control panel
  - Telemetry tails JSONL files with size limits to avoid excessive memory usage
- Graph status scanning:
  - Limits scanned files and marks freshness based on mtime comparisons
  - Avoids unnecessary rebuilds by checking graph-checked marker

Recommendations:
- Monitor memory usage for large JSONL tails
- Consider streaming for very large files
- Use asynchronous I/O for heavy workloads
- Cache computed state where appropriate

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- 403 Unauthorized:
  - Missing or invalid Host header
  - Missing X-Agent-UI header for non-GET requests
  - Missing session cookie for approval endpoints
- 400 Bad Request:
  - Invalid JSON body
  - Input validation failures (names, commands, timeouts, sizes)
- 404 Not Found:
  - Unknown endpoint or missing resource (skill, mode, hook, decision)
- 409 Conflict:
  - Duplicate skill name or decision already decided
- 413 Payload Too Large:
  - Body exceeds MAX_BODY
- 500 Server Error:
  - Telemetry build failure or unexpected exception in handler

Debugging steps:
- Verify the server is running and the printed approval link is used
- Check console output for project root and session token
- Inspect .agent/state files for corruption or invalid JSON
- Review telemetry endpoint for aggregated status and recent events

**Section sources**
- [server.js:755-758](file://.agent/ui/server.js#L755-L758)
- [server.js:940-943](file://.agent/ui/server.js#L940-L943)
- [server.js:920-922](file://.agent/ui/server.js#L920-L922)
- [server.js:773-791](file://.agent/ui/server.js#L773-L791)
- [server.js:933-935](file://.agent/ui/server.js#L933-L935)

## Conclusion
The Control Panel Server provides a secure, local-only HTTP interface for managing agent state, skills, modes, hooks, requests, and memory policies. Its design emphasizes safety through strict validation, signed decisions, and controlled file access. The centralized dispatch and consistent error handling simplify maintenance and extension. With clear integration points for telemetry and memory, the server supports observability and policy enforcement while remaining lightweight and focused on its role as a local control plane.