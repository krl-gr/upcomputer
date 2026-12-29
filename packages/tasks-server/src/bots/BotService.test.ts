import { assert, it } from "@effect/vitest";
import { EnvironmentId, MessageId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts/orchestrationV2";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { serializeAssistantCitation } from "@t3tools/shared/assistantCitations";
import { ATTACHMENT_ONLY_BOOTSTRAP_PROMPT } from "@t3tools/shared/composerContextReferences";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import {
  BOT_MEMORY_CONTEXT_BUDGET,
  botMemoryContext,
  TaskAgentId,
  TaskAgentRunId,
  TaskId,
  TaskTag,
  type TaskChange,
} from "@t3tools/tasks-contracts/v1";
import * as SecureRandom from "effect/crypto/SecureRandom";
import type * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import {
  AnalyticsService,
  ManagedProjectFolders,
  ProjectStoreV2,
  runExperimentalFeatureMigrations,
  ThreadManagementService,
  ThreadWorkspaceError,
  ThreadWorkspaceService,
} from "../../../../apps/server/src/extensionApi.ts";
import {
  BackgroundNotices,
  layer as BackgroundNoticesLayer,
} from "../../../../apps/server/src/background/BackgroundNotices.ts";
import { runMigrations } from "../../../../apps/server/src/persistence/Migrations.ts";
import type { TurnContextInput } from "../../../../apps/server/src/orchestration-v2/TurnContext.ts";
import { TaskAgentService } from "../agents/TaskAgentService.ts";
import { TASK_MIGRATION_CONTRIBUTION } from "../persistence/migrations/index.ts";
import { TaskRepository } from "../persistence/TaskRepository.ts";
import { TaskRepositoryLive } from "../persistence/TaskRepositoryLive.ts";
import { BotService, layer as BotServiceLayer, type MemoryPage } from "./BotService.ts";

const timestamp = "2026-10-23T10:00:00.000Z";
interface Dispatched {
  readonly type: string;
  readonly modelSelection?: unknown;
  readonly title?: string | undefined;
  readonly regenerateTitle?: boolean | undefined;
  readonly runtimeMode?: string | undefined;
  readonly threadId?: string | undefined;
  readonly notification?:
    | { readonly summary: string; readonly source: { readonly kind: string } }
    | undefined;
}
const project = ProjectId.make("project-bot");
const firstUses: Array<unknown> = [];
const modelSelection = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
const config = { role: "Assistant", modelSelection, instructions: "Help." };
const botId = TaskAgentId.make("bot:seeded");
const botThread = ThreadId.make("bot-chat:seeded");
const plainThread = ThreadId.make("thread-plain");
const taskThread = ThreadId.make("thread-task-run");
/** Ordinary chats someone tries to turn into a bot. */
const busyChat = ThreadId.make("thread-busy");
const archivedChat = ThreadId.make("thread-archived");
const adoptable = { [busyChat]: true, [archivedChat]: true };
/** The No project project, whose chats each work in a folder of their own. */
const scratch = ProjectId.make("project-scratch");
/** What a test changed about a chat; workspace moves change it as the server would. */
interface ChatState {
  readonly projectId: ProjectId;
  readonly worktreePath: string | null;
}

/**
 * A bot service on a fresh task database. Thread dispatches wait on `gate`, so a test can hold
 * a bot save inside the service while it starts turns.
 */
const harness = Effect.gen(function* () {
  const entered = yield* Deferred.make<void>();
  const gate = yield* Deferred.make<void>();
  const dispatched: Array<Dispatched> = [];
  /** Every thread command as it is dispatched, for a test to wait on. */
  const sent = yield* Queue.unbounded<Dispatched>();
  /** Thread commands of these types fail, as when the chat cannot be written. */
  const failing = new Set<string>();
  const domainEvents = yield* Queue.unbounded<OrchestrationV2DomainEvent, Cause.Done>();
  const chats = new Map<ThreadId, ChatState>();
  /** Chats with a turn under way. */
  const running = new Set<ThreadId>([busyChat]);
  /** Models of the messages queued in a running chat. */
  const queuedModels = new Map<ThreadId, ReadonlyArray<typeof modelSelection>>();
  /** Folders that exist on disk. */
  const folders = new Set<string>();
  const workspaceMoves: Array<{ readonly threadId: ThreadId; readonly projectId: ProjectId }> = [];
  /** Why workspace moves are refused, as while a checkpoint is still being saved. */
  const moveRefusal: { reason: string | null } = { reason: null };
  const threads = Layer.mock(ThreadManagementService)({
    streamDomainEvents: Stream.fromQueue(domainEvents),
    hasReceipt: () => Effect.succeed(false),
    dispatch: (command) =>
      failing.has(command.type)
        ? Effect.fail(new Error("The chat could not be written.") as never)
        : Deferred.succeed(entered, void dispatched.push(command)).pipe(
            Effect.andThen(Queue.offer(sent, command)),
            Effect.andThen(Deferred.await(gate)),
            Effect.as({} as never),
          ),
    getThreadRecords: (threadId: ThreadId) =>
      Effect.succeed({
        thread: {
          id: threadId,
          title: "Saved bot",
          projectId: project,
          modelSelection,
          deletedAt: null,
          worktreePath: null,
          ...chats.get(threadId),
          ...(threadId in adoptable
            ? {
                archivedAt: threadId === archivedChat ? timestamp : null,
                sidebarHidden: false,
                lineage: { relationshipToParent: null },
                worktreePath: null,
              }
            : {}),
        },
        runs: running.has(threadId)
          ? [
              { status: "running", modelSelection },
              ...(queuedModels.get(threadId) ?? []).map((queued) => ({
                status: "queued",
                modelSelection: queued,
              })),
            ]
          : [],
        runtimeRequests: [],
      } as never),
  });
  const database = Layer.effectDiscard(
    runMigrations().pipe(
      Effect.andThen(runExperimentalFeatureMigrations([TASK_MIGRATION_CONTRIBUTION])),
    ),
  ).pipe(Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })));
  const services = BotServiceLayer.pipe(
    Layer.provideMerge(BackgroundNoticesLayer),
    Layer.provideMerge(TaskRepositoryLive),
    Layer.provideMerge(database),
    Layer.provide(threads),
    Layer.provide(
      Layer.mock(AnalyticsService)({
        enabled: true,
        sessionId: undefined,
        recordMilestone: (event) => Effect.sync(() => void firstUses.push(event)),
      }),
    ),
    Layer.provide(
      Layer.mock(ManagedProjectFolders)({
        isScratchProject: (projectId) => Effect.succeed(projectId === scratch),
        namedProjectsRoot: "/projects",
      }),
    ),
    Layer.provide(
      Layer.mock(ThreadWorkspaceService)({
        moveWorkspace: ({ threadId, target }) =>
          Effect.suspend(() => {
            if (moveRefusal.reason !== null)
              return Effect.fail(new ThreadWorkspaceError({ reason: moveRefusal.reason }));
            const projectId = target.type === "project" ? target.projectId : scratch;
            const worktreePath = projectId === scratch ? `/scratch/${threadId}` : null;
            workspaceMoves.push({ threadId, projectId });
            chats.set(threadId, { projectId, worktreePath });
            return Effect.succeed({ projectId, cwd: worktreePath ?? `/projects/${projectId}` });
          }),
      }),
    ),
    Layer.provide(FileSystem.layerNoop({ exists: (path) => Effect.succeed(folders.has(path)) })),
    Layer.provide(Layer.mock(ProjectStoreV2)({ getShell: () => Effect.succeedSome({} as never) })),
    Layer.provide(
      Layer.mock(TaskAgentService)({
        scheduleTaskChanged: () => Effect.void,
        scheduleAgentChanged: () => Effect.void,
      }),
    ),
    Layer.provide(
      Layer.succeed(
        SecureRandom.SecureRandom,
        SecureRandom.make((size) => new Uint8Array(size)),
      ),
    ),
  );
  return {
    entered,
    gate,
    dispatched,
    sent,
    failing,
    domainEvents,
    chats,
    running,
    queuedModels,
    folders,
    workspaceMoves,
    moveRefusal,
    services,
  };
});

const seedBot = Effect.gen(function* () {
  const repository = yield* TaskRepository;
  const sql = yield* SqlClient.SqlClient;
  yield* repository.upsertAgent({
    id: botId,
    projectId: null,
    name: "Seeded bot",
    enabled: true,
    startStatuses: ["To Do"],
    startTags: [],
    startRunStatuses: [],
    config,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
    runOn: null,
  });
  yield* sql`INSERT INTO bots (agent_id, thread_id, project_id, allowed_projects_json, adopted)
    VALUES (${botId}, ${botThread}, ${project}, ${JSON.stringify([project])}, 0)`;
});

