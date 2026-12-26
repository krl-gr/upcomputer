import type { EnvironmentConnectionPresentation } from "@t3tools/client-runtime/connection";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  HostResourcesSnapshot,
  ResourceTelemetryHistoryBucket,
  ResourceTelemetryProcess,
} from "@t3tools/contracts/resourceTelemetry";
import * as DateTime from "effect/DateTime";

/**
 * live: its readings arrive. connecting: they are about to. away: it cannot be reached or needs
 * the person first, so the page says why instead of waiting.
 */
export type ComputerReach = "live" | "connecting" | "away";

export function computerReach(connection: EnvironmentConnectionPresentation): ComputerReach {
  switch (connection.phase) {
    case "connected":
      return "live";
    case "connecting":
      return "connecting";
    // A dropped connection has no error until a retry fails, so a short drop keeps the page.
    case "reconnecting":
      return connection.error === null ? "connecting" : "away";
    default:
      return "away";
  }
}

export type UsageMetric = "memory" | "cpu";

export interface Usage {
  readonly memoryBytes: number;
  readonly cpuCores: number;
}

/** agent: an agent and all it started. app: Up.computer's own server, window and monitor. */
export type WorkloadKind = "agent" | "terminal" | "app";

export interface Workload extends Usage {
  readonly key: string;
  readonly kind: WorkloadKind;
  /** The chat it works for; null when chats share it or the server does not say. */
  readonly threadId: ThreadId | null;
  /** What launched the agent, such as `claude`. */
  readonly agent: string | null;
  /** The root first, then what it started, largest first. */
  readonly processes: ReadonlyArray<ResourceTelemetryProcess>;
  readonly startedAt: number;
}

const APP_KEY = "app";

const isWorkloadRoot = (process: ResourceTelemetryProcess) =>
  process.category === "provider-root" || process.category === "terminal-root";

function agentNameOf(process: ResourceTelemetryProcess): string {
  return process.agent?.agent ?? process.name.replace(/\.exe$/i, "");
}

/**
 * Up.computer's process tree as what a person started: each agent and terminal with
 * everything under it, and the app itself with the rest. Two agent processes of one chat are
 * one workload, and so are those of one agent whose chat is not known.
 */
