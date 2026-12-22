#!/usr/bin/env node
// Tests for the managed workflow: approval gate, one branch per request, a review before
// finishing, a worker that runs without a session, and enforced permissions.
//
//   node .agent/ui/test/workflow.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');

var AGENT = path.resolve(__dirname, '..', '..');
var REQUESTS = path.join(AGENT, 'tools', 'requests.js');
var WORKER = path.join(AGENT, 'tools', 'worker.js');
var INSTALLER = path.join(AGENT, 'tools', 'install-agent.js');
var FAKE_CLAUDE = path.join(__dirname, 'fake-claude.js');
var SETTINGS = path.resolve(AGENT, '..', '.claude', 'settings.json');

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

function git(cwd, args) {
  return childProcess.spawnSync('git', args, { cwd: cwd, encoding: 'utf8' });
}

// A temporary agent root (state files) and a temporary git project folder.
function newWorld() {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-wf-root-'));
  ensureDir(path.join(root, '.agent', 'state'));
  var project = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-wf-project-'));
  git(project, ['init', '-q']);
  git(project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--allow-empty', '-q', '-m', 'init']);
  writeFile(project, 'PLAN.md', '# Plan\n\n- [ ] M1. Make a built file.\n');
  git(project, ['add', '-A']);
  git(project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'plan']);
  return { root: root, project: project };
}

function saveRequests(root, list) {
  fs.writeFileSync(path.join(root, '.agent', 'state', 'requests.json'), JSON.stringify(list, null, 2), 'utf8');
}

function loadRequests(root) {
  return JSON.parse(fs.readFileSync(path.join(root, '.agent', 'state', 'requests.json'), 'utf8'));
}

function projectRequest(id, status, folder) {
  return { id: id, kind: 'project', name: 'demo', text: 'Goal: demo page', status: status, createdAt: '', result: '', folder: folder || '' };
}

function tool(script, root, args, extraEnv) {
  return childProcess.spawnSync(process.execPath, [script].concat(args), {
    env: Object.assign({}, process.env, { AGENT_ROOT: root, CLAUDE_BIN: 'node "' + FAKE_CLAUDE + '"' }, extraEnv || {}),
    encoding: 'utf8',
    timeout: 60000
  });
}

// ---------- tests ----------

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('planning moves a project request to awaiting approval and records its folder', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-a', 'pending')]);
  var out = tool(REQUESTS, w.root, ['plan', 'req-a', w.project]);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var r = loadRequests(w.root)[0];
  assert.strictEqual(r.status, 'awaiting_approval');
  assert.strictEqual(r.folder, w.project);
});

test('an update request can also be sent for approval, like a project', function () {
  var w = newWorld();
  var update = { id: 'req-up', kind: 'update', name: '', text: 'add a page', status: 'pending', createdAt: '', result: '', folder: '' };
  saveRequests(w.root, [update]);
  fs.mkdirSync(path.join(w.project, 'UPDATES'));
  fs.writeFileSync(path.join(w.project, 'UPDATES', 'req-up.md'), '# change\n', 'utf8');
  var out = tool(REQUESTS, w.root, ['plan', 'req-up', w.project]);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var r = loadRequests(w.root)[0];
  assert.strictEqual(r.status, 'awaiting_approval');
  assert.strictEqual(r.folder, w.project);
});

test('the agent cannot approve its own plan from the command line', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-b', 'awaiting_approval', w.project)]);
  var out = tool(REQUESTS, w.root, ['approve', 'req-b']);
  assert.notStrictEqual(out.status, 0, 'approve command does not exist');
  assert.strictEqual(loadRequests(w.root)[0].status, 'awaiting_approval');
});

