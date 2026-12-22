# Agent 009 desktop companion

A small 3D character that stands on the Windows taskbar and shows what agent 009 is really doing: thinking, running a tool, typing, waiting, asking for your approval, succeeding, or failing.

It is a separate Electron app. It reads the agent's activity from local files and never changes how the agent works.

## Run it

| Way | Command |
|---|---|
| Double-click | `start-companion.bat` |
| Terminal (any Node version) | `node scripts/start.js` |
| Preview every state with sample events | `node scripts/start.js --demo` |
| Print every state change | add `--log-state` |
| Follow another agent project | add `--agent-root=D:\path\to\project` |

`ELECTRON_RUN_AS_NODE` must not be set, or Electron starts as plain Node and shows no window. VS Code sets it for its terminals. Both launchers above clear it.

To stop it: right-click the character, then **خروج**; or use the tray icon.

## What you see

| The agent | The character |
|---|---|
| Nothing to do | Stands and breathes; walks along the taskbar if wandering is on; sleeps after the idle time |
| A new message or a request starts | Thinks, with a "…" bubble |
| Runs a tool (Bash, Read, Grep...) | Works |
| Edits or writes a file | Types on a small laptop |
| A request waits for review or the worker | Waits, tapping a foot |
| Needs your permission, or a plan waits for approval | Waves, with an orange "!" bubble, until the agent moves on |
| A request finishes after an OK review | Celebrates once, with a green "✓", then returns to idle |
| A build fails, or the review finds blockers | Shakes its head, with a red "!", then returns to idle |
| The agent's state folder cannot be read | Shows "غير متصل"; never celebrates |

A Claude Code turn that ends is **not** shown as success. Only a request that the worker finishes after an OK review is.

With several tasks at once, the character shows the one that needs you first, then the newest running task, then waiting tasks. A "+N" badge counts the others.

## How it connects to the agent

```
Claude Code session ── hooks ──► .agent/state/events.jsonl ──┐
                                                            ├──► companion (reads only)
Control panel / worker ───────► .agent/state/requests.json ──┘
```

- **`.agent/hooks/companion-events.js`** runs on `UserPromptSubmit`, `PreToolUse`, `Notification`, and `Stop`. It appends one JSON line per moment. It stores no prompt text, never blocks the agent, and keeps the file under 512 KB.
- **Request status changes** (running, built, reviewed, done, failed, awaiting approval, rejected, cancelled, and a build that is paused or interrupted) are read from `requests.json`.
- **No network.** The companion opens no port and runs no commands for the agent.

Event format, one JSON object per line:

```json
{ "type": "agent.status", "taskId": "<session id or req:<id>>", "timestamp": 1792843200000,
  "state": "working", "activity": "Edit", "message": "", "source": "claude-code" }
```

Types: `task.started`, `task.progress`, `task.waiting`, `task.completed`, `task.failed`, `task.cancelled`, `task.ended` (turn ended, not success), `agent.status`, `agent.needs_input`. The contract is documented in `src/shared/events.js`.

## Interaction

- **Hover** the character: a tooltip shows its state and the current tool or task.
- **Click** it: a menu with the state, the current task, the connection, and these actions: open the control panel, stop or resume wandering, pause the character, pin it in place, settings, disable clicks for 5 minutes, hide, exit.
- **Drag** it: it lands on the bottom of the screen where you drop it.
- **Tray icon**: show or hide the character, re-enable clicks, open the panel, exit.

Clicks pass through the window everywhere except over the character. The page tracks the pointer and asks for clicks only while it is over the character or its bubble.

There is no "cancel task" item: the agent has no way to cancel a running task from outside.

## Settings

Saved in Electron's user data folder as `companion-settings.json`, and checked before use:

size, walking speed, motion (full, reduced, off), wandering, pinned position, sleeping when idle and after how long, visibility, the 3D model, a Windows notification on success, and sounds: on or off, and the volume (quiet, medium or loud).

## The character

The main character is the CuteBot (`assets/characters/MySubAgent_CuteBot_Animated.glb`). The battle droid (`BattleDroidAero.glb`) stays available in the menu. Its body, gun pods, legs and glow are moved by the agent's state; see `assets/characters/README.md` for the part names it relies on.

## Code layout

```
src/shared/events.js           event contract and validation
src/main/main.js               Electron main: window, tray, menu, IPC, walking, wiring
src/main/state-controller.js   agent events -> one companion state (the only place this happens)
src/main/agent-events.js       reads events.jsonl and request status changes
src/main/movement.js           taskbar edge, walking inside the work area
src/main/settings.js           validated settings
src/main/icon.js               tray icon, drawn in code
src/preload/bridge.js          the small API the page gets (contextIsolation, sandbox)
src/renderer/                  page, Three.js scene, model loading, animator, procedural poses
src/renderer/sounds.js           a tone for each state, made in code, played with Web Audio
src/renderer/droid-rig.js      moves the droid's named parts from the pose
```

## Tests

```
node test/run-all.js        (Node 20 or newer)
```

The tests cover the state controller, event reading, request changes, settings, movement, poses, the glow colours, clip matching and fallbacks, the droid and trooper rigs, the sound tones, and the hook.

## Known limits

- **Above the taskbar.** The window uses the highest "always on top" level Electron has. Windows can still draw the taskbar, the start menu, or flyouts above it.
- **Taskbar position** is found from the gap between the screen and its work area. An auto-hidden taskbar leaves no gap, so the character stands on the screen bottom.
- **Other monitors:** the character walks on the monitor it is on; drag it to move it to another one.
- **Hit area** is the character's bounding box plus a small margin, not its exact outline.
- **Menus** are Windows native menus, so their layout is left-to-right even with Arabic labels.
- **Hook cost:** the PreToolUse hook starts Node for every tool call, adding a few tens of milliseconds each.
- **Hook loading:** new hooks apply in a new Claude Code session, or after `/hooks`.
