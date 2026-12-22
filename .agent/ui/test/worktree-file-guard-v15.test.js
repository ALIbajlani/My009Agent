'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const guard = require('../../tools/worktree-file-guard.js');

test('allows declared files and rejects undeclared files', function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent009-guard-'));

  try {
    cp.execFileSync('git', ['init', '-q', dir]);

    fs.writeFileSync(path.join(dir, 'index.html'), '<h1>Test</h1>');

    let result = guard.check(dir, ['index.html']);
    assert.equal(result.ok, true);

    fs.writeFileSync(path.join(dir, 'unauthorized.txt'), 'Not allowed');

    result = guard.check(dir, ['index.html']);
    assert.equal(result.ok, false);
    assert.ok(result.unauthorized.includes('unauthorized.txt'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rejects unsafe declared paths', function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent009-guard-'));

  try {
    cp.execFileSync('git', ['init', '-q', dir]);

    assert.throws(
      () => guard.check(dir, ['../outside.txt']),
      /Unsafe affectedFiles/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
