# Data Flow Patterns

<cite>
**Referenced Files in This Document**
- [companion/src/main/agent-events.js](file://companion/src/main/agent-events.js)
- [companion/src/main/state-controller.js](file://companion/src/main/state-controller.js)
- [companion/src/shared/events.js](file://companion/src/shared/events.js)
- [companion/src/preload/bridge.js](file://companion/src/preload/bridge.js)
- [companion/src/main/main.js](file://companion/src/main/main.js)
- [companion/src/renderer/app.js](file://companion/src/renderer/app.js)
- [.agent/hooks/companion-events.js](file://.agent/hooks/companion-events.js)
- [companion/test/agent-events.test.js](file://companion/test/agent-events.test.js)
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
This document explains MySubAgent’s data flow patterns with a focus on the event-driven architecture that uses JSONL files for real-time communication between components. It covers:
- The request lifecycle from creation through planning, approval, building, review, and completion states
- Event streaming where agent activities are written to events.jsonl and consumed by the desktop companion
- State synchronization across the control panel, worker processes, and the desktop companion
- Data transformation at each pipeline stage
- Validation, error handling, and consistency guarantees in this distributed file-based system
- Examples of custom event processing and data transformation patterns

## Project Structure
The companion is an Electron application that reads local state files produced by the agent and renders a live 3D character reflecting current activity. Key parts:
- Agent hook writes events to .agent/state/events.jsonl
- Companion main process polls events.jsonl and requests.json, normalizes events, and updates a state controller
- Renderer receives view updates via IPC and draws animations
- Preload bridge exposes a minimal, validated API to the renderer

```mermaid
graph TB
subgraph "Agent"
Hook[".agent/hooks/companion-events.js"]
EventsFile["events.jsonl"]
RequestsFile["requests.json"]
end
subgraph "Companion Main Process"
EventSource["AgentEventSource<br/>polls files"]
Normalizer["normalizeEvent()<br/>shared/events.js"]
Controller["CompanionStateController"]
Main["main.js<br/>IPC + window + tray"]
end
subgraph "Renderer"
Bridge["preload/bridge.js"]
App["renderer/app.js"]
end
Hook --> EventsFile
Worker["Worker / Control Panel"] --> RequestsFile
EventSource --> |reads| EventsFile
EventSource --> |diffs| RequestsFile
EventSource --> Normalizer
EventSource --> Controller
Controller --> Main
Main --> |IPC update| Bridge
Bridge --> App
```

**Diagram sources**
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/agent-events.js:10-158](file://companion/src/main/agent-events.js#L10-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

**Section sources**
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

## Core Components
- Agent event hook: Produces JSONL events for user prompts, tool usage, notifications, and stop signals. Rotates the log to keep it bounded.
- Event file reader: Efficiently reads only new lines from events.jsonl, handles partial lines and file rotation.
- Request diff engine: Converts changes in requests.json into lifecycle events (started, waiting, completed, failed, cancelled).
- Event normalizer: Validates and sanitizes events before they enter the state machine.
- State controller: Maintains per-task state, deduplicates events, computes transient success/error overlays, and emits a stable view.
- Main process: Wires up polling, IPC, window management, tray, and animation loop; sends view updates to renderer.
- Renderer: Draws the character based on view updates and forwards interactions back to main via preload bridge.

**Section sources**
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

## Architecture Overview
The system follows a file-backed, event-streaming architecture:
- Producer side (agent hooks and workers) append JSONL events and update requests.json
- Consumer side (companion main) polls these files, normalizes events, and feeds them into a state controller
- Renderer displays the resulting view and sends small validated messages back to main

```mermaid
sequenceDiagram
participant Hook as "Agent Hook"
participant FS as "Filesystem (.agent/state)"
participant Source as "AgentEventSource"
participant Norm as "normalizeEvent()"
participant Ctrl as "CompanionStateController"
participant Main as "main.js"
participant Render as "renderer/app.js"
Hook->>FS : Append event to events.jsonl
Note over FS : Also updated by workers : requests.json
Source->>FS : Poll events.jsonl (offset read)
Source->>Norm : Normalize line(s)
Norm-->>Source : Validated event(s)
Source->>Ctrl : handle(event)
Ctrl-->>Main : onChange(view)
Main->>Render : IPC "companion : update" { view, ... }
Render->>Render : Draw character and overlays
Render->>Main : IPC "companion : *" (validated actions)
```

**Diagram sources**
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/agent-events.js:10-158](file://companion/src/main/agent-events.js#L10-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

## Detailed Component Analysis

### Event Streaming Pipeline
The streaming pipeline consists of three stages:
1. Production: Agent hook appends JSONL events to events.jsonl; workers update requests.json
2. Consumption: AgentEventSource polls both files, normalizes events, and diffs request status changes
3. Rendering: CompanionStateController computes a stable view; main.js sends it to renderer via IPC

```mermaid
flowchart TD
A["Agent Hook writes events.jsonl"] --> B["EventFileReader.readNew()"]
C["Workers update requests.json"] --> D["diffRequests(prev,next)"]
B --> E["normalizeEvent()"]
D --> E
E --> F["CompanionStateController.handle()"]
F --> G["Controller.view()"]
G --> H["main.js send() -> IPC 'companion:update'"]
H --> I["renderer/app.js draw()"]
```

**Diagram sources**
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/agent-events.js:10-158](file://companion/src/main/agent-events.js#L10-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

**Section sources**
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

### Request Lifecycle Data Flow
The companion translates request status transitions into lifecycle events:
- running → task.started + agent.status working
- built → agent.status waiting (review)
- reviewed OK → agent.status waiting (finish)
- reviewed not OK → task.failed
- done → task.completed
- failed → task.failed
- awaiting_approval → agent.needs_input
- approved → agent.status waiting (queued)
- rejected → task.cancelled

```mermaid
flowchart TD
Start(["Request created"]) --> Plan["Planning draft"]
Plan --> Approval{"Human approval?"}
Approval --> |Approve| Build["Building"]
Approval --> |Reject| Cancel["Cancelled"]
Build --> Review["Review"]
Review --> Verdict{"Verdict"}
Verdict --> |OK| Finish["Finishing"]
Verdict --> |Not OK| Fail["Failed"]
Finish --> Done(["Completed"])
Cancel --> End(["End"])
Fail --> End
Done --> End
```

**Diagram sources**
- [companion/src/main/agent-events.js:48-90](file://companion/src/main/agent-events.js#L48-L90)

**Section sources**
- [companion/src/main/agent-events.js:48-90](file://companion/src/main/agent-events.js#L48-L90)

### State Synchronization Mechanism
Synchronization flows:
- File-based: events.jsonl and requests.json act as shared state
- Polling: AgentEventSource periodically reads new lines and diffs requests
- Normalization: All events pass through normalizeEvent for validation and sanitization
- State machine: CompanionStateController maintains per-task state, deduplication, and transient overlays
- UI sync: main.js sends view updates to renderer; renderer sends validated actions back

```mermaid
classDiagram
class AgentEventSource {
+start()
+stop()
+checkConnection()
+pollEvents()
+pollRequests()
+currentRequests()
}
class EventFileReader {
+startAtEnd()
+readNew()
}
class CompanionStateController {
+handle(raw) bool
+setConnection(connected)
+tick()
+view() object
+onChange(listener)
}
class MainProcess {
+onView(view)
+send()
+ipc handlers
}
class RendererApp {
+onUpdate(data)
+draw()
+bridge actions
}
AgentEventSource --> EventFileReader : "uses"
AgentEventSource --> CompanionStateController : "feeds events"
MainProcess --> CompanionStateController : "observes view"
MainProcess --> RendererApp : "IPC updates"
RendererApp --> MainProcess : "IPC actions"
```

**Diagram sources**
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

**Section sources**
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

### Data Transformation Stages
- Raw JSONL line → normalized event: type, taskId, timestamp required; optional fields sanitized; unknown fields dropped
- Request snapshot diff → lifecycle events: status transitions mapped to task.* and agent.* events
- Controller view computation: primary task selection, transient overlay expiration, labels, connected state

```mermaid
flowchart TD
R["Raw JSONL line"] --> N["normalizeEvent()"]
N --> V["Validated event"]
P["Previous requests.json"] --> D["diffRequests(prev,next)"]
Q["Current requests.json"] --> D
D --> L["Lifecycle events"]
V --> C["CompanionStateController.handle()"]
L --> C
C --> View["Controller.view()"]
```

**Diagram sources**
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/agent-events.js:48-90](file://companion/src/main/agent-events.js#L48-L90)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)

**Section sources**
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/agent-events.js:48-90](file://companion/src/main/agent-events.js#L48-L90)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)

### Error Handling and Consistency Guarantees
- Robust reading: EventFileReader handles missing files, partial lines, and rotated files gracefully
- Validation: normalizeEvent rejects invalid types, oversized fields, and unknown states
- Deduplication: Controller tracks seen keys and ignores older or duplicate events
- Transient states: Success and error overlays expire automatically; never shown if task was not seen running
- Connection awareness: If state directory disappears, connection flag flips and UI reflects offline state
- Atomic-ish writes: Workers use atomic rename for critical files; hook rotates logs to bounded size

```mermaid
flowchart TD
Read["Read file"] --> CheckSize{"File exists & size > offset?"}
CheckSize --> |No| ReturnEmpty["Return []"]
CheckSize --> |Yes| Parse["Parse lines"]
Parse --> Validate["normalizeEvent()"]
Validate --> Accept{"Valid?"}
Accept --> |No| Skip["Skip line"]
Accept --> |Yes| Emit["Emit event"]
Emit --> Controller["Controller.handle()"]
Controller --> Dedupe{"Seen key?"}
Dedupe --> |Yes| Ignore["Ignore"]
Dedupe --> |No| Update["Update task state"]
Update --> View["Compute view"]
```

**Diagram sources**
- [companion/src/main/agent-events.js:10-46](file://companion/src/main/agent-events.js#L10-L46)
- [companion/src/shared/events.js:32-55](file://companion/src/shared/events.js#L32-L55)
- [companion/src/main/state-controller.js:61-119](file://companion/src/main/state-controller.js#L61-L119)

**Section sources**
- [companion/src/main/agent-events.js:10-46](file://companion/src/main/agent-events.js#L10-L46)
- [companion/src/shared/events.js:32-55](file://companion/src/shared/events.js#L32-L55)
- [companion/src/main/state-controller.js:61-119](file://companion/src/main/state-controller.js#L61-L119)

### Custom Event Processing and Data Transformation Patterns
- Custom hook mapping: Map specific agent events (e.g., UserPromptSubmit, PreToolUse, Notification, Stop) to standardized event types
- Message filtering: Only include permission-related notifications to avoid noise
- Rotation policy: Keep newest portion of events.jsonl to bound disk usage
- Diff-based lifecycle: Convert external request status changes into internal lifecycle events
- Normalization contract: Enforce strict schema for all events entering the state machine

Examples:
- Mapping agent tool usage to agent.status working with activity name
- Converting request status transitions to task.started, agent.status waiting, task.completed, task.failed, task.cancelled
- Sanitizing message and activity strings to fixed lengths

**Section sources**
- [.agent/hooks/companion-events.js:19-36](file://.agent/hooks/companion-events.js#L19-L36)
- [.agent/hooks/companion-events.js:38-47](file://.agent/hooks/companion-events.js#L38-L47)
- [companion/src/main/agent-events.js:48-90](file://companion/src/main/agent-events.js#L48-L90)
- [companion/src/shared/events.js:32-55](file://companion/src/shared/events.js#L32-L55)

## Dependency Analysis
Key dependencies and relationships:
- Agent hook depends on filesystem and environment variables to locate project root and write events
- AgentEventSource depends on EventFileReader and normalizeEvent; also reads requests.json
- CompanionStateController depends on normalizeEvent and manages listeners for view changes
- main.js orchestrates AgentEventSource, CompanionStateController, window, tray, and IPC
- renderer/app.js depends on preload bridge for safe IPC and drives Three.js scene rendering

```mermaid
graph LR
Hook["companion-events.js"] --> FS["Filesystem"]
Source["agent-events.js"] --> Reader["EventFileReader"]
Source --> Norm["shared/events.js"]
Source --> Ctrl["state-controller.js"]
Main["main.js"] --> Source
Main --> Ctrl
Main --> Bridge["preload/bridge.js"]
Bridge --> Render["renderer/app.js"]
```

**Diagram sources**
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

**Section sources**
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

## Performance Considerations
- Efficient file reads: EventFileReader uses offset tracking and buffer reads to avoid re-parsing entire files
- Partial line handling: Prevents parsing incomplete JSON until newline arrives
- Rotation: Limits events.jsonl growth to prevent unbounded disk usage
- Poll intervals: Separate intervals for events and requests reduce contention
- FPS adaptation: Renderer adjusts frame rate based on current animation state to save CPU/GPU
- Minimal IPC: Only necessary view data is sent; renderer sends small validated actions

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- No events appearing: Ensure .agent/state directory exists and events.jsonl is being appended by the hook
- Stale state after restart: EventFileReader starts at end; ensure offsets reset correctly when file is rotated
- Invalid events ignored: Check event schema; normalizeEvent drops unknown types and fields
- Missing requests updates: Verify workers update requests.json; diffRequests compares snapshots
- Renderer not updating: Confirm IPC channel names and that main.send() is called after view changes
- Model loading errors: Renderer reports model errors via bridge; fallback to built-in character

**Section sources**
- [companion/src/main/agent-events.js:10-46](file://companion/src/main/agent-events.js#L10-L46)
- [companion/src/shared/events.js:32-55](file://companion/src/shared/events.js#L32-L55)
- [companion/src/main/state-controller.js:61-119](file://companion/src/main/state-controller.js#L61-L119)
- [companion/src/main/main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [companion/src/renderer/app.js:43-54](file://companion/src/renderer/app.js#L43-L54)

## Conclusion
MySubAgent’s data flow relies on a robust, file-backed event stream that transforms raw agent activities into a consistent, validated state machine. The companion consumes events.jsonl and requests.json, applies normalization and diffing, and presents a synchronized view to the renderer. This design ensures resilience against partial writes, rotation, and missing files while providing clear lifecycle semantics for requests and tasks. The separation of concerns—hook production, event consumption, normalization, state control, and rendering—facilitates extensibility and maintainability.

[No sources needed since this section summarizes without analyzing specific files]