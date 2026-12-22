'use strict';

/**
 * State consistency rules CS-01 through CS-21 (STATE-MODEL-V2.md section 5, PHASE 01A contract).
 *
 * Each rule is an executable predicate over a state snapshot plus an optional context object.
 * Pure functions only: no filesystem/network/state writes; violations are reported, never auto-fixed.
 * Phase 01B uses these rules before every state write; 01A only defines and tests them.
 *
 * Context fields used by transition/operation rules:
 *   ctx.imported                 true for read-only legacy adapter output
 *   ctx.plan / ctx.currentPlanHash
 *   ctx.transition               { axis, from, to }
 *   ctx.transitions              array of transitions (CS-19)
 *   ctx.events                   canonical events emitted in the same logical operation (CS-19)
 *   ctx.expectedRowVersion / ctx.nextRowVersion (CS-20)
 *   ctx.interruptionEvidence     (CS-17)
 *   ctx.adapterOutput / ctx.adapterWrote / ctx.wroteLegacyData / ctx.inputMutated (CS-21)
 */

var validator = require('./validate.js');
var profiles = require('./workflow-profiles.js');
var errorsContract = require('./errors.js');

var HEX_RE = /^[0-9a-f]{40,64}$/;
var HASH64_RE = /^[0-9a-f]{64}$/;
var ENGINEERING_SIDES = ['executionStatus', 'reviewStatus', 'integrationStatus'];
var ACTIVE_EXECUTION = ['queued', 'running', 'validating', 'paused', 'interrupted', 'waiting_for_user', 'built'];
var STARTED_EXECUTION = ['queued', 'running', 'validating', 'paused', 'interrupted', 'waiting_for_user', 'built', 'failed', 'timed_out', 'budget_exceeded'];
var INTERRUPTIBLE_EXECUTION = ['queued', 'running', 'validating', 'paused'];
var FAILED_EXECUTION = ['failed', 'timed_out', 'budget_exceeded'];
var AXIS_VALUES = {
  executionStatus: ['not_applicable', 'not_started', 'queued', 'running', 'validating', 'paused', 'interrupted', 'waiting_for_user', 'built', 'failed', 'timed_out', 'budget_exceeded', 'cancelled'],
  reviewStatus: ['not_applicable', 'not_reviewed', 'reviewing', 'passed', 'blocked', 'error', 'stale'],
  integrationStatus: ['not_applicable', 'not_integrated', 'committed', 'ready_to_merge', 'merged', 'unknown_legacy']
};

/** Rules not applicable to imported read-only legacy records (CS-14 guards them instead). */
var IMPORTED_EXEMPT = {
  'CS-02': true, 'CS-03': true, 'CS-04': true, 'CS-05': true, 'CS-06': true, 'CS-07': true,
  'CS-08': true, 'CS-09': true, 'CS-10': true, 'CS-11': true, 'CS-12': true, 'CS-13': true,
  'CS-15': true, 'CS-16': true, 'CS-17': true, 'CS-18': true
};

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isImported(state, ctx) {
  if (ctx && ctx.imported === true) { return true; }
  if (!state) { return false; }
  return state.readOnly === true || state.workflowStatus === 'legacy_completed' || state.integrationStatus === 'unknown_legacy';
}

function profileOf(state) {
  if (!state) { return null; }
  if (profiles.PROFILES.indexOf(state.workflowProfile) !== -1) { return state.workflowProfile; }
  return profiles.deriveProfile(state.kind);
}

function identityOf(value) {
  if (!validator.isPlainObject(value)) { return null; }
  if ((value.kind !== 'commit' && value.kind !== 'tree')) { return null; }
  if (typeof value.sha !== 'string' || !HEX_RE.test(value.sha)) { return null; }
  return { kind: value.kind, sha: value.sha };
}

function artifactIdentityOf(state) {
  if (!validator.isPlainObject(state.artifact)) { return null; }
  var direct = identityOf(state.artifact.identity);
  if (direct) { return direct; }
  if (typeof state.artifact.commitSha === 'string' && HEX_RE.test(state.artifact.commitSha)) {
    return { kind: 'commit', sha: state.artifact.commitSha };
  }
  if (typeof state.artifact.treeSha === 'string' && HEX_RE.test(state.artifact.treeSha)) {
    return { kind: 'tree', sha: state.artifact.treeSha };
  }
  return null;
}

