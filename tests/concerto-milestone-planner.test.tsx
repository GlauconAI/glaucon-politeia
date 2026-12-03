import {render,screen,fireEvent} from '@testing-library/react';
import {it,expect,vi} from 'vitest';
import {MilestonePlanner} from '../components/observatory/MilestonePlanner';
vi.mock('../components/observatory/MilestoneDependencyGraph',()=>({MilestoneDependencyGraph:()=>null}));
const id='11111111-1111-4111-8111-111111111111';
const items=[{id,title:'剧情实现',project_key:'shared/demo',assigned_agent_id:'plato',state:'done'}];
const plan={projectKey:'shared/demo',milestoneRef:'M4',title:'交付剧情',goal:'可用',acceptanceCriteria:'通过验证',ownerAgentId:'socrates',tasks:[{itemId:id,reviewerAgentId:'socrates',dependsOn:[]}]};
it('exposes a read-only milestone view, not planning edit controls or another task list',()=>{
 const {container}=render(<MilestonePlanner items={items} plans={[{plan,version:1}]} />);
 expect(screen.queryByRole('button',{name:'编辑规划'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'新规划'})).not.toBeInTheDocument();
 expect(container.querySelector('form')).toBeNull();expect(container.querySelector('ul')).toBeNull();
 expect(screen.getByRole('link',{name:'在 Work Items 中查看任务'})).toHaveAttribute('href','/work-tracker?project=shared%2Fdemo&milestone=M4');
 expect(screen.getByText(/已完成 1\/1/)).toBeInTheDocument();
});
it('switches milestones without creating or editing tasks',()=>{
 render(<MilestonePlanner items={items} plans={[{plan,version:1},{plan:{...plan,milestoneRef:'M5',title:'后续阶段'},version:1}]}/>);
 fireEvent.click(screen.getByRole('button',{name:/后续阶段/}));
 expect(screen.getByRole('heading',{name:'后续阶段'})).toBeInTheDocument();
});

it('preserves version and view on the contextual Work Items link',()=>{
 render(<MilestonePlanner items={items} plans={[{plan,version:1}]} backHref="/work-tracker?project=shared%2Fdemo&version=v1&milestone=M4&view=completed"/>);
 expect(screen.getByRole('link',{name:'在 Work Items 中查看任务'})).toHaveAttribute('href','/work-tracker?project=shared%2Fdemo&version=v1&milestone=M4&view=completed');
});

it('shows all explicitly associated releases and keeps task completion distinct from milestone acceptance',()=>{
 render(<MilestonePlanner items={items} plans={[{plan,version:1}]} deliveryVersions={[
 {id:'v1',project_key:'shared/demo',milestone_ref:'M4',is_backlog:false,version_label:'0.6.1',status:'released'},
 {id:'v2',project_key:'shared/demo',milestone_ref:'M4',is_backlog:false,version_label:'0.6.2',status:'planned'},
 ]}/>);
 expect(screen.getByText(/0.6.1/)).toBeInTheDocument();
 expect(screen.getByText(/0.6.2/)).toBeInTheDocument();
 expect(screen.getByText(/任务完成不等于 Milestone 整体验收通过/)).toBeInTheDocument();
});
