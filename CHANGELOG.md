# Changelog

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

Planned in `development/` and left out, each with its reason in `development/reports/`:
the core refactoring (phase 04), lint/build/coverage stages, a context builder and routing history,
success memory, live push to the panel, new companion animations, a benchmark suite.

### Known limits

- Pause, cancel and the budget act between tasks, not in the middle of one.
- A parallel build cannot be resumed and does not check the budget.
- The control panel changes of this version were tested through its code and its HTTP routes, not in a
  browser.
- No build of this version was run with the real Claude command in the tests; they use a stand-in.
