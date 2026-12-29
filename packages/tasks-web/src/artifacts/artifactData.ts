import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { createShownVersions } from "@t3tools/tasks-client/artifacts/artifactKeys";
import {
  createArtifactListsSource,
  type ScopedArtifact,
  type ScopedArtifactList,
} from "@t3tools/tasks-client/artifacts/artifactLists";
import { createArtifactSource } from "@t3tools/tasks-client/artifacts/artifactSource";
import {
  type ArtifactChat,
  type ArtifactVersionKey,
  createArtifactStore,
} from "@t3tools/tasks-client/artifacts/artifactStore";
import { getMessages, msg } from "gt-react";

import { toastManager } from "../../../../apps/web/src/components/ui/toast.tsx";
import { appAtomRegistry } from "../../../../apps/web/src/rpc/atomRegistry.ts";
import { environmentSummaries } from "../../../../apps/web/src/state/presentation.ts";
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

const ARTIFACT_SOURCE: Parameters<typeof createArtifactSource>[0] = {
  store: artifactStore,
  readAccess: readTasksWebAccess,
  subscribeAccess: subscribeTasksWebAccess,
  readConnected: () => appAtomRegistry.get(environmentSummaries.connectedEnvironmentIdsAtom),
  subscribeConnected: (listener) =>
    appAtomRegistry.subscribe(environmentSummaries.connectedEnvironmentIdsAtom, listener),
};

/**
 * One artifact by its id, from the environment named or, when that one does not have it, from
 * another connected one.
 */
export function useArtifact({ environmentId, id }: ArtifactRef) {
  const source = useMemo(
    () => createArtifactSource(ARTIFACT_SOURCE, { environmentId, id }),
    [environmentId, id],
  );
  const found = useSyncExternalStore(source.subscribe, source.read, source.read);
  return { ...found, retry: source.retry };
}

/** What the server has for a chat; undefined while nothing asks or it cannot be asked. */
export function useChatArtifacts(chat: ArtifactChat | null) {
  const list = useArtifacts(chat === null ? [] : [chat.environmentId]);
  return useKeyedLoad(artifactStore.chats, list.loaded && !list.unsupported ? chat : null);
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

/** The command an environment's computer needs before it can make thumbnails; null when none. */
export function useArtifactPreviewSetup(environmentId: EnvironmentId) {
  const read = () => artifactStore.previewSetup.read(environmentId);
  return useSyncExternalStore(artifactStore.previewSetup.subscribe, read, read);
}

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
