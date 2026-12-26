import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  T3_CODE_IMPORT_RPC_METHODS as M,
  type T3CodeImportStart,
  type T3CodeImportStatus,
  type T3CodeScan as T3CodeServerScan,
  T3CodeImportRpcGroup,
} from "@t3tools/contracts/t3CodeImport";
import { useNavigate } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { errorToastDescription } from "../components/errors/ErrorDetails";
import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { persistClientSettingsUpdate, useClientSettings } from "../hooks/useSettings";
import {
  requestExperimentalFeatureRpc,
  useExperimentalFeatureRpcPermission,
} from "../product/FeatureRpc";
import { useEnvironmentConnected } from "../state/environments";
import { buildThreadRouteParams } from "../threadRoutes";
import {
  planClientSettings,
  t3CodeScan,
  type T3CodeData,
  type T3CodeSelection,
} from "./t3CodeImport.logic";

/** The settings part of an import needs more access than its threads. */
const WITH_SETTINGS: T3CodeImportStart = {
  folder: "~/.t3",
  projectIds: [],
  settings: true,
  shortcuts: true,
  clientSettings: { applied: 0, kept: 0 },
};

/** Completes the stream it interrupts once the reader is gone. */
const aborted = (signal: AbortSignal) =>
  Effect.callback<void>((resume) => {
    if (signal.aborted) resume(Effect.void);
    else signal.addEventListener("abort", () => resume(Effect.void), { once: true });
  });

/**
 * The import from T3 Code on one environment's computer. Following it costs the server nothing;
 * T3 Code's data is read only while `reading`, when someone looks at what there is to import.
 * Null while the environment cannot import or this session may not.
 */
export function useT3CodeImport(environmentId: EnvironmentId, reading: boolean) {
  const gt = useGT();
  const navigate = useNavigate();
  const connected = useEnvironmentConnected(environmentId);
  const canImport = useExperimentalFeatureRpcPermission(environmentId, M.start);
  const canImportSettings = useExperimentalFeatureRpcPermission(
    environmentId,
    M.start,
    WITH_SETTINGS,
  );
  const clientSettings = useClientSettings();
  const [status, setStatus] = useState<T3CodeImportStatus | null>(null);
  const [scan, setScan] = useState<T3CodeServerScan | null>(null);
  // A new object asks again, also for the same folder. Null is the usual place.
  const [source, setSource] = useState<{ readonly folder: string | null }>({ folder: null });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the server's import for as long as the environment is connected
  useEffect(() => {
    if (!connected || !canImport) return;
    const reader = new AbortController();
    void requestExperimentalFeatureRpc(environmentId, T3CodeImportRpcGroup, (client) =>
      client[M.watch]({}).pipe(
        Stream.interruptWhen(aborted(reader.signal)),
        Stream.runForEach((next) => Effect.sync(() => setStatus(next))),
      ),
    ).catch(() => undefined);
    return () => reader.abort();
  }, [canImport, connected, environmentId]);

  const known = status !== null;
  const running = status?.job?.kind === "running";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the server what is in the folder, again once an import ends
  useEffect(() => {
    if (!reading || !connected || !known || running) return;
    let current = true;
    const { folder } = source;
    void requestExperimentalFeatureRpc(
      environmentId,
      T3CodeImportRpcGroup,
      (client) => client[M.scan](folder === null ? {} : { folder }),
      { method: M.scan, input: {} },
    ).then(
      (next) => {
        if (current) setScan(next);
      },
      () => {
        if (current) {
          setScan({
            kind: "blocked",
            folder: folder ?? WITH_SETTINGS.folder,
            reason: "unreadable",
          });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [connected, environmentId, known, reading, running, source]);

  if (!canImport || status === null) return null;

  const send = (method: typeof M.stop | typeof M.clear | typeof M.dismiss) =>
    void requestExperimentalFeatureRpc(
      environmentId,
      T3CodeImportRpcGroup,
      (client) => client[method]({}),
      { method, input: {} },
    ).catch(() => undefined);
  const readFolder = (folder: string | null) => {
    setScan(null);
    setSource({ folder });
  };
  const readAgain = () => readFolder(source.folder);

  return {
    job: status.job,
    offerOpen: status.offerOpen,
    /** Null while the server reads T3 Code's data. */
    scan: scan === null ? null : t3CodeScan(scan, clientSettings, canImportSettings),
    readFolder,
    readAgain,
    start: (data: T3CodeData, selection: T3CodeSelection) => {
      const plan = planClientSettings(data.clientSettings, clientSettings);
      const input: T3CodeImportStart = {
        folder: data.folder,
        projectIds: [...selection.projectIds],
        settings: selection.settings,
        shortcuts: selection.shortcuts,
        clientSettings: selection.settings
          ? { applied: plan.counts.changed - plan.counts.keptHere, kept: plan.counts.keptHere }
          : { applied: 0, kept: 0 },
      };
      setScan(null);
      void requestExperimentalFeatureRpc(
        environmentId,
        T3CodeImportRpcGroup,
        (client) => client[M.start](input),
        { method: M.start, input },
      ).then(
        () => {
          if (!selection.settings) return;
          void persistClientSettingsUpdate((current) => ({
            ...current,
            ...planClientSettings(data.clientSettings, current).patch,
          })).catch(() => undefined);
        },
        (error: unknown) => {
          readAgain();
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Could not start the import`,
              description: errorToastDescription(error),
            }),
          );
        },
      );
    },
    stop: () => send(M.stop),
    /** Forgets how the last import ended. */
    clearJob: () => send(M.clear),
    /** Hides the offer for good. */
    dismissOffer: () => send(M.dismiss),
    /** Null when no imported thread is active. */
    openLatestThread:
      status.job?.kind !== "done" || status.job.result.latestThreadId === null
        ? null
        : ((threadId) => () => {
            send(M.clear);
            void navigate({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
            });
          })(status.job.result.latestThreadId),
  };
}

export type T3CodeImport = NonNullable<ReturnType<typeof useT3CodeImport>>;
