import dagre from '@dagrejs/dagre';
import type {MilestonePlan} from './concerto-planning';
export const GRAPH_CARD={width:212,height:92,gapX:64,gapY:40,padding:24};
export function layoutMilestoneGraph(tasks:MilestonePlan['tasks']) {
 const edges=tasks.flatMap(t=>t.dependsOn.map(from=>({from,to:t.itemId})));
 const ids=new Set(tasks.map(t=>t.itemId));
 const failure=(error:string)=>({nodes:[],edges:[],width:0,height:0,paths:[] as {from:string;to:string;points:{x:number;y:number}[]}[],error});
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
 return {paths:edges.map(e=>({...e,points:g.edge(e.from,e.to).points as {x:number;y:number}[]})),nodes:tasks.map(t=>({id:t.itemId,x:g.node(t.itemId).x-width/2,y:g.node(t.itemId).y-height/2,level:levels.get(t.itemId)!})),edges,width:g.graph().width??0,height:g.graph().height??0,error:null};
}

/** Presentation grouping only: never changes task ownership, dependencies or execution order. */
export function milestoneLane(title:string){
 const upper=title.toUpperCase();
 const code=upper.match(/(?:M4-[A-Z0-9-]+|06E-MODES)\b/)?.[0];
 const text=code?`${code} `:upper;
 const lanes=[['story','剧情',/STORY|剧情|叙事/],['puzzle','残局',/PUZZLE|残局/],['tutorial','教程',/TUTORIAL|教程|新手引导/],['trial','试炼',/TRIAL|试炼/],['integration','整合与验收',/M4-(REVIEW|FEEDBACK|DIST|VERIFY-CORE|VISUAL|VERIFY\s|RESULT)|整合锁定构建|业务验证|用户评审/],['shared','共享界面与能力',/M4-(UI\s|SAVE|HELP|AI|VIS-COMMON|VIS-RESULT|VIS-RESUME|DES\s|HANDOFF)|存档|共享页面/],['foundation','共同前置',/06E-MODES|M4-(ENG-PREP|MODE-FEAS|VERIFY-PREP)|四模式整合|工程准备/]] as const;
 const lane=lanes.find(([, ,pattern])=>pattern.test(text));
 return lane?{id:lane[0],label:lane[1]}:{id:'general',label:'其他任务'};
}
export function layoutMilestoneLanes(tasks:MilestonePlan['tasks'],items:{id:string;title:string;assigned_agent_id:string}[]){
 const full=layoutMilestoneGraph(tasks);
 type Lane={id:string;label:string;y:number;height:number;width:number;count:number;owners:string[]};
 type LaneNode={id:string;x:number;y:number;laneId:string;level:number};
 const fail=(error:string)=>({nodes:[] as LaneNode[],lanes:[] as Lane[],edges:[] as {from:string;to:string}[],originalEdges:full.edges,paths:[] as {from:string;to:string;points:{x:number;y:number}[]}[],width:0,height:0,error});
 if(full.error)return fail(full.error);
 const rows=new Map(items.map(i=>[i.id,i]));
 if(tasks.some(t=>!rows.has(t.itemId)))return fail('任务不可用，请检查规划成员');
 const byId=new Map(tasks.map(t=>[t.itemId,t]));
 const ancestry=new Map<string,Set<string>>();
 function ancestors(id:string):Set<string>{
  const cached=ancestry.get(id);if(cached)return cached;
  const result=new Set<string>();
  for(const predecessor of byId.get(id)!.dependsOn){result.add(predecessor);for(const a of ancestors(predecessor))result.add(a);}
  ancestry.set(id,result);return result;
 }
 // Transitive reduction preserves reachability. Original direct contract remains available in task details.
 const edges=full.edges.filter(e=>!byId.get(e.to)!.dependsOn.some(other=>other!==e.from&&ancestors(other).has(e.from)));
 const memberships=new Map(tasks.map(t=>[t.itemId,milestoneLane(rows.get(t.itemId)!.title)]));
 const order=['foundation','story','puzzle','tutorial','trial','shared','integration','general'];
 const lanes:Lane[]=[];const nodes:LaneNode[]=[];const paths:{from:string;to:string;points:{x:number;y:number}[]}[]=[];let y=0;let width=0;
 for(const id of order){
  const members=tasks.filter(t=>memberships.get(t.itemId)!.id===id);if(!members.length)continue;
  const memberIds=new Set(members.map(t=>t.itemId));
  // Preserve same-lane ordering through paths that leave and re-enter the lane.
  // These ancestry constraints position cards only; never draw invented shortcut arrows.
  const local=layoutMilestoneGraph(members.map(t=>({...t,dependsOn:[...ancestors(t.itemId)].filter(id=>memberIds.has(id))})));
  const height=Math.max(180,local.height+56);
  lanes.push({id,label:memberships.get(members[0].itemId)!.label,y,height,width:local.width+32,count:members.length,owners:[...new Set(members.map(t=>rows.get(t.itemId)!.assigned_agent_id))]});
  nodes.push(...local.nodes.map(n=>({...n,x:n.x+16,y:n.y+y+52,laneId:id})));
  paths.push(...local.paths.map(e=>({...e,points:e.points.map(p=>({x:p.x+16,y:p.y+y+52}))})));
  width=Math.max(width,local.width+32);y+=height+20;
 }
 const routed=edges.map(e=>{const from=nodes.find(n=>n.id===e.from)!,to=nodes.find(n=>n.id===e.to)!;return {...e,points:routeBetweenCards(from,to,from.laneId===to.laneId?nodes.filter(n=>n.laneId===from.laneId):nodes)};});
 return {nodes,lanes,edges,paths:routed,originalEdges:full.edges,width,height:y,error:null};
}

