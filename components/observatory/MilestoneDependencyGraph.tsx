'use client';
import {useMemo,useState} from 'react';
import {ReactFlow,Background,Controls,BaseEdge,getSmoothStepPath,type EdgeProps,Handle,Position,MarkerType,type Node,type NodeProps} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type {MilestonePlan,PlanningItem} from '../../lib/observatory/concerto-planning';
import {GRAPH_CARD,layoutMilestoneLanes} from '../../lib/observatory/milestone-graph';
export const taskStates:Record<string,{label:string;color:string}>={ready:{label:'待执行',color:'#94a3b8'},reopened:{label:'退修',color:'#fb923c'},in_progress:{label:'执行中',color:'#38bdf8'},review:{label:'待复核',color:'#c084fc'},done:{label:'已完成',color:'#34d399'},waiting:{label:'等待中',color:'#fbbf24'},blocked:{label:'受阻',color:'#f87171'}};
type TaskNode=Node<{title:string;owner:string;state:string;external:number},'task'>;
function TaskCard({data,selected}:NodeProps<TaskNode>){const state=taskStates[data.state]??{label:data.state,color:'#94a3b8'};return <div className={`milestone-node ${selected?'is-selected':''}`} style={{borderLeftColor:state.color}}>
 <Handle type="target" position={Position.Left}/><strong title={data.title}>{data.title}</strong><div className="milestone-node-meta"><span>{data.owner}</span><span style={{color:state.color}}>● {state.label}</span></div>{data.external?<small className="milestone-external">跨线前置 {data.external} 项 · 点击查看</small>:null}<Handle type="source" position={Position.Right}/>
 </div>;}
