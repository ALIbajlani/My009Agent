# Window Management

<cite>
**Referenced Files in This Document**
- [main.js](file://companion/src/main/main.js)
- [movement.js](file://companion/src/main/movement.js)
- [settings.js](file://companion/src/main/settings.js)
- [bridge.js](file://companion/src/preload/bridge.js)
- [app.js](file://companion/src/renderer/app.js)
- [scene.js](file://companion/src/renderer/scene.js)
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
This document explains the Window Management system for the desktop companion application. It focuses on how BrowserWindow instances are created, configured, and managed throughout their lifecycle. The system creates transparent, frameless windows with click-through behavior, supports multi-monitor setups, and handles display metrics changes. It also documents window properties such as always-on-top positioning, taskbar integration, and security configurations like contextIsolation and nodeIntegration. Practical examples show how to customize appearance, extend behaviors, and handle events. Finally, it clarifies the relationship between window state and character visibility, including show/hide operations and inactive window management.

## Project Structure
The window management spans the main process (window creation, settings, movement), preload bridge (IPC API exposed to renderer), and renderer (character rendering and pointer handling).

```mermaid
graph TB
subgraph "Main Process"
M["main.js"]
S["settings.js"]
W["movement.js"]
end
subgraph "Preload"
P["bridge.js"]
end
subgraph "Renderer"
RApp["renderer/app.js"]
Scene["renderer/scene.js"]
end
M --> S
M --> W
M --> P
P --> RApp
RApp --> Scene
```

**Diagram sources**
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [app.js:1-127](file://companion/src/renderer/app.js#L1-L127)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [app.js:1-127](file://companion/src/renderer/app.js#L1-L127)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)

## Core Components
- createWindow: Creates a transparent, frameless BrowserWindow with security options, sets initial position using restingY, and configures click-through behavior.
- Movement utilities: taskbarEdge and restingY compute where the window should sit relative to the work area; Walker manages horizontal movement within bounds.
- Settings: Validates and persists user preferences that affect window size, motion, and visibility.
- Preload bridge: Exposes a minimal IPC API to the renderer for interactivity, drag control, menu access, and readiness signaling.
- Renderer app: Decides when clicks should be allowed based on hover over the character and coordinates with the main process via the bridge.

Key responsibilities:
- Window creation and configuration
- Multi-monitor support and display metrics handling
- Click-through and interactive mode toggling
- Positioning and sizing based on settings and work area
- Show/hide and inactive window management
- Security hardening via webPreferences

**Section sources**
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [app.js:1-127](file://companion/src/renderer/app.js#L1-L127)

## Architecture Overview
The window management architecture integrates Electron’s main process capabilities with a secure renderer through a constrained preload bridge. The main process owns all system-level interactions (window, tray, screen metrics), while the renderer only renders what it is told and sends validated messages back.

```mermaid
sequenceDiagram
participant App as "Electron App"
participant Main as "main.js"
participant Win as "BrowserWindow"
participant Bridge as "preload/bridge.js"
participant Renderer as "renderer/app.js"
App->>Main : app.whenReady()
Main->>Main : loadSettings(), startAgent()
Main->>Win : new BrowserWindow({transparent, frame : false,...})
Main->>Win : setAlwaysOnTop(true, 'screen-saver')
Main->>Win : setIgnoreMouseEvents(!allowed, {forward : true})
Main->>Win : loadFile(renderer/index.html)
Win-->>Main : ready-to-show
Main->>Win : showInactive() if visible
Main->>Bridge : expose onUpdate, setInteractive, drag, openMenu, ready
Bridge-->>Renderer : companion API
Renderer->>Bridge : setInteractive(hover)
Bridge->>Main : IPC companion : interactive
Main->>Win : setIgnoreMouseEvents(...)
```

**Diagram sources**
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [app.js:1-127](file://companion/src/renderer/app.js#L1-L127)

## Detailed Component Analysis

### createWindow: Transparent, Frameless Windows with Click-Through
- Creates a BrowserWindow with:
  - transparent: true and backgroundColor '#00000000' for full transparency
  - frame: false, resizable: false, minimizable/maximizable/fullscreenable disabled
  - skipTaskbar: true to hide from taskbar
  - alwaysOnTop: true and setAlwaysOnTop('screen-saver') for highest z-order
  - hasShadow: false for clean look
  - show: false initially; shown later via showInactive()
  - webPreferences:
    - preload: bridge.js
    - contextIsolation: true
    - nodeIntegration: false
    - sandbox: true
    - spellcheck: false
- Sets up security:
  - Denies new window opens
  - Prevents navigation
  - Logs console messages from page
- Initializes click-through:
  - setIgnoreMouseEvents(!allowed, { forward: true })
  - Allows renderer to request clicks only when pointer is over the character

Practical example: To customize window appearance, adjust webPreferences and visual flags in createWindow. For example, enabling shadows or changing title requires modifying the BrowserWindow options object.

**Section sources**
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)

### Window Properties: Always-On-Top, Taskbar Integration, Security
- Always-on-top:
  - alwaysOnTop: true
  - setAlwaysOnTop(true, 'screen-saver') ensures topmost layer
- Taskbar integration:
  - skipTaskbar: true hides the window from the taskbar
- Security:
  - contextIsolation: true isolates renderer context
  - nodeIntegration: false prevents direct Node access
  - sandbox: true restricts renderer privileges
  - setWindowOpenHandler denies popups
  - will-navigate prevented
  - Console messages logged for debugging

Practical example: To allow external links or additional features, modify webPreferences and handlers accordingly, but keep security constraints in mind.

**Section sources**
- [main.js:121-173](file://companion/src/main/main.js#L121-L173)

### Window Sizing Based on Settings
- Base dimensions are defined and scaled by settings.size:
  - width = round(BASE_WIDTH * settings.size)
  - height = round(BASE_HEIGHT * settings.size)
- applySettings updates walker area/width and applies bounds to the window using restingY for vertical alignment.

Practical example: Changing size via menu triggers updateSettings which recalculates windowSize and repositions the window at the bottom edge of the current display.

**Section sources**
- [main.js:55-57](file://companion/src/main/main.js#L55-L57)
- [main.js:103-117](file://companion/src/main/main.js#L103-L117)
- [settings.js:7-21](file://companion/src/main/settings.js#L7-L21)

### Position Calculation Using restingY and Multi-Monitor Support
- restingY computes y so the window sits at the bottom edge of the work area:
  - y = work.y + work.height - windowHeight
- Multi-monitor:
  - currentDisplay uses screen.getDisplayMatching(win.getBounds()) to find the active monitor
  - Display change handlers update walker area and reposition the window
  - Displays added/removed trigger recalculation

Practical example: When moving the window across monitors, the system automatically adjusts position to remain anchored at the bottom edge of the target display.

**Section sources**
- [movement.js:14-18](file://companion/src/main/movement.js#L14-L18)
- [main.js:59-61](file://companion/src/main/main.js#L59-L61)
- [main.js:207-213](file://companion/src/main/main.js#L207-L213)
- [main.js:473-475](file://companion/src/main/main.js#L473-L475)

### Responsive Behavior When Displays Change
- Listens to display-metrics-changed, display-added, display-removed
- Updates walker area and repositions window using restingY
- Ensures the window remains within the work area bounds

Practical example: If a secondary monitor is disconnected, the window snaps to the primary display’s work area bottom edge.

**Section sources**
- [main.js:207-213](file://companion/src/main/main.js#L207-L213)
- [main.js:473-475](file://companion/src/main/main.js#L473-L475)

### Click-Through and Interactive Mode
- Default state is non-interactive (click-through enabled)
- Renderer requests interactive mode when pointer hovers over the character
- IPC message companion:interactive toggles setIgnoreMouseEvents with forward: true
- A temporary disable can be set via menu to prevent clicks for a period

Practical example: To extend click behavior, add more conditions in setInteractive or adjust the time-based block in the menu handler.

**Section sources**
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)
- [bridge.js:13-16](file://companion/src/preload/bridge.js#L13-L16)
- [app.js:122-127](file://companion/src/renderer/app.js#L122-L127)

### Show/Hide and Inactive Window Management
- show calls win.showInactive() to bring the window forward without stealing focus
- hide calls win.hide()
- Visibility state is persisted in settings.visible
- On ready-to-show, if visible, the window is shown inactive

Practical example: Use showInactive to maintain user workflow while displaying the companion overlay.

**Section sources**
- [main.js:248-258](file://companion/src/main/main.js#L248-L258)
- [main.js:167-171](file://companion/src/main/main.js#L167-L171)

### Relationship Between Window State and Character Visibility
- The renderer maintains a state.visible flag controlling animation loop
- When visible is false, drawing is paused to save resources
- The main process sends visible status along with other view data
- Hover detection determines whether clicks should reach the character

Practical example: To implement custom visibility logic, listen to the companion:update event and toggle renderer animation accordingly.

**Section sources**
- [app.js:28-31](file://companion/src/renderer/app.js#L28-L31)
- [app.js:89-91](file://companion/src/renderer/app.js#L89-L91)
- [main.js:82-96](file://companion/src/main/main.js#L82-L96)

### Movement and Dragging Integration
- Walker class manages horizontal movement within work area bounds
- Walking loop updates position using restingY and clamps x within minX/maxX
- Dragging temporarily disables walking and updates position on cursor movement
- On drag end, the window lands at the bottom edge of the dropped display

Practical example: To customize walking behavior, adjust Walker speed, wander, and pause logic.

**Section sources**
- [movement.js:20-79](file://companion/src/main/movement.js#L20-L79)
- [main.js:187-205](file://companion/src/main/main.js#L187-L205)
- [main.js:217-244](file://companion/src/main/main.js#L217-L244)

### IPC Bridge and Renderer Coordination
- Preload exposes a minimal API: onUpdate, setInteractive, drag, openMenu, ready, reportModelError
- Renderer uses this API to receive state updates and send validated messages
- Main validates sender and message types before acting

Practical example: To add new commands, extend the bridge API and add corresponding ipcMain handlers with validation.

**Section sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:429-455](file://companion/src/main/main.js#L429-L455)

## Dependency Analysis
The window management depends on several modules and Electron APIs:

```mermaid
graph LR
Main["main.js"] --> Settings["settings.js"]
Main --> Movement["movement.js"]
Main --> Bridge["preload/bridge.js"]
Bridge --> RendererApp["renderer/app.js"]
RendererApp --> Scene["renderer/scene.js"]
Main --> ScreenAPI["Electron screen"]
Main --> BrowserWindowAPI["Electron BrowserWindow"]
```

**Diagram sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [app.js:1-127](file://companion/src/renderer/app.js#L1-L127)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [app.js:1-127](file://companion/src/renderer/app.js#L1-L127)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)

## Performance Considerations
- Transparency and WebGL rendering:
  - Transparent backgrounds and alpha blending increase GPU usage
  - scene.js uses low-power preference and pixel ratio capping
- Animation loop:
  - Renderer pauses drawing when not visible to reduce CPU/GPU load
- Walk loop:
  - Interval-based updates throttle movement and avoid unnecessary redraws
- IPC:
  - Minimal messages and strict validation reduce overhead and improve security

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Window not appearing:
  - Ensure ready-to-show triggers showInactive when visible is true
  - Check settings.visible and applySettings flow
- Click-through not working:
  - Verify setIgnoreMouseEvents is called with correct allowed state
  - Confirm renderer sends setInteractive(true) on hover
- Multi-monitor misalignment:
  - Ensure display change handlers update walker area and reposition using restingY
- Security errors:
  - Keep contextIsolation true and nodeIntegration false
  - Validate all IPC messages and restrict actions

**Section sources**
- [main.js:167-173](file://companion/src/main/main.js#L167-L173)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)
- [main.js:207-213](file://companion/src/main/main.js#L207-L213)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)

## Conclusion
The Window Management system provides a robust foundation for creating transparent, frameless overlays with advanced interaction and security controls. It handles multi-monitor environments, responsive positioning, and lifecycle events effectively. By leveraging settings, movement utilities, and a secure preload bridge, the system balances usability with safety. Extending functionality involves careful modification of createWindow options, IPC handlers, and renderer coordination while maintaining performance and security best practices.

[No sources needed since this section summarizes without analyzing specific files]