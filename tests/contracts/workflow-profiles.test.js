'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const profiles = require('../../.agent/core/contracts/workflow-profiles.js');
const config = require('../../.agent/core/contracts/workflow-profiles.json');

test('workflow profiles: config document validates against its schema', () => {
  const res = profiles.validateProfileConfig(config);
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  assert.equal(profiles.SCHEMA_VERSION, '1.0');
  assert.deepEqual(profiles.PROFILES, ['information', 'documentation', 'engineering']);
  assert.deepEqual(profiles.KINDS, ['project', 'update', 'hook', 'mode', 'skill', 'other']);
});

test('workflow profiles: invalid config documents are rejected', () => {
  const empty = profiles.validateProfileConfig({});
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.some((e) => e.keyword === 'required'));

  const downgraded = JSON.parse(JSON.stringify(config));
  downgraded.kindDefaults.project = 'documentation';
  const res1 = profiles.validateProfileConfig(downgraded);
  assert.equal(res1.valid, false);
  assert.ok(res1.errors.some((e) => e.path === '$.kindDefaults.project' && e.keyword === 'contract'));

  const widened = JSON.parse(JSON.stringify(config));
  widened.allowedProfiles.project = ['documentation', 'engineering'];
  const res2 = profiles.validateProfileConfig(widened);
  assert.equal(res2.valid, false);
  assert.ok(res2.errors.some((e) => e.path === '$.allowedProfiles.project' && e.keyword === 'contract'));
});

test('workflow profiles: kind defaults match ADR-OPEN-04 mapping', () => {
  assert.equal(profiles.deriveProfile('project'), 'engineering');
  assert.equal(profiles.deriveProfile('update'), 'engineering');
  assert.equal(profiles.deriveProfile('hook'), 'documentation');
  assert.equal(profiles.deriveProfile('mode'), 'documentation');
  assert.equal(profiles.deriveProfile('skill'), 'documentation');
  assert.equal(profiles.deriveProfile('other'), 'information');
  assert.equal(profiles.deriveProfile('unknown-kind'), null);
});

test('workflow profiles: allowed profiles per kind and hard engineering kinds', () => {
  assert.deepEqual(profiles.allowedProfiles('project'), ['engineering']);
  assert.deepEqual(profiles.allowedProfiles('update'), ['engineering']);
  assert.deepEqual(profiles.allowedProfiles('skill'), ['documentation', 'information', 'engineering']);
  assert.deepEqual(profiles.allowedProfiles('other'), ['information', 'documentation', 'engineering']);
  assert.deepEqual(profiles.allowedProfiles('bogus'), []);
  assert.equal(profiles.isHardEngineeringKind('project'), true);
  assert.equal(profiles.isHardEngineeringKind('update'), true);
  assert.equal(profiles.isHardEngineeringKind('skill'), false);

  assert.equal(profiles.validateProfileAssignment('project', 'engineering').valid, true);
  assert.equal(profiles.validateProfileAssignment('project', 'documentation').valid, false);
  assert.equal(profiles.validateProfileAssignment('update', 'information').valid, false);
  assert.equal(profiles.validateProfileAssignment('skill', 'information').valid, true);
  assert.equal(profiles.validateProfileAssignment('skill', 'engineering').valid, true);
  assert.equal(profiles.validateProfileAssignment('skill', 'bogus').valid, false);
  assert.equal(profiles.validateProfileAssignment('bogus', 'engineering').valid, false);
});

