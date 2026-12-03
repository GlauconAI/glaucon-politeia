/** Milestone is the grouping key; a release version is never a substitute. */
export type MilestoneIndex = {projectKey:string;milestoneRef:string;title:string;itemIds:string[]};
type Item = {id:string;milestone_ref?:string|null};
export function resolveMilestoneRef(item:Item,projectKey:string,plans:MilestoneIndex[]):string|null {
 if(item.milestone_ref?.trim())return item.milestone_ref.trim();
 const matches=plans.filter(p=>p.projectKey===projectKey&&p.itemIds.includes(item.id));
 return matches.length===1?matches[0].milestoneRef:null;
}
export function milestoneOptions(projectKey:string,items:Item[],plans:MilestoneIndex[]):{ref:string;title:string}[]{
 const options=new Map<string,string>();
 for(const item of items){const ref=resolveMilestoneRef(item,projectKey,plans);if(ref)options.set(ref,ref);}
 for(const p of plans)if(p.projectKey===projectKey)options.set(p.milestoneRef,p.title);
 return [...options].sort(([a],[b])=>a.localeCompare(b,undefined,{numeric:true})).map(([ref,title])=>({ref,title}));
}
export function deliveryVersions<T extends {project_key:string;milestone_ref?:string|null;is_backlog:boolean}>(versions:T[],projectKey:string,milestoneRef:string):T[]{
 return versions.filter(v=>v.project_key===projectKey&&v.milestone_ref===milestoneRef&&!v.is_backlog);
}
