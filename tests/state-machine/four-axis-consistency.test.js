'use strict';

/**
 * PHASE 01B STEP A (section 12 B): four-axis consistency tests.
 *
 * Exercises the existing PHASE 01A consistency contract (CS-01 .. CS-21) together with the new
 * state machine, without duplicating the rule predicates: machine-level checks go through
 * transition(), rule-level checks call consistency.checkRule()/checkConsistency() directly.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.js');

const machine = h.machine;
const adapter = h.adapter;
const consistency = require('../../.agent/core/contracts/consistency-rules.js');
const requestContract = require('../../.agent/core/contracts/request-contract.js');
const profiles = require('../../.agent/core/contracts/workflow-profiles.js');

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function assertConsistent(record, label) {
  const res = consistency.checkConsistency(record, { plan: record.plan });
  assert.equal(res.valid, true, (label || record.id) + ' expected consistent: ' + JSON.stringify(res.violations));
}

function ruleMessages(record, ruleId, ctx) {
  return consistency.checkRule(ruleId, record, ctx || {});
}

function assertRule(record, ruleId, ctx, label) {
  const messages = ruleMessages(record, ruleId, ctx);
  assert.ok(messages.length > 0, (label || ruleId) + ': expected a violation of ' + ruleId);
  return messages;
}

function assertNoRule(record, ruleId, ctx, label) {
  const messages = ruleMessages(record, ruleId, ctx);
  assert.deepEqual(messages, [], (label || ruleId) + ': expected ' + ruleId + ' to pass, got ' + JSON.stringify(messages));
}

function informationRecord() {
  const res = machine.createRequestState(h.requestInput({
    id: 'req-sm-info-001', kind: 'other', name: 'Synthetic information question',
    folder: '', text: 'What does the state machine model?'
  }), { timestamp: h.T0, source: 'server', actor: 'dashboard' });
  assert.equal(res.ok, true, machine.explainTransitionFailure(res));
  return res.record;
}

function rawTransition(record, axis, to, extra) {
  return machine.transition(record, Object.assign({ axis: axis, to: to, timestamp: h.T1, source: 'cli' }, extra || {}));
}

test('valid combinations: initial and lifecycle records satisfy canonical schema and all CS rules', () => {
  const engineering = h.createRecord();
  const documentation = h.createSkillRecord();
  const information = informationRecord();

  assert.equal(engineering.workflowProfile, 'engineering');
  assert.equal(documentation.workflowProfile, 'documentation');
  assert.equal(information.workflowProfile, 'information');
  assert.deepEqual(profiles.initialAxes('engineering'), {
    workflowStatus: 'pending', executionStatus: 'not_started', reviewStatus: 'not_reviewed', integrationStatus: 'not_integrated'
  });
  assert.deepEqual(profiles.initialAxes('documentation'), {
    workflowStatus: 'pending', executionStatus: 'not_applicable', reviewStatus: 'not_applicable', integrationStatus: 'not_applicable'
  });

  [engineering, documentation, information].forEach((record) => {
    const schema = requestContract.validateRequest(record, { mode: 'canonical' });
    assert.equal(schema.valid, true, record.id + ' ' + JSON.stringify(schema.errors));
    assertConsistent(record, record.id);
  });

  // Every intermediate engineering state produced by the machine is consistent on all four axes.
  const states = [];
  let record = engineering;
  states.push(record);
  record = h.planned(record); states.push(record);
  record = h.approved(record); states.push(record);
  record = h.started(record); states.push(record);
  record = h.builtRecord(record); states.push(record);
  record = h.reviewedRecord(record, 'OK'); states.push(record);
  record = h.finishedRecord(record); states.push(record);

  states.forEach((state, index) => {
    assertConsistent(state, 'lifecycle step ' + index + ' (' + state.status + ')');
    const check = requestContract.validateRequest(state, { mode: 'canonical' });
    assert.equal(check.valid, true, 'lifecycle step ' + index + ' ' + JSON.stringify(check.errors));
  });

  // Non-engineering completion with a recorded answer is consistent.
  const answered = h.applyAction(documentation, 'complete', { patch: { result: 'documented answer' } });
  assertConsistent(answered, 'documentation completed');
  const answeredInfo = h.applyAction(information, 'complete', { patch: { result: 'answer recorded' } });
  assertConsistent(answeredInfo, 'information completed');
});

test('CS-01: profile/axis compatibility and invalid side-axis combinations', () => {
  // Engineering cannot use not_applicable side axes.
  const engineering = h.createRecord();
  const badExecution = Object.assign(clone(engineering), { executionStatus: 'not_applicable' });
  assertRule(badExecution, 'CS-01', {}, 'engineering executionStatus=not_applicable');
  const badReview = Object.assign(clone(engineering), { reviewStatus: 'not_applicable' });
  assertRule(badReview, 'CS-01', {}, 'engineering reviewStatus=not_applicable');
  const badIntegration = Object.assign(clone(engineering), { integrationStatus: 'not_applicable' });
  assertRule(badIntegration, 'CS-01', {}, 'engineering integrationStatus=not_applicable');

  // Non-engineering profiles must keep side axes not_applicable.
  const skill = h.createSkillRecord();
  const badSkillExecution = Object.assign(clone(skill), { executionStatus: 'not_started' });
  assertRule(badSkillExecution, 'CS-01', {}, 'documentation executionStatus=not_started');
  const badSkillReview = Object.assign(clone(skill), { reviewStatus: 'not_reviewed' });
  assertRule(badSkillReview, 'CS-01', {}, 'documentation reviewStatus=not_reviewed');
  const badSkillIntegration = Object.assign(clone(skill), { integrationStatus: 'not_integrated' });
  assertRule(badSkillIntegration, 'CS-01', {}, 'documentation integrationStatus=not_integrated');

  // Invalid axis values are rejected as well.
  const badValue = Object.assign(clone(engineering), { reviewStatus: 'approved' });
  assertRule(badValue, 'CS-01', {}, 'invalid review axis value');

  // Invalid enum values make a canonical record uninterpretable (read-only, no crash).
  const view = adapter.adapt(badValue);
  assert.equal(view.axes, null);
  assert.equal(view.readOnly, true);
  assert.equal(view.transitionsAllowed, false);
  assert.equal(view.legacy.interpretation, 'unknown');
  assert.ok(view.legacy.warnings.some((w) => w.code === 'INVALID_STATUS_AXES'));

  // A profile-incompatible but enum-valid side axis is still mapped by the adapter;
  // CS-01 is enforced by the consistency rules and the state machine.
  const badView = adapter.adapt(badExecution);
  assert.equal(badView.axes.executionStatus, 'not_applicable');
  assert.ok(ruleMessages(badExecution, 'CS-01').length > 0);

  // The state machine enforces CS-01 on the resulting state too.
  h.mustFail(badExecution, 'submit_plan', { plan: { contentHash: h.HASH_A } }, 'VALIDATION_FAILED', 'CS-01');
});

test('CS-02: active/built execution requires workflowStatus=approved (built may coexist with completed)', () => {
  // Machine-level: moving an approved workflow with a running execution to rework violates CS-02.
  const running = h.started(h.approved(h.planned(h.createRecord())));
  const raw = rawTransition(running, 'workflow', 'rework');
  h.assertFailureShape(raw, 'VALIDATION_FAILED', 'CS-02', 'raw approved -> rework while running');

  // Direct rule: active execution under a non-approved workflow is a conflict.
  const conflicting = Object.assign(clone(running), { workflowStatus: 'awaiting_approval' });
  assertRule(conflicting, 'CS-02', {}, 'running under awaiting_approval');
  const queuedConflict = Object.assign(clone(h.applyAction(h.approved(h.planned(h.createRecord())), 'queue', {
    executionId: h.EXEC_A, planCurrentHash: h.HASH_A
  })), { workflowStatus: 'cancelled' });
  assertRule(queuedConflict, 'CS-02', {}, 'queued under cancelled');

  // Built execution is valid under workflowStatus=completed once review passed and integration is committed.
  const done = h.completedEngineeringRecord();
  assert.equal(done.workflowStatus, 'completed');
  assert.equal(done.executionStatus, 'built');
  assertNoRule(done, 'CS-02', {}, 'built under completed');

  // ... but built under any other non-approved workflow is still a violation.
  const builtAwaiting = Object.assign(clone(done), { workflowStatus: 'awaiting_approval' });
  assertRule(builtAwaiting, 'CS-02', {}, 'built under awaiting_approval');
});

test('CS-03: started engineering execution requires an approved plan matching the current hash', () => {
  // Machine-level: raw queued transition with no plan evidence is blocked by the plan gate.
  const approved = h.approved(h.planned(h.createRecord()));
  const noPlan = clone(approved);
  delete noPlan.plan;
  const raw = rawTransition(noPlan, 'execution', 'queued');
  h.assertFailureShape(raw, 'VALIDATION_FAILED', 'CS-03', 'raw execution queue without plan');

  // Direct rule: plan status, hash format and current-hash equality.
  const running = h.started(approved);
  assertNoRule(running, 'CS-03', {}, 'approved plan matching current hash');
  assertRule(Object.assign(clone(running), { plan: Object.assign(clone(running.plan), { status: 'awaiting_approval' }) }),
    'CS-03', {}, 'awaiting plan with running execution');
  assertRule(Object.assign(clone(running), { plan: Object.assign(clone(running.plan), { status: 'superseded' }) }),
    'CS-03', {}, 'superseded plan with running execution');
  assertRule(Object.assign(clone(running), { plan: Object.assign(clone(running.plan), { contentHash: h.HASH_B }) }),
    'CS-03', {}, 'content hash differs from current hash');
  assertRule(Object.assign(clone(running), { plan: Object.assign(clone(running.plan), { contentHash: 'short' }) }),
    'CS-03', {}, 'malformed content hash');
  assertRule(Object.assign(clone(running), { plan: Object.assign(clone(running.plan), { currentHash: undefined }) }),
    'CS-03', {}, 'missing current hash');
  assertRule(Object.assign(clone(running), {
    error: h.errorRecord(), executionStatus: 'failed',
    plan: Object.assign(clone(running.plan), { status: 'superseded' })
  }), 'CS-03', {}, 'failed execution with superseded plan');

  // Non-engineering profiles have no plan gate.
  assertNoRule(h.createSkillRecord(), 'CS-03', {}, 'documentation profile exempt');
});

test('CS-04: built execution requires a recorded artifact identity', () => {
  // Machine-level: raw running -> validating -> built without artifact evidence.
  const started = h.started(h.approved(h.planned(h.createRecord())));
  const validating = rawTransition(started, 'execution', 'validating');
  assert.equal(validating.ok, true, machine.explainTransitionFailure(validating));
  const raw = rawTransition(validating.record, 'execution', 'built');
  h.assertFailureShape(raw, 'ARTIFACT_EVIDENCE_MISSING', 'CS-04', 'raw built without artifact');

  // Direct rule: required fields and identity.
  const built = h.builtRecord(started);
  assertNoRule(built, 'CS-04', {}, 'valid artifact');
  assertRule(Object.assign(clone(built), { artifact: undefined }), 'CS-04', {}, 'missing artifact');
  assertRule(Object.assign(clone(built), { artifact: Object.assign(clone(built.artifact), { executionId: '' }) }),
    'CS-04', {}, 'missing artifact executionId');
  assertRule(Object.assign(clone(built), { artifact: Object.assign(clone(built.artifact), { branch: undefined }) }),
    'CS-04', {}, 'missing artifact branch');
  assertRule(Object.assign(clone(built), { artifact: Object.assign(clone(built.artifact), { baseCommit: 'xyz' }) }),
    'CS-04', {}, 'malformed baseCommit');
  assertRule(Object.assign(clone(built), {
    artifact: Object.assign(clone(built.artifact), { identity: undefined, treeSha: undefined, commitSha: undefined })
  }), 'CS-04', {}, 'missing identity');
});

test('CS-05/CS-06/CS-07/CS-08: review status must match the artifact identity and verdict', () => {
  const built = h.builtRecord(h.started(h.approved(h.planned(h.createRecord()))));

  // Machine-level: raw review edges cannot skip the review evidence.
  const reviewing = rawTransition(built, 'review', 'reviewing');
  assert.equal(reviewing.ok, true, machine.explainTransitionFailure(reviewing));
  h.assertFailureShape(rawTransition(reviewing.record, 'review', 'passed', { patch: { verdict: 'OK' } }),
    'REVIEW_INVALID', 'CS-05', 'passed review without review result');
  const reviewingBlocked = rawTransition(built, 'review', 'reviewing');
  h.assertFailureShape(rawTransition(reviewingBlocked.record, 'review', 'blocked', { patch: { verdict: 'BLOCKER' } }),
    'REVIEW_INVALID', 'CS-06', 'blocked review without review result');

  // Direct rule: verdict/identity checks.
  const passed = h.reviewedRecord(built, 'OK');
  assertNoRule(passed, 'CS-05', {}, 'valid passed review');
  assertRule(Object.assign(clone(passed), { review: Object.assign(clone(passed.review), { verdict: 'BLOCKER' }) }),
    'CS-05', {}, 'passed with BLOCKER verdict');
  assertRule(Object.assign(clone(passed), {
    review: Object.assign(clone(passed.review), { reviewedIdentity: { kind: 'tree', sha: h.TREE_B }, reviewedArtifactId: 'tree:' + h.TREE_B })
  }), 'CS-05', {}, 'passed with mismatched review identity');
  assertRule(Object.assign(clone(passed), {
    review: Object.assign(clone(passed.review), { reviewedArtifactId: 'commit:' + h.COMMIT_A })
  }), 'CS-05', {}, 'passed with mismatched reviewedArtifactId');

  const blocked = h.reviewedRecord(built, 'BLOCKER');
  assertNoRule(blocked, 'CS-06', {}, 'valid blocked review');
  assertRule(Object.assign(clone(blocked), { review: Object.assign(clone(blocked.review), { verdict: 'OK' }) }),
    'CS-06', {}, 'blocked with OK verdict');

  // CS-07: error review requires review.error and forbids completion/integration.
  const errored = h.reviewedRecord(built, 'NONE');
  assert.equal(errored.reviewStatus, 'error');
  assertNoRule(errored, 'CS-07', {}, 'valid review error');
  assertRule(Object.assign(clone(errored), { review: Object.assign(clone(errored.review), { error: undefined }) }),
    'CS-07', {}, 'error without review.error');
  assertRule(Object.assign(clone(errored), { workflowStatus: 'completed' }), 'CS-07', {}, 'error with completed workflow');
  assertRule(Object.assign(clone(errored), { integrationStatus: 'committed' }), 'CS-07', {}, 'error with committed integration');

  // CS-08: identity drift makes a passed review invalid until marked stale.
  const drifted = clone(passed);
  drifted.artifact.identity = { kind: 'tree', sha: h.TREE_B };
  drifted.artifact.treeSha = h.TREE_B;
  assertRule(drifted, 'CS-08', {}, 'passed review with drifted artifact');
  const stale = clone(drifted);
  stale.reviewStatus = 'stale';
  assertNoRule(stale, 'CS-08', {}, 'stale review with drifted artifact');
  const notStale = clone(passed);
  notStale.reviewStatus = 'stale';
  assertRule(notStale, 'CS-08', {}, 'stale review with matching identity');
});

test('CS-09/CS-10/CS-11: integration changes require matching identity and merge evidence', () => {
  const reviewed = h.reviewedRecord(h.builtRecord(h.started(h.approved(h.planned(h.createRecord())))), 'OK');
  const committed = h.applyAction(reviewed, 'commit_integration', { planCurrentHash: h.HASH_A });
  const ready = h.applyAction(committed, 'ready_to_merge', { planCurrentHash: h.HASH_A });

  assertNoRule(committed, 'CS-09', {}, 'valid committed');
  assertNoRule(ready, 'CS-10', {}, 'valid ready_to_merge');

  // Machine-level: raw ready -> merged without evidence is rejected.
  const raw = rawTransition(ready, 'integration', 'merged');
  h.assertFailureShape(raw, 'INTEGRATION_EVIDENCE_REQUIRED', 'CS-11', 'raw merge without evidence');

  // CS-09: committed requires passed review with the same identity.
  assertRule(Object.assign(clone(committed), { reviewStatus: 'stale' }), 'CS-09', {}, 'committed with stale review');
  const committedDrift = clone(committed);
  committedDrift.artifact.identity = { kind: 'tree', sha: h.TREE_B };
  committedDrift.artifact.treeSha = h.TREE_B;
  assert.ok(ruleMessages(committedDrift, 'CS-09').some((m) => /must equal the reviewed identity/.test(m)));

  // CS-10: ready_to_merge requires passed review and matching identity.
  assertRule(Object.assign(clone(ready), { reviewStatus: 'blocked' }), 'CS-10', {}, 'ready with blocked review');
  const readyDrift = clone(ready);
  readyDrift.artifact.identity = { kind: 'tree', sha: h.TREE_B };
  readyDrift.artifact.treeSha = h.TREE_B;
  assertRule(readyDrift, 'CS-10', {}, 'ready with drifted artifact');

  // CS-11: evidence contract details.
  const merged = h.applyAction(ready, 'merge', { planCurrentHash: h.HASH_A, integrationEvidence: h.integrationEvidence() });
  assertNoRule(merged, 'CS-11', {}, 'valid manual merge');
  assertRule(Object.assign(clone(merged), { integrationEvidence: undefined }), 'CS-11', {}, 'merged without evidence');
  assertRule(Object.assign(clone(merged), {
    integrationEvidence: Object.assign(clone(merged.integrationEvidence), { method: 'guessed' })
  }), 'CS-11', {}, 'invalid evidence method');
  assertRule(Object.assign(clone(merged), {
    integrationEvidence: Object.assign(clone(merged.integrationEvidence), { commitSha: 'short' })
  }), 'CS-11', {}, 'malformed evidence commitSha');
  assertRule(Object.assign(clone(merged), {
    integrationEvidence: Object.assign(clone(merged.integrationEvidence), { actor: '' })
  }), 'CS-11', {}, 'missing evidence actor');
  assertRule(Object.assign(clone(merged), {
    integrationEvidence: Object.assign(clone(merged.integrationEvidence), { confirmedAt: 'not-a-date' })
  }), 'CS-11', {}, 'invalid evidence confirmedAt');
  assertRule(Object.assign(clone(merged), {
    integrationEvidence: Object.assign(clone(merged.integrationEvidence), { note: '' })
  }), 'CS-11', {}, 'missing evidence note');

  // Commit-kind artifacts require evidence commitSha to equal the artifact sha.
  const parallelBuilt = h.builtRecord(h.started(h.approved(h.planned(h.createRecord()))), {
    strategy: 'parallel',
    identity: { kind: 'commit', sha: h.COMMIT_A },
    treeSha: undefined,
    commitSha: h.COMMIT_A
  });
  const parallelReviewed = h.reviewedRecord(parallelBuilt, 'OK', {
    reviewedIdentity: { kind: 'commit', sha: h.COMMIT_A }, reviewedTree: undefined, parallelCommit: h.COMMIT_A
  }, { patch: { parallelCommit: h.COMMIT_A } });
  const parallelCommitted = h.applyAction(parallelReviewed, 'commit_integration', { planCurrentHash: h.HASH_A });
  const parallelReady = h.applyAction(parallelCommitted, 'ready_to_merge', { planCurrentHash: h.HASH_A });
  const badMerge = rawTransition(parallelReady, 'integration', 'merged', { integrationEvidence: h.integrationEvidence() });
  h.assertFailureShape(badMerge, 'INTEGRATION_EVIDENCE_REQUIRED', 'CS-11', 'commit evidence sha mismatch');
  const goodMerge = rawTransition(parallelReady, 'integration', 'merged', {
    patch: { integrationEvidence: h.integrationEvidence({ commitSha: h.COMMIT_A }) }
  });
  assert.equal(goodMerge.ok, true, machine.explainTransitionFailure(goodMerge));
});

test('CS-12: completion invariants for engineering and non-engineering profiles', () => {
  // Machine-level: engineering cannot jump from reviewed straight to completed without integration.
  const reviewed = h.reviewedRecord(h.builtRecord(h.started(h.approved(h.planned(h.createRecord())))), 'OK');
  h.assertFailureShape(rawTransition(reviewed, 'workflow', 'completed'), 'VALIDATION_FAILED', 'CS-12', 'engineering direct completion');

  // Direct rule: engineering needs built + passed + committed/ready/merged.
  const done = h.completedEngineeringRecord();
  assertNoRule(done, 'CS-12', {}, 'valid engineering completion');
  assertRule(Object.assign(clone(done), { integrationStatus: 'not_integrated' }), 'CS-12', {}, 'completion without integration');
  assertRule(Object.assign(clone(done), { reviewStatus: 'blocked' }), 'CS-12', {}, 'completion with blocked review');
  assertRule(Object.assign(clone(done), { executionStatus: 'failed', error: h.errorRecord() }), 'CS-12', {}, 'completion without built');

  // Direct rule: documentation/information need a recorded deliverable/answer.
  const skill = h.createSkillRecord();
  const docDone = h.applyAction(skill, 'complete', { patch: { result: 'documented answer' } });
  assertNoRule(docDone, 'CS-12', {}, 'valid documentation completion');
  assertRule(Object.assign(clone(skill), { workflowStatus: 'completed', result: '' }), 'CS-12', {}, 'documentation completion without result');
  const info = informationRecord();
  const infoDone = h.applyAction(info, 'complete', { patch: { result: 'answer recorded' } });
  assertNoRule(infoDone, 'CS-12', {}, 'valid information completion');
  assertRule(Object.assign(clone(info), { workflowStatus: 'completed', result: '   ' }), 'CS-12', {}, 'information completion with blank answer');

  // Machine-level: non-engineering fast path via raw completion still enforces CS-12.
  h.assertFailureShape(rawTransition(skill, 'workflow', 'completed'), 'VALIDATION_FAILED', 'CS-12', 'raw documentation completion without result');
  const rawDone = rawTransition(skill, 'workflow', 'completed', { patch: { result: 'answered in chat' } });
  assert.equal(rawDone.ok, true, machine.explainTransitionFailure(rawDone));
  assert.equal(rawDone.record.status, 'done');
});

test('CS-13: rejected plans never execute and rejection requires an unstarted execution', () => {
  const rejected = h.applyAction(h.planned(h.createRecord()), 'reject', { decidedAt: h.T1 });
  assertNoRule(rejected, 'CS-13', {}, 'valid rejection');

  assertRule(Object.assign(clone(rejected), { executionStatus: 'running' }), 'CS-13', {}, 'rejected with running execution');
  assertRule(Object.assign(clone(rejected), { executionStatus: 'built', artifact: h.artifactFor(rejected) }), 'CS-13', {}, 'rejected with built execution');
  assertRule(Object.assign(clone(rejected), { plan: Object.assign(clone(rejected.plan), { status: 'approved' }) }), 'CS-13', {}, 'rejected referencing approved plan');
  assertRule(rejected, 'CS-13', { executionAttemptOnRejectedPlan: true }, 'rejected plan execution attempt');
  assertRule(Object.assign(clone(rejected), { planExecutedOnRejected: true }), 'CS-13', {}, 'rejected plan executed flag');

  // A rejected plan can never be approved again; replanning creates a new version.
  h.mustFail(rejected, 'approve', { decidedAt: h.T2, plan: { contentHash: h.HASH_A } }, 'INVALID_TRANSITION');
  const replanned = h.applyAction(rejected, 'replan', { newPlanVersion: true });
  assertNoRule(replanned, 'CS-13', {}, 'replanning leaves rejected');
});

test('CS-14/CS-21: imported legacy records are read-only and the adapter never rewrites them', () => {
  const done = h.loadLegacyFixture('legacy-done-project.json');
  const snapshot = clone(done);
  const view = adapter.adapt(done);
  assert.equal(view.readOnly, true);
  assert.equal(view.transitionsAllowed, false);
  assert.equal(view.axes.workflowStatus, 'legacy_completed');
  assert.equal(view.axes.integrationStatus, 'unknown_legacy');

  // Adapter output satisfies CS-21 and input is untouched.
  assertNoRule({ readOnly: true, transitionsAllowed: false }, 'CS-21', { adapterOutput: view }, 'adapter output read-only');
  assertRule({ readOnly: true, transitionsAllowed: true }, 'CS-21', {}, 'read-only state allowing transitions');
  assertRule({ readOnly: true }, 'CS-21', { inputMutated: true }, 'adapter input mutated');
  assertRule({ readOnly: true }, 'CS-21', { adapterWrote: true }, 'adapter wrote');
  assertRule({}, 'CS-21', { adapterOutput: { readOnly: false, transitionsAllowed: true } }, 'bad adapter output');
  assert.deepEqual(done, snapshot, 'adapter must not modify the fixture');

  // CS-14: legacy_completed never implies merged/committed and has no outbound transitions.
  const doneState = {
    id: 'req-legacy-done-001', kind: 'project', workflowProfile: 'engineering',
    workflowStatus: 'legacy_completed', executionStatus: 'built', reviewStatus: 'passed',
    integrationStatus: 'unknown_legacy', readOnly: true, transitionsAllowed: false,
    rowVersion: 0, createdAt: h.T0, updatedAt: h.T0, result: 'historical'
  };
  assertNoRule(doneState, 'CS-14', {}, 'valid legacy_completed state');
  assertRule(Object.assign(clone(doneState), { integrationStatus: 'merged' }), 'CS-14', {}, 'legacy_completed merged');
  assertRule(Object.assign(clone(doneState), { integrationStatus: 'committed' }), 'CS-14', {}, 'legacy_completed committed');
  assertRule(Object.assign(clone(doneState), { transitionsAllowed: true }), 'CS-14', {}, 'legacy_completed transitionsAllowed');
  assertRule(doneState, 'CS-14', { transition: { axis: 'workflow', from: 'legacy_completed', to: 'cancelled' } }, 'outbound transition');
  assertRule(Object.assign(clone(h.createRecord()), { integrationStatus: 'unknown_legacy' }), 'CS-14', {}, 'unknown_legacy outside legacy_completed');
});

test('CS-15/CS-16/CS-17/CS-18: cancellation order, pause/resume, interruption and failure evidence', () => {
  // CS-15 machine-level: raw workflow cancellation while execution is failed is out of order.
  const failed = h.applyAction(h.approved(h.planned(h.createRecord())), 'fail', {
    executionId: h.EXEC_A, error: h.errorRecord(), planCurrentHash: h.HASH_A
  });
  const rawCancel = rawTransition(failed, 'workflow', 'cancelled');
  h.assertFailureShape(rawCancel, 'CANCELLATION_ORDER', 'CS-15', 'raw cancellation with failed execution');

  // Direct CS-15.
  const running = h.started(h.approved(h.planned(h.createRecord())));
  assertRule(Object.assign(clone(running), { workflowStatus: 'cancelled' }), 'CS-15', {}, 'cancelled workflow with running execution');
  assertNoRule(rawCancel, 'CS-15', {}, 'cancelled workflow with not_started/cancelled execution');

  // CS-16: paused requires approved workflow; paused resumes only via queued.
  const paused = h.applyAction(running, 'pause', { planCurrentHash: h.HASH_A });
  assertNoRule(paused, 'CS-16', {}, 'valid paused');
  assertRule(Object.assign(clone(paused), { workflowStatus: 'rework' }), 'CS-16', {}, 'paused under rework');
  assertRule(paused, 'CS-16', { transition: { axis: 'execution', from: 'paused', to: 'running' } }, 'paused -> running');
  assertNoRule(paused, 'CS-16', { transition: { axis: 'execution', from: 'paused', to: 'queued' } }, 'paused -> queued');

  // CS-17: interrupted requires stale-lease/dead-worker evidence and an interruptible source.
  const interrupted = h.applyAction(running, 'interrupt', { interruptionEvidence: { reason: 'lease_expired' } });
  assertNoRule(interrupted, 'CS-17', {}, 'valid interrupted');
  assertRule(Object.assign(clone(interrupted), { interruptionEvidence: undefined }), 'CS-17', {}, 'interrupted without evidence');
  assertRule(Object.assign(clone(interrupted), { interruptionEvidence: { reason: 'manual' } }), 'CS-17', {}, 'interrupted with invalid reason');
  assertRule({ executionStatus: 'interrupted' }, 'CS-17', {
    transition: { axis: 'execution', from: 'built', to: 'interrupted' },
    interruptionEvidence: { reason: 'worker_dead' }
  }, 'built cannot be interrupted');

  // CS-18: failure states require a valid error contract.
  assertNoRule(failed, 'CS-18', {}, 'valid failed');
  assertRule(Object.assign(clone(failed), { error: undefined }), 'CS-18', {}, 'failed without error');
  assertRule(Object.assign(clone(failed), { error: { code: 'bad', message: 'x' } }), 'CS-18', {}, 'malformed error contract');
  const timedOut = h.applyAction(running, 'timeout', { error: h.errorRecord({ code: 'TIMEOUT', phase: 'build', category: 'TIMEOUT' }) });
  assertNoRule(timedOut, 'CS-18', {}, 'valid timed_out');
  assertRule(Object.assign(clone(timedOut), { error: undefined }), 'CS-18', {}, 'timed_out without error');
});

test('CS-19/CS-20: transition events and compare-and-set versioning', () => {
  const done = h.completedEngineeringRecord();

  // CS-19: every transition needs a matching request.status.changed event.
  const missing = assertRule(done, 'CS-19', {
    transitions: [{ axis: 'workflow', from: 'approved', to: 'completed' }],
    events: []
  }, 'missing event');
  assert.ok(missing.some((m) => /request\.status\.changed/.test(m)));

  const wrongTarget = assertRule(done, 'CS-19', {
    transitions: [{ axis: 'workflow', from: 'approved', to: 'completed' }],
    events: [{
      type: 'request.status.changed', requestId: done.id, source: 'cli',
      data: { axis: 'workflow', from: 'approved', to: 'rework' }
    }]
  }, 'mismatched event target');
  assert.ok(wrongTarget.length > 0);

  // A real machine result satisfies CS-19.
  const res = h.mustTransition(h.createRecord(), 'submit_plan', { plan: { contentHash: h.HASH_A } });
  assert.deepEqual(consistency.checkRule('CS-19', res.record, {
    transitions: res.transitions, events: res.events, requestId: res.record.id
  }), []);

  // CS-20: compare-and-set semantics on rowVersion.
  const approved = h.planned(h.createRecord());
  assert.equal(approved.rowVersion, 1);
  assertNoRule(approved, 'CS-20', { expectedRowVersion: 1, nextRowVersion: 2 }, 'matching rowVersion');
  assertRule(approved, 'CS-20', { expectedRowVersion: 0, nextRowVersion: 1 }, 'stale expectedRowVersion');
  assertRule(approved, 'CS-20', { expectedRowVersion: 1, nextRowVersion: 3 }, 'invalid nextRowVersion');
  assertRule(approved, 'CS-20', { nextRowVersion: 5 }, 'next without expected mismatch');
  assertRule(Object.assign(clone(approved), { rowVersion: -1 }), 'CS-20', {}, 'negative rowVersion');
  assertRule(Object.assign(clone(approved), { rowVersion: 1.5 }), 'CS-20', {}, 'non-integer rowVersion');
});

test('workflow profile restrictions and conflicting stored status information', () => {
  const engineering = h.createRecord();
  const skill = h.createSkillRecord();

  // Engineering cannot skip the approval gate; documentation may complete directly.
  h.assertFailureShape(rawTransition(engineering, 'workflow', 'completed'), 'PROFILE_FORBIDDEN', null, 'engineering pending -> completed');
  h.assertFailureShape(rawTransition(engineering, 'workflow', 'rejected'), 'PROFILE_FORBIDDEN', null, 'engineering pending -> rejected');
  assert.equal(rawTransition(skill, 'workflow', 'rejected').ok, true);
  assert.equal(rawTransition(skill, 'workflow', 'completed', { patch: { result: 'answer' } }).ok, true);

  // Non-engineering records cannot use side-axis transitions at all.
  h.assertFailureShape(rawTransition(skill, 'execution', 'queued'), 'PROFILE_FORBIDDEN', null, 'documentation execution axis');
  h.assertFailureShape(rawTransition(skill, 'review', 'reviewing'), 'PROFILE_FORBIDDEN', null, 'documentation review axis');
  h.assertFailureShape(rawTransition(skill, 'integration', 'committed'), 'PROFILE_FORBIDDEN', null, 'documentation integration axis');

  // Unknown profile assignment is refused.
  const unknownProfile = Object.assign(clone(engineering), { workflowProfile: 'custom-profile' });
  assert.equal(machine.profileOf(unknownProfile), null);
  h.assertFailureShape(rawTransition(unknownProfile, 'workflow', 'cancelled'), 'PROFILE_FORBIDDEN', null, 'unknown profile');

  // Conflicting stored status: the axes are the source of truth, the legacy status field is derived.
  const lying = Object.assign(clone(engineering), { status: 'done' });
  assert.equal(adapter.adapt(lying).legacy.interpretation, 'pending');
  assert.equal(adapter.legacyStatusView(lying), 'pending');
  const moved = h.mustTransition(lying, 'start_planning', { expected: { status: 'pending' } });
  assert.equal(moved.record.workflowStatus, 'planning');
  assert.equal(moved.record.status, 'pending');
  h.mustFail(lying, 'start_planning', { expected: { status: 'done' } }, 'CONCURRENCY_CONFLICT');

  // Partial axis fields on a legacy record are treated as a broken canonical record (PHASE 01A
  // hasAxes): the adapter refuses to guess and returns a read-only warning instead.
  const partial = Object.assign(clone(h.loadLegacyFixture('legacy-built-project.json')), { workflowStatus: 'pending' });
  assert.equal(requestContract.hasAxes(partial), true);
  const partialView = adapter.adapt(partial);
  assert.equal(partialView.axes, null);
  assert.equal(partialView.readOnly, true);
  assert.equal(partialView.transitionsAllowed, false);
  assert.equal(partialView.legacy.interpretation, 'unknown');
  assert.ok(partialView.legacy.warnings.some((w) => w.code === 'INVALID_STATUS_AXES'));
});
