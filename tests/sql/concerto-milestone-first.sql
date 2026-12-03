\set ON_ERROR_STOP on
-- Standalone rollback-only contract test after all schema migrations.
begin;
select set_config('request.jwt.claim.role','service_role',true);
insert into auth.users(id) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.profiles(user_id,username,display_name,is_admin) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','milestone-first-test','Milestone first',true);
insert into public.observatory_project_versions(id,project_key,version_label,title,milestone_ref,created_by,updated_by) values
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','shared/demo','version-one','Version one','M1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
('cccccccc-cccc-4ccc-8ccc-cccccccccccc','shared/demo','version-two','Version two','M2','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
('dddddddd-dddd-4ddd-8ddd-dddddddddddd','shared/other','version-one','Other','M1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.observatory_work_items(id,type,title,idempotency_key,created_by,assigned_agent_id,project_ref,project_version_id) values
('11111111-1111-4111-8111-111111111111','feature','A','milestone-first-a','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','plato','shared/demo','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
('22222222-2222-4222-8222-222222222222','feature','B','milestone-first-b','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','plato','shared/demo','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
('33333333-3333-4333-8333-333333333333','feature','Later version','milestone-first-c','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','plato','shared/demo','cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
('44444444-4444-4444-8444-444444444444','feature','Cross project','milestone-first-d','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','plato','shared/other','dddddddd-dddd-4ddd-8ddd-dddddddddddd');
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
select set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;
do $$declare
 p jsonb:='{"projectKey":"shared/demo","milestoneRef":"M1","title":"Goal first","goal":"Useful outcome","acceptanceCriteria":"Verify outcome","ownerAgentId":"plato","tasks":[]}';
 a jsonb:='{"itemId":"11111111-1111-4111-8111-111111111111","reviewerAgentId":"socrates","dependsOn":[]}';
 b jsonb:='{"itemId":"22222222-2222-4222-8222-222222222222","reviewerAgentId":"socrates","dependsOn":[]}';
 item_version integer; event_count integer;
begin
 if public.save_concerto_milestone_plan(p,0)<>1 then raise exception 'EMPTY_GOAL_FAILED'; end if;
 if (select count(*) from public.observatory_work_item_events)<>0 then raise exception 'EMPTY_GOAL_MUTATES_WORK'; end if;
 p:=jsonb_set(p,'{tasks}',jsonb_build_array(a,b));
 if public.save_concerto_milestone_plan(p,1)<>2 then raise exception 'DECOMPOSITION_FAILED'; end if;
 if (select count(*) from public.observatory_work_items where milestone_ref='M1' and version=2 and state='inbox')<>2 then raise exception 'BINDING_OR_STATE_INVALID'; end if;
 if (select count(*) from public.observatory_work_item_events where event_type='updated' and actor_id=auth.uid() and agent_id is null and data->>'action'='plan_milestone_membership' and data#>>'{before,milestone_ref}' is null and data#>>'{after,milestone_ref}'='M1')<>2 then raise exception 'BINDING_AUDIT_INVALID'; end if;
 -- Idempotent membership edits still revise plan metadata, never Work Item versions.
 perform public.save_concerto_milestone_plan(p,2);
 if (select count(*) from public.observatory_work_item_events)<>2 then raise exception 'UNCHANGED_BINDING_AUDITED'; end if;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks}','[]'),2);raise exception 'STALE_SAVE_ACCEPTED';exception when others then if sqlerrm<>'VERSION_CONFLICT' then raise;end if;end;
 if (select count(*) from public.observatory_work_items where milestone_ref='M1' and version=2)<>2 then raise exception 'STALE_SAVE_PARTIAL_WRITE'; end if;
 -- Existing formal version stage metadata is authoritative for both binding kinds.
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks}',jsonb_build_array(jsonb_set(a,'{itemId}','"33333333-3333-4333-8333-333333333333"'))),3);raise exception 'CROSS_STAGE_OPTIONAL_ACCEPTED';exception when others then if sqlerrm<>'VERSION_MILESTONE_CONFLICT' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks}',jsonb_build_array(jsonb_set(a,'{itemId}','"44444444-4444-4444-8444-444444444444"'))),3);raise exception 'CROSS_PROJECT_ACCEPTED';exception when others then if sqlerrm<>'TASK_PROJECT_MISMATCH' then raise;end if;end;
 perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks}',jsonb_build_array(a)),3);
 if (select milestone_ref is not null or version<>3 or state<>'inbox' from public.observatory_work_items where id='22222222-2222-4222-8222-222222222222') then raise exception 'REMOVAL_NOT_DETACHED'; end if;
 if not exists(select 1 from public.observatory_work_item_events where work_item_id='22222222-2222-4222-8222-222222222222' and data#>>'{before,milestone_ref}'='M1' and data#>>'{after,milestone_ref}' is null) then raise exception 'DETACH_AUDIT_MISSING'; end if;
end $$;
reset role;
-- Active claims reject membership changes and metadata-only saves alike.
insert into public.observatory_work_item_claims(work_item_id,agent_id,idempotency_key,request_fingerprint,lease_expires_at) values('11111111-1111-4111-8111-111111111111','plato','milestone-first-claim',repeat('a',64),now()+interval '5 minutes');
set local role authenticated;
do $$declare p jsonb;begin
 select plan into p from public.concerto_milestone_plans where project_key='shared/demo' and milestone_ref='M1';
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks}','[]'),4);raise exception 'ACTIVE_REMOVAL_ACCEPTED';exception when others then if sqlerrm<>'TASK_ACTIVE' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{title}','"Changed"'),4);raise exception 'ACTIVE_REWRITE_ACCEPTED';exception when others then if sqlerrm<>'TASK_ACTIVE' then raise;end if;end;
 if (select version from public.concerto_milestone_plans where project_key='shared/demo' and milestone_ref='M1')<>4 then raise exception 'ACTIVE_SAVE_PARTIAL_WRITE'; end if;
