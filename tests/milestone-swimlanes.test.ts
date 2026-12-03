import {it,expect} from 'vitest';
import {layoutMilestoneLanes} from '../lib/observatory/milestone-graph';
const task=(itemId:string,dependsOn:string[]=[])=>({itemId,dependsOn,reviewerAgentId:'socrates'});
const items=[{id:'a',title:'M4-ENG-PREP 工程准备',assigned_agent_id:'plato'},{id:'b',title:'M4-STORY-BRIEF 叙事简报',assigned_agent_id:'herodotus'},{id:'c',title:'M4-STORY-IMPLEMENT 剧情实现',assigned_agent_id:'plato'},{id:'d',title:'M4-PUZZLE-IMPLEMENT 残局实现',assigned_agent_id:'plato'}];
it('hides only transitive duplicate arrows and leaves the task contract untouched',()=>{
 const tasks=[task('a'),task('b',['a']),task('c',['a','b']),task('d',['a'])];const original=JSON.stringify(tasks);
 const g=layoutMilestoneLanes(tasks,items);
 expect(g.error).toBeNull();expect(g.originalEdges).toHaveLength(4);expect(g.edges).toHaveLength(3);expect(g.edges).not.toContainEqual({from:'a',to:'c'});expect(JSON.stringify(tasks)).toBe(original);
 expect(g.lanes.map(l=>l.label)).toEqual(['共同前置','剧情','残局']);
});
it('preserves genuinely parallel branches and joins rather than inventing a sequence',()=>{
 const g=layoutMilestoneLanes([task('a'),task('b',['a']),task('c',['a']),task('d',['b','c','a'])],items.map(i=>({...i,title:'普通任务'})));
 expect(g.edges.map(e=>`${e.from}:${e.to}`)).toEqual(['a:b','a:c','b:d','c:d']);
 const nodes=new Map(g.nodes.map(n=>[n.id,n]));expect(nodes.get('b')!.x).toBe(nodes.get('c')!.x);expect(nodes.get('b')!.y).not.toBe(nodes.get('c')!.y);
});
it('retains cross-lane dependencies as inspectable data and keeps lane bands disjoint',()=>{
 const g=layoutMilestoneLanes([task('a'),task('b',['a']),task('c',['b']),task('d',['c'])],items);
 expect(g.edges.filter(e=>g.nodes.find(n=>n.id===e.from)!.laneId!==g.nodes.find(n=>n.id===e.to)!.laneId)).toHaveLength(2);
 for(let n=1;n<g.lanes.length;n++)expect(g.lanes[n].y).toBeGreaterThanOrEqual(g.lanes[n-1].y+g.lanes[n-1].height);
});
it('rejects cycles and missing task records instead of deleting inconvenient edges',()=>{
 expect(layoutMilestoneLanes([task('a',['b']),task('b',['a'])],items).error).toMatch(/环/);
 expect(layoutMilestoneLanes([task('missing')],items).error).toMatch(/不可用/);
});
it('classifies by task identity before incidental words in a description',()=>{
 const g=layoutMilestoneLanes([task('a')],[{...items[0],title:'Asgard Archaea｜M4-HELP 设置、帮助和教程重看'}]);
 expect(g.lanes.map(l=>l.label)).toEqual(['共享界面与能力']);
});
it('preserves reachability for all pairs across varied deterministic DAGs',()=>{
 for(let seed=1;seed<=12;seed++){
  const ids=Array.from({length:10},(_,i)=>String(i));
  const tasks=ids.map((id,i)=>task(id,ids.slice(0,i).filter((_,j)=>(i*17+j*11+seed)%5<2)));
  const g=layoutMilestoneLanes(tasks,ids.map(id=>({id,title:'普通任务',assigned_agent_id:'plato'})));
  const reachable=(edges:{from:string;to:string}[],from:string,to:string):boolean=>{const seen=new Set([from]);const queue=[from];while(queue.length){const next=queue.shift()!;for(const e of edges.filter(e=>e.from===next)){if(e.to===to)return true;if(!seen.has(e.to)){seen.add(e.to);queue.push(e.to);}}}return false;};
  for(const from of ids)for(const to of ids)expect(reachable(g.edges,from,to)).toBe(reachable(g.originalEdges,from,to));
 }
});
it('preserves within-lane ordering even when the path travels through another lane',()=>{
 const g=layoutMilestoneLanes([task('a'),task('b',['a']),task('c',['b'])],[{...items[0],title:'M4-STORY 起点'},{...items[1],title:'M4-PUZZLE 中间前置'},{...items[2],title:'M4-STORY 后续'}]);
 expect(g.nodes.find(n=>n.id==='c')!.x).toBeGreaterThan(g.nodes.find(n=>n.id==='a')!.x);
 expect(g.edges).toEqual([{from:'a',to:'b'},{from:'b',to:'c'}]);
});
