'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const guard = require('../../tools/worktree-file-guard.js');

test('accepts matching repository and rejects foreign repository', function () {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agent009-identity-'));
  const repoA = path.join(base, 'repo-a');
  const repoB = path.join(base, 'repo-b');

  try {
    fs.mkdirSync(repoA);
    fs.mkdirSync(repoB);

    cp.execFileSync('git', ['init', '-q', repoA]);
    cp.execFileSync('git', ['init', '-q', repoB]);

    fs.writeFileSync(path.join(repoA, 'index.html'), '<h1>Test</h1>');

    const accepted = guard.check(repoA, ['index.html'], repoA);
    assert.equal(accepted.ok, true);

    assert.throws(
      () => guard.check(repoA, ['index.html'], repoB),
      /Worktree repository mismatch/
    );
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
