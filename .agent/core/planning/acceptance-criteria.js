// Reads the acceptance criteria of a plan (V2 phase 01E): the list under a heading
// "Acceptance Criteria". They are part of the plan file, so the hash the user approves covers them.
// A plan without the section has no criteria. Checking them against the code is PHASE 05; here they
// are recorded at approval and given to the reviewer.
'use strict';

var HEADING = /^#{1,6}\s*(acceptance criteria|معايير القبول)\s*:?\s*$/i;
// A bullet or a numbered item, with or without a checkbox.
var ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]?\]\s*)?(.+?)\s*$/;
var MAX_ITEMS = 50;
var MAX_LENGTH = 200;   // the longest criterion the review contract accepts

function parse(planText) {
  var lines = String(planText || '').split(/\r?\n/);
  var found = [];
  var inside = false;
  for (var i = 0; i < lines.length; i++) {
    if (/^#{1,6}\s/.test(lines[i])) {
      if (inside) { break; }
      inside = HEADING.test(lines[i].trim());
      continue;
    }
    var item = inside && lines[i].match(ITEM);
    if (item && found.length < MAX_ITEMS) { found.push(item[1].slice(0, MAX_LENGTH)); }
  }
  return found;
}

module.exports = { parse: parse };
