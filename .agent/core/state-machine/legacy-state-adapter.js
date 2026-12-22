'use strict';

/**
 * LegacyStateAdapter (PHASE 01B) - pure, non-destructive interpretation of stored request records.
 *
 * Source of truth: development/STATE-MODEL-V2.md sections 6 and 7.
 *
 * - `adapt(record)` never mutates or writes anything; it returns a read-only interpretation of a
 *   legacy (status-only) or canonical (four-axis) record.
 * - Historical `done` is interpreted as `legacy_completed` and NEVER as merged/committed.
 * - Historical `reviewed` + OK preserves review evidence but never claims V2 quality checks ran.
 * - Unknown legacy statuses and malformed verdicts yield `axes: null` plus structured warnings.
 * - `canonicalizeLegacy(record)` is a pure helper used by the guarded writer before a guarded
 *   lifecycle update: it builds a canonical copy of a live legacy record (all original and unknown
 *   fields preserved). It refuses imported/terminal/unknown records (CS-14).
 * - `legacyStatusView(record)` derives the compatibility status view for API/UI/tests (never persisted
 *   as a source of truth).
 *
 * Pure, dependency-free (except PHASE 01A contract helpers). No I/O, no clock.
 */

var validator = require('../contracts/validate.js');
var profiles = require('../contracts/workflow-profiles.js');
var requestContract = require('../contracts/request-contract.js');
var rules = require('./transition-rules.js');

var SUPPORTED_LEGACY_STATUSES = ['pending', 'awaiting_approval', 'approved', 'rejected', 'running', 'built', 'reviewed', 'done', 'failed'];
var VERDICTS = ['OK', 'BLOCKER', 'NONE'];
var BUILD_EVIDENCE_KEYS = ['branch', 'usage', 'verdict', 'reviewedTree', 'parallelCommit'];
var AXIS_FIELDS = ['workflowStatus', 'executionStatus', 'reviewStatus', 'integrationStatus'];

function deepClone(value) {
  if (value === undefined) { return undefined; }
  return JSON.parse(JSON.stringify(value));
}

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function warning(code, message) {
  return { code: code, message: message };
}

function hasEvidenceValue(value) {
  if (value === undefined || value === null) { return false; }
  if (typeof value === 'string') { return value.length > 0; }
  if (Array.isArray(value)) { return value.length > 0; }
  return true;
}

function resolveProfile(record) {
  var warnings = [];
  var kindValid = profiles.KINDS.indexOf(record.kind) !== -1;
  var explicit = record.workflowProfile;
  if (typeof explicit === 'string') {
    if (profiles.PROFILES.indexOf(explicit) !== -1) {
      if (!kindValid || profiles.validateProfileAssignment(record.kind, explicit).valid) {
        return { profile: explicit, warnings: warnings };
      }
      warnings.push(warning('PROFILE_ASSIGNMENT_INVALID', 'workflowProfile "' + explicit + '" is not allowed for kind "' + record.kind + '"; profile derived from kind instead'));
    } else {
      warnings.push(warning('PROFILE_UNKNOWN', 'workflowProfile "' + explicit + '" is not a known profile; profile derived from kind instead'));
    }
  }
  var derived = kindValid ? profiles.deriveProfile(record.kind) : null;
  if (!derived) {
    warnings.push(warning('PROFILE_UNRESOLVED', 'unable to derive a workflow profile from kind ' + JSON.stringify(record.kind)));
  }
  return { profile: derived, warnings: warnings };
}

function validateCanonicalAxes(record) {
  var messages = [];
  AXIS_FIELDS.forEach(function (field) {
    var axis = rules.normalizeAxis(field);
    if (!has(record, field)) {
      messages.push(field + ' is missing');
    } else if (!rules.isValueValid(axis, record[field])) {
      messages.push(field + ' has invalid value ' + JSON.stringify(record[field]));
    }
  });
  return { valid: messages.length === 0, message: messages.join('; ') };
}

