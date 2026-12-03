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

## Read-only planning and actual project preview (#3068)

This section supersedes earlier UI/editing and demo descriptions. The human milestone page is read-only: no planning creation/edit form or duplicate task list. Project-owner Agents maintain plans via the authenticated GET/POST interface documented in `agent-interface.md`. The existing admin RPC/server action remains for compatibility, not a new human editing surface.

The shared React Flow/Dagre view derives nodes and edges from plan membership and existing Work Items. Mouse wheel, pinch and double-click zoom are disabled; explicit zoom/fit controls and canvas panning remain. Links open the existing WorkTrackerBoard and WorkItemDetail components; the production board supports milestone membership filtering.

The development-only preview loads a project-scoped local snapshot outside the repository. It displays actual M0 (8), M2 (7), M4 (56) tasks and explicitly simulated M5 (8). Historical stage completion labels and actual Tracker states are separately identified; discrepancies are not overwritten. M4 has no assigned numeric product version. Unknown reviewers are shown as unregistered, not invented. All plans are read-only projections and have not been migrated into live planning tables.

Candidate Agent API uses existing credential authentication and Registry project-owner checks, shared SQL validators, CAS, audit and service-only RPCs. Additional migration20261202000200 is unapplied. An isolated transaction verified admin compatibility, Agent read/save, stale revision rejection, actor audit and privilege denial, then rolled back. No live project Work Item, owner, state, dependency, Gate or schedule was changed.

Current Node24 release:verify exited0: 176 test files / 1221 tests, lint, TypeScript and diff check passed. A subsequent focused real-filesystem preview-loader run passed3 tests (legacy project_ref, production denial, foreign/missing membership). Browser verification covered four stage tabs, actual list/detail linkage, disabled wheel zoom with working explicit buttons, and 390px page without horizontal overflow or planning forms. This is local UI/isolated API evidence, not production activation.

Gateway-owned background service retains http://localhost:4265/work-tracker/preview, with empty Supabase environment. Lifecycle is recorded outside the repository at projects/concerto-planning-preview-20261202/local-service.md. Production migration, push, merge and Loop execution remain unchanged.

## Readable swimlanes (#3073)

The dependency component now groups task identities into business swimlanes, with lane filtering, per-task cross-lane prerequisite badges, optional cross-lane arrows, reduced direct prerequisites and expandable original prerequisites. Default viewport is100% with14px task headings; Fit View is user-triggered only. Wheel/pinch/double-click zoom remain disabled. Transitive reduction preserves reachability and the original planning contract. Layout also preserves same-lane order when a path passes through another lane; no shortcut dependency is invented. See `dependency-view.md`.

For the existing M4 snapshot,56 tasks classify into7 lanes: common prerequisites4, story11, puzzle9, tutorial8, trial8, shared capabilities9, integration7. Its220 original edges reduce to84;52 are within-lane and32 are cross-lane. This is presentation simplification, not a semantic approval of every remaining dependency or a change to live planning. Existing tutorial→puzzle→trial content dependencies and puzzle implementation→trial implementation remain intact and inspectable.

Current focused tests:19 passed across5 files, including all-pairs reachability over12 deterministic DAGs, lane positioning and controls. Browser verified100% initial scale,14px headings, story filtering, original Work Item linkage in details,52/84 edge toggle,390px page without horizontal overflow, unchanged wheel zoom and explicit zoom1→1.2. Full quality result is recorded in the task-local verification evidence.

## Panorama production entry

Work Items now offers Project / product-version / Milestone selection and a contextual panorama entry. The read-only planning route scopes saved plans to the selected context; list/detail links preserve the return filters and active/completed view. Product versions remain distinct from milestones. Empty saved planning is explicit; private local projections and simulated tasks are not imported into production.

Release candidate verified on Node24:179 files/1237 tests, full release:verify exit0, production audit0 vulnerabilities.26 focused navigation/UI tests passed; local browser verified the contextual entry and390px width. Independent review found and verified fixes for UUID canonicalization and return context. Both001 and combined001→002 production rollback rehearsals passed, including admin/Agent RPC, audit, role denial and catalog probes. Deployment/production acceptance evidence is recorded separately after actual release.
