---
kind: external_dependency
name: Claude Code — host agent runtime
slug: claude-code
category: external_dependency
category_hints:
    - vendor_identity
scope:
    - '**'
---

Agent 009 is a local-first orchestration layer running on top of Claude Code; the control panel, modes, skills, hooks, and model routing all assume Claude Code's tool-use surface (Edit/Write/MultiEdit, Bash/PowerShell) and its hook events (`PostToolUse`, `PreToolUse`, `UserPromptSubmit`, `SessionStart`, `Stop`, `Notification`). Installation requires Claude Code to be installed and logged in before use.