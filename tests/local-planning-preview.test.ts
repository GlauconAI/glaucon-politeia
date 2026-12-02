import {it,expect} from 'vitest';
import {localPlanningPreviewEnabled} from '../lib/observatory/local-planning-preview';
it('requires an explicit development-only switch and never enables in production',()=>{
 expect(localPlanningPreviewEnabled({NODE_ENV:'production',CONCERTO_LOCAL_PREVIEW:'1'})).toBe(false);
 expect(localPlanningPreviewEnabled({NODE_ENV:'development'})).toBe(false);
 expect(localPlanningPreviewEnabled({NODE_ENV:'development',CONCERTO_LOCAL_PREVIEW:'1'})).toBe(true);
});
