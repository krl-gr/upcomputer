import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { TaskId } from "@t3tools/tasks-contracts/v1";
import { statusGroupKey } from "@t3tools/tasks-client/taskStatusGroups";
import { useMemo, useSyncExternalStore } from "react";

import { rightPanelHostRef, useRightPanelStore } from "../../../../apps/web/src/rightPanelStore.ts";
import { readTasksWebClient } from "../environmentApi.ts";

/**
 * Tasks opened as tabs of the side panel, one tab per task. The panel store keeps which tabs
 * are open and their order (a feature surface `tasks.task:<taskKey>`); this module keeps what
 * a tab shows without its details mounted: the title, the status, and whether the task was
 * seen or has moved on since its tab opened.
 */
export const TASK_TAB_FAMILY = "tasks.task";
const FEATURE_PREFIX = `${TASK_TAB_FAMILY}:`;
const SURFACE_PREFIX = `feature:${FEATURE_PREFIX}`;
const STORAGE_KEY = "upcomputer:task-tabs:v1";
const SETTINGS_KEY = "upcomputer:task-tabs:settings:v1";

/** More tasks than this ask before they open. */
export const OPEN_ALL_CONFIRM_ABOVE = 10;
/** One "Open all" never opens more tabs than this. */
export const OPEN_ALL_LIMIT = 30;

export interface TaskTabRecord {
  readonly title: string;
  readonly status: string;
  /** The status the task had when its tab opened: the group the person took it from. */
  readonly openedStatus: string;
  readonly archived: boolean;
  /** Opened behind the list and not looked at yet. */
  readonly unseen: boolean;
}

export interface TaskTabSettings {
  /** A tab closes itself once its task has left the status it was opened in. */
  readonly closeFinished: boolean;
}

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private windows: the tabs still work for the session.
  }
}

let records: Readonly<Record<string, TaskTabRecord>> = readStored(STORAGE_KEY, {});
let settings: TaskTabSettings = readStored(SETTINGS_KEY, { closeFinished: false });
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const emit = () => {
  for (const listener of listeners) listener();
};

function setRecord(taskKey: string, record: TaskTabRecord | undefined) {
  const { [taskKey]: previous, ...rest } = records;
  if (record === undefined) {
    if (previous === undefined) return;
    records = rest;
  } else {
    if (
      previous &&
      previous.title === record.title &&
      previous.status === record.status &&
      previous.openedStatus === record.openedStatus &&
      previous.archived === record.archived &&
      previous.unseen === record.unseen
    )
      return;
    records = { ...rest, [taskKey]: record };
  }
  tabStates.delete(taskKey);
  writeStored(STORAGE_KEY, records);
  emit();
}

export const readTaskTab = (taskKey: string): TaskTabRecord | undefined => records[taskKey];

export function useTaskTab(taskKey: string): TaskTabRecord | undefined {
  const read = () => records[taskKey];
  return useSyncExternalStore(subscribe, read, read);
}

export function useTaskTabRecords(): Readonly<Record<string, TaskTabRecord>> {
  const read = () => records;
  return useSyncExternalStore(subscribe, read, read);
}

export function useTaskTabSettings(): TaskTabSettings {
  const read = () => settings;
  return useSyncExternalStore(subscribe, read, read);
}

export function setTaskTabSettings(next: Partial<TaskTabSettings>) {
  settings = { ...settings, ...next };
  writeStored(SETTINGS_KEY, settings);
  emit();
}

/** The task left the status its tab was opened in, or was archived. */
export const isTaskTabFinished = (record: TaskTabRecord | undefined): boolean =>
  record !== undefined &&
  (record.archived || statusGroupKey(record.status) !== statusGroupKey(record.openedStatus));

/** What the details know about the task, so its tab follows without a read of its own. */
export function rememberTaskTab(
  taskKey: string,
  task: { readonly title: string; readonly status: string; readonly archived?: boolean },
) {
  const previous = records[taskKey];
  if (previous === undefined) return;
  setRecord(taskKey, {
    ...previous,
    title: task.title,
    status: task.status,
    // A tab restored or opened from a link learns its status with the first read.
    openedStatus: previous.openedStatus || task.status,
    archived: task.archived ?? previous.archived,
  });
}

