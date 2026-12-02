import { describe, expect, it } from 'vitest';
import { validateMilestonePlan, summarizeMilestone } from '../lib/observatory/concerto-planning';
const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const items = [{id:a, project_key:'shared/demo', assigned_agent_id:'plato', state:'done'}, {id:b, project_key:'shared/demo', assigned_agent_id:'plato', state:'ready'}];
const plan = {projectKey:'shared/demo', milestoneRef:'M1', title:'交付', goal:'可用', acceptanceCriteria:'真实验证', ownerAgentId:'plato', tasks:[{itemId:a, reviewerAgentId:'socrates', dependsOn:[]},{itemId:b, reviewerAgentId:'socrates', dependsOn:[a]}]};
describe('milestone planning', () => {
 it('uses Work Item states to release successors', () => {expect(validateMilestonePlan(plan,items)).toEqual([]);expect(summarizeMilestone(plan,items)).toEqual({done:1,total:2,complete:false,executableIds:[b]});});
 it('rejects dangling references', () => {expect(validateMilestonePlan({...plan,tasks:[{...plan.tasks[0],dependsOn:[b]}]},items).length).toBeGreaterThan(0);});
 it('rejects cycles', () => {expect(validateMilestonePlan({...plan,tasks:[{...plan.tasks[0],dependsOn:[b]},plan.tasks[1]]},items)).toContain('任务依赖存在环');});
 it('rejects self-review and cross-project tasks', () => {expect(validateMilestonePlan({...plan,tasks:[{...plan.tasks[0],reviewerAgentId:'plato'}]},items).length).toBeGreaterThan(0);expect(validateMilestonePlan(plan,[{...items[0],project_key:'shared/other'},items[1]]).length).toBeGreaterThan(0);});
 it('never treats review as completed or releases blocked prerequisites', () => {const rows=items.map(i=>({...i,state:'review'}));expect(summarizeMilestone(plan,rows).complete).toBe(false);expect(summarizeMilestone(plan,rows).executableIds).toEqual([]);});
 it('fails closed for unavailable task records', () => {expect(summarizeMilestone(plan,[]).complete).toBe(false);expect(summarizeMilestone(plan,[]).executableIds).toEqual([]);});
});
