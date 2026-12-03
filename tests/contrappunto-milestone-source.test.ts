import {it,expect,vi} from 'vitest';
import {readMilestoneWork} from '../lib/observatory/contrappunto-milestone-source';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const plan={projectKey:'shared/demo',milestoneRef:'M4',title:'测试',goal:'可用',acceptanceCriteria:'独立验收',ownerAgentId:'main',tasks:[{itemId:a,reviewerAgentId:'main',dependsOn:[]},{itemId:b,reviewerAgentId:'main',dependsOn:[a]}]};
function setup(){const snapshot={schema_version:'concerto-milestone-work-snapshot-v1',project_key:'shared/demo',snapshot_revision:'a'.repeat(32),snapshot_as_of:'2026-12-02T12:00:00Z',total_count:2,page_count:1,complete:true,next_cursor:null,items:[a,b].map((id,n)=>({id,milestone_ref:'M4',version:1,state:n?'ready':'done',project_key:'shared/demo',project_version_id:null,version_binding_kind:null,plan_revision:null,stage_id:null,work_package_id:null,assigned_agent_id:'plato',owner_id:null,updated_at:'2026-12-02T12:00:00Z'}))};const request=vi.fn(async({path}:{path:string})=>path.endsWith('milestone-plans')?{plans:[{plan,version:2}]}:snapshot);return {snapshot,request};}
it('reads same-phase work across releases and returns candidates, never stage completion authority',async()=>{const t=setup();const r=await readMilestoneWork(t.request,{projectKey:'shared/demo',milestoneRef:'M4',token:'test'});expect(r.executableIds).toEqual([b]);expect(r.milestoneComplete).toBe(false);expect(r.milestoneRevision).toBe(2);expect(t.request.mock.calls.every(([arg])=>arg.path.startsWith('/api/concerto/'))).toBe(true);});
it('does not treat all tasks done as milestone acceptance or release work in review',async()=>{const t=setup();t.snapshot.items[1].state='done';const r=await readMilestoneWork(t.request,{projectKey:'shared/demo',milestoneRef:'M4',token:'test'});expect(r.tasksComplete).toBe(true);expect(r.milestoneComplete).toBe(false);expect(r.executableIds).toEqual([]);});
it('fails closed on missing tasks and changed planning revisions',async()=>{const t=setup();t.snapshot.items.pop();t.snapshot.total_count=1;await expect(readMilestoneWork(t.request,{projectKey:'shared/demo',milestoneRef:'M4',token:'test'})).rejects.toThrow();const t2=setup();let reads=0;t2.request.mockImplementation(async({path})=>path.endsWith('milestone-plans')?{plans:[{plan,version:++reads}]}:t2.snapshot);await expect(readMilestoneWork(t2.request,{projectKey:'shared/demo',milestoneRef:'M4',token:'test'})).rejects.toThrow('PLAN_DRIFT');});

it('reports accepted milestone only with the stored explicit acceptance decision',async()=>{
 const t=setup();t.snapshot.items[1].state='done';
 t.request.mockImplementation(async({path})=>path.endsWith('milestone-plans')?{plans:[{plan:{...plan,status:'done',acceptanceEvidenceRef:'docs/M4-acceptance.md'},version:3}]}:t.snapshot);
 expect((await readMilestoneWork(t.request,{projectKey:'shared/demo',milestoneRef:'M4',token:'test'})).milestoneComplete).toBe(true);
});

it('rejects a task moved to another canonical milestone after the plan was saved',async()=>{
 const t=setup();t.snapshot.items[1].milestone_ref='M5';
 await expect(readMilestoneWork(t.request,{projectKey:'shared/demo',milestoneRef:'M4',token:'test'})).rejects.toThrow('MILESTONE_MEMBERSHIP_DRIFT');
});
