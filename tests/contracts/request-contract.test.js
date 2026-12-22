'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const contracts = require('../../.agent/core/contracts/index.js');
const request = require('../../.agent/core/contracts/request-contract.js');
const profiles = require('../../.agent/core/contracts/workflow-profiles.js');

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const HASH_1 = '1'.repeat(64);

function canonicalEngineering(overrides) {
  return Object.assign({
    id: 'req-test-eng-01',
    kind: 'project',
    workflowProfile: 'engineering',
    workflowStatus: 'pending',
    executionStatus: 'not_started',
    reviewStatus: 'not_reviewed',
    integrationStatus: 'not_integrated'
  }, overrides || {});
}

test('request contract: schema enums match STATE-MODEL-V2 value sets', () => {
  const schema = contracts.schemas.request;
  assert.deepEqual(schema.properties.kind.enum, ['project', 'update', 'hook', 'mode', 'skill', 'other']);
  assert.deepEqual(schema.properties.workflowProfile.enum, ['information', 'documentation', 'engineering']);
  assert.deepEqual(schema.properties.workflowStatus.enum, [
    'pending', 'planning', 'awaiting_approval', 'approved', 'rejected', 'rework', 'completed', 'cancelled', 'legacy_completed'
  ]);
  assert.deepEqual(schema.properties.executionStatus.enum, [
    'not_applicable', 'not_started', 'queued', 'running', 'validating', 'paused', 'interrupted',
    'waiting_for_user', 'built', 'failed', 'timed_out', 'budget_exceeded', 'cancelled'
  ]);
  assert.deepEqual(schema.properties.reviewStatus.enum, [
    'not_applicable', 'not_reviewed', 'reviewing', 'passed', 'blocked', 'error', 'stale'
  ]);
  assert.deepEqual(schema.properties.integrationStatus.enum, [
    'not_applicable', 'not_integrated', 'committed', 'ready_to_merge', 'merged', 'unknown_legacy'
  ]);
  assert.deepEqual(schema.properties.status.enum, request.LEGACY_STATUSES);
});

test('request contract: legacy record validates without axes; profile derives from kind', () => {
  const record = {
    id: 'req-test-skill-01',
    kind: 'skill',
    name: 'demo-skill',
    text: 'Synthetic test request',
    status: 'done',
    createdAt: '2026-01-01T00:00:00.000Z',
    result: 'done'
  };
  const res = request.validateRequest(record);
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  assert.equal(profiles.deriveProfile(record.kind), 'documentation');
  assert.equal(request.hasAxes(record), false);
});

test('request contract: explicit invalid workflowProfile is rejected (project cannot be downgraded)', () => {
  const record = {
    id: 'req-test-proj-01',
    kind: 'project',
    workflowProfile: 'documentation'
  };
  const res = request.validateRequest(record);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.path === '$.workflowProfile' && e.keyword === 'profile'));
});

test('request contract: canonical record requires all four axes', () => {
  const missing = canonicalEngineering();
  delete missing.reviewStatus;
  const res = request.validateRequest(missing, { mode: 'canonical' });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.path === '$.reviewStatus' && e.keyword === 'required'));
});

test('request contract: canonical valid engineering pending state passes schema + CS rules', () => {
  const res = request.validateRequest(canonicalEngineering(), { mode: 'canonical' });
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  assert.deepEqual(request.getAxes(canonicalEngineering()), {
    workflowStatus: 'pending',
    executionStatus: 'not_started',
    reviewStatus: 'not_reviewed',
    integrationStatus: 'not_integrated'
  });
});

test('request contract: forbidden profile/axis combination fails (CS-01)', () => {
  const doc = {
    id: 'req-test-doc-01',
    kind: 'skill',
    workflowProfile: 'documentation',
    workflowStatus: 'pending',
    executionStatus: 'built',
    reviewStatus: 'not_reviewed',
    integrationStatus: 'not_integrated'
  };
  const res = request.validateRequest(doc, { mode: 'canonical' });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.keyword === 'consistency' && e.message.includes('CS-01')));
});

test('request contract: canonical engineering requires non-not_applicable side axes', () => {
  const bad = canonicalEngineering({ executionStatus: 'not_applicable' });
  const res = request.validateRequest(bad, { mode: 'canonical' });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.keyword === 'consistency' && e.message.includes('CS-01')));
});

test('request contract: initial axes per profile match STATE-MODEL-V2 section 2.5', () => {
  assert.deepEqual(request.createInitialAxes('engineering'), {
    workflowStatus: 'pending', executionStatus: 'not_started', reviewStatus: 'not_reviewed', integrationStatus: 'not_integrated'
  });
  assert.deepEqual(request.createInitialAxes('documentation'), {
    workflowStatus: 'pending', executionStatus: 'not_applicable', reviewStatus: 'not_applicable', integrationStatus: 'not_applicable'
  });
  assert.deepEqual(request.createInitialAxes('information'), {
    workflowStatus: 'pending', executionStatus: 'not_applicable', reviewStatus: 'not_applicable', integrationStatus: 'not_applicable'
  });
});

test('request contract: legacy mode rejects canonical axes and unknown legacy status', () => {
  const res = request.validateRequest(canonicalEngineering(), { mode: 'legacy' });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.keyword === 'mode'));

  const unknownStatus = { id: 'req-test-unknown-01', kind: 'other', status: 'mystery' };
  const res2 = request.validateRequest(unknownStatus);
  assert.equal(res2.valid, false);
  assert.ok(res2.errors.some((e) => e.path === '$.status' && e.keyword === 'enum'));
});

test('request contract: canonical artifact + review evidence validate end-to-end', () => {
  const state = canonicalEngineering({
    workflowStatus: 'approved',
    executionStatus: 'built',
    reviewStatus: 'passed',
    integrationStatus: 'not_integrated',
    plan: { version: 1, status: 'approved', contentHash: HASH_1, currentHash: HASH_1 },
    artifact: {
      executionId: 'exec-test-01', strategy: 'serial', branch: 'agent/req-test-eng-01',
      baseBranch: 'master', baseCommit: SHA_B, identity: { kind: 'tree', sha: SHA_A }
    },
    review: { verdict: 'OK', summary: 'ok', issues: [], requirements: [], reviewedIdentity: { kind: 'tree', sha: SHA_A } },
    rowVersion: 4
  });
  const res = request.validateRequest(state, { mode: 'canonical' });
  assert.equal(res.valid, true, JSON.stringify(res.errors));
});
