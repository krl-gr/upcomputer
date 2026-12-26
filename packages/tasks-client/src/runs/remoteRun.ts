import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { TaskAgentRun } from "@t3tools/tasks-contracts/v1";

/**
 * The chat a run works in. `threadId` is null until a linked computer confirmed the start: there
 * is no chat to open yet.
 */
export function runChat(
  environmentId: EnvironmentId,
  run: Pick<TaskAgentRun, "remoteEnvironmentId" | "remoteThreadId" | "threadId">,
): { readonly environmentId: EnvironmentId; readonly threadId: ThreadId | null } {
  return run.remoteEnvironmentId === null
    ? { environmentId, threadId: run.threadId }
    : { environmentId: run.remoteEnvironmentId, threadId: run.remoteThreadId };
}
