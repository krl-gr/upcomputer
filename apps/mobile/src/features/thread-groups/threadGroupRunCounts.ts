import type { TaskRunCount } from "@t3tools/tasks-contracts/v1";
import { useMemo, useSyncExternalStore } from "react";

import { readTasksAccess, readTasksClient, subscribeTasksAccess } from "../tasks/tasksRpc";
import { createGroupRunCountsSource } from "./groupRunCountsSource";

const TASKS_ACCESS = {
  readAccess: readTasksAccess,
  readClient: readTasksClient,
  subscribe: subscribeTasksAccess,
};

/** The worker runs of every listed thread added up by status. No keys follow nothing. */
export function useThreadGroupRunCounts(threadKeys: readonly string[]): readonly TaskRunCount[] {
  const joined = threadKeys.join("\n");
  const source = useMemo(
    () => createGroupRunCountsSource(TASKS_ACCESS, joined === "" ? [] : joined.split("\n")),
    [joined],
  );
  return useSyncExternalStore(source.subscribe, source.read, source.read);
}
