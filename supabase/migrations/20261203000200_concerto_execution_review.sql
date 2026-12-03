begin;
-- Service-only execution projections. Registry authority is verified by the
-- authenticated HTTP boundary; callers cannot invoke these as anon/authenticated.
create function public.read_concerto_execution_context(p_agent_id text,p_is_project_owner boolean,p_project_key text,p_work_item_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare item public.observatory_work_items; planning public.concerto_milestone_plans; task jsonb; result_items jsonb;
begin
 if auth.role() is distinct from 'service_role' or p_agent_id is null or p_agent_id !~ '^[a-z][a-z0-9-]{0,79}$' then raise exception 'FORBIDDEN'; end if;
 select * into item from public.observatory_work_items where id=p_work_item_id;
 if item.id is null or coalesce(item.project_key,item.project_ref) is distinct from p_project_key or item.milestone_ref is null then raise exception 'FORBIDDEN';end if;
 select * into planning from public.concerto_milestone_plans where project_key=p_project_key and milestone_ref=item.milestone_ref;
 select t into task from jsonb_array_elements(planning.plan->'tasks') t where t->>'itemId'=item.id::text;
 if task is null or not(coalesce(p_is_project_owner,false) or coalesce(item.assigned_agent_id=p_agent_id,false) or coalesce(task->>'reviewerAgentId'=p_agent_id,false)) then raise exception 'FORBIDDEN';end if;
 -- Refuse stale membership before exposing a dependency projection.
 if exists(select 1 from jsonb_array_elements(planning.plan->'tasks') t left join public.observatory_work_items i on i.id::text=t->>'itemId' where i.id is null or coalesce(i.project_key,i.project_ref) is distinct from p_project_key or i.milestone_ref is distinct from item.milestone_ref) then raise exception 'SNAPSHOT_DRIFT';end if;
 select jsonb_agg(jsonb_build_object('id',i.id,'version',i.version,'state',i.state,'assignedAgentId',i.assigned_agent_id,'milestoneRef',i.milestone_ref,'projectKey',coalesce(i.project_key,i.project_ref),'evidence',case when i.id=item.id then coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'label',e.label,'url',e.url,'createdByAgent',e.created_by_agent,'createdAt',e.created_at) order by e.id) from public.observatory_work_item_evidence e where e.work_item_id=i.id and e.removed_at is null),'[]'::jsonb) else '[]'::jsonb end) || case when i.id=item.id then jsonb_build_object('title',i.title,'description',i.description,'acceptanceCriteria',i.acceptance_criteria,'progress',coalesce((select jsonb_agg(e.data order by e.created_at,e.id) from public.observatory_work_item_events e where e.work_item_id=i.id and e.data->>'action'='execution_checkpoint'),'[]'::jsonb)) else '{}'::jsonb end order by i.id) into result_items
 from public.observatory_work_items i join jsonb_array_elements(planning.plan->'tasks') t on t->>'itemId'=i.id::text;
 return jsonb_build_object('plan',planning.plan,'revision',planning.version,'items',coalesce(result_items,'[]'::jsonb));
