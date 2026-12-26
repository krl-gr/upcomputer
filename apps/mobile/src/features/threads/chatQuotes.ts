import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import { useIsFocused, useNavigation } from "@react-navigation/native";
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

/** The draft whose composer takes the cursor once its screen is on top. */
let awaitingFocus: string | null = null;
/** For a chat already on top, which slides nowhere and so sends no event. */
const SHOWN_MS = 500;
/** Past the end of the slide, or iOS brings the keyboard in from the side, as part of it. */
const SETTLED_MS = 80;

/** Puts the cursor in this draft's composer once its chat is shown, after a quote from another screen. */
export function focusComposerWhenShown(draftKey: string) {
  awaitingFocus = draftKey;
}

export function useFocusComposerWhenShown(draftKey: string | null, focus: () => void) {
  const navigation = useNavigation();
  const shown = useIsFocused();
  const take = useEffectEvent(() => {
    if (awaitingFocus !== draftKey) return;
    awaitingFocus = null;
    focus();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the keyboard once the screen has slid in; a field in a moving screen does not take it
  useEffect(() => {
    if (!shown || draftKey === null || awaitingFocus !== draftKey) return;
    let timer = setTimeout(() => take(), SHOWN_MS);
    const stopStart = navigation.addListener("transitionStart" as never, () => clearTimeout(timer));
    const stopEnd = navigation.addListener("transitionEnd" as never, () => {
      clearTimeout(timer);
      timer = setTimeout(() => take(), SETTLED_MS);
    });
    return () => {
      clearTimeout(timer);
      stopStart();
      stopEnd();
    };
  }, [shown, draftKey, navigation]);
}