/** A run of an ordinary task agent, so its thread resolves through the run lookup. */
const seedTaskRun = Effect.gen(function* () {
  const repository = yield* TaskRepository;
  const agentId = TaskAgentId.make("plain-agent");
  const taskId = TaskId.make("task-plain");
  yield* repository.upsertAgent({
    id: agentId,
    projectId: project,
    name: "Plain agent",
    enabled: true,
    startStatuses: ["To Do"],
    startTags: [],
    startRunStatuses: [],
    config,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
    runOn: null,
  });
  yield* repository.upsert({
    id: taskId,
    projectId: project,
    title: "Plain task",
    description: "",
    output: null,
    status: "To Do",
    priority: null,
    createdBy: "test",
    assigneeAgentRunId: null,
    sourceThreadId: null,
    sourceRunId: null,
    metadata: null,
    tags: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  });
  yield* repository.createAgentRun({
    id: TaskAgentRunId.make("run-plain"),
    taskId,
    agentId,
    threadId: taskThread,
    modelSelection,
    status: "running",
    startedAt: timestamp,
    completedAt: null,
    triggerRunId: null,
    continuesRunId: null,
    remoteEnvironmentId: null,
    remoteThreadId: null,
  });
});

let messages = 0;
const turn = (
  threadId: ThreadId,
  text: string,
  createdBy: TurnContextInput["createdBy"] = "user",
): TurnContextInput => ({
  threadId,
  projectId: project,
  messageId: MessageId.make(`message-${++messages}`),
  text,
  createdBy,
});

type Services = BotService | TaskRepository | SqlClient.SqlClient | BackgroundNotices;
const run = <A, E>(body: Effect.Effect<A, E, Services>) =>
  Effect.gen(function* () {
    const { services } = yield* harness;
    return yield* body.pipe(Effect.provide(services));
  });

/** Like `run`, with thread commands going through at once and recorded. */
const runRecorded = <A, E>(
  body: (
    dispatched: ReadonlyArray<Dispatched>,
    failing: Set<string>,
  ) => Effect.Effect<A, E, Services>,
) =>
  Effect.gen(function* () {
    const { gate, dispatched, failing, services } = yield* harness;
    yield* Deferred.succeed(gate, undefined);
    return yield* body(dispatched, failing).pipe(Effect.provide(services));
  });
const noticeList = Effect.flatMap(BackgroundNotices, (notices) => notices.list);

const newBot = (runtimeMode?: "approval-required" | "full-access") => ({
  id: TaskAgentId.make("bot:new"),
  projectId: project,
  allowedProjectIds: [project],
  name: "New bot",
  config: runtimeMode === undefined ? config : { ...config, runtimeMode },
});
const runtimeModes = (dispatched: ReadonlyArray<Dispatched>) =>
  dispatched.flatMap((command) => (command.runtimeMode === undefined ? [] : [command.runtimeMode]));

it.effect("threads that belong to no bot get no context, also with no bots at all", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      assert.deepStrictEqual(yield* bots.context(turn(plainThread, "remember: x")), { text: "" });
      yield* seedBot;
      yield* seedTaskRun;
      for (const threadId of [plainThread, taskThread])
        assert.deepStrictEqual(yield* bots.context(turn(threadId, "remember: x")), { text: "" });
      assert.include((yield* bots.context(turn(botThread, "Hello"))).text, "<upcomputer_bot>");
    }),
  ),
);

it.effect("bot context describes the bot by its instructions, not the hidden stored role", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const { text } = yield* bots.context(turn(botThread, "Hello"));
      assert.include(text, "Instructions:\nHelp.");
      assert.notInclude(text, config.role);
    }),
  ),
);

it.effect("turn starts never wait on a bot save, in bot chats or anywhere else", () =>
  Effect.gen(function* () {
    const { entered, gate, services } = yield* harness;
    yield* Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      yield* seedTaskRun;
      // The save stops inside its first thread dispatch, holding the bot write lock.
      const saving = yield* bots
        .save({
          id: TaskAgentId.make("bot:new"),
          projectId: project,
          allowedProjectIds: [project],
          name: "New bot",
          config,
        })
        .pipe(Effect.forkChild);
      yield* Deferred.await(entered);
      for (const threadId of [plainThread, taskThread]) {
        const context = yield* bots.context(turn(threadId, "Hello"));
        assert.deepStrictEqual(context, { text: "" });
      }
      const botTurn = yield* bots.context(turn(botThread, "remember: user likes tea"));
      assert.isDefined(botTurn.marker);
      assert.deepStrictEqual(
        (yield* bots.memory(botId)).map((entry) => entry.text),
        ["user likes tea"],
      );
      yield* Deferred.succeed(gate, undefined);
      assert.equal((yield* Fiber.join(saving)).agent.name, "New bot");
    }).pipe(Effect.provide(services));
  }),
);

it.effect("a failed bot lookup does not stop the turn, and a known bot chat says so", () =>
  runRecorded(() =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const sql = yield* SqlClient.SqlClient;
      yield* seedBot;
      // Restoring the chats is what tells the service which threads are bot chats.
      yield* bots.recover;
      yield* sql`ALTER TABLE bots RENAME TO bots_unreadable`;
      assert.deepStrictEqual(yield* bots.context(turn(plainThread, "Hello")), { text: "" });
      const { text, notice } = yield* bots.context(turn(botThread, "Hello"));
      assert.equal(text, "");
      assert.equal(notice?.code, "bot_context_unavailable");
      assert.equal(notice?.title, "Bot memory not loaded");
      assert.equal(
        notice?.message,
        "Couldn't load Seeded bot's memory and instructions for this message, so it replied as a plain chat. Send it again.",
      );
      assert.include(notice?.detail ?? "", "no such table: bots");
    }),
  ),
);

it.effect("a bot chat in another project stops the turn, and moves only to its bot's project", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const other = ProjectId.make("project-other");
      assert.deepStrictEqual(
        yield* Effect.forEach(
          [
            { threadId: botThread, projectId: other },
            { threadId: botThread, projectId: project },
            { threadId: plainThread, projectId: other },
          ],
          bots.projectMoveRefusal,
        ),
        [
          "A bot's chat stays in the bot's working project. Change it in the bot's settings.",
          null,
          null,
        ],
      );
      const moved = { ...turn(botThread, "Hello"), projectId: other };
      const refusal = yield* Effect.flip(bots.context(moved));
      assert.equal(refusal._tag, "TurnContextRefusal");
      assert.deepInclude(refusal, {
        code: "bot_project_changed",
        title: "Bot project changed",
        message:
          "Seeded bot's chat is in a project it isn't set up for. Open the bot's settings and choose its working project again.",
      });
      // A bot saved before it had one project may still list others; its runs stay in its own.
      const sql = yield* SqlClient.SqlClient;
      const repository = yield* TaskRepository;
      yield* sql`UPDATE bots SET allowed_projects_json = ${JSON.stringify([project, other])}`;
      const task = yield* bots.assign({
        agentId: botId,
        requestId: "request-1",
        title: "Background",
        description: "",
      });
      yield* repository.createAgentRun({
        id: TaskAgentRunId.make("run-bot"),
        taskId: task.id,
        agentId: botId,
        threadId: taskThread,
        modelSelection,
        status: "running",
        startedAt: timestamp,
        completedAt: null,
        triggerRunId: null,
        continuesRunId: null,
        remoteEnvironmentId: null,
        remoteThreadId: null,
      });
      const elsewhere = yield* Effect.flip(
        bots.context({ ...turn(taskThread, "Work"), projectId: other }),
      );
      assert.equal(elsewhere._tag, "TurnContextRefusal");
      assert.equal(elsewhere.code, "bot_project_unavailable");
    }),
  ),
);

it.effect("one unreadable bot does not keep the others' chats from being restored", () =>
  runRecorded((dispatched) =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const sql = yield* SqlClient.SqlClient;
      const repository = yield* TaskRepository;
      yield* seedBot;
      const broken = TaskAgentId.make("bot:broken");
      yield* repository.upsertAgent({
        id: broken,
        projectId: null,
        name: "Broken bot",
        enabled: true,
        startStatuses: ["To Do"],
        startTags: [],
        startRunStatuses: [],
        config,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: null,
        runOn: null,
      });
      // Listed first, so the old code stopped before restoring the seeded bot.
      yield* sql`INSERT INTO bots (agent_id, thread_id, project_id, allowed_projects_json, adopted)
        VALUES (${broken}, ${"bot-chat:broken"}, ${project}, ${"not json"}, 0)`;
      yield* sql`UPDATE bots SET rowid = rowid + 100 WHERE agent_id = ${botId}`;
      yield* bots.recover;
      assert.isTrue(
        dispatched.some(
          (command) => command.type === "thread.create" && command.threadId === botThread,
        ),
      );
      const notice = (yield* noticeList).find((entry) => entry.area === "bots");
      assert.deepInclude(notice, {
        id: "bots:restore:bot:broken",
        title: "Bot chat not restored",
        message:
          "Couldn't restore Broken bot's chat: its saved settings are damaged. Open the bot's settings and save it again.",
        link: { label: "Open settings", path: "/bots?bot=bot%3Abroken" },
      });
      // Its settings still open, and saving them again repairs the bot and clears the notice.
      assert.include(
        (yield* bots.list).map((bot) => bot.agent.name),
        "Broken bot",
      );
      yield* bots.save({
        id: broken,
        projectId: project,
        allowedProjectIds: [project],
        name: "Broken bot",
        config,
      });
      yield* bots.recover;
      assert.isUndefined((yield* noticeList).find((entry) => entry.area === "bots"));
    }),
  ),
);

