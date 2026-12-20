#!/usr/bin/env node
// Tests for the "task done" alert: a sound and a 10-second message when a task edited files.
//
//   node .agent/ui/test/notify.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');

var HOOKS = path.resolve(__dirname, '..', '..', 'hooks');
var NOTIFY = path.join(HOOKS, 'notify-done.js');
var EDIT_HOOK = path.join(HOOKS, 'post-file-edit.js');

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function newRoot() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-notify-test-'));
  ensureDir(path.join(dir, '.agent', 'state'));
  return dir;
}

function run(script, root, stdin, extraEnv) {
  return childProcess.spawnSync(process.execPath, [script], {
    env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: root }, extraEnv || {}),
    input: stdin || '{}',
    encoding: 'utf8'
  });
}

var MARKER = function (root) { return path.join(root, '.agent', 'state', 'edit-pending'); };

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('the edit hook leaves a marker when a task edits a project file', function () {
  var root = newRoot();
  var out = run(EDIT_HOOK, root, JSON.stringify({
    tool_name: 'Edit', tool_input: { file_path: path.join(root, 'CLAUDE.md'), old_string: 'a', new_string: 'b' }
  }));
  assert.strictEqual(out.status, 0, out.stderr);
  assert.ok(fs.existsSync(MARKER(root)), 'marker written');
});

test('the edit hook writes no marker for a file outside the project', function () {
  var root = newRoot();
  run(EDIT_HOOK, root, JSON.stringify({
    tool_name: 'Edit', tool_input: { file_path: 'D:/somewhere/else.txt', old_string: 'a', new_string: 'b' }
  }));
  assert.strictEqual(fs.existsSync(MARKER(root)), false);
});

test('the done hook stays silent when no file was edited in the task', function () {
  var root = newRoot();
  var out = run(NOTIFY, root, '{}', { NOTIFY_DRY_RUN: '1' });
  assert.strictEqual(out.status, 0, out.stderr);
  assert.strictEqual(out.stdout.trim(), '', 'nothing announced');
});

test('the done hook announces once, shows a 10-second message, and clears the marker', function () {
  var root = newRoot();
  fs.writeFileSync(MARKER(root), 'edited', 'utf8');
  var out = run(NOTIFY, root, '{}', { NOTIFY_DRY_RUN: '1' });
  assert.strictEqual(out.status, 0, out.stderr);
  var plan = out.stdout;
  assert.ok(plan.indexOf('System.Windows.Forms') !== -1, 'draws a custom window');
  assert.ok(plan.indexOf('TopMost') !== -1, 'stays above other windows');
  assert.ok(plan.indexOf('FormBorderStyle') !== -1 && plan.indexOf('None') !== -1, 'borderless card, not a system message box');
  assert.ok(/ms\s*-ge\s*10000/.test(plan), 'closes after 10 seconds');
  assert.ok(plan.indexOf('Asterisk') !== -1, 'plays a sound');
  assert.ok(plan.indexOf('task') !== -1 || plan.indexOf('المهمة') !== -1, 'says the task is done');
  assert.strictEqual(fs.existsSync(MARKER(root)), false, 'marker cleared, so the next task starts fresh');
});

test('the done hook never blocks the session: it exits right away', function () {
  var root = newRoot();
  fs.writeFileSync(MARKER(root), 'edited', 'utf8');
  var started = Date.now();
  run(NOTIFY, root, '{}', { NOTIFY_DRY_RUN: '1' });
  assert.ok(Date.now() - started < 5000, 'returned quickly');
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
