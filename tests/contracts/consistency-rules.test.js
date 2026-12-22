'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const consistency = require('../../.agent/core/contracts/consistency-rules.js');
const events = require('../../.agent/core/contracts/events.js');

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_C = 'c'.repeat(40);
const HASH_1 = '1'.repeat(64);
const HASH_2 = '2'.repeat(64);

function artifactIdentity(sha, kind) {
  return { kind: kind || 'tree', sha: sha || SHA_A };
}

function artifact(overrides) {
  return Object.assign({
    executionId: 'exec-test-01',
    strategy: 'serial',
    branch: 'agent/req-test-eng-01',
    baseBranch: 'master',
    baseCommit: SHA_C,
    identity: artifactIdentity(SHA_A)
  }, overrides || {});
}

function review(patch) {
  return Object.assign({
    verdict: 'OK',
    summary: 'ok',
    issues: [],
    requirements: [],
    reviewedIdentity: artifactIdentity(SHA_A)
  }, patch || {});
}

function eng(overrides) {
  return Object.assign({
    id: 'req-test-eng-01',
    kind: 'project',
    workflowProfile: 'engineering',
    workflowStatus: 'approved',
    executionStatus: 'not_started',
    reviewStatus: 'not_reviewed',
    integrationStatus: 'not_integrated',
    rowVersion: 3
  }, overrides || {});
}

function builtEng(overrides) {
  return eng(Object.assign({ executionStatus: 'built', artifact: artifact() }, overrides || {}));
}

function passedEng(overrides) {
  return builtEng(Object.assign({ reviewStatus: 'passed', review: review() }, overrides || {}));
}

function docState(overrides) {
  return Object.assign({
    id: 'req-test-doc-01',
    kind: 'skill',
    workflowProfile: 'documentation',
    workflowStatus: 'pending',
    executionStatus: 'not_applicable',
    reviewStatus: 'not_applicable',
    integrationStatus: 'not_applicable',
    rowVersion: 1
  }, overrides || {});
}

function errorRecord() {
  return {
    code: 'QUALITY_FAILED',
    message: 'quality checks failed',
    phase: 'quality',
    category: 'TEST',
    recoverable: false,
    details: {}
  };
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    Object.keys(value).forEach((key) => deepFreeze(value[key]));
  }
  return value;
}

function planApproved() {
  return { status: 'approved', contentHash: HASH_1, currentHash: HASH_1 };
}

test('consistency rules: catalog exposes CS-01..CS-21 with metadata', () => {
  assert.equal(consistency.RULES.length, 21);
  const expected = [];
  for (let i = 1; i <= 21; i += 1) {
    expected.push('CS-' + String(i).padStart(2, '0'));
  }
  assert.deepEqual(consistency.RULE_IDS, expected);
  consistency.RULES.forEach((rule) => {
    assert.equal(typeof rule.title, 'string');
    assert.equal(typeof rule.scope, 'string');
    assert.equal(typeof rule.summary, 'string');
    assert.equal(typeof rule.check, 'function');
    assert.equal(consistency.RULES_BY_ID[rule.id], rule);
  });
  assert.equal(consistency.IMPORTED_EXEMPT['CS-02'], true);
  assert.equal(consistency.IMPORTED_EXEMPT['CS-01'], undefined);
  assert.equal(consistency.IMPORTED_EXEMPT['CS-14'], undefined);
  assert.equal(consistency.IMPORTED_EXEMPT['CS-21'], undefined);
  assert.throws(() => consistency.checkRule('CS-99', eng()), /unknown consistency rule/);
});

test('CS-01: profile/axis compatibility', () => {
  assert.deepEqual(consistency.checkRule('CS-01', eng()), []);
  assert.deepEqual(consistency.checkRule('CS-01', docState()), []);

  const docBuilt = docState({ executionStatus: 'built' });
  assert.ok(consistency.checkRule('CS-01', docBuilt).some((m) => m.includes('executionStatus')));

  const docIntegrated = docState({ integrationStatus: 'not_integrated' });
  assert.ok(consistency.checkRule('CS-01', docIntegrated).some((m) => m.includes('integrationStatus')));

  const engNA = eng({ executionStatus: 'not_applicable' });
  assert.ok(consistency.checkRule('CS-01', engNA).some((m) => m.includes('cannot be not_applicable')));

  const unknown = { kind: 'bogus', executionStatus: 'not_started', reviewStatus: 'not_reviewed', integrationStatus: 'not_integrated' };
  assert.ok(consistency.checkRule('CS-01', unknown).some((m) => m.includes('cannot be derived')));
});

