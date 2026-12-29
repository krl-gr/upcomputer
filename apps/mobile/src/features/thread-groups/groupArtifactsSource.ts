import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  type createArtifactListsSource,
  DEFAULT_ARTIFACT_FILTERS,
  matchingArtifacts,
  type ScopedArtifactList,
  withChatArtifacts,
} from "@t3tools/tasks-client/artifacts/artifactLists";
import { ARTIFACT_LIST_LIMIT } from "@t3tools/tasks-contracts/v1";

import { groupHubArtifacts } from "./groupHubData";

export interface GroupArtifactList extends ScopedArtifactList {
  /** A thread's reply is as long as the server allows, so its older artifacts may be missing. */
  readonly truncated: boolean;
}

const pending = { value: undefined, failed: false };
const unsupported = { value: null, failed: false };

/**
 * The members' computers that are connected or whose threads already loaded: one that goes away for
 * a moment keeps the artifacts it showed.
 */
export function readableGroupMachines(
  store: Pick<Parameters<typeof createArtifactListsSource>[0]["store"], "activeChats">,
  members: ReadonlyMap<EnvironmentId, ReadonlySet<ThreadId>>,
  connected: ReadonlyArray<EnvironmentId>,
): ReadonlyArray<EnvironmentId> {
  return [...members].flatMap(([environmentId, threadIds]) =>
    connected.includes(environmentId) ||
    [...threadIds].some(
      (threadId) => store.activeChats.read({ environmentId, threadId }).value !== undefined,
    )
      ? [environmentId]
      : [],
  );
}

export function createGroupArtifactsSource(
  options: Parameters<typeof createArtifactListsSource>[0],
  members: ReadonlyMap<EnvironmentId, ReadonlySet<ThreadId>>,
) {
  const { store, readAccess, subscribeAccess } = options;
  const chats = [...members].flatMap(([environmentId, threadIds]) =>
    [...threadIds].map((threadId) => ({ environmentId, threadId })),
  );
  let sources: ReadonlyArray<unknown> = [];
  let merged: GroupArtifactList | undefined;
  return {
    subscribe: (listener: () => void) => {
      const stops = new Map<(typeof chats)[number], () => void>();
      const follow = () => {
        for (const chat of chats) {
          const stop = stops.get(chat);
          if (readAccess(chat.environmentId).canReadTasks) {
            if (!stop) stops.set(chat, store.activeChats.subscribe(chat, listener));
          } else if (stop) {
            stop();
            stops.delete(chat);
          }
        }
        listener();
      };
      const stopAccess = subscribeAccess(follow);
      follow();
      return () => {
        stopAccess();
        for (const stop of stops.values()) stop();
      };
    },
    read: (): GroupArtifactList => {
      const next = chats.map((chat) => {
        const access = readAccess(chat.environmentId);
        if (access.canReadTasks) return store.activeChats.read(chat);
        return access.availability === "unavailable" ? unsupported : pending;
      });
      if (merged && next.every((source, index) => source === sources[index])) return merged;
      sources = next;
      const whole = next.reduce<ScopedArtifactList>(
        (list, own, index) =>
          own.value === null
            ? list
            : withChatArtifacts(list, chats[index]!, { value: own.value, failed: own.failed }),
        {
          artifacts: [],
          loaded: true,
          failed: false,
          unsupported: next.length > 0 && next.every(({ value }) => value === null),
        },
      );
      merged = {
        ...whole,
        truncated: next.some(({ value }) => (value?.length ?? 0) >= ARTIFACT_LIST_LIMIT),
        // A server that predates the thread filter answers with every thread's artifacts.
        artifacts: matchingArtifacts(
          groupHubArtifacts(whole.artifacts, members),
          DEFAULT_ARTIFACT_FILTERS,
          "",
          null,
        ),
      };
      return merged;
    },
    retry: () => {
      for (const chat of chats)
        if (readAccess(chat.environmentId).canReadTasks && store.activeChats.read(chat).failed)
          store.activeChats.retry(chat);
    },
  };
}
