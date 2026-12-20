# Styling System

<cite>
**Referenced Files in This Document**
- [companion.css](file://companion/src/renderer/companion.css)
- [panel.css](file://.agent/ui/panel.css)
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
This document explains the CSS styling system used across the project’s user interface. It covers design tokens, color and typography systems, spacing conventions, responsive patterns, component styles, theme customization, browser compatibility, and performance optimization techniques for CSS delivery. The goal is to help you understand how the interface is styled and how to extend or customize it consistently.

## Project Structure
The styling system is split into two primary CSS files:
- Companion renderer UI (floating character overlay): companion/src/renderer/companion.css
- Control panel UI (main application shell): .agent/ui/panel.css

```mermaid
graph TB
subgraph "Companion Renderer"
C["companion.css"]
end
subgraph "Control Panel"
P[".agent/ui/panel.css"]
end
C --> |"Defines bubble, tooltip, badges"| C
P --> |"Defines tokens, layout, components"| P
```

**Diagram sources**
- [companion.css:1-113](file://companion/src/renderer/companion.css#L1-L113)
- [panel.css:1-371](file://.agent/ui/panel.css#L1-L371)

**Section sources**
- [companion.css:1-113](file://companion/src/renderer/companion.css#L1-L113)
- [panel.css:1-371](file://.agent/ui/panel.css#L1-L371)

## Core Components
- Design tokens are defined as CSS custom properties on :root for both themes.
- Global resets and base typography are applied at the root level.
- Layouts use modern CSS Grid and Flexbox with responsive breakpoints.
- Component classes encapsulate reusable UI elements such as buttons, inputs, cards, badges, and notices.
- Accessibility features include focus rings, reduced motion support, and semantic attributes.

Key responsibilities:
- companion.css: Floating overlays (bubble, tooltip, badges), minimal global reset, and a small set of visual tokens for the companion renderer.
- panel.css: Full control panel theming, layout grid, typography scale, form controls, status indicators, notifications, and responsive behavior.

**Section sources**
- [companion.css:3-11](file://companion/src/renderer/companion.css#L3-L11)
- [panel.css:3-27](file://.agent/ui/panel.css#L3-L27)

## Architecture Overview
The styling architecture follows a token-driven approach:
- Tokens define colors, radii, shadows, and focus rings.
- Base styles establish consistent typography and box-sizing.
- Layout modules compose grids and flex containers.
- Component modules provide consistent UI primitives.
- Media queries handle responsive layouts and accessibility preferences.

```mermaid
graph TB
A[":root tokens<br/>colors, radii, shadows"] --> B["Base styles<br/>html/body, typography"]
B --> C["Layout modules<br/>grid/flex shells"]
C --> D["Components<br/>buttons, inputs, cards, badges"]
D --> E["Responsive rules<br/>breakpoints"]
A --> F["Theme variants<br/>light/dark"]
E --> G["Accessibility<br/>prefers-reduced-motion"]
```

**Diagram sources**
- [panel.css:3-27](file://.agent/ui/panel.css#L3-L27)
- [panel.css:71-79](file://.agent/ui/panel.css#L71-L79)
- [panel.css:83-139](file://.agent/ui/panel.css#L83-L139)
- [panel.css:176-233](file://.agent/ui/panel.css#L176-L233)
- [panel.css:296-308](file://.agent/ui/panel.css#L296-L308)
- [companion.css:3-11](file://companion/src/renderer/companion.css#L3-L11)
- [companion.css:13-20](file://companion/src/renderer/companion.css#L13-L20)
- [companion.css:110-112](file://companion/src/renderer/companion.css#L110-L112)

## Detailed Component Analysis

### Companion Renderer Styles (Floating Overlay)
The companion renderer uses a transparent window with floating elements:
- Bubble: speech bubble above the character with states (think, alert, error, success, sleep).
- Tooltip: bottom-center info strip showing state/task.
- Badges: corner indicators for offline status and other tasks.

Design tokens:
- Colors for bubble background, ink, accent, ok, warn, err.
- Shadow variable for depth.

Typography and transitions:
- Font stack and sizes for bubble and tooltip.
- Smooth opacity and transform transitions; disabled when prefers-reduced-motion is enabled.

```mermaid
flowchart TD
Start(["Overlay Rendered"]) --> ShowBubble["Show bubble with state class"]
ShowBubble --> Transition{"Reduced motion?"}
Transition --> |Yes| NoAnim["Disable transitions"]
Transition --> |No| Animate["Animate opacity/transform"]
Animate --> End(["Visible"])
NoAnim --> End
```

**Diagram sources**
- [companion.css:31-70](file://companion/src/renderer/companion.css#L31-L70)
- [companion.css:110-112](file://companion/src/renderer/companion.css#L110-L112)

**Section sources**
- [companion.css:3-11](file://companion/src/renderer/companion.css#L3-L11)
- [companion.css:13-20](file://companion/src/renderer/companion.css#L13-L20)
- [companion.css:31-70](file://companion/src/renderer/companion.css#L31-L70)
- [companion.css:72-91](file://companion/src/renderer/companion.css#L72-L91)
- [companion.css:94-108](file://companion/src/renderer/companion.css#L94-L108)
- [companion.css:110-112](file://companion/src/renderer/companion.css#L110-L112)

### Control Panel Styles (Main Shell)
The control panel defines a comprehensive design system:
- Tokens: background, surface, text, muted, lines, accent variants, status colors, radius, shadow, ring.
- Theme switching: automatic dark via prefers-color-scheme and explicit data-theme="dark".
- Base styles: border-box, font smoothing, body background and text color.
- Layout: app grid with sticky aside and main content area.
- Typography: headings, paragraphs, muted text.
- Components: stats, cards, rows, kv lists, toolbars, inline forms, badges/pills, buttons, inputs, code blocks, lists, tables, empty states, notifications, notices, map card utilities.
- Responsive: mobile-first adjustments at 900px and 560px.

```mermaid
classDiagram
class Tokens {
+bg
+surface
+text
+accent
+ok/warn/err
+radius/shadow/ring
}
class BaseStyles {
+box-sizing
+body
+typography
}
class Layout {
+app grid
+aside
+main
}
class Components {
+stats/cards
+badges/pills
+buttons/inputs
+code/lists/tables
+notifications/notices
}
class Responsive {
+max-width 900px
+max-width 560px
}
Tokens --> BaseStyles
BaseStyles --> Layout
Layout --> Components
Components --> Responsive
```

**Diagram sources**
- [panel.css:3-27](file://.agent/ui/panel.css#L3-L27)
- [panel.css:71-79](file://.agent/ui/panel.css#L71-L79)
- [panel.css:83-139](file://.agent/ui/panel.css#L83-L139)
- [panel.css:141-233](file://.agent/ui/panel.css#L141-L233)
- [panel.css:253-295](file://.agent/ui/panel.css#L253-L295)
- [panel.css:296-308](file://.agent/ui/panel.css#L296-L308)
- [panel.css:309-371](file://.agent/ui/panel.css#L309-L371)

**Section sources**
- [panel.css:3-27](file://.agent/ui/panel.css#L3-L27)
- [panel.css:29-69](file://.agent/ui/panel.css#L29-L69)
- [panel.css:71-79](file://.agent/ui/panel.css#L71-L79)
- [panel.css:83-139](file://.agent/ui/panel.css#L83-L139)
- [panel.css:141-233](file://.agent/ui/panel.css#L141-L233)
- [panel.css:253-295](file://.agent/ui/panel.css#L253-L295)
- [panel.css:296-308](file://.agent/ui/panel.css#L296-L308)
- [panel.css:309-371](file://.agent/ui/panel.css#L309-L371)

## Dependency Analysis
- Token usage: Many components reference variables like --bg, --surface, --text, --accent, --ok, --warn, --err, --radius, --shadow, --ring.
- Theme dependency: Dark theme overrides tokens either automatically via prefers-color-scheme or explicitly via data-theme="dark".
- Accessibility dependency: Reduced motion preference disables transitions for specific elements.
- Responsive dependency: Breakpoints adjust layout from multi-column to single-column and modify navigation and padding.

```mermaid
graph LR
T[":root tokens"] --> S["Surface/background/text"]
T --> A["Accent/status colors"]
T --> R["Radius/shadow/ring"]
S --> L["Layout (aside/main)"]
A --> C["Buttons/badges/pills"]
R --> U["Inputs/focus rings"]
T --> M["Media queries"]
M --> L
M --> C
```

**Diagram sources**
- [panel.css:3-27](file://.agent/ui/panel.css#L3-L27)
- [panel.css:29-69](file://.agent/ui/panel.css#L29-L69)
- [panel.css:83-139](file://.agent/ui/panel.css#L83-L139)
- [panel.css:176-233](file://.agent/ui/panel.css#L176-L233)
- [panel.css:296-308](file://.agent/ui/panel.css#L296-L308)

**Section sources**
- [panel.css:3-27](file://.agent/ui/panel.css#L3-L27)
- [panel.css:29-69](file://.agent/ui/panel.css#L29-L69)
- [panel.css:296-308](file://.agent/ui/panel.css#L296-L308)

## Performance Considerations
- Prefer CSS custom properties for tokens to avoid duplication and enable efficient theme switching.
- Use modern layout (Grid/Flex) to reduce complexity and improve rendering performance.
- Keep transitions minimal and respect prefers-reduced-motion to avoid unnecessary repaints.
- Avoid heavy shadows and excessive gradients; use subtle shadows and flat surfaces where possible.
- Minimize selector specificity and keep styles modular to reduce reflows and repaints.
- For large panels, consider lazy-loading non-critical styles if integrated with a build pipeline.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Theme not applying:
  - Ensure data-theme="dark" is set on the root element or that prefers-color-scheme is respected by your environment.
  - Verify that token overrides are present in the dark theme block.
- Focus ring missing:
  - Confirm that :focus-visible is supported and that the ring variable is defined.
- Transitions not working:
  - Check prefers-reduced-motion media query; transitions may be intentionally disabled.
- Mobile layout issues:
  - Validate breakpoints at 900px and 560px; ensure container widths and paddings are updated accordingly.

**Section sources**
- [panel.css:29-69](file://.agent/ui/panel.css#L29-L69)
- [panel.css:214-216](file://.agent/ui/panel.css#L214-L216)
- [companion.css:110-112](file://companion/src/renderer/companion.css#L110-L112)
- [panel.css:296-308](file://.agent/ui/panel.css#L296-L308)

## Conclusion
The styling system is token-driven, accessible, and responsive. By centralizing design tokens and using modern CSS features, the interface remains consistent and easy to theme. Follow the established patterns for new components, respect accessibility preferences, and apply responsive breakpoints to maintain a cohesive experience across devices.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Customizing Themes
- Override tokens on :root for light theme defaults.
- Add or update dark theme overrides under prefers-color-scheme or data-theme="dark".
- Maintain contrast ratios for text and interactive elements.

**Section sources**
- [panel.css:3-27](file://.agent/ui/panel.css#L3-L27)
- [panel.css:29-69](file://.agent/ui/panel.css#L29-L69)

### Creating New Styles
- Define tokens first (colors, radii, shadows).
- Create component classes with clear naming and consistent spacing.
- Use Grid/Flex for layout and add responsive rules as needed.
- Include focus states and keyboard accessibility.

**Section sources**
- [panel.css:141-233](file://.agent/ui/panel.css#L141-L233)
- [panel.css:296-308](file://.agent/ui/panel.css#L296-L308)

### Maintaining Design Consistency
- Reuse existing component classes and tokens.
- Keep typography scale and spacing consistent.
- Apply status colors uniformly across badges, pills, and notices.

**Section sources**
- [panel.css:176-233](file://.agent/ui/panel.css#L176-L233)
- [panel.css:253-295](file://.agent/ui/panel.css#L253-L295)

### Browser Compatibility
- CSS Grid and Flexbox are widely supported.
- prefers-color-scheme and prefers-reduced-motion are broadly supported in modern browsers.
- :focus-visible is supported in modern browsers; provide fallback outlines if targeting older environments.

**Section sources**
- [panel.css:29-69](file://.agent/ui/panel.css#L29-L69)
- [panel.css:214-216](file://.agent/ui/panel.css#L214-L216)
- [companion.css:110-112](file://companion/src/renderer/companion.css#L110-L112)