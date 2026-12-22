# Agent 009 — User Guide

This guide explains how the local agent system works, how to switch modes, and how to add skills and hooks to this project or any other.

## 1. What it is

The system is a set of plain files that shape how Claude Code works in a project:

| Part | Location | What it does |
|---|---|---|
| Instructions | `CLAUDE.md` | Loaded into every session. Registers the rules, modes, skills, and hooks. |
| Skills | `.agent/skills/*.md` | Step-by-step procedures Claude follows for a kind of task. |
| Modes | `.agent/modes/*.md` | Operating limits for a task: plan (read-only), code (scoped edits), or execute (carry out an approved plan). |
| Hooks | `.agent/hooks/*.js` | Scripts that run automatically on tool events. Registered in `.claude/settings.json`. |
| Tools | `.agent/tools/*.js` | Helper scripts that Claude calls from a skill. |
| Knowledge graph | `graphify-out/graph.json` | Built by Graphify. Maps files, symbols, and their relations. |

### How the pieces connect

```
  You ──► Claude Code
            │
            ├─ reads CLAUDE.md at session start (rules, mode default, index)
            │
            ├─ task starts ─► mode file (plan / code) sets what may change
            │                    │
            │                    └─► skill: graphify-lookup
            │                          └─ graph.json ─► graph-deps.js
            │                                             (target files, dependents)
            │
            ├─ edit a file ─► PostToolUse hook: post-file-edit.js
            │                    └─ structural change ─► graphify update . + export obsidian
            │
            └─ git commit ─► PreToolUse hook: pre-commit-check.js
                                 └─ compatibility error ─► commit blocked (exit 2)
```

The graph is what makes the system cheap. Claude asks the graph which files matter, then reads only those, instead of scanning the repo on every task.

## 2. Prerequisites

- **Claude Code** (CLI, desktop, or VS Code extension).
- **Node.js** on `PATH`. The hooks run with `node` and are written for Node 8 (ES5 style), so they run on an older Node. The panel and the worker need Node 20 or newer, and the request database needs Node 22.5 or newer: `node-agent009.cmd` names that Node, and the tools switch to it on their own.
- **Graphify** on `PATH`. Check with `graphify --help`. Install it as the Graphify docs describe for your Python environment.
- **Git** (optional). Needed only for the commit check. The check is silent outside a git repository.

Check the environment:

```
node --version
graphify --help
node .agent/tools/doctor.js
```

The requests are stored in a SQLite database, `.agent/state/agent009.db`; `requests.json` beside it is a mirror that is written after every change. `node .agent/tools/db.js status` checks the database and `db.js export` prints what it holds. A script started with an old `node` starts itself again on the Node that `node-agent009.cmd` names.

`doctor.js` is read-only. It checks Node, git, the `claude` command, the hook scripts, the database, and the requests file, and exits with 1 when something must be fixed. `node-agent009.cmd` runs a script with Node 24, which the parallel build needs.

## 3. First run

1. Build the graph once:
   ```
   graphify update .
   ```
   This writes `graphify-out/graph.json`. It uses no LLM and needs no API key for code files.
2. Check the file-level dependency helper:
   ```
   node .agent/tools/graph-deps.js path/to/file.ts
   ```
3. Start Claude Code in this folder. Claude reads `CLAUDE.md`. The active mode is in `.agent/state/agent.json`, and a hook tells it to Claude at the start of the session.
4. **Hooks load at session start.** If you create `.claude/settings.json` during a session that started before the file existed, open `/hooks` once, or restart Claude Code.

## 4. Modes

The mode decides what Claude may change.

| Mode | Changes project files? | Use it for |
|---|---|---|
| **plan** (default) | No | Questions, impact analysis, designing a change, reviewing a plan. |
| **code** | Yes, target files only | Implementing a named change. |
| **execute** | Yes, as the plan says | Carrying out an approved plan step by step, with a check after each step. |

### Switching

Say it in plain words in your message:

- "Plan mode" or "analyze this": Claude switches to plan mode.
- "Code mode" or "implement the plan": Claude switches to code mode. It first confirms the target file list. If there is no list, it runs the lookup first.

Claude states the active mode when it starts a code-changing task.

### What each mode allows

