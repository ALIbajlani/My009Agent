# Skill: prompt-polish

## When to use

Use when the user asks to finalize, polish, or clean up a prompt file that another AI agent or an end user will read. Write as an AI agent would for the person who runs the prompt: clear, complete, and unambiguous, without changing what the prompt is meant to do.

## Inputs

- The prompt file, or the prompt text the user pasted.
- Who reads the final prompt: an end user, another agent, or a model with no context. If the user does not say, assume an end user who has no context beyond the prompt itself.
- Any output format the prompt must produce, if the user named one.

## Procedure

1. **Read the whole prompt.** Note its goal, its inputs, its constraints, and its expected output. Do not start editing before you know all four.
2. **Check the intent.** Write the intent in one sentence. If the prompt contradicts itself or has no clear goal, stop and ask the user what the goal is. Do not guess it.
3. **Identify what is missing.** Check for: a role, a goal, the inputs and where they come from, the steps, the output format, the length or detail expected, and what to do when the input is incomplete or unclear.
4. **Remove ambiguity.** Replace vague words ("good", "soon", "some") with observable terms. Turn implied steps into explicit ones. Put the most important instruction first.
5. **Add only what the intent needs.** Add a missing piece only when the prompt cannot work without it. Mark an assumption you had to make, so the user can change it.
6. **Keep the language.** Write the final prompt in the language of the original, unless the user asks for another. Keep names, file paths, and code exactly as they were.
7. **Verify against the checklist** below, then produce the final prompt.
8. **Report the changes.** List what you changed and why, in short points. Then give the final prompt.

## Checklist for the final prompt

- It states a role and a goal in the first lines.
- Every input it needs is named, and it says what to do if an input is missing.
- Every instruction is something the reader can do or check.
- The output format is stated, with an example when the format is not obvious.
- Nothing in it contradicts another line.
- It contains no internal notes, placeholders left unfilled, or reference to this conversation.

## Structure for prompt caching

A prompt that runs many times is cheaper when its start stays identical, because that part is read from the cache. Measured on this machine: a repeated fixed prefix cut the cost of a small call by more than half, and one changed line in the fixed part cost a full cache rewrite.

- Put the fixed part first: role, rules, output format. Keep it word-for-word the same between runs.
- Put what changes last: the task, the user input, file contents, logs, diffs.
- Never put a date, an id, a count, or a file list inside the fixed part.
- When a tool accepts a system prompt file (for example `--append-system-prompt-file`), put the fixed part there and only the task in the message.

## Rules

- Keep the original intent. Polishing changes how the prompt says things, not what it asks for.
- Do not add a feature, a constraint, or a tool that the user did not ask for.
- Do not write the output the prompt is meant to produce. Write the prompt.
- If you save the result over the original file, say so, and keep the original as a copy when the user has not already approved overwriting it.

## Related

- [[plan-mode]] when the prompt needs analysis before it can be finalized.
