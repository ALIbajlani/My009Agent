'use strict';

/**
 * Guarded request writer (PHASE 01B) - the single lifecycle update component for the JSON store.
 *
 * Persistence format is preserved: `.agent/state/requests.json` stays a JSON array
 * (JSON.stringify(list, null, 2) + "\n"). No SQLite, no live-data migration.
 *
 * Concurrency strategy (multiple application processes):
 *   - Every read-modify-write runs inside an exclusive lock file `<requests.json>.lock` created with
 *     O_CREAT|O_EXCL (`wx`). The lock contains {pid, createdAt}; a lock older than `lockStaleMs` is
 *     considered abandoned and broken. Waits poll with a short sleep until `lockTimeoutMs`.
 *   - The list is re-read AFTER the lock is acquired (no stale read outside the lock).
 *   - Compare-and-set: callers may pass `expectedRowVersion` / `expected` (status/axes); the check runs
 *     inside the lock before any write.
 *   - Writes go to a unique temp file in the same directory followed by an atomic rename, so existing
 *     data is preserved when persistence fails (no partial state writes).
 *   - Malformed JSON is never silently replaced: reads fail with a structured error and the file stays
 *     untouched.
 *   - Limitation: external writers that bypass this component (for example the PHASE 01A report noted
 *     the existing server/worker direct writers before integration) do not take the lock. After STEP B
 *     integration all lifecycle writes in the authorized runtime modules go through this component.
 *     This is a JSON-file coordination mechanism, not database-grade multi-host atomicity (PHASE 02
 *     replaces it with SQLite transactions).
 *
 * Events:
 *   - Accepted transitions append their canonical `request.status.changed` events to
 *     `<dir>/transition-events.jsonl` (append-only JSONL) AFTER the state write succeeds.
 *   - Transition calculation is independent from event persistence. If the state write fails, no
 *     event is written and `eventsPersisted` is false. If the state write succeeds but event
 *     persistence fails, the result stays `ok: true, persisted: true` with `eventsPersisted: false`
 *     and `eventPersistenceError`; the transition is never reported as persisted if the state write
 *     failed.
 *
 * Legacy records are lazily canonicalized (pure copy via LegacyStateAdapter.canonicalizeLegacy) inside
 * the lock before a transition; every original and unknown field is preserved and the derived `status`
 * compatibility view is kept up to date. Imported/terminal/unknown legacy records stay read-only.
 */

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var validator = require('../contracts/validate.js');
var errorsContract = require('../contracts/errors.js');
var eventsContract = require('../contracts/events.js');
var requestContract = require('../contracts/request-contract.js');
var machine = require('./request-state-machine.js');
var adapter = require('./legacy-state-adapter.js');
var store = require('../storage/request-store.js');

var REQUEST_ID_RE = /^req-[A-Za-z0-9-]+$/;
var DEFAULT_LOCK_TIMEOUT_MS = 5000;
var DEFAULT_LOCK_STALE_MS = 30000;
var LOCK_RETRY_MS = 20;
var MALFORMED_MESSAGE = 'requests.json is not a valid JSON list. Fix it before continuing: ';
var EVENTS_FILE_NAME = 'transition-events.jsonl';

/** Fields a metadata patch (`patchRequest`) may never change. */
var PATCH_RESERVED_FIELDS = machine.RESERVED_PATCH_FIELDS.concat([
  'plan', 'artifact', 'review', 'integrationEvidence', 'interruptionEvidence', 'error',
  'verdict', 'reviewedTree', 'parallelCommit', 'parallelBaseCommit', 'parallelStaged'
]);

function isPlain(value) {
  return validator.isPlainObject(value);
}

// Node 8 ignores mkdirSync's recursive option, and the agent's hooks and CLI still run on it.
function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  try { fs.mkdirSync(dir); } catch (err) { if (err.code !== 'EEXIST') { throw err; } }
}

function sleep(ms) {
  if (!(ms > 0)) { return; }
  try {
    var buffer = new Int32Array(new SharedArrayBuffer(4));
    Atomics.wait(buffer, 0, 0, ms);
  } catch (err) {
    var end = Date.now() + ms;
    while (Date.now() < end) { /* spin fallback */ }
  }
}

