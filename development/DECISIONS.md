# DECISIONS — PHASE 00, PHASE 00.5 and PHASE 01A

> Decisions made during PHASE 00, PHASE 00.5 (analysis/design only) and PHASE 01A (contracts only).
> Items marked **OPEN** or **PROPOSED** require the human owner's answer before or during the named
> phase. Golden rules from `V2-MASTER-PLAN.md` §2 apply.
>
> PHASE 00 content (§1–§3) and PHASE 00.5 content (§4–§5) are preserved; status updates and PHASE 01A
> approvals are recorded in §5 (status column) and §6.

## 1. Decisions taken in PHASE 00

| ID | Decision | Rationale | Evidence |
|---|---|---|---|
| D-000 | Execute PHASE 00 as strictly read-only for application code, hooks, settings, live state, memory, and the master plan. | Explicit PHASE 00 instructions and golden rules 3, 4, 6, 7. | `git status` shows only `V2-MASTER-PLAN.md` (pre-existing untracked) and `development/` (new). |
| D-001 | Use Node v20.18.0 (absolute path from `node-agent009.cmd`) to run the test baseline and metrics scripts. | Default PATH `node` is v8.17.0 and cannot run the suites; v20 matches the project launcher and README "Node 20+". | Runtime probe; `node-agent009.cmd`. |
| D-002 | Count lines with the `split(/\r?\n/).length` convention via Node and treat `.bat` files as source files in `.agent/tools/`. | Consistent, reproducible, and matches `Read` totals; avoids PowerShell `Measure-Object` discrepancies. | `SOURCE_INVENTORY.md`, `BASELINE_REPORT.md`. |
| D-003 | Treat the 3 failing tests as configuration drift, not code regressions. | `git show 467933f` shows `Bash(git push *)` removed from `.claude/settings.json` deny; tests assert it is present. | `TEST_BASELINE.md` §5. |
| D-004 | Do not run any real Claude CLI/model calls in PHASE 00. | Explicit rule; model-id validity therefore marked NOT VERIFIED. | Test log. |
| D-005 | Do not write `development/` docs in Arabic except where the user asked for the conversation summary. | The master plan and repo docs are English; the final conversation summary is Arabic per user request. | User prompt. |
| D-006 | Record metrics that cannot be measured as `NOT MEASURED` instead of estimating. | Explicit rule "Do not invent metrics." | `BASELINE_REPORT.md` §10. |

## 2. Open decisions for the human owner (NOT decided by agent)

