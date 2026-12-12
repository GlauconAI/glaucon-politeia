\set ON_ERROR_STOP on
begin;
-- Only new collision-checked fixture rows; caller always rolls back this transaction.
select set_config('request.jwt.claim.sub','80600000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claim.role','service_role',true);
insert into auth.users(id) values('80600000-0000-4000-8000-000000000001');
insert into public.profiles(user_id,username,display_name,is_admin)
values('80600000-0000-4000-8000-000000000001','contrappunto-rehearsal-20261203','Contrappunto rollback probe',true);
insert into public.observatory_project_versions(id,project_key,version_label,title,milestone_ref,created_by,updated_by)
values('80600000-0000-4000-8000-000000000002','shared/contrappunto-rehearsal','probe-20261203','Rollback-only execution probe','CP-PROBE','80600000-0000-4000-8000-000000000001','80600000-0000-4000-8000-000000000001');
insert into public.observatory_work_items(id,type,title,description,state,priority,owner_id,acceptance_criteria,idempotency_key,created_by,assigned_agent_id,project_ref,project_version_id)
values
('80600000-0000-4000-8000-000000000003','feature','Probe target','Rollback-only target','ready','medium','80600000-0000-4000-8000-000000000001','Verify produced artifact','cp-probe-target','80600000-0000-4000-8000-000000000001','probeexecutor','shared/contrappunto-rehearsal','80600000-0000-4000-8000-000000000002'),
('80600000-0000-4000-8000-000000000004','feature','Probe predecessor','Rollback-only predecessor','ready','medium','80600000-0000-4000-8000-000000000001','Verify produced artifact','cp-probe-predecessor','80600000-0000-4000-8000-000000000001','probeexecutor','shared/contrappunto-rehearsal','80600000-0000-4000-8000-000000000002');
select public.save_concerto_milestone_plan_as_agent('probecontroller',true,'{"projectKey":"shared/contrappunto-rehearsal","milestoneRef":"CP-PROBE","status":"active","title":"Rollback probe","goal":"Verify exact-task execution","acceptanceCriteria":"Both tasks independently reviewed","ownerAgentId":"probecontroller","tasks":[{"itemId":"80600000-0000-4000-8000-000000000003","reviewerAgentId":"probereviewer","dependsOn":["80600000-0000-4000-8000-000000000004"]},{"itemId":"80600000-0000-4000-8000-000000000004","reviewerAgentId":"probereviewer","dependsOn":[]}]}'::jsonb,0);

-- Isolated only; all fixture IDs roll back.
do $$ begin
 if to_regprocedure('public.apply_concerto_external_resolution(text,boolean,text,uuid,jsonb,text)') is not null then raise exception 'undeployed controller resolution imported';end if;
 if exists(select 1 from public.concerto_milestone_plans p cross join lateral jsonb_array_elements(p.plan->'tasks') t where t ? 'handling' or t ? 'externalContract') then raise exception 'upstream external task fields imported';end if;
