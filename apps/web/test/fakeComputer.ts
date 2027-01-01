// What a computer reports to its page: load and processes, for tests that
// answer those reads of test/fakeEnvironment.ts.
import { EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  HostResourcesSnapshot,
  ResourceTelemetryAggregate,
  ResourceTelemetryHealth,
  ResourceTelemetryHistory,
  ResourceTelemetryProcess,
  ResourceTelemetrySnapshot,
} from "@t3tools/contracts/resourceTelemetry";
import {
  BearerConnectionCredential,
  BearerConnectionProfile,
  BearerConnectionRegistration,
  BearerConnectionTarget,
} from "@t3tools/client-runtime/connection";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { environmentCatalog } from "~/connection/catalog";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { answerRpc, offlineComputers } from "./fakeEnvironment";

const MB = 1024 ** 2;
const GB = 1024 ** 3;
const AT = DateTime.makeUnsafe("2026-03-17T19:12:28.000Z");
const SERVER_PID = 100;

export interface FakeProcess {
  readonly pid: number;
  readonly name: string;
  readonly parent?: number;
  readonly command?: string;
  /** A share of one core, in percent. */
  readonly cpu?: number;
  readonly memoryMb?: number;
  /** Absent from an older server, which does not say whose a process is. */
  readonly agent?: { readonly agent: string; readonly threadId: ThreadId | null };
}

const source = {
  status: "healthy",
  lastSampleAt: Option.some(AT),
  lastError: Option.none(),
} as const;
const health: ResourceTelemetryHealth = {
  native: source,
  desktop: source,
  sidecarVersion: Option.none(),
  sidecarPid: Option.none(),
  restartCount: 0,
  collectionDurationMicros: 0,
  scannedProcessCount: 0,
  retainedProcessCount: 0,
  inaccessibleProcessCount: 0,
};

const aggregate = (io = 0): ResourceTelemetryAggregate => ({
  processCount: 0,
  currentCpuPercent: 0,
  cpuTimeMs: 0,
  currentRssBytes: 0,
  peakRssBytes: 0,
  ioReadBytes: 0,
  ioWriteBytes: 0,
  ioReadBytesPerSecond: io * 2,
  ioWriteBytesPerSecond: io,
  processStarts: 0,
  processExits: 0,
});

const processOf = (process: FakeProcess): ResourceTelemetryProcess => ({
  identity: { pid: process.pid, startTimeMs: process.pid },
  ppid: process.parent ?? SERVER_PID,
  childPids: [],
  depth: 1,
  name: process.name,
  command: process.command ?? process.name,
  status: "running",
  category: process.pid === SERVER_PID ? "server" : "server-child",
  ...(process.agent === undefined ? {} : { agent: process.agent }),
  cpuPercent: process.cpu ?? 0,
  cpuTimeMs: 0,
  residentBytes: (process.memoryMb ?? 100) * MB,
  peakResidentBytes: 0,
  virtualBytes: 0,
  ioReadBytes: 0,
  ioWriteBytes: 0,
  ioReadBytesPerSecond: 0,
  ioWriteBytesPerSecond: 0,
  ioSemantics: "storage",
  runTimeMs: 25 * 60_000,
  firstSeenAt: AT,
  lastSeenAt: AT,
});

function snapshotOf(processes: ReadonlyArray<FakeProcess>): ResourceTelemetrySnapshot {
  return {
    readAt: AT,
    sampleIntervalMs: 1_000,
    processes: [
      { pid: SERVER_PID, parent: 1, name: "node", cpu: 12, memoryMb: 1_200 },
      ...processes,
    ].map(processOf),
    groups: {
      backend: aggregate(),
      electron: aggregate(),
      monitor: aggregate(),
      allT3: aggregate(6.4 * MB),
    },
    power: {
      source: "unknown",
      idle: "false",
      idleSeconds: null,
      locked: "false",
      suspended: false,
      onBattery: "false",
      lowPowerMode: "false",
      thermalState: "unknown",
      stale: false,
      updatedAt: AT,
    },
    speedLimitPercent: Option.none(),
    attribution: { readAt: AT, entries: [] },
    health,
  };
}

const HISTORY: ResourceTelemetryHistory = {
  readAt: AT,
  windowMs: 15 * 60_000,
  bucketMs: 30_000,
  sampleIntervalMs: 1_000,
  retainedSampleCount: 0,
  topProcesses: [],
  health,
  buckets: [],
};

const HOST: HostResourcesSnapshot = {
  sampledAt: 0,
  cpuUtilization: 0.46,
  cpuCount: 16,
  availableMemoryBytes: Math.round(25.8 * GB),
  totalMemoryBytes: 64 * GB,
  diskFreeBytes: 412 * GB,
  diskTotalBytes: 994 * GB,
  disks: [
    {
      mount: "/",
      label: "Macintosh HD",
      freeBytes: 412 * GB,
      totalBytes: 994 * GB,
      isT3Storage: true,
    },
  ],
};

/** Answers the computer page's reads until disposed: 16 cores and 64 GB, a little under half used. */
export function reportComputer(processes: ReadonlyArray<FakeProcess>): Disposable & {
  /** Sends the next reading. */
  readonly report: (processes: ReadonlyArray<FakeProcess>) => void;
} {
  let latest = snapshotOf(processes);
  const subscribers = new Set<Queue.Queue<ResourceTelemetrySnapshot>>();
  const stack = new DisposableStack();
  stack.use(answerRpc(WS_METHODS.serverGetHostResources, () => Effect.succeed(HOST)));
  stack.use(
    answerRpc(WS_METHODS.subscribeResourceTelemetry, () =>
      Stream.unwrap(
        Effect.gen(function* () {
          const queue = yield* Queue.unbounded<ResourceTelemetrySnapshot>();
          yield* Queue.offer(queue, latest);
          subscribers.add(queue);
          yield* Effect.addFinalizer(() => Effect.sync(() => subscribers.delete(queue)));
          return Stream.fromQueue(queue);
        }),
      ),
    ),
  );
  stack.use(answerRpc(WS_METHODS.serverGetResourceTelemetryHistory, () => Effect.succeed(HISTORY)));
  return {
    report: (next) => {
      latest = snapshotOf(next);
      for (const queue of subscribers) Effect.runSync(Queue.offer(queue, latest));
    },
    [Symbol.dispose]: () => stack.dispose(),
  };
}

/** Saves a second computer, which never answers. Call it once the app is open. */
export async function saveOfflineComputer(label: string): Promise<AsyncDisposable> {
  const environmentId = EnvironmentId.make(`environment-${label}`);
  offlineComputers.add(environmentId);
  const saved = { environmentId, connectionId: environmentId, label };
  await runAtomCommand(
    appAtomRegistry,
    environmentCatalog.register,
    new BearerConnectionRegistration({
      target: new BearerConnectionTarget(saved),
      profile: new BearerConnectionProfile({
        ...saved,
        httpBaseUrl: "http://192.0.2.1:3773",
        wsBaseUrl: "ws://192.0.2.1:3773",
      }),
      credential: new BearerConnectionCredential({ token: "test" }),
    }),
  );
  return {
    [Symbol.asyncDispose]: async () => {
      await runAtomCommand(appAtomRegistry, environmentCatalog.remove, environmentId);
      offlineComputers.delete(environmentId);
    },
  };
}
