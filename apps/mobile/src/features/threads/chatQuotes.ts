import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

/** A mounted chat whose composer takes quotes from a page beside it or over it. */
export interface ChatQuotes {
  /** Adds the quote to the message; false when it does not fit. */
  readonly add: (citation: AssistantCitation) => boolean;
  readonly focus: () => void;
}

// By chat; null while its composer is locked.
const chats = new Map<string, ChatQuotes | null>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(threadKey: string, quotes: ChatQuotes | null) {
  chats.set(threadKey, quotes);
  for (const listener of listeners) listener();
  return () => {
    if (chats.get(threadKey) !== quotes) return;
    chats.delete(threadKey);
    for (const listener of listeners) listener();
  };
}

/** Offers a chat's composer to quotes from outside the chat; null while it takes none. */
export function usePublishChatQuotes(threadKey: string, quotes: ChatQuotes | null) {
  const add = useEffectEvent((citation: AssistantCitation) => quotes?.add(citation) ?? false);
  const focus = useEffectEvent(() => quotes?.focus());
  const takesQuotes = quotes !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- offers this chat's composer to a task's page, which is beside the chat or over it
  useEffect(
    () =>
      publish(
        threadKey,
        takesQuotes ? { add: (citation) => add(citation), focus: () => focus() } : null,
      ),
    [threadKey, takesQuotes],
  );
}

/** The chat's composer; null while it is locked, undefined when the chat is not mounted. */
export function useChatQuotes(threadKey: string | null) {
  const read = () => (threadKey === null ? undefined : chats.get(threadKey));
  return useSyncExternalStore(subscribe, read, read);
}
