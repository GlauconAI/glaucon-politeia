import {it,expect,vi} from 'vitest';
import {createMilestonePlanHandlers} from '../lib/observatory/milestone-plan-route';
import {createHash} from 'node:crypto';
const token='test-only-owner-token';
const plan={projectKey:'shared/demo',milestoneRef:'M4',title:'交付',goal:'目标',acceptanceCriteria:'通过',ownerAgentId:'main',tasks:[{itemId:'11111111-1111-4111-8111-111111111111',reviewerAgentId:'main',dependsOn:[]}]};
function setup(owner='main'){
 const repository={read:vi.fn().mockResolvedValue([{plan,version:1}]),save:vi.fn().mockResolvedValue({version:2}),items:vi.fn().mockResolvedValue([{id:plan.tasks[0].itemId,project_key:'shared/demo',assigned_agent_id:'plato',state:'ready'}])};
 const handlers=createMilestonePlanHandlers({keyConfiguration:()=>JSON.stringify([{agentId:'main',tokenSha256:createHash('sha256').update(token).digest('hex')}]),projects:async()=>({projects:[{projectKey:'shared/demo',owner,status:'active',title:'Demo'}],agentIds:['main','plato']}),repository:()=>repository});
 const request=(body:unknown,auth=true)=>new Request('http://localhost/api/concerto/milestone-plans',{method:'POST',headers:{'content-type':'application/json',...(auth?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
 return {handlers,repository,request};
}
it('requires existing Agent authentication before reading or writing plans',async()=>{const t=setup();expect((await t.handlers.POST(t.request({plan,expectedVersion:1},false))).status).toBe(401);expect(t.repository.save).not.toHaveBeenCalled();});
it('only permits the current Registry project owner to maintain planning',async()=>{const t=setup('alfred');expect((await t.handlers.POST(t.request({plan,expectedVersion:1}))).status).toBe(403);expect(t.repository.save).not.toHaveBeenCalled();});
it('binds mutation to authenticated actor and the expected planning revision',async()=>{const t=setup();const r=await t.handlers.POST(t.request({plan,expectedVersion:1}));expect(r.status).toBe(200);expect(t.repository.save).toHaveBeenCalledWith({agentId:'main',isProjectOwner:true,plan,expectedVersion:1});});
it('rejects cycles, fake agents and null concurrency versions before writing',async()=>{for(const body of [{plan,expectedVersion:null},{plan:{...plan,ownerAgentId:'unknown'},expectedVersion:1},{plan:{...plan,tasks:[{...plan.tasks[0],dependsOn:[plan.tasks[0].itemId]}]},expectedVersion:1}]){const t=setup();expect((await t.handlers.POST(t.request(body))).status).toBe(400);expect(t.repository.save).not.toHaveBeenCalled();}});
it('does not leak another project through GET',async()=>{const t=setup('plato');const r=await t.handlers.GET(new Request('http://localhost/api/concerto/milestone-plans?projectKey=shared/demo',{headers:{authorization:`Bearer ${token}`}}));expect(r.status).toBe(403);expect(t.repository.read).not.toHaveBeenCalled();});
