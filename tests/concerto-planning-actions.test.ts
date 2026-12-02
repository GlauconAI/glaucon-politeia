import {it,expect,vi,beforeEach} from 'vitest';
const mocks=vi.hoisted(()=>({admin:vi.fn(),rpc:vi.fn(),items:vi.fn(),overview:vi.fn()}));
vi.mock('@/lib/observatory/admin-auth',()=>({getCurrentObservatoryAdmin:mocks.admin}));
vi.mock('@/lib/supabase/server',()=>({createSupabaseServerClient:async()=>({rpc:mocks.rpc})}));
vi.mock('@/lib/observatory/repository',()=>({createObservatoryRepository:()=>({listProjectVersions:async()=>[],listWorkItems:mocks.items})}));
vi.mock('@/lib/observatory/dashboard-state',()=>({loadObservatoryOverviewState:mocks.overview}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));
import {saveMilestonePlan} from '../app/work-tracker/planning/actions';
const id='11111111-1111-4111-8111-111111111111';
const plan={projectKey:'shared/demo',milestoneRef:'M1',title:'Test',goal:'Goal',acceptanceCriteria:'Verify',ownerAgentId:'plato',tasks:[{itemId:id,reviewerAgentId:'socrates',dependsOn:[]}]};
function form(value:unknown=plan){const f=new FormData();f.set('plan',JSON.stringify(value));f.set('version','3');return f;}
beforeEach(()=>{vi.clearAllMocks();mocks.admin.mockResolvedValue({user_id:'admin'});mocks.overview.mockResolvedValue({status:'ready',snapshot:{agents:[{id:'plato'},{id:'socrates'}]}});mocks.items.mockResolvedValue([{id,project_key:'shared/demo',assigned_agent_id:'plato',state:'ready'}]);mocks.rpc.mockResolvedValue({data:4,error:null});});
it('authenticates before saving',async()=>{mocks.admin.mockResolvedValue(null);expect((await saveMilestonePlan({message:''},form())).message).toContain('管理员');expect(mocks.rpc).not.toHaveBeenCalled();});
it('returns committed version for the next edit',async()=>{expect(await saveMilestonePlan({message:''},form())).toEqual({message:'规划已保存',version:4});expect(mocks.rpc).toHaveBeenCalledWith('save_concerto_milestone_plan',{p_plan:plan,p_expected_version:3});});
it('preserves last committed version after validation error',async()=>{expect((await saveMilestonePlan({message:'',version:4},form({}))).version).toBe(4);expect(mocks.rpc).not.toHaveBeenCalled();});
it('rejects unregistered reviewers',async()=>{const p={...plan,tasks:[{...plan.tasks[0],reviewerAgentId:'unknown'}]};expect((await saveMilestonePlan({message:''},form(p))).message).toContain('Agent');expect(mocks.rpc).not.toHaveBeenCalled();});
it('does not report uncertain writes as saved',async()=>{mocks.rpc.mockResolvedValue({error:{message:'network timeout'}});const result=await saveMilestonePlan({message:'',version:3},form());expect(result.message).toContain('未确认');expect(result.version).toBe(3);});