export function groupWorkloads(
  processes: ReadonlyArray<ResourceTelemetryProcess>,
): ReadonlyArray<Workload> {
  const byPid = new Map(processes.map((process) => [process.identity.pid, process]));
  const rootOf = (process: ResourceTelemetryProcess): ResourceTelemetryProcess | null => {
    const seen = new Set<number>();
    let current: ResourceTelemetryProcess | undefined = process;
    while (current !== undefined && !seen.has(current.identity.pid)) {
      if (isWorkloadRoot(current)) return current;
      seen.add(current.identity.pid);
      current = byPid.get(current.ppid);
    }
    return null;
  };
  const groups = new Map<
    string,
    { root: ResourceTelemetryProcess | null; processes: ResourceTelemetryProcess[] }
  >();
  for (const process of processes) {
    const root = rootOf(process);
    const threadId = root?.agent?.threadId ?? null;
    const key =
      root === null
        ? APP_KEY
        : threadId !== null
          ? `thread:${threadId}`
          : root.category === "provider-root"
            ? `agent:${agentNameOf(root)}`
            : `${root.identity.pid}:${root.identity.startTimeMs}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { root, processes: [process] });
    else group.processes.push(process);
  }
  return [...groups].map(([key, { root, processes: members }]) => ({
    key,
    kind:
      root === null ? "app" : root.category === "terminal-root" ? "terminal" : ("agent" as const),
    threadId: root?.agent?.threadId ?? null,
    agent: root === null || root.category === "terminal-root" ? null : agentNameOf(root),
    processes: members.toSorted((left, right) =>
      left === root ? -1 : right === root ? 1 : right.residentBytes - left.residentBytes,
    ),
    startedAt: Math.min(...members.map((process) => process.identity.startTimeMs)),
    memoryBytes: members.reduce((sum, process) => sum + process.residentBytes, 0),
    cpuCores: members.reduce((sum, process) => sum + process.cpuPercent, 0) / 100,
  }));
}

export const usageOf = (usage: Usage, metric: UsageMetric) =>
  metric === "memory" ? usage.memoryBytes : usage.cpuCores;

/** Whole percents, as shown, so a processor list does not reshuffle over differences nobody sees. */
function shownCpuPercent(cores: number, totalCores: number): number {
  const percent = totalCores > 0 ? (cores / totalCores) * 100 : 0;
  return percent > 0.05 && percent < 1 ? 0.5 : Math.round(percent);
}

/**
 * Largest first, and by memory where the processor share is the same. Up.computer itself stays
 * last, so the list starts with work a person can stop.
 */
export function sortWorkloads<T extends { readonly workload: Workload }>(
  rows: ReadonlyArray<T>,
  metric: UsageMetric,
  totalCores: number,
): ReadonlyArray<T> {
  const cpu = ({ workload }: T) =>
    metric === "cpu" ? shownCpuPercent(workload.cpuCores, totalCores) : 0;
  return rows.toSorted((left, right) => {
    const leftApp = left.workload.kind === "app";
    if (leftApp !== (right.workload.kind === "app")) return leftApp ? 1 : -1;
    return cpu(right) - cpu(left) || right.workload.memoryBytes - left.workload.memoryBytes;
  });
}

/** The agent or shell itself first, then what it started, largest first. */
export function sortProcesses(
  processes: ReadonlyArray<ResourceTelemetryProcess>,
  metric: UsageMetric,
): ReadonlyArray<ResourceTelemetryProcess> {
  const usage = (process: ResourceTelemetryProcess) =>
    metric === "memory" ? process.residentBytes : process.cpuPercent;
  return [
    ...processes.slice(0, 1),
    ...processes.slice(1).toSorted((left, right) => usage(right) - usage(left)),
  ];
}

/** Items in an earlier order, so a list being pointed at does not move; new ones come last. */
export function keepOrder<T>(
  items: ReadonlyArray<T>,
  order: ReadonlyArray<string>,
  keyOf: (item: T) => string,
): ReadonlyArray<T> {
  const place = new Map(order.map((key, index) => [key, index]));
  const placeOf = (item: T) => place.get(keyOf(item)) ?? order.length;
  return items.toSorted((left, right) => placeOf(left) - placeOf(right));
}

export interface MachineUsage {
  readonly total: Usage;
  readonly used: Usage;
  /** Everything Up.computer did not start. */
  readonly other: Usage;
}

/**
 * The computer's load split into Up.computer's part and the rest. The two are sampled apart,
 * so the rest never goes below zero.
 */
export function machineUsage(
  host: HostResourcesSnapshot,
  workloads: ReadonlyArray<Workload>,
): MachineUsage {
  const total = { memoryBytes: host.totalMemoryBytes, cpuCores: host.cpuCount };
  const memoryBytes = host.totalMemoryBytes - host.availableMemoryBytes;
  const cpuCores = (host.cpuUtilization ?? 0) * host.cpuCount;
  const ours = workloads.reduce(
    (sum, workload) => ({
      memoryBytes: sum.memoryBytes + workload.memoryBytes,
      cpuCores: sum.cpuCores + workload.cpuCores,
    }),
    { memoryBytes: 0, cpuCores: 0 },
  );
  return {
    total,
    used: { memoryBytes, cpuCores },
    other: {
      memoryBytes: Math.max(0, memoryBytes - ours.memoryBytes),
      cpuCores: Math.max(0, cpuCores - ours.cpuCores),
    },
  };
}

export interface HistoryPoint {
  readonly at: number;
  /** Share of the whole computer, 0 to 1. */
  readonly share: number;
  readonly value: number;
}

export function historyPoints(
  buckets: ReadonlyArray<ResourceTelemetryHistoryBucket>,
  total: Usage,
  metric: UsageMetric,
): ReadonlyArray<HistoryPoint> {
  const whole = usageOf(total, metric);
  return buckets.map((bucket) => {
    const value = metric === "memory" ? bucket.maxRssBytes : bucket.avgCpuPercent / 100;
    return {
      at: DateTime.toEpochMillis(bucket.endedAt),
      value,
      share: whole > 0 ? Math.min(1, value / whole) : 0,
    };
  });
}
