import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TasksWebAccess } from "@t3tools/tasks-client/rpc";
import { fetchTaskRuns, mergeTaskRuns } from "@t3tools/tasks-client/runs/taskRuns";
import type { TaskAgent, TaskAgentRun, TaskId } from "@t3tools/tasks-contracts/v1";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { readTasksClient } from "./tasksRpc";
import { useTaskAgents } from "./useTasks";

export interface TaskRunsData {
  readonly runs: readonly TaskAgentRun[];
  /** The task's newest run, also when a filter leaves it out of `runs`. */
  readonly newest: TaskAgentRun | null;
  /** unavailable: this computer's grant (or an older server) can't read worker runs. */
  readonly status: "loading" | "ready" | "error" | "unavailable";
  readonly hasMore: boolean;
  /** The task's workers by id, archived ones too, to name each run's worker. */
  readonly workers: ReadonlyMap<string, TaskAgent>;
  readonly loadMore: () => void;
  readonly refresh: () => void;
}

interface RunsSnapshot {
  readonly key: string;
  readonly runs: readonly TaskAgentRun[];
  readonly newest: TaskAgentRun | null;
  readonly status: "loading" | "ready" | "error";
  readonly hasMore: boolean;
}

/**
 * A task's worker runs, newest first, as the desktop's Runs section loads them: a page at a time,
 * filtered to a run-count status, and reloaded (every page shown) when the change stream says the
 * task's runs changed.
 */
export function useTaskRuns(
  environmentId: EnvironmentId,
  taskId: TaskId,
  access: TasksWebAccess | null,
  status: string | null,
): TaskRunsData {
  const enabled = access?.availability === "enabled" && access.canReadAgents;
  const key = `${environmentId}:${taskId}:${status ?? ""}`;
  const [snapshot, setSnapshot] = useState<RunsSnapshot | null>(null);
  const agents = useTaskAgents(environmentId, access);
  const workers = useMemo(
    () => new Map(agents.map((agent) => [String(agent.id), agent])),
    [agents],
  );
  const request = useRef(0);
  const pages = useRef(1);
  const runsRef = useRef<readonly TaskAgentRun[]>([]);

  const load = (append: boolean, filter: string | null = status) => {
    const current = ++request.current;
    const after = append ? runsRef.current[runsRef.current.length - 1] : undefined;
    void fetchTaskRuns(readTasksClient(environmentId), {
      taskId,
      status: filter,
      after,
      pages: append ? 1 : pages.current,
      isCurrent: () => request.current === current,
    }).then(
      (result) => {
        if (request.current !== current) return;
        if (append) pages.current += 1;
        const runs = mergeTaskRuns(runsRef.current, result.runs, append);
        runsRef.current = runs;
        setSnapshot((previous) => ({
          key,
          runs,
          newest: result.newest === undefined ? (previous?.newest ?? null) : result.newest,
          status: "ready",
          hasMore: result.hasMore,
        }));
      },
      () => {
        if (request.current !== current) return;
        setSnapshot((previous) =>
          previous?.key === key
            ? { ...previous, status: "error" }
            : { key, runs: [], newest: previous?.newest ?? null, status: "error", hasMore: false },
        );
      },
    );
  };
  const reload = useEffectEvent((filter: string | null) => load(false, filter));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the change stream for this task's runs
  useEffect(() => {
    if (!enabled) return;
    pages.current = 1;
    runsRef.current = [];
    reload(status);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = readTasksClient(environmentId).tasks.subscribe(
      (change) => {
        if (change.kind !== "sync" && !(change.runsChanged && change.taskIds.includes(taskId)))
          return;
        clearTimeout(timer);
        timer = setTimeout(() => reload(status), 150);
      },
      () => undefined,
    );
    return () => {
      request.current += 1;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [enabled, environmentId, taskId, status]);

  const current = snapshot !== null && snapshot.key === key ? snapshot : null;
  const unavailable = !enabled && access !== null && access.availability !== "loading";
  return {
    runs: current?.runs ?? [],
    // Of the last snapshot, so another filter does not blank it while its runs load.
    newest: snapshot?.newest?.taskId === taskId ? snapshot.newest : null,
    status: unavailable ? "unavailable" : (current?.status ?? "loading"),
    hasMore: current?.hasMore ?? false,
    workers,
    loadMore: () => load(true),
    refresh: () => load(false),
  };
}
