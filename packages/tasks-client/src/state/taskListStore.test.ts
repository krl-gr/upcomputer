import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  CURRENT_TASK_WORKFLOW_VERSION,
  DEFAULT_TASK_LIST_SETTINGS,
  type TaskChange,
  type TaskPageInput,
  type TaskPageResult,
  type TaskStatusCountsInput,
} from "@t3tools/tasks-contracts/v1";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createTaskChangeSubscription } from "../rpc/taskChanges.ts";
import { statusGroupKey, taskStatusGroups } from "../taskStatusGroups.ts";
import type { TasksStateTarget } from "./tasksState.ts";
import {
  recentTaskListView,
  TaskListStore,
  WHOLE_LIST,
  type TaskListQuery,
  type TaskListView,
} from "./taskListStore.ts";

beforeEach(() => {
  vi.useFakeTimers();
  return () => vi.useRealTimers();
});

const open: Array<() => void> = [];
afterEach(() => {
  for (const close of open.splice(0)) close();
});

let computers = 0;

/** A computer whose answers take `latency()` ms, and the list as the phone draws it from them. */
function phone(rows: Array<{ id: string; status: string; projectId?: string }>) {
  const computer = {
    rows: rows.map((row, index) => ({
      projectId: "app",
      tags: [],
      rank: String(index).padStart(8, "0"),
      updatedAt: "2026-12-24T10:00:00.000Z",
      ...row,
    })),
    latency: (_input: TaskPageInput) => 300,
    error: null as Error | null,
    countsError: null as Error | null,
    pages: [] as TaskPageInput[],
    listeners: [] as Array<(change: TaskChange) => void>,
  };
  const answer = async <A>(ms: number, read: () => A): Promise<A> => {
    // oxlint-disable-next-line t3code/no-real-time-wait-in-tests -- fake timer, advanced below
    await new Promise((resolve) => setTimeout(resolve, ms));
    if (computer.error) throw computer.error;
    return read();
  };
  const matching = (input: TaskPageInput | TaskStatusCountsInput) =>
    computer.rows.filter(
      (row) => input.projectId === undefined || row.projectId === input.projectId,
    );
  let sequence = 1;
  const target = {
    environmentId: EnvironmentId.make(`computer-${++computers}`),
    access: { canReadTasks: true, availability: "enabled", reason: "" },
    client: {
      tasks: {
        subscribe: createTaskChangeSubscription((signal, listener) => {
          computer.listeners = [listener];
          queueMicrotask(() => listener({ kind: "sync", sequence, listChanged: true } as never));
          return new Promise((resolve) => signal.addEventListener("abort", () => resolve()));
        }),
        statusCounts: (input: TaskStatusCountsInput) =>
          answer(100, () => {
            if (computer.countsError) throw computer.countsError;
            const counts = new Map<string, number>();
            for (const { status } of matching(input))
              counts.set(status, (counts.get(status) ?? 0) + 1);
            return { counts: [...counts].map(([status, count]) => ({ status, count })) };
          }),
        items: ({ ids }: { ids: string[] }) =>
          answer(100, () => ({ tasks: computer.rows.filter((row) => ids.includes(row.id)) })),
        page: (input: TaskPageInput) => {
          computer.pages.push(input);
          return answer(computer.latency(input), () => {
            const all = matching(input).filter(
              (row) =>
                (input.status === undefined || row.status === input.status) &&
                !input.excludeStatuses?.includes(statusGroupKey(row.status)) &&
                (input.cursor === undefined || row.rank > input.cursor.rank),
            );
            const tasks = all.slice(0, input.limit);
            return {
              tasks,
              statuses: [...new Set(computer.rows.map((row) => row.status))],
              nextCursor: all.length > tasks.length ? tasks.at(-1)! : null,
            } as unknown as TaskPageResult;
          });
        },
      },
    },
  } as unknown as TasksStateTarget;

  let query: TaskListQuery = {
    filter: { audience: "agent" },
    status: null,
    settings: DEFAULT_TASK_LIST_SETTINGS,
  };
  let view: TaskListView | null = null;
  /** Every state the list was drawn in. */
  const drawn: string[] = [];
  let last: string | null = null;
  const draw = () => {
    const groups =
      view === null
        ? []
        : taskStatusGroups({
            tasks: view.tasks,
            counts: new Map(view.counts.map((row) => [statusGroupKey(row.status), row.count])),
            statuses: view.statuses,
            statusFilter: view.status,
            order: [],
            open: query.settings.statusGroupOpen,
            workflowVersion: CURRENT_TASK_WORKFLOW_VERSION,
          }).groups;
    const text = groups
      .map(({ title, count, open, tasks }) =>
        open ? `${title} ${count}: ${tasks.map((task) => task.id).join(" ")}` : `${title} ${count}`,
      )
      .join(" | ");
    if (text !== last) drawn.push(text);
    last = text;
  };
  const store = new TaskListStore(target, (next) => {
    view = next;
    draw();
  });
  open.push(() => store.dispose());
  return {
    computer,
    store,
    target,
    view: () => view,
    query: () => query,
    /** As a tap does: the list draws the new query at once, then the store hears of it. */
    show: (next: Partial<TaskListQuery>) => {
      query = { ...query, ...next };
      draw();
      store.show(query);
    },
    fold: (statusGroupOpen: Record<string, boolean>) => ({
      settings: { groupByStatus: true, statusGroupOpen },
    }),
    /** Moves a task on the computer, which tells the phone. */
    move: (id: string, status: string) => {
      computer.rows = computer.rows.map((row) =>
        row.id === id ? { ...row, status, updatedAt: "2026-12-24T11:00:00.000Z" } : row,
      );
      for (const listener of computer.listeners)
        listener({
          kind: "changed",
          sequence: ++sequence,
          taskIds: [id],
          listChanged: true,
        } as never);
    },
    /** What was drawn since the last call, after everything has answered. */
    settled: async () => {
      await vi.advanceTimersByTimeAsync(5_000);
      return drawn.splice(0);
    },
  };
}

