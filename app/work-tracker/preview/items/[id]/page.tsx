import {notFound} from 'next/navigation';
import {WorkItemDetail} from '@/components/observatory/WorkItemDetail';
import {localPlanningPreviewEnabled} from '@/lib/observatory/local-planning-preview';
import {loadLocalPreviewData} from '@/lib/observatory/local-planning-preview-data';
export const dynamic='force-dynamic';
export default async function PreviewItem({params}:{params:Promise<{id:string}>}){
 if(!localPlanningPreviewEnabled(process.env))notFound();
 const {id}=await params;const data=await loadLocalPreviewData();const item=data.items.find(i=>i.id===id);if(!item)notFound();
 return <><p className="milestone-demo-notice">{item.simulated?'未来展示模拟，未创建正式 Work Item。':'实际 Work Item 只读快照，ID与现有Concerto一致。'} {data.snapshotAsOf}</p><WorkItemDetail item={item} evidence={[]} events={[]} readOnly currentAdmin={{user_id:'local-preview',username:null,display_name:null}} projects={[{projectKey:data.projectKey,title:'阿斯加德古菌',owner:'socrates',status:'active'}]} backHref="/work-tracker/preview/work-items"/></>;
}
