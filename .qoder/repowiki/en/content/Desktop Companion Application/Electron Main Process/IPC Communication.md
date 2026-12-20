# IPC Communication

<cite>
**Referenced Files in This Document**
- [main.js](file://companion/src/main/main.js)
- [bridge.js](file://companion/src/preload/bridge.js)
- [app.js](file://companion/src/renderer/app.js)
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
This document explains the Inter-Process Communication (IPC) system used by the companion window to securely pass messages between the Electron main process and the renderer process. The design centers on a narrow, validated bridge that exposes only a small set of operations: click-through control, window dragging, tray menu access, initial synchronization, and model error reporting. A helper function validates message sources so that only the trusted renderer can influence main-process behavior.

## Project Structure
The IPC implementation spans three key files:
- Main process entrypoint and handlers: [main.js](file://companion/src/main/main.js)
- Preload bridge exposing a safe API to the renderer: [bridge.js](file://companion/src/preload/bridge.js)
- Renderer application using the bridge: [app.js](file://companion/src/renderer/app.js)

```mermaid
graph TB
subgraph "Main Process"
M["main.js<br/>IPC handlers and state"]
end
subgraph "Preload Layer"
P["bridge.js<br/>contextBridge API"]
end
subgraph "Renderer Process"
R["app.js<br/>UI and interaction"]
end
R --> |"ipcRenderer.send / receive"| P
P --> |"exposed API"| R
P --> |"ipcRenderer.send / receive"| M
M --> |"webContents.send"| R
```

**Diagram sources**
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

## Core Components
- fromOurWindow helper: Validates that an incoming IPC event originates from the trusted BrowserWindow’s webContents. It is the first line of defense for every handler.
- IPC handlers:
  - companion:interactive — toggles click-through behavior when the pointer is over the character.
  - companion:drag — starts or ends window dragging.
  - companion:menu — opens the tray menu associated with the window.
  - companion:ready — triggers initial synchronization after the renderer is ready.
  - companion:model-error — reports model loading errors from the renderer.
- Preload bridge: Exposes a minimal, typed API to the renderer via contextBridge, ensuring the renderer cannot directly access Node APIs or arbitrary IPC channels.
- Renderer app: Uses the bridge to request interactivity, drag, menu, and readiness; listens for updates from the main process.

Security model highlights:
- Context isolation and sandbox are enabled for the BrowserWindow.
- Only the preload script is loaded as a preload file.
- All IPC handlers validate both sender identity and parameter types before acting.

**Section sources**
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [main.js:429-455](file://companion/src/main/main.js#L429-L455)
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

## Architecture Overview
The communication flow uses a unidirectional push from main to renderer for state updates and a controlled set of requests from renderer to main for actions.

```mermaid
sequenceDiagram
participant R as "Renderer (app.js)"
participant B as "Preload Bridge (bridge.js)"
participant M as "Main (main.js)"
Note over R,M : Initial handshake
R->>B : ready()
B->>M : send("companion : ready")
M-->>R : send("companion : update", state)
Note over R,M : Pointer hover
R->>B : setInteractive(true|false)
B->>M : send("companion : interactive", boolean)
M->>M : setIgnoreMouseEvents(...)
Note over R,M : Dragging
R->>B : drag("start"|"end")
B->>M : send("companion : drag", phase)
M->>M : startDrag()/endDrag()
Note over R,M : Menu
R->>B : openMenu()
B->>M : send("companion : menu")
M->>M : openMenu()
Note over R,M : Model error
R->>B : reportModelError(message)
B->>M : send("companion : model-error", string)
M->>M : log and store error
```

**Diagram sources**
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [main.js:429-455](file://companion/src/main/main.js#L429-L455)
- [app.js:122-158](file://companion/src/renderer/app.js#L122-L158)
- [app.js:170-190](file://companion/src/renderer/app.js#L170-L190)

## Detailed Component Analysis

### Security Helper: fromOurWindow
Purpose:
- Ensures that only events originating from the trusted BrowserWindow’s webContents are processed.
- Prevents cross-origin or malicious pages from invoking privileged actions.

Validation pattern:
- Compare event.sender against win.webContents.
- Return early if the sender does not match.

Error handling strategy:
- Silent rejection for invalid senders avoids leaking internal state.
- Combined with type checks for parameters to fail closed.

Practical guidance:
- Always call fromOurWindow at the top of each handler.
- Combine with typeof checks for all parameters.

**Section sources**
- [main.js:429-431](file://companion/src/main/main.js#L429-L431)

### Handler: companion:interactive
Responsibility:
- Toggle click-through behavior based on pointer position over the character.

Implementation details:
- Parameter validation: expects a boolean.
- State guard: only changes state if different from current interactive flag.
- Side effect: calls setInteractive which updates electron’s ignore mouse events with forwarding enabled.

Request-response pattern:
- No explicit response; renderer should assume success if no error is thrown.

Example usage:
- Renderer calls setInteractive(true) while hovering and false otherwise.

**Section sources**
- [main.js:433-436](file://companion/src/main/main.js#L433-L436)
- [bridge.js:14-16](file://companion/src/preload/bridge.js#L14-L16)
- [app.js:122-127](file://companion/src/renderer/app.js#L122-L127)

### Handler: companion:drag
Responsibility:
- Start or stop dragging the window.

Implementation details:
- Parameter validation: expects 'start' or 'end'.
- Starts a periodic update loop to follow the cursor during drag.
- On end, clamps position to work area and optionally persists pinned location.

Error handling:
- Ignores unknown phases.
- Guards against multiple simultaneous drags.

Example usage:
- Renderer sends 'start' on mousedown with movement threshold, and 'end' on mouseup.

**Section sources**
- [main.js:438-441](file://companion/src/main/main.js#L438-L441)
- [main.js:217-244](file://companion/src/main/main.js#L217-L244)
- [bridge.js:17-19](file://companion/src/preload/bridge.js#L17-L19)
- [app.js:130-153](file://companion/src/renderer/app.js#L130-L153)

### Handler: companion:menu
Responsibility:
- Open the tray menu bound to the current window.

Implementation details:
- Validates sender.
- Builds and pops up the menu anchored to the window.

Error handling:
- Silently ignores invalid senders.

Example usage:
- Renderer calls openMenu on right-click or left-click without drag.

**Section sources**
- [main.js:443-445](file://companion/src/main/main.js#L443-L445)
- [bridge.js:20-22](file://companion/src/preload/bridge.js#L20-L22)
- [app.js:144-158](file://companion/src/renderer/app.js#L144-L158)

### Handler: companion:ready
Responsibility:
- Trigger initial synchronization once the renderer is ready.

Implementation details:
- Validates sender.
- Sends the current view and UI state to the renderer immediately.

Error handling:
- Silently ignores invalid senders.

Example usage:
- Renderer calls ready() after initialization.

**Section sources**
- [main.js:447-449](file://companion/src/main/main.js#L447-L449)
- [bridge.js:23-25](file://companion/src/preload/bridge.js#L23-L25)
- [app.js:189-190](file://companion/src/renderer/app.js#L189-L190)

### Handler: companion:model-error
Responsibility:
- Accept model loading error messages from the renderer.

Implementation details:
- Parameter validation: expects a string.
- Stores the error and logs it for diagnostics.

Error handling:
- Rejects non-string inputs.

Example usage:
- Renderer reports a descriptive error when a model fails to load.

**Section sources**
- [main.js:451-455](file://companion/src/main/main.js#L451-L455)
- [bridge.js:26-28](file://companion/src/preload/bridge.js#L26-L28)
- [app.js:43-54](file://companion/src/renderer/app.js#L43-L54)

### Message Validation Patterns
Common patterns across handlers:
- Sender check: fromOurWindow(event).
- Type checking: typeof value === 'boolean' | 'string' | 'number'.
- Value enumeration: restrict to known constants like 'start' | 'end'.
- Early return on failure to prevent side effects.

Parameter type checking examples:
- Boolean toggle for interactivity.
- String message capped in length by the bridge before sending.

Error handling strategies:
- Fail closed: do nothing on invalid input.
- Logging: record model errors and debug states where appropriate.

**Section sources**
- [main.js:429-455](file://companion/src/main/main.js#L429-L455)
- [bridge.js:14-28](file://companion/src/preload/bridge.js#L14-L28)

### Adding New IPC Endpoints
Recommended steps:
1. Define a unique channel name following the existing convention (e.g., companion:<action>).
2. Add a method in the preload bridge that:
   - Validates arguments locally.
   - Normalizes values (e.g., coerce to boolean or string).
   - Sends via ipcRenderer.send.
3. Register a handler in the main process:
   - Validate sender with fromOurWindow.
   - Validate parameter types and allowed values.
   - Perform side effects and respond via webContents.send if needed.
4. Update renderer code to use the new bridge method.

Request-response pattern example:
- Renderer sends a request through the bridge.
- Main processes and replies using webContents.send on a dedicated channel.
- Renderer listens for the reply and handles success or error cases.

Debugging tips:
- Log channel names and payloads in development builds.
- Ensure fromOurWindow returns true only for the intended window.
- Use console-message events to surface renderer logs in the main process.

**Section sources**
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [main.js:429-455](file://companion/src/main/main.js#L429-L455)
- [app.js:170-190](file://companion/src/renderer/app.js#L170-L190)

### Security Model Summary
- Context isolation and sandbox are enabled for the BrowserWindow.
- Only the preload script is injected, exposing a minimal API.
- Every IPC handler validates sender identity and parameter types.
- Click-through is gated by time-based allowlist and explicit renderer requests.
- Navigation and external window creation are restricted.

```mermaid
flowchart TD
Start(["IPC Event Received"]) --> CheckSender["fromOurWindow(event)?"]
CheckSender --> |No| Ignore["Ignore silently"]
CheckSender --> |Yes| ValidateParams["Validate parameter types and values"]
ValidateParams --> |Invalid| Ignore
ValidateParams --> |Valid| ExecuteAction["Execute action"]
ExecuteAction --> Respond["Optional: send response to renderer"]
Respond --> End(["Done"])
Ignore --> End
```

**Diagram sources**
- [main.js:429-455](file://companion/src/main/main.js#L429-L455)

## Dependency Analysis
The IPC layer has clear boundaries:
- Renderer depends on the preload bridge API.
- Preload bridge depends on ipcRenderer and contextBridge.
- Main process depends on ipcMain and BrowserWindow internals.

```mermaid
graph LR
AppJS["renderer/app.js"] --> BridgeJS["preload/bridge.js"]
BridgeJS --> IpcRenderer["electron.ipcRenderer"]
BridgeJS --> ContextBridge["electron.contextBridge"]
MainJS["main/main.js"] --> IpcMain["electron.ipcMain"]
MainJS --> BrowserWindow["electron.BrowserWindow"]
BridgeJS --> |"send/receive"| MainJS
MainJS --> |"webContents.send"| AppJS
```

**Diagram sources**
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

**Section sources**
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

## Performance Considerations
- Dragging uses a short interval to update window position smoothly; ensure intervals are cleared on end to avoid leaks.
- Hover detection caches the character bounding rectangle and refreshes periodically to reduce layout thrash.
- Frame rate adapts per animation state to balance responsiveness and CPU usage.
- Avoid heavy computations inside IPC handlers; keep them thin and delegate to focused functions.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Messages ignored:
  - Verify fromOurWindow returns true; ensure the event sender matches the expected window.
  - Confirm parameter types match expectations.
- Click-through not working:
  - Ensure setInteractive is called with a boolean and that the pointer is over the character.
  - Check that clickThroughUntil timeout is not blocking interactivity.
- Dragging stuck:
  - Confirm drag('end') is sent on mouseup.
  - Verify drag timers are cleared and walker.dragging is reset.
- Menu not opening:
  - Ensure openMenu is invoked from the renderer and the window exists.
- Model errors:
  - Inspect reported messages and verify model paths exist.

Diagnostics:
- Enable debug logging for pointer and state changes.
- Use console-message events to capture renderer logs in the main process.

**Section sources**
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)
- [main.js:217-244](file://companion/src/main/main.js#L217-L244)
- [main.js:429-455](file://companion/src/main/main.js#L429-L455)
- [app.js:122-158](file://companion/src/renderer/app.js#L122-L158)

## Conclusion
The IPC system is intentionally minimal and secure. The fromOurWindow helper enforces strict origin validation, while parameter type checks and value enumerations prevent misuse. Handlers implement focused responsibilities—interactivity, dragging, menu access, readiness, and error reporting—through a well-defined bridge. Following the documented patterns ensures safe extension points and reliable debugging workflows.

[No sources needed since this section summarizes without analyzing specific files]