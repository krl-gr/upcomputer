// oxlint-disable effecttsgo/node-builtin-import -- fixtures are files of another app, compared byte for byte
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";

import * as NodeCryptoServices from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EventId,
  MessageId,
  ProjectId,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2AppThread,
  OrchestrationV2DomainEvent,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { ServerSettings as ServerSettingsValue } from "@t3tools/contracts/settings";
import type { T3CodeImportJob, T3CodeScan } from "@t3tools/contracts/t3CodeImport";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import {
  TEST_MODEL_SELECTION,
  TEST_PROVIDER_INSTANCE_ID,
} from "../../testkit/PersistenceFixtures.ts";
import * as ServerConfig from "../config.ts";
import * as GitWorkflow from "../git/GitWorkflowService.ts";
import * as Keybindings from "../keybindings.ts";
import * as EventSink from "../orchestration-v2/EventSink.ts";
import * as ProjectionMaintenance from "../orchestration-v2/ProjectionMaintenance.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as RuntimeLayer from "../orchestration-v2/runtimeLayer.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as ManagedProjectFolders from "../project/ManagedProjectFolders.ts";
import * as ProjectEnrichmentService from "../project/ProjectEnrichmentService.ts";
import * as ProjectFaviconResolver from "../project/ProjectFaviconResolver.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as RepositoryIdentityResolver from "../project/RepositoryIdentityResolver.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsDriverRegistry from "../vcs/VcsDriverRegistry.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as LayoutCommandApprovals from "../workspace/LayoutCommandApprovals.ts";
import * as TaskFolders from "../workspace/TaskFolders.ts";
import * as TaskFolderStore from "../workspace/TaskFolderStore.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import * as T3CodeImport from "./T3CodeImport.ts";
import { importedThreadId } from "./threadEvents.ts";

const AT = "2026-12-01T10:00:00.000Z";
const at = DateTime.makeUnsafe(AT);
const ATTACHMENT_ID = "active-0b1f0c55-6f0e-4b0e-9d5e-3f1f5f6a7b8c";
const PLENTY = () => Number.MAX_SAFE_INTEGER;

const layerServices = Layer.mergeAll(NodeServices.layer, NodeCryptoServices.layer);

const layerEnrichment = ProjectEnrichmentService.layer.pipe(
  Layer.provide(
    Layer.mergeAll(
      Layer.succeed(RepositoryIdentityResolver.RepositoryIdentityResolver, {
        resolve: () => Effect.succeed(null),
      }),
      Layer.succeed(ProjectFaviconResolver.ProjectFaviconResolver, {
        invalidate: () => Effect.void,
        resolvePath: () => Effect.succeed(null),
      }),
    ),
  ),
);

/** The stores both apps share; `~/.t3` and our home differ only in where they are. */
const layerApp = (
  baseDir: string,
  settings: Parameters<typeof ServerSettings.layerTest>[0] = {},
) => {
  const dbPath = NodePath.join(baseDir, "userdata", "statev2.sqlite");
  NodeFS.mkdirSync(NodePath.dirname(dbPath), { recursive: true });
  return Layer.mergeAll(ManagedProjectFolders.layer, Keybindings.layer, ProjectionStore.layer).pipe(
    Layer.provideMerge(RuntimeLayer.layerProjectService),
    Layer.provideMerge(RuntimeLayer.layerEventSink),
    Layer.provideMerge(layerEnrichment),
    Layer.provideMerge(WorkspacePaths.layer),
    Layer.provideMerge(
      GitWorkflow.layerGitOnly.pipe(
        Layer.provide(VcsDriverRegistry.layer.pipe(Layer.provide(VcsProcess.layer))),
      ),
    ),
    Layer.provideMerge(GitVcsDriver.layer.pipe(Layer.provide(VcsProcess.layer))),
    Layer.provideMerge(SqlitePersistence.layerFromPathSingleConnection(dbPath)),
    Layer.provideMerge(ServerSettings.layerTest(settings)),
    Layer.provideMerge(ServerConfig.layerTest(baseDir, baseDir)),
    Layer.provideMerge(layerServices),
  );
};

