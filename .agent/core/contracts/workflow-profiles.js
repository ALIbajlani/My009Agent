'use strict';

/**
 * Workflow profile contract (ADR-OPEN-04, approved with amendment 2026-12-20).
 *
 * - Three profiles (information, documentation, engineering) share the four-axis domain model.
 * - Kind->profile defaults preserve the approved legacy mapping and non-project fast-path.
 * - Amendment: requests are classified by the ACTUAL NATURE OF THE CHANGE, not only the request
 *   name/kind. Any software/code change or change affecting agent behaviour follows Engineering and
 *   its approvals. Ambiguous or conflicting change facts require clarification (profile null).
 * - Engineering is always allowed as the stricter path for any kind. project/update can never be
 *   downgraded to a lighter profile.
 *
 * Dependency-free and pure (no filesystem/network writes).
 */

var validator = require('./validate.js');
var configSchema = require('./schemas/workflow-profiles.schema.json');
var config = require('./workflow-profiles.json');

var PROFILES = config.profiles.slice();
var KINDS = config.kinds.slice();
var KIND_DEFAULTS = config.kindDefaults;
var ALLOWED_PROFILES = config.allowedProfiles;
var HARD_ENGINEERING_KINDS = config.hardEngineeringKinds.slice();
var CLASSIFICATION = config.classification;
var PROFILE_SPECS = config.profileSpecs;

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function copy(object) {
  return JSON.parse(JSON.stringify(object));
}

/** Validate the workflow-profiles.json contract document against its schema plus consistency checks. */
function validateProfileConfig(value) {
  var result = validator.validate(configSchema, value);
  var errors = result.errors.slice();
  var doc = validator.isPlainObject(value) ? value : {};
  var profiles = Array.isArray(doc.profiles) ? doc.profiles : [];
  var kinds = Array.isArray(doc.kinds) ? doc.kinds : [];
  if (validator.isPlainObject(doc.kindDefaults)) {
    kinds.forEach(function (kind) {
      if (profiles.indexOf(doc.kindDefaults[kind]) === -1) {
        errors.push({ path: '$.kindDefaults.' + kind, keyword: 'contract', message: 'default profile must be a declared profile' });
        return;
      }
      var allowedForDefault = doc.allowedProfiles && doc.allowedProfiles[kind];
      if (Array.isArray(allowedForDefault) && allowedForDefault.indexOf(doc.kindDefaults[kind]) === -1) {
        errors.push({ path: '$.kindDefaults.' + kind, keyword: 'contract', message: 'default profile must be allowed for its kind' });
      }
    });
  }
  if (validator.isPlainObject(doc.allowedProfiles)) {
    kinds.forEach(function (kind) {
      var allowed = doc.allowedProfiles[kind];
      if (!Array.isArray(allowed) || allowed.length === 0) {
        errors.push({ path: '$.allowedProfiles.' + kind, keyword: 'contract', message: 'allowedProfiles must be a non-empty array' });
        return;
      }
      allowed.forEach(function (profile) {
        if (profiles.indexOf(profile) === -1) {
          errors.push({ path: '$.allowedProfiles.' + kind, keyword: 'contract', message: 'unknown profile ' + profile });
        }
      });
      if (doc.hardEngineeringKinds && doc.hardEngineeringKinds.indexOf(kind) !== -1 &&
          (allowed.length !== 1 || allowed[0] !== 'engineering')) {
        errors.push({ path: '$.allowedProfiles.' + kind, keyword: 'contract', message: 'hard engineering kinds may only allow engineering' });
      }
    });
  }
  return { valid: errors.length === 0, errors: errors };
}

/** Default workflow profile derived from the request kind (legacy records without workflowProfile). */
function deriveProfile(kind) {
  return has(KIND_DEFAULTS, kind) ? KIND_DEFAULTS[kind] : null;
}

function allowedProfiles(kind) {
  return has(ALLOWED_PROFILES, kind) ? ALLOWED_PROFILES[kind].slice() : [];
}

/** Validate an explicit/derived profile assignment for a request kind. */
function validateProfileAssignment(kind, profile) {
  var errors = [];
  if (KINDS.indexOf(kind) === -1) {
    errors.push('unknown request kind: ' + kind);
  }
  if (PROFILES.indexOf(profile) === -1) {
    errors.push('unknown workflow profile: ' + profile);
  }
  if (errors.length === 0 && ALLOWED_PROFILES[kind].indexOf(profile) === -1) {
    errors.push('workflow profile "' + profile + '" is not allowed for kind "' + kind + '"');
  }
  return { valid: errors.length === 0, errors: errors };
}

