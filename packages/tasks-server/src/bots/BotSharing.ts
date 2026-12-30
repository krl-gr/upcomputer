import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { canonicalJsonDigest } from "@t3tools/contracts/canonicalDigest";
import { ModelSelection } from "@t3tools/contracts/modelSelection";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import type { PeerLink } from "@t3tools/contracts/peerLink";
import { ProviderInteractionMode, RuntimeMode } from "@t3tools/contracts/providerPolicy";
import {
  BotAppearance,
  BotLastMessage,
  botMemoryData,
  BotMemoryMode,
  TaskAgentId,
  type Bot,
  type BotSharedWith,
} from "@t3tools/tasks-contracts/v1";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as Tool from "effect/ai/Tool";

import {
  ManagedProjectFolders,
  McpInvocationContext,
  PeerForwarding,
  PeerLinks,
  ProjectStoreV2,
  ProviderRegistry,
  RepositoryIdentityResolver,
  ServerEnvironment,
} from "../../../../apps/server/src/extensionApi.ts";
import { agentRunModes, broaderRunMode } from "../agents/runModes.ts";
import { TaskRepository } from "../persistence/TaskRepository.ts";
import { after, BotService, SharedMemory, SharedTime } from "./BotService.ts";
import type { TurnNote } from "./turnNotes.ts";

/** The latest messages of a bot's chat its other computers get, and how much of each. */
const RECENT_MESSAGES = 12;
const MESSAGE_LENGTH = 1500;
const CALL_LIMIT = Duration.seconds(20);
/** How long a turn waits for news of the bot from other computers. */
const TURN_PATIENCE = Duration.millis(1500);
/** Opening a list asks the other computers again at most this often. */
const LIST_INTERVAL = Duration.minutes(1);

/** What a bot is on every computer. Its project, model and permissions are each computer's own. */
const Definition = Schema.Struct({
  name: Schema.String,
  role: Schema.String,
  instructions: Schema.String,
  appearance: Schema.NullOr(BotAppearance),
  memoryMode: BotMemoryMode,
  archived: Schema.Boolean,
});
type Definition = typeof Definition.Type;

/** A bot's chat on one computer. */
const Chat = Schema.Struct({
  environmentId: EnvironmentId,
  label: Schema.String,
  threadId: ThreadId,
  /** Newest first. */
  messages: Schema.Array(BotLastMessage).check(Schema.isMaxLength(50)),
});
type Chat = typeof Chat.Type;
const ChatJson = Schema.fromJsonString(Chat);
const decodeChat = Schema.decodeUnknownEffect(ChatJson);
const encodeChat = Schema.encodeEffect(ChatJson);

const SharedBot = Schema.Struct({
  id: TaskAgentId,
  /** When the definition last changed: the later one wins. */
  at: SharedTime,
  definition: Definition,
  /** What a computer without the bot starts its copy from. */
  start: Schema.Struct({
    modelSelection: ModelSelection,
    driver: Schema.NullOr(Schema.String),
    runtimeMode: RuntimeMode,
    interactionMode: ProviderInteractionMode,
    repository: Schema.NullOr(Schema.String),
  }),
  memories: Schema.Array(SharedMemory),
  chats: Schema.Array(Chat),
});
type SharedBot = typeof SharedBot.Type;

/** Everything one computer knows of the shared bots. Each side sends its own and keeps the latest. */
export const BotExchange = Schema.Struct({
  bots: Schema.Array(SharedBot),
  /** Bots no longer shared; `removed` ones go from every computer, others stay as they are. */
  ended: Schema.Array(Schema.Struct({ id: TaskAgentId, at: SharedTime, removed: Schema.Boolean })),
});
export type BotExchange = typeof BotExchange.Type;

/** `bot_exchange` there. The served tool answers with a raw result; this declares its shape. */
const BotExchangeTool = Tool.make("bot_exchange", {
  parameters: BotExchange,
  success: BotExchange,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
});

