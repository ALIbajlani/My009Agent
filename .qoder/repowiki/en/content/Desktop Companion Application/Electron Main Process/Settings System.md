# Settings System

<cite>
**Referenced Files in This Document**
- [settings.js](file://companion/src/main/settings.js)
- [main.js](file://companion/src/main/main.js)
- [movement.js](file://companion/src/main/movement.js)
- [settings.test.js](file://companion/test/settings.test.js)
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
This document explains the Settings System used by the companion application to manage configuration, validate data integrity, and persist user preferences. It focuses on:
- JSON file operations with safe write patterns
- Validation rules for all settings fields
- Persistence lifecycle (load, save, apply)
- Runtime synchronization across walker, window bounds, tray menu, and renderer updates
- Practical guidance for extending settings, migrating versions, and handling I/O errors

The system is designed so that invalid or missing configuration never breaks the character; it always falls back to safe defaults.

## Project Structure
The settings subsystem lives in the main process and integrates with UI components through IPC and direct function calls.

```mermaid
graph TB
subgraph "Main Process"
S["settings.js<br/>DEFAULTS, validateSettings,<br/>loadSettings, saveSettings"]
M["main.js<br/>updateSettings, applySettings,<br/>createWindow, createTray,<br/>startWalkLoop"]
W["movement.js<br/>Walker class"]
end
subgraph "Renderer"
R["renderer/index.html<br/>UI controls"]
end
subgraph "Filesystem"
F["userData/companion-settings.json"]
end
R --> |"IPC / updateSettings"| M
M --> S
M --> W
S --> F
M --> |"send() + refreshTray()"| R
```

**Diagram sources**
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [main.js:98-117](file://companion/src/main/main.js#L98-L117)
- [movement.js:20-77](file://companion/src/main/movement.js#L20-L77)

**Section sources**
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)

## Core Components
- DEFAULTS: Frozen object defining schema and default values for all settings fields.
- validateSettings(input): Normalizes and validates input into a clean settings object using typed helpers and allowed enumerations.
- loadSettings(file): Reads JSON from disk and validates; returns defaults if the file is missing or malformed.
- saveSettings(file, settings): Validates, writes atomically via a temporary file, then renames to the target path.
- updateSettings(patch) and applySettings(): Main-process functions that merge patches, persist them, and synchronize runtime state (walker, window, tray, renderer).

Key responsibilities:
- Type safety and range clamping for numeric fields
- Enum validation for motion modes
- Security checks for model filenames
- Safe persistence with atomic rename
- Centralized runtime synchronization

**Section sources**
- [settings.js:7-78](file://companion/src/main/settings.js#L7-L78)
- [main.js:98-117](file://companion/src/main/main.js#L98-L117)

## Architecture Overview
The settings flow spans three layers:
- Storage layer: JSON file under Electron’s userData directory
- Validation layer: normalize and clamp values before use
- Runtime layer: apply changes to Walker, BrowserWindow, Tray, and Renderer

```mermaid
sequenceDiagram
participant UI as "Renderer/UI"
participant Main as "main.js"
participant Set as "settings.js"
participant FS as "Filesystem"
participant Walk as "Walker"
participant Win as "BrowserWindow"
participant Tray as "Tray Menu"
UI->>Main : updateSettings(patch)
Main->>Set : saveSettings(settingsFile, merged)
Set->>Set : validateSettings(merged)
Set->>FS : write tmp + rename
FS-->>Set : success
Set-->>Main : clean settings
Main->>Main : applySettings()
Main->>Walk : setArea/setWidth/speed/pinned/x
Main->>Win : setBounds({x,y,width,height})
Main->>Tray : refreshTray()
Main->>UI : send() with updated view
```

**Diagram sources**
- [main.js:98-117](file://companion/src/main/main.js#L98-L117)
- [settings.js:60-75](file://companion/src/main/settings.js#L60-L75)
- [movement.js:20-77](file://companion/src/main/movement.js#L20-L77)

## Detailed Component Analysis

### Settings Schema and Defaults
The schema defines the following fields with types, ranges, and defaults:
- size: number, 0.6–2, default 1
- walkSpeed: number, 0–200, default 40
- motion: enum 'full' | 'reduced' | 'off', default 'full'
- wander: boolean, default true
- pinned: boolean, default false
- pinnedX: number or null, default null
- sleepWhenIdle: boolean, default true
- sleepAfterMinutes: number, 1–240, default 10
- visible: boolean, default true
- model: string matching a simple filename pattern ending in .glb or .gltf, default 'MySubAgent_CuteBot_Animated.glb'
- notifySuccess: boolean, default true
- sound: boolean, default true
- soundVolume: number, 0–1, default 0.5

Validation behavior:
- Numeric fields are clamped to their min/max ranges; non-numbers fall back to defaults
- Boolean fields require boolean type; otherwise fallback to defaults
- Motion mode must be one of the allowed values; otherwise fallback to default
- Model name is validated against a strict pattern and rejects path traversal or absolute paths
- pinnedX is rounded to integer when valid; otherwise becomes null

**Section sources**
- [settings.js:7-58](file://companion/src/main/settings.js#L7-L58)
- [settings.test.js:10-41](file://companion/test/settings.test.js#L10-L41)

### File I/O: loadSettings and saveSettings
- loadSettings(file):
  - Attempts to read and parse JSON synchronously
  - On any error (missing file, malformed JSON), returns defaults via validateSettings({})
- saveSettings(file, settings):
  - Validates input first
  - Ensures parent directory exists
  - Writes to a temporary file (.tmp) with pretty-printed JSON
  - Renames temp to final path for atomicity
  - Returns the cleaned settings object

Notes:
- The current implementation does not create an explicit backup copy of the previous file; it uses a temporary file plus rename for atomic writes. If you need backups, add a copy step before rename.

**Section sources**
- [settings.js:60-75](file://companion/src/main/settings.js#L60-L75)
- [settings.test.js:42-49](file://companion/test/settings.test.js#L42-L49)

### applySettings: Synchronizing Runtime State
applySettings ensures the running application reflects persisted configuration:
- Updates controller sleep behavior based on sleepWhenIdle and sleepAfterMinutes
- Computes window size from base dimensions and size scale
- Sets Walker area, width, speed, pinned state, and x position
- Applies new window bounds at the bottom of the work area
- Refreshes tray menu
- Sends updated state to the renderer (size, modelUrl, sound, soundVolume, etc.)

Integration points:
- Walker: area, width, speed, pinned, x
- BrowserWindow: bounds (x, y, width, height)
- Tray: rebuild context menu
- Renderer: push updates via IPC

**Section sources**
- [main.js:103-117](file://companion/src/main/main.js#L103-L117)
- [main.js:82-96](file://companion/src/main/main.js#L82-L96)
- [movement.js:20-77](file://companion/src/main/movement.js#L20-L77)

### updateSettings: Merge, Persist, Apply
updateSettings merges a patch into the current settings, persists via saveSettings, and immediately applies changes.

```mermaid
flowchart TD
Start(["updateSettings(patch)"]) --> Merge["Merge patch into current settings"]
Merge --> Save["saveSettings(file, merged)"]
Save --> Validate["validateSettings(merged)"]
Validate --> WriteTmp["Write JSON to .tmp"]
WriteTmp --> Rename["Rename .tmp to final file"]
Rename --> Apply["applySettings()"]
Apply --> End(["Done"])
```

**Diagram sources**
- [main.js:98-117](file://companion/src/main/main.js#L98-L117)
- [settings.js:68-75](file://companion/src/main/settings.js#L68-L75)

**Section sources**
- [main.js:98-117](file://companion/src/main/main.js#L98-L117)

### Movement Integration: Walker and Window Bounds
- Walker receives area, width, speed, pinned, and x from applySettings
- Window bounds are computed from BASE_WIDTH/HEIGHT scaled by size and positioned at restingY relative to the work area
- Display change events recompute area and reposition the window

```mermaid
classDiagram
class Walker {
+area
+width
+speed
+pinned
+dragging
+x
+step(dtMs)
+setArea(area)
+setWidth(width)
+clamp(x)
}
class MainApp {
+windowSize()
+applySettings()
+updateSettings(patch)
}
MainApp --> Walker : "configures area, width, speed, pinned, x"
```

**Diagram sources**
- [movement.js:20-77](file://companion/src/main/movement.js#L20-L77)
- [main.js:103-117](file://companion/src/main/main.js#L103-L117)

**Section sources**
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)
- [main.js:103-117](file://companion/src/main/main.js#L103-L117)

### Practical Examples

#### Extending Settings With New Options
To add a new setting:
1. Add a field to DEFAULTS with a safe default value and appropriate type/range.
2. Extend validateSettings to include the field with proper validation (use num/bool helpers or custom logic).
3. Wire up UI controls to call updateSettings with the new key.
4. Update applySettings to propagate the new setting to dependent components (e.g., Walker, window, tray, renderer).
5. Add tests covering default, out-of-range, wrong-type, and round-trip scenarios.

Example references:
- Adding a new numeric option mirrors how walkSpeed and soundVolume are handled.
- Adding a new enum option mirrors how motion is validated.

**Section sources**
- [settings.js:7-58](file://companion/src/main/settings.js#L7-L58)
- [main.js:98-117](file://companion/src/main/main.js#L98-L117)
- [settings.test.js:10-41](file://companion/test/settings.test.js#L10-L41)

#### Implementing Settings Migration
Current design has no version field or migration pipeline. To implement migration:
- Introduce a settingsVersion field in DEFAULTS and validateSettings.
- In loadSettings, detect older versions and transform fields to the current schema before validation.
- After migration, call saveSettings to persist the upgraded structure.
- Keep backward-compatible validators for legacy keys during transition periods.

Note: This is a recommended extension; the repository currently does not include version-based migration.

[No sources needed since this section proposes conceptual enhancements]

#### Handling File I/O Errors
- loadSettings catches all errors (missing file, parse errors) and returns defaults.
- saveSettings creates directories recursively and writes to a temporary file before renaming.
- For robustness, consider logging errors and retrying on transient failures, and optionally creating a backup of the previous file before overwrite.

**Section sources**
- [settings.js:60-75](file://companion/src/main/settings.js#L60-L75)
- [settings.test.js:42-49](file://companion/test/settings.test.js#L42-L49)

## Dependency Analysis
- main.js imports and uses settings.js for loading, saving, and validating settings.
- main.js composes Walker from movement.js to enforce bounds and walking behavior.
- applySettings coordinates multiple subsystems: controller, Walker, BrowserWindow, Tray, and renderer updates.

```mermaid
graph LR
A["main.js"] --> B["settings.js"]
A --> C["movement.js"]
A --> D["Electron APIs<br/>BrowserWindow, Tray, screen"]
B --> E["fs, path"]
```

**Diagram sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)

**Section sources**
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [movement.js:1-80](file://companion/src/main/movement.js#L1-L80)

## Performance Considerations
- All file operations are synchronous; keep settings updates infrequent to avoid blocking the main thread.
- applySettings performs minimal DOM-like updates by directly calling Electron APIs and sending a single update message to the renderer.
- Walker stepping is throttled via a fixed interval; ensure settings like walkSpeed remain within reasonable bounds to avoid excessive CPU usage.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Settings file missing or corrupted: loadSettings returns defaults automatically. Verify the file path under Electron’s userData directory.
- Invalid numeric values: validateSettings clamps to allowed ranges; check your inputs and defaults.
- Wrong types: booleans and numbers must match expected types; otherwise defaults are used.
- Model filename rejected: ensure the filename matches the allowed pattern and contains no path separators or traversal sequences.
- Changes not applied: ensure updateSettings is called and applySettings runs after saveSettings.

**Section sources**
- [settings.js:41-75](file://companion/src/main/settings.js#L41-L75)
- [settings.test.js:10-49](file://companion/test/settings.test.js#L10-L49)

## Conclusion
The Settings System provides a robust, defensive approach to configuration management:
- Strict validation ensures data integrity and safe defaults
- Atomic file writes protect against corruption
- Centralized applySettings keeps runtime state consistent across components
- Clear extension points make adding new options straightforward

Adopting the suggested migration strategy will future-proof the system as the schema evolves.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Settings Field Reference
- size: number, 0.6–2, default 1
- walkSpeed: number, 0–200, default 40
- motion: 'full' | 'reduced' | 'off', default 'full'
- wander: boolean, default true
- pinned: boolean, default false
- pinnedX: number or null, default null
- sleepWhenIdle: boolean, default true
- sleepAfterMinutes: number, 1–240, default 10
- visible: boolean, default true
- model: string (filename only), default 'MySubAgent_CuteBot_Animated.glb'
- notifySuccess: boolean, default true
- sound: boolean, default true
- soundVolume: number, 0–1, default 0.5

**Section sources**
- [settings.js:7-58](file://companion/src/main/settings.js#L7-L58)