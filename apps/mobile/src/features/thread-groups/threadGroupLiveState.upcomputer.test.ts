import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { createArtifactStore } from "@t3tools/tasks-client/artifacts/artifactStore";
import { resolveTasksWebAccess, type TasksWebAvailability } from "@t3tools/tasks-client/rpc";
import {
  type ArtifactChange,
  type ArtifactListInput,
  type Artifact,
  ARTIFACT_LIST_LIMIT,
  type TaskRunCount,
} from "@t3tools/tasks-contracts/v1";
import { describe, expect, it, vi } from "vite-plus/test";

import { scopedThreadKey } from "../../lib/scopedEntities";
import { makeThreadShellFixture } from "../../test-fixtures";

import { planGroupArchive } from "./groupArchivePlan";
import {
  groupableProjects,
  type GroupableProjectsInput,
  openPickedProject,
} from "./groupableProjects";
import { createGroupArtifactsSource, readableGroupMachines } from "./groupArtifactsSource";
import { createGroupRunCountsSource } from "./groupRunCountsSource";

const mac = EnvironmentId.make("mac");
const pc = EnvironmentId.make("pc");

describe("a group's run counts", () => {
  it("keeps following its threads when another machine gains Tasks", async () => {
    vi.useFakeTimers();
    try {
      let running = 1;
      const streams = new Map<string, (change: object) => void>();
      const stopped: string[] = [];
      const tasksOn = new Set<string>([mac]);
      const accessListeners = new Set<() => void>();
      const clients = new Map<string, unknown>();
      for (const environmentId of [mac, pc])
        clients.set(environmentId, {
          tasks: {
            subscribe: (listener: (change: object) => void) => {
              streams.set(environmentId, listener);
              return () => stopped.push(environmentId);
            },
            threadRunCounts: async ({ threadIds }: { threadIds: string[] }) => ({
              threads: threadIds.map((threadId) => ({
                threadId,
                runCounts: [{ status: "running", count: running }],
              })),
            }),
          },
        });
      const source = createGroupRunCountsSource(
        {
          readAccess: (environmentId) => ({ canReadTasks: tasksOn.has(environmentId) }) as never,
          readClient: (environmentId) => clients.get(environmentId) as never,
          subscribe: (listener) => {
            accessListeners.add(listener);
            return () => accessListeners.delete(listener);
          },
        },
        [scopedThreadKey(mac, ThreadId.make("a")), scopedThreadKey(pc, ThreadId.make("b"))],
      );
      const total = () => source.read().map(({ count }: TaskRunCount) => count);
      const stop = source.subscribe(() => {});
      await vi.advanceTimersByTimeAsync(1_000);
      expect(total()).toEqual([1]);

      tasksOn.add(pc);
      for (const listener of accessListeners) listener();
      expect(total()).toEqual([1]);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(total()).toEqual([2]);

      running = 3;
      streams.get(mac)!({ kind: "change", runsChanged: true, rootThreadIds: ["a"] });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(total()).toEqual([4]);

      expect(stopped).toEqual([]);
      stop();
      expect(stopped).toEqual([mac, pc]);
      expect(accessListeners.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("archiving a group", () => {
  it("leaves out threads that moved, started or were archived while it asked", () => {
    const alpha = { id: "alpha", name: "Alpha" };
    const running = { status: "running", activeRunId: "run" };
    const thread = (id: string, overrides: object = {}) =>
      makeThreadShellFixture({ id: ThreadId.make(id), group: alpha, ...overrides } as never);
    let shells = [
      thread("stays"),
      thread("moves"),
      thread("starts"),
      thread("archived"),
      thread("busy", { runtime: running }),
    ];
    const plan = planGroupArchive(
      { group: alpha, threadKeys: shells.map((row) => scopedThreadKey(row.environmentId, row.id)) },
      () => shells,
    );
    expect([plan.ready.length, plan.running.length]).toEqual([4, 1]);

    shells = [
      thread("stays"),
      thread("moves", { group: { id: "beta", name: "Beta" } }),
      thread("starts", { runtime: running }),
      thread("archived", { archivedAt: "2026-01-02T00:00:00.000Z" }),
      thread("busy"),
    ];
    expect(plan.readStillReady().map(({ id }) => id)).toEqual(["stays"]);
  });
});

describe("picking the project of a new group", () => {
  it("opens it only while its computer can still use groups", () => {
    const project = {
      environmentId: mac,
      id: "p",
      archivedAt: null,
    } as never as EnvironmentProject;
    const ready = {
      projects: [project],
      connected: [mac],
      permissions: new Map([[mac, { canGroupThreads: true }]]),
    };
    const pick = (now: GroupableProjectsInput) => {
      const open = vi.fn();
      const unavailable = vi.fn();
      openPickedProject(project, { readNow: () => groupableProjects(now), open, unavailable });
      expect(open.mock.calls.length + unavailable.mock.calls.length).toBe(1);
      return open.mock.calls[0]?.[0] ?? null;
    };
    expect(pick(ready)).toBe(project);
    expect(pick({ ...ready, connected: [] })).toBeNull();
    // Thread groups turned off, or no permission to change threads.
    expect(
      pick({ ...ready, permissions: new Map([[mac, { canGroupThreads: false }]]) }),
    ).toBeNull();
    expect(
      pick({ ...ready, projects: [{ ...project, archivedAt: "2026-01-02T00:00:00.000Z" }] }),
    ).toBeNull();
  });
});

describe("a group's artifacts", () => {
  it("loads and refreshes active artifacts by thread without the archived list", async () => {
    const artifact = (id: string, sourceThreadId: string, createdAt: string) =>
      ({
        id,
        sourceThreadId,
        archivedAt: null,
        tags: [],
        title: id,
        lastChange: { createdAt },
      }) as unknown as Artifact;
    const shared = artifact("new", "a", "2026-02-02");
    const a = ThreadId.make("a");
    const b = ThreadId.make("b");
    let availability: TasksWebAvailability = "loading";
    let accessChanged = () => {};
    let emit = (_change: ArtifactChange) => {};
    const stopped = vi.fn();
    const list = vi.fn(async ({ includeArchived, sourceThreadId }: ArtifactListInput) => {
      if (includeArchived) throw new Error("Archived list failed");
      if (sourceThreadId === a) return [shared, artifact("old", "a", "2025-01-01")];
      return [shared, artifact("other", "z", "2026-02-03"), artifact("older", "b", "2024-01-01")];
    });
    const store = createArtifactStore({
      client: () => ({
        artifacts: {
          list,
          subscribe: (listener: typeof emit) => {
            emit = listener;
            return stopped;
          },
        } as never,
      }),
      onSaveRefused: () => {},
    });
    const source = createGroupArtifactsSource(
      {
        store,
        readAccess: () => resolveTasksWebAccess({ availability }),
        subscribeAccess: (listener) => {
          accessChanged = listener;
          return () => {};
        },
      },
      new Map([[mac, new Set([a, b])]]),
    );
    vi.useFakeTimers();
    const stop = source.subscribe(() => {});
    try {
      expect(source.read().loaded).toBe(false);
      expect(list).not.toHaveBeenCalled();
      availability = "enabled";
      accessChanged();
      const settle = () => vi.advanceTimersByTimeAsync(0);
      await settle();
      expect(list.mock.calls).toEqual([
        [{ sourceThreadId: a, includeArchived: false }],
        [{ sourceThreadId: b, includeArchived: false }],
      ]);
      expect(source.read()).toMatchObject({ loaded: true, failed: false, truncated: false });
      expect(source.read().artifacts.map(({ id }) => id)).toEqual(["new", "old", "older"]);
      expect(source.read()).toBe(source.read());

      list.mockRejectedValueOnce(new Error("Disconnected"));
      emit({ kind: "sync", sequence: 1, artifactIds: [] });
      await settle();
      expect(source.read().failed).toBe(true);
      list.mockResolvedValueOnce(
        Array.from({ length: ARTIFACT_LIST_LIMIT }, (_, index) =>
          artifact(`a${index}`, "a", "2024-01-01"),
        ),
      );
      source.retry();
      await settle();
      expect(source.read()).toMatchObject({ failed: false, truncated: true });
      expect(list.mock.calls.every(([input]) => input.includeArchived === false)).toBe(true);
      list.mockRejectedValue(new Error("Unknown request tag: upcomputer.artifacts.v1.list"));
      emit({ kind: "sync", sequence: 2, artifactIds: [] });
      await settle();
      expect(source.read()).toMatchObject({
        loaded: true,
        unsupported: true,
        failed: false,
        artifacts: [],
      });
      availability = "unavailable";
      accessChanged();
      expect(stopped).toHaveBeenCalledTimes(1);
    } finally {
      stop();
      vi.useRealTimers();
    }
  });

  it("keeps what its threads loaded while their computer is disconnected", async () => {
    const thread = ThreadId.make("a");
    const artifact = {
      id: "kept",
      sourceThreadId: thread,
      archivedAt: null,
      tags: [],
      title: "Kept",
      lastChange: { createdAt: "2026-02-02" },
    } as unknown as Artifact;
    let emit = (_change: ArtifactChange) => {};
    const list = vi.fn(async (_input: ArtifactListInput) => [artifact]);
    const store = createArtifactStore({
      client: () => ({
        artifacts: {
          list,
          subscribe: (listener: typeof emit) => {
            emit = listener;
            return () => {};
          },
        } as never,
      }),
      onSaveRefused: () => {},
    });
    const members = new Map([
      [mac, new Set([thread])],
      [pc, new Set([ThreadId.make("b")])],
    ]);
    // Only mac is ever connected, so pc has nothing to keep.
    const sourceWhile = (connected: ReadonlyArray<EnvironmentId>) =>
      createGroupArtifactsSource(
        {
          store,
          readAccess: () => resolveTasksWebAccess({ availability: "enabled" }),
          subscribeAccess: () => () => {},
        },
        new Map(
          readableGroupMachines(store, members, connected).map((id) => [id, members.get(id)!]),
        ),
      );
    expect(readableGroupMachines(store, members, [])).toEqual([]);

    vi.useFakeTimers();
    const online = sourceWhile([mac]);
    const stop = online.subscribe(() => {});
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(online.read().artifacts.map(({ id }) => id)).toEqual(["kept"]);

      list.mockRejectedValue(new Error("Disconnected"));
      emit({ kind: "sync", sequence: 1, artifactIds: [] });
      await vi.advanceTimersByTimeAsync(0);
      expect(store.readList(mac).loaded).toBe(false);
      expect(readableGroupMachines(store, members, [])).toEqual([mac]);
      expect(
        sourceWhile([])
          .read()
          .artifacts.map(({ id }) => id),
      ).toEqual(["kept"]);
    } finally {
      stop();
      vi.useRealTimers();
    }
  });
});
