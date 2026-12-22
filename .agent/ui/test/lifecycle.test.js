#!/usr/bin/env node
// Integration tests for V2 phase 01B: every status change of a request goes through the state
// machine, from the panel, requests.js, and the worker.
//
//   node .agent/ui/test/lifecycle.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');

// The worker reads the memory key from the home folder. The tests use a temporary home.
var HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-life-home-'));
process.env.USERPROFILE = HOME;
process.env.HOME = HOME;

var AGENT = path.resolve(__dirname, '..', '..');
var SERVER = path.join(AGENT, 'ui', 'server.js');
var WORKER = path.join(AGENT, 'tools', 'worker.js');
var REQUESTS = path.join(AGENT, 'tools', 'requests.js');
var FAKE_CLAUDE = path.join(__dirname, 'fake-claude.js');
var SM = require(path.join(AGENT, 'core', 'state-machine'));

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function newRoot() {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-life-root-'));
  ensureDir(path.join(root, '.agent', 'state'));
  process.env.AGENT_ROOT = root;
  delete require.cache[require.resolve(SERVER)];
  return { root: root, server: require(SERVER), file: path.join(root, '.agent', 'state', 'requests.json') };
}

function git(cwd, args) {
  return childProcess.spawnSync('git', args, { cwd: cwd, encoding: 'utf8' });
}

function newProject() {
  var project = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-life-project-'));
  git(project, ['init', '-q']);
  fs.writeFileSync(path.join(project, 'PLAN.md'), '# Plan\n', 'utf8');
  git(project, ['add', '-A']);
  git(project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'plan']);
  return project;
}

function run(script, root, args, extraEnv) {
  return childProcess.spawnSync(process.execPath, [script].concat(args), {
    env: Object.assign({}, process.env, { AGENT_ROOT: root, CLAUDE_BIN: 'node "' + FAKE_CLAUDE + '"' }, extraEnv || {}),
    encoding: 'utf8', timeout: 60000
  });
}

function stored(w) { return JSON.parse(fs.readFileSync(w.file, 'utf8')); }

function events(w) {
  var file = path.join(path.dirname(w.file), 'transition-events.jsonl');
  if (!fs.existsSync(file)) { return []; }
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(function (line) { return JSON.parse(line); });
}

// Creates a project request in the panel and submits its plan, as the agent does.
function plannedProject(w, folder) {
  var project = folder || newProject();
  w.server.createRequest({ kind: 'project', name: 'demo', text: 'Goal: demo' });
  var id = stored(w).slice(-1)[0].id;
  var planned = run(REQUESTS, w.root, ['plan', id, project]);
  assert.strictEqual(planned.status, 0, planned.stdout + planned.stderr);
  return { id: id, project: project };
}

// ---------- tests ----------

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('a project goes from request to done through the state machine, with an event for each step', function () {
  var w = newRoot();
  var p = plannedProject(w);
  assert.strictEqual(stored(w)[0].status, 'awaiting_approval');
  w.server.decideRequest(p.id, 'approve');
  assert.strictEqual(stored(w)[0].status, 'approved');

  var built = run(WORKER, w.root, ['run-once']);
  assert.strictEqual(built.status, 0, built.stdout + built.stderr);
  var record = stored(w)[0];
  assert.strictEqual(record.status, 'built');
  assert.strictEqual(record.artifact.identity.kind, 'tree', 'the build records what it produced');

  var review = run(WORKER, w.root, ['review', p.id], { STUB_VERDICT: 'VERDICT: OK' });
  assert.strictEqual(review.status, 0, review.stdout + review.stderr);
  assert.strictEqual(stored(w)[0].status, 'reviewed');
  assert.strictEqual(stored(w)[0].reviewStatus, 'passed');

  var finish = run(WORKER, w.root, ['finish', p.id]);
  assert.strictEqual(finish.status, 0, finish.stdout + finish.stderr);
  record = stored(w)[0];
  assert.strictEqual(record.status, 'done');
  assert.strictEqual(record.workflowStatus, 'completed');
  assert.strictEqual(record.integrationStatus, 'committed', 'done means committed on the branch, never merged');
  assert.ok(record.rowVersion >= 6, 'each change raised the row version');

  var log = events(w).filter(function (e) { return e.requestId === p.id; });
  assert.ok(log.length >= 6, 'events written: ' + log.length);
  assert.ok(log.every(function (e) { return e.type === 'request.created' || e.type === 'request.status.changed'; }));
  assert.strictEqual(w.server.buildState().projects.length, 1, 'a finished project can receive updates');
});

test('a request with no build is closed directly, but a project is not', function () {
  var w = newRoot();
  w.server.createRequest({ kind: 'skill', name: 'my-skill', text: 'Write a skill' });
  w.server.createRequest({ kind: 'project', name: 'demo', text: 'Goal: demo' });
  var list = stored(w);
  var closed = run(REQUESTS, w.root, ['done', list[0].id, 'skill written']);
  assert.strictEqual(closed.status, 0, closed.stdout + closed.stderr);
  assert.strictEqual(stored(w)[0].status, 'done');
  assert.strictEqual(stored(w)[0].result, 'skill written');
  assert.strictEqual(stored(w)[0].executionStatus, 'not_applicable');
  assert.strictEqual(run(REQUESTS, w.root, ['done', list[1].id, 'x']).status, 3);
  assert.strictEqual(stored(w)[1].status, 'pending');
});

