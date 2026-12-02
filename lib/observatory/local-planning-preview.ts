import type {MilestonePlan,PlanningItem} from './concerto-planning';
export function localPlanningPreviewEnabled(env:Record<string,string|undefined>){return env.NODE_ENV==='development'&&env.CONCERTO_LOCAL_PREVIEW==='1';}
const taskId=(n:number)=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
export const previewAgents=['socrates','plato','aristotle','herodotus'];
const definitions=[
 {ref:'M1',title:'M1 · 规划能力',goal:'把一次交付的任务、负责人和依赖记录在 Concerto。',tasks:[['明确规划与验收','socrates','done',[]],['规划页面实现','plato','review',[0]],['准备验证案例','aristotle','done',[0]],['集成验证','plato','waiting',[1,2]],['独立验收','socrates','ready',[3]]]},
 {ref:'M2',title:'M2 · 执行接入',goal:'让任务按依赖执行，提前退出后接回同一任务。',tasks:[['确认读取与回写接口','plato','done',[]],['统一执行循环','plato','in_progress',[0]],['准备恢复测试','aristotle','ready',[0]],['串并行闭环验证','plato','waiting',[1,2]],['独立复核','socrates','ready',[3]]]},
] as const;
export const previewItems:(PlanningItem&{title:string})[]=definitions.flatMap((phase,p)=>phase.tasks.map((t,i)=>({id:taskId(p*10+i+1),title:t[0],project_key:'shared/concerto-demo',assigned_agent_id:t[1],state:t[2]})));
export const previewPlans:{plan:MilestonePlan;version:number}[]=definitions.map((phase,p)=>({version:1,plan:{projectKey:'shared/concerto-demo',milestoneRef:phase.ref,title:phase.title,goal:phase.goal,acceptanceCriteria:'交付物和必要验证齐全，并通过独立复核。',ownerAgentId:'socrates',tasks:phase.tasks.map((t,i)=>({itemId:taskId(p*10+i+1),reviewerAgentId:t[1]==='socrates'?'aristotle':'socrates',dependsOn:t[3].map(n=>taskId(p*10+n+1))}))}}));
