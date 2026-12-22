# Review and cleanup after V2 (2.0.1)

Date: 2026-12-22. Asked for as: a deep clean, a search for bugs, and fixes.

## How it was done

Three read-only reviews ran on the whole agent: security of the panel and hooks, bugs in the worker and
the core, and dead code with stale documentation. Their findings were checked in the code before a fix.
A fourth review then read the fixes themselves and found two regressions in them, which were fixed.

## Fixed

Security of the panel
- The session key was a cookie, which the browser also sends to pages on other local ports. It is now a
  header that only the panel's own page sends. `/?k=` redirects to `/#k=`.
- Only approvals needed the session. Changing a hook (a command that runs) did not. Now every change does.
- A plan could be approved without having been read, or after it changed. The approval carries the plan hash.
- A status and a hook timeout were written into the page without escaping.
- A revoked rule came back when an older signed line with its id was appended again.
- A broken `hooks.json` was replaced by the defaults without a word.

Commit check and installer
- An add and a commit in one command, a file name that is not ASCII, and a project under a folder named
  `.agent` were not checked.
- The installer dropped a hook that shared its command with another event, and removed hooks that are
  not commands without keeping them. It did not copy `node-agent009.cmd`.

Worker and core
- The uncommitted work of one request moved into the branch of the next one.
- A review could run on an empty diff, or on another branch, and pass.
- A plan changed after approval stopped the whole queue.
- An interrupted parallel build could never be run again. A cancelled one still made its branch.
- `finish` did not notice a project hook that changed what was committed.
- A change stored in the database and not in `requests.json` could be overwritten by the old file.
- A parallel task failed when it declared a file it did not need to create.
- A lock left by a killed process blocked every command for 30 seconds.

Cleanup
- Unused requires, functions, exports, constants, style rules, and byte-order marks, each confirmed by a search.
- Usage texts and header comments that named old behaviour.
- `AGENT_GUIDE.md`, `README.md`, `ARCHITECTURE_AR.md`: modes, skills, hooks, tabs, Node versions, permissions.

## Not fixed, on purpose

- The agent runs as the same Windows user. A deliberate shell command can load the panel's code, or start
  a second panel, and approve a plan. This needs a separate account or process, not code here.
- A signed rule is not tied to one project.
- A resume from the panel that the worker refuses shows no message (the panel starts the worker detached).
- Duplicated small helpers (`ensureDir`, `has`, the root resolver) in several files: left, because merging
  them changes many files for no change in behaviour.
- `.qoder/repowiki/` (87 generated files) describes the agent before V2. It is the owner's to delete or regenerate.
- `CLAUDE.md` still names `AgentName.txt` as the source of the agent's name; the code reads `agent.json`.
- The commit check reads a command's whole text, so a command that only mentions a commit in a text it
  writes is checked too.

## Verification

- `.agent/ui/test/*.test.js`: 28 files pass on Node 24 and Node 20; the 20 that run on Node 8 pass there.
- `tests/contracts` and `tests/state-machine`: 148 pass. `tests/runner-hardening.test.js`: pass.
- `companion/test/run-all.js`: 70 pass.
- `doctor.js`: READY, version 2.0.1. `.agent/state/requests.json` unchanged.
- Not verified: the panel in a real browser, a build with the real Claude CLI, the new model ids against
  the installed CLI, the Windows process-tree stop of a hook test (it needs a 60-second hang).
- Most fixes were written before their tests, so the tests were not seen failing first.
