-- Additive planning metadata. Task state remains on observatory_work_items.
create table public.concerto_milestone_plans (
 project_key text not null,
 milestone_ref text not null,
 plan jsonb not null,
 version integer not null default 1 check(version > 0),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id),
 primary key(project_key,milestone_ref),
 check(jsonb_typeof(plan)='object')
);
alter table public.concerto_milestone_plans enable row level security;
revoke all on public.concerto_milestone_plans from public,anon,authenticated,service_role;
grant select on public.concerto_milestone_plans to authenticated;
create policy concerto_plans_read_admin on public.concerto_milestone_plans for select to authenticated using(public.is_current_user_admin());
create table public.concerto_milestone_plan_events (
 id bigint generated always as identity primary key,
 project_key text not null, milestone_ref text not null,
 version integer not null, plan jsonb not null,
 actor uuid not null references auth.users(id), created_at timestamptz not null default now()
);
alter table public.concerto_milestone_plan_events enable row level security;
revoke all on public.concerto_milestone_plan_events from public,anon,authenticated,service_role;
grant select on public.concerto_milestone_plan_events to authenticated;
create policy concerto_plan_events_read_admin on public.concerto_milestone_plan_events for select to authenticated using(public.is_current_user_admin());

create function public.save_concerto_milestone_plan(p_plan jsonb,p_expected_version integer)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare
 project text:=p_plan->>'projectKey'; milestone text:=p_plan->>'milestoneRef';
 current_version integer; next_version integer; task jsonb; task_ids uuid[]; dep text;
 row_item public.observatory_work_items; cycle_found boolean;
begin
 if auth.uid() is null or not public.is_current_user_admin() then raise exception 'FORBIDDEN'; end if;
 -- Serialize planning writes; execution integration must use this same lock.
 perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
 if project is null or length(project) not between 1 and 160 or milestone is null or length(milestone) not between 1 and 160
 or coalesce(length(btrim(p_plan->>'title')),0) not between 1 and 200
 or coalesce(length(btrim(p_plan->>'goal')),0) not between 1 and 4000
 or coalesce(length(btrim(p_plan->>'acceptanceCriteria')),0) not between 1 and 4000
 or coalesce(p_plan->>'ownerAgentId','') !~ '^[a-z][a-z0-9-]*$'
 or jsonb_typeof(p_plan->'tasks') is distinct from 'array' then raise exception 'INVALID_PLAN'; end if;
 if exists(select 1 from jsonb_object_keys(p_plan) k where k not in ('projectKey','milestoneRef','title','goal','acceptanceCriteria','ownerAgentId','tasks')) or exists(select 1 from unnest(array['projectKey','milestoneRef','title','goal','acceptanceCriteria','ownerAgentId']) k where jsonb_typeof(p_plan->k) is distinct from 'string') then raise exception 'INVALID_PLAN'; end if;
 if jsonb_array_length(p_plan->'tasks') not between 1 and 200 then raise exception 'INVALID_PLAN'; end if;
 if exists(select 1 from jsonb_array_elements(p_plan->'tasks') t where jsonb_typeof(t->'itemId') is distinct from 'string' or (t->>'itemId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then raise exception 'INVALID_TASK'; end if;
 select array_agg((t->>'itemId')::uuid) into task_ids from jsonb_array_elements(p_plan->'tasks') t;
 if cardinality(task_ids)<>(select count(distinct x) from unnest(task_ids) x) then raise exception 'DUPLICATE_TASK'; end if;
 perform 1 from public.observatory_work_items i where i.id=any(task_ids) or i.id in (
 select (t->>'itemId')::uuid from public.concerto_milestone_plans p cross join lateral jsonb_array_elements(p.plan->'tasks') t where p.project_key=project and p.milestone_ref=milestone
 ) order by i.id for update;
 for task in select * from jsonb_array_elements(p_plan->'tasks') loop
  if jsonb_typeof(task) is distinct from 'object' or exists(select 1 from jsonb_object_keys(task) k where k not in ('itemId','reviewerAgentId','dependsOn')) or jsonb_typeof(task->'itemId') is distinct from 'string' or jsonb_typeof(task->'reviewerAgentId') is distinct from 'string' then raise exception 'INVALID_TASK'; end if;
  select * into row_item from public.observatory_work_items where id=(task->>'itemId')::uuid for update;
  if not found or (select v.project_key from public.observatory_project_versions v where v.id=row_item.project_version_id) is distinct from project then raise exception 'TASK_PROJECT_MISMATCH'; end if;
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
 next_version:=coalesce(current_version,0)+1;
 insert into public.concerto_milestone_plans values(project,milestone,p_plan,next_version,now(),auth.uid())
 on conflict(project_key,milestone_ref) do update set plan=excluded.plan,version=excluded.version,updated_at=excluded.updated_at,updated_by=excluded.updated_by;
 insert into public.concerto_milestone_plan_events(project_key,milestone_ref,version,plan,actor) values(project,milestone,next_version,p_plan,auth.uid());
 return next_version;
end $$;
revoke all on function public.save_concerto_milestone_plan(jsonb,integer) from public,anon,service_role;
grant execute on function public.save_concerto_milestone_plan(jsonb,integer) to authenticated;