end $$;
do $$
declare target uuid:='80600000-0000-4000-8000-000000000004'; op uuid:='35050000-0000-4000-8000-000000000001'; v integer; m jsonb; f jsonb; replay jsonb; c jsonb;
begin
 select version into v from public.observatory_work_items where id=target;
 m:=jsonb_build_object('operationId',op,'operationAgentId','probeexecutor','runId','original-run','sessionKey','original-session','expectedVersion',v,'expectedPlanRevision',1,'originalClaim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey',op::text||':claim'),'reason','owner reconciliation; no historical rejection asserted');
 begin
 perform public.fence_concerto_execution_claim('notowner',false,'shared/contrappunto-rehearsal',target,m,repeat('a',64));raise exception 'nonowner fenced';
 exception when others then if SQLERRM<>'FORBIDDEN' then raise;end if;end;
 begin
 perform public.fence_concerto_execution_claim('probecontroller',true,'wrong/project',target,m,repeat('a',64));raise exception 'cross project fenced';
 exception when others then if SQLERRM<>'FORBIDDEN' then raise;end if;end;
 begin
 perform public.fence_concerto_execution_claim('probecontroller',true,'shared/contrappunto-rehearsal',target,jsonb_set(m,'{expectedVersion}','999'),repeat('a',64));raise exception 'stale CAS fenced';
 exception when others then if SQLERRM<>'VERSION_CONFLICT' then raise;end if;end;
 begin
 perform public.fence_concerto_execution_claim('probecontroller',true,'shared/contrappunto-rehearsal',target,jsonb_set(m,'{operationAgentId}','"otheragent"'),repeat('a',64));raise exception 'wrong worker fenced';
 exception when others then if SQLERRM<>'FORBIDDEN' then raise;end if;end;
 begin
 update public.concerto_milestone_plans set plan=jsonb_set(plan,'{tasks}',jsonb_build_array(plan->'tasks'->0)) where project_key='shared/contrappunto-rehearsal' and milestone_ref='CP-PROBE';
 begin
 perform public.fence_concerto_execution_claim('probecontroller',true,'shared/contrappunto-rehearsal',target,m,repeat('a',64));raise exception 'nonmember fenced';
 exception when others then if SQLERRM<>'FORBIDDEN' then raise;end if;end;
 raise exception using errcode='P3505',message='fixture rollback';
 exception when sqlstate 'P3505' then null;end;
 -- Existing successful claim forbids fencing, even if caller claims historical rejection.
 begin
 c:=public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',m->'originalClaim',repeat('a',64));
 begin
 perform public.fence_concerto_execution_claim('probecontroller',true,'shared/contrappunto-rehearsal',target,m,repeat('a',64));raise exception 'successful claim fenced';
 exception when others then if SQLERRM<>'CLAIM_CONFLICT' then raise;end if;end;
 raise exception using errcode='P3505',message='fixture rollback';
 exception when sqlstate 'P3505' then null;end;
 f:=public.fence_concerto_execution_claim('probecontroller',true,'shared/contrappunto-rehearsal',target,m,repeat('a',64));
 if f->>'status' is distinct from 'fenced_without_claim' or f->>'historicalRejection' is distinct from 'not_asserted' then raise exception 'fence receipt missing';end if;
 replay:=public.fence_concerto_execution_claim('probecontroller',true,'shared/contrappunto-rehearsal',target,m,repeat('a',64));
 if replay is distinct from f then raise exception 'fence replay changed';end if;
 begin
 perform public.fence_concerto_execution_claim('probecontroller',true,'shared/contrappunto-rehearsal',target,jsonb_set(m,'{runId}','"different-run"'),repeat('a',64));raise exception 'run conflict accepted';
 exception when others then if SQLERRM<>'FENCE_CONFLICT' then raise;end if;end;
 begin
 perform public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',m->'originalClaim',repeat('a',64));raise exception 'late original claim admitted';
 exception when others then if SQLERRM<>'OPERATION_FENCED' then raise;end if;end;
 begin
 perform public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_set(m->'originalClaim','{expectedVersion}','999'),repeat('b',64));raise exception 'changed late claim admitted';
 exception when others then if SQLERRM<>'OPERATION_FENCED' then raise;end if;end;
 begin
 insert into public.observatory_work_item_claims(work_item_id,agent_id,idempotency_key,request_fingerprint,lease_expires_at) values(target,'probeexecutor',op::text||':claim',repeat('c',64),now()+interval '30 minutes');raise exception 'legacy insert bypassed fence';
 exception when others then if SQLERRM<>'OPERATION_FENCED' then raise;end if;end;
 if exists(select 1 from public.observatory_work_item_claims where work_item_id=target) or (select version from public.observatory_work_items where id=target) is distinct from v then raise exception 'fence changed business';end if;
 if has_function_privilege('anon','public.fence_concerto_execution_claim(text,boolean,text,uuid,jsonb,text)','EXECUTE') or has_function_privilege('authenticated','public.fence_concerto_execution_claim(text,boolean,text,uuid,jsonb,text)','EXECUTE') or has_function_privilege('service_role','public.apply_concerto_execution_custody_3514(text,boolean,text,uuid,text,jsonb,text)','EXECUTE') or has_table_privilege('service_role','public.concerto_execution_claim_fences','UPDATE') or has_table_privilege('authenticated','public.concerto_execution_claim_fences','SELECT') then raise exception 'bypass grant';end if;
end $$;
rollback;
