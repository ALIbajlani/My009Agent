---
kind: business_term
name: Business Glossary
category: business_term
scope:
    - '**'
---

### رفيق سطح المكتب
- Definition：The desktop companion — a small Electron + three.js application that displays an animated 3D character on the Windows taskbar reflecting the agent's live state. Launched via `companion/start-companion.bat`; it subscribes to agent events through the `companion-events` hooks.
- Aliases：desktop companion、companion

### بوابة مراجعة
- Definition：A review gate in which a dedicated model judges changes with an `OK` or `BLOCKER` verdict; any file modification after review blocks saving until the change is re-approved.
- Aliases：review gate

### اختيار النموذج حسب الصعوبة
- Definition：Model routing strategy: Haiku for small mechanical edits, Sonnet for ordinary features, Opus for planning and review, with one-step escalation after failure — never skip straight to Opus for simple work.
- Aliases：model routing、route.js

### ذاكرة التعلّم
- Definition：A learning memory where a rejected review's lesson becomes a proposal; it only becomes a rule after explicit user approval, and rules are signed with a key outside the project.
- Aliases：memory、learning memory

### أوضاع
- Definition：Mode files under `.agent/modes/` that constrain Claude Code behavior per task: `plan-mode` (read-only analysis), `code-mode` (targeted changes within Graphify-identified targets), and `execute-mode` (step-by-step execution of an approved plan).
- Aliases：modes

### مهارات
- Definition：Skill definitions under `.agent/skills/` (compatibility-checker, graphify-lookup, project-builder, prompt-polish, test-driven-development, ui-design, ui-prompt-from-idea) that instruct the agent how to behave for specific kinds of tasks.
- Aliases：skills

### خطافات
- Definition：Claude Code hooks registered in `.claude/settings.json` (managed by the control panel) that intercept tool calls and session events — e.g. `post-file-edit`, `pre-commit-check`, `requests-inbox`, `companion-events`, `notify-done`. Bypassing them (for example with `--no-verify`) is forbidden.
- Aliases：hooks

### فرع agent/<id>
- Definition：An isolated Git branch used to build each approved request; the agent commits only on this branch, never on the base branch, and never pushes or merges without user action.
- Aliases：agent branch
