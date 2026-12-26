import type { EnvironmentConnectionPresentation } from "@t3tools/client-runtime/connection";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  CALM_HOST_PRESSURE,
  type HostPressure,
  type HostResourcesSnapshot,
  type ResourceTelemetryProcess,
} from "@t3tools/contracts/resourceTelemetry";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  barStarts,
  computerCondition,
  computerReach,
  foldRows,
  groupWorkloads,
  keepOrder,
  loadColor,
  machineUsage,
  sortProcesses,
  sortWorkloads,
  type Workload,
} from "./computerPage.logic";

const MB = 1024 ** 2;
const seen = DateTime.makeUnsafe(0);

function process(
  pid: number,
  ppid: number,
  name: string,
  more: Partial<ResourceTelemetryProcess> = {},
): ResourceTelemetryProcess {
  return {
    identity: { pid, startTimeMs: pid },
    ppid,
    childPids: [],
    depth: 0,
    name,
    command: name,
    status: "running",
    category: "server-child",
    cpuPercent: 0,
    cpuTimeMs: 0,
    residentBytes: MB,
    peakResidentBytes: MB,
    virtualBytes: MB,
    ioReadBytes: 0,
    ioWriteBytes: 0,
    ioReadBytesPerSecond: 0,
    ioWriteBytesPerSecond: 0,
    ioSemantics: "unavailable",
    runTimeMs: 0,
    firstSeenAt: seen,
    lastSeenAt: seen,
    ...more,
  };
}

const server = process(1, 0, "node", { category: "server" });
const pids = (workloads: ReadonlyArray<Workload>) =>
  Object.fromEntries(
    workloads.map((workload) => [
      workload.key,
      workload.processes.map((entry) => entry.identity.pid),
    ]),
  );

const connection = (
  phase: EnvironmentConnectionPresentation["phase"],
  error: string | null = null,
): EnvironmentConnectionPresentation => ({ phase, error, traceId: null });

describe("computerReach", () => {
  it("waits through a short drop and says why once a retry failed", () => {
    expect(computerReach(connection("connected"))).toBe("live");
    expect(computerReach(connection("connecting"))).toBe("connecting");
    expect(computerReach(connection("reconnecting"))).toBe("connecting");
    expect(computerReach(connection("reconnecting", "no route"))).toBe("away");
    expect(computerReach(connection("offline"))).toBe("away");
    expect(computerReach(connection("unsupported"))).toBe("away");
  });
});

describe("groupWorkloads", () => {
  it("gives each chat its agents and everything they started", () => {
    const agent = { agent: "claude", threadId: ThreadId.make("a") };
    const workloads = groupWorkloads([
      server,
      process(9, 10, "vitest", { residentBytes: 300 * MB, cpuPercent: 150 }),
      process(10, 1, "claude", { agent, cpuPercent: 50 }),
      process(11, 1, "claude", { agent }),
      process(20, 1, "codex", { agent: { agent: "codex", threadId: null } }),
      process(30, 1, "zsh"),
      process(31, 30, "claude"),
      process(40, 1, "git"),
    ]);
    expect(pids(workloads)).toEqual({
      app: [1, 40],
      "thread:a": [10, 9, 11],
      "agent:codex": [20],
      "30:30": [30, 31],
    });
    expect(workloads.find((workload) => workload.key === "thread:a")).toMatchObject({
      kind: "agent",
      agent: "claude",
      threadId: "a",
      memoryBytes: 302 * MB,
      cpuCores: 2,
    });
  });

  it("groups an older server's agents by their program, whatever runs it", () => {
    const workloads = groupWorkloads([
      server,
      process(10, 1, "claude"),
      process(11, 10, "zsh"),
      process(12, 1, "claude.exe"),
      process(20, 1, "node", { command: "node /usr/local/bin/codex app-server" }),
      process(30, 1, "-zsh"),
      process(31, 30, "claude"),
      process(40, 1, "node", { command: "node watcher.js" }),
      process(50, 0, "electron", { category: "electron-main" }),
    ]);
    expect(pids(workloads)).toEqual({
      app: [1, 40, 50],
      "agent:claude": [10, 11, 12],
      "agent:codex": [20],
      "30:30": [30, 31],
    });
  });
});

const row = (key: string, usage: Partial<Workload>) => ({
  workload: {
    key,
    kind: "agent",
    threadId: null,
    agent: null,
    processes: [],
    startedAt: 0,
    memoryBytes: 0,
    cpuCores: 0,
    ...usage,
  } satisfies Workload,
});
const keys = (rows: ReadonlyArray<{ readonly workload: Workload }>) =>
  rows.map(({ workload }) => workload.key);

