begin;
-- Service derives both identity and owner scope from authentication and Registry.
create function public.list_visible_work_items_for_agent_api(
  p_agent_id text, p_owner_refs text[], p_state text, p_project_ref text, p_limit integer
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  if p_agent_id is null or p_agent_id !~ '^[a-z][a-z0-9-]{0,79}$'
     or p_limit is null or p_limit not between 1 and 100
     or p_owner_refs is null then
    raise exception 'Invalid list scope' using errcode = '22023';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(v)
      order by v.updated_at desc, v.id), '[]'::jsonb)
    from (
      select id, type, title, description, state, priority, owner_id, assigned_agent_id,
             acceptance_criteria, project_ref, milestone_ref, due_on, project_key,
             project_version_id, version_binding_kind, plan_revision, stage_id,
             work_package_id, idempotency_key, version, created_at, updated_at
      from public.observatory_work_items
      where (assigned_agent_id = p_agent_id
             or coalesce(project_key, project_ref) = any(p_owner_refs))
        and (p_state is null or state = p_state)
        and (p_project_ref is null or coalesce(project_key, project_ref) = p_project_ref)
      order by updated_at desc, id
      limit p_limit
    ) v
  );
end;
$$;
revoke all on function public.list_visible_work_items_for_agent_api(text,text[],text,text,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.list_visible_work_items_for_agent_api(text,text[],text,text,integer)
  to service_role;
commit;