function defaultEventsFile(file) {
  return path.join(path.dirname(file), EVENTS_FILE_NAME);
}

function revisionOf(record) {
  if (isPlain(record) && typeof record.rowVersion === 'number' && Number.isInteger(record.rowVersion) && record.rowVersion >= 0) {
    return record.rowVersion;
  }
  return 0;
}

function indexOfId(list, requestId) {
  for (var i = 0; i < list.length; i++) {
    if (isPlain(list[i]) && list[i].id === requestId) { return i; }
  }
  return -1;
}

function writerFailure(code, message, details, extra) {
  var opts = isPlain(extra) ? extra : {};
  var cleanDetails = {};
  if (isPlain(details)) {
    Object.keys(details).forEach(function (key) {
      if (details[key] !== undefined) { cleanDetails[key] = details[key]; }
    });
  }
  var error;
  try {
    var errorInput = {
      code: code,
      message: String(message || 'request write failed').slice(0, 1900),
      phase: opts.phase || 'state',
      category: null,
      recoverable: opts.recoverable === true,
      details: cleanDetails
    };
    if (typeof opts.requestId === 'string' && REQUEST_ID_RE.test(opts.requestId)) {
      errorInput.requestId = opts.requestId;
    }
    error = errorsContract.createError(errorInput);
  } catch (err) {
    error = {
      code: 'VALIDATION_FAILED',
      message: String(message || 'request write failed').slice(0, 1900),
      phase: 'state',
      category: null,
      recoverable: false,
      details: { reason: 'writer_error' }
    };
  }
  var result = {
    ok: false,
    applied: false,
    persisted: false,
    eventsPersisted: false,
    valid: false,
    record: null,
    error: error,
    problems: [{ code: error.code, message: error.message }],
    violations: [],
    transitions: [],
    events: [],
    explanation: error.code + ': ' + error.message
  };
  if (opts.previous !== undefined) { result.previous = opts.previous; }
  return result;
}

/** Strict read of the requests list; missing file is an empty list, malformed content is an error. */
function readRequestsStrict(file) {
  if (!fs.existsSync(file)) { return { ok: true, records: [] }; }
  var raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return { ok: false, code: 'WORKSPACE_ERROR', message: 'cannot read ' + file + ': ' + err.message, reason: 'read_failed' };
  }
  var parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { ok: false, code: 'VALIDATION_FAILED', message: MALFORMED_MESSAGE + file, reason: 'malformed_requests_file' };
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, code: 'VALIDATION_FAILED', message: MALFORMED_MESSAGE + file, reason: 'malformed_requests_file' };
  }
  return { ok: true, records: parsed };
}

/** Atomic list write: unique temp file in the same directory + rename; original kept on failure. */
function writeListAtomic(file, list) {
  writeTextAtomic(file, JSON.stringify(list, null, 2) + '\n');
}

