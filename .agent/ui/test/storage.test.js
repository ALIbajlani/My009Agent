#!/usr/bin/env node
// Tests for V2 phase 02: the requests are stored in SQLite, with requests.json as a mirror.
//
//   node-agent009.cmd .agent/ui/test/storage.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');

var AGENT = path.resolve(__dirname, '..', '..');
var SM = require(path.join(AGENT, 'core', 'state-machine'));
var STORE = require(path.join(AGENT, 'core', 'storage', 'request-store.js'));
var RUNTIME = require(path.join(AGENT, 'core', 'storage', 'runtime.js'));
var REQUESTS = path.join(AGENT, 'tools', 'requests.js');
var DB_TOOL = path.join(AGENT, 'tools', 'db.js');
var DOCTOR = path.join(AGENT, 'tools', 'doctor.js');

var OLD = [
  { id: 'req-old', kind: 'skill', name: 'old one', text: 'from before the database', status: 'done', createdAt: '2026-11-01T00:00:00.000Z', result: 'x', oddField: { kept: true } },
  { id: 'req-wait', kind: 'skill', name: 'waiting', text: 't', status: 'pending', createdAt: '2026-11-02T00:00:00.000Z', result: '' }
];

function newState(list) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-storage-'));
  var file = path.join(dir, 'requests.json');
  if (list !== undefined) { fs.writeFileSync(file, typeof list === 'string' ? list : JSON.stringify(list, null, 2), 'utf8'); }
  return { dir: dir, file: file };
}

var counter = 0;
function add(s, name) {
  var result = SM.createRequestGuarded({ file: s.file, input: { id: 'req-t' + (++counter), kind: 'skill', name: name, text: 'write it' }, source: 'system' });
  assert.ok(result.ok, JSON.stringify(result.error));
  return result.record;
}

function mirror(s) { return JSON.parse(fs.readFileSync(s.file, 'utf8')); }
function backups(s) { var dir = path.join(s.dir, 'backup'); return fs.existsSync(dir) ? fs.readdirSync(dir) : []; }

var tests = [];
function test(name, fn, when) { tests.push({ name: name, fn: fn, when: when === undefined ? STORE.available() : when }); }

test('a fresh state creates the database, and the mirror shows what it holds', function () {
  var s = newState();
  var made = add(s, 'first');
  assert.ok(fs.existsSync(STORE.dbFile(s.file)));
  assert.deepStrictEqual(STORE.exportList(s.file), mirror(s));
  assert.strictEqual(mirror(s)[0].id, made.id);
  var status = STORE.status(s.file);
  assert.strictEqual(status.integrity, 'ok');
  assert.strictEqual(status.requests, 1);
  assert.strictEqual(status.mirrorInStep, true);
  assert.ok(status.events >= 1, 'the creation event is stored');
});

test('an old requests.json is moved in whole, after a backup', function () {
  var s = newState(OLD);
  var original = fs.readFileSync(s.file, 'utf8');
  add(s, 'new one');
  var stored = STORE.exportList(s.file);
  assert.strictEqual(stored.length, 3);
  assert.deepStrictEqual(stored[0], OLD[0], 'an old record keeps every field, also the unknown ones');
  assert.deepStrictEqual(stored[1], OLD[1]);
  assert.strictEqual(backups(s).length, 1);
  assert.strictEqual(fs.readFileSync(path.join(s.dir, 'backup', backups(s)[0]), 'utf8'), original);
});

test('the state is still there after the mirror is lost', function () {
  var s = newState();
  var made = add(s, 'kept');
  fs.unlinkSync(s.file);
  add(s, 'second');
  assert.deepStrictEqual(mirror(s).map(function (r) { return r.name; }), ['kept', 'second']);
  assert.strictEqual(mirror(s)[0].id, made.id);
});

test('a mirror that is not valid JSON is refused, and nothing is lost', function () {
  var s = newState();
  add(s, 'safe');
  fs.writeFileSync(s.file, '{ broken', 'utf8');
  var result = SM.createRequestGuarded({ file: s.file, input: { id: 'req-x1', kind: 'skill', name: 'x', text: 't' }, source: 'system' });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(fs.readFileSync(s.file, 'utf8'), '{ broken', 'the file is left as it is');
  assert.strictEqual(STORE.exportList(s.file).length, 1, 'the database still has the request');
});

test('a mirror write that did not finish does not undo the last change', function () {
  var s = newState();
  add(s, 'one');
  var before = fs.readFileSync(s.file, 'utf8');
  add(s, 'two');
  fs.writeFileSync(s.file, before, 'utf8');   // as if the second mirror write never happened
  add(s, 'three');
  assert.deepStrictEqual(mirror(s).map(function (r) { return r.name; }), ['one', 'two', 'three']);
  assert.strictEqual(backups(s).length, 0, 'nothing was imported');
});