end $$;
revoke all on function public.read_concerto_execution_context(text,boolean,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_concerto_execution_context(text,boolean,text,uuid) to service_role;

create function public.apply_concerto_execution_review(p_agent_id text,p_is_project_owner boolean,p_project_key text,p_work_item_id uuid,p_mutation jsonb,p_request_fingerprint text,p_evidence_snapshot jsonb,p_computed_digest text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 item public.observatory_work_items; planning public.concerto_milestone_plans; task jsonb;
 original public.observatory_agent_work_item_operations; snapshot jsonb; outcome jsonb; added jsonb;
 expected integer; key text; evidence_key text; transition_key text; fingerprint text; review_label text;previous_review_stamp text;
begin
 if auth.role() is distinct from 'service_role' or p_agent_id is null or p_agent_id !~ '^[a-z][a-z0-9-]{0,79}$' then raise exception 'FORBIDDEN';end if;
 if p_mutation is null or jsonb_typeof(p_mutation) is distinct from 'object' or p_mutation-array['expectedVersion','decision','reviewerAgentId','submissionDigest','evidenceUrl','summary','idempotencyKey'] <> '{}'::jsonb or p_request_fingerprint is null or p_request_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'FORBIDDEN';end if;
 key:=p_mutation->>'idempotencyKey';expected:=(p_mutation->>'expectedVersion')::integer;
 if key is null or key !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' or expected is null or expected<1 or coalesce(p_mutation->>'decision','') not in ('accept','rework') or coalesce(p_mutation->>'reviewerAgentId','') !~ '^[a-z][a-z0-9-]{0,79}$' or coalesce(p_mutation->>'submissionDigest','') !~ '^[a-f0-9]{64}$' or coalesce(p_mutation->>'evidenceUrl','') !~ '^https://[^[:space:]]+$' or length(p_mutation->>'evidenceUrl')>2048 or coalesce(length(btrim(p_mutation->>'summary')),0) not between 1 and 4000 then raise exception 'FORBIDDEN';end if;
 -- Same lock order as milestone save: planning -> table DML -> item -> plan.
 -- This additionally serializes review RPCs before touching their idempotency keys.
 perform pg_advisory_xact_lock(hashtextextended('concerto-planning',0));
 lock table public.observatory_work_items in row exclusive mode;
 perform pg_advisory_xact_lock(hashtextextended(p_agent_id||':'||key,0));
 select * into original from public.observatory_agent_work_item_operations where agent_id=p_agent_id and idempotency_key=key;
 if original.id is not null then
  if original.action<>'transition' or original.work_item_id<>p_work_item_id or original.request_fingerprint<>p_request_fingerprint or original.result->>'executionReviewProjectKey' is distinct from p_project_key then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return original.result;
 end if;
 evidence_key:='review-evidence:'||md5(p_agent_id||':'||key);
 perform pg_advisory_xact_lock(hashtextextended(p_agent_id||':'||evidence_key,0));
 select * into item from public.observatory_work_items where id=p_work_item_id for update;
 if item.id is null or coalesce(item.project_key,item.project_ref) is distinct from p_project_key or item.milestone_ref is null then raise exception 'FORBIDDEN';end if;
 select * into planning from public.concerto_milestone_plans where project_key=p_project_key and milestone_ref=item.milestone_ref for update;
 if coalesce(planning.plan->>'status','') not in ('active','review') then raise exception 'INVALID_TRANSITION';end if;
 select t into task from jsonb_array_elements(planning.plan->'tasks') t where t->>'itemId'=item.id::text;
 if task is null or p_agent_id is distinct from p_mutation->>'reviewerAgentId' or p_agent_id is distinct from task->>'reviewerAgentId' or task->>'reviewerAgentId' is distinct from p_mutation->>'reviewerAgentId' or item.assigned_agent_id is null or item.assigned_agent_id=task->>'reviewerAgentId' then raise exception 'REVIEWER_CHANGED';end if;
 if item.version<>expected then raise exception 'VERSION_CONFLICT';end if;
 if item.state<>'review' then raise exception 'INVALID_TRANSITION';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'label',e.label,'url',e.url,'createdByAgent',e.created_by_agent,'createdAt',e.created_at) order by e.id),'[]'::jsonb) into snapshot from public.observatory_work_item_evidence e where e.work_item_id=item.id and e.removed_at is null;
 if jsonb_array_length(snapshot)=0 then raise exception 'EVIDENCE_REQUIRED';end if;
 if p_evidence_snapshot is distinct from snapshot then raise exception 'SNAPSHOT_DRIFT';end if;
 -- Server computes canonical JS digest from the same JSON snapshot; item lock
 -- and exact evidence equality prevent a TOCTOU acceptance of another version.
 if p_computed_digest is null or p_computed_digest is distinct from p_mutation->>'submissionDigest' then raise exception 'DIGEST_MISMATCH';end if;
 evidence_key:='review-evidence:'||md5(p_agent_id||':'||key);transition_key:=key;
 fingerprint:=md5(p_request_fingerprint||':evidence')||md5(p_request_fingerprint||':evidence2');
 review_label:='Independent review '||(p_mutation->>'decision')||' by '||(p_mutation->>'reviewerAgentId')||' sha256:'||(p_mutation->>'submissionDigest');
 added:=public.execute_observatory_agent_work_item_command(p_agent_id,true,p_project_key,item.id,item.version,'add_evidence',jsonb_build_object('label',review_label,'url',p_mutation->>'evidenceUrl'),evidence_key,fingerprint);
 previous_review_stamp:=current_setting('app.concerto_independent_review',true);
 perform set_config('app.concerto_independent_review',jsonb_build_object('itemId',item.id,'reviewerAgentId',p_agent_id,'expectedVersion',(added->'workItem'->>'version')::integer,'projectKey',p_project_key)::text,true);
 outcome:=public.execute_observatory_agent_work_item_command(p_agent_id,true,p_project_key,item.id,(added->'workItem'->>'version')::integer,'transition',jsonb_build_object('targetState',case when p_mutation->>'decision'='accept' then 'done' else 'in_progress' end),transition_key,p_request_fingerprint);
 perform set_config('app.concerto_independent_review',coalesce(previous_review_stamp,''),true);
 outcome:=outcome||jsonb_build_object('executionReviewProjectKey',p_project_key,'review',p_mutation);
 update public.observatory_agent_work_item_operations set result=outcome where agent_id=p_agent_id and idempotency_key=key;
 insert into public.observatory_work_item_events(work_item_id,event_type,actor_id,agent_id,data) values(item.id,'updated',null,p_agent_id,jsonb_build_object('action','execution_review','reviewerAgentId',p_mutation->>'reviewerAgentId','submissionDigest',p_mutation->>'submissionDigest','summary',p_mutation->>'summary','decision',p_mutation->>'decision','evidenceUrl',p_mutation->>'evidenceUrl','before_version',item.version,'after_version',(outcome->'workItem'->>'version')::integer));
 return outcome;
end $$;
revoke all on function public.apply_concerto_execution_review(text,boolean,text,uuid,jsonb,text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.apply_concerto_execution_review(text,boolean,text,uuid,jsonb,text,jsonb,text) to service_role;
commit;