function writeTextAtomic(file, text) {
  var dir = path.dirname(file);
  ensureDir(dir);
  var tmp = file + '.' + process.pid + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
  try {
    var fd = fs.openSync(tmp, 'wx');
    try {
      fs.writeFileSync(fd, text, 'utf8');
      try { fs.fsyncSync(fd); } catch (err) { /* best effort */ }
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch (cleanupErr) { /* best effort */ }
    throw err;
  }
}

function appendEventsSync(eventsFile, events) {
  if (!Array.isArray(events) || events.length === 0) { return; }
  ensureDir(path.dirname(eventsFile));
  var lines = events.map(function (event) { return JSON.stringify(event); }).join('\n') + '\n';
  fs.appendFileSync(eventsFile, lines, 'utf8');
}

// True when the process that wrote the lock no longer runs (a worker that was killed). Such a
// lock is stale at once. A lock that cannot be read yet, or whose owner cannot be judged, is not.
function ownerGone(lockFile) {
  try {
    var pid = JSON.parse(fs.readFileSync(lockFile, 'utf8')).pid;
    if (typeof pid !== 'number') { return false; }
    try { process.kill(pid, 0); return false; } catch (err) { return err.code === 'ESRCH'; }
  } catch (err) { return false; }
}

function acquireLock(file, options) {
  var opts = isPlain(options) ? options : {};
  var lockFile = file + '.lock';
  var timeoutMs = opts.lockTimeoutMs !== undefined ? opts.lockTimeoutMs : DEFAULT_LOCK_TIMEOUT_MS;
  var staleMs = opts.lockStaleMs !== undefined ? opts.lockStaleMs : DEFAULT_LOCK_STALE_MS;
  var retryMs = opts.lockRetryMs !== undefined ? opts.lockRetryMs : LOCK_RETRY_MS;
  var deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      var fd = fs.openSync(lockFile, 'wx');
      try {
        fs.writeSync(fd, JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }));
      } finally {
        fs.closeSync(fd);
      }
      return {
        ok: true,
        lockFile: lockFile,
        release: function () {
          try { fs.unlinkSync(lockFile); } catch (err) { /* already removed */ }
        }
      };
    } catch (err) {
      if (err.code !== 'EEXIST') {
        return { ok: false, code: 'WORKSPACE_ERROR', message: 'cannot create requests lock ' + lockFile + ': ' + err.message };
      }
      try {
        var stat = fs.statSync(lockFile);
        if (Date.now() - stat.mtimeMs > staleMs || ownerGone(lockFile)) {
          try { fs.unlinkSync(lockFile); } catch (unlinkErr) { /* another process broke it */ }
          continue;
        }
      } catch (statErr) {
        continue;
      }
      if (Date.now() >= deadline) {
        return { ok: false, code: 'CONCURRENCY_CONFLICT', message: 'could not acquire the requests lock ' + lockFile + ' within ' + timeoutMs + 'ms (another process holds it)' };
      }
      sleep(retryMs);
    }
  }
}

function withLockedList(file, options, fn) {
  if (typeof file !== 'string' || !file) {
    return writerFailure('VALIDATION_FAILED', 'options.file (requests.json path) is required', { reason: 'invalid_options' });
  }
  try {
    ensureDir(path.dirname(file));
  } catch (err) {
    return writerFailure('WORKSPACE_ERROR', 'cannot create requests directory: ' + err.message, { reason: 'workspace_error' }, { phase: 'workspace', recoverable: true });
  }
  var lock = acquireLock(file, options);
  if (!lock.ok) {
    return writerFailure(lock.code, lock.message, { reason: lock.code === 'CONCURRENCY_CONFLICT' ? 'lock_timeout' : 'lock_error' }, { phase: lock.code === 'CONCURRENCY_CONFLICT' ? 'state' : 'workspace' });
  }
  try {
    // With SQLite (Node 22.5 or newer) the database is the source and the file is its mirror.
    var read = store.available() ? store.read(file, readRequestsStrict) : readRequestsStrict(file);
    if (!read.ok) {
      return writerFailure(read.code, read.message, { reason: read.reason || 'read_failed', file: file }, { phase: read.code === 'VALIDATION_FAILED' ? 'state' : 'workspace' });
    }
    return fn(read.records);
  } finally {
    lock.release();
  }
}

function expectedFailure(record, options) {
  var expected = {};
  if (isPlain(options.expected)) {
    Object.keys(options.expected).forEach(function (key) { expected[key] = options.expected[key]; });
  }
  if (options.expectedRowVersion !== undefined && expected.rowVersion === undefined) { expected.rowVersion = options.expectedRowVersion; }
  if (options.expectedStatus !== undefined && expected.status === undefined) { expected.status = options.expectedStatus; }
  var currentRev = revisionOf(record);
  if (expected.rowVersion !== undefined && expected.rowVersion !== currentRev) {
    return 'stale rowVersion: expected ' + String(expected.rowVersion) + ' but current is ' + currentRev + ' (compare-and-set) (CS-20)';
  }
  if (expected.status !== undefined) {
    var currentStatus = adapter.legacyStatusView(record);
    if (currentStatus !== expected.status) {
      return 'expected status "' + expected.status + '" does not match current status "' + currentStatus + '"';
    }
  }
  var viewAxes = requestContract.hasAxes(record) ? requestContract.getAxes(record) : adapter.adapt(record).axes;
  var mismatch = null;
  ['workflowStatus', 'executionStatus', 'reviewStatus', 'integrationStatus'].forEach(function (field) {
    if (mismatch !== null) { return; }
    if (expected[field] !== undefined) {
      var current = viewAxes ? viewAxes[field] : null;
      if (current !== expected[field]) {
        mismatch = 'expected ' + field + '=' + String(expected[field]) + ' but current is ' + String(current);
      }
    }
  });
  return mismatch;
}