// Orthogonal visibility-grid routing: no segment may pass through a task rectangle.
function routeBetweenCards(from:{x:number;y:number},to:{x:number;y:number},nodes:{x:number;y:number}[]){
 const start={x:from.x+GRAPH_CARD.width,y:from.y+GRAPH_CARD.height/2},end={x:to.x,y:to.y+GRAPH_CARD.height/2};
 const xs=[...new Set([start.x,end.x,...nodes.flatMap(n=>[n.x-16,n.x+GRAPH_CARD.width+16])])].sort((a,b)=>a-b);
 const ys=[...new Set([start.y,end.y,...nodes.flatMap(n=>[n.y-16,n.y+GRAPH_CARD.height+16])])].sort((a,b)=>a-b);
 const w=xs.length,source=ys.indexOf(start.y)*w+xs.indexOf(start.x),target=ys.indexOf(end.y)*w+xs.indexOf(end.x);
 const blocked=(a:number,b:number)=>{const x1=xs[a%w],y1=ys[Math.floor(a/w)],x2=xs[b%w],y2=ys[Math.floor(b/w)];return nodes.some(n=>x1===x2?x1>n.x+.1&&x1<n.x+GRAPH_CARD.width-.1&&Math.max(y1,y2)>n.y+.1&&Math.min(y1,y2)<n.y+GRAPH_CARD.height-.1:y1>n.y+.1&&y1<n.y+GRAPH_CARD.height-.1&&Math.max(x1,x2)>n.x+.1&&Math.min(x1,x2)<n.x+GRAPH_CARD.width-.1);};
 if(start.y===end.y&&!blocked(source,target))return [start,end];
 const queue=[source],previous=new Map<number,number>([[source,-1]]);
 for(let i=0;i<queue.length&&!previous.has(target);i++){const a=queue[i],x=a%w,y=Math.floor(a/w);for(const b of [x+1<w?a+1:-1,y+1<ys.length?a+w:-1,y>0?a-w:-1,x>0?a-1:-1]){if(b<0||previous.has(b)||blocked(a,b))continue;previous.set(b,a);queue.push(b);}}
 if(!previous.has(target))return [start,end];
 const path:{x:number;y:number}[]=[];for(let a=target;a!==-1;a=previous.get(a)!)path.unshift({x:xs[a%w],y:ys[Math.floor(a/w)]});
 return path.filter((p,i)=>!i||i===path.length-1||!((path[i-1].x===p.x&&p.x===path[i+1].x)||(path[i-1].y===p.y&&p.y===path[i+1].y)));
}
