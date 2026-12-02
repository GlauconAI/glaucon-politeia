'use server';
import { revalidatePath } from 'next/cache';
import { getCurrentObservatoryAdmin } from '@/lib/observatory/admin-auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createObservatoryRepository, type ObservatoryRepositoryClient } from '@/lib/observatory/repository';
import { MilestonePlanSchema, validateMilestonePlan } from '@/lib/observatory/concerto-planning';
import { loadObservatoryOverviewState } from '@/lib/observatory/dashboard-state';
export async function saveMilestonePlan(_previous:{message:string;version?:number},form:FormData):Promise<{message:string;version?:number}> {
 try {
  if(!await getCurrentObservatoryAdmin())return {version:_previous.version,message:'需要管理员权限'};
  const parsed=MilestonePlanSchema.safeParse(JSON.parse(String(form.get('plan'))));
  const version=Number(form.get('version'));
  if(!parsed.success || !Number.isSafeInteger(version) || version<0)return {version:_previous.version,message:'规划内容或版本无效'};
  const overview=await loadObservatoryOverviewState();
  if(overview.status!=='ready' || !overview.snapshot.agents.some(a=>a.id===parsed.data.ownerAgentId) || parsed.data.tasks.some(t=>!overview.snapshot.agents.some(a=>a.id===t.reviewerAgentId))) return {version:_previous.version,message:'负责人或复核人不在当前 Agent 清单'};
  const client=await createSupabaseServerClient();
  const repository=createObservatoryRepository(client as unknown as ObservatoryRepositoryClient);
  const [items,versions]=await Promise.all([repository.listWorkItems(),repository.listProjectVersions()]);
  const errors=validateMilestonePlan(parsed.data,items.map(item=>({...item,project_key:item.project_key??versions.find(v=>v.id===item.project_version_id)?.project_key??item.project_ref})));
  if(errors.length)return {version:_previous.version,message:errors.join('；')};
  const {data,error}=await client.rpc('save_concerto_milestone_plan',{p_plan:parsed.data,p_expected_version:version});
  if(error)return {version:_previous.version,message:/VERSION_CONFLICT/.test(error.message)?'规划已被修改，请刷新后重试':/TASK_ACTIVE/.test(error.message)?'包含执行中、领取中或复核中的任务，请等待安全结束':/MILESTONE_BINDING_CONFLICT|TASK_ALREADY_PLANNED/.test(error.message)?'任务已属于另一份 milestone 规划，请先核对归属':'保存失败，未确认写入；请刷新核对，不要盲目重复提交'};
  revalidatePath('/work-tracker/planning');return {message:'规划已保存',version:Number(data)};
 } catch {return {version:_previous.version,message:'规划服务暂不可用；未确认保存，请刷新核对'};}
}