function persistResultEvents(result, opts, file) {
  result.persisted = true;
  result.eventsPersisted = false;
  var eventsFile = opts.eventsFile !== undefined ? opts.eventsFile : defaultEventsFile(file);
  if (opts.persistEvents === false || !Array.isArray(result.events) || result.events.length === 0) { return; }
  try {
    if (typeof opts.eventsWriter === 'function') {
      opts.eventsWriter(eventsFile, result.events);
    } else {
      appendEventsSync(eventsFile, result.events);
      if (store.available()) { store.appendEvents(file, result.events); }
    }
    result.eventsPersisted = true;
  } catch (err) {
    result.eventsPersisted = false;
    result.eventPersistenceError = {
      code: 'WORKSPACE_ERROR',
      message: 'state was persisted but transition events could not be written to ' + eventsFile + ': ' + err.message
    };
  }
}

function writeGuardedList(file, newList, opts, requestId, previous) {
  try {
    if (typeof opts.writeList === 'function') {
      opts.writeList(file, newList);
    } else if (store.available()) {
      store.write(file, newList, writeTextAtomic);
    } else {
      writeListAtomic(file, newList);
    }
    return null;
  } catch (err) {
    return writerFailure(
      'WORKSPACE_ERROR',
      'failed to write ' + file + '; the stored request list was left unchanged: ' + err.message,
      { reason: 'state_write_failed', file: String(file) },
      { requestId: requestId, previous: previous, phase: 'workspace', recoverable: true }
    );
  }
}

/**
 * Guarded transition of one request.
 * options: { file, requestId, request | buildRequest(record, meta), expected?, expectedRowVersion?,
 *            expectedStatus?, source?, actor?, timestamp?, eventsFile?, persistEvents?,
 *            lockTimeoutMs?, lockStaleMs?, writeList?(file, list), eventsWriter?(eventsFile, events) }
 */
