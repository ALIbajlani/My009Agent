# MySubAgent — agent 009

This workspace hosts the local-first agent system in `.agent/`. Follow these rules in every session. Full usage notes are in [AGENT_GUIDE.md](AGENT_GUIDE.md).

## Identity

- Agent name: **009** (the `name` field of `.agent/state/agent.json`, set in the control panel).

## Modes

<!-- agent-ui:modes:start -->
The active mode is given to you at session start and whenever it changes. If you have not been told, read the `mode` field of `.agent/state/agent.json`. Follow the matching mode file. Change the mode only when the user asks.

- [code-mode](.agent/modes/code-mode.md) — Targeted code changes, limited to the files that Graphify identified as targets. Use this mode only after the target list is known.
- [execute-mode](.agent/modes/execute-mode.md) — Carry out an approved plan step by step, and verify each step. Use this mode after a plan has been approved and the user asks to start the work.
- [plan-mode](.agent/modes/plan-mode.md) — Read-only analysis and design. Use this mode to understand code, assess impact, and produce a plan. Do not change any project file.
<!-- agent-ui:modes:end -->

## Skills

<!-- agent-ui:skills:start -->
- [compatibility-checker](.agent/skills/compatibility-checker.md) — Use this skill whenever you write, edit, or review code for the target runtime (ES5, React 15.6.2, Office UI Fabric React 5.x, IE11-safe CSS, RTL-safe layout), and before any commit.
- [graphify-lookup](.agent/skills/graphify-lookup.md) — Use this skill before reading source code for any dependency, impact, or location question. Use it whenever the task asks you to:
- [project-builder](.agent/skills/project-builder.md) — Use when a project request arrives from the control panel (kind `project`), or when the user describes a whole project to build from scratch. Plan first. Build only after the user approves the plan in the control panel.…
- [prompt-polish](.agent/skills/prompt-polish.md) — Use when the user asks to finalize, polish, or clean up a prompt file that another AI agent or an end user will read. Write as an AI agent would for the person who runs the prompt: clear, complete, and unambiguous, with…
- [test-driven-development](.agent/skills/test-driven-development.md) — Use for every new feature, bug fix, refactor, or behavior change in code. Write the test first, watch it fail for the right reason, then write the smallest code that makes it pass. Skip only for throwaway prototypes, ge…
- [ui-design](.agent/skills/ui-design.md) — Use when designing, building, or improving any screen, page, or component in the UI or UX, including creating a new front-end page, upgrading the visual level of an existing interface, or reviewing a design before hando…
- [ui-prompt-from-idea](.agent/skills/ui-prompt-from-idea.md) — Use when the user describes a user interface in a few vague words ("make a booking page", "a nicer dashboard") and wants a prompt for a design or code generator. Turn the idea into a specific prompt: what the screen is …
<!-- agent-ui:skills:end -->

## Hooks

<!-- agent-ui:hooks:start -->
Registered in `.claude/settings.json` (managed by the control panel):

- `PostToolUse` `Edit|Write|MultiEdit` → `node .agent/hooks/post-file-edit.js`
- `PreToolUse` `Bash|PowerShell` → `node .agent/hooks/pre-commit-check.js`
- `UserPromptSubmit` → `node .agent/hooks/requests-inbox.js UserPromptSubmit`
- `SessionStart` → `node .agent/hooks/requests-inbox.js SessionStart`
- `Stop` → `node .agent/hooks/notify-done.js`
- `UserPromptSubmit` → `node .agent/hooks/companion-events.js UserPromptSubmit`
- `PreToolUse` → `node .agent/hooks/companion-events.js PreToolUse`
- `Notification` → `node .agent/hooks/companion-events.js Notification`
- `Stop` → `node .agent/hooks/companion-events.js Stop`
<!-- agent-ui:hooks:end -->

Do not bypass a hook (for example with `--no-verify`). If a hook blocks you, fix the reported issue.

## Tools

- `node .agent/tools/graph-deps.js <file> [--in]` — file-level dependencies from the graph. Use it instead of reading several files.
- `companion/start-companion.bat` — the desktop character that shows the agent's real state. Its events come from the `companion-events` hooks; see `companion/README.md`.
- `node .agent/ui/server.js` — control panel for skills, modes, hooks, and settings (http://127.0.0.1:4317). Sections above are managed by it.

## Standing rules

- At the start of a session, start a Monitor on `node .agent/tools/requests.js watch`. Each `NEW REQUEST` line is a request from the control panel: handle it right away, then mark it done. The inbox hook also adds pending requests to your context on every prompt.
- A `project` request is a whole project. Follow [project-builder](.agent/skills/project-builder.md): write the plan, submit it with `requests.js plan`, and stop. Build only after the user approves it in the control panel, then run `worker.js run-once`, `review`, and `finish`. Never commit on the base branch, never push, never merge.
- Choose the model by difficulty. Use `node .agent/tools/route.js "<task>" <files>` to see the routed model. Haiku for small mechanical edits and summaries, Sonnet for ordinary features, Opus for architecture, security, planning, and review. Escalate one step after a failed attempt, never skip straight to Opus for simple work.
- Keep the cached prefix stable. Do not edit `CLAUDE.md`, `.agent/skills/*`, or `.agent/prompts/*` in the middle of a coding task; collect such changes and make them together, between tasks. Things that change often (the active mode, pending requests) come from the inbox hook, not from this file.
- Modes, hooks and skills are changed through requests in the control panel. Do not edit `.agent/modes/*` or `.agent/hooks/custom/*` on your own; build them only for a pending request, then mark that request done.
- Use the graph before source reads. Read only the files it returns, or the files the user named.
- Keep changes minimal, and match the style of the file you edit.
- Do not commit unless the user asks, except `worker.js finish` on an `agent/<id>` branch.
- Report verification honestly: say which checks ran, which were skipped, and what failed.

