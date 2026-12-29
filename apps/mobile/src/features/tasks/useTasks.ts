import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  TaskListSettingsStore,
  type TaskListSettingsSnapshot,
} from "@t3tools/tasks-client/state/taskListSettingsStore";
import {
  recentTaskListView,
  taskListScope,
  TaskListStore,
  type TaskListQuery,
  type TaskListView,
} from "@t3tools/tasks-client/state/taskListStore";
import type { TasksWebAccess, TasksWebRpcClient } from "@t3tools/tasks-client/rpc";
import { TaskPageRequests } from "@t3tools/tasks-client/state/taskPages";
import {
  CURRENT_TASK_WORKFLOW_VERSION,
  DEFAULT_TASK_LIST_SETTINGS,
  TASK_HISTORY_EVENT_KINDS,
  taskWorkflowVersionOf,
  type Task,
  type TaskAgent,
  type TaskEvent,
  type TaskId,
  type TaskListSettings,
  type TaskWorkflowVersion,
} from "@t3tools/tasks-contracts/v1";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";

import { readTasksClient } from "./tasksRpc";

/** The kinds the detail's history shows: status and archive changes, and why no worker started. */
const TASK_DETAIL_EVENT_KINDS = [
  ...TASK_HISTORY_EVENT_KINDS,
  "task.agent-not-started",
  "task.no-matching-agent",
];

export interface TaskListData {
  /** While new filters load, the previous ones' rows, so the list never blanks. */
  readonly view: TaskListView | null;
  /** The view does not answer the query yet. */
  readonly loading: boolean;
  readonly refresh: () => void;
  readonly loadMore: (key: string) => void;
}

/**
 * One environment's worker tasks for the filters and open groups, kept current by the
 * environment's change stream; see `TaskListStore`. No query, as while the list settings load,
 * shows nothing.
 */
