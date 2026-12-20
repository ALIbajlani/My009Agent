# Desktop Companion Application

<cite>
**Referenced Files in This Document**
- [README.md](file://companion/README.md)
- [package.json](file://companion/package.json)
- [main.js](file://companion/src/main/main.js)
- [bridge.js](file://companion/src/preload/bridge.js)
- [app.js](file://companion/src/renderer/app.js)
- [scene.js](file://companion/src/renderer/scene.js)
- [animator.js](file://companion/src/renderer/animator.js)
- [character.js](file://companion/src/renderer/character.js)
- [pose.js](file://companion/src/renderer/pose.js)
- [droid-rig.js](file://companion/src/renderer/droid-rig.js)
- [trooper-rig.js](file://companion/src/renderer/trooper-rig.js)
- [state-controller.js](file://companion/src/main/state-controller.js)
- [agent-events.js](file://companion/src/main/agent-events.js)
- [events.js](file://companion/src/shared/events.js)
- [sounds.js](file://companion/src/renderer/sounds.js)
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
The Desktop Companion is a small Electron application that renders a 3D character on screen to visualize the real-time activity of an AI agent. It reads local event and request files produced by the agent, converts them into a single visible state, and drives procedural animations or model clips accordingly. The renderer uses Three.js for WebGL rendering, while the main process manages the window, tray, settings, walking behavior, and IPC communication.

Key goals:
- Show what the agent is doing without changing its behavior.
- Provide a lightweight, always-on-top 3D companion with hover tooltips, click menus, dragging, and optional sounds.
- Support multiple characters and procedural animations, plus model-driven clips when available.

**Section sources**
- [README.md:1-114](file://companion/README.md#L1-L114)

## Project Structure
The project follows a clear separation between Electron main, preload bridge, and renderer modules:
- Main process: window lifecycle, tray, settings, agent event polling, state controller wiring, and IPC handlers.
- Preload bridge: a minimal, validated API exposed to the sandboxed renderer.
- Renderer: Three.js scene, character factory, animator, pose system, sound player, and UI overlays.
- Shared: event contract and normalization used by both main and renderer-facing logic.

```mermaid
graph TB
subgraph "Main Process"
M["main.js"]
SC["state-controller.js"]
AE["agent-events.js"]
EV["shared/events.js"]
end
subgraph "Preload Bridge"
PB["preload/bridge.js"]
end
subgraph "Renderer"
RA["renderer/app.js"]
RS["renderer/scene.js"]
RC["renderer/character.js"]
RM["renderer/animator.js"]
RP["renderer/pose.js"]
RD["renderer/droid-rig.js"]
RT["renderer/trooper-rig.js"]
SND["renderer/sounds.js"]
end
M --> SC
M --> AE
AE --> EV
M --> PB
PB --> RA
RA --> RS
RA --> RC
RA --> RM
RM --> RP
RC --> RD
RC --> RT
RA --> SND
```

**Diagram sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [package.json:1-19](file://companion/package.json#L1-L19)
- [README.md:81-95](file://companion/README.md#L81-L95)

## Core Components
- Main process orchestrates the window, tray, settings, walking loop, and IPC. It initializes the state controller and event source, then pushes updates to the renderer.
- State controller aggregates agent events and request changes into one view, enforcing priority rules and transient success/error states.
- Renderer app owns the Three.js scene, character factory, animator, and overlay UI. It reacts to main updates and pointer interactions.
- Pose system defines procedural animation shapes per state and clip mapping for models.
- Rigs drive named parts for specific GLB models (battle droid and trooper).
- Sound player generates short tones per state using Web Audio.

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)
- [sounds.js:1-109](file://companion/src/renderer/sounds.js#L1-L109)

## Architecture Overview
The companion uses a unidirectional data flow from agent files to renderer visuals:
- Agent writes events and request status to local files.
- Main process polls these files, normalizes events, and feeds them to the state controller.
- State controller computes the current view and notifies listeners.
- Main sends a compact update object to the renderer via IPC.
- Renderer updates the Three.js scene, animator, overlays, and optionally plays sounds.

```mermaid
sequenceDiagram
participant FS as "Agent Files"
participant AE as "AgentEventSource"
participant SC as "CompanionStateController"
participant MAIN as "Main Process"
participant BR as "Preload Bridge"
participant APP as "Renderer App"
participant SCENE as "Three.js Scene"
participant ANM as "Animator"
FS-->>AE : "events.jsonl / requests.json"
AE->>SC : "normalized events"
SC-->>MAIN : "onChange(view)"
MAIN->>BR : "IPC 'companion : update'"
BR-->>APP : "onUpdate(data)"
APP->>SCENE : "setCharacter / resize"
APP->>ANM : "update(anim, time, direction, amplitude)"
ANM->>SCENE : "applyPose + render()"
```

**Diagram sources**
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)

## Detailed Component Analysis

### Three.js Rendering Pipeline
- Scene setup creates a transparent WebGL renderer, perspective camera, soft lighting, and environment reflections.
- Character objects are added to the scene; their root group is replaced when switching characters.
- A bounding-box-based hit test maps the 3D character to CSS pixels for pointer detection.
- Rendering is throttled per state to balance performance and smoothness.

```mermaid
flowchart TD
Start(["Scene Init"]) --> Setup["Create renderer, camera, lights"]
Setup --> AddChar["Add character root to scene"]
AddChar --> Resize["Resize canvas and camera"]
Resize --> RenderLoop{"Visible?"}
RenderLoop --> |No| Idle["Skip frame"]
RenderLoop --> |Yes| Update["Animator.update()"]
Update --> Draw["renderer.render()"]
Draw --> Loop["requestAnimationFrame"]
```

**Diagram sources**
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

**Section sources**
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [app.js:62-91](file://companion/src/renderer/app.js#L62-L91)

### Animation Controller and Pose Management
- Animator crossfades between procedural poses and model clips.
- Procedural poses define body motion, head movement, arm/leg angles, eye openness, laptop visibility, and alert/think markers.
- Model clips are mapped by keyword matching; fallbacks ensure continuous motion even if a clip is missing.
- Facing rotation blends smoothly during walking.

```mermaid
classDiagram
class Animator {
-character
-state
-from
-changedAt
-lastPose
-lastTime
-facing
-clipMap
-action
+playClip(state)
+update(anim, t, direction, amp)
}
class PoseSystem {
+poseFor(state, t, amp)
+lightFor(state)
+blendPose(a, b, k)
+mapClips(names)
+resolveClip(map, state)
}
Animator --> PoseSystem : "uses"
```

**Diagram sources**
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)

**Section sources**
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)

### Character Factory and Rigs
- Default character is built from Three.js primitives with a simple applyPose implementation.
- Model loader scales and centers GLB/GLTF assets, detects skinned meshes, and builds an animation mixer when clips exist.
- Droid rig moves named nodes (body, weapon pods, thighs) and controls glow emissives.
- Trooper rig manipulates helmet pivot, optional arm bones, optional leg joints, and glow.

```mermaid
classDiagram
class CharacterFactory {
+createDefaultCharacter()
+loadModelCharacter(url)
}
class DroidRig {
+apply(pose, state)
}
class TrooperRig {
+apply(pose, state)
}
CharacterFactory --> DroidRig : "optional"
CharacterFactory --> TrooperRig : "optional"
```

**Diagram sources**
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)

**Section sources**
- [character.js:46-131](file://companion/src/renderer/character.js#L46-L131)
- [character.js:135-181](file://companion/src/renderer/character.js#L135-L181)
- [droid-rig.js:79-105](file://companion/src/renderer/droid-rig.js#L79-L105)
- [trooper-rig.js:21-62](file://companion/src/renderer/trooper-rig.js#L21-L62)

### IPC Communication Bridge
- Preload exposes a minimal API to the renderer: receive updates, toggle interactivity, drag control, open menu, ready signal, and model error reporting.
- Main validates every incoming message by checking sender and types before acting.

```mermaid
sequenceDiagram
participant R as "Renderer"
participant B as "Bridge"
participant M as "Main"
R->>B : "setInteractive(true/false)"
B->>M : "IPC 'companion : interactive'"
M-->>B : "no reply"
R->>B : "drag('start'/'end')"
B->>M : "IPC 'companion : drag'"
M-->>B : "no reply"
R->>B : "openMenu()"
B->>M : "IPC 'companion : menu'"
M-->>B : "no reply"
R->>B : "ready()"
B->>M : "IPC 'companion : ready'"
M-->>R : "IPC 'companion : update'"
```

**Diagram sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

**Section sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

### State Management and Priority Handling
- State controller tracks tasks, deduplicates events, enforces transient success/error durations, and computes the primary task based on tiered priority.
- Needs input has highest priority; then newest running task; then waiting tasks.
- Success and error are transient and return to base state after timeouts.
- View includes label, connected flag, message, primary task info, and count of other tasks.

```mermaid
flowchart TD
Evt["Incoming Event"] --> Normalize["normalizeEvent()"]
Normalize --> Valid{"Valid?"}
Valid --> |No| Ignore["Ignore"]
Valid --> |Yes| Dedupe["Deduplicate & timestamp check"]
Dedupe --> Type{"Event type"}
Type --> |task.started| Start["Start task tracking"]
Type --> |agent.status| Status["Update state or complete/fail/idle"]
Type --> |task.progress| Work["Update working"]
Type --> |task.waiting| Wait["Update waiting"]
Type --> |agent.needs_input| Input["Update needs_input"]
Type --> |task.completed| Complete["Complete with transient SUCCESS"]
Type --> |task.failed| Fail["Fail with transient ERROR"]
Type --> |task.cancelled| End["Finish task"]
Type --> |task.ended| End
Status --> Emit["emitIfChanged()"]
Start --> Emit
Work --> Emit
Wait --> Emit
Input --> Emit
Complete --> Emit
Fail --> Emit
End --> Emit
```

**Diagram sources**
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [state-controller.js:27-228](file://companion/src/main/state-controller.js#L27-L228)
- [events.js:16-56](file://companion/src/shared/events.js#L16-L56)

### Agent Event Source and File Polling
- Reads new lines appended to events.jsonl since last offset; handles file rotation and partial lines.
- Diff snapshots of requests.json to generate lifecycle events for build/review/finish flows.
- Reports connection status based on directory availability.

```mermaid
flowchart TD
Start(["AgentEventSource.start()"]) --> ReadEvents["pollEvents()"]
ReadEvents --> CheckConn{"Connected?"}
CheckConn --> |No| Wait["Wait next interval"]
CheckConn --> |Yes| NewLines["readNew() -> normalizeEvent()"]
NewLines --> OnEvent["onEvent(e)"]
OnEvent --> Wait
Start --> ReadRequests["pollRequests()"]
ReadRequests --> Diff["diffRequests(prev, next)"]
Diff --> OnEvent
```

**Diagram sources**
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)

**Section sources**
- [agent-events.js:11-46](file://companion/src/main/agent-events.js#L11-L46)
- [agent-events.js:48-90](file://companion/src/main/agent-events.js#L48-L90)
- [agent-events.js:101-158](file://companion/src/main/agent-events.js#L101-L158)

### Sounds and Expressions
- Each state maps to a sequence of sine tones with frequencies, durations, and gains.
- SoundPlayer configures enabled/volume and plays once per state change.
- Expression overlays show bubbles for thinking, alert, error, success, and sleeping; offline indicator appears when disconnected.

```mermaid
classDiagram
class SoundPlayer {
-ctx
-enabled
-volume
-last
+configure(enabled, volume)
+play(state)
}
class OverlayUI {
+bubble
+tooltip
+offline
+others
+updateOverlay()
}
SoundPlayer <.. OverlayUI : "plays on state change"
```

**Diagram sources**
- [sounds.js:1-109](file://companion/src/renderer/sounds.js#L1-L109)
- [app.js:15-21](file://companion/src/renderer/app.js#L15-L21)
- [app.js:93-104](file://companion/src/renderer/app.js#L93-L104)

**Section sources**
- [sounds.js:1-109](file://companion/src/renderer/sounds.js#L1-L109)
- [app.js:15-21](file://companion/src/renderer/app.js#L15-L21)
- [app.js:93-104](file://companion/src/renderer/app.js#L93-L104)

## Dependency Analysis
- Main depends on state controller, agent event source, settings, movement utilities, and icon generation.
- Renderer depends on Three.js, scene, character factory, animator, pose system, rigs, and sound player.
- Shared events module is consumed by both main and renderer-facing components for validation.

```mermaid
graph LR
EV["shared/events.js"] --> AE["main/agent-events.js"]
EV --> SC["main/state-controller.js"]
AE --> SC
SC --> MAIN["main/main.js"]
MAIN --> BR["preload/bridge.js"]
BR --> APP["renderer/app.js"]
APP --> SCENE["renderer/scene.js"]
APP --> CHAR["renderer/character.js"]
APP --> ANM["renderer/animator.js"]
ANM --> POSE["renderer/pose.js"]
CHAR --> DR["renderer/droid-rig.js"]
CHAR --> TR["renderer/trooper-rig.js"]
APP --> SND["renderer/sounds.js"]
```

**Diagram sources**
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)
- [sounds.js:1-109](file://companion/src/renderer/sounds.js#L1-L109)

**Section sources**
- [package.json:1-19](file://companion/package.json#L1-L19)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

## Performance Considerations
- Frame rate targeting reduces cost for idle and sleeping states while keeping busy states smooth.
- Transparent background and low-power renderer preference reduce GPU overhead.
- Pixel ratio capped to avoid excessive resolution scaling.
- Environment map generated once and disposed properly.
- Animation mixer updated only when needed and clamped delta time.
- Hit testing caches the character rectangle briefly to avoid frequent recomputation.
- IPC messages are compact and include only necessary fields.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- If the character does not appear, verify the window is shown and the renderer loop is active.
- If clicks pass through unexpectedly, ensure interactive mode is toggled correctly via IPC and that the pointer is over the character or bubble.
- If model loading fails, the renderer reports the error to the main process and falls back to the default character.
- If sounds do not play, confirm audio context creation and permissions; the app continues to work without sound.
- If the agent connection is lost, the companion shows an offline indicator and remains responsive.

**Section sources**
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)
- [main.js:451-455](file://companion/src/main/main.js#L451-L455)
- [app.js:43-54](file://companion/src/renderer/app.js#L43-L54)
- [app.js:129-158](file://companion/src/renderer/app.js#L129-L158)
- [sounds.js:84-107](file://companion/src/renderer/sounds.js#L84-L107)

## Conclusion
The Desktop Companion integrates a robust state machine, efficient Three.js rendering, and a secure IPC bridge to provide a responsive, informative 3D visualization of agent activity. Its modular design supports custom characters, procedural animations, and model-driven clips, while offering practical configuration options and performance optimizations suitable for always-on-top usage.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Customizing Characters
- Place a GLB or glTF model in the characters directory and select it via the settings menu.
- Models are scaled to fit the window and centered; if no clips exist, rigs attempt to move named parts.
- For the default character, adjust materials and geometry within the factory to change colors, sizes, and accessories.

**Section sources**
- [main.js:63-75](file://companion/src/main/main.js#L63-L75)
- [main.js:288-320](file://companion/src/main/main.js#L288-L320)
- [character.js:46-131](file://companion/src/renderer/character.js#L46-L131)
- [character.js:135-181](file://companion/src/renderer/character.js#L135-L181)

### Adding New Poses
- Extend the pose definitions with new state functions returning pose fields.
- Map model clips to states using keyword matching; add fallbacks if needed.
- Ensure the animator’s update path applies facing and mixer updates consistently.

**Section sources**
- [pose.js:16-114](file://companion/src/renderer/pose.js#L16-L114)
- [pose.js:140-189](file://companion/src/renderer/pose.js#L140-L189)
- [animator.js:24-67](file://companion/src/renderer/animator.js#L24-L67)

### Extending Companion Functionality
- Add new IPC channels in the preload bridge and validate them in the main process.
- Extend the state controller to handle additional event types or display modes.
- Integrate new sounds by adding tone sequences per state.

**Section sources**
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [state-controller.js:62-113](file://companion/src/main/state-controller.js#L62-L113)
- [sounds.js:7-31](file://companion/src/renderer/sounds.js#L7-L31)

### Configuration Options
- Size, walking speed, motion intensity, wandering, pinned position, sleep behavior, visibility, selected model, Windows notifications, and sound settings are persisted and applied at runtime.
- Demo mode cycles through sample events; log-state prints every state change.

**Section sources**
- [main.js:98-117](file://companion/src/main/main.js#L98-L117)
- [main.js:275-342](file://companion/src/main/main.js#L275-L342)
- [main.js:386-403](file://companion/src/main/main.js#L386-L403)
- [README.md:71-76](file://companion/README.md#L71-L76)