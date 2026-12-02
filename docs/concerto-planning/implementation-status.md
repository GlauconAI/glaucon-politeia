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
- Latest focused logic, UI and server action tests: 14 passed.
- Full `npm run release:verify` exited 0: tests, lint, TypeScript and diff-check passed. Full run used default host Node26; focused final tests and separate TypeScript/lint used CI-compatible Node24. Initial full log retained. Final Node24 run: 172 files / 1211 tests passed, lint and typecheck passed; final diff step found one trailing whitespace. That whitespace-only issue was fixed and diff check rerun separately; the final full script exit remains 1 in retained evidence, not falsely rewritten as 0. Latest 14 focused tests passed.
- Real disposable PostgreSQL rollback probe passed: save/read, stale/null versions, cycle, self-review, null predecessor, audit, admin/RLS denial, and removing an actively-claimed old member. Database probe log retained.
- Independent review findings fixed and rechecked. Review did not operate production.

Database evidence is **not a full Supabase reset**: disposable Supabase Postgres image with authentic core auth schemas, core application migration and relevant Observatory migrations. Avatar/storage bootstrap omitted (storage.buckets unavailable); historical 20-row assignment correction excluded (no historical fixtures); unrelated explicit application grants not completed (prompts table missing). Production target identity and fresh migration history checked; version 20261202000100 is unused. Bounded check/apply/status launcher added. Real production rollback-only migration, history insert, catalog/grant/RLS-policy verification and audited RPC probe passed; protected table counts/max timestamps unchanged. This is coarse timestamp/count evidence, not a per-row identity proof. Production migration remains unapplied.

## Remaining before production release

This is a local candidate, NOT a released upgrade. Still required by work-tracker-release skill:

1. Host-owned PR preparation and CI; bounded deployment entry, target/history check and rollback-only production rehearsal are implemented.
2. Actual desktop/mobile browser acceptance against candidate with the migrated test backend; UI component tests are not browser delivery evidence.
3. Host-owned PR preparation, CI/Preview, explicit production migration authorization and merge authorization; exact-SHA production smoke.
4. Contrappunto integration afterwards must read these plans and enforce dependencies and reviewer identity through supported API. Current existing execution transitions do NOT enforce new plan metadata; there is no new dispatch in this increment.

Do not connect the old engine to these metadata tables or label this candidate production-ready. No production records, credentials, policies or scheduler jobs changed.

## Resume

Worktree `.worktrees/concerto-milestone-planning`, branch `feat/concerto-milestone-planning`, base origin/main f293099. Continue with host-owned PR preparation and CI. Production apply retains explicit authorization. Existing original project checkout preserved.

Disposable container `concerto-planning-3046` created specifically for this task, no published network ports; stopped at handoff. Dependency node_modules symlink is task-local, removed before release preparation. Full verification command has exited; no preview server was started. OrbStack was started for this test and is left running as host container infrastructure; no unrelated containers were started or stopped.

## CI dependency audit follow-up

First PR35 CI passed full application verification and production build, then failed its dependency audit on pre-existing cross-spawn 7.0.6 (critical) and Next16.4.2 (moderate). Candidate now uses compatible cross-spawn7.1.2 and patch Next16.4.5, with no forced major upgrade. Fresh isolated dependency install completed; production-only audit reports zero vulnerabilities. Full Node24 release:verify on patched dependencies exited0: 172 files / 1211 tests, lint, typecheck, diff-check passed. Retained patched log is the current passing gate; older logs remain historical. Production migration SQL is unchanged.

Patched Next16.4.5 production Turbopack build exited0; build log retained. New isolated node_modules directory is git-ignored, not a shared symlink.

## Interactive graph local preview (#3065)

The milestone UI now derives its read-only graph from the same plan and Work Items using React Flow13.0.3 with Dagre3.1.4. It supports one-milestone navigation, zoom/pan/fit-view, task inspection, and live draft layout. Connections and node positions cannot be edited on the canvas. No new business state or scheduler is introduced.

An explicitly enabled development-only `/work-tracker/preview` route mounts the actual shared planner with isolated fixtures and an in-memory save adapter. Production mode rejects this route; normal `/work-tracker/planning` authentication and its save RPC remain unchanged. Local preview disables prompt capture and launches with empty Supabase variables, so editing fixture forms does not generate production writes. Reload restores the fixture set. This preview is not migrated-database or production acceptance.

Browser verification: zoom/pan/fit-view, task inspection, M1/M2 switching, save(version1→2), 390px page without overflow; real planning still returns307 without authentication. Gateway-owned background process serves `http://localhost:4265/work-tracker/preview`. Lifecycle and stop/restart instructions are in the parent workspace `projects/concerto-planning-preview-20261202/local-service.md`. No push, merge, production migration or Loop switch was performed.
