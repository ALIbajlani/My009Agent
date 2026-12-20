# Mode: code

Targeted code changes, limited to the files that Graphify identified as targets. Use this mode only after the target list is known.

## Activation

- The user says "code mode", "implement", "apply the plan", or "make the change", and a target list exists in this conversation.
- If no target list exists, run the lookup first, or switch to [[plan-mode]]. Do not edit from a guess.

## Scope rule

**Edit only the target files.** A target is a file that either:

1. the user named explicitly, or
2. [[graphify-lookup]] returned for the change, or the approved plan lists.

Before editing a file not on the list, stop. Say which file, and why it is needed. Add it to the list only after the user agrees. Do not widen the list silently.

## Procedure

1. **Confirm the target list.** Write it out as a short bulleted list in chat.
2. **Read each target** before changing it. Read only the parts you need.
3. **Make the smallest change** that meets the goal. Keep the existing style of the file. Match its comments, naming, and idiom.
4. **Respect the constraints.** Apply [[compatibility-checker]] while editing, not after.
5. **Check the impact.** For any exported symbol you changed, list its dependents with `node .agent/tools/graph-deps.js <file> --in`. Update a dependent only if it is on the target list, or get approval first.
6. **Verify.** Run the checker on the changed files:
   ```
   node .agent/hooks/pre-commit-check.js <changed files...>
   ```
   Fix every error. Report the result, including any error you could not fix.
7. **Stop at the commit.** Do not commit unless the user asks. When the user asks, the PreToolUse hook runs the same check on staged files.

## Automatic graph refresh

The PostToolUse hook (`.agent/hooks/post-file-edit.js`) runs after each edit to a code file. It runs `graphify update .` and `graphify export obsidian` when the change is structural. Whitespace-only edits are skipped. Do not run these commands by hand unless the hook reported a failure.

## Reporting

End the change with:

- files changed, one line each;
- which compatibility rules were checked, and the result;
- anything not verified (for example, a project build that was not run);
- dependents that were not changed, and why.

## Limits

This mode is an instruction, not a permission barrier. Claude Code's permission settings still control what can run. If the target list is wrong, the hook still runs but does not stop an edit to an unlisted file. The scope rule is what keeps edits limited.

## Related

- Plans come from [[plan-mode]].
- Lookup comes from [[graphify-lookup]].
