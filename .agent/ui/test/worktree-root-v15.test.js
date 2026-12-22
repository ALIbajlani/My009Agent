'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const guard = require('../../tools/worktree-file-guard.js');

test('accepts repository root but rejects nested directory', function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent009-root-'));

  try {
    cp.execFileSync('git', ['init', '-q', dir]);

    fs.writeFileSync(path.join(dir, 'index.html'), '<h1>Test</h1>');

    const nested = path.join(dir, 'nested');
    fs.mkdirSync(nested);

    const valid = guard.check(dir, ['index.html']);
    assert.equal(valid.ok, true);

    assert.throws(
      () => guard.check(nested, ['index.html']),
      /Worktree root required/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
