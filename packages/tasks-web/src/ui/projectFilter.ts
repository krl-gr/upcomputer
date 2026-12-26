import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import { TASK_LAST_RUN_NONE, type TaskPageInput } from "@t3tools/tasks-contracts/v1";

import type { TaskQueryLane } from "@t3tools/tasks-client/state/taskLanes";
import type { TasksStateTarget } from "@t3tools/tasks-client/state/tasksState";
import { type FilterChoice, isAllChoice, isNoChoice } from "@t3tools/tasks-client/filterChoice";
import { NO_RUNS_FILTER, type TasksPageFilters } from "./pageFilters.ts";

/**
 * The logical projects chosen in a list's filters (grouped as the sidebar
 * groups projects). A logical project may group several physical projects,
 * possibly across environments. `null` everywhere means "All projects".
 */
export interface ViewProjectFilter {
  /** Changes with the choice. */
  readonly key: string;
  readonly projectRefs: ReadonlyArray<ScopedProjectRef>;
  /** Shows every project except these. */
  readonly except?: boolean;
  /** Can show tasks of more than one logical project, so rows say which. */
  readonly several?: boolean;
}

function viewProjectKey(environmentId: EnvironmentId, projectId: ProjectId): string {
  return `${environmentId}:${projectId}`;
}

function projectFilterKeys(filter: ViewProjectFilter | null): ReadonlySet<string> | null {
  return filter
    ? new Set(filter.projectRefs.map((ref) => viewProjectKey(ref.environmentId, ref.projectId)))
    : null;
}

/** Shown projects' keys in the sidebar's order (primary first); `null` when only some are hidden. */
export function orderedProjectFilterKeys(filter: ViewProjectFilter | null): string[] | null {
  return filter && !filter.except
    ? filter.projectRefs.map((ref) => viewProjectKey(ref.environmentId, ref.projectId))
    : null;
}

/**
 * Keeps items of the projects the filter shows. Items with a `null` project
 * (global agents) are kept only when `includeGlobal` is set. Returns the input
 * array unchanged when there is no filter.
 */
export function filterByProjectFilter<
  T extends { readonly environmentId: EnvironmentId; readonly projectId: ProjectId | null },
>(
  items: ReadonlyArray<T>,
  filter: ViewProjectFilter | null,
  options: { readonly includeGlobal?: boolean } = {},
): ReadonlyArray<T> {
  const keys = projectFilterKeys(filter);
  if (!keys) return items;
  return items.filter((item) =>
    item.projectId === null
      ? options.includeGlobal === true
      : keys.has(viewProjectKey(item.environmentId, item.projectId)) !== (filter?.except === true),
  );
}

/**
 * Project to preselect in a create form: the first candidate (in `preferredKeys`
 * order, e.g. the sidebar's member order) that is available, else the first
 * available project.
 */
export function preferredProject<
  P extends { readonly environmentId: EnvironmentId; readonly id: ProjectId },
>(projects: ReadonlyArray<P>, preferredKeys: ReadonlyArray<string> | null): P | undefined {
  if (preferredKeys) {
    const byKey = new Map(
      projects.map((project) => [viewProjectKey(project.environmentId, project.id), project]),
    );
    for (const key of preferredKeys) {
      const project = byKey.get(key);
      if (project) return project;
    }
  }
  return projects[0];
}

const showsNoProject = (filter: ViewProjectFilter | null) =>
  filter !== null && !filter.except && filter.projectRefs.length === 0;

/**
 * Whether a filter has every option off, so no task passes, whatever the server counts. Its
 * queries ask as if it were off: its options stay, and the next pick has rows at once.
 */
export function showsNoTasks(
  projectFilter: ViewProjectFilter | null,
  filters: TasksPageFilters,
): boolean {
  return (
    showsNoProject(projectFilter) ||
    [filters.status, filters.lastRun, filters.tags].some(isNoChoice)
  );
}

/** The statuses one task query can leave out, as its contract allows. */
const MAX_EXCLUDED_STATUSES = 20;

/** A lone picked value goes as the single-value filter, which older servers know too. */
function tagSearch(tags: FilterChoice): Pick<TaskPageInput, "tags" | "tagChoice"> {
  if (isAllChoice(tags) || isNoChoice(tags)) return {};
  return tags.mode === "only" && tags.values.length === 1
    ? { tags: tags.values }
    : { tagChoice: tags };
}

function lastRunSearch(choice: FilterChoice): Pick<TaskPageInput, "lastRun" | "lastRunChoice"> {
  if (isAllChoice(choice) || isNoChoice(choice)) return {};
  const values = choice.values.map((value) =>
    value === NO_RUNS_FILTER ? TASK_LAST_RUN_NONE : value,
  );
  return choice.mode === "only" && values.length === 1
    ? { lastRun: values[0] }
    : { lastRunChoice: { mode: choice.mode, values } };
}

/**
 * Task page queries for the current filters, of agent tasks only: the
 * person's tasks are the planner's. A query takes one project and one status,
 * so each shown project and each shown status gets its own lane, and hidden
 * ones leave their environment with one lane. An older server ignores the
 * filters of several values, so `matchesTaskFilters` and
 * `filterByProjectFilter` check the loaded rows too.
 */
export function planTaskQueryLanes(input: {
  readonly targets: ReadonlyArray<TasksStateTarget>;
  readonly projectFilter: ViewProjectFilter | null;
  readonly filters: TasksPageFilters;
  /** The list is grouped, and its groups narrow it by status. */
  readonly anyStatus?: boolean;
  readonly pageSize: number;
}): TaskQueryLane[] {
  const { filters, projectFilter } = input;
  const statuses: ReadonlyArray<Pick<TaskPageInput, "status" | "excludeStatuses">> =
    input.anyStatus || filters.status.values.length === 0
      ? [{}]
      : filters.status.mode === "only"
        ? filters.status.values.map((status) => ({ status }))
        : [{ excludeStatuses: filters.status.values.slice(0, MAX_EXCLUDED_STATUSES) }];
  return input.targets.flatMap((target) => {
    const chosenIds = [
      ...new Set(
        projectFilter?.projectRefs
          .filter((ref) => ref.environmentId === target.environmentId)
          .map((ref) => ref.projectId),
      ),
    ];
    const projectIds =
      projectFilter === null || projectFilter.except || showsNoProject(projectFilter)
        ? [undefined]
        : chosenIds;
    return projectIds.flatMap((projectId) =>
      statuses.map((status) => {
        const search: TaskPageInput = {
          ...(projectId === undefined ? {} : { projectId }),
          ...(projectFilter?.except && chosenIds.length > 0
            ? { projectChoice: { mode: "except", values: chosenIds } }
            : {}),
          audience: "agent",
          ...status,
          ...tagSearch(filters.tags),
          ...(filters.archive && filters.archive !== "active" ? { archive: filters.archive } : {}),
          ...lastRunSearch(filters.lastRun),
          limit: input.pageSize,
        };
        return {
          key: JSON.stringify([target.environmentId, projectId ?? null, search]),
          target,
          search,
        };
      }),
    );
  });
}
