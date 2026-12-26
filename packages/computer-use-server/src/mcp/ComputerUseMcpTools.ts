import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import type { ProviderInteractionMode, RuntimeMode } from "@t3tools/contracts/providerPolicy";
import * as Effect from "effect/Effect";
import type * as JsonSchema from "effect/JsonSchema";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import {
  hiddenFromOutsideClients,
  McpInvocationContext,
  McpToolAccess,
  noteToolFailure,
  resultToolkitRegistration,
  ThreadManagementService,
} from "../../../../apps/server/src/extensionApi.ts";
import type { ComputerUseInteractionMode } from "../computerUse/ComputerUsePolicy.ts";
import {
  ComputerUseService,
  type ComputerUseToolResult,
} from "../computerUse/ComputerUseService.ts";
import { SCREEN_LOCKED_MESSAGE } from "../computerUse/MacScreenLock.ts";
import {
  COMPUTER_USE_TOOLS,
  type ComputerUseToolDefinition,
} from "../computerUse/ComputerUseToolDefinitions.ts";

/** The calling thread's modes, read on every call. */
export interface ComputerUseSession {
  readonly interactionMode: ComputerUseInteractionMode | undefined;
  readonly runtimeMode: RuntimeMode | undefined;
}

/** Default may observe and control; Plan only observes, as V1's read-only modes did. */
export function computerUseInteractionMode(
  mode: ProviderInteractionMode,
): ComputerUseInteractionMode {
  return mode === "plan"
    ? { displayName: "Plan", safety: { computerUse: "observe-only" } }
    : { displayName: "Default", safety: { computerUse: "allow" } };
}

/**
 * What the session itself rules out before the shared policy runs. Agents
 * cannot ask the user for approval through these tools, so every case where
 * approval would be needed is refused instead.
 */
export function computerUseSessionDenial(session: ComputerUseSession): string | undefined {
  if (session.interactionMode === undefined) {
    return "Computer use is unavailable: this thread's interaction mode could not be resolved.";
  }
  if (session.runtimeMode === "approval-required") {
    return "Computer use needs approval for every call in Supervised threads, and this agent cannot ask for it. Switch the thread to another access mode to use it.";
  }
  return undefined;
}

const APPROVAL_REQUIRED_REASON =
  "Computer Use asks for approval before control actions (Settings › Computer Use › Action approvals), and this agent cannot ask for it. Turn Action approvals off to let agents act.";

const denied = (text: string): ComputerUseToolResult => ({
  isError: true,
  content: [{ type: "text", text }],
  details: {},
});

class ComputerUseToolCallError extends Schema.TaggedError<ComputerUseToolCallError>()(
  "ComputerUseToolCallError",
  { toolName: Schema.String, cause: Schema.Defect() },
) {}

/** Runs one tool call through the session check, the approval setting and the shared policy. */
export const callComputerUseTool = Effect.fn("ComputerUseMcpTools.call")(function* (
  tool: Pick<ComputerUseToolDefinition, "name">,
  args: Record<string, unknown>,
  session: ComputerUseSession,
) {
  const computerUse = yield* ComputerUseService;
  const interactionMode = session.interactionMode;
  const denial = computerUseSessionDenial(session);
  if (denial !== undefined || interactionMode === undefined) {
    yield* noteToolFailure("mode_not_allowed");
    return denied(denial ?? "Computer use is unavailable.");
  }
  return yield* Effect.tryPromise({
    try: async () => {
      const approval = await computerUse.shouldRequireApproval({
        toolName: tool.name,
        args,
        interactionMode,
      });
      if (approval.required) {
        return { code: "approval_required", result: denied(APPROVAL_REQUIRED_REASON) };
      }
      const result = await computerUse.callTool({ toolName: tool.name, args, interactionMode });
      return { code: "refused", result };
    },
    catch: (cause) => new ComputerUseToolCallError({ toolName: tool.name, cause }),
  }).pipe(
    Effect.catch((error) =>
      Effect.logWarning("Computer-use MCP call failed", {
        toolName: tool.name,
        cause: error.cause,
      }).pipe(Effect.as({ code: "failed", result: denied(`${tool.name} failed.`) })),
    ),
    Effect.tap(({ code, result }) => {
      if (!result.isError) return Effect.void;
      const locked = result.content.some(
        (part) => part.type === "text" && part.text.includes(SCREEN_LOCKED_MESSAGE),
      );
      return noteToolFailure(locked ? "screen_locked" : code);
    }),
    Effect.map(({ result }) => result),
  );
});

const resolveSession = Effect.gen(function* () {
  const invocation = yield* McpInvocationContext;
  const threads = yield* ThreadManagementService;
  // A client signed in from outside a thread has no modes, so it is denied.
  const thread =
    invocation.thread === undefined
      ? null
      : yield* threads
          .getThreadShell(invocation.thread.threadId)
          .pipe(Effect.orElseSucceed(() => null));
  return {
    interactionMode:
      thread === null ? undefined : computerUseInteractionMode(thread.interactionMode),
    runtimeMode: thread?.runtimeMode,
  } satisfies ComputerUseSession;
});

const computerUseTool = (tool: ComputerUseToolDefinition) =>
  Tool.dynamic(tool.name, {
    description: tool.description,
    parameters: tool.inputSchema as JsonSchema.JsonSchema,
    // The handler answers with its own `CallToolResult`.
    // Effect 4.1.3 JSON-encodes results: an undeclared success schema rejects the class instance.
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .annotate(Tool.Title, tool.label)
    .annotate(Tool.Readonly, tool.mode === "observe")
    .annotate(McpSchema.EnabledWhen, hiddenFromOutsideClients)
    .addDependency(McpInvocationContext)
    .addDependency(ThreadManagementService);

const ComputerUseToolkit = Toolkit.make(...COMPUTER_USE_TOOLS.map(computerUseTool));

/**
 * Observing reads the screen for the calling thread; controlling acts for it
 * while its run is live. Either needs an agent running inside a thread.
 */
const ComputerUseToolkitHandlersLive = McpToolAccess.toLayer(
  ComputerUseToolkit,
  Effect.gen(function* () {
    const computerUse = yield* ComputerUseService;
    const handlers = COMPUTER_USE_TOOLS.map((tool) => {
      const declare =
        tool.mode === "observe" ? McpToolAccess.readsAsCaller : McpToolAccess.actsAsCaller;
      return [
        tool.name,
        declare((payload: unknown) =>
          resolveSession.pipe(
            Effect.flatMap((session) =>
              callComputerUseTool(tool, (payload ?? {}) as Record<string, unknown>, session),
            ),
            Effect.map(
              (result) =>
                new McpSchema.CallToolResult({
                  isError: result.isError,
                  content: result.content.map((item) =>
                    item.type === "text"
                      ? { type: "text" as const, text: item.text }
                      : {
                          type: "image" as const,
                          data: new Uint8Array(Buffer.from(item.data, "base64")),
                          mimeType: item.mimeType,
                        },
                  ),
                }),
            ),
            Effect.provideService(ComputerUseService, computerUse),
          ),
        ),
      ] as const;
    });
    return Object.fromEntries(handlers) as McpToolAccess.Handlers<typeof ComputerUseToolkit.tools>;
  }),
);

/**
 * The computer_* tools on the core MCP server every provider session receives.
 * Each call reads the calling thread's current modes.
 */
export const ComputerUseMcpToolsLive = resultToolkitRegistration(
  ComputerUseToolkit,
  ComputerUseToolkitHandlersLive,
);