function transitionRequest(options) {
  var opts = isPlain(options) ? options : {};
  var file = opts.file;
  var requestId = opts.requestId;
  if (typeof requestId !== 'string' || !REQUEST_ID_RE.test(requestId)) {
    return writerFailure('VALIDATION_FAILED', 'requestId must match ^req-[A-Za-z0-9-]+$', { reason: 'invalid_request_id' });
  }
  return withLockedList(file, opts, function (list) {
    var index = indexOfId(list, requestId);
    if (index === -1) {
      return writerFailure('VALIDATION_FAILED', 'request not found: ' + requestId, { reason: 'request_not_found', requestId: requestId }, { requestId: requestId });
    }
    var original = list[index];
    var previous = adapter.deepClone(original);
    var staleMessage = expectedFailure(original, opts);
    if (staleMessage) {
      return writerFailure('CONCURRENCY_CONFLICT', staleMessage, { reason: 'stale_expected_state', requestId: requestId }, { requestId: requestId, previous: previous });
    }
    var canon = adapter.canonicalizeLegacy(original);
    if (!canon.ok) {
      return writerFailure(canon.code, canon.message, { reason: 'legacy_record_read_only', interpretation: canon.interpretation, warnings: canon.warnings }, { requestId: requestId, previous: previous });
    }
    var working = canon.record;
    var timestamp = opts.timestamp !== undefined ? opts.timestamp : new Date().toISOString();
    var machineRequest;
    if (typeof opts.buildRequest === 'function') {
      var built;
      try {
        built = opts.buildRequest(adapter.deepClone(working), { requestId: requestId, timestamp: timestamp });
      } catch (err) {
        return writerFailure('VALIDATION_FAILED', 'request builder failed: ' + err.message, { reason: 'build_request_failed', requestId: requestId }, { requestId: requestId, previous: previous });
      }
      if (!isPlain(built)) {
        return writerFailure('VALIDATION_FAILED', 'request builder must return a plain object', { reason: 'build_request_failed', requestId: requestId }, { requestId: requestId, previous: previous });
      }
      machineRequest = built;
    } else if (isPlain(opts.request)) {
      machineRequest = adapter.deepClone(opts.request);
    } else {
      return writerFailure('VALIDATION_FAILED', 'transitionRequest requires request or buildRequest(record)', { reason: 'invalid_options', requestId: requestId }, { requestId: requestId, previous: previous });
    }
    machineRequest.requestId = requestId;
    if (machineRequest.source === undefined) { machineRequest.source = opts.source !== undefined ? opts.source : 'system'; }
    if (machineRequest.actor === undefined && opts.actor !== undefined) { machineRequest.actor = opts.actor; }
    if (machineRequest.timestamp === undefined) { machineRequest.timestamp = timestamp; }
    if (machineRequest.reason === undefined && opts.reason !== undefined) { machineRequest.reason = opts.reason; }
    if (machineRequest.expectedRowVersion === undefined) {
      if (opts.expectedRowVersion !== undefined) { machineRequest.expectedRowVersion = opts.expectedRowVersion; }
      else if (isPlain(opts.expected) && opts.expected.rowVersion !== undefined) { machineRequest.expectedRowVersion = opts.expected.rowVersion; }
    }
    if (machineRequest.expected === undefined && isPlain(opts.expected)) { machineRequest.expected = adapter.deepClone(opts.expected); }

    var result = machine.transition(working, machineRequest);
    if (!result.ok) {
      if (result.previous === undefined) { result.previous = previous; }
      result.persisted = false;
      result.eventsPersisted = false;
      if (!result.explanation) { result.explanation = machine.explainTransitionFailure(result); }
      return result;
    }
    var newList = list.slice();
    newList[index] = result.record;
    var writeFailure = writeGuardedList(file, newList, opts, requestId, previous);
    if (writeFailure) { return writeFailure; }
    persistResultEvents(result, opts, file);
    return result;
  });
}

function validatePatchObject(patch) {
  var problems = [];
  if (!isPlain(patch)) {
    return [{ code: 'VALIDATION_FAILED', message: 'patchRequest requires patch (plain object)' }];
  }
  Object.keys(patch).forEach(function (key) {
    if (PATCH_RESERVED_FIELDS.indexOf(key) !== -1) {
      problems.push({ code: 'VALIDATION_FAILED', message: 'patchRequest cannot modify lifecycle/evidence field "' + key + '"; use a lifecycle action' });
      return;
    }
    if (patch[key] === undefined) {
      problems.push({ code: 'VALIDATION_FAILED', message: 'patch.' + key + ' must not be undefined' });
      return;
    }
    try {
      JSON.stringify(patch[key]);
    } catch (err) {
      problems.push({ code: 'VALIDATION_FAILED', message: 'patch.' + key + ' is not JSON-serializable' });
    }
  });
  return problems;
}

/**
 * Guarded metadata-only update: no axis transition, no transition event. Reserved lifecycle and
 * evidence fields are refused. Lazily canonicalizes legacy records while preserving unknown fields.
 */
