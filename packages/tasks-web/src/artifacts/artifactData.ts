import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { EnvironmentId } from "@t3tools/contracts";
import {
  type ArtifactList,
  type ArtifactVersionKey,
  createArtifactStore,
} from "@t3tools/tasks-client/artifacts/artifactStore";
import type { Artifact } from "@t3tools/tasks-contracts/v1";
import { getMessages, msg } from "gt-react";

import { toastManager } from "../../../../apps/web/src/components/ui/toast.tsx";
import {
  readTasksWebAccess,
  readTasksWebClient,
  subscribeTasksWebAccess,
} from "../environmentApi.ts";
import { artifactKey, type ArtifactRef, artifactTabTitles } from "./artifactTabs.ts";

export const artifactStore = createArtifactStore({
  client: readTasksWebClient,
  onLoad: (environmentId, artifacts) =>
    artifactTabTitles.refresh(
      artifacts.map(({ id, title }) => ({ key: artifactKey({ environmentId, id }), title })),
    ),
  onSaveRefused: async () => {
    const m = await getMessages();
    toastManager.add({
      type: "error",
      title: m(msg("Couldn't save what you changed in this artifact")),
    });
  },
});

/** An artifact with the environment it lives in. */
export interface ScopedArtifact extends Artifact {
  readonly environmentId: EnvironmentId;
}

export interface ScopedArtifactList extends ArtifactList {
  readonly artifacts: ReadonlyArray<ScopedArtifact>;
}

const UNSUPPORTED: ArtifactList = {
  artifacts: [],
  loaded: true,
  failed: false,
  unsupported: true,
};

/** The environments' lists as one store: each starts once its server is known to have Tasks. */
function listsSource(environmentIds: ReadonlyArray<EnvironmentId>) {
  let sources: ReadonlyArray<ArtifactList> = [];
  let merged: ScopedArtifactList | undefined;
  return {
    subscribe: (listener: () => void) => {
      const stops = new Map<EnvironmentId, () => void>();
      const start = () => {
        for (const environmentId of environmentIds)
          if (!stops.has(environmentId) && readTasksWebAccess(environmentId).canReadTasks)
            stops.set(environmentId, artifactStore.subscribeList(environmentId, listener));
        listener();
      };
      const stopAccess = subscribeTasksWebAccess(start);
      start();
      return () => {
        stopAccess();
        for (const stop of stops.values()) stop();
      };
    },
    read: (): ScopedArtifactList => {
      const next = environmentIds.map((environmentId) =>
        readTasksWebAccess(environmentId).availability === "unavailable"
          ? UNSUPPORTED
          : artifactStore.readList(environmentId),
      );
      if (merged && next.every((list, index) => list === sources[index])) return merged;
      sources = next;
      merged = {
        artifacts: next.flatMap((list, index) =>
          list.artifacts.map((artifact) => ({
            ...artifact,
            environmentId: environmentIds[index]!,
          })),
        ),
        loaded: next.every((list) => list.loaded || list.failed),
        failed: next.some((list) => list.failed),
        unsupported: next.length > 0 && next.every((list) => list.unsupported),
      };
      return merged;
    },
  };
}

export function useArtifacts(environmentIds: ReadonlyArray<EnvironmentId>): ScopedArtifactList {
  const key = environmentIds.join("\n");
  const source = useMemo(
    () => listsSource(key === "" ? [] : (key.split("\n") as EnvironmentId[])),
    [key],
  );
  return useSyncExternalStore(source.subscribe, source.read, source.read);
}

/**
 * One artifact by its id. The list may not hold it yet, or not at all past its limit, so only the
 * server's own answer makes it `missing`.
 */
export function useArtifact(ref: ArtifactRef): {
  readonly artifact: ScopedArtifact | undefined;
  readonly missing: boolean;
  readonly failed: boolean;
} {
  const { environmentId, id } = ref;
  const list = useArtifacts([environmentId]);
  const listed = list.artifacts.find((artifact) => artifact.id === id);
  const asks = listed === undefined && list.loaded && !list.unsupported;
  const single = useKeyedLoad(artifactStore.singles, asks ? { environmentId, id } : null);
  const found = single?.value?.artifact;
  const artifact = listed ?? (found ? { ...found, environmentId } : undefined);
  const missing = artifact === undefined && (list.unsupported || found === null);
  return {
    artifact,
    missing,
    failed: artifact === undefined && !missing && (list.failed || single?.failed === true),
  };
}

export function retryArtifact(ref: ArtifactRef) {
  artifactStore.retryList(ref.environmentId);
  artifactStore.singles.retry(ref);
}

const doNothing = () => {};

/** One value of a keyed store, loaded while the caller shows it; `null` loads nothing. */
function useKeyedLoad<Input extends object, Value>(
  loads: {
    readonly read: (input: Input) => Value;
    readonly subscribe: (input: Input, listener: () => void) => () => void;
  },
  input: Input | null,
): Value | undefined {
  // Compared by value: a caller builds its key while rendering.
  const signature = JSON.stringify(input);
  const key = useMemo(() => JSON.parse(signature) as Input | null, [signature]);
  const subscribe = useCallback(
    (listener: () => void) => (key === null ? doNothing : loads.subscribe(key, listener)),
    [key, loads],
  );
  const read = () => (key === null ? undefined : loads.read(key));
  return useSyncExternalStore(subscribe, read, read);
}

export const useArtifactPage = (key: ArtifactVersionKey | null) =>
  useKeyedLoad(artifactStore.pages, key);
export const useArtifactHistory = (key: ArtifactVersionKey | null) =>
  useKeyedLoad(artifactStore.histories, key);
export const useArtifactPicture = (
  key: Parameters<typeof artifactStore.thumbnails.read>[0] | null,
) => useKeyedLoad(artifactStore.thumbnails, key);

/** The last value there was, so what is on screen stays until the next one is ready. */
export function useLastValue<Value>(value: Value | undefined): Value | undefined {
  const [last, setLast] = useState(value);
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}

/** The version each open artifact shows; without an entry it follows the latest. */
const shownVersions = new Map<string, number>();
const shownListeners = new Set<() => void>();
const subscribeShown = (listener: () => void) => {
  shownListeners.add(listener);
  return () => {
    shownListeners.delete(listener);
  };
};

export function showVersion(ref: ArtifactRef, version: number | null) {
  if (version === null) shownVersions.delete(artifactKey(ref));
  else shownVersions.set(artifactKey(ref), version);
  for (const listener of shownListeners) listener();
}

export function useShownVersion(ref: ArtifactRef): number | null {
  const key = artifactKey(ref);
  const read = () => shownVersions.get(key) ?? null;
  return useSyncExternalStore(subscribeShown, read, read);
}