const TASKS = [
  { id: "a", status: "In Progress" },
  { id: "b", status: "To Do" },
  { id: "c", status: "To Do" },
  { id: "d", status: "Done" },
];

it("shows the first load in one step", async () => {
  const list = phone(TASKS);
  list.computer.latency = (input) => (input.status === "To Do" ? 900 : 100);
  list.show({});
  expect(await list.settled()).toEqual(["", "In Progress 1: a | To Do 2: b c | Done 1"]);
});

it("folds a group at once and reads nothing for it", async () => {
  const list = phone(TASKS);
  list.show({});
  await list.settled();
  const reads = list.computer.pages.length;
  list.show(list.fold({ "to do": false }));
  expect(await list.settled()).toEqual(["In Progress 1: a | To Do 2 | Done 1"]);
  expect(list.computer.pages).toHaveLength(reads);
});

it("opens a group at once; the other groups stay while its rows load", async () => {
  const list = phone(TASKS);
  list.show({});
  await list.settled();
  list.show(list.fold({ done: true }));
  expect(await list.settled()).toEqual([
    "In Progress 1: a | To Do 2: b c | Done 1: ",
    "In Progress 1: a | To Do 2: b c | Done 1: d",
  ]);
});

it("a group opened again has its rows before the computer answers", async () => {
  const list = phone(TASKS);
  list.show({});
  await list.settled();
  list.show(list.fold({ "to do": false }));
  await list.settled();
  list.show(list.fold({}));
  await vi.advanceTimersByTimeAsync(0);
  expect(list.view()?.tasks.map((task) => task.id)).toEqual(["a", "b", "c"]);
});

it("a long group opened takes no rows from the others, and pages by itself", async () => {
  const done = Array.from({ length: 120 }, (_, index) => ({ id: `d${index}`, status: "Done" }));
  const list = phone([...done, ...TASKS.slice(0, 3)]);
  list.show({});
  await list.settled();
  list.show(list.fold({ done: true }));
  await list.settled();
  const loaded = () => list.view()!.tasks.filter((task) => task.status === "Done").length;
  expect(loaded()).toBe(50);
  expect(list.view()!.tasks.filter((task) => task.status !== "Done")).toHaveLength(3);
  expect(list.view()!.paging.get("done")).toEqual({ hasMore: true, loading: false });
  expect(list.view()!.paging.get("to do")).toEqual({ hasMore: false, loading: false });
  list.store.loadMore("done");
  await list.settled();
  expect(loaded()).toBe(100);
});

it("new filters keep the previous rows until all of the new ones are there", async () => {
  const list = phone([
    ...TASKS,
    { id: "e", status: "To Do", projectId: "site" },
    { id: "f", status: "In Review", projectId: "site" },
  ]);
  const before = "In Review 1: f | In Progress 1: a | To Do 3: b c e | Done 1";
  list.show({});
  expect((await list.settled()).at(-1)).toBe(before);
  list.show({ filter: { audience: "agent", projectId: ProjectId.make("site") } });
  expect(await list.settled()).toEqual(["In Review 1: f | To Do 1: e"]);
  list.show({ status: "To Do" });
  expect(await list.settled()).toEqual(["To Do 1: e"]);
  list.show({ status: "In Review" });
  expect(await list.settled()).toEqual(["In Review 1: f"]);
});