test('workflow profiles: profile specs describe approval, plan gate, axes and completion', () => {
  const info = profiles.profileSpec('information');
  const doc = profiles.profileSpec('documentation');
  const eng = profiles.profileSpec('engineering');

  assert.equal(info.approval, 'none');
  assert.equal(info.planGate, 'optional');
  assert.equal(info.modifiesProjectCode, false);
  assert.deepEqual(info.fastPathWorkflowTargets, ['completed', 'rejected', 'cancelled']);

  assert.equal(doc.approval, 'optional_gate');
  assert.equal(doc.planGate, 'optional');
  assert.equal(doc.modifiesProjectCode, false);
  assert.deepEqual(doc.fastPathWorkflowTargets, ['completed', 'rejected', 'cancelled']);

  assert.equal(eng.approval, 'mandatory_plan');
  assert.equal(eng.planGate, 'required');
  assert.equal(eng.modifiesProjectCode, true);
  assert.deepEqual(eng.fastPathWorkflowTargets, []);

  assert.equal(profiles.profileSpec('bogus'), null);
  assert.deepEqual(profiles.axisApplicability('information'), {
    executionStatus: false, reviewStatus: false, integrationStatus: false
  });
  assert.deepEqual(profiles.axisApplicability('engineering'), {
    executionStatus: true, reviewStatus: true, integrationStatus: true
  });
  assert.equal(profiles.axisApplicability('bogus'), null);
});

test('workflow profiles: initial axes per profile', () => {
  assert.deepEqual(profiles.initialAxes('engineering'), {
    workflowStatus: 'pending', executionStatus: 'not_started', reviewStatus: 'not_reviewed', integrationStatus: 'not_integrated'
  });
  assert.deepEqual(profiles.initialAxes('documentation'), {
    workflowStatus: 'pending', executionStatus: 'not_applicable', reviewStatus: 'not_applicable', integrationStatus: 'not_applicable'
  });
  assert.deepEqual(profiles.initialAxes('information'), {
    workflowStatus: 'pending', executionStatus: 'not_applicable', reviewStatus: 'not_applicable', integrationStatus: 'not_applicable'
  });
  assert.equal(profiles.initialAxes('bogus'), null);
});

test('workflow profiles: classification without change facts uses kind defaults', () => {
  const res = profiles.classifyRequest({ kind: 'project', name: 'anything', text: 'anything' });
  assert.equal(res.profile, 'engineering');
  assert.equal(res.status, 'classified');
  assert.equal(res.basis, 'kind_default');
  assert.equal(res.clarificationRequired, false);

  const explicit = profiles.classifyRequest({ kind: 'skill', workflowProfile: 'engineering' });
  assert.equal(explicit.profile, 'engineering');
  assert.equal(explicit.basis, 'requested_profile');
  assert.equal(explicit.status, 'classified');

  assert.equal(profiles.classifyRequest({ kind: 'bogus' }).status, 'invalid');
  assert.equal(profiles.classifyRequest({ kind: 'project', workflowProfile: 'documentation' }).status, 'invalid');
  assert.equal(profiles.classifyRequest({ kind: 'skill', changeFacts: 'not-an-object' }).status, 'invalid');
  assert.equal(profiles.classifyRequest(null).status, 'invalid');
});

test('workflow profiles: amendment - actual code/behaviour change forces engineering regardless of kind', () => {
  const codeChange = profiles.classifyRequest({ kind: 'skill', changeFacts: { modifiesProjectCode: true } });
  assert.equal(codeChange.profile, 'engineering');
  assert.equal(codeChange.status, 'classified');
  assert.equal(codeChange.basis, 'nature_of_change');
  assert.equal(codeChange.overridesKindHint, true);

  const agentCode = profiles.classifyRequest({ kind: 'hook', changeFacts: { modifiesAgentCode: true } });
  assert.equal(agentCode.profile, 'engineering');

  const behaviour = profiles.classifyRequest({ kind: 'mode', changeFacts: { affectsAgentBehavior: true } });
  assert.equal(behaviour.profile, 'engineering');

  const codeDeliverable = profiles.classifyRequest({ kind: 'other', changeFacts: { deliverableType: 'code' } });
  assert.equal(codeDeliverable.profile, 'engineering');
  assert.equal(codeDeliverable.overridesKindHint, true);

  // An explicit lighter profile cannot hide a code change.
  const override = profiles.classifyRequest({
    kind: 'skill', workflowProfile: 'information', changeFacts: { modifiesProjectCode: true }
  });
  assert.equal(override.profile, 'engineering');
  assert.equal(override.status, 'classified');
  assert.equal(override.basis, 'nature_of_change');
});

