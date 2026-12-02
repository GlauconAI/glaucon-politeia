import type {ReactNode} from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import {it,expect,vi} from 'vitest';
vi.mock('@xyflow/react',()=>({
 ReactFlow:({nodes,onNodeClick,children,...props}:{nodes:{id:string;data:{title:string;state:string}}[];onNodeClick:(event:null,node:{id:string})=>void;children:ReactNode})=>{flowProps.current=props;return <div>{nodes.map((node)=><button key={node.id} onClick={()=>onNodeClick(null,node)}>{node.data.title}</button>)}{children}</div>},
 Background:()=>null,Controls:()=> <span>缩放控制</span>,Handle:()=>null,Position:{Left:'left',Right:'right'},MarkerType:{ArrowClosed:'arrowclosed'},
}));
import {MilestoneDependencyGraph} from '../components/observatory/MilestoneDependencyGraph';
const flowProps=vi.hoisted(()=>({current:{} as Record<string,unknown>}));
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

it('disables wheel, pinch and double-click zoom while keeping explicit controls',()=>{
 render(<MilestoneDependencyGraph plan={plan} items={items}/>);
 expect(flowProps.current.zoomOnScroll).toBe(false);expect(flowProps.current.zoomOnPinch).toBe(false);expect(flowProps.current.zoomOnDoubleClick).toBe(false);
});

it('opens at readable scale instead of fitting a large milestone and exposes cross-line dependencies on demand',()=>{
 render(<MilestoneDependencyGraph plan={plan} items={items}/>);
 expect(flowProps.current.fitView).not.toBe(true);
 expect((flowProps.current.defaultViewport as {zoom:number}).zoom).toBeGreaterThanOrEqual(0.85);
 expect(screen.getByRole('checkbox',{name:/跨线/})).not.toBeChecked();
});
it('keeps cross-line prerequisites available without drawing them all initially',()=>{
 const mixedPlan={...plan,tasks:[...plan.tasks,{itemId:'c',reviewerAgentId:'socrates',dependsOn:['b']}]};
 const mixedItems=[...items.map(i=>({...i,title:`M4-STORY ${i.title}`})),{...items[1],id:'c',title:'M4-PUZZLE-IMPLEMENT 残局实现'}];
 render(<MilestoneDependencyGraph plan={mixedPlan} items={mixedItems}/>);
 expect(flowProps.current.edges).toHaveLength(1);
 fireEvent.click(screen.getByRole('checkbox',{name:/跨线/}));expect(flowProps.current.edges).toHaveLength(2);
 fireEvent.click(screen.getByRole('checkbox',{name:/跨线/}));
 fireEvent.click(screen.getByRole('button',{name:'残局实现'}));
 expect(screen.getByRole('complementary')).toHaveTextContent('剧情');
 expect(flowProps.current.edges).toHaveLength(2);
});
