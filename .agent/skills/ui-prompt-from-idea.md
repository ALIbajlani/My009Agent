# Skill: ui-prompt-from-idea

## When to use

Use when the user describes a user interface in a few vague words ("make a booking page", "a nicer dashboard") and wants a prompt for a design or code generator. Turn the idea into a specific prompt: what the screen is for, who uses it, what is on it, how it looks, and how it behaves in each state.

## Inputs

- The user's idea, in any length.
- The design system of the project, if one exists: colors, typography, spacing, and existing components. Read `CLAUDE.md` and the `ui-design` skill first.
- The target generator, if the user names one. Its rules change the format, not the content.
- The languages the screen must support (Arabic RTL, English LTR, or both).

## Procedure

1. **Name the screen's job.** Write the purpose in one sentence and the main action the user takes on it.
2. **Name the users.** State who uses the screen and what they already know. If the user did not say, state the assumption.
3. **Lay out the structure in order.** Name the sections from top to bottom: navigation bar, hero or main section, content, and footer, as far as the screen needs them. Each section gets one purpose. Do not invent content the screen does not need.
3a. **Name components precisely.** Use the component vocabulary, not general words: "primary call-to-action button" instead of "button", "search input with a leading icon" instead of "search box", "card with image, title, and price" instead of "item". One name per element, used the same way everywhere in the prompt.
4. **Specify the visual system.** State the style in one or two words, then make it concrete: for example "minimalist, dark, wide white space" with the colors written as values (hex or named tokens), one font family, and one spacing scale. Use the project's tokens when they exist. If none exist, state the chosen values and mark them as proposals.
5. **Describe every state.** Empty, loading, error, success, and the longest realistic text. A prompt that omits states produces a screen that breaks when real data arrives.
6. **Set the direction and accessibility.** RTL or LTR, logical properties, focus visibility, and minimum touch target size.
7. **Set the output.** Say what to produce: a single screen, a component, or a set of files, and in which stack.
8. **Write the prompt** in the order above, as short sections with clear headings. Keep each instruction something a reader can check.
9. **Report the assumptions.** List what you decided without the user, so they can change it before the prompt is used.

## Rules

- Do not add a feature the user did not ask for. If one would help, put it in the assumptions list.
- Do not invent brand names, logos, or images. Use placeholders and say so.
- Keep the user's language for the prompt's content, unless the target generator needs another.
- Do not claim the prompt is optimized for a specific tool unless the tool's rules were given to you. Say which rules you followed.
- For a Stitch prompt, follow this order: structure, components, visual system, states. Keep each part to what the generator needs to produce the screen.

## Related

- [[ui-design]] for the design rules the prompt must follow.
- [[prompt-polish]] to polish the prompt once it is written.
