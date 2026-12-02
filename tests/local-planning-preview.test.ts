import {it,expect} from 'vitest';
import {localPlanningPreviewEnabled,previewPlans,previewItems} from '../lib/observatory/local-planning-preview';
import {MilestonePlanSchema,validateMilestonePlan} from '../lib/observatory/concerto-planning';
it('requires an explicit development-only switch and never enables in production',()=>{
 expect(localPlanningPreviewEnabled({NODE_ENV:'production',CONCERTO_LOCAL_PREVIEW:'1'})).toBe(false);
 expect(localPlanningPreviewEnabled({NODE_ENV:'development'})).toBe(false);
 expect(localPlanningPreviewEnabled({NODE_ENV:'development',CONCERTO_LOCAL_PREVIEW:'1'})).toBe(true);
});
it('uses valid isolated example plans',()=>{for(const {plan} of previewPlans){expect(MilestonePlanSchema.safeParse(plan).success).toBe(true);expect(validateMilestonePlan(plan,previewItems)).toEqual([]);}});
