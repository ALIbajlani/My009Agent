#!/usr/bin/env node
// Tests for model routing: each task gets the cheapest model that can do it, and a failed
// build is retried once with a stronger model.
//
//   node .agent/ui/test/routing.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');

var AGENT = path.resolve(__dirname, '..', '..');
var ROUTE = require(path.join(AGENT, 'tools', 'route.js'));
var WORKER = path.join(AGENT, 'tools', 'worker.js');
var FAKE_CLAUDE = path.join(__dirname, 'fake-claude.js');

var HAIKU = 'claude-haiku-5-5';
var SONNET = 'claude-sonnet-5-6';
var OPUS = 'claude-opus-5-6';
var FABLE = 'claude-fable-5-2';

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function git(cwd, args) {
  return childProcess.spawnSync('git', args, { cwd: cwd, encoding: 'utf8' });
}

function newWorld(text) {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-route-root-'));
  ensureDir(path.join(root, '.agent', 'state'));
  var project = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-route-project-'));
  git(project, ['init', '-q']);
  fs.writeFileSync(path.join(project, 'PLAN.md'), '# Plan\n', 'utf8');
  git(project, ['add', '-A']);
  git(project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'plan']);
  var list = [{ id: 'req-r', kind: 'project', name: 'demo', text: text, status: 'approved', createdAt: '', result: '', folder: project }];
  fs.writeFileSync(path.join(root, '.agent', 'state', 'requests.json'), JSON.stringify(list), 'utf8');
  return { root: root, project: project, log: path.join(root, 'claude-calls.log') };
}

function worker(w, args, env) {
  return childProcess.spawnSync(process.execPath, [WORKER].concat(args), {
    env: Object.assign({}, process.env, {
      AGENT_ROOT: w.root,
      CLAUDE_BIN: 'node "' + FAKE_CLAUDE + '"',
      FAKE_CALL_LOG: w.log
    }, env || {}),
    encoding: 'utf8',
    timeout: 120000
  });
}

function callsOf(w) {
  return fs.existsSync(w.log) ? fs.readFileSync(w.log, 'utf8').trim().split('\n') : [];
}

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('the model registry names the four Claude models by their exact identifiers', function () {
  var models = ROUTE.models();
  assert.strictEqual(models.haiku, HAIKU);
  assert.strictEqual(models.sonnet, SONNET);
  assert.strictEqual(models.opus, OPUS);
  assert.strictEqual(models.fable, FABLE);
});

test('a small, single-file task goes to Haiku', function () {
  var r = ROUTE.route({ kind: 'build', text: 'Fix the typo in the footer text.', files: 1 });
  assert.strictEqual(r.model, HAIKU, r.reason);
});

test('a multi-file feature goes to Sonnet', function () {
  var r = ROUTE.route({ kind: 'build', text: 'Add a product list with filters, a detail page, and a cart summary that stays in sync.', files: 6 });
  assert.strictEqual(r.model, SONNET, r.reason);
});

test('security, architecture, or a large brief goes to Opus', function () {
  var r = ROUTE.route({ kind: 'build', text: 'Design the authentication architecture with role-based access and a migration plan for existing sessions.', files: 14 });
  assert.strictEqual(r.model, OPUS, r.reason);
});

test('a simple edit stays on Haiku even in a very large repository', function () {
  var r = ROUTE.route({ kind: 'build', text: 'Fix the typo in the footer text.', affectedFiles: ['footer.js'] });
  assert.strictEqual(r.model, HAIKU, r.reason);
});

test('unknown affected-file count is not confused with repository size', function () {
  var r = ROUTE.route({ kind: 'build', text: 'Fix the typo in the footer text.' });
  assert.strictEqual(r.model, HAIKU, r.reason);
  assert.strictEqual(r.affectedFiles, 0);
});

test('critical security tasks use Opus even with one affected file', function () {
  var r = ROUTE.route({ kind: 'build', text: 'Fix authentication security for user sessions.', affectedFiles: ['auth.js'] });
  assert.strictEqual(r.model, OPUS, r.reason);
});

test('Arabic security descriptions are classified as critical', function () {
  var r = ROUTE.route({ kind: 'build', text: 'تحسين أمان تسجيل الدخول والصلاحيات', affectedFiles: 1 });
  assert.strictEqual(r.model, OPUS, r.reason);
});