test('approval is only possible from the panel, and only for a waiting plan', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-c', 'awaiting_approval', w.project), projectRequest('req-d', 'pending')]);
  process.env.AGENT_ROOT = w.root;
  // Load the server after AGENT_ROOT is set, so its paths point at this test root.
  delete require.cache[require.resolve(path.join(AGENT, 'ui', 'server.js'))];
  var server = require(path.join(AGENT, 'ui', 'server.js'));
  server.decideRequest('req-c', 'approve');
  assert.strictEqual(loadRequests(w.root)[0].status, 'approved');
  assert.throws(function () { server.decideRequest('req-d', 'approve'); }, /awaiting/);
  delete process.env.AGENT_ROOT;
});

test('the worker runs only approved requests, on its own branch, and never on main', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-e', 'approved', w.project), projectRequest('req-f', 'awaiting_approval', w.project)]);
  var out = tool(WORKER, w.root, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var list = loadRequests(w.root);
  assert.strictEqual(list[0].status, 'built', 'approved request was built');
  assert.strictEqual(list[1].status, 'awaiting_approval', 'unapproved request untouched');
  var branch = git(w.project, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim();
  assert.strictEqual(branch, 'agent/req-e', 'working on the request branch');
  assert.ok(fs.existsSync(path.join(w.project, 'built.txt')), 'the build wrote its files');
  assert.ok(fs.existsSync(path.join(w.root, '.agent', 'state', 'runs', 'req-e.log')), 'run log kept');
});

test('finishing is refused until a review exists', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-g', 'built', w.project)]);
  tool(WORKER, w.root, ['run-once']); // nothing approved, so no change; set up a branch directly
  git(w.project, ['checkout', '-q', '-b', 'agent/req-g']);
  writeFile(w.project, 'x.txt', 'x\n');
  var out = tool(WORKER, w.root, ['finish', 'req-g']);
  assert.notStrictEqual(out.status, 0, 'finish refused without review');
});

test('a blocking review stops the request from finishing', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-h', 'approved', w.project)]);
  tool(WORKER, w.root, ['run-once']);
  var review = tool(WORKER, w.root, ['review', 'req-h'], { STUB_VERDICT: 'VERDICT: BLOCKER' });
  assert.strictEqual(review.status, 0, review.stdout + review.stderr);
  var out = tool(WORKER, w.root, ['finish', 'req-h']);
  assert.notStrictEqual(out.status, 0, 'blocked');
  assert.strictEqual(loadRequests(w.root)[0].status, 'reviewed');
});

