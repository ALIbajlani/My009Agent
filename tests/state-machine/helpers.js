'use strict';

/**
 * Shared helpers for the PHASE 01B isolated state machine tests.
 * Synthetic data only: no live request records, no private data.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const machine = require('../../.agent/core/state-machine/request-state-machine.js');
const adapter = require('../../.agent/core/state-machine/legacy-state-adapter.js');
const eventsContract = require('../../.agent/core/contracts/events.js');

const T0 = '2026-12-20T10:00:00.000Z';
const T1 = '2026-12-20T10:01:00.000Z';
const T2 = '2026-12-20T10:02:00.000Z';
const T3 = '2026-12-20T10:03:00.000Z';
const T4 = '2026-12-20T10:04:00.000Z';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const COMMIT_A = 'c'.repeat(40);
const TREE_A = 'd'.repeat(40);
const COMMIT_B = 'e'.repeat(40);
const TREE_B = 'f'.repeat(40);
const EXEC_A = 'exec-test-001';
const EXEC_B = 'exec-test-002';

function requestInput(overrides) {
  return Object.assign({
    id: 'req-sm-001',
    kind: 'project',
    name: 'State machine fixture project',
    folder: 'C:/tmp/state-machine-fixture/req-sm-001',
    text: 'Synthetic fixture request text for state machine tests',
    createdAt: T0,
    result: ''
  }, overrides || {});
}

function createResult(overrides) {
  return machine.createRequestState(requestInput(overrides), {
    timestamp: T0,
    source: 'server',
    actor: 'dashboard'
  });
}

function createRecord(overrides) {
  const res = createResult(overrides);
  assert.equal(res.ok, true, 'createRequestState failed: ' + machine.explainTransitionFailure(res));
  return res.record;
}

function skillInput(overrides) {
  return requestInput(Object.assign({
    id: 'req-sm-skill-001',
    kind: 'skill',
    name: 'fixture-skill',
    folder: '',
    text: 'Write a synthetic fixture skill'
  }, overrides || {}));
}

function createSkillRecord(overrides) {
  const res = machine.createRequestState(skillInput(overrides), { timestamp: T0, source: 'server', actor: 'dashboard' });
  assert.equal(res.ok, true, 'createRequestState (skill) failed: ' + machine.explainTransitionFailure(res));
  return res.record;
}

function transitionRequest(action, extra) {
  return Object.assign({ action: action, timestamp: T1, source: 'cli', actor: 'cli-test' }, extra || {});
}

function mustTransition(record, action, extra) {
  const res = machine.transition(record, transitionRequest(action, extra));
  assert.equal(res.ok, true, 'expected ' + action + ' to succeed: ' + machine.explainTransitionFailure(res));
  assert.equal(res.applied, true);
  assert.equal(res.valid, true);
  assert.equal(res.persisted, false, 'pure transition must not claim persistence');
  assert.equal(res.record.rowVersion, record.rowVersion + 1);
  return res;
}

function applyAction(record, action, extra) {
  return mustTransition(record, action, extra).record;
}

function mustFail(record, action, extra, expectedCode, expectedRule) {
  const res = machine.transition(record, transitionRequest(action, extra));
  assertFailureShape(res, expectedCode, expectedRule, action);
  return res;
}

function assertFailureShape(res, expectedCode, expectedRule, label) {
  assert.equal(res.ok, false, (label || 'transition') + ' should fail');
  assert.equal(res.applied, false);
  assert.equal(res.persisted, false);
  assert.equal(res.valid, false);
  assert.equal(res.record, null);
  assert.deepEqual(res.events, []);
  assert.ok(res.error && typeof res.error.code === 'string', 'structured error contract expected');
  if (expectedCode) {
    assert.equal(res.error.code, expectedCode, 'unexpected error code for ' + (label || '') + ': ' + machine.explainTransitionFailure(res));
  }
  if (expectedRule) {
    const matched = (res.problems || []).some((p) => p.rule === expectedRule) ||
      (res.violations || []).some((v) => v.rule === expectedRule) ||
      new RegExp(expectedRule).test(res.explanation || '');
    assert.equal(matched, true, 'expected rule ' + expectedRule + ' in: ' + machine.explainTransitionFailure(res));
  }
}

function planEvidence(hash) {
  return { plan: { contentHash: hash || HASH_A } };
}

function planned(record, hash) {
  return applyAction(record, 'submit_plan', { plan: { contentHash: hash || HASH_A } });
}

function approved(record, hash) {
  return applyAction(record, 'approve', {
    decidedAt: T1,
    plan: { contentHash: hash || HASH_A }
  });
}

function started(record, execId) {
  return applyAction(record, 'start_execution', {
    executionId: execId || EXEC_A,
    planCurrentHash: HASH_A,
    patch: { branch: 'agent/' + record.id, baseBranch: 'main' }
  });
}

function artifactFor(record, overrides) {
  return Object.assign({
    executionId: EXEC_A,
    strategy: 'serial',
    branch: 'agent/' + record.id,
    baseBranch: 'main',
    baseCommit: COMMIT_A,
    identity: { kind: 'tree', sha: TREE_A },
    treeSha: TREE_A
  }, overrides || {});
}

function builtRecord(record, overrides, execId) {
  return applyAction(record, 'complete_build', {
    executionId: execId || EXEC_A,
    artifact: artifactFor(record, overrides),
    planCurrentHash: HASH_A
  });
}

function reviewInput(verdict, overrides) {
  if (verdict === 'NONE') {
    return Object.assign({
      verdict: 'NONE',
      format: 'legacy_first_line',
      summary: 'unparseable reviewer output (synthetic fixture)',
      error: 'reviewer output could not be parsed (synthetic fixture)'
    }, overrides || {});
  }
  return Object.assign({
    verdict: verdict,
    format: 'legacy_first_line',
    summary: 'synthetic fixture review',
    reviewedIdentity: { kind: 'tree', sha: TREE_A },
    reviewedTree: TREE_A
  }, overrides || {});
}

function reviewedRecord(record, verdict, reviewOverrides, requestOverrides) {
  return applyAction(record, 'review', Object.assign({
    review: reviewInput(verdict, reviewOverrides),
    planCurrentHash: HASH_A
  }, requestOverrides || {}));
}

function finishedRecord(record, extra) {
  return applyAction(record, 'finish', Object.assign({
    planCurrentHash: HASH_A,
    patch: { result: 'synthetic fixture completion summary' }
  }, extra || {}));
}

function errorRecord(overrides) {
  return Object.assign({
    code: 'WORKSPACE_ERROR',
    message: 'synthetic fixture failure',
    phase: 'build',
    category: 'IMPLEMENTATION',
    recoverable: true,
    details: { fixture: true }
  }, overrides || {});
}

function integrationEvidence(overrides) {
  return Object.assign({
    method: 'manual_merge',
    commitSha: COMMIT_B,
    actor: 'fixture-user',
    confirmedAt: T1,
    note: 'merged manually in a synthetic fixture'
  }, overrides || {});
}

/** create -> submit_plan -> approve -> start_execution -> complete_build -> review -> finish */
function completedEngineeringRecord(overrides) {
  let record = createRecord(overrides);
  record = planned(record);
  record = approved(record);
  record = started(record);
  record = builtRecord(record);
  record = reviewedRecord(record, 'OK');
  record = finishedRecord(record);
  return record;
}

