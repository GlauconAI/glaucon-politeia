import {
  defaultAgentWorkItemApiDependencies,
} from "@/app/api/concerto/work-items/route";
import { jsonResponse } from "@/app/api/dashboard/work-items/claims/route";
import { AgentClaimAuthError, authenticateAgentClaimRequest } from "@/lib/observatory/agent-claim-auth";
import { normalizeRegistryOwnerAgentId } from "@/lib/observatory/agent-work-item-api";
import {
  createProjectWorkSnapshotRepository,
  type ProjectWorkSnapshotClient,
} from "@/lib/observatory/project-work-snapshot-repository";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadObservatoryOverviewState } from "@/lib/observatory/dashboard-state";

const PROJECT_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export interface SnapshotRouteDependencies {
  keyConfiguration(): string | undefined;
  projects: typeof defaultAgentWorkItemApiDependencies.projects;
  repository(): Pick<ReturnType<typeof createProjectWorkSnapshotRepository>,"read"> & Partial<Pick<ReturnType<typeof createProjectWorkSnapshotRepository>,"readMilestone">>;
}

export const defaultSnapshotRouteDependencies: SnapshotRouteDependencies = {
  keyConfiguration: defaultAgentWorkItemApiDependencies.keyConfiguration,
  projects: async () => {
    const state = await loadObservatoryOverviewState();
    if (state.status !== "ready") throw new Error("Registry unavailable");
    return {
      projects: state.snapshot.registry.project_groups.flatMap((group) =>
        group.projects.map((project) => ({
          projectKey: project.project_key,
          title: project.title ?? project.name,
          owner: project.project_owner ?? group.owner,
          status: project.status,
        })),
      ),
      agentIds: state.snapshot.agents?.map((agent) => agent.id) ?? [],
    };
  },
  repository: () => createProjectWorkSnapshotRepository(
    createSupabaseAdminClient() as unknown as ProjectWorkSnapshotClient,
  ),
};

export function createProjectWorkSnapshotHandler(
  dependencies: SnapshotRouteDependencies,
) {
  return async function GET(request: Request) {
    let agentId: string;
    try {
      agentId = authenticateAgentClaimRequest(
        request.headers.get("authorization"), dependencies.keyConfiguration(),
      ).agentId;
    } catch (error) {
      return jsonResponse({ error: error instanceof AgentClaimAuthError && error.code !== "UNCONFIGURED"
        ? "UNAUTHORIZED" : "UNAVAILABLE" }, error instanceof AgentClaimAuthError && error.code !== "UNCONFIGURED" ? 401 : 503);
    }
    const url = new URL(request.url);
    const projectKey = url.searchParams.get("projectKey");
    const schemaVersion=url.searchParams.get("schemaVersion");
    const expectedRevision = url.searchParams.get("expectedRevision");
    if ((schemaVersion!==null&&schemaVersion!=="milestone") || !projectKey || !PROJECT_KEY.test(projectKey) ||
        (expectedRevision !== null && !/^[a-f0-9]{32}$/u.test(expectedRevision))) {
      return jsonResponse({ error: "INVALID_REQUEST" }, 400);
    }
    try {
      const registry = await dependencies.projects();
      const project = registry.projects.find((entry) => entry.projectKey === projectKey);
      if (!project || normalizeRegistryOwnerAgentId(project.owner) !== agentId) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }
      const repository=dependencies.repository();
      if(schemaVersion==="milestone"&&!repository.readMilestone)throw new Error("UNAVAILABLE");
      const snapshot = schemaVersion==="milestone" ? await repository.readMilestone!(projectKey) : await repository.read(projectKey);
      if (expectedRevision !== null &&
          snapshot.snapshot_revision !== expectedRevision) {
        return jsonResponse({ error: "SNAPSHOT_DRIFT" }, 409);
      }
      return jsonResponse(snapshot, 200);
    } catch {
      return jsonResponse({ error: "UNAVAILABLE" }, 503);
    }
  };
}

export const GET = createProjectWorkSnapshotHandler(
  defaultSnapshotRouteDependencies,
);
