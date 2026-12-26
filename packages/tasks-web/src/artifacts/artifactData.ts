import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { createShownVersions } from "@t3tools/tasks-client/artifacts/artifactKeys";
import {
  createArtifactListsSource,
  type ScopedArtifact,
  type ScopedArtifactList,
} from "@t3tools/tasks-client/artifacts/artifactLists";
import {
  type ArtifactChat,
  type ArtifactVersionKey,
  createArtifactStore,
} from "@t3tools/tasks-client/artifacts/artifactStore";
import { getMessages, msg } from "gt-react";

import { toastManager } from "../../../../apps/web/src/components/ui/toast.tsx";
import {
  readTasksWebAccess,
  readTasksWebClient,
  subscribeTasksWebAccess,
} from "../environmentApi.ts";
import { artifactKey, type ArtifactRef, artifactTabTitles } from "./artifactTabs.ts";

export type { ScopedArtifact };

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

export function useArtifacts(environmentIds: ReadonlyArray<EnvironmentId>): ScopedArtifactList {
  const key = environmentIds.join("\n");
  const source = useMemo(
    () =>
      createArtifactListsSource(
        {
          store: artifactStore,
          readAccess: readTasksWebAccess,
          subscribeAccess: subscribeTasksWebAccess,
        },
        key === "" ? [] : (key.split("\n") as EnvironmentId[]),
      ),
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

/** What the server has for a chat; undefined while nothing asks or it cannot be asked. */
export function useChatArtifacts(chat: ArtifactChat | null) {
  const list = useArtifacts(chat === null ? [] : [chat.environmentId]);
  return useKeyedLoad(artifactStore.chats, list.loaded && !list.unsupported ? chat : null);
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

const shownVersions = createShownVersions();
export const showVersion = shownVersions.show;

export function useShownVersion(ref: ArtifactRef): number | null {
  const read = () => shownVersions.read(ref);
  return useSyncExternalStore(shownVersions.subscribe, read, read);
}
