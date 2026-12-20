# Movement System

<cite>
**Referenced Files in This Document**
- [movement.js](file://companion/src/main/movement.js)
- [main.js](file://companion/src/main/main.js)
- [app.js](file://companion/src/renderer/app.js)
- [character.js](file://companion/src/renderer/character.js)
- [movement.test.js](file://companion/test/movement.test.js)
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
This document explains the Movement System that positions and animates the companion character on the desktop. The core is the Walker class, which keeps the window inside the visible work area, walks along the taskbar edge, handles pauses, direction changes, and integrates with drag-and-drop and resting position calculations. It also documents how the main process drives the walk loop, updates window positioning, and communicates movement state to the renderer for animation.

## Project Structure
The movement system spans the main process (window control and walking timer), a small utility module for boundaries and walking logic, and the renderer (animation and interaction).

```mermaid
graph TB
subgraph "Main Process"
M["main.js<br/>Window, timers, IPC"]
MOV["movement.js<br/>Walker, taskbarEdge, restingY"]
end
subgraph "Renderer"
APP["app.js<br/>Animation loop, pointer, bridge"]
CHAR["character.js<br/>Character models & poses"]
end
M --> MOV
M --> APP
APP --> CHAR
```

**Diagram sources**
- [main.js:103-213](file://companion/src/main/main.js#L103-L213)
- [movement.js:1-79](file://companion/src/main/movement.js#L1-L79)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)

**Section sources**
- [main.js:103-213](file://companion/src/main/main.js#L103-L213)
- [movement.js:1-79](file://companion/src/main/movement.js#L1-L79)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)

## Core Components
- Walker: Encapsulates horizontal movement within screen bounds, speed, direction, pauses, and boundary clamping.
- taskbarEdge: Detects where the taskbar sits by comparing full screen bounds and work area.
- restingY: Computes the Y coordinate so the character stands on the bottom edge of the work area.
- Main loop: A fixed-interval timer calls Walker.step and updates window position via setPosition.
- Renderer integration: The renderer receives walking/direction flags and plays appropriate animations.

Key responsibilities:
- Keep the window inside the work area.
- Provide deterministic walking behavior when idle.
- Integrate with drag-and-drop and pinned states.
- Communicate walking state to the renderer for animation.

**Section sources**
- [movement.js:1-79](file://companion/src/main/movement.js#L1-L79)
- [main.js:103-213](file://companion/src/main/main.js#L103-L213)
- [app.js:56-87](file://companion/src/renderer/app.js#L56-L87)

## Architecture Overview
The movement system coordinates between the main process and renderer:

```mermaid
sequenceDiagram
participant Timer as "Walk Loop Timer"
participant Main as "main.js"
participant Walker as "Walker"
participant Win as "BrowserWindow"
participant Renderer as "renderer app.js"
Timer->>Main : interval tick (WALK_TICK_MS)
Main->>Walker : step(WALK_TICK_MS)
Walker-->>Main : new x, walking flag, direction
alt x changed
Main->>Win : setPosition(round(x), restingY(area, height))
end
Main->>Renderer : send(walking, direction, view, ...)
Renderer->>Renderer : update animation based on walking/direction
```

**Diagram sources**
- [main.js:187-205](file://companion/src/main/main.js#L187-L205)
- [movement.js:55-76](file://companion/src/main/movement.js#L55-L76)
- [app.js:56-87](file://companion/src/renderer/app.js#L56-L87)

## Detailed Component Analysis

### Walker Class
The Walker class manages horizontal movement within a defined area, respecting width constraints, speed, and random pauses. It exposes methods to update area and width while keeping the current x clamped.

Constructor parameters:
- area: { x, y, width, height } defining the work area.
- width: window width used to compute maxX.
- speed: pixels per second; default 40 if not provided.
- direction: -1 or 1; defaults to 1 unless explicitly -1.
- wander: boolean enabling autonomous walking; defaults true unless false.
- pinned: boolean disabling movement when pinned.
- dragging: boolean disabling movement while being dragged.
- random: function for deterministic randomness; defaults Math.random.
- x: initial horizontal position; defaults to area.x and is clamped.

Key behaviors:
- minX/maxX computed from area and width.
- clamp ensures x stays within bounds.
- setArea/setWidth re-clamp x after changes.
- step(dtMs):
  - If wandering disabled, speed <= 0, pinned, or dragging: stop walking.
  - If pauseLeft > 0: decrement pause and remain still.
  - Otherwise: move by direction * speed * dtMs / 1000.
  - On hitting maxX/minX: clamp, reverse direction, increment turns.
  - Randomly start a pause (2–7 seconds) to simulate natural walking.

Practical examples:
- Customizing movement patterns:
  - Set wander=false to disable automatic walking.
  - Adjust speed to change pace.
  - Use pinned=true to lock position.
  - Override random to make behavior deterministic for tests.
- Speed curves:
  - For non-linear motion, wrap Walker.step in your own scheduler that varies dtMs or adjusts speed over time before calling step.
- New movement states:
  - Extend the main loop to toggle walker.wander or walker.pinned based on agent state, then call step each frame.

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
- [movement.js:21-76](file://companion/src/main/movement.js#L21-L76)

**Section sources**
- [movement.js:21-76](file://companion/src/main/movement.js#L21-L76)
- [movement.test.js:19-41](file://companion/test/movement.test.js#L19-L41)

### Boundary Utilities: taskbarEdge and restingY
- taskbarEdge(bounds, work):
  - Compares full screen bounds with work area to determine taskbar side: top, left, bottom, right, or none.
- restingY(work, windowHeight):
  - Returns the Y coordinate for the window so the character stands at the bottom edge of the work area.

These are used to initialize and maintain window placement relative to the taskbar and display changes.

**Section sources**
- [movement.js:4-18](file://companion/src/main/movement.js#L4-L18)
- [movement.test.js:9-18](file://companion/test/movement.test.js#L9-L18)

### Walk Loop and Window Positioning
The main process runs a fixed-interval walk loop:
- Determines if the character should wander based on settings and current state.
- Calls Walker.step with WALK_TICK_MS.
- Updates window position using setPosition with rounded x and restingY.
- Sends walking and direction flags to the renderer to drive animation.

Integration points:
- applySettings updates Walker.area, Walker.width, Walker.speed, and pinned state, then sets window bounds.
- Display changes trigger recalculation of area and repositioning.
- Drag-and-drop temporarily disables walking and updates position directly from cursor.

```mermaid
flowchart TD
Start([Start Walk Loop]) --> CheckVisibility{"Window visible?<br/>Not dragging?"}
CheckVisibility --> |No| End([Skip Tick])
CheckVisibility --> |Yes| ComputeIdle["Compute idle from lastView.anim"]
ComputeIdle --> SetWander["Set walker.wander from settings"]
SetWander --> Step["walker.step(WALK_TICK_MS)"]
Step --> Changed{"walker.x changed?"}
Changed --> |Yes| SetPos["win.setPosition(round(x), restingY(area, height))"]
Changed --> |No| SendCheck
SetPos --> SendCheck{"walking or direction changed?"}
SendCheck --> |Yes| Send["send(walking, direction, ...)"]
SendCheck --> |No| End
Send --> End
```

**Diagram sources**
- [main.js:187-205](file://companion/src/main/main.js#L187-L205)
- [movement.js:55-76](file://companion/src/main/movement.js#L55-L76)

**Section sources**
- [main.js:103-117](file://companion/src/main/main.js#L103-L117)
- [main.js:187-213](file://companion/src/main/main.js#L187-L213)

### Drag-and-Drop Interaction Handling
Drag-and-drop flow:
- Renderer detects mouse press and movement beyond a threshold, sends 'start' to main.
- Main starts a high-frequency interval updating window position from cursor offset.
- On release, main stops the interval, recalculates area for the dropped monitor, clamps x, and sets resting Y.
- If pinned, saves pinnedX.

```mermaid
sequenceDiagram
participant Renderer as "renderer app.js"
participant Main as "main.js"
participant Walker as "Walker"
participant Win as "BrowserWindow"
Renderer->>Main : drag('start')
Main->>Walker : dragging = true
loop every ~16ms
Main->>Win : setPosition(cursor - offset)
end
Renderer->>Main : drag('end')
Main->>Walker : dragging = false
Main->>Walker : setArea(dropped display workArea)
Main->>Walker : x = clamp(win.x)
Main->>Win : setPosition(round(x), restingY(area, height))
opt pinned
Main->>Main : save pinnedX
end
```

**Diagram sources**
- [main.js:217-244](file://companion/src/main/main.js#L217-L244)
- [app.js:129-158](file://companion/src/renderer/app.js#L129-L158)

**Section sources**
- [main.js:217-244](file://companion/src/main/main.js#L217-L244)
- [app.js:129-158](file://companion/src/renderer/app.js#L129-L158)

### Resting Position Calculations
restingY computes the Y coordinate so the character stands on the bottom edge of the work area. This is used:
- During initial window creation.
- After applying settings.
- When display metrics change.
- After drag-and-drop ends.

It ensures the character appears grounded on the taskbar edge regardless of taskbar position.

**Section sources**
- [movement.js:14-18](file://companion/src/main/movement.js#L14-L18)
- [main.js:121-133](file://companion/src/main/main.js#L121-L133)
- [main.js:207-213](file://companion/src/main/main.js#L207-L213)
- [main.js:231-244](file://companion/src/main/main.js#L231-L244)

### Integration with Renderer Animation
The renderer receives walking and direction flags and maps them to animations:
- If the agent state is IDLE and the character is walking, play WALK animation.
- Target FPS adapts per state to balance smoothness and performance.
- The animator updates pose and scene rendering accordingly.

```mermaid
flowchart TD
Update(["onUpdate(data)"]) --> State["state = data"]
State --> CurrentAnim["currentAnim(): IDLE+walking -> WALK else view.anim"]
CurrentAnim --> FPS["targetFps(anim)"]
FPS --> DrawLoop{"fps > 0?"}
DrawLoop --> |No| RenderOnce["animator.update(..., 0) + render"]
DrawLoop --> |Yes| Schedule["requestAnimationFrame(draw)"]
Schedule --> UpdateFrame["animator.update(time, direction, amplitude) + render"]
```

**Diagram sources**
- [app.js:56-87](file://companion/src/renderer/app.js#L56-L87)

**Section sources**
- [app.js:56-87](file://companion/src/renderer/app.js#L56-L87)

## Dependency Analysis
- main.js depends on movement.js for Walker, taskbarEdge, and restingY.
- main.js controls BrowserWindow and uses setInterval for the walk loop.
- renderer app.js consumes walking/direction flags to animate the character.
- character.js provides model and procedural pose APIs used by the renderer.

```mermaid
graph LR
MOV["movement.js"] --> MAIN["main.js"]
MAIN --> WIN["BrowserWindow"]
MAIN --> APP["renderer app.js"]
APP --> CHAR["character.js"]
```

**Diagram sources**
- [main.js:103-213](file://companion/src/main/main.js#L103-L213)
- [movement.js:1-79](file://companion/src/main/movement.js#L1-L79)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)

**Section sources**
- [main.js:103-213](file://companion/src/main/main.js#L103-L213)
- [movement.js:1-79](file://companion/src/main/movement.js#L1-L79)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)

## Performance Considerations
- Fixed tick interval: WALK_TICK_MS (33 ms) balances CPU usage and smoothness for walking.
- Conditional updates: Only call win.setPosition when x changes; only send updates when walking or direction changes.
- Adaptive FPS: Renderer targets lower FPS for idle/sleeping states and higher for active states.
- Pause logic: Random pauses reduce continuous movement cost and look more natural.
- Clamping: Avoids expensive out-of-bounds checks by constraining x within minX/maxX.
- Display changes: Recalculate area and clamp x to prevent off-screen windows.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Character does not walk:
  - Ensure wander is enabled and agent state is IDLE.
  - Verify speed > 0 and not pinned or dragging.
  - Check that the walk loop is running and window is visible.
- Character stuck outside bounds:
  - Call setArea with the correct work area; it will clamp x automatically.
  - After display changes, ensure onDisplayChange recalculates area and resting Y.
- No animation during idle:
  - Confirm renderer receives walking=true and direction flags.
  - Ensure targetFps is not zero due to amplitude=0.
- Drag-and-drop not snapping correctly:
  - Verify endDrag recalculates area for the dropped monitor and clamps x.
  - Ensure restingY is applied after drop.

**Section sources**
- [movement.js:55-76](file://companion/src/main/movement.js#L55-L76)
- [main.js:187-213](file://companion/src/main/main.js#L187-L213)
- [main.js:217-244](file://companion/src/main/main.js#L217-L244)
- [app.js:56-87](file://companion/src/renderer/app.js#L56-L87)

## Conclusion
The Movement System centers on the Walker class, providing robust boundary-aware walking, pause behavior, and integration with window positioning and renderer animation. By adjusting constructor options and leveraging setArea/setWidth, you can customize movement patterns, speed, and states. The main process orchestrates the walk loop and setPosition calls, while the renderer translates walking flags into smooth animations. Proper use of taskbarEdge and restingY ensures the character remains grounded on the taskbar edge across different displays and configurations.