function sideAxes(profile, execution, review, integration) {
  if (profile === 'engineering') {
    return {
      executionStatus: execution,
      reviewStatus: review,
      integrationStatus: integration
    };
  }
  return { executionStatus: 'not_applicable', reviewStatus: 'not_applicable', integrationStatus: 'not_applicable' };
}

function nonEngineeringSideWarning(status, profile) {
  return warning(
    'LEGACY_SIDE_AXES_NOT_APPLICABLE',
    'legacy status "' + status + '" has no execution/review/integration meaning for the ' + profile + ' profile; side axes set not_applicable (CS-01)'
  );
}

function legacyAxesFor(record, status, profile) {
  var eng = profile === 'engineering';
  var warnings = [];
  var axes;

  if (status === 'pending') {
    return { interpretation: 'pending', axes: Object.assign({ workflowStatus: 'pending' }, sideAxes(profile, 'not_started', 'not_reviewed', 'not_integrated')), warnings: warnings };
  }
  if (status === 'awaiting_approval') {
    return { interpretation: 'awaiting_approval', axes: Object.assign({ workflowStatus: 'awaiting_approval' }, sideAxes(profile, 'not_started', 'not_reviewed', 'not_integrated')), warnings: warnings };
  }
  if (status === 'approved') {
    return { interpretation: 'approved', axes: Object.assign({ workflowStatus: 'approved' }, sideAxes(profile, 'not_started', 'not_reviewed', 'not_integrated')), warnings: warnings };
  }
  if (status === 'rejected') {
    return { interpretation: 'rejected', axes: Object.assign({ workflowStatus: 'rejected' }, sideAxes(profile, 'not_started', 'not_reviewed', 'not_integrated')), warnings: warnings };
  }
  if (status === 'running') {
    if (!eng) { warnings.push(nonEngineeringSideWarning(status, profile)); }
    warnings.push(warning('LEGACY_RUNNING_NOT_RESUMED', 'historical running execution is preserved read-only; it is not automatically resumed or restarted'));
    return { interpretation: 'running', axes: Object.assign({ workflowStatus: 'approved' }, sideAxes(profile, 'running', 'not_reviewed', 'not_integrated')), warnings: warnings };
  }
  if (status === 'built') {
    if (!eng) { warnings.push(nonEngineeringSideWarning(status, profile)); }
    return { interpretation: 'built', axes: Object.assign({ workflowStatus: 'approved' }, sideAxes(profile, 'built', 'not_reviewed', 'not_integrated')), warnings: warnings };
  }
  if (status === 'failed') {
    if (!eng) { warnings.push(nonEngineeringSideWarning(status, profile)); }
    if (!validator.isPlainObject(record.error)) {
      warnings.push(warning('LEGACY_FAILURE_WITHOUT_ERROR_CONTRACT', 'historical failure is preserved read-only; no V2 error contract record exists'));
    }
    return { interpretation: 'failed', axes: Object.assign({ workflowStatus: 'approved' }, sideAxes(profile, 'failed', 'not_reviewed', 'not_integrated')), warnings: warnings };
  }
  if (status === 'reviewed') {
    var verdict = record.verdict;
    if (verdict !== undefined && verdict !== null && verdict !== '' && VERDICTS.indexOf(verdict) === -1) {
      warnings.push(warning('MALFORMED_VERDICT', 'reviewed request has malformed verdict ' + JSON.stringify(verdict) + '; expected OK, BLOCKER, or NONE'));
      return { interpretation: 'unknown', axes: null, warnings: warnings };
    }
    if (!eng) { warnings.push(nonEngineeringSideWarning(status, profile)); }
    if (verdict === 'OK') {
      warnings.push(warning('HISTORICAL_REVIEW_UNVERIFIED', 'historical review verdict OK is preserved verbatim; no V2 review identity or quality checks were run and no artifact identity is synthesized'));
      return { interpretation: 'reviewed', axes: Object.assign({ workflowStatus: 'approved' }, sideAxes(profile, 'built', 'passed', 'not_integrated')), warnings: warnings };
    }
    if (verdict === 'BLOCKER') {
      return { interpretation: 'blocked', axes: Object.assign({ workflowStatus: 'approved' }, sideAxes(profile, 'built', 'blocked', 'not_integrated')), warnings: warnings };
    }
    warnings.push(warning('REVIEW_VERDICT_UNVERIFIED', 'reviewed request has verdict NONE/missing; interpreted as reviewStatus=error (unverified), never passed'));
    return { interpretation: 'reviewed_unverified', axes: Object.assign({ workflowStatus: 'approved' }, sideAxes(profile, 'built', 'error', 'not_integrated')), warnings: warnings };
  }
  if (status === 'done') {
    warnings.push(warning('LEGACY_DONE_NOT_MERGED', 'historical done is interpreted as legacy_completed; it never implies merged or committed'));
    if (!eng) {
      axes = { workflowStatus: 'legacy_completed', executionStatus: 'not_applicable', reviewStatus: 'not_applicable', integrationStatus: 'not_applicable' };
      return { interpretation: 'legacy_completed', axes: axes, warnings: warnings };
    }
    var hasBuildEvidence = BUILD_EVIDENCE_KEYS.some(function (key) { return hasEvidenceValue(record[key]); });
    var execution = hasBuildEvidence ? 'built' : 'not_started';
    var review = record.verdict === 'OK' ? 'passed' : 'not_reviewed';
    if (!hasBuildEvidence) {
      warnings.push(warning('LEGACY_DONE_NO_BUILD_EVIDENCE', 'historical done has no build/review evidence; executionStatus=not_started'));
    }
    if (review !== 'passed') {
      warnings.push(warning('LEGACY_DONE_REVIEW_UNVERIFIED', 'historical done has no parseable OK verdict; reviewStatus=not_reviewed'));
    }
    axes = { workflowStatus: 'legacy_completed', executionStatus: execution, reviewStatus: review, integrationStatus: 'unknown_legacy' };
    return { interpretation: 'legacy_completed', axes: axes, warnings: warnings };
  }
  return { interpretation: 'unknown', axes: null, warnings: warnings };
}

