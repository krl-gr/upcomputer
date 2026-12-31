import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { artifactChat, type ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";

import { newMessageId } from "../../../../../apps/web/src/lib/utils.ts";
import { readThreadShell } from "../../../../../apps/web/src/state/entities.ts";
import { threadEnvironment } from "../../../../../apps/web/src/state/threads.ts";
import { useOrchestrationCommand } from "../../../../../apps/web/src/state/use-orchestration-command.ts";

/** Sends the person's message from an artifact's page to its chat, which starts a turn there. */
export function useSendToChat(artifact: ScopedArtifact, beside: ScopedThreadRef | undefined) {
  // The page is told when it fails, and offers the text another way.
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  return async (text: string): Promise<void> => {
    const chat = artifactChat(artifact, beside ?? null, readThreadShell);
    if (chat === null) throw new Error("There is no chat to send this to.");
    const result = await startTurn({
      environmentId: chat.environmentId,
      input: {
        threadId: chat.id,
        message: { messageId: newMessageId(), role: "user", text, attachments: [] },
        runtimeMode: chat.runtimeMode,
        interactionMode: chat.interactionMode,
        dispatchMode: "queue",
      },
    });
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  };
}
