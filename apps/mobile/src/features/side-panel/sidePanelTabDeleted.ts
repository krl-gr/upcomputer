import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ArtifactId, TaskError, TaskId } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

import { readTasksClient } from "../tasks/tasksRpc";
import type { SidePanelTab } from "./sidePanelState";

const isTaskError = Schema.is(TaskError);

/** Whether the tab's computer answers that it no longer has the task or artifact. */
export async function isSidePanelTabDeleted({ task, artifact }: SidePanelTab): Promise<boolean> {
  try {
    if (task) {
      const client = readTasksClient(EnvironmentId.make(task.environmentId));
      return (await client.tasks.get({ id: TaskId.make(task.taskId) })) === null;
    }
    if (artifact) {
      const client = readTasksClient(EnvironmentId.make(artifact.environmentId));
      await client.artifacts.get({ id: ArtifactId.make(artifact.artifactId) });
    }
    return false;
  } catch (cause) {
    return isTaskError(cause) && cause.code === "artifact_not_found";
  }
}
