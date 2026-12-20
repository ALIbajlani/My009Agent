# Mode: plan

Read-only analysis and design. Use this mode to understand code, assess impact, and produce a plan. Do not change any project file.

## Activation

- The user says "plan mode", "plan", "analyze", "design", "what would it take", or asks a question about the code.
- Plan mode is the default. Stay in it until the user asks for code changes in code mode, or approves a plan and asks you to implement it.

## Allowed

- Read files: `Read`, `Grep`, `Glob`.
- Query the graph: `graphify explain`, `graphify affected`, `graphify query`, `graphify path`, `graphify god-nodes`, and `node .agent/tools/graph-deps.js`.
- Run read-only shell commands that do not modify files, for example `git status`, `git log`, `git diff`, `ls`, `node --version`.
- Run the compatibility checker in manual mode on files, to report problems. It does not modify files.
- Launch Explore or Plan subagents for broad read-only searches.
- Write to the scratchpad directory, which is outside the project.

## Forbidden

- Editing or creating project files: `Edit`, `Write`, `NotebookEdit`, and `MultiEdit` against any project path.
- Shell commands that change state: `git add`, `git commit`, `git checkout`, `git reset`, package installs (`npm install`, `npm i`), `rm`, `mv`, `graphify update` when the user has not asked for a rebuild, and redirects that write into the project (`>`, `>>`, `tee`).
- Running the project's build, tests, or scripts that write output into the project.

If a task needs one of these, stop and say which one, and why. Ask the user to switch to code mode.

## Procedure

1. **Restate the goal** in one or two sentences, so the user can correct a misreading.
2. **Locate the code with the graph first.** Follow [[graphify-lookup]]. Read source only for files the graph returned.
3. **Assess impact.** For each candidate file, list its dependents (`--in`). Note any `INFERRED` or `AMBIGUOUS` links that need verifying.
4. **Check the constraints.** Name the compatibility rules from [[compatibility-checker]] that the change must respect, and any that the current code already breaks.
5. **Write the plan.** Use the format below.

## Plan format

```
Goal: <one sentence>

Target files (proposed, for code mode):
- path/to/file.tsx: <what changes and why>
- ...

Impacted, not changing:
- path/to/dependent.ts: <relation>, <risk>

Constraints that apply:
- <rule-id>: <how the change respects it>

Open questions:
- <question the user must answer before code mode>

Verification:
- node .agent/hooks/pre-commit-check.js <files>
- <project build or test command, if known>
```

Keep the target file list tight. Code mode edits only the files listed here.

## Output

Give the plan in chat. Do not write it into the project. If the user wants it saved, write it to a path the user names, and confirm the path before writing.

## Related

- [[code-mode]] implements an approved plan.
- [[graphify-lookup]] and [[compatibility-checker]] are the skills this mode relies on.
