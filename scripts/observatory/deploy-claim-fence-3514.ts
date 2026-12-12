import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import postgres,{type Sql,type TransactionSql} from 'postgres';
import {assertProductionSupabaseTarget} from './deploy-project-version-contract-v1.ts';
import {assertConcertoProductionTarget} from './deploy-concerto-public-execution-interfaces.ts';
import {parseExecutionDeploymentCommand,redactExecutionDeploymentError,verifyReadOnlyExecutionSavepoint,protectedExecutionState} from './deploy-contrappunto-execution.ts';
export const FENCE_DEPLOYMENT_LOCK=[{"version":"20261203000200","name":"concerto_execution_review","sha256":"1651fe1875a07693dbcbbf358814dc8d3d43e0a5ec6198b5d44feb1373d7a615"},{"version":"20261203000300","name":"concerto_execution_custody","sha256":"3dc1c1015f9979e5a08c611a1196209b6c631a380f5602ef8be0460447196494"},{"version":"20261203000400","name":"concerto_planned_completion_guard","sha256":"07a4708784b8565aa015dbb5905bb1e7f282793f63b4b8d80e050b1bc7f0e6b4"},{"version":"20261212001400","name":"concerto_plan_custody_authority","sha256":"f5b546fa697d05c8067a29cf8e64c391926068be13e93b733ab55023ea1c6133"},{"version":"20261212001500","name":"concerto_custody_read","sha256":"98407c43a7978a0e0cddf4f4e2aca6023c2d36b0cd441a49237278d0a310a15d"},{"version":"20261212001600","name":"concerto_claim_fence","sha256":"dd1737413d8f702b5cf8ff6cad8c0b0be3ac5582e3472fdf7fa2bd0cf1ffbed6"}];
export const FENCE_FIXTURE_LOCK=[{"name":"concerto-plan-custody-authority-3514.sql","sha256":"eaacb3f0ccf19048f9efdee76294703ad27e30a32f0c07f7c5514b68c1e80e74"},{"name":"concerto-claim-fence-3514.sql","sha256":"5ee748db15a9dc740f797e4e1cd8f4a2e482d4db15112f3050ca6a4806e677cd"}];
export const parseFenceDeploymentCommand=parseExecutionDeploymentCommand;
export const hashFenceSource=(s:string)=>createHash('sha256').update(s).digest('hex');
export type History={version:string;name:string;statements:string[]};
type DB=Sql|TransactionSql;
class RollbackOnly extends Error{}
export function redactFenceDeploymentError(e:unknown){return e instanceof Error&&['3514_APPLY_COMMITTED_VERIFY_STATUS','3514_APPLY_OUTCOME_UNCERTAIN_CHECK_STATUS'].includes(e.message)?{error:e.message}:redactExecutionDeploymentError(e);}
export function validateFenceHistory(rows:History[]){
 const lock=FENCE_DEPLOYMENT_LOCK;
 assert.equal(new Set(rows.map(r=>r.version)).size,rows.length,'DUPLICATE_HISTORY');
 for(const r of rows){const m=lock.find(m=>m.version===r.version);assert.ok(m&&r.name===m.name&&Array.isArray(r.statements)&&r.statements.length===1&&hashFenceSource(r.statements[0])===m.sha256,'MIGRATION_HISTORY_COLLISION');}
 for(const m of lock.slice(0,3))assert.ok(rows.some(r=>r.version===m.version),'EXACT_PREREQUISITE_REQUIRED');
 const pending=lock.slice(3);let missing=false,applied=0;
 for(const m of pending){const exists=rows.some(r=>r.version===m.version);if(!exists)missing=true;else {assert.ok(!missing,'NON_PREFIX_HISTORY');applied++;}}
 return applied;
}
export function migrationBody(source:string){assert.ok(/^\s*begin;[\s\S]*commit;\s*$/iu.test(source),'TRANSACTION_WRAPPER_REQUIRED');return source.replace(/^\s*begin;\s*/iu,'').replace(/\s*commit;\s*$/iu,'');}
export function rollbackFixtureBody(source:string){return source.replace(/^\\set[^\n]*\n/gmu,'').replace(/^begin;\s*/mu,'').replace(/rollback;\s*$/u,'');}
export async function loadFenceSources(){const dir=new URL('../../supabase/migrations/',import.meta.url),files=await readdir(dir);const sources=[];
 for(const m of FENCE_DEPLOYMENT_LOCK){assert.equal(files.filter(f=>f.startsWith(m.version+'_')).length,1,'LOCAL_MIGRATION_COLLISION');const source=await readFile(new URL(`${m.version}_${m.name}.sql`,dir),'utf8');assert.equal(hashFenceSource(source),m.sha256,'SOURCE_HASH_MISMATCH');sources.push({...m,source,body:migrationBody(source)});}return sources;}
