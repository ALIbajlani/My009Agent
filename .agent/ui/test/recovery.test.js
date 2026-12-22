#!/usr/bin/env node
// Tests for V2 phase 03: a build whose worker died is found and continued, a build can be paused
// and continued, and a request can be cancelled.
//
//   node .agent/ui/test/recovery.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var crypto = require('crypto');
var childProcess = require('child_process');

var HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recovery-home-'));
process.env.USERPROFILE = HOME;
process.env.HOME = HOME;

var AGENT = path.resolve(__dirname, '..', '..');
var WORKER = path.join(AGENT, 'tools', 'worker.js');
var FAKE_CLAUDE = path.join(__dirname, 'fake-claude.js');

var PLAN = { tasks: [
  { id: 'header', text: 'Fix the typo in the header text.', dependsOn: [], affectedFiles: ['header.txt'] },
  { id: 'footer', text: 'Fix the typo in the footer text.', dependsOn: ['header'], affectedFiles: ['footer.txt'] }
] };

function git(cwd, args) { return childProcess.spawnSync('git', args, { cwd: cwd, encoding: 'utf8' }); }
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function newWorld() {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recovery-root-'));
  fs.mkdirSync(path.join(root, '.agent'));
  fs.mkdirSync(path.join(root, '.agent', 'state'));
  var project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recovery-project-')));
  var planText = JSON.stringify(PLAN, null, 2);
  fs.writeFileSync(path.join(project, 'PLAN.md'), '# Plan\n', 'utf8');
  fs.writeFileSync(path.join(project, 'TASKS.json'), planText, 'utf8');
  git(project, ['init', '-q']);
  git(project, ['add', '-A']);
  git(project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'plan']);
  var file = path.join(root, '.agent', 'state', 'requests.json');
  fs.writeFileSync(file, JSON.stringify([{ id: 'req-r', kind: 'project', name: 'demo', text: 'Goal: demo', status: 'approved',
    folder: project, createdAt: '2026-12-01T00:00:00.000Z', result: '', taskPlanFile: 'TASKS.json',
    taskPlanHash: crypto.createHash('sha256').update(planText).digest('hex') }], null, 2), 'utf8');
  return { root: root, project: project, file: file, prompts: path.join(root, 'prompts.log') };
}

function envOf(w, extra) {
  return Object.assign({}, process.env, { AGENT_ROOT: w.root, CLAUDE_BIN: 'node "' + FAKE_CLAUDE + '"', FAKE_PROMPT_LOG: w.prompts }, extra || {});
}
function worker(w, args, extra) {
  return childProcess.spawnSync(process.execPath, [WORKER].concat(args), { env: envOf(w, extra), encoding: 'utf8', timeout: 120000 });
}
function workerInBackground(w, args, extra) {
  return childProcess.spawn(process.execPath, [WORKER].concat(args), { env: envOf(w, extra), stdio: 'ignore' });
}
function stored(w) {
  try { return JSON.parse(fs.readFileSync(w.file, 'utf8'))[0]; } catch (err) { return {}; }   // read between two writes
}
function waitFor(what, check) {
  for (var i = 0; i < 300; i++) { if (check()) { return; } sleep(100); }
  throw new Error('timed out waiting for ' + what);
}
function promptsWith(w, text) { return fs.readFileSync(w.prompts, 'utf8').split(text).length - 1; }

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('a build whose worker was killed is found, is not restarted on its own, and continues after the finished task', function () {
  var w = newWorld();
  workerInBackground(w, ['run-once'], { FAKE_HANG_ON: 'Subtask 2/2', FAKE_HANG_MS: '8000' });
  waitFor('the first task', function () { return (stored(w).completedTasks || []).length === 1; });
  process.kill(stored(w).worker.pid);
  waitFor('the worker to die', function () { try { process.kill(stored(w).worker.pid, 0); return false; } catch (err) { return true; } });
  assert.strictEqual(stored(w).status, 'running', 'the record still says running');

  var again = worker(w, ['run-once']);
  assert.ok(/Interrupted: req-r/.test(again.stdout), again.stdout + again.stderr);
  assert.ok(/Nothing approved/.test(again.stdout), 'an interrupted build is not restarted on its own');
  var record = stored(w);
  assert.strictEqual(record.executionStatus, 'interrupted');
  assert.strictEqual(record.interruptionEvidence.reason, 'worker_dead');

  var resumed = worker(w, ['resume', 'req-r']);
  assert.strictEqual(resumed.status, 0, resumed.stdout + resumed.stderr);
  record = stored(w);
  assert.strictEqual(record.status, 'built');
  assert.deepStrictEqual(record.completedTasks, ['header', 'footer']);
  assert.strictEqual(promptsWith(w, 'Subtask 1/2'), 1, 'the finished task was not built again');
});

