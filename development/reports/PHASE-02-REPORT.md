# PHASE 02 REPORT — SQLite and Persistence

**Date:** 2026-12-22
**Status:** COMPLETED, in a smaller form than the design (section 3)
**Approval:** the owner chose, on 2026-12-22, to use the newest Node for this application only, and then said to continue with the proposed option: a database with two tables and `requests.json` as a mirror.

## 1. What was done

- `node-agent009.cmd` runs Node v24.18.0, which has `node:sqlite` (SQLite 3.53.1). No dependency was added. The system `node` (v8.17.0) is unchanged.
- New `.agent/core/storage/request-store.js`: the requests are stored in `.agent/state/agent009.db`.
  - Table `requests`: one row for each request, the whole record as JSON, with its position, id, kind, status, and row version.
  - Table `events`: the transition events.
  - Table `meta`: the schema version and the hashes of the mirror.
  - WAL mode, a busy timeout, and one `BEGIN IMMEDIATE` transaction for each change.
- `requests.json` is now a mirror, written after every change. The hooks and other readers use it as before.
- `.agent/core/state-machine/guarded-request-writer.js` reads and writes through the store. It was already the only writer of requests (PHASE 01B), so nothing else changed in how a request is updated.
- New `.agent/core/storage/runtime.js`: `server.js`, `requests.js`, `worker.js`, `doctor.js`, and `db.js`, when started on a Node without SQLite, start themselves again on the Node that `node-agent009.cmd` names. The commands you type stay the same.
- New `.agent/tools/db.js`: `status` (integrity check and counts) and `export [file]` (the stored requests as JSON). Read-only.
- `.agent/tools/doctor.js`: the `database` check runs the SQLite integrity check and says whether the mirror is in step.
- New `.agent/ui/test/storage.test.js`: 8 cases.

## 2. How the database and the mirror stay in step

The database remembers the hash of the last mirror it wrote, and of the one before.

| The mirror on disk | What happens |
|---|---|
| Same as the last one written | Nothing. The database is used. |
| Same as the one before | The last mirror write did not finish. The database wins. |
| Missing | The database is used, and the mirror is written again by the next change. |
| Anything else, valid JSON | It was changed from outside. It is copied to `.agent/state/backup/` and taken into the database. |
| Not valid JSON | The change is refused. The file and the database are left as they are. |

The first change after this phase finds an old `requests.json` and no database: that is the fourth row, so the old file is backed up and moved in whole, unknown fields included.

## 3. Decisions, and where this differs from the design

- **D-046 Two tables, not fifteen.** `DATABASE-DESIGN-V2.md` lists 15 tables. Nothing queries plans, tasks, executions, or reviews as rows yet, and there are 9 requests. Each request is stored whole, so no field can be lost. A table is added when a feature needs to query it.
- **D-047 A change in `requests.json` from outside is taken in, not refused.** I had told the owner that a hand edit would no longer count. Taking it in, after a backup, is safer: nothing the owner writes is thrown away, and the tests and old habits keep working. The cost is that the database is not the only way in.
- **D-048 No separate migrate tool.** The migration is the fourth row of the table above. It happens once, on the first change, with a backup.
- **D-049 Without SQLite, the writer uses `requests.json` as before.** This is for a machine where the Node of `node-agent009.cmd` is missing, and for tests that run in an old Node. Such a change is taken into the database by the next run that has SQLite. Its events are in `transition-events.jsonl` only.
- **D-050 Events are written after the state, not in the same transaction.** This is the order the guarded writer already had.
- **D-051 No `.agent/VERSION` file.** PHASE 10 uses it. The schema version is in the `meta` table.

## 4. Verification

| Runtime | Result |
|---|---|
| Node v24.18.0 | `.agent/ui/test/*.test.js` 27 files pass (`storage.test.js`: 7 passed, 1 skipped); `tests/contracts` and `tests/state-machine` 148 passed; `tests/runner-hardening.test.js` pass; companion 69 passed |
| Node v20.18.0 | 27 files pass. The entry scripts start themselves again on Node 24. |
| Node v8.17.0 | the 20 files that do not need `node:test` pass. `storage.test.js` runs the one case for an old Node: `requests.js done` writes to the database. |

The live `.agent/state/requests.json` has the same hash before and after. There is no live database yet: the first change to a request creates it and writes the backup. The doctor reports the real agent as READY.

Not verified: the migration of the live file (only on test copies with the same shape); the panel in a browser on the new store; a crash in the middle of a real write (the stale-mirror case is tested by putting an old mirror back).

## 5. Known limits

- Every change rewrites all request rows. This is fine for hundreds of requests.
- Each outside change of `requests.json` leaves one more file in `.agent/state/backup/`. Nothing removes old backups.
- Readers (the panel's list, the hooks) read the mirror. After a mirror write that did not finish, they show the state before the last change until the next change.
- A start on an old Node costs one more process start (the hooks are not affected: they only read).

## 6. Next

PHASE 03 — Recovery and Resume. It needs its own approval.
