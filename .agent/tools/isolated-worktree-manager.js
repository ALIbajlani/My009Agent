'use strict';
var cp = require('child_process');
var fs = require('fs');
var path = require('path');
function git(repo, args) {
  var r = cp.spawnSync('git', ['-C', repo].concat(args), {encoding:'utf8'});
  if (r.error || r.status !== 0) throw Error('Git operation failed: ' + args[0] + ': ' + (r.stderr || (r.error && r.error.message) || 'unknown'));
  return r.stdout.trim();
}
function canonical(p) {
  var result = path.normalize(fs.realpathSync(p));
  return process.platform === 'win32' ? result.toLowerCase() : result;
}
function validBranch(branch) {
  return typeof branch === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(branch) &&
    !branch.includes('..') && !branch.includes('//') && !branch.endsWith('/') &&
    !branch.endsWith('.lock') && !branch.split('/').some(function(x){return x.startsWith('.') || x.endsWith('.');});
}
function create(repository, directory, branch, baseRef) {
  if (!repository || !directory || !validBranch(branch) || !baseRef) throw Error('Invalid worktree arguments');
  if (fs.existsSync(directory)) throw Error('Worktree destination already exists');
  // A revision is resolved to an immutable commit before passing to worktree add.
  var commit = git(repository, ['rev-parse', '--verify', '--end-of-options', String(baseRef) + '^{commit}']);
  git(repository, ['worktree', 'add', '-b', branch, '--', path.resolve(directory), commit]);
  return {worktree:path.resolve(directory), branch:branch};
}
function remove(repository, directory, expectedBranch) {
  if (!repository || !directory || !validBranch(expectedBranch)) throw Error('Expected worktree branch required');
  var target = canonical(directory);
  var main = canonical(git(repository, ['rev-parse', '--show-toplevel']));
  if (target === main) throw Error('Refusing to remove main repository');
  var registered = git(repository, ['worktree', 'list', '--porcelain']).split(/\r?\n/)
    .filter(function(line){return line.startsWith('worktree ');})
    .map(function(line){return canonical(line.slice(9));});
  if (!registered.includes(target)) throw Error('Worktree does not belong to repository');
  if (git(directory, ['branch', '--show-current']) !== expectedBranch) throw Error('Worktree branch mismatch');
  if (git(directory, ['status', '--porcelain=v1', '--untracked-files=all'])) throw Error('Refusing to remove worktree with uncommitted changes');
  git(repository, ['worktree', 'remove', '--', path.resolve(directory)]);
  return true;
}
module.exports = {create:create, remove:remove};
