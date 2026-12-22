'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const errors = require('../../.agent/core/contracts/errors.js');

test('error contract: createError builds a valid minimal object with defaults', () => {
  const err = errors.createError({
    code: 'QUALITY_FAILED',
    message: 'quality checks failed',
    phase: 'quality',
    recoverable: true
  });
  assert.deepEqual(err, {
    code: 'QUALITY_FAILED',
    message: 'quality checks failed',
    phase: 'quality',
    category: null,
    recoverable: true,
    details: {}
  });
  assert.equal(errors.validateError(err).valid, true);
  assert.equal(errors.isErrorContract(err), true);
});

test('error contract: valid category and identifiers pass validation', () => {
  const err = errors.createError({
    code: 'GIT_ERROR',
    message: 'git commit failed',
    phase: 'finish',
    category: 'ENV',
    recoverable: false,
    details: { exitCode: 128 },
    requestId: 'req-test-01',
    executionId: 'exec-test-01'
  });
  const res = errors.validateError(err);
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  assert.equal(err.category, 'ENV');
  assert.equal(err.requestId, 'req-test-01');
  assert.equal(err.executionId, 'exec-test-01');
});

test('error contract: standard codes and phases are declared', () => {
  ['ACK_PLAN_REQUIRED', 'PLAN_HASH_MISMATCH', 'REVIEW_INVALID', 'REVIEW_BLOCKED', 'REVIEW_STALE',
    'QUALITY_FAILED', 'GIT_ERROR', 'WORKSPACE_ERROR', 'MODEL_ERROR', 'CONFLICT',
    'INVALID_TRANSITION', 'PROFILE_FORBIDDEN', 'REJECTED_PLAN_EXECUTION', 'ARTIFACT_EVIDENCE_MISSING',
    'INTEGRATION_EVIDENCE_REQUIRED', 'LEGACY_RECORD_READ_ONLY', 'CONCURRENCY_CONFLICT'
  ].forEach((code) => {
    assert.equal(errors.ERROR_CODES[code], code);
  });
  assert.deepEqual(errors.ERROR_PHASES, ['plan', 'build', 'quality', 'review', 'finish', 'state', 'workspace', 'cli']);
  assert.deepEqual(errors.ERROR_CATEGORIES, ['ENV', 'DEPENDENCY', 'TEST', 'IMPLEMENTATION', 'CONTEXT', 'REQUIREMENTS', 'TIMEOUT']);
  assert.equal(errors.MAX_DETAILS_BYTES, 8192);
});

test('error contract: createError rejects invalid inputs', () => {
  const base = { code: 'QUALITY_FAILED', message: 'x', phase: 'quality', recoverable: false };

  assert.throws(() => errors.createError(null), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { code: 'lowercase' })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { code: 'X' })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { message: '' })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { message: 'x'.repeat(2001) })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { phase: 'unknown' })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { category: 'ENVIRONMENT' })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { recoverable: 'no' })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { details: [] })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { details: { blob: 'x'.repeat(9000) } })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { requestId: 'bad-id' })), TypeError);
  assert.throws(() => errors.createError(Object.assign({}, base, { executionId: 'bad-id' })), TypeError);
});

test('error contract: null executionId and null-ish requestId handling', () => {
  const err = errors.createError({
    code: 'MODEL_ERROR', message: 'timeout', phase: 'build', recoverable: true,
    executionId: null, requestId: null
  });
  assert.equal(Object.prototype.hasOwnProperty.call(err, 'requestId'), false);
  assert.equal(err.executionId, null);
  assert.equal(errors.validateError(err).valid, true);
});

test('error contract: validateError enforces schema shape', () => {
  assert.equal(errors.isErrorContract(null), false);
  assert.equal(errors.isErrorContract({}), false);
  assert.equal(errors.isErrorContract({
    code: 'QUALITY_FAILED', message: 'x', phase: 'quality', category: null, recoverable: false, details: {}, extra: 1
  }), false);
  assert.equal(errors.isErrorContract({
    code: 'QUALITY_FAILED', message: 'x', phase: 'quality', category: 'TEST', recoverable: false
  }), false);
});

test('error contract: fromThrown wraps Error and string values', () => {
  const fromError = errors.fromThrown(new Error('boom'), { phase: 'build', code: 'MODEL_ERROR', recoverable: true });
  assert.equal(fromError.code, 'MODEL_ERROR');
  assert.equal(fromError.message, 'boom');
  assert.equal(fromError.phase, 'build');
  assert.equal(fromError.category, null);
  assert.equal(fromError.recoverable, true);
  assert.deepEqual(fromError.details, {});
  assert.equal(errors.isErrorContract(fromError), true);

  const fromString = errors.fromThrown('plain failure', { phase: 'cli', requestId: 'req-test-01' });
  assert.equal(fromString.code, 'UNKNOWN_ERROR');
  assert.equal(fromString.message, 'plain failure');
  assert.equal(fromString.recoverable, false);
  assert.equal(fromString.requestId, 'req-test-01');

  const fromNull = errors.fromThrown(null, { phase: 'state' });
  assert.equal(fromNull.message, 'unknown error');

  assert.throws(() => errors.fromThrown(new Error('x'), { phase: 'bogus' }), TypeError);
  assert.throws(() => errors.fromThrown(new Error('x')), TypeError);
});
