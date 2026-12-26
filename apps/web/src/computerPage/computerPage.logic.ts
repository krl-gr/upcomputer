import type { EnvironmentConnectionPresentation } from "@t3tools/client-runtime/connection";
import type { HostPowerSnapshot } from "@t3tools/contracts/background";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  hostPressureRanking,
  hostPressureWarningKinds,
  type HostPressure,
  type HostPressureKind,
  type HostResourcesSnapshot,
  type ResourceTelemetryHistoryBucket,
  type ResourceTelemetryProcess,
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

/** What starts each agent, by the driver it belongs to. */
const AGENT_PROGRAMS: Readonly<Record<string, string>> = {
  claude: "claude",
  codex: "codex",
  "cursor-agent": "cursor",
  grok: "grok",
  opencode: "opencode",
  agy: "antigravity",
  agy_acp_server: "antigravity",
  "kiro-cli": "kiro",
  pi: "pi",
  fx: "fx",
};
const SHELLS = new Set(["bash", "elvish", "fish", "nu", "powershell", "pwsh", "xonsh", "zsh"]);

const programOf = (path: string) =>
  (path.split(/[\\/]/).at(-1) ?? path)
    .replace(/^-/, "")
    .replace(/\.(?:exe|cmd|js|mjs|cjs)$/i, "")
    .toLowerCase();

/** The process itself and what an interpreter runs: `node /usr/bin/codex app-server` is Codex. */
function programsOf(process: ResourceTelemetryProcess): ReadonlyArray<string> {
  return [process.name, ...process.command.split(/\s+/).slice(0, 2)].map(programOf);
}

interface Root {
  readonly process: ResourceTelemetryProcess;
  readonly kind: "agent" | "terminal";
  readonly agent: string | null;
}

/**
 * What a process was started for. A server that knows its agents marks them. An older one marks
 * nothing, so there the first process below the server that is a shell or an agent's program
 * decides, and an agent run inside a terminal stays part of that terminal.
 */