| ID | Question | Options | Impact if undecided | Proposed default (for discussion) | Needed by |
|---|---|---|---|---|---|
| OPEN-01 | `Bash(git push *)` was removed from `.claude/settings.json` deny in commit `467933f`, but 3 tests and README/AGENT_GUIDE still expect denial. Restore or keep? | (a) Restore `Bash(git push *)` to deny (tests/docs pass; aligns with golden rule "worker never pushes"); (b) Keep settings, update tests + docs to state push is allowed only by human command. | 3 baseline tests fail; docs contradiction; security posture ambiguous. | Option (a) restore deny — matches worker comment L12 "worker never pushes, merges, or resets" and docs; but requires explicit approval under golden rule 4. | Phase 01 start |
| OPEN-02 | SQLite engine for Phase 02: `node:sqlite` (requires Node ≥ 22/24) vs `better-sqlite3` (native dependency) vs upgrade agent runtime to v24.18.0. | (a) Upgrade agent runtime to Node v24 and use `node:sqlite`; (b) Add `better-sqlite3` (needs justification in DECISIONS per golden rule 5); (c) Defer DB. | Blocks Phase 02; affects `node-agent009.cmd`, hooks ES5 compat, tests. | Option (a) if hooks/tests pass on v24; otherwise (b) with justification. | Before Phase 02 |
| OPEN-03 | How should the V2 state machine treat legacy statuses in live `requests.json`: `done` (7 records incl. 4 non-project), `reviewed` + `verdict: "BLOCKER"` (1 record), `rejected` (1 record)? | (a) Keep legacy values readable and normalize on read (mapping in `STATE_MODEL.md` §6); (b) One-time migration with backup; (c) Treat `done` as alias of terminal states. | Phase 01 state machine could reject existing data. | Option (a) read-compat + explicit mapping; no live-state rewrite (golden rule 6). | Phase 01 |
| OPEN-04 | Non-project request kinds (`hook`, `mode`, `skill`, `other`) currently bypass approval (`pending → done`). Should V2 keep this fast-path? | (a) Keep fast-path with its own lightweight transitions; (b) Require approval for all kinds; (c) Exclude from state machine. | §7 state machine only models approval-gated flow. | Option (a) fast-path documented in `request.schema.json`. | Phase 01 |
| OPEN-05 | Who/what marks a request `merged`? Current design deliberately never merges branches; human merges manually. | (a) Human-only CLI/UI marker command; (b) Detect merge via git (branch merged into base) on demand; (c) Drop `merged` from V2 state set. | §7 includes `ready_to_merge → merged`, with no producer. | Option (a) explicit `requests.js merge-mark <id>` or panel action after human merge; optional (b) detection. | Phase 01/03 |
| OPEN-06 | `parallel-build` currently requires a pre-made `taskPlanFile`+hash and is CLI-only; should Phase 01 add worker-level tests and unify quality/memory/escalation? | (a) Yes, unify as per master plan Phase 01 ("parallel == serial quality"); (b) Temporarily disable `parallel-build` until Phase 04 engine exists. | Phase 01 acceptance requires parallel==serial checks; no worker-level parallel test exists today. | Option (a), preserving existing CLI flag. | Phase 01 |
| OPEN-07 | `worker.js` refactor (Phase 04) requires breaking `require('../ui/server.js')`; keep `server.js` exports stable with wrappers? | (a) Yes, thin wrappers; (b) Move shared helpers to `core/` and update requires in one step. | Golden rule 12 (preserve CLI) and golden rule 1 (incremental). | Option (b) with wrappers. | Phase 04 |
| OPEN-08 | Hooks and permission changes in Phase 05 (move SPFx rules to profile, `pre-commit-check.js` slim) and Phase 10 (installer permissions) require explicit approval per golden rule 4. | Approve in advance for defined list of changes? | Phase 05/10 cannot proceed without approval. | Ask for written approval at phase start with diffs. | Phase 05, Phase 10 |
| OPEN-09 | Memory migration in Phase 07 must preserve HMAC verification keys in `~/.agent009/memory.key`; is machine-local key acceptable in SQLite or should keys stay external? | (a) Keep key external, migrate data only; (b) Move key into OS-protected storage. | Verification breaks if data moved without key reference. | Option (a). | Phase 07 |
| OPEN-10 | Model IDs in `route.js` defaults (`claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5-1`) were not validated against the installed Claude CLI (real calls prohibited). | Verify in an approved test with real CLI or confirm correct IDs from Claude Code config. | Phase 06 adaptive router / any real run may fail. | Verify before Phase 06 or in an approved Phase 01 doctor check. | Phase 01/06 |
| OPEN-11 | `telemetry.js` `subagents` count is `null` deliberately; should V2 keep it null? | Keep / implement. | Phase 08 inspector completeness. | Not blocking; decide in Phase 08. | Phase 08 |

## 3. Change policy reminders

- Golden rule 3: `CLAUDE.md` unchanged without explicit approval.
- Golden rule 4: hooks/permissions unchanged without explicit approval.
- Golden rule 5: no new dependency without justification recorded here.
- Golden rule 6: no live `.agent/state/` or `.agent/memory/` modification without task requirement and backup.
- Golden rule 10: no phase starts without human `APPROVED`.

---

## 4. Decisions taken in PHASE 00.5 (documentation and design only)

