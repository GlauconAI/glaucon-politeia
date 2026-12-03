import Link from 'next/link';
import {notFound} from 'next/navigation';
import {WorkTrackerBoard} from '@/components/observatory/WorkTrackerBoard';
import {localPlanningPreviewEnabled} from '@/lib/observatory/local-planning-preview';
import {loadLocalPreviewData} from '@/lib/observatory/local-planning-preview-data';
export const dynamic='force-dynamic';
export default async function PreviewItems({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(!localPlanningPreviewEnabled(process.env))notFound();
 const data=await loadLocalPreviewData();const params=await searchParams;
 const milestone=typeof params.milestone==='string'?params.milestone:undefined;
 const plan=data.plans.find(p=>p.plan.milestoneRef===milestone);
 if(milestone&&!plan)notFound();
 const ids=plan?new Set(plan.plan.tasks.map(t=>t.itemId)):null;
 const items=data.items.filter(i=>!ids||ids.has(i.id));
 return <section className="observatory-page work-tracker-page"><header className="observatory-hero"><div><h1>Concerto · Work Items</h1><Link href="/work-tracker/preview">返回 Milestone 图</Link><p>复用现有 Work Items 界面与任务 ID。只读快照；{plan?.plan.title??'全部项目任务'}，共{items.length}项。历史阶段完成与任务状态未同步的差异保留。</p></div></header><WorkTrackerBoard state={{status:'ready',items,activeClaims:[],evaluatedAt:data.snapshotAsOf}} projects={[{projectKey:data.projectKey,title:'阿斯加德古菌',owner:'socrates',status:'active'}]} initialProjectKey={data.projectKey} initialView={params.view==='completed'?'completed':'active'} readOnly planningHrefBase="/work-tracker/preview" initialMilestoneRef={milestone} milestonePlans={data.plans.map(p=>({projectKey:p.plan.projectKey,milestoneRef:p.plan.milestoneRef,title:p.plan.title,itemIds:p.plan.tasks.map(t=>t.itemId)}))} navigationBase={`/work-tracker/preview/work-items${milestone?`?milestone=${encodeURIComponent(milestone)}`:''}`} itemHrefBase="/work-tracker/preview/items"/></section>;
}