test('CS-02: active/built execution requires approval, except built under completed', () => {
  ['queued', 'running', 'validating', 'paused', 'interrupted', 'waiting_for_user', 'built'].forEach((status) => {
    const bad = eng({ executionStatus: status, workflowStatus: 'awaiting_approval' });
    assert.ok(consistency.checkRule('CS-02', bad).length > 0, status);
    const ok = eng({ executionStatus: status, workflowStatus: 'approved' });
    assert.deepEqual(consistency.checkRule('CS-02', ok), [], status);
  });
  // CS-12 requires engineering completion to keep executionStatus=built.
  assert.deepEqual(consistency.checkRule('CS-02', eng({ executionStatus: 'built', workflowStatus: 'completed' })), []);
  assert.ok(consistency.checkRule('CS-02', eng({ executionStatus: 'running', workflowStatus: 'completed' })).length > 0);
  assert.deepEqual(consistency.checkRule('CS-02', eng({ executionStatus: 'not_started', workflowStatus: 'pending' })), []);
});

test('CS-03: started engineering execution requires an approved plan matching the current hash', () => {
  const running = eng({ executionStatus: 'running', workflowStatus: 'approved' });
  assert.ok(consistency.checkRule('CS-03', running).some((m) => m.includes('approved plan version evidence')));
  assert.deepEqual(consistency.checkRule('CS-03', eng({ executionStatus: 'not_started', workflowStatus: 'pending' })), []);
  assert.deepEqual(consistency.checkRule('CS-03', eng({ executionStatus: 'running', plan: planApproved() })), []);

  const draft = eng({ executionStatus: 'running', plan: { status: 'draft', contentHash: HASH_1, currentHash: HASH_1 } });
  assert.ok(consistency.checkRule('CS-03', draft).some((m) => m.includes('status must be approved')));

  const badHash = eng({ executionStatus: 'running', plan: { status: 'approved', contentHash: 'nothash', currentHash: HASH_1 } });
  assert.ok(consistency.checkRule('CS-03', badHash).some((m) => m.includes('contentHash')));

  const stale = eng({ executionStatus: 'running', plan: { status: 'approved', contentHash: HASH_1, currentHash: HASH_2 } });
  assert.ok(consistency.checkRule('CS-03', stale).some((m) => m.includes('does not equal the current plan hash')));

  const viaCtx = eng({ executionStatus: 'running', plan: { status: 'approved', contentHash: HASH_1 } });
  assert.deepEqual(consistency.checkRule('CS-03', viaCtx, { currentPlanHash: HASH_1 }), []);
  assert.ok(consistency.checkRule('CS-03', viaCtx, { currentPlanHash: HASH_2 }).length > 0);
  assert.ok(consistency.checkRule('CS-03', viaCtx).some((m) => m.includes('current plan hash is required')));

  // Non-engineering profiles are not subject to the engineering plan gate.
  assert.deepEqual(consistency.checkRule('CS-03', docState({ executionStatus: 'built' })), []);
});

test('CS-04: built requires a recorded artifact identity', () => {
  assert.ok(consistency.checkRule('CS-04', eng({ executionStatus: 'built' })).length > 0);
  assert.deepEqual(consistency.checkRule('CS-04', builtEng()), []);

  assert.ok(consistency.checkRule('CS-04', builtEng({ artifact: artifact({ branch: '' }) })).some((m) => m.includes('branch')));
  assert.ok(consistency.checkRule('CS-04', builtEng({ artifact: artifact({ baseBranch: '' }) })).some((m) => m.includes('baseBranch')));
  assert.ok(consistency.checkRule('CS-04', builtEng({ artifact: artifact({ baseCommit: 'short' }) })).some((m) => m.includes('baseCommit')));
  assert.ok(consistency.checkRule('CS-04', builtEng({ artifact: artifact({ executionId: '' }) })).some((m) => m.includes('executionId')));

  // Legacy commit/tree evidence is accepted when identity is absent.
  assert.deepEqual(consistency.checkRule('CS-04', builtEng({ artifact: artifact({ identity: null, commitSha: SHA_B }) })), []);
  assert.deepEqual(consistency.checkRule('CS-04', builtEng({ artifact: artifact({ identity: null, treeSha: SHA_B }) })), []);
  assert.ok(consistency.checkRule('CS-04', builtEng({ artifact: artifact({ identity: null }) })).some((m) => m.includes('identity')));
});