it.effect("only a person's message that starts with remember and a colon saves memory", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const saved = Effect.map(bots.memory(botId), (entries) => entries.map((entry) => entry.text));
      yield* bots.context(turn(botThread, "Remember when we fixed the build?"));
      yield* bots.context(turn(botThread, "remember the deploy failing yesterday?"));
      yield* bots.context(turn(botThread, "Remember: agent fact", "agent"));
      yield* bots.context(turn(botThread, "Remember: system fact", "system"));
      assert.deepStrictEqual(yield* saved, []);
      yield* bots.context(turn(botThread, "remember: user likes tea"));
      assert.deepStrictEqual(yield* saved, ["user likes tea"]);
      yield* bots.context(turn(botThread, "Запомни : ключ в ящике"));
      assert.sameMembers(yield* saved, ["user likes tea", "ключ в ящике"]);
    }),
  ),
);

it.effect(
  "a bot whose agent keeps its memory gets none of Up.computer's, switching either way",
  () =>
    runRecorded(() =>
      Effect.gen(function* () {
        const bots = yield* BotService;
        const repository = yield* TaskRepository;
        yield* seedBot;
        const switches = yield* bots.memoryModeChanges.pipe(
          Stream.take(2),
          Stream.runCollect,
          Effect.forkChild({ startImmediately: true }),
        );
        const saved = Effect.map(bots.memory(botId), (entries) =>
          entries.map((entry) => entry.text),
        );
        const seeded = { id: botId, projectId: project, allowedProjectIds: [project], config };
        const save = (memoryMode?: "upcomputer" | "agent") =>
          bots.save({ ...seeded, name: "Seeded bot", ...(memoryMode ? { memoryMode } : {}) });
        yield* bots.context(turn(botThread, "remember: user likes tea"));
        const before = yield* bots.context(turn(botThread, "Hello"));
        assert.include(before.text, "user likes tea");
        assert.equal((yield* bots.list)[0]?.memoryMode, "upcomputer");

        assert.equal((yield* save("agent")).memoryMode, "agent");
        const switched = yield* bots.context({
          ...turn(botThread, "Remember: user likes coffee"),
          deliveredMarker: before.marker!,
        });
        // The whole block again, so the conversation drops the snapshot it holds.
        assert.isUndefined(switched.update);
        assert.include(switched.text, "<upcomputer_bot>");
        assert.include(switched.text, "you manage your own memory");
        assert.include(switched.text, "Instructions:\nHelp.");
        for (const absent of [
          "user likes tea",
          "bot_remember",
          "bot_memory",
          "memory snapshot follows",
        ])
          assert.notInclude(switched.text, absent);
        // The line reaches the agent as text; the saved facts stay.
        assert.deepStrictEqual(yield* saved, ["user likes tea"]);
        const next = yield* bots.context({
          ...turn(botThread, "Hi"),
          deliveredMarker: switched.marker!,
        });
        assert.equal(next.update, "");
        // A save that leaves the mode out keeps it.
        assert.equal((yield* save()).memoryMode, "agent");
        const task = yield* bots.assign({
          agentId: botId,
          requestId: "request-1",
          title: "Background",
          description: "",
        });
        yield* repository.createAgentRun({
          id: TaskAgentRunId.make("run-bot"),
          taskId: task.id,
          agentId: botId,
          threadId: taskThread,
          modelSelection,
          status: "running",
          startedAt: timestamp,
          completedAt: null,
          triggerRunId: null,
          continuesRunId: null,
          remoteEnvironmentId: null,
          remoteThreadId: null,
        });
        const background = (yield* bots.context(turn(taskThread, "Work"))).text;
        assert.include(background, "you manage your own memory");
        assert.notInclude(background, "bot_remember");
        assert.notInclude(background, "user likes tea");
        assert.notInclude(background, "memory is read-only");
        const refused = yield* bots.extract(botId, "request-1").pipe(Effect.flip);
        assert.include(refused.message, "manages its own memory");

        assert.equal((yield* save("upcomputer")).memoryMode, "upcomputer");
        const back = yield* bots.context({
          ...turn(botThread, "Hello"),
          deliveredMarker: next.marker!,
        });
        assert.isUndefined(back.update);
        assert.include(back.text, "user likes tea");
        assert.include(back.text, "use bot_remember");
        const after = yield* bots.context({
          ...turn(botThread, "Hi"),
          deliveredMarker: back.marker!,
        });
        assert.equal(after.update, "");
        assert.lengthOf(yield* Fiber.join(switches), 2);
      }),
    ),
);

it.effect("a new bot and its chat get full access, like a new thread", () =>
  runRecorded((dispatched) =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const bot = yield* bots.save(newBot());
      assert.equal(bot.agent.config.runtimeMode, "full-access");
      assert.deepStrictEqual(runtimeModes(dispatched), ["full-access"]);
    }),
  ),
);

it.effect("a bot saved before permissions were stored recovers its chat with full access", () =>
  runRecorded((dispatched) =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      yield* bots.recover;
      assert.deepStrictEqual(
        dispatched.flatMap((command) =>
          command.type === "thread.create" ? [[command.type, command.runtimeMode]] : [],
        ),
        [["thread.create", "full-access"]],
      );
    }),
  ),
);

it.effect("an explicit Supervised choice is kept, and a changed one moves the chat", () =>
  runRecorded((dispatched) =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const created = yield* bots.save(newBot("approval-required"));
      assert.equal(created.agent.config.runtimeMode, "approval-required");
      // Another settings save sends the stored config back unchanged.
      const resaved = yield* bots.save({ ...newBot(), config: created.agent.config });
      assert.equal(resaved.agent.config.runtimeMode, "approval-required");
      // The mock has no command receipts, so every save sends the chat's create again.
      const modeChanges = () =>
        runtimeModes(dispatched.filter((command) => command.type === "thread.runtime-mode.set"));
      assert.deepStrictEqual(new Set(runtimeModes(dispatched)), new Set(["approval-required"]));
      assert.deepStrictEqual(modeChanges(), []);
      yield* bots.save(newBot("full-access"));
      assert.deepStrictEqual(modeChanges(), ["full-access"]);
    }),
  ),
);

it.effect("a model picked in the chat stays until the bot's model setting changes", () =>
  runRecorded((dispatched) =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const newer = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.5" };
      const modelChanges = () =>
        dispatched.flatMap((command) =>
          command.type === "thread.model-selection.set" ? [command.modelSelection] : [],
        );
      // The mock chat stays on gpt-5.4, as if picked in its composer after each save.
      const created = yield* bots.save({
        ...newBot(),
        config: { ...config, modelSelection: newer },
      });
      assert.deepStrictEqual(modelChanges(), [newer]);
      yield* bots.save({ ...newBot(), config: { ...created.agent.config, instructions: "Hi." } });
      assert.deepStrictEqual(modelChanges(), [newer]);
      yield* bots.save({ ...newBot(), config: { ...created.agent.config, modelSelection } });
      yield* bots.save({ ...newBot(), config: { ...created.agent.config, modelSelection: newer } });
      assert.deepStrictEqual(modelChanges(), [newer, newer]);
    }),
  ),
);

it.effect("a busy bot's model on another provider is saved, and its chat gets it when idle", () =>
  Effect.gen(function* () {
    const { gate, dispatched, failing, domainEvents, running, services } = yield* harness;
    yield* Deferred.succeed(gate, undefined);
    yield* Effect.gen(function* () {
      const bots = yield* BotService;
      const repository = yield* TaskRepository;
      const sql = yield* SqlClient.SqlClient;
      const id = TaskAgentId.make("bot:busy");
      const claude = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "opus" };
      // The bot is set to Claude; its running chat was switched to Codex in the composer.
      const saved = { ...config, modelSelection: claude, runtimeMode: "full-access" as const };
      yield* repository.upsertAgent({
        id,
        projectId: null,
        name: "Busy bot",
        enabled: true,
        startStatuses: ["To Do"],
        startTags: [],
        startRunStatuses: [],
        config: saved,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: null,
        runOn: null,
      });
      yield* sql`INSERT INTO bots (agent_id, thread_id, project_id, allowed_projects_json, adopted)
        VALUES (${id}, ${busyChat}, ${project}, ${JSON.stringify([project])}, 0)`;
      const save = (changes: Partial<typeof saved>) =>
        bots.save({ ...newBot(), id, name: "Busy bot", config: { ...saved, ...changes } });
      yield* save({ instructions: "Be brief." });
      const sonnet = { ...claude, model: "sonnet" };
      const switches = () =>
        dispatched.flatMap((command) =>
          command.type === "thread.model-selection.set" ? [command.modelSelection] : [],
        );
      const saving = yield* save({ modelSelection: sonnet });
      assert.deepStrictEqual(saving.agent.config.modelSelection, sonnet);
      assert.isTrue(saving.modelPending);
      // Saving another field meanwhile neither fails nor forgets the switch.
      assert.isTrue(
        (yield* save({ modelSelection: sonnet, instructions: "Be brief." })).modelPending,
      );
      yield* bots.recover;
      assert.deepStrictEqual(switches(), []);
      const ended = {
        type: "run.updated",
        threadId: busyChat,
        payload: { status: "completed" },
      } as unknown as OrchestrationV2DomainEvent;
      // Another turn was queued, so the first one's end changes nothing.
      yield* Queue.offer(domainEvents, ended);
      yield* Queue.end(domainEvents);
      yield* bots.followChats;
      assert.isTrue((yield* bots.get(id)).modelPending);
      running.delete(busyChat);
      // A switch that still fails stays pending, so the next save or turn retries it.
      failing.add("thread.model-selection.set");
      assert.isTrue((yield* save({ modelSelection: sonnet })).modelPending);
      failing.clear();
      yield* bots.recover;
      assert.isFalse((yield* bots.get(id)).modelPending);
      assert.deepStrictEqual(switches(), [sonnet]);
    }).pipe(Effect.provide(services));
  }),
);

