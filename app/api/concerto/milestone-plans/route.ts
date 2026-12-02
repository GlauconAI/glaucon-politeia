import {createMilestonePlanHandlers,defaultMilestonePlanDependencies} from '@/lib/observatory/milestone-plan-route';
const handlers=createMilestonePlanHandlers(defaultMilestonePlanDependencies);
export const GET=handlers.GET;
export const POST=handlers.POST;
