begin;
do $guard$ begin
 if (select md5(prosrc) from pg_proc where oid='public.apply_concerto_execution_custody_3514(text,boolean,text,uuid,text,jsonb,text)'::regprocedure) is distinct from 'c99f090f6da76dc2797e4fdc13533e93'
 or (select md5(prosrc) from pg_proc where oid='public.apply_concerto_execution_custody(text,boolean,text,uuid,text,jsonb,text)'::regprocedure) is distinct from 'd9463b555ecf964145f562ced0660f81'
 then raise exception 'SNAPSHOT_DRIFT';end if;
end $guard$;

-- An owner-only attestation, never a field on the worker RPC.
create table public.concerto_resume_authorizations(
 operation_id uuid primary key,worker text not null,actor text not null,project_key text not null,
 item_id uuid not null,claim_id uuid not null,claim_version integer not null,
 fingerprint text not null,proof jsonb not null,deadline timestamptz not null,
 consumed_at timestamptz, revoked_at timestamptz);
alter table public.concerto_resume_authorizations enable row level security;
revoke all on public.concerto_resume_authorizations from public,anon,authenticated,service_role;
create function public.authorize_concerto_resume(p_agent_id text,p_is_project_owner boolean,p_project_key text,p_work_item_id uuid,p_mutation jsonb,p_request_fingerprint text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 m jsonb:=p_mutation->'originalClaim'; worker text:=p_mutation->>'operationAgentId';
 op uuid:=(p_mutation->>'operationId')::uuid; deadline_at timestamptz:=to_timestamp((p_mutation->>'untilMs')::bigint/1000.0);
 c public.observatory_work_item_claims; i public.observatory_work_items; p public.concerto_milestone_plans; task jsonb;
begin
 if auth.role() is distinct from 'service_role' or p_is_project_owner is distinct from true
 or worker is null or p_agent_id is null or worker=p_agent_id or op is null
 or m->>'idempotencyKey' is distinct from op::text||':claim'
 or p_mutation->>'runId' is distinct from 'contrappunto:'||op::text
 or coalesce(p_mutation->>'sessionKey','')='' or coalesce(p_mutation->>'proofSha256','') !~ '^[0-9a-f]{64}$'
 or coalesce(p_request_fingerprint,'') !~ '^[0-9a-f]{64}$' or m?'progress' or m?'leaseSeconds'
 then raise exception 'FORBIDDEN';end if;
 perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
 if p_mutation->>'action'='revoke' then
  update public.concerto_resume_authorizations set revoked_at=clock_timestamp()
   where operation_id=op and actor=p_agent_id and item_id=p_work_item_id and project_key=p_project_key
   and fingerprint=p_request_fingerprint and consumed_at is null;
  if not found then raise exception 'CLAIM_CONFLICT';end if;
  return jsonb_build_object('status','revoked');
 end if;
 if p_mutation->>'action' is distinct from 'prepare' then raise exception 'FORBIDDEN';end if;
 select * into c from public.observatory_work_item_claims where id=(m->>'previousClaimId')::uuid for update;
 select * into i from public.observatory_work_items where id=p_work_item_id for update;
 select * into p from public.concerto_milestone_plans where project_key=p_project_key and milestone_ref=i.milestone_ref for share;
 if i.id is null or c.id is null or c.work_item_id<>i.id or c.agent_id is distinct from worker
 or c.claim_version is distinct from (m->>'expectedClaimVersion')::integer or c.status<>'active'
 or i.assigned_agent_id is distinct from worker or i.state<>'in_progress' or coalesce(i.project_key,i.project_ref) is distinct from p_project_key
 or i.version is distinct from (m->>'expectedVersion')::integer or p.project_key is null
 or p.version is distinct from (m->>'expectedPlanRevision')::integer or p.plan->>'ownerAgentId' is distinct from p_agent_id
 or i.milestone_ref is distinct from p_mutation->>'milestoneRef' or coalesce(p.plan->>'status','') not in ('active','review')
 then raise exception 'CLAIM_CONFLICT';end if;
 select t into strict task from jsonb_array_elements(p.plan->'tasks') t where t->>'itemId'=i.id::text;
 if jsonb_typeof(task->'dependsOn') is distinct from 'array' or exists(select 1 from jsonb_array_elements_text(task->'dependsOn') dep left join public.observatory_work_items d on d.id::text=dep where d.id is null or d.state<>'done' or coalesce(d.project_key,d.project_ref) is distinct from p_project_key or d.milestone_ref is distinct from i.milestone_ref) then raise exception 'DEPENDENCIES_NOT_DONE';end if;
 if deadline_at is null or deadline_at<=clock_timestamp() or deadline_at>clock_timestamp()+interval '120 seconds'
 or exists(select 1 from public.concerto_execution_claim_fences where agent_id=worker and idempotency_key=m->>'idempotencyKey')
 or exists(select 1 from public.observatory_agent_work_item_operations where agent_id=worker and idempotency_key=m->>'idempotencyKey')
 then raise exception 'CLAIM_CONFLICT';end if;
 if c.lease_expires_at>clock_timestamp() then return jsonb_build_object('status','renew','operationId',op);end if;
 if exists(select 1 from public.concerto_resume_authorizations where claim_id=c.id and revoked_at is null and consumed_at is null and deadline>clock_timestamp()) then raise exception 'CLAIM_CONFLICT';end if;
 insert into public.concerto_resume_authorizations(operation_id,worker,actor,project_key,item_id,claim_id,claim_version,fingerprint,proof,deadline)
 values(op,worker,p_agent_id,p_project_key,i.id,c.id,c.claim_version,p_request_fingerprint,p_mutation,deadline_at);
 return jsonb_build_object('status','replace','operationId',op);
end $$;
revoke all on function public.authorize_concerto_resume(text,boolean,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.authorize_concerto_resume(text,boolean,text,uuid,jsonb,text) to service_role;
create or replace function public.apply_concerto_execution_custody_3514(p_agent_id text,p_is_project_owner boolean,p_project_key text,p_work_item_id uuid,p_kind text,p_mutation jsonb,p_request_fingerprint text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare proof jsonb;item public.observatory_work_items;planning public.concerto_milestone_plans;task jsonb;claim public.observatory_work_item_claims;old_operation public.observatory_agent_work_item_operations;
 key text;expected integer;lease integer;result jsonb;completed jsonb;submitted_evidence public.observatory_work_item_evidence;claim_json jsonb;
begin
 if auth.role() is distinct from 'service_role' or p_agent_id is null or p_agent_id !~ '^[a-z][a-z0-9-]{0,79}$' or p_kind not in ('claim','submit') then raise exception 'FORBIDDEN';end if;
 if p_mutation is null or jsonb_typeof(p_mutation) is distinct from 'object' or p_request_fingerprint is null or p_request_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'FORBIDDEN';end if;
 key:=p_mutation->>'idempotencyKey';expected:=(p_mutation->>'expectedVersion')::integer;
 if key is null or key !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' or expected is null or expected<1 then raise exception 'FORBIDDEN';end if;
 if p_kind='claim' then
  if p_mutation-array['expectedVersion','expectedPlanRevision','idempotencyKey','previousClaimId','expectedClaimVersion','leaseSeconds','progress']<>'{}'::jsonb or (p_mutation?'previousClaimId')<>(p_mutation?'expectedClaimVersion') or coalesce((p_mutation->>'expectedPlanRevision')::integer,0)<1 then raise exception 'FORBIDDEN';end if;
  if p_mutation?'progress' and (not(p_mutation?'previousClaimId') or jsonb_typeof(p_mutation->'progress') is distinct from 'string' or length(p_mutation->>'progress')>16000) then raise exception 'FORBIDDEN';end if;
  lease:=coalesce((p_mutation->>'leaseSeconds')::integer,1800);if lease not between 900 and 3600 then raise exception 'FORBIDDEN';end if;
 else
  if p_mutation-array['expectedVersion','claimId','expectedClaimVersion','summary','evidenceUrl','artifactSha256','idempotencyKey']<>'{}'::jsonb or coalesce(p_mutation->>'artifactSha256','') !~ '^[a-f0-9]{64}$' or coalesce(p_mutation->>'evidenceUrl','') !~ '^https://[^[:space:]]+$' or length(p_mutation->>'evidenceUrl')>2048 or coalesce(length(btrim(p_mutation->>'summary')),0) not between 1 and 1900 or coalesce((p_mutation->>'expectedClaimVersion')::integer,0)<1 then raise exception 'FORBIDDEN';end if;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
 lock table public.observatory_work_items in row exclusive mode;
 perform pg_advisory_xact_lock(hashtextextended(p_agent_id||':'||key,0));
 select * into old_operation from public.observatory_agent_work_item_operations where agent_id=p_agent_id and idempotency_key=key;
 if old_operation.id is not null then
  if old_operation.action<>'update' or old_operation.work_item_id<>p_work_item_id or old_operation.request_fingerprint<>p_request_fingerprint or old_operation.result->>'executionCustodyKind' is distinct from p_kind or old_operation.result->>'projectKey' is distinct from p_project_key then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  if p_kind='claim' then
   select * into claim from public.observatory_work_item_claims where id=(old_operation.result->'claim'->>'id')::uuid for update;
   select * into item from public.observatory_work_items where id=p_work_item_id for update;
   select * into planning from public.concerto_milestone_plans where project_key=p_project_key and milestone_ref=item.milestone_ref for share;
   if item.assigned_agent_id is distinct from p_agent_id or claim.agent_id is distinct from p_agent_id or claim.work_item_id is distinct from item.id then raise exception 'CLAIM_OWNER_MISMATCH';end if;
   if claim.status<>'active' or claim.lease_expires_at<=clock_timestamp() then raise exception 'CLAIM_EXPIRED';end if;
   if coalesce(planning.plan->>'status','') not in ('active','review') or not exists(select 1 from jsonb_array_elements(planning.plan->'tasks') t where t->>'itemId'=item.id::text) then raise exception 'INVALID_TRANSITION';end if;
   select t into task from jsonb_array_elements(planning.plan->'tasks') t where t->>'itemId'=item.id::text;
   perform 1 from public.observatory_work_items d where d.id::text in(select jsonb_array_elements_text(task->'dependsOn')) order by d.id for share;
   if exists(select 1 from jsonb_array_elements_text(task->'dependsOn') dep left join public.observatory_work_items d on d.id::text=dep where d.id is null or d.state<>'done' or coalesce(d.project_key,d.project_ref) is distinct from p_project_key or d.milestone_ref is distinct from item.milestone_ref) then raise exception 'DEPENDENCIES_NOT_DONE';end if;
   if claim.claim_version is distinct from (old_operation.result->'claim'->>'version')::integer or item.version is distinct from (old_operation.result->>'workItemVersion')::integer or planning.version is distinct from (p_mutation->>'expectedPlanRevision')::integer then raise exception 'CLAIM_VERSION_CONFLICT';end if;
  end if;
  return old_operation.result;
 end if;
 -- Match legacy completion/renewal lock direction: claim before item.
 perform 1 from public.observatory_work_item_claims c where c.work_item_id=p_work_item_id order by c.id for update;
 select * into item from public.observatory_work_items where id=p_work_item_id for update;
 if item.id is null or item.assigned_agent_id is distinct from p_agent_id or coalesce(item.project_key,item.project_ref) is distinct from p_project_key then raise exception 'FORBIDDEN';end if;
 select * into planning from public.concerto_milestone_plans where project_key=p_project_key and milestone_ref=item.milestone_ref for update;
 if coalesce(planning.plan->>'status','') not in ('active','review') then raise exception 'INVALID_TRANSITION';end if;
 select t into task from jsonb_array_elements(planning.plan->'tasks') t where t->>'itemId'=item.id::text;
 if task is null then raise exception 'FORBIDDEN';end if;
 if item.version<>expected then raise exception 'VERSION_CONFLICT';end if;
 if p_kind='claim' then
  if planning.version<>(p_mutation->>'expectedPlanRevision')::integer then raise exception 'VERSION_CONFLICT';end if;
  -- Lock dependency facts until custody is committed; no unreviewed predecessor.
  perform 1 from public.observatory_work_items d where d.id::text in(select jsonb_array_elements_text(task->'dependsOn')) order by d.id for share;
  if exists(select 1 from jsonb_array_elements_text(task->'dependsOn') dep left join public.observatory_work_items d on d.id::text=dep where d.id is null or d.state<>'done' or coalesce(d.project_key,d.project_ref) is distinct from p_project_key or d.milestone_ref is distinct from item.milestone_ref) then raise exception 'DEPENDENCIES_NOT_DONE';end if;
  if p_mutation?'previousClaimId' then
   select * into claim from public.observatory_work_item_claims where id=(p_mutation->>'previousClaimId')::uuid;
   if claim.id is null or claim.work_item_id<>item.id or claim.agent_id<>p_agent_id then raise exception 'CLAIM_OWNER_MISMATCH';end if;
   if claim.claim_version<>(p_mutation->>'expectedClaimVersion')::integer then raise exception 'CLAIM_VERSION_CONFLICT';end if;
   if claim.status='active' and claim.lease_expires_at<=clock_timestamp() and item.state='in_progress' and not(p_mutation?'progress') then
    update public.concerto_resume_authorizations a set consumed_at=clock_timestamp()
    where a.operation_id::text||':claim'=key and a.worker=p_agent_id and a.actor=planning.plan->>'ownerAgentId'
     and a.project_key=p_project_key and a.item_id=item.id and a.claim_id=claim.id and a.claim_version=claim.claim_version
     and a.fingerprint=p_request_fingerprint and a.proof->'originalClaim'=p_mutation and a.proof->>'milestoneRef'=item.milestone_ref
     and a.consumed_at is null and a.revoked_at is null and a.deadline>clock_timestamp()
    returning a.proof into proof;
    if not found then raise exception 'CLAIM_EXPIRED';end if;
    if exists(select 1 from public.observatory_work_item_claims c where c.work_item_id=item.id and c.id<>claim.id and c.status='active') then raise exception 'CLAIM_CONFLICT';end if;
    update public.observatory_work_item_claims c set status='expired',claim_version=c.claim_version+1,ended_at=clock_timestamp(),updated_at=clock_timestamp()
     where c.id=claim.id and c.status='active' and c.claim_version=claim.claim_version and c.lease_expires_at<=clock_timestamp();
    if not found then raise exception 'CLAIM_VERSION_CONFLICT';end if;
    insert into public.observatory_work_item_events(work_item_id,event_type,actor_id,agent_id,data) values(item.id,'claim_expired',null,p_agent_id,jsonb_build_object('claim_id',claim.id,'before_claim_version',claim.claim_version,'after_claim_version',claim.claim_version+1,'recovery_key',key));
    insert into public.observatory_work_item_claims(work_item_id,agent_id,idempotency_key,request_fingerprint,lease_expires_at)
    values(item.id,p_agent_id,key,p_request_fingerprint,clock_timestamp()+make_interval(secs=>lease)) returning * into claim;
    insert into public.observatory_work_item_events(work_item_id,event_type,actor_id,agent_id,data)
    values(item.id,'claim_started',null,p_agent_id,jsonb_build_object('claim_id',claim.id,'claim_version',claim.claim_version,'work_item_version',item.version,'lease_expires_at',claim.lease_expires_at,'replaces',p_mutation->>'previousClaimId','recovery_key',key,'plan_revision',planning.version,'proofSha256',proof->>'proofSha256'));
    claim_json:=to_jsonb(claim);
   else
   if claim.status<>'active' or claim.lease_expires_at<=clock_timestamp() then raise exception 'CLAIM_EXPIRED';end if;
   if item.state<>'in_progress' then raise exception 'INVALID_TRANSITION';end if;
   claim_json:=public.renew_observatory_work_item_claim(claim.id,p_agent_id,claim.claim_version,lease);
   if p_mutation?'progress' then insert into public.observatory_work_item_events(work_item_id,event_type,actor_id,agent_id,data) values(item.id,'updated',null,p_agent_id,jsonb_build_object('action','execution_checkpoint','progress',p_mutation->>'progress','work_item_version',item.version,'claim_id',claim.id,'claim_version',claim_json->'claim_version'));end if;
   end if;
  else
   if exists(select 1 from public.observatory_work_item_claims c where c.work_item_id=item.id and c.status='active') then raise exception 'CLAIM_CONFLICT';end if;
   -- Exact approved plan membership is the business scope; standalone claim policy is unchanged.
   if item.state='in_progress' then
    if not exists(select 1 from public.observatory_agent_work_item_operations o where o.work_item_id=item.id and o.result->'review'->>'decision'='rework' and o.result->'workItem'->>'version'=item.version::text and o.result->'review'->>'reviewerAgentId'=task->>'reviewerAgentId' and o.agent_id=task->>'reviewerAgentId' and o.agent_id<>p_agent_id) then raise exception 'CLAIM_REWORK_RECONCILIATION_REQUIRED';end if;
   elsif item.state<>'ready' then raise exception 'CLAIM_NOT_ELIGIBLE';end if;
   insert into public.observatory_work_item_claims(work_item_id,agent_id,idempotency_key,request_fingerprint,lease_expires_at) values(item.id,p_agent_id,key,p_request_fingerprint,now()+make_interval(secs=>lease)) returning * into claim;
   if item.state='ready' then
    perform set_config('app.observatory_claim_mutation','claim_rpc',true);
    update public.observatory_work_items set state='in_progress',version=item.version+1 where id=item.id returning * into item;
   end if;
   insert into public.observatory_work_item_events(work_item_id,event_type,actor_id,agent_id,data) values(item.id,'claim_started',null,p_agent_id,jsonb_build_object('claim_id',claim.id,'claim_version',claim.claim_version,'work_item_version',item.version,'lease_expires_at',claim.lease_expires_at,'scope_source',jsonb_build_object('workItemId',item.id,'workItemVersion',item.version,'projectKey',p_project_key,'milestoneRef',item.milestone_ref,'planRevision',planning.version)));
   claim_json:=to_jsonb(claim);
  end if;
  result:=jsonb_build_object('claim',jsonb_build_object('id',claim_json->>'id','version',(claim_json->>'claim_version')::integer),'workItemVersion',item.version);
 else
  select * into claim from public.observatory_work_item_claims where id=(p_mutation->>'claimId')::uuid;
  if claim.id is null or claim.work_item_id<>item.id or claim.agent_id<>p_agent_id then raise exception 'CLAIM_OWNER_MISMATCH';end if;
  if claim.claim_version<>(p_mutation->>'expectedClaimVersion')::integer then raise exception 'CLAIM_VERSION_CONFLICT';end if;
  if claim.status<>'active' or claim.lease_expires_at<=clock_timestamp() then raise exception 'CLAIM_EXPIRED';end if;
  if item.state<>'in_progress' then raise exception 'INVALID_TRANSITION';end if;
  completed:=public.complete_observatory_work_item_claim(claim.id,p_agent_id,claim.claim_version,item.version,(p_mutation->>'summary')||' sha256:'||(p_mutation->>'artifactSha256'),p_mutation->>'evidenceUrl');
  -- complete already inserts the unique active URL. Bind the immutable SHA to
  -- that exact new row; a second add_evidence would violate its URL constraint.
  update public.observatory_work_item_evidence e
   set label='Artifact SHA-256: '||(p_mutation->>'artifactSha256')
   where e.id=(completed->'evidence'->>'id')::uuid and e.work_item_id=item.id
    and e.created_by_agent=p_agent_id and e.url=p_mutation->>'evidenceUrl'
    and e.removed_at is null
   returning e.* into strict submitted_evidence;
  insert into public.observatory_work_item_events(work_item_id,event_type,actor_id,agent_id,data)
   values(item.id,'updated',null,p_agent_id,jsonb_build_object('action','execution_submission_artifact',
    'evidence_id',submitted_evidence.id,'artifactSha256',p_mutation->>'artifactSha256',
    'before',completed->'evidence','after',to_jsonb(submitted_evidence),
    'work_item_version',(completed->'work_item'->>'version')::integer));
  result:=jsonb_build_object('claim',jsonb_build_object('id',claim.id,'version',(completed->'claim'->>'claim_version')::integer),'workItemVersion',(completed->'work_item'->>'version')::integer,'workItem',completed->'work_item','evidence',to_jsonb(submitted_evidence));
 end if;
 if proof is not null then
  if to_timestamp((proof->>'untilMs')::bigint/1000.0)<=clock_timestamp() then raise exception 'CLAIM_EXPIRED';end if;
  result:=result||jsonb_build_object('replacedClaimId',p_mutation->>'previousClaimId','proofSha256',proof->>'proofSha256');
 end if;
 result:=result||jsonb_build_object('executionCustodyKind',p_kind,'projectKey',p_project_key);
 insert into public.observatory_agent_work_item_operations(agent_id,idempotency_key,action,request_fingerprint,work_item_id,result) values(p_agent_id,key,'update',p_request_fingerprint,item.id,result);
 return result;
end $$;
commit;
