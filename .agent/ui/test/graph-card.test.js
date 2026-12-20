#!/usr/bin/env node
// Tests for the code map (Graphify) card: how far the map is behind the code, and how the panel shows it.
//
//   node .agent/ui/test/graph-card.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');

var SERVER = path.resolve(__dirname, '..', 'server.js');
var HTML = path.resolve(__dirname, '..', 'index.html');
var BUILT_AT = new Date('2026-01-01T12:00:00Z');

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

// Writes a file and sets its modification time relative to when the map was built.
function writeAt(root, rel, secondsFromBuild) {
  var full = path.join(root, rel);
  ensureDir(path.dirname(full));
  fs.writeFileSync(full, '// x\n', 'utf8');
  var t = new Date(BUILT_AT.getTime() + secondsFromBuild * 1000);
  fs.utimesSync(full, t, t);
}

function newRoot(withGraph) {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-graph-'));
  ensureDir(path.join(root, '.agent', 'state'));
  if (withGraph) {
    ensureDir(path.join(root, 'graphify-out'));
    var graph = path.join(root, 'graphify-out', 'graph.json');
    fs.writeFileSync(graph, JSON.stringify({ nodes: [{ id: 'a' }, { id: 'b' }], links: [{ source: 'a', target: 'b' }] }), 'utf8');
    fs.utimesSync(graph, BUILT_AT, BUILT_AT);
  }
  return root;
}

function statusOf(root) {
  process.env.AGENT_ROOT = root;
  delete require.cache[require.resolve(SERVER)];
  var status = require(SERVER).graphStatus();
  delete process.env.AGENT_ROOT;
  return status;
}

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('no map yet: freshness is missing', function () {
  var root = newRoot(false);
  writeAt(root, 'src/a.ts', 10);
  assert.strictEqual(statusOf(root).freshness, 'missing');
});

test('no code changed since the map was built: fresh', function () {
  var root = newRoot(true);
  writeAt(root, 'src/a.ts', -100);
  writeAt(root, 'src/b.js', -50);
  var s = statusOf(root);
  assert.strictEqual(s.freshness, 'fresh');
  assert.strictEqual(s.changedFiles, 0);
  assert.strictEqual(s.codeFiles, 2);
  assert.strictEqual(s.nodes, 2);
  assert.strictEqual(s.links, 1);
});

test('a few files changed since the build: behind, with their names', function () {
  var root = newRoot(true);
  writeAt(root, 'src/a.ts', -100);
  writeAt(root, 'src/b.ts', 60);
  writeAt(root, 'src/c.tsx', 120);
  var s = statusOf(root);
  assert.strictEqual(s.freshness, 'behind');
  assert.strictEqual(s.changedFiles, 2);
  assert.deepStrictEqual(s.changedSample.sort(), ['src/b.ts', 'src/c.tsx']);
});

test('many files changed since the build: stale', function () {
  var root = newRoot(true);
  for (var i = 0; i < 8; i++) { writeAt(root, 'src/f' + i + '.ts', 60); }
  var s = statusOf(root);
  assert.strictEqual(s.freshness, 'stale');
  assert.strictEqual(s.changedFiles, 8);
  assert.ok(s.changedSample.length <= 5, 'sample is capped');
});

test('in a client project, generated, dependency, and agent folders and non-code files are not counted', function () {
  var root = newRoot(true);
  writeAt(root, 'src/app.ts', -100);
  writeAt(root, 'node_modules/x/index.js', 60);
  writeAt(root, 'graphify-out/cache/a.json', 60);
  writeAt(root, '.agent/tools/t.js', 60);
  writeAt(root, 'dist/bundle.js', 60);
  writeAt(root, 'README.md', 60);
  assert.strictEqual(statusOf(root).changedFiles, 0);
});

test('when all code lives in .agent (the agent\'s own project), those files are counted', function () {
  var root = newRoot(true);
  writeAt(root, '.agent/tools/a.js', -100);
  writeAt(root, '.agent/ui/server.js', 60);
  var s = statusOf(root);
  assert.strictEqual(s.codeFiles, 2);
  assert.strictEqual(s.changedFiles, 1);
  assert.strictEqual(s.freshness, 'behind');
});

test('a successful check newer than the changes counts as fresh, even if graph.json was not rewritten', function () {
  var root = newRoot(true);
  writeAt(root, 'src/a.ts', 60);
  var marker = path.join(root, '.agent', 'state', 'graph-checked');
  fs.writeFileSync(marker, 'ok\n', 'utf8');
  var later = new Date(BUILT_AT.getTime() + 120 * 1000);
  fs.utimesSync(marker, later, later);
  assert.strictEqual(statusOf(root).freshness, 'fresh');
});

test('the card names Graphify, explains its numbers, and colors the button by freshness', function () {
  var html = fs.readFileSync(HTML, 'utf8');
  assert.ok(html.indexOf('خريطة الكود') !== -1 && html.indexOf('Graphify') !== -1, 'title names the tool');
  assert.ok(html.indexOf('العلاقات') !== -1, 'links explained as relations');
  ['btn-fresh', 'btn-behind', 'btn-stale'].forEach(function (cls) {
    assert.ok(html.indexOf(cls) !== -1, 'button class ' + cls);
  });
  var css = fs.readFileSync(path.resolve(__dirname, '..', 'panel.css'), 'utf8');
  ['btn-fresh', 'btn-behind', 'btn-stale'].forEach(function (cls) {
    assert.ok(css.indexOf('.' + cls) !== -1, 'style for ' + cls);
  });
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
