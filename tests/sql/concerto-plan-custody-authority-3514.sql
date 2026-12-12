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

-- ISOLATED DATABASE ONLY. Run after all migrations; transaction rolls back.
do $$
declare target uuid:='80600000-0000-4000-8000-000000000004'; result jsonb; renewed jsonb; submitted jsonb; v integer; c uuid; cv integer; proof jsonb; ev jsonb; reviewed jsonb; duplicate jsonb; cancelled jsonb;
begin
 if not exists(select 1 from public.observatory_work_items where id=target and risk_level='unclassified' and not agent_claim_enabled and claim_approved_by is null and claim_approved_at is null and cardinality(authorized_paths)=0 and cardinality(allowed_action_classes)=0) then raise exception 'default-policy counterexample not established';end if;
 select version into v from public.observatory_work_items where id=target;
 begin
 perform public.apply_concerto_execution_custody('wrongagent',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-wrong'),repeat('a',64));
 raise exception 'wrong identity admitted';
 exception when others then if SQLERRM<>'FORBIDDEN' then raise;end if;end;
 begin
 perform public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal','80600000-0000-4000-8000-000000000003','claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-deps'),repeat('a',64));
 raise exception 'unfinished dependency admitted';
 exception when others then if SQLERRM<>'DEPENDENCIES_NOT_DONE' then raise;end if;end;
 begin
 perform public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',999,'idempotencyKey','3493-revision'),repeat('a',64));
 raise exception 'unapproved revision admitted';
 exception when others then if SQLERRM<>'VERSION_CONFLICT' then raise;end if;end;
 begin
 perform public.apply_concerto_execution_custody('probeexecutor',false,'wrong/project',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-scope'),repeat('a',64));
 raise exception 'wrong scope admitted';
 exception when others then if SQLERRM<>'FORBIDDEN' then raise;end if;end;
 -- Remove membership only inside a rolled-back fixture subtransaction.
 begin
 update public.concerto_milestone_plans set plan=jsonb_set(plan,'{tasks}',jsonb_build_array(plan->'tasks'->0)) where project_key='shared/contrappunto-rehearsal' and milestone_ref='CP-PROBE';
 begin
 perform public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-nonmember'),repeat('a',64));
 raise exception 'nonmember admitted';
 exception when others then if SQLERRM<>'FORBIDDEN' then raise;end if;end;
 raise exception using errcode='P3493',message='fixture rollback';
 exception when sqlstate 'P3493' then null;end;
 result:=public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-claim'),repeat('b',64));
 duplicate:=public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-claim'),repeat('b',64));
 if duplicate is distinct from result or (select count(*) from public.observatory_agent_work_item_operations where agent_id='probeexecutor' and idempotency_key='3493-claim')<>1 then raise exception 'duplicate claim not idempotent';end if;
 begin
 perform public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-claim'),repeat('a',64));
 raise exception 'conflicting duplicate admitted';
 exception when others then if SQLERRM<>'IDEMPOTENCY_CONFLICT' then raise;end if;end;
 proof:=public.read_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-claim'),repeat('b',64));
 if proof->>'status' is distinct from 'confirmed' then raise exception 'receipt recovery failed';end if;
 proof:=public.read_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,jsonb_build_object('idempotencyKey','3493-absent'),repeat('f',64));
 if proof->>'status' is distinct from 'unknown' then raise exception 'absence incorrectly determined';end if;
 c:=(result->'claim'->>'id')::uuid;cv:=(result->'claim'->>'version')::integer;v:=(result->>'workItemVersion')::integer;
 -- Expiry and administrator cancellation use isolated rollback branches.
 begin
 update public.observatory_work_item_claims set lease_expires_at=now()-interval '1 second' where id=c;
 begin
 perform public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-expired','previousClaimId',c,'expectedClaimVersion',cv),repeat('a',64));
 raise exception 'expired renewal admitted';
 exception when others then if SQLERRM<>'CLAIM_EXPIRED' then raise;end if;end;
 raise exception using errcode='P3493',message='fixture rollback';
 exception when sqlstate 'P3493' then null;end;
 begin
 cancelled:=public.cancel_observatory_work_item_claim(c,cv,v);
 begin
 perform public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'submit',jsonb_build_object('expectedVersion',(select version from public.observatory_work_items where id=target),'claimId',c,'expectedClaimVersion',cv+1,'summary','cancelled forbidden','evidenceUrl','https://example.invalid/cancelled','artifactSha256',repeat('d',64),'idempotencyKey','3493-cancelled'),repeat('a',64));
 raise exception 'cancelled submit admitted';
 exception when others then if SQLERRM<>'CLAIM_EXPIRED' then raise;end if;end;
 raise exception using errcode='P3493',message='fixture rollback';
 exception when sqlstate 'P3493' then null;end;
 renewed:=public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-checkpoint','previousClaimId',c,'expectedClaimVersion',cv,'progress','real fixture checkpoint'),repeat('c',64));
 if (renewed->'claim'->>'version')::integer is distinct from cv+1 then raise exception 'lease version not renewed';end if;
 cv:=(renewed->'claim'->>'version')::integer;
 submitted:=public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'submit',jsonb_build_object('expectedVersion',v,'claimId',c,'expectedClaimVersion',cv,'summary','fixture submission','evidenceUrl','https://example.invalid/3493-artifact','artifactSha256',repeat('d',64),'idempotencyKey','3493-submit'),repeat('e',64));
 if submitted->'workItem'->>'state' is distinct from 'review' then raise exception 'submission did not enter independent review';end if;
 v:=(submitted->>'workItemVersion')::integer;
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'label',e.label,'url',e.url,'createdByAgent',e.created_by_agent,'createdAt',e.created_at) order by e.id),'[]'::jsonb) into ev from public.observatory_work_item_evidence e where e.work_item_id=target and e.removed_at is null;
 begin
 perform public.apply_concerto_execution_review('probeexecutor',false,'shared/contrappunto-rehearsal',target,jsonb_build_object('expectedVersion',v,'decision','accept','reviewerAgentId','probeexecutor','submissionDigest',repeat('f',64),'evidenceUrl','https://example.invalid/self','summary','self review forbidden','idempotencyKey','3493-self'),repeat('f',64),ev,repeat('f',64));
 raise exception 'self review admitted';
 exception when others then if SQLERRM<>'REVIEWER_CHANGED' then raise;end if;end;
 reviewed:=public.apply_concerto_execution_review('probereviewer',false,'shared/contrappunto-rehearsal',target,jsonb_build_object('expectedVersion',v,'decision','rework','reviewerAgentId','probereviewer','submissionDigest',repeat('f',64),'evidenceUrl','https://example.invalid/rework','summary','independent rework','idempotencyKey','3493-rework'),repeat('f',64),ev,repeat('f',64));
 if reviewed->'workItem'->>'state' is distinct from 'in_progress' then raise exception 'rework failed';end if;
 v:=(reviewed->'workItem'->>'version')::integer;
 result:=public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'claim',jsonb_build_object('expectedVersion',v,'expectedPlanRevision',1,'idempotencyKey','3493-rework-claim'),repeat('a',64));
 if result->'claim'->>'id' is null then raise exception 'rework claim failed';end if;
 c:=(result->'claim'->>'id')::uuid;cv:=(result->'claim'->>'version')::integer;v:=(result->>'workItemVersion')::integer;
 submitted:=public.apply_concerto_execution_custody('probeexecutor',false,'shared/contrappunto-rehearsal',target,'submit',jsonb_build_object('expectedVersion',v,'claimId',c,'expectedClaimVersion',cv,'summary','rework submission','evidenceUrl','https://example.invalid/3493-artifact-v2','artifactSha256',repeat('d',64),'idempotencyKey','3493-submit-v2'),repeat('e',64));
 v:=(submitted->>'workItemVersion')::integer;
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'label',e.label,'url',e.url,'createdByAgent',e.created_by_agent,'createdAt',e.created_at) order by e.id),'[]'::jsonb) into ev from public.observatory_work_item_evidence e where e.work_item_id=target and e.removed_at is null;
 reviewed:=public.apply_concerto_execution_review('probereviewer',false,'shared/contrappunto-rehearsal',target,jsonb_build_object('expectedVersion',v,'decision','accept','reviewerAgentId','probereviewer','submissionDigest',repeat('f',64),'evidenceUrl','https://example.invalid/accept-v2','summary','independent acceptance','idempotencyKey','3493-accept'),repeat('f',64),ev,repeat('f',64));
 if reviewed->'workItem'->>'state' is distinct from 'done' then raise exception 'independent accept failed';end if;
 duplicate:=public.apply_concerto_execution_review('probereviewer',false,'shared/contrappunto-rehearsal',target,jsonb_build_object('expectedVersion',v,'decision','accept','reviewerAgentId','probereviewer','submissionDigest',repeat('f',64),'evidenceUrl','https://example.invalid/accept-v2','summary','independent acceptance','idempotencyKey','3493-accept'),repeat('f',64),ev,repeat('f',64));
 if duplicate is distinct from reviewed then raise exception 'review replay changed receipt';end if;


end $$;
rollback;
