-- 3810: disambiguate assignment; retain wrapper, grants, checks and audit.
do $fix$
declare
  target regprocedure := 'public._execute_observatory_agent_work_item_command_legacy(text, boolean, text, uuid, integer, text, jsonb, text, text)'::regprocedure;
  boundary regprocedure := 'public.execute_observatory_agent_work_item_command(text, boolean, text, uuid, integer, text, jsonb, text, text)'::regprocedure;
  prior pg_catalog.pg_proc%rowtype;
  current_hash text;
  ddl text;
begin
  perform pg_catalog.set_config('lock_timeout','3s',true);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('concerto:assign:3810',0));
  select * into strict prior from pg_catalog.pg_proc where oid=target;
  if not prior.prosecdef or prior.proconfig is distinct from array['search_path=pg_catalog']
     or pg_catalog.has_function_privilege('service_role',target,'EXECUTE')
     or (select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(prosrc,'UTF8')),'hex')
         from pg_catalog.pg_proc where oid=boundary) is distinct from '9f0b77a4f6bc4376fc5cc1e738efe9e12bc91c7374f01072b24f6463cee805c2'
  then raise exception '3810: unexpected command boundary'; end if;
  current_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(prior.prosrc,'UTF8')),'hex');
  if current_hash='bf7ce263ed6992419fdf8974d00ee60cb6f1db0f75d12a5d46c1e0853e4a94de' then return; end if;
  if current_hash<>'c4eaf8a43dbedc85f01f69f13b0c5e555ccb4fbc8106fae95ad6a63dc1103794' then raise exception '3810: unexpected legacy body'; end if;
  ddl := pg_catalog.pg_get_functiondef(target);
  ddl := replace(ddl, 'assigned_agent_id text;', 'v_assigned_agent_id text;');
  ddl := replace(ddl, 'assigned_agent_id :=', 'v_assigned_agent_id :=');
  ddl := replace(ddl, 'assigned_agent_id = ''shared''', 'v_assigned_agent_id = ''shared''');
  ddl := replace(ddl, 'assigned_agent_id !~', 'v_assigned_agent_id !~');
  ddl := replace(ddl, 'set assigned_agent_id = assigned_agent_id,', 'set assigned_agent_id = v_assigned_agent_id,');
  execute ddl;
  if not exists (select 1 from pg_catalog.pg_proc where oid=target and proowner=prior.proowner
      and proacl is not distinct from prior.proacl and proconfig is not distinct from prior.proconfig
      and prosecdef=prior.prosecdef and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(prosrc,'UTF8')),'hex')='bf7ce263ed6992419fdf8974d00ee60cb6f1db0f75d12a5d46c1e0853e4a94de')
  then raise exception '3810: postcondition failed'; end if;
end
$fix$;