end $$;
reset role;
delete from public.observatory_work_item_claims where idempotency_key='milestone-first-claim';
update public.observatory_work_items set version_binding_kind='required' where id='33333333-3333-4333-8333-333333333333';
set local role authenticated;
do $$declare p jsonb;begin
 select plan into p from public.concerto_milestone_plans where project_key='shared/demo' and milestone_ref='M1';
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks}','[{"itemId":"33333333-3333-4333-8333-333333333333","reviewerAgentId":"socrates","dependsOn":[]}]'),4);raise exception 'CROSS_STAGE_REQUIRED_ACCEPTED';exception when others then if sqlerrm<>'VERSION_MILESTONE_CONFLICT' then raise;end if;end;
end $$;
reset role;
-- Active state without a claim is equally protected.
update public.observatory_work_items set state='in_progress' where id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
do $$declare p jsonb;begin
 select plan into p from public.concerto_milestone_plans where project_key='shared/demo' and milestone_ref='M1';
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks}','[]'),4);raise exception 'ACTIVE_STATE_REMOVAL_ACCEPTED';exception when others then if sqlerrm<>'TASK_ACTIVE' then raise;end if;end;
end $$;
reset role;
update public.observatory_work_items set state='inbox' where id='11111111-1111-4111-8111-111111111111';
-- A removed old JSON member rebound elsewhere must never be silently detached.
update public.observatory_work_items set milestone_ref='M2' where id='11111111-1111-4111-8111-111111111111';
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claim.role','service_role',true);
set local role service_role;
do $$declare p jsonb:='{"projectKey":"shared/demo","milestoneRef":"M1","title":"Goal first","goal":"Useful outcome","acceptanceCriteria":"Verify outcome","ownerAgentId":"plato","tasks":[]}';begin
 if public.save_concerto_milestone_plan_as_agent('plato',true,p,4)<>5 then raise exception 'AGENT_EMPTY_SAVE_FAILED'; end if;
 begin perform public._save_concerto_milestone_plan(p,5,null,'plato');raise exception 'INTERNAL_EXPOSED';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$begin
 if (select milestone_ref from public.observatory_work_items where id='11111111-1111-4111-8111-111111111111')<>'M2' then raise exception 'OTHER_BINDING_DETACHED'; end if;
 if not exists(select 1 from public.concerto_milestone_plan_events where version=5 and actor is null and actor_agent_id='plato') then raise exception 'AGENT_PLAN_AUDIT_MISSING'; end if;
end $$;
-- Agent binding and detachment use the same Work Item optimistic/audit contract.
set local role service_role;
do $$declare p jsonb:='{"projectKey":"shared/demo","milestoneRef":"M1","title":"Goal first","goal":"Useful outcome","acceptanceCriteria":"Verify outcome","ownerAgentId":"plato","tasks":[]}';begin
 perform public.save_concerto_milestone_plan_as_agent('plato',true,jsonb_set(p,'{tasks}','[{"itemId":"22222222-2222-4222-8222-222222222222","reviewerAgentId":"socrates","dependsOn":[]}]'),5);
 perform public.save_concerto_milestone_plan_as_agent('plato',true,p,6);
end $$;
reset role;
do $$begin
 if (select count(*) from public.observatory_work_item_events where agent_id='plato' and actor_id is null and data->>'action'='plan_milestone_membership')<>2 then raise exception 'AGENT_WORK_AUDIT_INVALID'; end if;
 if (select version<>5 or milestone_ref is not null or state<>'inbox' from public.observatory_work_items where id='22222222-2222-4222-8222-222222222222') then raise exception 'AGENT_BINDING_VERSION_INVALID'; end if;
