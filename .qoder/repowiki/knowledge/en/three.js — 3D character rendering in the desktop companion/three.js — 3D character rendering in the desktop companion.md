---
kind: external_dependency
name: three.js — 3D character rendering in the desktop companion
slug: threejs
category: external_dependency
category_hints:
    - vendor_identity
scope:
    - '**'
---

The desktop companion (`companion/`) depends on three.js v0.186.1 to render the animated 3D character that shows the agent's real-time state on the taskbar. It runs inside an Electron window and receives lifecycle events from the agent via the `companion-events` hooks.