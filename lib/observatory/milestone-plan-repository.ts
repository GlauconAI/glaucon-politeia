import 'server-only';
import {MilestonePlanSchema,type MilestonePlan,type PlanningItem} from './concerto-planning';
import {validateProjectWorkSnapshot} from './project-work-snapshot';
interface Client {rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string}|null}>}
export function createMilestonePlanRepository(client:Client){
 async function call(name:string,args:Record<string,unknown>){const {data,error}=await client.rpc(name,args);if(error){const code=['FORBIDDEN','VERSION_CONFLICT','TASK_ACTIVE','TASK_ALREADY_PLANNED','MILESTONE_BINDING_CONFLICT','VERSION_MILESTONE_CONFLICT','MILESTONE_ACCEPTANCE_REQUIRED','MILESTONE_TASKS_INCOMPLETE'].find(c=>error.message.includes(c));throw new Error(code??'UNAVAILABLE');}return data;}
 return {
  async read(projectKey:string):Promise<{plan:MilestonePlan;version:number}[]>{const data=await call('read_concerto_milestone_plans_as_agent',{p_project_key:projectKey});if(!Array.isArray(data))throw new Error('UNAVAILABLE');return data.map(row=>{const r=row as {plan:unknown;version:unknown};if(!Number.isSafeInteger(r.version)||Number(r.version)<1)throw new Error('UNAVAILABLE');return {plan:MilestonePlanSchema.parse(r.plan),version:Number(r.version)};});},
  async items(projectKey:string):Promise<PlanningItem[]>{const snapshot=validateProjectWorkSnapshot(await call('read_observatory_project_work_snapshot',{p_project_key:projectKey}),projectKey);return snapshot.items.map(i=>({id:i.id,project_key:i.project_key,assigned_agent_id:i.assigned_agent_id??'',state:i.state}));},
  async save({agentId,isProjectOwner,plan,expectedVersion}:{agentId:string;isProjectOwner:boolean;plan:MilestonePlan;expectedVersion:number}){const data=await call('save_concerto_milestone_plan_as_agent',{p_agent_id:agentId,p_is_project_owner:isProjectOwner,p_plan:plan,p_expected_version:expectedVersion});if(!Number.isSafeInteger(data)||Number(data)<1)throw new Error('UNAVAILABLE');return {version:Number(data)};},
 };
}
