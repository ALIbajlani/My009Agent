# Skill: project-builder

## When to use

Use when a project request arrives from the control panel (kind `project`), or when the user describes a whole project to build from scratch. Plan first. Build only after the user approves the plan in the control panel. Then build one verified milestone at a time, on its own git branch, and finish only after an independent review passes.

## Inputs

The request brief: goal, target users, stack, features, languages, and constraints. Any field the brief leaves out is a decision for you. Record it in the plan. Do not ask the user unless the choice would change the stack or the goal.

## Procedure

### Phase 1: plan (in this session)

1. **Read the brief.** Write the goal in one sentence. If the brief is empty or contradicts itself, reject the request with `node .agent/tools/requests.js reject <id> "<reason>"` and say what is missing.
1a. **Decide the rest yourself.** The user does not choose the stack, the users, or the features unless the brief says so. Choose the stack that fits the goal best. Propose the users and the features from the goal. Write every decision in `PLAN.md` with the reason for it, so the user can check it before approving.
2. **Choose the folder.** Use `D:\Ai2026Lab\<project-slug>` unless the brief names one. Create it. The slug comes from the request name, or from the goal in lowercase words joined by dashes.
3. **Install the agent.** Run `node D:\Ai2026Lab\MySubAgent\.agent\tools\install-agent.js <project-folder> --no-graph`.
4. **Write the plan.** Create `PLAN.md` in the project folder. It lists the stack with its reason, the users with the assumption behind them, the features, the file layout, and the milestones. Every plan includes a milestone for the client updates page: `changelog.json` holds the entries, and a page inside the project shows them as "what is new", in the languages of the brief. Each milestone is one feature or one piece of infrastructure, ends in a runnable state, and has a check that proves it works. End the plan with a section `## Acceptance Criteria`: a checkbox list of what must be true when the project is done, each one a fact a reviewer can check. The reviewer answers every criterion, and an unmet one blocks the request. Record every decision you made without the user.
5. **Submit the plan for approval.** Run `node .agent/tools/requests.js plan <id> "<project-folder>"`. Then stop. Do not build. The control panel shows the plan, and only the user can approve it there.

### Phase 2: build (after approval)

The worker runs this phase without a chat session, or you run it when the user asks in this session.

6. **Start the build.** `node .agent/tools/worker.js run-once` switches to the branch `agent/<id>` and builds the approved request there. It never works on the base branch.
7. **Build each milestone with test-driven-development.** For each one: write a failing test, watch it fail, write the smallest code that passes, run the full suite, then refactor. Apply compatibility-checker and ui-design to every screen. Check the result by running it, not only by reading the code.
8. **Tick the plan.** Mark each milestone in `PLAN.md` when its check passes.
9. **Review.** `node .agent/tools/worker.js review <id>` runs an independent review of the branch's changes. Read the verdict.
10. **Fix findings, then finish.** If the verdict is BLOCKER, fix the findings and review again. If it is OK, run `node .agent/tools/worker.js finish <id>`. It commits on the request branch. It never pushes or merges.
11. **Report.** The branch name, what was verified, what was skipped, and what the user must check by hand.

## Update requests

An update request (kind `update`) targets a project that is already finished. Its folder is in the request. First write the change plan in `UPDATES/<id>.md` inside that folder: what changes, which files, the checks, and the client-facing wording. Then run `node .agent/tools/requests.js plan <id> "<folder>"` and stop until the user approves it in the control panel. The worker builds it on a new branch `agent/<id>`, the same way as a project. Read the project first and keep what already works. Every update adds one entry to `changelog.json`, written for the client: a date, a short title, and a plain description. Then the same review and finish steps apply.

## Rules

- Never build a project before its plan is approved in the control panel.
- Never commit on the base branch. Commits go only on `agent/<id>`, and only through `worker.js finish`.
- Never push, merge, rebase, or hard-reset. Merging is the user's decision.
- Do not skip a milestone's check to move faster. A milestone that is not verified is not finished.
- Every change adds an entry to `changelog.json`, so the client can see what changed without being told.
- Do not add a dependency that the plan does not name. If you need one, add it to the plan first with its reason.
- Keep every screen usable in Arabic (RTL) and English (LTR), with logical CSS properties.
- Report honestly: list what ran, what passed, what was skipped, and what the user must check by hand.

## Related

- [[test-driven-development]] for every milestone.
- [[compatibility-checker]] for every code change.
- [[ui-design]] for every screen.
- [[execute-mode]] for the step-by-step discipline, and [[plan-mode]] for writing the plan.