test('a build can be paused between tasks and continued', function () {
  var w = newWorld();
  var running = workerInBackground(w, ['run-once'], { FAKE_HANG_ON: 'Subtask 1/2', FAKE_HANG_MS: '4000' });
  var exited = false;
  running.on('exit', function () { exited = true; });
  waitFor('the build to start', function () { return stored(w).executionStatus === 'running'; });
  assert.strictEqual(worker(w, ['pause', 'req-r']).status, 0);
  waitFor('the pause', function () { return stored(w).executionStatus === 'paused'; });
  assert.deepStrictEqual(stored(w).completedTasks, ['header']);
  assert.ok(/Nothing approved/.test(worker(w, ['run-once']).stdout), 'a paused build waits for resume');
  assert.ok(exited !== undefined);

  var resumed = worker(w, ['resume', 'req-r']);
  assert.strictEqual(resumed.status, 0, resumed.stdout + resumed.stderr);
  assert.strictEqual(stored(w).status, 'built');
  assert.strictEqual(promptsWith(w, 'Subtask 1/2'), 1);
});

test('a cancelled request is not built, and the cancellation is logged', function () {
  var w = newWorld();
  var out = worker(w, ['cancel', 'req-r', 'not needed']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.strictEqual(stored(w).status, 'cancelled');
  assert.strictEqual(stored(w).result, 'not needed');
  assert.ok(/Nothing approved/.test(worker(w, ['run-once']).stdout));
  var log = fs.readFileSync(path.join(w.root, '.agent', 'state', 'transition-events.jsonl'), 'utf8');
  assert.ok(log.indexOf('cancelled') !== -1);
  assert.notStrictEqual(worker(w, ['resume', 'req-r']).status, 0, 'a cancelled request cannot be continued');
});

test('status shows where a request is, and recover leaves a healthy state alone', function () {
  var w = newWorld();
  assert.ok(/No interrupted builds/.test(worker(w, ['recover']).stdout));
  var status = JSON.parse(worker(w, ['status', 'req-r']).stdout);
  assert.strictEqual(status.id, 'req-r');
  assert.strictEqual(status.status, 'approved');
  assert.strictEqual(status.workerAlive, null);
});

test('a budget counts model calls, warns near the limit, and has no limit unless one is set', function () {
  var BUDGET = require(path.join(AGENT, 'core', 'budget', 'budget.js'));
  var calls = function (n) { var list = []; while (list.length < n) { list.push({ phase: 'build' }); } return list; };
  assert.strictEqual(BUDGET.check({ usage: calls(500) }).state, 'ok', 'no limit by default');
  assert.strictEqual(BUDGET.check({ usage: calls(7), budget: { maxModelCalls: 10 } }).state, 'ok');
  assert.strictEqual(BUDGET.check({ usage: calls(8), budget: { maxModelCalls: 10 } }).state, 'warning');
  var over = BUDGET.check({ usage: calls(10), budget: { maxModelCalls: 10 } });
  assert.strictEqual(over.state, 'exceeded');
  assert.ok(/10 of 10/.test(over.reason), over.reason);
  assert.strictEqual(BUDGET.check({ usage: calls(3), budget: { maxModelCalls: 'many' } }).state, 'ok', 'a bad limit is no limit');
  assert.strictEqual(BUDGET.check({ usage: calls(3) }, { maxModelCalls: 2 }).state, 'exceeded', 'the default for all requests');
  assert.strictEqual(BUDGET.check({ usage: calls(3), budget: { maxModelCalls: 0 } }, { maxModelCalls: 2 }).state, 'ok', '0 on a request lifts the default');
});

test('a build that reaches its budget pauses before the next task, and continues when the budget is raised', function () {
  var w = newWorld();
  assert.strictEqual(worker(w, ['budget', 'req-r', '1']).status, 0);
  assert.notStrictEqual(worker(w, ['budget', 'req-r', 'lots']).status, 0);
  var out = worker(w, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var paused = stored(w);
  assert.strictEqual(paused.executionStatus, 'paused');
  assert.deepStrictEqual(paused.completedTasks, ['header']);
  assert.ok(/1 of 1/.test(paused.budgetStop), String(paused.budgetStop));
  var events = fs.readFileSync(path.join(w.root, '.agent', 'state', 'worker-monitor.jsonl'), 'utf8');
  assert.ok(events.indexOf('budget.exceeded') !== -1);

  worker(w, ['resume', 'req-r']);
  assert.strictEqual(stored(w).executionStatus, 'paused', 'the same budget stops it again');
  assert.strictEqual(promptsWith(w, 'Subtask 2/2'), 0);

  assert.strictEqual(worker(w, ['budget', 'req-r', '0']).status, 0);
  var resumed = worker(w, ['resume', 'req-r']);
  assert.strictEqual(resumed.status, 0, resumed.stdout + resumed.stderr);
  assert.strictEqual(stored(w).status, 'built');
  assert.ok(!stored(w).budgetStop);
});

test('the panel pauses and cancels a request through the worker, and refuses an unknown action', function () {
  var w = newWorld();
  process.env.AGENT_ROOT = w.root;
  var serverFile = path.join(AGENT, 'ui', 'server.js');
  delete require.cache[require.resolve(serverFile)];
  var server = require(serverFile);
  assert.throws(function () { server.controlRequest('req-r', 'delete-everything'); }, /pause/);
  assert.throws(function () { server.controlRequest('req-none', 'cancel'); });
  assert.throws(function () { server.controlRequest('req-r', 'pause'); }, /not being built/);
  assert.throws(function () { server.controlRequest('req-r', 'resume'); }, 'a request that is not halted is refused here, not silently by the worker');
  server.controlRequest('req-r', 'cancel');
  assert.strictEqual(stored(w).status, 'cancelled');
});

test('the panel shows what a build changed, and sets a budget through the worker', function () {
  var w = newWorld();
  process.env.AGENT_ROOT = w.root;
  var serverFile = path.join(AGENT, 'ui', 'server.js');
  delete require.cache[require.resolve(serverFile)];
  var server = require(serverFile);
  assert.throws(function () { server.readDiff('req-r'); }, 'nothing was built yet');
  assert.throws(function () { server.readDiff('req-none'); });
  assert.strictEqual(worker(w, ['run-once']).status, 0);
  var diff = server.readDiff('req-r');
  assert.ok(diff.content.indexOf('+built by fake claude') !== -1, 'a new file that git does not track yet is shown with its text: ' + diff.content);
  assert.ok(/^Changes of agent\/req-r against /.test(diff.title), diff.title);

  git(w.project, ['checkout', '-q', '-b', 'other-work']);
  delete require.cache[require.resolve(serverFile)];
  server = require(serverFile);
  assert.throws(function () { server.readDiff('req-r'); }, 'the folder is on another branch now');
  git(w.project, ['checkout', '-q', 'agent/req-r']);

  var list = JSON.parse(fs.readFileSync(w.file, 'utf8'));
  list[0].baseBranch = '--output=stolen.txt';
  fs.writeFileSync(w.file, JSON.stringify(list, null, 2), 'utf8');
  delete require.cache[require.resolve(serverFile)];
  server = require(serverFile);
  assert.throws(function () { server.readDiff('req-r'); }, 'a branch name is never read as a git option');
  assert.ok(!fs.existsSync(path.join(w.project, 'stolen.txt')));

  server.controlRequest('req-r', 'budget', 7);
  assert.strictEqual(stored(w).budget.maxModelCalls, 7);
  assert.throws(function () { server.controlRequest('req-r', 'budget', '7; rm'); });
});

test('the request card shows the criteria, the checks, the review, and the controls', function () {
  var html = fs.readFileSync(path.join(AGENT, 'ui', 'index.html'), 'utf8');
  var script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  var start = script.indexOf('function detailBlock');
  var code = script.slice(start, script.indexOf('function viewRequests'));
  var api = new Function('esc', code + '; return { detailBlock: detailBlock, controlButtons: controlButtons };')(function (v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  });
  var card = api.detailBlock({ status: 'reviewed', plan: { version: 2 }, acceptanceCriteria: ['Shows a <title>'],
    review: { summary: 'Fine', issues: [{ severity: 'minor', file: 'a.js', line: 3, message: 'rename' }], requirements: [{ criterion: 'Shows a <title>', status: 'met' }] },
    executionResult: { quality: [{ name: 'taskCheck:a', status: 'PASS' }, { name: 'taskCheck', status: 'SKIPPED' }] } });
  assert.ok(card.indexOf('Shows a &lt;title>') !== -1, 'text from a plan is escaped');
  assert.ok(card.indexOf('a.js:3') !== -1 && card.indexOf('taskCheck:a') !== -1 && card.indexOf('SKIPPED') === -1);
  assert.strictEqual(api.detailBlock({ status: 'pending' }), '');
  assert.ok(api.controlButtons({ id: 'req-a', kind: 'project', status: 'approved', executionStatus: 'interrupted' }).indexOf('data-control="resume"') !== -1);
  assert.ok(api.controlButtons({ id: 'req-a', kind: 'project', status: 'running', executionStatus: 'running' }).indexOf('data-control="pause"') !== -1);
  var par = api.controlButtons({ id: 'req-a', kind: 'project', status: 'running', executionStatus: 'running', parallelWorkspace: 'x' });
  assert.ok(par.indexOf('pause') === -1 && par.indexOf('resume') === -1 && par.indexOf('cancel') !== -1, 'a parallel build can only be cancelled');
  assert.strictEqual(api.controlButtons({ id: 'req-a', kind: 'project', status: 'done' }), '');
  assert.strictEqual(api.controlButtons({ id: 'req-a', kind: 'skill', status: 'approved' }), '');
});

var failures = 0;
tests.forEach(function (t) {
  try { t.fn(); console.log('PASS  ' + t.name); }
  catch (err) { failures++; console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n').slice(0, 4).join('\n      ')); }
});
console.log('\n' + (tests.length - failures) + ' passed, ' + failures + ' failed');
process.exitCode = failures ? 1 : 0;
