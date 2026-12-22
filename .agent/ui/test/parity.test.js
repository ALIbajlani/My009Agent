#!/usr/bin/env node
// Tests for V2 phase 01C: the serial and the parallel build follow the same policies.
// The parallel build needs Node 18 or newer, so this file does too.
//
//   node .agent/ui/test/parity.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var crypto = require('crypto');
var childProcess = require('child_process');

var HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-parity-home-'));
process.env.USERPROFILE = HOME;
process.env.HOME = HOME;

var AGENT = path.resolve(__dirname, '..', '..');
var SERVER = path.join(AGENT, 'ui', 'server.js');
var WORKER = path.join(AGENT, 'tools', 'worker.js');
var FAKE_CLAUDE = path.join(__dirname, 'fake-claude.js');
var POLICY = require(path.join(AGENT, 'core', 'execution', 'policy.js'));
var RESULT = require(path.join(AGENT, 'core', 'contracts', 'execution-result.js'));
var ROUTE = require(path.join(AGENT, 'tools', 'route.js'));

var PLAN = { tasks: [
  { id: 'header', text: 'Fix the typo in the header text.', dependsOn: [], affectedFiles: ['header.txt'] },
  { id: 'footer', text: 'Fix the typo in the footer text.', dependsOn: [], affectedFiles: ['footer.txt'] }
] };
var RULE = 'Write tests before code';
var PLAN_LINE = 'Follow the approved project plan: PLAN.md';

function git(cwd, args) {
  return childProcess.spawnSync('git', args, { cwd: cwd, encoding: 'utf8' });
}

// A temporary agent root with one approved rule, and a project with an approved request and task plan.
function newWorld() {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-parity-root-'));
  fs.mkdirSync(path.join(root, '.agent'));
  fs.mkdirSync(path.join(root, '.agent', 'state'));
  process.env.AGENT_ROOT = root;
  delete require.cache[require.resolve(SERVER)];
  var server = require(SERVER);
  server.addDecision({ rule: RULE, scope: { kind: 'project' } });

  var project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-parity-project-')));
  var planText = JSON.stringify(PLAN, null, 2);
  git(project, ['init', '-q']);
  fs.writeFileSync(path.join(project, 'PLAN.md'), '# Plan\n', 'utf8');
  fs.writeFileSync(path.join(project, 'TASKS.json'), planText, 'utf8');
  git(project, ['add', '-A']);
  git(project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'plan']);

  var file = path.join(root, '.agent', 'state', 'requests.json');
  fs.writeFileSync(file, JSON.stringify([{ id: 'req-par', kind: 'project', name: 'demo', text: 'Goal: demo', status: 'approved',
    folder: project, createdAt: '2026-12-01T00:00:00.000Z', result: '', taskPlanFile: 'TASKS.json',
    taskPlanHash: crypto.createHash('sha256').update(planText).digest('hex') }], null, 2), 'utf8');
  return { root: root, project: project, file: file, prompts: path.join(root, 'prompts.log'), calls: path.join(root, 'calls.log') };
}

// The parallel runner starts claude without a shell, so the fake is given as node plus a script.
function worker(w, args, extraEnv) {
  return childProcess.spawnSync(process.execPath, [WORKER].concat(args), {
    env: Object.assign({}, process.env, { AGENT_ROOT: w.root, CLAUDE_BIN: 'node "' + FAKE_CLAUDE + '"',
      FAKE_PROMPT_LOG: w.prompts, FAKE_CALL_LOG: w.calls }, extraEnv || {}),
    encoding: 'utf8', timeout: 120000
  });
}

function parallel(w, extraEnv) {
  return worker(w, ['parallel-build', 'req-par'], Object.assign({ CLAUDE_BIN: process.execPath, CLAUDE_BIN_PREFIX: JSON.stringify([FAKE_CLAUDE]) }, extraEnv || {}));
}

function stored(w) { return JSON.parse(fs.readFileSync(w.file, 'utf8'))[0]; }
function worktrees(w) { return git(w.project, ['worktree', 'list', '--porcelain']).stdout.split('\n').filter(function (l) { return l.indexOf('worktree ') === 0; }).length; }
function branches(w) { return git(w.project, ['branch', '--format=%(refname:short)']).stdout.split('\n').filter(Boolean); }
function count(text, part) { return text.split(part).length - 1; }

function assertValidResult(record, strategy, status) {
  var check = RESULT.validateExecutionResult(record.executionResult);
  assert.ok(check.valid, JSON.stringify(check.errors));
  assert.strictEqual(record.executionResult.strategy, strategy);
  assert.strictEqual(record.executionResult.status, status);
}

// ---------- tests ----------

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('one retry with a stronger model, then no more', function () {
  var first = ROUTE.route({ kind: 'build', text: 'Fix a typo', affectedFiles: ['a.txt'] }).model;
  var second = POLICY.retryModel(first, 1);
  assert.ok(second && second !== first);
  assert.strictEqual(POLICY.retryModel(second, 2), null, 'the limit is one retry');
  assert.strictEqual(POLICY.retryModel(ROUTE.models().opus, 1), null, 'nothing above the strongest model');
});

test('a built result without an artifact identity is not valid', function () {
  var base = { requestId: 'req-x', executionId: 'exec-x', strategy: 'serial', tasks: [], quality: [], startedAt: '2026-12-01T00:00:00.000Z' };
  var bad = POLICY.executionResult(Object.assign({ status: 'built', artifact: null }, base));
  assert.strictEqual(RESULT.validateExecutionResult(bad).valid, false);
  var failed = POLICY.executionResult(Object.assign({ status: 'failed', artifact: null, error: POLICY.failure('it broke') }, base));
  assert.ok(RESULT.validateExecutionResult(failed).valid);
  assert.strictEqual(failed.quality[0].status, 'SKIPPED', 'a check that did not run is reported, not hidden');
});

