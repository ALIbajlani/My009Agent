#!/usr/bin/env node
// Tests for V2 phase 01D: one quality adapter for the serial and the parallel build.
//
//   node .agent/ui/test/quality.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var crypto = require('crypto');
var childProcess = require('child_process');

var HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-quality-home-'));
process.env.USERPROFILE = HOME;
process.env.HOME = HOME;

var AGENT = path.resolve(__dirname, '..', '..');
var WORKER = path.join(AGENT, 'tools', 'worker.js');
var FAKE_CLAUDE = path.join(__dirname, 'fake-claude.js');
var QUALITY = require(path.join(AGENT, 'core', 'quality', 'quality-adapter.js'));
var PROFILES = require(path.join(AGENT, 'core', 'quality', 'profiles.js'));
var ROUTE = require(path.join(AGENT, 'tools', 'route.js'));
var MODERN = Number(process.versions.node.split('.')[0]) >= 18;

var PLAN = { tasks: [
  { id: 'header', text: 'Fix the typo in the header text.', dependsOn: [], affectedFiles: ['header.txt'] },
  { id: 'footer', text: 'Fix the typo in the footer text.', dependsOn: [], affectedFiles: ['footer.txt'] }
] };
// Passes only where a task has run: the files do not exist in the project before the build.
var CHECK_BUILT = 'var fs=require("fs");process.exit(["header.txt","footer.txt","built.txt"].some(function(f){return fs.existsSync(f);})?0:1);';

function git(cwd, args) {
  return childProcess.spawnSync('git', args, { cwd: cwd, encoding: 'utf8' });
}

// A folder with a package.json whose test script is the given node code.
function projectWith(testCode) {
  var dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-quality-project-')));
  fs.writeFileSync(path.join(dir, 'check.js'), testCode, 'utf8');
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { test: 'node check.js' } }), 'utf8');
  return dir;
}

// An agent root and a git project with an approved request, a task plan, and a quality check.
function newWorld(testCode) {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-quality-root-'));
  fs.mkdirSync(path.join(root, '.agent'));
  fs.mkdirSync(path.join(root, '.agent', 'state'));
  var project = projectWith(testCode);
  var planText = JSON.stringify(PLAN, null, 2);
  fs.writeFileSync(path.join(project, 'PLAN.md'), '# Plan\n', 'utf8');
  fs.writeFileSync(path.join(project, 'TASKS.json'), planText, 'utf8');
  git(project, ['init', '-q']);
  git(project, ['add', '-A']);
  git(project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'plan']);
  var file = path.join(root, '.agent', 'state', 'requests.json');
  fs.writeFileSync(file, JSON.stringify([{ id: 'req-q', kind: 'project', name: 'demo', text: 'Goal: demo', status: 'approved',
    folder: project, createdAt: '2026-12-01T00:00:00.000Z', result: '', taskPlanFile: 'TASKS.json', taskCheck: 'npm-test',
    taskPlanHash: crypto.createHash('sha256').update(planText).digest('hex') }], null, 2), 'utf8');
  return { root: root, project: project, file: file, calls: path.join(root, 'calls.log') };
}

function worker(w, args, extraEnv) {
  return childProcess.spawnSync(process.execPath, [WORKER].concat(args), {
    env: Object.assign({}, process.env, { AGENT_ROOT: w.root, CLAUDE_BIN: 'node "' + FAKE_CLAUDE + '"', FAKE_CALL_LOG: w.calls }, extraEnv || {}),
    encoding: 'utf8', timeout: 180000
  });
}

function parallel(w) {
  return worker(w, ['parallel-build', 'req-q'], { CLAUDE_BIN: process.execPath, CLAUDE_BIN_PREFIX: JSON.stringify([FAKE_CLAUDE]) });
}

function stored(w) { return JSON.parse(fs.readFileSync(w.file, 'utf8'))[0]; }
function statuses(record) { return record.executionResult.quality.map(function (q) { return q.status; }); }

// ---------- tests ----------

var tests = [];
function test(name, fn, modernOnly) { tests.push({ name: name, fn: fn, modernOnly: modernOnly }); }

test('a check that was not asked for is skipped, and skipped is not passed', function () {
  var skipped = QUALITY.run({ check: '', cwd: os.tmpdir(), name: 'taskCheck' });
  assert.strictEqual(skipped.status, 'SKIPPED');
  assert.strictEqual(QUALITY.passed(skipped), false);
  assert.strictEqual(QUALITY.blocks(skipped), false);
  assert.strictEqual(QUALITY.run({ check: 'npm-test', cwd: os.tmpdir(), name: 'taskCheck', engineering: false }).status, 'NOT_APPLICABLE');
});

