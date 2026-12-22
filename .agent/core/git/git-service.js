// The git calls of the agent (V2 phase 04). Moved here from worker.js without change, so the
// worker and the control panel use the same code.
'use strict';

var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');

var IDENTITY = ['-c', 'user.name=Agent 009', '-c', 'user.email=agent009@local'];

function git(cwd, args, env) {
  var result = childProcess.spawnSync('git', args, { cwd: cwd, env: env || process.env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  return { code: result.status === null ? 1 : result.status, out: (result.stdout || '').trim(), err: (result.stderr || '').trim() };
}

function currentBranch(folder) {
  return git(folder, ['rev-parse', '--abbrev-ref', 'HEAD']).out;
}

// Creates a repository when the folder has none, with one commit so branches have a base.
function ensureRepo(folder) {
  if (!fs.existsSync(path.join(folder, '.git'))) { git(folder, ['init', '-q']); }
  if (git(folder, ['rev-parse', '--verify', 'HEAD']).code !== 0) {
    git(folder, ['add', '-A']);
    git(folder, IDENTITY.concat(['commit', '-q', '--allow-empty', '-m', 'Initial state']));
  }
}

// The git tree of the folder as it is now, new files included. It is computed in a copy of the
// index, so the project's own index and files are not changed. Empty when git cannot compute it.
function workTree(folder) {
  var index = path.join(os.tmpdir(), 'agent009-index-' + process.pid + '-' + Date.now());
  var env = Object.assign({}, process.env, { GIT_INDEX_FILE: index });
  try {
    // Starting from the real index gives the tree that a later "git add -A" there would give.
    try { fs.copyFileSync(path.resolve(folder, git(folder, ['rev-parse', '--git-path', 'index']).out), index); }
    catch (err) { git(folder, ['read-tree', 'HEAD'], env); }
    return git(folder, ['add', '-A'], env).code === 0 ? git(folder, ['write-tree'], env).out : '';
  } finally {
    try { fs.unlinkSync(index); } catch (err) { /* the copy was never made */ }
  }
}

module.exports = { IDENTITY: IDENTITY, git: git, currentBranch: currentBranch, ensureRepo: ensureRepo, workTree: workTree };