Read the full rules in [.agent/modes/plan-mode.md](.agent/modes/plan-mode.md), [.agent/modes/code-mode.md](.agent/modes/code-mode.md) and [.agent/modes/execute-mode.md](.agent/modes/execute-mode.md).

### Limits to know

- Modes are instructions Claude follows. They are not enforced by Claude Code. The code-mode scope rule relies on Claude checking the target list before each edit. If you need hard enforcement, add a `PreToolUse` hook that blocks `Edit` and `Write` outside an allowlist. Ask for it, and it can be added.
- The hook for compatibility checks is enforced. It runs on every `git commit` made through Claude.

## 5. Skills

| Skill | When Claude uses it |
|---|---|
| [graphify-lookup](.agent/skills/graphify-lookup.md) | Before reading source for any dependency, impact, or "where is X" question. |
| [compatibility-checker](.agent/skills/compatibility-checker.md) | Whenever writing or reviewing code for the target runtime. |
| [project-builder](.agent/skills/project-builder.md) | For a project request from the panel: plan first, build after approval. |
| [test-driven-development](.agent/skills/test-driven-development.md) | For every feature, fix, or change of behavior in code. |
| [ui-design](.agent/skills/ui-design.md) | When designing or improving a screen or a component. |
| [ui-prompt-from-idea](.agent/skills/ui-prompt-from-idea.md) | To turn a vague interface idea into a prompt for a generator. |
| [prompt-polish](.agent/skills/prompt-polish.md) | To finalize a prompt file that another agent or a user will read. |

Claude follows a skill when the task matches it. You can also name one directly: "use graphify-lookup on the cart service".

## 6. Hooks

| Hook | Event and matcher | Behavior |
|---|---|---|
| [post-file-edit.js](.agent/hooks/post-file-edit.js) | `PostToolUse`, `Edit\|Write\|MultiEdit` | Rebuilds the graph and the Obsidian vault after a structural change to a code file (`.ts`, `.tsx`, `.js`, `.jsx`, `.json`). Skips whitespace-only edits, and skips `.agent/`, `graphify-out/`, `node_modules/`, `lib/`, `dist/`. Never blocks. |
| [pre-commit-check.js](.agent/hooks/pre-commit-check.js) | `PreToolUse`, `Bash\|PowerShell` | On `git commit`, checks staged files for compatibility errors, and the files that a `git add` in the same command adds. Blocks the commit (exit 2) on any error. Warnings are shown but do not block. |
| [requests-inbox.js](.agent/hooks/requests-inbox.js) | `UserPromptSubmit`, `SessionStart` | Gives Claude the active mode and the pending requests of the panel. |
| [notify-done.js](.agent/hooks/notify-done.js) | `Stop` | Shows a Windows notification when Claude finishes a turn. |
| [companion-events.js](.agent/hooks/companion-events.js) | `UserPromptSubmit`, `PreToolUse`, `Notification`, `Stop` | Writes what the agent is doing for the desktop companion. |

### Checking a hook by hand

Pipe a sample payload into the script. Claude Code sends this JSON on stdin.

```
echo '{"tool_name":"Bash","tool_input":{"command":"git commit -m test"}}' | node .agent/hooks/pre-commit-check.js
```

On Windows PowerShell, use a here-string or a file for the JSON, because quotes are parsed differently:

```
'{"tool_name":"Bash","tool_input":{"command":"git commit -m test"}}' | node .agent/hooks/pre-commit-check.js
```

Run the checker on specific files without any hook:

```
node .agent/hooks/pre-commit-check.js src/components/ItemList.tsx
```

Exit code `0` means no errors. Exit code `2` means errors were found.

### Hook input and exit codes

| Field | Meaning |
|---|---|
| `tool_name` | The tool that fired the hook (`Edit`, `Write`, `MultiEdit`, `Bash`). |
| `tool_input` | The tool's arguments. `file_path` for file tools; `command` for Bash. `old_string` and `new_string` for Edit; `edits` for MultiEdit; `content` for Write. |
| `tool_response` | The result, on `PostToolUse` only. |
| `session_id` | The session identifier. |