function patchRequest(options) {
  var opts = isPlain(options) ? options : {};
  var file = opts.file;
  var requestId = opts.requestId;
  if (typeof requestId !== 'string' || !REQUEST_ID_RE.test(requestId)) {
    return writerFailure('VALIDATION_FAILED', 'requestId must match ^req-[A-Za-z0-9-]+$', { reason: 'invalid_request_id' });
  }
  var patchProblems = validatePatchObject(opts.patch);
  if (patchProblems.length > 0) {
    return writerFailure('VALIDATION_FAILED', patchProblems[0].message, { reason: 'invalid_patch', problems: patchProblems.slice(0, 10) }, { requestId: requestId });
  }
  return withLockedList(file, opts, function (list) {
    var index = indexOfId(list, requestId);
    if (index === -1) {
      return writerFailure('VALIDATION_FAILED', 'request not found: ' + requestId, { reason: 'request_not_found', requestId: requestId }, { requestId: requestId });
    }
    var original = list[index];
    var previous = adapter.deepClone(original);
    var staleMessage = expectedFailure(original, opts);
    if (staleMessage) {
      return writerFailure('CONCURRENCY_CONFLICT', staleMessage, { reason: 'stale_expected_state', requestId: requestId }, { requestId: requestId, previous: previous });
    }
    var canon = adapter.canonicalizeLegacy(original);
    if (!canon.ok) {
      return writerFailure(canon.code, canon.message, { reason: 'legacy_record_read_only', interpretation: canon.interpretation, warnings: canon.warnings }, { requestId: requestId, previous: previous });
    }
    var timestamp = opts.timestamp !== undefined ? opts.timestamp : new Date().toISOString();
    if (!validator.isIsoUtcTimestamp(timestamp)) {
      return writerFailure('VALIDATION_FAILED', 'timestamp must be an ISO-8601 UTC timestamp', { reason: 'invalid_timestamp' }, { requestId: requestId, previous: previous });
    }
    var next = adapter.deepClone(canon.record);
    Object.keys(opts.patch).forEach(function (key) {
      next[key] = adapter.deepClone(opts.patch[key]);
    });
    next.rowVersion = revisionOf(canon.record) + 1;
    next.updatedAt = timestamp;
    next.status = adapter.legacyStatusView(next);
    var newList = list.slice();
    newList[index] = next;
    var writeFailure = writeGuardedList(file, newList, opts, requestId, previous);
    if (writeFailure) { return writeFailure; }
    return {
      ok: true,
      applied: true,
      persisted: true,
      eventsPersisted: true,
      valid: true,
      record: next,
      previous: previous,
      transitions: [],
      events: [],
      rowVersion: next.rowVersion,
      violations: [],
      explanation: ''
    };
  });
}

/** Guarded creation: validates via the machine, appends the canonical record, emits request.created. */
function createRequestGuarded(options) {
  var opts = isPlain(options) ? options : {};
  var file = opts.file;
  if (!isPlain(opts.input)) {
    return writerFailure('VALIDATION_FAILED', 'createRequestGuarded requires input (plain object)', { reason: 'invalid_options' });
  }
  var requestId = typeof opts.input.id === 'string' && REQUEST_ID_RE.test(opts.input.id) ? opts.input.id : undefined;
  return withLockedList(file, opts, function (list) {
    var timestamp = opts.timestamp !== undefined ? opts.timestamp : new Date().toISOString();
    if (requestId && indexOfId(list, requestId) !== -1) {
      return writerFailure('CONCURRENCY_CONFLICT', 'request ' + requestId + ' already exists', { reason: 'duplicate_request_id', requestId: requestId }, { requestId: requestId });
    }
    var result = machine.createRequestState(opts.input, {
      timestamp: timestamp,
      source: opts.source !== undefined ? opts.source : 'system',
      actor: opts.actor,
      reason: opts.reason,
      sequence: opts.sequence,
      eventId: opts.eventId
    });
    if (!result.ok) {
      result.persisted = false;
      result.eventsPersisted = false;
      return result;
    }
    var newList = list.concat([result.record]);
    var writeFailure = writeGuardedList(file, newList, opts, requestId, undefined);
    if (writeFailure) { return writeFailure; }
    persistResultEvents(result, opts, file);
    return result;
  });
}

