#!/usr/bin/env node
// Tests for the one-step installer. Installs into temporary project folders.
//
//   node .agent/ui/test/installer.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');

var INSTALLER = path.resolve(__dirname, '..', '..', 'tools', 'install-agent.js');

// Node 8 has no mkdirSync with recursive, so create parents one by one.
function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function writeFile(root, rel, text) {
  var full = path.join(root, rel);
  ensureDir(path.dirname(full));
  fs.writeFileSync(full, text, 'utf8');
}

function readFile(root, rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function exists(root, rel) {
  return fs.existsSync(path.join(root, rel));
}

function newProject(extra) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-install-test-'));
  writeFile(dir, 'package.json', '{"name":"demo"}\n');
  writeFile(dir, 'src/a.ts', 'export const a = 1;\n');
  writeFile(dir, 'CLAUDE.md', '# Project rules\n\nUse tabs.\n');
  writeFile(dir, '.gitignore', 'node_modules\n');
  Object.keys(extra || {}).forEach(function (rel) { writeFile(dir, rel, extra[rel]); });
  return dir;
}

function install(target, flags) {
  return childProcess.spawnSync(process.execPath, [INSTALLER, target].concat(flags || ['--no-graph']), {
    encoding: 'utf8'
  });
}

// ---------- tests ----------

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('fresh project gets the agent files, settings, rules and ignores in one run', function () {
  var project = newProject();
  var out = install(project);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);

  assert.ok(exists(project, '.agent/skills/ui-design.md'), 'skills copied');
  assert.ok(exists(project, '.agent/ui/server.js'), 'control panel copied');
  assert.ok(exists(project, '.agent/tools/requests.js'), 'requests tool copied');
  assert.ok(exists(project, 'AGENT_GUIDE.md'), 'guide copied');
  assert.ok(exists(project, 'node-agent009.cmd'), 'the launcher of the application Node is copied');

  var settings = JSON.parse(readFile(project, '.claude/settings.json'));
  assert.ok(settings.hooks.PreToolUse, 'pre-tool hook registered');
  assert.ok(settings.hooks.UserPromptSubmit, 'inbox hook registered');

  var claude = readFile(project, 'CLAUDE.md');
  assert.ok(claude.indexOf('# Project rules') === 0, 'project rules stay at the top');
  assert.ok(claude.indexOf('agent-ui:skills:start') !== -1, 'managed blocks added');

  var ignore = readFile(project, '.gitignore');
  assert.ok(ignore.indexOf('graphify-out/') !== -1 && ignore.indexOf('.agent/state/') !== -1, 'ignores added');
});

test('running the installer twice changes nothing the second time', function () {
  var project = newProject();
  assert.strictEqual(install(project).status, 0);
  var firstClaude = readFile(project, 'CLAUDE.md');
  var firstIgnore = readFile(project, '.gitignore');
  var firstSettings = readFile(project, '.claude/settings.json');

  assert.strictEqual(install(project).status, 0);
  assert.strictEqual(readFile(project, 'CLAUDE.md'), firstClaude, 'CLAUDE.md unchanged');
  assert.strictEqual(readFile(project, '.gitignore'), firstIgnore, '.gitignore unchanged');
  assert.strictEqual(readFile(project, '.claude/settings.json'), firstSettings, 'settings unchanged');
});

test('existing project settings and hooks are kept, and their hooks become managed', function () {
  var project = newProject({
    '.claude/settings.json': JSON.stringify({
      permissions: { allow: ['Bash(npm *)'] },
      hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] }
    }, null, 2)
  });
  assert.strictEqual(install(project).status, 0);

  var settings = JSON.parse(readFile(project, '.claude/settings.json'));
  assert.ok(settings.permissions.allow.indexOf('Bash(npm *)') !== -1, 'project allow rule kept');
  assert.ok(settings.permissions.deny.indexOf('Bash(git merge *)') !== -1, 'agent deny rule added');
  assert.ok(JSON.stringify(settings.hooks.Stop).indexOf('echo mine') !== -1, 'own hook kept');

  var registry = JSON.parse(readFile(project, '.agent/state/hooks.json'));
  var imported = registry.filter(function (h) { return h.command === 'echo mine'; });
  assert.strictEqual(imported.length, 1, 'own hook imported into the registry');
  assert.strictEqual(imported[0].builtin, false, 'imported hook can be managed from the panel');
});

test('project CLAUDE.md content is preserved byte for byte before the agent section', function () {
  var original = '# Project rules\n\nUse tabs.\n\n## Build\n\nRun `npm test`.\n';
  var project = newProject({ 'CLAUDE.md': original });
  assert.strictEqual(install(project).status, 0);
  assert.strictEqual(readFile(project, 'CLAUDE.md').indexOf(original), 0);
});