| ID | Decision | Rationale | Evidence |
|---|---|---|---|
| D-007 | PHASE 00.5 is documentation and design only: no application source, test, hook, settings, runtime config, live state, memory, dependency, database, or worktree change; no commit/merge/push. | Explicit PHASE 00.5 instructions; golden rules 3, 4, 6, 10. | `git status` shows only untracked `V2-MASTER-PLAN.md` (pre-existing) and `development/`. |
| D-008 | Preserve `V2-MASTER-PLAN.md` unchanged as the plan of record; create `V2-MASTER-PLAN-REVISED.md` (2.1-proposed) as the working revision pending owner adoption. | Explicit instruction "Preserve the original V2-MASTER-PLAN.md unchanged"; keeps history clear. | File untouched; revised plan marked PROPOSED. |
| D-009 | Adopt a proposed approval protocol: approvals name decision IDs / milestone / files; hooks, `.claude/settings.json`, and `CLAUDE.md` edits need separate itemized approval; outcomes recorded in this file with date. | Resolves F-MP-016; makes golden rules 3, 4, 10 operable. | `ARCHITECTURE-DECISIONS-V2.md` §0; `V2-MASTER-PLAN-REVISED.md` §2. |
| D-010 | Split PHASE 01 into six independently approvable milestones 01A–01F (Contracts, State Machine, Execution Parity, Quality Baseline, Plans and Reviews, Doctor and Stabilization). | Explicit PHASE 00.5 instruction; smaller, independently testable changes. | `PHASE-01-DETAILED-PLAN.md`; `V2-MASTER-PLAN-REVISED.md` §11; `ROADMAP.md`. |
| D-011 | Reuse PHASE 00 measurements and baseline results without re-running the full baseline; record new unmeasured items as `NOT MEASURED`. | Explicit instruction "Repeat expensive baseline work unnecessarily" prohibited; golden rule "do not invent metrics". | `reports/PHASE-00.5-REPORT.md` §9. |
| D-012 | Do not include real request text, secrets, or private runtime data in PHASE 00.5 docs; stuck request documented by metadata only; fixtures are synthetic. | Explicit instruction; golden rule 7. | `reports/PHASE-00.5-REPORT.md` §7; `tests/fixtures` planned synthetic only. |

## 5. Architecture decisions — current status (PROPOSED / APPROVED)

Details and required owner questions: `ARCHITECTURE-DECISIONS-V2.md`. Statuses recorded by the human
owner on 2026-12-20 (PHASE 01A approval message):

- **APPROVED** for PHASE 01A (and later phases): ADR-OPEN-03, ADR-OPEN-04 (with amendment in §6),
  ADR-OPEN-05.
- Still **PROPOSED** (not approved): ADR-OPEN-01, ADR-OPEN-02, ADR-OPEN-06.

Replacement mappings:

| ID | Replaces | Proposed decision (short) | Status | Needed by | Blocking effect if unapproved |
|---|---|---|---|---|---|
| ADR-OPEN-01 | OPEN-01 | Human-controlled publication; no automatic push/PR/merge. Resolve push-deny drift: recommend Option A (restore `Bash(git push *)` deny with itemized settings approval) or Option B (keep settings, update 3 tests + docs). No settings/tests modified now. | PROPOSED | Before PHASE 01F regression baseline (ideally before 01A) | 3 baseline tests remain failing; docs contradicted |
| ADR-OPEN-02 | OPEN-02 | Agent runtime targets supported Node.js LTS, Node 24 preferred, with native `node:sqlite`; agent runtime independent from target project runtime (legacy SPFx). Actual runtime/launcher change in PHASE 02 after compatibility check. No upgrade/install now. | PROPOSED | Before PHASE 02 | PHASE 02 storage engine undecided |
| ADR-OPEN-03 | OPEN-03 | Non-destructive backward compatibility via read-only `LegacyStateAdapter`: `done → legacy_completed` (never merged), `reviewed+BLOCKER → blocked`, `reviewed+OK → reviewed` subject to evidence, `reviewed+NONE → reviewed` unverified, `rejected → rejected`, unknown preserved. Live data untouched. | **APPROVED** (2026-12-20, for PHASE 01A and later) | Before PHASE 01B implementation | Resolved |
| ADR-OPEN-04 | OPEN-04 | Workflow profiles (Information, Documentation, Engineering) — **approved with amendment**: classify requests by the actual nature of the change, not only by the request kind/name; any software change or change affecting agent behaviour follows the Engineering path and its approvals; ambiguous requests require clarification. Kind mapping (`project`/`update` Engineering; `skill`/`mode`/`hook` Documentation; `other` Information default), preserved non-project fast-path, scope-change rule returns to Engineering approval. | **APPROVED WITH AMENDMENT** (2026-12-20, for PHASE 01A and later; see §6) | Before PHASE 01A/01B | Resolved (amendment in §6) |
| ADR-OPEN-05 | OPEN-05 | Human-controlled merge; separate execution completion from Git integration; four-axis model `workflowStatus`/`executionStatus`/`reviewStatus`/`integrationStatus` with consistency constraints; no redundant source of truth (derived legacy view); `merged` requires integration evidence or documented human confirmation. | **APPROVED** (2026-12-20, for PHASE 01A and later) | Before PHASE 01A/01B | Resolved |
| ADR-OPEN-06 | OPEN-06 | Two execution strategies (serial, parallel), one lifecycle; shared policies (plan, memory, routing, limits, errors, output identity, quality, review, completion, workspace); keep existing parallel modules unchanged. | PROPOSED | Before PHASE 01C | Execution parity scope undecided |