test('finishing commits on the request branch only, after an OK review', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-i', 'approved', w.project)]);
  tool(WORKER, w.root, ['run-once']);
  var mainBefore = git(w.project, ['rev-list', '--count', 'main']).stdout.trim() || git(w.project, ['rev-list', '--count', 'master']).stdout.trim();
  assert.strictEqual(tool(WORKER, w.root, ['review', 'req-i']).status, 0);
  var out = tool(WORKER, w.root, ['finish', 'req-i']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.strictEqual(loadRequests(w.root)[0].status, 'done');
  // After finishing, the project folder returns to its base branch; the request branch keeps the work.
  var base = loadRequests(w.root)[0].baseBranch;
  assert.strictEqual(git(w.project, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim(), base);
  assert.strictEqual(git(w.project, ['rev-parse', '--verify', 'agent/req-i']).status, 0, 'the request branch remains');
  var mainAfter = git(w.project, ['rev-list', '--count', 'main']).stdout.trim() || git(w.project, ['rev-list', '--count', 'master']).stdout.trim();
  assert.strictEqual(mainAfter, mainBefore, 'main did not change');
});

test('an update to a finished project is built on its own branch', function () {
  var w = newWorld();
  var update = { id: 'req-u', kind: 'update', name: '', text: 'Add a contact page', status: 'approved', createdAt: '', result: '', folder: w.project };
  saveRequests(w.root, [update]);
  var out = tool(WORKER, w.root, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.strictEqual(loadRequests(w.root)[0].status, 'built');
  assert.strictEqual(git(w.project, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim(), 'agent/req-u');
});

test('a project request cannot be closed with a plain done', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-j', 'approved', w.project)]);
  var out = tool(REQUESTS, w.root, ['done', 'req-j', 'manual']);
  assert.notStrictEqual(out.status, 0);
  assert.strictEqual(loadRequests(w.root)[0].status, 'approved');
});

// Pushing is allowed since the owner removed that rule on 2026-12-20. The worker still never pushes.
test('the project settings deny merging, hard resets, and reading secrets', function () {
  var settings = JSON.parse(fs.readFileSync(SETTINGS, 'utf8'));
  var deny = settings.permissions.deny;
  ['Bash(git merge *)', 'Bash(git reset --hard*)', 'Bash(rm -rf *)', 'Read(./.env)'].forEach(function (rule) {
    assert.ok(deny.indexOf(rule) !== -1, 'deny ' + rule);
  });
  assert.strictEqual(settings.permissions.allow.indexOf('Bash(git commit *)'), -1, 'the agent cannot commit from its own session; the worker commits on agent/<id>');
});

test('the installer gives a new project the same permissions', function () {
  var w = newWorld();
  var out = childProcess.spawnSync(process.execPath, [INSTALLER, w.project, '--no-graph'], { encoding: 'utf8' });
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var settings = JSON.parse(fs.readFileSync(path.join(w.project, '.claude', 'settings.json'), 'utf8'));
  assert.ok(settings.permissions.deny.indexOf('Bash(git merge *)') !== -1);
});

test('the watcher announces a request as soon as it is approved', async function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-k', 'awaiting_approval', w.project)]);
  var watcher = childProcess.spawn(process.execPath, [REQUESTS, 'watch'], {
    env: Object.assign({}, process.env, { AGENT_ROOT: w.root, AGENT_WATCH_INTERVAL_MS: '200' })
  });
  var out = '';
  watcher.stdout.setEncoding('utf8');
  watcher.stdout.on('data', function (d) { out += d; });
  await new Promise(function (r) { setTimeout(r, 400); });
  saveRequests(w.root, [projectRequest('req-k', 'approved', w.project)]);
  await new Promise(function (r) { setTimeout(r, 800); });
  watcher.kill();
  assert.ok(out.indexOf('APPROVED req-k') !== -1, 'got: ' + out);
});

test('a change made after the review is not committed', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-l', 'approved', w.project)]);
  tool(WORKER, w.root, ['run-once']);
  assert.strictEqual(tool(WORKER, w.root, ['review', 'req-l']).status, 0);
  writeFile(w.project, 'late.txt', 'not reviewed\n');
  var out = tool(WORKER, w.root, ['finish', 'req-l']);
  assert.notStrictEqual(out.status, 0, 'refused');
  assert.strictEqual(loadRequests(w.root)[0].status, 'reviewed');
});

test('a verdict quoted after the first line does not pass the review', function () {
  var w = newWorld();
  saveRequests(w.root, [projectRequest('req-m', 'approved', w.project)]);
  tool(WORKER, w.root, ['run-once']);
  tool(WORKER, w.root, ['review', 'req-m'], { STUB_VERDICT: 'Findings:\nVERDICT: OK' });
  assert.strictEqual(loadRequests(w.root)[0].verdict, 'NONE');
});

test('a broken requests file is reported, never overwritten', function () {
  var w = newWorld();
  var file = path.join(w.root, '.agent', 'state', 'requests.json');
  fs.writeFileSync(file, '[{broken', 'utf8');
  var out = tool(REQUESTS, w.root, ['done', 'req-x', 'x']);
  assert.notStrictEqual(out.status, 0);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), '[{broken');
});

test('the installer does not grant a project broad permissions', function () {
  var w = newWorld();
  childProcess.spawnSync(process.execPath, [INSTALLER, w.project, '--no-graph'], { encoding: 'utf8' });
  var allow = JSON.parse(fs.readFileSync(path.join(w.project, '.claude', 'settings.json'), 'utf8')).permissions.allow;
  ['Read', 'Edit', 'Write', 'Bash(git checkout *)'].forEach(function (rule) {
    assert.strictEqual(allow.indexOf(rule), -1, 'not granted: ' + rule);
  });
  assert.ok(fs.readFileSync(path.join(w.project, '.gitignore'), 'utf8').indexOf('.env') !== -1);
});