it.effect("a bot's chat switches to its pending model when its turn ends", () =>
  Effect.gen(function* () {
    const { gate, dispatched, domainEvents, running, services } = yield* harness;
    yield* Deferred.succeed(gate, undefined);
    yield* Effect.gen(function* () {
      const bots = yield* BotService;
      const created = yield* bots.save(newBot());
      const claude = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "opus" };
      running.add(created.threadId);
      yield* bots.save({
        ...newBot(),
        config: { ...created.agent.config, modelSelection: claude },
      });
      running.delete(created.threadId);
      for (const status of ["running", "completed", "completed"])
        yield* Queue.offer(domainEvents, {
          type: "run.updated",
          threadId: created.threadId,
          payload: { status },
        } as unknown as OrchestrationV2DomainEvent);
      yield* Queue.end(domainEvents);
      yield* bots.followChats;
      assert.isFalse((yield* bots.get(created.agent.id)).modelPending);
      assert.deepStrictEqual(
        dispatched.flatMap((command) =>
          command.type === "thread.model-selection.set" ? [command.modelSelection] : [],
        ),
        [claude],
      );
    }).pipe(Effect.provide(services));
  }),
);

it.effect("a model switch that keeps failing does not hold back the bot's other settings", () =>
  runRecorded((dispatched, failing) =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const created = yield* bots.save(newBot("full-access"));
      const claude = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "opus" };
      const switched = { ...created.agent.config, modelSelection: claude };
      failing.add("thread.model-selection.set");
      // The save that changes the model says why the chat cannot take it.
      yield* Effect.flip(bots.save({ ...newBot(), config: switched }));
      const saved = yield* bots.save({
        ...newBot(),
        config: { ...switched, runtimeMode: "approval-required" },
      });
      assert.isTrue(saved.modelPending);
      assert.deepStrictEqual(runtimeModes(dispatched).slice(-1), ["approval-required"]);
      // Changed together with the model, permissions reach the chat even when the model cannot.
      const count = dispatched.length;
      yield* Effect.flip(
        bots.save({
          ...newBot(),
          config: {
            ...switched,
            modelSelection: { ...claude, model: "sonnet" },
            runtimeMode: "full-access",
          },
        }),
      );
      assert.deepStrictEqual(runtimeModes(dispatched.slice(count)).slice(-1), ["full-access"]);
    }),
  ),
);

it.effect("clients that read a bot during a model switch are told when it is done", () =>
  runRecorded(() =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const repository = yield* TaskRepository;
      const created = yield* bots.save(newBot());
      const seen: Array<boolean | undefined> = [];
      yield* repository.changes.pipe(
        Stream.runForEach(() =>
          bots.get(created.agent.id).pipe(Effect.map((bot) => void seen.push(bot.modelPending))),
        ),
        Effect.forkChild({ startImmediately: true }),
      );
      yield* bots.save({
        ...newBot(),
        config: {
          ...created.agent.config,
          modelSelection: { ...modelSelection, model: "gpt-5.5" },
        },
      });
      yield* Effect.yieldNow;
      assert.isFalse(seen.at(-1));
    }),
  ),
);

it.effect("only a model picked in the chat later wins over a bot's pending model", () => {
  const claude = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "opus" };
  const cursor = { instanceId: ProviderInstanceId.make("cursor"), model: "auto" };
  /** Whether a busy bot's change to Claude still waits after the chat's own model changed. */
  const waitsAfter = (selection: typeof modelSelection, driver?: string) =>
    Effect.gen(function* () {
      const { gate, domainEvents, running, queuedModels, services } = yield* harness;
      yield* Deferred.succeed(gate, undefined);
      return yield* Effect.gen(function* () {
        const bots = yield* BotService;
        const { agent, threadId } = yield* bots.save(newBot());
        running.add(threadId);
        // Queued before the setting changes, so its model is the older choice.
        queuedModels.set(threadId, [cursor]);
        yield* bots.save({ ...newBot(), config: { ...agent.config, modelSelection: claude } });
        yield* Queue.offer(domainEvents, {
          type: "thread.provider-switched",
          threadId,
          ...(driver === undefined ? {} : { driver }),
          payload: { modelSelection: selection },
        } as unknown as OrchestrationV2DomainEvent);
        yield* Queue.end(domainEvents);
        yield* bots.followChats;
        return (yield* bots.get(agent.id)).modelPending;
      }).pipe(Effect.provide(services));
    });
  return Effect.gen(function* () {
    assert.isFalse(yield* waitsAfter({ ...cursor, model: "composer" }));
    assert.isTrue(yield* waitsAfter(cursor));
    // The provider corrected the model it runs.
    assert.isTrue(yield* waitsAfter({ ...modelSelection, model: "gpt-5.4-fallback" }, "codex"));
  });
});

it.effect("the bot chat delegates through task agents; a background run does not", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const chat = (yield* bots.context(turn(botThread, "Hello"))).text;
      // agent_search lists the bot too, so the prompt keeps it apart from other agents.
      assert.include(chat, `You are the bot Seeded bot, agent id ${botId}.`);
      assert.include(chat, 'but you are not "another agent"');
      assert.include(chat, "- Another task agent: ");
      assert.include(chat, "call task_context first");
      assert.include(chat, "Pick a suitable enabled agent other than you and task_create");
      assert.include(chat, "leave runtimeMode out so it runs with full access");
      assert.include(
        chat,
        `- Your own background work: bot_assign, or a To Do task with your own tag bot:${botId}.`,
      );
      assert.include(chat, "Tell the user plainly that you are doing it yourself");
      const repository = yield* TaskRepository;
      const task = yield* bots.assign({
        agentId: botId,
        requestId: "request-1",
        title: "Background",
        description: "",
      });
      yield* repository.createAgentRun({
        id: TaskAgentRunId.make("run-bot"),
        taskId: task.id,
        agentId: botId,
        threadId: taskThread,
        modelSelection,
        status: "running",
        startedAt: timestamp,
        completedAt: null,
        triggerRunId: null,
        continuesRunId: null,
        remoteEnvironmentId: null,
        remoteThreadId: null,
      });
      const background = (yield* bots.context(turn(taskThread, "Work"))).text;
      assert.notInclude(background, "task_create");
      assert.include(background, "This is a background task run");
    }),
  ),
);

it.effect("bot_assign tasks report to the bot chat and count in its run counts", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      const repository = yield* TaskRepository;
      yield* seedBot;
      const task = yield* bots.assign({
        agentId: botId,
        requestId: "request-1",
        title: "Background",
        description: "",
      });
      const stored = yield* repository.getById({ id: task.id });
      assert.isTrue(Option.isSome(stored));
      if (Option.isNone(stored)) return;
      assert.equal(stored.value.sourceThreadId, botThread);
      assert.equal(stored.value.rootThreadId, botThread);
      yield* repository.createAgentRun({
        id: TaskAgentRunId.make("run-bot"),
        taskId: task.id,
        agentId: botId,
        threadId: taskThread,
        modelSelection,
        status: "running",
        startedAt: timestamp,
        completedAt: null,
        triggerRunId: null,
        continuesRunId: null,
        remoteEnvironmentId: null,
        remoteThreadId: null,
      });
      const counts = yield* repository.threadRunCounts({ threadIds: [botThread] });
      assert.deepStrictEqual(counts.threads[0]?.runCounts, [{ status: "running", count: 1 }]);
    }),
  ),
);

it.effect("an archived bot counts its open tasks and takes no new work until unarchived", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      const repository = yield* TaskRepository;
      yield* seedBot;
      const tagged = (id: string, status: string, archivedAt: string | null = null) =>
        repository.upsert({
          id: TaskId.make(id),
          projectId: project,
          title: id,
          description: "",
          output: null,
          status,
          priority: null,
          createdBy: "agent",
          assigneeAgentRunId: null,
          sourceThreadId: null,
          sourceRunId: null,
          metadata: null,
          tags: [TaskTag.make(`bot:${botId}`)],
          createdAt: timestamp,
          updatedAt: timestamp,
          archivedAt,
        });
      yield* tagged("waiting", "To Do");
      yield* tagged("to-verify", "To Verify");
      yield* tagged("needs-you", "Needs You");
      yield* tagged("done", "Done");
      yield* tagged("cancelled", "cancelled");
      yield* tagged("archived", "To Do", timestamp);
      const listed = Effect.map(bots.list, ([bot]) => bot!);
      assert.strictEqual((yield* listed).openTaskCount, 3);

      const archived = yield* bots.setArchived(botId, true);
      assert.isNotNull(archived.agent.archivedAt);
      assert.strictEqual((yield* listed).agent.archivedAt, archived.agent.archivedAt);
      const again = yield* bots.setArchived(botId, true);
      assert.strictEqual(again.agent.archivedAt, archived.agent.archivedAt, "keeps the first time");
      const refused = yield* Effect.flip(
        bots.assign({
          agentId: botId,
          requestId: "while-archived",
          title: "Work",
          description: "",
        }),
      );
      assert.strictEqual(refused.code, "bot_archived");
      assert.isTrue(
        Option.isNone(
          yield* repository.getById({ id: TaskId.make(`bot-task:${botId}:while-archived`) }),
        ),
      );

      const back = yield* bots.setArchived(botId, false);
      assert.isNull(back.agent.archivedAt);
      yield* bots.assign({ agentId: botId, requestId: "back", title: "Work", description: "" });
      assert.strictEqual((yield* listed).openTaskCount, 4);
    }),
  ),
);

