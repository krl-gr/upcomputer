import type { ArtifactRef } from "@t3tools/tasks-client/artifacts/artifactKeys";
import type {
  ArtifactChat,
  createArtifactStore,
} from "@t3tools/tasks-client/artifacts/artifactStore";
import type { NetworkState } from "expo-network";

import { isUnmeteredNetwork } from "../../connection/network-state";
import { SerializedAsyncQueue } from "../../lib/serialized-async-queue";

/**
 * Brings what a chat is likely to open next into the cache: its newest artifact, then the ones in
 * its tabs. Only over Wi-Fi or a cable, and one artifact at a time, whatever chats ask.
 */
export function createArtifactPrefetch(options: {
  readonly store: Pick<ReturnType<typeof createArtifactStore>, "prefetchNewest" | "prefetchLatest">;
  readonly network: {
    readonly readNetworkState: () => Promise<NetworkState>;
    readonly subscribeState: (listener: (state: NetworkState) => void) => () => void;
  };
}) {
  const { store, network } = options;
  const queue = new SerializedAsyncQueue();

  const run = async (chat: ArtifactChat, tabs: ReadonlyArray<ArtifactRef>, signal: AbortSignal) => {
    const steps = [
      () => store.prefetchNewest(chat, signal),
      ...tabs.map((tab) => () => store.prefetchLatest(tab, signal)),
    ];
    for (const step of steps) {
      if (signal.aborted) return;
      // One that fails is loaded when it is opened, which also says what is wrong.
      await step().catch(() => undefined);
    }
  };

  /** Runs until it is done or stopped; the network turning cellular stops it until it is back. */
  return (chat: ArtifactChat, tabs: ReadonlyArray<ArtifactRef>) => {
    let stopped = false;
    let current: AbortController | undefined;
    const follow = (state: NetworkState) => {
      if (stopped) return;
      if (!isUnmeteredNetwork(state)) {
        current?.abort();
        current = undefined;
      } else if (current === undefined) {
        current = new AbortController();
        const { signal } = current;
        void queue.run(() => run(chat, tabs, signal));
      }
    };
    const unsubscribe = network.subscribeState(follow);
    void network.readNetworkState().then(follow, () => undefined);
    return () => {
      stopped = true;
      unsubscribe();
      current?.abort();
    };
  };
}
