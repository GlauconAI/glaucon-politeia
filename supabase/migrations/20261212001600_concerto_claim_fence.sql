begin;
-- Durable no-claim fence; NOT a retroactive assertion of a historical rejection.
create table public.concerto_execution_claim_fences(
 id uuid primary key default gen_random_uuid(), agent_id text not null, idempotency_key text not null,
 work_item_id uuid not null references public.observatory_work_items(id), project_key text not null,
 request_fingerprint text not null check(request_fingerprint ~ '^[a-f0-9]{64}$'), operation_id uuid not null,
 run_id text not null, session_key text not null, actor_agent_id text not null, reason text not null,
 created_at timestamptz not null default now(), unique(agent_id,idempotency_key),
 check(idempotency_key=operation_id::text||':claim')
);
alter table public.concerto_execution_claim_fences enable row level security;
revoke all on public.concerto_execution_claim_fences from public,anon,authenticated,service_role;
create function public.fence_concerto_execution_claim(p_agent_id text,p_is_project_owner boolean,p_project_key text,p_work_item_id uuid,p_mutation jsonb,p_request_fingerprint text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare item public.observatory_work_items; planning public.concerto_milestone_plans; f public.concerto_execution_claim_fences;
 worker text:=p_mutation->>'operationAgentId'; key text:=p_mutation->'originalClaim'->>'idempotencyKey'; op uuid:=(p_mutation->>'operationId')::uuid;
begin
 if auth.role() is distinct from 'service_role' or p_is_project_owner is distinct from true or p_agent_id is null or op is null or worker is null or worker !~ '^[a-z][a-z0-9-]{0,79}$' or key is distinct from op::text||':claim' or p_request_fingerprint is null or p_request_fingerprint !~ '^[a-f0-9]{64}$' or coalesce(length(p_mutation->>'runId'),0) not between 1 and 200 or coalesce(length(p_mutation->>'sessionKey'),0) not between 1 and 500 or coalesce(length(btrim(p_mutation->>'reason')),0) not between 1 and 1000 then raise exception 'FORBIDDEN';end if;
 perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
 perform pg_advisory_xact_lock(hashtextextended(worker||':'||key,0));
 select * into item from public.observatory_work_items where id=p_work_item_id for update;
 if item.id is null or item.assigned_agent_id is distinct from worker or coalesce(item.project_key,item.project_ref) is distinct from p_project_key then raise exception 'FORBIDDEN';end if;
 select * into planning from public.concerto_milestone_plans where project_key=p_project_key and milestone_ref=item.milestone_ref for share;
 if planning.plan->>'ownerAgentId' is distinct from p_agent_id or not exists(select 1 from jsonb_array_elements(planning.plan->'tasks') t where t->>'itemId'=item.id::text) then raise exception 'FORBIDDEN';end if;
 -- Neither null operation alone nor caller's historical error text is proof.
 if exists(select 1 from public.observatory_agent_work_item_operations where agent_id=worker and idempotency_key=key) or exists(select 1 from public.observatory_work_item_claims where (agent_id=worker and idempotency_key=key) or (work_item_id=item.id and status='active')) then raise exception 'CLAIM_CONFLICT';end if;
 select * into f from public.concerto_execution_claim_fences where agent_id=worker and idempotency_key=key;
 if f.id is not null then
  if f.work_item_id is distinct from item.id or f.project_key is distinct from p_project_key or f.request_fingerprint is distinct from p_request_fingerprint or f.run_id is distinct from p_mutation->>'runId' or f.session_key is distinct from p_mutation->>'sessionKey' or f.actor_agent_id is distinct from p_agent_id then raise exception 'FENCE_CONFLICT';end if;
 else
  if item.version is distinct from (p_mutation->>'expectedVersion')::integer or planning.version is distinct from (p_mutation->>'expectedPlanRevision')::integer then raise exception 'VERSION_CONFLICT';end if;
  insert into public.concerto_execution_claim_fences(agent_id,idempotency_key,work_item_id,project_key,request_fingerprint,operation_id,run_id,session_key,actor_agent_id,reason)
  values(worker,key,item.id,p_project_key,p_request_fingerprint,op,p_mutation->>'runId',p_mutation->>'sessionKey',p_agent_id,p_mutation->>'reason') returning * into f;
 end if;
 return jsonb_build_object('status','fenced_without_claim','fenceId',f.id,'operationId',f.operation_id,'operationKey',f.idempotency_key,'agentId',f.agent_id,'itemId',f.work_item_id,'projectKey',f.project_key,'runId',f.run_id,'sessionKey',f.session_key,'requestFingerprint',f.request_fingerprint,'createdAt',f.created_at,'historicalRejection','not_asserted');
end $$;
revoke all on function public.fence_concerto_execution_claim(text,boolean,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.fence_concerto_execution_claim(text,boolean,text,uuid,jsonb,text) to service_role;
-- Preserve the verified 3514 implementation; remove all externally callable bypass.
alter function public.apply_concerto_execution_custody(text,boolean,text,uuid,text,jsonb,text) rename to apply_concerto_execution_custody_3514;
revoke all on function public.apply_concerto_execution_custody_3514(text,boolean,text,uuid,text,jsonb,text) from public,anon,authenticated,service_role;
create function public.apply_concerto_execution_custody(p_agent_id text,p_is_project_owner boolean,p_project_key text,p_work_item_id uuid,p_kind text,p_mutation jsonb,p_request_fingerprint text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 if auth.role() is distinct from 'service_role' or p_agent_id is null then raise exception 'FORBIDDEN';end if;
 perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
 perform pg_advisory_xact_lock(hashtextextended(p_agent_id||':'||(p_mutation->>'idempotencyKey'),0));
 -- Fence denies the entire original key, including modified-fingerprint retries.
 if p_kind='claim' and exists(select 1 from public.concerto_execution_claim_fences where agent_id=p_agent_id and idempotency_key=p_mutation->>'idempotencyKey') then raise exception 'OPERATION_FENCED';end if;
 return public.apply_concerto_execution_custody_3514(p_agent_id,p_is_project_owner,p_project_key,p_work_item_id,p_kind,p_mutation,p_request_fingerprint);
end $$;
revoke all on function public.apply_concerto_execution_custody(text,boolean,text,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.apply_concerto_execution_custody(text,boolean,text,uuid,text,jsonb,text) to service_role;
-- Narrow key guard also covers the existing standalone insertion path without
-- relaxing or replacing any of its policy gates.
create function public.guard_concerto_fenced_claim_insert() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.agent_id||':'||new.idempotency_key,0));
 if exists(select 1 from public.concerto_execution_claim_fences where agent_id=new.agent_id and idempotency_key=new.idempotency_key) then raise exception 'OPERATION_FENCED';end if;
 return new;
end $$;
revoke all on function public.guard_concerto_fenced_claim_insert() from public,anon,authenticated,service_role;
create trigger concerto_fenced_claim_insert before insert on public.observatory_work_item_claims for each row execute function public.guard_concerto_fenced_claim_insert();
commit;