/**
 * Interpret a stored request record without modifying it.
 * Returns: { profile, legacy: { originalStatus, interpretation, preservedFields, warnings },
 *            axes: {workflowStatus, executionStatus, reviewStatus, integrationStatus} | null,
 *            readOnly, transitionsAllowed }
 */
function adapt(record) {
  var preserved = deepClone(record);
  if (!validator.isPlainObject(record)) {
    return {
      profile: null,
      legacy: {
        originalStatus: null,
        interpretation: 'unknown',
        preservedFields: preserved,
        warnings: [warning('INVALID_RECORD', 'request record must be a plain object')]
      },
      axes: null,
      readOnly: true,
      transitionsAllowed: false
    };
  }
  var profileInfo = resolveProfile(record);
  var profile = profileInfo.profile;
  var warnings = profileInfo.warnings.slice();
  var originalStatus = record.status === undefined ? null : record.status;

  if (requestContract.hasAxes(record)) {
    if (!profile) {
      return {
        profile: null,
        legacy: { originalStatus: originalStatus, interpretation: 'unknown', preservedFields: preserved, warnings: warnings },
        axes: null,
        readOnly: true,
        transitionsAllowed: false
      };
    }
    var axisCheck = validateCanonicalAxes(record);
    if (!axisCheck.valid) {
      warnings.push(warning('INVALID_STATUS_AXES', 'canonical record has invalid status axes: ' + axisCheck.message));
      return {
        profile: profile,
        legacy: { originalStatus: originalStatus, interpretation: 'unknown', preservedFields: preserved, warnings: warnings },
        axes: null,
        readOnly: true,
        transitionsAllowed: false
      };
    }
    var axes = {
      workflowStatus: record.workflowStatus,
      executionStatus: record.executionStatus,
      reviewStatus: record.reviewStatus,
      integrationStatus: record.integrationStatus
    };
    var imported = record.readOnly === true || axes.workflowStatus === 'legacy_completed' || axes.integrationStatus === 'unknown_legacy';
    var interpretation;
    if (axes.workflowStatus === 'legacy_completed') {
      interpretation = 'legacy_completed';
    } else if (axes.integrationStatus === 'unknown_legacy') {
      interpretation = 'unknown_legacy';
    } else if (imported) {
      interpretation = 'read_only';
    } else {
      interpretation = legacyStatusView(record) || 'unknown';
    }
    return {
      profile: profile,
      legacy: { originalStatus: originalStatus, interpretation: interpretation, preservedFields: preserved, warnings: warnings },
      axes: axes,
      readOnly: imported,
      transitionsAllowed: !imported
    };
  }

  if (typeof record.status !== 'string' || SUPPORTED_LEGACY_STATUSES.indexOf(record.status) === -1) {
    warnings.push(warning('UNKNOWN_LEGACY_STATUS', 'legacy status ' + JSON.stringify(record.status) + ' is not a supported legacy status; record kept read-only with no executable interpretation'));
    return {
      profile: profile,
      legacy: { originalStatus: originalStatus, interpretation: 'unknown', preservedFields: preserved, warnings: warnings },
      axes: null,
      readOnly: true,
      transitionsAllowed: false
    };
  }
  if (!profile) {
    return {
      profile: null,
      legacy: { originalStatus: originalStatus, interpretation: 'unknown', preservedFields: preserved, warnings: warnings },
      axes: null,
      readOnly: true,
      transitionsAllowed: false
    };
  }
  var mapped = legacyAxesFor(record, record.status, profile);
  return {
    profile: profile,
    legacy: {
      originalStatus: originalStatus,
      interpretation: mapped.interpretation,
      preservedFields: preserved,
      warnings: warnings.concat(mapped.warnings)
    },
    axes: mapped.axes,
    readOnly: true,
    transitionsAllowed: false
  };
}

