begin;
-- Additive stage metadata; existing Work Items remain the execution/state ledger.
-- Preserve public admin and Registry-authorized agent wrappers and their ACLs.
-- Existing JSON-only membership must be reconciled by its owner before upgrade.
-- This is deliberately read-only: migration execution cannot invent an actor for
-- historical task changes, mutate active work, or silently overwrite bindings.
do $legacy_membership_preflight$
declare conflicts jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
 with membership as (
  select p.project_key,p.milestone_ref,t->>'itemId' item_id,
    count(*) over(partition by t->>'itemId') memberships
  from public.concerto_milestone_plans p
  cross join lateral jsonb_array_elements(p.plan->'tasks') t
 ), checked as (
  select m.*,case
   when i.id is null then 'missing_work_item'
   when memberships>1 then 'duplicate_membership'
   when coalesce(i.project_key,i.project_ref) is distinct from m.project_key
     or v.project_key is distinct from m.project_key then 'project_conflict'
   when i.milestone_ref is distinct from m.milestone_ref then 'membership_binding_conflict'
   when not v.is_backlog and v.milestone_ref is not null
     and v.milestone_ref<>m.milestone_ref then 'version_milestone_conflict'
   end reason
  from membership m left join public.observatory_work_items i on i.id::text=m.item_id
  left join public.observatory_project_versions v on v.id=i.project_version_id
 ) select jsonb_agg(jsonb_build_object('projectKey',project_key,'milestoneRef',milestone_ref,
   'itemId',item_id,'reason',reason) order by project_key,milestone_ref,item_id)
 into conflicts from checked where reason is not null;
 if conflicts is not null then
  raise exception 'MILESTONE_LEGACY_RECONCILIATION_REQUIRED' using detail=jsonb_build_object('conflictCount',jsonb_array_length(conflicts),'conflicts',conflicts)::text;
 end if;
end $legacy_membership_preflight$;

create or replace function public._save_concerto_milestone_plan(p_plan jsonb,p_expected_version integer,p_user_id uuid,p_agent_id text)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare
 project text:=p_plan->>'projectKey'; milestone text:=p_plan->>'milestoneRef';
 current_version integer; next_version integer; task jsonb; task_ids uuid[]; dep text;
 row_item public.observatory_work_items; updated_item public.observatory_work_items;
 selected_version public.observatory_project_versions; cycle_found boolean; target_milestone text;
