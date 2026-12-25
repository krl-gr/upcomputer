import { assert, it } from "@effect/vitest";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as McpSchema from "effect/ai/McpSchema";
import * as McpServer from "effect/ai/McpServer";

import { makeTestAnalytics } from "../../testkit/AnalyticsFixtures.ts";
import { withToolAnalytics } from "../mcp/McpHttpServer.ts";
import { McpInvocationContext } from "../mcp/McpInvocationContext.ts";
import { noteToolFailure } from "../mcp/noteToolFailure.ts";
import { AnalyticsService } from "./AnalyticsService.ts";
import { OwnToolCounts } from "./OwnToolCounts.ts";

const client = McpSchema.McpServerClient.of({
  clientId: 1,
  protocolVersion: "2025-06-18",
  clientCapabilities: {},
  clientInfo: { name: "any-provider", version: "1" },
  initializePayload: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "any-provider", version: "1" },
  },
  getClient: Effect.die("unused"),
});

it.effect("counts successful tool calls for the answer and reports a failed one by its code", () =>
  Effect.gen(function* () {
    const reported = yield* Deferred.make<unknown>();
    const threadId = ThreadId.make("thread-own-tool-counts");
    const server = yield* McpServer.McpServer;
    const addTool = (
      name: string,
      result: Effect.Effect<InstanceType<typeof McpSchema.CallToolResult>>,
    ) =>
      Effect.flatMap(McpServer.McpServer, (recording) =>
        // oxlint-disable-next-line t3code/no-raw-mcp-registration -- a stand-in server, not /mcp.
        recording.addTool({
          tool: new McpSchema.Tool({ name, inputSchema: { type: "object" } }),
          annotations: Context.empty(),
          handle: () => result,
        }),
      );
    yield* withToolAnalytics(
      Effect.andThen(
        addTool("task_create", Effect.succeed(new McpSchema.CallToolResult({ content: [] }))),
        addTool(
          "task_get",
          noteToolFailure("not_found").pipe(
            Effect.as(
              new McpSchema.CallToolResult({
                isError: true,
                content: [{ type: "text", text: "Task 'Kim's launch' was not found." }],
              }),
            ),
          ),
        ),
      ),
    ).pipe(
      Effect.provideService(
        AnalyticsService,
        makeTestAnalytics((event, properties) =>
          Deferred.succeed(reported, [event, properties]).pipe(Effect.as(true)),
        ),
      ),
    );
    const call = (name: string) =>
      server.callTool({ name, arguments: {} }).pipe(
        Effect.provideService(McpSchema.McpServerClient, client),
        Effect.provideService(McpInvocationContext, {
          environmentId: EnvironmentId.make("environment-1"),
          requestNamespace: "session-1",
          thread: {
            threadId,
            providerSessionId: "session-1",
            providerInstanceId: ProviderInstanceId.make("codex"),
          },
          client: undefined,
          capabilities: new Set<never>(),
          issuedAt: 0,
        }),
      );
    yield* call("task_create");
    yield* call("task_create");
    yield* call("task_get");

    const [event, properties] = (yield* Deferred.await(reported)) as [string, object];
    assert.strictEqual(event, "mcp.tool.invoked");
    assert.deepInclude(properties, {
      tool: "task_get",
      outcome: "error",
      errorCode: "not_found",
    });
    const counts = yield* OwnToolCounts;
    assert.deepStrictEqual(counts.take(threadId), { task_create: 2 });
    assert.isUndefined(counts.take(threadId));
  }).pipe(Effect.provide(McpServer.McpServer.layer)),
);
