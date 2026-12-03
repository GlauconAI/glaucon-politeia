-- Read-only pre-deployment audit. Run with an authorized DB reader; no writes.
-- Zero conflicts is required before 20261203000100. Nonzero requires explicit
-- owner repair using existing Work Item update, or a staged compatibility release.
-- The old JSON-only planning save cannot repair NULL Work Item milestone_ref.
 with membership as (
  select p.project_key,p.milestone_ref,t->>'itemId' item_id,
    count(*) over(partition by t->>'itemId') memberships
  from public.concerto_milestone_plans p
  cross join lateral jsonb_array_elements(p.plan->'tasks') t
 ), checked as (
  select m.*,case
   when i.id is null then 'missing_work_item'
   when memberships>1 then 'duplicate_membership'
   when coalesce(i.project_key,i.project_ref) is distinct from m.project_key
     or v.project_key is distinct from m.project_key then 'project_conflict'
   when i.milestone_ref is distinct from m.milestone_ref then 'membership_binding_conflict'
   when not v.is_backlog and v.milestone_ref is not null
     and v.milestone_ref<>m.milestone_ref then 'version_milestone_conflict'
   end reason
  from membership m left join public.observatory_work_items i on i.id::text=m.item_id
  left join public.observatory_project_versions v on v.id=i.project_version_id
 ) select count(*) as conflict_count, coalesce(jsonb_agg(jsonb_build_object('projectKey',project_key,'milestoneRef',milestone_ref,
   'itemId',item_id,'reason',reason) order by project_key,milestone_ref,item_id),'[]'::jsonb) as conflicts
 from checked where reason is not null;
