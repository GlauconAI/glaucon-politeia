import {it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
const captured=vi.hoisted(()=>({props:{} as Record<string,unknown>}));
vi.mock('@/lib/observatory/admin-auth',()=>({getCurrentObservatoryAdmin:async()=>({user_id:'admin'})}));
vi.mock('@/lib/observatory/dashboard-state',()=>({loadObservatoryOverviewState:async()=>({status:'ready',snapshot:{agents:[{id:'plato'}]}})}));
const plans=['shared/demo','shared/other'].map(projectKey=>({plan:{projectKey,milestoneRef:'M4',title:projectKey,goal:'目标',acceptanceCriteria:'通过',ownerAgentId:'plato',tasks:[{itemId:'11111111-1111-4111-8111-111111111111',reviewerAgentId:'socrates',dependsOn:[]}]},version:1}));
vi.mock('@/lib/supabase/server',()=>({createSupabaseServerClient:async()=>({from:()=>({select:async()=>({data:plans,error:null})})})}));
vi.mock('@/lib/observatory/repository',()=>({createObservatoryRepository:()=>({listWorkItems:async()=>[],listProjectVersions:async()=>[]})}));
vi.mock('@/components/observatory/MilestonePlanner',()=>({MilestonePlanner:(props:Record<string,unknown>)=>{captured.props=props;return <h1>全景规划</h1>;}}));
import Page from '@/app/work-tracker/planning/page';
it('scopes panorama to the selected project and preserves the return context',async()=>{
 render(await Page({searchParams:Promise.resolve({project:'shared/demo',milestone:'M4',view:'completed'})}));
 expect(screen.getByRole('heading')).toHaveTextContent('全景规划');
 expect(captured.props.plans).toEqual([plans[0]]);
 expect(captured.props.initialMilestoneRef).toBe('M4');
 expect(captured.props.backHref).toBe('/work-tracker?project=shared%2Fdemo&milestone=M4&view=completed');
});
