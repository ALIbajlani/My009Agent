'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const review = require('../../.agent/core/contracts/review-result.js');

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

test('review result: createReviewResult builds valid OK and BLOCKER results', () => {
  const ok = review.createReviewResult({
    verdict: 'OK',
    summary: 'All requirements verified.',
    issues: [],
    requirements: [{ criterion: 'tests pass', status: 'met', note: 'ran suite' }],
    reviewedIdentity: { kind: 'tree', sha: SHA_A }
  });
  assert.equal(ok.schemaVersion, '1.0');
  assert.equal(review.validateReviewResult(ok).valid, true);
  assert.equal(review.isReviewResult(ok), true);

  const blocker = review.createReviewResult({
    verdict: 'BLOCKER',
    summary: 'One blocking issue found.',
    issues: [{ severity: 'blocker', file: 'src/app.js', line: 12, message: 'null dereference' }],
    requirements: [{ criterion: 'tests pass', status: 'not_met' }],
    reviewedIdentity: { kind: 'commit', sha: SHA_B }
  });
  assert.equal(review.validateReviewResult(blocker).valid, true);
  assert.equal(blocker.issues.length, 1);
});

test('review result: issues and requirements default to empty arrays', () => {
  const minimal = review.createReviewResult({
    verdict: 'OK',
    summary: 'ok',
    reviewedIdentity: { kind: 'tree', sha: SHA_A }
  });
  assert.deepEqual(minimal.issues, []);
  assert.deepEqual(minimal.requirements, []);
});

test('review result: invalid verdict, severity, identity or extra fields are rejected', () => {
  assert.throws(() => review.createReviewResult({
    verdict: 'PASS', summary: 'x', reviewedIdentity: { kind: 'tree', sha: SHA_A }
  }), TypeError);

  assert.throws(() => review.createReviewResult({
    verdict: 'BLOCKER', summary: 'x',
    issues: [{ severity: 'critical', message: 'x' }],
    reviewedIdentity: { kind: 'tree', sha: SHA_A }
  }), TypeError);

  assert.throws(() => review.createReviewResult({
    verdict: 'OK', summary: 'x', reviewedIdentity: { kind: 'tag', sha: SHA_A }
  }), TypeError);

  assert.throws(() => review.createReviewResult({
    verdict: 'OK', summary: 'x', reviewedIdentity: { kind: 'tree', sha: 'not-a-sha' }
  }), TypeError);

  assert.throws(() => review.createReviewResult({
    verdict: 'OK', summary: '', reviewedIdentity: { kind: 'tree', sha: SHA_A }
  }), TypeError);

  // The factory copies only known fields; raw validation must reject unknown fields.
  assert.equal(review.validateReviewResult({
    verdict: 'OK', summary: 'x', issues: [], requirements: [],
    reviewedIdentity: { kind: 'tree', sha: SHA_A }, extra: true
  }).valid, false);

  assert.throws(() => review.createReviewResult({
    verdict: 'OK', summary: 'x', reviewedIdentity: { kind: 'tree', sha: SHA_A },
    requirements: [{ criterion: 'c', status: 'unknown' }]
  }), TypeError);

  assert.throws(() => review.createReviewResult(null), TypeError);
});

test('review result: validateReviewResult reports missing required fields', () => {
  const missing = review.validateReviewResult({ verdict: 'OK', summary: 'x' });
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.some((e) => e.path === '$.issues'));
  assert.ok(missing.errors.some((e) => e.path === '$.reviewedIdentity'));
  assert.equal(review.isReviewResult(null), false);
  assert.equal(review.isReviewResult({}), false);
});

test('review result: legacy first-line VERDICT fallback is declared, not parsed', () => {
  assert.deepEqual(review.REVIEW_VERDICTS, ['OK', 'BLOCKER']);
  assert.deepEqual(review.ISSUE_SEVERITIES, ['blocker', 'major', 'minor']);
  assert.deepEqual(review.REQUIREMENT_STATUSES, ['met', 'not_met', 'unclear']);
  assert.deepEqual(review.REVIEW_FORMATS, ['structured', 'legacy_first_line']);

  const fallback = review.LEGACY_VERDICT_FALLBACK;
  assert.equal(Object.isFrozen(fallback), true);
  assert.equal(fallback.format, 'legacy_first_line');
  assert.equal(fallback.firstLineOnly, true);
  assert.equal(fallback.missingVerdictMeans, 'error');
  assert.equal(fallback.invalidVerdictMeans, 'error');
  assert.equal(fallback.source, '.agent/state/reviews/<id>.md');

  const pattern = review.LEGACY_VERDICT_LINE_PATTERN;
  assert.equal(pattern.test('VERDICT: OK'), true);
  assert.equal(pattern.test('  VERDICT: BLOCKER'), true);
  assert.equal(pattern.test('VERDICT: OK - done'), true);
  assert.equal(pattern.test('VERDICT: MAYBE'), false);
  assert.equal(pattern.test('Summary says VERDICT: OK'), false);
  assert.equal(pattern.test('verdict: OK'), false);
});
