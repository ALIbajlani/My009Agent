#!/usr/bin/env node
// Tests for V2 phase 01F: the read-only doctor.
//
//   node .agent/ui/test/doctor.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');

var DOCTOR = path.resolve(__dirname, '..', '..', 'tools', 'doctor.js');

function newRoot(requestsText, settings) {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-doctor-'));
  fs.mkdirSync(path.join(root, '.agent'));
  fs.mkdirSync(path.join(root, '.agent', 'state'));
  fs.mkdirSync(path.join(root, '.claude'));
  fs.writeFileSync(path.join(root, '.claude', 'settings.json'), JSON.stringify(settings || { hooks: {} }), 'utf8');
  var file = path.join(root, '.agent', 'state', 'requests.json');
  if (requestsText !== undefined) { fs.writeFileSync(file, requestsText, 'utf8'); }
  return { root: root, file: file };
}

function doctor(w, env) {
  var out = childProcess.spawnSync(process.execPath, [DOCTOR, '--json'], {
    env: Object.assign({}, process.env, { AGENT_ROOT: w.root, CLAUDE_BIN: 'stub' }, env || {}), encoding: 'utf8' });
  var report = JSON.parse(out.stdout);
  report.code = out.status;
  report.by = {};
  report.checks.forEach(function (c) { report.by[c.name] = c; });
  return report;
}

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('a healthy agent is ready, and the doctor does not change the requests file', function () {
  var w = newRoot(JSON.stringify([{ id: 'req-a', kind: 'skill', name: 's', text: 't', status: 'pending', createdAt: new Date().toISOString() }]));
  var before = fs.readFileSync(w.file);
  var mtime = fs.statSync(w.file).mtimeMs;
  var report = doctor(w);
  assert.strictEqual(report.code, 0, JSON.stringify(report.checks));
  assert.strictEqual(report.ready, true);
  assert.strictEqual(report.by.state.status, 'OK');
  assert.notStrictEqual(report.by.database.status, 'FAIL');
  assert.ok(before.equals(fs.readFileSync(w.file)));
  assert.strictEqual(fs.statSync(w.file).mtimeMs, mtime);
});

test('a broken requests file is reported and left as it is', function () {
  var w = newRoot('{ broken');
  var report = doctor(w);
  assert.strictEqual(report.code, 1);
  assert.strictEqual(report.by.state.status, 'FAIL');
  assert.ok(/not changed/.test(report.by.state.message));
  assert.strictEqual(fs.readFileSync(w.file, 'utf8'), '{ broken');
});

test('a request with an unknown status and a stuck build are reported as warnings', function () {
  var old = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
  var w = newRoot(JSON.stringify([
    { id: 'req-odd', kind: 'project', name: 'p', text: 't', status: 'teleported', createdAt: old },
    { id: 'req-run', kind: 'project', name: 'p', text: 't', status: 'running', createdAt: old }
  ]));
  var report = doctor(w);
  assert.strictEqual(report.code, 0, 'warnings do not fail the check');
  assert.strictEqual(report.by.state.status, 'WARN');
  assert.ok(report.by.state.message.indexOf('req-odd') !== -1);
  assert.ok(report.by.stuck.message.indexOf('req-run') !== -1);
});

test('a hook that points to a missing script fails the check', function () {
  var w = newRoot('[]', { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node .agent/hooks/gone.js Stop' }] }] } });
  var report = doctor(w);
  assert.strictEqual(report.code, 1);
  assert.ok(report.by.hooks.message.indexOf('gone.js') !== -1);
});

test('a missing claude command fails the check', function () {
  var report = doctor(newRoot('[]'), { CLAUDE_BIN: '', PATH: path.dirname(process.execPath), Path: path.dirname(process.execPath) });
  assert.strictEqual(report.by.claude.status, 'FAIL');
});

var failures = 0;
tests.forEach(function (t) {
  try { t.fn(); console.log('PASS  ' + t.name); }
  catch (err) { failures++; console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n').slice(0, 3).join('\n      ')); }
});
console.log('\n' + (tests.length - failures) + ' passed, ' + failures + ' failed');
process.exitCode = failures ? 1 : 0;
