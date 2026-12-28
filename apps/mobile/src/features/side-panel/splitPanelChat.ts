import { createContext, use, useSyncExternalStore } from "react";

import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import type { DraggedItem } from "../bots/chat/draggedItem";
import type { BotChatComposerPlace } from "../bots/chat/useBotChatTabDrag";

/** Around a chat shown without a side panel of its own: a preview beside another chat or maximized. */
export const ChatPreviewContext = createContext(false);

/** What a chat in split view tells the side panel in the column next to it. */
export interface SplitPanelChat {
  readonly composer: BotChatComposerPlace;
  /** The composer's own bottom inset, which the panel's tabs line up with. */
  readonly bottomInset: number;
  /** Adds a dropped task or artifact to the message; absent while the composer takes no quotes. */
  readonly onAddItem: ((item: DraggedItem) => void) | undefined;
  readonly leaveComposer: () => void;
}

const chats = new Map<string, SplitPanelChat>();
// How each chat's route shows its panel's column, for a task or artifact opened from the chat.
const reveals = new Map<string, () => void>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Returns the clean-up. A chat's next screen may have published before the last one goes. */
export function publishSplitPanelChat(threadKey: string, chat: SplitPanelChat) {
  chats.set(threadKey, chat);
  for (const listener of listeners) listener();
  return () => {
    if (chats.get(threadKey) !== chat) return;
    chats.delete(threadKey);
    for (const listener of listeners) listener();
  };
}

export function readSplitPanelChat(threadKey: string) {
  return chats.get(threadKey) ?? null;
}

export function useSplitPanelChat(threadKey: string) {
  const read = () => readSplitPanelChat(threadKey);
  return useSyncExternalStore(subscribe, read, read);
}

export function publishSplitPanelReveal(threadKey: string, reveal: () => void) {
  reveals.set(threadKey, reveal);
  return () => {
    if (reveals.get(threadKey) === reveal) reveals.delete(threadKey);
  };
}

/** Finds what shows the panel's column beside a chat; undefined where the chat has none. */
export function useFindSplitPanel() {
  const inPanel = use(BotChatPanelContext) !== null;
  // The previewed chat may also be on a page under this one, whose column nobody would see.
  const preview = use(ChatPreviewContext);
  return (threadKey: string) => (inPanel || preview ? undefined : reveals.get(threadKey));
}
