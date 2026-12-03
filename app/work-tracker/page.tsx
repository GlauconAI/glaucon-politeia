import Link from "next/link";
import {MilestonePlanSchema} from "@/lib/observatory/concerto-planning";
import { randomUUID } from "node:crypto";

import { redirect } from "next/navigation";

import { WorkTrackerCaptureDrawer } from "@/components/observatory/WorkTrackerCaptureDrawer";
import {
  WorkTrackerBoard,
  type WorkTrackerBoardState,
} from "@/components/observatory/WorkTrackerBoard";
import { getCurrentObservatoryAdmin } from "@/lib/observatory/admin-auth";
import { loadObservatoryOverviewState } from "@/lib/observatory/dashboard-state";
import {
  createObservatoryRepository,
  type ObservatoryRepositoryClient,
} from "@/lib/observatory/repository";
import {
  buildWorkTrackerProjectOptions,
  filterTrackedWorkTrackerProjects,
} from "@/lib/observatory/work-tracker-projects";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function loadWorkTrackerState(): Promise<WorkTrackerBoardState> {
  try {
    const supabase = await createSupabaseServerClient();
    const repository = createObservatoryRepository(
      supabase as unknown as ObservatoryRepositoryClient,
    );
    const [items, activeClaims, versions] = await Promise.all([
      repository.listWorkItems(),
      repository.listActiveWorkItemClaims(),
      repository.listProjectVersions(),
    ]);
    return {
      status: "ready",
      items: items.map(item=>({...item,project_key:item.project_key??versions.find(v=>v.id===item.project_version_id)?.project_key??null})),
      activeClaims,
      versions,
      evaluatedAt: new Date().toISOString(),
    };
  } catch {
    return {
      status: "error",
      message: "Concerto is temporarily unavailable. Try again.",
    };
  }
}

type SearchParams = Record<string, string | string[] | undefined>;

function searchValue(params: SearchParams, key: string): string | undefined {
  const candidate = params[key];
  return Array.isArray(candidate) ? candidate[0] : candidate;
}

export default async function WorkTrackerPage({
  searchParams = Promise.resolve({}),
}: {
  searchParams?: Promise<SearchParams>;
} = {}) {
  const currentAdmin = await getCurrentObservatoryAdmin();

  if (!currentAdmin) {
    redirect("/auth?redirectTo=/work-tracker");
  }

  const [state, overviewState, params] = await Promise.all([
    loadWorkTrackerState(),
    loadObservatoryOverviewState(),
    searchParams,
  ]);
  if (overviewState.status !== "ready") {
    return (
      <section className="observatory-page work-tracker-page">
        <div className="work-tracker-error">
          <p role="alert">Concerto is temporarily unavailable. Try again.</p>
        </div>
      </section>
    );
  }
  if (state.status !== "ready") {
    return (
      <section className="observatory-page work-tracker-page">
        <div className="work-tracker-error">
          <p role="alert">{state.message}</p>
        </div>
      </section>
    );
  }
  const projects = buildWorkTrackerProjectOptions(overviewState.snapshot.registry);
  const agentIds = overviewState.snapshot.agents?.map((agent) => agent.id) ?? [];
  const trackedProjects = filterTrackedWorkTrackerProjects(projects, state.items);
  const requestedProject = searchValue(params, "project");
  const initialProjectKey = trackedProjects.some(
    (project) => project.projectKey === requestedProject,
  )
    ? requestedProject!
    : "all";
  const initialIdempotencyKey = `observatory-capture-${randomUUID()}`;
  const requestedVersion = searchValue(params, "version");
  let versions = state.versions ?? [];
  if (projects.length > 0) {
    const missingBacklogs = projects
      .filter((project) => !versions.some((version) => version.project_key === project.projectKey && version.is_backlog))
      .map((project) => project.projectKey);
    if (missingBacklogs.length > 0) {
      try {
        const supabase = await createSupabaseServerClient();
        const repository = createObservatoryRepository(supabase as unknown as ObservatoryRepositoryClient);
        versions = await repository.ensureProjectBacklogs(projects.map((project) => project.projectKey));
      } catch {
        return (
          <section className="observatory-page work-tracker-page">
            <div className="work-tracker-error"><p role="alert">Concerto Project Versions are temporarily unavailable. Try again.</p></div>
          </section>
        );
      }
    }
  }
  const initialProjectVersionId = initialProjectKey !== "all" && versions.some(
    (version) => version.id === requestedVersion && version.project_key === initialProjectKey,
  ) ? requestedVersion! : "all";
  const initialView = searchValue(params, "view") === "completed" ? "completed" : "active";
  const requestedMilestone=searchValue(params,"milestone");
  let milestonePlans:{projectKey:string;milestoneRef:string;title:string;itemIds:string[];goal?:string;acceptanceCriteria?:string;ownerAgentId?:string}[]=[];
  try{
    const client=await createSupabaseServerClient();
    const result=await client.from("concerto_milestone_plans").select("plan");
    if(result.error)throw new Error("Planning unavailable");
    milestonePlans=(result.data??[]).map(row=>{const plan=MilestonePlanSchema.parse(row.plan);return {projectKey:plan.projectKey,milestoneRef:plan.milestoneRef,title:plan.title,goal:plan.goal,acceptanceCriteria:plan.acceptanceCriteria,ownerAgentId:plan.ownerAgentId,itemIds:plan.tasks.map(t=>t.itemId)};});
  }catch{/* Existing Work Items remain usable if planning is temporarily unavailable. */}

  return (
    <section className="observatory-page work-tracker-page">
      <header className="observatory-hero">
        <div>
          <p className="eyebrow shell-path">402v /work-tracker</p>
          <h1>Concerto</h1>
          <Link href="/work-tracker/planning">全景规划</Link>
          <p className="concerto-product-subtitle">Work Tracker</p>
          <p className="concerto-product-slogan">Where work and minds move in concert.</p>
        </div>
        <div className="work-tracker-hero-actions">
          <div className="shell-status-line" aria-label="Concerto access">
            <span>mode: admin</span>
            <span>workflow: audited write</span>
            <span>agent claim: bounded</span>
          </div>
          <WorkTrackerCaptureDrawer
            initialIdempotencyKey={initialIdempotencyKey}
            projects={projects}
            agentIds={agentIds}
            versions={versions}
          />
        </div>
      </header>

      <div className="observatory-layout work-tracker-layout">
        <WorkTrackerBoard
          state={state}
          projects={projects}
          initialProjectKey={initialProjectKey}
          initialProjectVersionId={initialProjectVersionId}
          initialView={initialView}
          versions={versions}
          urlProjectKey={requestedProject}
          initialMilestoneRef={requestedMilestone}
          milestonePlans={milestonePlans}
        />
      </div>
    </section>
  );
}