export function markTaskTabSeen(taskKey: string) {
  const previous = records[taskKey];
  if (previous?.unseen) setRecord(taskKey, { ...previous, unseen: false });
}

export const taskTabSurfaceId = (taskKey: string) => `${SURFACE_PREFIX}${taskKey}`;

export interface TaskTabTarget {
  readonly key: string;
  readonly title?: string;
  readonly status?: string;
}

function register(target: TaskTabTarget, unseen: boolean) {
  const previous = records[target.key];
  setRecord(target.key, {
    title: target.title ?? previous?.title ?? "",
    status: target.status ?? previous?.status ?? "",
    openedStatus: previous?.openedStatus || (target.status ?? ""),
    archived: previous?.archived ?? false,
    unseen: previous ? previous.unseen && unseen : unseen,
  });
}

const openTaskKeysIn = (panelRef: ScopedThreadRef): string[] =>
  (
    useRightPanelStore.getState().byThreadKey[scopedThreadKey(rightPanelHostRef(panelRef))]
      ?.surfaces ?? []
  ).flatMap((surface) =>
    surface.id.startsWith(SURFACE_PREFIX) ? [surface.id.slice(SURFACE_PREFIX.length)] : [],
  );

/** Opens the task's tab and shows it. A task that already has a tab gets that one. */
export function openTaskTab(panelRef: ScopedThreadRef, target: TaskTabTarget) {
  if (!openTaskKeysIn(panelRef).includes(target.key)) {
    // A closed tab's task starts over: its group is the one it is in now.
    setRecord(target.key, undefined);
  }
  register(target, false);
  markTaskTabSeen(target.key);
  useRightPanelStore.getState().openFeature(panelRef, `${FEATURE_PREFIX}${target.key}`);
}

/**
 * Opens the tasks' tabs behind the active one, in their order. Answers how many tabs are
 * new: a task that already has a tab keeps it.
 */
export function openTaskTabsBehind(
  panelRef: ScopedThreadRef,
  targets: readonly TaskTabTarget[],
): number {
  const open = new Set(openTaskKeysIn(panelRef));
  let opened = 0;
  for (const target of targets) {
    if (open.has(target.key)) continue;
    setRecord(target.key, undefined);
    register(target, true);
    useRightPanelStore.getState().openFeature(panelRef, `${FEATURE_PREFIX}${target.key}`, false);
    opened += 1;
  }
  return opened;
}

export function closeTaskTabs(panelRef: ScopedThreadRef, taskKeys: readonly string[]) {
  if (taskKeys.length === 0) return;
  useRightPanelStore.getState().closeSurfaces(panelRef, taskKeys.map(taskTabSurfaceId));
}

/**
 * Shows the task's tab. Stepping from one task to the next keeps keyboard focus out of the
 * new tab's first control, so the next J or K is not a key press on that control.
 */
export function showTaskTab(panelRef: ScopedThreadRef, taskKey: string, stepping = false) {
  markTaskTabSeen(taskKey);
  const panels = useRightPanelStore.getState();
  if (stepping) panels.revealSurface(panelRef, taskTabSurfaceId(taskKey));
  else panels.activateSurface(panelRef, taskTabSurfaceId(taskKey));
}