end $$;
-- Optional versionless intake reuses the existing technical backlog, not a new identity.
insert into public.observatory_project_versions(id,project_key,version_label,title,is_backlog,created_by,updated_by)
values('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','shared/demo','backlog','Backlog',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
set local role service_role;
do $$declare r jsonb; replay jsonb;begin
 r:=public.create_observatory_work_item_as_agent('plato','feature','No delivery version','','shared/demo',null,'optional','milestone-first-intake',repeat('b',64));
 if r#>>'{workItem,project_version_id}'<>'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' or r#>>'{workItem,state}'<>'inbox' or r#>>'{workItem,milestone_ref}' is not null then raise exception 'VERSIONLESS_INTAKE_INVALID'; end if;
 replay:=public.create_observatory_work_item_as_agent('plato','feature','No delivery version','','shared/demo',null,'optional','milestone-first-intake',repeat('b',64));
 if replay is distinct from r then raise exception 'VERSIONLESS_REPLAY_INVALID'; end if;
 begin perform public.create_observatory_work_item_as_agent('plato','feature','Required delivery','','shared/demo',null,'required','milestone-first-required',repeat('c',64));raise exception 'REQUIRED_WITHOUT_VERSION_ACCEPTED';exception when others then if sqlerrm<>'OBSERVATORY_PROJECT_VERSION_REQUIRED' then raise;end if;end;
 begin perform public.create_observatory_work_item_as_agent('plato','feature','No backlog','','shared/other',null,'optional','milestone-first-no-backlog',repeat('d',64));raise exception 'MISSING_BACKLOG_ACCEPTED';exception when others then if sqlerrm<>'OBSERVATORY_PROJECT_BACKLOG_REQUIRED' then raise;end if;end;
end $$;
reset role;
do $$begin
 if (select count(*) from public.observatory_agent_work_item_operations where idempotency_key='milestone-first-intake')<>1 then raise exception 'DUPLICATE_INTAKE_OPERATION'; end if;
 if (select count(*) from public.observatory_project_versions where project_key='shared/other')<>1 then raise exception 'IMPLICIT_BACKLOG_CREATED'; end if;
end $$;
-- Phase acceptance requires explicit evidence and completed Work Items.
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
select set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;
do $$declare p jsonb:='{"projectKey":"shared/demo","milestoneRef":"M1","title":"Accepted stage","goal":"Useful outcome","acceptanceCriteria":"Verify outcome","ownerAgentId":"plato","status":"done","acceptanceEvidenceRef":"docs/acceptance/M1.md","tasks":[]}';begin
 begin perform public.save_concerto_milestone_plan(p,7);raise exception 'EMPTY_PHASE_ACCEPTED';exception when others then if sqlerrm<>'MILESTONE_TASKS_INCOMPLETE' then raise;end if;end;
 p:=jsonb_set(p,'{tasks}','[{"itemId":"22222222-2222-4222-8222-222222222222","reviewerAgentId":"socrates","dependsOn":[]}]');
 begin perform public.save_concerto_milestone_plan(p-'acceptanceEvidenceRef',7);raise exception 'NO_EVIDENCE_PHASE_ACCEPTED';exception when others then if sqlerrm<>'MILESTONE_ACCEPTANCE_REQUIRED' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(p,7);raise exception 'INCOMPLETE_PHASE_ACCEPTED';exception when others then if sqlerrm<>'MILESTONE_TASKS_INCOMPLETE' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{status}','"invalid"'),7);raise exception 'INVALID_STATUS_ACCEPTED';exception when others then if sqlerrm<>'INVALID_PLAN' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{acceptanceEvidenceRef}','" "'),7);raise exception 'BLANK_EVIDENCE_ACCEPTED';exception when others then if sqlerrm<>'INVALID_PLAN' then raise;end if;end;
end $$;
reset role;
update public.observatory_work_items set state='review' where id='22222222-2222-4222-8222-222222222222';
set local role authenticated;
do $$declare p jsonb:='{"projectKey":"shared/demo","milestoneRef":"M1","title":"Accepted stage","goal":"Useful outcome","acceptanceCriteria":"Verify outcome","ownerAgentId":"plato","status":"done","acceptanceEvidenceRef":"docs/acceptance/M1.md","tasks":[{"itemId":"22222222-2222-4222-8222-222222222222","reviewerAgentId":"socrates","dependsOn":[]}]}';begin
 begin perform public.save_concerto_milestone_plan(p,7);raise exception 'REVIEW_PHASE_ACCEPTED';exception when others then if sqlerrm<>'TASK_ACTIVE' then raise;end if;end;