function isHardEngineeringKind(kind) {
  return HARD_ENGINEERING_KINDS.indexOf(kind) !== -1;
}

function rank(profile) {
  return has(CLASSIFICATION.rank, profile) ? CLASSIFICATION.rank[profile] : -1;
}

function profileSpec(profile) {
  if (!has(PROFILE_SPECS, profile)) { return null; }
  return copy(PROFILE_SPECS[profile]);
}

function initialAxes(profile) {
  if (!has(PROFILE_SPECS, profile)) { return null; }
  return copy(PROFILE_SPECS[profile].initialAxes);
}

function axisApplicability(profile) {
  if (!has(PROFILE_SPECS, profile)) { return null; }
  return copy(PROFILE_SPECS[profile].axesApplicability);
}

function invalidResult(reasons) {
  return {
    profile: null,
    status: 'invalid',
    basis: 'input',
    clarificationRequired: false,
    reasons: reasons.slice(),
    clarificationReasons: [],
    overridesKindHint: false
  };
}

function clarificationResult(reasons, clarificationReasons, overridesKindHint) {
  return {
    profile: null,
    status: 'clarification_required',
    basis: 'nature_of_change',
    clarificationRequired: true,
    reasons: reasons.slice(),
    clarificationReasons: clarificationReasons.slice(),
    overridesKindHint: overridesKindHint === true
  };
}

function result(profile, status, basis, reasons, overridesKindHint) {
  return {
    profile: profile,
    status: status,
    basis: basis,
    clarificationRequired: false,
    reasons: reasons.slice(),
    clarificationReasons: [],
    overridesKindHint: overridesKindHint === true
  };
}

/**
 * Classify a request by workflow profile.
 *
 * request: { kind, name?, text?, workflowProfile?, changeFacts? }
 * changeFacts (structured facts about the actual nature of the change):
 *   { modifiesProjectCode?, modifiesAgentCode?, affectsAgentBehavior?, modifiesAgentConfig?,
 *     readOnly?, deliverableType?: 'code'|'documentation'|'config'|'answer',
 *     ambiguous?, certainty?: 'clear'|'ambiguous' }
 *
 * Returns { profile, status: 'classified'|'clarification_required'|'invalid', basis, reasons,
 *           clarificationRequired, clarificationReasons, overridesKindHint }.
 * When facts are absent, the ADR-OPEN-04 kind defaults apply (legacy fast-path preserved).
 */
function classifyRequest(request) {
  if (!validator.isPlainObject(request)) {
    return invalidResult(['request must be a plain object']);
  }
  var kind = request.kind;
  if (KINDS.indexOf(kind) === -1) {
    return invalidResult(['unknown request kind: ' + String(kind)]);
  }
  var requested = request.workflowProfile;
  if (requested !== undefined && requested !== null) {
    if (PROFILES.indexOf(requested) === -1) {
      return invalidResult(['unknown workflow profile: ' + String(requested)]);
    }
    var assignment = validateProfileAssignment(kind, requested);
    if (!assignment.valid) {
      return invalidResult(assignment.errors);
    }
  }

  var reasons = [];
  var clarificationReasons = [];
  var facts = request.changeFacts;
  var hardEngineering = isHardEngineeringKind(kind);

  if (facts !== undefined && facts !== null) {
    if (!validator.isPlainObject(facts)) {
      return invalidResult(['changeFacts must be a plain object']);
    }
    var engineeringSignal = CLASSIFICATION.engineeringSignals.some(function (flag) { return facts[flag] === true; }) ||
      (has(CLASSIFICATION.deliverableTypes, facts.deliverableType) && CLASSIFICATION.deliverableTypes[facts.deliverableType] === 'engineering');
    var documentationSignal = CLASSIFICATION.documentationSignals.some(function (flag) { return facts[flag] === true; }) ||
      (has(CLASSIFICATION.deliverableTypes, facts.deliverableType) && CLASSIFICATION.deliverableTypes[facts.deliverableType] === 'documentation');
    var informationSignal = CLASSIFICATION.informationSignals.some(function (flag) { return facts[flag] === true; }) ||
      (has(CLASSIFICATION.deliverableTypes, facts.deliverableType) && CLASSIFICATION.deliverableTypes[facts.deliverableType] === 'information');

    if (facts[CLASSIFICATION.ambiguityFlag] === true || facts.certainty === CLASSIFICATION.ambiguityCertainty) {
      clarificationReasons.push('change nature is marked ambiguous');
    }
    if (engineeringSignal && informationSignal) {
      clarificationReasons.push('change modifies code/behaviour and is also described as read-only/answer only');
    }
    if (documentationSignal && informationSignal) {
      clarificationReasons.push('change modifies agent config/documentation and is also described as read-only/answer only');
    }
    var anySignal = engineeringSignal || documentationSignal || informationSignal;
    if (!anySignal && clarificationReasons.length === 0) {
      clarificationReasons.push('changeFacts does not state the nature of the change');
    }
    if (clarificationReasons.length > 0) {
      return clarificationResult(reasons, clarificationReasons, false);
    }

    var classified = engineeringSignal ? 'engineering' : (documentationSignal ? 'documentation' : 'information');
    if (hardEngineering && classified !== 'engineering') {
      return clarificationResult(reasons, [
        'kind "' + kind + '" requires the engineering workflow but the stated change nature is ' + classified + '; clarification required'
      ], false);
    }
    if (requested !== null && requested !== undefined) {
      if (requested === classified) {
        reasons.push('requested profile matches the stated change nature');
      } else if (rank(classified) > rank(requested)) {
        reasons.push('actual change nature (' + classified + ') overrides requested/kind-default profile "' + requested + '"');
      } else {
        return clarificationResult(reasons, [
          'requested profile "' + requested + '" is stricter than the stated change nature (' + classified + '); clarification required'
        ], false);
      }
    } else if (classified !== classifyDefault(kind)) {
      reasons.push('actual change nature (' + classified + ') overrides kind default "' + classifyDefault(kind) + '" for kind "' + kind + '"');
    } else {
      reasons.push('actual change nature matches kind default');
    }
    return result(classified, 'classified', 'nature_of_change', reasons, classified !== classifyDefault(kind));
  }

  if (requested !== null && requested !== undefined) {
    return result(requested, 'classified', 'requested_profile', ['explicit workflowProfile (no change facts supplied)'], false);
  }
  var derived = deriveProfile(kind);
  return result(derived, 'classified', 'kind_default', ['no change facts supplied; kind default applied (ADR-OPEN-04 mapping)'], false);
}

