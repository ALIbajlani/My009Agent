# Navigation System

<cite>
**Referenced Files in This Document**
- [index.html](file://.agent/ui/index.html)
- [panel.css](file://.agent/ui/panel.css)
- [server.js](file://.agent/ui/server.js)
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
This document explains the tab-based navigation system used by the Agent control panel. It covers how users switch between panels such as overview, modes, skills, hooks, requests, memory, settings, and check; how active state is managed; how URL routing works via hash fragments; and how to add new tabs, customize appearance, and handle tab-specific functionality. It also documents current limitations around navigation state persistence and browser history integration.

## Project Structure
The navigation system lives primarily in a single-page UI file with an accompanying stylesheet and a server that serves static assets and exposes API endpoints for state synchronization.

```mermaid
graph TB
A["Browser"] --> B[".agent/ui/index.html<br/>Tab rendering and actions"]
B --> C[".agent/ui/panel.css<br/>Theme and layout tokens"]
A --> D[".agent/ui/server.js<br/>Static files + /api/state"]
D --> E["Filesystem: .agent/state/*<br/>.claude/settings.json<br/>CLAUDE.md"]
```

**Diagram sources**
- [index.html:1-872](file://.agent/ui/index.html#L1-L872)
- [panel.css:1-371](file://.agent/ui/panel.css#L1-L371)
- [server.js:1-994](file://.agent/ui/server.js#L1-L994)

**Section sources**
- [index.html:1-872](file://.agent/ui/index.html#L1-L872)
- [panel.css:1-371](file://.agent/ui/panel.css#L1-L371)
- [server.js:1-994](file://.agent/ui/server.js#L1-L994)

## Core Components
- Tab registry: A constant array defines available tabs and their labels.
- Active tab state: A module-level variable holds the currently selected tab.
- View mapping: A map from tab keys to view-rendering functions.
- Render pipeline: Rebuilds the navigation buttons and injects the active view into the main content area.
- Event delegation: Click events on elements with data attributes trigger actions, including tab switching.
- Styling: CSS variables define theme tokens and highlight the active tab using aria-current.

Key responsibilities:
- Rendering navigation buttons and marking the active tab.
- Switching views based on the active tab.
- Handling user interactions through delegated event listeners.
- Persisting visual state via aria attributes and (optionally) URL hash.

**Section sources**
- [index.html:33-42](file://.agent/ui/index.html#L33-L42)
- [index.html:569-579](file://.agent/ui/index.html#L569-L579)
- [index.html:639-644](file://.agent/ui/index.html#L639-L644)
- [index.html:844-854](file://.agent/ui/index.html#L844-L854)
- [panel.css:107-119](file://.agent/ui/panel.css#L107-L119)

## Architecture Overview
The navigation flow is client-driven and uses hash-based routing for initial load. The UI fetches application state from the server, renders the appropriate view, and updates the DOM on user actions.

```mermaid
sequenceDiagram
participant U as "User"
participant UI as "index.html"
participant S as "server.js"
participant FS as "Filesystem"
U->>UI : Open http : //127.0.0.1 : 4317/#requests
UI->>S : GET /api/state
S->>FS : Read agent, hooks, requests, etc.
FS-->>S : Data
S-->>UI : { state }
UI->>UI : Parse location.hash, set active tab
UI->>UI : render() -> build nav buttons, inject view
U->>UI : Click a tab button
UI->>UI : Update active tab, re-render view
Note over UI,S : No automatic URL update on tab click
```

**Diagram sources**
- [index.html:55-57](file://.agent/ui/index.html#L55-L57)
- [index.html:569-579](file://.agent/ui/index.html#L569-L579)
- [index.html:639-644](file://.agent/ui/index.html#L639-L644)
- [server.js:637-658](file://.agent/ui/server.js#L637-L658)

## Detailed Component Analysis

### Tab Registry and View Mapping
- Tabs are defined as pairs of [key, label].
- The active tab is initialized from the URL hash if valid; otherwise it defaults to overview.
- A view map associates each tab key with its rendering function.

Adding a new tab:
- Add a new entry to the tab registry.
- Add a corresponding view function.
- Register the view function in the view map.
- Optionally add special handling after render if needed.

Active state management:
- The active tab is stored in a module-level variable.
- The render function rebuilds navigation buttons and marks the active one with aria-current.

URL routing:
- On initial load, the hash fragment is parsed to select the tab.
- Changing tabs does not automatically update the URL or push history entries.

```mermaid
flowchart TD
Start(["Page Load"]) --> Init["Initialize 'tab' from location.hash<br/>or default to 'overview'"]
Init --> Fetch["Fetch /api/state"]
Fetch --> Render["render(): build nav buttons,<br/>inject view by 'tab'"]
Render --> UserClick{"User clicks a tab?"}
UserClick --> |Yes| Act["act('tab', el): set 'tab' = el.dataset.tab"]
Act --> Render
UserClick --> |No| End(["Idle"])
```

**Diagram sources**
- [index.html:55-57](file://.agent/ui/index.html#L55-L57)
- [index.html:569-579](file://.agent/ui/index.html#L569-L579)
- [index.html:639-644](file://.agent/ui/index.html#L639-L644)

**Section sources**
- [index.html:33-42](file://.agent/ui/index.html#L33-L42)
- [index.html:569-579](file://.agent/ui/index.html#L569-L579)
- [index.html:639-644](file://.agent/ui/index.html#L639-L644)

### Event Delegation and Actions
- A global click listener finds the closest element with a data-act attribute and invokes the corresponding action.
- The 'tab' action updates the active tab and triggers a re-render.
- Other actions perform domain operations (e.g., saving settings, toggling hooks), often calling change helpers that refresh state and re-render.

Customizing behavior:
- Add new data-act handlers in the action dispatcher.
- Use existing helpers like api and change to interact with the server and refresh the UI.

```mermaid
sequenceDiagram
participant U as "User"
participant UI as "index.html"
participant S as "server.js"
U->>UI : Click button with data-act="tab"
UI->>UI : act('tab', el) -> set tab, render()
Note over UI : No URL/history update here
U->>UI : Click button with data-act="agent-save"
UI->>S : POST /api/agent
S-->>UI : { ok, state }
UI->>UI : change() -> toast, render()
```

**Diagram sources**
- [index.html:639-644](file://.agent/ui/index.html#L639-L644)
- [index.html:844-854](file://.agent/ui/index.html#L844-L854)
- [server.js:793-800](file://.agent/ui/server.js#L793-L800)

**Section sources**
- [index.html:844-854](file://.agent/ui/index.html#L844-L854)
- [index.html:639-644](file://.agent/ui/index.html#L639-L644)

### Styling and Active State Highlighting
- Navigation buttons receive aria-current="page" when they match the active tab.
- CSS highlights the active tab using accent colors and soft backgrounds.
- Theme tokens support light and dark modes.

Customizing appearance:
- Override CSS variables for brand colors, spacing, and typography.
- Adjust nav button styles and focus rings as needed.

**Section sources**
- [index.html:573-575](file://.agent/ui/index.html#L573-L575)
- [panel.css:107-119](file://.agent/ui/panel.css#L107-L119)
- [panel.css:1-69](file://.agent/ui/panel.css#L1-L69)

### Server-Side State and UI Integration
- The server provides /api/state which aggregates agent configuration, modes, skills, hooks, requests, memory, and graph status.
- Mutating endpoints return updated state so the UI can re-render consistently.

Integration points relevant to navigation:
- Initial state fetch populates all views.
- After mutations, the server returns the latest state, enabling consistent tab content.

**Section sources**
- [server.js:637-658](file://.agent/ui/server.js#L637-L658)
- [server.js:793-800](file://.agent/ui/server.js#L793-L800)

## Dependency Analysis
- index.html depends on panel.css for styling and on server.js for state APIs.
- The navigation logic is self-contained within index.html, with no external framework dependencies.
- The server reads/writes local files to persist configuration and settings.

```mermaid
graph LR
HTML["index.html"] --> CSS["panel.css"]
HTML --> API["/api/state (server.js)"]
API --> FS[".agent/state/*<br/>.claude/settings.json<br/>CLAUDE.md"]
```

**Diagram sources**
- [index.html:1-872](file://.agent/ui/index.html#L1-L872)
- [panel.css:1-371](file://.agent/ui/panel.css#L1-L371)
- [server.js:1-994](file://.agent/ui/server.js#L1-L994)

**Section sources**
- [index.html:1-872](file://.agent/ui/index.html#L1-L872)
- [server.js:1-994](file://.agent/ui/server.js#L1-L994)

## Performance Considerations
- The UI re-renders the entire navigation and view on every tab change and mutation. For large lists (e.g., skills), partial updates are used where applicable.
- Avoid heavy synchronous work inside render(); defer expensive tasks to background processes or debounce inputs.
- Keep view functions focused on DOM string generation to maintain responsiveness.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Tab does not appear: Ensure the tab key exists in the registry and is registered in the view map.
- Active tab not highlighted: Verify aria-current is set during render and CSS targets it.
- Hash routing not working on reload: Confirm the hash matches a known tab key; otherwise it falls back to overview.
- Changes not reflected: Ensure mutations call the state-refresh helper and that the server returns updated state.

**Section sources**
- [index.html:55-57](file://.agent/ui/index.html#L55-L57)
- [index.html:569-579](file://.agent/ui/index.html#L569-L579)
- [index.html:639-644](file://.agent/ui/index.html#L639-L644)

## Conclusion
The tab-based navigation system is a lightweight, client-side implementation driven by a tab registry, a view map, and event delegation. It supports hash-based initial routing but does not automatically update the URL or browser history on tab changes. To extend the system, add tabs to the registry, implement view functions, register them in the view map, and wire up any custom actions. Styling is centralized in CSS variables, making theme customization straightforward.

[No sources needed since this section summarizes without analyzing specific files]