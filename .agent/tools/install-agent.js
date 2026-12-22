#!/usr/bin/env node
// One-step installer. Copies the agent into a project and merges it with the project's own files.
//
//   node .agent/tools/install-agent.js <project-folder> [--no-graph]
//
// What it does:
//   1. copies .agent/ (not runtime state, not custom hook scripts), AGENT_GUIDE.md and node-agent009.cmd
//   2. keeps the project's own hooks: each one becomes a managed entry in the registry
//   3. adds an agent section to CLAUDE.md, without touching the project's existing text
//   4. syncs .claude/settings.json and the managed blocks in CLAUDE.md
//   5. adds the generated folders to .gitignore (only the lines that are missing)
//   6. builds the knowledge graph (skipped with --no-graph)
//
// Running it twice is safe: nothing is duplicated.
'use strict';

var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');

var SOURCE = path.resolve(__dirname, '..', '..');
var SKIP = ['.agent/state', '.agent/memory','.agent/hooks/custom', '.agent/ui/test'];
// node-agent009.cmd names the Node that has SQLite. Without it the installed agent keeps its
// requests in requests.json only, and its messages point at a launcher that is not there.
var EXTRA_FILES = ['AGENT_GUIDE.md', 'node-agent009.cmd'].filter(function (rel) { return fs.existsSync(path.join(SOURCE, rel)); });
var IGNORE_LINES = ['node_modules/', '.env', 'graphify-out/', '.agent/state/', '.claude/settings.local.json'];
// Broad rules that suit this repository only. Another project grants them itself.
var NOT_SHARED = ['Read', 'Edit', 'Write', 'Bash(git checkout *)', 'Bash(git add *)'];
var SECTION_START = '<!-- agent-install:start -->';
var SECTION_END = '<!-- agent-install:end -->';
var SECTION = [
  SECTION_START,
  '## Agent 009',
  '',
  'This project uses the local agent in `.agent/`. Full guide: [AGENT_GUIDE.md](AGENT_GUIDE.md).',
  '',
  '- Open the control panel with `node .agent/ui/server.js`, then open the link it prints (it has `?k=`). Without that link the panel only shows.',
  '- Describe new modes, hooks, or skills in the panel\'s request inbox. The agent builds them.',
  '- At the start of a session, start a Monitor on `node .agent/tools/requests.js watch`.',
  '- Use the knowledge graph before reading source: `node .agent/tools/graph-deps.js <file> [--in]`.',
  SECTION_END
].join('\n');

function usage() {
  console.error('Usage: node .agent/tools/install-agent.js <project-folder> [--no-graph]');
  process.exit(1);
}

function fail(message) {
  console.error('Install failed: ' + message);
  process.exit(1);
}

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function isSkipped(rel) {
  return SKIP.some(function (skip) { return rel === skip || rel.indexOf(skip + '/') === 0; });
}

// Lists files under dir as forward-slash paths relative to SOURCE.
function listFiles(dir, rel, out) {
  fs.readdirSync(dir).forEach(function (name) {
    var full = path.join(dir, name);
    var relPath = rel ? rel + '/' + name : name;
    if (isSkipped(relPath)) { return; }
    if (fs.statSync(full).isDirectory()) {
      listFiles(full, relPath, out);
    } else {
      out.push(relPath);
    }
  });
  return out;
}

// Skills and modes belong to the project once installed, so a reinstall never overwrites them.
// Code (panel, hooks, tools) is always updated to this version.
function keepsProjectCopy(rel) {
  return /^\.agent\/(skills|modes)\//.test(rel);
}

// The installed version: text for a version file, '' for an install that has none, null for no install.
function versionOf(folder) {
  if (!fs.existsSync(path.join(folder, '.agent', 'tools'))) { return null; }
  try { return fs.readFileSync(path.join(folder, '.agent', 'VERSION'), 'utf8').trim().slice(0, 40); } catch (err) { return ''; }
}

function copyAgent(target) {
  var files = listFiles(path.join(SOURCE, '.agent'), '.agent', []).concat(EXTRA_FILES);
  var copied = 0;
  files.forEach(function (rel) {
    var dst = path.join(target, rel);
    if (keepsProjectCopy(rel) && fs.existsSync(dst)) { return; }
    ensureDir(path.dirname(dst));
    fs.copyFileSync(path.join(SOURCE, rel), dst);
    copied++;
  });
  return copied;
}

function readJsonOrNull(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { return null; }
}