test('runtime state from the source project is not copied into the new project', function () {
  var project = newProject();
  assert.strictEqual(install(project).status, 0);
  var registry = readFile(project, '.agent/state/hooks.json');
  assert.ok(registry.indexOf('"requests"') === -1, 'no request data copied');
  assert.strictEqual(exists(project, '.agent/state/requests.json'), false, 'request inbox starts empty');
  assert.strictEqual(exists(project, '.agent/hooks/custom'), false, 'custom hook scripts not copied');
});

test('reinstalling keeps skills and modes the project already changed, but updates the code', function () {
  var project = newProject();
  assert.strictEqual(install(project).status, 0);
  writeFile(project, '.agent/skills/ui-design.md', '# Skill: ui-design\n\nEdited inside this project.\n');
  writeFile(project, '.agent/ui/server.js', '// old code\n');

  assert.strictEqual(install(project).status, 0);
  assert.ok(readFile(project, '.agent/skills/ui-design.md').indexOf('Edited inside this project.') !== -1, 'skill kept');
  assert.ok(readFile(project, '.agent/ui/server.js').indexOf('// old code') === -1, 'code updated');
});

test('the same command on two events is two hooks, and a hook of another kind leaves a copy of the settings', function () {
  var settings = { hooks: {
    Stop: [{ hooks: [{ type: 'command', command: 'node notify.js', timeout: '<img>' }, { type: 'prompt', prompt: 'Check the work' }] }],
    SessionStart: [{ hooks: [{ type: 'command', command: 'node notify.js' }] }]
  } };
  var project = newProject({ '.claude/settings.json': JSON.stringify(settings) });
  var out = install(project);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var mine = JSON.parse(readFile(project, '.agent/state/hooks.json')).filter(function (h) { return h.command === 'node notify.js'; });
  assert.deepStrictEqual(mine.map(function (h) { return h.event; }).sort(), ['SessionStart', 'Stop']);
  mine.forEach(function (h) { assert.strictEqual(h.timeout, 60, 'a timeout that is not a number becomes the default'); });
  assert.ok(out.stdout.indexOf('not commands') !== -1, out.stdout);
  assert.ok(readFile(project, '.claude/settings.json.before-agent').indexOf('Check the work') !== -1, 'the original is kept');
  assert.strictEqual(install(project).status, 0);
  assert.strictEqual(JSON.parse(readFile(project, '.agent/state/hooks.json')).filter(function (h) { return h.command === 'node notify.js'; }).length, 2, 'a second install adds nothing');
});

test('installing over an older install is the upgrade: the code and version are replaced, the data stays', function () {
  var requests = '[{"id":"req-old","kind":"project","status":"done"}]';
  var project = newProject({
    '.agent/VERSION': '1.5.0\n',
    '.agent/state/requests.json': requests,
    '.agent/memory/lessons.jsonl': '{"signature":"old-lesson"}\n',
    '.agent/tools/worker.js': '// old worker\n'
  });
  var out = install(project);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.strictEqual(readFile(project, '.agent/VERSION'), readFile(path.resolve(__dirname, '..', '..', '..'), '.agent/VERSION'));
  assert.ok(/^\d+\.\d+\.\d+\s*$/.test(readFile(project, '.agent/VERSION')));
  assert.ok(out.stdout.indexOf('1.5.0') !== -1, 'the upgrade is named: ' + out.stdout);
  assert.ok(readFile(project, '.agent/tools/worker.js').indexOf('// old worker') === -1, 'code updated');
  assert.strictEqual(readFile(project, '.agent/state/requests.json'), requests, 'requests kept');
  assert.ok(readFile(project, '.agent/memory/lessons.jsonl').indexOf('old-lesson') !== -1, 'memory kept');
});

test('installing into a folder that does not exist fails with a clear message', function () {
  var out = install(path.join(os.tmpdir(), 'no-such-project-' + Date.now()));
  assert.strictEqual(out.status, 1);
  assert.ok(out.stderr.indexOf('not a folder') !== -1, out.stderr);
});

// ---------- runner ----------

var failures = 0;
tests.forEach(function (t) {
  try {
    t.fn();
    console.log('PASS  ' + t.name);
  } catch (err) {
    failures++;
    console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n')[0]);
  }
});
console.log('\n' + (tests.length - failures) + ' passed, ' + failures + ' failed');
process.exitCode = failures ? 1 : 0;
