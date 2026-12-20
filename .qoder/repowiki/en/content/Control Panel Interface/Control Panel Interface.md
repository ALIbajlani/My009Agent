# Control Panel Interface

<cite>
**Referenced Files in This Document**
- [server.js](file://.agent/ui/server.js)
- [index.html](file://.agent/ui/index.html)
- [dashboard.html](file://.agent/ui/dashboard.html)
- [panel.css](file://.agent/ui/panel.css)
- [telemetry.js](file://.agent/ui/telemetry.js)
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
10. [Appendices](#appendices)

## Introduction
This document explains the web-based Control Panel Interface for Agent 009. It covers the HTTP server that serves the dashboard at http://127.0.0.1:4317, the tab-based navigation for managing requests, modes, skills, hooks, and settings, and the request dashboard with real-time status updates and approval workflows. It also documents UI components, CSS styling, JavaScript functionality, customization examples, security measures, authentication mechanisms, and API endpoints exposed by the server.

## Project Structure
The control panel is implemented as a small Node.js HTTP server that serves static HTML/CSS and exposes JSON APIs. The main entry point binds to localhost on port 4317 and serves two primary pages:
- The original control panel at / (index.html)
- The mission control dashboard at /dashboard (dashboard.html)

```mermaid
graph TB
subgraph "Control Panel Server"
S["server.js<br/>HTTP server + API"]
T["telemetry.js<br/>Telemetry builder"]
end
subgraph "Static Assets"
I["index.html<br/>Original panel"]
D["dashboard.html<br/>Mission control"]
P["panel.css<br/>Panel styles"]
end
subgraph "State & Config"
A[".agent/state/agent.json"]
H[".agent/state/hooks.json"]
R[".agent/state/requests.json"]
C[".claude/settings.json"]
M["CLAUDE.md"]
end
S --> I
S --> D
S --> P
S --> T
S --> A
S --> H
S --> R
S --> C
S --> M
```

**Diagram sources**
- [server.js:1-40](file://.agent/ui/server.js#L1-L40)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)

**Section sources**
- [server.js:1-40](file://.agent/ui/server.js#L1-L40)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)

## Core Components
- HTTP server and routing: Binds to 127.0.0.1:4317, serves index.html and dashboard.html, and routes API calls for agent state, skills, modes, hooks, requests, memory decisions/proposals, graph rebuild, and checks.
- Tabbed navigation: The original panel uses a client-side tab system to switch between overview, modes, skills, hooks, requests, memory, settings, and check views.
- Request dashboard: The mission control dashboard polls telemetry data and shows live pipeline, model usage, worker monitoring, execution lifecycle, and intelligence panels.
- State synchronization: Mutations write to .agent/state files and update .claude/settings.json and CLAUDE.md managed blocks.

Key responsibilities:
- Serve static assets and render UIs
- Validate and persist user inputs safely
- Build and expose state and telemetry
- Enforce host, header, and session-based approvals

**Section sources**
- [server.js:1-40](file://.agent/ui/server.js#L1-L40)
- [server.js:803-887](file://.agent/ui/server.js#L803-L887)
- [server.js:908-957](file://.agent/ui/server.js#L908-L957)
- [index.html:30-80](file://.agent/ui/index.html#L30-L80)
- [dashboard.html:22-66](file://.agent/ui/dashboard.html#L22-L66)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)

## Architecture Overview
The control panel follows a simple client-server architecture:
- The browser loads index.html or dashboard.html from the local server.
- The client issues fetch requests to /api/* endpoints with a required X-Agent-UI header.
- The server validates input, persists changes to files, and returns updated state.
- The dashboard periodically polls /api/telemetry for live updates.

```mermaid
sequenceDiagram
participant Browser as "Browser"
participant Server as "server.js"
participant Telemetry as "telemetry.js"
participant FS as "Filesystem"
Browser->>Server : GET /dashboard
Server-->>Browser : 200 dashboard.html
Browser->>Server : GET /dashboard.css
Server-->>Browser : 200 CSS
Browser->>Server : GET /api/telemetry
Server->>Telemetry : build(ROOT)
Telemetry->>FS : read requests/events/agent
Telemetry-->>Server : telemetry payload
Server-->>Browser : 200 JSON
Browser->>Server : POST /api/requests (X-Agent-UI : 1)
Server->>FS : write .agent/state/requests.json
Server-->>Browser : 200 {ok : true, state}
```

**Diagram sources**
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [server.js:803-887](file://.agent/ui/server.js#L803-L887)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)

## Detailed Component Analysis

### HTTP Server and Routing
- Host binding: Listens on 127.0.0.1:4317; only accepts requests from localhost or the configured host:port.
- Static routes: Serves index.html, dashboard.html, panel.css, and dashboard.css.
- API routes:
  - GET /api/state: Returns full UI state including agent, modes, skills, hooks, requests, projects, models, events, graph status, and launch command.
  - GET /api/telemetry: Returns telemetry payload used by the dashboard.
  - POST /api/agent: Save agent name, mode, and optional model.
  - POST /api/skills: Create a skill via request flow.
  - GET/PUT/DELETE /api/skills/:name: Read, update, delete skill content.
  - GET /api/modes/:name: Read mode content.
  - POST /api/requests: Create a request (kind, text, name, folder).
  - DELETE /api/requests/:id: Cancel/delete a request.
  - POST /api/requests/:id/decision: Approve or reject a plan.
  - POST /api/memory/decisions: Add a signed decision.
  - POST /api/memory/decisions/:id/revoke: Revoke an active decision.
  - POST /api/memory/proposals/:id/decision: Approve or reject a proposal.
  - GET /api/requests/:id/plan: Read plan file for a project/update request.
  - POST /api/hooks: Create hook via request flow.
  - PUT/DELETE /api/hooks/:id: Update or delete hook.
  - POST /api/hooks/:id/test: Run hook test with payload.
  - POST /api/graph/rebuild: Rebuild code map and return status.
  - POST /api/check: Run compatibility checker on provided files.

Security controls:
- Host allowlist prevents external hosts.
- Non-GET requests require X-Agent-UI header.
- Approval endpoints require a secure session cookie set via a one-time link printed in the console.

```mermaid
flowchart TD
Start([Incoming Request]) --> HostCheck{"Host allowed?"}
HostCheck --> |No| Fail403["403 Forbidden"]
HostCheck --> |Yes| Route{"Path matches?"}
Route --> |Static| ServeStatic["Serve HTML/CSS"]
Route --> |API GET /api/state| BuildState["Build state"]
Route --> |API GET /api/telemetry| BuildTelemetry["Build telemetry"]
Route --> |Mutations| Dispatch["Dispatch mutation"]
Dispatch --> Persist["Write files + syncAll()"]
Persist --> Respond["Return {ok:true, state}"]
Route --> |Unknown| NotFound["404 Not Found"]
```

**Diagram sources**
- [server.js:755-767](file://.agent/ui/server.js#L755-L767)
- [server.js:803-887](file://.agent/ui/server.js#L803-L887)
- [server.js:908-957](file://.agent/ui/server.js#L908-L957)

**Section sources**
- [server.js:755-767](file://.agent/ui/server.js#L755-L767)
- [server.js:803-887](file://.agent/ui/server.js#L803-L887)
- [server.js:908-957](file://.agent/ui/server.js#L908-L957)

### Tab-Based Navigation (Original Panel)
- Tabs are defined in a client-side array and rendered into the sidebar.
- Views include overview, modes, skills, hooks, requests, memory, settings, and check.
- Each view renders dynamic content based on server-provided state.
- Actions trigger API calls and re-render the UI.

Customization tips:
- Add a new tab by extending the tabs array and adding a view function.
- Register a new action handler in the central action dispatcher.
- Use existing form helpers and toast notifications for consistent UX.

```mermaid
classDiagram
class PanelClient {
+tabs[]
+render()
+act(name, el)
+api(method, url, body)
}
class Views {
+viewOverview()
+viewModes()
+viewSkills()
+viewHooks()
+viewRequests()
+viewMemory()
+viewSettings()
+viewCheck()
}
PanelClient --> Views : "renders"
```

**Diagram sources**
- [index.html:30-80](file://.agent/ui/index.html#L30-L80)
- [index.html:250-579](file://.agent/ui/index.html#L250-L579)

**Section sources**
- [index.html:30-80](file://.agent/ui/index.html#L30-L80)
- [index.html:250-579](file://.agent/ui/index.html#L250-L579)

### Request Dashboard (Mission Control)
- Loads dashboard.html and polls /api/telemetry every few seconds.
- Displays summary metrics, current pipeline, model intelligence, worker telemetry, execution lifecycle, agent cards, work queue, and activity stream.
- Supports filtering requests by status and viewing details in a dialog.
- Provides search and phase filters for intelligence analysis.

Real-time behavior:
- Uses a polling loop to refresh telemetry data.
- Shows unconfirmed tasks when terminal events are missing.
- Never invents sub-agent counts; relies on recorded data.

```mermaid
sequenceDiagram
participant Dash as "dashboard.html"
participant API as "/api/telemetry"
participant Tel as "telemetry.js"
Dash->>API : GET /api/telemetry
API->>Tel : build(ROOT)
Tel-->>API : telemetry payload
API-->>Dash : 200 JSON
Dash->>Dash : render stats, pipeline, models, monitor, intel
Note over Dash,Tel : Polling repeats every few seconds
```

**Diagram sources**
- [dashboard.html:22-66](file://.agent/ui/dashboard.html#L22-L66)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)

**Section sources**
- [dashboard.html:22-66](file://.agent/ui/dashboard.html#L22-L66)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)

### UI Components and Styling
- Layout uses CSS variables for theming, supporting light and dark modes.
- Components include cards, badges, pills, buttons, tables, forms, and code blocks.
- Responsive design adapts to smaller screens with stacked layouts.
- Toast notifications provide feedback for success and errors.

Styling highlights:
- Theme tokens define colors, spacing, and shadows.
- Focus rings improve accessibility.
- Utility classes simplify common patterns like rows, spacers, and grids.

**Section sources**
- [panel.css:1-70](file://.agent/ui/panel.css#L1-L70)
- [panel.css:71-170](file://.agent/ui/panel.css#L71-L170)
- [panel.css:171-371](file://.agent/ui/panel.css#L171-L371)

### Security Measures and Authentication
- Host allowlist restricts access to localhost and configured host:port.
- Non-GET requests require X-Agent-UI header to prevent cross-site writes.
- Approval endpoints require a secure session cookie set via a one-time link printed in the console.
- Input validation and sanitization protect against malformed or oversized payloads.
- File writes use atomic temp+rename to avoid partial writes.

Authentication mechanism:
- A random session token is generated per process.
- Opening the printed link sets an HttpOnly, SameSite=Strict cookie.
- Approval endpoints verify the cookie before allowing decisions.

**Section sources**
- [server.js:755-767](file://.agent/ui/server.js#L755-L767)
- [server.js:889-906](file://.agent/ui/server.js#L889-L906)
- [server.js:908-957](file://.agent/ui/server.js#L908-L957)

### Practical Customization Examples
- Adding a new tab:
  - Extend the tabs array in the client script.
  - Implement a view function returning HTML.
  - Register an action handler for interactions.
- Extending the control panel capabilities:
  - Add new API routes in the dispatch function.
  - Persist changes using writeJson/writeText and call syncAll to regenerate managed blocks.
  - Expose new telemetry fields in the telemetry builder if needed.

Examples of extension points:
- New API endpoints for custom tools or integrations.
- Additional hooks management features with validation and tests.
- Enhanced dashboard panels by consuming more telemetry fields.

[No sources needed since this section provides general guidance]

## Dependency Analysis
The control panel has clear separation between server logic, client UI, and telemetry processing.

```mermaid
graph LR
Client["index.html / dashboard.html"] --> Server["server.js"]
Server --> Telemetry["telemetry.js"]
Server --> FS[".agent/state/*", ".claude/settings.json", "CLAUDE.md"]
Client --> CSS["panel.css"]
```

**Diagram sources**
- [server.js:1-40](file://.agent/ui/server.js#L1-L40)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)
- [panel.css:1-70](file://.agent/ui/panel.css#L1-L70)

**Section sources**
- [server.js:1-40](file://.agent/ui/server.js#L1-L40)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)
- [panel.css:1-70](file://.agent/ui/panel.css#L1-L70)

## Performance Considerations
- Telemetry reads tail portions of large JSONL files to limit memory and I/O.
- Graph status scanning caps file count and skips known directories.
- Requests and events are truncated to recent entries to keep payloads small.
- Atomic file writes reduce risk of corruption during crashes.
- Client-side rendering avoids unnecessary network calls by caching state until mutations occur.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- 403 Forbidden due to host mismatch: Ensure you open the URL from localhost or the configured host:port.
- 403 Forbidden due to missing X-Agent-UI header: The client automatically sets this header; ensure fetch calls include it.
- Approval denied without session: Open the one-time link printed in the console to set the secure cookie.
- Invalid JSON or oversized payload: Check request bodies and ensure they comply with size limits.
- Missing plan file: Verify the request has a valid folder and that the plan exists.

Error handling patterns:
- Server wraps errors with HTTP status codes and messages.
- Client displays toasts for success and error feedback.
- Telemetry tolerates malformed lines and invalid structures gracefully.

**Section sources**
- [server.js:65-69](file://.agent/ui/server.js#L65-L69)
- [server.js:769-791](file://.agent/ui/server.js#L769-L791)
- [server.js:889-906](file://.agent/ui/server.js#L889-L906)
- [telemetry.js:5-16](file://.agent/ui/telemetry.js#L5-L16)

## Conclusion
The Control Panel Interface provides a robust, secure, and extensible web-based management system for Agent 009. It combines a simple HTTP server, tabbed navigation, and a real-time dashboard to manage requests, modes, skills, hooks, and settings. Security is enforced through host restrictions, headers, and session-based approvals. The modular design allows easy customization and extension of both UI and backend capabilities.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### API Endpoints Summary
- GET /api/state: Full UI state
- GET /api/telemetry: Telemetry payload
- POST /api/agent: Save agent settings
- POST /api/skills: Create skill via request
- GET/PUT/DELETE /api/skills/:name: Skill CRUD
- GET /api/modes/:name: Read mode content
- POST /api/requests: Create request
- DELETE /api/requests/:id: Delete request
- POST /api/requests/:id/decision: Approve/reject plan
- POST /api/memory/decisions: Add decision
- POST /api/memory/decisions/:id/revoke: Revoke decision
- POST /api/memory/proposals/:id/decision: Approve/reject proposal
- GET /api/requests/:id/plan: Read plan
- POST /api/hooks: Create hook via request
- PUT/DELETE /api/hooks/:id: Hook CRUD
- POST /api/hooks/:id/test: Test hook
- POST /api/graph/rebuild: Rebuild graph
- POST /api/check: Run checker

**Section sources**
- [server.js:803-887](file://.agent/ui/server.js#L803-L887)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)