/** Fresh synthetic legacy fixture loaders (read-only copies). */
const LEGACY_FIXTURE_DIR = path.join(__dirname, '..', 'fixtures', 'legacy-requests');
const legacyManifest = JSON.parse(fs.readFileSync(path.join(LEGACY_FIXTURE_DIR, 'manifest.json'), 'utf8'));

function loadLegacyFixture(file) {
  return JSON.parse(fs.readFileSync(path.join(LEGACY_FIXTURE_DIR, file), 'utf8'));
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix || 'agent009-sm-'));
}

function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function assertEventsValid(events) {
  assert.ok(Array.isArray(events) && events.length > 0, 'events expected');
  events.forEach((event) => {
    assert.equal(event.type, 'request.status.changed');
    const check = eventsContract.validateEvent(event);
    assert.equal(check.valid, true, JSON.stringify(check.errors));
  });
}

module.exports = {
  T0, T1, T2, T3, T4,
  HASH_A, HASH_B, COMMIT_A, TREE_A, COMMIT_B, TREE_B, EXEC_A, EXEC_B,
  requestInput, createResult, createRecord, skillInput, createSkillRecord,
  transitionRequest, mustTransition, applyAction, mustFail, assertFailureShape,
  planEvidence, planned, approved, started, artifactFor, builtRecord,
  reviewInput, reviewedRecord, finishedRecord, errorRecord, integrationEvidence,
  completedEngineeringRecord,
  LEGACY_FIXTURE_DIR, legacyManifest, loadLegacyFixture,
  makeTempDir, removeDir, assertEventsValid,
  machine, adapter, eventsContract
};
