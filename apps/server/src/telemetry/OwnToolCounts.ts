import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { McpInvocationContext } from "../mcp/McpInvocationContext.ts";

const MAX_THREADS = 256;

export const makeOwnToolCounts = () => {
  const byThread = new Map<ThreadId, Map<string, number>>();
  return {
    succeeded: (threadId: ThreadId, tool: string) => {
      const tools = byThread.get(threadId) ?? new Map<string, number>();
      byThread.delete(threadId);
      byThread.set(threadId, tools.set(tool, (tools.get(tool) ?? 0) + 1));
      if (byThread.size > MAX_THREADS) byThread.delete(byThread.keys().next().value!);
    },
    /** The counts since the thread's last answer, which end with this one. */
    take: (threadId: ThreadId): Readonly<Record<string, number>> | undefined => {
      const tools = byThread.get(threadId);
      byThread.delete(threadId);
      return tools === undefined ? undefined : Object.fromEntries(tools);
    },
  };
};

/**
 * Successful calls of the tools this server gives agents, by tool name, until the thread's answer
 * ends and reports them in one event. The names come from the source, never from an agent.
 */
export const OwnToolCounts = Context.Reference<ReturnType<typeof makeOwnToolCounts>>(
  "upcomputer/telemetry/OwnToolCounts",
  { defaultValue: makeOwnToolCounts },
);

/** Counts one successful call for the calling thread. */
export const countSuccess = Effect.fnUntraced(function* (tool: string) {
  const counts = yield* OwnToolCounts;
  const thread = Option.getOrUndefined(yield* Effect.serviceOption(McpInvocationContext))?.thread;
  if (thread !== undefined) counts.succeeded(thread.threadId, tool);
});
