# IPC Communication Bridge

<cite>
**Referenced Files in This Document**
- [bridge.js](file://companion/src/preload/bridge.js)
- [events.js](file://companion/src/shared/events.js)
- [main.js](file://companion/src/main/main.js)
- [state-controller.js](file://companion/src/main/state-controller.js)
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
10. [Appendices](#appendices)

## Introduction
This document explains the secure inter-process communication bridge between the Electron main process and renderer for the companion application. It focuses on:
- The preload script that exposes a minimal, safe API surface to the renderer
- Shared event constants and validation schemas used across processes
- Message routing, sender verification, input sanitization, and error handling
- Practical guidance for adding new endpoints, implementing handlers, and debugging issues
- Security considerations including privilege escalation prevention and input validation

## Project Structure
The IPC bridge spans three layers:
- Preload (renderer boundary): Exposes a narrow API to the renderer via contextBridge
- Main process: Receives IPC messages, validates them, and orchestrates UI and state
- Shared module: Defines event types, allowed values, and normalization/validation logic

```mermaid
graph TB
subgraph "Renderer"
R["Character Page"]
end
subgraph "Preload"
P["bridge.js<br/>contextBridge.exposeInMainWorld('companion', ...)"]
end
subgraph "Main Process"
M["main.js<br/>ipcMain.on(...) handlers"]
SC["state-controller.js<br/>CompanionStateController"]
AE["agent-events.js<br/>AgentEventSource"]
end
subgraph "Shared"
E["events.js<br/>EVENT_TYPES, AGENT_STATES, ANIM_STATES, normalizeEvent()"]
end
R --> |"IPC send/receive"| P
P --> |"IPC send/receive"| M
M --> |"uses"| SC
M --> |"uses"| AE
SC --> |"uses"| E
AE --> |"uses"| E
```

**Diagram sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

## Core Components
- Preload bridge: Provides a small set of methods to the renderer, ensuring it cannot access Node or system APIs directly.
- Main IPC handlers: Validate sender identity and payload types before acting.
- Shared events: Define allowed message types, states, animations, and a normalization function to sanitize payloads.
- State controller: Transforms normalized agent events into a stable view for rendering and notifications.
- Agent event source: Reads local files safely and emits normalized events to the controller.

Key responsibilities:
- Renderer-to-main: Interactive mode toggle, drag start/end, menu open, ready signal, model error report
- Main-to-renderer: Periodic updates with view, walking, direction, visibility, paused state, motion amplitude, size, model URL, sound settings

Security posture:
- Context isolation and sandbox enabled in BrowserWindow preferences
- No direct nodeIntegration for the page
- Every incoming IPC is validated by sender and type
- Input lengths are bounded; unknown fields are dropped

**Section sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:146-153](file://companion/src/main/main.js#L146-L153)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)

## Architecture Overview
The bridge enforces a strict contract:
- Renderer can only call exposed methods from window.companion
- Main process verifies each IPC origin and payload shape
- Shared normalization ensures consistent event structures

```mermaid
sequenceDiagram
participant R as "Renderer"
participant P as "Preload bridge.js"
participant M as "Main main.js"
participant S as "State Controller"
participant A as "Agent Event Source"
R->>P : companion.setInteractive(true)
P->>M : ipcRenderer.send('companion : interactive', boolean)
M->>M : validate sender + type
M->>M : setInteractive(on)
R->>P : companion.drag('start')
P->>M : ipcRenderer.send('companion : drag', 'start' | 'end')
M->>M : validate sender
M->>M : startDrag() / endDrag()
M-->>R : win.webContents.send('companion : update', view)
R->>P : companion.onUpdate(callback)
P->>R : callback(data)
A->>S : emit normalized events
S->>M : onChange(view)
M->>R : send() -> 'companion : update'
```

**Diagram sources**
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [state-controller.js:61-113](file://companion/src/main/state-controller.js#L61-L113)
- [agent-events.js:101-158](file://companion/src/main/agent-events.js#L101-L158)

## Detailed Component Analysis

### Preload Bridge (renderer boundary)
Responsibilities:
- Expose a minimal API surface: onUpdate, setInteractive, drag, openMenu, ready, reportModelError
- Sanitize inputs at the boundary (e.g., truncate strings)
- Manage listener registration and cleanup for updates

Security highlights:
- Uses contextBridge to avoid exposing ipcRenderer directly
- All outgoing messages use whitelisted channel names
- Incoming data is passed through a callback without leaking internals

```mermaid
flowchart TD
Start(["Renderer calls window.companion"]) --> CheckMethod{"Which method?"}
CheckMethod --> |onUpdate| Register["Register handler for 'companion:update'<br/>Return unsubscribe function"]
CheckMethod --> |setInteractive| SendInteractive["Send 'companion:interactive' with boolean"]
CheckMethod --> |drag| SendDrag["Send 'companion:drag' with 'start'|'end'"]
CheckMethod --> |openMenu| SendMenu["Send 'companion:menu'"]
CheckMethod --> |ready| SendReady["Send 'companion:ready'"]
CheckMethod --> |reportModelError| SendError["Send 'companion:model-error' with truncated string"]
Register --> End(["Done"])
SendInteractive --> End
SendDrag --> End
SendMenu --> End
SendReady --> End
SendError --> End
```

**Diagram sources**
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)

**Section sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)

### Shared Events Contract
Purpose:
- Define all allowed event types, agent states, animation states
- Provide a normalization function that drops unknown fields and bounds text sizes
- Ensure repeatable cleaning so downstream consumers receive consistent shapes

Validation rules:
- type must be one of EVENT_TYPES
- taskId must be a non-empty string under a length limit
- timestamp must be a finite number
- state must be empty or one of AGENT_STATES
- activity/message/source are trimmed and truncated to fixed lengths

```mermaid
flowchart TD
In(["normalizeEvent(raw)"]) --> IsObj{"Is object?"}
IsObj --> |No| NullOut["Return null"]
IsObj --> |Yes| TypeOk{"type in EVENT_TYPES?"}
TypeOk --> |No| NullOut
TypeOk --> |Yes| TaskIdOk{"taskId is string, non-empty, <= 200?"}
TaskIdOk --> |No| NullOut
TaskIdOk --> |Yes| TsOk{"timestamp is finite number?"}
TsOk --> |No| NullOut
TsOk --> |Yes| StateOk{"state undefined or in AGENT_STATES?"}
StateOk --> |No| NullOut
StateOk --> |Yes| Build["Build cleaned event:<br/>type, taskId, timestamp,<br/>state, activity(<=60), message(<=200), source(<=40)"]
Build --> Out(["Return cleaned event"])
```

**Diagram sources**
- [events.js:16-55](file://companion/src/shared/events.js#L16-L55)

**Section sources**
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

### Main Process IPC Handlers
Responsibilities:
- Verify every IPC originates from the known BrowserWindow
- Validate payload types and values
- Execute privileged actions (toggle click-through, drag window, show tray menu, send initial update, log model errors)

Security highlights:
- fromOurWindow checks event.sender against the created window’s webContents
- Boolean and string types are enforced
- Unknown channels or invalid payloads are ignored silently

```mermaid
sequenceDiagram
participant R as "Renderer"
participant P as "Preload"
participant M as "Main"
participant W as "Window"
R->>P : companion.setInteractive(true)
P->>M : ipcRenderer.send('companion : interactive', true)
M->>M : fromOurWindow(event)?
alt Valid
M->>M : typeof on === 'boolean'?
M->>W : setIgnoreMouseEvents(!allowed, { forward : true })
else Invalid
M->>M : ignore
end
```

**Diagram sources**
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

**Section sources**
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

### State Controller and Event Processing
Responsibilities:
- Normalize incoming events using shared schema
- Deduplicate and order events per task
- Compute a stable view (animation, label, connected, task info, other tasks)
- Emit transient success/error states with timeouts
- Notify listeners when view changes

Complexity notes:
- O(1) deduplication via Set with bounded history
- Primary task selection uses a simple tiered comparison over active tasks
- View computation is linear in number of active tasks

```mermaid
classDiagram
class CompanionStateController {
+constructor(options)
+onChange(listener)
+setConnection(connected)
+setSleepAfter(ms)
+handle(raw) bool
+view() object
+tick() object
-remember(key) void
-start(e) void
-update(e, state) void
-finish(e) void
-complete(e) bool
-fail(e) void
-primaryTask() object
-emitIfChanged() void
}
class Events {
+EVENT_TYPES
+AGENT_STATES
+ANIM_STATES
+normalizeEvent(raw) object|null
}
CompanionStateController --> Events : "uses normalizeEvent"
```

**Diagram sources**
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

### Agent Event Source
Responsibilities:
- Read local JSON-lines file incrementally
- Diff request snapshots to derive lifecycle events
- Emit normalized events to the controller
- Report connection status based on directory availability

Safety:
- Only reads local files; no network
- Gracefully handles missing or rotated files
- Normalizes all parsed events before emitting

**Section sources**
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)

## Dependency Analysis
High-level dependencies:
- Preload depends on electron’s contextBridge and ipcRenderer
- Main depends on ipcMain, BrowserWindow, and internal modules (state-controller, agent-events, settings, movement, icon)
- State controller depends on shared events normalization
- Agent event source depends on shared events normalization and filesystem

```mermaid
graph LR
Bridge["preload/bridge.js"] --> Main["main/main.js"]
Main --> StateCtrl["main/state-controller.js"]
Main --> AgentEv["main/agent-events.js"]
StateCtrl --> Shared["shared/events.js"]
AgentEv --> Shared
```

**Diagram sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

## Performance Considerations
- Renderer updates are throttled by the main process sending only when view changes; the controller avoids redundant emissions by comparing serialized keys
- Deduplication prevents repeated processing of identical events
- File polling intervals are configurable and conservative (hundreds of milliseconds for events, seconds for requests)
- String truncation keeps payloads small and predictable

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Renderer not receiving updates
  - Ensure the renderer called companion.ready() after loading
  - Confirm main sends an initial update on ready
  - Verify the window exists and is not destroyed before sending
- Clicks not reaching the character
  - Ensure setInteractive(true) was called while pointer is over the character
  - Check that interactive flag is not blocked by a cooldown timer
- Dragging does nothing
  - Verify drag('start') and drag('end') are paired correctly
  - Ensure the window is visible and not already being dragged
- Model error reporting
  - Ensure reportModelError receives a string; it will be truncated to a safe length
- Debugging IPC
  - Use console-message logging in the main process to see renderer logs
  - Add debug logging around IPC handlers to trace sender validation and payload types

**Section sources**
- [main.js:161-173](file://companion/src/main/main.js#L161-L173)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

## Conclusion
The IPC bridge establishes a secure, minimal interface between the renderer and main process. It relies on strict sender verification, typed payload validation, and shared normalization to prevent privilege escalation and ensure reliable messaging. The design supports extensibility through well-defined channels and clear validation boundaries.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Adding a New IPC Endpoint
Steps:
1. Define the channel name and expected payload shape in your code comments or documentation
2. In the preload script, add a wrapper method that:
   - Validates input types locally
   - Sends the message via ipcRenderer.send with the channel name
3. In the main process, add an ipcMain.on handler that:
   - Verifies the sender using fromOurWindow
   - Validates payload types and lengths
   - Executes the action and optionally responds via window.webContents.send

Example references:
- Preload wrapper pattern: [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- Main handler pattern: [main.js:433-455](file://companion/src/main/main.js#L433-L455)

**Section sources**
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [main.js:433-455](file://companion/src/main/main.js#L433-L455)

### Implementing Custom Message Handlers
Guidelines:
- Always check sender identity first
- Enforce strict typing and bounds for all fields
- Avoid side effects until validation passes
- Keep handlers short; delegate complex logic to dedicated modules

References:
- Sender check and type enforcement: [main.js:427-455](file://companion/src/main/main.js#L427-L455)

**Section sources**
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

### Security Considerations
- Sender verification: Every IPC handler checks that the event.sender matches the known window’s webContents
- Input sanitization: Strings are truncated; booleans and numbers are strictly checked
- Privilege escalation prevention:
  - contextBridge limits what the renderer can access
  - BrowserWindow uses contextIsolation, sandbox, and disables nodeIntegration
  - No direct access to Node APIs from the renderer
- Rate limiting: Not implemented in the current bridge; consider adding per-channel counters if needed

References:
- Preload exposure: [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- Window security options: [main.js:146-153](file://companion/src/main/main.js#L146-L153)
- Handler validation: [main.js:427-455](file://companion/src/main/main.js#L427-L455)

**Section sources**
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [main.js:146-153](file://companion/src/main/main.js#L146-L153)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)