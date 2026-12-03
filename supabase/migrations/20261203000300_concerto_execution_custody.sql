begin;
-- Exact-task claim adaptation deliberately omits legacy global expiry sweep.
-- Shares existing claim records, policy gates and event types; no task-state copy.
create function public.apply_concerto_execution_custody(p_agent_id text,p_is_project_owner boolean,p_project_key text,p_work_item_id uuid,p_kind text,p_mutation jsonb,p_request_fingerprint text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare item public.observatory_work_items;planning public.concerto_milestone_plans;task jsonb;claim public.observatory_work_item_claims;old_operation public.observatory_agent_work_item_operations;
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
   if claim.status<>'active' or claim.lease_expires_at<=now() then raise exception 'CLAIM_EXPIRED';end if;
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
   if claim.status<>'active' or claim.lease_expires_at<=now() then raise exception 'CLAIM_EXPIRED';end if;
   if item.state<>'in_progress' then raise exception 'INVALID_TRANSITION';end if;
   claim_json:=public.renew_observatory_work_item_claim(claim.id,p_agent_id,claim.claim_version,lease);
   if p_mutation?'progress' then insert into public.observatory_work_item_events(work_item_id,event_type,actor_id,agent_id,data) values(item.id,'updated',null,p_agent_id,jsonb_build_object('action','execution_checkpoint','progress',p_mutation->>'progress','work_item_version',item.version,'claim_id',claim.id,'claim_version',claim_json->'claim_version'));end if;
  else
   if exists(select 1 from public.observatory_work_item_claims c where c.work_item_id=item.id and c.status='active') then raise exception 'CLAIM_CONFLICT';end if;
   if item.type not in ('feature','bug') or item.risk_level<>'low' or item.agent_claim_enabled is distinct from true or item.acceptance_criteria='' or item.priority is null or item.owner_id is null or item.claim_approved_by is null or item.claim_approved_at is null or public.observatory_authorized_paths_valid(item.authorized_paths) is distinct from true or cardinality(item.allowed_action_classes) not between 1 and 3 or not(item.allowed_action_classes <@ array['code_edit','test','documentation']::text[]) then raise exception 'CLAIM_NOT_ELIGIBLE';end if;
   if item.state='in_progress' then
    if not exists(select 1 from public.observatory_agent_work_item_operations o where o.work_item_id=item.id and o.result->'review'->>'decision'='rework' and o.result->'workItem'->>'version'=item.version::text and o.result->'review'->>'reviewerAgentId'=task->>'reviewerAgentId' and o.agent_id=task->>'reviewerAgentId' and o.agent_id<>p_agent_id) then raise exception 'CLAIM_REWORK_RECONCILIATION_REQUIRED';end if;
   elsif item.state<>'ready' then raise exception 'CLAIM_NOT_ELIGIBLE';end if;
   insert into public.observatory_work_item_claims(work_item_id,agent_id,idempotency_key,request_fingerprint,lease_expires_at) values(item.id,p_agent_id,key,p_request_fingerprint,now()+make_interval(secs=>lease)) returning * into claim;
   if item.state='ready' then
    perform set_config('app.observatory_claim_mutation','claim_rpc',true);
    update public.observatory_work_items set state='in_progress',version=item.version+1 where id=item.id returning * into item;
   end if;
   insert into public.observatory_work_item_events(work_item_id,event_type,actor_id,agent_id,data) values(item.id,'claim_started',null,p_agent_id,jsonb_build_object('claim_id',claim.id,'claim_version',claim.claim_version,'work_item_version',item.version,'lease_expires_at',claim.lease_expires_at,'authorized_paths',item.authorized_paths,'allowed_action_classes',item.allowed_action_classes));
   claim_json:=to_jsonb(claim);
  end if;
  result:=jsonb_build_object('claim',jsonb_build_object('id',claim_json->>'id','version',(claim_json->>'claim_version')::integer),'workItemVersion',item.version);
 else
  select * into claim from public.observatory_work_item_claims where id=(p_mutation->>'claimId')::uuid;
  if claim.id is null or claim.work_item_id<>item.id or claim.agent_id<>p_agent_id then raise exception 'CLAIM_OWNER_MISMATCH';end if;
  if claim.claim_version<>(p_mutation->>'expectedClaimVersion')::integer then raise exception 'CLAIM_VERSION_CONFLICT';end if;
  if claim.status<>'active' or claim.lease_expires_at<=now() then raise exception 'CLAIM_EXPIRED';end if;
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
 result:=result||jsonb_build_object('executionCustodyKind',p_kind,'projectKey',p_project_key);
 insert into public.observatory_agent_work_item_operations(agent_id,idempotency_key,action,request_fingerprint,work_item_id,result) values(p_agent_id,key,'update',p_request_fingerprint,item.id,result);
 return result;
end $$;
revoke all on function public.apply_concerto_execution_custody(text,boolean,text,uuid,text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.apply_concerto_execution_custody(text,boolean,text,uuid,text,jsonb,text) to service_role;
commit;