| Exit code | Effect on `PreToolUse` | Effect on `PostToolUse` |
|---|---|---|
| `0` | Tool runs. Stdout JSON with `systemMessage` shows a message to you. | Nothing blocks. |
| `2` | Tool is blocked. Stderr is sent back to Claude. | Stderr is shown; the action has already run. |

Hooks may also print JSON on stdout. `systemMessage` shows text to you. `decision` and `hookSpecificOutput.permissionDecision` control `PreToolUse` in more detail; see the hook docs.

### Windows notes

- The `command` in `settings.json` runs in Git Bash if it is installed, otherwise in PowerShell. Keep commands simple and portable. `node <script>` works in both.
- Use forward slashes in paths inside `settings.json` and in scripts.
- A hook may have an `if` condition in permission-rule syntax, such as `Bash(git commit *)`. The commit hook has none: it gets every `Bash` and `PowerShell` call, checks the command text itself, and exits early for anything that is not a `git commit`. A command that a condition does not match never reaches the script, so do not give this hook a condition narrower than `git commit`.

## 7. Adding a skill

1. Create `.agent/skills/<name>.md`. Use this structure:
   - **Title line:** `# Skill: <name>`
   - **When to use:** the task types that trigger it.
   - **Inputs:** files, commands, and tools it needs.
   - **Procedure:** numbered steps with exact commands.
   - **Rules:** what it must never do.
   - **Related:** links to other skills and modes, using `[[name]]`.
2. Keep it short and exact. Give commands, not descriptions of commands.
3. Register it in `CLAUDE.md` under **Skills**, with one line saying when to use it.
4. Test it: ask Claude a task the skill covers, and check that it follows the steps.

## 8. Adding a hook

Work through these steps in order. A hook that fails silently is worse than no hook.

1. **Choose the event and matcher.**
   - `PreToolUse` runs before a tool and can block it.
   - `PostToolUse` runs after a tool and cannot block it.
   - `Stop` runs when Claude finishes a turn.
   - `SessionStart` runs when a session begins.
   - The matcher is a tool name or a list of names joined by `|`. Use `Bash` with an `if` condition to match only some commands.
2. **Write the script** in `.agent/hooks/`. Read stdin as JSON. Exit `0` to allow, `2` to block (`PreToolUse` only).
3. **Pipe-test the script** with a sample payload, and check both the exit code and the side effect.
4. **Register it** in `.claude/settings.json`, merging with the existing `hooks` object. Do not replace the file:

   ```json
   {
     "hooks": {
       "PostToolUse": [
         {
           "matcher": "Edit|Write",
           "hooks": [
             { "type": "command", "command": "node .agent/hooks/my-hook.js", "timeout": 60 }
           ]
         }
       ]
     }
   }
   ```

5. **Validate the JSON** so the file is not silently ignored:

   ```
   node -e "JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8')); console.log('ok')"
   ```

6. **Trigger it for real.** Make the change that fires it, and confirm the effect. For `PostToolUse` on `Edit`, edit a file. For `PreToolUse` on `Bash`, run a harmless command.
7. **Document it** in `CLAUDE.md` under **Hooks**, and in the table in section 6 of this guide.

Use the `/hooks` command to review, edit, or disable hooks in an interactive session.

## 9. Using this system in another project

To copy the system into another repository:

1. Copy the `.agent/` folder into the new project root. Copy `.claude/settings.json` too, merging its `hooks` into the project's existing settings if it has one.
2. Copy `CLAUDE.md`. If the project already has one, merge the sections. Do not overwrite project rules.
3. Build the graph in that project: `graphify update .`.
4. **Update the target profile** in `compatibility-checker.md` and in the rule list at the top of `pre-commit-check.js` to match that project's stack. The current rules are for an ES5, React 15, Fabric 5 SPFx project. A React 18 or Node project needs different rules, or none.
5. Start a session and run a small task to confirm the lookup, the hooks, and the mode switch work.