test('CS-05: passed review must be OK and bound to the current artifact', () => {
  assert.deepEqual(consistency.checkRule('CS-05', passedEng()), []);

  const wrongVerdict = passedEng({ review: review({ verdict: 'BLOCKER' }) });
  assert.ok(consistency.checkRule('CS-05', wrongVerdict).some((m) => m.includes('verdict=OK')));

  const mismatch = passedEng({ review: review({ reviewedIdentity: artifactIdentity(SHA_B) }) });
  assert.ok(consistency.checkRule('CS-05', mismatch).some((m) => m.includes('equal the current artifact identity')));

  const noReview = builtEng({ reviewStatus: 'passed' });
  assert.ok(consistency.checkRule('CS-05', noReview).some((m) => m.includes('recorded review result')));

  const notBuilt = eng({ executionStatus: 'running', reviewStatus: 'passed', review: review() });
  assert.ok(consistency.checkRule('CS-05', notBuilt).some((m) => m.includes('requires executionStatus=built')));

  const badArtifactId = passedEng({ review: review({ reviewedArtifactId: 'tree:' + SHA_B }) });
  assert.ok(consistency.checkRule('CS-05', badArtifactId).some((m) => m.includes('reviewedArtifactId')));
});

test('CS-06: blocked review requires a BLOCKER verdict bound to the current artifact', () => {
  assert.deepEqual(consistency.checkRule('CS-06', builtEng({ reviewStatus: 'blocked', review: review({ verdict: 'BLOCKER' }) })), []);

  const wrongVerdict = builtEng({ reviewStatus: 'blocked', review: review({ verdict: 'OK' }) });
  assert.ok(consistency.checkRule('CS-06', wrongVerdict).some((m) => m.includes('verdict=BLOCKER')));

  const noReview = builtEng({ reviewStatus: 'blocked' });
  assert.ok(consistency.checkRule('CS-06', noReview).some((m) => m.includes('BLOCKER review result')));

  const mismatch = builtEng({ reviewStatus: 'blocked', review: review({ verdict: 'BLOCKER', reviewedIdentity: artifactIdentity(SHA_B) }) });
  assert.ok(consistency.checkRule('CS-06', mismatch).some((m) => m.includes('equal the current artifact identity')));
});

test('CS-07: invalid review requires error evidence and forbids finish/integration', () => {
  assert.deepEqual(consistency.checkRule('CS-07', builtEng({ reviewStatus: 'error', review: { error: 'parse failed' } })), []);
  assert.ok(consistency.checkRule('CS-07', builtEng({ reviewStatus: 'error' })).length > 0);
  assert.ok(consistency.checkRule('CS-07', builtEng({ reviewStatus: 'error', review: { error: '' } })).length > 0);

  const completed = builtEng({ reviewStatus: 'error', review: { error: 'parse failed' }, workflowStatus: 'completed', integrationStatus: 'committed' });
  const msgs = consistency.checkRule('CS-07', completed);
  assert.ok(msgs.some((m) => m.includes('workflowStatus=completed')));
  assert.ok(msgs.some((m) => m.includes('integrationStatus=committed')));
});

test('CS-08: stale review tracks artifact identity and forbids finish/integration', () => {
  const staleDifferent = builtEng({
    reviewStatus: 'stale',
    review: review({ reviewedIdentity: artifactIdentity(SHA_B) })
  });
  assert.deepEqual(consistency.checkRule('CS-08', staleDifferent), []);

  const staleSame = builtEng({ reviewStatus: 'stale', review: review() });
  assert.ok(consistency.checkRule('CS-08', staleSame).some((m) => m.includes('differ from the reviewed identity')));

  const staleNoArtifact = eng({
    executionStatus: 'built',
    reviewStatus: 'stale',
    review: review({ reviewedIdentity: artifactIdentity(SHA_B) })
  });
  assert.ok(consistency.checkRule('CS-08', staleNoArtifact).some((m) => m.includes('both the current artifact identity')));

  const passedMismatch = passedEng({ review: review({ reviewedIdentity: artifactIdentity(SHA_B) }) });
  assert.ok(consistency.checkRule('CS-08', passedMismatch).some((m) => m.includes('must be stale')));

  const blockedMismatch = builtEng({
    reviewStatus: 'blocked',
    review: review({ verdict: 'BLOCKER', reviewedIdentity: artifactIdentity(SHA_B) })
  });
  assert.ok(consistency.checkRule('CS-08', blockedMismatch).some((m) => m.includes('must be stale')));

  const staleCompleted = builtEng({
    reviewStatus: 'stale',
    review: review({ reviewedIdentity: artifactIdentity(SHA_B) }),
    workflowStatus: 'completed',
    integrationStatus: 'committed'
  });
  const msgs = consistency.checkRule('CS-08', staleCompleted);
  assert.ok(msgs.some((m) => m.includes('workflowStatus=completed')));
  assert.ok(msgs.some((m) => m.includes('integrationStatus=committed')));
});