export function useTaskList(
  environmentId: EnvironmentId | null,
  access: TasksWebAccess | null,
  query: TaskListQuery | null,
): TaskListData {
  const enabled = environmentId !== null && access?.availability === "enabled" && query !== null;
  const queryKey = enabled ? JSON.stringify([environmentId, query]) : null;
  const store = useRef<TaskListStore | null>(null);
  const [shown, setShown] = useState<{
    environmentId: EnvironmentId;
    view: TaskListView;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- owns the list store, which follows the environment's change stream
  useEffect(() => {
    if (!enabled) return;
    const current = new TaskListStore(
      { environmentId, client: readTasksClient(environmentId), access },
      (view) => setShown({ environmentId, view }),
    );
    store.current = current;
    return () => {
      current.dispose();
      store.current = null;
      setShown(null);
    };
  }, [enabled, environmentId, access]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the store the query on screen
  useEffect(() => {
    if (queryKey === null) return;
    const [, next] = JSON.parse(queryKey) as [EnvironmentId, TaskListQuery];
    store.current?.show(next);
  }, [queryKey]);
  const current = enabled && shown?.environmentId === environmentId ? shown.view : null;
  // A list mounted again starts from the rows it showed last.
  const view =
    current ??
    (enabled
      ? recentTaskListView({ environmentId, client: readTasksClient(environmentId), access }, query)
      : null);
  return {
    view,
    loading: !enabled || view?.scope !== taskListScope({ environmentId }, query),
    refresh: () => store.current?.refresh(),
    loadMore: (key) => store.current?.loadMore(key),
  };
}

const NO_AGENTS: readonly TaskAgent[] = [];

/** The computer's workers and bots, archived ones too, as they are when the screen opens. */
export function useTaskAgents(
  environmentId: EnvironmentId | null,
  access: TasksWebAccess | null,
): readonly TaskAgent[] {
  const enabled = access?.availability === "enabled" && access.canReadAgents;
  const [loaded, setLoaded] = useState<{
    readonly environmentId: EnvironmentId;
    readonly agents: readonly TaskAgent[];
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the computer's workers once
  useEffect(() => {
    if (!enabled || environmentId === null) return;
    let cancelled = false;
    readTasksClient(environmentId)
      .agents.search({ includeArchived: true })
      .then(
        ({ agents }) => {
          if (!cancelled) setLoaded({ environmentId, agents });
        },
        () => undefined,
      );
    return () => {
      cancelled = true;
    };
  }, [enabled, environmentId]);
  return loaded !== null && loaded.environmentId === environmentId ? loaded.agents : NO_AGENTS;
}

export interface TaskWorkflow {
  /** Null until the computer answers; after a failed read, the current workflow. */
  readonly version: TaskWorkflowVersion | null;
  /** The statuses worker tasks have when the screen opens, custom ones too. */
  readonly statusesInUse: readonly string[];
  readonly error: string | null;
}

const UNKNOWN_WORKFLOW: TaskWorkflow = { version: null, statusesInUse: [], error: null };

/** The install's task workflow and the statuses in use, for the status pickers. */
export function useTaskWorkflow(
  environmentId: EnvironmentId | null,
  access: TasksWebAccess | null,
): TaskWorkflow {
  const enabled = environmentId !== null && access?.availability === "enabled";
  const [known, setKnown] = useState<{
    environmentId: EnvironmentId;
    workflow: TaskWorkflow;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the environment's list settings and statuses once it serves tasks
  useEffect(() => {
    if (!enabled || environmentId === null) return;
    let cancelled = false;
    const { tasks } = readTasksClient(environmentId);
    void Promise.all([
      tasks.getListSettings({}).then(
        (settings) => ({ version: taskWorkflowVersionOf(settings), error: null }),
        (cause: unknown) => ({
          version: CURRENT_TASK_WORKFLOW_VERSION,
          error: cause instanceof Error ? cause.message : String(cause),
        }),
      ),
      // Without them the pickers still offer the workflow's own statuses.
      tasks.statusCounts({ audience: "agent" }).then(
        ({ counts }) => counts.map((count) => count.status),
        () => [],
      ),
    ]).then(([workflow, statusesInUse]) => {
      if (!cancelled) setKnown({ environmentId, workflow: { ...workflow, statusesInUse } });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, environmentId]);
  return known !== null && known.environmentId === environmentId
    ? known.workflow
    : UNKNOWN_WORKFLOW;
}

export interface TaskListSettingsData {
  /** Null until the computer answers; after a failed read, the current workflow. */
  readonly workflowVersion: TaskWorkflowVersion | null;
  readonly settings: TaskListSettings;
  readonly setGroupOpen: (key: string, open: boolean) => void;
}

const settingsStores = new Map<EnvironmentId, TaskListSettingsStore>();
const LOADING_SETTINGS: TaskListSettingsSnapshot = {
  status: "loading",
  settings: DEFAULT_TASK_LIST_SETTINGS,
};

/** One settings store per computer for the session, so a list opened again has them at once. */
function settingsStoreFor(environmentId: EnvironmentId): TaskListSettingsStore {
  let store = settingsStores.get(environmentId);
  if (!store) {
    store = new TaskListSettingsStore(readTasksClient(environmentId));
    settingsStores.set(environmentId, store);
  }
  return store;
}

/**
 * How the computer's task list groups, shared with the desktop: grouped or not, the group order
 * and the open groups. Opening a group here opens it there, as between two desktops.
 */
export function useTaskListSettings(
  environmentId: EnvironmentId | null,
  access: TasksWebAccess | null,
): TaskListSettingsData {
  const enabled = environmentId !== null && access?.availability === "enabled";
  const store = environmentId === null ? null : settingsStoreFor(environmentId);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the store on the computer's change stream while the list is on screen
  useEffect(() => (enabled ? store?.retain() : undefined), [enabled, store]);
  const read = () => store?.getSnapshot() ?? LOADING_SETTINGS;
  const { status, settings } = useSyncExternalStore(
    store?.subscribe ?? subscribeToNothing,
    read,
    read,
  );
  return {
    workflowVersion:
      status === "loading"
        ? null
        : status === "failed"
          ? CURRENT_TASK_WORKFLOW_VERSION
          : taskWorkflowVersionOf(settings),
    settings,
    setGroupOpen: (key, open) => store?.setGroupOpen(key, open),
  };
}

const subscribeToNothing = () => () => undefined;

export interface TaskDetailData {
  readonly task: Task | null;
  readonly status: "loading" | "ready" | "missing" | "error";
  readonly error: string | null;
  readonly events: readonly TaskEvent[] | null;
  readonly refresh: () => Promise<void>;
  /** Shows a change this device made before the change stream reports it. */
  readonly applyLocal: (task: Task) => void;
}

interface DetailSnapshot {
  readonly key: string;
  readonly task: Task | null;
  readonly events: readonly TaskEvent[] | null;
  readonly error: string | null;
}

async function loadDetail(client: TasksWebRpcClient, taskId: TaskId, key: string) {
  const [task, events] = await Promise.all([
    client.tasks.get({ id: taskId }),
    client.tasks
      .events({ taskId, kinds: TASK_DETAIL_EVENT_KINDS, limit: 50 })
      .then((result) => result.events)
      .catch(() => null),
  ]);
  return { key, task, events, error: null } satisfies DetailSnapshot;
}

/** One task with its history, reloaded when the change stream names it. */
export function useTaskDetail(
  environmentId: EnvironmentId,
  taskId: TaskId,
  access: TasksWebAccess | null,
): TaskDetailData {
  const enabled = access?.availability === "enabled";
  const key = `${environmentId}:${taskId}`;
  const [snapshot, setSnapshot] = useState<DetailSnapshot | null>(null);
  // A slower, older reload must not land over a newer one.
  const [requests] = useState(() => new TaskPageRequests());
  const load = () => {
    const current = requests.begin();
    return loadDetail(readTasksClient(environmentId), taskId, key).then(
      (loaded) => {
        if (current()) setSnapshot(loaded);
      },
      (cause: unknown) => {
        if (!current()) return;
        const message = cause instanceof Error ? cause.message : String(cause);
        setSnapshot((previous) => ({
          key,
          task: previous?.key === key ? previous.task : null,
          events: previous?.key === key ? previous.events : null,
          error: message,
        }));
      },
    );
  };
  const reload = useEffectEvent(() => void load());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the environment's change stream for this task
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const client = readTasksClient(environmentId);
    const unsubscribe = client.tasks.subscribe((change) => {
      if (change.kind !== "sync" && !change.taskIds.includes(taskId)) return;
      clearTimeout(timer);
      timer = setTimeout(reload, change.kind === "sync" ? 0 : 150);
    }, reload);
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [enabled, environmentId, taskId]);
  const current = snapshot !== null && snapshot.key === key ? snapshot : null;
  return {
    task: current?.task ?? null,
    status:
      current === null
        ? "loading"
        : current.task !== null
          ? "ready"
          : current.error !== null
            ? "error"
            : "missing",
    error: current?.error ?? null,
    events: current?.events ?? null,
    refresh: load,
    applyLocal: (task) => {
      // A reload already in flight may predate this change; the change stream reloads after it.
      requests.invalidate();
      setSnapshot((previous) =>
        previous !== null && previous.key === key ? { ...previous, task } : previous,
      );
    },
  };
}
