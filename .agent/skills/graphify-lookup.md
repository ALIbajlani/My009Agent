# Skill: graphify-lookup

Find the files a change touches by querying the Graphify knowledge graph, before opening any source file.

## When to use

Use this skill before reading source code for any dependency, impact, or location question. Use it whenever the task asks you to:

- find where something is defined, called, or used;
- find what a file depends on, or what depends on it;
- assess the impact of changing a file or symbol;
- choose the target files for a code change (required by [[code-mode]]).

Skip it only for a file the user has named explicitly and no dependency question is involved.

## Inputs

- `graphify-out/graph.json` in the project root. Build it if missing: `graphify update .` (no LLM, a few seconds for a code-only repo).
- Graph layout (verified against Graphify output):
  - top level: `nodes`, `links` (edges; not `edges`), `hyperedges`
  - node: `id`, `label`, `source_file`, `source_location` (for example `L12`), `file_type` (`code` or `concept`), `community`
  - link: `source`, `target` (node ids), `relation` (`imports`, `imports_from`, `calls`, `references`, `contains`, `method`, ...), `confidence` (`EXTRACTED`, `INFERRED`, `AMBIGUOUS`), `source_file`, `source_location`
  - `concept` nodes are external packages; their `label` is the package name.

## Procedure

1. **Make sure the graph is current.** If `graphify-out/graph.json` is missing, run `graphify update .`. If a file was edited outside Claude Code, run `graphify update .` again. The post-edit hook keeps it current for edits made in this session.

2. **Resolve the name to a node.** Use the explain command, which exits 3 when a name is ambiguous and 4 when nothing matches:
   ```
   graphify explain "DataService"
   ```
   If the result is ambiguous, pass a file path or the node id instead.

3. **Get file-level dependencies.** Use the helper tool. It prints one line per dependent file with the relations that link them:
   ```
   node .agent/tools/graph-deps.js src/services/DataService.ts        # what it depends on
   node .agent/tools/graph-deps.js src/services/DataService.ts --in   # what depends on it (impact)
   ```

4. **Get symbol-level impact when needed.** For a function or class, the reverse traversal lists the nodes affected by a change, up to a depth:
   ```
   graphify affected "formatTitle" --depth 2
   ```

5. **Open only the files you need.** Read the returned `source_file` values, and use `source_location` to jump to the line. Do not read files the graph did not return unless the user named them.

6. **Report what you found.** List the candidate files, the relation that links each one, and whether the link is `EXTRACTED` or `INFERRED`. Treat `INFERRED` and `AMBIGUOUS` links as leads to verify in source, not facts.

## Rules

- Do not rely on the graph for exact line content. It stores structure, not text.
- A file missing from the graph is a finding, not proof it does not exist. Check that it is a code type graphify indexes (`.ts`, `.tsx`, `.js`, `.jsx`, `.json`), then check the path.
- `package.json` edges show declared packages only. They do not show which files import them, except through `imports_from` edges from source files.
- Cost: the graph queries are small. Prefer them over reading several files to answer a dependency question.

## Related

- [[code-mode]] uses this skill to fix the target file list.
- [[plan-mode]] uses this skill for read-only impact analysis.
- Hook that keeps the graph current: `.agent/hooks/post-file-edit.js`.
