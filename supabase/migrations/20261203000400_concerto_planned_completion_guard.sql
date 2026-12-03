begin;
-- Keep the existing signature and operation receipts. Only independently
-- authorized planned completion gets through the public agent command boundary.
alter function public.execute_observatory_agent_work_item_command(text,boolean,text,uuid,integer,text,jsonb,text,text)
 rename to _execute_observatory_agent_work_item_command_legacy;
revoke all on function public._execute_observatory_agent_work_item_command_legacy(text,boolean,text,uuid,integer,text,jsonb,text,text)
 from public,anon,authenticated,service_role;

create function public.execute_observatory_agent_work_item_command(
 p_agent_id text,p_is_project_owner boolean,p_project_ref text,p_work_item_id uuid,
 p_expected_version integer,p_action text,p_payload jsonb,p_idempotency_key text,p_request_fingerprint text
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare stamp jsonb;planned_task jsonb;planning public.concerto_milestone_plans;item public.observatory_work_items;replay public.observatory_agent_work_item_operations;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 if btrim(p_action)='transition' and btrim(p_payload->>'targetState')='done' then
  perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
  select * into planning from public.concerto_milestone_plans p where exists(
   select 1 from jsonb_array_elements(p.plan->'tasks') t where t->>'itemId'=p_work_item_id::text);
  if planning.project_key is not null then
   -- An immutable success receipt is not new completion authority. Preserve exact
   -- historical replays, delegating final fingerprint validation to the legacy API.
   select * into replay from public.observatory_agent_work_item_operations where agent_id=p_agent_id and idempotency_key=p_idempotency_key;
   if replay.id is null then
    select * into item from public.observatory_work_items where id=p_work_item_id;
    select t into planned_task from jsonb_array_elements(planning.plan->'tasks') t where t->>'itemId'=p_work_item_id::text;
    begin stamp:=nullif(current_setting('app.concerto_independent_review',true),'')::jsonb;
    exception when others then raise exception 'FORBIDDEN';end;
    if stamp is null or stamp->>'itemId' is distinct from p_work_item_id::text
      or stamp->>'reviewerAgentId' is distinct from p_agent_id
      or stamp->>'expectedVersion' is distinct from p_expected_version::text
      or stamp->>'projectKey' is distinct from p_project_ref
      or p_is_project_owner is distinct from true
      or item.assigned_agent_id is null or item.assigned_agent_id=p_agent_id
      or planned_task->>'reviewerAgentId' is distinct from p_agent_id
      or coalesce(item.project_key,item.project_ref) is distinct from p_project_ref
      or item.milestone_ref is distinct from planning.milestone_ref
      or planning.project_key is distinct from p_project_ref
      or coalesce(planning.plan->>'status','') not in ('active','review')
    then raise exception 'FORBIDDEN';end if;
   end if;
  end if;
 end if;
 return public._execute_observatory_agent_work_item_command_legacy(p_agent_id,p_is_project_owner,p_project_ref,p_work_item_id,p_expected_version,p_action,p_payload,p_idempotency_key,p_request_fingerprint);
end $$;
revoke all on function public.execute_observatory_agent_work_item_command(text,boolean,text,uuid,integer,text,jsonb,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.execute_observatory_agent_work_item_command(text,boolean,text,uuid,integer,text,jsonb,text,text) to service_role;
commit;
