import { StackActions, useNavigation } from "@react-navigation/native";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { taskQuoteTarget } from "@t3tools/tasks-client/taskQuoteTarget";
import type { Task } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { use } from "react";

import * as Dialog from "../../components/ui/Dialog";
import { useOmittedThreadTitle } from "../threads/useLiveThreadLinkLabels";
import { createNewTaskDraft, waitForComposerDraftsLoaded } from "../../state/use-composer-drafts";
import { useReturnToComposer } from "../artifacts/returnToComposer";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { focusComposerWhenShown, useChatQuotes } from "../threads/chatQuotes";
import { useOpenThread } from "../threads/thread-inspector-navigation";
import { useInsertDraftQuote } from "../threads/useInsertDraftQuote";

/**
 * Puts a quote from a task's output in the message it is for, as the desktop does, and shows that
 * composer. Undefined while the composer is locked, when a chat offers no Cite either.
 */
export function useCiteTaskOutput(input: {
  readonly environmentId: EnvironmentId;
  readonly task: Task | null;
  /** The chat the task is open beside, `environment:thread`. */
  readonly chatKey: string | null;
  /** Names a new chat's page while it loads. */
  readonly projectTitle: string | undefined;
}): ((citation: AssistantCitation) => void) | undefined {
  const { environmentId, task, chatKey, projectTitle } = input;
  const gt = useGT();
  const navigation = useNavigation();
  const inPanel = use(BotChatPanelContext) !== null;
  const returnToComposer = useReturnToComposer();
  const openThread = useOpenThread();
  const insertDraftQuote = useInsertDraftQuote();
  const rootThreadId = task?.rootThreadId ?? null;
  const rootTitle = useOmittedThreadTitle(
    rootThreadId === null ? null : { environmentId, threadId: rootThreadId },
  );
  const target = taskQuoteTarget({
    besideThreadRef: (chatKey === null ? null : parseScopedThreadKey(chatKey)) ?? undefined,
    environmentId,
    rootThreadId,
    rootThread: rootTitle === null ? null : { title: rootTitle },
  });
  const targetKey = target.kind === "new-chat" ? null : scopedThreadKey(target.threadRef);
  const chat = useChatQuotes(targetKey);
  if (task === null || chat === null) return undefined;

  const cite = async (citation: AssistantCitation) => {
    if (chat === undefined) await waitForComposerDraftsLoaded();
    if (target.kind === "new-chat") {
      const { projectId } = task;
      const draftId = createNewTaskDraft({ environmentId, projectId });
      if (!insertDraftQuote(draftId, citation)) return;
      focusComposerWhenShown(draftId);
      navigation.dispatch(
        StackActions.push("Thread", {
          draft: { environmentId, projectId, draftId, title: projectTitle },
        }),
      );
      return;
    }
    const key = scopedThreadKey(target.threadRef);
    if (!(chat ? chat.add(citation) : insertDraftQuote(key, citation, { atEnd: true }))) return;
    // The panel has the chat's composer under it; a page of its own gives way to the chat.
    if (target.kind !== "root" && inPanel) {
      chat?.focus();
      return;
    }
    focusComposerWhenShown(key);
    if (target.kind === "root") openThread(target.threadRef);
    else returnToComposer(key);
  };
  return (citation) =>
    void cite(citation).catch(() =>
      Dialog.alert(gt`Could not add quote`, gt`Drafts could not be loaded.`),
    );
}
