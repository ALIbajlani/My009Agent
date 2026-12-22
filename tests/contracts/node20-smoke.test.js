'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const CONTRACTS_DIR = path.join(ROOT, '.agent', 'core', 'contracts');
const SCHEMAS_DIR = path.join(CONTRACTS_DIR, 'schemas');

test('node20 smoke: index loads all contract modules without side effects', () => {
  const contracts = require('../../.agent/core/contracts/index.js');
  assert.equal(contracts.CONTRACT_VERSION, '1.0');
  assert.equal(typeof contracts.validate.validate, 'function');
  assert.equal(typeof contracts.errors.createError, 'function');
  assert.equal(typeof contracts.events.createEvent, 'function');
  assert.equal(typeof contracts.profiles.classifyRequest, 'function');
  assert.equal(typeof contracts.request.validateRequest, 'function');
  assert.equal(typeof contracts.executionResult.validateExecutionResult, 'function');
  assert.equal(typeof contracts.reviewResult.validateReviewResult, 'function');
  assert.equal(typeof contracts.consistency.checkConsistency, 'function');
  assert.deepEqual(Object.keys(contracts.schemas).sort(), [
    'error', 'event', 'executionResult', 'request', 'reviewResult', 'workflowProfiles'
  ]);
});

test('node20 smoke: all schema documents are JSON draft-07 contract schemas', () => {
  const files = fs.readdirSync(SCHEMAS_DIR).filter((name) => name.endsWith('.schema.json')).sort();
  assert.deepEqual(files, [
    'error.schema.json',
    'event.schema.json',
    'execution-result.schema.json',
    'request.schema.json',
    'review-result.schema.json',
    'workflow-profiles.schema.json'
  ]);
  files.forEach((name) => {
    const schema = JSON.parse(fs.readFileSync(path.join(SCHEMAS_DIR, name), 'utf8'));
    assert.equal(schema.$schema, 'http://json-schema.org/draft-07/schema#', name);
    assert.equal(schema.contractVersion, '1.0', name);
    assert.equal(typeof schema.title, 'string', name);
  });
});

test('node20 smoke: contract modules are dependency-free (relative requires or Node built-ins only)', () => {
  const files = fs.readdirSync(CONTRACTS_DIR).filter((name) => name.endsWith('.js')).sort();
  assert.ok(files.length >= 8, 'expected contract modules');
  const allowedBuiltins = new Set(['crypto']);
  files.forEach((name) => {
    const source = fs.readFileSync(path.join(CONTRACTS_DIR, name), 'utf8');
    const re = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
    let match;
    while ((match = re.exec(source)) !== null) {
      const spec = match[1];
      const ok = spec.startsWith('./') || spec.startsWith('../') || allowedBuiltins.has(spec) || spec.startsWith('node:');
      assert.equal(ok, true, name + ' requires non-contract module: ' + spec);
    }
  });
});

test('node20 smoke: PHASE 01A contracts are not wired into runtime modules', () => {
  const runtimeFiles = [
    path.join(ROOT, '.agent', 'tools', 'worker.js'),
    path.join(ROOT, '.agent', 'tools', 'requests.js'),
    path.join(ROOT, '.agent', 'ui', 'server.js')
  ];
  runtimeFiles.forEach((file) => {
    const source = fs.readFileSync(file, 'utf8');
    assert.equal(source.includes('core/contracts'), false, path.basename(file) + ' must not require contracts in PHASE 01A');
    assert.equal(source.includes("contracts/index"), false, path.basename(file) + ' must not require contract index in PHASE 01A');
  });
});

test('node20 smoke: contract sources avoid ES-only syntax and compile as CommonJS', () => {
  const files = fs.readdirSync(CONTRACTS_DIR).filter((name) => name.endsWith('.js')).sort();
  files.forEach((name) => {
    const source = fs.readFileSync(path.join(CONTRACTS_DIR, name), 'utf8');
    assert.equal(/\bimport\s+/.test(source), false, name + ' uses import');
    assert.equal(/\bexport\s+/.test(source), false, name + ' uses export');
    assert.equal(/\brequire\(['"]node:sqlite['"]\)/.test(source), false, name + ' must not use sqlite');
  });
});

test('node20 smoke: workflow profile config passes its own contract validation', () => {
  const profiles = require('../../.agent/core/contracts/workflow-profiles.js');
  const config = require('../../.agent/core/contracts/workflow-profiles.json');
  const res = profiles.validateProfileConfig(config);
  assert.equal(res.valid, true, JSON.stringify(res.errors));
});