const layerTaskFolders = TaskFolders.layer.pipe(
  Layer.provide(
    Layer.mergeAll(
      TaskFolderStore.layer,
      LayoutCommandApprovals.layer,
      ManagedPolicy.layerTest(),
      ProjectStore.layer,
      VcsProcess.layer,
    ),
  ),
);

function thread(
  id: string,
  projectId: string,
  overrides: Partial<OrchestrationV2AppThread> = {},
): OrchestrationV2DomainEvent {
  const threadId = ThreadId.make(id);
  return {
    id: EventId.make(`${id}:created`),
    type: "thread.created",
    threadId,
    occurredAt: at,
    payload: {
      createdBy: "user",
      creationSource: "web",
      id: threadId,
      projectId: ProjectId.make(projectId),
      title: id,
      providerInstanceId: TEST_PROVIDER_INSTANCE_ID,
      modelSelection: TEST_MODEL_SELECTION,
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      activeProviderThreadId: null,
      lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
      forkedFrom: null,
      createdAt: at,
      updatedAt: at,
      archivedAt: null,
      deletedAt: null,
      settledOverride: null,
      settledAt: null,
      lastVisitedAt: null,
      ...overrides,
    },
  };
}

type ItemFields<Item> = Item extends OrchestrationV2TurnItem
  ? Pick<Item, "type"> & Partial<Item>
  : never;

function item(
  threadId: string,
  ordinal: number,
  fields: ItemFields<OrchestrationV2TurnItem> & Readonly<Record<string, unknown>>,
): OrchestrationV2DomainEvent {
  const id = TurnItemId.make(`${threadId}:item:${ordinal}`);
  return {
    id: EventId.make(id),
    type: "turn-item.updated",
    threadId: ThreadId.make(threadId),
    occurredAt: at,
    payload: {
      id,
      threadId: ThreadId.make(threadId),
      runId: null,
      nodeId: null,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal,
      status: "completed",
      title: null,
      startedAt: at,
      completedAt: at,
      updatedAt: at,
      ...fields,
    } as OrchestrationV2TurnItem,
  };
}

const userMessage = (threadId: string, ordinal: number, text: string, attachments: unknown = []) =>
  item(threadId, ordinal, {
    type: "user_message",
    createdBy: "user",
    creationSource: "web",
    messageId: MessageId.make(`${threadId}:message:${ordinal}`),
    inputIntent: "turn_start",
    text,
    attachments: attachments as never,
  });

const run = (threadId: string, status: "running" | "completed"): OrchestrationV2DomainEvent => {
  const runId = RunId.make(`${threadId}:run:1`);
  return {
    id: EventId.make(`${threadId}:run`),
    type: "run.created",
    threadId: ThreadId.make(threadId),
    runId,
    occurredAt: at,
    payload: {
      id: runId,
      threadId: ThreadId.make(threadId),
      ordinal: 1,
      providerInstanceId: TEST_PROVIDER_INSTANCE_ID,
      modelSelection: TEST_MODEL_SELECTION,
      providerThreadId: null,
      userMessageId: MessageId.make(`${threadId}:message:1`),
      rootNodeId: null,
      activeAttemptId: null,
      status,
      requestedAt: at,
      startedAt: at,
      completedAt: status === "completed" ? at : null,
      checkpointId: null,
      contextHandoffId: null,
    },
  };
};

/** A thread T3 Code is working on right now, with an unanswered request for a secret. */
const activeThread = (projectId: string): ReadonlyArray<OrchestrationV2DomainEvent> => [
  thread("active", projectId, { updatedAt: DateTime.add(at, { days: 1 }) }),
  run("active", "running"),
  userMessage("active", 1, "Look at this", [
    { type: "image", id: ATTACHMENT_ID, name: "shot.png", mimeType: "image/png", sizeBytes: 3 },
  ]),
  item("active", 2, {
    type: "command_execution",
    runId: RunId.make("active:run:1"),
    status: "running",
    completedAt: null,
    input: "npm test",
  }),
  item("active", 3, {
    type: "secret_request",
    runId: RunId.make("active:run:1"),
    status: "running",
    completedAt: null,
    label: "Deploy token",
    reason: "To deploy",
    secretStatus: "pending",
  }),
];

