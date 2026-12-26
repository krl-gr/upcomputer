import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { AuthDiagnosticsReadScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  CALM_HOST_PRESSURE,
  type HostPressure,
  type HostResourcesSnapshot,
  type ResourceTelemetryHistoryBucket,
  type ResourceTelemetrySnapshot,
} from "@t3tools/contracts/resourceTelemetry";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useState, useSyncExternalStore } from "react";

import {
  readDocumentVisible,
  subscribeDocumentVisibility,
} from "../components/chat/ThreadDetailsMachineLoad";
import { useResourceTelemetry, useResourceTelemetryHistory } from "../lib/resourceTelemetryState";
import { useProjects, useQuietThreadShells } from "../state/entities";
import { environmentHostPressureAtom } from "../state/presentation";
import { serverEnvironment } from "../state/server";
import { useEnvironmentScope } from "../state/session";
import type { SidebarComputer } from "../sidebarComputers/useSidebarComputers";
import { computerReach, groupWorkloads, type Workload } from "./computerPage.logic";

const HISTORY = { windowMs: 15 * 60_000, bucketMs: 30_000 };

const NO_HOST_RESOURCES_ATOM = Atom.make(AsyncResult.initial<HostResourcesSnapshot, never>()).pipe(
  Atom.withLabel("computer-page:host-resources:idle"),
);

/** Reads while the page shows and its window is visible, so a hidden page costs the computer nothing. */
function useLive(connected: boolean): boolean {
  const visible = useSyncExternalStore(
    subscribeDocumentVisibility,
    readDocumentVisible,
    () => true,
  );
  return connected && visible;
}

export interface WorkloadRow {
  readonly workload: Workload;
  readonly thread: EnvironmentThreadShell | null;
  readonly projectTitle: string | null;
  readonly provider: ServerProvider | null;
  /** The chats a shared agent works for right now. */
  readonly sharedBy: ReadonlyArray<EnvironmentThreadShell>;
}

export interface ComputerActivity {
  readonly host: HostResourcesSnapshot | null;
  /** The computer could not say how loaded it is, so nothing waits for a reading. */
  readonly hostFailed: boolean;
  readonly telemetry: ResourceTelemetrySnapshot | null;
  readonly history: ReadonlyArray<ResourceTelemetryHistoryBucket>;
  /** Null when the computer is away or too old to say. */
  readonly pressure: HostPressure | null;
  readonly rows: ReadonlyArray<WorkloadRow>;
  readonly providers: ReadonlyArray<ServerProvider>;
  /**
   * False when this device may not read what runs there, or the computer cannot measure it: the
   * page then lists the chats at work without their usage.
   */
  readonly measured: boolean;
}

const isWorking = (thread: EnvironmentThreadShell) =>
  thread.runtime !== null &&
  ["preparing", "queued", "starting", "running", "waiting"].includes(thread.runtime.status);

export function useWorkingThreads(
  environmentId: EnvironmentId,
): ReadonlyArray<EnvironmentThreadShell> {
  return useQuietThreadShells().filter(
    (thread) => thread.environmentId === environmentId && isWorking(thread),
  );
}

/** What launched it (`claude`) names the driver (`claudeAgent`) of one of the computer's providers. */
function providerOf(
  agent: string | null,
  thread: EnvironmentThreadShell | null,
  providers: ReadonlyArray<ServerProvider>,
): ServerProvider | null {
  return (
    (thread === null
      ? undefined
      : providers.find((provider) => provider.instanceId === thread.providerInstanceId)) ??
    (agent === null
      ? undefined
      : providers.find((provider) => provider.driver.toLowerCase().startsWith(agent))) ??
    null
  );
}

export function useComputerActivity(computer: SidebarComputer): ComputerActivity {
  const { environmentId } = computer;
  const connected = computerReach(computer.presentation.connection) === "live";
  const live = useLive(connected);
  const liveId = live ? environmentId : null;
  const canReadProcesses = useEnvironmentScope(environmentId, AuthDiagnosticsReadScope);
  const hostResult = useAtomValue(
    live
      ? serverEnvironment.liveHostResources({ environmentId, input: {} })
      : NO_HOST_RESOURCES_ATOM,
  );
  const telemetry = useResourceTelemetry(liveId).data;
  const history = useResourceTelemetryHistory(HISTORY, liveId).data;
  // A calm computer leaves its pressure out, as does one too old to watch it.
  const reportedPressure = useAtomValue(environmentHostPressureAtom, (all) =>
    all.get(environmentId),
  );
  const watchesPressure =
    computer.presentation.serverConfig?.environment.capabilities.hostPressure === true;
  const pressure = reportedPressure ?? (watchesPressure ? CALM_HOST_PRESSURE : null);
  const providers = useAtomValue(serverEnvironment.providersValueAtom(environmentId)) ?? [];
  const threads = useQuietThreadShells().filter((thread) => thread.environmentId === environmentId);
  const projects = useProjects();
  // A hidden window keeps its last readings instead of flashing empty when it shows again.
  const hostSample = hostResult._tag === "Success" ? hostResult.value : null;
  const [shown, setShown] = useState({ environmentId, host: hostSample, telemetry });
  if (
    shown.environmentId !== environmentId ||
    (hostSample !== null && hostSample !== shown.host) ||
    (telemetry !== null && telemetry !== shown.telemetry)
  ) {
    const same = shown.environmentId === environmentId;
    setShown({
      environmentId,
      host: hostSample ?? (same ? shown.host : null),
      telemetry: telemetry ?? (same ? shown.telemetry : null),
    });
  }

  const hostFailed = hostResult._tag === "Failure" && shown.host === null;
  const threadById = new Map(threads.map((thread) => [thread.id, thread]));
  const projectTitles = new Map(
    projects
      .filter((project) => project.environmentId === environmentId)
      .map((project) => [project.id, project.isScratch === true ? null : project.title]),
  );
  const rows = groupWorkloads(connected ? (shown.telemetry?.processes ?? []) : []).map(
    (workload): WorkloadRow => {
      const thread =
        workload.threadId === null ? null : (threadById.get(workload.threadId) ?? null);
      const provider = providerOf(workload.agent, thread, providers);
      // Every account of a provider runs the same program, so its processes share the row.
      const accounts = new Set(
        providers
          .filter((candidate) => candidate.driver === provider?.driver)
          .map((candidate) => candidate.instanceId),
      );
      return {
        workload,
        thread,
        provider,
        projectTitle: thread === null ? null : (projectTitles.get(thread.projectId) ?? null),
        sharedBy:
          workload.kind === "agent" && workload.threadId === null
            ? threads.filter(
                (candidate) => accounts.has(candidate.providerInstanceId) && isWorking(candidate),
              )
            : [],
      };
    },
  );
  return {
    host: connected ? shown.host : null,
    telemetry: connected ? shown.telemetry : null,
    history: history?.buckets ?? [],
    pressure: connected ? pressure : null,
    rows,
    providers,
    hostFailed,
    measured:
      canReadProcesses &&
      !hostFailed &&
      !(
        shown.telemetry !== null &&
        shown.telemetry.processes.length === 0 &&
        ["unavailable", "stopped"].includes(shown.telemetry.health.native.status)
      ),
  };
}
