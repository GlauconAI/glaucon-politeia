import {it,expect,vi,afterEach} from 'vitest';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
let ownedDirectory:string|undefined;
let snapshotPath:string;
import {loadLocalPreviewData} from '../lib/observatory/local-planning-preview-data';
const id='11111111-1111-4111-8111-111111111111';
const fixture={snapshotAsOf:'2026-12-02T00:00:00Z',snapshotRevision:'a'.repeat(32),projectKey:'shared/asgard-archaea',plans:[{version:1,phase:'active',note:'只读投影',versionLabel:'未分配',isProjection:true,plan:{projectKey:'shared/asgard-archaea',milestoneRef:'M4',title:'当前阶段',goal:'目标',acceptanceCriteria:'通过',ownerAgentId:'socrates',tasks:[{itemId:id,reviewerAgentId:'unassigned',dependsOn:[]}]}}],items:[{id,title:'任务',state:'ready',assigned_agent_id:'plato',project_key:null,project_ref:'shared/asgard-archaea'}],sourceNotes:['read-only snapshot'],agents:['plato']};
function enable(){vi.stubEnv('NODE_ENV','development');vi.stubEnv('CONCERTO_LOCAL_PREVIEW','1');ownedDirectory=mkdtempSync(join(tmpdir(),'concerto-preview-test-'));snapshotPath=join(ownedDirectory,'snapshot.json');vi.stubEnv('CONCERTO_PREVIEW_DATA_FILE',snapshotPath);writeFileSync(snapshotPath,JSON.stringify(fixture));}
afterEach(()=>{vi.unstubAllEnvs();if(ownedDirectory)rmSync(ownedDirectory,{recursive:true});ownedDirectory=undefined;});
it('accepts legacy project_ref fallback without rewriting source state',async()=>{enable();const result=await loadLocalPreviewData();expect(result.items[0].project_key).toBeNull();expect(result.items[0].state).toBe('ready');});
it('never reads private local snapshot files in production',async()=>{enable();vi.stubEnv('NODE_ENV','production');await expect(loadLocalPreviewData()).rejects.toThrow('LOCAL_PREVIEW_DISABLED');});
it('rejects foreign or missing task membership',async()=>{enable();writeFileSync(snapshotPath,JSON.stringify({...fixture,items:[{...fixture.items[0],project_ref:'shared/other'}]}));await expect(loadLocalPreviewData()).rejects.toThrow();writeFileSync(snapshotPath,JSON.stringify({...fixture,items:[]}));await expect(loadLocalPreviewData()).rejects.toThrow('INVALID_PREVIEW_MEMBERSHIP');});
