'use strict';

/**
 * PHASE 01B STEP A (section 12 C): LegacyStateAdapter tests.
 *
 * Synthetic fixtures only (tests/fixtures/legacy-requests, 18 files + manifest).
 * No real request data is read and nothing is ever written to disk.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.js');

const adapter = h.adapter;
const machine = h.machine;
const consistency = require('../../.agent/core/contracts/consistency-rules.js');
const requestContract = require('../../.agent/core/contracts/request-contract.js');
const profiles = require('../../.agent/core/contracts/workflow-profiles.js');

const manifest = h.legacyManifest;
const fixtureFiles = manifest.fixtures.map((entry) => entry.file);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function fixture(name) {
  return h.loadLegacyFixture(name + '.json');
}

function warningCodes(view) {
  return view.legacy.warnings.map((w) => w.code);
}

test('adapter manifest: 18 synthetic fixtures with unique files, statuses and expectations', () => {
  assert.equal(manifest.fixtures.length, 18);
  assert.equal(new Set(fixtureFiles).size, 18);
  const statuses = new Set(manifest.fixtures.map((entry) => entry.status));
  ['pending', 'awaiting_approval', 'approved', 'rejected', 'running', 'built', 'reviewed', 'failed', 'done', 'mystery_legacy_value']
    .forEach((status) => assert.ok(statuses.has(status), 'manifest should cover status ' + status));
  fixtureFiles.forEach((file) => assert.ok(file.endsWith('.json')));
});

test('all 18 fixtures: interpretation matches the manifest, inputs are preserved and never rewritten', () => {
  manifest.fixtures.forEach((entry) => {
    const record = fixture(entry.file.replace(/\.json$/, ''));
    const snapshot = clone(record);
    const view = adapter.adapt(record);

    assert.equal(view.profile, entry.expectedProfile, entry.file + ' profile');
    assert.equal(view.legacy.originalStatus, record.status, entry.file + ' originalStatus');
    assert.equal(view.legacy.interpretation, entry.interpretation, entry.file + ' interpretation');
    assert.equal(view.readOnly, true, entry.file + ' readOnly');
    assert.equal(view.transitionsAllowed, false, entry.file + ' transitionsAllowed');
    assert.ok(Array.isArray(view.legacy.warnings), entry.file + ' warnings array');
    view.legacy.warnings.forEach((w) => {
      assert.equal(typeof w.code, 'string');
      assert.equal(typeof w.message, 'string');
      assert.ok(w.code.length > 0 && w.message.length > 0);
    });

    // Every documented legacy field (and any unknown nested data) is preserved verbatim.
    assert.deepEqual(view.legacy.preservedFields, snapshot, entry.file + ' preservedFields');
    assert.notEqual(view.legacy.preservedFields, record, entry.file + ' preservedFields must be a copy');
    view.legacy.preservedFields.nested = { mutated: true };
    assert.deepEqual(record, snapshot, entry.file + ' input must not change');
    delete view.legacy.preservedFields.nested;

    // Interpretation never mutates the input either; a second call is deterministic.
    assert.deepEqual(adapter.adapt(record), adapter.adapt(record), entry.file + ' deterministic');
    assert.deepEqual(record, snapshot, entry.file + ' record unchanged after adapt');

    if (view.legacy.interpretation === 'unknown') {
      assert.equal(view.axes, null, entry.file + ' unknown interpretation has no axes');
    } else {
      assert.ok(view.axes, entry.file + ' axes expected');
      assert.deepEqual(Object.keys(view.axes).sort(), ['executionStatus', 'integrationStatus', 'reviewStatus', 'workflowStatus']);
      assert.equal(profiles.PROFILES.indexOf(view.profile) !== -1, true);
    }

    // The adapter output satisfies CS-21 and a legacy (axis-less) record is valid legacy schema only.
    assert.deepEqual(consistency.checkRule('CS-21', { readOnly: view.readOnly, transitionsAllowed: view.transitionsAllowed }, {
      adapterOutput: view
    }), [], entry.file + ' CS-21');
    assert.equal(requestContract.hasAxes(record), false, entry.file + ' legacy fixtures have no axes');
  });
});

test('schema compatibility: legacy fixtures validate as legacy, never as canonical, and unknown status is outside the enum', () => {
  manifest.fixtures.forEach((entry) => {
    const record = fixture(entry.file.replace(/\.json$/, ''));
    const legacy = requestContract.validateRequest(record);
    const canonical = requestContract.validateRequest(record, { mode: 'canonical' });
    if (entry.schemaValid) {
      assert.equal(legacy.valid, true, entry.file + ' legacy schema: ' + JSON.stringify(legacy.errors));
    } else {
      assert.equal(legacy.valid, false, entry.file + ' expected legacy schema failure');
    }
    assert.equal(canonical.valid, false, entry.file + ' must not validate as canonical');
  });

  const unknown = fixture('legacy-unknown-status');
  const errors = requestContract.validateRequest(unknown).errors;
  assert.ok(errors.some((e) => /status/.test(e.path || '')), 'unknown status should fail the status enum');
});

test('done: historical completion is legacy_completed, never merged or committed', () => {
  const full = fixture('legacy-done-project');
  const view = adapter.adapt(full);
  assert.equal(view.legacy.interpretation, 'legacy_completed');
  assert.equal(view.axes.workflowStatus, 'legacy_completed');
  assert.equal(view.axes.integrationStatus, 'unknown_legacy');
  assert.equal(view.axes.executionStatus, 'built');
  assert.equal(view.axes.reviewStatus, 'passed');
  assert.ok(warningCodes(view).indexOf('LEGACY_DONE_NOT_MERGED') !== -1);
  assert.notEqual(view.axes.integrationStatus, 'merged');
  assert.notEqual(view.axes.integrationStatus, 'committed');
  assert.notEqual(view.axes.integrationStatus, 'not_integrated');

  // Historical evidence fields stay in preservedFields only; no artifact identity is synthesized.
  assert.equal(full.verdict, 'OK');
  assert.equal(view.legacy.preservedFields.branch, full.branch);
  assert.equal(view.legacy.preservedFields.reviewedTree, full.reviewedTree);
  assert.equal(view.axes.artifact, undefined);

  // Legacy completed records are terminal and read-only for the machine.
  assert.deepEqual(machine.getAllowedTransitions(full), { workflow: [], execution: [], review: [], integration: [] });
  assert.equal(machine.isTerminal(full, 'workflow'), true);
  assert.equal(machine.isTerminal(full, 'integration'), true);
  h.assertFailureShape(machine.transition(full, h.transitionRequest('cancel')), 'LEGACY_RECORD_READ_ONLY', 'CS-14', 'done cancel');

  // Done without evidence: no built inference, explicit warnings, still legacy_completed.
  const bare = fixture('legacy-done-project-no-evidence');
  const bareView = adapter.adapt(bare);
  assert.equal(bareView.legacy.interpretation, 'legacy_completed');
  assert.equal(bareView.axes.workflowStatus, 'legacy_completed');
  assert.equal(bareView.axes.executionStatus, 'not_started');
  assert.equal(bareView.axes.reviewStatus, 'not_reviewed');
  assert.equal(bareView.axes.integrationStatus, 'unknown_legacy');
  assert.ok(warningCodes(bareView).indexOf('LEGACY_DONE_NO_BUILD_EVIDENCE') !== -1);
  assert.ok(warningCodes(bareView).indexOf('LEGACY_DONE_REVIEW_UNVERIFIED') !== -1);

  // Same for legacy update requests (engineering profile without evidence).
  const update = fixture('legacy-done-update');
  const updateView = adapter.adapt(update);
  assert.equal(updateView.profile, 'engineering');
  assert.equal(updateView.legacy.interpretation, 'legacy_completed');
  assert.equal(updateView.axes.executionStatus, 'not_started');
  assert.equal(updateView.axes.integrationStatus, 'unknown_legacy');

  // Documentation done records keep side axes not_applicable.
  ['legacy-done-skill', 'legacy-done-hook'].forEach((name) => {
    const docView = adapter.adapt(fixture(name));
    assert.equal(docView.profile, 'documentation');
    assert.equal(docView.legacy.interpretation, 'legacy_completed');
    assert.deepEqual(docView.axes, {
      workflowStatus: 'legacy_completed', executionStatus: 'not_applicable',
      reviewStatus: 'not_applicable', integrationStatus: 'not_applicable'
    });
    assert.ok(warningCodes(docView).indexOf('LEGACY_DONE_NOT_MERGED') !== -1);
  });
});

test('reviewed: BLOCKER stays blocked, OK keeps evidence without claiming V2 checks, NONE/missing is unverified', () => {
  const blocker = fixture('legacy-reviewed-blocker-project');
  const bView = adapter.adapt(blocker);
  assert.equal(bView.legacy.interpretation, 'blocked');
  assert.equal(bView.axes.workflowStatus, 'approved');
  assert.equal(bView.axes.executionStatus, 'built');
  assert.equal(bView.axes.reviewStatus, 'blocked');
  assert.equal(blocker.verdict, 'BLOCKER');
  assert.equal(warningCodes(bView).indexOf('HISTORICAL_REVIEW_UNVERIFIED'), -1);

  const ok = fixture('legacy-reviewed-ok-project');
  const oView = adapter.adapt(ok);
  assert.equal(oView.legacy.interpretation, 'reviewed');
  assert.equal(oView.axes.reviewStatus, 'passed');
  assert.equal(oView.axes.executionStatus, 'built');
  assert.equal(ok.verdict, 'OK');
  assert.equal(oView.legacy.preservedFields.reviewedTree, ok.reviewedTree);
  assert.ok(warningCodes(oView).indexOf('HISTORICAL_REVIEW_UNVERIFIED') !== -1);
  // The adapter does not synthesize a V2 review result or artifact identity.
  assert.equal(oView.axes.review, undefined);
  assert.equal(oView.axes.artifact, undefined);
  assert.equal(oView.axes.reviewedIdentity, undefined);

  ['legacy-reviewed-none-project', 'legacy-reviewed-missing-verdict-project'].forEach((name) => {
    const rec = fixture(name);
    const v = adapter.adapt(rec);
    assert.equal(v.legacy.interpretation, 'reviewed_unverified', name);
    assert.equal(v.axes.executionStatus, 'built', name);
    assert.equal(v.axes.reviewStatus, 'error', name);
    assert.notEqual(v.axes.reviewStatus, 'passed', name);
    assert.ok(warningCodes(v).indexOf('REVIEW_VERDICT_UNVERIFIED') !== -1, name);
  });
  assert.equal(fixture('legacy-reviewed-none-project').verdict, 'NONE');
  assert.equal(fixture('legacy-reviewed-missing-verdict-project').verdict, undefined);

  // A malformed verdict value is not trusted: unknown interpretation, read-only, no axes.
  const malformed = Object.assign(clone(ok), { verdict: 'MAYBE' });
  const mView = adapter.adapt(malformed);
  assert.equal(mView.legacy.interpretation, 'unknown');
  assert.equal(mView.axes, null);
  assert.equal(mView.readOnly, true);
  assert.ok(warningCodes(mView).indexOf('MALFORMED_VERDICT') !== -1);
});

test('rejected and running: rejection is preserved and running is never auto-resumed', () => {
  ['legacy-rejected-hook', 'legacy-rejected-skill'].forEach((name) => {
    const rec = fixture(name);
    const v = adapter.adapt(rec);
    assert.equal(v.profile, 'documentation');
    assert.equal(v.legacy.interpretation, 'rejected');
    assert.equal(v.axes.workflowStatus, 'rejected');
    assert.equal(v.axes.executionStatus, 'not_applicable');
  });

  const running = fixture('legacy-running-project');
  const rView = adapter.adapt(running);
  assert.equal(rView.legacy.interpretation, 'running');
  assert.equal(rView.axes.workflowStatus, 'approved');
  assert.equal(rView.axes.executionStatus, 'running');
  assert.equal(rView.readOnly, true);
  assert.equal(rView.transitionsAllowed, false);
  assert.ok(warningCodes(rView).indexOf('LEGACY_RUNNING_NOT_RESUMED') !== -1);
  // Original execution fields are preserved verbatim (branch, model, routing, result...).
  assert.equal(rView.legacy.preservedFields.branch, running.branch);
  assert.equal(rView.legacy.preservedFields.model, running.model);
  // Calling the adapter repeatedly stays read-only: no resume/restart side effect exists.
  const again = adapter.adapt(running);
  assert.deepEqual(again, rView);
  assert.equal(adapter.legacyStatusView(running), 'running');
});

test('unknown legacy status: original status preserved, structured warning, read-only, no invented state', () => {
  const unknown = fixture('legacy-unknown-status');
  const snapshot = clone(unknown);
  const view = adapter.adapt(unknown);

  assert.equal(view.legacy.originalStatus, 'mystery_legacy_value');
  assert.equal(view.legacy.interpretation, 'unknown');
  assert.equal(view.axes, null);
  assert.equal(view.readOnly, true);
  assert.equal(view.transitionsAllowed, false);
  assert.equal(view.profile, 'information');
  assert.ok(warningCodes(view).indexOf('UNKNOWN_LEGACY_STATUS') !== -1);
  assert.match(view.legacy.warnings.find((w) => w.code === 'UNKNOWN_LEGACY_STATUS').message, /mystery_legacy_value/);

  // Read-only views never imply success or executability.
  assert.equal(adapter.legacyStatusView(unknown), 'mystery_legacy_value');
  assert.deepEqual(machine.getAllowedTransitions(unknown), { workflow: [], execution: [], review: [], integration: [] });
  assert.deepEqual(machine.isTerminal(unknown),
    { workflow: false, execution: false, review: false, integration: false });
  assert.equal(adapter.adapt(unknown).legacy.preservedFields.status, 'mystery_legacy_value');

  const missingStatus = clone(unknown);
  delete missingStatus.status;
  const missingView = adapter.adapt(missingStatus);
  assert.equal(missingView.legacy.interpretation, 'unknown');
  assert.equal(missingView.axes, null);
  assert.equal(missingView.readOnly, true);
  assert.ok(warningCodes(missingView).indexOf('UNKNOWN_LEGACY_STATUS') !== -1);

  assert.deepEqual(unknown, snapshot);
});

test('unknown legacy fields and nested data are preserved; invalid records and profiles degrade safely', () => {
  const base = fixture('legacy-approved-project');
  const augmented = Object.assign(clone(base), {
    customField: 'keep-me',
    nested: { list: [1, 2, { deep: true }], map: { a: null, b: 'x' } },
    emptyObject: {},
    nullable: null
  });
  const view = adapter.adapt(augmented);
  assert.deepEqual(view.legacy.preservedFields, augmented);
  assert.equal(view.legacy.interpretation, 'approved');
  assert.deepEqual(view.axes, {
    workflowStatus: 'approved', executionStatus: 'not_started', reviewStatus: 'not_reviewed', integrationStatus: 'not_integrated'
  });

  // Invalid profile assignments fall back to the kind-derived profile with a warning.
  const badProfile = Object.assign(clone(base), { workflowProfile: 'documentation' });
  const bpView = adapter.adapt(badProfile);
  assert.equal(bpView.profile, 'engineering');
  assert.ok(warningCodes(bpView).indexOf('PROFILE_ASSIGNMENT_INVALID') !== -1);
  const unknownProfile = Object.assign(clone(base), { workflowProfile: 'custom' });
  const upView = adapter.adapt(unknownProfile);
  assert.equal(upView.profile, 'engineering');
  assert.ok(warningCodes(upView).indexOf('PROFILE_UNKNOWN') !== -1);

  // Unknown kind cannot derive a profile: read-only, no axes.
  const unknownKind = Object.assign(clone(base), { kind: 'mystery-kind' });
  const ukView = adapter.adapt(unknownKind);
  assert.equal(ukView.profile, null);
  assert.equal(ukView.axes, null);
  assert.equal(ukView.readOnly, true);
  assert.ok(warningCodes(ukView).indexOf('PROFILE_UNRESOLVED') !== -1);

  // Non-object input never throws.
  [null, undefined, 'text', 42, []].forEach((value) => {
    const v = adapter.adapt(value);
    assert.equal(v.axes, null);
    assert.equal(v.readOnly, true);
    assert.equal(v.transitionsAllowed, false);
    assert.ok(warningCodes(v).indexOf('INVALID_RECORD') !== -1);
  });

  // Non-engineering profile with a side-axis legacy status warns instead of inventing axes.
  const runningSkill = Object.assign(clone(fixture('legacy-done-skill')), { status: 'running' });
  const rsView = adapter.adapt(runningSkill);
  assert.equal(rsView.profile, 'documentation');
  assert.equal(rsView.axes.executionStatus, 'not_applicable');
  assert.ok(warningCodes(rsView).indexOf('LEGACY_SIDE_AXES_NOT_APPLICABLE') !== -1);
});

test('canonicalizeLegacy: pure copy for live legacy records, refusal for imported/unknown records', () => {
  // Live legacy pending record: axes + profile + rowVersion added, everything else preserved.
  const pending = fixture('legacy-pending-project');
  const snapshot = clone(pending);
  const canon = adapter.canonicalizeLegacy(pending);
  assert.equal(canon.ok, true);
  assert.equal(canon.canonicalized, true);
  assert.equal(canon.interpretation, 'pending');
  assert.equal(canon.record.id, pending.id);
  assert.equal(canon.record.workflowProfile, 'engineering');
  assert.equal(canon.record.workflowStatus, 'pending');
  assert.equal(canon.record.executionStatus, 'not_started');
  assert.equal(canon.record.reviewStatus, 'not_reviewed');
  assert.equal(canon.record.integrationStatus, 'not_integrated');
  assert.equal(canon.record.rowVersion, 0);
  assert.equal(canon.record.status, 'pending');
  Object.keys(pending).forEach((key) => assert.deepEqual(canon.record[key], pending[key], 'field ' + key + ' preserved'));
  assert.deepEqual(pending, snapshot, 'original fixture must not be mutated');
  assert.equal(requestContract.validateRequest(canon.record, { mode: 'canonical' }).valid, true);

  // Unknown fields are carried over into the canonical copy.
  const extra = Object.assign(clone(pending), { customField: { keep: [1, 2, 3] } });
  const extraCanon = adapter.canonicalizeLegacy(extra);
  assert.equal(extraCanon.ok, true);
  assert.deepEqual(extraCanon.record.customField, { keep: [1, 2, 3] });

  // Historical done, unknown status and malformed verdict are refused (never auto-migrated).
  ['legacy-done-project', 'legacy-done-skill', 'legacy-unknown-status', 'legacy-reviewed-missing-verdict-project'].forEach((name) => {
    const record = name === 'legacy-reviewed-missing-verdict-project'
      ? Object.assign(clone(fixture(name)), { verdict: 'MAYBE' })
      : fixture(name);
    const res = adapter.canonicalizeLegacy(record);
    assert.equal(res.ok, false, name);
    assert.equal(res.canonicalized, false, name);
    assert.equal(res.code, 'LEGACY_RECORD_READ_ONLY', name);
    assert.ok(res.message.length > 0);
    assert.ok(Array.isArray(res.warnings));
  });
  const doneRes = adapter.canonicalizeLegacy(fixture('legacy-done-project'));
  assert.equal(doneRes.interpretation, 'legacy_completed');
  assert.ok(doneRes.warnings.some((w) => w.code === 'LEGACY_DONE_NOT_MERGED'));

  // Canonical non-imported record: normalized copy (rowVersion defaulted) and status recomputed.
  const canonical = h.createRecord();
  const fromCanonical = adapter.canonicalizeLegacy(canonical);
  assert.equal(fromCanonical.ok, true);
  assert.equal(fromCanonical.canonicalized, false);
  assert.equal(fromCanonical.interpretation, 'canonical');
  assert.deepEqual(fromCanonical.record, canonical);
  const noVersion = clone(canonical);
  delete noVersion.rowVersion;
  const v = adapter.canonicalizeLegacy(noVersion);
  assert.equal(v.ok, true);
  assert.equal(v.canonicalized, true);
  assert.equal(v.record.rowVersion, 0);
  assert.equal(noVersion.rowVersion, undefined);

  // Imported canonical records and invalid canonical axes are refused.
  const imported = Object.assign(clone(canonical), {
    workflowStatus: 'legacy_completed', executionStatus: 'built', reviewStatus: 'passed',
    integrationStatus: 'unknown_legacy', readOnly: true
  });
  const impRes = adapter.canonicalizeLegacy(imported);
  assert.equal(impRes.ok, false);
  assert.equal(impRes.code, 'LEGACY_RECORD_READ_ONLY');
  const invalidAxes = Object.assign(clone(canonical), { executionStatus: 'bogus' });
  const invRes = adapter.canonicalizeLegacy(invalidAxes);
  assert.equal(invRes.ok, false);
  assert.equal(invRes.code, 'VALIDATION_FAILED');

  // Non-object input.
  assert.equal(adapter.canonicalizeLegacy(null).ok, false);
  assert.equal(adapter.canonicalizeLegacy(null).code, 'VALIDATION_FAILED');
});

test('legacyStatusView: derived compatibility view for canonical axes and untouched legacy status', () => {
  // Legacy records (no axes) return their original stored status untouched, including unknown values.
  manifest.fixtures.forEach((entry) => {
    const record = h.loadLegacyFixture(entry.file);
    if (entry.status === 'mystery_legacy_value') {
      assert.equal(adapter.legacyStatusView(record), 'mystery_legacy_value');
    } else {
      assert.equal(typeof adapter.legacyStatusView(record), 'string', entry.file);
    }
  });
  assert.equal(adapter.legacyStatusView({}), null);
  assert.equal(adapter.legacyStatusView(fixture('legacy-approved-project')), 'approved');

  const base = h.createRecord();
  const withAxes = (axes) => Object.assign(clone(base), axes);
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'pending' })), 'pending');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'planning' })), 'pending');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'awaiting_approval' })), 'awaiting_approval');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved' })), 'approved');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'running' })), 'running');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'validating' })), 'running');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'built' })), 'built');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'built', reviewStatus: 'passed' })), 'reviewed');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'built', reviewStatus: 'blocked' })), 'reviewed');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'built', reviewStatus: 'error' })), 'reviewed');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'failed' })), 'failed');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'timed_out' })), 'failed');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'budget_exceeded' })), 'failed');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'rework', executionStatus: 'failed' })), 'failed');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'rework' })), 'approved');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'rejected' })), 'rejected');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'completed', executionStatus: 'built', reviewStatus: 'passed', integrationStatus: 'committed' })), 'done');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'cancelled', executionStatus: 'cancelled' })), 'cancelled');
  assert.equal(adapter.legacyStatusView(withAxes({ workflowStatus: 'approved', executionStatus: 'cancelled' })), 'cancelled');
  assert.equal(adapter.legacyStatusView(withAxes({
    workflowStatus: 'legacy_completed', executionStatus: 'built', reviewStatus: 'passed', integrationStatus: 'unknown_legacy'
  })), 'done');

  // Canonical record with invalid axes falls back to the stored status string; non-objects yield null.
  const invalid = withAxes({ status: 'custom-view', executionStatus: 'bogus' });
  assert.equal(adapter.legacyStatusView(invalid), 'custom-view');
  assert.equal(adapter.legacyStatusView(null), null);
  assert.equal(adapter.legacyStatusView('text'), null);
  assert.equal(adapter.effectiveStatus(h.started(h.approved(h.planned(h.createRecord())))), 'running');
  assert.equal(adapter.effectiveStatus(h.started(h.approved(h.planned(h.createRecord())))), adapter.legacyStatusView(h.started(h.approved(h.planned(h.createRecord())))));

  // Derived view of every canonical lifecycle state matches the stored compatibility status.
  let record = h.approved(h.planned(h.createRecord()));
  assert.equal(adapter.legacyStatusView(record), 'approved');
  record = h.started(record);
  assert.equal(adapter.legacyStatusView(record), 'running');
  record = h.builtRecord(record);
  assert.equal(adapter.legacyStatusView(record), 'built');
  record = h.reviewedRecord(record, 'OK');
  assert.equal(adapter.legacyStatusView(record), 'reviewed');
  record = h.finishedRecord(record);
  assert.equal(adapter.legacyStatusView(record), 'done');
  assert.equal(record.status, 'done');
});

test('adapter/contract compatibility distinctions are explicit and documented', () => {
  // 1. Legacy fixtures are valid legacy requests but not canonical requests (PHASE 01A schema).
  const built = fixture('legacy-built-project');
  assert.equal(requestContract.validateRequest(built).valid, true);
  const canonicalCheck = requestContract.validateRequest(built, { mode: 'canonical' });
  assert.equal(canonicalCheck.valid, false);
  assert.ok(canonicalCheck.errors.some((e) => /canonical request requires all four status axes/.test(e.message)));

  // 2. The adapter's canonical view for a live legacy record always declares read-only (CS-21).
  const view = adapter.adapt(built);
  assert.equal(view.readOnly, true);
  assert.equal(view.transitionsAllowed, false);
  assert.deepEqual(consistency.checkRule('CS-21', { readOnly: view.readOnly, transitionsAllowed: view.transitionsAllowed }, {
    adapterOutput: view
  }), []);

  // 3. A canonical copy built by canonicalizeLegacy is a lazy bridge, not a fully consistent
  //    canonical record: initial states validate as canonical, while mid-flight historical states
  //    still lack V2 evidence (plan, artifact, review) that only real lifecycle actions can add.
  const pendingCanon = adapter.canonicalizeLegacy(fixture('legacy-pending-project'));
  assert.equal(pendingCanon.ok, true);
  assert.equal(requestContract.validateRequest(pendingCanon.record, { mode: 'canonical' }).valid, true);

  const canon = adapter.canonicalizeLegacy(fixture('legacy-reviewed-ok-project'));
  assert.equal(canon.ok, true);
  assert.equal(canon.record.workflowStatus, 'approved');
  assert.equal(canon.record.reviewStatus, 'passed');
  const canonCheck = requestContract.validateRequest(canon.record, { mode: 'canonical' });
  assert.equal(canonCheck.valid, false);
  const canonMessages = canonCheck.errors.map((e) => e.message).join(' ');
  assert.match(canonMessages, /CS-03/);
  assert.match(canonMessages, /CS-04/);
  assert.match(canonMessages, /CS-05/);
  // Historical OK review stays unverified: no V2 review object is synthesized, so the record
  // must go through real lifecycle actions supplying evidence before completion.
  assert.equal(canon.record.review, undefined);
  const finishAttempt = machine.transition(canon.record, h.transitionRequest('finish', { planCurrentHash: h.HASH_A }));
  assert.equal(finishAttempt.ok, false);
  assert.equal(typeof finishAttempt.error.code, 'string');
  assert.equal(finishAttempt.persisted, false);

  // 4. Historical done records are refused for canonicalization (never silently migrated).
  const done = adapter.canonicalizeLegacy(fixture('legacy-done-project'));
  assert.equal(done.ok, false);
  assert.equal(done.code, 'LEGACY_RECORD_READ_ONLY');
});