test('the commit check also covers PowerShell and git -C', function () {
  var w = newWorld();
  writeFile(w.project, 'bad.js', 'var a = [1].includes(1);\n');
  git(w.project, ['add', '-A']);
  var check = path.join(AGENT, 'hooks', 'pre-commit-check.js');
  var out = childProcess.spawnSync(process.execPath, [check], {
    input: JSON.stringify({ tool_name: 'PowerShell', tool_input: { command: 'git -C "' + w.project + '" commit -m x' } }),
    env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: w.root }),
    encoding: 'utf8'
  });
  assert.strictEqual(out.status, 2, out.stdout + out.stderr);
});

test('the commit check sees files that the same command adds, and a project inside a folder named .agent', function () {
  var check = path.join(AGENT, 'hooks', 'pre-commit-check.js');
  function hook(project, command) {
    return childProcess.spawnSync(process.execPath, [check], {
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: command } }),
      env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: project }), encoding: 'utf8'
    });
  }
  // Nothing is staged when the hook runs: the add is part of the command it is asked about.
  var w = newWorld();
  writeFile(w.project, 'bad.js', 'var a = [1].includes(1);\n');
  assert.strictEqual(hook(w.project, 'git add bad.js && git commit -m x').status, 2, 'a new file added by the same command');
  assert.strictEqual(hook(w.project, 'git commit -m x').status, 0, 'nothing staged, nothing to check');
  // Only what the command adds: a draft that is not part of the commit does not block it.
  writeFile(w.project, 'fine.js', 'var ok = 1;\n');
  assert.strictEqual(hook(w.project, 'git add fine.js && git commit -m x').status, 0, 'the other new file is not in this commit');
  assert.strictEqual(hook(w.project, 'git commit -m "explain git add ."').status, 0, 'words of the message are not a command');
  assert.strictEqual(hook(w.project, 'git add . && git commit -m x').status, 2, 'adding the folder adds the bad file');
  // The companion is exempt, also when git is pointed at its folder.
  writeFile(w.project, 'companion/app.js', 'var e = [1].includes(1);\n');
  git(w.project, ['add', 'companion/app.js']);
  assert.strictEqual(hook(w.project, 'git -C companion commit -m x').status, 0);
  git(w.project, ['reset', '-q']);

  // A file with a name that is not ASCII.
  writeFile(w.project, 'صفحة.js', 'var b = [1].includes(1);\n');
  git(w.project, ['add', '-A']);
  var named = hook(w.project, 'git commit -m x');
  assert.strictEqual(named.status, 2);
  assert.ok(named.stderr.indexOf('صفحة.js') !== -1, named.stderr);

  // A project that sits under a folder named .agent (a build worktree does) is still checked by hand.
  var inside = path.join(w.root, '.agent', 'state', 'work', 'staging');
  writeFile(inside, 'src/bad.js', 'var c = [1].includes(1);\n');
  writeFile(inside, '.agent/tools/own.js', 'var d = [1].includes(1);\n');
  var byHand = childProcess.spawnSync(process.execPath, [check, 'src/bad.js', '.agent/tools/own.js'], { cwd: inside, encoding: 'utf8' });
  assert.strictEqual(byHand.status, 2, byHand.stdout);
  assert.ok(byHand.stdout.indexOf('bad.js') !== -1 && byHand.stdout.indexOf('own.js') === -1, 'the agent folder inside the project stays excluded');
});

// ---------- runner ----------

var failures = 0;
tests.reduce(function (chain, t) {
  return chain.then(function () {
    return Promise.resolve().then(function () { return t.fn(); }).then(function () {
      console.log('PASS  ' + t.name);
    }, function (err) {
      failures++;
      console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n')[0]);
    });
  });
}, Promise.resolve()).then(function () {
  console.log('\n' + (tests.length - failures) + ' passed, ' + failures + ' failed');
  process.exitCode = failures ? 1 : 0;
});
