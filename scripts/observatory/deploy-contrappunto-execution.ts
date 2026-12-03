import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import postgres,{type Sql,type TransactionSql} from 'postgres';
import {assertProductionSupabaseTarget} from './deploy-project-version-contract-v1.ts';
import {assertConcertoProductionTarget} from './deploy-concerto-public-execution-interfaces.ts';
export const EXECUTION_MIGRATIONS=[{"version": "20261203000200", "name": "concerto_execution_review", "sha256": "1651fe1875a07693dbcbbf358814dc8d3d43e0a5ec6198b5d44feb1373d7a615"}, {"version": "20261203000300", "name": "concerto_execution_custody", "sha256": "3dc1c1015f9979e5a08c611a1196209b6c631a380f5602ef8be0460447196494"}, {"version": "20261203000400", "name": "concerto_planned_completion_guard", "sha256": "07a4708784b8565aa015dbb5905bb1e7f282793f63b4b8d80e050b1bc7f0e6b4"}];
const signatures=[
 'public.read_concerto_execution_context(text,boolean,text,uuid)',
 'public.apply_concerto_execution_review(text,boolean,text,uuid,jsonb,text,jsonb,text)',
 'public.apply_concerto_execution_custody(text,boolean,text,uuid,text,jsonb,text)',
 'public.execute_observatory_agent_work_item_command(text,boolean,text,uuid,integer,text,jsonb,text,text)',
];
const privateSignature='public._execute_observatory_agent_work_item_command_legacy(text,boolean,text,uuid,integer,text,jsonb,text,text)';
const project='shared/contrappunto-rehearsal';
const targetId='80600000-0000-4000-8000-000000000003';
const predecessorId='80600000-0000-4000-8000-000000000004';
const fixtureUser='80600000-0000-4000-8000-000000000001';
const fixtureVersion='80600000-0000-4000-8000-000000000002';
type Database=Sql|TransactionSql;
type Command='check'|'apply'|'status';
class RollbackOnly extends Error{}
class CommittedVerifyFailure extends Error{}
export function parseExecutionDeploymentCommand(argv:string[]):Command{const value=argv[0]??'check';if(argv.length>1||!['check','apply','status'].includes(value))throw Error('INVALID_COMMAND');return value as Command;}
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
export function validateExecutionHistory(rows:{version:string;name:string;statements:string[]}[]):boolean{
 if(!rows.length)return false;
 assert.equal(rows.length,3,'MIGRATION_HISTORY_PARTIAL_OR_COLLISION');
 for(const migration of EXECUTION_MIGRATIONS){const row=rows.find(r=>r.version===migration.version);assert.ok(row&&row.name===migration.name&&Array.isArray(row.statements)&&row.statements.length===1&&hash(row.statements[0])===migration.sha256,'MIGRATION_HISTORY_COLLISION');}
 return true;
}
export function redactExecutionDeploymentError(error:unknown){return {error:error instanceof CommittedVerifyFailure?'CONTRAPPUNTO_APPLY_COMMITTED_VERIFY_STATUS':'CONTRAPPUNTO_DEPLOY_FAILED'};}
export async function protectedExecutionState(db:Database){
 const tables=['public.observatory_work_items','public.observatory_work_item_claims','public.observatory_work_item_evidence','public.observatory_work_item_events','public.observatory_agent_work_item_operations','public.concerto_milestone_plans','public.concerto_milestone_plan_events','public.observatory_project_versions','public.profiles','auth.users'];
 const hashes:Record<string,string>={};
 for(const table of tables){const [row]=await db.unsafe(`select md5(coalesce(string_agg(row_data::text,'' order by row_data::text),'')) digest from (select to_jsonb(t) row_data from ${table} t) protected`);hashes[table]=String(row.digest);}
 return hashes;
}
export async function verifyExecutionCatalog(db:Database){let checks=0;
 for(const signature of [...signatures,privateSignature]){
  const [meta]=await db`select prosrc,prosecdef,prorettype='jsonb'::regtype result_json,proconfig @> array['search_path=pg_catalog'] fixed_path,provolatile from pg_proc where oid=to_regprocedure(${signature})`;
  assert.ok(meta?.prosecdef&&meta.result_json&&meta.fixed_path,'RPC_CATALOG_INVALID');checks++;
  assert.equal(meta.provolatile,signature===signatures[0]?'s':'v','RPC_VOLATILITY_INVALID');checks++;
  const sourceName=signature===privateSignature?'20260926000100_concerto_agent_work_item_api.sql':signature===signatures[3]?'20261203000400_concerto_planned_completion_guard.sql':signature===signatures[2]?'20261203000300_concerto_execution_custody.sql':'20261203000200_concerto_execution_review.sql';
  const functionName=signature===privateSignature?'execute_observatory_agent_work_item_command':signature.slice('public.'.length,signature.indexOf('('));
  const original=await readFile(new URL('../../supabase/migrations/'+sourceName,import.meta.url),'utf8');
  const matched=original.match(new RegExp(String.raw`create function public\.${functionName}\([\s\S]*?as \$\$([\s\S]*?)\$\$;`,'iu'));
  assert.ok(matched,'RPC_SOURCE_PARSE_INVALID');assert.equal(hash(String(meta.prosrc)),hash(matched[1]),'RPC_BODY_DRIFT');checks++;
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
async function expectedError(tx:TransactionSql,expected:string,action:(child:TransactionSql)=>Promise<unknown>){let rejected=false;try{await tx.savepoint(action);}catch(error){if(!error||typeof error!=='object')throw error;const e=error as {message?:string;code?:string};if(e.code!==expected&&!e.message?.includes(expected))throw error;rejected=true;}assert.ok(rejected,'EXPECTED_DENIAL_MISSING');}
export async function verifyReadOnlyExecutionSavepoint(db:Sql){await db.begin('read only',async tx=>{await tx`set local statement_timeout='30s'`;await expectedError(tx,'42501',async child=>{await child.unsafe('set local role anon');await child`select id from public.observatory_agent_work_item_operations limit 1`;});const [row]=await tx`select 1 healthy`;assert.equal(row.healthy,1,'DRIVER_SCOPE_INVALID');});}
async function history(db:Database){return await db<{version:string;name:string;statements:string[]}[]>`select version,name,statements from supabase_migrations.schema_migrations where version in ('20261203000200','20261203000300','20261203000400') order by version`;}
export async function verifyExecutionProbe(tx:TransactionSql){
 const [collision]=await tx`select exists(select 1 from auth.users where id=${fixtureUser}::uuid) or exists(select 1 from public.profiles where user_id=${fixtureUser}::uuid or username='contrappunto-rehearsal-20261203') or exists(select 1 from public.observatory_project_versions where id=${fixtureVersion}::uuid or project_key=${project}) or exists(select 1 from public.observatory_work_items where id in (${targetId}::uuid,${predecessorId}::uuid) or coalesce(project_key,project_ref)=${project}) or exists(select 1 from public.concerto_milestone_plans where project_key=${project}) collision`;
 assert.equal(collision.collision,false,'FIXTURE_COLLISION');
 await tx.unsafe(await readFile(new URL('../../tests/sql/contrappunto-production-rehearsal.sql',import.meta.url),'utf8'));
 type Context={revision:number;items:{id:string;version:number;state:string;evidence:unknown[];progress:unknown[]}[]};
 async function context(db:TransactionSql,id:string,actor='probeexecutor'){const [r]=await db`select public.read_concerto_execution_context(${actor},false,${project},${id}::uuid) data`;return r.data as Context;}
 async function custody(db:TransactionSql,id:string,kind:string,mutation:Record<string,unknown>){const [r]=await db`select public.apply_concerto_execution_custody('probeexecutor',false,${project},${id}::uuid,${kind},${db.json(JSON.parse(JSON.stringify(mutation)))},${hash(JSON.stringify({id,kind,mutation}))}) data`;return r.data as {claim:{id:string;version:number};workItemVersion:number;workItem?:{state:string}};}
 const item=(c:Context,id:string)=>{const row=c.items.find(i=>i.id===id);assert.ok(row,'PROBE_ITEM_MISSING');return row;};
 const canonical=(value:unknown):string=>Array.isArray(value)?'['+value.map(canonical).join(',')+']':value!==null&&typeof value==='object'?'{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical((value as Record<string,unknown>)[k])).join(',')+'}':JSON.stringify(value);
 async function review(db:TransactionSql,id:string,decision='accept',actor='probereviewer'){
  const current=item(await context(db,id,'probereviewer'),id);const digest=hash(canonical({id,version:current.version,evidence:current.evidence}));
  const mutation={expectedVersion:current.version,decision,reviewerAgentId:'probereviewer',submissionDigest:digest,evidenceUrl:'https://example.invalid/contrappunto-review',summary:'Rollback-only independent review',idempotencyKey:`probe-review-${id}-${current.version}`};
  const [r]=await db`select public.apply_concerto_execution_review(${actor},false,${project},${id}::uuid,${db.json(JSON.parse(JSON.stringify(mutation)))},${hash(JSON.stringify({id,mutation}))},${db.json(JSON.parse(JSON.stringify(current.evidence)))},${digest}) data`;return r.data as {workItem:{state:string;version:number}};
 }
 await tx.unsafe('set local role service_role');
 let c=await context(tx,targetId);
 await expectedError(tx,'DEPENDENCIES_NOT_DONE',child=>custody(child,targetId,'claim',{expectedVersion:item(c,targetId).version,expectedPlanRevision:c.revision,idempotencyKey:'probe-blocked'}));
 await expectedError(tx,'42501',child=>child`select public._execute_observatory_agent_work_item_command_legacy('probeexecutor',true,${project},${targetId}::uuid,3,'transition','{"targetState":"done"}'::jsonb,'probe-private',repeat('a',64))`);
 let operations=0;
 for(const id of [predecessorId,targetId]){
  c=await context(tx,id);const mutation={expectedVersion:item(c,id).version,expectedPlanRevision:c.revision,idempotencyKey:`probe-claim-${id}`};const claim=await custody(tx,id,'claim',mutation);assert.deepEqual(await custody(tx,id,'claim',mutation),claim,'CLAIM_REPLAY_INVALID');operations++;
  await expectedError(tx,'23505',async child=>{await child.unsafe('reset role');await child`insert into public.observatory_work_item_claims(work_item_id,agent_id,idempotency_key,request_fingerprint,lease_expires_at) values(${id}::uuid,'probeother',${'probe-duplicate-'+id},repeat('d',64),now()+interval '15 minutes')`;});
  const renewed=await custody(tx,id,'claim',{expectedVersion:claim.workItemVersion,expectedPlanRevision:c.revision,previousClaimId:claim.claim.id,expectedClaimVersion:claim.claim.version,progress:'Rollback-only checkpoint',idempotencyKey:`probe-renew-${id}`});
  const submit={expectedVersion:renewed.workItemVersion,claimId:renewed.claim.id,expectedClaimVersion:renewed.claim.version,summary:'Rollback-only immutable output',artifactSha256:'a'.repeat(64),evidenceUrl:'https://example.invalid/contrappunto-artifact',idempotencyKey:`probe-submit-${id}`};
  const submitted=await custody(tx,id,'submit',submit);assert.equal(submitted.workItem?.state,'review','SUBMIT_STATE_INVALID');assert.deepEqual(await custody(tx,id,'submit',submit),submitted,'SUBMIT_REPLAY_INVALID');operations+=2;
  await expectedError(tx,'REVIEWER_CHANGED',child=>review(child,id,'accept','probeexecutor'));
  await expectedError(tx,'FORBIDDEN',async child=>{await child`select public.execute_observatory_agent_work_item_command('probeexecutor',true,${project},${id}::uuid,${submitted.workItemVersion},'transition','{"targetState":"done"}'::jsonb,${'probe-direct-'+id},repeat('b',64))`;});
  const accepted=await review(tx,id);assert.equal(accepted.workItem.state,'done','ACCEPT_STATE_INVALID');operations++;
 }
 await tx.unsafe('reset role');
 const [audit]=await tx`select (select count(*)::int from public.observatory_work_item_events where work_item_id in (${targetId}::uuid,${predecessorId}::uuid)) events,(select count(*)::int from public.observatory_work_item_evidence where work_item_id in (${targetId}::uuid,${predecessorId}::uuid) and label like 'Artifact SHA-256:%' and removed_at is null) artifact_evidence,(select count(*)::int from public.concerto_milestone_plan_events where project_key=${project}) plan_events`;
 assert.ok(audit.events>=8&&audit.artifact_evidence===2&&audit.plan_events===1,'PROBE_AUDIT_INVALID');
 return {operations,events:audit.events,artifactEvidence:audit.artifact_evidence};
}
export async function deployContrappuntoExecution(command:Command){
 const content=await readFile(resolve(process.env.GLAUCON_POLITEIA_ENV_FILE??'.env.local'),'utf8');const env:Record<string,string>={};for(const raw of content.split(/\r?\n/u)){const m=raw.trim().match(/^([A-Z_]+)=(.*)$/u);if(m)env[m[1]]=m[2].trim().replace(/^(['"])(.*)\1$/u,'$2');}
 assertProductionSupabaseTarget(env);const target=assertConcertoProductionTarget(env);
 const sources:Array<{version:string;name:string;sha256:string;source:string;body:string}>=[];const files=await readdir(new URL('../../supabase/migrations/',import.meta.url));
 for(const m of EXECUTION_MIGRATIONS){assert.equal(files.filter(f=>f.startsWith(m.version+'_')).length,1,'LOCAL_MIGRATION_COLLISION');const source=await readFile(new URL(`../../supabase/migrations/${m.version}_${m.name}.sql`,import.meta.url),'utf8');assert.equal(hash(source),m.sha256,'MIGRATION_SOURCE_CHANGED');sources.push({...m,source,body:source.replace(/^\s*begin;\s*/iu,'').replace(/\s*commit;\s*$/iu,'')});}
 const db=postgres(target.databaseUrl,{ssl:'require',max:1,connect_timeout:15,idle_timeout:5,onnotice:()=>{}});let committed=false;
 try{
  await verifyReadOnlyExecutionSavepoint(db);
  const before=await protectedExecutionState(db);const oldHistory=await history(db);const applied=validateExecutionHistory([...oldHistory]);
  const [base]=await db`select count(*)::int n from supabase_migrations.schema_migrations where version='20261203000100'`;assert.equal(base.n,1,'BASE_MIGRATION_REQUIRED');
  if(command==='status'){if(applied)return {command,applied,verified:true,catalog:await db.begin('read only',verifyExecutionCatalog)};return {command,applied:false,verified:false};}
  let catalog;let probe;
  try{await db.begin(async tx=>{
   await tx`set local lock_timeout='3s'`;await tx`set local statement_timeout='30s'`;
   await tx`select pg_advisory_xact_lock(hashtextextended('contrappunto-execution-deploy',0))`;
   assert.equal(validateExecutionHistory([...(await history(tx))]),applied,'HISTORY_CHANGED');
   if(!applied)for(const m of sources){await tx.unsafe(m.body);await tx`insert into supabase_migrations.schema_migrations(version,name,statements) values(${m.version},${m.name},${tx.array([m.source])})`;}
   catalog=await verifyExecutionCatalog(tx);
   if(command==='check'){probe=await verifyExecutionProbe(tx);throw new RollbackOnly();}
  });committed=true;}catch(error){if(!(error instanceof RollbackOnly))throw error;}
  assert.deepEqual(await protectedExecutionState(db),before,'PROTECTED_STATE_CHANGED');
  if(command==='check'){assert.deepEqual(await history(db),oldHistory,'ROLLBACK_HISTORY_CHANGED');return {command,applied,verified:true,rollbackVerified:true,protectedUnchanged:true,sequenceCountersMayAdvance:true,catalog,probe};}
  assert.ok(validateExecutionHistory([...(await history(db))]),'COMMITTED_HISTORY_INVALID');await db.begin('read only',verifyExecutionCatalog);await db`notify pgrst,'reload schema'`;return {command,applied:true,verified:true,protectedUnchanged:true,catalog};
 }catch(error){if(committed)throw new CommittedVerifyFailure();throw error;}finally{await db.end({timeout:5});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){try{console.log(JSON.stringify(await deployContrappuntoExecution(parseExecutionDeploymentCommand(process.argv.slice(2)))));}catch(error){console.error(JSON.stringify(redactExecutionDeploymentError(error)));process.exitCode=1;}}
