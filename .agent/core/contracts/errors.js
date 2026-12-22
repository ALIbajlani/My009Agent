'use strict';

/**
 * Error contract factory and constants (PHASE 01A).
 *
 * Shape (EXECUTION-PARITY-SPEC.md section 8, V2-MASTER-PLAN-REVISED.md section 10):
 *   { code, message, phase, category, recoverable, details, requestId?, executionId? }
 *
 * Dependency-free and pure: no filesystem, network or clock writes.
 */

var validator = require('./validate.js');
var errorSchema = require('./schemas/error.schema.json');

var ERROR_PHASES = ['plan', 'build', 'quality', 'review', 'finish', 'state', 'workspace', 'cli'];
var ERROR_CATEGORIES = ['ENV', 'DEPENDENCY', 'TEST', 'IMPLEMENTATION', 'CONTEXT', 'REQUIREMENTS', 'TIMEOUT'];

/** Standard codes named by the design plus state-machine codes reserved for PHASE 01B/01C/01E. */
var ERROR_CODES = Object.freeze({
  ACK_PLAN_REQUIRED: 'ACK_PLAN_REQUIRED',
  PLAN_HASH_MISMATCH: 'PLAN_HASH_MISMATCH',
  REVIEW_INVALID: 'REVIEW_INVALID',
  REVIEW_BLOCKED: 'REVIEW_BLOCKED',
  REVIEW_STALE: 'REVIEW_STALE',
  QUALITY_FAILED: 'QUALITY_FAILED',
  GIT_ERROR: 'GIT_ERROR',
  WORKSPACE_ERROR: 'WORKSPACE_ERROR',
  MODEL_ERROR: 'MODEL_ERROR',
  CONFLICT: 'CONFLICT',
  INVALID_TRANSITION: 'INVALID_TRANSITION',
  PROFILE_FORBIDDEN: 'PROFILE_FORBIDDEN',
  REJECTED_PLAN_EXECUTION: 'REJECTED_PLAN_EXECUTION',
  ARTIFACT_EVIDENCE_MISSING: 'ARTIFACT_EVIDENCE_MISSING',
  INTEGRATION_EVIDENCE_REQUIRED: 'INTEGRATION_EVIDENCE_REQUIRED',
  LEGACY_RECORD_READ_ONLY: 'LEGACY_RECORD_READ_ONLY',
  CANCELLATION_ORDER: 'CANCELLATION_ORDER',
  CONCURRENCY_CONFLICT: 'CONCURRENCY_CONFLICT',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  NOT_IMPLEMENTED: 'NOT_IMPLEMENTED'
});

var CODE_RE = /^[A-Z][A-Z0-9_]{2,63}$/;
var REQUEST_ID_RE = /^req-[A-Za-z0-9-]+$/;
var EXECUTION_ID_RE = /^exec-[A-Za-z0-9-]+$/;
var MAX_DETAILS_BYTES = 8192;

function assertObject(value, name) {
  if (!validator.isPlainObject(value)) {
    throw new TypeError(name + ' must be a plain object');
  }
}

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function byteLength(value) {
  var json;
  try { json = JSON.stringify(value); } catch (err) { throw new TypeError('error details must be JSON-serializable'); }
  if (json === undefined) { throw new TypeError('error details must be JSON-serializable'); }
  return Buffer.byteLength(json, 'utf8');
}

/**
 * Build a contract-shaped error object. Throws TypeError on invalid input.
 * options: { code, message, phase, category = null, recoverable, details = {}, requestId?, executionId? }
 */
function createError(input) {
  assertObject(input, 'error input');
  if (typeof input.code !== 'string' || !CODE_RE.test(input.code)) {
    throw new TypeError('error code must match ' + CODE_RE);
  }
  if (typeof input.message !== 'string' || input.message.length < 1 || input.message.length > 2000) {
    throw new TypeError('error message must be a non-empty string (max 2000 chars)');
  }
  if (ERROR_PHASES.indexOf(input.phase) === -1) {
    throw new TypeError('error phase must be one of: ' + ERROR_PHASES.join(', '));
  }
  var category = input.category === undefined ? null : input.category;
  if (category !== null && ERROR_CATEGORIES.indexOf(category) === -1) {
    throw new TypeError('error category must be null or one of: ' + ERROR_CATEGORIES.join(', '));
  }
  if (typeof input.recoverable !== 'boolean') {
    throw new TypeError('error recoverable must be a boolean');
  }
  var details = input.details === undefined ? {} : input.details;
  if (!validator.isPlainObject(details)) {
    throw new TypeError('error details must be a plain object');
  }
  var detailsBytes = byteLength(details);
  if (detailsBytes > MAX_DETAILS_BYTES) {
    throw new TypeError('error details exceed ' + MAX_DETAILS_BYTES + ' bytes (got ' + detailsBytes + ')');
  }
  var result = {
    code: input.code,
    message: input.message,
    phase: input.phase,
    category: category,
    recoverable: input.recoverable,
    details: details
  };
  if (has(input, 'requestId') && input.requestId !== null && input.requestId !== undefined) {
    if (typeof input.requestId !== 'string' || !REQUEST_ID_RE.test(input.requestId)) {
      throw new TypeError('error requestId must match ' + REQUEST_ID_RE);
    }
    result.requestId = input.requestId;
  }
  if (has(input, 'executionId')) {
    if (input.executionId === null) {
      result.executionId = null;
    } else if (typeof input.executionId === 'string' && EXECUTION_ID_RE.test(input.executionId)) {
      result.executionId = input.executionId;
    } else {
      throw new TypeError('error executionId must match ' + EXECUTION_ID_RE + ' or be null');
    }
  }
  return result;
}

function validateError(value) {
  return validator.validate(errorSchema, value);
}

function isErrorContract(value) {
  return validateError(value).valid;
}

/**
 * Convert a thrown Error/string into the error contract at a boundary (used from PHASE 01C).
 * options: { phase, code = 'UNKNOWN_ERROR', recoverable = false, requestId?, executionId?, details? }
 */
function fromThrown(thrown, options) {
  var opts = validator.isPlainObject(options) ? options : {};
  if (ERROR_PHASES.indexOf(opts.phase) === -1) {
    throw new TypeError('fromThrown requires a valid phase');
  }
  var message = thrown && typeof thrown.message === 'string' && thrown.message
    ? thrown.message
    : String(thrown === undefined || thrown === null ? 'unknown error' : thrown);
  var input = {
    code: opts.code || 'UNKNOWN_ERROR',
    message: message.slice(0, 2000),
    phase: opts.phase,
    category: opts.category === undefined ? null : opts.category,
    recoverable: opts.recoverable === undefined ? false : opts.recoverable,
    details: opts.details === undefined ? {} : opts.details
  };
  if (opts.requestId !== undefined) { input.requestId = opts.requestId; }
  if (opts.executionId !== undefined) { input.executionId = opts.executionId; }
  return createError(input);
}

module.exports = {
  ERROR_PHASES: ERROR_PHASES,
  ERROR_CATEGORIES: ERROR_CATEGORIES,
  ERROR_CODES: ERROR_CODES,
  MAX_DETAILS_BYTES: MAX_DETAILS_BYTES,
  createError: createError,
  validateError: validateError,
  isErrorContract: isErrorContract,
  fromThrown: fromThrown
};
