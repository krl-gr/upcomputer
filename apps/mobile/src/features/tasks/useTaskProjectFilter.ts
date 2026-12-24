import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";

import { useProjects } from "../../state/entities";
import { useWorkspaceState } from "../../state/workspace";
import { projectsForFilter } from "./taskListState";
import { chooseTasksEnvironment, tasksEnvironments } from "./taskListState";
import { updateTasksPreferences, useTasksPreferences } from "./tasksPreferences";

export interface TaskProjectFilter {
  readonly environmentId: EnvironmentId | null;
  readonly selected: EnvironmentProject | null;
  /** The projects with worker tasks, A to Z, and the chosen one. */
  readonly withTasks: readonly EnvironmentProject[];
  /** The computer's other projects, A to Z. */
  readonly others: readonly EnvironmentProject[];
  readonly select: (projectId: string | null) => void;
}

/** The Tasks list's project filter for the computer the Tasks tab shows. */
export function useTaskProjectFilter(): TaskProjectFilter {
  const { environments } = useWorkspaceState();
  const preferences = useTasksPreferences();
  const environmentId = chooseTasksEnvironment(
    tasksEnvironments(environments),
    preferences.environmentId as EnvironmentId | null,
  );
  const projects = useProjects().filter((project) => project.environmentId === environmentId);
  const { workerFilters, projectsWithTasks } = preferences;
  const selected = projects.find((project) => project.id === workerFilters.projectId) ?? null;
  return {
    environmentId,
    selected,
    ...projectsForFilter(projects, projectsWithTasks, selected?.id ?? null),
    select: (projectId) =>
      updateTasksPreferences({ workerFilters: { ...workerFilters, projectId } }),
  };
}