test('an unknown check is an error, and it blocks', function () {
  var result = QUALITY.run({ check: 'make-test', cwd: os.tmpdir(), name: 'taskCheck' });
  assert.strictEqual(result.status, 'ERROR');
  assert.strictEqual(QUALITY.blocks(result), true);
});

test('npm-test passes or fails by the exit code of the project tests, and writes the log', function () {
  var good = projectWith('console.log("all good");');
  var log = path.join(good, 'logs', 'check.log');
  var pass = QUALITY.run({ check: 'npm-test', cwd: good, name: 'taskCheck:a', logPath: log });
  assert.strictEqual(pass.status, 'PASS', pass.output);
  assert.strictEqual(pass.exitCode, 0);
  assert.ok(fs.readFileSync(log, 'utf8').indexOf('all good') !== -1);
  assert.deepStrictEqual(QUALITY.row(pass), { name: 'taskCheck:a', status: 'PASS', exitCode: 0, logPath: log });

  var fail = QUALITY.run({ check: 'npm-test', cwd: projectWith('process.exit(3);'), name: 'taskCheck:a' });
  assert.strictEqual(fail.status, 'FAIL');
  assert.notStrictEqual(fail.exitCode, 0);
  assert.strictEqual(QUALITY.blocks(fail), true);
});

test('a check that runs past its time limit is an error', function () {
  var slow = projectWith('setTimeout(function(){}, 30000);');
  var result = QUALITY.run({ check: 'npm-test', cwd: slow, name: 'taskCheck', timeoutMs: 1500 });
  assert.strictEqual(result.status, 'ERROR');
});

test('node-test runs the test files of the project', function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-quality-node-'));
  fs.writeFileSync(path.join(dir, 'sum.test.js'), 'require("node:test")("adds", function () { require("assert").strictEqual(1 + 1, 2); });', 'utf8');
  assert.strictEqual(QUALITY.run({ check: 'node-test', cwd: dir, name: 'taskCheck' }).status, 'PASS');
}, true);

