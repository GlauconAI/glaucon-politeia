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
   if(!base.length)throw new Error('BASE_PLANNING_MIGRATION_REQUIRED');
   await tx.unsafe(source);await verify(tx);
   await tx`insert into supabase_migrations.schema_migrations(version,name,statements) values(${version},'concerto_agent_milestone_planning',${tx.array([source])})`;
   if(command==='check')throw rollback;
  });}catch(e){if(e!==rollback)throw e;}
  console.log(JSON.stringify({command,applied:command==='apply',verified:true}));
 }
}catch{console.error('CONCERTO_AGENT_PLANNING_DEPLOY_FAILED (details withheld)');process.exitCode=1;}finally{await sql.end({timeout:5});}