export class BotSharing extends Context.Service<
  BotSharing,
  {
    /**
     * Takes in a linked computer's bots and returns this computer's. New copies start with at
     * most `ceiling`, the permissions the asking computer has here.
     */
    readonly exchange: (
      theirs: BotExchange,
      ceiling: RuntimeMode,
    ) => Effect.Effect<BotExchange, Error>;
    /** The bots with the computers that share them; asks those for news in the background. */
    readonly withSharing: (bots: ReadonlyArray<Bot>) => Effect.Effect<ReadonlyArray<Bot>>;
    /** What was said in the bot's chats on other computers; null for a bot that is not shared. */
    readonly note: (bot: Bot) => Effect.Effect<TurnNote | null>;
    /** Sends changes made here to the other computers. Runs forever. */
    readonly follow: Effect.Effect<void>;
  }
>()("@t3tools/tasks-server/bots/BotSharing") {}

interface SharedRow {
  readonly id: TaskAgentId;
  readonly shared: number;
  readonly at: string | null;
  readonly digest: string | null;
}
/** Older than any change, so the next exchange tries again. */
const NEVER = "1970-01-01T00:00:00.000Z";

interface LastExchange {
  readonly at: number;
  /** What this computer had then; null after a failure, so the next change tries again. */
  readonly sent: string | null;
  readonly problem?: BotSharedWith["problem"];
}

/**
 * The exchange in requests a server accepts: its routes take 1 MB, and text can be 3 bytes a
 * letter. A bot with many memories comes in several parts, each merged on its own.
 */
const requestsOf = ({ bots, ended }: BotExchange): ReadonlyArray<BotExchange> => {
  const parts = bots.flatMap((bot) =>
    Array.from({ length: Math.max(1, Math.ceil(bot.memories.length / 100)) }, (_, part) => ({
      ...bot,
      memories: bot.memories.slice(part * 100, (part + 1) * 100),
      chats: part === 0 ? bot.chats : [],
    })),
  );
  const requests: Array<Array<SharedBot>> = [[]];
  let size = 0;
  for (const part of parts) {
    const length = JSON.stringify(part).length;
    if (size > 0 && size + length > 250_000) {
      requests.push([]);
      size = 0;
    }
    requests.at(-1)!.push(part);
    size += length;
  }
  return requests.map((some) => ({ bots: some, ended }));
};

