import * as Schema from "effect/Schema";
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

import { DEFAULT_WORKER_TASK_FILTERS, WorkerTaskFilters } from "./taskListState";

/** The Tasks tab's views, as the desktop names them. */
export const TasksView = Schema.Literals(["workers", "automations"]);
export type TasksView = typeof TasksView.Type;

/** The desktop's "Days shown" choices for the planner's week. */
export const PLANNER_DAYS_SHOWN = [1, 2, 3, 7] as const;
const PlannerDaysShown = Schema.Literals(PLANNER_DAYS_SHOWN);
export type PlannerDaysShown = typeof PlannerDaysShown.Type;

/** The Planner's list: the person's tasks or their routines. */
const PlannerKind = Schema.Literals(["task", "routine"]);

/**
 * What the Tasks tab and the Planner remember on this phone: the view, the computer, the worker
 * tasks filters (as the desktop keeps its own), the planner's list and its week.
 */
const TasksPreferences = Schema.Struct({
  view: TasksView,
  environmentId: Schema.NullOr(Schema.String),
  workerFilters: WorkerTaskFilters,
  /** The projects the worker tasks list has shown tasks of, which the project filter lists first. */
  projectsWithTasks: Schema.Array(Schema.String),
  /** The sections left open on the filters screen. */
  openFilterSections: Schema.Array(Schema.String),
  /** Two on the phone, where the desktop's seven are unreadable. */
  daysShown: PlannerDaysShown,
  plannerKind: PlannerKind,
  /** Where the handle left the week above the list: folded away, split or covering the list. */
  weekStacked: Schema.Literals(["hidden", "split", "full"]),
  /** The desktop planner's Settings, kept per device as the desktop keeps its own. */
  weekView: Schema.Literals(["queue", "calendar"]),
  /** 0 is Sunday; null follows the phone's region. */
  weekStartDay: Schema.NullOr(Schema.Literals([0, 1, 2, 3, 4, 5, 6])),
  defaultTaskDuration: Schema.Int,
  defaultRoutineDuration: Schema.Int,
  cardStyle: Schema.Literals(["classic", "modern"]),
  showProgress: Schema.Boolean,
  /** Points per quarter hour in the calendar. */
  slotHeight: Schema.Literals([10, 15, 20, 30]),
});
export type TasksPreferences = typeof TasksPreferences.Type;

export const DEFAULT_TASKS_PREFERENCES: TasksPreferences = {
  view: "workers",
  environmentId: null,
  workerFilters: DEFAULT_WORKER_TASK_FILTERS,
  projectsWithTasks: [],
  openFilterSections: ["project"],
  daysShown: 2,
  plannerKind: "task",
  weekStacked: "split",
  weekView: "queue",
  weekStartDay: null,
  defaultTaskDuration: 30,
  defaultRoutineDuration: 60,
  cardStyle: "modern",
  showProgress: true,
  slotHeight: 15,
};

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

/**
 * The stored preferences, with the defaults for anything missing or unreadable, field by field,
 * so a new field or a bad value never resets the rest.
 */
export function decodeTasksPreferences(raw: string | null): TasksPreferences {
  if (!raw) return DEFAULT_TASKS_PREFERENCES;
  let stored: unknown;
  try {
    stored = decode(raw);
  } catch {
    return DEFAULT_TASKS_PREFERENCES;
  }
  if (typeof stored !== "object" || stored === null) return DEFAULT_TASKS_PREFERENCES;
  const result: Record<string, unknown> = { ...DEFAULT_TASKS_PREFERENCES };
  const fields: Record<string, Schema.Top> = TasksPreferences.fields;
  for (const [key, value] of Object.entries(stored)) {
    const field = fields[key];
    if (field === undefined) continue;
    const decoded = Schema.decodeUnknownOption(field as Schema.Codec<unknown>)(value);
    if (decoded._tag === "Some") result[key] = decoded.value;
  }
  return result as TasksPreferences;
}

const STORAGE_KEY = "upcomputer.tasks-tab.v1";
const listeners = new Set<() => void>();
let current: TasksPreferences | null = null;

function read(): TasksPreferences {
  if (current === null) {
    try {
      current = decodeTasksPreferences(SecureStore.getItem(STORAGE_KEY));
    } catch {
      current = DEFAULT_TASKS_PREFERENCES;
    }
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateTasksPreferences(patch: Partial<TasksPreferences>) {
  current = { ...read(), ...patch };
  for (const listener of listeners) listener();
  void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(current)).catch(() => undefined);
}

/** Changes some of the filters. Another computer's project stays its filter unless one is chosen. */
export function chooseWorkerFilters(patch: Partial<WorkerTaskFilters>) {
  updateTasksPreferences({ workerFilters: { ...read().workerFilters, ...patch } });
}

export function resetWorkerFilters() {
  updateTasksPreferences({ workerFilters: DEFAULT_WORKER_TASK_FILTERS });
}

/** Folds or unfolds a section of the filters screen. */
export function toggleFilterSection(id: string) {
  const open = read().openFilterSections;
  updateTasksPreferences({
    openFilterSections: open.includes(id) ? open.filter((other) => other !== id) : [...open, id],
  });
}

/** Shows the other list, for which the filters screen closes: it is no filter of this one. */
export function chooseTasksView(view: TasksView, closeFilters: () => void) {
  if (view === read().view) return;
  updateTasksPreferences({ view });
  closeFilters();
}

export function useTasksPreferences(): TasksPreferences {
  return useSyncExternalStore(subscribe, read, read);
}
