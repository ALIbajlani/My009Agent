#!/usr/bin/env node
// PostToolUse hook for Edit | Write | MultiEdit.
// After a structural code change, rebuilds the Graphify graph (no LLM needed)
// and refreshes the Obsidian vault. Never blocks an edit: always exits 0.
'use strict';

var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');

var CODE_FILE = /\.(ts|tsx|js|jsx|json)$/i;
var IGNORED_DIRS = ['node_modules', 'graphify-out', '.agent', '.git', 'lib', 'dist'];

function readStdin(callback) {
  var data = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', function (chunk) { data += chunk; });
  process.stdin.on('end', function () { callback(data); });
}

function sameIgnoringWhitespace(a, b) {
  return String(a || '').replace(/\s+/g, '') === String(b || '').replace(/\s+/g, '');
}

// Write replaces the whole file, so it is always structural.
// Edit and MultiEdit are skipped only when every change is whitespace-only.
function isStructuralChange(toolName, input) {
  if (toolName === 'Write') { return true; }
  var edits = toolName === 'MultiEdit' ? (input.edits || []) : [input];
  return edits.some(function (edit) {
    return !sameIgnoringWhitespace(edit.old_string, edit.new_string);
  });
}

function run(args, cwd) {
  // shell: true so Windows resolves graphify.exe on PATH the same way a terminal does.
  return childProcess.spawnSync('graphify', args, {
    cwd: cwd,
    shell: true,
    encoding: 'utf8',
    timeout: 240000
  });
}

function report(title, result) {
  var output = result.error ? result.error.message : (result.stderr || result.stdout || '');
  var tail = output.trim().split(/\r?\n/).slice(-5).join('\n');
  console.log(JSON.stringify({ systemMessage: 'Graphify: ' + title + '\n' + tail }));
}

// Leaves a marker that the done-alert hook (notify-done.js) reads when the task ends.
function markTaskEdited(root, rel) {
  if (rel.indexOf('.agent/state/') === 0) { return; }
  var marker = path.join(root, '.agent', 'state', 'edit-pending');
  var dir = path.dirname(marker);
  if (!fs.existsSync(dir)) { fs.mkdirSync(dir, { recursive: true }); }
  fs.writeFileSync(marker, rel + '\n', 'utf8');
}

function main(raw) {
  var payload;
  try { payload = JSON.parse(raw); } catch (err) { return; }

  var input = payload.tool_input || {};
  var root = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
  if (!input.file_path) { return; }

  var rel = path.relative(root, path.resolve(root, input.file_path)).split(path.sep).join('/');
  if (rel.indexOf('..') === 0 || path.isAbsolute(rel)) { return; }
  markTaskEdited(root, rel);
  if (!CODE_FILE.test(rel)) { return; }
  if (rel.split('/').some(function (part) { return IGNORED_DIRS.indexOf(part) !== -1; })) { return; }
  if (!isStructuralChange(payload.tool_name, input)) { return; }

  var update = run(['update', '.'], root);
  if (update.error || update.status !== 0) { report('graph update failed', update); return; }
  // graphify keeps graph.json untouched when the structure did not change, so record the check
  // separately; the control panel compares code changes against the later of the two dates.
  fs.writeFileSync(path.join(root, '.agent', 'state', 'graph-checked'), new Date().toISOString() + '\n', 'utf8');

  var vault = run(['export', 'obsidian'], root);
  if (vault.error || vault.status !== 0) { report('Obsidian export failed', vault); }
}

readStdin(main);