type LaneNode=Node<{title:string;owners:string;count:number},'lane'>;
function LaneBand({data}:NodeProps<LaneNode>){return <div className="milestone-lane-band"><strong>{data.title} · {data.count}项</strong><span>{data.owners}</span></div>;}
function RoutedEdge(props:EdgeProps){const points=props.data?.points as {x:number;y:number}[]|undefined;const path=points?.length?`M ${points.map(p=>`${p.x},${p.y}`).join(' L ')}`:getSmoothStepPath(props)[0];return <BaseEdge path={path} markerEnd={props.markerEnd} style={props.style}/>;}
const edgeTypes={routed:RoutedEdge};
const nodeTypes={task:TaskCard,lane:LaneBand};
export function MilestoneDependencyGraph({plan,items,itemHref}:{plan:MilestonePlan;items:(PlanningItem&{title:string})[];itemHref?:(id:string)=>string}){
 const [selectedId,setSelectedId]=useState<string|null>(null);
 const [laneId,setLaneId]=useState('all');
 const [showCross,setShowCross]=useState(false);
 const graph=useMemo(()=>layoutMilestoneLanes(plan.tasks,items),[plan.tasks,items]);
 const rows=new Map(items.map(i=>[i.id,i]));
 if(!plan.tasks.length)return <p>选择任务后显示依赖图</p>;
 const error=graph.error??(graph.nodes.some(n=>!rows.has(n.id))?'任务不可用，请检查规划成员':null);
 if(error)return <p role="alert">{error}</p>;
 const selected=selectedId?rows.get(selectedId):undefined;
 const task=plan.tasks.find(t=>t.itemId===selectedId);
 const activeLane=graph.lanes.find(l=>l.id===laneId);
 const visibleNodes=graph.nodes.filter(n=>laneId==='all'||n.laneId===laneId);
 const visibleIds=new Set(visibleNodes.map(n=>n.id));
 const laneFor=new Map(graph.nodes.map(n=>[n.id,n.laneId]));
 const nodes:TaskNode[]=visibleNodes.map(n=>{const item=rows.get(n.id)!;return {id:n.id,type:'task',position:{x:n.x,y:n.y-(activeLane?.y??0)},width:GRAPH_CARD.width,height:GRAPH_CARD.height,selected:selectedId===n.id,data:{title:item.title.replace(/^Asgard Archaea[｜|]\s*/u,'').replace(/^[A-Z0-9]+(?:-[A-Z0-9]+)*\s+/u,''),owner:item.assigned_agent_id,state:item.state,external:graph.edges.filter(e=>e.to===n.id&&laneFor.get(e.from)!==n.laneId).length},ariaLabel:`${item.title}，${taskStates[item.state]?.label??item.state}，执行 ${item.assigned_agent_id}`};});
 const edges=graph.edges.filter(e=>visibleIds.has(e.from)&&visibleIds.has(e.to)&&(laneFor.get(e.from)===laneFor.get(e.to)||showCross||e.from===selectedId||e.to===selectedId)).map(e=>({type:'routed',data:{points:graph.paths.find(p=>p.from===e.from&&p.to===e.to)?.points.map(p=>({x:p.x,y:p.y-(activeLane?.y??0)}))},id:`${e.from}/${e.to}`,source:e.from,target:e.to,markerEnd:{type:MarkerType.ArrowClosed},style:{stroke:laneFor.get(e.from)===laneFor.get(e.to)?'#8193ad':'#fbbf24',strokeWidth:1.6,strokeDasharray:laneFor.get(e.from)===laneFor.get(e.to)?undefined:'6 4'}}));
 const laneNodes:LaneNode[]=graph.lanes.filter(l=>laneId==='all'||l.id===laneId).map(l=>({id:`lane:${l.id}`,type:'lane',position:{x:0,y:l.y-(activeLane?.y??0)},data:{title:l.label,owners:l.owners.join(' · '),count:l.count},style:{width:Math.max(graph.width,600),height:l.height},selectable:false,draggable:false,zIndex:-1}));
 return <section className="milestone-flow" aria-label={`${plan.title||'当前规划'}任务依赖图`}>
 <p className="milestone-flow-hint">按业务分泳道，卡片显示实际执行人；线内从左向右表示依赖，不同泳道的横向位置不代表同一时间点。分支允许并行，同一执行人和共享资源仍需避免冲突。</p>
 <nav className="milestone-lane-tabs" aria-label="选择工作线"><button type="button" aria-pressed={laneId==='all'} onClick={()=>{setLaneId('all');setSelectedId(null);}}>全部工作线</button>{graph.lanes.map(l=><button type="button" key={l.id} aria-pressed={laneId===l.id} onClick={()=>{setLaneId(l.id);setSelectedId(null);}}>{l.label} · {l.count}</button>)}</nav>
 <p className="milestone-flow-hint">原始依赖 {graph.originalEdges.length} 条；隐藏传递重复 {graph.originalEdges.length-graph.edges.length} 条，保留直接关系 {graph.edges.length} 条。正式任务依赖未修改。默认只画线内关系，跨线前置仍然生效；选中任务时显示相关跨线关系，完整前置始终在详情中。</p>
 <label className="milestone-cross-toggle"><input type="checkbox" checked={showCross} onChange={e=>setShowCross(e.target.checked)}/> 显示跨线直接依赖（虚线）</label>
 <div className="milestone-canvas" role="region" aria-label="可缩放任务依赖图">
  <ReactFlow key={laneId} nodes={[...laneNodes,...nodes]} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} defaultViewport={{x:24,y:16,zoom:0.78}} minZoom={0.03} maxZoom={1.6} zoomOnScroll={false} zoomOnPinch={false} zoomOnDoubleClick={false} nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} onNodeClick={(_,node)=>setSelectedId(node.id)} onPaneClick={()=>setSelectedId(null)}>
   <Background color="#2b3b52" gap={20}/><Controls position="top-right" showInteractive={false} aria-label="缩放与查看全图"/>
  </ReactFlow>
 </div>
 <p className="milestone-flow-hint">初始按紧凑可读比例打开；拖动画布查看后续或切换工作线。右上角按钮可放大、缩小或查看全图；全图会缩小文字。点击任务查看完整前置，图不自动派工。</p>
 {selected&&task?<aside className="milestone-task-detail" aria-label="任务详情"><button type="button" onClick={()=>setSelectedId(null)}>关闭详情</button><h3>{selected.title}</h3><p>状态：{taskStates[selected.state]?.label??selected.state} · 执行：{selected.assigned_agent_id} · 复核：{task.reviewerAgentId==='unassigned'?'未登记':task.reviewerAgentId}</p><p>直接前置：{graph.edges.filter(e=>e.to===selectedId).map(e=>`${graph.lanes.find(l=>l.id===laneFor.get(e.from))?.label}：${rows.get(e.from)?.title??e.from}`).join('；')||'无'}</p><details><summary>查看全部原始前置（{task.dependsOn.length}项，含传递重复）</summary><p>{task.dependsOn.map(id=>rows.get(id)?.title??id).join('；')||'无'}</p></details><a href={itemHref?.(selected.id)??`/work-tracker/items/${selected.id}`}>打开 Work Item</a></aside>:null}
 </section>;
}
