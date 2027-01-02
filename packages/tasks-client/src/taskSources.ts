import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { Task, TaskId } from "@t3tools/tasks-contracts/v1";

import type { TasksWebRpcClient } from "./rpc/index.ts";

/**
 * The thread each task was created from, for a tab's menu, which knows only the task's id. A
 * task keeps its source, so its computer is asked once; a failed read is asked again.
 */
export function createTaskSources(
  readClient: (environmentId: EnvironmentId) => Pick<TasksWebRpcClient, "tasks">,
) {
  const sources = new Map<string, Promise<ThreadId | null>>();
  const keyOf = (environmentId: EnvironmentId, taskId: TaskId) => `${environmentId}:${taskId}`;
  return {
    /** Keeps the sources of tasks a list has read already. */
    remember: (
      tasks: Iterable<
        Pick<Task, "id" | "sourceThreadId"> & { readonly environmentId: EnvironmentId }
      >,
    ) => {
      for (const task of tasks)
        sources.set(keyOf(task.environmentId, task.id), Promise.resolve(task.sourceThreadId));
    },
    /** Null for a task without a source, and while its computer can't answer. */
    read: (environmentId: EnvironmentId, taskId: TaskId): Promise<ThreadId | null> => {
      const key = keyOf(environmentId, taskId);
      const known = sources.get(key);
      if (known) return known;
      const read = (async () =>
        (await readClient(environmentId).tasks.get({ id: taskId }))?.sourceThreadId ??
        null)().catch(() => {
        if (sources.get(key) === read) sources.delete(key);
        return null;
      });
      sources.set(key, read);
      return read;
    },
  };
}
