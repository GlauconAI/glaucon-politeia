import 'server-only';
import {readFile} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {z} from 'zod';
import {localPlanningPreviewEnabled} from './local-planning-preview';
import {MilestonePlanSchema} from './concerto-planning';
import type {MilestoneView} from '@/components/observatory/MilestonePlanner';
import type {ObservatoryWorkItemRow} from './repository';
const schema=z.object({snapshotAsOf:z.string(),snapshotRevision:z.string(),projectKey:z.literal('shared/asgard-archaea'),plans:z.array(z.object({plan:MilestonePlanSchema,version:z.number().int().positive(),phase:z.enum(['completed','active','planned']),note:z.string(),versionLabel:z.string(),isProjection:z.boolean().optional()})),items:z.array(z.object({id:z.uuid(),title:z.string(),state:z.string(),assigned_agent_id:z.string(),project_key:z.literal('shared/asgard-archaea').nullable(),project_ref:z.string().nullable()}).passthrough().refine(i=>(i.project_key??i.project_ref)==='shared/asgard-archaea','Foreign project item')),sourceNotes:z.array(z.string()),agents:z.array(z.string())});
export type LocalPreviewData={snapshotAsOf:string;snapshotRevision:string;projectKey:string;plans:MilestoneView[];items:(ObservatoryWorkItemRow&{simulated?:boolean})[];sourceNotes:string[];agents:string[]};
export async function loadLocalPreviewData():Promise<LocalPreviewData>{
 const file=process.env.CONCERTO_PREVIEW_DATA_FILE;
 if(!localPlanningPreviewEnabled(process.env)||!file||!isAbsolute(file))throw new Error('LOCAL_PREVIEW_DISABLED');
 const parsed=schema.parse(JSON.parse(await readFile(file,'utf8')));
 if(new Set(parsed.items.map(i=>i.id)).size!==parsed.items.length||parsed.plans.some(p=>p.plan.tasks.some(t=>!parsed.items.some(i=>i.id===t.itemId))))throw new Error('INVALID_PREVIEW_MEMBERSHIP');
 return parsed as unknown as LocalPreviewData;
}
