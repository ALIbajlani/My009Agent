# User Interaction and Input

<cite>
**Referenced Files in This Document**
- [companion/src/renderer/app.js](file://companion/src/renderer/app.js)
- [companion/src/main/main.js](file://companion/src/main/main.js)
- [companion/src/preload/bridge.js](file://companion/src/preload/bridge.js)
- [companion/src/renderer/scene.js](file://companion/src/renderer/scene.js)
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
This document explains the user interaction system for the desktop companion character. It covers pointer event handling, hover detection, drag operations, menu interactions, hit testing for character collision, bubble overlay behavior, and tooltip display logic. The goal is to make it easy to extend interactions, add new UI elements, and customize feedback without breaking existing behavior.

The system spans three layers:
- Renderer page: handles DOM pointer events, computes hit tests, updates overlays, and sends IPC requests.
- Preload bridge: exposes a small, validated API from renderer to main process.
- Main process: owns window interactivity, dragging, tray/menu, and state synchronization.

## Project Structure
The relevant files are organized by Electron layer:
- Renderer entry point and interaction logic: `companion/src/renderer/app.js`
- Three.js scene and screen-space bounding box: `companion/src/renderer/scene.js`
- Preload bridge exposing IPC methods: `companion/src/preload/bridge.js`
- Main process window, drag, menu, and IPC handlers: `companion/src/main/main.js`

```mermaid
graph TB
subgraph "Renderer"
R_APP["app.js<br/>Pointer events, hit test, overlays"]
R_SCENE["scene.js<br/>Three.js scene + characterRect()"]
end
subgraph "Preload"
P_BRIDGE["bridge.js<br/>contextBridge API"]
end
subgraph "Main"
M_MAIN["main.js<br/>Window, drag, menu, IPC"]
end
R_APP --> R_SCENE
R_APP --> P_BRIDGE
P_BRIDGE --> M_MAIN
```

**Diagram sources**
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [companion/src/renderer/scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)

**Section sources**
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [companion/src/renderer/scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)

## Core Components
- Pointer event manager: listens to mousemove, mousedown, mouseup, contextmenu, and mouseleave; coordinates hover, click-to-open-menu, and drag start/end.
- Hit testing engine: converts the 3D character bounding box into a screen rectangle and checks pointer coordinates against it, including bubble overlay area.
- Overlay updater: shows/hides bubbles, offline indicator, other-tasks badge, and tooltip text based on agent view state.
- IPC bridge: validates and forwards small messages between renderer and main process.
- Main process controller: toggles click-through, starts/stops window dragging, opens menus, and persists settings.

Key responsibilities:
- Renderer decides when clicks should reach the character and when they should pass through.
- Main process enforces click-through policy and performs window-level drag.
- Scene provides accurate screen-space hit region for complex 3D geometry.

**Section sources**
- [companion/src/renderer/app.js:106-166](file://companion/src/renderer/app.js#L106-L166)
- [companion/src/renderer/scene.js:58-75](file://companion/src/renderer/scene.js#L58-L75)
- [companion/src/preload/bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [companion/src/main/main.js:175-183](file://companion/src/main/main.js#L175-L183)
- [companion/src/main/main.js:215-244](file://companion/src/main/main.js#L215-L244)
- [companion/src/main/main.js:344-347](file://companion/src/main/main.js#L344-L347)

## Architecture Overview
The interaction flow uses a layered architecture with clear boundaries:

```mermaid
sequenceDiagram
participant U as "User"
participant R as "Renderer app.js"
participant S as "Scene scene.js"
participant B as "Preload bridge.js"
participant M as "Main main.js"
U->>R : Mouse move / down / up / contextmenu
R->>S : characterRect()
S-->>R : {left,top,right,bottom}
R->>R : isOverCharacter(x,y)
R->>B : setInteractive(hover)
B->>M : companion : interactive(on)
M->>M : setIgnoreMouseEvents(forward)
alt Drag detected
R->>B : drag('start')
B->>M : companion : drag('start')
M->>M : startDrag()
M->>M : update window position
R->>B : drag('end')
B->>M : companion : drag('end')
M->>M : endDrag()
else Click
R->>B : openMenu()
B->>M : companion : menu
M->>M : buildMenu().popup()
end
```

**Diagram sources**
- [companion/src/renderer/app.js:129-158](file://companion/src/renderer/app.js#L129-L158)
- [companion/src/renderer/scene.js:58-75](file://companion/src/renderer/scene.js#L58-L75)
- [companion/src/preload/bridge.js:14-22](file://companion/src/preload/bridge.js#L14-L22)
- [companion/src/main/main.js:175-183](file://companion/src/main/main.js#L175-L183)
- [companion/src/main/main.js:215-244](file://companion/src/main/main.js#L215-L244)
- [companion/src/main/main.js:344-347](file://companion/src/main/main.js#L344-L347)

## Detailed Component Analysis

### Pointer Event Handling
The renderer registers global listeners for mouse movement, press, release, context menu, and leaving the document. Behavior includes:
- Hover detection via hit testing.
- Click-to-open-menu when pressing and releasing over the character without moving enough to start a drag.
- Drag initiation after a small movement threshold while pressed.
- Context menu opening when hovering.

```mermaid
flowchart TD
Start(["Pointer Event"]) --> Type{"Event Type"}
Type --> |mousemove| Move["If not dragging:<br/>Check drag threshold<br/>Else update hover"]
Type --> |mousedown| Down["Record press if button=0 and hover"]
Type --> |mouseup| Up["If dragging: end drag<br/>Else if press: open menu"]
Type --> |contextmenu| Ctx["Prevent default<br/>If hover: open menu"]
Type --> |mouseleave| Leave["Clear hover unless dragging"]
Move --> MoveCheck{"Moved > threshold?"}
MoveCheck --> |Yes| DragStart["Set dragging=true<br/>Send drag('start')"]
MoveCheck --> |No| HoverUpdate["setHover(isOverCharacter)"]
Down --> Pressed["press = {screenX,screenY}"]
Up --> Dragging{"dragging?"}
Dragging --> |Yes| EndDrag["dragging=false<br/>Send drag('end')"]
Dragging --> |No| ClickOpen{"press?"}
ClickOpen --> |Yes| OpenMenu["Send openMenu()"]
ClickOpen --> |No| Done(["Done"])
Ctx --> MenuOpen["openMenu()"]
Leave --> ClearHover["setHover(false)"]
```

**Diagram sources**
- [companion/src/renderer/app.js:129-160](file://companion/src/renderer/app.js#L129-L160)

**Section sources**
- [companion/src/renderer/app.js:129-160](file://companion/src/renderer/app.js#L129-L160)

### Hit Testing System
Hit testing determines whether the pointer is over the character or its bubble overlay:
- The scene computes a screen-space rectangle from the 3D bounding box using camera projection.
- The renderer caches the rectangle and adds a padding around the body.
- If a bubble is visible, its DOM rectangle is also included in the hit region.

```mermaid
flowchart TD
A["Get cached rect"] --> B{"rect available?"}
B --> |No| C["Compute from scene.characterRect()"]
C --> D["Cache and mark fresh"]
B --> |Yes| E["Use cached rect"]
D --> F["Check x,y inside left-padding..right+padding,<br/>top-padding..bottom+padding"]
E --> F
F --> G{"Bubble visible?"}
G --> |Yes| H["Include bubble getBoundingClientRect()"]
G --> |No| I["Only body region"]
H --> J["Return true if inside either region"]
I --> J
```

**Diagram sources**
- [companion/src/renderer/app.js:108-120](file://companion/src/renderer/app.js#L108-L120)
- [companion/src/renderer/scene.js:58-75](file://companion/src/renderer/scene.js#L58-L75)

**Section sources**
- [companion/src/renderer/app.js:108-120](file://companion/src/renderer/app.js#L108-L120)
- [companion/src/renderer/scene.js:58-75](file://companion/src/renderer/scene.js#L58-L75)

### Bubble Overlay and Tooltip Display Logic
Overlay updates reflect agent state:
- Bubble content and class depend on current animation and connection status.
- Offline indicator and other-task badge toggle based on view data.
- Tooltip text composes label, task activity/message, and message when no task is active.

```mermaid
flowchart TD
S["State update received"] --> V["Extract view and anim"]
V --> BUB["Select bubble text and class"]
BUB --> SHOW{"connected != false?"}
SHOW --> |Yes| SetBubble["Show bubble with style class"]
SHOW --> |No| HideBubble["Hide bubble"]
V --> OFF["Toggle offline indicator"]
V --> OTHER["Toggle others badge"]
V --> TIP["Compose tooltip text"]
SetBubble --> Render["Apply classes and text"]
HideBubble --> Render
OFF --> Render
OTHER --> Render
TIP --> Render
```

**Diagram sources**
- [companion/src/renderer/app.js:93-104](file://companion/src/renderer/app.js#L93-L104)

**Section sources**
- [companion/src/renderer/app.js:93-104](file://companion/src/renderer/app.js#L93-L104)

### Drag and Drop Functionality
Dragging moves the entire window:
- Renderer detects drag start after a small movement threshold and sends a start signal.
- Main process records cursor offset, stops walking, and updates window position at a fixed interval.
- On drag end, main process clamps position to work area, sets resting Y, and optionally pins X.

```mermaid
sequenceDiagram
participant R as "Renderer app.js"
participant B as "Preload bridge.js"
participant M as "Main main.js"
R->>R : Detect movement > threshold
R->>B : drag('start')
B->>M : companion : drag('start')
M->>M : startDrag()<br/>record offset, stop walk
loop ~16ms
M->>M : Update window position
end
R->>B : drag('end')
B->>M : companion : drag('end')
M->>M : endDrag()<br/>clamp, restingY, optional pin
```

**Diagram sources**
- [companion/src/renderer/app.js:129-153](file://companion/src/renderer/app.js#L129-L153)
- [companion/src/preload/bridge.js:17-19](file://companion/src/preload/bridge.js#L17-L19)
- [companion/src/main/main.js:215-244](file://companion/src/main/main.js#L215-L244)

**Section sources**
- [companion/src/renderer/app.js:129-153](file://companion/src/renderer/app.js#L129-L153)
- [companion/src/main/main.js:215-244](file://companion/src/main/main.js#L215-L244)

### Click-to-Open-Menu Behavior
Clicking over the character (without dragging) opens the native menu:
- Renderer sends an IPC request to open the menu.
- Main process builds the menu template and pops it relative to the window.
- Context menu is prevented and replaced by the same menu when hovering.

```mermaid
sequenceDiagram
participant R as "Renderer app.js"
participant B as "Preload bridge.js"
participant M as "Main main.js"
R->>B : openMenu()
B->>M : companion : menu
M->>M : buildMenu()
M->>M : popup({window})
```

**Diagram sources**
- [companion/src/renderer/app.js:144-158](file://companion/src/renderer/app.js#L144-L158)
- [companion/src/preload/bridge.js:20-22](file://companion/src/preload/bridge.js#L20-L22)
- [companion/src/main/main.js:275-347](file://companion/src/main/main.js#L275-L347)

**Section sources**
- [companion/src/renderer/app.js:144-158](file://companion/src/renderer/app.js#L144-L158)
- [companion/src/main/main.js:275-347](file://companion/src/main/main.js#L275-L347)

### Interactive State Management and Click-Through
The main process controls whether clicks pass through the transparent window:
- Renderer calls setInteractive(true) when hovering and false otherwise.
- Main process toggles setIgnoreMouseEvents with forwarding enabled so mousemove still reaches the page.
- A temporary block can be applied to disable clicks for a period.

```mermaid
flowchart TD
H["Hover changes"] --> Call["renderer.bridge.setInteractive(on)"]
Call --> IPC["IPC companion:interactive(on)"]
IPC --> Check["Validate sender and type"]
Check --> Toggle["setIgnoreMouseEvents(!allowed, forward:true)"]
Toggle --> Feedback["Debug log if enabled"]
```

**Diagram sources**
- [companion/src/renderer/app.js:122-127](file://companion/src/renderer/app.js#L122-L127)
- [companion/src/preload/bridge.js:14-16](file://companion/src/preload/bridge.js#L14-L16)
- [companion/src/main/main.js:175-183](file://companion/src/main/main.js#L175-L183)
- [companion/src/main/main.js:433-436](file://companion/src/main/main.js#L433-L436)

**Section sources**
- [companion/src/renderer/app.js:122-127](file://companion/src/renderer/app.js#L122-L127)
- [companion/src/preload/bridge.js:14-16](file://companion/src/preload/bridge.js#L14-L16)
- [companion/src/main/main.js:175-183](file://companion/src/main/main.js#L175-L183)
- [companion/src/main/main.js:433-436](file://companion/src/main/main.js#L433-L436)

### Practical Examples and Extension Points

- Extending interaction patterns
  - Add a new gesture by extending the mousemove handler to detect additional thresholds or gestures before starting a drag.
  - Introduce a double-click action by adding a mousedown counter and calling a new IPC method exposed in the preload bridge.

- Adding new UI elements
  - Create a new overlay element in the renderer HTML and reference it in the overlay updater to show/hide based on view state.
  - Include the new element’s bounding rectangle in the hit test function so pointer events consider it.

- Customizing user feedback responses
  - Modify the overlay updater to change bubble text, classes, or tooltip composition for custom states.
  - Adjust the interactive toggle timing or add haptic/audio feedback in the renderer when entering/exiting hover.

- Adding new menu actions
  - Extend the menu template in the main process to include new radio items or checkboxes that call updateSettings.
  - Wire new renderer-triggered actions through the preload bridge and main IPC handlers.

[No sources needed since this section provides general guidance]

## Dependency Analysis
Interaction dependencies across layers:

```mermaid
graph LR
APP["renderer/app.js"] --> SCENE["renderer/scene.js"]
APP --> BRIDGE["preload/bridge.js"]
BRIDGE --> MAIN["main/main.js"]
MAIN --> MENU["main/main.js<br/>buildMenu/popup"]
MAIN --> DRAG["main/main.js<br/>startDrag/endDrag"]
MAIN --> INTERACTIVE["main/main.js<br/>setIgnoreMouseEvents"]
```

**Diagram sources**
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [companion/src/renderer/scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)

**Section sources**
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [companion/src/renderer/scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)

## Performance Considerations
- Frame-rate targeting reduces cost during idle or sleeping states while keeping busy animations smooth.
- Screen rectangle caching avoids expensive projection calculations every frame; cache is invalidated periodically or on resize/model change.
- Drag updates run at a fixed interval to balance responsiveness and CPU usage.
- Transparent WebGL rendering uses low-power preference and limited pixel ratio to reduce GPU load.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Clicks do not reach the character
  - Ensure hover is true and the main process has allowed interactivity.
  - Verify the temporary click-through block has expired.
- Drag does not start
  - Confirm movement exceeds the threshold while pressed.
  - Check that the renderer sends drag('start') and main receives it.
- Menu does not open
  - Validate that the renderer sends openMenu() and main builds and pops the menu.
- Tooltip or bubble not updating
  - Confirm the overlay updater runs on state updates and that view fields exist.

**Section sources**
- [companion/src/renderer/app.js:122-160](file://companion/src/renderer/app.js#L122-L160)
- [companion/src/main/main.js:175-183](file://companion/src/main/main.js#L175-L183)
- [companion/src/main/main.js:215-244](file://companion/src/main/main.js#L215-L244)
- [companion/src/main/main.js:275-347](file://companion/src/main/main.js#L275-L347)

## Conclusion
The interaction system cleanly separates concerns:
- Renderer manages pointer events, hit testing, overlays, and IPC.
- Preload bridge exposes a minimal, validated API.
- Main process enforces click-through, window dragging, and menu behavior.

This structure makes it straightforward to add gestures, UI elements, and feedback while preserving performance and security.

[No sources needed since this section summarizes without analyzing specific files]