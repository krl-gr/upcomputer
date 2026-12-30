import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useBotChatName } from "@t3tools/tasks-web/feature";
import { useGT, useMessages } from "gt-react";

import { threadHasStarted } from "../lib/chatThreadActions";
import type { Thread } from "../types";
import { composerIdlePlaceholder } from "./composerFooterSurface";

/** The idle prompt's text. A chat without messages has nothing to follow up on: it asks for the first one. */
export function useComposerIdlePlaceholder(
  thread: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId },
  activeThread: Thread | undefined,
  isExistingThread: boolean,
): string {
  const gt = useGT();
  const m = useMessages();
  const empty = isExistingThread && activeThread !== undefined && !threadHasStarted(activeThread);
  const botName = useBotChatName(empty ? thread : null);
  return botName !== null
    ? gt`Send ${{ name: botName }} a message to start.`
    : m(composerIdlePlaceholder(isExistingThread && !empty));
}