/**
 * Derived compatibility status view (STATE-MODEL-V2.md section 7). Never a source of truth.
 * Legacy records (no axes): the original stored status is returned untouched.
 * Canonical records: mapped from the four axes.
 */
function legacyStatusView(record) {
  if (!validator.isPlainObject(record)) { return null; }
  if (requestContract.hasAxes(record)) {
    var check = validateCanonicalAxes(record);
    if (check.valid) {
      var wf = record.workflowStatus;
      var ex = record.executionStatus;
      var rv = record.reviewStatus;
      if (wf === 'legacy_completed') { return 'done'; }
      if (wf === 'cancelled' || ex === 'cancelled') { return 'cancelled'; }
      if (rules.FAILED_EXECUTION.indexOf(ex) !== -1) { return 'failed'; }
      if (wf === 'pending' || wf === 'planning') { return 'pending'; }
      if (wf === 'awaiting_approval') { return 'awaiting_approval'; }
      if (wf === 'rejected') { return 'rejected'; }
      if (wf === 'completed') { return 'done'; }
      if (ex === 'running' || ex === 'validating') { return 'running'; }
      if (wf === 'approved' || wf === 'rework') {
        if (ex === 'built') {
          if (rv === 'passed' || rv === 'blocked' || rv === 'error') { return 'reviewed'; }
          return 'built';
        }
        return 'approved';
      }
    }
  }
  return typeof record.status === 'string' ? record.status : null;
}

function effectiveStatus(record) {
  return legacyStatusView(record);
}

function readOnlyFailure(code, message, interpretation, warnings) {
  return {
    ok: false,
    canonicalized: false,
    code: code,
    message: message,
    interpretation: interpretation,
    warnings: warnings || []
  };
}

