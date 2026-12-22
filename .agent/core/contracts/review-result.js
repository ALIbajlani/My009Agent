'use strict';

/**
 * Review result contract (PHASE 01A).
 *
 * Structured result (EXECUTION-PARITY-SPEC.md section 10):
 *   { verdict: 'OK'|'BLOCKER', summary, issues[], requirements[], reviewedIdentity }
 *
 * Legacy fallback: the first output line `VERDICT: OK|BLOCKER` remains a declared compatible format.
 * Parsing is intentionally NOT implemented here (PHASE 01E); this module only declares the contract.
 * Missing or invalid review output maps to reviewStatus=error (never passed) per CS-07.
 */

var validator = require('./validate.js');
var reviewSchema = require('./schemas/review-result.schema.json');

var REVIEW_VERDICTS = ['OK', 'BLOCKER'];
var ISSUE_SEVERITIES = ['blocker', 'major', 'minor'];
var REQUIREMENT_STATUSES = ['met', 'not_met', 'unclear'];
var REVIEW_FORMATS = ['structured', 'legacy_first_line'];

/** Declared legacy fallback: only the first line counts; the verdict quoted later must not decide. */
var LEGACY_VERDICT_LINE_PATTERN = /^\s*VERDICT:\s*(OK|BLOCKER)\b/;
var LEGACY_VERDICT_FALLBACK = Object.freeze({
  format: 'legacy_first_line',
  source: '.agent/state/reviews/<id>.md',
  firstLineOnly: true,
  pattern: String(LEGACY_VERDICT_LINE_PATTERN),
  missingVerdictMeans: 'error',
  invalidVerdictMeans: 'error',
  notes: 'Parser lives in PHASE 01E. A missing/invalid verdict maps to reviewStatus=error, never passed.'
});

function validateReviewResult(value) {
  return validator.validate(reviewSchema, value);
}

function isReviewResult(value) {
  return validateReviewResult(value).valid;
}

/** Build a validated structured review result. issues/requirements default to []. Throws TypeError on invalid input. */
function createReviewResult(input) {
  if (!validator.isPlainObject(input)) {
    throw new TypeError('review result input must be a plain object');
  }
  var result = {
    schemaVersion: '1.0',
    verdict: input.verdict,
    summary: input.summary,
    issues: input.issues === undefined ? [] : input.issues,
    requirements: input.requirements === undefined ? [] : input.requirements,
    reviewedIdentity: input.reviewedIdentity
  };
  if (input.format !== undefined) { result.format = input.format; }
  var check = validateReviewResult(result);
  if (!check.valid) {
    throw new TypeError('invalid review result: ' + check.errors.map(function (e) { return e.path + ' ' + e.message; }).join('; '));
  }
  return result;
}

module.exports = {
  REVIEW_VERDICTS: REVIEW_VERDICTS,
  ISSUE_SEVERITIES: ISSUE_SEVERITIES,
  REQUIREMENT_STATUSES: REQUIREMENT_STATUSES,
  REVIEW_FORMATS: REVIEW_FORMATS,
  LEGACY_VERDICT_LINE_PATTERN: LEGACY_VERDICT_LINE_PATTERN,
  LEGACY_VERDICT_FALLBACK: LEGACY_VERDICT_FALLBACK,
  validateReviewResult: validateReviewResult,
  isReviewResult: isReviewResult,
  createReviewResult: createReviewResult
};
