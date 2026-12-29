import {
  AGENT_RESTORED_STATUS,
  DEFAULT_TASK_STATUS,
  sameTaskStatus,
  taskStatusesFor,
  type TaskWorkflowVersion,
} from "@t3tools/tasks-contracts/v1";

/**
 * Each status once, ignoring case and spacing; the spelling of the workflow's
 * standard status wins over a respelling.
 */
export function uniqueStatuses(
  statuses: readonly string[],
  workflowVersion: TaskWorkflowVersion,
): string[] {
  const standard = taskStatusesFor(workflowVersion);
  const unique: string[] = [];
  for (const value of statuses) {
    const status = standard.find((canonical) => sameTaskStatus(canonical, value)) ?? value.trim();
    if (status && !unique.some((seen) => sameTaskStatus(seen, status))) unique.push(status);
  }
  return unique;
}

/** What a status picker offers: the workflow's standard statuses, then custom ones in use. */
export function taskStatusOptions(
  inUse: readonly string[],
  workflowVersion: TaskWorkflowVersion,
): string[] {
  return uniqueStatuses([...taskStatusesFor(workflowVersion), ...inUse], workflowVersion);
}

/**
 * Orders statuses as the workflow's standard ones go, with Restore's status next to To Do and
 * custom ones last, A to Z.
 */
export function statusComparator(workflowVersion: TaskWorkflowVersion) {
  const order = taskStatusesFor(workflowVersion).flatMap((status) =>
    status === DEFAULT_TASK_STATUS ? [status, AGENT_RESTORED_STATUS] : [status],
  );
  return (left: string, right: string): number => {
    const leftIndex = order.findIndex((status) => sameTaskStatus(status, left));
    const rightIndex = order.findIndex((status) => sameTaskStatus(status, right));
    if (leftIndex === -1 && rightIndex === -1) return left.localeCompare(right);
    if (leftIndex === -1) return 1;
    if (rightIndex === -1) return -1;
    return leftIndex - rightIndex;
  };
}

/** The statuses a task can be moved to: `taskStatusOptions` in `statusComparator`'s order. */
export function taskStatusChoices(
  inUse: readonly string[],
  workflowVersion: TaskWorkflowVersion,
): string[] {
  return taskStatusOptions(inUse, workflowVersion).sort(statusComparator(workflowVersion));
}
