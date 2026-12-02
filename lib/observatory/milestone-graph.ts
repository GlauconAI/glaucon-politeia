import dagre from '@dagrejs/dagre';
import type {MilestonePlan} from './concerto-planning';
export const GRAPH_CARD={width:212,height:92,gapX:64,gapY:40,padding:24};
export function layoutMilestoneGraph(tasks:MilestonePlan['tasks']) {
 const edges=tasks.flatMap(t=>t.dependsOn.map(from=>({from,to:t.itemId})));
 const ids=new Set(tasks.map(t=>t.itemId));
 const failure=(error:string)=>({nodes:[],edges:[],width:0,height:0,error});
 if(ids.size!==tasks.length)return failure('任务重复，无法绘图');
 if(edges.some(e=>!ids.has(e.from)))return failure('前置任务缺失，无法绘图');
 const levels=new Map<string,number>();
 while(levels.size<tasks.length){
  const ready=tasks.filter(t=>!levels.has(t.itemId)&&t.dependsOn.every(id=>levels.has(id)));
  if(!ready.length)return failure('任务依赖存在环，无法绘图');
  for(const task of ready)levels.set(task.itemId,Math.max(-1,...task.dependsOn.map(id=>levels.get(id)!))+1);
 }
 const g=new dagre.graphlib.Graph().setDefaultEdgeLabel(()=>({}));
 const {width,height,gapX,gapY,padding}=GRAPH_CARD;
 g.setGraph({rankdir:'LR',ranksep:gapX,nodesep:gapY,marginx:padding,marginy:padding});
 tasks.forEach(t=>g.setNode(t.itemId,{width,height}));
 edges.forEach(e=>g.setEdge(e.from,e.to));
 dagre.layout(g);
 return {nodes:tasks.map(t=>({id:t.itemId,x:g.node(t.itemId).x-width/2,y:g.node(t.itemId).y-height/2,level:levels.get(t.itemId)!})),edges,width:g.graph().width??0,height:g.graph().height??0,error:null};
}