const newest = (chat: Chat) => chat.messages[0]?.at ?? "";

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const bots = yield* BotService;
  const repository = yield* TaskRepository;
  const providers = yield* ProviderRegistry;
  const projects = yield* ProjectStoreV2;
  const folders = yield* ManagedProjectFolders;
  const repositories = yield* RepositoryIdentityResolver;
  const forwarding = yield* PeerForwarding.PeerForwarding;
  const links = yield* PeerLinks.PeerLinks;
  const environment = yield* ServerEnvironment;
  const scope = yield* Scope.Scope;
  /** One read or merge of this computer's shared bots at a time. */
  const lock = yield* Semaphore.make(1);
  const linkLocks = new Map<EnvironmentId, Semaphore.Semaphore>();
  const last = new Map<EnvironmentId, LastExchange>();

  const definitionOf = (bot: Bot): Definition => ({
    name: bot.agent.name,
    role: bot.agent.config.role,
    instructions: bot.agent.config.instructions,
    appearance: bot.appearance ?? null,
    memoryMode: bot.memoryMode ?? "upcomputer",
    archived: bot.agent.archivedAt !== null,
  });
  const readChats = (agentId: TaskAgentId) =>
    sql<{ readonly chat: string }>`SELECT chat_json AS chat FROM bot_elsewhere
      WHERE agent_id = ${agentId} ORDER BY environment_id`.pipe(
      Effect.flatMap(Effect.forEach(({ chat }) => decodeChat(chat))),
    );
  const repositoryOf = (projectId: ProjectId) =>
    projects.getShell(projectId).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.succeed(null),
          onSome: ({ workspaceRoot }) => repositories.resolve(workspaceRoot),
        }),
      ),
      Effect.map((identity) => identity?.canonicalKey ?? null),
      Effect.orElseSucceed(() => null),
    );

  const stamp = (id: TaskAgentId, at: string, digest: string) =>
    sql`UPDATE bots SET definition_at = ${at}, definition_digest = ${digest} WHERE agent_id = ${id}`;
  /** Ends the sharing of a bot that stays here: from then on no other computer reaches it. */
  const end = (id: TaskAgentId, at: string) =>
    sql.withTransaction(
      Effect.all([
        sql`INSERT OR REPLACE INTO bot_endings (agent_id, ended_at, removed) VALUES (${id}, ${at}, 0)`,
        sql`UPDATE bots SET shared = 0, definition_at = NULL, definition_digest = NULL WHERE agent_id = ${id}`,
        sql`DELETE FROM bot_elsewhere WHERE agent_id = ${id}`,
      ]),
    );

  // Every way to change a bot ends up here, so a change is found by comparing, not reported.
  const readShared = Effect.fn("BotSharing.readShared")(function* () {
    const rows = yield* sql<SharedRow>`SELECT agent_id AS id, shared, definition_at AS at,
      definition_digest AS digest FROM bots WHERE shared = 1 OR definition_at IS NOT NULL`;
    const read = yield* Effect.forEach(rows, (row) =>
      Effect.gen(function* () {
        const now = DateTime.formatIso(yield* DateTime.now);
        if (row.shared === 0) {
          yield* end(row.id, after(now, row.at ?? undefined));
          return [];
        }
        const bot = yield* bots.get(row.id);
        const definition = definitionOf(bot);
        const digest = canonicalJsonDigest(definition);
        if (row.at !== null && row.digest === digest) return [{ bot, definition, at: row.at }];
        const [ending] = yield* sql<{ readonly at: string }>`
          SELECT ended_at AS at FROM bot_endings WHERE agent_id = ${row.id}`;
        const at = after(now, row.at ?? ending?.at);
        yield* stamp(row.id, at, digest);
        yield* sql`DELETE FROM bot_endings WHERE agent_id = ${row.id}`;
        return [{ bot, definition, at }];
      }).pipe(
        // One damaged bot must not hold back the others.
        Effect.catch((cause) =>
          Effect.logWarning("Could not read a shared bot", { cause }).pipe(Effect.as([])),
        ),
      ),
    );
    return read.flat();
  });

  const mine = Effect.fn("BotSharing.mine")(function* () {
    const self = yield* environment.getDescriptor;
    const known = yield* providers.getProviders;
    const shared = yield* Effect.forEach(
      yield* readShared(),
      Effect.fnUntraced(function* ({ bot, definition, at }) {
        const { config } = bot.agent;
        const start = {
          modelSelection: config.modelSelection,
          driver:
            known.find(({ instanceId }) => instanceId === config.modelSelection.instanceId)
              ?.driver ?? null,
          ...agentRunModes(config),
          repository: yield* repositoryOf(bot.projectId),
        };
        const messages = yield* bots.recentMessages(bot.threadId, RECENT_MESSAGES);
        const here = {
          environmentId: self.environmentId,
          label: self.label,
          threadId: bot.threadId,
          messages: messages.map((message) => ({
            ...message,
            text: message.text.slice(0, MESSAGE_LENGTH).toWellFormed(),
          })),
        };
        return {
          id: bot.agent.id,
          at,
          definition,
          start,
          memories: yield* bots.sharedMemories(bot.agent.id),
          chats: [here, ...(yield* readChats(bot.agent.id))],
        };
      }),
    );
    const ended = yield* sql<{
      readonly id: TaskAgentId;
      readonly at: string;
      readonly removed: number;
    }>`SELECT agent_id AS id, ended_at AS at, removed FROM bot_endings`;
    return {
      bots: shared,
      ended: ended.map((ending) => ({ ...ending, removed: ending.removed === 1 })),
    } satisfies BotExchange;
  });

  /** The bot's model here: the same provider, else one of its kind, else any that is ready. */
  const modelHere = Effect.fnUntraced(function* ({ modelSelection, driver }: SharedBot["start"]) {
    const ready = (yield* providers.getProviders).filter(
      (provider) => provider.enabled && provider.models.length > 0,
    );
    const sameKind = ready.filter((provider) => provider.driver === driver);
    const same = sameKind.find(({ instanceId }) => instanceId === modelSelection.instanceId);
    const kin = same ?? sameKind[0];
    if (kin !== undefined) return { ...modelSelection, instanceId: kin.instanceId };
    const other = ready[0];
    return other === undefined
      ? modelSelection
      : { instanceId: other.instanceId, model: other.models[0]!.slug };
  });
  const projectHere = Effect.fnUntraced(function* (repository: string | null) {
    if (repository !== null)
      for (const { id } of yield* projects.listShells())
        if ((yield* repositoryOf(id)) === repository) return id;
    return (yield* folders.ensureScratchProject).projectId;
  });

  const sharedRow = (id: TaskAgentId) =>
    Effect.map(
      sql<SharedRow>`SELECT agent_id AS id, shared, definition_at AS at,
        definition_digest AS digest FROM bots WHERE agent_id = ${id}`,
      ([row]) => row,
    );
  const writeOf = (
    { id, definition }: SharedBot,
    projectId: ProjectId,
    own: Omit<Bot["agent"]["config"], "role" | "instructions">,
  ) => ({
    archived: definition.archived,
    input: {
      id,
      projectId,
      allowedProjectIds: [projectId],
      name: definition.name,
      appearance: definition.appearance,
      memoryMode: definition.memoryMode,
      shared: true,
      config: { ...own, role: definition.role, instructions: definition.instructions },
    },
  });

  const mergeBot = Effect.fn("BotSharing.mergeBot")(function* (
    theirs: SharedBot,
    ceiling: RuntimeMode,
    self: EnvironmentId,
  ) {
    const { id, start } = theirs;
    const row = yield* sharedRow(id);
    // Another computer never reaches a bot that is not shared here.
    if (row !== undefined && (row.at === null || row.shared === 0)) return;
    if (row === undefined) {
      const [ending] = yield* sql<{ readonly at: string }>`
        SELECT ended_at AS at FROM bot_endings WHERE agent_id = ${id}`;
      if (ending !== undefined && ending.at >= theirs.at) return;
    }
    if (row === undefined || theirs.at > row.at!) {
      const projectId = row === undefined ? yield* projectHere(start.repository) : null;
      const modelSelection = yield* modelHere(start);
      yield* bots.merge(
        id,
        (held) =>
          Effect.succeed(
            // Changed or taken back here since it was read: that is newer, and goes out next.
            held === null
              ? projectId === null
                ? null
                : writeOf(theirs, projectId, {
                    modelSelection,
                    interactionMode: start.interactionMode,
                    runtimeMode:
                      broaderRunMode(start, { ...start, runtimeMode: ceiling }) === null
                        ? start.runtimeMode
                        : ceiling,
                  })
              : held.shared !== true || canonicalJsonDigest(definitionOf(held)) !== row?.digest
                ? null
                : writeOf(theirs, held.projectId, held.agent.config),
          ),
        // A save that failed partway is no edit of this computer: it is tried again.
        (saved, complete) =>
          stamp(
            id,
            complete ? theirs.at : (row?.at ?? NEVER),
            canonicalJsonDigest(definitionOf(saved)),
          ).pipe(Effect.orDie, Effect.asVoid),
      );
      yield* sql`DELETE FROM bot_endings WHERE agent_id = ${id}`;
    }
    yield* bots.mergeMemories(id, theirs.memories);
    const held = new Map((yield* readChats(id)).map((chat) => [chat.environmentId, chat] as const));
    for (const chat of theirs.chats) {
      const before = held.get(chat.environmentId);
      if (chat.environmentId === self || (before && newest(before) >= newest(chat))) continue;
      yield* sql`INSERT OR REPLACE INTO bot_elsewhere (agent_id, environment_id, chat_json)
        VALUES (${id}, ${chat.environmentId}, ${yield* encodeChat(chat)})`;
    }
  });

  const merge = Effect.fn("BotSharing.merge")(function* (
    theirs: BotExchange,
    ceiling: RuntimeMode,
  ) {
    const { environmentId } = yield* environment.getDescriptor;
    yield* Effect.forEach(
      theirs.ended,
      Effect.fnUntraced(
        function* ({ id, at, removed }) {
          const held = yield* sharedRow(id);
          if (held === undefined)
            // Kept to pass on: a third computer may still share the bot.
            return yield* sql`INSERT INTO bot_endings (agent_id, ended_at, removed)
            VALUES (${id}, ${at}, ${removed ? 1 : 0}) ON CONFLICT(agent_id) DO UPDATE SET
            ended_at = excluded.ended_at, removed = excluded.removed
            WHERE excluded.ended_at > bot_endings.ended_at`;
          if (held.shared === 0 || held.at === null || held.at > at) return;
          if (!removed) return yield* end(id, at);
          yield* bots.remove(id);
          yield* sql`UPDATE bot_endings SET ended_at = ${at} WHERE agent_id = ${id}`;
        },
        Effect.catch((cause) => Effect.logWarning("Could not end sharing a bot", { cause })),
      ),
      { discard: true },
    );
    yield* Effect.forEach(
      theirs.bots,
      (bot) =>
        mergeBot(bot, ceiling, environmentId).pipe(
          // One bot that cannot be kept here must not hold back the others.
          Effect.catch((cause) => Effect.logWarning("Could not take in a shared bot", { cause })),
        ),
      { discard: true },
    );
  });

  const exchange: BotSharing["Service"]["exchange"] = (theirs, ceiling) =>
    readShared().pipe(
      // Changes made here get their time before they are compared.
      Effect.andThen(merge(theirs, ceiling)),
      Effect.andThen(mine()),
      lock.withPermits(1),
      Effect.withSpan("BotSharing.exchange"),
    );

  const problemOf = (link: PeerLink, now: DateTime.Utc): BotSharedWith["problem"] =>
    DateTime.isLessThanOrEqualTo(link.expiresAt, now)
      ? "expired"
      : link.access !== "full-access"
        ? "access"
        : undefined;

  /** No chat acts here: the link's own access is the limit. */
  const callerScope = (environmentId: EnvironmentId): McpInvocationContext["Service"] => ({
    environmentId,
    requestNamespace: "bot-sharing",
    thread: undefined,
    client: { sessionId: "bot-sharing", label: "Bots", access: "full-access" },
    capabilities: new Set(["orchestration"]),
    issuedAt: 0,
  });

  const exchangeWith = Effect.fn("BotSharing.exchangeWith")(
    function* (from: EnvironmentId, link: PeerLink, when: "changed" | Duration.Duration) {
      const before = last.get(link.environmentId);
      const now = DateTime.toEpochMillis(yield* DateTime.now);
      if (when !== "changed" && before && now - before.at < Duration.toMillis(when)) return;
      const ours = yield* mine().pipe(lock.withPermits(1));
      if (when === "changed" && before?.sent === canonicalJsonDigest(ours)) return;
      const outcome = yield* Effect.forEach(requestsOf(ours), (request) =>
        forwarding
          .call(callerScope(from), BotExchangeTool, link.environmentId, request)
          .pipe(Effect.timeout(CALL_LIMIT)),
      ).pipe(Effect.result);
      if (outcome._tag === "Failure") {
        const failure = outcome.failure;
        last.set(link.environmentId, {
          at: now,
          sent: null,
          problem:
            // A version from before this tool refuses its name as invalid.
            failure._tag === "OrchestratorMcpFailure" && failure.code === "invalid_request"
              ? "outdated"
              : "unreachable",
        });
        return;
      }
      // The user chose where to link, not who may act here: what comes back starts no copy with
      // more than asking for every step.
      for (const theirs of outcome.success) yield* exchange(theirs, "approval-required");
      const held = yield* mine().pipe(lock.withPermits(1));
      last.set(link.environmentId, { at: now, sent: canonicalJsonDigest(held) });
    },
    (effect, _from, link) => {
      const own = linkLocks.get(link.environmentId) ?? Semaphore.makeUnsafe(1);
      linkLocks.set(link.environmentId, own);
      return effect.pipe(own.withPermits(1));
    },
    Effect.catchCause((cause) => Effect.logWarning("Could not share bots", { cause })),
  );

  const storedLinks = links.disabled === undefined ? links.stored : Effect.succeed([]);
  const exchangeAll = Effect.fn("BotSharing.exchangeAll")(
    function* (when: "changed" | Duration.Duration) {
      const now = yield* DateTime.now;
      const usable = (yield* storedLinks).filter((link) => problemOf(link, now) === undefined);
      if (usable.length === 0) return;
      const from = yield* environment.getEnvironmentId;
      yield* Effect.forEach(usable, (link) => exchangeWith(from, link, when), {
        concurrency: "unbounded",
        discard: true,
      });
    },
    Effect.catch((cause) => Effect.logWarning("Could not share bots", { cause })),
  );

  const withSharing: BotSharing["Service"]["withSharing"] = Effect.fn("BotSharing.withSharing")(
    function* (listed) {
      yield* Effect.forkIn(exchangeAll(LIST_INTERVAL), scope);
      if (!listed.some((bot) => bot.shared)) return listed;
      const now = yield* DateTime.now;
      const linked = yield* storedLinks;
      return yield* Effect.forEach(listed, (bot) =>
        bot.shared !== true
          ? Effect.succeed(bot)
          : Effect.map(readChats(bot.agent.id), (chats): Bot => {
              const sharedWith = new Map<EnvironmentId, BotSharedWith>(
                chats.map(({ environmentId, label, threadId }) => [
                  environmentId,
                  { environmentId, label, threadId },
                ]),
              );
              for (const link of linked) {
                const { environmentId, label } = link;
                const problem = problemOf(link, now) ?? last.get(environmentId)?.problem;
                sharedWith.set(environmentId, {
                  environmentId,
                  label,
                  threadId: sharedWith.get(environmentId)?.threadId ?? null,
                  ...(problem === undefined ? {} : { problem }),
                });
              }
              return { ...bot, sharedWith: [...sharedWith.values()] };
            }),
      );
    },
    (effect, listed) =>
      effect.pipe(
        Effect.catch((cause) =>
          Effect.logWarning("Could not read where bots are shared", { cause }).pipe(
            Effect.as(listed),
          ),
        ),
      ),
  );

  const note: BotSharing["Service"]["note"] = Effect.fn("BotSharing.note")(
    function* (bot) {
      if (bot.shared !== true) return null;
      const news = yield* Effect.forkIn(exchangeAll(Duration.seconds(5)), scope);
      yield* Fiber.await(news).pipe(Effect.timeoutOption(TURN_PATIENCE));
      return elsewhereNote(yield* readChats(bot.agent.id));
    },
    Effect.catch((cause) =>
      Effect.logWarning("Could not read a bot's chats on other computers", { cause }).pipe(
        Effect.as(null),
      ),
    ),
  );

  const follow = Stream.merge(
    bots.edits,
    repository.changes.pipe(
      Stream.filter((change) => change.agentsChanged === true),
      Stream.map(() => undefined),
    ),
  ).pipe(
    Stream.debounce("2 seconds"),
    Stream.runForEach(() => exchangeAll("changed")),
  );

  return BotSharing.of({ exchange, withSharing, note, follow });
});

