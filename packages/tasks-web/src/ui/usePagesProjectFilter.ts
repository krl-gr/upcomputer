import { useMemo } from "react";

import {
  ALL_CHOICE,
  type FilterChoice,
  isAllChoice,
  isNoChoice,
} from "@t3tools/tasks-client/filterChoice";
import type { ViewProjectFilter } from "./projectFilter.ts";
import { type TaskFiltersScope, usePagesProjectChoice } from "./pageFilters.ts";
import { useSidebarProjectSnapshots } from "./useWorkspaceData.ts";

/**
 * The projects chosen in the Tasks filters, kept across visits. It neither
 * reads nor sets the sidebar's project scope. The filter's identity only
 * changes when the choice or its member projects change (the snapshots are
 * recomputed whenever any project changes, which would otherwise restart queries).
 */
export function usePagesProjectFilter(scope?: TaskFiltersScope) {
  const [saved, setProjectChoice] = usePagesProjectChoice(scope);
  const projectGroups = useSidebarProjectSnapshots();
  const chosen = projectGroups.filter((group) => saved.values.includes(group.projectKey));
  // A project that is gone filters nothing.
  const projectChoice: FilterChoice =
    chosen.length === 0
      ? isNoChoice(saved)
        ? saved
        : ALL_CHOICE
      : { mode: saved.mode, values: chosen.map((group) => group.projectKey) };
  const signature = isAllChoice(projectChoice)
    ? null
    : JSON.stringify([
        projectChoice,
        chosen.flatMap((group) =>
          group.memberProjectRefs.map((ref) => [ref.environmentId, ref.projectId]),
        ),
      ]);
  const projectFilter = useMemo<ViewProjectFilter | null>(
    () =>
      signature === null
        ? null
        : {
            key: JSON.stringify(projectChoice),
            projectRefs: chosen.flatMap((group) => group.memberProjectRefs),
            except: projectChoice.mode === "except",
            several: projectChoice.mode === "except" || chosen.length > 1,
          },
    // Keyed by value, not identity.
    [signature],
  );
  return { projectFilter, projectGroups, projectChoice, setProjectChoice };
}