- OPEN-07 (PHASE 04 wrapper policy), OPEN-08 (PHASE 05/10 hook and permission approvals), OPEN-09
  (PHASE 07 memory key policy), OPEN-10 (model ID verification), OPEN-11 (PHASE 08 `subagents` field)
  remain **OPEN** as recorded in §2.
- New questions raised in PHASE 00.5 (profile defaults, backup retention, payload redaction defaults,
  GPU measurement, 01D single-build check scope, parallel prompt plan reference, cleanup confirmation)
  are listed in `reports/PHASE-00.5-REPORT.md` §10.
- Reconciliation of all 20 master-plan findings (F-MP-001..020) is in `MASTER-PLAN-RECONCILIATION.md`;
  traceability of the 50 findings and 50 debt items is in `TRACEABILITY-MATRIX.md`.

---

## 6. Decisions taken in PHASE 01A (owner approvals recorded 2026-12-20)

**Owner approval message (key points):** "APPROVED: PHASE 01A ONLY." — PHASE 00 and PHASE 00.5 results
adopted; `development/V2-MASTER-PLAN-REVISED.md` adopted as the working plan; decisions adopted for
this phase: ADR-OPEN-03, ADR-OPEN-04 (with amendment), ADR-OPEN-05; implement PHASE 01A per
`development/PHASE-01-DETAILED-PLAN.md` only; no changes to existing operational code
(`worker.js`/`requests.js`/`server.js`), hooks, permissions, `CLAUDE.md`, live state, memory, or old
tests; no new libraries; Node 20 compatibility; no database; no commit/merge/push; do not start
PHASE 01B.

