'use strict';

/**
 * Dependency-free JSON Schema subset validator for Agent 009 contracts (PHASE 01A).
 *
 * Pure functions only: no filesystem, network, clock or state writes.
 * Supported keywords: $ref (local "#/definitions/..."), type, enum, const, required,
 * properties, additionalProperties, items, minItems, maxItems, uniqueItems, minLength,
 * maxLength, pattern, format (date-time, strict ISO-8601 UTC), minimum, maximum,
 * allOf, anyOf, oneOf, not. Annotation keywords are ignored.
 */

var ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isIsoUtcTimestamp(value) {
  if (typeof value !== 'string') { return false; }
  if (!ISO_UTC_RE.test(value)) { return false; }
  var y = Number(value.slice(0, 4));
  var mo = Number(value.slice(5, 7));
  var d = Number(value.slice(8, 10));
  var h = Number(value.slice(11, 13));
  var mi = Number(value.slice(14, 16));
  var s = Number(value.slice(17, 19));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) { return false; }
  var dt = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d &&
    dt.getUTCHours() === h && dt.getUTCMinutes() === mi && dt.getUTCSeconds() === s;
}

function matchesType(expected, value) {
  switch (expected) {
    case 'null': return value === null;
    case 'boolean': return typeof value === 'boolean';
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return typeof value === 'number' && Number.isInteger(value);
    case 'array': return Array.isArray(value);
    case 'object': return isPlainObject(value);
    default: return false;
  }
}

function describeType(value) {
  if (value === null) { return 'null'; }
  if (Array.isArray(value)) { return 'array'; }
  if (typeof value === 'number' && Number.isInteger(value)) { return 'integer'; }
  return typeof value;
}

function deepEqual(a, b) {
  if (a === b) { return true; }
  if (typeof a !== typeof b) { return false; }
  if (a === null || b === null || typeof a !== 'object') { return false; }
  if (Array.isArray(a) !== Array.isArray(b)) { return false; }
  if (Array.isArray(a)) {
    if (a.length !== b.length) { return false; }
    return a.every(function (item, index) { return deepEqual(item, b[index]); });
  }
  var keysA = Object.keys(a);
  var keysB = Object.keys(b);
  if (keysA.length !== keysB.length) { return false; }
  return keysA.every(function (key) {
    return Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]);
  });
}

function childPath(path, key) {
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) { return path + '.' + key; }
  return path + '[' + JSON.stringify(key) + ']';
}

function indexPath(path, index) {
  return path + '[' + index + ']';
}

function resolveRef(ref, root) {
  if (typeof ref !== 'string' || ref.slice(0, 2) !== '#/') { return null; }
  var parts = ref.slice(2).split('/').map(function (part) {
    return part.replace(/~1/g, '/').replace(/~0/g, '~');
  });
  var node = root;
  for (var i = 0; i < parts.length; i += 1) {
    if (node && typeof node === 'object' && Object.prototype.hasOwnProperty.call(node, parts[i])) {
      node = node[parts[i]];
    } else {
      return null;
    }
  }
  return node;
}

