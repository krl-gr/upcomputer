import { RUN_STOPPED_BY_USER_REASON } from "@t3tools/contracts/orchestrationV2";
import { parseTaskAgentRunEndInterruptReason } from "@t3tools/shared/taskAgentRunInterrupt";
import { msg, type M } from "gt-i18n";

import { runStopReasonLabel } from "../contractLabels.ts";

/** How a run ended: on its own, by a person's Stop, or cut short by anything else. */
export type RunEnd = "finished" | "stopped-by-user" | "interrupted";

// Only a person's Stop is stored with these; the server's Force stop has no shared constant.
const USER_STOP_REASONS: ReadonlySet<string> = new Set([
  RUN_STOPPED_BY_USER_REASON,
  "Force stopped by user",
]);

const STOPPED_BEFORE_START_RESULT = "Run interrupted before provider start";

/**
 * The reason a run was cut short. Its result usually repeats the request's, but older servers wrote
 * "Run interrupted by user" on every result, and one from before the provider started names none.
 */
export function runInterruptReason(request: string | undefined, result: string): string {
  if (request === undefined) return result;
  return result === STOPPED_BEFORE_START_RESULT ||
    USER_STOP_REASONS.has(request) ||
    parseTaskAgentRunEndInterruptReason(request) !== null
    ? request
    : result;
}

/** Reads who ended a run from the reason on its interrupt item. */
export function runEndOfInterrupt(reason: string): RunEnd {
  if (USER_STOP_REASONS.has(reason)) return "stopped-by-user";
  // A worker's run that handed off its task is over, so its chat's turn is stopped for it.
  const workerRunStatus = parseTaskAgentRunEndInterruptReason(reason);
  return workerRunStatus === "completed" || workerRunStatus === "blocked"
    ? "finished"
    : "interrupted";
}

/** Why a run was cut short, in words; a worker's run that ended says how. */
export function interruptResultLabel(reason: string, resolve: M): string {
  switch (parseTaskAgentRunEndInterruptReason(reason)) {
    case null:
      return runStopReasonLabel(reason, resolve);
    case "completed":
    case "blocked":
      return resolve(msg("Run finished"));
    case "failed":
      return resolve(msg("Run failed"));
    case "interrupted":
      return resolve(msg("Run interrupted"));
    default:
      return resolve(msg("Run stopped"));
  }
}

/** The label of a finished run's folded work. */
export function runWorkLabel(end: RunEnd, duration: string | null, resolve: M): string {
  switch (end) {
    case "stopped-by-user":
      return duration
        ? resolve(msg`You stopped after ${{ duration }}`)
        : resolve(msg("You stopped this response"));
    case "interrupted":
      return duration
        ? resolve(msg`Interrupted after ${{ duration }}`)
        : resolve(msg("This response was interrupted"));
    case "finished":
      return duration ? resolve(msg`Worked for ${{ duration }}`) : resolve(msg("Worked"));
  }
}
