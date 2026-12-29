import { RUN_STOPPED_BY_USER_REASON } from "@t3tools/contracts/orchestrationV2";
import { parseTaskAgentRunEndInterruptReason } from "@t3tools/shared/taskAgentRunInterrupt";
import { msg, type M } from "gt-i18n";

/** How a run ended: on its own, by a person's Stop, or cut short by anything else. */
export type RunEnd = "finished" | "stopped-by-user" | "interrupted";

// Only a person's Stop is stored with these; the server's Force stop has no shared constant.
const USER_STOP_REASONS: ReadonlySet<string> = new Set([
  RUN_STOPPED_BY_USER_REASON,
  "Force stopped by user",
]);

/** Reads who ended a run from the reason on its interrupt item. */
export function runEndOfInterrupt(reason: string): RunEnd {
  if (USER_STOP_REASONS.has(reason)) return "stopped-by-user";
  // A worker's run that handed off its task is over, so its chat's turn is stopped for it.
  const workerRunStatus = parseTaskAgentRunEndInterruptReason(reason);
  return workerRunStatus === "completed" || workerRunStatus === "blocked"
    ? "finished"
    : "interrupted";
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
