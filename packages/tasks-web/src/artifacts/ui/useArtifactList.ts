import { useMemo } from "react";
import * as Schema from "effect/Schema";
import { TaskArchiveFilter } from "@t3tools/tasks-contracts/v1";

import { useLocalStorage } from "../../../../../apps/web/src/hooks/useLocalStorage.ts";
import { useTasksWorkspaceData } from "../../ui/useWorkspaceData.ts";
import { currentVersion } from "../model.ts";
import { useArtifacts } from "../prototype/store.ts";

export const ArtifactFilters = Schema.Struct({
  tags: Schema.Array(Schema.String),
  archive: TaskArchiveFilter,
});
export type ArtifactFilters = typeof ArtifactFilters.Type;
export const DEFAULT_ARTIFACT_FILTERS: ArtifactFilters = { tags: [], archive: "active" };

export const useArtifactFilters = (scope: "page" | "panel") =>
  useLocalStorage(
    `upcomputer:artifacts:filters:${scope}`,
    DEFAULT_ARTIFACT_FILTERS,
    ArtifactFilters,
  );

/** Pictures or rows. One choice for the panel and the page. */
export const ArtifactListView = Schema.Literals(["grid", "list"]);
export type ArtifactListView = typeof ArtifactListView.Type;

export const useArtifactListView = () =>
  useLocalStorage<ArtifactListView, ArtifactListView>(
    "upcomputer:artifacts:view",
    "grid",
    ArtifactListView,
  );

export function useArtifactProjects() {
  const { projects } = useTasksWorkspaceData(false);
  return useMemo(
    () => new Map(projects.map((project) => [project.name, project] as const)),
    [projects],
  );
}

export const useArtifactProject = (name: string) => useArtifactProjects().get(name) ?? null;

/** The artifacts that match, last updated first, and every tag in use. */
export function useArtifactList(
  filters: ArtifactFilters,
  projectName: string | null,
  query: string,
) {
  const artifacts = useArtifacts();
  return useMemo(() => {
    const words = query.trim().toLowerCase();
    return {
      tags: [...new Set(artifacts.flatMap((artifact) => artifact.tags))].sort(),
      artifacts: artifacts
        .filter(
          (artifact) =>
            (filters.archive === "all" ||
              (artifact.archivedAt === null) === (filters.archive === "active")) &&
            (projectName === null || artifact.projectName === projectName) &&
            filters.tags.every((tag) => artifact.tags.includes(tag)) &&
            (words === "" ||
              `${artifact.title} ${artifact.tags.join(" ")}`.toLowerCase().includes(words)),
        )
        .toSorted((left, right) =>
          currentVersion(right).createdAt.localeCompare(currentVersion(left).createdAt),
        ),
    };
  }, [artifacts, filters, projectName, query]);
}