it.effect("the computer keeps one order of its bots, new ones last, and tells clients", () =>
  Effect.gen(function* () {
    const { gate, services } = yield* harness;
    yield* Deferred.succeed(gate, undefined);
    yield* Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const added = (name: string) =>
        Effect.map(
          bots.save({ ...newBot(), id: TaskAgentId.make(`bot:${name}`) }),
          (bot) => bot.agent.id,
        );
      const b = yield* added("b");
      const c = yield* added("c");
      const listed = Effect.map(bots.list, (items) =>
        items.map(({ agent, order }) => [agent.id, order]),
      );
      assert.deepStrictEqual(yield* listed, [
        [botId, null],
        [b, null],
        [c, null],
      ]);

      const changed = yield* nextAgentChange;
      yield* bots.setOrder({ agentIds: [c, botId, b], onlyIfUnset: true });
      yield* changed;
      // A second client offers the order it kept itself: the first one stays.
      yield* bots.setOrder({ agentIds: [b, c, botId], onlyIfUnset: true });
      const d = yield* added("d");
      assert.deepStrictEqual(yield* listed, [
        [c, 0],
        [botId, 1],
        [b, 2],
        [d, null],
      ]);

      // A client that has not seen the newest bot yet, and still names a removed one.
      yield* bots.remove(c);
      yield* bots.setOrder({ agentIds: [b, c, botId] });
      assert.deepStrictEqual(yield* listed, [
        [b, 0],
        [botId, 2],
        [d, null],
      ]);
    }).pipe(Effect.provide(services));
  }),
);

it.effect("the bot list names the active runs of every task its chat started", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      const repository = yield* TaskRepository;
      yield* seedBot;
      yield* seedTaskRun;
      const delegated = (id: string) =>
        repository.upsert({
          id: TaskId.make(id),
          projectId: project,
          title: id,
          description: "",
          output: null,
          status: "To Do",
          priority: null,
          createdBy: "agent",
          assigneeAgentRunId: null,
          sourceThreadId: botThread,
          sourceRunId: null,
          metadata: null,
          tags: [],
          createdAt: timestamp,
          updatedAt: timestamp,
          archivedAt: null,
        });
      const agentRun = (id: string, taskId: string, completedAt: string | null) =>
        repository.createAgentRun({
          id: TaskAgentRunId.make(id),
          taskId: TaskId.make(taskId),
          agentId: TaskAgentId.make("plain-agent"),
          threadId: ThreadId.make(`thread-${id}`),
          modelSelection,
          status: completedAt === null ? "running" : "completed",
          startedAt: timestamp,
          completedAt,
          triggerRunId: null,
          continuesRunId: null,
          remoteEnvironmentId: null,
          remoteThreadId: null,
        });
      yield* delegated("task-delegated");
      yield* delegated("task-finished");
      yield* agentRun("run-delegated", "task-delegated", null);
      yield* agentRun("run-finished", "task-finished", timestamp);
      const [listed] = yield* bots.list;
      // Another agent's run of a task from the bot chat: its approvals show on the bot.
      assert.deepStrictEqual(listed?.activeTaskRunThreadIds, [
        ThreadId.make("thread-run-delegated"),
      ]);
    }),
  ),
);

it.effect("the bot list says when an ended run left a question, until the task moves on", () =>
  run(
    Effect.scoped(
      Effect.gen(function* () {
        const bots = yield* BotService;
        const repository = yield* TaskRepository;
        yield* seedBot;
        yield* seedTaskRun;
        const asks = Effect.map(bots.list, ([listed]) => listed?.chatTaskAsks);
        const changes = yield* Queue.unbounded<TaskChange>();
        const subscribed = yield* Deferred.make<void>();
        yield* repository.changes.pipe(
          Stream.runForEach((change) =>
            change.kind === "sync"
              ? Deferred.succeed(subscribed, undefined)
              : Queue.offer(changes, change),
          ),
          Effect.forkScoped,
        );
        yield* Deferred.await(subscribed);
        const id = TaskId.make("task-asks");
        yield* repository.upsert({
          id,
          projectId: project,
          title: "Pick a font",
          description: "",
          output: null,
          status: "In Progress",
          priority: null,
          createdBy: "agent",
          assigneeAgentRunId: null,
          sourceThreadId: botThread,
          sourceRunId: null,
          metadata: null,
          tags: [],
          createdAt: timestamp,
          updatedAt: timestamp,
          archivedAt: null,
        });
        const runId = TaskAgentRunId.make("run-asks");
        yield* repository.createAgentRun({
          id: runId,
          taskId: id,
          agentId: TaskAgentId.make("plain-agent"),
          threadId: ThreadId.make("thread-run-asks"),
          modelSelection,
          status: "running",
          startedAt: timestamp,
          completedAt: null,
          triggerRunId: null,
          continuesRunId: null,
          remoteEnvironmentId: null,
          remoteThreadId: null,
        });
        yield* Queue.takeAll(changes);
        const setStatus = (status: string) =>
          repository
            .update({ id, status, actor: { type: "person" } })
            .pipe(Effect.andThen(Queue.take(changes)));
        // The worker is still at it.
        assert.strictEqual((yield* setStatus("Needs You")).agentsChanged, true);
        assert.strictEqual(yield* asks, false);
        yield* repository.claimAgentRunFinalization({ id: runId, finalizingStatus: "finalizing" });
        yield* repository.finalizeAgentRun({
          id: runId,
          finalizingStatus: "finalizing",
          status: "completed",
          completedAt: timestamp,
          taskId: id,
          releaseAssignment: true,
          events: [],
        });
        assert.strictEqual(yield* asks, true);
        yield* Queue.takeAll(changes);

        // No run changes when the person moves the task on, so the change itself says so.
        assert.strictEqual((yield* setStatus("To Do")).agentsChanged, true);
        assert.strictEqual(yield* asks, false);
        assert.isUndefined((yield* setStatus("Done")).agentsChanged);
      }),
    ),
  ),
);

it.effect("the bot list says whether its chat has tasks, and clients hear when that changes", () =>
  run(
    Effect.scoped(
      Effect.gen(function* () {
        const bots = yield* BotService;
        const repository = yield* TaskRepository;
        yield* seedBot;
        const hasTasks = Effect.map(bots.list, ([listed]) => listed?.chatHasTasks);
        assert.strictEqual(yield* hasTasks, false);
        // Clients refetch the bot list on a runs change, as `botData.tsx` does.
        const changes = yield* Queue.unbounded<TaskChange>();
        const subscribed = yield* Deferred.make<void>();
        yield* repository.changes.pipe(
          Stream.runForEach((change) =>
            change.kind === "sync"
              ? Deferred.succeed(subscribed, undefined)
              : Queue.offer(changes, change),
          ),
          Effect.forkScoped,
        );
        yield* Deferred.await(subscribed);
        const taskId = TaskId.make("task-from-chat");
        yield* repository.upsert({
          id: taskId,
          projectId: project,
          title: "From the chat",
          description: "",
          output: null,
          status: "Backlog",
          priority: null,
          createdBy: "agent",
          assigneeAgentRunId: null,
          sourceThreadId: botThread,
          sourceRunId: null,
          metadata: null,
          tags: [],
          createdAt: timestamp,
          updatedAt: timestamp,
          archivedAt: null,
        });
        const created = yield* Queue.take(changes);
        assert.isTrue(created.runsChanged);
        assert.deepStrictEqual(created.rootThreadIds, [botThread]);
        assert.strictEqual(yield* hasTasks, true);
        yield* repository.deleteTask({ id: taskId });
        const deleted = yield* Queue.take(changes);
        assert.isTrue(deleted.runsChanged);
        assert.deepStrictEqual(deleted.rootThreadIds, [botThread]);
        assert.strictEqual(yield* hasTasks, false);
      }),
    ),
  ),
);

/** A memory saved before the test clock's now, `minute` ordering it by recency. */
const seedMemory = (
  id: string,
  text: string,
  options: {
    readonly minute: number;
    readonly projectId?: ProjectId | null;
    readonly owner?: "user" | "bot";
  },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = `1969-12-31T23:${String(options.minute).padStart(2, "0")}:00.000Z`;
    const projectId = options.projectId === undefined ? project : options.projectId;
    yield* sql`INSERT INTO bot_memories (agent_id, id, project_id, text, source, created_at, updated_at, owner)
      VALUES (${botId}, ${id}, ${projectId}, ${text}, 'chat:seed', ${at}, ${at}, ${options.owner ?? "bot"})`;
  });