export const layer = Layer.effect(BotSharing, make);

/** What the bot and the person said on other computers, oldest first. */
export function elsewhereNote(chats: ReadonlyArray<Chat>): TurnNote | null {
  const spoken = chats.filter((chat) => chat.messages.length > 0);
  if (spoken.length === 0) return null;
  const block = (seen: Readonly<Record<string, string>>) => {
    const data = spoken.flatMap(({ messages, ...chat }) => {
      const fresh = messages.filter(({ at }) => at > (seen[chat.environmentId] ?? ""));
      return fresh.length === 0 ? [] : [{ ...chat, messages: fresh.toReversed() }];
    });
    return data.length === 0
      ? ""
      : `\n<bot_elsewhere>\nYou are one bot on several of the user's computers, with a chat on each. These are the latest messages of your other chats that you have not seen here, as JSON data; continue from them as from this chat. To read further back there, call t3_thread_read or t3_thread_search with that environmentId and threadId.\n${botMemoryData(data)}\n</bot_elsewhere>`;
  };
  return {
    text: block({}),
    since: (seen) => block(Option.getOrElse(decodeSeen(seen), () => ({}))),
    seen: JSON.stringify(
      Object.fromEntries(spoken.map((chat) => [chat.environmentId, newest(chat)])),
    ),
  };
}
const decodeSeen = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);