end $$;
reset role;
update public.observatory_work_items set state='done' where id='22222222-2222-4222-8222-222222222222';
set local role authenticated;
do $$declare p jsonb:='{"projectKey":"shared/demo","milestoneRef":"M1","title":"Accepted stage","goal":"Useful outcome","acceptanceCriteria":"Verify outcome","ownerAgentId":"plato","status":"review","acceptanceEvidenceRef":"docs/acceptance/M1.md","tasks":[{"itemId":"22222222-2222-4222-8222-222222222222","reviewerAgentId":"socrates","dependsOn":[]}]}';begin
 perform public.save_concerto_milestone_plan(p,7);
 if (select plan->>'status' from public.concerto_milestone_plans where project_key='shared/demo' and milestone_ref='M1')<>'review' then raise exception 'TASK_COMPLETION_AUTO_ACCEPTED_STAGE'; end if;
 if public.save_concerto_milestone_plan(jsonb_set(p,'{status}','"done"'),8)<>9 then raise exception 'EXPLICIT_ACCEPTANCE_FAILED'; end if;
 if (select plan->>'acceptanceEvidenceRef' from public.concerto_milestone_plans where project_key='shared/demo' and milestone_ref='M1')<>'docs/acceptance/M1.md' then raise exception 'ACCEPTANCE_EVIDENCE_MISSING'; end if;
end $$;
reset role;
-- New opt-in snapshot preserves bind_execution's exact original revision proof.
select set_config('request.jwt.claim.role','service_role',true);
set local role service_role;
do $$declare base jsonb; snap jsonb;begin
 base:=public.read_observatory_project_work_snapshot('shared/demo');
 snap:=public.read_concerto_milestone_work_snapshot('shared/demo');
 if snap->>'schema_version'<>'concerto-milestone-work-snapshot-v1' or base->>'schema_version'<>'concerto-project-work-snapshot-v1' then raise exception 'SNAPSHOT_SCHEMA_MUTATED'; end if;
 if snap->>'snapshot_revision' is distinct from base->>'snapshot_revision' then raise exception 'BIND_EXECUTION_PROOF_BROKEN'; end if;
 if (snap-'items'-'schema_version') is distinct from (base-'items'-'schema_version') then raise exception 'SNAPSHOT_METADATA_MUTATED'; end if;
 if exists(select 1 from jsonb_array_elements(base->'items') i where i ? 'milestone_ref') then raise exception 'LEGACY_SCHEMA_CHANGED'; end if;
 if jsonb_array_length(snap->'items')<>4 then raise exception 'SNAPSHOT_SCOPE_INVALID'; end if;
 if not exists(select 1 from jsonb_array_elements(snap->'items') i where i->>'id'='11111111-1111-4111-8111-111111111111' and i->>'milestone_ref'='M2') then raise exception 'CANONICAL_MEMBERSHIP_NOT_READ'; end if;
 if not exists(select 1 from jsonb_array_elements(snap->'items') i where i->>'id'='22222222-2222-4222-8222-222222222222' and i->>'milestone_ref'='M1') then raise exception 'PLAN_MEMBERSHIP_MISSING'; end if;
 if not exists(select 1 from jsonb_array_elements(snap->'items') i where i->>'project_version_id'='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' and i ? 'milestone_ref' and i->>'milestone_ref' is null) then raise exception 'VERSIONLESS_NULL_MEMBERSHIP_MISSING'; end if;
 if public.read_concerto_milestone_work_snapshot(null) is not null or public.read_concerto_milestone_work_snapshot('bad key') is not null then raise exception 'INVALID_SNAPSHOT_SCOPE_ACCEPTED'; end if;
 if jsonb_array_length(public.read_concerto_milestone_work_snapshot('shared/absent')->'items')<>0 then raise exception 'EMPTY_SNAPSHOT_SCOPE_INVALID'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;
do $$begin
 begin perform public.read_concerto_milestone_work_snapshot('shared/demo');raise exception 'SNAPSHOT_RPC_PUBLIC';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$begin
 if has_function_privilege('anon','public.read_concerto_milestone_work_snapshot(text)','execute') or has_function_privilege('authenticated','public.read_concerto_milestone_work_snapshot(text)','execute') then raise exception 'SNAPSHOT_RPC_GRANTS_INVALID'; end if;
 if not has_function_privilege('service_role','public.read_concerto_milestone_work_snapshot(text)','execute') then raise exception 'SNAPSHOT_RPC_SERVICE_GRANT_MISSING'; end if;
 if public.read_concerto_milestone_work_snapshot('shared/demo') is not null then raise exception 'SNAPSHOT_RUNTIME_ROLE_UNCHECKED'; end if;
end $$;
rollback;
