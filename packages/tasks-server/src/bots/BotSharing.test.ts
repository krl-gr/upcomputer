import { assert, it } from "@effect/vitest";
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import { TaskAgentId, type Bot } from "@t3tools/tasks-contracts/v1";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import {
  AnalyticsService,
  ManagedProjectFolders,
  PeerForwarding,
  PeerLinks,
  ProjectStoreV2,
  ProviderRegistry,
  RepositoryIdentityResolver,
  runExperimentalFeatureMigrations,
  ServerEnvironment,
  ThreadManagementService,
  ThreadWorkspaceService,
} from "../../../../apps/server/src/extensionApi.ts";
import { runMigrations } from "../../../../apps/server/src/persistence/Migrations.ts";
import { TaskAgentService } from "../agents/TaskAgentService.ts";
import { TASK_MIGRATION_CONTRIBUTION } from "../persistence/migrations/index.ts";
import { TaskRepositoryLive } from "../persistence/TaskRepositoryLive.ts";
import { BotService, layer as BotServiceLayer } from "./BotService.ts";
import { BotSharing, layer as BotSharingLayer, type BotExchange } from "./BotSharing.ts";

const nova = TaskAgentId.make("bot:nova");

/** One computer: its own database and project, with a one-way link to `peer` when it has one. */
const computer = Effect.fnUntraced(function* (
  name: string,
  peer?: {
    readonly name: string;
    readonly access: string;
    readonly sharing: BotSharing["Service"];
  },
) {
  const project = ProjectId.make(`project-${name}`);
  const environmentId = EnvironmentId.make(`environment-${name}`);
  const chats = new Map<string, unknown>();
  const calls: Array<string> = [];
  const services = BotSharingLayer.pipe(
    Layer.provideMerge(BotServiceLayer),
    Layer.provideMerge(TaskRepositoryLive),
    Layer.provideMerge(
      Layer.effectDiscard(
        runMigrations().pipe(
          Effect.andThen(runExperimentalFeatureMigrations([TASK_MIGRATION_CONTRIBUTION])),
        ),
      ).pipe(Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" }))),
    ),
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(ThreadManagementService, {
          streamDomainEvents: Stream.never,
          hasReceipt: () => Effect.succeed(false),
          dispatch: (command: { readonly type: string; readonly threadId: string }) =>
            Effect.sync(() => {
              if (command.type === "thread.create") chats.set(command.threadId, command);
              return {};
            }),
          getThreadRecords: (id: string) =>
            Effect.succeed({
              thread: { deletedAt: null, worktreePath: null, ...(chats.get(id) as object) },
              runs: [],
              runtimeRequests: [],
            }),
        } as never),
        Layer.succeed(AnalyticsService, { recordMilestone: () => Effect.void } as never),
        Layer.succeed(ManagedProjectFolders, {
          isScratchProject: () => Effect.succeed(false),
          ensureScratchProject: Effect.succeed({ projectId: ProjectId.make("scratch") }),
        } as never),
        Layer.succeed(ThreadWorkspaceService, {} as never),
        FileSystem.layerNoop({}),
        Layer.succeed(ProjectStoreV2, {
          getShell: () => Effect.succeedSome({ workspaceRoot: "/app" }),
          listShells: () => Effect.succeed([{ id: project }]),
        } as never),
        Layer.succeed(RepositoryIdentityResolver, {
          resolve: () => Effect.succeed({ canonicalKey: "github.com/acme/app" }),
        } as never),
        Layer.succeed(TaskAgentService, {
          scheduleTaskChanged: () => Effect.void,
          scheduleAgentChanged: () => Effect.void,
        } as never),
        Layer.succeed(
          SecureRandom.SecureRandom,
          SecureRandom.make((size) => new Uint8Array(size)),
        ),
        Layer.succeed(ProviderRegistry, {
          getProviders: Effect.succeed([
            {
              instanceId: ProviderInstanceId.make(`claude-${name}`),
              driver: "claudeAgent",
              enabled: true,
              models: [{ slug: "opus" }],
            },
          ]),
        } as never),
        Layer.succeed(ServerEnvironment, {
          getEnvironmentId: Effect.succeed(environmentId),
          getDescriptor: Effect.succeed({ environmentId, label: name }),
        } as never),
        Layer.succeed(PeerLinks.PeerLinks, {
          stored: Effect.succeed(
            peer === undefined
              ? []
              : [
                  {
                    environmentId: EnvironmentId.make(`environment-${peer.name}`),
                    label: peer.name,
                    access: peer.access,
                    expiresAt: DateTime.makeUnsafe("2100-01-01T00:00:00.000Z"),
                  },
                ],
          ),
        } as never),
        Layer.succeed(PeerForwarding.PeerForwarding, {
          call: (
            _scope: unknown,
            tool: { readonly name: string },
            _id: string,
            sent: BotExchange,
          ) =>
            Effect.suspend(() => {
              calls.push(tool.name);
              return peer!.sharing.exchange(sent, peer!.access as RuntimeMode);
            }),
        } as never),
      ),
    ),
  );
  const context = yield* Layer.build(services);
  const bots = Context.get(context, BotService);
  const sharing = Context.get(context, BotSharing);
  return {
    calls,
    bots,
    sharing,
    /** What a turn in the bot's chat does first, long enough after the last one to ask again. */
    turn: TestClock.adjust("10 seconds").pipe(
      Effect.andThen(sharing.note({ shared: true, agent: { id: nova } } as Bot)),
    ),
    save: (name: string, shared: boolean, runtimeMode: RuntimeMode = "full-access") =>
      bots.save({
        id: nova,
        projectId: project,
        allowedProjectIds: [project],
        name,
        shared,
        config: {
          role: "Helper",
          instructions: `Be ${name}.`,
          modelSelection: { instanceId: ProviderInstanceId.make(`claude-${name}`), model: "opus" },
          runtimeMode,
        },
      }),
    remember: (id: string, text: string) =>
      bots.remember({ agentId: nova, id, text, projectId: null, source: "user" }, "user"),
    facts: Effect.map(bots.memory(nova), (facts) => facts.map(({ text }) => text).toSorted()),
    has: Effect.map(bots.list, (list) => list.some((bot) => bot.agent.id === nova)),
  };
});