describe("sortWorkloads", () => {
  const rows = [
    row("app", { kind: "app", cpuCores: 8, memoryBytes: 900 }),
    row("small", { cpuCores: 1.02, memoryBytes: 10 }),
    row("large", { cpuCores: 1, memoryBytes: 20 }),
    row("busy", { cpuCores: 4, memoryBytes: 5 }),
  ];
  it("keeps Up.computer last and ignores differences the percents do not show", () => {
    expect(keys(sortWorkloads(rows, "cpu", 10))).toEqual(["busy", "large", "small", "app"]);
    expect(keys(sortWorkloads(rows, "memory", 10))).toEqual(["large", "small", "busy", "app"]);
  });
});

it("sortProcesses leaves the agent itself first", () => {
  const processes = [
    process(1, 0, "claude"),
    process(2, 1, "a", { residentBytes: 1, cpuPercent: 9 }),
    process(3, 1, "b", { residentBytes: 2, cpuPercent: 1 }),
  ];
  const order = (metric: "cpu" | "memory") =>
    sortProcesses(processes, metric).map((entry) => entry.identity.pid);
  expect(order("cpu")).toEqual([1, 2, 3]);
  expect(order("memory")).toEqual([1, 3, 2]);
});

it("keepOrder holds known items and puts new ones last", () => {
  expect(keepOrder(["new", "a", "b"], ["b", "gone", "a"], (item) => item)).toEqual([
    "b",
    "a",
    "new",
  ]);
});

describe("machineUsage", () => {
  const host = {
    totalMemoryBytes: 100,
    availableMemoryBytes: 40,
    cpuCount: 10,
    cpuUtilization: 0.5,
  } as HostResourcesSnapshot;
  it("splits the load into Up.computer's part and the rest", () => {
    const usage = machineUsage(host, [row("a", { memoryBytes: 20, cpuCores: 2 }).workload]);
    expect(usage.used).toEqual({ memoryBytes: 60, cpuCores: 5 });
    expect(usage.other).toEqual({ memoryBytes: 40, cpuCores: 3 });
  });
  it("never leaves less than nothing for the rest", () => {
    const usage = machineUsage(host, [row("a", { memoryBytes: 80, cpuCores: 9 }).workload]);
    expect(usage.other).toEqual({ memoryBytes: 0, cpuCores: 0 });
  });
});

it("foldRows folds only what does not fit, never a single row or Up.computer", () => {
  const rows = ["a", "b", "c", "d"].map((key) => row(key, {}));
  const app = row("app", { kind: "app" });
  expect(foldRows([...rows, app], 4)).toEqual({ shown: rows, folded: [] });
  const { shown, folded } = foldRows([...rows, app], 3);
  expect([keys(shown), keys(folded)]).toEqual([
    ["a", "b"],
    ["c", "d"],
  ]);
});

it("barStarts begins each bar where the one above ended", () => {
  expect(barStarts([0.5, 0.25, 0.5, 0.1])).toEqual([0, 0.5, 0.75, 1]);
});

it("loadColor mixes the two steps around a share", () => {
  expect(loadColor(0)).toBe("color-mix(in oklab, var(--s1) 0%, var(--s0))");
  expect(loadColor(0.65)).toBe("color-mix(in oklab, var(--s2) 50%, var(--s1))");
  expect(loadColor(1.4)).toBe("color-mix(in oklab, var(--s4) 100%, var(--s3))");
});

describe("computerCondition", () => {
  const condition = (pressure: Partial<HostPressure>, cpuShare: number | null = 0.9) =>
    computerCondition({ ...CALM_HOST_PRESSURE, ...pressure }, cpuShare);
  it("follows what the computer reports, not the percent", () => {
    expect(condition({})).toBe("calm");
    expect(condition({}, 0.1)).toBe("easy");
    expect(condition({ cpu: "elevated" }, 0.1)).toBe("busy");
    expect(condition({ memory: "elevated" })).toBe("filling");
    expect(condition({ cpu: "severe" })).toBe("cpu");
    expect(condition({ cpu: "severe", memory: "severe" })).toBe("memory");
    expect(condition({ disk: "severe" })).toBe("disk");
  });
  it("does not warn about memory macOS does not blame on agents", () => {
    expect(condition({ memory: "severe", macOSMemory: null })).toBe("filling");
  });
});
