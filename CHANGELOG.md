# Changelog

## 2.0.1 — 2026-12-22

Fixes from a review of the whole agent. No new feature.

### Behaviour that changed

- **The panel needs its session link for every change**, not only for approvals. Open the link that the
  server prints when it starts (`http://127.0.0.1:4317/?k=…`). Without it the panel is read-only and a
  change answers 403. The key is no longer a cookie: the page keeps it and sends it as a header, so a
  page on another local port cannot use it.
- **A plan is approved only after you opened it.** The panel sends the hash of the plan you saw, and the
  server refuses the approval when the plan file changed since.
- `worker.js run-once` passes over a request that cannot start, and says why: its plan file changed
  after the approval, or its folder still holds the uncommitted work of another request.
- A review is refused when the folder is on another branch, when the build changed nothing, or when
  files changed while the reviewer ran. `finish` refuses when a commit hook of the project changed what
  was committed.
- A parallel build cannot be paused. A cancelled one makes no branch. One whose worker died can be run
  again with `parallel-build`.
- A revoked rule stays revoked: a later line with the same id does not bring it back.
- A broken `.agent/state/hooks.json` is reported. Before, the panel replaced it with the defaults.
- The commit check also runs for `git add … && git commit` (the named files, or every changed file when
  the command adds a folder), for file names that are not ASCII, and for a project that lives under a
  folder named `.agent` or `companion`.
- The installer copies `node-agent009.cmd`, so an installed agent finds the Node that has SQLite.
- A lock on the requests that a killed process left behind is taken over at once. Before, every command
  waited up to 30 seconds.
- The installer keeps two hooks that share a command on different events, and saves the project's
  settings as `.claude/settings.json.before-agent` when they hold a hook it cannot import.
- Default model ids: `claude-haiku-5-5`, `claude-sonnet-5-6`, `claude-opus-5-6`, `claude-fable-5-2`.

### Fixed

- A status or a hook timeout with HTML in it was put into the page as it was.
- A change that reached the database and not `requests.json` could later be lost to the old file.
- A parallel task failed when it declared a file and did not create it.
- A hook test that ran too long kept its request open on Windows.
- A parallel build whose worker died while git was making a worktree could not be cleaned up.
- A broken `hooks.json` no longer stops a build after its state was already stored.
- Dead code removed: unused helpers, exports, style rules, and byte-order marks in six files.
- The panel's server no longer has the two routes that created a skill or a hook directly. The page
  never called them: a new skill or hook is a request that the agent builds.
- Removed `AgentName.txt` (no code read it) and the generated wiki in `.qoder/`.
- Phase 04 of the plan (the git helpers and the Claude runner as modules) was done after 2.0.0 was
  written; the list under "Not in this version" below still names it.

### Known limits

- The agent runs as your Windows user. A deliberate shell command can still load the panel's code or
  start a second panel and approve a plan. The approval stops accidents, not a determined process.
- A signed rule is not tied to one project: a signed line copied from another project of yours is valid.

## 2.0.0 — 2026-12-22

Version 2 makes a build something you can trust, stop, and continue. The version is in `.agent/VERSION`,
and `node .agent/tools/doctor.js` prints it.

### Upgrading from 1.x

Run the installer again on the project: `node .agent/tools/install-agent.js <project-folder>`.
It replaces the agent's code and keeps your data: requests (`.agent/state/`), memory (`.agent/memory/`),
custom hooks, and skills you edited. Then run `node .agent/tools/doctor.js` in the project.

The request database needs a Node with `node:sqlite` (Node 22.5 or newer). On an older Node the agent
keeps working from `requests.json` alone.

### What is new

- **Request states.** One module (`.agent/tools/lifecycle.js`) changes the status of a request, under a
  state machine. A request that is being planned, built, or reviewed cannot be deleted or approved twice.
- **Plans.** A plan may list `## Acceptance Criteria`. The review answers each one.
- **Reviews.** A review gives a structured result (summary, issues, one answer per criterion). A review
  that contradicts itself counts as no review. Reviewing no longer touches the git index.
- **Quality checks.** Every build is checked the same way, serial or parallel:
  - after each task, when the request has a `taskCheck`;
  - once on the whole result after the last task: the request's `taskCheck`, or, when you turn on
    `autoProjectCheck`, `npm test` for a project that has a real test script;
  - an SPFx project also gets the ES5 / React 15 / IE11 rules on the files the build changed;
  - a parallel build checks the merged result before it creates the request branch.
- **Storage.** Requests are stored in SQLite (`.agent/state/agent009.db`); `requests.json` stays as a
  mirror you can read. `node .agent/tools/db.js status | export`.
- **Recovery.** A build whose worker died is found and marked interrupted. It is never restarted on its
  own. `worker.js resume <id>` continues after the tasks that are done.
- **Pause, cancel, budget.** `worker.js pause | resume | cancel | status | budget`. A request may have a
  limit on model calls; a build that reaches it pauses.
- **Control panel.** Each request card shows the acceptance criteria, the quality checks, the review,
  the budget, and the changes of the build, with buttons to pause, continue, cancel, and change the budget.
- **Memory.** A rule can be renewed before or after it expires. The panel shows how often each rule was
  given to a build.
- **Companion.** A paused, interrupted, or cancelled build is shown as what it is.
- **Doctor.** `node .agent/tools/doctor.js` checks the version, Node, git, the Claude command, the hooks,
  the state, and the database. It changes nothing.

### Behaviour that changed

- With `{"autoProjectCheck": true}` in `.agent/state/quality.json`, a request without a `taskCheck` is
  tested at the end when its project has a real `npm test` script and installed packages. A failing test
  stops the request. It is off by default, because the tests are code that the build wrote.
- Checks run with `CI=true`, so a test runner that watches for changes runs once.
- A build without a task plan now runs its `taskCheck`. Before, the check was recorded as skipped.
- The agent's launcher (`node-agent009.cmd`) points to Node 24.

### Not in this version

Planned and left out (the planning documents and the phase reports were in `development/`, which is
now only in the git history, up to commit `fd15313`):
the core refactoring (phase 04), lint/build/coverage stages, a context builder and routing history,
success memory, live push to the panel, new companion animations, a benchmark suite.

### Known limits

- Pause, cancel and the budget act between tasks, not in the middle of one.
- A parallel build cannot be resumed and does not check the budget.
- The control panel changes of this version were tested through its code and its HTTP routes, not in a
  browser.
- No build of this version was run with the real Claude command in the tests; they use a stand-in.
