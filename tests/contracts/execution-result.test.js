'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const execution = require('../../.agent/core/contracts/execution-result.js');

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_C = 'c'.repeat(40);

function builtResult(overrides) {
  return Object.assign({
    schemaVersion: '1.0',
    executionId: 'exec-test-01',
    requestId: 'req-test-01',
    strategy: 'serial',
    planId: 'plan-1',
    status: 'built',
    identity: {
      branch: 'agent/req-test-01',
      baseBranch: 'master',
      baseCommit: SHA_B,
      identity: { kind: 'tree', sha: SHA_A },
      commitSha: SHA_C,
      treeSha: SHA_A
    },
    tasks: [
      { taskId: 'task-1', status: 'completed', attempts: 1, model: 'model-x', usageRefs: ['usage-1'] }
    ],
    quality: [
      { name: 'unit', status: 'PASS', exitCode: 0, logPath: '.agent/state/logs/unit.log' }
    ],
    error: null,
    startedAt: '2026-12-20T00:00:00.000Z',
    finishedAt: '2026-12-20T00:01:00.000Z',
    workspace: { ref: 'worktree-1', cleaned: true }
  }, overrides || {});
}

function errorRecord() {
  return {
    code: 'QUALITY_FAILED',
    message: 'quality gate failed',
    phase: 'quality',
    category: 'TEST',
    recoverable: false,
    details: { check: 'unit' }
  };
}

test('execution result: valid built results for serial and parallel strategies', () => {
  const serial = builtResult();
  const res1 = execution.validateExecutionResult(serial);
  assert.equal(res1.valid, true, JSON.stringify(res1.errors));
  assert.equal(execution.isExecutionResult(serial), true);

  const parallel = builtResult({ strategy: 'parallel', executionId: 'exec-test-02' });
  const res2 = execution.validateExecutionResult(parallel);
  assert.equal(res2.valid, true, JSON.stringify(res2.errors));
});

test('execution result: quality status semantics - SKIPPED is not PASS', () => {
  assert.equal(execution.isQualityPassing('PASS'), true);
  ['FAIL', 'SKIPPED', 'NOT_APPLICABLE', 'ERROR'].forEach((status) => {
    assert.equal(execution.isQualityPassing(status), false, status);
  });
  assert.equal(execution.isQualityBlocking('FAIL'), true);
  assert.equal(execution.isQualityBlocking('ERROR'), true);
  assert.equal(execution.isQualityBlocking('SKIPPED'), false);
  assert.equal(execution.isQualityNonBlocking('PASS'), true);
  assert.equal(execution.isQualityNonBlocking('SKIPPED'), true);
  assert.equal(execution.isQualityNonBlocking('NOT_APPLICABLE'), true);
  assert.equal(execution.isQualityNonBlocking('FAIL'), false);
  assert.equal(execution.isQualityNonBlocking('ERROR'), false);

  // SKIPPED and NOT_APPLICABLE rows are allowed in a built result (explicit, not silent).
  const skipped = builtResult({
    quality: [
      { name: 'unit', status: 'PASS', exitCode: 0, logPath: null },
      { name: 'e2e', status: 'SKIPPED', exitCode: null, logPath: null },
      { name: 'perf', status: 'NOT_APPLICABLE', exitCode: null, logPath: null }
    ]
  });
  assert.equal(execution.validateExecutionResult(skipped).valid, true);
});

test('execution result: status enum only allows the five contract values', () => {
  assert.deepEqual(execution.EXECUTION_RESULT_STATUSES, ['built', 'failed', 'timed_out', 'cancelled', 'budget_exceeded']);
  assert.deepEqual(execution.QUALITY_STATUSES, ['PASS', 'FAIL', 'SKIPPED', 'NOT_APPLICABLE', 'ERROR']);
  assert.deepEqual(execution.STRATEGIES, ['serial', 'parallel']);

  const badQuality = builtResult({
    quality: [{ name: 'unit', status: 'SKIPPED_AS_PASS', exitCode: 0, logPath: null }]
  });
  const res = execution.validateExecutionResult(badQuality);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.keyword === 'enum'));

  const badStatus = builtResult({ status: 'done' });
  assert.equal(execution.validateExecutionResult(badStatus).valid, false);
});

test('execution result: built requires artifact identity, error=null and no failing quality rows', () => {
  const noIdentity = builtResult();
  noIdentity.identity.identity = null;
  assert.equal(execution.validateExecutionResult(noIdentity).valid, false);
  assert.ok(execution.validateExecutionResult(noIdentity).errors.some((e) => e.keyword === 'contract'));

  const withError = builtResult({ error: errorRecord() });
  assert.equal(execution.validateExecutionResult(withError).valid, false);

  const failedQuality = builtResult({
    quality: [{ name: 'unit', status: 'FAIL', exitCode: 1, logPath: '.agent/state/logs/unit.log' }]
  });
  assert.equal(execution.validateExecutionResult(failedQuality).valid, false);
  assert.ok(execution.validateExecutionResult(failedQuality).errors.some((e) => e.keyword === 'contract'));

  const errorQuality = builtResult({
    quality: [{ name: 'unit', status: 'ERROR', exitCode: null, logPath: null }]
  });
  assert.equal(execution.validateExecutionResult(errorQuality).valid, false);
});

test('execution result: failure statuses require a valid error record', () => {
  ['failed', 'timed_out', 'budget_exceeded'].forEach((status) => {
    const missing = builtResult({ status, error: null });
    const res = execution.validateExecutionResult(missing);
    assert.equal(res.valid, false, status);
    assert.ok(res.errors.some((e) => e.keyword === 'contract' && e.message.includes('requires an error')));

    const valid = builtResult({ status, error: errorRecord() });
    assert.equal(execution.validateExecutionResult(valid).valid, true, status + ': ' + JSON.stringify(execution.validateExecutionResult(valid).errors));
  });

  const malformed = builtResult({
    status: 'failed',
    error: { code: 'lowercase', message: 'x', phase: 'build', category: null, recoverable: false, details: {} }
  });
  const res = execution.validateExecutionResult(malformed);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.path === '$.error' || e.path.startsWith('$.error.')));

  // cancelled is terminal without requiring an error record.
  const cancelled = builtResult({ status: 'cancelled', error: null });
  assert.equal(execution.validateExecutionResult(cancelled).valid, true);
});

test('execution result: schema rejects missing fields and unknown fields', () => {
  const missing = builtResult();
  delete missing.workspace;
  assert.equal(execution.validateExecutionResult(missing).valid, false);

  const extra = builtResult({ unexpected: true });
  assert.equal(execution.validateExecutionResult(extra).valid, false);

  const badTime = builtResult({ startedAt: '2026-12-20 00:00:00' });
  assert.equal(execution.validateExecutionResult(badTime).valid, false);

  assert.equal(execution.isExecutionResult(null), false);
});

test('execution result: artifact identity helpers compare kind and sha', () => {
  assert.equal(execution.artifactIdentityKey({ kind: 'tree', sha: SHA_A }), 'tree:' + SHA_A);
  assert.equal(execution.artifactIdentityKey(null), null);
  assert.equal(execution.sameArtifactIdentity({ kind: 'tree', sha: SHA_A }, { kind: 'tree', sha: SHA_A }), true);
  assert.equal(execution.sameArtifactIdentity({ kind: 'tree', sha: SHA_A }, { kind: 'commit', sha: SHA_A }), false);
  assert.equal(execution.sameArtifactIdentity({ kind: 'tree', sha: SHA_A }, { kind: 'tree', sha: SHA_B }), false);
});
