# Skill: test-driven-development

## When to use

Use for every new feature, bug fix, refactor, or behavior change in code. Write the test first, watch it fail for the right reason, then write the smallest code that makes it pass. Skip only for throwaway prototypes, generated code, and configuration files, and ask the user first.

## Inputs

- The behavior to add or fix, stated as an observable result.
- The test runner available in the project. In MySubAgent it is Node's built-in `assert`, run as a script (for example `node .agent/ui/test/control-panel.test.js`). In a project with npm, use its test script.
- The file that holds the code under test, and the existing tests next to it.

## Procedure

1. **Red: write one failing test.** Name it after the behavior, not the function. Test real code, and mock only what cannot run here (network, a browser, a paid service).
2. **Run it and confirm the failure.** The failure message must name the missing behavior (a 404 for a missing route, `undefined` for a missing field, a missing file). A syntax error, a typo, or a crash in the test harness is not a valid red. Fix the test until it fails for the right reason.
3. **Green: write the smallest change that passes.** Do not add options, refactor other code, or handle cases no test asks for.
4. **Run the whole suite.** Every earlier test must still pass, and the output must be clean, with no warnings.
5. **Refactor only on green.** Remove duplication and improve names. Run the suite again after each change.
6. **Repeat** for the next behavior.
7. **Bug fixes:** first write a test that reproduces the bug and fails. Then fix it. The test stays in the suite to prevent a regression.

## Rules

- Never write production code before a test for it has failed.
- If code was written before its test, do not keep it as a reference. Delete it, then start again from the test.
- Do not change a test to make it pass. Change the code, unless the test itself is wrong, and then say so in the report.
- A test that passes on the first run has proven nothing. Make it fail first, or find out why it passes.
- Report what was run and the result: the number passed and failed, and any test that was skipped.

## Example (this project)

Behavior: deleting a custom hook also removes its script.

- Red: add a test that registers `node .agent/hooks/custom/demo-hook.js`, deletes the hook, and asserts the file is gone. Run it. It fails with `script removed` because the file still exists.
- Green: in the delete handler, remove the script when the command matches the custom-hook pattern and the path is inside `custom/`.
- Refactor: none needed. Run the full suite.

## Related

- [[compatibility-checker]] applies to every change, including test helpers. Node 8 has no `mkdirSync` with `recursive`, so create parent directories yourself.
- [[graphify-lookup]] shows which other tests depend on the code you change.