test('a serial build records a passing check for each task', function () {
  var w = newWorld(CHECK_BUILT);
  var out = worker(w, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.deepStrictEqual(statuses(stored(w)), ['PASS', 'PASS']);
});

test('a build without a task plan runs the chosen check once at the end; with nothing to run it is skipped, not passed', function () {
  function single(testCode, taskCheck) {
    var w = newWorld(testCode);
    var list = JSON.parse(fs.readFileSync(w.file, 'utf8'));
    delete list[0].taskPlanFile;
    delete list[0].taskPlanHash;
    list[0].taskCheck = taskCheck;
    fs.writeFileSync(w.file, JSON.stringify(list), 'utf8');
    return { out: worker(w, ['run-once']), record: stored(w) };
  }
  // Since phase 05 a single build is checked too; before, its check was only recorded as skipped.
  var failing = single('process.exit(1);', 'npm-test');
  assert.notStrictEqual(failing.out.status, 0);
  assert.strictEqual(failing.record.error.code, 'QUALITY_FAILED');
  var passing = single(CHECK_BUILT, 'npm-test');
  assert.strictEqual(passing.out.status, 0, passing.out.stdout + passing.out.stderr);
  assert.deepStrictEqual(statuses(passing.record), ['PASS']);

  var w = newWorld('process.exit(1);');
  fs.writeFileSync(path.join(w.project, 'package.json'), '{"name":"fixture"}', 'utf8');
  git(w.project, ['add', '-A']);
  git(w.project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'no tests']);
  setRequest(w, function (r) { delete r.taskPlanFile; delete r.taskPlanHash; delete r.taskCheck; });
  var out = worker(w, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.deepStrictEqual(statuses(stored(w)), ['SKIPPED']);
});

test('a parallel build runs the same check inside each task worktree', function () {
  var w = newWorld(CHECK_BUILT);
  var out = parallel(w);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var record = stored(w);
  assert.strictEqual(record.status, 'built');
  assert.deepStrictEqual(statuses(record), ['PASS', 'PASS', 'PASS'], 'each task, then the merged result');
  assert.ok(fs.existsSync(path.join(w.root, '.agent', 'state', 'runs', 'req-q-header-check.log')));
}, true);

test('a failing check stops both builds the same way, after one repair attempt', function () {
  var first = ROUTE.route({ kind: 'build', text: PLAN.tasks[0].text, affectedFiles: PLAN.tasks[0].affectedFiles }).model;
  var repair = ROUTE.escalate(first);

  var serial = newWorld('process.exit(1);');
  assert.notStrictEqual(worker(serial, ['run-once']).status, 0);
  var one = stored(serial);
  assert.strictEqual(one.status, 'failed');
  assert.strictEqual(statuses(one)[0], 'FAIL');
  assert.strictEqual(one.error.code, 'QUALITY_FAILED');
  assert.ok(fs.readFileSync(serial.calls, 'utf8').indexOf('model=' + repair) !== -1, 'serial repair with a stronger model');

  var par = newWorld('process.exit(1);');
  assert.notStrictEqual(parallel(par).status, 0);
  var two = stored(par);
  assert.strictEqual(two.status, 'failed');
  assert.strictEqual(statuses(two)[0], 'FAIL');
  assert.strictEqual(two.error.code, 'QUALITY_FAILED');
  assert.ok(fs.readFileSync(par.calls, 'utf8').indexOf('model=' + repair) !== -1, 'parallel repair with a stronger model');
  assert.strictEqual(two.executionResult.workspace.cleaned, true);
}, true);

// ---------- runner ----------

// ---------- phase 05: project profiles and the check on the whole result ----------

function setRequest(w, fn) {
  var list = JSON.parse(fs.readFileSync(w.file, 'utf8'));
  fn(list[0]);
  fs.writeFileSync(w.file, JSON.stringify(list, null, 2), 'utf8');
}

function autoCheck(w) { fs.writeFileSync(path.join(w.root, '.agent', 'state', 'quality.json'), '{"autoProjectCheck":true}', 'utf8'); }

test('the check runs with CI set, so a test runner that watches for changes runs once', function () {
  var dir = projectWith('process.exit(process.env.CI === "true" ? 0 : 1);');
  assert.strictEqual(QUALITY.run({ check: 'npm-test', cwd: dir, name: 'projectCheck' }).status, 'PASS');
});

test('a project profile is found from the files of the project', function () {
  function folder(files) {
    var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-profile-'));
    Object.keys(files).forEach(function (name) {
      if (name.indexOf('/') !== -1) { fs.mkdirSync(path.join(dir, name.split('/')[0])); }
      fs.writeFileSync(path.join(dir, name), files[name], 'utf8');
    });
    return dir;
  }
  assert.strictEqual(PROFILES.detect(folder({ 'notes.txt': 'x' })), 'base');
  assert.strictEqual(PROFILES.detect(folder({ 'requirements.txt': 'flask' })), 'python');
  assert.strictEqual(PROFILES.detect(folder({ 'package.json': '{"name":"a"}' })), 'nodejs');
  assert.strictEqual(PROFILES.detect(folder({ 'package.json': '{"dependencies":{"react":"18"}}' })), 'react');
  assert.strictEqual(PROFILES.detect(folder({ 'package.json': '{"dependencies":{"react":"15.6.2","@microsoft/sp-core-library":"1.4"}}' })), 'spfx');
  assert.strictEqual(PROFILES.detect(folder({ 'package.json': '{}', 'config/package-solution.json': '{}' })), 'spfx');
  assert.strictEqual(PROFILES.detect(folder({ 'package.json': 'not json' })), 'base');
});

test('the project check comes from the request, or from a real test script, and is skipped without installed packages', function () {
  var withTests = projectWith('process.exit(0);');
  var AUTO = { auto: true };
  assert.strictEqual(PROFILES.checks(withTests, {}, [])[0].check, '', 'off until the user turns it on');
  assert.deepStrictEqual(PROFILES.checks(withTests, {}, [], AUTO), [{ name: 'projectCheck', check: 'npm-test' }]);
  assert.strictEqual(PROFILES.checks(withTests, { taskCheck: 'node-test' }, [])[0].check, 'node-test');
  fs.writeFileSync(path.join(withTests, 'package.json'), JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }), 'utf8');
  assert.strictEqual(PROFILES.checks(withTests, {}, [], AUTO)[0].check, '');
  fs.writeFileSync(path.join(withTests, 'package.json'), JSON.stringify({ scripts: { test: 'node check.js' }, dependencies: { leftpad: '1' } }), 'utf8');
  assert.strictEqual(PROFILES.checks(withTests, {}, [], AUTO)[0].check, '', 'packages are not installed, so the tests cannot run');
  var installed = projectWith('process.exit(0);');
  fs.mkdirSync(path.join(installed, 'node_modules'));
  assert.strictEqual(PROFILES.checks(withTests, {}, [], { auto: true, depsFrom: installed })[0].check, 'npm-test', 'a worktree uses the packages of its project');
  assert.strictEqual(PROFILES.checks(withTests, { taskCheck: 'npm-test' }, [])[0].check, 'npm-test', 'the operator asked for it');
});

