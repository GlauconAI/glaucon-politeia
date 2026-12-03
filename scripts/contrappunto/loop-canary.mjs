/** Isolated protocol canary: real HTTP handlers/repository/Postgres/files,
 * scripted host (not a claim of real OpenClaw model dispatch). No production.
 * Run: node_modules/.bin/vitest run --config scripts/contrappunto/vitest-canary.config.mjs
 */
import assert from 'node:assert/strict';
import {it} from 'vitest';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {createExecutionHandlers} from '../../lib/observatory/execution-route.ts';
import {createExecutionRepository} from '../../lib/observatory/execution-repository.ts';
import {authenticateAgentClaimRequest} from '../../lib/observatory/agent-claim-auth.ts';
import {projectItem} from '../../app/api/concerto/work-items/route.ts';
import {createLoop} from '../../../engine/plugin/src/contrappunto/loop.js';
import {createConcertoStore,createAuthenticatedRequest} from '../../../engine/plugin/src/contrappunto/store.js';
import {createJournal} from '../../../engine/plugin/src/contrappunto/journal.js';
it('runs actual isolated SQL/HTTP loop with resume, rework and independent artifact verification',async()=>{
const exec=promisify(execFile),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixture=spawn('python3',['scripts/contrappunto/verify-execution-review.py','--fixture-only'],{stdio:['pipe','pipe','pipe']});
const closed=once(fixture,'close');let errors='';fixture.stderr.on('data',x=>{errors+=x;});
const lines=createInterface({input:fixture.stdout});let metadata;
const timer=setTimeout(()=>fixture.stdin.end(),45000);
const dir=await mkdtemp(path.join(os.tmpdir(),'contrappunto-canary-'));
try{
 const [line]=await Promise.race([once(lines,'line'),closed.then(()=>{throw Error('fixture failed: '+errors);})]);metadata=JSON.parse(line);clearTimeout(timer);
 async function sql(statement){const {stdout}=await exec('docker',['exec',metadata.container,'psql','-U','postgres','-d','postgres','-qAtX','-v','ON_ERROR_STOP=1','-c',statement],{timeout:10000,maxBuffer:4*1024*1024});return stdout.trim();}
 const literal=value=>value===null?'null':typeof value==='boolean'||typeof value==='number'?String(value):typeof value==='object'?"'"+JSON.stringify(value).replaceAll("'","''")+"'::jsonb":"'"+String(value).replaceAll("'","''")+"'";
 const client={async rpc(name,args){try{assert.match(name,/^[a-z_]+$/u);for(const k of Object.keys(args))assert.match(k,/^[a-z_]+$/u);const raw=await sql(`select public.${name}(${Object.entries(args).map(([k,v])=>`${k}=>${literal(v)}`).join(',')});`);return {data:raw?JSON.parse(raw):null,error:null};}catch(error){return {data:null,error:{message:String(error.stderr??error.message)}};}}};
 const tokens=Object.fromEntries(['main','plato','alfred','amou'].map(a=>[a,'fixture-only-token-'+a]));
 const keys=JSON.stringify(Object.entries(tokens).map(([agentId,t])=>({agentId,tokenSha256:sha(t)})));
 const projects=async()=>({projects:[{projectKey:metadata.projectKey,owner:'main',status:'active',title:'Isolated canary'}],agentIds:Object.keys(tokens)});
 const rawItem=async id=>{assert.match(id,/^[a-f0-9-]{36}$/u);return JSON.parse(await sql(`select to_jsonb(i) from observatory_work_items i where id='${id}';`));};
 const repository=createExecutionRepository(client);
 const handlers=createExecutionHandlers({keyConfiguration:()=>keys,projects,item:async id=>({projectKey:(await rawItem(id)).project_key}),repository:()=>repository});
 const fetchImpl=async(url,options)=>{
  const request=new Request(url,options),u=new URL(url),actor=authenticateAgentClaimRequest(request.headers.get('authorization'),keys).agentId;
  if(u.pathname==='/api/concerto/milestone-plans'){
   assert.equal(actor,'main');const row=JSON.parse(await sql('select to_jsonb(p) from concerto_milestone_plans p;'));return Response.json({plans:[{plan:row.plan,version:row.version}]});
  }
  const match=/^\/api\/concerto\/work-items\/([a-f0-9-]+)(?:\/(execution-[a-z]+))?$/u.exec(u.pathname);assert.ok(match);
  const [,id,action]=match,context={params:Promise.resolve({id})};
  if(!action){const item=await rawItem(id);assert.ok(actor==='main'||actor===item.assigned_agent_id);return Response.json({workItem:projectItem(item,actor,'main')});}
  const handler={'execution-context':handlers.GET_CONTEXT,'execution-evidence':handlers.GET_EVIDENCE,'execution-review':handlers.POST,'execution-claim':handlers.POST_CLAIM,'execution-submit':handlers.POST_SUBMIT}[action];assert.ok(handler);return handler(request,context);
 };
 const id=metadata.itemId,other=metadata.otherId;
 await sql(`update observatory_work_items set state='ready',owner_id=gen_random_uuid() where id in('${id}','${other}'); update concerto_milestone_plans set plan=jsonb_set(plan,'{tasks,1,dependsOn}','["${id}"]'::jsonb);`);
 const binding={enabled:true,projectKey:metadata.projectKey,milestoneRef:metadata.milestoneRef,controllerAgentId:'main',controllerSessionKey:'control',targets:{main:'control',plato:'worker',alfred:'reviewer',amou:'successor'},maxParallel:2,resources:{[id]:[],[other]:[]}};
 const journal=createJournal(path.join(dir,'runs.json')),runs=new Map(),sent=[];
 const host={async inspect({sessionKey,runId,localContext}){const running=[...runs.values()].find(r=>r.sessionKey===sessionKey&&!r.terminal&&r.runId!==localContext?.runId);return {sessionId:sessionKey+'-sid',runId,idle:!running,commandsCollected:true,queueEmpty:true,resourcesReusable:true,terminal:runId?runs.get(runId)?.terminal===true:false,stopRequested:false};},async dispatch(q){q.assertCurrent();const runId='fixture-run-'+(sent.length+1);const run={runId,sessionKey:q.sessionKey,terminal:false,envelope:q.envelope};runs.set(runId,run);sent.push(run);return {runId,sessionKey:q.sessionKey,sessionId:q.sessionKey+'-sid'};}};
 const context=(agent,session,runId)=>({agentId:agent,sessionKey:session,sessionId:session+'-sid',runId,assertInvocationCurrent(){}});
 const loop=(agent,receiveItemId)=>createLoop({store:createConcertoStore({request:createAuthenticatedRequest({baseUrl:'https://fixture.invalid',tokenForInvocation:()=>tokens[agent],fetchImpl}),receiveItemId}),host,journal,authorize:async()=>({allowed:true})});
 const controller=context('main','control','controller-run');
 await loop('main').tick(binding,controller);assert.equal(sent.length,1);
 let run=sent.at(-1),worker=context('plato','worker',run.runId),workerLoop=loop('plato',id);
 let received=await workerLoop.receive(binding,worker,run.envelope);assert.equal(received.executeHere,true,JSON.stringify(received));assert.equal((await rawItem(id)).state,'in_progress');
 await workerLoop.checkpoint(binding,worker,{operationId:run.envelope.operationId,progress:'Produced partial file; implementation next.'});runs.get(run.runId).terminal=true;
 await loop('main').tick(binding,controller);assert.equal(sent.length,2);assert.equal(sent[1].envelope.itemId,id);
 run=sent.at(-1);worker=context('plato','worker',run.runId);workerLoop=loop('plato',id);received=await workerLoop.receive(binding,worker,run.envelope);assert.equal(received.executeHere,true,JSON.stringify(received));
 const artifact=path.join(dir,'artifact.txt');await writeFile(artifact,'Canary output v1\n');let digest=sha(await readFile(artifact));
 await workerLoop.submit(binding,worker,{operationId:run.envelope.operationId,summary:'Real file produced',evidenceUrl:'https://fixture.invalid/artifact/'+digest,artifactSha256:digest});assert.equal((await rawItem(id)).state,'review');runs.get(run.runId).terminal=true;
 await loop('main').tick(binding,controller);run=sent.at(-1);assert.equal(run.envelope.phase,'review');
 let reviewer=context('alfred','reviewer',run.runId),reviewLoop=loop('alfred',id);received=await reviewLoop.receive(binding,reviewer,run.envelope);assert.equal(received.executeHere,true,JSON.stringify(received));assert.ok(received.task.evidence.some(e=>e.label.includes(digest)));
 assert.equal(sha(await readFile(artifact)),digest);
 await reviewLoop.decide(binding,reviewer,{operationId:run.envelope.operationId,decision:'rework',submissionDigest:received.submissionDigest,evidenceUrl:'https://fixture.invalid/review/1',summary:'Independent check: add required completion marker.'});runs.get(run.runId).terminal=true;
 await loop('main').tick(binding,controller);run=sent.at(-1);assert.equal(run.envelope.phase,'execute');
 worker=context('plato','worker',run.runId);workerLoop=loop('plato',id);received=await workerLoop.receive(binding,worker,run.envelope);assert.equal(received.executeHere,true,JSON.stringify(received));
 await writeFile(artifact,'Canary output v2\nCOMPLETE\n');digest=sha(await readFile(artifact));
 await workerLoop.submit(binding,worker,{operationId:run.envelope.operationId,summary:'Corrected real file',evidenceUrl:'https://fixture.invalid/artifact/'+digest,artifactSha256:digest});runs.get(run.runId).terminal=true;
 await loop('main').tick(binding,controller);run=sent.at(-1);reviewer=context('alfred','reviewer',run.runId);reviewLoop=loop('alfred',id);received=await reviewLoop.receive(binding,reviewer,run.envelope);assert.equal(received.executeHere,true,JSON.stringify(received));
 assert.match(await readFile(artifact,'utf8'),/COMPLETE/u);assert.equal(sha(await readFile(artifact)),digest);
 await reviewLoop.decide(binding,reviewer,{operationId:run.envelope.operationId,decision:'accept',submissionDigest:received.submissionDigest,evidenceUrl:'https://fixture.invalid/review/2',summary:'Independently verified corrected content and exact SHA.'});runs.get(run.runId).terminal=true;
 assert.equal((await rawItem(id)).state,'done');await loop('main').tick(binding,controller);assert.equal(sent.at(-1).envelope.itemId,other);
 console.log(JSON.stringify({result:'pass',realComponents:['HTTP authentication/handlers','repository RPC','PostgreSQL','durable journal','actual file SHA verification'],scenarios:['atomic claim','checkpoint renewal','early-exit same-task resume','submit review','authenticated independent rework','rework lease','second submit','independent accept','successor release'],host:'scripted SDK protocol; not a real model run',productionAccess:false}));
}finally{
 clearTimeout(timer);fixture.stdin.end();await closed;lines.close();await rm(dir,{recursive:true,force:true});
}

// Every SQL subprocess has its own 10s bound. Allow the full real Docker/RPC
// round-trip sequence to finish on a busy host without weakening assertions.
},180000);
