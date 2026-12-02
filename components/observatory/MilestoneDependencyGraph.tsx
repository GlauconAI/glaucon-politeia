'use client';
import {useMemo,useState} from 'react';
import {ReactFlow,Background,Controls,Handle,Position,MarkerType,type Node,type NodeProps} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type {MilestonePlan,PlanningItem} from '../../lib/observatory/concerto-planning';
import {GRAPH_CARD,layoutMilestoneGraph} from '../../lib/observatory/milestone-graph';
export const taskStates:Record<string,{label:string;color:string}>={ready:{label:'待执行',color:'#94a3b8'},reopened:{label:'退修',color:'#fb923c'},in_progress:{label:'执行中',color:'#38bdf8'},review:{label:'待复核',color:'#c084fc'},done:{label:'已完成',color:'#34d399'},waiting:{label:'等待中',color:'#fbbf24'},blocked:{label:'受阻',color:'#f87171'}};
type TaskNode=Node<{title:string;owner:string;state:string},'task'>;
function TaskCard({data,selected}:NodeProps<TaskNode>){const state=taskStates[data.state]??{label:data.state,color:'#94a3b8'};return <div className={`milestone-node ${selected?'is-selected':''}`} style={{borderLeftColor:state.color}}>
 <Handle type="target" position={Position.Left}/><strong title={data.title}>{data.title}</strong><div>{data.owner}</div><span style={{color:state.color}}>● {state.label}</span><Handle type="source" position={Position.Right}/>
 </div>;}
const nodeTypes={task:TaskCard};
export function MilestoneDependencyGraph({plan,items,itemHref}:{plan:MilestonePlan;items:(PlanningItem&{title:string})[];itemHref?:(id:string)=>string}){
 const [selectedId,setSelectedId]=useState<string|null>(null);
 const graph=useMemo(()=>layoutMilestoneGraph(plan.tasks),[plan.tasks]);
 const rows=new Map(items.map(i=>[i.id,i]));
 if(!plan.tasks.length)return <p>选择任务后显示依赖图</p>;
 const error=graph.error??(graph.nodes.some(n=>!rows.has(n.id))?'任务不可用，请检查规划成员':null);
 if(error)return <p role="alert">{error}</p>;
 const selected=selectedId?rows.get(selectedId):undefined;
 const task=plan.tasks.find(t=>t.itemId===selectedId);
 const nodes:TaskNode[]=graph.nodes.map(n=>{const item=rows.get(n.id)!;return {id:n.id,type:'task',position:{x:n.x,y:n.y},width:GRAPH_CARD.width,height:GRAPH_CARD.height,selected:selectedId===n.id,data:{title:item.title.replace(/^Asgard Archaea[｜|]\s*/u,'').replace(/^[A-Z0-9]+(?:-[A-Z0-9]+)*\s+/u,''),owner:item.assigned_agent_id,state:item.state},ariaLabel:`${item.title}，${taskStates[item.state]?.label??item.state}，执行 ${item.assigned_agent_id}`};});
 const edges=graph.edges.map(e=>({id:`${e.from}/${e.to}`,source:e.from,target:e.to,markerEnd:{type:MarkerType.ArrowClosed},style:{stroke:'#8193ad',strokeWidth:1.6}}));
 return <section className="milestone-flow" aria-label={`${plan.title||'当前规划'}任务依赖图`}>
 <p className="milestone-flow-hint">箭头表示前置关系；分支在依赖上允许并行，实际执行仍需资源不冲突。</p>
 <div className="milestone-canvas" role="region" aria-label="可缩放任务依赖图">
  <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{padding:0.2,maxZoom:1}} minZoom={0.03} maxZoom={1.6} zoomOnScroll={false} zoomOnPinch={false} zoomOnDoubleClick={false} nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} onNodeClick={(_,node)=>setSelectedId(node.id)} onPaneClick={()=>setSelectedId(null)}>
   <Background color="#2b3b52" gap={20}/><Controls showInteractive={false} aria-label="缩放与查看全图"/>
  </ReactFlow>
 </div>
 <p className="milestone-flow-hint">拖动画布移动；使用左下角按钮放大、缩小或查看全图。点击任务查看详情。图不自动派工。</p>
 {selected&&task?<aside className="milestone-task-detail" aria-label="任务详情"><button type="button" onClick={()=>setSelectedId(null)}>关闭详情</button><h3>{selected.title}</h3><p>状态：{taskStates[selected.state]?.label??selected.state} · 执行：{selected.assigned_agent_id} · 复核：{task.reviewerAgentId==='unassigned'?'未登记':task.reviewerAgentId}</p><p>前置：{task.dependsOn.map(id=>rows.get(id)?.title??id).join('、')||'无'}</p><a href={itemHref?.(selected.id)??`/work-tracker/items/${selected.id}`}>打开 Work Item</a></aside>:null}
 </section>;
}