test('CS-09: committed requires a passing review bound to the artifact', () => {
  assert.deepEqual(consistency.checkRule('CS-09', passedEng({ integrationStatus: 'committed' })), []);

  const blocked = builtEng({
    reviewStatus: 'blocked',
    review: review({ verdict: 'BLOCKER' }),
    integrationStatus: 'committed'
  });
  assert.ok(consistency.checkRule('CS-09', blocked).some((m) => m.includes('requires reviewStatus=passed')));

  const mismatch = builtEng({
    reviewStatus: 'passed',
    review: review({ reviewedIdentity: artifactIdentity(SHA_B) }),
    integrationStatus: 'committed'
  });
  assert.ok(consistency.checkRule('CS-09', mismatch).some((m) => m.includes('must equal the reviewed identity')));

  const noArtifact = eng({
    executionStatus: 'built',
    reviewStatus: 'passed',
    review: review(),
    integrationStatus: 'committed'
  });
  assert.ok(consistency.checkRule('CS-09', noArtifact).some((m) => m.includes('recorded artifact identity')));
});

test('CS-10: ready_to_merge requires passed review and matching identity', () => {
  assert.deepEqual(consistency.checkRule('CS-10', passedEng({ integrationStatus: 'ready_to_merge' })), []);

  const stale = builtEng({
    reviewStatus: 'stale',
    review: review({ reviewedIdentity: artifactIdentity(SHA_B) }),
    integrationStatus: 'ready_to_merge'
  });
  assert.ok(consistency.checkRule('CS-10', stale).some((m) => m.includes('requires reviewStatus=passed')));

  const mismatch = builtEng({
    reviewStatus: 'passed',
    review: review({ reviewedIdentity: artifactIdentity(SHA_B) }),
    integrationStatus: 'ready_to_merge'
  });
  assert.ok(consistency.checkRule('CS-10', mismatch).some((m) => m.includes('matching the reviewed identity')));
});

test('CS-11: merged requires reviewed artifact and human integration evidence', () => {
  const evidence = {
    method: 'manual_merge',
    commitSha: SHA_A,
    actor: 'owner',
    confirmedAt: '2026-12-20T10:00:00Z',
    note: 'merged manually by owner'
  };
  assert.deepEqual(consistency.checkRule('CS-11', passedEng({ integrationStatus: 'merged', integrationEvidence: evidence })), []);

  const commitArtifact = artifact({ identity: artifactIdentity(SHA_A, 'commit') });
  const commitReview = review({ reviewedIdentity: artifactIdentity(SHA_A, 'commit') });
  assert.deepEqual(consistency.checkRule('CS-11', passedEng({
    artifact: commitArtifact,
    review: commitReview,
    integrationStatus: 'merged',
    integrationEvidence: Object.assign({}, evidence, { method: 'detected_merge', commitSha: SHA_A, confirmedBy: 'owner', evidenceRef: 'git:abc' })
  })), []);

  const noEvidence = passedEng({ integrationStatus: 'merged' });
  assert.ok(consistency.checkRule('CS-11', noEvidence).some((m) => m.includes('integration evidence record')));

  const badMethod = passedEng({ integrationStatus: 'merged', integrationEvidence: Object.assign({}, evidence, { method: 'auto_merge' }) });
  assert.ok(consistency.checkRule('CS-11', badMethod).some((m) => m.includes('manual_merge or detected_merge')));

  const badCommitSha = passedEng({ integrationStatus: 'merged', integrationEvidence: Object.assign({}, evidence, { commitSha: 'xyz' }) });
  assert.ok(consistency.checkRule('CS-11', badCommitSha).some((m) => m.includes('commitSha must be 40-64 hex')));

  const mismatchCommit = passedEng({
    artifact: commitArtifact,
    review: commitReview,
    integrationStatus: 'merged',
    integrationEvidence: Object.assign({}, evidence, { commitSha: SHA_B })
  });
  assert.ok(consistency.checkRule('CS-11', mismatchCommit).some((m) => m.includes('must equal the committed artifact SHA')));

  const noActor = passedEng({ integrationStatus: 'merged', integrationEvidence: Object.assign({}, evidence, { actor: '' }) });
  assert.ok(consistency.checkRule('CS-11', noActor).some((m) => m.includes('requires actor or confirmedBy')));

  const badTime = passedEng({ integrationStatus: 'merged', integrationEvidence: Object.assign({}, evidence, { confirmedAt: '2026-12-20' }) });
  assert.ok(consistency.checkRule('CS-11', badTime).some((m) => m.includes('ISO-8601 UTC')));

  const noNote = passedEng({ integrationStatus: 'merged', integrationEvidence: { method: 'manual_merge', commitSha: SHA_A, actor: 'owner', confirmedAt: '2026-12-20T10:00:00Z' } });
  assert.ok(consistency.checkRule('CS-11', noNote).some((m) => m.includes('note or evidenceRef')));

  const blockedMerged = builtEng({
    reviewStatus: 'blocked',
    review: review({ verdict: 'BLOCKER' }),
    integrationStatus: 'merged',
    integrationEvidence: evidence
  });
  assert.ok(consistency.checkRule('CS-11', blockedMerged).some((m) => m.includes('passed review')));
});