const pair = (access = "full-access") =>
  Effect.gen(function* () {
    yield* TestClock.adjust("1 day");
    const desktop = yield* computer("desktop");
    const laptop = yield* computer("laptop", { name: "desktop", access, sharing: desktop.sharing });
    return { desktop, laptop };
  });

it.effect("a shared bot follows to a linked computer, and the latest edit wins either way", () =>
  Effect.gen(function* () {
    const { desktop, laptop } = yield* pair();
    yield* laptop.save("laptop", true);
    yield* laptop.remember("day", "Release on Tuesday");
    yield* laptop.remember("old", "Out of date");
    yield* laptop.turn;
    const copy = yield* desktop.bots.get(nova);
    assert.strictEqual(copy.agent.config.instructions, "Be laptop.");
    // Its project and provider are the ones of the computer it is on.
    assert.strictEqual(copy.projectId, "project-desktop");
    assert.strictEqual(copy.agent.config.modelSelection.instanceId, "claude-desktop");
    assert.deepEqual(yield* desktop.facts, ["Out of date", "Release on Tuesday"]);

    yield* TestClock.adjust("1 minute");
    yield* desktop.save("desktop", true, "approval-required");
    yield* desktop.remember("day", "Release on Friday");
    yield* laptop.bots.forget(nova, "old", "user");
    yield* laptop.turn;
    const back = yield* laptop.bots.get(nova);
    assert.strictEqual(back.agent.name, "desktop");
    // Permissions are each computer's own.
    assert.strictEqual(back.agent.config.runtimeMode, "full-access");
    assert.deepEqual(yield* laptop.facts, ["Release on Friday"]);
    // A deleted fact stays deleted on both.
    yield* laptop.turn;
    assert.deepEqual(yield* desktop.facts, ["Release on Friday"]);
  }).pipe(Effect.scoped),
);

it.effect("a computer that only answers cannot start a full access bot where it was asked", () =>
  Effect.gen(function* () {
    const { desktop, laptop } = yield* pair();
    yield* desktop.save("desktop", true);
    yield* laptop.turn;
    const copy = yield* laptop.bots.get(nova);
    assert.strictEqual(copy.agent.config.runtimeMode, "approval-required");
  }).pipe(Effect.scoped),
);

it.effect("a bot that was not shared here is out of another computer's reach", () =>
  Effect.gen(function* () {
    const { desktop, laptop } = yield* pair();
    yield* desktop.save("private", false);
    yield* laptop.save("laptop", true);
    yield* laptop.turn;
    assert.strictEqual((yield* desktop.bots.get(nova)).agent.name, "private");
  }).pipe(Effect.scoped),
);

