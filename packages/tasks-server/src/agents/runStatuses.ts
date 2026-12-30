import {
  LEGACY_TASK_WORKFLOW_VERSION,
  type TaskWorkflowVersion,
} from "@t3tools/tasks-contracts/v1";

/**
 * The status a run's final, releasing task_update sets to report that it
 * cannot continue: the run then ends as blocked, as a task_agent_result with
 * blocked:true ends it. Compared without case or spacing.
 */
export const BLOCKED_TASK_STATUS = "Blocked";

/**
 * The status the server sets on an agent task whose run failed or was
 * interrupted while holding it, when the install's workflow marks crashed
 * runs. A continuation of the run moves the task back to RESUMED_TASK_STATUS.
 */
export const FAILED_TASK_STATUS = "Failed";
export const RESUMED_TASK_STATUS = "In Progress";

/** The status that asks the person to decide, in the install's workflow. */
export function statusForPerson(version: TaskWorkflowVersion): string {
  return version === LEGACY_TASK_WORKFLOW_VERSION ? "Needs Input" : "Needs You";
}
