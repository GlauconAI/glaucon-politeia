import {readFile} from 'node:fs/promises';
import postgres,{type TransactionSql} from 'postgres';
import {assertProductionSupabaseTarget} from './deploy-project-version-contract-v1.ts';
const command=process.argv[2]??'check';
if(process.argv.length>3||!['check','apply','status'].includes(command))throw new Error('Usage: deploy-concerto-agent-planning.ts [check|apply|status]');
const version='20261202000200';
const env:Record<string,string>={};
for(const line of (await readFile(process.env.GLAUCON_POLITEIA_ENV_FILE??'.env.local','utf8')).split('\n')){const m=line.match(/^([A-Z_]+)=(.*)$/u);if(m)env[m[1]]=m[2].replace(/^['"]|['"]$/gu,'');}
let target;try{target=assertProductionSupabaseTarget(env);}catch{console.error('CONCERTO_AGENT_PLANNING_TARGET_INVALID');process.exit(1);}
const sql=postgres(target.databaseUrl,{ssl:'require',max:1,connect_timeout:15,idle_timeout:5,onnotice:()=>{}});
async function verify(tx:TransactionSql){
 const definitions=await tx`select prosecdef,proconfig from pg_proc where oid in ('public.save_concerto_milestone_plan(jsonb,integer)'::regprocedure,'public._save_concerto_milestone_plan(jsonb,integer,uuid,text)'::regprocedure,'public.save_concerto_milestone_plan_as_agent(text,boolean,jsonb,integer)'::regprocedure,'public.read_concerto_milestone_plans_as_agent(text)'::regprocedure)`;
 if(definitions.length!==4||definitions.some(r=>!r.prosecdef||!r.proconfig?.includes('search_path=public, pg_temp')))throw new Error('RPC_CONFIG_INVALID');
 const tables=await tx`select relrowsecurity from pg_class where oid in ('public.concerto_milestone_plans'::regclass,'public.concerto_milestone_plan_events'::regclass)`;
 if(tables.length!==2||tables.some(r=>!r.relrowsecurity))throw new Error('RLS_INVALID');
 const policies=await tx`select roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename in ('concerto_milestone_plans','concerto_milestone_plan_events')`;
 if(policies.length!==2||policies.some(p=>p.cmd!=='SELECT'||p.roles.length!==1||p.roles[0]!=='authenticated'||p.with_check!==null||!/^(?:public\.)?is_current_user_admin\(\)$/u.test(p.qual)))throw new Error('RLS_POLICY_INVALID');
 for(const signature of ['public.save_concerto_milestone_plan_as_agent(text,boolean,jsonb,integer)','public.read_concerto_milestone_plans_as_agent(text)']){
  for(const role of ['anon','authenticated','service_role']){const [r]=await tx`select has_function_privilege(${role},${signature},'EXECUTE') allowed`;if(r.allowed!==(role==='service_role'))throw new Error('RPC_GRANTS_INVALID');}
 }
 for(const role of ['anon','authenticated','service_role']){const [r]=await tx`select has_function_privilege(${role},'public._save_concerto_milestone_plan(jsonb,integer,uuid,text)','EXECUTE') allowed`;if(r.allowed)throw new Error('INTERNAL_EXPOSED');}
 const rows=await tx`select conname,convalidated from pg_constraint where conrelid in ('public.concerto_milestone_plans'::regclass,'public.concerto_milestone_plan_events'::regclass) and conname in ('concerto_plan_actor_exactly_one','concerto_plan_event_actor_exactly_one')`;
 if(rows.length!==2||rows.some(r=>!r.convalidated))throw new Error('ACTOR_CONSTRAINT_INVALID');
 for(const role of ['anon','authenticated','service_role'])for(const table of ['concerto_milestone_plans','concerto_milestone_plan_events'])for(const privilege of ['INSERT','UPDATE','DELETE']){const [r]=await tx`select has_table_privilege(${role},${'public.'+table},${privilege}) allowed`;if(r.allowed)throw new Error('DIRECT_WRITE_EXPOSED');}
}
const rollback=new Error('EXPECTED_ROLLBACK');
try{
 const applied=await sql.begin('read only',async tx=>await tx`select version from supabase_migrations.schema_migrations where version=${version}`);
 if(applied.length){await sql.begin('read only',verify);console.log(JSON.stringify({applied:true,verified:true}));}
 else if(command==='status')console.log(JSON.stringify({applied:false}));
 else{
  const source=await readFile('supabase/migrations/20261202000200_concerto_agent_milestone_planning.sql','utf8');
  try{await sql.begin(async tx=>{
   await tx`set local lock_timeout='3s'`;await tx`set local statement_timeout='30s'`;
   const base=await tx`select version from supabase_migrations.schema_migrations where version='20261202000100'`;
   if(!base.length){
    if(command!=='check')throw new Error('BASE_PLANNING_MIGRATION_REQUIRED');
    await tx.unsafe(await readFile('supabase/migrations/20261202000100_concerto_milestone_planning.sql','utf8'));
   }
   await tx.unsafe(source);await verify(tx);
   await tx`insert into supabase_migrations.schema_migrations(version,name,statements) values(${version},'concerto_agent_milestone_planning',${tx.array([source])})`;
   if(command==='check'){
    const [collision]=await tx`select exists(select 1 from auth.users where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') or exists(select 1 from public.observatory_work_items where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222')) or exists(select 1 from public.concerto_milestone_plans) collision`;
    if(collision.collision)throw new Error('PROBE_FIXTURE_COLLISION');
    const fixture=(path:string)=>readFile(path,'utf8').then(s=>s.replace(/^\\set.*$/gmu,'').replace(/^begin;$/gmu,'').replace(/^rollback;$/gmu,''));
    await tx.unsafe(await fixture('tests/sql/concerto-planning.sql'));
    await tx.unsafe(await fixture('tests/sql/concerto-agent-planning.sql'));
    throw rollback;
   }
  });}catch(e){if(e!==rollback)throw e;}
  console.log(JSON.stringify({command,applied:command==='apply',verified:true}));
 }
}catch{console.error('CONCERTO_AGENT_PLANNING_DEPLOY_FAILED (details withheld)');process.exitCode=1;}finally{await sql.end({timeout:5});}
