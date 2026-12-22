'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

test('Git identifies symlink entries by mode 120000', function () {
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

    const output = cp.execFileSync(
      'git',
      ['-C', dir, 'ls-files', '-s', '--', 'link.txt'],
      { encoding: 'utf8' }
    );

    assert.match(output, /^120000 /);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
