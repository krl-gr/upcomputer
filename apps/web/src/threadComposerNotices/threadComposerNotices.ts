import { useEffect, useSyncExternalStore } from "react";

import type { ComposerBannerStackItem } from "../components/chat/ComposerBannerStack";

/*
 * Notices a product feature shows over one chat's composer, such as "This bot is archived".
 * The feature publishes from a component it already mounts for the open chat (its chat header
 * accessory); `ChatView` reads them into the composer's banner stack.
 */

const NO_NOTICES: ReadonlyArray<ComposerBannerStackItem> = [];
const notices = new Map<string, ReadonlyArray<ComposerBannerStackItem>>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(threadKey: string, items: ReadonlyArray<ComposerBannerStackItem>) {
  if (items.length > 0) notices.set(threadKey, items);
  else notices.delete(threadKey);
  for (const listener of listeners) listener();
}

/**
 * While mounted, shows the notice over the chat's composer; null shows none. `revision` names
 * what the notice says, so a re-render with the same text publishes nothing.
 */
export function useThreadComposerNotice(
  threadKey: string | null,
  notice: ComposerBannerStackItem | null,
  revision: string,
): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the notice in the module store the chat's composer reads
  useEffect(() => {
    if (threadKey === null || notice === null) return;
    publish(threadKey, [notice]);
    return () => publish(threadKey, NO_NOTICES);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the revision stands for the notice's content
  }, [threadKey, revision, notice === null]);
}

export function useThreadComposerNotices(
  threadKey: string | null,
): ReadonlyArray<ComposerBannerStackItem> {
  return useSyncExternalStore(
    subscribe,
    () => (threadKey === null ? NO_NOTICES : (notices.get(threadKey) ?? NO_NOTICES)),
    () => NO_NOTICES,
  );
}
