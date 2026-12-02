import { redirect } from 'next/navigation';
import { getCurrentObservatoryAdmin } from '@/lib/observatory/admin-auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createObservatoryRepository,type ObservatoryRepositoryClient } from '@/lib/observatory/repository';
import { loadObservatoryOverviewState } from '@/lib/observatory/dashboard-state';
import { MilestonePlanSchema } from '@/lib/observatory/concerto-planning';
import { MilestonePlanner } from '@/components/observatory/MilestonePlanner';
export const dynamic='force-dynamic';
export default async function PlanningPage(){
 if(!await getCurrentObservatoryAdmin())redirect('/auth?redirectTo=/work-tracker/planning');
 const data=await loadPlanning();
 if(!data)return <section><h1>Milestone 规划</h1><p role="alert">规划服务暂不可用，请稍后重试。</p></section>;
 return <MilestonePlanner {...data}/>;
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