The scripts take paths from the project they run in (`CLAUDE_PROJECT_DIR`, or the current folder), so they need no changes for a new location.

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Hook never fires | Settings file created after session start | Open `/hooks` once, or restart Claude Code. |
| Hook never fires | Invalid JSON in `settings.json` | Run the validation command in section 8, step 5. |
| `graph.json` not found | Graph not built | `graphify update .` |
| `graph-deps.js` lists nothing | File not indexed, or wrong path | Check the path. Confirm the extension is indexed. Rebuild the graph. |
| Graph rebuild skipped after an edit | Whitespace-only change, or a non-code file | Expected. Edit a code line, or run `graphify update .` by hand. |
| Commit blocked with `es5-array-methods` | Forbidden ES2015 method | Rewrite with `indexOf` or a loop, then retry. |
| Obsidian vault missing | `graphify export obsidian` failed | Run it by hand and read the error. The vault is in `graphify-out/obsidian/`. |
| `git commit` check silent | Not a git repo, or nothing staged | Stage files first, or check files by hand. |
| Hook output is cut off | Output longer than the terminal | Run the script by hand to see the full output. |

## 11. Limits

- The compatibility check is pattern-based. It flags likely problems, and a person must read each finding. It does not compile the project.
- The graph covers structure. It does not show the content of a line. Read the source before editing.
- The post-edit hook runs `graphify update .` on the whole folder. On a large repo this takes longer; set a longer `timeout` in `settings.json` if needed.
- Modes are instructions, not hard permission boundaries (see section 4).

## 12. Control panel (UI)

Instead of editing files by hand, run the local control panel:

```
node .agent/ui/server.js
```

Open the link that the server prints (`http://127.0.0.1:4317/?k=…`). Without the key the panel only shows. It binds to `127.0.0.1` only, and rejects requests from other hosts or without the `X-Agent-UI` header. `/dashboard` shows the requests, their cost, and the latest events.

| Tab | What you can do |
|---|---|
| Overview | See the active mode, counts, graph status. Rebuild the graph. Copy the launch command. |
| Modes | Switch the active mode. Read mode files. Ask for a new mode (a request). |
| Skills | Search, edit, and delete skills. Ask for a new skill (a request). |
| Hooks | Enable or disable hooks, edit them, and test them with a sample payload. Ask for a new hook (a request). |
| Requests | Write a request, read and approve a plan, follow a build, pause, continue or cancel it, see its changes, change its budget. |
| Memory | Approve, renew, or revoke rules; see lessons and proposals. |
| Settings | Change the agent name, default mode, and model. |
| Check | Run the compatibility checker on chosen project files. |

### Requests (ideas the agent builds)

Modes and new hooks are not written by the panel. You describe what you want in the **Hooks**, **Modes**, or **Requests** tab. The panel saves a request in `.agent/state/requests.json`. The agent then builds it, registers it, and marks it done with a result that appears in the **Requests** tab.

The agent processes requests with `.agent/tools/requests.js`:

```
node .agent/tools/requests.js list                  pending requests
node .agent/tools/requests.js all                   every request
node .agent/tools/requests.js done <id> "<result>"  record what was built
node .agent/tools/requests.js reject <id> "<why>"   record why it was not built
node .agent/tools/requests.js plan <id> <folder>    submit the plan of a project for approval
node .agent/tools/requests.js watch                 one line per new request, keeps running
```

Pending requests reach the agent through the inbox hook, at the start of a session and with every prompt.

### Deleting

- **Skills:** the trash icon next to each skill, or the delete button in its editor.
- **Hooks:** the delete button on each custom hook. Built-in hooks can only be disabled. If a custom hook's script is in `.agent/hooks/custom/`, the script is deleted too. Scripts elsewhere are never deleted.
- **Requests:** the cancel button on a pending request.

What the panel writes:

- `.agent/state/agent.json`: agent name, active mode, model.
- `.agent/state/hooks.json`: the hook registry. Built-in hooks can be disabled but not deleted.
- `.claude/settings.json`: the `hooks` section is rebuilt from the registry. `model` is set only when you pick one. Other keys are kept. If the file is not valid JSON, the panel refuses to write.
- `.agent/skills/*.md` and `.agent/modes/*.md`: the skill and mode files.
- `CLAUDE.md`: the blocks between `<!-- agent-ui:... -->` markers are regenerated on every save. Edit text outside those markers by hand.

Notes:

