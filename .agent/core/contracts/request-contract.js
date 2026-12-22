'use strict';

/**
 * Request contract helper (PHASE 01A).
 *
 * Wraps request.schema.json with:
 * - workflow profile assignment validation (ADR-OPEN-04 mapping);
 * - canonical (new-model) mode: all four status axes required + CS-01..CS-21 consistency check;
 * - legacy mode: stored legacy records validate structurally without requiring the axes.
 *
 * Used by the state machine. Dependency-free and pure.
 */

var validator = require('./validate.js');
var requestSchema = require('./schemas/request.schema.json');
var profiles = require('./workflow-profiles.js');
var consistency = require('./consistency-rules.js');

var REQUEST_KINDS = ['project', 'update', 'hook', 'mode', 'skill', 'other'];
var LEGACY_STATUSES = ['pending', 'awaiting_approval', 'approved', 'rejected', 'running', 'built', 'reviewed', 'done', 'failed'];

var AXES = Object.freeze({
  workflow: 'workflowStatus',
  execution: 'executionStatus',
  review: 'reviewStatus',
  integration: 'integrationStatus'
});
var AXIS_NAMES = [AXES.workflow, AXES.execution, AXES.review, AXES.integration];

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/** True when any of the four canonical axes is present on the record. */
function hasAxes(record) {
  if (!validator.isPlainObject(record)) { return false; }
  return AXIS_NAMES.some(function (name) { return has(record, name); });
}

/** Initial axes for a new request of the given workflow profile (copy). */
function createInitialAxes(profile) {
  return profiles.initialAxes(profile);
}

/** Extract the four axes from a record, or null when absent. */
function getAxes(record) {
  if (!hasAxes(record)) { return null; }
  return {
    workflowStatus: record.workflowStatus,
    executionStatus: record.executionStatus,
    reviewStatus: record.reviewStatus,
    integrationStatus: record.integrationStatus
  };
}

/**
 * Validate a request record.
 * options: { mode: 'auto' | 'legacy' | 'canonical' }
 * - legacy: schema + workflow profile assignment (no axes required).
 * - canonical: schema + profile assignment + all four axes + consistency rules CS-01..CS-21.
 * - auto (default): canonical when any axis is present, otherwise legacy.
 */
function validateRequest(record, options) {
  var opts = validator.isPlainObject(options) ? options : {};
  var requestedMode = opts.mode || 'auto';
  if (['auto', 'legacy', 'canonical'].indexOf(requestedMode) === -1) {
    return {
      valid: false,
      errors: [{ path: '$', keyword: 'options', message: 'mode must be auto, legacy, or canonical' }]
    };
  }
  var schemaResult = validator.validate(requestSchema, record);
  var errors = schemaResult.errors.slice();
  if (!validator.isPlainObject(record)) {
    return { valid: errors.length === 0, errors: errors };
  }
  if (record.workflowProfile !== undefined && REQUEST_KINDS.indexOf(record.kind) !== -1) {
    var assignment = profiles.validateProfileAssignment(record.kind, record.workflowProfile);
    if (!assignment.valid) {
      assignment.errors.forEach(function (message) {
        errors.push({ path: '$.workflowProfile', keyword: 'profile', message: message });
      });
    }
  }
  var canonical = requestedMode === 'canonical' || (requestedMode === 'auto' && hasAxes(record));
  if (requestedMode === 'legacy' && hasAxes(record)) {
    errors.push({ path: '$', keyword: 'mode', message: 'legacy mode does not accept canonical status axes' });
  }
  if (canonical) {
    AXIS_NAMES.forEach(function (name) {
      if (!has(record, name)) {
        errors.push({ path: '$.' + name, keyword: 'required', message: 'canonical request requires all four status axes' });
      }
    });
    if (errors.length === 0) {
      var check = consistency.checkConsistency(record, {});
      if (!check.valid) {
        check.violations.forEach(function (violation) {
          errors.push({ path: '$', keyword: 'consistency', message: violation.rule + ': ' + violation.message });
        });
      }
    }
  }
  return { valid: errors.length === 0, errors: errors };
}

module.exports = {
  REQUEST_KINDS: REQUEST_KINDS,
  LEGACY_STATUSES: LEGACY_STATUSES,
  AXES: AXES,
  AXIS_NAMES: AXIS_NAMES,
  hasAxes: hasAxes,
  createInitialAxes: createInitialAxes,
  getAxes: getAxes,
  validateRequest: validateRequest
};