it("a task that changes its status leaves one group and enters the other in one step", async () => {
  const list = phone(TASKS);
  list.show({});
  await list.settled();
  list.move("b", "In Progress");
  expect(await list.settled()).toEqual(["In Progress 2: a b | To Do 1: c | Done 1"]);
  list.move("c", "In Review");
  expect(await list.settled()).toEqual(["In Review 1: c | In Progress 2: a b | Done 1"]);
});

it("a slow group holds a change back for a second at most, and never shows a task twice", async () => {
  const list = phone(TASKS);
  list.show({});
  await list.settled();
  list.computer.latency = (input) => (input.status === "To Do" ? 3_000 : 100);
  list.move("b", "In Progress");
  await vi.advanceTimersByTimeAsync(1_100);
  expect(list.view()?.tasks.map((task) => task.id)).toEqual(["a", "b", "c"]);
  expect((await list.settled()).at(-1)).toBe("In Progress 2: a b | To Do 1: c | Done 1");
});

it("a group opened while a change is read does not wait for it", async () => {
  const list = phone(TASKS);
  list.show({});
  await list.settled();
  list.computer.latency = (input) => (input.status === "Done" ? 50 : 800);
  list.move("b", "In Progress");
  list.show(list.fold({ done: true }));
  await vi.advanceTimersByTimeAsync(100);
  expect(list.view()?.tasks.map((task) => task.id)).toContain("d");
});

it("a list opened again starts from the rows it showed last", async () => {
  const list = phone(TASKS);
  expect(recentTaskListView(list.target, list.query())).toBeNull();
  list.show({});
  await list.settled();
  const again = recentTaskListView(list.target, list.query());
  expect(again?.tasks).toEqual(list.view()?.tasks);
  expect(again?.scope).toBe(list.view()?.scope);
});

it("keeps its rows and says why when the computer stops answering", async () => {
  const list = phone(TASKS);
  list.show({});
  await list.settled();
  list.computer.error = new Error("Socket closed");
  list.store.refresh();
  expect(await list.settled()).toEqual([]);
  expect(list.view()?.error).toBe("Socket closed");
  list.computer.error = null;
  list.store.refresh();
  await list.settled();
  expect(list.view()?.error).toBeUndefined();
});

it("loads an ungrouped list as one", async () => {
  const list = phone(TASKS);
  list.show({ settings: { groupByStatus: false, statusGroupOpen: {} } });
  await list.settled();
  expect(list.view()?.tasks.map((task) => task.id)).toEqual(["a", "b", "c", "d"]);
  expect([...list.view()!.paging.keys()]).toEqual([WHOLE_LIST]);
});

it("one status of an ungrouped list pages as the whole list, also after grouping changes", async () => {
  const list = phone(
    Array.from({ length: 180 }, (_, index) => ({ id: `d${index}`, status: "Done" })),
  );
  list.show({ status: "Done", settings: { groupByStatus: false, statusGroupOpen: {} } });
  await list.settled();
  expect([...list.view()!.paging]).toEqual([[WHOLE_LIST, { hasMore: true, loading: false }]]);
  list.store.loadMore(WHOLE_LIST);
  await list.settled();
  expect(list.view()!.tasks).toHaveLength(100);
  list.show(list.fold({}));
  await list.settled();
  expect([...list.view()!.paging.keys()]).toEqual(["done"]);
  list.store.loadMore("done");
  await list.settled();
  expect(list.view()!.tasks).toHaveLength(150);
});

it("without counts, folded groups take no places and the rows stay while others load", async () => {
  const done = Array.from({ length: 60 }, (_, index) => ({ id: `d${index}`, status: "Done" }));
  const list = phone([...done, ...TASKS.slice(0, 3)]);
  list.computer.countsError = new Error("Counts failed");
  list.show({});
  expect((await list.settled()).at(-1)).toBe("In Progress 1: a | To Do 2: b c");
  expect(list.view()?.paging.get(WHOLE_LIST)?.hasMore).toBe(false);
  list.show(list.fold({ "in progress": false }));
  expect(await list.settled()).toEqual(["In Progress 1 | To Do 2: b c", "To Do 2: b c"]);
  list.show(list.fold({}));
  expect(await list.settled()).toEqual(["In Progress 1: a | To Do 2: b c"]);
  list.computer.countsError = null;
  list.store.refresh();
  expect(await list.settled()).toEqual(["In Progress 1: a | To Do 2: b c | Done 60"]);
});
