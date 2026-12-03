export function localPlanningPreviewEnabled(env:Record<string,string|undefined>){return env.NODE_ENV==='development'&&env.CONCERTO_LOCAL_PREVIEW==='1';}