function rootOf(
  process: ResourceTelemetryProcess,
  byPid: ReadonlyMap<number, ResourceTelemetryProcess>,
  namesAgents: boolean,
): Root | null {
  const line: ResourceTelemetryProcess[] = [];
  let current: ResourceTelemetryProcess | undefined = process;
  while (current !== undefined && current.category !== "server" && !line.includes(current)) {
    if (current.agent !== undefined) {
      return { process: current, kind: "agent", agent: current.agent.agent };
    }
    if (current.category === "provider-root") {
      return { process: current, kind: "agent", agent: programOf(current.name) };
    }
    if (current.category === "terminal-root") {
      return { process: current, kind: "terminal", agent: null };
    }
    line.unshift(current);
    current = byPid.get(current.ppid);
  }
  for (const candidate of line) {
    if (candidate.category !== "server-child") continue;
    const programs = programsOf(candidate);
    if (SHELLS.has(programs[0]!)) return { process: candidate, kind: "terminal", agent: null };
    const agent = programs.map((name) => AGENT_PROGRAMS[name]).find((name) => name !== undefined);
    if (agent !== undefined && !namesAgents) return { process: candidate, kind: "agent", agent };
  }
  return null;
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
  const namesAgents = processes.some((process) => process.agent !== undefined);
  const groups = new Map<string, { root: Root | null; processes: ResourceTelemetryProcess[] }>();
  for (const process of processes) {
    const root = rootOf(process, byPid, namesAgents);
    const threadId = root?.process.agent?.threadId ?? null;
    const key =
      root === null
        ? APP_KEY
        : threadId !== null
          ? `thread:${threadId}`
          : root.kind === "agent"
            ? `agent:${root.agent}`
            : `${root.process.identity.pid}:${root.process.identity.startTimeMs}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { root, processes: [process] });
    else group.processes.push(process);
  }
  return [...groups].map(([key, { root, processes: members }]) => ({
    key,
    kind: root?.kind ?? "app",
    threadId: root?.process.agent?.threadId ?? null,
    agent: root?.agent ?? null,
    processes: members.toSorted((left, right) =>
      left === root?.process
        ? -1
        : right === root?.process
          ? 1
          : right.residentBytes - left.residentBytes,
    ),
    startedAt: Math.min(...members.map((process) => process.identity.startTimeMs)),
    memoryBytes: members.reduce((sum, process) => sum + process.residentBytes, 0),
    cpuCores: members.reduce((sum, process) => sum + process.cpuPercent, 0) / 100,
  }));
}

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
  const ours = usageSum(workloads);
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
  /** Shares of the whole computer, 0 to 1. */
  readonly cpu: number;
  readonly memory: number;
}

export function historyPoints(
  buckets: ReadonlyArray<ResourceTelemetryHistoryBucket>,
  total: Usage,
): ReadonlyArray<HistoryPoint> {
  return buckets.map((bucket) => ({
    at: DateTime.toEpochMillis(bucket.endedAt),
    cpu: shareOf(bucket.avgCpuPercent / 100, total.cpuCores),
    memory: shareOf(bucket.maxRssBytes, total.memoryBytes),
  }));
}

export const shareOf = (value: number, whole: number) =>
  whole > 0 ? Math.min(1, Math.max(0, value / whole)) : 0;

/** Rows past the limit fold into one, which carries what they use together. */
export function foldRows<T extends { readonly workload: Workload }>(
  rows: ReadonlyArray<T>,
  limit: number,
): { readonly shown: ReadonlyArray<T>; readonly folded: ReadonlyArray<T> } {
  const work = rows.filter((row) => row.workload.kind !== "app");
  if (work.length <= limit) return { shown: work, folded: [] };
  return { shown: work.slice(0, limit - 1), folded: work.slice(limit - 1) };
}

export function usageSum(parts: ReadonlyArray<Usage>): Usage {
  return {
    memoryBytes: parts.reduce((sum, part) => sum + part.memoryBytes, 0),
    cpuCores: parts.reduce((sum, part) => sum + part.cpuCores, 0),
  };
}

/** Where each bar starts: at the end of the one above, so the list adds up to the computer. */
export function barStarts(shares: ReadonlyArray<number>): ReadonlyArray<number> {
  let end = 0;
  return shares.map((share) => {
    const start = Math.min(1, end);
    end += share;
    return start;
  });
}

const LOAD_STOPS = [0, 0.56, 0.74, 0.88, 1] as const;

/** The load scale's color at a share of the computer, from `--s0` (room) to `--s4` (full). */
export function loadColor(share: number): string {
  const at = Math.min(1, Math.max(0, share));
  const step = Math.max(
    1,
    LOAD_STOPS.findIndex((stop) => at <= stop),
  );
  const from = LOAD_STOPS[step - 1]!;
  const mix = Math.round(((at - from) / (LOAD_STOPS[step]! - from)) * 100);
  return `color-mix(in oklab, var(--s${step}) ${mix}%, var(--s${step - 1}))`;
}

export const LOAD_SCALE = `linear-gradient(90deg in oklab, ${LOAD_STOPS.map(
  (stop, index) => `var(--s${index}) ${stop * 100}%`,
).join(", ")})`;

/** memory, disk, cpu and io need the person now; busy and filling only say how it is. */
export type ComputerCondition = HostPressureKind | "busy" | "filling" | "easy" | "calm";

const EASY_CPU_SHARE = 0.25;

/** The computer in a word, from what it says about its own pressure and never from a percent. */
export function computerCondition(
  pressure: HostPressure,
  cpuShare: number | null,
): ComputerCondition {
  const warning = hostPressureWarningKinds(pressure)[0];
  if (warning !== undefined) return warning;
  if (pressure.cpu !== "none" || pressure.io !== "none") return "busy";
  if (pressure.memory !== "none" || pressure.disk !== "none") return "filling";
  return cpuShare !== null && cpuShare < EASY_CPU_SHARE ? "easy" : "calm";
}

/** Only what needs the person now is tinted; the rest is a word. */
export const warnsAbout = (pressure: HostPressure | null, kind: HostPressureKind) =>
  pressure !== null && hostPressureWarningKinds(pressure).includes(kind);

/** The row of the agent the computer blames for being short of memory or processor. */
export function heaviestRow<T extends { readonly workload: Workload }>(
  pressure: HostPressure | null,
  rows: ReadonlyArray<T>,
): { readonly metric: UsageMetric; readonly row: T } | null {
  if (!warnsAbout(pressure, "memory") && !warnsAbout(pressure, "cpu")) return null;
  const heaviest = pressure?.heaviestAgents[0];
  if (pressure === null || heaviest === undefined) return null;
  const row =
    rows.find(({ workload }) => workload.key === `thread:${heaviest.threadId}`) ??
    rows.find(({ workload }) => workload.threadId === null && workload.agent === heaviest.agent);
  return row === undefined ? null : { metric: hostPressureRanking(pressure), row };
}

export type Heat = Exclude<HostPowerSnapshot["thermalState"], "unknown">;

/** Null when the computer does not know, or last knew a while ago. */
export const heatOf = (power: HostPowerSnapshot | null): Heat | null =>
  power === null || power.stale || power.thermalState === "unknown" ? null : power.thermalState;