/**
 * Build a canonical copy of a live legacy request record for a guarded lifecycle update.
 * Pure: the original record is never modified; all original and unknown fields are preserved.
 *
 * - Records with axes: returned as a normalized clone (rowVersion defaulted to 0).
 * - Legacy live records: status interpreted through `adapt`, axes + workflowProfile + rowVersion
 *   added on top of a deep clone of the original fields.
 * - Imported/terminal/unknown records (done, unknown status, legacy_completed, unknown_legacy,
 *   readOnly) are refused with LEGACY_RECORD_READ_ONLY (CS-14 / CS-21).
 */
function canonicalizeLegacy(record) {
  if (!validator.isPlainObject(record)) {
    return readOnlyFailure('VALIDATION_FAILED', 'request record must be a plain object', null, []);
  }
  if (requestContract.hasAxes(record)) {
    if (record.readOnly === true || record.workflowStatus === 'legacy_completed' || record.integrationStatus === 'unknown_legacy') {
      return readOnlyFailure('LEGACY_RECORD_READ_ONLY', 'imported legacy records are read-only (CS-14); no lifecycle transition is allowed', record.workflowStatus === 'legacy_completed' ? 'legacy_completed' : 'read_only', []);
    }
    var axisCheck = validateCanonicalAxes(record);
    if (!axisCheck.valid) {
      return readOnlyFailure('VALIDATION_FAILED', 'canonical record has invalid status axes: ' + axisCheck.message, 'unknown', []);
    }
    var out = deepClone(record);
    var changed = false;
    if (!(typeof out.rowVersion === 'number' && Number.isInteger(out.rowVersion) && out.rowVersion >= 0)) {
      out.rowVersion = 0;
      changed = true;
    }
    if (!out.workflowProfile) {
      var derivedProfile = profiles.KINDS.indexOf(out.kind) !== -1 ? profiles.deriveProfile(out.kind) : null;
      if (derivedProfile) {
        out.workflowProfile = derivedProfile;
        changed = true;
      }
    }
    out.status = legacyStatusView(out);
    return { ok: true, canonicalized: changed, record: out, interpretation: 'canonical', warnings: [] };
  }

  var view = adapt(record);
  if (view.axes === null) {
    var codes = view.legacy.warnings.map(function (w) { return w.code; }).join(', ');
    return readOnlyFailure('LEGACY_RECORD_READ_ONLY', 'legacy record cannot be canonicalized (' + (codes || 'unknown legacy state') + '); it stays read-only', view.legacy.interpretation, view.legacy.warnings);
  }
  if (view.legacy.interpretation === 'legacy_completed') {
    return readOnlyFailure('LEGACY_RECORD_READ_ONLY', 'legacy done records are historical completion (legacy_completed, CS-14); they are read-only and are never migrated automatically', 'legacy_completed', view.legacy.warnings);
  }
  var canonical = deepClone(record);
  if (!canonical.workflowProfile) { canonical.workflowProfile = view.profile; }
  canonical.workflowStatus = view.axes.workflowStatus;
  canonical.executionStatus = view.axes.executionStatus;
  canonical.reviewStatus = view.axes.reviewStatus;
  canonical.integrationStatus = view.axes.integrationStatus;
  if (!(typeof canonical.rowVersion === 'number' && Number.isInteger(canonical.rowVersion) && canonical.rowVersion >= 0)) {
    canonical.rowVersion = 0;
  }
  canonical.status = legacyStatusView(canonical);
  return { ok: true, canonicalized: true, record: canonical, interpretation: view.legacy.interpretation, warnings: view.legacy.warnings };
}

module.exports = {
  SUPPORTED_LEGACY_STATUSES: SUPPORTED_LEGACY_STATUSES,
  VERDICTS: VERDICTS,
  adapt: adapt,
  legacyStatusView: legacyStatusView,
  effectiveStatus: effectiveStatus,
  canonicalizeLegacy: canonicalizeLegacy,
  deepClone: deepClone
};