test('CS-12: completion rules per profile', () => {
  assert.deepEqual(consistency.checkRule('CS-12', passedEng({ workflowStatus: 'completed', integrationStatus: 'committed' })), []);

  const notIntegrated = passedEng({ workflowStatus: 'completed', integrationStatus: 'not_integrated' });
  assert.ok(consistency.checkRule('CS-12', notIntegrated).some((m) => m.includes('integrationStatus')));

  const notBuilt = eng({
    workflowStatus: 'completed',
    executionStatus: 'running',
    reviewStatus: 'passed',
    review: review(),
    integrationStatus: 'committed'
  });
  assert.ok(consistency.checkRule('CS-12', notBuilt).some((m) => m.includes('requires executionStatus=built')));

  const docDone = docState({ workflowStatus: 'completed', deliverable: 'skill documentation written' });
  assert.deepEqual(consistency.checkRule('CS-12', docDone), []);

  const docDoneResult = docState({ workflowStatus: 'completed', result: 'written' });
  assert.deepEqual(consistency.checkRule('CS-12', docDoneResult), []);

  const docDoneEmpty = docState({ workflowStatus: 'completed' });
  assert.ok(consistency.checkRule('CS-12', docDoneEmpty).some((m) => m.includes('deliverable/answer')));

  const infoDone = docState({
    kind: 'other',
    workflowProfile: 'information',
    workflowStatus: 'completed',
    deliverable: 'answer provided'
  });
  assert.deepEqual(consistency.checkRule('CS-12', infoDone), []);

  assert.deepEqual(consistency.checkRule('CS-12', eng({ workflowStatus: 'approved' })), []);
});

test('CS-13: rejected requires unstarted execution and no approved plan', () => {
  assert.deepEqual(consistency.checkRule('CS-13', eng({ workflowStatus: 'rejected', executionStatus: 'not_started' })), []);
  assert.deepEqual(consistency.checkRule('CS-13', docState({ workflowStatus: 'rejected' })), []);

  const started = eng({ workflowStatus: 'rejected', executionStatus: 'running' });
  assert.ok(consistency.checkRule('CS-13', started).some((m) => m.includes('not_started or not_applicable')));

  const approvedPlan = eng({ workflowStatus: 'rejected', executionStatus: 'not_started', plan: { status: 'approved' } });
  assert.ok(consistency.checkRule('CS-13', approvedPlan).some((m) => m.includes('cannot reference an approved plan')));

  const attempt = eng({ workflowStatus: 'rejected', executionStatus: 'not_started' });
  assert.ok(consistency.checkRule('CS-13', attempt, { executionAttemptOnRejectedPlan: true }).some((m) => m.includes('no execution attempt')));

  assert.deepEqual(consistency.checkRule('CS-13', eng({ workflowStatus: 'rejected', executionStatus: 'not_started', plan: { status: 'rejected' } })), []);
});

