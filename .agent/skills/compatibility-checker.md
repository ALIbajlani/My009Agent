# Skill: compatibility-checker

## When to use

Use this skill whenever you write, edit, or review code for the target runtime (ES5, React 15.6.2, Office UI Fabric React 5.x, IE11-safe CSS, RTL-safe layout), and before any commit.

Enforce the target runtime constraints on every code change. The code must run in IE11 / legacy Edge, on React 15.6.2, with Office UI Fabric React 5.x (the Fluent UI 5 line).

## Target profile

| Layer | Target | Notes |
|---|---|---|
| Syntax | ES5 output | `tsconfig` `target: es5`. TypeScript syntax is fine; the runtime must be ES5. |
| Browser | IE11 and legacy Edge | Runtime polyfills are not assumed. |
| UI library | React 15.6.2 | Class components only. No hooks. No Fragments. |
| Component library | Office UI Fabric React 5.x (`office-ui-fabric-react`) | Not `@fluentui/react` (v8+). Icon names must exist in v5. |
| Direction | RTL (Arabic) and LTR (English) | Logical CSS properties only. |

Confirm the profile against the target project's `package.json` and `tsconfig.json` before relying on it. If the project differs, update this table and the rules in `.agent/hooks/pre-commit-check.js` together.

## Hard rules

Each rule has an ID that `pre-commit-check.js` reports. A violation blocks `git commit`.

| ID | Forbidden | Use instead |
|---|---|---|
| `es5-array-methods` | `.find`, `.findIndex`, `.includes`, `.flat`, `.flatMap` | `indexOf`, a `for` loop |
| `es5-array-from` | `Array.from` | `Array.prototype.slice.call`, a loop |
| `es5-object-statics` | `Object.assign`, `Object.entries`, `Object.values` called directly | a copy loop. Object spread (`{ ...a }`) is safe: TypeScript downlevels it. |
| `es5-string-methods` | `startsWith`, `endsWith`, `padStart`, `padEnd`, `repeat` | `indexOf`, `substring`, a loop |
| `es5-number-statics` | `Number.isNaN`, `Number.isInteger` | `isNaN(x)`, `x % 1 === 0` |
| `no-set-map` | `new Set`, `new Map`, `new WeakSet`, `new WeakMap` | an object keyed by a `#`-prefixed string, tested with `seen[key] !== true`. The `#` prefix stops keys such as `constructor` from resolving on the prototype. |
| `react15-fragments` | `<>...</>` and `<Fragment>` | a `<div>` or `<span>` wrapper |
| `react15-hooks` | `useState`, `useEffect`, `useRef`, `useContext`, `useMemo`, `useCallback`, `useReducer` | a class component with `this.state` |
| `react15-newer-api` | `React.memo`, `React.lazy`, `React.forwardRef`, `React.createContext`, `Suspense`, `createPortal`, `getDerivedStateFromProps` | React 15 equivalents. Check the React 15 docs first. |
| `fluent-v5-imports` | `from '@fluentui/...'` | `from 'office-ui-fabric-react'` |
| `css-hex-alpha` | `#RRGGBBAA` | `rgba(r, g, b, a)`. An 8-digit hex invalidates the whole declaration. |
| `css-unitless-flex-basis` | `flex: '1 1 0'` | `flex: '1 1 0%'` |

## Soft rules (warnings; fix in the change unless there is a reason not to)

| ID | Pattern | Use instead |
|---|---|---|
| `rtl-logical-props` | `marginLeft`, `paddingRight`, `left:` / `right:` offsets, `textAlign: 'left'` | `marginInlineStart`, `paddingInlineEnd`, `insetInlineStart`, `textAlign: 'start'` |

Manual checks that the hook does not cover:

- **Focus ring.** Do not write `:focus { outline: none }` alone. Pair it with a visible `:focus:not(:focus-visible)` style, or keep the default ring.
- **Icons.** Confirm each icon name exists in the installed Fabric 5 icon set. A wrong name renders blank, with no error.
- **Polyfills.** Do not add a polyfill to make a forbidden API work. Rewrite the code, or ask the user to approve the dependency.

## Procedure

1. **Before editing,** note which rules apply to the target files (for example, RTL matters only for UI files).
2. **While editing,** avoid the forbidden APIs above. Do not write code and check it later.
3. **After editing,** run the checker on the changed files:
   ```
   node .agent/hooks/pre-commit-check.js <changed files...>
   ```
   Exit 0 means no errors. Warnings still need a decision.
4. **Before a commit,** the PreToolUse hook runs the same check on staged files. Fix every error. Do not bypass the hook with `--no-verify`.
5. **Report.** State which files were checked, which rules fired, and what changed to fix them. If you could not check a rule (for example, icon names need a running build), say so.

## Limits

- The hook is pattern-based. It can flag `.find(` on a string and miss a call through an alias. Read each finding before you accept or dismiss it.
- The check does not compile the project. Run the project's build (for example `gulp build` in the SPFx project) for type and bundle errors.
- Dynamic property access such as `obj['find']` is not caught.