test('a change made in the file from outside is taken in, after a backup', function () {
  var s = newState();
  add(s, 'one');
  var edited = mirror(s);
  edited[0].name = 'renamed by hand';
  fs.writeFileSync(s.file, JSON.stringify(edited), 'utf8');
  add(s, 'two');
  assert.deepStrictEqual(STORE.exportList(s.file).map(function (r) { return r.name; }), ['renamed by hand', 'two']);
  assert.strictEqual(backups(s).length, 1);
});

test('the db tool prints the status and the stored list, and the doctor checks the database', function () {
  var agentRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-storage-root-'));
  fs.mkdirSync(path.join(agentRoot, '.agent'));
  fs.mkdirSync(path.join(agentRoot, '.agent', 'state'));
  var file = path.join(agentRoot, '.agent', 'state', 'requests.json');
  SM.createRequestGuarded({ file: file, input: { id: 'req-tool1', kind: 'skill', name: 'tool', text: 't' }, source: 'system' });
  var env = Object.assign({}, process.env, { AGENT_ROOT: agentRoot, CLAUDE_BIN: 'stub' });
  var status = JSON.parse(childProcess.spawnSync(process.execPath, [DB_TOOL, 'status'], { env: env, encoding: 'utf8' }).stdout);
  assert.strictEqual(status.integrity, 'ok');
  var exported = JSON.parse(childProcess.spawnSync(process.execPath, [DB_TOOL, 'export'], { env: env, encoding: 'utf8' }).stdout);
  assert.strictEqual(exported[0].name, 'tool');
  var doctor = JSON.parse(childProcess.spawnSync(process.execPath, [DOCTOR, '--json'], { env: env, encoding: 'utf8' }).stdout);
  var check = doctor.checks.filter(function (c) { return c.name === 'database'; })[0];
  assert.strictEqual(check.status, 'OK', check.message);
});

// On a Node without SQLite, an entry script starts itself again on the application's Node.
test('requests.js started on an old Node still writes to the database', function () {
  var agentRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-storage-old-'));
  fs.mkdirSync(path.join(agentRoot, '.agent'));
  fs.mkdirSync(path.join(agentRoot, '.agent', 'state'));
  var file = path.join(agentRoot, '.agent', 'state', 'requests.json');
  fs.writeFileSync(file, JSON.stringify([OLD[1]]), 'utf8');
  var out = childProcess.spawnSync(process.execPath, [REQUESTS, 'done', 'req-wait', 'written'], {
    env: Object.assign({}, process.env, { AGENT_ROOT: agentRoot }), encoding: 'utf8' });
  assert.strictEqual(out.status, 0, out.stdout + out.stderr);
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8'))[0].status, 'done');
  assert.ok(fs.existsSync(path.join(agentRoot, '.agent', 'state', 'agent009.db')), 'the database was used');
}, !STORE.available() && Boolean(RUNTIME.applicationNode()));

test('a change that reached the database and not the mirror is never lost to the old mirror', function () {
  var s = newState();
  function reader(file) { return { ok: true, records: JSON.parse(fs.readFileSync(file, 'utf8')) }; }
  function writes(file, text) { fs.writeFileSync(file, text, 'utf8'); }
  function fails() { throw new Error('disk full'); }
  STORE.write(s.file, [{ id: 'req-a', status: 'pending' }], writes);
  assert.throws(function () { STORE.write(s.file, [{ id: 'req-a', status: 'approved' }], fails); });
  assert.strictEqual(STORE.read(s.file, reader).records[0].status, 'approved');
  assert.strictEqual(mirror(s)[0].status, 'approved', 'the read brought the mirror in step');
  assert.throws(function () { STORE.write(s.file, [{ id: 'req-a', status: 'built' }], fails); });
  assert.strictEqual(STORE.read(s.file, reader).records[0].status, 'built', 'the old mirror was not imported over the database');
  assert.deepStrictEqual(backups(s), []);
});

var failures = 0;
var skipped = 0;
tests.forEach(function (t) {
  if (!t.when) { skipped++; console.log('SKIP  ' + t.name); return; }
  try { t.fn(); console.log('PASS  ' + t.name); }
  catch (err) { failures++; console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n').slice(0, 4).join('\n      ')); }
});
console.log('\n' + (tests.length - failures - skipped) + ' passed, ' + failures + ' failed' + (skipped ? ', ' + skipped + ' skipped' : ''));
process.exitCode = failures ? 1 : 0;
