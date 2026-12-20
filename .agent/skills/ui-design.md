# Skill: ui-design

## When to use

Use when designing, building, or improving any screen, page, or component in the UI or UX, including creating a new front-end page, upgrading the visual level of an existing interface, or reviewing a design before handoff. Do not use it for logic-only changes that have no interface.

## Inputs

- The screen or component, its purpose, and its main user.
- The current state: the existing file, a screenshot, or a Figma link if one exists.
- Languages required: Arabic (RTL), English (LTR), or both.
- Project constraints: the stack (for example React 15 / Office UI Fabric 5 in this project) and the existing colors, fonts, and components.

## Procedure

1. Read the current screen or similar components first. Reuse existing components, colors, and spacing.
2. Name the screen's main goal and its primary action. Make that action the most visible element.
3. Build the structure first (content order, then spacing), then color and type.
4. Apply direction: use logical properties (`marginInlineStart`, `paddingInlineEnd`) and `textAlign: 'start'`. Test in Arabic and English.
5. Cover the states: empty, loading, error, success, and the longest realistic text.
6. Check accessibility: color contrast, visible keyboard focus, click targets of at least 44px, and no meaning carried by color alone.
7. Run the compatibility checker on the changed files, and fix every error before reporting.

## Rules

- Never use physical direction (`left`, `right`, `marginLeft`, `paddingRight`) in UI code.
- Do not add a library or a font unless the user asks for it.
- Follow the compatibility-checker rules: ES5 output, React 15.6.2, no Hooks, no Fragments, no Set or Map.
- Use `rgba()` instead of 8-digit hex colors.
- Test every screen in both Arabic and English before reporting it done.
