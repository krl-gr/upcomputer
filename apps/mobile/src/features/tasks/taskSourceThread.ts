import { StackActions, type NavigationProp } from "@react-navigation/native";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { createTaskSources } from "@t3tools/tasks-client/taskSources";
import { TaskId } from "@t3tools/tasks-contracts/v1";
import { useEffect, useState } from "react";

import { useQuietThreadShell } from "../../state/entities";
import { readTasksClient, useTasksAccess } from "./tasksRpc";
import type { TaskTabTarget } from "./taskTabs";

const taskSources = createTaskSources(readTasksClient);

/** Opens a chat a task names over the page or chat on screen, so Back returns there. */
export function pushThread(
  navigation: Pick<NavigationProp<ReactNavigation.RootParamList>, "dispatch">,
  { environmentId, threadId }: ScopedThreadRef,
) {
  navigation.dispatch(
    StackActions.push("Thread", {
      environmentId: String(environmentId),
      threadId: String(threadId),
    }),
  );
}

/**
 * The chat a tab's task was created from, for the tab's menu. Null when that is the chat the tab
 * is open beside (`chatKey`), when there is none to open, and until the task's computer answers.
 */
export function useTaskTabSource(
  task: TaskTabTarget | undefined,
  chatKey: string,
): ScopedThreadRef | null {
  const environmentId = task ? EnvironmentId.make(task.environmentId) : null;
  const taskId = task ? TaskId.make(task.taskId) : null;
  const reachable = useTasksAccess(environmentId)?.availability === "enabled";
  const [read, setRead] = useState<{
    readonly taskKey: string;
    readonly threadId: ThreadId | null;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the task's computer, which can only be done once it is connected
  useEffect(() => {
    if (environmentId === null || taskId === null || !reachable) return;
    let current = true;
    void taskSources.read(environmentId, taskId).then((threadId) => {
      if (current) setRead({ taskKey: `${environmentId}:${taskId}`, threadId });
    });
    return () => {
      current = false;
    };
  }, [environmentId, taskId, reachable]);
  const threadId = read?.taskKey === `${environmentId}:${taskId}` ? read.threadId : null;
  const source =
    environmentId === null || threadId === null || `${environmentId}:${threadId}` === chatKey
      ? null
      : scopeThreadRef(environmentId, threadId);
  const deleted = useQuietThreadShell(source)?.deletedAt != null;
  return deleted ? null : source;
}
