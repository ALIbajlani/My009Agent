# Electron Main Process

<cite>
**Referenced Files in This Document**
- [main.js](file://companion/src/main/main.js)
- [movement.js](file://companion/src/main/movement.js)
- [settings.js](file://companion/src/main/settings.js)
- [agent-events.js](file://companion/src/main/agent-events.js)
- [state-controller.js](file://companion/src/main/state-controller.js)
- [bridge.js](file://companion/src/preload/bridge.js)
- [events.js](file://companion/src/shared/events.js)
- [icon.js](file://companion/src/main/icon.js)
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
This document explains the Electron main process for the desktop companion application. It covers the entry point that creates and manages the window, integrates a tray menu, persists settings, processes agent events, and coordinates character movement across displays. It also documents the IPC bridge used to communicate securely with the renderer, click-through behavior, drag-and-drop, display metrics handling, multi-monitor support, and security measures such as context isolation and message validation.

## Project Structure
The main process lives under src/main and is composed of:
- Entry point and lifecycle management
- Movement system for positioning the character along the bottom edge of the work area
- Settings persistence with validation
- Agent event ingestion from local files
- State controller that turns raw events into a stable view
- Preload bridge exposing a minimal API to the renderer
- Shared event normalization utilities
- Procedural icon generation for the tray

```mermaid
graph TB
A["main.js<br/>Entry, Window, Tray, IPC"] --> B["movement.js<br/>Walker, taskbarEdge, restingY"]
A --> C["settings.js<br/>validate, load, save"]
A --> D["agent-events.js<br/>EventFileReader, AgentEventSource"]
A --> E["state-controller.js<br/>CompanionStateController"]
A --> F["bridge.js (preload)<br/>IPC bridge"]
D --> G["events.js (shared)<br/>normalizeEvent"]
A --> H["icon.js<br/>Procedural PNG"]
```

**Diagram sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [icon.js:1-71](file://companion/src/main/icon.js#L1-L71)

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [icon.js:1-71](file://companion/src/main/icon.js#L1-L71)

## Core Components
- Entry point and lifecycle: Creates the BrowserWindow, sets up tray, loads settings, starts agent event polling, initializes the Walker, and wires IPC handlers.
- Movement system: Computes taskbar edge, resting Y position, and walks the window along the bottom edge with pauses and direction changes.
- Settings management: Validates, loads, and saves settings; applies them to window size, walking speed, pinned state, and motion mode.
- Agent event processing: Reads JSONL events and request snapshots from local files, normalizes events, and feeds them into the state controller.
- State controller: Maintains tasks, transient success/error states, connection status, and emits a normalized view to subscribers.
- IPC bridge: Exposes a small, validated API to the renderer via preload; enforces sender checks and type validation on the main side.
- Icon generator: Produces a procedural PNG for the tray icon without external assets.

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [icon.js:1-71](file://companion/src/main/icon.js#L1-L71)

## Architecture Overview
The main process orchestrates the app lifecycle and acts as the single source of truth for UI state. The renderer only draws what it is told through a secure bridge.

```mermaid
sequenceDiagram
participant App as "Electron App"
participant Main as "main.js"
participant Win as "BrowserWindow"
participant Tray as "Tray"
participant Walker as "Walker"
participant Source as "AgentEventSource"
participant Ctrl as "CompanionStateController"
participant Bridge as "Preload bridge"
participant Renderer as "Renderer page"
App->>Main : whenReady()
Main->>Main : loadSettings(), startAgent(), createWindow(), createTray()
Main->>Win : new BrowserWindow({transparent, frame : false, webPreferences})
Main->>Tray : new Tray(iconPng(32))
Main->>Walker : new Walker(area, width, speed, x, pinned)
Main->>Source : start()
Source-->>Ctrl : handle(event)
Ctrl-->>Main : onChange(view)
Main->>Win : setBounds / setPosition
Main->>Bridge : send('companion : update', view)
Bridge-->>Renderer : onUpdate(data)
Renderer->>Bridge : setInteractive(on), drag(phase), openMenu(), ready(), reportModelError(msg)
Bridge->>Main : IPC 'companion : *'
Main->>Main : validate sender + types, update state
```

**Diagram sources**
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [main.js:386-403](file://companion/src/main/main.js#L386-L403)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [agent-events.js:103-155](file://companion/src/main/agent-events.js#L103-L155)
- [state-controller.js:27-228](file://companion/src/main/state-controller.js#L27-L228)

## Detailed Component Analysis

### Entry Point and Lifecycle (main.js)
Responsibilities:
- Parse CLI flags for agent root, demo mode, and debug logging.
- Ensure single instance lock.
- Create a transparent, always-on-top, non-resizable window with strict webPreferences.
- Initialize tray with a procedural icon and dynamic menu.
- Load and apply settings, initialize Walker, and start the walk loop.
- Wire screen metrics change listeners for multi-monitor support.
- Set up IPC handlers with strict sender and type validation.

Key behaviors:
- Click-through forwarding: The window ignores mouse events by default and forwards moves so the page can request clicks when the pointer is over the character.
- Drag-and-drop: Starts/stops dragging via IPC, updates walker state, and lands the window at the bottom of the current display’s work area.
- Display metrics: On display changes or add/remove, recalculates the working area and repositions the window.
- Model URL resolution: Resolves model file names safely and exposes them to the renderer.

Security posture:
- Context isolation enabled, nodeIntegration disabled, sandbox enabled.
- All IPC messages are validated for sender and type before acting.

Practical customization examples:
- Customize window behavior: Adjust BASE_WIDTH/BASE_HEIGHT, WALK_TICK_MS, and BrowserWindow options in the creation function.
- Extend tray menu: Add entries in the buildMenu template and call refreshTray after settings changes.
- Integrate new system features: Add IPC channels in the bridge and main.js with validation, then expose via contextBridge.

**Section sources**
- [main.js:20-48](file://companion/src/main/main.js#L20-L48)
- [main.js:55-117](file://companion/src/main/main.js#L55-L117)
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [main.js:175-244](file://companion/src/main/main.js#L175-L244)
- [main.js:246-369](file://companion/src/main/main.js#L246-L369)
- [main.js:371-403](file://companion/src/main/main.js#L371-L403)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [main.js:457-489](file://companion/src/main/main.js#L457-L489)

### Movement System (movement.js)
Responsibilities:
- Detect taskbar edge based on differences between full bounds and work area.
- Compute resting Y so the character stands on the bottom edge of the work area.
- Implement Walker class that moves horizontally within the work area, with deterministic randomness, pauses, and clamping.

Complexity and performance:
- step() runs per tick and performs O(1) arithmetic and comparisons.
- Randomized pauses reduce CPU usage while keeping natural movement.

Multi-monitor support:
- setArea() and setWidth() clamp the current x to the new area boundaries.
- Used by main.js on display changes and during drag end to land correctly.

```mermaid
classDiagram
class Walker {
+area
+width
+speed
+direction
+wander
+pinned
+dragging
+random
+pauseLeft
+turns
+walking
+x
+minX()
+maxX()
+clamp(x)
+setArea(area)
+setWidth(width)
+step(dtMs)
}
```

**Diagram sources**
- [movement.js:21-77](file://companion/src/main/movement.js#L21-L77)

**Section sources**
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)

### Settings Management (settings.js)
Responsibilities:
- Define defaults and allowed values.
- Validate incoming settings with typed helpers and regex constraints.
- Load from JSON file with fallback to defaults on errors.
- Save atomically using a temporary file and rename.

Validation highlights:
- Numeric ranges enforced for size, walkSpeed, sleepAfterMinutes, soundVolume.
- Motion modes restricted to a whitelist.
- Model name sanitized against path traversal and invalid characters.

Persistence:
- File path derived from Electron userData.
- Atomic write pattern prevents corruption.

```mermaid
flowchart TD
Start(["Input settings object"]) --> Validate["validateSettings(input)"]
Validate --> Clean["Normalize fields with helpers"]
Clean --> Save{"saveSettings(file, clean)"}
Save --> WriteTmp["Write JSON to .tmp"]
WriteTmp --> Rename["Rename .tmp -> file"]
Rename --> ReturnClean["Return cleaned settings"]
```

**Diagram sources**
- [settings.js:41-75](file://companion/src/main/settings.js#L41-L75)

**Section sources**
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)

### Agent Event Processing (agent-events.js)
Responsibilities:
- Read new lines from a JSONL file since last offset, handling rotation and partial lines.
- Diff request snapshots to derive lifecycle events for control panel requests.
- Poll both sources on intervals and report connection status based on directory presence.

Data flow:
- normalizeEvent filters and sanitizes events before they reach the state controller.
- diffRequests maps request status transitions to standardized events.

```mermaid
flowchart TD
A["Start polling"] --> B["Read new lines from events.jsonl"]
B --> C["Parse each line, normalizeEvent()"]
C --> D["Emit valid events to handler"]
A --> E["Read requests.json snapshot"]
E --> F["diffRequests(prev, next)"]
F --> G["Emit lifecycle events"]
A --> H["checkConnection()"]
```

**Diagram sources**
- [agent-events.js:11-46](file://companion/src/main/agent-events.js#L11-L46)
- [agent-events.js:48-99](file://companion/src/main/agent-events.js#L48-L99)
- [agent-events.js:103-155](file://companion/src/main/agent-events.js#L103-L155)
- [events.js:36-53](file://companion/src/shared/events.js#L36-L53)

**Section sources**
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

### State Controller (state-controller.js)
Responsibilities:
- Maintain per-task state, track ended tasks, and prevent duplicate or out-of-order events.
- Manage transient success/error animations with timeouts.
- Compute the primary task based on tiered priority and recency.
- Emit a normalized view including animation label, connected status, message, and task details.

Rules enforced:
- Success shown only once per run for a task that was seen running.
- Task.ended or lost connection never treated as success.
- Older events for a known task are ignored; exact duplicates are skipped.
- Needs input takes precedence, then newest running, then waiting.

```mermaid
classDiagram
class CompanionStateController {
+now()
+successMs
+errorMs
+sleepAfterMs
+tasks
+ended
+celebrated
+seen
+seenSet
+transient
+connected
+lastActivityAt
+listeners
+lastKey
+onChange(listener)
+setConnection(connected)
+setSleepAfter(ms)
+handle(raw) bool
+remember(key)
+start(e)
+update(e, state)
+finish(e)
+complete(e) bool
+fail(e)
+primaryTask()
+view() Object
+tick() Object
+emitIfChanged()
}
```

**Diagram sources**
- [state-controller.js:27-228](file://companion/src/main/state-controller.js#L27-L228)

**Section sources**
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)

### IPC Bridge and Security (bridge.js and main.js)
Responsibilities:
- Preload exposes a minimal API to the renderer: onUpdate, setInteractive, drag, openMenu, ready, reportModelError.
- Main validates every IPC message: ensures sender is our window and types match expected shapes.

Security measures:
- Context isolation enabled, nodeIntegration disabled, sandbox enabled.
- Strict sender check helper and type guards on all IPC handlers.
- Message length limits where applicable (e.g., error message truncation).

```mermaid
sequenceDiagram
participant R as "Renderer"
participant P as "Preload bridge"
participant M as "main.js IPC"
R->>P : setInteractive(true)
P->>M : ipcRenderer.send('companion : interactive', true)
M->>M : fromOurWindow(event) && typeof on === 'boolean'
M->>M : setInteractive(on)
Note over M,P : Similar validation for drag, menu, ready, model-error
```

**Diagram sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

**Section sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:146-152](file://companion/src/main/main.js#L146-L152)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

### Tray Integration and Menu (main.js and icon.js)
Responsibilities:
- Create a tray icon procedurally without external assets.
- Build a dynamic menu reflecting current state, settings, and available models.
- Refresh tray tooltip and context menu on state changes.

Customization tips:
- Add new radio/checkbox entries in buildMenu and wire to updateSettings.
- Use refreshTray to update the smaller tray menu consistently.

**Section sources**
- [main.js:246-369](file://companion/src/main/main.js#L246-L369)
- [icon.js:1-71](file://companion/src/main/icon.js#L1-L71)

## Dependency Analysis
High-level dependencies:
- main.js depends on movement.js, settings.js, agent-events.js, state-controller.js, and icon.js.
- agent-events.js depends on shared events.js for normalization.
- bridge.js depends on Electron’s contextBridge and ipcRenderer.

```mermaid
graph LR
main["main.js"] --> move["movement.js"]
main --> sett["settings.js"]
main --> evt["agent-events.js"]
main --> ctrl["state-controller.js"]
main --> icon["icon.js"]
evt --> norm["events.js"]
pre["bridge.js"] --> main
```

**Diagram sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)

## Performance Considerations
- Walk loop uses a fixed interval tuned for smooth movement and low CPU usage; random pauses further reduce churn.
- Settings validation and saving use atomic writes to avoid corruption and keep I/O fast.
- Event polling reads only new bytes from the JSONL file and diffs request snapshots to minimize overhead.
- IPC messages are lightweight and validated early to avoid unnecessary work.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Character not clickable: Ensure setInteractive is toggled when pointer enters/exits the character. Check IPC handler for 'companion:interactive' and verify sender validation passes.
- Window jumps off-screen on display change: Confirm onDisplayChange recalculates area and restingY; ensure Walker.setArea is called with the correct work area.
- Settings not persisting: Verify saveSettings writes to userData path and completes rename; check file permissions and JSON parse errors falling back to defaults.
- Events not appearing: Ensure AgentEventSource.start is called and directories exist; check EventFileReader offset handling and normalizeEvent filtering.
- Tray menu stale: Call refreshTray whenever state or settings change to update tooltips and menu items.

**Section sources**
- [main.js:175-244](file://companion/src/main/main.js#L175-L244)
- [main.js:207-213](file://companion/src/main/main.js#L207-L213)
- [settings.js:60-75](file://companion/src/main/settings.js#L60-L75)
- [agent-events.js:117-155](file://companion/src/main/agent-events.js#L117-L155)
- [main.js:349-363](file://companion/src/main/main.js#L349-L363)

## Conclusion
The main process provides a secure, efficient foundation for the desktop companion. It manages window lifecycle, tray integration, settings persistence, agent event processing, and character movement across displays. The preload bridge restricts renderer capabilities to a minimal, validated API. By following the patterns documented here, you can customize window behavior, extend tray options, integrate new system features, and maintain strong security and performance characteristics.