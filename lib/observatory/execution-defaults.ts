import {defaultSnapshotRouteDependencies} from '@/app/api/concerto/project-work-snapshot/route';
import {defaultConcertoPublicDependencies} from './concerto-public-route';
import {createSupabaseAdminClient} from '@/lib/supabase/admin';
import {createExecutionRepository} from './execution-repository';
import {createExecutionHandlers} from './execution-route';
export const executionHandlers=createExecutionHandlers({keyConfiguration:defaultSnapshotRouteDependencies.keyConfiguration,projects:defaultSnapshotRouteDependencies.projects,item:async id=>{const item=await defaultConcertoPublicDependencies.items().get(id);const projectKey=item?.project_key??item?.project_ref;return projectKey?{projectKey}:null;},repository:()=>createExecutionRepository(createSupabaseAdminClient())});
