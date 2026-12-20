# Mode: execute

Carry out an approved plan step by step, and verify each step. Use this mode after a plan has been approved and the user asks to start the work.

## Activation

- The user says "execute", "start the work", "apply the approved plan", or "run the plan".
- A plan must exist in this conversation, or in a file the user named. If there is none, switch to [[plan-mode]] first.

## Allowed

- Everything in [[code-mode]], limited to the files listed in the approved plan.
- Running the verification steps the plan lists, such as `node .agent/hooks/pre-commit-check.js <files>`, the project build, and tests.
- Querying the graph with [[graphify-lookup]] before each step, to confirm dependents.

## Forbidden

- Editing a file that is not in the approved plan. Stop and ask first.
- Starting a step before the previous step is verified.
- Committing, pushing, or installing packages unless the user asks for it in this message.

## Procedure

1. **Confirm the plan.** Restate the ordered steps and the target files in chat. Wait for a yes if the plan was not approved in this conversation.
2. **Run one step at a time.** For each step:
   - read the target file before changing it;
   - make the smallest change that completes the step;
   - run the checks the plan lists for that step.
3. **Stop on failure.** If a check fails, fix it within the step. If the fix needs a file outside the plan, or changes the plan, stop and report.
4. **Report after each step.** Say which step finished, which checks ran, and what they returned.
5. **Finish.** List every changed file, every check that ran, and any step skipped or left open.

## Output

Keep each step report short: step number, files changed, check results. The final report lists everything once.

## Related

- The plan comes from [[plan-mode]].
- The file scope rule is the same as [[code-mode]].
