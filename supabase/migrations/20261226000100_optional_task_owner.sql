-- Change only the Ready predicate. Preserve assignment fixes, ACLs and wrappers.
do $gate$
declare r record; actual text;
begin
  for r in select * from (values
    ('public._execute_observatory_agent_work_item_command_legacy(text,boolean,text,uuid,integer,text,jsonb,text,text)'::regprocedure,
     'bf7ce263ed6992419fdf8974d00ee60cb6f1db0f75d12a5d46c1e0853e4a94de',
     '0a7a52cca52f4663910eec9173e131cc1e5b328496956c8a546f007f9b4c75bf',
     '      or current_item.priority is null
      or current_item.owner_id is null', '      or current_item.priority is null'),
    ('public.transition_observatory_work_item(uuid,integer,text)'::regprocedure,
     '7bc2a9a8e9d99a331f8bae7fb01928b298a21ff73389d8113fa0326755a84b32',
     '6106e16d844d81f3a759b43e1149a2f40e5ff8a0aa6f35c0c37f8ef813f24243',
     '    or current_item.priority is null
    or current_item.owner_id is null', '    or current_item.priority is null')
  ) as edits(fn, prior, wanted, needle, replacement) loop
    select encode(sha256(convert_to(prosrc,'UTF8')),'hex') into strict actual
      from pg_proc where oid=r.fn;
    if actual=r.wanted then continue; end if;
    if actual<>r.prior then raise exception 'Unexpected baseline: %',r.fn; end if;
    execute replace(pg_get_functiondef(r.fn),r.needle,r.replacement);
    if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=r.fn)
       is distinct from r.wanted then raise exception 'Unexpected result: %',r.fn; end if;
  end loop;
end
$gate$;
