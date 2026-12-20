# Request Dashboard

<cite>
**Referenced Files in This Document**
- [dashboard.html](file://.agent/ui/dashboard.html)
- [dashboard.css](file://.agent/ui/dashboard.css)
- [server.js](file://.agent/ui/server.js)
- [telemetry.js](file://.agent/ui/telemetry.js)
- [index.html](file://.agent/ui/index.html)
- [README.md](file://README.md)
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
This document explains the Request Dashboard component that provides a real-time, local-first view of requests and their lifecycle states. It covers:
- Real-time status updates for request lifecycle states (Pending, Awaiting Approval, Approved, Running, Built, Reviewed, Done).
- The approval workflow interface with OK/BLOCKER verdicts.
- Progress indicators, status badges, and visual feedback mechanisms.
- Customization examples for request displays, adding new status types, and implementing custom action buttons.
- Data binding to backend API endpoints and error handling patterns.

The dashboard is designed to be accessible even to users with limited technical knowledge while providing deep insights into execution telemetry, model usage, and task dependencies.

## Project Structure
The Request Dashboard is implemented as a small Node.js HTTP server serving static HTML/CSS and exposing JSON APIs. Key files:
- `.agent/ui/dashboard.html` — main dashboard UI with embedded JavaScript for polling and rendering.
- `.agent/ui/dashboard.css` — styles for panels, status badges, progress bars, and responsive layout.
- `.agent/ui/server.js` — HTTP server, request mutation handlers, and state building.
- `.agent/ui/telemetry.js` — builds telemetry payloads from state files and event logs.
- `.agent/ui/index.html` — original control panel with additional tabs and actions.
- `README.md` — project overview and request lifecycle description.

```mermaid
graph TB
subgraph "UI"
DHTML["dashboard.html"]
DCSS["dashboard.css"]
IHTML["index.html"]
end
subgraph "Server"
SJS["server.js"]
TJS["telemetry.js"]
end
subgraph "State & Logs"
REQ["requests.json"]
EVT["events.jsonl"]
WM["worker-monitor.jsonl"]
end
DHTML --> |GET /api/telemetry| SJS
SJS --> TJS
TJS --> REQ
TJS --> EVT
TJS --> WM
DHTML --> DCSS
IHTML --> SJS
```

**Diagram sources**
- [dashboard.html:22-65](file://.agent/ui/dashboard.html#L22-L65)
- [server.js:908-956](file://.agent/ui/server.js#L908-L956)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)

**Section sources**
- [dashboard.html:1-67](file://.agent/ui/dashboard.html#L1-L67)
- [dashboard.css:1-14](file://.agent/ui/dashboard.css#L1-L14)
- [server.js:1-25](file://.agent/ui/server.js#L1-L25)
- [telemetry.js:1-141](file://.agent/ui/telemetry.js#L1-L141)
- [index.html:1-42](file://.agent/ui/index.html#L1-L42)
- [README.md:1-16](file://README.md#L1-L16)

## Core Components
- Dashboard UI: Renders metrics, active pipeline, models, worker telemetry, execution lifecycle, agent cards, intelligence (DAG), work queue, activity stream, and detail dialog.
- Status mapping and phases: Translates backend statuses to localized labels and renders a phase stepper.
- Progress calculation: Uses taskCount and completedTasks to compute percentage and bar width.
- Filtering: Work queue supports filters like all, running, awaiting_approval, done.
- Detail modal: Shows full request details including ID, title, status, model, and task progress.
- Telemetry endpoint: Polls `/api/telemetry` every 5 seconds to refresh data.

Key implementation paths:
- Status mapping and phase rendering: [dashboard.html:32-35](file://.agent/ui/dashboard.html#L32-L35)
- Progress label and bar: [dashboard.html:35](file://.agent/ui/dashboard.html#L35)
- Filter row and request list: [dashboard.html:18](file://.agent/ui/dashboard.html#L18), [dashboard.html:37](file://.agent/ui/dashboard.html#L37)
- Detail dialog: [dashboard.html:20](file://.agent/ui/dashboard.html#L20), [dashboard.html:47-49](file://.agent/ui/dashboard.html#L47-L49)
- Telemetry polling: [dashboard.html:60](file://.agent/ui/dashboard.html#L60), [dashboard.html:64](file://.agent/ui/dashboard.html#L64)

**Section sources**
- [dashboard.html:18-65](file://.agent/ui/dashboard.html#L18-L65)

## Architecture Overview
The dashboard uses a client-server architecture where the browser polls a local server for telemetry data. The server aggregates state from JSON files and JSONL logs to build a comprehensive payload.

```mermaid
sequenceDiagram
participant Browser as "Dashboard UI"
participant Server as "HTTP Server"
participant Telemetry as "Telemetry Builder"
participant State as "State Files"
Browser->>Server : GET /api/telemetry
Server->>Telemetry : build(root)
Telemetry->>State : read requests.json, events.jsonl, worker-monitor.jsonl
Telemetry-->>Server : telemetry payload
Server-->>Browser : JSON response
Browser->>Browser : render() updates panels, badges, progress
Note over Browser,Server : Polling repeats every 5 seconds
```

**Diagram sources**
- [dashboard.html:60](file://.agent/ui/dashboard.html#L60)
- [server.js:933-935](file://.agent/ui/server.js#L933-L935)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)

## Detailed Component Analysis

### Request Lifecycle States and Real-Time Updates
- Supported states include pending, awaiting_approval, approved, running, built, reviewed, done, failed, rejected.
- The dashboard maps these to localized labels and applies CSS classes for color-coded badges.
- Real-time updates are achieved by polling `/api/telemetry` and re-rendering the UI on each response.

```mermaid
flowchart TD
Start(["Poll /api/telemetry"]) --> Fetch["Fetch JSON payload"]
Fetch --> Parse["Parse response"]
Parse --> MapStatus["Map status to label + class"]
MapStatus --> RenderPipeline["Render active pipeline"]
RenderPipeline --> RenderQueue["Render filtered request list"]
RenderQueue --> RenderEvents["Render activity stream"]
RenderEvents --> UpdateMetrics["Update summary metrics"]
UpdateMetrics --> End(["Display updated UI"])
```

**Diagram sources**
- [dashboard.html:32-38](file://.agent/ui/dashboard.html#L32-L38)
- [dashboard.html:60](file://.agent/ui/dashboard.html#L60)

**Section sources**
- [dashboard.html:32-38](file://.agent/ui/dashboard.html#L32-L38)
- [dashboard.html:60](file://.agent/ui/dashboard.html#L60)

### Approval Workflow Interface
- Requests enter an awaiting_approval state after planning.
- The original control panel exposes approve/reject actions via POST to `/api/requests/{id}/decision`.
- The decision must be either 'approve' or 'reject'; only the control panel can decide plans.
- Approvals require a secure session cookie set by the server’s console link.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "Control Panel"
participant Server as "HTTP Server"
participant State as "requests.json"
User->>Panel : Click "موافقة وبدء البناء"
Panel->>Server : POST /api/requests/{id}/decision {decision : 'approve'}
Server->>State : Update status to 'approved'
Server-->>Panel : 200 ok + state
Panel->>Panel : Re-render with updated status
```

**Diagram sources**
- [index.html:695-699](file://.agent/ui/index.html#L695-L699)
- [server.js:270-283](file://.agent/ui/server.js#L270-L283)
- [server.js:836-838](file://.agent/ui/server.js#L836-L838)

**Section sources**
- [index.html:695-699](file://.agent/ui/index.html#L695-L699)
- [server.js:270-283](file://.agent/ui/server.js#L270-L283)
- [server.js:836-838](file://.agent/ui/server.js#L836-L838)

### Progress Indicators, Status Badges, and Visual Feedback
- Progress is calculated as `completedTasks / taskCount`, displayed as a percentage and a gradient bar.
- Status badges use CSS classes (e.g., .status.running, .status.awaiting_approval) for distinct colors.
- Empty states provide helpful messages when no data is available.
- Activity stream shows recent events with timestamps and type labels.

```mermaid
flowchart TD
Calc["Compute percent = min(100, 100 * completedTasks / taskCount)"] --> Bar["Set bar width style"]
Bar --> Label["Show 'X of Y tasks completed'"]
Label --> Badge["Apply status class for color"]
Badge --> Empty{"Any data?"}
Empty --> |No| ShowEmpty["Render empty-state message"]
Empty --> |Yes| ShowData["Render request rows and events"]
```

**Diagram sources**
- [dashboard.html:35](file://.agent/ui/dashboard.html#L35)
- [dashboard.css:1-14](file://.agent/ui/dashboard.css#L1-L14)

**Section sources**
- [dashboard.html:35](file://.agent/ui/dashboard.html#L35)
- [dashboard.css:1-14](file://.agent/ui/dashboard.css#L1-L14)

### Customizing Request Displays
- To customize request displays, modify the template strings in the render function that map request fields to HTML elements.
- Add new status types by extending the status mapping object and corresponding CSS classes.
- Implement custom action buttons by attaching event listeners to DOM nodes and calling appropriate API endpoints.

Example customization paths:
- Status mapping and labels: [dashboard.html:32](file://.agent/ui/dashboard.html#L32)
- Request row template: [dashboard.html:37](file://.agent/ui/dashboard.html#L37)
- Event listener for filters and detail links: [dashboard.html:61](file://.agent/ui/dashboard.html#L61)

**Section sources**
- [dashboard.html:32](file://.agent/ui/dashboard.html#L32)
- [dashboard.html:37](file://.agent/ui/dashboard.html#L37)
- [dashboard.html:61](file://.agent/ui/dashboard.html#L61)

### Adding New Status Types
- Extend the status mapping object to include new statuses and their localized labels.
- Add corresponding CSS classes for visual differentiation.
- Ensure the backend recognizes and persists the new status in requests.json.

Paths to update:
- Status mapping: [dashboard.html:32](file://.agent/ui/dashboard.html#L32)
- CSS status classes: [dashboard.css:1-14](file://.agent/ui/dashboard.css#L1-L14)
- Backend request creation defaults: [server.js:257-267](file://.agent/ui/server.js#L257-L267)

**Section sources**
- [dashboard.html:32](file://.agent/ui/dashboard.html#L32)
- [dashboard.css:1-14](file://.agent/ui/dashboard.css#L1-L14)
- [server.js:257-267](file://.agent/ui/server.js#L257-L267)

### Implementing Custom Action Buttons
- Attach click handlers to new buttons and call the appropriate API endpoints.
- Use the existing change helper pattern to update state and re-render.
- Provide user feedback via toast notifications or inline messages.

Example patterns:
- Change helper and toast: [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- Action dispatch switch: [index.html:639-841](file://.agent/ui/index.html#L639-L841)

**Section sources**
- [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- [index.html:639-841](file://.agent/ui/index.html#L639-L841)

### Data Binding to Backend API Endpoints
- The dashboard binds to `/api/telemetry` for live data.
- The original control panel binds to `/api/state` and various mutation endpoints for creating, approving, and managing requests.
- Error handling includes checking response.ok and displaying error messages.

Key endpoints:
- Telemetry: [dashboard.html:60](file://.agent/ui/dashboard.html#L60)
- State and mutations: [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- Server routing: [server.js:908-956](file://.agent/ui/server.js#L908-L956)

**Section sources**
- [dashboard.html:60](file://.agent/ui/dashboard.html#L60)
- [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- [server.js:908-956](file://.agent/ui/server.js#L908-L956)

### Error Handling Patterns
- Client-side: Check res.ok, throw errors with descriptive messages, display toasts.
- Server-side: Validate input, return HTTP status codes with error messages, handle file system errors gracefully.
- Telemetry builder: Safely parse JSONL and JSON files, return fallback values on failure.

Patterns:
- Client fetch error handling: [dashboard.html:60](file://.agent/ui/dashboard.html#L60)
- Server httpError and fail helpers: [server.js:65-69](file://.agent/ui/server.js#L65-L69), [server.js:769-771](file://.agent/ui/server.js#L769-L771)
- Telemetry safe parsing: [telemetry.js:4-16](file://.agent/ui/telemetry.js#L4-L16)

**Section sources**
- [dashboard.html:60](file://.agent/ui/dashboard.html#L60)
- [server.js:65-69](file://.agent/ui/server.js#L65-L69)
- [server.js:769-771](file://.agent/ui/server.js#L769-L771)
- [telemetry.js:4-16](file://.agent/ui/telemetry.js#L4-L16)

## Dependency Analysis
The dashboard depends on:
- Static assets (CSS) for styling.
- Server for serving HTML and JSON APIs.
- Telemetry module for aggregating state and logs.
- State files (requests.json, events.jsonl, worker-monitor.jsonl) for data persistence.

```mermaid
graph TB
DHTML["dashboard.html"] --> DCSS["dashboard.css"]
DHTML --> SJS["server.js"]
SJS --> TJS["telemetry.js"]
TJS --> REQ["requests.json"]
TJS --> EVT["events.jsonl"]
TJS --> WM["worker-monitor.jsonl"]
```

**Diagram sources**
- [dashboard.html:2](file://.agent/ui/dashboard.html#L2)
- [server.js:908-956](file://.agent/ui/server.js#L908-L956)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)

**Section sources**
- [dashboard.html:2](file://.agent/ui/dashboard.html#L2)
- [server.js:908-956](file://.agent/ui/server.js#L908-L956)
- [telemetry.js:76-139](file://.agent/ui/telemetry.js#L76-L139)

## Performance Considerations
- Polling interval is set to 5 seconds; adjust based on expected update frequency.
- Telemetry builder limits log tail sizes to prevent large payloads.
- Rendering is optimized by slicing arrays (e.g., last 70 requests, last 24 events).
- CSS uses efficient selectors and avoids heavy animations.

Recommendations:
- Increase polling interval if updates are infrequent.
- Monitor payload size and consider pagination for large datasets.
- Use debouncing for search inputs to reduce re-renders.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Connection errors: Ensure the server is running and the URL is correct.
- Missing data: Verify state files exist and contain valid JSON/JSONL.
- Approval failures: Confirm session cookie and correct request status.

Steps:
- Check server console for startup messages and errors.
- Inspect network tab for failed requests and error responses.
- Validate state files for corruption or missing entries.

**Section sources**
- [server.js:986-991](file://.agent/ui/server.js#L986-L991)
- [dashboard.html:60](file://.agent/ui/dashboard.html#L60)

## Conclusion
The Request Dashboard provides a comprehensive, real-time view of request lifecycles, approvals, and execution telemetry. By understanding the components, customization points, and error handling patterns, users can tailor the dashboard to their needs and ensure reliable operation.

[No sources needed since this section summarizes without analyzing specific files]