import {notFound} from 'next/navigation';
import {LocalPlanningPreview} from '@/components/observatory/LocalPlanningPreview';
import {localPlanningPreviewEnabled} from '@/lib/observatory/local-planning-preview';
import {loadLocalPreviewData} from '@/lib/observatory/local-planning-preview-data';
export const dynamic='force-dynamic';
export default async function PreviewPage(){
 if(!localPlanningPreviewEnabled(process.env))notFound();
 return <LocalPlanningPreview data={await loadLocalPreviewData()}/>;
}
