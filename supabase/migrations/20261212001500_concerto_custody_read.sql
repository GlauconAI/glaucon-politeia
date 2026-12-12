begin;
create or replace function public.read_concerto_execution_custody(p_agent_id text,p_is_project_owner boolean,p_project_key text,p_work_item_id uuid,p_mutation jsonb,p_request_fingerprint text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare item public.observatory_work_items; op public.observatory_agent_work_item_operations; c public.observatory_work_item_claims;
begin
 if auth.role() is distinct from 'service_role' or p_agent_id is null or p_request_fingerprint !~ '^[a-f0-9]{64}$' or p_request_fingerprint is null then raise exception 'FORBIDDEN';end if;
 -- Same lock domain as custody writer: absence is only an observation, never rejection.
 perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
 perform pg_advisory_xact_lock(hashtextextended(p_agent_id||':'||(p_mutation->>'idempotencyKey'),0));
 select * into item from public.observatory_work_items where id=p_work_item_id;
 if item.id is null or item.assigned_agent_id is distinct from p_agent_id or coalesce(item.project_key,item.project_ref) is distinct from p_project_key then raise exception 'FORBIDDEN';end if;
 select * into op from public.observatory_agent_work_item_operations where agent_id=p_agent_id and idempotency_key=p_mutation->>'idempotencyKey';
 if op.id is null then return jsonb_build_object('status','unknown');end if;
 if op.work_item_id is distinct from item.id or op.request_fingerprint is distinct from p_request_fingerprint or op.action<>'update' or op.result->>'executionCustodyKind' is distinct from 'claim' or op.result->>'projectKey' is distinct from p_project_key then raise exception 'IDEMPOTENCY_CONFLICT';end if;
 select * into c from public.observatory_work_item_claims where id=(op.result->'claim'->>'id')::uuid;
 if c.id is null or c.agent_id is distinct from p_agent_id or c.work_item_id is distinct from item.id then raise exception 'CLAIM_OWNER_MISMATCH';end if;
 return jsonb_build_object('status',case when c.status='active' and c.lease_expires_at>now() and c.claim_version=(op.result->'claim'->>'version')::integer and item.version=(op.result->>'workItemVersion')::integer and item.state='in_progress' then 'confirmed' else 'changed' end,'receipt',op.result,'operationKey',op.idempotency_key,'agentId',p_agent_id,'itemId',item.id);
end $$;
revoke all on function public.read_concerto_execution_custody(text,boolean,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.read_concerto_execution_custody(text,boolean,text,uuid,jsonb,text) to service_role;
commit;
