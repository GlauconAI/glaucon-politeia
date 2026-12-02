import {it,expect} from 'vitest';
import {layoutMilestoneGraph} from '../lib/observatory/milestone-graph';
const tasks=[{itemId:'a',reviewerAgentId:'socrates',dependsOn:[]},{itemId:'b',reviewerAgentId:'socrates',dependsOn:['a']},{itemId:'c',reviewerAgentId:'socrates',dependsOn:['a']},{itemId:'d',reviewerAgentId:'socrates',dependsOn:['b','c']}];
it('lays out fork and join using real Dagre without losing dependency edges',()=>{
 const graph=layoutMilestoneGraph(tasks);expect(graph.error).toBeNull();
 const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
 expect(nodes.get('b')!.x).toBe(nodes.get('c')!.x);expect(nodes.get('b')!.y).not.toBe(nodes.get('c')!.y);
 expect(nodes.get('a')!.x).toBeLessThan(nodes.get('b')!.x);expect(nodes.get('d')!.x).toBeGreaterThan(nodes.get('c')!.x);
 expect(graph.edges.map(e=>`${e.from}→${e.to}`)).toEqual(['a→b','a→c','b→d','c→d']);
});
it('rejects cycles and missing predecessors rather than silently dropping tasks',()=>{
 expect(layoutMilestoneGraph([{...tasks[0],dependsOn:['b']},tasks[1]]).error).toMatch(/环/);
 expect(layoutMilestoneGraph([{...tasks[0],dependsOn:['missing']}]).error).toMatch(/缺失/);
 expect(layoutMilestoneGraph([tasks[0],tasks[0]]).error).toMatch(/重复/);
 expect(layoutMilestoneGraph([]).nodes).toHaveLength(0);
});
