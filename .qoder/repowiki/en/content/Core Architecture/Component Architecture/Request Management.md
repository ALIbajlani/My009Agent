# Request Management

<cite>
**Referenced Files in This Document**
- [server.js](file://.agent/ui/server.js)
- [requests.js](file://.agent/tools/requests.js)
- [requests-inbox.js](file://.agent/hooks/requests-inbox.js)
- [index.html](file://.agent/ui/index.html)
- [agent-events.js](file://companion/src/main/agent-events.js)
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
This document explains the request management system used by MySubAgent to capture, approve, build, review, and complete user requests. It covers the request data model, lifecycle states, file-based persistence, server-side read/write operations, API endpoints, filtering mechanisms, concurrent access handling, validation rules, and integration with the control panel UI and companion event pipeline.

## Project Structure
Requests are persisted as a JSON array in .agent/state/requests.json. The control panel server provides HTTP APIs to create, delete, decide (approve/reject), and read plan content for requests. A CLI tool reads and updates requests from the command line. Hooks inject pending requests into the agent’s context. The companion process polls requests.json to emit lifecycle events.

```mermaid
graph TB
subgraph "Control Panel"
UI["Browser UI<br/>.agent/ui/index.html"]
Server["HTTP Server<br/>.agent/ui/server.js"]
end
subgraph "Persistence"
RQ["requests.json<br/>.agent/state/requests.json"]
end
subgraph "CLI"
CLI["node .agent/tools/requests.js"]
end
subgraph "Agent Integration"
Hook["Hook: requests-inbox.js"]
Companion["Companion Agent Events<br/>companion/src/main/agent-events.js"]
end
UI --> Server
Server --> RQ
CLI --> Server
Hook --> RQ
Companion --> RQ
```

**Diagram sources**
- [server.js:220-283](file://.agent/ui/server.js#L220-L283)
- [server.js:830-850](file://.agent/ui/server.js#L830-L850)
- [requests.js:20-125](file://.agent/tools/requests.js#L20-L125)
- [requests-inbox.js:20-87](file://.agent/hooks/requests-inbox.js#L20-L87)
- [agent-events.js:48-157](file://companion/src/main/agent-events.js#L48-L157)

**Section sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [server.js:220-283](file://.agent/ui/server.js#L220-L283)
- [requests.js:1-125](file://.agent/tools/requests.js#L1-L125)
- [requests-inbox.js:1-87](file://.agent/hooks/requests-inbox.js#L1-L87)
- [agent-events.js:48-157](file://companion/src/main/agent-events.js#L48-L157)

## Core Components
- Request data structure: id, kind, name, folder, text, status, createdAt, result, decidedAt.
- Persistence: .agent/state/requests.json is an array of request objects; read via readRequests(), write via writeRequests().
- Server API: POST /api/requests (create), DELETE /api/requests/:id (delete), POST /api/requests/:id/decision (approve/reject), GET /api/requests/:id/plan (read plan).
- CLI: list, all, watch, plan, done, reject commands.
- Hook: requests-inbox.js surfaces pending requests into agent context.
- Companion: polls requests.json and emits lifecycle events based on status changes.

**Section sources**
- [server.js:220-283](file://.agent/ui/server.js#L220-L283)
- [server.js:830-850](file://.agent/ui/server.js#L830-L850)
- [requests.js:1-125](file://.agent/tools/requests.js#L1-L125)
- [requests-inbox.js:20-87](file://.agent/hooks/requests-inbox.js#L20-L87)
- [agent-events.js:48-157](file://companion/src/main/agent-events.js#L48-L157)

## Architecture Overview
The control panel UI sends requests to the server. The server validates input, persists to requests.json, and exposes decision and plan endpoints. The CLI can also update statuses. The hook reads pending requests to inform the agent. The companion polls requests.json and translates status transitions into events for the UI or other consumers.

```mermaid
sequenceDiagram
participant U as "UI (.agent/ui/index.html)"
participant S as "Server (.agent/ui/server.js)"
participant F as "Filesystem (.agent/state/requests.json)"
participant C as "CLI (.agent/tools/requests.js)"
participant H as "Hook (requests-inbox.js)"
participant E as "Companion (agent-events.js)"
U->>S : POST /api/requests {kind,text,folder,name}
S->>F : writeRequests(list)
S-->>U : 200 OK
U->>S : POST /api/requests/ : id/decision {decision}
S->>F : writeRequests(list)
S-->>U : 200 OK
C->>S : mutate(readRequests()/writeRequests())
C-->>C : console output
H->>F : readJson(requests.json)
H-->>H : filter status === 'pending'
E->>F : poll requests.json
E-->>E : diffRequests(prev,next) -> events
```

**Diagram sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [server.js:830-850](file://.agent/ui/server.js#L830-L850)
- [requests.js:20-125](file://.agent/tools/requests.js#L20-L125)
- [requests-inbox.js:20-87](file://.agent/hooks/requests-inbox.js#L20-L87)
- [agent-events.js:48-157](file://companion/src/main/agent-events.js#L48-L157)

## Detailed Component Analysis

### Request Data Model
- id: unique identifier generated at creation time.
- kind: one of project, update, hook, mode, skill, other.
- name: optional skill name; validated when present.
- folder: optional path recorded for project/update requests; used to locate PLAN.md or UPDATES/<id>.md.
- text: human-readable description; trimmed and length-limited.
- status: lifecycle state (see below).
- createdAt: ISO timestamp at creation.
- result: optional note set when marking done/rejected.
- decidedAt: ISO timestamp when approved/rejected.

Validation rules:
- kind must be allowed; otherwise return 400.
- For kind=update, folder must point to a finished project; otherwise return 400.
- text must be non-empty and ≤ 4000 characters; otherwise return 400.
- name must match lowercase alphanumeric and hyphens pattern if provided; otherwise return 400.

Example object fields (no code):
- id: string
- kind: string
- name: string?
- folder: string?
- text: string
- status: string
- createdAt: string
- result: string?
- decidedAt: string?

**Section sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)

### Lifecycle States and Transitions
Supported states observed across the system:
- pending: newly created request.
- awaiting_approval: after plan is attached and waiting for user approval.
- approved: after user approves via decision endpoint.
- running: worker begins building.
- built: build completed, awaiting review.
- reviewed: review completed; may include verdict.
- done: successfully completed.
- rejected: user rejected during approval.
- failed: error or failure during execution.

Transitions enforced:
- Create sets status=pending.
- decideRequest requires status=awaiting_approval and sets status=approved or rejected, recording decidedAt.
- CLI setStatus supports setting done or rejected with a result note; it blocks closing project requests directly (worker closes them).
- Companion emits events for running, built, reviewed, done, failed transitions.

```mermaid
stateDiagram-v2
[*] --> pending : "create"
pending --> awaiting_approval : "setPlan()"
awaiting_approval --> approved : "decide(approve)"
awaiting_approval --> rejected : "decide(reject)"
approved --> running : "worker starts"
running --> built : "build completes"
built --> reviewed : "review"
reviewed --> done : "verdict OK"
reviewed --> failed : "verdict not OK"
running --> failed : "error"
approved --> failed : "error"
done --> [*]
rejected --> [*]
failed --> [*]
```

**Diagram sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [requests.js:69-105](file://.agent/tools/requests.js#L69-L105)
- [agent-events.js:48-157](file://companion/src/main/agent-events.js#L48-L157)

**Section sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [requests.js:69-105](file://.agent/tools/requests.js#L69-L105)
- [agent-events.js:48-157](file://companion/src/main/agent-events.js#L48-L157)

### File-Based Persistence and Server Operations
- Location: .agent/state/requests.json.
- readRequests(): returns array; throws if file exists but is not a valid JSON array.
- writeRequests(): writes JSON with pretty formatting.
- Finished projects: filtered by kind=project, status=done, and presence of folder; used to validate update targets.
- Plan reading: resolves PLAN.md or UPDATES/<id>.md under the request’s folder.

Concurrency and atomicity:
- Writes use temporary files then rename to avoid partial writes.
- Mutating endpoints wrap operations in a mutate() that calls syncAll() afterward to keep managed settings consistent.

Common operations:
- Find: filter readRequests() by id or status.
- Update: modify object properties and call writeRequests().
- Delete: remove by id and write back.

**Section sources**
- [server.js:220-239](file://.agent/ui/server.js#L220-L239)
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [server.js:374-390](file://.agent/ui/server.js#L374-L390)
- [server.js:793-800](file://.agent/ui/server.js#L793-L800)

### Request Creation API
Endpoint: POST /api/requests
- Body: { kind, text, folder?, name? }
- Validation: kind allowed, update target valid, text non-empty and ≤ 4000 chars, name format if present.
- Response: success or 400 with reason.

```mermaid
sequenceDiagram
participant UI as "UI"
participant S as "Server"
participant F as "requests.json"
UI->>S : POST /api/requests {kind,text,folder,name}
S->>S : validate(kind, text, name, folder)
S->>F : writeRequests([ ... new request ])
S-->>UI : 200 OK
```

**Diagram sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [server.js:830-832](file://.agent/ui/server.js#L830-L832)

**Section sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [server.js:830-832](file://.agent/ui/server.js#L830-L832)

### Decision and Approval Flow
Endpoint: POST /api/requests/:id/decision
- Body: { decision: "approve" | "reject" }
- Requires session cookie for approvals; rejects without secure session.
- Enforces current status=awaiting_approval; otherwise returns conflict.

```mermaid
sequenceDiagram
participant UI as "UI"
participant S as "Server"
participant F as "requests.json"
UI->>S : POST /api/requests/ : id/decision {decision}
S->>S : hasSession() check
S->>S : decideRequest(id, decision)
S->>F : writeRequests(list)
S-->>UI : 200 OK
```

**Diagram sources**
- [server.js:271-283](file://.agent/ui/server.js#L271-L283)
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)
- [server.js:836-838](file://.agent/ui/server.js#L836-L838)

**Section sources**
- [server.js:271-283](file://.agent/ui/server.js#L271-L283)
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)
- [server.js:836-838](file://.agent/ui/server.js#L836-L838)

### Plan Reading
Endpoint: GET /api/requests/:id/plan
- Resolves plan file based on kind and folder:
  - update: <folder>/UPDATES/<id>.md
  - project: <folder>/PLAN.md
- Returns 404 if request missing, folder missing, or plan file absent.

**Section sources**
- [server.js:374-383](file://.agent/ui/server.js#L374-L383)
- [server.js:848-850](file://.agent/ui/server.js#L848-L850)

### CLI Tools
Commands:
- list: print pending requests.
- all: print all requests with status.
- watch: poll requests.json and announce new pending or approved requests.
- plan <id> <folder>: attach folder and mark awaiting_approval if plan file exists.
- done <id> "<result>" or reject <id> "<reason>": set status and result note.

Notes:
- Project requests cannot be closed via CLI; worker handles completion.
- After mutation, CLI calls syncAll() to refresh managed settings.

**Section sources**
- [requests.js:1-125](file://.agent/tools/requests.js#L1-L125)

### Hook Integration (Pending Requests in Agent Context)
- Reads .agent/state/requests.json and filters status=pending.
- Emits additional context lines listing pending requests with id, kind, name, and truncated text.
- Used by hooks registered for UserPromptSubmit and SessionStart.

**Section sources**
- [requests-inbox.js:20-87](file://.agent/hooks/requests-inbox.js#L20-L87)

### Companion Event Polling and Lifecycle Events
- Polls requests.json periodically and diffs against previous snapshot.
- Emits events for status transitions:
  - running → task.started, agent.status working/build
  - built → agent.status waiting/review
  - reviewed → agent.status waiting/finish or task.failed depending on verdict
  - done → task.completed
  - failed → task.failed
  - rejected → task.cancelled

**Section sources**
- [agent-events.js:48-157](file://companion/src/main/agent-events.js#L48-L157)

### Control Panel UI Integration
- Displays request list with labels for kind and status.
- Provides actions:
  - Create request via form submission.
  - Cancel pending request (DELETE /api/requests/:id).
  - Approve/reject awaiting_approval requests (POST /api/requests/:id/decision).
  - Show plan content (GET /api/requests/:id/plan).
- Status labels map to localized strings for display.

**Section sources**
- [index.html:407-440](file://.agent/ui/index.html#L407-L440)
- [index.html:728-745](file://.agent/ui/index.html#L728-L745)

## Dependency Analysis
- server.js depends on filesystem helpers and memory module; exports readRequests, writeRequests, createRequest, decideRequest, readPlan, and syncAll.
- requests.js imports server.js to read/write requests and calls syncAll().
- requests-inbox.js reads requests.json directly to surface pending items.
- companion agent-events.js reads requests.json to compute diffs and emit events.

```mermaid
graph LR
S[".agent/ui/server.js"] --> F["requests.json"]
C[".agent/tools/requests.js"] --> S
H[".agent/hooks/requests-inbox.js"] --> F
E["companion/src/main/agent-events.js"] --> F
U[".agent/ui/index.html"] --> S
```

**Diagram sources**
- [server.js:220-283](file://.agent/ui/server.js#L220-L283)
- [requests.js:1-125](file://.agent/tools/requests.js#L1-L125)
- [requests-inbox.js:20-87](file://.agent/hooks/requests-inbox.js#L20-L87)
- [agent-events.js:48-157](file://companion/src/main/agent-events.js#L48-L157)
- [index.html:407-440](file://.agent/ui/index.html#L407-L440)

**Section sources**
- [server.js:220-283](file://.agent/ui/server.js#L220-L283)
- [requests.js:1-125](file://.agent/tools/requests.js#L1-L125)
- [requests-inbox.js:20-87](file://.agent/hooks/requests-inbox.js#L20-L87)
- [agent-events.js:48-157](file://companion/src/main/agent-events.js#L48-L157)
- [index.html:407-440](file://.agent/ui/index.html#L407-L440)

## Performance Considerations
- Polling intervals:
  - CLI watch uses AGENT_WATCH_INTERVAL_MS (default 5000 ms).
  - Companion polls requests.json every ~1500 ms and events.jsonl every ~400 ms.
- File I/O:
  - Atomic writes via temp + rename reduce corruption risk.
  - Read functions handle missing or invalid files gracefully.
- Filtering:
  - Pending filtering is O(n) over the array; acceptable for typical request counts.
- Network:
  - All mutating endpoints require X-Agent-UI header and session cookie for approvals.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Invalid JSON in requests.json:
  - readRequests() throws if stored value is not an array; fix the file before continuing.
- Unknown kind or empty text:
  - createRequest() returns 400 with descriptive message; ensure kind is allowed and text is non-empty and within length limit.
- Update target not a finished project:
  - createRequest() validates folder against finished projects; select a valid project.
- Name format mismatch:
  - name must match lowercase alphanumeric and hyphens; correct the name.
- Decision not allowed:
  - decideRequest() requires status=awaiting_approval; otherwise returns conflict.
- Missing plan file:
  - readPlan() returns 404 if folder or plan file is missing.
- Approval blocked without session:
  - Approvals require a secure session cookie; open the link printed by the server.

**Section sources**
- [server.js:220-283](file://.agent/ui/server.js#L220-L283)
- [server.js:374-390](file://.agent/ui/server.js#L374-L390)
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)

## Conclusion
MySubAgent’s request management system provides a robust, file-backed workflow for capturing ideas, approving plans, building artifacts, reviewing outcomes, and completing tasks. Validation ensures safe inputs, atomic writes protect persistence, and the companion pipeline translates status changes into actionable events. The control panel offers intuitive interactions, while CLI tools enable automation and monitoring. Together, these components deliver a clear, auditable lifecycle for user-driven work.