begin
 if (p_user_id is null)=(p_agent_id is null) or (p_agent_id is not null and p_agent_id !~ '^[a-z][a-z0-9-]*$') then raise exception 'FORBIDDEN'; end if;
 -- Serialize planning writes; execution integration must use this same lock.
 perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
 if project is null or length(project) not between 1 and 160 or milestone is null or length(milestone) not between 1 and 160
 or coalesce(length(btrim(p_plan->>'title')),0) not between 1 and 200
 or coalesce(length(btrim(p_plan->>'goal')),0) not between 1 and 4000
 or coalesce(length(btrim(p_plan->>'acceptanceCriteria')),0) not between 1 and 4000
 or coalesce(p_plan->>'ownerAgentId','') !~ '^[a-z][a-z0-9-]*$'
 or jsonb_typeof(p_plan->'tasks') is distinct from 'array' then raise exception 'INVALID_PLAN'; end if;
 if exists(select 1 from jsonb_object_keys(p_plan) k where k not in ('projectKey','milestoneRef','title','goal','acceptanceCriteria','ownerAgentId','tasks','status','acceptanceEvidenceRef')) or exists(select 1 from unnest(array['projectKey','milestoneRef','title','goal','acceptanceCriteria','ownerAgentId']) k where jsonb_typeof(p_plan->k) is distinct from 'string') then raise exception 'INVALID_PLAN'; end if;
 if p_plan ? 'status' and (jsonb_typeof(p_plan->'status') is distinct from 'string'
   or p_plan->>'status' not in ('planned','active','review','done')) then raise exception 'INVALID_PLAN'; end if;
 if p_plan ? 'acceptanceEvidenceRef' and (jsonb_typeof(p_plan->'acceptanceEvidenceRef') is distinct from 'string'
   or length(btrim(p_plan->>'acceptanceEvidenceRef')) not between 1 and 4000) then raise exception 'INVALID_PLAN'; end if;
 if jsonb_array_length(p_plan->'tasks') not between 0 and 200 then raise exception 'INVALID_PLAN'; end if;
 if exists(select 1 from jsonb_array_elements(p_plan->'tasks') t where jsonb_typeof(t->'itemId') is distinct from 'string' or (t->>'itemId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then raise exception 'INVALID_TASK'; end if;
 select coalesce(array_agg((t->>'itemId')::uuid),array[]::uuid[]) into task_ids from jsonb_array_elements(p_plan->'tasks') t;
 if cardinality(task_ids)<>(select count(distinct x) from unnest(task_ids) x) then raise exception 'DUPLICATE_TASK'; end if;
 -- Acquire normal DML table intent before row locks. Execution binding takes
 -- SHARE ROW EXCLUSIVE before its row locks; acquiring this later can deadlock.
 lock table public.observatory_work_items in row exclusive mode;
 perform 1 from public.observatory_work_items i where i.id=any(task_ids) or i.id in (
 select (t->>'itemId')::uuid from public.concerto_milestone_plans p cross join lateral jsonb_array_elements(p.plan->'tasks') t where p.project_key=project and p.milestone_ref=milestone
 ) order by i.id for update;
 for task in select * from jsonb_array_elements(p_plan->'tasks') loop
  if jsonb_typeof(task) is distinct from 'object' or exists(select 1 from jsonb_object_keys(task) k where k not in ('itemId','reviewerAgentId','dependsOn')) or jsonb_typeof(task->'itemId') is distinct from 'string' or jsonb_typeof(task->'reviewerAgentId') is distinct from 'string' then raise exception 'INVALID_TASK'; end if;
  select * into row_item from public.observatory_work_items where id=(task->>'itemId')::uuid for update;
  if not found then raise exception 'TASK_PROJECT_MISMATCH'; end if;
  select * into selected_version from public.observatory_project_versions where id=row_item.project_version_id for share;
  if not found or selected_version.project_key is distinct from project
    or coalesce(row_item.project_key,row_item.project_ref) is distinct from project then raise exception 'TASK_PROJECT_MISMATCH'; end if;
  -- Explicit formal-version stage bindings must agree, including optional tasks.
  -- No ordering is inferred from titles/semver: cross-stage optional delivery needs
  -- an explicit future policy, so fail closed rather than silently rebind a version.
  if not selected_version.is_backlog and selected_version.milestone_ref is not null
    and selected_version.milestone_ref<>milestone then raise exception 'VERSION_MILESTONE_CONFLICT'; end if;
  if coalesce(task->>'reviewerAgentId','') !~ '^[a-z][a-z0-9-]*$' or row_item.assigned_agent_id=task->>'reviewerAgentId' then raise exception 'INVALID_REVIEWER'; end if;
  if row_item.milestone_ref is not null and row_item.milestone_ref<>milestone then raise exception 'MILESTONE_BINDING_CONFLICT'; end if;
  if row_item.state in ('in_progress','review') then raise exception 'TASK_ACTIVE'; end if;
  if jsonb_typeof(task->'dependsOn') is distinct from 'array' then raise exception 'INVALID_DEPENDENCY'; end if;
  if jsonb_array_length(task->'dependsOn')>200 then raise exception 'INVALID_DEPENDENCY'; end if;
  if exists(select 1 from public.concerto_milestone_plans p where (p.project_key,p.milestone_ref)<>(project,milestone) and exists(select 1 from jsonb_array_elements(p.plan->'tasks') t where (t->>'itemId')::uuid=(task->>'itemId')::uuid)) then raise exception 'TASK_ALREADY_PLANNED'; end if;
  if exists(select 1 from jsonb_array_elements(task->'dependsOn') d where jsonb_typeof(d) is distinct from 'string') or jsonb_array_length(task->'dependsOn')<>(select count(distinct d) from jsonb_array_elements_text(task->'dependsOn') d) then raise exception 'INVALID_DEPENDENCY'; end if;
  if exists(select 1 from public.observatory_work_item_claims c where c.work_item_id=row_item.id and c.status='active') then raise exception 'TASK_ACTIVE'; end if;
  for dep in select jsonb_array_elements_text(task->'dependsOn') loop
   if dep !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'INVALID_DEPENDENCY'; end if;
   if not(dep::uuid=any(task_ids)) or dep=task->>'itemId' then raise exception 'INVALID_DEPENDENCY'; end if;
  end loop;
 end loop;
 -- Stage acceptance is an explicit owner attestation, separate from task state.
 -- A saved all-done task list never changes the stage status automatically.
 if p_plan->>'status'='done' then
  if coalesce(length(btrim(p_plan->>'acceptanceEvidenceRef')),0)=0 then raise exception 'MILESTONE_ACCEPTANCE_REQUIRED'; end if;
  if cardinality(task_ids)=0 or exists(select 1 from public.observatory_work_items
    where id=any(task_ids) and state<>'done') then raise exception 'MILESTONE_TASKS_INCOMPLETE'; end if;
 end if;
 with recursive edges as (
  select t->>'itemId' src,jsonb_array_elements_text(t->'dependsOn') dst from jsonb_array_elements(p_plan->'tasks') t
 ), reach as (
  select src,dst from edges
  union select r.src,e.dst from reach r join edges e on e.src=r.dst
 ) select exists(select 1 from reach where src=dst) into cycle_found;
 if cycle_found then raise exception 'DEPENDENCY_CYCLE'; end if;
 select version into current_version from public.concerto_milestone_plans where project_key=project and milestone_ref=milestone for update;
 if p_expected_version is null or p_expected_version<0 or coalesce(current_version,0)<>p_expected_version then raise exception 'VERSION_CONFLICT'; end if;
 -- Do not detach an executing task by replacing the membership list.
 if exists(select 1 from public.concerto_milestone_plans p cross join lateral jsonb_array_elements(p.plan->'tasks') t join public.observatory_work_items i on i.id=(t->>'itemId')::uuid where p.project_key=project and p.milestone_ref=milestone and (i.state in ('in_progress','review') or exists(select 1 from public.observatory_work_item_claims c where c.work_item_id=i.id and c.status='active'))) then raise exception 'TASK_ACTIVE'; end if;
 -- Membership is persisted on the existing Work Item truth, atomically with the
 -- plan. Only changed bindings increment the optimistic version and emit audit.
 -- Removed legacy JSON members are detached only when still bound to this stage.
 for row_item in
  select i.* from public.observatory_work_items i
  where i.id=any(task_ids) or (i.milestone_ref=milestone and i.id in (
   select (t->>'itemId')::uuid from public.concerto_milestone_plans p
   cross join lateral jsonb_array_elements(p.plan->'tasks') t
   where p.project_key=project and p.milestone_ref=milestone
  )) order by i.id
 loop
  if coalesce(row_item.project_key,row_item.project_ref) is distinct from project
    or (select v.project_key from public.observatory_project_versions v where v.id=row_item.project_version_id) is distinct from project
    then raise exception 'TASK_PROJECT_MISMATCH'; end if;
  target_milestone:=case when row_item.id=any(task_ids) then milestone else null end;
  if row_item.milestone_ref is distinct from target_milestone then
   update public.observatory_work_items set milestone_ref = target_milestone,
     version = row_item.version + 1
   where id=row_item.id and version=row_item.version returning * into strict updated_item;
   insert into public.observatory_work_item_events(work_item_id,event_type,actor_id,agent_id,data)
   values(row_item.id,'updated',p_user_id,p_agent_id,jsonb_build_object(
     'action','plan_milestone_membership','projectKey',project,'milestoneRef',milestone,
     'before', to_jsonb(row_item),'after', to_jsonb(updated_item)));
  end if;
 end loop;
 next_version:=coalesce(current_version,0)+1;
 insert into public.concerto_milestone_plans(project_key,milestone_ref,plan,version,updated_at,updated_by,updated_by_agent_id) values(project,milestone,p_plan,next_version,now(),p_user_id,p_agent_id)
 on conflict(project_key,milestone_ref) do update set plan=excluded.plan,version=excluded.version,updated_at=excluded.updated_at,updated_by=excluded.updated_by,updated_by_agent_id=excluded.updated_by_agent_id;
 insert into public.concerto_milestone_plan_events(project_key,milestone_ref,version,plan,actor,actor_agent_id) values(project,milestone,next_version,p_plan,p_user_id,p_agent_id);
 return next_version;
end $$;
revoke all on function public._save_concerto_milestone_plan(jsonb,integer,uuid,text) from public,anon,authenticated,service_role;

-- Preserve the agent create API signature, authorization and idempotent receipt.
create or replace function public.create_observatory_work_item_as_agent(
  p_agent_id text,
  p_type text,
  p_title text,
  p_description text,
  p_project_ref text,
  p_project_version_id uuid,
  p_version_binding_kind text,
  p_idempotency_key text,
  p_request_fingerprint text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  normalized_agent_id text := btrim(p_agent_id);
  normalized_type text := btrim(p_type);
  normalized_title text := btrim(p_title);
  normalized_description text := btrim(coalesce(p_description, ''));
  normalized_project_ref text := btrim(p_project_ref);
  normalized_idempotency_key text := btrim(p_idempotency_key);
  selected_version public.observatory_project_versions;
  existing_operation public.observatory_agent_work_item_operations;
  created_item public.observatory_work_items;
  operation_result jsonb;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  if normalized_agent_id !~ '^[a-z][a-z0-9-]{0,79}$'
    or normalized_type not in ('idea', 'feature', 'bug')
    or length(normalized_title) not between 1 and 200
    or length(normalized_description) > 4000
    or normalized_project_ref !~ '^[a-z0-9]+(-[a-z0-9]+)*/[a-z0-9]+(-[a-z0-9]+)*$'
    or p_version_binding_kind not in ('required', 'optional')
    or normalized_idempotency_key !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    or p_request_fingerprint !~ '^[a-f0-9]{64}$'
  then
    raise exception 'OBSERVATORY_AGENT_CREATE_BOUNDARY_INVALID' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(normalized_agent_id || ':' || normalized_idempotency_key, 0)
  );
  select * into existing_operation
  from public.observatory_agent_work_item_operations
  where agent_id = normalized_agent_id
    and idempotency_key = normalized_idempotency_key;
  if existing_operation.id is not null then
    if existing_operation.action <> 'create'
      or existing_operation.request_fingerprint <> p_request_fingerprint
    then
      raise exception 'OBSERVATORY_IDEMPOTENCY_CONFLICT' using errcode = '23505';
    end if;
    return existing_operation.result;
  end if;

  if p_project_version_id is null then
    if p_version_binding_kind is distinct from 'optional' then
      raise exception 'OBSERVATORY_PROJECT_VERSION_REQUIRED' using errcode = '22023';
    end if;
    -- Technical compatibility backing only: reuse, never provision, the backlog.
    select * into selected_version from public.observatory_project_versions
      where project_key = normalized_project_ref and is_backlog for key share;
    if not found then
      raise exception 'OBSERVATORY_PROJECT_BACKLOG_REQUIRED' using errcode = '22023';
    end if;
  else
    select * into selected_version
    from public.observatory_project_versions
    where id = p_project_version_id;
  end if;
  if selected_version.id is null
    or selected_version.project_key <> normalized_project_ref
    or selected_version.status in ('released', 'archived', 'cancelled')
  then
    raise exception 'OBSERVATORY_PROJECT_VERSION_BINDING_CLOSED'
      using errcode = '23514';
  end if;

  insert into public.observatory_work_items (
    type, title, description, state, project_ref,
    project_version_id, version_binding_kind, assigned_agent_id,
    idempotency_key, created_by, created_by_agent
  ) values (
    normalized_type, normalized_title, normalized_description, 'inbox',
    normalized_project_ref, selected_version.id,
    p_version_binding_kind, normalized_agent_id, normalized_idempotency_key,
    null, normalized_agent_id
  ) returning * into strict created_item;

  insert into public.observatory_work_item_events (
    work_item_id, event_type, actor_id, agent_id, data
  ) values (
    created_item.id, 'created', null, normalized_agent_id,
    jsonb_build_object(
      'type', created_item.type,
      'state', created_item.state,
      'title', created_item.title,
      'project_ref', created_item.project_ref,
      'assigned_agent_id', created_item.assigned_agent_id,
      'version', created_item.version
    )
  );

  operation_result := jsonb_build_object('workItem', to_jsonb(created_item));
  insert into public.observatory_agent_work_item_operations (
    agent_id, idempotency_key, action, request_fingerprint,
    work_item_id, result
  ) values (
    normalized_agent_id, normalized_idempotency_key, 'create',
    p_request_fingerprint, created_item.id, operation_result
  );
  return operation_result;
end;
$$;

-- Opt-in milestone snapshot; preserve the original v1 proof consumed by binding.
-- STABLE keeps the nested v1 read and canonical memberships in one statement snapshot.
create function public.read_concerto_milestone_work_snapshot(p_project_key text)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
 select case when auth.role() is distinct from 'service_role'
   or p_project_key is null
   or p_project_key !~ '^[a-z0-9]+(-[a-z0-9]+)*/[a-z0-9]+(-[a-z0-9]+)*$'
 then null else (
  with base as materialized (
   select public.read_observatory_project_work_snapshot(p_project_key) snapshot
  ), enriched as (
   select coalesce(jsonb_agg(e.item || jsonb_build_object('milestone_ref',w.milestone_ref)
     order by e.item->>'id'),'[]'::jsonb) items
   from base cross join lateral jsonb_array_elements(base.snapshot->'items') e(item)
   join public.observatory_work_items w on w.id::text=e.item->>'id'
     and coalesce(w.project_key,w.project_ref)=p_project_key
  ) select base.snapshot || jsonb_build_object(
    'schema_version','concerto-milestone-work-snapshot-v1','items',enriched.items)
  from base cross join enriched
 ) end;
$$;
revoke all on function public.read_concerto_milestone_work_snapshot(text)
from public,anon,authenticated,service_role;
grant execute on function public.read_concerto_milestone_work_snapshot(text) to service_role;

commit;
