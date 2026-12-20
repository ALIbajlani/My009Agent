#!/usr/bin/env node
// Tests for token efficiency: the worker keeps its fixed rules in files that are sent as an
// appended system prompt (part of the cached prefix), sends only the task in the message,
// and records the real token use of every run.
//
//   node .agent/ui/test/caching.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');

var AGENT = path.resolve(__dirname, '..', '..');
var WORKER = path.join(AGENT, 'tools', 'worker.js');
var FAKE_CLAUDE = path.join(__dirname, 'fake-claude.js');
var BUILD_RULES = path.join(AGENT, 'prompts', 'build-rules.md');
var REVIEW_RULES = path.join(AGENT, 'prompts', 'review-rules.md');

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function git(cwd, args) {
  return childProcess.spawnSync('git', args, { cwd: cwd, encoding: 'utf8' });
}

function newWorld() {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-cache-root-'));
  ensureDir(path.join(root, '.agent', 'state'));
  var project = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-cache-project-'));
  git(project, ['init', '-q']);
  fs.writeFileSync(path.join(project, 'PLAN.md'), '# Plan\n', 'utf8');
  git(project, ['add', '-A']);
  git(project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'plan']);
  var list = [{ id: 'req-c1', kind: 'project', name: 'demo', text: 'Fix the typo in the footer text.', status: 'approved', createdAt: '', result: '', folder: project }];
  fs.writeFileSync(path.join(root, '.agent', 'state', 'requests.json'), JSON.stringify(list), 'utf8');
  return { root: root, project: project, log: path.join(root, 'claude-calls.log') };
}

function worker(w, args) {
  return childProcess.spawnSync(process.execPath, [WORKER].concat(args), {
    env: Object.assign({}, process.env, { AGENT_ROOT: w.root, CLAUDE_BIN: 'node "' + FAKE_CLAUDE + '"', FAKE_CALL_LOG: w.log }),
    encoding: 'utf8',
    timeout: 120000
  });
}

function request(w) {
  return JSON.parse(fs.readFileSync(path.join(w.root, '.agent', 'state', 'requests.json'), 'utf8'))[0];
}

function systemFilesUsed(w) {
  return fs.readFileSync(w.log, 'utf8').split('\n')
    .filter(function (l) { return l.indexOf('system=') === 0; })
    .map(function (l) { return path.resolve(l.slice('system='.length)); });
}

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('the fixed rule files exist and name no request, so they never change between runs', function () {
  var build = fs.readFileSync(BUILD_RULES, 'utf8');
  var review = fs.readFileSync(REVIEW_RULES, 'utf8');
  assert.ok(build.indexOf('Do not push') !== -1, 'build rules carry the git limits');
  assert.ok(review.indexOf('VERDICT: OK') !== -1, 'review rules carry the verdict format');
  assert.ok(!/req-[a-z0-9]/.test(build + review), 'no request id inside fixed rules');
});

test('the task message carries only the task, not the fixed rules', function () {
  var w = require(WORKER);
  var a = w.buildTask({ id: 'req-1', kind: 'project', text: 'Goal A' }, '/project/a');
  var b = w.buildTask({ id: 'req-2', kind: 'update', text: 'Goal B' }, '/project/b');
  assert.ok(a.indexOf('req-1') !== -1 && a.indexOf('Goal A') !== -1, 'task details present');
  assert.ok(b.indexOf('UPDATES/req-2.md') !== -1, 'an update points at its own change plan');
  assert.strictEqual(a.indexOf('Do not push'), -1, 'rules are not repeated in the message');
});

test('the build sends the build rules as a system prompt file and records the real token use', function () {
  var w = newWorld();
  var out = worker(w, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.deepStrictEqual(systemFilesUsed(w), [path.resolve(BUILD_RULES)]);
  var usage = request(w).usage;
  assert.strictEqual(usage.length, 1);
  assert.strictEqual(usage[0].phase, 'build');
  assert.strictEqual(usage[0].model, 'claude-haiku-5-5');
  assert.strictEqual(usage[0].cacheRead, 900);
  assert.strictEqual(usage[0].costUsd, 0.002);
});

test('the review uses the review rules file, reads the verdict from JSON, and adds its token use', function () {
  var w = newWorld();
  assert.strictEqual(worker(w, ['run-once']).status, 0);
  var out = worker(w, ['review', 'req-c1']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.strictEqual(request(w).verdict, 'OK');
  assert.deepStrictEqual(systemFilesUsed(w), [path.resolve(BUILD_RULES), path.resolve(REVIEW_RULES)]);
  var usage = request(w).usage;
  assert.strictEqual(usage.length, 2);
  assert.strictEqual(usage[1].phase, 'review');
  assert.strictEqual(usage[1].model, 'claude-opus-5-5');
});

test('the panel shows each request\'s token use, including what came from the cache', function () {
  var html = fs.readFileSync(path.join(AGENT, 'ui', 'index.html'), 'utf8');
  assert.ok(html.indexOf('من الكاش') !== -1, 'cache share shown');
  assert.ok(html.indexOf('usageSummary') !== -1, 'usage summary rendered');
});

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
