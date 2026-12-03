import {z} from 'zod';
import {authenticateAgentClaimRequest,AgentClaimAuthError} from './agent-claim-auth';
import {MilestonePlanSchema,validateMilestonePlan,type MilestonePlan,type PlanningItem} from './concerto-planning';
import {normalizeRegistryOwnerAgentId} from './agent-work-item-api';
import {defaultSnapshotRouteDependencies} from '@/app/api/concerto/project-work-snapshot/route';
import {jsonResponse,readBoundedJson} from '@/app/api/dashboard/work-items/claims/route';
import {createSupabaseAdminClient} from '@/lib/supabase/admin';
import {createMilestonePlanRepository} from './milestone-plan-repository';
export interface MilestonePlanDependencies{
 keyConfiguration():string|undefined;
 projects:typeof defaultSnapshotRouteDependencies.projects;
 repository():{
  read(projectKey:string):Promise<{plan:MilestonePlan;version:number}[]>;
  items(projectKey:string):Promise<PlanningItem[]>;
  save(input:{agentId:string;isProjectOwner:boolean;plan:MilestonePlan;expectedVersion:number}):Promise<{version:number}>;
 };
}
const mutationSchema=z.strictObject({plan:MilestonePlanSchema,expectedVersion:z.number().int().min(0)});
const querySchema=z.strictObject({projectKey:z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/u)});
export function createMilestonePlanHandlers(dependencies:MilestonePlanDependencies){
 async function authorize(request:Request,projectKey:string,write=false){
  const {agentId}=authenticateAgentClaimRequest(request.headers.get('authorization'),dependencies.keyConfiguration());
  const context=await dependencies.projects();const project=context.projects.find(p=>p.projectKey===projectKey);
  if(!project||(write&&['retired','archived'].includes(project.status))||normalizeRegistryOwnerAgentId(project.owner)!==agentId)throw new Error('FORBIDDEN');
  return {agentId,context};
 }
 function error(e:unknown){
  if(e instanceof AgentClaimAuthError)return jsonResponse({error:e.code==='UNAUTHORIZED'?'UNAUTHORIZED':'UNAVAILABLE'},e.code==='UNAUTHORIZED'?401:503);
  const message=e instanceof Error?e.message:'';
  if(message==='FORBIDDEN')return jsonResponse({error:'FORBIDDEN'},403);
  if(['VERSION_CONFLICT','TASK_ACTIVE','TASK_ALREADY_PLANNED','MILESTONE_BINDING_CONFLICT','VERSION_MILESTONE_CONFLICT','MILESTONE_ACCEPTANCE_REQUIRED','MILESTONE_TASKS_INCOMPLETE'].includes(message))return jsonResponse({error:message},409);
  return jsonResponse({error:'UNAVAILABLE'},503);
 }
 return {
  async GET(request:Request){try{
   // Authenticate before parsing or revealing any project data.
   authenticateAgentClaimRequest(request.headers.get('authorization'),dependencies.keyConfiguration());
   const params=new URL(request.url).searchParams;const parsed=querySchema.safeParse(Object.fromEntries(params));
   if(!parsed.success||[...params.keys()].some(k=>params.getAll(k).length!==1))return jsonResponse({error:'INVALID_REQUEST'},400);
   await authorize(request,parsed.data.projectKey);
   return jsonResponse({plans:await dependencies.repository().read(parsed.data.projectKey)},200);
  }catch(e){return error(e);}},
  async POST(request:Request){try{
   authenticateAgentClaimRequest(request.headers.get('authorization'),dependencies.keyConfiguration());
   const parsed=mutationSchema.safeParse(await readBoundedJson(request));
   if(!parsed.success)return jsonResponse({error:'INVALID_REQUEST'},400);
   const {plan,expectedVersion}=parsed.data;const {agentId,context}=await authorize(request,plan.projectKey,true);
   if(!context.agentIds.includes(plan.ownerAgentId)||plan.tasks.some(t=>!context.agentIds.includes(t.reviewerAgentId)))return jsonResponse({error:'INVALID_REQUEST'},400);
   const repository=dependencies.repository();const issues=validateMilestonePlan(plan,await repository.items(plan.projectKey));
   if(issues.length)return jsonResponse({error:'INVALID_REQUEST',issues},400);
   return jsonResponse(await repository.save({agentId,isProjectOwner:true,plan,expectedVersion}),200);
  }catch(e){return error(e);}},
 };
}
export const defaultMilestonePlanDependencies:MilestonePlanDependencies={
 keyConfiguration:defaultSnapshotRouteDependencies.keyConfiguration,projects:defaultSnapshotRouteDependencies.projects,
 repository:()=>createMilestonePlanRepository(createSupabaseAdminClient()),
};
