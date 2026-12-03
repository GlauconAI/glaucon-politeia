# Milestone planning Agent interface

The human planning page is read-only. Project-owner Agents maintain milestone planning with the same authenticated Agent credential boundary as Work Items. A planning save does not start Work, change execution ownership, accept an Artifact or change a Gate.

## Terms

- Product version: existing `observatory_project_versions` entry (for example0.4.0).
- Milestone: a delivery goal, identified by `(projectKey,milestoneRef)` (for exampleM4). A product version can reference it, but the entities are not aliases.
- Plan/record revision: concurrency or planning history, not a product version. AsgardM4 currently has no formally assigned numeric product version; Plan25 is a plan revision.

## Read

`GET /api/concerto/milestone-plans?projectKey=shared/asgard-archaea`

Use the existing Agent Bearer credential. The current Registry project owner is authorized; request JSON cannot choose another actor or claim project-owner status. Returns `{plans:[{plan,version}]}`.

## Create or replace planning

`POST /api/concerto/milestone-plans`

```json
{
  "expectedVersion": 0,
  "plan": {
    "projectKey": "shared/example",
    "milestoneRef": "M1",
    "title": "阶段交付",
    "goal": "交付目标与范围",
    "acceptanceCriteria": "必要验证与独立复核通过",
    "ownerAgentId": "main",
    "tasks": [
      {"itemId":"11111111-1111-4111-8111-111111111111","reviewerAgentId":"main","dependsOn":[]}
    ]
  }
}
```

Use real existing task IDs, registered agents and a reviewer different from each task executor. Use0 for a new planning record, otherwise the exact revision returned byGET. Successful response: `{version: N}`. Read back after uncertain responses before retrying. Replaying an old revision cannot overwrite a later save.

401 rejects missing/invalid authentication;403 rejects a non-owner;400 rejects invalid content/agents/dependencies;409 reports stale revision, active-task/claim or membership conflicts;503 reports unavailable dependencies without claiming success. The same SQL core validator is shared with the existing admin save path, including locks, old-member protection and audit.

## Candidate activation

The new Agent endpoint requires additive migration20261202000200 after20261202000100. Neither migration was applied to production for local preview. The isolated PostgreSQL rollback probe covers existing admin behavior, service-role Agent save/read, actor attribution, CAS, direct internal-helper denial and authenticated-role denial. Route tests cover credential binding, current owner checks and invalid inputs. This is not a live production API acceptance claim.

## Local project preview

The development-only preview loads an explicitly configured local snapshot file, not credentials or production data bundled in source. It reuses the real WorkTrackerBoard and WorkItemDetail components in read-only mode. M0/M2/M4 map to real existing IDs;M5 is visibly simulated and never written to production. Actual Work Item state is not overwritten by execution-ledger state or desired milestone appearance.
