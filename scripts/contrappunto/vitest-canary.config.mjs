import {defineConfig} from 'vitest/config';
import path from 'node:path';
const root=process.cwd();
export default defineConfig({resolve:{alias:{'@':root,'server-only':path.join(root,'tests/server-only.ts')}},test:{environment:'node',include:['scripts/contrappunto/loop-canary.mjs'],setupFiles:[],maxWorkers:1}});
