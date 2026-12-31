import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { CommandId, MessageId } from "@t3tools/contracts/baseSchemas";
import { artifactChat, type ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";

import { uuidv4 } from "../../lib/uuid";
import { readThreadShell } from "../../state/entities";
import { readEnvironmentScopeDenied } from "../../state/session";
import { enqueueThreadOutboxMessage } from "../../state/thread-outbox";

/**
 * Sends the person's message from an artifact's page to its chat, which starts a turn there. It
 * goes through the outbox, so one sent offline leaves when the phone is back.
 */
export async function sendToChat(
  artifact: ScopedArtifact,
  chatKey: string | null,
  text: string,
): Promise<void> {
  const beside = chatKey === null ? null : parseScopedThreadKey(chatKey);
  const chat = artifactChat(artifact, beside, readThreadShell);
  if (chat === null) throw new Error("There is no chat to send this to.");
  // The outbox would hold it without a word.
  if (readEnvironmentScopeDenied(chat.environmentId, AuthOrchestrationOperateScope))
    throw new Error("This device may not send messages to that chat.");
  await enqueueThreadOutboxMessage({
    environmentId: chat.environmentId,
    threadId: chat.id,
    messageId: MessageId.make(uuidv4()),
    commandId: CommandId.make(uuidv4()),
    text,
    attachments: [],
    dispatchMode: "queue",
    createdAt: new Date().toISOString(),
  });
}
