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
select set_config('request.jwt.claim.role','authenticated',true);
select public.configure_observatory_agent_claim_policy('80600000-0000-4000-8000-000000000003',2,'low',true,array['src/probe-target'],array['code_edit','test']);
select public.configure_observatory_agent_claim_policy('80600000-0000-4000-8000-000000000004',2,'low',true,array['src/probe-predecessor'],array['code_edit','test']);
select set_config('request.jwt.claim.role','service_role',true);
