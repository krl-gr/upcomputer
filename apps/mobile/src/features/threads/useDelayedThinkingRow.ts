import { useEffect, useState } from "react";
import type { ThreadFeedEntry } from "@t3tools/client-runtime/work-log/thread-feed";
import type { MessageId } from "@t3tools/contracts/baseSchemas";

// Longer than a turn takes to end once its last reply is done.
export const FINISHED_REPLY_THINKING_DELAY_MS = 600;

function finishedReplyAboveThinking(feed: ReadonlyArray<ThreadFeedEntry>): MessageId | null {
  const index = feed.findLastIndex((entry) => entry.type === "thinking");
  const thinking = feed[index];
  const reply = feed[index - 1];
  if (
    thinking?.type !== "thinking" ||
    thinking.waitingOnSubagents ||
    thinking.providerStartingLabel !== undefined
  ) {
    return null;
  }
  return reply?.type === "message" && reply.message.role === "assistant" ? reply.message.id : null;
}

/**
 * A turn usually ends right after its last reply. Showing Thinking under the reply for those few
 * frames pushes the chat up and drops it back, so it waits until the agent is really still working.
 */
export function useDelayedThinkingRow<Entry extends ThreadFeedEntry>(
  feed: ReadonlyArray<Entry>,
): ReadonlyArray<Entry> {
  const replyId = finishedReplyAboveThinking(feed);
  // The reply Thinking may follow. A chat opened on a finished reply shows its row right away.
  const [shownReplyId, setShownReplyId] = useState<MessageId | null | undefined>();
  if (shownReplyId === undefined && feed.length > 0) setShownReplyId(replyId);
  const delayedReplyId = shownReplyId === undefined || replyId === shownReplyId ? null : replyId;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer decides whether the turn outlives its reply
  useEffect(() => {
    if (delayedReplyId === null) return;
    const timer = setTimeout(
      () => setShownReplyId(delayedReplyId),
      FINISHED_REPLY_THINKING_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [delayedReplyId]);
  return delayedReplyId === null ? feed : feed.filter((entry) => entry.type !== "thinking");
}