test('the serial build of a task plan sends the plan line and the approved rules, and records its result', function () {
  var w = newWorld();
  var out = worker(w, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var prompts = fs.readFileSync(w.prompts, 'utf8');
  assert.strictEqual(count(prompts, PLAN_LINE), 2);
  assert.strictEqual(count(prompts, RULE), 2);
  var record = stored(w);
  assertValidResult(record, 'serial', 'built');
  assert.strictEqual(record.executionResult.tasks.length, 2);
});

test('the parallel build sends the same plan line and rules, and leaves no worktree behind', function () {
  var w = newWorld();
  var out = parallel(w);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var prompts = fs.readFileSync(w.prompts, 'utf8');
  assert.strictEqual(count(prompts, PLAN_LINE), 2);
  assert.strictEqual(count(prompts, RULE), 2);

  var record = stored(w);
  assert.strictEqual(record.status, 'built');
  assertValidResult(record, 'parallel', 'built');
  assert.strictEqual(record.executionResult.workspace.cleaned, true);
  assert.strictEqual(worktrees(w), 1, 'only the project checkout is left');
  assert.deepStrictEqual(branches(w).filter(function (b) { return b.indexOf('agent009/') === 0; }), []);
  assert.ok(branches(w).indexOf('agent/req-par') !== -1, 'the request branch stays');

  assert.strictEqual(worker(w, ['review', 'req-par'], { STUB_VERDICT: 'VERDICT: OK' }).status, 0);
  var finish = worker(w, ['finish', 'req-par']);
  assert.strictEqual(finish.status, 0, finish.stdout + finish.stderr);
  assert.strictEqual(stored(w).status, 'done');
});

test('a parallel task that fails is retried once with a stronger model', function () {
  var w = newWorld();
  var first = ROUTE.route({ kind: 'build', text: PLAN.tasks[0].text, affectedFiles: PLAN.tasks[0].affectedFiles }).model;
  var out = parallel(w, { FAKE_FAIL_MODEL: first });
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var calls = fs.readFileSync(w.calls, 'utf8');
  assert.strictEqual(count(calls, 'model=' + first + '\n'), 2);
  assert.strictEqual(count(calls, 'model=' + ROUTE.escalate(first) + '\n'), 2);
  assert.strictEqual(stored(w).executionResult.tasks[0].attempts, 2);
});

test('a parallel build that fails is recorded as failed and cleans up everything it made', function () {
  var w = newWorld();
  var out = parallel(w, { FAKE_FAIL_ALL: '1' });
  assert.notStrictEqual(out.status, 0);
  var record = stored(w);
  assert.strictEqual(record.status, 'failed');
  assertValidResult(record, 'parallel', 'failed');
  assert.strictEqual(record.executionResult.workspace.cleaned, true);
  assert.strictEqual(worktrees(w), 1);
  assert.deepStrictEqual(branches(w).filter(function (b) { return b.indexOf('agent') === 0; }), []);
  assert.strictEqual(git(w.project, ['status', '--porcelain']).stdout, '', 'the project checkout is untouched');
});

test('a parallel build whose worker died can be run again, and one that runs cannot be paused', function () {
  var w = newWorld();
  var env = Object.assign({}, process.env, { AGENT_ROOT: w.root, CLAUDE_BIN: process.execPath, CLAUDE_BIN_PREFIX: JSON.stringify([FAKE_CLAUDE]),
    FAKE_HANG_ON: 'header', FAKE_HANG_MS: '7000' });   // long enough for the pause call below on a slow run
  childProcess.spawn(process.execPath, [WORKER, 'parallel-build', 'req-par'], { env: env, stdio: 'ignore' });
  var workspace = path.join(w.root, '.agent', 'state', 'parallel-workspaces', 'req-par');
  var i;
  for (i = 0; i < 200 && !fs.existsSync(path.join(workspace, 'task-header')); i++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); }
  assert.ok(fs.existsSync(path.join(workspace, 'task-header')), 'the build started');
  var paused = worker(w, ['pause', 'req-par']);
  assert.strictEqual(paused.status, 3, paused.stdout + paused.stderr);
  assert.ok(/cannot be paused/.test(paused.stderr), paused.stderr);
  process.kill(stored(w).worker.pid);
  // The orphaned claude still holds its folder: it writes its file when its wait is over, then ends.
  for (i = 0; i < 200 && !fs.existsSync(path.join(workspace, 'task-header', 'header.txt')); i++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); }
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  var recovered = worker(w, ["recover"]);
  assert.ok(/Interrupted: req-par/.test(recovered.stdout), recovered.stdout + recovered.stderr + JSON.stringify(stored(w).worker) + stored(w).status + "/" + stored(w).executionStatus);
  var out = parallel(w);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.strictEqual(stored(w).status, 'built');
  assert.strictEqual(worktrees(w), 1);
});

test('parallel-status reports what this Node version can do', function () {
  var w = newWorld();
  var status = JSON.parse(worker(w, ['parallel-status']).stdout);
  assert.strictEqual(status.parallelExecutionEnabled, true);
  assert.strictEqual(status.cleansWorkspace, true);
});

// ---------- runner ----------

if (Number(process.versions.node.split('.')[0]) < 18) {
  console.log('SKIP  parity tests need Node 18 or newer (this is ' + process.version + ')');
} else {
  var failures = 0;
  tests.forEach(function (t) {
    try {
      t.fn();
      console.log('PASS  ' + t.name);
    } catch (err) {
      failures++;
      console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n').slice(0, 4).join('\n      '));
    }
  });
  console.log('\n' + (tests.length - failures) + ' passed, ' + failures + ' failed');
  process.exitCode = failures ? 1 : 0;
}