/** Ten entries for the working project and global, about 2000 characters each for most. */
const overfill = Effect.gen(function* () {
  yield* seedBot;
  yield* seedMemory("user-fact", "The user prefers short answers", { minute: 0, owner: "user" });
  for (let index = 10; index < 18; index += 1)
    yield* seedMemory(`big-${index}`, `${index} `.repeat(633).trim(), { minute: index });
  yield* seedMemory("global-fact", "A small global fact", { minute: 50, projectId: null });
  yield* seedMemory("elsewhere", "Another project's fact", {
    minute: 51,
    projectId: ProjectId.make("project-other"),
  });
});
/** The JSON data line right before a context block's closing tag. */
const dataLine = (text: string, tag: string) => {
  const lines = text.split("\n");
  return lines[lines.indexOf(`</${tag}>`) - 1]!;
};
const ids = (entries: ReadonlyArray<{ readonly id: string }>) => entries.map((entry) => entry.id);

it.effect("the snapshot says how much memory it shows, the user's entries first", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* overfill;
      const { text } = yield* bots.context(turn(botThread, "Hello"));
      const line = dataLine(text, "upcomputer_bot");
      const shown: ReadonlyArray<{ id: string; owner: string }> = JSON.parse(line);
      assert.isAtMost(line.length, BOT_MEMORY_CONTEXT_BUDGET);
      // One memory: an entry filed under another project before counts like any other.
      assert.deepStrictEqual(ids(shown), [
        "user-fact",
        "elsewhere",
        "global-fact",
        "big-17",
        "big-16",
        "big-15",
        "big-14",
        "big-13",
      ]);
      assert.deepStrictEqual(shown[0], { ...shown[0]!, owner: "user" });
      assert.include(
        text,
        `Showing 8 of 11 memories (${line.length} of ${BOT_MEMORY_CONTEXT_BUDGET} characters). The rest is available through bot_memory.`,
      );
      // The bot page marks entries with the same selection.
      assert.deepStrictEqual(ids(botMemoryContext(yield* bots.memory(botId)).selected), ids(shown));
    }),
  ),
);

it.effect("an entry the budget left out reaches the model once it fits", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* overfill;
      const first = yield* bots.context(turn(botThread, "Hello"));
      yield* TestClock.adjust("1 second");
      yield* bots.forget(botId, "big-17", "user");
      yield* TestClock.adjust("1 second");
      const second = yield* bots.context({
        ...turn(botThread, "Next"),
        deliveredMarker: first.marker!,
      });
      assert.isDefined(second.update);
      const changes: { updated: ReadonlyArray<{ id: string }>; removed: ReadonlyArray<string> } =
        JSON.parse(dataLine(second.update!, "memory_update"));
      assert.deepStrictEqual(changes.removed, ["big-17"]);
      assert.deepStrictEqual(ids(changes.updated), ["big-12"]);
      assert.include(second.update!, "A fresh snapshot would now show 8 of 10 memories");
      yield* TestClock.adjust("1 second");
      const third = yield* bots.context({
        ...turn(botThread, "Again"),
        deliveredMarker: second.marker!,
      });
      assert.equal(third.update, "");
    }),
  ),
);

it.effect("bot_memory pages are bounded and cover every entry once", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* overfill;
      for (let index = 20; index < 40; index += 1)
        yield* seedMemory(`small-${index}`, `fact ${index}`, { minute: index, projectId: null });
      const seen: Array<string> = [];
      let offset: number | null = 0;
      let pages = 0;
      while (offset !== null) {
        const page: MemoryPage = yield* bots.memoryPage(botId, offset);
        assert.equal(page.total, 31);
        assert.isAtMost(JSON.stringify(page.entries).length, 12000 + 50);
        seen.push(...ids(page.entries));
        offset = page.nextOffset;
        pages += 1;
      }
      assert.isAbove(pages, 1);
      assert.deepStrictEqual(seen, ids(botMemoryContext(yield* bots.memory(botId)).entries));
      const first = yield* bots.memoryPage(botId, 0);
      assert.deepStrictEqual(
        first.entries.filter((entry) => entry.inContext).map((entry) => entry.id),
        ids(botMemoryContext(yield* bots.memory(botId)).selected).filter((id) =>
          ids(first.entries).includes(id),
        ),
      );
    }),
  ),
);

it.effect("the bot cannot change or forget the user's entries; the user can", () =>
  runRecorded(() =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const write = (id: string, text: string) => ({
        agentId: botId,
        id,
        projectId: project,
        text,
        source: "user",
      });
      yield* bots.remember(write("mine", "Deploys go out on Fridays"), "user");
      const refused = yield* bots
        .remember(write("mine", "Deploys go out on Mondays"), "bot")
        .pipe(Effect.flip);
      // The bot points the user to the setting instead of saving a contradicting entry.
      assert.include(refused.message, "ask them to change it in the bot's Memory settings");
      assert.include(refused.message, "Do not save another memory that contradicts it.");
      assert.notInclude(refused.message, "new id");
      assert.equal(
        (yield* bots.forget(botId, "mine", "bot").pipe(Effect.flip)).message,
        refused.message,
      );
      const text = Effect.map(bots.memory(botId), (entries) => entries.map((entry) => entry.text));
      assert.deepStrictEqual(yield* text, ["Deploys go out on Fridays"]);
      yield* bots.remember(write("mine", "Deploys go out on Mondays"), "user");
      assert.deepStrictEqual(yield* text, ["Deploys go out on Mondays"]);
      // A bot entry the user edits becomes the user's.
      yield* bots.remember(write("bots", "Tests run in CI"), "bot");
      yield* bots.remember(write("bots", "Tests run in CI and locally"), "user");
      assert.equal((yield* bots.memory(botId)).find((entry) => entry.id === "bots")?.owner, "user");
      yield* bots.forget(botId, "mine", "user");
      assert.deepStrictEqual(yield* text, ["Tests run in CI and locally"]);
    }),
  ),
);

it.effect("the bot's memory changes and accepted suggestions show in its chat", () =>
  runRecorded((dispatched) =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const write = (id: string, text: string, projectId: ProjectId | null = project) => ({
        agentId: botId,
        id,
        projectId,
        text,
        source: "chat:bot",
      });
      yield* bots.remember(write("fact", "Uses pnpm"), "bot");
      yield* TestClock.adjust("1 second");
      yield* bots.remember(write("fact", "Uses pnpm 11"), "bot");
      yield* TestClock.adjust("1 second");
      // Saving the same text again changes nothing worth showing.
      yield* bots.remember(write("fact", "Uses pnpm 11"), "bot");
      yield* bots.remember(write("other", "Main is protected"), "user");
      yield* bots.forget(botId, "fact", "bot");
      yield* bots.forget(botId, "other", "user");
      yield* bots.propose({ ...write("suggested", "Node 24"), runId: "run-1" });
      yield* bots.acceptProposal(botId, "proposal:run-1:suggested");
      const rows = dispatched.filter((command) => command.type === "thread.notification.record");
      assert.deepStrictEqual(
        rows.map((command) => command.notification?.summary),
        [
          "Saved: Uses pnpm",
          "Changed: Uses pnpm 11 (was: Uses pnpm)",
          "Forgotten: Uses pnpm 11",
          "Saved: Node 24",
        ],
      );
      assert.isTrue(
        rows.every(
          (command) =>
            command.threadId === botThread && command.notification?.source.kind === "memory",
        ),
      );
      assert.equal(
        (yield* bots.memory(botId)).find((entry) => entry.id === "suggested")?.owner,
        "user",
      );
    }),
  ),
);

it.effect("a memory change the chat cannot show goes to notifications instead", () =>
  runRecorded((_dispatched, failing) =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      failing.add("thread.notification.record");
      const saved = yield* bots.remember(
        { agentId: botId, id: "fact", projectId: project, text: "Uses pnpm", source: "chat:bot" },
        "bot",
      );
      // The memory is saved either way.
      assert.equal(saved?.text, "Uses pnpm");
      const [notice] = yield* noticeList;
      assert.deepInclude(notice, {
        id: "bots:memory-card:bot:seeded",
        severity: "warning",
        title: "Memory change not shown",
        message:
          "Seeded bot updated its memory, but this chat couldn't show it. Open the bot's Memory settings to see the change.",
      });
    }),
  ),
);

it.effect("a suggestion filed under another project says how to fix it", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const other = ProjectId.make("project-gone");
      const write = { agentId: botId, id: "fact", projectId: other, text: "x", source: "user" };
      for (const attempt of [bots.propose({ ...write, runId: "run-1" })]) {
        const error = yield* Effect.flip(attempt);
        assert.equal(error.code, "bot_memory_project_unavailable");
        assert.equal(
          error.message,
          "This suggestion is filed under a project Seeded bot doesn't work in. A bot keeps one memory list, not one per project: ask it to remember the fact in its chat.",
        );
      }
    }),
  ),
);

