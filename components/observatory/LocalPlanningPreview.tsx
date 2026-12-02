'use client';
import {useState} from 'react';
import {MilestonePlanner,type PlanSaveAction} from './MilestonePlanner';
import {previewAgents,previewItems,previewPlans} from '../../lib/observatory/local-planning-preview';
import {MilestonePlanSchema,validateMilestonePlan} from '../../lib/observatory/concerto-planning';
export function LocalPlanningPreview(){
 const [plans,setPlans]=useState(previewPlans);
 const save:PlanSaveAction=async(previous,form)=>{
  try{
   const plan=MilestonePlanSchema.parse(JSON.parse(String(form.get('plan'))));
   const errors=validateMilestonePlan(plan,previewItems);
   if(errors.length)return {version:previous.version,message:errors.join('；')};
   const old=plans.find(s=>s.plan.projectKey===plan.projectKey&&s.plan.milestoneRef===plan.milestoneRef);
   if(Number(form.get('version'))!==(old?.version??0))return {version:previous.version,message:'规划版本已变化，请重新选择编辑'};
   const version=(old?.version??0)+1;
   setPlans(current=>[...current.filter(s=>!(s.plan.projectKey===plan.projectKey&&s.plan.milestoneRef===plan.milestoneRef)),{plan,version}]);
   return {message:'预览规划已保存（仅本次页面，刷新后恢复示例）',version};
  }catch{return {version:previous.version,message:'规划内容无效，请检查必填字段'};}
 };
 return <><div className="milestone-demo-notice"><strong>Concerto 本地交互预览</strong><p>运行的是网站候选，全部任务与状态均为示例。可以切换 milestone、缩放平移、查看全图、打开详情、编辑与保存规划。保存只在本次页面生效，刷新即恢复；不连接生产库、不派发任务。</p></div>
 <MilestonePlanner items={previewItems} plans={plans} agents={previewAgents} saveAction={save} backHref="#preview-items" itemHref={id=>`#preview-${id}`}/>
 <section id="preview-items" className="milestone-summary"><h2>示例 Work Items</h2>{previewItems.map(item=><article className="milestone-summary" id={`preview-${item.id}`} key={item.id}><h3>{item.title}</h3><p>执行：{item.assigned_agent_id} · 状态：{item.state}</p><p>验收：按任务约定交付，并附必要验证证据。本条为示例任务，不操作正式 Work。</p></article>)}</section></>;
}
