import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { createTaskSources } from "@t3tools/tasks-client/taskSources";
import type { TaskId } from "@t3tools/tasks-contracts/v1";
import { msg } from "gt-react";

import type {
  ExperimentalWebThreadAccessoryProps,
  ExperimentalWebThreadAction,
} from "../../../../apps/web/src/product/WebFeature.ts";
import { readThreadShell } from "../../../../apps/web/src/state/entities.ts";
import { readTasksWebClient } from "../environmentApi.ts";
import { threadPage } from "./openTask.ts";

export const taskSources = createTaskSources(readTasksWebClient);

/** How long a tab's menu waits for a task no list has read. The answer is kept for the next time. */
const SOURCE_WAIT_MS = 700;

/** A task tab's own menu entries: its source thread, when that is another chat than `chat`. */
export async function taskTabMenuActions(
  key: string,
  chat: ExperimentalWebThreadAccessoryProps,
): Promise<ReadonlyArray<ExperimentalWebThreadAction>> {
  const separator = key.indexOf(":");
  if (separator < 1) return [];
  const environmentId = key.slice(0, separator) as EnvironmentId;
  const threadId = await Promise.race([
    taskSources.read(environmentId, key.slice(separator + 1) as TaskId),
    new Promise<null>((resolve) => setTimeout(resolve, SOURCE_WAIT_MS, null)),
  ]);
  if (threadId === null) return [];
  if (environmentId === chat.environmentId && threadId === chat.threadId) return [];
  // As the details' "Source thread" row: a deleted thread has nothing to open.
  if (readThreadShell(scopeThreadRef(environmentId, threadId))?.deletedAt != null) return [];
  return [
    {
      id: "open-source-thread",
      label: msg("Open source thread"),
      run: ({ navigate }) => void navigate(threadPage(environmentId, threadId)),
    },
  ];
}