test('CS-14: legacy imported records are read-only and never imply integration', () => {
  const legacy = {
    id: 'req-fixture-done-project-01',
    kind: 'project',
    workflowProfile: 'engineering',
    workflowStatus: 'legacy_completed',
    executionStatus: 'built',
    reviewStatus: 'not_reviewed',
    integrationStatus: 'unknown_legacy',
    readOnly: true,
    transitionsAllowed: false
  };
  assert.deepEqual(consistency.checkRule('CS-14', legacy), []);

  const impliedMerged = Object.assign({}, legacy, { integrationStatus: 'merged' });
  assert.ok(consistency.checkRule('CS-14', impliedMerged).some((m) => m.includes('never implies')));

  const orphanUnknown = eng({ integrationStatus: 'unknown_legacy' });
  assert.ok(consistency.checkRule('CS-14', orphanUnknown).some((m) => m.includes('reserved for imported legacy_completed')));

  const transitionsAllowed = Object.assign({}, legacy, { transitionsAllowed: true });
  assert.ok(consistency.checkRule('CS-14', transitionsAllowed).some((m) => m.includes('transitionsAllowed must be false')));

  assert.ok(consistency.checkRule('CS-14', legacy, { transition: { axis: 'workflow', from: 'legacy_completed', to: 'approved' } })
    .some((m) => m.includes('no outbound transitions')));
});

test('CS-15: cancellation requires execution cancelled or never started', () => {
  assert.deepEqual(consistency.checkRule('CS-15', eng({ workflowStatus: 'cancelled', executionStatus: 'cancelled' })), []);
  assert.deepEqual(consistency.checkRule('CS-15', eng({ workflowStatus: 'cancelled', executionStatus: 'not_started' })), []);
  assert.deepEqual(consistency.checkRule('CS-15', docState({ workflowStatus: 'cancelled' })), []);

  const running = eng({ workflowStatus: 'cancelled', executionStatus: 'running' });
  assert.ok(consistency.checkRule('CS-15', running).some((m) => m.includes('active execution must be cancelled first')));
});

test('CS-16: paused keeps approval and resumes only via queued', () => {
  assert.deepEqual(consistency.checkRule('CS-16', eng({ executionStatus: 'paused', workflowStatus: 'approved' })), []);

  const unapproved = eng({ executionStatus: 'paused', workflowStatus: 'awaiting_approval' });
  assert.ok(consistency.checkRule('CS-16', unapproved).some((m) => m.includes('requires workflowStatus=approved')));

  const paused = eng({ executionStatus: 'paused' });
  assert.ok(consistency.checkRule('CS-16', paused, { transition: { axis: 'execution', from: 'paused', to: 'running' } })
    .some((m) => m.includes('paused -> queued')));
  assert.deepEqual(consistency.checkRule('CS-16', paused, { transition: { axis: 'execution', from: 'paused', to: 'queued' } }), []);
  assert.deepEqual(consistency.checkRule('CS-16', paused, { transition: { axis: 'execution', from: 'paused', to: 'interrupted' } }), []);
  assert.deepEqual(consistency.checkRule('CS-16', paused, { transition: { axis: 'execution', from: 'paused', to: 'cancelled' } }), []);
});

test('CS-17: interrupted requires stale-lease/dead-worker evidence and allowed source state', () => {
  const interrupted = eng({ executionStatus: 'interrupted', interruptionEvidence: { reason: 'lease_expired' } });
  assert.deepEqual(consistency.checkRule('CS-17', interrupted), []);

  const noEvidence = eng({ executionStatus: 'interrupted' });
  assert.ok(consistency.checkRule('CS-17', noEvidence).some((m) => m.includes('requires interruption evidence')));

  const badReason = eng({ executionStatus: 'interrupted', interruptionEvidence: { reason: 'manual' } });
  assert.ok(consistency.checkRule('CS-17', badReason).some((m) => m.includes('requires interruption evidence')));

  const good = Object.assign({}, interrupted, { interruptionEvidence: { reason: 'worker_dead' } });
  assert.deepEqual(consistency.checkRule('CS-17', good, {
    transition: { axis: 'execution', from: 'running', to: 'interrupted' },
    interruptionEvidence: { reason: 'worker_dead' }
  }), []);

  assert.ok(consistency.checkRule('CS-17', good, {
    transition: { axis: 'execution', from: 'built', to: 'interrupted' },
    interruptionEvidence: { reason: 'worker_dead' }
  }).some((m) => m.includes('only allowed from queued/running/validating/paused')));

  assert.ok(consistency.checkRule('CS-17', eng({ executionStatus: 'running' }), {
    transition: { axis: 'execution', from: 'running', to: 'interrupted' }
  }).some((m) => m.includes('requires stale-lease/dead-worker evidence')));
});

