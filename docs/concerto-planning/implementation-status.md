# Concerto milestone planning — candidate status

User approval: Asgard Topic1 #3046 confirms joint design v0.3 and proceeding to Concerto upgrade. This candidate does not enable Contrappunto dispatch or migrate existing project runs.

## Implemented

- `/work-tracker/planning`, linked from the current task board: milestone goal, acceptance, planning owner, task membership, reviewer and predecessor selection; progress is computed from existing Work Item states.
- Strict plan validation rejects duplicate/missing/cross-project tasks, self-review, cycles and invalid predecessors.
- Admin server action validates current registered agents and task visibility; authenticated RPC checks admin rights, locks old/new task rows, uses expected-version CAS and appends plan revision history.
- New additive SQL stores planning metadata only; no duplicated task states. Existing milestone binding conflicts and active tasks/claims prevent unsafe replacement.
- Form preserves committed version across errors, resets a new draft explicitly and prevents changing a saved identity.

## Verified

- Existing targeted baseline: 28 tests passed.
- Latest focused logic, UI and server action tests: 13 passed.
- Full `npm run release:verify` exited 0: tests, lint, TypeScript and diff-check passed. Full run used default host Node26; focused final tests and separate TypeScript/lint used CI-compatible Node24. Full log retained. No total test count claimed because runner output did not retain a reliable total.
- Real disposable PostgreSQL rollback probe passed: save/read, stale/null versions, cycle, self-review, null predecessor, audit, admin/RLS denial, and removing an actively-claimed old member. Database probe log retained.
- Independent review findings fixed and rechecked. Review did not operate production.

Database evidence is **not a full Supabase reset**: disposable Supabase Postgres image with authentic core auth schemas, core application migration and relevant Observatory migrations. Avatar/storage bootstrap omitted (storage.buckets unavailable); historical 20-row assignment correction excluded (no historical fixtures); unrelated explicit application grants not completed (prompts table missing). No production rehearsal or migration-history verification completed.

## Remaining before production release

This is a local candidate, NOT a released upgrade. Still required by work-tracker-release skill:

1. Deployment-bound check/apply/status entry, fresh production migration history/target verification, and rollback-only production rehearsal plus catalog/grant/concurrency checks.
2. Actual desktop/mobile browser acceptance against candidate with the migrated test backend; UI component tests are not browser delivery evidence.
3. Host-owned PR preparation, CI/Preview, explicit production migration authorization and merge authorization; exact-SHA production smoke.
4. Contrappunto integration afterwards must read these plans and enforce dependencies and reviewer identity through supported API. Current existing execution transitions do NOT enforce new plan metadata; there is no new dispatch in this increment.

Do not connect the old engine to these metadata tables or label this candidate production-ready. No production records, credentials, policies or scheduler jobs changed.

## Resume

Worktree `.worktrees/concerto-milestone-planning`, branch `feat/concerto-milestone-planning`, base origin/main f293099. Start with the bounded deployment verifier and full test-backend acceptance above. Existing original project checkout preserved.

Disposable container `concerto-planning-3046` created specifically for this task, no published network ports; stopped at handoff. Dependency node_modules symlink is local-only and untracked. Full verification command has exited; no preview server was started. OrbStack was started for this test and is left running as host container infrastructure; no unrelated containers were started or stopped.
