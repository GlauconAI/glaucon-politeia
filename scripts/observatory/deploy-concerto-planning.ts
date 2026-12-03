import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import postgres, {type TransactionSql} from 'postgres';
import { assertProductionSupabaseTarget } from './deploy-project-version-contract-v1.ts';
const version='20261202000100';
const command=process.argv[2]??'check';
if(process.argv.length>3 || !['check','apply','status'].includes(command))throw new Error('Usage: deploy-concerto-planning.ts [check|apply|status]');
const env:Record<string,string>={};
for(const line of (await readFile(process.env.GLAUCON_POLITEIA_ENV_FILE??'.env.local','utf8')).split('\n')){const m=line.match(/^([A-Z_]+)=(.*)$/u);if(m)env[m[1]]=m[2].replace(/^['"]|['"]$/gu,'');}
let target;
try{target=assertProductionSupabaseTarget(env);}catch{console.error('CONCERTO_PLANNING_TARGET_INVALID');process.exit(1);}
const sql=postgres(target.databaseUrl,{ssl:'require',max:1,connect_timeout:15,idle_timeout:5,onnotice:()=>undefined});
const source=await readFile(resolve('supabase/migrations/20261202000100_concerto_milestone_planning.sql'),'utf8');
async function verify(tx:TransactionSql){
 const tables=await tx`select relname,relrowsecurity from pg_class where oid in ('public.concerto_milestone_plans'::regclass,'public.concerto_milestone_plan_events'::regclass)`;
 if(tables.length!==2||tables.some(t=>!t.relrowsecurity))throw new Error('RLS_INVALID');
 for(const role of ['anon','authenticated','service_role'])for(const table of ['concerto_milestone_plans','concerto_milestone_plan_events'])for(const privilege of ['SELECT','INSERT','UPDATE','DELETE']){
  const [r]=await tx`select has_table_privilege(${role},${'public.'+table},${privilege}) allowed`;
  if(r.allowed!==(role==='authenticated'&&privilege==='SELECT'))throw new Error('TABLE_GRANTS_INVALID');
 }
 for(const role of ['anon','authenticated','service_role']){const [r]=await tx`select has_function_privilege(${role},'public.save_concerto_milestone_plan(jsonb,integer)','EXECUTE') allowed`;if(r.allowed!==(role==='authenticated'))throw new Error('RPC_GRANTS_INVALID');}
 const policies=await tx`select tablename,roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename in ('concerto_milestone_plans','concerto_milestone_plan_events')`;
 if(policies.length!==2 || policies.some(p=>p.cmd!=='SELECT'||p.roles.length!==1||p.roles[0]!=='authenticated'||p.with_check!==null||! /^(?:public\.)?is_current_user_admin\(\)$/u.test(p.qual)))throw new Error('RLS_POLICY_INVALID');
 const [r]=await tx`select prosecdef,proconfig from pg_proc where oid='public.save_concerto_milestone_plan(jsonb,integer)'::regprocedure`;
 if(!r.prosecdef||!r.proconfig?.includes('search_path=public, pg_temp'))throw new Error('RPC_CONFIG_INVALID');
 return {rls:true,grants:true,securityDefiner:true};
}
async function protectedState(){
 return await sql`select 'items' name,count(*)::text n,max(updated_at)::text stamp from public.observatory_work_items
 union all select 'profiles',count(*)::text,max(updated_at)::text from public.profiles
 union all select 'versions',count(*)::text,max(updated_at)::text from public.observatory_project_versions
 union all select 'claims',count(*)::text,max(updated_at)::text from public.observatory_work_item_claims
 union all select 'events',count(*)::text,max(created_at)::text from public.observatory_work_item_events
 order by name`;
}
const rollback=new Error('EXPECTED_ROLLBACK');
try{
 const applied=await sql.begin('read only',async tx=>await tx`select name from supabase_migrations.schema_migrations where version=${version}`);
 if(applied.length){const verified=await sql.begin('read only',verify);console.log(JSON.stringify({applied:true,verified}));}
 else if(command==='status')console.log(JSON.stringify({applied:false}));
 else{
  const before=command==='check'?JSON.stringify(await protectedState()):null;
  let verified;
  try{await sql.begin(async tx=>{
   await tx.unsafe("set local lock_timeout='3s'; set local statement_timeout='30s'");
   await tx.unsafe(source);
   await tx`insert into supabase_migrations.schema_migrations(version,name,statements) values(${version},'concerto_milestone_planning',${tx.array([source])})`;
   verified=await verify(tx);
   if(command==='check'){
    // Dedicated fixture IDs; refuse collisions, and always roll back every write.
    const [collision]=await tx`select exists(select 1 from auth.users where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') or exists(select 1 from public.observatory_work_items where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222')) collision`;
    if(collision.collision)throw new Error('PROBE_FIXTURE_COLLISION');
    const probe=(await readFile(resolve('tests/sql/concerto-planning.sql'),'utf8')).replace(/^\\set.*$/gmu,'').replace(/^begin;$/mu,'').replace(/^rollback;$/mu,'');
    await tx.unsafe(probe);
    throw rollback;
   }
  });}catch(e){if(e!==rollback)throw e;}
  if(command==='check'){
   const [r]=await sql`select exists(select 1 from supabase_migrations.schema_migrations where version=${version}) applied`;
   if(r.applied || before!==JSON.stringify(await protectedState()))throw new Error('ROLLBACK_FAILED');
  }
  console.log(JSON.stringify({command,applied:command==='apply',verified,rpcRollbackProbe:command==='check'}));
 }
}catch{console.error('CONCERTO_PLANNING_DEPLOY_FAILED (details withheld; no credentials logged)');process.exitCode=1;}
finally{await sql.end({timeout:5});}
