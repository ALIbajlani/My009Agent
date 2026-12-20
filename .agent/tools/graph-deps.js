#!/usr/bin/env node
// Prints file-level dependencies from graphify-out/graph.json.
//
// Usage (run from the project root):
//   node .agent/tools/graph-deps.js <file>        files that <file> depends on (outgoing)
//   node .agent/tools/graph-deps.js <file> --in   files that depend on <file> (impact)
//
// <file> may be a repo-relative path or a bare file name (e.g. DataService.ts).
'use strict';

var fs = require('fs');
var path = require('path');

// Membership and intra-file edges say nothing about cross-file dependency.
var EXCLUDED_RELATIONS = { contains: true, declares: true, method: true, defines: true };

var args = process.argv.slice(2);
var incoming = args.indexOf('--in') !== -1;
var target = args.filter(function (a) { return a !== '--in'; })[0];

if (!target) {
  console.error('Usage: node .agent/tools/graph-deps.js <file> [--in]');
  process.exit(1);
}

var graphPath = path.join(process.cwd(), 'graphify-out', 'graph.json');
if (!fs.existsSync(graphPath)) {
  console.error('graphify-out/graph.json not found. Build it first: graphify update .');
  process.exit(1);
}

var graph = JSON.parse(fs.readFileSync(graphPath, 'utf8'));
var edges = graph.links || graph.edges || [];
var nodeById = {};
graph.nodes.forEach(function (node) { nodeById[node.id] = node; });

// External packages are "concept" nodes whose source_file is package.json; show them by name.
function fileOf(id) {
  var node = nodeById[id];
  if (!node) { return null; }
  if (node.file_type === 'concept') { return 'package:' + node.label; }
  return node.source_file;
}

function matchesTarget(file) {
  if (!file) { return false; }
  var normalized = target.split(path.sep).join('/');
  return file === normalized || file.slice(-(normalized.length + 1)) === '/' + normalized ||
    (normalized.indexOf('/') === -1 && path.basename(file) === normalized);
}

var deps = {};
edges.forEach(function (edge) {
  if (EXCLUDED_RELATIONS[edge.relation]) { return; }

  var from = fileOf(edge.source);
  var to = fileOf(edge.target);
  var self = incoming ? to : from;
  var other = incoming ? from : to;

  if (!matchesTarget(self) || !other || matchesTarget(other)) { return; }

  if (!deps[other]) { deps[other] = []; }
  if (deps[other].indexOf(edge.relation) === -1) { deps[other].push(edge.relation); }
});

var label = incoming ? 'Files that depend on' : 'Dependencies of';
var keys = Object.keys(deps).sort();

console.log(label + ' ' + target + ' (' + keys.length + ')');
if (keys.length === 0) {
  console.log('  none found in graph. The file may be unknown to graphify: run graphify update . and check the path.');
}
keys.forEach(function (key) {
  console.log('  ' + key + '  [' + deps[key].join(', ') + ']');
});