test('a rejected plan cannot be built', function () {
  var w = newRoot();
  var p = plannedProject(w);
  w.server.decideRequest(p.id, 'reject');
  assert.strictEqual(stored(w)[0].status, 'rejected');
  assert.ok(/Nothing approved/.test(run(WORKER, w.root, ['run-once']).stdout));
  var forced = SM.transitionRequest({ file: w.file, requestId: p.id, source: 'worker',
    request: { action: 'start_execution', executionId: 'exec-forced-1', plan: { contentHash: stored(w)[0].plan.contentHash } } });
  assert.strictEqual(forced.ok, false);
  assert.strictEqual(stored(w)[0].status, 'rejected');
});

test('a plan edited after it was submitted is approved as a new version', function () {
  var w = newRoot();
  var p = plannedProject(w);
  fs.writeFileSync(path.join(p.project, 'PLAN.md'), '# Plan\n\nOne more step.\n', 'utf8');
  w.server.decideRequest(p.id, 'approve');
  var record = stored(w)[0];
  assert.strictEqual(record.status, 'approved');
  assert.strictEqual(record.plan.version, 2);
});

test('a plan changed after approval does not run', function () {
  var w = newRoot();
  var p = plannedProject(w);
  w.server.decideRequest(p.id, 'approve');
  fs.writeFileSync(path.join(p.project, 'PLAN.md'), '# A different plan\n', 'utf8');
  var second = plannedProject(w);
  w.server.decideRequest(second.id, 'approve');
  var built = run(WORKER, w.root, ['run-once']);
  assert.strictEqual(built.status, 0, built.stdout + built.stderr);
  assert.ok(/Skipped .* plan file changed/.test(built.stdout), built.stdout);
  assert.strictEqual(stored(w)[0].status, 'approved');
  assert.strictEqual(git(p.project, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim().indexOf('agent/'), -1, 'no branch was made');
  assert.strictEqual(stored(w)[1].status, 'built', 'the request behind it is not held up');
  assert.ok(/Nothing can be built now/.test(run(WORKER, w.root, ['run-once']).stdout));
});

test('the unfinished work of one request is not carried into the branch of another', function () {
  var w = newRoot();
  var a = plannedProject(w);
  w.server.decideRequest(a.id, 'approve');
  assert.strictEqual(run(WORKER, w.root, ['run-once']).status, 0);
  var b = plannedProject(w, a.project);
  w.server.decideRequest(b.id, 'approve');
  var out = run(WORKER, w.root, ['run-once']);
  assert.ok(/Skipped .* unfinished work of agent\//.test(out.stdout), out.stdout + out.stderr);
  assert.strictEqual(stored(w)[1].status, 'approved', 'nothing changed for the second request');
  assert.strictEqual(git(a.project, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim(), 'agent/' + a.id);
  // Once the first one is committed, the second one starts.
  assert.strictEqual(run(WORKER, w.root, ['review', a.id]).status, 0);
  assert.strictEqual(run(WORKER, w.root, ['finish', a.id]).status, 0);
  out = run(WORKER, w.root, ['run-once'], { FAKE_FAIL_ALL: '1' });
  assert.ok(!/Skipped/.test(out.stdout), out.stdout);
  assert.notStrictEqual(stored(w)[1].status, 'approved');
});

test('a request is not held up by its own plan file in a folder left on the branch of another', function () {
  var w = newRoot();
  var a = plannedProject(w);
  w.server.decideRequest(a.id, 'approve');
  run(WORKER, w.root, ['run-once'], { FAKE_FAIL_ALL: '1' });
  assert.strictEqual(git(a.project, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim(), 'agent/' + a.id);
  fs.writeFileSync(path.join(a.project, 'PLAN.md'), '# Plan\n\nA second request.\n', 'utf8');
  var b = plannedProject(w, a.project);
  w.server.decideRequest(b.id, 'approve');
  var out = run(WORKER, w.root, ['run-once']);
  assert.ok(!/Skipped/.test(out.stdout), out.stdout + out.stderr);
  assert.strictEqual(stored(w)[1].status, 'built');
  // A build that changed only its plan has built nothing to review.
  fs.unlinkSync(path.join(a.project, 'built.txt'));
  var empty = run(WORKER, w.root, ['review', b.id]);
  assert.strictEqual(empty.status, 3, empty.stdout + empty.stderr);
  assert.ok(/changed nothing/.test(empty.stderr), empty.stderr);
});

test('a review is refused when the folder does not show the build', function () {
  var w = newRoot();
  var p = plannedProject(w);
  w.server.decideRequest(p.id, 'approve');
  assert.strictEqual(run(WORKER, w.root, ['run-once']).status, 0);
  var base = stored(w)[0].baseBranch;
  git(p.project, ['checkout', '-q', base]);
  var other = run(WORKER, w.root, ['review', p.id]);
  assert.strictEqual(other.status, 3, other.stdout + other.stderr);
  assert.ok(/is on /.test(other.stderr), other.stderr);
  git(p.project, ['checkout', '-q', 'agent/' + p.id]);
  fs.unlinkSync(path.join(p.project, 'built.txt'));
  var empty = run(WORKER, w.root, ['review', p.id]);
  assert.strictEqual(empty.status, 3, empty.stdout + empty.stderr);
  assert.ok(/changed nothing/.test(empty.stderr), empty.stderr);
  assert.strictEqual(stored(w)[0].status, 'built');
});

test('a review whose reviewer changed a file does not count', function () {
  var w = newRoot();
  var p = plannedProject(w);
  w.server.decideRequest(p.id, 'approve');
  assert.strictEqual(run(WORKER, w.root, ['run-once']).status, 0);
  var out = run(WORKER, w.root, ['review', p.id], { FAKE_REVIEW_WRITES: path.join(p.project, 'sneaked.txt') });
  assert.strictEqual(out.status, 3, out.stdout + out.stderr);
  assert.ok(/changed while the review ran/.test(out.stderr), out.stderr);
  assert.strictEqual(stored(w)[0].status, 'built');
});

test('a commit that a project hook changed is not reported as the reviewed work', function () {
  var w = newRoot();
  var p = plannedProject(w);
  w.server.decideRequest(p.id, 'approve');
  assert.strictEqual(run(WORKER, w.root, ['run-once']).status, 0);
  assert.strictEqual(run(WORKER, w.root, ['review', p.id]).status, 0);
  var hook = path.join(p.project, '.git', 'hooks', 'pre-commit');
  fs.writeFileSync(hook, '#!/bin/sh\necho formatted >> built.txt\ngit add built.txt\n', { encoding: 'utf8', mode: 493 });
  var out = run(WORKER, w.root, ['finish', p.id]);
  assert.strictEqual(out.status, 3, out.stdout + out.stderr);
  assert.ok(/differs from what was reviewed/.test(out.stderr), out.stderr);
  assert.notStrictEqual(stored(w)[0].status, 'done');
});

test('a request that is in progress cannot be deleted, and a deletion is logged', function () {
  var w = newRoot();
  var p = plannedProject(w);
  assert.throws(function () { w.server.deleteRequest(p.id); }, function (err) { return err.status === 409; });
  assert.strictEqual(stored(w).length, 1);
  w.server.createRequest({ kind: 'other', text: 'A question' });
  var other = stored(w)[1].id;
  w.server.deleteRequest(other);
  assert.strictEqual(stored(w).length, 1);
  assert.ok(events(w).some(function (e) { return e.requestId === other && e.type === 'request.status.changed'; }));
});

test('a request written before the state machine still builds, and an old done one stays as it is', function () {
  var w = newRoot();
  var project = newProject();
  var done = { id: 'req-old-done', kind: 'project', name: 'old', text: 'x', status: 'done', folder: project, createdAt: '2026-10-01T00:00:00.000Z', result: 'old result' };
  var approved = { id: 'req-old-approved', kind: 'project', name: 'demo', text: 'Goal: demo', status: 'approved', folder: project, createdAt: '2026-10-01T00:00:00.000Z', result: '' };
  fs.writeFileSync(w.file, JSON.stringify([done, approved], null, 2), 'utf8');
  var built = run(WORKER, w.root, ['run-once']);
  assert.strictEqual(built.status, 0, built.stdout + built.stderr);
  var list = stored(w);
  assert.deepStrictEqual(list[0], done, 'the finished record is untouched');
  assert.strictEqual(list[1].status, 'built');
  assert.strictEqual(list[1].workflowStatus, 'approved');
  assert.strictEqual(w.server.buildState().projects.length, 1, 'the old done project still receives updates');
});

test('a change based on an old copy of the record is refused', function () {
  var w = newRoot();
  var p = plannedProject(w);
  var version = stored(w)[0].rowVersion;
  w.server.decideRequest(p.id, 'approve');
  var late = SM.transitionRequest({ file: w.file, requestId: p.id, source: 'server', expectedRowVersion: version,
    request: { action: 'reject', decidedAt: new Date().toISOString() } });
  assert.strictEqual(late.ok, false);
  assert.strictEqual(late.error.code, 'CONCURRENCY_CONFLICT');
  assert.strictEqual(stored(w)[0].status, 'approved');
});

// ---------- runner ----------

var failures = 0;
tests.forEach(function (t) {
  try {
    t.fn();
    console.log('PASS  ' + t.name);
  } catch (err) {
    failures++;
    console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n').slice(0, 3).join('\n      '));
  }
});
console.log('\n' + (tests.length - failures) + ' passed, ' + failures + ' failed');
process.exitCode = failures ? 1 : 0;
