'use strict';

/**
 * Lifecycle actions (PHASE 01B) - pure expansion of named lifecycle operations into the approved
 * per-axis transition tables (STATE-MODEL-V2.md section 3), action patches and structured problems.
 *
 * Every axis edge an action performs is checked against transition-rules.js (table + profile
 * restrictions). Cross-axis invariants (CS-01..CS-21) are NOT duplicated here; the state machine runs
 * consistency-rules.js on the resulting record. Actions only perform the evidence checks that are
 * required to build the evidence patch (plan hashes, artifact shape, review result, error contract).
 *
 * Pure: the original record is never mutated. No I/O, no clock.
 */

var validator = require('../contracts/validate.js');
var errorsContract = require('../contracts/errors.js');
var rules = require('./transition-rules.js');

var HEX_RE = /^[0-9a-f]{40,64}$/;
var HASH64_RE = /^[0-9a-f]{64}$/;
var EXECUTION_ID_RE = /^exec-[A-Za-z0-9-]+$/;

function isPlain(value) {
  return validator.isPlainObject(value);
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function clone(value) {
  if (value === undefined) { return undefined; }
  return JSON.parse(JSON.stringify(value));
}

function fail(sim, code, message, extra) {
  var problem = { code: code, message: message };
  if (isPlain(extra)) {
    Object.keys(extra).forEach(function (key) { problem[key] = extra[key]; });
  }
  sim.problems.push(problem);
  return false;
}

/** Input lookup: top-level request field first, then request.patch. */
function inputOf(request, key) {
  if (request && request[key] !== undefined) { return request[key]; }
  if (request && isPlain(request.patch) && request.patch[key] !== undefined) { return request.patch[key]; }
  return undefined;
}

/** Perform a single axis edge after checking table, imported-only targets and profile restrictions. */
function move(sim, axis, to) {
  var field = rules.AXIS_FIELDS[axis];
  var from = sim.axes[field];
  if (!rules.isValueValid(axis, to)) {
    return fail(sim, 'VALIDATION_FAILED', 'unknown ' + axis + ' target status ' + JSON.stringify(to), { axis: axis, from: from, to: to });
  }
  var importedOnly = rules.IMPORTED_ONLY_VALUES[axis];
  if (importedOnly && importedOnly.indexOf(to) !== -1) {
    return fail(sim, 'INVALID_TRANSITION', to + ' is imported-only and cannot be produced by a transition (CS-14)', { axis: axis, from: from, to: to });
  }
  var restriction = rules.profileRestriction(axis, from, to, sim.profile);
  if (restriction) {
    return fail(sim, 'PROFILE_FORBIDDEN', restriction.message, { axis: axis, from: from, to: to, rule: 'PROFILE' });
  }
  if (!rules.edgeExists(axis, from, to)) {
    return fail(sim, 'INVALID_TRANSITION', 'invalid transition: ' + axis + ' ' + from + ' -> ' + to + ' is not in the approved transition table', { axis: axis, from: from, to: to });
  }
  sim.axes[field] = to;
  sim.transitions.push({ axis: axis, from: from, to: to });
  return true;
}

function isEng(sim) {
  return sim.profile === 'engineering';
}

function requireEng(sim, label) {
  if (isEng(sim)) { return true; }
  return fail(sim, 'PROFILE_FORBIDDEN', label + ' is not available for the ' + String(sim.profile) + ' profile (execution/review/integration are fixed not_applicable)');
}

function trimPlan(plan, status) {
  var out = { version: plan.version, status: status, contentHash: plan.contentHash };
  if (plan.currentHash !== undefined) { out.currentHash = plan.currentHash; }
  if (plan.planId !== undefined) { out.planId = plan.planId; }
  return out;
}

function rejectPlanStatusProblem(sim, plan, label) {
  if (plan.status === 'rejected' || plan.status === 'superseded') {
    return fail(sim, 'REJECTED_PLAN_EXECUTION', label + ': plan version status is ' + plan.status + '; rejected or superseded plan versions cannot execute (CS-03, CS-13)');
  }
  return fail(sim, 'VALIDATION_FAILED', label + ': engineering execution requires an approved plan version (CS-03); current plan status is ' + String(plan.status));
}

/**
 * Verify the plan gate (CS-03) for an execution-related action.
 * When the record has no plan object yet (live legacy records lazily canonicalized), an external
 * evidence bridge `request.plan = { contentHash, currentHash? }` is accepted iff the hashes match.
 */
function ensurePlanForExecution(sim, request, allowAdopt) {
  var existing = sim.record.plan;
  var provided = inputOf(request, 'plan');
  if (isPlain(existing)) {
    if (existing.status !== 'approved') {
      return rejectPlanStatusProblem(sim, existing, 'plan gate');
    }
    if (typeof existing.contentHash !== 'string' || !HASH64_RE.test(existing.contentHash)) {
      return fail(sim, 'VALIDATION_FAILED', 'approved plan contentHash is missing or not a sha256 hex string (CS-03)');
    }
    if (provided !== undefined && isPlain(provided) && provided.contentHash !== undefined && provided.contentHash !== existing.contentHash) {
      return fail(sim, 'PLAN_HASH_MISMATCH', 'plan evidence contentHash ' + String(provided.contentHash) + ' does not match the approved plan contentHash ' + existing.contentHash + ' (CS-03)');
    }
    var current;
    if (request.planCurrentHash !== undefined) {
      current = request.planCurrentHash;
    } else if (isPlain(provided) && provided.currentHash !== undefined) {
      current = provided.currentHash;
    } else if (existing.currentHash !== undefined) {
      current = existing.currentHash;
    } else {
      current = null;
    }
    if (typeof current !== 'string' || !HASH64_RE.test(current)) {
      return fail(sim, 'VALIDATION_FAILED', 'current plan hash is required to verify the plan gate (CS-03)');
    }
    if (current !== existing.contentHash) {
      return fail(sim, 'PLAN_HASH_MISMATCH', 'current plan hash ' + current + ' does not match approved plan contentHash ' + existing.contentHash + ' (CS-03)');
    }
    var plan = { version: isInt(existing.version) && existing.version >= 1 ? existing.version : 1, status: 'approved', contentHash: existing.contentHash, currentHash: current };
    if (existing.planId !== undefined) { plan.planId = existing.planId; }
    sim.patch.plan = plan;
    return true;
  }
  if (!allowAdopt || !isPlain(provided)) {
    return fail(sim, 'VALIDATION_FAILED', 'engineering execution requires approved plan version evidence (CS-03)');
  }
  if (provided.status !== undefined && provided.status !== 'approved') {
    return rejectPlanStatusProblem(sim, provided, 'plan gate');
  }
  if (typeof provided.contentHash !== 'string' || !HASH64_RE.test(provided.contentHash)) {
    return fail(sim, 'VALIDATION_FAILED', 'plan evidence contentHash must be a sha256 hex string (CS-03)');
  }
  var cur = request.planCurrentHash !== undefined
    ? request.planCurrentHash
    : (provided.currentHash !== undefined ? provided.currentHash : provided.contentHash);
  if (typeof cur !== 'string' || !HASH64_RE.test(cur)) {
    return fail(sim, 'VALIDATION_FAILED', 'current plan hash must be a sha256 hex string (CS-03)');
  }
  if (cur !== provided.contentHash) {
    return fail(sim, 'PLAN_HASH_MISMATCH', 'current plan hash ' + cur + ' does not match the provided plan contentHash ' + provided.contentHash + ' (CS-03)');
  }
  var adopted = { version: isInt(provided.version) && provided.version >= 1 ? provided.version : 1, status: 'approved', contentHash: provided.contentHash, currentHash: cur };
  if (provided.planId !== undefined) {
    if (typeof provided.planId !== 'string' || !provided.planId) {
      return fail(sim, 'VALIDATION_FAILED', 'plan.planId must be a non-empty string');
    }
    adopted.planId = provided.planId;
  }
  sim.patch.plan = adopted;
  return true;
}

/** Approval-time plan acknowledgement check (approve action). */
function approvePlanGate(sim, request) {
  var provided = inputOf(request, 'plan');
  if (!isEng(sim) && provided === undefined) { return true; }
  var source = provided !== undefined ? provided : (isPlain(sim.record.plan) ? sim.record.plan : null);
  if (!source) {
    return fail(sim, 'ACK_PLAN_REQUIRED', 'approval requires plan evidence {contentHash} for engineering requests (CS-03)');
  }
  if (!isPlain(source)) {
    return fail(sim, 'VALIDATION_FAILED', 'plan evidence must be an object {contentHash, currentHash?}');
  }
  if (typeof source.contentHash !== 'string' || !HASH64_RE.test(source.contentHash)) {
    return fail(sim, 'VALIDATION_FAILED', 'plan contentHash must be a sha256 hex string (CS-03)');
  }
  var current = source.currentHash === undefined ? (provided !== undefined ? source.contentHash : undefined) : source.currentHash;
  if (typeof current !== 'string' || !HASH64_RE.test(current)) {
    return fail(sim, 'VALIDATION_FAILED', 'current plan hash is required to verify the plan gate (CS-03)');
  }
  if (current !== source.contentHash) {
    return fail(sim, 'PLAN_HASH_MISMATCH', 'plan content changed before approval: current hash ' + current + ' does not match acknowledged hash ' + source.contentHash + ' (CS-03)');
  }
  if (isPlain(sim.record.plan) && typeof sim.record.plan.contentHash === 'string' && sim.record.plan.contentHash !== source.contentHash) {
    return fail(sim, 'PLAN_HASH_MISMATCH', 'approval hash ' + source.contentHash + ' does not match the submitted plan version hash ' + sim.record.plan.contentHash + '; resubmit the plan for approval');
  }
  var version = isInt(source.version) && source.version >= 1
    ? source.version
    : (isPlain(sim.record.plan) && isInt(sim.record.plan.version) && sim.record.plan.version >= 1 ? sim.record.plan.version : 1);
  var plan = { version: version, status: 'approved', contentHash: source.contentHash, currentHash: current };
  var planId = source.planId !== undefined ? source.planId : (isPlain(sim.record.plan) ? sim.record.plan.planId : undefined);
  if (planId !== undefined) {
    if (typeof planId !== 'string' || !planId) {
      return fail(sim, 'VALIDATION_FAILED', 'plan.planId must be a non-empty string');
    }
    plan.planId = planId;
  }
  sim.patch.plan = plan;
  return true;
}

function normalizeArtifact(value) {
  if (!isPlain(value)) { return { ok: false, message: 'artifact record is missing or not an object' }; }
  if (typeof value.executionId !== 'string' || !EXECUTION_ID_RE.test(value.executionId)) {
    return { ok: false, message: 'artifact.executionId is required and must match exec-[A-Za-z0-9-]+' };
  }
  if (value.strategy !== 'serial' && value.strategy !== 'parallel') {
    return { ok: false, message: 'artifact.strategy must be serial or parallel' };
  }
  if (typeof value.branch !== 'string' || !value.branch.trim()) { return { ok: false, message: 'artifact.branch is required' }; }
  if (typeof value.baseBranch !== 'string' || !value.baseBranch.trim()) { return { ok: false, message: 'artifact.baseBranch is required' }; }
  if (typeof value.baseCommit !== 'string' || !HEX_RE.test(value.baseCommit)) {
    return { ok: false, message: 'artifact.baseCommit is required (40-64 lowercase hex)' };
  }
  if (!isPlain(value.identity) || (value.identity.kind !== 'commit' && value.identity.kind !== 'tree') ||
      typeof value.identity.sha !== 'string' || !HEX_RE.test(value.identity.sha)) {
    return { ok: false, message: 'artifact.identity must be { kind: "commit"|"tree", sha: 40-64 lowercase hex }' };
  }
  var out = {
    executionId: value.executionId,
    strategy: value.strategy,
    branch: value.branch,
    baseBranch: value.baseBranch,
    baseCommit: value.baseCommit,
    identity: { kind: value.identity.kind, sha: value.identity.sha }
  };
  if (value.commitSha !== undefined) {
    if (typeof value.commitSha !== 'string' || !HEX_RE.test(value.commitSha)) {
      return { ok: false, message: 'artifact.commitSha must be 40-64 lowercase hex' };
    }
    out.commitSha = value.commitSha;
  }
  if (value.treeSha !== undefined) {
    if (typeof value.treeSha !== 'string' || !HEX_RE.test(value.treeSha)) {
      return { ok: false, message: 'artifact.treeSha must be 40-64 lowercase hex' };
    }
    out.treeSha = value.treeSha;
  }
  return { ok: true, artifact: out };
}

function normalizeReviewInput(request) {
  var raw = inputOf(request, 'review');
  if (!isPlain(raw)) {
    if (request.verdict !== undefined) {
      raw = { verdict: request.verdict };
    } else {
      return { ok: false, message: 'review requires a review result { verdict: "OK" | "BLOCKER" | "NONE" }' };
    }
  }
  var verdict = raw.verdict !== undefined ? raw.verdict : request.verdict;
  if (verdict !== 'OK' && verdict !== 'BLOCKER' && verdict !== 'NONE') {
    return { ok: false, message: 'review.verdict must be OK, BLOCKER, or NONE (got ' + JSON.stringify(verdict) + ')' };
  }
  var format = raw.format === undefined ? 'legacy_first_line' : raw.format;
  if (format !== 'structured' && format !== 'legacy_first_line') {
    return { ok: false, message: 'review.format must be structured or legacy_first_line' };
  }
  var out = { verdict: verdict, format: format };
  if (raw.summary !== undefined) {
    if (typeof raw.summary !== 'string' || raw.summary.length > 4000) {
      return { ok: false, message: 'review.summary must be a string (max 4000 chars)' };
    }
    out.summary = raw.summary;
  }
  if (raw.issues !== undefined) {
    if (!Array.isArray(raw.issues) || !raw.issues.every(isPlain)) {
      return { ok: false, message: 'review.issues must be an array of objects' };
    }
    out.issues = clone(raw.issues);
  }
  if (raw.requirements !== undefined) {
    if (!Array.isArray(raw.requirements) || !raw.requirements.every(isPlain)) {
      return { ok: false, message: 'review.requirements must be an array of objects' };
    }
    out.requirements = clone(raw.requirements);
  }
  if (verdict === 'NONE') {
    if (typeof raw.error !== 'string' || !raw.error.trim() || raw.error.length > 2000) {
      return { ok: false, code: 'REVIEW_INVALID', message: 'review verdict NONE requires review.error describing the parse/validation failure (CS-07)' };
    }
    out.error = raw.error;
  } else {
    var identity = raw.reviewedIdentity;
    if (identity !== undefined && identity !== null) {
      if (!isPlain(identity) || (identity.kind !== 'commit' && identity.kind !== 'tree') ||
          typeof identity.sha !== 'string' || !HEX_RE.test(identity.sha)) {
        return { ok: false, code: 'REVIEW_INVALID', message: 'review.reviewedIdentity must be { kind: "commit"|"tree", sha: 40-64 lowercase hex }' };
      }
      out.reviewedIdentity = { kind: identity.kind, sha: identity.sha };
      if (raw.reviewedArtifactId !== undefined) {
        if (typeof raw.reviewedArtifactId !== 'string' || raw.reviewedArtifactId.length < 3 || raw.reviewedArtifactId.length > 128) {
          return { ok: false, code: 'REVIEW_INVALID', message: 'review.reviewedArtifactId must be a string (3-128 chars)' };
        }
        out.reviewedArtifactId = raw.reviewedArtifactId;
      } else {
        out.reviewedArtifactId = out.reviewedIdentity.kind + ':' + out.reviewedIdentity.sha;
      }
      if (raw.reviewedTree !== undefined) {
        if (typeof raw.reviewedTree !== 'string' || !HEX_RE.test(raw.reviewedTree)) {
          return { ok: false, code: 'REVIEW_INVALID', message: 'review.reviewedTree must be 40-64 lowercase hex' };
        }
        out.reviewedTree = raw.reviewedTree;
      }
      if (raw.parallelCommit !== undefined) {
        if (typeof raw.parallelCommit !== 'string' || !HEX_RE.test(raw.parallelCommit)) {
          return { ok: false, code: 'REVIEW_INVALID', message: 'review.parallelCommit must be 40-64 lowercase hex' };
        }
        out.parallelCommit = raw.parallelCommit;
      }
    }
  }
  return { ok: true, review: out };
}

function normalizeInterruptionEvidence(request) {
  var raw = inputOf(request, 'interruptionEvidence');
  if (!isPlain(raw)) {
    return { ok: false, message: 'interruption requires evidence { reason: "lease_expired" | "worker_dead" } (CS-17)' };
  }
  if (raw.reason !== 'lease_expired' && raw.reason !== 'worker_dead') {
    return { ok: false, message: 'interruption evidence reason must be lease_expired or worker_dead (CS-17)' };
  }
  var out = { reason: raw.reason };
  if (raw.detectedAt !== undefined) {
    if (!validator.isIsoUtcTimestamp(raw.detectedAt)) {
      return { ok: false, message: 'interruption evidence detectedAt must be an ISO-8601 UTC timestamp' };
    }
    out.detectedAt = raw.detectedAt;
  }
  if (raw.detail !== undefined) {
    if (typeof raw.detail !== 'string' || raw.detail.length > 1000) {
      return { ok: false, message: 'interruption evidence detail must be a string (max 1000 chars)' };
    }
    out.detail = raw.detail;
  }
  return { ok: true, evidence: out };
}

function validateErrorInput(request) {
  var raw = inputOf(request, 'error');
  if (raw === undefined) {
    return { ok: false, message: 'an error record following the error contract is required (CS-18)' };
  }
  var check = errorsContract.validateError(raw);
  if (!check.valid) {
    return {
      ok: false,
      message: 'error record violates the error contract (CS-18): ' + check.errors.map(function (e) { return e.path + ' ' + e.message; }).join('; ')
    };
  }
  return { ok: true, error: clone(raw) };
}

function resetReviewForAttempt(sim) {
  var rv = sim.axes.reviewStatus;
  if (rv === 'reviewing') {
    return fail(sim, 'INVALID_TRANSITION', 'cannot start a new attempt while reviewStatus=reviewing');
  }
  if (rules.RESET_REVIEW_FROM.indexOf(rv) !== -1) {
    return move(sim, 'review', 'not_reviewed');
  }
  if (rv !== 'not_reviewed' && rv !== 'not_applicable') {
    return fail(sim, 'INVALID_TRANSITION', 'cannot start a new attempt from reviewStatus=' + rv);
  }
  return true;
}

function resetIntegrationForAttempt(sim) {
  var ig = sim.axes.integrationStatus;
  if (ig === 'merged') {
    return fail(sim, 'INVALID_TRANSITION', 'cannot start a new attempt after integrationStatus=merged');
  }
  if (rules.RESET_INTEGRATION_FROM.indexOf(ig) !== -1) {
    return move(sim, 'integration', 'not_integrated');
  }
  if (ig !== 'not_integrated' && ig !== 'not_applicable') {
    return fail(sim, 'INVALID_TRANSITION', 'cannot start a new attempt from integrationStatus=' + ig);
  }
  return true;
}

function currentExecutionId(sim, request) {
  if (request && typeof request.executionId === 'string' && EXECUTION_ID_RE.test(request.executionId)) { return request.executionId; }
  if (isPlain(sim.patch.artifact) && typeof sim.patch.artifact.executionId === 'string') { return sim.patch.artifact.executionId; }
  if (isPlain(sim.record.artifact) && typeof sim.record.artifact.executionId === 'string') { return sim.record.artifact.executionId; }
  return null;
}

// ---------------------------------------------------------------------------
// Planning / approval actions
// ---------------------------------------------------------------------------

function expandSubmitPlan(sim, request) {
  var wf = sim.axes.workflowStatus;
  if (wf !== 'pending' && wf !== 'planning' && wf !== 'awaiting_approval' && wf !== 'rejected' && wf !== 'rework') {
    return fail(sim, 'INVALID_TRANSITION', 'submit_plan requires workflowStatus pending/planning/awaiting_approval/rejected/rework (got ' + wf + ')');
  }
  if (wf === 'rejected' || wf === 'rework') {
    if (request.newPlanVersion !== true) {
      return fail(sim, 'VALIDATION_FAILED', wf + ' -> planning requires a new plan version (newPlanVersion=true)');
    }
  }
  var planInput = inputOf(request, 'plan');
  if (!isPlain(planInput)) {
    return fail(sim, 'VALIDATION_FAILED', 'submit_plan requires plan evidence { contentHash } (got none)');
  }
  if (typeof planInput.contentHash !== 'string' || !HASH64_RE.test(planInput.contentHash)) {
    return fail(sim, 'VALIDATION_FAILED', 'plan.contentHash must be a sha256 hex string');
  }
  var current = planInput.currentHash === undefined ? planInput.contentHash : planInput.currentHash;
  if (typeof current !== 'string' || !HASH64_RE.test(current)) {
    return fail(sim, 'VALIDATION_FAILED', 'plan.currentHash must be a sha256 hex string');
  }
  if (current !== planInput.contentHash) {
    return fail(sim, 'PLAN_HASH_MISMATCH', 'plan content hash ' + current + ' does not match the submitted contentHash ' + planInput.contentHash);
  }
  var prev = isPlain(sim.record.plan) && isInt(sim.record.plan.version) && sim.record.plan.version >= 1 ? sim.record.plan.version : 0;
  var version = prev + 1;
  if (planInput.version !== undefined && planInput.version !== version) {
    return fail(sim, 'VALIDATION_FAILED', 'plan.version must be ' + version + ' (previous ' + prev + ' + 1), got ' + JSON.stringify(planInput.version));
  }
  var plan = { version: version, status: 'awaiting_approval', contentHash: planInput.contentHash, currentHash: current };
  var planId = planInput.planId !== undefined ? planInput.planId : (isPlain(sim.record.plan) ? sim.record.plan.planId : undefined);
  if (planId !== undefined) {
    if (typeof planId !== 'string' || !planId) {
      return fail(sim, 'VALIDATION_FAILED', 'plan.planId must be a non-empty string');
    }
    plan.planId = planId;
  }
  if (wf === 'planning') {
    if (!move(sim, 'workflow', 'awaiting_approval')) { return; }
  } else {
    if (!move(sim, 'workflow', 'planning')) { return; }
    if (!move(sim, 'workflow', 'awaiting_approval')) { return; }
  }
  sim.patch.plan = plan;
}

function expandStartPlanning(sim, request) {
  var wf = sim.axes.workflowStatus;
  if (wf === 'pending') {
    move(sim, 'workflow', 'planning');
    return;
  }
  if (wf === 'awaiting_approval') {
    if (!move(sim, 'workflow', 'planning')) { return; }
    if (isPlain(sim.record.plan)) { sim.patch.plan = trimPlan(sim.record.plan, 'draft'); }
    return;
  }
  if (wf === 'rejected' || wf === 'rework') {
    if (request.newPlanVersion !== true) {
      return fail(sim, 'VALIDATION_FAILED', wf + ' -> planning requires a new plan version (newPlanVersion=true)');
    }
    if (!move(sim, 'workflow', 'planning')) { return; }
    if (isPlain(sim.record.plan)) { sim.patch.plan = trimPlan(sim.record.plan, 'superseded'); }
    return;
  }
  return fail(sim, 'INVALID_TRANSITION', 'start_planning requires workflowStatus pending/awaiting_approval/rejected/rework (got ' + wf + ')');
}

function expandReplan(sim, request) {
  var wf = sim.axes.workflowStatus;
  if (wf !== 'rejected' && wf !== 'rework') {
    return fail(sim, 'INVALID_TRANSITION', 'replan requires workflowStatus rejected or rework (got ' + wf + ')');
  }
  return expandStartPlanning(sim, request);
}

function expandApprove(sim, request) {
  var wf = sim.axes.workflowStatus;
  if (wf !== 'awaiting_approval') {
    return fail(sim, 'INVALID_TRANSITION', 'approve requires workflowStatus=awaiting_approval (got ' + wf + ')');
  }
  var decidedAt = inputOf(request, 'decidedAt');
  if (!validator.isIsoUtcTimestamp(decidedAt)) {
    return fail(sim, 'ACK_PLAN_REQUIRED', 'approval requires a decision timestamp (decidedAt ISO-8601 UTC)');
  }
  if (!approvePlanGate(sim, request)) { return; }
  if (!move(sim, 'workflow', 'approved')) { return; }
  sim.patch.decidedAt = decidedAt;
}

function expandReject(sim, request) {
  var wf = sim.axes.workflowStatus;
  if (wf !== 'awaiting_approval' && wf !== 'pending') {
    return fail(sim, 'INVALID_TRANSITION', 'reject requires workflowStatus awaiting_approval or pending (got ' + wf + ')');
  }
  var decidedAt = inputOf(request, 'decidedAt');
  if (wf === 'awaiting_approval') {
    if (!validator.isIsoUtcTimestamp(decidedAt)) {
      return fail(sim, 'ACK_PLAN_REQUIRED', 'rejecting a plan requires a decision timestamp (decidedAt ISO-8601 UTC)');
    }
  } else if (decidedAt !== undefined && !validator.isIsoUtcTimestamp(decidedAt)) {
    return fail(sim, 'VALIDATION_FAILED', 'decidedAt must be an ISO-8601 UTC timestamp');
  }
  if (!move(sim, 'workflow', 'rejected')) { return; }
  if (isPlain(sim.record.plan)) {
    sim.patch.plan = trimPlan(sim.record.plan, 'rejected');
  }
  if (decidedAt !== undefined) { sim.patch.decidedAt = decidedAt; }
}

// ---------------------------------------------------------------------------
// Execution actions
// ---------------------------------------------------------------------------

function prepareExecution(sim, request, run, label) {
  if (!isEng(sim)) {
    return fail(sim, 'PROFILE_FORBIDDEN', label + ' is not available for the ' + String(sim.profile) + ' profile (execution/review/integration are fixed not_applicable)');
  }
  var wf = sim.axes.workflowStatus;
  if (wf === 'rework') {
    if (!ensurePlanForExecution(sim, request, true)) { return false; }
    if (!move(sim, 'workflow', 'approved')) { return false; }
  } else if (wf === 'approved') {
    if (!ensurePlanForExecution(sim, request, true)) { return false; }
  } else {
    return fail(sim, 'INVALID_TRANSITION', label + ' requires workflowStatus=approved (got ' + wf + ')');
  }

  var execIdInput = request.executionId;
  if (execIdInput !== undefined && (typeof execIdInput !== 'string' || !EXECUTION_ID_RE.test(execIdInput))) {
    return fail(sim, 'VALIDATION_FAILED', 'executionId must match exec-[A-Za-z0-9-]+');
  }
  var ex = sim.axes.executionStatus;
  var previousExecId = isPlain(sim.record.artifact) && typeof sim.record.artifact.executionId === 'string' ? sim.record.artifact.executionId : null;

  if (ex === 'queued') {
    if (!run) { return fail(sim, 'INVALID_TRANSITION', 'request is already queued; there is no transition to perform'); }
    if (!move(sim, 'execution', 'running')) { return false; }
    sim.executionId = execIdInput || previousExecId || null;
    return true;
  }
  if (ex === 'paused' || ex === 'interrupted' || ex === 'waiting_for_user') {
    if (execIdInput !== undefined && previousExecId && execIdInput !== previousExecId) {
      return fail(sim, 'VALIDATION_FAILED', 'resuming a ' + ex + ' execution must reuse executionId ' + previousExecId + ' (got ' + execIdInput + ')');
    }
    if (!move(sim, 'execution', 'queued')) { return false; }
    if (run && !move(sim, 'execution', 'running')) { return false; }
    sim.executionId = execIdInput || previousExecId || null;
    return true;
  }
  if (['not_started', 'failed', 'timed_out', 'budget_exceeded', 'built'].indexOf(ex) === -1) {
    return fail(sim, 'INVALID_TRANSITION', 'cannot ' + label + ' from executionStatus=' + ex);
  }
  if (typeof execIdInput !== 'string' || !EXECUTION_ID_RE.test(execIdInput)) {
    return fail(sim, 'VALIDATION_FAILED', 'a new execution attempt requires a new executionId matching exec-[A-Za-z0-9-]+ (only paused/interrupted/waiting_for_user resume the same execution)');
  }
  if (previousExecId && previousExecId === execIdInput) {
    return fail(sim, 'VALIDATION_FAILED', 'a new execution attempt must use a new executionId (got ' + execIdInput + ', still the previous execution); resume only applies to paused/interrupted/waiting_for_user');
  }
  if (!resetReviewForAttempt(sim)) { return false; }
  if (!resetIntegrationForAttempt(sim)) { return false; }
  if (!move(sim, 'execution', 'queued')) { return false; }
  if (run && !move(sim, 'execution', 'running')) { return false; }
  sim.executionId = execIdInput;
  return true;
}

function expandStartExecution(sim, request) {
  prepareExecution(sim, request, true, 'start_execution');
}

function expandQueue(sim, request) {
  prepareExecution(sim, request, false, 'queue');
}

function expandValidate(sim, request) {
  if (!requireEng(sim, 'validate')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'validate requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  if (sim.axes.executionStatus !== 'running') {
    return fail(sim, 'INVALID_TRANSITION', 'validate requires executionStatus=running (got ' + sim.axes.executionStatus + ')');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'execution', 'validating')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

function expandCompleteBuild(sim, request) {
  if (!requireEng(sim, 'complete_build')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'complete_build requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  var ex = sim.axes.executionStatus;
  if (ex !== 'running' && ex !== 'validating') {
    return fail(sim, 'INVALID_TRANSITION', 'complete_build requires executionStatus running or validating (got ' + ex + ')');
  }
  var norm = normalizeArtifact(inputOf(request, 'artifact'));
  if (!norm.ok) {
    return fail(sim, 'ARTIFACT_EVIDENCE_MISSING', 'complete_build requires a recorded artifact identity: ' + norm.message + ' (CS-04)');
  }
  if (request.executionId !== undefined && request.executionId !== norm.artifact.executionId) {
    return fail(sim, 'VALIDATION_FAILED', 'artifact.executionId ' + norm.artifact.executionId + ' does not match the active executionId ' + request.executionId);
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (ex === 'running' && !move(sim, 'execution', 'validating')) { return; }
  if (!move(sim, 'execution', 'built')) { return; }
  sim.patch.artifact = norm.artifact;
  sim.executionId = norm.artifact.executionId;
}

function expandFail(sim, request) {
  if (!requireEng(sim, 'fail')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'fail requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  var ex = sim.axes.executionStatus;
  if (['not_started', 'queued', 'running', 'validating'].indexOf(ex) === -1) {
    return fail(sim, 'INVALID_TRANSITION', 'fail requires executionStatus not_started/queued/running/validating (got ' + ex + ')');
  }
  var errorInfo = validateErrorInput(request);
  if (!errorInfo.ok) {
    return fail(sim, 'VALIDATION_FAILED', errorInfo.message);
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (ex === 'not_started') {
    var execId = request.executionId;
    if (typeof execId !== 'string' || !EXECUTION_ID_RE.test(execId)) {
      return fail(sim, 'VALIDATION_FAILED', 'failing a not-started request requires a new executionId matching exec-[A-Za-z0-9-]+');
    }
    if (!resetReviewForAttempt(sim)) { return; }
    if (!resetIntegrationForAttempt(sim)) { return; }
    if (!move(sim, 'execution', 'queued')) { return; }
    if (!move(sim, 'execution', 'running')) { return; }
    if (!move(sim, 'execution', 'failed')) { return; }
    sim.executionId = execId;
  } else if (ex === 'queued') {
    sim.executionId = currentExecutionId(sim, request);
    if (!move(sim, 'execution', 'running')) { return; }
    if (!move(sim, 'execution', 'failed')) { return; }
  } else {
    sim.executionId = currentExecutionId(sim, request);
    if (!move(sim, 'execution', 'failed')) { return; }
  }
  sim.patch.error = errorInfo.error;
}

function expandPause(sim, request) {
  if (!requireEng(sim, 'pause')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'pause requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  var ex = sim.axes.executionStatus;
  if (ex !== 'queued' && ex !== 'running') {
    return fail(sim, 'INVALID_TRANSITION', 'pause requires executionStatus queued or running (got ' + ex + ')');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'execution', 'paused')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

function expandInterrupt(sim, request) {
  if (!requireEng(sim, 'interrupt')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'interrupt requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  var ex = sim.axes.executionStatus;
  if (['queued', 'running', 'validating', 'paused'].indexOf(ex) === -1) {
    return fail(sim, 'INVALID_TRANSITION', 'interrupt requires executionStatus queued/running/validating/paused (got ' + ex + ')');
  }
  var evidence = normalizeInterruptionEvidence(request);
  if (!evidence.ok) {
    return fail(sim, 'VALIDATION_FAILED', evidence.message);
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'execution', 'interrupted')) { return; }
  sim.patch.interruptionEvidence = evidence.evidence;
  sim.executionId = currentExecutionId(sim, request);
}

function expandTerminalFailure(sim, request, target, label) {
  if (!requireEng(sim, label)) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', label + ' requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  if (sim.axes.executionStatus !== 'running') {
    return fail(sim, 'INVALID_TRANSITION', label + ' requires executionStatus=running (got ' + sim.axes.executionStatus + ')');
  }
  var errorInfo = validateErrorInput(request);
  if (!errorInfo.ok) {
    return fail(sim, 'VALIDATION_FAILED', errorInfo.message);
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'execution', target)) { return; }
  sim.patch.error = errorInfo.error;
  sim.executionId = currentExecutionId(sim, request);
}

function expandWaitForUser(sim, request) {
  if (!requireEng(sim, 'wait_for_user')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'wait_for_user requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  if (sim.axes.executionStatus !== 'running') {
    return fail(sim, 'INVALID_TRANSITION', 'wait_for_user requires executionStatus=running (got ' + sim.axes.executionStatus + ')');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'execution', 'waiting_for_user')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

function expandCancel(sim, request) {
  var wf = sim.axes.workflowStatus;
  if (['pending', 'planning', 'awaiting_approval', 'approved', 'rejected', 'rework'].indexOf(wf) === -1) {
    return fail(sim, 'INVALID_TRANSITION', 'cancel requires an active workflow state; ' + wf + ' is terminal or read-only');
  }
  var ex = sim.axes.executionStatus;
  if (['not_started', 'not_applicable', 'cancelled'].indexOf(ex) === -1) {
    if (!move(sim, 'execution', 'cancelled')) { return; }
  }
  if (!move(sim, 'workflow', 'cancelled')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

function expandCancelExecution(sim, request) {
  if (!requireEng(sim, 'cancel_execution')) { return; }
  var ex = sim.axes.executionStatus;
  if (ex === 'cancelled' || ex === 'not_applicable') {
    return fail(sim, 'INVALID_TRANSITION', 'cancel_execution requires an execution that can be cancelled (got ' + ex + ')');
  }
  if (!move(sim, 'execution', 'cancelled')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

// ---------------------------------------------------------------------------
// Review / rework / integration / completion actions
// ---------------------------------------------------------------------------

function expandReview(sim, request) {
  if (!requireEng(sim, 'review')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'review requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  if (sim.axes.executionStatus !== 'built') {
    return fail(sim, 'INVALID_TRANSITION', 'review requires executionStatus=built (got ' + sim.axes.executionStatus + ')');
  }
  var artifactInput = inputOf(request, 'artifact');
  var artifact;
  if (artifactInput !== undefined) {
    var norm = normalizeArtifact(artifactInput);
    if (!norm.ok) {
      return fail(sim, 'ARTIFACT_EVIDENCE_MISSING', 'review requires a recorded artifact identity: ' + norm.message + ' (CS-04)');
    }
    artifact = norm.artifact;
    sim.patch.artifact = artifact;
  } else {
    var existingNorm = normalizeArtifact(sim.record.artifact);
    if (!existingNorm.ok) {
      return fail(sim, 'ARTIFACT_EVIDENCE_MISSING', 'review requires a recorded artifact identity: ' + existingNorm.message + ' (CS-04)');
    }
    artifact = existingNorm.artifact;
  }
  var reviewInfo = normalizeReviewInput(request);
  if (!reviewInfo.ok) {
    return fail(sim, reviewInfo.code || 'VALIDATION_FAILED', reviewInfo.message);
  }
  var curReview = sim.axes.reviewStatus;
  if (curReview === 'not_applicable') {
    return fail(sim, 'PROFILE_FORBIDDEN', 'review is not available for this profile');
  }
  if (curReview === 'reviewing') {
    return fail(sim, 'INVALID_TRANSITION', 'reviewStatus is already reviewing; complete the review attempt before starting another');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'review', 'reviewing')) { return; }
  var target = reviewInfo.review.verdict === 'OK' ? 'passed' : (reviewInfo.review.verdict === 'BLOCKER' ? 'blocked' : 'error');
  if (!move(sim, 'review', target)) { return; }
  sim.patch.review = reviewInfo.review;
  sim.patch.verdict = reviewInfo.review.verdict;
  sim.executionId = artifact.executionId;
}

function expandMarkRework(sim, request) {
  var wf = sim.axes.workflowStatus;
  if (wf !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'mark_rework requires workflowStatus=approved (got ' + wf + ')');
  }
  move(sim, 'workflow', 'rework');
}

function expandAcceptRework(sim, request) {
  if (!requireEng(sim, 'accept_rework')) { return; }
  if (sim.axes.workflowStatus !== 'rework') {
    return fail(sim, 'INVALID_TRANSITION', 'accept_rework requires workflowStatus=rework (got ' + sim.axes.workflowStatus + ')');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'workflow', 'approved')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

function applyArtifactCommitSha(sim, request, commitSha) {
  if (commitSha === undefined) { return true; }
  if (typeof commitSha !== 'string' || !HEX_RE.test(commitSha)) {
    return fail(sim, 'VALIDATION_FAILED', 'commitSha must be 40-64 lowercase hex');
  }
  var rawArtifact = sim.patch.artifact !== undefined ? sim.patch.artifact : (inputOf(request, 'artifact') !== undefined ? inputOf(request, 'artifact') : sim.record.artifact);
  var norm = normalizeArtifact(rawArtifact);
  if (!norm.ok) {
    return fail(sim, 'ARTIFACT_EVIDENCE_MISSING', norm.message + ' (CS-04)');
  }
  var updated = clone(norm.artifact);
  updated.commitSha = commitSha;
  sim.patch.artifact = updated;
  return true;
}

function expandCommitIntegration(sim, request) {
  if (!requireEng(sim, 'commit_integration')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'commit_integration requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  if (sim.axes.integrationStatus !== 'not_integrated') {
    return fail(sim, 'INVALID_TRANSITION', 'commit_integration requires integrationStatus=not_integrated (got ' + sim.axes.integrationStatus + ')');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!applyArtifactCommitSha(sim, request, inputOf(request, 'commitSha'))) { return; }
  if (!move(sim, 'integration', 'committed')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

function expandReadyToMerge(sim, request) {
  if (!requireEng(sim, 'ready_to_merge')) { return; }
  var wf = sim.axes.workflowStatus;
  if (wf !== 'approved' && wf !== 'completed') {
    return fail(sim, 'INVALID_TRANSITION', 'ready_to_merge requires workflowStatus approved or completed (got ' + wf + ')');
  }
  if (sim.axes.integrationStatus !== 'committed') {
    return fail(sim, 'INVALID_TRANSITION', 'ready_to_merge requires integrationStatus=committed (got ' + sim.axes.integrationStatus + ')');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'integration', 'ready_to_merge')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

function expandMerge(sim, request) {
  if (!requireEng(sim, 'merge')) { return; }
  var wf = sim.axes.workflowStatus;
  if (wf !== 'approved' && wf !== 'completed') {
    return fail(sim, 'INVALID_TRANSITION', 'merge requires workflowStatus approved or completed (got ' + wf + ')');
  }
  if (sim.axes.integrationStatus !== 'ready_to_merge') {
    return fail(sim, 'INVALID_TRANSITION', 'merge requires integrationStatus=ready_to_merge (got ' + sim.axes.integrationStatus + ')');
  }
  var evidence = inputOf(request, 'integrationEvidence');
  if (!isPlain(evidence)) {
    return fail(sim, 'INTEGRATION_EVIDENCE_REQUIRED', 'merging requires an integration evidence record { method, commitSha, actor/confirmedBy, confirmedAt, note/evidenceRef } (CS-11)');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'integration', 'merged')) { return; }
  sim.patch.integrationEvidence = clone(evidence);
  sim.executionId = currentExecutionId(sim, request);
}

function expandResetIntegration(sim, request) {
  if (!requireEng(sim, 'reset_integration')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'reset_integration requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  var ig = sim.axes.integrationStatus;
  if (ig !== 'committed' && ig !== 'ready_to_merge') {
    return fail(sim, 'INVALID_TRANSITION', 'reset_integration requires integrationStatus committed or ready_to_merge (got ' + ig + ')');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  if (!move(sim, 'integration', 'not_integrated')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

function expandComplete(sim, request) {
  var wf = sim.axes.workflowStatus;
  if (wf === 'pending') {
    if (!move(sim, 'workflow', 'completed')) { return; }
    return;
  }
  if (wf === 'approved') {
    if (isEng(sim) && !ensurePlanForExecution(sim, request, true)) { return; }
    if (!move(sim, 'workflow', 'completed')) { return; }
    sim.executionId = currentExecutionId(sim, request);
    return;
  }
  return fail(sim, 'INVALID_TRANSITION', 'complete requires workflowStatus pending or approved (got ' + wf + ')');
}

function expandFinish(sim, request) {
  if (!requireEng(sim, 'finish')) { return; }
  if (sim.axes.workflowStatus !== 'approved') {
    return fail(sim, 'INVALID_TRANSITION', 'finish requires workflowStatus=approved (got ' + sim.axes.workflowStatus + ')');
  }
  if (sim.axes.executionStatus !== 'built') {
    return fail(sim, 'INVALID_TRANSITION', 'finish requires executionStatus=built (got ' + sim.axes.executionStatus + ')');
  }
  var rv = sim.axes.reviewStatus;
  if (rv !== 'passed') {
    if (rv === 'blocked') { return fail(sim, 'REVIEW_BLOCKED', 'cannot finish: review is blocked (BLOCKER); fix the issues and re-review'); }
    if (rv === 'stale') { return fail(sim, 'REVIEW_STALE', 'cannot finish: review is stale; the artifact changed after review'); }
    if (rv === 'error') { return fail(sim, 'REVIEW_INVALID', 'cannot finish: review output was invalid (error/NONE)'); }
    return fail(sim, 'INVALID_TRANSITION', 'finish requires reviewStatus=passed (got ' + rv + ')');
  }
  var ig = sim.axes.integrationStatus;
  if (['not_integrated', 'committed', 'ready_to_merge', 'merged'].indexOf(ig) === -1) {
    return fail(sim, 'INVALID_TRANSITION', 'finish requires integrationStatus not_integrated/committed/ready_to_merge/merged (got ' + ig + ')');
  }
  if (!ensurePlanForExecution(sim, request, true)) { return; }
  var commitSha = inputOf(request, 'commitSha');
  if (commitSha !== undefined && (typeof commitSha !== 'string' || !HEX_RE.test(commitSha))) {
    return fail(sim, 'VALIDATION_FAILED', 'commitSha must be 40-64 lowercase hex');
  }
  if (commitSha !== undefined) {
    var rawArtifact = sim.patch.artifact !== undefined ? sim.patch.artifact : (inputOf(request, 'artifact') !== undefined ? inputOf(request, 'artifact') : sim.record.artifact);
    var norm = normalizeArtifact(rawArtifact);
    if (!norm.ok) {
      return fail(sim, 'ARTIFACT_EVIDENCE_MISSING', norm.message + ' (CS-04)');
    }
    var updated = clone(norm.artifact);
    updated.commitSha = commitSha;
    sim.patch.artifact = updated;
  }
  if (ig === 'not_integrated') {
    if (!move(sim, 'integration', 'committed')) { return; }
  }
  if (!move(sim, 'workflow', 'completed')) { return; }
  sim.executionId = currentExecutionId(sim, request);
}

// ---------------------------------------------------------------------------
// Registry and expansion entry point
// ---------------------------------------------------------------------------

var ACTIONS = Object.freeze({
  submit_plan: expandSubmitPlan,
  start_planning: expandStartPlanning,
  replan: expandReplan,
  approve: expandApprove,
  reject: expandReject,
  start_execution: expandStartExecution,
  queue: expandQueue,
  validate: expandValidate,
  complete_build: expandCompleteBuild,
  fail: expandFail,
  pause: expandPause,
  interrupt: expandInterrupt,
  timeout: function (sim, request) { expandTerminalFailure(sim, request, 'timed_out', 'timeout'); },
  exhaust_budget: function (sim, request) { expandTerminalFailure(sim, request, 'budget_exceeded', 'exhaust_budget'); },
  wait_for_user: expandWaitForUser,
  cancel: expandCancel,
  cancel_execution: expandCancelExecution,
  review: expandReview,
  mark_rework: expandMarkRework,
  accept_rework: expandAcceptRework,
  commit_integration: expandCommitIntegration,
  ready_to_merge: expandReadyToMerge,
  merge: expandMerge,
  reset_integration: expandResetIntegration,
  complete: expandComplete,
  finish: expandFinish
});

var ACTION_ALIASES = Object.freeze({
  commit: 'commit_integration',
  mark_merged: 'merge'
});

function expandRawAxis(sim, request) {
  var axis = rules.normalizeAxis(request.axis);
  if (!axis) {
    return fail(sim, 'VALIDATION_FAILED', 'axis must be workflow, execution, review, or integration (got ' + JSON.stringify(request.axis) + ')');
  }
  var to = request.to;
  if (typeof to !== 'string' || !to) {
    return fail(sim, 'VALIDATION_FAILED', 'an axis transition requires a target status "to"');
  }
  var from = sim.axes[rules.AXIS_FIELDS[axis]];
  if (!rules.isValueValid(axis, to)) {
    return fail(sim, 'VALIDATION_FAILED', 'unknown ' + axis + ' target status "' + to + '"', { axis: axis, from: from, to: to });
  }
  move(sim, axis, to);
}

/**
 * Expand a lifecycle request for a canonical record.
 * Returns sim: { record, profile, axes, transitions, patch, problems, executionId }.
 */
function expand(record, request, profile) {
  var sim = {
    record: record,
    profile: profile,
    axes: {
      workflowStatus: record.workflowStatus,
      executionStatus: record.executionStatus,
      reviewStatus: record.reviewStatus,
      integrationStatus: record.integrationStatus
    },
    transitions: [],
    patch: {},
    problems: [],
    executionId: null
  };
  var req = isPlain(request) ? request : {};
  if (typeof req.action === 'string' && req.action) {
    var canonicalAction = ACTION_ALIASES[req.action] || req.action;
    var fn = ACTIONS[canonicalAction];
    if (!fn) {
      fail(sim, 'VALIDATION_FAILED', 'unknown lifecycle action "' + req.action + '"');
      return sim;
    }
    fn(sim, req);
    return sim;
  }
  if (req.axis !== undefined) {
    expandRawAxis(sim, req);
    return sim;
  }
  fail(sim, 'VALIDATION_FAILED', 'transition request requires a lifecycle action or axis+to');
  return sim;
}

module.exports = {
  ACTIONS: ACTIONS,
  ACTION_ALIASES: ACTION_ALIASES,
  expand: expand,
  normalizeArtifact: normalizeArtifact,
  normalizeReviewInput: normalizeReviewInput,
  inputOf: inputOf
};
