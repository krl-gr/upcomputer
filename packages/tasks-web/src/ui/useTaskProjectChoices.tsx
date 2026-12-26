import { useEffect } from "react";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";

import { useLocalStorage } from "../../../../apps/web/src/hooks/useLocalStorage.ts";
import { useSidebarScratchProject } from "../../../../apps/web/src/sidebarProjects/sidebarProjectIcons.tsx";
import { ALL_FILTER } from "@t3tools/tasks-client/filterChoice";
import { projectFilterOptions } from "./ProjectFilterSelect.tsx";
import type { TaskProjectFilter } from "./TaskFilters.tsx";
import type { usePagesProjectFilter } from "./usePagesProjectFilter.ts";

const NO_PROJECTS: readonly string[] = [];
const ProjectsWithTasks = Schema.Array(Schema.String);

/**
 * The projects the list has shown tasks of, as `environment:project`, which the project filter
 * lists first. Remembered, so choosing one does not fold the others away.
 */
function useProjectsWithTasks(
  tasks: ReadonlyArray<{ readonly environmentId: EnvironmentId; readonly projectId: ProjectId }>,
): ReadonlySet<string> {
  const [known, setKnown] = useLocalStorage(
    "upcomputer:tasks:projects-with-tasks",
    NO_PROJECTS,
    ProjectsWithTasks,
  );
  const seen = [
    ...new Set([...known, ...tasks.map((task) => `${task.environmentId}:${task.projectId}`)]),
  ];
  const newlySeen = seen.length > known.length ? seen.join(" ") : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stores the projects this list showed tasks of
  useEffect(() => {
    if (newlySeen !== null) setKnown(newlySeen.split(" "));
  }, [newlySeen, setKnown]);
  return new Set(seen);
}

/** The Project section of the Tasks filters: the sidebar's projects, and which of them show. */
export function useTaskProjectChoices(
  projects: ReturnType<typeof usePagesProjectFilter>,
  tasks: Parameters<typeof useProjectsWithTasks>[0],
): TaskProjectFilter {
  const gt = useGT();
  const { projectGroups, projectChoice, setProjectChoice } = projects;
  const scratch = useSidebarScratchProject(projectGroups);
  const withTasks = useProjectsWithTasks(tasks);
  const used = new Set(
    projectGroups
      .filter((group) =>
        group.memberProjectRefs.some((ref) =>
          withTasks.has(`${ref.environmentId}:${ref.projectId}`),
        ),
      )
      .map((group) => group.projectKey),
  );
  return {
    options: projectFilterOptions({ projectGroups, scratch }, gt)
      .filter((option) => option.value !== ALL_FILTER)
      .map((option) => ({ ...option, used: used.has(option.value) })),
    choice: projectChoice,
    onChange: setProjectChoice,
  };
}
