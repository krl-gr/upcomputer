import { assert, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import { ArtifactId } from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as McpServer from "effect/ai/McpServer";

import {
  McpInvocationContext,
  ProjectStoreV2,
  runExperimentalFeatureMigrations,
  ServerConfig,
  ThreadManagementService,
} from "../../../../apps/server/src/extensionApi.ts";
import { BotService } from "../bots/BotService.ts";
import { TASK_MIGRATION_CONTRIBUTION } from "../persistence/migrations/index.ts";
import { TaskRepositoryLive } from "../persistence/TaskRepositoryLive.ts";
import { ArtifactMcpToolsLive } from "./ArtifactMcpTools.ts";
import * as Artifacts from "./ArtifactService.ts";

const thread = ThreadId.make("thread-1");
const project = ProjectId.make("project-1");
const codex = ProviderInstanceId.make("codex");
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
const decodeJson = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Any)),
);

/** The calling chat's modes, for a test to change. */
const chat = { runtimeMode: "full-access" as RuntimeMode, interactionMode: "default" };
const shell = () => ({
  id: thread,
  projectId: project,
  providerInstanceId: codex,
  activeRunId: "run-1",
  archivedAt: null,
  deletedAt: null,
  pendingBackgroundTasks: [],
  ...chat,
});

const layer = ArtifactMcpToolsLive.pipe(
  Layer.provideMerge(McpServer.McpServer.layer),
  Layer.provideMerge(Artifacts.layer),
  Layer.provide([
    Layer.succeed(ThreadManagementService, {
      getThreadShell: () => Effect.sync(shell),
      getThreadRecords: () => Effect.sync(() => ({ thread: shell(), runs: [] })),
    } as never),
    Layer.succeed(BotService, {
      forThread: (id: ThreadId) =>
        Effect.succeed(id === thread ? { agent: { id: "bot:1", name: "Growth" } } : null),
    } as never),
    Layer.succeed(ProjectStoreV2, {
      getShell: (id: ProjectId) =>
        Effect.succeed(id === project ? Option.some({ id }) : Option.none()),
    } as never),
    TaskRepositoryLive,
  ]),
  Layer.provide(
    Layer.effectDiscard(runExperimentalFeatureMigrations([TASK_MIGRATION_CONTRIBUTION])).pipe(
      Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
    ),
  ),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "artifact-tools-test-" })),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

const call = Effect.fnUntraced(function* (name: string, args: Record<string, unknown>) {
  const server = yield* McpServer.McpServer;
  const result = yield* server.callTool({ name, arguments: args }).pipe(
    Effect.provideService(McpInvocationContext, {
      environmentId: EnvironmentId.make("environment-1"),
      requestNamespace: "session-1",
      thread: { threadId: thread, providerSessionId: "session-1", providerInstanceId: codex },
      client: undefined,
      capabilities: new Set(["orchestration"] as const),
      issuedAt: 0,
    }),
    Effect.provideService(McpSchema.McpServerClient, client),
  );
  const text = result.content.map((part) => (part.type === "text" ? part.text : "")).join("");
  return { isError: result.isError === true, text };
});
const ok = Effect.fnUntraced(function* (name: string, args: Record<string, unknown>) {
  const { isError, text } = yield* call(name, args);
  assert.isFalse(isError, text);
  return decodeJson(text);
});

const setup = Effect.sync(() => {
  chat.runtimeMode = "full-access";
  chat.interactionMode = "default";
});

it.effect("a bot creates, reads, updates, finds and archives an artifact through the tools", () =>
  Effect.gen(function* () {
    yield* setup;
    const artifacts = yield* Artifacts.ArtifactService;
    const created = yield* ok("artifact_create", {
      title: "Weekly [metrics]",
      kind: "html",
      content: "<p>1</p>",
      data: '{"users":1}',
      tags: ["growth"],
      // Providers that fill every argument send null for the ones they leave out.
      projectId: null,
      assets: null,
    });
    assert.equal(created.version, 1);
    assert.equal(created.link, `[Weekly \\[metrics\\]](artifact://${created.id})`);
    const id = ArtifactId.make(created.id);
    assert.deepInclude(yield* artifacts.get(id), {
      projectId: project,
      sourceThreadId: thread,
      createdBy: { kind: "bot", id: "bot:1", name: "Growth" },
    });

    yield* artifacts.updateState({ id, version: 1, patch: { range: "week" } });
    const read = yield* ok("artifact_get", { id: `artifact://${id}` });
    assert.equal(read.data, '{"users":1}');
    assert.equal(read.state, '{"range":"week"}');
    assert.notProperty(read, "content");
    assert.equal((yield* ok("artifact_get", { id, includeContent: true })).content, "<p>1</p>");

    const updated = yield* ok("artifact_update", {
      id,
      baseVersion: 1,
      data: '{"users":2}',
      summary: "New week",
    });
    assert.equal(updated.version, 2);
    assert.equal((yield* ok("artifact_get", { id })).state, '{"range":"week"}');
    assert.equal((yield* ok("artifact_get", { id: `artifact://${id}@v1` })).data, '{"users":1}');

    const stale = yield* call("artifact_update", { id, baseVersion: 1, content: "<p>lost</p>" });
    assert.isTrue(stale.isError);
    assert.deepInclude(decodeJson(stale.text), {
      error: "version_conflict",
      currentVersion: 2,
      data: '{"users":2}',
      content: "<p>1</p>",
    });

    const { versions } = yield* ok("artifact_versions", { id });
    assert.deepEqual(
      versions.map((entry: { version: number; summary: string }) => [entry.version, entry.summary]),
      [
        [2, "New week"],
        [1, ""],
      ],
    );
    assert.lengthOf((yield* ok("artifact_list", { tags: ["growth"] })).artifacts, 1);
    assert.isTrue((yield* ok("artifact_archive", { id, archived: true })).archived);
    assert.lengthOf((yield* ok("artifact_list", {})).artifacts, 0);
    assert.lengthOf((yield* ok("artifact_list", { includeArchived: true })).artifacts, 1);
  }).pipe(Effect.provide(layer)),
);

it.effect("a chat may bundle only the files it may read itself", () =>
  Effect.gen(function* () {
    yield* setup;
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const config = yield* ServerConfig;
    const folder = yield* fileSystem.makeTempDirectoryScoped();
    const file = path.join(folder, "logo.png");
    yield* fileSystem.writeFileString(file, "png");
    const secret = path.join(config.secretsDir, "key.json");
    yield* fileSystem.makeDirectory(config.secretsDir, { recursive: true });
    yield* fileSystem.writeFileString(secret, "secret");
    const create = (source: string) =>
      call("artifact_create", {
        title: "Logo",
        kind: "html",
        content: '<img src="asset:logo.png">',
        assets: [{ name: "logo.png", path: source }],
      });
    assert.isFalse((yield* create(file)).isError);
    // A link must not lead the server into its own secrets.
    const link = path.join(folder, "link.png");
    yield* fileSystem.symlink(secret, link);
    for (const source of [secret, link, "logo.png"])
      assert.include((yield* create(source)).text, "can't be read");
    chat.runtimeMode = "approval-required";
    assert.include((yield* create(file)).text, "only full-access chats may pass a path");
    chat.interactionMode = "plan";
    assert.include((yield* create(file)).text, "plan mode");
    assert.lengthOf((yield* ok("artifact_list", {})).artifacts, 1);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);
