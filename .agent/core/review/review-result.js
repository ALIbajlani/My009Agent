// Reads what the reviewer answered (V2 phase 01E). Two formats are accepted:
//   old         the first line is "VERDICT: OK" or "VERDICT: BLOCKER"
//   structured  that line, the findings, and a ```json block at the end; or an answer that is only
//               the json
// Anything else gives the verdict NONE with a reason, which the state machine records as a review
// error. An answer that cannot be trusted never passes: a json block alone inside other text does
// not decide (a reviewer may quote one from the diff), and a block that contradicts the first
// line, or its own findings, is an error.
'use strict';

var CONTRACT = require('../contracts/review-result.js');

function none(reason) {
  return { verdict: 'NONE', format: 'legacy_first_line', error: String(reason).slice(0, 1900) };
}

// The json text of the answer, or null when it has none.
function jsonPart(body, hasVerdictLine) {
  if (body.charAt(0) === '{') { return body; }
  var whole = body.match(/^```(?:json)?\s*\n([\s\S]*?)\n?```$/);
  if (whole) { return whole[1]; }
  if (!hasVerdictLine) { return null; }
  var blocks = body.match(/```json\s*\n[\s\S]*?\n\s*```/g);
  if (!blocks) { return null; }
  return blocks[blocks.length - 1].replace(/^```json\s*\n/, '').replace(/\n\s*```$/, '');
}

// reviewedIdentity is what the worker showed the reviewer: { kind: 'tree' | 'commit', sha }.
function parse(text, reviewedIdentity) {
  var body = String(text || '').trim();
  var firstLine = (body.match(CONTRACT.LEGACY_VERDICT_LINE_PATTERN) || [])[1];
  var json = jsonPart(body, Boolean(firstLine));
  if (json === null) {
    return firstLine ? { verdict: firstLine, format: 'legacy_first_line' } : none('the review has no VERDICT line and no json result');
  }

  var data;
  try { data = JSON.parse(json); } catch (err) { return none('the json result of the review is not valid JSON: ' + err.message); }
  var result;
  try {
    result = CONTRACT.createReviewResult({ verdict: data && data.verdict, summary: data && data.summary, issues: data && data.issues,
      requirements: data && data.requirements, reviewedIdentity: reviewedIdentity, format: 'structured' });
  } catch (err) { return none(err.message); }

  if (firstLine && firstLine !== result.verdict) { return none('the VERDICT line says ' + firstLine + ' and the json result says ' + result.verdict); }
  var blocking = result.issues.some(function (issue) { return issue.severity === 'blocker'; }) ||
    result.requirements.some(function (requirement) { return requirement.status === 'not_met'; });
  if (result.verdict === 'OK' && blocking) { return none('the verdict is OK, but the result lists a blocker or an unmet criterion'); }

  return { verdict: result.verdict, format: 'structured', summary: result.summary, issues: result.issues, requirements: result.requirements };
}

// What the worker adds to the review message. The rules file is not changed: it is cached.
function instructions(criteria) {
  var lines = [
    '',
    'After the findings, end your answer with one json block in this exact form:',
    '```json',
    '{"verdict":"OK or BLOCKER","summary":"one or two sentences","issues":[{"severity":"blocker, major or minor","file":"path","line":1,"message":"what is wrong"}],"requirements":[{"criterion":"the criterion text","status":"met, not_met or unclear","note":"why"}]}',
    '```',
    'The verdict in the block must be the same as the first line. "file", "line" and "note" are optional. Use empty lists when there is nothing to report.'
  ];
  if (criteria && criteria.length) {
    lines.push('Give one entry in "requirements" for each acceptance criterion of the approved plan:');
    criteria.forEach(function (criterion) { lines.push('- ' + criterion); });
  }
  return lines.join('\n');
}

// The saved record of a review, bound to what was reviewed.
function record(request, executionId, reviewedIdentity, parsed) {
  var out = { schemaVersion: '1.0', requestId: request.id, executionId: executionId, reviewedAt: new Date().toISOString(),
    reviewedIdentity: reviewedIdentity, verdict: parsed.verdict, format: parsed.format };
  ['summary', 'issues', 'requirements', 'error'].forEach(function (key) { if (parsed[key] !== undefined) { out[key] = parsed[key]; } });
  return out;
}

module.exports = { parse: parse, instructions: instructions, record: record };