/** Guarded deletion for non-active requests only (F-SM-006); emits an audited request.status.changed event. */
function deleteRequestGuarded(options) {
  var opts = isPlain(options) ? options : {};
  var file = opts.file;
  var requestId = opts.requestId;
  if (typeof requestId !== 'string' || !REQUEST_ID_RE.test(requestId)) {
    return writerFailure('VALIDATION_FAILED', 'requestId must match ^req-[A-Za-z0-9-]+$', { reason: 'invalid_request_id' });
  }
  var source = opts.source !== undefined ? opts.source : 'system';
  var timestamp = opts.timestamp !== undefined ? opts.timestamp : new Date().toISOString();
  if (eventsContract.EVENT_SOURCES.indexOf(source) === -1) {
    return writerFailure('VALIDATION_FAILED', 'source must be one of: ' + eventsContract.EVENT_SOURCES.join(', '), { reason: 'invalid_source' });
  }
  if (!validator.isIsoUtcTimestamp(timestamp)) {
    return writerFailure('VALIDATION_FAILED', 'timestamp must be an ISO-8601 UTC timestamp', { reason: 'invalid_timestamp' });
  }
  return withLockedList(file, opts, function (list) {
    var index = indexOfId(list, requestId);
    if (index === -1) {
      return writerFailure('VALIDATION_FAILED', 'request not found: ' + requestId, { reason: 'request_not_found', requestId: requestId }, { requestId: requestId });
    }
    var original = list[index];
    var previous = adapter.deepClone(original);
    var staleMessage = expectedFailure(original, opts);
    if (staleMessage) {
      return writerFailure('CONCURRENCY_CONFLICT', staleMessage, { reason: 'stale_expected_state', requestId: requestId }, { requestId: requestId, previous: previous });
    }
    var guard = machine.checkDelete(original);
    if (!guard.allowed) {
      return writerFailure(guard.code, guard.message, { reason: 'delete_forbidden', requestId: requestId }, { requestId: requestId, previous: previous });
    }
    var view = adapter.adapt(original);
    var fromValue = view.axes ? view.axes.workflowStatus : (typeof original.status === 'string' && original.status ? original.status : 'unknown');
    var event;
    try {
      event = eventsContract.createTransitionEvent({
        axis: 'workflow',
        from: fromValue,
        to: 'deleted',
        requestId: requestId,
        executionId: null,
        taskId: null,
        actor: opts.actor,
        reason: opts.reason !== undefined ? opts.reason : 'delete',
        source: source,
        sequence: opts.sequence !== undefined ? opts.sequence : 0,
        timestamp: timestamp,
        eventId: opts.eventId || ('evt-' + requestId + '-delete')
      });
      event.data.action = 'delete';
    } catch (err) {
      return writerFailure('VALIDATION_FAILED', 'invalid delete audit event: ' + err.message, { reason: 'event_invalid' }, { requestId: requestId, previous: previous });
    }
    var newList = list.slice(0, index).concat(list.slice(index + 1));
    var writeFailure = writeGuardedList(file, newList, opts, requestId, previous);
    if (writeFailure) { return writeFailure; }
    var result = {
      ok: true,
      applied: true,
      persisted: true,
      eventsPersisted: false,
      valid: true,
      deleted: previous,
      previous: previous,
      record: null,
      transitions: [{ axis: 'workflow', from: fromValue, to: 'deleted' }],
      events: [event],
      violations: [],
      explanation: ''
    };
    persistResultEvents(result, opts, file);
    return result;
  });
}

module.exports = {
  DEFAULT_LOCK_TIMEOUT_MS: DEFAULT_LOCK_TIMEOUT_MS,
  EVENTS_FILE_NAME: EVENTS_FILE_NAME,
  PATCH_RESERVED_FIELDS: PATCH_RESERVED_FIELDS,
  MALFORMED_MESSAGE: MALFORMED_MESSAGE,
  readRequestsStrict: readRequestsStrict,
  writeListAtomic: writeListAtomic,
  appendEventsSync: appendEventsSync,
  transitionRequest: transitionRequest,
  patchRequest: patchRequest,
  createRequestGuarded: createRequestGuarded,
  deleteRequestGuarded: deleteRequestGuarded
};