test('CS-18: failed/timed_out/budget_exceeded require a valid error contract', () => {
  ['failed', 'timed_out', 'budget_exceeded'].forEach((status) => {
    assert.deepEqual(consistency.checkRule('CS-18', eng({ executionStatus: status, error: errorRecord() })), [], status + ' valid');
    assert.ok(consistency.checkRule('CS-18', eng({ executionStatus: status })).length > 0, status + ' missing');
    const malformed = { code: 'QUALITY_FAILED', message: 'x', phase: 'quality', category: 'TEST', recoverable: false };
    assert.ok(consistency.checkRule('CS-18', eng({ executionStatus: status, error: malformed })).some((m) => m.includes('violates the error contract')), status + ' malformed');
  });
  assert.deepEqual(consistency.checkRule('CS-18', eng({ executionStatus: 'running' })), []);
});

test('CS-19: every transition requires a matching request.status.changed event', () => {
  const transition = { axis: 'execution', from: 'running', to: 'built' };
  const state = eng({ executionStatus: 'built', workflowStatus: 'approved' });

  assert.ok(consistency.checkRule('CS-19', state, { transition }).some((m) => m.includes('transition events are required')));

  const matching = events.createTransitionEvent({
    axis: 'execution', from: 'running', to: 'built',
    requestId: state.id, source: 'worker', sequence: 1
  });
  assert.deepEqual(consistency.checkRule('CS-19', state, { transition, events: [matching] }), []);

  const wrongFrom = events.createTransitionEvent({
    axis: 'execution', from: 'queued', to: 'built',
    requestId: state.id, source: 'worker', sequence: 1
  });
  assert.ok(consistency.checkRule('CS-19', state, { transition, events: [wrongFrom] }).length > 0);

  const wrongRequest = events.createTransitionEvent({
    axis: 'execution', from: 'running', to: 'built',
    requestId: 'req-other-01', source: 'worker', sequence: 1
  });
  assert.ok(consistency.checkRule('CS-19', state, { transition, events: [wrongRequest] }).length > 0);

  const twoTransitions = [
    { axis: 'workflow', from: 'approved', to: 'approved' },
    { axis: 'execution', from: 'running', to: 'built' }
  ];
  const oneEvent = consistency.checkRule('CS-19', state, { transitions: twoTransitions, events: [matching] });
  assert.equal(oneEvent.length, 1);
  assert.ok(oneEvent[0].includes('transition[0]'));

  const wrongAxis = events.createTransitionEvent({
    axis: 'review', from: 'running', to: 'built',
    requestId: state.id, source: 'worker', sequence: 1
  });
  assert.ok(consistency.checkRule('CS-19', state, { transition, events: [wrongAxis] }).length > 0);
});

test('CS-20: concurrency control via rowVersion compare-and-set', () => {
  assert.deepEqual(consistency.checkRule('CS-20', eng({ rowVersion: 3 })), []);
  assert.ok(consistency.checkRule('CS-20', eng({ rowVersion: -1 })).some((m) => m.includes('non-negative integer')));
  assert.ok(consistency.checkRule('CS-20', eng({ rowVersion: 1.5 })).some((m) => m.includes('non-negative integer')));
  assert.ok(consistency.checkRule('CS-20', eng({ rowVersion: '3' })).some((m) => m.includes('non-negative integer')));

  const state = eng({ rowVersion: 3 });
  assert.ok(consistency.checkRule('CS-20', state, { expectedRowVersion: 2 }).some((m) => m.includes('rowVersion mismatch')));
  assert.deepEqual(consistency.checkRule('CS-20', state, { expectedRowVersion: 3, nextRowVersion: 4 }), []);
  assert.ok(consistency.checkRule('CS-20', state, { expectedRowVersion: 3, nextRowVersion: 5 }).some((m) => m.includes('expectedRowVersion + 1')));
  assert.deepEqual(consistency.checkRule('CS-20', state, { nextRowVersion: 4 }), []);
  assert.ok(consistency.checkRule('CS-20', state, { nextRowVersion: 5 }).some((m) => m.includes('current rowVersion + 1')));
});

test('CS-21: no silent legacy rewrite', () => {
  assert.deepEqual(consistency.checkRule('CS-21', eng()), []);
  assert.ok(consistency.checkRule('CS-21', eng(), { adapterWrote: true }).length > 0);
  assert.ok(consistency.checkRule('CS-21', eng(), { wroteLegacyData: true }).length > 0);
  assert.ok(consistency.checkRule('CS-21', eng(), { inputMutated: true }).length > 0);

  const readOnlyState = { kind: 'skill', workflowStatus: 'legacy_completed', readOnly: true, transitionsAllowed: true };
  assert.ok(consistency.checkRule('CS-21', readOnlyState).some((m) => m.includes('cannot allow transitions')));

  assert.deepEqual(consistency.checkRule('CS-21', eng(), { adapterOutput: { readOnly: true, transitionsAllowed: false } }), []);
  assert.ok(consistency.checkRule('CS-21', eng(), { adapterOutput: { readOnly: false, transitionsAllowed: false } }).some((m) => m.includes('readOnly')));
  assert.ok(consistency.checkRule('CS-21', eng(), { adapterOutput: { readOnly: true, transitionsAllowed: true } }).some((m) => m.includes('transitionsAllowed')));
  assert.ok(consistency.checkRule('CS-21', eng(), { adapterOutput: { readOnly: true } }).some((m) => m.includes('transitionsAllowed')));
});