function reviewIdentityOf(state) {
  if (!validator.isPlainObject(state.review)) { return null; }
  return identityOf(state.review.reviewedIdentity);
}

function identityKey(identity) {
  return identity ? identity.kind + ':' + identity.sha : null;
}

function identitiesDiffer(a, b) {
  if (!a || !b) { return false; }
  return a.kind !== b.kind || a.sha !== b.sha;
}

function sameIdentity(a, b) {
  if (!a || !b) { return false; }
  return a.kind === b.kind && a.sha === b.sha;
}

function reviewMatchesArtifact(state, messages, label) {
  var artifact = artifactIdentityOf(state);
  var reviewed = reviewIdentityOf(state);
  if (!artifact) {
    messages.push(label + ' requires a recorded current artifact identity');
  }
  if (!reviewed) {
    messages.push(label + ' requires review.reviewedIdentity');
  }
  if (artifact && reviewed && !sameIdentity(artifact, reviewed)) {
    messages.push(label + ' requires review.reviewedIdentity to equal the current artifact identity');
  }
  if (validator.isPlainObject(state.review) && state.review.reviewedArtifactId !== undefined && artifact) {
    if (state.review.reviewedArtifactId !== identityKey(artifact)) {
      messages.push(label + ' requires review.reviewedArtifactId to equal ' + identityKey(artifact));
    }
  }
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

var RULES = [
  {
    id: 'CS-01',
    title: 'Profile/axis compatibility',
    scope: 'state',
    summary: 'Non-engineering profiles keep execution/review/integration not_applicable; engineering uses all three axes.',
    check: function (state) {
      var messages = [];
      var profile = profileOf(state);
      if (profiles.PROFILES.indexOf(profile) === -1) {
        return ['workflow profile cannot be derived (unknown kind/profile)'];
      }
      ENGINEERING_SIDES.forEach(function (axis) {
        if (AXIS_VALUES[axis].indexOf(state[axis]) === -1) {
          messages.push(axis + ' is missing or invalid (' + String(state[axis]) + ')');
          return;
        }
        if (profile !== 'engineering' && state[axis] !== 'not_applicable') {
          messages.push(axis + ' must be not_applicable for the ' + profile + ' profile (CS-01)');
        }
        if (profile === 'engineering' && state[axis] === 'not_applicable') {
          messages.push(axis + ' cannot be not_applicable for the engineering profile (CS-01)');
        }
      });
      return messages;
    }
  },
  {
    id: 'CS-02',
    title: 'Execution requires approval',
    scope: 'state',
    summary: 'Active/built execution states require workflowStatus=approved (built is also valid under workflowStatus=completed, as required by CS-12).',
    check: function (state) {
      if (ACTIVE_EXECUTION.indexOf(state.executionStatus) === -1) { return []; }
      if (state.workflowStatus === 'approved') { return []; }
      // CS-12 requires engineering completion to keep executionStatus=built; that state is valid.
      if (state.executionStatus === 'built' && state.workflowStatus === 'completed') { return []; }
      return ['executionStatus=' + state.executionStatus + ' requires workflowStatus=approved (CS-02)'];
    }
  },
  {
    id: 'CS-03',
    title: 'Plan gate',
    scope: 'state',
    summary: 'Started engineering execution requires an approved plan version whose stored hash equals the current plan hash.',
    check: function (state, ctx) {
      if (profileOf(state) !== 'engineering') { return []; }
      if (STARTED_EXECUTION.indexOf(state.executionStatus) === -1) { return []; }
      var context = ctx || {};
      var plan = context.plan !== undefined ? context.plan : state.plan;
      if (!validator.isPlainObject(plan)) {
        return ['engineering execution requires approved plan version evidence (CS-03)'];
      }
      var messages = [];
      if (plan.status !== 'approved') {
        messages.push('plan version status must be approved (got ' + String(plan.status) + ') (CS-03)');
      }
      if (typeof plan.contentHash !== 'string' || !HASH64_RE.test(plan.contentHash)) {
        messages.push('plan contentHash is missing or not a sha256 hex string (CS-03)');
      }
      var currentHash = plan.currentHash !== undefined ? plan.currentHash : context.currentPlanHash;
      if (currentHash === undefined || currentHash === null) {
        messages.push('current plan hash is required to verify the plan gate (CS-03)');
      } else if (plan.contentHash !== currentHash) {
        messages.push('plan contentHash does not equal the current plan hash (CS-03)');
      }
      return messages;
    }
  },
  {
    id: 'CS-04',
    title: 'Artifact evidence',
    scope: 'state',
    summary: 'executionStatus=built requires a recorded artifact identity (executionId, branch, baseBranch, baseCommit, commit/tree).',
    check: function (state) {
      if (state.executionStatus !== 'built') { return []; }
      var artifact = state.artifact;
      if (!validator.isPlainObject(artifact)) {
        return ['executionStatus=built requires a recorded artifact identity (CS-04)'];
      }
      var messages = [];
      if (!isNonEmptyString(artifact.executionId)) { messages.push('artifact.executionId is required (CS-04)'); }
      if (!isNonEmptyString(artifact.branch)) { messages.push('artifact.branch is required (CS-04)'); }
      if (!isNonEmptyString(artifact.baseBranch)) { messages.push('artifact.baseBranch is required (CS-04)'); }
      if (typeof artifact.baseCommit !== 'string' || !HEX_RE.test(artifact.baseCommit)) {
        messages.push('artifact.baseCommit is required (40-64 hex) (CS-04)');
      }
      if (!artifactIdentityOf(state)) {
        messages.push('artifact requires identity {kind,sha} or commit/tree evidence (CS-04)');
      }
      return messages;
    }
  },
  {
    id: 'CS-05',
    title: 'Review bound to identity',
    scope: 'state',
    summary: 'reviewStatus=passed requires executionStatus=built, verdict OK, and reviewedArtifactId equal to the current artifact identity.',
    check: function (state) {
      if (state.reviewStatus !== 'passed') { return []; }
      var messages = [];
      if (state.executionStatus !== 'built') {
        messages.push('reviewStatus=passed requires executionStatus=built (CS-05)');
      }
      if (!validator.isPlainObject(state.review)) {
        messages.push('reviewStatus=passed requires a recorded review result (CS-05)');
        return messages;
      }
      if (state.review.verdict !== 'OK') {
        messages.push('reviewStatus=passed requires review.verdict=OK (CS-05)');
      }
      reviewMatchesArtifact(state, messages, 'reviewStatus=passed');
      return messages;
    }
  },
  {
    id: 'CS-06',
    title: 'Blocked review',
    scope: 'state',
    summary: 'reviewStatus=blocked requires executionStatus=built and a recorded BLOCKER review result referencing the current artifact.',
    check: function (state) {
      if (state.reviewStatus !== 'blocked') { return []; }
      var messages = [];
      if (state.executionStatus !== 'built') {
        messages.push('reviewStatus=blocked requires executionStatus=built (CS-06)');
      }
      if (!validator.isPlainObject(state.review)) {
        messages.push('reviewStatus=blocked requires a recorded BLOCKER review result (CS-06)');
        return messages;
      }
      if (state.review.verdict !== 'BLOCKER') {
        messages.push('reviewStatus=blocked requires review.verdict=BLOCKER (CS-06)');
      }
      reviewMatchesArtifact(state, messages, 'reviewStatus=blocked');
      return messages;
    }
  },
  {
    id: 'CS-07',
    title: 'Invalid review',
    scope: 'state',
    summary: 'reviewStatus=error requires a review attempt with parse/validation error; finish and integration are forbidden.',
    check: function (state) {
      if (state.reviewStatus !== 'error') { return []; }
      var messages = [];
      if (!validator.isPlainObject(state.review) || !isNonEmptyString(state.review.error)) {
        messages.push('reviewStatus=error requires a review attempt with a parse/validation error (CS-07)');
      }
      if (state.workflowStatus === 'completed') {
        messages.push('workflowStatus=completed is forbidden while reviewStatus=error (CS-07)');
      }
      if (['committed', 'ready_to_merge', 'merged'].indexOf(state.integrationStatus) !== -1) {
        messages.push('integrationStatus=' + state.integrationStatus + ' is forbidden while reviewStatus=error (CS-07)');
      }
      return messages;
    }
  },
  {
    id: 'CS-08',
    title: 'Stale review',
    scope: 'state',
    summary: 'reviewStatus=stale whenever current artifact identity differs from reviewed identity; finish and integration are forbidden until re-review passes.',
    check: function (state) {
      var messages = [];
      var artifact = artifactIdentityOf(state);
      var reviewed = reviewIdentityOf(state);
      var mismatch = identitiesDiffer(artifact, reviewed);
      if (state.reviewStatus === 'stale') {
        if (!artifact || !reviewed) {
          messages.push('reviewStatus=stale requires both the current artifact identity and the reviewed identity (CS-08)');
        } else if (!mismatch) {
          messages.push('reviewStatus=stale requires the current artifact identity to differ from the reviewed identity (CS-08)');
        }
        if (state.workflowStatus === 'completed') {
          messages.push('workflowStatus=completed is forbidden while reviewStatus=stale (CS-08)');
        }
        if (['committed', 'ready_to_merge', 'merged'].indexOf(state.integrationStatus) !== -1) {
          messages.push('integrationStatus=' + state.integrationStatus + ' is forbidden while reviewStatus=stale (CS-08)');
        }
      } else if ((state.reviewStatus === 'passed' || state.reviewStatus === 'blocked') && mismatch) {
        messages.push('reviewStatus must be stale when the current artifact differs from the reviewed identity (CS-08)');
      }
      return messages;
    }
  },
  {
    id: 'CS-09',
    title: 'Committed requires verified review',
    scope: 'state',
    summary: 'integrationStatus=committed requires reviewStatus=passed and a commit/tree SHA equal to the reviewed identity.',
    check: function (state) {
      if (state.integrationStatus !== 'committed') { return []; }
      var messages = [];
      if (state.reviewStatus !== 'passed') {
        messages.push('integrationStatus=committed requires reviewStatus=passed (CS-09)');
      }
      var artifact = artifactIdentityOf(state);
      var reviewed = reviewIdentityOf(state);
      if (!artifact) {
        messages.push('integrationStatus=committed requires a recorded artifact identity (CS-09)');
      }
      if (!reviewed) {
        messages.push('integrationStatus=committed requires review.reviewedIdentity (CS-09)');
      }
      if (artifact && reviewed && !sameIdentity(artifact, reviewed)) {
        messages.push('committed artifact SHA must equal the reviewed identity (CS-09)');
      }
      return messages;
    }
  },
  {
    id: 'CS-10',
    title: 'Ready to merge',
    scope: 'state',
    summary: 'integrationStatus=ready_to_merge requires a committed artifact and reviewStatus still passed (not stale).',
    check: function (state) {
      if (state.integrationStatus !== 'ready_to_merge') { return []; }
      var messages = [];
      if (state.reviewStatus !== 'passed') {
        messages.push('integrationStatus=ready_to_merge requires reviewStatus=passed (CS-10)');
      }
      var artifact = artifactIdentityOf(state);
      var reviewed = reviewIdentityOf(state);
      if (!artifact || !reviewed || !sameIdentity(artifact, reviewed)) {
        messages.push('integrationStatus=ready_to_merge requires a committed artifact matching the reviewed identity (CS-10)');
      }
      return messages;
    }
  },
  {
    id: 'CS-11',
    title: 'Human-controlled merge',
    scope: 'state',
    summary: 'integrationStatus=merged requires prior ready_to_merge plus integration evidence; never inferred from legacy done or git state alone.',
    check: function (state) {
      if (state.integrationStatus !== 'merged') { return []; }
      var messages = [];
      if (state.reviewStatus !== 'passed') {
        messages.push('integrationStatus=merged requires a passed review (prior ready_to_merge) (CS-11)');
      }
      var artifact = artifactIdentityOf(state);
      var reviewed = reviewIdentityOf(state);
      if (!artifact || !reviewed || !sameIdentity(artifact, reviewed)) {
        messages.push('integrationStatus=merged requires a committed artifact matching the reviewed identity (CS-11)');
      }
      var evidence = state.integrationEvidence;
      if (!validator.isPlainObject(evidence)) {
        messages.push('integrationStatus=merged requires an integration evidence record (CS-11)');
        return messages;
      }
      if (evidence.method !== 'manual_merge' && evidence.method !== 'detected_merge') {
        messages.push('integration evidence method must be manual_merge or detected_merge (CS-11)');
      }
      if (typeof evidence.commitSha !== 'string' || !HEX_RE.test(evidence.commitSha)) {
        messages.push('integration evidence commitSha must be 40-64 hex (CS-11)');
      }
      if (!isNonEmptyString(evidence.actor) && !isNonEmptyString(evidence.confirmedBy)) {
        messages.push('integration evidence requires actor or confirmedBy (CS-11)');
      }
      if (!validator.isIsoUtcTimestamp(evidence.confirmedAt)) {
        messages.push('integration evidence confirmedAt must be an ISO-8601 UTC timestamp (CS-11)');
      }
      if (!isNonEmptyString(evidence.note) && !isNonEmptyString(evidence.evidenceRef)) {
        messages.push('integration evidence requires note or evidenceRef (CS-11)');
      }
      if (artifact && artifact.kind === 'commit' && typeof evidence.commitSha === 'string' && evidence.commitSha !== artifact.sha) {
        messages.push('integration evidence commitSha must equal the committed artifact SHA (CS-11)');
      }
      return messages;
    }
  },
  {
    id: 'CS-12',
    title: 'Completion',
    scope: 'state',
    summary: 'Engineering completion requires built + passed review + committed/ready_to_merge/merged; Documentation/Information requires a recorded deliverable/answer.',
    check: function (state) {
      if (state.workflowStatus !== 'completed') { return []; }
      var messages = [];
      var profile = profileOf(state);
      if (profile === 'engineering') {
        if (state.executionStatus !== 'built') {
          messages.push('engineering completion requires executionStatus=built (CS-12)');
        }
        if (state.reviewStatus !== 'passed') {
          messages.push('engineering completion requires reviewStatus=passed (CS-12)');
        }
        if (['committed', 'ready_to_merge', 'merged'].indexOf(state.integrationStatus) === -1) {
          messages.push('engineering completion requires integrationStatus committed/ready_to_merge/merged (CS-12)');
        }
      } else if (profile === 'documentation' || profile === 'information') {
        var deliverable = state.deliverable !== undefined ? state.deliverable : state.result;
        if (!isNonEmptyString(deliverable)) {
          messages.push(profile + ' completion requires a recorded deliverable/answer (CS-12)');
        }
      } else {
        messages.push('completion requires a valid workflow profile (CS-12)');
      }
      return messages;
    }
  },
  {
    id: 'CS-13',
    title: 'Rejection',
    scope: 'state',
    summary: 'workflowStatus=rejected requires execution not_started/not_applicable and no execution attempt on a rejected plan version.',
    check: function (state, ctx) {
      if (state.workflowStatus !== 'rejected') { return []; }
      var messages = [];
      if (['not_started', 'not_applicable'].indexOf(state.executionStatus) === -1) {
        messages.push('workflowStatus=rejected requires executionStatus not_started or not_applicable (CS-13)');
      }
      if (validator.isPlainObject(state.plan) && state.plan.status === 'approved') {
        messages.push('a rejected request cannot reference an approved plan version (CS-13)');
      }
      var context = ctx || {};
      if (context.executionAttemptOnRejectedPlan === true || state.planExecutedOnRejected === true) {
        messages.push('no execution attempt may run on a rejected plan version (CS-13)');
      }
      return messages;
    }
  },
  {
    id: 'CS-14',
    title: 'Legacy read-only',
    scope: 'state',
    summary: 'legacy_completed and unknown_legacy are imported-only with no outbound transitions; they never imply merged/committed.',
    check: function (state, ctx) {
      var messages = [];
      var context = ctx || {};
      if (state.workflowStatus === 'legacy_completed') {
        if (['unknown_legacy', 'not_applicable'].indexOf(state.integrationStatus) === -1) {
          messages.push('legacy_completed never implies committed/ready_to_merge/merged (CS-14)');
        }
      }
      if (state.integrationStatus === 'unknown_legacy' && state.workflowStatus !== 'legacy_completed') {
        messages.push('unknown_legacy is reserved for imported legacy_completed records (CS-14)');
      }
      if ((state.workflowStatus === 'legacy_completed' || state.integrationStatus === 'unknown_legacy') && state.transitionsAllowed === true) {
        messages.push('imported legacy records are read-only; transitionsAllowed must be false (CS-14)');
      }
      if ((state.workflowStatus === 'legacy_completed' || state.integrationStatus === 'unknown_legacy') && context.transition) {
        messages.push('no outbound transitions from imported legacy records (CS-14)');
      }
      return messages;
    }
  },
  {
    id: 'CS-15',
    title: 'Cancellation order',
    scope: 'state',
    summary: 'workflowStatus=cancelled requires executionStatus cancelled/not_started/not_applicable; an active execution must transition to cancelled first.',
    check: function (state) {
      if (state.workflowStatus !== 'cancelled') { return []; }
      if (['cancelled', 'not_started', 'not_applicable'].indexOf(state.executionStatus) === -1) {
        return ['workflowStatus=cancelled requires executionStatus cancelled/not_started/not_applicable (active execution must be cancelled first) (CS-15)'];
      }
      return [];
    }
  },
  {
    id: 'CS-16',
    title: 'Pause/resume',
    scope: 'state+transition',
    summary: 'paused keeps workflowStatus=approved and can resume only via paused -> queued.',
    check: function (state, ctx) {
      var messages = [];
      if (state.executionStatus === 'paused' && state.workflowStatus !== 'approved') {
        messages.push('executionStatus=paused requires workflowStatus=approved (CS-16)');
      }
      var context = ctx || {};
      var transition = context.transition;
      if (validator.isPlainObject(transition) && transition.axis === 'execution' && transition.from === 'paused') {
        if (['queued', 'interrupted', 'cancelled'].indexOf(transition.to) === -1) {
          messages.push('paused may resume only via paused -> queued (CS-16)');
        }
      }
      return messages;
    }
  },
  {
    id: 'CS-17',
    title: 'Interruption',
    scope: 'state+transition',
    summary: 'interrupted only from queued/running/validating/paused on stale-lease/dead-worker evidence.',
    check: function (state, ctx) {
      var messages = [];
      var context = ctx || {};
      var evidence = context.interruptionEvidence !== undefined ? context.interruptionEvidence : state.interruptionEvidence;
      var validEvidence = validator.isPlainObject(evidence) && (evidence.reason === 'lease_expired' || evidence.reason === 'worker_dead');
      if (state.executionStatus === 'interrupted' && !validEvidence) {
        messages.push('executionStatus=interrupted requires interruption evidence (lease_expired or worker_dead) (CS-17)');
      }
      var transition = context.transition;
      if (validator.isPlainObject(transition) && transition.axis === 'execution' && transition.to === 'interrupted') {
        if (INTERRUPTIBLE_EXECUTION.indexOf(transition.from) === -1) {
          messages.push('interrupted is only allowed from queued/running/validating/paused (CS-17)');
        }
        if (!validEvidence) {
          messages.push('interrupted transition requires stale-lease/dead-worker evidence (CS-17)');
        }
      }
      return messages;
    }
  },
  {
    id: 'CS-18',
    title: 'Failure evidence',
    scope: 'state',
    summary: 'failed, timed_out, budget_exceeded require an error record following the standard error contract.',
    check: function (state) {
      if (FAILED_EXECUTION.indexOf(state.executionStatus) === -1) { return []; }
      if (!validator.isPlainObject(state.error)) {
        return ['executionStatus=' + state.executionStatus + ' requires an error record (CS-18)'];
      }
      var check = errorsContract.validateError(state.error);
      if (!check.valid) {
        return ['error record violates the error contract (CS-18): ' + check.errors.map(function (e) { return e.path + ' ' + e.message; }).join('; ')];
      }
      return [];
    }
  },
  {
    id: 'CS-19',
    title: 'Transition events',
    scope: 'transition',
    summary: 'Every accepted transition emits request.status.changed with axis/from/to/requestId/actor-or-source in the same logical operation.',
    check: function (state, ctx) {
      var context = ctx || {};
      var transitions = Array.isArray(context.transitions) ? context.transitions : (validator.isPlainObject(context.transition) ? [context.transition] : []);
      if (transitions.length === 0) { return []; }
      if (!Array.isArray(context.events)) {
        return ['transition events are required (request.status.changed) (CS-19)'];
      }
      var messages = [];
      transitions.forEach(function (transition, index) {
        var expectedRequestId = transition.requestId !== undefined ? transition.requestId : (context.requestId !== undefined ? context.requestId : state.id);
        var found = context.events.some(function (event) {
          if (!validator.isPlainObject(event) || event.type !== 'request.status.changed' || !validator.isPlainObject(event.data)) { return false; }
          if (event.data.axis !== transition.axis || event.data.from !== transition.from || event.data.to !== transition.to) { return false; }
          if (expectedRequestId !== undefined && event.requestId !== expectedRequestId) { return false; }
          return isNonEmptyString(event.source) || isNonEmptyString(event.data.actor) || isNonEmptyString(event.data.source);
        });
        if (!found) {
          messages.push('missing request.status.changed event for transition[' + index + '] ' + transition.axis + ' ' + transition.from + ' -> ' + transition.to + ' (CS-19)');
        }
      });
      return messages;
    }
  },
  {
    id: 'CS-20',
    title: 'Concurrency control',
    scope: 'state+transition',
    summary: 'Transitions use compare-and-set on rowVersion to prevent lost updates.',
    check: function (state, ctx) {
      var messages = [];
      if (state.rowVersion !== undefined && !(typeof state.rowVersion === 'number' && Number.isInteger(state.rowVersion) && state.rowVersion >= 0)) {
        messages.push('rowVersion must be a non-negative integer (CS-20)');
      }
      var context = ctx || {};
      if (context.expectedRowVersion !== undefined) {
        if (state.rowVersion !== context.expectedRowVersion) {
          messages.push('rowVersion mismatch: expected ' + String(context.expectedRowVersion) + ', found ' + String(state.rowVersion) + ' (compare-and-set) (CS-20)');
        }
        if (context.nextRowVersion !== undefined && context.nextRowVersion !== context.expectedRowVersion + 1) {
          messages.push('nextRowVersion must equal expectedRowVersion + 1 (CS-20)');
        }
      } else if (context.nextRowVersion !== undefined && state.rowVersion !== undefined && context.nextRowVersion !== state.rowVersion + 1) {
        messages.push('nextRowVersion must equal current rowVersion + 1 (CS-20)');
      }
      return messages;
    }
  },
  {
    id: 'CS-21',
    title: 'No silent legacy rewrite',
    scope: 'operation',
    summary: 'The legacy adapter never writes; any live-data normalization requires explicit human approval + backup.',
    check: function (state, ctx) {
      var messages = [];
      var context = ctx || {};
      if (context.adapterWrote === true || context.wroteLegacyData === true || context.inputMutated === true) {
        messages.push('legacy records must not be rewritten by the adapter (CS-21)');
      }
      if (state && state.readOnly === true && state.transitionsAllowed === true) {
        messages.push('a read-only legacy state cannot allow transitions (CS-21)');
      }
      if (validator.isPlainObject(context.adapterOutput)) {
        if (context.adapterOutput.readOnly !== true) {
          messages.push('legacy adapter output must declare readOnly: true (CS-21)');
        }
        if (context.adapterOutput.transitionsAllowed !== false) {
          messages.push('legacy adapter output must declare transitionsAllowed: false (CS-21)');
        }
      }
      return messages;
    }
  }
];

var RULES_BY_ID = Object.freeze(RULES.reduce(function (acc, rule) { acc[rule.id] = rule; return acc; }, {}));
var RULE_IDS = RULES.map(function (rule) { return rule.id; });

/**
 * Run one rule. Returns an array of violation messages (empty when satisfied).
 */
function checkRule(ruleId, state, ctx) {
  var rule = RULES_BY_ID[ruleId];
  if (!rule) { throw new Error('unknown consistency rule: ' + ruleId); }
  if (!validator.isPlainObject(state)) { return ['state must be a plain object']; }
  return rule.check(state, ctx || {});
}

/**
 * Check all rules against a state snapshot.
 * Returns { valid, violations: [{ rule, scope, message }] }.
 * Imported read-only records skip the transition-oriented rules and are guarded by CS-01/CS-14/CS-21.
 */
function checkConsistency(state, ctx) {
  var context = ctx || {};
  var violations = [];
  if (!validator.isPlainObject(state)) {
    return { valid: false, violations: [{ rule: 'STATE', scope: 'state', message: 'state must be a plain object' }] };
  }
  var imported = isImported(state, context);
  RULES.forEach(function (rule) {
    if (imported && IMPORTED_EXEMPT[rule.id] === true) { return; }
    var messages = rule.check(state, context) || [];
    messages.forEach(function (message) {
      violations.push({ rule: rule.id, scope: rule.scope, message: message });
    });
  });
  return { valid: violations.length === 0, violations: violations };
}

module.exports = {
  RULES: RULES,
  RULES_BY_ID: RULES_BY_ID,
  RULE_IDS: RULE_IDS,
  IMPORTED_EXEMPT: IMPORTED_EXEMPT,
  checkRule: checkRule,
  checkConsistency: checkConsistency
};
