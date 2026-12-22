'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const requestContract = require('../../.agent/core/contracts/request-contract.js');
const profiles = require('../../.agent/core/contracts/workflow-profiles.js');

const FIXTURE_DIR = path.join(__dirname, '..', 'fixtures', 'legacy-requests');
const manifest = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'manifest.json'), 'utf8'));

function loadFixture(file) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, file), 'utf8'));
}

test('legacy fixtures: manifest is complete, synthetic and unique', () => {
  assert.equal(manifest.schemaVersion, '1.0');
  assert.equal(manifest.fixtures.length, 18);

  const files = new Set();
  const ids = new Set();
  const allowedInterpretations = [
    'pending', 'awaiting_approval', 'approved', 'rejected', 'running', 'built', 'blocked',
    'reviewed', 'reviewed_unverified', 'failed', 'legacy_completed', 'unknown'
  ];

  manifest.fixtures.forEach((entry) => {
    assert.equal(files.has(entry.file), false, 'duplicate fixture file: ' + entry.file);
    files.add(entry.file);
    assert.equal(profiles.PROFILES.indexOf(entry.expectedProfile) !== -1, true, entry.file);
    assert.equal(allowedInterpretations.indexOf(entry.interpretation) !== -1, true, entry.file + ' interpretation');
    assert.equal(typeof entry.schemaValid, 'boolean', entry.file);

    const fixture = loadFixture(entry.file);
    assert.match(fixture.id, /^req-fixture-/, entry.file + ' id must be synthetic');
    assert.equal(ids.has(fixture.id), false, 'duplicate fixture id: ' + fixture.id);
    ids.add(fixture.id);
    assert.equal(fixture.kind, entry.kind, entry.file);
    assert.equal(fixture.status, entry.status, entry.file);
    if (entry.file === 'legacy-unknown-status.json') {
      assert.equal(entry.interpretation, 'unknown');
      assert.equal(entry.schemaValid, false);
      assert.equal(typeof entry.note, 'string');
    } else {
      assert.equal(entry.schemaValid, true, entry.file);
    }
  });
});

test('legacy fixtures: every fixture validates (or fails) as declared in legacy mode', () => {
  manifest.fixtures.forEach((entry) => {
    const fixture = loadFixture(entry.file);
    const res = requestContract.validateRequest(fixture, { mode: 'legacy' });
    assert.equal(res.valid, entry.schemaValid, entry.file + ' -> ' + JSON.stringify(res.errors));
    if (entry.schemaValid === false) {
      assert.ok(res.errors.some((e) => e.path === '$.status' && e.keyword === 'enum'), entry.file);
    }
    // Auto mode treats axis-less legacy records as legacy records.
    const auto = requestContract.validateRequest(fixture);
    assert.equal(auto.valid, entry.schemaValid, entry.file + ' auto');
    assert.equal(requestContract.hasAxes(fixture), false, entry.file);
  });
});

test('legacy fixtures: kind-based profile classification matches the manifest', () => {
  manifest.fixtures.forEach((entry) => {
    const fixture = loadFixture(entry.file);
    const classified = profiles.classifyRequest(fixture);
    assert.equal(classified.status, 'classified', entry.file);
    assert.equal(classified.profile, entry.expectedProfile, entry.file);
    assert.equal(classified.basis, 'kind_default', entry.file);
  });
});

test('legacy fixtures: reviewed variants cover BLOCKER, OK, NONE and missing verdict', () => {
  const byFile = {};
  manifest.fixtures.forEach((entry) => { byFile[entry.file] = entry; });
  assert.equal(byFile['legacy-reviewed-blocker-project.json'].verdict, 'BLOCKER');
  assert.equal(byFile['legacy-reviewed-blocker-project.json'].interpretation, 'blocked');
  assert.equal(byFile['legacy-reviewed-ok-project.json'].verdict, 'OK');
  assert.equal(byFile['legacy-reviewed-ok-project.json'].interpretation, 'reviewed');
  assert.equal(byFile['legacy-reviewed-none-project.json'].verdict, 'NONE');
  assert.equal(byFile['legacy-reviewed-none-project.json'].interpretation, 'reviewed_unverified');
  assert.equal(byFile['legacy-reviewed-missing-verdict-project.json'].verdict, null);
  assert.equal(byFile['legacy-reviewed-missing-verdict-project.json'].interpretation, 'reviewed_unverified');
});

test('legacy fixtures: done records map to legacy_completed expectations, never merged', () => {
  const done = manifest.fixtures.filter((entry) => entry.status === 'done');
  assert.equal(done.length, 5);
  done.forEach((entry) => {
    assert.equal(entry.interpretation, 'legacy_completed', entry.file);
    const fixture = loadFixture(entry.file);
    assert.equal(fixture.status, 'done');
    assert.notEqual(fixture.status, 'merged');
    assert.equal(Object.prototype.hasOwnProperty.call(fixture, 'integrationStatus'), false, entry.file);
  });
});