interface Fixture {
  readonly home: string;
  readonly t3Home: string;
  readonly baseDir: string;
  readonly folders: Readonly<Record<"shared" | "fresh" | "gone", string>>;
}

const inT3Code = <A, E, R>(fixture: Pick<Fixture, "t3Home">, effect: Effect.Effect<A, E, R>) =>
  // Local: inside our own server the shared layers would otherwise be the ones already built.
  effect.pipe(Effect.provide(layerApp(fixture.t3Home), { local: true }));

const writeThreads = (events: ReadonlyArray<OrchestrationV2DomainEvent>) =>
  Effect.flatMap(EventSink.EventSinkV2, (sink) => sink.write({ events }));

/** `~/.t3` with three projects, and nothing of ours yet. */
const makeFixture = Effect.fn(function* () {
  const fs = yield* FileSystem.FileSystem;
  const home = NodeFS.realpathSync(
    yield* fs.makeTempDirectoryScoped({ prefix: "t3-code-import-" }),
  );
  const fixture: Fixture = {
    home,
    t3Home: NodePath.join(home, ".t3"),
    baseDir: NodePath.join(home, ".upcomputer"),
    folders: {
      shared: NodePath.join(home, "shared"),
      fresh: NodePath.join(home, "fresh"),
      gone: NodePath.join(home, "gone"),
    },
  };
  for (const folder of Object.values(fixture.folders)) NodeFS.mkdirSync(folder);
  yield* inT3Code(
    fixture,
    Effect.gen(function* () {
      const projects = yield* ProjectService.ProjectService;
      for (const [title, workspaceRoot] of Object.entries(fixture.folders)) {
        yield* projects.create({
          commandId: CommandId.make(`create:${title}`),
          projectId: ProjectId.make(title),
          title,
          workspaceRoot,
        });
      }
      yield* writeThreads([
        ...activeThread("shared"),
        thread("settled", "fresh", {
          settledOverride: "settled",
          settledAt: at,
          worktreePath: NodePath.join(fixture.t3Home, "worktrees", "fresh", "settled"),
        }),
        userMessage("settled", 1, "Finished long ago"),
        thread("deleted", "fresh", { deletedAt: at }),
      ]);
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        INSERT INTO projection_threads
          (thread_id, project_id, title, model_selection_json, runtime_mode, interaction_mode, created_at, updated_at)
        VALUES ('legacy', 'gone', 'From v1', '{"instanceId":"codex","model":"gpt-5.4"}',
          'full-access', 'default', ${AT}, ${AT})
      `;
      yield* sql`
        INSERT INTO projection_thread_messages
          (message_id, thread_id, role, text, is_streaming, created_at, updated_at)
        VALUES ('legacy:1', 'legacy', 'user', 'A v1 question', 0, ${AT}, ${AT})
      `;
    }),
  );
  NodeFS.rmdirSync(fixture.folders.gone);
  const userdata = NodePath.join(fixture.t3Home, "userdata");
  NodeFS.mkdirSync(NodePath.join(userdata, "attachments"), { recursive: true });
  NodeFS.writeFileSync(NodePath.join(userdata, "attachments", `${ATTACHMENT_ID}.png`), "png");
  NodeFS.writeFileSync(
    NodePath.join(userdata, "settings.json"),
    JSON.stringify({
      branchNamePrefix: "mine",
      autoResumeLimitedThreads: true,
      threadTitleInstructions: "Short titles",
      providerInstances: {
        codex_work: {
          driver: "codex",
          environment: [{ name: "OPENAI_API_KEY", value: "sk-leaked", sensitive: true }],
          config: { binaryPath: "/opt/codex", apiKey: "sk-leaked" },
        },
        claude_args: {
          driver: "claudeAgent",
          config: { homePath: "/opt/claude", launchArgs: "--settings token=leaked-argument" },
        },
        claude_plain: { driver: "claudeAgent", config: { launchArgs: "--chrome" } },
        // Turned off, this would take away the Claude that works here.
        claudeAgent: {
          driver: "claudeAgent",
          environment: [{ name: "CLAUDE_CONFIG_DIR", value: "/work", sensitive: false }],
        },
      },
    }),
  );
  NodeFS.writeFileSync(
    NodePath.join(userdata, "keybindings.json"),
    JSON.stringify([{ key: "mod+alt+shift+y", command: "terminal.toggle" }]),
  );
  return fixture;
});

interface ServerOptions {
  readonly settings?: Parameters<typeof ServerSettings.layerTest>[0];
  readonly freeBytes?: (directory: string) => number;
  readonly beforeWrite?: Effect.Effect<void>;
}

/** One run of our server on the fixture's home, until `use` returns. */
const runServer = <A, E, R>(
  fixture: Fixture,
  use: (service: T3CodeImport.T3CodeImport["Service"]) => Effect.Effect<A, E, R>,
  options: ServerOptions = {},
) =>
  Effect.flatMap(T3CodeImport.T3CodeImport, use).pipe(
    Effect.provide(
      T3CodeImport.layerWith({ freeBytes: options.freeBytes ?? PLENTY }).pipe(
        Layer.provide(
          Layer.effect(
            EventSink.EventSinkV2,
            Effect.map(EventSink.EventSinkV2, (sink) => ({
              ...sink,
              write: (input) =>
                Effect.andThen(options.beforeWrite ?? Effect.void, sink.write(input)),
            })),
          ),
        ),
        Layer.provideMerge(layerApp(fixture.baseDir, options.settings)),
      ),
    ),
    Effect.provideService(HostProcess.HomeDirectory, fixture.home),
  );

const jobOf = (
  service: T3CodeImport.T3CodeImport["Service"],
  isWanted: (job: T3CodeImportJob) => boolean = (job) => job.kind !== "running",
) =>
  service.watch.pipe(
    Stream.map(({ job }) => job),
    Stream.filter((job): job is T3CodeImportJob => job !== null && isWanted(job)),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );
const offerOf = (service: T3CodeImport.T3CodeImport["Service"]) =>
  service.watch.pipe(
    Stream.runHead,
    Effect.map((status) => Option.getOrThrow(status).offerOpen),
  );

function found(scan: T3CodeScan) {
  if (scan.kind !== "found") throw new Error(`Expected T3 Code data, got ${JSON.stringify(scan)}`);
  return scan.data;
}

const everything = (scan: T3CodeScan) => {
  const data = found(scan);
  return {
    folder: data.folder,
    projectIds: data.projects.map(({ id }) => id),
    settings: true,
    shortcuts: true,
    clientSettings: { applied: 0, kept: 0 },
  };
};

const importAll = Effect.fn(function* (service: T3CodeImport.T3CodeImport["Service"]) {
  yield* service.start(everything(yield* service.scan({})));
  return yield* jobOf(service);
});

const states = (scan: T3CodeScan) =>
  Object.fromEntries(found(scan).projects.map((project) => [project.title, project]));

/** Every file of T3 Code with its time and contents. */
function fingerprint(directory: string) {
  return NodeFS.readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const file = NodePath.join(entry.parentPath, entry.name);
      const digest = NodeCrypto.createHash("sha256").update(NodeFS.readFileSync(file));
      return `${file} ${NodeFS.statSync(file).mtimeMs} ${digest.digest("hex")}`;
    })
    .toSorted();
}

const editDatabase = (fixture: Fixture, sql: string) => {
  const database = new NodeSqlite.DatabaseSync(
    NodePath.join(fixture.t3Home, "userdata", "statev2.sqlite"),
  );
  database.exec(sql);
  database.close();
};

it.effect(
  "imports projects, threads, settings and shortcuts, and only what is new the next time",
  () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture();
      const before = fingerprint(fixture.t3Home);
      yield* runServer(
        fixture,
        Effect.fn(function* (service) {
          const projects = yield* ProjectService.ProjectService;
          const settings = yield* ServerSettings.ServerSettingsService;
          yield* projects.create({
            commandId: CommandId.make("create:ours"),
            projectId: ProjectId.make("ours"),
            title: "Ours",
            workspaceRoot: fixture.folders.shared,
          });
          assert.isTrue(yield* offerOf(service));

          const scan = yield* service.scan({});
          assert.equal(found(scan).folder, "~/.t3/userdata");
          assert.deepEqual(
            Object.entries(states(scan)).map(([title, { state, threads }]) => [
              title,
              state,
              threads,
            ]),
            [
              ["fresh", "new", 1],
              ["gone", "missing", 1],
              ["shared", "here", 1],
            ],
          );
          // The title instructions were also changed here, so ours stay.
          assert.deepEqual(found(scan).settings, { changed: 4, keptHere: 1 });
          assert.deepEqual(found(scan).shortcuts, { changed: 1, keptHere: 0 });

          yield* service.start(everything(scan));
          assert.deepEqual(yield* jobOf(service), {
            kind: "done",
            result: {
              projects: 3,
              joined: 1,
              threads: 3,
              archived: 1,
              failedThreads: 0,
              settings: 3,
              settingsKept: 1,
              shortcuts: 1,
              worktrees: 1,
              latestThreadId: importedThreadId("active"),
            },
          });

          const projections = yield* ProjectionStore.ProjectionStoreV2;
          const active = yield* projections.getThreadProjection(importedThreadId("active"));
          assert.equal(active.thread.projectId, "ours");
          assert.equal(active.thread.archivedAt, null);
          assert.deepEqual(active.runs, []);
          assert.deepEqual(
            active.turnItems.map(({ type, status }) => [type, status]),
            [
              ["user_message", "completed"],
              ["command_execution", "interrupted"],
            ],
          );
          const { attachmentsDir } = yield* ServerConfig.ServerConfig;
          const attachmentId = active.messages[0]?.attachments[0]?.id;
          assert.notEqual(attachmentId, ATTACHMENT_ID);
          assert.deepEqual(NodeFS.readdirSync(attachmentsDir), [`${attachmentId}.png`]);

          const settled = yield* projections.getThreadProjection(importedThreadId("settled"));
          assert.deepEqual(settled.thread.archivedAt, at);
          const legacy = yield* projections.getThreadProjection(importedThreadId("legacy"));
          assert.deepEqual(
            legacy.messages.map(({ text }) => text),
            ["A v1 question"],
          );

          const saved: ServerSettingsValue = yield* settings.getSettings;
          assert.equal(saved.branchNamePrefix, "mine");
          assert.equal(saved.threadTitleInstructions, "Ours");
          assert.deepEqual(saved.providerInstances as unknown, {
            codex_work: {
              driver: "codex",
              enabled: false,
              config: { binaryPath: "/opt/codex" },
            },
            claude_args: {
              driver: "claudeAgent",
              enabled: false,
              config: { homePath: "/opt/claude" },
            },
            claude_plain: { driver: "claudeAgent", config: { launchArgs: "--chrome" } },
          });
          const keybindings = yield* Keybindings.Keybindings;
          assert.include(
            JSON.stringify((yield* keybindings.loadConfigState).keybindings),
            '"command":"terminal.toggle"',
          );
          assert.isFalse(yield* offerOf(service));
          assert.deepEqual(fingerprint(fixture.t3Home), before);

          yield* inT3Code(fixture, writeThreads([thread("later", "fresh")]));
          const again = yield* service.scan({});
          assert.deepEqual(
            Object.values(states(again)).map(({ state, threads }) => [state, threads]),
            [
              ["here", 1],
              ["upToDate", 0],
              ["upToDate", 0],
            ],
          );
          yield* service.start(everything(again));
          const second = yield* jobOf(service);
          assert.deepInclude(second.kind === "done" ? second.result : {}, {
            threads: 1,
            joined: 3,
            settings: 0,
            shortcuts: 0,
          });
          assert.equal((yield* projects.listShells()).length, 3);
        }),
        { settings: { threadTitleInstructions: "Ours" } },
      );
    }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("reads a newer T3 Code while what it needs is still there", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    editDatabase(
      fixture,
      "INSERT INTO effect_sql_migrations (migration_id, name) VALUES (9999, 'Later')",
    );
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        assert.equal((yield* importAll(service)).kind, "done");
        editDatabase(
          fixture,
          "ALTER TABLE orchestration_v2_projection_turn_items RENAME COLUMN payload_json TO body",
        );
        assert.deepEqual(yield* service.scan({}), {
          kind: "blocked",
          folder: "~/.t3/userdata",
          reason: "newer",
        });
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("keeps the worktree of an imported thread that is deleted here", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    const worktree = NodePath.join(fixture.t3Home, "worktrees", "fresh", "settled");
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        yield* importAll(service);
        const threadId = importedThreadId("settled");
        const projections = yield* ProjectionStore.ProjectionStoreV2;
        const { thread: copy } = yield* projections.getThreadProjection(threadId);
        yield* writeThreads([
          {
            id: EventId.make("settled:deleted"),
            type: "thread.deleted",
            threadId,
            occurredAt: at,
            payload: { ...copy, deletedAt: at },
          },
        ]);
        yield* Effect.flatMap(ProjectionMaintenance.ProjectionMaintenanceV2, (maintenance) =>
          maintenance.purgeDeletedThread(threadId),
        ).pipe(Effect.provide(ProjectionMaintenance.layer));
        const { worktreeThreadIds } = yield* TaskFolders.TaskFolders;
        assert.lengthOf(yield* worktreeThreadIds(worktree), 1);
      }, Effect.provide(layerTaskFolders)),
    );
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("does not take the data of Up.computer V1 for T3 Code's", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    editDatabase(
      fixture,
      "UPDATE effect_sql_migrations SET name = 'ProjectionThreadContext' WHERE migration_id = 33",
    );
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        assert.isFalse(yield* offerOf(service));
        assert.equal((yield* service.scan({})).kind, "notFound");
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("tells a damaged folder from one without T3 Code's data", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    const damaged = NodePath.join(fixture.home, "damaged");
    NodeFS.mkdirSync(damaged);
    NodeFS.writeFileSync(NodePath.join(damaged, "state.sqlite"), "not a database");
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        assert.deepEqual(yield* service.scan({ folder: damaged }), {
          kind: "blocked",
          folder: "~/damaged",
          reason: "unreadable",
        });
        // Our own home holds a database of the same name.
        for (const folder of [fixture.folders.fresh, fixture.baseDir]) {
          assert.deepEqual(yield* service.scan({ folder }), {
            kind: "notFound",
            folder,
            picked: true,
          });
        }
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("brings what a thread shows from a fork's source and from T3 Code's v1 tables", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    yield* inT3Code(
      fixture,
      Effect.gen(function* () {
        const sourceId = ThreadId.make("source");
        yield* writeThreads([
          thread("source", "fresh"),
          run("source", "completed"),
          item("source", 1, {
            type: "assistant_message",
            runId: RunId.make("source:run:1"),
            messageId: MessageId.make("source:answer"),
            text: "Said before the fork",
            streaming: false,
          }),
          thread("fork", "fresh", {
            lineage: {
              parentThreadId: sourceId,
              relationshipToParent: "fork",
              rootThreadId: sourceId,
            },
            forkedFrom: {
              type: "run",
              threadId: sourceId,
              runId: RunId.make("source:run:1"),
            },
          }),
          userMessage("fork", 1, "Said in the fork"),
          thread("upgraded", "fresh", { historyOrigin: "v1_import" }),
        ]);
        const sql = yield* SqlClient.SqlClient;
        yield* sql`
          INSERT INTO projection_thread_messages
            (message_id, thread_id, role, text, is_streaming, created_at, updated_at)
          VALUES ('upgraded:1', 'upgraded', 'user', 'Not opened since v1', 0, ${AT}, ${AT})
        `;
      }),
    );
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        assert.equal((yield* importAll(service)).kind, "done");
        const projections = yield* ProjectionStore.ProjectionStoreV2;
        const textsOf = (sourceId: string) =>
          projections
            .getThreadProjection(importedThreadId(sourceId))
            .pipe(Effect.map(({ messages }) => messages.map(({ text }) => text)));
        assert.deepEqual(yield* textsOf("fork"), ["Said before the fork", "Said in the fork"]);
        assert.deepEqual(yield* textsOf("upgraded"), ["Not opened since v1"]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("skips a thread it cannot read and imports the rest", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    editDatabase(
      fixture,
      `UPDATE orchestration_v2_projection_turn_items
       SET payload_json = json_remove(payload_json, '$.text') WHERE thread_id = 'settled'`,
    );
    const job = yield* runServer(fixture, importAll);
    assert.deepInclude(job.kind === "done" ? job.result : {}, { threads: 2, failedThreads: 1 });
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("writes nothing when the disk has no room", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    let free = PLENTY();
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        const scan = yield* service.scan({});
        free = 1;
        yield* service.start(everything(scan));
        const job = yield* jobOf(service);
        assert.deepInclude(job, { kind: "failed", reason: "diskFull" });
        assert.isAbove((job.kind === "failed" && job.neededBytes) || 0, 0);
        yield* service.clear;
        // Looking is not importing: it leaves no failed import behind.
        assert.equal((yield* service.scan({})).kind, "diskFull");
        assert.isNull(Option.getOrThrow(yield* Stream.runHead(service.watch)).job);
        const projects = yield* ProjectService.ProjectService;
        assert.deepEqual(yield* projects.listShells(), []);
      }),
      { freeBytes: () => free },
    );
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("keeps whole threads when stopped, and goes on from there", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    const writing = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        yield* service.start(everything(yield* service.scan({})));
        yield* Deferred.await(writing);
        const stop = yield* Effect.forkChild(service.stop, { startImmediately: true });
        yield* Deferred.succeed(release, undefined);
        yield* Fiber.join(stop);
        assert.deepEqual(yield* jobOf(service), { kind: "stopped", done: 1, total: 3 });
        assert.isTrue(yield* offerOf(service));

        const rest = yield* importAll(service);
        assert.deepInclude(rest.kind === "done" ? rest.result : {}, { threads: 2 });
      }),
      {
        beforeWrite: Deferred.succeed(writing, undefined).pipe(
          Effect.andThen(Deferred.await(release)),
        ),
      },
    );
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("says after a restart that the import was cut off", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    const writing = yield* Deferred.make<void>();
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        yield* service.start(everything(yield* service.scan({})));
        yield* Deferred.await(writing);
      }),
      { beforeWrite: Deferred.succeed(writing, undefined) },
    );
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        assert.deepEqual(yield* jobOf(service), { kind: "failed", reason: "interrupted" });
        yield* service.clear;
        assert.equal((yield* importAll(service)).kind, "done");
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);

it.effect("does not offer the import again once it was dismissed", () =>
  Effect.gen(function* () {
    const fixture = yield* makeFixture();
    yield* runServer(
      fixture,
      Effect.fn(function* (service) {
        assert.isTrue(yield* offerOf(service));
        yield* service.dismiss;
        assert.isFalse(yield* offerOf(service));
      }),
    );
    assert.isFalse(yield* runServer(fixture, offerOf));
  }).pipe(Effect.scoped, Effect.provide(layerServices)),
);
