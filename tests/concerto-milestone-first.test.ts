import {expect,it} from 'vitest';
import {resolveMilestoneRef,milestoneOptions,deliveryVersions} from '../lib/observatory/milestone-organization';
import {MilestonePlanSchema} from '../lib/observatory/concerto-planning';
const plans=[{projectKey:'shared/a',milestoneRef:'M4',title:'外测',itemIds:['a','b']}];
it('groups independent of release version and never overrides an explicit milestone',()=>{
 expect(resolveMilestoneRef({id:'a',milestone_ref:null},'shared/a',plans)).toBe('M4');
 expect(resolveMilestoneRef({id:'a',milestone_ref:'M3'},'shared/a',plans)).toBe('M3');
 expect(resolveMilestoneRef({id:'a',milestone_ref:null},'shared/b',plans)).toBeNull();
});
it('keeps the saved milestone title and sorts phase numbers naturally',()=>{
 expect(milestoneOptions('shared/a',[{id:'a',milestone_ref:'M4'},{id:'x',milestone_ref:'M10'},{id:'y',milestone_ref:'M2'}],plans)).toEqual([{ref:'M2',title:'M2'},{ref:'M4',title:'外测'},{ref:'M10',title:'M10'}]);
});
it('lists many deliveries for a phase, excluding backlog and foreign projects',()=>{
 const rows=[{id:'1',project_key:'shared/a',milestone_ref:'M4',is_backlog:false},{id:'2',project_key:'shared/a',milestone_ref:'M4',is_backlog:false},{id:'3',project_key:'shared/a',milestone_ref:'M4',is_backlog:true},{id:'4',project_key:'shared/b',milestone_ref:'M4',is_backlog:false}];
 expect(deliveryVersions(rows,'shared/a','M4').map(v=>v.id)).toEqual(['1','2']);
});
it('allows a milestone goal before task decomposition without assigning a fake version',()=>{
 expect(MilestonePlanSchema.safeParse({projectKey:'shared/a',milestoneRef:'M5',title:'未来阶段',goal:'目标',acceptanceCriteria:'验收',ownerAgentId:'main',tasks:[]}).success).toBe(true);
});
it('requires explicit milestone acceptance evidence rather than auto-closing on task counts',()=>{
 const base={projectKey:'shared/a',milestoneRef:'M5',title:'目标',goal:'目标',acceptanceCriteria:'验收',ownerAgentId:'main',tasks:[]};
 expect(MilestonePlanSchema.safeParse({...base,status:'done'}).success).toBe(false);
 expect(MilestonePlanSchema.safeParse({...base,status:'active'}).success).toBe(true);
});
