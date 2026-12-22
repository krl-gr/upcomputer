import { useMemo, useState } from "react";
import type { EnvironmentId } from "@t3tools/contracts";
import {
  ArtifactFilters,
  artifactListStatus,
  ArtifactListView,
  artifactTags,
  DEFAULT_ARTIFACT_FILTERS,
  matchingArtifacts,
  type ScopedArtifact,
} from "@t3tools/tasks-client/artifacts/artifactLists";

import { useLocalStorage } from "../../../../apps/web/src/hooks/useLocalStorage.ts";
import { filterIdsToComputerScope } from "../../../../apps/web/src/sidebarComputers/sidebarComputers.logic.ts";
import { useSidebarComputerScope } from "../../../../apps/web/src/sidebarComputers/sidebarComputerSelection.ts";
import { usePrimaryEnvironmentId } from "../../../../apps/web/src/state/environments.ts";
import { filterByProjectFilter } from "../ui/projectFilter.ts";
import { type TasksWebProject, tasksEnvironmentIds } from "../ui/shared.ts";
import { taskProjectsOf } from "../ui/taskProjects.ts";
import { useSidebarProjectSnapshots } from "../ui/useWorkspaceData.ts";
import { artifactStore, useArtifacts } from "./artifactData.ts";

export type ArtifactProjects = ReadonlyMap<string, TasksWebProject>;

export const projectOf = (projects: ArtifactProjects, artifact: ScopedArtifact) =>
  projects.get(`${artifact.environmentId}:${artifact.projectId}`) ?? null;

function useProjects() {
  const groups = useSidebarProjectSnapshots();
  return useMemo(() => {
    const projects = taskProjectsOf(groups);
    return {
      groups,
      list: projects,
      byKey: new Map<string, TasksWebProject>(
        projects.map((project) => [`${project.environmentId}:${project.id}`, project]),
      ),
    };
  }, [groups]);
}

export const useArtifactProject = (artifact: ScopedArtifact) =>
  projectOf(useProjects().byKey, artifact);

/** The list behind the page and the panel entry, with the controls that narrow it. */
export function useArtifactBrowser(scope: "page" | "panel") {
  const [filters, setFilters] = useLocalStorage(
    `upcomputer:artifacts:filters:${scope}`,
    DEFAULT_ARTIFACT_FILTERS,
    ArtifactFilters,
  );
  const [view, setView] = useLocalStorage<ArtifactListView, ArtifactListView>(
    "upcomputer:artifacts:view",
    "grid",
    ArtifactListView,
  );
  const [projectKey, setProjectKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const projects = useProjects();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const computerScope = useSidebarComputerScope();
  const environmentIds: ReadonlyArray<EnvironmentId> = filterIdsToComputerScope(
    tasksEnvironmentIds(projects.list, primaryEnvironmentId),
    computerScope,
  );
  const all = useArtifacts(environmentIds);
  const group = projects.groups.find((candidate) => candidate.projectKey === projectKey);
  const artifacts = useMemo(
    () =>
      matchingArtifacts(
        filterByProjectFilter(
          all.artifacts,
          group
            ? {
                key: group.projectKey,
                label: group.displayName,
                projectRefs: group.memberProjectRefs,
              }
            : null,
        ),
        filters,
        query,
      ),
    [all.artifacts, group, filters, query],
  );
  return {
    artifacts,
    status: artifactListStatus(all, artifacts),
    tags: artifactTags(all.artifacts),
    projects: projects.byKey,
    projectGroups: projects.groups,
    /** One project is chosen, so rows need not name it. */
    projectKey: group ? projectKey : null,
    setProjectKey,
    /** How many filters hold something back or add archived ones; the view is not one. */
    filterCount: [group !== undefined, filters.tags.length > 0, filters.archived].filter(Boolean)
      .length,
    filters,
    setFilters,
    view,
    setView,
    query,
    setQuery,
    reset: () => {
      setFilters(DEFAULT_ARTIFACT_FILTERS);
      setProjectKey(null);
    },
    retry: () => {
      for (const environmentId of environmentIds) artifactStore.retryList(environmentId);
    },
  };
}
export type ArtifactBrowser = ReturnType<typeof useArtifactBrowser>;