it.effect("a chat that cannot become a bot says why and what to do", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      const adopt = (threadId: ThreadId) =>
        Effect.flip(bots.save({ ...newBot(), id: TaskAgentId.make(`bot:${threadId}`), threadId }));
      const busy = yield* adopt(busyChat);
      assert.equal(busy.code, "bot_chat_unavailable");
      assert.equal(
        busy.message,
        "This chat can't become a bot because it is still running. Wait for it to finish and try again.",
      );
      assert.equal(
        (yield* adopt(archivedChat)).message,
        "This chat can't become a bot because it is archived. Unarchive it and try again.",
      );
    }),
  ),
);

it.effect("removing a bot's agent names the memories it would take", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      yield* seedTaskRun;
      yield* bots.remember(
        { agentId: botId, id: "a", projectId: null, text: "One", source: "user" },
        "user",
      );
      yield* bots.remember(
        { agentId: botId, id: "b", projectId: null, text: "Two", source: "user" },
        "user",
      );
      yield* bots.forget(botId, "b", "user");
      assert.deepStrictEqual(yield* bots.removal(botId), { name: "Seeded bot", memories: 1 });
      assert.isNull(yield* bots.removal(TaskAgentId.make("plain-agent")));
    }),
  ),
);

it.effect("a remember message is the user's entry and shows in the chat", () =>
  Effect.gen(function* () {
    const { entered, services } = yield* harness;
    yield* Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const { text } = yield* bots.context(turn(botThread, "Remember: the staging host is blue"));
      // The model is told, so it does not save the same fact a second time.
      assert.include(text, "is already saved as memory");
      // The row is recorded off the turn start; the first thread command is that row.
      yield* Deferred.await(entered);
      const [entry] = yield* bots.memory(botId);
      assert.equal(entry?.owner, "user");
    }).pipe(Effect.provide(services));
  }),
);

/** A metadata event as the orchestrator records a chat's rename, or with `generating` its automatic title. */
const titled = (threadId: ThreadId, title: string, generating = false) =>
  ({
    type: "thread.metadata-updated",
    threadId,
    payload: {
      id: threadId,
      title,
      titleRegeneration: generating ? { requestId: "command-first-message" } : null,
    },
  }) as unknown as OrchestrationV2DomainEvent;

/** Resolves with the next change that saved or deleted an agent. */
const nextAgentChange = Effect.gen(function* () {
  const subscribed = yield* Deferred.make<void>();
  const changed = yield* Deferred.make<TaskChange>();
  yield* (yield* TaskRepository).changes.pipe(
    Stream.runForEach((change) =>
      change.kind === "sync"
        ? Deferred.succeed(subscribed, undefined)
        : change.agentsChanged
          ? Deferred.succeed(changed, change)
          : Effect.void,
    ),
    Effect.forkScoped,
  );
  yield* Deferred.await(subscribed);
  return Deferred.await(changed);
});

interface SeededMessage {
  readonly role?: "user" | "assistant";
  readonly text: string;
  readonly createdBy?: "user" | "agent";
  readonly streaming?: boolean;
  readonly runId?: string;
  readonly fields?: object;
}

it.effect("a bot's last message is the last finished one the person or the bot wrote", () =>
  run(
    Effect.gen(function* () {
      const bots = yield* BotService;
      const sql = yield* SqlClient.SqlClient;
      yield* seedBot;
      const lastMessage = Effect.map(bots.list, ([listed]) => listed?.lastMessage);
      let minute = 0;
      const say = (message: SeededMessage) => {
        const { role = "user", text, createdBy = "user", streaming = false, runId } = message;
        const at = `2026-10-23T11:${String(++minute).padStart(2, "0")}:00.000Z`;
        const payload = { text, createdBy, attachments: [], ...message.fields };
        return sql`INSERT INTO orchestration_v2_projection_messages
          (message_id, thread_id, run_id, role, streaming, created_at, updated_at, payload_json)
          VALUES (${`said-${minute}`}, ${botThread}, ${runId ?? null}, ${role},
            ${streaming ? 1 : 0}, ${at}, ${at}, ${JSON.stringify(payload)})`.pipe(Effect.as(at));
      };
      const seedRun = (id: string, ordinal: number, status: string, startedAt: string | null) =>
        sql`INSERT INTO orchestration_v2_projection_runs
          (run_id, thread_id, ordinal, provider, status, requested_at, payload_json)
          VALUES (${id}, ${botThread}, ${ordinal}, 'codex', ${status}, ${timestamp},
            ${JSON.stringify({ startedAt })})`;
      assert.strictEqual(yield* lastMessage, null);

      const asked = { role: "user", text: "Ship **it**", at: yield* say({ text: "Ship **it**" }) };
      assert.deepStrictEqual(yield* lastMessage, asked);

      yield* seedRun("rewound", 1, "rolled_back", timestamp);
      yield* seedRun("unqueued", 2, "cancelled", null);
      const left: ReadonlyArray<SeededMessage> = [
        { role: "assistant", text: "Half an ans", createdBy: "agent", streaming: true },
        { role: "assistant", text: " \n", createdBy: "agent" },
        { text: "A worker finished", createdBy: "agent", fields: { notification: {} } },
        { text: "Another agent asks", createdBy: "agent", fields: { senderThreadId: plainThread } },
        { text: "Daily report", fields: { scheduledTaskId: "schedule-1" } },
        { text: "/compact", fields: { idleCompaction: "onReturn" } },
        { text: "Guest Ann says hi", fields: { context: { guest: { name: "Ann", text: "hi" } } } },
        { text: "Rewound", runId: "rewound" },
        { text: "Taken back from the queue", runId: "unqueued" },
      ];
      for (const message of left) {
        yield* say(message);
        assert.deepStrictEqual(yield* lastMessage, asked, message.text);
      }

      const long = "a".repeat(400);
      const answered = yield* say({ role: "assistant", text: long, createdBy: "agent" });
      assert.deepStrictEqual(yield* lastMessage, {
        role: "assistant",
        text: long.slice(0, 300),
        at: answered,
      });

      // Cutting between the two halves of an emoji would show a broken character.
      yield* say({ role: "assistant", text: `${"a".repeat(299)}😀`, createdBy: "agent" });
      assert.strictEqual((yield* lastMessage)?.text, "a".repeat(299));

      const quote = (comment?: string) =>
        serializeAssistantCitation({
          version: 1,
          environmentId: EnvironmentId.make("local"),
          threadId: botThread,
          messageId: MessageId.make("said-1"),
          text: `The build is ready. ${"More about it. ".repeat(40)}`,
          start: 0,
          end: 620,
          prefix: "",
          suffix: "",
          ...(comment === undefined ? {} : { comment }),
        });
      for (const [text, shown] of [
        [`${quote()} Ship it`, "Ship it"],
        [`${quote("Which one?")}${quote("And when?")}`, "Which one? And when? "],
        [quote(), `The build is ready. ${"More about it. ".repeat(40)}`.slice(0, 300)],
      ] as const) {
        yield* say({ text });
        assert.strictEqual((yield* lastMessage)?.text, shown);
      }

      const fields = { attachments: [{ type: "image" }] };
      for (const text of ["", ATTACHMENT_ONLY_BOOTSTRAP_PROMPT]) {
        const at = yield* say({ text, fields });
        assert.deepStrictEqual(yield* lastMessage, { role: "user", text: "", at });
      }
    }),
  ),
);

it.effect.each([
  { name: "streamed text", role: "assistant", createdBy: "agent", streaming: true, reloads: 0 },
  { name: "a reply", role: "assistant", createdBy: "agent", streaming: false, reloads: 1 },
  { name: "the person's message", role: "user", createdBy: "user", streaming: false, reloads: 1 },
  { name: "an agent's wake", role: "user", createdBy: "agent", streaming: false, reloads: 0 },
])(
  "clients reload bots $reloads times on $name in a bot's chat",
  ({ name: _, reloads, ...payload }) =>
    Effect.gen(function* () {
      const { gate, domainEvents, services } = yield* harness;
      yield* Deferred.succeed(gate, undefined);
      yield* Effect.gen(function* () {
        const bots = yield* BotService;
        const repository = yield* TaskRepository;
        yield* seedBot;
        yield* bots.recover;
        // A new subscription starts with the number of changes so far.
        const changes = repository.changes.pipe(
          Stream.runHead,
          Effect.map((change) => Option.getOrThrow(change).sequence),
        );
        const before = yield* changes;
        for (const threadId of [botThread, plainThread])
          yield* Queue.offer(domainEvents, {
            type: "message.updated",
            threadId,
            payload,
          } as unknown as OrchestrationV2DomainEvent);
        yield* Queue.end(domainEvents);
        yield* bots.followChats;
        assert.strictEqual((yield* changes) - before, reloads);
      }).pipe(Effect.provide(services));
    }),
);

const agentName = (id: TaskAgentId) =>
  Effect.map(
    Effect.flatMap(TaskRepository, (repository) => repository.getAgentById({ id })),
    (agent) => Option.getOrThrow(agent).name,
  );

