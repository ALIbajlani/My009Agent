# UI Components

<cite>
**Referenced Files in This Document**
- [index.html](file://.agent/ui/index.html)
- [panel.css](file://.agent/ui/panel.css)
- [dashboard.html](file://.agent/ui/dashboard.html)
- [dashboard.css](file://.agent/ui/dashboard.css)
- [server.js](file://.agent/ui/server.js)
- [telemetry.js](file://.agent/ui/telemetry.js)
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
This document explains the web-based user interface components for Agent 009, focusing on:
- Tab-based navigation across Requests, Modes, Skills, Hooks, and Settings panels
- The request dashboard with real-time status updates, approval workflows, and progress indicators
- CSS styling system, responsive design patterns, and visual themes
- Interactive components such as buttons, forms, modals, and data tables
- Customization guidance, accessibility features, browser compatibility, and performance optimization techniques

The UI is composed of two main views:
- Control Panel: a tabbed management interface for agent configuration and operations
- Mission Control Dashboard: a live telemetry and execution overview

## Project Structure
The UI assets are served by a local Node server and include HTML pages, CSS stylesheets, and client-side JavaScript logic embedded within the HTML files. The server also provides API endpoints that power the UI state and mutations.

```mermaid
graph TB
subgraph "Control Panel"
CP_HTML["index.html"]
CP_CSS["panel.css"]
end
subgraph "Mission Control Dashboard"
DC_HTML["dashboard.html"]
DC_CSS["dashboard.css"]
end
subgraph "Server"
SRV["server.js"]
TEL["telemetry.js"]
end
CP_HTML --> CP_CSS
DC_HTML --> DC_CSS
CP_HTML --> SRV
DC_HTML --> SRV
SRV --> TEL
```

**Diagram sources**
- [index.html:1-20](file://.agent/ui/index.html#L1-L20)
- [panel.css:1-70](file://.agent/ui/panel.css#L1-L70)
- [dashboard.html:1-22](file://.agent/ui/dashboard.html#L1-L22)
- [dashboard.css:1-14](file://.agent/ui/dashboard.css#L1-L14)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [telemetry.js:76-141](file://.agent/ui/telemetry.js#L76-L141)

**Section sources**
- [index.html:1-20](file://.agent/ui/index.html#L1-L20)
- [panel.css:1-70](file://.agent/ui/panel.css#L1-L70)
- [dashboard.html:1-22](file://.agent/ui/dashboard.html#L1-L22)
- [dashboard.css:1-14](file://.agent/ui/dashboard.css#L1-L14)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [telemetry.js:76-141](file://.agent/ui/telemetry.js#L76-L141)

## Core Components
- Tab Navigation System: Renders tabs for Overview, Modes, Skills, Hooks, Requests, Memory, Settings, and Check. Clicking a tab switches the active view without reloading the page.
- Request Dashboard: Displays requests, their statuses, approval workflow, and progress indicators. Includes filters and detail dialogs.
- Styling System: CSS variables define light/dark themes, spacing, typography, and component styles. Responsive breakpoints adapt layout for smaller screens.
- Interactive Components: Buttons (primary, danger, ghost), forms (inputs, selects, textareas), tables, badges/pills, toasts, and modal dialogs.

Key responsibilities:
- Client-side rendering driven by server state
- Event delegation for actions
- API calls for fetching and mutating state
- Real-time polling for telemetry

**Section sources**
- [index.html:33-42](file://.agent/ui/index.html#L33-L42)
- [index.html:569-579](file://.agent/ui/index.html#L569-L579)
- [index.html:639-659](file://.agent/ui/index.html#L639-L659)
- [panel.css:1-70](file://.agent/ui/panel.css#L1-L70)
- [panel.css:107-120](file://.agent/ui/panel.css#L107-L120)
- [panel.css:195-216](file://.agent/ui/panel.css#L195-L216)
- [panel.css:220-233](file://.agent/ui/panel.css#L220-L233)
- [panel.css:264-270](file://.agent/ui/panel.css#L264-L270)
- [panel.css:279-288](file://.agent/ui/panel.css#L279-L288)
- [panel.css:298-308](file://.agent/ui/panel.css#L298-L308)
- [dashboard.html:22-65](file://.agent/ui/dashboard.html#L22-L65)
- [dashboard.css:1-14](file://.agent/ui/dashboard.css#L1-L14)

## Architecture Overview
The UI architecture separates concerns between presentation (HTML/CSS) and behavior (client JS), while the server manages persistence and business logic. The control panel fetches initial state and performs mutations via JSON APIs. The dashboard polls a telemetry endpoint for live updates.

```mermaid
sequenceDiagram
participant Browser as "Browser"
participant Panel as "Control Panel JS"
participant Server as "server.js"
participant Telemetry as "telemetry.js"
Browser->>Panel : Load index.html
Panel->>Server : GET /api/state
Server-->>Panel : {state}
Panel->>Panel : Render tabs and views
Panel->>Server : POST/PUT/DELETE /api/* (mutations)
Server-->>Panel : {ok, state}
Panel->>Panel : Update UI and toast
Browser->>Dashboard : Load dashboard.html
Dashboard->>Server : GET /api/telemetry
Server->>Telemetry : build(root)
Telemetry-->>Server : {summary, requests, events, ...}
Server-->>Dashboard : JSON
Dashboard->>Dashboard : Poll every 5s and render
```

**Diagram sources**
- [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- [index.html:863-868](file://.agent/ui/index.html#L863-L868)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [dashboard.html:60-65](file://.agent/ui/dashboard.html#L60-L65)
- [telemetry.js:76-141](file://.agent/ui/telemetry.js#L76-L141)

## Detailed Component Analysis

### Tab-Based Navigation System
- Tabs are defined in an array and rendered into the sidebar navigation. Each tab has a data attribute used by event delegation to switch the active view.
- The active tab sets aria-current="page" for accessibility.
- Views are mapped from tab names to functions that return HTML strings; the main container is re-rendered accordingly.

```mermaid
flowchart TD
Start(["User clicks tab"]) --> SetTab["Set active tab<br/>update nav highlight"]
SetTab --> RenderView["Call view function for tab"]
RenderView --> ReplaceMain["Replace #main innerHTML"]
ReplaceMain --> PostRender["Post-render tasks (e.g., skill list filter)"]
PostRender --> End(["UI updated"])
```

**Diagram sources**
- [index.html:573-579](file://.agent/ui/index.html#L573-L579)
- [index.html:844-861](file://.agent/ui/index.html#L844-L861)

**Section sources**
- [index.html:33-42](file://.agent/ui/index.html#L33-L42)
- [index.html:569-579](file://.agent/ui/index.html#L569-L579)
- [index.html:844-861](file://.agent/ui/index.html#L844-L861)

### Request Dashboard and Approval Workflow
- The Requests view lists recent requests with kind badges, status labels, timestamps, and action buttons.
- For awaiting_approval status, users can view the plan, approve, or reject. Approving triggers a confirmation and a mutation to update the request decision.
- Progress indicators show task counts and completion percentages when available.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "Requests View"
participant Server as "server.js"
User->>Panel : Click "عرض الخطة"
Panel->>Server : GET /api/requests/ : id/plan
Server-->>Panel : {content}
Panel->>Panel : Show plan block
User->>Panel : Click "موافقة وبدء البناء"
Panel->>Panel : Confirm dialog
Panel->>Server : POST /api/requests/ : id/decision {decision : "approve"}
Server-->>Panel : {ok, state}
Panel->>Panel : Re-render with new status
```

**Diagram sources**
- [index.html:407-440](file://.agent/ui/index.html#L407-L440)
- [index.html:684-704](file://.agent/ui/index.html#L684-L704)

**Section sources**
- [index.html:407-440](file://.agent/ui/index.html#L407-L440)
- [index.html:684-704](file://.agent/ui/index.html#L684-L704)

### CSS Styling System and Visual Themes
- CSS custom properties define colors, spacing, shadows, and focus rings. A dark theme is provided via prefers-color-scheme and an explicit data-theme attribute.
- Layout uses CSS Grid and Flexbox for responsive design. Breakpoints adjust the sidebar, navigation, and content grid.
- Component classes include badges/pills, buttons, inputs, code blocks, tables, and notices.

```mermaid
flowchart TD
Root[":root variables"] --> Theme{"prefers-color-scheme or data-theme"}
Theme --> |dark| DarkVars["Dark theme variables"]
Theme --> |light| LightVars["Light theme variables"]
DarkVars --> Components["Components use variables"]
LightVars --> Components
Components --> Responsive["@media queries adjust layout"]
```

**Diagram sources**
- [panel.css:1-70](file://.agent/ui/panel.css#L1-L70)
- [panel.css:298-308](file://.agent/ui/panel.css#L298-L308)

**Section sources**
- [panel.css:1-70](file://.agent/ui/panel.css#L1-L70)
- [panel.css:195-216](file://.agent/ui/panel.css#L195-L216)
- [panel.css:220-233](file://.agent/ui/panel.css#L220-L233)
- [panel.css:264-270](file://.agent/ui/panel.css#L264-L270)
- [panel.css:298-308](file://.agent/ui/panel.css#L298-L308)

### Interactive Components: Buttons, Forms, Modals, Tables
- Buttons: Primary, danger, ghost, small variants with hover states and disabled handling.
- Forms: Inputs, selects, textareas with consistent focus rings and RTL support.
- Tables: Styled headers, rows, and selection highlighting.
- Modals: Native <dialog> element used for detailed request information.

```mermaid
classDiagram
class Button {
+variant : string
+disabled : boolean
+onClick()
}
class FormField {
+label : string
+control : HTMLElement
+fullWidth : boolean
}
class Modal {
+show()
+close()
}
class DataTable {
+rows : Array
+selectedRow : number
}
Button --> FormField : "used in forms"
Modal --> Button : "trigger close"
DataTable --> Button : "row actions"
```

**Diagram sources**
- [panel.css:195-216](file://.agent/ui/panel.css#L195-L216)
- [panel.css:220-233](file://.agent/ui/panel.css#L220-L233)
- [panel.css:264-270](file://.agent/ui/panel.css#L264-L270)
- [dashboard.html:20-21](file://.agent/ui/dashboard.html#L20-L21)

**Section sources**
- [panel.css:195-216](file://.agent/ui/panel.css#L195-L216)
- [panel.css:220-233](file://.agent/ui/panel.css#L220-L233)
- [panel.css:264-270](file://.agent/ui/panel.css#L264-L270)
- [dashboard.html:20-21](file://.agent/ui/dashboard.html#L20-L21)

### Accessibility Features
- Semantic roles and attributes: role="status", aria-live="polite", aria-labelledby, aria-current="page".
- Focus-visible outlines for keyboard navigation.
- Directional support for Arabic and mixed-direction content.

**Section sources**
- [index.html:10-18](file://.agent/ui/index.html#L10-L18)
- [panel.css:214-216](file://.agent/ui/panel.css#L214-L216)
- [panel.css:227-228](file://.agent/ui/panel.css#L227-L228)

### Browser Compatibility
- Uses standard HTML5 elements and CSS Grid/Flexbox.
- CSP meta tag restricts script/style sources for security.
- Native <dialog> used for modals; fallback handled in JS if showModal is unavailable.

**Section sources**
- [index.html:4-8](file://.agent/ui/index.html#L4-L8)
- [dashboard.html:47-49](file://.agent/ui/dashboard.html#L47-L49)

### Performance Optimization Techniques
- Client-side rendering avoids full page reloads.
- Event delegation reduces listener overhead.
- Telemetry polling interval balances freshness and load.
- Server enforces body size limits and sanitizes inputs.

**Section sources**
- [index.html:844-861](file://.agent/ui/index.html#L844-L861)
- [dashboard.html:64](file://.agent/ui/dashboard.html#L64)
- [server.js:20](file://.agent/ui/server.js#L20)
- [server.js:773-791](file://.agent/ui/server.js#L773-L791)

## Dependency Analysis
The UI depends on:
- Static assets: HTML templates and CSS stylesheets
- Server APIs: State retrieval and mutations
- Telemetry module: Aggregates worker events and request data

```mermaid
graph LR
CP["index.html"] --> API["/api/state"]
CP --> Mut["/api/* mutations"]
DC["dashboard.html"] --> Tel["/api/telemetry"]
API --> Srv["server.js"]
Mut --> Srv
Tel --> Tlm["telemetry.js"]
Srv --> Tlm
```

**Diagram sources**
- [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- [dashboard.html:60-65](file://.agent/ui/dashboard.html#L60-L65)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [telemetry.js:76-141](file://.agent/ui/telemetry.js#L76-L141)

**Section sources**
- [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- [dashboard.html:60-65](file://.agent/ui/dashboard.html#L60-L65)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [telemetry.js:76-141](file://.agent/ui/telemetry.js#L76-L141)

## Performance Considerations
- Minimize DOM reflows by batching updates and using innerHTML where appropriate.
- Debounce or throttle frequent interactions (e.g., search input).
- Limit telemetry payload sizes on the server side and cap displayed items.
- Use CSS variables for theming to avoid runtime style recalculations.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Connection errors: The control panel shows a card explaining connection failure and displays the error message.
- Invalid JSON payloads: Server returns 400 with a descriptive message; ensure form fields are valid.
- Large bodies: Requests exceeding MAX_BODY are rejected; reduce input size.
- Missing resources: Ensure static assets are served at expected paths (/panel.css, /dashboard.css).

**Section sources**
- [index.html:863-868](file://.agent/ui/index.html#L863-L868)
- [server.js:773-791](file://.agent/ui/server.js#L773-L791)
- [server.js:924-957](file://.agent/ui/server.js#L924-L957)

## Conclusion
The UI components provide a cohesive, accessible, and responsive interface for managing Agent 009. The tabbed control panel supports configuration and operational tasks, while the mission control dashboard offers real-time insights into execution and telemetry. The styling system enables flexible theming and responsive layouts, and the interactive components follow consistent patterns for usability.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Customizing the Interface
- Add a new tab:
  - Extend the TABS array with a new entry.
  - Implement a view function returning HTML.
  - Map the tab name to the view function in the views object.
  - Optionally add post-render logic if needed.

- Create reusable UI components:
  - Define helper functions for common structures (e.g., cards, fields).
  - Use CSS classes consistently to maintain visual coherence.
  - Encapsulate event handlers in a central dispatcher.

- Adjust themes:
  - Modify CSS variables under :root and the dark theme block.
  - Use data-theme attribute to force a theme.

**Section sources**
- [index.html:33-42](file://.agent/ui/index.html#L33-L42)
- [index.html:573-579](file://.agent/ui/index.html#L573-L579)
- [panel.css:1-70](file://.agent/ui/panel.css#L1-L70)