# Tray Integration

<cite>
**Referenced Files in This Document**
- [main.js](file://companion/src/main/main.js)
- [icon.js](file://companion/src/main/icon.js)
- [settings.js](file://companion/src/main/settings.js)
- [state-controller.js](file://companion/src/main/state-controller.js)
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
This document explains the system tray integration for the companion application, focusing on how the tray icon is created and managed, how dynamic menu items are generated from current application state, and how real-time agent information is displayed. It covers:
- createTray: initializes the tray icon and sets up interactions
- buildMenu: generates a rich settings menu with radio buttons, checkboxes, and submenus
- statusLines: builds status lines showing connection status, current task, and other tasks
- refreshTray: updates tooltip and context menu based on window visibility and agent state
- Practical examples for extending tray functionality, adding new menu items, and handling user interactions

## Project Structure
The tray integration lives in the Electron main process and coordinates with the renderer via IPC. Key files:
- companion/src/main/main.js: tray creation, menu building, status lines, refresh logic, and lifecycle hooks
- companion/src/main/icon.js: programmatic generation of the tray icon PNG
- companion/src/main/settings.js: validated settings that drive menu options and behavior
- companion/src/main/state-controller.js: transforms agent events into a view used by status lines and UI

```mermaid
graph TB
A["main.js<br/>createTray / buildMenu / statusLines / refreshTray"] --> B["icon.js<br/>iconPng()"]
A --> C["settings.js<br/>validateSettings / loadSettings / saveSettings"]
A --> D["state-controller.js<br/>CompanionStateController.view()"]
A --> E["Electron Tray API"]
A --> F["Electron Menu API"]
A --> G["Renderer (IPC)"]
```

**Diagram sources**
- [main.js:365-369](file://companion/src/main/main.js#L365-L369)
- [icon.js:37-68](file://companion/src/main/icon.js#L37-L68)
- [settings.js:41-75](file://companion/src/main/settings.js#L41-L75)
- [state-controller.js:175-210](file://companion/src/main/state-controller.js#L175-L210)

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [icon.js:1-71](file://companion/src/main/icon.js#L1-L71)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)

## Core Components
- createTray: Creates the tray icon using a programmatically generated PNG and wires double-click to show/hide the window. It then calls refreshTray to set the initial context menu.
- buildMenu: Builds a full settings menu with status lines, toggles, radio groups for size/speed/motion/model, and checkboxes for features like wander mode and notifications.
- statusLines: Returns an array of non-interactive status entries including agent label, current task, other tasks count, and connection status.
- refreshTray: Updates the tray tooltip and context menu to reflect window visibility and agent connection status. It also exposes quick actions like show/hide and exit.

Key responsibilities:
- Status display: Real-time agent info via lastView and statusLines
- Dynamic menus: Radio buttons and checkboxes bound to settings
- Window-tray sync: Show/hide actions and enabled states based on win.isVisible()
- Settings persistence: updateSettings writes validated settings and triggers applySettings which refreshes both tray and renderer

**Section sources**
- [main.js:260-369](file://companion/src/main/main.js#L260-L369)
- [main.js:98-117](file://companion/src/main/main.js#L98-L117)
- [main.js:373-384](file://companion/src/main/main.js#L373-L384)

## Architecture Overview
The tray integrates with the main process lifecycle and the agent state controller. When the app starts, it loads settings, creates the window, creates the tray, applies settings, and starts the walking loop. Agent events flow through the state controller, which emits a view object used by statusLines and send(). Any change to settings or agent state triggers refreshTray to keep the tray consistent.

```mermaid
sequenceDiagram
participant App as "Electron App"
participant Main as "main.js"
participant Tray as "Electron Tray"
participant State as "CompanionStateController"
participant Settings as "settings.js"
App->>Main : whenReady()
Main->>Settings : loadSettings()
Main->>Main : createWindow()
Main->>Main : createTray()
Main->>Tray : new Tray(iconPng(32))
Main->>Main : refreshTray()
Main->>Main : applySettings()
Main->>State : startAgent()
State-->>Main : onChange(view)
Main->>Main : refreshTray()
Main->>Main : send()
```

**Diagram sources**
- [main.js:464-478](file://companion/src/main/main.js#L464-L478)
- [main.js:365-369](file://companion/src/main/main.js#L365-L369)
- [main.js:373-384](file://companion/src/main/main.js#L373-L384)
- [settings.js:60-75](file://companion/src/main/settings.js#L60-L75)
- [state-controller.js:46-59](file://companion/src/main/state-controller.js#L46-L59)

## Detailed Component Analysis

### createTray
Purpose:
- Initialize the tray icon using a generated PNG buffer
- Attach a double-click handler to toggle window visibility
- Build the initial context menu via refreshTray

Behavior:
- Uses nativeImage.createFromBuffer(iconPng(32)) to avoid external assets
- On double-click, hides the window if visible, otherwise shows it
- Calls refreshTray to populate the context menu immediately

Practical example:
- To add a custom action on tray click, attach another event listener to tray and call your handler before or after existing logic.

**Section sources**
- [main.js:365-369](file://companion/src/main/main.js#L365-L369)
- [icon.js:37-68](file://companion/src/main/icon.js#L37-L68)

### buildMenu
Purpose:
- Generate a comprehensive settings menu with dynamic labels and selections based on current settings

Structure:
- Status lines at the top
- Separator and quick actions (open control panel)
- Toggles:
  - Wander mode (checkbox-like toggle)
  - Pause/resume character
  - Pin/unpin position
- Submenu “الإعدادات” (Settings) containing:
  - Size: radio buttons for small/medium/large
  - Walk speed: radio buttons for slow/normal/fast
  - Motion: radio buttons for full/reduced/off
  - Character model: radio buttons per available model plus open folder action
  - Checkboxes: sleep when idle, notify on success, sound effects
  - Sound volume: radio buttons for quiet/medium/high

Implementation details:
- Uses a helper radio(label, checked, click) to construct radio entries
- Each radio’s checked flag reflects current settings.size, settings.walkSpeed, settings.motion, or settings.model
- Click handlers call updateSettings(patch) to persist changes and trigger applySettings

Practical example:
- To add a new setting category, append a submenu entry with its own radio group or checkbox and ensure updateSettings includes the new field.

**Section sources**
- [main.js:271-342](file://companion/src/main/main.js#L271-L342)
- [settings.js:7-21](file://companion/src/main/settings.js#L7-L21)

### statusLines
Purpose:
- Provide read-only status lines reflecting the current agent state

Data source:
- lastView from CompanionStateController.view(), which includes:
  - label: human-readable state label
  - connected: boolean indicating agent connection
  - task: primary task info (id, state, activity, message)
  - otherTasks: number of additional tasks

Output:
- Always shows agent label line
- Shows current task line if present; otherwise a fallback message
- Optionally shows other tasks count
- Shows connection status line

Practical example:
- To include additional diagnostics, extend the returned array with extra entries derived from lastView fields.

**Section sources**
- [main.js:260-269](file://companion/src/main/main.js#L260-L269)
- [state-controller.js:175-210](file://companion/src/main/state-controller.js#L175-L210)

### refreshTray
Purpose:
- Keep the tray tooltip and context menu synchronized with window visibility and agent connection status

Behavior:
- Sets tooltip to include agent label
- Rebuilds context menu with:
  - Status lines
  - Show/hide actions enabled/disabled based on win.isVisible()
  - Temporary disable click-through option
  - Open control panel
  - Exit

Relationship with window visibility and agent connection:
- Show/hide menu items enable/disable depending on whether the window exists and is visible
- Connection status affects status lines and tooltip content via lastView.connected

Practical example:
- To add a new tray action, insert a new menu item in the template passed to Menu.buildFromTemplate inside refreshTray.

**Section sources**
- [main.js:349-363](file://companion/src/main/main.js#L349-L363)
- [main.js:373-384](file://companion/src/main/main.js#L373-L384)

### Settings and Radio Buttons
Radio buttons for size, speed, motion, and model are constructed using the radio helper. They reflect current settings and update them on click. The settings module validates and persists values, ensuring safe ranges and types.

Key points:
- Size: 0.8, 1, 1.4
- Walk speed: 20, 40, 80
- Motion: full, reduced, off
- Model: list from availableModels()
- Checkboxes: sleepWhenIdle, notifySuccess, sound
- Sound volume: 0.25, 0.5, 1

Practical example:
- To add a new radio group, define a new settings field, add validation in validateSettings, and include a submenu with radio entries in buildMenu.

**Section sources**
- [main.js:290-332](file://companion/src/main/main.js#L290-L332)
- [settings.js:7-21](file://companion/src/main/settings.js#L7-L21)
- [settings.js:41-58](file://companion/src/main/settings.js#L41-L58)

### Flowchart: Refreshing Tray State
```mermaid
flowchart TD
Start(["Trigger: settings change or agent state"]) --> CheckTray{"Tray exists?"}
CheckTray --> |No| End(["Exit"])
CheckTray --> |Yes| UpdateTooltip["Update tooltip with agent label"]
UpdateTooltip --> BuildMenu["Build context menu template"]
BuildMenu --> AddStatus["Add status lines"]
AddStatus --> AddActions["Add show/hide, click-through, open panel, exit"]
AddActions --> SetEnabled["Enable/disable actions based on window visibility"]
SetEnabled --> Apply["Set context menu on tray"]
Apply --> End
```

**Diagram sources**
- [main.js:349-363](file://companion/src/main/main.js#L349-L363)
- [main.js:260-269](file://companion/src/main/main.js#L260-L269)

## Dependency Analysis
- main.js depends on:
  - icon.js for generating the tray icon PNG
  - settings.js for loading, validating, and saving settings
  - state-controller.js for transforming agent events into a view
  - Electron APIs: Tray, Menu, shell, nativeImage, Notification, BrowserWindow, screen
- settings.js provides validated defaults and persistence helpers
- state-controller.js computes the current view used by statusLines and send()

```mermaid
graph LR
Main["main.js"] --> Icon["icon.js"]
Main --> Settings["settings.js"]
Main --> StateCtrl["state-controller.js"]
Main --> Electron["Electron APIs"]
Settings --> FS["fs/path"]
StateCtrl --> Events["shared/events"]
```

**Diagram sources**
- [main.js:1-19](file://companion/src/main/main.js#L1-L19)
- [settings.js:1-7](file://companion/src/main/settings.js#L1-L7)
- [state-controller.js:1-10](file://companion/src/main/state-controller.js#L1-L10)

**Section sources**
- [main.js:1-19](file://companion/src/main/main.js#L1-L19)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)

## Performance Considerations
- Avoid rebuilding large menus unnecessarily; refreshTray is called on meaningful changes (settings, agent state).
- Use Menu.buildFromTemplate efficiently by keeping static parts minimal and computed parts concise.
- Debounce frequent updates if you add high-frequency events; currently, state changes are deduplicated by the state controller.
- Generating the tray icon is done once at startup; avoid regenerating it frequently.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Tray menu not updating:
  - Ensure refreshTray is called after any state or settings change. It is invoked from applySettings and onView.
- Show/hide actions disabled unexpectedly:
  - These depend on win and win.isVisible(); verify the window exists and visibility state.
- Status lines not reflecting connection:
  - lastView.connected comes from the state controller; confirm setConnection is called on connection changes.
- Settings not persisting:
  - updateSettings uses saveSettings; check file permissions and path resolution for userData.

**Section sources**
- [main.js:98-117](file://companion/src/main/main.js#L98-L117)
- [main.js:349-363](file://companion/src/main/main.js#L349-L363)
- [main.js:373-384](file://companion/src/main/main.js#L373-L384)
- [settings.js:60-75](file://companion/src/main/settings.js#L60-L75)

## Conclusion
The tray integration provides a compact, always-available interface to monitor agent status and adjust companion behavior. createTray initializes the tray, buildMenu constructs a rich settings menu with radio buttons and checkboxes, statusLines displays real-time agent information, and refreshTray keeps the tray synchronized with window visibility and agent connection. Extending the tray is straightforward: add new menu items, bind them to updateSettings, and ensure refreshTray reflects the updated state.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Practical Examples

- Adding a new menu item:
  - Insert a new entry in the template passed to Menu.buildFromTemplate within buildMenu or refreshTray.
  - For settings-driven items, use updateSettings(patch) in the click handler.

- Handling user interactions:
  - For toggles, flip a boolean in settings and call updateSettings.
  - For radio groups, pass the selected value to updateSettings.

- Extending status lines:
  - Extend statusLines to include additional fields from lastView, such as amplitude or paused state.

- Managing window visibility:
  - Use show and hide functions; they update settings.visible and call send to notify the renderer.

**Section sources**
- [main.js:275-342](file://companion/src/main/main.js#L275-L342)
- [main.js:349-363](file://companion/src/main/main.js#L349-L363)
- [main.js:248-258](file://companion/src/main/main.js#L248-L258)
- [main.js:260-269](file://companion/src/main/main.js#L260-L269)