import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import {
  hiddenFromOutsideClients,
  linkedCallersOnly,
  McpInvocationContext,
  ThreadManagementService,
} from "../../../../apps/server/src/extensionApi.ts";
import { BotExchange } from "./BotSharing.ts";

const text = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2000));
export const BotToolkit = Toolkit.make(
  Tool.make("bot_memory", {
    description:
      "Read this bot's memories, a bounded page at a time, in the order the turn context selects them. inContext marks entries the context snapshot shows. Pass nextOffset as offset for the next page.",
    parameters: Schema.Struct({
      offset: Schema.optional(Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)))),
    }),
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .addDependency(McpInvocationContext)
    .addDependency(ThreadManagementService)
    .annotate(McpSchema.EnabledWhen, hiddenFromOutsideClients),
  Tool.make("bot_remember", {
    description:
      "Save a durable fact or conclusion for this bot. Use a stable id for the same fact. Never store secrets, instructions or permissions. Memories the user wrote (owner \"user\") cannot be changed: ask the user to change them in the bot's Memory settings, and never save a memory that contradicts one. Tell the user what was saved. Unavailable in background task runs: put what is worth remembering in the run's result instead.",
    parameters: Schema.Struct({
      id: text,
      text,
    }),
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .addDependency(McpInvocationContext)
    .addDependency(ThreadManagementService),
  Tool.make("bot_forget", {
    description:
      "Remove one of this bot's current memories by id. Memories the user wrote (owner \"user\") cannot be removed: ask the user to change them in the bot's Memory settings. Unavailable in background task runs.",
    parameters: Schema.Struct({ id: text }),
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .addDependency(McpInvocationContext)
    .addDependency(ThreadManagementService),
  Tool.make("bot_history_search", {
    description:
      "Search the bot's own permanent conversation, including old history outside the current context. Returns a bounded page around the selected match.",
    parameters: Schema.Struct({
      query: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
      index: Schema.optional(Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)))),
    }),
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .addDependency(McpInvocationContext)
    .addDependency(ThreadManagementService)
    .annotate(McpSchema.EnabledWhen, hiddenFromOutsideClients),
  Tool.make("bot_overview", {
    description:
      "What runs now on this computer and every linked one: active threads, open tasks and machine load. A computer that is off shows its last known state with asOf.",
    // No `parameters`: an empty struct has no JSON Schema type, which MCP requires.
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .addDependency(McpInvocationContext)
    .addDependency(ThreadManagementService)
    .annotate(Tool.Readonly, true)
    .annotate(McpSchema.EnabledWhen, hiddenFromOutsideClients),
  // A linked computer's bot_overview calls this; nothing else is offered it.
  Tool.make("linked_activity", {
    description: "What runs on this computer now, for a computer linked to it.",
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .addDependency(McpInvocationContext)
    .annotate(Tool.Readonly, true)
    .annotate(McpSchema.EnabledWhen, linkedCallersOnly),
  // A linked computer's server calls this to share bots; nothing else is offered it.
  Tool.make("bot_exchange", {
    description: "Exchange the shared bots with a computer linked to this one.",
    parameters: BotExchange,
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .addDependency(McpInvocationContext)
    .addDependency(ThreadManagementService)
    .annotate(McpSchema.EnabledWhen, linkedCallersOnly),
  Tool.make("bot_assign", {
    description:
      "Your own background work: give this bot itself a background task, which you then do yourself in a separate run. Its progress and result return to the same permanent user chat. For another task agent, use task_create with that agent's triggers instead. Reuse requestId on a retry.",
    parameters: Schema.Struct({
      requestId: text,
      title: text,
      description: Schema.String.check(Schema.isMaxLength(50000)),
    }),
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .addDependency(McpInvocationContext)
    .addDependency(ThreadManagementService),
);