- Hook changes take effect in a new session, or after `/hooks`, as with any settings change.
- The panel does not start Claude Code for you. It shows the command to run.
- To regenerate the managed files without starting the panel: `node .agent/ui/server.js --sync`.
- Set `AGENT_ROOT` to point the panel at another project, and `AGENT_UI_PORT` to change the port.

## 13. Project workflow: approval, branches, review, and unattended runs

A project request moves through these states. Each step is enforced by a tool, not only by instructions.

| Status | Who moves it there | What happens |
|---|---|---|
| pending | you, in the panel | the agent writes a plan |
| awaiting_approval | agent: `requests.js plan` | you read the plan in the panel |
| approved | you, in the panel only | the worker may start |
| running / built | `worker.js run-once` | work on branch `agent/<id>` |
| reviewed | `worker.js review` | an independent review gives a verdict |
| done | `worker.js finish` | commit on the branch, only after an OK review |

Rules the tools enforce:

- The agent cannot approve its own plan. The approval command does not exist; approval is a panel endpoint.
- Every project works on its own branch, `agent/<id>`. The worker refuses to commit anywhere else.
- A request finishes only with a review verdict of OK.
- The reviewer starts with a `VERDICT:` line and ends with a json result (summary, issues, and one answer for each acceptance criterion of the plan). A result that is broken or contradicts itself is an error, and the request does not finish. The result is saved in `.agent/state/reviews/<id>.json` with the identity of what was reviewed.
- A plan may end with a section `## Acceptance Criteria`. The criteria are stored when you approve the plan.
- After the last task the whole result is checked once more (`projectCheck`). Without a `taskCheck` nothing runs, unless you put `{"autoProjectCheck": true}` in `.agent/state/quality.json`: then a project whose `package.json` has a real test script and installed packages is checked with `npm test`. It is off by default because those tests are code the build wrote. An SPFx project also gets the ES5 / React 15 / IE11 rules on the files the build changed (`compat`). A failure stops the request.
- Set `taskCheck` (`npm-test` or `node-test`) on a request with a task plan to run the project's tests after each task, in the serial and the parallel build. A failed check gets one repair attempt with a stronger model.
- A review does not change the project's git index. The files are staged only by `finish`.
- Permissions in `.claude/settings.json` deny `git merge`, `git rebase`, `git reset --hard`, recursive deletes, and reading `.env` or `.pem` files.
- The worker never pushes or merges. Review the branch in git and merge it yourself.

### When a build stops in the middle

- `node .agent/tools/worker.js status <id>` shows where a request is and whether its worker is alive.
- `worker.js recover` marks a build whose worker died as interrupted. `run-once` does this first, and never restarts such a build on its own.
- `worker.js resume <id>` continues a paused or interrupted build after the tasks that are completed.
- `worker.js pause <id>` stops a running build after the task it is on. `worker.js cancel <id> "<reason>"` cancels a request; its branch is kept.
- `worker.js budget <id> <calls>` limits how many model calls a request may make (0 lifts the limit). A build that reaches the limit pauses before the next task; raise the budget, then `resume`. `.agent/state/budget.json` (`{"maxModelCalls": 40}`) sets a limit for every request.
- The control panel has the same three controls on each request card (pause, continue, cancel), and shows the acceptance criteria, quality checks and review result there. They need the session link, like approving a plan. A built or reviewed request has a "show changes" button, and a request that stopped on its budget has a button to change it.

### Running without an open session

`.agent/tools/run-worker.bat` builds the first approved request. To run it every five minutes with Windows Task Scheduler, run this once in a terminal, replacing the path:

```
schtasks /Create /SC MINUTE /MO 5 /TN "Agent 009 worker" /TR "\"D:\Ai2026Lab\MySubAgent\.agent\tools\run-worker.bat\""
```

Remove it with `schtasks /Delete /TN "Agent 009 worker" /F`. Review and merge are separate commands: `worker.js review <id>`, then `worker.js finish <id>`. Run them yourself, or schedule them the same way.

## 14. Token efficiency: model routing and the prompt cache

Two mechanisms keep cost down on large projects. Both were measured on this machine before they were built.

### Model routing

`node .agent/tools/route.js "<task>" <files>` shows the model a task gets. The worker uses it for every build: Haiku for small mechanical work, Sonnet for ordinary features, Opus for architecture, security, planning, and review. A failed build is retried once with the next model up. Model identifiers live in `.agent/state/models.json`.

