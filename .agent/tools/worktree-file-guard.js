'use strict';

var cp = require('child_process');
var fs = require('fs');
var path = require('path');
var scheduler = require('./safe-scheduler.js');

function check(worktree, affectedFiles, expectedRepository) {
  if (!fs.statSync(worktree).isDirectory()) {
    throw Error('Invalid worktree');
  }

  // Require the exact Git worktree root, not a nested directory.
  var rootResult = cp.spawnSync('git', [
    '-C', worktree,
    'rev-parse', '--show-toplevel'
  ], { encoding: 'utf8' });

  if (rootResult.error || rootResult.status !== 0) {
    throw Error('Worktree root required');
  }

  var actualRoot = fs.realpathSync(worktree);
  var gitRoot = fs.realpathSync(rootResult.stdout.trim());

  if (process.platform === 'win32') {
    actualRoot = actualRoot.toLowerCase();
    gitRoot = gitRoot.toLowerCase();
  }

  if (path.normalize(actualRoot) !== path.normalize(gitRoot)) {
    throw Error('Worktree root required');
  }

  // Verify that the worktree belongs to the expected Git repository.
  if (expectedRepository !== undefined) {
    function commonGitDir(directory) {
      var result = cp.spawnSync('git', [
        '-C', directory,
        'rev-parse', '--path-format=absolute', '--git-common-dir'
      ], { encoding: 'utf8' });

      if (result.error || result.status !== 0) {
        throw Error('Repository identity verification failed');
      }

      return fs.realpathSync(result.stdout.trim());
    }

    var actualCommon = commonGitDir(worktree);
    var expectedCommon = commonGitDir(expectedRepository);

    if (process.platform === 'win32') {
      actualCommon = actualCommon.toLowerCase();
      expectedCommon = expectedCommon.toLowerCase();
    }

    if (path.normalize(actualCommon) !== path.normalize(expectedCommon)) {
      throw Error('Worktree repository mismatch');
    }
  }

  if (!Array.isArray(affectedFiles) || !affectedFiles.length) {
    throw Error('affectedFiles required');
  }

  var allowed = affectedFiles.map(scheduler.normalizeFile);

  if (allowed.some(function (f) { return !f; })) {
    throw Error('Unsafe affectedFiles');
  }

  var result = cp.spawnSync('git', [
    '-C', worktree,
    'status', '--porcelain=v1', '-z',
    '--untracked-files=all'
  ], { encoding: 'buffer' });

  if (result.error || result.status !== 0) {
    throw Error('Git status failed');
  }

  var entries = result.stdout.toString('utf8').split('\0');
  var changed = [];

  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i];
    if (!entry) continue;

    var status = entry.slice(0, 2);
    var filename = entry.slice(3);

    changed.push(filename);

    // Rename/copy records have a second pathname.
    if (/[RC]/.test(status)) {
      var other = entries[++i];
      if (!other) throw Error('Malformed Git status');
      changed.push(other);
    }
  }

  // Reject Git symlinks, including staged symlink entries.
  var indexResult = cp.spawnSync('git', [
    '-C', worktree,
    'ls-files', '--stage', '-z'
  ], { encoding: 'buffer' });

  if (indexResult.error || indexResult.status !== 0) {
    throw Error('Git index inspection failed');
  }

  var symlinks = indexResult.stdout.toString('utf8')
    .split('\0')
    .filter(Boolean)
    .filter(function (entry) {
      return entry.slice(0, 6) === '120000';
    })
    .map(function (entry) {
      return entry.split('\t').slice(1).join('\t');
    });

  var unauthorized = changed.filter(function (file) {
    var normalized = scheduler.normalizeFile(file);
    return !normalized || allowed.indexOf(normalized) === -1;
  });

  symlinks.forEach(function (file) {
    if (unauthorized.indexOf(file) === -1) {
      unauthorized.push(file);
    }
  });

  return {
    ok: unauthorized.length === 0,
    changed: changed,
    unauthorized: unauthorized
  };
}

module.exports = { check: check };



