import type { TaskAgentRun } from "@t3tools/tasks-contracts/v1";

import { statusGroupKey } from "./taskStatusGroups.ts";

/** Run-count status for a blocked run that is no longer its task's latest run. */
const SUPERSEDED_BLOCKED_RUN_STATUS = "blocked:superseded";

/** Status to search runs by for a run-count status. */
export function runSearchStatus(countStatus: string): string {
  return countStatus === SUPERSEDED_BLOCKED_RUN_STATUS ? "blocked" : countStatus;
}

const FINISHED_RUN_STATUSES = new Set([
  "completed",
  "failed",
  "interrupted",
  "stopped",
  SUPERSEDED_BLOCKED_RUN_STATUS,
]);

/**
 * A finished run is history: a thread row counts it only until the thread is seen. Running,
 * finalizing and a task's latest blocked run are active and always count. Mirrors the server's rule.
 */
export function isFinishedRunStatus(status: string): boolean {
  return FINISHED_RUN_STATUSES.has(status);
}

/** What a worker run's raw status means to a person, before any client names it. */
export type TaskRunKind =
  | "approval"
  | "working"
  | "awaitingInput"
  | "finalizing"
  | "failed"
  | "interrupted"
  | "stopped"
  | "blocked"
  | "completed";

/** A kind, or a status no client knows yet, shown as the server wrote it. */
export type TaskRunState =
  | { readonly kind: TaskRunKind }
  | { readonly kind: "other"; readonly label: string };

/** Statuses a worker that asks the person something gives its task: Needs You, Needs Input in workflow 1. */
const ASKING_TASK_STATUSES = new Set(["needs you", "needs input"]);

/** Whether a task's status says its worker asks the person something. */
function taskAsksPerson(taskStatus: string | null | undefined): boolean {
  return taskStatus != null && ASKING_TASK_STATUSES.has(statusGroupKey(taskStatus));
}

/**
 * Whether the first run of a task's run list, newest first, is the task's latest run: in the list
 * of every run, and in the one a `blocked` count opens, which counts only the latest run.
 */
export function runListStartsWithLatestRun(runCountFilter: string | null): boolean {
  return runCountFilter === null || runCountFilter === "blocked";
}

/**
 * `taskStatus` is the status of the run's task, given only where the run is its task's latest run
 * (as every `blocked` run count is): a blocked run awaits input only while its task asks the person.
 * `waitingFor` is what a running run waits for in its chat on a linked computer.
 */
export function taskRunState(
  runStatus: string | null | undefined,
  hasPendingApproval: boolean,
  taskStatus?: string | null,
  waitingFor?: TaskAgentRun["remoteWaitingFor"],
): TaskRunState | null {
  if (hasPendingApproval) return { kind: "approval" };
  const normalized = runStatus?.trim().toLowerCase();
  if (!normalized) return null;
  switch (normalized) {
    case "finalizing:interrupted":
    case "interrupted":
      return { kind: "interrupted" };
    case "finalizing:failed":
    case "failed":
      return { kind: "failed" };
    case "finalizing:stopped":
    case "finalizing:result":
      return { kind: "finalizing" };
    case "completed":
      return { kind: "completed" };
    case "running":
      if (waitingFor === "approval") return { kind: "approval" };
      return { kind: waitingFor === "answer" ? "awaitingInput" : "working" };
    case "blocked":
      return { kind: taskAsksPerson(taskStatus) ? "awaitingInput" : "blocked" };
    // A blocked run a newer run replaced: history, not a call to action.
    case SUPERSEDED_BLOCKED_RUN_STATUS:
      return { kind: "blocked" };
    case "stopped":
      return { kind: "stopped" };
    default:
      return {
        kind: "other",
        label: normalized.charAt(0).toUpperCase() + normalized.slice(1),
      };
  }
}