function checkNode(node, value, path, root, errors) {
  if (node === true || node === undefined || node === null) { return; }
  if (typeof node !== 'object') { return; }

  if (node.$ref) {
    var target = resolveRef(node.$ref, root);
    if (!target) {
      errors.push({ path: path, keyword: '$ref', message: 'unresolvable $ref ' + node.$ref });
      return;
    }
    checkNode(target, value, path, root, errors);
    return;
  }

  if (node.type !== undefined) {
    var types = Array.isArray(node.type) ? node.type : [node.type];
    var typeOk = types.some(function (t) { return matchesType(t, value); });
    if (!typeOk) {
      errors.push({ path: path, keyword: 'type', message: 'expected ' + types.join('|') + ', got ' + describeType(value) });
      return;
    }
  }

  if (Object.prototype.hasOwnProperty.call(node, 'const') && !deepEqual(node.const, value)) {
    errors.push({ path: path, keyword: 'const', message: 'value must equal ' + JSON.stringify(node.const) });
  }

  if (Array.isArray(node.enum) && !node.enum.some(function (entry) { return deepEqual(entry, value); })) {
    errors.push({
      path: path,
      keyword: 'enum',
      message: 'value must be one of: ' + node.enum.map(function (entry) { return JSON.stringify(entry); }).join(', ')
    });
  }

  if (typeof value === 'string') {
    if (node.minLength !== undefined && value.length < node.minLength) {
      errors.push({ path: path, keyword: 'minLength', message: 'string shorter than ' + node.minLength });
    }
    if (node.maxLength !== undefined && value.length > node.maxLength) {
      errors.push({ path: path, keyword: 'maxLength', message: 'string longer than ' + node.maxLength });
    }
    if (node.pattern !== undefined) {
      var re;
      try { re = new RegExp(node.pattern); } catch (err) { re = null; }
      if (!re) {
        errors.push({ path: path, keyword: 'pattern', message: 'invalid schema pattern ' + node.pattern });
      } else if (!re.test(value)) {
        errors.push({ path: path, keyword: 'pattern', message: 'string does not match ' + node.pattern });
      }
    }
    if (node.format === 'date-time' && !isIsoUtcTimestamp(value)) {
      errors.push({ path: path, keyword: 'format', message: 'value must be an ISO-8601 UTC timestamp (e.g. 2026-12-20T12:00:00.000Z)' });
    }
  }

  if (typeof value === 'number') {
    if (node.minimum !== undefined && value < node.minimum) {
      errors.push({ path: path, keyword: 'minimum', message: 'value must be >= ' + node.minimum });
    }
    if (node.maximum !== undefined && value > node.maximum) {
      errors.push({ path: path, keyword: 'maximum', message: 'value must be <= ' + node.maximum });
    }
  }

  if (Array.isArray(value)) {
    if (node.minItems !== undefined && value.length < node.minItems) {
      errors.push({ path: path, keyword: 'minItems', message: 'array has fewer than ' + node.minItems + ' items' });
    }
    if (node.maxItems !== undefined && value.length > node.maxItems) {
      errors.push({ path: path, keyword: 'maxItems', message: 'array has more than ' + node.maxItems + ' items' });
    }
    if (node.uniqueItems === true) {
      for (var i = 0; i < value.length; i += 1) {
        for (var j = i + 1; j < value.length; j += 1) {
          if (deepEqual(value[i], value[j])) {
            errors.push({ path: indexPath(path, j), keyword: 'uniqueItems', message: 'array items must be unique' });
          }
        }
      }
    }
    if (node.items !== undefined) {
      if (Array.isArray(node.items)) {
        for (var k = 0; k < value.length; k += 1) {
          if (node.items[k] !== undefined) { checkNode(node.items[k], value[k], indexPath(path, k), root, errors); }
        }
      } else {
        for (var m = 0; m < value.length; m += 1) {
          checkNode(node.items, value[m], indexPath(path, m), root, errors);
        }
      }
    }
  }

  if (isPlainObject(value)) {
    if (Array.isArray(node.required)) {
      node.required.forEach(function (key) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) {
          errors.push({ path: childPath(path, key), keyword: 'required', message: 'required field is missing' });
        }
      });
    }
    var props = isPlainObject(node.properties) ? node.properties : {};
    Object.keys(props).forEach(function (key) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        checkNode(props[key], value[key], childPath(path, key), root, errors);
      }
    });
    if (node.additionalProperties === false) {
      Object.keys(value).forEach(function (key) {
        if (!Object.prototype.hasOwnProperty.call(props, key)) {
          errors.push({ path: childPath(path, key), keyword: 'additionalProperties', message: 'additional property is not allowed' });
        }
      });
    } else if (isPlainObject(node.additionalProperties)) {
      Object.keys(value).forEach(function (key) {
        if (!Object.prototype.hasOwnProperty.call(props, key)) {
          checkNode(node.additionalProperties, value[key], childPath(path, key), root, errors);
        }
      });
    }
  }

  if (Array.isArray(node.allOf)) {
    node.allOf.forEach(function (sub) { checkNode(sub, value, path, root, errors); });
  }
  if (Array.isArray(node.anyOf)) {
    var anyOk = node.anyOf.some(function (sub) {
      var branchErrors = [];
      checkNode(sub, value, path, root, branchErrors);
      return branchErrors.length === 0;
    });
    if (!anyOk) {
      errors.push({ path: path, keyword: 'anyOf', message: 'value does not match any allowed shape' });
    }
  }
  if (Array.isArray(node.oneOf)) {
    var matches = 0;
    node.oneOf.forEach(function (sub) {
      var branchErrors = [];
      checkNode(sub, value, path, root, branchErrors);
      if (branchErrors.length === 0) { matches += 1; }
    });
    if (matches !== 1) {
      errors.push({
        path: path,
        keyword: 'oneOf',
        message: matches === 0 ? 'value does not match any allowed shape' : 'value matches more than one allowed shape'
      });
    }
  }
  if (node.not !== undefined) {
    var notErrors = [];
    checkNode(node.not, value, path, root, notErrors);
    if (notErrors.length === 0) {
      errors.push({ path: path, keyword: 'not', message: 'value matches a disallowed shape' });
    }
  }
}

function validate(schema, value) {
  var errors = [];
  if (!isPlainObject(schema)) {
    errors.push({ path: '$', keyword: 'schema', message: 'schema must be an object' });
    return { valid: false, errors: errors };
  }
  checkNode(schema, value, '$', schema, errors);
  return { valid: errors.length === 0, errors: errors };
}

module.exports = {
  validate: validate,
  isPlainObject: isPlainObject,
  isIsoUtcTimestamp: isIsoUtcTimestamp,
  matchesType: matchesType,
  deepEqual: deepEqual
};
