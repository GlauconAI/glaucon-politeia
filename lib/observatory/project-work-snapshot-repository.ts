import "server-only";

import {
  validateProjectWorkSnapshot,
  validateMilestoneWorkSnapshot,
  type ProjectWorkSnapshot,
} from "@/lib/observatory/project-work-snapshot";

export interface ProjectWorkSnapshotClient {
  rpc(
    name: "read_observatory_project_work_snapshot" | "read_concerto_milestone_work_snapshot",
    args: { p_project_key: string },
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export function createProjectWorkSnapshotRepository(
  client: ProjectWorkSnapshotClient,
) {
  return {
    async readMilestone(projectKey:string){
      const {data,error}=await client.rpc('read_concerto_milestone_work_snapshot',{p_project_key:projectKey});
      if(error||data===null)throw new Error('Milestone snapshot unavailable');
      return validateMilestoneWorkSnapshot(data,projectKey);
    },
    async read(projectKey: string): Promise<ProjectWorkSnapshot> {
      const { data, error } = await client.rpc(
        "read_observatory_project_work_snapshot",
        { p_project_key: projectKey },
      );
      if (error || data === null) {
        throw new Error("Authoritative Project Work snapshot unavailable");
      }
      return validateProjectWorkSnapshot(data, projectKey);
    },
  };
}
