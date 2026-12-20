#!/usr/bin/env node
// Tests for the simplified project form and the update flow for finished projects.
//
//   node .agent/ui/test/project-form.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');

var HTML = path.resolve(__dirname, '..', 'index.html');
var SERVER = path.resolve(__dirname, '..', 'server.js');

function newRoot() {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-form-root-'));
  fs.mkdirSync(path.join(root, '.agent'));
  fs.mkdirSync(path.join(root, '.agent', 'state'));
  var project = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-form-project-'));
  fs.writeFileSync(path.join(project, 'PLAN.md'), '# Plan\n', 'utf8');
  return { root: root, project: project };
}

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('the form no longer asks for users or features, and lets the agent choose the stack', function () {
  var html = fs.readFileSync(HTML, 'utf8');
  assert.strictEqual(html.indexOf('id="proj-users"'), -1, 'users field removed');
  assert.strictEqual(html.indexOf('id="proj-features"'), -1, 'features field removed');
  assert.ok(html.indexOf('يختارها الوكيل') !== -1, 'stack defaults to the agent choosing');
  assert.ok(html.indexOf('id="proj-goal"') !== -1, 'goal kept');
  assert.ok(html.indexOf('id="proj-lang"') !== -1, 'languages kept');
  assert.ok(html.indexOf('id="proj-notes"') !== -1, 'notes kept');
});

test('the form explains that the agent writes the client-facing update page', function () {
  var html = fs.readFileSync(HTML, 'utf8');
  assert.ok(html.indexOf('سجل التحديثات') !== -1, 'mentions the updates page');
});

test('an update request needs a finished project folder', function () {
  var w = newRoot();
  process.env.AGENT_ROOT = w.root;
  delete require.cache[require.resolve(SERVER)];
  var server = require(SERVER);
  assert.throws(function () {
    server.createRequest({ kind: 'update', text: 'Add a contact page' });
  }, /منجز/);
  delete process.env.AGENT_ROOT;
});

test('an update request is accepted for a finished project and lists that project', function () {
  var w = newRoot();
  var list = [{ id: 'req-p', kind: 'project', name: 'demo', text: 'x', status: 'done', createdAt: '', result: '', folder: w.project }];
  fs.writeFileSync(path.join(w.root, '.agent', 'state', 'requests.json'), JSON.stringify(list), 'utf8');
  process.env.AGENT_ROOT = w.root;
  delete require.cache[require.resolve(SERVER)];
  var server = require(SERVER);
  server.createRequest({ kind: 'update', text: 'Add a contact page', folder: w.project });
  var state = server.buildState();
  assert.strictEqual(state.projects.length, 1, 'finished project listed');
  assert.strictEqual(state.projects[0].folder, w.project);
  var update = server.readRequests().filter(function (r) { return r.kind === 'update'; })[0];
  assert.strictEqual(update.folder, w.project);
  delete process.env.AGENT_ROOT;
});

module.exports = tests;

// Run directly with: node .agent/ui/test/project-form.test.js
if (require.main === module) {
  var failures = 0;
  tests.forEach(function (t) {
    try { t.fn(); console.log('PASS  ' + t.name); }
    catch (err) { failures++; console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n')[0]); }
  });
  console.log('\n' + (tests.length - failures) + ' passed, ' + failures + ' failed');
  process.exitCode = failures ? 1 : 0;
}
