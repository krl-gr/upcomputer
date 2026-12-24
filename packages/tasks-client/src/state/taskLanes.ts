import type { TaskChange, TaskPageInput, TaskStatusCount } from "@t3tools/tasks-contracts/v1";

import { statusGroupKey } from "../taskStatusGroups.ts";
import type { TasksStateTarget } from "./tasksState.ts";

export interface TaskQueryLane {
  /** Stable identity of the query lane (environment + optional project + search). */
  readonly key: string;
  readonly target: TasksStateTarget;
  readonly search: TaskPageInput;
  /** The lane of one status group in a grouped list, which pages by itself. */
  readonly group?: string;
}

/** The same lane, narrowed to one status. */
export function laneOfStatus(lane: TaskQueryLane, status: string, group?: string): TaskQueryLane {
  const search: TaskPageInput = { ...lane.search, status };
  return {
    key: JSON.stringify([lane.target.environmentId, search.projectId ?? null, search]),
    target: lane.target,
    search,
    ...(group === undefined ? {} : { group }),
  };
}

/**
 * A grouped list's page lanes: per lane, one for each status it has tasks in whose group is open
 * and passes the status filter. A lane without counts (an older server) stays one for them all.
 */
export function planStatusGroupLanes(input: {
  readonly lanes: ReadonlyArray<TaskQueryLane>;
  /** Counts by lane key; absent while loading, null when the server has none. */
  readonly counts: Readonly<Record<string, ReadonlyArray<TaskStatusCount> | null>>;
  readonly open: (key: string) => boolean;
  /** The one status shown, or null for every one. */
  readonly statusFilter: string | null;
}): TaskQueryLane[] {
  const filterKey = input.statusFilter === null ? null : statusGroupKey(input.statusFilter);
  return input.lanes.flatMap((lane) => {
    const counts = input.counts[lane.key];
    if (counts === undefined) return [];
    if (counts === null)
      return [input.statusFilter === null ? lane : laneOfStatus(lane, input.statusFilter)];
    // The server matches a status filter case-insensitively, so one lane already
    // returns every spelling that differs only in letter case: a second lane for
    // "done" next to "Done" would list the same tasks twice.
    const seen = new Set<string>();
    return counts.flatMap(({ status }) => {
      const key = statusGroupKey(status);
      if ((filterKey !== null && key !== filterKey) || !input.open(key)) return [];
      const match = sqliteNoCase(status);
      if (seen.has(match)) return [];
      seen.add(match);
      return [laneOfStatus(lane, status, key)];
    });
  });
}

/** A status as the server's `COLLATE NOCASE` compares it: only ASCII letters fold. */
function sqliteNoCase(status: string): string {
  return status.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

interface Loader {
  change(event: TaskChange): void;
  fail(error: unknown): void;
  refresh(): void;
  dispose(): void;
}

export interface LiveLane<L extends Loader> {
  readonly lane: TaskQueryLane;
  readonly loader: L;
  readonly unsubscribe: () => void;
}

/**
 * Keeps one loader per lane key: a lane that stays keeps its loader and rows,
 * a new one starts, a gone one stops. Every loader listens to its
 * environment's shared change stream, which opens with a sync that loads it.
 */
export function syncLoaders<L extends Loader>(
  live: Map<string, LiveLane<L>>,
  lanes: ReadonlyArray<TaskQueryLane>,
  create: (lane: TaskQueryLane) => L,
) {
  const wanted = new Map(lanes.map((lane) => [lane.key, lane]));
  for (const [key, entry] of live) {
    if (wanted.get(key)?.target === entry.lane.target) continue;
    entry.unsubscribe();
    entry.loader.dispose();
    live.delete(key);
  }
  for (const lane of lanes) {
    if (live.has(lane.key)) continue;
    const loader = create(lane);
    const { target } = lane;
    let unsubscribe = () => {};
    if (target.access.canReadTasks)
      unsubscribe = target.client.tasks.subscribe(
        (change) => loader.change(change),
        (error) => loader.fail(error),
      );
    // An access probe still running is not an answer: the lane keeps loading.
    else if (target.access.availability !== "loading") loader.fail(new Error(target.access.reason));
    live.set(lane.key, { lane, loader, unsubscribe });
  }
}

export function disposeLoaders(live: Map<string, LiveLane<Loader>>) {
  for (const entry of live.values()) {
    entry.unsubscribe();
    entry.loader.dispose();
  }
  live.clear();
}