// Turns each hook the project already had into a registry entry, so the panel manages it
// instead of overwriting it.
function importProjectHooks(target, server) {
  var settingsFile = path.join(target, '.claude', 'settings.json');
  if (!fs.existsSync(settingsFile)) { return 0; }
  var settings = readJsonOrNull(settingsFile);
  if (!settings) { fail('.claude/settings.json is not valid JSON. Fix it, then run the installer again.'); }

  var registry = server.readHooks();
  // The same command may be registered for two events or two matchers: each is its own hook.
  function keyOf(event, matcher, condition, command) { return [event, matcher || '', condition || '', command].join('\n'); }
  var known = {};
  registry.forEach(function (h) { known[keyOf(h.event, h.matcher, h.condition, h.command)] = true; });

  var added = 0;
  var otherKinds = 0;
  Object.keys(settings.hooks || {}).forEach(function (event) {
    (settings.hooks[event] || []).forEach(function (group) {
      (group.hooks || []).forEach(function (hook) {
        if (hook.type !== 'command' || !hook.command) { otherKinds++; return; }
        var key = keyOf(event, group.matcher, hook['if'], hook.command);
        if (known[key]) { return; }
        known[key] = true;
        added++;
        registry.push({
          id: 'imported-' + Date.now().toString(36) + '-' + added,
          builtin: false,
          enabled: true,
          event: event,
          matcher: group.matcher || '',
          condition: hook['if'] || '',
          command: hook.command,
          timeout: Number(hook.timeout) > 0 ? Number(hook.timeout) : 60,
          statusMessage: hook.statusMessage || ''
        });
      });
    });
  });

  // The panel manages command hooks only, and the sync rewrites the whole hooks section. The
  // project's file is kept beside it, so a hook of another kind can be put back by hand.
  if (otherKinds > 0) {
    var kept = settingsFile + '.before-agent';
    // A copy from an earlier install does not hold a hook that was added since.
    if (fs.existsSync(kept) && fs.readFileSync(kept, 'utf8') !== fs.readFileSync(settingsFile, 'utf8')) { kept += '-' + Date.now(); }
    if (!fs.existsSync(kept)) { fs.copyFileSync(settingsFile, kept); }
    console.log('  NOTE: ' + otherKinds + ' hook(s) that are not commands are not managed by the panel and were removed. The original file is kept as ' + kept);
  }
  if (added > 0) { server.writeHooks(registry); }
  return added;
}

// Adds the agent's permission rules to the project's settings. The project's own rules stay.
function mergePermissions(target) {
  var source = readJsonOrNull(path.join(SOURCE, '.claude', 'settings.json'));
  var wanted = source && source.permissions;
  if (!wanted) { return 0; }

  var file = path.join(target, '.claude', 'settings.json');
  var settings = {};
  if (fs.existsSync(file)) {
    settings = readJsonOrNull(file);
    if (!settings) { fail('.claude/settings.json is not valid JSON. Fix it, then run the installer again.'); }
  }
  settings.permissions = settings.permissions || {};

  var added = 0;
  ['allow', 'deny'].forEach(function (kind) {
    var list = settings.permissions[kind] || [];
    (wanted[kind] || []).forEach(function (rule) {
      if (kind === 'allow' && NOT_SHARED.indexOf(rule) !== -1) { return; }
      if (list.indexOf(rule) === -1) { list.push(rule); added++; }
    });
    if (list.length) { settings.permissions[kind] = list; }
  });

  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\n', 'utf8');
  return added;
}

function addAgentSection(target) {
  var file = path.join(target, 'CLAUDE.md');
  var text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (text.indexOf(SECTION_START) !== -1) { return false; }
  var base = text.replace(/\s*$/, '');
  fs.writeFileSync(file, (base ? base + '\n\n' : '') + SECTION + '\n', 'utf8');
  return true;
}

function ensureIgnores(target) {
  var file = path.join(target, '.gitignore');
  var text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  var present = text.split(/\r?\n/).map(function (line) { return line.trim(); });
  var missing = IGNORE_LINES.filter(function (line) { return present.indexOf(line) === -1; });
  if (missing.length === 0) { return []; }
  var base = text.replace(/\s*$/, '');
  var block = (base ? base + '\n\n' : '') + '# Agent 009 (generated or private)\n' + missing.join('\n') + '\n';
  fs.writeFileSync(file, block, 'utf8');
  return missing;
}

function buildGraph(target) {
  var result = childProcess.spawnSync('graphify', ['update', '.'], {
    cwd: target, shell: true, encoding: 'utf8', timeout: 600000
  });
  if (result.error || result.status !== 0) {
    return 'skipped (graphify failed or is not installed). Run `graphify update .` in the project later.';
  }
  return 'built';
}

function main() {
  var args = process.argv.slice(2);
  var noGraph = args.indexOf('--no-graph') !== -1;
  var folder = args.filter(function (a) { return a.charAt(0) !== '-'; })[0];
  if (!folder) { usage(); }

  var target = path.resolve(process.cwd(), folder);
  if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
    fail('not a folder: ' + target);
  }
  if (target === SOURCE) { fail('the target is the agent itself. Pass the project folder.'); }

  var before = versionOf(target);
  var copied = copyAgent(target);
  var rules = mergePermissions(target);

  // Load the project's copy of the server. Its root is the project, because it is found from its own location.
  var server = require(path.join(target, '.agent', 'ui', 'server.js'));
  server.ensureState();
  var imported = importProjectHooks(target, server);
  var section = addAgentSection(target);
  server.syncAll();
  var ignores = ensureIgnores(target);
  var graph = noGraph ? 'not requested (--no-graph)' : buildGraph(target);

  console.log('Installed the agent into: ' + target);
  console.log('  version:            ' + (versionOf(target) || 'unknown') + (before ? ' (was ' + before + ')' : before === '' ? ' (was an install without a version)' : ''));
  console.log('  files copied:       ' + copied);
  console.log('  project hooks kept: ' + imported + ' (now managed from the panel)');
  console.log('  permission rules:   ' + rules + ' added (existing rules kept)');
  console.log('  CLAUDE.md section:  ' + (section ? 'added' : 'already present'));
  console.log('  .gitignore added:   ' + (ignores.length ? ignores.join(', ') : 'nothing new'));
  console.log('  knowledge graph:    ' + graph);
  console.log('\nNext: node .agent/ui/server.js   (then open http://127.0.0.1:4317)');
}

main();
