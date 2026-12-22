// SQLite storage for the requests (V2 phase 02). The database .agent/state/agent009.db is the
// source; requests.json beside it is a mirror, written after every change, for readers that run on
// an old Node (the hooks). The guarded request writer is the only caller.
//
// Two tables: requests (one row for each request, the record as JSON) and events (the transition
// log). More tables are added when something needs to query them.
//
// The mirror and the database are kept in step by the hash of the mirror:
//   same as the last one written          nothing to do
//   same as the one written before that   the last mirror write did not finish; the database wins
//   anything else                         the file was changed outside (by hand, by a test, or by a
//                                         run on a Node without SQLite); it is backed up, read
//                                         strictly, and imported
// A mirror that is not valid JSON is refused, and nothing is changed.
'use strict';

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var sqlite = null;
try { sqlite = require('node:sqlite'); } catch (err) { sqlite = null; }

function available() { return Boolean(sqlite); }

function dbFile(file) { return path.join(path.dirname(file), 'agent009.db'); }

function sha(text) { return crypto.createHash('sha256').update(text).digest('hex'); }

function textOf(list) { return JSON.stringify(list, null, 2) + '\n'; }

function open(file) {
  var db = new sqlite.DatabaseSync(dbFile(file));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;' +
    'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS requests (position INTEGER PRIMARY KEY, id TEXT, kind TEXT, status TEXT, row_version INTEGER, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT, type TEXT, at TEXT, data TEXT NOT NULL);' +
    "INSERT OR IGNORE INTO meta (key, value) VALUES ('schema_version', '1');");
  return db;
}

function meta(db, key) {
  var found = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return found ? found.value : null;
}

function setMeta(db, key, value) {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

function rows(db) {
  return db.prepare('SELECT data FROM requests ORDER BY position').all().map(function (r) { return JSON.parse(r.data); });
}

// Replaces the stored list in one transaction. `mirrorHash` is the hash of the mirror that goes
// with this list.
// shortcut: every row is rewritten on each change, fine for hundreds of requests; update single
// rows when the list grows into the thousands.
function replace(db, list, mirrorHash) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('DELETE FROM requests');
    var insert = db.prepare('INSERT INTO requests (id, position, kind, status, row_version, data) VALUES (?, ?, ?, ?, ?, ?)');
    list.forEach(function (record, position) {
      var r = record && typeof record === 'object' ? record : {};
      // The list is stored as it is, so a record without an id is kept too.
      insert.run(typeof r.id === 'string' ? r.id : null, position,
        r.kind === undefined ? null : String(r.kind), r.status === undefined ? null : String(r.status),
        typeof r.rowVersion === 'number' ? r.rowVersion : null, JSON.stringify(record));
    });
    setMeta(db, 'previous_mirror_hash', meta(db, 'mirror_hash') || '');
    setMeta(db, 'mirror_hash', mirrorHash);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function backup(file, text) {
  var dir = path.join(path.dirname(file), 'backup');
  if (!fs.existsSync(dir)) { fs.mkdirSync(dir); }
  var target = path.join(dir, 'requests-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + sha(text).slice(0, 8) + '.json');
  fs.writeFileSync(target, text, 'utf8');
  return target;
}

// The list of requests. `readJson(file)` is the strict reader of the mirror: { ok, records } or
// { ok: false, code, message, reason }. A refusal from it is returned as it is.
function read(file, readJson) {
  var db = open(file);
  try {
    var known = meta(db, 'mirror_hash');
    if (!fs.existsSync(file)) { return { ok: true, records: rows(db) }; }
    var text = fs.readFileSync(file, 'utf8');
    var hash = sha(text);
    if (hash === known) { return { ok: true, records: rows(db) }; }
    if (known !== null && hash === meta(db, 'previous_mirror_hash')) {
      // The last change reached the database and not the mirror. The mirror is brought in step
      // now: left as it is, a second such failure would make this old file look like a new one,
      // and it would be imported over the database.
      var current = rows(db);
      try {
        fs.writeFileSync(file + '.tmp', textOf(current), 'utf8');
        fs.renameSync(file + '.tmp', file);
      } catch (err) {
        return { ok: false, code: 'MIRROR_WRITE_FAILED', message: 'requests.json is behind the database and could not be rewritten: ' + file, reason: err.message };
      }
      return { ok: true, records: current };
    }
    var parsed = readJson(file);
    if (!parsed.ok) { return parsed; }
    backup(file, text);
    replace(db, parsed.records, hash);
    return { ok: true, records: parsed.records };
  } finally {
    db.close();
  }
}

// Stores the list, then writes the mirror with `writeMirror(file, text)`.
function write(file, list, writeMirror) {
  var text = textOf(list);
  var db = open(file);
  try { replace(db, list, sha(text)); } finally { db.close(); }
  writeMirror(file, text);
}

function appendEvents(file, events) {
  var db = open(file);
  try {
    var insert = db.prepare('INSERT INTO events (request_id, type, at, data) VALUES (?, ?, ?, ?)');
    events.forEach(function (event) {
      insert.run(event.requestId || null, event.type || null, event.at || event.timestamp || null, JSON.stringify(event));
    });
  } finally {
    db.close();
  }
}

// For the doctor and the db tool: counts, the integrity check, and whether the mirror is in step.
function status(file) {
  var db = open(file);
  try {
    var mirror = fs.existsSync(file) ? sha(fs.readFileSync(file, 'utf8')) : null;
    return {
      file: dbFile(file),
      integrity: db.prepare('PRAGMA integrity_check').get().integrity_check,
      requests: db.prepare('SELECT COUNT(*) AS n FROM requests').get().n,
      events: db.prepare('SELECT COUNT(*) AS n FROM events').get().n,
      mirrorInStep: mirror === null ? null : mirror === meta(db, 'mirror_hash')
    };
  } finally {
    db.close();
  }
}

function exportList(file) {
  var db = open(file);
  try { return rows(db); } finally { db.close(); }
}

module.exports = { available: available, dbFile: dbFile, read: read, write: write, appendEvents: appendEvents, status: status, exportList: exportList, textOf: textOf };