| ID | Decision | Rationale | Evidence |
|---|---|---|---|
| D-013 | **PHASE 01A approved for implementation only** (contracts, profiles, CS-01..CS-21 rules, fixtures, contract tests). PHASE 01B NOT started. | Owner message "APPROVED: PHASE 01A ONLY." | This section; `reports/PHASE-01A-REPORT.md`. |
| D-014 | Adopt `V2-MASTER-PLAN-REVISED.md` as the working plan (original `V2-MASTER-PLAN.md` remains unchanged as historical plan of record). | Owner message "اعتمد الملف التالي كخطة العمل: development/V2-MASTER-PLAN-REVISED.md". | `V2-MASTER-PLAN-REVISED.md`; `V2-MASTER-PLAN.md` untouched. |
| D-015 | Adopt ADR-OPEN-03 and ADR-OPEN-05, and ADR-OPEN-04 **with amendment**: classify requests by the actual nature of the change, not only by request kind/name; any software change or change affecting agent behaviour follows the Engineering workflow and its approvals; ambiguous requests require clarification before classification. | Owner message; amendment makes profile classification intent-based rather than name-based. | This section; `ARCHITECTURE-DECISIONS-V2.md` ADR-OPEN-04 amendment; `.agent/core/contracts/workflow-profiles.js`. |
| D-016 | New contract components and schemas are placed under `.agent/core/contracts/` (schemas in `.agent/core/contracts/schemas/`) instead of `.agent/contracts/` listed in `PHASE-01-DETAILED-PLAN.md` 01A. Tests are in `tests/contracts/`; fixtures in `tests/fixtures/legacy-requests/`. | Explicit owner instruction: "أنشئ المكونات الجديدة داخل: .agent/core/contracts/ والاختبارات داخل: tests/contracts/". Deviation recorded per 01A implementation task 7. | `.agent/core/contracts/`; `reports/PHASE-01A-REPORT.md`. |
| D-017 | Contract modules are CommonJS, dependency-free, pure (no filesystem/network/state writes), Node 20-compatible. No runtime module requires them in PHASE 01A. | Owner constraints (Node 20 compatibility; no wiring to live system; no libraries). | `reports/PHASE-01A-REPORT.md`. |
| D-018 | Review result contract accepts structured JSON and declares the legacy first-line `VERDICT: OK|BLOCKER` fallback; parsing itself stays in PHASE 01E. Invalid/ambiguous review output maps to status `error` (never `passed`). | ADR-OPEN-05 / F-RV-001 contract; no parser in 01A. | `.agent/core/contracts/review-result.js`; `schemas/review-result.schema.json`. |
| D-019 | **CS-02 / CS-12 reconciliation:** CS-02 accepts `executionStatus=built` with `workflowStatus=approved` **or** `workflowStatus=completed`; all other active execution states (`queued`, `running`, `validating`, `paused`, `interrupted`, `waiting_for_user`) still require `workflowStatus=approved`. | CS-12 requires engineering completion (`workflowStatus=completed`) to keep `executionStatus=built`, which the literal CS-02 wording would reject. Narrow, explicit exception; no other rule relaxed. | `.agent/core/contracts/consistency-rules.js` CS-02; tests `CS-02: ...` and `checkConsistency: catches CS-02/CS-12 together ...`. |
| D-020 | Contract field/shape choices and additions (01A task 7): legacy `status` stays the 9-value compatibility enum while canonical records use the four axes; `workflowProfile` optional on legacy records (derived from kind), validated on canonical records; optional `schemaVersion: '1.0'`; `legacy_extra` object reserved for unmodeled legacy fields. ADR-OPEN-04 amendment is implemented as structured `changeFacts` (`modifiesProjectCode`, `modifiesAgentCode`, `affectsAgentBehavior`, `modifiesAgentConfig`, `readOnly`, `deliverableType: code|documentation|config|answer`, `ambiguous`, `certainty`, `summary`); ambiguous/conflicting/missing facts return `status=clarification_required`, `profile=null` (no text/name heuristics). Event catalog has 34 types (19 legacy + 15 added) with `schemaVersion: '1.0'` and an 8192-byte data cap; legacy streams unchanged. Review result adds optional `schemaVersion`/`format`; issues `{severity: blocker|major|minor, file?, line?, message}`; requirements `{criterion, status: met|not_met|unclear, note?}`. Execution result follows EXECUTION-PARITY-SPEC §13 (`planId` nullable; identity wrapper with branch/baseBranch/baseCommit/identity/commitSha/treeSha). Error factory enforces `details` JSON ≤ 8192 bytes (schema checks object shape only). Consistency rules CS-19/CS-20/CS-21 use an explicit context object (`transition(s)`, `events`, `expectedRowVersion`/`nextRowVersion`, `adapterOutput`/`adapterWrote`); imported read-only legacy records are exempt from CS-02..CS-13 (except CS-14) and CS-15..CS-18. `validateProfileConfig` also rejects a kind default that is not allowed for that kind. | Keeps legacy data readable (ADR-OPEN-03/05), makes the amendment executable without NLP, and keeps all contracts pure/dependency-free. | `.agent/core/contracts/*`; `tests/contracts/*`; `tests/fixtures/legacy-requests/manifest.json`; `reports/PHASE-01A-REPORT.md` §5. |
| D-021 | PHASE 01A verification results (Node v20.18.0): new contract suite 91 passed / 0 failed (10 files); companion 69 passed / 0 failed; root runner hardening PASS; agent-UI 138 passed / 3 failed (141 cases) — the same 3 pre-existing OPEN-01 failures as the PHASE 00 baseline (`installer.test.js` ×1, `workflow.test.js` ×2), no new failures. No runtime file, hook, setting, `CLAUDE.md`, live state, memory, or old test changed; no dependency installed; no database; no commit/merge/push. | Acceptance evidence for 01A; constraint compliance. | `reports/PHASE-01A-REPORT.md` §4, §6. |