it.effect("renaming a bot's chat renames the bot; other threads touch no agent", () =>
  Effect.gen(function* () {
    const { gate, dispatched, domainEvents, services } = yield* harness;
    yield* Deferred.succeed(gate, undefined);
    yield* Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      yield* seedTaskRun;
      yield* bots.recover;
      const changed = yield* nextAgentChange;
      yield* bots.followChats.pipe(Effect.forkScoped);
      // A run's metadata event repeats the bot chat's title: no rename.
      yield* Queue.offer(domainEvents, titled(botThread, "Seeded bot"));
      yield* Queue.offer(domainEvents, titled(taskThread, "Renamed run"));
      yield* Queue.offer(domainEvents, titled(plainThread, "Renamed chat"));
      yield* Queue.offer(domainEvents, titled(botThread, "Career Coach"));
      yield* changed;
      assert.equal(yield* agentName(botId), "Career Coach");
      assert.equal(yield* agentName(TaskAgentId.make("plain-agent")), "Plain agent");
      // Its chat had drifted to "Saved bot", so it took the bot's name at the start.
      assert.deepStrictEqual(
        dispatched.flatMap(({ type, threadId, title }) =>
          type === "thread.metadata.update" ? [{ threadId, title }] : [],
        ),
        [{ threadId: botThread, title: "Seeded bot" }],
      );
    }).pipe(Effect.provide(services));
  }),
);

it.effect("an event still carrying a bot's old name does not undo its rename", () =>
  Effect.gen(function* () {
    const { gate, domainEvents, services } = yield* harness;
    yield* Deferred.succeed(gate, undefined);
    yield* Effect.gen(function* () {
      const bots = yield* BotService;
      const renamed = TaskAgentId.make("bot:new");
      yield* seedBot;
      yield* bots.save(newBot());
      yield* bots.recover;
      yield* bots.followChats.pipe(Effect.forkScoped);
      yield* bots.save({ ...newBot(), name: "Renamed bot" });
      const changed = yield* nextAgentChange;
      // Emitted by a turn before the rename, then the seeded bot's chat is renamed.
      yield* Queue.offer(domainEvents, titled(ThreadId.make("bot-chat:bot:new"), "New bot"));
      yield* Queue.offer(domainEvents, titled(botThread, "Career Coach"));
      yield* changed;
      assert.equal(yield* agentName(renamed), "Renamed bot");
      assert.equal(yield* agentName(botId), "Career Coach");
    }).pipe(Effect.provide(services));
  }),
);

it.effect("a first message's title seed and generated title leave the bot's name", () =>
  Effect.gen(function* () {
    const { gate, sent, domainEvents, services } = yield* harness;
    yield* Deferred.succeed(gate, undefined);
    yield* Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      const keptName = Effect.gen(function* () {
        while (true) {
          const { type, threadId, title, regenerateTitle } = yield* Queue.take(sent);
          if (type === "thread.metadata.update") return { threadId, title, regenerateTitle };
        }
      });
      yield* bots.recover;
      // The chat drifted to "Saved bot", so recovery renamed it.
      assert.equal((yield* keptName).title, "Seeded bot");
      yield* bots.followChats.pipe(Effect.forkScoped);
      const kept = {
        threadId: botThread,
        title: "Seeded bot",
        regenerateTitle: false,
      };
      yield* Queue.offer(domainEvents, titled(botThread, "Hi Echo, first message here", true));
      assert.deepStrictEqual(yield* keptName, kept);
      assert.equal(yield* agentName(botId), "Seeded bot");
      // A generated title that lands before the generation is stopped is no rename either.
      yield* Queue.offer(domainEvents, titled(botThread, "Greeting Echo"));
      assert.deepStrictEqual(yield* keptName, kept);
      assert.equal(yield* agentName(botId), "Seeded bot");
      // Renaming the chat afterwards still renames the bot.
      const changed = yield* nextAgentChange;
      yield* Queue.offer(domainEvents, titled(botThread, "Seeded bot"));
      yield* Queue.offer(domainEvents, titled(botThread, "Career Coach"));
      yield* changed;
      assert.equal(yield* agentName(botId), "Career Coach");
    }).pipe(Effect.provide(services));
  }),
);

const botProject = Effect.map(
  Effect.flatMap(BotService, (bots) => bots.list),
  (list) => list.find((bot) => bot.agent.id === botId)?.projectId,
);
const saveBotIn = (projectId: ProjectId) =>
  Effect.flatMap(BotService, (bots) =>
    bots.save({ id: botId, projectId, allowedProjectIds: [projectId], name: "Seeded bot", config }),
  );

it.effect("a bot leaves a No project or missing folder for its new project, not a worktree", () =>
  Effect.gen(function* () {
    const { gate, dispatched, chats, folders, workspaceMoves, moveRefusal, services } =
      yield* harness;
    yield* Deferred.succeed(gate, undefined);
    yield* Effect.gen(function* () {
      const other = ProjectId.make("project-other");
      yield* seedBot;
      // A bot made from a No project chat: the chat's folder sits in No project.
      yield* (yield* SqlClient.SqlClient)`UPDATE bots SET project_id = ${scratch}`;
      chats.set(botThread, { projectId: scratch, worktreePath: "/scratch/old" });
      folders.add("/scratch/old");
      // A refused move saves nothing, so the bot stays where its chat is.
      moveRefusal.reason = "This thread is still saving a checkpoint.";
      const busy = yield* Effect.flip(saveBotIn(project));
      assert.equal(busy.message, "This thread is still saving a checkpoint.");
      assert.equal(yield* botProject, scratch);
      moveRefusal.reason = null;
      yield* saveBotIn(project);
      assert.deepStrictEqual(chats.get(botThread), { projectId: project, worktreePath: null });
      // A worktree that is gone holds nothing, so the chat leaves it, also for No project.
      chats.set(botThread, { projectId: project, worktreePath: "/worktrees/gone" });
      yield* saveBotIn(scratch);
      assert.deepStrictEqual(chats.get(botThread), {
        projectId: scratch,
        worktreePath: `/scratch/${botThread}`,
      });
      assert.deepStrictEqual(workspaceMoves, [
        { threadId: botThread, projectId: project },
        { threadId: botThread, projectId: scratch },
      ]);
      // A chat without a folder moves as before; one with its worktree on disk stays.
      chats.set(botThread, { projectId: project, worktreePath: null });
      yield* saveBotIn(other);
      assert.isTrue(dispatched.some((command) => command.type === "thread.project.move"));
      chats.set(botThread, { projectId: project, worktreePath: "/worktrees/kept" });
      folders.add("/worktrees/kept");
      const refused = yield* Effect.flip(saveBotIn(other));
      assert.equal(refused.message, "A chat with a worktree cannot change its working project.");
      assert.lengthOf(workspaceMoves, 2);
    }).pipe(Effect.provide(services));
  }),
);

it.effect("a bot follows its chat to the project a workspace move put it in", () =>
  Effect.gen(function* () {
    const { gate, chats, domainEvents, services } = yield* harness;
    yield* Deferred.succeed(gate, undefined);
    yield* Effect.gen(function* () {
      const bots = yield* BotService;
      yield* seedBot;
      // Continue without project moved the chat while the bot stayed: startup catches up.
      chats.set(botThread, { projectId: scratch, worktreePath: "/scratch/new" });
      yield* bots.recover;
      assert.equal(yield* botProject, scratch);
      const other = ProjectId.make("project-other");
      const changed = yield* nextAgentChange;
      yield* bots.followChats.pipe(Effect.forkScoped);
      chats.set(botThread, { projectId: other, worktreePath: null });
      yield* Queue.offer(domainEvents, {
        type: "thread.metadata-updated",
        threadId: botThread,
        payload: { id: botThread, title: "Seeded bot", titleRegeneration: null, projectId: other },
      } as unknown as OrchestrationV2DomainEvent);
      yield* changed;
      assert.equal(yield* botProject, other);
      const { text } = yield* bots.context({ ...turn(botThread, "Hello"), projectId: other });
      assert.include(text, "<upcomputer_bot>");
    }).pipe(Effect.provide(services));
  }),
);

it.effect("a new bot is a first use; saving it again is not", () =>
  runRecorded(() =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      firstUses.length = 0;
      yield* bots.save(newBot());
      yield* bots.save({ ...newBot(), name: "Renamed" });
      assert.deepStrictEqual(firstUses, ["app.first_bot_created"]);
    }),
  ),
);

it.effect("saving a bot's settings keeps its start statuses; a new bot starts on To Do", () =>
  runRecorded(() =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const repository = yield* TaskRepository;
      const created = yield* bots.save(newBot());
      assert.deepStrictEqual(created.agent.startStatuses, ["To Do"]);
      // Set outside Bot Settings, as agent_update does.
      const startStatuses = ["To Do", "Scheduled"];
      yield* repository.upsertAgent({ ...created.agent, startStatuses });
      const newer = { ...modelSelection, model: "gpt-5.5" };
      for (const changes of [
        { name: "Renamed" },
        { name: "Renamed", config: { ...config, instructions: "Be brief." } },
        { name: "Renamed", config: { ...config, modelSelection: newer } },
      ]) {
        const { agent } = yield* bots.save({ ...newBot(), ...changes });
        assert.deepInclude(agent, { name: "Renamed", startStatuses });
        if (changes.config) assert.deepInclude(agent.config, changes.config);
      }
    }),
  ),
);
