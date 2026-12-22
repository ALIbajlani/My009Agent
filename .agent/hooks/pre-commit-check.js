#!/usr/bin/env node
// Compatibility gate for the target runtime: ES5 syntax, React 15.6.2,
// Office UI Fabric React 5.x (Fluent UI 5), IE11-safe CSS.
//
// Modes:
//   PreToolUse hook  - reads the hook JSON on stdin; on `git commit` checks the
//                      staged files (or all tracked changes for `git commit -a`).
//   Manual           - node .agent/hooks/pre-commit-check.js <file...>
//
// Exit 0 = clean or warnings only. Exit 2 = errors; Claude Code blocks the commit.
'use strict';

var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');

var RULES = [
  { id: 'es5-array-methods', severity: 'error', files: /\.(ts|tsx|js|jsx)$/,
    pattern: /\.(find|findIndex|includes|flat|flatMap)\s*\(/,
    message: 'ES2015+ method (not in IE11). Use indexOf or a for loop; for String.includes use indexOf !== -1.' },
  { id: 'es5-array-from', severity: 'error', files: /\.(ts|tsx|js|jsx)$/,
    pattern: /\bArray\.from\s*\(/,
    message: 'Array.from is not in ES5. Use a for loop or Array.prototype.slice.call.' },
  { id: 'es5-object-statics', severity: 'error', files: /\.(ts|tsx|js|jsx)$/,
    pattern: /\bObject\.(assign|entries|values)\s*\(/,
    message: 'Object.assign/entries/values called directly is not polyfilled. Copy properties with a loop.' },
  { id: 'es5-string-methods', severity: 'error', files: /\.(ts|tsx|js|jsx)$/,
    pattern: /\.(startsWith|endsWith|padStart|padEnd|repeat)\s*\(/,
    message: 'ES2015 String method (not in IE11). Use indexOf, substring, or a loop.' },
  { id: 'es5-number-statics', severity: 'error', files: /\.(ts|tsx|js|jsx)$/,
    pattern: /\bNumber\.(isNaN|isInteger)\s*\(/,
    message: 'Number.isNaN/isInteger is not in ES5. Use isNaN(x) or x % 1 === 0.' },
  { id: 'no-set-map', severity: 'error', files: /\.(ts|tsx|js|jsx)$/,
    pattern: /\bnew\s+(Set|Map|WeakSet|WeakMap)\b/,
    message: 'Set/Map are not polyfilled; IE11 `new Set(arr).size` silently returns 0. Use an object keyed by a "#"-prefixed string.' },
  { id: 'react15-fragments', severity: 'error', files: /\.(tsx|jsx)$/,
    pattern: /<\/?>/,
    message: 'React fragments (<>...</>) are not supported in React 15. Wrap in <div> or <span>.' },
  { id: 'react15-hooks', severity: 'error', files: /\.(tsx|jsx|ts|js)$/,
    pattern: /\buse(State|Effect|Ref|Context|Memo|Callback|Reducer|LayoutEffect)\s*\(/,
    message: 'React hooks do not exist in React 15. Use a class component with state.' },
  { id: 'react15-newer-api', severity: 'error', files: /\.(tsx|jsx|ts|js)$/,
    pattern: /\bReact\.(memo|lazy|forwardRef|createContext|Fragment|Suspense|StrictMode|createPortal)\b|getDerivedStateFromProps/,
    message: 'API added after React 15.6.2. Check the React 15 docs before using it.' },
  { id: 'fluent-v5-imports', severity: 'error', files: /\.(ts|tsx|js|jsx)$/,
    pattern: /from\s+['"]@fluentui\//,
    message: 'Fluent UI v8+ package. This project is on Office UI Fabric React 5.x (office-ui-fabric-react).' },
  { id: 'css-hex-alpha', severity: 'error', files: /\.(ts|tsx|js|jsx|css|scss)$/,
    pattern: /#[0-9a-fA-F]{8}\b/,
    message: '8-digit hex colour (#RRGGBBAA) invalidates the whole declaration in IE11. Use rgba().' },
  { id: 'css-unitless-flex-basis', severity: 'error', files: /\.(ts|tsx|js|jsx|css|scss)$/,
    pattern: /flex\s*:\s*['"]\s*[\d.]+\s+[\d.]+\s+[\d.]+\s*['"]/,
    message: 'Unitless flex-basis in the flex shorthand is dropped. Write 0% instead of 0.' },
  { id: 'rtl-logical-props', severity: 'warning', files: /\.(ts|tsx|js|jsx|css|scss)$/,
    pattern: /\b(margin|padding|border)(Left|Right)\b|\b(margin|padding)-(left|right)\b|\b(left|right)\s*:\s*['"]?-?[\d.]|textAlign\s*:\s*['"](left|right)['"]/,
    message: 'Physical direction breaks RTL (Arabic). Use logical properties: marginInlineStart, insetInlineEnd, textAlign: "start".' }
];

function isCommentLine(line) {
  var trimmed = line.trim();
  return trimmed.indexOf('//') === 0 || trimmed.indexOf('*') === 0 || trimmed.indexOf('/*') === 0;
}

function checkFile(file, base) {
  var found = [];
  var lines;
  // The agent's own tooling (.agent/) holds the rule patterns as text, so it is not target code.
  // companion/ is an Electron app on a current runtime, so the IE11 rules do not apply to it.
  // The test is on the path inside the project: a project that merely sits under a folder with
  // one of these names (a build worktree in .agent/state, for one) is still checked.
  if (/(^|[\\/])(\.agent|companion)[\\/]/.test(path.relative(base, file))) { return found; }
  try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch (err) { return found; }

  RULES.forEach(function (rule) {
    if (!rule.files.test(file)) { return; }
    lines.forEach(function (line, index) {
      if (isCommentLine(line) || !rule.pattern.test(line)) { return; }
      found.push({ file: file, line: index + 1, rule: rule, text: line.trim() });
    });
  });
  return found;
}

function gitLines(args, root) {
  // quotepath=false: git writes a name that is not ASCII as it is, not as an escaped string.
  var result = childProcess.spawnSync('git', ['-c', 'core.quotepath=false'].concat(args), { cwd: root, encoding: 'utf8', shell: true });
  return result.status === 0 ? result.stdout.split(/\r?\n/).filter(Boolean) : [];
}

// git gives names from the top of the repository, which may be above the folder git ran in.
function git(args, root) {
  var top = gitLines(['rev-parse', '--show-toplevel'], root)[0] || root;
  return gitLines(args, root).map(function (f) { return path.resolve(top, f); });
}

function filesForCommit(command, root) {
  var staged = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR'], root);
  // Quoted text is emptied first, so the words of a commit message are not read as a command.
  var bare = command.replace(/"[^"]*"|'[^']*'/g, '""');
  var adds = bare.match(/\bgit(?:\s+-[Cc]\s+\S+)*\s+(?:add|stage)\b[^&;|]*/g);
  if (adds) {
    // `git add ... && git commit` in one command: the files are not staged yet when this hook runs.
    var named = [];
    adds.forEach(function (add) { named = named.concat(add.replace(/^.*?\b(?:add|stage)\b/, '').trim().split(/\s+/).filter(Boolean)); });
    var files = named.map(function (name) { return path.resolve(root, name); });
    var plain = files.length > 0 && named.every(function (name, i) {
      try { return name.charAt(0) !== '-' && fs.statSync(files[i]).isFile(); } catch (err) { return false; }
    });
    // Plain file names add only those files. Anything else (-A, a folder, a pattern, a quoted
    // name) may add any changed or new file, so all of them are checked.
    return staged.concat(plain ? files : git(['diff', '--name-only', 'HEAD'], root)
      .concat(git(['ls-files', '--others', '--exclude-standard', '--full-name', '--', ':/'], root)));
  }
  // `git commit -a` commits every tracked change, so check the diff against HEAD.
  if (/\s-[a-zA-Z]*a[a-zA-Z]*\b|--all\b/.test(command)) {
    return git(['diff', '--name-only', 'HEAD'], root);
  }
  return staged;
}

function format(findings) {
  return findings.map(function (f) {
    var where = path.relative(process.cwd(), f.file).split(path.sep).join('/') + ':' + f.line;
    return where + '  [' + f.rule.severity + '] ' + f.rule.id + ': ' + f.rule.message + '\n    ' + f.text;
  }).join('\n');
}

function deliver(findings, hookMode) {
  var errors = findings.filter(function (f) { return f.rule.severity === 'error'; });
  var text = format(findings) + '\n\n' + errors.length + ' error(s), ' +
    (findings.length - errors.length) + ' warning(s).';

  if (errors.length > 0) {
    if (hookMode) { console.error('Compatibility check failed. Fix these before committing:\n' + text); }
    else { console.log(text); }
    process.exitCode = 2;
    return;
  }
  if (findings.length > 0) {
    if (hookMode) { console.log(JSON.stringify({ systemMessage: 'Compatibility warnings:\n' + text })); }
    else { console.log(text); }
  }
}

function runManual(args) {
  var files = args.map(function (f) { return path.resolve(process.cwd(), f); });
  var findings = [];
  files.forEach(function (f) { findings = findings.concat(checkFile(f, process.cwd())); });
  if (findings.length === 0) { console.log('Compatibility check: clean (' + files.length + ' file(s)).'); return; }
  deliver(findings, false);
}

function runHook(raw) {
  var payload;
  try { payload = JSON.parse(raw); } catch (err) { return; }
  if (payload.tool_name !== 'Bash' && payload.tool_name !== 'PowerShell') { return; }

  var command = (payload.tool_input && payload.tool_input.command) || '';
  // Also matches `git -C <dir> commit` and `git -c key=value commit`.
  var commit = command.match(/\bgit((?:\s+-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+))*)\s+commit\b/);
  if (!commit) { return; }

  var project = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
  var root = project;
  var dir = commit[1].match(/-C\s+("[^"]*"|'[^']*'|\S+)/);
  if (dir) { root = path.resolve(project, dir[1].replace(/^["']|["']$/g, '')); }
  // `git -C companion commit` is still a commit of the project: its files keep their place in it.
  var inside = path.relative(project, root);
  var base = inside.indexOf('..') === 0 || path.isAbsolute(inside) ? root : project;
  var findings = [];
  filesForCommit(command, root).forEach(function (f) { findings = findings.concat(checkFile(f, base)); });
  deliver(findings, true);
}

if (process.argv.length > 2) {
  runManual(process.argv.slice(2));
} else {
  var data = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', function (chunk) { data += chunk; });
  process.stdin.on('end', function () { runHook(data); });
}
