import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import postgres,{type TransactionSql} from 'postgres';
import {assertProductionSupabaseTarget,parseDeploymentCommand} from './deploy-project-version-contract-v1.ts';
import {MilestonePlanSchema} from '../../lib/observatory/concerto-planning.ts';
const version='20261203000100';
const command=parseDeploymentCommand(process.argv.slice(2));
const env:Record<string,string>={};
for(const line of (await readFile(process.env.GLAUCON_POLITEIA_ENV_FILE??'.env.local','utf8')).split('\n')){const m=line.match(/^([A-Z_]+)=(.*)$/u);if(m)env[m[1]]=m[2].replace(/^['"]|['"]$/gu,'');}
let target;try{target=assertProductionSupabaseTarget(env);}catch{console.error('MILESTONE_FIRST_TARGET_INVALID');process.exit(1);}
const sql=postgres(target.databaseUrl,{ssl:'require',max:1,connect_timeout:15,idle_timeout:5,onnotice:()=>{}});
async function verify(tx:TransactionSql){
 const defs=await tx`select prosecdef,proconfig from pg_proc where oid in ('public._save_concerto_milestone_plan(jsonb,integer,uuid,text)'::regprocedure,'public.create_observatory_work_item_as_agent(text,text,text,text,text,uuid,text,text,text)'::regprocedure,'public.read_concerto_milestone_work_snapshot(text)'::regprocedure)`;
 if(defs.length!==3||defs.some(d=>!d.prosecdef||!d.proconfig?.some((c:string)=>c.startsWith('search_path='))))throw new Error('FUNCTION_CONFIG_INVALID');
 for(const role of ['anon','authenticated','service_role']){
  const [internal]=await tx`select has_function_privilege(${role},'public._save_concerto_milestone_plan(jsonb,integer,uuid,text)','EXECUTE') allowed`;
  const [create]=await tx`select has_function_privilege(${role},'public.create_observatory_work_item_as_agent(text,text,text,text,text,uuid,text,text,text)','EXECUTE') allowed`;
  const [snapshot]=await tx`select has_function_privilege(${role},'public.read_concerto_milestone_work_snapshot(text)','EXECUTE') allowed`;
  if(internal.allowed||create.allowed!==(role==='service_role')||snapshot.allowed!==(role==='service_role'))throw new Error('FUNCTION_ACL_INVALID');
 }
 const rows=await tx`select plan from public.concerto_milestone_plans`;
 for(const row of rows)MilestonePlanSchema.parse(row.plan);
 const tables=await tx`select relrowsecurity from pg_class where oid in ('public.concerto_milestone_plans'::regclass,'public.concerto_milestone_plan_events'::regclass)`;
 if(tables.length!==2||tables.some(t=>!t.relrowsecurity))throw new Error('RLS_INVALID');
}
async function digest(){const [r]=await sql`select md5(coalesce((select string_agg(to_jsonb(i)::text,'' order by id) from public.observatory_work_items i),'')) items,md5(coalesce((select string_agg(to_jsonb(p)::text,'' order by project_key,milestone_ref) from public.concerto_milestone_plans p),'')) plans,(select count(*)::int from public.observatory_work_item_events) events,(select count(*)::int from public.concerto_milestone_plan_events) plan_events`;return JSON.stringify(r);}
const rollback=new Error('EXPECTED_ROLLBACK');
try{
 const before=await digest();
 const plans=await sql.begin('read only',async tx=>{const rows=await tx`select plan from public.concerto_milestone_plans`;for(const row of rows)MilestonePlanSchema.parse(row.plan);return rows.length;});
 const history=await sql`select version from supabase_migrations.schema_migrations where version=${version}`;
 const source=await readFile(resolve('supabase/migrations/'+version+'_concerto_milestone_first.sql'),'utf8');
 const body=source.replace(/^\s*begin;\s*/iu,'').replace(/\s*commit;\s*$/iu,'');
 if(history.length){await sql.begin('read only',verify);console.log(JSON.stringify({applied:true,verified:true,existingPlans:plans}));}
 else if(command==='status')console.log(JSON.stringify({applied:false,existingPlans:plans}));
 else{
  try{await sql.begin(async tx=>{
   await tx`set local lock_timeout='3s'`;await tx`set local statement_timeout='30s'`;
   const base=await tx`select version from supabase_migrations.schema_migrations where version='20261202000200'`;
   if(base.length!==1)throw new Error('BASE_PLANNING_REQUIRED');
   await tx.unsafe(body);await verify(tx);
   await tx`insert into supabase_migrations.schema_migrations(version,name,statements) values(${version},'concerto_milestone_first',${tx.array([source])})`;
   if(command==='check'){
    const [collision]=await tx`select exists(select 1 from auth.users where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') or exists(select 1 from public.observatory_project_versions where project_key in ('shared/demo','shared/other')) collision`;
    if(collision.collision)throw new Error('PROBE_COLLISION');
    let fixture=(await readFile('tests/sql/concerto-milestone-first.sql','utf8')).replace(/^\\set.*$/gmu,'').replace(/^begin;$/gmu,'').replace(/^rollback;$/gmu,'');
    // Isolate fixture assertions from unrelated production rows, without deleting data.
    const ids="'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444'";
    fixture=fixture.replaceAll('from public.observatory_work_item_events',`from (select * from public.observatory_work_item_events where work_item_id in (${ids})) as scoped_events`);
    fixture=fixture.replaceAll('from public.observatory_work_items',`from (select * from public.observatory_work_items where id in (${ids})) as scoped_items`);
    await tx.unsafe(fixture);throw rollback;
   }
  });}catch(e){if(e!==rollback)throw e;}
  if(command==='check'&&before!==await digest())throw new Error('PROTECTED_ROWS_CHANGED');
  if(command==='apply')await sql`notify pgrst,'reload schema'`;
  console.log(JSON.stringify({command,applied:command==='apply',verified:true,existingPlans:plans,rollbackVerified:command==='check'}));
 }
}catch(error){console.error(JSON.stringify({error:'MILESTONE_FIRST_DEPLOY_FAILED',reason:error instanceof Error&&/^[A-Z_]+$/u.test(error.message)?error.message:'DETAILS_WITHHELD'}));process.exitCode=1;}finally{await sql.end({timeout:5});}
