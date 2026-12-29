import type {
  ProjectFolderDot,
  ThreadListGroupHeading,
} from "@t3tools/client-runtime/state/thread-list";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { taskRunState } from "@t3tools/tasks-client/taskRunStatus";
import type { TaskRunCount } from "@t3tools/tasks-contracts/v1";
import { RUN_COUNT_ORDER } from "../../tasks/taskPresentation";

function runRank(status: string) {
  const kind = status === "approval" ? "approval" : taskRunState(status, false)?.kind;
  return !kind || kind === "other" ? RUN_COUNT_ORDER.length : RUN_COUNT_ORDER.indexOf(kind);
}

export function aggregateGroupRunCounts(
  memberThreadKeys: readonly string[],
  countsByThreadKey: ReadonlyMap<string, readonly TaskRunCount[]>,
): TaskRunCount[] {
  const totals = new Map<string, number>();
  for (const key of new Set(memberThreadKeys)) {
    for (const { status, count } of countsByThreadKey.get(key) ?? []) {
      if (count > 0) totals.set(status, (totals.get(status) ?? 0) + count);
    }
  }
  return Array.from(totals, ([status, count]) => ({ status, count })).sort(
    (a, b) => runRank(a.status) - runRank(b.status) || a.status.localeCompare(b.status),
  );
}

export function hasGroupBlockedOrFailedRun(runCounts: readonly TaskRunCount[]) {
  return runCounts.some(
    ({ status, count }) =>
      count > 0 && (status === "blocked" || taskRunState(status, false)?.kind === "failed"),
  );
}

export function resolveUpcomputerGroupDot(
  baseDot: ProjectFolderDot | null,
  runCounts: readonly TaskRunCount[],
): ProjectFolderDot | null {
  if (
    baseDot === "attention" ||
    runCounts.some(({ status, count }) => status === "approval" && count > 0)
  ) {
    return "attention";
  }
  return hasGroupBlockedOrFailedRun(runCounts) ? "failed" : baseDot;
}

type CollapsedHeaderInput = Pick<
  ThreadListGroupHeading,
  "dot" | "pullRequestCount" | "sharedWakeAt" | "count"
> & {
  readonly runCounts: readonly TaskRunCount[];
  readonly needsYouCount?: number;
};

export function selectCollapsedHeaderSignals(input: CollapsedHeaderInput) {
  const signals: ("dot" | "runCounts" | "pullRequestCount" | "sharedWakeAt" | "count")[] = [];
  if (input.dot) signals.push("dot");
  if ((input.needsYouCount ?? 0) > 0 || input.runCounts.some(({ count }) => count > 0))
    signals.push("runCounts");
  if (input.pullRequestCount > 0) signals.push("pullRequestCount");
  if (input.sharedWakeAt) signals.push("sharedWakeAt");
  if (input.count > 0) signals.push("count");
  return signals.slice(0, 3);
}

// Tasks and artifacts use local thread ids. Filter each environment's results separately.
function filterBySourceThread<T extends { readonly sourceThreadId: ThreadId | null }>(
  rows: readonly T[],
  memberThreadIds: ReadonlySet<ThreadId>,
) {
  return rows.filter(
    ({ sourceThreadId }) => sourceThreadId !== null && memberThreadIds.has(sourceThreadId),
  );
}

export { filterBySourceThread as filterGroupTasks, filterBySourceThread as filterGroupArtifacts };