test('only an SPFx project gets the compatibility rules, on the files the build changed', function () {
  var dir = projectWith('process.exit(0);');
  fs.writeFileSync(path.join(dir, 'old.js'), 'var a = Array.from(list);\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'new.js'), 'var b = Array.from(list);\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'fine.js'), 'var c = 1;\n', 'utf8');
  assert.strictEqual(PROFILES.checks(dir, {}, ['new.js']).length, 1, 'a Node project has no compatibility check');
  fs.mkdirSync(path.join(dir, 'config'));
  fs.writeFileSync(path.join(dir, 'config', 'package-solution.json'), '{}', 'utf8');
  var compat = PROFILES.checks(dir, {}, ['new.js', 'gone.js', 'README.md'])[1];
  assert.deepStrictEqual(compat, { name: 'compat', check: 'compat', files: ['new.js'] });
  var bad = QUALITY.run({ check: 'compat', cwd: dir, name: 'compat', files: ['new.js'] });
  assert.strictEqual(bad.status, 'FAIL', bad.output);
  assert.ok(bad.output.indexOf('Array.from') !== -1);
  assert.strictEqual(QUALITY.run({ check: 'compat', cwd: dir, name: 'compat', files: ['fine.js'] }).status, 'PASS');
});

test('a build without a chosen check still runs the project tests at the end, and a failure stops it', function () {
  var off = newWorld('process.exit(1);');
  setRequest(off, function (r) { delete r.taskCheck; });
  assert.strictEqual(worker(off, ['run-once']).status, 0, 'without the setting the tests of the project are not run');
  assert.deepStrictEqual(statuses(stored(off)), ['SKIPPED']);

  var good = newWorld(CHECK_BUILT);
  autoCheck(good);
  setRequest(good, function (r) { delete r.taskCheck; });
  var out = worker(good, ['run-once']);
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  var built = stored(good);
  assert.strictEqual(built.status, 'built');
  assert.strictEqual(built.qualityProfile, 'nodejs');
  assert.deepStrictEqual(built.executionResult.quality.map(function (q) { return q.name + ' ' + q.status; }), ['projectCheck PASS']);

  var bad = newWorld('process.exit(1);');
  autoCheck(bad);
  setRequest(bad, function (r) { delete r.taskCheck; });
  assert.notStrictEqual(worker(bad, ['run-once']).status, 0);
  var failed = stored(bad);
  assert.strictEqual(failed.status, 'failed');
  assert.strictEqual(failed.error.code, 'QUALITY_FAILED');
  assert.strictEqual(failed.executionResult.quality[0].status, 'FAIL');
});

test('a parallel build checks the merged result before it publishes the branch', function () {
  // Each task passes alone; the two together do not.
  var w = newWorld('var fs=require("fs");process.exit(fs.existsSync("header.txt")&&fs.existsSync("footer.txt")?1:0);');
  assert.notStrictEqual(parallel(w).status, 0);
  var record = stored(w);
  assert.strictEqual(record.status, 'failed');
  assert.strictEqual(record.error.code, 'QUALITY_FAILED');
  assert.deepStrictEqual(record.executionResult.quality.map(function (q) { return q.name.split(':')[0] + ' ' + q.status; }),
    ['taskCheck PASS', 'taskCheck PASS', 'projectCheck FAIL']);
  assert.notStrictEqual(git(w.project, ['rev-parse', '--verify', '--quiet', 'refs/heads/agent/req-q']).status, 0, 'no request branch');
}, true);

var failures = 0;
var skippedCount = 0;
tests.forEach(function (t) {
  if (t.modernOnly && !MODERN) { skippedCount++; console.log('SKIP  ' + t.name + ' (needs Node 18 or newer)'); return; }
  try {
    t.fn();
    console.log('PASS  ' + t.name);
  } catch (err) {
    failures++;
    console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n').slice(0, 4).join('\n      '));
  }
});
console.log('\n' + (tests.length - failures - skippedCount) + ' passed, ' + failures + ' failed' + (skippedCount ? ', ' + skippedCount + ' skipped' : ''));
process.exitCode = failures ? 1 : 0;
