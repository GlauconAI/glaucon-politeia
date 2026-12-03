"""Isolated Docker SQL rehearsal. No production URLs, env files or credentials.
Uses minimal compatible table substitutes and actual existing agent-command SQL.
Not a full production migration rehearsal. Own container removed in finally.
"""
from pathlib import Path
import subprocess,json,hashlib,uuid,time,sys
root=Path(__file__).resolve().parents[2]
container='plato-contrappunto-sql-'+uuid.uuid4().hex[:12]
subprocess.run(['docker','run','--detach','--name',container,'--user','postgres','--entrypoint','/bin/sh','public.ecr.aws/supabase/postgres:17.6.1.143','-c',"initdb -D /tmp/contrappunto-pg --auth=trust >/dev/null && exec postgres -D /tmp/contrappunto-pg -c listen_addresses=''"],check=True,stdout=subprocess.DEVNULL)
ready_deadline=time.monotonic()+30
while subprocess.run(['docker','exec',container,'pg_isready'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode:
 if time.monotonic()>ready_deadline:
  subprocess.run(['docker','rm','--force',container],check=True);raise RuntimeError('isolated postgres readiness timeout')
def sql(s):
 r=subprocess.run(['docker','exec','-i',container,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At'],input=s,text=True,capture_output=True)
 if r.returncode:raise RuntimeError(r.stderr)
 return r.stdout
try:
 sql('''create role anon;create role authenticated;create role service_role;create schema if not exists auth;create or replace function auth.role() returns text language sql stable as $$select coalesce(current_setting('request.jwt.claim.role',true),'service_role')$$;
 create table public.observatory_work_items(id uuid primary key,project_key text,project_ref text,milestone_ref text,assigned_agent_id text,state text,version integer,title text,description text,acceptance_criteria text,priority text,owner_id uuid);
 create table public.concerto_milestone_plans(project_key text,milestone_ref text,plan jsonb,version integer);
 create table public.observatory_work_item_evidence(id uuid primary key default gen_random_uuid(),work_item_id uuid,label text,url text,created_by uuid,created_by_agent text,created_at timestamptz default now(),removed_at timestamptz,removed_by uuid);
 create table public.observatory_agent_work_item_operations(id uuid primary key default gen_random_uuid(),agent_id text,idempotency_key text,action text,request_fingerprint text,work_item_id uuid,result jsonb,created_at timestamptz default now(),unique(agent_id,idempotency_key));
 create table public.observatory_work_item_events(id uuid primary key default gen_random_uuid(),created_at timestamptz not null default now(),work_item_id uuid,event_type text,actor_id uuid,agent_id text,data jsonb);
 ''')
 core=(root/'supabase/migrations/20260723000100_work_tracker_core.sql').read_text();index_start=core.index('create unique index observatory_work_item_evidence_active_url_idx');index_end=core.index('alter table public.observatory_work_item_evidence',index_start);sql(core[index_start:index_end]);
 source=(root/'supabase/migrations/20260926000100_concerto_agent_work_item_api.sql').read_text();start=source.index('create function public.execute_observatory_agent_work_item_command(');end=source.index('revoke all privileges on function public.execute_observatory_agent_work_item_command(',start)
 sql(source[start:end]);operations=(root/'supabase/migrations/20261027000100_concerto_public_execution_interfaces.sql').read_text();op_start=operations.index('create function public.read_observatory_agent_work_item_operation(');op_end=operations.index('create function public.bind_observatory_work_item_execution_as_agent(',op_start);sql(operations[op_start:op_end]);sql((root/'supabase/migrations/20261203000200_concerto_execution_review.sql').read_text())
 sql("alter table observatory_work_items add column type text default 'feature',add column risk_level text default 'low',add column agent_claim_enabled boolean default true,add column authorized_paths text[] default array['src'],add column allowed_action_classes text[] default array['code_edit'],add column claim_approved_by uuid default gen_random_uuid(),add column claim_approved_at timestamptz default now();")
 claims=(root/'supabase/migrations/20260723000200_observatory_agent_claim_engine.sql').read_text();sql(claims[:claims.index('alter table public.observatory_work_items')]);policy_start=claims.index('add constraint observatory_work_items_risk_level_check');policy_end=claims.index('alter table public.observatory_work_item_events',policy_start);sql('alter table public.observatory_work_items '+claims[policy_start:policy_end]);cs=claims.index('create table public.observatory_work_item_claims (');ce=claims.index('alter table public.observatory_work_item_claims',cs);sql(claims[cs:ce]);
 for fn in ['renew_observatory_work_item_claim','complete_observatory_work_item_claim']:
  a=claims.index('create or replace function public.'+fn+'(');b=claims.index('revoke all privileges on function public.'+fn+'(',a);sql(claims[a:b])
 sql((root/'supabase/migrations/20261203000300_concerto_execution_custody.sql').read_text());sql((root/'supabase/migrations/20261203000400_concerto_planned_completion_guard.sql').read_text())
 item='11111111-1111-4111-8111-111111111111';other='22222222-2222-4222-8222-222222222222'
 plan={'projectKey':'shared/demo','milestoneRef':'M4','status':'active','title':'Stage','goal':'Goal','acceptanceCriteria':'Pass','ownerAgentId':'main','tasks':[{'itemId':item,'reviewerAgentId':'alfred','dependsOn':[]},{'itemId':other,'reviewerAgentId':'main','dependsOn':[]}]}
 def quote(x):return "'"+str(x).replace("'","''")+"'"
 sql(f"insert into observatory_work_items(id,project_key,project_ref,milestone_ref,assigned_agent_id,state,version,title,description,acceptance_criteria,priority,owner_id) values('{item}','shared/demo',null,'M4','plato','review',3,'Target','Task secret','Pass','medium',null),('{other}','shared/demo',null,'M4','amou','ready',2,'Other secret','Other private detail','Other acceptance','medium',null);insert into concerto_milestone_plans values('shared/demo','M4',{quote(json.dumps(plan))}::jsonb,1);insert into observatory_work_item_evidence(work_item_id,label,url,created_by_agent) values('{item}','Build','https://example.com/build','plato');")
 def context(actor,owner=False):return json.loads(sql(f"select read_concerto_execution_context('{actor}',{str(owner).lower()},'shared/demo','{item}');"))
 sql(f"insert into observatory_work_item_evidence(work_item_id,label,url,created_by_agent,removed_at,removed_by) values('{item}','Removed artifact','https://example.com/removed','plato',now(),gen_random_uuid());")
 if '--fixture-only' in sys.argv:
  print(json.dumps({'container':container,'itemId':item,'otherId':other,'projectKey':'shared/demo','milestoneRef':'M4','ownerAgentId':'main','executorAgentId':'plato','reviewerAgentId':'alfred'}),flush=True)
  sys.stdin.read()
  raise SystemExit(0)
 ctx=context('alfred');assert all(e['label']!='Removed artifact' for i in ctx['items'] for e in i['evidence']);target=next(i for i in ctx['items'] if i['id']==item);projection=next(i for i in ctx['items'] if i['id']==other);assert 'description' not in projection and projection['evidence']==[]
 def denied(s,code):
  try:sql(s)
  except RuntimeError as e:assert code in str(e),(code,str(e));return
  raise AssertionError('Expected '+code)
 denied(f"select read_concerto_execution_context('herodotus',false,'shared/demo','{item}');",'FORBIDDEN')
 sql(f"update observatory_work_items set assigned_agent_id=null where id='{item}';")
 denied(f"select read_concerto_execution_context('herodotus',false,'shared/demo','{item}');",'FORBIDDEN')
 sql(f"update observatory_work_items set assigned_agent_id='plato' where id='{item}';")
 # Planned owner/assignee completion must use independently authenticated review.
 sql(f"update observatory_work_items set assigned_agent_id='main' where id='{item}';")
 denied(f"select execute_observatory_agent_work_item_command('main',true,'shared/demo','{item}',3,'transition','{{\"targetState\":\"done\"}}'::jsonb,'direct-owner-done','{'e'*64}');",'FORBIDDEN')
 denied(f"select execute_observatory_agent_work_item_command('main',true,'shared/demo','{item}',3,' transition ','{{\"targetState\":\" done \"}}'::jsonb,'direct-spaced-owner-done','{'e'*64}');",'FORBIDDEN')
 assert sql("select has_function_privilege('service_role','public._execute_observatory_agent_work_item_command_legacy(text,boolean,text,uuid,integer,text,jsonb,text,text)','execute');").strip()=='f'
 sql(f"update observatory_work_items set assigned_agent_id='plato' where id='{item}';")
 legacy='33333333-3333-4333-8333-333333333333'
 sql(f"insert into observatory_work_items(id,project_key,milestone_ref,assigned_agent_id,state,version,title,description,acceptance_criteria,priority) values('{legacy}','shared/demo',null,'main','review',1,'Legacy','Unplanned','Pass','medium');")
 legacy_result=json.loads(sql(f"select execute_observatory_agent_work_item_command('main',true,'shared/demo','{legacy}',1,'transition','{{\"targetState\":\"done\"}}'::jsonb,'legacy-done','{'f'*64}');"));assert legacy_result['workItem']['state']=='done'
 mutation={'expectedVersion':3,'decision':'accept','reviewerAgentId':'alfred','submissionDigest':hashlib.sha256(json.dumps({'id':item,'version':3,'evidence':target['evidence']},sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest(),'evidenceUrl':'https://example.com/review','summary':'Verified build','idempotencyKey':'test-review-1'}
 def review(m,fp='a'*64,snapshot=target['evidence'],digest=None):return f"select apply_concerto_execution_review('alfred',false,'shared/demo','{item}',{quote(json.dumps(m))}::jsonb,'{fp}',{quote(json.dumps(snapshot))}::jsonb,'{digest or m['submissionDigest']}');"
 denied(review({**mutation,'reviewerAgentId':'plato'}),'REVIEWER_CHANGED');denied(review(mutation,snapshot=[]),'SNAPSHOT_DRIFT');denied(review(mutation,digest='b'*64),'DIGEST_MISMATCH')
 # Force second command failure with a preexisting original-key conflict after
 # first write? transaction-level SQL errors must leave no added evidence.
 before=sql('select count(*) from observatory_work_item_evidence;');before_operations=sql('select count(*) from observatory_agent_work_item_operations;')
 sql("create function fail_done() returns trigger language plpgsql as $$begin if new.state='done' then raise exception 'FORCED_SECOND_WRITE_FAILURE';end if;return new;end$$;create trigger fail_done before update on observatory_work_items for each row execute function fail_done();")
 denied(review(mutation),'FORCED_SECOND_WRITE_FAILURE');assert sql('select count(*) from observatory_work_item_evidence;')==before;assert sql('select count(*) from observatory_agent_work_item_operations;')==before_operations
 sql('drop trigger fail_done on observatory_work_items;');first=json.loads(sql(review(mutation)));assert first['workItem']['state']=='done' and first['workItem']['version']==5
 replay=json.loads(sql(review(mutation,snapshot=[])));assert replay==first
 denied(review(mutation,fp='b'*64),'IDEMPOTENCY_CONFLICT')
 # Rework uses the actual supported review->in_progress transition.
 sql(f"update observatory_work_items set state='review',version=8 where id='{item}';")
 fresh=next(i for i in context('main',True)['items'] if i['id']==item);m2={**mutation,'decision':'rework','expectedVersion':8,'idempotencyKey':'test-review-2','evidenceUrl':'https://example.com/review-2'};m2['submissionDigest']=hashlib.sha256(json.dumps({'id':item,'version':8,'evidence':fresh['evidence']},sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
 result=json.loads(sql(review(m2,snapshot=fresh['evidence'])));assert result['workItem']['state']=='in_progress'
 denied(f"set request.jwt.claim.role='authenticated';select read_concerto_execution_context('main',true,'shared/demo','{item}');",'FORBIDDEN')
 # Exact task custody tests use real claims table + real renew/complete SQL.
 sql(f"update observatory_work_items set state='ready',version=20,owner_id=gen_random_uuid() where id='{item}';")
 claim_body={'expectedVersion':20,'expectedPlanRevision':1,'idempotencyKey':'claim-1'}
 def custody(kind,m,actor='plato',fp='c'*64):return f"select apply_concerto_execution_custody('{actor}',false,'shared/demo','{item}','{kind}',{quote(json.dumps(m))}::jsonb,'{fp}');"
 # blocked dependency must not produce a lease.
 plan['tasks'][0]['dependsOn']=[other];sql(f"update concerto_milestone_plans set plan={quote(json.dumps(plan))}::jsonb;")
 denied(custody('claim',claim_body),'DEPENDENCIES_NOT_DONE')
 sql(f"update observatory_work_items set state='done' where id='{other}';")
 denied(custody('claim',{**claim_body,'expectedVersion':19}),'VERSION_CONFLICT')
 denied(custody('claim',claim_body,actor='main'),'FORBIDDEN')
 sql(f"update observatory_work_items set agent_claim_enabled=false,claim_approved_by=null,claim_approved_at=null where id='{item}';")
 denied(custody('claim',claim_body),'CLAIM_NOT_ELIGIBLE')
 sql(f"update observatory_work_items set agent_claim_enabled=true,claim_approved_by=gen_random_uuid(),claim_approved_at=now() where id='{item}';")
 leased=json.loads(sql(custody('claim',claim_body)));assert leased['workItemVersion']==21
 assert json.loads(sql(custody('claim',claim_body)))==leased
 denied(custody('claim',{**claim_body,'expectedVersion':21,'idempotencyKey':'duplicate-claim'}),'CLAIM_CONFLICT')
 cid=leased['claim']['id'];renew={'expectedVersion':21,'expectedPlanRevision':1,'idempotencyKey':'renew-1','previousClaimId':cid,'expectedClaimVersion':1,'progress':'Build complete; tests remain'}
 renewed=json.loads(sql(custody('claim',renew)));assert renewed['claim']['version']==2
 progress_now=next(i for i in context('plato')['items'] if i['id']==item)['progress'];assert progress_now[-1]['progress']=='Build complete; tests remain'
 sql(f"insert into observatory_work_item_events(id,created_at,work_item_id,event_type,agent_id,data) values('00000000-0000-4000-8000-000000000001','2000-01-01','{item}','updated','plato','{{\"action\":\"execution_checkpoint\",\"progress\":\"Stale progress\"}}'::jsonb);")
 same={**renew,'expectedClaimVersion':2,'idempotencyKey':'renew-same'};json.loads(sql(custody('claim',same)))
 progress_same=next(i for i in context('plato')['items'] if i['id']==item)['progress'];assert progress_same[-1]['progress']==progress_now[-1]['progress']
 changed={**renew,'expectedClaimVersion':3,'idempotencyKey':'renew-changed','progress':'Ready for review'};json.loads(sql(custody('claim',changed)))
 progress_changed=next(i for i in context('plato')['items'] if i['id']==item)['progress'];assert progress_changed[-1]['progress']=='Ready for review' and progress_changed[0]['progress']=='Stale progress'
 submit={'expectedVersion':21,'claimId':cid,'expectedClaimVersion':4,'summary':'Artifact ready','artifactSha256':'d'*64,'evidenceUrl':'https://example.com/immutable-build','idempotencyKey':'submit-1'}
 denied(custody('submit',{**submit,'artifactSha256':''}),'FORBIDDEN')
 before_submit_evidence=sql(f"select count(*) from observatory_work_item_evidence where work_item_id='{item}';")
 sql("create function fail_artifact_bind() returns trigger language plpgsql as $$begin if new.label like 'Artifact SHA-256:%' then raise exception 'FORCED_ARTIFACT_BIND_FAILURE';end if;return new;end$$;create trigger fail_artifact_bind before update on observatory_work_item_evidence for each row execute function fail_artifact_bind();")
 denied(custody('submit',submit),'FORCED_ARTIFACT_BIND_FAILURE')
 assert sql(f"select count(*) from observatory_work_item_evidence where work_item_id='{item}';")==before_submit_evidence
 assert sql(f"select status from observatory_work_item_claims where id='{cid}';").strip()=='active'
 assert sql(f"select version from observatory_work_items where id='{item}';").strip()=='21'
 sql('drop trigger fail_artifact_bind on observatory_work_item_evidence;')
 submitted=json.loads(sql(custody('submit',submit)));assert submitted['workItemVersion']==22 and submitted['workItem']['state']=='review' and 'd'*64 in submitted['evidence']['label']
 assert sql(f"select count(*) from observatory_work_item_evidence where work_item_id='{item}' and url='https://example.com/immutable-build' and removed_at is null;").strip()=='1'
 assert sql(f"select data->'after'->>'id' from observatory_work_item_events where work_item_id='{item}' and data->>'action'='execution_submission_artifact';").strip()==submitted['evidence']['id']
 assert json.loads(sql(custody('submit',submit)))==submitted
 # Authenticated owner/executor cannot self-accept even with owner flag.
 fresh=next(i for i in context('alfred')['items'] if i['id']==item)
 m3={**mutation,'expectedVersion':22,'decision':'rework','idempotencyKey':'review-rework-3','evidenceUrl':'https://example.com/review-3'};m3['submissionDigest']=hashlib.sha256(json.dumps({'id':item,'version':22,'evidence':fresh['evidence']},sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
 denied(review(m3,snapshot=fresh['evidence']).replace("'alfred',false","'plato',true"),'REVIEWER_CHANGED')
 reworked=json.loads(sql(review(m3,snapshot=fresh['evidence'])));assert reworked['workItem']['version']==24
 next_lease=json.loads(sql(custody('claim',{'expectedVersion':24,'expectedPlanRevision':1,'idempotencyKey':'rework-claim'})));assert next_lease['workItemVersion']==24
 sql(f"update observatory_work_item_claims set lease_expires_at=now()-interval '1 second' where id='{next_lease['claim']['id']}';")
 denied(custody('claim',{'expectedVersion':24,'expectedPlanRevision':1,'idempotencyKey':'expired-renew','previousClaimId':next_lease['claim']['id'],'expectedClaimVersion':1}),'CLAIM_EXPIRED')
 denied(custody('claim',{'expectedVersion':24,'expectedPlanRevision':1,'idempotencyKey':'expired-reclaim'}),'CLAIM_CONFLICT')
 assert sql(f"select status from observatory_work_item_claims where id='{next_lease['claim']['id']}';").strip()=='active'
 print(json.dumps({'result':'pass','assertions':['participant read','nonparticipant denied','other-task rich fields redacted','reviewer equality','snapshot drift','digest mismatch','second-write failure atomic rollback','accept','exact replay','idempotency collision','rework','non-service denied','dependencies required','exact-task claim','lease renewal checkpoint','claim conflict','stale CAS','submit review not done','artifact SHA recorded','submit exact replay','owner self-accept denied','authenticated rework custody','expired lease never reclaimed','generic owner-assignee planned done denied','unplanned legacy done preserved','progress ordered same/changed','active URL uniqueness preserved','artifact SHA row identity/audit','artifact relabel failure rolls back completion'],'table_fixture':'minimal item/event tables with original claim-policy constraints, original full claims table and actual command/renew/complete functions','production_access':False},indent=2))
finally:
 subprocess.run(['docker','rm','--force',container],check=True,stdout=subprocess.DEVNULL)
