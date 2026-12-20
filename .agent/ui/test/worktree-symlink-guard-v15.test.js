'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const guard = require('../../tools/worktree-file-guard.js');

test('rejects a changed Git symlink even when its path is allowed', function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent009-link-'));

  try {
    cp.execFileSync('git', ['init', '-q', dir]);

    const blob = cp.execFileSync(
      'git',
      ['-C', dir, 'hash-object', '-w', '--stdin'],
      { input: '../outside.txt', encoding: 'utf8' }
    ).trim();

    cp.execFileSync('git', [
      '-C', dir,
      'update-index',
      '--add',
      '--cacheinfo',
      '120000,' + blob + ',link.txt'
    ]);

    const result = guard.check(dir, ['link.txt']);

    assert.equal(
      result.ok,
      false,
      'Git symlink must be rejected even if link.txt is allowed'
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
