'use client';
import Link from 'next/link';
import {MilestoneDependencyGraph} from './MilestoneDependencyGraph';
import { useActionState, useState } from 'react';
import { saveMilestonePlan } from '@/app/work-tracker/planning/actions';
import { summarizeMilestone, type MilestonePlan, type PlanningItem } from '@/lib/observatory/concerto-planning';
type Item=PlanningItem & {title:string};
export type PlanSaveAction=(previous:{message:string;version?:number},form:FormData)=>Promise<{message:string;version?:number}>;
type Saved={plan:MilestonePlan;version:number};
export function MilestonePlanner({items,plans,agents,saveAction=saveMilestonePlan,itemHref,backHref="/work-tracker"}:{items:Item[];plans:Saved[];agents:string[];saveAction?:PlanSaveAction;itemHref?:(id:string)=>string;backHref?:string}){
 const [activeKey,setActiveKey]=useState(plans[0]?`${plans[0].plan.projectKey}/${plans[0].plan.milestoneRef}`:'');
 const [draftNumber,setDraftNumber]=useState(0);
 const [selected,setSelected]=useState<Saved|null>(null);
 return <section className="milestone-planner"><div className="milestone-heading"><h1>Milestone 规划</h1><Link href={backHref}>返回任务列表</Link></div>
 <p>先在任务列表创建任务，再选择本次交付包含的任务、前置和复核人。任务状态直接来自 Work Items。</p>
 <button type="button" onClick={()=>{setSelected(null);setDraftNumber(n=>n+1);}}>新规划</button>
 <nav className="milestone-tabs" aria-label="选择 milestone">{plans.map(s=><button type="button" key={`${s.plan.projectKey}/${s.plan.milestoneRef}`} aria-pressed={activeKey===`${s.plan.projectKey}/${s.plan.milestoneRef}`} onClick={()=>setActiveKey(`${s.plan.projectKey}/${s.plan.milestoneRef}`)}>{s.plan.title}</button>)}</nav>
 {plans.filter(s=>`${s.plan.projectKey}/${s.plan.milestoneRef}`===activeKey).map(saved=>{const summary=summarizeMilestone(saved.plan,items);return <section className="milestone-summary" key={`${saved.plan.projectKey}/${saved.plan.milestoneRef}`}><h2>{saved.plan.title}</h2><p>{saved.plan.goal}</p><p>验收：{saved.plan.acceptanceCriteria}</p><p>负责人：{saved.plan.ownerAgentId} · 已完成 {summary.done}/{summary.total} · {summary.complete?'任务全部通过':'尚未完成'}</p>
 <MilestoneDependencyGraph key={`${saved.plan.projectKey}/${saved.plan.milestoneRef}`} plan={saved.plan} items={items} itemHref={itemHref}/>
 <details><summary>查看任务列表与前置关系</summary><ul>{saved.plan.tasks.map(task=>{const item=items.find(i=>i.id===task.itemId);return <li key={task.itemId}><Link href={itemHref?.(task.itemId)??`/work-tracker/items/${task.itemId}`}>{item?.title??'任务不可用'}</Link> · {item?.assigned_agent_id} · {item?.state??'未知'} · 复核：{task.reviewerAgentId} · 前置：{task.dependsOn.map(id=>items.find(i=>i.id===id)?.title??id).join('、')||'无'}</li>;})}</ul></details>
 <button type="button" onClick={()=>setSelected(saved)}>编辑规划</button></section>;})}
 <PlannerForm key={selected?`${selected.plan.projectKey}/${selected.plan.milestoneRef}/${selected.version}`:`new-${draftNumber}`} selected={selected} items={items} agents={agents} saveAction={saveAction} itemHref={itemHref}/>
 </section>;
}
function PlannerForm({selected,items,agents,saveAction,itemHref}:{selected:Saved|null;items:Item[];agents:string[];saveAction:PlanSaveAction;itemHref?:(id:string)=>string}){
 const [plan,setPlan]=useState<MilestonePlan>(selected?.plan??{projectKey:items.find(i=>i.project_key)?.project_key??'',milestoneRef:'',title:'',goal:'',acceptanceCriteria:'',ownerAgentId:agents[0]??'',tasks:[]});
 const [feedback,action,pending]=useActionState<{message:string;version?:number},FormData>(saveAction,{message:''});
 const projects=[...new Set(items.map(i=>i.project_key).filter((s):s is string=>!!s))];
 return <form className="milestone-editor" action={action}><h2>{selected?'编辑':'新建'}规划</h2>
 <input type="hidden" name="plan" value={JSON.stringify(plan)}/><input type="hidden" name="version" value={feedback.version??selected?.version??0}/>
 <label>项目<select disabled={!!selected || !!feedback.version} value={plan.projectKey} onChange={e=>setPlan({...plan,projectKey:e.target.value,tasks:[]})}>{projects.map(p=><option key={p}>{p}</option>)}</select></label>
 <label>Milestone 标识<input required disabled={!!selected || !!feedback.version} value={plan.milestoneRef} onChange={e=>setPlan({...plan,milestoneRef:e.target.value})}/></label>
 <label>名称<input required value={plan.title} onChange={e=>setPlan({...plan,title:e.target.value})}/></label>
 <label>目标与范围<textarea required value={plan.goal} onChange={e=>setPlan({...plan,goal:e.target.value})}/></label>
 <label>整体验收标准<textarea required value={plan.acceptanceCriteria} onChange={e=>setPlan({...plan,acceptanceCriteria:e.target.value})}/></label>
 <label>规划负责人<select value={plan.ownerAgentId} onChange={e=>setPlan({...plan,ownerAgentId:e.target.value})}>{agents.map(a=><option key={a}>{a}</option>)}</select></label>
 <fieldset><legend>任务、复核与前置</legend>{items.filter(i=>i.project_key===plan.projectKey).map(item=>{const task=plan.tasks.find(t=>t.itemId===item.id);return <fieldset key={item.id}><legend><label><input type="checkbox" checked={!!task} onChange={e=>setPlan({...plan,tasks:e.target.checked?[...plan.tasks,{itemId:item.id,reviewerAgentId:agents.find(a=>a!==item.assigned_agent_id)??'',dependsOn:[]}]:plan.tasks.filter(t=>t.itemId!==item.id).map(t=>({...t,dependsOn:t.dependsOn.filter(id=>id!==item.id)}))})}/>{item.title} · 执行：{item.assigned_agent_id} · {item.state}</label></legend>
 {task?<><label>独立复核人<select required value={task.reviewerAgentId} onChange={e=>setPlan({...plan,tasks:plan.tasks.map(t=>t.itemId===item.id?{...t,reviewerAgentId:e.target.value}:t)})}>{agents.filter(a=>a!==item.assigned_agent_id).map(a=><option key={a}>{a}</option>)}</select></label>
 <label>前置任务（可多选）<select multiple value={task.dependsOn} onChange={e=>setPlan({...plan,tasks:plan.tasks.map(t=>t.itemId===item.id?{...t,dependsOn:Array.from(e.target.selectedOptions,o=>o.value)}:t)})}>{plan.tasks.filter(t=>t.itemId!==item.id).map(t=><option key={t.itemId} value={t.itemId}>{items.find(i=>i.id===t.itemId)?.title}</option>)}</select></label></>:null}</fieldset>;})}</fieldset>
 <MilestoneDependencyGraph plan={plan} items={items} itemHref={itemHref}/>
 <button disabled={pending||!plan.tasks.length}>{pending?'保存中…':'保存规划'}</button><p role="status">{feedback.message}</p>
 </form>;
}