it.effect("a link below full access never carries a bot", () =>
  Effect.gen(function* () {
    const { desktop, laptop } = yield* pair("auto");
    yield* laptop.save("laptop", true);
    yield* laptop.turn;
    assert.deepEqual(laptop.calls, []);
    assert.isFalse(yield* desktop.has);
  }).pipe(Effect.scoped),
);

it.effect("removing a shared bot removes its copies, which do not come back", () =>
  Effect.gen(function* () {
    const { desktop, laptop } = yield* pair();
    yield* laptop.save("laptop", true);
    yield* laptop.turn;
    yield* TestClock.adjust("1 minute");
    yield* desktop.bots.remove(nova);
    yield* laptop.turn;
    yield* laptop.turn;
    assert.isFalse(yield* laptop.has);
    assert.isFalse(yield* desktop.has);
  }).pipe(Effect.scoped),
);

it.effect("a bot no longer shared stays on both computers, out of the other's reach", () =>
  Effect.gen(function* () {
    const { desktop, laptop } = yield* pair();
    yield* laptop.save("laptop", true);
    yield* laptop.turn;
    yield* TestClock.adjust("1 minute");
    const before = yield* desktop.sharing.exchange({ bots: [], ended: [] }, "full-access");
    yield* laptop.save("laptop", false);
    yield* laptop.turn;
    assert.isFalse((yield* desktop.bots.get(nova)).shared);

    yield* TestClock.adjust("1 minute");
    yield* laptop.save("renamed", false);
    yield* laptop.remember("later", "Only here");
    yield* desktop.remember("there", "Only there");
    yield* laptop.turn;
    assert.strictEqual((yield* desktop.bots.get(nova)).agent.name, "laptop");
    assert.deepEqual(yield* desktop.facts, ["Only there"]);
    assert.deepEqual(yield* laptop.facts, ["Only here"]);

    // Not even one that says the bot changed there since.
    const bots = before.bots.map((bot) => ({ ...bot, at: "2090-01-01T00:00:00.000Z" }));
    yield* laptop.sharing.exchange({ bots, ended: [] }, "full-access");
    assert.isFalse((yield* laptop.bots.get(nova)).shared);
    // A computer that was off through all of it does not bring a deleted one back.
    yield* laptop.bots.remove(nova);
    yield* laptop.sharing.exchange(before, "full-access");
    assert.isFalse(yield* laptop.has);
  }).pipe(Effect.scoped),
);

it.effect("a computer whose clock runs ahead cannot undo a removal or hide an edit", () =>
  Effect.gen(function* () {
    const { laptop } = yield* pair();
    yield* laptop.save("laptop", true);
    const { bots } = yield* laptop.sharing.exchange({ bots: [], ended: [] }, "full-access");
    const ahead = {
      bots: bots.map((bot) => ({ ...bot, at: "2090-01-01T00:00:00.000Z" })),
      ended: [],
    };
    yield* laptop.sharing.exchange(ahead, "full-access");
    yield* laptop.save("edited", true);
    yield* laptop.sharing.exchange(ahead, "full-access");
    assert.strictEqual((yield* laptop.bots.get(nova)).agent.name, "edited");
    yield* laptop.bots.remove(nova);
    yield* laptop.sharing.exchange(ahead, "full-access");
    assert.isFalse(yield* laptop.has);
  }).pipe(Effect.scoped),
);

it.effect("facts two copies saved apart are all kept, past the limit for new ones", () =>
  Effect.gen(function* () {
    const { desktop, laptop } = yield* pair();
    yield* laptop.save("laptop", true);
    yield* laptop.turn;
    const at = "1970-01-02T00:00:00.000Z";
    const facts = (from: string) =>
      Array.from({ length: 150 }, (_, index) => ({
        id: `${from}-${index}`,
        text: `${from} ${index}`,
        source: "user",
        owner: "user" as const,
        createdAt: at,
        updatedAt: at,
        deletedAt: null,
      }));
    yield* laptop.bots.mergeMemories(nova, facts("laptop"));
    yield* desktop.bots.mergeMemories(nova, facts("desktop"));
    yield* laptop.turn;
    assert.lengthOf(yield* laptop.facts, 300);
    assert.lengthOf(yield* desktop.facts, 300);
  }).pipe(Effect.scoped),
);