test('checkConsistency: valid canonical snapshots pass all rules', () => {
  const pending = eng({ workflowStatus: 'pending', executionStatus: 'not_started', reviewStatus: 'not_reviewed', integrationStatus: 'not_integrated', rowVersion: 0 });
  assert.deepEqual(consistency.checkConsistency(pending).violations, []);

  const reviewed = passedEng({ workflowStatus: 'approved', plan: planApproved() });
  const resReviewed = consistency.checkConsistency(reviewed);
  assert.equal(resReviewed.valid, true, JSON.stringify(resReviewed.violations));

  const merged = passedEng({
    workflowStatus: 'completed',
    plan: planApproved(),
    integrationStatus: 'merged',
    integrationEvidence: {
      method: 'manual_merge',
      commitSha: SHA_A,
      actor: 'owner',
      confirmedAt: '2026-12-20T10:00:00Z',
      note: 'merged manually'
    }
  });
  const resMerged = consistency.checkConsistency(merged);
  assert.equal(resMerged.valid, true, JSON.stringify(resMerged.violations));

  const docDone = docState({ workflowStatus: 'completed', deliverable: 'written' });
  assert.equal(consistency.checkConsistency(docDone).valid, true, JSON.stringify(consistency.checkConsistency(docDone).violations));

  const infoDone = docState({ kind: 'other', workflowProfile: 'information', workflowStatus: 'completed', result: 'answer' });
  assert.equal(consistency.checkConsistency(infoDone).valid, true, JSON.stringify(consistency.checkConsistency(infoDone).violations));

  const legacy = {
    id: 'req-fixture-done-project-01',
    kind: 'project',
    workflowProfile: 'engineering',
    workflowStatus: 'legacy_completed',
    executionStatus: 'built',
    reviewStatus: 'not_reviewed',
    integrationStatus: 'unknown_legacy',
    readOnly: true,
    transitionsAllowed: false
  };
  const resLegacy = consistency.checkConsistency(legacy);
  assert.equal(resLegacy.valid, true, JSON.stringify(resLegacy.violations));
});

test('checkConsistency: imported exemption does not bypass CS-14 or CS-01 guards', () => {
  const badLegacy = {
    id: 'req-fixture-done-project-01',
    kind: 'project',
    workflowProfile: 'engineering',
    workflowStatus: 'legacy_completed',
    executionStatus: 'built',
    reviewStatus: 'not_reviewed',
    integrationStatus: 'merged',
    readOnly: true,
    transitionsAllowed: false
  };
  const res = consistency.checkConsistency(badLegacy);
  assert.equal(res.valid, false);
  assert.ok(res.violations.some((v) => v.rule === 'CS-14'));

  const docLegacy = docState({ workflowStatus: 'completed', executionStatus: 'failed' });
  assert.equal(consistency.checkConsistency(docLegacy).valid, false);
  assert.ok(consistency.checkConsistency(docLegacy).violations.some((v) => v.rule === 'CS-01'));
});

test('checkConsistency: catches CS-02/CS-12 together when completed with running execution', () => {
  const bad = passedEng({
    workflowStatus: 'completed',
    executionStatus: 'running',
    plan: planApproved(),
    integrationStatus: 'committed'
  });
  const res = consistency.checkConsistency(bad);
  assert.equal(res.valid, false);
  const rules = res.violations.map((v) => v.rule);
  assert.ok(rules.includes('CS-02'));
  assert.ok(rules.includes('CS-12'));
});

test('checkConsistency: non-object state and immutability', () => {
  const res = consistency.checkConsistency(null);
  assert.equal(res.valid, false);
  assert.equal(res.violations[0].rule, 'STATE');

  const frozen = deepFreeze(passedEng({ workflowStatus: 'approved', plan: planApproved() }));
  const out = consistency.checkConsistency(frozen);
  assert.equal(out.valid, true, JSON.stringify(out.violations));
  assert.equal(frozen.workflowStatus, 'approved');
});
