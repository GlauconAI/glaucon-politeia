\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claim.role','service_role',true);
insert into auth.users(id) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.profiles(user_id,username,display_name,is_admin) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','planning-test','Planning test',true);
insert into public.observatory_project_versions(id,project_key,version_label,title,created_by,updated_by) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','shared/demo','test','Test','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.observatory_work_items(id,type,title,idempotency_key,created_by,assigned_agent_id,plan_revision,stage_id,work_package_id,project_key,project_ref,project_version_id) values
('11111111-1111-4111-8111-111111111111','feature','A','planning-a','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','plato',1,'stage-test','package-test','shared/demo','shared/demo','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
('22222222-2222-4222-8222-222222222222','feature','B','planning-b','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','plato',1,'stage-test','package-test','shared/demo','shared/demo','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
update public.observatory_work_items set project_key=null,plan_revision=null,stage_id=null,work_package_id=null where id='22222222-2222-4222-8222-222222222222';
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
select set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;
select public.save_concerto_milestone_plan('{"projectKey":"shared/demo","milestoneRef":"M1","title":"Test","goal":"Goal","acceptanceCriteria":"Verify","ownerAgentId":"plato","tasks":[{"itemId":"11111111-1111-4111-8111-111111111111","reviewerAgentId":"socrates","dependsOn":[]},{"itemId":"22222222-2222-4222-8222-222222222222","reviewerAgentId":"socrates","dependsOn":["11111111-1111-4111-8111-111111111111"]}]}',0);
do $$declare p jsonb;begin
 select plan into p from public.concerto_milestone_plans where milestone_ref='M1';
 if not found then raise exception 'SAVE_FAILED';end if;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks,0,itemId}','"AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"'),1);raise exception 'NONCANONICAL_UUID_ACCEPTED';exception when others then if sqlerrm<>'INVALID_TASK' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks,1,dependsOn}','["AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"]'),1);raise exception 'NONCANONICAL_DEPENDENCY_ACCEPTED';exception when others then if sqlerrm<>'INVALID_DEPENDENCY' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks,0,dependsOn}','[null]'),1); raise exception 'NULL_DEPENDENCY_NOT_CHECKED';exception when others then if sqlerrm<>'INVALID_DEPENDENCY' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(p,null); raise exception 'NULL_VERSION_NOT_CHECKED';exception when others then if sqlerrm<>'VERSION_CONFLICT' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(p,0); raise exception 'VERSION_NOT_CHECKED';exception when others then if sqlerrm<>'VERSION_CONFLICT' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks,0,dependsOn}','["22222222-2222-4222-8222-222222222222"]'),1);raise exception 'CYCLE_NOT_CHECKED';exception when others then if sqlerrm<>'DEPENDENCY_CYCLE' then raise;end if;end;
 begin perform public.save_concerto_milestone_plan(jsonb_set(p,'{tasks,0,reviewerAgentId}','"plato"'),1);raise exception 'REVIEWER_NOT_CHECKED';exception when others then if sqlerrm<>'INVALID_REVIEWER' then raise;end if;end;
 if (select count(*) from public.concerto_milestone_plan_events)<>1 then raise exception 'AUDIT_MISMATCH';end if;
end $$;
reset role;
insert into public.observatory_work_item_claims(work_item_id,agent_id,idempotency_key,request_fingerprint,lease_expires_at) values('11111111-1111-4111-8111-111111111111','plato','planning-claim',repeat('a',64),now()+interval '5 minutes');
set local role authenticated;
do $$declare p jsonb;begin
 select plan into p from public.concerto_milestone_plans where milestone_ref='M1';
 p:=jsonb_set(p,'{tasks}',jsonb_build_array(jsonb_set(p->'tasks'->1,'{dependsOn}','[]')));
 begin perform public.save_concerto_milestone_plan(p,1);raise exception 'ACTIVE_REMOVAL_NOT_CHECKED';exception when others then if sqlerrm<>'TASK_ACTIVE' then raise;end if;end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role authenticated;
do $$ begin
 if (select count(*) from public.concerto_milestone_plans)<>0 then raise exception 'RLS_FAILED';end if;
 begin perform public.save_concerto_milestone_plan('{}',0);raise exception 'AUTH_NOT_CHECKED';exception when others then if sqlerrm<>'FORBIDDEN' then raise;end if;end;
end $$;
rollback;
