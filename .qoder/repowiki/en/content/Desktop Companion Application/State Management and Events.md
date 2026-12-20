# State Management and Events

<cite>
**Referenced Files in This Document**
- [state-controller.js](file://companion/src/main/state-controller.js)
- [agent-events.js](file://companion/src/main/agent-events.js)
- [events.js](file://companion/src/shared/events.js)
- [main.js](file://companion/src/main/main.js)
- [app.js](file://companion/src/renderer/app.js)
- [animator.js](file://companion/src/renderer/animator.js)
- [movement.js](file://companion/src/main/movement.js)
- [state-controller.test.js](file://companion/test/state-controller.test.js)
- [agent-events.test.js](file://companion/test/agent-events.test.js)
- [README.md](file://companion/README.md)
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
This document explains the State Management and Events system that powers real-time agent activity tracking and visualization for the desktop companion. It focuses on:
- CompanionStateController: maintains application state with deduplication, transition logic, and priority-based multi-task handling.
- AgentEventSource: reads JSONL event files from the agent system, parses different event types, and triggers state transitions.
- The state machine behavior including sleep/idle detection, success/error transient states, and notification integration.
- Practical guidance for extending event types, customizing transitions, and adding new visual feedback mechanisms.
- Performance optimizations for high-frequency event processing and memory management.

## Project Structure
The relevant parts of the project are organized into main process modules (system access), shared contracts, and renderer modules (UI). The state management and events flow is primarily implemented in the main process and consumed by the renderer.

```mermaid
graph TB
subgraph "Main Process"
A["AgentEventSource<br/>reads .agent/state/*"]
B["CompanionStateController<br/>dedupe + state machine"]
C["Movement / Walker"]
D["Settings / Tray / IPC"]
end
subgraph "Shared Contract"
E["events.js<br/>normalizeEvent + types"]
end
subgraph "Renderer"
F["app.js<br/>overlay, FPS, bridge"]
G["animator.js<br/>pose + clip crossfade"]
end
A --> |onEvent(e)| B
E --> A
E --> B
B --> |onChange(view)| D
D --> |IPC update| F
F --> G
C -.-> D
```

**Diagram sources**
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [main.js:371-403](file://companion/src/main/main.js#L371-L403)
- [app.js:168-182](file://companion/src/renderer/app.js#L168-L182)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)

**Section sources**
- [README.md:81-95](file://companion/README.md#L81-L95)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)

## Core Components
- CompanionStateController: Central state machine that normalizes events, deduplicates them, tracks multiple tasks, computes a primary task using tiered priority, and emits a stable view to listeners. It also manages transient success/error animations and idle-to-sleep transitions.
- AgentEventSource: Polls two local sources:
  - .agent/state/events.jsonl via EventFileReader (line-by-line, partial line buffering, rotation-safe).
  - .agent/state/requests.json via diffing snapshots to derive lifecycle events.
- Shared events contract: normalizeEvent validates and sanitizes fields; defines allowed types, states, and animation labels.
- Renderer app: consumes updates, drives animation frame rate per state, overlays bubbles and tooltips, and forwards interactions back to the main process.

Key responsibilities:
- Deduplication and timestamp ordering ensure no flicker or duplicate celebrations.
- Priority rules: needs_input > transient > newest running > waiting > idle/sleep.
- Transient states: SUCCESS and ERROR auto-expire after configured durations.
- Notification integration: main process shows OS notifications on success when enabled.

**Section sources**
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [main.js:371-403](file://companion/src/main/main.js#L371-L403)

## Architecture Overview
The system uses a unidirectional data flow:
- Agent hooks write events to local files.
- AgentEventSource polls these files and converts request status changes into lifecycle events.
- CompanionStateController applies events, enforces rules, and emits a normalized view.
- Main process wires controller to UI and OS notifications.
- Renderer displays the character, overlays, and handles user interaction.

```mermaid
sequenceDiagram
participant Hook as "Agent Hooks"
participant FS as "Local Files (.agent/state)"
participant Source as "AgentEventSource"
participant Ctrl as "CompanionStateController"
participant Main as "Electron Main"
participant UI as "Renderer (app.js)"
participant Anim as "Animator"
Hook->>FS : Append JSONL lines
Source->>FS : Read new lines (EventFileReader)
Source-->>Ctrl : onEvent(normalized)
Ctrl->>Ctrl : normalize + dedupe + transition
Ctrl-->>Main : onChange(view)
Main->>UI : IPC update(view)
UI->>Anim : update(anim, t, dir, amp)
Note over Ctrl,Main : Success/Error transient auto-expire via tick()
```

**Diagram sources**
- [agent-events.js:10-158](file://companion/src/main/agent-events.js#L10-L158)
- [state-controller.js:61-224](file://companion/src/main/state-controller.js#L61-L224)
- [main.js:371-403](file://companion/src/main/main.js#L371-L403)
- [app.js:168-182](file://companion/src/renderer/app.js#L168-L182)
- [animator.js:45-67](file://companion/src/renderer/animator.js#L45-L67)

## Detailed Component Analysis

### CompanionStateController
Responsibilities:
- Normalize and validate incoming events via shared contract.
- Deduplicate events using a bounded seen set keyed by type, taskId, state, activity, and timestamp.
- Track multiple tasks with timestamps and maintain ended history to prevent stale replays.
- Compute primary task using tiered priority: needs_input > thinking/working > waiting; tie-break by most recent start time.
- Manage transient SUCCESS and ERROR animations with configurable durations.
- Provide a pure view function that decides current animation and message, including connection state and sleep detection.
- Emit only when visible state changes, using a serialized key to avoid redundant callbacks.

Transition logic highlights:
- task.started initializes a task in thinking state.
- agent.status maps to working/thinking/waiting/needs_input/success/error/idle.
- task.progress -> working; task.waiting -> waiting; agent.needs_input -> needs_input.
- task.completed -> transient SUCCESS if previously seen running; otherwise ignored.
- task.failed -> transient ERROR.
- task.cancelled/task.ended -> finish task without celebration.

Sleep/idle detection:
- If no active task and lastActivityAt exceeds sleepAfterMs, switch to SLEEPING; any new task wakes it.

Priority and multi-task handling:
- When multiple tasks exist, needs_input wins; then newest running; then waiting. Other tasks are counted and shown as "+N".

Notification integration:
- Main process listens to onChange and shows OS notification on first SUCCESS within a run when enabled.

```mermaid
classDiagram
class CompanionStateController {
+constructor(options)
+onChange(listener)
+setConnection(connected)
+setSleepAfter(ms)
+handle(raw) bool
+start(e) void
+update(e, state) void
+finish(e) void
+complete(e) bool
+fail(e) void
+primaryTask() Task
+view() View
+tick() View
+emitIfChanged() void
}
class Task {
+string id
+string state
+string activity
+string message
+number startedAt
+number updatedAt
}
class View {
+string anim
+string label
+boolean connected
+string message
+Task task
+number otherTasks
}
CompanionStateController --> Task : "tracks"
CompanionStateController --> View : "produces"
```

**Diagram sources**
- [state-controller.js:27-224](file://companion/src/main/state-controller.js#L27-L224)

**Section sources**
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125)

### AgentEventSource and EventFileReader
Responsibilities:
- EventFileReader:
  - Starts at file end to avoid replaying old history.
  - Reads only new bytes since last offset; handles partial last lines until newline completes.
  - Detects file rotation/truncation by size decrease and resets offset.
  - Parses each complete line via normalizeEvent; skips invalid JSON.
- diffRequests:
  - Compares previous and next snapshots of requests.json.
  - Emits lifecycle events based on status changes: running, built, reviewed, done, failed, awaiting_approval, approved, rejected.
- AgentEventSource:
  - Polls events.jsonl and requests.json at configured intervals.
  - Reports connection status based on directory availability.
  - Bridges parsed events to controller via onEvent callback.

```mermaid
flowchart TD
Start([Start polling]) --> CheckConn{"State dir exists?"}
CheckConn --> |No| Sleep[Wait interval]
CheckConn --> |Yes| ReadEvents["Read new lines from events.jsonl"]
ReadEvents --> Parse["normalizeEvent per line"]
Parse --> Valid{"Valid event?"}
Valid --> |Yes| OnEvent["onEvent(e)"]
Valid --> |No| Skip["Skip line"]
OnEvent --> Next["Next iteration"]
Skip --> Next
Next --> CheckReq["Diff requests.json"]
CheckReq --> Emit["Emit lifecycle events"]
Emit --> Sleep
Sleep --> Start
```

**Diagram sources**
- [agent-events.js:10-158](file://companion/src/main/agent-events.js#L10-L158)

**Section sources**
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98)

### Shared Events Contract
Purpose:
- Define allowed event types, agent states, and animation labels.
- Provide normalizeEvent to sanitize and validate inputs, ensuring repeatable cleaning.

Key points:
- Enforce type whitelist and required fields (taskId string, finite timestamp).
- Truncate optional text fields to safe lengths.
- Allow empty state to represent “none”.

**Section sources**
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

### Renderer Integration (app.js and animator.js)
Responsibilities:
- app.js:
  - Receives updates from main via bridge.onUpdate.
  - Configures sound, model loading, overlay visibility, tooltip content, and animation loop.
  - Determines target FPS per animation state to optimize performance.
- animator.js:
  - Crossfades between poses and clips.
  - Applies facing direction and amplitude for motion.
  - Updates mixer and pose each frame.

Interaction:
- Hover/click/drag handled in renderer; forwarded to main via IPC.
- Overlay shows bubble icons per state and counts other tasks.

**Section sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)

## Dependency Analysis
High-level dependencies:
- AgentEventSource depends on fs and path, and uses normalizeEvent from shared/events.js.
- CompanionStateController depends on normalizeEvent and orchestrates listeners.
- main.js wires AgentEventSource and CompanionStateController, sets up timers, and integrates notifications and tray.
- Renderer app.js depends on bridge API and Animator.

```mermaid
graph LR
EV["shared/events.js"] --> AE["main/agent-events.js"]
EV --> SC["main/state-controller.js"]
AE --> SC
SC --> MAIN["main/main.js"]
MAIN --> APP["renderer/app.js"]
APP --> AN["renderer/animator.js"]
MAIN --> MOV["main/movement.js"]
```

**Diagram sources**
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)

**Section sources**
- [main.js:371-403](file://companion/src/main/main.js#L371-L403)

## Performance Considerations
Optimizations present in the codebase:
- File I/O efficiency:
  - EventFileReader reads only appended bytes using offsets and buffers; avoids full-file re-reads.
  - Handles partial lines and file rotation safely.
- Event normalization and validation:
  - Short-circuit invalid events early; truncate strings to bounded lengths.
- Deduplication:
  - Bounded seen set prevents unbounded memory growth; oldest keys evicted when limit exceeded.
- State change throttling:
  - emitIfChanged serializes view components and compares keys to avoid redundant listener calls.
- Rendering performance:
  - Target FPS varies by animation state; sleeping/idle states use lower frame rates.
  - Animation loop pauses when not visible; reduces CPU usage.
- Timer scheduling:
  - Separate intervals for events and requests reduce contention.
  - Controller.tick runs periodically to expire transient states and wake from sleep.

Recommendations:
- Keep eventsMs and requestsMs tuned to agent throughput; higher frequency increases CPU but reduces latency.
- Monitor seen array length and adjust DEDUPE_LIMIT if needed for long-running sessions.
- Ensure renderer loop respects visibility and amplitude to minimize unnecessary work.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- No events received:
  - Verify .agent/state directory exists and is readable; check connection reporting from AgentEventSource.
  - Confirm events.jsonl is being written by hooks and contains valid JSON lines.
- Duplicate celebrations or flicker:
  - Ensure task.started precedes task.completed; duplicates are ignored by design.
  - Check timestamps are monotonic; older events are rejected.
- Success not shown:
  - Only task.completed or agent.status success after seeing a running task triggers celebration.
  - task.ended does not count as success.
- Character sleeps unexpectedly:
  - Long idle periods trigger SLEEPING; any new task will wake it. Adjust sleepAfterMs via settings.
- High CPU usage:
  - Reduce polling intervals; ensure renderer loop is paused when hidden; verify FPS targets per state.
- Notifications not appearing:
  - Ensure notifySuccess is enabled in settings and OS notifications are supported.

**Section sources**
- [agent-events.js:130-158](file://companion/src/main/agent-events.js#L130-L158)
- [state-controller.js:147-162](file://companion/src/main/state-controller.js#L147-L162)
- [state-controller.js:175-216](file://companion/src/main/state-controller.js#L175-L216)
- [main.js:371-384](file://companion/src/main/main.js#L371-L384)

## Conclusion
The State Management and Events system provides a robust, efficient pipeline for translating agent activity into a clear, animated desktop companion experience. CompanionStateController centralizes state transitions, ensures correctness through deduplication and timestamp checks, and supports multi-task prioritization. AgentEventSource reliably ingests events from local files with minimal overhead. Together with renderer optimizations and notification integration, the system delivers responsive, accurate visual feedback while maintaining low resource usage.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Extending Event Types
To add a new event type:
- Update EVENT_TYPES and AGENT_STATES in shared/events.js to include the new type and state.
- Implement parsing and mapping in AgentEventSource (diffRequests or EventFileReader consumers) to emit the new event.
- Add handling in CompanionStateController.handle to map the event to a state transition.
- Extend LABELS and animation mapping in CompanionStateController.view to render the new state.
- Add tests covering normalization, transition, and rendering.

**Section sources**
- [events.js:16-56](file://companion/src/shared/events.js#L16-L56)
- [agent-events.js:48-90](file://companion/src/main/agent-events.js#L48-L90)
- [state-controller.js:76-113](file://companion/src/main/state-controller.js#L76-L113)
- [state-controller.js:14-24](file://companion/src/main/state-controller.js#L14-L24)

### Customizing State Transitions
- Modify TIER priorities to change which task takes focus under multi-task scenarios.
- Adjust successMs and errorMs to control transient animation durations.
- Override update/complete/fail logic to implement custom business rules (e.g., suppress success under certain conditions).

**Section sources**
- [state-controller.js:13-13](file://companion/src/main/state-controller.js#L13-L13)
- [state-controller.js:28-34](file://companion/src/main/state-controller.js#L28-L34)
- [state-controller.js:147-162](file://companion/src/main/state-controller.js#L147-L162)

### Adding New Visual Feedback Mechanisms
- Extend BUBBLES in renderer app.js to show new icons/messages per state.
- Update targetFps to allocate more frames for complex animations.
- Integrate additional sounds or effects in SoundPlayer and play them on state changes.

**Section sources**
- [app.js:15-21](file://companion/src/renderer/app.js#L15-L21)
- [app.js:62-68](file://companion/src/renderer/app.js#L62-L68)