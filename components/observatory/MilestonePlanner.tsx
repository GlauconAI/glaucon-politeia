'use client';
import Link from 'next/link';
import {deliveryVersions as releasesForMilestone} from '@/lib/observatory/milestone-organization';
import {PROJECT_VERSION_STATUS_LABELS,type ProjectVersionStatus} from '@/lib/observatory/project-versions';
type DeliveryVersion={id:string;project_key:string;milestone_ref?:string|null;is_backlog:boolean;version_label:string;status:ProjectVersionStatus};
import {buildWorkItemDetailHref,buildWorkTrackerHref} from '@/lib/observatory/work-tracker-navigation';
import {useState} from 'react';
import {MilestoneDependencyGraph} from './MilestoneDependencyGraph';
import {summarizeMilestone,type MilestonePlan,type PlanningItem} from '@/lib/observatory/concerto-planning';
export type MilestoneView={plan:MilestonePlan;version:number;phase?:'completed'|'active'|'planned';note?:string;versionLabel?:string;isProjection?:boolean};
export function MilestonePlanner({items,plans,itemHref,backHref='/work-tracker',itemsHref,initialMilestoneRef,deliveryVersions=[]}:{items:(PlanningItem&{title:string})[];plans:MilestoneView[];itemHref?:(id:string)=>string;backHref?:string;itemsHref?:(milestone:string)=>string;initialMilestoneRef?:string;deliveryVersions?:DeliveryVersion[]}){
 const key=(s:MilestoneView)=>`${s.plan.projectKey}/${s.plan.milestoneRef}`;
 const [activeKey,setActiveKey]=useState(key(plans.find(s=>s.plan.milestoneRef===initialMilestoneRef)??plans[0]??{plan:{projectKey:'',milestoneRef:''} as MilestonePlan,version:0}));
 const context=new URL(backHref,'http://localhost').searchParams;
 const phaseLabels={completed:'已完成',active:'进行中',planned:'计划中'};
 return <section className="milestone-planner"><div className="milestone-heading"><h1>Milestone 规划</h1><Link href={backHref}>返回 Work Items</Link></div>
 <p>Agent 维护规划，任务与状态来自现有 Work Items。这里仅展示阶段目标和任务依赖。</p>
 <nav className="milestone-tabs" aria-label="选择 milestone">{plans.map(s=><button type="button" key={key(s)} aria-pressed={activeKey===key(s)} onClick={()=>setActiveKey(key(s))}>{s.plan.title}{s.phase?` · ${phaseLabels[s.phase]}`:''}</button>)}</nav>
 {plans.filter(s=>key(s)===activeKey).map(saved=>{const summary=summarizeMilestone(saved.plan,items);return <section className="milestone-summary" key={key(saved)}>
 <h2>{saved.plan.title}</h2><p>{saved.plan.goal}</p><p>验收：{saved.plan.acceptanceCriteria}</p>
 <p className="milestone-meta">规划负责人：{saved.plan.ownerAgentId} · 任务已完成 {summary.done}/{summary.total} · {saved.isProjection?'只读投影，规划尚未迁移':`规划修订 ${saved.version}`}{saved.versionLabel?` · 产品版本：${saved.versionLabel}`:''}</p>
 {saved.note?<p className="milestone-demo-notice">{saved.note}</p>:null}
 <p>阶段状态：{saved.plan.status?{planned:'计划中',active:'进行中',review:'待整体验收',done:'已验收'}[saved.plan.status]:'未登记'}{saved.plan.acceptanceEvidenceRef?` · 验收记录：${saved.plan.acceptanceEvidenceRef}`:''}</p>
 <p className="milestone-deliveries">交付版本：{releasesForMilestone(deliveryVersions,saved.plan.projectKey,saved.plan.milestoneRef).map(v=>`${v.version_label}（${PROJECT_VERSION_STATUS_LABELS[v.status]}）`).join('、')||'尚未指定正式版本'}</p>
 <p>任务完成不等于 Milestone 整体验收通过；阶段结果由负责人按验收标准复核。</p>
 <MilestoneDependencyGraph plan={saved.plan} items={items} itemHref={itemHref??(id=>{return buildWorkItemDetailHref(id,{projectKey:saved.plan.projectKey,milestoneRef:saved.plan.milestoneRef,projectVersionId:context.get('version')??undefined,view:context.get('view')==='completed'?'completed':'active'});})}/>
 <Link href={itemsHref?.(saved.plan.milestoneRef)??buildWorkTrackerHref({projectKey:saved.plan.projectKey,milestoneRef:saved.plan.milestoneRef,projectVersionId:context.get('version')??undefined,view:context.get('view')==='completed'?'completed':'active'})}>在 Work Items 中查看任务</Link>
 </section>;})}
 {!plans.length?<p>尚无 milestone 规划，请由项目负责人 Agent 创建。</p>:null}
 </section>;
}
