'use strict';

/**
 * Normalized execution result contract (PHASE 01A). Shape per EXECUTION-PARITY-SPEC.md section 13.
 *
 * Produced by both serial and parallel strategies from PHASE 01C. Missing values are null or an
 * explicit SKIPPED quality status: no silent omission. Quality statuses are
 * PASS | FAIL | SKIPPED | NOT_APPLICABLE | ERROR and SKIPPED is NOT PASS.
 */

var validator = require('./validate.js');
var executionResultSchema = require('./schemas/execution-result.schema.json');

var EXECUTION_RESULT_STATUSES = ['built', 'failed', 'timed_out', 'cancelled', 'budget_exceeded'];
var STRATEGIES = ['serial', 'parallel'];
var QUALITY_STATUSES = ['PASS', 'FAIL', 'SKIPPED', 'NOT_APPLICABLE', 'ERROR'];
var TASK_STATUSES = ['pending', 'running', 'completed', 'failed', 'skipped', 'cancelled'];
var FAILURE_RESULT_STATUSES = ['failed', 'timed_out', 'budget_exceeded'];

/** True only for PASS. SKIPPED and NOT_APPLICABLE are non-blocking but never count as PASS. */
function isQualityPassing(status) {
  return status === 'PASS';
}

/** FAIL and ERROR block completion of the execution result. */
function isQualityBlocking(status) {
  return status === 'FAIL' || status === 'ERROR';
}

/** PASS, SKIPPED, NOT_APPLICABLE are the only statuses allowed for a built result. */
function isQualityNonBlocking(status) {
  return status === 'PASS' || status === 'SKIPPED' || status === 'NOT_APPLICABLE';
}

function artifactIdentityKey(identity) {
  if (!identity || typeof identity !== 'object') { return null; }
  if (typeof identity.kind !== 'string' || typeof identity.sha !== 'string') { return null; }
  return identity.kind + ':' + identity.sha;
}

function sameArtifactIdentity(a, b) {
  var keyA = artifactIdentityKey(a);
  var keyB = artifactIdentityKey(b);
  return keyA !== null && keyA === keyB;
}

/**
 * Validate a normalized execution result: JSON schema plus semantic invariants:
 * - status=built requires a concrete artifact identity and no error, and no FAIL/ERROR quality rows;
 * - failed/timed_out/budget_exceeded require an error record;
 * - quality statuses must not silently treat SKIPPED as PASS (status enum only allows the five values).
 */
function validateExecutionResult(value) {
  var schemaResult = validator.validate(executionResultSchema, value);
  var errors = schemaResult.errors.slice();
  if (!validator.isPlainObject(value)) {
    return { valid: errors.length === 0, errors: errors };
  }
  var msgs = [];
  if (value.status === 'built') {
    if (!value.identity || !value.identity.identity) {
      msgs.push('status "built" requires a recorded artifact identity');
    }
    if (value.error !== null && value.error !== undefined) {
      msgs.push('status "built" must have error=null');
    }
    if (Array.isArray(value.quality)) {
      value.quality.forEach(function (row, index) {
        if (validator.isPlainObject(row) && (row.status === 'FAIL' || row.status === 'ERROR')) {
          msgs.push('status "built" is incompatible with quality[' + index + '].status=' + row.status);
        }
      });
    }
  }
  if (FAILURE_RESULT_STATUSES.indexOf(value.status) !== -1 && !value.error) {
    msgs.push('status "' + value.status + '" requires an error record');
  }
  msgs.forEach(function (message) {
    errors.push({ path: '$', keyword: 'contract', message: message });
  });
  return { valid: errors.length === 0, errors: errors };
}

function isExecutionResult(value) {
  return validateExecutionResult(value).valid;
}

module.exports = {
  EXECUTION_RESULT_STATUSES: EXECUTION_RESULT_STATUSES,
  STRATEGIES: STRATEGIES,
  QUALITY_STATUSES: QUALITY_STATUSES,
  TASK_STATUSES: TASK_STATUSES,
  FAILURE_RESULT_STATUSES: FAILURE_RESULT_STATUSES,
  isQualityPassing: isQualityPassing,
  isQualityBlocking: isQualityBlocking,
  isQualityNonBlocking: isQualityNonBlocking,
  artifactIdentityKey: artifactIdentityKey,
  sameArtifactIdentity: sameArtifactIdentity,
  validateExecutionResult: validateExecutionResult,
  isExecutionResult: isExecutionResult
};