### Prompt cache

Most of every call is fixed context (Claude Code's own instructions, `CLAUDE.md`, tools): about 46,000 tokens in a measured call, against 2 tokens of actual question. That fixed part is cached, but only while it stays byte-identical. Measured results with a small Haiku call:

| Case | Read from cache | Written to cache | Cost |
|---|---|---|---|
| Fixed part changed | 0 | 47,276 | $0.0096 |
| Same fixed part again | 28,668 | 18,357 | $0.0041 |

What the agent does to keep the fixed part stable:

- `CLAUDE.md` holds only what rarely changes (modes, skills, hooks). The active mode and pending requests reach the agent through the inbox hook, at the end of the context.
- The panel rewrites `CLAUDE.md` and `settings.json` only when their content actually changes.
- The worker sends its fixed rules from `.agent/prompts/*.md` with `--append-system-prompt-file`, and puts only the task in the message.
- Every run's real token use (input, cache read, cache write, output, cost, model) is recorded on the request and shown in the panel.

Rule: do not edit `CLAUDE.md`, `.agent/skills/*`, or `.agent/prompts/*` during a coding task. Batch those edits between tasks.

## 15. Memory: lessons, proposals, and approved rules

The agent learns from its own failures, and you decide what becomes a rule. Data is in `.agent/memory/` (per machine, not committed).

| File | Written by | Purpose |
|---|---|---|
| `lessons.jsonl` | `memory-distiller.js` | What a blocking review or a failed check taught. Never sent to the agent. |
| `proposals.json` | `memory-distiller.js`, then the panel | A rule suggested when the same lesson is seen twice. Waits for you. |
| `decisions.jsonl` | The control panel only | Rules you approved. Each line is signed. |

How it works:

1. After a review with `VERDICT: BLOCKER`, the worker asks the cheapest model (no tools) for at most three lessons. After a failed quality check, it records the first failing line with no model call.
2. A lesson seen twice becomes one proposal in the panel's **الذاكرة** tab. You can edit the rule, approve it, or reject it. You can also add a rule yourself.
3. An approved rule lasts 90 days by default. It is sent only where it fits its scope (request kind, project, files): at session start and when the set changes through the inbox hook, and in the worker's build message. At most five rules, the most specific first.
4. A file with a repeated lesson is routed one step harder by `route.js`.
5. A rule whose lesson comes back after approval is marked "لم تمنع التكرار" in the panel, so you can rewrite or revoke it.

Safeguards:

- Rules are text in the context. They cannot change a permission, the plan approval, or the review, and a rule that mentions these is refused.
- Decisions are signed with a key in `~/.agent009/memory.key`, outside the project. A line written to `decisions.jsonl` any other way is ignored and counted in the panel. Direct `Edit` and `Write` to that file are also denied in `.claude/settings.json`.
- Every change in the panel (a request, an approval, a rule, a hook, a mode, a setting) needs the session link that the panel prints in its own window when it starts (`http://127.0.0.1:4317/?k=…`). Open the panel from that link. The link changes at each start. Without it the panel only shows.
- A plan is approved after you opened it in the panel. If the plan file changed since you read it, the approval is refused and the panel asks you to read it again.
- Limit: the agent runs as the same Windows user. A deliberate shell command could read the key or start another panel. The safeguards stop accidents and casual self-approval, not a determined process.
- The memory tab shows how often each rule was given to a build. A rule that ends within two weeks, or has ended, has a renew button (90 more days); a revoked rule is added again instead.
- The installer does not copy `.agent/memory/` to other projects.

To learn again from a recorded review by hand: `node .agent/tools/memory-distiller.js <request-id>`.

## 16. Desktop companion

A small 3D character that stands on the Windows taskbar and shows agent 009's real activity. Start it with `companion/start-companion.bat`, or `node companion/scripts/start.js`. Add `--demo` to preview every state.

It reads `.agent/state/events.jsonl` (written by the `companion-events` hooks during Claude Code turns) and `.agent/state/requests.json` (request status). It only celebrates when the worker finishes a request after an OK review; a turn that ends is not a success. Full details, settings, and limits: `companion/README.md`.