function classifyDefault(kind) {
  return deriveProfile(kind);
}

/**
 * Scope-change rule (WORKFLOW-PROFILES.md section 5, ADR-OPEN-04 amendment).
 * input: { currentProfile, kind, changeFacts }
 * Returns { action: 'continue'|'return_to_engineering_approval'|'clarification_required', profile, reasons, clarificationReasons }.
 */
function classifyScopeChange(input) {
  if (!validator.isPlainObject(input) || PROFILES.indexOf(input.currentProfile) === -1) {
    return { action: 'clarification_required', profile: null, reasons: [], clarificationReasons: ['currentProfile must be a valid workflow profile'] };
  }
  var classified = classifyRequest({ kind: input.kind, changeFacts: input.changeFacts });
  if (classified.status !== 'classified') {
    return {
      action: 'clarification_required',
      profile: null,
      reasons: classified.reasons,
      clarificationReasons: classified.clarificationReasons.length > 0 ? classified.clarificationReasons : classified.reasons
    };
  }
  if (classified.profile === 'engineering' && input.currentProfile !== 'engineering') {
    return {
      action: 'return_to_engineering_approval',
      profile: 'engineering',
      reasons: classified.reasons.concat(['discovered change requires the engineering workflow and approval']),
      clarificationReasons: []
    };
  }
  if (classified.profile !== input.currentProfile && rank(classified.profile) < rank(input.currentProfile)) {
    return {
      action: 'clarification_required',
      profile: null,
      reasons: classified.reasons,
      clarificationReasons: ['change facts suggest a lighter profile (' + classified.profile + ') than the current profile (' + input.currentProfile + '); clarification required']
    };
  }
  return {
    action: 'continue',
    profile: classified.profile,
    reasons: classified.reasons,
    clarificationReasons: []
  };
}

module.exports = {
  SCHEMA_VERSION: config.schemaVersion,
  PROFILES: PROFILES,
  KINDS: KINDS,
  KIND_DEFAULTS: KIND_DEFAULTS,
  ALLOWED_PROFILES: ALLOWED_PROFILES,
  HARD_ENGINEERING_KINDS: HARD_ENGINEERING_KINDS,
  CLASSIFICATION: CLASSIFICATION,
  PROFILE_SPECS: PROFILE_SPECS,
  validateProfileConfig: validateProfileConfig,
  deriveProfile: deriveProfile,
  allowedProfiles: allowedProfiles,
  validateProfileAssignment: validateProfileAssignment,
  isHardEngineeringKind: isHardEngineeringKind,
  profileSpec: profileSpec,
  initialAxes: initialAxes,
  axisApplicability: axisApplicability,
  classifyRequest: classifyRequest,
  classifyScopeChange: classifyScopeChange
};