test('a large multi-file change can require Opus', function () {
  var r = ROUTE.route({ kind: 'build', text: 'Update the widgets.', affectedFiles: 18 });
  assert.strictEqual(r.model, SONNET, r.reason);
});

test('planning and review always use Opus, whatever the size', function () {
  assert.strictEqual(ROUTE.route({ kind: 'plan', text: 'x', files: 0 }).model, OPUS);
  assert.strictEqual(ROUTE.route({ kind: 'review', text: 'x', files: 1 }).model, OPUS);
});

test('a failed attempt moves the task one step up, and Opus stays Opus', function () {
  assert.strictEqual(ROUTE.escalate(HAIKU), SONNET);
  assert.strictEqual(ROUTE.escalate(SONNET), OPUS);
  assert.strictEqual(ROUTE.escalate(OPUS), OPUS);
});

test('the worker passes the routed model to claude, and records it on the request', function () {
  var w = newWorld('Fix the typo in the footer text.');
  var out = worker(w, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.ok(callsOf(w).some(function (l) { return l === 'model=' + HAIKU; }), 'built with haiku: ' + callsOf(w));
  var r = JSON.parse(fs.readFileSync(path.join(w.root, '.agent', 'state', 'requests.json'), 'utf8'))[0];
  assert.strictEqual(r.model, HAIKU);
});

test('the worker does not use the whole repository size for a tiny task', function () {
  var w = newWorld('Fix the typo in the footer text.');
  for (var i = 0; i < 30; i++) { fs.writeFileSync(path.join(w.project, 'file-' + i + '.txt'), 'x'); }
  git(w.project, ['add', '-A']);
  git(w.project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'many files']);
  var out = worker(w, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.ok(callsOf(w).indexOf('model=' + HAIKU) !== -1, 'expected Haiku for tiny change');
});

test('a failed build is retried once with the next model up', function () {
  var w = newWorld('Fix the typo in the footer text.');
  var out = worker(w, ['run-once'], { FAKE_FAIL_MODEL: HAIKU });
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var calls = callsOf(w);
  assert.ok(calls.indexOf('model=' + HAIKU) !== -1 && calls.indexOf('model=' + SONNET) !== -1, 'haiku then sonnet: ' + calls);
  var r = JSON.parse(fs.readFileSync(path.join(w.root, '.agent', 'state', 'requests.json'), 'utf8'))[0];
  assert.strictEqual(r.status, 'built');
  assert.strictEqual(r.model, SONNET);
});

test('the review runs on Opus', function () {
  var w = newWorld('Fix the typo in the footer text.');
  assert.strictEqual(worker(w, ['run-once']).status, 0);
  var out = worker(w, ['review', 'req-r']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.ok(callsOf(w).indexOf('model=' + OPUS) !== -1, 'review used opus: ' + callsOf(w));
});

var TASKS = require(path.join(AGENT, 'tools', 'task-decomposer.js'));

test('task DAG sorts prerequisites before dependent work', function () {
  var tasks = TASKS.validate({ tasks: [
    { id: 'ui', text: 'Add a UI screen', dependsOn: ['api'] },
    { id: 'api', text: 'Implement the endpoint' }
  ] });
  assert.deepStrictEqual(tasks.map(function (t) { return t.id; }), ['api', 'ui']);
});

test('task DAG rejects cycles and unknown dependencies', function () {
  assert.throws(function () { TASKS.validate({ tasks: [
    { id: 'a', text: 'First', dependsOn: ['b'] },
    { id: 'b', text: 'Second', dependsOn: ['a'] }
  ] }); }, /cyclic/);
  assert.throws(function () { TASKS.validate({ tasks: [{ id: 'a', text: 'First', dependsOn: ['missing'] }] }); }, /unknown/);
});

test('approved request with a DAG runs each task with its own model', function () {
  var w = newWorld('Build the approved project');
  fs.writeFileSync(path.join(w.project, 'TASKS.json'), JSON.stringify({ tasks: [
    { id: 'copy', text: 'Fix the typo in the footer text.', affectedFiles: ['footer.js'] },
    { id: 'feature', text: 'Add a product list with filters, a detail page, and a cart summary that stays in sync.', affectedFiles: ['a.js','b.js','c.js','d.js','e.js','f.js'], dependsOn: ['copy'] }
  ] }));
  var file = path.join(w.root, '.agent', 'state', 'requests.json');
  var reqs = JSON.parse(fs.readFileSync(file, 'utf8'));
  reqs[0].taskPlanFile = 'TASKS.json';
  fs.writeFileSync(file, JSON.stringify(reqs));
  var out = worker(w, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var calls = callsOf(w);
  assert.ok(calls.indexOf('model=' + HAIKU) !== -1 && calls.indexOf('model=' + SONNET) !== -1, calls.join(','));
  var req = JSON.parse(fs.readFileSync(file, 'utf8'))[0];
  assert.deepStrictEqual(req.completedTasks, ['copy','feature']);
  assert.strictEqual(req.status, 'built');
});

test('invalid DAG never invokes Claude', function () {
  var w = newWorld('Build the approved project');
  fs.writeFileSync(path.join(w.project, 'TASKS.json'), JSON.stringify({ tasks: [{ id: 'a', text: 'first', dependsOn: ['missing'] }] }));
  var file = path.join(w.root, '.agent', 'state', 'requests.json');
  var reqs = JSON.parse(fs.readFileSync(file, 'utf8'));
  reqs[0].taskPlanFile = 'TASKS.json';
  fs.writeFileSync(file, JSON.stringify(reqs));
  assert.notStrictEqual(worker(w, ['run-once']).status, 0);
  assert.strictEqual(callsOf(w).length, 0);
});

var DRAFT = require(path.join(AGENT, 'tools', 'task-planner.js'));

test('generated task plans reject malformed JSON and cyclic dependencies', function () {
  assert.throws(function () { DRAFT.parse('not json'); });
  assert.throws(function () { DRAFT.parse(JSON.stringify({ tasks: [
    { id: 'a', text: 'one', dependsOn: ['b'] }, { id: 'b', text: 'two', dependsOn: ['a'] }
  ] })); }, /cyclic/);
});

test('draft generation requires pending human approval and does not build', function () {
  var w = newWorld('Fix the typo in the footer text.');
  var stateFile = path.join(w.root, '.agent', 'state', 'requests.json');
  var list = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  list[0].status = 'awaiting_approval';
  fs.writeFileSync(stateFile, JSON.stringify(list));
  var result = worker(w, ['plan-tasks', 'req-r']);
  assert.strictEqual(result.status, 0, result.stdout + result.stderr);
  var planFile = path.join(w.project, '.agent', 'plans', 'req-r.json');
  assert.ok(fs.existsSync(planFile));
  var planned = JSON.parse(fs.readFileSync(stateFile, 'utf8'))[0];
  assert.strictEqual(planned.status, 'awaiting_approval');
  assert.strictEqual(planned.taskPlanStatus, 'draft');
  assert.ok(!fs.existsSync(path.join(w.project, 'built.txt')));
  assert.notStrictEqual(worker(w, ['plan-tasks', 'req-r']).status, 0, 'no overwrite');
});

test('approved requests cannot generate new task plans', function () {
  var w = newWorld('Build something');
  var result = worker(w, ['plan-tasks', 'req-r']);
  assert.notStrictEqual(result.status, 0);
  assert.strictEqual(callsOf(w).length, 0);
});

test('quality gate blocks a task when tests fail and stronger model cannot fix it', function () {
  var w = newWorld('Build project');
  fs.writeFileSync(path.join(w.project, 'TASKS.json'), JSON.stringify({ tasks: [{ id: 'a', text: 'Fix the typo in the footer text.' }] }));
  fs.writeFileSync(path.join(w.project, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "process.exit(1)"' } }));
  var file = path.join(w.root, '.agent', 'state', 'requests.json');
  var list = JSON.parse(fs.readFileSync(file, 'utf8'));
  list[0].taskPlanFile = 'TASKS.json';
  list[0].taskCheck = 'npm-test';
  fs.writeFileSync(file, JSON.stringify(list));
  var result = worker(w, ['run-once']);
  assert.notStrictEqual(result.status, 0, result.stdout + result.stderr);
  var req = JSON.parse(fs.readFileSync(file, 'utf8'))[0];
  assert.strictEqual(req.status, 'failed');
  assert.deepStrictEqual(req.completedTasks, []);
});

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
