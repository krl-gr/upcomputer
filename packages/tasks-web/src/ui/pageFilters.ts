import { TASK_TAG_NONE, TaskArchiveFilter } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";
import { msg } from "gt-react";

import { statusGroupKey } from "@t3tools/tasks-client/taskStatusGroups";

import { useLocalStorage } from "../../../../apps/web/src/hooks/useLocalStorage.ts";
import {
  ALL_CHOICE,
  choiceShows,
  FilterChoice,
  isAllChoice,
} from "@t3tools/tasks-client/filterChoice";

export { ALL_FILTER } from "@t3tools/tasks-client/filterChoice";

/**
 * Projects chosen in the Tasks filters: logical project keys, as the sidebar
 * groups projects. Independent of the sidebar's own project scope.
 */
export const PAGES_PROJECT_STORAGE_KEY = "upcomputer:pages:project";

/**
 * A list with filters of its own, such as the right panel's Tasks entry,
 * which keeps them apart from the Tasks page's. Part of storage keys: never rename one.
 */
export type TaskFiltersScope = "panel.workers";

const scopedKey = (key: string, scope: TaskFiltersScope | undefined) =>
  scope === undefined ? key : `${key}:${scope}`;

export function usePagesProjectChoice(scope?: TaskFiltersScope) {
  return useLocalStorage(scopedKey(PAGES_PROJECT_STORAGE_KEY, scope), ALL_CHOICE, FilterChoice);
}

/** The Last run value of tasks that never ran. */
export const NO_RUNS_FILTER = "__none__";

/** The Last run choices: the task system's raw run statuses. */
export const LAST_RUN_OPTIONS: ReadonlyArray<{ readonly value: string; readonly label: string }> = [
  { value: "running", label: msg("Working") },
  { value: "completed", label: msg("Completed") },
  { value: "failed", label: msg("Failed") },
  { value: "stopped", label: msg("Stopped") },
  { value: "blocked", label: msg("Blocked") },
  { value: "interrupted", label: msg("Interrupted") },
  { value: NO_RUNS_FILTER, label: msg("No runs") },
];

/** The Show choices; archived tasks are hidden unless chosen here. */
export const ARCHIVE_OPTIONS: ReadonlyArray<{
  readonly value: TaskArchiveFilter;
  readonly label: string;
}> = [
  { value: "active", label: msg("Active") },
  { value: "archived", label: msg("Archived") },
  { value: "all", label: msg("Active and archived") },
];

/** Filters of the Tasks list besides its projects, kept across visits. */
export const TasksPageFilters = Schema.Struct({
  status: FilterChoice,
  lastRun: FilterChoice,
  tags: FilterChoice,
  /** Absent from filters saved before archiving existed, which means active. */
  archive: Schema.optional(TaskArchiveFilter),
});
export type TasksPageFilters = typeof TasksPageFilters.Type;

export const TASKS_PAGE_FILTERS_STORAGE_KEY = "upcomputer:tasks:filters";
export const DEFAULT_TASKS_PAGE_FILTERS: TasksPageFilters = {
  status: ALL_CHOICE,
  lastRun: ALL_CHOICE,
  tags: ALL_CHOICE,
  archive: "active",
};

/**
 * How many of the five Tasks filters differ from their defaults (All projects,
 * All statuses, Any last run, All tags, Active): the filter button's number.
 */
export function appliedTaskFilterCount(filters: TasksPageFilters, projectChosen: boolean): number {
  return [
    projectChosen,
    !isAllChoice(filters.status),
    !isAllChoice(filters.lastRun),
    !isAllChoice(filters.tags),
    (filters.archive ?? "active") !== DEFAULT_TASKS_PAGE_FILTERS.archive,
  ].filter(Boolean).length;
}

export function useTasksPageFilters(scope?: TaskFiltersScope) {
  return useLocalStorage(
    scopedKey(TASKS_PAGE_FILTERS_STORAGE_KEY, scope),
    DEFAULT_TASKS_PAGE_FILTERS,
    TasksPageFilters,
  );
}

const DEFAULT_OPEN_SECTIONS: readonly string[] = ["project"];
const OpenSections = Schema.Array(Schema.String);

/** The sections left open in the filters, by their ids, as the phone keeps them. */
export function useOpenFilterSections() {
  return useLocalStorage(
    "upcomputer:tasks:open-filter-sections",
    DEFAULT_OPEN_SECTIONS,
    OpenSections,
  );
}

/**
 * Whether a loaded task passes the status, last run and tag filters: an older server does not
 * know the filters of several values, and a change made here shows before the server answers.
 *
 * An older server sends no latest run status: such a task passes "Last run" only while the
 * filter names what it hides.
 */
export function matchesTaskFilters(
  task: {
    readonly status: string;
    readonly tags: readonly string[];
    readonly runCounts: ReadonlyArray<unknown>;
    readonly latestRunStatus?: string | null | undefined;
  },
  filters: Pick<TasksPageFilters, "status" | "lastRun" | "tags">,
): boolean {
  const lastRun = task.runCounts.length === 0 ? NO_RUNS_FILTER : (task.latestRunStatus ?? "");
  return (
    choiceShowsStatus(filters.status, task.status) &&
    choiceShows(filters.lastRun, lastRun) &&
    (task.tags.length === 0 ? [TASK_TAG_NONE] : task.tags).some((tag) =>
      choiceShows(filters.tags, tag),
    )
  );
}

/** Statuses compare as their groups do, whatever the letter case. */
export function choiceShowsStatus(choice: FilterChoice, status: string): boolean {
  const key = statusGroupKey(status);
  return choice.values.some((value) => statusGroupKey(value) === key) === (choice.mode === "only");
}

/** Tags an enabled, unarchived agent starts on; the table renders them dimmer. */
export function agentTriggerTags(
  agents: ReadonlyArray<{
    readonly enabled: boolean;
    readonly archivedAt?: string | null;
    readonly startTags: ReadonlyArray<string>;
  }>,
): ReadonlySet<string> {
  return new Set(
    agents.flatMap((agent) => (agent.enabled && agent.archivedAt == null ? agent.startTags : [])),
  );
}
