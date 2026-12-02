import {render,screen,fireEvent} from '@testing-library/react';
import {it,expect,vi} from 'vitest';
import {MilestonePlanner} from '../components/observatory/MilestonePlanner';
vi.mock('../components/observatory/MilestoneDependencyGraph',()=>({MilestoneDependencyGraph:()=>null}));
vi.mock('@/app/work-tracker/planning/actions',()=>({saveMilestonePlan:vi.fn()}));
const id='11111111-1111-4111-8111-111111111111';
const items=[{id,title:'剧情实现',project_key:'shared/demo',assigned_agent_id:'plato',state:'ready'}];
it('allows planning existing tasks and excludes executor from reviewers',()=>{
 render(<MilestonePlanner items={items} plans={[]} agents={['plato','socrates']}/>);
 fireEvent.click(screen.getByRole('checkbox'));
 const reviewers=screen.getByLabelText('独立复核人');
 expect(reviewers).toHaveTextContent('socrates');expect(reviewers).not.toHaveTextContent('plato');
 expect(screen.getByRole('button',{name:'保存规划'})).toBeEnabled();
});
it('reads progress directly from task states',()=>{
 const plan={projectKey:'shared/demo',milestoneRef:'M1',title:'交付剧情',goal:'可用',acceptanceCriteria:'通过验证',ownerAgentId:'plato',tasks:[{itemId:id,reviewerAgentId:'socrates',dependsOn:[]}]};
 render(<MilestonePlanner items={[{...items[0],state:'done'}]} plans={[{plan,version:1}]} agents={['plato','socrates']}/>);
 expect(screen.getByText(/已完成 1\/1/)).toBeInTheDocument();fireEvent.click(screen.getByText('查看任务列表与前置关系'));expect(screen.getByRole('link',{name:'剧情实现'})).toHaveAttribute('href',`/work-tracker/items/${id}`);
});
it('new planning explicitly resets an existing new draft',()=>{
 render(<MilestonePlanner items={items} plans={[]} agents={['plato','socrates']}/>);
 fireEvent.change(screen.getByLabelText('名称'),{target:{value:'旧草稿'}});
 fireEvent.click(screen.getByRole('checkbox'));
 fireEvent.click(screen.getByRole('button',{name:'新规划'}));
 expect(screen.getByLabelText('名称')).toHaveValue('');
 expect(screen.getByRole('checkbox')).not.toBeChecked();
});