/** The panel's task tabs in the strip's order, and the list tab to go back to, if open. */
export function useTaskTabStrip(panelRef: ScopedThreadRef): {
  readonly keys: readonly string[];
  readonly activeKey: string | null;
  readonly listSurfaceId: string | null;
} {
  const threadKey = scopedThreadKey(rightPanelHostRef(panelRef));
  // One string, so the selector answers the same value while the strip stays as it is.
  const packed = useRightPanelStore((state) => {
    const panel = state.byThreadKey[threadKey];
    const surfaces = panel?.surfaces ?? [];
    const list =
      surfaces.find((surface) => surface.id === "feature:tasks.workers") ??
      surfaces.find((surface) => surface.id === "feature:tasks");
    return JSON.stringify([
      surfaces.flatMap((surface) =>
        surface.id.startsWith(SURFACE_PREFIX) ? [surface.id.slice(SURFACE_PREFIX.length)] : [],
      ),
      panel?.activeSurfaceId?.startsWith(SURFACE_PREFIX)
        ? panel.activeSurfaceId.slice(SURFACE_PREFIX.length)
        : null,
      list?.id ?? null,
    ]);
  });
  return useMemo(() => {
    const [keys, activeKey, listSurfaceId] = JSON.parse(packed) as [
      string[],
      string | null,
      string | null,
    ];
    return { keys, activeKey, listSurfaceId };
  }, [packed]);
}

/**
 * The task to go to from `fromKey`: the nearest tab after it whose task still waits, then the
 * nearest before it. Null when every other tab's task has moved on.
 */
export function nextWaitingTaskTab(
  keys: readonly string[],
  fromKey: string,
  tabs: Readonly<Record<string, TaskTabRecord>>,
): string | null {
  const index = keys.indexOf(fromKey);
  const ordered = [...keys.slice(index + 1), ...keys.slice(0, Math.max(index, 0))];
  return ordered.find((key) => key !== fromKey && !isTaskTabFinished(tabs[key])) ?? null;
}

interface TabState {
  readonly title: string;
  readonly state: string;
}
const tabStates = new Map<string, TabState>();

/** `task`, then what the strip's CSS styles: `unseen`, `finished`. */
export function readTaskTabState(taskKey: string): TabState | null {
  const record = records[taskKey];
  if (record === undefined || record.title === "") return null;
  let state = tabStates.get(taskKey);
  if (state === undefined) {
    state = {
      title: record.title,
      state: [
        "task",
        ...(record.unseen ? ["unseen"] : []),
        ...(isTaskTabFinished(record) ? ["finished"] : []),
      ].join(" "),
    };
    tabStates.set(taskKey, state);
  }
  return state;
}

const watchers = new Map<string, { count: number; stop: () => void }>();

function watchTask(taskKey: string): () => void {
  const separator = taskKey.indexOf(":");
  const environmentId = taskKey.slice(0, separator) as EnvironmentId;
  const id = TaskId.make(taskKey.slice(separator + 1));
  let stopped = false;
  let unsubscribe: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    let client: ReturnType<typeof readTasksWebClient> | undefined;
    try {
      client = readTasksWebClient(environmentId);
    } catch {
      client = undefined;
    }
    if (!client) {
      // The computer with the task is still connecting.
      timer = setTimeout(refresh, 1500);
      return;
    }
    unsubscribe ??= client.tasks.subscribe((event) => {
      if (event.kind !== "sync" && !event.taskIds.includes(id)) return;
      clearTimeout(timer);
      timer = setTimeout(refresh, 200);
    });
    void client.tasks.get({ id }).then(
      (task) => {
        if (stopped || !task) return;
        rememberTaskTab(taskKey, {
          title: task.title,
          status: task.status,
          archived: task.archivedAt !== null,
        });
      },
      () => undefined,
    );
  };
  refresh();
  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe?.();
  };
}

export function subscribeTaskTabState(taskKey: string, onChange: () => void): () => void {
  // A tab restored with the panel, or opened by another window, has no record yet.
  if (records[taskKey] === undefined) {
    queueMicrotask(() => {
      if (records[taskKey] === undefined) register({ key: taskKey }, false);
    });
  }
  const watcher = watchers.get(taskKey) ?? { count: 0, stop: watchTask(taskKey) };
  watcher.count += 1;
  watchers.set(taskKey, watcher);
  const unsubscribe = subscribe(onChange);
  return () => {
    unsubscribe();
    watcher.count -= 1;
    if (watcher.count === 0) {
      watcher.stop();
      watchers.delete(taskKey);
    }
  };
}