async function history(db:DB){return [...await db<History[]>`select version,name,statements from supabase_migrations.schema_migrations where version = any(${db.array(FENCE_DEPLOYMENT_LOCK.map(m=>m.version))}) order by version`];}
async function fenceCount(db:DB){const [t]=await db`select to_regclass('public.concerto_execution_claim_fences') present`;if(!t.present)return 'absent';const [r]=await db`select md5(coalesce(string_agg(to_jsonb(f)::text,'' order by to_jsonb(f)::text),'')) digest from public.concerto_execution_claim_fences f`;return String(r.digest);}
async function verifyBaseExecutionCatalog(db:DB){let checks=0;
 const signatures=[
 'public.read_concerto_execution_context(text,boolean,text,uuid)',
 'public.apply_concerto_execution_review(text,boolean,text,uuid,jsonb,text,jsonb,text)',
 'public.apply_concerto_execution_custody(text,boolean,text,uuid,text,jsonb,text)',
 'public.execute_observatory_agent_work_item_command(text,boolean,text,uuid,integer,text,jsonb,text,text)',
];
const privateSignature='public._execute_observatory_agent_work_item_command_legacy(text,boolean,text,uuid,integer,text,jsonb,text,text)';

 for(const m of [{"name":"20260926000100_concerto_agent_work_item_api.sql","sha256":"03cda6f54eb86a80a9e10bf89b114b5bf67de09b80306af6a5cd04aac0202356"},{"name":"20261203000200_concerto_execution_review.sql","sha256":"1651fe1875a07693dbcbbf358814dc8d3d43e0a5ec6198b5d44feb1373d7a615"},{"name":"20261203000400_concerto_planned_completion_guard.sql","sha256":"07a4708784b8565aa015dbb5905bb1e7f282793f63b4b8d80e050b1bc7f0e6b4"}]){assert.equal(hashFenceSource(await readFile(new URL('../../supabase/migrations/'+m.name,import.meta.url),'utf8')),m.sha256,'BASE_CATALOG_SOURCE_DRIFT');}

 for(const signature of [...signatures.filter(s=>!s.includes('apply_concerto_execution_custody(')),privateSignature]){
  const [meta]=await db`select prosrc,prosecdef,prorettype='jsonb'::regtype result_json,proconfig @> array['search_path=pg_catalog'] fixed_path,provolatile from pg_proc where oid=to_regprocedure(${signature})`;
  assert.ok(meta?.prosecdef&&meta.result_json&&meta.fixed_path,'RPC_CATALOG_INVALID');checks++;
  assert.equal(meta.provolatile,signature===signatures[0]?'s':'v','RPC_VOLATILITY_INVALID');checks++;
  const sourceName=signature===privateSignature?'20260926000100_concerto_agent_work_item_api.sql':signature===signatures[3]?'20261203000400_concerto_planned_completion_guard.sql':signature===signatures[2]?'20261203000300_concerto_execution_custody.sql':'20261203000200_concerto_execution_review.sql';
  const functionName=signature===privateSignature?'execute_observatory_agent_work_item_command':signature.slice('public.'.length,signature.indexOf('('));
  const original=await readFile(new URL('../../supabase/migrations/'+sourceName,import.meta.url),'utf8');
  const matched=original.match(new RegExp(String.raw`create function public\.${functionName}\([\s\S]*?as \$\$([\s\S]*?)\$\$;`,'iu'));
  assert.ok(matched,'RPC_SOURCE_PARSE_INVALID');assert.equal(hashFenceSource(String(meta.prosrc)),hashFenceSource(matched[1]),'RPC_BODY_DRIFT');checks++;
  for(const role of ['anon','authenticated','service_role']){const [acl]=await db`select has_function_privilege(${role},${signature},'EXECUTE') allowed`;assert.equal(acl.allowed,role==='service_role'&&signature!==privateSignature,'RPC_ACL_INVALID');checks++;}
  const [acl]=await db`select not exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=to_regprocedure(${signature}) and a.grantee=0 and a.privilege_type='EXECUTE') denied`;assert.equal(acl.denied,true,'PUBLIC_EXECUTE_INVALID');checks++;
 }
 for(const table of ['public.observatory_work_item_claims','public.observatory_agent_work_item_operations','public.concerto_milestone_plans','public.concerto_milestone_plan_events']){
  const [rls]=await db`select relrowsecurity from pg_class where oid=to_regclass(${table})`;assert.equal(rls?.relrowsecurity,true,'RLS_INVALID');checks++;
  for(const role of ['anon','authenticated','service_role'])for(const privilege of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']){const [acl]=await db`select has_table_privilege(${role},${table},${privilege}) allowed`;assert.equal(acl.allowed,role==='authenticated'&&privilege==='SELECT'&&table!=='public.observatory_agent_work_item_operations','DIRECT_TABLE_ACL_INVALID');checks++;}
 }
 const [constraints]=await db`select
  exists(select 1 from pg_index where indrelid='public.observatory_work_item_claims'::regclass and indisunique and indisvalid and indexrelid='public.observatory_work_item_claims_one_active_idx'::regclass and indpred is not null and indnkeyatts=1 and indkey[0]=(select attnum from pg_attribute where attrelid='public.observatory_work_item_claims'::regclass and attname='work_item_id')) one_active_claim,
  exists(select 1 from pg_trigger where tgrelid='public.observatory_work_items'::regclass and tgname='observatory_work_items_active_claim_guard' and tgenabled in ('O','A') and not tgisinternal) active_guard,
  exists(select 1 from pg_constraint where conrelid='public.observatory_agent_work_item_operations'::regclass and contype='u' and convalidated and conkey=array[(select attnum from pg_attribute where attrelid='public.observatory_agent_work_item_operations'::regclass and attname='agent_id'),(select attnum from pg_attribute where attrelid='public.observatory_agent_work_item_operations'::regclass and attname='idempotency_key')]::smallint[]) unique_receipt`;
 assert.ok(Object.values(constraints).every(v=>v===true),'LIFECYCLE_CATALOG_INVALID');checks+=3;
 return {checks};
}

export async function verifyFenceCatalog(db:DB){let checks=0;
 const defs=[['apply_concerto_execution_custody','text,boolean,text,uuid,text,jsonb,text','20261212001600','apply_concerto_execution_custody',true],['apply_concerto_execution_custody_3514','text,boolean,text,uuid,text,jsonb,text','20261212001400','apply_concerto_execution_custody',false],['read_concerto_execution_custody','text,boolean,text,uuid,jsonb,text','20261212001500','read_concerto_execution_custody',true],['fence_concerto_execution_claim','text,boolean,text,uuid,jsonb,text','20261212001600','fence_concerto_execution_claim',true],['guard_concerto_fenced_claim_insert','','20261212001600','guard_concerto_fenced_claim_insert',false]] as const;
 for(const [name,args,version,sourceName,serviceAllowed] of defs){const signature=`public.${name}(${args})`;const file=FENCE_DEPLOYMENT_LOCK.find(m=>m.version===version)!;const source=await readFile(new URL(`../../supabase/migrations/${version}_${file.name}.sql`,import.meta.url),'utf8');const match=source.match(new RegExp(`create (?:or replace )?function public\\.${sourceName}\\([\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;`,'iu'));assert.ok(match,'CATALOG_SOURCE_MISSING');
 const [row]=await db`select prosrc,prosecdef,proconfig @> array['search_path=pg_catalog'] fixed_path from pg_proc where oid=to_regprocedure(${signature})`;assert.ok(row?.prosecdef&&row.fixed_path,'CATALOG_SECURITY');assert.equal(hashFenceSource(String(row.prosrc)),hashFenceSource(match[1]),'CATALOG_BODY_DRIFT');
 for(const role of ['anon','authenticated','service_role']){const [acl]=await db`select has_function_privilege(${role},${signature},'EXECUTE') allowed`;assert.equal(acl.allowed,role==='service_role'&&serviceAllowed,'CATALOG_GRANT_DRIFT');checks++;}
 const [pub]=await db`select not exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=to_regprocedure(${signature}) and a.grantee=0 and a.privilege_type='EXECUTE') denied`;assert.equal(pub.denied,true,'PUBLIC_EXECUTE');checks++;
 }
 const [rls]=await db`select relrowsecurity from pg_class where oid='public.concerto_execution_claim_fences'::regclass`;assert.equal(rls.relrowsecurity,true,'FENCE_RLS');
 for(const role of ['anon','authenticated','service_role'])for(const permission of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']){const [r]=await db`select has_table_privilege(${role},'public.concerto_execution_claim_fences',${permission}) allowed`;assert.equal(r.allowed,false,'FENCE_TABLE_GRANT');checks++;}
 const [trigger]=await db`select exists(select 1 from pg_trigger where tgrelid='public.observatory_work_item_claims'::regclass and tgname='concerto_fenced_claim_insert' and tgfoid='public.guard_concerto_fenced_claim_insert()'::regprocedure and tgenabled in ('O','A') and not tgisinternal) enabled`;assert.equal(trigger.enabled,true,'FENCE_TRIGGER');const base=await verifyBaseExecutionCatalog(db);return {checks:checks+base.checks};
}
export async function loadFenceFixtures(){const fixtures=[];for(const m of FENCE_FIXTURE_LOCK){const source=await readFile(new URL('../../tests/sql/'+m.name,import.meta.url),'utf8');assert.equal(hashFenceSource(source),m.sha256,'FIXTURE_SOURCE_CHANGED');fixtures.push({...m,body:rollbackFixtureBody(source)});}return fixtures;}
async function fixtures(tx:TransactionSql){for(const fixture of await loadFenceFixtures()){const source=fixture.body;try{await tx.savepoint(async child=>{await child.unsafe(source);throw new RollbackOnly();});}catch(e){if(!(e instanceof RollbackOnly))throw e;}}}
export async function deployClaimFence(command:'check'|'apply'|'status'){
 command=parseFenceDeploymentCommand([command]);
 // No mutation of process.env, config, credentials or the environment file.
 const content=await readFile(resolve(process.env.GLAUCON_POLITEIA_ENV_FILE??'.env.local'),'utf8');const env:Record<string,string>={};for(const line of content.split(/\r?\n/u)){const m=line.trim().match(/^([A-Z_]+)=(.*)$/u);if(m)env[m[1]]=m[2].trim().replace(/^(['"])(.*)\1$/u,'$2');}
 assertProductionSupabaseTarget(env);const target=assertConcertoProductionTarget(env);const sources=await loadFenceSources();await loadFenceFixtures();
 const db=postgres(target.databaseUrl,{ssl:'require',max:1,connect_timeout:15,idle_timeout:5,onnotice:()=>{},connection:{statement_timeout:30000,lock_timeout:3000,application_name:'claim-3514-deploy'}});
 try{return await executeFenceDeployment(db,command);}finally{await db.end({timeout:5});}
}
export async function executeFenceDeployment(db:Sql,command:'check'|'apply'|'status'){
 command=parseFenceDeploymentCommand([command]);const sources=await loadFenceSources();await loadFenceFixtures();let committed=false,committing=false;
 try{await verifyReadOnlyExecutionSavepoint(db);const old=await history(db);const count=validateFenceHistory(old);const before=await protectedExecutionState(db),oldFences=await fenceCount(db);
 if(command==='status'){const catalog=count===3?await db.begin('read only',verifyFenceCatalog):undefined;return {command,applied:count===3,prefixCount:count,catalog};}
 let catalog;
 try{await db.begin(async tx=>{await tx`set local lock_timeout='3s'`;await tx`set local statement_timeout='30s'`;await tx`select pg_advisory_xact_lock(hashtextextended('contrappunto-execution-deploy',0))`;assert.deepEqual(await history(tx),old,'HISTORY_CHANGED');
 for(const m of sources.slice(3+count)){await tx.unsafe(m.body);await tx`insert into supabase_migrations.schema_migrations(version,name,statements) values(${m.version},${m.name},${tx.array([m.source])})`;}
 catalog=await verifyFenceCatalog(tx);await fixtures(tx);
 assert.deepEqual(await protectedExecutionState(tx),before,'PROTECTED_STATE_CHANGED');const newFences=await fenceCount(tx);assert.equal(newFences,oldFences==='absent'?hashEmptyFence():oldFences,'FENCE_STATE_CHANGED');
 if(command==='check')throw new RollbackOnly();committing=true;});committed=command==='apply';}catch(e){if(!(e instanceof RollbackOnly))throw e;}
 assert.deepEqual(await protectedExecutionState(db),before,'PROTECTED_STATE_CHANGED');
 if(command==='check'){assert.deepEqual(await history(db),old,'ROLLBACK_HISTORY_CHANGED');assert.equal(await fenceCount(db),oldFences,'ROLLBACK_FENCE_CHANGED');return {command,rollbackVerified:true,protectedUnchanged:true,catalog};}
 assert.equal(validateFenceHistory(await history(db)),3,'POST_COMMIT_HISTORY');await db.begin('read only',verifyFenceCatalog);await db`notify pgrst,'reload schema'`;return {command,applied:true,protectedUnchanged:true,catalog,schemaCacheNotified:true,restVerificationRequired:true};
 }catch(e){if(committed)throw Error('3514_APPLY_COMMITTED_VERIFY_STATUS');if(committing)throw Error('3514_APPLY_OUTCOME_UNCERTAIN_CHECK_STATUS');throw e;}
}
function hashEmptyFence(){return 'd41d8cd98f00b204e9800998ecf8427e';}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){try{console.log(JSON.stringify(await deployClaimFence(parseFenceDeploymentCommand(process.argv.slice(2)))));}catch(e){console.error(JSON.stringify(redactFenceDeploymentError(e)));process.exitCode=1;}}
