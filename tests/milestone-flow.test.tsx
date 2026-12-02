import type {ReactNode} from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import {it,expect,vi} from 'vitest';
vi.mock('@xyflow/react',()=>({
 ReactFlow:({nodes,onNodeClick,children}:{nodes:{id:string;data:{title:string;state:string}}[];onNodeClick:(event:null,node:{id:string})=>void;children:ReactNode})=><div>{nodes.map((node)=><button key={node.id} onClick={()=>onNodeClick(null,node)}>{node.data.title}</button>)}{children}</div>,
 Background:()=>null,Controls:()=> <span>缩放控制</span>,Handle:()=>null,Position:{Left:'left',Right:'right'},MarkerType:{ArrowClosed:'arrowclosed'},
}));
import {MilestoneDependencyGraph} from '../components/observatory/MilestoneDependencyGraph';
const plan={projectKey:'demo',milestoneRef:'M1',title:'交付',goal:'目标',acceptanceCriteria:'通过测试',ownerAgentId:'socrates',tasks:[{itemId:'a',reviewerAgentId:'socrates',dependsOn:[]},{itemId:'b',reviewerAgentId:'socrates',dependsOn:['a']}]};
const items=[{id:'a',title:'任务A',project_key:'demo',assigned_agent_id:'plato',state:'done'},{id:'b',title:'任务B',project_key:'demo',assigned_agent_id:'plato',state:'ready'}];
it('opens task detail from the graph and links the existing work item',()=>{
 render(<MilestoneDependencyGraph plan={plan} items={items}/>);
 fireEvent.click(screen.getByRole('button',{name:'任务B'}));
 expect(screen.getByRole('complementary')).toHaveTextContent('socrates');
 expect(screen.getByRole('complementary')).toHaveTextContent('任务A');
 expect(screen.getByRole('link',{name:'打开 Work Item'})).toHaveAttribute('href','/work-tracker/items/b');
});

it('shows invalid and empty graphs safely',()=>{
 const {rerender}=render(<MilestoneDependencyGraph plan={plan} items={[]}/>);
 expect(screen.getByRole('alert')).toHaveTextContent('任务不可用');
 rerender(<MilestoneDependencyGraph plan={{...plan,tasks:[]}} items={[]}/>);
 expect(screen.getByText('选择任务后显示依赖图')).toBeInTheDocument();
});
