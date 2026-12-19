import { useSyncExternalStore } from "react";

import type { ComposerBannerStackItem } from "../components/chat/ComposerBannerStack";

/*
 * Notices a product feature shows over one chat's composer, such as "This bot is archived".
 * The feature shows them from a component it already mounts for the open chat (its chat header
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

/** Shows the notices over the chat's composer until the returned function takes them away. */
export function showThreadComposerNotices(
  threadKey: string,
  items: ReadonlyArray<ComposerBannerStackItem>,
): () => void {
  publish(threadKey, items);
  return () => publish(threadKey, NO_NOTICES);
}

/** The chat's product notices, then core's own banner, if any. */
export function useThreadComposerNotices(
  threadKey: string | null,
  coreItem: ComposerBannerStackItem | null,
): ReadonlyArray<ComposerBannerStackItem> {
  const product = useSyncExternalStore(
    subscribe,
    () => (threadKey === null ? NO_NOTICES : (notices.get(threadKey) ?? NO_NOTICES)),
    () => NO_NOTICES,
  );
  return coreItem === null ? product : [...product, coreItem];
}
