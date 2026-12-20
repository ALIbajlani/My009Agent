---
kind: frontend_style
name: Electron Companion CSS — Minimal Transparent UI with Design Tokens
category: frontend_style
scope:
    - '**'
source_files:
    - companion/src/renderer/companion.css
    - companion/src/renderer/index.html
    - companion/src/renderer/package.json
---

## What system/approach is used

The only frontend styling in this repository lives in the Electron desktop companion (`companion/src/renderer/`). It uses a single flat stylesheet, `companion.css`, loaded via `<link>` in `index.html`. There is no CSS-in-JS, no component library, no preprocessors (SCSS/Sass), and no build step for styles — the file is served as-is by Electron's renderer process.

Styling is driven by CSS custom properties (design tokens) defined in `:root`, plus a handful of element/id selectors. The page itself is transparent (`background: transparent`) so only the Three.js canvas, the speech bubble, tooltip, and corner badges are visible — the window acts as an overlay on top of whatever sits behind it.

## Key files and packages

- `companion/src/renderer/companion.css` — the sole stylesheet (113 lines).
- `companion/src/renderer/index.html` — HTML shell; declares `lang="ar" dir="rtl"`, loads `companion.css`, and wires the Three.js import map.
- `companion/src/renderer/package.json` — minimal manifest declaring `"type": "module"`; no style-related dependencies.

No other `.css`, `.scss`, or theme files exist anywhere else in the repo. The `graphify-out` directory contains generated documentation/markdown, not source styles.

## Architecture and conventions

**Design tokens.** All colors and shadows are centralized in `:root`:

| Token | Value | Purpose |
|---|---|---|
| `--bubble-bg` | `#ffffff` | Bubble background |
| `--bubble-ink` | `#1d1b33` | Bubble text |
| `--accent` | `#6c63ff` | Primary accent (used by `#others` badge and `.think` state) |
| `--ok` | `#16a34a` | Success state |
| `--warn` | `#d97706` | Warning state |
| `--err` | `#dc2626` | Error / offline state |
| `--shadow` | `0 6px 18px rgba(20, 16, 60, .28)` | Reusable drop shadow |

**State-driven visual classes.** The JS toggles semantic modifier classes on `#bubble` to switch appearance without changing inline styles:

- `.show` — fade/scale in (opacity + transform transition).
- `.think` — tinted accent color.
- `.alert` — warning background/text.
- `.error` — error background/text.
- `.success` — success background/text.
- `.sleep` — muted gray, smaller font.

Each modifier also updates the `::after` pseudo-element triangle that forms the bubble pointer, keeping the arrow color consistent with the bubble fill.

**Layout model.**

- `html, body` — `margin: 0; height: 100%; overflow: hidden; background: transparent; user-select: none;` with a system-font stack (`"Segoe UI", Tahoma, Arial, sans-serif") at `13px/1.4`.
- `#stage` — fixed, full-viewport canvas (`inset: 0`).
- `#bubble` — fixed, centered at the top (`top: 6px; left: 50%; transform: translateX(-50%) scale(.6)`), rounded pill (`border-radius: 16px`), grid-centered content.
- `#tooltip` — fixed, centered at the bottom, RTL direction, ellipsis-truncated.
- `.badge` — fixed, pill-shaped corner indicators (`#offline` at start, `#others` at end); shown via `.show`.

**Accessibility & motion.**

- `#bubble` has `role="status" aria-live="polite"`.
- A `@media (prefers-reduced-motion: reduce)` block disables transitions on `#bubble` and `#tooltip`.
- `user-select: none` prevents accidental text selection in the overlay.

**RTL-first design.** The document root is `dir="rtl"`, and the tooltip explicitly sets `direction: rtl` with `white-space: nowrap` and `text-overflow: ellipsis`. Badge positioning uses logical properties (`inset-inline-start`, `inset-inline-end`) rather than `left`/`right`, so layout adapts to direction.

**CSP.** `index.html` pins a strict Content Security Policy (`default-src 'none'`) with explicit allowlists for `'self'` and `file:` for scripts, styles, images, fonts, and connect sources, plus a SHA-256 hash for the inline script reference.

## Conventions and constraints observed

- **Single stylesheet per view.** Only one CSS file exists per renderer module; there is no modularization, BEM, CSS modules, or utility framework.
- **Tokens over magic values.** Colors are referenced exclusively through `var(--*)` variables; hard-coded hex literals appear only inside the `:root` token definitions themselves.
- **Modifier-class pattern.** Visual states are expressed as small class names (`.show`, `.think`, `.alert`, `.error`, `.success`, `.sleep`) toggled by JavaScript rather than inline styles or CSS-in-JS.
- **Fixed-position overlays.** All non-canvas UI elements use `position: fixed` with `transform: translateX(-50%)` centering, since the window is transparent and floats above other content.
- **RTL defaults.** The page ships RTL-first (`dir="rtl"`, `lang="ar"`), and new UI elements should follow the same convention.
- **Reduced-motion respected.** Any new animation must be wrapped in or compatible with the existing `prefers-reduced-motion` media query.
- **No external CSS frameworks.** Tailwind, Bootstrap, or similar libraries are not present; adding one would require changes to `index.html` and the CSP policy.
