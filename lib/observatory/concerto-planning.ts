import { z } from 'zod';
const agent = z.string().regex(/^[a-z][a-z0-9-]*$/u);
export const MilestonePlanSchema = z.strictObject({
 projectKey:z.string().min(1).max(160), milestoneRef:z.string().trim().min(1).max(160),
 title:z.string().trim().min(1).max(200), goal:z.string().trim().min(1).max(4000),
 status:z.enum(['planned','active','review','done']).optional(),
 acceptanceEvidenceRef:z.string().trim().min(1).max(4000).optional(),
 acceptanceCriteria:z.string().trim().min(1).max(4000), ownerAgentId:agent,
 tasks:z.array(z.strictObject({itemId:z.uuid(),reviewerAgentId:agent,dependsOn:z.array(z.uuid()).max(200)})).min(0).max(200),
}).refine(p=>p.status!=='done'||(p.tasks.length>0&&Boolean(p.acceptanceEvidenceRef)),{message:'Milestone 完成需要非空任务和整体验收证据',path:['status']});
export type MilestonePlan = z.infer<typeof MilestonePlanSchema>;
export type PlanningItem = {id:string;project_key:string|null;project_ref?:string|null;assigned_agent_id:string;state:string};
export function validateMilestonePlan(plan:MilestonePlan, items:PlanningItem[]):string[] {
 const errors:string[]=[]; const rows=new Map(items.map(i=>[i.id,i])); const tasks=new Map(plan.tasks.map(t=>[t.itemId,t]));
 if(tasks.size!==plan.tasks.length) errors.push('任务重复');
 for(const task of plan.tasks){const item=rows.get(task.itemId);
  if(!item || (item.project_key??item.project_ref)!==plan.projectKey) errors.push('任务不存在或不属于本项目');
  if(item?.assigned_agent_id===task.reviewerAgentId) errors.push('执行人与复核人必须不同');
  if(new Set(task.dependsOn).size!==task.dependsOn.length) errors.push('前置任务重复');
  if(task.dependsOn.some(id=>id===task.itemId || !tasks.has(id))) errors.push('前置任务必须是本 milestone 的其他任务');
 }
 const visiting=new Set<string>(); const visited=new Set<string>();
 function visit(id:string):boolean {if(visiting.has(id))return true;if(visited.has(id))return false;visiting.add(id);for(const dep of tasks.get(id)?.dependsOn??[])if(visit(dep))return true;visiting.delete(id);visited.add(id);return false;}
 if(plan.tasks.some(t=>visit(t.itemId)))errors.push('任务依赖存在环');
 if(plan.status==='done'&&(!plan.tasks.length||!plan.acceptanceEvidenceRef||plan.tasks.some(t=>rows.get(t.itemId)?.state!=='done')))errors.push('Milestone 完成需要全部任务完成及整体验收证据');
 return [...new Set(errors)];
}
export function summarizeMilestone(plan:MilestonePlan,items:PlanningItem[]){
 const rows=new Map(items.map(i=>[i.id,i])); const done=plan.tasks.filter(t=>rows.get(t.itemId)?.state==='done').length;
 const valid=validateMilestonePlan(plan,items).length===0;
 return {done,total:plan.tasks.length,complete:valid && plan.tasks.length>0 && done===plan.tasks.length,
 executableIds:valid ? plan.tasks.filter(t=>['ready','reopened'].includes(rows.get(t.itemId)?.state??'') && t.dependsOn.every(id=>rows.get(id)?.state==='done')).map(t=>t.itemId):[]};
}
