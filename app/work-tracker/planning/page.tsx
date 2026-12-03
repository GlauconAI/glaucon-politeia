import {buildWorkTrackerHref} from '@/lib/observatory/work-tracker-navigation';
import { redirect } from 'next/navigation';
import { getCurrentObservatoryAdmin } from '@/lib/observatory/admin-auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createObservatoryRepository,type ObservatoryRepositoryClient } from '@/lib/observatory/repository';
import { loadObservatoryOverviewState } from '@/lib/observatory/dashboard-state';
import { MilestonePlanSchema } from '@/lib/observatory/concerto-planning';
import { MilestonePlanner } from '@/components/observatory/MilestonePlanner';
export const dynamic='force-dynamic';
export default async function PlanningPage({searchParams=Promise.resolve({})}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}={}){
 const params=await searchParams;
 const value=(key:string)=>{const v=params[key];return Array.isArray(v)?v[0]:v;};
 const projectKey=value('project'), milestoneRef=value('milestone'), projectVersionId=value('version');
 const view=value('view')==='completed'?'completed':'active';
 const backHref=buildWorkTrackerHref({projectKey,projectVersionId,milestoneRef,view});
 if(!await getCurrentObservatoryAdmin())redirect('/auth?redirectTo=/work-tracker/planning');
 const data=await loadPlanning();
 if(!data)return <section><h1>Milestone 规划</h1><p role="alert">规划服务暂不可用，请稍后重试。</p></section>;
 const plans=data.plans.filter(saved=>(!projectKey||saved.plan.projectKey===projectKey)&&(!milestoneRef||milestoneRef==='all'||saved.plan.milestoneRef===milestoneRef)&&(!projectVersionId||projectVersionId==='all'||saved.plan.tasks.some(t=>data.items.some(i=>i.id===t.itemId&&i.project_version_id===projectVersionId))));
 return <MilestonePlanner {...data} plans={plans} backHref={backHref} initialMilestoneRef={milestoneRef}/>;
}
async function loadPlanning(){
 try{
  const client=await createSupabaseServerClient();
  const [items,result,overview]=await Promise.all([createObservatoryRepository(client as unknown as ObservatoryRepositoryClient).listWorkItems(),client.from('concerto_milestone_plans').select('plan,version'),loadObservatoryOverviewState()]);
  if(result.error||overview.status!=='ready')throw new Error('unavailable');
  const plans=(result.data??[]).map(row=>({plan:MilestonePlanSchema.parse(row.plan),version:Number(row.version)}));
  const versions=await createObservatoryRepository(client as unknown as ObservatoryRepositoryClient).listProjectVersions();
  const normalized=items.map(item=>({...item,project_key:item.project_key??versions.find(v=>v.id===item.project_version_id)?.project_key??item.project_ref}));
  return {items:normalized,plans,agents:overview.snapshot.agents.map(a=>a.id)};
 }catch{return null;}
}
