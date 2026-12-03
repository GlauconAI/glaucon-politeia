-- Agent planning uses the existing credential/Registry boundary in the API.
-- Both wrappers share the exact same concurrency, membership and dependency validator.
alter table public.concerto_milestone_plans alter column updated_by drop not null;
alter table public.concerto_milestone_plans add column updated_by_agent_id text;
alter table public.concerto_milestone_plans add constraint concerto_plan_actor_exactly_one check ((updated_by is null) <> (updated_by_agent_id is null));
alter table public.concerto_milestone_plan_events alter column actor drop not null;
alter table public.concerto_milestone_plan_events add column actor_agent_id text;
alter table public.concerto_milestone_plan_events add constraint concerto_plan_event_actor_exactly_one check ((actor is null) <> (actor_agent_id is null));
create function public._save_concerto_milestone_plan(p_plan jsonb,p_expected_version integer,p_user_id uuid,p_agent_id text)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare
 project text:=p_plan->>'projectKey'; milestone text:=p_plan->>'milestoneRef';
 current_version integer; next_version integer; task jsonb; task_ids uuid[]; dep text;
 row_item public.observatory_work_items; cycle_found boolean;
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
 insert into public.concerto_milestone_plans(project_key,milestone_ref,plan,version,updated_at,updated_by,updated_by_agent_id) values(project,milestone,p_plan,next_version,now(),p_user_id,p_agent_id)
 on conflict(project_key,milestone_ref) do update set plan=excluded.plan,version=excluded.version,updated_at=excluded.updated_at,updated_by=excluded.updated_by,updated_by_agent_id=excluded.updated_by_agent_id;
 insert into public.concerto_milestone_plan_events(project_key,milestone_ref,version,plan,actor,actor_agent_id) values(project,milestone,next_version,p_plan,p_user_id,p_agent_id);
 return next_version;
end $$;
revoke all on function public._save_concerto_milestone_plan(jsonb,integer,uuid,text) from public,anon,authenticated,service_role;
create or replace function public.save_concerto_milestone_plan(p_plan jsonb,p_expected_version integer)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or not public.is_current_user_admin() then raise exception 'FORBIDDEN'; end if;
 return public._save_concerto_milestone_plan(p_plan,p_expected_version,auth.uid(),null);
end $$;
create function public.save_concerto_milestone_plan_as_agent(p_agent_id text,p_is_project_owner boolean,p_plan jsonb,p_expected_version integer)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
begin
 -- The service API derives owner status from current Registry, never request JSON.
 if auth.role() is distinct from 'service_role' or p_is_project_owner is distinct from true or p_agent_id is null or p_agent_id !~ '^[a-z][a-z0-9-]*$' then raise exception 'FORBIDDEN'; end if;
 return public._save_concerto_milestone_plan(p_plan,p_expected_version,null,p_agent_id);
end $$;
create function public.read_concerto_milestone_plans_as_agent(p_project_key text)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if auth.role() is distinct from 'service_role' or p_project_key is null or p_project_key !~ '^[a-z0-9-]+/[a-z0-9-]+$' then raise exception 'FORBIDDEN'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('plan',plan,'version',version) order by milestone_ref),'[]'::jsonb) from public.concerto_milestone_plans where project_key=p_project_key);
end $$;
revoke all on function public.save_concerto_milestone_plan_as_agent(text,boolean,jsonb,integer) from public,anon,authenticated,service_role;
revoke all on function public.read_concerto_milestone_plans_as_agent(text) from public,anon,authenticated,service_role;
grant execute on function public.save_concerto_milestone_plan_as_agent(text,boolean,jsonb,integer) to service_role;
grant execute on function public.read_concerto_milestone_plans_as_agent(text) to service_role;
