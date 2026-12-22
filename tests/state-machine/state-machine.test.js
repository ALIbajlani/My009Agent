'use strict';

/**
 * PHASE 01B STEP A (section 12 A): isolated state machine tests.
 * Pure calculations only: synthetic records, fixed timestamps, no filesystem writes.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.js');

const machine = h.machine;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.keys(value).forEach((key) => deepFreeze(value[key]));
  }
  return value;
}

test('createRequestState: builds a canonical four-axis engineering record and a request.created event', () => {
  const res = h.createResult();
  assert.equal(res.ok, true);
  assert.equal(res.applied, true);
  assert.equal(res.persisted, false);
  assert.equal(res.valid, true);
  assert.deepEqual(res.transitions, []);
  assert.equal(res.rowVersion, 0);
  assert.equal(res.previous, null);

  const record = res.record;
  assert.equal(record.id, 'req-sm-001');
  assert.equal(record.workflowProfile, 'engineering');
  assert.equal(record.workflowStatus, 'pending');
  assert.equal(record.executionStatus, 'not_started');
  assert.equal(record.reviewStatus, 'not_reviewed');
  assert.equal(record.integrationStatus, 'not_integrated');
  assert.equal(record.rowVersion, 0);
  assert.equal(record.status, 'pending');
  assert.equal(record.createdAt, h.T0);
  assert.equal(record.updatedAt, h.T0);

  assert.equal(res.events.length, 1);
  const event = res.events[0];
  assert.equal(event.type, 'request.created');
  assert.equal(event.eventId, 'evt-req-sm-001-0-create');
  assert.equal(event.requestId, 'req-sm-001');
  assert.equal(event.source, 'server');
  assert.equal(event.sequence, 0);
  assert.equal(event.timestamp, h.T0);
  assert.equal(event.data.kind, 'project');
  assert.equal(event.data.workflowProfile, 'engineering');
  assert.equal(event.data.status, 'pending');
  assert.equal(h.eventsContract.validateEvent(event).valid, true);
});

test('createRequestState: classification errors are structured and never throw', () => {
  const downgrade = h.createResult({ workflowProfile: 'documentation' });
  h.assertFailureShape(downgrade, 'VALIDATION_FAILED', 'PROFILE', 'create downgraded project');

  const badId = h.createResult({ id: 'project-1' });
  h.assertFailureShape(badId, 'VALIDATION_FAILED', null, 'create bad id');

  const unknownKind = h.createResult({ kind: 'unknown-kind' });
  h.assertFailureShape(unknownKind, 'VALIDATION_FAILED', null, 'create unknown kind');

  const badMeta = machine.createRequestState(h.requestInput(), { timestamp: 'yesterday', source: 'cli' });
  h.assertFailureShape(badMeta, 'VALIDATION_FAILED', null, 'create bad timestamp');
});

test('valid engineering lifecycle: create -> plan -> approve -> execute -> build -> review -> finish', () => {
  let record = h.createRecord();

  const planRes = h.mustTransition(record, 'submit_plan', { plan: { contentHash: h.HASH_A } });
  assert.deepEqual(planRes.transitions, [
    { axis: 'workflow', from: 'pending', to: 'planning' },
    { axis: 'workflow', from: 'planning', to: 'awaiting_approval' }
  ]);
  assert.equal(planRes.record.workflowStatus, 'awaiting_approval');
  assert.deepEqual(planRes.record.plan, {
    version: 1, status: 'awaiting_approval', contentHash: h.HASH_A, currentHash: h.HASH_A
  });
  assert.equal(planRes.record.status, 'awaiting_approval');
  h.assertEventsValid(planRes.events);
  assert.equal(planRes.events.length, 2);
  assert.deepEqual(planRes.events.map((e) => e.eventId), ['evt-req-sm-001-1-0', 'evt-req-sm-001-1-1']);
  assert.deepEqual(planRes.events.map((e) => e.sequence), [1, 2]);
  assert.equal(planRes.events[0].data.action, 'submit_plan');
  assert.equal(planRes.events[0].data.reason, 'submit_plan');
  assert.equal(planRes.events[0].data.actor, 'cli-test');
  record = planRes.record;

  const approveRes = h.mustTransition(record, 'approve', { decidedAt: h.T1, plan: { contentHash: h.HASH_A } });
  assert.deepEqual(approveRes.transitions, [{ axis: 'workflow', from: 'awaiting_approval', to: 'approved' }]);
  assert.equal(approveRes.record.workflowStatus, 'approved');
  assert.equal(approveRes.record.decidedAt, h.T1);
  assert.equal(approveRes.record.plan.status, 'approved');
  assert.equal(approveRes.record.plan.contentHash, h.HASH_A);
  record = approveRes.record;

  const startRes = h.mustTransition(record, 'start_execution', {
    executionId: h.EXEC_A, planCurrentHash: h.HASH_A, patch: { branch: 'agent/' + record.id, baseBranch: 'main' }
  });
  assert.deepEqual(startRes.transitions, [
    { axis: 'execution', from: 'not_started', to: 'queued' },
    { axis: 'execution', from: 'queued', to: 'running' }
  ]);
  assert.equal(startRes.record.executionStatus, 'running');
  assert.equal(startRes.record.status, 'running');
  assert.equal(startRes.record.branch, 'agent/' + record.id);
  assert.equal(startRes.record.baseBranch, 'main');
  assert.ok(startRes.events.every((e) => e.executionId === h.EXEC_A));
  record = startRes.record;

  const buildRes = h.mustTransition(record, 'complete_build', {
    executionId: h.EXEC_A, artifact: h.artifactFor(record), planCurrentHash: h.HASH_A
  });
  assert.deepEqual(buildRes.transitions, [
    { axis: 'execution', from: 'running', to: 'validating' },
    { axis: 'execution', from: 'validating', to: 'built' }
  ]);
  assert.equal(buildRes.record.executionStatus, 'built');
  assert.equal(buildRes.record.status, 'built');
  assert.deepEqual(buildRes.record.artifact, h.artifactFor(record));
  record = buildRes.record;

  const reviewRes = h.mustTransition(record, 'review', { review: h.reviewInput('OK'), planCurrentHash: h.HASH_A });
  assert.deepEqual(reviewRes.transitions, [
    { axis: 'review', from: 'not_reviewed', to: 'reviewing' },
    { axis: 'review', from: 'reviewing', to: 'passed' }
  ]);
  assert.equal(reviewRes.record.reviewStatus, 'passed');
  assert.equal(reviewRes.record.verdict, 'OK');
  assert.equal(reviewRes.record.status, 'reviewed');
  assert.equal(reviewRes.record.review.reviewedIdentity.sha, h.TREE_A);
  assert.equal(reviewRes.record.review.reviewedArtifactId, 'tree:' + h.TREE_A);
  record = reviewRes.record;

  const finishRes = h.mustTransition(record, 'finish', {
    planCurrentHash: h.HASH_A, patch: { result: 'synthetic fixture completion summary' }
  });
  assert.deepEqual(finishRes.transitions, [
    { axis: 'integration', from: 'not_integrated', to: 'committed' },
    { axis: 'workflow', from: 'approved', to: 'completed' }
  ]);
  assert.equal(finishRes.record.workflowStatus, 'completed');
  assert.equal(finishRes.record.integrationStatus, 'committed');
  assert.equal(finishRes.record.status, 'done');
  assert.equal(finishRes.record.rowVersion, 6);
  h.assertEventsValid(finishRes.events);

  // Every axis edge is recorded in order across the whole lifecycle.
  const final = finishRes.record;
  assert.equal(machine.isTerminal(final, 'workflow'), true);
  assert.equal(machine.isTerminal(final, 'execution'), false);
  assert.equal(machine.isTerminal(final, 'review'), false);
  assert.equal(machine.isTerminal(final, 'integration'), false);
  assert.deepEqual(machine.isTerminal(final), { workflow: true, execution: false, review: false, integration: false });
});

test('review verdicts: BLOCKER blocks completion, NONE is an invalid review error', () => {
  let record = h.createRecord();
  record = h.approved(h.planned(record));
  record = h.started(record);
  record = h.builtRecord(record);

  const blocked = h.mustTransition(record, 'review', { review: h.reviewInput('BLOCKER'), planCurrentHash: h.HASH_A });
  assert.equal(blocked.record.reviewStatus, 'blocked');
  assert.equal(blocked.record.verdict, 'BLOCKER');
  assert.equal(blocked.record.status, 'reviewed');
  h.mustFail(blocked.record, 'finish', { planCurrentHash: h.HASH_A }, 'REVIEW_BLOCKED');

  const unverified = h.mustTransition(record, 'review', { review: h.reviewInput('NONE'), planCurrentHash: h.HASH_A });
  assert.equal(unverified.record.reviewStatus, 'error');
  assert.equal(unverified.record.verdict, 'NONE');
  assert.equal(unverified.record.review.error, h.reviewInput('NONE').error);
  assert.equal(unverified.record.status, 'reviewed');
  h.mustFail(unverified.record, 'finish', { planCurrentHash: h.HASH_A }, 'REVIEW_INVALID');

  // Verdict NONE without an error description is rejected by the review input contract.
  const missingError = { verdict: 'NONE', format: 'legacy_first_line' };
  h.mustFail(record, 'review', { review: missingError, planCurrentHash: h.HASH_A }, 'REVIEW_INVALID');

  // Review output bound to a different artifact identity violates CS-05/CS-08.
  const mismatch = h.reviewInput('OK', {
    reviewedIdentity: { kind: 'tree', sha: h.TREE_B }, reviewedTree: h.TREE_B
  });
  h.mustFail(record, 'review', { review: mismatch, planCurrentHash: h.HASH_A }, 'REVIEW_INVALID', 'CS-05');

  // A second review while blocked is allowed only as a fresh review attempt.
  const reReview = h.mustTransition(blocked.record, 'review', { review: h.reviewInput('OK'), planCurrentHash: h.HASH_A });
  assert.equal(reReview.record.reviewStatus, 'passed');
  assert.equal(reReview.record.verdict, 'OK');
  const done = h.finishedRecord(reReview.record);
  assert.equal(done.workflowStatus, 'completed');
});

test('invalid transitions are rejected with structured errors and leave the original record unchanged', () => {
  const pending = h.createRecord();
  const snapshot = JSON.parse(JSON.stringify(pending));

  h.mustFail(pending, 'approve', { decidedAt: h.T1, plan: { contentHash: h.HASH_A } }, 'INVALID_TRANSITION');
  h.mustFail(pending, 'start_execution', { executionId: h.EXEC_A }, 'INVALID_TRANSITION');
  h.mustFail(pending, 'review', { review: h.reviewInput('OK') }, 'INVALID_TRANSITION');
  h.mustFail(pending, 'finish', { planCurrentHash: h.HASH_A }, 'INVALID_TRANSITION');
  h.mustFail(pending, 'complete', {}, 'PROFILE_FORBIDDEN');
  h.mustFail(pending, 'no_such_action', {}, 'VALIDATION_FAILED');
  h.mustFail(pending, 'pause', {}, 'INVALID_TRANSITION');

  assert.deepEqual(pending, snapshot, 'rejected transitions must not mutate the input record');

  const planned = h.planned(pending);
  h.mustFail(planned, 'complete_build', { artifact: h.artifactFor(planned) }, 'INVALID_TRANSITION');
  h.mustFail(planned, 'start_execution', { executionId: h.EXEC_A }, 'INVALID_TRANSITION');
});

test('terminal states: completed and cancelled workflows have no outbound transitions', () => {
  const completed = h.completedEngineeringRecord();
  h.mustFail(completed, 'approve', { decidedAt: h.T1 }, 'INVALID_TRANSITION');
  h.mustFail(completed, 'cancel', {}, 'INVALID_TRANSITION');
  h.mustFail(completed, 'reject', { decidedAt: h.T1 }, 'INVALID_TRANSITION');
  h.mustFail(completed, 'start_planning', {}, 'INVALID_TRANSITION');
  assert.deepEqual(machine.getAllowedTransitions(completed).workflow, []);

  const cancelled = h.applyAction(h.createRecord(), 'cancel');
  assert.equal(cancelled.workflowStatus, 'cancelled');
  assert.equal(cancelled.status, 'cancelled');
  h.mustFail(cancelled, 'complete', {}, 'INVALID_TRANSITION');
  h.mustFail(cancelled, 'cancel', {}, 'INVALID_TRANSITION');
  assert.equal(machine.isTerminal(cancelled, 'workflow'), true);
  assert.deepEqual(machine.getAllowedTransitions(cancelled).workflow, []);

  // Cancelled execution is terminal on the execution axis.
  let running = h.started(h.approved(h.planned(h.createRecord())));
  const execCancelled = h.applyAction(running, 'cancel_execution');
  assert.equal(execCancelled.executionStatus, 'cancelled');
  assert.equal(execCancelled.workflowStatus, 'approved');
  assert.equal(machine.isTerminal(execCancelled, 'execution'), true);
  h.mustFail(execCancelled, 'cancel_execution', {}, 'INVALID_TRANSITION');
});

test('rejection and replanning: rejected plans cannot be approved or executed; replanning needs a new plan version', () => {
  let record = h.planned(h.createRecord());
  const rejectedRes = h.mustTransition(record, 'reject', { decidedAt: h.T1 });
  assert.deepEqual(rejectedRes.transitions, [{ axis: 'workflow', from: 'awaiting_approval', to: 'rejected' }]);
  assert.equal(rejectedRes.record.workflowStatus, 'rejected');
  assert.equal(rejectedRes.record.plan.status, 'rejected');
  assert.equal(rejectedRes.record.decidedAt, h.T1);
  record = rejectedRes.record;

  h.mustFail(record, 'approve', { decidedAt: h.T2, plan: { contentHash: h.HASH_A } }, 'INVALID_TRANSITION');
  h.mustFail(record, 'start_execution', { executionId: h.EXEC_A, planCurrentHash: h.HASH_A }, 'INVALID_TRANSITION');
  h.mustFail(record, 'start_planning', {}, 'VALIDATION_FAILED');
  h.mustFail(record, 'replan', {}, 'VALIDATION_FAILED');
  h.mustFail(record, 'submit_plan', { plan: { contentHash: h.HASH_B } }, 'VALIDATION_FAILED');

  const replanned = h.mustTransition(record, 'replan', { newPlanVersion: true });
  assert.deepEqual(replanned.transitions, [{ axis: 'workflow', from: 'rejected', to: 'planning' }]);
  assert.equal(replanned.record.workflowStatus, 'planning');
  assert.equal(replanned.record.plan.status, 'superseded');
  record = replanned.record;

  const resubmitted = h.mustTransition(record, 'submit_plan', {
    newPlanVersion: true, plan: { contentHash: h.HASH_B }
  });
  assert.equal(resubmitted.record.workflowStatus, 'awaiting_approval');
  assert.deepEqual(resubmitted.record.plan, {
    version: 2, status: 'awaiting_approval', contentHash: h.HASH_B, currentHash: h.HASH_B
  });
  const approved = h.mustTransition(resubmitted.record, 'approve', {
    decidedAt: h.T2, plan: { contentHash: h.HASH_B }
  });
  assert.equal(approved.record.workflowStatus, 'approved');
  assert.equal(approved.record.plan.version, 2);
  assert.equal(approved.record.plan.status, 'approved');
});

test('review blocker and rework: blocked build cannot finish; a new execution attempt resets review and can pass', () => {
  let record = h.createRecord();
  record = h.approved(h.planned(record));
  record = h.started(record);
  record = h.builtRecord(record);
  record = h.reviewedRecord(record, 'BLOCKER');
  assert.equal(record.reviewStatus, 'blocked');
  h.mustFail(record, 'finish', { planCurrentHash: h.HASH_A }, 'REVIEW_BLOCKED');

  // mark_rework from an approved workflow with an active built execution violates CS-02.
  h.mustFail(record, 'mark_rework', {}, 'VALIDATION_FAILED', 'CS-02');

  // A new execution attempt from built requires a new executionId and resets review.
  h.mustFail(record, 'start_execution', { executionId: h.EXEC_A, planCurrentHash: h.HASH_A }, 'VALIDATION_FAILED');
  const retry = h.mustTransition(record, 'start_execution', {
    executionId: h.EXEC_B, planCurrentHash: h.HASH_A, patch: { branch: 'agent/' + record.id + '-2', baseBranch: 'main' }
  });
  assert.deepEqual(retry.transitions, [
    { axis: 'review', from: 'blocked', to: 'not_reviewed' },
    { axis: 'execution', from: 'built', to: 'queued' },
    { axis: 'execution', from: 'queued', to: 'running' }
  ]);
  assert.equal(retry.record.executionStatus, 'running');
  assert.equal(retry.record.reviewStatus, 'not_reviewed');
  record = retry.record;

  // New attempt builds a new artifact identity and review passes against it.
  const artifactB = h.artifactFor(record, {
    executionId: h.EXEC_B,
    branch: 'agent/' + record.id + '-2',
    identity: { kind: 'tree', sha: h.TREE_B },
    treeSha: h.TREE_B
  });
  record = h.applyAction(record, 'complete_build', { executionId: h.EXEC_B, artifact: artifactB });
  assert.equal(record.executionStatus, 'built');
  record = h.applyAction(record, 'review', {
    planCurrentHash: h.HASH_A,
    review: h.reviewInput('OK', { reviewedIdentity: { kind: 'tree', sha: h.TREE_B }, reviewedTree: h.TREE_B })
  });
  assert.equal(record.reviewStatus, 'passed');
  const done = h.finishedRecord(record);
  assert.equal(done.workflowStatus, 'completed');
});

test('rework workflow: failed execution can be marked for rework, accepted, or replanned', () => {
  let record = h.approved(h.planned(h.createRecord()));
  record = h.applyAction(record, 'fail', {
    executionId: h.EXEC_A, error: h.errorRecord(), planCurrentHash: h.HASH_A
  });
  assert.equal(record.executionStatus, 'failed');
  assert.equal(record.status, 'failed');
  assert.equal(record.error.code, 'WORKSPACE_ERROR');

  const rework = h.mustTransition(record, 'mark_rework');
  assert.deepEqual(rework.transitions, [{ axis: 'workflow', from: 'approved', to: 'rework' }]);
  assert.equal(rework.record.workflowStatus, 'rework');
  record = rework.record;

  const accepted = h.mustTransition(record, 'accept_rework', { planCurrentHash: h.HASH_A });
  assert.equal(accepted.record.workflowStatus, 'approved');
  const restarted = h.mustTransition(accepted.record, 'start_execution', {
    executionId: h.EXEC_B, planCurrentHash: h.HASH_A
  });
  assert.equal(restarted.record.executionStatus, 'running');

  // Rework with a started (failed) execution cannot supersede the plan: CS-03 requires
  // an approved plan version matching the current hash for any started execution.
  h.mustFail(rework.record, 'replan', { newPlanVersion: true }, 'VALIDATION_FAILED', 'CS-03');

  // Rework before execution started can replan with a new plan version.
  const notStarted = h.mustTransition(h.approved(h.planned(h.createRecord())), 'mark_rework');
  assert.equal(notStarted.record.workflowStatus, 'rework');
  assert.equal(notStarted.record.executionStatus, 'not_started');
  const replanned = h.mustTransition(notStarted.record, 'replan', { newPlanVersion: true });
  assert.equal(replanned.record.workflowStatus, 'planning');
  assert.equal(replanned.record.plan.status, 'superseded');
  const resubmitted = h.applyAction(replanned.record, 'submit_plan', {
    newPlanVersion: true, plan: { contentHash: h.HASH_B }
  });
  assert.equal(resubmitted.plan.version, 2);
  assert.equal(resubmitted.workflowStatus, 'awaiting_approval');
});

test('failure, timeout and budget exhaustion require an error contract and executionId evidence', () => {
  const approved = h.approved(h.planned(h.createRecord()));

  h.mustFail(approved, 'fail', { executionId: h.EXEC_A }, 'VALIDATION_FAILED');
  h.mustFail(approved, 'fail', { error: h.errorRecord() }, 'VALIDATION_FAILED');
  const failed = h.mustTransition(approved, 'fail', { executionId: h.EXEC_A, error: h.errorRecord() });
  assert.deepEqual(failed.transitions, [
    { axis: 'execution', from: 'not_started', to: 'queued' },
    { axis: 'execution', from: 'queued', to: 'running' },
    { axis: 'execution', from: 'running', to: 'failed' }
  ]);
  assert.equal(failed.record.executionStatus, 'failed');
  assert.equal(failed.record.error.phase, 'build');
  assert.ok(failed.events.every((e) => e.executionId === h.EXEC_A));

  const started = h.started(approved);
  h.mustFail(started, 'timeout', {}, 'VALIDATION_FAILED');
  h.mustFail(started, 'exhaust_budget', {}, 'VALIDATION_FAILED');
  const timedOut = h.mustTransition(started, 'timeout', {
    error: h.errorRecord({ code: 'TIMEOUT', phase: 'build', category: 'TIMEOUT' })
  });
  assert.equal(timedOut.record.executionStatus, 'timed_out');
  assert.equal(timedOut.record.status, 'failed');
  assert.equal(machine.isTerminal(timedOut.record, 'execution'), false);
  const budget = h.mustTransition(started, 'exhaust_budget', {
    error: h.errorRecord({ code: 'BUDGET_EXCEEDED', phase: 'build', category: 'CONTEXT' })
  });
  assert.equal(budget.record.executionStatus, 'budget_exceeded');

  // timeout / budget exhaustion are only legal from running.
  const queued = h.applyAction(approved, 'queue', { executionId: h.EXEC_A, planCurrentHash: h.HASH_A });
  assert.equal(queued.executionStatus, 'queued');
  h.mustFail(queued, 'timeout', { error: h.errorRecord() }, 'INVALID_TRANSITION');
  h.mustFail(queued, 'queue', { executionId: h.EXEC_A, planCurrentHash: h.HASH_A }, 'INVALID_TRANSITION');
  const queuedFailed = h.mustTransition(queued, 'fail', { executionId: h.EXEC_A, error: h.errorRecord() });
  assert.deepEqual(queuedFailed.transitions, [
    { axis: 'execution', from: 'queued', to: 'running' },
    { axis: 'execution', from: 'running', to: 'failed' }
  ]);
  assert.equal(queuedFailed.events[0].executionId, h.EXEC_A);
});

test('interrupted states: evidence is required and resume reuses the same executionId', () => {
  let record = h.started(h.approved(h.planned(h.createRecord())));
  h.mustFail(record, 'interrupt', {}, 'VALIDATION_FAILED');
  h.mustFail(record, 'interrupt', { interruptionEvidence: { reason: 'unknown_reason' } }, 'VALIDATION_FAILED');

  const interrupted = h.mustTransition(record, 'interrupt', {
    interruptionEvidence: { reason: 'worker_dead', detectedAt: h.T1, detail: 'worker process exited' }
  });
  assert.deepEqual(interrupted.transitions, [{ axis: 'execution', from: 'running', to: 'interrupted' }]);
  assert.equal(interrupted.record.executionStatus, 'interrupted');
  assert.equal(interrupted.record.interruptionEvidence.reason, 'worker_dead');
  record = interrupted.record;

  // Without artifact evidence the machine cannot know the interrupted executionId yet,
  // so a caller-supplied executionId is accepted (documented limitation: pre-build
  // executions have no persisted executionId field in the request schema).
  const interruptedNoArtifact = h.mustTransition(record, 'start_execution', {
    executionId: h.EXEC_B, planCurrentHash: h.HASH_A
  });
  assert.equal(interruptedNoArtifact.record.executionStatus, 'running');

  const resumed = h.mustTransition(record, 'start_execution', {
    executionId: h.EXEC_A, planCurrentHash: h.HASH_A
  });
  assert.deepEqual(resumed.transitions, [
    { axis: 'execution', from: 'interrupted', to: 'queued' },
    { axis: 'execution', from: 'queued', to: 'running' }
  ]);
  assert.equal(resumed.record.executionStatus, 'running');
  assert.ok(resumed.events.every((e) => e.executionId === h.EXEC_A));

  // Paused executions can also be interrupted (CS-16 / CS-17).
  const paused = h.applyAction(resumed.record, 'pause', { planCurrentHash: h.HASH_A });
  assert.equal(paused.executionStatus, 'paused');
  const pausedInterrupted = h.mustTransition(paused, 'interrupt', {
    interruptionEvidence: { reason: 'lease_expired' }
  });
  assert.equal(pausedInterrupted.record.executionStatus, 'interrupted');

  // Paused resumes only through paused -> queued (CS-16).
  const resumedPaused = h.mustTransition(paused, 'start_execution', {
    executionId: h.EXEC_A, planCurrentHash: h.HASH_A
  });
  assert.deepEqual(resumedPaused.transitions, [
    { axis: 'execution', from: 'paused', to: 'queued' },
    { axis: 'execution', from: 'queued', to: 'running' }
  ]);

  // With artifact evidence present, resuming must reuse the recorded executionId.
  const base = h.started(h.approved(h.planned(h.createRecord())));
  const withArtifact = Object.assign({}, base, { artifact: h.artifactFor(base) });
  const interruptedWithArtifact = h.applyAction(withArtifact, 'interrupt', {
    interruptionEvidence: { reason: 'worker_dead', detectedAt: h.T1, detail: 'worker process exited' }
  });
  h.mustFail(interruptedWithArtifact, 'start_execution', {
    executionId: h.EXEC_B, planCurrentHash: h.HASH_A
  }, 'VALIDATION_FAILED');
  const resumedSame = h.mustTransition(interruptedWithArtifact, 'start_execution', {
    executionId: h.EXEC_A, planCurrentHash: h.HASH_A
  });
  assert.equal(resumedSame.record.executionStatus, 'running');
  assert.ok(resumedSame.events.every((e) => e.executionId === h.EXEC_A));
});

test('waiting for user and cancellation: cancel cancels the active execution before the workflow (CS-15)', () => {
  let record = h.started(h.approved(h.planned(h.createRecord())));
  const waiting = h.mustTransition(record, 'wait_for_user', { planCurrentHash: h.HASH_A });
  assert.equal(waiting.record.executionStatus, 'waiting_for_user');
  const resumed = h.mustTransition(waiting.record, 'start_execution', {
    executionId: h.EXEC_A, planCurrentHash: h.HASH_A
  });
  assert.equal(resumed.record.executionStatus, 'running');

  const cancelled = h.mustTransition(resumed.record, 'cancel');
  assert.deepEqual(cancelled.transitions, [
    { axis: 'execution', from: 'running', to: 'cancelled' },
    { axis: 'workflow', from: 'approved', to: 'cancelled' }
  ]);
  assert.equal(cancelled.record.workflowStatus, 'cancelled');
  assert.equal(cancelled.record.executionStatus, 'cancelled');
  assert.equal(cancelled.record.status, 'cancelled');
  h.assertEventsValid(cancelled.events);

  // Cancelling a pending request only moves the workflow axis.
  const pendingCancel = h.mustTransition(h.createRecord(), 'cancel');
  assert.deepEqual(pendingCancel.transitions, [{ axis: 'workflow', from: 'pending', to: 'cancelled' }]);
  assert.equal(pendingCancel.record.executionStatus, 'not_started');
});

test('required evidence: approvals, plan hashes, artifacts, integration evidence and completion', () => {
  const pending = h.createRecord();
  h.mustFail(pending, 'submit_plan', {}, 'VALIDATION_FAILED');
  h.mustFail(pending, 'submit_plan', { plan: { contentHash: 'not-a-hash' } }, 'VALIDATION_FAILED');

  let record = h.planned(pending);
  h.mustFail(record, 'approve', { plan: { contentHash: h.HASH_A } }, 'ACK_PLAN_REQUIRED');
  h.mustFail(record, 'approve', { decidedAt: h.T1, plan: { contentHash: h.HASH_B } }, 'PLAN_HASH_MISMATCH');
  h.mustFail(record, 'approve', {
    decidedAt: h.T1, plan: { contentHash: h.HASH_A, currentHash: h.HASH_B }
  }, 'PLAN_HASH_MISMATCH');

  // Approval without explicit plan evidence reuses the stored submitted plan version.
  record = h.applyAction(record, 'approve', { decidedAt: h.T1 });
  assert.equal(record.plan.status, 'approved');

  // Plan file changed after approval -> current hash mismatch blocks execution.
  const drifted = JSON.parse(JSON.stringify(record));
  drifted.plan.currentHash = h.HASH_B;
  h.mustFail(drifted, 'start_execution', { executionId: h.EXEC_A, planCurrentHash: h.HASH_B }, 'PLAN_HASH_MISMATCH');

  // Rejected or superseded plan versions cannot execute (CS-13).
  const rejectedPlan = JSON.parse(JSON.stringify(record));
  rejectedPlan.plan.status = 'rejected';
  h.mustFail(rejectedPlan, 'start_execution', { executionId: h.EXEC_A, planCurrentHash: h.HASH_A }, 'REJECTED_PLAN_EXECUTION');

  record = h.started(record);
  h.mustFail(record, 'complete_build', { artifact: { exec: 'bad' } }, 'ARTIFACT_EVIDENCE_MISSING');
  h.mustFail(record, 'complete_build', { artifact: h.artifactFor(record, { baseCommit: 'xyz' }) }, 'ARTIFACT_EVIDENCE_MISSING');
  h.mustFail(record, 'complete_build', { executionId: h.EXEC_B, artifact: h.artifactFor(record) }, 'VALIDATION_FAILED');
  record = h.builtRecord(record);
  record = h.reviewedRecord(record, 'OK');

  // Integration: commit -> ready_to_merge -> merge requires evidence (CS-11).
  const committed = h.mustTransition(record, 'commit_integration', { planCurrentHash: h.HASH_A });
  assert.equal(committed.record.integrationStatus, 'committed');
  const ready = h.mustTransition(committed.record, 'ready_to_merge', { planCurrentHash: h.HASH_A });
  assert.equal(ready.record.integrationStatus, 'ready_to_merge');
  h.mustFail(ready.record, 'merge', { planCurrentHash: h.HASH_A }, 'INTEGRATION_EVIDENCE_REQUIRED');
  const merged = h.mustTransition(ready.record, 'merge', {
    planCurrentHash: h.HASH_A, integrationEvidence: h.integrationEvidence()
  });
  assert.equal(merged.record.integrationStatus, 'merged');
  assert.equal(merged.record.integrationEvidence.method, 'manual_merge');
  assert.equal(machine.isTerminal(merged.record, 'integration'), true);
  const completed = h.mustTransition(merged.record, 'complete', { planCurrentHash: h.HASH_A, patch: { result: 'merged and closed' } });
  assert.equal(completed.record.workflowStatus, 'completed');
  assert.equal(completed.record.integrationStatus, 'merged');
});

test('non-engineering profiles: fast path completion requires a recorded deliverable and forbids execution axes', () => {
  const skill = h.createSkillRecord();
  assert.equal(skill.workflowProfile, 'documentation');
  assert.equal(skill.executionStatus, 'not_applicable');
  assert.equal(skill.reviewStatus, 'not_applicable');
  assert.equal(skill.integrationStatus, 'not_applicable');

  h.mustFail(skill, 'complete', {}, 'VALIDATION_FAILED', 'CS-12');
  h.mustFail(skill, 'start_execution', { executionId: h.EXEC_A }, 'PROFILE_FORBIDDEN');
  h.mustFail(skill, 'review', { review: h.reviewInput('OK') }, 'PROFILE_FORBIDDEN');

  const completed = h.mustTransition(skill, 'complete', { patch: { result: 'documented answer' } });
  assert.equal(completed.record.workflowStatus, 'completed');
  assert.equal(completed.record.status, 'done');
  assert.equal(completed.record.executionStatus, 'not_applicable');
  assert.equal(machine.isTerminal(completed.record, 'workflow'), true);

  // Non-engineering requests can be rejected directly from pending and then replanned.
  let rejected = h.applyAction(skill, 'reject', { decidedAt: h.T1 });
  assert.equal(rejected.workflowStatus, 'rejected');
  rejected = h.applyAction(rejected, 'replan', { newPlanVersion: true });
  assert.equal(rejected.workflowStatus, 'planning');
  const awaiting = h.applyAction(rejected, 'submit_plan', { newPlanVersion: true, plan: { contentHash: h.HASH_A } });
  assert.equal(awaiting.workflowStatus, 'awaiting_approval');
  const approved = h.applyAction(awaiting, 'approve', { decidedAt: h.T2 });
  assert.equal(approved.workflowStatus, 'approved');
  const done = h.applyAction(approved, 'complete', { patch: { result: 'final answer' } });
  assert.equal(done.workflowStatus, 'completed');
});

test('raw axis transitions: unlisted edges, invalid targets and imported-only values are rejected', () => {
  const skill = h.createSkillRecord();
  const rawOk = machine.transition(skill, {
    axis: 'workflow', to: 'rejected', timestamp: h.T1, source: 'cli'
  });
  assert.equal(rawOk.ok, true, machine.explainTransitionFailure(rawOk));
  assert.equal(rawOk.record.workflowStatus, 'rejected');
  assert.equal(rawOk.events[0].data.action, 'workflow:rejected');

  const project = h.createRecord();
  const forbidden = machine.transition(project, { axis: 'workflow', to: 'rejected', timestamp: h.T1, source: 'cli' });
  h.assertFailureShape(forbidden, 'PROFILE_FORBIDDEN', null, 'engineering pending -> rejected');

  h.assertFailureShape(machine.transition(project, {
    axis: 'workflow', to: 'approved', timestamp: h.T1, source: 'cli'
  }), 'INVALID_TRANSITION', null, 'unlisted edge');

  h.assertFailureShape(machine.transition(project, {
    axis: 'workflow', to: 'bogus', timestamp: h.T1, source: 'cli'
  }), 'VALIDATION_FAILED', null, 'unknown target value');

  const approved = h.approved(h.planned(project));
  h.assertFailureShape(machine.transition(approved, {
    axis: 'workflow', to: 'legacy_completed', timestamp: h.T1, source: 'cli'
  }), 'INVALID_TRANSITION', null, 'imported-only target');

  h.assertFailureShape(machine.transition(approved, {
    axis: 'execution', to: 'running', timestamp: h.T1, source: 'cli'
  }), 'INVALID_TRANSITION', null, 'execution not_started -> running');

  // Raw axis transitions never bypass evidence rules enforced by consistency checks.
  h.assertFailureShape(machine.transition(approved, {
    axis: 'integration', to: 'merged', timestamp: h.T1, source: 'cli'
  }), 'INVALID_TRANSITION', null, 'integration not_integrated -> merged');
});

test('read-only legacy records cannot transition through the state machine (CS-14)', () => {
  const fixture = h.loadLegacyFixture('legacy-pending-project.json');
  const snapshot = JSON.parse(JSON.stringify(fixture));
  const res = machine.transition(fixture, h.transitionRequest('approve', { decidedAt: h.T1 }));
  h.assertFailureShape(res, 'LEGACY_RECORD_READ_ONLY', 'CS-14', 'legacy record transition');
  assert.deepEqual(fixture, snapshot);

  const imported = {
    id: 'req-imported-001', kind: 'project', workflowProfile: 'engineering',
    workflowStatus: 'legacy_completed', executionStatus: 'built', reviewStatus: 'passed', integrationStatus: 'unknown_legacy',
    readOnly: true, transitionsAllowed: false, rowVersion: 0, createdAt: h.T0, updatedAt: h.T0, result: 'historical'
  };
  const importedRes = machine.transition(imported, h.transitionRequest('cancel'));
  h.assertFailureShape(importedRes, 'LEGACY_RECORD_READ_ONLY', 'CS-14', 'imported record transition');

  // Unknown legacy status fixtures are uninterpretable and therefore read-only.
  const unknown = h.loadLegacyFixture('legacy-unknown-status.json');
  const unknownRes = machine.transition(unknown, h.transitionRequest('complete', { patch: { result: 'x' } }));
  h.assertFailureShape(unknownRes, 'LEGACY_RECORD_READ_ONLY', 'CS-14', 'unknown legacy status');
});

test('compare-and-set: stale expectedRowVersion or expected status returns CONCURRENCY_CONFLICT', () => {
  const record = h.planned(h.createRecord()); // rowVersion 1, awaiting_approval
  h.mustFail(record, 'approve', {
    decidedAt: h.T1, plan: { contentHash: h.HASH_A }, expectedRowVersion: 0
  }, 'CONCURRENCY_CONFLICT', 'CS-20');
  h.mustFail(record, 'approve', {
    decidedAt: h.T1, plan: { contentHash: h.HASH_A }, expected: { rowVersion: 5 }
  }, 'CONCURRENCY_CONFLICT', 'CS-20');
  h.mustFail(record, 'approve', {
    decidedAt: h.T1, plan: { contentHash: h.HASH_A }, expected: { status: 'pending' }
  }, 'CONCURRENCY_CONFLICT');
  h.mustFail(record, 'approve', {
    decidedAt: h.T1, plan: { contentHash: h.HASH_A }, expected: { workflowStatus: 'pending' }
  }, 'CONCURRENCY_CONFLICT');

  const ok = machine.transition(record, h.transitionRequest('approve', {
    decidedAt: h.T1, plan: { contentHash: h.HASH_A },
    expectedRowVersion: 1, expected: { rowVersion: 1, status: 'awaiting_approval', workflowStatus: 'awaiting_approval' }
  }));
  assert.equal(ok.ok, true, machine.explainTransitionFailure(ok));
  assert.equal(ok.record.rowVersion, 2);
});

test('metadata validation: timestamp, source, action/axis and reserved patch fields are validated', () => {
  const record = h.createRecord();
  const base = { action: 'start_planning', timestamp: h.T1, source: 'cli' };

  h.assertFailureShape(machine.transition(record, Object.assign({}, base, { timestamp: undefined })), 'VALIDATION_FAILED', null, 'missing timestamp');
  h.assertFailureShape(machine.transition(record, Object.assign({}, base, { source: 'nobody' })), 'VALIDATION_FAILED', null, 'bad source');
  h.assertFailureShape(machine.transition(record, { timestamp: h.T1, source: 'cli' }), 'VALIDATION_FAILED', null, 'no action/axis');
  h.assertFailureShape(machine.transition(record, Object.assign({}, base, { patch: { status: 'approved' } })), 'VALIDATION_FAILED', null, 'reserved patch status');
  h.assertFailureShape(machine.transition(record, Object.assign({}, base, { patch: { workflowStatus: 'approved' } })), 'VALIDATION_FAILED', null, 'reserved patch workflowStatus');
  h.assertFailureShape(machine.transition(record, Object.assign({}, base, { patch: { rowVersion: 99 } })), 'VALIDATION_FAILED', null, 'reserved patch rowVersion');
  h.assertFailureShape(machine.transition(record, Object.assign({}, base, { requestId: 'req-other-001' })), 'VALIDATION_FAILED', null, 'requestId mismatch');
  h.assertFailureShape(machine.transition(record, Object.assign({}, base, { eventId: 'bad-id' })), 'VALIDATION_FAILED', null, 'bad eventId');
});

test('operations: validateTransition, canTransition, getAllowedTransitions and explainTransitionFailure', () => {
  const pending = h.createRecord();
  const planned = h.planned(pending);

  const valid = machine.validateTransition(pending, h.transitionRequest('submit_plan', { plan: { contentHash: h.HASH_A } }));
  assert.equal(valid.valid, true);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.errors, []);
  assert.equal(valid.result.ok, true);

  const invalid = machine.validateTransition(pending, h.transitionRequest('approve', { decidedAt: h.T1 }));
  assert.equal(invalid.valid, false);
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.length > 0);
  assert.equal(invalid.error.code, 'INVALID_TRANSITION');
  assert.match(invalid.explanation, /INVALID_TRANSITION/);
  assert.equal(machine.canTransition(pending, h.transitionRequest('submit_plan', { plan: { contentHash: h.HASH_A } })), true);
  assert.equal(machine.canTransition(pending, h.transitionRequest('approve', { decidedAt: h.T1 })), false);

  assert.deepEqual(machine.getAllowedTransitions(pending).workflow, ['planning', 'cancelled']);
  assert.deepEqual(machine.getAllowedTransitions(pending).execution, ['queued', 'cancelled']);
  assert.deepEqual(machine.getAllowedTransitions(h.createSkillRecord()).workflow, ['planning', 'completed', 'rejected', 'cancelled']);
  assert.deepEqual(machine.getAllowedTransitions(h.createSkillRecord()).execution, []);
  assert.deepEqual(machine.getAllowedTransitions(planned).workflow, ['approved', 'rejected', 'planning', 'cancelled']);

  // Legacy records are interpreted through the adapter (read-only view, same reachable targets).
  const legacyBuilt = h.loadLegacyFixture('legacy-built-project.json');
  assert.deepEqual(machine.getAllowedTransitions(legacyBuilt).execution, ['queued', 'cancelled']);
  assert.deepEqual(machine.getAllowedTransitions(h.loadLegacyFixture('legacy-done-project.json')).workflow, []);
  assert.deepEqual(machine.getAllowedTransitions(h.loadLegacyFixture('legacy-unknown-status.json')),
    { workflow: [], execution: [], review: [], integration: [] });

  const failureText = machine.explainTransitionFailure(invalid);
  assert.match(failureText, /^INVALID_TRANSITION: /);
  assert.ok(machine.explainTransitionFailure('plain text') === 'plain text');
  assert.equal(machine.explainTransitionFailure(null), 'transition rejected');

  assert.equal(machine.profileOf(pending), 'engineering');
  assert.equal(machine.profileOf(h.createSkillRecord()), 'documentation');
  assert.equal(machine.profileOf({ kind: 'unknown' }), null);
});

test('delete guard: only non-active requests can be deleted; unknown legacy states stay read-only', () => {
  assert.equal(machine.checkDelete(h.createRecord()).allowed, true);
  assert.equal(machine.checkDelete(h.completedEngineeringRecord()).allowed, true);
  assert.equal(machine.checkDelete(h.applyAction(h.createRecord(), 'cancel')).allowed, true);
  assert.equal(machine.checkDelete(h.loadLegacyFixture('legacy-done-project.json')).allowed, true);

  const planned = h.planned(h.createRecord());
  const plannedGuard = machine.checkDelete(planned);
  assert.equal(plannedGuard.allowed, false);
  assert.equal(plannedGuard.code, 'INVALID_TRANSITION');

  const running = h.started(h.approved(planned));
  assert.equal(machine.checkDelete(running).allowed, false);
  assert.equal(machine.checkDelete(running).code, 'INVALID_TRANSITION');

  const unknownGuard = machine.checkDelete(h.loadLegacyFixture('legacy-unknown-status.json'));
  assert.equal(unknownGuard.allowed, false);
  assert.equal(unknownGuard.code, 'LEGACY_RECORD_READ_ONLY');
  assert.equal(machine.checkDelete(null).allowed, false);
});

test('input immutability and deterministic results: frozen inputs are never mutated and repeated runs match', () => {
  const record = deepFreeze(h.approved(h.planned(h.createRecord())));
  const snapshot = JSON.stringify(record);
  const request = deepFreeze(h.transitionRequest('start_execution', {
    executionId: h.EXEC_A, planCurrentHash: h.HASH_A, patch: { branch: 'agent/req-sm-001', baseBranch: 'main' }
  }));
  const requestSnapshot = JSON.stringify(request);

  const first = machine.transition(record, request);
  assert.equal(first.ok, true, machine.explainTransitionFailure(first));
  assert.equal(JSON.stringify(record), snapshot, 'original record must not be mutated');
  assert.equal(JSON.stringify(request), requestSnapshot, 'transition request must not be mutated');

  // Every transition event validates against the shared event contract and carries the metadata.
  h.assertEventsValid(first.events);
  first.events.forEach((event) => {
    assert.equal(event.requestId, 'req-sm-001');
    assert.equal(event.source, 'cli');
    assert.equal(event.data.actor, 'cli-test');
    assert.equal(event.data.action, 'start_execution');
    assert.equal(event.data.reason, 'start_execution');
    assert.equal(event.data.axis, 'execution');
    assert.equal(event.executionId, h.EXEC_A);
    assert.equal(event.timestamp, h.T1);
  });

  const second = machine.transition(record, request);
  assert.deepEqual(first, second, 'identical inputs must produce identical results');
  assert.equal(first.persisted, false, 'pure calculation never claims persistence');
  assert.equal(first.eventsPersisted, undefined);

  // A second call with a stale rowVersion fails deterministically.
  const stale = machine.transition(first.record, h.transitionRequest('pause', {
    planCurrentHash: h.HASH_A, expectedRowVersion: 0
  }));
  assert.equal(stale.ok, false);
  assert.equal(stale.error.code, 'CONCURRENCY_CONFLICT');
  const staleAgain = machine.transition(first.record, h.transitionRequest('pause', {
    planCurrentHash: h.HASH_A, expectedRowVersion: 0
  }));
  assert.deepEqual(stale, staleAgain);
});
