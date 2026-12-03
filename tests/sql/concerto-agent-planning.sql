-- Run after base planning fixtures, in the same rollback-only transaction.
reset role;
delete from public.observatory_work_item_claims where idempotency_key='planning-claim';
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$declare p jsonb; v integer;begin
 select value->'plan' into p from jsonb_array_elements(public.read_concerto_milestone_plans_as_agent('shared/demo')) where value->'plan'->>'milestoneRef'='M1';
 if p is null then raise exception 'AGENT_READ_FAILED';end if;
 begin perform public.save_concerto_milestone_plan_as_agent('main',false,p,1);raise exception 'OWNER_NOT_CHECKED';exception when others then if sqlerrm<>'FORBIDDEN' then raise;end if;end;
 v:=public.save_concerto_milestone_plan_as_agent('main',true,p,1);
 if v<>2 then raise exception 'AGENT_SAVE_FAILED';end if;
 begin perform public.save_concerto_milestone_plan_as_agent('main',true,p,1);raise exception 'VERSION_NOT_CHECKED';exception when others then if sqlerrm<>'VERSION_CONFLICT' then raise;end if;end;
 begin perform public._save_concerto_milestone_plan(p,2,null,'main');raise exception 'INTERNAL_EXPOSED';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$begin
 if (select updated_by_agent_id from public.concerto_milestone_plans where milestone_ref='M1')<>'main' then raise exception 'ACTOR_MISSING';end if;
 if (select updated_by from public.concerto_milestone_plans where milestone_ref='M1') is not null then raise exception 'AGENT_IMPERSONATES_USER';end if;
 if (select count(*) from public.concerto_milestone_plan_events where actor_agent_id='main' and actor is null)<>1 then raise exception 'AGENT_AUDIT_INVALID';end if;
end $$;
select set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;
do $$begin
 begin perform public.save_concerto_milestone_plan_as_agent('main',true,'{}',0);raise exception 'AGENT_RPC_EXPOSED';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
