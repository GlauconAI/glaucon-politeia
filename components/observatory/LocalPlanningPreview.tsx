'use client';
import Link from 'next/link';
import {MilestonePlanner} from './MilestonePlanner';
import type {LocalPreviewData} from '@/lib/observatory/local-planning-preview-data';
export function LocalPlanningPreview({data}:{data:LocalPreviewData}){
 return <><div className="milestone-demo-notice"><strong>Concerto · 阿斯加德规划预览</strong><p style={{fontSize:15,lineHeight:1.8,margin:"12px 0"}}>布局预览 3079 · 工作线按钮分行排列 · 桌面图区域高 1550px</p><p>实际 Work Items 只读快照：{data.snapshotAsOf}。M0／M2为历史阶段，M4为当前阶段；M5全部为未来展示模拟。此处不创建、不修改正式任务，不派工。规划由项目负责人 Agent 维护。</p><p>版本＝交付版本；milestone＝阶段目标；Plan修订和规划修订不是产品版本。历史任务的旧 milestone 标签与新阶段映射分开保留。</p></div>
 <MilestonePlanner items={data.items} plans={data.plans} initialMilestoneRef="M4" backHref="/work-tracker/preview/work-items" itemHref={id=>`/work-tracker/preview/items/${id}`} itemsHref={ref=>`/work-tracker/preview/work-items?milestone=${encodeURIComponent(ref)}`}/>
 <p className="milestone-flow-hint">来源：{data.sourceNotes.join('；')}。<Link href="/work-tracker/preview/work-items">打开现有 Work Items 界面</Link></p></>;
}
