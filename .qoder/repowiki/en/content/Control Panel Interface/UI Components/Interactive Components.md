# Interactive Components

<cite>
**Referenced Files in This Document**
- [index.html](file://.agent/ui/index.html)
- [panel.css](file://.agent/ui/panel.css)
- [dashboard.html](file://.agent/ui/dashboard.html)
- [server.js](file://.agent/ui/server.js)
- [app.js](file://companion/src/renderer/app.js)
- [sounds.js](file://companion/src/renderer/sounds.js)
- [main.js](file://companion/src/main/main.js)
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
This document explains the interactive UI components used across the project: buttons, forms, modals, and data tables. It covers JavaScript event handling, form validation, modal management, and table filtering. It also documents component composition patterns, reusable function libraries, state management approaches, accessibility features (keyboard navigation, screen reader support, focus management), and examples for creating custom interactive elements with visual feedback.

## Project Structure
The interactive UI spans two main areas:
- Control Panel UI: server-rendered HTML pages with embedded scripts and shared CSS for buttons, forms, tables, and toasts.
- Companion Renderer: an Electron renderer that renders a 3D character overlay with bubble status, tooltip, and pointer interactions.

```mermaid
graph TB
subgraph "Control Panel"
A["index.html<br/>Views, forms, events"]
B["panel.css<br/>Buttons, inputs, tables, focus"]
C["server.js<br/>Validation helpers"]
end
subgraph "Dashboard"
D["dashboard.html<br/>Filters, dialog, live updates"]
end
subgraph "Companion Renderer"
E["app.js<br/>Pointer, drag, menu, overlays"]
F["sounds.js<br/>State tones"]
G["main.js<br/>Electron bridge, click-through"]
end
A --> B
A --> C
D --> B
E --> F
E --> G
```

**Diagram sources**
- [index.html:1-200](file://.agent/ui/index.html#L1-L200)
- [panel.css:193-233](file://.agent/ui/panel.css#L193-L233)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [dashboard.html:1-67](file://.agent/ui/dashboard.html#L1-L67)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [sounds.js:1-108](file://companion/src/renderer/sounds.js#L1-L108)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)

**Section sources**
- [index.html:1-200](file://.agent/ui/index.html#L1-L200)
- [panel.css:193-233](file://.agent/ui/panel.css#L193-L233)
- [dashboard.html:1-67](file://.agent/ui/dashboard.html#L1-L67)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [sounds.js:1-108](file://companion/src/renderer/sounds.js#L1-L108)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)

## Core Components
- Buttons: Shared styles define default, primary, danger, ghost, and small variants with hover and disabled states. Focus ring is provided via :focus-visible.
- Forms: Field wrappers, labels, inputs, selects, textareas, checkboxes, and inline forms are styled consistently. Validation errors surface as toast notifications.
- Modals: Native <dialog> element is used for detail views; keyboard Escape closes it; focus is managed by the browser’s native behavior.
- Data Tables: Styled tables with rows, headers, and selection highlighting. Filtering is implemented via button groups and client-side rendering.
- Toasts: Non-blocking notifications for success and error feedback.
- Companion Overlays: Bubble status, tooltip, and badges communicate agent state; pointer interactions toggle interactivity at the OS level.

**Section sources**
- [panel.css:193-233](file://.agent/ui/panel.css#L193-L233)
- [panel.css:264-270](file://.agent/ui/panel.css#L264-L270)
- [panel.css:279-287](file://.agent/ui/panel.css#L279-L287)
- [dashboard.html:20-21](file://.agent/ui/dashboard.html#L20-L21)
- [dashboard.html:47-63](file://.agent/ui/dashboard.html#L47-L63)
- [index.html:74-106](file://.agent/ui/index.html#L74-L106)
- [app.js:93-104](file://companion/src/renderer/app.js#L93-L104)
- [app.js:122-158](file://companion/src/renderer/app.js#L122-L158)

## Architecture Overview
The control panel uses a simple request/response pattern:
- Client functions wrap fetch calls and update local state S.
- change() centralizes mutation flow: call API, adopt returned state, show toast, re-render.
- Server validates input and returns structured errors or updated state.

The companion renderer coordinates with the main process through a bridge:
- Pointer events compute hit-testing over the character and bubble.
- Hover toggles OS-level click-through via setInteractive().
- Drag starts/stops are forwarded to the main process.
- State updates drive animation frame scheduling and overlay rendering.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "index.html"
participant API as "server.js"
participant Render as "Panel render()"
User->>Panel : Click button (data-act)
Panel->>API : change(method, url, body)
API-->>Panel : {state, message}
Panel->>Panel : toast(message)
Panel->>Render : render()
```

**Diagram sources**
- [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- [index.html:569-579](file://.agent/ui/index.html#L569-L579)
- [server.js:301-327](file://.agent/ui/server.js#L301-L327)

**Section sources**
- [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- [index.html:569-579](file://.agent/ui/index.html#L569-L579)
- [server.js:301-327](file://.agent/ui/server.js#L301-L327)

## Detailed Component Analysis

### Buttons
- Variants: default, primary, danger, ghost, small.
- States: hover, disabled, focus-visible ring.
- Composition: Used across nav, toolbars, cards, and inline forms.

```mermaid
flowchart TD
Start(["Button Interaction"]) --> Hover{"Hover?"}
Hover --> |Yes| Highlight["Apply hover background"]
Hover --> |No| Idle["Default style"]
Start --> Focus{"Focus?"}
Focus --> |Yes| Ring["Show focus ring"]
Focus --> |No| NoRing["No ring"]
Start --> Disabled{"Disabled?"}
Disabled --> |Yes| Inactive["Opacity reduced, no pointer events"]
Disabled --> |No| Active["Clickable"]
```

**Diagram sources**
- [panel.css:193-216](file://.agent/ui/panel.css#L193-L216)

**Section sources**
- [panel.css:193-216](file://.agent/ui/panel.css#L193-L216)

### Forms and Validation
- Fields: label + input/select/textarea wrapped in .field.
- Inline forms: .inline-form container for grouped controls.
- Validation:
  - Client-side: required fields checked before submission; empty messages shown via toast.
  - Server-side: cleanHook() enforces allowed values, lengths, single-line constraints, and timeout ranges. Errors return HTTP 400 with messages.

```mermaid
flowchart TD
Enter(["User submits form"]) --> ValidateClient["Client checks required fields"]
ValidateClient --> Valid{"Valid?"}
Valid --> |No| ToastErr["toast('error')"]
Valid --> |Yes| Send["change(method, url, body)"]
Send --> ServerClean["Server cleanHook(input)"]
ServerClean --> CleanOK{"Input valid?"}
CleanOK --> |No| Err400["HTTP 400 with reason"]
CleanOK --> |Yes| Persist["Append decision / write file"]
Persist --> Success["Return state + doneMessage"]
Success --> ToastOk["toast('ok')"]
Success --> ReRender["render()"]
```

**Diagram sources**
- [index.html:119-144](file://.agent/ui/index.html#L119-L144)
- [index.html:715-724](file://.agent/ui/index.html#L715-L724)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [server.js:301-327](file://.agent/ui/server.js#L301-L327)

**Section sources**
- [index.html:119-144](file://.agent/ui/index.html#L119-L144)
- [index.html:715-724](file://.agent/ui/index.html#L715-L724)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [server.js:301-327](file://.agent/ui/server.js#L301-L327)

### Modals
- Implementation: Native <dialog> with aria-labelledby and close button.
- Behavior: showModal()/close() used when available; fallback to open attribute.
- Accessibility: Keyboard Escape closes; focus trapped by browser.

```mermaid
sequenceDiagram
participant User as "User"
participant Dialog as "<dialog>"
participant Script as "dashboard.html script"
User->>Script : Click detail link
Script->>Dialog : showModal()
Note over Dialog : Focus moves into dialog
User->>Dialog : Press Escape
Dialog-->>Script : Close event
Script->>Dialog : close()
```

**Diagram sources**
- [dashboard.html:20-21](file://.agent/ui/dashboard.html#L20-L21)
- [dashboard.html:47-63](file://.agent/ui/dashboard.html#L47-L63)

**Section sources**
- [dashboard.html:20-21](file://.agent/ui/dashboard.html#L20-L21)
- [dashboard.html:47-63](file://.agent/ui/dashboard.html#L47-L63)

### Data Tables and Filtering
- Styling: Header row, alternating hover, selected row highlight.
- Filtering: Button group sets filter state; list is re-rendered based on current filter.
- Sorting: Not implemented in the provided files; can be added by sorting arrays before rendering.

```mermaid
flowchart TD
Load(["Load requests"]) --> FilterBtn["User clicks filter button"]
FilterBtn --> SetFilter["Update filter variable"]
SetFilter --> RenderList["Render filtered list"]
RenderList --> UpdateCount["Update count badge"]
```

**Diagram sources**
- [dashboard.html:18](file://.agent/ui/dashboard.html#L18)
- [dashboard.html:37-41](file://.agent/ui/dashboard.html#L37-L41)
- [dashboard.html:61](file://.agent/ui/dashboard.html#L61)

**Section sources**
- [panel.css:264-270](file://.agent/ui/panel.css#L264-L270)
- [dashboard.html:18](file://.agent/ui/dashboard.html#L18)
- [dashboard.html:37-41](file://.agent/ui/dashboard.html#L37-L41)
- [dashboard.html:61](file://.agent/ui/dashboard.html#L61)

### Companion Overlay Interactions
- Pointer handling: mousemove/mousedown/mouseup/contextmenu manage hover, drag start/end, and menu open.
- Hit testing: Computes bounding box around character and bubble; toggles tooltip visibility.
- OS integration: setInteractive() enables/disables click-through at the window level.
- Visual feedback: Bubble shows state icons; tooltip shows task/message; badges show offline/other tasks.

```mermaid
sequenceDiagram
participant User as "User"
participant Page as "app.js"
participant Bridge as "main.js"
User->>Page : mousemove
Page->>Page : isOverCharacter(x,y)
Page->>Bridge : setInteractive(hover)
User->>Page : mousedown
Page->>Page : press = {x,y}
User->>Page : mouseup
alt dragging
Page->>Bridge : drag('end')
else click
Page->>Bridge : openMenu()
end
```

**Diagram sources**
- [app.js:122-158](file://companion/src/renderer/app.js#L122-L158)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)

**Section sources**
- [app.js:93-104](file://companion/src/renderer/app.js#L93-L104)
- [app.js:122-158](file://companion/src/renderer/app.js#L122-L158)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)

### Sound Feedback for State Changes
- Tones per state: IDLE, WALK, THINKING, WORKING, TYPING, WAITING, SUCCESS, ERROR, NEEDS_INPUT, SLEEPING.
- Playback: Web Audio oscillator sequences; respects enabled flag and volume.
- Integration: app.js configures and plays tones on state changes.

```mermaid
classDiagram
class SoundPlayer {
+configure(enabled, volume)
+play(state)
-ctx
-enabled
-volume
-last
}
class Tones {
+IDLE
+WALK
+THINKING
+WORKING
+TYPING
+WAITING
+SUCCESS
+ERROR
+NEEDS_INPUT
+SLEEPING
}
SoundPlayer --> Tones : "notesFor(state)"
```

**Diagram sources**
- [sounds.js:1-108](file://companion/src/renderer/sounds.js#L1-L108)
- [app.js:170-182](file://companion/src/renderer/app.js#L170-L182)

**Section sources**
- [sounds.js:1-108](file://companion/src/renderer/sounds.js#L1-L108)
- [app.js:170-182](file://companion/src/renderer/app.js#L170-L182)

## Dependency Analysis
- Control Panel:
  - index.html depends on panel.css for styling and server.js for validation.
  - change() encapsulates API calls and triggers toast + render.
- Dashboard:
  - dashboard.html depends on panel.css for consistent UI tokens and uses native dialog for modals.
  - Event delegation handles refresh, filters, and detail dialog.
- Companion:
  - app.js depends on scene/character/animator modules (not analyzed here) and communicates with main.js via bridge.
  - sounds.js provides pure tone definitions and playback utilities.

```mermaid
graph LR
Index["index.html"] --> PanelCSS["panel.css"]
Index --> Server["server.js"]
Dash["dashboard.html"] --> PanelCSS
AppJS["app.js"] --> Sounds["sounds.js"]
AppJS --> MainJS["main.js"]
```

**Diagram sources**
- [index.html:1-200](file://.agent/ui/index.html#L1-L200)
- [panel.css:1-200](file://.agent/ui/panel.css#L1-L200)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [dashboard.html:1-67](file://.agent/ui/dashboard.html#L1-L67)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [sounds.js:1-108](file://companion/src/renderer/sounds.js#L1-L108)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)

**Section sources**
- [index.html:1-200](file://.agent/ui/index.html#L1-L200)
- [panel.css:1-200](file://.agent/ui/panel.css#L1-L200)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [dashboard.html:1-67](file://.agent/ui/dashboard.html#L1-L67)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [sounds.js:1-108](file://companion/src/renderer/sounds.js#L1-L108)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)

## Performance Considerations
- Avoid heavy DOM writes during animations; batch updates and use requestAnimationFrame where applicable.
- Debounce frequent events (mousemove, input) if needed; currently, hover detection is lightweight.
- Keep toast timers short to prevent memory leaks; ensure clearTimeout is called.
- Use CSS transitions sparingly; respect prefers-reduced-motion.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Form validation errors:
  - Check client-side required fields before calling change().
  - Inspect server-side cleanHook() constraints for length, newline, and range rules.
- Modal not closing:
  - Ensure close handler removes open attribute or calls close().
- Table filter not updating:
  - Verify filter variable assignment and re-render invocation.
- Companion hover not clickable:
  - Confirm setInteractive(true) is called only while hovering and not blocked by clickThroughUntil.

**Section sources**
- [index.html:715-724](file://.agent/ui/index.html#L715-L724)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [dashboard.html:61-63](file://.agent/ui/dashboard.html#L61-L63)
- [main.js:175-183](file://companion/src/main/main.js#L175-L183)

## Conclusion
The project implements a cohesive set of interactive components using minimal, accessible patterns:
- Buttons, forms, tables, and modals are styled consistently and behave predictably.
- Validation is enforced both client-side and server-side, with clear user feedback via toasts.
- The companion renderer integrates pointer interactions with OS-level click-through and provides audio cues for state changes.
- Accessibility is addressed through focus rings, native dialogs, and semantic attributes.

[No sources needed since this section summarizes without analyzing specific files]