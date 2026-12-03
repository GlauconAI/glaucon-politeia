import {z} from 'zod';
import {MilestonePlanSchema,summarizeMilestone,validateMilestonePlan} from './concerto-planning';
import {validateMilestoneWorkSnapshot} from './project-work-snapshot';
const Plans=z.strictObject({plans:z.array(z.strictObject({plan:MilestonePlanSchema,version:z.number().int().positive()}))});
type Request=(input:{method:string;path:string;query:Record<string,string>;token:string})=>Promise<unknown>;
/** Read-only adapter for Contrappunto's existing authenticated Concerto client.
 * Candidates are not dispatch authority. The executor must revalidate and claim
 * the exact Work Item version at its existing write boundary. No state sidecar.
 */
export async function readMilestoneWork(request:Request,input:{projectKey:string;milestoneRef:string;token:string}){
 const args={method:'GET',query:{projectKey:input.projectKey},token:input.token};
 const readPlan=async()=>{
  const result=Plans.parse(await request({...args,path:'/api/concerto/milestone-plans'}));
  if(result.plans.some(p=>p.plan.projectKey!==input.projectKey))throw new Error('PROJECT_MISMATCH');
  const matches=result.plans.filter(p=>p.plan.milestoneRef===input.milestoneRef);
  if(matches.length!==1)throw new Error('MILESTONE_NOT_FOUND');return matches[0];
 };
 const before=await readPlan();
 const snapshot=validateMilestoneWorkSnapshot(await request({...args,path:'/api/concerto/project-work-snapshot',query:{...args.query,schemaVersion:'milestone'}}),input.projectKey);
 const after=await readPlan();
 if(before.version!==after.version||JSON.stringify(before.plan)!==JSON.stringify(after.plan))throw new Error('PLAN_DRIFT');
 const items=snapshot.items.map(i=>({...i,assigned_agent_id:i.assigned_agent_id??''}));
 if(before.plan.tasks.some(t=>items.find(i=>i.id===t.itemId)?.milestone_ref!==input.milestoneRef))throw new Error('MILESTONE_MEMBERSHIP_DRIFT');
 const issues=validateMilestonePlan(before.plan,items);
 if(issues.length)throw new Error('INVALID_MILESTONE');
 const summary=summarizeMilestone(before.plan,items);
 return {projectKey:input.projectKey,milestoneRef:input.milestoneRef,milestoneRevision:before.version,
 snapshotRevision:snapshot.snapshot_revision,plan:before.plan,
 items:items.filter(i=>before.plan.tasks.some(t=>t.itemId===i.id)),
 executableIds:summary.executableIds,tasksComplete:summary.complete,milestoneComplete:before.plan.status==='done'&&summary.complete};
}
