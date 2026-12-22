'use strict';

/**
 * PHASE 01B STEP A (section 12 D): guarded persistence tests.
 *
 * Every test runs inside a temporary isolated directory (created with fs.mkdtempSync under the OS
 * temp dir and removed afterwards). No live runtime state is touched, no SQLite, no data migration.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const h = require('./helpers.js');

const writer = require('../../.agent/core/state-machine/guarded-request-writer.js');
const consistency = require('../../.agent/core/contracts/consistency-rules.js');
const requestContract = require('../../.agent/core/contracts/request-contract.js');
const eventsContract = h.eventsContract;

const writerPath = path.resolve(__dirname, '..', '..', '.agent', 'core', 'state-machine', 'guarded-request-writer.js');
const T5 = '2026-12-20T10:05:00.000Z';
const T6 = '2026-12-20T10:06:00.000Z';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

// The commit check of this repository reads every .js file as code for the target runtime, so
// the objects are merged here and not with the built-in call it refuses.
function merge() {
  const out = {};
  for (let i = 0; i < arguments.length; i++) {
    const source = arguments[i] || {};
    Object.keys(source).forEach((key) => { out[key] = source[key]; });
  }
  return out;
}

async function withTemp(fn) {
  const dir = h.makeTempDir('agent009-sm-writer-');
  try {
    return await fn(dir, path.join(dir, 'requests.json'));
  } finally {
    h.removeDir(dir);
  }
}

function readText(file) {
  return fs.readFileSync(file, 'utf8');
}

function readList(file) {
  return JSON.parse(readText(file));
}

function seed(file, records) {
  fs.writeFileSync(file, JSON.stringify(records, null, 2) + '\n', 'utf8');
}

function eventsFileFor(file) {
  return path.join(path.dirname(file), writer.EVENTS_FILE_NAME);
}

function readEvents(file) {
  const eventsFile = eventsFileFor(file);
  if (!fs.existsSync(eventsFile)) { return []; }
  return readText(eventsFile).split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
}

function lockFileFor(file) {
  return file + '.lock';
}

function assertNoLock(file, label) {
  assert.equal(fs.existsSync(lockFileFor(file)), false, (label || 'operation') + ': lock file must be released');
}

function legacyFixture(name) {
  const record = h.loadLegacyFixture(name + '.json');
  assert.ok(record && typeof record === 'object', name + ': fixture missing');
  return record;
}

function assertCanonical(record, label) {
  const check = requestContract.validateRequest(record, { mode: 'canonical' });
  assert.equal(check.valid, true, (label || record.id || 'record') + ': canonical validation failed: ' + JSON.stringify(check.errors));
}

function assertFailure(res, expectedCode, label) {
  assert.equal(res.ok, false, (label || '') + ' expected failure');
  assert.equal(res.applied, false, (label || '') + ' applied');
  assert.equal(res.persisted, false, (label || '') + ' persisted');
  assert.equal(res.eventsPersisted, false, (label || '') + ' eventsPersisted');
  assert.equal(res.record, null, (label || '') + ' record');
  assert.ok(res.error && typeof res.error === 'object', (label || '') + ' error contract');
  assert.equal(res.error.code, expectedCode, (label || '') + ' error code: ' + JSON.stringify(res.error));
  assert.ok(Array.isArray(res.events) && res.events.length === 0, (label || '') + ' no events on failure');
  assert.equal(typeof res.error.phase, 'string');
}

function buildEngineerRequest(action, extra) {
  return merge({ action: action, timestamp: h.T1, source: 'cli', actor: 'cli-test' }, extra || {});
}

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------

test('createRequestGuarded: writes the canonical record atomically, emits request.created and rejects duplicates', async () => {
  await withTemp(async (dir, file) => {
    const input = h.requestInput();
    const created = writer.createRequestGuarded({ file, input, timestamp: h.T0, source: 'server', actor: 'dashboard' });
    assert.equal(created.ok, true, created.explanation);
    assert.equal(created.applied, true);
    assert.equal(created.persisted, true);
    assert.equal(created.eventsPersisted, true);
    assert.equal(created.record.rowVersion, 0);
    assert.equal(created.record.status, 'pending');
    assertCanonical(created.record, 'created');

    // File format is preserved: pretty-printed JSON array with a trailing newline.
    assert.equal(readText(file), JSON.stringify([created.record], null, 2) + '\n');
    assert.deepEqual(readList(file), [created.record]);
    assertNoLock(file, 'create');

    // One valid request.created event was appended to the events sidecar.
    const events = readEvents(file);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'request.created');
    assert.equal(events[0].requestId, 'req-sm-001');
    assert.equal(events[0].source, 'server');
    assert.equal(eventsContract.validateEvent(events[0]).valid, true, JSON.stringify(eventsContract.validateEvent(events[0]).errors));

    // Duplicate id is a structured conflict, never an overwrite.
    const before = readText(file);
    const duplicate = writer.createRequestGuarded({ file, input, timestamp: h.T1, source: 'server' });
    assertFailure(duplicate, 'CONCURRENCY_CONFLICT', 'duplicate');
    assert.equal(duplicate.error.details.reason, 'duplicate_request_id');
    assert.equal(readText(file), before);
    assert.equal(readEvents(file).length, 1);
    assertNoLock(file, 'duplicate');

    // Invalid input is rejected without touching the file.
    const invalid = writer.createRequestGuarded({ file, input: { id: 'not-a-request-id', kind: 'project' }, timestamp: h.T1, source: 'server' });
    assertFailure(invalid, 'VALIDATION_FAILED', 'invalid input');
    assert.equal(readText(file), before);
    assertNoLock(file, 'invalid input');

    // Canonical creation is validated by the strict canonical schema: unknown properties are rejected.
    const extra = writer.createRequestGuarded({
      file,
      input: merge(h.requestInput({ id: 'req-sm-extra-01' }), { customMeta: { nested: [1, 2, 3] } }),
      timestamp: h.T1,
      source: 'server'
    });
    assertFailure(extra, 'VALIDATION_FAILED', 'unknown input field');
    assert.equal(readText(file), before);
    assertNoLock(file, 'unknown input field');
  });
});

// ---------------------------------------------------------------------------
// Full lifecycle through the guarded writer
// ---------------------------------------------------------------------------

test('transitionRequest: full guarded engineering lifecycle persists state, revisions and canonical events', async () => {
  await withTemp(async (dir, file) => {
    const id = 'req-sm-001';
    const created = writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server', actor: 'dashboard' });
    assert.equal(created.ok, true, created.explanation);
    assert.deepEqual(readEvents(file).map((e) => e.type), ['request.created']);

    let rowVersion = 0;
    let expectedEvents = 1;

    function run(request, extra) {
      const res = writer.transitionRequest(merge({
        file,
        requestId: id,
        request: request,
        expectedRowVersion: rowVersion
      }, extra || {}));
      assert.equal(res.ok, true, 'rowVersion ' + rowVersion + ': ' + res.explanation);
      assert.equal(res.applied, true);
      assert.equal(res.persisted, true);
      assert.equal(res.eventsPersisted, true);
      assert.equal(res.rowVersion, rowVersion + 1);
      assert.equal(res.transitions.length, res.events.length);
      assert.ok(res.events.length > 0);
      h.assertEventsValid(res.events);
      res.events.forEach((event) => {
        assert.equal(event.requestId, id);
        assert.equal(event.source, res.events[0].source);
      });
      assert.equal(res.record.rowVersion, res.rowVersion);
      assert.equal(res.record.status, h.adapter.legacyStatusView(res.record));
      assertCanonical(res.record, 'rowVersion ' + res.rowVersion);
      // The stored list always contains exactly the transitioned record.
      assert.deepEqual(readList(file), [res.record]);
      assert.equal(readText(file), JSON.stringify([res.record], null, 2) + '\n');
      expectedEvents += res.events.length;
      assert.equal(readEvents(file).length, expectedEvents);
      rowVersion = res.rowVersion;
      assertNoLock(file, 'transition');
      return res;
    }

    // 1. submit_plan through the buildRequest(record, meta) path.
    const submitted = run(null, {
      timestamp: h.T1,
      buildRequest: () => ({ action: 'submit_plan', plan: { contentHash: h.HASH_A }, timestamp: h.T1, source: 'cli', actor: 'cli-test' })
    });
    assert.equal(submitted.record.workflowStatus, 'awaiting_approval');
    assert.equal(submitted.record.status, 'awaiting_approval');
    assert.equal(submitted.record.plan.status, 'awaiting_approval');
    assert.equal(submitted.record.plan.version, 1);
    assert.deepEqual(submitted.transitions.map((te) => [te.axis, te.from, te.to]), [
      ['workflow', 'pending', 'planning'],
      ['workflow', 'planning', 'awaiting_approval']
    ]);

    // 2. approve.
    const approved = run(buildEngineerRequest('approve', {
      timestamp: h.T2, decidedAt: h.T2, plan: { contentHash: h.HASH_A }
    }));
    assert.equal(approved.record.workflowStatus, 'approved');
    assert.equal(approved.record.status, 'approved');
    assert.equal(approved.record.decidedAt, h.T2);
    assert.deepEqual(approved.transitions.map((te) => [te.axis, te.from, te.to]), [['workflow', 'awaiting_approval', 'approved']]);

    // 3. start_execution.
    const started = run(buildEngineerRequest('start_execution', {
      timestamp: h.T3,
      executionId: h.EXEC_A,
      planCurrentHash: h.HASH_A,
      patch: { branch: 'agent/' + id, baseBranch: 'main' }
    }));
    assert.equal(started.record.executionStatus, 'running');
    assert.equal(started.record.status, 'running');
    assert.equal(started.record.branch, 'agent/' + id);
    assert.equal(started.record.baseBranch, 'main');
    assert.deepEqual(started.transitions.map((te) => [te.axis, te.from, te.to]), [
      ['execution', 'not_started', 'queued'],
      ['execution', 'queued', 'running']
    ]);

    // 4. complete_build with serial artifact evidence.
    const built = run(buildEngineerRequest('complete_build', {
      timestamp: h.T4,
      executionId: h.EXEC_A,
      artifact: h.artifactFor({ id: id }),
      planCurrentHash: h.HASH_A,
      patch: { model: 'synthetic-model' }
    }));
    assert.equal(built.record.executionStatus, 'built');
    assert.equal(built.record.status, 'built');
    assert.equal(built.record.artifact.executionId, h.EXEC_A);
    assert.equal(built.record.artifact.identity.sha, h.TREE_A);
    assert.equal(built.record.artifact.treeSha, h.TREE_A);
    assert.equal(built.record.model, 'synthetic-model');
    assert.deepEqual(built.transitions.map((te) => [te.axis, te.from, te.to]), [
      ['execution', 'running', 'validating'],
      ['execution', 'validating', 'built']
    ]);

    // 5. review OK.
    const reviewed = run(buildEngineerRequest('review', {
      timestamp: T5,
      review: h.reviewInput('OK'),
      planCurrentHash: h.HASH_A,
      patch: { verdict: 'OK', reviewedTree: h.TREE_A, result: 'review verdict: OK' }
    }));
    assert.equal(reviewed.record.reviewStatus, 'passed');
    assert.equal(reviewed.record.status, 'reviewed');
    assert.equal(reviewed.record.verdict, 'OK');
    assert.equal(reviewed.record.review.verdict, 'OK');
    assert.equal(reviewed.record.result, 'review verdict: OK');
    assert.deepEqual(reviewed.transitions.map((te) => [te.axis, te.from, te.to]), [
      ['review', 'not_reviewed', 'reviewing'],
      ['review', 'reviewing', 'passed']
    ]);

    // 6. finish.
    const finished = run(buildEngineerRequest('finish', {
      timestamp: T6,
      planCurrentHash: h.HASH_A,
      patch: { result: 'synthetic fixture completion summary' }
    }));
    assert.equal(finished.record.workflowStatus, 'completed');
    assert.equal(finished.record.executionStatus, 'built');
    assert.equal(finished.record.reviewStatus, 'passed');
    assert.equal(finished.record.integrationStatus, 'committed');
    assert.equal(finished.record.status, 'done');
    assert.equal(finished.record.result, 'synthetic fixture completion summary');
    assert.deepEqual(finished.transitions.map((te) => [te.axis, te.from, te.to]), [
      ['integration', 'not_integrated', 'committed'],
      ['workflow', 'approved', 'completed']
    ]);

    // All appended events are canonical and valid.
    const allEvents = readEvents(file);
    assert.equal(allEvents.length, expectedEvents);
    allEvents.forEach((event) => {
      assert.equal(eventsContract.validateEvent(event).valid, true, JSON.stringify(eventsContract.validateEvent(event).errors));
      assert.equal(event.requestId, id);
    });
    assert.equal(allEvents.filter((e) => e.type === 'request.created').length, 1);
    assert.equal(allEvents.filter((e) => e.type === 'request.status.changed').length, expectedEvents - 1);
  });
});

// ---------------------------------------------------------------------------
// Stale / conflicting updates
// ---------------------------------------------------------------------------

test('compare-and-set: stale revision or expected state is rejected as CONCURRENCY_CONFLICT without writes', async () => {
  await withTemp(async (dir, file) => {
    const id = 'req-sm-001';
    const created = writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server' });
    assert.equal(created.ok, true, created.explanation);
    const beforeText = readText(file);
    const beforeEvents = readEvents(file).length;

    function stale(extra, label) {
      const res = writer.transitionRequest(merge({
        file,
        requestId: id,
        request: buildEngineerRequest('submit_plan', { plan: { contentHash: h.HASH_A } }),
        timestamp: h.T1
      }, extra));
      assertFailure(res, 'CONCURRENCY_CONFLICT', label);
      assert.equal(res.error.details.reason, 'stale_expected_state', label);
      assert.deepEqual(res.previous, created.record, label + ': previous snapshot');
      assert.equal(readText(file), beforeText, label + ': file unchanged');
      assert.equal(readEvents(file).length, beforeEvents, label + ': no events');
      assertNoLock(file, label);
      return res;
    }

    stale({ expectedRowVersion: 5 }, 'expectedRowVersion mismatch');
    stale({ expected: { rowVersion: 3 } }, 'expected.rowVersion mismatch');
    stale({ expected: { status: 'approved' } }, 'expected.status mismatch');
    stale({ expected: { workflowStatus: 'approved' } }, 'expected axis mismatch');
    stale({ expected: { executionStatus: 'running' } }, 'expected execution axis mismatch');
    stale({ expected: { reviewStatus: 'not_reviewed', rowVersion: 0, status: 'pending', workflowStatus: 'approved' } }, 'mixed expected');

    // Matching expected state succeeds.
    const ok = writer.transitionRequest({
      file,
      requestId: id,
      request: buildEngineerRequest('submit_plan', { plan: { contentHash: h.HASH_A } }),
      timestamp: h.T1,
      expected: { rowVersion: 0, status: 'pending', workflowStatus: 'pending', executionStatus: 'not_started', reviewStatus: 'not_reviewed', integrationStatus: 'not_integrated' }
    });
    assert.equal(ok.ok, true, ok.explanation);
    assert.equal(ok.rowVersion, 1);

    // Re-using the stale revision after the update is still rejected.
    const afterUpdate = readText(file);
    const replay = writer.transitionRequest({
      file,
      requestId: id,
      request: buildEngineerRequest('approve', { timestamp: h.T2, decidedAt: h.T2, plan: { contentHash: h.HASH_A } }),
      timestamp: h.T2,
      expectedRowVersion: 0
    });
    assertFailure(replay, 'CONCURRENCY_CONFLICT', 'stale revision replay');
    assert.equal(readText(file), afterUpdate);

    // Missing requestId / missing request options are structured validation failures.
    assertFailure(writer.transitionRequest({
      file, requestId: id,
      request: buildEngineerRequest('start_execution', {
        timestamp: h.T2, executionId: h.EXEC_A, planCurrentHash: h.HASH_A,
        patch: { branch: 'agent/' + id, baseBranch: 'main' }
      })
    }), 'INVALID_TRANSITION', 'wrong action for current state');
    assertFailure(writer.transitionRequest({ file, requestId: 'req-missing-001', request: buildEngineerRequest('submit_plan') }), 'VALIDATION_FAILED', 'missing request');
    assertFailure(writer.transitionRequest({ file, requestId: 'bad id', request: buildEngineerRequest('submit_plan') }), 'VALIDATION_FAILED', 'bad id');
    assertFailure(writer.transitionRequest({ file, requestId: id }), 'VALIDATION_FAILED', 'missing request/buildRequest');
    assertFailure(writer.transitionRequest({
      file, requestId: id, expectedRowVersion: 1,
      buildRequest: () => { throw new Error('synthetic builder explosion'); }
    }), 'VALIDATION_FAILED', 'builder throws');
    assert.equal(readText(file), afterUpdate, 'failed calls never modify the file');
    assertNoLock(file, 'failed calls');
  });
});

// ---------------------------------------------------------------------------
// Legacy lazy canonicalization through the writer
// ---------------------------------------------------------------------------

test('legacy records: lazy canonicalization preserves unknown fields; imported/unknown records stay read-only', async () => {
  await withTemp(async (dir, file) => {
    const pending = merge(legacyFixture('legacy-pending-project'), {
      customMeta: { owner: 'fixture', nested: { list: [1, 2, 3] } },
      legacyExtra: 'keep-me'
    });
    const pendingId = pending.id;
    const pendingSnapshot = clone(pending);
    seed(file, [pending]);

    const submitted = writer.transitionRequest({
      file,
      requestId: pendingId,
      buildRequest: (record, meta) => {
        // The builder sees the canonicalized working copy (still legacy-compatible at this point).
        assert.equal(record.id, pendingId);
        return { action: 'submit_plan', plan: { contentHash: h.HASH_A }, timestamp: meta.timestamp, source: 'cli', actor: 'cli-test' };
      },
      timestamp: h.T1,
      expectedRowVersion: 0
    });
    assert.equal(submitted.ok, true, submitted.explanation);
    assert.equal(submitted.persisted, true);
    assert.equal(submitted.eventsPersisted, true);
    assert.equal(submitted.rowVersion, 1);
    const stored = readList(file)[0];
    assert.deepEqual(stored, submitted.record);
    assert.equal(stored.workflowProfile, 'engineering');
    assert.equal(stored.workflowStatus, 'awaiting_approval');
    assert.equal(stored.executionStatus, 'not_started');
    assert.equal(stored.reviewStatus, 'not_reviewed');
    assert.equal(stored.integrationStatus, 'not_integrated');
    assert.equal(stored.status, 'awaiting_approval');
    assert.equal(stored.plan.contentHash, h.HASH_A);
    assert.equal(stored.plan.status, 'awaiting_approval');
    // Every original/unknown legacy field survived byte-for-byte.
    assert.deepEqual(stored.customMeta, pendingSnapshot.customMeta);
    assert.equal(stored.legacyExtra, pendingSnapshot.legacyExtra);
    ['id', 'kind', 'name', 'folder', 'text', 'createdAt', 'result'].forEach((key) => {
      assert.deepEqual(stored[key], pendingSnapshot[key], 'legacy field ' + key);
    });
    // Machine consistency rules hold for the transitioned record. The canonical schema is strict
    // about unknown properties, so the only schema errors are the preserved unknown legacy fields.
    const consistencyCheck = consistency.checkConsistency(stored, { plan: stored.plan });
    assert.equal(consistencyCheck.valid, true, JSON.stringify(consistencyCheck.violations));
    const schemaCheck = requestContract.validateRequest(stored, { mode: 'canonical' });
    assert.equal(schemaCheck.valid, false);
    schemaCheck.errors.forEach((err) => {
      assert.match(err.path, /\$\.(customMeta|legacyExtra)/, 'only preserved unknown fields may fail the strict schema: ' + JSON.stringify(err));
    });
    assertNoLock(file, 'legacy transition');

    // Metadata patch on a legacy record also canonicalizes lazily and preserves fields.
    const approvedLegacy = legacyFixture('legacy-approved-project');
    seed(file, [approvedLegacy]);
    fs.rmSync(eventsFileFor(file), { force: true });
    const patched = writer.patchRequest({
      file,
      requestId: approvedLegacy.id,
      patch: { model: 'synthetic-legacy-model', customNote: { keep: true } },
      timestamp: h.T2
    });
    assert.equal(patched.ok, true, patched.explanation);
    assert.equal(patched.persisted, true);
    assert.equal(patched.rowVersion, 1);
    assert.equal(patched.record.workflowProfile, 'engineering');
    assert.equal(patched.record.workflowStatus, 'approved');
    assert.equal(patched.record.status, 'approved', 'derived status view preserved');
    assert.equal(patched.record.model, 'synthetic-legacy-model');
    assert.deepEqual(patched.record.customNote, { keep: true });
    assert.equal(patched.record.branch, approvedLegacy.branch);
    assert.equal(patched.record.decidedAt, approvedLegacy.decidedAt);
    assert.deepEqual(patched.record.id, approvedLegacy.id);
    assert.equal(readEvents(file).length, 0, 'metadata patch emits no transition event');

    // Documentation profile: rejected legacy skill can replan with a new plan version.
    const rejectedSkill = legacyFixture('legacy-rejected-skill');
    seed(file, [rejectedSkill]);
    const replanned = writer.transitionRequest({
      file,
      requestId: rejectedSkill.id,
      request: { action: 'replan', newPlanVersion: true, timestamp: h.T1, source: 'cli', actor: 'cli-test' }
    });
    assert.equal(replanned.ok, true, replanned.explanation);
    assert.equal(replanned.record.workflowProfile, 'documentation');
    assert.equal(replanned.record.workflowStatus, 'planning');
    assert.equal(replanned.record.executionStatus, 'not_applicable');
    assert.equal(replanned.record.reviewStatus, 'not_applicable');
    assert.equal(replanned.record.integrationStatus, 'not_applicable');
    assert.equal(replanned.record.status, 'pending');

    // Imported done, done without evidence, done docs and unknown legacy statuses are read-only.
    [
      ['legacy-done-project', 'legacy_completed', 'LEGACY_DONE_NOT_MERGED'],
      ['legacy-done-project-no-evidence', 'legacy_completed', 'LEGACY_DONE_NO_BUILD_EVIDENCE'],
      ['legacy-done-skill', 'legacy_completed', 'LEGACY_DONE_NOT_MERGED'],
      ['legacy-unknown-status', 'unknown', 'UNKNOWN_LEGACY_STATUS']
    ].forEach(([name, interpretation, warningCode]) => {
      const record = legacyFixture(name);
      seed(file, [record]);
      const before = readText(file);
      const res = writer.transitionRequest({
        file,
        requestId: record.id,
        request: { action: 'cancel', timestamp: h.T1, source: 'cli', actor: 'cli-test' }
      });
      assertFailure(res, 'LEGACY_RECORD_READ_ONLY', name + ' transition');
      assert.equal(res.error.details.reason, 'legacy_record_read_only', name);
      assert.equal(res.error.details.interpretation, interpretation, name);
      assert.ok(res.error.details.warnings.some((w) => w.code === warningCode), name + ' warnings: ' + JSON.stringify(res.error.details.warnings));
      assert.deepEqual(res.previous, record, name + ' previous preserved');
      assert.equal(readText(file), before, name + ' file untouched');
      assertNoLock(file, name);

      const patchRes = writer.patchRequest({ file, requestId: record.id, patch: { model: 'x' }, timestamp: h.T1 });
      assertFailure(patchRes, 'LEGACY_RECORD_READ_ONLY', name + ' patch');
      assert.equal(readText(file), before, name + ' file untouched after patch');
    });
  });
});

// ---------------------------------------------------------------------------
// Malformed JSON preservation
// ---------------------------------------------------------------------------

test('malformed JSON is never silently replaced: reads and writes fail with structured errors and leave the file untouched', async () => {
  await withTemp(async (dir, file) => {
    const missing = writer.readRequestsStrict(file);
    assert.deepEqual(missing, { ok: true, records: [] });

    fs.writeFileSync(file, '{broken', 'utf8');
    const malformed = writer.readRequestsStrict(file);
    assert.equal(malformed.ok, false);
    assert.equal(malformed.code, 'VALIDATION_FAILED');
    assert.equal(malformed.reason, 'malformed_requests_file');
    assert.equal(malformed.message, writer.MALFORMED_MESSAGE + file);

    // Non-array JSON is malformed too.
    fs.writeFileSync(file, '{"id":"req-sm-001"}', 'utf8');
    const notArray = writer.readRequestsStrict(file);
    assert.equal(notArray.ok, false);
    assert.equal(notArray.reason, 'malformed_requests_file');

    fs.writeFileSync(file, '[{"id": "req-sm-001", broken', 'utf8');
    const original = readText(file);
    assertNoLock(file, 'before malformed operations');

    const attempts = [
      ['transitionRequest', writer.transitionRequest({
        file, requestId: 'req-sm-001',
        request: buildEngineerRequest('submit_plan', { plan: { contentHash: h.HASH_A } }),
        timestamp: h.T1
      })],
      ['patchRequest', writer.patchRequest({ file, requestId: 'req-sm-001', patch: { model: 'x' }, timestamp: h.T1 })],
      ['createRequestGuarded', writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server' })],
      ['deleteRequestGuarded', writer.deleteRequestGuarded({ file, requestId: 'req-sm-001', timestamp: h.T1, source: 'server' })]
    ];
    attempts.forEach(([label, res]) => {
      assertFailure(res, 'VALIDATION_FAILED', label + ' on malformed file');
      assert.equal(res.error.details.reason, 'malformed_requests_file', label);
      assert.equal(res.error.details.file, file, label);
      assert.equal(readText(file), original, label + ': malformed content preserved exactly');
      assert.equal(fs.existsSync(eventsFileFor(file)), false, label + ': no events file created');
      assertNoLock(file, label);
    });
  });
});

// ---------------------------------------------------------------------------
// Failed write handling
// ---------------------------------------------------------------------------

test('failed persistence preserves existing data and never claims the transition was persisted', async () => {
  await withTemp(async (dir, file) => {
    const created = writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server' });
    assert.equal(created.ok, true, created.explanation);
    const beforeText = readText(file);
    const beforeEvents = readEvents(file).length;

    // Injected persistence failure: the transition result must not be persisted and no event is written.
    const failed = writer.transitionRequest({
      file,
      requestId: 'req-sm-001',
      request: buildEngineerRequest('submit_plan', { plan: { contentHash: h.HASH_A } }),
      timestamp: h.T1,
      expectedRowVersion: 0,
      writeList: () => { throw new Error('simulated disk full'); }
    });
    assertFailure(failed, 'WORKSPACE_ERROR', 'injected write failure');
    assert.equal(failed.error.phase, 'workspace');
    assert.equal(failed.error.recoverable, true);
    assert.equal(failed.error.details.reason, 'state_write_failed');
    assert.deepEqual(failed.previous, created.record, 'previous state is returned for callers');
    assert.equal(readText(file), beforeText, 'existing data preserved');
    assert.equal(readEvents(file).length, beforeEvents, 'no event appended when the state write failed');
    assertNoLock(file, 'injected write failure');

    // Atomic writer: a real rename failure throws, cleans its temp file, and keeps the existing directory entry.
    const dirTarget = path.join(dir, 'not-a-file');
    fs.mkdirSync(dirTarget);
    assert.throws(() => writer.writeListAtomic(dirTarget, []), /EISDIR|EPERM|EACCES|ENOTEMPTY/);
    assert.deepEqual(fs.readdirSync(dir).filter((name) => /\.tmp$/.test(name)), [], 'no temp files left behind');
    assert.equal(fs.statSync(dirTarget).isDirectory(), true, 'existing target preserved');

    // Atomic writer round-trip keeps the exact persisted format and leaves no temp files.
    writer.writeListAtomic(file, [created.record]);
    assert.equal(readText(file), beforeText);
    assert.deepEqual(fs.readdirSync(dir).filter((name) => /\.tmp$/.test(name)), []);
    assertNoLock(file, 'atomic writer');
  });
});

// ---------------------------------------------------------------------------
// Event persistence after a successful state write
// ---------------------------------------------------------------------------

test('event persistence failure after a successful state write is reported without denying the state update', async () => {
  await withTemp(async (dir, file) => {
    const created = writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server' });
    assert.equal(created.ok, true, created.explanation);
    assert.equal(readEvents(file).length, 1);

    // Injected event writer failure.
    const noEvents = writer.transitionRequest({
      file,
      requestId: 'req-sm-001',
      request: buildEngineerRequest('submit_plan', { plan: { contentHash: h.HASH_A } }),
      timestamp: h.T1,
      expectedRowVersion: 0,
      eventsWriter: () => { throw new Error('simulated events disk failure'); }
    });
    assert.equal(noEvents.ok, true, noEvents.explanation);
    assert.equal(noEvents.applied, true);
    assert.equal(noEvents.persisted, true, 'state was written before the events sidecar');
    assert.equal(noEvents.eventsPersisted, false);
    assert.ok(noEvents.eventPersistenceError, 'event persistence failure is documented on the result');
    assert.equal(noEvents.eventPersistenceError.code, 'WORKSPACE_ERROR');
    assert.match(noEvents.eventPersistenceError.message, /state was persisted but transition events could not be written/);
    assert.ok(noEvents.events.length > 0, 'computed events are still returned to the caller');
    assert.equal(noEvents.record.rowVersion, 1);
    assert.equal(noEvents.record.workflowStatus, 'awaiting_approval');
    assert.deepEqual(readList(file), [noEvents.record], 'state write itself succeeded');
    assert.equal(readEvents(file).length, 1, 'nothing was appended by the failing events writer');
    assertNoLock(file, 'events failure');

    // persistEvents:false skips the sidecar without reporting an error.
    const skipped = writer.transitionRequest({
      file,
      requestId: 'req-sm-001',
      request: buildEngineerRequest('approve', { timestamp: h.T2, decidedAt: h.T2, plan: { contentHash: h.HASH_A } }),
      timestamp: h.T2,
      expectedRowVersion: 1,
      persistEvents: false
    });
    assert.equal(skipped.ok, true, skipped.explanation);
    assert.equal(skipped.persisted, true);
    assert.equal(skipped.eventsPersisted, false);
    assert.equal(skipped.eventPersistenceError, undefined);
    assert.equal(skipped.record.workflowStatus, 'approved');
    assert.equal(readEvents(file).length, 1, 'no event appended when persistEvents is false');
    assert.deepEqual(readList(file), [skipped.record]);

    // A later transition with the default writer persists its events again.
    const resumed = writer.transitionRequest({
      file,
      requestId: 'req-sm-001',
      request: buildEngineerRequest('start_execution', {
        timestamp: h.T3, executionId: h.EXEC_A, planCurrentHash: h.HASH_A,
        patch: { branch: 'agent/req-sm-001', baseBranch: 'main' }
      }),
      timestamp: h.T3,
      expectedRowVersion: 2
    });
    assert.equal(resumed.ok, true, resumed.explanation);
    assert.equal(resumed.eventsPersisted, true);
    const events = readEvents(file);
    assert.equal(events.length, 1 + resumed.events.length);
    events.forEach((event) => {
      assert.equal(eventsContract.validateEvent(event).valid, true, JSON.stringify(eventsContract.validateEvent(event).errors));
    });
  });
});

// ---------------------------------------------------------------------------
// Metadata patches
// ---------------------------------------------------------------------------

test('patchRequest: metadata-only updates preserve unrelated fields, refuse reserved lifecycle fields and emit no events', async () => {
  await withTemp(async (dir, file) => {
    const created = writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server' });
    assert.equal(created.ok, true, created.explanation);
    const before = created.record;

    const patched = writer.patchRequest({
      file,
      requestId: before.id,
      patch: { model: 'synthetic-model', customFlag: true, nested: { a: [1, 2] } },
      timestamp: h.T2,
      expectedRowVersion: 0
    });
    assert.equal(patched.ok, true, patched.explanation);
    assert.equal(patched.applied, true);
    assert.equal(patched.persisted, true);
    assert.equal(patched.eventsPersisted, true);
    assert.deepEqual(patched.events, []);
    assert.deepEqual(patched.transitions, []);
    assert.equal(patched.rowVersion, 1);
    assert.equal(patched.record.rowVersion, 1);
    assert.equal(patched.record.updatedAt, h.T2);
    assert.equal(patched.record.status, 'pending', 'derived status untouched by metadata patch');
    assert.equal(patched.record.workflowStatus, 'pending');
    assert.equal(patched.record.model, 'synthetic-model');
    assert.equal(patched.record.customFlag, true);
    assert.deepEqual(patched.record.nested, { a: [1, 2] });
    ['id', 'kind', 'name', 'folder', 'text', 'createdAt'].forEach((key) => {
      assert.deepEqual(patched.record[key], before[key], 'unrelated field ' + key);
    });
    assert.deepEqual(readList(file), [patched.record]);
    assert.equal(readEvents(file).length, 1, 'only the original request.created event exists');
    assertNoLock(file, 'patch');

    // Sequential repeated patch with the updated revision succeeds; stale revision conflicts.
    const second = writer.patchRequest({
      file, requestId: before.id, patch: { model: 'synthetic-model-2' }, timestamp: h.T3, expectedRowVersion: 1
    });
    assert.equal(second.ok, true, second.explanation);
    assert.equal(second.rowVersion, 2);
    assert.equal(second.record.model, 'synthetic-model-2');
    assert.equal(second.record.customFlag, true, 'previous metadata preserved');
    const afterSecond = readText(file);
    const stale = writer.patchRequest({
      file, requestId: before.id, patch: { model: 'stale' }, timestamp: h.T4, expectedRowVersion: 0
    });
    assertFailure(stale, 'CONCURRENCY_CONFLICT', 'stale patch');
    assert.equal(stale.error.details.reason, 'stale_expected_state');
    assert.equal(readText(file), afterSecond);

    // Reserved lifecycle/evidence fields can never be patched.
    const reserved = ['workflowStatus', 'executionStatus', 'reviewStatus', 'integrationStatus', 'status',
      'rowVersion', 'workflowProfile', 'plan', 'artifact', 'review', 'integrationEvidence', 'verdict', 'readOnly', 'id'];
    reserved.forEach((field) => {
      const patch = {};
      patch[field] = 'x';
      const res = writer.patchRequest({ file, requestId: before.id, patch, timestamp: h.T4, expectedRowVersion: 2 });
      assertFailure(res, 'VALIDATION_FAILED', 'reserved field ' + field);
      assert.equal(res.error.details.reason, 'invalid_patch', field);
      assert.equal(readText(file), afterSecond, field + ': file unchanged');
    });

    // Undefined values, non-object patches, unknown ids and invalid timestamps are structured failures.
    assertFailure(writer.patchRequest({ file, requestId: before.id, patch: { note: undefined }, timestamp: h.T4 }), 'VALIDATION_FAILED', 'undefined value');
    assertFailure(writer.patchRequest({ file, requestId: before.id, patch: 'nope', timestamp: h.T4 }), 'VALIDATION_FAILED', 'non-object patch');
    assertFailure(writer.patchRequest({ file, requestId: before.id, patch: {}, timestamp: 'not-a-timestamp' }), 'VALIDATION_FAILED', 'bad timestamp');
    assertFailure(writer.patchRequest({ file, requestId: 'req-missing-001', patch: { note: 'x' }, timestamp: h.T4 }), 'VALIDATION_FAILED', 'missing id');
    assert.equal(readText(file), afterSecond);
    assertNoLock(file, 'patch failures');

    // Unknown metadata fields added by patchRequest survive a subsequent guarded transition unchanged.
    const transitioned = writer.transitionRequest({
      file,
      requestId: before.id,
      request: buildEngineerRequest('submit_plan', { plan: { contentHash: h.HASH_A } }),
      timestamp: h.T4,
      expectedRowVersion: 2
    });
    assert.equal(transitioned.ok, true, transitioned.explanation);
    assert.equal(transitioned.record.workflowStatus, 'awaiting_approval');
    assert.equal(transitioned.record.model, 'synthetic-model-2');
    assert.equal(transitioned.record.customFlag, true);
    assert.deepEqual(transitioned.record.nested, { a: [1, 2] });
    assert.equal(readEvents(file).length, 1 + transitioned.events.length, 'only transition events were appended');
  });
});

// ---------------------------------------------------------------------------
// Failed transition -> no data change; repeated operation behavior
// ---------------------------------------------------------------------------

test('failed transitions leave no data change and repeated operations are deterministic', async () => {
  await withTemp(async (dir, file) => {
    const created = writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server' });
    assert.equal(created.ok, true, created.explanation);
    const beforeText = readText(file);
    const beforeEvents = readEvents(file).length;

    // approve from pending is invalid: nothing changes, no event, structured errors.
    const invalidRequest = buildEngineerRequest('approve', { timestamp: h.T1, decidedAt: h.T1, plan: { contentHash: h.HASH_A } });
    const failed = writer.transitionRequest({ file, requestId: 'req-sm-001', request: invalidRequest, timestamp: h.T1, expectedRowVersion: 0 });
    assertFailure(failed, 'INVALID_TRANSITION', 'approve from pending');
    assert.equal(failed.error.phase, 'state');
    assert.ok(Array.isArray(failed.error.details.problems) && failed.error.details.problems.length > 0);
    assert.ok(typeof failed.explanation === 'string' && failed.explanation.indexOf('INVALID_TRANSITION') === 0);
    assert.equal(readText(file), beforeText);
    assert.equal(readEvents(file).length, beforeEvents);
    assertNoLock(file, 'failed transition');

    // Repeating the same failing call gives the same result and still changes nothing.
    const repeat = writer.transitionRequest({ file, requestId: 'req-sm-001', request: invalidRequest, timestamp: h.T1, expectedRowVersion: 0 });
    assert.equal(repeat.ok, false);
    assert.equal(repeat.error.code, failed.error.code);
    assert.equal(repeat.error.message, failed.error.message);
    assert.equal(readText(file), beforeText);

    // First successful submit_plan, then approve succeeds once and is rejected when repeated.
    const submitted = writer.transitionRequest({
      file, requestId: 'req-sm-001',
      request: buildEngineerRequest('submit_plan', { plan: { contentHash: h.HASH_A } }),
      timestamp: h.T1, expectedRowVersion: 0
    });
    assert.equal(submitted.ok, true, submitted.explanation);
    const approveRequest = buildEngineerRequest('approve', { timestamp: h.T2, decidedAt: h.T2, plan: { contentHash: h.HASH_A } });
    const approved = writer.transitionRequest({ file, requestId: 'req-sm-001', request: approveRequest, timestamp: h.T2, expectedRowVersion: 1 });
    assert.equal(approved.ok, true, approved.explanation);
    assert.equal(approved.record.workflowStatus, 'approved');
    const approvedText = readText(file);
    const approvedEvents = readEvents(file).length;

    const repeatedApprove = writer.transitionRequest({ file, requestId: 'req-sm-001', request: approveRequest, timestamp: h.T2, expectedRowVersion: 2 });
    assertFailure(repeatedApprove, 'INVALID_TRANSITION', 'repeated approve');
    assert.match(repeatedApprove.error.message, /approved/);
    assert.equal(readText(file), approvedText);
    assert.equal(readEvents(file).length, approvedEvents);
    assertNoLock(file, 'repeated approve');
  });
});

// ---------------------------------------------------------------------------
// Deletion guard
// ---------------------------------------------------------------------------

test('deleteRequestGuarded: only idle requests can be deleted and deletion appends an audited transition event', async () => {
  await withTemp(async (dir, file) => {
    const pending = writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server' });
    assert.equal(pending.ok, true, pending.explanation);
    const active = writer.createRequestGuarded({
      file, input: h.requestInput({ id: 'req-sm-002' }), timestamp: h.T0, source: 'server'
    });
    assert.equal(active.ok, true, active.explanation);
    const submitted = writer.transitionRequest({
      file, requestId: 'req-sm-002',
      request: buildEngineerRequest('submit_plan', { plan: { contentHash: h.HASH_A } }),
      timestamp: h.T1, expectedRowVersion: 0
    });
    assert.equal(submitted.ok, true, submitted.explanation);
    const eventsBefore = readEvents(file).length;

    // Active (awaiting_approval) requests cannot be deleted.
    const beforeActive = readText(file);
    const refused = writer.deleteRequestGuarded({ file, requestId: 'req-sm-002', timestamp: h.T2, source: 'server', actor: 'dashboard' });
    assertFailure(refused, 'INVALID_TRANSITION', 'delete active request');
    assert.equal(refused.error.details.reason, 'delete_forbidden');
    assert.equal(readText(file), beforeActive);
    assert.equal(readEvents(file).length, eventsBefore);

    // Pending request can be deleted; the audit event goes through the canonical transition event contract.
    const deleted = writer.deleteRequestGuarded({ file, requestId: 'req-sm-001', timestamp: h.T2, source: 'server', actor: 'dashboard' });
    assert.equal(deleted.ok, true, deleted.explanation);
    assert.equal(deleted.persisted, true);
    assert.equal(deleted.eventsPersisted, true);
    assert.equal(deleted.record, null);
    assert.deepEqual(deleted.deleted, pending.record);
    assert.deepEqual(readList(file).map((r) => r.id), ['req-sm-002']);
    assert.equal(deleted.events.length, 1);
    const event = deleted.events[0];
    assert.equal(event.type, 'request.status.changed');
    assert.equal(event.eventId, 'evt-req-sm-001-delete');
    assert.equal(event.data.axis, 'workflow');
    assert.equal(event.data.from, 'pending');
    assert.equal(event.data.to, 'deleted');
    assert.equal(event.data.action, 'delete');
    assert.equal(eventsContract.validateEvent(event).valid, true, JSON.stringify(eventsContract.validateEvent(event).errors));
    const events = readEvents(file);
    assert.equal(events.length, eventsBefore + 1);
    assert.deepEqual(events[events.length - 1], event);
    assertNoLock(file, 'delete');

    // Deleting again fails with request_not_found; no data or event changes.
    const again = writer.deleteRequestGuarded({ file, requestId: 'req-sm-001', timestamp: h.T3, source: 'server' });
    assertFailure(again, 'VALIDATION_FAILED', 'delete missing');
    assert.equal(again.error.details.reason, 'request_not_found');
    assert.equal(readEvents(file).length, events.length);

    // Unknown legacy status (no axes) is read-only for deletion as well.
    const unknown = legacyFixture('legacy-unknown-status');
    seed(file, [unknown]);
    const unknownDelete = writer.deleteRequestGuarded({ file, requestId: unknown.id, timestamp: h.T3, source: 'server' });
    assertFailure(unknownDelete, 'LEGACY_RECORD_READ_ONLY', 'delete unknown legacy');
    assert.equal(unknownDelete.error.details.reason, 'delete_forbidden');
    assert.deepEqual(readList(file), [unknown]);
    assertNoLock(file, 'delete unknown legacy');
  });
});

// ---------------------------------------------------------------------------
// Lock behavior: timeout and stale lock recovery
// ---------------------------------------------------------------------------

test('lock coordination: a fresh competing lock times out with CONCURRENCY_CONFLICT and a stale lock is broken', async () => {
  await withTemp(async (dir, file) => {
    const created = writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server' });
    assert.equal(created.ok, true, created.explanation);
    const lockFile = lockFileFor(file);

    // Another process that still runs holds a fresh lock: the writer must not proceed.
    fs.writeFileSync(lockFile, JSON.stringify({ pid: process.ppid, createdAt: new Date().toISOString() }), 'utf8');
    const started = Date.now();
    const timedOut = writer.patchRequest({
      file, requestId: 'req-sm-001', patch: { model: 'blocked' }, timestamp: h.T1,
      lockTimeoutMs: 80, lockStaleMs: 60000, lockRetryMs: 10
    });
    const elapsed = Date.now() - started;
    assertFailure(timedOut, 'CONCURRENCY_CONFLICT', 'lock timeout');
    assert.equal(timedOut.error.details.reason, 'lock_timeout');
    assert.ok(elapsed >= 60, 'waited for the lock before giving up (elapsed ' + elapsed + 'ms)');
    assert.equal(fs.existsSync(lockFile), true, 'foreign lock file is left for its owner to release');
    assert.equal(readList(file)[0].model, undefined, 'no update happened while locked');
    fs.unlinkSync(lockFile);

    // A stale lock (abandoned process) is broken and the update proceeds.
    fs.writeFileSync(lockFile, JSON.stringify({ pid: 999999, createdAt: h.T0 }), 'utf8');
    const old = new Date(Date.now() - 120000);
    fs.utimesSync(lockFile, old, old);
    const recovered = writer.patchRequest({
      file, requestId: 'req-sm-001', patch: { model: 'recovered' }, timestamp: h.T1,
      lockTimeoutMs: 500, lockStaleMs: 1000, lockRetryMs: 10
    });
    assert.equal(recovered.ok, true, recovered.explanation);
    assert.equal(recovered.record.model, 'recovered');
    assert.equal(fs.existsSync(lockFile), false, 'stale lock was broken and the new lock released');

    // A fresh lock whose owner no longer runs (a killed worker) is broken at once.
    const gone = require('node:child_process').spawnSync(process.execPath, ['-e', '']).pid;
    fs.writeFileSync(lockFile, JSON.stringify({ pid: gone, createdAt: new Date().toISOString() }), 'utf8');
    const afterDeath = writer.patchRequest({
      file, requestId: 'req-sm-001', patch: { model: 'after-death' }, timestamp: h.T1,
      lockTimeoutMs: 500, lockStaleMs: 60000, lockRetryMs: 10
    });
    assert.equal(afterDeath.ok, true, afterDeath.explanation);
  });
});

// ---------------------------------------------------------------------------
// Multiple process coordination
// ---------------------------------------------------------------------------

function spawnPatchChild(options) {
  const script = [
    'const writer = require(' + JSON.stringify(writerPath) + ');',
    'const startAt = Number(process.env.SM_START_AT);',
    'while (Date.now() < startAt) {}',
    'const opts = { file: process.env.SM_FILE, requestId: process.env.SM_REQ_ID,',
    '  patch: { [process.env.SM_FIELD]: true }, timestamp: new Date().toISOString() };',
    'if (process.env.SM_CAS === "1") { opts.expectedRowVersion = 0; }',
    'const res = writer.patchRequest(opts);',
    'process.stdout.write(JSON.stringify({ ok: res.ok, code: res.ok ? null : res.error.code,',
    '  reason: res.ok ? null : (res.error.details && res.error.details.reason), rowVersion: res.rowVersion }));'
  ].join('\n');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', script], {
      env: merge({}, process.env, {
        SM_FILE: options.file,
        SM_REQ_ID: options.requestId,
        SM_START_AT: String(options.startAt),
        SM_FIELD: options.field,
        SM_CAS: options.cas ? '1' : '0'
      })
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { err += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error('child ' + options.field + ' exited with ' + code + ': ' + err));
        return;
      }
      try {
        resolve(JSON.parse(out.trim()));
      } catch (parseErr) {
        reject(new Error('child ' + options.field + ' produced unexpected output: ' + out + ' / ' + err));
      }
    });
  });
}

test('multiple processes: compare-and-set lets exactly one contender win and the lock prevents lost updates', async () => {
  await withTemp(async (dir, file) => {
    const created = writer.createRequestGuarded({ file, input: h.requestInput(), timestamp: h.T0, source: 'server' });
    assert.equal(created.ok, true, created.explanation);
    const id = 'req-sm-001';

    // Race 1: four processes all expect rowVersion 0 -> exactly one succeeds, three conflict.
    let startAt = Date.now() + 1200;
    const race1 = await Promise.all([0, 1, 2, 3].map((i) => spawnPatchChild({
      file, requestId: id, field: 'casChild' + i, cas: true, startAt
    })));
    const winners = race1.filter((r) => r.ok);
    const losers = race1.filter((r) => !r.ok);
    assert.equal(winners.length, 1, 'exactly one contender wins: ' + JSON.stringify(race1));
    assert.equal(winners[0].rowVersion, 1);
    assert.equal(losers.length, 3);
    losers.forEach((r) => {
      assert.equal(r.code, 'CONCURRENCY_CONFLICT');
      assert.equal(r.reason, 'stale_expected_state');
    });
    let list = readList(file);
    assert.equal(list.length, 1);
    assert.equal(list[0].id, id);
    assert.equal(list[0].rowVersion, 1);
    const appliedFields = [0, 1, 2, 3].filter((i) => list[0]['casChild' + i] === true);
    assert.equal(appliedFields.length, 1, 'only the winning patch was applied');
    assertNoLock(file, 'race 1');

    // Race 2: four processes patch distinct fields without a CAS precondition -> all succeed
    // and the exclusive lock serializes read-modify-write so no update is lost.
    startAt = Date.now() + 1200;
    const race2 = await Promise.all([0, 1, 2, 3].map((i) => spawnPatchChild({
      file, requestId: id, field: 'serialChild' + i, cas: false, startAt
    })));
    assert.equal(race2.every((r) => r.ok === true), true, 'all serialized patches succeed: ' + JSON.stringify(race2));
    assert.deepEqual(race2.map((r) => r.rowVersion).sort((a, b) => a - b), [2, 3, 4, 5]);
    list = readList(file);
    assert.equal(list.length, 1);
    assert.equal(list[0].rowVersion, 5, 'four serialized updates on top of rowVersion 1');
    [0, 1, 2, 3].forEach((i) => {
      assert.equal(list[0]['serialChild' + i], true, 'child ' + i + ' field is present (no lost update)');
    });
    assert.equal(writer.readRequestsStrict(file).ok, true);
    assert.equal(writer.readRequestsStrict(file).records[0].rowVersion, 5);
    const raceEvents = readEvents(file);
    assert.equal(raceEvents.length, 1, 'patchRequest never writes transition events');
    assert.equal(raceEvents[0].type, 'request.created');
    assertNoLock(file, 'race 2');
  });
});
