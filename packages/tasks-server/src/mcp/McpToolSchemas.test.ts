import { expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as McpServer from "effect/ai/McpServer";

import {
  ProjectStoreV2,
  ServerConfig,
  ThreadManagementService,
} from "../../../../apps/server/src/extensionApi.ts";
import { enumsGeminiRejects } from "../../../../apps/server/src/mcp/geminiToolSchema.testkit.ts";
import { ArtifactMcpToolsLive } from "../artifacts/ArtifactMcpTools.ts";
import { ArtifactService } from "../artifacts/ArtifactService.ts";
import { BotMcpToolsLive } from "../bots/BotMcpTools.ts";
import { BotService } from "../bots/BotService.ts";
import { BotSharing } from "../bots/BotSharing.ts";
import { LinkedActivity } from "../bots/LinkedActivity.ts";
import { TaskRepository } from "../persistence/TaskRepository.ts";
import { TaskToolService } from "../tools/TaskToolServiceTag.ts";
import { TaskMcpToolsLive } from "./TaskMcpTools.ts";

// Registration only stores tool definitions, so the handlers' services are never called.
const layer = Layer.mergeAll(TaskMcpToolsLive, BotMcpToolsLive, ArtifactMcpToolsLive).pipe(
  Layer.provideMerge(McpServer.McpServer.layer),
  Layer.provide(
    Layer.mergeAll(
      Layer.mock(ArtifactService)({ directory: () => "" }),
      Layer.mock(BotService)({}),
      Layer.mock(LinkedActivity)({}),
      Layer.mock(BotSharing)({}),
      Layer.mock(TaskRepository)({}),
      Layer.mock(TaskToolService)({}),
      Layer.mock(ThreadManagementService)({}),
      Layer.mock(ProjectStoreV2)({}),
      ServerConfig.layerTest(process.cwd(), { prefix: "tool-schemas-test-" }),
    ).pipe(Layer.provideMerge(NodeServices.layer)),
  ),
);

it.effect("task, bot and artifact tools advertise only enums Gemini accepts", () =>
  Effect.gen(function* () {
    const { tools } = yield* McpServer.McpServer;
    expect(tools.map(({ tool }) => tool.name)).toEqual(
      expect.arrayContaining([
        "task_update",
        "bot_memory",
        "bot_overview",
        "bot_create",
        "artifact_create",
      ]),
    );
    expect(tools.flatMap(({ tool }) => enumsGeminiRejects(tool.name, tool.inputSchema))).toEqual(
      [],
    );
  }).pipe(Effect.provide(layer)),
);