test('workflow profiles: amendment - config/docs and read-only/answer classification', () => {
  const configChange = profiles.classifyRequest({ kind: 'other', changeFacts: { modifiesAgentConfig: true } });
  assert.equal(configChange.profile, 'documentation');
  assert.equal(configChange.overridesKindHint, true);

  const configDeliverable = profiles.classifyRequest({ kind: 'other', changeFacts: { deliverableType: 'config' } });
  assert.equal(configDeliverable.profile, 'documentation');

  const answer = profiles.classifyRequest({ kind: 'skill', changeFacts: { readOnly: true } });
  assert.equal(answer.profile, 'information');
  assert.equal(answer.overridesKindHint, true);

  const answerDeliverable = profiles.classifyRequest({ kind: 'other', changeFacts: { deliverableType: 'answer' } });
  assert.equal(answerDeliverable.profile, 'information');
  assert.equal(answerDeliverable.overridesKindHint, false);
});

test('workflow profiles: amendment - ambiguous, conflicting, empty or hard-kind conflict facts require clarification', () => {
  const cases = [
    { kind: 'skill', changeFacts: {} },
    { kind: 'skill', changeFacts: { ambiguous: true, readOnly: true } },
    { kind: 'skill', changeFacts: { certainty: 'ambiguous', modifiesAgentConfig: true } },
    { kind: 'skill', changeFacts: { modifiesProjectCode: true, readOnly: true } },
    { kind: 'skill', changeFacts: { modifiesAgentConfig: true, readOnly: true } },
    { kind: 'project', changeFacts: { readOnly: true } },
    { kind: 'project', changeFacts: { modifiesAgentConfig: true } },
    { kind: 'update', changeFacts: { deliverableType: 'answer' } },
    { kind: 'skill', workflowProfile: 'engineering', changeFacts: { readOnly: true } }
  ];
  cases.forEach((input) => {
    const res = profiles.classifyRequest(input);
    assert.equal(res.status, 'clarification_required', JSON.stringify(input));
    assert.equal(res.profile, null, JSON.stringify(input));
    assert.equal(res.clarificationRequired, true);
    assert.ok(res.clarificationReasons.length > 0);
  });
});

test('workflow profiles: scope-change rule returns to engineering approval or clarification', () => {
  const toEngineering = profiles.classifyScopeChange({
    currentProfile: 'documentation', kind: 'skill', changeFacts: { modifiesProjectCode: true }
  });
  assert.equal(toEngineering.action, 'return_to_engineering_approval');
  assert.equal(toEngineering.profile, 'engineering');

  const stay = profiles.classifyScopeChange({
    currentProfile: 'engineering', kind: 'project', changeFacts: { modifiesProjectCode: true }
  });
  assert.equal(stay.action, 'continue');
  assert.equal(stay.profile, 'engineering');

  const ambiguous = profiles.classifyScopeChange({
    currentProfile: 'documentation', kind: 'skill', changeFacts: { ambiguous: true, readOnly: true }
  });
  assert.equal(ambiguous.action, 'clarification_required');
  assert.equal(ambiguous.profile, null);

  const downgrade = profiles.classifyScopeChange({
    currentProfile: 'engineering', kind: 'skill', changeFacts: { readOnly: true }
  });
  assert.equal(downgrade.action, 'clarification_required');
  assert.equal(downgrade.profile, null);

  const invalid = profiles.classifyScopeChange({ currentProfile: 'bogus', kind: 'skill' });
  assert.equal(invalid.action, 'clarification_required');
  assert.equal(invalid.profile, null);
});
